<script setup>
import { computed } from 'vue'
import AppIcon from '../components/ui/AppIcon.vue'
import RollingNumber from '../components/ui/RollingNumber.vue'
import PressButton from '../components/ui/PressButton.vue'
import { useTheme, ACCENTS } from '../composables/useTheme'
import { useMotion, MOTION_MODES } from '../composables/useMotion'
import { useRankingData } from '../services/rankingData'
import pkg from '../../package.json'

const { theme, accent, setTheme, setAccent } = useTheme()
const { motionMode, systemReduce, setMotion } = useMotion()
const { data } = useRankingData()
const meta = computed(() => data.value?.meta || null)
// 数据来源原文是一整句（含分号），拆成多行展示，避免 URL / 文件名被拦腰折断
const sourceLines = computed(() =>
  String(meta.value?.source || '—')
    .split(/[；;]/)
    .map((s) => s.trim())
    .filter(Boolean)
)
const accentInfo = computed(() => ACCENTS.find((a) => a.id === accent.value) || ACCENTS[0])
const appVersion = pkg.version

const SOON_ITEMS = [
  { icon: 'refresh', title: '数据自动更新', desc: '启动时检查 101 新版本并增量同步排行与海克斯数据' },
  { icon: 'gamepad', title: '读取客户端战绩', desc: '读取本机客户端对局记录、常用英雄与海克斯偏好' },
  { icon: 'keyboard', title: '快捷键与托盘', desc: '全局快捷键呼出、关闭窗口时最小化到系统托盘' },
  { icon: 'info', title: '关于与更新', desc: `海克斯档案 v${appVersion} · 检查新版本与查看更新日志` },
]
</script>

<template>
  <main class="page-view scroll-area settings-view">
    <div class="settings-wrap">
      <header class="view-head">
        <div class="view-titles">
          <h1>设置</h1>
          <p>调整外观主题，查看当前数据版本与后续功能规划。</p>
        </div>
        <div class="view-head-extra">
          <span class="chip"><AppIcon name="shield" :size="14" :stroke="1.9" />本地离线数据</span>
        </div>
      </header>

      <div class="settings-grid">
        <!-- 外观 -->
        <section class="settings-card panel-card enter-up" style="--i: 0" aria-labelledby="settings-appearance">
          <header class="card-head">
            <span class="card-icon"><AppIcon name="palette" :size="18" :stroke="1.9" /></span>
            <div class="card-titles">
              <h2 id="settings-appearance">外观</h2>
              <p>深浅色与强调色会立即生效，并在下次启动时恢复。</p>
            </div>
          </header>

          <div class="setting-block">
            <div class="block-label">
              <h3>主题模式</h3>
              <span>当前：{{ theme === 'dark' ? '深色' : '浅色' }}</span>
            </div>
            <div class="theme-choices" role="group" aria-label="主题模式">
              <button
                type="button"
                class="theme-option"
                :class="{ 'is-active': theme === 'light' }"
                :aria-pressed="theme === 'light'"
                @click="setTheme('light')"
              >
                <span class="theme-preview light" aria-hidden="true">
                  <i class="tp-side"></i>
                  <i class="tp-card"></i>
                  <i class="tp-line"></i>
                </span>
                <span class="theme-name">
                  <AppIcon name="sun" :size="15" :stroke="2" />
                  浅色 · 粉白
                </span>
                <span class="theme-check"><AppIcon v-if="theme === 'light'" name="check" :size="13" :stroke="2.6" /></span>
              </button>

              <button
                type="button"
                class="theme-option"
                :class="{ 'is-active': theme === 'dark' }"
                :aria-pressed="theme === 'dark'"
                @click="setTheme('dark')"
              >
                <span class="theme-preview dark" aria-hidden="true">
                  <i class="tp-side"></i>
                  <i class="tp-card"></i>
                  <i class="tp-line"></i>
                </span>
                <span class="theme-name">
                  <AppIcon name="moon" :size="15" :stroke="2" />
                  深色 · 夜幕
                </span>
                <span class="theme-check"><AppIcon v-if="theme === 'dark'" name="check" :size="13" :stroke="2.6" /></span>
              </button>
            </div>
          </div>

          <div class="setting-block">
            <div class="block-label">
              <h3>强调色</h3>
              <span>{{ accentInfo.note }}</span>
            </div>
            <div class="accent-choices" role="group" aria-label="强调色">
              <button
                v-for="item in ACCENTS"
                :key="item.id"
                type="button"
                class="accent-option"
                :class="{ 'is-active': accent === item.id }"
                :aria-pressed="accent === item.id"
                @click="setAccent(item.id)"
              >
                <span class="accent-swatch" :style="{ '--swatch': item.color }" aria-hidden="true">
                  <AppIcon v-if="accent === item.id" name="check" :size="14" :stroke="2.8" />
                </span>
                <span class="accent-copy">
                  <strong>{{ item.label }}</strong>
                  <small>{{ item.id === 'pink' ? '默认' : item.color }}</small>
                </span>
              </button>
            </div>
          </div>

          <div class="setting-block">
            <div class="block-label">
              <h3>动效</h3>
              <span>{{ motionMode === 'system' ? (systemReduce ? '系统：减少动态效果' : '系统：开启动画') : motionMode === 'full' ? '始终播放' : '已关闭' }}</span>
            </div>
            <div class="motion-choices" role="group" aria-label="动效偏好">
              <PressButton
                v-for="item in MOTION_MODES"
                :key="item.id"
                class="motion-btn"
                variant="soft"
                :active="motionMode === item.id"
                :aria-pressed="motionMode === item.id"
                @click="setMotion(item.id)"
              >
                {{ item.label }}
              </PressButton>
            </div>
            <p class="motion-hint">
              <template v-if="motionMode === 'system' && systemReduce">
                系统开启了「减少动态效果」，动效已自动降级；选「完整动效」可强制开启，方便查看过渡、倾斜高光与数字滚动。
              </template>
              <template v-else-if="motionMode === 'system'">跟随系统设置：系统未开启「减少动态效果」，入场、倾斜高光与过渡正常播放。</template>
              <template v-else-if="motionMode === 'full'">始终播放入场、倾斜高光、数字滚动与页面过渡，不受系统设置影响。</template>
              <template v-else>关闭全部过渡与入场动效，界面切换即时完成。</template>
            </p>
          </div>
        </section>

        <!-- 数据信息 -->
        <section class="settings-card data-card panel-card enter-up" style="--i: 1" aria-labelledby="settings-data">
          <header class="card-head">
            <span class="card-icon"><AppIcon name="database" :size="18" :stroke="1.9" /></span>
            <div class="card-titles">
              <h2 id="settings-data">数据信息</h2>
              <p>当前版本内置的国服 101 海克斯大乱斗数据快照。</p>
            </div>
          </header>

          <dl class="info-list">
            <div class="info-row">
              <dt>数据版本</dt>
              <dd><span class="pill-value tnum">{{ meta ? meta.patch : '—' }}</span></dd>
            </div>
            <div class="info-row">
              <dt>统计日期</dt>
              <dd class="tnum">{{ meta ? meta.date : '—' }}</dd>
            </div>
            <div class="info-row">
              <dt>服务器</dt>
              <dd>{{ meta ? meta.region : '—' }} · 101 数据站</dd>
            </div>
            <div class="info-row">
              <dt>内容规模</dt>
              <dd class="scope-nums">
                <span><RollingNumber class="roll" :value="meta ? meta.heroCount : null" /> 位英雄</span>
                <i aria-hidden="true"></i>
                <span><RollingNumber class="roll" :value="meta ? meta.augmentCount : null" /> 个海克斯</span>
              </dd>
            </div>
            <div class="info-row column">
              <dt>数据来源</dt>
              <dd class="source-text">
                <span v-for="(line, i) in sourceLines" :key="i">{{ line }}</span>
              </dd>
            </div>
            <div class="info-row">
              <dt>应用版本</dt>
              <dd class="tnum">v{{ appVersion }} · Tauri 2 + Vue 3</dd>
            </div>
          </dl>

          <p class="data-note">
            <span class="note-dot" aria-hidden="true"></span>
            数据随应用离线提供，不会在后台上传任何对局或个人信息。自动更新数据将在后续版本开放。
          </p>
        </section>

        <!-- 更多设置占位 -->
        <section class="settings-card panel-card enter-up" style="--i: 2" aria-labelledby="settings-more">
          <header class="card-head">
            <span class="card-icon"><AppIcon name="sliders" :size="18" :stroke="1.9" /></span>
            <div class="card-titles">
              <h2 id="settings-more">更多设置</h2>
              <p>以下能力将在后续版本陆续开放，当前为占位项。</p>
            </div>
            <span class="soon-tag">即将推出</span>
          </header>

          <div class="soon-list">
            <div v-for="item in SOON_ITEMS" :key="item.title" class="soon-row" aria-disabled="true">
              <span class="soon-icon"><AppIcon :name="item.icon" :size="17" :stroke="1.8" /></span>
              <span class="soon-copy">
                <strong>{{ item.title }}</strong>
                <small>{{ item.desc }}</small>
              </span>
              <span class="soon-state">即将推出</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  </main>
</template>

<style scoped>
.settings-wrap {
  max-width: 1100px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}

.settings-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(0, 0.96fr);
  gap: 12px;
  align-items: stretch;
}

.data-card {
  display: flex;
  flex-direction: column;
}

.data-card .info-list {
  margin-bottom: 9px;
}

.data-card .data-note {
  margin-top: auto;
}

.settings-card {
  padding: 16px 18px;
}

.settings-card:last-child {
  grid-column: 1 / -1;
}

.card-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--divider);
}

.card-icon {
  width: 34px;
  height: 34px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--accent-soft);
  border: 1px solid var(--border-pink);
  color: var(--primary-text);
}

.card-titles {
  min-width: 0;
  flex: 1;
}

.card-titles h2 {
  margin: 0;
  font-size: 15px;
  line-height: 20px;
  font-weight: 700;
  color: var(--text-1);
}

.card-titles p {
  margin: 2px 0 0;
  font-size: 11.5px;
  line-height: 16px;
  color: var(--text-3);
}

.soon-tag {
  flex: none;
  padding: 2px 9px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-pink-strong);
  background: var(--accent-soft);
  color: var(--primary-text);
  font-size: 11px;
  font-weight: 600;
}

.setting-block {
  padding-top: 13px;
}

.setting-block + .setting-block {
  margin-top: 13px;
  border-top: 1px dashed var(--divider);
}

.block-label {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 9px;
}

.block-label h3 {
  margin: 0;
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  color: var(--text-1);
}

.block-label span {
  margin-left: auto;
  font-size: 11px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---- 主题选项 ---- */
.theme-choices {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.theme-option {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px 9px 10px;
  border-radius: 11px;
  background: var(--bg-surface);
  border: 1.5px solid var(--border-pink);
  text-align: left;
  box-shadow: 0 2px 0 var(--press-edge-soft), 0 4px 10px -4px rgba(30, 41, 59, 0.1);
  transition:
    transform 140ms var(--ease-out),
    box-shadow 140ms var(--ease-out),
    border-color 140ms ease-out,
    background 140ms ease-out;
}

.theme-option:hover {
  transform: translateY(1px);
  box-shadow: 0 1px 0 var(--press-edge-soft), 0 2px 6px -3px rgba(30, 41, 59, 0.1);
}

.theme-option:active {
  transform: translateY(2px);
  box-shadow: 0 0 0 var(--press-edge-soft);
}

.theme-option.is-active {
  border-color: var(--primary);
  background: linear-gradient(160deg, var(--accent-soft) 0%, var(--bg-surface) 70%);
  box-shadow:
    0 2px 0 var(--press-edge),
    0 0 0 3px var(--pink-tint-soft),
    0 4px 12px -4px var(--primary-shadow);
}

.theme-preview {
  position: relative;
  display: block;
  height: 58px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid rgba(120, 100, 110, 0.14);
}

.theme-preview.light {
  background: linear-gradient(135deg, #fff7fa 0%, #ffffff 60%, #fdeef5 100%);
}

.theme-preview.dark {
  background: linear-gradient(135deg, #12141c 0%, #181b24 60%, #241927 100%);
}

.theme-preview i {
  position: absolute;
  display: block;
}

.tp-side {
  left: 0;
  top: 0;
  bottom: 0;
  width: 18%;
  background: var(--primary);
  opacity: 0.85;
}

.theme-preview.dark .tp-side {
  background: #3b2335;
  opacity: 1;
}

.tp-card {
  left: 26%;
  top: 14%;
  right: 10%;
  height: 28%;
  border-radius: 5px;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(30, 41, 59, 0.12);
}

.theme-preview.dark .tp-card {
  background: #202430;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
}

.tp-line {
  left: 26%;
  top: 54%;
  width: 48%;
  height: 9%;
  border-radius: 3px;
  background: #f9a8d4;
  opacity: 0.8;
}

.tp-line::after {
  content: '';
  position: absolute;
  left: 0;
  top: 190%;
  width: 70%;
  height: 100%;
  border-radius: 3px;
  background: currentColor;
  opacity: 0.25;
}

.theme-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-1);
}

.theme-option.is-active .theme-name {
  color: var(--primary-text);
}

.theme-check {
  position: absolute;
  top: 15px;
  right: 15px;
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--primary);
  color: var(--on-primary);
  box-shadow: 0 2px 6px var(--primary-shadow);
}

/* ---- 强调色 ---- */
.accent-choices {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.accent-option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 9px;
  border-radius: 10px;
  background: var(--bg-surface);
  border: 1.5px solid var(--border-pink);
  text-align: left;
  transition:
    transform 140ms var(--ease-out),
    border-color 140ms ease-out,
    background 140ms ease-out,
    box-shadow 140ms ease-out;
}

.accent-option:hover {
  transform: translateY(-1px);
  border-color: var(--border-pink-strong);
}

.accent-option:active {
  transform: translateY(1px);
}

.accent-option.is-active {
  border-color: var(--primary);
  background: var(--accent-soft);
  box-shadow: 0 0 0 3px var(--pink-tint-soft);
}

.accent-swatch {
  width: 30px;
  height: 30px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: linear-gradient(140deg, color-mix(in srgb, var(--swatch) 72%, white) 0%, var(--swatch) 100%);
  color: #ffffff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 2px 6px -1px color-mix(in srgb, var(--swatch) 55%, transparent);
}

.accent-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.accent-copy strong {
  font-size: 12.5px;
  line-height: 17px;
  font-weight: 600;
  color: var(--text-1);
}

.accent-option.is-active .accent-copy strong {
  color: var(--primary-text);
}

.accent-copy small {
  font-size: 10.5px;
  line-height: 13px;
  color: var(--text-3);
  font-family: var(--font-mono);
}

/* ---- 动效 ---- */
.motion-choices {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.motion-btn {
  height: 32px !important;
}

.motion-btn :deep(.press-face) {
  height: 100%;
  font-size: 12.5px;
  font-weight: 600;
}

.motion-hint {
  margin: 8px 2px 0;
  font-size: 11px;
  line-height: 16.5px;
  color: var(--text-3);
}

/* ---- 数据信息 ---- */
.info-list {
  margin: 0;
  padding-top: 4px;
}

.info-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
  padding: 6px 2px;
  border-bottom: 1px solid var(--divider);
}

.info-row:last-child {
  border-bottom-color: transparent;
}

.info-row.column {
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 9px 2px;
}

.info-row dt {
  flex: none;
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}

.info-row dd {
  margin: 0;
  margin-left: auto;
  text-align: right;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-1);
  min-width: 0;
}

.info-row.column dd {
  margin-left: 0;
  text-align: left;
  font-weight: 500;
}

.pill-value {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  border: 1px solid var(--border-pink-strong);
  color: var(--primary-text);
  font-weight: 700;
}

.scope-nums {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}

.scope-nums span {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
}

.scope-nums i {
  width: 1px;
  height: 11px;
  background: var(--border-neutral);
}

.roll {
  font-size: 13px;
  color: var(--primary-text);
}

.source-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 11.5px !important;
  line-height: 17px;
  font-weight: 500 !important;
  color: var(--text-2) !important;
  overflow-wrap: anywhere;
}

.data-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 9px 0 0;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  font-size: 11px;
  line-height: 16px;
  color: var(--text-3);
}

.note-dot {
  width: 6px;
  height: 6px;
  margin-top: 5px;
  flex: none;
  border-radius: 50%;
  background: var(--win);
  box-shadow: 0 0 0 3px var(--win-soft);
}

/* ---- 更多设置占位 ---- */
.soon-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
  padding-top: 2px;
}

.soon-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 8px 2px;
  border-bottom: 1px solid var(--divider);
  opacity: 0.72;
}

.soon-icon {
  width: 32px;
  height: 32px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 9px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-pink);
  color: var(--text-2);
}

.soon-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.soon-copy strong {
  font-size: 12.5px;
  line-height: 17px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
}

.soon-copy small {
  font-size: 11px;
  line-height: 15px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.soon-state {
  flex: none;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-neutral);
  background: var(--bg-subtle);
  color: var(--text-3);
  font-size: 10px;
  font-weight: 500;
  white-space: nowrap;
}

@media (max-width: 900px) {
  .settings-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .settings-card:last-child {
    grid-column: auto;
  }
  .soon-list {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .accent-choices {
    grid-template-columns: minmax(0, 1fr);
  }
  .theme-choices {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
