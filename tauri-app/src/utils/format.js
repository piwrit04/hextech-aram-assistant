// 数据展示格式化与着色（详情 / 攻略页共用，排行页保持自身轻量写法）
import { WIN_HIGH, WIN_LOW } from '../constants/ranking'

export function fmt2(n) {
  return Number(n || 0).toFixed(2)
}

export function fmtPct(n) {
  return n == null ? '—' : Number(n).toFixed(2) + '%'
}

export function fmtDelta(n) {
  if (n == null) return '—'
  const v = Number(n)
  return (v > 0 ? '+' : v < 0 ? '-' : '') + Math.abs(v).toFixed(2) + '%'
}

export function fmtDeltaNum(n) {
  if (n == null) return '—'
  const v = Number(n)
  return (v > 0 ? '+' : '') + v.toFixed(2)
}

export function fmtInt(n) {
  return n == null ? '—' : Number(n).toLocaleString('en-US')
}

export function winClass(wr) {
  if (wr == null) return ''
  if (wr >= WIN_HIGH) return 'is-high'
  if (wr < WIN_LOW) return 'is-low'
  return ''
}

export function deltaClass(n) {
  if (n == null) return ''
  return n > 0 ? 'is-pos' : n < 0 ? 'is-neg' : 'is-zero'
}

export function rankName(rank) {
  return rank ? `第 ${rank} 名` : '—'
}
