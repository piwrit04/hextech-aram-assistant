<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import QualityPill from '../components/ui/QualityPill.vue'
import TierBadge from '../components/ui/TierBadge.vue'
import PressButton from '../components/ui/PressButton.vue'
import SelectMenu from '../components/ui/SelectMenu.vue'
import BackButton from '../components/detail/BackButton.vue'
import BuildSection from '../components/detail/BuildSection.vue'
import SkillPlanCard from '../components/detail/SkillPlanCard.vue'
import { useRoute } from '../composables/useRoute'
import { useRankingData, dataVersion } from '../services/rankingData'
import { loadHeroExtra } from '../services/extrasData'
import { iconSrc } from '../services/icons'
import { equipmentRows } from '../utils/build'
import { fmt2, fmtPct, fmtDelta, fmtInt, winClass, deltaClass } from '../utils/format'
import { guideIdsForHero } from '../constants/guides'
import { QUALITY_OPTIONS } from '../constants/ranking'

const { route, navigate } = useRoute()
const { data } = useRankingData()

const heroId = computed(() => Number(route.params.id))
const hero = computed(() => data.value?.heroById.get(heroId.value) || null)
// 与旧版 displayRank(heroes, hero, 'wr') 及排行页胜率榜口径一致：胜率降序、同胜率按原始排名
const heroWrRank = computed(() => {
  const list = data.value?.heroes
  if (!list || !hero.value) return null
  const sorted = [...list].sort((a, b) => {
    const diff = Number(b.wr || 0) - Number(a.wr || 0)
    return diff !== 0 ? diff : a.rank - b.rank
  })
  const idx = sorted.findIndex((h) => h.id === hero.value.id)
  return idx >= 0 ? idx + 1 : hero.value.rank
})

const extra = shallowRef(null)
const loading = ref(true)
const error = ref('')
const levelFilter = ref('all')
let requestSeq = 0

async function load() {
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  extra.value = null
  levelFilter.value = 'all'
  try {
    const res = await loadHeroExtra(heroId.value)
    if (seq !== requestSeq) return
    extra.value = res
  } catch (err) {
    if (seq !== requestSeq) return
    error.value = err && err.message ? err.message : '加载失败'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

watch(heroId, load, { immediate: true })
// 数据更新后自动重新读取当前英雄的详情
watch(dataVersion, () => load())

const cores = computed(() => equipmentRows(extra.value?.cores, 'items', 4))
const shoes = computed(() => equipmentRows(extra.value?.shoes, null, 4))
const items = computed(() => equipmentRows(extra.value?.items, null, 4))
const starting = computed(() => equipmentRows(extra.value?.starting, 'items', 4))
const spells = computed(() => equipmentRows(extra.value?.spells, 'spells', 3))

const relatedGuides = computed(() => {
  if (!hero.value || !data.value) return []
  return guideIdsForHero(hero.value.id)
    .map((id) => data.value.augById.get(id))
    .filter(Boolean)
})

const pairs = computed(() => {
  const list = extra.value?.augments || []
  return levelFilter.value === 'all' ? list : list.filter((p) => p.level === levelFilter.value)
})

function qualityDesc(level) {
  return (QUALITY_OPTIONS.find((o) => o.value === level) || {}).label || level
}
</script>

<template>
  <main class="page-view scroll-area hero-detail">
    <div class="detail-wrap">
      <BackButton label="返回排行" fallback="ranking" />

      <!-- 加载中 -->
      <div v-if="loading" class="detail-loading" aria-busy="true">
        <div class="skeleton-panel sk-head"></div>
        <div class="sk-grid">
          <div class="skeleton-panel sk-card"></div>
          <div class="skeleton-panel sk-card"></div>
          <div class="skeleton-panel sk-card"></div>
          <div class="skeleton-panel sk-card"></div>
          <div class="skeleton-panel sk-card"></div>
          <div class="skeleton-panel sk-card"></div>
        </div>
        <div class="skeleton-panel sk-pairs"></div>
      </div>

      <!-- 加载失败 -->
      <div v-else-if="error" class="detail-state panel-card">
        <span class="state-icon"><AppIcon name="info" :size="22" /></span>
        <strong>英雄详情加载失败</strong>
        <p>{{ error }}</p>
        <PressButton variant="solid" class="state-btn" @click="load">重新加载</PressButton>
      </div>

      <template v-else-if="hero && extra">
        <!-- 英雄头部 -->
        <section class="hero-head panel-card enter-up" style="--i: 0">
          <div class="hero-id">
            <img class="hero-avatar" :src="iconSrc('champ', hero.id)" alt="" draggable="false" />
            <div class="hero-copy">
              <div class="title-row">
                <TierBadge :tier="hero.tier" />
                <h1>{{ hero.name }}</h1>
                <span class="hero-title">{{ hero.title }}</span>
              </div>
              <div class="hero-tags">
                <span v-for="role in hero.roles" :key="role" class="role-chip">{{ role }}</span>
              </div>
            </div>
          </div>

          <div class="hero-stats">
            <div class="stat-tile">
              <span>胜率</span>
              <b class="tnum" :class="winClass(hero.wr)">{{ fmt2(hero.wr) }}<small>%</small></b>
            </div>
            <div class="stat-tile">
              <span>登场率</span>
              <b class="tnum">{{ fmt2(hero.pick) }}<small>%</small></b>
            </div>
            <div class="stat-tile">
              <span>对局数</span>
              <b class="tnum">{{ fmtInt(hero.games) }}</b>
            </div>
            <div class="stat-tile accent">
              <span>英雄排名</span>
              <b class="tnum">第 {{ heroWrRank || hero.rank || '—' }} 名</b>
            </div>
          </div>
        </section>

        <!-- 特殊玩法：独立 A 级卡片（DESIGN.md §7.4） -->
        <section v-if="relatedGuides.length" class="guide-card panel-card enter-up" style="--i: 1" aria-label="特殊玩法攻略">
          <header class="guide-card-head">
            <AppIcon name="book" :size="16" :stroke="1.9" class="title-icon" />
            <h2>特殊玩法</h2>
            <span class="guide-count">{{ relatedGuides.length }} 个套路</span>
          </header>
          <div class="guide-chips">
            <button
              v-for="aug in relatedGuides"
              :key="aug.id"
              type="button"
              class="guide-chip"
              @click="navigate('guide', { augId: aug.id, hero: hero.id })"
            >
              <span class="aug-mini">
                <img
                  :class="{ 'is-light-ink': aug.iconTone === 'light' }"
                  :src="iconSrc('aug', aug.id)"
                  alt=""
                  draggable="false"
                />
              </span>
              <span>{{ aug.name }}</span>
              <AppIcon name="chevronRight" :size="13" :stroke="2.1" />
            </button>
          </div>
        </section>

        <!-- 出装与加点 -->
        <div class="hero-grid">
          <BuildSection class="enter-up" style="--i: 2" title="核心三件套" :rows="cores" />
          <BuildSection class="enter-up" style="--i: 3" title="鞋子" :rows="shoes" />
          <BuildSection class="enter-up" style="--i: 4" title="单件装备" :rows="items" />
          <BuildSection class="enter-up" style="--i: 5" title="出门装备" :rows="starting" />
          <SkillPlanCard class="enter-up" style="--i: 6" :plans="extra.skills" :limit="2" />
          <BuildSection class="enter-up" style="--i: 7" title="召唤师技能" kind="spell" :rows="spells" />
        </div>

        <!-- 推荐海克斯 -->
        <section class="pairs-card panel-card enter-up" style="--i: 8">
          <header class="pairs-head">
            <div class="pairs-title">
              <h2>推荐海克斯</h2>
              <span>共 {{ extra.augments.length }} 个 · 按英雄搭配表现排序</span>
            </div>
            <SelectMenu
              v-model="levelFilter"
              class="quality-filter"
              :options="QUALITY_OPTIONS"
              icon="filter"
              aria-label="按品质筛选推荐海克斯"
            />
          </header>

          <div class="pair-table" role="table" aria-label="推荐海克斯列表">
            <div class="pair-thead" role="row">
              <span role="columnheader">海克斯</span>
              <span role="columnheader" class="c-center">品质</span>
              <span role="columnheader" class="c-center">搭配胜率</span>
              <span role="columnheader" class="c-center">胜率变化</span>
              <span role="columnheader" class="c-center">对局数</span>
              <span role="columnheader" aria-hidden="true"></span>
            </div>
            <button
              v-for="(pair, index) in pairs"
              :key="pair.id"
              type="button"
              role="row"
              class="pair-row"
              @click="navigate('augment', { id: pair.id })"
            >
              <span class="p-aug">
                <span class="aug-icon">
                  <img
                    :class="{ 'is-light-ink': pair.iconTone === 'light' }"
                    :src="iconSrc('aug', pair.id)"
                    alt=""
                    loading="lazy"
                    draggable="false"
                  />
                </span>
                <span class="p-name">{{ pair.name }}</span>
              </span>
              <span class="p-center"><QualityPill :level="pair.level" /></span>
              <span class="p-center">
                <b class="p-wr tnum" :class="winClass(pair.wr)">{{ fmt2(pair.wr) }}<small>%</small></b>
              </span>
              <span class="p-center">
                <b class="p-delta tnum" :class="deltaClass(pair.delta)">{{ fmtDelta(pair.delta) }}</b>
              </span>
              <span class="p-center p-games tnum">{{ fmtInt(pair.games) }}</span>
              <span class="p-arrow"><AppIcon name="chevronRight" :size="15" :stroke="2" /></span>
            </button>
            <p v-if="!pairs.length" class="pair-empty">该品质下暂无推荐海克斯</p>
          </div>
        </section>
      </template>

      <!-- 找不到英雄 -->
      <div v-else class="detail-state panel-card">
        <span class="state-icon"><AppIcon name="info" :size="22" /></span>
        <strong>没有找到这位英雄</strong>
        <p>英雄编号 #{{ heroId }}</p>
        <PressButton variant="solid" class="state-btn" @click="navigate('ranking')">回到强度排行</PressButton>
      </div>
    </div>
  </main>
</template>

<style scoped>
.detail-wrap {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}

/* ---- 头部 ---- */
.hero-head {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 15px 18px;
  flex-wrap: wrap;
  background:
    radial-gradient(420px 160px at 0% 0%, var(--accent-soft), transparent 78%),
    var(--bg-surface);
}

.hero-id {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
  flex: 1 1 320px;
}

.hero-avatar {
  width: 68px;
  height: 68px;
  flex: none;
  border-radius: var(--radius-window);
  object-fit: cover;
  border: 2px solid var(--border-pink-strong);
  box-shadow: var(--shadow-card);
}

.hero-copy {
  min-width: 0;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
}

.title-row h1 {
  margin: 0;
  font-size: 22px;
  line-height: 28px;
  font-weight: 700;
  letter-spacing: -0.2px;
  color: var(--text-1);
}

.hero-title {
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--text-2);
  padding: 0;
  border: none;
  background: transparent;
}

.hero-tags {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  flex-wrap: wrap;
}

/* 定位标签（DESIGN.md §1.6：全站唯一 40×22 中性胶囊） */
.role-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 22px;
  padding: 0;
  border-radius: var(--radius-pill);
  background: var(--chip-bg);
  border: 1px solid var(--chip-border);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
}

.hero-stats {
  display: flex;
  align-items: stretch;
  gap: 8px;
  flex-wrap: wrap;
}

/* stat-tile = B 级内嵌块（DESIGN.md §7.1 / §4.1：无描边无阴影、整体居中） */
.stat-tile {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 2px;
  min-width: 96px;
  padding: 9px 12px;
  border-radius: var(--radius-inner);
  background: var(--inset-bg);
  border: none;
  box-shadow: none;
}

.stat-tile span {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  text-align: center;
}

.stat-tile b {
  font-size: 17px;
  line-height: 22px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
  text-align: center;
}

.stat-tile b small {
  font-size: 12px;
  font-weight: 600;
  margin-left: 1px;
  color: var(--text-3);
}

.stat-tile b.is-high {
  color: var(--win-text);
}
.stat-tile b.is-high small {
  color: inherit;
  opacity: 0.72;
}
.stat-tile b.is-low {
  color: var(--loss-text);
}
.stat-tile b.is-low small {
  color: inherit;
  opacity: 0.72;
}

.stat-tile.accent {
  background: var(--stat-accent-bg);
  border: none;
}
.stat-tile.accent b {
  color: var(--text-1);
}

/* ---- 特殊玩法：独立 A 级卡片（DESIGN.md §7.4） ---- */
.guide-card {
  padding: 14px 16px;
}

.guide-card-head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.guide-card-head h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
}

.guide-count {
  margin-left: auto;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
}

.guide-chips {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 10px;
}

.guide-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 36px;
  padding: 0 10px 0 6px;
  border-radius: var(--radius-control);
  background: var(--bg-surface);
  border: 1px solid var(--control-border);
  color: var(--text-1);
  font-size: 13px;
  font-weight: 600;
  box-shadow: var(--shadow-raised);
  transition:
    transform var(--dur-fast) ease-out,
    box-shadow var(--dur-fast) ease-out,
    border-color var(--dur-fast) ease-out;
}

.guide-chip:hover {
  transform: translateY(-1px);
  border-color: var(--border-pink-strong);
  box-shadow: var(--shadow-card-hover);
}

.guide-chip:active {
  transform: translateY(1px);
  box-shadow: var(--shadow-raised-pressed);
}

.aug-mini {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 8px;
  padding: 3px;
  background: var(--aug-tile-bg);
  border: 1px solid var(--aug-tile-border);
  box-shadow: var(--aug-tile-shadow);
}

.aug-mini img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

/* ---- 出装 / 加点网格 ---- */
.hero-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

/* ---- 推荐海克斯 ---- */
.pairs-card {
  padding: 16px 18px 10px;
}

.pairs-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 0 2px 10px;
  border-bottom: 1px solid var(--divider);
}

.pairs-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.pairs-title h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.pairs-title span {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.quality-filter {
  margin-left: auto;
}

.pair-table {
  display: flex;
  flex-direction: column;
}

.pair-thead,
.pair-row {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) 76px 92px 100px 96px 24px;
  align-items: center;
  column-gap: 10px;
}

.pair-thead {
  height: 32px;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  letter-spacing: 0.02em;
}

.pair-row {
  position: relative;
  width: 100%;
  height: 42px;
  padding: 0 8px;
  text-align: left;
  border-radius: var(--radius-control);
  border-bottom: 1px solid var(--divider);
  transition:
    background var(--dur-fast) ease-out,
    transform var(--dur-fast) ease-out;
}

.pair-row:last-of-type {
  border-bottom-color: transparent;
}

.pair-row:hover {
  background: var(--row-hover);
}
.pair-row:active {
  transform: translateY(1px);
}

.p-aug {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.aug-icon {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 8px;
  padding: 3px;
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

.p-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.c-center,
.p-center {
  display: flex;
  justify-content: center;
  justify-self: stretch;
}

.p-wr {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text-1);
}
.p-wr small {
  font-size: 12px;
  margin-left: 1px;
  color: var(--text-3);
  font-weight: 600;
}
.p-wr.is-high {
  color: var(--win-text);
}
.p-wr.is-high small {
  color: inherit;
  opacity: 0.72;
}
.p-wr.is-low {
  color: var(--loss-text);
}
.p-wr.is-low small {
  color: inherit;
  opacity: 0.72;
}

.p-delta {
  font-size: 12.5px;
  font-weight: 700;
}
.p-delta.is-pos {
  color: var(--win-text);
}
.p-delta.is-neg {
  color: var(--loss-text);
}
.p-delta.is-zero {
  color: var(--text-3);
}

.p-games {
  font-size: 12px;
  color: var(--text-2);
  font-weight: 500;
}

.p-arrow {
  display: flex;
  justify-content: center;
  color: var(--text-3);
  opacity: 0.6;
  transition:
    color var(--dur-fast) ease-out,
    transform var(--dur-fast) var(--ease-out),
    opacity var(--dur-fast) ease-out;
}

.pair-row:hover .p-arrow {
  color: var(--primary);
  opacity: 1;
  transform: translateX(2px);
}

.pair-empty {
  margin: 0;
  padding: 26px 0;
  text-align: center;
  font-size: 12px;
  color: var(--text-3);
}

/* ---- 加载 / 错误 ---- */
.detail-loading {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sk-head {
  height: 98px;
}
.sk-card {
  height: 196px;
}
.sk-pairs {
  height: 280px;
}
.sk-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.detail-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 56px 16px;
  text-align: center;
}

.detail-state .state-icon,
.state-icon {
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  margin-bottom: 6px;
  border-radius: var(--radius-inner);
  background: var(--bg-subtle);
  border: none;
  color: var(--primary);
}

.detail-state strong {
  font-size: 15px;
  color: var(--text-1);
}

.detail-state p {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-3);
}

.state-btn {
  margin-top: 12px;
  height: 34px;
  font-size: 13px;
}

@media (max-width: 980px) {
  .hero-grid,
  .sk-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .pair-thead,
  .pair-row {
    grid-template-columns: minmax(140px, 1fr) 72px 86px 92px 88px 20px;
  }
}

@media (max-width: 760px) {
  .pair-thead,
  .pair-row {
    grid-template-columns: minmax(120px, 1fr) 72px 82px 18px;
  }
  .pair-thead span:nth-child(4),
  .pair-thead span:nth-child(5),
  .pair-row .p-delta,
  .pair-row .p-games {
    display: none;
  }
}
</style>
