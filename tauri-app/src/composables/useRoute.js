// 轻量页面路由：桌面壳内不需要 URL 路由，用状态机记录当前页面与返回栈。
// 页面名：home / ranking / hero / augment / augments / settings / profile / live / tools / about
import { reactive, computed, readonly } from 'vue'

const state = reactive({
  name: 'home',
  params: {},
  direction: 'fade', // forward | back | fade（决定页面转场方向）
  seq: 0,
})

const stack = reactive([])

function sameRoute(name, params) {
  return state.name === name && JSON.stringify(state.params) === JSON.stringify(params || {})
}

function setRoute(name, params, direction) {
  state.name = name
  state.params = params || {}
  state.direction = direction
  state.seq += 1
}

/** 前进到新页面（保留当前页到返回栈） */
export function navigate(name, params = {}) {
  if (sameRoute(name, params)) return
  stack.push({ name: state.name, params: { ...state.params } })
  setRoute(name, params, 'forward')
}

/** 原地替换当前页（不改变返回栈） */
export function replace(name, params = {}) {
  if (sameRoute(name, params)) return
  setRoute(name, params, 'fade')
}

/** 返回上一页；没有历史时回到指定根页面 */
export function back(fallback = 'ranking') {
  const prev = stack.pop()
  if (prev) setRoute(prev.name, prev.params, 'back')
  else setRoute(fallback, {}, 'back')
}

/** 侧边栏切换根页面：清空返回栈 */
export function goRoot(name, params = {}) {
  if (stack.length === 0 && sameRoute(name, params)) return
  stack.length = 0
  setRoute(name, params, 'fade')
}

export const canGoBack = computed(() => stack.length > 0)

export function useRoute() {
  return { route: readonly(state), canGoBack, navigate, replace, back, goRoot }
}
