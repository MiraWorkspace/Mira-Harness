export const LEGACY_REASONING_EFFORTS = ['off', 'low', 'medium', 'high'] as const
// pi-ai exposes six non-off slots; off/none shares the remaining off slot.
const MAX_ENABLED_EFFORTS = 6

const EFFORT_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,31}$/

export type ThinkingLevel = string

export interface ModelReasoningConfig {
  reasoning: boolean
  efforts?: readonly string[]
}

export interface ModelReasoningOption {
  value: ThinkingLevel
  label: string
}

export type PiThinkingLevel = 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'

const PI_NON_OFF_LEVELS: readonly PiThinkingLevel[] = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']
const EFFORT_ORDER = ['off', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
  return typeof value === 'string' && EFFORT_PATTERN.test(value)
}

function isOffEffort(value: string) {
  return value === 'off' || value === 'none'
}

export function normalizeReasoningEfforts(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const candidates: string[] = []
  for (const item of value) {
    const effort = typeof item === 'string' ? item.trim() : ''
    if (!isThinkingLevel(effort)) continue
    if (isOffEffort(effort) && candidates.some(isOffEffort)) continue
    if (!candidates.includes(effort)) candidates.push(effort)
  }
  const enabled = candidates.filter(effort => !isOffEffort(effort)).slice(0, MAX_ENABLED_EFFORTS)
  return candidates.filter(effort => isOffEffort(effort) || enabled.includes(effort))
}

export function effortsFromReasoningOptions(value: unknown): string[] | undefined {
  const options = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : []
  const values: unknown[] = []
  for (const option of options) {
    if (!option || typeof option !== 'object' || Array.isArray(option)) continue
    const item = option as Record<string, unknown>
    if (item.type !== 'effort' || !Array.isArray(item.values)) continue
    values.push(...item.values)
  }
  const efforts = normalizeReasoningEfforts(values)
  return efforts?.length ? efforts : undefined
}

export function effortsFromCapabilities(value: unknown): string[] | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const directValues: unknown[] = []
  for (const key of ['efforts', 'reasoning_efforts', 'supported_reasoning_efforts', 'supported_efforts']) {
    const raw = record[key]
    if (typeof raw === 'string') directValues.push(...raw.split(/[,\s]+/))
    else if (Array.isArray(raw)) directValues.push(...raw)
  }
  const direct = normalizeReasoningEfforts(directValues)
  const options = effortsFromReasoningOptions(record.reasoning_options)
  const efforts = normalizeReasoningEfforts([...(direct ?? []), ...(options ?? [])])
  return efforts?.length ? efforts : undefined
}

export function reasoningEffortLabel(value: string) {
  switch (value) {
    case 'off':
    case 'none':
      return '关闭'
    case 'minimal':
      return '极低'
    case 'low':
      return '低'
    case 'medium':
      return '中'
    case 'high':
      return '高'
    case 'xhigh':
      return '极高'
    case 'max':
      return '最大'
    case 'ultra':
      return '极限'
    default:
      return value
  }
}

export function modelReasoningOptions(model: ModelReasoningConfig | undefined): ModelReasoningOption[] {
  if (!model?.reasoning) return []
  const values = model.efforts === undefined
    ? [...LEGACY_REASONING_EFFORTS]
    : normalizeReasoningEfforts(model.efforts) ?? []
  const rank = (value: string) => {
    const index = EFFORT_ORDER.indexOf(value)
    return index < 0 ? EFFORT_ORDER.length : index
  }
  return [...values].sort((left, right) => rank(left) - rank(right)).map(value => ({ value, label: reasoningEffortLabel(value) }))
}

export function isModelThinkingLevel(model: ModelReasoningConfig | undefined, value: unknown): boolean {
  if (value === undefined) return true
  if (!isThinkingLevel(value)) return false
  if (isOffEffort(value)) {
    if (!model?.reasoning) return true
    return modelReasoningOptions(model).some(option => isOffEffort(option.value))
  }
  if (!model?.reasoning) return false
  return modelReasoningOptions(model).some(option => option.value === value)
}

export function preferredModelThinkingLevel(model: ModelReasoningConfig | undefined, requested?: unknown): ThinkingLevel | undefined {
  const options = modelReasoningOptions(model)
  if (!options.length) return undefined
  if (typeof requested === 'string') {
    if (isOffEffort(requested)) {
      const off = options.find(option => isOffEffort(option.value))
      if (off) return off.value
    }
    if (options.some(option => option.value === requested)) return requested
  }
  const medium = options.find(option => option.value === 'medium')
  if (medium) return medium.value
  const enabled = options.filter(option => !isOffEffort(option.value))
  const candidates = enabled.length ? enabled : options
  return candidates[Math.floor((candidates.length - 1) / 2)]!.value
}

export function piThinkingLevelMap(model: ModelReasoningConfig | undefined): Record<PiThinkingLevel, string | null> | undefined {
  if (!model?.reasoning || model.efforts === undefined) return undefined
  const values = modelReasoningOptions(model).map(option => option.value)
  const map: Record<PiThinkingLevel, string | null> = {
    off: null,
    minimal: null,
    low: null,
    medium: null,
    high: null,
    xhigh: null,
    max: null,
  }
  const offEffort = values.find(isOffEffort)
  if (offEffort) map.off = offEffort
  values.filter(value => !isOffEffort(value)).slice(0, PI_NON_OFF_LEVELS.length).forEach((value, index) => {
    map[PI_NON_OFF_LEVELS[index]!] = value
  })
  return map
}

export function piThinkingLevelForModel(model: ModelReasoningConfig | undefined, requested?: unknown): PiThinkingLevel {
  if (!model?.reasoning) return 'off'
  if (model.efforts === undefined) {
    const selected = preferredModelThinkingLevel(model, requested) ?? 'medium'
    return selected === 'off' || selected === 'low' || selected === 'medium' || selected === 'high' ? selected : 'medium'
  }
  const selected = preferredModelThinkingLevel(model, requested) ?? 'off'
  if (isOffEffort(selected)) return 'off'
  const options = modelReasoningOptions(model).map(option => option.value).filter(value => !isOffEffort(value))
  const index = options.indexOf(selected)
  return index >= 0 ? PI_NON_OFF_LEVELS[Math.min(index, PI_NON_OFF_LEVELS.length - 1)]! : 'off'
}
