import { ipcRenderer } from 'electron'
import { UPDATER_EVENT_CHANNEL } from '../../src/config/appUpdater'
import type { UpdaterSnapshot } from '../../src/config/appUpdater'

export const updaterApi = {
  getSnapshot: () => ipcRenderer.invoke('updater:snapshot') as Promise<UpdaterSnapshot>,
  check: () => ipcRenderer.invoke('updater:check') as Promise<UpdaterSnapshot>,
  download: () => ipcRenderer.invoke('updater:download') as Promise<void>,
  cancel: () => ipcRenderer.invoke('updater:cancel') as Promise<UpdaterSnapshot>,
  install: () => ipcRenderer.invoke('updater:install') as Promise<void>,
  onEvent: (listener: (snapshot: UpdaterSnapshot) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, snapshot: UpdaterSnapshot) => listener(snapshot)
    ipcRenderer.on(UPDATER_EVENT_CHANNEL, handler)
    return () => ipcRenderer.removeListener(UPDATER_EVENT_CHANNEL, handler)
  },
}
