import { builtinProtocolProvider, modelApiBaseUrl, modelProtocol, modelRequestUrl, modelUsesBearerAuth } from '../../src/config/modelProtocol'
import { ipcMain, net, shell } from 'electron'
import { type ModelMetadata, type ModelProviderInput } from '../../src/config/harness'
import { effortsFromCapabilities } from '../../src/config/modelEfforts'
import type { PlatformDatabase } from '../storage/database'
import { ModelsDevCatalog } from '../services/modelsDev'

export interface ModelIpcDependencies {
  database: PlatformDatabase
}

function providerItemMetadata(item: Record<string, unknown>): ModelMetadata {
  const efforts = effortsFromCapabilities(item)
  const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : undefined
  const reasoning = efforts?.length ? true : typeof item.reasoning === 'boolean' ? item.reasoning : undefined
  return {
    ...(name ? { name } : {}),
    ...(reasoning !== undefined ? { reasoning } : {}),
    ...(efforts?.length ? { efforts } : {}),
  }
}

function mergeModelMetadata(base: ModelMetadata | undefined, explicit: ModelMetadata): ModelMetadata {
  const merged = { ...(base || {}), ...explicit }
  if (explicit.efforts?.length) merged.reasoning = true
  if (merged.reasoning === false) delete merged.efforts
  else if (merged.efforts?.length) merged.reasoning = true
  return merged
}

function providerModelId(item: Record<string, unknown>) {
  const value = item.id ?? item.model ?? item.name
  return typeof value === 'string' ? value.trim() : ''
}

async function fetchProviderModelItems(provider: ModelProviderInput, apiKey: string): Promise<{ items: Array<Record<string, unknown>>, error?: string }> {
  const endpoint = modelApiBaseUrl(provider.endpoint, 'openai-completions', provider)
  if (!endpoint) return { items: [], error: '未填写 Endpoint' }
  const url = /\/models$/i.test(endpoint) ? endpoint : `${endpoint}/models`
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (!builtinProtocolProvider(provider) && modelProtocol(provider.protocol) === 'anthropic-messages') {
    headers['anthropic-version'] = '2023-06-01'
    if (apiKey) headers['x-api-key'] = apiKey
  } else if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 60_000)
  try {
    const response = await fetch(url, { headers, signal: controller.signal })
    if (!response.ok) return { items: [], error: `请求失败（HTTP ${response.status}）${!apiKey && provider.authMode !== 'none' ? '，请确认已填写 API Key' : ''}` }
    const payload = await response.json() as { data?: Array<Record<string, unknown>>, models?: Array<Record<string, unknown>> }
    const items = (payload.data || payload.models || []).filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    return { items }
  } catch (error) {
    return { items: [], error: error instanceof Error && error.name === 'AbortError' ? '查询超时（60 秒）' : `查询失败：${error instanceof Error ? error.message : String(error)}` }
  } finally {
    clearTimeout(timeout)
  }
}

export function registerModelIpcHandlers({ database }: ModelIpcDependencies) {
  const modelsDev = new ModelsDevCatalog((...args) => net.fetch(...args))
  ipcMain.handle('harness:lookup-model-metadata', (_event, modelId: string) => {
    if (typeof modelId !== 'string' || modelId.length > 512) return {}
    return modelsDev.lookup(modelId)
  })
  ipcMain.handle('harness:list-model-providers', () => database.models.list())
  ipcMain.handle('harness:list-model-services', () => database.models.services())
  ipcMain.handle('harness:get-model-config-path', () => database.models.path())
  ipcMain.handle('harness:get-model-provider-api-key', (_event, id: string) => database.models.getSecret(id))
  ipcMain.handle('harness:get-model-provider-api-keys', (_event, id: string) => database.models.getApiKeys(id))
  ipcMain.handle('harness:open-model-config-file', () => shell.openPath(database.models.path()))
  ipcMain.handle('harness:list-model-provider-models', async (_event, provider: ModelProviderInput) => {
    const apiKey = provider.apiKey?.trim() || database.models.getSecret(provider.id || '')
    const listed = await fetchProviderModelItems(provider, apiKey)
    if (listed.error) return { models: [], error: listed.error }
    const models: string[] = []
    const seen = new Set<string>()
    const providerMetadata = new Map<string, ModelMetadata>()
    for (const item of listed.items) {
      const id = providerModelId(item)
      if (!id) continue
      if (!seen.has(id)) { seen.add(id); models.push(id) }
      const explicit = providerItemMetadata(item)
      if (Object.keys(explicit).length) providerMetadata.set(id, mergeModelMetadata(providerMetadata.get(id), explicit))
    }
    if (!models.length) return { models: [], error: '接口已响应，但未返回模型列表' }
    const catalogMetadata = await modelsDev.lookupMany(models, {
      id: provider.id, slug: provider.slug, providerKey: provider.providerKey, name: provider.name, endpoint: provider.endpoint,
    })
    const metadata = Object.fromEntries(models.flatMap(id => {
      const merged = mergeModelMetadata(catalogMetadata[id], providerMetadata.get(id) || {})
      return Object.keys(merged).length ? [[id, merged]] : []
    }))
    return { models, metadata }
  })
  ipcMain.handle('harness:save-model-provider', (_event, provider: ModelProviderInput) => database.models.save(provider))
  ipcMain.handle('harness:delete-model-provider', (_event, id: string) => database.models.delete(id))
  ipcMain.handle('harness:delete-model-service', (_event, id: string) => database.models.deleteService(id))
  ipcMain.handle('harness:get-model-role-bindings', () => database.models.bindings())
  ipcMain.handle('harness:save-model-role-bindings', (_event, bindings) => database.models.saveBindings(bindings))
  ipcMain.handle('harness:test-model-provider', async (_event, provider: ModelProviderInput, modelId: string) => {
    try {
      const model = provider.models?.find(item => item.id === modelId)
      const apiKey = provider.apiKey?.trim() || database.models.getSecret(provider.id || '')
      if (model?.modelType && model.modelType !== 'chat') {
        const listed = await fetchProviderModelItems(provider, apiKey)
        if (listed.error) return { ok: false, text: `${listed.error}；若无法查询模型列表，请手动启用后用实际调用确认。` }
        const models = listed.items.map(providerModelId).filter(Boolean)
        if (!models.length) return { ok: false, text: '接口已响应，但未返回模型列表；请手动启用后用实际调用确认。' }
        if (!models.includes(modelId.trim())) return { ok: false, text: '认证成功，但模型列表中未找到该模型；请确认模型可用，或手动启用后用实际调用确认。' }
        return { ok: true, text: model.modelType === 'image' ? '模型存在（未发起生图）' : '模型存在（未发起实际调用）' }
      }
      const endpoint = provider.endpoint.trim().replace(/\/+$/, '')
      const protocol = modelProtocol(provider.protocol)
      const url = modelRequestUrl(endpoint, protocol, provider)
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (protocol === 'anthropic-messages') {
        headers['anthropic-version'] = '2023-06-01'
        if (apiKey && !modelUsesBearerAuth(provider, protocol)) headers['x-api-key'] = apiKey
      }
      if (apiKey && modelUsesBearerAuth(provider, protocol)) headers.Authorization = `Bearer ${apiKey}`
      const body = protocol === 'openai-responses'
        ? { model: modelId, input: '请回复已连接', stream: false }
        : { model: modelId, messages: [{ role: 'user', content: '请回复已连接' }], stream: false, ...(protocol === 'anthropic-messages' ? { max_tokens: 64 } : {}) }
      const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
      if (!response.ok) {
        const hint = !model?.modelType && response.status === 403 ? '（若这是图片专用令牌，请先将模型类型设为“图片”后再检测）' : ''
        return { ok: false, text: `请求失败：${response.status} ${(await response.text()).slice(0, 240)}${hint}` }
      }
      return { ok: true, text: '连接成功' }
    } catch (error) { return { ok: false, text: error instanceof Error ? error.message : String(error) }
    }
  })
}
