import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import AboutPage from '../src/pages/backend/about/index.vue'
import { platformPreferences } from '../src/config/runtime'
import { updaterErrorSnapshot, type UpdaterSnapshot } from '../src/config/appUpdater'
import { createVueNodeRenderer, withVueClientRender, type VueTestNode } from './helpers/vueNodeRenderer'

const host = vi.hoisted(() => ({ api: undefined as any, listeners: new Set<(snapshot: UpdaterSnapshot) => void>() }))

vi.mock('@/platform', async () => {
  const { platformPreferences } = await import('../src/config/runtime')
  return { getPlatformApi: () => host.api, getPreference: (key: string, fallback: unknown) => platformPreferences[key] ?? fallback }
})
vi.mock('../src/pages/backend/settings/components/SettingsPageShell.vue', () => ({ default: { setup: (_: unknown, { slots }: any) => () => h('main', slots.default?.()) } }))
vi.mock('@/asset/mira-logo.png', () => ({ default: 'mira-logo.png' }))
vi.mock('@/asset/paymentCode.jpg', () => ({ default: 'payment-code.jpg' }))

const Page = withVueClientRender(AboutPage, new URL('../src/pages/backend/about/index.vue', import.meta.url))
const components = Object.fromEntries(['ElSegmented', 'ElProgress', 'ElButton', 'ElPopover'].map(name => [name, defineComponent({ inheritAttrs: false, setup: (_: unknown, { attrs, slots }) => () => h(name, attrs, slots.default?.()) })]))
components.AppIcon = defineComponent({ inheritAttrs: false, setup: (_: unknown, { attrs }) => () => h('span', { class: 'app-icon-stub', ...attrs }) })
const mounted: { unmount(): void }[] = []
async function drain() { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick() } }

function mount(snapshot: UpdaterSnapshot = { status: 'idle' }) {
  host.listeners.clear()
  host.api = {
    getSnapshot: vi.fn(async () => snapshot),
    savePreference: vi.fn(async () => undefined),
    updater: {
      getSnapshot: vi.fn(async () => snapshot),
      check: vi.fn(async () => undefined),
      download: vi.fn(async () => undefined),
      cancel: vi.fn(async () => ({ status: 'available', version: '0.2.0' })),
      install: vi.fn(async () => undefined),
      onEvent: (listener: (value: UpdaterSnapshot) => void) => { host.listeners.add(listener); return () => host.listeners.delete(listener) },
    },
  }
  const renderer = createVueNodeRenderer()
  const { app } = renderer.mount(Page, {}, components)
  mounted.push(app)
  const find = (label: string) => renderer.all().find(node => node.type === 'ElSegmented' && node.props['aria-label'] === label)!
  const hasClass = (node: VueTestNode, name: string) => String(node.props.class ?? '').split(/\s+/).includes(name)
  const button = () => renderer.all().find(node => node.type === 'button' && hasClass(node, 'about-update'))!
  const cancelButton = () => renderer.all().find(node => node.type === 'button' && hasClass(node, 'about-update-cancel'))
  const fill = () => renderer.all().find(node => String(node.props.class ?? '').includes('about-update__fill'))!
  const fillTransform = () => (fill().props.style as { transform?: string } | undefined)?.transform
  const emit = async (snapshot: UpdaterSnapshot) => { for (const listener of host.listeners) listener(snapshot); await drain() }
  const hasStatusRow = () => renderer.all().some(node => String(node.props.class ?? '').includes('about-update-status'))
  return { renderer, find, button, cancelButton, fillTransform, emit, hasStatusRow, text: () => { const collect = (node: VueTestNode): string => node.text + node.children.map(collect).join(''); return collect(renderer.root) } }
}

beforeEach(() => {
  for (const key of Object.keys(platformPreferences)) delete platformPreferences[key]
})
afterEach(() => { mounted.splice(0).forEach(app => app.unmount()) })

it('renders magpie-style segmented settings and saves preferences', async () => {
  const view = mount(); await drain()
  expect(view.find('自动更新').props['model-value']).toBe('on')
  expect(view.find('检查更新间隔').props['model-value']).toBe('6h')
  expect(view.find('自动下载更新').props['model-value']).toBe('off')
  expect(view.find('检查更新间隔').props.options.map((item: { label: string }) => item.label)).toEqual(['30分钟', '1小时', '6小时', '12小时'])

  await (view.find('检查更新间隔').props['onUpdate:modelValue'] as (value: string) => Promise<void>)('30m')
  expect(host.api.savePreference).toHaveBeenCalledWith('updateCheckInterval', '30m')
  expect(view.find('检查更新间隔').props['model-value']).toBe('30m')

  await (view.find('自动下载更新').props['onUpdate:modelValue'] as (value: string) => Promise<void>)('on')
  expect(host.api.savePreference).toHaveBeenCalledWith('autoDownloadEnabled', true)
  expect(view.find('自动下载更新').props['model-value']).toBe('on')
})

it('disables dependent settings when automatic updates are off', async () => {
  platformPreferences.autoUpdateEnabled = false
  const view = mount(); await drain()
  expect(view.find('检查更新间隔').props.disabled).toBe(true)
  expect(view.find('自动下载更新').props.disabled).toBe(true)
})

it('shows update states only on the action button without the old status row', async () => {
  const view = mount(); await drain()
  expect(view.button().props.disabled).toBe(false)
  expect(view.button().props['data-state']).toBe('idle')
  expect(view.fillTransform()).toBe('scaleX(0)')
  expect(view.cancelButton()).toBeUndefined()
  expect(view.hasStatusRow()).toBe(false)

  await (view.button().props.onClick as () => Promise<void>)()
  expect(host.api.updater.check).toHaveBeenCalledOnce()

  await view.emit({ status: 'checking' })
  expect(view.button().children.map(node => node.text).join('')).toContain('检查中…')
  expect(view.button().props.disabled).toBe(true)
  expect(view.button().props['data-state']).toBe('checking')
  expect(view.fillTransform()).toBe('scaleX(0)')
  expect(view.cancelButton()).toBeUndefined()
  expect(view.text()).not.toContain('正在检查更新…')
  expect(view.hasStatusRow()).toBe(false)

  await view.emit({ status: 'available', version: '0.2.0' })
  expect(view.button().children.map(node => node.text).join('')).toContain('下载更新')
  expect(view.button().props['data-state']).toBe('available')
  expect(view.fillTransform()).toBe('scaleX(0)')
  expect(view.cancelButton()).toBeUndefined()
  expect(view.text()).not.toContain('发现新版本 v0.2.0')
  expect(view.hasStatusRow()).toBe(false)
  await (view.button().props.onClick as () => Promise<void>)()
  expect(host.api.updater.download).toHaveBeenCalledOnce()

  await view.emit({ status: 'downloading', percent: 42 })
  expect(view.button().children.map(node => node.text).join('')).toContain('下载中 42%')
  expect(view.button().props['data-state']).toBe('downloading')
  expect(view.fillTransform()).toBe('scaleX(0.42)')
  expect(view.cancelButton()?.props['aria-label']).toBe('取消下载')
  await (view.cancelButton()!.props.onClick as () => Promise<void>)()
  expect(host.api.updater.cancel).toHaveBeenCalledOnce()
  expect(view.text()).not.toContain('正在下载更新…')
  expect(view.button().props.disabled).toBe(true)
  expect(view.hasStatusRow()).toBe(false)

  await view.emit({ status: 'downloaded', version: '0.2.0' })
  expect(view.button().children.map(node => node.text).join('')).toContain('立即安装')
  expect(view.button().props['data-state']).toBe('downloaded')
  expect(view.fillTransform()).toBe('scaleX(1)')
  expect(view.cancelButton()).toBeUndefined()
  expect(view.text()).not.toContain('新版本 v0.2.0 已就绪')
  expect(view.button().props.disabled).toBe(false)
  await (view.button().props.onClick as () => Promise<void>)()
  expect(host.api.updater.install).toHaveBeenCalledOnce()

  await view.emit({ status: 'not-available' })
  expect(view.button().children.map(node => node.text).join('')).toContain('检查更新')
  expect(view.button().props['data-state']).toBe('not-available')
  expect(view.fillTransform()).toBe('scaleX(0)')
  expect(view.cancelButton()).toBeUndefined()
  expect(view.text()).not.toContain('当前已是最新版本')
  expect(view.hasStatusRow()).toBe(false)
  await view.emit(updaterErrorSnapshot('check', '网络不可用', { notify: true }))
  expect(view.text()).not.toContain('网络不可用')
  expect(view.button().children.map(node => node.text).join('')).toContain('重试检查')
  expect(view.button().props['data-state']).toBe('error')
  expect(view.fillTransform()).toBe('scaleX(0)')
  expect(view.cancelButton()).toBeUndefined()
  expect(view.hasStatusRow()).toBe(false)
  await view.emit(updaterErrorSnapshot('dev-mode', '当前为开发模式，无法检查更新'))
  expect(view.text()).not.toContain('当前为开发模式，无法检查更新')
  expect(view.text()).not.toContain('网络不可用')
})

it('retries the failed stage instead of always re-checking', async () => {
  const view = mount(); await drain()
  await view.emit(updaterErrorSnapshot('download', '下载中断', { notify: true, version: '0.2.0' }))
  expect(view.button().children.map(node => node.text).join('')).toContain('重试下载')
  await (view.button().props.onClick as () => Promise<void>)()
  expect(host.api.updater.download).toHaveBeenCalledOnce()
  await view.emit(updaterErrorSnapshot('install', '安装被阻止', { notify: true, version: '0.2.0' }))
  expect(view.button().children.map(node => node.text).join('')).toContain('重试安装')
  await (view.button().props.onClick as () => Promise<void>)()
  expect(host.api.updater.install).toHaveBeenCalledOnce()
})
