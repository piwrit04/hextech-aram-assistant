// 窗口控制：桌面壳专属能力集中在这里，页面组件只调用语义化方法。
// 纯浏览器预览下全部是安全的空操作。

import { isTauri } from './runtime'

let apiPromise = null
function desktopApi() {
  if (!isTauri) return null
  if (!apiPromise) apiPromise = import('@tauri-apps/api/window').then((m) => m.getCurrentWindow())
  return apiPromise
}

export async function minimizeWindow() {
  const win = await desktopApi()
  if (win) await win.minimize()
}

export async function toggleMaximizeWindow() {
  const win = await desktopApi()
  if (win) await win.toggleMaximize()
}

export async function closeWindow() {
  const win = await desktopApi()
  if (win) await win.close()
}

export async function isWindowMaximized() {
  const win = await desktopApi()
  return win ? win.isMaximized() : false
}

/** 监听窗口尺寸变化（最大化 / 还原时更新图标），返回取消监听函数 */
export async function onWindowResized(handler) {
  const win = await desktopApi()
  if (!win) return () => {}
  return win.onResized(handler)
}
