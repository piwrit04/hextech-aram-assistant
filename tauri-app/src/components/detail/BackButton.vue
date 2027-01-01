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
  <div class="back-row">
    <!-- L2：返回属于次级动作，用平面描边按钮（不再是 3D 按压） -->
    <button type="button" class="flat-btn back-btn" :aria-label="label" @click="back(props.fallback)">
      <AppIcon name="arrowLeft" :size="15" :stroke="2" />
      <span>{{ label }}</span>
    </button>
    <kbd class="kbd back-hint" aria-hidden="true">Esc</kbd>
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

.back-hint {
  height: 22px;
  min-width: 28px;
  font-size: 12px;
}
</style>
