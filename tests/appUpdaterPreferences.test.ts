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
