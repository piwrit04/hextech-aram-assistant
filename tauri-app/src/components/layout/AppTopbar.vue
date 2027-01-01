<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import ThemeToggle from '../ui/ThemeToggle.vue'
import WindowControls from './WindowControls.vue'
import { useRankingData } from '../../services/rankingData'
import { rankingStore } from '../../composables/useRankingStore'
import { useRoute } from '../../composables/useRoute'

const { data } = useRankingData()
const { route, navigate } = useRoute()
const meta = computed(() => data.value?.meta || null)
const searching = ref(false)
const inputEl = ref(null)

// 搜索词按当前标签页各自保存：英雄页搜英雄 / 称号 / 定位，海克斯页搜名称 / 效果
const keyword = computed({
  get: () => rankingStore.query[rankingStore.tab],
  set: (value) => {
    rankingStore.query[rankingStore.tab] = value
    // 在详情 / 攻略 / 设置页输入关键词时，直接回到排行页筛选
    if (value && route.name !== 'ranking') navigate('ranking')
  },
})

function clearKeyword() {
  keyword.value = ''
  inputEl.value?.focus()
}

function onSearchEsc(event) {
  event.stopPropagation()
  if (keyword.value) clearKeyword()
  else inputEl.value?.blur()
}

function onKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    inputEl.value?.focus()
    inputEl.value?.select()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <header class="topbar" data-tauri-drag-region>
    <label class="search" :class="{ 'has-value': keyword.length > 0 }">
      <AppIcon name="search" :size="16" :stroke="1.9" class="search-icon" />
      <input
        ref="inputEl"
        v-model="keyword"
        class="search-input"
        type="text"
        placeholder="搜索英雄或海克斯…"
        autocomplete="off"
        spellcheck="false"
        aria-label="搜索英雄或海克斯"
        @focus="searching = true"
        @blur="searching = false"
        @keydown.esc="onSearchEsc"
      />
      <button v-if="keyword" type="button" class="search-clear" title="清空搜索" aria-label="清空搜索" @click.prevent="clearKeyword">
        <AppIcon name="x" :size="13" :stroke="2.1" />
      </button>
      <kbd v-else class="search-kbd" aria-hidden="true">Ctrl K</kbd>
    </label>

    <div class="topbar-right">
      <div class="meta-chip" :class="{ 'is-loading': !meta }" :title="meta ? '数据来源：' + meta.source : '数据加载中'">
        <span class="live-dot" aria-hidden="true"></span>
        <template v-if="meta">
          <span class="meta-region">{{ meta.region }}</span>
          <i aria-hidden="true">·</i>
          <span class="meta-version tnum">{{ meta.patch }}</span>
          <i aria-hidden="true">·</i>
          <span class="meta-date tnum">{{ meta.date }}</span>
        </template>
        <span v-else class="meta-loading">数据加载中…</span>
      </div>

      <ThemeToggle />
      <WindowControls />
    </div>
  </header>
</template>

<style scoped>
.topbar {
  height: var(--topbar-h);
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 10px 0 24px;
}

.search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 340px;
  max-width: 46vw;
  height: 36px;
  padding: 0 10px 0 12px;
  border-radius: var(--radius-control);
  background: var(--bg-surface);
  border: 1px solid var(--border-pink);
  box-shadow: var(--shadow-control);
  transition:
    border-color var(--dur-fast) ease-out,
    box-shadow var(--dur-fast) ease-out;
}

.search:hover {
  border-color: var(--border-pink-strong);
}

.search:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--pink-tint-soft);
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
  font-size: 13px;
  color: var(--text-1);
  user-select: text;
  -webkit-user-select: text;
}
.search-input::placeholder {
  color: var(--text-3);
}

.search-kbd {
  flex: none;
  padding: 2px 6px;
  border-radius: 6px;
  border: 1px solid var(--border-pink);
  background: var(--bg-subtle);
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 14px;
  letter-spacing: 0.02em;
  transition: opacity var(--dur-fast) ease-out;
}
.search:focus-within .search-kbd {
  opacity: 0;
}

.search-clear {
  flex: none;
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  color: var(--text-3);
  transition:
    background var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}
.search-clear:hover {
  background: var(--pink-tint);
  color: var(--primary-text);
}

.topbar-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 9px;
  flex: none;
}

.meta-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px 0 10px;
  border-radius: var(--radius-pill);
  background: var(--bg-surface);
  border: 1px solid var(--border-pink);
  box-shadow: var(--shadow-control);
  font-size: 12px;
  white-space: nowrap;
}

.meta-chip i {
  font-style: normal;
  color: var(--border-pink-strong);
}

.meta-region {
  font-weight: 600;
  color: var(--text-1);
}

.meta-version {
  font-weight: 600;
  color: var(--primary-text);
}

.meta-date {
  color: var(--text-3);
  font-weight: 500;
}

.meta-loading {
  color: var(--text-3);
}

.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--win);
  box-shadow: 0 0 0 3px var(--win-soft);
  flex: none;
}

@media (max-width: 1180px) {
  .search {
    width: 290px;
  }
}

@media (max-width: 1060px) {
  .meta-date,
  .meta-chip i:last-of-type {
    display: none;
  }
}
</style>
