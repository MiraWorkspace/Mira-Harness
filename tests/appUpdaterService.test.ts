import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const host = vi.hoisted(() => {
  class Emitter {
    private listeners = new Map<string, Array<(...args: any[]) => void>>()
    on(event: string, listener: (...args: any[]) => void) { this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]); return this }
    once(event: string, listener: (...args: any[]) => void) {
      const wrapped = (...args: any[]) => { this.removeAllListeners(event); listener(...args) }
      return this.on(event, wrapped)
    }
    emit(event: string, ...args: any[]) { for (const listener of this.listeners.get(event) ?? []) listener(...args) }
    removeAllListeners(event?: string) { if (event) this.listeners.delete(event); else this.listeners.clear() }
  }
  const updater = Object.assign(new Emitter(), {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    allowPrerelease: false,
    logger: null as unknown,
    checkForUpdates: vi.fn(async () => { updater.emit('checking-for-update'); return {} }),
    downloadUpdate: vi.fn(async () => []),
    quitAndInstall: vi.fn(),
  })
  class CancellationToken extends Emitter {
    cancelled = false
    cancel() { this.cancelled = true; this.emit('cancel') }
  }
  class AppUpdater extends Emitter {
    constructor(_options?: unknown) { super() }
  }
  const app: { isPackaged: boolean; getPath?: (name: string) => string; getVersion?: () => string } = { isPackaged: true }
  const shell = { openPath: vi.fn(async (_path: string) => '') }
  return { updater, CancellationToken, AppUpdater, sent: [] as unknown[], app, shell }
})

vi.mock('electron-updater', () => ({
  default: { autoUpdater: host.updater, CancellationToken: host.CancellationToken, AppUpdater: host.AppUpdater },
}))
vi.mock('electron', () => ({ app: host.app, shell: host.shell }))
vi.mock('../electron/bootstrap/miraMainWindow', () => ({
  miraWindows: () => [{ isDestroyed: () => false, webContents: { send: (_channel: string, payload: unknown) => host.sent.push(payload) } }],
}))

const { MiraAppUpdater } = await import('../electron/services/appUpdater')

beforeEach(() => {
  host.sent.length = 0
  host.app.isPackaged = true
  delete host.app.getPath
  delete host.app.getVersion
  host.updater.removeAllListeners()
  host.updater.checkForUpdates.mockReset()
  host.updater.downloadUpdate.mockReset()
  host.updater.quitAndInstall.mockReset()
  host.shell.openPath.mockReset()
  host.shell.openPath.mockResolvedValue('')
  host.updater.checkForUpdates.mockImplementation(async () => { host.updater.emit('checking-for-update'); return {} })
  host.updater.downloadUpdate.mockImplementation(async () => [])
})

describe('MiraAppUpdater', () => {
  it('prompts for manual download when auto download is off', async () => {
    const updater = new MiraAppUpdater(host.updater as any)
    updater.reconfigure({ autoUpdateEnabled: true, autoDownloadEnabled: false })
    const pending = updater.check(true)
    await Promise.resolve()
    host.updater.emit('update-available', { version: '0.2.0' })
    await pending
    expect(host.sent.at(-1)).toEqual({ status: 'available', version: '0.2.0', releaseNotes: null })
    expect(host.updater.downloadUpdate).not.toHaveBeenCalled()
  })

  it('downloads automatically when auto update and auto download are on', async () => {
    const updater = new MiraAppUpdater(host.updater as any)
    updater.reconfigure({ autoUpdateEnabled: true, autoDownloadEnabled: true })
    const pending = updater.check(true)
    await Promise.resolve()
    host.updater.emit('update-available', { version: '0.2.0' })
    await pending
    await Promise.resolve()
    expect(host.updater.downloadUpdate).toHaveBeenCalledOnce()
    expect(host.sent.some(item => (item as { status: string }).status === 'downloading')).toBe(true)
  })

  it('stops automatic checks and cancels an automatic download when auto update is turned off', async () => {
    const updater = new MiraAppUpdater(host.updater as any)
    updater.reconfigure({ autoUpdateEnabled: true, autoDownloadEnabled: true })
    let cancelToken: { cancelled: boolean } | undefined
    host.updater.downloadUpdate.mockImplementation((token: { cancelled: boolean }) => {
      cancelToken = token
      return new Promise(() => undefined)
    })
    const pending = updater.check(true)
    await Promise.resolve()
    host.updater.emit('update-available', { version: '0.2.0' })
    await pending
    await Promise.resolve()
    updater.reconfigure({ autoUpdateEnabled: false, autoDownloadEnabled: true })
    expect(cancelToken?.cancelled).toBe(true)
    expect(host.sent.at(-1)).toEqual({ status: 'idle' })
  })

  it('does not accept automatic check events while auto update is off, but allows manual checks', async () => {
    const updater = new MiraAppUpdater(host.updater as any)
    updater.reconfigure({ autoUpdateEnabled: false })
    expect(await updater.check(false)).toEqual({ status: 'idle' })
    expect(host.updater.checkForUpdates).not.toHaveBeenCalled()
    host.updater.checkForUpdates.mockImplementationOnce(async () => {
      host.updater.emit('checking-for-update')
      host.updater.emit('update-not-available')
      return {}
    })
    await updater.check(true)
    expect(updater.getSnapshot()).toEqual({ status: 'not-available' })
  })

  it('opens a downloaded update with the system installer and reports development-mode errors', async () => {
    const updater = new MiraAppUpdater(host.updater as any)
    updater.reconfigure({ autoUpdateEnabled: true })
    const pending = updater.check(true)
    await Promise.resolve()
    host.updater.emit('update-available', { version: '0.2.0' })
    await pending
    await updater.download()
    host.updater.emit('update-downloaded', { version: '0.2.0', downloadedFile: '/tmp/Mira-0.2.0.dmg' })
    expect(updater.getSnapshot()).toEqual({ status: 'downloaded', version: '0.2.0' })
    await updater.quitAndInstall()
    expect(host.shell.openPath).toHaveBeenCalledWith('/tmp/Mira-0.2.0.dmg')
    expect(host.updater.quitAndInstall).not.toHaveBeenCalled()

    host.app.isPackaged = false
    expect(await updater.check(true)).toMatchObject({ status: 'error', kind: 'dev-mode', notify: true, message: '当前为开发模式，无法检查更新' })
  })

  it('marks manual failures as notifiable and background failures as silent, and retries the failed stage', async () => {
    const updater = new MiraAppUpdater(host.updater as any)
    updater.reconfigure({ autoUpdateEnabled: true, autoDownloadEnabled: false })
    host.updater.checkForUpdates.mockRejectedValueOnce(new Error('网络不可用'))
    const failed = await updater.check(true)
    expect(failed).toMatchObject({ status: 'error', kind: 'check', retry: 'check', notify: true, message: '网络不可用' })
    expect(host.sent.at(-1)).toEqual(failed)

    host.updater.checkForUpdates.mockRejectedValueOnce(new Error('离线'))
    const silent = await updater.check(false)
    expect(silent).toMatchObject({ status: 'error', kind: 'check', notify: false })

    const pending = updater.check(true)
    await Promise.resolve()
    host.updater.emit('update-available', { version: '0.2.0' })
    await pending
    host.updater.downloadUpdate.mockRejectedValueOnce(new Error('下载中断'))
    await updater.download('manual')
    expect(updater.getSnapshot()).toMatchObject({ status: 'error', kind: 'download', retry: 'download', notify: true, version: '0.2.0' })
    host.updater.downloadUpdate.mockImplementation(async () => [])
    await updater.download('manual')
    host.updater.emit('update-downloaded', { version: '0.2.0', downloadedFile: '/tmp/Mira-0.2.0.dmg' })
    host.shell.openPath.mockResolvedValueOnce('安装被阻止')
    await updater.quitAndInstall()
    expect(updater.getSnapshot()).toMatchObject({ status: 'error', kind: 'install', retry: 'install', notify: true, message: '安装被阻止' })
    host.shell.openPath.mockResolvedValueOnce('')
    await updater.quitAndInstall()
    expect(host.shell.openPath).toHaveBeenCalledTimes(2)
  })

  it('maps low-level network and download errors before publishing snapshots', async () => {
    const updater = new MiraAppUpdater(host.updater as any)
    updater.reconfigure({ autoUpdateEnabled: true, autoDownloadEnabled: false })

    host.updater.checkForUpdates.mockRejectedValueOnce(new Error('net::ERR_TIMED_OUT'))
    const checked = await updater.check(true)
    expect(checked).toMatchObject({ status: 'error', kind: 'check', retry: 'check', notify: true, message: '连接更新服务器超时，请检查网络后重试' })
    expect(JSON.stringify(checked)).not.toContain('ERR_TIMED_OUT')

    host.updater.checkForUpdates.mockImplementationOnce(async () => {
      host.updater.emit('checking-for-update')
      host.updater.emit('update-available', { version: '0.2.0' })
      return {}
    })
    await updater.check(true)
    host.updater.downloadUpdate.mockRejectedValueOnce(new Error('ERR_CHECKSUM_MISMATCH'))
    await updater.download('manual')
    expect(updater.getSnapshot()).toMatchObject({ status: 'error', kind: 'download', retry: 'download', notify: true, message: '更新包校验失败，请重新下载' })
    expect(JSON.stringify(updater.getSnapshot())).not.toContain('ERR_CHECKSUM_MISMATCH')
  })

  it('cancels an active download and returns to available without publishing an error', async () => {
    const updater = new MiraAppUpdater(host.updater as any)
    updater.reconfigure({ autoUpdateEnabled: true, autoDownloadEnabled: false })
    host.updater.checkForUpdates.mockImplementationOnce(async () => {
      host.updater.emit('checking-for-update')
      host.updater.emit('update-available', { version: '0.2.0', releaseNotes: 'release notes' })
      return {}
    })
    await updater.check(true)

    let token: { cancelled: boolean; on(event: string, listener: () => void): void } | undefined
    host.updater.downloadUpdate.mockImplementationOnce((nextToken: typeof token) => {
      token = nextToken
      return new Promise((_resolve, reject) => {
        nextToken!.on('cancel', () => reject(Object.assign(new Error('cancelled'), { name: 'CancellationError' })))
      })
    })

    const downloading = updater.download('manual')
    await Promise.resolve()
    expect(updater.getSnapshot()).toEqual({ status: 'downloading', percent: 0 })

    const canceled = updater.cancel()
    expect(token?.cancelled).toBe(true)
    expect(canceled).toEqual({ status: 'available', version: '0.2.0', releaseNotes: 'release notes' })
    await downloading

    host.updater.emit('download-progress', { percent: 90 })
    host.updater.emit('update-downloaded', { version: '0.2.0', downloadedFile: '/tmp/Mira-0.2.0.dmg' })
    expect(updater.getSnapshot()).toEqual({ status: 'available', version: '0.2.0', releaseNotes: 'release notes' })
    expect(host.sent.some(item => (item as { status: string }).status === 'error')).toBe(false)
  })

  it('cleans the downloaded installer after the new version starts', async () => {
    const temp = await mkdtemp(join(tmpdir(), 'mira-updater-test-'))
    const originalEnv = {
      HOME: process.env.HOME,
      USERPROFILE: process.env.USERPROFILE,
      XDG_CACHE_HOME: process.env.XDG_CACHE_HOME,
      LOCALAPPDATA: process.env.LOCALAPPDATA,
    }
    let updater: InstanceType<typeof MiraAppUpdater> | undefined
    try {
      process.env.HOME = temp
      process.env.USERPROFILE = temp
      const xdgCacheHome = join(temp, '.cache')
      const localAppData = join(temp, 'LocalAppData')
      process.env.XDG_CACHE_HOME = xdgCacheHome
      process.env.LOCALAPPDATA = localAppData
      const cacheRoot = join(
        process.platform === 'win32' ? localAppData : process.platform === 'darwin' ? join(homedir(), 'Library', 'Caches') : xdgCacheHome,
        'mira-harness-updater',
        'pending',
      )
      const installer = join(cacheRoot, 'Mira-0.3.0-arm64.dmg')
      const updateInfo = join(cacheRoot, 'update-info.json')
      const marker = join(temp, 'mira', 'updater', 'pending-install.json')
      await mkdir(cacheRoot, { recursive: true })
      await mkdir(join(temp, 'mira', 'updater'), { recursive: true })
      await writeFile(installer, 'installer', 'utf8')
      await writeFile(updateInfo, '{}', 'utf8')
      await writeFile(marker, JSON.stringify({ version: '0.3.0', sourceVersion: '0.2.0', filePath: installer }), 'utf8')
      host.app.getPath = () => join(temp, 'mira')
      let currentVersion = '0.2.0'
      host.app.getVersion = () => currentVersion
      updater = new MiraAppUpdater(host.updater as any)
      updater.reconfigure({ autoUpdateEnabled: true })
      await new Promise(resolve => setTimeout(resolve, 20))
      await expect(access(installer)).resolves.toBeUndefined()
      await expect(access(marker)).resolves.toBeUndefined()
      currentVersion = '0.3.0'
      updater.reconfigure({ autoUpdateEnabled: true })
      await vi.waitFor(async () => {
        await expect(access(installer)).rejects.toThrow()
        await expect(access(updateInfo)).rejects.toThrow()
        await expect(access(marker)).rejects.toThrow()
      })
    } finally {
      updater?.dispose()
      for (const [key, value] of Object.entries(originalEnv)) {
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      }
      await rm(temp, { recursive: true, force: true })
    }
  })
})
