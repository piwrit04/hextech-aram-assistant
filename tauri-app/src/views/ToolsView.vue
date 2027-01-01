<script setup>
// 工具集：常用功能与外链入口集中在一个占位页里，避免侧边栏入口灰掉没反应。
import AppIcon from '../components/ui/AppIcon.vue'
import { useRoute } from '../composables/useRoute'
import { showToast } from '../composables/useToast'
import { LINKS, openExternal } from '../services/externalLinks'

const { navigate } = useRoute()

const READY_TOOLS = [
  {
    key: 'hexdata',
    title: 'HexData 海斗查分',
    desc: '打开 HexData 海克斯大乱斗查分页，查看对局评分与详细战绩（系统浏览器）。',
    icon: 'chart',
    action: 'external',
    url: LINKS.hexdata,
    badge: '外部链接',
  },
  {
    key: 'ranking',
    title: '强度排行',
    desc: '英雄与海克斯强度榜，支持定位 / 品质筛选、搜索与表头排序。',
    icon: 'trophy',
    action: 'route',
    route: 'ranking',
    badge: '应用内',
  },
  {
    key: 'guides',
    title: '特殊玩法攻略',
    desc: '13 个会改变玩法的海克斯：适配英雄、加点与出装思路。',
    icon: 'book',
    action: 'route',
    route: 'guides',
    badge: '应用内',
  },
  {
    key: 'live',
    title: '对局中阵容',
    desc: '十人阵容、双方英雄与每人三格海克斯推荐位（静态框架）。',
    icon: 'activity',
    action: 'route',
    route: 'live',
    badge: '应用内',
  },
  {
    key: 'profile',
    title: '召唤师资料',
    desc: '召唤师档案、常用英雄与海克斯偏好（占位框架）。',
    icon: 'user',
    action: 'route',
    route: 'profile',
    badge: '应用内',
  },
  {
    key: 'data101',
    title: '101 数据站',
    desc: '国服英雄联盟数据站，海克斯大乱斗排行与统计口径来源（系统浏览器）。',
    icon: 'database',
    action: 'external',
    url: LINKS.data101,
    badge: '外部链接',
  },
]

const PLANNED_TOOLS = [
  { key: 'review', title: '对局复盘', desc: '按客户端对局记录回放选牌与出装节点，计划接入客户端后开放。', icon: 'refresh' },
  { key: 'sim', title: '海克斯搭配模拟', desc: '自选英雄与海克斯，估算组合胜率与推荐的出装路线。', icon: 'sparkles' },
  { key: 'compare', title: '出装对比', desc: '并排对比多套核心三件套与鞋子的登场率、胜率差。', icon: 'sliders' },
]

async function openTool(tool) {
  if (tool.action === 'route') {
    navigate(tool.route)
    return
  }
  if (tool.action === 'external') {
    const res = await openExternal(tool.url)
    if (res.ok) showToast('已在默认浏览器打开外部页面', 'ok')
    else showToast(res.message || '无法打开外部页面', 'error')
  }
}
</script>

<template>
  <main class="page-view scroll-area tools-view">
    <div class="tools-wrap">
      <header class="view-head">
        <div class="view-titles">
          <h1>工具集</h1>
          <p>查分、排行、攻略与后续小工具的统一入口。</p>
        </div>
        <div class="view-head-extra">
          <span class="chip"><AppIcon name="tools" :size="14" :stroke="1.9" />6 个可用 · 3 个规划中</span>
        </div>
      </header>

      <div class="tool-grid">
        <button
          v-for="(tool, i) in READY_TOOLS"
          :key="tool.key"
          type="button"
          class="tool-card panel-card enter-up"
          :style="{ '--i': i }"
          @click="openTool(tool)"
        >
          <span class="tool-icon"><AppIcon :name="tool.icon" :size="18" :stroke="1.9" /></span>
          <span class="tool-copy">
            <span class="tool-title">
              <strong>{{ tool.title }}</strong>
              <em class="tool-badge">{{ tool.badge }}</em>
            </span>
            <span class="tool-desc">{{ tool.desc }}</span>
          </span>
          <AppIcon :name="tool.action === 'external' ? 'external' : 'chevronRight'" :size="15" :stroke="2" class="tool-arrow" />
        </button>
      </div>

      <section class="planned-block enter-up" style="--i: 6" aria-labelledby="tools-planned">
        <header class="planned-head">
          <h2 id="tools-planned">规划中</h2>
          <span>后续版本逐步开放</span>
        </header>
        <div class="planned-grid">
          <div v-for="tool in PLANNED_TOOLS" :key="tool.key" class="planned-card">
            <span class="planned-icon"><AppIcon :name="tool.icon" :size="16" :stroke="1.8" /></span>
            <span class="planned-copy">
              <strong>{{ tool.title }}</strong>
              <small>{{ tool.desc }}</small>
            </span>
            <span class="planned-tag">规划中</span>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.tools-wrap {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}

.tool-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.tool-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 14px;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 140ms ease-out,
    box-shadow 160ms ease-out;
}

.tool-card:hover {
  border-color: var(--border-pink-strong);
  box-shadow: var(--shadow-card-hover);
}

.tool-card:hover .tool-arrow {
  color: var(--primary);
  opacity: 1;
}

.tool-icon {
  width: 36px;
  height: 36px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-inner);
  background: var(--accent-soft);
  border: 1px solid var(--border-pink);
  color: var(--primary-text);
}

.tool-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1;
}

.tool-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.tool-title strong {
  font-size: 14px;
  line-height: 19px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tool-badge {
  flex: none;
  font-style: normal;
  height: 20px;
  display: inline-flex;
  align-items: center;
  padding: 0 7px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.tool-desc {
  font-size: 12px;
  line-height: 18px;
  color: var(--text-3);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.tool-arrow {
  flex: none;
  margin-top: 2px;
  color: var(--text-3);
  opacity: 0.65;
  transition:
    color var(--dur-fast) ease-out,
    opacity var(--dur-fast) ease-out;
}

.planned-block {
  margin-top: 4px;
  padding-top: 14px;
  border-top: 1px solid var(--divider);
}

.planned-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 9px;
}

.planned-head h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
}

.planned-head span {
  font-size: 12px;
  color: var(--text-3);
}

.planned-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.planned-card {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 12px;
  border-radius: var(--radius-card);
  background: var(--bg-subtle);
  border: 1px dashed var(--border-neutral);
}

.planned-icon {
  width: 32px;
  height: 32px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-control);
  background: var(--bg-surface);
  border: 1px solid var(--border-neutral);
  color: var(--text-3);
}

.planned-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.planned-copy strong {
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
}

.planned-copy small {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.planned-tag {
  flex: none;
  height: 22px;
  display: inline-flex;
  align-items: center;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--bg-surface);
  border: 1px solid var(--border-neutral);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 500;
}

@media (max-width: 980px) {
  .tool-grid,
  .planned-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .tool-grid,
  .planned-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
