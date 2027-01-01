<script setup>
import AppIcon from '../ui/AppIcon.vue'
</script>

<template>
  <div class="app-backdrop" aria-hidden="true">
    <AppIcon name="sparkles" :size="18" :stroke="1.6" class="backdrop-spark s1" />
    <AppIcon name="sparkles" :size="11" :stroke="1.6" class="backdrop-spark s2" />
    <AppIcon name="sparkles" :size="13" :stroke="1.6" class="backdrop-spark s3" />
  </div>
</template>

<style scoped>
.s1 {
  top: 84px;
  right: 36px;
  animation-delay: 0s;
}
.s2 {
  top: 132px;
  right: 78px;
  opacity: 0.24;
  animation-delay: -2.4s;
}
.s3 {
  bottom: 54px;
  left: 232px;
  opacity: 0.22;
  animation-delay: -4.2s;
}
</style>
