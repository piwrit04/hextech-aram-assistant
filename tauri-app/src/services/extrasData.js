// 详情扩展数据：按需读取 JSON（每个英雄 / 海克斯一个文件），读过后留在内存里。
// 桌面版若已更新过数据，优先从运行时数据目录读取；没有则回退到安装包内置的 public/data 文件。
import { isTauri } from '../platform/runtime'

const cache = new Map()
const inflight = new Map()

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`数据请求失败（${res.status}）`)
  return res.json()
}

async function readJson(kind, id, url) {
  if (isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const value = await invoke('data_file', { kind, id: String(id) })
      if (value) return value
    } catch {
      /* 运行时数据不可用时回退到内置文件 */
    }
  }
  return fetchJson(url)
}

function load(key, task) {
  if (cache.has(key)) return Promise.resolve(cache.get(key))
  if (inflight.has(key)) return inflight.get(key)
  const promise = task()
    .then((json) => {
      cache.set(key, json)
      inflight.delete(key)
      return json
    })
    .catch((err) => {
      inflight.delete(key)
      throw err
    })
  inflight.set(key, promise)
  return promise
}

/** 英雄详情：{ augments, cores, shoes, items, skills, starting, spells, date } */
export function loadHeroExtra(heroId) {
  return load(`hero:${heroId}`, () =>
    readJson('hero-extras', heroId, `/data/hero-extras/${heroId}.json`)
  )
}

/** 海克斯详情：{ heroes: [{ id, rank, wr, delta, pick, games, baseWr, reliable, fit }] } */
export function loadAugmentExtra(augId) {
  return load(`aug:${augId}`, () =>
    readJson('augment-extras', augId, `/data/augment-extras/${augId}.json`)
  )
}

/** 数据更新后清空内存缓存，下次进入详情页读取新数据 */
export function clearExtrasCache() {
  cache.clear()
  inflight.clear()
}
