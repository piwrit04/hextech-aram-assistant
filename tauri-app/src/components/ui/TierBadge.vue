<script setup>
import { computed } from 'vue'

const props = defineProps({
  tier: { type: String, default: 'T4' },
  // 提示文案前缀：英雄用「强度」，海克斯用「海克斯梯度」，拿取时机用「推荐层级」
  kind: { type: String, default: '强度' },
})

// 参考 101.qq.com：按排名百分位分 T0–T4（T0 前 4% / T1 前 15% / T2 前 30% / T3 前 40% / 其余 T4）
const TIER_RULE = {
  T0: '排名前 4%',
  T1: '排名 4%–15%',
  T2: '排名 15%–30%',
  T3: '排名 30%–40%',
  T4: '排名 40% 之后',
}

const key = computed(() => {
  const k = String(props.tier || 'T4').toUpperCase()
  return TIER_RULE[k] ? k : 'T4'
})
const cls = computed(() => 't-' + key.value.toLowerCase())
const tip = computed(() => `${props.kind} ${key.value}：${TIER_RULE[key.value]}`)
</script>

<template>
  <span class="tier-badge" :class="cls" v-tip="tip" :aria-label="tip">{{ key }}</span>
</template>

<style scoped>
/* 101.qq.com 同款盾形 T 级徽章：T0 红 / T1 蓝 / T2 青 / T3 金 / T4 灰，米白字 */
.tier-badge {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 30px;
  padding-bottom: 4px;
  background: var(--tier-bg, var(--tier-t4-bg));
  color: var(--tier-text);
  font-size: 11.5px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.01em;
  text-shadow: 0 1px 0 rgba(0, 0, 0, 0.14);
  clip-path: polygon(0 0, 100% 0, 100% 75%, 50% 100%, 0 75%);
  user-select: none;
  white-space: nowrap;
}

.t-t0 {
  --tier-bg: var(--tier-t0-bg);
}
.t-t1 {
  --tier-bg: var(--tier-t1-bg);
}
.t-t2 {
  --tier-bg: var(--tier-t2-bg);
}
.t-t3 {
  --tier-bg: var(--tier-t3-bg);
}
.t-t4 {
  --tier-bg: var(--tier-t4-bg);
}
</style>
