// v-tilt：鼠标驱动的轻微 3D 倾斜 + 高光定位（写入 --tilt-rx / --tilt-ry / --mx / --my）。
// 用法：v-tilt 或 v-tilt="{ max: 4 }"。配合 .tilt-card 类使用；系统开启「减少动态效果」时自动跳过。
// 交互思路参考 LeiBox 齿孔邮票卡片（设计参考 @devxnuj）：倾斜 + 指针高光，代码为本项目独立实现。

import { prefersReducedMotion } from '../composables/useMotion'

const reduced = () => prefersReducedMotion()

const handlers = new WeakMap()

export const vTilt = {
  mounted(el, binding) {
    const opts = { max: 3, ...(binding.value || {}) }
    let rect = null
    let frame = 0

    const reset = () => {
      if (frame) {
        cancelAnimationFrame(frame)
        frame = 0
      }
      rect = null
      el.classList.remove('is-tilting')
      el.style.setProperty('--tilt-rx', '0deg')
      el.style.setProperty('--tilt-ry', '0deg')
    }

    const onEnter = () => {
      if (reduced()) return
      rect = el.getBoundingClientRect()
      el.classList.add('is-tilting')
    }

    const onMove = (event) => {
      if (!rect || reduced()) return
      const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
      const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        el.style.setProperty('--tilt-rx', ((0.5 - py) * opts.max * 2).toFixed(2) + 'deg')
        el.style.setProperty('--tilt-ry', ((px - 0.5) * opts.max * 2).toFixed(2) + 'deg')
        el.style.setProperty('--mx', (px * 100).toFixed(1) + '%')
        el.style.setProperty('--my', (py * 100).toFixed(1) + '%')
      })
    }

    el.addEventListener('pointerenter', onEnter)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', reset)
    el.addEventListener('pointercancel', reset)
    el.addEventListener('blur', reset)
    handlers.set(el, { reset })
  },
  unmounted(el) {
    const h = handlers.get(el)
    if (h) h.reset()
    handlers.delete(el)
  },
}
