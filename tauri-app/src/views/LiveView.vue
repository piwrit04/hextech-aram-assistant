<script setup>
// 对局中页（静态框架）：十人阵容 + 双方英雄 + 每人的海克斯推荐位。
// 当前为占位数据（本地 101 排行头部英雄），接入客户端后由 services/clientData.js 的 buildLiveMatch 返回真实对局。
import { computed } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import { useRankingData } from '../services/rankingData'
import { useRoute } from '../composables/useRoute'
import { buildLiveMatch } from '../services/clientData'
import { iconSrc } from '../services/icons'

const { data, status } = useRankingData()
const { navigate } = useRoute()
const loading = computed(() => status.value === 'idle' || status.value === 'loading')
const match = computed(() => buildLiveMatch(data.value))
</script>

<template>
  <main class="page-view scroll-area live-view">
    <div class="live-wrap">
      <header class="view-head">
        <div class="view-titles">
          <h1>对局中</h1>
          <p>十人阵容、双方英雄与海克斯推荐位；当前为静态框架，等待接入客户端实时对局。</p>
        </div>
        <div class="view-head-extra">
          <span class="chip"><AppIcon name="activity" :size="14" :stroke="1.9" />静态框架</span>
        </div>
      </header>

      <section class="match-bar panel-card enter-up" style="--i: 0" aria-label="当前对局">
        <div class="match-main">
          <span class="match-icon"><AppIcon name="gamepad" :size="18" :stroke="1.9" /></span>
          <div class="match-copy">
            <strong>{{ match ? match.mode : '海克斯大乱斗 · 演示对局' }}</strong>
            <span>未连接客户端 · 以下阵容与海克斯为本地占位数据</span>
          </div>
        </div>
        <div class="match-tags">
          <span class="status-tag">等待客户端</span>
          <span class="status-tag is-quiet">占位数据</span>
        </div>
      </section>

      <div v-if="loading" class="live-teams" aria-hidden="true">
        <div v-for="n in 2" :key="n" class="team-panel panel-card skeleton-team">
          <span v-for="m in 5" :key="m"></span>
        </div>
      </div>

      <div v-else-if="match" class="live-teams">
        <section
          v-for="(team, ti) in [match.teams.blue, match.teams.red]"
          :key="ti"
          class="team-panel panel-card enter-up"
          :class="ti === 0 ? 'is-blue' : 'is-red'"
          :style="{ '--i': ti + 1 }"
          :aria-label="ti === 0 ? '蓝方阵容' : '红方阵容'"
        >
          <header class="team-head">
            <span class="team-dot" aria-hidden="true"></span>
            <h2>{{ ti === 0 ? '蓝方' : '红方' }}</h2>
            <span class="team-sub">5 人 · 每人 3 个海克斯推荐位</span>
          </header>

          <div class="slot-list" role="list">
            <div v-for="slot in team" :key="slot.seat" class="live-row" role="listitem">
              <span class="seat tnum">{{ slot.seat }}</span>
              <button type="button" class="champ-cell" :title="`查看 ${slot.champion.name} 英雄详情`" @click="navigate('hero', { id: slot.champion.id })">
                <img class="champ-avatar" :src="iconSrc('champ', slot.champion.id)" alt="" loading="lazy" draggable="false" />
                <span class="champ-copy">
                  <strong>{{ slot.champion.name }}</strong>
                  <small>{{ slot.player }}</small>
                </span>
              </button>
              <div class="aug-slots" aria-label="海克斯推荐位">
                <span
                  v-for="(aug, ai) in slot.augments"
                  :key="ai"
                  class="aug-slot"
                  :class="{ 'is-empty': !aug }"
                  :title="aug ? `${aug.name}（推荐位 ${ai + 1}）` : `推荐位 ${ai + 1}`"
                >
                  <template v-if="aug">
                    <img :src="iconSrc('aug', aug.id)" alt="" loading="lazy" draggable="false" />
                    <span>{{ aug.name }}</span>
                  </template>
                  <template v-else>
                    <AppIcon name="sparkles" :size="14" :stroke="1.8" />
                    <span>推荐位 {{ ai + 1 }}</span>
                  </template>
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <p class="live-note enter-up" style="--i: 3">
        <AppIcon name="info" :size="14" :stroke="2" />
        <span
          ><strong>说明</strong>　当前对局中页为静态框架：十人布局、双方英雄与三格海克斯推荐位均已定版，接入客户端后按真实对局填充（数据入口
          <code>services/clientData.js → buildLiveMatch</code>）。</span
        >
      </p>
    </div>
  </main>
</template>

<style scoped>
.live-wrap {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}

.match-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
}

.match-main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.match-icon {
  width: 34px;
  height: 34px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-inner);
  background: var(--accent-soft);
  border: 1px solid var(--border-pink);
  color: var(--primary-text);
}

.match-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.match-copy strong {
  font-size: 14px;
  line-height: 19px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.match-copy span {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.match-tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.status-tag {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-pink);
  background: var(--accent-soft);
  color: var(--primary-text);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.status-tag.is-quiet {
  border-color: var(--border-neutral);
  background: var(--bg-subtle);
  color: var(--text-3);
}

.live-teams {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}

.team-panel {
  padding: 13px 12px 8px;
}

.team-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px 9px;
  border-bottom: 1px solid var(--divider);
}

.team-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex: none;
  background: var(--team-blue);
}

.team-panel.is-red .team-dot {
  background: var(--team-red);
}

.team-head h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
}

.team-sub {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.live-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 62px;
  padding: 8px 4px;
  border-bottom: 1px solid var(--divider);
}

.live-row:last-child {
  border-bottom-color: transparent;
}

.seat {
  width: 18px;
  flex: none;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-3);
}

.champ-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 128px;
  flex: none;
  min-width: 0;
  padding: 3px 4px;
  border-radius: var(--radius-control);
  text-align: left;
  transition: background-color var(--dur-fast) ease-out;
}

.champ-cell:hover {
  background: var(--row-hover);
}

.champ-avatar {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: var(--radius-control);
  object-fit: cover;
  border: 1px solid var(--border-pink-strong);
  background: var(--bg-subtle);
}

.champ-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.champ-copy strong {
  font-size: 13px;
  line-height: 17px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.champ-copy small {
  font-size: 12px;
  line-height: 15px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.aug-slots {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
  flex: 1;
  min-width: 0;
}

.aug-slot {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: 34px;
  padding: 0 5px;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
}

.aug-slot img {
  width: 22px;
  height: 22px;
  flex: none;
  object-fit: contain;
  border-radius: var(--radius-xs);
  background: var(--aug-tile-bg);
  border: 1px solid var(--aug-tile-border);
}

.aug-slot span {
  min-width: 0;
  font-size: 12px;
  line-height: 15px;
  font-weight: 500;
  color: var(--text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.aug-slot.is-empty {
  justify-content: center;
  border-style: dashed;
  border-color: var(--border-neutral);
  background: transparent;
  color: var(--text-3);
}

.aug-slot.is-empty span {
  color: var(--text-3);
}

.skeleton-team {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 330px;
}

.skeleton-team span {
  display: block;
  height: 46px;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  animation: pulse 1.2s ease-in-out infinite;
}

@keyframes pulse {
  50% {
    opacity: 0.45;
  }
}

.live-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-inner);
  background: var(--bg-subtle);
  border: 1px dashed var(--border-neutral);
  font-size: 12px;
  line-height: 18px;
  color: var(--text-2);
}

.live-note .app-icon {
  flex: none;
  margin-top: 2px;
  color: var(--primary);
}

.live-note strong {
  color: var(--text-1);
  font-weight: 700;
}

.live-note code {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--primary-text);
  background: var(--bg-surface);
  padding: 0 4px;
  border-radius: var(--radius-xs);
}

@media (max-width: 1060px) {
  .live-teams {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 680px) {
  .match-bar {
    flex-wrap: wrap;
  }
  .champ-cell {
    width: 112px;
  }
}
</style>
