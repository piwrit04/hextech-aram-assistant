<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import QualityPill from '../components/ui/QualityPill.vue'
import PressButton from '../components/ui/PressButton.vue'
import SelectMenu from '../components/ui/SelectMenu.vue'
import BackButton from '../components/detail/BackButton.vue'
import { useRoute } from '../composables/useRoute'
import { useRankingData, dataVersion } from '../services/rankingData'
import { loadAugmentExtra } from '../services/extrasData'
import { iconSrc } from '../services/icons'
import { fmt2, fmtDelta, fmtInt, winClass, deltaClass } from '../utils/format'
import { filterByQuery } from '../utils/search'
import { guideGroupOf } from '../constants/guides'
import { ROLE_OPTIONS } from '../constants/ranking'

const { route, navigate } = useRoute()
const { data, status, reload } = useRankingData()

const augId = computed(() => Number(route.params.id))
const aug = computed(() => {
  if (!data.value) return null
  return data.value.augById.get(augId.value) || null
})

// 海克斯排名：与原版一致，按胜率变化（delta）降序排列
const rankByDelta = computed(() => {
  if (!data.value) return 0
  return (
    data.value.augments
      .slice()
      .sort((a, b) => b.delta - a.delta || a.rank - b.rank)
      .findIndex((a) => a.id === augId.value) + 1
  )
})

const extra = shallowRef(null)
const loading = ref(true)
const error = ref('')
const query = ref('')
const roleFilter = ref('all')
let requestSeq = 0

async function load() {
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  extra.value = null
  query.value = ''
  roleFilter.value = 'all'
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
// 数据更新后自动重新读取当前海克斯的详情
watch(dataVersion, () => load())

const guideGroup = computed(() => (aug.value ? guideGroupOf(aug.value.id) : null))

// 适配英雄：按搭配胜率（pair.wr）降序；搜索时保留原始名次
const sortedPairs = computed(() => {
  if (!extra.value || !data.value) return []
  const list = []
  for (const pair of extra.value.heroes || []) {
    const hero = data.value.heroById.get(pair.id)
    if (hero) list.push({ ...pair, hero })
  }
  list.sort((a, b) => Number(b.wr || 0) - Number(a.wr || 0) || Number(b.games || 0) - Number(a.games || 0))
  return list
})

const rows = computed(() => {
  const role = roleFilter.value
  const base = sortedPairs.value.filter((item) => role === 'all' || item.hero.roles.includes(role))
  const indexed = base.map((item, i) => ({ ...item, hero: { ...item.hero, rank: i + 1 }, rank: i + 1 }))
  const q = query.value.trim()
  if (!q) return indexed
  return filterByQuery(indexed, q, 'hero')
})
</script>

<template>
  <main class="page-view scroll-area augment-detail">
    <div class="detail-wrap">
      <BackButton label="返回排行" fallback="ranking" />

      <!-- 数据未就绪 -->
      <template v-if="!aug && status !== 'ready'">
        <div class="skeleton-panel sk-head"></div>
        <div class="skeleton-panel sk-list"></div>
      </template>

      <div v-else-if="!aug" class="detail-state panel-card">
        <span class="state-icon"><AppIcon name="info" :size="22" /></span>
        <strong>没有找到这个海克斯</strong>
        <p>海克斯编号 #{{ augId }}，数据版本 {{ data?.meta?.patch || '—' }}</p>
        <PressButton variant="solid" class="state-btn" @click="navigate('ranking')">回到强度排行</PressButton>
      </div>

      <template v-else>
        <!-- 海克斯头部（与攻略详情完全同构） -->
        <section class="aug-head panel-card enter-up" style="--i: 0">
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
                  <span v-if="guideGroup" class="accent-tag">
                    <AppIcon name="sparkles" :size="12" :stroke="2.2" />
                    特殊玩法 · {{ guideGroup.title }}
                  </span>
                </div>
                <p class="aug-desc">{{ aug.desc }}</p>
              </div>
            </div>
            <button
              v-if="guideGroup"
              type="button"
              class="flat-btn data-cta"
              @click="navigate('guide', { augId: aug.id })"
            >
              <AppIcon name="book" :size="14" :stroke="1.9" />
              查看玩法攻略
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

        <!-- 适配英雄 -->
        <section class="heroes-card panel-card enter-up" style="--i: 1">
          <header class="hc-head">
            <div class="hc-title">
              <h2>适配英雄</h2>
              <span v-if="extra">共 {{ extra.heroes.length }} 位 · 按搭配胜率排序</span>
              <span v-else>正在读取适配数据…</span>
            </div>
            <div class="hc-filters">
              <SelectMenu
                v-model="roleFilter"
                :options="ROLE_OPTIONS"
                icon="filter"
                aria-label="按定位筛选"
              />
              <label class="search-field hero-search">
                <AppIcon name="search" :size="14" :stroke="2" />
                <input v-model="query" type="text" placeholder="搜索英雄 / 称号 / 定位" autocomplete="off" spellcheck="false" aria-label="搜索适配英雄" />
              </label>
            </div>
          </header>

          <!-- 适配数据加载中 -->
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
            <div class="pair-thead" role="row">
              <span>排名</span>
              <span>英雄</span>
              <span class="c-center">定位</span>
              <span class="c-center">搭配胜率</span>
              <span class="c-center">胜率变化</span>
              <span class="c-center">登场率</span>
              <span class="c-center">对局数</span>
              <span aria-hidden="true"></span>
            </div>
            <div v-if="rows.length" class="pair-list">
              <button
                v-for="row in rows"
                :key="row.id"
                type="button"
                class="pair-row"
                @click="navigate('hero', { id: row.id })"
              >
                <span class="rank-cell">
                  <span class="rank-num tnum" :class="{ 'is-top': row.rank <= 3 }">{{ row.rank }}</span>
                </span>
                <span class="hero-cell">
                  <img class="avatar" :src="iconSrc('champ', row.id)" alt="" loading="lazy" decoding="async" draggable="false" />
                  <span class="hero-lines">
                    <span class="hero-name">{{ row.hero.name }}</span>
                    <span class="hero-sub">{{ row.hero.title }}</span>
                  </span>
                </span>
                <span class="role-cell">{{ row.hero.roles.join(' · ') }}</span>
                <span class="c-center">
                  <b class="val wr tnum" :class="winClass(row.wr)">{{ fmt2(row.wr) }}<small>%</small></b>
                </span>
                <span class="c-center">
                  <b class="val delta tnum" :class="deltaClass(row.delta)">{{ fmtDelta(row.delta) }}</b>
                </span>
                <span class="c-center num tnum">{{ fmt2(row.pick) }}<small>%</small></span>
                <span class="c-center games tnum">{{ fmtInt(row.games) }}</span>
                <span class="arrow-cell"><AppIcon name="chevronRight" :size="15" :stroke="2" /></span>
              </button>
            </div>
            <p v-else class="pair-empty">没有找到匹配的英雄，换个关键词或筛选条件试试。</p>
          </template>
        </section>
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

/* ---- 头部（与攻略详情完全同构） ---- */
.aug-head {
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

/* 特殊玩法标签（全站统一 accent tag，圆角 999px） */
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

/* 次级按钮：与攻略详情「海克斯数据」同款 */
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

/* stat-tile = B 级内嵌块（DESIGN.md §7.1 / §4.1） */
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

/* ---- 适配英雄列表 ---- */
.heroes-card {
  padding: 16px 18px 10px;
}

.hc-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 0 2px 10px;
  border-bottom: 1px solid var(--divider);
}

.hc-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.hc-title h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.hc-title span {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hc-filters {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.hero-search {
  width: 220px;
  height: 32px;
}

.pair-thead,
.pair-row {
  display: grid;
  grid-template-columns: 48px minmax(150px, 1fr) 96px 92px 100px 84px 96px 24px;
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

.c-center {
  display: flex;
  justify-content: center;
  justify-self: stretch;
}

.c-right {
  display: flex;
  justify-content: center;
  justify-self: stretch;
}

.pair-list {
  display: flex;
  flex-direction: column;
}

.pair-row {
  position: relative;
  width: 100%;
  height: 46px;
  padding: 0 8px;
  text-align: left;
  border-radius: var(--radius-control);
  border-bottom: 1px solid var(--divider);
  transition:
    background var(--dur-fast) ease-out,
    transform var(--dur-fast) ease-out;
}

.pair-row:last-child {
  border-bottom-color: transparent;
}

.pair-row:hover {
  background: var(--row-hover);
}
.pair-row:active {
  transform: translateY(1px);
}

.rank-cell {
  display: flex;
  justify-content: center;
}

.rank-num {
  display: inline-grid;
  place-items: center;
  min-width: 24px;
  height: 22px;
  padding: 0 5px;
  border-radius: var(--radius-xs);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-3);
}

.rank-num.is-top {
  background: transparent;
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
  width: 28px;
  height: 28px;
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
  flex: 1;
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
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.role-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.val {
  font-weight: 700;
  white-space: nowrap;
}

.wr {
  font-size: 13.5px;
  color: var(--text-1);
}
.wr small {
  font-size: 12px;
  margin-left: 1px;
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

.delta {
  font-size: 12.5px;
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

.num {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
  white-space: nowrap;
}
.num small {
  font-size: 12px;
  color: var(--text-3);
  font-weight: 500;
  margin-left: 1px;
}

.games {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-2);
  white-space: nowrap;
}

.arrow-cell {
  display: flex;
  justify-content: center;
  color: var(--text-3);
  opacity: 0.6;
  transition:
    color var(--dur-fast) ease-out,
    transform var(--dur-fast) var(--ease-out),
    opacity var(--dur-fast) ease-out;
}

.pair-row:hover .arrow-cell {
  color: var(--primary);
  opacity: 1;
  transform: translateX(2px);
}

.pair-empty {
  margin: 0;
  padding: 30px 0;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-3);
}

/* ---- 加载 / 错误 ---- */
.sk-head {
  height: 190px;
}
.sk-list {
  height: 420px;
}

.hc-skeleton {
  display: flex;
  flex-direction: column;
  padding: 4px 8px;
}

.sk-row {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 44px;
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

.sk-lines i,
.sk-num {
  display: block;
  height: 9px;
  border-radius: var(--radius-xs);
  background: var(--bg-subtle);
}

.sk-lines i.w46 {
  width: 32%;
}
.sk-lines i.w28 {
  width: 20%;
  height: 8px;
}
.sk-num {
  width: 48px;
  height: 11px;
}
.sk-num.sm {
  width: 38px;
}

.hc-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 34px 0;
  font-size: 12.5px;
  color: var(--text-3);
}
.hc-error p {
  margin: 0;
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
  margin-top: 10px;
  height: 34px;
  font-size: 13px;
}

@media (max-width: 1080px) {
  .head-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .pair-thead,
  .pair-row {
    grid-template-columns: 44px minmax(140px, 1.2fr) 92px 84px 92px 78px 88px 22px;
  }
}

@media (max-width: 900px) {
  .pair-thead span:nth-child(7),
  .pair-row .games {
    display: none;
  }
  .pair-thead,
  .pair-row {
    grid-template-columns: 44px minmax(130px, 1.2fr) 88px 82px 88px 76px 20px;
  }
}

@media (max-width: 720px) {
  .pair-thead,
  .pair-row {
    grid-template-columns: 40px minmax(120px, 1fr) 82px 20px;
  }
  .pair-thead span:nth-child(3),
  .pair-thead span:nth-child(5),
  .pair-thead span:nth-child(6),
  .pair-row .role-cell,
  .pair-row .delta,
  .pair-row .num {
    display: none;
  }
  .hc-filters {
    width: 100%;
    margin-left: 0;
  }
  .hero-search {
    flex: 1;
    width: auto;
    min-width: 0;
  }
}
</style>
