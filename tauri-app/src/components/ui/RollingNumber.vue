<script setup>
// 数字滚动（机械计数牌）：每个数字位从 0 滚到目标值，逐位错开。
// 用法：<RollingNumber :value="173" />；value 为 null 时显示占位横线。
import { computed, ref, watch, onMounted, nextTick } from 'vue'

const props = defineProps({
  value: { type: Number, default: null },
  duration: { type: Number, default: 340 },
})

const ready = ref(false)
const chars = computed(() => (props.value == null ? [] : String(props.value).split('')))
const strip = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

function isDigit(ch) {
  return ch >= '0' && ch <= '9'
}

function stripStyle(ch, index) {
  const target = 10 + Number(ch)
  return {
    transform: ready.value ? `translateY(-${target}em)` : 'translateY(0em)',
    transitionDuration: `${props.duration}ms`,
    transitionDelay: `${index * 36}ms`,
  }
}

function run() {
  ready.value = false
  nextTick(() => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        ready.value = true
      })
    })
  })
}

watch(
  () => props.value,
  (v) => {
    if (v != null) run()
  },
)

onMounted(() => {
  if (props.value != null) run()
})
</script>

<template>
  <span class="rolling-num tnum" :aria-label="value == null ? '—' : String(value)">
    <template v-if="value == null"><span aria-hidden="true">—</span></template>
    <template v-else>
      <template v-for="(ch, i) in chars" :key="i">
        <span v-if="isDigit(ch)" class="roll-digit" aria-hidden="true">
          <span class="roll-strip" :style="stripStyle(ch, i)">
            <span v-for="(d, j) in strip" :key="j">{{ d }}</span>
          </span>
        </span>
        <span v-else class="roll-symbol" aria-hidden="true">{{ ch }}</span>
      </template>
    </template>
  </span>
</template>

<style scoped>
.rolling-num {
  display: inline-flex;
  align-items: baseline;
  line-height: 1;
  font-weight: 700;
}

.roll-digit {
  display: inline-block;
  width: 0.62em;
  height: 1em;
  overflow: hidden;
  vertical-align: bottom;
}

.roll-strip {
  display: flex;
  flex-direction: column;
  transition-property: transform;
  transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}

.roll-strip > span {
  display: block;
  height: 1em;
  line-height: 1;
  text-align: center;
}

.roll-symbol {
  display: inline-block;
}
</style>
