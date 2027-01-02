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
  await evaluate(`(() => { const nav = [...document.querySelectorAll('.nav-item')].find((n) => n.innerText.includes(${JSON.stringify(label)})); nav && nav.click(); return true })()`)
}

// 0) 重置到默认状态
await evaluate(`(() => {
  localStorage.setItem('hexarchive.theme', 'light')
  localStorage.setItem('hexarchive.accent', 'pink')
  localStorage.removeItem('hexarchive.motion')
  return true
})()`)
await send('Page.reload', { ignoreCache: true })
await waitFor(`document.querySelectorAll('.ranking-view .rank-row').length === ${HERO_N} && document.querySelector('.tab-pill') && document.querySelector('.nav-pill')`, 12000)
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
checkTrue('一屏完整可见行数 ≥ 12（按列表容器可视区计）', visRows >= 12, `当前窗口 ${await evaluate(`window.innerWidth + 'x' + window.innerHeight`)} 可见 ${visRows} 行`)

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

const brandMeta = await evaluate(`document.querySelector('.brand-text small')?.innerText.replace(/\\s+/g, ' ').trim()`)
check('侧边栏品牌副标题合并显示数据源 / 版本 / 日期', brandMeta, `${DS.meta.region} · ${DS.meta.patch} ${DS.meta.date}`)
checkTrue('顶栏数据标签、排行页统计卡与侧栏版本小卡已移除', await evaluate(`!document.querySelector('.meta-chip') && !document.querySelector('.head-stats') && !document.querySelector('.stat-chip') && !document.querySelector('.version-card')`), true)
const shell = await evaluate(`(() => {
  const sb = document.querySelector('.sidebar')
  const r = sb.getBoundingClientRect()
  const cs = getComputedStyle(sb)
  const sub = document.querySelector('.brand-text small')
  const main = document.querySelector('.app-main').getBoundingClientRect()
  const se = document.querySelector('.search').getBoundingClientRect()
  const rb = document.querySelector('.topbar-right').getBoundingClientRect()
  const tb = document.querySelector('.topbar').getBoundingClientRect()
  return { x: Math.round(r.left), y: Math.round(r.top), h: Math.round(r.height), vh: innerHeight, radius: cs.borderRadius, shadow: cs.boxShadow !== 'none', subOverflow: sub.scrollWidth - sub.clientWidth, winW: innerWidth, searchOffWin: Math.round(Math.abs(se.left + se.width / 2 - innerWidth / 2) * 10) / 10, searchCenter: Math.round(se.left + se.width / 2), rightGap: Math.round(main.right - rb.right), topbarH: Math.round(tb.height), themeBtn: !!document.querySelector('.theme-btn'), oldToggle: !!document.querySelector('.theme-toggle') }
})()`)
checkTrue('侧边栏为悬浮圆角卡片（左 / 上下留白 12px，圆角 18px，带阴影）', shell.x === 12 && shell.y === 12 && shell.h === shell.vh - 24 && shell.radius === '18px' && shell.shadow, JSON.stringify({ x: shell.x, y: shell.y, h: shell.h, vh: shell.vh, radius: shell.radius }))
checkTrue('品牌副标题不溢出卡片；顶栏搜索相对整个窗口居中（中心 = 50vw，误差 ≤1px）；右侧主题与窗口按钮位置不变；主题切换为单按钮', shell.subOverflow <= 0 && shell.searchOffWin <= 1 && shell.rightGap === 14 && shell.topbarH === 62 && shell.themeBtn && !shell.oldToggle, JSON.stringify({ subOverflow: shell.subOverflow, searchCenter: shell.searchCenter, winW: shell.winW, searchOffWin: shell.searchOffWin, rightGap: shell.rightGap, topbarH: shell.topbarH }))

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

// L1 平面规范：选中块实心主色 + 白字，无渐变 / 无阴影 / 无内描边；页签与排序同高 32、同字号 13
const flatSpec = await evaluate(`(() => {
  const probe = (v) => { const d = document.createElement('span'); d.style.cssText = 'position:absolute;visibility:hidden;color:' + (v.startsWith('--') ? 'var(' + v + ')' : v); document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c }
  const primary = probe('--primary')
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
    primary,
    thumb: { bg: csT.backgroundColor, image: csT.backgroundImage, shadow: csT.boxShadow, dur: csT.transitionDuration.split(',')[0].trim() },
    tabPill: { bg: csP.backgroundColor, image: csP.backgroundImage, shadow: csP.boxShadow },
    segItem: { h: Math.round(segItem.getBoundingClientRect().height), font: csSeg.fontSize, color: csSeg.color },
    tabItem: { h: Math.round(tabItem.getBoundingClientRect().height), font: csTab.fontSize, color: csTab.color },
    trigger: { h: Math.round(trigger.getBoundingClientRect().height), shadow: getComputedStyle(trigger).boxShadow },
    count: { h: Math.round(count.getBoundingClientRect().height), shadow: getComputedStyle(count).boxShadow },
    white: probe('#ffffff'),
  }
})()`)
checkTrue(
  'L1 平面滑动规范：选中块实心主色无渐变无阴影、白字；排序 / 页签同高 32 同字号 13；下拉与计数降为轻量平面',
  flatSpec.thumb.bg === flatSpec.primary &&
    flatSpec.thumb.image === 'none' &&
    flatSpec.thumb.shadow === 'none' &&
    flatSpec.thumb.dur === '0.28s' &&
    flatSpec.tabPill.bg === flatSpec.primary &&
    flatSpec.tabPill.image === 'none' &&
    flatSpec.tabPill.shadow === 'none' &&
    flatSpec.segItem.h === 32 && flatSpec.tabItem.h === 32 &&
    flatSpec.segItem.font === '13px' && flatSpec.tabItem.font === '13px' &&
    flatSpec.segItem.color === flatSpec.white && flatSpec.tabItem.color === flatSpec.white &&
    flatSpec.trigger.h === 32 && flatSpec.trigger.shadow === 'none' &&
    flatSpec.count.h === 30 && flatSpec.count.shadow === 'none',
  JSON.stringify(flatSpec)
)
// 白字 on 主色 对比度 ≥ 4.5（AA）
const whiteOnPrimary = await evaluate(`(() => {
  const probe = (v) => { const d = document.createElement('span'); d.style.cssText = 'position:absolute;visibility:hidden;color:' + (v.startsWith('--') ? 'var(' + v + ')' : v); document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c }
  const parse = (c) => c.match(/[0-9.]+/g).slice(0, 3).map(Number)
  const lum = (c) => { const [r, g, b] = parse(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2)) }
  return [ratio(probe('#ffffff'), probe('--primary')), ratio(probe('--text-3'), probe('--seg-track')), ratio(probe('--text-2'), probe('--seg-track'))]
})()`)
checkTrue('选中块白字 on 主色、凹槽三级 / 二级文字均 ≥ 4.5:1（AA）', whiteOnPrimary[0] >= 4.5 && whiteOnPrimary[1] >= 4.5 && whiteOnPrimary[2] >= 4.5, JSON.stringify(whiteOnPrimary))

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

/* ============ 2. 搜索 / 筛选 / 排序（排行页原有交互回归） ============ */
section('2. 搜索 / 筛选 / 排序回归')
await setInput('.search-input', '亚索')
await sleep(250)
check('搜索「亚索」', await evaluate(`[...document.querySelectorAll('.ranking-view .rank-row .name')].map((e) => e.innerText)`), ['亚索'])
check('搜索后计数显示', await evaluate(`document.querySelector('.count-chip').innerText.replace(/\\s+/g, ' ').trim()`), `1 / ${HERO_N} 位`)
await setInput('.search-input', '不存在的英雄xyz')
await sleep(250)
check('空状态文案', await evaluate(`document.querySelector('.state-box strong')?.innerText`), '没有找到匹配的英雄')

// L2：空状态主行动是 PressButton（唯一 3D 按压家族）：多层阴影、悬停下沉 1px、按住 2px，松开点击生效
const pressBtn = await evaluate(`(() => {
  const b = document.querySelector('.ranking-view .state-btn')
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
const hoverState = await evaluate(`(() => { const f = document.querySelector('.ranking-view .state-btn .press-face'); const cs = getComputedStyle(f); return [cs.transform, cs.transitionDuration] })()`)
check('悬停时按钮面下沉 1px（过渡 140ms）', hoverState, ['matrix(1, 0, 0, 1, 0, 1)', '0.14s, 0.14s, 0.14s, 0.14s, 0.14s'])
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pressBtn.x, y: pressBtn.y, button: 'left', clickCount: 1 })
await sleep(280)
const pressTransform = await evaluate(`(() => { const f = document.querySelector('.ranking-view .state-btn .press-face'); return getComputedStyle(f).transform })()`)
check('按住时按钮面下沉 2px', pressTransform, 'matrix(1, 0, 0, 1, 0, 2)')
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pressBtn.x, y: pressBtn.y, button: 'left', clickCount: 1 })
await sleep(450)
check(`按压释放后点击生效：清除筛选恢复 ${HERO_N} 行`, await evaluate(`document.querySelectorAll('.ranking-view .rank-row').length`), HERO_N)
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 90, y: 600, button: 'none' })
await sleep(200)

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
await setInput('.search-input', '暴击')
await sleep(250)
checkTrue('黄金 + 搜索「暴击」有匹配结果', (await evaluate(`document.querySelectorAll('.ranking-view .rank-row').length`)) > 0)
await evaluate(`(document.querySelector('.search-clear')?.click(), true)`)
await sleep(200)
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
section('4. 动效（按压 / 倾斜高光 / 数字滚动 / 动效偏好）')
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

// 设置页新布局：左侧固定导航 + 右侧连续滚动；导航为平面实心主色滑动块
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
checkTrue('设置分区导航为平面滑块（实心主色无渐变无阴影、白字、高 32、字号 13）', settingsLayout.pill.bg === 'rgb(219, 39, 119)' && settingsLayout.pill.image === 'none' && settingsLayout.pill.shadow === 'none' && settingsLayout.active.color === 'rgb(255, 255, 255)' && settingsLayout.active.h === 32 && settingsLayout.active.font === '13px', JSON.stringify({ pill: settingsLayout.pill, active: settingsLayout.active }))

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
  '主题卡与强调色卡同宽同高（±0px）且选中态统一（主色细描边 + 3px ring + 主色勾选徽标）',
  choiceCards.tw === choiceCards.aw && choiceCards.th === choiceCards.ah && parseFloat(choiceCards.border) >= 1 && parseFloat(choiceCards.border) <= 1.5 &&
    choiceCards.borderColor === 'rgb(219, 39, 119)' && choiceCards.ring.includes('3px') && choiceCards.checkOpacity === '1' && choiceCards.checkBg === 'rgb(219, 39, 119)',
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

// 行 / 统计卡悬停倾斜 + 高光
const tilt = await evaluate(`(async () => {
  const row = document.querySelectorAll('.ranking-view .rank-row')[3]
  const r = row.getBoundingClientRect()
  row.dispatchEvent(new PointerEvent('pointerenter', { clientX: r.left + r.width * 0.8, clientY: r.top + r.height * 0.3 }))
  row.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * 0.8, clientY: r.top + r.height * 0.3 }))
  await new Promise((res) => setTimeout(res, 180))
  const out = { rx: row.style.getPropertyValue('--tilt-rx'), ry: row.style.getPropertyValue('--tilt-ry'), mx: row.style.getPropertyValue('--mx'), my: row.style.getPropertyValue('--my'), cls: row.classList.contains('is-tilting'), rowDur: getComputedStyle(row).transitionDuration }
  row.dispatchEvent(new PointerEvent('pointerleave'))
  const row2 = document.querySelectorAll('.ranking-view .rank-row')[4]
  const r2 = row2.getBoundingClientRect()
  row2.dispatchEvent(new PointerEvent('pointerenter', { clientX: r2.left + r2.width * 0.25, clientY: r2.top + r2.height * 0.7 }))
  row2.dispatchEvent(new PointerEvent('pointermove', { clientX: r2.left + r2.width * 0.25, clientY: r2.top + r2.height * 0.7 }))
  await new Promise((res) => setTimeout(res, 180))
  out.row2rx = row2.style.getPropertyValue('--tilt-rx')
  out.row2ry = row2.style.getPropertyValue('--tilt-ry')
  row2.dispatchEvent(new PointerEvent('pointerleave'))
  return out
})()`)
checkTrue('行悬停倾斜 + 高光定位（指针 80% / 30%）', tilt.cls && tilt.rx === '0.48deg' && tilt.ry === '0.72deg' && tilt.mx === '80.0%' && tilt.my === '30.0%', JSON.stringify({ rx: tilt.rx, ry: tilt.ry, mx: tilt.mx, my: tilt.my, rowDur: tilt.rowDur }))
checkTrue('行悬停倾斜方向随指针位置变化', tilt.row2rx !== '' && tilt.row2rx !== tilt.rx && tilt.row2ry !== tilt.ry, `${tilt.row2rx} / ${tilt.row2ry}`)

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
check('点「莓紫」强调色：data-accent=violet 并写入 localStorage', await evaluate(`[document.documentElement.dataset.accent, localStorage.getItem('hexarchive.accent'), getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()]`), ['violet', 'violet', '#9333ea'])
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
check('莓紫强调色下：主题预览强调色与「浅色 · 莓紫」标签跟随强调色', [violetFollow.line, violetFollow.label.includes('浅色 · 莓紫')], ['rgb(147, 51, 234)', true])
checkTrue('深色三级文字对比度 ≥ 4.5（bg-surface）', violetFollow.darkText3 >= 4.5, JSON.stringify(violetFollow.darkText3))
await clickText('.settings-view', '.motion-btn', '减少动效')
await sleep(200)
check('选「减少动效」：data-motion=reduce', await evaluate(`[document.documentElement.dataset.motion, localStorage.getItem('hexarchive.motion')]`), ['reduce', 'reduce'])
await shot('07-settings-dark-violet.png')

// 刷新后持久化
await send('Page.reload', { ignoreCache: true })
await waitFor(`document.querySelectorAll('.ranking-view .rank-row').length === ${HERO_N}`, 12000)
await sleep(600)
check('刷新后恢复：深色 + 莓紫 + 减少动效', await evaluate(`[document.documentElement.dataset.theme, document.documentElement.dataset.accent, document.documentElement.dataset.motion]`), ['dark', 'violet', 'reduce'])
const reducedDurs = await evaluate(`getComputedStyle(document.querySelector('.ranking-view .rank-row')).transitionDuration.split(',').map((s) => parseFloat(s))`)
checkTrue('减少动效下行过渡时长被压到 ~0', reducedDurs.every((d) => d <= 0.001), JSON.stringify(reducedDurs))
const tiltOff = await evaluate(`(async () => {
  const row = document.querySelectorAll('.ranking-view .rank-row')[2]
  const r = row.getBoundingClientRect()
  row.dispatchEvent(new PointerEvent('pointerenter', { clientX: r.left + r.width * 0.8, clientY: r.top + r.height * 0.3 }))
  row.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * 0.8, clientY: r.top + r.height * 0.3 }))
  await new Promise((res) => setTimeout(res, 160))
  return [row.classList.contains('is-tilting'), row.style.getPropertyValue('--tilt-rx')]
})()`)
check('减少动效下悬停倾斜被禁用', tiltOff, [false, ''])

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

// 顶栏全局搜索：从设置页直接回排行并筛选
await navTo('设置')
await sleep(450)
await setInput('.search-input', '派克')
await waitFor(`!!document.querySelector('.ranking-view')`, 5000)
await sleep(450)
check('设置页顶栏搜索「派克」→ 自动回排行页并筛选', await evaluate(`(() => { const rows = [...document.querySelectorAll('.ranking-view .rank-row')]; return { n: rows.length, name: rows[0]?.querySelector('.name').innerText, wr: rows[0]?.querySelector('.wr').innerText, cls: rows[0]?.querySelector('.wr').className, count: document.querySelector('.count-chip').innerText.replace(/\\s+/g, ' ').trim() } })()`), { n: 1, name: '派克', wr: `${fmt2(pyke.wr)}%`, cls: wrClass(pyke.wr), count: `1 / ${HERO_N} 位` })
await evaluate(`(document.querySelector('.search-clear').click(), true)`)
await sleep(350)
check(`点清空按钮恢复 ${HERO_N} 行`, await evaluate(`[document.querySelectorAll('.ranking-view .rank-row').length, document.querySelector('.search-input').value]`), [HERO_N, ''])
check('窗口按钮存在（最小化 / 最大化 / 关闭）', await evaluate(`document.querySelectorAll('.window-controls .win-btn').length`), 3)

/* ============ 9. 新页面：资料 / 对局中 / 工具集 / 关于 / 查分入口 ============ */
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

await navTo('工具集')
await waitFor(`!!document.querySelector('.tools-view')`, 5000)
await sleep(450)
const toolsInfo = await evaluate(`(() => {
  const v = document.querySelector('.tools-view')
  return { cards: v.querySelectorAll('.tool-card').length, planned: v.querySelectorAll('.planned-card').length, text: v.innerText.replace(/\\s+/g, ' '), navActive: document.querySelector('.nav-item.is-active')?.innerText.trim() }
})()`)
checkTrue('工具集页：6 个可用入口 + 3 个规划中入口', toolsInfo.cards === 6 && toolsInfo.planned === 3 && toolsInfo.text.includes('HexData') && toolsInfo.text.includes('规划中') && toolsInfo.navActive.includes('工具集'), JSON.stringify({ cards: toolsInfo.cards, planned: toolsInfo.planned, nav: toolsInfo.navActive }))
// 工具集内应用内入口可跳转（不点外链，避免打开浏览器）
await clickText('.tools-view', '.tool-card', '强度排行')
await waitFor(`!!document.querySelector('.ranking-view')`, 5000)
await sleep(400)
check('工具集 → 强度排行跳转', await evaluate(`!!document.querySelector('.ranking-view')`), true)

// 查分入口：侧边栏可见可点（外部链接，不触发真实打开）
const scoreNav = await evaluate(`(() => { const b = document.querySelector('[data-nav="score"]'); return b ? { disabled: b.disabled, title: b.title, text: b.innerText.trim(), ext: !!b.querySelector('.nav-ext') } : null })()`)
checkTrue('侧边栏「查分」入口存在且可点（HexData 外链，带外链标识）', !!scoreNav && !scoreNav.disabled && scoreNav.text.includes('查分') && scoreNav.title.includes('HexData') && scoreNav.ext, JSON.stringify(scoreNav))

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
