<script setup>
import { computed } from 'vue'
import { QUALITY_META } from '../../constants/ranking'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  level: { type: String, required: true },
})

const meta = computed(() => QUALITY_META[props.level] || { label: '特殊', cls: 'special' })
</script>

<template>
  <span class="quality-pill" :class="'q-' + meta.cls">
    <AppIcon v-if="meta.cls === 'prismatic'" name="sparkles" :size="11" :stroke="2.3" />
    <i v-else class="q-dot" aria-hidden="true"></i>
    <span>{{ meta.label }}</span>
  </span>
</template>

<style scoped>
.quality-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  border: 1px solid transparent;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.q-prismatic {
  background: var(--q-prism-bg);
  color: var(--q-prism-text);
  box-shadow: var(--q-prism-shadow);
  padding: 0 9px 0 8px;
}

.q-gold {
  background: var(--q-gold-bg);
  border-color: var(--q-gold-border);
  color: var(--q-gold-text);
  padding-left: 8px;
}

.q-silver {
  background: var(--q-silver-bg);
  border-color: var(--q-silver-border);
  color: var(--q-silver-text);
  padding-left: 8px;
}

.q-special {
  background: var(--q-special-bg);
  border-color: var(--q-special-border);
  border-style: dashed;
  color: var(--q-special-text);
  padding-left: 8px;
}

.q-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
}
.q-gold .q-dot {
  background: var(--q-gold-dot);
}
.q-silver .q-dot {
  background: var(--q-silver-dot);
}
.q-special .q-dot {
  background: var(--q-special-dot);
}
</style>
