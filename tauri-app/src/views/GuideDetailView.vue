<script setup>
import { computed, ref, shallowRef, watch, nextTick } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import QualityPill from '../components/ui/QualityPill.vue'
import PressButton from '../components/ui/PressButton.vue'
import BackButton from '../components/detail/BackButton.vue'
import SkillPlanCard from '../components/detail/SkillPlanCard.vue'
import BuildSection from '../components/detail/BuildSection.vue'
import SelectMenu from '../components/ui/SelectMenu.vue'
import { useRoute } from '../composables/useRoute'
import { useRankingData, dataVersion } from '../services/rankingData'
import { loadAugmentExtra, loadHeroExtra } from '../services/extrasData'
import { iconSrc } from '../services/icons'
import { guideGroupOf } from '../constants/guides'
import { equipmentRows } from '../utils/build'
import { filterByQuery } from '../utils/search'
import { fmt2, fmtPct, fmtDelta, fmtDeltaNum, fmtInt, winClass, deltaClass } from '../utils/format'
import { ROLE_OPTIONS } from '../constants/ranking'

const { route, navigate } = useRoute()
const { data, status: rankingStatus } = useRankingData()

const augId = computed(() => Number(route.params.augId))
const aug = computed(() => (data.value ? data.value.augById.get(augId.value) || null : null))
const group = computed(() => (aug.value ? guideGroupOf(augId.value) : null))

const rankingLoading = computed(() => rankingStatus.value === 'idle' || rankingStatus.value === 'loading')

// 海克斯排名：按胜率变化（delta）降序，与旧版详情一致
const rankByDelta = computed(() => {
  if (!data.value) return 0
  return (
    data.value.augments
      .slice()
      .sort((a, b) => b.delta - a.delta || a.rank - b.rank)
      .findIndex((a) => a.id === augId.value) + 1
  )
})

/* ---------- 适配英雄（101 适配榜顺序：rank 升序，其次可靠度降序） ---------- */
const pairsExtra = shallowRef(null)
const pairsLoading = ref(true)
const pairsError = ref('')
const fitQuery = ref('')
const fitRole = ref('all')
const selectedId = ref(null)
let wantedHero = Number(route.params.hero) || null
let pairSeq = 0

async function loadPairs() {
  const seq = ++pairSeq
  pairsLoading.value = true
  pairsError.value = ''
  pairsExtra.value = null
  fitQuery.value = ''
  fitRole.value = 'all'
  try {
    const res = await loadAugmentExtra(augId.value)
    if (seq !== pairSeq) return
    pairsExtra.value = res
  } catch (err) {
    if (seq !== pairSeq) return
    pairsError.value = err && err.message ? err.message : '加载失败'
  } finally {
    if (seq === pairSeq) pairsLoading.value = false
  }
}

const sortedPairs = computed(() => {
  if (!pairsExtra.value || !data.value) return []
  return (pairsExtra.value.heroes || [])
    .map((pair) => ({ ...pair, hero: data.value.heroById.get(pair.id) }))
    .filter((pair) => pair.hero)
    .sort((a, b) => Number(a.rank || 9999) - Number(b.rank || 9999) || Number(b.reliable || 0) - Number(a.reliable || 0))
})

watch(
  sortedPairs,
  (list) => {
    if (!list.length) {
      selectedId.value = null
      return
    }
    if (selectedId.value && list.some((p) => p.id === selectedId.value)) return
    const wanted = wantedHero && list.find((p) => p.id === wantedHero)
    selectedId.value = wanted ? wanted.id : list[0].id
    wantedHero = null
  },
  { immediate: true },
)

const fitList = computed(() => {
  const role = fitRole.value
  const base = role === 'all' ? sortedPairs.value : sortedPairs.value.filter((p) => p.hero.roles.includes(role))
  const q = fitQuery.value.trim()
  if (!q) return base
  return filterByQuery(base, q, 'hero')
})

function clearFitFilters() {
  fitQuery.value = ''
  fitRole.value = 'all'
}

const selectedPair = computed(() => sortedPairs.value.find((p) => p.id === selectedId.value) || null)

function selectHero(id) {
  if (id === selectedId.value) return
  selectedId.value = id
}

/* ---------- 选中英雄的整体加点与出装 ---------- */
const heroExtra = shallowRef(null)
const heroExtraLoading = ref(false)
const heroExtraError = ref('')
let extraSeq = 0

async function loadExtra(id) {
  const seq = ++extraSeq
  heroExtraLoading.value = true
  heroExtraError.value = ''
  heroExtra.value = null
  if (!id) {
    heroExtraLoading.value = false
    return
  }
  try {
    const res = await loadHeroExtra(id)
    if (seq !== extraSeq) return
    heroExtra.value = res
  } catch (err) {
    if (seq !== extraSeq) return
    heroExtraError.value = err && err.message ? err.message : '加载失败'
  } finally {
    if (seq === extraSeq) heroExtraLoading.value = false
  }
}

watch(selectedId, (id) => loadExtra(id), { immediate: true })

const cores = computed(() => equipmentRows(heroExtra.value?.cores, 'items', 3))
const shoes = computed(() => equipmentRows(heroExtra.value?.shoes, null, 3))
const items = computed(() => equipmentRows(heroExtra.value?.items, null, 3))
const starting = computed(() => equipmentRows(heroExtra.value?.starting, 'items', 4))
const spells = computed(() => equipmentRows(heroExtra.value?.spells, 'spells', 3))

// 初始进入与切换攻略时加载适配列表
watch(
  augId,
  () => {
    loadPairs()
  },
  { immediate: true },
)

// 数据更新后自动刷新当前攻略的适配英雄与选中英雄的出装
watch(dataVersion, () => {
  loadPairs()
  if (selectedId.value) loadExtra(selectedId.value)
})
</script>

<template>
  <main class="page-view scroll-area guide-detail">
    <div class="detail-wrap">
      <BackButton label="返回攻略" fallback="guides" />

      <!-- 基础数据加载中 -->
      <div v-if="rankingLoading" class="detail-loading" aria-busy="true">
        <div class="skeleton-panel sk-head"></div>
        <div class="sk-work">
          <div class="skeleton-panel sk-fit"></div>
          <div class="skeleton-panel sk-build"></div>
        </div>
      </div>

      <div v-else-if="!aug || !group" class="detail-state panel-card">
        <span class="state-icon"><AppIcon name="info" :size="22" /></span>
        <strong>没有找到这篇攻略</strong>
        <p>攻略编号 #{{ augId }}，可能已调整或数据未包含。</p>
        <PressButton variant="solid" class="state-btn" @click="navigate('guides')">回到攻略列表</PressButton>
      </div>

      <template v-else>
        <!-- 攻略头部 -->
        <section class="guide-head panel-card enter-up" style="--i: 0">
          <div class="head-top">
            <div class="head-main">
              <span class="aug-tile">
                <img
                  :class="{ 'is-light-ink': aug.iconTone === 'light' }"
                  :src="iconSrc('aug', aug.id)"
                  alt=""
                  draggable="false"
                />
              </span>
              <div class="head-copy">
                <div class="title-row">
                  <h1>{{ aug.name }}</h1>
                  <QualityPill :level="aug.level" />
                  <span class="accent-tag">
                    <AppIcon name="sparkles" :size="12" :stroke="2.2" />
                    特殊玩法 · {{ group.title }}
                  </span>
                </div>
                <p class="aug-desc">{{ aug.desc }}</p>
              </div>
            </div>
            <button type="button" class="flat-btn data-cta" @click="navigate('augment', { id: aug.id })">
              <AppIcon name="database" :size="14" :stroke="1.9" />
              海克斯数据
              <AppIcon name="chevronRight" :size="13" :stroke="2.2" />
            </button>
          </div>

          <div class="head-stats">
            <div class="stat-tile">
              <span>海克斯排名</span>
              <b class="tnum">{{ rankByDelta ? `第 ${rankByDelta} 名` : '—' }}</b>
            </div>
            <div class="stat-tile">
              <span>胜率</span>
              <b class="tnum" :class="winClass(aug.wr)">{{ fmt2(aug.wr) }}<small>%</small></b>
            </div>
            <div class="stat-tile">
              <span>胜率变化</span>
              <b class="tnum" :class="deltaClass(aug.delta)">{{ fmtDelta(aug.delta) }}</b>
            </div>
            <div class="stat-tile">
              <span>登场率</span>
              <b class="tnum">{{ fmt2(aug.pick) }}<small>%</small></b>
            </div>
            <div class="stat-tile">
              <span>对局数</span>
              <b class="tnum">{{ fmtInt(aug.games) }}</b>
            </div>
          </div>
        </section>

        <!-- 工作区：左适配英雄 / 右加点出装 -->
        <div class="workbench">
          <section class="fit-panel panel-card" aria-label="适配英雄">
            <header class="fit-head">
              <div class="fit-title-row">
                <h2>适配英雄</h2>
                <span class="count-chip tnum" aria-live="polite">
                  {{ sortedPairs.length ? `共 ${fitList.length} 位` : '暂无数据' }}
                </span>
              </div>
              <div class="fit-filters">
                <SelectMenu
                  v-model="fitRole"
                  :options="ROLE_OPTIONS"
                  icon="filter"
                  aria-label="按定位筛选"
                />
                <label class="search-field fit-search">
                  <AppIcon name="search" :size="14" :stroke="2" />
                  <input
                    v-model="fitQuery"
                    type="text"
                    placeholder="搜索英雄 / 称号"
                    autocomplete="off"
                    spellcheck="false"
                    aria-label="搜索适配英雄"
                    @keydown.esc.stop="fitQuery ? (fitQuery = '') : $event.target.blur()"
                  />
                  <button v-if="fitQuery" type="button" class="fit-clear" aria-label="清空搜索" @click="fitQuery = ''">
                    <AppIcon name="x" :size="12" :stroke="2.2" />
                  </button>
                </label>
              </div>
            </header>

            <div class="fit-list scroll-area">
              <div v-if="pairsLoading" class="fit-skeleton" aria-hidden="true">
                <div v-for="n in 8" :key="n" class="sk-fit-row">
                  <span class="sk-avatar"></span>
                  <span class="sk-lines"><i></i><i class="short"></i></span>
                  <span class="sk-num"></span>
                </div>
              </div>

              <div v-else-if="pairsError" class="fit-empty">
                <strong>适配英雄加载失败</strong>
                <p>{{ pairsError }}</p>
                <PressButton variant="solid" class="mini-btn" @click="loadPairs">重新加载</PressButton>
              </div>

              <div v-else-if="!sortedPairs.length" class="fit-empty">
                <strong>暂无适配数据</strong>
                <p>这个海克斯暂时没有适配英雄数据。</p>
              </div>

              <div v-else-if="!fitList.length" class="fit-empty">
                <strong>没有找到匹配的英雄</strong>
                <p>换个关键词或筛选条件试试。</p>
                <button type="button" class="flat-btn mini-btn" @click="clearFitFilters">清除筛选</button>
              </div>

              <div v-else role="list">
                <div v-for="pair in fitList" :key="pair.id" class="fit-row" :class="{ 'is-selected': pair.id === selectedId }" role="listitem">
                  <button
                    type="button"
                    class="fit-select"
                    :aria-pressed="pair.id === selectedId"
                    v-tip="`查看 ${pair.hero.name} 的攻略加点`"
                    @click="selectHero(pair.id)"
                  >
                    <img class="avatar" :src="iconSrc('champ', pair.id)" alt="" loading="lazy" decoding="async" draggable="false" />
                    <span class="fit-copy">
                      <strong>{{ pair.hero.name }}</strong>
                      <small>{{ pair.hero.title }}</small>
                    </span>
                    <span class="fit-metrics">
                      <b class="tnum" :class="winClass(pair.wr)">{{ fmtPct(pair.wr) }}</b>
                      <small class="tnum" :class="deltaClass(pair.delta)">{{ fmtDeltaNum(pair.delta) }}</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    class="fit-link"
                    :aria-label="`查看 ${pair.hero.name} 的英雄详情`"
                    v-tip="'查看英雄详情'"
                    @click="navigate('hero', { id: pair.id })"
                  >
                    <AppIcon name="chevronRight" :size="14" :stroke="2.1" />
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section class="build-col" aria-label="加点与出装">
            <template v-if="selectedPair">
              <!-- 选中英雄 -->
              <div class="hero-head panel-card enter-up" style="--i: 1">
                <div class="hero-id">
                  <img class="hero-avatar" :src="iconSrc('champ', selectedPair.id)" alt="" draggable="false" />
                  <div class="hero-copy">
                    <strong>{{ selectedPair.hero.name }}</strong>
                    <span class="hero-roles">{{ selectedPair.hero.roles.join(' · ') }}</span>
                  </div>
                  <button type="button" class="flat-btn hero-link" @click="navigate('hero', { id: selectedPair.id })">
                    查看英雄详情
                    <AppIcon name="chevronRight" :size="13" :stroke="2.2" />
                  </button>
                </div>
                <div class="hero-stats">
                  <div class="stat-tile small">
                    <span>搭配胜率</span>
                    <b class="tnum" :class="winClass(selectedPair.wr)">{{ fmt2(selectedPair.wr) }}<small>%</small></b>
                  </div>
                  <div class="stat-tile small">
                    <span>胜率变化</span>
                    <b class="tnum" :class="deltaClass(selectedPair.delta)">{{ fmtDelta(selectedPair.delta) }}</b>
                  </div>
                  <div class="stat-tile small">
                    <span>登场率</span>
                    <b class="tnum">{{ fmt2(selectedPair.pick) }}<small>%</small></b>
                  </div>
                  <div class="stat-tile small">
                    <span>对局数</span>
                    <b class="tnum">{{ fmtInt(selectedPair.games) }}</b>
                  </div>
                </div>
              </div>

              <!-- 加点与出装读取中 -->
              <template v-if="heroExtraLoading">
                <div class="skeleton-panel sk-line-card"></div>
                <div class="skeleton-panel sk-line-card tall"></div>
              </template>

              <div v-else-if="heroExtraError" class="detail-state panel-card small">
                <strong>加点与出装加载失败</strong>
                <p>{{ heroExtraError }}</p>
                <PressButton variant="solid" class="state-btn" @click="loadExtra(selectedId)">重新加载</PressButton>
              </div>

              <template v-else-if="heroExtra">
                <SkillPlanCard class="enter-up" style="--i: 2" :plans="heroExtra.skills" :limit="2" />

                <div class="build-head enter-up" style="--i: 3">
                  <h2>出装推荐</h2>
                </div>

                <div class="build-grid">
                  <BuildSection class="enter-up" style="--i: 4" title="核心三件套" :rows="cores" />
                  <BuildSection class="enter-up" style="--i: 4" title="鞋子" :rows="shoes" />
                  <BuildSection class="enter-up" style="--i: 5" title="单件装备" :rows="items" />
                  <BuildSection class="enter-up" style="--i: 5" title="出门装备" :rows="starting" />
                  <BuildSection class="wide enter-up" style="--i: 6" title="召唤师技能" kind="spell" :rows="spells" />
                </div>
              </template>
            </template>

            <div v-else-if="!pairsLoading" class="detail-state panel-card">
              <strong>暂无可用英雄</strong>
              <p>这个海克斯没有可用的适配英雄数据。</p>
            </div>
          </section>
        </div>
      </template>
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

/* ---- 头部（与海克斯详情完全同构） ---- */
.guide-head {
  padding: 16px 18px 14px;
  background:
    radial-gradient(460px 180px at 0% 0%, var(--accent-soft), transparent 78%),
    var(--bg-surface);
}

.head-top {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.head-main {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  min-width: 0;
  flex: 1;
}

.aug-tile {
  width: 64px;
  height: 64px;
  flex: none;
  display: grid;
  place-items: center;
  padding: 4px;
  border-radius: var(--radius-inner);
  background: var(--aug-tile-bg);
  border: 1px solid var(--aug-tile-border);
  box-shadow: var(--aug-tile-shadow);
}

.aug-tile img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.head-copy {
  min-width: 0;
  flex: 1;
}

/* 特殊玩法标签（DESIGN.md §1.6 统一 accent tag） */
.accent-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--accent-tag-bg);
  border: 1px solid var(--accent-tag-border);
  color: var(--text-1);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.accent-tag .app-icon {
  color: var(--primary);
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

.aug-desc {
  margin: 7px 0 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.data-cta {
  height: 34px;
  padding: 0 12px 0 10px;
  gap: 5px;
  font-size: 13px;
  flex: none;
}

.head-stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin-top: 14px;
}

/* stat-tile = B 级内嵌块（DESIGN.md §7.1 / §4.1：无描边无阴影、整体居中） */
.stat-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 9px 12px;
  border-radius: var(--radius-inner);
  background: var(--inset-bg);
  border: none;
  box-shadow: none;
  min-width: 0;
}

.stat-tile span {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  text-align: center;
}

.stat-tile b {
  font-size: 17px;
  line-height: 22px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: center;
  max-width: 100%;
}

.stat-tile b small {
  font-size: 12px;
  margin-left: 1px;
  color: var(--text-3);
  font-weight: 600;
}

.stat-tile.small {
  padding: 8px 10px;
}

.stat-tile.small b {
  font-size: 15px;
  line-height: 20px;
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
.stat-tile b.is-pos {
  color: var(--win-text);
}
.stat-tile b.is-neg {
  color: var(--loss-text);
}
.stat-tile b.is-zero {
  color: var(--text-3);
}

/* ---- 工作区 ---- */
.workbench {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.fit-panel {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 24px);
  padding: 16px 12px 10px 18px;
  overflow: hidden;
}

.fit-head {
  padding: 0 4px 10px 2px;
  border-bottom: 1px solid var(--divider);
  flex: none;
}

.fit-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fit-title-row h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
}

/* 计数胶囊中性（DESIGN.md §5.1） */
.count-chip {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}

.fit-filters {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.fit-search {
  flex: 1;
  min-width: 0;
  height: 32px;
}

.fit-clear {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: var(--radius-xs);
  color: var(--text-3);
  flex: none;
}
.fit-clear:hover {
  background: var(--primary-wash);
  color: var(--text-1);
}

.fit-hint {
  display: none;
}

.fit-list {
  flex: 1;
  min-height: 0;
  margin-top: 8px;
  padding-right: 4px;
  /* 底部轻微渐隐，提示列表可继续滚动，避免硬截断 */
  mask-image: linear-gradient(to bottom, #000 calc(100% - 14px), transparent);
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 14px), transparent);
}

.fit-row {
  display: flex;
  align-items: center;
  gap: 2px;
  border-radius: var(--radius-control);
  border-bottom: 1px solid var(--divider);
  transition: background var(--dur-fast) ease-out;
}

.fit-row.is-selected {
  background: var(--row-selected);
  box-shadow: inset 3px 0 0 var(--primary);
  border-bottom-color: transparent;
}

.fit-select {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  height: 46px;
  padding: 0 2px 0 6px;
  text-align: left;
  border-radius: var(--radius-control);
}

.fit-select:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.fit-row:hover .fit-select .fit-copy strong {
  color: var(--text-1);
}

.avatar {
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: var(--radius-xs);
  object-fit: cover;
  border: 1px solid var(--border-pink);
  background: var(--bg-subtle);
}

.fit-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.fit-copy strong {
  font-size: 12.5px;
  line-height: 16px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color var(--dur-fast) ease-out;
}

.fit-row.is-selected .fit-copy strong {
  color: var(--text-1);
  font-weight: 700;
}

.fit-copy small {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fit-metrics {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  flex: none;
}

.fit-metrics b {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-1);
  line-height: 15px;
}

.fit-metrics b.is-high {
  color: var(--win-text);
}
.fit-metrics b.is-low {
  color: var(--loss-text);
}

.fit-metrics small {
  font-size: 12px;
  line-height: 16px;
  font-weight: 600;
  color: var(--text-3);
}
.fit-metrics small.is-pos {
  color: var(--win-text);
}
.fit-metrics small.is-neg {
  color: var(--loss-text);
}

.fit-link {
  width: 26px;
  height: 30px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-xs);
  color: var(--text-3);
  opacity: 0.65;
  transition:
    background var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

.fit-link:hover {
  background: var(--primary-wash);
  color: var(--primary);
  opacity: 1;
}

.fit-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 30px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--text-3);
}
.fit-empty strong {
  font-size: 13px;
  color: var(--text-1);
}
.fit-empty p {
  margin: 0;
}

.mini-btn {
  margin-top: 8px;
  height: 30px !important;
  padding: 0 10px;
  font-size: 12px;
}

.fit-skeleton {
  padding: 0 4px 0 6px;
}

.sk-fit-row {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 46px;
  border-bottom: 1px solid var(--divider);
}

.sk-avatar {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  flex: none;
}

.sk-lines {
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex: 1;
}

.sk-lines i {
  display: block;
  width: 46%;
  height: 9px;
  border-radius: var(--radius-xs);
  background: var(--bg-subtle);
}
.sk-lines i.short {
  width: 30%;
  height: 8px;
}

.sk-num {
  width: 42px;
  height: 10px;
  border-radius: var(--radius-xs);
  background: var(--bg-subtle);
}

/* ---- 右侧：选中英雄 + 加点出装 ---- */
.build-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.hero-head {
  padding: 14px 16px;
}

.hero-id {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.hero-avatar {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: var(--radius-inner);
  object-fit: cover;
  border: 1px solid var(--border-lavender);
}

.hero-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1;
}

.hero-copy strong {
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hero-roles {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hero-link {
  height: 32px;
  padding: 0 10px 0 12px;
  gap: 3px;
  font-size: 12.5px;
  flex: none;
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 12px;
}

.build-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 2px 0;
}

.build-head h2 {
  margin: 0;
  font-size: 14px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
}

.scope-tag,
.build-note {
  display: none;
}

.link-btn {
  color: var(--text-1);
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: var(--primary);
  text-underline-offset: 2px;
}

.build-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.build-grid .wide {
  grid-column: 1 / -1;
}

/* ---- 加载 / 错误 ---- */
.detail-loading {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sk-head {
  height: 166px;
}
.sk-work {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 12px;
}
.sk-fit {
  height: 460px;
}
.sk-build {
  height: 460px;
}
.sk-line-card {
  height: 150px;
}
.sk-line-card.tall {
  height: 360px;
}

.detail-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 50px 16px;
  text-align: center;
}

.detail-state.small {
  padding: 34px 16px;
}

.state-icon {
  width: 50px;
  height: 50px;
  display: grid;
  place-items: center;
  margin-bottom: 6px;
  border-radius: var(--radius-window);
  background: var(--accent-soft);
  border: 1px solid var(--border-pink);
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
  margin-top: 10px;
  height: 34px;
  font-size: 13px;
}

@media (max-width: 1040px) {
  .workbench {
    grid-template-columns: 300px minmax(0, 1fr);
  }
  .head-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .build-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .build-grid .wide {
    grid-column: auto;
  }
}

@media (max-width: 860px) {
  .workbench,
  .sk-work {
    grid-template-columns: minmax(0, 1fr);
  }
  .fit-panel {
    position: static;
    max-height: 360px;
  }
  .head-top {
    flex-wrap: wrap;
  }
  .data-cta {
    margin-left: 78px;
  }
}

@media (max-width: 680px) {
  .hero-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .head-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .hero-id {
    flex-wrap: wrap;
  }
  .hero-link {
    margin-left: 52px;
  }
}
</style>
