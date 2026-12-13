# CONNECTORS · 外部依赖配置说明

本文件只说明依赖是什么、配在哪，**不含任何凭据值**。

## media-transcriber（转录）

- **yt-dlp**：`uv tool install yt-dlp`，位于 `~/.local/bin`；包装脚本已内置 PATH。
- **HF 模型镜像**：脚本默认 `HF_ENDPOINT=https://hf-mirror.com`；模型缓存撞 429 属已知现象，重试即可。
- **平台 Cookie**：小红书/抖音等平台链接可能需要浏览器 Cookie，按 SKILL.md 指引当轮提供，不落盘进插件。
- 两套引擎 venv（`.venv`/`.venv-funasr`）随技能目录携带、不进 git，换机重建见该技能 SKILL.md。

## hot-topic-top-posts（热帖检索/笔记下载）

- **路径 A（B站 TOP N）与路径 C（单条笔记下载）**：纯 curl，零依赖零登录。
- **路径 B（小红书 TOP N）**：需「在已登录小红书的浏览器标签里执行 JS 并回传返回值」。宿主能力门禁见该技能 SKILL.md 实测表：Qoder 外部 Chrome 连接器 `evaluate_script` 恒返回 `{}` 不可用，内建浏览器无小红书登录态；未登录把页面交给用户登录一次，遇人机验证不绕过。

## hv-analysis（横纵分析研究）

- **WeasyPrint + markdown**：`scripts/md_to_pdf.py` 把终稿 Markdown 转排版 PDF，缺则 `pip install weasyprint markdown --break-system-packages`。
- 联网检索走宿主自身 WebSearch/WebFetch，无额外配置。

## MCP 声明的处置

`plugin.json` 不含 `mcpServers`：三件均不依赖 MCP server。将来分发给别人时让对方按上文自行装依赖，不要塞占位 `mcp.json`。
