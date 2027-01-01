// 出装 / 加点数据的整理函数（规则与旧版 details.js 一致）
import { iconSrc } from '../services/icons'

export function equipmentRows(rows, key, limit = 4) {
  if (!Array.isArray(rows)) return []
  return rows
    .filter((row) => !key || (row[key] || []).length)
    .slice()
    .sort((a, b) => (b.pick || 0) - (a.pick || 0))
    .slice(0, limit)
    .map((row) => ({
      entities: key ? row[key] : [row],
      wr: row.wr,
      pick: row.pick,
    }))
}

export function iconUrl(entity, kind) {
  if (!entity || entity.hasIcon === false) return ''
  const file = kind === 'spell' ? entity.iconAlias || entity.id : entity.id
  return iconSrc(kind, file)
}
