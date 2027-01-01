// 动效偏好：默认跟随系统 prefers-reduced-motion；可在设置里强制「完整动效」或「减少动效」。
// 结果写到 <html data-motion="full|reduce">（system 时移除该属性），CSS 与 JS 动效原语统一读取。
import { ref } from 'vue'

const MOTION_KEY = 'hexarchive.motion'

export const MOTION_MODES = [
  { id: 'system', label: '跟随系统' },
  { id: 'full', label: '完整动效' },
  { id: 'reduce', label: '减少动效' },
]

const MODE_IDS = MOTION_MODES.map((m) => m.id)
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null

function readStored() {
  try {
    const v = localStorage.getItem(MOTION_KEY)
    return MODE_IDS.includes(v) ? v : 'system'
  } catch {
    return 'system'
  }
}

export const motionMode = ref(readStored())
export const systemReduce = ref(media ? media.matches : false)

if (media) {
  const onChange = (event) => {
    systemReduce.value = event.matches
  }
  if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange)
  else if (typeof media.addListener === 'function') media.addListener(onChange)
}

function applyDom() {
  const root = document.documentElement
  if (motionMode.value === 'system') delete root.dataset.motion
  else root.dataset.motion = motionMode.value
}

applyDom()

/** 当前是否应降级动效：reduce 恒为 true；full 恒为 false；system 看系统设置 */
export function prefersReducedMotion() {
  const mode = document.documentElement.dataset.motion
  if (mode === 'reduce') return true
  if (mode === 'full') return false
  return media ? media.matches : false
}

export function setMotion(mode) {
  const next = MODE_IDS.includes(mode) ? mode : 'system'
  motionMode.value = next
  try {
    if (next === 'system') localStorage.removeItem(MOTION_KEY)
    else localStorage.setItem(MOTION_KEY, next)
  } catch {
    /* 存储不可用时仅本次生效 */
  }
  applyDom()
}

export function useMotion() {
  return { motionMode, systemReduce, setMotion }
}
