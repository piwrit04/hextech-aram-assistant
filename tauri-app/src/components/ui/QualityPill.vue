<script setup>
import { computed } from 'vue'
import { QUALITY_META } from '../../constants/ranking'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  level: { type: String, required: true },
})

const ICONS = { prismatic: 'sparkles', gold: 'gem', silver: 'shield', special: 'layers' }

const meta = computed(() => QUALITY_META[props.level] || { label: '特殊', cls: 'special' })
const iconName = computed(() => ICONS[meta.value.cls] || 'sparkles')
</script>

<template>
  <!-- DESIGN.md §1.5：四档同构 纯色 + 白字 + 白图标 + 阴影，固定 60×24 -->
  <span class="quality-pill" :class="'q-' + meta.cls">
    <AppIcon :name="iconName" :size="11" :stroke="2.3" />
    <span>{{ meta.label }}</span>
  </span>
</template>

<style scoped>
.quality-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 60px;
  height: 24px;
  padding: 0;
  border-radius: var(--radius-pill);
  border: none;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.02em;
  white-space: nowrap;
  color: #ffffff;
}

.quality-pill .app-icon {
  flex: none;
  color: #ffffff;
}

.q-prismatic {
  background: var(--q-prism-bg);
  box-shadow: var(--q-prism-shadow);
}

.q-gold {
  background: var(--q-gold-bg);
  box-shadow: var(--q-gold-shadow);
}

.q-silver {
  background: var(--q-silver-bg);
  box-shadow: var(--q-silver-shadow);
}

.q-special {
  background: var(--q-special-bg);
  box-shadow: var(--q-special-shadow);
}
</style>
