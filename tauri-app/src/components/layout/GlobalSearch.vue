<script setup>
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import { useRankingData } from '../../services/rankingData'
import { useRoute } from '../../composables/useRoute'
import { iconSrc } from '../../services/icons'

// 全局悬浮搜索：fixed 顶部约 80px、按整个窗口水平居中、min(600px, 90vw)、可拖拽。
// 输入即展开结果下拉，按英雄 / 海克斯分组；↑↓ 选择、Enter 跳转、Esc 关闭、点击外部关闭。
const LIMIT = 6
const LEVEL_LABEL = { prismatic: '棱彩', gold: '黄金', silver: '白银', special: '特殊' }

const { data } = useRankingData()
const { navigate } = useRoute()

const rootEl = ref(null)
const inputEl = ref(null)
const keyword = ref('')
const focused = ref(false)
const open = ref(false)
const activeIndex = ref(0)
const dragging = ref(false)
// null = 默认停靠（顶部 80px 全窗口居中）；拖拽后记录左上角坐标
const pos = ref(null)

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

// 关键词或数据变化：同步下拉开关与高亮项
watch([query, () => !!data.value], () => {
  activeIndex.value = 0
  if (query.value) open.value = true
  else open.value = false
})

const rootStyle = computed(() => {
  if (!pos.value) return {}
  return { left: pos.value.left + 'px', top: pos.value.top + 'px', transform: 'none' }
})

// 拖到窗口下方时，下拉改为向上展开，避免被窗口底边裁掉
const popUp = computed(() => !!pos.value && pos.value.top + 200 > window.innerHeight - 80)

function setActiveByKey(key) {
  const i = flat.value.findIndex((item) => item.key === key)
  if (i >= 0) activeIndex.value = i
}

function focusInput() {
  const el = inputEl.value
  if (!el) return
  el.focus()
  el.select()
}

function onFocus() {
  focused.value = true
  if (query.value) open.value = true
}

function onBlur(event) {
  focused.value = false
  const next = event.relatedTarget
  if (next && rootEl.value && rootEl.value.contains(next)) return
  open.value = false
}

function clearKeyword() {
  keyword.value = ''
  open.value = false
  inputEl.value?.focus()
}

function selectItem(item) {
  if (!item) return
  open.value = false
  keyword.value = ''
  inputEl.value?.blur()
  if (item.type === 'hero') navigate('hero', { id: item.id })
  else navigate('augment', { id: item.id })
}

function onKeydown(event) {
  if (event.isComposing) return
  const key = event.key
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    if (!query.value) return
    event.preventDefault()
    if (!open.value) open.value = true
    const n = flat.value.length
    if (!n) return
    const delta = key === 'ArrowDown' ? 1 : -1
    activeIndex.value = (activeIndex.value + delta + n) % n
    nextTick(() => {
      rootEl.value?.querySelector('.search-result.is-active')?.scrollIntoView({ block: 'nearest' })
    })
    return
  }
  if (key === 'Enter') {
    if (open.value && flat.value.length) {
      event.preventDefault()
      selectItem(flat.value[activeIndex.value])
    }
    return
  }
  if (key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    if (open.value) open.value = false
    else if (keyword.value) keyword.value = ''
    else inputEl.value?.blur()
  }
}

/* ---------- 拖拽：按住面板移动超过 4px 才算拖拽，未移动时点击输入框仍正常聚焦 ---------- */
let drag = null

function clampPos(left, top) {
  const el = rootEl.value
  const w = el ? el.offsetWidth : 600
  const h = el ? el.offsetHeight : 44
  const maxX = Math.max(8, window.innerWidth - w - 8)
  const maxY = Math.max(8, window.innerHeight - h - 8)
  return { left: Math.min(Math.max(8, left), maxX), top: Math.min(Math.max(8, top), maxY) }
}

function onPointerDown(event) {
  if (event.button !== undefined && event.button !== 0) return
  if (event.target.closest('button')) return
  const panel = rootEl.value?.querySelector('.search')
  if (!panel) return
  const rect = panel.getBoundingClientRect()
  drag = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    left: rect.left,
    top: rect.top,
    moved: false,
  }
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
}

function onPointerMove(event) {
  if (!drag || event.pointerId !== drag.pointerId) return
  const dx = event.clientX - drag.startX
  const dy = event.clientY - drag.startY
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < 4) return
    drag.moved = true
    dragging.value = true
    open.value = false
    inputEl.value?.blur()
  }
  event.preventDefault()
  pos.value = clampPos(drag.left + dx, drag.top + dy)
}

function onPointerUp(event) {
  if (drag && event && event.pointerId !== undefined && event.pointerId !== drag.pointerId) return
  drag = null
  dragging.value = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
}

function resetPosition() {
  pos.value = null
}

// 双击面板边缘（图标 / 留白处）回到默认居中停靠
function onDblClick(event) {
  if (event.target.closest('input, button')) return
  resetPosition()
}

function onWindowResize() {
  if (pos.value) pos.value = clampPos(pos.value.left, pos.value.top)
}

// 点击外部关闭下拉
function onDocPointerDown(event) {
  if (!open.value) return
  if (rootEl.value && !rootEl.value.contains(event.target)) open.value = false
}

// Ctrl / Cmd + K 呼出搜索
function onGlobalKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    focusInput()
    if (query.value) open.value = true
  }
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
  window.addEventListener('pointerdown', onDocPointerDown, true)
  window.addEventListener('resize', onWindowResize)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('pointerdown', onDocPointerDown, true)
  window.removeEventListener('resize', onWindowResize)
  onPointerUp()
})
</script>

<template>
  <div
    ref="rootEl"
    class="gsearch"
    :class="{ 'is-dragging': dragging, 'is-docked': !pos, 'is-open': open }"
    :style="rootStyle"
    role="search"
  >
    <div class="search glass-layer" :class="{ 'has-value': keyword.length > 0 }" title="按住可拖拽移动 · 双击边缘归位" @pointerdown="onPointerDown" @dblclick="onDblClick">
      <AppIcon name="search" :size="18" :stroke="1.9" class="search-icon" />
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
        :aria-expanded="open"
        aria-controls="global-search-results"
        @focus="onFocus"
        @blur="onBlur"
        @keydown="onKeydown"
      />
      <button
        v-if="keyword"
        type="button"
        class="search-clear"
        title="清空搜索"
        aria-label="清空搜索"
        @pointerdown.stop
        @click="clearKeyword"
      >
        <AppIcon name="x" :size="13" :stroke="2.1" />
      </button>
      <kbd v-show="!focused && !keyword" class="kbd search-kbd" aria-hidden="true">Ctrl K</kbd>
      <kbd class="kbd search-esc" :class="{ 'is-dim': !focused && !keyword }" title="关闭搜索（Esc）" aria-hidden="true">Esc</kbd>
    </div>

    <Transition name="search-pop">
      <div v-if="open" id="global-search-results" class="search-pop glass-layer" :class="{ 'is-up': popUp }" role="listbox" aria-label="搜索结果">
        <template v-if="hasResults">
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
          <div class="search-foot">
            <span><b>↑</b><b>↓</b> 选择 · <b>Enter</b> 打开 · <b>Esc</b> 关闭</span>
            <span class="search-foot-count tnum">共 {{ flat.length }} 条</span>
          </div>
        </template>
        <div v-else class="search-empty">
          <span class="search-empty-icon"><AppIcon name="search" :size="18" :stroke="1.9" /></span>
          <strong>未找到「{{ keyword.trim() }}」</strong>
          <p>试试英雄名、称号、定位，或海克斯名称与效果关键词</p>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
/* 悬浮搜索根节点：fixed 顶部 80px，全窗口水平居中，宽 min(600px, 90vw) */
.gsearch {
  position: fixed;
  top: var(--search-top);
  left: 50%;
  transform: translateX(-50%);
  z-index: 40;
  width: min(var(--search-w), 90vw);
}

.search {
  display: flex;
  align-items: center;
  gap: 9px;
  height: var(--search-h);
  padding: 0 12px 0 16px;
  border-radius: var(--radius-search);
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(1.25);
  backdrop-filter: blur(var(--glass-blur)) saturate(1.25);
  border: 1px solid var(--glass-border);
  box-shadow:
    0 0 0 1px var(--glass-edge),
    var(--glass-shadow);
  cursor: grab;
  transition:
    border-color var(--dur-fast) ease-out,
    box-shadow var(--dur-fast) ease-out,
    background-color var(--dur-fast) ease-out;
}

.search:hover {
  border-color: var(--glass-border);
  background: color-mix(in srgb, var(--glass-bg) 70%, #ffffff 30%);
}

/* 聚焦：边框变粉 */
.search:focus-within {
  border-color: var(--primary);
  box-shadow:
    0 0 0 4px var(--primary-ring),
    var(--glass-shadow);
  cursor: text;
}

.gsearch.is-dragging .search {
  cursor: grabbing;
  user-select: none;
}

.search-icon {
  color: var(--text-3);
  flex: none;
  transition: color var(--dur-fast) ease-out;
}

.search:focus-within .search-icon,
.search.has-value .search-icon {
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
  color: var(--text-1);
  user-select: text;
  -webkit-user-select: text;
  cursor: inherit;
}

.search-input::placeholder {
  color: var(--text-3);
}

.search-kbd {
  height: 24px;
  font-size: 12px;
  flex: none;
}

.search-esc {
  height: 24px;
  font-size: 12px;
  flex: none;
  transition:
    opacity var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out,
    border-color var(--dur-fast) ease-out;
}

.search-esc.is-dim {
  opacity: 0.62;
}

.search-pop {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(var(--search-h) + 8px);
  max-height: min(460px, 62vh);
  overflow-y: auto;
  padding: 8px;
  border-radius: var(--radius-card);
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(1.25);
  backdrop-filter: blur(var(--glass-blur)) saturate(1.25);
  border: 1px solid var(--glass-border);
  box-shadow:
    0 0 0 1px var(--glass-edge),
    var(--glass-shadow);
}

.search-pop.is-up {
  top: auto;
  bottom: calc(100% + 8px);
}

.search-pop {
  scrollbar-width: thin;
  scrollbar-color: var(--scroll-thumb) transparent;
}

.search-pop::-webkit-scrollbar {
  width: 8px;
}

.search-pop::-webkit-scrollbar-track {
  background: transparent;
}

.search-pop::-webkit-scrollbar-thumb {
  background: var(--scroll-thumb);
  border-radius: var(--radius-pill);
  border: 2px solid transparent;
  background-clip: padding-box;
}

.search-pop::-webkit-scrollbar-thumb:hover {
  background: var(--scroll-thumb-hover);
  border: 2px solid transparent;
  background-clip: padding-box;
}

.search-group + .search-group {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--table-divider);
}

.search-group-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 6px;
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
  padding: 7px 10px;
  border-radius: var(--radius-inner);
  text-align: left;
  color: var(--text-1);
  transition:
    background-color var(--dur-fast) ease-out,
    box-shadow var(--dur-fast) ease-out;
}

.search-result.is-active {
  background: var(--grad-highlight-soft);
  box-shadow: inset 0 0 0 1px var(--border-lavender);
}

.res-icon {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: var(--radius-control);
  object-fit: cover;
}

.res-avatar {
  background: var(--bg-subtle);
  border: 1px solid var(--border-lavender);
}

.res-aug {
  width: 30px;
  height: 30px;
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

.search-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 6px;
  padding: 8px 10px 2px;
  border-top: 1px solid var(--table-divider);
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

.search-foot b {
  font-weight: 600;
  color: var(--text-2);
}

.search-foot-count {
  flex: none;
}

.search-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 26px 16px 24px;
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

.search-pop-enter-active,
.search-pop-leave-active {
  transition:
    opacity 150ms ease-out,
    transform 180ms var(--ease-out);
}

.search-pop-enter-from,
.search-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.99);
}

@media (prefers-reduced-motion: reduce) {
  html:not([data-motion='full']) .search-pop-enter-active,
  html:not([data-motion='full']) .search-pop-leave-active {
    transition-duration: 0.01ms;
  }
}
html[data-motion='reduce'] .search-pop-enter-active,
html[data-motion='reduce'] .search-pop-leave-active {
  transition-duration: 0.01ms;
}
</style>
