import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  launch: vi.fn(),
  spawn: vi.fn(),
  icon: vi.fn(),
  output: '',
}))

vi.mock('electron', () => ({ app: { getFileIcon: mocks.icon } }))
vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  execFile: mocks.launch,
  spawn: mocks.spawn,
}))

const service = await import('../electron/services/harnessWorkspaceOpeners')
const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!
const roots: string[] = []
const VIEWER = 'C:\\Program Files\\Viewer\\Viewer.exe'

function platform(value: string) {
  Object.defineProperty(process, 'platform', { configurable: true, value })
}

async function workspace() {
  const root = await mkdtemp(join(tmpdir(), 'mira-opener-test-'))
  roots.push(root)
  await writeFile(join(root, 'image.png'), 'image', 'utf8')
  return root
}

beforeEach(() => {
  vi.clearAllMocks()
  platform('win32')
  vi.stubEnv('SystemRoot', 'C:\\Windows')
  mocks.output = JSON.stringify({
    defaultPath: VIEWER,
    applications: [
      { path: VIEWER, name: 'Viewer' },
      { path: 'C:\\Windows\\System32\\mspaint.exe', name: '画图' },
      { path: VIEWER, name: '重复项' },
      { path: 'relative.exe', name: '无效项' },
    ],
  })
  mocks.launch.mockImplementation((_file, _args, _options, callback) => {
    callback(null, mocks.output)
    return {}
  })
  mocks.spawn.mockImplementation(() => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() })
    queueMicrotask(() => child.emit('spawn'))
    return child
  })
  mocks.icon.mockResolvedValue({
    isEmpty: () => false,
    resize: () => ({ toDataURL: () => 'data:image/png;base64,YQ==' }),
  })
})

afterEach(async () => {
  Object.defineProperty(process, 'platform', originalPlatform)
  vi.unstubAllEnvs()
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('Harness Windows system openers', () => {
  it('lists file-associated Windows applications with names, icons and the default app', async () => {
    const root = await workspace()
    const result = await service.listHarnessSystemOpeners(root, 'image.png')

    expect(result.applications.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: VIEWER, name: 'Viewer' },
      { id: 'C:\\Windows\\System32\\mspaint.exe', name: '画图' },
    ])
    expect(result.default).toEqual({
      id: VIEWER,
      name: 'Viewer',
      icon: 'data:image/png;base64,YQ==',
    })
    expect(result.applications.every(application => application.icon)).toBe(true)
    expect(mocks.launch).toHaveBeenCalledOnce()
    const [file, args, options] = mocks.launch.mock.calls[0]
    expect(file).toMatch(/powershell\.exe$/i)
    expect(args).toContain('-EncodedCommand')
    expect(options).toMatchObject({ shell: false, windowsHide: true })
    expect(options.env.MIRA_OPENER_TARGET).toContain('image.png')
    expect(mocks.icon).toHaveBeenCalledWith(VIEWER, { size: 'normal' })
  })

  it('opens a file only with an application returned by the current system association list', async () => {
    const root = await workspace()
    const authorize = vi.fn()
    await service.openHarnessWorkspaceInSystemApp(root, 'image.png', VIEWER, authorize)

    expect(authorize).toHaveBeenCalledOnce()
    expect(mocks.spawn).toHaveBeenCalledWith(VIEWER, [expect.stringContaining('image.png')], {
      shell: false,
      windowsHide: true,
      detached: true,
      stdio: 'ignore',
    })
    expect(mocks.spawn.mock.results[0].value.unref).toHaveBeenCalledOnce()
  })

  it('rejects an arbitrary executable path and degrades to an empty list when lookup fails', async () => {
    const root = await workspace()
    await expect(service.openHarnessWorkspaceInSystemApp(root, 'image.png', 'C:\\Temp\\Evil.exe')).rejects.toThrow('无法用所选应用打开')
    expect(mocks.spawn).not.toHaveBeenCalled()

    mocks.launch.mockImplementationOnce((_file, _args, _options, callback) => {
      callback(new Error('powershell unavailable'))
      return {}
    })
    expect(await service.listHarnessSystemOpeners(root, 'image.png')).toEqual({ applications: [] })
  })

  it('keeps the existing macOS NSWorkspace listing and application opening flow', async () => {
    platform('darwin')
    const root = await workspace()
    const application = '/Applications/Viewer.app'
    mocks.launch.mockImplementation((_file, args, _options, callback) => {
      if (args.length > 5) callback(null, 'ok')
      else if (args[4] === application) callback(null, 'iVBORw0KGgo=')
      else callback(null, JSON.stringify({ default: application, applications: [{ path: application, name: 'Viewer' }] }))
      return {}
    })

    const result = await service.listHarnessSystemOpeners(root, 'image.png')
    expect(result).toEqual({
      default: { id: application, name: 'Viewer', icon: 'data:image/png;base64,iVBORw0KGgo=' },
      applications: [{ id: application, name: 'Viewer', icon: 'data:image/png;base64,iVBORw0KGgo=' }],
    })
    await service.openHarnessWorkspaceInSystemApp(root, 'image.png', application)
    expect(mocks.launch).toHaveBeenLastCalledWith('/usr/bin/osascript', expect.arrayContaining([application]), expect.any(Object), expect.any(Function))
    expect(mocks.spawn).not.toHaveBeenCalled()
  })
})
