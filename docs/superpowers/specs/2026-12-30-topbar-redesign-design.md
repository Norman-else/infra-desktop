# Infra Desktop 顶栏美化设计（方案 B：深色控制台 + 环境色锚点）

Date: 2026-12-30
Status: draft for approval

## Intent & Why

当前 44px 顶栏整条平铺高饱和环境色（如 PROD `#c62828`），长时间盯屏刺眼且廉价；右侧五个控件高度、圆角和视觉权重不统一，状态文案冗长（`AWS credentials: 7 h 56 min left`），Unicode 符号（`●`、`▾`、`⚙`）粗糙，且左侧环境标识与右侧 `Switch environment` 入口重复。

目标是在**不削弱 PROD / SAT / DEV 辨识度**的前提下，将顶栏升级为现代开发工具（Linear / Raycast 风格）的深色精致控制台。

## Goals / Non-goals / Anti-goals

- **Goals**:
  - 改为 40px 紧凑深炭色顶栏（`#15161b` 微微混入环境色），顶部贯通 2px 全宽环境色警示线 + 左侧柔和环境色光晕 + 实心环境色徽章（`PROD` / `SAT` / `DEV`），一眼区分环境且久看不累。
  - 将左侧环境徽章与集群名整合为单一环境切换触发器（含下拉箭头与 `⇧⌘E` / `Ctrl+Shift+E` 键帽），移除右侧冗余的 `Switch environment` 按钮；对应的环境下拉菜单改为左对齐贴合触发器展开。
  - `Radar | Vault` 分段控件居中，使用统一的线性 SVG 图标与柔和深色高亮态，去掉刺眼白块。
  - 右侧状态区改用真实语义色（连接正常为翡翠绿点、告警为琥珀色、错误为红色），并将凭证倒计时精简为时钟图标 + 等宽 `7h 56m`（悬停 tooltip 保留完整提示）；设置按钮改用统一 1.75px 线性 SVG 齿轮图标。
  - 所有环境衍生色调基于 CSS `color-mix(in oklch, var(--env), …)` 动态计算，完全兼容 `settings.json` 中任意自定义颜色。
- **Non-goals**:
  - 不改动主页面空白卡片、MFA 弹窗、设置/更新菜单的业务逻辑（仅将环境切换下拉菜单的锚点改为左对齐以匹配左侧触发器）。
  - 不改变现有快捷键、IPC 协议、窗口标题栏模式（保留原生系统标题栏，保证 Windows / macOS 一致性）。
- **Anti-goals**:
  - 切到 PROD 时不能丢失防误操作辨识度。
  - 在 900px 最小窗口宽度或同时出现「连接异常 + 凭证续期 + 有新版本」时，控件不能重叠、截断关键操作按钮或导致顶栏换行。

## Approaches Considered

在可视化预览（`topbar-design-options.html`）中对比了 4 套方向：

1. **方案 A · 精致信号栏**：保留全宽环境色但压低饱和度并统一控件体系。辨识度最高，但整条红底仍偏重，且绿色连接状态难在红/绿底上保持统一语义。
2. **方案 B · 深色控制台 + 环境色锚点（已选）**：深炭色底 + 2px 贯通环境色顶线 + 实心环境色徽章 + 局部微光晕。兼顾 PROD 醒目感、长时间舒适度以及语义状态色清晰度。
3. **方案 C · 浅色原生 macOS 顶栏**：与浅色 Radar 最融合，但在深色 Vault / 应用深色弹窗场景下割裂感更强，且 PROD 警示气场较弱。
4. **方案 D · 双区色块分舱**：左侧大块实色环境舱 + 右侧深灰标签区，工程感强，但视觉重心偏左、整体层次略重。

## Design Details

- **尺寸同步**：`src/main/index.ts` 的 `BAR_HEIGHT` 与 `src/renderer/styles.css` 的 `--bar-h` 同步调整为 `40` / `40px`（`WebContentsView` 下方内容区多 4px 空间）。
- **三栏布局与窄屏退避**：默认 `grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)` 让 `Radar | Vault` 视觉居中；在较窄宽度（`<= 1040px`）自动退回 `display: flex` 避免右侧状态与更新按钮挤压裁剪，左侧集群名 `text-overflow: ellipsis` 优雅省略。
- **全状态映射**：
  - **未连接**：左侧显示中性灰徽章 `NO ENV` + `Choose an environment` + `⇧⌘E`；顶线为柔和中性灰。
  - **连接中 / 等待输入 / 环境错误**：右侧展示对应状态文案（`Connecting…`、`Waiting for MFA`、`Error` 等）。
  - **已连接正常**：翡翠绿点 + 工具健康状态（`Connected` / `Vault ready`，悬停 `title` 显示完整 `Cluster connected` / `Vault signed in`；`pending` 状态显示脉冲微光点 + `${h.text}…`）+ 细分隔线 + 时钟图标 + 等宽 `tabular-nums` 倒计时（如 `7h 56m` / `45m`）。
  - **健康异常**：红色语义胶囊（`⚠ Auth rejected` 等，悬停显示 `h.detail`）。
  - **凭证将过期 / 已过期 / 静默续期失败**：琥珀/红色可点击胶囊按钮（`Renew MFA · 4m` / `Expired · Renew MFA`，点击触发 `api.renew`），以及 `Renewal failed` 警示标签。
  - **应用更新**：下载中显示紧凑百分比（`⬇ 42%`）；就绪时显示翡翠绿更新胶囊（`⬆ Update vX.Y.Z`）。
  - **下拉菜单定位**：环境切换器 `.menu.env-menu` 改为 `left: 10px` 对齐左侧触发器（触发器展开时高亮并旋转箭头 180°）；设置菜单 `.menu.app-menu` 保持 `right: 10px` 对齐齿轮按钮。
- **细节与无障碍**：所有按钮补充 `:focus-visible` 焦点环、`aria-expanded` / `aria-pressed` 属性，并在 `prefers-reduced-motion: reduce` 下关闭实时绿/白点呼吸动画。

## Touchpoints

- `src/main/index.ts`：`BAR_HEIGHT = 40`
- `src/renderer/styles.css`：重写 `#bar` 样式、更新 `--bar-h: 40px`、为 `.menu.env-menu` 增加左对齐定位
- `src/renderer/renderer.ts`：更新 `renderBar()`、`toolSwitchHtml()`、`gearHtml()`、`updateHtml()`、`menuHtml()`、精简 `remaining()` 格式，抽离清晰的内联 SVG 图标常量
