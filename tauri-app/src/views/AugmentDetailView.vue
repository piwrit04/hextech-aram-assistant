<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import QualityPill from '../components/ui/QualityPill.vue'
import TierBadge from '../components/ui/TierBadge.vue'
import PressButton from '../components/ui/PressButton.vue'
import PillSegmented from '../components/ui/PillSegmented.vue'
import SelectMenu from '../components/ui/SelectMenu.vue'
import BackButton from '../components/detail/BackButton.vue'
import BackToTop from '../components/ui/BackToTop.vue'
import { useRoute } from '../composables/useRoute'
import { useRankingData, dataVersion } from '../services/rankingData'
import { loadAugmentExtra } from '../services/extrasData'
import { iconSrc } from '../services/icons'
import { fmt2, fmtDelta, fmtInt, winClass, deltaClass } from '../utils/format'
import { matchScore } from '../utils/search'
import { ROLE_OPTIONS } from '../constants/ranking'

const { route, navigate } = useRoute()
const { data, status } = useRankingData()

const augId = computed(() => Number(route.params.id))
const aug = computed(() => (data.value ? data.value.augById.get(augId.value) || null : null))

const extra = shallowRef(null)
const loading = ref(true)
const error = ref('')
const gainFilter = ref('all')
const roleFilter = ref('all')
const query = ref('')
const pageEl = ref(null)
let requestSeq = 0

async function load() {
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  extra.value = null
  gainFilter.value = 'all'
  roleFilter.value = 'all'
  query.value = ''
  try {
    const res = await loadAugmentExtra(augId.value)
    if (seq !== requestSeq) return
    extra.value = res
  } catch (err) {
    if (seq !== requestSeq) return
    error.value = err && err.message ? err.message : '加载失败'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

watch(augId, load, { immediate: true })
watch(dataVersion, () => load())

const GAIN_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'pos', label: '正收益' },
  { value: 'neg', label: '负收益' },
]

// 头部 5 个数据全部取官方详情概览（与海克斯排行同一份数据）
const stats = computed(() => {
  const ov = extra.value?.overview || {}
  const a = aug.value || {}
  return {
    wr: ov.wr ?? a.wr ?? 0,
    delta: ov.reliable ?? a.delta ?? 0,
    pick: ov.pick ?? a.pick ?? 0,
    games: ov.sample ?? a.games ?? 0,
  }
})

const heroPairs = computed(() => {
  if (!extra.value || !data.value) return []
  const list = []
  for (const pair of extra.value.heroes || []) {
    const hero = data.value.heroById.get(pair.id)
    if (hero) list.push({ ...pair, hero })
  }
  return list.sort((a, b) => (a.rank || 999) - (b.rank || 999))
})

const gainSummary = computed(() => {
  const list = heroPairs.value
  return {
    pos: list.filter((p) => p.lift > 0).length,
    neg: list.filter((p) => p.lift < 0).length,
  }
})

const rows = computed(() => {
  const gain = gainFilter.value
  const role = roleFilter.value
  const q = query.value.trim()
  return heroPairs.value.filter((p) => {
    if (gain === 'pos' && !(p.lift > 0)) return false
    if (gain === 'neg' && !(p.lift < 0)) return false
    if (role !== 'all' && !p.hero.roles.includes(role)) return false
    if (q && matchScore(p.hero, q, 'hero') <= 0) return false
    return true
  })
})

function clearFilters() {
  gainFilter.value = 'all'
  roleFilter.value = 'all'
  query.value = ''
}

/* ---- 拿取时机 ---- */
const timingList = computed(() => (extra.value?.timing || []).slice().sort((a, b) => a.stage - b.stage))
const bestStage = computed(() => {
  let best = null
  for (const t of timingList.value) {
    if (best == null || (t.wr || 0) > (best.wr || 0)) best = t
  }
  return best ? best.stage : null
})
function tierKey(letter) {
  const map = { S: 'T0', A: 'T1', B: 'T2', C: 'T3', T0: 'T0', T1: 'T1', T2: 'T2', T3: 'T3', T4: 'T4' }
  return map[String(letter || '').toUpperCase()] || 'T4'
}

function fitLabel(fit) {
  if (fit === 1) return '强适配'
  if (fit === 2) return '适配'
  if (fit === 3) return '弱适配'
  return '适配'
}
function fitClass(fit) {
  if (fit === 1) return 'is-strong'
  if (fit === 3) return 'is-weak'
  return ''
}

/* ---- 同选联动 / 对阵关系 ---- */
function withAug(list) {
  return (list || [])
    .map((r) => ({ ...r, aug: data.value?.augById.get(r.id) || null }))
    .filter((r) => r.aug)
}
// 同选联动只展示共同场次 ≥ 500 的组合，对阵关系 ≥ 1000 场（与抓取脚本同一门槛）
const synergyPos = computed(() => withAug(extra.value?.synergy?.positive).filter((r) => (r.sample || 0) >= 500))
const synergyNeg = computed(() => withAug(extra.value?.synergy?.negative).filter((r) => (r.sample || 0) >= 500))
const confrontRows = computed(() => withAug(extra.value?.confront).filter((r) => (r.sample || 0) >= 1000))
</script>

<template>
  <main ref="pageEl" class="page-view scroll-area augment-detail">
    <div class="detail-wrap">
      <BackButton label="返回海克斯排行" fallback="augments" />

      <!-- 数据未就绪 -->
      <template v-if="!aug && status !== 'ready'">
        <div class="skeleton-panel sk-head"></div>
        <div class="skeleton-panel sk-list"></div>
      </template>

      <div v-else-if="!aug" class="detail-state panel-card">
        <span class="state-icon"><AppIcon name="info" :size="22" /></span>
        <strong>没有找到这个海克斯</strong>
        <p>海克斯编号 #{{ augId }}，数据版本 {{ data?.meta?.patch || '—' }}</p>
        <PressButton variant="solid" class="state-btn" @click="navigate('augments')">回到海克斯排行</PressButton>
      </div>

      <template v-else>
        <!-- 头部：海克斯专版（官方详情数据，按我们的样式呈现） -->
        <section class="aug-head panel-card enter-up" style="--i: 0">
          <div class="head-top">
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
                <TierBadge :tier="aug.tier" kind="海克斯梯度" />
              </div>
              <p class="aug-desc">{{ aug.desc }}</p>
            </div>
          </div>

          <div class="head-stats">
            <div class="stat-tile">
              <span>海克斯排名</span>
              <b class="tnum">{{ aug.wrRank ? `第 ${aug.wrRank} 名` : '—' }}</b>
            </div>
            <div class="stat-tile">
              <span>全局胜率</span>
              <b class="tnum" :class="winClass(stats.wr)">{{ fmt2(stats.wr) }}<small>%</small></b>
            </div>
            <div class="stat-tile">
              <span>可靠收益</span>
              <b class="tnum" :class="deltaClass(stats.delta)">{{ fmtDelta(stats.delta) }}</b>
            </div>
            <div class="stat-tile">
              <span>登场率</span>
              <b class="tnum">{{ fmt2(stats.pick) }}<small>%</small></b>
            </div>
            <div class="stat-tile">
              <span>对局数</span>
              <b class="tnum">{{ fmtInt(stats.games) }}</b>
            </div>
          </div>
        </section>

        <!-- 适配英雄 -->
        <section class="sec panel-card enter-up" style="--i: 1">
          <header class="sec-head">
            <div class="sec-title">
              <h2>适配英雄</h2>
              <span v-if="extra">
                共 {{ heroPairs.length }} 位 · 正收益 {{ gainSummary.pos }} / 负收益 {{ gainSummary.neg }}
              </span>
              <span v-else>正在读取适配数据…</span>
            </div>
            <div v-if="extra" class="sec-controls">
              <PillSegmented
                v-model="gainFilter"
                raised
                class="gain-seg"
                item-class="gain-opt"
                :options="GAIN_OPTIONS"
                aria-label="按胜率收益筛选"
              />
              <SelectMenu v-model="roleFilter" :options="ROLE_OPTIONS" icon="filter" aria-label="按定位筛选" />
              <label class="search-field hero-search">
                <AppIcon name="search" :size="14" :stroke="2" />
                <input
                  v-model="query"
                  type="text"
                  placeholder="搜索英雄 / 称号 / 定位"
                  autocomplete="off"
                  spellcheck="false"
                  aria-label="搜索适配英雄"
                />
              </label>
            </div>
          </header>

          <div v-if="loading" class="hc-skeleton" aria-hidden="true">
            <div v-for="n in 8" :key="n" class="sk-row">
              <span class="sk-avatar"></span>
              <span class="sk-lines"><i class="w46"></i><i class="w28"></i></span>
              <span class="sk-num"></span>
              <span class="sk-num sm"></span>
            </div>
          </div>

          <div v-else-if="error" class="hc-error">
            <p>{{ error }}</p>
            <PressButton variant="solid" class="state-btn" @click="load">重新加载</PressButton>
          </div>

          <template v-else>
            <div class="pair-thead pr-grid">
              <span class="c-center">排名</span>
              <span>英雄</span>
              <span class="c-center">定位</span>
              <span class="c-center">组合胜率</span>
              <span class="c-center">胜率提升</span>
              <span class="c-center">适配</span>
              <span class="c-center">对局数</span>
              <span aria-hidden="true"></span>
            </div>
            <div v-if="rows.length" class="pair-list">
              <button
                v-for="row in rows"
                :key="row.id"
                type="button"
                class="pair-row pr-grid"
                @click="navigate('hero', { id: row.id })"
              >
                <span class="c-center">
                  <span class="rank-num tnum" :class="{ 'is-top': row.rank <= 3 }">{{ row.rank }}</span>
                </span>
                <span class="hero-cell">
                  <img class="avatar" :src="iconSrc('champ', row.id)" alt="" loading="lazy" decoding="async" draggable="false" />
                  <span class="hero-lines">
                    <span class="hero-name">{{ row.hero.name }}</span>
                    <span class="hero-sub">{{ row.hero.title }}</span>
                  </span>
                </span>
                <span class="role-cell c-center">{{ row.hero.roles.join(' · ') }}</span>
                <span class="c-center">
                  <b class="val tnum" :class="winClass(row.wr)">{{ fmt2(row.wr) }}<small>%</small></b>
                </span>
                <span class="c-center">
                  <b class="val tnum" :class="deltaClass(row.lift)">{{ fmtDelta(row.lift) }}</b>
                </span>
                <span class="c-center">
                  <span class="fit" :class="fitClass(row.fit)">{{ fitLabel(row.fit) }}</span>
                </span>
                <span class="c-center games tnum">{{ fmtInt(row.sample) }}</span>
                <span class="arrow-cell"><AppIcon name="chevronRight" :size="15" :stroke="2" /></span>
              </button>
            </div>
            <div v-else class="inline-empty">
              <p>没有找到匹配的英雄，换个关键词或筛选条件试试。</p>
              <button type="button" class="flat-btn" @click="clearFilters">清除筛选</button>
            </div>
          </template>
        </section>

        <!-- 拿取时机 -->
        <section v-if="extra && timingList.length" class="sec panel-card enter-up" style="--i: 2">
          <header class="sec-head">
            <div class="sec-title">
              <h2>拿取时机</h2>
              <span>按强化符文选择轮次统计，轮次越靠前拿到越强</span>
            </div>
          </header>
          <div class="timing-grid">
            <div
              v-for="t in timingList"
              :key="t.stage"
              class="timing-card inset-block"
              :class="{ 'is-best': t.stage === bestStage }"
            >
              <div class="timing-top">
                <span class="timing-round">第 {{ t.stage }} 轮</span>
                <span class="timing-badge" :class="{ 'is-best': t.stage === bestStage }">
                  {{ t.stage === bestStage ? '最佳时机' : t.recommend || '推荐' }}
                </span>
              </div>
              <b class="timing-wr tnum" :class="winClass(t.wr)">{{ fmt2(t.wr) }}<small>%</small></b>
              <span class="timing-cap">分组胜率</span>
              <div class="timing-rows">
                <div class="timing-row">
                  <span>可靠收益</span>
                  <b class="tnum" :class="deltaClass(t.reliable)">{{ fmtDelta(t.reliable) }}</b>
                </div>
                <div class="timing-row">
                  <span>登场率</span>
                  <b class="tnum">{{ fmt2(t.pick) }}<small>%</small></b>
                </div>
                <div class="timing-row">
                  <span>推荐层级</span>
                  <b class="tier-cell"><TierBadge :tier="tierKey(t.tier)" kind="推荐层级" /></b>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 同选联动 -->
        <section v-if="extra" class="sec panel-card enter-up" style="--i: 3">
          <header class="sec-head">
            <div class="sec-title">
              <h2>同选联动</h2>
              <span>同场样本 ≥ 500 场的组合，按胜率变化排序</span>
            </div>
          </header>
          <div class="synergy-grid">
            <div class="syn-col">
              <div class="syn-head">
                <span class="syn-dot is-pos"></span>
                <h3>正向联动</h3>
                <span class="syn-count">同场 ≥ 500 场的前 {{ synergyPos.length }} 组</span>
              </div>
              <div v-if="synergyPos.length" class="syn-list">
                <div class="syn-row syn-labels" aria-hidden="true">
                  <span></span><span>海克斯</span><span>差额</span><span>胜率</span><span>场次</span>
                </div>
                <button
                  v-for="r in synergyPos"
                  :key="r.id"
                  type="button"
                  class="syn-row"
                  @click="navigate('augment', { id: r.id })"
                >
                  <span class="aug-icon sm">
                    <img :src="iconSrc('aug', r.id)" alt="" loading="lazy" draggable="false" />
                  </span>
                  <span class="syn-name">{{ r.aug.name }}</span>
                  <b class="syn-delta tnum is-pos">{{ fmtDelta(r.lift) }}</b>
                  <span class="syn-wr tnum">{{ fmt2(r.wr) }}%</span>
                  <span class="syn-sample tnum">{{ fmtInt(r.sample) }} 场</span>
                </button>
              </div>
              <p v-else class="empty-note">暂无正向联动数据</p>
            </div>
            <div class="syn-col">
              <div class="syn-head">
                <span class="syn-dot is-neg"></span>
                <h3>负向联动</h3>
                <span class="syn-count">同场 ≥ 500 场的前 {{ synergyNeg.length }} 组</span>
              </div>
              <div v-if="synergyNeg.length" class="syn-list">
                <div class="syn-row syn-labels" aria-hidden="true">
                  <span></span><span>海克斯</span><span>差额</span><span>胜率</span><span>场次</span>
                </div>
                <button
                  v-for="r in synergyNeg"
                  :key="r.id"
                  type="button"
                  class="syn-row"
                  @click="navigate('augment', { id: r.id })"
                >
                  <span class="aug-icon sm">
                    <img :src="iconSrc('aug', r.id)" alt="" loading="lazy" draggable="false" />
                  </span>
                  <span class="syn-name">{{ r.aug.name }}</span>
                  <b class="syn-delta tnum is-neg">{{ fmtDelta(r.lift) }}</b>
                  <span class="syn-wr tnum">{{ fmt2(r.wr) }}%</span>
                  <span class="syn-sample tnum">{{ fmtInt(r.sample) }} 场</span>
                </button>
              </div>
              <p v-else class="empty-note">暂无负向联动数据</p>
            </div>
          </div>
        </section>

        <!-- 对阵关系 -->
        <section v-if="extra" class="sec panel-card enter-up" style="--i: 4">
          <header class="sec-head">
            <div class="sec-title">
              <h2>对阵关系</h2>
              <span>同场样本 ≥ 1000 场，胜率被明显压制的海克斯</span>
            </div>
          </header>
          <div v-if="confrontRows.length" class="confront-list">
            <div class="syn-row confront-row syn-labels" aria-hidden="true">
              <span></span><span>海克斯</span><span>状态</span><span>差额</span><span>胜率</span><span>场次</span>
            </div>
            <button
              v-for="r in confrontRows"
              :key="r.id"
              type="button"
              class="syn-row confront-row"
              @click="navigate('augment', { id: r.id })"
            >
              <span class="aug-icon sm">
                <img :src="iconSrc('aug', r.id)" alt="" loading="lazy" draggable="false" />
              </span>
              <span class="syn-name">{{ r.aug.name }}</span>
              <span class="confront-label">{{ r.label || '对阵劣势' }}</span>
              <b class="syn-delta tnum" :class="deltaClass(r.lift)">{{ fmtDelta(r.lift) }}</b>
              <span class="syn-wr tnum">{{ fmt2(r.wr) }}%</span>
              <span class="syn-sample tnum">{{ fmtInt(r.sample) }} 场</span>
            </button>
          </div>
          <p v-else class="empty-note">这个海克斯暂无足够的对阵样本</p>
        </section>
      </template>
    </div>

    <BackToTop :get-scroller="() => pageEl" />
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
.aug-head {
  padding: 16px 18px 14px;
  background:
    radial-gradient(460px 180px at 0% 0%, var(--accent-soft), transparent 78%),
    var(--bg-surface);
}

.head-top {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  min-width: 0;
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
  display: block;
}

.head-copy {
  min-width: 0;
  flex: 1;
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
  line-height: 21px;
  color: var(--text-2);
}

.head-stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin-top: 14px;
}

/* B 级内嵌块 */
.stat-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 9px 12px;
  border-radius: var(--radius-inner);
  background: var(--inset-bg);
  min-width: 0;
}

.stat-tile span {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
}

.stat-tile b {
  font-size: 17px;
  line-height: 22px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.stat-tile b small {
  font-size: 12px;
  font-weight: 600;
  margin-left: 1px;
  color: var(--text-3);
}

.stat-tile b.is-high,
.stat-tile b.is-pos {
  color: var(--win-text);
}
.stat-tile b.is-low,
.stat-tile b.is-neg {
  color: var(--loss-text);
}
.stat-tile b.is-zero {
  color: var(--text-3);
}

/* ---- 通用区块 ---- */
.sec {
  padding: 15px 18px 14px;
}

.sec-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.sec-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex: 1 1 260px;
}

.sec-title h2 {
  margin: 0;
  font-size: 15px;
  line-height: 22px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.sec-title span {
  font-size: 12px;
  line-height: 18px;
  color: var(--text-3);
  min-width: 0;
}

.sec-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.hero-search {
  width: 220px;
  height: 32px;
}

.gain-seg {
  flex: none;
}

.gain-seg :deep(.gain-opt) {
  padding: 0 10px;
  font-size: 12px;
}

/* ---- 适配英雄表格 ---- */
.pr-grid {
  display: grid;
  grid-template-columns: 44px minmax(170px, 1.25fr) 104px 92px 92px 76px 88px 22px;
  align-items: center;
  column-gap: 8px;
}

.pair-thead {
  height: 32px;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  letter-spacing: 0.02em;
  border-bottom: 1px solid var(--border-pink);
  /* 长表滚动时表头吸顶，滚到中段仍能看懂每一列 */
  position: sticky;
  top: 0;
  z-index: 6;
  background: var(--bg-surface);
}

.c-center {
  display: flex;
  justify-content: center;
}

.pair-list {
  display: flex;
  flex-direction: column;
}

.pair-row {
  position: relative;
  width: 100%;
  height: 48px;
  padding: 0 8px;
  text-align: left;
  border-bottom: 1px solid var(--table-divider);
  background: transparent;
  transition: background var(--dur-fast) ease-out;
}

.pair-row:last-child {
  border-bottom-color: transparent;
}

.pair-row:hover {
  background: var(--row-hover);
}

.pair-row:focus-visible {
  outline: none;
  background: var(--row-hover);
  box-shadow: inset 0 0 0 2px var(--accent);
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
}

.rank-num.is-top {
  color: var(--rank-gold);
  font-weight: 800;
}

.hero-cell {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.avatar {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: var(--radius-xs);
  object-fit: cover;
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
}

.hero-lines {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.hero-name {
  font-size: 13px;
  line-height: 17px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hero-sub {
  font-size: 11.5px;
  line-height: 15px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.role-cell {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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

.fit {
  font-size: 12px;
  line-height: 1;
  font-weight: 600;
  color: var(--text-2);
  white-space: nowrap;
}

.fit.is-strong {
  color: var(--win-text);
}

.fit.is-weak {
  color: var(--text-3);
}

.games {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
  white-space: nowrap;
}

.arrow-cell {
  display: flex;
  justify-content: center;
  color: var(--text-3);
  opacity: 0.65;
}

.pair-row:hover .arrow-cell {
  color: var(--primary);
  opacity: 1;
}

.inline-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 30px 0 22px;
  color: var(--text-3);
  font-size: 13px;
}

.inline-empty p {
  margin: 0;
}

/* ---- 骨架 / 错误 ---- */
.hc-skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 8px 8px 4px;
}

.sk-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sk-avatar {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-xs);
  background: var(--bg-subtle);
  flex: none;
}

.sk-lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sk-lines i {
  display: block;
  height: 8px;
  border-radius: var(--radius-xs);
  background: var(--bg-subtle);
}

.sk-lines .w46 {
  width: 46%;
}
.sk-lines .w28 {
  width: 28%;
}

.sk-num {
  width: 50px;
  height: 10px;
  border-radius: var(--radius-xs);
  background: var(--bg-subtle);
}
.sk-num.sm {
  width: 36px;
}

.hc-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 28px 0;
  color: var(--text-3);
  font-size: 13px;
}

.state-btn {
  height: 34px !important;
  font-size: 13px;
  font-weight: 600;
}

/* ---- 拿取时机 ---- */
.timing-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(176px, 1fr));
  gap: 8px;
}

.timing-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 14px 10px;
  border-radius: var(--radius-inner);
  background: var(--inset-bg);
  border: 1px solid transparent;
  min-width: 0;
}

.timing-card.is-best {
  border-color: var(--border-pink-strong);
  background: var(--accent-tag-bg);
}

.timing-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 6px;
}

.timing-round {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
}

.timing-badge {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: var(--radius-pill);
  background: var(--chip-bg);
  color: var(--text-3);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.timing-badge.is-best {
  background: var(--highlight);
  color: var(--on-primary);
}

.timing-wr {
  font-size: 22px;
  line-height: 26px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.timing-wr small {
  font-size: 12px;
  font-weight: 600;
  margin-left: 1px;
  color: var(--text-3);
}

.timing-wr.is-high {
  color: var(--win-text);
}
.timing-wr.is-low {
  color: var(--loss-text);
}
.timing-wr.is-high small,
.timing-wr.is-low small {
  color: inherit;
  opacity: 0.72;
}

.timing-cap {
  font-size: 11.5px;
  color: var(--text-3);
  margin-bottom: 8px;
}

.timing-rows {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 8px;
  border-top: 1px solid var(--divider);
}

.timing-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 26px;
  font-size: 12px;
  color: var(--text-3);
}

.timing-row b {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.timing-row b small {
  font-size: 11px;
  color: var(--text-3);
  margin-left: 1px;
}

.timing-row b.is-pos {
  color: var(--win-text);
}
.timing-row b.is-neg {
  color: var(--loss-text);
}
.timing-row b.is-zero {
  color: var(--text-3);
}

.tier-cell {
  display: inline-flex;
  align-items: center;
}

/* ---- 同选联动 / 对阵关系 ---- */
.synergy-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}

.syn-col {
  min-width: 0;
}

.syn-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.syn-head h3 {
  margin: 0;
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.syn-dot {
  width: 7px;
  height: 7px;
  border-radius: var(--radius-pill);
  flex: none;
}
.syn-dot.is-pos {
  background: var(--win);
}
.syn-dot.is-neg {
  background: var(--loss);
}

.syn-count {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.syn-list,
.confront-list {
  display: flex;
  flex-direction: column;
}

.syn-labels {
  height: 26px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-3);
  border-bottom: 1px solid var(--border-pink);
  cursor: default;
  pointer-events: none;
}

.syn-labels:hover {
  background: transparent;
}

.syn-labels span:nth-child(n + 3) {
  text-align: right;
}

.syn-labels span:nth-child(2) {
  text-align: left;
}

.syn-row {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) 72px 64px 76px;
  align-items: center;
  column-gap: 8px;
  height: 38px;
  padding: 0 6px;
  text-align: left;
  border-bottom: 1px solid var(--table-divider);
  background: transparent;
  border-radius: var(--radius-xs);
  transition: background var(--dur-fast) ease-out;
}

.syn-row:last-child {
  border-bottom-color: transparent;
}

.syn-row:hover {
  background: var(--row-hover);
}

.syn-row:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--accent);
}

.syn-name {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.syn-delta {
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1;
  text-align: right;
  white-space: nowrap;
}
.syn-delta.is-pos {
  color: var(--win-text);
}
.syn-delta.is-neg {
  color: var(--loss-text);
}

.syn-wr,
.syn-sample {
  font-size: 12px;
  color: var(--text-2);
  text-align: right;
  white-space: nowrap;
}

.syn-sample {
  color: var(--text-3);
}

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
  width: 26px;
  height: 26px;
  padding: 3px;
  border-radius: var(--radius-xs);
}

.confront-row {
  grid-template-columns: 26px minmax(0, 1fr) 92px 72px 64px 76px;
}

.confront-label {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.confront-row.syn-labels span:nth-child(3) {
  text-align: left;
}

.empty-note {
  margin: 0;
  padding: 12px 2px 6px;
  font-size: 12.5px;
  color: var(--text-3);
}

@media (max-width: 1080px) {
  .timing-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .synergy-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 860px) {
  .head-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .pr-grid {
    grid-template-columns: 40px minmax(140px, 1.2fr) 88px 84px 84px 20px;
  }
  .pr-grid > :nth-child(3),
  .pr-grid > :nth-child(6),
  .pr-grid > :nth-child(7) {
    display: none;
  }
  .hero-search {
    width: 100%;
  }
}
</style>
