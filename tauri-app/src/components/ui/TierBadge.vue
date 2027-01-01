<script setup>
import { computed } from 'vue'

const props = defineProps({
  tier: { type: String, default: 'C' },
})

const cls = computed(() => 't-' + String(props.tier || 'C').toLowerCase())
</script>

<template>
  <span class="tier-badge" :class="cls" :title="'强度 ' + tier" :aria-label="'强度 ' + tier">{{ tier }}</span>
</template>

<style scoped>
.tier-badge {
  display: inline-grid;
  place-items: center;
  width: 27px;
  height: 27px;
  border-radius: var(--radius-control);
  border: 1px solid transparent;
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.01em;
}

.t-s {
  background: var(--tier-s-bg);
  border-color: var(--tier-s-border);
  color: var(--tier-s-text);
  box-shadow: var(--tier-s-shadow);
}

.t-a {
  background: var(--tier-a-bg);
  border-color: var(--tier-a-border);
  color: var(--tier-a-text);
}

.t-b {
  background: var(--tier-b-bg);
  border-color: var(--tier-b-border);
  color: var(--tier-b-text);
}

.t-c {
  background: var(--tier-c-bg);
  border-color: var(--tier-c-border);
  color: var(--tier-c-text);
}
</style>
