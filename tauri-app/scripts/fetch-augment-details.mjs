// 抓取 101.qq.com 官方「海克斯详情」数据（版本 16.24），生成每个海克斯的专版数据文件：
//   public/data/augment-extras/{id}.json   → 官方海克斯详情页的全部可用数据（我们重新排版展示）
//   同时把「适配英雄前 5 名 / 适配数」写回 src/data/rankings.json，供海克斯排行卡片直接使用。
// 用法：node scripts/fetch-augment-details.mjs [--force]
// 说明：数据来自 101 数据站公开接口（海克斯大乱斗 · 国服 16.24），抓完即为静态快照，离线可用。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.resolve(__dirname, '..')
const rankingsPath = path.join(appRoot, 'src', 'data', 'rankings.json')
const outDir = path.join(appRoot, 'public', 'data', 'augment-extras')
const VERSION = '16.24'
const ORIGIN = 'https://mlol.qt.qq.com/go/battle_info/odp_proxy/'
const CONCURRENCY = 6
const force = process.argv.includes('--force')

const rankings = JSON.parse(fs.readFileSync(rankingsPath, 'utf8'))
const augIds = new Set(rankings.augments.map((a) => a.id))
const heroIds = new Set(rankings.heroes.map((h) => h.id))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function getJson(endpoint, params) {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) qs.set(k, String(v))
  const url = `${ORIGIN}${endpoint}?${qs.toString()}`
  let lastErr = null
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      const fields = json && json.data && json.data._fieldValues
      if (!fields) return { dtstatdate: '', rows: [] }
      const key = Object.keys(fields)[0]
      const raw = fields[key]
      if (!raw) return { dtstatdate: '', rows: [] }
      const payload = JSON.parse(raw)
      const body = payload.datadetails || payload.data_details || ''
      const rows = String(body)
        .split('#')
        .filter(Boolean)
        .map((row) => row.split('_'))
      return { dtstatdate: payload.dtstatdate || '', rows }
    } catch (err) {
      lastErr = err
      await sleep(300 * (attempt + 1))
    }
  }
  throw lastErr || new Error('request failed')
}

const n = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : null
}

function shapeAugment(id, res) {
  const { overview, perf, timing, relative, confront } = res
  const ov = overview.rows[0] || []
  // id_rarity_reliable_winrate_lift_pickrate_sample_coverage
  const out = {
    date: overview.dtstatdate || '',
    overview: ov.length
      ? {
          id: n(ov[0]),
          rarity: n(ov[1]),
          reliable: n(ov[2]),
          wr: n(ov[3]),
          lift: n(ov[4]),
          pick: n(ov[5]),
          sample: n(ov[6]),
          coverage: n(ov[7]),
        }
      : null,
    // id_rank_reliable_lift_winrate_baseWinrate_pickrate_sample_fit
    heroes: perf.rows
      .map((r) => ({
        id: n(r[0]),
        rank: n(r[1]),
        reliable: n(r[2]),
        lift: n(r[3]),
        wr: n(r[4]),
        baseWr: n(r[5]),
        pick: n(r[6]),
        sample: n(r[7]),
        fit: n(r[8]),
      }))
      .filter((r) => r.id && heroIds.has(r.id)),
    // stage_recommend_winrate_reliable_tier_sample_pickrate_sampleTag
    timing: timing.rows.map((r) => ({
      stage: n(r[0]),
      recommend: r[1] || '',
      wr: n(r[2]),
      reliable: n(r[3]),
      tier: r[4] || '',
      sample: n(r[5]),
      pick: n(r[6]),
      tag: r[7] || '',
    })),
    // rank_id_sample_winrate_expected_lift
    relative: relative.rows
      .map((r) => ({
        id: n(r[1]),
        sample: n(r[2]),
        wr: n(r[3]),
        expected: n(r[4]),
        lift: n(r[5]),
      }))
      .filter((r) => r.id && augIds.has(r.id)),
    // id_sample_winrate_expected_lift_label
    confront: confront.rows
      .map((r) => ({
        id: n(r[0]),
        sample: n(r[1]),
        wr: n(r[2]),
        expected: n(r[3]),
        lift: n(r[4]),
        label: r[5] || '',
      }))
      .filter((r) => r.id && augIds.has(r.id)),
    statDate: overview.dtstatdate || perf.dtstatdate || '',
  }
  return out
}

async function fetchOne(id) {
  const base = { version_id: VERSION, augmentid: id }
  const [overview, perf, timing, relative, confront] = await Promise.all([
    getJson('hex_station_augment_overview', base),
    getJson('hex_station_augment_hero_perf', { ...base, gain_filter: 0, sort_metric: 1, sort_order: 2 }),
    getJson('hex_station_augment_pick_timing', base),
    getJson('hex_augments_relative', { ...base, sort_metric: 1, sort_order: 2, relation_type: 255, championid: 'all' }),
    getJson('hex_station_augment_confront', { ...base, sort_metric: 1, sort_order: 1 }),
  ])
  const raw = shapeAugment(id, { overview, perf, timing, relative, confront })
  // 同选联动只统计共同场次 ≥ 500 的组合，避免 1~2 场的小样本霸榜；对阵关系门槛 1000 场
  const qualified = raw.relative.filter((r) => (r.sample || 0) >= 500)
  const pos = qualified.filter((r) => r.lift > 0).sort((a, b) => b.lift - a.lift)
  const neg = qualified.filter((r) => r.lift < 0).sort((a, b) => a.lift - b.lift)
  const confrontRows = raw.confront.filter((r) => (r.sample || 0) >= 1000)
  const slim = {
    date: raw.date,
    overview: raw.overview,
    heroes: raw.heroes,
    timing: raw.timing,
    synergy: {
      positiveCount: pos.length,
      negativeCount: neg.length,
      positive: pos.slice(0, 12),
      negative: neg.slice(0, 12),
    },
    confront: confrontRows.slice(0, 16),
  }
  return slim
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true })
  const ids = rankings.augments.map((a) => a.id)
  // 增量：已有文件且不是 --force 时跳过网络请求，但仍读回结果用于计算适配英雄
  const queue = ids.slice()
  const results = new Map()
  const failures = []
  let done = 0
  async function worker() {
    while (queue.length) {
      const id = queue.shift()
      const file = path.join(outDir, `${id}.json`)
      try {
        let data
        if (!force && fs.existsSync(file)) {
          data = JSON.parse(fs.readFileSync(file, 'utf8'))
          if (!data || !data.overview || !Array.isArray(data.heroes)) data = await fetchOne(id)
        } else {
          data = await fetchOne(id)
        }
        fs.writeFileSync(file, JSON.stringify(data))
        results.set(id, data)
      } catch (err) {
        failures.push({ id, error: String(err && err.message ? err.message : err) })
      }
      done += 1
      if (done % 20 === 0) process.stdout.write(`  … ${done}/${ids.length}\n`)
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))

  // 海克斯：用 101 官方详情概览刷新数值（与详情页完全一致），并写回适配英雄前 5 名
  let statDate = ''
  for (const aug of rankings.augments) {
    const d = results.get(aug.id)
    if (!d) continue
    if (!statDate && d.date) statDate = d.date
    const ov = d.overview
    if (ov) {
      if (ov.wr != null) aug.wr = Number(ov.wr.toFixed(2))
      if (ov.reliable != null) aug.delta = Number(ov.reliable.toFixed(2))
      if (ov.pick != null) aug.pick = Number(ov.pick.toFixed(2))
      if (ov.sample != null) aug.games = ov.sample
    }
    // 适配英雄只统计「胜率提升为正」的英雄：fitHeroes 为其中提升最高的前 5 位，fitCount 为正收益英雄总数
    const fitHeroes = (d.heroes || [])
      .filter((h) => Number(h.lift) > 0)
      .sort((a, b) => (Number(b.lift) || 0) - (Number(a.lift) || 0))
    aug.fitHeroes = fitHeroes.slice(0, 5).map((h) => h.id)
    aug.fitCount = fitHeroes.length
  }

  // 海克斯 T 级：按胜率降序排名后套用 101 前端 Ai(rank,total) 百分位
  function tierOfRank(rank, total) {
    if (!rank || !total) return 'T4'
    const t0 = Math.max(1, Math.round(total * 0.04))
    const t1 = Math.max(t0, Math.round(total * 0.15))
    const t2 = Math.max(t1, Math.round(total * 0.3))
    const t3 = Math.max(t2, Math.round(total * 0.4))
    if (rank <= t0) return 'T0'
    if (rank <= t1) return 'T1'
    if (rank <= t2) return 'T2'
    if (rank <= t3) return 'T3'
    return 'T4'
  }
  const augByWr = rankings.augments.slice().sort((a, b) => Number(b.wr) - Number(a.wr) || a.rank - b.rank)
  augByWr.forEach((aug, i) => {
    aug.wrRank = i + 1
    aug.tier = tierOfRank(i + 1, rankings.augments.length)
  })

  // 英雄：同步 101 官方 16.24 海克斯大乱斗榜单（排名 / 后端 T 级 / 胜率 / 登场率 / 场次）
  let heroStatDate = ''
  try {
    const rd = await getJson('hex_station_hero_rank', { version_id: VERSION, sort_metric: 1, sort_order: 2 })
    heroStatDate = rd.dtstatdate || ''
    const HERO_TIER = { S: 'T0', A: 'T1', B: 'T2', C: 'T3', T0: 'T0', T1: 'T1', T2: 'T2', T3: 'T3', T4: 'T4' }
    const byId = new Map(rankings.heroes.map((h) => [h.id, h]))
    let updated = 0
    for (const r of rd.rows) {
      // rank_heroId_tier_winrate_sample_pickrate_recommend
      const hero = byId.get(Number(r[1]))
      if (!hero) continue
      hero.rank = Number(r[0])
      hero.tier = HERO_TIER[String(r[2] || '').toUpperCase()] || hero.tier
      hero.wr = Number(Number(r[3]).toFixed(2))
      hero.games = Number(r[4])
      hero.pick = Number(Number(r[5]).toFixed(2))
      updated += 1
    }
    console.log('  英雄榜单同步:', updated, '/', rankings.heroes.length, '（数据日期 ' + (heroStatDate || '—') + '）')
  } catch (err) {
    console.warn('  英雄榜单同步失败，保留原快照：', err.message)
  }

  const finalDate = statDate || heroStatDate || rankings.meta.date
  rankings.meta.date = finalDate
  rankings.meta.detailDate = statDate || finalDate
  rankings.meta.detailSource = '101.qq.com 海克斯详情接口（海克斯大乱斗 · 国服）'
  fs.writeFileSync(rankingsPath, JSON.stringify(rankings))

  const sizes = ids.map((id) => {
    const f = path.join(outDir, `${id}.json`)
    return fs.existsSync(f) ? fs.statSync(f).size : 0
  })
  console.log('海克斯详情抓取完成')
  console.log('  成功:', results.size, '/', ids.length, ' 失败:', failures.length)
  if (failures.length) console.log('  失败样例:', JSON.stringify(failures.slice(0, 8)))
  console.log('  数据日期:', statDate || '—')
  console.log('  文件合计:', (sizes.reduce((a, b) => a + b, 0) / 1024).toFixed(1), 'KB，单文件最大', (Math.max(...sizes) / 1024).toFixed(1), 'KB')
}
main().catch((err) => {
  console.error(err)
  process.exit(1)
})
