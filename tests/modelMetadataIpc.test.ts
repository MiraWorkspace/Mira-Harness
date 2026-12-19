import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerModelIpcHandlers } from '../electron/ipc/modelIpc'
import { modelApi } from '../electron/preload/modelApi'

const electron = vi.hoisted(() => ({ handlers: new Map<string, Function>(), request: vi.fn(), invoke: vi.fn() }))
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Function) => electron.handlers.set(channel, handler) },
  ipcRenderer: { invoke: electron.invoke }, net: { fetch: electron.request }, shell: { openPath: vi.fn() },
}))

beforeEach(() => { electron.handlers.clear(); electron.request.mockReset(); electron.invoke.mockReset() })
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllTimers(); vi.useRealTimers() })
describe('model metadata IPC', () => {
  it('matches by model ID without reading a saved provider and fetches only the public catalog through Electron', async () => {
    electron.request.mockResolvedValue(new Response(JSON.stringify({ zhipuai: { api: 'https://open.bigmodel.cn', models: { 'glm-5.3-flash': { reasoning: true, limit: { context: 128000 } } } } })))
    const get = vi.fn()
    registerModelIpcHandlers({ database: { models: { get } } as any })
    const lookup = electron.handlers.get('harness:lookup-model-metadata')!
    expect(await lookup({}, 'glm-5.3-flash')).toEqual({ model: { reasoning: true, contextWindow: 128000 } })
    expect(electron.request).toHaveBeenCalledWith('https://models.dev/api.json', { headers: { Accept: 'application/json' }, signal: expect.any(AbortSignal) })
    expect(get).not.toHaveBeenCalled()
    expect(electron.request).toHaveBeenCalledOnce()
  })
  it('ignores invalid or empty model IDs without downloading the catalog', async () => {
    registerModelIpcHandlers({ database: {} as any })
    const lookup = electron.handlers.get('harness:lookup-model-metadata')!
    for (const id of [undefined, null, 123, '', ' ', 'a'.repeat(513)]) expect(await lookup({}, id)).toEqual({})
    expect(electron.request).not.toHaveBeenCalled()
  })
  it('exposes the matching preload channel without sending provider credentials', async () => {
    await modelApi.lookupModelMetadata('model-id')
    expect(electron.invoke).toHaveBeenCalledWith('harness:lookup-model-metadata', 'model-id')
  })
  it('enriches synchronized IDs through the public catalog without sharing the relay key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'glm-5.3-flash' }, { id: 'unknown' }] }))))
    electron.request.mockResolvedValue(new Response(JSON.stringify({ zhipuai: { models: { 'glm-5.3-flash': { reasoning: true, modalities: { input: ['text', 'image'] }, limit: { context: 200000, output: 64000 } } } } })))
    registerModelIpcHandlers({ database: { models: { getSecret: () => 'relay-key' } } as any })
    expect(await electron.handlers.get('harness:list-model-provider-models')!({}, { id: 'relay', endpoint: 'https://relay.example/v1' })).toEqual({
      models: ['glm-5.3-flash', 'unknown'],
      metadata: { 'glm-5.3-flash': { reasoning: true, multimodal: true, audioInput: false, videoInput: false, contextWindow: 200000, maxTokens: 64000 } },
    })
    expect(fetch).toHaveBeenCalledWith('https://relay.example/v1/models', expect.objectContaining({ headers: { Accept: 'application/json', Authorization: 'Bearer relay-key' } }))
    expect(electron.request).toHaveBeenCalledWith('https://models.dev/api.json', { headers: { Accept: 'application/json' }, signal: expect.any(AbortSignal) })
  })
  it('returns synchronized IDs even when Models.dev cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'model-a' }] }))))
    electron.request.mockRejectedValue(new Error('offline'))
    registerModelIpcHandlers({ database: { models: { getSecret: () => '' } } as any })
    expect(await electron.handlers.get('harness:list-model-provider-models')!({}, { endpoint: 'http://localhost:1234/v1', authMode: 'none' })).toEqual({ models: ['model-a'], metadata: {} })
  })
  it('merges explicit provider efforts and names over Models.dev while enforcing reasoning consistency', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [
        { id: 'override', name: 'Relay Override', reasoning: false, efforts: ['none', 'max'] },
        { id: 'options', reasoning_options: [{ type: 'toggle' }, { type: 'effort', values: ['minimal', 'xhigh'] }] },
        { id: 'disabled', reasoning: false },
        { id: 'keep-base', reasoning: true },
        { id: 'supported', supported_reasoning_efforts: 'low, ultra' },
        { id: 'reasoning-alias', reasoning_efforts: ['high'] },
        { id: 'supported-alias', reasoning: false, supported_efforts: 'low max' },
      ],
    }))))
    electron.request.mockResolvedValue(new Response(JSON.stringify({
      relay: {
        id: 'relay', api: 'https://api.relay.example/v1',
        models: {
          override: { name: 'Catalog Override', reasoning: true, reasoning_options: [{ type: 'effort', values: ['low', 'high'] }], limit: { context: 1000 } },
          options: { name: 'Options Name', reasoning: true, reasoning_options: [{ type: 'effort', values: ['low', 'medium', 'high'] }] },
          disabled: { name: 'Disabled Name', reasoning: true, reasoning_options: [{ type: 'effort', values: ['low', 'high'] }] },
          'keep-base': { name: 'Keep Name', reasoning: true, reasoning_options: [{ type: 'effort', values: ['none', 'high'] }], limit: { output: 2000 } },
          supported: { name: 'Supported Name', reasoning: true, reasoning_options: [{ type: 'effort', values: ['low', 'medium'] }] },
        },
      },
    })))
    const provider = { id: 'magpie', slug: 'relay', providerKey: 'custom', name: 'Relay', endpoint: 'https://api.relay.example/v1' }
    registerModelIpcHandlers({ database: { models: { getSecret: () => 'secret-key' } } as any })
    const result = await electron.handlers.get('harness:list-model-provider-models')!({}, provider)
    expect(result).toEqual({
      models: ['override', 'options', 'disabled', 'keep-base', 'supported', 'reasoning-alias', 'supported-alias'],
      metadata: {
        override: { name: 'Relay Override', reasoning: true, efforts: ['none', 'max'], contextWindow: 1000 },
        options: { name: 'Options Name', reasoning: true, efforts: ['minimal', 'xhigh'] },
        disabled: { name: 'Disabled Name', reasoning: false },
        'keep-base': { name: 'Keep Name', reasoning: true, efforts: ['none', 'high'], maxTokens: 2000 },
        supported: { name: 'Supported Name', reasoning: true, efforts: ['low', 'ultra'] },
        'reasoning-alias': { reasoning: true, efforts: ['high'] },
        'supported-alias': { reasoning: true, efforts: ['low', 'max'] },
      },
    })
    expect((result.metadata as any).disabled).not.toHaveProperty('efforts')
    expect(electron.request).toHaveBeenCalledWith('https://models.dev/api.json', { headers: { Accept: 'application/json' }, signal: expect.any(AbortSignal) })
  })
  it('trusts a matching provider identity and uses canonical official metadata only when no provider matches', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'gpt-6.1-sol' }, { id: 'provider-only' }] }))))
    electron.request.mockResolvedValue(new Response(JSON.stringify({
      cortecs: {
        id: 'cortecs', name: 'Cortecs', api: 'https://api.cortecs.ai/v1',
        models: {
          'gpt-6.1-sol': { name: 'Relay Partial', reasoning: true, canonical_model_id: 'openai/gpt-6.1-sol', reasoning_options: [{ type: 'effort', values: ['low', 'medium', 'high'] }] },
          'provider-only': { name: 'Cortecs Only', reasoning: true, reasoning_options: [{ type: 'effort', values: ['high'] }] },
        },
      },
      openai: {
        id: 'openai', name: 'OpenAI',
        models: { 'gpt-6.1-sol': { name: 'GPT-6.1 Sol', reasoning: true, canonical_model_id: 'openai/gpt-6.1-sol', reasoning_options: [{ type: 'effort', values: ['low', 'medium', 'high', 'xhigh', 'max'] }] } },
      },
    })))
    registerModelIpcHandlers({ database: { models: { getSecret: () => 'secret-key' } } as any })
    const result = await electron.handlers.get('harness:list-model-provider-models')!({}, {
      id: 'magpie', slug: 'relay', providerKey: 'custom', name: 'Relay', endpoint: 'https://api.cortecs.ai/v1',
    })
    expect(result).toEqual({
      models: ['gpt-6.1-sol', 'provider-only'],
      metadata: {
        'gpt-6.1-sol': { name: 'Relay Partial', reasoning: true, efforts: ['low', 'medium', 'high'] },
        'provider-only': { name: 'Cortecs Only', reasoning: true, efforts: ['high'] },
      },
    })

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'gpt-6.1-sol' }] }))))
    const custom = await electron.handlers.get('harness:list-model-provider-models')!({}, {
      id: 'chiyi', slug: 'chiyi', providerKey: 'custom', name: '词义', endpoint: 'https://custom.example/v1',
    })
    expect(custom).toEqual({
      models: ['gpt-6.1-sol'],
      metadata: { 'gpt-6.1-sol': { name: 'GPT-6.1 Sol', reasoning: true, efforts: ['low', 'medium', 'high', 'xhigh', 'max'] } },
    })
  })
  it('keeps explicit provider metadata when Models.dev is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      models: [
        { id: 'explicit', name: 'Offline Explicit', reasoning_efforts: ['none', 'high'] },
        { id: 'disabled', reasoning: false },
      ],
    }))))
    electron.request.mockRejectedValue(new Error('offline'))
    registerModelIpcHandlers({ database: { models: { getSecret: () => '' } } as any })
    expect(await electron.handlers.get('harness:list-model-provider-models')!({}, { endpoint: 'http://localhost:1234/v1', authMode: 'none' })).toEqual({
      models: ['explicit', 'disabled'],
      metadata: {
        explicit: { name: 'Offline Explicit', reasoning: true, efforts: ['none', 'high'] },
        disabled: { reasoning: false },
      },
    })
  })
  it('allows a slow relay to return after eight seconds and clears its timeout after success', async () => {
    vi.useFakeTimers()
    let signal!: AbortSignal, finish!: () => void
    vi.stubGlobal('fetch', vi.fn((_url, options: RequestInit) => new Promise((resolve, reject) => {
      signal = options.signal!
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      finish = () => resolve(new Response(JSON.stringify({ data: [{ id: 'slow-model' }] })))
    })))
    electron.request.mockRejectedValue(new Error('offline'))
    registerModelIpcHandlers({ database: { models: { getSecret: () => '' } } as any })
    const pending = electron.handlers.get('harness:list-model-provider-models')!({}, { endpoint: 'https://slow.example/v1', authMode: 'none' })
    await vi.advanceTimersByTimeAsync(15000)
    expect(signal.aborted).toBe(false)
    finish()
    expect(await pending).toEqual({ models: ['slow-model'], metadata: {} })
    await vi.advanceTimersByTimeAsync(60000)
    expect(signal.aborted).toBe(false)
  })
  it('aborts a stalled relay at sixty seconds and returns the updated timeout message', async () => {
    vi.useFakeTimers()
    let signal!: AbortSignal
    vi.stubGlobal('fetch', vi.fn((_url, options: RequestInit) => new Promise((_resolve, reject) => {
      signal = options.signal!
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    })))
    registerModelIpcHandlers({ database: { models: { getSecret: () => '' } } as any })
    const pending = electron.handlers.get('harness:list-model-provider-models')!({}, { endpoint: 'https://slow.example/v1', authMode: 'none' })
    await vi.advanceTimersByTimeAsync(59999)
    expect(signal.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await pending).toEqual({ models: [], error: '查询超时（60 秒）' })
  })
})
