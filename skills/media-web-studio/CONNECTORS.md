# CONNECTORS · 外部依赖配置说明

本文件只说明依赖是什么、配在哪，**不含任何凭据值**。

## oil-ui（设计判断）

- **python3 + Chrome/Edge**：真实截图评审脚本需要本机浏览器与 `sips`；`check_update.sh`/`check_update.py` 做上游版本检查，离线时自行降级不阻断。
- 上游 `oil-oil/oil-ui`（skills.sh 渠道）；升级重装会带回随包件 `oil-motion-effect`（该件 2026-12-13 已自库 `_archived/` 迁入本插件 `skills/oil-motion-effect/`，重装带回的副本不要在插件外另留一份）。

## oil-motion-effect（界面动效）

- **Node.js 22+ + 本机 Chrome/Chromium/Edge**：`scripts/motion_check.mjs` 动效体检脚本需要；不需要任何 Key。

## html-doc（HTML 交付物）

- **Node.js**：仅「data.json → 批量生成」的数据驱动页要跑 `assets/scripts/build.js`；静态模板直接填 HTML，不需要。
- **网络 CDN**：页面靠 CDN 取 Tailwind、Google Fonts、Vue 3、Chart.js，离线打开会掉样式与图表。

## web-github-upload（GitHub 回传）

- **已登录 GitHub 的浏览器**：依赖浏览器会话登录态注入 JS；本地 HTTP 被安全策略拦截或 gh CLI 不可用时才走这条路。
- 写操作（建/删文件）在 GitHub 侧他人可见，执行前逐次向用户确认。

## 不由插件提供的宿主能力

- 浏览器本体、GitHub 账号登录态均为机器/宿主级能力，插件只产出页面文件与操作指引。
