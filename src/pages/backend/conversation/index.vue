<template>
  <SettingsPageShell title="对话设置">
    <section class="general-settings" aria-labelledby="editor-heading">
      <div class="section-heading">
        <h2 id="editor-heading">对话输入</h2>
      </div>

      <div class="settings-list">
        <div class="settings-row">
          <div class="settings-row__copy">
            <span class="settings-row__label">显示上下文使用情况</span>
            <span class="settings-row__hint">在对话输入区显示当前模型上下文的使用进度和详情。</span>
          </div>
          <el-segmented class="settings-segmented" :class="{ 'is-locked': Boolean(saving) }" :disabled="Boolean(saving)" :model-value="showContextUsage ? 'on' : 'off'" :options="onOffOptions" aria-label="显示上下文使用情况" @update:model-value="setShowContextUsage" />
        </div>
        <div class="settings-row">
          <div class="settings-row__copy">
            <span class="settings-row__label">发送快捷键</span>
            <span class="settings-row__hint">选择按 Enter 键时是发送消息，还是在输入框内插入新行。</span>
          </div>
          <el-segmented class="settings-segmented" :class="{ 'is-locked': Boolean(saving) }" :disabled="Boolean(saving)" :model-value="sendShortcut" :options="sendShortcutOptions" aria-label="发送快捷键" @update:model-value="setSendShortcut" />
        </div>
        <div class="settings-row">
          <div class="settings-row__copy">
            <span class="settings-row__label">运行中消息处理</span>
            <span class="settings-row__hint">队列会等待当前执行结束后处理；引导会在可介入时向运行中的任务补充方向。</span>
          </div>
          <el-segmented class="settings-segmented" :class="{ 'is-locked': Boolean(saving) }" :model-value="followupMode" :disabled="Boolean(saving)" :options="followupOptions" aria-label="运行中消息处理" @update:model-value="setFollowupMode" />
        </div>
        <div class="settings-row">
          <div class="settings-row__copy">
            <span class="settings-row__label">模型与思考选择方式</span>
            <span class="settings-row__hint">选择在同一个面板中设置模型和思考强度，或分别设置。</span>
          </div>
          <el-segmented class="settings-segmented" :class="{ 'is-locked': Boolean(saving) }" :model-value="modelPickerStyle" :disabled="Boolean(saving)" :options="modelPickerOptions" aria-label="模型与思考选择方式" @update:model-value="setModelPickerStyle" />
        </div>
        <div class="settings-row">
          <div class="settings-row__copy"><span class="settings-row__label">允许对话生成图片</span><span class="settings-row__hint">允许 Mira 在执行任务时调用图片模型，并将结果保存到当前工作目录。</span></div>
          <el-segmented class="settings-segmented" :class="{ 'is-locked': permissionControlsDisabled }" :model-value="config.imageGenerationEnabled ? 'on' : 'off'" :disabled="permissionControlsDisabled" :options="onOffOptions" aria-label="允许对话生成图片" @update:model-value="setImageGenerationEnabled" />
        </div>
        <div v-if="config.imageGenerationEnabled" class="settings-row">
          <div class="settings-row__copy"><span class="settings-row__label">图片生成模型</span><span class="settings-row__hint">只显示模型类型为“图片”的已启用模型；生成时按 OpenAI 兼容格式调用图片接口。</span></div>
          <el-select class="send-shortcut-picker" :model-value="imageModelValue" :disabled="!permissionConfigLoaded || permissionSaving" aria-label="图片生成模型" placeholder="选择图片模型" @update:model-value="setImageModel">
            <el-option v-for="item in imageModels" :key="`${item.providerId}/${item.modelId}`" :label="`${item.providerName} / ${item.modelName || item.modelId}`" :value="`${item.providerId}/${item.modelId}`" />
          </el-select>
        </div>
      </div>
    </section>
    <section class="general-settings" aria-labelledby="permission-heading">
      <p v-if="permissionError" class="settings-error" role="alert">{{ permissionError }} <el-button text @click="loadPermissions">重试</el-button></p>
      <div class="section-heading">
        <h2 id="permission-heading">权限</h2>
      </div>

      <div class="settings-list settings-list--permission">
        <div class="settings-row">
          <div class="settings-row__copy">
            <span class="settings-row__label">新任务默认权限</span>
            <span class="settings-row__hint">用于新建任务，已有任务保留各自的权限设置。</span>
          </div>
          <el-radio-group v-if="permissionConfigLoaded" class="permission-mode-picker" :model-value="config.globalDefaultMode" :disabled="permissionSaving || !permissionConfigLoaded" aria-label="新任务默认权限" @change="setGlobalDefaultMode">
            <el-radio-button v-for="mode in HARNESS_PERMISSION_OPTIONS" :key="mode.value" :value="mode.value" :disabled="mode.value === 'auto-approve' && !config.autoApproveEnabled || mode.value === 'full' && !config.fullAccessEnabled">{{ mode.label }}</el-radio-button>
          </el-radio-group>
          <span v-else class="permission-mode-placeholder" aria-label="正在加载权限" />
        </div>
        <div class="settings-row">
          <div class="settings-row__copy">
            <span class="settings-row__label">允许选择“自动审核”</span>
          </div>
          <el-segmented class="settings-segmented" :class="{ 'is-locked': permissionControlsDisabled }" :model-value="config.autoApproveEnabled ? 'on' : 'off'" :disabled="permissionControlsDisabled" :options="onOffOptions" aria-label="启用自动审核" @update:model-value="setPermissionAvailability('autoApproveEnabled', $event)" />
        </div>
        <div class="settings-row">
          <div class="settings-row__copy">
            <span class="settings-row__label">允许选择“完全访问”</span>
          </div>
          <el-segmented class="settings-segmented" :class="{ 'is-locked': permissionControlsDisabled }" :model-value="config.fullAccessEnabled ? 'on' : 'off'" :disabled="permissionControlsDisabled" :options="onOffOptions" aria-label="启用完全访问权限" @update:model-value="setPermissionAvailability('fullAccessEnabled', $event)" />
        </div>
      </div>
    </section>
  </SettingsPageShell>
</template>

<script setup lang="ts">
import { onBeforeRouteLeave } from 'vue-router'
import { computed, onMounted, ref } from 'vue'
import { miraShortcutLabel } from '@/platform/workbenchShortcuts'
import type { PermissionMode, SendShortcut } from '@/config/harness'
import { resolveComposerFollowupMode, resolveComposerModelPickerStyle } from '@/config/composerPreferences'
import { getPreference } from '@/platform'
import { HARNESS_PERMISSION_OPTIONS } from '@/config/harnessPermissions'
import { usePermissionSettings } from '../settings/usePermissionSettings'
import { useSettingsPreference } from '../settings/useSettingsPreference'
import SettingsPageShell from '../settings/components/SettingsPageShell.vue'
import { getPlatformApi } from '@/platform'
import type { ModelProviderSummary } from '@/config/harness'

const { saving, save } = useSettingsPreference()
const { config, loaded: permissionConfigLoaded, saving: permissionSaving, error: permissionError, load: loadPermissions, save: savePermission } = usePermissionSettings()
const showContextUsage = computed(() => getPreference('showContextUsage', true))
const sendShortcut = computed<SendShortcut>(() => getPreference<SendShortcut>('sendShortcut', 'enter') === 'mod-enter' ? 'mod-enter' : 'enter')
const sendShortcutOptions = computed(() => [
  { label: '按 Enter 键', value: 'enter' },
  { label: `按 ${miraShortcutLabel('Enter')} 键`, value: 'mod-enter' },
])
const followupMode = computed(() => resolveComposerFollowupMode(getPreference('followupMode', 'queue')))
const modelPickerStyle = computed(() => resolveComposerModelPickerStyle(getPreference('modelPickerStyle', 'combined')))
const onOffOptions = [
  { label: '关闭', value: 'off' },
  { label: '开启', value: 'on' },
]
const followupOptions = [
  { label: '队列', value: 'queue' },
  { label: '引导', value: 'guide' },
]
const modelPickerOptions = [
  { label: '联合', value: 'combined' },
  { label: '分开', value: 'separate' },
]
const permissionControlsDisabled = computed(() => !permissionConfigLoaded.value || permissionSaving.value)
const providers = ref<ModelProviderSummary[]>([])
const imageModels = computed(() => providers.value.flatMap(provider => provider.enabled ? provider.models.filter(model => model.enabled && model.modelType === 'image').map(model => ({ providerId: provider.id, providerName: provider.name, modelId: model.id, modelName: model.name })) : []))
const imageModelValue = computed(() => config.imageGenerationProviderId && config.imageGenerationModelId ? `${config.imageGenerationProviderId}/${config.imageGenerationModelId}` : '')
function resolveEnabled(value: boolean | string | number) { return value === true || value === 'on' }
function setShowContextUsage(value: boolean | string | number) { void save('showContextUsage', resolveEnabled(value)) }
function setSendShortcut(value: boolean | string | number) { void save('sendShortcut', value === 'enter' ? 'enter' : 'mod-enter') }
function setFollowupMode(value: boolean | string | number) { if (value === 'queue' || value === 'guide') void save('followupMode', value) }
function setModelPickerStyle(value: boolean | string | number) { if (value === 'combined' || value === 'separate') void save('modelPickerStyle', value) }
function setGlobalDefaultMode(mode: PermissionMode) { void savePermission({ globalDefaultMode: mode }) }
function setPermissionAvailability(key: 'autoApproveEnabled' | 'fullAccessEnabled', enabled: boolean | string | number) { void savePermission({ [key]: resolveEnabled(enabled) }) }
function setImageGenerationEnabled(value: boolean | string | number) { void savePermission({ imageGenerationEnabled: resolveEnabled(value) }) }
function setImageModel(value: string) { const slash = value.indexOf('/'); if (slash > 0) void savePermission({ imageGenerationProviderId: value.slice(0, slash), imageGenerationModelId: value.slice(slash + 1) }) }
onMounted(async () => { try { providers.value = (await getPlatformApi()?.listProviders()) || [] } catch {} })
onBeforeRouteLeave(() => !saving.value && !permissionSaving.value)
</script>

<style scoped lang="scss">
.general-settings { min-width: 0; }
.general-settings + .general-settings { margin-top: 24px; }

.section-heading { margin-bottom: 12px; }
.section-heading h2 { margin: 0; color: var(--cp-text); font-size: var(--settings-text-section); font-weight: 550; letter-spacing: -0.01em; }

.settings-list { overflow: hidden; border: 1px solid var(--cp-border-light); border-radius: var(--cp-radius-md); }
.settings-list .settings-row { padding-right: 16px; padding-left: 16px; }
.send-shortcut-picker { width: 260px; }
.permission-mode-picker :deep(.el-radio-button) { --el-radio-button-checked-bg-color: var(--cp-primary); --el-radio-button-checked-text-color: var(--cp-primary-contrast); --el-radio-button-checked-border-color: var(--cp-primary); }
.permission-mode-placeholder { display: block; width: 360px; height: 34px; border: 1px solid var(--cp-border); border-radius: 8px; background: var(--cp-bg-hover); }

.settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  min-height: 60px;
  padding: 10px 4px 10px 0;
  border-bottom: 1px solid var(--cp-border-light);
  &:last-child { border-bottom: none; }
}
.settings-row__copy { display: flex; min-width: 0; flex-direction: column; gap: 3px; }
.settings-row__label { color: var(--cp-text); font-size: var(--settings-text-base); font-weight: 450; }
.settings-row__hint { color: var(--cp-text-secondary); font-size: var(--settings-text-small); line-height: 18px; }

@media (max-width: 640px) {
  .settings-row { align-items: flex-start; }
  .settings-row :deep(.settings-segmented) { margin-top: 5px; }
}
</style>
