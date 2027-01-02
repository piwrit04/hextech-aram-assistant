<script setup>
import { computed } from 'vue'

const props = defineProps({
  tier: { type: String, default: 'T2' },
})

const TIER_RULE = {
  OP: '胜率 ≥ 55.00%',
  T0: '胜率 53.00%–55.00%',
  T1: '胜率 50.00%–53.00%',
  T2: '胜率 < 50.00%',
}

const key = computed(() => String(props.tier || 'T2').toUpperCase())
const cls = computed(() => 't-' + key.value.toLowerCase())
const tip = computed(() => `强度 ${key.value}：${TIER_RULE[key.value] || ''}`)
</script>

<template>
  <span class="tier-badge" :class="cls" v-tip="tip" :aria-label="tip">{{ key }}</span>
</template>

<style scoped>
/* DESIGN.md §1.4：OP / T0 / T1 / T2，固定 44×24 胶囊 */
.tier-badge {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 24px;
  border-radius: var(--radius-pill);
  border: 1px solid transparent;
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.t-op {
  background: var(--tier-op-bg);
  border-color: var(--tier-op-border);
  color: var(--tier-op-text);
  box-shadow: var(--tier-op-shadow);
}

.t-t0 {
  background: var(--tier-t0-bg);
  border-color: var(--tier-t0-border);
  color: var(--tier-t0-text);
}

.t-t1 {
  background: var(--tier-t1-bg);
  border-color: var(--tier-t1-border);
  color: var(--tier-t1-text);
}

.t-t2 {
  background: var(--tier-t2-bg);
  border-color: var(--tier-t2-border);
  color: var(--tier-t2-text);
}
</style>
