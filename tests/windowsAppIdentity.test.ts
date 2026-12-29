import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const manifest = JSON.parse(readFileSync('package.json', 'utf8'))

describe('Windows 应用标识', () => {
  it('安装版使用独立 AUMID，不与开发态 Electron 快捷方式冲突', () => {
    expect(manifest.build.win.appId).not.toBe(manifest.build.appId)
  })

  it('固定安装器 GUID，改 appId 不影响静默升级与卸载', () => {
    expect(manifest.build.nsis.guid).toBe('ce7cc8eb-6a29-5ca5-8f07-de4c46da180f')
  })

  it('运行时与安装器写入快捷方式的 AUMID 同源', () => {
    const source = readFileSync('electron/main.ts', 'utf8')
    expect(source).toContain('app.setAppUserModelId(app.isPackaged ? build.win.appId : build.appId)')
  })

  it('安装脚本在升级路径上重写快捷方式 AUMID', () => {
    const installer = readFileSync('build/installer.nsh', 'utf8')
    expect(installer).toContain('WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"')
    expect(installer).toContain('WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"')
  })
})
