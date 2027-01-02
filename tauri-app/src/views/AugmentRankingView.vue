<script setup>
import { computed, ref } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import QualityPill from '../components/ui/QualityPill.vue'
import TierBadge from '../components/ui/TierBadge.vue'
import PressButton from '../components/ui/PressButton.vue'
import SelectMenu from '../components/ui/SelectMenu.vue'
import BackToTop from '../components/ui/BackToTop.vue'
import { useRankingData } from '../services/rankingData'
import { useRoute } from '../composables/useRoute'
import { iconSrc } from '../services/icons'
import { fmt2, fmtDelta, fmtInt, winClass, deltaClass } from '../utils/format'
import { QUALITY_OPTIONS, QUALITY_META } from '../constants/ranking'

const { data, status, error, reload } = useRankingData()
const { navigate } = useRoute()

const scrollEl = ref(null)
const view = ref('card') // card | list
const level = ref('all')

const loading = computed(() => status.value === 'idle' || status.value === 'loading')
const failed = computed(() => status.value === 'error')
const total = computed(() => data.value?.meta?.augmentCount || 0)

const TIERS = [
  { tier: 'T0', desc: '胜率排名前 4%' },
  { tier: 'T1', desc: '胜率排名 4% – 15%' },
  { tier: 'T2', desc: '胜率排名 15% – 30%' },
  { tier: 'T3', desc: '胜率排名 30% – 40%' },
  { tier: 'T4', desc: '胜率排名 40% 之后' },
]

// 与强度排行一致：页面内不再放搜索框（全局搜索 Ctrl+K 仍可搜海克斯），这里只按品质筛选
const filtered = computed(() => {
  if (!data.value) return []
  const lv = level.value
  return lv === 'all' ? data.value.augments : data.value.augments.filter((a) => a.level === lv)
})

const groups = computed(() => {
  const map = new Map(TIERS.map((t) => [t.tier, []]))
  for (const a of filtered.value) {
    const list = map.get(a.tier) || map.get('T4')
    list.push(a)
  }
  return TIERS.map((t) => ({
    ...t,
    items: (map.get(t.tier) || []).slice().sort((a, b) => a.wrRank - b.wrRank),
  })).filter((g) => g.items.length > 0)
})

function levelLabel(lv) {
  return (QUALITY_META[lv] && QUALITY_META[lv].label) || lv
}

function topHeroes(aug) {
  if (!data.value || !Array.isArray(aug.fitHeroes)) return []
  return aug.fitHeroes.map((id) => data.value.heroById.get(id)).filter(Boolean)
}

// 只统计正收益英雄：fitCount 为正收益英雄总数，头像最多展示其中提升最高的前 5 位，余下的写 +N
function moreHeroes(aug) {
  const shown = topHeroes(aug).length
  return Math.max(0, (aug.fitCount || 0) - shown)
}

function clearFilters() {
  level.value = 'all'
}

const getScroller = () => scrollEl.value

function openAug(aug) {
  navigate('augment', { id: aug.id })
}
</script>

<template>
  <main class="ranking-view aug-rank-view">
    <header class="page-head">
      <h1>海克斯排行</h1>
    </header>

    <div class="page-toolbar">
      <!-- 工具栏：展示方式切换 + 品质筛选 + 计数（与强度排行同一套布局，无搜索框） -->
      <section class="aug-toolbar" aria-label="海克斯排行筛选">
        <div class="view-seg" role="group" aria-label="展示方式">
          <button
            type="button"
            class="seg-btn"
            :class="{ 'is-active': view === 'card' }"
            :aria-pressed="view === 'card'"
            @click="view = 'card'"
          >
            <AppIcon name="grid" :size="14" :stroke="1.9" />
            <span>卡片</span>
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ 'is-active': view === 'list' }"
            :aria-pressed="view === 'list'"
            @click="view = 'list'"
          >
            <AppIcon name="list" :size="14" :stroke="1.9" />
            <span>列表</span>
          </button>
        </div>

        <span class="spacer"></span>

        <div class="controls">
          <SelectMenu v-model="level" :options="QUALITY_OPTIONS" icon="filter" aria-label="按品质筛选" :disabled="loading" />
          <div class="count-chip tnum" aria-live="polite">
            <template v-if="loading">读取数据…</template>
            <template v-else-if="filtered.length === total">共 {{ total }} 个</template>
            <template v-else><b>{{ filtered.length }}</b> / {{ total }} 个</template>
          </div>
        </div>
      </section>
    </div>

    <!-- 只有下方列表区滚动：标题与工具栏固定，与强度排行同一结构 -->
    <div ref="scrollEl" class="aug-scroll scroll-area">
      <div class="aug-scroll-inner">
        <!-- 加载中 -->
        <div v-if="loading" class="sk-grid" aria-hidden="true">
        <div v-for="n in 12" :key="n" class="sk-card skeleton-panel"></div>
      </div>

        <!-- 加载失败 -->
        <div v-else-if="failed" class="state-box panel-card">
        <span class="state-icon"><AppIcon name="info" :size="22" /></span>
        <strong>海克斯数据加载失败</strong>
        <p>{{ error }}</p>
        <PressButton variant="solid" class="state-btn" @click="reload">重新加载</PressButton>
      </div>

        <!-- 无匹配 -->
        <div v-else-if="!filtered.length" class="state-box panel-card">
        <span class="state-icon"><AppIcon name="search" :size="22" /></span>
        <strong>没有找到匹配的海克斯</strong>
        <p>换个关键词或品质筛选试试。</p>
        <PressButton variant="solid" class="state-btn" @click="clearFilters">清除筛选</PressButton>
      </div>

      <!-- 按梯度分组 -->
      <template v-else>
        <section v-for="g in groups" :key="g.tier" class="tier-group" :aria-label="`${g.tier} 梯度`">
          <header class="tier-head">
            <TierBadge :tier="g.tier" kind="海克斯梯度" />
            <h2>{{ g.tier }} 梯度</h2>
            <span class="tier-desc">{{ g.desc }}</span>
            <span class="tier-line" aria-hidden="true"></span>
            <span class="tier-count tnum">{{ g.items.length }} 个</span>
          </header>

          <!-- 卡片视图 -->
          <div v-if="view === 'card'" class="card-grid">
            <button
              v-for="(aug, i) in g.items"
              :key="aug.id"
              type="button"
              class="aug-card"
              :style="{ '--i': Math.min(i, 12) }"
              @click="openAug(aug)"
            >
              <div class="card-top">
                <span class="aug-tile">
                  <img
                    :class="{ 'is-light-ink': aug.iconTone === 'light' }"
                    :src="iconSrc('aug', aug.id)"
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable="false"
                  />
                </span>
                <span class="card-title">
                  <strong class="card-name">{{ aug.name }}</strong>
                  <span class="card-quality" :class="'q-' + aug.level">{{ levelLabel(aug.level) }}</span>
                </span>
              </div>

              <div class="card-stats">
                <span class="card-wr tnum" :class="winClass(aug.wr)">{{ fmt2(aug.wr) }}<small>%</small></span>
                <span class="card-delta tnum" :class="deltaClass(aug.delta)">{{ fmtDelta(aug.delta) }}</span>
              </div>
              <div class="card-sub tnum">登场率 {{ fmt2(aug.pick) }}% · 第 {{ aug.wrRank }} 名</div>

              <div class="card-heroes">
                <span class="hero-cap">适配英雄</span>
                <span v-if="topHeroes(aug).length" class="avatars">
                  <img
                    v-for="h in topHeroes(aug)"
                    :key="h.id"
                    class="avatar"
                    :src="iconSrc('champ', h.id)"
                    :alt="h.name"
                    :title="h.name"
                    loading="lazy"
                    decoding="async"
                    draggable="false"
                  />
                  <span v-if="moreHeroes(aug) > 0" class="avatar-more tnum">+{{ moreHeroes(aug) }}</span>
                </span>
                <span v-else class="hero-cap is-empty">暂无</span>
              </div>
            </button>
          </div>

          <!-- 列表视图 -->
          <div v-else class="list-card">
            <div class="list-head list-grid">
              <span class="c-center">排名</span>
              <span>海克斯</span>
              <span class="c-center">品质</span>
              <span class="c-center">胜率</span>
              <span class="c-center">胜率变化</span>
              <span class="c-center">登场率</span>
              <span class="c-center">场次</span>
              <span class="c-center">适配英雄</span>
              <span aria-hidden="true"></span>
            </div>
            <button
              v-for="(aug, i) in g.items"
              :key="aug.id"
              type="button"
              class="list-row list-grid"
              @click="openAug(aug)"
            >
              <span class="c-center">
                <span class="rank-num tnum" :class="{ 'is-top': i < 3 }">{{ i + 1 }}</span>
              </span>
              <span class="list-aug">
                <span class="aug-tile sm">
                  <img
                    :class="{ 'is-light-ink': aug.iconTone === 'light' }"
                    :src="iconSrc('aug', aug.id)"
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable="false"
                  />
                </span>
                <span class="list-name">{{ aug.name }}</span>
              </span>
              <span class="c-center"><QualityPill :level="aug.level" /></span>
              <span class="c-center"><b class="val tnum" :class="winClass(aug.wr)">{{ fmt2(aug.wr) }}<small>%</small></b></span>
              <span class="c-center"><b class="val tnum" :class="deltaClass(aug.delta)">{{ fmtDelta(aug.delta) }}</b></span>
              <span class="c-center num tnum">{{ fmt2(aug.pick) }}<small>%</small></span>
              <span class="c-center num tnum">{{ fmtInt(aug.games) }}</span>
              <span class="c-center">
                <span v-if="topHeroes(aug).length" class="avatars">
                  <img
                    v-for="h in topHeroes(aug)"
                    :key="h.id"
                    class="avatar"
                    :src="iconSrc('champ', h.id)"
                    :alt="h.name"
                    :title="h.name"
                    loading="lazy"
                    decoding="async"
                    draggable="false"
                  />
                  <span v-if="moreHeroes(aug) > 0" class="avatar-more tnum">+{{ moreHeroes(aug) }}</span>
                </span>
                <span v-else class="muted">暂无</span>
              </span>
              <span class="c-center list-arrow"><AppIcon name="chevronRight" :size="15" :stroke="2" /></span>
            </button>
          </div>
        </section>
      </template>
      </div>
    </div>

    <BackToTop :get-scroller="getScroller" />
  </main>
</template>

<style scoped>
/* 页面骨架与强度排行完全同一套：padding 24、标题 40 高垂直居中、标题→工具栏 12、工具栏 36 高、工具栏→列表 12 */
.aug-rank-view {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-title-gap);
  padding: var(--space-page-top) var(--space-page) var(--space-page);
}

.aug-rank-view .page-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
}

.aug-rank-view .page-head h1 {
  margin: 0;
  flex: none;
  font-size: var(--fs-headline-lg);
  line-height: 28px;
  font-weight: 700;
  letter-spacing: -0.3px;
  color: var(--text-1);
  white-space: nowrap;
}

/* 右侧筛选 + 计数与列表卡片右缘对齐（列表右侧为滚动条槽 10 + 外边距 14 = 24） */
.aug-rank-view .page-toolbar {
  flex: none;
  min-height: 36px;
  display: flex;
  align-items: center;
  padding-right: 24px;
}

/* 只有下方内容区滚动：滚动条落在卡片网格右侧留白里，与强度排行一致 */
.aug-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
}

.aug-scroll-inner {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-right: 14px;
  padding-bottom: 8px;
  min-width: 0;
}

/* ---- 工具栏 ---- */
.aug-toolbar {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-height: 36px;
}

.view-seg {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.seg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--radius-control);
  background: var(--control-bg);
  border: 1px solid var(--control-border);
  box-shadow: var(--shadow-raised);
  color: var(--text-1);
  font-size: 12.5px;
  line-height: 1;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background-color 140ms ease-out,
    color 140ms ease-out,
    box-shadow 140ms ease-out;
}

.seg-btn:hover:not(.is-active) {
  background: var(--control-bg-hover);
}
.seg-btn:active {
  box-shadow: var(--shadow-raised-pressed);
}
.seg-btn.is-active {
  background: var(--highlight);
  border-color: transparent;
  color: var(--on-primary);
  font-weight: 700;
  box-shadow: var(--shadow-raised-active);
}

.spacer {
  flex: 1;
}

.controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

/* ---- 梯度分组 ---- */
.tier-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tier-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 2px 0;
  min-height: 30px;
}

.tier-head h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.tier-desc {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.tier-line {
  flex: 1;
  height: 1px;
  background: var(--divider);
  min-width: 16px;
}

.tier-count {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

/* ---- 卡片视图 ---- */
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
  gap: 10px;
}

.aug-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 12px 10px;
  text-align: left;
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  border: 1px solid var(--border-lavender);
  box-shadow: var(--shadow-card);
  transition:
    transform 160ms var(--ease-out),
    box-shadow 160ms ease-out,
    border-color 160ms ease-out;
}

.aug-card:hover {
  transform: translateY(-2px);
  border-color: var(--border-pink-strong);
  box-shadow: var(--shadow-card-hover);
}

.aug-card:active {
  transform: translateY(0);
}

.aug-card:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.card-top {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.aug-tile {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 4px;
  border-radius: var(--radius-xs);
  background: var(--aug-tile-bg);
  border: 1px solid var(--aug-tile-border);
  box-shadow: var(--aug-tile-shadow);
}

.aug-tile.sm {
  width: 28px;
  height: 28px;
  padding: 3px;
}

.aug-tile img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.card-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.card-name {
  font-size: 13px;
  line-height: 17px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-quality {
  font-size: 11px;
  line-height: 14px;
  font-weight: 600;
  white-space: nowrap;
}
/* 卡片上的品质文字用「文字专用色」：不能拿胶囊的白字色（白底上会看不见，之前只有棱彩可见） */
.card-quality.q-prismatic {
  color: var(--primary);
}
.card-quality.q-gold {
  color: var(--q-gold-label);
}
.card-quality.q-silver {
  color: var(--q-silver-label);
}
.card-quality.q-special {
  color: var(--q-special-label);
}

.card-stats {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  margin-top: 2px;
}

.card-wr {
  font-size: 17px;
  line-height: 22px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}
.card-wr small {
  font-size: 11.5px;
  font-weight: 600;
  margin-left: 1px;
  color: var(--text-3);
}
.card-wr.is-high {
  color: var(--win-text);
}
.card-wr.is-low {
  color: var(--loss-text);
}
.card-wr.is-high small,
.card-wr.is-low small {
  color: inherit;
  opacity: 0.72;
}

.card-delta {
  font-size: 12px;
  line-height: 1;
  font-weight: 700;
  white-space: nowrap;
}
.card-delta.is-pos {
  color: var(--win-text);
}
.card-delta.is-neg {
  color: var(--loss-text);
}
.card-delta.is-zero {
  color: var(--text-3);
}

.card-sub {
  font-size: 11.5px;
  line-height: 15px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-heroes {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 2px;
  padding-top: 7px;
  border-top: 1px solid var(--divider);
  min-height: 28px;
}

.hero-cap {
  font-size: 11px;
  color: var(--text-3);
  white-space: nowrap;
  flex: none;
}

.avatars {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  flex: none;
}

.avatar {
  width: 20px;
  height: 20px;
  border-radius: var(--radius-pill);
  object-fit: cover;
  border: 1.5px solid var(--bg-surface);
  background: var(--bg-subtle);
  margin-left: -6px;
  flex: none;
}

.avatar:first-child {
  margin-left: 0;
}

.avatar-more {
  margin-left: 3px;
  font-size: 11px;
  color: var(--text-3);
  white-space: nowrap;
}

/* ---- 列表视图 ---- */
.list-card {
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  border: 1px solid var(--border-lavender);
  box-shadow: var(--shadow-card);
  padding: 0 12px;
  overflow: hidden;
}

.list-grid {
  display: grid;
  /* 排名 / 海克斯 / 品质 / 胜率 / 胜率变化 / 登场率 / 场次 / 适配英雄 / 箭头 */
  grid-template-columns: 44px minmax(160px, 1.2fr) 76px 82px 90px 82px 86px 132px 22px;
  align-items: center;
  column-gap: 10px;
}

/* 序号列：与强度排行 / 适配英雄同一套 .rank-num（1–3 名金色加粗） */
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
}

.rank-num.is-top {
  color: var(--rank-gold);
  font-weight: 800;
}

.muted {
  font-size: 12px;
  color: var(--text-3);
}

.list-head {
  height: 38px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  letter-spacing: 0.03em;
  border-bottom: 1px solid var(--border-pink-strong);
}

.list-row {
  width: 100%;
  height: 48px;
  text-align: left;
  border-bottom: 1px solid var(--table-divider);
  background: transparent;
  transition: background var(--dur-fast) ease-out;
}

.list-row:last-child {
  border-bottom-color: transparent;
}

.list-row:hover {
  background: var(--row-hover);
}

.list-row:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--accent);
}

.list-aug {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.list-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.c-center {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
}

.val {
  font-size: 13.5px;
  line-height: 1;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}
.val small {
  font-size: 11.5px;
  font-weight: 600;
  margin-left: 1px;
  color: var(--text-3);
}
.val.is-high,
.val.is-pos {
  color: var(--win-text);
}
.val.is-low,
.val.is-neg {
  color: var(--loss-text);
}
.val.is-zero {
  color: var(--text-3);
}
/* 列表视图胜率：百分号跟随数字同色 */
.val.is-high small,
.val.is-pos small,
.val.is-low small,
.val.is-neg small {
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
  font-size: 11.5px;
  color: var(--text-3);
  margin-left: 1px;
  font-weight: 500;
}

.list-arrow {
  color: var(--text-3);
  opacity: 0.65;
}
.list-row:hover .list-arrow {
  color: var(--primary);
  opacity: 1;
}

/* ---- 骨架 / 状态 ---- */
.sk-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
  gap: 10px;
}

.sk-card {
  height: 132px;
  border-radius: var(--radius-card);
}

.state-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 56px 16px;
  text-align: center;
}

.state-icon {
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  margin-bottom: 6px;
  border-radius: var(--radius-inner);
  background: var(--bg-subtle);
  color: var(--primary);
}

.state-box strong {
  font-size: 15px;
  color: var(--text-1);
}

.state-box p {
  margin: 0;
  font-size: 13px;
  color: var(--text-3);
}

.state-btn {
  margin-top: 10px;
  height: 34px !important;
  font-size: 13px;
}

@media (max-width: 980px) {
  .list-grid {
    grid-template-columns: 40px minmax(150px, 1.2fr) 76px 82px 90px 82px 22px;
  }
  .list-grid > :nth-child(7),
  .list-grid > :nth-child(8) {
    display: none;
  }
}
</style>
