<script setup>
// 回到顶部：长页面 / 长列表向下滚动超过一屏后浮出，滚回顶部附近自动淡出。
// 只做「滚动容器」的快捷归位，不改原生滚动行为。
import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue'
import AppIcon from './AppIcon.vue'
import { prefersReducedMotion } from '../../composables/useMotion'

const props = defineProps({
  // 返回实际滚动容器（通常传 () => pageEl / () => tableRef.value?.getScrollEl()）
  getScroller: { type: Function, default: null },
  threshold: { type: Number, default: 360 },
})

const visible = ref(false)
let target = null
let raf = 0

function onScroll() {
  if (raf) return
  raf = requestAnimationFrame(() => {
    raf = 0
    if (target) visible.value = target.scrollTop > props.threshold
  })
}

function bind() {
  target = props.getScroller ? props.getScroller() : null
  if (!target) return false
  target.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
  return true
}

function toTop() {
  if (!target) return
  target.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

onMounted(async () => {
  await nextTick()
  if (bind()) return
  // 子组件 ref 可能还没就绪：再等两帧重试一次
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      bind()
    })
  })
})

onBeforeUnmount(() => {
  if (target) target.removeEventListener('scroll', onScroll)
  if (raf) cancelAnimationFrame(raf)
})
</script>

<template>
  <Transition name="back-top">
    <button
      v-if="visible"
      type="button"
      class="back-top"
      aria-label="回到顶部"
      @click="toTop"
    >
      <AppIcon name="arrowUp" :size="16" :stroke="2.2" />
    </button>
  </Transition>
</template>

<style scoped>
/* 贴右下角外缘：落在页面右留白 / 卡片内边距里，不压住列表底部按钮与行尾箭头 */
.back-top {
  position: fixed;
  right: 6px;
  bottom: 24px;
  z-index: 40;
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  padding: 0;
  line-height: 1;
  border-radius: var(--radius-pill);
  background: var(--control-bg);
  border: 1px solid var(--control-border);
  box-shadow: var(--shadow-raised);
  color: var(--text-2);
  transition:
    color 140ms ease-out,
    border-color 140ms ease-out,
    background-color 140ms ease-out,
    box-shadow 140ms ease-out;
}

.back-top:hover {
  color: var(--primary);
  border-color: var(--border-pink-strong);
  box-shadow: var(--shadow-pop);
}

.back-top:active {
  box-shadow: var(--shadow-raised-pressed);
}

.back-top:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.back-top-enter-active,
.back-top-leave-active {
  transition:
    opacity 160ms ease-out,
    transform 180ms var(--ease-out);
}
.back-top-enter-from,
.back-top-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.94);
}
</style>
