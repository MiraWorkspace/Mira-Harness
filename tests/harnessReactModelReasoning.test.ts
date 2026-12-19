import { describe, expect, it } from 'vitest'
import { applyComposerReasoning, composerReasoningLevel, composerReasoningMeter, composerReasoningOptions, nextComposerReasoning, resolveSelectionForModels, selectionForModel } from '../apps/harness-react/src/lib/model-reasoning'

const selection = { providerId: 'provider', modelId: 'model', thinkingLevel: 'high' as const }
const model = { providerId: 'provider', modelId: 'model', reasoning: true }
const seven = { ...model, efforts: ['none', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] }

describe('React Harness composer reasoning selection', () => {
  it('falls back to the legacy levels only when a reasoning model does not declare efforts', () => {
    expect(composerReasoningOptions({ reasoning: true }).map(choice => [choice.value, choice.label])).toEqual([['off', '关闭'], ['low', '低'], ['medium', '中'], ['high', '高']])
    expect(composerReasoningOptions({ reasoning: false, efforts: ['high'] })).toEqual([])
    expect(composerReasoningOptions({ reasoning: true, efforts: [] })).toEqual([])
    expect(composerReasoningOptions(seven).map(choice => [choice.value, choice.label])).toEqual([
      ['none', '关闭'], ['low', '低'], ['medium', '中'], ['high', '高'], ['xhigh', '极高'], ['max', '最大'], ['ultra', '极限'],
    ])
  })

  it('applies only levels supported by the current model without mutating the selection', () => {
    expect(applyComposerReasoning(selection, model, 'off')).toEqual({ providerId: 'provider', modelId: 'model', thinkingLevel: 'off' })
    expect(applyComposerReasoning({ providerId: 'provider', modelId: 'model' }, model, 'medium')).toEqual({ providerId: 'provider', modelId: 'model', thinkingLevel: 'medium' })
    expect(applyComposerReasoning(selection, seven, 'xhigh')).toEqual({ providerId: 'provider', modelId: 'model', thinkingLevel: 'xhigh' })
    expect(applyComposerReasoning(selection, seven, 'ultra')).toEqual({ providerId: 'provider', modelId: 'model', thinkingLevel: 'ultra' })
    expect(applyComposerReasoning(selection, seven, 'off')).toEqual({ providerId: 'provider', modelId: 'model', thinkingLevel: 'none' })
    expect(applyComposerReasoning(selection, model, 'none')).toEqual({ providerId: 'provider', modelId: 'model', thinkingLevel: 'off' })
    for (const value of ['minimal', 'unknown', '']) expect(applyComposerReasoning(selection, seven, value)).toBeUndefined()
    expect(selection.thinkingLevel).toBe('high')
  })

  it('does not apply a stale menu selection to another or unavailable model', () => {
    expect(applyComposerReasoning(selection, { ...model, providerId: 'another' }, 'low')).toBeUndefined()
    expect(applyComposerReasoning(selection, { ...model, modelId: 'another' }, 'low')).toBeUndefined()
    expect(applyComposerReasoning(selection, { ...model, reasoning: false }, 'low')).toBeUndefined()
    expect(applyComposerReasoning(selection, undefined, 'low')).toBeUndefined()
    expect(applyComposerReasoning(undefined, model, 'low')).toBeUndefined()
  })

  it('resolves model switches and restores against current capabilities', () => {
    expect(selectionForModel(selection, model)).toEqual(selection)
    expect(selectionForModel({ ...selection, thinkingLevel: 'xhigh' }, { ...model, providerId: 'next', modelId: 'other', efforts: ['low', 'high', 'max'] })).toEqual({ providerId: 'next', modelId: 'other', thinkingLevel: 'high' })
    expect(selectionForModel(selection, { ...model, providerId: 'next', modelId: 'other', efforts: ['low', 'max'] })).toEqual({ providerId: 'next', modelId: 'other', thinkingLevel: 'low' })
    expect(selectionForModel({ ...selection, thinkingLevel: 'off' }, seven)).toEqual({ providerId: 'provider', modelId: 'model', thinkingLevel: 'none' })
    expect(selectionForModel({ ...selection, thinkingLevel: 'none' }, model)).toEqual({ providerId: 'provider', modelId: 'model', thinkingLevel: 'off' })
    expect(selectionForModel({ ...selection, thinkingLevel: 'xhigh' }, { ...model, providerId: 'next', modelId: 'other', efforts: ['none', 'low', 'max'] })).toEqual({ providerId: 'next', modelId: 'other', thinkingLevel: 'low' })
    expect(selectionForModel(selection, { ...model, providerId: 'next', modelId: 'plain', reasoning: false })).toEqual({ providerId: 'next', modelId: 'plain' })
    expect(resolveSelectionForModels({ ...selection, thinkingLevel: 'ultra' }, [seven])).toEqual({ providerId: 'provider', modelId: 'model', thinkingLevel: 'ultra' })
    expect(resolveSelectionForModels({ ...selection, thinkingLevel: 'ultra' }, [model])).toEqual({ providerId: 'provider', modelId: 'model', thinkingLevel: 'medium' })
    expect(resolveSelectionForModels(selection, [])).toEqual(selection)
  })

  it('computes positions, heights and next choices from the active model list', () => {
    const choices = composerReasoningOptions(seven)
    expect(composerReasoningLevel(seven, 'xhigh')).toBe('xhigh')
    expect(composerReasoningLevel(seven, 'unknown')).toBe('medium')
    expect(composerReasoningMeter(choices, 'none')).toBe(0)
    expect(composerReasoningMeter(choices, 'xhigh')).toBe(4 / 6 * 100)
    expect(composerReasoningMeter(choices, 'unknown')).toBe(0)
    expect(composerReasoningMeter(composerReasoningOptions({ reasoning: true, efforts: ['high'] }), 'high')).toBe(100)
    expect(nextComposerReasoning(choices, 'max')).toBe('ultra')
    expect(nextComposerReasoning(choices, 'ultra')).toBe('none')
    expect(nextComposerReasoning(composerReasoningOptions({ reasoning: true, efforts: ['high'] }), 'high')).toBeUndefined()
  })
})
