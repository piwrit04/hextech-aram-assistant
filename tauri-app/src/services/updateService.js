// 数据自动更新：检查 101 最新快照、后台增量抓取、进度事件、失败回滚提示与完成后热刷新。
// 页面通过 updateStore 读取全部状态，不需要直接接触 Tauri 事件。
import { reactive } from 'vue'
import { isTauri } from '../platform/runtime'
import { useRankingData, refreshDataset } from './rankingData'
import { clearExtrasCache } from './extrasData'

// 101 数据抓取总开关：开发阶段暂停（避免触发 101 风控），启动自动检查、手动检查与同步都不发起网络请求。
// 需要恢复时改为 true 即可。
export const DATA_FETCH_ENABLED = false
const FETCH_PAUSED_MESSAGE = '开发阶段已暂停 101 数据抓取（避免触发风控），当前使用安装包内置数据。'

export const updateStore = reactive({
  initialized: false,
  available: isTauri, // 仅桌面版可用
  fetchPaused: !DATA_FETCH_ENABLED,
  active: false, // 是否正在使用运行时更新后的数据
  appliedMeta: null, // 运行时数据的 meta（active 时有效）
  lastReport: null, // 最近一次成功更新的报告（更新日志）
  checking: false,
  updating: false,
  progress: null, // { stage, message, done, total, percent, waiting, waitSeconds, item }
  checkResult: null, // { upToDate, current, latest, changes, staging, checkedAt }
  staging: null, // 未完成的抓取进度（可继续更新）
  error: null, // { kind, message, canResume, at }
  validationErrors: null, // 校验失败明细
  lastCheckedAt: 0,
})

function errorText(err) {
  if (!err) return '未知错误，请稍后重试。'
  if (typeof err === 'string') return err
  if (typeof err.message === 'string' && err.message) return err.message
  return String(err)
}

function currentMeta() {
  const { data } = useRankingData()
  return (data.value && data.value.meta) || updateStore.appliedMeta || {}
}

let invokePromise = null
function desktopInvoke(cmd, args) {
  if (!invokePromise) invokePromise = import('@tauri-apps/api/core').then((m) => m.invoke)
  return invokePromise.then((invoke) => invoke(cmd, args))
}

async function applyUpdatedData(report) {
  updateStore.lastReport = report || null
  updateStore.appliedMeta = (report && report.to) || null
  updateStore.active = true
  updateStore.checkResult = null
  updateStore.updating = false
  updateStore.progress = null
  updateStore.error = null
  updateStore.validationErrors = null
  updateStore.staging = null
  // 清空详情缓存并重新读取 active 数据：排行、详情、攻略、侧边栏版本卡与顶栏标签一起刷新
  clearExtrasCache()
  await refreshDataset()
  await syncUpdateStatus()
}

/** 与后端同步当前状态（是否有更新任务在跑、未完成的抓取进度、已应用的数据） */
export async function syncUpdateStatus() {
  if (!isTauri) return null
  try {
    const res = await desktopInvoke('update_status')
    if (!res) return null
    const active = res.active || {}
    updateStore.active = !!active.active
    updateStore.appliedMeta = active.active ? active.meta : null
    if (active.lastReport) updateStore.lastReport = active.lastReport
    updateStore.staging = res.staging || null
    const wasUpdating = updateStore.updating
    updateStore.updating = !!res.running
    if (res.running) {
      if (res.progress) updateStore.progress = res.progress
    } else if (wasUpdating || (updateStore.progress && updateStore.progress.stage === 'done')) {
      updateStore.progress = null
    }
    return res
  } catch {
    return null
  }
}

let initPromise = null
/** 注册后端更新事件（只执行一次），并在启动时同步状态 */
export function initUpdateService() {
  if (initPromise) return initPromise
  initPromise = (async () => {
    if (!isTauri) {
      updateStore.initialized = true
      return
    }
    try {
      const { listen } = await import('@tauri-apps/api/event')
      await listen('data-update-progress', (event) => {
        const payload = event.payload || {}
        updateStore.progress = payload
        if (payload.stage !== 'done') updateStore.updating = true
        if (!payload.waiting) updateStore.error = null
      })
      await listen('data-update-done', async (event) => {
        const payload = event.payload || {}
        if (payload.upToDate) {
          // 没有新版本（极少走到这里，通常由检查阶段直接返回）
          updateStore.updating = false
          updateStore.progress = null
          updateStore.checkResult = {
            upToDate: true,
            current: payload.current || null,
            latest: payload.latest || null,
            changes: [],
            staging: null,
            checkedAt: Date.now(),
          }
          updateStore.lastCheckedAt = Date.now()
          return
        }
        await applyUpdatedData(payload.report || null)
      })
      await listen('data-update-error', async (event) => {
        const payload = event.payload || {}
        updateStore.updating = false
        updateStore.progress = null
        updateStore.error = {
          kind: payload.kind || 'unknown',
          message: payload.message || '更新失败，请稍后重试。',
          canResume: !!payload.canResume,
          at: Date.now(),
        }
        await syncUpdateStatus()
      })
      await listen('data-update-validation-failed', (event) => {
        updateStore.validationErrors = (event.payload && event.payload.errors) || []
      })
      // 数据已替换：先从磁盘刷新一次，确保即使 done 事件处理前界面已是最新
      await listen('data-updated', () => {
        clearExtrasCache()
        refreshDataset()
      })
      await syncUpdateStatus()
      // 恢复上次检查的缓存结果；超过 6 小时则静默自动检查一次（暂停抓取期间完全跳过）
      if (DATA_FETCH_ENABLED) {
        restoreCheckCache()
        autoCheckOnStartup()
      }
      updateStore.initialized = true
    } catch (err) {
      updateStore.initialized = true
      updateStore.error = { kind: 'init', message: errorText(err), canResume: false, at: Date.now() }
    }
  })()
  return initPromise
}

/** 检查 101 最新版本与统计日期（只抓 2 个排行快照，不抓详情） */
export async function checkForUpdate({ silent = false } = {}) {
  if (!DATA_FETCH_ENABLED) {
    if (!silent) {
      updateStore.error = { kind: 'paused', message: FETCH_PAUSED_MESSAGE, canResume: false, at: Date.now() }
    }
    return null
  }
  if (!isTauri) {
    if (!silent) {
      updateStore.error = {
        kind: 'env',
        message: '当前是浏览器预览环境，数据自动更新仅在桌面版可用。',
        canResume: false,
        at: Date.now(),
      }
    }
    return null
  }
  if (updateStore.checking || updateStore.updating) return null
  updateStore.checking = true
  updateStore.error = null
  updateStore.validationErrors = null
  try {
    const res = await desktopInvoke('check_update', { currentMeta: currentMeta() })
    updateStore.checkResult = { ...res, checkedAt: Date.now() }
    updateStore.staging = res.staging || null
    updateStore.lastCheckedAt = Date.now()
    writeCheckCache(updateStore.checkResult)
    return res
  } catch (err) {
    if (!silent) {
      updateStore.error = { kind: 'check', message: errorText(err), canResume: false, at: Date.now() }
    }
    return null
  } finally {
    updateStore.checking = false
  }
}

/** 开始（或继续）更新：后端在后台线程抓取，进度通过事件推送到 updateStore */
export async function startDataUpdate() {
  if (!DATA_FETCH_ENABLED || !isTauri || updateStore.updating) {
    if (!DATA_FETCH_ENABLED) {
      updateStore.error = { kind: 'paused', message: FETCH_PAUSED_MESSAGE, canResume: false, at: Date.now() }
    }
    return false
  }
  updateStore.error = null
  updateStore.validationErrors = null
  updateStore.progress = {
    stage: 'check',
    message: '正在连接 101 数据站并核对版本…',
    done: 0,
    total: 0,
    percent: 0,
    waiting: false,
  }
  updateStore.updating = true
  try {
    await desktopInvoke('start_update', { currentMeta: currentMeta() })
    return true
  } catch (err) {
    updateStore.error = { kind: 'busy', message: errorText(err), canResume: false, at: Date.now() }
    await syncUpdateStatus()
    return false
  }
}

/** 清除错误提示（用户关闭提示条时） */
export function dismissUpdateError() {
  updateStore.error = null
  updateStore.validationErrors = null
}

/* ================= 检查结果缓存与启动自动检查 ================= */

const CHECK_CACHE_KEY = 'hexarchive.dataCheck'
// 6 小时内启动不重复联网检查，避免频繁请求触发 101 限流
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000

function readCheckCache() {
  try {
    const raw = localStorage.getItem(CHECK_CACHE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)
    if (!saved || !saved.result || !saved.at) return null
    return saved
  } catch {
    return null
  }
}

function writeCheckCache(result) {
  try {
    localStorage.setItem(CHECK_CACHE_KEY, JSON.stringify({ result, at: Date.now() }))
  } catch {}
}

/** 把缓存的检查结果恢复到界面（带缓存时间，卡片会显示「x 小时前检查过」） */
function restoreCheckCache() {
  const cached = readCheckCache()
  if (!cached) return
  if (updateStore.checkResult) return
  updateStore.checkResult = { ...cached.result, checkedAt: cached.at }
  updateStore.lastCheckedAt = cached.at
  updateStore.staging = cached.result.staging || null
}

/**
 * 启动时自动检查一次数据更新：
 * - 6 小时内检查过就直接用缓存结果，不发请求；
 * - 超过 6 小时后台静默检查，失败不打扰用户（不打错误弹层，卡片仍是可用状态）。
 */
export function autoCheckOnStartup() {
  if (!DATA_FETCH_ENABLED) return
  if (!isTauri || updateStore.checking || updateStore.updating) return
  const cached = readCheckCache()
  const fresh = cached && Date.now() - cached.at < CHECK_INTERVAL_MS
  if (fresh) {
    restoreCheckCache()
    return
  }
  setTimeout(async () => {
    try {
      const res = await desktopInvoke('check_update', { currentMeta: currentMeta() })
      updateStore.checkResult = { ...res, checkedAt: Date.now() }
      updateStore.staging = res.staging || null
      updateStore.lastCheckedAt = Date.now()
      writeCheckCache(updateStore.checkResult)
    } catch {
      // 静默失败：网络不通 / 101 限流时不打扰用户，保留当前数据可用
    }
  }, 1600) // 等首屏渲染完、数据加载完再联网检查
}

/* ================= 应用本体更新（GitHub Releases） ================= */

export const appUpdateStore = reactive({
  checking: false,
  result: null, // { hasUpdate, available, current, latest, url, notes }
  error: '',
  checkedAt: 0,
})

/** 检查应用本体是否有新版本（与 101 数据更新无关） */
export async function checkAppUpdateNow() {
  if (!isTauri || appUpdateStore.checking) return
  appUpdateStore.checking = true
  appUpdateStore.error = ''
  try {
    const res = await desktopInvoke('check_app_update')
    appUpdateStore.result = res || null
    appUpdateStore.checkedAt = Date.now()
  } catch (err) {
    appUpdateStore.error = errorText(err)
  } finally {
    appUpdateStore.checking = false
  }
}
