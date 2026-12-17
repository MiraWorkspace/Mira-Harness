import { describe, expect, it } from 'vitest'
import {
  AUTO_DOWNLOAD_PREFERENCE,
  AUTO_UPDATE_PREFERENCE,
  UPDATE_CHECK_INTERVALS,
  UPDATE_CHECK_INTERVAL_PREFERENCE,
  isUpdaterPreferenceKey,
  resolveCheckIntervalMinutes,
  resolveUpdateCheckInterval,
  resolveUpdaterPreferences,
  updaterErrorMessage,
} from '../src/config/appUpdater'

describe('app updater preferences', () => {
  it('defaults to auto update on, auto download off and a 6 hour interval', () => {
    expect(resolveUpdaterPreferences({})).toEqual({ enabled: true, autoDownload: false, intervalMinutes: 360 })
  })

  it('disables automatic downloads whenever automatic updates are off', () => {
    expect(resolveUpdaterPreferences({
      [AUTO_UPDATE_PREFERENCE]: false,
      [AUTO_DOWNLOAD_PREFERENCE]: true,
      [UPDATE_CHECK_INTERVAL_PREFERENCE]: '30m',
    })).toEqual({ enabled: false, autoDownload: false, intervalMinutes: 30 })
  })

  it('supports the four configured intervals and falls back to 6 hours', () => {
    expect(UPDATE_CHECK_INTERVALS.map(item => item.value)).toEqual(['30m', '1h', '6h', '12h'])
    expect(resolveUpdateCheckInterval('1h')).toBe('1h')
    expect(resolveUpdateCheckInterval('unknown')).toBe('6h')
    expect(resolveCheckIntervalMinutes('12h')).toBe(720)
    expect(resolveCheckIntervalMinutes(undefined)).toBe(360)
  })

  it('recognizes only updater preference keys', () => {
    expect(isUpdaterPreferenceKey(AUTO_UPDATE_PREFERENCE)).toBe(true)
    expect(isUpdaterPreferenceKey(AUTO_DOWNLOAD_PREFERENCE)).toBe(true)
    expect(isUpdaterPreferenceKey(UPDATE_CHECK_INTERVAL_PREFERENCE)).toBe(true)
    expect(isUpdaterPreferenceKey('themeMode')).toBe(false)
  })
})

describe('updater error messages', () => {
  it('maps transport and download errors to readable Chinese', () => {
    expect(updaterErrorMessage('check', new Error('net::ERR_TIMED_OUT'))).toBe('连接更新服务器超时，请检查网络后重试')
    expect(updaterErrorMessage('check', new Error('net::ERR_INTERNET_DISCONNECTED'))).toBe('当前网络不可用，请检查网络连接后重试')
    expect(updaterErrorMessage('check', new Error('net::ERR_NAME_NOT_RESOLVED'))).toBe('无法连接更新服务器，请检查网络或代理后重试')
    expect(updaterErrorMessage('download', new Error('ERR_CHECKSUM_MISMATCH'))).toBe('更新包校验失败，请重新下载')
    expect(updaterErrorMessage('download', new Error('ENOSPC: no space left on device'))).toBe('磁盘空间不足，无法下载更新')
  })

  it('maps updater errors and hides raw technical details behind stage fallbacks', () => {
    expect(updaterErrorMessage('check', new Error('ERR_UPDATER_CHANNEL_FILE_NOT_FOUND: HttpError: 404'))).toBe('未找到当前平台的更新信息，请稍后重试')
    const raw = updaterErrorMessage('download', new Error('Error: unexpected stack\n at fetch (/tmp/a.ts:1:2)'))
    expect(raw).toBe('下载更新失败，请稍后重试')
    expect(raw).not.toContain('stack')
  })

  it('keeps readable Chinese messages and applies a stage fallback for unknown English errors', () => {
    expect(updaterErrorMessage('check', new Error('网络不可用'))).toBe('网络不可用')
    expect(updaterErrorMessage('install', new Error('安装被阻止'))).toBe('安装被阻止')
    expect(updaterErrorMessage('install', new Error('The operation could not be completed'))).toBe('安装更新失败，请重试')
    expect(updaterErrorMessage('check', '')).toBe('检查更新失败，请稍后重试')
  })
})
