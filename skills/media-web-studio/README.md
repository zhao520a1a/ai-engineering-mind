# 网页制作产线 · media-web-studio

本地插件，把「设计判断 → 动效手感 → 页面交付 → 回传 GitHub」收成一件：UI/UX 方向探索与真实截图评审 → 界面动效设计与逐帧排查 → 自包含 HTML 报告/deck/卡片/海报/仪表盘 → 浏览器登录态批量上传 GitHub。

## 路由

四件技能实体在插件 `skills/` 内（**不要改名**，交叉引用按现名路由）：

| 技能 | 产线环节 |
|---|---|
| `oil-ui` | UI/UX 设计判断：设计方向探索、按需多版同屏对比 HTML、DESIGN.md 冲突检查、真实截图评审（上游 `oil-oil/oil-ui`，skills.sh 渠道件，已清洗） |
| `oil-motion-effect` | oil-ui 的配套动效件：界面动效的设计、实现与排查（原生 CSS 优先，脚本体检 + 逐帧截图看手感）；MIT 开源随包件，2026-12-13 自库 `_archived/` 迁入 |
| `html-doc` | 内容 → 自包含 HTML 交付物（Tailwind CDN + Google Fonts + Vue 3 + Chart.js）：报告、deck、社交卡片、海报、Web 原型与仪表盘 |
| `web-github-upload` | 本地 HTTP 被拦或 gh CLI 不可用时，借浏览器登录态在 GitHub 仓库批量创建/删除文件 |

分工：界面怎么长交给 oil-ui；动画与手感交给 oil-motion-effect；交付一个能直接打开的页面交给 html-doc；把产物回传 GitHub 交给 web-github-upload。

无 `commands/`：四件由技能 `description` 直接触发即可；将来要加时对齐 media-note-studio 的薄路由模式。

## 会踩坏的不变量

- 注册：`~/.qoder/plugins/installed_plugins_v2.json` 的 `plugins["media-web-studio@local"]`（installPath 直指本仓库目录，无 cache 副本）+ `~/.qoder/settings.json` 的 `enabledPlugins` 同名键 = true。`~/.qoder/skills/` 下**没有**这四件的软链——技能只经插件命名空间 `media-web-studio:*` 加载，避免同一技能出现两份逐字相同的描述。
- 千问办公（`~/.qwenworkcn/skills/`）不加载 Qoder 插件，`oil-ui` 与 `web-github-upload` 在该宿主保留软链入口，指向本插件 `skills/` 内实体（单一真值，不断链）。
- `xiaohongshu-note-studio` 的 media-editor agent 按裸名包外探测 `html-doc`，改名会断探测。
- **改插件名或首次注册要重启 Qoder**（清单是会话启动快照）。
- `oil-motion-effect` 于 2026-12-13 自库 `_archived/` 迁入本插件；升级或重装 oil-ui 时别在插件外再留一份副本，见 `CONNECTORS.md`。

## 不在包内

`human-core`（2026-12-13 迁入 media-note-studio）与 `fable-explainer`（同日迁入 util-studio）不由本插件承载，小红书产线其他包外件与 `find-skills`、`agent-browser` 等宿主级工具同理。

## 校验

新开会话技能清单出现四个 `media-web-studio:*` 技能、无裸名重复项；千问办公软链 `realpath` 解析到本插件目录。
