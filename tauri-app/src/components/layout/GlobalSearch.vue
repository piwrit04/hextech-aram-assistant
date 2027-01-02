<script setup>
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import { useRankingData } from '../../services/rankingData'
import { useRoute } from '../../composables/useRoute'
import { iconSrc } from '../../services/icons'

// 全局搜索（方案 B，对齐狸Sir工具箱）：
// 关闭态 = 顶栏内居中的 384px 搜索按钮（“搜索…” + Ctrl K 键帽）；
// 打开态（点击 / Ctrl+K）= 遮罩 + 480px 浮窗（标题栏可拖拽，位置记在 localStorage，双击标题栏回中）。
// 结果按英雄 / 海克斯分组（每组最多 6 条），↑↓ 选择、Enter 跳转详情、Esc / 点遮罩关闭。
const LIMIT = 6
const STORAGE_KEY = 'hexarchive.search-window'
const LEVEL_LABEL = { prismatic: '棱彩', gold: '黄金', silver: '白银', special: '特殊' }

const { data } = useRankingData()
const { navigate } = useRoute()

const modalOpen = ref(false)
const keyword = ref('')
const activeIndex = ref(0)
// null = 默认居中（顶部 100px）；否则为浮窗左上角坐标
const pos = ref(null)
const dragging = ref(false)

const triggerEl = ref(null)
const panelEl = ref(null)
const inputEl = ref(null)

const query = computed(() => keyword.value.trim().toLowerCase())

const heroMatches = computed(() => {
  const d = data.value
  if (!d) return []
  const q = query.value
  const list = d.heroes
    .filter((h) => {
      if (!q) return false
      return `${h.name} ${h.title} ${(h.roles || []).join(' ')}`.toLowerCase().includes(q)
    })
    .sort((a, b) => a.rank - b.rank)
  return list.slice(0, LIMIT).map((h) => ({
    key: `hero-${h.id}`,
    type: 'hero',
    id: h.id,
    name: h.name,
    sub: `${h.title} · ${(h.roles || []).join(' / ')}`,
    icon: iconSrc('champ', h.id),
  }))
})

const augmentMatches = computed(() => {
  const d = data.value
  if (!d) return []
  const q = query.value
  const list = d.augments
    .filter((a) => {
      if (!q) return false
      return `${a.name} ${a.desc || ''}`.toLowerCase().includes(q)
    })
    .sort((a, b) => a.rank - b.rank)
  return list.slice(0, LIMIT).map((a) => ({
    key: `aug-${a.id}`,
    type: 'augment',
    id: a.id,
    name: a.name,
    sub: `${LEVEL_LABEL[a.level] || '海克斯'} · ${a.desc || ''}`,
    icon: iconSrc('aug', a.id),
  }))
})

const groups = computed(() => {
  const out = []
  if (heroMatches.value.length) out.push({ key: 'heroes', label: '英雄', items: heroMatches.value })
  if (augmentMatches.value.length) out.push({ key: 'augments', label: '海克斯', items: augmentMatches.value })
  return out
})
const flat = computed(() => groups.value.flatMap((g) => g.items))
const hasResults = computed(() => flat.value.length > 0)
const activeKey = computed(() => flat.value[activeIndex.value]?.key || '')
const hasKeyword = computed(() => keyword.value.trim().length > 0)

watch(query, () => {
  activeIndex.value = 0
})

const panelStyle = computed(() => {
  if (!pos.value) return { left: '50%', top: '100px', transform: 'translateX(-50%)' }
  return { left: pos.value.left + 'px', top: pos.value.top + 'px', transform: 'none' }
})

function clampPos(left, top) {
  const el = panelEl.value
  const w = el && el.offsetWidth ? el.offsetWidth : 480
  const h = el && el.offsetHeight ? el.offsetHeight : 220
  const maxX = Math.max(8, window.innerWidth - w - 8)
  const maxY = Math.max(8, window.innerHeight - h - 8)
  return { left: Math.min(Math.max(8, left), maxX), top: Math.min(Math.max(8, top), maxY) }
}

function loadPos() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw)
    if (p && Number.isFinite(p.left) && Number.isFinite(p.top)) return { left: p.left, top: p.top }
  } catch {
    /* 损坏的本地记录直接忽略 */
  }
  return null
}

function savePos() {
  try {
    if (pos.value) localStorage.setItem(STORAGE_KEY, JSON.stringify(pos.value))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* 存不进去不影响使用 */
  }
}

function focusInput() {
  const el = inputEl.value
  if (!el) return
  el.focus()
  el.select()
}

function openModal() {
  keyword.value = ''
  activeIndex.value = 0
  pos.value = loadPos()
  modalOpen.value = true
  nextTick(() => {
    if (pos.value) pos.value = clampPos(pos.value.left, pos.value.top)
    focusInput()
  })
}

function closeModal() {
  if (!modalOpen.value) return
  modalOpen.value = false
  keyword.value = ''
  activeIndex.value = 0
  dragging.value = false
  nextTick(() => triggerEl.value?.focus?.())
}

function clearKeyword() {
  keyword.value = ''
  inputEl.value?.focus()
}

function setActiveByKey(key) {
  const i = flat.value.findIndex((item) => item.key === key)
  if (i >= 0) activeIndex.value = i
}

function selectItem(item) {
  if (!item) return
  closeModal()
  if (item.type === 'hero') navigate('hero', { id: item.id })
  else navigate('augment', { id: item.id })
}

function onInputKeydown(event) {
  if (event.isComposing) return
  const key = event.key
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    if (!flat.value.length) return
    event.preventDefault()
    const n = flat.value.length
    const delta = key === 'ArrowDown' ? 1 : -1
    activeIndex.value = (activeIndex.value + delta + n) % n
    nextTick(() => {
      panelEl.value?.querySelector('.search-result.is-active')?.scrollIntoView({ block: 'nearest' })
    })
    return
  }
  if (key === 'Enter') {
    if (flat.value.length) {
      event.preventDefault()
      selectItem(flat.value[activeIndex.value])
    }
    return
  }
  if (key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeModal()
  }
}

/* ---------- 拖拽：按住 40px 标题栏移动；位置夹在视口内 8px；松手后记住位置 ---------- */
let drag = null

function onHeadPointerDown(event) {
  if (event.button !== undefined && event.button !== 0) return
  if (event.target.closest('button')) return
  const el = panelEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  drag = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    left: rect.left,
    top: rect.top,
    moved: false,
  }
  window.addEventListener('pointermove', onHeadPointerMove)
  window.addEventListener('pointerup', onHeadPointerUp)
  window.addEventListener('pointercancel', onHeadPointerUp)
}

function onHeadPointerMove(event) {
  if (!drag || event.pointerId !== drag.pointerId) return
  const dx = event.clientX - drag.startX
  const dy = event.clientY - drag.startY
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < 3) return
    drag.moved = true
    dragging.value = true
  }
  event.preventDefault()
  pos.value = clampPos(drag.left + dx, drag.top + dy)
}

function onHeadPointerUp(event) {
  if (drag && event && event.pointerId !== undefined && event.pointerId !== drag.pointerId) return
  if (drag && drag.moved) savePos()
  drag = null
  dragging.value = false
  window.removeEventListener('pointermove', onHeadPointerMove)
  window.removeEventListener('pointerup', onHeadPointerUp)
  window.removeEventListener('pointercancel', onHeadPointerUp)
}

function onHeadDblClick(event) {
  if (event.target.closest('button')) return
  pos.value = null
  savePos()
}

function onWindowResize() {
  if (pos.value) pos.value = clampPos(pos.value.left, pos.value.top)
}

// Ctrl / Cmd + K：开关浮窗；Esc：关闭（在详情页也要拦住，避免触发返回上一页）
function onGlobalKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (modalOpen.value) closeModal()
    else openModal()
    return
  }
  if (event.key === 'Escape' && modalOpen.value) {
    event.preventDefault()
    event.stopImmediatePropagation()
    closeModal()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
  window.addEventListener('resize', onWindowResize)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('resize', onWindowResize)
  onHeadPointerUp()
})
</script>

<template>
  <!-- 关闭态：顶栏内居中的搜索按钮 -->
  <button
    v-if="!modalOpen"
    ref="triggerEl"
    type="button"
    class="search-trigger"
    aria-label="打开全局搜索"
    aria-haspopup="dialog"
    @click="openModal"
  >
    <AppIcon name="search" :size="15" :stroke="1.9" class="st-icon" />
    <span class="st-text">搜索英雄或海克斯…</span>
    <kbd class="kbd st-kbd" aria-hidden="true">Ctrl K</kbd>
  </button>

  <!-- 打开态：遮罩 + 可拖拽浮窗 -->
  <Transition name="search-modal">
    <div v-if="modalOpen" class="search-overlay" @pointerdown.self="closeModal">
      <section
        ref="panelEl"
        class="search-panel"
        :class="{ 'is-dragging': dragging }"
        :style="panelStyle"
        role="dialog"
        aria-modal="true"
        aria-label="全局搜索"
      >
        <header class="search-head" @pointerdown="onHeadPointerDown" @dblclick="onHeadDblClick">
          <AppIcon name="grip" :size="16" :stroke="2" class="sh-grip" />
          <span class="sh-title">全局搜索</span>
          <span class="sh-right">
            <kbd class="kbd sh-esc" aria-hidden="true">Esc</kbd>
            <button type="button" class="search-close" v-tip="'关闭'" aria-label="关闭搜索" @click="closeModal">
              <AppIcon name="x" :size="14" :stroke="2.1" />
            </button>
          </span>
        </header>

        <div class="search-field">
          <AppIcon name="search" :size="17" :stroke="1.9" class="sf-icon" />
          <input
            ref="inputEl"
            v-model="keyword"
            class="search-input"
            type="text"
            placeholder="搜索英雄或海克斯…"
            autocomplete="off"
            spellcheck="false"
            aria-label="搜索英雄或海克斯"
            role="combobox"
            aria-autocomplete="list"
            :aria-expanded="hasResults && hasKeyword"
            aria-controls="global-search-results"
            @keydown="onInputKeydown"
          />
          <button
            v-if="keyword"
            type="button"
            class="search-clear"
            v-tip="'清空搜索'"
            aria-label="清空搜索"
            @click="clearKeyword"
          >
            <AppIcon name="x" :size="13" :stroke="2.1" />
          </button>
        </div>

        <div id="global-search-results" class="search-body" role="listbox" aria-label="搜索结果">
          <template v-if="hasKeyword && hasResults">
            <div v-for="group in groups" :key="group.key" class="search-group" :data-group="group.key">
              <div class="search-group-head">
                <span>{{ group.label }}</span>
                <span class="search-group-count tnum">{{ group.items.length }}</span>
              </div>
              <button
                v-for="item in group.items"
                :key="item.key"
                type="button"
                class="search-result"
                :class="{ 'is-active': activeKey === item.key }"
                role="option"
                :aria-selected="activeKey === item.key"
                :data-key="item.key"
                @mouseenter="setActiveByKey(item.key)"
                @mousedown.prevent
                @click="selectItem(item)"
              >
                <img v-if="item.type === 'hero'" class="res-icon res-avatar" :src="item.icon" alt="" draggable="false" />
                <img v-else class="res-icon res-aug" :src="item.icon" alt="" draggable="false" />
                <span class="res-lines">
                  <span class="res-name">{{ item.name }}</span>
                  <span class="res-sub">{{ item.sub }}</span>
                </span>
                <AppIcon name="chevronRight" :size="14" :stroke="2" class="res-arrow" />
              </button>
            </div>
          </template>

          <div v-else-if="hasKeyword" class="search-empty">
            <span class="search-empty-icon"><AppIcon name="search" :size="18" :stroke="1.9" /></span>
            <strong>未找到「{{ keyword.trim() }}」</strong>
            <p>试试英雄名、称号、定位，或海克斯名称与效果关键词</p>
          </div>

          <div v-else class="search-empty">
            <span class="search-empty-icon"><AppIcon name="search" :size="18" :stroke="1.9" /></span>
            <strong>输入关键词开始搜索</strong>
            <p>英雄名、称号、定位，或海克斯名称与效果关键词</p>
          </div>
        </div>

        <footer class="search-foot">
          <span class="sf-hint">拖动顶部标题栏可移动窗口 · 双击标题栏回到中间</span>
          <span class="sf-count tnum">{{ hasKeyword ? `共 ${flat.length} 条` : '英雄 / 海克斯' }}</span>
        </footer>
      </section>
    </div>
  </Transition>
</template>

<style scoped>
/* ===== 关闭态：顶栏中央 384px 搜索按钮 ===== */
.search-trigger {
  position: fixed;
  top: 10px;
  left: calc(var(--sidebar-w) + (100vw - var(--sidebar-w)) / 2);
  transform: translateX(-50%);
  z-index: 20;
  width: var(--search-w);
  max-width: calc(100vw - var(--sidebar-w) - 160px);
  height: 32px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 6px 0 11px;
  border-radius: var(--radius-nav);
  background: var(--bg-surface);
  border: 1px solid var(--border-pink-strong);
  box-shadow: var(--shadow-control);
  color: var(--text-3);
  transition:
    border-color var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out,
    box-shadow var(--dur-fast) ease-out;
}

.search-trigger:hover {
  border-color: var(--accent);
  color: var(--text-1);
  box-shadow: var(--shadow-card);
}

.st-icon {
  flex: none;
  color: var(--text-3);
}

.st-text {
  flex: 1;
  min-width: 0;
  text-align: left;
  font-size: 13px;
  line-height: 18px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.st-kbd {
  flex: none;
  height: 20px;
  min-width: 0;
  padding: 0 6px;
  font-size: 12px;
  border-bottom-width: 1px;
  box-shadow: none;
  color: var(--text-3);
}

/* ===== 打开态：遮罩 + 浮窗 ===== */
.search-overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(24, 18, 38, 0.22);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
}

.search-panel {
  position: fixed;
  width: min(var(--search-panel-w), calc(100vw - 16px));
  max-height: calc(100vh - 24px);
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  border: 1px solid var(--border-pink);
  box-shadow: var(--shadow-modal);
  overflow: hidden;
  will-change: transform, left, top;
}

.search-panel.is-dragging {
  user-select: none;
  box-shadow:
    0 0 0 1px var(--border-lavender),
    var(--shadow-modal);
}

/* 40px 标题栏：整条可拖 */
.search-head {
  flex: none;
  height: 40px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid var(--divider);
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}

.search-panel.is-dragging .search-head {
  cursor: grabbing;
}

.sh-grip {
  flex: none;
  color: var(--text-3);
}

.sh-title {
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  color: var(--text-2);
  letter-spacing: 0.02em;
}

.sh-right {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.sh-esc {
  height: 22px;
  min-width: 0;
  padding: 0 6px;
  font-size: 12px;
  border-bottom-width: 1px;
  box-shadow: none;
  color: var(--text-3);
}

.search-close {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-xs);
  color: var(--text-3);
  transition:
    background var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

.search-close:hover {
  background: var(--bg-hover);
  color: var(--text-1);
}

/* 44px 输入框 */
.search-field {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  margin: 12px 12px 4px;
  padding: 0 8px 0 12px;
  border-radius: var(--radius-inner);
  background: var(--bg-subtle);
  border: 1px solid transparent;
  transition:
    background var(--dur-fast) ease-out,
    border-color var(--dur-fast) ease-out,
    box-shadow var(--dur-fast) ease-out;
}

.search-field:focus-within {
  background: var(--bg-surface);
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--primary-ring);
}

.sf-icon {
  flex: none;
  color: var(--text-3);
  transition: color var(--dur-fast) ease-out;
}

.search-field:focus-within .sf-icon {
  color: var(--primary);
}

.search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
  outline: none;
  background: transparent;
  font-size: 14px;
  line-height: 20px;
  color: var(--text-1);
  user-select: text;
  -webkit-user-select: text;
}

.search-input::placeholder {
  color: var(--text-3);
}

.search-clear {
  flex: none;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-xs);
  color: var(--text-3);
  transition:
    background var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

.search-clear:hover {
  background: var(--bg-hover);
  color: var(--text-1);
}

/* 结果区 */
.search-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 8px 4px;
}

.search-body::-webkit-scrollbar {
  width: 6px;
}

.search-body::-webkit-scrollbar-thumb {
  border-radius: 3px;
  background: var(--scroll-thumb);
}

.search-group + .search-group {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid var(--table-divider);
}

.search-group-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px 4px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--text-3);
}

.search-group-count {
  margin-left: auto;
  padding: 0 6px;
  height: 18px;
  min-width: 18px;
  display: inline-grid;
  place-items: center;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  color: var(--primary-text);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0;
}

.search-result {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 7px 8px;
  border-radius: var(--radius-control);
  text-align: left;
  color: var(--text-1);
  transition: background-color var(--dur-fast) ease-out;
}

.search-result.is-active {
  background: var(--primary-wash);
}

.res-icon {
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: var(--radius-control);
  object-fit: cover;
}

.res-avatar {
  background: var(--bg-subtle);
  border: 1px solid var(--border-lavender);
}

.res-aug {
  padding: 2px;
  object-fit: contain;
  background: var(--aug-tile-bg);
  border: 1px solid var(--aug-tile-border);
  box-shadow: var(--aug-tile-shadow);
}

.res-lines {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.res-name {
  font-size: 13.5px;
  line-height: 18px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.search-result.is-active .res-name {
  color: var(--primary-text);
}

.res-sub {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.res-arrow {
  flex: none;
  color: var(--text-3);
  opacity: 0;
  transition:
    opacity var(--dur-fast) ease-out,
    transform var(--dur-fast) ease-out;
}

.search-result.is-active .res-arrow {
  opacity: 1;
  color: var(--primary);
  transform: translateX(2px);
}

/* 空态 */
.search-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 28px 16px 30px;
  text-align: center;
}

.search-empty-icon {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  margin-bottom: 6px;
  border-radius: var(--radius-inner);
  background: var(--accent-soft);
  border: 1px solid var(--border-lavender);
  color: var(--primary-text);
}

.search-empty strong {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  word-break: break-all;
}

.search-empty p {
  margin: 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

/* 底部提示条 */
.search-foot {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  border-top: 1px solid var(--divider);
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

.sf-hint {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-count {
  flex: none;
}

/* 浮窗进出：0.15s 淡入 + 轻微缩放 / 上收 */
.search-modal-enter-active,
.search-modal-leave-active {
  transition:
    opacity 150ms ease-out,
    transform 180ms var(--ease-out);
}

.search-modal-enter-from,
.search-modal-leave-to {
  opacity: 0;
  transform: scale(0.98) translateY(4px);
}
</style>
