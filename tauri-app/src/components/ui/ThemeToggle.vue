<script setup>
import AppIcon from './AppIcon.vue'
import { useTheme } from '../../composables/useTheme'
const { theme, setTheme } = useTheme()
</script>
<template>
  <button type="button" class="theme-btn" :title="theme === 'dark' ? '切换浅色' : '切换深色'" :aria-label="theme === 'dark' ? '切换浅色' : '切换深色'" @click="setTheme(theme === 'dark' ? 'light' : 'dark')">
    <AppIcon :name="theme === 'dark' ? 'sun' : 'moon'" :size="16" :stroke="2" />
  </button>
</template>
<style scoped>
.theme-btn{width:34px;height:34px;display:grid;place-items:center;border-radius:50%;background:var(--bg-surface);border:1px solid var(--border-pink);box-shadow:var(--shadow-control);color:var(--primary-text);flex:none;transition:background var(--dur-fast) ease-out,color var(--dur-fast) ease-out}
.theme-btn:hover{background:var(--pink-tint)}
</style>
