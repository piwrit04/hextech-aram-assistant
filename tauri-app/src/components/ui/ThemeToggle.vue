<script setup>
import { ref, onBeforeUnmount } from 'vue'
import AppIcon from './AppIcon.vue'
import { useTheme } from '../../composables/useTheme'

const { theme, setTheme } = useTheme()
const spinning = ref(false)
let spinTimer = 0

function toggle() {
  spinning.value = true
  clearTimeout(spinTimer)
  spinTimer = window.setTimeout(() => {
    spinning.value = false
  }, 520)
  setTheme(theme.value === 'dark' ? 'light' : 'dark')
}

onBeforeUnmount(() => clearTimeout(spinTimer))
</script>

<template>
  <button
    type="button"
    class="theme-btn"
    :class="{ 'is-spinning': spinning }"
    v-tip="theme === 'dark' ? '切换浅色' : '切换深色'"
    :aria-label="theme === 'dark' ? '切换浅色' : '切换深色'"
    @click="toggle"
  >
    <span class="theme-ico" :class="{ 'is-dark': theme === 'dark' }" aria-hidden="true">
      <AppIcon name="moon" :size="16" :stroke="2" class="ico ico-moon" />
      <AppIcon name="sun" :size="16" :stroke="2" class="ico ico-sun" />
    </span>
  </button>
</template>

<style scoped>
/* 与窗口控制按钮统一：无背景、无边框、无阴影，同一尺寸与悬停底色；图标日月旋转切换 */
.theme-btn {
  position: relative;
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
    color var(--dur-fast) ease-out,
    transform 140ms var(--ease-spring);
}

.theme-btn:hover {
  background: var(--primary-wash);
  color: var(--primary);
}

.theme-btn:active {
  transform: scale(0.9);
}

.theme-ico {
  position: relative;
  width: 16px;
  height: 16px;
  display: block;
  transition: transform 320ms var(--ease-spring);
}

.theme-btn:hover .theme-ico {
  transform: rotate(-14deg) scale(1.08);
}

.theme-btn.is-spinning .theme-ico {
  animation: theme-ico-spin 480ms var(--ease-spring);
}

.ico {
  position: absolute;
  inset: 0;
  transition:
    transform 440ms var(--ease-spring),
    opacity 200ms ease;
}

.ico-moon {
  opacity: 1;
  transform: rotate(0deg) scale(1);
}

.ico-sun {
  opacity: 0;
  transform: rotate(-110deg) scale(0.3);
}

.theme-ico.is-dark .ico-moon {
  opacity: 0;
  transform: rotate(95deg) scale(0.3);
}

.theme-ico.is-dark .ico-sun {
  opacity: 1;
  transform: rotate(0deg) scale(1);
}

/* 点击时按钮外圈晕开一圈粉光（LeiBox 日/夜开关的“光带”意象的轻量版） */
.theme-btn.is-spinning::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  animation: theme-ring 500ms ease-out;
}

@keyframes theme-ico-spin {
  0% {
    transform: rotate(0deg) scale(1);
  }
  45% {
    transform: rotate(170deg) scale(0.82);
  }
  100% {
    transform: rotate(360deg) scale(1);
  }
}

@keyframes theme-ring {
  0% {
    box-shadow: 0 0 0 0 var(--pink-tint);
    opacity: 1;
  }
  100% {
    box-shadow: 0 0 0 8px transparent;
    opacity: 0;
  }
}
</style>
