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
  <aside class="sidebar">
    <div class="brand" data-tauri-drag-region>
      <span class="brand-mark" aria-hidden="true">
        <AppIcon name="sparkles" :size="18" :stroke="2" />
      </span>
      <span class="brand-text" data-tauri-drag-region>
        <strong data-tauri-drag-region>海克斯档案</strong>
        <small data-tauri-drag-region>大乱斗数据助手</small>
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

    <div class="sidebar-foot">
      <button type="button" class="version-card" title="关于海克斯档案" @click="goRoot('about')">
        <template v-if="data">
          <div class="version-row">
            <AppIcon name="clock" :size="13" :stroke="1.9" />
            <span>数据更新于 <b class="tnum">{{ data.meta.date }}</b></span>
          </div>
          <div class="version-sub">
            <span class="live-dot" aria-hidden="true"></span>
            <span>{{ data.meta.region }} · 版本 <b class="tnum">{{ data.meta.patch }}</b></span>
          </div>
        </template>
        <div v-else class="version-skeleton" aria-hidden="true">
          <span></span>
          <span></span>
        </div>
      </button>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  position: relative;
  z-index: 3;
  width: var(--sidebar-w);
  flex: none;
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 0 14px 14px;
  background: var(--bg-window-glass);
  backdrop-filter: blur(18px) saturate(1.15);
  -webkit-backdrop-filter: blur(18px) saturate(1.15);
  border-right: 1px solid var(--border-pink);
  transition: width var(--dur-base) var(--ease-out);
}

.brand {
  height: var(--topbar-h);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  flex: none;
}

.brand-mark {
  width: 34px;
  height: 34px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-inner);
  color: #ffffff;
  background: linear-gradient(135deg, var(--accent) 0%, var(--primary) 100%);
  box-shadow:
    var(--shadow-brand),
    inset 0 1px 0 rgba(255, 255, 255, 0.35);
}

.brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1;
}

.brand-text strong {
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--text-1);
  white-space: nowrap;
}

.brand-text small {
  margin-top: 2px;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.nav-label {
  padding: 12px 10px 8px;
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

/* 流体胶囊选中底：位置 / 宽高由 useSlidingPill 量出，弹性滑动 */
.nav-pill {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  border-radius: var(--radius-control);
  background: linear-gradient(90deg, var(--pink-tint) 0%, var(--pink-tint-soft) 100%);
  box-shadow: inset 0 0 0 1px var(--border-pink);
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

.nav-pill::before {
  content: '';
  position: absolute;
  left: -14px;
  top: 9px;
  bottom: 9px;
  width: 3px;
  border-radius: 0 var(--radius-xs) var(--radius-xs) 0;
  background: var(--primary);
}

.nav-item {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 42px;
  padding: 0 8px 0 10px;
  border-radius: var(--radius-control);
  color: var(--text-2);
  font-size: 13.5px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
  transition:
    background var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

.nav-item:not(:disabled):not(.is-active):hover {
  background: var(--primary-wash);
  color: var(--text-1);
}

.nav-item:active:not(:disabled) {
  transform: translateY(1px);
}

.nav-item.is-active {
  color: var(--primary-text);
  font-weight: 600;
}

.nav-icon {
  flex: none;
  transition: transform var(--dur-base) var(--ease-spring);
}

.nav-item.is-active .nav-icon {
  transform: scale(1.06);
}

.nav-text {
  flex: none;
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
  opacity: 0.85;
}

.nav-item.is-soon {
  color: var(--text-3);
  cursor: default;
}
.nav-item.is-soon .nav-icon {
  opacity: 0.72;
}

/* ---- 底部版本小卡（只保留更新日期与版本，不再重复顶部统计） ---- */
.sidebar-foot {
  margin-top: auto;
  padding-top: 12px;
}

.version-card {
  display: block;
  width: 100%;
  padding: 10px 11px;
  border-radius: var(--radius-inner);
  background: linear-gradient(160deg, var(--bg-subtle) 0%, var(--bg-surface) 100%);
  border: 1px solid var(--border-pink);
  font-size: 12px;
  line-height: 17px;
  color: var(--text-3);
  text-align: left;
  transition:
    border-color 140ms ease-out,
    background-color 140ms ease-out;
}

.version-card:hover {
  border-color: var(--border-pink-strong);
}

.version-row {
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.version-row b {
  color: var(--text-2);
  font-weight: 600;
}

.version-row .app-icon {
  color: var(--primary);
  opacity: 0.8;
  flex: none;
}

.version-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 5px;
  padding-left: 1px;
  white-space: nowrap;
}

.version-sub b {
  color: var(--primary-text);
  font-weight: 700;
}

.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--win);
  box-shadow: 0 0 0 3px var(--win-soft);
  flex: none;
}

.version-skeleton {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.version-skeleton span {
  height: 10px;
  border-radius: var(--radius-xs);
  background: var(--bg-subtle);
  animation: pulse 1.2s ease-in-out infinite;
}
.version-skeleton span:last-child {
  width: 62%;
}
@keyframes pulse {
  50% {
    opacity: 0.45;
  }
}

/* ---- 窄窗口：收成图标栏（参考概念图的 Slim Rail） ---- */
@media (max-width: 1120px) {
  .sidebar {
    width: 76px;
    padding: 0 8px 12px;
    align-items: stretch;
  }
  .brand {
    justify-content: center;
    padding: 0;
  }
  .brand-text,
  .nav-label,
  .nav-tag,
  .sidebar-foot {
    display: none;
  }
  .nav {
    margin-top: 8px;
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
  .nav-pill::before {
    left: -8px;
    top: 12px;
    bottom: 12px;
  }
  .nav-icon {
    width: 20px;
    height: 20px;
  }
}
</style>
