<script setup>
// 卡片内列表（DESIGN.md §20.9）：表头固定在滚动区上方不动，行区域在自身容器内滚动，
// 滚动条只出现在表头下方；默认最多露出 limit 行高度（「最高就放五个」），行数不足时自然收起。
// 没有展开 / 收起、没有底部计数条——滚动条本身就是可滚动的提示。
import { computed } from 'vue'

const props = defineProps({
  total: { type: Number, default: 0 },
  limit: { type: Number, required: true },
  rowHeight: { type: Number, required: true },
  label: { type: String, default: '' },
})

const scrollable = computed(() => props.total > props.limit)
const maxHeight = computed(() => `${props.limit * props.rowHeight}px`)
</script>

<template>
  <div class="scroll-list">
    <!-- 表头与滚动区各占满同一宽度：两边都用同一套滚动条规格 + scrollbar-gutter 预留同宽滚动条槽，列与表头严格对齐 -->
    <div class="list-head scroll-area">
      <slot name="head" />
    </div>
    <div
      class="list-scroll scroll-area"
      :style="scrollable ? { maxHeight } : undefined"
      :tabindex="scrollable ? 0 : undefined"
      :role="scrollable ? 'region' : undefined"
      :aria-label="scrollable ? label || '可滚动列表' : undefined"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
.scroll-list {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.list-head {
  flex: none;
  min-width: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.list-scroll {
  min-width: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
}

.list-scroll:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
  border-radius: var(--radius-xs);
}
</style>
