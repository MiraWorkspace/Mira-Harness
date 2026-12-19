import type { ModelMetadata, ModelMetadataResult } from '../../src/config/harness'
import { effortsFromReasoningOptions } from '../../src/config/modelEfforts'

type CatalogModel = {
  id?: string
  name?: string
  type?: string
  reasoning?: boolean
  reasoning_options?: unknown
  canonical_model_id?: string
  tool_call?: boolean
  modalities?: { input?: string[], output?: string[] }
  limit?: { context?: number, output?: number }
}
type CatalogProvider = {
  id?: string
  name?: string
  api?: string
  models?: Record<string, CatalogModel>
}
type Catalog = Record<string, CatalogProvider>
export interface ModelsDevProviderIdentity {
  id?: string
  slug?: string
  providerKey?: string
  name?: string
  endpoint?: string
}
const CATALOG_URL = 'https://models.dev/api.json'
const CACHE_TTL = 24 * 60 * 60 * 1000
const normalize = (value: string) => value.trim().toLowerCase()

function metadata(model: CatalogModel): ModelMetadata {
  const positive = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
  const modelType = ['chat', 'image', 'embedding', 'reranking'].includes(model.type || '')
    ? model.type as ModelMetadata['modelType']
    : model.modalities?.output?.includes('image') ? 'image' : undefined
  const input = model.modalities?.input
  const accepts = (type: string) => input?.some(value => value === type || value.startsWith(`${type}/`))
  const efforts = effortsFromReasoningOptions(model.reasoning_options)
  const reasoning = efforts?.length ? true : typeof model.reasoning === 'boolean' ? model.reasoning : undefined
  return {
    ...(typeof model.name === 'string' && model.name.trim() ? { name: model.name.trim() } : {}),
    ...(modelType ? { modelType } : {}),
    ...(reasoning !== undefined ? { reasoning } : {}),
    ...(efforts?.length && reasoning !== false ? { efforts } : {}),
    ...(typeof model.tool_call === 'boolean' ? { toolCall: model.tool_call } : {}),
    ...(Array.isArray(input) ? { multimodal: accepts('image'), audioInput: accepts('audio'), videoInput: accepts('video') } : {}),
    ...(positive(model.limit?.context) ? { contextWindow: model.limit.context } : {}),
    ...(positive(model.limit?.output) ? { maxTokens: model.limit.output } : {}),
  }
}

function providerHost(value?: string) {
  if (!value) return ''
  try { return new URL(value).host.toLowerCase() } catch { return '' }
}

function providerScore(key: string, provider: CatalogProvider, identity: ModelsDevProviderIdentity) {
  const keys = new Set([key, provider.id].map(value => normalize(value || '')).filter(Boolean))
  const names = new Set([key, provider.id, provider.name].map(value => normalize(value || '')).filter(Boolean))
  for (const value of [identity.id, identity.slug]) {
    if (value && keys.has(normalize(value))) return 5
  }
  if (identity.providerKey && (keys.has(normalize(identity.providerKey)) || names.has(normalize(identity.providerKey)))) return 4
  if (identity.name && names.has(normalize(identity.name))) return 3
  const host = providerHost(identity.endpoint), apiHost = providerHost(provider.api)
  return host && apiHost && host === apiHost ? 2 : 0
}

function matchingProvider(catalog: Catalog, identity?: ModelsDevProviderIdentity) {
  if (!identity) return undefined
  let best: { key: string; provider: CatalogProvider } | undefined
  let bestScore = 0
  for (const [key, provider] of Object.entries(catalog)) {
    const score = providerScore(key, provider, identity)
    if (score > bestScore) { best = { key, provider }; bestScore = score }
  }
  return best
}

function matchingModel(providerKey: string, provider: CatalogProvider, modelId: string): CatalogModel | undefined {
  const id = normalize(modelId)
  const entries = Object.entries(provider.models || {})
  const direct = entries.find(([modelKey, model]) => normalize(modelKey) === id || normalize(model.id || '') === id)
  if (direct) return direct[1]
  const prefixes = new Set([providerKey, provider.id || providerKey].map(normalize))
  const alias = entries.find(([modelKey]) => [...prefixes].some(prefix => normalize(`${prefix}/${modelKey}`) === id))
  return alias?.[1]
}

function globalMatch(catalog: Catalog, modelId: string): CatalogModel | undefined {
  const id = normalize(modelId)
  let alias: CatalogModel | undefined
  // 全局按 ID 匹配；同名记录采用目录首条，完整 ID 优先于服务商前缀别名。
  for (const [key, provider] of Object.entries(catalog)) {
    for (const [modelKey, model] of Object.entries(provider.models || {})) {
      if (normalize(modelKey) === id || normalize(model.id || '') === id) return model
      if (!alias && normalize(`${key}/${modelKey}`) === id) alias = model
    }
  }
  return alias
}

function canonicalMatch(catalog: Catalog, matched: CatalogModel): CatalogModel | undefined {
  const canonical = typeof matched.canonical_model_id === 'string' ? matched.canonical_model_id.trim() : ''
  const slash = canonical.indexOf('/')
  if (slash <= 0 || slash === canonical.length - 1) return undefined
  const providerId = canonical.slice(0, slash), modelId = canonical.slice(slash + 1)
  const target = Object.entries(catalog).find(([key, provider]) => normalize(key) === normalize(providerId) || normalize(provider.id || '') === normalize(providerId))
  if (!target) return undefined
  return matchingModel(target[0], target[1], modelId)
}

export function matchModelsDev(catalog: Catalog, modelId: string, identity?: ModelsDevProviderIdentity): ModelMetadata | undefined {
  const provider = matchingProvider(catalog, identity)
  const local = provider ? matchingModel(provider.key, provider.provider, modelId) : undefined
  if (local) return metadata(local)
  const match = globalMatch(catalog, modelId)
  if (!match) return undefined
  return metadata(canonicalMatch(catalog, match) ?? match)
}

export class ModelsDevCatalog {
  private cache?: { value: Catalog, loadedAt: number }
  private pending?: Promise<Catalog>
  constructor(private readonly request: typeof fetch = fetch) {}

  private async catalog() {
    if (this.cache && Date.now() - this.cache.loadedAt < CACHE_TTL) return this.cache.value
    if (!this.pending) this.pending = (async () => {
      const response = await this.request(CATALOG_URL, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const value = await response.json() as Catalog
      if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.values(value).some(provider => provider && typeof provider.models === 'object')) throw new Error('无效模型目录')
      this.cache = { value, loadedAt: Date.now() }
      return value
    })().finally(() => { this.pending = undefined })
    try { return await this.pending } catch (error) { if (this.cache) return this.cache.value; throw error }
  }

  async lookup(modelId: string, identity?: ModelsDevProviderIdentity): Promise<ModelMetadataResult> {
    if (!modelId.trim()) return {}
    try { return { model: matchModelsDev(await this.catalog(), modelId, identity) } }
    catch { return { error: '暂时无法查询 Models.dev，可手动填写' } }
  }

  async lookupMany(modelIds: string[], identity?: ModelsDevProviderIdentity): Promise<Record<string, ModelMetadata>> {
    if (!modelIds.length) return {}
    try {
      const catalog = await this.catalog()
      return Object.fromEntries(modelIds.flatMap(id => {
        const model = matchModelsDev(catalog, id, identity)
        return model ? [[id, model]] : []
      }))
    } catch { return {} }
  }
}
