import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FirstPartyGrantStore } from '../electron/security/firstPartyGrant'

const electron = vi.hoisted(() => {
  const handlers = new Map<string, (...args: any[]) => any>()
  return { handlers, handle: vi.fn((channel, handler) => handlers.set(channel, handler)), showSaveDialog: vi.fn(), copyFile: vi.fn(async () => undefined), stat: vi.fn(async () => ({ isFile: () => true })) }
})
vi.mock('electron', () => ({ ipcMain: { handle: electron.handle }, BrowserWindow: { fromWebContents: () => null, getFocusedWindow: () => null }, dialog: { showSaveDialog: electron.showSaveDialog } }))
vi.mock('node:fs/promises', () => ({ copyFile: electron.copyFile, stat: electron.stat, mkdir: vi.fn(), writeFile: vi.fn() }))
vi.mock('../electron/services/harnessWorkspaceFiles', () => ({
  listHarnessWorkspaceFiles: vi.fn(),
  searchHarnessWorkspaceFiles: vi.fn(),
  readHarnessWorkspaceFile: vi.fn(),
  readHarnessWorkspaceImage: vi.fn(),
  resolveHarnessWorkspacePath: vi.fn(async (_directory: string, path: string) => ({ target: `/temporary-workspace/${path}`, path })),
}))
import { registerPlatformIpcHandlers } from '../electron/ipc/platformIpc'

function fixture() {
  const harness = {
    getSession: vi.fn(() => ({ id: 's', workingDirectory: '/temporary-workspace' })),
    getProject: vi.fn(),
  }
  const sender = Object.assign(new EventEmitter(), { id: 41, isDestroyed: vi.fn(() => false) })
  const grantStore = new FirstPartyGrantStore()
  registerPlatformIpcHandlers({ database: { harness } as never, harnessRuntime: {} as never, localMicroAppServer: {} as never, firstPartyGrantStore: grantStore })
  const grantId = electron.handlers.get('platform:create-first-party-grant')!({ sender }, 'mira-harness') as string
  const call = (method: string, params: unknown) => electron.handlers.get('platform:first-party-harness')!({ sender }, grantId, method, params)
  return { harness, sender, grantStore, grantId, call }
}

beforeEach(() => { electron.handlers.clear(); vi.clearAllMocks(); electron.stat.mockResolvedValue({ isFile: () => true } as never) })
describe('workspace file save-copy IPC', () => {
  it('writes a copy to the path chosen in the native picker and never the renderer destination', async () => {
    const { call } = fixture()
    electron.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: '/selected-by-user/sword.png' })
    await expect(call('files.save-copy', { sessionId: 's', path: '.mira/generated-images/sword.png', destination: '/renderer-injected/target' })).resolves.toEqual({ status: 'saved' })
    expect(electron.showSaveDialog).toHaveBeenCalledExactlyOnceWith({ title: '保存图片副本', defaultPath: 'sword.png', buttonLabel: '保存' })
    expect(electron.copyFile).toHaveBeenCalledExactlyOnceWith('/temporary-workspace/.mira/generated-images/sword.png', '/selected-by-user/sword.png')
  })

  it('treats a canceled picker as a cancellation without copying', async () => {
    const { call } = fixture()
    electron.showSaveDialog.mockResolvedValueOnce({ canceled: true })
    await expect(call('files.save-copy', { sessionId: 's', path: 'sword.png' })).resolves.toEqual({ status: 'canceled' })
    expect(electron.copyFile).not.toHaveBeenCalled()
  })

  it.each(['revoke', 'destroy'] as const)('rechecks %s while the native dialog is open before copying', async change => {
    const { call, grantStore, grantId, sender } = fixture()
    let finish!: (value: { canceled: boolean; filePath: string }) => void
    electron.showSaveDialog.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const pending = call('files.save-copy', { sessionId: 's', path: 'sword.png' }) as Promise<unknown>
    await vi.waitFor(() => { expect(electron.showSaveDialog).toHaveBeenCalledOnce() })
    if (change === 'revoke') grantStore.revoke(grantId, sender.id)
    if (change === 'destroy') sender.isDestroyed.mockReturnValue(true)
    finish({ canceled: false, filePath: '/selected-by-user/sword.png' })
    await expect(pending).rejects.toThrow(change === 'revoke' ? '授权无效' : '连接已关闭')
    expect(electron.copyFile).not.toHaveBeenCalled()
  })

  it('rejects paths outside the workspace before opening the picker', () => {
    const { call } = fixture()
    for (const path of ['../secret', 'a/../secret', '', '/etc/passwd', 'C:\\secret', 'https://example.com/a.png', 'a\0b']) expect(() => call('files.save-copy', { sessionId: 's', path })).toThrow()
    expect(electron.showSaveDialog).not.toHaveBeenCalled()
    expect(electron.copyFile).not.toHaveBeenCalled()
  })

  it('refuses to copy anything but a file', async () => {
    const { call } = fixture()
    electron.stat.mockResolvedValueOnce({ isFile: () => false } as never)
    await expect(call('files.save-copy', { sessionId: 's', path: 'folder' })).rejects.toThrow('只能另存文件')
    expect(electron.showSaveDialog).not.toHaveBeenCalled()
    expect(electron.copyFile).not.toHaveBeenCalled()
  })

  it('does not leak the native path when copying fails', async () => {
    const failed = fixture()
    electron.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: '/selected-by-user/sword.png' })
    electron.copyFile.mockRejectedValueOnce(new Error('EACCES /private/secret token=unsafe'))
    await expect(failed.call('files.save-copy', { sessionId: 's', path: 'sword.png' })).rejects.toThrow('图片保存失败，请重试。')
  })
})
