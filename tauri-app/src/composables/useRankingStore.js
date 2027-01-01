import { reactive } from 'vue'

// 排行页的界面状态（标签、搜索、筛选、排序、当前选中行）。
// 放在独立模块里，顶部搜索框与排行页共享同一份状态，组件之间不互相传参。
export const rankingStore = reactive({
  tab: 'heroes', // 'heroes' | 'augments'
  query: { heroes: '', augments: '' },
  heroes: { role: 'all', sort: 'wr', dir: 'desc' },
  augments: { level: 'all', sort: 'delta', dir: 'desc' },
  selectedKey: null,
  rankingScroll: 0,
})

export function currentConfig() {
  return rankingStore.tab === 'heroes' ? rankingStore.heroes : rankingStore.augments
}
