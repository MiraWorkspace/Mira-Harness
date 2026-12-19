import { describe, expect, it } from 'vitest'
import {
  effortsFromCapabilities,
  effortsFromReasoningOptions,
  isModelThinkingLevel,
  modelReasoningOptions,
  normalizeReasoningEfforts,
  piThinkingLevelForModel,
  piThinkingLevelMap,
  preferredModelThinkingLevel,
} from '../src/config/modelEfforts'

describe('model reasoning efforts', () => {
  it('normalizes imported effort values while preserving their order and wire tokens', () => {
    expect(normalizeReasoningEfforts([' none ', 'low', 'low', 'ultra', 1, 'Bad Value'])).toEqual(['none', 'low', 'ultra'])
    expect(normalizeReasoningEfforts(['off', 'none', 'high'])).toEqual(['off', 'high'])
    expect(normalizeReasoningEfforts(['low', 'none', 'off', 'high'])).toEqual(['low', 'none', 'high'])
    expect(normalizeReasoningEfforts(['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'extra'])).toEqual(['minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
    expect(normalizeReasoningEfforts([])).toEqual([])
    expect(normalizeReasoningEfforts('low')).toBeUndefined()
  })

  it('extracts effort values from provider and Models.dev capability payloads', () => {
    expect(effortsFromReasoningOptions([{ type: 'toggle' }, { type: 'effort', values: ['low', 'high', 'max'] }])).toEqual(['low', 'high', 'max'])
    expect(effortsFromReasoningOptions({ type: 'effort', values: ['none', 'medium'] })).toEqual(['none', 'medium'])
    expect(effortsFromReasoningOptions([{ type: 'toggle' }, { type: 'budget_tokens', min: 1024 }])).toBeUndefined()
    expect(effortsFromCapabilities({ reasoning_options: [{ type: 'effort', values: ['low', 'high'] }] })).toEqual(['low', 'high'])
    expect(effortsFromCapabilities({ supported_reasoning_efforts: 'low, high, max' })).toEqual(['low', 'high', 'max'])
    expect(effortsFromCapabilities({ efforts: ['none'], supported_efforts: ['high'] })).toEqual(['none', 'high'])
    expect(effortsFromCapabilities({})).toBeUndefined()
  })

  it('keeps legacy models on four choices while explicit efforts are authoritative', () => {
    expect(modelReasoningOptions({ reasoning: false })).toEqual([])
    expect(modelReasoningOptions({ reasoning: true })).toEqual([
      { value: 'off', label: '关闭' },
      { value: 'low', label: '低' },
      { value: 'medium', label: '中' },
      { value: 'high', label: '高' },
    ])
    expect(modelReasoningOptions({ reasoning: true, efforts: ['none', 'high', 'max', 'ultra'] })).toEqual([
      { value: 'none', label: '关闭' },
      { value: 'high', label: '高' },
      { value: 'max', label: '最大' },
      { value: 'ultra', label: '极限' },
    ])
    expect(modelReasoningOptions({ reasoning: true, efforts: ['ultra', 'custom', 'low', 'none', 'high'] })).toEqual([
      { value: 'none', label: '关闭' },
      { value: 'low', label: '低' },
      { value: 'high', label: '高' },
      { value: 'ultra', label: '极限' },
      { value: 'custom', label: 'custom' },
    ])
    expect(modelReasoningOptions({ reasoning: true, efforts: [] })).toEqual([])
  })

  it('resolves model-specific selections and safe defaults', () => {
    const fixed = { reasoning: true, efforts: ['high'] }
    const extended = { reasoning: true, efforts: ['none', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] }
    const noMedium = { reasoning: true, efforts: ['none', 'low', 'high', 'max'] }
    expect(preferredModelThinkingLevel(fixed, 'low')).toBe('high')
    expect(preferredModelThinkingLevel(extended, 'ultra')).toBe('ultra')
    expect(preferredModelThinkingLevel(extended, 'missing')).toBe('medium')
    expect(preferredModelThinkingLevel(noMedium)).toBe('high')
    expect(preferredModelThinkingLevel({ reasoning: true, efforts: ['none'] })).toBe('none')
    expect(preferredModelThinkingLevel({ reasoning: true, efforts: ['off', 'high'] }, 'none')).toBe('off')
    expect(preferredModelThinkingLevel({ reasoning: true, efforts: ['none', 'high'] }, 'off')).toBe('none')
    expect(preferredModelThinkingLevel({ reasoning: false }, 'off')).toBeUndefined()
    expect(isModelThinkingLevel(fixed, 'high')).toBe(true)
    expect(isModelThinkingLevel(fixed, 'medium')).toBe(false)
    expect(isModelThinkingLevel({ reasoning: true, efforts: ['none', 'high'] }, 'off')).toBe(true)
    expect(isModelThinkingLevel({ reasoning: true, efforts: ['low', 'high'] }, 'off')).toBe(false)
    expect(isModelThinkingLevel({ reasoning: false }, 'off')).toBe(true)
    expect(isModelThinkingLevel(extended, 'Bad Value')).toBe(false)
  })

  it('maps every offered effort to the available pi slots without losing raw values', () => {
    const extended = { reasoning: true, efforts: ['none', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] }
    expect(piThinkingLevelMap(extended)).toEqual({
      off: 'none',
      minimal: 'low',
      low: 'medium',
      medium: 'high',
      high: 'xhigh',
      xhigh: 'max',
      max: 'ultra',
    })
    expect(piThinkingLevelForModel(extended, 'none')).toBe('off')
    expect(piThinkingLevelForModel(extended, 'high')).toBe('medium')
    expect(piThinkingLevelForModel(extended, 'ultra')).toBe('max')
    expect(piThinkingLevelMap({ reasoning: true, efforts: ['high'] })).toEqual({
      off: null,
      minimal: 'high',
      low: null,
      medium: null,
      high: null,
      xhigh: null,
      max: null,
    })
    expect(piThinkingLevelForModel({ reasoning: true, efforts: ['high'] }, 'medium')).toBe('minimal')
    expect(piThinkingLevelMap({ reasoning: true })).toBeUndefined()
    expect(piThinkingLevelForModel({ reasoning: true }, 'high')).toBe('high')
  })
})
