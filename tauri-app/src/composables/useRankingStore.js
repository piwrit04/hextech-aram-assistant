import { reactive } from 'vue'

// 强度排行页的界面状态（模式、搜索、筛选、排序、当前选中行）。
// 放在独立模块里，顶部搜索框与排行页共享同一份状态，组件之间不互相传参。
export const rankingStore = reactive({
  // 模式：aram 海克斯大乱斗（可用）/ rift 召唤师峡谷（预留入口，待开放）
  mode: 'aram',
  query: '',
  role: 'all',
  sort: 'wr',
  dir: 'desc',
  selectedKey: null,
  rankingScroll: 0,
})
