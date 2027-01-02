<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import AppBackdrop from './components/layout/AppBackdrop.vue'
import AppSidebar from './components/layout/AppSidebar.vue'
import AppTopbar from './components/layout/AppTopbar.vue'
import GlobalSearch from './components/layout/GlobalSearch.vue'
import HomeView from './views/HomeView.vue'
import RankingView from './views/RankingView.vue'
import HeroDetailView from './views/HeroDetailView.vue'
import AugmentDetailView from './views/AugmentDetailView.vue'
import GuidesView from './views/GuidesView.vue'
import GuideDetailView from './views/GuideDetailView.vue'
import SettingsView from './views/SettingsView.vue'
import ProfileView from './views/ProfileView.vue'
import LiveView from './views/LiveView.vue'
import ToolsView from './views/ToolsView.vue'
import AboutView from './views/AboutView.vue'
import AppIcon from './components/ui/AppIcon.vue'
import { toastState } from './composables/useToast'
import { useTheme } from './composables/useTheme'
import { useRankingData } from './services/rankingData'
import { useRoute } from './composables/useRoute'
import { notifyAppReady, isTauri } from './platform/runtime'
import { initDesktopService } from './services/desktopService'
import { initUpdateService, checkForUpdate } from './services/updateService'

// 初始化主题（浅色默认，读取本地保存的深浅色与强调色偏好）
useTheme()
// 触发排行榜数据异步加载（不阻塞首屏壳层）
useRankingData()

const { route, back, goRoot } = useRoute()

// 侧边栏展开/收起：持久化到本地，壳层通过 is-sidebar-collapsed 切换 --sidebar-w
const SIDEBAR_KEY = 'hexarchive.sidebar'
const sidebarCollapsed = ref(false)
try {
  sidebarCollapsed.value = localStorage.getItem(SIDEBAR_KEY) === 'collapsed'
} catch {
  /* 存储不可用时仅本次生效 */
}
function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value
  try {
    localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed.value ? 'collapsed' : 'expanded')
  } catch {
    /* 存储不可用时仅本次生效 */
  }
}

const VIEWS = {
  home: HomeView,
  ranking: RankingView,
  hero: HeroDetailView,
  augment: AugmentDetailView,
  guides: GuidesView,
  guide: GuideDetailView,
  settings: SettingsView,
  profile: ProfileView,
  live: LiveView,
  tools: ToolsView,
  about: AboutView,
}

const DETAIL_FALLBACK = {
  hero: 'ranking',
  augment: 'ranking',
  guide: 'guides',
  about: 'settings',
}

const view = computed(() => VIEWS[route.name] || HomeView)
const viewKey = computed(() => {
  switch (route.name) {
    case 'hero':
      return `hero-${route.params.id}`
    case 'augment':
      return `augment-${route.params.id}`
    case 'guide':
      return `guide-${route.params.augId}`
    default:
      return route.name
  }
})

// Esc 返回上一页：输入框 / 下拉内部会自行处理并阻止冒泡
function onKeydown(event) {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  if (!(route.name in DETAIL_FALLBACK)) return
  const target = event.target
  if (target && target.closest && target.closest('input, textarea, [role="combobox"], [role="listbox"]')) return
  back(DETAIL_FALLBACK[route.name])
}

let unlistenTray = null

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  // 桌面体验与数据更新：读取托盘/快捷键偏好，注册更新进度事件
  initDesktopService()
  initUpdateService()
  // 托盘菜单「检查数据更新」：切到设置页并立即检查 101 最新数据
  if (isTauri) {
    import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen('tray-check-update', () => {
          goRoot('settings')
          setTimeout(() => checkForUpdate(), 280)
        })
      )
      .then((fn) => {
        unlistenTray = fn
      })
      .catch(() => {})
  }
  // 等首帧绘制完成后再上报就绪，仅用于观察启动耗时
  requestAnimationFrame(() => {
    setTimeout(() => notifyAppReady(), 0)
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (typeof unlistenTray === 'function') unlistenTray()
})
</script>

<template>
  <div class="app-shell" :class="{ 'is-sidebar-collapsed': sidebarCollapsed }">
    <AppBackdrop />
    <AppSidebar :collapsed="sidebarCollapsed" />
    <div class="app-main">
      <AppTopbar :sidebar-collapsed="sidebarCollapsed" @toggle-sidebar="toggleSidebar" />
      <div class="view-host">
        <Transition :name="'page-' + route.direction" mode="out-in">
          <component :is="view" :key="viewKey" />
        </Transition>
      </div>
    </div>

    <!-- 全局悬浮搜索：浮在所有页面之上，可拖拽 -->
    <GlobalSearch />

    <Transition name="toast">
      <div v-if="toastState.visible" class="app-toast" :class="'is-' + toastState.kind" role="status" aria-live="polite">
        <span class="app-toast-icon">
          <AppIcon :name="toastState.kind === 'error' ? 'info' : 'check'" :size="13" :stroke="2.5" />
        </span>
        <span>{{ toastState.message }}</span>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.app-main {
  flex: 1;
  min-width: 0;
  height: 100%;
  margin-left: var(--sidebar-w);
  transition: margin-left var(--dur-base) var(--ease-out);
  display: flex;
  flex-direction: column;
}

.view-host {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
</style>
