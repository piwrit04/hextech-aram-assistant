// 13 篇特殊玩法攻略的分组与英雄关联（由 scripts/convert-data.mjs 从 data.js 生成）。
// 数据更新后可通过 applyGuidesIndex 热替换，视图里的 guideGroupOf / guideIdsForHero 会自动跟随。
import { reactive, shallowRef } from 'vue'
import bundled from '../data/guides.json'

export const guidesState = reactive({
  groups: bundled.groups || [],
  heroGuides: bundled.heroGuides || {},
  meta: bundled.guides || {},
})

const groupByAug = shallowRef(new Map())

function rebuildMap() {
  const map = new Map()
  for (const group of guidesState.groups) {
    for (const id of group.ids || []) map.set(Number(id), group)
  }
  groupByAug.value = map
}
rebuildMap()

/** 用新的攻略索引替换（来自运行时更新的数据） */
export function applyGuidesIndex(raw) {
  const src = raw && Array.isArray(raw.groups) ? raw : bundled
  guidesState.groups = src.groups || []
  guidesState.heroGuides = src.heroGuides || {}
  guidesState.meta = src.guides || {}
  rebuildMap()
}

/** 回退到安装包内置攻略索引 */
export function resetGuidesIndex() {
  applyGuidesIndex(bundled)
}

export function guideGroupOf(augId) {
  return groupByAug.value.get(Number(augId)) || null
}

export function isGuideAug(augId) {
  return groupByAug.value.has(Number(augId))
}

/** 某个英雄能用的攻略海克斯 id 列表（按攻略分组顺序） */
export function guideIdsForHero(heroId) {
  return guidesState.heroGuides[heroId] || []
}

/** 全部攻略海克斯 id（按攻略分组顺序） */
export function allGuideIds() {
  return guidesState.groups.flatMap((g) => g.ids || [])
}
