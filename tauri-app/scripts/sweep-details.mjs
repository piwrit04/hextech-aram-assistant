// 开发期全量冒烟：通过 CDP 逐个打开 全部英雄详情、全部海克斯详情、13 篇攻略详情，
// 检查标题、内容行、错误态与控制台异常。需要应用带 --remote-debugging-port 启动。
// 用法：node scripts/sweep-details.mjs [--port 9222] [--only heroes|augments|guides]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const args = process.argv.slice(2)
const getArg = (name, fallback = null) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const port = getArg('--port', '9222')
const only = getArg('--only')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 与 verify-ui 一致：优先读取运行时更新后的 active 数据，未更新过用安装包内置数据
import os from 'node:os'
const ACTIVE_DIR = path.join(os.homedir(), 'AppData', 'Roaming', 'com.hextech.archive', 'data', 'active')
const rankings = JSON.parse(fs.readFileSync(fs.existsSync(path.join(ACTIVE_DIR, 'rankings.json')) ? path.join(ACTIVE_DIR, 'rankings.json') : path.join(root, 'src/data/rankings.json'), 'utf8'))
const heroes = rankings.heroes
const augments = rankings.augments

const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
const target = targets.find((t) => t.type === 'page')
if (!target) throw new Error('没有找到页面调试目标')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  ws.onopen = resolve
  ws.onerror = reject
})
let seq = 0
const pending = new Map()
const consoleErrors = []
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result)
  } else if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push('exception: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text))
  } else if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
    consoleErrors.push(msg.params.type + ': ' + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200))
  }
}
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
await send('Runtime.enable')
await send('Page.enable')

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text)
  return res.result.value
}

async function waitUntil(expr, timeout = 6000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      if (await evaluate(`Boolean(${expr})`)) return true
    } catch {
      /* 页面切换瞬间可能取不到，重试 */
    }
    await sleep(50)
  }
  return false
}

const pressEsc = () =>
  evaluate(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true)`)
const click = (selector, index = 0) =>
  evaluate(`(() => { const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}]; if (!el) return false; el.click(); return true })()`)

const failures = []
const stats = { heroes: 0, augments: 0, guides: 0, guideHeroLinks: 0 }
const fail = (kind, id, name, reason) => failures.push({ kind, id, name, reason })

async function ensureRanking() {
  if (await evaluate(`Boolean(document.querySelector('.ranking-view'))`)) return
  await evaluate(`(() => { const nav = [...document.querySelectorAll('.nav-item')].find((n) => n.innerText.includes('强度排行')); nav && nav.click(); return true })()`)
  await waitUntil(`document.querySelector('.rank-row')`, 6000)
}

async function sweepHeroes() {
  await ensureRanking()
  await click('.tab', 0)
  await waitUntil(`document.querySelector('.ranking-view .rank-row')`, 5000)
  for (let i = 0; i < heroes.length; i++) {
    // 表格行顺序按当前排序（同值时按原始排名），与 JSON 数组顺序可能不同：以实际点击行的名字为准
    const rowName = await evaluate(`document.querySelectorAll('.ranking-view .rank-row')[${i}]?.querySelector('.name')?.innerText.trim() || ''`)
    if (!(await click('.rank-row', i))) {
      fail('hero', i, rowName, '行点击失败')
      continue
    }
    const ok = await waitUntil(
      `document.querySelector('.hero-detail') && document.querySelector('.hero-detail h1') && document.querySelectorAll('.hero-detail .pair-row').length > 0`,
      7000,
    )
    if (!ok) {
      const title = await evaluate(`document.querySelector('.hero-detail h1')?.innerText || ''`)
      const errBtn = await evaluate(`Boolean(document.querySelector('.hero-detail .state-btn'))`)
      fail('hero', i, rowName, errBtn ? '错误态' : title ? '推荐海克斯未渲染 (' + title + ')' : '详情页未出现')
    } else {
      const title = await evaluate(`document.querySelector('.hero-detail h1').innerText.trim()`)
      if (title !== rowName) fail('hero', i, rowName, '标题不一致: ' + title)
      else stats.heroes++
    }
    await pressEsc()
    await waitUntil(`document.querySelector('.ranking-view .rank-row')`, 5000)
  }
}

async function sweepAugments() {
  await ensureRanking()
  await click('.tab', 1)
  await waitUntil(`document.querySelectorAll('.ranking-view .rank-row').length > 0`, 5000)
  for (let i = 0; i < augments.length; i++) {
    const a = augments[i]
    const rowName = await evaluate(`document.querySelectorAll('.ranking-view .rank-row')[${i}]?.querySelector('.name')?.innerText.trim() || ''`)
    if (!(await click('.rank-row', i))) {
      fail('augment', i, rowName, '行点击失败')
      continue
    }
    const ok = await waitUntil(
      `document.querySelector('.augment-detail') && document.querySelector('.augment-detail h1') && document.querySelectorAll('.augment-detail .pair-row').length > 0`,
      7000,
    )
    if (!ok) {
      const errBtn = await evaluate(`Boolean(document.querySelector('.augment-detail .state-btn'))`)
      fail('augment', i, rowName, errBtn ? '错误态' : '适配英雄未渲染')
    } else {
      const title = await evaluate(`document.querySelector('.augment-detail h1').innerText.trim()`)
      if (title !== rowName) fail('augment', i, rowName, '标题不一致: ' + title)
      else stats.augments++
    }
    await pressEsc()
    await waitUntil(`document.querySelector('.ranking-view .rank-row')`, 5000)
  }
  await click('.tab', 0)
  await sleep(300)
}

async function sweepGuides() {
  await evaluate(`(() => { const nav = [...document.querySelectorAll('.nav-item')].find((n) => n.innerText.includes('攻略')); nav.click(); return true })()`)
  await waitUntil(`document.querySelectorAll('.guide-card').length >= 13`, 6000)
  const total = await evaluate(`document.querySelectorAll('.guide-card').length`)
  for (let i = 0; i < total; i++) {
    const before = await evaluate(`document.querySelectorAll('.guide-card')[${i}]?.querySelector('h3, strong, .guide-name')?.innerText || ''`)
    await click('.guide-card', i)
    const ok = await waitUntil(
      `document.querySelector('.guide-detail') && document.querySelectorAll('.fit-row').length > 0 && document.querySelector('.hero-head')`,
      7000,
    )
    if (!ok) {
      fail('guide', i, before, '攻略详情未渲染')
      await pressEsc()
      await waitUntil(`document.querySelectorAll('.guide-card').length >= 13`, 5000)
      continue
    }
    const title = await evaluate(`document.querySelector('.guide-detail h1').innerText.trim()`)
    if (!title) fail('guide', i, before, '标题为空')
    else stats.guides++
    // 从适配列表点进第 3 个英雄，再 Esc 回到同一篇攻略
    const linkOk = await click('.fit-link', 2)
    if (linkOk) {
      const heroOk = await waitUntil(`document.querySelector('.hero-detail') && document.querySelectorAll('.hero-detail .pair-row').length > 0`, 7000)
      if (!heroOk) fail('guide', i, title, '适配英雄链接未进入英雄详情')
      else {
        const heroTitle = await evaluate(`document.querySelector('.hero-detail h1')?.innerText.trim() || ''`)
        await pressEsc()
        const backOk = await waitUntil(`document.querySelector('.guide-detail') && document.querySelector('.guide-detail h1')?.innerText.trim() === ${JSON.stringify(title)}`, 6000)
        if (!backOk) fail('guide', i, title, '从英雄详情返回攻略失败')
        else stats.guideHeroLinks++
        if (!heroTitle) fail('guide', i, title, '跳转英雄标题为空')
      }
    } else {
      fail('guide', i, title, '未找到适配英雄链接')
    }
    await pressEsc()
    await waitUntil(`document.querySelectorAll('.guide-card').length >= 13`, 6000)
  }
}

const started = Date.now()
const runners = [
  ['heroes', sweepHeroes],
  ['augments', sweepAugments],
  ['guides', sweepGuides],
]
for (const [name, fn] of runners) {
  if (only && only !== name) continue
  const t0 = Date.now()
  await fn()
  console.log(`[${name}] done in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
}

console.log('stats', JSON.stringify(stats), 'elapsed', ((Date.now() - started) / 1000).toFixed(1) + 's')
console.log('failures', failures.length)
for (const f of failures.slice(0, 40)) console.log('  -', f.kind, f.id, f.name, '=>', f.reason)
console.log('console issues', consoleErrors.length)
for (const e of [...new Set(consoleErrors)].slice(0, 20)) console.log('  *', e)
const report = { at: new Date().toISOString(), stats, failures, consoleErrors: [...new Set(consoleErrors)] }
fs.writeFileSync(path.join(root, '.cache/sweep-report.json'), JSON.stringify(report, null, 2))
ws.close()
process.exit(failures.length || consoleErrors.length ? 1 : 0)
