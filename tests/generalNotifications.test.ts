import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import General from '../src/pages/backend/general/index.vue'
import { platformPreferences } from '../src/config/runtime'
import { createVueNodeRenderer, withVueClientRender, type VueTestNode } from './helpers/vueNodeRenderer'

const host = vi.hoisted(() => ({ api: undefined as any, error: vi.fn() }))
vi.mock('@/platform', async () => {
  const { platformPreferences } = await import('../src/config/runtime')
  return { getPlatformApi: () => host.api, getPreference: (key: string, fallback: unknown) => platformPreferences[key] ?? fallback }
})
vi.mock('vue-router', () => ({ onBeforeRouteLeave: vi.fn() }))
vi.mock('element-plus', () => ({ ElMessage: { error: host.error } }))
vi.mock('../src/pages/backend/settings/components/SettingsPageShell.vue', () => ({ default: { setup: (_: unknown, { slots }: any) => () => h('main', slots.default?.()) } }))
vi.mock('../src/pages/backend/appearance/components/AppearanceSettings.vue', () => ({ default: { render: () => null } }))
const Page = withVueClientRender(General, new URL('../src/pages/backend/general/index.vue', import.meta.url))
const components = Object.fromEntries(['ElSelect', 'ElOption', 'ElSegmented', 'ElButton'].map(name => [name, defineComponent({ inheritAttrs: false, setup: (_: unknown, { attrs, slots }) => () => h(name, attrs, slots.default?.()) })]))
const mounted: { unmount(): void }[] = []
async function drain() { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick() } }
function mount() {
  const renderer = createVueNodeRenderer(), { app } = renderer.mount(Page, {}, components); mounted.push(app)
  const text = (node: VueTestNode): string => node.text + node.children.map(text).join('')
  const find = (type: string, label: string) => renderer.all().find(node => node.type === type && (node.props['aria-label'] === label || text(node) === label))!
  return { renderer, text: () => text(renderer.root), find, change: async (type: string, label: string, value: unknown) => { (find(type, label).props['onUpdate:modelValue'] as any)(value); await drain() } }
}
beforeEach(() => {
  for (const key of Object.keys(platformPreferences)) delete platformPreferences[key]
  host.error.mockClear()
  host.api = { getSnapshot: vi.fn(async () => ({ preferences: {} })), getNotificationStatus: vi.fn(async () => ({ supported: true, settingsAvailable: true })), savePreference: vi.fn(async () => undefined), openNotificationSettings: vi.fn(async () => undefined) }
  vi.stubGlobal('window', new EventTarget())
})
afterEach(() => { mounted.splice(0).forEach(app => app.unmount()); vi.unstubAllGlobals() })

it('places working notification controls above Window, omits Dot, and saves the full preference', async () => {
  const view = mount(); await drain()
  const headings = view.renderer.all().filter(node => node.type === 'h2').map(node => node.text)
  expect(headings).toEqual(['外观', '通知', '窗口']); expect(view.text()).not.toContain('Dot')
  const completionNotification = view.find('ElSegmented', '轮次完成通知')
  expect(completionNotification.props['model-value']).toBe('unfocused')
  expect(completionNotification.props.options).toEqual([
    { label: '从不', value: 'never' },
    { label: '仅在未聚焦时', value: 'unfocused' },
    { label: '始终', value: 'always' },
  ])
  await view.change('ElSegmented', '轮次完成通知', 'always')
  await view.change('ElSegmented', '启用权限通知', 'off')
  await view.change('ElSegmented', '启用问题通知', 'off')
  await view.change('ElSelect', '通知提示音', 'silent')
  expect(host.api.savePreference).toHaveBeenLastCalledWith('desktopNotifications', { completion: 'always', permissions: false, questions: false, sound: 'silent' })
  await (view.find('ElButton', '打开系统设置').props.onClick as any)()
  expect(host.api.openNotificationSettings).toHaveBeenCalledOnce()
})

it('keeps the previous value when saving fails and refreshes support after returning from system settings', async () => {
  const view = mount(); await drain()
  host.api.savePreference.mockRejectedValueOnce(new Error('磁盘写入失败'))
  await view.change('ElSegmented', '轮次完成通知', 'never')
  expect(view.find('ElSegmented', '轮次完成通知').props['model-value']).toBe('unfocused')
  expect(host.error).toHaveBeenCalledWith('磁盘写入失败')
  host.api.getNotificationStatus.mockResolvedValueOnce({ supported: false, settingsAvailable: true })
  window.dispatchEvent(new Event('focus')); await drain()
  expect(view.text()).toContain('系统不支持桌面通知')
  expect(view.find('ElSegmented', '轮次完成通知').props.disabled).toBe(true)
  expect(view.find('ElSegmented', '启用问题通知').props.disabled).toBe(true)
})

it('renders runtime and window choices as segmented controls and saves them', async () => {
  const view = mount(); await drain()
  expect(view.find('ElSegmented', 'Chrome 硬件加速').props['model-value']).toBe('on')
  expect(view.find('ElSegmented', '保持电脑运行').props['model-value']).toBe('off')
  expect(view.find('ElSegmented', '启用权限通知').props['model-value']).toBe('on')
  expect(view.find('ElSegmented', '启用问题通知').props['model-value']).toBe('on')

  await view.change('ElSegmented', 'Chrome 硬件加速', 'off')
  expect(host.api.savePreference).toHaveBeenLastCalledWith('desktopChromiumHardwareAccelerationEnabled', false)
  expect(view.find('ElSegmented', 'Chrome 硬件加速').props['model-value']).toBe('off')

  await view.change('ElSegmented', '保持电脑运行', 'on')
  expect(host.api.savePreference).toHaveBeenLastCalledWith('keepComputerAwake', true)
  expect(view.find('ElSegmented', '保持电脑运行').props['model-value']).toBe('on')

  const startupWindow = view.find('ElSegmented', '启动时')
  expect(startupWindow.props['model-value']).toBe('maximized')
  expect(startupWindow.props.options).toEqual([
    { label: '窗口最大化', value: 'maximized' },
    { label: '保持上次', value: 'restore' },
  ])
  await view.change('ElSegmented', '启动时', 'restore')
  expect(host.api.savePreference).toHaveBeenLastCalledWith('startupWindowBehavior', 'restore')
  expect(view.find('ElSegmented', '启动时').props['model-value']).toBe('restore')

  const closeWindow = view.find('ElSegmented', '关闭窗口时')
  expect(closeWindow.props['model-value']).toBe('background')
  expect(closeWindow.props.options).toEqual([
    { label: '保持后台运行', value: 'background' },
    { label: '退出 Mira', value: 'quit' },
  ])
  await view.change('ElSegmented', '关闭窗口时', 'quit')
  expect(host.api.savePreference).toHaveBeenLastCalledWith('closeWindowBehavior', 'quit')
  expect(view.find('ElSegmented', '关闭窗口时').props['model-value']).toBe('quit')
})
