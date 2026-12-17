// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App } from 'vue'
import UpdateReadyToast from '../src/components/UpdateReadyToast.vue'
import { platformPreferences } from '../src/config/runtime'
import { updaterErrorSnapshot, type UpdaterSnapshot } from '../src/config/appUpdater'

const host = vi.hoisted(() => ({ api: undefined as any, listeners: new Set<(value: UpdaterSnapshot) => void>() }))
vi.mock('@/platform', async () => {
  const { platformPreferences } = await import('../src/config/runtime')
  return { getPlatformApi: () => host.api, getPreference: (key: string, fallback: unknown) => platformPreferences[key] ?? fallback }
})

let app: App | undefined
let container: HTMLDivElement
async function drain() { for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick() } }

async function mount(initial: UpdaterSnapshot) {
  host.listeners.clear()
  host.api = {
    updater: {
      getSnapshot: vi.fn(async () => initial),
      install: vi.fn(async () => undefined),
      download: vi.fn(async () => undefined),
      check: vi.fn(async () => undefined),
      onEvent: (listener: (value: UpdaterSnapshot) => void) => { host.listeners.add(listener); return () => host.listeners.delete(listener) },
    },
  }
  container = document.createElement('div')
  document.body.append(container)
  app = createApp(UpdateReadyToast)
  app.component('AppIcon', defineComponent({ setup: () => () => h('span', { class: 'app-icon-stub' }) }))
  app.mount(container)
  await drain()
  const emit = async (snapshot: UpdaterSnapshot) => { for (const listener of host.listeners) listener(snapshot); await drain() }
  const toast = () => container.querySelector<HTMLElement>('.update-ready-toast')
  return { emit, toast }
}

beforeEach(() => { for (const key of Object.keys(platformPreferences)) delete platformPreferences[key] })
afterEach(() => { app?.unmount(); container?.remove(); app = undefined })

it('shows a ready-to-install toast with an install action and dismisses it', async () => {
  const view = await mount({ status: 'downloaded', version: '0.2.0' })
  expect(view.toast()?.textContent).toContain('新版本已就绪')
  expect(view.toast()?.textContent).toContain('0.2.0')
  expect(view.toast()?.textContent).toContain('立即安装')
  container.querySelector<HTMLButtonElement>('.update-ready-toast__install')!.click()
  await drain()
  expect(host.api.updater.install).toHaveBeenCalledOnce()
  container.querySelector<HTMLButtonElement>('.update-ready-toast__close')!.click()
  await drain()
  expect(view.toast()).toBeNull()
})

it('hides the toast when automatic updates are off and clears it on a new event', async () => {
  const view = await mount({ status: 'downloaded', version: '0.2.0' })
  platformPreferences.autoUpdateEnabled = false
  await drain()
  expect(view.toast()).toBeNull()
  platformPreferences.autoUpdateEnabled = true
  await drain()
  expect(view.toast()).not.toBeNull()
  await view.emit({ status: 'checking' })
  expect(view.toast()).toBeNull()
})

it('replaces the ready prompt with one retryable error toast for manual failures only', async () => {
  const view = await mount({ status: 'downloaded', version: '0.2.0' })
  await view.emit(updaterErrorSnapshot('download', '网络不可用', { notify: true, version: '0.2.0' }))
  expect(view.toast()?.textContent).toContain('下载更新失败')
  expect(view.toast()?.textContent).toContain('网络不可用')
  expect(view.toast()?.textContent).not.toContain('新版本已就绪')
  container.querySelector<HTMLButtonElement>('.update-ready-toast__install')!.click()
  await drain()
  expect(host.api.updater.download).toHaveBeenCalledOnce()
  await view.emit(updaterErrorSnapshot('check', '后台检查失败', { notify: false }))
  expect(view.toast()).toBeNull()
  await view.emit(updaterErrorSnapshot('dev-mode', '当前为开发模式，无法检查更新'))
  expect(view.toast()?.textContent).toContain('当前为开发模式，无法检查更新')
})

it('shows a readable Chinese message instead of a raw network error code', async () => {
  const view = await mount({ status: 'idle' })
  await view.emit(updaterErrorSnapshot('check', 'net::ERR_TIMED_OUT', { notify: true }))
  expect(view.toast()?.textContent).toContain('检查更新失败')
  expect(view.toast()?.textContent).toContain('连接更新服务器超时，请检查网络后重试')
  expect(view.toast()?.textContent).not.toContain('net::ERR_TIMED_OUT')
})
