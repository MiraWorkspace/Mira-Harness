import type { ModelSelection } from '../../../../src/config/harness'
import {
  isModelThinkingLevel,
  modelReasoningOptions,
  preferredModelThinkingLevel,
  reasoningEffortLabel,
  type ModelReasoningConfig,
  type ModelReasoningOption,
} from '../../../../src/config/modelEfforts'

export { isModelThinkingLevel, modelReasoningOptions, preferredModelThinkingLevel, reasoningEffortLabel }
export type { ModelReasoningConfig, ModelReasoningOption }

export type ReasoningModel = Pick<ModelSelection, 'providerId' | 'modelId'> & ModelReasoningConfig

export function composerReasoningOptions(model: ModelReasoningConfig | undefined) {
  return modelReasoningOptions(model)
}

export function composerReasoningLevel(model: ModelReasoningConfig | undefined, value?: unknown) {
  return preferredModelThinkingLevel(model, value)
}

export function composerReasoningMeter(options: readonly ModelReasoningOption[], value: unknown) {
  if (!options.length) return 0
  if (options.length === 1) return 100
  const index = options.findIndex(option => option.value === value)
  return index < 0 ? 0 : index / (options.length - 1) * 100
}

export function nextComposerReasoning(options: readonly ModelReasoningOption[], value: unknown) {
  if (options.length <= 1) return undefined
  const index = options.findIndex(option => option.value === value)
  return options[index < 0 ? 0 : (index + 1) % options.length]!.value
}

export function selectionForModel(
  selection: Pick<ModelSelection, 'thinkingLevel'> | undefined,
  model: ReasoningModel,
): ModelSelection {
  const thinkingLevel = preferredModelThinkingLevel(model, selection?.thinkingLevel)
  return { providerId: model.providerId, modelId: model.modelId, ...(thinkingLevel ? { thinkingLevel } : {}) }
}

export function resolveSelectionForModels(
  selection: ModelSelection,
  models: readonly ReasoningModel[],
): ModelSelection {
  const model = models.find(item => item.providerId === selection.providerId && item.modelId === selection.modelId)
  return model ? selectionForModel(selection, model) : selection
}

export function applyComposerReasoning(
  selection: ModelSelection | undefined,
  model: ReasoningModel | undefined,
  value: string,
): ModelSelection | undefined {
  if (!selection || !model?.reasoning || model.providerId !== selection.providerId || model.modelId !== selection.modelId || !isModelThinkingLevel(model, value)) return undefined
  const thinkingLevel = preferredModelThinkingLevel(model, value)
  return thinkingLevel ? { ...selection, thinkingLevel } : undefined
}
