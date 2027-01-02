# 海克斯档案 · Tauri 2 + Vue 3 版

英雄联盟海克斯大乱斗助手（Windows 优先，代码结构为后续 Android 预留）。
旧版 Electron 程序在 `../app/`，设计稿与数据在 `../design-hex-archive/`，二者均只读、不改动。

## 当前进度（第四阶段 · v0.4.1）

第一至三阶段（应用外壳 / 数据迁移 / 排行页 / 动效体系 / 详情与攻略 / 深浅色主题 / 设置页与更新服务）已验收。第四阶段：

- [x] 排行页修正：海克斯图标加暗紫底衬（浅色下不再发白）、行高压缩到一屏 12 行、删除左下角数据源卡并改为侧边栏底部版本小卡、胜率按 ≥52% 绿 / 48~52% 中性 / <48% 红着色（胜率变化正绿负红）、侧边栏导航间距与字号重排
- [x] 动效体系：胶囊滑动指示器（侧边栏 + 英雄/海克斯标签）、行与统计卡悬停倾斜 + 高光、立体按压按钮、数字滚动、行逐条入场、页面转场、深浅色 / 强调色切换过渡
- [x] 动效偏好：跟随系统 `prefers-reduced-motion` / 完整动效 / 减少动效（设置 → 外观 → 动效），支持强制开启或关闭
- [x] 详情数据拆分：`public/data/hero-extras/{id}.json`（173 个）+ `public/data/augment-extras/{id}.json`（240 个）按需加载，首屏只加载 `src/data/rankings.json`（约 115KB）
- [x] 英雄详情：核心三件套 / 鞋子 / 单件装备 / 出门装备 / 技能加点 / 召唤师技能 / 推荐海克斯（品质筛选 + 搭配胜率）/ 特殊玩法入口
- [x] 海克斯详情：品质、海克斯排名、胜率、胜率变化、登场率、对局数、适配英雄（按搭配胜率排序 + 搜索）
- [x] 攻略：13 篇特殊玩法攻略（4 个分组）列表与详情；适配英雄选择、整体加点与出装展示（明确标注未按海克斯区分）
- [x] 设置：深浅色、强调色（樱粉 / 莓紫 / 雾蓝）、动效偏好；一页到底 + 吸顶分区导航（外观 / 数据 / 桌面 / 关于），不再重复展示顶栏已有的来源、规模与技术栈
- [x] 数据自动更新：一键检查 101 最新数据（版本 + 统计日期对比）→ 后台断点续采 → 组装校验（数量 / 字段 / 交叉引用 / 图标清单）→ 原子替换，校验不过自动回滚；更新完成后排行 / 详情 / 攻略 / 侧边栏品牌副标题热刷新
- [x] 更新口径与限流沿用旧版脚本：约每秒 1 次请求，101 限流（501 等）按 45s→120s→300s→600s→1200s 递增冷却重试；启动时自动检查（6 小时节流）并缓存结果，过时快照与抓取残留自动清理
- [ ] **101 数据抓取暂停中（开发阶段）**：`src/services/updateService.js` 的 `DATA_FETCH_ENABLED = false` 与 `src-tauri/src/updater.rs` 的 `FETCH_PAUSED = true` 双开关已关闭，启动自动检查、手动检查/同步与托盘「检查数据更新」均不发起 101 请求，界面显示「已暂停抓取」并使用内置数据；恢复时两处同时改回 `true` / `false`
- [x] 桌面体验：全局快捷键呼出 / 隐藏窗口（默认 Ctrl+Alt+H，可修改 / 停用）、关闭窗口最小化到系统托盘（托盘菜单：显示主窗口 / 检查数据更新 / 退出）、单实例运行
- [x] 动效默认改为「完整动效」（不再跟随系统「减少动态效果」降级），设置里仍可切换
- [x] UI 方案 C 分层级材质统一（见 `../docs/UI审查报告.md`）：L1 滑动胶囊 `PillSegmented`（排序分段 / 动效三选项 / 品质筛选）、L2 唯一 3D 按压家族 `PressButton` 只保留主 CTA（检查更新 / 立即更新 / 查看玩法攻略 / 状态重试），返回与下拉触发器等降为平面描边 `.flat-btn`、L3 主题卡与强调色卡同款平面描边、键帽统一 `.kbd`、圆角与阴影收敛到令牌；侧栏 / 顶栏 / 各页标题区留白统一
- [x] 关于卡片：应用版本、检查应用更新（GitHub Releases，无发布时优雅提示）、完整版本更新日志弹窗（`src/data/changelog.js`）
- [x] 顺手修：深色下「数据口径」提示条对比度提升；排行页「上次查看」高亮在切换标签 / 离开页面后清除
- [x] 滑块按钮组平面化：`PillSegmented` 去掉底部硬边 / 内高光 / 厚重阴影，选中块改为实心主色 + 白字、凹槽浅色平面底（`--seg-track`），保留 280ms 弹性滑动；新增令牌 `--seg-h 32 / --seg-pad 3 / --seg-px 12 / --seg-font 13`，页签、排序分段、品质筛选、动效三选项、设置分区导航共用同一套规范；排行工具栏权重页签 > 排序 > 定位下拉与计数胶囊（后两者降为 32px 无阴影平面）
- [x] 设置页改版：左侧 172px 吸顶分区导航（外观 / 数据 / 桌面 / 关于，平面滑块 + 滚动联动 scrollspy + 点击平滑滚动）+ 右侧连续滚动分区，标题 + 分隔线区分；主题预览改为真实小界面示意（侧栏 + 顶栏 + 3 张卡片缩略，深色下未选中的浅色预览压暗）；主题卡 / 强调色卡同宽同高、选中态统一为主色细描边 + 3px 光圈（`--primary-ring`）+ 圆形勾标；动效三选项紧凑分段 + 一行说明；数据更新区整理为「当前版本 → 最新版本 + 状态 + 操作」一行，暂停抓取说明与更新记录精简
- [x] 资料页（占位框架）：召唤师资料卡（段位 / 最近对局 / 场次占位）、常用英雄 Top 3、海克斯偏好 Top 4，数据来自 `src/services/clientData.js` 适配层（已预留 `fetchSummonerProfile / buildFavoriteHeroes / buildHexPreferences / buildLiveMatch`，接入客户端后替换实现）
- [x] 对局中页（静态框架）：海克斯大乱斗演示对局，蓝 / 红双方各 5 人 + 每人 3 格海克斯推荐位（`clientData.js` 的 `buildLiveMatch`，占位数据）
- [x] 工具集页：HexData 海斗查分（外链）、强度排行、特殊玩法攻略、对局中阵容、召唤师资料等 6 个可用入口 + 对局复盘 / 海克斯搭配模拟 / 出装对比 3 个规划中入口
- [x] 关于页：版本、应用更新检查与发布页外链、更新日志（`src/data/changelog.js`）、数据来源与同步状态、致谢
- [x] 侧边栏导航扩充为 7 项：资料 / 对局中 / 强度排行 / 攻略 / 查分（外链 HexData，带外链标识）/ 工具集 / 设置；外链通过 Rust 命令 `open_external`（仅允许 http/https）在系统浏览器打开
- [x] 通用修复：背景星芒与光晕进一步降低存在感、攻略详情适配列表底部渐隐、排行页头与其它页留白统一、全站可见文本无小于 12px 字号
- [x] 壳层微调（补丁）：侧栏改为悬浮圆角卡片（左 / 上下留白 12px、18px 圆角、实色面板 + 粉色描边投影）；原底部版本小卡删除，数据源 / 版本 / 统计日期并入品牌副标题两行显示；顶栏移除数据源标签，搜索框改为按整个窗口水平居中（`fixed; left: 50%`，不随侧栏宽度偏移），深浅色切换简化为单按钮圆形开关；排行页头移除两张统计卡（不再重复数量信息）
- [x] 顶栏搜索按整个窗口水平居中：`left: 50%` + `translateX(-50%)`，1280 宽度下中心严格落在 50vw（自检误差 0px），不再受侧边栏 / 主栏宽度影响；右侧主题单按钮与窗口控制位置不变
- [x] 排行列表重排（参考 resg.top 结构）：英雄排行 8 列「排名 / 英雄（头像 + 名 + 称号，定位合并为名下小字纯文字）/ 强度 / 胜率 / 登场率 / 场次（千分位）/ 推荐海克斯 / 箭头」，删除独立定位列；海克斯排行 8 列「排名 / 海克斯 / 品质 / 胜率 / 胜率变化 / 登场率 / 场次 / 箭头」
- [x] 表格对齐与排序：英雄、海克斯、推荐海克斯左对齐，排名 / 强度（品质）/ 胜率 / 变化 / 登场率 / 场次居中，表头与数值同对齐（中心误差 ≤0.5px）；排序图标绝对定位不占文字位，当前排序列常显小箭头、其他可排序列 hover 才显示（表头 3 / 4 个可排序列，场次可排序并同步工具栏分段）；行高 52、表头 40，只用 1px 横分隔线（无斑马纹、无竖线）；前三名排名金黄加粗（`--rank-gold`，其余灰色）；推荐海克斯图标 28×28 + 名称单行省略
- [x] 排行页顶栏整合：标题区只保留「强度排行」标题 + 扁平工具栏（页签 / 筛选下拉 / 排序分段 / 计数胶囊，重复的国服 / 101 数据 / 统计日期信息串删除）；页面顶部留白 `--space-page-top: 88px` 让内容首屏位于悬浮搜索下方，1280×800 下完整可见 10 行
- [x] 浅色规范重写（参考狸Sir工具箱 Rhythm_Toolbox 浅色配色与材质规范，Vue 重写、未搬 React 代码）：`tokens.css` 以主背景 `#FDF0F4` 浅粉 / 主色 `#EE7093` / 辅色蓝 `#2D52B7` / 强调淡紫 `#C5B4E5` / 纯白卡片重写；粉色只做高亮 / 选中 / 主按钮，层次为「浅粉画布 → 纯白卡片柔和阴影 → 粉紫渐变高亮」；新增 `--grad-brand`（Logo）、`--grad-highlight`（`#e05a83 → #9674d0` 深一档，粗体白字可读）、毛玻璃令牌（`--glass-bg rgba(255,255,255,0.55)` / `--glass-blur 18px` 等）、`--radius-search 20 / --radius-card 16 / --radius-inner 12 / --radius-control 10`、`--sidebar-w 240 / --topbar-h 48 / --search-top 80 / --search-w 600 / --search-h 44`；强调色更新为樱粉 `#ee7093` / 莓紫 `#9370d8` / 雾蓝 `#2d52b7`，深色为自有配套（画布 `#15121c`、卡片 `#1e1a28`）
- [x] 壳层与侧边栏：左侧固定 240px 全高半透明毛玻璃侧栏（白 55% + blur 18px + 细边框 + 柔和投影，与悬浮搜索同材质）；品牌区改为粉紫渐变圆角图标块（38×38）+「海克斯档案」+ 单行小字「国服·16.24·2026-12-23」；导航选中态为粉紫渐变底白字 + 柔和阴影、hover 白色玻璃提亮；底部不再有版本卡；窄窗（≤1120px）收成 76px 图标栏；顶栏降为 48px 右侧控件条（主题切换单按钮 + 窗口控制）
- [x] 全局悬浮搜索 `GlobalSearch.vue`：固定顶部 80px 按整个窗口水平居中、宽 `min(600px, 90vw)`、可拖拽（边距 8px 夹紧、双击边缘归位、拖到窗口下方时下拉自动向上展开）；大圆角毛玻璃面板（聚焦边框变粉 + 4px 光晕、Ctrl K 全局呼出、Ctrl K / Esc 徽标、清空按钮）；输入即展开按英雄 / 海克斯分组的下拉（每组最多 6 条，头像 / 暗紫底衬海克斯图标），↑↓ 循环选择、Enter 跳转详情、Esc 两段（先关下拉再清空 / 失焦）、点击外部关闭、空状态提示；搜索不再筛选排行表，改为直接跳转英雄 / 海克斯详情
- [x] 控制栏统一：主题切换与最小化 / 最大化 / 关闭统一为透明无边框无阴影 32×32 控件（hover 浅粉 wash），取「都无背景」方案
- [x] 选中态与卡片材质统一：导航、页签、排序分段、设置分区导航选中块统一为粉紫渐变 + 白字 + 柔和阴影；排行表格装在纯白大圆角（16px）+ 淡紫细边框 + 柔和阴影卡片里，仅横分隔线；分层为 主内容 z=1 < 顶栏 z=10 < 侧栏 z=30 < 悬浮搜索 z=40（fixed）< Toast z=90；设置页主题预览同步新色
- [x] 自检升级到 178 项（令牌精确色值 / 240 全高毛玻璃侧栏 / 品牌 Logo 渐变 / 顶栏与搜索几何 / 悬浮搜索分组下拉、键盘、两段 Esc、外部关闭、空态、拖拽夹边与双击归位 / 控制栏统一无背景 / 白卡片大圆角 / 标题只留标题 / 渐变选中态与对比度 / 设置页与持久化 / 新页面与入口）；全量详情巡检 173 英雄 + 240 海克斯 + 13 攻略 0 失败
- [ ] 读取客户端战绩 / 对局（下一阶段，见设置页「关于 → 计划中」）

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
node scripts/verify-ui.mjs                                                                  # 178 项交互自检
node scripts/sweep-details.mjs                                                              # 全部详情页冒烟
```

- `scripts/shot.mjs`：`--theme light|dark`、`--accent pink|violet|blue`、`--motion system|full|reduce` 会点击真实界面按钮，保证与 Vue 状态和持久化一致。
- `scripts/verify-ui.mjs`：先重置为默认（浅色 + 樱粉 + 完整动效），覆盖浅色规范令牌与对比度、排行页标题与白卡片、分层 z-index、240px 全高毛玻璃侧栏与品牌渐变 Logo、导航选中渐变与 hover、悬浮搜索几何 / 毛玻璃 / Ctrl K 聚焦 / 分组下拉 / ↑↓ Enter / 两段 Esc / 外部点击 / 空态 / 拖拽夹边与双击归位、排行英雄 / 海克斯 8 列结构与场次千分位、共享网格 / 对齐 / 行高 52 表头 40 / 横分隔线 / 前三金色 / 排序图标与 hover、筛选排序回归、渐变滑块规范、PressButton 位移（详情页玩法攻略 CTA）、倾斜高光、标签胶囊滑动、详情跳转与 `Esc` 返回、攻略、设置持久化、设置页两栏与 scrollspy、主题预览小界面、选项卡一致性、数据更新行、三级文字对比度、莓紫强调色跟随、动效偏好与降级、控制栏统一无背景、资料 / 对局中 / 工具集 / 关于页与查分外链入口、全站最小字号，结束恢复默认；截图输出到 `.cache/verify/`。
- `scripts/sweep-details.mjs`：以表格实际行名比对详情标题，检查错误态与控制台异常，报告写入 `.cache/sweep-report.json`。

## 目录结构

```
src/
  main.js                入口：挂载 App、注册 v-tilt（并加载动效偏好）
  App.vue                外壳布局、视图切换 <Transition>、Esc 返回
  styles/tokens.css      设计令牌（浅色狸Sir规范 / 深色自有配套 + 三套强调色，全部颜色、渐变、毛玻璃、圆角、间距、字号、动效曲线）
  styles/base.css        基础样式、浅粉画布背景、毛玻璃 `.glass-layer`、滚动条、通用动效类（.enter-up / .tilt-card / 页面转场）、降级规则
  data/rankings.json     排行数据（meta + 173 英雄 + 240 海克斯，首屏异步加载）
  data/guides.json       攻略分组索引（4 组 / 13 篇 / 各海克斯适配英雄数）
  constants/ranking.js   品质 / 定位 / 排序选项与胜率阈值（WIN_HIGH=52 / WIN_LOW=48）
  constants/guides.js    攻略分组、攻略 id 集合、英雄 → 攻略反查（运行时数据热刷新）
  data/changelog.js      应用本体版本更新日志（设置页弹窗与关于页读取）
  services/rankingData.js 排行数据加载（优先运行时更新数据，缓存 + inflight 去重 + 热刷新）
  services/extrasData.js  英雄 / 海克斯详情按需加载（优先 Tauri active 数据，内存缓存 + 图标 data URL 覆盖）
  services/updateService.js 数据更新：检查 / 更新 / 进度事件 / 失败提示 / 启动自动检查 / 应用更新检查
  services/clientData.js 客户端数据适配层（资料 / 对局中占位数据，预留读取客户端接口）
  services/externalLinks.js 外链常量与系统浏览器打开（Tauri `open_external`）
  services/desktopService.js 托盘与全局快捷键偏好（localStorage 持久化 + 后端即时生效）
  services/icons.js      统一图标来源：内置资源 → active 覆盖（data URL）
  composables/           useTheme（深浅色 + 强调色 + 切换过渡）、useMotion（动效偏好）
                         useRoute（页面状态机 + 返回栈）、useRankingStore（排行页状态 + 滚动位置）
                         useSlidingPill（胶囊滑动指示器）、useToast（轻提示）
  directives/tilt.js     v-tilt：悬停 3D 倾斜 + 指针高光定位
  platform/              平台封装：runtime.js（是否 Tauri / 桌面窗口）、window.js（窗口控制 IPC）
  utils/                 format.js（数字 / 百分比 / 胜率与变化着色）、build.js（出装行整理、图标路径）
  components/layout/     侧边栏（240px 全高毛玻璃 + 渐变胶囊导航）、顶栏（主题单按钮 / 窗口按钮）、全局悬浮搜索（GlobalSearch，可拖拽分组搜索）、背景
  components/ui/         图标、下拉（SelectMenu）、品质胶囊、强度徽章、主题开关、PressButton、RollingNumber、PillSegmented（平面滑动胶囊）
  components/ranking/    排行工具栏（标签胶囊 + 排序分段按钮）、排行表格（共享网格 + 固定列宽）
  components/detail/     BackButton、BuildSection（出装 / 技能）、SkillPlanCard（加点 15 步）
  views/                 RankingView、HeroDetailView、AugmentDetailView、GuidesView、GuideDetailView、SettingsView
                         ProfileView、LiveView、ToolsView、AboutView
public/
  assets/champ|aug|item|spell/   头像 / 海克斯 / 装备 / 召唤师技能图标（173 / 240 / 164 / 9）
  data/hero-extras/{id}.json     英雄详情数据（出装、加点、召唤师技能、推荐海克斯）
  data/augment-extras/{id}.json  海克斯适配英雄详情
scripts/                 convert-data（数据迁移）、clean-dist、shot、verify-ui、sweep-details
src-tauri/               Rust 宿主（lib + main + dataset/builder/updater 数据更新管线 + 托盘 / 快捷键 / 单实例）
screenshots/             最新一版验收截图（24 张）
.agents/skills/leibox/   LeiBox 官方 Skill（检索组件用，开发期工具，不进入安装包）
```

## 组件与动效来源

按 LeiBox 官方 Skill 流程（`npx -y skills add https://leibox.pantoria.cn --skill leibox -y` 安装到 `.agents/skills/leibox`）检索了 142 个组件，结论与落地方式：

| 组件 / 动效 | 来源 | 落地 |
| --- | --- | --- |
| 立体按压按钮 | LeiBox `tactile-push-button`（社区投稿，作者：少荃 / 抖音宝龙体育优品小铺） | 改写为 `src/components/ui/PressButton.vue`（去掉演示布局，改为粉白主题表面令牌）。方案 C 后只用于主 CTA：检查更新 / 立即更新 / 查看玩法攻略 / 检查应用更新 / 空状态重试；其余次级动作改为平面描边 `.flat-btn`，分段切换改为 `PillSegmented`；`fluid-tooltip` 需额外依赖 gsap 未采用 |
| 悬停倾斜 + 高光 | LeiBox `perforated-stamp-cards` 的交互思路（设计参考 @devxnuj，`canRedistributeSource: false`，未复制其源码） | 独立实现 `src/directives/tilt.js` + `.tilt-card` / `.row-glare`，用于排行行、统计卡片、攻略卡片 |
| 流体胶囊指示器 | `liquid-glass-tabs` / `liquid-glass-theme-toggle` 仅支持 React | 独立实现 `src/composables/useSlidingPill.js` + `src/components/ui/PillSegmented.vue`，用于侧边栏选中态、英雄 / 海克斯标签、设置分区导航、排序分段、动效三选项、品质筛选 |
| 数字滚动 | LeiBox 目录中无匹配的 Vue 数字翻牌组件 | 独立实现 `RollingNumber.vue`（340ms，逐位错开 36ms），用于统计卡片与设置页内容规模 |
| 列表逐条入场 | 无匹配 Vue 组件 | `.enter-up` 错开 20ms（上限 10 档，260ms），用于排行行、攻略卡片、详情区块 |
| 主题切换过渡 | — | `useTheme.js`：优先 View Transitions 交叉淡入，否则挂 `html.theme-fade` 280ms 颜色过渡；强调色切换同路径 |

许可注意：LeiBox 官网声明组件「仅供学习使用」，各组件许可逐项标注；`tactile-push-button` 为社区投稿、未随附独立许可，`perforated-stamp-cards` 仅作设计参考未使用代码（见 `skills-lock.json` 与 `PressButton.vue` / `tilt.js` 顶部注释）。**商用前请逐一核对 LeiBox 组件页许可并联系原作者确认。**

动效时长统一 0.12–0.34s，弹性曲线 `--ease-spring`；无粒子 / 光效 / 大面积模糊。

## 动效偏好与 prefers-reduced-motion

- 默认「完整动效」：无论系统是否开启「减少动态效果」，入场、倾斜高光与过渡都正常播放。
- 设置 → 外观 → 动效 可改「跟随系统」（系统开启 reduce 时压到 0.01ms）或「减少动效」；偏好写入 `html[data-motion]` 并在首帧前应用，避免闪烁。

## 功能与数据口径

- 内置数据来自 `design-hex-archive/data.js`（国服 101 数据站，2026-12-23 / 16.24，173 英雄 / 240 海克斯），`scripts/convert-data.mjs` 原样转换并断言完整性，不虚构任何数字。
- 应用内「检查更新」从 101 接口实时抓取（与旧版 Python 脚本同口径）：排行快照 → 英雄详情 6 接口 → 海克斯适配 → 官方清单（英雄 / 海克斯 / 装备 / 召唤师技能）→ 组装校验 → 原子替换 `app_data_dir/data/active`；更新数据优先于内置数据，缺失图标列出清单。**当前开发阶段已通过双开关整体暂停抓取，避免触发 101 风控。**
- 英雄详情的「英雄排名」与排行页胜率榜同口径（胜率降序、同胜率按原始排名）；海克斯 / 攻略的「海克斯排名」按胜率变化降序。
- 推荐海克斯列表展示该英雄的整体适配数据（品质筛选在前端过滤）；技能加点与出装标注「该英雄整体加点 / 出装 · 未按海克斯区分」，与旧版及 101 原始口径一致。
- 胜率着色：≥52% 绿、<48% 红、其余中性；胜率变化正绿负红。
- 主题与偏好存储键：`hexarchive.theme`、`hexarchive.accent`、`hexarchive.motion`、`hexarchive.dataCheck`（数据更新检查缓存）、`hexarchive.desktop`（托盘 / 快捷键偏好）（localStorage）。
- 资料页 / 对局中页当前为本地占位数据（界面标注「占位」），不连接游戏客户端、不读取任何本机进程或账号信息；接入时只替换 `src/services/clientData.js` 的数据来源。

## 为 Android 预留的做法

- Rust 侧采用 Tauri 2 推荐的 `lib.rs`（`#[cfg_attr(mobile, tauri::mobile_entry_point)]`）+ `main.rs` 结构，后续 `tauri android init` 可直接复用；`src-tauri/icons/android` 已生成。
- 页面组件不直接调用 Tauri API：是否桌面壳由 `platform/runtime.js` 判断，窗口按钮只在桌面壳显示；以后读客户端等 Windows 专属能力也集中写在 `src-tauri` 与 `platform/` 里，页面只调用语义化方法。
- 图标与详情 JSON 均为相对路径 fetch，WebView2 与 Android WebView 通用；窗口按钮、`data-tauri-drag-region` 在移动端自动隐藏 / 无效，不影响布局。

## 截图与推送约定

- `screenshots/` 只保留**最新一版**验收截图：每次推送 / 更新前先清空该目录，用最新正式包重新截取（浅色 / 深色 / 详情页 / 设置页 / 新页面 / 悬浮搜索分组下拉与空态，当前 24 张），再 `git add -A screenshots` 提交，旧截图会随提交从仓库移除，仓库里永远只有当前这一套。
- 验收截图由最新正式包在 1280×800 窗口截取；概念参考图 `../stitch_league_akari_profile_dashboard/`、`.cache/`、`.workbuddy/` 不进入仓库。
- 推送前先跑 `npm run verify` 与 `npm run sweep`，通过后再提交。

## 设计还原要点

- 浅色规范参考 [狸Sir工具箱 Rhythm_Toolbox](https://gitee.com/aikotsuki/Rhythm_Toolbox) 的浅色配色与材质层次（仅参考配色 / 毛玻璃 / 圆角 / 阴影规范，按写死参数在 Vue 中重写，未复制其 React 代码；原项目深色未完成，不参考）；深色为自有配套。
- 配色：主背景 `#FDF0F4` 浅粉画布（仅留白 + 极淡粉 / 淡紫光晕，不铺满深粉）→ 纯白 `#FFFFFF` 卡片柔和阴影 → 粉紫渐变高亮；主色 `#EE7093` 只做高亮 / 选中 / 主按钮，辅色蓝 `#2D52B7` 做正 / 成功语义（胜率 / 胜率变化 / 场次），强调淡紫 `#C5B4E5` 做装饰与焦点；粉紫渐变 `--grad-brand`（`#ee7093 → #c5b4e5`，Logo）与 `--grad-highlight`（`#e05a83 → #9674d0`，高亮 / 选中填充，保证粗体白字可读）。
- 深色为自有配套：画布 `#15121c`、卡片 `#1e1a28`、主色沿用 `#ee7093`、三级文字 `#9a92b2`（卡片上对比度 5.78 ≥ 4.5）；浅色三级文字 `#6e6784` 在白 / 浅粉 / 选中行 / 轨道底均 ≥ 4.5:1；白字在粉紫渐变两端 ≥ 3.5:1（粗体 13~14px 大字级 AA ≥ 3）。
- 字号：大标题 22/28，卡片标题 15/20，正文 13/18，辅助 / 说明文字统一 12；数字与英文用 Geist（本地 woff2），中文用系统字体。
- 圆角一套令牌：`--radius-control 10 / --radius-inner 12 / --radius-card 16 / --radius-search 20 / --radius-pill`；阴影统一走 `--shadow-card / --shadow-control / --shadow-pop / --shadow-card-hover / --shadow-brand / --glass-shadow / --shadow-modal`。
- 壳层：左侧 240px 固定全高毛玻璃侧栏（白 55% + blur 18px + 细边框，与悬浮搜索同一材质），品牌区为粉紫渐变圆角图标块 + 「海克斯档案」+ 单行「国服·16.24·2026-12-23」，底部不再有版本卡；顶栏 48px 仅右侧控件（主题单按钮 + 窗口控制，统一无背景 32×32）；全局悬浮搜索固定顶部 80px 按整个窗口水平居中、宽 `min(600px, 90vw)`、可拖拽 / 双击归位 / 底部自动向上展开；主内容区 `margin-left: 240px`，页面顶部留白 `--space-page-top: 88px`（内容首屏落在悬浮搜索下方）；窄窗（≤1120px）侧栏收成 76px 图标栏。
- 分层：主内容 z=1 < 顶栏 z=10 < 侧栏 z=30 < 悬浮搜索 z=40（fixed）< Toast z=90（fixed）；侧栏与搜索为浮层，白卡片表格在下一层。
- 界面：选中态（导航 / 页签 / 排序分段 / 设置分区导航）统一为粉紫渐变底 + 白字 + 柔和阴影，hover 白色玻璃提亮；卡片 / 表格 = 纯白大圆角（16px）+ 淡紫细边框 + 柔和阴影，只保留 1px 横分隔线；主 CTA 保留唯一 3D 按压家族 `PressButton`；键帽统一 `.kbd`（Esc / Ctrl K）。
- 紧凑高度：顶栏 48px、表头 40px、行高 52px，排行页头（标题 + 扁平工具栏）36px、区间距 8px，1280×800 窗口首屏 10 行完整可见（位于悬浮搜索下方）；全局悬浮搜索 `Ctrl K` 呼出，输入即按英雄 / 海克斯分组下拉（每组上限 6 条），↑↓ 选择、Enter 跳转详情、Esc 两段关闭 / 清空 / 失焦、点击外部关闭。
- 排行表格：表头与行共用同一网格（`grid-heroes: 48 / minmax(0,1.2fr) / 64 / 84 / 84 / 96 / minmax(0,1fr) / 24`，`grid-augments: 48 / minmax(0,1fr) / 64 / 84 / 96 / 84 / 96 / 24`，间距 12）；英雄 / 海克斯 / 推荐海克斯左对齐，排名 / 强度（品质）/ 胜率 / 变化 / 登场率 / 场次居中，表头同对齐；排序箭头绝对定位（不占文字位），当前列常显、其余 hover 显示；仅用 1px 横分隔线（`--table-divider`），无斑马纹无竖线；前三名排名 `--rank-gold` 加粗（浅 #8f6500 / 深 #f5c451），其余灰色；场次显示千分位；推荐海克斯图标 28px + 名称单行省略。
