<script setup>
import { computed, ref, watch } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import QualityPill from '../ui/QualityPill.vue'
import TierBadge from '../ui/TierBadge.vue'
import PressButton from '../ui/PressButton.vue'
import { WIN_HIGH, WIN_LOW } from '../../constants/ranking'
import { iconSrc } from '../../services/icons'

const props = defineProps({
  tab: { type: String, required: true },
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  selectedKey: { type: String, default: null },
  sortKey: { type: String, default: '' },
  sortDir: { type: String, default: 'desc' },
})
const emit = defineEmits(['select', 'sort', 'clear', 'retry'])

const scrollEl = ref(null)
const isHeroes = computed(() => props.tab === 'heroes')
const gridClass = computed(() => (isHeroes.value ? 'grid-heroes' : 'grid-augments'))

// 列表内容或顺序变化时重挂载行容器，让逐条入场动画重新播放
const renderKey = computed(() => `${props.tab}|${props.sortKey}|${props.sortDir}|${props.rows.map((r) => r.id).join(',')}`)

function fmt2(n) {
  return Number(n || 0).toFixed(2)
}
function fmtInt(n) {
  return Math.round(Number(n || 0)).toLocaleString('en-US')
}
function fmtDelta(n) {
  const v = Number(n || 0)
  return (v > 0 ? '+' : v < 0 ? '-' : '') + Math.abs(v).toFixed(2) + '%'
}
function winClass(wr) {
  if (wr >= WIN_HIGH) return 'is-high'
  if (wr < WIN_LOW) return 'is-low'
  return ''
}
function deltaClass(n) {
  return n > 0 ? 'is-pos' : n < 0 ? 'is-neg' : 'is-zero'
}
function sortIcon(key) {
  if (props.sortKey !== key) return 'sort'
  return props.sortDir === 'asc' ? 'arrowUp' : 'arrowDown'
}
function sortState(key) {
  return props.sortKey === key ? 'is-active' : ''
}

// 供排行页在离开 / 返回时保存与恢复滚动位置
defineExpose({
  getScrollTop: () => scrollEl.value?.scrollTop || 0,
  setScrollTop: (value) => {
    if (scrollEl.value) scrollEl.value.scrollTop = Math.max(0, Number(value) || 0)
  },
})

// 切换标签 / 筛选 / 排序后回到表格顶部
watch(
  () => [props.tab, props.rows, props.sortKey, props.sortDir],
  () => {
    if (scrollEl.value) scrollEl.value.scrollTop = 0
  },
)
</script>

<template>
  <section class="table-card" :aria-busy="loading">
    <div ref="scrollEl" class="table-scroll scroll-area">
      <!-- 表头（吸顶）：与数据行共用同一组网格轨道；排序箭头绝对定位，不占文字位置 -->
      <div class="table-head" :class="gridClass">
        <template v-if="isHeroes">
          <span class="th th-center">排名</span>
          <span class="th">英雄</span>
          <span class="th th-center">强度</span>
          <button type="button" class="th th-sort" :class="sortState('wr')" @click="emit('sort', 'wr')">
            <span class="th-label">胜率</span>
            <AppIcon :name="sortIcon('wr')" :size="12" :stroke="2.2" />
          </button>
          <button type="button" class="th th-sort" :class="sortState('pick')" @click="emit('sort', 'pick')">
            <span class="th-label">登场率</span>
            <AppIcon :name="sortIcon('pick')" :size="12" :stroke="2.2" />
          </button>
          <button type="button" class="th th-sort" :class="sortState('games')" @click="emit('sort', 'games')">
            <span class="th-label">场次</span>
            <AppIcon :name="sortIcon('games')" :size="12" :stroke="2.2" />
          </button>
          <span class="th">推荐海克斯</span>
          <span class="th" aria-hidden="true"></span>
        </template>
        <template v-else>
          <span class="th th-center">排名</span>
          <span class="th">海克斯</span>
          <span class="th th-center">品质</span>
          <button type="button" class="th th-sort" :class="sortState('wr')" @click="emit('sort', 'wr')">
            <span class="th-label">胜率</span>
            <AppIcon :name="sortIcon('wr')" :size="12" :stroke="2.2" />
          </button>
          <button type="button" class="th th-sort" :class="sortState('delta')" @click="emit('sort', 'delta')">
            <span class="th-label">胜率变化</span>
            <AppIcon :name="sortIcon('delta')" :size="12" :stroke="2.2" />
          </button>
          <button type="button" class="th th-sort" :class="sortState('pick')" @click="emit('sort', 'pick')">
            <span class="th-label">登场率</span>
            <AppIcon :name="sortIcon('pick')" :size="12" :stroke="2.2" />
          </button>
          <button type="button" class="th th-sort" :class="sortState('games')" @click="emit('sort', 'games')">
            <span class="th-label">场次</span>
            <AppIcon :name="sortIcon('games')" :size="12" :stroke="2.2" />
          </button>
          <span class="th" aria-hidden="true"></span>
        </template>
      </div>

      <!-- 骨架屏：数据异步加载中 -->
      <div v-if="loading" class="skeleton-list" aria-hidden="true">
        <div v-for="n in 12" :key="n" class="skeleton-row" :class="gridClass">
          <span class="sk sk-rank"></span>
          <span class="sk-cell">
            <span class="sk sk-avatar"></span>
            <span class="sk-lines">
              <span class="sk sk-line w60"></span>
              <span class="sk sk-line w40"></span>
            </span>
          </span>
          <span class="sk" :class="isHeroes ? 'sk-tier' : 'sk-pill'"></span>
          <span class="sk sk-num"></span>
          <template v-if="isHeroes">
            <span class="sk sk-num sm"></span>
            <span class="sk sk-num"></span>
            <span class="sk-cell">
              <span class="sk sk-aug"></span>
              <span class="sk sk-line w56"></span>
            </span>
          </template>
          <template v-else>
            <span class="sk sk-num sm"></span>
            <span class="sk sk-num sm"></span>
            <span class="sk sk-num"></span>
          </template>
          <span></span>
        </div>
      </div>

      <!-- 加载失败 -->
      <div v-else-if="error" class="state-box">
        <span class="state-icon"><AppIcon name="info" :size="22" /></span>
        <strong>数据加载失败</strong>
        <p>{{ error }}</p>
        <PressButton variant="solid" class="state-btn" @click="emit('retry')">重新加载</PressButton>
      </div>

      <!-- 空结果 -->
      <div v-else-if="!rows.length" class="state-box">
        <span class="state-icon"><AppIcon name="search" :size="22" /></span>
        <strong>没有找到匹配的{{ isHeroes ? '英雄' : '海克斯' }}</strong>
        <p>换个关键词或筛选条件试试。</p>
        <PressButton variant="solid" class="state-btn" @click="emit('clear')">清除筛选</PressButton>
      </div>

      <!-- 数据行：逐条淡入上浮 + 悬停轻微倾斜高光 -->
      <div v-else :key="renderKey" class="rows" role="list">
        <button
          v-for="(row, index) in rows"
          :key="row.id"
          v-tilt="{ max: 1.2 }"
          type="button"
          role="listitem"
          class="rank-row"
          :class="[gridClass, { 'is-selected': selectedKey === tab + '-' + row.id, 'is-podium': index < 3, 'enter-up': index < 24 }]"
          :style="{ '--i': Math.min(index, 10) }"
          @click="emit('select', row)"
        >
          <template v-if="isHeroes">
            <span class="cell cell-rank">
              <span class="rank-num tnum">{{ index + 1 }}</span>
            </span>
            <span class="cell cell-main">
              <img
                class="avatar"
                :src="iconSrc('champ', row.id)"
                alt=""
                loading="lazy"
                decoding="async"
                draggable="false"
              />
              <span class="name-lines">
                <span class="name-row">
                  <span class="name">{{ row.raw.name }}</span>
                  <span class="hero-title">{{ row.raw.title }}</span>
                </span>
                <span class="sub roles-text">{{ row.raw.roles.join(' · ') }}</span>
              </span>
            </span>
            <span class="cell cell-center"><TierBadge :tier="row.raw.tier" /></span>
            <span class="cell cell-center">
              <span class="wr tnum" :class="winClass(row.raw.wr)">{{ fmt2(row.raw.wr) }}<small>%</small></span>
            </span>
            <span class="cell cell-center">
              <span class="num tnum">{{ fmt2(row.raw.pick) }}<small>%</small></span>
            </span>
            <span class="cell cell-center">
              <span class="games-num tnum">{{ fmtInt(row.raw.games) }}</span>
            </span>
            <span class="cell cell-best">
              <span v-if="row.aug" class="best-aug">
                <img
                  class="aug-icon sm"
                  :src="iconSrc('aug', row.aug.id)"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable="false"
                />
                <span class="best-name">{{ row.aug.name }}</span>
              </span>
              <span v-else class="muted">暂无</span>
            </span>
            <span class="cell cell-arrow"><AppIcon name="chevronRight" :size="15" :stroke="2" /></span>
          </template>

          <template v-else>
            <span class="cell cell-rank">
              <span class="rank-num tnum">{{ index + 1 }}</span>
            </span>
            <span class="cell cell-main">
              <img
                class="aug-icon md"
                :src="iconSrc('aug', row.id)"
                alt=""
                loading="lazy"
                decoding="async"
                draggable="false"
              />
              <span class="name-lines">
                <span class="name">{{ row.raw.name }}</span>
                <span class="sub desc">{{ row.raw.desc }}</span>
              </span>
            </span>
            <span class="cell cell-center"><QualityPill :level="row.raw.level" /></span>
            <span class="cell cell-center">
              <span class="wr tnum" :class="winClass(row.raw.wr)">{{ fmt2(row.raw.wr) }}<small>%</small></span>
            </span>
            <span class="cell cell-center">
              <span class="delta tnum" :class="deltaClass(row.raw.delta)">
                <AppIcon
                  :name="row.raw.delta > 0 ? 'arrowUp' : row.raw.delta < 0 ? 'arrowDown' : 'minus'"
                  :size="12"
                  :stroke="2.4"
                />
                {{ fmtDelta(row.raw.delta) }}
              </span>
            </span>
            <span class="cell cell-center">
              <span class="num tnum">{{ fmt2(row.raw.pick) }}<small>%</small></span>
            </span>
            <span class="cell cell-center">
              <span class="games-num tnum">{{ fmtInt(row.raw.games) }}</span>
            </span>
            <span class="cell cell-arrow"><AppIcon name="chevronRight" :size="15" :stroke="2" /></span>
          </template>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.table-card {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  border: 1px solid var(--border-lavender);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

.table-scroll {
  flex: 1;
  min-height: 0;
  padding: 0 12px;
}

/* ---- 网格列宽（表头与行共用同一组轨道，列间距 12） ---- */
.grid-heroes {
  display: grid;
  grid-template-columns: 48px minmax(0, 1.2fr) 64px 84px 84px 96px minmax(0, 1fr) 24px;
  align-items: center;
  column-gap: 12px;
}

.grid-augments {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr) 64px 84px 96px 84px 96px 24px;
  align-items: center;
  column-gap: 12px;
}

/* ---- 表头 ---- */
.table-head {
  position: sticky;
  top: 0;
  z-index: 4;
  height: var(--head-h);
  margin: 0 -12px;
  padding: 0 12px;
  background: var(--bg-surface);
  border-bottom: 1px solid var(--border-pink-strong);
}

.th {
  position: relative;
  display: flex;
  align-items: center;
  height: 100%;
  min-width: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.th-center {
  justify-content: center;
}

.th-sort {
  justify-content: center;
  padding: 0;
  border-radius: var(--radius-xs);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--text-3);
  cursor: pointer;
  transition: color var(--dur-fast) ease-out;
}

/* 排序箭头绝对定位：不占表头文字位置，常显 / hover 显隐都不会挤动文字 */
.th-sort .app-icon {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  opacity: 0;
  pointer-events: none;
  transition:
    opacity var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

.th-sort:hover {
  color: var(--text-1);
}
.th-sort:hover .app-icon {
  opacity: 0.75;
  color: var(--text-2);
}

.th-sort.is-active {
  color: var(--primary-text);
}
.th-sort.is-active .app-icon {
  opacity: 1;
  color: var(--primary);
}

.th-sort:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

/* ---- 数据行 ---- */
.rows {
  display: flex;
  flex-direction: column;
}

.rank-row {
  position: relative;
  width: calc(100% + 24px);
  height: var(--row-h);
  margin: 0 -12px;
  padding: 0 12px;
  text-align: left;
  border-bottom: 1px solid var(--table-divider);
  border-radius: 0;
  background: transparent;
  transform: perspective(1100px) rotateX(var(--tilt-rx, 0deg)) rotateY(var(--tilt-ry, 0deg));
  transition:
    background var(--dur-fast) ease-out,
    transform 180ms var(--ease-out);
  will-change: transform;
}

.rank-row.is-tilting {
  transition:
    background var(--dur-fast) ease-out,
    transform 70ms linear;
}

.rank-row:last-child {
  border-bottom-color: transparent;
}

/* 悬停 / 选中：浅粉染色 + 左侧粉条，不做大面积高亮 */
.rank-row::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  z-index: 2;
  width: 3px;
  border-radius: 0 var(--radius-xs) var(--radius-xs) 0;
  background: var(--primary);
  opacity: 0;
  transform: scaleY(0.55);
  transition:
    opacity var(--dur-fast) ease-out,
    transform var(--dur-fast) var(--ease-out);
}

/* 指针跟随高光（位置由 v-tilt 写入 --mx / --my） */
.rank-row::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(260px circle at var(--mx, 50%) var(--my, 50%), var(--row-glare), transparent 72%);
  transition: opacity var(--dur-base) ease-out;
}

.rank-row:hover {
  background: var(--row-hover);
}

.rank-row:hover::after,
.rank-row.is-tilting::after {
  opacity: 1;
}

.rank-row:hover::before,
.rank-row.is-selected::before {
  opacity: 1;
  transform: scaleY(1);
}

.rank-row.is-selected {
  background: var(--row-selected);
}

.rank-row:focus-visible {
  outline: none;
  background: var(--row-hover);
  box-shadow: inset 0 0 0 2px var(--accent);
}
.rank-row:focus-visible::before {
  opacity: 1;
  transform: scaleY(1);
}

.cell {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  min-width: 0;
}

.cell-rank {
  justify-content: center;
}

.cell-center {
  justify-content: center;
}

.rank-num {
  display: inline-grid;
  place-items: center;
  min-width: 24px;
  height: 22px;
  padding: 0 5px;
  border-radius: var(--radius-xs);
  font-size: 13px;
  font-weight: 600;
  color: var(--text-3);
  transition:
    background var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

/* 前三名：金黄加粗；其余保持灰色 */
.is-podium .rank-num {
  background: transparent;
  color: var(--rank-gold);
  font-weight: 800;
}

.cell-main {
  gap: 9px;
}

.avatar {
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: var(--radius-control);
  object-fit: cover;
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  box-shadow: var(--shadow-control);
  transition: box-shadow var(--dur-fast) ease-out;
}

.rank-row:hover .avatar,
.rank-row.is-selected .avatar {
  box-shadow: 0 0 0 2px var(--border-pink-strong);
}

.name-lines {
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
  flex: 1;
}

.name-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.name {
  font-size: 13.5px;
  line-height: 18px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color var(--dur-fast) ease-out;
}

.name-row .name {
  flex: none;
  max-width: 68%;
}

.hero-title {
  min-width: 0;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rank-row.is-selected .name {
  color: var(--primary-text);
}

.sub {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sub.desc {
  color: var(--text-3);
  opacity: 0.92;
}

.roles-text {
  letter-spacing: 0.01em;
}

.wr {
  font-size: 14.5px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.01em;
  color: var(--text-1);
  white-space: nowrap;
}

.wr small {
  margin-left: 1px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
}

.wr.is-high {
  color: var(--win-text);
}
.wr.is-high small {
  color: inherit;
  opacity: 0.72;
}

.wr.is-low {
  color: var(--loss-text);
}
.wr.is-low small {
  color: inherit;
  opacity: 0.72;
}

.num {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
  white-space: nowrap;
}

.num small {
  margin-left: 1px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-3);
}

.games-num {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
  white-space: nowrap;
}

.delta {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
}

.delta.is-pos {
  color: var(--win-text);
}
.delta.is-neg {
  color: var(--loss-text);
}
.delta.is-zero {
  color: var(--text-3);
}

.cell-best {
  min-width: 0;
}

.best-aug {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
}

.best-name {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 海克斯图标：浅色线稿，统一加深紫底衬 + 亮边，深浅色下都清晰 */
.aug-icon {
  flex: none;
  object-fit: contain;
  background: var(--aug-tile-bg);
  border: 1px solid var(--aug-tile-border);
  box-shadow: var(--aug-tile-shadow);
}

.aug-icon.sm {
  width: 28px;
  height: 28px;
  padding: 2px;
  border-radius: var(--radius-control);
}

.aug-icon.md {
  width: 30px;
  height: 30px;
  padding: 3px;
  border-radius: var(--radius-control);
}

.muted {
  color: var(--text-3);
  font-size: 12px;
}

.cell-arrow {
  justify-content: center;
  color: var(--text-3);
  opacity: 0.65;
  transition:
    color var(--dur-fast) ease-out,
    transform var(--dur-fast) var(--ease-out),
    opacity var(--dur-fast) ease-out;
}

.rank-row:hover .cell-arrow,
.rank-row.is-selected .cell-arrow {
  color: var(--primary);
  opacity: 1;
  transform: translateX(2px);
}

/* ---- 空状态 / 错误 ---- */
.state-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 68px 16px 72px;
  text-align: center;
}

.state-icon {
  width: 52px;
  height: 52px;
  display: grid;
  place-items: center;
  margin-bottom: 8px;
  border-radius: var(--radius-window);
  background: var(--accent-soft);
  border: 1px solid var(--border-pink);
  color: var(--primary-text);
}

.state-box strong {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-1);
}

.state-box p {
  margin: 0;
  font-size: 13px;
  color: var(--text-3);
}

/* 空状态 / 错误态主行动：并入唯一 3D 按压家族 PressButton（solid） */
.state-btn {
  margin-top: 14px;
  height: 34px !important;
  font-size: 13px;
  font-weight: 600;
}

.state-btn :deep(.press-face) {
  padding: 0 16px;
}

/* ---- 骨架屏 ---- */
.skeleton-row {
  height: var(--row-h);
  border-bottom: 1px solid var(--table-divider);
}

.sk {
  display: inline-block;
  height: 10px;
  border-radius: var(--radius-xs);
  background: linear-gradient(90deg, var(--bg-subtle) 25%, var(--bg-hover) 37%, var(--bg-subtle) 63%);
  background-size: 400% 100%;
  animation: shimmer 1.4s ease infinite;
}

.sk-rank {
  width: 16px;
  height: 13px;
  justify-self: center;
}

.sk-cell {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.sk-avatar {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-control);
  flex: none;
}

.sk-aug {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-control);
  flex: none;
}

.sk-lines {
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex: 1;
  min-width: 0;
}

.sk-line {
  height: 9px;
}
.w60 {
  width: 60%;
}
.w40 {
  width: 40%;
}
.w56 {
  width: 56%;
}

.sk-pill {
  width: 44px;
  height: 18px;
  border-radius: var(--radius-pill);
  justify-self: center;
}

.sk-tier {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-xs);
  justify-self: center;
}

.sk-num {
  width: 48px;
  height: 12px;
  justify-self: center;
}
.sk-num.sm {
  width: 38px;
}

@keyframes shimmer {
  0% {
    background-position: 100% 50%;
  }
  100% {
    background-position: 0 50%;
  }
}
</style>
