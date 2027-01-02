<script setup>
import ThemeToggle from '../ui/ThemeToggle.vue'
import WindowControls from './WindowControls.vue'
</script>

<template>
  <!-- 右侧顶部 Header：仅承载全局控件（主题切换 + 窗口控制），全局悬浮搜索独立浮在上层 -->
  <header class="topbar" data-tauri-drag-region>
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
  justify-content: flex-end;
  padding: 0 14px 0 var(--space-page);
  background: var(--topbar-bg);
  -webkit-backdrop-filter: blur(var(--shell-blur));
  backdrop-filter: blur(var(--shell-blur));
  border-bottom: 1px solid var(--topbar-border);
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
}
</style>
