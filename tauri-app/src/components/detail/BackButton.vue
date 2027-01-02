<script setup>
import AppIcon from '../ui/AppIcon.vue'
import { useRoute } from '../../composables/useRoute'

const props = defineProps({
  fallback: { type: String, default: 'ranking' },
  label: { type: String, default: '返回' },
})

const { back } = useRoute()
</script>

<template>
  <!-- DESIGN.md §3.1 / §10：次级动作 = 立体白卡按钮；不再显示 Esc 键帽提示 -->
  <div class="back-row">
    <button type="button" class="flat-btn back-btn" :aria-label="label" @click="back(props.fallback)">
      <AppIcon name="arrowLeft" :size="15" :stroke="2" />
      <span>{{ label }}</span>
    </button>
  </div>
</template>

<style scoped>
.back-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.back-btn {
  height: 32px;
  padding: 0 12px 0 10px;
  gap: 5px;
  font-size: 12.5px;
}
</style>
