// 全站统一搜索规则（DESIGN.md §6.3）：归一化 + 分层匹配 + 拼音 + 外号。
// kind：'hero' | 'augment'；数据里的 py / pyi 由 scripts/convert-data.mjs 派生。
import { HERO_ALIASES, AUGMENT_ALIASES } from '../constants/searchAliases'

const PUNCT = /[\s·・.\-_'’/\\:：!！,，。;；()（）[\]【】"“”]/g

export function normalizeText(input) {
  return String(input ?? '')
    .toLowerCase()
    .replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(PUNCT, '')
}

function isSubsequence(needle, hay) {
  if (!needle || !hay || needle.length > hay.length) return false
  let i = 0
  for (let j = 0; j < hay.length && i < needle.length; j += 1) {
    if (hay[j] === needle[i]) i += 1
  }
  return i === needle.length
}

function fieldsOf(item, kind) {
  const aliases = (kind === 'hero' ? HERO_ALIASES : AUGMENT_ALIASES)[item.name] || []
  const names = [item.name, ...aliases].map(normalizeText).filter(Boolean)
  return {
    names,
    py: String(item.py || '').toLowerCase(),
    pyi: String(item.pyi || '').toLowerCase(),
    desc: kind === 'augment' ? normalizeText(item.desc || '') : '',
    extra: kind === 'hero' ? normalizeText(`${item.title || ''} ${(item.roles || []).join(' ')}`) : '',
  }
}

/** 命中分：0 未命中；100 精确 / 80 前缀 / 60 子串 / 45 称号定位 / 40 描述 / 30 有序子序列 */
export function matchScore(item, keyword, kind = 'hero') {
  const q = normalizeText(keyword)
  if (!q || !item) return 0
  const f = fieldsOf(item, kind)

  // L1 精确（名称或外号）
  if (f.names.includes(q)) return 100
  // L2 前缀
  if (f.names.some((n) => n.startsWith(q)) || f.py.startsWith(q) || f.pyi.startsWith(q)) return 80
  // L3 子串
  if (f.names.some((n) => n.includes(q)) || f.py.includes(q) || f.pyi.includes(q)) return 60
  if (f.extra && f.extra.includes(q)) return 45
  if (f.desc && f.desc.includes(q)) return 40
  // L4 有序子序列（≥ 2 字符）
  if (q.length >= 2) {
    if (f.names.some((n) => isSubsequence(q, n))) return 30
    if (/^[a-z0-9]+$/.test(q) && (isSubsequence(q, f.py) || isSubsequence(q, f.pyi))) return 30
  }
  return 0
}

/** 过滤并保持原顺序（排行页、详情内筛选使用） */
export function filterByQuery(list, keyword, kind = 'hero') {
  const q = normalizeText(keyword)
  if (!q) return list || []
  return (list || []).filter((item) => matchScore(item, keyword, kind) > 0)
}

/** 按命中分层排序（全局搜索使用）：命中分降序 → rank 升序 → 名称长度升序 */
export function searchByRelevance(list, keyword, kind = 'hero') {
  const q = normalizeText(keyword)
  if (!q) return []
  const scored = []
  for (const item of list || []) {
    const score = matchScore(item, keyword, kind)
    if (score > 0) scored.push({ item, score })
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (a.item.rank || 9999) - (b.item.rank || 9999) ||
      String(a.item.name || '').length - String(b.item.name || '').length ||
      String(a.item.name || '').localeCompare(String(b.item.name || '')),
  )
  return scored.map((s) => s.item)
}

/** 直接子串高亮（用于名称命中；拼音/外号命中时不高亮字面） */
export function splitHighlight(text, keyword) {
  const src = String(text ?? '')
  const q = String(keyword ?? '').trim()
  if (!q) return [{ text: src, hit: false }]
  const idx = src.toLowerCase().indexOf(q.toLowerCase())
  if (idx < 0) return [{ text: src, hit: false }]
  const parts = []
  if (idx > 0) parts.push({ text: src.slice(0, idx), hit: false })
  parts.push({ text: src.slice(idx, idx + q.length), hit: true })
  if (idx + q.length < src.length) parts.push({ text: src.slice(idx + q.length), hit: false })
  return parts
}
