# Rhythm Toolbox × 海克斯档案 UI 对比与浅色模式复刻评估

> 日期：2027-01-02
> 对象：`D:/Projects/Rhythm_Toolbox`（狸Sir工具箱 v0.7.0）与 `D:/Projects/hextech-aram-assistant/tauri-app`（海克斯档案 v0.4.1）
> 关注点：整体配色（背景 / 主题色）、Tooltip 与全局搜索、卡片的立体设计
> 结论：**可以仿照 Rhythm 的浅色模式修改 hextech**。颜色与卡片材质成本低（改令牌 + 少量组件）；Tooltip 需新写一个 Vue 组件；全局搜索视"只换皮"还是"连交互一起换"而定。仅改浅色约 **2–3 天**，连搜索交互与字体一起做约 **4–5 天**。

---

## 0. 取证方式与范围

- **Rhythm**：用 Vite 启动渲染进程，Playwright 驱动系统 Chrome 以 1280×800 浅色模式实际渲染并截图，覆盖 `#/dashboard`、`#/characters`、`#/weapons`、`#/settings`、`#/characters/berenica`；同时用脚本读取了侧栏、顶栏、筛选条、选中导航、卡片、标题等元素的 `getComputedStyle` 结果。源码对照了 `apps/renderer/src/` 下 `index.css`、`layouts/MainLayout.tsx`、`components/layout/*`、`components/search/FloatingSearch.tsx`、`components/ui/Tooltip.tsx`、`components/CharacterCard.tsx`、`pages/Home/index.tsx`、`pages/Settings/index.tsx`、`styles/*.scss|css`、`config/tailwind.config.js`。
- **hextech**：没有启动 Tauri 窗口，依据 `tauri-app/screenshots/` 最新 24 张验收截图（v0.4.1）与源码：`src/styles/tokens.css`、`src/styles/base.css`、`src/App.vue`、`src/components/layout/*`、`src/components/ranking/*`、`src/components/ui/*`、`src/views/*`、`src/directives/tilt.js`、`scripts/verify-ui.mjs`、`README.md`、`docs/UI审查报告.md`。
- 两边截图均为 1280×800 窗口下的浅色模式（樱粉强调色）。Rhythm 的截图是临时取证用，未存入仓库。

---

## 1. 一句话结论

| 问题 | 回答 |
|---|---|
| 能不能仿照 Rhythm 浅色模式改 hextech？ | **能。** hextech 已经完成令牌化（`tokens.css` 集中管理，`.vue` 里仅 18 处硬编码色值、约 1200 处 `var(--)`），浅色主题是"换一段 `:root` + 改几个壳层组件"的量级。 |
| 最大的坑是什么？ | hextech 现在这套浅色参照的是 Rhythm 的**文档**（`DESIGN_SYSTEM.md` 里的 `#FDF0F4` 浅粉画布 + 粉紫渐变），而 Rhythm **实际渲染**是冷灰白画布 `#F7F8FC`、近白侧栏 `#FCFAFD`、纯粉平铺选中态。要"仿照 Rhythm 现在的样子"，需要把 hextech 现有的粉色画布、渐变选中、毛玻璃往回改。 |
| 哪些能直接搬？ | 色值、圆角、阴影、间距、Tooltip 的结构与视觉、卡片材质。 |
| 哪些不能直接搬？ | React/Tailwind 代码（hextech 是 Vue）、Maple UI 字体（33MB，需确认授权）、Rhythm 图鉴卡依赖的游戏立绘素材、Rhythm 的搜索交互模型（与 hextech 现有搜索不同）。 |

---

## 2. 两个项目 UI 现状对比

### 2.1 总表

| 维度 | Rhythm Toolbox（实际浅色） | hextech 档案 v0.4.1（浅色） |
|---|---|---|
| 技术栈 | Electron 29 + React 18 + TypeScript + Vite 5 + Tailwind 3 + Framer Motion + Zustand | Tauri 2 + Vue 3 + Vite 8 + 手写 CSS 令牌 + Rust 宿主 |
| 画布背景 | `#F7F8FC` 冷灰白，顶部中央一层很淡的粉色径向光晕（`rgba(238,112,147,0.06)`） | `#FDF0F4` 浅粉 + 粉/淡紫/白三处径向光晕 + 点阵 + 漂浮星光装饰 |
| 侧栏 | 256px 全高；`#FCFAFD` 92% 不透明 + `blur(24px)` + 右细边 `#E8E1F0/80` + 紫灰投影；顶部 Logo 区高 64px；**选中项纯色粉 `#EE7093` 平铺**、白字、约 6px 圆角、无阴影；未选中为灰紫文字 + hover 浅底 | 240px 全高固定**毛玻璃**（白 55% + `blur(18px)` + 白边 + 淡紫内描边 + 粉调投影）；品牌为 38px 粉紫渐变方块 + 标题 + 数据版本小字；"导航"分组标签；选中项**粉紫渐变** `#e05a83→#9674d0` + 白字 + 粉色投影 + 弹性滑动胶囊；7 项导航 |
| 顶栏 | 52px，位于侧栏右侧，`#FCFAFD` 92% + `blur(24px)` + 底边 `#E8E1F0/80`；**搜索按钮 384px 居中嵌在顶栏里**（白 92%、边 `#D7CDE8`、约 6–8px 圆角、`⌘K` 键帽）；右侧铃铛/主页/主题三个 ghost 图标 + 窗口三键，均 32px | 48px，仅右侧主题单按钮 + 窗口控制，透明无边框 32px；搜索是**独立悬浮**在 `top: 80px`、全窗口水平居中、宽 `min(600px, 90vw)`、高 44px、圆角 20px 的毛玻璃长条，可直接拖拽 |
| 卡片材质 | 纯白卡面 + 1px 淡紫描边 `rgba(197,180,229,.5)` + **24px 圆角**（`rounded-xl` 被 Tailwind 配置改为 1.5rem；角色卡 `rounded-3xl` = 40px）+ 中性柔和阴影 `shadow-sm → hover:shadow-md`；**没有任何 3D 倾斜** | 纯白卡面 + 粉色系描边（`--border-pink` / `--border-lavender`）+ **16px 圆角** + 粉调投影 `--shadow-card`；攻略卡 `v-tilt max 3.2°`、排行行 `max 1.2°` 的 3D 倾斜 + 指针高光；主 CTA 为 3D 按压按钮 |
| 选中 / 高亮 | 粉 `#EE7093` 纯色（导航、筛选胶囊、按钮）；粉只做图标 / 高亮 / 标签，正文是深灰紫 `#4A3E60` | 粉紫渐变 `#e05a83→#9674d0`（导航、页签、排序分段、设置分区导航、棱彩/S 徽章）；三套强调色（樱粉 `#ee7093` / 莓紫 `#9370d8` / 雾蓝 `#2d52b7`）；深色主题自有配套（画布 `#15121c`、卡片 `#1e1a28`） |
| 筛选条 | 整条白色 80% 半透明大胶囊：圆角 32px、边 `rgba(197,180,229,.3)`、`blur(12px)`、阴影 `0 4px 16px rgba(63,58,74,.08)`；内部胶囊按钮选中粉底白字 + 粉色光晕，未选中白底淡紫边 | 扁平工具栏：`PillSegmented` 平面滑块（凹槽 `#f4eef3`、选中渐变块）+ 无阴影 32px 下拉/计数胶囊；无整条容器 |
| 正文文字色 | 主 `#4A3E60`、次 `#8F82A6`、弱 `#B9AECF`（`hsl(262 22% 31%)` 等） | 主 `#241f2e`、次 `#565168`、三级 `#6e6784`（三级均按 WCAG AA 4.5:1 校准）；粉色文字专用 `#b8375e` |
| 语义色 | 蓝 `#2D52B7` 为成功/次要强调；粉复用为危险/警告 | 胜率蓝 `#2d52b7`、负向玫红 `#d6455d`、警告琥珀 `#e09a2e`、前三金色 `#8f6500` |
| 字体 | Maple UI（自带 TTF，常规 19.6MB + 粗体 14.8MB）+ Comfortaa（品牌英文） | Geist（拉丁）+ PingFang SC / 微软雅黑（中文）；全站最小字号 12px |
| 内容形态 | 图鉴型：首页快捷卡 + 大立绘展示卡（380px 高）+ 2:3 角色卡（40px 圆角、无边框）+ 整图角色详情页（独立顶栏、左信息右立绘） | 数据型：8 列排行表（行高 52 / 表头 40 / 仅横分隔线）、详情页数据卡、攻略卡片、设置两栏（172px 吸顶分区导航）、资料 / 对局中 / 工具集 / 关于等占位页 |

### 2.2 关键发现：hextech 参照的是 Rhythm 的文档，不是 Rhythm 的界面

hextech `tokens.css` 头部注释与 `README.md` 写着：

> 浅色规范参考 狸Sir工具箱（Rhythm Toolbox）浅色：背景浅粉 `#FDF0F4` → 纯白卡片柔和阴影 → 粉紫渐变高亮

但 Rhythm 仓库里 `#FDF0F4` 的现状是：

- 只出现在 `docs/DESIGN_SYSTEM.md`（v1.0，2026-02-16）和 `styles/global-button.scss`、`styles/global-page.scss` 的旧变量 / 渐变遮罩里；
- `apps/renderer/src/index.css` 的 `:root` 把 `--background` 覆盖为 `222 30% 98%`（约 `#F8F9FB`），`MainLayout.tsx:23` 直接写死画布 `#F7F8FC`；
- 侧栏 / 顶栏是 `#FCFAFD/92`（`Sidebar.tsx:173`、`MainLayout.tsx:35`），不是浅粉；
- 选中态是 `bg-primary` 纯色（`Sidebar.tsx:98`），不是渐变；
- 搜索是顶栏 384px 按钮（`TitleBar.tsx:57`），不是 600px 悬浮毛玻璃条。

也就是说，hextech 目前已经对齐的部分（主色 `#EE7093`、纯白卡片、辅色蓝 `#2D52B7`、淡紫 `#C5B4E5`、白色卡片 + 柔和阴影）可以直接保留；**需要改的是画布、侧栏 / 顶栏材质、选中态、描边与阴影色、搜索与卡片的圆角尺度**。

---

## 3. Rhythm 浅色模式设计拆解

### 3.1 色彩

| 角色 | 值 | 来源 / 说明 |
|---|---|---|
| 画布 | `#F7F8FC` + 顶部 1200×500 粉色径向 6% | `MainLayout.tsx:23` |
| 页面主背景变量 | `hsl(222 30% 98%)` ≈ `#F8F9FB` | `index.css` `:root` |
| 卡片 | `#FFFFFF` | `--card: 0 0% 100%` |
| 侧栏 / 顶栏 | `#FCFAFD` @ 92% + blur 24 | `Sidebar.tsx:173`、`MainLayout.tsx:35` |
| 侧栏 / 顶栏描边 | `#E8E1F0` @ 80% | 同上 |
| 侧栏投影 | `8px 0 24px rgba(40,28,65,0.08)` | `Sidebar.tsx:173` |
| 主色 / 选中 / 高亮 | `#EE7093`（`hsl(344 70% 68%)`） | `--primary` |
| 卡片描边 | `rgba(197,180,229,0.5)`（淡紫 50%） | `global-page.scss`、`Home/index.tsx` |
| 正文主 / 次 / 弱 | `#4A3E60` / `#8F82A6` / `#B9AECF` | `--text-1/2/3`、`--muted-foreground` |
| 次要按钮底 / 边 | `#F5F5F7` 或白底 + `#C5B4E5` 边 | `global-button.scss` |
| 危险 / 警告 | 复用主色粉 | 设计文档约定 |
| 成功 / 次要强调 | `#2D52B7` | `--success` |

使用规则：**粉只做图标、选中、主按钮、标签、进度、数字强调**；大面积是冷灰白 + 白卡；正文永远是深灰紫，不用粉。

### 3.2 壳层

- 侧栏 256px 全高，Logo 区 `h-16`（hover 变展开/收起图标），导航 `px-3 py-4 gap-1`，每项 `px-3 py-2.5 rounded-lg`（约 40px 高），图标 20px；选中 `bg-primary text-primary-foreground`。
- 顶栏 52px；搜索按钮 `fixed left-1/2 top-[26px]` 按窗口居中，宽 384px；右侧三个 32px ghost 图标 + 窗口三键（关闭 hover 粉底白字）。
- 内容区 `p-6 md:p-8`，页面头为「粉色图标 + 24px 粗体标题 + 14px 副标题」，右侧版本号小字，底部 1px 淡紫分隔线。

### 3.3 卡片

- **面板卡**（`card-panel` / `DashboardPanel` / 设置卡）：白底 + `border-border/50~60` + `rounded-xl`（24px）+ `shadow-sm` → `hover:shadow-md`；设置卡 `p-6`，标题前是 `p-2.5 rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20` 的图标块。
- **快捷入口卡**（`QuickAccessCard`，高 160px）：白底 24px 圆角；背景立绘 `opacity-30 grayscale`，hover 变彩色 + `opacity-50` + `scale-105`（700ms）；左侧渐变遮罩；粉色小图标块 + 10px 粉色英文标签 + 20px 粗体中文标题（hover 变粉并右移 4px）+ 极淡的大号水印数字。
- **展示卡**（`CompactCharacterCard` / `SkinPreviewCard`，高 380px）：24px 圆角；底图放大 2.0–2.5 倍、hover 再放大；底部黑色渐变（`from-black/80`）+ 毛玻璃胶囊角标（`bg-white/70 backdrop-blur-md border-white/30`，带呼吸圆点）+ 带投影的白色大字 + 英文小字。
- **角色卡**（`CharacterCard`，2:3 比例）：40px 圆角、无边框无阴影、纯立绘；hover 图片 `scale-105`；右上角毛玻璃计数胶囊（`bg-white/70 backdrop-blur-md`）；右下角 36px 圆形勾选按钮（未获取白 70% 玻璃 + 淡紫边，已获取粉底白勾 + 粉色投影）；两处都带 Tooltip。
- **卡片立体感的来源**：大圆角 + 淡紫细边 + 柔和阴影（hover 加深）+ 底图放大/去灰 + 黑色/浅色渐变遮罩 + 毛玻璃胶囊与圆钮。**没有透视、没有 rotateX/Y、没有指针高光**。

### 3.4 组件

- **Tooltip**（`components/ui/Tooltip.tsx` + `styles/tooltip.css`）：
  - `createPortal` 挂到 `document.body`，`position: fixed`，`z-index: 9999`；
  - 基于触发元素与自身尺寸计算位置，四向 `top/bottom/left/right`，间距 8px，四边 8px 边界夹紧；无尺寸时取第一个子元素；
  - 默认延迟 200ms；Framer Motion 0.15s `opacity 0→1` + `scale .95→1`；
  - 样式：粉底 `#EE7093`、白字、13px / 500、行高 1.4、`padding 8px 12px`、圆角 8px、阴影 `0 4px 16px rgba(238,112,147,.35)`；
  - 箭头为 10px 旋转 45° 的方块，默认在底部左侧 16px，随方向切换；支持 `--center-arrow` 居中修饰；
  - 变体：`variant="card"` 多行（最大宽 240px、居中）；CSS 另有 dark `#4A425C`、info `#60a5fa`、success `#4ade80`、warning `#fbbf24` 变体；
  - 用法：克隆子元素注入 `onMouseEnter/onMouseLeave` 与 ref；内容为空时不渲染。
- **全局搜索**（`components/search/FloatingSearch.tsx`）：
  - 入口：顶栏 384px 按钮或 `Ctrl/Cmd + K`，由 `useSearchStore` 控制开关；
  - 打开后：`fixed inset-0 bg-black/20 backdrop-blur-sm` 遮罩（点击关闭）+ 480px 浮窗，初始位置 `(窗口宽/2 − 200, 100)`，位置存 `localStorage['search-window-pos']`，越界夹紧；
  - 浮窗：`bg-card/95 backdrop-blur-xl border-border/50 shadow-floating rounded-xl`；40px 标题栏（`GripHorizontal` + "全局搜索" + `Esc` 键帽 + 关闭按钮，整条可拖）；44px 输入框（`bg-secondary/50`，聚焦白底 + 粉边 + 粉环）；结果区按"角色"分组（`limit: 5`），行 = 32px 圆形头像 + 名字 + 英文名 + "跳转"，hover 浅粉底粉字；空态为 `Command` 图标 + "输入关键词开始搜索"，无结果提示；底部 10px 提示"拖动顶部标题栏可移动窗口" + 结果数；
  - 动画：spring（damping 25 / stiffness 300）`opacity + scale(.95→1) + y(10→0)`；
  - 搜索逻辑在 `lib/search/`（`engine.ts`、`trie.ts`、`pinyin-utils.ts`、`useCharacterSearch.ts`），支持拼音；**只索引角色**（占位文案写"角色、武器或功能"，实际不搜武器 / 功能）。

---

## 4. hextech 当前浅色实现拆解

- 令牌：`src/styles/tokens.css` `:root`（第 34 行起）定义浅色；`[data-theme='dark']`（第 225 行起）深色；`[data-accent='violet'|'blue']`（第 349 / 416 行起）强调色及对应深色变体。
- 浅色关键值：`--primary #ee7093`、`--primary-text #b8375e`、`--bg-canvas #fdf0f4`、`--bg-surface #ffffff`、`--bg-subtle #faf4f8`、`--glass-bg rgba(255,255,255,.55)`、`--glass-blur 18px`、`--grad-highlight linear-gradient(135deg,#e05a83 0%,#9674d0 100%)`、`--text-1 #241f2e`、`--text-2 #565168`、`--text-3 #6e6784`、`--border-pink #f5e3eb`、`--border-lavender #e4dbf3`、`--shadow-card 0 1px 3px rgba(80,50,80,.04), 0 12px 30px -16px rgba(190,110,150,.26)`、`--radius-card 16px`、`--radius-inner 12px`、`--radius-control 10px`、`--radius-search 20px`、`--sidebar-w 240px`、`--topbar-h 48px`、`--search-top 80px`、`--search-h 44px`、`--search-w 600px`、`--space-page-top 88px`。
- 壳层：`App.vue` = `AppBackdrop`（画布光晕/点阵/星光）+ `AppSidebar`（固定 240 毛玻璃 + 渐变滑块）+ `.app-main`（`AppTopbar` + `view-host`）+ `GlobalSearch`（fixed）+ Toast。
- 卡片与动效：`v-tilt`（`directives/tilt.js`）写入 `--tilt-rx/ry/mx/my`，`.tilt-card`（`base.css:390` 起）做 `perspective(900px)` 倾斜 + 指针径向高光；用于 `RankingTable.vue:170`（行，max 1.2）与 `GuidesView.vue:76`（攻略卡，max 3.2）。`PressButton.vue` 为 3D 按压主 CTA；`PillSegmented.vue` 为平面滑动胶囊；`RollingNumber.vue` 数字滚动；`enter-up` 逐条入场。
- 自检：`scripts/verify-ui.mjs` 共 178 项，其中写死令牌 / 几何的至少十余项，例如：
  - 第 272 行：主色 `#ee7093`、淡紫 `#c5b4e5`、辅色 `#2d52b7`、背景 `#fdf0f4`、卡片 `#ffffff`；
  - 第 273 行：渐变包含 `#ee7093/#c5b4e5`、`--sidebar-w 240px`、`--topbar-h 48px`、`--search-top 80px`、`--search-w 600px`、`--radius-card 16px`、`--radius-search 20px`；
  - 第 298 行：分层 z-index 与 `body` 背景 `rgb(253,240,244)`；
  - 第 331 行：侧栏 240 全高、背景 `rgba(255,255,255,0.55)`、`blur(18px)`；
  - 第 333 行：主内容 `margin-left 240`、顶栏 48、右侧间距 14。
- 文档：`tauri-app/README.md` 的"浅色规范重写"条目、`tokens.css` 头部注释、`screenshots/` 24 张截图均描述当前（粉画布 + 渐变 + 毛玻璃）方案。

---

## 5. 逐项可行性分析

### 5.1 整体颜色搭配（背景 + 主题色等）—— 低风险，半天到 1 天

**做法**：只改 `tokens.css` 的 `:root` 浅色段（深色与三强调色先不动）。

| 令牌 | 现值 | 建议值（对齐 Rhythm 实际渲染） | 说明 |
|---|---|---|---|
| `--bg-canvas` | `#fdf0f4` | `#f7f8fc` | 冷灰白画布 |
| `--glow-1/2/3` | 粉 / 紫 / 白三团 | 仅保留顶部中央一层淡粉（约 6%），其余去掉或降到极低 | `AppBackdrop.vue` 同步删减点阵 / 星光或大幅降透明度 |
| `--bg-subtle` / `--bg-inset` / `--bg-hover` | `#faf4f8` / `#fdf0f4` / `#fdf4f8` | `#f5f5f7` / `#f7f8fc` / `#f5f3f8` 一类中性淡紫灰 | 减少粉色底 |
| `--glass-bg` / `--glass-border` / `--glass-edge` / `--glass-shadow` | 白 55% + 白边 + 淡紫内边 + 粉调投影 | 侧栏 / 顶栏改 `#fcfafd` @ 约 92% + `blur(24px)` + 边 `#e8e1f0` + 紫灰投影；搜索另行处理 | 见 5.2 |
| `--grad-highlight` | `#e05a83→#9674d0` | 浅色下改纯色（见下方对比度） | 导航、页签、排序、设置分区导航选中态 |
| `--border-pink*` / `--border-lavender` / `--border-neutral` / `--divider` | 粉调 | `#dfdbe6` / `#e8e1f0` / `#f0edf5` 一类淡紫灰 | 卡片与分隔线 |
| `--shadow-card` / `--shadow-card-hover` | 粉色投影 | 中性紫灰：如 `0 1px 2px rgba(40,28,65,.05)` + `0 8px 24px -6px rgba(40,28,65,.08)`，hover 略深 | 对齐 Rhythm `shadow-sm → shadow-md` |
| `--text-1/2/3` | `#241f2e` / `#565168` / `#6e6784` | 主 `#4a3e60`；次、三级**保留 hextech 现值** | Rhythm 的 `#8F82A6` 对比度不足 |
| `--row-hover` / `--row-selected` | `#fdf5f8` / `#fcecf2` | 中性淡紫灰 hover + 浅粉选中（如 `#f5f3f8` / `#fdeef3`） | 表格行 |
| `--primary` | `#ee7093` | **保留** | 两边一致 |
| `--secondary` | `#2d52b7` | **保留** | 两边一致 |
| `--accent` | `#c5b4e5` | **保留** | 两边一致 |

**对比度注意**（实测计算）：
- Rhythm 选中导航是 `#EE7093` 配白字，对比度约 **2.85:1**，不过 WCAG AA（4.5:1），大字号也差一点到 3:1。hextech 的 `verify-ui.mjs` 专门检查对比度，现在用 `--primary-text #b8375e`（约 5.6:1）与 `--grad-highlight` 深一档渐变来规避。若浅色选中态改纯粉，需要压深到约 `#c93f68`（约 4.8:1）才稳过；`#d14870` 约 4.3:1 仍略差。或者保留白字加粗 + 略深粉。
- Rhythm 次文字 `#8F82A6` 在白底约 **3.55:1**，14px 不过 AA；hextech `--text-3 #6e6784` 约 5.3:1，建议保留。
- Rhythm 的弱文字 `#B9AECF` 对比度更低，只适合装饰性场景，不要用于信息文字。

**风险**：低。全部是令牌值改动，组件几乎不用动（除 `AppBackdrop.vue` 的装饰层）。需要同步改 `verify-ui.mjs` 的色值断言。

### 5.2 Tooltip 与全局搜索

#### 5.2.1 Tooltip —— 低风险，约半天

**现状**：hextech 没有 tooltip 组件，只有原生 `title` 属性（`AppSidebar.vue` 导航、`WindowControls.vue`、`ThemeToggle.vue`、`TierBadge.vue`、`BuildSection.vue`、`GuideDetailView.vue`、`GlobalSearch.vue` 清空 / Esc 等约 15 处）。原生 `title` 不可控、延迟长、深色下样式随系统。

**要做的**：
1. 新建 `src/components/ui/AppTooltip.vue`（Vue 3 `<Teleport to="body">`）：
   - props：`content`（string / slot）、`placement: 'top'|'bottom'|'left'|'right'`、`variant: 'default'|'card'`、`delay = 200`、`disabled`；
   - 逻辑照 Rhythm：hover / focus 触发，`getBoundingClientRect` 计算 + 8px 间距 + 四边夹紧，窗口 resize / scroll 时重算；`transition` 0.15s（`opacity` + `scale(.95→1)`，对应 Rhythm 的 Framer Motion 参数，hextech 用 CSS 即可）；`z-index` 高于 Toast 或单独 9999；
   - 样式：圆角 8px、`padding 8px 12px`、13px / 500、行高 1.4、箭头 10px 旋转方块、默认在底部左 16px、居中修饰；颜色用令牌（浅色：粉底白字 + 粉调投影；深色：建议用 `--bg-elevated` 深底浅字，避免深色下刺眼）；
   - 触屏 / 移动端（项目为 Android 预留）不响应 hover，可只在 `(hover: hover)` 下启用。
2. 替换关键 `title`：侧栏导航、窗口三键、主题切换、强度徽章、品质胶囊、BuildSection 装备名、搜索清空 / Esc。原生 `title` 与自定义 tooltip 不要同时保留（会双弹）。
3. 在 `verify-ui.mjs` 加几项：hover 后出现、位置在触发元素上方 / 下方且不越界、Esc / 移出后消失。

**成本**：组件 + CSS 约 150–200 行，替换调用点约 15 处。**风险**：低。唯一注意是 tooltip 粉底白字的对比度（同 5.1，可接受为装饰性提示，或浅色用深一档粉 / 深色字）。

#### 5.2.2 全局搜索 —— 中风险，1–2 天，取决于改到什么程度

**现状对比**：

| 能力 | Rhythm | hextech 现在 |
|---|---|---|
| 入口形态 | 顶栏 384px 按钮，点击或 `Ctrl/Cmd+K` 弹出浮窗 | 顶部常驻 600px 毛玻璃条，`Ctrl/Cmd+K` 聚焦 |
| 遮罩 | 有（`bg-black/20 backdrop-blur-sm`，点击关闭） | 无（点击外部关闭） |
| 面板 | 480px 浮窗，白 95% + blur，圆角 24px（`rounded-xl` 被配置为 24px），`shadow-floating` | 600px 常驻条（圆角 20px）+ 下方分组下拉（同材质） |
| 拖拽 | 拖标题栏（40px 手柄区），位置存 localStorage，边界夹紧 | 直接按住搜索条拖拽，超过 4px 才算拖拽，边距 8px 夹紧，双击边缘归位，拖到下方自动向上展开 |
| 结果 | 只搜角色，单组"角色"最多 5 条，圆形头像 + 名字 + 英文名 + "跳转" | 英雄 / 海克斯两组各最多 6 条，头像 / 暗紫底衬海克斯图标 + 名称 + 副标题，当前项高亮 |
| 键盘 | `⌘K` 开关、`Esc` 关闭 | `Ctrl K` 聚焦、`↑↓` 循环、`Enter` 打开、`Esc` 两段（先关下拉再清空再失焦） |
| 空态 | 居中图标 + "输入关键词开始搜索" / "未找到相关结果" | 图标 + "未找到「xx」" + 搜索建议文案 |
| 底部 | 10px 提示 + 结果数 | 键盘提示 + "共 N 条" |
| 搜索能力 | 拼音 / Trie（`lib/search/`） | 名称 / 称号 / 定位 / 描述子串匹配 |

**两种改法**：

- **方案 A：只换外观与材质（推荐，约 1 天）**
  - 保留 hextech 现有交互（常驻、拖拽、分组、键盘）与搜索范围（英雄 + 海克斯）；
  - 面板从毛玻璃改纯白 / 白 95%（`--bg-surface` 或新令牌 `--search-bg`），描边换 `#e8e1f0` / `#dfdbe6`，阴影换中性紫灰；
  - 尺寸向 Rhythm 靠拢：宽 600 → 480px（或保留 600 只收圆角），圆角 20 → 10–12px，高度 44 保持；
  - 结果行 hover / 当前项从渐变高亮改浅粉底 + 粉字（Rhythm `hover:bg-primary/10 hover:text-primary`）；
  - 底部提示区加一条顶部细边，键帽沿用 `.kbd`；
  - 涉及文件：`GlobalSearch.vue` 的 `<style>` 段 + `tokens.css` 的 `--search-*` / `--glass-*`（搜索不再用 `glass-layer` 则需拆开侧栏与搜索共用的材质令牌）。
- **方案 B：连交互一起换成 Rhythm 模型（再加 1–1.5 天）**
  - 顶栏恢复为 `#fcfafd` 92% + 底边，中央放 384px 搜索按钮（"搜索…" + `Ctrl K` / `⌘K` 键帽），`AppTopbar.vue` 改为左中右结构或与 `GlobalSearch.vue` 合并；
  - `GlobalSearch.vue` 改为：关闭态只渲染顶栏按钮；打开态渲染遮罩 + 480px 浮窗（标题栏手柄 + "全局搜索" + Esc + 关闭按钮、输入框、分组结果、底部提示）；保留 hextech 的键盘逻辑与两组搜索；拖拽从"拖搜索条"改为"拖标题栏"；位置存储沿用（可改键名）；
  - 需同步调整 `--search-top`、`--search-w`、`--search-h`、`--radius-search`、`--space-page-top`（搜索不再悬浮在内容上方，页面顶部留白可从 88px 收回）；
  - `verify-ui.mjs` 中搜索几何、拖拽、Esc 两段、外部点击、空态等一批断言要重写；README 与截图同步。
  - 注意：Rhythm 的搜索**只搜角色**，hextech 现在搜英雄 + 海克斯更有用，建议保留 hextech 的数据范围，只借形态。

**风险**：方案 A 低；方案 B 中（涉及壳层布局、自检断言、用户肌肉记忆变化：常驻搜索变点击弹出）。

### 5.3 卡片的"立体设计" —— 低到中风险，约 1 天

先对齐概念：**Rhythm 的卡片立体感是"悬浮纸片"式层次，不是 3D 变换**。全仓库没有 `perspective / rotateX / rotateY`（只有 `StartupModal` 的 hover `scale(1.02) translateY(-4px)`）。hextech 现在的 `v-tilt` 倾斜 + 指针高光是另一套"立体"，两者方向不同。

**Rhythm 卡片要素 → hextech 落点**：

| Rhythm 要素 | 具体值 | hextech 落点 |
|---|---|---|
| 圆角 | 面板卡 24px（`rounded-xl`）、角色卡 40px、胶囊按钮全圆角、筛选条 32px | `--radius-card` 16 → 20–24px；`--radius-inner` 12 → 14–16px；搜索 / 胶囊另定；排行表外框可保持 16–20px 折中（表格过圆会显松） |
| 描边 | 1px 淡紫 `rgba(197,180,229,.5)`；分隔线 `--border/40` | 卡片描边从粉调换中性淡紫灰；表格横分隔线保持极淡 |
| 阴影 | `shadow-sm` 常态 → `hover:shadow-md`；中性灰紫，无粉 | `--shadow-card` / `--shadow-card-hover` 换中性；去掉粉色扩散 |
| 图标块 | `p-2.5 rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20`（设置卡） | hextech 设置分区 / 详情小标题图标块可直接套用 |
| 水印数字 | 快捷卡右侧 `text-3xl font-black text-muted-foreground/10` | 可用于资料 / 工具集 / 关于页的统计卡，弥补没有立绘的"层次感" |
| 图片卡层次 | 底图 hover 放大 1.05 + 去灰；底部黑渐变；毛玻璃胶囊角标；白色大字 + 投影；圆形玻璃勾选钮 | 攻略卡、英雄详情头图（如有立绘 / 头像大图）、资料页卡片可套用；`guide-card` 现有图标 + 标题 + 描述 + 底部数据行保留，把角标改 `bg-white/70 backdrop-blur`，hover 只放大图标 / 微抬卡片 |
| 筛选条 | 白 80% 半透明大胶囊 + 内部胶囊按钮（选中粉底白字 + 粉光晕，未选中白底淡紫边） | 排行工具栏可选：加一层大胶囊容器，或保持现有扁平工具栏只改选中色；注意 Rhythm 的粉底白字对比度问题 |
| 3D 倾斜 | 无 | `v-tilt` 在浅色下可关闭或把 `max` 降到 0–1°；若要保留，`--card-glare` 从粉调改白 / 淡紫反光。**是否保留是口味问题，不是技术问题** |

**局限**：
- Rhythm 卡片好看很大程度靠游戏立绘（背景图 + 渐变 + 毛玻璃角标 + 大字投影）。hextech 是数据卡片，没有同等素材，复刻后会更"素"：立体感主要靠圆角、描边、阴影、图标块、留白。hextech 有英雄 / 海克斯头像与图标（`public/assets/champ|aug|item|spell`），可用于详情页头图与攻略卡的图标块，但撑不出 380px 立绘卡的效果。
- 排行表在 Rhythm 没有对应物。建议保留 8 列结构、行高 52、表头 40、仅横分隔线，只换外框材质与 hover 色；不要把表格硬塞进"大圆角立绘卡"的语言里。
- 若改 `--radius-card` 会影响所有 `var(--radius-card)` 使用处，需逐页截图检查对齐、溢出（尤其排行表首尾列圆角、设置页预览缩略图）。

---

## 6. 风险、限制与连带改动

| 项 | 说明 | 应对 |
|---|---|---|
| 技术栈不同 | Rhythm 是 React + Tailwind，hextech 是 Vue + scoped CSS；Rhythm 源码里还有 351 处硬编码十六进制色值（分布在 22 个 tsx） | 只搬数值与结构，不搬代码；所有颜色落到 hextech 令牌 |
| 字体 | Rhythm 用 Maple UI（33MB TTF）+ Comfortaa，观感差异很大；hextech 用 Geist + 系统中文 | 先不引入，用现有字体看效果；若要完全像，需确认 Maple UI 授权 / 可再分发并接受安装包增大 |
| 对比度自检 | `verify-ui.mjs` 有三级文字、选中态、按钮等对比度检查；Rhythm 的 `#EE7093` 白字与 `#8F82A6` 次文字都不过 AA | 选中粉压深（约 `#c93f68`）或加粗 / 增大字号；次文字保留 hextech 现值；tooltip 颜色单独评估 |
| 自检断言写死旧规范 | 第 272、273、298、331、333 行等写死 `#fdf0f4`、渐变、240px 毛玻璃、48px 顶栏、搜索 80/600、圆角 16/20 | 每改一项同步改断言，或把"设计规范值"抽成脚本顶部常量，减少散落 |
| 文档 / 截图 | `README.md` 当前进度、`tokens.css` 头注释、`docs/UI审查报告.md`、`screenshots/` 24 张都是旧规范 | 改完后重拍 24 张、更新 README 对应条目与 tokens 注释 |
| 深色模式 | Rhythm 深色未定稿（设计文档标注"深色模式待适配"，代码里是蓝主色），hextech 深色是自有配套 | **本次只改浅色**，深色保持现状；新增组件（Tooltip 等）需同时写深色令牌值 |
| 三强调色 | Rhythm 只有一套粉；hextech 有樱粉 / 莓紫 / 雾蓝 | 浅色只保证樱粉与 Rhythm 一致；莓紫 / 雾蓝继续走 `[data-accent]` 覆盖，选中态同样用各自主色纯色（需为两套色各验证一次对比度） |
| 跨平台 | hextech 为 Android 预留（`platform/runtime.js`、hover 才生效的交互、`data-tauri-drag-region`） | Tooltip、搜索浮窗、卡片 hover 效果在触屏 / 无 hover 环境降级；不新增仅桌面可用的交互 |
| 现有占位页 | 资料 / 对局中 / 工具集 / 关于为占位或静态框架 | 改材质时一并过一遍截图，避免只改排行 / 设置后风格不一致 |
| 无 git 提交授权 | 本次只出报告，未改动任何源码 | 实施时按阶段提交，便于回滚 |

---

## 7. 建议实施方案与工作量

### 阶段 A（推荐先做，约 2–3 天）

1. **浅色令牌重写**（0.5 天）：`tokens.css` `:root` 的画布、光晕、表面、描边、阴影、行 hover、选中态；`AppBackdrop.vue` 去掉点阵 / 星光或大幅降透明度。
2. **壳层**（0.5 天）：`AppSidebar.vue` 改 `#fcfafd` 92% + `blur(24px)` + 右边框 + 紫灰投影、选中态纯色粉（压深到过 AA）去掉渐变投影；`AppTopbar.vue` 加底边框、背景同侧栏；`AppSidebar` 去掉"导航"标签或保留（Rhythm 没有，属可选）。
3. **Tooltip**（0.5 天）：`AppTooltip.vue` + 令牌 + 替换约 15 处 `title`。
4. **卡片材质**（0.5 天）：`--radius-card` / `--shadow-card` / 描边换新值；攻略卡、设置卡、详情卡、排行表外框过一遍；决定 `v-tilt` 去留。
5. **搜索换皮**（0.5–1 天）：`GlobalSearch.vue` 材质 / 尺寸 / 结果行 hover 改 Rhythm 风格，交互不变。
6. **验收**（0.5 天）：更新 `verify-ui.mjs` 断言，跑 `npm run verify` 与 `npm run sweep`，重拍 24 张截图，更新 README / tokens 注释。

### 阶段 B（可选，再加 1–1.5 天）

- 全局搜索改为"顶栏按钮 + 遮罩 + 可拖拽浮窗"（方案 B），重写相关自检项；
- 评估引入 Maple UI（授权 + 体积）；
- 微调设置页分区导航、详情页头图卡片向 Rhythm 靠拢。

### 不建议做的

- 照搬 Rhythm 的信息架构（把排行表改成大立绘卡、详情页改成整图页）——两边数据形态不同，收益低、返工大。
- 把 `#FDF0F4` 文档旧值继续当规范——应统一以 Rhythm 实际渲染值为准，并同步修正 hextech 文档描述。
- 在浅色未验收前同时改深色 / 三强调色。

---

## 8. 附录：关键文件索引

### Rhythm Toolbox

| 内容 | 路径 |
|---|---|
| 浅色变量（实际生效） | `apps/renderer/src/index.css`（`:root`） |
| 设计文档（旧，标称 `#FDF0F4`） | `docs/DESIGN_SYSTEM.md` |
| Tailwind 圆角 / 字体 / 阴影 | `config/tailwind.config.js` |
| 壳层画布与顶栏 | `apps/renderer/src/layouts/MainLayout.tsx:23`、`:35` |
| 侧栏 | `apps/renderer/src/components/layout/Sidebar.tsx:98`、`:173` |
| 顶栏搜索按钮 | `apps/renderer/src/components/layout/TitleBar.tsx:54-57` |
| Tooltip | `apps/renderer/src/components/ui/Tooltip.tsx`、`apps/renderer/src/styles/tooltip.css` |
| 全局搜索 | `apps/renderer/src/components/search/FloatingSearch.tsx`、`apps/renderer/src/lib/search/*` |
| 卡片样式 | `apps/renderer/src/styles/global-page.scss`、`components/CharacterCard.tsx`、`pages/Home/index.tsx`、`pages/Settings/index.tsx:274` |
| 按钮 / 表单 | `apps/renderer/src/styles/global-button.scss`、`global-form.scss` |
| 字体资源 | `apps/renderer/public/assets/fonts/`（Maple UI 两个 TTF 共约 33MB、Comfortaa） |

### hextech（tauri-app）

| 内容 | 路径 |
|---|---|
| 全部设计令牌 | `src/styles/tokens.css`（浅色 `:root` 第 34 行起、深色 225 行起、强调色 349 / 416 行起） |
| 基础样式 / 背景 / tilt / 入场 | `src/styles/base.css`（`.tilt-card` 第 390 行起） |
| 壳层 | `src/App.vue`、`src/components/layout/AppBackdrop.vue`、`AppSidebar.vue`、`AppTopbar.vue`、`WindowControls.vue` |
| 全局搜索 | `src/components/layout/GlobalSearch.vue`（697 行） |
| 卡片 / 表格 | `src/components/ranking/RankingTable.vue`（`:170` 使用 `v-tilt`）、`RankingToolbar.vue`、`src/views/GuidesView.vue:76`、`src/components/detail/BuildSection.vue` |
| UI 基础件 | `src/components/ui/`（`PillSegmented.vue`、`PressButton.vue`、`SelectMenu.vue`、`QualityPill.vue`、`TierBadge.vue`、`ThemeToggle.vue`、`RollingNumber.vue`、`AppIcon.vue`） |
| 动效 | `src/directives/tilt.js`、`src/composables/useMotion.js`、`useSlidingPill.js`、`useTheme.js` |
| 自检 | `scripts/verify-ui.mjs`（178 项；写死色值 / 几何见 272、273、298、331、333 行等）、`scripts/sweep-details.mjs`、`scripts/shot.mjs` |
| 文档 | `README.md`、`docs/UI审查报告.md`（位于 `hextech-aram-assistant/docs/`） |
| 截图 | `tauri-app/screenshots/01-浅色-英雄排行.png` … `24-深色-悬浮搜索-分组下拉.png` |

---

*本报告只做对比与评估，未修改 Rhythm Toolbox 或 hextech 的任何源码。*
