<script setup>
import { computed } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import SelectMenu from '../ui/SelectMenu.vue'
import { rankingStore } from '../../composables/useRankingStore'
import { ROLE_OPTIONS, QUALITY_OPTIONS } from '../../constants/ranking'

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
const unit = computed(() => (isHeroes.value ? '位' : '个'))

function switchTab(key) {
  if (rankingStore.tab !== key) rankingStore.tab = key
}
</script>

<template>
  <!-- DESIGN.md §3.2 / §5.1：工具栏独立成行，只保留页签 + 筛选下拉 + 计数胶囊（排序收口到表头） -->
  <section class="toolbar" aria-label="排行筛选">
    <div class="tabs" role="tablist" aria-label="排行榜类型">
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
      <SelectMenu
        v-if="isHeroes"
        v-model="rankingStore.heroes.role"
        :options="ROLE_OPTIONS"
        icon="filter"
        aria-label="按定位筛选"
        :disabled="loading"
      />
      <SelectMenu
        v-else
        v-model="rankingStore.augments.level"
        :options="QUALITY_OPTIONS"
        icon="filter"
        aria-label="按品质筛选"
        :disabled="loading"
      />

      <div class="count-chip tnum" aria-live="polite">
        <template v-if="loading">读取数据…</template>
        <template v-else-if="filtered === total">共 {{ filtered }} {{ unit }}</template>
        <template v-else><b>{{ filtered }}</b> / {{ total }} {{ unit }}</template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.toolbar {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 立体卡片分段（DESIGN.md §3.1）：实体凹槽 + 每项独立立体卡 */
.tabs {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border-radius: var(--radius-inner);
  background: var(--seg-track-raised);
  border: 1px solid var(--chip-border);
  flex: none;
}

.tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 13px;
  border-radius: var(--radius-control);
  background: var(--control-bg);
  border: 1px solid var(--control-border);
  box-shadow: var(--shadow-raised);
  color: var(--text-1);
  font-size: var(--seg-font);
  line-height: 1;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background-color 140ms ease-out,
    color 140ms ease-out,
    box-shadow 140ms ease-out,
    transform 140ms ease-out;
}

.tab:hover:not(.is-active) {
  background: var(--control-bg-hover);
}

.tab:active {
  transform: translateY(1px);
  box-shadow: var(--shadow-raised-pressed);
}

.tab.is-active {
  background: var(--highlight);
  border-color: transparent;
  color: var(--on-primary);
  font-weight: 700;
  box-shadow: var(--shadow-raised-active);
}

.tab .app-icon {
  color: currentColor;
  opacity: 0.8;
}
.tab.is-active .app-icon {
  opacity: 1;
}

.spacer {
  flex: 1;
}

.controls {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

/* 计数胶囊：中性（DESIGN.md §5.1），数字只加粗不染粉 */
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
  color: var(--text-1);
  font-weight: 700;
}

@media (max-width: 560px) {
  .toolbar {
    justify-content: space-between;
  }
  .spacer {
    display: none;
  }
}
</style>
