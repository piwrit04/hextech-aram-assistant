<script setup>
// 关于页：版本、更新日志、数据来源与致谢。
import { computed } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import PressButton from '../components/ui/PressButton.vue'
import BackButton from '../components/detail/BackButton.vue'
import { CHANGELOG } from '../data/changelog'
import pkg from '../../package.json'
import { useRankingData } from '../services/rankingData'
import { appUpdateStore, checkAppUpdateNow } from '../services/updateService'
import { isTauri } from '../platform/runtime'
import { LINKS, openExternal } from '../services/externalLinks'
import { showToast } from '../composables/useToast'

const appVersion = pkg.version
const { data } = useRankingData()
const meta = computed(() => data.value?.meta || null)

const updateMessage = computed(() => {
  const r = appUpdateStore.result
  if (!r) return '尚未检查应用更新。'
  if (r.hasUpdate) return `发现新版本 v${r.latest}（当前 v${appVersion}），可到发布页下载新安装包。`
  if (r.available) return `当前已是最新版本 v${appVersion}。`
  return r.message || '仓库还没有发布过安装包版本，暂时无可检查的更新。'
})

async function openLink(url, okText) {
  const res = await openExternal(url)
  if (res.ok) showToast(okText, 'ok')
  else showToast(res.message || '无法打开链接', 'error')
}
</script>

<template>
  <main class="page-view scroll-area about-view">
    <div class="about-wrap">
      <BackButton label="返回设置" fallback="settings" />

      <header class="view-head">
        <div class="view-titles">
          <h1>关于海克斯档案</h1>
          <p>版本信息、更新日志、数据来源与致谢。</p>
        </div>
        <div class="view-head-extra">
          <span class="chip tnum">v{{ appVersion }}</span>
        </div>
      </header>

      <!-- 版本 -->
      <section class="about-card panel-card enter-up" style="--i: 0" aria-labelledby="about-version">
        <div class="ver-row">
          <span class="ver-mark" aria-hidden="true"><AppIcon name="sparkles" :size="22" :stroke="1.9" /></span>
          <div class="ver-copy">
            <h2 id="about-version">海克斯档案 <small class="tnum">v{{ appVersion }}</small></h2>
            <p>英雄联盟海克斯大乱斗数据助手 · 桌面版</p>
          </div>
          <span class="status-pill">当前版本</span>
        </div>

        <div class="ver-actions">
          <PressButton
            variant="soft"
            class="about-btn"
            :disabled="appUpdateStore.checking || !isTauri"
            :aria-busy="appUpdateStore.checking"
            @click="checkAppUpdateNow()"
          >
            <AppIcon name="search" :size="14" :stroke="2" />
            {{ appUpdateStore.checking ? '正在检查…' : '检查应用更新' }}
          </PressButton>
          <button type="button" class="flat-btn about-btn" @click="openLink(LINKS.releases, '已在浏览器打开发布页')">
            <AppIcon name="external" :size="14" :stroke="2" />
            打开发布页
          </button>
        </div>
        <p class="ver-note">{{ appUpdateStore.checking ? '正在连接 GitHub 检查应用更新…' : updateMessage }}</p>
      </section>

      <div class="about-grid">
        <!-- 更新日志 -->
        <section class="about-card panel-card enter-up" style="--i: 1" aria-labelledby="about-changelog">
          <header class="card-title">
            <h2 id="about-changelog">更新日志</h2>
            <span>按版本倒序</span>
          </header>
          <div class="log-list">
            <article v-for="entry in CHANGELOG" :key="entry.version" class="log-entry" :class="{ 'is-current': entry.version === appVersion }">
              <header class="log-meta">
                <b class="tnum">v{{ entry.version }}</b>
                <span v-if="entry.version === appVersion" class="log-current">当前版本</span>
                <span v-for="tag in entry.tags" :key="tag" class="log-tag">{{ tag }}</span>
                <span class="log-date tnum">{{ entry.date }}</span>
              </header>
              <ul class="log-items">
                <li v-for="item in entry.items" :key="item">{{ item }}</li>
              </ul>
            </article>
          </div>
        </section>

        <div class="about-side">
          <!-- 数据来源 -->
          <section class="about-card panel-card enter-up" style="--i: 2" aria-labelledby="about-source">
            <header class="card-title">
              <h2 id="about-source">数据来源</h2>
              <span class="status-pill is-quiet">本地离线</span>
            </header>
            <dl class="meta-list">
              <div>
                <dt>数据站点</dt>
                <dd>101.qq.com（国服海克斯大乱斗数据）</dd>
              </div>
              <div>
                <dt>当前版本</dt>
                <dd class="tnum">{{ meta ? meta.patch : '—' }} · 统计日期 {{ meta ? meta.date : '—' }}</dd>
              </div>
              <div>
                <dt>数据规模</dt>
                <dd class="tnum">{{ meta ? `${meta.heroCount} 位英雄 · ${meta.augmentCount} 个海克斯` : '—' }}</dd>
              </div>
              <div>
                <dt>同步状态</dt>
                <dd>开发阶段已暂停 101 抓取，当前使用安装包内置数据</dd>
              </div>
            </dl>
            <button type="button" class="flat-btn source-link" @click="openLink(LINKS.data101, '已在浏览器打开 101 数据站')">
              <AppIcon name="database" :size="14" :stroke="1.9" />
              打开 101 数据站
              <AppIcon name="external" :size="13" :stroke="2" />
            </button>
          </section>

          <!-- 致谢 -->
          <section class="about-card panel-card enter-up" style="--i: 3" aria-labelledby="about-thanks">
            <header class="card-title">
              <h2 id="about-thanks">致谢</h2>
              <span>开源与社区</span>
            </header>
            <ul class="thanks-list">
              <li>
                <AppIcon name="heart" :size="14" :stroke="1.9" />
                <span><strong>LeiBox</strong> 社区组件：立体按压按钮（作者：少荃 / 抖音宝龙体育优品小铺）</span>
              </li>
              <li>
                <AppIcon name="heart" :size="14" :stroke="1.9" />
                <span><strong>Geist / Geist Mono</strong> 字体（Vercel，SIL Open Font License）</span>
              </li>
              <li>
                <AppIcon name="heart" :size="14" :stroke="1.9" />
                <span><strong>Lucide</strong> 风格线性图标（界面内自绘 SVG，不引入图标库）</span>
              </li>
              <li>
                <AppIcon name="heart" :size="14" :stroke="1.9" />
                <span><strong>101 数据站</strong> 提供国服海克斯大乱斗数据口径</span>
              </li>
              <li>
                <AppIcon name="heart" :size="14" :stroke="1.9" />
                <span><strong>Tauri 2 · Vue 3 · Vite</strong> 桌面端技术栈</span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
.about-wrap {
  max-width: 1100px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}

.about-card {
  padding: 15px 16px;
}

.ver-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.ver-mark {
  width: 46px;
  height: 46px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-window);
  background: linear-gradient(135deg, var(--accent) 0%, var(--primary) 100%);
  color: var(--on-primary);
  box-shadow: var(--shadow-brand);
}

.ver-copy {
  min-width: 0;
  flex: 1;
}

.ver-copy h2 {
  margin: 0;
  font-size: 17px;
  line-height: 24px;
  font-weight: 700;
  color: var(--text-1);
}

.ver-copy h2 small {
  font-size: 12px;
  font-weight: 600;
  color: var(--primary-text);
  margin-left: 4px;
}

.ver-copy p {
  margin: 2px 0 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
}

.status-pill {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-pink-strong);
  background: var(--accent-soft);
  color: var(--primary-text);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.status-pill.is-quiet {
  border-color: var(--border-neutral);
  background: var(--bg-subtle);
  color: var(--text-3);
}

.ver-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.about-btn {
  height: 32px !important;
  font-size: 12px;
}

.ver-note {
  margin: 9px 0 0;
  font-size: 12px;
  line-height: 17px;
  color: var(--text-3);
}

.about-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 12px;
  align-items: start;
}

.about-side {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.card-title {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--divider);
}

.card-title h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
}

.card-title span {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-3);
}

.log-entry {
  padding: 12px 0 8px;
  border-bottom: 1px dashed var(--divider);
}

.log-entry:last-child {
  border-bottom: none;
  padding-bottom: 2px;
}

.log-meta {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.log-meta b {
  font-size: 14px;
  line-height: 19px;
  font-weight: 700;
  color: var(--text-1);
}

.log-entry.is-current .log-meta b {
  color: var(--primary-text);
}

.log-current,
.log-tag {
  display: inline-flex;
  align-items: center;
  height: 21px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  border: 1px solid var(--border-pink);
  color: var(--primary-text);
  font-size: 12px;
  font-weight: 600;
}

.log-tag {
  background: var(--bg-subtle);
  border-color: var(--border-neutral);
  color: var(--text-2);
}

.log-date {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-3);
}

.log-items {
  margin: 7px 0 0;
  padding-left: 17px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.log-items li {
  font-size: 12px;
  line-height: 18px;
  color: var(--text-2);
}

.log-items li::marker {
  color: var(--primary-text);
}

.meta-list {
  margin: 0;
  display: flex;
  flex-direction: column;
}

.meta-list > div {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--divider);
}

.meta-list dt {
  flex: none;
  width: 66px;
  font-size: 12px;
  line-height: 17px;
  color: var(--text-3);
}

.meta-list dd {
  margin: 0;
  min-width: 0;
  font-size: 12px;
  line-height: 17.5px;
  font-weight: 500;
  color: var(--text-1);
}

.source-link {
  margin-top: 10px;
  height: 32px;
  font-size: 12px;
}

.thanks-list {
  margin: 0;
  padding: 4px 0 0;
  list-style: none;
  display: flex;
  flex-direction: column;
}

.thanks-list li {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 7px 0;
  border-bottom: 1px solid var(--divider);
  font-size: 12px;
  line-height: 17.5px;
  color: var(--text-2);
}

.thanks-list li:last-child {
  border-bottom: none;
}

.thanks-list .app-icon {
  flex: none;
  margin-top: 2px;
  color: var(--primary);
}

.thanks-list strong {
  color: var(--text-1);
  font-weight: 700;
}

@media (max-width: 980px) {
  .about-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
