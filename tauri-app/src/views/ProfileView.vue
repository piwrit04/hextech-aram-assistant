<script setup>
// 资料页（占位框架）：召唤师资料卡 / 常用英雄 / 海克斯偏好。
// 当前使用本地示例与本地 101 排行数据占位；接入客户端时只需替换 services/clientData.js 的实现。
import { computed } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import QualityPill from '../components/ui/QualityPill.vue'
import { useRankingData } from '../services/rankingData'
import { useRoute } from '../composables/useRoute'
import { fetchSummonerProfile, buildFavoriteHeroes, buildHexPreferences } from '../services/clientData'
import { iconSrc } from '../services/icons'
import { fmt2 } from '../utils/format'

const { data, status } = useRankingData()
const { navigate } = useRoute()
const profile = fetchSummonerProfile()
const loading = computed(() => status.value === 'idle' || status.value === 'loading')
const favorites = computed(() => buildFavoriteHeroes(data.value, 3))
const hexPrefs = computed(() => buildHexPreferences(data.value, 4))
const maxPick = computed(() => Math.max(1, ...hexPrefs.value.map((a) => a.pick || 0)))
</script>

<template>
  <main class="page-view scroll-area profile-view">
    <div class="profile-wrap">
      <header class="view-head">
        <div class="view-titles">
          <h1>召唤师资料</h1>
          <p>召唤师档案、常用英雄与海克斯偏好；当前为本地占位框架，字段与结构已为读取客户端预留。</p>
        </div>
        <div class="view-head-extra">
          <span class="chip"><AppIcon name="user" :size="14" :stroke="1.9" />占位框架</span>
        </div>
      </header>

      <div class="profile-grid">
        <!-- 召唤师资料卡 -->
        <section class="profile-card panel-card enter-up" style="--i: 0" aria-labelledby="profile-summoner">
          <div class="summoner-top">
            <span class="summoner-avatar" aria-hidden="true">
              <AppIcon name="user" :size="34" :stroke="1.7" />
            </span>
            <div class="summoner-copy">
              <span class="placeholder-tag">本地占位</span>
              <h2 id="profile-summoner">
                {{ profile.name }} <small>#{{ profile.tag }}</small>
              </h2>
              <p>{{ profile.region }} · {{ profile.title }}</p>
            </div>
          </div>

          <dl class="summoner-stats">
            <div>
              <dt>当前段位</dt>
              <dd>—</dd>
            </div>
            <div>
              <dt>最近对局</dt>
              <dd>—</dd>
            </div>
            <div>
              <dt>海克斯场次</dt>
              <dd>—</dd>
            </div>
          </dl>

          <p class="summoner-note">
            <AppIcon name="info" :size="14" :stroke="2" />
            <span>{{ profile.note }}</span>
          </p>
        </section>

        <div class="profile-side">
          <!-- 常用英雄 -->
          <section class="list-card panel-card enter-up" style="--i: 1" aria-labelledby="profile-heroes">
            <header class="list-head">
              <div class="list-title">
                <h2 id="profile-heroes">常用英雄</h2>
                <span>本地 101 排行登场率 Top 3 占位</span>
              </div>
              <span class="mini-tag">占位数据</span>
            </header>

            <div v-if="loading" class="list-skeleton" aria-hidden="true">
              <span v-for="n in 3" :key="n"></span>
            </div>
            <div v-else class="fav-list" role="list">
              <button
                v-for="hero in favorites"
                :key="hero.id"
                type="button"
                class="fav-row"
                role="listitem"
                @click="navigate('hero', { id: hero.id })"
              >
                <img class="fav-avatar" :src="iconSrc('champ', hero.id)" alt="" loading="lazy" draggable="false" />
                <span class="fav-copy">
                  <strong>{{ hero.name }}</strong>
                  <small>{{ hero.title }} · {{ hero.roles.join(' / ') }}</small>
                </span>
                <span class="fav-metrics">
                  <b class="tnum">{{ fmt2(hero.wr) }}%</b>
                  <small class="tnum">登场 {{ fmt2(hero.pick) }}%</small>
                </span>
                <AppIcon name="chevronRight" :size="14" :stroke="2.1" class="row-arrow" />
              </button>
            </div>
          </section>

          <!-- 海克斯偏好 -->
          <section class="list-card panel-card enter-up" style="--i: 2" aria-labelledby="profile-hex">
            <header class="list-head">
              <div class="list-title">
                <h2 id="profile-hex">海克斯偏好</h2>
                <span>本地 101 排行登场率 Top 4 占位</span>
              </div>
              <span class="mini-tag">占位数据</span>
            </header>

            <div v-if="loading" class="list-skeleton" aria-hidden="true">
              <span v-for="n in 4" :key="n"></span>
            </div>
            <div v-else class="pref-list" role="list">
              <button
                v-for="aug in hexPrefs"
                :key="aug.id"
                type="button"
                class="pref-row"
                role="listitem"
                @click="navigate('augment', { id: aug.id })"
              >
                <span class="pref-tile">
                  <img :src="iconSrc('aug', aug.id)" alt="" loading="lazy" draggable="false" />
                </span>
                <span class="pref-copy">
                  <span class="pref-name">
                    <strong>{{ aug.name }}</strong>
                    <QualityPill :level="aug.level" />
                  </span>
                  <span class="pref-bar" aria-hidden="true">
                    <i :style="{ width: Math.max(8, Math.round((aug.pick / maxPick) * 100)) + '%' }"></i>
                  </span>
                </span>
                <span class="pref-metrics">
                  <b class="tnum">{{ fmt2(aug.pick) }}%</b>
                  <small>登场率</small>
                </span>
              </button>
            </div>
          </section>
        </div>
      </div>

      <p class="api-note enter-up" style="--i: 3">
        <AppIcon name="layers" :size="14" :stroke="1.9" />
        <span
          ><strong>接口预留</strong>　数据适配层 <code>services/clientData.js</code>：fetchSummonerProfile / buildFavoriteHeroes /
          buildHexPreferences / buildLiveMatch。接入客户端后替换实现即可，页面版式不需要改动。</span
        >
      </p>
    </div>
  </main>
</template>

<style scoped>
.profile-wrap {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}

.profile-grid {
  display: grid;
  grid-template-columns: 330px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.profile-card {
  padding: 16px;
}

.summoner-top {
  display: flex;
  align-items: center;
  gap: 12px;
}

.summoner-avatar {
  width: 62px;
  height: 62px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-window);
  background: var(--accent-soft);
  border: 1.5px solid var(--border-pink-strong);
  color: var(--primary-text);
}

.summoner-copy {
  min-width: 0;
}

.placeholder-tag {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  margin-bottom: 4px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.summoner-copy h2 {
  margin: 0;
  font-size: 18px;
  line-height: 24px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.summoner-copy h2 small {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
}

.summoner-copy p {
  margin: 2px 0 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

.summoner-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0;
  margin: 14px 0 0;
  padding: 12px 0 2px;
  border-top: 1px solid var(--divider);
}

.summoner-stats > div {
  min-width: 0;
  padding: 0 6px;
  border-left: 1px solid var(--divider);
}

.summoner-stats > div:first-child {
  padding-left: 0;
  border-left: none;
}

.summoner-stats dt {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
}

.summoner-stats dd {
  margin: 4px 0 0;
  font-size: 18px;
  line-height: 24px;
  font-weight: 700;
  color: var(--text-2);
}

.summoner-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 14px 0 0;
  padding-top: 12px;
  border-top: 1px dashed var(--divider);
  font-size: 12px;
  line-height: 17px;
  color: var(--text-3);
}

.summoner-note .app-icon {
  flex: none;
  margin-top: 1px;
  color: var(--primary);
}

.profile-side {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.list-card {
  padding: 13px 14px 6px;
}

.list-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--divider);
}

.list-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.list-title h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
}

.list-title span {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mini-tag {
  flex: none;
  height: 22px;
  display: inline-flex;
  align-items: center;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.fav-row,
.pref-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 54px;
  padding: 6px 4px 6px 2px;
  text-align: left;
  border-radius: var(--radius-control);
  border-bottom: 1px solid var(--divider);
  transition: background-color var(--dur-fast) ease-out;
}

.fav-row:last-child,
.pref-row:last-child {
  border-bottom-color: transparent;
}

.fav-row:hover,
.pref-row:hover {
  background: var(--row-hover);
}

.fav-avatar {
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: var(--radius-control);
  object-fit: cover;
  border: 1px solid var(--border-pink-strong);
  background: var(--bg-subtle);
}

.fav-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.fav-copy strong {
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fav-copy small {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fav-metrics {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex: none;
}

.fav-metrics b {
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  color: var(--text-1);
}

.fav-metrics small {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

.row-arrow {
  flex: none;
  color: var(--text-3);
  opacity: 0.65;
}

.fav-row:hover .row-arrow,
.pref-row:hover .row-arrow {
  color: var(--primary);
  opacity: 1;
}

.pref-tile {
  width: 34px;
  height: 34px;
  flex: none;
  display: grid;
  place-items: center;
  padding: 4px;
  border-radius: var(--radius-control);
  background: var(--aug-tile-bg);
  border: 1px solid var(--aug-tile-border);
}

.pref-tile img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.pref-copy {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  flex: 1;
}

.pref-name {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pref-name strong {
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pref-bar {
  display: block;
  height: 5px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  overflow: hidden;
}

.pref-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--primary);
}

.pref-metrics {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex: none;
  min-width: 54px;
}

.pref-metrics b {
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  color: var(--text-1);
}

.pref-metrics small {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

.list-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 0 8px;
}

.list-skeleton span {
  height: 38px;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  animation: pulse 1.2s ease-in-out infinite;
}

@keyframes pulse {
  50% {
    opacity: 0.45;
  }
}

.api-note {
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

.api-note .app-icon {
  flex: none;
  margin-top: 2px;
  color: var(--primary);
}

.api-note strong {
  color: var(--text-1);
  font-weight: 700;
}

.api-note code {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--primary-text);
  background: var(--bg-surface);
  padding: 0 4px;
  border-radius: var(--radius-xs);
}

@media (max-width: 980px) {
  .profile-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
