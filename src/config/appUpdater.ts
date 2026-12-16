/** 自动更新偏好键（true 时启动应用自动检查更新）。 */
export const AUTO_UPDATE_PREFERENCE = 'autoUpdateEnabled'
/** 自动下载更新偏好键（开启自动更新后，发现新版直接后台下载）。 */
export const AUTO_DOWNLOAD_PREFERENCE = 'autoDownloadEnabled'
/** 检查更新间隔偏好键。 */
export const UPDATE_CHECK_INTERVAL_PREFERENCE = 'updateCheckInterval'

export const UPDATE_CHECK_INTERVALS = [
  { label: '30分钟', value: '30m', minutes: 30 },
  { label: '1小时', value: '1h', minutes: 60 },
  { label: '6小时', value: '6h', minutes: 360 },
  { label: '12小时', value: '12h', minutes: 720 },
] as const

export type UpdateCheckInterval = (typeof UPDATE_CHECK_INTERVALS)[number]['value']

export function resolveUpdateCheckInterval(value: unknown): UpdateCheckInterval {
  return UPDATE_CHECK_INTERVALS.find(interval => interval.value === value)?.value ?? '6h'
}

export function resolveCheckIntervalMinutes(value: unknown): number {
  const found = UPDATE_CHECK_INTERVALS.find(interval => interval.value === resolveUpdateCheckInterval(value))
  return found?.minutes ?? 360
}

export interface UpdaterPreferences {
  enabled: boolean
  autoDownload: boolean
  intervalMinutes: number
}

export const UPDATE_PREFERENCE_KEYS = [AUTO_UPDATE_PREFERENCE, AUTO_DOWNLOAD_PREFERENCE, UPDATE_CHECK_INTERVAL_PREFERENCE] as const

export function isUpdaterPreferenceKey(key: string): boolean {
  return (UPDATE_PREFERENCE_KEYS as readonly string[]).includes(key)
}

export function resolveUpdaterPreferences(preferences: Record<string, unknown>): UpdaterPreferences {
  const enabled = preferences[AUTO_UPDATE_PREFERENCE] !== false
  return {
    enabled,
    autoDownload: enabled && preferences[AUTO_DOWNLOAD_PREFERENCE] === true,
    intervalMinutes: resolveCheckIntervalMinutes(preferences[UPDATE_CHECK_INTERVAL_PREFERENCE]),
  }
}

/** 主进程向渲染进程推送更新状态的 IPC 通道。 */
export const UPDATER_EVENT_CHANNEL = 'updater:event'

export type UpdaterSnapshot =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'available'; version: string; releaseNotes?: string | null }
  | { status: 'not-available' }
  | { status: 'downloading'; percent: number }
  | { status: 'downloaded'; version: string }
  | UpdaterErrorSnapshot

export type UpdaterErrorKind = 'dev-mode' | 'check' | 'download' | 'install'
export type UpdaterRetryAction = 'check' | 'download' | 'install'

export interface UpdaterErrorSnapshot {
  status: 'error'
  kind: UpdaterErrorKind
  message: string
  retry: UpdaterRetryAction
  notify: boolean
  version?: string
}

export function updaterErrorSnapshot(kind: UpdaterErrorKind, message: string, options: { notify?: boolean; version?: string } = {}): UpdaterErrorSnapshot {
  return {
    status: 'error',
    kind,
    message,
    retry: kind === 'download' ? 'download' : kind === 'install' ? 'install' : 'check',
    notify: options.notify ?? true,
    ...(options.version ? { version: options.version } : {}),
  }
}
