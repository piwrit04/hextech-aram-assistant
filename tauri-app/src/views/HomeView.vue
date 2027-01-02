<script setup>
import { computed } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import QualityPill from '../components/ui/QualityPill.vue'
import { useRankingData } from '../services/rankingData'
import { useRoute } from '../composables/useRoute'
import { iconSrc } from '../services/icons'
import { fmt2, winClass } from '../utils/format'

const { data } = useRankingData()
const { navigate, goRoot } = useRoute()

// 胜率速览：英雄 / 海克斯各取胜率前三（与排行榜口径一致）
const topHeroes = computed(() => {
  if (!data.value) return []
  return [...data.value.heroes].sort((a, b) => b.wr - a.wr || a.rank - b.rank).slice(0, 3)
})
const topAugments = computed(() => {
  if (!data.value) return []
  return [...data.value.augments].sort((a, b) => b.wr - a.wr || a.rank - b.rank).slice(0, 3)
})
</script>

<template>
  <main class="page-view scroll-area home-view">
    <header class="view-head">
      <div class="view-titles">
        <h1>首页</h1>
        <p v-if="data">{{ data.meta.region }} · {{ data.meta.patch }} · 数据更新 {{ data.meta.date }} · 收录 {{ data.meta.heroCount }} 位英雄 / {{ data.meta.augmentCount }} 个海克斯</p>
        <p v-else>海克斯大乱斗数据助手</p>
      </div>
    </header>

    <div class="home-body">
      <!-- 快捷入口 -->
      <section class="quick-grid" aria-label="快捷入口">
        <button type="button" class="quick-card" @click="goRoot('ranking')">
          <span class="quick-icon"><AppIcon name="trophy" :size="20" :stroke="1.9" /></span>
          <span class="quick-text">
            <strong>强度排行</strong>
            <small>海克斯大乱斗英雄榜 · 胜率 / 登场率 / 场次</small>
          </span>
          <AppIcon name="chevronRight" :size="18" :stroke="1.9" class="quick-arrow" />
        </button>
        <button type="button" class="quick-card" @click="goRoot('augments')">
          <span class="quick-icon"><AppIcon name="sparkles" :size="20" :stroke="1.9" /></span>
          <span class="quick-text">
            <strong>海克斯排行</strong>
            <small>海克斯强度梯度 · 胜率 / 登场率 / 适配英雄</small>
          </span>
          <AppIcon name="chevronRight" :size="18" :stroke="1.9" class="quick-arrow" />
        </button>
      </section>

      <!-- 胜率速览 -->
      <section class="board-grid" aria-label="胜率速览">
        <div class="panel-card board">
          <header class="board-head">
            <span class="board-title"><span class="board-ic"><AppIcon name="trophy" :size="16" :stroke="1.9" /></span>英雄胜率 Top 3</span>
            <button type="button" class="board-more" @click="goRoot('ranking')">查看全部<AppIcon name="chevronRight" :size="14" :stroke="2" /></button>
          </header>
          <ol class="board-list">
            <template v-if="data">
              <li v-for="(h, i) in topHeroes" :key="h.id">
                <button type="button" class="board-row" @click="navigate('hero', { id: h.id })">
                  <span class="board-rank tnum" :class="{ 'is-top': i === 0 }">{{ i + 1 }}</span>
                  <img class="board-avatar" :src="iconSrc('champ', h.id)" alt="" loading="lazy" decoding="async" draggable="false" />
                  <span class="board-name">{{ h.name }}</span>
                  <span class="board-sub">{{ (h.roles || []).join(' / ') }}</span>
                  <span class="wr tnum board-val" :class="winClass(h.wr)">{{ fmt2(h.wr) }}<small>%</small></span>
                </button>
              </li>
            </template>
            <template v-else>
              <li v-for="n in 3" :key="n" class="board-sk"></li>
            </template>
          </ol>
        </div>

        <div class="panel-card board">
          <header class="board-head">
            <span class="board-title"><span class="board-ic"><AppIcon name="gem" :size="16" :stroke="1.9" /></span>海克斯胜率 Top 3</span>
            <button type="button" class="board-more" @click="goRoot('augments')">查看全部<AppIcon name="chevronRight" :size="14" :stroke="2" /></button>
          </header>
          <ol class="board-list">
            <template v-if="data">
              <li v-for="(a, i) in topAugments" :key="a.id">
                <button type="button" class="board-row" @click="navigate('augment', { id: a.id })">
                  <span class="board-rank tnum" :class="{ 'is-top': i === 0 }">{{ i + 1 }}</span>
                  <span class="board-aug">
                    <img
                      :class="{ 'is-light-ink': a.iconTone === 'light' }"
                      :src="iconSrc('aug', a.id)"
                      alt=""
                      loading="lazy"
                      decoding="async"
                      draggable="false"
                    />
                  </span>
                  <span class="board-name">{{ a.name }}</span>
                  <QualityPill :level="a.level" />
                  <span class="wr tnum board-val" :class="winClass(a.wr)">{{ fmt2(a.wr) }}<small>%</small></span>
                </button>
              </li>
            </template>
            <template v-else>
              <li v-for="n in 3" :key="n" class="board-sk"></li>
            </template>
          </ol>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.home-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* ---- 快捷入口卡 ---- */
.quick-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 12px;
}

.quick-card {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 16px 18px;
  text-align: left;
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  border: 1px solid var(--border-lavender);
  box-shadow: var(--shadow-card);
  transition:
    border-color var(--dur-fast) ease-out,
    box-shadow var(--dur-base) ease-out,
    transform var(--dur-base) var(--ease-out);
}

.quick-card:hover {
  border-color: var(--border-pink-strong);
  box-shadow: var(--shadow-card-hover);
  transform: translateY(-2px);
}

.quick-icon {
  width: 42px;
  height: 42px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-inner);
  background: var(--primary-wash);
  color: var(--primary);
}

.quick-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.quick-text strong {
  font-size: 15px;
  line-height: 20px;
  font-weight: 600;
  color: var(--text-1);
}

.quick-text small {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quick-arrow {
  margin-left: auto;
  flex: none;
  color: var(--text-3);
  opacity: 0.7;
  transition:
    color var(--dur-fast) ease-out,
    transform var(--dur-fast) var(--ease-out),
    opacity var(--dur-fast) ease-out;
}

.quick-card:hover .quick-arrow {
  color: var(--primary);
  opacity: 1;
  transform: translateX(2px);
}

/* ---- 胜率速览面板 ---- */
.board-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 12px;
}

.board {
  padding: 16px 14px 10px;
}

.board-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 4px 8px;
}

.board-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
}

.board-ic {
  width: 28px;
  height: 28px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-control);
  background: var(--primary-wash);
  color: var(--primary);
}

.board-more {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  transition: color var(--dur-fast) ease-out;
}

.board-more:hover {
  color: var(--text-1);
  font-weight: 600;
}

.board-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.board-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 8px;
  border-radius: var(--radius-control);
  text-align: left;
  transition: background var(--dur-fast) ease-out;
}

.board-row:hover {
  background: var(--row-hover);
}

.board-rank {
  width: 14px;
  flex: none;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  text-align: center;
}

.board-rank.is-top {
  color: var(--rank-gold);
}

.board-avatar,
.board-aug {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: var(--radius-control);
  overflow: hidden;
}

.board-avatar {
  object-fit: cover;
  border: 1px solid var(--border-lavender);
}

.board-aug {
  display: grid;
  place-items: center;
  padding: 3px;
  background: var(--aug-tile-bg);
  border: 1px solid var(--aug-tile-border);
  box-shadow: var(--aug-tile-shadow);
}

.board-aug img {
  width: 28px;
  height: 28px;
  object-fit: contain;
}

.board-name {
  flex: none;
  font-size: 14px;
  line-height: 20px;
  font-weight: 500;
  color: var(--text-1);
  max-width: 9em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.board-sub {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.board-val {
  margin-left: auto;
  flex: none;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
}

.board-val small {
  margin-left: 1px;
  font-size: 11.5px;
  font-weight: 600;
}

/* 首页胜率速览：与全站一致按 50% 分界着色，百分号跟随数字同色 */
.board-val.is-high {
  color: var(--win-text);
}
.board-val.is-low {
  color: var(--loss-text);
}
.board-val.is-high small,
.board-val.is-low small {
  color: inherit;
  opacity: 0.72;
}

.board-sk {
  height: 48px;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

/* 海克斯行：品质胶囊与胜率之间自适应 */
.board .quality-pill {
  flex: none;
}
/* DESIGN.md §5.1：无工具栏页面 标题→内容 16px */
.home-view .view-head { margin-bottom: 16px; }
</style>
