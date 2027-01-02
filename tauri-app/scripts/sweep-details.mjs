// 开发期全量冒烟：通过 CDP 逐个打开 全部英雄详情（173）与 全部海克斯详情（240），
// 检查标题、关键内容、错误态与控制台异常。需要应用带 --remote-debugging-port 启动。
// 用法：node scripts/sweep-details.mjs [--port 9222] [--only heroes|augments]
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

const rankings = JSON.parse(fs.readFileSync(path.join(root, 'src/data/rankings.json'), 'utf8'))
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
    const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200)
    if (!/Download the Vue Devtools/i.test(text)) consoleErrors.push(msg.params.type + ': ' + text)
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

async function waitUntil(expr, timeout = 6000, step = 50) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      if (await evaluate(`Boolean(${expr})`)) return true
    } catch {
      /* 页面切换瞬间可能取不到，重试 */
    }
    await sleep(step)
  }
  return false
}

const pressEsc = () => evaluate(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true)`)
const click = (selector, index = 0) =>
  evaluate(`(() => { const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}]; if (!el) return false; el.click(); return true })()`)
const setInput = (value) =>
  evaluate(`(() => { const i = document.querySelector('.aug-search input'); if (!i) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)

const failures = []
const stats = { heroes: 0, augments: 0 }
const fail = (kind, id, name, reason) => failures.push({ kind, id, name, reason })

async function ensureRanking() {
  if (await evaluate(`Boolean(document.querySelector('.ranking-view'))`)) return
  await evaluate(`(() => { const nav = [...document.querySelectorAll('.nav-item')].find((n) => n.innerText.includes('强度排行')); nav && nav.click(); return true })()`)
  await waitUntil(`document.querySelector('.rank-row')`, 6000)
}

async function sweepHeroes() {
  await ensureRanking()
  await waitUntil(`document.querySelectorAll('.ranking-view .rank-row').length > 0`, 6000)
  const total = await evaluate(`document.querySelectorAll('.ranking-view .rank-row').length`)
  for (let i = 0; i < total; i++) {
    const rowName = await evaluate(`document.querySelectorAll('.ranking-view .rank-row')[${i}]?.querySelector('.name')?.innerText.trim() || ''`)
    if (!(await click('.rank-row', i))) {
      fail('hero', i, rowName, '行点击失败')
      continue
    }
    const ok = await waitUntil(
      `document.querySelector('.hero-detail') && document.querySelector('.hero-detail h1') && document.querySelectorAll('.hero-detail .pairs-card .pair-row').length > 0`,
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
  await evaluate(`(() => { const nav = [...document.querySelectorAll('.nav-item')].find((n) => n.innerText.trim() === '海克斯排行'); nav && nav.click(); return true })()`)
  await waitUntil(`document.querySelectorAll('.aug-card').length === ${augments.length}`, 8000)
  for (let i = 0; i < augments.length; i++) {
    const a = augments[i]
    if (!(await setInput(a.name))) {
      fail('augment', a.id, a.name, '搜索框不存在')
      continue
    }
    const found = await waitUntil(`[...document.querySelectorAll('.aug-card .card-name')].some((e) => e.innerText.trim() === ${JSON.stringify(a.name)})`, 3000, 40)
    if (!found) {
      fail('augment', a.id, a.name, '搜索结果里没有精确命名的卡片')
      continue
    }
    await evaluate(`(() => { const card = [...document.querySelectorAll('.aug-card')].find((c) => c.querySelector('.card-name')?.innerText.trim() === ${JSON.stringify(a.name)}); card && card.click(); return true })()`)
    const ok = await waitUntil(
      `document.querySelector('.augment-detail') && document.querySelector('.augment-detail h1') && (document.querySelectorAll('.augment-detail .sec .pair-row').length > 0 || document.querySelector('.augment-detail .inline-empty'))`,
      7000,
    )
    if (!ok) {
      const errBtn = await evaluate(`Boolean(document.querySelector('.augment-detail .state-btn'))`)
      fail('augment', a.id, a.name, errBtn ? '错误态' : '适配英雄未渲染')
    } else {
      const title = await evaluate(`document.querySelector('.augment-detail h1').innerText.trim()`)
      const timing = await evaluate(`document.querySelectorAll('.augment-detail .timing-card').length`)
      if (title !== a.name) fail('augment', a.id, a.name, '标题不一致: ' + title)
      else if (!(timing >= 3 && timing <= 4)) fail('augment', a.id, a.name, '拿取时机卡片数=' + timing)
      else stats.augments++
    }
    await click('.augment-detail .flat-btn', 0)
    await waitUntil(`document.querySelectorAll('.aug-card').length === ${augments.length}`, 6000)
    if (i % 40 === 39) console.log(`  … augment ${i + 1}/${augments.length}`)
  }
}

const started = Date.now()
const runners = [
  ['heroes', sweepHeroes],
  ['augments', sweepAugments],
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
process.exit(failures.length || consoleErrors.length ? 1 : 0)
