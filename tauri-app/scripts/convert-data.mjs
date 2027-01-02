// 数据迁移脚本：把 design-hex-archive/data.js（只读）转成新项目可异步加载的 JSON，并复制图标资源。
// 用法：node scripts/convert-data.mjs
// 输出：
//   src/data/rankings.json          排行页首屏数据（meta + 英雄 + 海克斯 + 推荐海克斯映射）
//   src/data/guides.json            13 篇攻略的分组与英雄关联
//   public/data/hero-extras/{id}.json    英雄详情：加点、出装、海克斯搭配（按需加载）
//   public/data/augment-extras/{id}.json 海克斯详情：适配英雄列表（按需加载）
//   public/assets/{champ,aug,item,spell} 图标资源
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { pinyin } from 'pinyin-pro'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.resolve(__dirname, '..')
const legacyRoot = path.resolve(appRoot, '..', 'design-hex-archive')

const dataJsPath = path.join(legacyRoot, 'data.js')
const outDataDir = path.join(appRoot, 'src', 'data')
const publicAssetsDir = path.join(appRoot, 'public', 'assets')
const publicDataDir = path.join(appRoot, 'public', 'data')

// 13 个特殊玩法海克斯，分组与原版 app.js 中的 HEX_GUIDE_GROUPS 完全一致
const GUIDE_GROUPS = [
  { key: 'loop', title: '技能循环', desc: '技能冷却与释放节奏发生变化', ids: [2087, 1058, 2123, 1088, 1349] },
  { key: 'convert', title: '属性转换', desc: '把一项属性转成另一项，或改变属性的收益方式', ids: [3018, 1030, 2018, 1205, 1206] },
  { key: 'shape', title: '形态改变', desc: '攻击距离或终极技能的使用方式改变', ids: [1004, 1134] },
  { key: 'crit', title: '伤害结构', desc: '技能伤害的结算方式改变', ids: [1048] },
]

function readLegacyData() {
  const code = fs.readFileSync(dataJsPath, 'utf8')
  const sandbox = { window: {} }
  vm.createContext(sandbox)
  vm.runInContext(code, sandbox, { filename: 'data.js' })
  if (!sandbox.window.HEX_DATA) throw new Error('data.js 中没有找到 window.HEX_DATA')
  return sandbox.window.HEX_DATA
}

function assert(cond, message) {
  if (!cond) throw new Error('[数据校验失败] ' + message)
}

function resetDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
}

const raw = readLegacyData()
const { meta, heroes, augments, heroExtras = {}, augmentExtras = {} } = raw

assert(Array.isArray(heroes) && Array.isArray(augments), 'heroes / augments 不是数组')
assert(heroes.length === 173, `英雄数量应为 173，实际 ${heroes.length}`)
assert(augments.length === 240, `海克斯数量应为 240，实际 ${augments.length}`)
assert(meta.heroCount === heroes.length && meta.augmentCount === augments.length, 'meta 数量与明细不一致')
assert(new Set(heroes.map((h) => h.id)).size === heroes.length, '英雄 id 有重复')
assert(new Set(augments.map((a) => a.id)).size === augments.length, '海克斯 id 有重复')

const augById = new Map(augments.map((a) => [a.id, a]))
const heroById = new Map(heroes.map((h) => [h.id, h]))

/* ---------- 1. 推荐海克斯映射 ---------- */
// 优先 hero.bestAug；没有时沿用旧版规则，取 heroExtras 中该英雄排名最靠前的海克斯。
const recommended = {}
let fallbackCount = 0
for (const hero of heroes) {
  let augId = hero.bestAug
  if (!augId || !augById.has(augId)) {
    const pairs = (heroExtras[hero.id] && heroExtras[hero.id].augments) || []
    const top = pairs.slice().sort((a, b) => (a.rank || 999) - (b.rank || 999))[0]
    assert(top, `英雄 ${hero.id} ${hero.name} 没有可用的推荐海克斯`)
    augId = top.id
    fallbackCount += 1
  }
  assert(augById.has(augId), `英雄 ${hero.id} ${hero.name} 的推荐海克斯 ${augId} 不在海克斯列表中`)
  recommended[hero.id] = augId
}

/* ---------- 2. 图标完整性校验与复制 ---------- */
function copyIcons(kind) {
  const srcDir = path.join(legacyRoot, 'assets', kind)
  const destDir = path.join(publicAssetsDir, kind)
  resetDir(destDir)
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.png'))
  for (const f of files) fs.copyFileSync(path.join(srcDir, f), path.join(destDir, f))
  return files.length
}

for (const hero of heroes) {
  const p = path.join(legacyRoot, 'assets', 'champ', `${hero.id}.png`)
  assert(hero.hasIcon && fs.existsSync(p), `缺少英雄图标：${p}`)
}
for (const aug of augments) {
  const p = path.join(legacyRoot, 'assets', 'aug', `${aug.id}.png`)
  assert(aug.hasIcon && fs.existsSync(p), `缺少海克斯图标：${p}`)
}
const iconCounts = {
  champ: copyIcons('champ'),
  aug: copyIcons('aug'),
  item: copyIcons('item'),
  spell: copyIcons('spell'),
}

/* ---------- 3. 详情数据拆分：按实体输出到 public/data ---------- */
resetDir(path.join(publicDataDir, 'hero-extras'))
resetDir(path.join(publicDataDir, 'augment-extras'))

let heroExtraCount = 0
let augExtraCount = 0
const referencedItems = new Set()
const referencedSpells = new Set()
let pairCount = 0
let pairBadHero = 0
let heroExtraBadAug = 0
let missingItemRefs = 0
let missingSpellRefs = 0

for (const hero of heroes) {
  const extra = heroExtras[String(hero.id)] || heroExtras[hero.id]
  assert(extra, `英雄 ${hero.id} ${hero.name} 缺少 heroExtras`)
  for (const field of ['cores', 'shoes', 'items', 'starting', 'spells', 'skills', 'augments']) {
    assert(Array.isArray(extra[field]), `英雄 ${hero.id} ${hero.name} 的 ${field} 不是数组`)
  }
  for (const pair of extra.augments) {
    if (!augById.has(pair.id)) heroExtraBadAug += 1
    assert(pair.id && pair.name, `英雄 ${hero.id} 的搭配海克斯缺少字段`)
  }
  // 收集装备 / 召唤师技能引用并校验图标
  const collectItem = (it) => {
    if (!it || !it.id) return
    referencedItems.add(it.id)
    if (it.hasIcon && !fs.existsSync(path.join(legacyRoot, 'assets', 'item', `${it.id}.png`))) missingItemRefs += 1
  }
  extra.cores.forEach((row) => (row.items || []).forEach(collectItem))
  extra.shoes.forEach((row) => collectItem(row))
  extra.items.forEach((row) => collectItem(row))
  extra.starting.forEach((row) => (row.items || []).forEach(collectItem))
  extra.spells.forEach((row) =>
    (row.spells || []).forEach((sp) => {
      if (!sp || !sp.id) return
      const file = sp.iconAlias || sp.id
      referencedSpells.add(file)
      if (sp.hasIcon && !fs.existsSync(path.join(legacyRoot, 'assets', 'spell', `${file}.png`))) missingSpellRefs += 1
    }),
  )
  fs.writeFileSync(path.join(publicDataDir, 'hero-extras', `${hero.id}.json`), JSON.stringify(extra))
  heroExtraCount += 1
}

for (const aug of augments) {
  const extra = augmentExtras[String(aug.id)] || augmentExtras[aug.id] || {}
  const pairs = extra.heroes || []
  pairCount += pairs.length
  for (const pair of pairs) {
    if (!heroById.has(pair.id)) pairBadHero += 1
  }
  fs.writeFileSync(path.join(publicDataDir, 'augment-extras', `${aug.id}.json`), JSON.stringify({ heroes: pairs }))
  augExtraCount += 1
}

assert(heroExtraCount === 173, '英雄扩展数据数量应为 173')
assert(augExtraCount === 240, '海克斯扩展数据数量应为 240')
assert(heroExtraBadAug === 0, `英雄搭配里出现未知海克斯 id：${heroExtraBadAug} 条`)
assert(pairBadHero === 0, `海克斯适配英雄里出现未知英雄 id：${pairBadHero} 条`)
assert(missingItemRefs === 0, `有 ${missingItemRefs} 个装备图标缺失`)
assert(missingSpellRefs === 0, `有 ${missingSpellRefs} 个召唤师技能图标缺失`)

/* ---------- 4. 攻略索引（13 篇，分组与旧版一致） ---------- */
const guideAugIds = new Set()
const heroGuides = {}
const guideMeta = {}
const guideGroups = GUIDE_GROUPS.map((group) => {
  for (const id of group.ids) {
    assert(augById.has(id), `攻略引用了未知海克斯 ${id}`)
    assert(!guideAugIds.has(id), `攻略海克斯 ${id} 重复出现在多个分组`)
    guideAugIds.add(id)
    const pairs = (augmentExtras[String(id)] || augmentExtras[id] || {}).heroes || []
    assert(pairs.length > 0, `攻略海克斯 ${id} ${augById.get(id).name} 没有适配英雄数据`)
    let validHeroes = 0
    for (const pair of pairs) {
      if (!heroById.has(pair.id)) continue
      validHeroes += 1
      if (!heroGuides[pair.id]) heroGuides[pair.id] = []
      if (!heroGuides[pair.id].includes(id)) heroGuides[pair.id].push(id)
    }
    guideMeta[id] = { group: group.key, heroCount: validHeroes }
  }
  return { key: group.key, title: group.title, desc: group.desc, ids: group.ids }
})
assert(guideAugIds.size === 13, `攻略数量应为 13，实际 ${guideAugIds.size}`)

/* ---------- 3.5 设计标准派生字段（DESIGN.md §1.4 / §6.3 / §7.6） ---------- */
// 强度档位：参考 101.qq.com 的 T 级算法（按排名百分位分段，T0–T4 五档，无 OP）
// 101 前端 Ai(rank, total)：T0 ≤4%、T1 ≤15%、T2 ≤30%、T3 ≤40%、其余 T4
function tierOfRank(rank, total) {
  const r = Number(rank) || 0
  const t = Number(total) || 0
  if (r <= 0 || t <= 0) return 'T4'
  const t0 = Math.max(1, Math.round(t * 0.04))
  const t1 = Math.max(t0, Math.round(t * 0.15))
  const t2 = Math.max(t1, Math.round(t * 0.3))
  const t3 = Math.max(t2, Math.round(t * 0.4))
  if (r <= t0) return 'T0'
  if (r <= t1) return 'T1'
  if (r <= t2) return 'T2'
  if (r <= t3) return 'T3'
  return 'T4'
}

// 全拼（无声调、仅字母）与首字母（供搜索 L2–L4 使用）
function pyOf(name) {
  const parts = pinyin(String(name || ''), { toneType: 'none', type: 'array', v: true })
  const syl = parts
    .map((s) => String(s).toLowerCase().replace(/[^a-z]/g, ''))
    .filter(Boolean)
  return { py: syl.join(''), pyi: syl.map((s) => s[0]).join('') }
}

const lightInkPath = path.join(__dirname, 'aug-light-ink.json')
const lightInkIds = new Set(
  fs.existsSync(lightInkPath) ? JSON.parse(fs.readFileSync(lightInkPath, 'utf8')).map(Number) : [],
)

for (const hero of heroes) {
  hero.tier = tierOfRank(hero.rank, heroes.length)
  Object.assign(hero, pyOf(hero.name))
}
for (const aug of augments) {
  Object.assign(aug, pyOf(aug.name))
  aug.iconTone = lightInkIds.has(Number(aug.id)) ? 'light' : 'dark'
}

fs.mkdirSync(outDataDir, { recursive: true })
const rankings = { meta, heroes, augments, recommended }
fs.writeFileSync(path.join(outDataDir, 'rankings.json'), JSON.stringify(rankings))
fs.writeFileSync(path.join(outDataDir, 'guides.json'), JSON.stringify({ groups: guideGroups, heroGuides, guides: guideMeta }))
// 旧版整包 extras.json 已拆分为上面的按需 JSON，避免仓库保留两份大文件
fs.rmSync(path.join(outDataDir, 'extras.json'), { force: true })

const kb = (n) => (n / 1024).toFixed(1) + ' KB'
const dirSize = (dir) => fs.readdirSync(dir).reduce((sum, f) => sum + fs.statSync(path.join(dir, f)).size, 0)
const heroDir = path.join(publicDataDir, 'hero-extras')
const augDir = path.join(publicDataDir, 'augment-extras')
const maxAugFile = Math.max(...fs.readdirSync(augDir).map((f) => fs.statSync(path.join(augDir, f)).size))

console.log('数据迁移完成')
console.log('  meta           :', JSON.stringify(meta))
console.log('  英雄            :', heroes.length, '（推荐海克斯走 heroExtras 兜底：' + fallbackCount + ' 位）')
console.log('  海克斯          :', augments.length)
console.log('  rankings.json  :', kb(fs.statSync(path.join(outDataDir, 'rankings.json')).size), '（排行页异步加载）')
console.log('  guides.json    :', kb(fs.statSync(path.join(outDataDir, 'guides.json')).size), `（${guideGroups.length} 组 / ${guideAugIds.size} 篇）`)
console.log('  hero-extras    :', heroExtraCount, '个文件，合计', kb(dirSize(heroDir)))
console.log('  augment-extras :', augExtraCount, '个文件，合计', kb(dirSize(augDir)), '，单文件最大', kb(maxAugFile))
console.log('  适配关系        :', pairCount, '对')
console.log('  图标            :', Object.entries(iconCounts).map(([k, v]) => `${k} ${v}`).join(' / '), `（装备 ${referencedItems.size} 种、召唤师技能 ${referencedSpells.size} 种被引用）`)
