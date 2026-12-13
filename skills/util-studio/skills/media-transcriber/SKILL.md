---
name: media-transcriber
description: 把小宇宙、喜马拉雅、小红书、抖音、B站的分享链接（或本地音视频文件）转成中文文字稿和字幕。当用户说「把这个链接转成文字」「转录这段播客/音频」「提取视频文案」「这期小宇宙讲了啥，给我文字稿」「生成字幕」「转文字稿」，或直接贴出上述平台的分享链接并想要文字内容时使用；即使用户没明说「转录」，只要意图是把音视频内容变成可读文本也应触发。完全免费、本地运行、无次数限制，优先保障小宇宙。
---

# 多媒体链接转文字稿

把一个分享链接（或本地音视频文件）转成文字稿 `.txt` + 带时间轴字幕 `.srt`，全程本地免费运行。

## 运行时位置（自包含技能）

脚本与虚拟环境就放在本技能目录内，与 SKILL.md 同级：`transcribe`（包装入口）、`transcribe.py`（主逻辑）、`.venv/`（faster-whisper 环境）、`.venv-funasr/`（FunASR 环境）。

- 两个引擎依赖互不兼容，各自一套 venv；`transcribe` 按 `--engine` 选解释器，默认 `.venv-funasr`。两者都已被 `.gitignore` 排除（192MB / 1.2GB），不进 git；换机器时按下方「重建环境」重建，脚本本身随仓库版本化。
- 默认通路缺环境时自动退回 faster-whisper 并打印提示；**显式写了 `--engine` 就不擅自换**，直接报错。
- 调用入口（本技能随 util-studio 插件维护，路径即插件内实体）：

```bash
~/Documents/Obsidian/ai-engineering-mind/skills/util-studio/skills/media-transcriber/transcribe "<链接或本地文件>" [选项]
```

包装脚本已内置好 `PATH` 和 HF 镜像环境变量，直接跑即可。

### 重建环境（换机 / venv 损坏时）

```bash
cd ~/Documents/Obsidian/ai-engineering-mind/skills/util-studio/skills/media-transcriber
uv tool install yt-dlp                     # 若 ~/.local/bin/yt-dlp 不存在
uv venv --python 3.11 --python-preference only-managed .venv-funasr   # 默认通路
uv pip install --python .venv-funasr/bin/python funasr torch torchaudio

uv venv --python 3.11 .venv                # 退回通路才需要
uv pip install --python .venv/bin/python faster-whisper
```

模型缓存另计，都在用户目录：默认通路走 `~/.cache/modelscope`（三件套 ~2.1GB），faster-whisper 走 `~/.cache/huggingface`（medium ~1.5GB，hf-mirror）。重建 venv 后首次转录会自动重新下载模型。

## 用法

```bash
# 基本：转一条链接，输出到指定目录
~/Documents/Obsidian/ai-engineering-mind/skills/util-studio/skills/media-transcriber/transcribe "https://www.xiaoyuzhoufm.com/episode/xxxx" --out ~/Desktop/transcripts

# 退回老通路（多语言 / 不想装第二套环境）
~/Documents/Obsidian/ai-engineering-mind/skills/util-studio/skills/media-transcriber/transcribe "<链接或本地文件>" --engine=whisper

# 常用选项
--engine funasr|whisper                   # 默认 funasr（中文带标点）
--model <名>                              # funasr: ModelScope 模型名，默认 paraformer-zh；whisper: tiny..large-v3，默认 medium
--lang zh|auto                            # 默认 zh；仅 --engine=whisper 生效，混杂或非中文传 auto
--out <目录>                              # 默认当前目录
--cookies <cookies.txt>                   # 抖音/小红书登录内容需要
```

模型选择经验：默认 `paraformer-zh` 只管中文；走 `--engine=whisper` 时想快出草稿用 `small`，日常用 `medium`，追求准确度（专有名词、口音）用 `large-v3`。首次用某模型会走下载（medium ~1.5GB），之后走本地缓存秒加载。

## 两条通路（498s 中文口播实测，Apple Silicon CPU）

同一段素材（羽毛球教学，含数拍口令）分别跑两条通路，串行、各自独占 CPU。「字幕条数/最长一段」是加自动拆条前后的对照：

| | paraformer-zh（默认） | faster-whisper medium |
|---|---|---|
| 总耗时 | 68s（含 12s 加载，推理 RTF 0.10） | 88s（RTF 0.18） |
| 中文标点 | 逐句带「，。？」 | 全无，纯空格分隔 |
| 术语听写 | → **踝关节** | → **怀关节** |
| 字幕条数/最长一段（加拆条前） | 72 条 / 36.2s | — |
| 字幕条数/最长一段（加拆条后） | **113 条 / 6.6s，0 段超阈值** | 150 条 / 9.3s，2 段超阈值 |
| 文字稿字数 | 657 字 | 730 字 |
| 模型来源 | ModelScope，实测 11MB/s 无限流 | hf-mirror（偶发 429） |

默认走新通路：它管中文，且自带中文标点，省掉事后补句读的功夫。要老通路就显式 `--engine=whisper`——它管多语言、不需要第二套环境。两通路产物都是同一格式的 srt+txt，但切条长短和内容不同（见上表），换通路等于换一份稿子，不是换个速度；新通路同一素材连跑三遍字节相同（已 md5 验证）。

## 自动拆条（仅默认通路）

默认通路只按句末标点分句，**句内不再切**，所以数拍、口令、背景音乐段这类「一句到底没有停顿标点」的素材会整段并成一条超长 cue（实测最长 36.2s）。处理办法是拿它自带的逐字时间戳，按**最大停顿**递归切开，直到每段都不超过 7s——这个阈值是按「一条字幕至少能读完」定的经验值，改 `MAX_CUE_SECONDS` 即可。

关键细节：逐字时间戳只覆盖实词，标点不带时间戳，所以 `len(时间戳) == len(文字) - 1` 全部成立（实测 72 条句条无一例外）。对齐不上就原样返回，不硬拆。

验证：这段素材 72 条 → 113 条，最长一段 36.2s → 6.6s，超阈值 0 段；文本逐字守恒；离线自检 11 项（含纯标点、无时间戳、句中标点等边界）见 `test_split.py`，0.06s 跑完、不联网不跑模型。

## 平台支持

| 平台 | 通路 | 注意 |
|---|---|---|
| 小宇宙 | 页面正则抽 `media.xyzcdn.net` 直链下载 | 无需登录，实测最稳 |
| B站 | yt-dlp 官方 extractor | 直接用 |
| 喜马拉雅 | yt-dlp 官方 extractor | 直接用 |
| 抖音 | yt-dlp 官方 extractor | 登录/部分内容需 `--cookies` |
| 小红书 | yt-dlp 官方 extractor | 登录内容需 `--cookies` |
| 本地文件 | 直接传路径 | 跳过下载，直接转录 |

## 执行要点

- **转录耗时**：本机实测 8 分钟素材约 88s（`--engine=whisper`）／68s（默认通路，含约 12s 加载）——比旧文档写的「接近音频时长 1 倍」快得多，那条是旧估计，已按本次实测修正。**超过 20 分钟素材仍走后台运行**，别在前台等；分段日志重定向到文件时会被缓冲，转录中看不到进度是正常的，结束时才刷出。
- **换默认通路要两条都验**：改完默认值后，除了跑默认通路，也要显式跑一遍 `--engine=whisper` 确认退回通路没被带坏（本轮两条都跑过同一段素材）。
- **产物命名**：下载类链接取 URL 尾段（如小宇宙 episode id），本地文件取文件名去扩展名；名字里的点属于名字本身，不会被当扩展名吃掉（`01.xx.40352352103.mp4` → 同前缀的 `.txt`/`.srt`，集号不丢）。不同素材批量转录不会互相覆盖，但同名本地文件（不同目录）仍会写到一起。
- **完成后**：把 `.txt` 开头几行贴给用户确认质量，并告知 txt/srt 的完整路径。

## 排障

- **连 huggingface 超时**：脚本已默认走 `HF_ENDPOINT=https://hf-mirror.com`，正常不用管。
- **429 Too Many Requests**：hf-mirror 是公共镜像、有全局配额，偶发限流，只影响 `--engine=whisper` 通路。脚本内置退避重试（whisper 5 次、默认通路 3 次，最长等 75 秒）；若仍失败，等 30–60 秒重跑即可（小模型通常已缓存不受影响）。
- **小宇宙解析失败**（提示没找到音频直链）：多半是页面结构变了，`resolve_xiaoyuzhou` 的正则需要更新；先手动打开 episode 页确认音频 URL 形态再改。
- **抖音/小红书报登录或取不到**：加 `--cookies cookies.txt`（浏览器导出对应站点 cookies）。
- **提示「缺少 .venv-funasr 环境」**：显式写了 `--engine=funasr` 才会走到这条，按「重建环境」补装第二套 venv；不写 `--engine` 时会自动退回 faster-whisper。
- **默认通路标点位置错**：实测把「我是小宋老师，有很多学员私信问我」切成「我是小宋，有很多学员私信问我」。标点不等于断句正确，仍走 `media-subtitle-proofread` 的二级校对清单，别直接当成品发。
