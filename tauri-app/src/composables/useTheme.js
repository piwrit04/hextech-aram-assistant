import { ref } from 'vue'
import { prefersReducedMotion } from './useMotion'

const THEME_KEY = 'hexarchive.theme'
const ACCENT_KEY = 'hexarchive.accent'

// 强调色预设：与 tokens.css 中的 [data-accent='...'] 一一对应
export const ACCENTS = [
  { id: 'pink', label: '樱粉', color: '#db2777', note: '默认 · 粉白主视觉' },
  { id: 'violet', label: '莓紫', color: '#9333ea', note: '偏冷一点的紫粉' },
  { id: 'blue', label: '雾蓝', color: '#2563eb', note: '清爽蓝白数据风' },
]

function readStored(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback
  } catch {
    return fallback
  }
}

function store(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* 存储不可用时仅本次生效 */
  }
}

const initialTheme = document.documentElement.dataset.theme === 'dark' ? 'dark' : readStored(THEME_KEY, 'light')
const initialAccent = ACCENTS.some((a) => a.id === readStored(ACCENT_KEY, 'pink')) ? readStored(ACCENT_KEY, 'pink') : 'pink'

const theme = ref(initialTheme === 'dark' ? 'dark' : 'light')
const accent = ref(initialAccent)

function applyDom() {
  const root = document.documentElement
  root.dataset.theme = theme.value
  if (accent.value === 'pink') delete root.dataset.accent
  else root.dataset.accent = accent.value
}

applyDom()

let fadeTimer = 0
const prefersReduced = () => prefersReducedMotion()

// 主题 / 强调色切换统一走过渡：支持 View Transitions 时整页交叉淡入，否则临时挂颜色过渡类
function transition(update) {
  if (prefersReduced()) {
    update()
    applyDom()
    return
  }
  if (typeof document.startViewTransition === 'function') {
    document.startViewTransition(() => {
      update()
      applyDom()
    })
  } else {
    const root = document.documentElement
    root.classList.add('theme-fade')
    update()
    applyDom()
    clearTimeout(fadeTimer)
    fadeTimer = window.setTimeout(() => root.classList.remove('theme-fade'), 320)
  }
}

/** 深浅色切换：默认浅色，切换写入 localStorage 并在下次启动时恢复 */
export function useTheme() {
  const setTheme = (value) => {
    const next = value === 'dark' ? 'dark' : 'light'
    if (next === theme.value) return
    transition(() => {
      theme.value = next
      store(THEME_KEY, next)
    })
  }

  const toggleTheme = () => setTheme(theme.value === 'dark' ? 'light' : 'dark')

  const setAccent = (id) => {
    if (!ACCENTS.some((a) => a.id === id) || id === accent.value) return
    transition(() => {
      accent.value = id
      store(ACCENT_KEY, id)
    })
  }

  return { theme, accent, setTheme, toggleTheme, setAccent }
}
