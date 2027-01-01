<script setup>
import AppIcon from '../ui/AppIcon.vue'
import PressButton from '../ui/PressButton.vue'
import { useRoute } from '../../composables/useRoute'

const props = defineProps({
  fallback: { type: String, default: 'ranking' },
  label: { type: String, default: '返回' },
})

const { back } = useRoute()
</script>

<template>
  <div class="back-row">
    <PressButton class="back-btn" variant="field" :aria-label="label" @click="back(props.fallback)">
      <AppIcon name="arrowLeft" :size="15" :stroke="2" />
      <span>{{ label }}</span>
    </PressButton>
    <span class="back-hint">Esc</span>
  </div>
</template>

<style scoped>
.back-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.back-btn {
  height: 32px;
  font-size: 12.5px;
  font-weight: 600;
}

.back-btn :deep(.press-face) {
  padding: 0 12px 0 9px;
  gap: 5px;
}

.back-hint {
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--text-3);
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid var(--border-pink);
  background: var(--bg-subtle);
}
</style>
