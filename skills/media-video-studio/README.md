# 视频制作产线 · media-video-studio

本地插件，把「素材音视频 → 可进剪辑软件的成品件」收成一件：（转录入口在 util-studio 的 `media-transcriber`）→ 校对 SRT 进剪映 → 生成平台章节 → 本人音色合成口播配音 → 粗剪现成成片。

## 路由

四件技能实体在插件 `skills/` 内（**不要改名**，命令与交叉引用按现名路由）：

| 技能 | 产线环节 |
|---|---|
| `media-subtitle-proofread` | 音视频 → 校对过的 SRT，直接导入剪映 |
| `media-video-chapters` | 视频/音频/SRT → B站、YouTube 章节文本 |
| `media-voiceover` | 本人复刻音色合成整篇口播稿配音（百炼 CosyVoice） |
| `video-editor` | 粗剪现成 MP4/MOV/MKV：压缩停顿、剔除口误重讲与废案（外部件，GitHub `oil-oil/video-editor`） |

分工：只要文字稿 → `util-studio:media-transcriber`（2026-12-13 移出本插件）；字幕进剪映 → subtitle-proofread；投稿章节 → video-chapters；旁白配音 → voiceover；粗剪成片 → video-editor。字幕校对与章节都按绝对路径调用 transcriber 的转录入口（`util-studio/skills/media-transcriber/transcribe`）。

无 `commands/`：各环节由技能 `description` 直接触发即可；将来要加时对齐 media-note-studio 的薄路由模式。

## 会踩坏的不变量

- **`video-editor` 保留自己的 `.git` 与 `.venv`（723MB）**，两者均被本库 `.gitignore` 排除（`media-video-studio/skills/video-editor/`），不进库仓版本化。`git pull` 可跟上游更新，拉之前先看本地有没有未提交改动。
- **venv 按可执行文件相对定位**，随目录整体迁移不会断（`media-transcriber` 的实测随该技能 2026-12-13 迁至 util-studio，见其 README；`video-editor/.venv` Python 3.11.14 可执行）。
- 注册：`~/.qoder/plugins/installed_plugins_v2.json` 的 `plugins["media-video-studio@local"]`（installPath 直指本仓库目录，无 cache 副本）+ `~/.qoder/settings.json` 的 `enabledPlugins` 同名键 = true。`~/.qoder/skills/` 下**没有** media-* 软链——技能只经插件命名空间 `media-video-studio:*` 加载，避免同一技能出现两份逐字相同的描述。

## 不在包内

`website-promo-video`（官网宣传视频）是市场安装件、升级整体覆盖，且属另一条产线，打包进来等于冻结会腐烂的副本。`screen-studio-editor`、`oil-subtitle` 是 video-editor 边界说明里引用的其他宿主技能，不由本插件承载。百炼 API Key、剪映、ffmpeg 属宿主/机器级依赖，见 `CONNECTORS.md`。

## 校验

离线校验器 `validate_qoder_plugin.py --json` 通过；新开会话技能清单出现四个 `media-video-studio:*` 技能、无裸名重复项。校验器只查结构与清单一致性，不代表产线在真实会话里跑得通。
