<script setup>
import { fmtPct, winClass } from '../../utils/format'
import { iconUrl } from '../../utils/build'

defineProps({
  title: { type: String, required: true },
  meta: { type: String, default: '按登场率排序' },
  rows: { type: Array, default: () => [] },
  kind: { type: String, default: 'item' }, // item | spell
})
</script>

<template>
  <section class="panel-card build-section">
    <header class="bs-head">
      <h3>{{ title }}</h3>
      <span class="bs-meta">{{ rows.length ? meta : '' }}</span>
    </header>
    <div v-if="rows.length" class="bs-list">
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
          <strong :title="row.entities.map((e) => e.name).join(' · ')">{{ row.entities.map((e) => e.name).join(' · ') }}</strong>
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
  padding: 13px 14px 10px;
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
  font-size: 13.5px;
  line-height: 18px;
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
}

.bs-row {
  display: flex;
  align-items: center;
  gap: 9px;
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

.bs-icons {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: none;
}

.bs-icon {
  width: 26px;
  height: 26px;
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
  color: var(--primary-text);
}

.bs-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1;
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
