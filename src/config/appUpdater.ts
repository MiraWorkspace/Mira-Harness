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

const UPDATER_ERROR_FALLBACKS: Record<UpdaterErrorKind, string> = {
  'dev-mode': '当前为开发模式，无法检查更新',
  check: '检查更新失败，请稍后重试',
  download: '下载更新失败，请稍后重试',
  install: '安装更新失败，请重试',
}

const UPDATER_ERROR_MESSAGES: Array<readonly [RegExp, string]> = [
  [/\b(?:NET::)?ERR_TIMED_OUT\b|\bETIMEDOUT\b|\bCONNECTION_TIMED_OUT\b/i, '连接更新服务器超时，请检查网络后重试'],
  [/\b(?:NET::)?ERR_INTERNET_DISCONNECTED\b|\bENETUNREACH\b|\bENETDOWN\b/i, '当前网络不可用，请检查网络连接后重试'],
  [/\b(?:NET::)?ERR_(?:NAME_NOT_RESOLVED|CONNECTION_REFUSED|CONNECTION_RESET|CONNECTION_CLOSED|NETWORK_CHANGED|PROXY_CONNECTION_FAILED|FAILED)\b|\b(?:ECONNREFUSED|ECONNRESET|ECONNABORTED|EAI_AGAIN)\b/i, '无法连接更新服务器，请检查网络或代理后重试'],
  [/\b(?:NET::)?ERR_(?:CERT_[A-Z0-9_]+|SSL_[A-Z0-9_]+)\b|SELF_SIGNED_CERT|UNABLE_TO_VERIFY_LEAF_SIGNATURE/i, '无法建立安全连接，请检查网络或代理设置后重试'],
  [/ERR_CHECKSUM_MISMATCH|CHECKSUM MISMATCH/i, '更新包校验失败，请重新下载'],
  [/ERR_UPDATER_CHANNEL_FILE_NOT_FOUND|HTTP(?:ERROR| ERROR)?[:\s]+404|STATUS(?: CODE)?[:\s]+404/i, '未找到当前平台的更新信息，请稍后重试'],
  [/ERR_UPDATER_NO_PUBLISHED_VERSIONS|ERR_UPDATER_LATEST_VERSION_NOT_FOUND/i, '暂未找到可用的更新版本'],
  [/ERR_UPDATER_INVALID_RELEASE_FEED|ERR_UPDATER_INVALID_VERSION/i, '更新信息解析失败，请稍后重试'],
  [/ERR_UPDATER_INVALID_PROVIDER_CONFIGURATION|ERR_UPDATER_UNSUPPORTED_PROVIDER/i, '更新服务配置异常，请联系支持'],
  [/\bENOSPC\b|NO SPACE LEFT/i, '磁盘空间不足，无法下载更新'],
  [/\b(?:EACCES|EPERM)\b|PERMISSION DENIED|ACCESS IS DENIED/i, '没有权限写入更新文件，请检查权限后重试'],
  [/\bEBUSY\b|BEING USED BY ANOTHER PROCESS|FILE IS IN USE/i, '更新文件被占用，请关闭相关程序后重试'],
  [/\bENOENT\b|NO SUCH FILE/i, '未找到已下载的更新文件，请重新下载'],
  [/HTTP(?:ERROR| ERROR)?[:\s]+40[39]|STATUS(?: CODE)?[:\s]+40[39]/i, '更新服务器暂时拒绝请求，请稍后重试'],
  [/HTTP(?:ERROR| ERROR)?[:\s]+5\d\d|STATUS(?: CODE)?[:\s]+5\d\d/i, '更新服务器暂时不可用，请稍后重试'],
]

function updaterErrorDetails(error: unknown): string {
  if (error instanceof Error) {
    const code = 'code' in error && typeof (error as { code?: unknown }).code === 'string' ? (error as { code: string }).code : ''
    return `${code} ${error.message}`.trim()
  }
  if (typeof error === 'string') return error.trim()
  if (error && typeof error === 'object') {
    const record = error as { code?: unknown; message?: unknown }
    return `${typeof record.code === 'string' ? record.code : ''} ${typeof record.message === 'string' ? record.message : ''}`.trim()
  }
  return String(error ?? '').trim()
}

function isReadableChineseMessage(value: string) {
  return /[\u3400-\u9fff]/.test(value)
    && !/[\r\n]/.test(value)
    && value.length <= 160
    && !/\b(?:ERR_[A-Z0-9_]+|E[A-Z0-9_]{2,}|ECONN[A-Z]+|ETIMEDOUT|ENOSPC|EACCES|EPERM|EBUSY|ENOENT)\b/i.test(value)
    && !/\b(?:HTTP|STATUS(?: CODE)?):?\s*\d{3}\b/i.test(value)
    && !/\b(?:Error|TypeError|ReferenceError|SyntaxError):/.test(value)
    && !/https?:\/\//i.test(value)
    && !/\bat\s+\S+\s+\(.+:\d+:\d+\)/.test(value)
}

/** Convert updater/network errors into readable user-facing text; raw diagnostics stay in main-process logs. */
export function updaterErrorMessage(kind: UpdaterErrorKind, error: unknown): string {
  const detail = updaterErrorDetails(error)
  if (!detail) return UPDATER_ERROR_FALLBACKS[kind]
  for (const [pattern, message] of UPDATER_ERROR_MESSAGES) {
    if (pattern.test(detail)) return message
  }
  if (/\bERR_UPDATER_[A-Z0-9_]+\b/i.test(detail)) return UPDATER_ERROR_FALLBACKS[kind]
  if (isReadableChineseMessage(detail)) return detail
  return UPDATER_ERROR_FALLBACKS[kind]
}
