<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import QualityPill from '../components/ui/QualityPill.vue'
import TierBadge from '../components/ui/TierBadge.vue'
import PressButton from '../components/ui/PressButton.vue'
import BackButton from '../components/detail/BackButton.vue'
import BackToTop from '../components/ui/BackToTop.vue'
import ScrollList from '../components/ui/ScrollList.vue'
import { useRoute } from '../composables/useRoute'
import { useRankingData, dataVersion } from '../services/rankingData'
import { loadAugmentExtra } from '../services/extrasData'
import { iconSrc } from '../services/icons'
import { fmt2, fmtDelta, fmtInt, winClass, deltaClass } from '../utils/format'
import { matchScore } from '../utils/search'

const { route, navigate } = useRoute()
const { data, status } = useRankingData()

const augId = computed(() => Number(route.params.id))
const aug = computed(() => (data.value ? data.value.augById.get(augId.value) || null : null))

const extra = shallowRef(null)
const loading = ref(true)
const error = ref('')
const query = ref('')
const pageEl = ref(null)
let requestSeq = 0

async function load() {
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  extra.value = null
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
  return list
})

// 适配英雄拆成左右两栏：左栏正收益（胜率提升从高到低），右栏负收益（从低到高，最差在前）
// 两栏共用一个搜索关键词；定位不再单独占列（窄栏优先保住英雄名与两项核心数值）
function filterByQuery(list) {
  const q = query.value.trim()
  return q ? list.filter((p) => matchScore(p.hero, q, 'hero') > 0) : list
}
const posPairs = computed(() =>
  filterByQuery(heroPairs.value)
    .filter((p) => p.lift > 0)
    .sort((a, b) => (b.lift || 0) - (a.lift || 0) || (a.rank || 999) - (b.rank || 999)),
)
const negPairs = computed(() =>
  filterByQuery(heroPairs.value)
    .filter((p) => p.lift < 0)
    .sort((a, b) => (a.lift || 0) - (b.lift || 0) || (a.rank || 999) - (b.rank || 999)),
)

const hasQuery = computed(() => query.value.trim().length > 0)

// 左右两栏的渲染配置：正收益在前（按提升从高到低），负收益在后（最差在前）；两栏排名样式一致
const fitCols = computed(() => [
  {
    key: 'pos',
    title: '正收益',
    dot: 'is-pos',
    rows: posPairs.value,
    empty: hasQuery.value ? '没有匹配的英雄' : '暂无正收益英雄',
  },
  {
    key: 'neg',
    title: '负收益',
    dot: 'is-neg',
    rows: negPairs.value,
    empty: hasQuery.value ? '没有匹配的英雄' : '暂无负收益英雄',
  },
])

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
// 对阵关系是同一个列表分两列展示：用同一个滚动容器一起滚；
// 条数对半分，左边取向上取整（11 条 → 左 6 右 5），每列最高显示 5 行，所以左列第 6 条需要滚动才能看到
const confrontSplit = computed(() => {
  const list = confrontRows.value
  if (!list.length) return { left: [], right: [] }
  const half = Math.ceil(list.length / 2)
  return { left: list.slice(0, half), right: list.slice(half) }
})
const confCols = computed(() => {
  const { left, right } = confrontSplit.value
  if (!left.length) return []
  return right.length ? [left, right] : [left]
})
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

        <!-- 适配英雄：左右两栏（正收益 / 负收益），淡分割线分隔，各自内置滚动（最高 5 行） -->
        <section class="sec panel-card enter-up" style="--i: 1">
          <header class="sec-head">
            <div class="sec-title">
              <h2>适配英雄</h2>
            </div>
            <div v-if="extra" class="sec-controls">
              <label class="search-field hero-search">
                <AppIcon name="search" :size="14" :stroke="2" />
                <input
                  v-model="query"
                  type="text"
                  placeholder="搜索英雄、称号或定位"
                  autocomplete="off"
                  spellcheck="false"
                  aria-label="搜索适配英雄"
                />
                <button v-if="query" type="button" class="search-clear" aria-label="清空搜索" @click="query = ''">
                  <AppIcon name="x" :size="12" :stroke="2.2" />
                </button>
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

          <div v-else class="duo duo-fit">
            <div v-for="col in fitCols" :key="col.key" class="duo-col">
              <div class="fit-col-head">
                <span class="syn-dot" :class="col.dot"></span>
                <h3>{{ col.title }}</h3>
                <span class="fit-col-count tnum">{{ col.rows.length }} 位</span>
              </div>
              <ScrollList :total="col.rows.length" :limit="5" :row-height="48" :label="col.title + '适配英雄'">
                <template #head>
                  <div class="pair-thead fit-grid-row">
                    <span class="c-center">排名</span>
                    <span>英雄</span>
                    <span class="c-center">组合胜率</span>
                    <span class="c-center">胜率提升</span>
                    <span class="c-center">适配</span>
                    <span aria-hidden="true"></span>
                  </div>
                </template>
                <button
                  v-for="(row, i) in col.rows"
                  :key="row.id"
                  type="button"
                  class="pair-row fit-grid-row"
                  @click="navigate('hero', { id: row.id })"
                >
                  <span class="c-center">
                    <span class="rank-num tnum" :class="{ 'is-top': i < 3 }">{{ i + 1 }}</span>
                  </span>
                  <span class="hero-cell">
                    <img class="avatar" :src="iconSrc('champ', row.id)" alt="" loading="lazy" decoding="async" draggable="false" />
                    <span class="hero-lines">
                      <span class="hero-name">{{ row.hero.name }}</span>
                      <span class="hero-sub">{{ row.hero.title }}</span>
                    </span>
                  </span>
                  <span class="c-center">
                    <b class="val tnum" :class="winClass(row.wr)">{{ fmt2(row.wr) }}<small>%</small></b>
                  </span>
                  <span class="c-center">
                    <b class="val tnum" :class="deltaClass(row.lift)">{{ fmtDelta(row.lift) }}</b>
                  </span>
                  <span class="c-center">
                    <span class="fit" :class="fitClass(row.fit)">{{ fitLabel(row.fit) }}</span>
                  </span>
                  <span class="arrow-cell"><AppIcon name="chevronRight" :size="15" :stroke="2" /></span>
                </button>
                <p v-if="!col.rows.length" class="col-empty">{{ col.empty }}</p>
              </ScrollList>
            </div>
          </div>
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

        <!-- 同选联动：正向 / 负向双列，淡分割线分隔，各列内置滚动（最高 5 行）；每栏带排名序号 -->
        <section v-if="extra" class="sec panel-card enter-up" style="--i: 3">
          <header class="sec-head">
            <div class="sec-title">
              <h2>同选联动</h2>
              <button
                type="button"
                class="help-tip"
                aria-label="同选联动说明：同场样本 ≥ 500 场的组合，按胜率变化排序"
                v-tip="'同场样本 ≥ 500 场的组合，按胜率变化排序'"
              >
                <AppIcon name="help" :size="14" :stroke="1.9" />
              </button>
            </div>
          </header>
          <div class="duo duo-syn">
            <div class="duo-col">
              <div class="syn-head">
                <span class="syn-dot is-pos"></span>
                <h3>正向联动</h3>
                <span class="syn-count">共 {{ synergyPos.length }} 组</span>
              </div>
              <ScrollList v-if="synergyPos.length" :total="synergyPos.length" :limit="5" :row-height="38" label="正向联动列表">
                <template #head>
                  <div class="syn-row syn-labels" aria-hidden="true">
                    <span class="c-center">排名</span>
                    <span>海克斯</span>
                    <span class="c-center">差额</span>
                    <span class="c-center">胜率</span>
                    <span class="c-center">场次</span>
                  </div>
                </template>
                <button
                  v-for="(r, i) in synergyPos"
                  :key="r.id"
                  type="button"
                  class="syn-row"
                  @click="navigate('augment', { id: r.id })"
                >
                  <span class="c-center"><span class="rank-num tnum" :class="{ 'is-top': i < 3 }">{{ i + 1 }}</span></span>
                  <span class="syn-aug">
                    <span class="aug-icon sm">
                      <img :src="iconSrc('aug', r.id)" alt="" loading="lazy" draggable="false" />
                    </span>
                    <span class="syn-name">{{ r.aug.name }}</span>
                  </span>
                  <span class="c-center"><b class="syn-delta tnum is-pos">{{ fmtDelta(r.lift) }}</b></span>
                  <span class="c-center"><span class="syn-wr tnum" :class="winClass(r.wr)">{{ fmt2(r.wr) }}%</span></span>
                  <span class="c-center"><span class="syn-sample tnum">{{ fmtInt(r.sample) }}</span></span>
                </button>
              </ScrollList>
              <p v-else class="empty-note">暂无正向联动数据</p>
            </div>
            <div class="duo-col">
              <div class="syn-head">
                <span class="syn-dot is-neg"></span>
                <h3>负向联动</h3>
                <span class="syn-count">共 {{ synergyNeg.length }} 组</span>
              </div>
              <ScrollList v-if="synergyNeg.length" :total="synergyNeg.length" :limit="5" :row-height="38" label="负向联动列表">
                <template #head>
                  <div class="syn-row syn-labels" aria-hidden="true">
                    <span class="c-center">排名</span>
                    <span>海克斯</span>
                    <span class="c-center">差额</span>
                    <span class="c-center">胜率</span>
                    <span class="c-center">场次</span>
                  </div>
                </template>
                <button
                  v-for="(r, i) in synergyNeg"
                  :key="r.id"
                  type="button"
                  class="syn-row"
                  @click="navigate('augment', { id: r.id })"
                >
                  <span class="c-center"><span class="rank-num tnum" :class="{ 'is-top': i < 3 }">{{ i + 1 }}</span></span>
                  <span class="syn-aug">
                    <span class="aug-icon sm">
                      <img :src="iconSrc('aug', r.id)" alt="" loading="lazy" draggable="false" />
                    </span>
                    <span class="syn-name">{{ r.aug.name }}</span>
                  </span>
                  <span class="c-center"><b class="syn-delta tnum is-neg">{{ fmtDelta(r.lift) }}</b></span>
                  <span class="c-center"><span class="syn-wr tnum" :class="winClass(r.wr)">{{ fmt2(r.wr) }}%</span></span>
                  <span class="c-center"><span class="syn-sample tnum">{{ fmtInt(r.sample) }}</span></span>
                </button>
              </ScrollList>
              <p v-else class="empty-note">暂无负向联动数据</p>
            </div>
          </div>
        </section>

        <!-- 对阵关系：同一个列表分两列（左列放满 5 条后余下进右列），共用一个滚动容器一起滚；状态列已去掉 -->
        <section v-if="extra" class="sec panel-card enter-up" style="--i: 4">
          <header class="sec-head">
            <div class="sec-title">
              <h2>对阵关系</h2>
              <span class="sec-count tnum">共 {{ confrontRows.length }} 条</span>
              <button
                type="button"
                class="help-tip"
                aria-label="对阵关系说明：同场样本 ≥ 1000 场，胜率被明显压制的海克斯"
                v-tip="'同场样本 ≥ 1000 场，胜率被明显压制的海克斯'"
              >
                <AppIcon name="help" :size="14" :stroke="1.9" />
              </button>
            </div>
          </header>
          <ScrollList
            v-if="confrontRows.length"
            :total="confrontRows.length"
            :limit="5"
            :row-height="38"
            label="对阵关系列表"
          >
            <template #head>
              <div class="duo" :class="{ 'is-single': confCols.length === 1 }">
                <div v-for="(col, ci) in confCols" :key="ci" class="duo-col">
                  <div class="syn-row confront-row syn-labels" aria-hidden="true">
                    <span class="c-center">排名</span>
                    <span>海克斯</span>
                    <span class="c-center">差额</span>
                    <span class="c-center">胜率</span>
                    <span class="c-center">场次</span>
                  </div>
                </div>
              </div>
            </template>
            <div class="duo" :class="{ 'is-single': confCols.length === 1 }">
              <div v-for="(col, ci) in confCols" :key="ci" class="duo-col">
                <button
                  v-for="(r, i) in col"
                  :key="r.id"
                  type="button"
                  class="syn-row confront-row"
                  @click="navigate('augment', { id: r.id })"
                >
                  <span class="c-center">
                    <span class="rank-num tnum" :class="{ 'is-top': ci === 0 && i < 3 }">{{ (ci === 0 ? 0 : confCols[0].length) + i + 1 }}</span>
                  </span>
                  <span class="syn-aug">
                    <span class="aug-icon sm">
                      <img :src="iconSrc('aug', r.id)" alt="" loading="lazy" draggable="false" />
                    </span>
                    <span class="syn-name">{{ r.aug.name }}</span>
                  </span>
                  <span class="c-center">
                    <b class="syn-delta tnum" :class="deltaClass(r.lift)">{{ fmtDelta(r.lift) }}</b>
                  </span>
                  <span class="c-center"><span class="syn-wr tnum" :class="winClass(r.wr)">{{ fmt2(r.wr) }}%</span></span>
                  <span class="c-center"><span class="syn-sample tnum">{{ fmtInt(r.sample) }}</span></span>
                </button>
              </div>
            </div>
          </ScrollList>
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
/* 百分号跟随数字一起染色（只降低一点不透明度，不再用灰色） */
.stat-tile b.is-high small,
.stat-tile b.is-pos small,
.stat-tile b.is-low small,
.stat-tile b.is-neg small {
  color: inherit;
  opacity: 0.72;
}
.stat-tile b.is-zero {
  color: var(--text-3);
}

/* ---- 通用区块 ---- */
.sec {
  padding: 16px 18px 14px;
}

.sec-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

/* 标题始终贴卡片左上角 (18px, 16px)：标题自身顶对齐，不随右侧 32px 搜索框在行内居中而上下浮动 */
.sec-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex: 1 1 260px;
  align-self: flex-start;
}

.sec-title h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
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
}

/* ---- 双栏通用：淡分割线分隔左右两栏（无独立卡片底、无阴影），适配英雄 / 同选联动 / 对阵关系三处统一 ---- */
.duo {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
}

.duo.is-single {
  grid-template-columns: minmax(0, 1fr);
}

/* 第二栏的分割线用伪元素画：横向位置不变（栏左缘），起点从表头开始（--duo-divider-top 为栏头高度） */
.duo-fit {
  --duo-divider-top: 26px;
}

.duo-syn {
  --duo-divider-top: 24px;
}

.duo-col {
  position: relative;
  min-width: 0;
  padding: 0 16px;
}

.duo-col:first-child {
  padding-left: 0;
}

.duo-col:last-child {
  padding-right: 0;
}

.duo-col + .duo-col::before {
  content: '';
  position: absolute;
  left: 0;
  top: var(--duo-divider-top, 0px);
  bottom: 0;
  width: 1px;
  background: var(--divider);
}

.duo.is-single .duo-col {
  padding: 0;
}

.duo.is-single .duo-col::before {
  display: none;
}

.fit-col-head {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 2px 6px;
}

.fit-col-head h3 + .fit-col-count,
.syn-head h3 + .syn-count {
  /* 计数紧跟在「正收益 / 负收益 / 正向联动 / 负向联动」标题后面 */
  margin-left: 0;
}

.sec-count {
  font-weight: 600;
  color: var(--text-2);
}

/* 区块说明收进问号图标，hover / 键盘聚焦由 v-tip 弹出说明气泡 */
.help-tip {
  align-self: center;
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  margin-left: -2px;
  border-radius: var(--radius-pill);
  color: var(--text-3);
  transition:
    background-color var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

.help-tip:hover,
.help-tip:focus-visible {
  background: var(--primary-wash);
  color: var(--primary);
}

.fit-col-head h3 {
  margin: 0;
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.fit-col-count {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.fit-grid-row {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) 70px 76px 52px 18px;
  align-items: center;
  column-gap: 8px;
}

.col-empty {
  margin: 0;
  padding: 26px 0 22px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-3);
}

/* 表头由 ScrollList 固定在滚动区上方，不随行滚动（不再用 sticky） */
.pair-thead {
  height: 32px;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  letter-spacing: 0.02em;
  border-bottom: 1px solid var(--border-pink);
}

.c-center {
  display: flex;
  justify-content: center;
}

.pair-list {
  display: flex;
  flex-direction: column;
}

/* 行间只用上边框做分割线：列表滚动窗口最底部（第 5 行下缘）不会留一条悬空的分割线 */
.pair-row {
  position: relative;
  width: 100%;
  height: 48px;
  padding: 0 8px;
  text-align: left;
  border-top: 1px solid var(--table-divider);
  background: transparent;
  transition: background var(--dur-fast) ease-out;
}

.pair-row:first-child {
  border-top-color: transparent;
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
/* 组合胜率等带 % 的胜率：百分号跟随数字同色（降低一点不透明度），不再单独变灰 */
.val.is-high small,
.val.is-pos small,
.val.is-low small,
.val.is-neg small {
  color: inherit;
  opacity: 0.72;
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
  margin-left: 0;
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.syn-labels {
  height: 26px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-3);
  border-top: 0;
  border-bottom: 1px solid var(--border-pink);
  cursor: default;
  pointer-events: none;
}

.syn-labels:hover {
  background: transparent;
}

.syn-labels span {
  text-align: center;
}

.syn-labels span:nth-child(2) {
  text-align: left;
}

/* 行只保留分割线、无圆角；分割线画在行的上边，滚动窗口底部不会留悬空线 */
.syn-row {
  display: grid;
  /* 作为 ScrollList 滚动区的直接子项占满整行，列与固定表头逐列对齐：排名 / 海克斯 / 差额 / 胜率 / 场次 */
  width: 100%;
  grid-template-columns: 28px minmax(0, 1fr) 68px 60px 68px;
  align-items: center;
  column-gap: 8px;
  height: 38px;
  padding: 0 6px;
  text-align: left;
  border-top: 1px solid var(--table-divider);
  background: transparent;
  transition: background var(--dur-fast) ease-out;
}

.syn-row:first-child {
  border-top-color: transparent;
}

.syn-aug {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.syn-row:hover {
  background: var(--row-hover);
}

.syn-row:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--accent);
}

.syn-name {
  flex: 1;
  min-width: 0;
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
  text-align: center;
  white-space: nowrap;
}

.syn-wr.is-high {
  color: var(--win-text);
  font-weight: 600;
}
.syn-wr.is-low {
  color: var(--loss-text);
  font-weight: 600;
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
  .duo {
    grid-template-columns: minmax(0, 1fr);
  }
  .duo-col {
    padding: 0;
  }
  .duo-col + .duo-col {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--divider);
  }
  .duo-col + .duo-col::before {
    display: none;
  }
}

@media (max-width: 860px) {
  .head-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .fit-grid-row {
    grid-template-columns: 24px minmax(0, 1fr) 64px 68px 18px;
  }
  .fit-grid-row > :nth-child(5) {
    display: none;
  }
  .hero-search {
    width: 100%;
  }
}
</style>
