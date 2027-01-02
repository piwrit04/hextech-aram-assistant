<script setup>
import { computed, ref } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import SelectMenu from '../ui/SelectMenu.vue'
import PillSegmented from '../ui/PillSegmented.vue'
import { rankingStore, currentConfig } from '../../composables/useRankingStore'
import { useSlidingPill } from '../../composables/useSlidingPill'
import { ROLE_OPTIONS, QUALITY_OPTIONS, HERO_SORTS, AUGMENT_SORTS } from '../../constants/ranking'

const props = defineProps({
  loading: { type: Boolean, default: false },
  filtered: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
})

const TABS = [
  { key: 'heroes', label: '英雄排行', icon: 'trophy' },
  { key: 'augments', label: '海克斯排行', icon: 'sparkles' },
]

const isHeroes = computed(() => rankingStore.tab === 'heroes')
const sortOptions = computed(() => (isHeroes.value ? HERO_SORTS : AUGMENT_SORTS))
const sortItems = computed(() => sortOptions.value.map((opt) => ({ value: opt.key, label: opt.label })))
const unit = computed(() => (isHeroes.value ? '位' : '个'))
const activeSort = computed(() => (isHeroes.value ? rankingStore.heroes.sort : rankingStore.augments.sort))

// 标签切换：胶囊指示器在「英雄排行 / 海克斯排行」之间弹性滑动
const tabsEl = ref(null)
const { pillStyle, ready } = useSlidingPill(tabsEl, '.tab.is-active')

function switchTab(key) {
  if (rankingStore.tab !== key) rankingStore.tab = key
}

function setSort(key) {
  const cfg = currentConfig()
  cfg.sort = key
  cfg.dir = 'desc'
}
</script>

<template>
  <section class="toolbar" aria-label="排行筛选与排序">
    <div ref="tabsEl" class="tabs" role="tablist" aria-label="排行榜类型">
      <span class="tab-pill" :class="{ 'is-ready': ready }" :style="pillStyle" aria-hidden="true"></span>
      <button
        v-for="tab in TABS"
        :key="tab.key"
        type="button"
        role="tab"
        class="tab"
        :class="{ 'is-active': rankingStore.tab === tab.key }"
        :aria-selected="rankingStore.tab === tab.key"
        @click="switchTab(tab.key)"
      >
        <AppIcon :name="tab.icon" :size="15" :stroke="1.9" />
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <span class="spacer"></span>

    <div class="controls">
      <template v-if="isHeroes">
        <SelectMenu
          v-model="rankingStore.heroes.role"
          :options="ROLE_OPTIONS"
          icon="filter"
          aria-label="按定位筛选"
          :disabled="loading"
        />
      </template>
      <template v-else>
        <SelectMenu
          v-model="rankingStore.augments.level"
          :options="QUALITY_OPTIONS"
          icon="filter"
          aria-label="按品质筛选"
          :disabled="loading"
        />
      </template>

      <span class="divider" aria-hidden="true"></span>

      <div class="sort-group">
        <span class="sort-label">排序</span>
        <PillSegmented
          class="segmented"
          item-class="seg-btn"
          :model-value="activeSort"
          :options="sortItems"
          aria-label="排序方式"
          :disabled="loading"
          @update:model-value="setSort"
        />
      </div>
    </div>

    <div class="count-chip tnum" aria-live="polite">
      <template v-if="loading">读取数据…</template>
      <template v-else-if="filtered === total">共 {{ filtered }} {{ unit }}</template>
      <template v-else><b>{{ filtered }}</b> / {{ total }} {{ unit }}</template>
    </div>
  </section>
</template>

<style scoped>
.toolbar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 3px 10px;
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  border: 1px solid var(--border-pink);
  box-shadow: var(--shadow-card);
}

.tabs {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: var(--seg-pad);
  border-radius: var(--radius-inner);
  background: var(--seg-track);
  flex: none;
}

/* 选中块：与 PillSegmented 同一套平面规范（实心主色 + 白字，无渐变 / 无阴影 / 无硬底边） */
.tab-pill {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  border-radius: var(--seg-radius);
  background: var(--primary);
  box-shadow: none;
  pointer-events: none;
  will-change: transform, width, height;
}

.tab-pill.is-ready {
  transition:
    transform 280ms var(--ease-spring),
    width 280ms var(--ease-spring),
    height 280ms var(--ease-spring),
    opacity 160ms ease;
}

/* 页签是工具栏里最重的一档：图标 + 加粗 + 更宽内距 */
.tab {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--seg-h);
  padding: 0 15px 0 13px;
  border-radius: var(--seg-radius);
  color: var(--text-2);
  font-size: var(--seg-font);
  line-height: 1;
  font-weight: 700;
  white-space: nowrap;
  transition: color var(--dur-fast) ease-out;
}

.tab .app-icon {
  color: currentColor;
  opacity: 0.78;
  transition:
    opacity var(--dur-fast) ease-out,
    transform var(--dur-base) var(--ease-spring);
}

.tab:hover:not(.is-active) {
  color: var(--text-1);
}

.tab.is-active {
  color: var(--on-primary);
}

.tab.is-active .app-icon {
  opacity: 1;
  transform: scale(1.06);
}

.spacer {
  flex: 1;
}

.controls {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.divider {
  width: 1px;
  height: 20px;
  background: var(--border-neutral);
  flex: none;
}

.sort-group {
  display: flex;
  align-items: center;
  gap: 7px;
  flex: none;
}

.sort-label {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

/* 排序分段：由 PillSegmented 提供统一的凹槽 / 选中块，这里只收窄一点内距 */
.segmented {
  border-radius: var(--radius-inner);
}

.segmented :deep(.seg-btn) {
  padding: 0 11px;
}

/* 计数胶囊：最轻的一档（无阴影、次要文字色） */
.count-chip {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 30px;
  padding: 0 11px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}

.count-chip b {
  color: var(--primary-text);
  font-weight: 700;
}

@media (max-width: 1160px) {
  .sort-label {
    display: none;
  }
  .tab {
    padding: 0 11px 0 10px;
  }
  .segmented :deep(.seg-btn) {
    padding: 0 8px;
  }
}

@media (max-width: 1024px) {
  .toolbar {
    flex-wrap: wrap;
  }
  .spacer {
    display: none;
  }
}
</style>
