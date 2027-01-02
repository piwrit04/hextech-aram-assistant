<script>
// 模块级递增：每个徽章实例一份独立渐变 id，避免同页多个徽章互相覆盖
let uid = 0
</script>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  tier: { type: String, default: 'T4' },
  // 提示文案前缀：英雄用「强度」，海克斯用「海克斯梯度」，拿取时机用「推荐层级」
  kind: { type: String, default: '强度' },
})

// 梯度口径：按排名百分位分 T0–T4（T0 前 4% / T1 前 15% / T2 前 30% / T3 前 40% / 其余 T4）
const TIER_RULE = {
  T0: '排名前 4%',
  T1: '排名 4%–15%',
  T2: '排名 15%–30%',
  T3: '排名 30%–40%',
  T4: '排名 40% 之后',
}

// 自有「海克斯晶石」徽章：每个实例一份独立渐变 id
const gid = `tier-gem-${++uid}`

const key = computed(() => {
  const k = String(props.tier || 'T4').toUpperCase()
  return TIER_RULE[k] ? k : 'T4'
})
const cls = computed(() => 't-' + key.value.toLowerCase())
const tip = computed(() => `${props.kind} ${key.value}：${TIER_RULE[key.value]}`)
</script>

<template>
  <span class="tier-badge" :class="cls" v-tip="tip" :aria-label="tip">
    <!-- 六边形晶石：上下切面 + 竖向渐变，形状与配色均为自绘，不沿用任何官方素材 -->
    <svg class="tier-gem" viewBox="0 0 28 30" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" class="tier-stop-hi" />
          <stop offset="1" class="tier-stop-lo" />
        </linearGradient>
      </defs>
      <path class="tier-body" :fill="`url(#${gid})`" d="M14 1.8 24.8 8.1v13.8L14 28.2 3.2 21.9V8.1Z" />
      <path class="tier-facet-top" d="M14 1.8 24.8 8.1 14 14.6 3.2 8.1Z" />
      <path class="tier-facet-bot" d="M3.2 21.9 14 14.6l10.8 7.3L14 28.2Z" />
    </svg>
    <span class="tier-text">{{ key }}</span>
  </span>
</template>

<style scoped>
.tier-badge {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 32px;
  line-height: 1;
  user-select: none;
  white-space: nowrap;
  vertical-align: middle;
}

.tier-gem {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.tier-body {
  stroke: var(--tier-edge);
  stroke-width: 1;
  stroke-linejoin: round;
}

.tier-stop-hi {
  stop-color: var(--tier-hi);
}

.tier-stop-lo {
  stop-color: var(--tier-lo);
}

.tier-facet-top {
  fill: var(--tier-facet-light);
}

.tier-facet-bot {
  fill: var(--tier-facet-dark);
}

.tier-text {
  position: relative;
  z-index: 1;
  font-size: 10px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.03em;
  /* Geist 支持斜线零时启用，T0 不再看成 TO */
  font-feature-settings: 'zero' 1;
  color: var(--tier-text);
  text-shadow: 0 1px 1px var(--tier-text-shadow);
  transform: translateY(0.5px);
}

.t-t0 {
  --tier-hi: var(--tier-t0-hi);
  --tier-lo: var(--tier-t0-lo);
}
.t-t1 {
  --tier-hi: var(--tier-t1-hi);
  --tier-lo: var(--tier-t1-lo);
}
.t-t2 {
  --tier-hi: var(--tier-t2-hi);
  --tier-lo: var(--tier-t2-lo);
}
.t-t3 {
  --tier-hi: var(--tier-t3-hi);
  --tier-lo: var(--tier-t3-lo);
}
.t-t4 {
  --tier-hi: var(--tier-t4-hi);
  --tier-lo: var(--tier-t4-lo);
}
</style>
