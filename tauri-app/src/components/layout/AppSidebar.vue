<script setup>
import { computed, ref, watch, nextTick } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import { useRankingData } from '../../services/rankingData'
import { useRoute } from '../../composables/useRoute'
import { useSlidingPill } from '../../composables/useSlidingPill'
import { showToast } from '../../composables/useToast'
import { LINKS, openExternal } from '../../services/externalLinks'

// 导航配置：查分为外部入口（HexData 海斗查分页，系统浏览器打开），其余为应用内页面
const NAV_ITEMS = [
  { id: 'profile', label: '资料', icon: 'user', ready: true },
  { id: 'live', label: '对局中', icon: 'activity', ready: true },
  { id: 'ranking', label: '强度排行', icon: 'trophy', ready: true },
  { id: 'guides', label: '攻略', icon: 'book', ready: true },
  { id: 'score', label: '查分', icon: 'chart', ready: true, external: true },
  { id: 'tools', label: '工具集', icon: 'tools', ready: true },
  { id: 'settings', label: '设置', icon: 'settings', ready: true },
]

const { data } = useRankingData()
const { route, goRoot } = useRoute()

// 详情页（英雄 / 海克斯）高亮「强度排行」，攻略详情高亮「攻略」，关于页归在「设置」下
const activeId = computed(() => {
  switch (route.name) {
    case 'ranking':
    case 'hero':
    case 'augment':
      return 'ranking'
    case 'guides':
    case 'guide':
      return 'guides'
    case 'settings':
    case 'about':
      return 'settings'
    case 'profile':
    case 'live':
    case 'tools':
      return route.name
    default:
      return ''
  }
})

const navEl = ref(null)
const { pillStyle, ready, measure } = useSlidingPill(navEl, '.nav-item.is-active', {
  enabled: () => !!activeId.value,
})

// 滑块在 7 项导航里上下移动时同时过渡高度，切换页面后重新量一次
watch(activeId, () => nextTick(measure))

async function go(item) {
  if (!item.ready) return
  if (item.external) {
    const res = await openExternal(LINKS.hexdata)
    if (res.ok) showToast('已在默认浏览器打开 HexData 海斗查分页', 'ok')
    else showToast(res.message || '无法打开查分页', 'error')
    return
  }
  goRoot(item.id)
}
</script>

<template>
  <aside class="sidebar" aria-label="侧边导航">
    <div class="brand" data-tauri-drag-region>
      <span class="brand-mark" aria-hidden="true">
        <AppIcon name="sparkles" :size="19" :stroke="2" />
      </span>
      <span class="brand-text" data-tauri-drag-region>
        <strong data-tauri-drag-region>海克斯档案</strong>
        <small v-if="data" class="brand-meta" data-tauri-drag-region>{{ data.meta.region }}·{{ data.meta.patch }}·{{ data.meta.date }}</small>
        <small v-else class="brand-meta" data-tauri-drag-region>大乱斗数据助手</small>
      </span>
    </div>

    <div class="nav-label">导航</div>
    <nav ref="navEl" class="nav" aria-label="主导航">
      <span class="nav-pill" :class="{ 'is-ready': ready }" :style="pillStyle" aria-hidden="true"></span>
      <button
        v-for="item in NAV_ITEMS"
        :key="item.id"
        type="button"
        class="nav-item"
        :class="{ 'is-active': item.ready && item.id === activeId, 'is-soon': !item.ready }"
        :aria-current="item.ready && !item.external && item.id === activeId ? 'page' : undefined"
        :disabled="!item.ready"
        :title="item.ready ? (item.external ? item.label + ' · 在浏览器打开 HexData 海斗查分页' : item.label) : item.label + ' · 即将推出'"
        :data-nav="item.id"
        @click="go(item)"
      >
        <AppIcon :name="item.icon" :size="18" :stroke="item.ready ? 1.9 : 1.7" class="nav-icon" />
        <span class="nav-text">{{ item.label }}</span>
        <AppIcon v-if="item.external" name="external" :size="13" :stroke="1.9" class="nav-ext" />
        <span v-if="!item.ready" class="nav-tag">即将推出</span>
      </button>
    </nav>
  </aside>
</template>

<style scoped>
/* 左侧固定侧边栏：240px 全高，半透明毛玻璃（白 55% + blur），与悬浮搜索同一浮层材质 */
.sidebar {
  position: fixed;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 30;
  width: var(--sidebar-w);
  display: flex;
  flex-direction: column;
  padding: 22px 14px 18px;
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(1.25);
  backdrop-filter: blur(var(--glass-blur)) saturate(1.25);
  border-right: 1px solid var(--glass-border);
  box-shadow:
    inset -1px 0 0 var(--glass-edge),
    10px 0 34px -22px rgba(190, 118, 152, 0.4);
  transition: width var(--dur-base) var(--ease-out);
}

.brand {
  height: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 6px 20px;
  flex: none;
}

/* 粉紫渐变圆角图标块 */
.brand-mark {
  width: 38px;
  height: 38px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-inner);
  color: #ffffff;
  background: var(--grad-brand);
  box-shadow:
    var(--shadow-brand),
    inset 0 1px 0 rgba(255, 255, 255, 0.4);
}

.brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1;
}

.brand-text strong {
  font-size: 16px;
  line-height: 21px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--text-1);
  white-space: nowrap;
}

.brand-meta {
  display: block;
  margin-top: 3px;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav-label {
  padding: 6px 12px 8px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: var(--text-3);
  flex: none;
}

.nav {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: none;
}

/* 选中态滑块：粉紫渐变底 + 柔和阴影，位置 / 宽高由 useSlidingPill 量出，弹性滑动 */
.nav-pill {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  border-radius: var(--radius-inner);
  background: var(--grad-highlight);
  box-shadow: 0 10px 20px -8px rgba(238, 112, 147, 0.55);
  pointer-events: none;
  will-change: transform, width, height;
}

.nav-pill.is-ready {
  transition:
    transform 280ms var(--ease-spring),
    width 280ms var(--ease-spring),
    height 280ms var(--ease-spring),
    opacity 160ms ease;
}

.nav-item {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 44px;
  padding: 0 12px;
  border-radius: var(--radius-inner);
  color: var(--text-2);
  font-size: 14px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
  transition:
    background var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

/* 悬停提亮：半透明白浮起 */
.nav-item:not(:disabled):not(.is-active):hover {
  background: var(--glass-hover);
  color: var(--text-1);
  box-shadow: inset 0 0 0 1px var(--glass-border);
}

.nav-item:active:not(:disabled) {
  transform: translateY(1px);
}

.nav-item.is-active {
  color: #ffffff;
  font-weight: 600;
}

.nav-icon {
  flex: none;
  transition: transform var(--dur-base) var(--ease-spring);
}

.nav-item.is-active .nav-icon {
  transform: scale(1.06);
  filter: drop-shadow(0 1px 2px rgba(80, 20, 60, 0.22));
}

.nav-text {
  flex: none;
}

.nav-item.is-active .nav-text {
  text-shadow: 0 1px 2px rgba(80, 20, 60, 0.22);
}

.nav-tag {
  margin-left: auto;
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-neutral);
  background: var(--bg-subtle);
  color: var(--text-3);
  font-size: 12px;
  line-height: 16px;
  font-weight: 500;
  letter-spacing: 0.02em;
  flex: none;
}

.nav-ext {
  margin-left: auto;
  color: var(--text-3);
  opacity: 0.7;
  flex: none;
}

.nav-item.is-active .nav-ext {
  color: inherit;
  opacity: 0.9;
}

.nav-item.is-soon {
  color: var(--text-3);
  cursor: default;
}
.nav-item.is-soon .nav-icon {
  opacity: 0.72;
}

/* ---- 窄窗口：收成图标栏（Slim Rail） ---- */
@media (max-width: 1120px) {
  .sidebar {
    padding: 14px 8px 12px;
    align-items: stretch;
  }
  .brand {
    justify-content: center;
    padding: 2px 0 14px;
  }
  .brand-text,
  .nav-label,
  .nav-tag {
    display: none;
  }
  .nav {
    gap: 6px;
  }
  .nav-item {
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    height: 56px;
    padding: 0;
    font-size: 12px;
    font-weight: 500;
  }
  .nav-icon {
    width: 20px;
    height: 20px;
  }
  .nav-ext {
    display: none;
  }
}
</style>
