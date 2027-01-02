<script setup>
import { computed, ref, watch, nextTick } from 'vue'
import AppIcon from '../ui/AppIcon.vue'
import { useRankingData } from '../../services/rankingData'
import { useRoute } from '../../composables/useRoute'
import { useSlidingPill } from '../../composables/useSlidingPill'
import { showToast } from '../../composables/useToast'
import { LINKS, openExternal } from '../../services/externalLinks'

const props = defineProps({
  collapsed: { type: Boolean, default: false },
})
const emit = defineEmits(['toggle'])

// 导航分组：首页单独置顶（无组名）→ 对局 → 数据；设置不属于业务分组，单独钉在导航底部（分隔线之下）
// 「设置」只有一个入口，不另设分组标题（若将来加入关于 / 快捷键等系统项，再统一归到「系统」组）
const NAV_GROUPS = [
  {
    label: '',
    items: [{ id: 'home', label: '首页', icon: 'home', ready: true }],
  },
  {
    label: '对局',
    items: [
      { id: 'profile', label: '资料', icon: 'user', ready: true },
      { id: 'live', label: '对局中', icon: 'activity', ready: true },
    ],
  },
  {
    label: '数据',
    items: [
      { id: 'ranking', label: '强度排行', icon: 'trophy', ready: true },
      { id: 'augments', label: '海克斯排行', icon: 'sparkles', ready: true },
      { id: 'score', label: '查分', icon: 'chart', ready: true, external: true },
    ],
  },
]

const SETTINGS_ITEM = { id: 'settings', label: '设置', icon: 'settings', ready: true }

const { data } = useRankingData()
const { route, goRoot } = useRoute()

// 英雄排行与英雄详情高亮「强度排行」；海克斯排行与海克斯详情高亮「海克斯排行」；关于页归在「设置」下
const activeId = computed(() => {
  switch (route.name) {
    case 'home':
      return 'home'
    case 'ranking':
    case 'hero':
      return 'ranking'
    case 'augments':
    case 'augment':
      return 'augments'
    case 'profile':
    case 'live':
      return route.name
    case 'settings':
    case 'about':
      return 'settings'
    default:
      return ''
  }
})

const navEl = ref(null)
const { pillStyle, ready, measure } = useSlidingPill(navEl, '.nav-item.is-active', {
  enabled: () => !!activeId.value,
})

// 滑块在 6 项导航里上下移动时同时过渡高度，切换页面后重新量一次
watch(activeId, () => nextTick(measure))
// 展开/收起侧边栏后重新量一次选中块（过渡结束后再补一次）
watch(
  () => props.collapsed,
  () => {
    nextTick(measure)
    setTimeout(measure, 260)
  },
)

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
  <aside class="sidebar" :class="{ 'is-collapsed': collapsed }" aria-label="侧边导航">
    <div class="brand" data-tauri-drag-region>
      <span class="brand-mark" aria-hidden="true">
        <AppIcon name="sparkles" :size="19" :stroke="2" />
      </span>
      <span class="brand-text" data-tauri-drag-region>
        <strong data-tauri-drag-region>海克斯档案</strong>
        <span class="brand-slogan" data-tauri-drag-region>海克斯大乱斗数据助手</span>
      </span>
    </div>

    <nav ref="navEl" class="nav" aria-label="主导航">
      <span class="nav-pill" :class="{ 'is-ready': ready }" :style="pillStyle" aria-hidden="true"></span>
      <template v-for="(group, gi) in NAV_GROUPS" :key="gi">
        <div v-if="group.label" class="nav-group-label">{{ group.label }}</div>
        <button
          v-for="item in group.items"
          :key="item.id"
          type="button"
          class="nav-item"
          :class="{ 'is-active': item.ready && item.id === activeId, 'is-soon': !item.ready }"
          :aria-current="item.ready && !item.external && item.id === activeId ? 'page' : undefined"
          :disabled="!item.ready"
          :data-nav="item.id"
          @click="go(item)"
        >
          <AppIcon :name="item.icon" :size="18" :stroke="item.ready ? 1.9 : 1.7" class="nav-icon" />
          <span class="nav-text">{{ item.label }}</span>
          <AppIcon v-if="item.external" name="external" :size="13" :stroke="1.9" class="nav-ext" />
          <span v-if="!item.ready" class="nav-tag">即将推出</span>
        </button>
      </template>

      <!-- 底部工具区：设置固定在分隔线之下、状态区之上 -->
      <div class="nav-tail">
        <button
          type="button"
          class="nav-item"
          :class="{ 'is-active': activeId === SETTINGS_ITEM.id }"
          :aria-current="activeId === SETTINGS_ITEM.id ? 'page' : undefined"
          :data-nav="SETTINGS_ITEM.id"
          @click="go(SETTINGS_ITEM)"
        >
          <AppIcon :name="SETTINGS_ITEM.icon" :size="18" :stroke="1.9" class="nav-icon" />
          <span class="nav-text">{{ SETTINGS_ITEM.label }}</span>
        </button>
      </div>
    </nav>

    <!-- 底部栏：左侧状态区（标签退后、数值胶囊） + 右下角侧边栏展开/收起按钮 -->
    <div class="sidebar-foot">
      <div v-if="data" class="side-status">
        <div class="status-row">
          <span class="status-label">游戏版本</span>
          <span class="status-value is-version">{{ data.meta.patch }}</span>
        </div>
        <div class="status-row">
          <span class="status-label">数据更新</span>
          <span class="status-value is-updated">{{ data.meta.date }}</span>
        </div>
      </div>
      <div v-else class="side-status">
        <span class="status-label">大乱斗数据助手</span>
      </div>
      <button
        type="button"
        class="sidebar-toggle"
        :aria-label="collapsed ? '展开侧边栏' : '收起侧边栏'"
        :aria-pressed="collapsed"
        v-tip="collapsed ? '展开侧边栏' : '收起侧边栏'"
        @click="emit('toggle')"
      >
        <AppIcon :name="collapsed ? 'panelLeftOpen' : 'panelLeftClose'" :size="17" :stroke="1.9" />
      </button>
    </div>
  </aside>
</template>

<style scoped>
/* 左侧固定侧边栏：232px 全高，近白半透明材质（#FCFAFD 92% + blur 24px + 右细边 #E8E1F0 + 紫灰投影，对齐工具箱） */
.sidebar {
  position: fixed;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 30;
  width: var(--sidebar-w);
  display: flex;
  flex-direction: column;
  /* 纵向留白（v0.5.3）：整体下移，Logo 距顶 34；品牌与导航之间大幅留白 56 */
  padding: 34px 12px 12px;
  background: var(--shell-bg);
  -webkit-backdrop-filter: blur(var(--shell-blur)) saturate(1.25);
  backdrop-filter: blur(var(--shell-blur)) saturate(1.25);
  border-right: 1px solid var(--shell-border);
  box-shadow: var(--shell-shadow);
  transition: width var(--dur-base) var(--ease-out);
}

.brand {
  height: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  /* 左右 10：Logo 左缘与导航图标 / 分组标题 / 底部状态文字同一条 x=22 竖线；底部留白 56 拉开与导航的距离 */
  padding: 0 10px 56px;
  flex: none;
}

/* 纯樱粉圆角图标块（无渐变无投影） */
.brand-mark {
  width: 38px;
  height: 38px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-inner);
  color: var(--on-primary);
  background: var(--primary);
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

/* slogan 槽位（DESIGN.md §5.2：高度固定 16px，文案后定不推动导航） */
.brand-slogan {
  margin-top: 2px;
  height: 16px;
  font-size: 12px;
  line-height: 16px;
  font-weight: 400;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-height: 0;
}

/* 分组标题：11px 弱化灰字，上间距 10（v0.5.2 收紧分组） */
.nav-group-label {
  flex: none;
  margin-top: 10px;
  padding: 0 10px 4px;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  letter-spacing: 0.06em;
  color: var(--text-3);
  user-select: none;
}

/* 底部工具区（设置）：钉在导航最下方，与上方业务分组用一条细分割线隔开 */
.nav-tail {
  position: relative;
  flex: none;
  margin-top: auto;
  padding: 10px 0 8px;
}

.nav-tail::before {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  top: 0;
  height: 1px;
  background: var(--divider);
}

/* 选中态滑块：纯樱粉平铺无阴影（对齐狸Sir工具箱），位置 / 宽高由 useSlidingPill 量出 */
.nav-pill {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  border-radius: var(--radius-control);
  background: var(--highlight);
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
  height: 34px;
  padding: 0 10px;
  border-radius: var(--radius-control);
  color: var(--text-2);
  font-size: 14px;
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
  flex: none;
  transition:
    background var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
}

/* 悬停提亮：浅灰紫底（对齐工具箱 hover 浅底） */
.nav-item:not(:disabled):not(.is-active):hover {
  background: var(--bg-hover);
  color: var(--text-1);
}

.nav-item:active:not(:disabled) {
  transform: translateY(1px);
}

.nav-item.is-active {
  color: var(--on-primary);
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
  opacity: 0.9;
}

.nav-item.is-soon {
  color: var(--text-3);
  cursor: default;
}
.nav-item.is-soon .nav-icon {
  opacity: 0.72;
}

/* 底部状态区（分割线下方、独占底栏）：标签是安静的灰字，胶囊只包住数值，强调重点在内容 */
.sidebar-foot {
  margin-top: auto;
  padding: 10px 8px 0;
  border-top: 1px solid var(--divider);
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
}

.side-status {
  flex: 1;
  min-width: 0;
  padding: 0 2px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* 侧边栏展开/收起按钮：底部最右，与主题/窗口按钮同规格的安静图标钮 */
.sidebar-toggle {
  width: 32px;
  height: 32px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-control);
  background: transparent;
  border: none;
  box-shadow: none;
  color: var(--text-2);
  transition:
    background-color var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out,
    transform var(--dur-fast) ease-out;
}

.sidebar-toggle:hover {
  background: var(--primary-wash);
  color: var(--primary);
}

.sidebar-toggle:active {
  transform: scale(0.92);
}

.status-row {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 22px;
  white-space: nowrap;
}

/* 两个标签都是四个字 → 等宽，右侧胶囊起点自然对齐成一列 */
.status-label {
  flex: none;
  font-size: 12px;
  line-height: 16px;
  font-weight: 400;
  letter-spacing: 0.02em;
  color: var(--text-3);
}

.status-value {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  color: var(--text-1);
  font-size: 12px;
  line-height: 16px;
  font-weight: 600;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
}

/* DESIGN.md §1.2：数值胶囊统一中性，不再一粉一蓝 */
.status-value.is-version,
.status-value.is-updated {
  background: var(--bg-subtle);
  color: var(--text-1);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

/* ---- 手动收起：76px 图标栏（与窄窗口规则一致，由控制栏按钮切换） ---- */
.sidebar.is-collapsed {
  padding: 30px 8px 12px;
  align-items: stretch;
}
.sidebar.is-collapsed .brand {
  justify-content: center;
  padding: 0 0 26px;
}
.sidebar.is-collapsed .brand-text,
.sidebar.is-collapsed .nav-group-label,
.sidebar.is-collapsed .nav-tag,
.sidebar.is-collapsed .side-status {
  display: none;
}
.sidebar.is-collapsed .nav {
  gap: 4px;
}
.sidebar.is-collapsed .nav-item {
  flex-direction: column;
  justify-content: center;
  gap: 3px;
  height: 52px;
  padding: 0;
  font-size: 12px;
  font-weight: 500;
}
.sidebar.is-collapsed .nav-icon {
  width: 20px;
  height: 20px;
}
.sidebar.is-collapsed .nav-ext,
.sidebar.is-collapsed .nav-gap {
  display: none;
}
.sidebar.is-collapsed .nav-tail {
  padding: 8px 0;
}
.sidebar.is-collapsed .nav-tail::before {
  left: 6px;
  right: 6px;
}
.sidebar.is-collapsed .sidebar-foot {
  justify-content: center;
  padding: 10px 0 0;
  gap: 0;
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
  .nav-group-label,
  .nav-tag,
  .side-status {
    display: none;
  }
  .nav {
    gap: 4px;
  }
  .nav-item {
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    height: 52px;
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
  .nav-gap {
    display: none;
  }
  .sidebar-foot {
    justify-content: center;
    padding: 10px 0 0;
    gap: 0;
  }
}
</style>
