<template>
  <el-dialog :model-value="true" :title="model ? '编辑模型' : '添加模型'" width="600px" align-center class="model-editor" @update:model-value="emit('close')">
    <div class="model-editor__body">
      <div class="model-editor__field">
        <label for="manual-model-id">模型 ID <span class="model-editor__required">*</span></label>
        <div class="model-editor__identity">
          <el-input id="manual-model-id" v-model="form.id" aria-label="模型 ID" :disabled="Boolean(model)" placeholder="例如 deepseek-v4-pro" spellcheck="false" autofocus @blur="lookup" />
        </div>
      </div>
      <p v-if="lookupMessage" class="model-editor__lookup" role="status" aria-live="polite">{{ lookupMessage }}</p>
      <div class="model-editor__field">
        <label for="manual-model-name">模型名称</label>
        <el-input id="manual-model-name" :model-value="form.name" aria-label="模型名称" placeholder="留空则使用模型 ID" @update:model-value="update('name', $event)" />
      </div>
      <div v-if="!model && form.id.trim()" class="model-editor__preview"><ModelCapabilities :model="previewModel" /></div>
      <button type="button" class="model-editor__more" :aria-expanded="more" aria-controls="manual-model-settings" @click="more = !more">
        更多设置<AppIcon :name="more ? 'lucide:chevron-up' : 'lucide:chevron-down'" :size="16" />
      </button>
      <div v-if="more" id="manual-model-settings" class="model-editor__settings">
        <div class="model-editor__section">
          <span class="model-editor__label">模型类型</span>
          <div class="model-editor__choices" role="group" aria-label="模型类型">
            <button v-for="type in MODEL_TYPES" :key="type.value" type="button" class="model-editor__choice" :class="{ 'is-selected': (form.modelType || 'chat') === type.value }" :aria-pressed="(form.modelType || 'chat') === type.value" @click="update('modelType', type.value)"><AppIcon :name="type.icon" :size="16" />{{ type.label }}</button>
          </div>
          <template v-for="group in capabilityGroups" :key="group.label">
            <span class="model-editor__label model-editor__label--next">{{ group.label }}</span>
            <div class="model-editor__choices" role="group" :aria-label="group.label">
              <button v-for="capability in group.items" :key="capability.key" type="button" class="model-editor__choice" :class="{ 'is-selected': form[capability.key] }" :aria-pressed="Boolean(form[capability.key])" @click="update(capability.key, !form[capability.key])"><AppIcon :name="capability.icon" :size="16" />{{ capability.label }}</button>
            </div>
          </template>
          <template v-if="showEffortEditor">
            <div class="model-editor__effort-head">
              <span class="model-editor__label">思考强度</span>
              <button type="button" class="model-editor__restore" :disabled="efforts === undefined" @click="restoreCompatibleEfforts">恢复兼容四档</button>
            </div>
            <p class="model-editor__efforts-hint">{{ effortHint }}</p>
            <div class="model-editor__choices model-editor__effort-options" role="group" aria-label="常用思考档位">
              <button v-for="option in COMMON_EFFORTS" :key="option.value" type="button" class="model-editor__choice" :class="{ 'is-selected': isEffortSelected(option.value) }" :aria-pressed="isEffortSelected(option.value)" :data-effort="option.value" @click="toggleEffort(option.value)">{{ option.label }}</button>
            </div>
            <div v-if="customEfforts.length" class="model-editor__custom-efforts" role="list" aria-label="自定义思考档位">
              <span v-for="effort in customEfforts" :key="effort" class="model-editor__custom-effort" role="listitem" :aria-label="`自定义档位 ${effort}`">{{ effort }}<button type="button" :aria-label="`移除自定义档位 ${effort}`" @click="removeCustomEffort(effort)"><AppIcon name="Close" :size="12" /></button></span>
            </div>
            <div class="model-editor__custom-entry">
              <el-input :model-value="customEffort" aria-label="自定义思考档位" placeholder="输入自定义档位，例如 custom-effort" @update:model-value="customEffort = $event" @keydown.enter.prevent="addCustomEffort" />
              <el-button @click="addCustomEffort">添加档位</el-button>
            </div>
            <p class="model-editor__efforts-hint">最多 6 个非关闭档位与 1 个关闭档位；新选关闭会以 none 保存。</p>
            <p v-if="effortError" class="model-editor__effort-error" role="alert">{{ effortError }}</p>
          </template>
        </div>
        <div class="model-editor__section model-editor__limits">
          <div v-for="limit in limits" :key="limit.key" class="model-editor__limit">
            <label :for="`manual-model-${limit.key}`">{{ limit.label }}</label>
            <div class="model-editor__choices" role="group" :aria-label="`${limit.label}快捷输入`">
              <button v-for="preset in limit.presets" :key="preset.label" type="button" class="model-editor__preset" :class="{ 'is-selected': Number(form[limit.key]) === preset.value }" :aria-pressed="Number(form[limit.key]) === preset.value" :title="`${preset.value.toLocaleString()} Token`" @click="update(limit.key, String(preset.value))">{{ preset.label }}</button>
            </div>
            <el-input :id="`manual-model-${limit.key}`" :model-value="form[limit.key]" :aria-label="limit.label" inputmode="numeric" :placeholder="limit.placeholder" @update:model-value="update(limit.key, $event)" />
          </div>
        </div>
      </div>
      <p v-if="error" class="model-editor__error" role="alert">{{ error }}</p>
    </div>
    <template #footer>
      <el-button @click="emit('close')">取消</el-button>
      <el-button type="primary" @click="save">{{ model ? '保存模型' : '添加模型' }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { DEFAULT_CONTEXT_WINDOW, type ProviderModelConfig } from '@/config/harness'
import { MODEL_ABILITIES, MODEL_INPUTS, MODEL_TYPES } from '@/config/modelCapabilities'
import { isThinkingLevel, normalizeReasoningEfforts, reasoningEffortLabel } from '@/config/modelEfforts'
import { getPlatformApi } from '@/platform'
import ModelCapabilities from './ModelCapabilities.vue'

const props = defineProps<{ model?: ProviderModelConfig }>()
const emit = defineEmits<{ close: [], save: [model: ProviderModelConfig] }>()
const api = getPlatformApi()
const COMMON_EFFORTS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']
  .map(value => ({ value, label: reasoningEffortLabel(value) }))
const cloneEfforts = (value?: readonly string[]) => value === undefined ? undefined : normalizeReasoningEfforts(value) ?? []
const more = ref(false)
const error = ref('')
const lookupMessage = ref('')
const customEffort = ref('')
const effortError = ref('')
const efforts = ref<string[] | undefined>(cloneEfforts(props.model?.efforts))
let effortsEdited = false
const form = reactive({
  id: props.model?.id || '', name: props.model?.name || '',
  modelType: props.model?.modelType,
  multimodal: props.model?.multimodal ?? false, reasoning: props.model?.reasoning ?? false,
  toolCall: props.model?.toolCall, audioInput: props.model?.audioInput, videoInput: props.model?.videoInput,
  contextWindow: String(props.model?.contextWindow || DEFAULT_CONTEXT_WINDOW),
  maxTokens: props.model?.maxTokens ? String(props.model.maxTokens) : '',
})
type Field = Exclude<keyof typeof form, 'id'>
const defaults = { ...form }
const defaultEfforts = cloneEfforts(props.model?.efforts)
const capabilityGroups = [{ label: '模型能力', items: MODEL_ABILITIES }, { label: '输入模态', items: MODEL_INPUTS }]
const activeEfforts = computed(() => efforts.value ?? [])
const customEfforts = computed(() => activeEfforts.value.filter(value => value !== 'off' && value !== 'none' && !COMMON_EFFORTS.some(option => option.value === value)))
const showEffortEditor = computed(() => (form.modelType || 'chat') === 'chat' && form.reasoning)
const effortHint = computed(() => {
  if (efforts.value === undefined) return '未配置时按关闭/低/中/高兼容档位。'
  if (!efforts.value.length) return '当前显式设置为空：该模型无可用档位。'
  return `当前为显式档位列表，共 ${efforts.value.length} 个可用档位。`
})
const previewModel = computed(() => ({ ...form, efforts: efforts.value }))
const edited = new Set<Field>()
let revision = 0
let timer: ReturnType<typeof setTimeout> | undefined
let queriedId = ''
function update<K extends Field>(key: K, value: typeof form[K]) { edited.add(key); form[key] = value; error.value = '' }
const isOffEffort = (value: string) => value === 'off' || value === 'none'
const isEffortSelected = (value: string) => value === 'off'
  ? activeEfforts.value.some(isOffEffort)
  : activeEfforts.value.includes(value)
function commitEfforts(next: string[]) { efforts.value = next; effortsEdited = true; effortError.value = '' }
function toggleEffort(value: string) {
  const current = normalizeReasoningEfforts(efforts.value ?? []) ?? []
  if (value === 'off') {
    commitEfforts(current.some(isOffEffort) ? current.filter(item => !isOffEffort(item)) : [...current, 'none'])
    return
  }
  if (current.includes(value)) { commitEfforts(current.filter(item => item !== value)); return }
  const next = normalizeReasoningEfforts([...current, value]) ?? []
  if (!next.includes(value)) { effortError.value = '最多支持 6 个非关闭档位与 1 个关闭档位'; return }
  commitEfforts(next)
}
function addCustomEffort() {
  const token = customEffort.value.trim()
  if (!token) { effortError.value = '请输入自定义思考档位'; return }
  if (!isThinkingLevel(token)) { effortError.value = '档位需为 1–32 位小写字母、数字、点、下划线、冒号或连字符'; return }
  const current = normalizeReasoningEfforts(efforts.value ?? []) ?? []
  const duplicate = isOffEffort(token) ? current.some(isOffEffort) : current.includes(token)
  if (duplicate) { effortError.value = '该思考档位已存在'; return }
  const next = normalizeReasoningEfforts([...current, token]) ?? []
  const added = isOffEffort(token) ? next.some(isOffEffort) : next.includes(token)
  if (!added) { effortError.value = '最多支持 6 个非关闭档位与 1 个关闭档位'; return }
  customEffort.value = ''
  commitEfforts(next)
}
function removeCustomEffort(value: string) {
  commitEfforts((normalizeReasoningEfforts(efforts.value ?? []) ?? []).filter(item => item !== value))
}
function restoreCompatibleEfforts() {
  efforts.value = undefined
  effortsEdited = true
  customEffort.value = ''
  effortError.value = ''
}

const presets = (values: number[]) => values.map(value => ({ label: value === 1024 ? '1M' : `${value}K`, value: value * 1024 }))
const limits = [
  { key: 'contextWindow' as const, label: '上下文窗口', presets: presets([128, 200, 256, 400, 512, 1024]), placeholder: '例如 128000' },
  { key: 'maxTokens' as const, label: '最大输出 Token', presets: presets([16, 32, 64, 128, 256]), placeholder: '例如 65536' },
]

watch(() => form.id, () => {
  revision += 1
  clearTimeout(timer)
  queriedId = ''
  lookupMessage.value = ''
  error.value = ''
  customEffort.value = ''
  effortError.value = ''
  if (!effortsEdited) efforts.value = defaultEfforts === undefined ? undefined : [...defaultEfforts]
  for (const key of Object.keys(defaults) as Array<keyof typeof form>) {
    if (key !== 'id' && !edited.has(key)) Object.assign(form, { [key]: defaults[key] })
  }
  if (form.id.trim()) timer = setTimeout(lookup, 600)
}, { flush: 'sync' })

async function lookup() {
  clearTimeout(timer)
  const id = form.id.trim()
  if (props.model || !id || queriedId === id) return
  queriedId = id
  const current = ++revision
  lookupMessage.value = '正在从 Models.dev 匹配模型信息…'
  try {
    const result = await api?.lookupModelMetadata(id)
    if (current !== revision) return
    if (!result || result.error) { queriedId = ''; lookupMessage.value = result?.error || '暂时无法查询 Models.dev，可手动填写'; return }
    if (!result.model || !Object.keys(result.model).length) { lookupMessage.value = '未找到匹配信息，可手动填写'; return }
    const { efforts: lookedUpEfforts, ...metadata } = result.model
    for (const [key, value] of Object.entries(metadata)) {
      if (!edited.has(key as Field) && value !== undefined) Object.assign(form, { [key]: typeof value === 'number' ? String(value) : value })
    }
    if (lookedUpEfforts !== undefined && !effortsEdited) efforts.value = normalizeReasoningEfforts(lookedUpEfforts) ?? []
    lookupMessage.value = '已从 Models.dev 匹配，可继续调整'
  } catch {
    if (current === revision) { queriedId = ''; lookupMessage.value = '暂时无法查询 Models.dev，可手动填写' }
  }
}

function save() {
  const id = form.id.trim()
  if (!id) { error.value = '请填写模型 ID'; return }
  for (const limit of limits) {
    const value = form[limit.key].trim()
    if (value && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) <= 0)) {
      more.value = true
      error.value = `${limit.label}请填写正整数`
      return
    }
  }
  if (showEffortEditor.value && customEffort.value.trim()) {
    addCustomEffort()
    if (effortError.value) { more.value = true; error.value = effortError.value; return }
  }
  const { name: _name, maxTokens: _output, efforts: _efforts, ...original } = props.model || {}
  const savedEfforts = efforts.value === undefined ? undefined : normalizeReasoningEfforts(efforts.value) ?? []
  emit('save', {
    ...original, id, enabled: props.model?.enabled ?? true,
    ...(savedEfforts === undefined ? {} : { efforts: savedEfforts }),
    ...(form.name.trim() ? { name: form.name.trim() } : {}),
    ...(form.modelType ? { modelType: form.modelType } : {}),
    reasoning: form.reasoning, multimodal: form.multimodal,
    ...(typeof form.toolCall === 'boolean' ? { toolCall: form.toolCall } : {}),
    ...(typeof form.audioInput === 'boolean' ? { audioInput: form.audioInput } : {}),
    ...(typeof form.videoInput === 'boolean' ? { videoInput: form.videoInput } : {}),
    contextWindow: Number(form.contextWindow) || DEFAULT_CONTEXT_WINDOW,
    ...(form.maxTokens.trim() ? { maxTokens: Number(form.maxTokens) } : {}),
  })
}
onBeforeUnmount(() => { revision += 1; clearTimeout(timer) })
</script>

<style scoped lang="scss">
:global(.model-editor.el-dialog) { display: flex; flex-direction: column; max-height: calc(100vh - 64px); padding: 24px; border-radius: 16px; background: var(--cp-bg); }
:global(.model-editor .el-dialog__header) { flex-shrink: 0; padding: 0 32px 24px 0; }
:global(.model-editor .el-dialog__headerbtn) { top: 14px; right: 14px; }
:global(.model-editor .el-dialog__body) { min-height: 0; padding: 0; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--cp-border) transparent; }
:global(.model-editor .el-dialog__footer) { flex-shrink: 0; padding: 20px 0 0; }
.model-editor__body { padding: 0 4px 2px; color: var(--cp-text); font-size: var(--settings-text-base, 14px); }
.model-editor__field { display: grid; grid-template-columns: 116px minmax(0, 1fr); align-items: center; gap: 16px; margin-bottom: 18px; }
.model-editor__identity { display: flex; align-items: center; gap: 12px; min-width: 0; .el-input { flex: 1; min-width: 0; } }
.model-editor__field > label, .model-editor__label, .model-editor__limit > label { color: var(--cp-text-secondary); }
.model-editor__required { color: var(--cp-danger); }
.model-editor__lookup { margin: -10px 0 18px 132px; color: var(--cp-text-secondary); font-size: 12px; line-height: 1.5; }
.model-editor__more { display: inline-flex; align-items: center; gap: 6px; padding: 8px 0; margin: 0 0 4px; border: 0; background: transparent; color: var(--cp-text-secondary); font: inherit; cursor: pointer; &:hover { color: var(--cp-text); } }
.model-editor__settings { display: grid; gap: 16px; padding-top: 12px; }
.model-editor__section { padding: 16px; border: 1px solid var(--cp-border); border-radius: 12px; }
.model-editor__label { display: block; margin-bottom: 10px; }
.model-editor__label--next { margin-top: 18px; }
.model-editor__preview { display: flex; justify-content: flex-end; margin: -6px 0 12px; }
.model-editor__choices { display: flex; flex-wrap: wrap; gap: 8px; }
.model-editor__choice, .model-editor__preset { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 4px 12px; border: 1px solid var(--cp-border); background: var(--cp-bg); color: var(--cp-text); font: inherit; cursor: pointer; &:hover { background: var(--cp-bg-hover); } &.is-selected { border-color: var(--cp-text-secondary); background: var(--cp-bg-hover); } }
.model-editor__choice { border-radius: 8px; &[aria-disabled="true"] { cursor: default; } }
.model-editor__preset { border-radius: 999px; font-size: 12px; font-variant-numeric: tabular-nums; }
.model-editor__effort-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 18px; .model-editor__label { margin-bottom: 0; } }
.model-editor__restore { border: 0; padding: 4px 0; background: transparent; color: var(--cp-text-secondary); font: inherit; font-size: 12px; cursor: pointer; &:hover:not(:disabled) { color: var(--cp-text); } &:disabled { cursor: default; opacity: .45; } }
.model-editor__effort-options { margin-top: 10px; }
.model-editor__custom-efforts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.model-editor__custom-effort { display: inline-flex; align-items: center; gap: 4px; min-height: 28px; padding: 3px 4px 3px 10px; border: 1px solid var(--cp-border); border-radius: 999px; color: var(--cp-text-secondary); background: var(--cp-bg-elevated); font-size: 12px; button { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%; color: inherit; background: transparent; cursor: pointer; &:hover { background: var(--cp-bg-hover); color: var(--cp-text); } } }
.model-editor__custom-entry { display: flex; align-items: center; gap: 8px; margin-top: 10px; .el-input { flex: 1; min-width: 0; } }
.model-editor__efforts-hint { margin: 8px 0 0; color: var(--cp-text-secondary); font-size: 12px; line-height: 1.5; }
.model-editor__effort-error { margin: 8px 0 0; color: var(--cp-danger); font-size: 12px; }
.model-editor__limits { display: grid; gap: 20px; }
.model-editor__limit { display: grid; gap: 8px; }
.model-editor__error { margin: 12px 0 0; color: var(--cp-danger); font-size: 13px; }
.model-editor__more, .model-editor__choice, .model-editor__preset, .model-editor__restore, .model-editor__custom-effort button { &:focus-visible { outline: 2px solid var(--cp-text-secondary); outline-offset: 3px; } }
:deep(.el-input__wrapper) { min-height: 36px; border-radius: 8px; }
</style>
