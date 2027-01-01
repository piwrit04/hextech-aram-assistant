import { shallowRef, ref } from 'vue'

// 首屏不内联排行榜 JSON：通过动态 import 拆成独立分块异步加载，
// 壳层（侧边栏、顶栏、表格骨架）先渲染，数据到达后再填充行。
const data = shallowRef(null)
const status = ref('idle') // idle | loading | ready | error
const error = ref('')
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
    recommendedFor(heroId) {
      const id = recommended[heroId]
      return id == null ? null : augById.get(id) || null
    },
  }
}

function startLoad() {
  if (inflight) return inflight
  status.value = 'loading'
  error.value = ''
  inflight = import('../data/rankings.json')
    .then((mod) => {
      data.value = normalize(mod.default || mod)
      status.value = 'ready'
    })
    .catch((err) => {
      error.value = err && err.message ? err.message : String(err)
      status.value = 'error'
      inflight = null
    })
  return inflight
}

export function useRankingData() {
  if (status.value === 'idle') startLoad()
  return {
    data,
    status,
    error,
    reload() {
      status.value = 'idle'
      return startLoad()
    },
  }
}
