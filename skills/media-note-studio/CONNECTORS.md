# CONNECTORS · 外部依赖配置说明

本插件只装方法论，不自带外部能力。下面每一项都由宿主（Qoder）在用户级提供，插件清单里不重复声明——重复声明会造成两份配置各自漂移，且账号专属地址写进插件包既不安全也没用。

本文件不含任何密钥、token、签名 URL 或账号专属端点。

## 1. 钉钉 AI 表格（桌游读表 / 写回 / 归档）

**谁在用**：`boardgame-post`（梗文归档、简介清理）、`boardgame-research`（目录事实与盒图补全）。

**依赖形态**：`dingtalk` 插件里的 `dingtalk-aitable` 技能（命令前缀 `dws aitable`），或宿主已配置的「钉钉 AI 表格」MCP server（streamable-http）。本机已就绪（`~/.qoder/settings.json` 的 `mcpServers` 有账号专属钉钉网关地址，`dingtalk` 插件已启用）。新机器需自行配置：MCP 设置新增 streamable-http server，地址从钉钉开放平台自己的应用入口获取（账号绑定，不要抄别人的），或安装 `dingtalk` 插件按其 CONNECTORS 完成授权。

**执行契约**：按宿主当前写入确认规则执行，不跳过高风险确认；写入超时先回读再补缺，不盲目重试。

## 2. 生图（桌游封面 / 羽毛球笔记 / 漫画线稿）

**谁在用**：`boardgame-cover`（盒图联想二创）、`badminton-coach-notes`（双垫图重绘）、`content-comic-panels`（逐格线稿，首选 IFS 续聊画布）。

**依赖形态**：宿主当前可用的生图/图生图能力。走 IFS 时用 `if-studio-ai-canvas` 技能与其 CLI 流程，遵守该技能的实时模型清单、参考图上传、画布续作、轮询和下载约束；本插件不另维护一套 IFS 参数或密钥。

**边界**：不得静默改用别的模型；能力无法核实时只交付提示词并说明没有出图。桌游的盒图与小红书参考、羽毛球的动作垫图必须作为实际图片输入——本地路径写进提示词不等于已传入。羽毛球不做纯文生图（系列一致性依赖风格垫图）。IFS poll 常 timeout 而 create 成功，不要重复 create，回退 ImageGen 或对原 canvas-id 续 poll；ImageGen 会复制参考图内容，prompt 必须带防复制条款。

## 3. 浏览器（桌游联想选图 / 发布预填）

**谁在用**：`boardgame-cover`（小红书联想创作参考选图）、`boardgame-draft`（承接 `boardgame-post` 的「仅存草稿／预填」分支）。

**依赖形态**：Ego Lite（`ego-browser`）登录态浏览器，不是可打包的技能。小红书搜索与笔记原图取回需登录态，未登录把页面交给用户登录一次；遇人机验证不绕过。参考候选只取图文图与视频封面，不播放、不下载、不转录视频。浏览器不可用或参考记录不完整时，`boardgame-cover` 停止提交生图，说明缺口。已预填 ≠ 平台已保存；截图 ≠ 可继续编辑的交接页面。

## 4. 本机确定性脚本与运行时（漫画排字 / 桌游教学卡）

- **`content-comic-panels`**：`arch -x86_64 python3 scripts/normalize.py`（PIL 须 Rosetta，且不能与 NumPy 同进程）；`python3 scripts/compositor.py` + `rsvg-convert` 出 1080×1440 PNG；跨格一致性走 `scripts/paste_part.py` 像素粘贴。
- **`boardgame-post`**：`scripts/render-card.cjs`（Node）本地排教学卡。
- **`badminton-coach-notes`**：纯宿主生图 + 文字，无额外运行时。

## 5. MCP 声明的处置（已定：不声明）

`plugin.json` 里不含 `mcpServers`，钉钉依赖只写在本文件（2026-10-01 经用户确认，承自 boardgame-note-studio）。将来分发给别人时让对方按第 1 节自行配置，不要塞占位 `mcp.json`。
