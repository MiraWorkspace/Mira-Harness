import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import FileTrashPage from '../src/pages/backend/fileTrash/index.vue'
import { createVueNodeRenderer, withVueClientRender, type VueTestNode } from './helpers/vueNodeRenderer'

const host = vi.hoisted(() => ({ api: undefined as any }))

vi.mock('@/platform', () => ({ getPlatformApi: () => host.api }))
vi.mock('vue-router', () => ({ onBeforeRouteLeave: vi.fn() }))
vi.mock('../src/pages/backend/settings/components/SettingsPageShell.vue', () => ({ default: { setup: (_: unknown, { slots }: any) => () => h('main', slots.default?.()) } }))

const Page = withVueClientRender(FileTrashPage, new URL('../src/pages/backend/fileTrash/index.vue', import.meta.url))
const names = ['ElButton', 'ElInput', 'ElSelect', 'ElOption', 'ElInputNumber', 'ElSegmented', 'ElSwitch']
const components = Object.fromEntries(names.map(name => [name, defineComponent({ inheritAttrs: false, setup: (_: unknown, { attrs, slots }) => () => h(name, attrs, [slots.default?.(), slots.prefix?.(), slots.dropdown?.()]) })]))
components.AppIcon = defineComponent({ setup: () => () => h('i') })
const mounted: { unmount(): void }[] = []
async function drain() { for (let i = 0; i < 20; i++) { await Promise.resolve(); await nextTick() } }

beforeEach(() => {
  host.api = {
    getHarnessPermissionConfig: vi.fn(async () => ({
      globalDefaultMode: 'default',
      autoApproveEnabled: true,
      fullAccessEnabled: true,
      dangerousCommands: [],
      trashEnabled: true,
      trashRetentionDays: 7,
      trashDirName: 'trash',
      imageGenerationEnabled: false,
    })),
    saveHarnessPermissionConfig: vi.fn(async (config: Record<string, unknown>) => config),
    listHarnessTrash: vi.fn(async () => []),
  }
})
afterEach(() => mounted.splice(0).forEach(app => app.unmount()))

it('renders the recycle-bin switch as a segmented control and saves the preference', async () => {
  const renderer = createVueNodeRenderer()
  const { app } = renderer.mount(Page, {}, components)
  mounted.push(app)
  await drain()
  const text = (node: VueTestNode): string => node.text + node.children.map(text).join('')
  const find = (type: string, label: string) => renderer.all().find(node => node.type === type && (node.props['aria-label'] === label || text(node) === label))!

  expect(renderer.all().filter(node => node.type === 'ElSwitch')).toHaveLength(0)
  const toggle = find('ElSegmented', '启用回收站功能')
  expect(toggle.props['model-value']).toBe('on')
  expect(toggle.props.options).toEqual([
    { label: '关闭', value: 'off' },
    { label: '开启', value: 'on' },
  ])
  expect(find('ElInputNumber', '回收站保留天数').props.disabled).toBe(false)

  await (toggle.props['onUpdate:modelValue'] as (value: string) => Promise<void>)('off')
  await drain()
  expect(host.api.saveHarnessPermissionConfig).toHaveBeenLastCalledWith(expect.objectContaining({ trashEnabled: false }))
  expect(find('ElSegmented', '启用回收站功能').props['model-value']).toBe('off')
  expect(find('ElInputNumber', '回收站保留天数').props.disabled).toBe(true)
})
