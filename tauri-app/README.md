# 海克斯档案 · Tauri 2 + Vue 3 版

英雄联盟海克斯大乱斗助手（Windows 优先，代码结构为后续 Android 预留）。
旧版 Electron 程序在 `../app/`，设计稿与数据在 `../design-hex-archive/`，二者均只读、不改动。

## 当前进度（第二阶段 · v0.2.0）

第一阶段：应用外壳、数据迁移、强度排行页（已验收）。第二阶段：

- [x] 排行页修正：海克斯图标加暗紫底衬（浅色下不再发白）、行高压缩到一屏 12 行、删除左下角数据源卡并改为侧边栏底部版本小卡、胜率按 ≥52% 绿 / 48~52% 中性 / <48% 红着色（胜率变化正绿负红）、侧边栏导航间距与字号重排
- [x] 动效体系：胶囊滑动指示器（侧边栏 + 英雄/海克斯标签）、行与统计卡悬停倾斜 + 高光、立体按压按钮、数字滚动、行逐条入场、页面转场、深浅色 / 强调色切换过渡
- [x] 动效偏好：跟随系统 `prefers-reduced-motion` / 完整动效 / 减少动效（设置 → 外观 → 动效），支持强制开启或关闭
- [x] 详情数据拆分：`public/data/hero-extras/{id}.json`（173 个）+ `public/data/augment-extras/{id}.json`（240 个）按需加载，首屏只加载 `src/data/rankings.json`（约 115KB）
- [x] 英雄详情：核心三件套 / 鞋子 / 单件装备 / 出门装备 / 技能加点 / 召唤师技能 / 推荐海克斯（品质筛选 + 搭配胜率）/ 特殊玩法入口
- [x] 海克斯详情：品质、海克斯排名、胜率、胜率变化、登场率、对局数、适配英雄（按搭配胜率排序 + 搜索）
- [x] 攻略：13 篇特殊玩法攻略（4 个分组）列表与详情；适配英雄选择、整体加点与出装展示（明确标注未按海克斯区分）
- [x] 设置：深浅色、强调色（樱粉 / 莓紫 / 雾蓝）、动效偏好、数据信息（版本 / 日期 / 来源 / 内容规模 / 应用版本）、后续功能占位
- [x] 导航：轻量状态路由 + 返回栈，详情页明确「返回」按钮，`Esc` 返回（输入框聚焦时优先清空搜索词），顶栏全局搜索在任意页面输入即回排行筛选
- [ ] 数据自动更新 / 读取客户端 / 全局快捷键与托盘 / 关于与更新（占位，见设置页「更多设置」）

## 常用命令

```bash
npm install                 # 安装前端依赖（需要 Node 20+）
npm run tauri dev           # 开发模式打开桌面窗口
npm run tauri build         # 打包 Windows 安装包（NSIS），产物在 src-tauri/target/release/bundle/nsis/
npm run build:data          # 从 ../design-hex-archive/data.js 重新生成 JSON 与复制图标（含完整性断言）
npm run verify              # 开发/验收自检（需应用带远程调试端口启动，见下）
npm run sweep               # 全量冒烟：逐个打开 173 英雄 / 240 海克斯 / 13 攻略详情
```

环境要求：Rust（stable，已配 rsproxy 源）、Visual Studio 2022 生成工具（C++ 桌面开发）、WebView2 Runtime（Win10/11 一般自带）。

### 开发期验证工具（仅用于验收，不影响正式包）

正式包启动时不带任何调试参数。需要自动化检查时，用环境变量让 WebView2 打开远程调试端口再启动：

```bash
WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9222 --remote-allow-origins=*" npm run tauri dev
node scripts/shot.mjs out.png --theme dark --eval "document.querySelector('.tab').click()"   # 通过 CDP 操作并截图
node scripts/verify-ui.mjs                                                                  # 86 项交互自检
node scripts/sweep-details.mjs                                                              # 全部详情页冒烟
```

- `scripts/shot.mjs`：`--theme light|dark`、`--accent pink|violet|blue`、`--motion system|full|reduce` 会点击真实界面按钮，保证与 Vue 状态和持久化一致。
- `scripts/verify-ui.mjs`：先重置为默认（浅色 + 樱粉 + 跟随系统），覆盖排行五项修正、搜索筛选排序、胶囊、按压位移、倾斜高光、数字滚动、详情跳转与 `Esc` 返回、攻略、设置持久化、动效偏好与降级，结束恢复默认；截图输出到 `.cache/verify/`。
- `scripts/sweep-details.mjs`：以表格实际行名比对详情标题，检查错误态与控制台异常，报告写入 `.cache/sweep-report.json`。

## 目录结构

```
src/
  main.js                入口：挂载 App、注册 v-tilt（并加载动效偏好）
  App.vue                外壳布局、视图切换 <Transition>、Esc 返回
  styles/tokens.css      设计令牌（浅色 / 深色 + 三套强调色，全部颜色、圆角、间距、字号、动效曲线）
  styles/base.css        基础样式、画布背景、滚动条、通用动效类（.enter-up / .tilt-card / 页面转场）、降级规则
  data/rankings.json     排行数据（meta + 173 英雄 + 240 海克斯，首屏异步加载）
  data/guides.json       攻略分组索引（4 组 / 13 篇 / 各海克斯适配英雄数）
  constants/ranking.js   品质 / 定位 / 排序选项与胜率阈值（WIN_HIGH=52 / WIN_LOW=48）
  constants/guides.js    攻略分组、攻略 id 集合、英雄 → 攻略反查
  services/rankingData.js 排行数据加载（缓存 + inflight 去重）
  services/extrasData.js  英雄 / 海克斯详情数据按需 fetch（内存缓存 + inflight 去重）
  composables/           useTheme（深浅色 + 强调色 + 切换过渡）、useMotion（动效偏好）
                         useRoute（页面状态机 + 返回栈）、useRankingStore（排行页状态 + 滚动位置）
                         useSlidingPill（胶囊滑动指示器）
  directives/tilt.js     v-tilt：悬停 3D 倾斜 + 指针高光定位
  platform/              平台封装：runtime.js（是否 Tauri / 桌面窗口）、window.js（窗口控制 IPC）
  utils/                 format.js（数字 / 百分比 / 胜率与变化着色）、build.js（出装行整理、图标路径）
  components/layout/     侧边栏（胶囊导航 + 版本小卡）、顶栏（搜索 / 版本标签 / 主题开关 / 窗口按钮）、背景
  components/ui/         图标、下拉（SelectMenu）、品质胶囊、强度徽章、主题开关、PressButton、RollingNumber
  components/ranking/    排行工具栏（标签胶囊 + 排序分段按钮）、排行表格
  components/detail/     BackButton、BuildSection（出装 / 技能）、SkillPlanCard（加点 15 步）
  views/                 RankingView、HeroDetailView、AugmentDetailView、GuidesView、GuideDetailView、SettingsView
public/
  assets/champ|aug|item|spell/   头像 / 海克斯 / 装备 / 召唤师技能图标（173 / 240 / 164 / 9）
  data/hero-extras/{id}.json     英雄详情数据（出装、加点、召唤师技能、推荐海克斯）
  data/augment-extras/{id}.json  海克斯适配英雄详情
scripts/                 convert-data（数据迁移）、clean-dist、shot、verify-ui、sweep-details
src-tauri/               Rust 宿主（lib + main，标准 Tauri 2 移动端兼容结构）
screenshots/             第二阶段验收截图
.agents/skills/leibox/   LeiBox 官方 Skill（检索组件用，开发期工具，不进入安装包）
```

## 组件与动效来源

按 LeiBox 官方 Skill 流程（`npx -y skills add https://leibox.pantoria.cn --skill leibox -y` 安装到 `.agents/skills/leibox`）检索了 142 个组件，结论与落地方式：

| 组件 / 动效 | 来源 | 落地 |
| --- | --- | --- |
| 立体按压按钮 | LeiBox `tactile-push-button`（社区投稿，作者：少荃 / 抖音宝龙体育优品小铺） | 改写为 `src/components/ui/PressButton.vue`（去掉演示布局，改为粉白主题表面令牌），用于排序分段按钮、品质筛选、下拉触发器、返回按钮、弹窗式操作按钮；`fluid-tooltip` 需额外依赖 gsap 未采用 |
| 悬停倾斜 + 高光 | LeiBox `perforated-stamp-cards` 的交互思路（设计参考 @devxnuj，`canRedistributeSource: false`，未复制其源码） | 独立实现 `src/directives/tilt.js` + `.tilt-card` / `.row-glare`，用于排行行、统计卡片、攻略卡片 |
| 流体胶囊指示器 | `liquid-glass-tabs` / `liquid-glass-theme-toggle` 仅支持 React | 独立实现 `src/composables/useSlidingPill.js`，用于侧边栏选中态、英雄 / 海克斯标签 |
| 数字滚动 | LeiBox 目录中无匹配的 Vue 数字翻牌组件 | 独立实现 `RollingNumber.vue`（340ms，逐位错开 36ms），用于统计卡片与设置页内容规模 |
| 列表逐条入场 | 无匹配 Vue 组件 | `.enter-up` 错开 20ms（上限 10 档，260ms），用于排行行、攻略卡片、详情区块 |
| 主题切换过渡 | — | `useTheme.js`：优先 View Transitions 交叉淡入，否则挂 `html.theme-fade` 280ms 颜色过渡；强调色切换同路径 |

许可注意：LeiBox 官网声明组件「仅供学习使用」，各组件许可逐项标注；`tactile-push-button` 为社区投稿、未随附独立许可，`perforated-stamp-cards` 仅作设计参考未使用代码（见 `skills-lock.json` 与 `PressButton.vue` / `tilt.js` 顶部注释）。**商用前请逐一核对 LeiBox 组件页许可并联系原作者确认。**

动效时长统一 0.12–0.34s，弹性曲线 `--ease-spring`；无粒子 / 光效 / 大面积模糊。

## 动效偏好与 prefers-reduced-motion

- 默认「跟随系统」：当系统开启「减少动态效果」（`prefers-reduced-motion: reduce`）时，CSS 过渡 / 动画压到 0.01ms，`v-tilt` 跳过，主题切换直接生效。
- 设置 → 外观 → 动效 可选「完整动效」「减少动效」；「完整动效」会写入 `html[data-motion="full"]`，即使系统关闭动画也强制播放，方便查看全部动效。
- 说明：当前开发机（Windows 服务器/虚拟机默认设置）系统报告 `prefers-reduced-motion: reduce`，所以默认打开时动效会自动降级；在设置里选「完整动效」即可看到全部动效。

## 功能与数据口径

- 数据来自 `design-hex-archive/data.js`（国服 101 数据站，统计日期 2026-12-23，版本 16.24，173 英雄 / 240 海克斯），`scripts/convert-data.mjs` 原样转换并断言完整性，不虚构任何数字。
- 英雄详情的「英雄排名」与排行页胜率榜同口径（胜率降序、同胜率按原始排名）；海克斯 / 攻略的「海克斯排名」按胜率变化降序。
- 推荐海克斯列表展示该英雄的整体适配数据（品质筛选在前端过滤）；技能加点与出装标注「该英雄整体加点 / 出装 · 未按海克斯区分」，与旧版及 101 原始口径一致。
- 胜率着色：≥52% 绿、<48% 红、其余中性；胜率变化正绿负红。
- 主题与偏好存储键：`hexarchive.theme`、`hexarchive.accent`、`hexarchive.motion`（localStorage）。

## 为 Android 预留的做法

- Rust 侧采用 Tauri 2 推荐的 `lib.rs`（`#[cfg_attr(mobile, tauri::mobile_entry_point)]`）+ `main.rs` 结构，后续 `tauri android init` 可直接复用；`src-tauri/icons/android` 已生成。
- 页面组件不直接调用 Tauri API：是否桌面壳由 `platform/runtime.js` 判断，窗口按钮只在桌面壳显示；以后读客户端等 Windows 专属能力也集中写在 `src-tauri` 与 `platform/` 里，页面只调用语义化方法。
- 图标与详情 JSON 均为相对路径 fetch，WebView2 与 Android WebView 通用；窗口按钮、`data-tauri-drag-region` 在移动端自动隐藏 / 无效，不影响布局。

## 截图与推送约定

- `screenshots/` 只保留**最新一版**验收截图：每次推送 / 更新前先清空该目录，用最新正式包重新截取（浅色 / 深色 / 详情页），再 `git add -A screenshots` 提交，旧截图会随提交从仓库移除，仓库里永远只有当前这一套。
- 验收截图由 0.2.0 正式包在 1280×800 窗口截取，共 16 张；概念参考图 `../stitch_league_akari_profile_dashboard/`、`.cache/`、`.workbuddy/` 不进入仓库。
- 推送前先跑 `npm run verify` 与 `npm run sweep`，通过后再提交。

## 设计还原要点

- 粉白轻卡片风：`#fff7fa` 画布、白色 12px 圆角卡片、粉色细描边、左侧粉色导航条。
- 修正概念图的五处问题：全中文 / 国服 / 版本 16.24；只做海克斯大乱斗；排行列为海克斯数据；主粉实色 + 数字加粗；全部使用圆角线性图标。
- 字号：大标题 22/28，卡片标题 15/20，正文 13/18，辅助 12；数字与英文用 Geist（本地 woff2），中文用系统字体。
- 紧凑高度令牌：顶栏 58px、表头 38px、行高 46px（1280×800 窗口一屏 12 行）。
