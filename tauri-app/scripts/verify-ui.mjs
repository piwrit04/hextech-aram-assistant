// 验收自检（第二阶段）：通过 CDP 在真实 WebView2 里走一遍排行页、详情页、攻略、设置与动效交互。
// 需要应用带 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9222 --remote-allow-origins=*" 启动（仅验证用，不影响正式包）。
// 用法：node scripts/verify-ui.mjs   （可选环境变量 CDP_PORT=9222）
// 说明：脚本会先把主题/强调色/动效重置为默认（浅色 + 樱粉 + 完整动效）再开始，结束时也恢复默认。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// 期望值取自当前正在使用的数据集：优先运行时更新的 active 数据，未更新过则取安装包内置数据。
const ACTIVE_DIR = path.join(os.homedir(), 'AppData', 'Roaming', 'com.hextech.archive', 'data', 'active')
const DS = JSON.parse(fs.readFileSync(fs.existsSync(path.join(ACTIVE_DIR, 'rankings.json')) ? path.join(ACTIVE_DIR, 'rankings.json') : path.resolve(process.cwd(), 'src/data/rankings.json'), 'utf8'))
const GUIDE_INDEX = JSON.parse(fs.readFileSync(fs.existsSync(path.join(ACTIVE_DIR, 'guides.json')) ? path.join(ACTIVE_DIR, 'guides.json') : path.resolve(process.cwd(), 'src/data/guides.json'), 'utf8'))
const PKG_VERSION = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')).version
const fmt2 = (v) => (Math.round(Number(v) * 100) / 100).toFixed(2)
const fmtDelta = (v) => `${Number(v) >= 0 ? '+' : ''}${fmt2(v)}%`
const HERO_N = DS.meta.heroCount
const AUG_N = DS.meta.augmentCount
const heroSorted = [...DS.heroes].sort((a, b) => b.wr - a.wr || a.rank - b.rank)
const augSorted = [...DS.augments].sort((a, b) => b.delta - a.delta || a.rank - b.rank)
const topHeroRow = heroSorted[0]
const topHeroAugName = (DS.augments.find((a) => a.id === DS.recommended[topHeroRow.id]) || {}).name || ''
const wrBuckets = heroSorted.reduce((acc, h) => { const k = h.wr >= 52 ? 'high' : h.wr < 48 ? 'low' : 'mid'; acc[k]++; return acc }, { high: 0, mid: 0, low: 0 })
const fighters = heroSorted.filter((h) => h.roles.includes('战士'))
const fighterTopPick = [...fighters].sort((a, b) => b.pick - a.pick || a.rank - b.rank)[0]
const fighterLowWr = [...fighters].sort((a, b) => a.wr - b.wr || a.rank - b.rank)[0]
const LEVEL_LABEL = { prismatic: '棱彩', gold: '黄金', silver: '白银', special: '特殊' }
const topAugRow = augSorted[0]
const goldN = DS.augments.filter((a) => a.level === 'gold').length
const topWrAug = [...DS.augments].sort((a, b) => b.wr - a.wr || a.rank - b.rank)[0]
const topPickAug = [...DS.augments].sort((a, b) => b.pick - a.pick || a.rank - b.rank)[0]
const topGamesHero = [...DS.heroes].sort((a, b) => b.games - a.games || a.rank - b.rank)[0]
const topGamesAug = [...DS.augments].sort((a, b) => b.games - a.games || a.rank - b.rank)[0]
const fmtInt = (v) => Math.round(Number(v)).toLocaleString('en-US')
const secondHero = heroSorted[2]
const pyke = DS.heroes.find((h) => h.name === '派克')
const yasuo = DS.heroes.find((h) => h.name === '亚索')
const yasuoGuideCount = (GUIDE_INDEX.heroGuides[yasuo.id] || []).length
const wrClass = (v) => (v >= 52 ? 'wr tnum is-high' : v < 48 ? 'wr tnum is-low' : 'wr tnum')
console.log(`数据集：${DS.meta.patch} · ${DS.meta.date} · ${HERO_N} 英雄 / ${AUG_N} 海克斯（${fs.existsSync(path.join(ACTIVE_DIR, 'rankings.json')) ? '运行时更新数据' : '安装包内置数据'}）`)

const port = process.env.CDP_PORT || '9222'
const shotDir = path.resolve(process.cwd(), '.cache/verify')
fs.mkdirSync(shotDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
const target = targets.find((t) => t.type === 'page')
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
async function shot(name) {
  const s = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join(shotDir, name), Buffer.from(s.data, 'base64'))
}
async function waitFor(expr, timeout = 7000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      if (await evaluate(`Boolean(${expr})`)) return true
    } catch {
      /* 切换瞬间重试 */
    }
    await sleep(60)
  }
  return false
}

await send('Runtime.enable')
await send('Page.enable')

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

// 页面内小工具：按文本找按钮并点击（返回是否点到）
const clickText = (scope, selector, text) =>
  evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(scope)}) || document
    const label = ${JSON.stringify(text)}
    const all = [...root.querySelectorAll(${JSON.stringify(selector)})]
    const el = all.find((b) => b.innerText.trim() === label) || all.find((b) => b.innerText.trim().includes(label))
    if (!el) return false
    el.click()
    return true
  })()`)
const setInput = (selector, value) =>
  evaluate(`(() => {
    const input = document.querySelector(${JSON.stringify(selector)})
    if (!input) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, ${JSON.stringify(value)})
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
const pressEsc = () =>
  evaluate(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true)`)
const navTo = async (label) => {
  await evaluate(`(() => { const nav = [...document.querySelectorAll('.nav-item')].find((n) => n.innerText.includes(${JSON.stringify(label)}) || n.getAttribute('aria-label') === ${JSON.stringify(label)}); nav && nav.click(); return true })()`)
}

// 0) 重置到默认状态
await evaluate(`(() => {
  localStorage.setItem('hexarchive.theme', 'light')
  localStorage.setItem('hexarchive.accent', 'pink')
  localStorage.removeItem('hexarchive.motion')
  localStorage.removeItem('hexarchive.search-window')
  return true
})()`)
await send('Page.reload', { ignoreCache: true })
await waitFor(`!!document.querySelector('.home-view h1') && document.querySelector('.nav-pill')`, 12000)
await sleep(900)

/* ============ 0. 首页 + 侧栏分组（首页单独置顶 / 对局·数据两组 / 设置底部图标 / 工具集移出入口） ============ */
section('0. 首页与侧栏分组')
const homeInfo = await evaluate(`(() => {
  const v = document.querySelector('.home-view')
  const navs = [...document.querySelectorAll('.nav-item')]
  const sb = document.querySelector('.sidebar').getBoundingClientRect()
  const boards = [...v.querySelectorAll('.board')]
  return {
    h1: v.querySelector('h1')?.innerText.trim(),
    active: document.querySelector('.nav-item.is-active')?.innerText.trim(),
    sideW: Math.round(sb.width),
    groups: [...document.querySelectorAll('.nav-group-label')].map((e) => e.innerText.trim()),
    items: navs.map((n) => n.innerText.trim()),
    rowH: Math.round(navs[0].getBoundingClientRect().height),
    settingsNav: !!document.querySelector('.nav-item[data-nav="settings"]'),
    footBtn: !!document.querySelector('.side-foot-btn'),
    hasTools: !!document.querySelector('[data-nav="tools"]'),
    quick: v.querySelectorAll('.quick-card').length,
    heroName: boards[0]?.querySelector('.board-row .board-name')?.innerText.trim(),
    heroVal: boards[0]?.querySelector('.board-row .board-val')?.innerText.replace(/\\s+/g, '').trim(),
    augName: boards[1]?.querySelector('.board-row .board-name')?.innerText.trim(),
  }
})()`)
check('默认进入首页（概览）：标题「首页」+ 侧栏「首页」选中', [homeInfo.h1, homeInfo.active], ['首页', '首页'])
checkTrue('侧栏 232 宽、行高 36、分组「对局 / 数据」；共 7 项：首页 / 资料 / 对局中 / 强度排行 / 攻略 / 查分 / 设置', homeInfo.sideW === 232 && homeInfo.rowH === 36 && homeInfo.groups.join(',') === '对局,数据' && homeInfo.items.join(',') === '首页,资料,对局中,强度排行,攻略,查分,设置', JSON.stringify({ sideW: homeInfo.sideW, rowH: homeInfo.rowH, groups: homeInfo.groups, items: homeInfo.items }))
checkTrue('设置改回侧边栏普通导航项（data-nav=settings、图标 + 文字），底部不再有独立齿轮按钮；工具集入口已移除', homeInfo.settingsNav && !homeInfo.footBtn && !homeInfo.hasTools, JSON.stringify({ settingsNav: homeInfo.settingsNav, footBtn: homeInfo.footBtn, hasTools: homeInfo.hasTools }))
checkTrue(`首页概览：2 张快捷入口卡 + 英雄 / 海克斯胜率 Top 3（首位 ${topHeroRow.name} ${fmt2(topHeroRow.wr)}% / ${topWrAug.name}）`, homeInfo.quick === 2 && homeInfo.heroName === topHeroRow.name && homeInfo.heroVal === fmt2(topHeroRow.wr) + '%' && homeInfo.augName === topWrAug.name, JSON.stringify({ quick: homeInfo.quick, heroName: homeInfo.heroName, heroVal: homeInfo.heroVal, augName: homeInfo.augName }))
// 快捷卡可跳转：强度排行 → 排行页
await clickText('.home-view', '.quick-card', '强度排行')
await waitFor(`document.querySelectorAll('.ranking-view .rank-row').length === ${HERO_N} && document.querySelector('.tab-pill')`, 12000)
await sleep(700)
checkTrue('首页快捷卡「强度排行」跳转排行页，侧栏高亮跟随', await evaluate(`document.querySelector('.nav-item.is-active')?.innerText.trim() === '强度排行' && !!document.querySelector('.ranking-view')`), true)
// 排行页 → 首页可回（后面小节会再次回到排行）
await navTo('首页')
await waitFor(`!!document.querySelector('.home-view')`, 5000)
await sleep(500)
checkTrue('点击侧栏「首页」回到概览页', await evaluate(`!!document.querySelector('.home-view') && document.querySelector('.nav-item.is-active')?.innerText.trim() === '首页'`), true)
await navTo('强度排行')
await waitFor(`document.querySelectorAll('.ranking-view .rank-row').length === ${HERO_N} && document.querySelector('.tab-pill')`, 12000)
await sleep(700)

/* ============ 1. 排行页（小修项核对） ============ */
section('1. 排行页基础 + 五项小修')
check(`英雄排行行数 = ${HERO_N}`, await evaluate(`document.querySelectorAll('.ranking-view .rank-row').length`), HERO_N)
const heroFirst = await evaluate(`(() => { const r = document.querySelector('.rank-row'); return [r.querySelector('.name').innerText, r.querySelector('.wr').innerText, r.querySelector('.num').innerText, r.querySelector('.best-name')?.innerText] })()`)
check(`默认按胜率降序，首行 ${topHeroRow.name} ${fmt2(topHeroRow.wr)}% / ${fmt2(topHeroRow.pick)}% / ${topHeroAugName}`, heroFirst, [topHeroRow.name, `${fmt2(topHeroRow.wr)}%`, `${fmt2(topHeroRow.pick)}%`, topHeroAugName])
check('默认动效为「完整动效」（不写 motion 偏好，系统减少动态效果下也照常播放）', await evaluate(`[document.documentElement.dataset.motion, localStorage.getItem('hexarchive.motion')]`), ['full', null])
const defaultDurs = await evaluate(`getComputedStyle(document.querySelector('.ranking-view .rank-row')).transitionDuration.split(',').map((s) => parseFloat(s))`)
checkTrue('默认动效下排行行过渡时长 > 0（0.15~0.35s）', defaultDurs.some((d) => d >= 0.05 && d <= 0.4), JSON.stringify(defaultDurs))

const visRows = await evaluate(`(() => { const card = document.querySelector('.ranking-view .table-scroll').getBoundingClientRect(); return [...document.querySelectorAll('.ranking-view .rank-row')].filter((r) => { const b = r.getBoundingClientRect(); return b.top >= card.top - 0.5 && b.bottom <= card.bottom + 0.5 }).length })()`)
checkTrue('一屏完整可见行数 ≥ 10（内容首屏紧接顶栏下方）', visRows >= 10, `当前窗口 ${await evaluate(`window.innerWidth + 'x' + window.innerHeight`)} 可见 ${visRows} 行`)

// 表头与数据行严格同一网格 + 列结构 / 对齐规则 / 行高 52 + 表头 40 / 横分隔线 / 前三金色
const tableSpec = await evaluate(`(() => {
  const head = document.querySelector('.ranking-view .table-head')
  const row = document.querySelector('.ranking-view .rank-row')
  const hc = getComputedStyle(head)
  const rc = getComputedStyle(row)
  const center = (el) => { const b = el.getBoundingClientRect(); return (b.left + b.right) / 2 }
  const rangeCenter = (el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return (b.left + b.right) / 2 }
  const textRange = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect() }
  const heads = [...head.children]
  const cells = [...row.children]
  const headLabelCenter = (i) => rangeCenter(heads[i].querySelector('.th-label') || heads[i])
  const headBoxes = heads.map((c) => c.getBoundingClientRect())
  const cellBoxes = cells.map((c) => c.getBoundingClientRect())
  const rows = [...document.querySelectorAll('.ranking-view .rank-row')]
  const rankNums = rows.slice(0, 4).map((r) => { const e = r.querySelector('.rank-num'); const cs = getComputedStyle(e); return { color: cs.color, weight: Number(cs.fontWeight), bg: cs.backgroundColor } })
  const bg0 = getComputedStyle(rows[0]).backgroundColor
  const bg1 = getComputedStyle(rows[1]).backgroundColor
  const avatar = row.querySelector('.cell-main .avatar').getBoundingClientRect()
  const nameRow = row.querySelector('.name-row')
  const icon = row.querySelector('.best-aug .aug-icon').getBoundingClientRect()
  const bestName = row.querySelector('.best-name')
  const bn = getComputedStyle(bestName)
  const gold = (() => { const d = document.createElement('span'); d.style.cssText = 'position:absolute;visibility:hidden;color:var(--rank-gold)'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c })()
  const gamesEls = rows.map((r) => r.querySelector('.games-num'))
  return {
    cols: hc.gridTemplateColumns.split(' ').map(parseFloat),
    sameGrid: hc.gridTemplateColumns === rc.gridTemplateColumns,
    gap: [hc.columnGap, rc.columnGap],
    headH: Math.round(head.getBoundingClientRect().height),
    rowH: Math.round(row.getBoundingClientRect().height),
    headTexts: heads.map((c) => c.innerText.trim()),
    headCount: heads.length,
    cellCount: cells.length,
    edgeDiff: Math.max(...headBoxes.map((b, i) => Math.max(Math.abs(b.left - cellBoxes[i].left), Math.abs(b.right - cellBoxes[i].right)))),
    rankCenterDiff: Math.abs(headLabelCenter(0) - center(row.querySelector('.rank-num'))),
    heroLeftDiff: Math.max(Math.abs(textRange(heads[1]).left - avatar.left), Math.abs(headBoxes[1].left - cellBoxes[1].left)),
    tierCenterDiff: Math.abs(headLabelCenter(2) - center(row.querySelector('.tier-badge'))),
    wrCenterDiff: Math.abs(headLabelCenter(3) - center(row.querySelector('.wr'))),
    pickCenterDiff: Math.abs(headLabelCenter(4) - center(row.querySelector('.num'))),
    gamesCenterDiff: Math.abs(headLabelCenter(5) - center(row.querySelector('.games-num'))),
    bestLeftDiff: Math.max(Math.abs(textRange(heads[6]).left - icon.left), Math.abs(headBoxes[6].left - cellBoxes[6].left)),
    bestIcon: [Math.round(icon.width), Math.round(icon.height)],
    bestName: { ws: bn.whiteSpace, to: bn.textOverflow, ov: bn.overflow, h: Math.round(bestName.getBoundingClientRect().height), lh: parseFloat(bn.lineHeight) },
    bgs: [bg0, bg1],
    border: [parseFloat(rc.borderBottomWidth), parseFloat(hc.borderBottomWidth)],
    sideBorders: [rc.borderLeftWidth, rc.borderRightWidth, hc.borderLeftWidth, hc.borderRightWidth].map(parseFloat),
    gold,
    gold3: rankNums.slice(0, 3).every((x) => x.color === gold && x.weight >= 700 && x.bg === 'rgba(0, 0, 0, 0)'),
    restGrey: rankNums[3].color !== gold && rankNums[3].color === getComputedStyle(rows[3].querySelector('.rank-num')).color && rankNums[3].weight < 700,
    nameRowText: nameRow.innerText.replace(/\\s+/g, ' ').trim(),
    rolesText: row.querySelector('.roles-text')?.innerText.trim(),
    roleChip: !!row.querySelector('.role-chip'),
    roleCell: !!row.querySelector('.cell-roles'),
    games: gamesEls.slice(0, 3).map((e) => e.innerText.trim()),
    gamesOk: gamesEls.every((e) => /^\\d{1,3}(,\\d{3})+$/.test(e.innerText.trim())),
  }
})()`)
const hcw = tableSpec.cols
checkTrue('英雄排行 8 列：排名 / 英雄 / 强度 / 胜率 / 登场率 / 场次 / 推荐海克斯 / 箭头（无独立定位列）', tableSpec.headCount === 8 && tableSpec.cellCount === 8 && JSON.stringify(tableSpec.headTexts) === JSON.stringify(['排名', '英雄', '强度', '胜率', '登场率', '场次', '推荐海克斯', '']) && !tableSpec.roleChip && !tableSpec.roleCell, JSON.stringify({ heads: tableSpec.headTexts, cells: tableSpec.cellCount, roleChip: tableSpec.roleChip }))
checkTrue('表头与数据行共用同一网格（列宽模板一致，列间距 12）', tableSpec.sameGrid && tableSpec.gap.every((g) => g === '12px'), JSON.stringify(tableSpec.gap))
checkTrue('英雄排行列宽：排名 48 / 英雄弹性（约 275）/ 强度 64 / 胜率 84 / 登场率 84 / 场次 96 / 推荐海克斯剩余 / 箭头 24', hcw[0] === 48 && hcw[1] > 240 && hcw[2] === 64 && hcw[3] === 84 && hcw[4] === 84 && hcw[5] === 96 && hcw[6] > 200 && hcw[7] === 24, JSON.stringify(hcw.map((n) => Math.round(n))))
checkTrue('表头与数据行逐列左右边缘对齐（≤0.5px）', tableSpec.edgeDiff <= 0.5, String(tableSpec.edgeDiff))
checkTrue('对齐规则：排名 / 强度 / 胜率 / 登场率 / 场次居中（表头与数值中心 ≤0.5px），英雄 / 推荐海克斯左对齐', tableSpec.rankCenterDiff <= 0.5 && tableSpec.tierCenterDiff <= 0.5 && tableSpec.wrCenterDiff <= 0.5 && tableSpec.pickCenterDiff <= 0.5 && tableSpec.gamesCenterDiff <= 0.5 && tableSpec.heroLeftDiff <= 0.5 && tableSpec.bestLeftDiff <= 0.5, JSON.stringify({ rank: tableSpec.rankCenterDiff, tier: tableSpec.tierCenterDiff, wr: tableSpec.wrCenterDiff, pick: tableSpec.pickCenterDiff, games: tableSpec.gamesCenterDiff, hero: tableSpec.heroLeftDiff, best: tableSpec.bestLeftDiff }))
checkTrue('行高 52 / 表头 40；只使用 1px 横分隔线（无斑马纹、无竖线）', tableSpec.headH === 40 && tableSpec.rowH === 52 && tableSpec.bgs[0] === tableSpec.bgs[1] && tableSpec.bgs[0] === 'rgba(0, 0, 0, 0)' && tableSpec.border[0] >= 1 && tableSpec.border[1] >= 1 && tableSpec.sideBorders.every((w) => w === 0), JSON.stringify({ headH: tableSpec.headH, rowH: tableSpec.rowH, bgs: tableSpec.bgs, border: tableSpec.border, side: tableSpec.sideBorders }))
checkTrue('英雄列合并显示：头像 + 名 + 称号同一行，定位为名下小字纯文字（无胶囊）', tableSpec.nameRowText === `${topHeroRow.name} ${topHeroRow.title}` && tableSpec.rolesText === topHeroRow.roles.join(' · ') && !tableSpec.roleChip, JSON.stringify({ nameRow: tableSpec.nameRowText, roles: tableSpec.rolesText }))
checkTrue('前三名排名金黄加粗（无底色），第 4 名起恢复灰色常规字重', tableSpec.gold3 && tableSpec.restGrey, JSON.stringify({ ranks: tableSpec.gold3, rest: tableSpec.restGrey, gold: tableSpec.gold }))
checkTrue(`场次列千分位格式（首行 = ${fmtInt(topHeroRow.games)}）`, tableSpec.gamesOk && tableSpec.games[0] === fmtInt(topHeroRow.games), JSON.stringify(tableSpec.games))
checkTrue('推荐海克斯列：图标 28×28 + 名称单行省略，且与列起点对齐', tableSpec.bestIcon[0] === 28 && tableSpec.bestIcon[1] === 28 && tableSpec.bestName.ws === 'nowrap' && tableSpec.bestName.to === 'ellipsis' && tableSpec.bestName.ov === 'hidden' && tableSpec.bestName.h <= tableSpec.bestName.lh + 1 && tableSpec.bestLeftDiff <= 0.5, JSON.stringify({ icon: tableSpec.bestIcon, name: tableSpec.bestName, left: tableSpec.bestLeftDiff }))

// 排序图标：绝对定位不占文字位；当前排序列常显，其他可排序列 hover 才显示；表头可排序列 3 个
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 90, y: 420, button: 'none' })
await sleep(200)
const sortSpec = await evaluate(`(() => {
  const head = document.querySelector('.ranking-view .table-head')
  const buttons = [...head.querySelectorAll('.th-sort')]
  const labels = buttons.map((b) => b.querySelector('.th-label').innerText.trim())
  const info = buttons.map((b) => {
    const ic = b.querySelector('.app-icon')
    const cs = getComputedStyle(ic)
    return { label: b.innerText.trim(), active: b.classList.contains('is-active'), pos: cs.position, opacity: Number(cs.opacity), right: cs.right }
  })
  const rects = buttons.map((b) => { const r = b.querySelector('.th-label').getBoundingClientRect(); return [Math.round(r.left * 10) / 10, Math.round(r.right * 10) / 10, Math.round(r.width * 10) / 10] })
  const hover = buttons[1].getBoundingClientRect()
  return { n: buttons.length, labels, info, rects, hover: { x: hover.left + hover.width / 2, y: hover.top + hover.height / 2 } }
})()`)
checkTrue('英雄排行表头可排序列 3 个（胜率 / 登场率 / 场次），排序图标绝对定位不占表头文字位置', sortSpec.n === 3 && JSON.stringify(sortSpec.labels) === JSON.stringify(['胜率', '登场率', '场次']) && sortSpec.info.every((x) => x.pos === 'absolute'), JSON.stringify(sortSpec.info))
checkTrue('当前排序列（胜率）箭头常显，其余可排序列默认隐藏', sortSpec.info[0].active && sortSpec.info[0].opacity === 1 && sortSpec.info[1].opacity === 0 && sortSpec.info[2].opacity === 0, JSON.stringify(sortSpec.info.map((x) => [x.label, x.opacity])))
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: sortSpec.hover.x, y: sortSpec.hover.y, button: 'none' })
await sleep(320)
const sortHoverState = await evaluate(`(() => {
  const head = document.querySelector('.ranking-view .table-head')
  const buttons = [...head.querySelectorAll('.th-sort')]
  const rects = buttons.map((b) => { const r = b.querySelector('.th-label').getBoundingClientRect(); return [Math.round(r.left * 10) / 10, Math.round(r.right * 10) / 10, Math.round(r.width * 10) / 10] })
  return { op: buttons.map((b) => Number(getComputedStyle(b.querySelector('.app-icon')).opacity)), rects }
})()`)
const rectShift = Math.max(...sortHoverState.rects.flatMap((r, i) => r.map((v, j) => Math.abs(v - sortSpec.rects[i][j]))))
checkTrue('hover 非当前排序列（登场率）显示排序箭头且不挤动任何表头文字（文字位置偏移 ≤0.05px）', sortHoverState.op[1] > 0.5 && sortHoverState.op[0] === 1 && sortHoverState.op[2] === 0 && rectShift <= 0.05, JSON.stringify({ op: sortHoverState.op, rectShift }))
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 90, y: 420, button: 'none' })
await sleep(220)
checkTrue('鼠标移开后非当前排序列箭头恢复隐藏', (await evaluate(`Number(getComputedStyle(document.querySelectorAll('.ranking-view .th-sort .app-icon')[1]).opacity)`)) === 0)
await clickText('.ranking-view', '.th-sort', '场次')
await sleep(300)
check(`点表头「场次」按场次降序首位 ${topGamesHero.name}`, await evaluate(`(() => { const r = document.querySelector('.ranking-view .rank-row'); return [r.querySelector('.name').innerText, r.querySelector('.games-num').innerText, document.querySelector('.th-sort.is-active')?.innerText.trim(), document.querySelector('.seg-btn.is-active')?.innerText.trim()] })()`), [topGamesHero.name, fmtInt(topGamesHero.games), '场次', '场次'])
await clickText('.ranking-view', '.th-sort', '胜率')
await sleep(300)
check('点表头「胜率」切回胜率降序', await evaluate(`(() => { const r = document.querySelector('.ranking-view .rank-row'); return [r.querySelector('.name').innerText, document.querySelector('.th-sort.is-active')?.innerText.trim()] })()`), [topHeroRow.name, '胜率'])
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 90, y: 420, button: 'none' })
await sleep(150)

// 新规范（第一档换色）：冷灰白画布 #F7F8FC + 白卡片 + 纯粉高亮（对齐狸Sir工具箱实际渲染，色值写死）
const tokens = await evaluate(`(() => { const cs = getComputedStyle(document.documentElement); const get = (k) => cs.getPropertyValue(k).trim(); return { primary: get('--primary'), accent: get('--accent'), secondary: get('--secondary'), canvas: get('--bg-canvas'), surface: get('--bg-surface'), highlight: get('--highlight'), sidebarW: get('--sidebar-w'), topbarH: get('--topbar-h'), searchW: get('--search-w'), searchPanelW: get('--search-panel-w'), radiusCard: get('--radius-card') } })()`)
const normHex = (v) => { const s = String(v).toLowerCase(); return /^#[0-9a-f]{3}$/.test(s) ? '#' + s.slice(1).split('').map((c) => c + c).join('') : s }
check('浅色色令牌：主色 #EE7093 / 强调淡紫 #C5B4E5 / 辅色蓝 #2D52B7 / 背景 #F7F8FC / 卡片 #FFFFFF', [tokens.primary, tokens.accent, tokens.secondary, tokens.canvas, tokens.surface].map(normHex), ['#ee7093', '#c5b4e5', '#2d52b7', '#f7f8fc', '#ffffff'])
checkTrue('浅色高亮为纯色樱粉 #EE7093（无渐变，与工具箱一致），布局令牌（侧栏 232 / 顶栏 52 / 搜索按钮宽 384 / 搜索浮窗宽 480 / 卡片圆角 24）', tokens.highlight.toLowerCase() === '#ee7093' && tokens.sidebarW === '232px' && tokens.topbarH === '52px' && tokens.searchW === '384px' && tokens.searchPanelW === '480px' && tokens.radiusCard === '24px', JSON.stringify(tokens))

// 排行页：标题只留「强度排行」+ 工具栏；白卡片大圆角；分层关系
const rankSpec = await evaluate(`(() => {
  const head = document.querySelector('.ranking-view .page-head')
  const card = document.querySelector('.ranking-view .table-card')
  const cs = getComputedStyle(card)
  return {
    h1: document.querySelector('.ranking-view h1')?.innerText.trim(),
    metaLeft: !!document.querySelector('.ranking-view .head-titles') || !!head.querySelector('p'),
    headKids: [...head.children].map((e) => e.tagName.toLowerCase()),
    headText: head.innerText.replace(/\\s+/g, ' ').trim(),
    card: { bg: cs.backgroundColor, radius: cs.borderRadius, border: parseFloat(cs.borderTopWidth), borderColor: cs.borderTopColor, shadow: cs.boxShadow },
    z: {
      main: getComputedStyle(document.querySelector('.app-main')).zIndex,
      topbar: getComputedStyle(document.querySelector('.topbar')).zIndex,
      sidebar: getComputedStyle(document.querySelector('.sidebar')).zIndex,
      searchTrigger: getComputedStyle(document.querySelector('.search-trigger')).zIndex,
      searchTriggerPos: getComputedStyle(document.querySelector('.search-trigger')).position,
    },
    bodyBg: getComputedStyle(document.body).backgroundColor,
  }
})()`)
checkTrue('排行页标题区只留「强度排行」+ 工具栏（重复的国服 / 101 数据 / 统计日期信息串已删除）', rankSpec.h1 === '强度排行' && !rankSpec.metaLeft && rankSpec.headKids.join(',') === 'h1,section' && !rankSpec.headText.includes('统计日期') && !rankSpec.headText.includes('国服 101'), JSON.stringify({ h1: rankSpec.h1, kids: rankSpec.headKids, head: rankSpec.headText.slice(0, 50) }))
checkTrue('表格装在纯白大圆角卡片里（#FFFFFF / 圆角 24 / 淡紫细边框 #E2D9F2 / 中性柔和阴影）', rankSpec.card.bg === 'rgb(255, 255, 255)' && rankSpec.card.radius === '24px' && rankSpec.card.border === 1 && rankSpec.card.borderColor === 'rgb(226, 217, 242)' && rankSpec.card.shadow !== 'none', JSON.stringify(rankSpec.card))
checkTrue('界面分层：主内容 z=1 < 顶栏 z=10 < 搜索按钮 z=20（fixed）< 侧栏 z=30（遮罩浮窗 z=60 居中）；画布冷灰白 #F7F8FC', rankSpec.z.main === '1' && rankSpec.z.topbar === '10' && rankSpec.z.searchTrigger === '20' && rankSpec.z.searchTriggerPos === 'fixed' && rankSpec.z.sidebar === '30' && rankSpec.bodyBg === 'rgb(247, 248, 252)', JSON.stringify(rankSpec.z) + ' body=' + rankSpec.bodyBg)

const sideStatus = await evaluate(`(() => {
  const s = document.querySelector('.side-status')
  if (!s) return null
  const rows = [...s.querySelectorAll('.status-row')]
  const vals = rows.map((r) => r.querySelector('.status-value'))
  const labs = rows.map((r) => r.querySelector('.status-label'))
  const sr = s.getBoundingClientRect()
  const side = document.querySelector('.sidebar').getBoundingClientRect()
  const navs = [...document.querySelectorAll('.nav-item')]
  const lastNav = navs[navs.length - 1].getBoundingClientRect()
  return {
    rows: rows.length,
    labels: labs.map((e) => e.innerText.trim()),
    values: vals.map((e) => e.innerText.trim()),
    labColor: getComputedStyle(labs[0]).color, labWeight: getComputedStyle(labs[0]).fontWeight,
    valWeight: getComputedStyle(vals[0]).fontWeight,
    v0Color: getComputedStyle(vals[0]).color, v0Bg: getComputedStyle(vals[0]).backgroundColor, v0Radius: getComputedStyle(vals[0]).borderRadius,
    v1Color: getComputedStyle(vals[1]).color, v1Bg: getComputedStyle(vals[1]).backgroundColor,
    labLeft: Math.round(labs[0].getBoundingClientRect().left),
    v0Left: Math.round(vals[0].getBoundingClientRect().left), v1Left: Math.round(vals[1].getBoundingClientRect().left),
    statusTop: Math.round(sr.top), statusBottom: Math.round(sr.bottom), sideBottom: Math.round(side.bottom),
    lastNavBottom: Math.round(lastNav.bottom), borderTop: getComputedStyle(s).borderTopWidth,
  }
})()`)
check('侧栏底部状态区：游戏版本 / 数据更新 两行，数值为 版本号 / 日期', [sideStatus?.rows, ...(sideStatus?.labels || []), ...(sideStatus?.values || [])], [2, '游戏版本', '数据更新', DS.meta.patch, DS.meta.date])
checkTrue('标签退为灰字 400、胶囊与颜色只落在数值上（游戏版本=樱粉浅底粉字 600、数据更新=浅蓝底蓝字）；标签左缘在 x=22、两行胶囊起点对齐成列，整块位于最后一个导航项之后并居底（顶部带分割线）', sideStatus.labColor === 'rgb(110, 103, 132)' && sideStatus.labWeight === '400' && Number(sideStatus.valWeight) >= 600 && sideStatus.v0Color === 'rgb(184, 55, 94)' && sideStatus.v0Bg === 'rgba(238, 112, 147, 0.08)' && sideStatus.v1Color === 'rgb(45, 82, 183)' && sideStatus.v1Bg === 'rgb(237, 241, 251)' && sideStatus.v0Radius.includes('9999') && sideStatus.labLeft === 22 && sideStatus.v0Left === sideStatus.v1Left && sideStatus.statusTop > sideStatus.lastNavBottom && sideStatus.borderTop === '1px' && sideStatus.sideBottom - sideStatus.statusBottom <= 14, JSON.stringify(sideStatus))
checkTrue('旧的顶栏数据标签、排行页统计卡、侧栏版本小卡均已移除', await evaluate(`!document.querySelector('.meta-chip') && !document.querySelector('.head-stats') && !document.querySelector('.stat-chip') && !document.querySelector('.version-card') && !document.querySelector('.sidebar-foot')`), true)
const shell = await evaluate(`(() => {
  const sb = document.querySelector('.sidebar')
  const r = sb.getBoundingClientRect()
  const cs = getComputedStyle(sb)
  const sub = document.querySelector('.side-status')
  const mark = document.querySelector('.brand-mark')
  const mcs = getComputedStyle(mark)
  const main = document.querySelector('.app-main').getBoundingClientRect()
  const trigger = document.querySelector('.search-trigger')
  const tr = trigger.getBoundingClientRect()
  const tcs = getComputedStyle(trigger)
  const rb = document.querySelector('.topbar-right').getBoundingClientRect()
  const tb = document.querySelector('.topbar').getBoundingClientRect()
  return {
    x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), vh: innerHeight,
    radius: cs.borderRadius, bg: cs.backgroundColor, blur: cs.backdropFilter,
    border: [parseFloat(cs.borderRightWidth), cs.borderRightColor], shadow: cs.boxShadow !== 'none',
    mark: { w: Math.round(mark.getBoundingClientRect().width), h: Math.round(mark.getBoundingClientRect().height), radius: mcs.borderRadius, bg: mcs.backgroundImage, bgc: mcs.backgroundColor, shadow: mcs.boxShadow !== 'none' },
    subOverflow: sub.scrollWidth - sub.clientWidth,
    winW: innerWidth,
    trigger: { top: Math.round(tr.top), h: Math.round(tr.height), w: Math.round(tr.width), centerOff: Math.round(Math.abs(tr.left + tr.width / 2 - (tb.left + tb.width / 2)) * 10) / 10, kbd: document.querySelector('.st-kbd')?.innerText.trim(), radius: tcs.borderRadius, bg: tcs.backgroundColor, border: tcs.borderTopColor, shadow: tcs.boxShadow !== 'none' },
    rightGap: Math.round(main.right - rb.right), topbarH: Math.round(tb.height),
    themeBtn: !!document.querySelector('.theme-btn'), oldToggle: !!document.querySelector('.theme-toggle'),
    mainLeft: Math.round(main.left),
  }
})()`)
checkTrue('侧边栏为 232px 全高固定近白栏（贴左全高、#FCFAFD 92% + blur 24px、右细边 #E8E1F0 + 紫灰投影）', shell.x === 0 && shell.y === 0 && shell.w === 232 && shell.h === shell.vh && shell.radius === '0px' && shell.bg === 'rgba(252, 250, 253, 0.92)' && shell.blur.includes('blur(24px)') && shell.border[0] === 1 && shell.shadow, JSON.stringify({ x: shell.x, y: shell.y, w: shell.w, h: shell.h, bg: shell.bg, blur: shell.blur, border: shell.border }))
checkTrue('品牌 Logo 为纯樱粉圆角图标块（38×38 / 圆角 14 / 纯色 #EE7093、无渐变无投影）', shell.mark.w === 38 && shell.mark.h === 38 && shell.mark.radius === '14px' && shell.mark.bgc === 'rgb(238, 112, 147)' && shell.mark.bg === 'none' && !shell.mark.shadow, JSON.stringify(shell.mark))
checkTrue('主内容区让出 232px 侧栏（margin-left 232）；顶栏高 52、右侧控件贴右 14px；主题切换为单按钮', shell.mainLeft === 232 && shell.topbarH === 52 && shell.rightGap === 14 && shell.themeBtn && !shell.oldToggle && shell.subOverflow <= 0, JSON.stringify({ mainLeft: shell.mainLeft, topbarH: shell.topbarH, rightGap: shell.rightGap, subOverflow: shell.subOverflow }))
checkTrue('搜索按钮嵌在顶栏中央（相对顶栏中心误差 ≤1px）、顶距 10、384×32、圆角 8、白底细边 + 轻阴影', shell.trigger.top === 10 && shell.trigger.centerOff <= 1 && shell.trigger.w === 384 && shell.trigger.h === 32 && shell.trigger.radius === '8px' && shell.trigger.bg === 'rgb(255, 255, 255)' && shell.trigger.border === 'rgb(207, 196, 227)' && shell.trigger.shadow, JSON.stringify(shell.trigger))
check('搜索按钮内：放大镜图标 + “搜索…”文案 + Ctrl K 键帽', shell.trigger.kbd, 'Ctrl K')

// 导航：选中纯樱粉平铺底白字无阴影；hover 提亮
const navStyle = await evaluate(`(() => {
  const np = getComputedStyle(document.querySelector('.nav-pill'))
  const na = getComputedStyle(document.querySelector('.nav-item.is-active'))
  return { bg: np.backgroundColor, image: np.backgroundImage, radius: np.borderRadius, shadow: np.boxShadow !== 'none', activeColor: na.color, activeWeight: Number(na.fontWeight), navH: Math.round(document.querySelector('.nav-item.is-active').getBoundingClientRect().height) }
})()`)
checkTrue('导航选中态：纯樱粉平铺底 #EE7093（无渐变、无阴影，与设置页预览一致）+ 白字（圆角 8 / 高 36）', navStyle.bg === 'rgb(238, 112, 147)' && navStyle.image === 'none' && navStyle.radius === '8px' && !navStyle.shadow && navStyle.activeColor === 'rgb(255, 255, 255)' && navStyle.activeWeight >= 600 && navStyle.navH === 36, JSON.stringify(navStyle))
const navHoverTarget = await evaluate(`(() => { const b = [...document.querySelectorAll('.nav-item')].find((n) => !n.disabled && !n.classList.contains('is-active')); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: b.innerText.trim() } })()`)
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: navHoverTarget.x, y: navHoverTarget.y, button: 'none' })
await sleep(240)
const navHover = await evaluate(`(() => { const b = [...document.querySelectorAll('.nav-item')].find((n) => !n.disabled && !n.classList.contains('is-active')); const cs = getComputedStyle(b); return [cs.backgroundColor, cs.color] })()`)
check(`导航 hover 提亮（${navHoverTarget.text}：浅灰紫底 #F5F3F8 + 文字加深）`, navHover, ['rgb(245, 243, 248)', 'rgb(74, 62, 96)'])
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 24, button: 'none' })
await sleep(140)

const wrInfo = await evaluate(`(() => {
  const rows = [...document.querySelectorAll('.ranking-view .rank-row')]
  const buckets = { high: { n: 0 }, mid: { n: 0 }, low: { n: 0 } }
  let mismatch = 0
  for (const r of rows) {
    const el = r.querySelector('.wr')
    const v = parseFloat(el.innerText)
    const c = el.className
    const k = v >= 52 ? 'high' : v < 48 ? 'low' : 'mid'
    buckets[k].n++
    buckets[k].color = getComputedStyle(el).color
    const hasHigh = /(^|\\s)is-high(\\s|$)/.test(c)
    const hasLow = /(^|\\s)is-low(\\s|$)/.test(c)
    const ok = k === 'high' ? hasHigh && !hasLow : k === 'low' ? hasLow && !hasHigh : !hasHigh && !hasLow
    if (!ok) mismatch++
  }
  return { high: buckets.high.n, mid: buckets.mid.n, low: buckets.low.n, colors: [buckets.high.color, buckets.mid.color, buckets.low.color], mismatch }
})()`)
check(`胜率分档数量（≥52 / 48~52 / <48）= ${wrBuckets.high} / ${wrBuckets.mid} / ${wrBuckets.low}`, [wrInfo.high, wrInfo.mid, wrInfo.low], [wrBuckets.high, wrBuckets.mid, wrBuckets.low])
check('胜率着色与阈值规则不符的行数', wrInfo.mismatch, 0)
checkTrue('三档胜率颜色互不相同', new Set(wrInfo.colors).size === 3, wrInfo.colors.join(' | '))

const pillHero = await evaluate(`(() => {
  const p = document.querySelector('.tab-pill').getBoundingClientRect()
  const a = document.querySelector('.tab.is-active').getBoundingClientRect()
  const np = document.querySelector('.nav-pill').getBoundingClientRect()
  const na = document.querySelector('.nav-item.is-active').getBoundingClientRect()
  return { tab: [Math.abs(p.left - a.left), Math.abs(p.top - a.top), Math.abs(p.width - a.width)], nav: [Math.abs(np.left - na.left), Math.abs(np.top - na.top), Math.abs(np.width - na.width)], navActive: document.querySelector('.nav-item.is-active').innerText.trim() }
})()`)
checkTrue('标签胶囊贴合当前激活标签（±1px）', pillHero.tab.every((d) => d <= 1), JSON.stringify(pillHero.tab))
checkTrue('侧边栏胶囊贴合当前激活导航（±1px）', pillHero.nav.every((d) => d <= 1) && pillHero.navActive === '强度排行', JSON.stringify(pillHero.nav))

// L1：排序分段是滑动胶囊（与标签 / 侧栏 / 分区导航同语言），与激活项贴合
const segPill = await evaluate(`(() => {
  const seg = document.querySelector('.ranking-view .segmented')
  const thumb = seg?.querySelector('.pill-seg-thumb')
  const active = seg?.querySelector('.seg-btn.is-active')
  if (!seg || !thumb || !active) return null
  const t = thumb.getBoundingClientRect()
  const a = active.getBoundingClientRect()
  return { fit: [Math.abs(t.left - a.left), Math.abs(t.top - a.top), Math.abs(t.width - a.width)], active: active.innerText.trim(), dur: getComputedStyle(thumb).transitionDuration, hasPress: !!seg.querySelector('.press-btn') }
})()`)
checkTrue('排序分段为滑动胶囊（贴合激活项 ±1px，280ms 弹性，无 3D 按压壳）', !!segPill && segPill.fit.every((d) => d <= 1) && segPill.active === '胜率' && segPill.dur.split(',')[0].trim() === '0.28s' && !segPill.hasPress, JSON.stringify(segPill))

// 高亮规范：选中块纯樱粉 #EE7093 + 白字 + 柔和阴影（不做大面积粉色底）；排序分段 / 页签同高 32、同字号 13
const flatSpec = await evaluate(`(() => {
  const thumb = document.querySelector('.ranking-view .segmented .pill-seg-thumb')
  const segItem = document.querySelector('.ranking-view .segmented .seg-btn.is-active')
  const tabPill = document.querySelector('.ranking-view .tab-pill')
  const tabItem = document.querySelector('.ranking-view .tab.is-active')
  const trigger = document.querySelector('.ranking-view .select-trigger')
  const count = document.querySelector('.ranking-view .count-chip')
  const csT = getComputedStyle(thumb)
  const csP = getComputedStyle(tabPill)
  const csSeg = getComputedStyle(segItem)
  const csTab = getComputedStyle(tabItem)
  return {
    thumb: { bg: csT.backgroundColor, image: csT.backgroundImage, shadow: csT.boxShadow, dur: csT.transitionDuration.split(',')[0].trim(), radius: csT.borderRadius },
    tabPill: { bg: csP.backgroundColor, image: csP.backgroundImage, shadow: csP.boxShadow },
    segItem: { h: Math.round(segItem.getBoundingClientRect().height), font: csSeg.fontSize, color: csSeg.color },
    tabItem: { h: Math.round(tabItem.getBoundingClientRect().height), font: csTab.fontSize, color: csTab.color },
    trigger: { h: Math.round(trigger.getBoundingClientRect().height), shadow: getComputedStyle(trigger).boxShadow },
    count: { h: Math.round(count.getBoundingClientRect().height), shadow: getComputedStyle(count).boxShadow },
    white: (() => { const d = document.createElement('span'); d.style.cssText = 'position:absolute;visibility:hidden;color:#fff'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c })(),
  }
})()`)
const gradOk = (s) => s.bg === 'rgb(238, 112, 147)' && s.image === 'none' && s.shadow !== 'none'
checkTrue(
  '选中块为纯樱粉高亮 #EE7093（无渐变）+ 柔和阴影、白字；排序 / 页签同高 32 同字号 13；下拉与计数为轻量平面',
  gradOk(flatSpec.thumb) &&
    flatSpec.thumb.dur === '0.28s' &&
    flatSpec.thumb.radius === '10px' &&
    gradOk(flatSpec.tabPill) &&
    flatSpec.segItem.h === 32 && flatSpec.tabItem.h === 32 &&
    flatSpec.segItem.font === '13px' && flatSpec.tabItem.font === '13px' &&
    flatSpec.segItem.color === flatSpec.white && flatSpec.tabItem.color === flatSpec.white &&
    flatSpec.trigger.h === 32 && flatSpec.trigger.shadow === 'none' &&
    flatSpec.count.h === 30 && flatSpec.count.shadow === 'none',
  JSON.stringify(flatSpec)
)
// 白字 on 樱粉高亮 #EE7093（与工具箱一致）；凹槽文字 ≥ 4.5
const whiteOnPrimary = await evaluate(`(() => {
  const probe = (v) => { const d = document.createElement('span'); d.style.cssText = 'position:absolute;visibility:hidden;color:' + (v.startsWith('--') ? 'var(' + v + ')' : v); document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c }
  const parse = (c) => c.match(/[0-9.]+/g).slice(0, 3).map(Number)
  const lum = (c) => { const [r, g, b] = parse(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2)) }
  return [ratio(probe('#ffffff'), probe('#ee7093')), ratio(probe('#ffffff'), probe('#ee7093')), ratio(probe('--text-3'), probe('--seg-track')), ratio(probe('--text-2'), probe('--seg-track'))]
})()`)
checkTrue('白字 on 樱粉高亮 #EE7093 与工具箱一致（2.85:1，不足 AA，粉底仅用于选中块粗体白字，正文不用粉底）；凹槽三级 / 二级文字均 ≥ 4.5:1（AA）', whiteOnPrimary[0] >= 2.8 && whiteOnPrimary[1] >= 2.8 && whiteOnPrimary[2] >= 4.5 && whiteOnPrimary[3] >= 4.5, JSON.stringify(whiteOnPrimary))

// 三级文字对比度（浅色）：--text-3 在 bg-subtle / row-selected 上 ≥ 4.5
const contrastLight = await evaluate(`(() => {
  const probe = (v) => { const d = document.createElement('span'); d.style.cssText = 'position:absolute;visibility:hidden;color:' + (v.startsWith('--') ? 'var(' + v + ')' : v); document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c }
  const parse = (c) => c.match(/[0-9.]+/g).slice(0, 3).map(Number)
  const lum = (c) => { const [r, g, b] = parse(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
  const t3 = probe('--text-3')
  return { bgSubtle: Number(ratio(t3, probe('--bg-subtle')).toFixed(2)), rowSelected: Number(ratio(t3, probe('--row-selected')).toFixed(2)), surface: Number(ratio(t3, probe('--bg-surface')).toFixed(2)) }
})()`)
checkTrue('浅色三级文字对比度 ≥ 4.5（bg-subtle / row-selected / surface）', ['bgSubtle', 'rowSelected', 'surface'].every((k) => contrastLight[k] >= 4.5), JSON.stringify(contrastLight))

/* ============ 2. 全局搜索（顶栏按钮 + 遮罩浮窗，方案 B） ============ */
section('2. 全局搜索（顶栏按钮 + 浮窗）')
const swordHeroes = [...DS.heroes].filter((h) => `${h.name} ${h.title} ${(h.roles || []).join(' ')}`.toLowerCase().includes('剑')).sort((a, b) => a.rank - b.rank).slice(0, 6)
const swordAugs = [...DS.augments].filter((a) => `${a.name} ${a.desc || ''}`.toLowerCase().includes('剑')).sort((a, b) => a.rank - b.rank).slice(0, 6)
const swordFlat = [...swordHeroes.map((h) => ({ type: 'hero', name: h.name })), ...swordAugs.map((a) => ({ type: 'augment', name: a.name }))]

// 关闭态：顶栏内居中的 384px 搜索按钮
const srchInit = await evaluate(`(() => {
  const t = document.querySelector('.search-trigger')
  if (!t) return null
  const r = t.getBoundingClientRect()
  const cs = getComputedStyle(t)
  const tb = document.querySelector('.topbar').getBoundingClientRect()
  return {
    text: t.innerText.replace(/\\s+/g, ' ').trim(),
    kbd: t.querySelector('.st-kbd')?.innerText.trim(),
    w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top),
    centerOff: Math.round(Math.abs(r.left + r.width / 2 - (tb.left + tb.width / 2)) * 10) / 10,
    radius: cs.borderRadius, bg: cs.backgroundColor, border: cs.borderTopColor, z: cs.zIndex, pos: cs.position,
    panel: !!document.querySelector('.search-panel'), overlay: !!document.querySelector('.search-overlay'),
  }
})()`)
checkTrue('关闭态：顶栏内居中 384px 搜索按钮（高 32 / 圆角 8 / 白底细边 / Ctrl K 键帽），无浮窗无遮罩', !!srchInit && srchInit.text.includes('搜索英雄或海克斯') && srchInit.kbd === 'Ctrl K' && srchInit.w === 384 && srchInit.h === 32 && srchInit.top === 10 && srchInit.centerOff <= 1 && srchInit.radius === '8px' && srchInit.bg === 'rgb(255, 255, 255)' && ['rgb(207, 196, 227)', 'rgb(197, 180, 229)'].includes(srchInit.border) && srchInit.z === '20' && srchInit.pos === 'fixed' && !srchInit.panel && !srchInit.overlay, JSON.stringify(srchInit))

// Ctrl K 打开浮窗：遮罩 + 480px 面板（默认全窗口水平居中、顶距 100）、自动聚焦输入框
await evaluate(`(window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })), true)`)
await sleep(300)
const opened = await evaluate(`(() => {
  const p = document.querySelector('.search-panel')
  if (!p) return null
  const cs = getComputedStyle(p)
  const r = p.getBoundingClientRect()
  const head = p.querySelector('.search-head')
  const field = p.querySelector('.search-field')
  const input = p.querySelector('.search-input')
  const fcs = getComputedStyle(field)
  const overlay = document.querySelector('.search-overlay')
  return {
    w: Math.round(r.width), top: Math.round(r.top), centerOff: Math.round(Math.abs(r.left + r.width / 2 - innerWidth / 2) * 10) / 10,
    radius: cs.borderRadius, bg: cs.backgroundColor, border: cs.borderTopColor,
    overlay: !!overlay, overlayBg: overlay ? getComputedStyle(overlay).backgroundColor : '',
    headH: Math.round(head.getBoundingClientRect().height), headText: head.innerText.replace(/\\s+/g, ' ').trim(), grip: !!head.querySelector('.sh-grip'), close: !!head.querySelector('.search-close'),
    inputH: Math.round(input.getBoundingClientRect().height), fieldH: Math.round(field.getBoundingClientRect().height), focused: document.activeElement === input, val: input.value,
    fieldBorder: fcs.borderTopColor, fieldShadow: fcs.boxShadow, iconColor: getComputedStyle(field.querySelector('.sf-icon')).color,
    emptyStrong: p.querySelector('.search-empty strong')?.innerText.trim(), foot: p.querySelector('.search-foot')?.innerText.replace(/\\s+/g, ' ').trim(),
    triggerGone: !document.querySelector('.search-trigger'),
  }
})()`)
checkTrue('Ctrl K 打开浮窗：全窗口水平居中 480 宽、顶距 100、圆角 24、白底、遮罩压暗虚化；关闭态按钮隐藏', !!opened && opened.w === 480 && opened.top === 100 && opened.centerOff <= 1 && opened.radius === '24px' && opened.bg === 'rgb(255, 255, 255)' && opened.overlay && opened.overlayBg.includes('0.22') && opened.triggerGone, JSON.stringify(opened && { w: opened.w, top: opened.top, centerOff: opened.centerOff, radius: opened.radius, bg: opened.bg, overlay: opened.overlay, overlayBg: opened.overlayBg }))
checkTrue('浮窗结构：40px 可拖标题栏（抓手 + 全局搜索 + Esc + 关闭按钮）、44px 输入框聚焦（粉边 + 3px 粉光晕、图标变粉）、空态与底部提示', opened.headH === 40 && opened.headText === '全局搜索 Esc' && opened.grip && opened.close && opened.fieldH === 44 && opened.inputH >= 42 && opened.focused && opened.val === '' && opened.fieldBorder === 'rgb(238, 112, 147)' && opened.fieldShadow.includes('3px') && opened.fieldShadow.includes('rgba(238, 112, 147') && opened.iconColor === 'rgb(238, 112, 147)' && opened.emptyStrong === '输入关键词开始搜索' && opened.foot.includes('拖动顶部标题栏可移动窗口') && opened.foot.includes('英雄 / 海克斯'), JSON.stringify(opened))

// 输入「剑」：英雄组在前、海克斯组在后（每组最多 6 条），默认高亮首项
await setInput('.search-input', '剑')
await sleep(380)
const swordRes = await evaluate(`(() => {
  const p = document.querySelector('.search-panel')
  if (!p) return null
  const act = p.querySelector('.search-result.is-active')
  return {
    groups: [...p.querySelectorAll('.search-group')].map((g) => ({ key: g.dataset.group, label: g.querySelector('.search-group-head span').innerText.trim(), count: g.querySelectorAll('.search-result').length })),
    names: [...p.querySelectorAll('.search-result .res-name')].map((e) => e.innerText.trim()),
    icons: { hero: p.querySelectorAll('.search-group[data-group="heroes"] .res-avatar').length, aug: p.querySelectorAll('.search-group[data-group="augments"] .res-aug').length },
    active: act?.querySelector('.res-name')?.innerText.trim(), activeBg: act ? getComputedStyle(act).backgroundColor : '', activeNameColor: act ? getComputedStyle(act.querySelector('.res-name')).color : '',
    foot: p.querySelector('.search-foot')?.innerText.replace(/\\s+/g, ' ').trim(),
  }
})()`)
checkTrue('输入「剑」：英雄组在前、海克斯组在后（各最多 6 条），条目与头像 / 海克斯图标与数据一致', !!swordRes && JSON.stringify(swordRes.groups) === JSON.stringify([{ key: 'heroes', label: '英雄', count: swordHeroes.length }, { key: 'augments', label: '海克斯', count: swordAugs.length }]) && swordRes.names.join(',') === swordFlat.map((i) => i.name).join(',') && swordRes.icons.hero === swordHeroes.length && swordRes.icons.aug === swordAugs.length, JSON.stringify(swordRes))
checkTrue(`默认高亮首项 ${swordFlat[0].name}：浅粉底 + 粉字；底部「共 ${swordFlat.length} 条」`, swordRes.active === swordFlat[0].name && swordRes.activeBg === 'rgba(238, 112, 147, 0.08)' && swordRes.activeNameColor === 'rgb(184, 55, 94)' && swordRes.foot.includes(`共 ${swordFlat.length} 条`), JSON.stringify({ active: swordRes.active, activeBg: swordRes.activeBg, activeNameColor: swordRes.activeNameColor, foot: swordRes.foot }))

// 键盘 ↑↓ 循环选择
const pressKey = (key) => evaluate(`(() => { const i = document.querySelector('.search-input'); i.focus(); i.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true })); return true })()`)
await pressKey('ArrowDown')
await sleep(140)
check(`↓ 选中下一项（${swordFlat[1].name}）`, await evaluate(`document.querySelector('.search-result.is-active .res-name')?.innerText.trim()`), swordFlat[1].name)
await pressKey('ArrowDown')
await sleep(140)
check(`再 ↓ 选中再下一项（${swordFlat[2].name}）`, await evaluate(`document.querySelector('.search-result.is-active .res-name')?.innerText.trim()`), swordFlat[2].name)
await pressKey('ArrowUp')
await sleep(140)
check(`↑ 回到 ${swordFlat[1].name}`, await evaluate(`document.querySelector('.search-result.is-active .res-name')?.innerText.trim()`), swordFlat[1].name)

// Enter 打开结果：跳转英雄详情，浮窗关闭、按钮恢复
await pressKey('Enter')
const jumped1 = await waitFor(`document.querySelector('.hero-detail h1')?.innerText.trim() === ${JSON.stringify(swordFlat[1].name)}`, 7000)
await sleep(320)
checkTrue(`Enter 打开「${swordFlat[1].name}」：进入英雄详情、浮窗关闭、顶栏搜索按钮恢复`, jumped1 && (await evaluate(`!document.querySelector('.search-overlay') && !document.querySelector('.search-panel') && !!document.querySelector('.search-trigger')`)), true)

// 返回排行页；再点顶栏按钮打开（鼠标路径）
await navTo('强度排行')
await waitFor(`!!document.querySelector('.ranking-view')`, 5000)
await sleep(420)
await evaluate(`(document.querySelector('.search-trigger').click(), true)`)
await sleep(260)
check('点击顶栏搜索按钮打开浮窗：输入框自动聚焦、关键词为空', await evaluate(`(() => { const i = document.querySelector('.search-input'); return !!document.querySelector('.search-panel') && document.activeElement === i && i.value === '' })()`), true)
await setInput('.search-input', '剑')
await sleep(300)
checkTrue('重新打开输入「剑」正常出结果', await evaluate(`document.querySelectorAll('.search-result').length > 0 && !!document.querySelector('.search-group[data-group="heroes"]')`), true)

// 单次 Esc 关闭浮窗（不触发页面返回）
await pressKey('Escape')
await sleep(280)
checkTrue('Esc 关闭浮窗：遮罩与面板消失、搜索按钮恢复，仍在排行页（未误触返回）', await evaluate(`!document.querySelector('.search-panel') && !document.querySelector('.search-overlay') && !!document.querySelector('.search-trigger') && !!document.querySelector('.ranking-view')`), true)

// 再开 → 用真实鼠标点击遮罩空白处关闭
await evaluate(`(document.querySelector('.search-trigger').click(), true)`)
await sleep(320)
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 24, y: 220, button: 'none', buttons: 0 })
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 24, y: 220, button: 'left', buttons: 1, clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 24, y: 220, button: 'left', buttons: 0, clickCount: 1 })
await sleep(340)
check('点击遮罩空白处关闭浮窗', await evaluate(`!document.querySelector('.search-panel') && !!document.querySelector('.search-trigger')`), true)

// 空态与清空按钮
await evaluate(`(document.querySelector('.search-trigger').click(), true)`)
await sleep(240)
await setInput('.search-input', 'zzz不存在xyz')
await sleep(340)
const emptySpec = await evaluate(`(() => { const p = document.querySelector('.search-panel'); return p ? { strong: p.querySelector('.search-empty strong')?.innerText.trim(), text: p.querySelector('.search-empty')?.innerText.replace(/\\s+/g, ' ') || '' } : null })()`)
checkTrue('无结果空态：「未找到『关键词』」+ 搜索建议文案', !!emptySpec && emptySpec.strong === '未找到「zzz不存在xyz」' && emptySpec.text.includes('试试英雄名'), JSON.stringify(emptySpec))
await evaluate(`(document.querySelector('.search-clear')?.click(), true)`)
await sleep(180)
check('点清空按钮：关键词清空、输入框保持聚焦、回到初始空态', await evaluate(`(() => { const i = document.querySelector('.search-input'); return i.value === '' && document.activeElement === i && document.querySelector('.search-empty strong')?.innerText.trim() === '输入关键词开始搜索' })()`), true)

// 海克斯结果点击跳转
await setInput('.search-input', '秘术冲拳')
await sleep(340)
const augPick = await evaluate(`(() => { const p = document.querySelector('.search-panel'); if (!p) return null; const g = p.querySelector('.search-group[data-group="augments"]'); return g ? { groups: [...p.querySelectorAll('.search-group')].map((x) => x.dataset.group), names: [...g.querySelectorAll('.res-name')].map((e) => e.innerText.trim()), count: g.querySelectorAll('.search-result').length } : null })()`)
checkTrue('输入「秘术冲拳」：命中海克斯组且首条为秘术冲拳', !!augPick && augPick.groups.includes('augments') && augPick.names[0] === '秘术冲拳', JSON.stringify(augPick))
await evaluate(`(document.querySelector('.search-result[data-key$="-1058"]')?.click() ?? document.querySelector('.search-group[data-group="augments"] .search-result').click(), true)`)
const augJumped = await waitFor(`!!document.querySelector('.augment-detail')`, 7000)
await sleep(320)
checkTrue('点击海克斯结果：跳转海克斯详情、浮窗关闭、搜索按钮恢复', augJumped && (await evaluate(`!document.querySelector('.search-panel') && !!document.querySelector('.search-trigger')`)), true)

// 回排行页：拖拽标题栏 / 夹边 / 位置记忆 / 双击回中 / Ctrl K 开关
await navTo('强度排行')
await waitFor(`!!document.querySelector('.ranking-view')`, 5000)
await sleep(420)
await evaluate(`(localStorage.removeItem('hexarchive.search-window'), true)`)
await evaluate(`(document.querySelector('.search-trigger').click(), true)`)
await sleep(320)
const panelRect = () => evaluate(`(() => { const b = document.querySelector('.search-panel').getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), vw: innerWidth, vh: innerHeight } })()`)
const beforeDrag = await panelRect()
const dragMouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra })
const hx = beforeDrag.x + 60
const hy = beforeDrag.y + 20
await dragMouse('mouseMoved', hx, hy, { buttons: 0 })
await dragMouse('mousePressed', hx, hy, { buttons: 1 })
await sleep(60)
await dragMouse('mouseMoved', hx + 150, hy + 80, { buttons: 1 })
await sleep(90)
await dragMouse('mouseReleased', hx + 150, hy + 80, { buttons: 0 })
await sleep(240)
const afterDrag = await panelRect()
check('拖拽 40px 标题栏：浮窗随指针移动 (+150, +80)', [afterDrag.x - beforeDrag.x, afterDrag.y - beforeDrag.y], [150, 80])
checkTrue('拖拽后位置写入 localStorage（hexarchive.search-window）', await evaluate(`(() => { const p = JSON.parse(localStorage.getItem('hexarchive.search-window') || 'null'); return !!p && typeof p.left === 'number' && typeof p.top === 'number' })()`), true)

// 拖出窗口：被夹在视口内（右 / 下边距 8px）
const hx2 = afterDrag.x + 60
const hy2 = afterDrag.y + 20
await dragMouse('mouseMoved', hx2, hy2, { buttons: 0 })
await dragMouse('mousePressed', hx2, hy2, { buttons: 1 })
await sleep(60)
await dragMouse('mouseMoved', hx2 + 3000, hy2 + 3000, { buttons: 1 })
await sleep(90)
await dragMouse('mouseReleased', hx2 + 3000, hy2 + 3000, { buttons: 0 })
await sleep(240)
const clamped = await panelRect()
checkTrue('拖出窗口时被夹在视口内（右 / 下边距 8px）', clamped.x + clamped.w === clamped.vw - 8 && clamped.y + clamped.h === clamped.vh - 8, JSON.stringify(clamped))

// 关闭（Esc）再开：位置记忆恢复
await pressKey('Escape')
await sleep(240)
await evaluate(`(document.querySelector('.search-trigger').click(), true)`)
await sleep(320)
const reopened = await panelRect()
check('重新打开浮窗：记住上次拖到的位置', [reopened.x, reopened.y], [clamped.x, clamped.y])

// 双击标题栏回中（并清掉记忆）
const hx3 = reopened.x + 80
const hy3 = reopened.y + 20
await dragMouse('mouseMoved', hx3, hy3, { buttons: 0 })
await dragMouse('mousePressed', hx3, hy3, { buttons: 1, clickCount: 2 })
await dragMouse('mouseReleased', hx3, hy3, { buttons: 0, clickCount: 2 })
await sleep(340)
const resetRect = await panelRect()
const resetCenterOff = await evaluate(`(() => { const b = document.querySelector('.search-panel').getBoundingClientRect(); return Math.round(Math.abs(b.left + b.width / 2 - innerWidth / 2) * 10) / 10 })()`)
checkTrue('双击标题栏回到默认居中（顶距 100、水平居中）并清除位置记忆', resetRect.y === 100 && resetCenterOff <= 1 && (await evaluate(`localStorage.getItem('hexarchive.search-window') === null`)), JSON.stringify({ resetRect, resetCenterOff }))

// Ctrl K 再按一次关闭（开关）
await evaluate(`(window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })), true)`)
await sleep(280)
checkTrue('Ctrl K 再按一次关闭浮窗（开关式）', await evaluate(`!document.querySelector('.search-panel') && !!document.querySelector('.search-trigger')`), true)

/* ---------- 2b. 排行筛选 / 排序回归 ---------- */
section('2b. 排行筛选 / 排序回归')
await evaluate(`(document.querySelector('.select-trigger').click(), true)`)
await sleep(180)
check('定位选项', await evaluate(`[...document.querySelectorAll('.select-option')].map((e) => e.innerText.trim())`), ['全部定位', '战士', '法师', '刺客', '射手', '坦克', '辅助'])
await evaluate(`(document.querySelectorAll('.select-option')[1].click(), true)`)
await sleep(250)
check(`筛选「战士」数量 = ${fighters.length}`, await evaluate(`document.querySelectorAll('.ranking-view .rank-row').length`), fighters.length)
check('筛选后全部为战士', await evaluate(`[...document.querySelectorAll('.ranking-view .rank-row')].every((r) => r.innerText.includes('战士'))`), true)
await clickText('.ranking-view', '.seg-btn', '登场率')
await sleep(250)
check('按登场率（战士）首位', await evaluate(`(() => { const r = document.querySelector('.rank-row'); return [r.querySelector('.name').innerText, r.querySelector('.num').innerText] })()`), [fighterTopPick.name, `${fmt2(fighterTopPick.pick)}%`])
await clickText('.ranking-view', '.th-sort', '胜率')
await sleep(250)
check('点表头「胜率」切回降序首位', await evaluate(`document.querySelector('.rank-row .name').innerText`), topHeroRow.name)
await clickText('.ranking-view', '.th-sort', '胜率')
await sleep(250)
check('再点表头变升序，最低胜率战士', await evaluate(`(() => { const r = document.querySelector('.rank-row'); return [r.querySelector('.name').innerText, r.querySelector('.wr').innerText] })()`), [fighterLowWr.name, `${fmt2(fighterLowWr.wr)}%`])
await clickText('.ranking-view', '.th-sort', '胜率')
await sleep(200)
await evaluate(`(document.querySelector('.select-trigger').click(), true)`)
await sleep(180)
await evaluate(`(document.querySelectorAll('.select-option')[0].click(), true)`)
await sleep(250)

/* ============ 3. 海克斯排行 ============ */
section('3. 海克斯排行 + 图标底衬')
await evaluate(`(document.querySelectorAll('.tab')[1].click(), true)`)
await sleep(600)
check(`海克斯排行行数 = ${AUG_N}`, await evaluate(`document.querySelectorAll('.ranking-view .rank-row').length`), AUG_N)
check(`默认按胜率变化降序，首行 ${topAugRow.name}`, await evaluate(`(() => { const r = document.querySelector('.rank-row'); return [r.querySelector('.name').innerText, r.querySelector('.quality-pill').innerText.trim(), r.querySelector('.wr').innerText, r.querySelector('.delta').innerText.trim(), r.querySelector('.num').innerText] })()`), [topAugRow.name, LEVEL_LABEL[topAugRow.level], `${fmt2(topAugRow.wr)}%`, fmtDelta(topAugRow.delta), `${fmt2(topAugRow.pick)}%`])
const augTile = await evaluate(`(() => { const el = document.querySelector('.rank-row .aug-icon'); const cs = getComputedStyle(el); return { bg: cs.backgroundImage, border: cs.borderTopColor, radius: cs.borderRadius, fit: cs.objectFit } })()`)
checkTrue('海克斯图标有深色渐变底衬 + 描边（浅色下不发白）', augTile.bg.includes('gradient') && augTile.border !== 'rgba(0, 0, 0, 0)' && augTile.border !== 'rgb(0, 0, 0)', JSON.stringify({ bg: augTile.bg.slice(0, 48), border: augTile.border }))
check('海克斯图标 object-fit 保持比例', augTile.fit, 'contain')
const augSpec = await evaluate(`(() => {
  const head = document.querySelector('.ranking-view .table-head')
  const row = document.querySelector('.ranking-view .rank-row')
  const hc = getComputedStyle(head)
  const rc = getComputedStyle(row)
  const center = (el) => { const b = el.getBoundingClientRect(); return (b.left + b.right) / 2 }
  const rangeCenter = (el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return (b.left + b.right) / 2 }
  const textLeft = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().left }
  const heads = [...head.children]
  const cells = [...row.children]
  const headBoxes = heads.map((c) => c.getBoundingClientRect())
  const cellBoxes = cells.map((c) => c.getBoundingClientRect())
  const headLabelCenter = (i) => rangeCenter(heads[i].querySelector('.th-label') || heads[i])
  const rows = [...document.querySelectorAll('.ranking-view .rank-row')]
  const gamesEls = rows.map((r) => r.querySelector('.games-num'))
  const icons = [...head.querySelectorAll('.th-sort .app-icon')].map((e) => { const cs = getComputedStyle(e); return { pos: cs.position, op: Number(cs.opacity), active: e.closest('.th-sort').classList.contains('is-active') } })
  return {
    cols: hc.gridTemplateColumns.split(' ').map(parseFloat),
    sameGrid: hc.gridTemplateColumns === rc.gridTemplateColumns,
    gap: hc.columnGap,
    rowH: Math.round(row.getBoundingClientRect().height),
    headH: Math.round(head.getBoundingClientRect().height),
    headTexts: heads.map((c) => c.innerText.trim()),
    edgeDiff: Math.max(...cells.map((b, i) => Math.max(Math.abs(headBoxes[i].left - b.left), Math.abs(headBoxes[i].right - b.right)))),
    rankCenterDiff: Math.abs(headLabelCenter(0) - center(row.querySelector('.rank-num'))),
    nameLeftDiff: Math.max(Math.abs(textLeft(heads[1]) - row.querySelector('.aug-icon.md').getBoundingClientRect().left), Math.abs(headBoxes[1].left - cellBoxes[1].left)),
    qualityCenterDiff: Math.abs(headLabelCenter(2) - center(row.querySelector('.quality-pill'))),
    wrCenterDiff: Math.abs(headLabelCenter(3) - center(row.querySelector('.wr'))),
    deltaCenterDiff: Math.abs(headLabelCenter(4) - center(row.querySelector('.delta'))),
    pickCenterDiff: Math.abs(headLabelCenter(5) - center(row.querySelector('.num'))),
    gamesCenterDiff: Math.abs(headLabelCenter(6) - center(row.querySelector('.games-num'))),
    gamesOk: gamesEls.every((e) => /^\\d{1,3}(,\\d{3})+$/.test(e.innerText.trim())),
    games0: gamesEls[0].innerText.trim(),
    icons,
    bg: [getComputedStyle(rows[0]).backgroundColor, getComputedStyle(rows[1]).backgroundColor],
    border: [parseFloat(rc.borderBottomWidth), parseFloat(hc.borderBottomWidth)],
    sideBorders: [rc.borderLeftWidth, rc.borderRightWidth, hc.borderLeftWidth, hc.borderRightWidth].map(parseFloat),
  }
})()`)
const acw = augSpec.cols
checkTrue('海克斯排行 8 列：排名 / 海克斯 / 品质 / 胜率 / 胜率变化 / 登场率 / 场次 / 箭头', JSON.stringify(augSpec.headTexts) === JSON.stringify(['排名', '海克斯', '品质', '胜率', '胜率变化', '登场率', '场次', '']) && augSpec.cols.length === 8, JSON.stringify(augSpec.headTexts))
checkTrue('海克斯排行同网格列宽：48 / 海克斯 408 / 品质 64 / 84 / 96 / 84 / 96 / 24，间距 12', augSpec.sameGrid && augSpec.gap === '12px' && acw[0] === 48 && acw[1] > 300 && acw[2] === 64 && acw[3] === 84 && acw[4] === 96 && acw[5] === 84 && acw[6] === 96 && acw[7] === 24, JSON.stringify(acw.map((n) => Math.round(n))))
checkTrue('海克斯排行表头与行逐列对齐（列边缘 ≤0.5px）', augSpec.edgeDiff <= 0.5, String(augSpec.edgeDiff))
checkTrue('海克斯对齐：海克斯左对齐；排名 / 品质 / 胜率 / 变化 / 登场率 / 场次居中（表头与数值中心 ≤0.5px）', augSpec.rankCenterDiff <= 0.5 && augSpec.nameLeftDiff <= 0.5 && augSpec.qualityCenterDiff <= 0.5 && augSpec.wrCenterDiff <= 0.5 && augSpec.deltaCenterDiff <= 0.5 && augSpec.pickCenterDiff <= 0.5 && augSpec.gamesCenterDiff <= 0.5, JSON.stringify({ rank: augSpec.rankCenterDiff, name: augSpec.nameLeftDiff, quality: augSpec.qualityCenterDiff, wr: augSpec.wrCenterDiff, delta: augSpec.deltaCenterDiff, pick: augSpec.pickCenterDiff, games: augSpec.gamesCenterDiff }))
checkTrue('海克斯排行行高 52 / 表头 40；无斑马纹无竖线；场次千分位（首行 = ' + fmtInt(topAugRow.games) + '）', augSpec.rowH === 52 && augSpec.headH === 40 && augSpec.bg[0] === augSpec.bg[1] && augSpec.bg[0] === 'rgba(0, 0, 0, 0)' && augSpec.border[0] >= 1 && augSpec.border[1] >= 1 && augSpec.sideBorders.every((w) => w === 0) && augSpec.gamesOk && augSpec.games0 === fmtInt(topAugRow.games), JSON.stringify({ rowH: augSpec.rowH, headH: augSpec.headH, games: augSpec.games0, side: augSpec.sideBorders }))
checkTrue('海克斯排行排序图标：4 个可排序列、绝对定位；当前列（胜率变化）常显，其余隐藏', augSpec.icons.length === 4 && augSpec.icons.every((x) => x.pos === 'absolute') && augSpec.icons[1].active && augSpec.icons[1].op === 1 && augSpec.icons.filter((x, i) => i !== 1).every((x) => x.op === 0), JSON.stringify(augSpec.icons))
await clickText('.ranking-view', '.seg-btn', '场次')
await sleep(300)
check(`海克斯按场次降序首位 ${topGamesAug.name}`, await evaluate(`(() => { const r = document.querySelector('.ranking-view .rank-row'); return [r.querySelector('.name').innerText, r.querySelector('.games-num').innerText] })()`), [topGamesAug.name, fmtInt(topGamesAug.games)])
await clickText('.ranking-view', '.seg-btn', '胜率变化')
await sleep(300)
const pillAug = await evaluate(`(() => { const p = document.querySelector('.tab-pill').getBoundingClientRect(); const a = document.querySelector('.tab.is-active').getBoundingClientRect(); return [Math.abs(p.left - a.left), Math.abs(p.width - a.width)] })()`)
checkTrue('切到海克斯排行后标签胶囊滑到新标签（±1px）', pillAug.every((d) => d <= 1), JSON.stringify(pillAug))

const deltaInfo = await evaluate(`(() => {
  const rows = [...document.querySelectorAll('.ranking-view .rank-row')]
  let pos = 0, neg = 0, wrong = 0
  const colors = {}
  for (const r of rows) {
    const el = r.querySelector('.delta')
    const v = parseFloat(el.innerText)
    const c = el.className
    const isPos = /(^|\\s)is-pos(\\s|$)/.test(c)
    const isNeg = /(^|\\s)is-neg(\\s|$)/.test(c)
    if (v > 0) { pos++; colors.pos = getComputedStyle(el).color; if (!isPos) wrong++ }
    else if (v < 0) { neg++; colors.neg = getComputedStyle(el).color; if (!isNeg) wrong++ }
  }
  return { pos, neg, wrong, colors }
})()`)
checkTrue('胜率变化正负着色：正为绿/负为红且与符号一致', deltaInfo.wrong === 0 && deltaInfo.pos > 0 && deltaInfo.neg > 0 && deltaInfo.colors.pos !== deltaInfo.colors.neg, JSON.stringify(deltaInfo))

await evaluate(`(document.querySelector('.select-trigger').click(), true)`)
await sleep(180)
check('品质选项', await evaluate(`[...document.querySelectorAll('.select-option')].map((e) => e.innerText.trim())`), ['全部品质', '棱彩', '黄金', '白银', '特殊'])
await evaluate(`(document.querySelectorAll('.select-option')[2].click(), true)`)
await sleep(250)
check(`筛选「黄金」数量 = ${goldN}`, await evaluate(`document.querySelectorAll('.ranking-view .rank-row').length`), goldN)
check('筛选后品质全部为黄金', await evaluate(`[...document.querySelectorAll('.ranking-view .rank-row .quality-pill')].every((e) => e.innerText.trim() === '黄金')`), true)
await evaluate(`(document.querySelector('.select-trigger').click(), true)`)
await sleep(180)
await evaluate(`(document.querySelectorAll('.select-option')[0].click(), true)`)
await sleep(250)
await clickText('.ranking-view', '.seg-btn', '胜率')
await sleep(250)
check('海克斯按胜率降序首位', await evaluate(`(() => { const r = document.querySelector('.rank-row'); return [r.querySelector('.name').innerText, r.querySelector('.wr').innerText] })()`), [topWrAug.name, `${fmt2(topWrAug.wr)}%`])
await clickText('.ranking-view', '.seg-btn', '登场率')
await sleep(250)
check('海克斯按登场率首位', await evaluate(`(() => { const r = document.querySelector('.rank-row'); return [r.querySelector('.name').innerText, r.querySelector('.num').innerText] })()`), [topPickAug.name, `${fmt2(topPickAug.pick)}%`])
await clickText('.ranking-view', '.seg-btn', '胜率变化')
await sleep(250)
await shot('01-augments-light.png')

/* ============ 4. 动效：完整动效 / 跟随系统降级 / 减少动效 ============ */
section('4. 动效（按压 / 数字滚动 / 动效偏好）')
await navTo('设置')
await waitFor(`document.querySelector('.settings-view')`, 5000)
await sleep(500)
check('设置页：主题 2 项 / 强调色 3 项 / 动效 3 项', await evaluate(`[document.querySelectorAll('.theme-option').length, document.querySelectorAll('.accent-option').length, document.querySelectorAll('.motion-btn').length]`), [2, 3, 3])
const motionPill = await evaluate(`(() => {
  const wrap = document.querySelector('.motion-choices')
  const thumb = wrap?.querySelector('.pill-seg-thumb')
  const active = wrap?.querySelector('.motion-btn.is-active')
  if (!wrap || !thumb || !active) return null
  const t = thumb.getBoundingClientRect()
  const a = active.getBoundingClientRect()
  return { fit: [Math.abs(t.left - a.left), Math.abs(t.top - a.top), Math.abs(t.width - a.width)], active: active.innerText.trim(), press: !!wrap.querySelector('.press-btn') }
})()`)
checkTrue('动效三选项为滑动胶囊（默认选中「完整动效」，胶囊贴合 ±1px）', !!motionPill && motionPill.fit.every((d) => d <= 1) && motionPill.active === '完整动效' && !motionPill.press, JSON.stringify(motionPill))
const flatCards = await evaluate(`(() => {
  const t = getComputedStyle(document.querySelector('.theme-option'))
  const a = getComputedStyle(document.querySelector('.accent-option'))
  return { radius: [t.borderRadius, a.borderRadius], border: [t.borderTopWidth, a.borderTopWidth], transition: [t.transitionProperty, a.transitionProperty] }
})()`)
checkTrue('L3 主题卡与强调色卡同款平面描边（圆角 / 边框 / 过渡一致）', flatCards.radius[0] === flatCards.radius[1] && flatCards.border[0] === flatCards.border[1] && flatCards.transition[0] === flatCards.transition[1], JSON.stringify(flatCards))
const settingsText = await evaluate(`document.querySelector('.settings-view').innerText.replace(/\\s+/g, ' ')`)
checkTrue('设置页包含版本 / 统计日期 / 应用版本', [DS.meta.patch, DS.meta.date, `v${PKG_VERSION}`].every((t) => settingsText.includes(t)), settingsText.slice(0, 100))
checkTrue('重复信息已移除（数据来源 / 服务器 / 内容规模 / 技术栈不再出现在设置页）', !['数据来源', '服务器', '内容规模', 'Tauri 2 + Vue 3'].some((t) => settingsText.includes(t)), '来源与规模只在顶栏 / 侧边栏展示')
check('分区导航 4 项：外观 / 数据 / 桌面 / 关于', await evaluate(`[...document.querySelectorAll('.sec-pill')].map((b) => b.innerText.trim())`), ['外观', '数据', '桌面', '关于'])
check('设置页分区结构：外观 / 数据更新 / 桌面体验 / 关于', await evaluate(`[...document.querySelectorAll('.settings-section > .sec-head h2')].map((h) => h.innerText)`), ['外观', '数据更新', '桌面体验', '关于'])

// 设置页新布局：左侧固定导航 + 右侧连续滚动；导航为纯樱粉滑动块
const settingsLayout = await evaluate(`(() => {
  const layout = getComputedStyle(document.querySelector('.settings-layout'))
  const nav = document.querySelector('.settings-nav')
  const navCs = getComputedStyle(document.querySelector('.settings-nav'))
  const pill = document.querySelector('.sec-nav-pill')
  const pillCs = getComputedStyle(pill)
  const active = document.querySelector('.sec-pill.is-active')
  const activeCs = getComputedStyle(active)
  const ids = [...document.querySelectorAll('.settings-section')].map((s) => s.id)
  return {
    cols: layout.gridTemplateColumns.split(' ').length,
    sticky: navCs.position,
    navW: Math.round(nav.getBoundingClientRect().width),
    pill: { bg: pillCs.backgroundColor, image: pillCs.backgroundImage, shadow: pillCs.boxShadow },
    active: { color: activeCs.color, h: Math.round(active.getBoundingClientRect().height), font: activeCs.fontSize },
    ids,
  }
})()`)
checkTrue(
  '设置页两栏布局（左侧固定导航 sticky、右侧连续分区、无大卡片套小卡）',
  settingsLayout.cols === 2 && settingsLayout.sticky === 'sticky' && settingsLayout.navW === 172 &&
    settingsLayout.ids.join(',') === 'sec-appearance,sec-data,sec-desktop,sec-about',
  JSON.stringify(settingsLayout)
)
checkTrue('设置分区导航为纯樱粉滑块（#EE7093 纯色底无渐变、柔和阴影、白字、高 32、字号 13）', settingsLayout.pill.bg === 'rgb(238, 112, 147)' && settingsLayout.pill.image === 'none' && settingsLayout.pill.shadow !== 'none' && settingsLayout.active.color === 'rgb(255, 255, 255)' && settingsLayout.active.h === 32 && settingsLayout.active.font === '13px', JSON.stringify({ pill: settingsLayout.pill, active: settingsLayout.active }))

// 主题预览：真实小界面示意（侧栏 + 顶栏 + 三张卡片缩略）
const previewInfo = await evaluate(`(() => {
  const p = document.querySelector('.theme-option .theme-preview')
  return {
    side: !!p.querySelector('.tp-side .tp-logo'),
    navs: p.querySelectorAll('.tp-side .tp-nav').length,
    top: !!p.querySelector('.tp-main .tp-top .tp-search'),
    cards: p.querySelectorAll('.tp-cards .tp-card').length,
    h: Math.round(p.getBoundingClientRect().height),
  }
})()`)
checkTrue('主题预览为真实小界面示意（侧栏 / 顶栏 / 3 张卡片缩略，高度 ≤ 50）', previewInfo.side && previewInfo.navs >= 3 && previewInfo.top && previewInfo.cards === 3 && previewInfo.h <= 50, JSON.stringify(previewInfo))

// 主题卡与强调色卡同宽同高、选中态统一（1.5px 主色描边 + 3px ring + 勾选徽标）
const choiceCards = await evaluate(`(() => {
  const t = [...document.querySelectorAll('.theme-option')].map((e) => e.getBoundingClientRect())
  const a = [...document.querySelectorAll('.accent-option')].map((e) => e.getBoundingClientRect())
  const act = document.querySelector('.choice-card.is-active')
  const cs = getComputedStyle(act)
  const check = act.querySelector('.choice-check')
  return {
    tw: Math.round(t[0].width), aw: Math.round(a[0].width),
    th: Math.round(t[0].height), ah: Math.round(a[0].height),
    border: cs.borderTopWidth, borderColor: cs.borderTopColor,
    ring: cs.boxShadow,
    checkOpacity: getComputedStyle(check).opacity,
    checkBg: getComputedStyle(check).backgroundColor,
  }
})()`)
checkTrue(
  '主题卡与强调色卡同宽同高（±0px）且选中态统一（主色 #EE7093 细描边 + 3px ring + 主色勾选徽标）',
  choiceCards.tw === choiceCards.aw && choiceCards.th === choiceCards.ah && parseFloat(choiceCards.border) >= 1 && parseFloat(choiceCards.border) <= 1.5 &&
    choiceCards.borderColor === 'rgb(238, 112, 147)' && choiceCards.ring.includes('3px') && choiceCards.checkOpacity === '1' && choiceCards.checkBg === 'rgb(238, 112, 147)',
  JSON.stringify(choiceCards)
)

// 动效三选项：紧凑分段（不横贯整宽）+ 一行说明
const motionCompact = await evaluate(`(() => {
  const wrap = document.querySelector('.motion-choices')
  const parent = wrap.parentElement
  return { wrapW: Math.round(wrap.getBoundingClientRect().width), parentW: Math.round(parent.getBoundingClientRect().width), hint: document.querySelector('.motion-hint')?.innerText.trim() }
})()`)
checkTrue('动效三选项为紧凑分段（不占满整宽）+ 精简一行说明', motionCompact.wrapW < motionCompact.parentW * 0.6 && !!motionCompact.hint && motionCompact.hint.length <= 46, JSON.stringify(motionCompact))

// 数据更新：当前版本 / 最新版本 / 状态 / 按钮同一行；暂停抓取保持
const dataRow = await evaluate(`(() => {
  const row = document.querySelector('.data-row')
  const items = ['.data-ver', '.data-ver', '.status-tag', '.data-actions'].map((sel, i) => row.querySelectorAll(sel)[i === 0 ? 0 : sel === '.data-ver' ? 1 : 0])
  const ys = items.map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2))
  const text = document.querySelector('.update-card').innerText.replace(/\\s+/g, ' ')
  const btns = [...document.querySelectorAll('.update-card .update-btn')]
  return {
    textHasPause: text.includes('已暂停抓取'),
    btnDisabled: btns.every((b) => b.disabled),
    rowCenters: ys,
    rowSpread: Math.max(...ys) - Math.min(...ys),
    verCount: row.querySelectorAll('.data-ver').length,
    hasStatus: !!row.querySelector('.status-tag'),
    hasActions: !!row.querySelector('.data-actions'),
  }
})()`)
checkTrue('数据更新一行说清（当前版本 / 最新版本 / 状态 / 按钮同一行，按钮禁用，101 抓取保持暂停）', dataRow.verCount === 2 && dataRow.hasStatus && dataRow.hasActions && dataRow.rowSpread <= 26 && dataRow.textHasPause && dataRow.btnDisabled, JSON.stringify(dataRow))

// 滚动联动高亮：滚到「数据」分区，导航自动高亮「数据」
await evaluate(`(() => { const cont = document.querySelector('.settings-view'); const el = document.getElementById('sec-data'); cont.scrollTop = el.getBoundingClientRect().top - cont.getBoundingClientRect().top + cont.scrollTop + 20; cont.dispatchEvent(new Event('scroll')); return true })()`)
await sleep(450)
checkTrue('设置页滚动联动高亮（滚到数据分区 → 左侧「数据」点亮）', await evaluate(`document.querySelector('.sec-pill.is-active')?.innerText.trim()`), '数据')
await evaluate(`(() => { const cont = document.querySelector('.settings-view'); cont.scrollTop = 0; cont.dispatchEvent(new Event('scroll')); return true })()`)
await sleep(450)

checkTrue('数据更新卡片：版本对比 + 上次更新记录 + 检查更新按钮', await evaluate(`(() => { const t = document.querySelector('.update-card').innerText; return t.includes(${JSON.stringify(DS.meta.patch)}) && t.includes(${JSON.stringify(DS.meta.date)}) && t.includes('上次更新记录') && !!document.querySelector('.update-card .update-btn') })()`))
checkTrue('桌面体验卡片显示默认快捷键 Ctrl+Alt+H 与托盘开关', await evaluate(`(() => { const c = document.querySelector('.desktop-card'); return !!c.querySelector('.switch[role="switch"]') && c.innerText.includes('Ctrl') && c.innerText.includes('Alt') && c.innerText.includes('H') && c.innerText.includes('修改') })()`))
checkTrue('关于卡片：应用版本 + 检查应用更新 + 查看更新日志', await evaluate(`(() => { const c = document.querySelector('.about-card'); return c.innerText.includes('v' + ${JSON.stringify(PKG_VERSION)}) && [...c.querySelectorAll('.about-btn')].some((b) => b.innerText.includes('检查应用更新')) && [...c.querySelectorAll('.about-btn')].some((b) => b.innerText.includes('查看更新日志')) })()`))
// 分区导航：点击平滑跳转，滚动高亮跟随
await evaluate(`(() => { [...document.querySelectorAll('.sec-pill')].find((b) => b.innerText.trim() === '关于').click(); return true })()`)
await sleep(1000)
checkTrue('点「关于」滚动到底部且导航高亮跟随', await evaluate(`(() => { const m = document.querySelector('.settings-view'); return document.querySelector('.sec-pill.is-active')?.innerText.trim() === '关于' && m.scrollTop > 300 })()`))
// 更新日志弹窗
await evaluate(`(() => { [...document.querySelectorAll('.about-btn')].find((b) => b.innerText.includes('查看更新日志')).click(); return true })()`)
await waitFor(`!!document.querySelector('.changelog-panel')`, 3000)
checkTrue('更新日志弹窗：当前版本高亮、条目完整', await evaluate(`(() => { const cur = [...document.querySelectorAll('.changelog-entry')].find((e) => e.classList.contains('is-current')); return !!cur && cur.innerText.includes('v' + ${JSON.stringify(PKG_VERSION)}) && document.querySelectorAll('.changelog-items li').length >= 10 })()`))
await evaluate(`(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true })); return true })()`)
await sleep(350)
check('Esc 关闭更新日志弹窗', await evaluate(`!document.querySelector('.changelog-overlay')`), true)
await evaluate(`(() => { [...document.querySelectorAll('.sec-pill')].find((b) => b.innerText.trim() === '外观').click(); return true })()`)
await sleep(900)

await clickText('.settings-view', '.motion-btn', '完整动效')
await sleep(250)
check('选「完整动效」：data-motion=full 且写入 localStorage', await evaluate(`[document.documentElement.dataset.motion, localStorage.getItem('hexarchive.motion')]`), ['full', 'full'])
await navTo('强度排行')
await waitFor(`document.querySelector('.ranking-view .rank-row')`, 5000)
await sleep(650)
const fullDurs = await evaluate(`getComputedStyle(document.querySelector('.ranking-view .rank-row')).transitionDuration.split(',').map((s) => parseFloat(s))`)
checkTrue('完整动效下排行行动画时长 > 0（0.15~0.35s 区间内的过渡）', fullDurs.some((d) => d >= 0.05 && d <= 0.4), JSON.stringify(fullDurs))

// 排序分段：滑动胶囊在点击后跟随激活项（位置 / 宽度重新贴合），排序同时生效
await clickText('.ranking-view', '.seg-btn', '胜率')
await sleep(450)
const segAfter = await evaluate(`(() => {
  const seg = document.querySelector('.ranking-view .segmented')
  const thumb = seg?.querySelector('.pill-seg-thumb')
  const active = seg?.querySelector('.seg-btn.is-active')
  if (!seg || !thumb || !active) return null
  const t = thumb.getBoundingClientRect()
  const a = active.getBoundingClientRect()
  return { fit: [Math.abs(t.left - a.left), Math.abs(t.top - a.top), Math.abs(t.width - a.width)], active: active.innerText.trim(), first: document.querySelector('.rank-row .name')?.innerText }
})()`)
check(`点排序「胜率」：胶囊跟随且排序生效（海克斯首位 ${topWrAug.name}）`, [segAfter?.active, segAfter?.first, segAfter ? segAfter.fit.every((d) => d <= 1) : false], ['胜率', topWrAug.name, true])
await clickText('.ranking-view', '.seg-btn', '胜率变化')
await sleep(350)
check('切回「胜率变化」', await evaluate(`[...document.querySelectorAll('.seg-btn')].find((b) => b.classList.contains('is-active'))?.innerText.trim()`), '胜率变化')

// 去倾斜：排行行悬停不再有 3D 倾斜 / 指针高光
const tiltFree = await evaluate(`(async () => {
  const row = document.querySelectorAll('.ranking-view .rank-row')[3]
  const r = row.getBoundingClientRect()
  row.dispatchEvent(new PointerEvent('pointerenter', { clientX: r.left + r.width * 0.8, clientY: r.top + r.height * 0.3 }))
  row.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * 0.8, clientY: r.top + r.height * 0.3 }))
  await new Promise((res) => setTimeout(res, 120))
  const cs = getComputedStyle(row)
  return { transform: cs.transform, cls: row.classList.contains('is-tilting'), rx: row.style.getPropertyValue('--tilt-rx'), mx: row.style.getPropertyValue('--mx') }
})()`)
const flat3d = (t) => t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'
checkTrue('排行行已移除 3D 倾斜与指针高光（无透视变换 / 无 is-tilting / 无 --tilt-rx）', flat3d(tiltFree.transform) && !tiltFree.cls && tiltFree.rx === '' && tiltFree.mx === '', JSON.stringify(tiltFree))

// 标签胶囊：切换后逐帧采样，应出现中间位置；最终贴合目标，切回后回位
const pillMove = await evaluate(`(async () => {
  const pill = document.querySelector('.tab-pill')
  const tabs = [...document.querySelectorAll('.tab')]
  const active = tabs.findIndex((t) => t.classList.contains('is-active'))
  const other = active === 0 ? 1 : 0
  const from = tabs[active].getBoundingClientRect().left
  const to = tabs[other].getBoundingClientRect().left
  const dur = getComputedStyle(pill).transitionDuration
  tabs[other].click()
  const samples = []
  const t0 = performance.now()
  while (performance.now() - t0 < 950) {
    await new Promise((res) => setTimeout(res, 14))
    samples.push(pill.getBoundingClientRect().left)
  }
  const end = pill.getBoundingClientRect().left
  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  const between = samples.filter((x) => x > lo + 1 && x < hi - 1)
  tabs[active].click()
  await new Promise((res) => setTimeout(res, 800))
  return { active, from, to, end, back: pill.getBoundingClientRect().left, dur, samples: samples.length, betweenN: between.length, between: between.slice(0, 5).map((v) => Math.round(v)) }
})()`)
checkTrue('标签胶囊弹性滑动（采样到中间帧，最终贴合目标并回位）', pillMove.from !== pillMove.to && pillMove.betweenN > 0 && Math.abs(pillMove.end - pillMove.to) <= 1 && Math.abs(pillMove.back - pillMove.from) <= 1, JSON.stringify(pillMove))
checkTrue('标签胶囊过渡 280ms 弹性曲线', pillMove.dur.split(',')[0].trim() === '0.28s', pillMove.dur)

/* ============ 5. 英雄详情 ============ */
section('5. 英雄详情（从行点击进入）')
await sleep(300)
const tabNow = await evaluate(`[...document.querySelectorAll('.tab')].findIndex((t) => t.classList.contains('is-active'))`)
if (tabNow !== 0) {
  await evaluate(`(document.querySelectorAll('.tab')[0].click(), true)`)
  await sleep(700)
}
await evaluate(`(document.querySelectorAll('.ranking-view .rank-row')[2].click(), true)`)
const heroOk = await waitFor(`document.querySelector('.hero-detail') && document.querySelectorAll('.hero-detail .pair-row').length > 0`, 8000)
checkTrue('点击英雄行进入详情并加载推荐海克斯', heroOk)
await sleep(350)
check(`英雄详情标题 = ${secondHero.name}`, await evaluate(`document.querySelector('.hero-detail h1')?.innerText.trim()`), secondHero.name)
const heroHeadText = await evaluate(`document.querySelector('.hero-detail').innerText.replace(/\\s+/g, ' ')`)
checkTrue('英雄头部统计：胜率 / 登场率 / 对局数 / 英雄排名 第 3 名', ['胜率', '登场率', '对局数', '英雄排名', '第 3 名', `${fmt2(secondHero.wr)}%`].every((t) => heroHeadText.includes(t)), '')
const heroTitles = await evaluate(`[...document.querySelectorAll('.hero-detail h2, .hero-detail h3')].map((e) => e.innerText.trim()).filter((t) => t.length < 12)`)
checkTrue('区块齐全：核心三件套 / 鞋子 / 单件装备 / 出门装备 / 技能加点 / 召唤师技能 / 推荐海克斯', ['核心三件套', '鞋子', '单件装备', '出门装备', '技能加点', '召唤师技能', '推荐海克斯'].every((t) => heroTitles.includes(t)), JSON.stringify(heroTitles))
check('技能加点每套 15 步', await evaluate(`[...document.querySelectorAll('.hero-detail .sk-seq')].slice(0, 2).map((el) => el.children.length)`), [15, 15])
const coreFirst = await evaluate(`(() => { const s = document.querySelector('.hero-detail .build-section'); return { title: s.querySelector('h3').innerText.trim(), rows: [...s.querySelectorAll('.bs-row')].slice(0, 2).map((r) => r.querySelector('.bs-copy')?.innerText.replace(/\\s+/g, ' ').trim()) } })()`)
checkTrue('核心三件套按登场率列出（含组合名称与胜率）', coreFirst.title === '核心三件套' && coreFirst.rows.length === 2 && coreFirst.rows.every((t) => t && t.includes('胜率')), JSON.stringify(coreFirst.rows))
await shot('02-hero-light-top.png')

await clickText('.hero-detail', '.qf-btn', '棱彩')
await sleep(450)
const qfPill = await evaluate(`(() => {
  const wrap = document.querySelector('.hero-detail .quality-filter')
  const thumb = wrap?.querySelector('.pill-seg-thumb')
  const active = wrap?.querySelector('.qf-btn.is-active')
  if (!wrap || !thumb || !active) return null
  const t = thumb.getBoundingClientRect()
  const a = active.getBoundingClientRect()
  return { fit: [Math.abs(t.left - a.left), Math.abs(t.top - a.top), Math.abs(t.width - a.width)], active: active.innerText.trim(), press: !!wrap.querySelector('.press-btn') }
})()`)
checkTrue('品质筛选为滑动胶囊（点「棱彩」后胶囊贴合 ±1px，无 3D 按压壳）', !!qfPill && qfPill.fit.every((d) => d <= 1) && qfPill.active === '棱彩' && !qfPill.press, JSON.stringify(qfPill))
const prismRows = await evaluate(`(() => { const rows = [...document.querySelectorAll('.hero-detail .pair-row')]; return { n: rows.length, all: rows.every((r) => r.querySelector('.quality-pill')?.innerText.trim() === '棱彩') } })()`)
checkTrue('推荐海克斯按品质筛选（棱彩）生效', prismRows.n > 0 && prismRows.all, JSON.stringify(prismRows))
await clickText('.hero-detail', '.qf-btn', '全部')
await sleep(350)
await evaluate(`(() => { const s = document.querySelector('.hero-detail'); s.scrollTop = s.scrollHeight; return true })()`)
await sleep(500)
await shot('03-hero-light-bottom.png')
await evaluate(`(() => { const s = document.querySelector('.hero-detail'); s.scrollTop = 0; return true })()`)
await sleep(200)

/* ============ 6. 海克斯详情 ============ */
section('6. 海克斯详情（从推荐列表进入）')
const recAugName = await evaluate(`document.querySelector('.hero-detail .pair-row .p-name')?.innerText.trim()`)
await evaluate(`(document.querySelector('.hero-detail .pair-row').click(), true)`)
const augOk = await waitFor(`document.querySelector('.augment-detail') && document.querySelectorAll('.augment-detail .pair-row').length > 0`, 8000)
checkTrue('点击推荐海克斯行进入海克斯详情', augOk)
await sleep(350)
check('海克斯详情标题与所点行一致', await evaluate(`document.querySelector('.augment-detail h1')?.innerText.trim()`), recAugName)
const augHead = await evaluate(`document.querySelector('.augment-detail').innerText.replace(/\\s+/g, ' ')`)
checkTrue('海克斯头部：品质 / 排名 / 胜率 / 胜率变化 / 登场率 / 对局数', ['海克斯排名', '胜率', '胜率变化', '登场率', '对局数', '适配英雄'].every((t) => augHead.includes(t)), '')

// 立体按压按钮（PressButton）：海克斯详情「查看玩法攻略」CTA（多层阴影、悬停下沉 1px、按住 2px，松开点击生效）
const pressBtn = await evaluate(`(() => {
  const b = document.querySelector('.augment-detail .guide-cta')
  if (!b) return null
  const f = b.querySelector('.press-face')
  if (!f) return null
  const cs = getComputedStyle(f)
  const r = b.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, cls: b.className, shadow: cs.boxShadow, layers: (cs.boxShadow.match(/px/g) || []).length }
})()`)
checkTrue('立体按压按钮存在（PressButton 多层阴影）', !!pressBtn && pressBtn.cls.includes('press-btn') && pressBtn.layers >= 4 && pressBtn.shadow !== 'none', pressBtn ? pressBtn.cls + ' | ' + pressBtn.shadow.slice(0, 80) : 'not found')
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pressBtn.x, y: pressBtn.y, button: 'none' })
await sleep(320)
const hoverState = await evaluate(`(() => { const f = document.querySelector('.augment-detail .guide-cta .press-face'); const cs = getComputedStyle(f); return [cs.transform, cs.transitionDuration] })()`)
check('悬停时按钮面下沉 1px（过渡 140ms）', hoverState, ['matrix(1, 0, 0, 1, 0, 1)', '0.14s, 0.14s, 0.14s, 0.14s, 0.14s'])
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pressBtn.x, y: pressBtn.y, button: 'left', clickCount: 1 })
await sleep(280)
check('按住时按钮面下沉 2px', await evaluate(`getComputedStyle(document.querySelector('.augment-detail .guide-cta .press-face')).transform`), 'matrix(1, 0, 0, 1, 0, 2)')
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pressBtn.x, y: pressBtn.y, button: 'left', clickCount: 1 })
const guideJump = await waitFor(`document.querySelector('.guide-detail h1')?.innerText.trim() === ${JSON.stringify(recAugName)}`, 7000)
await sleep(500)
checkTrue(`松开后点击生效：跳转到「${recAugName}」玩法攻略详情`, guideJump, await evaluate(`document.querySelector('.guide-detail h1')?.innerText.trim() || ''`))
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 90, y: 600, button: 'none' })
await pressEsc()
await waitFor(`document.querySelector('.augment-detail h1')?.innerText.trim() === ${JSON.stringify(recAugName)}`, 7000)
await sleep(400)
check('Esc 从玩法攻略返回原海克斯详情', await evaluate(`document.querySelector('.augment-detail h1')?.innerText.trim()`), recAugName)

const pairSorted = await evaluate(`(() => { const rows = [...document.querySelectorAll('.augment-detail .pair-row')]; const wrs = rows.map((r) => parseFloat(r.querySelector('.wr').innerText)); return { n: rows.length, sorted: wrs.every((v, i) => i === 0 || wrs[i - 1] >= v) } })()`)
checkTrue('适配英雄按搭配胜率降序', pairSorted.n > 0 && pairSorted.sorted, JSON.stringify(pairSorted))
await setInput('.hero-search input', '亚索')
await sleep(350)
check('海克斯详情内搜索「亚索」', await evaluate(`(() => { const rows = [...document.querySelectorAll('.augment-detail .pair-row')]; return { n: rows.length, first: rows[0]?.querySelector('.hero-cell')?.innerText.replace(/\\s+/g, ' ').trim() } })()`), { n: 1, first: '亚索 疾风剑豪' })
await shot('04-augment-light.png')
await setInput('.hero-search input', '')
await sleep(300)
await pressEsc()
await sleep(600)
check('Esc 从海克斯详情返回英雄详情', await evaluate(`[!!document.querySelector('.hero-detail'), document.querySelector('.hero-detail h1')?.innerText.trim()]`), [true, secondHero.name])
await pressEsc()
await sleep(650)
check('Esc 从英雄详情返回排行页', await evaluate(`[!!document.querySelector('.ranking-view'), document.querySelectorAll('.ranking-view .rank-row').length, document.querySelector('.tab.is-active')?.innerText.trim()]`), [true, HERO_N, '英雄排行'])
check('返回排行页后不残留「上次查看」选中高亮', await evaluate(`document.querySelectorAll('.ranking-view .rank-row.is-selected').length`), 0)

/* ============ 7. 攻略（列表 / 详情 / 特殊玩法 chip / 跨页跳转） ============ */
section('7. 攻略列表与详情')
await navTo('攻略')
await waitFor(`document.querySelectorAll('.guide-card').length === 13`, 6000)
await sleep(550)
check('攻略卡片 13 篇 / 4 个分组', await evaluate(`[document.querySelectorAll('.guide-card').length, document.querySelectorAll('.guide-group').length]`), [13, 4])
checkTrue('攻略卡片已移除 3D 倾斜（无 tilt-card 类、无透视变换）', await evaluate(`(() => { const c = document.querySelector('.guide-card'); const t = getComputedStyle(c).transform; return !!c && !c.classList.contains('tilt-card') && (t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)') })()`), true)
checkTrue('攻略分组齐全（技能循环 / 属性转换 / 形态改变 / 伤害结构）', await evaluate(`(() => { const t = document.querySelector('.guides-view').innerText; return ['技能循环', '属性转换', '形态改变', '伤害结构'].every((k) => t.includes(k)) })()`))
await shot('05-guides-light.png')
const firstGuideName = await evaluate(`document.querySelector('.guide-card .card-name').innerText.trim()`)
await evaluate(`(document.querySelector('.guide-card').click(), true)`)
await waitFor(`document.querySelector('.guide-detail') && document.querySelectorAll('.guide-detail .fit-row').length > 0 && document.querySelector('.guide-detail .hero-head')`, 8000)
await sleep(650)
check('攻略详情标题 = 所点卡片', await evaluate(`document.querySelector('.guide-detail h1')?.innerText.trim()`), firstGuideName)
const guideText = await evaluate(`document.querySelector('.guide-detail').innerText.replace(/\\s+/g, ' ')`)
checkTrue('攻略详情标注「整体加点 / 出装 · 未按海克斯区分」口径', guideText.includes('未按海克斯区分') && guideText.includes('整体加点') && guideText.includes('海克斯排名'))
await shot('06-guide-detail-light.png')
await evaluate(`(document.querySelectorAll('.guide-detail .fit-select')[2].click(), true)`)
await sleep(700)
const pickedHero = await evaluate(`document.querySelector('.guide-detail .fit-row.is-selected .fit-copy strong')?.innerText.trim()`)
check('攻略详情点击适配英雄切换右侧英雄卡', await evaluate(`document.querySelector('.guide-detail .hero-head .hero-copy strong')?.innerText.trim()`), pickedHero)
await evaluate(`(document.querySelector('.guide-detail .hero-link').click(), true)`)
await waitFor(`document.querySelector('.hero-detail') && document.querySelectorAll('.hero-detail .pair-row').length > 0`, 8000)
await sleep(350)
check('攻略详情「查看英雄详情」跳到对应英雄', await evaluate(`document.querySelector('.hero-detail h1')?.innerText.trim()`), pickedHero)
await pressEsc()
await waitFor(`document.querySelector('.guide-detail') && document.querySelectorAll('.guide-detail .fit-row').length > 0`, 7000)
await sleep(300)
check('Esc 从英雄详情回到原攻略', await evaluate(`document.querySelector('.guide-detail h1')?.innerText.trim()`), firstGuideName)
await pressEsc()
await sleep(650)
check('Esc 从攻略详情回到攻略列表', await evaluate(`[!!document.querySelector('.guides-view'), document.querySelectorAll('.guide-card').length]`), [true, 13])

section('7b. 英雄详情 → 特殊玩法攻略 → 返回')
await navTo('强度排行')
await waitFor(`document.querySelectorAll('.ranking-view .rank-row').length > 0`, 6000)
await sleep(500)
await evaluate(`(document.querySelectorAll('.ranking-view .rank-row')[0].click(), true)`)
await waitFor(`document.querySelector('.hero-detail') && document.querySelectorAll('.hero-detail .pair-row').length > 0`, 8000)
await sleep(300)
const chipCount = await evaluate(`document.querySelectorAll('.hero-detail .guide-chip').length`)
check(`亚索英雄详情显示 ${yasuoGuideCount} 个「特殊玩法」入口`, chipCount, yasuoGuideCount)
const chipName = await evaluate(`document.querySelector('.hero-detail .guide-chip').innerText.trim()`)
await evaluate(`(document.querySelector('.hero-detail .guide-chip').click(), true)`)
await waitFor(`document.querySelector('.guide-detail') && document.querySelectorAll('.guide-detail .fit-row').length > 0`, 8000)
await sleep(400)
check('点击特殊玩法 chip 进入对应攻略', await evaluate(`document.querySelector('.guide-detail h1')?.innerText.trim()`), chipName)
await pressEsc()
await sleep(650)
check('Esc 返回英雄详情（亚索）', await evaluate(`[!!document.querySelector('.hero-detail'), document.querySelector('.hero-detail h1')?.innerText.trim()]`), [true, '亚索'])
await pressEsc()
await sleep(650)

/* ============ 8. 设置：外观 / 强调色 / 动效 / 持久化 / 全局搜索 ============ */
section('8. 设置页与持久化')
await navTo('设置')
await waitFor(`document.querySelector('.settings-view')`, 5000)
await sleep(500)
await clickText('.settings-view', '.theme-option', '深色')
await sleep(650)
check('点「深色」主题：data-theme=dark 并写入 localStorage', await evaluate(`[document.documentElement.dataset.theme, localStorage.getItem('hexarchive.theme')]`), ['dark', 'dark'])
const darkLightPreview = await evaluate(`(() => {
  const p = document.querySelector('.theme-option:not(.is-active) .theme-preview.light')
  return p ? getComputedStyle(p).filter : ''
})()`)
checkTrue('深色设置页里未选中的浅色预览已降亮（filter brightness）', darkLightPreview.includes('brightness'), darkLightPreview)
await clickText('.settings-view', '.accent-option', '莓紫')
await sleep(350)
check('点「莓紫」强调色：data-accent=violet 并写入 localStorage', await evaluate(`[document.documentElement.dataset.accent, localStorage.getItem('hexarchive.accent'), getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()]`), ['violet', 'violet', '#9370d8'])
check('强调色同时作用于组件令牌（--glow-1 随强调色变化）', await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--glow-1').trim()`).then((v) => v.length > 0), true)
const violetFollow = await evaluate(`(() => {
  const line = getComputedStyle(document.querySelector('.theme-preview.light .tp-logo')).backgroundColor
  const label = document.querySelector('.theme-option').innerText.replace(/\\s+/g, ' ').trim()
  const probe = (v) => { const d = document.createElement('span'); d.style.cssText = 'position:absolute;visibility:hidden;color:' + (v.startsWith('--') ? 'var(' + v + ')' : v); document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c }
  const parse = (c) => c.match(/[0-9.]+/g).slice(0, 3).map(Number)
  const lum = (c) => { const [r, g, b] = parse(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2)) }
  return { line, label, darkText3: ratio(probe('--text-3'), probe('--bg-surface')) }
})()`)
check('莓紫强调色下：主题预览强调色与「浅色 · 莓紫」标签跟随强调色', [violetFollow.line, violetFollow.label.includes('浅色 · 莓紫')], ['rgb(147, 112, 216)', true])
checkTrue('深色三级文字对比度 ≥ 4.5（bg-surface）', violetFollow.darkText3 >= 4.5, JSON.stringify(violetFollow.darkText3))
await clickText('.settings-view', '.motion-btn', '减少动效')
await sleep(200)
check('选「减少动效」：data-motion=reduce', await evaluate(`[document.documentElement.dataset.motion, localStorage.getItem('hexarchive.motion')]`), ['reduce', 'reduce'])
await shot('07-settings-dark-violet.png')

// 刷新后持久化（刷新会回到默认首页，再进排行页测过渡时长）
await send('Page.reload', { ignoreCache: true })
await waitFor(`!!document.querySelector('.home-view h1')`, 12000)
await navTo('强度排行')
await waitFor(`document.querySelectorAll('.ranking-view .rank-row').length === ${HERO_N}`, 12000)
await sleep(600)
check('刷新后恢复：深色 + 莓紫 + 减少动效', await evaluate(`[document.documentElement.dataset.theme, document.documentElement.dataset.accent, document.documentElement.dataset.motion]`), ['dark', 'violet', 'reduce'])
const reducedDurs = await evaluate(`getComputedStyle(document.querySelector('.ranking-view .rank-row')).transitionDuration.split(',').map((s) => parseFloat(s))`)
checkTrue('减少动效下行过渡时长被压到 ~0', reducedDurs.every((d) => d <= 0.001), JSON.stringify(reducedDurs))

// 恢复默认 + 系统降级校验
await navTo('设置')
await waitFor(`document.querySelector('.settings-view')`, 5000)
await sleep(500)
await clickText('.settings-view', '.theme-option', '浅色')
await sleep(650)
await clickText('.settings-view', '.accent-option', '樱粉')
await sleep(350)
await clickText('.settings-view', '.motion-btn', '跟随系统')
await sleep(250)
check('恢复默认：浅色 + 樱粉 + 跟随系统（不写 accent / motion 属性）', await evaluate(`[document.documentElement.dataset.theme, document.documentElement.dataset.accent ?? null, document.documentElement.dataset.motion ?? null, localStorage.getItem('hexarchive.accent'), localStorage.getItem('hexarchive.motion')]`), ['light', null, null, 'pink', null])
const sysReduce = await evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`)
await navTo('强度排行')
await waitFor(`document.querySelectorAll('.ranking-view .rank-row').length > 0`, 6000)
await sleep(500)
const sysDurs = await evaluate(`getComputedStyle(document.querySelector('.ranking-view .rank-row')).transitionDuration.split(',').map((s) => parseFloat(s))`)
if (sysReduce) checkTrue('系统开启「减少动态效果」时默认自动降级（过渡 ≈ 0）', sysDurs.every((d) => d <= 0.001), JSON.stringify(sysDurs))
else checkTrue('系统未开启「减少动态效果」时默认播放动效', sysDurs.some((d) => d > 0.05), JSON.stringify(sysDurs))

// 全局搜索（方案 B）：设置页 Ctrl K 开浮窗 → 输入「派克」→ Enter 打开英雄详情 → Esc 回到设置页
await navTo('设置')
await waitFor(`!!document.querySelector('.settings-view')`, 5000)
await sleep(400)
await evaluate(`(window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })), true)`)
await sleep(300)
await setInput('.search-input', '派克')
await sleep(320)
check('设置页 Ctrl K 呼出搜索「派克」：仅英雄组 1 条', await evaluate(`(() => { const p = document.querySelector('.search-panel'); if (!p) return null; return { groups: [...p.querySelectorAll('.search-group')].map((g) => g.dataset.group), names: [...p.querySelectorAll('.search-result .res-name')].map((e) => e.innerText.trim()) } })()`), { groups: ['heroes'], names: ['派克'] })
await pressKey('Enter')
const pykeJump = await waitFor(`document.querySelector('.hero-detail h1')?.innerText.trim() === '派克'`, 7000)
await sleep(320)
checkTrue('Enter 打开结果：跳转到「派克」英雄详情，浮窗关闭、顶栏搜索按钮恢复', pykeJump && (await evaluate(`!document.querySelector('.search-panel') && !!document.querySelector('.search-trigger')`)))
await pressEsc()
await waitFor(`!!document.querySelector('.settings-view')`, 5000)
await sleep(450)
check('Esc 从派克详情回到设置页', await evaluate(`!!document.querySelector('.settings-view')`), true)

// 控制栏统一：主题切换与最小化 / 最大化 / 关闭都无背景（透明、无边框、无阴影、32×32）
const ctrlBar = await evaluate(`(() => {
  const read = (sel) => [...document.querySelectorAll(sel)].map((el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { bg: cs.backgroundColor, border: parseFloat(cs.borderTopWidth), shadow: cs.boxShadow, w: Math.round(r.width), h: Math.round(r.height), radius: cs.borderRadius } })
  return { win: read('.window-controls .win-btn'), theme: read('.theme-btn'), n: document.querySelectorAll('.window-controls .win-btn').length }
})()`)
checkTrue('控制栏统一无背景：主题切换单按钮 + 窗口控制 3 键，均透明 / 无边框 / 无阴影 / 32×32 / 圆角 10', ctrlBar.n === 3 && ctrlBar.theme.length === 1 && [...ctrlBar.theme, ...ctrlBar.win].every((x) => x.bg === 'rgba(0, 0, 0, 0)' && x.border === 0 && x.shadow === 'none' && x.w === 32 && x.h === 32 && x.radius === '10px'), JSON.stringify(ctrlBar))
const hoverTarget = await evaluate(`(() => { const r = document.querySelector('.theme-btn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hoverTarget.x, y: hoverTarget.y, button: 'none' })
await sleep(240)
const themeHover = await evaluate(`(() => { const cs = getComputedStyle(document.querySelector('.theme-btn')); return [cs.backgroundColor, cs.color] })()`)
check('悬停主题按钮：浅粉 wash 提亮（不改变无边框无阴影规范）', themeHover, ['rgba(238, 112, 147, 0.08)', 'rgb(184, 55, 94)'])
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 600, button: 'none' })
await sleep(140)

/* ============ 8b. 气泡提示（v-tip 指令：事件触发 / 定位夹紧 / 深色兼容前先看浅色） ============ */
section('8b. 气泡提示')
await sleep(160)
const tipInit = await evaluate(`(() => { const t = document.querySelector('.app-tooltip'); return [!!document.querySelector('.theme-btn') && !document.querySelector('.theme-btn').hasAttribute('title'), !!document.querySelector('[data-nav="score"]') && !document.querySelector('[data-nav="score"]').hasAttribute('title'), !!t && getComputedStyle(t).display === 'none'] })()`)
check('原生 title 已替换为气泡提示（主题按钮 / 查分入口无 title 属性），提示层初始隐藏', tipInit, [true, true, true])
await evaluate(`(document.querySelector('.theme-btn').dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })), true)`)
await sleep(340)
const tipShown = await evaluate(`(() => { const t = document.querySelector('.app-tooltip'); const tr = document.querySelector('.theme-btn').getBoundingClientRect(); const r = t.getBoundingClientRect(); const cs = getComputedStyle(t); return { text: t.innerText.trim(), visible: t.classList.contains('is-visible'), pos: cs.position, z: cs.zIndex, bg: cs.backgroundColor, color: cs.color, radius: cs.borderRadius, fs: cs.fontSize, placement: t.dataset.placement, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), trTop: Math.round(tr.top), trBottom: Math.round(tr.bottom), vw: innerWidth, vh: innerHeight, gapBelow: Math.round(r.top - tr.bottom), shadow: cs.boxShadow } })()`)
checkTrue('悬停主题按钮：气泡弹出「切换深色」粉底白字（圆角 8 / 13px / fixed / z=9999）；上方放不下自动翻到下方间距 8px；靠右自动夹紧到视口内 8px', tipShown.text === '切换深色' && tipShown.visible && tipShown.pos === 'fixed' && tipShown.z === '9999' && tipShown.bg === 'rgb(184, 55, 94)' && tipShown.color === 'rgb(255, 255, 255)' && tipShown.radius === '8px' && tipShown.fs === '13px' && tipShown.placement === 'bottom' && tipShown.gapBelow >= 7 && tipShown.gapBelow <= 9 && tipShown.right <= tipShown.vw - 8 && tipShown.left >= 8 && tipShown.shadow !== 'none', JSON.stringify(tipShown))
await evaluate(`(document.querySelector('.theme-btn').dispatchEvent(new MouseEvent('mouseleave', { bubbles: true })), true)`)
await sleep(340)
checkTrue('移出后气泡淡出并隐藏', await evaluate(`!document.querySelector('.app-tooltip').classList.contains('is-visible')`), true)
await evaluate(`(document.querySelector('[data-nav="score"]').dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })), true)`)
await sleep(340)
const tip2 = await evaluate(`(() => { const t = document.querySelector('.app-tooltip'); const tr = document.querySelector('[data-nav="score"]').getBoundingClientRect(); const r = t.getBoundingClientRect(); return { text: t.innerText.trim(), visible: t.classList.contains('is-visible'), placement: t.dataset.placement, maxW: getComputedStyle(t).maxWidth, bottomGap: Math.round(tr.top - r.bottom), withinX: r.left >= 8 && r.right <= innerWidth - 8, withinY: r.top >= 8 } })()`)
checkTrue('悬停侧栏「查分」：长提示「查分 · 在浏览器打开 HexData 海斗查分页」在触发项上方 8px 弹出、限宽 240、不越出视口', tip2.text.includes('HexData') && tip2.visible && tip2.placement === 'top' && tip2.bottomGap === 8 && tip2.maxW === '240px' && tip2.withinX && tip2.withinY, JSON.stringify(tip2))
await evaluate(`(document.querySelector('[data-nav="score"]').dispatchEvent(new MouseEvent('mouseleave', { bubbles: true })), true)`)
await sleep(300)

/* ============ 9. 新页面：资料 / 对局中 / 关于 / 查分入口（工具集入口已移除） ============ */
section('9. 新页面与新增入口')
await navTo('资料')
await waitFor(`!!document.querySelector('.profile-view')`, 5000)
await sleep(450)
const profileInfo = await evaluate(`(() => {
  const v = document.querySelector('.profile-view')
  return {
    head: v.querySelector('h1')?.innerText.trim(),
    favs: v.querySelectorAll('.fav-row').length,
    prefs: v.querySelectorAll('.pref-row').length,
    text: v.innerText.replace(/\\s+/g, ' '),
    navActive: document.querySelector('.nav-item.is-active')?.innerText.trim(),
  }
})()`)
checkTrue('资料页（占位框架）：召唤师资料卡 + 3 位常用英雄 + 4 个海克斯偏好 + 接口预留说明', profileInfo.head === '召唤师资料' && profileInfo.favs === 3 && profileInfo.prefs === 4 && profileInfo.text.includes('占位') && profileInfo.text.includes('clientData.js') && profileInfo.navActive === '资料', JSON.stringify({ head: profileInfo.head, favs: profileInfo.favs, prefs: profileInfo.prefs, nav: profileInfo.navActive }))

await navTo('对局中')
await waitFor(`!!document.querySelector('.live-view') && document.querySelectorAll('.live-row').length === 10`, 5000)
await sleep(450)
const liveInfo = await evaluate(`(() => {
  const v = document.querySelector('.live-view')
  return {
    head: v.querySelector('h1')?.innerText.trim(),
    teams: v.querySelectorAll('.team-panel').length,
    rows: v.querySelectorAll('.live-row').length,
    slots: v.querySelectorAll('.aug-slot').length,
    text: v.innerText.replace(/\\s+/g, ' '),
  }
})()`)
checkTrue('对局中页（静态框架）：双方 2 队 × 5 人 = 10 行 × 3 推荐位 = 30 格', liveInfo.head === '对局中' && liveInfo.teams === 2 && liveInfo.rows === 10 && liveInfo.slots === 30 && liveInfo.text.includes('蓝方') && liveInfo.text.includes('红方'), JSON.stringify({ teams: liveInfo.teams, rows: liveInfo.rows, slots: liveInfo.slots }))

// 工具集入口已从侧栏移除（页面保留代码，暂不入口）；不再做工具集页面导航测试
checkTrue('工具集入口已移除（侧栏无 tools 项）', await evaluate(`!document.querySelector('[data-nav="tools"]')`), true)

// 查分入口：侧边栏可见可点（外部链接，不触发真实打开）
const scoreNav = await evaluate(`(() => { const b = document.querySelector('[data-nav="score"]'); return b ? { disabled: b.disabled, title: b.title, text: b.innerText.trim(), ext: !!b.querySelector('.nav-ext') } : null })()`)
checkTrue('侧边栏「查分」入口存在且可点（HexData 外链，带外链标识；提示文案改由气泡提示呈现）', !!scoreNav && !scoreNav.disabled && scoreNav.text.includes('查分') && scoreNav.ext && !scoreNav.title, JSON.stringify(scoreNav))

// 关于页：版本 / 更新日志 / 数据来源 / 致谢 + Esc 返回设置
await navTo('设置')
await waitFor(`!!document.querySelector('.settings-view')`, 5000)
await sleep(400)
await clickText('.settings-view', '.about-btn', '关于页')
await waitFor(`!!document.querySelector('.about-view')`, 5000)
await sleep(450)
const aboutInfo = await evaluate(`(() => {
  const v = document.querySelector('.about-view')
  const t = v.innerText.replace(/\\s+/g, ' ')
  return {
    version: t.includes('v' + ${JSON.stringify(PKG_VERSION)}),
    changelog: t.includes('更新日志') && v.querySelectorAll('.log-entry').length >= 3,
    source: t.includes('数据来源') && t.includes('101.qq.com'),
    thanks: t.includes('致谢') && t.includes('LeiBox') && t.includes('Geist'),
    paused: t.includes('暂停 101 抓取'),
  }
})()`)
checkTrue('关于页：版本 / 更新日志 / 数据来源 / 致谢齐全', aboutInfo.version && aboutInfo.changelog && aboutInfo.source && aboutInfo.thanks && aboutInfo.paused, JSON.stringify(aboutInfo))
await pressEsc()
await sleep(600)
check('Esc 从关于页返回设置', await evaluate(`!!document.querySelector('.settings-view')`), true)

// 小字号复查：可见文本元素字号全部 ≥ 12px
const smallFonts = await evaluate(`(() => {
  const bad = []
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg')) continue
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (!hasText) continue
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue
    const fs = parseFloat(getComputedStyle(el).fontSize)
    if (fs < 12) bad.push(el.className + ':' + fs + ':' + el.innerText.slice(0, 12))
  }
  return bad.slice(0, 8)
})()`)
check('全站可见文本无小于 12px 的字号', smallFonts, [])

// 收尾：恢复浅色 + 默认页面，方便人工查看
await pressEsc()
await sleep(200)
const failed = results.filter((r) => !r.ok)
check('运行期间无控制台错误 / 异常', [...new Set(consoleIssues)].length, 0)
if (consoleIssues.length) console.log('控制台输出:', [...new Set(consoleIssues)].slice(0, 10))
console.log(`\n共 ${results.length} 项，通过 ${results.length - failed.length} 项，失败 ${failed.length} 项`)
if (failed.length) console.log('失败项：\n' + failed.map((f) => '  - ' + f.name + ' :: ' + JSON.stringify(f.actual)).join('\n'))
ws.close()
process.exit(failed.length ? 1 : 0)
