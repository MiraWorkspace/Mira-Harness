import { app, shell } from 'electron'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import updater from 'electron-updater'
import type { ResolvedUpdateFileInfo, UpdateDownloadedEvent, UpdateInfo } from 'electron-updater'
import type { AppAdapter } from 'electron-updater/out/AppAdapter'
import type { DownloadExecutorResult, DownloadUpdateOptions } from 'electron-updater/out/AppUpdater'
import { UPDATER_EVENT_CHANNEL, resolveUpdaterPreferences, updaterErrorMessage, updaterErrorSnapshot, type UpdaterErrorKind, type UpdaterPreferences, type UpdaterSnapshot } from '../../src/config/appUpdater'
import { miraWindows } from '../bootstrap/miraMainWindow'

const UPDATER_CACHE_DIR = 'mira-harness-updater'
const PENDING_INSTALLER_MARKER = 'pending-install.json'

export class MiraInstallerUpdater extends updater.AppUpdater {
  constructor(appAdapter?: AppAdapter) {
    super(null, appAdapter)
    this.autoInstallOnAppQuit = false
  }

  protected async doDownloadUpdate(downloadUpdateOptions: DownloadUpdateOptions): Promise<DownloadExecutorResult> {
    const { info, provider } = downloadUpdateOptions.updateInfoAndProvider
    const fileInfo = selectInstallerFile(provider.resolveFiles(info))
    if (!fileInfo) throw new Error('更新包缺少 DMG 安装文件')
    return this.executeDownload({
      fileExtension: 'dmg',
      fileInfo,
      downloadUpdateOptions,
      task: async (destinationFile, downloadOptions) => {
        const executor = (this as unknown as {
          httpExecutor: { download(url: URL, destination: string, options: unknown): Promise<string> }
        }).httpExecutor
        await executor.download(fileInfo.url, destinationFile, downloadOptions)
      },
      done: async event => {
        this.dispatchUpdateDownloaded(event)
      },
    })
  }

  quitAndInstall(): void {
    throw new Error('更新需要由系统安装器完成')
  }
}

export class MiraAppUpdater {
  private readonly backend: updater.AppUpdater
  private snapshot: UpdaterSnapshot = { status: 'idle' }
  private preferences: UpdaterPreferences = { enabled: false, autoDownload: false, intervalMinutes: 360 }
  private startupTimer: ReturnType<typeof setTimeout> | undefined
  private intervalTimer: ReturnType<typeof setInterval> | undefined
  private cleanupRetryTimer: ReturnType<typeof setTimeout> | undefined
  private cancelDownload: (() => void) | undefined
  private activeDownloadId: number | undefined
  private downloadSequence = 0
  private downloadCanceled = false
  private availableSnapshot: Extract<UpdaterSnapshot, { status: 'available' }> | undefined
  private checkSource: 'manual' | 'auto' | null = null
  private downloadSource: 'manual' | 'auto' | null = null
  private installing = false
  private updateVersion: string | undefined
  private downloadedFile: string | undefined
  private pendingInstallerRecorded: Promise<void> = Promise.resolve()

  constructor(backend: updater.AppUpdater = createUpdater()) {
    this.backend = backend
    backend.autoDownload = false
    backend.autoInstallOnAppQuit = false
    backend.allowPrerelease = true
    backend.logger = console
    backend.on('checking-for-update', () => this.publish({ status: 'checking' }))
    backend.on('update-available', (info: UpdateInfo) => {
      if (!this.acceptCheckEvent()) return
      this.updateVersion = info.version
      this.availableSnapshot = {
        status: 'available',
        version: info.version,
        releaseNotes: typeof info.releaseNotes === 'string' ? info.releaseNotes : null,
      }
      this.publish(this.availableSnapshot)
      // 开启自动下载时，发现新版后直接后台下载，不再等待用户确认。
      if (this.preferences.enabled && this.preferences.autoDownload) {
        void this.download('auto')
      }
    })
    backend.on('update-not-available', () => {
      if (!this.acceptCheckEvent()) return
      this.availableSnapshot = undefined
      this.publish({ status: 'not-available' })
    })
    backend.on('download-progress', progress => {
      if (this.downloadCanceled || this.downloadSource === null) return
      this.publish({ status: 'downloading', percent: Math.round(progress.percent) })
    })
    backend.on('update-downloaded', (info: UpdateDownloadedEvent) => {
      if (this.downloadCanceled || (this.downloadSource === null && this.snapshot.status !== 'downloading')) return
      this.downloadSource = null
      this.updateVersion = info.version
      this.downloadedFile = info.downloadedFile
      this.publish({ status: 'downloaded', version: info.version })
      this.pendingInstallerRecorded = this.rememberDownloadedInstaller(info.version, info.downloadedFile)
    })
    backend.on('error', error => this.handleError(error))
  }

  getSnapshot(): UpdaterSnapshot {
    return this.snapshot
  }

  async check(manual = false): Promise<UpdaterSnapshot> {
    if (!app.isPackaged) {
      const snapshot = updaterErrorSnapshot('dev-mode', '当前为开发模式，无法检查更新')
      this.publish(snapshot)
      return snapshot
    }
    if (!manual && !this.preferences.enabled) return this.snapshot
    if (this.snapshot.status === 'checking' || this.snapshot.status === 'downloading' || this.snapshot.status === 'downloaded') return this.snapshot
    this.downloadCanceled = false
    this.checkSource = manual ? 'manual' : 'auto'
    this.publish({ status: 'checking' })
    try {
      await this.backend.checkForUpdates()
      return this.snapshot
    } catch (error) {
      if (this.snapshot.status !== 'error') this.publish(updaterErrorSnapshot('check', updaterErrorMessage('check', error), { notify: manual }))
      return this.snapshot
    } finally {
      this.checkSource = null
    }
  }

  async download(source: 'manual' | 'auto' = 'manual'): Promise<void> {
    const canRetry = this.snapshot.status === 'error' && this.snapshot.retry === 'download'
    if (this.snapshot.status !== 'available' && !canRetry) return
    if (source === 'auto' && (!this.preferences.enabled || !this.preferences.autoDownload)) return
    this.downloadSource = source
    this.downloadCanceled = false
    const downloadId = ++this.downloadSequence
    this.activeDownloadId = downloadId
    this.publish({ status: 'downloading', percent: 0 })
    const token = new updater.CancellationToken()
    const cancel = () => token.cancel()
    this.cancelDownload = cancel
    try {
      await this.backend.downloadUpdate(token)
    } catch (error) {
      if (!token.cancelled && this.snapshot.status !== 'error') {
        this.publish(updaterErrorSnapshot('download', updaterErrorMessage('download', error), { notify: source === 'manual', version: this.updateVersion }))
      }
    } finally {
      if (this.activeDownloadId === downloadId) {
        this.cancelDownload = undefined
        this.downloadSource = null
        this.activeDownloadId = undefined
      }
    }
  }

  cancel(): UpdaterSnapshot {
    if (this.snapshot.status !== 'downloading') return this.snapshot
    this.downloadCanceled = true
    this.cancelDownload?.()
    this.cancelDownload = undefined
    this.downloadSource = null
    this.activeDownloadId = undefined
    const snapshot: UpdaterSnapshot = this.availableSnapshot ?? (this.updateVersion ? { status: 'available', version: this.updateVersion } : { status: 'idle' })
    this.publish(snapshot)
    return snapshot
  }

  async quitAndInstall(): Promise<void> {
    const canRetry = this.snapshot.status === 'error' && this.snapshot.retry === 'install'
    if (this.snapshot.status !== 'downloaded' && !canRetry) return
    if (!this.downloadedFile) {
      this.publish(updaterErrorSnapshot('install', '未找到已下载的安装包，请重新下载', { notify: true, version: this.updateVersion }))
      return
    }
    this.installing = true
    try {
      await this.pendingInstallerRecorded
      const error = await shell.openPath(this.downloadedFile)
      if (error) throw new Error(error)
    } catch (error) {
      this.publish(updaterErrorSnapshot('install', updaterErrorMessage('install', error), { notify: true, version: this.updateVersion }))
    } finally {
      this.installing = false
    }
  }

  /** 偏好变化后重置检查间隔；仅在应用接入平台服务后生效。 */
  reconfigure(preferences: Record<string, unknown>): void {
    const previous = this.preferences
    const next = resolveUpdaterPreferences(preferences)
    this.preferences = next
    void this.cleanupDownloadedInstaller()
    clearInterval(this.intervalTimer)
    this.intervalTimer = undefined
    if (!next.enabled) {
      if (this.downloadSource === 'auto') {
        this.downloadCanceled = true
        this.cancelDownload?.()
        this.cancelDownload = undefined
        this.downloadSource = null
        this.activeDownloadId = undefined
      }
      clearTimeout(this.startupTimer)
      this.startupTimer = undefined
      const autoState = this.checkSource === 'auto' || this.downloadSource === 'auto' || (this.checkSource === null && this.downloadSource === null)
      if (autoState && (this.snapshot.status === 'checking' || this.snapshot.status === 'available' || this.snapshot.status === 'not-available' || this.snapshot.status === 'downloading')) {
        this.publish({ status: 'idle' })
      }
      if (this.snapshot.status === 'error' && !this.snapshot.notify) this.publish({ status: 'idle' })
      return
    }
    if (!app.isPackaged) return
    if (!previous.enabled) {
      clearTimeout(this.startupTimer)
      this.startupTimer = setTimeout(() => { this.startupTimer = undefined; void this.check() }, 10_000)
    }
    this.intervalTimer = setInterval(() => { void this.check() }, next.intervalMinutes * 60_000)
    if (next.autoDownload && this.snapshot.status === 'available') void this.download('auto')
  }

  dispose(): void {
    clearTimeout(this.startupTimer)
    this.startupTimer = undefined
    clearInterval(this.intervalTimer)
    this.intervalTimer = undefined
    clearTimeout(this.cleanupRetryTimer)
    this.cleanupRetryTimer = undefined
  }

  private acceptCheckEvent(): boolean {
    return this.checkSource === 'manual' || this.preferences.enabled
  }

  private handleError(error: unknown) {
    if (this.downloadCanceled) return
    const manual = this.downloadSource === 'manual' || this.checkSource === 'manual' || this.installing
    if (!this.preferences.enabled && !manual) return
    const kind: UpdaterErrorKind = this.downloadSource !== null ? 'download' : this.installing ? 'install' : 'check'
    if (this.installing) this.installing = false
    this.publish(updaterErrorSnapshot(kind, updaterErrorMessage(kind, error), { notify: manual, version: kind === 'check' ? undefined : this.updateVersion }))
  }

  private publish(snapshot: UpdaterSnapshot) {
    this.snapshot = snapshot
    miraWindows().forEach(window => {
      if (!window.isDestroyed()) window.webContents.send(UPDATER_EVENT_CHANNEL, snapshot)
    })
  }

  private async rememberDownloadedInstaller(version: string, filePath: string) {
    const markerPath = pendingInstallerMarkerPath()
    if (!markerPath || typeof app.getVersion !== 'function') return
    try {
      await mkdir(dirname(markerPath), { recursive: true })
      await writeFile(markerPath, JSON.stringify({ version, sourceVersion: app.getVersion(), filePath: resolve(filePath) }), 'utf8')
    } catch (error) {
      console.warn('[MiraUpdater] 记录待清理安装包失败', error)
    }
  }

  private async cleanupDownloadedInstaller() {
    const markerPath = pendingInstallerMarkerPath()
    if (!markerPath || typeof app.getVersion !== 'function') return
    let marker: PendingInstallerMarker
    try {
      marker = JSON.parse(await readFile(markerPath, 'utf8')) as PendingInstallerMarker
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') await rm(markerPath, { force: true }).catch(() => undefined)
      return
    }
    if (!isPendingInstallerMarker(marker)) {
      await rm(markerPath, { force: true }).catch(() => undefined)
      return
    }
    if (marker.sourceVersion === app.getVersion()) return
    if (!isManagedInstallerFile(marker.filePath)) {
      await rm(markerPath, { force: true }).catch(() => undefined)
      return
    }
    try {
      await rm(marker.filePath, { force: true })
      await rm(join(dirname(marker.filePath), 'update-info.json'), { force: true })
      await rm(markerPath, { force: true })
    } catch (error) {
      console.warn('[MiraUpdater] 清理安装包失败，将稍后重试', error)
      this.scheduleCleanupRetry()
    }
  }

  private scheduleCleanupRetry() {
    if (this.cleanupRetryTimer) return
    this.cleanupRetryTimer = setTimeout(() => {
      this.cleanupRetryTimer = undefined
      void this.cleanupDownloadedInstaller()
    }, 60_000)
    this.cleanupRetryTimer.unref?.()
  }
}

interface PendingInstallerMarker {
  version: string
  sourceVersion: string
  filePath: string
}

function createUpdater(): updater.AppUpdater {
  return process.platform === 'darwin' ? new MiraInstallerUpdater() : updater.autoUpdater
}

function selectInstallerFile(files: ResolvedUpdateFileInfo[]) {
  const candidates = files.filter(file => file.url.pathname.toLowerCase().endsWith('.dmg'))
  const arch = process.arch.toLowerCase()
  return candidates.find(file => `${file.url.pathname} ${file.info.url}`.toLowerCase().includes(arch)) ?? candidates[0]
}

function pendingInstallerMarkerPath() {
  if (typeof app.getPath !== 'function') return
  return join(app.getPath('userData'), 'updater', PENDING_INSTALLER_MARKER)
}

function isPendingInstallerMarker(value: unknown): value is PendingInstallerMarker {
  return Boolean(value && typeof value === 'object'
    && typeof (value as PendingInstallerMarker).version === 'string'
    && typeof (value as PendingInstallerMarker).sourceVersion === 'string'
    && typeof (value as PendingInstallerMarker).filePath === 'string')
}

function isManagedInstallerFile(filePath: string) {
  const resolved = resolve(filePath)
  const cacheRoot = resolve(getUpdaterCacheRoot())
  return resolved.startsWith(`${cacheRoot}${sep}`) && /\.(?:dmg|exe)$/i.test(resolved)
}

function getUpdaterCacheRoot() {
  const base = process.platform === 'win32'
    ? process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
    : process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Caches')
      : process.env.XDG_CACHE_HOME || join(homedir(), '.cache')
  return join(base, UPDATER_CACHE_DIR)
}
