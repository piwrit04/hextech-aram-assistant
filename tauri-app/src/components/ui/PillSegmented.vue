<script setup>
// L1 导航 / 切换控件：平面滑动胶囊。
// 规范（全站统一）：平面凹槽（浅灰粉底，无内阴影 / 无描边）+ 实心主色选中块（白字，无渐变 / 无外阴影 / 无硬底边）
// + 280ms 弹性滑动（位置与尺寸由 useSlidingPill 量出）。
// 同一套规范用于：排行页签、排序分段、品质筛选、设置动效三选项、设置分区导航。
import { ref } from 'vue'
import { useSlidingPill } from '../../composables/useSlidingPill'

const props = defineProps({
  modelValue: { type: String, required: true },
  // [{ value, label }]
  options: { type: Array, required: true },
  ariaLabel: { type: String, default: '切换选项' },
  disabled: { type: Boolean, default: false },
  // 等宽铺满（备用；动效三选项默认改为紧凑分段）
  fill: { type: Boolean, default: false },
  // 立体卡片分段（DESIGN.md §3.1；只给非设置页使用，默认 false 保持设置页旧样式）
  raised: { type: Boolean, default: false },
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
    :class="{ 'is-fill': fill, 'is-disabled': disabled, 'is-raised': raised }"
    role="group"
    :aria-label="ariaLabel"
  >
    <span v-if="!raised" class="pill-seg-thumb" :class="{ 'is-ready': ready }" :style="pillStyle" aria-hidden="true"></span>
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
/* 凹槽：纯平面浅色底，无边框、无内阴影、无凹陷感 */
.pill-seg {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: var(--seg-pad);
  border-radius: var(--radius-inner);
  background: var(--seg-track);
  flex: none;
}

.pill-seg.is-fill {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  width: 100%;
}

/* 选中块：纯樱粉高亮 + 白字 + 柔和阴影；滑动 280ms 弹性 */
.pill-seg-thumb {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  border-radius: var(--seg-radius);
  background: var(--highlight);
  box-shadow: 0 5px 14px -6px var(--primary-shadow);
  pointer-events: none;
  will-change: transform, width, height;
}

.pill-seg-thumb.is-ready {
  transition:
    transform 280ms var(--ease-spring),
    width 280ms var(--ease-spring),
    height 280ms var(--ease-spring),
    opacity 160ms ease;
}

/* 分段项：统一高度 / 圆角 / 字号（全站所有滑块共用） */
.pill-item {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--seg-h);
  padding: 0 var(--seg-px);
  border-radius: var(--seg-radius);
  color: var(--text-2);
  font-size: var(--seg-font);
  line-height: 1;
  font-weight: 600;
  white-space: nowrap;
  transition: color var(--dur-fast) ease-out;
}

.pill-item:hover:not(:disabled):not(.is-active) {
  color: var(--text-1);
}

.pill-item.is-active {
  color: var(--on-primary);
  font-weight: 700;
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

/* ===== 立体卡片分段（DESIGN.md §3.1：未选中=白底描边立体卡，选中=粉色立体卡） ===== */
.pill-seg.is-raised {
  gap: 3px;
  padding: 3px;
  background: var(--seg-track-raised);
  border: 1px solid var(--chip-border);
}

.pill-seg.is-raised .pill-item {
  background: var(--control-bg);
  border: 1px solid var(--control-border);
  color: var(--text-1);
  box-shadow: var(--shadow-raised);
  transition:
    background-color 140ms ease-out,
    color 140ms ease-out,
    box-shadow 140ms ease-out,
    transform 140ms ease-out;
}

.pill-seg.is-raised .pill-item:hover:not(:disabled):not(.is-active) {
  background: var(--control-bg-hover);
  color: var(--text-1);
}

.pill-seg.is-raised .pill-item:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: var(--shadow-raised-pressed);
}

.pill-seg.is-raised .pill-item.is-active {
  background: var(--highlight);
  border-color: transparent;
  color: var(--on-primary);
  font-weight: 700;
  box-shadow: var(--shadow-raised-active);
}
</style>
