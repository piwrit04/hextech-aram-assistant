<script setup>
import { computed } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import QualityPill from '../components/ui/QualityPill.vue'
import { useRankingData } from '../services/rankingData'
import { useRoute } from '../composables/useRoute'
import { guidesState } from '../constants/guides'
import { iconSrc } from '../services/icons'
import { fmt2, winClass } from '../utils/format'

const { data, status } = useRankingData()
const { navigate } = useRoute()

const loading = computed(() => status.value === 'idle' || status.value === 'loading')

// 分组内按登场率降序（与旧版攻略页一致）
const groups = computed(() => {
  if (!data.value) return []
  return guidesState.groups.map((group) => ({
    ...group,
    items: group.ids
      .map((id) => data.value.augById.get(id))
      .filter(Boolean)
      .sort((a, b) => b.pick - a.pick)
      .map((aug) => ({ ...aug, heroCount: guidesState.meta[aug.id]?.heroCount || 0 })),
  }))
})

const total = computed(() => groups.value.reduce((sum, g) => sum + g.items.length, 0))
</script>

<template>
  <main class="page-view scroll-area guides-view">
    <div class="guides-wrap">
      <header class="view-head">
        <div class="view-titles">
          <h1>特殊玩法攻略</h1>
          <p>会改变玩法的海克斯：适合哪些英雄、怎么加点、怎么出装。</p>
        </div>
        <div class="view-head-extra">
          <span class="chip"><AppIcon name="book" :size="14" :stroke="1.9" />共 <b class="tnum">{{ total || '—' }}</b> 个套路</span>
        </div>
      </header>

      <p class="scope-note enter-up" style="--i: 0">
        <span class="scope-icon"><AppIcon name="info" :size="14" :stroke="2" /></span>
        <span
          ><strong>数据口径</strong>　101 国服。适配英雄来自各海克斯的 101 适配榜；技能加点与出装取自该英雄的整体数据，未按海克斯区分。101
          暂无按海克斯区分的技能加点。</span
        >
      </p>

      <!-- 加载中 -->
      <div v-if="loading" class="guide-groups" aria-hidden="true">
        <div v-for="n in 2" :key="n" class="guide-group">
          <div class="skeleton-panel sk-group-head"></div>
          <div class="guide-grid">
            <div v-for="m in 3" :key="m" class="skeleton-panel sk-card"></div>
          </div>
        </div>
      </div>

      <template v-else>
        <section v-for="(group, gi) in groups" :key="group.key" class="guide-group" :aria-labelledby="'guide-group-' + group.key">
          <header class="group-head enter-up" :style="{ '--i': gi + 1 }">
            <span class="group-index tnum">0{{ gi + 1 }}</span>
            <h2 :id="'guide-group-' + group.key">{{ group.title }}</h2>
            <span class="group-desc">{{ group.desc }}</span>
            <span class="group-count tnum">{{ group.items.length }} 个</span>
          </header>

          <div class="guide-grid">
            <button
              v-for="(aug, i) in group.items"
              :key="aug.id"
              v-tilt="{ max: 3.2 }"
              type="button"
              class="guide-card panel-card tilt-card enter-up"
              :style="{ '--i': gi * 2 + 1 + i }"
              @click="navigate('guide', { augId: aug.id })"
            >
              <span class="card-top">
                <span class="card-tile">
                  <img :src="iconSrc('aug', aug.id)" alt="" loading="lazy" decoding="async" draggable="false" />
                </span>
                <span class="card-name">{{ aug.name }}</span>
                <QualityPill :level="aug.level" />
              </span>
              <span class="card-desc">{{ aug.desc }}</span>
              <span class="card-foot">
                <span class="cf-stat">胜率 <b class="tnum" :class="winClass(aug.wr)">{{ fmt2(aug.wr) }}%</b></span>
                <span class="cf-stat">登场率 <b class="tnum">{{ fmt2(aug.pick) }}%</b></span>
                <span class="cf-stat">适配 <b class="tnum">{{ aug.heroCount }}</b> 位</span>
                <span class="cf-arrow"><AppIcon name="chevronRight" :size="15" :stroke="2.1" /></span>
              </span>
            </button>
          </div>
        </section>
      </template>
    </div>
  </main>
</template>

<style scoped>
.guides-wrap {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}

.scope-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 9px 12px;
  border-radius: var(--radius-inner);
  background: color-mix(in srgb, var(--accent-soft) 72%, var(--bg-surface) 28%);
  border: 1px solid var(--border-pink);
  font-size: 12px;
  line-height: 17px;
  color: var(--text-2);
}

.scope-icon {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: var(--radius-xs);
  color: var(--primary);
  background: var(--bg-surface);
  border: 1px solid var(--border-pink);
}

.scope-note strong {
  color: var(--text-1);
  font-weight: 700;
}

/* 深色下再提一档对比度：正文提亮到 slate-300，底色减弱粉调，避免提示条发灰看不清 */
[data-theme='dark'] .scope-note {
  color: #d3dce9;
  background: color-mix(in srgb, var(--accent-soft) 46%, var(--bg-surface) 54%);
  border-color: var(--border-pink-strong);
}

[data-theme='dark'] .scope-note strong {
  color: #ffffff;
}

[data-theme='dark'] .scope-icon {
  color: var(--primary-text);
}

.guide-groups {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.guide-group {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.group-head {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 2px 2px 0;
}

.group-index {
  display: inline-grid;
  place-items: center;
  height: 22px;
  padding: 0 7px;
  border-radius: var(--radius-xs);
  background: var(--primary);
  color: var(--on-primary);
  font-size: 12px;
  font-weight: 700;
  box-shadow: 0 2px 5px -1px var(--primary-shadow);
}

.group-head h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.group-desc {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-count {
  margin-left: auto;
  flex: none;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-pink);
  background: var(--bg-subtle);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
}

.guide-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.guide-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px 14px 11px;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}

.guide-card:hover {
  border-color: var(--border-pink-strong);
  box-shadow: var(--shadow-card-hover);
}

.guide-card:active {
  box-shadow: var(--shadow-control);
}

.guide-card:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.card-top {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.card-tile {
  width: 38px;
  height: 38px;
  flex: none;
  display: grid;
  place-items: center;
  padding: 4px;
  border-radius: var(--radius-inner);
  background: var(--aug-tile-bg);
  border: 1px solid var(--aug-tile-border);
  box-shadow: var(--aug-tile-shadow);
}

.card-tile img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.card-name {
  font-size: 14px;
  line-height: 19px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex: 1;
}

.card-desc {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 36px;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-2);
}

.card-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 7px;
  border-top: 1px solid var(--divider);
}

.cf-stat {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.cf-stat b {
  color: var(--text-1);
  font-weight: 700;
  margin-left: 1px;
}

.cf-stat b.is-high {
  color: var(--win-text);
}
.cf-stat b.is-low {
  color: var(--loss-text);
}

.cf-arrow {
  margin-left: auto;
  display: inline-flex;
  color: var(--text-3);
  opacity: 0.65;
  transition:
    color var(--dur-fast) ease-out,
    transform var(--dur-fast) var(--ease-out),
    opacity var(--dur-fast) ease-out;
}

.guide-card:hover .cf-arrow {
  color: var(--primary);
  opacity: 1;
  transform: translateX(2px);
}

.sk-group-head {
  height: 24px;
  width: 260px;
}
.sk-card {
  height: 148px;
}

@media (max-width: 1080px) {
  .guide-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .guide-groups .sk-card:nth-child(3) {
    display: none;
  }
}

@media (max-width: 760px) {
  .guide-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .guide-groups .sk-card:nth-child(n + 2) {
    display: none;
  }
  .group-desc {
    display: none;
  }
}
</style>
