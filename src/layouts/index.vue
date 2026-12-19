<template>
  <div class="mira-shell" :class="[`mira-shell--${windowChrome}`, { 'mira-shell--fullscreen': isFullScreen }]" :style="{ '--mira-desktop-zoom': desktopZoomFactor }">
    <header class="mira-shell__bar">
      <div class="mira-shell__identity">
        <el-popover v-model:visible="appMenuVisible" trigger="click" placement="bottom-start" :width="220" :show-arrow="false" transition="mira-app-menu" popper-class="mira-app-switcher-popper">
          <template #reference>
            <button type="button" class="mira-shell__app-switch" aria-label="选择应用" :aria-expanded="appMenuVisible">
              <span>{{ currentAppName }}</span><DevBadge v-if="currentApp?.test" /><AppIcon name="ArrowDown" />
            </button>
          </template>
          <nav class="mira-app-switcher" aria-label="应用列表">
            <button v-for="app in applications" :key="app.code" type="button" :class="{ 'is-current': currentAppCode === app.code, 'is-dev': app.test }" :aria-current="currentAppCode === app.code ? 'true' : undefined" :aria-label="`${app.code === 'main' ? 'Mira Harness' : app.name}${app.test ? ' dev' : ''}`" @click="switchApp(app.code)">
              <img v-if="app.code === 'main'" class="mira-app-switcher__logo" :src="miraMark" alt="" />
              <img v-else-if="app.iconUrl" class="mira-app-switcher__logo" :src="app.iconUrl" alt="" />
              <AppIcon v-else :name="app.icon || 'Grid'" />
              <span class="mira-app-switcher__name">{{ app.code === 'main' ? 'Mira Harness' : app.name }}</span>
              <span v-if="app.test || currentAppCode === app.code" class="mira-app-switcher__status" aria-hidden="true">
                <DevBadge v-if="app.test" />
                <i v-if="currentAppCode === app.code" class="mira-app-switcher__current-dot" />
              </span>
            </button>
          </nav>
        </el-popover>
        <div v-if="showAppNavigation" class="mira-shell__navigation" role="group" aria-label="应用导航">
          <el-tooltip v-if="appNavigation.controls" popper-class="mira-tooltip mira-shortcut-tooltip mira-shell-tooltip" transition="mira-shell-hint" :show-after="350" :hide-after="0" :offset="6" :show-arrow="false" placement="bottom" :enterable="false" :popper-style="{ pointerEvents: 'none' }">
            <button type="button" class="mira-shell__navigation-button" :aria-label="appNavigation.controls.sidebarOpen ? '收起会话侧栏' : '展开会话侧栏'" :aria-expanded="appNavigation.controls.sidebarOpen" @click="appNavigation.control('toggle-sidebar')"><AppIcon :name="appNavigation.controls.sidebarOpen ? 'lucide:panel-left-close' : 'lucide:panel-left-open'" /></button>
            <template #content><div class="mira-shell-tooltip__surface"><span>{{ appNavigation.controls.sidebarOpen ? '收起会话侧栏' : '展开会话侧栏' }}</span><span class="mira-shell-shortcut-keys"><kbd v-for="(key, index) in miraShortcutKeys(miraShortcutLabel('B'))" :key="index">{{ key }}</kbd></span></div></template>
          </el-tooltip>
          <el-tooltip popper-class="mira-tooltip mira-shortcut-tooltip mira-shell-tooltip" transition="mira-shell-hint" :show-after="350" :hide-after="0" :offset="6" :show-arrow="false" placement="bottom" :enterable="false" :popper-style="{ pointerEvents: 'none' }">
            <button type="button" class="mira-shell__navigation-button" aria-label="后退" :disabled="!appNavigation.state?.canGoBack || appNavigation.state?.busy" @click="appNavigation.go('back')"><AppIcon name="lucide:arrow-left" /></button>
            <template #content><div class="mira-shell-tooltip__surface"><span>后退</span><span class="mira-shell-shortcut-keys"><kbd v-for="(key, index) in miraShortcutKeys(miraShortcutLabel('['))" :key="index">{{ key }}</kbd></span></div></template>
          </el-tooltip>
          <el-tooltip popper-class="mira-tooltip mira-shortcut-tooltip mira-shell-tooltip" transition="mira-shell-hint" :show-after="350" :hide-after="0" :offset="6" :show-arrow="false" placement="bottom" :enterable="false" :popper-style="{ pointerEvents: 'none' }">
            <button type="button" class="mira-shell__navigation-button" aria-label="前进" :disabled="!appNavigation.state?.canGoForward || appNavigation.state?.busy" @click="appNavigation.go('forward')"><AppIcon name="lucide:arrow-right" /></button>
            <template #content><div class="mira-shell-tooltip__surface"><span>前进</span><span class="mira-shell-shortcut-keys"><kbd v-for="(key, index) in miraShortcutKeys(miraShortcutLabel(']'))" :key="index">{{ key }}</kbd></span></div></template>
          </el-tooltip>
          <div v-if="appNavigation.controls" class="mira-shell__new-task" :class="{ 'is-visible': !appNavigation.controls.sidebarOpen }" :aria-hidden="appNavigation.controls.sidebarOpen" :inert="appNavigation.controls.sidebarOpen || undefined">
            <el-tooltip popper-class="mira-tooltip mira-shortcut-tooltip mira-shell-tooltip" transition="mira-shell-hint" :show-after="350" :hide-after="0" :offset="6" :show-arrow="false" placement="bottom" :enterable="false" :popper-style="{ pointerEvents: 'none' }">
              <button type="button" class="mira-shell__navigation-button" aria-label="新建任务" @click="appNavigation.control('new-task')"><AppIcon name="lucide:message-circle-plus" /></button>
              <template #content><div class="mira-shell-tooltip__surface"><span>新建任务</span><span class="mira-shell-shortcut-keys"><kbd v-for="(key, index) in miraShortcutKeys(miraShortcutLabel('N'))" :key="index">{{ key }}</kbd></span></div></template>
            </el-tooltip>
          </div>
        </div>
      </div>
      <div class="mira-shell__actions">
        <el-tooltip popper-class="mira-tooltip mira-shortcut-tooltip mira-shell-tooltip" transition="mira-shell-hint" :show-after="350" :hide-after="0" :offset="6" :show-arrow="false" placement="bottom" :enterable="false" :popper-style="{ pointerEvents: 'none' }">
          <button type="button" class="mira-shell__icon-button" aria-label="全局搜索" @click="commandPaletteStore.open()"><AppIcon name="Search" /></button>
          <template #content><div class="mira-shell-tooltip__surface"><span>全局搜索</span><span class="mira-shell-shortcut-keys"><kbd v-for="(key, index) in miraShortcutKeys(miraShortcutLabel('K'))" :key="index">{{ key }}</kbd></span></div></template>
        </el-tooltip>
        <el-tooltip popper-class="mira-tooltip mira-shortcut-tooltip mira-shell-tooltip" transition="mira-shell-hint" :show-after="350" :hide-after="0" :offset="6" :show-arrow="false" placement="bottom" :enterable="false" :disabled="helpMenuVisible" :popper-style="{ pointerEvents: 'none' }">
          <span class="mira-shell__action-wrap">
            <el-popover :visible="helpMenuVisible" trigger="click" placement="bottom-end" :width="190" :show-arrow="false" :offset="6" transition="mira-app-menu" popper-class="mira-shell-help-popper" @update:visible="setHelpMenuVisible" @after-enter="focusHelpMenu">
              <template #reference>
                <button type="button" class="mira-shell__icon-button" aria-label="帮助" aria-haspopup="menu" :aria-expanded="helpMenuVisible" @keydown.esc.prevent="helpMenuVisible = false"><AppIcon name="lucide:circle-help" /></button>
              </template>
              <div class="mira-shell-help" role="menu" aria-label="帮助菜单" @keydown="onHelpMenuKeydown">
                <button type="button" role="menuitem" :disabled="helpBusy" @click="runHelp('shortcuts')"><AppIcon name="lucide:keyboard" :size="14" aria-hidden="true" /><span>键盘快捷键</span></button>
                <button type="button" role="menuitem" :disabled="helpBusy" @click="runHelp('settings')"><AppIcon name="lucide:settings" :size="14" aria-hidden="true" /><span>设置</span></button>
                <button type="button" role="menuitem" :disabled="helpBusy" @click="runHelp('resources')"><AppIcon name="lucide:activity" :size="14" aria-hidden="true" /><span>资源管理器</span></button>
                <div class="mira-shell-help__separator" role="separator" />
                <button type="button" role="menuitem" :disabled="helpBusy" @click="runHelp('feedback')"><AppIcon name="lucide:message-square" :size="14" aria-hidden="true" /><span>问题反馈</span></button>
                <button type="button" role="menuitem" :disabled="helpBusy" @click="runHelp('about')"><AppIcon name="lucide:info" :size="14" aria-hidden="true" /><span>关于 Mira</span></button>
                <p v-if="helpError" class="mira-shell-help__feedback" role="alert">{{ helpError }}</p>
              </div>
            </el-popover>
          </span>
          <template #content><div class="mira-shell-tooltip__surface"><span>帮助</span></div></template>
        </el-tooltip>
        <el-tooltip popper-class="mira-tooltip mira-shortcut-tooltip mira-shell-tooltip" transition="mira-shell-hint" :show-after="350" :hide-after="0" :offset="6" :show-arrow="false" placement="bottom" :enterable="false" :popper-style="{ pointerEvents: 'none' }">
          <button type="button" class="mira-shell__icon-button" aria-label="设置" @click="openSettings"><AppIcon name="Setting" /></button>
          <template #content><div class="mira-shell-tooltip__surface"><span>设置</span><span class="mira-shell-shortcut-keys"><kbd v-for="(key, index) in miraShortcutKeys(miraShortcutLabel(','))" :key="index">{{ key }}</kbd></span></div></template>
        </el-tooltip>
      </div>
    </header>

    <WindowsTitlebar v-if="windowChrome === 'windows-overlay'" :drag-region="false" />
    <div class="mira-shell__stage">
      <div class="mira-shell__canvas"><AppMain /></div>
    </div>
    <SearchBar v-if="!settingsOpen" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref } from 'vue'
import { miraShortcutKeys, miraShortcutLabel } from '@/platform/workbenchShortcuts'
import { isNavigationFailure, NavigationFailureType, useRoute, useRouter } from 'vue-router'
import { applications, findRuntimeMicroApp } from '@/config/runtime'
import { getAppCodeFromPath, getApplicationEntryPath, navigateToPath } from '@/config/navigation'
import { useCommandPaletteStore } from '@/stores/commandPalette'
import { useAppNavigationStore } from '@/stores/appNavigation'
import AppMain from './components/AppMain.vue'
import WindowsTitlebar from './components/WindowsTitlebar.vue'
import SearchBar from '@/components/SearchBar/index.vue'
import miraMark from '@/asset/mira-mark.png'
import DevBadge from '@/components/DevBadge.vue'
import { observeLocalApps } from '@/platform/localApps'

const route = useRoute()
const router = useRouter()
const settingsOpen = computed(() => router.currentRoute.value.path === '/settings' || router.currentRoute.value.path.startsWith('/settings/'))
const commandPaletteStore = useCommandPaletteStore()
const appNavigation = useAppNavigationStore()
const windowChrome = window.platform?.windowChrome ?? 'standard'
const desktopZoomFactor = ref(window.platform?.getDesktopZoomFactor?.() ?? 1)
const isFullScreen = ref(window.platform?.isFullScreen?.() ?? false)
const helpMenuVisible = ref(false)
const helpBusy = ref(false)
const helpError = ref('')
let removeZoomListener: (() => void) | undefined
let removeFullScreenListener: (() => void) | undefined
let removeAppsListener: (() => void) | undefined
onMounted(() => {
  removeAppsListener = observeLocalApps(router)
  removeZoomListener = window.platform?.onDesktopZoomChanged?.(factor => { if (Number.isFinite(factor) && factor > 0) desktopZoomFactor.value = factor })
  removeFullScreenListener = window.platform?.onFullScreenChanged?.(value => { isFullScreen.value = value })
  desktopZoomFactor.value = window.platform?.getDesktopZoomFactor?.() ?? 1
  isFullScreen.value = window.platform?.isFullScreen?.() ?? false
})
onUnmounted(() => { removeZoomListener?.(); removeFullScreenListener?.(); removeAppsListener?.() })
const showAppNavigation = computed(() => route.path === '/workspace/harness-react' && Boolean(appNavigation.state))
const appMenuVisible = ref(false)
provide('mira-shell-overlay-open', computed(() => appMenuVisible.value || helpMenuVisible.value || commandPaletteStore.visible))
const currentAppCode = computed(() => getAppCodeFromPath(route.path))
const currentApp = computed(() => findRuntimeMicroApp(currentAppCode.value))
const currentAppName = computed(() => {
  if (currentAppCode.value === 'main') return 'Mira Harness'
  return findRuntimeMicroApp(currentAppCode.value)?.name || '应用'
})

function switchApp(code: string) {
  appMenuVisible.value = false
  void navigateToPath(router, getApplicationEntryPath(code))
}

function openSettings() {
  void router.push({ path: '/settings/general', query: { from: route.fullPath } })
}

function setHelpMenuVisible(value: boolean) {
  helpMenuVisible.value = value
  if (value) helpError.value = ''
}

function focusHelpMenu() {
  document.querySelector<HTMLButtonElement>('.mira-shell-help [role="menuitem"]:not(:disabled)')?.focus()
}

function onHelpMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); helpMenuVisible.value = false; return }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const items = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')]
  if (!items.length) return
  event.preventDefault()
  const current = items.indexOf(document.activeElement as HTMLButtonElement)
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : event.key === 'ArrowDown' ? (current + 1 + items.length) % items.length : current <= 0 ? items.length - 1 : current - 1
  items[index]?.focus()
}

async function navigateFromHelp(path: string) {
  const target = route.path.startsWith('/settings')
    ? { path, query: route.query }
    : { path, query: { from: route.fullPath } }
  const failure = await router.push(target)
  if (isNavigationFailure(failure) && !isNavigationFailure(failure, NavigationFailureType.duplicated)) throw new Error('页面未切换')
}

async function runHelp(command: 'shortcuts' | 'settings' | 'resources' | 'feedback' | 'about') {
  if (helpBusy.value) return
  helpBusy.value = true
  helpError.value = ''
  try {
    if (command === 'shortcuts') await navigateFromHelp('/settings/keyboard-shortcuts')
    else if (command === 'settings') await navigateFromHelp('/settings/general')
    else if (command === 'feedback') await navigateFromHelp('/settings/about')
    else if (command === 'resources') {
      const openResources = window.platform?.openResourceManager
      if (!openResources) throw new Error('当前版本不支持资源管理器')
      await openResources()
    } else {
      const windowCommand = window.platform?.windowCommand
      if (!windowCommand) throw new Error('当前版本不支持关于窗口')
      await windowCommand('about')
    }
    helpMenuVisible.value = false
  } catch {
    helpError.value = command === 'resources' ? '未能打开资源管理器，请重试。' : command === 'about' ? '未能打开关于 Mira，请重试。' : '未能打开页面，当前输入已保留，请重试。'
  } finally {
    helpBusy.value = false
  }
}
</script>

<style scoped lang="scss">
.mira-shell {
  --cp-titlebar-height: 36px;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100vh;
  min-width: 0;
  overflow: hidden;
  color: var(--cp-text);
  background: var(--cp-bg-elevated);
}

.mira-shell__bar {
  background: var(--cp-bg-elevated);
  display: flex;
  flex: 0 0 var(--cp-titlebar-height);
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 16px 0 92px;
  -webkit-app-region: drag;
}

:global([data-theme='light'] .mira-shell__bar) { background: #f8f8f9; }

.mira-shell--standard .mira-shell__bar { padding-left: 16px; }
.mira-shell--macos-overlay .mira-shell__bar { padding-left: max(92px, calc(92px / var(--mira-desktop-zoom, 1))); }
.mira-shell--macos-overlay.mira-shell--fullscreen .mira-shell__bar { padding-left: 16px; }
.mira-shell--windows-overlay .mira-shell__bar { padding-left: 16px; padding-right: 110px; }

.mira-shell__identity,
.mira-shell__actions { display: flex; min-width: 0; align-items: center; -webkit-app-region: no-drag; }
.mira-shell__identity { gap: 10px; }
.mira-shell__actions { flex: 0 0 auto; gap: 4px; }
.mira-shell__app-switch { display: flex; min-width: 0; max-width: 220px; height: 32px; align-items: center; gap: 8px; padding: 0 8px; border: 0; border-radius: var(--cp-radius-md); color: var(--cp-text-secondary); background: transparent; font-size: 12px; }
.mira-shell__app-switch span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mira-shell__app-switch .app-icon { flex: 0 0 auto; font-size: 13px; }
.mira-shell__icon-button { display: grid; width: 32px; height: 32px; place-items: center; padding: 0; border: 0; border-radius: var(--cp-radius-md); color: var(--cp-text-secondary); background: transparent; font-size: 14px; }
.mira-shell__action-wrap { display: inline-flex; align-items: center; }
.mira-shell__navigation { display: flex; flex: 0 0 auto; align-items: center; gap: 2px; }
.mira-shell__navigation-button { display: grid; width: 28px; height: 28px; place-items: center; padding: 0; border: 0; border-radius: var(--cp-radius-md); color: var(--cp-text-secondary); background: transparent; font-size: 14px; }
.mira-shell__new-task { display: inline-flex; width: 0; overflow: hidden; opacity: 0; pointer-events: none; transition: opacity 300ms ease-out, width 300ms ease-out; }
.mira-shell__new-task.is-visible { width: 28px; opacity: 1; pointer-events: auto; }
.mira-shell__new-task .mira-shell__navigation-button { flex: 0 0 28px; }
@media (prefers-reduced-motion: reduce) { .mira-shell__new-task { transition: none; } }
.mira-shell__navigation-button:hover:not(:disabled) { color: var(--cp-text); background: var(--cp-bg-hover); }
.mira-shell__navigation-button:focus-visible { outline: 2px solid var(--cp-text-secondary); outline-offset: 2px; }
.mira-shell__navigation-button:disabled { color: var(--cp-text-tertiary); cursor: default; opacity: .45; }
.mira-shell__app-switch:hover,
.mira-shell__app-switch:focus-visible,
.mira-shell__icon-button:hover,
.mira-shell__icon-button:focus-visible { color: var(--cp-text); background: var(--cp-bg-hover); outline: none; }

.mira-shell__stage { flex: 1; min-height: 0; padding: 0; }
.mira-shell__canvas { display: flex; flex-direction: column; width: 100%; height: 100%; min-width: 0; overflow: hidden; border: 0px solid var(--cp-layout-border); border-radius: var(--cp-radius-md); background: var(--cp-bg); }
</style>

<style lang="scss">
// The shell is raised above native app views for overlays. Its canvas must let
// the live app beneath it show through; only the overlay itself paints on top.
html.mira-native-overlay,
.mira-native-overlay body,
.mira-native-overlay #app,
.mira-native-overlay .mira-shell,
.mira-native-overlay .mira-shell__canvas,
.mira-native-overlay .app-main--micro-app { background: transparent; }
// Keep Popper positioning on the transparent wrapper; animate the entire painted surface.
.mira-app-switcher-popper.el-popover.el-popper,
.mira-shell-help-popper.el-popover.el-popper { padding: 0; border: 0; background: transparent; box-shadow: none; }
.mira-app-switcher,
.mira-shell-help { display: flex; flex-direction: column; gap: 2px; padding: 5px; border: 1px solid var(--cp-border); border-radius: 8px; color: var(--cp-text); background: var(--cp-bg-overlay); box-shadow: 0 8px 24px rgb(0 0 0 / .1); transform-origin: top left; --mira-app-menu-y: -4px; }
.mira-shell-help { transform-origin: top right; }
.mira-app-switcher-popper[data-popper-placement^='top'] .mira-app-switcher { transform-origin: bottom left; --mira-app-menu-y: 4px; }
.mira-shell-help-popper[data-popper-placement^='top'] .mira-shell-help { transform-origin: bottom right; --mira-app-menu-y: 4px; }
.mira-app-switcher button { display: flex; width: 100%; min-height: 34px; align-items: center; gap: 10px; padding: 5px 8px; border: 0; border-radius: var(--cp-radius-sm); color: var(--cp-text); background: transparent; font-size: 13px; text-align: left; }
.mira-app-switcher button:hover,
.mira-app-switcher button:focus-visible,
.mira-app-switcher button.is-current { background: var(--cp-bg-hover); outline: none; }
.mira-shell-help button { display: flex; width: 100%; min-height: 28px; align-items: center; gap: 8px; padding: 5px 8px; border: 0; border-radius: var(--cp-radius-sm); color: var(--cp-text); background: transparent; font-size: 12px; line-height: 1.4; text-align: left; }
.mira-shell-help button:hover:not(:disabled),
.mira-shell-help button:focus-visible { background: var(--cp-bg-hover); outline: none; }
.mira-shell-help button:disabled { opacity: .4; }
.mira-shell-help button .app-icon { flex: 0 0 auto; font-size: 14px; }
.mira-shell-help__separator { height: 1px; margin: 4px 2px; background: var(--cp-border); }
.mira-shell-help__feedback { max-width: 240px; margin: 0; padding: 8px; color: var(--cp-text-secondary); font-size: 12px; line-height: 1.5; }
.mira-shell-help__feedback[role='alert'] { color: var(--cp-danger); }
.mira-app-switcher__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mira-app-switcher button .app-icon { flex: 0 0 auto; font-size: 16px; }
.mira-app-switcher__logo { width: 18px; height: 18px; flex: 0 0 auto; object-fit: contain; }
.mira-app-switcher__status { display: grid; flex: 0 0 24px; height: 18px; place-items: center; }
.mira-app-switcher__current-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--cp-success); }
.mira-app-switcher .is-current .mira-dev-badge { display: none; }
.mira-app-switcher .is-current:is(:hover, :focus-visible) .mira-dev-badge { display: block; }
.mira-app-switcher .is-current.is-dev:is(:hover, :focus-visible) .mira-app-switcher__current-dot { display: none; }
.mira-app-menu-enter-active { transition: opacity 150ms cubic-bezier(.16, 1, .3, 1); }
.mira-app-menu-leave-active { transition: opacity 100ms ease-in; pointer-events: none; }
.mira-app-menu-enter-from, .mira-app-menu-leave-to { opacity: 0; }
.mira-app-menu-enter-active .mira-app-switcher,
.mira-app-menu-enter-active .mira-shell-help { animation: mira-app-menu-surface-enter 150ms cubic-bezier(.16, 1, .3, 1) both; }
.mira-app-menu-leave-active .mira-app-switcher,
.mira-app-menu-leave-active .mira-shell-help { animation: mira-app-menu-surface-exit 100ms ease-in both; }
@keyframes mira-app-menu-surface-enter { from { scale: .95; translate: 0 var(--mira-app-menu-y); } to { scale: 1; translate: 0 0; } }
@keyframes mira-app-menu-surface-exit { from { scale: 1; translate: 0 0; } to { scale: .95; translate: 0 0; } }
</style>
