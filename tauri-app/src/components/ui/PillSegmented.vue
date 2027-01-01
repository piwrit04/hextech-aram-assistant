<script setup>
// L1 导航 / 切换控件：滑动胶囊分段。
// 与页签（tab-pill）、侧边栏（nav-pill）、设置分区（sec-nav-pill）共用同一套视觉语言：
// 凹槽底色 + 渐变高亮块 + 1.5px 内描边 + 280ms 弹性滑动（位置由 useSlidingPill 量出）。
import { ref } from 'vue'
import { useSlidingPill } from '../../composables/useSlidingPill'

const props = defineProps({
  modelValue: { type: String, required: true },
  // [{ value, label }]
  options: { type: Array, required: true },
  ariaLabel: { type: String, default: '切换选项' },
  disabled: { type: Boolean, default: false },
  // 等宽铺满（如设置页动效三选项）
  fill: { type: Boolean, default: false },
  // 每个选项按钮附带的类名（兼容既有样式 / 自检选择器）
  itemClass: { type: [String, Array, Object], default: '' },
})

const emit = defineEmits(['update:modelValue'])

const el = ref(null)
const { pillStyle, ready } = useSlidingPill(el, '.pill-item.is-active')
</script>

<template>
  <div
    ref="el"
    class="pill-seg"
    :class="{ 'is-fill': fill, 'is-disabled': disabled }"
    role="group"
    :aria-label="ariaLabel"
  >
    <span class="pill-seg-thumb" :class="{ 'is-ready': ready }" :style="pillStyle" aria-hidden="true"></span>
    <button
      v-for="opt in options"
      :key="opt.value"
      type="button"
      class="pill-item"
      :class="[itemClass, { 'is-active': modelValue === opt.value }]"
      :aria-pressed="modelValue === opt.value"
      :disabled="disabled"
      @click="emit('update:modelValue', opt.value)"
    >
      {{ opt.label }}
    </button>
  </div>
</template>

<style scoped>
.pill-seg {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-inner);
  background: var(--bg-subtle);
  flex: none;
}

.pill-seg.is-fill {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  width: 100%;
}

/* 流体胶囊选中底：位置 / 宽高由 useSlidingPill 量出，弹性滑动 */
.pill-seg-thumb {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  border-radius: var(--radius-control);
  background: linear-gradient(100deg, var(--bg-surface) 0%, var(--bg-surface) 55%, var(--accent-soft) 100%);
  box-shadow:
    inset 0 0 0 1.5px var(--border-pink-strong),
    0 2px 6px -2px var(--primary-shadow);
  pointer-events: none;
  will-change: transform, width;
}

.pill-seg-thumb.is-ready {
  transition:
    transform 280ms var(--ease-spring),
    width 280ms var(--ease-spring),
    opacity 160ms ease;
}

.pill-item {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  padding: 0 12px;
  border-radius: var(--radius-control);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  transition: color var(--dur-fast) ease-out;
}

.pill-item:hover:not(:disabled):not(.is-active) {
  color: var(--text-1);
}

.pill-item.is-active {
  color: var(--primary-text);
}

.pill-item:disabled {
  opacity: 0.55;
  cursor: default;
}

.pill-item:focus-visible {
  z-index: 2;
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
