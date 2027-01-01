// 桌面体验：全局快捷键呼出/隐藏、关闭窗口最小化到托盘。
// 偏好保存在后端（<app_config>/desktop.json），这里只做状态镜像与操作封装。
import { reactive } from 'vue'
import { isTauri } from '../platform/runtime'

export const DEFAULT_SHORTCUT = 'Ctrl+Alt+H'

export const desktopStore = reactive({
  ready: false,
  available: isTauri,
  closeToTray: true,
  shortcut: DEFAULT_SHORTCUT,
  activeShortcut: '',
  shortcutRegistered: false,
  shortcutError: null,
  saving: false,
})

function errorText(err) {
  if (!err) return '操作失败，请稍后重试。'
  if (typeof err === 'string') return err
  if (typeof err.message === 'string' && err.message) return err.message
  return String(err)
}

function applyPrefs(res) {
  if (!res) return
  desktopStore.closeToTray = !!res.closeToTray
  desktopStore.shortcut = typeof res.shortcut === 'string' ? res.shortcut : ''
  desktopStore.activeShortcut = res.activeShortcut || ''
  desktopStore.shortcutRegistered = !!res.shortcutRegistered
  desktopStore.shortcutError = res.shortcutError || null
}

let invokePromise = null
function desktopInvoke(cmd, args) {
  if (!invokePromise) invokePromise = import('@tauri-apps/api/core').then((m) => m.invoke)
  return invokePromise.then((invoke) => invoke(cmd, args))
}

export async function initDesktopService() {
  if (!isTauri) {
    desktopStore.ready = true
    return
  }
  try {
    applyPrefs(await desktopInvoke('get_desktop_prefs'))
  } catch {
    /* 读取失败时保持默认值，不影响界面使用 */
  }
  desktopStore.ready = true
}

/** 关闭窗口时是否最小化到系统托盘 */
export async function setCloseToTray(enabled) {
  if (!isTauri) {
    desktopStore.closeToTray = !!enabled
    return { ok: true }
  }
  try {
    applyPrefs(await desktopInvoke('set_close_to_tray', { enabled: !!enabled }))
    return { ok: true }
  } catch (err) {
    return { ok: false, message: errorText(err) }
  }
}

/** 修改呼出/隐藏窗口的全局快捷键；传空串表示停用快捷键 */
export async function setShortcut(shortcut) {
  if (!isTauri) return { ok: false, message: '全局快捷键仅在桌面版可用。' }
  if (desktopStore.saving) return { ok: false, message: '正在保存上一个设置，请稍候。' }
  desktopStore.saving = true
  try {
    applyPrefs(await desktopInvoke('set_shortcut', { shortcut: String(shortcut || '') }))
    return { ok: true }
  } catch (err) {
    // 后端已自动恢复旧快捷键，这里同步一次实际状态
    try {
      applyPrefs(await desktopInvoke('get_desktop_prefs'))
    } catch {
      /* ignore */
    }
    return { ok: false, message: errorText(err) }
  } finally {
    desktopStore.saving = false
  }
}

export async function resetShortcut() {
  return setShortcut(DEFAULT_SHORTCUT)
}

/* ---------- 快捷键录制：把键盘事件转成 101 可解析的写法（如 Ctrl+Alt+H） ---------- */

const MODIFIER_CODES = new Set([
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'ShiftLeft',
  'ShiftRight',
  'MetaLeft',
  'MetaRight',
  'OSLeft',
  'OSRight',
])

const KEY_LABELS = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  PrintScreen: 'PrintScreen',
  Pause: 'Pause',
  ScrollLock: 'ScrollLock',
  CapsLock: 'CapsLock',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
}

function keyLabelOf(code) {
  if (!code) return ''
  if (KEY_LABELS[code]) return KEY_LABELS[code]
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^Numpad[0-9]$/.test(code)) return 'Num' + code.slice(6)
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code
  return ''
}

/**
 * 把 keydown 事件转成快捷键字符串；不是有效组合时返回 null。
 * 规则：至少一个修饰键（Ctrl/Alt/Shift），或单独的 F1–F24；主键必须是字母、数字、F 键或常用符号。
 */
export function shortcutFromEvent(event) {
  if (!event || !event.code || MODIFIER_CODES.has(event.code)) return null
  const key = keyLabelOf(event.code)
  if (!key) return null
  const parts = []
  if (event.ctrlKey) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  const isFunctionKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(key)
  if (parts.length === 0 && !isFunctionKey) return null
  parts.push(key)
  return parts.join('+')
}

/** 展示用：把 "Ctrl+Alt+H" 拆成按键帽 ["Ctrl", "Alt", "H"] */
export function shortcutTokens(shortcut) {
  return String(shortcut || '')
    .split('+')
    .map((t) => t.trim())
    .filter(Boolean)
}
