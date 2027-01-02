<script setup>
import AppIcon from '../ui/AppIcon.vue'
import ThemeToggle from '../ui/ThemeToggle.vue'
import WindowControls from './WindowControls.vue'

defineProps({
  sidebarCollapsed: { type: Boolean, default: false },
})
const emit = defineEmits(['toggle-sidebar'])
</script>

<template>
  <!-- 顶部控制栏：左侧侧边栏展开/收起，右侧主题切换 + 窗口控制；全局搜索独立浮在上层 -->
  <header class="topbar" data-tauri-drag-region>
    <button
      type="button"
      class="sidebar-toggle"
      :aria-label="sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'"
      :aria-pressed="sidebarCollapsed"
      v-tip="sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'"
      @click="emit('toggle-sidebar')"
    >
      <AppIcon :name="sidebarCollapsed ? 'panelLeftOpen' : 'panelLeftClose'" :size="17" :stroke="1.9" />
    </button>
    <div class="topbar-right">
      <ThemeToggle />
      <WindowControls />
    </div>
  </header>
</template>

<style scoped>
.topbar {
  position: relative;
  z-index: 10;
  height: var(--topbar-h);
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 14px 0 var(--space-page);
  background: var(--topbar-bg);
  -webkit-backdrop-filter: blur(var(--shell-blur));
  backdrop-filter: blur(var(--shell-blur));
  border-bottom: 1px solid var(--topbar-border);
}

/* 展开/收起侧边栏：与主题/窗口按钮同规格的安静图标钮 */
.sidebar-toggle {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  flex: none;
  border-radius: var(--radius-control);
  background: transparent;
  border: none;
  box-shadow: none;
  color: var(--text-2);
  transition:
    background-color var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out,
    transform var(--dur-fast) ease-out;
}

.sidebar-toggle:hover {
  background: var(--primary-wash);
  color: var(--primary);
}

.sidebar-toggle:active {
  transform: scale(0.92);
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
}
</style>
