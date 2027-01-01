// 运行环境判断：页面里不直接写死 Tauri / Windows，方便以后接安卓壳。

export const isTauri =
  typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__ === 'object' && window.__TAURI_INTERNALS__ !== null

// 桌面壳才显示自绘窗口按钮；安卓 / 纯浏览器预览不显示
export const hasDesktopWindow = isTauri

/**
 * 首屏就绪后通知宿主（Rust 侧记录启动耗时，仅用于启动性能观察，不影响页面逻辑）。
 * 非 Tauri 环境（纯浏览器预览）静默跳过。
 */
export async function notifyAppReady() {
  if (!isTauri) return
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('app_ready')
  } catch {
    /* 遥测失败不影响任何功能 */
  }
}
