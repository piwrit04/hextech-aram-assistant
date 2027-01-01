<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import RollingNumber from '../components/ui/RollingNumber.vue'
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
      <div class="head-stats">
        <div v-tilt="{ max: 6 }" class="stat-chip tilt-card" title="英雄排行收录数量">
          <span class="stat-icon"><AppIcon name="users" :size="16" /></span>
          <div class="stat-text">
            <b class="tnum"><RollingNumber :value="meta ? meta.heroCount : null" /></b>
            <span>位英雄</span>
          </div>
        </div>
        <div v-tilt="{ max: 6 }" class="stat-chip tilt-card" title="海克斯排行收录数量">
          <span class="stat-icon"><AppIcon name="gem" :size="16" /></span>
          <div class="stat-text">
            <b class="tnum"><RollingNumber :value="meta ? meta.augmentCount : null" /></b>
            <span>个海克斯</span>
          </div>
        </div>
      </div>
    </header>

    <RankingToolbar :loading="loading" :filtered="rows.length" :total="total" />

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
  gap: 10px;
  /* 与其它页面统一：顶栏下 16px 起排，标题区上下都留白 */
  padding: var(--space-page-top) var(--space-page) var(--space-page);
}

.page-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 44px;
  margin-bottom: 6px;
}

.head-titles {
  min-width: 0;
}

.head-titles h1 {
  margin: 0;
  font-size: var(--fs-headline-lg);
  line-height: var(--lh-headline-lg);
  font-weight: 700;
  letter-spacing: -0.3px;
  color: var(--text-1);
}

.head-titles p {
  margin: 1px 0 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.head-stats {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

.stat-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 42px;
  padding: 0 14px 0 7px;
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  border: 1px solid var(--border-pink);
  box-shadow: var(--shadow-control);
  cursor: default;
}

.stat-chip:hover {
  border-color: var(--border-pink-strong);
  box-shadow: var(--shadow-card-hover);
}

.stat-icon {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--primary-text);
}

.stat-text {
  display: flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}

.stat-text b {
  display: inline-flex;
  font-size: 16px;
  font-weight: 700;
  color: var(--text-1);
  line-height: 1;
  min-width: 1.5em;
  justify-content: flex-start;
}

.stat-text span {
  font-size: 12px;
  color: var(--text-3);
}

@media (max-width: 1120px) {
  .head-stats {
    display: none;
  }
}
</style>
