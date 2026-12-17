import { ipcMain } from 'electron'
import type { MiraAppUpdater } from '../services/appUpdater'

export function registerUpdaterIpc(appUpdater: MiraAppUpdater) {
  ipcMain.handle('updater:snapshot', () => appUpdater.getSnapshot())
  ipcMain.handle('updater:check', () => appUpdater.check(true))
  ipcMain.handle('updater:download', () => appUpdater.download())
  ipcMain.handle('updater:cancel', () => appUpdater.cancel())
  ipcMain.handle('updater:install', () => appUpdater.quitAndInstall())
}
