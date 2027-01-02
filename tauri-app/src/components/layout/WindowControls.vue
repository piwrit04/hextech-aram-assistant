<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import { hasDesktopWindow } from '../../platform/runtime'
import {
  minimizeWindow,
  toggleMaximizeWindow,
  closeWindow,
  isWindowMaximized,
  onWindowResized,
} from '../../platform/window'

const maximized = ref(false)
let unlisten = null
let disposed = false

onMounted(async () => {
  if (!hasDesktopWindow) return
  try {
    maximized.value = await isWindowMaximized()
    unlisten = await onWindowResized(async () => {
      maximized.value = await isWindowMaximized()
    })
    if (disposed && typeof unlisten === 'function') unlisten()
  } catch {
    /* 忽略：窗口状态同步失败不影响按钮使用 */
  }
})

onBeforeUnmount(() => {
  disposed = true
  if (typeof unlisten === 'function') unlisten()
})
</script>

<template>
  <div v-if="hasDesktopWindow" class="window-controls" role="group" aria-label="窗口控制">
    <button type="button" class="win-btn" v-tip="'最小化'" aria-label="最小化" @click="minimizeWindow">
      <AppIcon name="minus" :size="15" :stroke="1.9" />
    </button>
    <button
      type="button"
      class="win-btn"
      v-tip="maximized ? '还原' : '最大化'"
      :aria-label="maximized ? '还原' : '最大化'"
      @click="toggleMaximizeWindow"
    >
      <AppIcon :name="maximized ? 'restore' : 'square'" :size="14" :stroke="1.9" />
    </button>
    <button type="button" class="win-btn win-close" v-tip="'关闭'" aria-label="关闭" @click="closeWindow">
      <AppIcon name="x" :size="16" :stroke="1.9" />
    </button>
  </div>
</template>

<style scoped>
/* 与主题切换按钮统一：无背景 / 无边框 / 无阴影，同尺寸同圆角同悬停底色 */
.window-controls {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

.win-btn {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-control);
  background: transparent;
  border: none;
  box-shadow: none;
  color: var(--text-2);
  transition:
    background-color var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

.win-btn:hover {
  background: var(--primary-wash);
  color: var(--text-1);
}

.win-close:hover {
  background: var(--loss);
  color: #ffffff;
}
</style>
