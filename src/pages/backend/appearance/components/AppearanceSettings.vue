<template>
  <div class="appearance-settings">
    <section class="theme-settings" aria-label="主题设置">
    <div class="theme-row">
      <div class="theme-row__copy">
        <span class="theme-row__label">界面主题</span>
        <span class="theme-row__hint">选择浅色、深色或跟随系统主题。</span>
      </div>
      <el-segmented ref="themePicker" class="settings-segmented" :model-value="themeStore.themePreference" :options="themeOptions" aria-label="界面主题" @update:model-value="setTheme" />
    </div>
    <div class="theme-row">
      <div class="theme-row__copy">
        <span class="theme-row__label">主题切换动画</span>
        <span class="theme-row__hint">切换浅色与深色主题时显示过渡动画。</span>
      </div>
      <el-segmented class="settings-segmented" :model-value="layoutStore.config.themeTransitionAnimation ? 'on' : 'off'" :options="onOffOptions" aria-label="主题切换动画" @update:model-value="setThemeTransitionAnimation" />
    </div>
    <div class="theme-row">
      <div class="theme-row__copy">
        <span class="theme-row__label">加载动画</span>
        <span class="theme-row__hint">选择微应用加载时显示的动画。</span>
      </div>
      <el-select class="loading-picker" :model-value="loading.style.value" aria-label="加载动画" @update:model-value="setLoadingStyle">
        <el-option v-for="option in loadingStyles" :key="option.value" :label="option.label" :value="option.value">
          <span class="loading-picker__option"><AppLoadingIndicator :variant="option.value" :size="20" />{{ option.label }}</span>
        </el-option>
      </el-select>
    </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useLayoutStore } from '@/stores/layout'
import { useThemeStore } from '@/stores/theme'
import AppLoadingIndicator from '@/components/AppLoadingIndicator.vue'
import { useLoading, type LoadingStyle } from '@/hooks/useLoading'
import type { ThemePreference } from '@/types'

const themeStore = useThemeStore()
const layoutStore = useLayoutStore()
const loading = useLoading()
const themePicker = ref<{ $el?: HTMLElement }>()
const onOffOptions = [
  { label: '关闭', value: 'off' },
  { label: '开启', value: 'on' },
]
const themeOptions: Array<{ value: ThemePreference, label: string }> = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]
const loadingStyles: Array<{ value: LoadingStyle, label: string }> = [
  { value: 'element', label: '默认' }, { value: 'orbit', label: '轨道' }, { value: 'plane', label: '平面' }, { value: 'bounce', label: '弹跳' },
  { value: 'wave', label: '波浪' }, { value: 'pulse', label: '脉冲' }, { value: 'flow', label: '流动' }, { value: 'swing', label: '摇摆' },
  { value: 'circle', label: '圆环' }, { value: 'circle-fade', label: '渐隐圆环' }, { value: 'cube-grid', label: '方格' }, { value: 'wandering-cubes', label: '游走方块' },
  { value: 'folding-cube', label: '折叠方块' }, { value: 'chasing-dots', label: '追逐圆点' },
]
function setTheme(value: boolean | string | number) {
  const mode: ThemePreference = value === 'light' || value === 'dark' ? value : 'system'
  const element = themePicker.value?.$el
  const bounds = typeof element?.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : undefined
  const origin = bounds ? { clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2 } : undefined
  void themeStore.setThemeModeWithTransition(mode, origin, layoutStore.config.themeTransitionAnimation)
}
function setThemeTransitionAnimation(value: boolean | string | number) {
  layoutStore.setThemeTransitionAnimation(value === true || value === 'on')
}
function setLoadingStyle(style: LoadingStyle) { loading.setStyle(style) }
</script>

<style scoped lang="scss">
.appearance-settings { min-width: 0; }
.theme-settings { overflow: hidden; border: 1px solid var(--cp-border-light); border-radius: var(--cp-radius-md); }
.theme-row + .theme-row { border-top: 1px solid var(--cp-border-light); }
.theme-row { display: flex; align-items: center; justify-content: space-between; gap: 24px; min-height: 60px; padding: 10px 16px; }
.theme-row__copy { display: flex; min-width: 0; flex-direction: column; gap: 3px; }
.theme-row__label { color: var(--cp-text); font-size: var(--settings-text-base); font-weight: 450; }
.theme-row__hint { color: var(--cp-text-secondary); font-size: var(--settings-text-small); line-height: 18px; }
.loading-picker { width: 192px; }
.loading-picker__option { display: flex; align-items: center; gap: 8px; }
.loading-picker__option :deep(.app-loading-indicator) { width: 20px; height: 20px; }
</style>
