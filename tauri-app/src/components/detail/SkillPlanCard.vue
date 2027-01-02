<script setup>
import { fmtPct, winClass } from '../../utils/format'

defineProps({
  plans: { type: Array, default: () => [] },
  limit: { type: Number, default: 2 },
})
</script>

<template>
  <section class="panel-card skill-card">
    <header class="sk-head">
      <h3>技能加点</h3>
    </header>
    <div v-if="plans.length" class="sk-list">
      <div v-for="(plan, i) in plans.slice(0, limit)" :key="i" class="sk-plan">
        <div class="sk-summary">
          <strong>主升 {{ (plan.priority || []).join(' → ') }}</strong>
          <span>
            <b :class="winClass(plan.wr)">胜率 {{ fmtPct(plan.wr) }}</b>
            <i aria-hidden="true">·</i>
            登场率 {{ fmtPct(plan.pick) }}
          </span>
        </div>
        <div class="sk-seq" :aria-label="'加点顺序 ' + (plan.sequence || []).join(' ')">
          <span
            v-for="(step, idx) in plan.sequence"
            :key="idx"
            class="sk-step"
            :class="'k-' + String(step || '').toLowerCase()"
          >
            <small>{{ idx + 1 }}</small>
            <b>{{ step }}</b>
          </span>
        </div>
      </div>
    </div>
    <p v-else class="sk-empty">暂无加点数据</p>
  </section>
</template>

<style scoped>
.skill-card {
  display: flex;
  flex-direction: column;
  padding: 14px 16px 12px;
  min-width: 0;
}

.sk-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 0 2px 8px;
  border-bottom: 1px solid var(--divider);
}

.sk-head h3 {
  margin: 0;
  font-size: 14px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.sk-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding-top: 9px;
  flex: 1;
}

.sk-plan + .sk-plan {
  padding-top: 9px;
  border-top: 1px dashed var(--divider);
}

.sk-summary {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
}

.sk-summary strong {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.sk-summary span {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.sk-summary span b {
  font-weight: 600;
  color: var(--text-2);
}

.sk-summary span b.is-high {
  color: var(--win-text);
}
.sk-summary span b.is-low {
  color: var(--loss-text);
}

.sk-summary span i {
  font-style: normal;
  margin: 0 3px;
  opacity: 0.55;
}

.sk-seq {
  display: grid;
  grid-template-columns: repeat(15, minmax(0, 1fr));
  gap: 3px;
}

.sk-step {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 0;
}

.sk-step small {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

/* DESIGN.md §8.1：Q / W / E / R 四色区分，格子几何统一 */
.sk-step b {
  display: grid;
  place-items: center;
  width: 100%;
  height: 22px;
  border-radius: var(--radius-xs);
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
}

.sk-step.k-q b {
  background: var(--skill-q-bg);
  border-color: var(--skill-q-border);
  color: var(--skill-q-text);
}

.sk-step.k-w b {
  background: var(--skill-w-bg);
  border-color: var(--skill-w-border);
  color: var(--skill-w-text);
}

.sk-step.k-e b {
  background: var(--skill-e-bg);
  border-color: var(--skill-e-border);
  color: var(--skill-e-text);
}

.sk-step.k-r b {
  background: var(--primary);
  border-color: transparent;
  color: var(--on-primary);
  box-shadow: 0 1px 4px rgba(238, 112, 147, 0.35);
}

.sk-empty {
  margin: 0;
  padding: 22px 0;
  text-align: center;
  font-size: 12px;
  color: var(--text-3);
}
</style>
