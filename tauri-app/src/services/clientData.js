// 客户端数据适配层（占位框架）
// 当前版本尚未读取客户端进程；下面的函数返回稳定的数据结构，页面按这些字段渲染。
// 接入客户端后只需替换这里的实现（在 src-tauri 增加读取命令，经 platform 调用），页面组件与版式不变。
//
// 预留接口（返回形状）：
//   fetchSummonerProfile()      -> { placeholder, name, tag, region, level, title, note }
//   buildFavoriteHeroes(data)   -> [{ id, name, title, roles, wr, pick, games }]
//   buildHexPreferences(data)   -> [{ id, name, level, wr, pick, delta }]
//   buildLiveMatch(data)        -> { placeholder, mode, startedAt, teams: { blue:[slot], red:[slot] } }
//     slot = { seat, side, player, champion:{id,name,title}, augments:[{ id, name, level } | null] }

export const CLIENT_API_READY = false

/** 占位召唤师资料：接入客户端后替换为当前登录召唤师 */
export function fetchSummonerProfile() {
  return {
    placeholder: true,
    name: '海克斯旅人',
    tag: '0001',
    region: '国服',
    level: null,
    title: '本地占位档案',
    note: '尚未接入客户端，以下为结构占位；接入后显示当前登录召唤师的真实资料。',
  }
}

/** 常用英雄：当前用本地 101 排行中登场率最高的英雄占位（数据来自内置/已更新数据集） */
export function buildFavoriteHeroes(data, limit = 3) {
  if (!data || !data.heroes) return []
  return data.heroes
    .slice()
    .sort((a, b) => Number(b.pick || 0) - Number(a.pick || 0) || Number(a.rank || 0) - Number(b.rank || 0))
    .slice(0, limit)
    .map((h) => ({
      id: h.id,
      name: h.name,
      title: h.title,
      roles: h.roles || [],
      wr: Number(h.wr || 0),
      pick: Number(h.pick || 0),
      games: Number(h.games || 0),
    }))
}

/** 海克斯偏好：当前用本地 101 排行中登场率最高的海克斯占位 */
export function buildHexPreferences(data, limit = 4) {
  if (!data || !data.augments) return []
  return data.augments
    .slice()
    .sort((a, b) => Number(b.pick || 0) - Number(a.pick || 0) || Number(a.rank || 0) - Number(b.rank || 0))
    .slice(0, limit)
    .map((a) => ({
      id: a.id,
      name: a.name,
      level: a.level,
      wr: Number(a.wr || 0),
      pick: Number(a.pick || 0),
      delta: Number(a.delta || 0),
    }))
}

/** 对局中：静态十人框架占位（蓝 / 红双方各 5 人，每人 3 个海克斯推荐位） */
export function buildLiveMatch(data) {
  if (!data || !data.heroes) return null
  const heroes = data.heroes
    .slice()
    .sort((a, b) => Number(b.pick || 0) - Number(a.pick || 0) || Number(a.rank || 0) - Number(b.rank || 0))
    .slice(0, 10)
  const fallbackAugs = data.augments
    .slice()
    .sort((a, b) => Number(b.pick || 0) - Number(a.pick || 0) || Number(a.rank || 0) - Number(b.rank || 0))
    .slice(0, 6)

  function slotFor(hero, index, side) {
    const rec = data.recommendedFor(hero.id)
    const augs = []
    if (rec) augs.push({ id: rec.id, name: rec.name, level: rec.level })
    for (const aug of fallbackAugs) {
      if (augs.length >= 3) break
      if (augs.some((a) => a.id === aug.id)) continue
      augs.push({ id: aug.id, name: aug.name, level: aug.level })
    }
    while (augs.length < 3) augs.push(null)
    return {
      seat: index + 1,
      side,
      player: `${side === 'blue' ? '蓝方' : '红方'}玩家 ${index + 1}`,
      champion: { id: hero.id, name: hero.name, title: hero.title },
      augments: augs.slice(0, 3),
    }
  }

  return {
    placeholder: true,
    mode: '海克斯大乱斗 · 演示对局',
    startedAt: null,
    teams: {
      blue: heroes.slice(0, 5).map((h, i) => slotFor(h, i, 'blue')),
      red: heroes.slice(5, 10).map((h, i) => slotFor(h, i, 'red')),
    },
  }
}
