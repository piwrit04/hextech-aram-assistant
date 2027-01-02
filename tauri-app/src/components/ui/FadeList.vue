<script setup>
// 置底长列表（DESIGN.md §20.9）：默认顺排展示 limit 行，再往下的一行只露一半并渐隐为半透明，
// 底部正中「点击展开」；点一下整表铺开，之后不再提供收起（点击即展开，不做收回按钮与计数条）。
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  total: { type: Number, default: 0 },
  limit: { type: Number, required: true },
  rowHeight: { type: Number, required: true },
  label: { type: String, default: '' },
})

const expanded = defineModel('expanded', { type: Boolean, default: false })

const foldable = computed(() => props.total > props.limit)
const folded = computed(() => foldable.value && !expanded.value)
// 折叠高度 = limit 行 + 半行：下一行刚好露出一半
const maxHeight = computed(() => `${props.limit * props.rowHeight + Math.round(props.rowHeight / 2)}px`)
</script>

<template>
  <div class="fade-list" :class="{ 'is-folded': folded }">
    <div class="list-head">
      <slot name="head" />
    </div>
    <div class="fade-body" :style="folded ? { maxHeight } : undefined">
      <slot />
      <button
        v-if="folded"
        type="button"
        class="fade-more"
        :aria-label="`${label ? label + '，' : ''}点击展开全部 ${total} 个`"
        @click="expanded = true"
      >
        <span class="fade-more-text">
          <span>点击展开</span>
          <AppIcon name="chevronDown" :size="13" :stroke="2" />
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.fade-list {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.list-head {
  flex: none;
  min-width: 0;
}

.fade-body {
  position: relative;
  min-width: 0;
  overflow: hidden;
}

/* 半透明渐隐 + 点击展开：盖住露出的半行与末行下缘，文字落在渐隐底部 */
.fade-more {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 76px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 0 0 5px;
  background: linear-gradient(
    to bottom,
    transparent 0%,
    color-mix(in srgb, var(--bg-surface) 46%, transparent) 38%,
    color-mix(in srgb, var(--bg-surface) 88%, transparent) 72%,
    var(--bg-surface) 100%
  );
  cursor: pointer;
}

.fade-more-text {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  line-height: 1;
  font-weight: 600;
  color: var(--text-2);
  transition: color var(--dur-fast) ease-out;
}

.fade-more:hover .fade-more-text,
.fade-more:focus-visible .fade-more-text {
  color: var(--primary);
}

.fade-more:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--accent);
}
</style>
