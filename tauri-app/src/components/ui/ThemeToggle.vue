<script setup>
import AppIcon from './AppIcon.vue'
import { useTheme } from '../../composables/useTheme'

const { theme, setTheme } = useTheme()
</script>

<template>
  <div class="theme-toggle" role="group" aria-label="深浅色切换">
    <span class="thumb" :class="{ 'is-dark': theme === 'dark' }" aria-hidden="true"></span>
    <button
      type="button"
      class="t-btn"
      :class="{ 'is-active': theme === 'light' }"
      :aria-pressed="theme === 'light'"
      title="浅色模式"
      @click="setTheme('light')"
    >
      <AppIcon name="sun" :size="15" :stroke="2" />
    </button>
    <button
      type="button"
      class="t-btn"
      :class="{ 'is-active': theme === 'dark' }"
      :aria-pressed="theme === 'dark'"
      title="深色模式"
      @click="setTheme('dark')"
    >
      <AppIcon name="moon" :size="15" :stroke="2" />
    </button>
  </div>
</template>

<style scoped>
.theme-toggle {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 34px;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--bg-surface);
  border: 1px solid var(--border-pink);
  box-shadow: var(--shadow-control);
  flex: none;
}

.thumb {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 33px;
  height: 26px;
  border-radius: var(--radius-pill);
  background: linear-gradient(135deg, var(--accent), var(--primary));
  box-shadow: 0 2px 7px var(--primary-shadow);
  transition: transform var(--dur-base) var(--ease-out);
  pointer-events: none;
}

.thumb.is-dark {
  transform: translateX(33px);
}

.t-btn {
  position: relative;
  z-index: 1;
  width: 33px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-pill);
  color: var(--text-3);
  transition: color var(--dur-fast) ease-out;
}

.t-btn:hover {
  color: var(--text-1);
}

.t-btn.is-active,
.t-btn.is-active:hover {
  color: var(--on-primary);
}
</style>
