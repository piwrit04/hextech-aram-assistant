// 验收自检（2027-01 改版）：通过 CDP 在真实页面里核对设计标准、数据、原生交互与深浅色。
// 用法：先启动带远程调试端口的应用或 vite preview + Chromium；node scripts/verify-ui.mjs（可选 CDP_PORT=9222）
import fs from 'node:fs'
import path from 'node:path'

const DS = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/data/rankings.json'), 'utf8'))
const yasuo = DS.heroes.find((h) => h.name === '亚索')
const yasuoExtra = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'public/data/hero-extras', `${yasuo.id}.json`), 'utf8'))
const yasuoPrismatic = yasuoExtra.augments.filter((a) => a.level === 'prismatic').length
const aug1134Extra = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'public/data/augment-extras/1134.json'), 'utf8'))
const tierCounts = DS.heroes.reduce((acc, h) => ((acc[h.tier] = (acc[h.tier] || 0) + 1), acc), {})
const augTierCounts = DS.augments.reduce((acc, a) => ((acc[a.tier] = (acc[a.tier] || 0) + 1), acc), {})
const lowestHero = [...DS.heroes].sort((a, b) => a.wr - b.wr || a.rank - b.rank)[0]
const assasinCount = DS.heroes.filter((h) => h.roles.includes('刺客')).length
console.log(`数据集：${DS.meta.patch} · ${DS.meta.date} · ${DS.heroes.length} 英雄 / ${DS.augments.length} 海克斯 · 英雄档位 ${JSON.stringify(tierCounts)} · 海克斯梯度 ${JSON.stringify(augTierCounts)}`)

const port = process.env.CDP_PORT || '9222'
const shotDir = path.resolve(process.cwd(), '.cache/verify')
fs.mkdirSync(shotDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
const target = targets.find((t) => t.type === 'page' && /localhost|tauri|127\.0\.0\.1/.test(t.url || '')) || targets.find((t) => t.type === 'page')
if (!target) throw new Error('no page target（请确认应用带远程调试端口启动）')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((res, rej) => ((ws.onopen = res), (ws.onerror = rej)))
let seq = 0
const pending = new Map()
const consoleIssues = []
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id)
    pending.delete(msg.id)
    msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result)
  } else if (msg.method === 'Runtime.exceptionThrown') {
    consoleIssues.push('exception: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text))
  } else if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
    const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)
    if (!text.includes('[vite]') && !text.includes('DevTools')) consoleIssues.push(msg.params.type + ': ' + text)
  }
}
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
const shot = async (name) => {
  const s = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join(shotDir, name), Buffer.from(s.data, 'base64'))
}
const waitFor = async (expr, timeout = 8000) => {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      if (await evaluate(`Boolean(${expr})`)) return true
    } catch {
      /* 切换瞬间重试 */
    }
    await sleep(70)
  }
  return false
}
const results = []
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  results.push({ name, ok, actual })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} :: ${JSON.stringify(actual)}${ok ? '' : ' != ' + JSON.stringify(expected)}`)
}
const checkTrue = (name, ok, info = '') => {
  results.push({ name, ok: Boolean(ok), actual: info })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? ' :: ' + info : ''}`)
}
const section = (title) => console.log(`\n—— ${title} ——`)
const clickSel = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true })()`)
const clickText = (sel, text) =>
  evaluate(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((n) => n.innerText.includes(${JSON.stringify(text)})); if (!el) return false; el.click(); return true })()`)
const setInput = (sel, value) =>
  evaluate(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); if (!i) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
const openAugCard = (name) => evaluate(`(() => { const c = [...document.querySelectorAll('.aug-card')].find((x) => x.querySelector('.card-name')?.innerText.trim() === ${JSON.stringify(name)}); if (!c) return false; c.click(); return true })()`)
const goNav = async (id) => {
  await evaluate(`document.querySelector('[data-nav="${id}"]')?.click()`)
  await sleep(550)
}
const hoverAt = async (x, y, ms = 500) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await sleep(ms)
}
const hoverSel = async (sel, ms = 500) => {
  const r = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) } })()`)
  if (!r) return null
  await hoverAt(r.x, r.y, ms)
  return evaluate(`(() => { const t = document.querySelector('.app-tooltip'); if (!t || !t.classList.contains('is-visible')) return { shown: false }; const b = t.getBoundingClientRect(); return { shown: true, text: t.innerText, placement: t.dataset.placement, top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) } })()`)
}
const moveAway = () => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })

const cardTitleCheck = (scope) => `(() => { const pick = (cards) => [...cards].map((c) => { const t = c.querySelector('h2, h3, .board-title'); if (!t) return null; const cr = c.getBoundingClientRect(); const tr = t.getBoundingClientRect(); const st = getComputedStyle(t); return { text: t.innerText.replace(/\\s+/g, ' ').trim(), size: st.fontSize, lh: st.lineHeight, weight: st.fontWeight, left: Math.round(tr.left - cr.left), top: Math.round(tr.top - cr.top) } }).filter(Boolean); return pick(document.querySelectorAll(${JSON.stringify(scope)})) })()`

await send('Runtime.enable')
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
await evaluate(`localStorage.clear()`)
await send('Page.reload')
await sleep(1300)
await waitFor(`document.querySelector('.quick-card')`)
await sleep(300)

/* ================= 0. 数据集 / 首页 / 壳层 ================= */
section('0. 数据集与首页、壳层')
check('英雄 T 级采用 101 后端 S/A/B/C 映射（T0 21 / T1 26 / T2 48 / T3 78）', tierCounts, { T0: 21, T1: 26, T2: 48, T3: 78 })
check('海克斯梯度按 101 前端百分位公式（剔除占位后 239 个：T0 10 / T1 26 / T2 36 / T3 24 / T4 143）', augTierCounts, { T0: 10, T1: 26, T2: 36, T3: 24, T4: 143 })
const extrasDir = path.resolve(process.cwd(), 'public/data/augment-extras')
const fitMismatch = []
let zeroFit = 0
for (const a of DS.augments) {
  const ex = JSON.parse(fs.readFileSync(path.join(extrasDir, a.id + '.json'), 'utf8'))
  const pos = (ex.heroes || []).filter((h) => Number(h.lift) > 0).sort((x, y) => (Number(y.lift) || 0) - (Number(x.lift) || 0))
  if (!pos.length) zeroFit++
  if ((a.fitCount || 0) !== pos.length || JSON.stringify(a.fitHeroes || []) !== JSON.stringify(pos.slice(0, 5).map((h) => h.id))) fitMismatch.push(a.id)
}
check('适配英雄数据只统计正收益英雄：239 个海克斯 fitCount = 正收益英雄数、fitHeroes = 正收益前 5（0 位时为空，共 16 个）', { mismatches: fitMismatch.length, zeroPositive: zeroFit }, { mismatches: 0, zeroPositive: 16 })
checkTrue('不再存在「无正收益却有计数」的海克斯（fitCount 为 0 时必须没有头像）', DS.augments.every((a) => (a.fitCount === 0 ? (a.fitHeroes || []).length === 0 : (a.fitHeroes || []).length > 0)), JSON.stringify({ zero: DS.augments.filter((a) => a.fitCount === 0).length }))
checkTrue('海克斯详情数据齐备（1134：31 位英雄、4 轮拿取时机、胜率 57.82）', aug1134Extra.heroes.length === 31 && aug1134Extra.timing.length === 4 && aug1134Extra.overview.wr === 57.82, JSON.stringify({ h: aug1134Extra.heroes.length, t: aug1134Extra.timing.length, wr: aug1134Extra.overview.wr }))
checkTrue('首页已移除「特殊玩法攻略」入口，改为「海克斯排行」', await evaluate(`(() => { const t = document.querySelector('.quick-grid')?.innerText || ''; return t.includes('海克斯排行') && !t.includes('特殊玩法') })()`))
check('首页白卡片标题：字号 15/20 700、统一位于卡片左上 (19, 17)', await evaluate(cardTitleCheck('.home-view .board')), [{ text: '英雄胜率 Top 3', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 }, { text: '海克斯胜率 Top 3', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 }])
const homeWr = await evaluate(`(() => [...document.querySelectorAll('.home-view .board-val')].map((e) => { const s = e.querySelector('small'); return { text: e.innerText.replace(/\\s+/g, ''), cls: e.className.includes('is-high') ? 'is-high' : e.className.includes('is-low') ? 'is-low' : '', color: getComputedStyle(e).color, smallColor: s ? getComputedStyle(s).color : '', smallOpacity: s ? getComputedStyle(s).opacity : '' } }))()`)
checkTrue('首页胜率速览：6 个胜率按 50% 分界着色（前 3 全 ≥50% 为绿），百分号与数字同色（opacity .72）', homeWr.length === 6 && homeWr.every((x) => x.cls === 'is-high' && x.color === 'rgb(21, 128, 61)' && x.smallColor === x.color && x.smallOpacity === '0.72'), JSON.stringify(homeWr))
await shot('desktop-00-home.png')

await goNav('ranking')
await waitFor(`document.querySelector('.rank-row')`)
check('侧边导航：7 项 + 分组 [对局, 数据]，攻略已替换为海克斯排行', await evaluate(`({ items: [...document.querySelectorAll('.nav-item')].map(n => n.querySelector('.nav-text')?.innerText.trim()), groups: [...document.querySelectorAll('.nav-group-label')].map(n => n.innerText.trim()) })`), { items: ['首页', '资料', '对局中', '强度排行', '海克斯排行', '查分', '设置'], groups: ['对局', '数据'] })
const shell = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const nav = document.querySelector('.nav-item'); const pill = document.querySelector('.nav-pill'); const active = document.querySelector('.nav-item.is-active')
  const label = document.querySelector('.nav-group-label'); const slogan = document.querySelector('.brand-slogan'); const navEl = document.querySelector('.nav')
  const toggle = document.querySelector('.sidebar .sidebar-toggle'); const sr = document.querySelector('.sidebar').getBoundingClientRect(); const tg = toggle.getBoundingClientRect()
  return { navRadius: cs(nav).borderRadius, pillRadius: cs(pill).borderRadius, navH: cs(nav).height, navGap: cs(navEl).rowGap, activeBg: cs(pill).backgroundColor, activeColor: cs(active).color, labelMt: cs(label).marginTop, labelSize: cs(label).fontSize, sloganH: cs(slogan).height, toggleInSidebar: !!toggle && !document.querySelector('.topbar .sidebar-toggle'), rightInset: Math.round(sr.right - tg.right), bottomInset: Math.round(sr.bottom - tg.bottom), toggleLabel: toggle.getAttribute('aria-label') }
})()`)
checkTrue('侧边栏：项高 34 / 圆角 12 / 间距 2 / 选中纯粉白字；分组标题 11px 上距 10；slogan 槽位 16', shell.navRadius === '12px' && shell.pillRadius === '12px' && shell.navH === '34px' && shell.navGap === '2px' && shell.activeBg === 'rgb(238, 112, 147)' && shell.activeColor === 'rgb(255, 255, 255)' && shell.labelMt === '10px' && shell.labelSize === '11px' && shell.sloganH === '16px', JSON.stringify(shell))
checkTrue('展开/收起按钮在侧边栏底部右侧（距右 ≤24、距底 ≤24），顶栏不再有', shell.toggleInSidebar && shell.rightInset <= 24 && shell.bottomInset <= 24 && shell.toggleLabel === '收起侧边栏', JSON.stringify({ right: shell.rightInset, bottom: shell.bottomInset, label: shell.toggleLabel }))
const sideTail = await evaluate(`(() => { const tail = document.querySelector('.nav-tail'); const btn = tail?.querySelector('[data-nav="settings"]'); const lastData = document.querySelector('[data-nav="score"]'); const foot = document.querySelector('.sidebar-foot'); if (!tail || !btn) return null; const tr = tail.getBoundingClientRect(); const lr = lastData.getBoundingClientRect(); const fr = foot.getBoundingClientRect(); const cs = getComputedStyle(tail, '::before'); return { belowData: tr.top > lr.bottom + 16, aboveFoot: tr.bottom <= fr.top + 1, hasDivider: cs.height === '1px' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)', settingsLabel: btn.innerText.trim(), groupTitles: [...document.querySelectorAll('.nav-group-label')].map((n) => n.innerText.trim()) } })()`)
checkTrue('侧边栏：「设置」单独钉在导航底部（数据分组下方、状态区上方），上方有分割线，不额外设分组标题', sideTail && sideTail.belowData && sideTail.aboveFoot && sideTail.hasDivider && sideTail.settingsLabel === '设置' && sideTail.groupTitles.join(',') === '对局,数据', JSON.stringify(sideTail))

/* ================= 1. 浅色令牌 ================= */
section('1. 浅色设计令牌')
const tk = await evaluate(`(() => { const r = getComputedStyle(document.documentElement); const g = k => r.getPropertyValue(k).trim().toLowerCase(); return { primary: g('--primary'), tooltip: g('--tooltip-bg'), win: g('--win-text'), loss: g('--loss-text'), rControl: g('--radius-control'), rCard: g('--radius-card'), rInner: g('--radius-inner'), rXs: g('--radius-xs'), rPill: g('--radius-pill'), augTile: g('--aug-tile-bg'), kbdBg: g('--kbd-bg'), searchW: g('--search-w'), searchPanelW: g('--search-panel-w') } })()`)
checkTrue('浅色令牌：唯一高亮粉 #ee7093（tooltip 同色）、高绿 #15803d / 低红 #c22f4c', tk.primary === '#ee7093' && tk.tooltip === '#ee7093' && tk.win === '#15803d' && tk.loss === '#c22f4c', JSON.stringify(tk))
checkTrue('圆角统一：卡片 16 / 控件与内嵌块 12 / 小件 6 / 标签 9999；图标底衬深紫渐变；键帽白底；搜索 384/600', tk.rControl === '12px' && tk.rCard === '16px' && tk.rInner === '12px' && tk.rXs === '6px' && tk.rPill === '9999px' && tk.augTile.includes('linear-gradient') && tk.augTile.includes('#453659') && ['#fff', '#ffffff'].includes(tk.kbdBg) && tk.searchW === '384px' && tk.searchPanelW === '600px', JSON.stringify(tk))

/* ================= 2. 强度排行（英雄榜） ================= */
section('2. 强度排行（英雄榜）')
const rank = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const tabs = [...document.querySelectorAll('.toolbar .tab')].map((b) => ({ text: b.innerText.replace(/\\s+/g, ' ').trim(), disabled: b.disabled, active: b.classList.contains('is-active'), soon: b.classList.contains('is-soon') }))
  const row = document.querySelector('.rank-row'); const head = document.querySelector('.table-head')
  const sc = document.querySelector('.rank-scroll'); const card = document.querySelector('.table-card')
  const sr = sc.getBoundingClientRect(); const cr = card.getBoundingClientRect()
  const bestPad = cs(row.querySelector('.cell-best')).paddingLeft
  const badge = row.querySelector('.tier-badge'); const stop = badge?.querySelector('.tier-stop-hi'); const fill = badge?.querySelector('.tier-body')?.getAttribute('fill') || ''
  const thBest = document.querySelector('.th-best'); const tr = document.createRange(); tr.selectNodeContents(thBest); const tb = tr.getBoundingClientRect(); const ab = row.querySelector('.best-augs')?.getBoundingClientRect(); const cb = thBest.getBoundingClientRect()
  const cx = (b) => Math.round(((b.left + b.right) / 2) * 10) / 10
  const bestCenter = { head: cx(tb), content: ab ? cx(ab) : 0, col: cx(cb) }
  return { title: document.querySelector('.page-head h1')?.innerText.trim(), headText: document.querySelector('.page-head')?.innerText.replace(/\\s+/g, ' ').trim(), hasSubtitle: !!document.querySelector('.page-head .head-meta') || !!document.querySelector('.page-head p'), avatarW: Math.round(row.querySelector('.avatar')?.getBoundingClientRect().width || 0), tabs, rows: document.querySelectorAll('.rank-row').length, first: row.querySelector('.name')?.innerText.trim(), firstWr: row.querySelector('.wr')?.innerText.replace(/\\s+/g, ''), tierText: badge?.innerText.trim(), tierGem: !!badge?.querySelector('svg .tier-body'), tierClip: cs(badge).clipPath, tierFillOk: fill.startsWith('url(#tier-gem-'), tierStop: stop ? cs(stop).stopColor : '', bestCenter, augCount: row.querySelectorAll('.cell-best .aug-icon').length, bestPad: cs(row.querySelector('.cell-best')).paddingLeft, scrollW: sc.offsetWidth - sc.clientWidth, cardRight: Math.round(cr.right), scrollRight: Math.round(sr.right), pageScrolls: document.documentElement.scrollHeight > window.innerHeight + 1 }
})()`)
check('强度排行：标题独占一行、无副标题 + 模式按钮组 [召唤师峡谷 待开放(禁用), 海克斯大乱斗(选中)]', { title: rank.title, head: rank.headText, subtitle: rank.hasSubtitle, tabs: rank.tabs.map((t) => `${t.text}|${t.disabled}|${t.active}|${t.soon}`) }, { title: '强度排行', head: '强度排行', subtitle: false, tabs: ['召唤师峡谷 待开放|true|false|true', '海克斯大乱斗|false|true|false'] })
checkTrue('英雄榜 173 行、首位亚索 T0（自有六边形晶石徽章：SVG 渐变 + 紫色 #8a4ff0 起，不再用盾形裁剪）、胜率 58.94%', rank.rows === 173 && rank.first === '亚索' && rank.tierText === 'T0' && rank.tierGem && rank.tierClip === 'none' && rank.tierFillOk && rank.tierStop === 'rgb(138, 79, 240)' && rank.firstWr === '58.94%', JSON.stringify({ first: rank.first, tier: rank.tierText, gem: rank.tierGem, clip: rank.tierClip, fill: rank.tierFillOk, stop: rank.tierStop, wr: rank.firstWr, rows: rank.rows }))
checkTrue('推荐海克斯列：表头文字与 5 枚图标同轴居中（对齐列中心，三者偏差 ≤1px）、图标为 span 非按钮嵌套', rank.augCount === 5 && Math.abs(rank.bestCenter.head - rank.bestCenter.col) <= 1 && Math.abs(rank.bestCenter.content - rank.bestCenter.col) <= 1, JSON.stringify({ n: rank.augCount, ...rank.bestCenter }))
check('英雄头像 36px（略微放大，弱化素材自带黑边）', rank.avatarW, 36)
await sleep(300)
const rankGeo = await evaluate(`(() => { const R = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), h: Math.round(b.height), w: Math.round(b.width) } }; const sc = document.querySelector('.rank-scroll'); const card = document.querySelector('.table-card'); const chip = document.querySelector('.toolbar .count-chip'); const h1 = document.querySelector('.page-head h1'); const tb = document.querySelector('.page-toolbar'); return { h1: R(h1), tb: R(tb), chip: R(chip), card: R(card), sc: R(sc), scrollW: sc.offsetWidth - sc.clientWidth, titleGap: Math.round(tb.getBoundingClientRect().top - h1.getBoundingClientRect().bottom), pageScroll: document.documentElement.scrollHeight > innerHeight + 1 } })()`)
checkTrue('强度排行布局：标题顶 82 / 高 28，标题底到工具栏 18，工具栏顶 128 / 高 36；筛选与计数右缘对齐列表右缘；仅列表区滚动', rankGeo.h1.t === 82 && rankGeo.h1.h === 28 && rankGeo.tb.t === 128 && rankGeo.tb.h === 36 && rankGeo.titleGap === 18 && rankGeo.chip.r === rankGeo.card.r && rankGeo.card.r === rankGeo.sc.r - (rankGeo.scrollW + 14) && rankGeo.scrollW === 10 && !rankGeo.pageScroll, JSON.stringify(rankGeo))
checkTrue('表格滚动条落在卡片外部：滚动容器有 ≥8px 滚动条槽，卡片右缘在滚动条左侧；整页本身不滚动', rank.scrollW >= 8 && rank.cardRight <= rank.scrollRight - rank.scrollW && rank.scrollRight - rank.scrollW - rank.cardRight >= 8 && !rank.pageScrolls, JSON.stringify({ scrollW: rank.scrollW, cardRight: rank.cardRight, scrollRight: rank.scrollRight, pageScrolls: rank.pageScrolls }))

await clickText('.toolbar .tab', '召唤师峡谷')
await sleep(250)
checkTrue('点击「召唤师峡谷」不切换模式（仍为海克斯大乱斗）', await evaluate(`document.querySelector('.toolbar .tab.is-active')?.innerText.includes('海克斯大乱斗')`))

await evaluate(`document.querySelector('.rank-scroll').scrollTop = 420`)
await sleep(500)
const scrolled = await evaluate(`(() => { const sc = document.querySelector('.rank-scroll'); const head = document.querySelector('.table-head'); const hr = head.getBoundingClientRect(); const sr = sc.getBoundingClientRect(); return { top: sc.scrollTop, headTop: Math.round(hr.top), boxTop: Math.round(sr.top), btt: !!document.querySelector('.back-top'), h1Top: Math.round(document.querySelector('.page-head h1').getBoundingClientRect().top), tbTop: Math.round(document.querySelector('.page-toolbar').getBoundingClientRect().top) } })()`)
checkTrue('表格内滚动 420px：表头吸顶（距容器顶 ≤1px）、标题与工具栏固定不动、整页不动、右下角出现回顶按钮', scrolled.top === 420 && Math.abs(scrolled.headTop - scrolled.boxTop) <= 1 && scrolled.btt && scrolled.h1Top === 82 && scrolled.tbTop === 128, JSON.stringify(scrolled))
await shot('desktop-01-ranking-heroes.png')
await clickSel('.back-top')
await sleep(1000)
checkTrue('点击回顶按钮：表格回到顶部且按钮自动消失', await evaluate(`document.querySelector('.rank-scroll').scrollTop === 0 && !document.querySelector('.back-top')`))

await clickText('.th-sort', '胜率')
await sleep(450)
check('点击胜率表头切为升序，首位为胜率最低的英雄', await evaluate(`document.querySelector('.rank-row .name')?.innerText.trim()`), lowestHero.name)
await clickText('.th-sort', '胜率')
await sleep(450)
check('再次点击恢复降序，首位回到亚索', await evaluate(`document.querySelector('.rank-row .name')?.innerText.trim()`), '亚索')

await clickSel('.toolbar .select-trigger')
await sleep(250)
await clickText('.select-option', '刺客')
await sleep(400)
check('定位筛选「刺客」生效', await evaluate(`document.querySelectorAll('.rank-row').length`), assasinCount)
await clickSel('.toolbar .select-trigger')
await sleep(250)
await clickText('.select-option', '全部定位')
await sleep(400)

/* ================= 3. 全局搜索 ================= */
section('3. 全局搜索')
const trig = await evaluate(`(() => { const cs = (el, p) => getComputedStyle(el, p); const t = document.querySelector('.search-trigger'); const r = t.getBoundingClientRect(); const ks = [...t.querySelectorAll('.kbd')]; const k = cs(ks[0]); const last = ks[ks.length - 1].getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), radius: cs(t).borderRadius, beam: cs(t, '::before').animationName, keys: ks.map((x) => x.innerText.trim()), kbdH: k.height, kbdR: k.borderRadius, kbdPad: k.padding, kbdMinW: k.minWidth, kbdFont: k.fontSize, kbdShadow: k.boxShadow, gap: Math.round(ks[1].getBoundingClientRect().left - ks[0].getBoundingClientRect().right), rightInset: Math.round(r.right - last.right) } })()`)
checkTrue('搜索触发器 384×36 圆角 12、双键帽 20 高/圆角 5/间距 3 贴右、流光描边动画', trig.w === 384 && trig.h === 36 && trig.radius === '12px' && trig.beam.startsWith('search-beam-spin') && trig.keys.join('+') === 'Ctrl+K' && trig.kbdH === '20px' && trig.kbdR === '5px' && trig.kbdPad === '0px 5px' && trig.kbdMinW === '20px' && trig.kbdFont === '11px' && trig.kbdShadow.includes('-2px') && trig.gap === 3 && trig.rightInset <= 10, JSON.stringify(trig))
await clickSel('.search-trigger')
await waitFor(`document.querySelector('.search-panel')`)
await sleep(350)
const modal = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const p = document.querySelector('.search-panel'); const r = p.getBoundingClientRect(); const i = document.querySelector('.search-input'); const f = document.querySelector('.search-panel .search-box'); return { w: Math.round(r.width), radius: cs(p).borderRadius, bg: cs(p).backgroundColor, inputH: Math.round(f.getBoundingClientRect().height), focused: document.activeElement === i, footer: !!document.querySelector('.search-foot'), escKbd: document.querySelectorAll('.search-panel .kbd').length } })()`)
checkTrue('搜索浮窗：600px 白卡圆角 16、输入框高 48、打开即聚焦、无底栏提示与 Esc 键帽', modal.w === 600 && modal.radius === '16px' && modal.bg === 'rgb(255, 255, 255)' && modal.inputH === 48 && modal.focused && !modal.footer && modal.escKbd === 0, JSON.stringify(modal))
await setInput('.search-input', '风男')
await sleep(450)
checkTrue('外号搜索：风男 → 亚索', await evaluate(`[...document.querySelectorAll('.search-result')].some((e) => e.innerText.includes('亚索'))`))
await shot('desktop-02-search-alias.png')
await setInput('.search-input', 'mscq')
await sleep(450)
checkTrue('拼音首字母模糊搜索：mscq → 秘术冲拳', await evaluate(`[...document.querySelectorAll('.search-result')].some((e) => e.innerText.includes('秘术冲拳'))`))
await setInput('.search-input', 'zzz不存在xyz')
await sleep(450)
checkTrue('搜索空态文案提示无结果', await evaluate(`/未找到|没有找到|无匹配/.test(document.querySelector('.search-panel')?.innerText || '')`))
await clickSel('.search-close')
await sleep(300)

/* ================= 4. 英雄详情（亚索） ================= */
section('4. 英雄详情（亚索）')
await waitFor(`document.querySelector('.rank-row')`)
await clickSel('.rank-row')
await waitFor(`document.querySelector('.hero-detail .pairs-card') && document.querySelector('.pairs-card .pair-row')`)
await sleep(500)
const hd = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const h1 = document.querySelector('.hero-detail h1')?.innerText.trim()
  const tags = document.querySelector('.hero-tags')?.innerText.trim()
  const tiles = [...document.querySelectorAll('.hero-head .stat-tile')].map((t) => ({ border: cs(t).borderTopWidth, radius: cs(t).borderRadius, bg: cs(t).backgroundColor, align: cs(t).alignItems }))
  const builds = [...document.querySelectorAll('.hero-grid .build-section')].filter((b) => !b.classList.contains('is-spell')).map((b) => { const starts = [...b.querySelectorAll('.bs-copy')].map((c) => Math.round(c.getBoundingClientRect().left)); const row = b.querySelector('.bs-row'); return { title: b.querySelector('h3').innerText.trim(), rail: row ? Math.round(parseFloat(cs(row).gridTemplateColumns.split(' ')[0])) : null, uniqueStarts: new Set(starts).size } })
  const spell = document.querySelector('.build-section.is-spell'); const spellRows = spell ? [...spell.querySelectorAll('.bs-row')].map((r) => ({ h: Math.round(r.getBoundingClientRect().height), align: cs(r).alignItems })) : []
  const skills = {}; document.querySelectorAll('.sk-step').forEach((s) => { skills[s.querySelector('b').innerText] = cs(s.querySelector('b')).backgroundColor })
  const fbody = document.querySelector('.pairs-card .fade-body')
  return { h1, tags, roleChips: document.querySelectorAll('.role-chip').length, guideCard: !!document.querySelector('.guide-card'), specialText: (document.querySelector('.hero-detail')?.innerText || '').includes('特殊玩法'), tiles, builds, spellRows, pairRows: document.querySelectorAll('.pairs-card .pair-row').length, pairMaxH: fbody ? cs(fbody).maxHeight : '', pairH: fbody ? Math.round(fbody.getBoundingClientRect().height) : 0, fadeBtn: !!document.querySelector('.pairs-card .fade-more'), fadeText: document.querySelector('.pairs-card .fade-more')?.innerText.replace(/\\s+/g, ' ').trim(), footUI: document.querySelectorAll('.pairs-card .fold-foot, .pairs-card .fold-btn, .pairs-card .fold-hint').length, rowRadius: cs(document.querySelector('.pairs-card .pair-row')).borderTopLeftRadius, skills, cardRadius: cs(document.querySelector('.hero-head')).borderRadius }
})()`)
check('英雄详情白卡片标题（出装 4 卡 / 技能加点 / 召唤师技能 / 推荐海克斯）：字号 15/20 700 全部相同，标题统一位于卡片左上 (19, 17)', await evaluate(cardTitleCheck('.hero-detail .hero-grid > .panel-card, .hero-detail .pairs-card')), [
  { text: '核心三件套', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
  { text: '鞋子', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
  { text: '单件装备', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
  { text: '出门装备', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
  { text: '技能加点', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
  { text: '召唤师技能', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
  { text: '推荐海克斯', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
])
checkTrue('英雄详情头部：亚索 / 纯文字定位「战士 · 刺客」/ 无胶囊标签 / 无特殊玩法卡片 / 卡片圆角 16', hd.h1 === '亚索' && hd.tags === '战士 · 刺客' && hd.roleChips === 0 && !hd.guideCard && !hd.specialText && hd.cardRadius === '16px', JSON.stringify({ h1: hd.h1, tags: hd.tags, chips: hd.roleChips, guide: hd.guideCard, special: hd.specialText }))
checkTrue('头部 4 个数据块为 B 级内嵌块（无描边、圆角 12、居中）', hd.tiles.length === 4 && hd.tiles.every((t) => t.border === '0px' && t.radius === '12px' && t.align === 'center'), JSON.stringify(hd.tiles))
const expectRails = { 核心三件套: 96, 鞋子: 32, 单件装备: 32, 出门装备: 128 }
checkTrue('出装四卡：图标区按本卡最多图标数定宽（核心 3 件 96 / 鞋子全 1 件 32 / 单件装备全 1 件 32 / 出门最多 4 件 128），各行文字同一 x 起始', hd.builds.length === 4 && hd.builds.every((b) => b.rail === expectRails[b.title] && b.uniqueStarts === 1), JSON.stringify(hd.builds))
checkTrue('召唤师技能三行等高均分、内容垂直居中', hd.spellRows.length === 3 && new Set(hd.spellRows.map((r) => r.h)).size === 1 && hd.spellRows.every((r) => r.align === 'center'), JSON.stringify(hd.spellRows))
checkTrue('技能 Q/W/E/R 四色区分', Object.keys(hd.skills).length === 4 && new Set(Object.values(hd.skills)).size === 4, JSON.stringify(hd.skills))
check('推荐海克斯默认顺排 10 行 + 半行（441px），末行半透明渐隐并显示「点击展开」；无底部计数条 / 展开按钮，行无圆角', { rows: hd.pairRows, maxH: hd.pairMaxH, h: hd.pairH, fade: hd.fadeBtn, text: hd.fadeText, footUI: hd.footUI, rowRadius: hd.rowRadius }, { rows: yasuoExtra.augments.length, maxH: '441px', h: 441, fade: true, text: '点击展开', footUI: 0, rowRadius: '0px' })
await clickSel('.pairs-card .fade-more')
await sleep(450)
check('点击半透明区展开后整表顺排铺开（无截断），不再有收起按钮 / 已展开提示', await evaluate(`(() => { const b = document.querySelector('.pairs-card .fade-body'); return { maxH: getComputedStyle(b).maxHeight, h: Math.round(b.getBoundingClientRect().height), fadeBtn: !!document.querySelector('.pairs-card .fade-more'), collapseUI: document.querySelectorAll('.pairs-card .fold-foot, .pairs-card .fold-btn, .pairs-card .fold-hint, .pairs-card .fade-more').length } })()`), { maxH: 'none', h: yasuoExtra.augments.length * 42, fadeBtn: false, collapseUI: 0 })

await clickSel('.quality-filter .select-trigger')
await sleep(250)
await clickText('.select-option', '棱彩')
await sleep(400)
check('推荐海克斯品质筛选「棱彩」：只剩棱彩条目，重新回到 10 行 + 半行折叠态', await evaluate(`({ rows: document.querySelectorAll('.pairs-card .pair-row').length, maxH: getComputedStyle(document.querySelector('.pairs-card .fade-body')).maxHeight, fade: !!document.querySelector('.pairs-card .fade-more') })`), { rows: yasuoPrismatic, maxH: '441px', fade: true })
await clickSel('.quality-filter .select-trigger')
await sleep(250)
await clickText('.select-option', '全部品质')
await sleep(400)

await hoverSel('.hero-grid .bs-copy strong', 450)
checkTrue('英雄详情出装行不再弹出多余 tooltip', await evaluate(`(() => { const t = document.querySelector('.app-tooltip'); return !t || !t.classList.contains('is-visible') })()`))
await moveAway()

const hdAlign = await evaluate(`(() => { const c = (el) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2 }; const ink = (el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return (b.top + b.bottom) / 2 }; const out = {}; const back = document.querySelector('.back-btn'); if (back) { const i = c(back.querySelector('.app-icon')); const t = ink(back.querySelector('span')); out.back = +(t - i).toFixed(2) } const more = document.querySelector('.pairs-card .fade-more'); if (more) { const i = c(more.querySelector('.app-icon')); const t = ink(more.querySelector('.fade-more-text span')); out.more = +(t - i).toFixed(2) } return out })()`)
checkTrue('图标 + 文字垂直居中对齐（返回 / 点击展开 偏差 ≤1px）', Object.values(hdAlign).length === 2 && Object.values(hdAlign).every((v) => Math.abs(v) <= 1), JSON.stringify(hdAlign))
await evaluate(`document.querySelector('.hero-detail').scrollTo(0, 700)`)
await sleep(500)
const heroBtt = await evaluate(`(() => { const fab = document.querySelector('.back-top'); const btn = document.querySelector('.pairs-card .fade-more'); if (!fab) return null; const f = fab.getBoundingClientRect(); const b = btn?.getBoundingClientRect(); return { shown: true, rightInset: Math.round(window.innerWidth - f.right), clearsButton: !b || f.left >= b.right - 0.5 || f.bottom <= b.top || f.top >= b.bottom } })()`)
await clickSel('.back-top')
await sleep(1000)
checkTrue('英雄详情滚动后出现回顶按钮（贴右下外缘，不压住列表底部按钮），点击回到顶部', heroBtt && heroBtt.shown && heroBtt.rightInset <= 8 && heroBtt.clearsButton && (await evaluate(`document.querySelector('.hero-detail').scrollTop === 0 && !document.querySelector('.back-top')`)), JSON.stringify(heroBtt))
await shot('desktop-03-hero-detail.png')

await clickSel('.pairs-card .pair-row')
await waitFor(`document.querySelector('.augment-detail .aug-head')`)
await sleep(400)
checkTrue('英雄详情点击推荐海克斯进入对应海克斯详情', await evaluate(`document.querySelector('.augment-detail h1')?.innerText.trim() === ${JSON.stringify(yasuoExtra.augments[0].name)}`))

/* ================= 5. 海克斯排行 ================= */
section('5. 海克斯排行（原攻略页）')
await goNav('augments')
await waitFor(`document.querySelector('.aug-card')`)
await sleep(500)
const ar = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const card = document.querySelector('.aug-card'); const grid = document.querySelector('.card-grid'); const groups = [...document.querySelectorAll('.tier-group')].map((g) => ({ tier: g.querySelector('.tier-head h2')?.innerText.trim(), n: g.querySelectorAll('.aug-card').length })); return { title: document.querySelector('.page-head h1')?.innerText.trim(), hasSubtitle: !!document.querySelector('.page-head p'), groups, cards: document.querySelectorAll('.aug-card').length, cols: cs(grid).gridTemplateColumns.split(' ').length, cardW: Math.round(card.getBoundingClientRect().width), cardTag: card.tagName, first: card.innerText.replace(/\\s+/g, ' ').trim().slice(0, 44), avatars: card.querySelectorAll('.avatars .avatar').length, more: card.querySelector('.avatar-more')?.innerText.trim(), segBtns: [...document.querySelectorAll('.seg-btn')].map((b) => b.innerText.trim() + '|' + b.tagName) } })()`)
check('海克斯排行：标题独占一行、无副标题 + 5 个梯度分组（T0 10 / T1 26 / T2 36 / T3 24 / T4 143）', { title: ar.title, subtitle: ar.hasSubtitle, groups: ar.groups }, { title: '海克斯排行', subtitle: false, groups: [{ tier: 'T0 梯度', n: 10 }, { tier: 'T1 梯度', n: 26 }, { tier: 'T2 梯度', n: 36 }, { tier: 'T3 梯度', n: 24 }, { tier: 'T4 梯度', n: 143 }] })
const pageControls = await evaluate(`(() => { const cs = (el, p) => getComputedStyle(el, p); const chip = document.querySelector('.aug-toolbar .count-chip'); const sel = document.querySelector('.aug-toolbar .select-trigger'); const pick = (el) => ({ bg: cs(el).backgroundColor, border: cs(el).borderTopColor, radius: cs(el).borderRadius, h: Math.round(el.getBoundingClientRect().height), shadow: cs(el).boxShadow !== 'none' }); return { chip: pick(chip), sel: pick(sel), hasSearch: !!document.querySelector('.aug-search') || !!document.querySelector('.page-toolbar input') } })()`)
checkTrue('工具条：计数标签与筛选下拉为同一套白卡描边（32 高 / 圆角 12 / 轻投影）；页内搜索框已移除', pageControls.chip.bg === 'rgb(255, 255, 255)' && pageControls.chip.radius === '12px' && pageControls.chip.h === 32 && pageControls.chip.shadow && pageControls.sel.h === 32 && pageControls.sel.radius === '12px' && !pageControls.hasSearch, JSON.stringify(pageControls))
const augGeo = await evaluate(`(() => { const R = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), h: Math.round(b.height), w: Math.round(b.width) } }; const sc = document.querySelector('.aug-scroll'); const grid = document.querySelector('.card-grid'); const chip = document.querySelector('.aug-toolbar .count-chip'); const h1 = document.querySelector('.page-head h1'); const tb = document.querySelector('.page-toolbar'); const before = { h1: R(h1), tb: R(tb), chip: R(chip), grid: R(grid), sc: R(sc), scrollW: sc.offsetWidth - sc.clientWidth, titleGap: Math.round(tb.getBoundingClientRect().top - h1.getBoundingClientRect().bottom), pageScroll: document.documentElement.scrollHeight > innerHeight + 1 }; sc.scrollTop = 400; const moved = before.grid.t - R(grid).t; const afterH1 = R(h1).t; const afterTb = R(tb).t; const st = sc.scrollTop; sc.scrollTop = 0; return { ...before, moved, afterH1, afterTb, st } })()`)
checkTrue('海克斯排行与强度排行布局完全一致：标题顶 82 / 高 28，标题底到工具栏 18，工具栏顶 128 / 高 36；筛选与计数右缘对齐列表右缘；仅下方列表区滚动（滚 400px 标题与工具栏固定）', augGeo.h1.t === 82 && augGeo.h1.h === 28 && augGeo.tb.t === 128 && augGeo.tb.h === 36 && augGeo.titleGap === 18 && augGeo.chip.r === augGeo.grid.r && augGeo.grid.r === augGeo.sc.r - (augGeo.scrollW + 14) && augGeo.scrollW === 10 && !augGeo.pageScroll && augGeo.st === 400 && augGeo.moved === 400 && augGeo.afterH1 === 82 && augGeo.afterTb === 128 && augGeo.h1.t === rankGeo.h1.t && augGeo.h1.h === rankGeo.h1.h && augGeo.tb.t === rankGeo.tb.t && augGeo.tb.h === rankGeo.tb.h && augGeo.titleGap === rankGeo.titleGap && augGeo.chip.r === rankGeo.chip.r, JSON.stringify(augGeo))
checkTrue('卡片视图：1280 宽一排 5 张（卡宽 176–200）、共 239 张原生按钮卡片；首卡风语者的祝福 58.19% / +6.59% / 5 头像 + 剩余数', ar.cards === 239 && ar.cols === 5 && ar.cardW >= 176 && ar.cardW <= 200 && ar.cardTag === 'BUTTON' && ar.first.startsWith('风语者的祝福 棱彩 58.19% +6.59%') && ar.avatars === 5 && /^\+\d+$/.test(ar.more || ''), JSON.stringify({ cards: ar.cards, cols: ar.cols, cardW: ar.cardW, tag: ar.cardTag, first: ar.first, avatars: ar.avatars, more: ar.more }))
checkTrue('工具栏：卡片 / 列表切换按钮为原生 button', ar.segBtns.join(',') === '卡片|BUTTON,列表|BUTTON', JSON.stringify(ar.segBtns))
const cardFit = await evaluate(`(() => { const cards = [...document.querySelectorAll('.aug-card')]; const pick = (name) => { const c = cards.find((x) => x.querySelector('.card-name')?.innerText.trim() === name); if (!c) return null; return { imgs: c.querySelectorAll('.avatars .avatar').length, more: c.querySelector('.avatar-more')?.innerText.trim() || '', none: !!c.querySelector('.hero-cap.is-empty') } }; return { yasuo: pick('亮出你的剑'), zero: pick('穿针引线'), ranks: document.querySelectorAll('.aug-card .rank-num').length } })()`)
check('卡片模式不显示序号；适配英雄只统计正收益：亮出你的剑 5 头像 +21（正收益 26）、穿针引线（0 位正收益）显示暂无', cardFit, { yasuo: { imgs: 5, more: '+21', none: false }, zero: { imgs: 0, more: '', none: true }, ranks: 0 })
const qualColors = await evaluate(`(() => { const q = (cls) => { const e = document.querySelector('.aug-card .card-quality.' + cls); return e ? getComputedStyle(e).color : '' }; return { prismatic: q('q-prismatic'), gold: q('q-gold'), silver: q('q-silver'), special: q('q-special') } })()`)
check('卡片品质文字四种品质均着色可见（改用文字专用色，不再误用胶囊白字色）：棱彩粉 / 黄金棕 / 白银灰紫 / 特殊紫', qualColors, { prismatic: 'rgb(238, 112, 147)', gold: 'rgb(148, 96, 15)', silver: 'rgb(98, 93, 124)', special: 'rgb(108, 84, 168)' })
await shot('desktop-04-augment-ranking-cards.png')

await clickSel('.aug-toolbar .select-trigger')
await sleep(250)
await clickText('.select-option', '棱彩')
await sleep(400)
check('品质筛选「棱彩」：只剩 72 个海克斯', await evaluate(`({ cards: document.querySelectorAll('.aug-card').length, count: document.querySelector('.count-chip')?.innerText.replace(/\\s+/g, ' ').trim() })`), { cards: 72, count: '72 / 239 个' })
await clickSel('.aug-toolbar .select-trigger')
await sleep(250)
await clickText('.select-option', '全部品质')
await sleep(400)

await clickText('.seg-btn', '列表')
await sleep(450)
const listv = await evaluate(`(() => { const pill = document.querySelector('.list-row .quality-pill'); const rows = [...document.querySelectorAll('.list-row')]; const pickRow = (name) => { const r = rows.find((x) => x.querySelector('.list-name')?.innerText.trim() === name); if (!r) return null; return { imgs: r.querySelectorAll('.avatars .avatar').length, more: r.querySelector('.avatar-more')?.innerText.trim() || '', muted: r.querySelector('.muted')?.innerText.trim() || '' } }; const groups = [...document.querySelectorAll('.tier-group')].map((g) => { const ns = [...g.querySelectorAll('.list-row .rank-num')]; return { n: ns.length, first: ns[0]?.innerText.trim(), third: ns[2]?.innerText.trim(), fourth: ns[3]?.innerText.trim(), last: ns[ns.length - 1]?.innerText.trim(), top3: ns.slice(0, 3).every((x) => x.classList.contains('is-top')), rest: ns.slice(3).every((x) => !x.classList.contains('is-top')) } }); const bad = rows.filter((r) => { const hasImg = r.querySelectorAll('.avatars .avatar').length > 0; const hasMore = !!r.querySelector('.avatar-more'); const hasMuted = r.querySelector('.muted')?.innerText.trim() === '暂无'; return (hasMore && !hasImg) || (!hasImg && !hasMuted) || (hasImg && hasMuted) }).length; const wrEl = document.querySelector('.list-row .val'); const wrSmall = wrEl?.querySelector('small'); return { head: [...document.querySelector('.list-head').querySelectorAll('span')].map((s) => s.innerText.trim()).filter(Boolean), rows: rows.length, pillW: Math.round(pill.getBoundingClientRect().width), rowTag: document.querySelector('.list-row').tagName, groups, yasuo: pickRow('亮出你的剑'), zero: pickRow('穿针引线'), bad, noImgs: rows.length - rows.filter((r) => r.querySelector('.avatars')).length, wrColor: wrEl ? getComputedStyle(wrEl).color : '', wrSmallColor: wrSmall ? getComputedStyle(wrSmall).color : '', wrSmallOpacity: wrSmall ? getComputedStyle(wrSmall).opacity : '' } })()`)
check('列表视图：新增序号列（共 9 列：排名 / 海克斯 / 品质 / 胜率 / 胜率变化 / 登场率 / 场次 / 适配英雄 / 箭头）、239 行、品质胶囊 60px、行为原生按钮', { head: listv.head, rows: listv.rows, pillW: listv.pillW, tag: listv.rowTag }, { head: ['排名', '海克斯', '品质', '胜率', '胜率变化', '登场率', '场次', '适配英雄'], rows: 239, pillW: 60, tag: 'BUTTON' })
check('列表模式每段各自从 1 编号（T0 10 / T1 26 / T2 36 / T3 24 / T4 143），每段 1–3 名金色、其余灰色', listv.groups, [{ n: 10, first: '1', third: '3', fourth: '4', last: '10', top3: true, rest: true }, { n: 26, first: '1', third: '3', fourth: '4', last: '26', top3: true, rest: true }, { n: 36, first: '1', third: '3', fourth: '4', last: '36', top3: true, rest: true }, { n: 24, first: '1', third: '3', fourth: '4', last: '24', top3: true, rest: true }, { n: 143, first: '1', third: '3', fourth: '4', last: '143', top3: true, rest: true }])
check('列表视图适配英雄：亮出你的剑 5 头像 +21；无正收益的「穿针引线」显示暂无；不存在「无头像却 +N」的行（共 16 行暂无）', { yasuo: listv.yasuo, zero: listv.zero, bad: listv.bad, noImgs: listv.noImgs }, { yasuo: { imgs: 5, more: '+21', muted: '' }, zero: { imgs: 0, more: '', muted: '暂无' }, bad: 0, noImgs: 16 })
check('列表视图胜率：数字与百分号同色（首行 58.19% 绿色，% 为同色 0.72 不透明度）', { wrColor: listv.wrColor, wrSmallColor: listv.wrSmallColor, wrSmallOpacity: listv.wrSmallOpacity }, { wrColor: 'rgb(21, 128, 61)', wrSmallColor: 'rgb(21, 128, 61)', wrSmallOpacity: '0.72' })
await shot('desktop-05-augment-ranking-list.png')
await clickText('.seg-btn', '卡片')
await sleep(400)

/* ================= 6. 海克斯详情（专版数据） ================= */
section('6. 海克斯详情（亮出你的剑）')
await openAugCard('亮出你的剑')
await sleep(450)
await waitFor(`document.querySelector('.augment-detail .pair-row')`)
await sleep(500)
const ad = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const head = document.querySelector('.aug-head'); const pill = head.querySelector('.quality-pill'); const tier = head.querySelector('.tier-badge')
  const tiles = [...head.querySelectorAll('.stat-tile')].map((t) => ({ label: t.querySelector('span').innerText.trim(), val: t.querySelector('b').innerText.replace(/\\s+/g, ' ').trim(), radius: cs(t).borderRadius, border: cs(t).borderTopWidth }))
  const back = document.querySelector('.flat-btn')?.innerText.replace(/\\s+/g, ' ').trim()
  const timing = [...document.querySelectorAll('.timing-card')].map((c) => ({ round: c.querySelector('.timing-round').innerText.trim(), badge: c.querySelector('.timing-badge').innerText.trim(), wr: c.querySelector('.timing-wr').innerText.replace(/\\s+/g, ''), tier: c.querySelector('.tier-badge')?.innerText.trim() }))
  const secs = [...document.querySelectorAll('.sec')]
  const secOf = (t) => secs.find((s) => s.querySelector('.sec-title h2')?.innerText.trim() === t)
  const fitSec = secOf('适配英雄'); const synSec = secOf('同选联动'); const confSec = secOf('对阵关系')
  const R = (el) => { const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width), t: Math.round(b.top), b: Math.round(b.bottom) } }
  const colInfo = (c) => { const sc = c.querySelector('.list-scroll'); const hw = c.querySelector('.list-head'); const th = hw?.firstElementChild; const row = sc?.firstElementChild; return { maxH: sc ? cs(sc).maxHeight : '', scrollable: sc ? sc.scrollHeight > sc.clientHeight + 2 : false, rows: sc ? sc.querySelectorAll('.pair-row, .syn-row').length : 0, align: th && row ? R(row).w - R(th).w : null, gap: sc && hw ? R(sc).t - R(hw).b : null, bg: cs(c).backgroundColor, borderLeft: cs(c).borderLeftWidth, divider: cs(c).borderLeftColor, expandUI: !!c.querySelector('.fold-btn, .fold-foot, .fade-more, .fold-hint') } }
  const fitDcols = [...fitSec.querySelectorAll('.duo > .duo-col')]
  const fitCols = fitDcols.map((c) => ({ title: c.querySelector('.fit-col-head h3')?.innerText.trim(), count: c.querySelector('.fit-col-count')?.innerText.trim(), head: c.querySelector('.pair-thead')?.innerText.replace(/\\s+/g, ' ').trim() || '', roleCells: c.querySelectorAll('.role-cell').length, ...colInfo(c) }))
  const liftOf = (r) => r.querySelectorAll('.val')[1]?.innerText.trim()
  const posRows = [...fitDcols[0].querySelectorAll('.pair-row')].map((r) => ({ name: r.querySelector('.hero-name')?.innerText.trim(), lift: liftOf(r), rankCls: r.querySelector('.rank-num')?.className }))
  const negRows = [...fitDcols[1].querySelectorAll('.pair-row')].map((r) => ({ name: r.querySelector('.hero-name')?.innerText.trim(), lift: liftOf(r), rankCls: r.querySelector('.rank-num')?.className }))
  const synCols = [...synSec.querySelectorAll('.duo > .duo-col')].map((c) => colInfo(c))
  const synHeadTexts = [...synSec.querySelectorAll('.syn-labels')].map((n) => [...n.querySelectorAll('span')].map((s) => s.innerText.trim()).filter(Boolean).join('|'))
  const synCounts = [...synSec.querySelectorAll('.syn-head')].map((h) => { const t = h.querySelector('h3').getBoundingClientRect(); const c = h.querySelector('.syn-count').getBoundingClientRect(); return { text: h.innerText.replace(/\\s+/g, ' ').trim(), inlineGap: Math.round(c.left - t.right) } })
  const synFirst = [...synSec.querySelectorAll('.duo > .duo-col')].map((c) => { const r = c.querySelector('.list-scroll .syn-row'); return { rank: r?.querySelector('.rank-num')?.innerText.trim(), rankCls: r?.querySelector('.rank-num')?.className, cells: r ? r.children.length : 0, name: r?.querySelector('.syn-name')?.innerText.trim(), sample: r?.querySelector('.syn-sample')?.innerText.trim() } })
  const confWrap = confSec.querySelector('.list-scroll')
  const confHeadCols = [...confSec.querySelectorAll('.list-head .duo-col')]
  const confBodyCols = [...confSec.querySelectorAll('.list-scroll .duo > .duo-col')]
  const confCols = confBodyCols.map((c) => ({ rows: c.querySelectorAll('.confront-row:not(.syn-labels)').length, names: [...c.querySelectorAll('.syn-name')].map((n) => n.innerText.trim()) }))
  const confAllRows = [...confSec.querySelectorAll('.list-scroll .confront-row')]
  const confHeadTexts = [...confSec.querySelectorAll('.syn-labels')].map((n) => [...n.querySelectorAll('span')].map((s) => s.innerText.trim()).filter(Boolean).join('|'))
  const confAlign = confHeadCols.length === confBodyCols.length && confHeadCols.every((h, i) => Math.abs(h.getBoundingClientRect().left - confBodyCols[i].getBoundingClientRect().left) <= 1 && Math.abs(h.querySelector('.syn-row').getBoundingClientRect().width - confBodyCols[i].querySelector('.syn-row').getBoundingClientRect().width) <= 1)
  const confRanks = confAllRows.map((r) => ({ n: r.querySelector('.rank-num')?.innerText.trim(), cls: r.querySelector('.rank-num')?.className }))
  const confSamples = [...confSec.querySelectorAll('.conf-sample')].map((e) => e.innerText)
  const samples = [...synSec.querySelectorAll('.syn-sample')].map((e) => Number(e.innerText.replace(/[^0-9]/g, '')))
  const sampleHasUnit = [...synSec.querySelectorAll('.syn-sample'), ...confSec.querySelectorAll('.syn-sample')].some((e) => e.innerText.includes('场'))
  const confTrunc = [...confSec.querySelectorAll('.syn-name')].filter((n) => n.scrollWidth > n.clientWidth + 1).length
  const confSampleNums = [...confSec.querySelectorAll('.syn-sample')].map((e) => Number(e.innerText.replace(/[^0-9]/g, '')))
  const helpInfo = (sec) => { const b = sec.querySelector('.sec-title .help-tip'); return b ? { tag: b.tagName, label: b.getAttribute('aria-label'), text: sec.querySelector('.sec-title').innerText.replace(/\\s+/g, ' ').trim() } : null }
  const dividerOf = (sec, duoClass) => { const d = sec.querySelector(duoClass ? '.' + duoClass : '.duo'); const col2 = d?.querySelector(':scope > .duo-col + .duo-col'); const hw = sec.querySelector('.list-head'); if (!d || !col2 || !hw) return null; const ps = getComputedStyle(col2, '::before'); return { top: ps.top, offset: Math.round(hw.getBoundingClientRect().top - d.getBoundingClientRect().top), left: ps.left, width: ps.width } }
  return { h1: head.querySelector('h1').innerText.trim(), pill: { w: Math.round(pill.getBoundingClientRect().width), h: Math.round(pill.getBoundingClientRect().height), color: cs(pill).color }, tier: tier.innerText.trim(), tierKind: tier.getAttribute('aria-label'), tierGem: !!tier.querySelector('svg .tier-body'), desc: head.querySelector('.aug-desc').innerText.trim().length, tiles, back, rows: fitSec.querySelectorAll('.pair-row').length, fitTitle: fitSec.querySelector('.sec-title')?.innerText.replace(/\\s+/g, ' ').trim(), synTitleSpans: synSec.querySelectorAll('.sec-title > span').length, confTitleSpans: [...confSec.querySelectorAll('.sec-title > span')].map((x) => x.innerText.trim()), helpSyn: helpInfo(synSec), helpConf: helpInfo(confSec), divider: { fit: dividerOf(fitSec, 'duo-fit'), syn: dividerOf(synSec, 'duo-syn'), conf: dividerOf(confSec, null) }, confScrollH: confWrap ? confWrap.scrollHeight : 0, fitCols, fitRankLabels: [...fitSec.querySelectorAll('.pair-thead span:first-child')].map((s) => s.innerText.trim()), posRows, negRows, hasGainSeg: !!fitSec.querySelector('.gain-seg'), hasRoleSelect: !!fitSec.querySelector('.select-trigger'), rowEdge: { fit5: cs(fitSec.querySelectorAll('.pair-row')[4]).borderBottomWidth, syn5: cs(synSec.querySelectorAll('.list-scroll .syn-row')[4]).borderBottomWidth, conf5: cs(confSec.querySelectorAll('.list-scroll .confront-row')[4]).borderBottomWidth, second: cs(fitSec.querySelectorAll('.pair-row')[1]).borderTopWidth }, timing, synColCount: synSec.querySelectorAll('.duo > .duo-col').length, synCols, synRowCount: synSec.querySelectorAll('.list-scroll .syn-row').length, synHeadTexts, synCounts, synFirst, samples, sampleHasUnit, secCount: confSec.querySelector('.sec-count')?.innerText.trim(), confScrollCount: confSec.querySelectorAll('.list-scroll').length, confColCount: confCols.length, confCols, confRows: confAllRows.length, labelGone: !confSec.querySelector('.confront-label'), confHeadTexts, confAlign, confRanks, confMaxH: confWrap ? cs(confWrap).maxHeight : '', confScrollable: confWrap ? confWrap.scrollHeight > confWrap.clientHeight + 2 : false, confSamples: confSampleNums, confTrunc, cardRadius: cs(head).borderRadius }
})()`)
check('海克斯详情白卡片标题（适配英雄 / 拿取时机 / 同选联动 / 对阵关系）：字号 15/20 700 全部相同，标题统一位于卡片左上 (19, 17)（含带搜索框的适配英雄）', await evaluate(cardTitleCheck('.augment-detail .sec')), [
  { text: '适配英雄', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
  { text: '拿取时机', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
  { text: '同选联动', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
  { text: '对阵关系', size: '15px', lh: '20px', weight: '700', left: 19, top: 17 },
])
checkTrue('海克斯详情头部：标题 / 品质胶囊 60×24 白字 / 梯度 T0 晶石徽章 / 描述完整 / 卡片圆角 16', ad.h1 === '亮出你的剑' && ad.pill.w === 60 && ad.pill.h === 24 && ad.pill.color === 'rgb(255, 255, 255)' && ad.tier === 'T0' && ad.tierGem && ad.tierKind.includes('海克斯梯度 T0') && ad.desc > 10 && ad.cardRadius === '16px', JSON.stringify({ h1: ad.h1, pill: ad.pill, tier: ad.tier, gem: ad.tierGem, kind: ad.tierKind, desc: ad.desc }))
check('头部 5 个数据块（海克斯排名 / 全局胜率 / 可靠收益 / 登场率 / 对局数）与官方概览一致', ad.tiles.map((t) => `${t.label}=${t.val}`), ['海克斯排名=第 2 名', '全局胜率=57.82%', '可靠收益=+8.17%', '登场率=1.48%', '对局数=16,551,184'])
checkTrue('数据块为 B 级内嵌块（无描边、圆角 12）；返回按钮为「返回海克斯排行」', ad.tiles.every((t) => t.border === '0px' && t.radius === '12px') && ad.back === '返回海克斯排行', JSON.stringify({ back: ad.back }))
check('适配英雄：标题只保留「适配英雄」（去掉重复的「共 26 位」），两栏栏头「正收益 26 位 / 负收益 5 位」计数紧跟其后；每栏最高 5 行（240px）内置滚动', { rows: ad.rows, title: ad.fitTitle, heads: ad.fitCols.map((c) => [c.title, c.count, c.maxH, c.scrollable, c.align, c.gap]) }, { rows: 31, title: '适配英雄', heads: [['正收益', '26 位', '240px', true, 0, 0], ['负收益', '5 位', 'none', false, 0, 0]] })
check('同选联动 / 对阵关系的说明文案改收进问号按钮（原生 button + tooltip），标题行不再直接写长说明；对阵关系标题保留「共 11 条」', { syn: ad.helpSyn, conf: ad.helpConf, synSpans: ad.synTitleSpans, confSpans: ad.confTitleSpans }, { syn: { tag: 'BUTTON', label: '同选联动说明：同场样本 ≥ 500 场的组合，按胜率变化排序', text: '同选联动' }, conf: { tag: 'BUTTON', label: '对阵关系说明：同场样本 ≥ 1000 场，胜率被明显压制的海克斯', text: '对阵关系 共 11 条' }, synSpans: 0, confSpans: ['共 11 条'] })
check('适配英雄两栏排名统一：表头均为「排名」，1–3 名两栏同为金色加粗（与外面排行榜同一套 .rank-num）', { labels: ad.fitRankLabels, posRanks: ad.posRows.slice(0, 4).map((r) => r.rankCls), negRanks: ad.negRows.slice(0, 4).map((r) => r.rankCls) }, { labels: ['排名', '排名'], posRanks: ['rank-num tnum is-top', 'rank-num tnum is-top', 'rank-num tnum is-top', 'rank-num tnum'], negRanks: ['rank-num tnum is-top', 'rank-num tnum is-top', 'rank-num tnum is-top', 'rank-num tnum'] })
check('适配英雄两栏排序：左栏提升从高到低（首位莎弥拉 +16.48%），右栏从低到高（首位崔斯特 -7.23%）', { posFirst: ad.posRows[0].lift, posLast: ad.posRows[ad.posRows.length - 1].lift, negFirst: ad.negRows[0], negLast: ad.negRows[ad.negRows.length - 1] }, { posFirst: '+16.48%', posLast: '+0.14%', negFirst: { name: '崔斯特', lift: '-7.23%', rankCls: 'rank-num tnum is-top' }, negLast: { name: '锤石', lift: '-0.65%', rankCls: 'rank-num tnum' } })
checkTrue('适配英雄不再展示定位列，也去掉正/负分段与定位筛选（左栏全为正值、右栏全为负值）', ad.fitCols.every((c) => c.roleCells === 0 && !c.head.includes('定位')) && !ad.hasGainSeg && !ad.hasRoleSelect && ad.posRows.every((r) => r.lift.startsWith('+')) && ad.negRows.every((r) => r.lift.startsWith('-')), JSON.stringify({ cols: ad.fitCols.map((c) => [c.roleCells, c.head]), gainSeg: ad.hasGainSeg, roleSelect: ad.hasRoleSelect }))
const posLifts = ad.posRows.map((r) => parseFloat(r.lift))
const negLifts = ad.negRows.map((r) => parseFloat(r.lift))
checkTrue('两栏各自已按胜率提升单调排序', posLifts.every((v, i) => i === 0 || posLifts[i - 1] >= v) && negLifts.every((v, i) => i === 0 || negLifts[i - 1] <= v), JSON.stringify({ pos: posLifts.slice(0, 4), neg: negLifts }))
const winColor = await evaluate(`(() => { const rows = [...document.querySelectorAll('.sec .duo-col .pair-row')]; const pick = (t) => { const v = rows.find((x) => x.querySelector('.val')?.innerText.includes(t))?.querySelector('.val'); if (!v) return null; const s = v.querySelector('small'); return { text: v.innerText.replace(/\\s+/g, ''), cls: v.className, color: getComputedStyle(v).color, smallColor: s ? getComputedStyle(s).color : '', smallOpacity: s ? getComputedStyle(s).opacity : '' } }; const synWr = [...document.querySelectorAll('.syn-wr')]; return { high: pick('50.56'), low: pick('48.75'), neutral: rows.filter((r) => { const v = r.querySelector('.val'); return v && !v.classList.contains('is-high') && !v.classList.contains('is-low') }).length, synTotal: synWr.length, synBad: synWr.filter((e) => !e.classList.contains('is-high') && !e.classList.contains('is-low')).length } })()`)
check('胜率着色统一以 50% 为界：≥50% 绿、<50% 红，全部组合胜率都有颜色（50.56% 绿、48.75% 红），百分号跟随数字同色', winColor, { high: { text: '50.56%', cls: 'val tnum is-high', color: 'rgb(21, 128, 61)', smallColor: 'rgb(21, 128, 61)', smallOpacity: '0.72' }, low: { text: '48.75%', cls: 'val tnum is-low', color: 'rgb(194, 47, 76)', smallColor: 'rgb(194, 47, 76)', smallOpacity: '0.72' }, neutral: 0, synTotal: 34, synBad: 0 })
check('列表行不再出现底部悬空分割线：第 5 行下边框 0px、行间分割线改由第 2 行起的上边框提供（1px）', ad.rowEdge, { fit5: '0px', syn5: '0px', conf5: '0px', second: '1px' })

await setInput('.hero-search input', '莎弥拉')
await sleep(400)
check('适配英雄搜索「莎弥拉」：左栏剩 1 位、右栏显示空提示，并出现清空按钮', await evaluate(`({ pos: document.querySelectorAll('.duo-col:nth-child(1) .pair-row').length, neg: document.querySelectorAll('.duo-col:nth-child(2) .pair-row').length, empty: document.querySelector('.duo-col:nth-child(2) .col-empty')?.innerText.trim(), clear: !!document.querySelector('.hero-search .search-clear') })`), { pos: 1, neg: 0, empty: '没有匹配的英雄', clear: true })
await clickSel('.hero-search .search-clear')
await sleep(400)
check('点击清空后两栏恢复 26 / 5 位', await evaluate(`({ pos: document.querySelectorAll('.duo-col:nth-child(1) .pair-row').length, neg: document.querySelectorAll('.duo-col:nth-child(2) .pair-row').length, value: document.querySelector('.hero-search input').value })`), { pos: 26, neg: 5, value: '' })

check('拿取时机：4 轮卡片、最高胜率轮标「最佳时机」、推荐层级 T0 徽章', ad.timing, [
  { round: '第 1 轮', badge: '最佳时机', wr: '60.08%', tier: 'T0' },
  { round: '第 2 轮', badge: '推荐', wr: '59.20%', tier: 'T0' },
  { round: '第 3 轮', badge: '推荐', wr: '56.92%', tier: 'T0' },
  { round: '第 4 轮', badge: '推荐', wr: '54.76%', tier: 'T0' },
])
checkTrue('同选联动：正 / 负两栏均有数据，且剔除了小样本（全部 ≥500 场）', ad.synColCount === 2 && ad.synRowCount > 0 && ad.samples.length >= 8 && ad.samples.every((n) => n >= 500), JSON.stringify({ cols: ad.synColCount, rows: ad.synRowCount, minSample: Math.min(...ad.samples) }))
check('同选联动：两栏表头为 排名 / 海克斯 / 差额 / 胜率 / 场次；标题后紧跟「共 N 组」；每栏加排名序号（1–3 金色）、场次不带「场」字', { heads: ad.synHeadTexts, counts: ad.synCounts.map((c) => c.text), first: ad.synFirst, unit: ad.sampleHasUnit }, { heads: ['排名|海克斯|差额|胜率|场次', '排名|海克斯|差额|胜率|场次'], counts: ['正向联动 共 12 组', '负向联动 共 11 组'], first: [{ rank: '1', rankCls: 'rank-num tnum is-top', cells: 5, name: '厄运', sample: '3,519' }, { rank: '1', rankCls: 'rank-num tnum is-top', cells: 5, name: '灵魄炸弹', sample: '809' }], unit: false })
checkTrue('同选联动标题后的计数与标题同行紧邻（间距 ≤12px）', ad.synCounts.every((c) => c.inlineGap <= 12), JSON.stringify(ad.synCounts.map((c) => c.inlineGap)))
check('同选联动内置滚动：每栏最高 5 行（190px）、表头固定在滚动区上方（表头与行同宽、无缝衔接）、无展开 / 收起', ad.synCols.map((c) => [c.rows, c.maxH, c.scrollable, c.align, c.gap, c.expandUI]), [[12, '190px', true, 0, 0, false], [11, '190px', true, 0, 0, false]])
const duoStyle = [...ad.fitCols, ...ad.synCols].map((c) => [c.bg, c.borderLeft])
checkTrue('双列统一：列底透明无卡片背景、无独立边框（分割线由第二栏左侧伪元素绘制），无展开按钮与底部计数条', duoStyle.every(([bg, bl]) => bg === 'rgba(0, 0, 0, 0)' && bl === '0px') && [...ad.fitCols, ...ad.synCols].every((c) => !c.expandUI), JSON.stringify(duoStyle))
check('两列板块分割线起点改到表头：三处分割线顶部偏移与各自表头顶部一致（适配英雄 26 / 同选联动 24 / 对阵关系 0），横向位置不变（栏左缘、宽 1px）', ad.divider, { fit: { top: '26px', offset: 26, left: '0px', width: '1px' }, syn: { top: '24px', offset: 24, left: '0px', width: '1px' }, conf: { top: '0px', offset: 0, left: '0px', width: '1px' } })
check('对阵关系：同一个列表分两列（11 条除 2 向上取整 → 左 6 右 5），共用一个滚动容器（只有 1 个滚动条）一起滚；左列第 6 条需滚动才能看到', { titleCount: ad.secCount, scrollers: ad.confScrollCount, cols: ad.confColCount, rows: ad.confCols.map((c) => c.rows), maxH: ad.confMaxH, scrollable: ad.confScrollable, scrollH: ad.confScrollH, total: ad.confRows }, { titleCount: '共 11 条', scrollers: 1, cols: 2, rows: [6, 5], maxH: '190px', scrollable: true, scrollH: 228, total: 11 })
check('对阵关系：去掉「状态」列，表头为 排名 / 海克斯 / 差额 / 胜率 / 场次（两列各一组），海克斯名左对齐且全部不截断，场次不带「场」字', { heads: ad.confHeadTexts, left: ad.confCols[0].names, right: ad.confCols[1].names, trunc: ad.confTrunc, unit: ad.sampleHasUnit, labelGone: ad.labelGone }, { heads: ['排名|海克斯|差额|胜率|场次', '排名|海克斯|差额|胜率|场次'], left: ['音之屏障', '风语者的祝福', '全心为你', '男爵之手', '咏叹奏鸣', '狂徒豪气'], right: ['一起抱抱', '蛋白粉奶昔', '喂呜喂呜', '信念者的强化', '至高天诺言'], trunc: 0, unit: false, labelGone: true })
check('对阵关系：排名序号跨两列连续（左 1–6、右 7–11），仅总榜前 3 名金色；样本全部 ≥1000 场', { ranks: ad.confRanks.map((r) => r.n), tops: ad.confRanks.map((r) => r.cls.includes('is-top')), rightFirst: ad.confRanks[6].n, minSample: Math.min(...ad.confSamples) }, { ranks: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'], tops: [true, true, true, false, false, false, false, false, false, false, false], rightFirst: '7', minSample: 108976 })
checkTrue('对阵关系：固定表头两列与数据两列逐列对齐（左缘与行宽偏差 ≤1px）', ad.confAlign, JSON.stringify({ align: ad.confAlign }))
await evaluate(`document.querySelector('.augment-detail').scrollTo(0, 620)`)
await sleep(400)
const helpTip = await hoverSel('.sec .help-tip', 550)
checkTrue('问号按钮悬停弹出说明气泡（内容为被收起的同选联动说明文案）', helpTip && helpTip.shown && /同场样本 ≥ 500 场的组合，按胜率变化排序/.test(helpTip.text), JSON.stringify(helpTip))
await moveAway()
await sleep(300)
await evaluate(`document.querySelector('.augment-detail').scrollTo(0, 0)`)
await sleep(300)
await shot('desktop-06-augment-detail.png')
await evaluate(`document.querySelector('.augment-detail').scrollTo(0, 780)`)
await sleep(450)
await shot('desktop-07-augment-detail-mid.png')
await evaluate(`document.querySelector('.augment-detail').scrollTo(0, 1500)`)
await sleep(450)
await shot('desktop-08-augment-detail-bottom.png')

await evaluate(`document.querySelector('.augment-detail').scrollTo(0, 0)`)
await sleep(300)
await clickSel('.sec .pair-row')
await waitFor(`document.querySelector('.hero-detail h1')`)
check('海克斯详情点击适配英雄行进入英雄详情', await evaluate(`document.querySelector('.hero-detail h1')?.innerText.trim()`), DS.heroes.find((h) => h.id === aug1134Extra.heroes[0].id).name)
await clickSel('.back-btn')
await sleep(600)

/* ================= 7. Tooltip / 原生语义 / 对齐 ================= */
section('7. 工具提示、原生交互与对齐')
await goNav('ranking')
await waitFor(`document.querySelector('.rank-row')`)
await sleep(400)
const tipTheme = await hoverSel('.theme-btn', 550)
checkTrue('Tooltip 自动判断：顶栏主题按钮（顶部空间不足）显示在下方', tipTheme && tipTheme.shown && tipTheme.placement === 'bottom' && tipTheme.top >= 36, JSON.stringify(tipTheme))
await moveAway()
await sleep(300)
const tipToggle = await hoverSel('.sidebar .sidebar-toggle', 550)
checkTrue('Tooltip 自动判断：侧栏底部按钮（底部空间不足）显示在上方', tipToggle && tipToggle.shown && tipToggle.placement === 'top' && tipToggle.bottom <= 800, JSON.stringify(tipToggle))
await moveAway()
await sleep(350)
const tipScore = await hoverSel('[data-nav="score"]', 550)
checkTrue('侧栏「查分」不再弹 tooltip', !tipScore || !tipScore.shown, JSON.stringify(tipScore))
await moveAway()
await sleep(300)
const tipAug = await hoverSel('.rank-row .aug-icon', 550)
checkTrue('推荐海克斯图标悬浮显示名称与胜率，且方向为上下、不越出视口', tipAug && tipAug.shown && ['top', 'bottom'].includes(tipAug.placement) && /胜率/.test(tipAug.text) && /点击查看/.test(tipAug.text) && tipAug.top >= 0 && tipAug.bottom <= 800, JSON.stringify(tipAug))
await moveAway()
await sleep(250)
await clickSel('.rank-row .cell-best .aug-icon')
await waitFor(`document.querySelector('.augment-detail h1')`, 3000)
await sleep(450)
checkTrue('英雄列表点击推荐海克斯图标直接进入对应海克斯详情（不进入英雄详情）', await evaluate(`document.querySelector('.augment-detail h1')?.innerText.trim() === '弹跳蜜蜂' && !document.querySelector('.hero-detail')`))
await clickSel('.back-btn')
await waitFor(`document.querySelector('.ranking-view .rank-row')`, 3000)
await sleep(450)
checkTrue('从海克斯详情返回后回到强度排行（按来路返回）', await evaluate(`document.querySelector('.page-head h1')?.innerText.trim() === '强度排行' && !!document.querySelector('.ranking-view')`))

const native = await evaluate(`(() => {
  const badRole = [...document.querySelectorAll('[role="button"]')].filter((e) => e.tagName !== 'BUTTON' && e.tagName !== 'A').length
  const noType = [...document.querySelectorAll('button:not([type])')].length
  const rows = [...document.querySelectorAll('.rank-row')].slice(0, 3).map((b) => b.tagName)
  const tabs = [...document.querySelectorAll('.toolbar .tab')].map((b) => b.tagName)
  const triggers = [...document.querySelectorAll('.select-trigger, .seg-btn, .th-sort')].map((b) => b.tagName)
  const focusables = [...document.querySelectorAll('.rank-row, .tab, .select-trigger, .th-sort')].every((e) => e.tabIndex >= 0)
  return { badRole, noType, rows, tabs, triggersOk: triggers.every((t) => t === 'BUTTON'), focusables }
})()`)
checkTrue('原生语义：交互全部为原生 button（无 div/span 冒充按钮）、按钮均有 type、可聚焦', native.badRole === 0 && native.noType === 0 && native.rows.every((t) => t === 'BUTTON') && native.tabs.every((t) => t === 'BUTTON') && native.triggersOk && native.focusables, JSON.stringify(native))

const focusedRow = await evaluate(`(() => { const r = document.querySelector('.rank-row'); r.focus(); return document.activeElement === r })()`)
await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
await send('Input.dispatchKeyEvent', { type: 'char', key: 'Enter', text: '\r', unmodifiedText: '\r' })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
await waitFor(`document.querySelector('.hero-detail h1')`, 3000)
await sleep(300)
checkTrue('原生键盘交互：聚焦第一位英雄按 Enter 进入英雄详情', focusedRow && (await evaluate(`document.querySelector('.hero-detail h1')?.innerText.trim() === '亚索'`)), JSON.stringify({ focusedRow }))
await clickSel('.back-btn')
await sleep(700)

const alignRank = await evaluate(`(() => { const c = (el) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2 }; const ink = (el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return (b.top + b.bottom) / 2 }; const test = (sel, iSel, tSel) => { const b = document.querySelector(sel); if (!b) return null; const i = b.querySelector(iSel); const t = b.querySelector(tSel); if (!i || !t) return null; return +(ink(t) - c(i)).toFixed(2) }; return { select: test('.toolbar .select-trigger', '.trigger-icon', '.trigger-value'), tab: test('.toolbar .tab.is-active', '.app-icon', 'span'), search: test('.search-trigger', '.st-icon', '.st-text') } })()`)
checkTrue('图标 + 文字整组垂直居中（筛选 / 模式页签 / 搜索触发器偏差 ≤1px）', Object.values(alignRank).every((v) => v !== null && Math.abs(v) <= 1), JSON.stringify(alignRank))

/* ================= 8. 设置页 & 深色主题 ================= */
section('8. 设置页与深色主题')
await goNav('settings')
await sleep(500)
const st = await evaluate(`(() => { const seg = [...document.querySelectorAll('.pill-seg')]; const raised = seg.filter((s) => s.classList.contains('is-raised')).length; const plain = seg.find((s) => !s.classList.contains('is-raised')); return { segCount: seg.length, raised, plainThumb: !!plain?.querySelector('.pill-seg-thumb') } })()`)
checkTrue('设置页仍使用旧版平面分段（无 is-raised、保留滑块底板）', st.segCount >= 1 && st.raised === 0 && st.plainThumb, JSON.stringify(st))
await clickSel('.theme-btn')
const themeAnim = await evaluate(`({ icons: document.querySelectorAll('.theme-btn .theme-ico .app-icon').length, spinning: document.querySelector('.theme-btn').classList.contains('is-spinning'), anim: getComputedStyle(document.querySelector('.theme-btn .theme-ico')).animationName })`)
await sleep(550)
check('切换到深色主题', await evaluate(`document.documentElement.dataset.theme`), 'dark')
checkTrue('主题切换按钮：日/月双图标 + 点击回旋动画', themeAnim.icons === 2 && themeAnim.spinning && themeAnim.anim.startsWith('theme-ico-spin'), JSON.stringify(themeAnim))
const dtk = await evaluate(`(() => { const r = getComputedStyle(document.documentElement); const g = (k) => r.getPropertyValue(k).trim().toLowerCase(); return { highlight: g('--highlight'), tooltip: g('--tooltip-bg'), pos: g('--win-text'), neg: g('--loss-text'), controlBg: g('--control-bg'), controlBorder: g('--control-border'), inset: g('--inset-bg') } })()`)
checkTrue('深色令牌：降亮粉 #d65a82 / tooltip 同色 / 胜率浅绿 #5fd08a、浅红 #fb7185 / 控件 #262133', dtk.highlight === '#d65a82' && dtk.tooltip === '#d65a82' && dtk.pos === '#5fd08a' && dtk.neg === '#fb7185' && dtk.controlBg === '#262133' && dtk.controlBorder === '#3d3450' && dtk.inset === '#262134', JSON.stringify(dtk))
await goNav('ranking')
await waitFor(`document.querySelector('.rank-row')`)
await sleep(350)
const drank = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const active = document.querySelector('.toolbar .tab.is-active'); const idle = document.querySelector('.toolbar .tab.is-soon'); const card = document.querySelector('.table-card'); const whites = [...document.querySelectorAll('.table-card, .rank-row .aug-icon, .toolbar .tab, .select-trigger')].map((e) => cs(e).backgroundColor).filter((c) => c === 'rgb(255, 255, 255)').length; return { activeBg: cs(active).backgroundColor, idleBg: cs(idle).backgroundColor, cardBg: cs(card).backgroundColor, whites } })()`)
checkTrue('深色排行：选中模式降亮粉、待开放模式深底、表格卡片深底、无白底块', drank.activeBg === 'rgb(214, 90, 130)' && drank.idleBg === 'rgb(38, 33, 51)' && drank.cardBg === 'rgb(30, 26, 40)' && drank.whites === 0, JSON.stringify(drank))
await shot('dark-01-ranking-heroes.png')
await goNav('augments')
await waitFor(`document.querySelector('.aug-card')`)
await sleep(350)
const daug = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const card = document.querySelector('.aug-card'); const whites = [...document.querySelectorAll('.aug-card, .list-card')].map((e) => cs(e).backgroundColor).filter((c) => c === 'rgb(255, 255, 255)').length; return { bg: cs(card).backgroundColor, whites } })()`)
checkTrue('深色海克斯排行：卡片深底、无白底', daug.bg === 'rgb(30, 26, 40)' && daug.whites === 0, JSON.stringify(daug))
await shot('dark-02-augment-ranking.png')
await openAugCard('亮出你的剑')
await sleep(400)
await waitFor(`document.querySelector('.augment-detail .pair-row')`)
await sleep(350)
const daugDetail = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const head = document.querySelector('.aug-head'); const row = document.querySelector('.sec .pair-row'); const whites = [...document.querySelectorAll('.augment-detail .panel-card, .augment-detail .stat-tile, .augment-detail .timing-card, .augment-detail .pair-row')].map((e) => cs(e).backgroundColor).filter((c) => c === 'rgb(255, 255, 255)').length; return { headBg: cs(head).backgroundColor, rowBg: cs(row).backgroundColor, whites } })()`)
checkTrue('深色海克斯详情：头部卡片深底、适配英雄行透明、无白底块', daugDetail.headBg === 'rgb(30, 26, 40)' && daugDetail.rowBg === 'rgba(0, 0, 0, 0)' && daugDetail.whites === 0, JSON.stringify(daugDetail))
await shot('dark-03-augment-detail.png')
await clickSel('.theme-btn')
await sleep(550)
check('切回浅色主题', await evaluate(`document.documentElement.dataset.theme`), 'light')

/* ================= 汇总 ================= */
await sleep(300)
const fails = results.filter((r) => !r.ok)
console.log(`\n===== 自检完成：${results.length} 项，通过 ${results.length - fails.length}，失败 ${fails.length} =====`)
if (fails.length) console.log(fails.map((f) => ' - ' + f.name + ' :: ' + JSON.stringify(f.actual)).join('\n'))
const issues = consoleIssues.filter((s) => !/Download the Vue Devtools/i.test(s))
console.log(`控制台异常 / 报错：${issues.length}${issues.length ? '\n' + issues.slice(0, 10).join('\n') : ''}`)
ws.close()
process.exit(fails.length || issues.length ? 1 : 0)
