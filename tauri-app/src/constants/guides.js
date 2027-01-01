// 13 篇特殊玩法攻略的分组与英雄关联（由 scripts/convert-data.mjs 从 data.js 生成）
import guideIndex from '../data/guides.json'

export const GUIDE_GROUPS = guideIndex.groups
export const HERO_GUIDES = guideIndex.heroGuides
export const GUIDE_META = guideIndex.guides
export const GUIDE_IDS = GUIDE_GROUPS.flatMap((g) => g.ids)
export const GUIDE_ID_SET = new Set(GUIDE_IDS)

const groupByAug = new Map()
for (const group of GUIDE_GROUPS) {
  for (const id of group.ids) groupByAug.set(id, group)
}

export function guideGroupOf(augId) {
  return groupByAug.get(Number(augId)) || null
}

export function isGuideAug(augId) {
  return groupByAug.has(Number(augId))
}

/** 某个英雄能用的攻略海克斯 id 列表（按攻略分组顺序） */
export function guideIdsForHero(heroId) {
  return HERO_GUIDES[heroId] || []
}
