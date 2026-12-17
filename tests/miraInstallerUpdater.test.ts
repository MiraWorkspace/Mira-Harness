import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const host = vi.hoisted(() => ({
  app: {
    getVersion: () => '0.1.1-beta.1',
    getName: () => 'Mira',
    getAppPath: () => '/tmp/mira-test-app',
    isPackaged: true,
  },
  shell: { openPath: vi.fn(async () => '') },
}))

vi.mock('electron', () => ({ ...host, default: host }))

const updater = await import('electron-updater')
const { MiraInstallerUpdater } = await import('../electron/services/appUpdater')

let temp = ''

beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), 'mira-installer-updater-'))
})

afterEach(async () => {
  await rm(temp, { recursive: true, force: true })
  vi.restoreAllMocks()
})

it('downloads the DMG from a macOS update manifest instead of the ZIP', async () => {
  const config = join(temp, 'app-update.yml')
  await writeFile(config, 'provider: github\nowner: MiraWorkspace\nrepo: Mira-Harness\nupdaterCacheDirName: mira-test-updater\n', 'utf8')
  const content = Buffer.from('dmg-content')
  const called: URL[] = []
  const adapter = {
    version: '0.1.1-beta.1',
    name: 'Mira',
    isPackaged: true,
    appUpdateConfigPath: config,
    userDataPath: join(temp, 'user-data'),
    baseCachePath: join(temp, 'Library', 'Caches'),
    whenReady: async () => undefined,
    quit: () => undefined,
    relaunch: () => undefined,
    onQuit: () => undefined,
  }
  const instance = new MiraInstallerUpdater(adapter)
  instance.updateConfigPath = config
  ;(instance as unknown as { httpExecutor: { download: (url: URL, destination: string) => Promise<string> } }).httpExecutor = {
    download: async (url, destination) => {
      called.push(url)
      await writeFile(destination, content)
      return destination
    },
  }
  const dmg = { url: 'https://example.test/Mira-0.2.0-arm64.dmg', sha512: 'dmg-sha', size: content.length }
  const zip = { url: 'https://example.test/Mira-0.2.0-arm64-mac.zip', sha512: 'zip-sha', size: 1 }
  const downloaded: string[] = []
  instance.on('update-downloaded', event => downloaded.push(event.downloadedFile))

  const result = await (instance as unknown as {
    doDownloadUpdate(options: unknown): Promise<{ updateFile: string }>
  }).doDownloadUpdate({
    updateInfoAndProvider: {
      info: { version: '0.2.0', files: [zip, dmg], path: 'Mira-0.2.0-arm64-mac.zip', sha512: 'zip-sha', releaseDate: '' },
      provider: {
        resolveFiles: () => [
          { url: new URL(zip.url), info: zip },
          { url: new URL(dmg.url), info: dmg },
        ],
      },
    },
    requestHeaders: {},
    cancellationToken: new updater.CancellationToken(),
    disableDifferentialDownload: true,
  })

  expect(called.map(url => url.href)).toEqual([dmg.url])
  expect(result.updateFile).toBe(join(temp, 'Library', 'Caches', 'mira-test-updater', 'pending', 'Mira-0.2.0-arm64.dmg'))
  expect(downloaded).toEqual([result.updateFile])
  expect(await readFile(result.updateFile, 'utf8')).toBe('dmg-content')
})
