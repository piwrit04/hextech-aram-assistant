<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import PressButton from '../components/ui/PressButton.vue'
import { useSlidingPill } from '../composables/useSlidingPill'
import { CHANGELOG } from '../data/changelog'
import { useTheme, ACCENTS } from '../composables/useTheme'
import { useMotion, MOTION_MODES } from '../composables/useMotion'
import { useRankingData } from '../services/rankingData'
import {
  updateStore,
  initUpdateService,
  checkForUpdate,
  startDataUpdate,
  dismissUpdateError,
  syncUpdateStatus,
  appUpdateStore,
  checkAppUpdateNow,
} from '../services/updateService'
import {
  desktopStore,
  initDesktopService,
  setCloseToTray,
  setShortcut,
  shortcutFromEvent,
  shortcutTokens,
  DEFAULT_SHORTCUT,
} from '../services/desktopService'
import pkg from '../../package.json'

const { theme, accent, setTheme, setAccent } = useTheme()
const { motionMode, systemReduce, setMotion } = useMotion()
const { data } = useRankingData()
const meta = computed(() => data.value?.meta || null)
const accentInfo = computed(() => ACCENTS.find((a) => a.id === accent.value) || ACCENTS[0])
const appVersion = pkg.version

/* ================= 分区导航（一页到底 + 吸顶快速跳转） ================= */
const SECTIONS = [
  { id: 'sec-appearance', label: '外观' },
  { id: 'sec-data', label: '数据' },
  { id: 'sec-desktop', label: '桌面' },
  { id: 'sec-about', label: '关于' },
]
const scrollEl = ref(null)
const navEl = ref(null)
const activeSection = ref('sec-appearance')
const { pillStyle, ready: pillReady, remeasure } = useSlidingPill(navEl, '.sec-pill.is-active')

function scrollToSection(id) {
  activeSection.value = id
  const el = document.getElementById(id)
  const cont = scrollEl.value
  if (el && cont) {
    // scrollIntoView 在嵌套滚动容器里不可靠，手动按相对位置滚（64px 给吸顶导航留位）
    const top = el.getBoundingClientRect().top - cont.getBoundingClientRect().top + cont.scrollTop - 64
    const behavior = motionMode.value === 'reduce' ? 'auto' : 'smooth'
    cont.scrollTo({ top: Math.max(0, top), behavior })
  }
}

let spyRaf = 0
function onScrollSpy() {
  cancelAnimationFrame(spyRaf)
  spyRaf = requestAnimationFrame(() => {
    const cont = scrollEl.value
    if (!cont) return
    // 吸顶导航自身约 46px 高，区块顶部越过基线后才判定为当前区
    const baseline = cont.getBoundingClientRect().top + 110
    let current = SECTIONS[0].id
    for (const sec of SECTIONS) {
      const el = document.getElementById(sec.id)
      if (el && el.getBoundingClientRect().top <= baseline) current = sec.id
    }
    // 滚到底时把最后一区点亮（关于区较短，永远滚得到底）
    if (cont.scrollTop + cont.clientHeight >= cont.scrollHeight - 12) {
      current = SECTIONS[SECTIONS.length - 1].id
    }
    if (activeSection.value !== current) {
      activeSection.value = current
      remeasure()
    }
  })
}

function fmtAgo(ts) {
  const diff = Date.now() - Number(ts || 0)
  if (!(diff >= 0)) return ''
  const m = Math.floor(diff / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return `${m} 分钟前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} 小时前`
  return `${Math.floor(h / 24)} 天前`
}

/* ================= 关于 ================= */
const showChangelog = ref(false)
watch(showChangelog, (open) => {
  // 弹窗打开时锁定背景滚动
  document.body.style.overflow = open ? 'hidden' : ''
})

const appUpdateMessage = computed(() => {
  const r = appUpdateStore.result
  if (!r) return '尚未检查应用更新。'
  if (r.hasUpdate) return `发现新版本 v${r.latest}（当前 v${appVersion}），可到发布页下载新安装包。`
  if (r.available) return `当前已是最新版本 v${appVersion}。`
  return r.message || '仓库还没有发布过安装包版本，暂时无可检查的更新。'
})

function onCheckAppUpdate() {
  checkAppUpdateNow()
}

/* ================= 数据更新 ================= */
initUpdateService()

const currentMeta = computed(() => meta.value || updateStore.appliedMeta || null)
const checkResult = computed(() => updateStore.checkResult)
const latestMeta = computed(() => (checkResult.value ? checkResult.value.latest : null))
const hasUpdate = computed(() => !!(checkResult.value && !checkResult.value.upToDate))
const upToDate = computed(() => !!(checkResult.value && checkResult.value.upToDate))
const staging = computed(() => updateStore.staging || (checkResult.value && checkResult.value.staging) || null)
const canResume = computed(() => !!(hasUpdate.value && staging.value && !updateStore.updating))
const busy = computed(() => updateStore.checking || updateStore.updating)

const STAGE_LABELS = {
  check: '检查版本',
  masters: '官方清单',
  heroes: '英雄详情',
  augments: '海克斯适配',
  build: '整理数据',
  icons: '补齐图标',
  write: '写入快照',
  validate: '数据校验',
  swap: '切换数据',
  done: '完成',
}
const KIND_LABELS = { champ: '英雄', aug: '海克斯', item: '装备', spell: '召唤师技能' }

const progress = computed(() => updateStore.progress)
const progressPercent = computed(() => {
  const p = progress.value
  if (!p || !(p.total > 0)) return 0
  return Math.max(0, Math.min(100, Number(p.percent) || 0))
})
const progressIndeterminate = computed(() => {
  const p = progress.value
  return !!p && !(p.total > 0)
})
const progressStage = computed(() => {
  const p = progress.value
  return p ? STAGE_LABELS[p.stage] || p.stage : ''
})

const updateStatusText = computed(() => {
  if (updateStore.fetchPaused) return '已暂停抓取'
  if (!updateStore.available) return '仅桌面版可用'
  if (updateStore.updating) return '正在更新'
  if (updateStore.checking) return '正在检查'
  if (updateStore.active) return '已应用更新数据'
  return '使用内置数据'
})

function fmtDateTime(ms) {
  if (!ms) return '—'
  const d = new Date(Number(ms))
  if (Number.isNaN(d.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fmtSigned(v) {
  const n = Number(v) || 0
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`
}

const report = computed(() => updateStore.lastReport)
const reportSummary = computed(() => {
  const r = report.value
  if (!r) return null
  const st = (r.validation && r.validation.stats) || {}
  const icons = r.icons || {}
  const topHero = r.topHero ? data.value?.heroById.get(Number(r.topHero.id)) : null
  const topAug = r.topAug ? data.value?.augById.get(Number(r.topAug.id)) : null
  return {
    updatedAt: fmtDateTime(r.updatedAt),
    topHero: topHero
      ? `${topHero.name} · ${Number(topHero.wr).toFixed(2)}%（登场率 ${Number(topHero.pick).toFixed(2)}%）`
      : r.topHero
        ? `英雄 #${r.topHero.id}`
        : '—',
    topAug: topAug
      ? `${topAug.name} · 胜率 ${Number(topAug.wr).toFixed(2)}% · 变化 ${fmtSigned(topAug.delta)}`
      : r.topAug
        ? `海克斯 #${r.topAug.id}`
        : '—',
    stats: `${st.heroCount ?? '—'} 位英雄 · ${st.augmentCount ?? '—'} 个海克斯 · ${(st.heroExtraCount ?? 0) + (st.augmentExtraCount ?? 0)} 份详情 · ${st.pairCount ?? '—'} 条适配`,
    requests: `${r.requests ?? 0} 次请求 · 重试 ${r.retries ?? 0} 次 · 限流冷却 ${r.cooldowns ?? 0} 次 · 耗时 ${r.durationSecs ?? 0} 秒${r.resumed ? ' · 断点续采' : ''}`,
    icons: icons.downloaded ? `新下载 ${icons.downloaded} 个图标` : '没有需要新下载的图标',
    missing: (icons.missing || []).map((m) => `${KIND_LABELS[m.kind] || m.kind} ${m.name || m.id}`),
  }
})

async function onCheckUpdate() {
  await checkForUpdate()
}

async function onStartUpdate() {
  await startDataUpdate()
}

function onDismissError() {
  dismissUpdateError()
}

/* ================= 桌面体验 ================= */
initDesktopService()

const traySaving = ref(false)
const trayNotice = ref('')
const shortcutSaving = ref(false)
const recording = ref(false)
const recordHint = ref('')
const desktopNotice = ref('')
const desktopNoticeKind = ref('ok')

async function onToggleTray() {
  if (traySaving.value) return
  traySaving.value = true
  const next = !desktopStore.closeToTray
  const res = await setCloseToTray(next)
  traySaving.value = false
  if (res.ok) {
    trayNotice.value = next
      ? '已开启：关闭窗口后会隐藏到系统托盘，从托盘菜单「退出」才会真正退出。'
      : '已关闭：点击关闭按钮会直接退出应用。'
  } else {
    trayNotice.value = res.message
  }
}

function startRecording() {
  recording.value = true
  desktopNotice.value = ''
  recordHint.value = '请按下新的组合键，例如 Ctrl+Alt+H（Esc 取消）'
}

function cancelRecording() {
  recording.value = false
  recordHint.value = ''
}

const MODIFIER_CODES = new Set([
  'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight',
])

async function onRecordKeydown(event) {
  if (event.code === 'Escape' && showChangelog.value) {
    event.preventDefault()
    showChangelog.value = false
    return
  }
  if (!recording.value) return
  event.preventDefault()
  event.stopPropagation()
  if (event.repeat) return
  if (event.code === 'Escape') {
    cancelRecording()
    return
  }
  if (MODIFIER_CODES.has(event.code)) {
    recordHint.value = '继续按下主键，例如 H、1 或 F2（Esc 取消）'
    return
  }
  const combo = shortcutFromEvent(event)
  if (!combo) {
    recordHint.value = '这个按键不能作为全局快捷键：请用字母 / 数字 / 功能键搭配 Ctrl、Alt 或 Shift（Esc 取消）'
    return
  }
  recording.value = false
  recordHint.value = ''
  shortcutSaving.value = true
  const res = await setShortcut(combo)
  shortcutSaving.value = false
  if (res.ok) {
    desktopNoticeKind.value = 'ok'
    desktopNotice.value = `快捷键已更新为 ${combo}，现在按下即可呼出或隐藏窗口。`
  } else {
    desktopNoticeKind.value = 'error'
    desktopNotice.value = res.message
  }
}

async function onUseDefaultShortcut() {
  shortcutSaving.value = true
  const res = await setShortcut(DEFAULT_SHORTCUT)
  shortcutSaving.value = false
  if (res.ok) {
    desktopNoticeKind.value = 'ok'
    desktopNotice.value = `已恢复默认快捷键 ${DEFAULT_SHORTCUT}。`
  } else {
    desktopNoticeKind.value = 'error'
    desktopNotice.value = res.message
  }
}

async function onClearShortcut() {
  shortcutSaving.value = true
  const res = await setShortcut('')
  shortcutSaving.value = false
  if (res.ok) {
    desktopNoticeKind.value = 'ok'
    desktopNotice.value = '已停用全局快捷键，仍可通过系统托盘或任务栏唤出窗口。'
  } else {
    desktopNoticeKind.value = 'error'
    desktopNotice.value = res.message
  }
}

onMounted(() => {
  window.addEventListener('keydown', onRecordKeydown, true)
  const cont = scrollEl.value
  if (cont) {
    cont.addEventListener('scroll', onScrollSpy, { passive: true })
    onScrollSpy()
  }
  // 进入设置页时同步一次后端状态（可能刚在托盘触发过更新任务）
  syncUpdateStatus()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onRecordKeydown, true)
  const cont = scrollEl.value
  if (cont) cont.removeEventListener('scroll', onScrollSpy)
  document.body.style.overflow = ''
})
</script>

<template>
  <main ref="scrollEl" class="page-view scroll-area settings-view">
    <div class="settings-wrap">
      <header class="view-head">
        <div class="view-titles">
          <h1>设置</h1>
          <p>外观、数据、桌面体验与应用信息都在这一页，用下面的分区导航快速跳转。</p>
        </div>
        <div class="view-head-extra">
          <span class="chip"><AppIcon name="shield" :size="14" :stroke="1.9" />本地离线数据</span>
        </div>
      </header>

      <!-- 分区导航：点击平滑跳转，滚动时自动高亮当前区 -->
      <nav ref="navEl" class="sec-nav" aria-label="设置分区导航">
        <span class="sec-nav-pill" :class="{ 'is-ready': pillReady }" :style="pillStyle" aria-hidden="true"></span>
        <button
          v-for="sec in SECTIONS"
          :key="sec.id"
          type="button"
          class="sec-pill"
          :class="{ 'is-active': activeSection === sec.id }"
          :aria-current="activeSection === sec.id ? 'true' : undefined"
          @click="scrollToSection(sec.id)"
        >
          {{ sec.label }}
        </button>
      </nav>

      <div class="settings-grid">
        <!-- 外观 -->
        <section id="sec-appearance" class="settings-card panel-card enter-up" style="--i: 0" aria-labelledby="settings-appearance">
          <header class="card-head">
            <span class="card-icon"><AppIcon name="palette" :size="18" :stroke="1.9" /></span>
            <div class="card-titles">
              <h2 id="settings-appearance">外观</h2>
              <p>深浅色与强调色会立即生效，并在下次启动时恢复。</p>
            </div>
          </header>

          <div class="setting-block">
            <div class="block-label">
              <h3>主题模式</h3>
              <span>当前：{{ theme === 'dark' ? '深色' : '浅色' }}</span>
            </div>
            <div class="theme-choices" role="group" aria-label="主题模式">
              <button
                type="button"
                class="theme-option"
                :class="{ 'is-active': theme === 'light' }"
                :aria-pressed="theme === 'light'"
                @click="setTheme('light')"
              >
                <span class="theme-preview light" aria-hidden="true">
                  <i class="tp-side"></i>
                  <i class="tp-card"></i>
                  <i class="tp-line"></i>
                </span>
                <span class="theme-name">
                  <AppIcon name="sun" :size="15" :stroke="2" />
                  浅色 · 粉白
                </span>
                <span class="theme-check"><AppIcon v-if="theme === 'light'" name="check" :size="13" :stroke="2.6" /></span>
              </button>

              <button
                type="button"
                class="theme-option"
                :class="{ 'is-active': theme === 'dark' }"
                :aria-pressed="theme === 'dark'"
                @click="setTheme('dark')"
              >
                <span class="theme-preview dark" aria-hidden="true">
                  <i class="tp-side"></i>
                  <i class="tp-card"></i>
                  <i class="tp-line"></i>
                </span>
                <span class="theme-name">
                  <AppIcon name="moon" :size="15" :stroke="2" />
                  深色 · 夜幕
                </span>
                <span class="theme-check"><AppIcon v-if="theme === 'dark'" name="check" :size="13" :stroke="2.6" /></span>
              </button>
            </div>
          </div>

          <div class="setting-block">
            <div class="block-label">
              <h3>强调色</h3>
              <span>{{ accentInfo.note }}</span>
            </div>
            <div class="accent-choices" role="group" aria-label="强调色">
              <button
                v-for="item in ACCENTS"
                :key="item.id"
                type="button"
                class="accent-option"
                :class="{ 'is-active': accent === item.id }"
                :aria-pressed="accent === item.id"
                @click="setAccent(item.id)"
              >
                <span class="accent-swatch" :style="{ '--swatch': item.color }" aria-hidden="true">
                  <AppIcon v-if="accent === item.id" name="check" :size="14" :stroke="2.8" />
                </span>
                <span class="accent-copy">
                  <strong>{{ item.label }}</strong>
                  <small>{{ item.id === 'pink' ? '默认' : item.color }}</small>
                </span>
              </button>
            </div>
          </div>

          <div class="setting-block">
            <div class="block-label">
              <h3>动效</h3>
              <span>{{ motionMode === 'system' ? (systemReduce ? '系统：减少动态效果' : '系统：开启动画') : motionMode === 'full' ? '始终播放' : '已关闭' }}</span>
            </div>
            <div class="motion-choices" role="group" aria-label="动效偏好">
              <PressButton
                v-for="item in MOTION_MODES"
                :key="item.id"
                class="motion-btn"
                variant="soft"
                :active="motionMode === item.id"
                :aria-pressed="motionMode === item.id"
                @click="setMotion(item.id)"
              >
                {{ item.label }}
              </PressButton>
            </div>
            <p class="motion-hint">
              <template v-if="motionMode === 'system' && systemReduce">
                系统开启了「减少动态效果」，动效已自动降级；选「完整动效」可强制开启，方便查看过渡、倾斜高光与数字滚动。
              </template>
              <template v-else-if="motionMode === 'system'">跟随系统设置：系统未开启「减少动态效果」，入场、倾斜高光与过渡正常播放。</template>
              <template v-else-if="motionMode === 'full'">始终播放入场、倾斜高光、数字滚动与页面过渡，不受系统设置影响。</template>
              <template v-else>关闭全部过渡与入场动效，界面切换即时完成。</template>
            </p>
          </div>
        </section>

        <!-- 数据更新 -->
        <section id="sec-data" class="settings-card update-card panel-card enter-up" style="--i: 1" aria-labelledby="settings-update">
          <header class="card-head">
            <span class="card-icon"><AppIcon name="refresh" :size="18" :stroke="1.9" /></span>
            <div class="card-titles">
              <h2 id="settings-update">数据更新</h2>
              <p v-if="updateStore.fetchPaused">开发阶段已暂停 101 数据抓取（避免触发风控），当前使用安装包内置数据；恢复后启动时会自动检查（6 小时节流）。</p>
              <p v-else>启动时自动检查 101 最新数据（6 小时节流），发现新版本一键同步；失败保留现有数据并说明原因。</p>
            </div>
            <span class="status-tag" :class="{ 'is-busy': busy, 'is-fresh': updateStore.active && !busy, 'is-paused': updateStore.fetchPaused }">{{ updateStatusText }}</span>
          </header>

          <div class="update-body">
            <div class="update-now">
              <!-- 版本对比 -->
              <div class="update-compare" aria-live="polite">
                <div class="ver-box">
                  <span class="ver-label">当前数据 <i>{{ updateStore.active ? '运行时更新' : '安装包内置' }}</i></span>
                  <div class="ver-main">
                    <b class="tnum">{{ currentMeta ? currentMeta.patch : '—' }}</b>
                    <span class="ver-date tnum">{{ currentMeta ? currentMeta.date : '—' }}</span>
                  </div>
                  <span class="ver-sub tnum">{{ currentMeta ? `${currentMeta.heroCount} 位英雄 · ${currentMeta.augmentCount} 个海克斯` : '—' }}</span>
                </div>
                <span class="ver-arrow" aria-hidden="true"><AppIcon name="chevronRight" :size="16" :stroke="2.3" /></span>
                <div class="ver-box ver-box-latest" :class="{ 'is-updated': hasUpdate, 'is-latest': upToDate }">
                  <span class="ver-label">101 最新数据 <i>{{ hasUpdate ? '有新版本' : upToDate ? '已是最新' : '待检查' }}</i></span>
                  <template v-if="latestMeta">
                    <div class="ver-main">
                      <b class="tnum">{{ latestMeta.patch }}</b>
                      <span class="ver-date tnum">{{ latestMeta.date }}</span>
                    </div>
                    <span class="ver-sub tnum">{{ latestMeta.heroCount }} 位英雄 · {{ latestMeta.augmentCount }} 个海克斯</span>
                  </template>
                  <template v-else>
                    <div class="ver-main ver-main-empty">{{ updateStore.checking ? '正在检查…' : updateStore.fetchPaused ? '已暂停抓取' : '尚未检查' }}</div>
                    <span class="ver-sub">{{ updateStore.fetchPaused ? '开发阶段已暂停抓取，恢复后自动检查' : '点击「检查更新」获取最新版本与统计日期' }}</span>
                  </template>
                </div>
              </div>

              <!-- 操作按钮 -->
              <div class="update-actions">
                <PressButton
                  variant="soft"
                  class="update-btn"
                  :disabled="busy || !updateStore.available || updateStore.fetchPaused"
                  :aria-busy="updateStore.checking"
                  @click="onCheckUpdate"
                >
                  <AppIcon name="search" :size="14" :stroke="2" />
                  {{ updateStore.checking ? '正在检查…' : '检查更新' }}
                </PressButton>
                <PressButton
                  v-if="hasUpdate && updateStore.available"
                  variant="solid"
                  class="update-btn update-btn-primary"
                  :disabled="updateStore.updating || updateStore.fetchPaused"
                  @click="onStartUpdate"
                >
                  <AppIcon name="refresh" :size="14" :stroke="2.2" />
                  {{ updateStore.updating ? '正在更新…' : canResume ? '继续更新' : '立即更新' }}
                </PressButton>
                <span v-if="updateStore.fetchPaused" class="update-hint">为避免触发 101 风控，开发阶段已暂停数据抓取。</span>
                <span v-else-if="!updateStore.available" class="update-hint">当前为浏览器预览，自动更新仅在桌面版可用。</span>
                <span v-else-if="checkResult && checkResult.checkedAt" class="update-hint tnum">上次检查 {{ fmtAgo(checkResult.checkedAt) }}（{{ fmtDateTime(checkResult.checkedAt) }}）</span>
              </div>

              <!-- 检查中遇到限流 / 断网：说明正在冷却等待 -->
              <p v-if="updateStore.checking && progress && progress.waiting" class="check-wait" role="status">
                {{ progress.waitKind === 'waf' ? '101 访问受限' : '网络波动' }}，约 {{ progress.waitSeconds }} 秒后自动重试（限流保护，不会频繁请求）。
              </p>

              <!-- 更新中：进度 -->
              <div v-if="updateStore.updating" class="update-progress" role="status" aria-live="polite">
                <div class="prog-head">
                  <span class="prog-stage"><i class="prog-pulse" aria-hidden="true"></i>{{ progressStage || '准备中' }}</span>
                  <span v-if="progress && progress.total > 0" class="prog-count tnum">{{ progress.done }} / {{ progress.total }} · {{ progressPercent }}%</span>
                </div>
                <div
                  class="prog-track"
                  :class="{ 'is-indeterminate': progressIndeterminate }"
                  role="progressbar"
                  :aria-valuenow="progressPercent"
                  aria-valuemin="0"
                  aria-valuemax="100"
                >
                  <i class="prog-fill" :style="{ width: progressPercent + '%' }"></i>
                </div>
                <p class="prog-msg">{{ progress ? progress.message : '正在准备更新…' }}</p>
                <p
                  v-if="progress && progress.waiting && progress.waitSeconds"
                  class="prog-note is-waiting"
                  :class="{ 'is-network': progress.waitKind !== 'waf' }"
                >
                  <template v-if="progress.waitKind === 'waf'">
                    101 访问受限，已按限流规则冷却等待约 {{ progress.waitSeconds }} 秒后自动重试，不会频繁请求；当前数据仍可正常使用。
                  </template>
                  <template v-else>
                    网络连接波动，{{ progress.waitSeconds }} 秒后自动重试；已完成的进度会保留，当前数据仍可正常使用。
                  </template>
                </p>
                <p v-else class="prog-note">
                  按约每秒 1 次的节奏逐个抓取英雄详情与海克斯适配，中途失败或关窗后进度会保留，可稍后继续。
                </p>
              </div>

              <!-- 检查结果：已是最新 -->
              <div v-else-if="upToDate" class="update-notice is-ok">
                <AppIcon name="check" :size="15" :stroke="2.5" />
                <div class="notice-body">
                  <strong>已是最新</strong>
                  <span>当前数据已是 101 最新（{{ latestMeta?.patch }} · 统计日期 {{ latestMeta?.date }}），无需更新。</span>
                </div>
              </div>

              <!-- 检查结果：发现新数据 -->
              <div v-else-if="hasUpdate" class="update-notice is-new">
                <AppIcon name="sparkles" :size="15" :stroke="2" />
                <div class="notice-body">
                  <strong>发现新数据</strong>
                  <span>101 最新为 {{ latestMeta?.patch }} · 统计日期 {{ latestMeta?.date }}，点击「{{ canResume ? '继续更新' : '立即更新' }}」同步到本机。</span>
                  <ul class="change-list">
                    <li v-for="ch in checkResult.changes" :key="ch.key" :class="{ 'is-changed': ch.changed }">
                      <span class="ch-label">{{ ch.label }}</span>
                      <b class="ch-value tnum">{{ ch.from }} → {{ ch.to }}</b>
                      <em class="ch-flag">{{ ch.changed ? '有变化' : '未变' }}</em>
                    </li>
                  </ul>
                  <p v-if="canResume && staging" class="resume-note tnum">
                    上次抓取已完成 {{ staging.done }}/{{ staging.total }} 项（英雄 {{ staging.heroDone }}/{{ staging.heroTotal }}，海克斯 {{ staging.augDone }}/{{ staging.augTotal }}），点击「继续更新」从断点接着抓。
                  </p>
                </div>
              </div>

              <!-- 失败提示 -->
              <div v-if="updateStore.error" class="update-notice is-error" role="alert">
                <AppIcon name="info" :size="15" :stroke="2.2" />
                <div class="notice-body">
                  <strong>更新未完成 · 已保留原数据</strong>
                  <span>{{ updateStore.error.message }}</span>
                  <ul v-if="updateStore.validationErrors && updateStore.validationErrors.length" class="error-list">
                    <li v-for="(msg, i) in updateStore.validationErrors.slice(0, 5)" :key="i">{{ msg }}</li>
                    <li v-if="updateStore.validationErrors.length > 5">…等共 {{ updateStore.validationErrors.length }} 项校验问题</li>
                  </ul>
                  <div class="notice-actions">
                    <PressButton v-if="updateStore.error.canResume && hasUpdate" variant="soft" class="notice-btn" @click="onStartUpdate">
                      {{ canResume ? '重试 / 继续更新' : '重试更新' }}
                    </PressButton>
                    <PressButton variant="ghost" class="notice-btn" @click="onDismissError">知道了</PressButton>
                  </div>
                </div>
              </div>

              <p v-if="!checkResult && !updateStore.updating && !updateStore.error" class="update-intro">
                启动时会自动检查一次并缓存结果，也可以随时手动检查：先抓取 101 最新的英雄排行与海克斯排行快照，比对版本和统计日期；确认有新版本后才会开始同步详情、出装加点、推荐海克斯与图标。
              </p>
            </div>

            <!-- 更新日志 -->
            <div class="update-log">
              <div class="block-label">
                <h3>上次更新记录</h3>
                <span v-if="reportSummary">上次更新 {{ reportSummary.updatedAt }}</span>
                <span v-else>尚无应用内更新记录</span>
              </div>
              <template v-if="reportSummary">
                <ul class="change-list log-changes">
                  <li v-for="ch in report.changes" :key="ch.key" :class="{ 'is-changed': ch.changed }">
                    <span class="ch-label">{{ ch.label }}</span>
                    <b class="ch-value tnum">{{ ch.from }} → {{ ch.to }}</b>
                    <em class="ch-flag">{{ ch.changed ? '已更新' : '未变' }}</em>
                  </li>
                </ul>
                <dl class="log-grid">
                  <div><dt>榜首英雄</dt><dd>{{ reportSummary.topHero }}</dd></div>
                  <div><dt>榜首海克斯</dt><dd>{{ reportSummary.topAug }}</dd></div>
                  <div><dt>数据校验</dt><dd>{{ report.validation && report.validation.ok ? '通过' : '未通过' }} · {{ reportSummary.stats }}</dd></div>
                  <div><dt>抓取统计</dt><dd class="tnum">{{ reportSummary.requests }}</dd></div>
                  <div class="log-wide"><dt>图标补齐</dt><dd>{{ reportSummary.icons }}<template v-if="reportSummary.missing.length">；缺失 {{ reportSummary.missing.length }} 个：{{ reportSummary.missing.join('、') }}</template><template v-else>；无缺失图标</template></dd></div>
                </dl>
              </template>
              <p v-else class="log-empty">
                还没有应用内更新记录，当前数据来自安装包内置的 {{ currentMeta ? currentMeta.patch : '—' }} 版。更新成功后这里会记录版本与统计日期变化、校验结果与补齐的图标；软件版本的更新日志在「关于」分区查看。
              </p>
            </div>
          </div>
        </section>

        <!-- 桌面体验 -->
        <section id="sec-desktop" class="settings-card desktop-card panel-card enter-up" style="--i: 2" aria-labelledby="settings-desktop">
          <header class="card-head">
            <span class="card-icon"><AppIcon name="keyboard" :size="18" :stroke="1.9" /></span>
            <div class="card-titles">
              <h2 id="settings-desktop">桌面体验</h2>
              <p>全局快捷键呼出 / 隐藏窗口，关闭窗口时最小化到系统托盘。</p>
            </div>
            <span class="status-tag" :class="{ 'is-fresh': desktopStore.available }">{{ desktopStore.available ? '桌面版' : '仅桌面版' }}</span>
          </header>

          <div class="desktop-row">
            <div class="desktop-copy">
              <h3>关闭窗口时最小化到系统托盘</h3>
              <p>开启后点击关闭按钮只会隐藏窗口，应用继续在托盘运行；托盘菜单提供「显示主窗口 / 检查数据更新 / 退出」，左键单击托盘图标也能唤回窗口。</p>
            </div>
            <button
              type="button"
              class="switch"
              role="switch"
              :aria-checked="desktopStore.closeToTray"
              aria-label="关闭窗口时最小化到系统托盘"
              :class="{ 'is-on': desktopStore.closeToTray }"
              :disabled="!desktopStore.available || traySaving"
              @click="onToggleTray"
            >
              <span class="switch-dot"></span>
            </button>
          </div>
          <p class="desktop-state">
            {{ desktopStore.closeToTray ? '当前：关闭窗口后隐藏到托盘，只有托盘菜单「退出」才会真正退出应用。' : '当前：点击关闭按钮会直接退出应用，托盘图标仍保留在系统托盘区。' }}
          </p>
          <p v-if="trayNotice" class="desktop-alert is-ok">{{ trayNotice }}</p>

          <div class="setting-block desktop-block">
            <div class="block-label">
              <h3>呼出 / 隐藏窗口的全局快捷键</h3>
              <span>{{ desktopStore.shortcutRegistered ? '已生效' : desktopStore.shortcut ? '未生效' : '已停用' }}</span>
            </div>
            <div class="shortcut-box" :class="{ 'is-recording': recording }">
              <div class="shortcut-keys" aria-live="polite">
                <template v-if="recording">
                  <span class="recording-text">{{ recordHint }}</span>
                </template>
                <template v-else-if="shortcutTokens(desktopStore.shortcut).length">
                  <template v-for="(tok, i) in shortcutTokens(desktopStore.shortcut)" :key="i">
                    <span class="keycap">{{ tok }}</span>
                    <i v-if="i < shortcutTokens(desktopStore.shortcut).length - 1" class="key-plus" aria-hidden="true">+</i>
                  </template>
                </template>
                <span v-else class="recording-text">快捷键已停用</span>
              </div>
              <div class="shortcut-actions">
                <PressButton v-if="!recording" variant="soft" class="shortcut-btn" :disabled="!desktopStore.available || shortcutSaving" @click="startRecording">修改</PressButton>
                <PressButton v-else variant="soft" class="shortcut-btn" @click="cancelRecording">取消</PressButton>
                <PressButton
                  v-if="!recording && desktopStore.available && desktopStore.shortcut !== DEFAULT_SHORTCUT"
                  variant="ghost"
                  class="shortcut-btn"
                  :disabled="shortcutSaving"
                  @click="onUseDefaultShortcut"
                >恢复默认</PressButton>
                <PressButton
                  v-if="!recording && desktopStore.available && desktopStore.shortcut"
                  variant="ghost"
                  class="shortcut-btn"
                  :disabled="shortcutSaving"
                  @click="onClearShortcut"
                >停用</PressButton>
              </div>
            </div>
            <p class="desktop-state">
              默认 {{ DEFAULT_SHORTCUT }}。新快捷键至少需要包含 Ctrl / Alt / Shift 之一（或单独使用 F1–F24）；若已被其它程序占用会提示原因并自动恢复原快捷键。按下当前快捷键可呼出或隐藏窗口，窗口在后台时同样生效。
            </p>
            <p v-if="desktopStore.shortcutError" class="desktop-alert is-error">{{ desktopStore.shortcutError }}</p>
            <p v-if="desktopNotice" class="desktop-alert" :class="desktopNoticeKind === 'error' ? 'is-error' : 'is-ok'">{{ desktopNotice }}</p>
          </div>
        </section>

        <!-- 关于：应用版本、应用更新与完整更新日志 -->
        <section id="sec-about" class="settings-card about-card panel-card enter-up" style="--i: 3" aria-labelledby="settings-about">
          <header class="card-head">
            <span class="card-icon"><AppIcon name="info" :size="18" :stroke="1.9" /></span>
            <div class="card-titles">
              <h2 id="settings-about">关于</h2>
              <p>海克斯档案 · 应用版本与更新日志。</p>
            </div>
            <span class="status-tag tnum">v{{ appVersion }}</span>
          </header>

          <div class="about-row">
            <div class="about-copy">
              <h3>应用更新</h3>
              <p>检查 GitHub 上有没有发布新的安装包版本。数据更新与应用更新相互独立，见上方「数据」分区。</p>
            </div>
            <div class="about-actions">
              <PressButton variant="soft" class="about-btn" :disabled="appUpdateStore.checking || !updateStore.available" :aria-busy="appUpdateStore.checking" @click="onCheckAppUpdate">
                <AppIcon name="search" :size="14" :stroke="2" />
                {{ appUpdateStore.checking ? '正在检查…' : '检查应用更新' }}
              </PressButton>
              <PressButton variant="ghost" class="about-btn" @click="showChangelog = true">
                <AppIcon name="book" :size="14" :stroke="2" />
                查看更新日志
              </PressButton>
            </div>
          </div>
          <p class="about-note" :class="{ 'is-new': appUpdateStore.result && appUpdateStore.result.hasUpdate, 'is-error': !appUpdateStore.result && appUpdateStore.error }">
            {{ appUpdateStore.checking ? '正在连接 GitHub 检查应用更新…' : appUpdateStore.error && !appUpdateStore.result ? appUpdateStore.error : appUpdateMessage }}
            <a
              v-if="appUpdateStore.result && appUpdateStore.result.hasUpdate && appUpdateStore.result.url"
              :href="appUpdateStore.result.url"
              target="_blank"
              rel="noreferrer"
            >打开发布页 ↗</a>
          </p>

          <div class="setting-block">
            <div class="block-label">
              <h3>计划中</h3>
              <span>后续版本逐步开放</span>
            </div>
            <div class="soon-list">
              <div class="soon-row" aria-disabled="true">
                <span class="soon-icon"><AppIcon name="gamepad" :size="17" :stroke="1.8" /></span>
                <span class="soon-copy">
                  <strong>读取客户端战绩</strong>
                  <small>读取本机客户端对局记录、常用英雄与海克斯偏好</small>
                </span>
                <span class="soon-state">即将推出</span>
              </div>
            </div>
          </div>
        </section>

        <!-- 版本更新日志弹窗 -->
        <div v-if="showChangelog" class="changelog-overlay" role="dialog" aria-modal="true" aria-label="版本更新日志" @click.self="showChangelog = false">
          <div class="changelog-panel">
            <header class="changelog-head">
              <div class="changelog-titles">
                <h2>更新日志</h2>
                <p>海克斯档案 · 桌面版，按版本倒序</p>
              </div>
              <button type="button" class="changelog-close" aria-label="关闭更新日志" @click="showChangelog = false">
                <AppIcon name="x" :size="16" :stroke="2.2" />
              </button>
            </header>
            <div class="changelog-body">
              <article
                v-for="entry in CHANGELOG"
                :key="entry.version"
                class="changelog-entry"
                :class="{ 'is-current': entry.version === appVersion }"
              >
                <header class="changelog-meta">
                  <b class="tnum">v{{ entry.version }}</b>
                  <span v-if="entry.version === appVersion" class="pill-value">当前版本</span>
                  <span class="tnum changelog-date">{{ entry.date }}</span>
                  <span v-for="tag in entry.tags" :key="tag" class="changelog-tag">{{ tag }}</span>
                </header>
                <ul class="changelog-items">
                  <li v-for="item in entry.items" :key="item">{{ item }}</li>
                </ul>
              </article>
            </div>
          </div>
        </div>

      </div>
    </div>
  </main>
</template>

<style scoped>
.settings-wrap {
  max-width: 1100px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}

.settings-grid {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.settings-card {
  padding: 16px 18px;
}

.card-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--divider);
}

.card-icon {
  width: 34px;
  height: 34px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--accent-soft);
  border: 1px solid var(--border-pink);
  color: var(--primary-text);
}

.card-titles {
  min-width: 0;
  flex: 1;
}

.card-titles h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
}

.card-titles p {
  margin: 2px 0 0;
  font-size: 11.5px;
  line-height: 16px;
  color: var(--text-3);
}

.soon-tag {
  flex: none;
  padding: 2px 9px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-pink-strong);
  background: var(--accent-soft);
  color: var(--primary-text);
  font-size: 11px;
  font-weight: 600;
}

.setting-block {
  padding-top: 13px;
}

.setting-block + .setting-block {
  margin-top: 13px;
  border-top: 1px dashed var(--divider);
}

.block-label {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 9px;
}

.block-label h3 {
  margin: 0;
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  color: var(--text-1);
}

.block-label span {
  margin-left: auto;
  font-size: 11px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---- 主题选项 ---- */
.theme-choices {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.theme-option {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px 9px 10px;
  border-radius: 11px;
  background: var(--bg-surface);
  border: 1.5px solid var(--border-pink);
  text-align: left;
  box-shadow: 0 2px 0 var(--press-edge-soft), 0 4px 10px -4px rgba(30, 41, 59, 0.1);
  transition:
    transform 140ms var(--ease-out),
    box-shadow 140ms var(--ease-out),
    border-color 140ms ease-out,
    background 140ms ease-out;
}

.theme-option:hover {
  transform: translateY(1px);
  box-shadow: 0 1px 0 var(--press-edge-soft), 0 2px 6px -3px rgba(30, 41, 59, 0.1);
}

.theme-option:active {
  transform: translateY(2px);
  box-shadow: 0 0 0 var(--press-edge-soft);
}

.theme-option.is-active {
  border-color: var(--primary);
  background: linear-gradient(160deg, var(--accent-soft) 0%, var(--bg-surface) 70%);
  box-shadow:
    0 2px 0 var(--press-edge),
    0 0 0 3px var(--pink-tint-soft),
    0 4px 12px -4px var(--primary-shadow);
}

.theme-preview {
  position: relative;
  display: block;
  height: 58px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid rgba(120, 100, 110, 0.14);
}

.theme-preview.light {
  background: linear-gradient(135deg, #fff7fa 0%, #ffffff 60%, #fdeef5 100%);
}

.theme-preview.dark {
  background: linear-gradient(135deg, #12141c 0%, #181b24 60%, #241927 100%);
}

.theme-preview i {
  position: absolute;
  display: block;
}

.tp-side {
  left: 0;
  top: 0;
  bottom: 0;
  width: 18%;
  background: var(--primary);
  opacity: 0.85;
}

.theme-preview.dark .tp-side {
  background: #3b2335;
  opacity: 1;
}

.tp-card {
  left: 26%;
  top: 14%;
  right: 10%;
  height: 28%;
  border-radius: 5px;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(30, 41, 59, 0.12);
}

.theme-preview.dark .tp-card {
  background: #202430;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
}

.tp-line {
  left: 26%;
  top: 54%;
  width: 48%;
  height: 9%;
  border-radius: 3px;
  background: #f9a8d4;
  opacity: 0.8;
}

.tp-line::after {
  content: '';
  position: absolute;
  left: 0;
  top: 190%;
  width: 70%;
  height: 100%;
  border-radius: 3px;
  background: currentColor;
  opacity: 0.25;
}

.theme-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-1);
}

.theme-option.is-active .theme-name {
  color: var(--primary-text);
}

.theme-check {
  position: absolute;
  top: 15px;
  right: 15px;
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--primary);
  color: var(--on-primary);
  box-shadow: 0 2px 6px var(--primary-shadow);
}

/* ---- 强调色 ---- */
.accent-choices {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.accent-option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 9px;
  border-radius: 10px;
  background: var(--bg-surface);
  border: 1.5px solid var(--border-pink);
  text-align: left;
  transition:
    transform 140ms var(--ease-out),
    border-color 140ms ease-out,
    background 140ms ease-out,
    box-shadow 140ms ease-out;
}

.accent-option:hover {
  transform: translateY(-1px);
  border-color: var(--border-pink-strong);
}

.accent-option:active {
  transform: translateY(1px);
}

.accent-option.is-active {
  border-color: var(--primary);
  background: var(--accent-soft);
  box-shadow: 0 0 0 3px var(--pink-tint-soft);
}

.accent-swatch {
  width: 30px;
  height: 30px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: linear-gradient(140deg, color-mix(in srgb, var(--swatch) 72%, white) 0%, var(--swatch) 100%);
  color: #ffffff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 2px 6px -1px color-mix(in srgb, var(--swatch) 55%, transparent);
}

.accent-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.accent-copy strong {
  font-size: 12.5px;
  line-height: 17px;
  font-weight: 600;
  color: var(--text-1);
}

.accent-option.is-active .accent-copy strong {
  color: var(--primary-text);
}

.accent-copy small {
  font-size: 10.5px;
  line-height: 13px;
  color: var(--text-3);
  font-family: var(--font-mono);
}

/* ---- 动效 ---- */
.motion-choices {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.motion-btn {
  height: 32px !important;
}

.motion-btn :deep(.press-face) {
  height: 100%;
  font-size: 12.5px;
  font-weight: 600;
}

.motion-hint {
  margin: 8px 2px 0;
  font-size: 11px;
  line-height: 16.5px;
  color: var(--text-3);
}

/* ---- 数据信息 ---- */
.pill-value {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  border: 1px solid var(--border-pink-strong);
  color: var(--primary-text);
  font-weight: 700;
}

/* ---- 关于卡片的计划项 ---- */
.soon-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
  padding-top: 2px;
}

.soon-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 8px 2px;
  border-bottom: 1px solid var(--divider);
  opacity: 0.72;
}

.soon-icon {
  width: 32px;
  height: 32px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 9px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  color: var(--text-2);
}

.soon-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.soon-copy strong {
  font-size: 12.5px;
  line-height: 17px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
}

.soon-copy small {
  font-size: 11px;
  line-height: 15px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.soon-state {
  flex: none;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-neutral);
  background: var(--bg-subtle);
  color: var(--text-3);
  font-size: 10px;
  font-weight: 500;
  white-space: nowrap;
}

/* ---- 状态标签 ---- */
.status-tag {
  flex: none;
  padding: 2px 9px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-neutral);
  background: var(--bg-subtle);
  color: var(--text-2);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.status-tag.is-fresh {
  border-color: var(--border-pink-strong);
  background: var(--accent-soft);
  color: var(--primary-text);
}

.status-tag.is-paused {
  border-color: var(--border-neutral);
  background: var(--bg-subtle);
  color: var(--text-2);
}

.status-tag.is-busy {
  border-color: transparent;
  background: var(--primary);
  color: var(--on-primary);
  box-shadow: 0 2px 6px var(--primary-shadow);
}

/* ---- 数据更新 ---- */
.update-card {
  grid-column: 1 / -1;
}

.update-body {
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
  gap: 18px;
  padding-top: 13px;
}

.update-now {
  display: flex;
  flex-direction: column;
  gap: 11px;
  min-width: 0;
}

.update-log {
  min-width: 0;
  padding-left: 18px;
  border-left: 1px dashed var(--divider);
}

.update-log .block-label {
  margin-bottom: 10px;
}

.update-compare {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: stretch;
  gap: 8px;
}

.ver-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 10px 12px;
  border-radius: 11px;
  background: var(--bg-subtle);
  border: 1.5px solid var(--border-pink);
}

.ver-box-latest.is-updated {
  background: linear-gradient(160deg, var(--accent-soft) 0%, var(--bg-surface) 78%);
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--pink-tint-soft);
}

.ver-box-latest.is-latest {
  background: var(--win-soft);
  border-color: color-mix(in srgb, var(--win) 45%, transparent);
}

[data-theme='dark'] .ver-box-latest.is-latest {
  background: var(--win-soft);
}

.ver-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  line-height: 15px;
  color: var(--text-3);
  white-space: nowrap;
}

.ver-label i {
  font-style: normal;
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--bg-surface);
  border: 1px solid var(--border-neutral);
  font-size: 10px;
  color: var(--text-2);
}

.ver-box-latest.is-updated .ver-label i {
  border-color: var(--border-pink-strong);
  color: var(--primary-text);
}

.ver-box-latest.is-latest .ver-label i {
  border-color: transparent;
  background: var(--win);
  color: #ffffff;
}

.ver-main {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.ver-main b {
  font-size: 20px;
  line-height: 24px;
  font-weight: 700;
  color: var(--text-1);
  letter-spacing: -0.01em;
}

.ver-box-latest.is-updated .ver-main b {
  color: var(--primary-text);
}

.ver-main-empty {
  font-size: 15px;
  line-height: 24px;
  font-weight: 600;
  color: var(--text-3);
}

.ver-date {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
}

.ver-sub {
  font-size: 11px;
  line-height: 15px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ver-arrow {
  align-self: center;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--bg-subtle);
  color: var(--text-3);
}

.update-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.update-btn {
  height: 32px !important;
}

.update-btn :deep(.press-face) {
  height: 100%;
  padding: 0 13px;
  font-size: 12.5px;
}

.update-hint {
  margin-left: auto;
  font-size: 11px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.update-intro {
  margin: 0;
  padding: 9px 11px;
  border-radius: 9px;
  background: var(--bg-subtle);
  border: 1px dashed var(--border-neutral);
  font-size: 11.5px;
  line-height: 17.5px;
  color: var(--text-2);
}

/* 更新进度 */
.update-progress {
  padding: 11px 12px;
  border-radius: 11px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink-strong);
}

.prog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.prog-stage {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 700;
  color: var(--primary-text);
}

.prog-pulse {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--primary);
  box-shadow: 0 0 0 0 var(--primary-shadow);
  animation: prog-pulse 1.6s ease-out infinite;
}

@keyframes prog-pulse {
  0% {
    box-shadow: 0 0 0 0 var(--primary-shadow);
  }
  100% {
    box-shadow: 0 0 0 7px transparent;
  }
}

.prog-count {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-2);
  white-space: nowrap;
}

.prog-track {
  position: relative;
  height: 8px;
  border-radius: var(--radius-pill);
  background: var(--pink-tint);
  overflow: hidden;
}

.prog-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--primary) 0%, var(--accent) 100%);
  box-shadow: 0 0 10px var(--primary-shadow);
  transition: width 260ms var(--ease-out);
}

.prog-track.is-indeterminate .prog-fill {
  width: 36% !important;
  animation: prog-slide 1.25s ease-in-out infinite;
}

@keyframes prog-slide {
  0% {
    transform: translateX(-110%);
  }
  100% {
    transform: translateX(300%);
  }
}

.prog-msg {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 17px;
  font-weight: 600;
  color: var(--text-1);
  overflow-wrap: anywhere;
}

.prog-note {
  margin: 4px 0 0;
  font-size: 11px;
  line-height: 16px;
  color: var(--text-3);
}

.prog-note.is-waiting {
  color: var(--warn-text);
  font-weight: 600;
}

.prog-note.is-waiting.is-network {
  color: var(--text-2);
}

/* 结果与错误提示 */
.update-notice {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 10px 12px;
  border-radius: 11px;
  border: 1px solid var(--border-neutral);
  background: var(--bg-subtle);
  color: var(--text-2);
}

.update-notice > .app-icon {
  flex: none;
  margin-top: 2px;
}

.update-notice.is-ok {
  border-color: color-mix(in srgb, var(--win) 42%, transparent);
  background: var(--win-soft);
  color: var(--win-text);
}

.update-notice.is-new {
  border-color: var(--border-pink-strong);
  background: var(--accent-soft);
  color: var(--primary-text);
}

.update-notice.is-error {
  border-color: color-mix(in srgb, var(--loss) 45%, transparent);
  background: var(--loss-soft);
  color: var(--loss-text);
}

.notice-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1;
}

.notice-body strong {
  font-size: 12.5px;
  line-height: 17px;
  font-weight: 700;
  color: inherit;
}

.notice-body > span {
  font-size: 11.5px;
  line-height: 17.5px;
  color: var(--text-2);
  overflow-wrap: anywhere;
}

.update-notice.is-error .notice-body > span {
  color: var(--text-1);
}

.notice-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 5px;
}

.notice-btn {
  height: 28px !important;
}

.notice-btn :deep(.press-face) {
  height: 100%;
  font-size: 12px;
}

.error-list {
  margin: 4px 0 0;
  padding-left: 16px;
  font-size: 11px;
  line-height: 16.5px;
  color: var(--loss-text);
}

.resume-note {
  margin: 2px 0 0;
  font-size: 11px;
  line-height: 16px;
  color: var(--text-2);
}

/* 变化列表 */
.change-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}

.change-list li {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--bg-surface);
  border: 1px solid var(--border-neutral);
}

.change-list li.is-changed {
  border-color: var(--primary);
  background: linear-gradient(160deg, var(--accent-soft) 0%, var(--bg-surface) 80%);
}

.ch-label {
  flex: none;
  font-size: 11px;
  color: var(--text-3);
  white-space: nowrap;
}

.ch-value {
  min-width: 0;
  flex: 1;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: right;
}

.change-list li.is-changed .ch-value {
  color: var(--primary-text);
}

.ch-flag {
  flex: none;
  font-style: normal;
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  color: var(--text-3);
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.change-list li.is-changed .ch-flag {
  background: var(--primary);
  color: var(--on-primary);
}

.log-changes {
  grid-template-columns: minmax(0, 1fr);
  margin-top: 0;
}

.log-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
  margin: 9px 0 0;
  padding: 0;
}

.log-grid > div {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 6px 2px;
  border-bottom: 1px solid var(--divider);
}

.log-grid > div:last-child {
  border-bottom-color: transparent;
}

.log-grid dt {
  flex: none;
  width: 62px;
  font-size: 11px;
  color: var(--text-3);
}

.log-grid dd {
  margin: 0;
  min-width: 0;
  font-size: 11.5px;
  line-height: 16.5px;
  font-weight: 500;
  color: var(--text-1);
  overflow-wrap: anywhere;
}

.log-empty {
  margin: 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-subtle);
  border: 1px dashed var(--border-neutral);
  font-size: 11.5px;
  line-height: 17.5px;
  color: var(--text-2);
}

/* ---- 桌面体验 ---- */
.desktop-row {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding-top: 13px;
}

.desktop-copy {
  min-width: 0;
  flex: 1;
}

.desktop-copy h3 {
  margin: 0 0 3px;
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  color: var(--text-1);
}

.desktop-copy p {
  margin: 0;
  font-size: 11.5px;
  line-height: 17.5px;
  color: var(--text-2);
}

.desktop-state {
  margin: 7px 0 0;
  font-size: 11px;
  line-height: 16.5px;
  color: var(--text-3);
}

.desktop-block {
  margin-top: 13px;
  padding-top: 13px;
  border-top: 1px dashed var(--divider);
}

.switch {
  position: relative;
  flex: none;
  width: 44px;
  height: 26px;
  padding: 0;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-neutral);
  background: var(--bg-subtle);
  transition:
    background-color 160ms ease-out,
    border-color 160ms ease-out;
}

.switch-dot {
  position: absolute;
  top: 50%;
  left: 3px;
  width: 18px;
  height: 18px;
  margin-top: -9px;
  border-radius: 50%;
  background: var(--bg-surface);
  box-shadow: 0 1px 3px rgba(30, 41, 59, 0.28);
  transition: transform 180ms var(--ease-spring);
}

.switch.is-on {
  background: var(--primary);
  border-color: var(--primary);
}

.switch.is-on .switch-dot {
  transform: translateX(18px);
}

.switch:disabled {
  opacity: 0.55;
}

.switch:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.shortcut-box {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 48px;
  padding: 8px 10px;
  border-radius: 11px;
  background: var(--bg-subtle);
  border: 1.5px solid var(--border-pink);
  transition:
    border-color 140ms ease-out,
    box-shadow 140ms ease-out;
}

.shortcut-box.is-recording {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--pink-tint-soft);
}

.shortcut-keys {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.keycap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 28px;
  padding: 0 9px;
  border-radius: 7px;
  background: var(--bg-surface);
  border: 1px solid var(--border-neutral);
  box-shadow: 0 2px 0 var(--edge-soft, var(--border-neutral));
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.key-plus {
  font-style: normal;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-3);
}

.recording-text {
  font-size: 11.5px;
  line-height: 17px;
  font-weight: 600;
  color: var(--primary-text);
}

.shortcut-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
}

.shortcut-btn {
  height: 28px !important;
}

.shortcut-btn :deep(.press-face) {
  height: 100%;
  padding: 0 10px;
  font-size: 12px;
}

.desktop-alert {
  margin: 8px 0 0;
  padding: 7px 10px;
  border-radius: 9px;
  font-size: 11.5px;
  line-height: 17px;
  border: 1px solid var(--border-neutral);
  background: var(--bg-subtle);
  color: var(--text-2);
  overflow-wrap: anywhere;
}

.desktop-alert.is-ok {
  border-color: color-mix(in srgb, var(--win) 42%, transparent);
  background: var(--win-soft);
  color: var(--win-text);
}

.desktop-alert.is-error {
  border-color: color-mix(in srgb, var(--loss) 45%, transparent);
  background: var(--loss-soft);
  color: var(--loss-text);
}

/* 更多设置：只剩两项占位，单列排布，与桌面体验卡片并排 */
.soon-list {
  grid-template-columns: minmax(0, 1fr);
}

@media (max-width: 900px) {
  .about-row {
    flex-direction: column;
    gap: 10px;
  }
  .about-actions {
    flex-wrap: wrap;
  }
  .update-body {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
  .update-log {
    padding-left: 0;
    padding-top: 13px;
    border-left: none;
    border-top: 1px dashed var(--divider);
  }
}

@media (max-width: 640px) {
  .update-compare {
    grid-template-columns: minmax(0, 1fr);
  }
  .ver-arrow {
    transform: rotate(90deg);
    justify-self: center;
  }
  .change-list {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .accent-choices {
    grid-template-columns: minmax(0, 1fr);
  }
  .theme-choices {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* ---- 分区导航（吸顶） ---- */
.sec-nav {
  position: sticky;
  top: 0;
  z-index: 5;
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 11px;
  background: color-mix(in srgb, var(--bg-surface) 86%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--border-pink);
  box-shadow: var(--shadow-card);
}

.sec-nav-pill {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  border-radius: 8px;
  background: linear-gradient(100deg, var(--bg-surface) 0%, var(--bg-surface) 55%, var(--accent-soft) 100%);
  box-shadow:
    inset 0 0 0 1.5px var(--border-pink-strong),
    0 2px 6px -2px var(--primary-shadow);
  pointer-events: none;
  will-change: transform, width;
}

.sec-nav-pill.is-ready {
  transition:
    transform 280ms var(--ease-spring),
    width 280ms var(--ease-spring),
    opacity 160ms ease;
}

.sec-pill {
  position: relative;
  z-index: 1;
  height: 30px;
  padding: 0 16px;
  border-radius: 8px;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  transition: color var(--dur-fast) ease-out;
}

.sec-pill:hover {
  color: var(--text-1);
}

.sec-pill.is-active {
  color: var(--primary-text);
}

#sec-appearance,
#sec-data,
#sec-desktop,
#sec-about {
  scroll-margin-top: 64px;
}

/* ---- 检查中限流 / 断网等待提示 ---- */
.check-wait {
  margin: 10px 2px 0;
  padding: 8px 11px;
  border-radius: 9px;
  background: var(--warn-soft);
  border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
  color: var(--warn-text);
  font-size: 11.5px;
  line-height: 17px;
  font-weight: 600;
}

/* ---- 关于 ---- */
.about-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-top: 13px;
}

.about-copy {
  min-width: 0;
}

.about-copy h3 {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text-1);
}

.about-copy p {
  margin-top: 4px;
  font-size: 11.5px;
  line-height: 17px;
  color: var(--text-3);
}

.about-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.about-btn {
  height: 33px;
  font-size: 12px;
}

.about-note {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 10px 0 2px;
  padding: 9px 12px;
  border-radius: 9px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  font-size: 12px;
  line-height: 18px;
  color: var(--text-2);
}

.about-note a {
  color: var(--primary-text);
  font-weight: 700;
  text-decoration: none;
}

.about-note a:hover {
  text-decoration: underline;
}

.about-note.is-new {
  border-color: color-mix(in srgb, var(--win) 42%, transparent);
  background: var(--win-soft);
  color: var(--win-text);
}

.about-note.is-error {
  border-color: color-mix(in srgb, var(--loss) 45%, transparent);
  background: var(--loss-soft);
  color: var(--loss-text);
}

/* ---- 版本更新日志弹窗 ---- */
.changelog-overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 24px;
  background: color-mix(in srgb, #201018 44%, transparent);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.changelog-panel {
  width: min(580px, 100%);
  max-height: min(78vh, 660px);
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  background: var(--bg-surface);
  border: 1px solid var(--border-pink);
  box-shadow: 0 24px 60px -18px rgba(0, 0, 0, 0.35);
  overflow: hidden;
}

.changelog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px 12px;
  border-bottom: 1px solid var(--divider);
}

.changelog-titles h2 {
  font-size: 15px;
  font-weight: 800;
  color: var(--text-1);
}

.changelog-titles p {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--text-3);
}

.changelog-close {
  width: 30px;
  height: 30px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 9px;
  color: var(--text-3);
  background: var(--bg-subtle);
  border: 1px solid var(--border-neutral);
  transition:
    color var(--dur-fast) ease-out,
    border-color var(--dur-fast) ease-out;
}

.changelog-close:hover {
  color: var(--text-1);
  border-color: var(--border-pink-strong);
}

.changelog-body {
  overflow-y: auto;
  padding: 4px 18px 14px;
  overscroll-behavior: contain;
}

.changelog-entry {
  padding: 14px 0 6px;
  border-bottom: 1px dashed var(--divider);
}

.changelog-entry:last-child {
  border-bottom: none;
}

.changelog-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.changelog-meta b {
  font-size: 14px;
  font-weight: 800;
  color: var(--text-1);
}

.changelog-entry.is-current .changelog-meta b {
  color: var(--primary-text);
}

.changelog-date {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--text-3);
}

.changelog-tag {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  border: 1px solid var(--border-pink);
  font-size: 10.5px;
  font-weight: 700;
  color: var(--primary-text);
}

.changelog-items {
  margin: 8px 0 4px;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.changelog-items li {
  font-size: 12px;
  line-height: 18px;
  color: var(--text-2);
}

.changelog-items li::marker {
  color: var(--primary-text);
}
</style>
