<template>
  <div v-if="visible" class="update-ready-toast" :class="{ 'is-error': error }" role="alert" aria-live="polite">
    <div class="update-ready-toast__icon">
      <AppIcon :name="error ? 'lucide:circle-alert' : 'lucide:circle-check'" size="20" />
    </div>
    <div class="update-ready-toast__body">
      <p class="update-ready-toast__title">{{ error ? errorTitle : '新版本已就绪' }}</p>
      <p class="update-ready-toast__desc">{{ error ? errorText : `v${version} 已下载完成，点击立即安装` }}</p>
    </div>
    <div class="update-ready-toast__actions">
      <button type="button" class="update-ready-toast__close" aria-label="关闭" @click="dismiss">×</button>
      <button v-if="error" type="button" class="update-ready-toast__install" @click="retry">重试</button>
      <button v-else type="button" class="update-ready-toast__install" @click="install">立即安装</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getPlatformApi, getPreference } from '@/platform'
import { updaterErrorMessage, type UpdaterErrorSnapshot, type UpdaterSnapshot } from '@/config/appUpdater'

const version = ref('')
const error = ref<UpdaterErrorSnapshot | null>(null)
const autoUpdateEnabled = computed(() => getPreference<boolean>('autoUpdateEnabled', true) !== false)
const errorTitle = computed(() => error.value?.kind === 'install' ? '安装更新失败' : error.value?.kind === 'download' ? '下载更新失败' : '检查更新失败')
const errorText = computed(() => error.value ? updaterErrorMessage(error.value.kind, error.value.message) : '')
const visible = computed(() => Boolean(error.value) || (Boolean(version.value) && autoUpdateEnabled.value))
let removeEventListener: (() => void) | undefined

function apply(value: UpdaterSnapshot) {
  if (value.status === 'downloaded') {
    error.value = null
    version.value = value.version
  } else if (value.status === 'error' && value.notify) {
    version.value = ''
    error.value = value
  } else {
    version.value = ''
    error.value = null
  }
}

onMounted(() => {
  const api = getPlatformApi()
  void api?.updater.getSnapshot().then(apply)
  removeEventListener = api?.updater.onEvent(apply)
})

onUnmounted(() => removeEventListener?.())

function dismiss() {
  version.value = ''
  error.value = null
}

async function install() {
  try {
    await getPlatformApi()?.updater.install()
  } catch {
    version.value = ''
  }
}

async function retry() {
  const pending = error.value
  if (!pending) return
  error.value = null
  const api = getPlatformApi()
  if (pending.retry === 'download') await api?.updater.download()
  else if (pending.retry === 'install') await api?.updater.install()
  else await api?.updater.check()
}
</script>

<style scoped lang="scss">
.update-ready-toast {
  position: fixed;
  left: 20px;
  bottom: 20px;
  z-index: $z-modal;
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 360px;
  padding: 14px 16px;
  border: 1px solid var(--cp-border);
  border-radius: 14px;
  background: var(--cp-bg-elevated);
  box-shadow: 0 8px 28px rgb(0 0 0 / 14%);
  animation: update-ready-toast-in $transition-fast;
}

.update-ready-toast.is-error { max-width: 420px; }
.update-ready-toast.is-error .update-ready-toast__icon { background: color-mix(in srgb, var(--cp-danger) 14%, transparent); color: var(--cp-danger); }
.update-ready-toast.is-error .update-ready-toast__desc { white-space: normal; }

.update-ready-toast__icon {
  display: grid;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 10px;
  background: var(--cp-primary-lighter);
  color: var(--cp-primary);
}

.update-ready-toast__body { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
.update-ready-toast__title { margin: 0; color: var(--cp-text); font-size: 14px; font-weight: 600; line-height: 1.4; }
.update-ready-toast__desc { margin: 0; overflow: hidden; color: var(--cp-text-secondary); font-size: 12px; line-height: 1.5; text-overflow: ellipsis; white-space: nowrap; }

.update-ready-toast__actions { display: flex; flex-shrink: 0; align-items: center; gap: 8px; margin-left: auto; }
.update-ready-toast__close { width: 24px; height: 24px; border: 0; border-radius: 6px; background: transparent; color: var(--cp-text-secondary); font-size: 16px; line-height: 1; cursor: pointer; }
.update-ready-toast__close:hover { background: var(--cp-bg-hover); color: var(--cp-text); }
.update-ready-toast__install { height: 30px; padding: 0 14px; border: 0; border-radius: 8px; background: var(--cp-primary); color: var(--cp-primary-contrast, #fff); font-size: 13px; font-weight: 500; cursor: pointer; }
.update-ready-toast__install:hover { filter: brightness(1.05); }

@keyframes update-ready-toast-in { from { opacity: 0; transform: translateY(8px); } }
@media (prefers-reduced-motion: reduce) { .update-ready-toast { animation: none; } }
</style>
