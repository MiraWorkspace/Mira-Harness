import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { app } from 'electron'

const mocks = vi.hoisted(() => {
  const window = {
    on: vi.fn(),
    once: vi.fn(),
    webContents: { setWindowOpenHandler: vi.fn(), on: vi.fn(), send: vi.fn() },
    loadFile: vi.fn(),
    loadURL: vi.fn(),
  }
  return { window, createMiraMainWindow: vi.fn(() => window) }
})

vi.mock('electron', () => ({
  app: {},
  BrowserWindow: class {},
  Menu: {},
  nativeImage: {},
  screen: {},
  session: { fromPartition: vi.fn(() => ({})) },
  shell: {},
  Tray: class {},
}))
vi.mock('../electron/bootstrap/miraAbout', () => ({ showMiraAboutDialog: vi.fn() }))
vi.mock('../electron/bootstrap/miraTextContextMenu', () => ({ setupMiraTextContextMenu: vi.fn() }))
vi.mock('../electron/bootstrap/resourceManager', () => ({ isResourceManagerWindow: vi.fn(), openResourceManager: vi.fn() }))
vi.mock('../electron/bootstrap/miraDesktopZoom', () => ({ alignMiraTrafficLights: vi.fn(), applyMiraZoom: vi.fn(), miraTrafficLightPosition: vi.fn(), miraZoomLevel: vi.fn() }))
vi.mock('../electron/bootstrap/miraMainWindow', () => ({
  createMiraMainWindow: mocks.createMiraMainWindow,
  focusedMiraWindow: vi.fn(),
  miraWindows: vi.fn(() => []),
}))
vi.mock('../electron/security/hostedBrowser', () => ({
  HOSTED_BROWSER_PARTITION: 'persist:hosted',
  WORKBENCH_BROWSER_PARTITION: 'persist:workbench',
  configureMiraBrowserSession: vi.fn(),
  configureWorkbenchPopupHandling: vi.fn(),
  isAllowedHostedBrowserUrl: vi.fn(() => true),
  isMiraBrowserPartition: vi.fn(() => true),
}))
vi.mock('../electron/windowShortcuts', () => ({ shouldBlockReloadShortcut: vi.fn(() => false) }))
vi.mock('../electron/security/shellNavigation', () => ({ isTrustedShellNavigation: vi.fn(() => true) }))

import { createMainWindow } from '../electron/bootstrap/windowManager'

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!
const originalResourcesPath = Object.getOwnPropertyDescriptor(process, 'resourcesPath')
const options = { getCloseWindowBehavior: () => 'background' as const, isQuitting: () => false }

describe('Windows main window icon', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete (app as { isPackaged?: boolean }).isPackaged
    vi.stubGlobal('__dirname', '/app/out/main')
  })

  afterEach(() => {
    Object.defineProperty(process, 'platform', originalPlatform)
    if (originalResourcesPath) Object.defineProperty(process, 'resourcesPath', originalResourcesPath)
    else Reflect.deleteProperty(process, 'resourcesPath')
    vi.unstubAllGlobals()
  })

  it('passes the Mira icon to the Windows window constructor', () => {
    Object.defineProperty(process, 'platform', { configurable: true, value: 'win32' })

    createMainWindow(options)

    expect(mocks.createMiraMainWindow).toHaveBeenCalledWith(expect.objectContaining({
      icon: expect.stringMatching(/src[\\/]asset[\\/]mira\.ico$/),
    }))
  })

  it('uses the unpacked icon path in packaged builds', () => {
    Object.defineProperty(process, 'platform', { configurable: true, value: 'win32' })
    Object.defineProperty(process, 'resourcesPath', { configurable: true, value: '/app/resources' })
    Object.assign(app, { isPackaged: true })

    createMainWindow(options)

    expect(mocks.createMiraMainWindow).toHaveBeenCalledWith(expect.objectContaining({
      icon: expect.stringMatching(/app\.asar\.unpacked[\\/]src[\\/]asset[\\/]mira\.ico$/),
    }))
  })

  it('does not override the icon on other platforms', () => {
    Object.defineProperty(process, 'platform', { configurable: true, value: 'darwin' })

    createMainWindow(options)

    expect(mocks.createMiraMainWindow.mock.calls[0]?.[0]).not.toHaveProperty('icon')
  })
})
