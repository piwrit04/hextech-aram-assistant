<script setup>
import { computed } from 'vue'
import { fmtPct, winClass } from '../../utils/format'
import { iconUrl } from '../../utils/build'

const props = defineProps({
  title: { type: String, required: true },
  meta: { type: String, default: '' },
  rows: { type: Array, default: () => [] },
  kind: { type: String, default: 'item' }, // item | spell
})

// 图标区宽度按「这张卡里最多的一行有几件装备」来定（每件 28px + 间距 4px，按 32px/件计）：
// 整张卡都只有一件装备时，文字紧跟在这一件后面；像出门装备最多有 4 件的，就按 4 件的宽度对齐文字，
// 保证同一张卡里每一行文字都从同一个 x 开始，不浪费空白也不参差不齐。
const iconRail = computed(() => {
  const max = props.rows.reduce((m, r) => Math.max(m, (r.entities || []).length), 0)
  return `${Math.max(1, max) * 32}px`
})
</script>

<template>
  <section class="panel-card build-section" :class="{ 'is-spell': kind === 'spell' }">
    <header class="bs-head">
      <h3>{{ title }}</h3>
      <span v-if="meta" class="bs-meta">{{ meta }}</span>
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
          <strong>{{ row.entities.map((e) => e.name).join(' · ') }}</strong>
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
  padding: 16px 16px 10px;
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
  font-size: 15px;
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

/* 两栏网格：图标区宽度 = 本卡最多一行图标数 × 32px（见 iconRail），各行文字固定同一 x 起始 */
.bs-row {
  display: grid;
  grid-template-columns: var(--icon-rail, 96px) minmax(0, 1fr);
  align-items: center;
  column-gap: 10px;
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

/* 召唤师技能：卡片纵向 flex，三行 flex:1 均分剩余高度，行内容垂直居中，分隔线等距 */
.build-section.is-spell {
  height: 100%;
  min-height: 184px;
}

.build-section.is-spell .bs-list {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
}

.build-section.is-spell .bs-row {
  flex: 1 1 0;
  min-height: 44px;
  align-items: center;
}

.bs-icons {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
  min-width: 0;
}

.bs-icon {
  width: 28px;
  height: 28px;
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
