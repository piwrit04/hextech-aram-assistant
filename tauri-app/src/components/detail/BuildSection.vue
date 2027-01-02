<script setup>
import { computed } from 'vue'
import { fmtPct, winClass } from '../../utils/format'
import { iconUrl } from '../../utils/build'

const props = defineProps({
  title: { type: String, required: true },
  meta: { type: String, default: '按登场率排序' },
  rows: { type: Array, default: () => [] },
  kind: { type: String, default: 'item' }, // item | spell
})

// DESIGN.md §4.3：同卡内图标栏按最长一行定宽，文字从同一 x 起排
const iconRail = computed(() => {
  let max = 1
  for (const row of props.rows || []) {
    const n = (row.entities || []).length
    if (n > max) max = n
  }
  max = Math.min(max, 4)
  return `${max * 26 + (max - 1) * 3}px`
})
</script>

<template>
  <section class="panel-card build-section" :class="{ 'is-spell': kind === 'spell' }">
    <header class="bs-head">
      <h3>{{ title }}</h3>
      <span class="bs-meta">{{ rows.length ? meta : '' }}</span>
    </header>
    <div v-if="rows.length" class="bs-list" :style="{ '--icon-rail': iconRail }">
      <div v-for="(row, i) in rows" :key="i" class="bs-row">
        <span class="bs-icons">
          <template v-for="(en, j) in row.entities" :key="j">
            <img
              v-if="iconUrl(en, kind)"
              class="bs-icon"
              :src="iconUrl(en, kind)"
              alt=""
              loading="lazy"
              decoding="async"
              draggable="false"
            />
            <span v-else class="bs-icon bs-fallback" aria-hidden="true">{{ (en.name || '?').slice(0, 1) }}</span>
          </template>
        </span>
        <span class="bs-copy">
          <strong v-tip="row.entities.map((e) => e.name).join(' · ')">{{ row.entities.map((e) => e.name).join(' · ') }}</strong>
          <small>
            <span :class="winClass(row.wr)">胜率 {{ fmtPct(row.wr) }}</span>
            <i aria-hidden="true">·</i>
            <span>登场率 {{ fmtPct(row.pick) }}</span>
          </small>
        </span>
      </div>
    </div>
    <p v-else class="bs-empty">暂无数据</p>
  </section>
</template>

<style scoped>
.build-section {
  display: flex;
  flex-direction: column;
  padding: 14px 16px 10px;
  min-width: 0;
}

.bs-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 0 2px 8px;
  border-bottom: 1px solid var(--divider);
}

.bs-head h3 {
  margin: 0;
  font-size: 14px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
}

.bs-meta {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.bs-list {
  display: flex;
  flex-direction: column;
  flex: 1;
}

/* DESIGN.md §4.3：两栏网格，图标栏定宽，各行文字固定起始点 */
.bs-row {
  display: grid;
  grid-template-columns: var(--icon-rail, 26px) minmax(0, 1fr);
  align-items: center;
  column-gap: 9px;
  min-height: 42px;
  padding: 5px 2px;
  border-bottom: 1px solid var(--divider);
  border-radius: var(--radius-xs);
  transition: background var(--dur-fast) ease-out;
}

.bs-row:last-child {
  border-bottom-color: transparent;
}

.bs-row:hover {
  background: var(--primary-wash);
}

/* DESIGN.md §8.2：召唤师技能三行均分卡片剩余高度 */
.build-section.is-spell .bs-row {
  flex: 1;
  min-height: 44px;
}

.bs-icons {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: 3px;
  min-width: 0;
}

.bs-icon {
  width: 26px;
  height: 26px;
  flex: none;
  border-radius: var(--radius-xs);
  object-fit: cover;
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
}

.bs-fallback {
  display: inline-grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-1);
}

.bs-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.bs-copy strong {
  font-size: 12.5px;
  line-height: 17px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bs-copy small {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
}

.bs-copy small i {
  font-style: normal;
  opacity: 0.6;
}

.bs-copy small .is-high {
  color: var(--win-text);
  font-weight: 600;
}

.bs-copy small .is-low {
  color: var(--loss-text);
  font-weight: 600;
}

.bs-empty {
  margin: 0;
  padding: 22px 0;
  text-align: center;
  font-size: 12px;
  color: var(--text-3);
}
</style>
