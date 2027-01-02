<script setup>
import { ref, onMounted, onBeforeUnmount, computed } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  modelValue: { type: String, required: true },
  options: { type: Array, required: true },
  icon: { type: String, default: 'filter' },
  ariaLabel: { type: String, default: '筛选' },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const root = ref(null)
const trigger = ref(null)
const open = ref(false)
const activeIndex = ref(0)

const current = computed(() => props.options.find((o) => o.value === props.modelValue) || props.options[0])
const hasValue = computed(() => props.modelValue !== 'all')

function toggle() {
  if (props.disabled) return
  open.value ? close(false) : show()
}

function show() {
  activeIndex.value = Math.max(0, props.options.findIndex((o) => o.value === props.modelValue))
  open.value = true
  document.addEventListener('pointerdown', onOutside, true)
}

function close(refocus = true) {
  if (!open.value) return
  open.value = false
  document.removeEventListener('pointerdown', onOutside, true)
  if (refocus && trigger.value) trigger.value.focus()
}

function choose(option) {
  emit('update:modelValue', option.value)
  close()
}

function onOutside(event) {
  if (root.value && !root.value.contains(event.target)) close(false)
}

function onTriggerKeydown(event) {
  if (props.disabled) return
  const count = props.options.length
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!open.value) {
      show()
      return
    }
    activeIndex.value = (activeIndex.value + (event.key === 'ArrowDown' ? 1 : -1) + count) % count
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (open.value) choose(props.options[activeIndex.value])
    else show()
  } else if (event.key === 'Escape') {
    if (open.value) {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }
}

function onBlur() {
  close(false)
}

onMounted(() => window.addEventListener('blur', onBlur))
onBeforeUnmount(() => {
  window.removeEventListener('blur', onBlur)
  document.removeEventListener('pointerdown', onOutside, true)
})
</script>

<template>
  <div ref="root" class="select" :class="{ 'is-open': open, 'has-value': hasValue, 'is-disabled': disabled }">
    <!-- L3：筛选下拉触发器用平面描边字段，不参与 3D 按压 -->
    <button
      ref="trigger"
      type="button"
      class="select-trigger"
      :disabled="disabled"
      role="combobox"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-label="ariaLabel"
      @click="toggle"
      @keydown="onTriggerKeydown"
    >
      <AppIcon :name="icon" :size="14" :stroke="1.9" class="trigger-icon" />
      <span class="trigger-value">{{ current?.label }}</span>
      <AppIcon name="chevronDown" :size="12" :stroke="2.1" class="trigger-arrow" />
    </button>

    <Transition name="pop">
      <div v-if="open" class="select-menu" role="listbox" :aria-label="ariaLabel">
        <button
          v-for="(opt, i) in options"
          :key="opt.value"
          type="button"
          class="select-option"
          :class="{ 'is-selected': opt.value === modelValue, 'is-active': i === activeIndex }"
          role="option"
          :aria-selected="opt.value === modelValue"
          @mouseenter="activeIndex = i"
          @click="choose(opt)"
        >
          <span class="option-check"><AppIcon v-if="opt.value === modelValue" name="check" :size="14" :stroke="2.4" /></span>
          <span>{{ opt.label }}</span>
        </button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.select {
  position: relative;
  display: inline-block;
  flex: none;
}

.select-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 112px;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--radius-control);
  background: var(--control-bg);
  border: 1px solid var(--control-border);
  box-shadow: var(--shadow-raised);
  color: var(--text-1);
  font-size: 12px;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0;
  white-space: nowrap;
  transition:
    border-color 140ms ease-out,
    background-color 140ms ease-out,
    color 140ms ease-out,
    box-shadow 140ms ease-out,
    transform 140ms ease-out;
}

.select-trigger:hover:not(:disabled) {
  border-color: var(--border-pink-strong);
  background: var(--control-bg-hover);
  color: var(--text-1);
}

.select-trigger:active:not(:disabled) {
  box-shadow: var(--shadow-raised-pressed);
}

.select-trigger:focus-visible,
.select.is-open .select-trigger {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--pink-tint-soft);
}

.select.has-value .select-trigger {
  background: var(--primary-wash);
  border-color: var(--accent-tag-border);
  color: var(--text-1);
  font-weight: 600;
}

.select.has-value .trigger-icon,
.select.is-open .trigger-icon {
  color: var(--primary);
  opacity: 1;
}

.select-trigger:disabled {
  opacity: 0.55;
  cursor: default;
}

.trigger-icon {
  flex: none;
  color: var(--text-2);
  opacity: 0.8;
}

.trigger-value {
  min-width: 0;
  line-height: 1;
  overflow: hidden;
  text-overflow: ellipsis;
}

.trigger-arrow {
  flex: none;
  color: var(--text-2);
  opacity: 0.75;
  transition: transform var(--dur-fast) ease-out;
}
.select.is-open .trigger-arrow {
  transform: rotate(180deg);
}

.select-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 50;
  min-width: 112px;
  width: max-content;
  max-height: 304px;
  overflow: auto;
  padding: 5px;
  border-radius: var(--radius-inner);
  background: var(--bg-elevated);
  border: 1px solid var(--border-lavender);
  box-shadow: var(--shadow-pop);
  transform-origin: top left;
}

.select-option {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 32px;
  padding: 0 10px 0 7px;
  border-radius: var(--radius-control);
  font-size: 13px;
  color: var(--text-2);
  text-align: left;
  white-space: nowrap;
  transition:
    background var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

.select-option.is-active {
  background: var(--bg-hover);
  color: var(--text-1);
}

.select-option.is-selected {
  background: var(--primary-wash);
  color: var(--text-1);
  font-weight: 600;
}

.option-check {
  width: 16px;
  height: 16px;
  display: grid;
  place-items: center;
  color: var(--primary);
  flex: none;
}

.pop-enter-active,
.pop-leave-active {
  transition:
    opacity 130ms ease-out,
    transform 150ms var(--ease-out);
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translateY(-5px) scale(0.97);
}
</style>
