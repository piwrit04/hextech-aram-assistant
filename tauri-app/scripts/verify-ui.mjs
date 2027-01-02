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
checkTrue('海克斯详情数据齐备（1134：31 位英雄、4 轮拿取时机、胜率 57.82）', aug1134Extra.heroes.length === 31 && aug1134Extra.timing.length === 4 && aug1134Extra.overview.wr === 57.82, JSON.stringify({ h: aug1134Extra.heroes.length, t: aug1134Extra.timing.length, wr: aug1134Extra.overview.wr }))
checkTrue('首页已移除「特殊玩法攻略」入口，改为「海克斯排行」', await evaluate(`(() => { const t = document.querySelector('.quick-grid')?.innerText || ''; return t.includes('海克斯排行') && !t.includes('特殊玩法') })()`))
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
  return { title: document.querySelector('.page-head h1')?.innerText.trim(), tabs, rows: document.querySelectorAll('.rank-row').length, first: row.querySelector('.name')?.innerText.trim(), firstWr: row.querySelector('.wr')?.innerText.replace(/\\s+/g, ''), tierText: row.querySelector('.tier-badge')?.innerText.trim(), tierBg: cs(row.querySelector('.tier-badge')).backgroundColor, tierClip: cs(row.querySelector('.tier-badge')).clipPath.slice(0, 8), augCount: row.querySelectorAll('.cell-best .aug-icon').length, bestPad, scrollW: sc.offsetWidth - sc.clientWidth, cardRight: Math.round(cr.right), scrollRight: Math.round(sr.right), pageScrolls: document.documentElement.scrollHeight > window.innerHeight + 1 }
})()`)
check('强度排行：标题 + 模式按钮组 [召唤师峡谷 待开放(禁用), 海克斯大乱斗(选中)]', { title: rank.title, tabs: rank.tabs.map((t) => `${t.text}|${t.disabled}|${t.active}|${t.soon}`) }, { title: '强度排行', tabs: ['召唤师峡谷 待开放|true|false|true', '海克斯大乱斗|false|true|false'] })
checkTrue('英雄榜 173 行、首位亚索 T0（盾形红底）、胜率 58.94%', rank.rows === 173 && rank.first === '亚索' && rank.tierText === 'T0' && rank.tierBg === 'rgb(232, 64, 80)' && rank.tierClip === 'polygon(' && rank.firstWr === '58.94%', JSON.stringify({ first: rank.first, tier: rank.tierText, bg: rank.tierBg, wr: rank.firstWr, rows: rank.rows }))
checkTrue('推荐海克斯列每行 5 个图标（span 非按钮嵌套）、左内距 12', rank.augCount === 5 && rank.bestPad === '12px', JSON.stringify({ n: rank.augCount, pad: rank.bestPad }))
checkTrue('表格滚动条落在卡片外部：滚动容器有 ≥8px 滚动条槽，卡片右缘在滚动条左侧；整页本身不滚动', rank.scrollW >= 8 && rank.cardRight <= rank.scrollRight - rank.scrollW && rank.scrollRight - rank.scrollW - rank.cardRight >= 8 && !rank.pageScrolls, JSON.stringify({ scrollW: rank.scrollW, cardRight: rank.cardRight, scrollRight: rank.scrollRight, pageScrolls: rank.pageScrolls }))

await clickText('.toolbar .tab', '召唤师峡谷')
await sleep(250)
checkTrue('点击「召唤师峡谷」不切换模式（仍为海克斯大乱斗）', await evaluate(`document.querySelector('.toolbar .tab.is-active')?.innerText.includes('海克斯大乱斗')`))

await evaluate(`document.querySelector('.rank-scroll').scrollTop = 420`)
await sleep(500)
const scrolled = await evaluate(`(() => { const sc = document.querySelector('.rank-scroll'); const head = document.querySelector('.table-head'); const hr = head.getBoundingClientRect(); const sr = sc.getBoundingClientRect(); return { top: sc.scrollTop, headTop: Math.round(hr.top), boxTop: Math.round(sr.top), btt: !!document.querySelector('.back-top') } })()`)
checkTrue('表格内滚动 420px：表头吸顶（距容器顶 ≤1px）、整页不动、右下角出现回顶按钮', scrolled.top === 420 && Math.abs(scrolled.headTop - scrolled.boxTop) <= 1 && scrolled.btt, JSON.stringify(scrolled))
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
const modal = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const p = document.querySelector('.search-panel'); const r = p.getBoundingClientRect(); const i = document.querySelector('.search-input'); const f = document.querySelector('.search-panel .search-field'); return { w: Math.round(r.width), radius: cs(p).borderRadius, bg: cs(p).backgroundColor, inputH: Math.round(f.getBoundingClientRect().height), focused: document.activeElement === i, footer: !!document.querySelector('.search-foot'), escKbd: document.querySelectorAll('.search-panel .kbd').length } })()`)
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
  return { h1, tags, roleChips: document.querySelectorAll('.role-chip').length, guideCard: !!document.querySelector('.guide-card'), specialText: (document.querySelector('.hero-detail')?.innerText || '').includes('特殊玩法'), tiles, builds, spellRows, pairRows: document.querySelectorAll('.pairs-card .pair-row').length, more: document.querySelector('.pairs-more-btn')?.innerText.replace(/\\s+/g, ' ').trim(), skills, cardRadius: cs(document.querySelector('.hero-head')).borderRadius }
})()`)
checkTrue('英雄详情头部：亚索 / 纯文字定位「战士 · 刺客」/ 无胶囊标签 / 无特殊玩法卡片 / 卡片圆角 16', hd.h1 === '亚索' && hd.tags === '战士 · 刺客' && hd.roleChips === 0 && !hd.guideCard && !hd.specialText && hd.cardRadius === '16px', JSON.stringify({ h1: hd.h1, tags: hd.tags, chips: hd.roleChips, guide: hd.guideCard, special: hd.specialText }))
checkTrue('头部 4 个数据块为 B 级内嵌块（无描边、圆角 12、居中）', hd.tiles.length === 4 && hd.tiles.every((t) => t.border === '0px' && t.radius === '12px' && t.align === 'center'), JSON.stringify(hd.tiles))
const expectRails = { 核心三件套: 96, 鞋子: 96, 单件装备: 96, 出门装备: 128 }
checkTrue('出装四卡：图标区固定 96px（出门 128px），各行文字同一 x 起始', hd.builds.length === 4 && hd.builds.every((b) => b.rail === expectRails[b.title] && b.uniqueStarts === 1), JSON.stringify(hd.builds))
checkTrue('召唤师技能三行等高均分、内容垂直居中', hd.spellRows.length === 3 && new Set(hd.spellRows.map((r) => r.h)).size === 1 && hd.spellRows.every((r) => r.align === 'center'), JSON.stringify(hd.spellRows))
checkTrue('技能 Q/W/E/R 四色区分', Object.keys(hd.skills).length === 4 && new Set(Object.values(hd.skills)).size === 4, JSON.stringify(hd.skills))
check('推荐海克斯默认只显示前 10 个，底部按钮提示总数', { rows: hd.pairRows, more: hd.more }, { rows: 10, more: `展开全部 ${yasuoExtra.augments.length} 个` })
await clickSel('.pairs-more-btn')
await sleep(350)
check('点击展开后显示全部推荐海克斯', await evaluate(`document.querySelectorAll('.pairs-card .pair-row').length`), yasuoExtra.augments.length)
await clickSel('.pairs-more-btn')
await sleep(350)
check('再次点击收起回到前 10 个', await evaluate(`document.querySelectorAll('.pairs-card .pair-row').length`), 10)

await clickSel('.quality-filter .select-trigger')
await sleep(250)
await clickText('.select-option', '棱彩')
await sleep(400)
check('推荐海克斯品质筛选「棱彩」：筛选后默认仍只显示前 10 个', await evaluate(`({ rows: document.querySelectorAll('.pairs-card .pair-row').length, more: document.querySelector('.pairs-more-btn')?.innerText.replace(/\\s+/g, ' ').trim() })`), { rows: Math.min(10, yasuoPrismatic), more: `展开全部 ${yasuoPrismatic} 个` })
await clickSel('.quality-filter .select-trigger')
await sleep(250)
await clickText('.select-option', '全部品质')
await sleep(400)

await hoverSel('.hero-grid .bs-copy strong', 450)
checkTrue('英雄详情出装行不再弹出多余 tooltip', await evaluate(`(() => { const t = document.querySelector('.app-tooltip'); return !t || !t.classList.contains('is-visible') })()`))
await moveAway()

const hdAlign = await evaluate(`(() => { const c = (el) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2 }; const ink = (el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return (b.top + b.bottom) / 2 }; const out = {}; const back = document.querySelector('.back-btn'); if (back) { const i = c(back.querySelector('.app-icon')); const t = ink(back.querySelector('span')); out.back = +(t - i).toFixed(2) } const more = document.querySelector('.pairs-more-btn'); if (more) { const i = c(more.querySelector('.app-icon')); const t = ink(more.querySelector('span')); out.more = +(t - i).toFixed(2) } return out })()`)
checkTrue('图标 + 文字按钮垂直居中对齐（返回 / 展开按钮偏差 ≤1px）', Object.values(hdAlign).length === 2 && Object.values(hdAlign).every((v) => Math.abs(v) <= 1), JSON.stringify(hdAlign))
await evaluate(`document.querySelector('.hero-detail').scrollTo(0, 700)`)
await sleep(500)
const heroBtt = await evaluate(`!!document.querySelector('.back-top')`)
await clickSel('.back-top')
await sleep(1000)
checkTrue('英雄详情滚动后出现回顶按钮，点击回到顶部', heroBtt && (await evaluate(`document.querySelector('.hero-detail').scrollTop === 0 && !document.querySelector('.back-top')`)))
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
const ar = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const card = document.querySelector('.aug-card'); const grid = document.querySelector('.card-grid'); const groups = [...document.querySelectorAll('.tier-group')].map((g) => ({ tier: g.querySelector('.tier-head h2')?.innerText.trim(), n: g.querySelectorAll('.aug-card').length })); return { title: document.querySelector('.view-head h1')?.innerText.trim(), groups, cards: document.querySelectorAll('.aug-card').length, cols: cs(grid).gridTemplateColumns.split(' ').length, cardW: Math.round(card.getBoundingClientRect().width), cardTag: card.tagName, first: card.innerText.replace(/\\s+/g, ' ').trim().slice(0, 44), avatars: card.querySelectorAll('.avatars .avatar').length, more: card.querySelector('.avatar-more')?.innerText.trim(), segBtns: [...document.querySelectorAll('.seg-btn')].map((b) => b.innerText.trim() + '|' + b.tagName) } })()`)
check('海克斯排行：标题 + 5 个梯度分组（T0 10 / T1 26 / T2 36 / T3 24 / T4 143）', { title: ar.title, groups: ar.groups }, { title: '海克斯排行', groups: [{ tier: 'T0 梯度', n: 10 }, { tier: 'T1 梯度', n: 26 }, { tier: 'T2 梯度', n: 36 }, { tier: 'T3 梯度', n: 24 }, { tier: 'T4 梯度', n: 143 }] })
checkTrue('卡片视图：1280 宽一排 5 张（卡宽 176–200）、共 239 张原生按钮卡片；首卡风语者的祝福 58.19% / +6.59% / 5 头像 + 剩余数', ar.cards === 239 && ar.cols === 5 && ar.cardW >= 176 && ar.cardW <= 200 && ar.cardTag === 'BUTTON' && ar.first.startsWith('风语者的祝福 棱彩 58.19% +6.59%') && ar.avatars === 5 && /^\+\d+$/.test(ar.more || ''), JSON.stringify({ cards: ar.cards, cols: ar.cols, cardW: ar.cardW, tag: ar.cardTag, first: ar.first, avatars: ar.avatars, more: ar.more }))
checkTrue('工具栏：卡片 / 列表切换按钮为原生 button', ar.segBtns.join(',') === '卡片|BUTTON,列表|BUTTON', JSON.stringify(ar.segBtns))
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

await setInput('.aug-search input', 'mscq')
await sleep(450)
checkTrue('海克斯排行内搜索「mscq」命中秘术冲拳', await evaluate(`(() => { const names = [...document.querySelectorAll('.aug-card .card-name')].map((e) => e.innerText.trim()); return names.length === 1 && names[0] === '秘术冲拳' })()`))
await setInput('.aug-search input', '')
await sleep(400)

await clickText('.seg-btn', '列表')
await sleep(450)
const listv = await evaluate(`(() => { const pill = document.querySelector('.list-row .quality-pill'); return { head: [...document.querySelector('.list-head').querySelectorAll('span')].map((s) => s.innerText.trim()).filter(Boolean), rows: document.querySelectorAll('.list-row').length, pillW: Math.round(pill.getBoundingClientRect().width), rowTag: document.querySelector('.list-row').tagName } })()`)
check('列表视图：7 列表头、239 行、品质胶囊 60px、行为原生按钮', { head: listv.head, rows: listv.rows, pillW: listv.pillW, tag: listv.rowTag }, { head: ['海克斯', '品质', '胜率', '胜率变化', '登场率', '场次', '适配英雄'], rows: 239, pillW: 60, tag: 'BUTTON' })
await shot('desktop-05-augment-ranking-list.png')
await clickText('.seg-btn', '卡片')
await sleep(400)

/* ================= 6. 海克斯详情（专版数据） ================= */
section('6. 海克斯详情（亮出你的剑）')
await setInput('.aug-search input', '亮出你的剑')
await sleep(450)
await clickSel('.aug-card')
await waitFor(`document.querySelector('.augment-detail .pair-row')`)
await sleep(500)
const ad = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const head = document.querySelector('.aug-head'); const pill = head.querySelector('.quality-pill'); const tier = head.querySelector('.tier-badge')
  const tiles = [...head.querySelectorAll('.stat-tile')].map((t) => ({ label: t.querySelector('span').innerText.trim(), val: t.querySelector('b').innerText.replace(/\\s+/g, ' ').trim(), radius: cs(t).borderRadius, border: cs(t).borderTopWidth }))
  const back = document.querySelector('.flat-btn')?.innerText.replace(/\\s+/g, ' ').trim()
  const timing = [...document.querySelectorAll('.timing-card')].map((c) => ({ round: c.querySelector('.timing-round').innerText.trim(), badge: c.querySelector('.timing-badge').innerText.trim(), wr: c.querySelector('.timing-wr').innerText.replace(/\\s+/g, ''), tier: c.querySelector('.tier-badge')?.innerText.trim() }))
  const samples = [...document.querySelectorAll('.syn-col .syn-row .syn-sample')].map((e) => Number(e.innerText.replace(/[^0-9]/g, '')))
  const confSamples = [...document.querySelectorAll('.confront-row .syn-sample')].map((e) => Number(e.innerText.replace(/[^0-9]/g, '')))
  return { h1: head.querySelector('h1').innerText.trim(), pill: { w: Math.round(pill.getBoundingClientRect().width), h: Math.round(pill.getBoundingClientRect().height), color: cs(pill).color }, tier: tier.innerText.trim(), tierKind: tier.getAttribute('aria-label'), desc: head.querySelector('.aug-desc').innerText.trim().length, tiles, back, rows: document.querySelectorAll('.sec .pair-row').length, sub: document.querySelector('.sec .sec-title span')?.innerText.replace(/\\s+/g, ' ').trim(), timing, syn: document.querySelectorAll('.syn-col').length, posRows: document.querySelectorAll('.syn-col:nth-child(1) .syn-row').length, negRows: document.querySelectorAll('.syn-col:nth-child(2) .syn-row').length, samples, confRows: document.querySelectorAll('.confront-row').length, confSamples, confLabel: document.querySelector('.confront-label')?.innerText.trim(), cardRadius: cs(head).borderRadius }
})()`)
checkTrue('海克斯详情头部：标题 / 品质胶囊 60×24 白字 / 梯度 T0 徽章 / 描述完整 / 卡片圆角 16', ad.h1 === '亮出你的剑' && ad.pill.w === 60 && ad.pill.h === 24 && ad.pill.color === 'rgb(255, 255, 255)' && ad.tier === 'T0' && ad.tierKind.includes('海克斯梯度 T0') && ad.desc > 10 && ad.cardRadius === '16px', JSON.stringify({ h1: ad.h1, pill: ad.pill, tier: ad.tier, kind: ad.tierKind, desc: ad.desc }))
check('头部 5 个数据块（海克斯排名 / 全局胜率 / 可靠收益 / 登场率 / 对局数）与官方概览一致', ad.tiles.map((t) => `${t.label}=${t.val}`), ['海克斯排名=第 2 名', '全局胜率=57.82%', '可靠收益=+8.17%', '登场率=1.48%', '对局数=16,551,184'])
checkTrue('数据块为 B 级内嵌块（无描边、圆角 12）；返回按钮为「返回海克斯排行」', ad.tiles.every((t) => t.border === '0px' && t.radius === '12px') && ad.back === '返回海克斯排行', JSON.stringify({ back: ad.back }))
check('适配英雄：31 位（正收益 26 / 负收益 5），按胜率提升排序', { rows: ad.rows, sub: ad.sub }, { rows: 31, sub: '共 31 位 · 正收益 26 / 负收益 5' })

await clickText('.gain-opt', '负收益')
await sleep(350)
check('收益范围筛选「负收益」：5 行且全部为红色负值', await evaluate(`(() => { const rows = [...document.querySelectorAll('.sec .pair-row')]; const vals = rows.map((r) => r.querySelectorAll('.val')[1]); return { n: rows.length, allNeg: vals.every((v) => v.classList.contains('is-neg') && v.innerText.trim().startsWith('-')) } })()`), { n: 5, allNeg: true })
await clickText('.gain-opt', '正收益')
await sleep(350)
check('收益范围筛选「正收益」：26 行且全部为绿色正值', await evaluate(`(() => { const rows = [...document.querySelectorAll('.sec .pair-row')]; const vals = rows.map((r) => r.querySelectorAll('.val')[1]); return { n: rows.length, allPos: vals.every((v) => v.classList.contains('is-pos') && v.innerText.trim().startsWith('+')) } })()`), { n: 26, allPos: true })
await clickText('.gain-opt', '全部')
await sleep(350)

await clickSel('.sec .select-trigger')
await sleep(250)
await clickText('.sec .select-option', '辅助')
await sleep(400)
const roleFiltered = await evaluate(`(() => { const rows = [...document.querySelectorAll('.sec .pair-row')]; const roles = rows.map((r) => r.querySelector('.role-cell').innerText); return { n: rows.length, ok: rows.length > 0 && rows.length < 31 && roles.every((t) => t.includes('辅助')) } })()`)
checkTrue('适配英雄定位筛选「辅助」生效（行数减少且每行定位含辅助）', roleFiltered.n > 0 && roleFiltered.n < 31 && roleFiltered.ok, JSON.stringify(roleFiltered))
await clickSel('.sec .select-trigger')
await sleep(250)
await clickText('.sec .select-option', '全部定位')
await sleep(400)

check('拿取时机：4 轮卡片、最高胜率轮标「最佳时机」、推荐层级 T0 徽章', ad.timing, [
  { round: '第 1 轮', badge: '最佳时机', wr: '60.08%', tier: 'T0' },
  { round: '第 2 轮', badge: '推荐', wr: '59.20%', tier: 'T0' },
  { round: '第 3 轮', badge: '推荐', wr: '56.92%', tier: 'T0' },
  { round: '第 4 轮', badge: '推荐', wr: '54.76%', tier: 'T0' },
])
checkTrue('同选联动：正 / 负两栏均有数据，且剔除了小样本（全部 ≥500 场）', ad.syn === 2 && ad.posRows > 0 && ad.negRows > 0 && ad.samples.length >= 8 && ad.samples.every((n) => n >= 500), JSON.stringify({ pos: ad.posRows, neg: ad.negRows, minSample: Math.min(...ad.samples) }))
checkTrue('对阵关系：有数据、标签「显著被克制」、样本 ≥1000 场', ad.confRows > 0 && ad.confSamples.every((n) => n >= 1000) && ad.confLabel === '显著被克制', JSON.stringify({ n: ad.confRows, sample: ad.confSamples, label: ad.confLabel }))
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
checkTrue('推荐海克斯图标悬浮显示名称与胜率，且方向为上下、不越出视口', tipAug && tipAug.shown && ['top', 'bottom'].includes(tipAug.placement) && /胜率/.test(tipAug.text) && tipAug.top >= 0 && tipAug.bottom <= 800, JSON.stringify(tipAug))
await moveAway()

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
await setInput('.aug-search input', '亮出你的剑')
await sleep(400)
await clickSel('.aug-card')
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
