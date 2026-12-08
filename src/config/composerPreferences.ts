export type ComposerFollowupMode = 'queue' | 'guide'

export function resolveComposerFollowupMode(value: unknown): ComposerFollowupMode {
  return value === 'guide' ? 'guide' : 'queue'
}

export function assertComposerFollowupMode(value: unknown): asserts value is ComposerFollowupMode {
  if (value !== 'queue' && value !== 'guide') throw new Error('运行中消息处理只允许队列或引导')
}

export type ComposerModelPickerStyle = 'combined' | 'separate'

export function resolveComposerModelPickerStyle(value: unknown): ComposerModelPickerStyle {
  return value === 'separate' ? 'separate' : 'combined'
}

export function assertComposerModelPickerStyle(value: unknown): asserts value is ComposerModelPickerStyle {
  if (value !== 'combined' && value !== 'separate') throw new Error('模型与思考选择方式只允许联合或分开')
}
