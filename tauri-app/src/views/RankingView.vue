<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import RankingToolbar from '../components/ranking/RankingToolbar.vue'
import RankingTable from '../components/ranking/RankingTable.vue'
import { rankingStore, currentConfig } from '../composables/useRankingStore'
import { useRankingData } from '../services/rankingData'
import { useRoute } from '../composables/useRoute'

const { data, status, error, reload } = useRankingData()
const { navigate } = useRoute()

const tab = computed(() => rankingStore.tab)
const isHeroes = computed(() => tab.value === 'heroes')
const loading = computed(() => status.value === 'idle' || status.value === 'loading')
const failed = computed(() => status.value === 'error')
const meta = computed(() => data.value?.meta || null)
const selectedKey = computed(() => rankingStore.selectedKey)
const cfg = computed(() => currentConfig())

const tableRef = ref(null)

/* ---------- 英雄排行：定位筛选 + 关键词 + 排序 ---------- */
const heroRows = computed(() => {
  if (!data.value) return []
  const { role, sort, dir } = rankingStore.heroes
  const q = rankingStore.query.heroes.trim().toLowerCase()
  const mult = dir === 'asc' ? 1 : -1
  const list = []
  for (const hero of data.value.heroes) {
    if (role !== 'all' && !hero.roles.includes(role)) continue
    if (q) {
      const hay = (hero.name + ' ' + hero.title + ' ' + hero.roles.join(' ')).toLowerCase()
      if (!hay.includes(q)) continue
    }
    list.push({ id: hero.id, raw: hero, aug: data.value.recommendedFor(hero.id) })
  }
  list.sort((a, b) => {
    const diff = (Number(a.raw[sort] || 0) - Number(b.raw[sort] || 0)) * mult
    return diff !== 0 ? diff : a.raw.rank - b.raw.rank
  })
  return list
})

/* ---------- 海克斯排行：品质筛选 + 关键词 + 排序 ---------- */
const augmentRows = computed(() => {
  if (!data.value) return []
  const { level, sort, dir } = rankingStore.augments
  const q = rankingStore.query.augments.trim().toLowerCase()
  const mult = dir === 'asc' ? 1 : -1
  const list = []
  for (const aug of data.value.augments) {
    if (level !== 'all' && aug.level !== level) continue
    if (q) {
      const hay = (aug.name + ' ' + (aug.desc || '')).toLowerCase()
      if (!hay.includes(q)) continue
    }
    list.push({ id: aug.id, raw: aug })
  }
  list.sort((a, b) => {
    const diff = (Number(a.raw[sort] || 0) - Number(b.raw[sort] || 0)) * mult
    return diff !== 0 ? diff : a.raw.rank - b.raw.rank
  })
  return list
})

const rows = computed(() => (isHeroes.value ? heroRows.value : augmentRows.value))
const total = computed(() => {
  if (!data.value) return 0
  return isHeroes.value ? data.value.meta.heroCount : data.value.meta.augmentCount
})

/* ---------- 排序 ---------- */
function sortBy(key) {
  const c = currentConfig()
  if (c.sort === key) c.dir = c.dir === 'desc' ? 'asc' : 'desc'
  else {
    c.sort = key
    c.dir = 'desc'
  }
}

/* ---------- 清除筛选 ---------- */
function clearFilters() {
  rankingStore.query[tab.value] = ''
  if (isHeroes.value) rankingStore.heroes.role = 'all'
  else rankingStore.augments.level = 'all'
  rankingStore.selectedKey = null
}

/* ---------- 点击行：进入详情页（英雄详情 / 海克斯详情） ---------- */
function selectRow(row) {
  rankingStore.selectedKey = `${tab.value}-${row.id}`
  if (isHeroes.value) navigate('hero', { id: row.id })
  else navigate('augment', { id: row.id })
}

// 从详情页返回时恢复离开前的滚动位置
onMounted(async () => {
  await nextTick()
  if (rankingStore.rankingScroll > 0) tableRef.value?.setScrollTop(rankingStore.rankingScroll)
})
onBeforeUnmount(() => {
  if (tableRef.value) rankingStore.rankingScroll = tableRef.value.getScrollTop()
  // 离开排行页（进入详情或切到其它页面）就清掉「上次查看」高亮，返回后不再残留
  rankingStore.selectedKey = null
})

// 切换标签 / 改变筛选条件时，清掉选中态
watch(
  () => [rankingStore.tab, rankingStore.query.heroes, rankingStore.query.augments, rankingStore.heroes.role, rankingStore.augments.level],
  () => {
    rankingStore.selectedKey = null
  },
)
</script>

<template>
  <main class="ranking-view">
    <header class="page-head">
      <div class="head-titles">
        <h1>强度排行</h1>
        <p>
          海克斯大乱斗 · 国服 101 数据
          <template v-if="meta"> · 统计日期 {{ meta.date }}</template>
        </p>
      </div>
      <RankingToolbar :loading="loading" :filtered="rows.length" :total="total" />
    </header>

    <RankingTable
      ref="tableRef"
      :tab="tab"
      :rows="rows"
      :loading="loading"
      :error="failed ? error : ''"
      :selected-key="selectedKey"
      :sort-key="cfg.sort"
      :sort-dir="cfg.dir"
      @select="selectRow"
      @sort="sortBy"
      @clear="clearFilters"
      @retry="reload"
    />
  </main>
</template>

<style scoped>
.ranking-view {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  /* 顶栏下 16px 起排（与其它页统一）；底部 4px，1280×800 下 40 表头 + 12×52 行完整可见并留余量 */
  padding: var(--space-page-top) var(--space-page) 4px;
}

/* 标题与筛选工具栏合并为一行：左侧标题 + 口径说明，右侧页签 / 筛选 / 排序 / 计数 */
.page-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 38px;
}

.head-titles {
  min-width: 0;
  flex: 0 1 auto;
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.head-titles h1 {
  margin: 0;
  flex: none;
  font-size: var(--fs-headline-lg);
  line-height: 28px;
  font-weight: 700;
  letter-spacing: -0.3px;
  color: var(--text-1);
}

.head-titles p {
  margin: 0;
  min-width: 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 窄窗口下标题与工具栏折成两行，保证工具栏控件完整可用 */
@media (max-width: 1180px) {
  .page-head {
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .head-titles {
    flex: 1 1 100%;
  }
}
</style>
