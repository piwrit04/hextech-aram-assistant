// 胶囊滑动指示器：量出当前激活元素的位置 / 尺寸，交给一个绝对定位的胶囊层做弹性过渡。
// 侧边栏选中态、英雄/海克斯标签、排序分段控件共用。
import { ref, nextTick, onMounted, onBeforeUnmount } from 'vue'

export function useSlidingPill(containerRef, activeSelector, { enabled = () => true } = {}) {
  const pillStyle = ref({ opacity: 0 })
  const ready = ref(false)
  let ro = null
  let observed = null
  let raf = 0

  function apply() {
    const container = containerRef.value
    if (!container) return
    if (!enabled()) {
      pillStyle.value = { opacity: 0 }
      return
    }
    const el = container.querySelector(activeSelector)
    if (!el) {
      pillStyle.value = { ...pillStyle.value, opacity: 0 }
      return
    }
    const c = container.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    pillStyle.value = {
      opacity: 1,
      width: `${r.width}px`,
      height: `${r.height}px`,
      transform: `translate3d(${(r.left - c.left).toFixed(1)}px, ${(r.top - c.top).toFixed(1)}px, 0)`,
    }
    if (!ready.value) {
      // 首帧定位不做过渡，下一帧再开启弹性动画
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          ready.value = true
        })
      })
    }
  }

  function measure() {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(apply)
  }

  function remeasure(delay = 0) {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(() => {
      if (delay) setTimeout(apply, delay)
      else apply()
    })
  }

  onMounted(() => {
    const container = containerRef.value
    if (!container) return
    nextTick(apply)
    ro = new ResizeObserver(measure)
    ro.observe(container)
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure)
    // 容器内条目增减或尺寸变化（例如筛选按钮文案变长）时重新量
    observed = new MutationObserver(measure)
    observed.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-current'] })
  })

  onBeforeUnmount(() => {
    cancelAnimationFrame(raf)
    if (ro) ro.disconnect()
    if (observed) observed.disconnect()
  })

  return { pillStyle, ready, measure, remeasure }
}
