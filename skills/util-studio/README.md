# 素材检索与研究工具集 · util-studio

本地插件，把内容产线的**上游供给环节**收成一件：链接/音视频转文字稿 → 话题热帖检索与笔记下载 → 横纵分析深度研究报告 → 技术概念故事化讲解。四件互不依赖、各自独立触发，前三件共用「检索→落盘→结构化产出」的手感。

## 路由

四件技能实体在插件 `skills/` 内（**不要改名**：media-video-studio 与 xiaohongshu-note-studio 的交叉引用、脚本路径与 agent 探测都按现名路由）：

| 技能 | 环节 |
|---|---|
| `media-transcriber` | 分享链接/本地音视频 → 中文文字稿与 SRT（免费本地，funasr/whisper 双引擎） |
| `hot-topic-top-posts` | 小红书/B站话题 TOP N 热帖检索 + 单条笔记连图下载（纯 curl） |
| `hv-analysis` | 横纵分析法深度研究（纵轴生命史 + 横轴竞品对比）→ 排版 PDF 报告 |
| `fable-explainer` | 生活小故事把技术概念讲给零基础读者（正文零术语、结尾才点名概念），可选自包含 HTML 单页；2026-12-13 自库顶层迁入，渠道件沿用上游原名 |

## 会踩坏的不变量

- **media-transcriber 于 2026-12-13 从 media-video-studio 平移至此**，`media-subtitle-proofread` 与 `media-video-chapters` 仍按绝对路径调用其 `transcribe` 入口（已同步改为 `util-studio/skills/media-transcriber/transcribe`）。**移动本技能目录必须同步改那两处**。
- **venv 随目录整体迁移**：`.venv`（192MB）与 `.venv-funasr`（1.2GB）按可执行文件相对定位，换目录不断；两者由技能自带 `.gitignore` 排除，不进库仓，换机按 SKILL.md「重建环境」重建。
- **media-transcriber 保留裸名 `media-` 前缀**（跨插件引用与用户习惯按此名路由），是本插件里唯一的例外命名。
- 注册：`~/.qoder/plugins/installed_plugins_v2.json` 的 `plugins["util-studio@local"]`（installPath 直指本仓库目录）+ `~/.qoder/settings.json` 的 `enabledPlugins["util-studio@local"] = true`。**改注册要重启 Qoder**（清单是会话启动快照）。
- `~/.qoder/skills/` 下**没有**这四件的软链——技能只经插件命名空间 `util-studio:*` 加载（`fable-explainer` 2026-12-13 自库顶层迁入，原软链已删）。xiaohongshu-note-studio 的 media-editor agent 按裸名「包外探测」`hot-topic-top-posts`/`hv-analysis`/`fable-explainer`，现解析为 `util-studio:<名>`，**技能目录不可改名**。

## 校验

```bash
python3 ~/.qoder/plugins/cache/qoder-bundler/qoder-create-plugin/skills/create-plugin/scripts/validate_qoder_plugin.py \
  --json ~/Documents/Obsidian/ai-engineering-mind/skills/util-studio
```

新开会话技能清单应出现四个 `util-studio:*` 技能、无裸名重复项。

## 不在包内

外部依赖（yt-dlp、HF 镜像、WeasyPrint、浏览器登录态）见 `CONNECTORS.md`。上游仓库：`media-transcriber`/`hot-topic-top-posts`/`hv-analysis` 三件为本库自有件；`fable-explainer` 是渠道件，沿用上游原名，入库时已无 `install_source` 残留，升级需手动覆盖。`plugin.json` 不写 `homepage`/`repository`；`assets/avatar.svg` 本地手写 SVG。
