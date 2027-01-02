// 验收自检（DESIGN.md v1.1 版）：通过 CDP 在真实页面里核对浅色设计标准与关键交互。
// 需要应用带远程调试端口启动（仅验证用，不影响正式包）：
//   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9222 --remote-allow-origins=*"
// 或使用任意 Chromium 打开 vite preview 并对端口跑本脚本。
// 用法：node scripts/verify-ui.mjs   （可选环境变量 CDP_PORT=9222）
// 说明：脚本会先把主题 / 强调色 / 动效重置为默认（浅色 + 樱粉 + 完整动效），并用 1280×800 视口核对。
import fs from 'node:fs'
import path from 'node:path'

const DS = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/data/rankings.json'), 'utf8'))
const GUIDE_INDEX = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/data/guides.json'), 'utf8'))
const heroSorted = [...DS.heroes].sort((a, b) => b.wr - a.wr || a.rank - b.rank)
const yasuo = DS.heroes.find((h) => h.name === '亚索')
const yasuoGuideCount = (GUIDE_INDEX.heroGuides[yasuo.id] || []).length
const tierCounts = DS.heroes.reduce((acc, h) => ((acc[h.tier] = (acc[h.tier] || 0) + 1), acc), {})
const lightInkCount = DS.augments.filter((a) => a.iconTone === 'light').length
const topGamesHero = [...DS.heroes].sort((a, b) => b.games - a.games || a.rank - b.rank)[0]
console.log(`数据集：${DS.meta.patch} · ${DS.meta.date} · ${DS.heroes.length} 英雄 / ${DS.augments.length} 海克斯 · 档位 ${JSON.stringify(tierCounts)}`)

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
  results.push({ name, ok, actual, expected })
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
  await sleep(500)
}

await send('Runtime.enable')
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
await evaluate(`localStorage.clear()`)
await send('Page.reload')
await sleep(1300)
await waitFor(`document.querySelector('.quick-card')`)
await sleep(300)

/* ================= 0. 首页与壳层 ================= */
section('0. 首页与壳层')
checkTrue('默认进入首页（快捷卡 + 胜率速览）', await evaluate(`!!document.querySelector('.quick-card') && !!document.querySelector('.board')`))
await goNav('ranking')
await waitFor(`document.querySelector('.rank-row')`)
check('侧边导航：7 项 + 分组标题 [对局, 数据]', await evaluate(`({ items: [...document.querySelectorAll('.nav-item')].map(n => n.querySelector('.nav-text')?.innerText.trim()), groups: [...document.querySelectorAll('.nav-group-label')].map(n => n.innerText.trim()) })`), { items: ['首页', '资料', '对局中', '强度排行', '攻略', '查分', '设置'], groups: ['对局', '数据'] })
const shell = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const nav = document.querySelector('.nav-item')
  const pill = document.querySelector('.nav-pill')
  const active = document.querySelector('.nav-item.is-active')
  const label = document.querySelector('.nav-group-label')
  const slogan = document.querySelector('.brand-slogan')
  const navEl = document.querySelector('.nav')
  const vals = [...document.querySelectorAll('.status-value')].map((v) => ({ bg: cs(v).backgroundColor, color: cs(v).color }))
  return {
    navRadius: cs(nav).borderRadius, pillRadius: cs(pill).borderRadius, navH: cs(nav).height, navGap: cs(navEl).rowGap,
    activeBg: cs(pill).backgroundColor, activeImg: cs(pill).backgroundImage, activeColor: cs(active).color,
    labelPad: cs(label).padding, labelMarginTop: cs(label).marginTop, labelSize: cs(label).fontSize, labelColor: cs(label).color, sloganH: slogan ? cs(slogan).height : null,
    vals,
  }
})()`)
checkTrue('侧边栏：导航项与选中块圆角 12px（与按钮/按钮组同档），项高 34、间距 2，选中纯粉平铺白字', shell.navRadius === '12px' && shell.pillRadius === '12px' && shell.navH === '34px' && shell.navGap === '2px' && shell.activeBg === 'rgb(238, 112, 147)' && shell.activeImg === 'none' && shell.activeColor === 'rgb(255, 255, 255)', JSON.stringify({ navRadius: shell.navRadius, pillRadius: shell.pillRadius, navH: shell.navH, gap: shell.navGap }))
checkTrue('侧边栏：分组收紧（标题 margin-top 10 / padding 0 10 4 / 字号 11 灰），slogan 槽位高 16px', shell.labelPad === '0px 10px 4px' && shell.labelMarginTop === '10px' && shell.labelSize === '11px' && shell.labelColor === 'rgb(110, 103, 132)' && shell.sloganH === '16px', JSON.stringify({ pad: shell.labelPad, mt: shell.labelMarginTop, size: shell.labelSize, color: shell.labelColor, sloganH: shell.sloganH }))
checkTrue('侧边栏底部两个数值胶囊统一中性（无蓝无粉字）', shell.vals.length === 2 && shell.vals.every((v) => v.bg === 'rgb(245, 245, 248)' && v.color === 'rgb(74, 62, 96)'), JSON.stringify(shell.vals))
const sideLayout = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const sb = document.querySelector('.sidebar'); const brand = document.querySelector('.brand'); const nav = document.querySelector('.nav')
  const toggle = document.querySelector('.sidebar .sidebar-toggle')
  const sr = sb.getBoundingClientRect(); const tg = toggle?.getBoundingClientRect()
  return { padTop: cs(sb).paddingTop, brandPadBottom: cs(brand).paddingBottom, brandTop: Math.round(brand.getBoundingClientRect().top), navTop: Math.round(nav.getBoundingClientRect().top), gapLogoNav: Math.round(nav.getBoundingClientRect().top - brand.querySelector('.brand-mark').getBoundingClientRect().bottom), toggle: !!toggle, toggleLabel: toggle?.getAttribute('aria-label'), toggleSize: toggle ? [Math.round(tg.width), Math.round(tg.height)] : null, rightInset: tg ? Math.round(sr.right - tg.right) : null, bottomInset: tg ? Math.round(sr.bottom - tg.bottom) : null, inTopbar: !!document.querySelector('.topbar .sidebar-toggle') }
})()`)
checkTrue('侧边栏整体下移：顶部内距 34 / Logo 与导航留白 56；展开/收起按钮在侧边栏底部右侧（32×32，距右 ≤24 / 距底 ≤24，顶栏不再有）', sideLayout.padTop === '34px' && sideLayout.brandPadBottom === '56px' && sideLayout.gapLogoNav >= 56 && sideLayout.toggle && !sideLayout.inTopbar && sideLayout.toggleLabel === '收起侧边栏' && sideLayout.toggleSize.join('x') === '32x32' && sideLayout.rightInset <= 24 && sideLayout.bottomInset <= 24, JSON.stringify(sideLayout))
await clickSel('.sidebar .sidebar-toggle'); await sleep(420)
const sideCollapsed = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); return { shell: document.querySelector('.app-shell').classList.contains('is-sidebar-collapsed'), w: Math.round(document.querySelector('.sidebar').getBoundingClientRect().width), labelDisplay: cs(document.querySelector('.nav-group-label')).display, textDisplay: cs(document.querySelector('.brand-text')).display, label: document.querySelector('.sidebar .sidebar-toggle')?.getAttribute('aria-label'), stored: localStorage.getItem('hexarchive.sidebar'), mainLeft: Math.round(document.querySelector('.app-main').getBoundingClientRect().left) } })()`)
checkTrue('侧边栏收起：宽 76、主内容左移同步、品牌文字/分组标题隐藏、按钮变「展开侧边栏」并持久化', sideCollapsed.shell && sideCollapsed.w === 76 && sideCollapsed.mainLeft === 76 && sideCollapsed.labelDisplay === 'none' && sideCollapsed.textDisplay === 'none' && sideCollapsed.label === '展开侧边栏' && sideCollapsed.stored === 'collapsed', JSON.stringify(sideCollapsed))
await clickSel('.sidebar .sidebar-toggle'); await sleep(420)
const sideRestored = await evaluate(`(() => ({ shell: document.querySelector('.app-shell').classList.contains('is-sidebar-collapsed'), w: Math.round(document.querySelector('.sidebar').getBoundingClientRect().width), label: document.querySelector('.sidebar .sidebar-toggle')?.getAttribute('aria-label'), stored: localStorage.getItem('hexarchive.sidebar') }))()`)
checkTrue('再次点击展开侧边栏：恢复 232 宽、按钮回「收起侧边栏」', !sideRestored.shell && sideRestored.w === 232 && sideRestored.label === '收起侧边栏' && sideRestored.stored === 'expanded', JSON.stringify(sideRestored))

/* ================= 1. 设计令牌 ================= */
section('1. 浅色设计令牌')
const tk = await evaluate(`(() => {
  const r = getComputedStyle(document.documentElement)
  const g = (k) => r.getPropertyValue(k).trim().toLowerCase()
  return {
    primary: g('--primary'), highlight: g('--highlight'), tooltipBg: g('--tooltip-bg'), pos: g('--win-text'), neg: g('--loss-text'),
    rControl: g('--radius-control'), rNav: g('--radius-nav'), rInner: g('--radius-inner'), rCard: g('--radius-card'), rPill: g('--radius-pill'),
    searchPanelW: g('--search-panel-w'), searchW: g('--search-w'), segRaised: g('--seg-track-raised'), augTile: g('--aug-tile-bg'),
    hover: g('--primary-hover'), press: g('--primary-press'), ptext: g('--primary-text'),
  }
})()`)
checkTrue('唯一高亮粉 #ee7093：primary / highlight / tooltip 底同色', tk.primary === '#ee7093' && tk.highlight === '#ee7093' && tk.tooltipBg === '#ee7093', JSON.stringify([tk.primary, tk.highlight, tk.tooltipBg]))
checkTrue('深粉废弃：primary-hover / press 不再输出旧深粉，primary-text 回归墨色', !['#e25c83', '#d14870', '#b8375e', '#e05a83'].includes(tk.hover) && !['#e25c83', '#d14870', '#b8375e'].includes(tk.press) && tk.ptext === '#4a3e60', JSON.stringify([tk.hover, tk.press, tk.ptext]))
checkTrue('胜率语义色：高绿 #15803d / 低红 #c22f4c（无蓝）', tk.pos === '#15803d' && tk.neg === '#c22f4c', JSON.stringify([tk.pos, tk.neg]))
checkTrue('圆角统一：卡片 16 / 按钮与选中态 12（nav、inner 同步 12）/ 标签 9999', tk.rControl === '12px' && tk.rNav === '12px' && tk.rInner === '12px' && tk.rCard === '16px' && tk.rPill === '9999px', JSON.stringify(tk))
checkTrue('搜索 384/600、图标底衬统一深紫渐变（浅色沿用深色样式，不再用浅紫底）', tk.searchW === '384px' && tk.searchPanelW === '600px' && tk.augTile.includes('linear-gradient') && tk.augTile.includes('#453659'), JSON.stringify([tk.searchW, tk.searchPanelW, tk.augTile]))

/* ================= 2. 排行页 ================= */
section('2. 强度排行')
const headLayout = await evaluate(`(() => {
  const view = document.querySelector('.ranking-view')
  const head = view.querySelector('.page-head')
  const toolbar = view.querySelector('.page-toolbar')
  const hr = head.getBoundingClientRect(), tr = toolbar.getBoundingClientRect(), cr = view.querySelector('.table-card').getBoundingClientRect()
  return { title: head.innerText.trim(), headKids: head.children.length, gap1: Math.round(tr.top - hr.bottom), gap2: Math.round(cr.top - tr.bottom) }
})()`)
checkTrue('页面标题独占一排（仅 h1），工具栏另起一排，间距 12px', headLayout.title === '强度排行' && headLayout.headKids === 1 && headLayout.gap1 === 12 && headLayout.gap2 === 12, JSON.stringify(headLayout))
const tabs = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const box = document.querySelector('.tabs'); const tabs = [...document.querySelectorAll('.tab')]; const active = document.querySelector('.tab.is-active'); const idle = tabs.find((t) => !t.classList.contains('is-active'))
  return { thumb: !!document.querySelector('.tab-pill'), tabsBg: cs(box).backgroundColor, tabsBorder: cs(box).borderTopWidth, tabsShadow: cs(box).boxShadow, tabsGap: cs(box).gap, idleBg: cs(idle).backgroundColor, idleBorder: cs(idle).borderTopWidth, idleShadow: cs(idle).boxShadow, activeBg: cs(active).backgroundColor, activeShadow: cs(active).boxShadow, idleH: cs(idle).height }
})()`)
checkTrue('页签 = 卡片式分段：无凹槽背景/描边/阴影，未选中白底描边 + 轻卡片阴影（无 2px 立体底沿），选中粉底白字', !tabs.thumb && tabs.tabsBg === 'rgba(0, 0, 0, 0)' && tabs.tabsBorder === '0px' && tabs.tabsShadow === 'none' && tabs.tabsGap === '6px' && tabs.idleBg === 'rgb(255, 255, 255)' && tabs.idleBorder === '1px' && tabs.idleShadow !== 'none' && !tabs.idleShadow.includes('0px 2px 0px') && tabs.activeBg === 'rgb(238, 112, 147)' && tabs.activeShadow !== 'none' && !tabs.activeShadow.includes('0px 2px 0px') && tabs.idleH === '32px', JSON.stringify(tabs))
check('排序分段按钮组已删除（工具栏无 .sort-group）', await evaluate(`!!document.querySelector('.sort-group')`), false)
const selStat = await evaluate(`(() => {
  const t = document.querySelector('.select-trigger'); const tr = t.getBoundingClientRect(); const cs = getComputedStyle(t)
  const kids = [...t.children].map((e) => { const r = e.getBoundingClientRect(); return (r.left + r.right) / 2 })
  const mid = (Math.min(...kids) + Math.max(...kids)) / 2
  const val = t.querySelector('.trigger-value')
  const icon = t.querySelector('.trigger-icon'); const arrow = t.querySelector('.trigger-arrow')
  return { w: Math.round(tr.width), h: Math.round(tr.height), radius: cs.borderRadius, bg: cs.backgroundColor, pad: cs.padding, gap: cs.gap, iconSize: Math.round(icon.getBoundingClientRect().width), arrowSize: Math.round(arrow.getBoundingClientRect().width), centerDiff: +Math.abs(mid - (tr.left + tr.right) / 2).toFixed(2), text: val.innerText, truncated: val.scrollWidth > val.clientWidth + 0.5, shadow: cs.boxShadow }
})()`)
checkTrue('筛选下拉：固定 112×32、padding 0 12、gap 6、图标 14 / 箭头 12、整组居中（偏差 ≤0.5px）、不截断、白卡轻阴影', selStat.w === 112 && selStat.h === 32 && selStat.pad === '0px 12px' && selStat.gap === '6px' && selStat.iconSize === 14 && selStat.arrowSize === 12 && selStat.centerDiff <= 0.5 && !selStat.truncated && selStat.radius === '12px' && selStat.bg === 'rgb(255, 255, 255)' && selStat.shadow !== 'none' && !selStat.shadow.includes('0px 2px 0px'), JSON.stringify(selStat))
await clickSel('.select-trigger'); await sleep(250)
const selOpt = await evaluate(`(() => { const opt = document.querySelector('.select-option'); const menu = document.querySelector('.select-menu'); return { first: opt?.innerText.trim(), menuRadius: menu ? getComputedStyle(menu).borderRadius : null } })()`)
checkTrue('下拉面板：首项「全部定位」、圆角 12', selOpt.first === '全部定位' && selOpt.menuRadius === '12px', JSON.stringify(selOpt))
await clickSel('.select-option'); await sleep(200)
const heroRow = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const row = document.querySelector('.rank-row'); const head = document.querySelector('.table-head')
  const cols = cs(row).gridTemplateColumns.split(' ').map(parseFloat)
  const best = row.querySelector('.cell-best'); const arrow = row.querySelector('.cell-arrow')
  const tier = row.querySelector('.tier-badge')
  const wr = row.querySelector('.wr')
  const bestHead = head.querySelector('.th-best')
  return {
    heads: [...head.children].map((c) => c.innerText.trim()), cells: row.children.length, cols,
    bestW: Math.round(best.getBoundingClientRect().width), gapBestArrow: Math.round(arrow.getBoundingClientRect().left - best.getBoundingClientRect().right),
    bestPad: cs(best).paddingLeft, bestHeadPad: bestHead ? cs(bestHead).paddingLeft : null,
    tier: { text: tier.innerText.trim(), w: Math.round(tier.getBoundingClientRect().width), h: Math.round(tier.getBoundingClientRect().height), clip: cs(tier).clipPath, bg: cs(tier).backgroundColor, color: cs(tier).color },
    wrColor: cs(wr).color,
  }
})()`)
check('英雄排行 8 列结构', heroRow.heads, ['排名', '英雄', '强度', '胜率', '登场率', '场次', '推荐海克斯', ''])
checkTrue('列宽：推荐海克斯列 minmax(180px,1.1fr) 且左 padding 16（表头/单元格一致）、场次列 88px、紧邻 24px 箭头列', heroRow.bestPad === '16px' && heroRow.bestHeadPad === '16px' && heroRow.gapBestArrow === 12 && heroRow.cols[5] === 88 && Math.abs(heroRow.cols[6] / heroRow.cols[1] - 1.1) < 0.06 && heroRow.bestW === Math.round(heroRow.cols[6]) && heroRow.cols[heroRow.cols.length - 1] === 24, JSON.stringify({ bestW: heroRow.bestW, ratio: +(heroRow.cols[6] / heroRow.cols[1]).toFixed(3), pad: heroRow.bestPad, headPad: heroRow.bestHeadPad, cols: heroRow.cols }))
checkTrue('强度 T 级参考 101.qq.com：T0–T4 五档盾形徽章（26×30、clip-path 尖底、101 官方色 #E84050 米白字）', heroRow.tier.text === 'T0' && heroRow.tier.w === 26 && heroRow.tier.h === 30 && heroRow.tier.clip.includes('polygon') && heroRow.tier.bg === 'rgb(232, 64, 80)' && heroRow.tier.color === 'rgb(247, 241, 222)', JSON.stringify(heroRow.tier))
check('T 级分布（101 百分位算法：T0 7 / T1 19 / T2 26 / T3 17 / T4 104）', tierCounts, { T0: 7, T1: 19, T2: 26, T3: 17, T4: 104 })

const align = await evaluate(`(() => {
  const head = document.querySelector('.table-head'); const row = document.querySelector('.rank-row')
  const centerDiff = (col, cell) => { const h = head.children[col].getBoundingClientRect(); const c = cell.getBoundingClientRect(); return Math.abs((h.left + h.right) / 2 - (c.left + c.right) / 2) }
  const res = {}
  res.rank = centerDiff(0, row.children[0])
  res.tier = centerDiff(2, row.children[2])
  res.wr = centerDiff(3, row.children[3].firstElementChild)
  res.pick = centerDiff(4, row.children[4].firstElementChild)
  res.games = centerDiff(5, row.children[5].firstElementChild)
  res.bestLeft = Math.abs(head.children[6].getBoundingClientRect().left - row.children[6].getBoundingClientRect().left)
  res.heroLeft = Math.abs(head.children[1].getBoundingClientRect().left - row.children[1].getBoundingClientRect().left)
  return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, +v.toFixed(2)]))
})()`)
checkTrue('对齐：数值列（排名/强度/胜率/登场率/场次）表头与内容居中偏差 ≤0.5px，英雄/推荐海克斯左对齐', Object.values(align).every((v) => v <= 0.5), JSON.stringify(align))
const sortHead = await evaluate(`(() => {
  const btns = [...document.querySelectorAll('.th-sort')]
  return btns.map((b) => { const l = b.querySelector('.th-label').getBoundingClientRect(); const i = b.querySelector('.app-icon').getBoundingClientRect(); const cs = getComputedStyle(b.querySelector('.app-icon')); return { label: b.querySelector('.th-label').innerText, gap: Math.round(i.left - l.right), pos: cs.position, opacity: +cs.opacity, color: cs.color, active: b.classList.contains('is-active') } })
})()`)
checkTrue('排序箭头紧贴表头文字（间距 4px）且始终占位；激活列箭头粉色，其余淡显', sortHead.length === 3 && sortHead.every((s) => s.gap === 4 && s.pos === 'static') && sortHead[0].active && sortHead[0].color === 'rgb(238, 112, 147)' && sortHead[1].opacity < 1, JSON.stringify(sortHead))
const wrStat = await evaluate(`(() => {
  const rows = [...document.querySelectorAll('.rank-row')]; let mismatch = 0; const colors = {}
  for (const r of rows) { const el = r.querySelector('.wr'); const v = parseFloat(el.innerText); const k = v >= 52 ? 'high' : v < 48 ? 'low' : 'mid'; const c = el.className; const hasH = /is-high/.test(c), hasL = /is-low/.test(c); const ok = k === 'high' ? hasH : k === 'low' ? hasL : (!hasH && !hasL); if (!ok) mismatch++; colors[k] = getComputedStyle(el).color }
  return { n: rows.length, mismatch, colors }
})()`)
check('胜率着色与阈值（≥52 绿 / <48 红 / 中段中性）不符行数', wrStat.mismatch, 0)
checkTrue('胜率三色：#15803d / #4a3e60 / #c22f4c（无蓝）', wrStat.colors.high === 'rgb(21, 128, 61)' && wrStat.colors.low === 'rgb(194, 47, 76)' && wrStat.colors.mid === 'rgb(74, 62, 96)', JSON.stringify(wrStat.colors))
await clickText('.th-sort', '场次'); await sleep(450)
const sortedTop = await evaluate(`({ name: document.querySelector('.rank-row .name').innerText.trim(), games: document.querySelector('.rank-row .games-num').innerText.trim() })`)
check('表头点「场次」按场次降序：首位为场次最高英雄（' + topGamesHero.name + '）', sortedTop.name, topGamesHero.name)
await shot('desktop-01-ranking-heroes.png')

await clickText('.tab', '海克斯排行'); await sleep(550)
const augTab = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const pills = [...document.querySelectorAll('.rank-row .quality-pill')].map((p) => ({ text: p.innerText.trim(), w: Math.round(p.getBoundingClientRect().width), h: Math.round(p.getBoundingClientRect().height), bg: cs(p).backgroundColor, color: cs(p).color, shadow: cs(p).boxShadow !== 'none', border: cs(p).borderTopWidth, icon: !!p.querySelector('.app-icon') }))
  const icon = document.querySelector('.rank-row .aug-icon'); const lighter = document.querySelector('.rank-row .aug-icon img.is-light-ink')
  const heads = [...document.querySelectorAll('.table-head .th')].map((h) => h.innerText.trim())
  const sortBtn = [...document.querySelectorAll('.th-sort')].find((b) => b.innerText.includes('胜率变化'))
  return { pills, iconBgImg: cs(icon).backgroundImage, iconW: Math.round(icon.getBoundingClientRect().width), iconPad: cs(icon).padding, iconBorder: cs(icon).borderTopColor, lightInkCount: document.querySelectorAll('.aug-icon img.is-light-ink').length, lighterFilter: lighter ? cs(lighter).filter : null, heads, sortLabels: [...document.querySelectorAll('.th-sort .th-label')].map((l) => l.innerText) , sortH: sortBtn ? Math.round(sortBtn.getBoundingClientRect().height) : null }
})()`)
check('海克斯排行 8 列结构', augTab.heads, ['排名', '海克斯', '品质', '胜率', '胜率变化', '登场率', '场次', ''])
const deltaCells = await evaluate(`[...document.querySelectorAll('.rank-row .delta')].slice(0, 6).map((e) => ({ text: e.innerText.trim(), icons: e.querySelectorAll('.app-icon').length, color: getComputedStyle(e).color }))`)
checkTrue('胜率变化列去掉重复箭头：仅 +/- 数值（无 .app-icon），正值绿色', deltaCells.length === 6 && deltaCells.every((d) => d.icons === 0 && /^[+-]/.test(d.text)) && deltaCells[0].color === 'rgb(21, 128, 61)', JSON.stringify(deltaCells))
checkTrue('品质胶囊四档同构：60×24、实心纯色 + 白字 + 图标 + 阴影（无描边/虚线，四档底色齐全）', augTab.pills.length > 20 && augTab.pills.every((p) => p.w === 60 && p.h === 24 && p.color === 'rgb(255, 255, 255)' && p.shadow && p.border === '0px' && p.icon) && new Set(augTab.pills.map((p) => p.bg)).size === 4, JSON.stringify({ n: augTab.pills.length, bgs: [...new Set(augTab.pills.map((p) => p.bg))], sample: augTab.pills[0] }))
checkTrue('海克斯图标浅色底衬 = 深色深紫渐变、描边提亮 #8b70b3、padding 4 contain；白墨图标不再加剪影滤镜', augTab.iconBgImg.includes('linear-gradient') && augTab.iconBgImg.includes('69, 54, 89') && augTab.iconPad === '4px' && augTab.iconBorder === 'rgb(139, 112, 179)' && augTab.iconW === 30 && augTab.lightInkCount === lightInkCount && augTab.lighterFilter === 'none', JSON.stringify({ bg: augTab.iconBgImg, pad: augTab.iconPad, border: augTab.iconBorder, w: augTab.iconW, lightInk: augTab.lightInkCount, filter: augTab.lighterFilter }))
checkTrue('海克斯排序列：胜率 / 胜率变化 / 登场率 / 场次 可排序', JSON.stringify(augTab.sortLabels) === JSON.stringify(['胜率', '胜率变化', '登场率', '场次']) && augTab.sortH > 30, JSON.stringify([augTab.sortLabels, augTab.sortH]))
await shot('desktop-02-ranking-augments.png')

/* ================= 3. 全局搜索 ================= */
section('3. 全局搜索')
const trig = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const t = document.querySelector('.search-trigger'); const r = t.getBoundingClientRect()
  const ks = [...t.querySelectorAll('.kbd')]
  const last = ks[ks.length - 1]; const lastR = last ? last.getBoundingClientRect() : null
  const k = ks[0] ? cs(ks[0]) : null
  return { w: Math.round(r.width), h: Math.round(r.height), centerOff: +Math.abs((r.left + r.right) / 2 - window.innerWidth / 2).toFixed(2), radius: cs(t).borderRadius, beamAnim: getComputedStyle(t, '::before').animationName, keycaps: ks.map((x) => x.innerText.trim()), kbdH: k ? k.height : null, kbdRadius: k ? k.borderRadius : null, kbdPad: k ? k.padding : null, kbdMinW: k ? k.minWidth : null, kbdFont: k ? k.fontSize : null, kbdShadow: k ? k.boxShadow : null, kbdW: ks.map((x) => Math.round(x.getBoundingClientRect().width)), gap: ks.length === 2 ? Math.round(ks[1].getBoundingClientRect().left - ks[0].getBoundingClientRect().right) : null, rightInset: lastR ? Math.round(r.right - lastR.right) : null }
})()`)
checkTrue('搜索触发器：384×36 白卡居中、圆角 12（与控件一致，不再 9999 胶囊）；Ctrl+K 双键帽 20 高/圆角 5/间距 3 贴右；带流光描边动画', trig.w === 384 && trig.h === 36 && trig.centerOff <= 1 && trig.radius === '12px' && trig.beamAnim.startsWith('search-beam-spin') && trig.keycaps.join('+') === 'Ctrl+K' && trig.kbdH === '20px' && trig.kbdMinW === '20px' && trig.kbdPad === '0px 5px' && trig.kbdRadius === '5px' && trig.kbdFont === '11px' && trig.kbdShadow.includes('-2px') && trig.gap === 3 && trig.kbdW.every((w) => w >= 20) && trig.rightInset <= 10, JSON.stringify(trig))
await clickSel('.search-trigger'); await sleep(350)
const modal = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const p = document.querySelector('.search-panel'); const r = p.getBoundingClientRect(); const inp = document.querySelector('.search-field')
  return { w: Math.round(r.width), centerOff: +Math.abs((r.left + r.right) / 2 - window.innerWidth / 2).toFixed(2), radius: cs(p).borderRadius, bg: cs(p).backgroundColor, inputH: Math.round(inp.getBoundingClientRect().height), footer: !!document.querySelector('.search-foot, .sf-hint, .sf-count'), escKbd: document.querySelectorAll('.search-panel .kbd').length, focused: document.activeElement?.classList.contains('search-input') }
})()`)
checkTrue('浮窗：600px 白卡圆角 16、输入框高 48、无底栏提示、无 Esc 键帽、打开即聚焦', modal.w === 600 && modal.centerOff <= 1 && modal.radius === '16px' && modal.bg === 'rgb(255, 255, 255)' && modal.inputH === 48 && !modal.footer && modal.escKbd === 0 && modal.focused, JSON.stringify(modal))
await setInput('.search-input', '风男'); await sleep(400)
const r1 = await evaluate(`(() => ({ names: [...document.querySelectorAll('.search-result .res-name')].map((e) => e.innerText.trim()), groups: [...document.querySelectorAll('.search-group-head')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim()), activeBg: getComputedStyle(document.querySelector('.search-result.is-active')).backgroundColor, activeBar: getComputedStyle(document.querySelector('.search-result.is-active')).boxShadow }))()`)
checkTrue('外号搜索「风男」→ 亚索（分组头中性计数、当前项浅粉底 + 左粉条）', r1.names[0] === '亚索' && r1.groups[0] === '英雄 1' && r1.activeBg === 'rgb(253, 238, 243)' && r1.activeBar.includes('238, 112, 147'), JSON.stringify(r1))
await shot('desktop-03-search-alias.png')
await setInput('.search-input', 'mscq'); await sleep(400)
check('模糊子序列 / 首字母「mscq」→ 秘术冲拳', await evaluate(`[...document.querySelectorAll('.search-result .res-name')].map((e) => e.innerText.trim())`), ['秘术冲拳'])
await setInput('.search-input', 'yasuo'); await sleep(400)
checkTrue('全拼「yasuo」→ 亚索', (await evaluate(`[...document.querySelectorAll('.search-result .res-name')].map((e) => e.innerText.trim())`))[0] === '亚索')
await setInput('.search-input', '亚'); await sleep(400)
checkTrue('命中片段高亮（.res-hit 存在）', await evaluate(`!!document.querySelector('.search-result .res-hit')`))
await setInput('.search-input', 'zzz不存在xyz'); await sleep(400)
const empty = await evaluate(`({ strong: document.querySelector('.search-empty strong')?.innerText.trim(), p: document.querySelector('.search-empty p')?.innerText.trim(), footer: !!document.querySelector('.search-foot') })`)
checkTrue('空态：没有找到「…」+ 外号/拼音提示，无底栏', empty.strong === '没有找到「zzz不存在xyz」' && empty.p.includes('外号') && !empty.footer, JSON.stringify(empty))
await shot('desktop-04-search-empty.png')
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
await sleep(320)
check('Esc 关闭搜索浮窗（功能保留）', await evaluate(`!!document.querySelector('.search-trigger') && !document.querySelector('.search-panel')`), true)

/* ================= 4. 英雄详情 ================= */
section('4. 英雄详情（亚索）')
await clickText('.tab', '英雄排行'); await sleep(550)
await clickSel('.search-trigger'); await sleep(320)
await setInput('.search-input', '亚索'); await sleep(420)
await clickSel('.search-result'); await sleep(1200)
await waitFor(`document.querySelector('.hero-detail')`)
const hd = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const h1 = document.querySelector('.hero-detail h1')?.innerText.trim()
  const tiles = [...document.querySelectorAll('.hero-head .stat-tile')].map((t) => ({ bg: cs(t).backgroundColor, border: cs(t).borderTopWidth, shadow: cs(t).boxShadow, align: cs(t).alignItems, radius: cs(t).borderRadius }))
  const tagEl = document.querySelector('.hero-tags')
  const roleText = tagEl ? tagEl.innerText.trim() : null
  const roleFont = tagEl ? cs(tagEl).fontSize : null
  const roleChipCount = document.querySelectorAll('.hero-tags .role-chip').length
  const sections = [...document.querySelectorAll('.detail-wrap > *')].map((e) => e.className)
  const guide = document.querySelector('.guide-card')
  const headIcon = guide ? cs(guide.querySelector('.guide-card-head .app-icon')).color : null
  const tier = document.querySelector('.hero-head .tier-badge')
  const builds = [...document.querySelectorAll('.hero-grid .build-section')].filter((b) => !b.classList.contains('is-spell')).map((b) => { const starts = [...b.querySelectorAll('.bs-copy')].map((c) => Math.round(c.getBoundingClientRect().left)); const row = b.querySelector('.bs-row'); return { title: b.querySelector('h3').innerText, uniqueStarts: [...new Set(starts)].length, rows: starts.length, rail: row ? Math.round(parseFloat(cs(row).gridTemplateColumns.split(' ')[0])) : null } })
  const spell = document.querySelector('.build-section.is-spell'); const spellRows = spell ? [...spell.querySelectorAll('.bs-row')].map((r) => Math.round(r.getBoundingClientRect().height)) : []
  const skillCard = document.querySelector('.skill-card'); const skillH = skillCard ? Math.round(skillCard.getBoundingClientRect().height) : 0; const spellH = spell ? Math.round(spell.getBoundingClientRect().height) : 0
  const stepColors = {}; document.querySelectorAll('.sk-step').forEach((s) => { const k = s.querySelector('b').innerText; stepColors[k] = cs(s.querySelector('b')).backgroundColor })
  const filter = document.querySelector('.pairs-card .select-trigger')
  return { h1, tiles, roleText, roleFont, roleChipCount, sections, guideCard: !!guide, guideChips: guide ? guide.querySelectorAll('.guide-chip').length : 0, headIcon, hasEscHint: !!document.querySelector('.back-row .kbd, .back-hint'), hasMode: !!document.querySelector('.hero-mode'), tierText: tier?.innerText.trim(), builds, spellRows, skillH, spellH, stepColors, filterW: filter ? Math.round(filter.getBoundingClientRect().width) : null, filterText: filter?.innerText.trim(), maxW: cs(document.querySelector('.detail-wrap')).maxWidth }
})()`)
checkTrue('进入英雄详情（亚索）并返回按钮无 Esc 键帽、无「海克斯大乱斗 · 国服 101」旧文案', hd.h1 === '亚索' && !hd.hasEscHint && !hd.hasMode, JSON.stringify({ h1: hd.h1, esc: hd.hasEscHint, mode: hd.hasMode }))
checkTrue('头部 4 个 stat-tile = B 级内嵌块：无描边无阴影 #f7f6fb 圆角 12 内容居中', hd.tiles.length === 4 && hd.tiles.every((t) => t.border === '0px' && t.shadow === 'none' && t.radius === '12px' && t.align === 'center' && (t.bg === 'rgb(247, 246, 251)' || t.bg === 'rgba(238, 112, 147, 0.08)')), JSON.stringify(hd.tiles))
checkTrue('定位全站纯文字小字（战士 · 刺客，无胶囊标签）', hd.roleText === '战士 · 刺客' && hd.roleFont === '12px' && hd.roleChipCount === 0, JSON.stringify({ text: hd.roleText, font: hd.roleFont, chips: hd.roleChipCount }))
checkTrue('特殊玩法为独立 A 级卡片（位于头部卡与出装网格之间），标题图标粉色，chips = 攻略数', hd.guideCard && hd.sections.findIndex((s) => s.includes('guide-card')) === 2 && hd.sections.findIndex((s) => s.includes('hero-grid')) === 3 && hd.guideChips === yasuoGuideCount && hd.headIcon === 'rgb(238, 112, 147)', JSON.stringify({ sections: hd.sections, chips: hd.guideChips, icon: hd.headIcon }))
const expectRails = { 核心三件套: 96, 鞋子: 96, 单件装备: 96, 出门装备: 128 }
checkTrue('出装卡：图标区固定宽 96px（3 图标）/ 出门 128px（4 图标），四卡同一规则，各行文字同一 x 起始', hd.builds.length === 4 && hd.builds.every((b) => b.uniqueStarts === 1 && b.rail === expectRails[b.title]), JSON.stringify(hd.builds))
checkTrue('召唤师技能三行等高且与技能卡底部对齐（均分空白）', hd.spellRows.length === 3 && new Set(hd.spellRows).size === 1 && Math.abs(hd.skillH - hd.spellH) <= 1, JSON.stringify({ rows: hd.spellRows, skillH: hd.skillH, spellH: hd.spellH }))
checkTrue('技能 Q/W/E/R 四色区分', ['Q', 'W', 'E', 'R'].every((k) => hd.stepColors[k]) && new Set(Object.values(hd.stepColors)).size === 4, JSON.stringify(hd.stepColors))
checkTrue('推荐海克斯品质筛选为统一下拉（112px，全部品质）', hd.filterW === 112 && hd.filterText === '全部品质', JSON.stringify({ w: hd.filterW, t: hd.filterText }))
const pairHead = await evaluate(`[...document.querySelectorAll('.pairs-card .pair-thead span')].map((s) => getComputedStyle(s).justifyContent)`)
checkTrue('推荐海克斯表头：品质/搭配胜率/胜率变化/对局数 全部居中', pairHead.slice(1, 5).every((j) => j === 'center'), JSON.stringify(pairHead))
await shot('desktop-05-hero-detail.png')
await evaluate(`document.querySelector('.hero-detail').scrollTo(0, 620)`); await sleep(350)
await shot('desktop-06-hero-detail-pairs.png')

/* ================= 5. 海克斯详情 & 攻略详情（同构） ================= */
section('5. 海克斯详情 vs 攻略详情（同构）')
await evaluate(`document.querySelector('.hero-detail .back-btn').click()`); await sleep(550)
await clickText('.tab', '海克斯排行'); await sleep(500)
await clickSel('.search-trigger'); await sleep(320)
await setInput('.search-input', '秘术冲拳'); await sleep(420)
await clickSel('.search-result'); await sleep(1100)
await waitFor(`document.querySelector('.augment-detail')`)
const ad = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const titleRow = document.querySelector('.title-row')
  const tag = document.querySelector('.accent-tag'); const cta = document.querySelector('.aug-head .data-cta'); const tile = document.querySelector('.aug-tile')
  const headEl = document.querySelector('.aug-head')
  const stats = [...document.querySelectorAll('.aug-head .stat-tile span')].map((s) => s.innerText.trim())
  const tiles = [...document.querySelectorAll('.aug-head .stat-tile')].map((t) => ({ border: cs(t).borderTopWidth, bg: cs(t).backgroundColor, align: cs(t).alignItems }))
  const thead = [...document.querySelectorAll('.pair-thead span')].map((s) => cs(s).justifyContent)
  const roleSelect = document.querySelector('.heroes-card .select-trigger')
  const headStyle = {
    pad: cs(headEl).padding, radius: cs(headEl).borderRadius, bgImg: cs(headEl).backgroundImage,
    titleSize: cs(document.querySelector('.aug-head h1')).fontSize, tileSize: Math.round(tile.getBoundingClientRect().width),
    statsCols: cs(document.querySelector('.aug-head .head-stats')).gridTemplateColumns.split(' ').length,
    ctaH: cta ? Math.round(cta.getBoundingClientRect().height) : null, ctaFont: cta ? cs(cta).fontSize : null,
    ctaBg: cta ? cs(cta).backgroundColor : null, ctaColor: cta ? cs(cta).color : null,
    ctaShadow: cta ? cs(cta).boxShadow : null, ctaTag: cta ? cta.tagName : null,
  }
  return { titleRow: titleRow.innerText.replace(/\\s+/g, ' ').trim(), ctaText: cta ? cta.innerText.replace(/\\s+/g, ' ').trim() : null, tagBg: tag ? cs(tag).backgroundColor : null, tagColor: tag ? cs(tag).color : null, tileBgImg: cs(tile).backgroundImage, tileRadius: cs(tile).borderRadius, tilePad: cs(tile).padding, stats, tiles, thead, hasGuideTag: !!document.querySelector('.guide-tag'), escHint: !!document.querySelector('.back-row .kbd'), maxW: cs(document.querySelector('.detail-wrap')).maxWidth, roleChipCount: document.querySelectorAll('.role-chip').length, roleText: document.querySelector('.pair-row .role-cell')?.innerText.trim(), roleSelect: roleSelect ? roleSelect.innerText.trim() : null, roleSelectW: roleSelect ? Math.round(roleSelect.getBoundingClientRect().width) : null, headStyle }
})()`)
checkTrue('海克斯详情头部与攻略详情同构：标题行 = 名称 + 品质胶囊 + 特殊玩法标签；右上「查看玩法攻略」为白卡次级按钮（与海克斯数据同款，非粉底主 CTA）', ad.titleRow === '秘术冲拳 棱彩 特殊玩法 · 技能循环' && ad.ctaText === '查看玩法攻略' && ad.headStyle.ctaTag === 'BUTTON' && ad.headStyle.ctaH === 34 && ad.headStyle.ctaBg === 'rgb(255, 255, 255)' && ad.headStyle.ctaShadow !== 'none' && !ad.headStyle.ctaShadow.includes('0px 2px 0px') && ad.tagBg === 'rgba(238, 112, 147, 0.1)' && ad.tagColor === 'rgb(74, 62, 96)', JSON.stringify(ad))
checkTrue('海克斯详情头部：64px 深紫渐变图标（padding 4）圆角 12、卡片圆角 16、5 个 B 级数据块', ad.tileBgImg.includes('linear-gradient') && ad.tilePad === '4px' && ad.tileRadius === '12px' && ad.headStyle.radius === '16px' && ad.stats.join('/') === '海克斯排名/胜率/胜率变化/登场率/对局数' && ad.tiles.every((t) => t.border === '0px' && t.bg === 'rgb(247, 246, 251)' && t.align === 'center') && ad.headStyle.statsCols === 5, JSON.stringify({ tile: ad.tileBgImg, tileR: ad.tileRadius, cardR: ad.headStyle.radius, stats: ad.stats }))
checkTrue('适配英雄：定位为纯文字（无胶囊）；有搜索框且带定位筛选下拉（112px「全部定位」）；数值列表头居中；无 Esc 提示；容器 1180', ad.roleChipCount === 0 && !!ad.roleText && ad.roleText.includes(' · ') && ad.roleSelect === '全部定位' && ad.roleSelectW === 112 && ad.thead.slice(2, 7).every((j) => j === 'center') && !ad.escHint && ad.maxW === '1180px', JSON.stringify({ chips: ad.roleChipCount, role: ad.roleText, sel: ad.roleSelect, w: ad.roleSelectW, thead: ad.thead }))
await shot('desktop-07-augment-detail.png')

// 适配英雄定位筛选：刺客
const augRowsAll = await evaluate(`document.querySelectorAll('.pair-row').length`)
await clickSel('.heroes-card .select-trigger'); await sleep(260)
await clickText('.heroes-card .select-option', '刺客'); await sleep(380)
const augFiltered = await evaluate(`({ n: document.querySelectorAll('.pair-row').length, roles: [...document.querySelectorAll('.pair-row .role-cell')].map((e) => e.innerText.trim()), text: document.querySelector('.heroes-card .select-trigger')?.innerText.trim() })`)
checkTrue('海克斯详情·适配英雄定位筛选生效（选「刺客」后行数减少且每行定位均为纯文字刺客）', augFiltered.n > 0 && augFiltered.n < augRowsAll && augFiltered.roles.every((t) => t.split(' · ').includes('刺客')) && augFiltered.text === '刺客', JSON.stringify({ all: augRowsAll, filtered: augFiltered.n, sample: augFiltered.roles.slice(0, 3), text: augFiltered.text }))
await clickSel('.heroes-card .select-trigger'); await sleep(260)
await clickText('.heroes-card .select-option', '全部定位'); await sleep(380)

await clickSel('.aug-head .data-cta'); await sleep(1300)
await waitFor(`document.querySelector('.guide-detail')`)
const gd = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const titleRow = document.querySelector('.title-row')
  const tag = document.querySelector('.accent-tag'); const cta = document.querySelector('.guide-head .data-cta'); const tile = document.querySelector('.aug-tile')
  const headEl = document.querySelector('.guide-head')
  const stats = [...document.querySelectorAll('.guide-head .stat-tile span')].map((s) => s.innerText.trim())
  const tiles = [...document.querySelectorAll('.guide-head .stat-tile')].map((t) => ({ border: cs(t).borderTopWidth, bg: cs(t).backgroundColor, align: cs(t).alignItems }))
  const roleEl = document.querySelector('.hero-roles')
  const roleText = roleEl ? roleEl.innerText.trim() : null
  const roleChipCount = document.querySelectorAll('.role-chip').length
  const fitSel = document.querySelector('.fit-panel .select-trigger')
  const headStyle = {
    pad: cs(headEl).padding, radius: cs(headEl).borderRadius, bgImg: cs(headEl).backgroundImage,
    titleSize: cs(document.querySelector('.guide-head h1')).fontSize, tileSize: Math.round(tile.getBoundingClientRect().width),
    statsCols: cs(document.querySelector('.guide-head .head-stats')).gridTemplateColumns.split(' ').length,
    ctaH: cta ? Math.round(cta.getBoundingClientRect().height) : null, ctaFont: cta ? cs(cta).fontSize : null,
    ctaBg: cta ? cs(cta).backgroundColor : null, ctaColor: cta ? cs(cta).color : null,
    ctaShadow: cta ? cs(cta).boxShadow : null, ctaTag: cta ? cta.tagName : null,
  }
  return { titleRow: titleRow.innerText.replace(/\\s+/g, ' ').trim(), tagText: tag?.innerText.replace(/\\s+/g, ' ').trim(), ctaText: cta?.innerText.replace(/\\s+/g, ' ').trim(), ctaBg: cta ? cs(cta).backgroundColor : null, ctaShadow: cta ? cs(cta).boxShadow : null, tileBgImg: cs(tile).backgroundImage, tilePad: cs(tile).padding, tileRadius: cs(tile).borderRadius, stats, tiles, roleText, roleChipCount, fitSelect: fitSel ? fitSel.innerText.trim() : null, fitSelectW: fitSel ? Math.round(fitSel.getBoundingClientRect().width) : null, headStyle, hint: !!document.querySelector('.fit-hint'), note: !!document.querySelector('.build-note'), scope: !!document.querySelector('.scope-tag'), workCols: cs(document.querySelector('.workbench')).gridTemplateColumns, maxW: cs(document.querySelector('.detail-wrap')).maxWidth, hasNested: !!document.querySelector('.panel-card .panel-card') }
})()`)
checkTrue('两页头部卡完全同构（内距/圆角 16/渐变/标题字号/64px 图标/5 数据格/34px 白卡按钮全部一致）', JSON.stringify(gd.headStyle) === JSON.stringify(ad.headStyle), JSON.stringify({ aug: ad.headStyle, guide: gd.headStyle }))
checkTrue('攻略详情：同一标题行 + 特殊玩法标签 + 次级 CTA「海克斯数据」白卡轻阴影', gd.titleRow === '秘术冲拳 棱彩 特殊玩法 · 技能循环' && gd.tagText === '特殊玩法 · 技能循环' && gd.ctaText === '海克斯数据' && gd.ctaBg === 'rgb(255, 255, 255)' && gd.ctaShadow !== 'none' && !gd.ctaShadow.includes('0px 2px 0px'), JSON.stringify({ title: gd.titleRow, cta: gd.ctaText, bg: gd.ctaBg, shadow: gd.ctaShadow }))
checkTrue('攻略详情：5 个同名数据块同序 + B 级块 + 64px 深紫渐变图标（padding 4、圆角 12）+ 定位纯文字 + 宽度 1180', gd.stats.join('/') === '海克斯排名/胜率/胜率变化/登场率/对局数' && gd.tiles.every((t) => t.border === '0px' && t.align === 'center') && gd.tileBgImg.includes('linear-gradient') && gd.tilePad === '4px' && gd.tileRadius === '12px' && gd.roleChipCount === 0 && !!gd.roleText && gd.roleText.includes(' · ') && gd.maxW === '1180px', JSON.stringify({ stats: gd.stats, role: gd.roleText, chips: gd.roleChipCount }))
checkTrue('攻略详情·适配英雄：有搜索框且带定位筛选下拉（112px「全部定位」）', gd.fitSelect === '全部定位' && gd.fitSelectW === 112, JSON.stringify({ sel: gd.fitSelect, w: gd.fitSelectW }))
checkTrue('攻略详情：口径/范围提示全删（fit-hint / build-note / scope-tag），左栏 300px，无 A 套 A 卡片', !gd.hint && !gd.note && !gd.scope && gd.workCols.startsWith('300px') && !gd.hasNested, JSON.stringify({ hint: gd.hint, note: gd.note, scope: gd.scope, cols: gd.workCols, nested: gd.hasNested }))
const gdSkill = await evaluate(`(() => { const colors = {}; document.querySelectorAll('.sk-step').forEach((s) => { colors[s.querySelector('b').innerText] = getComputedStyle(s.querySelector('b')).backgroundColor }); const spell = document.querySelector('.build-section.is-spell'); const rows = spell ? [...spell.querySelectorAll('.bs-row')].map((r) => Math.round(r.getBoundingClientRect().height)) : []; return { colors, rows } })()`)
checkTrue('攻略详情：技能 Q/W/E/R 分色 + 召唤师技能三行等高', Object.keys(gdSkill.colors).length === 4 && new Set(Object.values(gdSkill.colors)).size === 4 && gdSkill.rows.length === 3 && new Set(gdSkill.rows).size === 1, JSON.stringify(gdSkill))
await shot('desktop-08-guide-detail.png')
const fitRowsAll = await evaluate(`document.querySelectorAll('.fit-row').length`)
await clickSel('.fit-panel .select-trigger'); await sleep(260)
await clickText('.fit-panel .select-option', '刺客'); await sleep(380)
const fitFiltered = await evaluate(`({ n: document.querySelectorAll('.fit-row').length, text: document.querySelector('.fit-panel .select-trigger')?.innerText.trim(), empty: !!document.querySelector('.fit-empty') })`)
checkTrue('攻略详情·适配英雄定位筛选生效（选「刺客」后列表减少且不为空）', fitFiltered.n > 0 && fitFiltered.n < fitRowsAll && fitFiltered.text === '刺客' && !fitFiltered.empty, JSON.stringify({ all: fitRowsAll, filtered: fitFiltered.n, text: fitFiltered.text }))
await clickSel('.fit-panel .select-trigger'); await sleep(260)
await clickText('.fit-panel .select-option', '全部定位'); await sleep(380)
const gdRails = await evaluate(`[...document.querySelectorAll('.build-grid .build-section')].filter((b) => !b.classList.contains('is-spell')).map((b) => { const rows = b.querySelectorAll('.bs-row'); if (!rows.length) return null; return { title: b.querySelector('h3').innerText, rail: Math.round(parseFloat(getComputedStyle(rows[0]).gridTemplateColumns.split(' ')[0])), uniqueStarts: new Set([...b.querySelectorAll('.bs-copy')].map((c) => Math.round(c.getBoundingClientRect().left))).size } }).filter(Boolean)`)
checkTrue('攻略详情出装四卡同规则：核心/单件/鞋子 96px、出门 128px，各行文字同一 x 起始', gdRails.length >= 4 && gdRails.every((b) => b.uniqueStarts === 1 && b.rail === expectRails[b.title]), JSON.stringify(gdRails))
await goNav('guides'); await sleep(500)
await waitFor(`document.querySelector('.guides-view') && document.querySelector('.guide-card .card-tile')`)
const gl = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const pills = [...document.querySelectorAll('.guide-card .quality-pill')].slice(0, 6).map((p) => Math.round(p.getBoundingClientRect().width))
  const tile = document.querySelector('.guide-card .card-tile')
  if (!tile) return { missing: true }
  return { scopeNote: !!document.querySelector('.scope-note'), pills, tileBgImg: cs(tile).backgroundImage, heading: document.querySelector('.view-head h1')?.innerText.trim(), headGap: Math.round(document.querySelector('.group-head').getBoundingClientRect().top - document.querySelector('.view-head').getBoundingClientRect().bottom) }
})()`)
checkTrue('攻略列表：数据口径条已删、品质胶囊宽度统一 60、图标深紫渐变底衬、标题到内容 16px', gl.scopeNote === false && gl.pills.every((w) => w === 60) && gl.tileBgImg.includes('linear-gradient') && gl.heading === '特殊玩法攻略' && gl.headGap === 16, JSON.stringify(gl))
await shot('desktop-09-guides.png')

/* ================= 6. 删除清单与占位页 ================= */
section('6. 删除清单 & 其余页面')
await goNav('profile'); await sleep(400)
const pf = await evaluate(`({ note: !!document.querySelector('.api-note'), chip: [...document.querySelectorAll('.view-head-extra .chip')].map((c) => c.innerText.trim()) })`)
checkTrue('资料页：底部「接口预留」开发说明条已删、保留占位框架 chip', pf.note === false && pf.chip.some((t) => t.includes('占位框架')), JSON.stringify(pf))
await goNav('live'); await sleep(400)
checkTrue('对局中页：底部「说明」开发说明条已删、保留静态框架 chip', await evaluate(`!document.querySelector('.live-note') && [...document.querySelectorAll('.view-head-extra .chip')].some((c) => c.innerText.includes('静态框架'))`), true)
await goNav('home'); await sleep(450)
const home = await evaluate(`({ chips: [...document.querySelectorAll('.view-head-extra .chip')].map((c) => c.innerText.trim()), boardAugBgImg: getComputedStyle(document.querySelector('.board-aug')).backgroundImage, gap: Math.round(document.querySelector('.home-body').getBoundingClientRect().top - document.querySelector('.view-head').getBoundingClientRect().bottom) })`)
checkTrue('首页：「数据源 101」chip 已删、标题到内容 16px、海克斯图标深紫渐变底衬', home.chips.length === 0 && home.gap === 16 && home.boardAugBgImg.includes('linear-gradient'), JSON.stringify(home))
await shot('desktop-10-home.png')

/* ================= 7. 设置页未受影响 ================= */
section('7. 设置页（本轮不动）')
await goNav('settings'); await sleep(650)
const st = await evaluate(`(() => {
  const seg = [...document.querySelectorAll('.pill-seg')]
  const raised = seg.filter((s) => s.classList.contains('is-raised')).length
  const plain = seg.find((s) => !s.classList.contains('is-raised'))
  return { segCount: seg.length, raised, plainThumb: !!plain?.querySelector('.pill-seg-thumb'), hasAppearance: document.querySelector('.settings-view, .settings-page, main')?.innerText.includes('外观') }
})()`)
checkTrue('设置页仍用旧版平面分段（无 .is-raised、仍有滑块底板），页面正常渲染', st.segCount >= 1 && st.raised === 0 && st.plainThumb && st.hasAppearance, JSON.stringify(st))

/* ================= 8. 深色主题（按同一标准） ================= */
section('8. 深色主题（同标准适配）')
await clickSel('.theme-btn')
const themeAnim = await evaluate(`({ icons: document.querySelectorAll('.theme-btn .theme-ico .app-icon').length, spinning: document.querySelector('.theme-btn').classList.contains('is-spinning'), anim: getComputedStyle(document.querySelector('.theme-btn .theme-ico')).animationName })`)
await sleep(500)
check('切换到深色主题（data-theme=dark）', await evaluate(`document.documentElement.dataset.theme`), 'dark')
checkTrue('主题切换按钮：日/月双图标旋转交错 + 点击 spin 动画与光环', themeAnim.icons === 2 && themeAnim.spinning && themeAnim.anim.startsWith('theme-ico-spin'), JSON.stringify(themeAnim))
const dtk = await evaluate(`(() => {
  const r = getComputedStyle(document.documentElement)
  const g = (k) => r.getPropertyValue(k).trim().toLowerCase()
  return { highlight: g('--highlight'), tooltip: g('--tooltip-bg'), primary: g('--primary'), pos: g('--win-text'), neg: g('--loss-text'), controlBg: g('--control-bg'), controlBorder: g('--control-border'), inset: g('--inset-bg'), chip: g('--chip-bg'), segRaised: g('--seg-track-raised'), kbd: g('--kbd-bg'), augTile: g('--aug-tile-bg'), ptext: g('--primary-text') }
})()`)
checkTrue('深色令牌：高亮降亮粉 #d65a82（无渐变、白字对比 3.72）、tooltip 同色、文字强调回归浅墨、胜率高绿 #5fd08a / 低红 #fb7185', dtk.highlight === '#d65a82' && dtk.tooltip === '#d65a82' && dtk.primary === '#d65a82' && dtk.pos === '#5fd08a' && dtk.neg === '#fb7185' && dtk.ptext === '#f4f1f8', JSON.stringify(dtk))
checkTrue('深色表面令牌：控件 #262133 / 描边 #3d3450 / 内嵌块 #262134 / 标签 #2a2538 / 立体凹槽 #1a1624 / 键帽 #2a2437', dtk.controlBg === '#262133' && dtk.controlBorder === '#3d3450' && dtk.inset === '#262134' && dtk.chip === '#2a2538' && dtk.segRaised === '#1a1624' && dtk.kbd === '#2a2437', JSON.stringify(dtk))

await goNav('ranking'); await sleep(600); await clickText('.tab', '英雄排行'); await sleep(550); await waitFor(`document.querySelector('.rank-row .tier-badge')`)
const drank = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const idleTab = document.querySelector('.tab:not(.is-active)'); const activeTab = document.querySelector('.tab.is-active'); const sel = document.querySelector('.select-trigger')
  const kbd = document.querySelector('.kbd'); const card = document.querySelector('.table-card'); const trig = document.querySelector('.search-trigger')
  const row = document.querySelector('.rank-row')
  const tier = document.querySelector('.rank-row .tier-badge.t-t0')
  return { tabsBg: cs(document.querySelector('.tabs')).backgroundColor, idleTabBg: cs(idleTab).backgroundColor, idleTabBorder: cs(idleTab).borderTopColor, activeBg: cs(activeTab).backgroundColor, selBg: cs(sel).backgroundColor, kbdBg: cs(kbd).backgroundColor, cardBg: cs(card).backgroundColor, trigBg: cs(trig).backgroundColor, trigBorder: cs(trig).borderTopColor, tierText: tier ? tier.innerText.trim() : null, tierBg: tier ? cs(tier).backgroundColor : null, rowHoverNotWhite: true }
})()`)
checkTrue('深色排行：页签组无背景、未选中页签 #262133 描边 #3d3450、选中粉底、筛选/搜索触发器/键帽均为深色候选（无白卡）', drank.tabsBg === 'rgba(0, 0, 0, 0)' && drank.idleTabBg === 'rgb(38, 33, 51)' && drank.idleTabBorder === 'rgb(61, 52, 80)' && drank.activeBg === 'rgb(214, 90, 130)' && drank.selBg === 'rgb(38, 33, 51)' && drank.kbdBg === 'rgb(42, 36, 55)' && drank.cardBg === 'rgb(30, 26, 40)' && drank.trigBg === 'rgb(30, 26, 40)' && drank.trigBorder === 'rgb(61, 52, 80)' && drank.tierText === 'T0' && drank.tierBg === 'rgb(232, 64, 80)', JSON.stringify(drank))
const dwr = await evaluate(`(() => { const g = (c) => { const el = document.querySelector('.rank-row .wr.' + c + ', .rank-row .wr[class*="' + c + '"]'); return el ? getComputedStyle(el).color : null }; const highs = [...document.querySelectorAll('.rank-row .wr.is-high')].map(e => getComputedStyle(e).color); return { high: highs[0] || null } })()`)
checkTrue('深色胜率着色为浅绿（#5fd08a）', dwr.high === 'rgb(95, 208, 138)', JSON.stringify(dwr))
await shot('dark-01-ranking-heroes.png')

await clickText('.tab', '海克斯排行'); await sleep(600)
const daug = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const pill = document.querySelector('.quality-pill'); const tile = document.querySelector('.aug-icon'); const light = document.querySelector('.aug-icon img.is-light-ink')
  return { pillW: Math.round(pill.getBoundingClientRect().width), pillColor: cs(pill).color, pillBg: cs(pill).backgroundColor, tileGradient: cs(tile).backgroundImage.includes('linear-gradient'), tileBg: cs(tile).backgroundColor, lightFilter: light ? cs(light).filter : null }
})()`)
checkTrue('深色海克斯：品质胶囊仍 60px 纯色白字；图标底衬保留深紫渐变；白墨图标不再加剪影滤镜', daug.pillW === 60 && daug.pillColor === 'rgb(255, 255, 255)' && daug.tileGradient && daug.lightFilter === 'none', JSON.stringify(daug))
await shot('dark-02-ranking-augments.png')

// 深色搜索
await clickSel('.search-trigger'); await sleep(350)
await setInput('.search-input', '秘术冲拳'); await sleep(420)
const dsearch = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const p = document.querySelector('.search-panel'); const r = document.querySelector('.search-result.is-active'); const f = document.querySelector('.search-field'); const sub = document.querySelector('.search-sub, .res-sub'); return { panelBg: cs(p).backgroundColor, panelRadius: cs(p).borderRadius, activeBg: cs(r).backgroundColor, fieldBorder: cs(f).borderTopColor, subColor: sub ? cs(sub).color : null } })()`)
checkTrue('深色搜索浮窗：面板 #1e1a28、圆角 16、当前项降亮粉浅底 rgba(214,90,130,.18)、输入框聚焦降亮粉边', dsearch.panelBg === 'rgb(30, 26, 40)' && dsearch.panelRadius === '16px' && dsearch.activeBg === 'rgba(214, 90, 130, 0.18)' && dsearch.fieldBorder === 'rgb(214, 90, 130)', JSON.stringify(dsearch))
await shot('dark-03-search.png')
await clickSel('.search-close'); await sleep(300)

// 深色英雄详情（搜索进入亚索）
await clickText('.tab', '英雄排行'); await sleep(500)
await clickSel('.search-trigger'); await sleep(300)
await setInput('.search-input', '亚索'); await sleep(400)
await clickSel('.search-result'); await sleep(1200); await waitFor(`document.querySelector('.hero-detail')`)
const dhero = await evaluate(`(() => {
  const cs = (el) => getComputedStyle(el)
  const tile = document.querySelector('.hero-head .stat-tile'); const guide = document.querySelector('.guide-chip'); const card = document.querySelector('.hero-head'); const build = document.querySelector('.build-section')
  const whites = [...document.querySelectorAll('.hero-detail .panel-card, .hero-detail .stat-tile, .hero-detail .guide-chip, .hero-detail .build-section')].map((el) => cs(el).backgroundColor).filter((c) => c === 'rgb(255, 255, 255)').length
  const roleColor = cs(document.querySelector('.hero-tags')).color
  return { cardBg: cs(card).backgroundColor, statBg: cs(tile).backgroundColor, roleColor, guideBg: cs(guide).backgroundColor, buildBg: cs(build).backgroundColor, whites, roleChip: !!document.querySelector('.role-chip') }
})()`)
checkTrue('深色英雄详情：A 级卡 #1e1a28、B 级块 #262134、定位纯文字、特殊玩法 chips 深底；无白底元素', dhero.cardBg === 'rgb(30, 26, 40)' && dhero.statBg === 'rgb(38, 33, 52)' && dhero.roleColor === 'rgb(154, 146, 178)' && !dhero.roleChip && dhero.guideBg === 'rgb(30, 26, 40)' && dhero.buildBg === 'rgb(30, 26, 40)' && dhero.whites === 0, JSON.stringify(dhero))
await shot('dark-04-hero-detail.png')

// 深色攻略详情 + 海克斯详情
await goNav('guides'); await sleep(650); await waitFor(`document.querySelector('.guide-card')`)
await clickSel('.guide-card'); await sleep(1200); await waitFor(`document.querySelector('.guide-detail')`)
const dguide = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const card = document.querySelector('.guide-head'); const tag = document.querySelector('.accent-tag'); const roles = document.querySelector('.hero-roles'); const cta = document.querySelector('.guide-head .data-cta'); return { cardBg: cs(card).backgroundColor, tagBg: cs(tag).backgroundColor, tagColor: cs(tag).color, roleColor: cs(roles).color, roleChip: !!document.querySelector('.role-chip'), ctaBg: cs(cta).backgroundColor, ctaBorder: cs(cta).borderTopColor, cardRadius: cs(card).borderRadius } })()`)
checkTrue('深色攻略详情：头部 A 卡深底圆角 16、特殊玩法标签半透明粉底浅墨字、定位纯文字、次级 CTA 深色卡片按钮', dguide.cardBg === 'rgb(30, 26, 40)' && dguide.cardRadius === '16px' && dguide.tagBg === 'rgba(214, 90, 130, 0.18)' && dguide.tagColor === 'rgb(244, 241, 248)' && dguide.roleColor === 'rgb(154, 146, 178)' && !dguide.roleChip && dguide.ctaBg === 'rgb(38, 33, 51)' && dguide.ctaBorder === 'rgb(61, 52, 80)', JSON.stringify(dguide))
await shot('dark-05-guide-detail.png')
await clickSel('.data-cta'); await sleep(1200); await waitFor(`document.querySelector('.augment-detail')`)
const daugDetail = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const card = document.querySelector('.aug-head'); const cta = document.querySelector('.aug-head .data-cta'); const stat = document.querySelector('.aug-head .stat-tile'); const roleEl = document.querySelector('.pair-row .role-cell'); return { cardBg: cs(card).backgroundColor, cardRadius: cs(card).borderRadius, ctaBg: cs(cta).backgroundColor, ctaColor: cs(cta).color, ctaBorder: cs(cta).borderTopColor, statBg: cs(stat).backgroundColor, roleColor: cs(roleEl).color, roleChip: !!document.querySelector('.role-chip') } })()`)
checkTrue('深色海克斯详情：头卡深底圆角 16、右上「查看玩法攻略」为深色卡片次级按钮、数据块深色、定位纯文字', daugDetail.cardBg === 'rgb(30, 26, 40)' && daugDetail.cardRadius === '16px' && daugDetail.ctaBg === 'rgb(38, 33, 51)' && daugDetail.ctaColor === 'rgb(244, 241, 248)' && daugDetail.ctaBorder === 'rgb(61, 52, 80)' && daugDetail.statBg === 'rgb(38, 33, 52)' && daugDetail.roleColor === 'rgb(154, 146, 178)' && !daugDetail.roleChip, JSON.stringify(daugDetail))
await shot('dark-06-augment-detail.png')

// 深色攻略列表 & 首页
await goNav('guides'); await sleep(700); await waitFor(`document.querySelector('.guide-card')`); await shot('dark-07-guides.png')
await goNav('home'); await sleep(600); await shot('dark-08-home.png')
const dhome = await evaluate(`(() => { const cs = (el) => getComputedStyle(el); const card = document.querySelector('.quick-card'); const board = document.querySelector('.board'); return { cardBg: cs(card).backgroundColor, boardBg: cs(board).backgroundColor, augBgImg: cs(document.querySelector('.board-aug')).backgroundImage } })()`)
checkTrue('深色首页：快捷卡/面板深底，海克斯图标底衬为深紫渐变', dhome.cardBg === 'rgb(30, 26, 40)' && dhome.boardBg === 'rgb(30, 26, 40)' && dhome.augBgImg.includes('linear-gradient'), JSON.stringify(dhome))

// 切回浅色并确认恢复
await clickSel('.theme-btn'); await sleep(450)
check('切回浅色主题', await evaluate(`document.documentElement.dataset.theme`), 'light')
const back = await evaluate(`(() => { const r = getComputedStyle(document.documentElement); return { highlight: r.getPropertyValue('--highlight').trim(), tooltip: r.getPropertyValue('--tooltip-bg').trim(), controlBg: r.getPropertyValue('--control-bg').trim() } })()`)
checkTrue('切回浅色后令牌恢复（#ee7093 / #ee7093 / #ffffff）', back.highlight === '#ee7093' && back.tooltip === '#ee7093' && ['#ffffff', '#fff'].includes(back.controlBg), JSON.stringify(back))

await evaluate(`localStorage.clear()`)
await send('Emulation.clearDeviceMetricsOverride').catch(() => {})

const passed = results.filter((r) => r.ok).length
const failed = results.filter((r) => !r.ok)
console.log(`\n===== 结果：${passed}/${results.length} 通过，${failed.length} 失败；控制台异常 ${consoleIssues.length} 条 =====`)
if (consoleIssues.length) console.log(consoleIssues.slice(0, 10).join('\n'))
if (failed.length) {
  console.log('失败项：')
  failed.forEach((f) => console.log(' - ' + f.name + ' :: ' + JSON.stringify(f.actual) + (f.expected !== undefined ? ' != ' + JSON.stringify(f.expected) : '')))
}
ws.close()
process.exit(failed.length || consoleIssues.length ? 1 : 0)
