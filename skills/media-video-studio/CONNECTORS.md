# CONNECTORS · 外部依赖配置说明

本文件只说明依赖是什么、配在哪，**不含任何凭据值**。

## media-voiceover（配音合成）

- **百炼（DashScope）API Key**：CosyVoice 音色复刻与合成必需。Key 的存放位置与读取方式
  见 `skills/media-voiceover/SKILL.md`；缺失时技能自行报错并给出获取指引，不静默降级。
- **参考干声**：音色创建需要用户本人录音样本，由用户当轮提供，插件不预存任何人的声纹。

## media-transcriber（转录，已移出）

2026-12-13 迁至 util-studio 插件（`~/Documents/Obsidian/ai-engineering-mind/skills/util-studio/skills/media-transcriber/`）。依赖（yt-dlp、HF 镜像、平台 Cookie、双引擎 venv）见 `util-studio/CONNECTORS.md`。

## media-subtitle-proofread / media-video-chapters

- 转录环节跨插件调用 util-studio 的 `skills/media-transcriber/transcribe` 绝对路径入口，依赖同上，无额外配置。

## video-editor（粗剪）

- **ffmpeg**：系统级安装（`brew install ffmpeg`），粗剪与音频分析必需。
- **Python 3.11 venv**：随目录携带（`.venv`，723MB，不进 git）；换机后跑其 `setup.sh` 重建。
- 上游仓库 `github.com/oil-oil/video-editor`，更新在 `skills/video-editor/` 内 `git pull`。

## 不由插件提供的宿主能力

- 剪映（SRT 导入目的地）、浏览器登录态（平台链接抓取）均为机器/宿主级能力，
  插件只产出文件与指引。
