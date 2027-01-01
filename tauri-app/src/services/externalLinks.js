// 外部链接集中管理：查分入口、数据来源等统一从这里取 URL，并封装桌面端打开方式。
import { isTauri } from '../platform/runtime'

export const LINKS = {
  hexdata: 'https://hexdata.com.cn/matchmaking-position',
  data101: 'https://101.qq.com',
  releases: 'https://github.com/piwrit04/hextech-aram-assistant/releases',
}

/** 在系统默认浏览器打开外部链接（桌面壳走 Rust 命令；浏览器预览退回 window.open） */
export async function openExternal(url) {
  const safe = String(url || '').trim()
  if (!/^https?:\/\//i.test(safe)) {
    return { ok: false, message: '链接地址无效' }
  }
  if (isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('open_external', { url: safe })
      return { ok: true }
    } catch (err) {
      return { ok: false, message: err && err.message ? err.message : '无法打开系统浏览器' }
    }
  }
  const win = window.open(safe, '_blank', 'noopener,noreferrer')
  return win ? { ok: true } : { ok: false, message: '浏览器拦截了新窗口' }
}
