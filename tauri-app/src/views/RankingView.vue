<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import RankingToolbar from '../components/ranking/RankingToolbar.vue'
import RankingTable from '../components/ranking/RankingTable.vue'
import BackToTop from '../components/ui/BackToTop.vue'
import { rankingStore } from '../composables/useRankingStore'
import { useRankingData } from '../services/rankingData'
import { useRoute } from '../composables/useRoute'
import { matchScore } from '../utils/search'

const { data, status, error, reload } = useRankingData()
const { navigate } = useRoute()

const loading = computed(() => status.value === 'idle' || status.value === 'loading')
const failed = computed(() => status.value === 'error')
const selectedKey = computed(() => rankingStore.selectedKey)

const tableRef = ref(null)

/* ---------- 英雄排行：定位筛选 + 关键词 + 排序 ---------- */
const rows = computed(() => {
  if (!data.value) return []
  const { role, sort, dir } = rankingStore
  const q = rankingStore.query.trim()
  const mult = dir === 'asc' ? 1 : -1
  const list = []
  for (const hero of data.value.heroes) {
    if (role !== 'all' && !hero.roles.includes(role)) continue
    if (q && matchScore(hero, q, 'hero') <= 0) continue
    list.push({ id: hero.id, raw: hero, augs: data.value.recommendedListFor(hero.id) })
  }
  list.sort((a, b) => {
    const diff = (Number(a.raw[sort] || 0) - Number(b.raw[sort] || 0)) * mult
    return diff !== 0 ? diff : a.raw.rank - b.raw.rank
  })
  return list
})

const total = computed(() => data.value?.meta?.heroCount || 0)

/* ---------- 排序 ---------- */
function sortBy(key) {
  if (rankingStore.sort === key) rankingStore.dir = rankingStore.dir === 'desc' ? 'asc' : 'desc'
  else {
    rankingStore.sort = key
    rankingStore.dir = 'desc'
  }
}

/* ---------- 清除筛选 ---------- */
function clearFilters() {
  rankingStore.query = ''
  rankingStore.role = 'all'
  rankingStore.selectedKey = null
}

/* ---------- 点击行：进入英雄详情 ---------- */
function selectRow(row) {
  rankingStore.selectedKey = `hero-${row.id}`
  navigate('hero', { id: row.id })
}

/* ---------- 点击推荐海克斯图标：直接进入对应海克斯详情 ---------- */
function openAug(id) {
  navigate('augment', { id })
}

// 从详情页返回时恢复离开前的滚动位置
onMounted(async () => {
  await nextTick()
  if (rankingStore.rankingScroll > 0) tableRef.value?.setScrollTop(rankingStore.rankingScroll)
})
onBeforeUnmount(() => {
  if (tableRef.value) rankingStore.rankingScroll = tableRef.value.getScrollTop()
  rankingStore.selectedKey = null
})

// 改变筛选条件时，清掉选中态
watch(
  () => [rankingStore.query, rankingStore.role],
  () => {
    rankingStore.selectedKey = null
  },
)

const getScroller = () => tableRef.value?.getScrollEl?.() || null
</script>

<template>
  <main class="ranking-view">
    <!-- 标题独占一排，切换/筛选另起一排 -->
    <header class="page-head">
      <h1>强度排行</h1>
    </header>
    <div class="page-toolbar">
      <RankingToolbar :loading="loading" :filtered="rows.length" :total="total" />
    </div>

    <RankingTable
      ref="tableRef"
      :rows="rows"
      :loading="loading"
      :error="failed ? error : ''"
      :selected-key="selectedKey"
      :sort-key="rankingStore.sort"
      :sort-dir="rankingStore.dir"
      @select="selectRow"
      @sort="sortBy"
      @open-aug="openAug"
      @clear="clearFilters"
      @retry="reload"
    />

    <BackToTop :get-scroller="getScroller" />
  </main>
</template>

<style scoped>
.ranking-view {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-title-gap);
  /* 主内容 p-6（左右 24）；顶部由 --space-page-top 让出搜索区域，底部留 24 */
  padding: var(--space-page-top) var(--space-page) var(--space-page);
}

/* 标题独占一排（与海克斯排行完全同一套：40 高内垂直居中 → h1 距容器顶 6px，行高 28） */
.page-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
}

.page-head h1 {
  margin: 0;
  flex: none;
  font-size: var(--fs-headline-lg);
  line-height: 28px;
  font-weight: 700;
  letter-spacing: -0.3px;
  color: var(--text-1);
  white-space: nowrap;
}

/* 切换/筛选独立成行；右侧控件与下方列表卡片右缘对齐（列表卡片右侧为滚动条槽 10 + 外边距 14 = 24） */
.page-toolbar {
  flex: none;
  min-height: 36px;
  display: flex;
  align-items: center;
  padding-right: 24px;
}
</style>
