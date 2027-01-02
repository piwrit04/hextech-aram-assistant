<script setup>
import AppIcon from '../ui/AppIcon.vue'
import SelectMenu from '../ui/SelectMenu.vue'
import { rankingStore } from '../../composables/useRankingStore'
import { ROLE_OPTIONS } from '../../constants/ranking'

defineProps({
  loading: { type: Boolean, default: false },
  filtered: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
})

// 两种模式：海克斯大乱斗（可用）/ 召唤师峡谷（入口预留，按钮组已配好但禁止点击）
const MODES = [
  { key: 'rift', label: '召唤师峡谷', soon: true },
  { key: 'aram', label: '海克斯大乱斗', soon: false },
]
</script>

<template>
  <!-- 工具栏独立成行：模式切换 + 定位筛选 + 计数胶囊（排序收口到表头） -->
  <section class="toolbar" aria-label="排行筛选">
    <div class="tabs" role="tablist" aria-label="排行模式">
      <button
        v-for="mode in MODES"
        :key="mode.key"
        type="button"
        role="tab"
        class="tab"
        :class="{ 'is-active': rankingStore.mode === mode.key, 'is-soon': mode.soon }"
        :aria-selected="!mode.soon && rankingStore.mode === mode.key"
        :aria-disabled="mode.soon"
        :disabled="mode.soon"
        v-tip="mode.soon ? '召唤师峡谷数据待开放' : ''"
        @click="!mode.soon && (rankingStore.mode = mode.key)"
      >
        <AppIcon v-if="mode.soon" name="shield" :size="14" :stroke="1.9" />
        <AppIcon v-else name="sparkles" :size="15" :stroke="1.9" />
        <span>{{ mode.label }}</span>
        <span v-if="mode.soon" class="soon-tag">待开放</span>
      </button>
    </div>

    <span class="spacer"></span>

    <div class="controls">
      <SelectMenu
        v-model="rankingStore.role"
        :options="ROLE_OPTIONS"
        icon="filter"
        aria-label="按定位筛选"
        :disabled="loading"
      />

      <div class="count-chip tnum" aria-live="polite">
        <template v-if="loading">读取数据…</template>
        <template v-else-if="filtered === total">共 {{ filtered }} 位</template>
        <template v-else><b>{{ filtered }}</b> / {{ total }} 位</template>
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

/* 卡片式分段（与页签同款：无凹槽背景、无立体底沿，白卡 + 轻阴影） */
.tabs {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  border-radius: 0;
  background: transparent;
  border: 0;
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
    box-shadow 140ms ease-out;
}

.tab:hover:not(.is-active):not(:disabled) {
  background: var(--control-bg-hover);
}

.tab:active:not(:disabled) {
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

/* 待开放模式：占位入口，样式配齐但禁用点击 */
.tab.is-soon,
.tab.is-soon:disabled {
  opacity: 1;
  cursor: not-allowed;
  color: var(--text-3);
  background: var(--control-bg);
  border-style: dashed;
  border-color: var(--control-border);
  box-shadow: none;
}

.soon-tag {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--chip-bg);
  color: var(--text-3);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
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
