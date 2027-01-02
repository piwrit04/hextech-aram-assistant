// 排行页的固定选项与文案（与旧版数据口径保持一致）

export const QUALITY_META = {
  prismatic: { label: '棱彩', cls: 'prismatic' },
  gold: { label: '黄金', cls: 'gold' },
  silver: { label: '白银', cls: 'silver' },
  special: { label: '特殊', cls: 'special' },
}

export const QUALITY_OPTIONS = [
  { value: 'all', label: '全部品质' },
  { value: 'prismatic', label: '棱彩' },
  { value: 'gold', label: '黄金' },
  { value: 'silver', label: '白银' },
  { value: 'special', label: '特殊' },
]

export const ROLE_OPTIONS = [
  { value: 'all', label: '全部定位' },
  { value: '战士', label: '战士' },
  { value: '法师', label: '法师' },
  { value: '刺客', label: '刺客' },
  { value: '射手', label: '射手' },
  { value: '坦克', label: '坦克' },
  { value: '辅助', label: '辅助' },
]

export const HERO_SORTS = [
  { key: 'wr', label: '胜率' },
  { key: 'pick', label: '登场率' },
  { key: 'games', label: '场次' },
]

export const AUGMENT_SORTS = [
  { key: 'delta', label: '胜率变化' },
  { key: 'wr', label: '胜率' },
  { key: 'pick', label: '登场率' },
  { key: 'games', label: '场次' },
]

export const HERO_SORT_KEYS = HERO_SORTS.map((s) => s.key)
export const AUGMENT_SORT_KEYS = AUGMENT_SORTS.map((s) => s.key)

// 胜率着色阈值：≥52% 绿色、<48% 红色系，48%~52% 保持中性色
export const WIN_HIGH = 52
export const WIN_LOW = 48
