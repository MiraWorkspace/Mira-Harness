import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import ConversationSettings from '../src/pages/backend/conversation/index.vue'
import { platformPreferences } from '../src/config/runtime'
import { createVueNodeRenderer, withVueClientRender, type VueTestNode } from './helpers/vueNodeRenderer'

const host = vi.hoisted(() => ({ api: undefined as any, permissionConfig: undefined as any }))

vi.mock('@/platform', async () => {
  const { platformPreferences } = await import('../src/config/runtime')
  return { getPlatformApi: () => host.api, getPreference: (key: string, fallback: unknown) => platformPreferences[key] ?? fallback }
})
vi.mock('@/platform/workbenchShortcuts', () => ({ miraShortcutLabel: (key: string) => `⌘${key}` }))
vi.mock('vue-router', () => ({ onBeforeRouteLeave: vi.fn() }))
vi.mock('element-plus', () => ({ ElMessage: { error: vi.fn() } }))
vi.mock('../src/pages/backend/settings/components/SettingsPageShell.vue', () => ({ default: { setup: (_: unknown, { slots }: any) => () => h('main', slots.default?.()) } }))

const Page = withVueClientRender(ConversationSettings, new URL('../src/pages/backend/conversation/index.vue', import.meta.url))
const components = Object.fromEntries(['ElSelect', 'ElOption', 'ElSegmented', 'ElSwitch', 'ElButton', 'ElRadioGroup', 'ElRadioButton'].map(name => [name, defineComponent({ inheritAttrs: false, setup: (_: unknown, { attrs, slots }) => () => h(name, attrs, slots.default?.()) })]))
const mounted: { unmount(): void }[] = []
async function drain() { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick() } }

function mount() {
  const renderer = createVueNodeRenderer()
  const { app } = renderer.mount(Page, {}, components)
  mounted.push(app)
  const text = (node: VueTestNode): string => node.text + node.children.map(text).join('')
  const find = (type: string, label: string) => renderer.all().find(node => node.type === type && (node.props['aria-label'] === label || text(node) === label))!
  const change = async (type: string, label: string, value: unknown) => {
    ;(find(type, label).props['onUpdate:modelValue'] as (value: unknown) => void)(value)
    await drain()
  }
  return { renderer, find, change }
}

beforeEach(() => {
  for (const key of Object.keys(platformPreferences)) delete platformPreferences[key]
  host.permissionConfig = {
    globalDefaultMode: 'default',
    autoApproveEnabled: true,
    fullAccessEnabled: true,
    dangerousCommands: [],
    trashEnabled: true,
    trashRetentionDays: 7,
    trashDirName: 'trash',
    imageGenerationEnabled: true,
    imageGenerationProviderId: 'provider-1',
    imageGenerationModelId: 'image-1',
  }
  host.api = {
    getHarnessPermissionConfig: vi.fn(async () => ({ ...host.permissionConfig })),
    saveHarnessPermissionConfig: vi.fn(async (config: Record<string, unknown>) => {
      host.permissionConfig = { ...host.permissionConfig, ...config }
      return { ...host.permissionConfig }
    }),
    listProviders: vi.fn(async () => [{
      id: 'provider-1',
      providerKey: 'custom',
      name: 'Provider',
      endpoint: 'http://localhost',
      enabled: true,
      authMode: 'none',
      models: [{ id: 'image-1', name: 'Image Model', enabled: true, modelType: 'image' }],
      hasApiKey: false,
      createdAt: 1,
      updatedAt: 1,
    }]),
    savePreference: vi.fn(async () => undefined),
  }
})

afterEach(() => { mounted.splice(0).forEach(app => app.unmount()) })

it('renders editable conversation settings as segmented controls except the image model and default permission', async () => {
  const view = mount(); await drain()
  expect(view.renderer.all().filter(node => node.type === 'ElSwitch')).toHaveLength(0)

  expect(view.find('ElSegmented', '显示上下文使用情况').props['model-value']).toBe('on')
  expect(view.find('ElSegmented', '发送快捷键').props.options).toEqual([
    { label: '按 Enter 键', value: 'enter' },
    { label: '按 ⌘Enter 键', value: 'mod-enter' },
  ])
  expect(view.find('ElSegmented', '运行中消息处理').props.options).toEqual([
    { label: '队列', value: 'queue' },
    { label: '引导', value: 'guide' },
  ])
  expect(view.find('ElSegmented', '模型与思考选择方式').props.options).toEqual([
    { label: '联合', value: 'combined' },
    { label: '分开', value: 'separate' },
  ])
  expect(view.find('ElSegmented', '允许对话生成图片').props['model-value']).toBe('on')
  expect(view.find('ElSegmented', '启用自动审核').props['model-value']).toBe('on')
  expect(view.find('ElSegmented', '启用完全访问权限').props['model-value']).toBe('on')
  expect(view.find('ElSelect', '图片生成模型').props['model-value']).toBe('provider-1/image-1')
  expect(view.find('ElRadioGroup', '新任务默认权限').props['model-value']).toBe('default')
})

it('saves conversation preferences and permission availability from segmented controls', async () => {
  const view = mount(); await drain()

  await view.change('ElSegmented', '显示上下文使用情况', 'off')
  expect(host.api.savePreference).toHaveBeenLastCalledWith('showContextUsage', false)
  expect(view.find('ElSegmented', '显示上下文使用情况').props['model-value']).toBe('off')

  await view.change('ElSegmented', '发送快捷键', 'mod-enter')
  expect(host.api.savePreference).toHaveBeenLastCalledWith('sendShortcut', 'mod-enter')
  expect(view.find('ElSegmented', '发送快捷键').props['model-value']).toBe('mod-enter')

  await view.change('ElSegmented', '运行中消息处理', 'guide')
  expect(host.api.savePreference).toHaveBeenLastCalledWith('followupMode', 'guide')
  expect(view.find('ElSegmented', '运行中消息处理').props['model-value']).toBe('guide')

  await view.change('ElSegmented', '模型与思考选择方式', 'separate')
  expect(host.api.savePreference).toHaveBeenLastCalledWith('modelPickerStyle', 'separate')
  expect(view.find('ElSegmented', '模型与思考选择方式').props['model-value']).toBe('separate')

  await view.change('ElSegmented', '允许对话生成图片', 'off')
  expect(host.api.saveHarnessPermissionConfig).toHaveBeenLastCalledWith(expect.objectContaining({ imageGenerationEnabled: false }))
  expect(view.find('ElSegmented', '允许对话生成图片').props['model-value']).toBe('off')
  expect(view.find('ElSelect', '图片生成模型')).toBeUndefined()

  await view.change('ElSegmented', '启用自动审核', 'off')
  expect(host.api.saveHarnessPermissionConfig).toHaveBeenLastCalledWith(expect.objectContaining({ autoApproveEnabled: false }))
  expect(view.find('ElSegmented', '启用自动审核').props['model-value']).toBe('off')

  await view.change('ElSegmented', '启用完全访问权限', 'off')
  expect(host.api.saveHarnessPermissionConfig).toHaveBeenLastCalledWith(expect.objectContaining({ fullAccessEnabled: false }))
  expect(view.find('ElSegmented', '启用完全访问权限').props['model-value']).toBe('off')
})
