<script setup>
import AppIcon from './AppIcon.vue'
import { useTheme } from '../../composables/useTheme'
const { theme, setTheme } = useTheme()
</script>
<template>
  <button
    type="button"
    class="theme-btn"
    :title="theme === 'dark' ? '切换浅色' : '切换深色'"
    :aria-label="theme === 'dark' ? '切换浅色' : '切换深色'"
    @click="setTheme(theme === 'dark' ? 'light' : 'dark')"
  >
    <AppIcon :name="theme === 'dark' ? 'sun' : 'moon'" :size="16" :stroke="2" />
  </button>
</template>
<style scoped>
/* 与窗口控制按钮统一：都无背景、无边框、无阴影，同一尺寸与悬停底色 */
.theme-btn {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-control);
  background: transparent;
  border: none;
  box-shadow: none;
  color: var(--text-2);
  flex: none;
  transition:
    background-color var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}
.theme-btn:hover {
  background: var(--primary-wash);
  color: var(--primary-text);
}
</style>
