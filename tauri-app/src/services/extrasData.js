// 详情扩展数据：按需读取 public/data 下的 JSON（每个英雄 / 海克斯一个文件），读过后留在内存里。
// 首屏只加载 rankings.json，进入详情页时才会请求对应文件。
const cache = new Map()
const inflight = new Map()

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`数据请求失败（${res.status}）`)
  return res.json()
}

function load(key, url) {
  if (cache.has(key)) return Promise.resolve(cache.get(key))
  if (inflight.has(key)) return inflight.get(key)
  const task = fetchJson(url)
    .then((json) => {
      cache.set(key, json)
      inflight.delete(key)
      return json
    })
    .catch((err) => {
      inflight.delete(key)
      throw err
    })
  inflight.set(key, task)
  return task
}

/** 英雄详情：{ augments, cores, shoes, items, skills, starting, spells, date } */
export function loadHeroExtra(heroId) {
  return load(`hero:${heroId}`, `/data/hero-extras/${heroId}.json`)
}

/** 海克斯详情：{ heroes: [{ id, rank, wr, delta, pick, games, baseWr, reliable, fit }] } */
export function loadAugmentExtra(augId) {
  return load(`aug:${augId}`, `/data/augment-extras/${augId}.json`)
}
