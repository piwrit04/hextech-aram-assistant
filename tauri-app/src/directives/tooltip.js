// v-tip：全局气泡提示指令（单例，节点挂在 body，position: fixed）。
// 用法：v-tip="'文字'"（默认 auto：自动判断上/下/左/右哪边放得下且空间更大）
//  或 v-tip="{ text: '…', placement: 'auto' | 'top' | 'bottom' | 'left' | 'right', delay: 200 }"
// 对齐狸Sir工具箱 Tooltip：8px 间距、四边 8px 夹紧、200ms 延迟、0.15s opacity + scale(.95→1)、箭头随方向；
// 系统开启「减少动态效果」时立即显示且不播放缩放。

import { prefersReducedMotion } from '../composables/useMotion'

const GAP = 8
const MARGIN = 8
const HIDE_MS = 150

let tip = null
let active = null
let hideTimer = 0

function ensureTip() {
  if (tip) return tip
  tip = document.createElement('div')
  tip.className = 'app-tooltip'
  tip.setAttribute('role', 'tooltip')
  tip.style.display = 'none'
  document.body.appendChild(tip)
  return tip
}

function normalize(value) {
  if (value == null) return { text: '', placement: 'auto', delay: 200 }
  if (typeof value === 'string') return { text: value, placement: 'auto', delay: 200 }
  return { text: value.text || '', placement: value.placement || 'auto', delay: value.delay ?? 200 }
}

function place(el, placement) {
  const t = tip
  const r = el.getBoundingClientRect()
  t.style.left = '0px'
  t.style.top = '0px'
  const tw = t.offsetWidth
  const th = t.offsetHeight
  const vw = window.innerWidth
  const vh = window.innerHeight
  // 四个方向各自剩余的空间（已扣掉 8px 安全边）
  const space = {
    top: r.top - MARGIN - GAP,
    bottom: vh - r.bottom - MARGIN - GAP,
    left: r.left - MARGIN - GAP,
    right: vw - r.right - MARGIN - GAP,
  }
  const need = { top: th, bottom: th, left: tw, right: tw }
  const fits = (d) => space[d] >= need[d]
  const fitSet = ['top', 'bottom', 'left', 'right'].filter(fits).sort((a, b) => space[b] - space[a])

  let p = placement
  if (!p || p === 'auto') {
    // 自动：优先上下（更符合阅读方向），上下都放得下时取空间更大的一侧；上下都不行再左右；四边都放不下就取空间最大的一侧并夹紧
    const vert = fitSet.filter((d) => d === 'top' || d === 'bottom')
    const horz = fitSet.filter((d) => d === 'left' || d === 'right')
    if (vert.length) p = vert[0]
    else if (horz.length) p = horz[0]
    else p = Object.keys(space).sort((a, b) => space[b] - space[a])[0]
  } else {
    // 显式指定：放不下才翻转，尽量保持在同一轴
    if (!fits(p)) {
      const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[p]
      if (fits(opposite)) p = opposite
      else if (fitSet.length) p = fitSet[0]
    }
  }

  let left
  let top
  if (p === 'top' || p === 'bottom') {
    left = r.left + r.width / 2 - tw / 2
    top = p === 'top' ? r.top - th - GAP : r.bottom + GAP
  } else {
    top = r.top + r.height / 2 - th / 2
    left = p === 'left' ? r.left - tw - GAP : r.right + GAP
  }
  left = Math.min(Math.max(MARGIN, left), Math.max(MARGIN, vw - tw - MARGIN))
  top = Math.min(Math.max(MARGIN, top), Math.max(MARGIN, vh - th - MARGIN))
  t.dataset.placement = p
  t.style.left = Math.round(left) + 'px'
  t.style.top = Math.round(top) + 'px'
  if (p === 'top' || p === 'bottom') {
    const ax = Math.min(Math.max(12, r.left + r.width / 2 - left), Math.max(12, tw - 12))
    t.style.setProperty('--tip-ax', Math.round(ax) + 'px')
  } else {
    const ay = Math.min(Math.max(12, r.top + r.height / 2 - top), Math.max(12, th - 12))
    t.style.setProperty('--tip-ay', Math.round(ay) + 'px')
  }
}

function showEntry(entry, immediate) {
  const s = entry.state
  if (!s.text || !entry.el.isConnected) return
  clearTimeout(entry.showTimer)
  const delay = immediate || prefersReducedMotion() ? 0 : s.delay
  entry.showTimer = setTimeout(() => {
    if (!entry.el.isConnected || !entry.state.text) return
    const t = ensureTip()
    clearTimeout(hideTimer)
    active = entry
    t.textContent = entry.state.text
    t.style.display = 'block'
    // 先把当前过渡关掉再定位，避免从旧位置滑过来
    t.style.transition = 'none'
    place(entry.el, entry.state.placement)
    void t.offsetWidth
    t.style.transition = ''
    t.classList.add('is-visible')
  }, delay)
}

function hideEntry(entry) {
  if (entry) clearTimeout(entry.showTimer)
  if (entry && active && active !== entry) return
  if (!tip || !tip.classList.contains('is-visible')) return
  tip.classList.remove('is-visible')
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => {
    if (tip && !tip.classList.contains('is-visible')) {
      tip.style.display = 'none'
      active = null
    }
  }, HIDE_MS)
}

function reposition() {
  if (!tip || !active || !tip.classList.contains('is-visible')) return
  place(active.el, active.state.placement)
}

if (typeof window !== 'undefined') {
  window.addEventListener('resize', reposition)
  window.addEventListener('scroll', reposition, true)
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && active) hideEntry(active)
  })
}

const store = new WeakMap()

export const vTip = {
  mounted(el, binding) {
    const entry = { el, state: normalize(binding.value), showTimer: 0 }
    const onEnter = () => showEntry(entry, false)
    const onLeave = () => hideEntry(entry)
    const onFocus = () => showEntry(entry, true)
    const onBlur = () => hideEntry(entry)
    const onDown = () => hideEntry(entry)
    el.addEventListener('mouseenter', onEnter)
    el.addEventListener('mouseleave', onLeave)
    el.addEventListener('focusin', onFocus)
    el.addEventListener('focusout', onBlur)
    el.addEventListener('pointerdown', onDown)
    entry.listeners = { onEnter, onLeave, onFocus, onBlur, onDown }
    store.set(el, entry)
  },
  updated(el, binding) {
    const entry = store.get(el)
    if (!entry) return
    entry.state = normalize(binding.value)
    if (active === entry) {
      if (!entry.state.text) hideEntry(entry)
      else if (tip) {
        tip.textContent = entry.state.text
        place(el, entry.state.placement)
      }
    }
  },
  beforeUnmount(el) {
    const entry = store.get(el)
    if (!entry) return
    clearTimeout(entry.showTimer)
    const l = entry.listeners
    el.removeEventListener('mouseenter', l.onEnter)
    el.removeEventListener('mouseleave', l.onLeave)
    el.removeEventListener('focusin', l.onFocus)
    el.removeEventListener('focusout', l.onBlur)
    el.removeEventListener('pointerdown', l.onDown)
    if (active === entry) hideEntry(entry)
    store.delete(el)
  },
}
