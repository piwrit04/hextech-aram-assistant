import { shallowRef, ref } from 'vue'
import { isTauri } from '../platform/runtime'
import { loadIconOverrides } from './icons'

// 首屏不内联排行榜 JSON：通过动态 import 拆成独立分块异步加载，
// 壳层（侧边栏、顶栏、表格骨架）先渲染，数据到达后再填充行。
// 桌面版若已通过「数据更新」写入新数据（<app_data>/data/active），优先读取更新后的数据，
// 没有更新过或读取失败则回退到安装包内置数据。
const data = shallowRef(null)
const status = ref('idle') // idle | loading | ready | error
const error = ref('')
const source = ref('bundled') // bundled | active
export const dataVersion = ref(0) // 每次热刷新 +1，详情页据此重新读取详情数据
let inflight = null

function normalize(raw) {
  const meta = raw.meta || {}
  const heroes = raw.heroes || []
  const augments = raw.augments || []
  const recommended = raw.recommended || {}
  const augById = new Map(augments.map((a) => [a.id, a]))
  const heroById = new Map(heroes.map((h) => [h.id, h]))

  return {
    meta,
    heroes,
    augments,
    recommended,
    augById,
    heroById,
    // 兼容旧调用：返回第一位推荐海克斯
    recommendedFor(heroId) {
      const list = this.recommendedListFor(heroId)
      return list[0] || null
    },
    // 每英雄前 5 个推荐海克斯（按搭配排名）
    recommendedListFor(heroId) {
      const val = recommended[heroId]
      const ids = Array.isArray(val) ? val : val == null ? [] : [val]
      return ids.map((id) => augById.get(Number(id))).filter(Boolean)
    },
  }
}

async function readActiveBundle() {
  if (!isTauri) return null
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    const bundle = await invoke('data_bundle')
    if (bundle && bundle.rankings) return bundle
  } catch {
    /* 读取运行时数据失败时回退到内置数据 */
  }
  return null
}

async function readDataset() {
  const bundle = await readActiveBundle()
  if (bundle) {
    // 补齐的新图标按清单异步加载为 data URL；不阻塞首屏排行渲染
    loadIconOverrides(bundle.icons)
    source.value = 'active'
    return bundle.rankings
  }
  loadIconOverrides([])
  source.value = 'bundled'
  const mod = await import('../data/rankings.json')
  return mod.default || mod
}

function startLoad() {
  if (inflight) return inflight
  status.value = 'loading'
  error.value = ''
  inflight = readDataset()
    .then((raw) => {
      data.value = normalize(raw)
      status.value = 'ready'
      inflight = null
      return data.value
    })
    .catch((err) => {
      error.value = err && err.message ? err.message : String(err)
      status.value = 'error'
      inflight = null
      return null
    })
  return inflight
}

/** 数据更新完成后热刷新：重新读取数据集并替换，侧边栏版本卡、顶栏标签与各页面同步更新 */
export async function refreshDataset() {
  try {
    const raw = await readDataset()
    data.value = normalize(raw)
    status.value = 'ready'
    error.value = ''
    dataVersion.value += 1
    return data.value
  } catch (err) {
    // 刷新失败时保留当前正在使用的数据
    console.warn('[hextech] 刷新数据失败，继续使用当前数据', err)
    return data.value
  }
}

export function useRankingData() {
  if (status.value === 'idle') startLoad()
  return {
    data,
    status,
    error,
    source,
    reload() {
      inflight = null
      status.value = 'idle'
      return startLoad()
    },
    refresh: refreshDataset,
  }
}
