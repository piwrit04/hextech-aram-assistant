// 图标解析：数据更新时补齐的新图标以 data URL 形式覆盖在安装包内置图标之上。
// 没有覆盖时直接使用 /assets/<kind>/<file>.png，与 0.2.0 的引用路径完全一致。
import { reactive } from 'vue'

const overrides = reactive({})

/** kind: champ | aug | item | spell；file: 数字 id 或召唤师技能别名 */
export function iconSrc(kind, file) {
  if (file === undefined || file === null || file === '') return ''
  const key = `${kind}/${file}`
  return overrides[key] || `/assets/${kind}/${file}.png`
}

export function hasIconOverride(kind, file) {
  return !!overrides[`${kind}/${file}`]
}

export function setIconOverride(kind, file, dataUrl) {
  overrides[`${kind}/${file}`] = dataUrl
}

export function clearIconOverrides() {
  for (const key of Object.keys(overrides)) delete overrides[key]
}

/**
 * 按清单加载补齐图标（清单项形如 "champ/123"、"spell/SummonerFlash"）。
 * 非 Tauri 环境或清单为空时直接清空覆盖。
 */
export async function loadIconOverrides(keys) {
  clearIconOverrides()
  if (!Array.isArray(keys) || keys.length === 0) return
  let invoke = null
  try {
    const mod = await import('@tauri-apps/api/core')
    invoke = mod.invoke
  } catch {
    return
  }
  for (const key of keys) {
    if (typeof key !== 'string') continue
    const idx = key.indexOf('/')
    if (idx <= 0) continue
    const kind = key.slice(0, idx)
    const file = key.slice(idx + 1)
    try {
      const url = await invoke('data_icon', { kind, file })
      if (url) setIconOverride(kind, file, url)
    } catch {
      /* 单个图标读取失败时回退到内置路径 */
    }
  }
}
