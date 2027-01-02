<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import PressButton from '../components/ui/PressButton.vue'
import PillSegmented from '../components/ui/PillSegmented.vue'
import { useSlidingPill } from '../composables/useSlidingPill'
import { useRoute } from '../composables/useRoute'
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

const { navigate } = useRoute()
const { theme, accent, setTheme, setAccent } = useTheme()
const { motionMode, systemReduce, setMotion } = useMotion()
const { data } = useRankingData()
const meta = computed(() => data.value?.meta || null)
const accentInfo = computed(() => ACCENTS.find((a) => a.id === accent.value) || ACCENTS[0])
const appVersion = pkg.version
// 主题预览标签跟随当前强调色（不再写死「粉白」）
const lightThemeLabel = computed(() => `浅色 · ${accentInfo.value.label}`)
const motionItems = computed(() => MOTION_MODES.map((item) => ({ value: item.id, label: item.label })))

const motionStatus = computed(() => {
  if (motionMode.value === 'system') return systemReduce.value ? '系统：减少动态效果' : '系统：开启动画'
  return motionMode.value === 'full' ? '始终播放' : '已关闭'
})

// 动效说明精简为一行
const motionHint = computed(() => {
  if (motionMode.value === 'system') {
    return systemReduce.value ? '系统已开启「减少动态效果」，动效自动降级；选「完整动效」可强制开启。' : '跟随系统设置：系统未开启「减少动态效果」，动效正常播放。'
  }
  if (motionMode.value === 'full') return '始终播放过渡、入场与数字滚动动效，不受系统「减少动态效果」影响。'
  return '关闭全部过渡与入场动效，界面切换即时完成。'
})

/* ================= 左侧固定导航 + 右侧连续分区（滚动联动 + 平滑定位） ================= */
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
    const top = el.getBoundingClientRect().top - cont.getBoundingClientRect().top + cont.scrollTop - 6
    const behavior = motionMode.value === 'reduce' ? 'auto' : 'smooth'
    cont.scrollTo({ top: Math.max(0, top), behavior })
  }
  nextTick(remeasure)
}

let spyRaf = 0
function onScrollSpy() {
  cancelAnimationFrame(spyRaf)
  spyRaf = requestAnimationFrame(() => {
    const cont = scrollEl.value
    if (!cont) return
    // 分区标题越过滚动容器顶部约 100px 后判定为当前区
    const baseline = cont.getBoundingClientRect().top + 100
    let current = SECTIONS[0].id
    for (const sec of SECTIONS) {
      const el = document.getElementById(sec.id)
      if (el && el.getBoundingClientRect().top <= baseline) current = sec.id
    }
    // 滚到底时把最后一区点亮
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
          <p>外观、数据、桌面体验与应用信息；左侧导航固定，右侧内容连续滚动。</p>
        </div>
        <div class="view-head-extra">
          <span class="chip"><AppIcon name="shield" :size="14" :stroke="1.9" />本地离线数据</span>
        </div>
      </header>

      <div class="settings-layout">
        <!-- 左侧固定导航：点击平滑定位，滚动联动高亮 -->
        <aside class="settings-nav">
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
          <div class="nav-foot">
            <span class="tnum">v{{ appVersion }}</span>
            <span>设置自动保存</span>
          </div>
        </aside>

        <!-- 右侧连续滚动分区：标题 + 分隔线，不堆叠大卡片 -->
        <div class="settings-content">
          <!-- 外观 -->
          <section id="sec-appearance" class="settings-section enter-up" style="--i: 0" aria-labelledby="settings-appearance">
            <header class="sec-head">
              <span class="sec-icon"><AppIcon name="palette" :size="17" :stroke="1.9" /></span>
              <div class="sec-titles">
                <h2 id="settings-appearance">外观</h2>
                <p>深浅色与强调色会立即生效，并在下次启动时恢复。</p>
              </div>
            </header>

            <div class="setting-block">
              <div class="block-label">
                <h3>主题与强调色</h3>
                <span>当前：{{ theme === 'dark' ? '深色 · 夜幕' : lightThemeLabel }} · {{ accentInfo.label }}</span>
              </div>

              <div class="block-sub">
                <span class="sub-label">主题模式</span>
                <div class="choice-grid theme-choices" role="group" aria-label="主题模式">
                  <button
                    type="button"
                    class="choice-card theme-option"
                    :class="{ 'is-active': theme === 'light' }"
                    :aria-pressed="theme === 'light'"
                    @click="setTheme('light')"
                  >
                    <span class="theme-preview light" aria-hidden="true">
                      <span class="tp-side">
                        <i class="tp-logo"></i>
                        <i class="tp-nav is-on"></i>
                        <i class="tp-nav"></i>
                        <i class="tp-nav"></i>
                      </span>
                      <span class="tp-main">
                        <span class="tp-top"><i class="tp-search"></i><i class="tp-dot"></i></span>
                        <span class="tp-cards"><i class="tp-card"></i><i class="tp-card"></i><i class="tp-card"></i></span>
                      </span>
                    </span>
                    <span class="theme-name">
                      <AppIcon name="sun" :size="14" :stroke="2" />
                      {{ lightThemeLabel }}
                    </span>
                    <span class="choice-check" aria-hidden="true">
                      <AppIcon v-if="theme === 'light'" name="check" :size="13" :stroke="2.8" />
                    </span>
                  </button>

                  <button
                    type="button"
                    class="choice-card theme-option"
                    :class="{ 'is-active': theme === 'dark' }"
                    :aria-pressed="theme === 'dark'"
                    @click="setTheme('dark')"
                  >
                    <span class="theme-preview dark" aria-hidden="true">
                      <span class="tp-side">
                        <i class="tp-logo"></i>
                        <i class="tp-nav is-on"></i>
                        <i class="tp-nav"></i>
                        <i class="tp-nav"></i>
                      </span>
                      <span class="tp-main">
                        <span class="tp-top"><i class="tp-search"></i><i class="tp-dot"></i></span>
                        <span class="tp-cards"><i class="tp-card"></i><i class="tp-card"></i><i class="tp-card"></i></span>
                      </span>
                    </span>
                    <span class="theme-name">
                      <AppIcon name="moon" :size="14" :stroke="2" />
                      深色 · 夜幕
                    </span>
                    <span class="choice-check" aria-hidden="true">
                      <AppIcon v-if="theme === 'dark'" name="check" :size="13" :stroke="2.8" />
                    </span>
                  </button>
                </div>
              </div>

              <div class="block-sub">
                <span class="sub-label">强调色</span>
                <div class="choice-grid accent-choices" role="group" aria-label="强调色">
                  <button
                    v-for="item in ACCENTS"
                    :key="item.id"
                    type="button"
                    class="choice-card accent-option"
                    :class="{ 'is-active': accent === item.id }"
                    :aria-pressed="accent === item.id"
                    @click="setAccent(item.id)"
                  >
                    <span class="accent-swatch" :style="{ '--swatch': item.color }" aria-hidden="true"></span>
                    <span class="accent-copy">
                      <strong>{{ item.label }}</strong>
                      <small>{{ item.id === 'pink' ? '默认' : item.color }}</small>
                    </span>
                    <span class="choice-check" aria-hidden="true">
                      <AppIcon v-if="accent === item.id" name="check" :size="13" :stroke="2.8" />
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div class="setting-block">
              <div class="block-label">
                <h3>动效</h3>
                <span>{{ motionStatus }}</span>
              </div>
              <PillSegmented
                class="motion-choices"
                item-class="motion-btn"
                :model-value="motionMode"
                :options="motionItems"
                aria-label="动效偏好"
                @update:model-value="setMotion"
              />
              <p class="motion-hint">{{ motionHint }}</p>
            </div>
          </section>

          <hr class="sec-divider" />

          <!-- 数据 -->
          <section id="sec-data" class="settings-section update-card enter-up" style="--i: 1" aria-labelledby="settings-update">
            <header class="sec-head">
              <span class="sec-icon"><AppIcon name="refresh" :size="17" :stroke="1.9" /></span>
              <div class="sec-titles">
                <h2 id="settings-update">数据更新</h2>
                <p>101 国服海克斯大乱斗数据 · 版本与统计日期对比。</p>
              </div>
            </header>

            <!-- 一行说清：当前版本 / 最新版本 / 状态 / 按钮 -->
            <div class="data-row" aria-live="polite">
              <div class="data-ver">
                <span class="dv-label">当前数据</span>
                <b class="dv-val tnum">{{ currentMeta ? currentMeta.patch : '—' }}</b>
                <span class="dv-sub tnum">{{ currentMeta ? `${currentMeta.date} · ${updateStore.active ? '运行时更新' : '安装包内置'}` : '—' }}</span>
              </div>
              <span class="data-arrow" aria-hidden="true"><AppIcon name="chevronRight" :size="16" :stroke="2.2" /></span>
              <div class="data-ver" :class="{ 'is-new': hasUpdate, 'is-ok': upToDate }">
                <span class="dv-label">最新版本</span>
                <b class="dv-val tnum">{{ latestMeta ? latestMeta.patch : updateStore.checking ? '…' : '—' }}</b>
                <span class="dv-sub tnum">{{
                  latestMeta
                    ? latestMeta.date
                    : updateStore.checking
                      ? '正在检查…'
                      : updateStore.fetchPaused
                        ? '已暂停抓取'
                        : '尚未检查'
                }}</span>
              </div>
              <span class="status-tag" :class="{ 'is-busy': busy, 'is-fresh': updateStore.active && !busy, 'is-paused': updateStore.fetchPaused }">{{ updateStatusText }}</span>
              <div class="data-actions">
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
              </div>
            </div>

            <p class="data-note">
              <template v-if="updateStore.fetchPaused">开发阶段已暂停 101 数据抓取（避免触发风控），当前使用安装包内置数据；恢复后启动时自动检查（6 小时节流）。</template>
              <template v-else-if="!updateStore.available">当前为浏览器预览，自动更新仅在桌面版可用。</template>
              <template v-else-if="checkResult && checkResult.checkedAt">上次检查 {{ fmtAgo(checkResult.checkedAt) }}（{{ fmtDateTime(checkResult.checkedAt) }}）</template>
              <template v-else>启动时自动检查（6 小时节流），发现新数据后可一键同步；失败保留现有数据并说明原因。</template>
            </p>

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
                  101 访问受限，已按限流规则冷却等待约 {{ progress.waitSeconds }} 秒后自动重试；当前数据仍可正常使用。
                </template>
                <template v-else>
                  网络连接波动，{{ progress.waitSeconds }} 秒后自动重试；已完成的进度会保留。
                </template>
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
                  <button type="button" class="flat-btn is-ghost notice-btn" @click="onDismissError">知道了</button>
                </div>
              </div>
            </div>

            <!-- 上次更新记录（精简：一行摘要 + 可展开明细） -->
            <div class="update-log">
              <div class="log-head">
                <h3>上次更新记录</h3>
                <span v-if="reportSummary">上次更新 {{ reportSummary.updatedAt }}</span>
                <span v-else>尚无应用内更新记录</span>
              </div>
              <template v-if="reportSummary">
                <dl class="log-grid">
                  <div><dt>榜首英雄</dt><dd>{{ reportSummary.topHero }}</dd></div>
                  <div><dt>榜首海克斯</dt><dd>{{ reportSummary.topAug }}</dd></div>
                  <div><dt>数据校验</dt><dd>{{ report.validation && report.validation.ok ? '通过' : '未通过' }} · {{ reportSummary.stats }}</dd></div>
                  <div><dt>抓取统计</dt><dd class="tnum">{{ reportSummary.requests }}</dd></div>
                  <div><dt>图标补齐</dt><dd>{{ reportSummary.icons }}<template v-if="reportSummary.missing.length">；缺失 {{ reportSummary.missing.length }} 个：{{ reportSummary.missing.join('、') }}</template><template v-else>；无缺失图标</template></dd></div>
                </dl>
                <details class="log-details">
                  <summary>查看版本变化明细（{{ report.changes ? report.changes.length : 0 }} 项）</summary>
                  <ul class="change-list log-changes">
                    <li v-for="ch in report.changes" :key="ch.key" :class="{ 'is-changed': ch.changed }">
                      <span class="ch-label">{{ ch.label }}</span>
                      <b class="ch-value tnum">{{ ch.from }} → {{ ch.to }}</b>
                      <em class="ch-flag">{{ ch.changed ? '已更新' : '未变' }}</em>
                    </li>
                  </ul>
                </details>
              </template>
              <p v-else class="log-empty">
                尚未在应用内更新过数据，当前使用安装包内置数据（{{ currentMeta ? currentMeta.patch : '—' }} · {{ currentMeta ? currentMeta.date : '—' }}）。
              </p>
            </div>
          </section>

          <hr class="sec-divider" />

          <!-- 桌面体验 -->
          <section id="sec-desktop" class="settings-section desktop-card enter-up" style="--i: 2" aria-labelledby="settings-desktop">
            <header class="sec-head">
              <span class="sec-icon"><AppIcon name="keyboard" :size="17" :stroke="1.9" /></span>
              <div class="sec-titles">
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
                      <kbd class="kbd keycap">{{ tok }}</kbd>
                      <i v-if="i < shortcutTokens(desktopStore.shortcut).length - 1" class="key-plus" aria-hidden="true">+</i>
                    </template>
                  </template>
                  <span v-else class="recording-text">快捷键已停用</span>
                </div>
                <div class="shortcut-actions">
                  <button v-if="!recording" type="button" class="flat-btn shortcut-btn" :disabled="!desktopStore.available || shortcutSaving" @click="startRecording">修改</button>
                  <button v-else type="button" class="flat-btn shortcut-btn" @click="cancelRecording">取消</button>
                  <button
                    v-if="!recording && desktopStore.available && desktopStore.shortcut !== DEFAULT_SHORTCUT"
                    type="button"
                    class="flat-btn is-ghost shortcut-btn"
                    :disabled="shortcutSaving"
                    @click="onUseDefaultShortcut"
                  >恢复默认</button>
                  <button
                    v-if="!recording && desktopStore.available && desktopStore.shortcut"
                    type="button"
                    class="flat-btn is-ghost shortcut-btn"
                    :disabled="shortcutSaving"
                    @click="onClearShortcut"
                  >停用</button>
                </div>
              </div>
              <p class="desktop-state">
                默认 {{ DEFAULT_SHORTCUT }}。新快捷键至少需要包含 Ctrl / Alt / Shift 之一（或单独使用 F1–F24）；若已被其它程序占用会提示原因并自动恢复原快捷键。
              </p>
              <p v-if="desktopStore.shortcutError" class="desktop-alert is-error">{{ desktopStore.shortcutError }}</p>
              <p v-if="desktopNotice" class="desktop-alert" :class="desktopNoticeKind === 'error' ? 'is-error' : 'is-ok'">{{ desktopNotice }}</p>
            </div>
          </section>

          <hr class="sec-divider" />

          <!-- 关于 -->
          <section id="sec-about" class="settings-section about-card enter-up" style="--i: 3" aria-labelledby="settings-about">
            <header class="sec-head">
              <span class="sec-icon"><AppIcon name="info" :size="17" :stroke="1.9" /></span>
              <div class="sec-titles">
                <h2 id="settings-about">关于</h2>
                <p>海克斯档案 · 应用版本、应用更新与更新日志。</p>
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
                <button type="button" class="flat-btn is-ghost about-btn" @click="showChangelog = true">
                  <AppIcon name="book" :size="14" :stroke="2" />
                  查看更新日志
                </button>
                <button type="button" class="flat-btn about-btn" @click="navigate('about')">
                  <AppIcon name="info" :size="14" :stroke="2" />
                  关于页
                </button>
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
          </section>
        </div>
      </div>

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

/* ---- 左侧固定导航 + 右侧连续内容 ---- */
.settings-layout {
  display: grid;
  grid-template-columns: 172px minmax(0, 1fr);
  gap: 22px;
  align-items: start;
}

.settings-nav {
  position: sticky;
  top: 4px;
  align-self: start;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* 分区导航：与 PillSegmented 同款平面滑动胶囊（实心主色选中块 + 白字） */
.sec-nav {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: var(--seg-pad);
  border-radius: var(--radius-inner);
  background: var(--seg-track);
}

.sec-nav-pill {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  border-radius: var(--seg-radius);
  background: var(--grad-highlight);
  box-shadow: 0 6px 16px -6px var(--primary-shadow);
  pointer-events: none;
  will-change: transform, width, height;
}

.sec-nav-pill.is-ready {
  transition:
    transform 280ms var(--ease-spring),
    width 280ms var(--ease-spring),
    height 280ms var(--ease-spring),
    opacity 160ms ease;
}

.sec-pill {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  height: var(--seg-h);
  padding: 0 var(--seg-px);
  border-radius: var(--seg-radius);
  color: var(--text-2);
  font-size: var(--seg-font);
  line-height: 1;
  font-weight: 600;
  white-space: nowrap;
  transition: color var(--dur-fast) ease-out;
}

.sec-pill:hover:not(.is-active) {
  color: var(--text-1);
}

.sec-pill.is-active {
  color: var(--on-primary);
  font-weight: 700;
}

.nav-foot {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px 4px;
  font-size: 12px;
  line-height: 17px;
  color: var(--text-3);
}

.nav-foot .tnum {
  font-weight: 700;
  color: var(--text-2);
}

.settings-content {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.settings-section {
  padding: 0;
  scroll-margin-top: 6px;
}

.sec-divider {
  border: none;
  border-top: 1px solid var(--divider);
  margin: 22px 0 18px;
}

.sec-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--divider);
}

.sec-icon {
  width: 32px;
  height: 32px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  border: 1px solid var(--border-pink);
  color: var(--primary-text);
}

.sec-titles {
  min-width: 0;
  flex: 1;
}

.sec-titles h2 {
  margin: 0;
  font-size: 16px;
  line-height: 22px;
  font-weight: 700;
  color: var(--text-1);
}

.sec-titles p {
  margin: 2px 0 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

.setting-block {
  padding-top: 14px;
}

.setting-block + .setting-block {
  margin-top: 14px;
  border-top: 1px dashed var(--divider);
}

.block-label {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 10px;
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
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.block-sub + .block-sub {
  margin-top: 12px;
}

.sub-label {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

/* ---- 主题 / 强调色：同宽同高同规范的选择卡 ---- */
.choice-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.choice-card {
  position: relative;
  display: flex;
  height: 92px;
  padding: 10px;
  border-radius: var(--radius-inner);
  background: var(--bg-surface);
  border: 1.5px solid var(--border-pink);
  box-shadow: none;
  text-align: left;
  transition:
    border-color 140ms ease-out,
    background-color 140ms ease-out,
    box-shadow 140ms ease-out;
}

.choice-card:hover {
  border-color: var(--border-pink-strong);
}

.choice-card.is-active {
  border-color: var(--primary);
  background: var(--accent-soft);
  box-shadow: 0 0 0 3px var(--primary-ring);
}

.choice-check {
  position: absolute;
  top: 7px;
  right: 7px;
  z-index: 2;
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--primary);
  color: var(--on-primary);
  opacity: 0;
  transform: scale(0.6);
  transition:
    opacity 140ms ease-out,
    transform 160ms var(--ease-spring);
}

.choice-card.is-active .choice-check {
  opacity: 1;
  transform: none;
}

/* 主题预览：真实小界面示意（侧栏 + 顶栏 + 卡片缩略） */
.theme-option {
  flex-direction: column;
  justify-content: space-between;
}

.theme-preview {
  position: relative;
  display: block;
  height: 46px;
  flex: none;
  border-radius: var(--radius-control);
  overflow: hidden;
  border: 1px solid var(--tp-border);
  background: var(--tp-canvas);
}

.theme-preview.light {
  --tp-canvas: #fdf0f4;
  --tp-side: rgba(255, 255, 255, 0.62);
  --tp-surface: #ffffff;
  --tp-line: #ebe1f2;
  --tp-track: #f4eef3;
  --tp-border: #e4dbf3;
}

.theme-preview.dark {
  --tp-canvas: #15121c;
  --tp-side: rgba(38, 33, 50, 0.72);
  --tp-surface: #1e1a28;
  --tp-line: #3a3352;
  --tp-track: #2a2436;
  --tp-border: #2d2639;
}

/* 深色设置页里，未选中的「浅色」预览降低亮度，避免成为最亮色块 */
[data-theme='dark'] .theme-option:not(.is-active) .theme-preview.light {
  filter: brightness(0.68) saturate(0.82);
}

.tp-side {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 23%;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 5px 4px;
  background: var(--tp-side);
  border-right: 1px solid var(--tp-border);
}

.tp-logo {
  display: block;
  width: 10px;
  height: 10px;
  border-radius: 3px;
  background: var(--primary);
}

.tp-nav {
  display: block;
  height: 4px;
  border-radius: 2px;
  background: var(--tp-line);
}

.tp-nav.is-on {
  background: var(--primary);
  opacity: 0.85;
}

.tp-main {
  position: absolute;
  left: 23%;
  right: 0;
  top: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
}

.tp-top {
  height: 30%;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 0 5px;
  background: var(--tp-surface);
  border-bottom: 1px solid var(--tp-border);
}

.tp-search {
  display: block;
  flex: 1;
  height: 5px;
  border-radius: 3px;
  background: var(--tp-track);
}

.tp-dot {
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--primary);
  opacity: 0.7;
}

.tp-cards {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 3px;
  padding: 4px 5px;
}

.tp-card {
  display: block;
  border-radius: 3px;
  background: var(--tp-surface);
  border: 1px solid var(--tp-border);
}

.tp-card:first-child {
  border-color: var(--primary);
}

.theme-name {
  display: flex;
  align-items: center;
  gap: 5px;
  padding-right: 22px;
  font-size: 12.5px;
  line-height: 17px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.theme-option.is-active .theme-name {
  color: var(--primary-text);
}

/* 强调色：与主题卡同宽同高，共用 .choice-card / .choice-check 规范 */
.accent-option {
  flex-direction: row;
  align-items: center;
  gap: 8px;
}

.accent-swatch {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 50%;
  background: var(--swatch);
  border: 1px solid color-mix(in srgb, var(--swatch) 75%, #000000 25%);
}

.accent-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding-right: 14px;
}

.accent-copy strong {
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  color: var(--text-1);
}

.accent-option.is-active .accent-copy strong {
  color: var(--primary-text);
}

.accent-copy small {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  font-family: var(--font-mono);
}

/* ---- 动效：紧凑分段 + 一行说明 ---- */
.motion-choices {
  border-radius: var(--radius-inner);
}

.motion-hint {
  margin: 8px 2px 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-3);
}

/* ---- 数据更新：一行说清 ---- */
.data-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 14px;
  margin-top: 14px;
  padding: 11px 14px;
  border-radius: var(--radius-inner);
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
}

.data-ver {
  display: flex;
  flex-direction: column;
  min-width: 96px;
}

.dv-label {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

.dv-val {
  font-size: 20px;
  line-height: 24px;
  font-weight: 700;
  color: var(--text-1);
  letter-spacing: -0.01em;
}

.data-ver.is-new .dv-val {
  color: var(--primary-text);
}

.data-ver.is-ok .dv-val {
  color: var(--win-text);
}

.dv-sub {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
}

.data-arrow {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--bg-surface);
  color: var(--text-3);
  flex: none;
}

.data-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.update-btn {
  height: 32px !important;
}

.update-btn :deep(.press-face) {
  height: 100%;
  padding: 0 13px;
  font-size: 12.5px;
}

.data-note {
  margin: 9px 2px 0;
  font-size: 12px;
  line-height: 17px;
  color: var(--text-3);
}

.status-tag {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-neutral);
  background: var(--bg-surface);
  color: var(--text-2);
  font-size: 12px;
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
  background: var(--bg-surface);
  color: var(--text-2);
}

.status-tag.is-busy {
  border-color: transparent;
  background: var(--primary);
  color: var(--on-primary);
}

/* 检查中限流 / 断网等待提示 */
.check-wait {
  margin: 9px 0 0;
  padding: 8px 11px;
  border-radius: var(--radius-control);
  background: var(--warn-soft);
  border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
  color: var(--warn-text);
  font-size: 12px;
  line-height: 17px;
  font-weight: 600;
}

/* 更新进度 */
.update-progress {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-inner);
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
  font-size: 12px;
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
  background: var(--primary);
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
  font-size: 12px;
  line-height: 17px;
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
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-inner);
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
  font-size: 12px;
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
  font-size: 12px;
}

.notice-btn :deep(.press-face) {
  height: 100%;
  font-size: 12px;
}

.error-list {
  margin: 4px 0 0;
  padding-left: 16px;
  font-size: 12px;
  line-height: 17px;
  color: var(--loss-text);
}

.resume-note {
  margin: 2px 0 0;
  font-size: 12px;
  line-height: 17px;
  color: var(--text-2);
}

/* 变化列表 */
.change-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px 10px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}

.change-list li {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 4px 0;
  border-bottom: 1px dashed var(--divider);
}

.ch-label {
  flex: none;
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.ch-value {
  min-width: 0;
  flex: 1;
  font-size: 12px;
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
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.change-list li.is-changed .ch-flag {
  background: var(--primary);
  color: var(--on-primary);
}

/* 上次更新记录（精简） */
.update-log {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed var(--divider);
}

.log-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
}

.log-head h3 {
  margin: 0;
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  color: var(--text-1);
}

.log-head span {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.log-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
  margin: 0;
  padding: 0;
}

.log-grid > div {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 5px 2px;
  border-bottom: 1px solid var(--divider);
}

.log-grid > div:last-child {
  border-bottom-color: transparent;
}

.log-grid dt {
  flex: none;
  width: 64px;
  font-size: 12px;
  color: var(--text-3);
}

.log-grid dd {
  margin: 0;
  min-width: 0;
  font-size: 12px;
  line-height: 16.5px;
  font-weight: 500;
  color: var(--text-1);
  overflow-wrap: anywhere;
}

.log-details {
  margin-top: 6px;
}

.log-details summary {
  cursor: pointer;
  font-size: 12px;
  line-height: 18px;
  color: var(--primary-text);
  font-weight: 600;
  list-style: none;
}

.log-details summary::-webkit-details-marker {
  display: none;
}

.log-details summary::before {
  content: '▸ ';
}

.log-details[open] summary::before {
  content: '▾ ';
}

.log-changes {
  grid-template-columns: minmax(0, 1fr);
  margin-top: 6px;
}

.log-empty {
  margin: 0;
  font-size: 12px;
  line-height: 17px;
  color: var(--text-3);
}

/* ---- 桌面体验 ---- */
.desktop-row {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding-top: 14px;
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
  font-size: 12px;
  line-height: 17.5px;
  color: var(--text-2);
}

.desktop-state {
  margin: 7px 0 0;
  font-size: 12px;
  line-height: 17px;
  color: var(--text-3);
}

.desktop-block {
  margin-top: 14px;
  padding-top: 14px;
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
  box-shadow: 0 1px 3px var(--press-shadow);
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
  border-radius: var(--radius-inner);
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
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

/* 快捷键大键帽：沿用全局 .kbd 外观，仅放大尺寸 */
.keycap {
  min-width: 34px;
  height: 30px;
  padding: 0 10px;
  font-size: 13px;
  font-weight: 700;
  color: var(--text-1);
}

.key-plus {
  font-style: normal;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
}

.recording-text {
  font-size: 12px;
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
  padding: 0 10px;
  font-size: 12px;
}

.desktop-alert {
  margin: 8px 0 0;
  padding: 7px 10px;
  border-radius: var(--radius-control);
  font-size: 12px;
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

/* ---- 关于 ---- */
.about-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-top: 14px;
}

.about-copy {
  min-width: 0;
}

.about-copy h3 {
  margin: 0;
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  color: var(--text-1);
}

.about-copy p {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 17px;
  color: var(--text-3);
}

.about-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  flex: none;
}

.about-btn {
  height: 32px;
  font-size: 12px;
}

.about-note {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 10px 0 0;
  padding: 9px 12px;
  border-radius: var(--radius-control);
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

.changelog-overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 24px;
  background: color-mix(in srgb, #1a1020 44%, transparent);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.changelog-panel {
  width: min(580px, 100%);
  max-height: min(78vh, 660px);
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-window);
  background: var(--bg-surface);
  border: 1px solid var(--border-pink);
  box-shadow: var(--shadow-modal);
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
  font-size: 12px;
  color: var(--text-3);
}

.changelog-close {
  width: 30px;
  height: 30px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-control);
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
  font-size: 12px;
  color: var(--text-3);
}

.changelog-tag {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  border: 1px solid var(--border-pink);
  font-size: 12px;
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

@media (max-width: 980px) {
  .settings-layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .settings-nav {
    position: static;
    flex-direction: row;
    align-items: center;
  }
  .sec-nav {
    flex-direction: row;
    width: auto;
  }
  .nav-foot {
    margin-left: auto;
    flex-direction: row;
    gap: 8px;
  }
  .about-row {
    flex-direction: column;
    gap: 10px;
  }
}

@media (max-width: 760px) {
  .choice-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .data-actions {
    margin-left: 0;
  }
  .change-list {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
