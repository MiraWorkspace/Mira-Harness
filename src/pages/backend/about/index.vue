<template>
  <SettingsPageShell class="about-settings" title="关于Mira" :show-title="false">
    <section class="about-page" aria-labelledby="about-title">
      <section class="about-card">
        <header class="about-card-header">
          <h1 id="about-title">关于 Mira</h1>
          <a class="about-repository" :href="repositoryUrl" target="_blank" rel="noreferrer" aria-label="Mira 的 GitHub 仓库（在浏览器中打开）">
            <AppIcon name="lucide:github" size="20" />
          </a>
        </header>
        <div class="about-identity">
          <img class="about-logo" :src="miraLogo" alt="Mira 图标">
          <div class="about-name">
            <h2>Mira</h2>
            <p>你的 AI 创作伙伴</p>
            <span class="about-version" aria-label="当前版本">v{{ appVersion }}</span>
          </div>
          <div class="about-update-actions" :data-state="snapshot.status" role="group" aria-label="更新操作">
            <button type="button" class="about-action about-update" :data-state="snapshot.status" :disabled="updateButtonDisabled" :aria-label="updateButtonLabel" @click="handleUpdateAction">
              <span class="about-update__fill" :style="{ transform: `scaleX(${updateProgress / 100})` }" aria-hidden="true" />
              <AppIcon v-if="snapshot.status === 'checking'" name="lucide:loader-circle" class="is-spinning" size="16" />
              <span class="about-update__label">{{ updateButtonLabel }}</span>
            </button>
            <button v-if="snapshot.status === 'downloading'" type="button" class="about-update-cancel" aria-label="取消下载" title="取消下载" @click="handleCancelUpdate">取消</button>
          </div>
        </div>
        <div class="about-setting-row">
          <div class="about-setting-copy">
            <span class="about-setting-label">自动更新</span>
            <span class="about-hint">关闭后不再检测新版本，也不通知更新</span>
          </div>
          <el-segmented class="about-segmented" :class="{ 'is-locked': Boolean(saving) }" :disabled="Boolean(saving)" :model-value="autoUpdateEnabled ? 'on' : 'off'" :options="onOffOptions" aria-label="自动更新" @update:model-value="setAutoUpdateEnabled" />
        </div>
        <div class="about-setting-row">
          <div class="about-setting-copy">
            <span class="about-setting-label">检查更新间隔</span>
            <span class="about-hint">打开自动更新后按此间隔检查新版本</span>
          </div>
          <el-segmented class="about-segmented" :class="{ 'is-locked': Boolean(saving) || !autoUpdateEnabled }" :disabled="Boolean(saving) || !autoUpdateEnabled" :model-value="checkInterval" :options="intervalOptions" aria-label="检查更新间隔" @update:model-value="setCheckInterval" />
        </div>
        <div class="about-setting-row">
          <div class="about-setting-copy">
            <span class="about-setting-label">自动下载更新</span>
            <span class="about-hint">发现新版本后自动后台下载，下载完成提醒你安装</span>
          </div>
          <el-segmented class="about-segmented" :class="{ 'is-locked': Boolean(saving) || !autoUpdateEnabled }" :disabled="Boolean(saving) || !autoUpdateEnabled" :model-value="autoDownloadEnabled ? 'on' : 'off'" :options="onOffOptions" aria-label="自动下载更新" @update:model-value="setAutoDownloadEnabled" />
        </div>
      </section>

      <section class="about-card about-resources" aria-label="帮助与支持">
        <div class="about-resource-row">
          <AppIcon name="lucide:badge-help" size="18" /><span>帮助文档</span>
          <a class="about-action" :href="`${repositoryUrl}#readme`" target="_blank" rel="noreferrer" aria-label="查看 Mira 帮助文档（在浏览器中打开）">查看</a>
        </div>
        <div class="about-resource-row">
          <AppIcon name="lucide:rss" size="18" /><span>更新日志</span>
          <a class="about-action" :href="releasesUrl" target="_blank" rel="noreferrer" aria-label="查看 Mira 更新日志（在浏览器中打开）">查看</a>
        </div>
        <div class="about-resource-row">
          <AppIcon name="lucide:message-square" size="18" /><span>问题与建议</span>
          <a class="about-action" :href="issueUrl" target="_blank" rel="noreferrer" aria-label="在 GitHub 反馈问题（在浏览器中打开）">反馈</a>
        </div>
        <div class="about-resource-row">
          <AppIcon name="lucide:mail" size="18" /><span>邮件联系</span>
          <a class="about-action" href="mailto:tuyn53@163.com" target="_blank" rel="noreferrer" aria-label="使用默认邮件软件联系 Mira">邮件</a>
        </div>
        <div class="about-resource-row">
          <AppIcon name="lucide:heart" size="18" /><span>支持 Mira</span>
          <el-popover placement="top" :width="300" trigger="click" title="使用支付宝或微信扫码支持">
            <template #reference><el-button>支持开发</el-button></template>
            <div class="payment-code"><img :src="paymentCode" alt="支持 Mira 的支付宝与微信收款码"></div>
          </el-popover>
        </div>
      </section>
      <p class="about-credit">Made with care by Tuyn53</p>
    </section>
  </SettingsPageShell>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import miraLogo from '@/asset/mira-logo.png'
import paymentCode from '@/asset/paymentCode.jpg'
import { getPlatformApi, getPreference } from '@/platform'
import { UPDATE_CHECK_INTERVALS, resolveUpdateCheckInterval, type UpdateCheckInterval, type UpdaterSnapshot } from '@/config/appUpdater'
import { useSettingsPreference } from '../settings/useSettingsPreference'
import SettingsPageShell from '../settings/components/SettingsPageShell.vue'

const appVersion = __MIRA_VERSION__
const repositoryUrl = 'https://github.com/MiraWorkspace/Mira-Harness'
const releasesUrl = `${repositoryUrl}/releases`
// GitHub Issue 模板选择页，与 .github/ISSUE_TEMPLATE/（bug_report / feature_request / install_problem）对应
const issueUrl = 'https://github.com/MiraWorkspace/Mira-Harness/issues/new/choose'

const { saving, save } = useSettingsPreference()
const autoUpdateEnabled = ref(getPreference<boolean>('autoUpdateEnabled', true) !== false)
const autoDownloadEnabled = ref(getPreference<boolean>('autoDownloadEnabled', false) === true)
const checkInterval = ref<UpdateCheckInterval>(getPreference<UpdateCheckInterval>('updateCheckInterval', '6h'))
const snapshot = ref<UpdaterSnapshot>({ status: 'idle' })
const onOffOptions = [
  { label: '关闭', value: 'off' },
  { label: '开启', value: 'on' },
]
const intervalOptions = UPDATE_CHECK_INTERVALS.map(interval => ({ label: interval.label, value: interval.value }))
let removeEventListener: (() => void) | undefined

const updateProgress = computed(() => {
  if (snapshot.value.status === 'downloaded') return 100
  if (snapshot.value.status !== 'downloading') return 0
  const percent = Number.isFinite(snapshot.value.percent) ? snapshot.value.percent : 0
  return Math.min(100, Math.max(0, Math.round(percent)))
})

const updateButtonLabel = computed(() => {
  switch (snapshot.value.status) {
    case 'checking': return '检查中…'
    case 'available': return '下载更新'
    case 'downloading': return `下载中 ${updateProgress.value}%`
    case 'downloaded': return '立即安装'
    case 'not-available': return '检查更新'
    case 'error':
      if (snapshot.value.retry === 'download') return '重试下载'
      if (snapshot.value.retry === 'install') return '重试安装'
      return '重试检查'
    default: return '检查更新'
  }
})

const updateButtonDisabled = computed(() => snapshot.value.status === 'checking' || snapshot.value.status === 'downloading')

onMounted(() => {
  const api = getPlatformApi()
  void api?.updater.getSnapshot().then(value => { snapshot.value = value })
  removeEventListener = api?.updater.onEvent(value => {
    snapshot.value = value
  })
})

onUnmounted(() => removeEventListener?.())

async function handleUpdateAction() {
  const api = getPlatformApi()
  if (!api) return
  switch (snapshot.value.status) {
    case 'available':
      await api.updater.download()
      return
    case 'downloaded':
      await api.updater.install()
      return
    case 'downloading':
      return
    case 'checking':
      return
    case 'error':
      if (snapshot.value.retry === 'download') await api.updater.download()
      else if (snapshot.value.retry === 'install') await api.updater.install()
      else await api.updater.check()
      return
    default:
      await api.updater.check()
      return
  }
}

async function handleCancelUpdate() {
  const api = getPlatformApi()
  if (!api) return
  await api.updater.cancel()
}

async function setAutoUpdateEnabled(value: boolean | string | number) {
  const enabled = value === true || value === 'on'
  autoUpdateEnabled.value = enabled
  await save('autoUpdateEnabled', enabled)
}

async function setAutoDownloadEnabled(value: boolean | string | number) {
  const enabled = value === true || value === 'on'
  autoDownloadEnabled.value = enabled
  await save('autoDownloadEnabled', enabled)
}

async function setCheckInterval(value: string | number | boolean) {
  const interval = resolveUpdateCheckInterval(value)
  checkInterval.value = interval
  await save('updateCheckInterval', interval)
}
</script>

<style scoped lang="scss">
.about-settings :deep(.settings-main__content) { width: min(864px, 100%); }
.about-settings :deep(.settings-main__scroll) { scrollbar-width: none; scrollbar-gutter: auto; }
.about-settings :deep(.settings-main__scroll::-webkit-scrollbar) { display: none; }
.about-page { display: flex; flex-direction: column; gap: 16px; font-size: var(--settings-text-base); }
.about-card { padding: 0 20px; border: 1px solid var(--cp-border); border-radius: 14px; }
.about-card-header { display: flex; align-items: center; justify-content: space-between; min-height: 56px; border-bottom: 1px solid var(--cp-border-light); }
.about-card-header h1 { margin: 0; font-size: var(--settings-text-section); font-weight: 550; }
.about-repository { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: var(--cp-radius-md); color: var(--cp-text-secondary); }
.about-repository:hover { background: var(--cp-bg-hover); color: var(--cp-text); }
.about-identity { display: flex; align-items: center; gap: 16px; padding: 20px 0 16px; }
.about-logo { flex-shrink: 0; width: 80px; height: 80px; border-radius: 18px; object-fit: cover; }
.about-name h2 { margin: 0; color: var(--cp-text); font-size: 24px; font-weight: 600; line-height: 1.25; letter-spacing: -0.02em; }
.about-name p { margin: 5px 0 8px; color: var(--cp-text-secondary); line-height: 1.5; }
.about-version { display: inline-block; padding: 2px 7px; border: 1px solid var(--cp-border); border-radius: 6px; background: var(--cp-bg-elevated); color: var(--cp-text-secondary); font-size: var(--settings-text-small); font-variant-numeric: tabular-nums; line-height: 1.3; }
.about-setting-row { display: flex; align-items: center; justify-content: space-between; min-height: 56px; border-top: 1px solid var(--cp-border-light); }
.about-setting-copy { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
.about-setting-label { color: var(--cp-text); font-size: var(--settings-text-base); line-height: 1.4; }
.about-hint { color: var(--cp-text-secondary); font-size: var(--settings-text-small); line-height: 1.5; }
.about-setting-row {
  --about-seg-track: #f1f1f4;
  --about-seg-text: #6b6b75;
  --about-seg-selected-bg: #ffffff;
  --about-seg-selected-text: #1b1c21;
  --about-seg-selected-shadow: 0 1px 2px rgb(0 0 0 / 10%), 0 0 0 1px rgb(0 0 0 / 4%);
  --about-seg-disabled-track: #f4f4f5;
  --about-seg-disabled-text: #8b8b95;
  --about-seg-disabled-selected-bg: #e4e4e7;
  --about-seg-disabled-selected-text: #62626c;
}
:global([data-theme='dark'] .about-setting-row) {
  --about-seg-track: #2d2e32;
  --about-seg-text: #a1a1aa;
  --about-seg-selected-bg: #555558;
  --about-seg-selected-text: #f5f5f6;
  --about-seg-selected-shadow: 0 1px 2px rgb(0 0 0 / 30%);
  --about-seg-disabled-track: #28282d;
  --about-seg-disabled-text: #7c7c86;
  --about-seg-disabled-selected-bg: #34353a;
  --about-seg-disabled-selected-text: #a6a6ae;
}
.about-setting-row :deep(.el-segmented) {
  --el-border-radius-base: 10px;
  --el-segmented-bg-color: var(--about-seg-track);
  --el-segmented-color: var(--about-seg-text);
  --el-segmented-item-selected-bg-color: var(--about-seg-selected-bg);
  --el-segmented-item-selected-disabled-bg-color: var(--about-seg-disabled-selected-bg);
  --el-segmented-item-selected-color: var(--about-seg-selected-text);
  --el-segmented-item-disabled-color: var(--about-seg-disabled-text);
  --el-segmented-item-hover-color: var(--about-seg-selected-text);
  --el-segmented-item-hover-bg-color: transparent;
  --el-segmented-item-active-bg-color: transparent;
  font-size: var(--settings-text-small);
}
.about-setting-row :deep(.el-segmented.is-locked) {
  --el-segmented-bg-color: var(--about-seg-disabled-track);
  --el-segmented-color: var(--about-seg-disabled-text);
  --el-segmented-item-selected-bg-color: var(--about-seg-disabled-selected-bg);
  --el-segmented-item-selected-disabled-bg-color: var(--about-seg-disabled-selected-bg);
  --el-segmented-item-selected-color: var(--about-seg-disabled-selected-text);
  --el-segmented-item-disabled-color: var(--about-seg-disabled-text);
}
.about-setting-row :deep(.el-segmented .el-segmented__item) { height: 30px; padding: 0 16px; }
.about-setting-row :deep(.el-segmented .el-segmented__item-selected) { box-shadow: var(--about-seg-selected-shadow); }
.about-setting-row :deep(.el-segmented.is-locked .el-segmented__item.is-selected),
.about-setting-row :deep(.el-segmented.is-locked .el-segmented__item.is-selected.is-disabled) { color: var(--about-seg-disabled-selected-text); }
.about-setting-row :deep(.el-segmented.is-locked .el-segmented__item.is-disabled) { color: var(--about-seg-disabled-text); }
.about-setting-row :deep(.el-segmented.is-locked .el-segmented__item-selected) { box-shadow: none; }
.about-resource-row { display: flex; align-items: center; gap: 12px; min-height: 60px; border-bottom: 1px solid var(--cp-border-light); }
.about-resource-row:last-child { border-bottom: 0; }
.about-resource-row > .app-icon { flex-shrink: 0; color: var(--cp-text-secondary); }
.about-resource-row > .about-action, .about-resource-row > .el-button, .about-update-actions { margin-left: auto; }
.about-action { box-sizing: border-box; display: inline-flex; flex-shrink: 0; align-items: center; justify-content: center; min-width: 56px; height: 32px; padding: 0 12px; border: 1px solid var(--cp-border); border-radius: var(--el-border-radius-base); background: transparent; color: var(--cp-text); font-family: inherit; font-size: var(--settings-text-base); line-height: 1; text-decoration: none; cursor: pointer; transition: color 150ms ease-out, border-color 150ms ease-out, background-color 150ms ease-out; }
.about-action:hover { border-color: var(--cp-primary-light); background: var(--cp-primary-lighter); color: var(--cp-primary); }
.about-action:disabled { cursor: not-allowed; opacity: 0.6; }
.about-update-actions {
  --about-update-sheen: 0.42;
  position: relative;
  display: inline-flex;
  flex: none;
  width: 142px;
  height: 32px;
  overflow: hidden;
  isolation: isolate;
  border: 1px solid var(--cp-border);
  border-radius: var(--el-border-radius-base);
  background: var(--cp-bg-elevated);
  color: var(--cp-text);
  font-variant-numeric: tabular-nums;
  transition: color 150ms ease-out, border-color 150ms ease-out, background-color 150ms ease-out, box-shadow 150ms ease-out;
}
:global([data-theme='dark'] .about-update-actions) { --about-update-sheen: 0.2; }
.about-update-actions[data-state='available']:hover,
.about-update-actions[data-state='downloaded']:hover {
  border-color: color-mix(in srgb, var(--cp-primary) 46%, var(--cp-border));
  background: color-mix(in srgb, var(--cp-primary) 5%, var(--cp-bg-elevated));
  color: color-mix(in srgb, var(--cp-primary) 78%, var(--cp-text));
}
.about-update-actions[data-state='downloading'] {
  border-color: color-mix(in srgb, var(--cp-primary) 34%, var(--cp-border));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--cp-primary) 7%, transparent);
}
.about-update-actions[data-state='downloaded'] {
  border-color: color-mix(in srgb, var(--cp-primary) 58%, var(--cp-border));
  background: color-mix(in srgb, var(--cp-primary) 12%, var(--cp-bg-elevated));
  color: color-mix(in srgb, var(--cp-primary) 72%, var(--cp-text));
}
.about-update-actions[data-state='downloaded']:hover {
  border-color: color-mix(in srgb, var(--cp-primary) 72%, var(--cp-border));
  background: color-mix(in srgb, var(--cp-primary) 16%, var(--cp-bg-elevated));
  color: color-mix(in srgb, var(--cp-primary) 82%, var(--cp-text));
}
.about-update-actions[data-state='error'] {
  border-color: color-mix(in srgb, var(--cp-danger) 42%, var(--cp-border));
  color: var(--cp-danger);
}
.about-update-actions[data-state='error']:hover {
  border-color: color-mix(in srgb, var(--cp-danger) 62%, var(--cp-border));
  background: color-mix(in srgb, var(--cp-danger) 7%, var(--cp-bg-elevated));
  color: var(--cp-danger);
}
.about-update-actions .about-update {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  margin-left: 0;
  padding: 0 12px;
  overflow: hidden;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  cursor: default;
}
.about-update-actions[data-state='available'] .about-update,
.about-update-actions[data-state='downloaded'] .about-update,
.about-update-actions[data-state='error'] .about-update { cursor: pointer; }
.about-update-actions[data-state='downloading'] .about-update { padding: 0 8px; }
.about-update-actions[data-state='downloading'] .about-update:disabled { opacity: 1; }
.about-update-cancel {
  display: inline-flex;
  flex: none;
  width: 36px;
  height: 100%;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-left: 1px solid color-mix(in srgb, var(--cp-primary) 22%, var(--cp-border));
  border-radius: 0;
  background: transparent;
  color: var(--cp-text-secondary);
  font-family: inherit;
  font-size: var(--settings-text-small);
  line-height: 1;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}
.about-update-cancel:hover { background: var(--cp-bg-hover); color: var(--cp-text); }
.about-update-cancel:focus-visible { outline: 2px solid var(--cp-primary); outline-offset: -3px; }
.about-update-actions:has(:focus-visible) { outline: 2px solid var(--cp-primary); outline-offset: 2px; }
.about-update__fill {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  transform: scaleX(0);
  transform-origin: left center;
  background: linear-gradient(90deg, color-mix(in srgb, var(--cp-primary) 26%, transparent), color-mix(in srgb, var(--cp-primary) 13%, transparent));
  transition: transform 300ms cubic-bezier(0.22, 0.7, 0.25, 1), background 180ms ease;
}
.about-update-actions[data-state='downloaded'] .about-update__fill { background: color-mix(in srgb, var(--cp-primary) 16%, transparent); }
.about-update-actions[data-state='downloading'] .about-update__fill::before {
  content: "";
  position: absolute;
  top: 1px;
  right: -1px;
  bottom: 1px;
  width: 2px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--cp-primary) 84%, transparent);
  box-shadow: 0 0 11px 2px color-mix(in srgb, var(--cp-primary) 48%, transparent);
  animation: about-update-edge-pulse 1.25s ease-in-out infinite alternate;
}
.about-update-actions[data-state='downloading'] .about-update__fill::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(108deg, transparent 28%, rgb(255 255 255 / var(--about-update-sheen)) 47%, transparent 66%);
  background-size: 220% 100%;
  animation: about-update-sheen 1.7s linear infinite;
}
.about-update__label { position: relative; z-index: 1; white-space: nowrap; }
.about-update-actions .about-update > .app-icon { position: relative; z-index: 1; }
.about-update .is-spinning { animation: about-update-spin 1s linear infinite; }
@keyframes about-update-sheen {
  from { transform: translateX(-120%); }
  to { transform: translateX(120%); }
}
@keyframes about-update-edge-pulse {
  from { opacity: 0.55; }
  to { opacity: 1; }
}
@keyframes about-update-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .about-update-actions, .about-update-actions .about-update, .about-update__fill, .about-update-cancel { transition: none; }
  .about-update .is-spinning,
  .about-update-actions[data-state='downloading'] .about-update__fill::before,
  .about-update-actions[data-state='downloading'] .about-update__fill::after { animation: none; }
}
.about-action:focus-visible, .about-repository:focus-visible { outline: 2px solid var(--cp-primary); outline-offset: 2px; }
.about-credit { margin: 0; color: var(--cp-text-secondary); font-size: var(--settings-text-small); line-height: 1.6; text-align: center; }
.payment-code { display: flex; justify-content: center; }
.payment-code img { display: block; width: min(100%, 260px); border-radius: var(--cp-radius-md); }
</style>
