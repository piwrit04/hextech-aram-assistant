<script setup>
// 容器内滚动 + 默认折叠列表（DESIGN.md §5.3）：
// 长列表默认只占 N 行高度，列表在容器内滚动查看其余条目；底部一行给出总数，并可一键展开 / 收起。
// 两个高度都由整数行高算出，保证折叠时刚好完整露出 N 行、不出现半行。
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  total: { type: Number, default: 0 },
  limit: { type: Number, required: true },
  rowHeight: { type: Number, required: true },
  headHeight: { type: Number, default: 0 },
  unit: { type: String, default: '条' },
  // false：只保留容器内滚动与底部提示，不出现展开按钮（例如左右两栏的适配英雄）
  expandable: { type: Boolean, default: true },
  label: { type: String, default: '' },
})

const expanded = defineModel('expanded', { type: Boolean, default: false })

const foldable = computed(() => props.total > props.limit)
const folded = computed(() => foldable.value && !expanded.value)
const maxHeight = computed(() => `${props.headHeight + props.limit * props.rowHeight}px`)
// 折叠时只说明「还能往下滚看剩余条目」，不与右侧「展开全部」按钮抢同一句话；
// 不能展开的列表（左右两栏）共用同一句提示
const foldHint = computed(() => {
  if (props.expanded) return `已展开全部 ${props.total} ${props.unit}`
  return `列表内滚动查看其余 ${Math.max(props.total - props.limit, 0)} ${props.unit}`
})
</script>

<template>
  <div class="fold-list" :class="{ 'is-folded': folded }">
    <!-- 展开后收起按钮留在列表上方，不用滚到几千像素外去找 -->
    <div v-if="foldable && expanded" class="fold-foot is-top">
      <span class="fold-hint">{{ foldHint }}</span>
      <button
        v-if="expandable"
        type="button"
        class="flat-btn fold-btn"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <span>{{ `收起，只看前 ${limit} ${unit}` }}</span>
        <AppIcon name="arrowUp" :size="14" :stroke="2" />
      </button>
    </div>

    <div
      class="fold-scroll scroll-area"
      :style="folded ? { maxHeight } : undefined"
      :tabindex="folded ? 0 : undefined"
      :role="folded ? 'region' : undefined"
      :aria-label="folded ? label || '可滚动列表' : undefined"
    >
      <slot name="head" />
      <slot />
    </div>

    <div v-if="foldable && !expanded" class="fold-foot">
      <span class="fold-hint">{{ foldHint }}</span>
      <button
        v-if="expandable"
        type="button"
        class="flat-btn fold-btn"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <span>{{ `展开全部 ${total} ${unit}` }}</span>
        <AppIcon name="chevronDown" :size="14" :stroke="2" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.fold-list {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.fold-scroll {
  position: relative;
  overflow-y: auto;
  overflow-x: hidden;
  min-width: 0;
}

.fold-scroll:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
  border-radius: var(--radius-xs);
}

.fold-foot {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 38px;
  padding: 6px 2px 0;
}

.fold-foot.is-top {
  min-height: 34px;
  padding: 0 2px 6px;
}

.fold-hint {
  min-width: 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fold-btn {
  flex: none;
  height: 30px;
  padding: 0 12px;
  font-size: 12px;
  color: var(--text-2);
}
</style>
