// 验收 / 截图工具：通过 WebView2 远程调试端口（CDP）读取页面状态、切换主题并截图。
// 仅在启动应用时带 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 才可用，不影响正式包。
// 用法：node scripts/shot.mjs <out.png> [--theme light|dark] [--accent pink|violet|blue]
//        [--motion system|full|reduce] [--eval "js"] [--wait ms] [--width w --height h] [--full] [--port 9222]
// 说明：--theme / --accent 优先点击真实界面按钮（保证与 Vue 状态、持久化一致），界面不可用时才退回直接改 DOM。
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const out = args.find((a) => !a.startsWith('--')) || 'shot.png'
const getArg = (name, fallback = null) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const theme = getArg('--theme')
const accent = getArg('--accent')
const motion = getArg('--motion')
const evalJs = getArg('--eval')
const wait = Number(getArg('--wait', '350'))
const port = getArg('--port', '9222')
const full = args.includes('--full')
const width = Number(getArg('--width', '0'))
const height = Number(getArg('--height', '0'))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ACCENT_LABEL = { pink: '樱粉', violet: '莓紫', blue: '雾蓝' }
const MOTION_LABEL = { system: '跟随系统', full: '完整动效', reduce: '减少动效' }

const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
const target = targets.find((t) => t.type === 'page')
if (!target) throw new Error('没有找到页面调试目标')

const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  ws.onopen = resolve
  ws.onerror = reject
})
let seq = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result)
  }
}
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })

await send('Runtime.enable')
await send('Page.enable')

if (width && height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
}

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text)
  return res.result.value
}

if (theme) {
  const clicked = await evaluate(`(() => {
    const want = ${JSON.stringify(theme)} === 'dark' ? 'dark' : 'light'
    const btn = document.querySelector('.theme-btn')
    if (!btn) return false
    if ((document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light') !== want) btn.click()
    return true
  })()`)
  if (!clicked) {
    await evaluate(`localStorage.setItem('hexarchive.theme', ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; true`)
  }
  await sleep(theme === 'dark' ? 380 : 380)
}
if (accent) {
  const label = ACCENT_LABEL[accent] || accent
  await evaluate(`(async () => {
    const onSettings = !!document.querySelector('.settings-view')
    if (!onSettings) return false
    const btn = [...document.querySelectorAll('.accent-option')].find((b) => b.innerText.includes(${JSON.stringify(label)}))
    if (!btn) return false
    if (!btn.classList.contains('is-active')) btn.click()
    await new Promise((r) => setTimeout(r, 120))
    return true
  })()`)
  await sleep(260)
}
if (motion) {
  const label = MOTION_LABEL[motion] || motion
  await evaluate(`(async () => {
    const btn = [...document.querySelectorAll('.motion-btn')].find((b) => b.innerText.includes(${JSON.stringify(label)}))
    if (!btn) return false
    btn.click()
    await new Promise((r) => setTimeout(r, 120))
    return true
  })()`)
  await sleep(120)
}
if (evalJs) {
  const val = await evaluate(evalJs)
  if (val !== undefined) console.log('eval →', typeof val === 'string' ? val : JSON.stringify(val))
  await sleep(220)
}
await sleep(wait)

const metrics = await send('Page.getLayoutMetrics')
const rect = full ? metrics.cssContentSize : metrics.cssVisualViewport
const shot = await send('Page.captureScreenshot', {
  format: 'png',
  captureBeyondViewport: full,
  clip: full && rect.width ? { x: 0, y: 0, width: rect.width, height: rect.height, scale: 1 } : undefined,
})
const w = full ? rect.width : metrics.cssVisualViewport.clientWidth || width
const h = full ? rect.height : metrics.cssVisualViewport.clientHeight || height
const outPath = path.resolve(out)
fs.mkdirSync(path.dirname(outPath), { recursive: true })
fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'))
console.log('saved', outPath, `${Math.round(w)}x${Math.round(h)}`)
if (width && height) await send('Emulation.clearDeviceMetricsOverride')
ws.close()
process.exit(0)
