<script setup>
// 立体按压按钮：悬停微微下沉、按住时表面内缩、松开回弹。
// 按压位移与多层阴影方案改写自 LeiBox「立体按压按钮」
//   https://leibox.pantoria.cn/docs/animations/tactile-push-button
//   原作者：少荃（抖音：宝龙体育优品小铺），LeiBox 社区投稿；源站未随附独立许可，商用前需向作者确认。
// 本项目改写：去掉演示页的固定字号 / 胶囊底座，改成适配粉白主题与深浅色的表面令牌。
import { ref } from 'vue'

defineProps({
  variant: { type: String, default: 'soft' }, // soft | field | ghost | solid
  active: { type: Boolean, default: false },
  emphasis: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  type: { type: String, default: 'button' },
})

const el = ref(null)
defineExpose({
  focus: (options) => el.value?.focus(options),
  blur: () => el.value?.blur(),
})
</script>

<template>
  <button
    ref="el"
    :type="type"
    class="press-btn"
    :class="[`v-${variant}`, { 'is-active': active, 'is-emphasis': emphasis, 'is-disabled': disabled }]"
    :disabled="disabled"
  >
    <span class="press-face"><slot /></span>
  </button>
</template>

<style scoped>
.press-btn {
  --face-bg: var(--bg-subtle);
  --face-border: transparent;
  --face-text: var(--text-2);
  --face-edge: var(--press-edge-soft);
  --face-shadow: rgba(70, 45, 80, 0.06);
  --face-inset: rgba(255, 255, 255, 0.5);

  position: relative;
  display: inline-flex;
  height: 30px;
  padding: 0;
  border-radius: var(--radius-control);
  color: var(--face-text);
  font-size: 12px;
  line-height: 1;
  font-weight: 600;
  white-space: nowrap;
  background: transparent;
  vertical-align: middle;
}

.press-btn.v-field {
  --face-bg: var(--bg-surface);
  --face-border: var(--border-pink);
  --face-text: var(--text-1);
  --face-edge: var(--press-edge);
  --face-shadow: rgba(70, 45, 80, 0.08);
}

.press-btn.v-ghost {
  --face-bg: transparent;
  --face-border: transparent;
  --face-text: var(--text-2);
  --face-edge: transparent;
  --face-shadow: transparent;
  --face-inset: transparent;
}

.press-btn.v-solid {
  --face-bg: var(--primary);
  --face-border: transparent;
  --face-text: var(--on-primary);
  --face-edge: var(--press-solid-edge);
  --face-shadow: var(--press-solid-shadow);
  --face-inset: var(--press-solid-inset);
}

.press-btn.is-emphasis,
.press-btn.is-active {
  --face-bg: var(--primary);
  --face-border: transparent;
  --face-text: var(--on-primary);
  --face-edge: var(--press-solid-edge);
  --face-shadow: var(--press-solid-shadow);
  --face-inset: var(--press-solid-inset);
}

.press-btn.v-field.is-emphasis {
  --face-bg: var(--accent-soft);
  --face-border: var(--border-pink-strong);
  --face-text: var(--text-1);
  --face-edge: var(--press-edge-soft);
  --face-shadow: rgba(70, 45, 80, 0.05);
  --face-inset: rgba(255, 255, 255, 0.4);
}

.press-face {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 100%;
  height: 100%;
  padding: 0 10px;
  border-radius: inherit;
  background: var(--face-bg);
  border: 1px solid var(--face-border);
  color: var(--face-text);
  box-shadow:
    0 2px 0 var(--face-edge),
    0 4px 8px -3px var(--face-shadow),
    inset 0 1px 0 var(--face-inset);
  transform: translateY(0);
  transition:
    transform 140ms var(--ease-out),
    box-shadow 140ms var(--ease-out),
    background-color 140ms ease-out,
    border-color 140ms ease-out,
    color 140ms ease-out;
}

.press-btn:hover:not(:disabled) .press-face {
  transform: translateY(1px);
  box-shadow:
    0 1px 0 var(--face-edge),
    0 2px 5px -2px var(--face-shadow),
    inset 0 1px 0 var(--face-inset);
}

.press-btn:hover:not(:disabled):not(.is-active):not(.is-emphasis):not(.v-solid) .press-face {
  background: var(--bg-hover);
  color: var(--text-1);
}

.press-btn.v-ghost:hover:not(:disabled):not(.is-active) .press-face {
  background: var(--primary-wash);
  color: var(--text-1);
}

.press-btn:active:not(:disabled) .press-face {
  transform: translateY(2px);
  box-shadow:
    0 0 0 var(--face-edge),
    0 1px 2px -1px var(--face-shadow),
    inset 0 2px 3px rgba(30, 20, 30, 0.16);
}

.press-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.press-btn:disabled,
.press-btn.is-disabled {
  opacity: 0.55;
  cursor: default;
}

/* 减少动效（系统设置或设置页显式选择）时取消按压缩放位移 */
@media (prefers-reduced-motion: reduce) {
  html:not([data-motion='full']) .press-face {
    transition: none;
  }
  html:not([data-motion='full']) .press-btn:hover:not(:disabled) .press-face,
  html:not([data-motion='full']) .press-btn:active:not(:disabled) .press-face {
    transform: none;
  }
}
html[data-motion='reduce'] .press-face {
  transition: none;
}
html[data-motion='reduce'] .press-btn:hover:not(:disabled) .press-face,
html[data-motion='reduce'] .press-btn:active:not(:disabled) .press-face {
  transform: none;
}
</style>
