<script setup>
import { computed, ref, watch } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import TierBadge from '../ui/TierBadge.vue'
import PressButton from '../ui/PressButton.vue'
import { WIN_HIGH } from '../../constants/ranking'
import { iconSrc } from '../../services/icons'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  selectedKey: { type: String, default: null },
  sortKey: { type: String, default: '' },
  sortDir: { type: String, default: 'desc' },
})
const emit = defineEmits(['select', 'sort', 'clear', 'retry', 'open-aug'])

const scrollEl = ref(null)

// 列表内容或顺序变化时重挂载行容器，让逐条入场动画重新播放
const renderKey = computed(() => `${props.sortKey}|${props.sortDir}|${props.rows.map((r) => r.id).join(',')}`)

function fmt2(n) {
  return Number(n || 0).toFixed(2)
}
function fmtInt(n) {
  return Math.round(Number(n || 0)).toLocaleString('en-US')
}
function winClass(wr) {
  // 以 50% 为界全部着色（≥50 绿 / <50 红），与详情页口径一致
  return wr >= WIN_HIGH ? 'is-high' : 'is-low'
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
  getScrollEl: () => scrollEl.value,
  getScrollTop: () => scrollEl.value?.scrollTop || 0,
  setScrollTop: (value) => {
    if (scrollEl.value) scrollEl.value.scrollTop = Math.max(0, Number(value) || 0)
  },
})

// 筛选 / 排序变化后回到表格顶部
watch(
  () => [props.rows, props.sortKey, props.sortDir],
  () => {
    if (scrollEl.value) scrollEl.value.scrollTop = 0
  },
)
</script>

<template>
  <!-- 原生滚动：滚动容器包在卡片外层，滚动条落在卡片右侧留白里，只滚表格、不滚整页 -->
  <div ref="scrollEl" class="rank-scroll scroll-area">
    <section class="table-card" :aria-busy="loading">
      <!-- 表头（吸顶）：与数据行共用同一组网格轨道；排序箭头紧贴文字右侧 4px 并始终占位 -->
      <div class="table-head grid-heroes">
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
        <span class="th th-best">推荐海克斯</span>
        <span class="th" aria-hidden="true"></span>
      </div>

      <!-- 骨架屏：数据异步加载中 -->
      <div v-if="loading" class="skeleton-list" aria-hidden="true">
        <div v-for="n in 12" :key="n" class="skeleton-row grid-heroes">
          <span class="sk sk-rank"></span>
          <span class="sk-cell">
            <span class="sk sk-avatar"></span>
            <span class="sk-lines">
              <span class="sk sk-line w60"></span>
              <span class="sk sk-line w40"></span>
            </span>
          </span>
          <span class="sk sk-tier"></span>
          <span class="sk sk-num"></span>
          <span class="sk sk-num sm"></span>
          <span class="sk sk-num"></span>
          <span class="sk-aus">
            <span v-for="j in 5" :key="j" class="sk sk-aug"></span>
          </span>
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
        <strong>没有找到匹配的英雄</strong>
        <p>换个关键词或筛选条件试试。</p>
        <PressButton variant="solid" class="state-btn" @click="emit('clear')">清除筛选</PressButton>
      </div>

      <!-- 数据行：逐条淡入上浮 + 悬停浅色底 -->
      <div v-else :key="renderKey" class="rows">
        <button
          v-for="(row, index) in rows"
          :key="row.id"
          type="button"
          class="rank-row grid-heroes"
          :class="{ 'is-selected': selectedKey === 'hero-' + row.id, 'is-podium': index < 3, 'enter-up': index < 24 }"
          :style="{ '--i': Math.min(index, 10) }"
          @click="emit('select', row)"
        >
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
            <span v-if="row.augs && row.augs.length" class="best-augs">
              <!-- 图标点击直接进对应海克斯详情（阻止冒泡，不触发整行进英雄详情） -->
              <span
                v-for="aug in row.augs"
                :key="aug.id"
                class="aug-icon sm"
                v-tip="`${aug.name} · 胜率 ${fmt2(aug.wr)}% · 点击查看`"
                @click.stop="emit('open-aug', aug.id)"
              >
                <img
                  :class="{ 'is-light-ink': aug.iconTone === 'light' }"
                  :src="iconSrc('aug', aug.id)"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable="false"
                />
              </span>
            </span>
            <span v-else class="muted">暂无</span>
          </span>
          <span class="cell cell-arrow"><AppIcon name="chevronRight" :size="15" :stroke="2" /></span>
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* 原生滚动容器：比卡片宽出一个右侧留白，滚动条就落在卡片外面，只控制表格 */
.rank-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
}

.table-card {
  min-height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  margin-right: 14px;
  padding: 0 12px;
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  border: 1px solid var(--border-lavender);
  box-shadow: var(--shadow-card);
}

/* ---- 网格列宽：英雄列吃剩余宽度，推荐海克斯 5 枚图标靠右 ---- */
.grid-heroes {
  display: grid;
  grid-template-columns: 48px minmax(176px, 1fr) 58px 82px 82px 88px minmax(172px, 0.9fr) 24px;
  align-items: center;
  column-gap: 12px;
}

/* ---- 表头（吸顶在滚动容器顶部） ---- */
.table-head {
  position: sticky;
  top: 0;
  z-index: 4;
  height: var(--head-h);
  margin: 0 -12px;
  padding: 0 12px;
  background: var(--bg-surface);
  border-bottom: 1px solid var(--border-pink-strong);
  border-radius: var(--radius-card) var(--radius-card) 0 0;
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
  gap: 4px;
  padding: 0;
  border-radius: var(--radius-xs);
  font: inherit;
  font-size: 12px;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--text-3);
  cursor: pointer;
  transition: color var(--dur-fast) ease-out;
}

/* 排序箭头紧贴文字右侧 4px，始终占位（避免 hover/激活抖动） */
.th-sort .app-icon {
  flex: none;
  opacity: 0.45;
  color: var(--text-3);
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
  color: var(--text-1);
  font-weight: 700;
}
.th-sort.is-active .app-icon {
  opacity: 1;
  color: var(--primary);
}

.th-sort:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

/* 表头与内容同轴居中（DESIGN.md §20.10）：表头文字、5 枚图标都以列中心为中线 */
.th-best {
  justify-content: center;
  padding-left: 0;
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
  transition: background var(--dur-fast) ease-out;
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

.rank-row:hover {
  background: var(--row-hover);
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
  width: 36px;
  height: 36px;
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
  color: var(--text-1);
  font-weight: 700;
}

.sub {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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

.cell-best {
  min-width: 0;
  justify-content: center;
  padding-left: 0;
}

.best-augs {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.best-augs .aug-icon {
  cursor: pointer;
  transition:
    transform 160ms var(--ease-spring),
    border-color 140ms ease-out;
}

.best-augs .aug-icon:hover {
  transform: translateY(-2px) scale(1.06);
  border-color: var(--primary);
}

/* 海克斯图标：底衬在外层 span（深浅色统一深紫渐变），白墨图标滤镜只作用于内层 img */
.aug-icon {
  flex: none;
  display: inline-grid;
  place-items: center;
  background: var(--aug-tile-bg);
  border: 1px solid var(--aug-tile-border);
  box-shadow: var(--aug-tile-shadow);
}

.aug-icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.aug-icon.sm {
  width: 27px;
  height: 27px;
  padding: 3px;
  border-radius: var(--radius-xs);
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
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  margin-bottom: 8px;
  border-radius: var(--radius-inner);
  background: var(--bg-subtle);
  border: none;
  color: var(--primary);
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
  width: 36px;
  height: 36px;
  border-radius: var(--radius-control);
  flex: none;
}

.sk-aus {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.sk-aug {
  width: 27px;
  height: 27px;
  border-radius: var(--radius-xs);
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

.sk-tier {
  width: 28px;
  height: 30px;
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
