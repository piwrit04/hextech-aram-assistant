// 轻提示状态：右上 / 右下角浮层，2.6 秒后自动消失。
import { reactive } from 'vue'

export const toastState = reactive({
  message: '',
  kind: 'info', // info | ok | error
  visible: false,
})

let timer = 0

export function showToast(message, kind = 'info', duration = 2600) {
  if (timer) clearTimeout(timer)
  toastState.message = String(message || '')
  toastState.kind = kind
  toastState.visible = true
  timer = window.setTimeout(() => {
    toastState.visible = false
    timer = 0
  }, duration)
}
