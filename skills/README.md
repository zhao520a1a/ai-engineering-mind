# 个人技能库（skills）

本目录是自写 Skill 的**唯一源文件库**，技能实体只存在这里：产线技能放在所属插件的 `skills/` 内，经插件命名空间加载；零散技能放库顶层，`~/.qoder/skills/` 只放指向本库的软链接，不放实体副本。

**库位置**：本库是 `~/Documents/Obsidian/ai-engineering-mind/skills/`，即公开仓 `ai-engineering-mind` 的一个子目录，与 `notes/`、`prompts/` 同仓版本化；原独立本地仓的历史留档为裸仓 `~/Documents/Obsidian/.skills-git-archive-20261213`（`git clone` 该目录即可回滚）。**公开仓边界**：`xiaohongshu-note-studio/`、`media-video-studio/skills/video-editor/`、`personal-p9/`、`_archived/`、`.backup/` 与机器态（`.obsidian/`、`.venv*/`、`.idea/`）由 `.gitignore` 排除，只留本地、不推送；推送前另需脱敏个人标识与内部内容。

> **新建/迭代技能前先读下面的「分类与命名规范」，按规范取名再动手。**

## 命名规范

```
<领域前缀>-<结果名>    （kebab-case，全小写）
```

- **结果名**写产出物或结果，不写实现手段/语言/词表（`media-voiceover` ✅，`cosyvoice-tts-synthesis` ❌）。
- 两处名字必须一致：**目录名 = SKILL.md 的 `name:` 字段**；带软链的零散技能，软链接名也必须相同。
- 可不带前缀的两类：① 早于本约定入库、改名会打断跨插件探测与路径调用的研究检索件（`hot-topic-top-posts`、`hv-analysis`）；② 沿用上游原名的市场渠道通用件（`human-core`、`fable-explainer`）。逐件理由见「无前缀」一节。

| 前缀 | 领域 | 收什么 |
| --- | --- | --- |
| `media-` | 音视频媒体处理 | 转录、字幕、章节、配音、剪辑 |
| `content-` | 内容创作 | 漫画、图文、笔记等面向发布的创作产线 |
| `boardgame-` | 桌游 | 桌游图文创作、素材研究 |
| `badminton-` | 羽毛球 | 教练笔记等教学内容 |
| `skill-` | 技能工程（元技能） | 审查、优化、提取 Skill 本身 |
| `personal-` | 个人事务与个人角色 | 私人事务、思维角色类技能 |
| `web-` | Web 工具操作 | 借浏览器/网站完成的操作类技能 |

新增领域时在上表补一行再启用新前缀；不要给单个技能开一次性前缀。

## 硬性规则

1. 新建技能：源目录落本库，`~/.qoder/skills/` 只建软链接。**例外**：插件专属的产线技能实体直接放该插件 `skills/` 内（现行五例：util-studio、media-note-studio、media-video-studio、xiaohongshu-note-studio、media-web-studio），不另建顶层目录与软链。
2. 改名前必须先查引用面：技能间 description 交叉引用、软链接、插件注册、脚本内路径，全部同步改。
3. **插件内技能不可改名**：media-note-studio 七件（`boardgame-cover/post/research/draft`、`badminton-coach-notes`、`content-comic-panels`、`human-core`）、media-video-studio 四件（`media-subtitle-proofread`/`media-video-chapters`/`media-voiceover`/`video-editor`）、util-studio 四件（`media-transcriber` 被跨插件按绝对路径调用；`hot-topic-top-posts`/`hv-analysis`/`fable-explainer` 被 media-editor agent 按裸名探测）、`xiaohongshu-*` 六件（xiaohongshu-note-studio）、media-web-studio 四件（`oil-ui`/`oil-motion-effect`/`html-doc`/`web-github-upload`）的交叉引用、agent 路由表与脚本都按现名路由，改名会破坏插件。
4. 打包插件的两个理由，满足其一即可：分发给他人；**自用产线一件化**（同受众同生命周期，自包含免软链漂移）。本机五个插件都属后者，均无发布通路、纯本地自用。零散自用技能仍走「库顶层 + 软链」。
5. 渠道件（带 `install_source`／`x-source` 等上游元数据）默认在 `~/.qoder/skills/` 下保持实体、不入库，收录进插件时按清洗规则去掉注入物。`human-core`、`html-doc`、`fable-explainer` 三件是用户知情后的**明确覆盖**（跨产线共用的通用件），现分居 media-note-studio、media-web-studio、util-studio，入库时均已清洗；**不要改回库顶层 + 软链**，也不要照此例类推其他渠道件。

## 技能总表

### media- 音视频媒体处理（media-video-studio 视频产线）

实体在 `media-video-studio/skills/` 下（`video-editor` 为外部件，被本库 gitignore）。

| 技能 | 功能 | 典型触发 |
| --- | --- | --- |
| `media-subtitle-proofread` | 本地音视频 → 校对过的 SRT，可直接导入剪映 | 「给视频配字幕」「srt 有错别字」 |
| `media-video-chapters` | 视频/音频/SRT → B站、YouTube 章节文本 | 「给视频加章节」「生成B站章节」 |
| `media-voiceover` | 本人复刻音色把口播稿合成配音 mp3/wav（百炼 CosyVoice） | 「用我的声音念这段稿」「给视频配音」 |
| `video-editor` | 粗剪现成 MP4/MOV/MKV：压缩停顿、剔除口误重讲与废案 | 「自动粗剪」「压缩口播节奏」 |

`website-promo-video`（官网宣传视频）是市场安装件，留宿主目录不进插件。

### util-studio 素材检索与研究工具集

实体在 `util-studio/skills/` 下，技能只经插件命名空间加载，`~/.qoder/skills/` 下无软链。

| 技能 | 功能 | 典型触发 |
| --- | --- | --- |
| `media-transcriber` | 小宇宙/喜马拉雅/小红书/抖音/B站链接或本地音视频 → 中文文字稿和字幕（免费本地） | 「把这个链接转成文字」「转录这期播客」 |
| `hot-topic-top-posts` | 小红书/B站话题 TOP N 热帖检索 + 单条笔记连图下载（纯 curl） | 「小红书TOP5」「下载这条笔记」 |
| `hv-analysis` | 横纵分析法深度研究（纵轴生命史 + 横轴竞品对比）→ 排版 PDF 报告 | 「横纵分析」「竞品分析」 |
| `fable-explainer` | 生活小故事把技术概念讲给零基础读者，正文零术语、结尾才点名概念；可选自包含 HTML 单页（渠道件沿用原名，被 media-editor agent 按裸名探测） | 「XX 是什么，打个比方」 |

### media-web-studio 网页制作产线

实体在 `media-web-studio/skills/` 下，技能只经插件命名空间加载，`~/.qoder/skills/` 下无软链。

| 技能 | 功能 | 典型触发 |
| --- | --- | --- |
| `oil-ui` | UI/UX 设计判断：设计方向探索、多版同屏对比页、DESIGN.md 冲突检查、真实截图评审 | 「设计一下这个页面」「评审这个界面」 |
| `oil-motion-effect` | oil-ui 的配套动效件：界面动效的设计、实现与排查，脚本体检 + 逐帧截图看手感（MIT 开源随包件） | 「优化动效手感」「排查动效卡顿」 |
| `html-doc` | 自包含 HTML 页（Tailwind CDN + Vue 3 + Chart.js）：报告/deck/卡片/海报/仪表盘 | 「做成一份 HTML 报告」「出个 deck」 |
| `web-github-upload` | 浏览器 JS 注入在 GitHub 仓库批量创建/删除文件（gh CLI 不可用时） | 「用浏览器传文件到 GitHub」 |

`oil-ui` 与 `web-github-upload` 在千问办公（`~/.qwenworkcn/skills/`）另留软链，指向插件内实体（该宿主不加载 Qoder 插件）。

### skill- / personal- 元技能与个人角色

| 技能 | 功能 | 典型触发 | 挂载 |
| --- | --- | --- | --- |
| `skill-refiner` | 审查、精简、重构已有 Skill（先调研展示 diff，确认后改） | 「审查 skill」「精炼 skill」 | qoder |
| `skill-workflow-optimizer` | 把 Skill 里的机械步骤封装为确定性脚本，降耗时省 token | 「优化 skill」「skill 太慢」 | qoder |
| `personal-p9` | 让自己像 P9 一样思考和行动（仅显式调用） | `/personal-p9` | qoder（**被 gitignore，只留本地不入库**） |

### boardgame- 桌游 + badminton- 羽毛球 + content- 漫画（media-note-studio 图文笔记产线）

实体在 `media-note-studio/skills/` 下，技能只经插件命名空间加载，`~/.qoder/skills/` 下无软链。

| 技能 | 功能 | 典型触发 |
| --- | --- | --- |
| `boardgame-cover` | 盒图联想检索 + 一体化二创多张独立 3:4 样张，选定后本地排标题标签 | 「盒子照片变可爱小人封面」 |
| `boardgame-post` | 机制梗短笑话（30 字内×5）+ 教学卡，成品归档入表 | 「出几个桌游梗」「做教学卡」 |
| `boardgame-research` | 桌游素材收集与规则核验，补全目录事实与官方高清盒图 | 「调研并更新素材库」「补高清盒图」 |
| `boardgame-draft` | 把已确认的桌游图文经连接的浏览器预填进小红书草稿并标注 AI，只存草稿不发布 | 「存小红书草稿」「预填小红书」 |
| `badminton-coach-notes` | 参考底图 → 统一风格「教练手绘笔记」单页（牛皮纸竖版四色限定） | 「做一张反手挑球笔记」 |
| `content-comic-panels` | 口播稿/文章 → 粗糙钢笔速写风黑白多格漫画（1080×1440 成套） | 「做成漫画」「口播改漫画」 |
| `human-core` | 去 AI 味润色：先破后立，5 维 50 分门禁（渠道件沿用原名，跨产线通用） | 「去掉AI味」「这段话太机器了」 |

### 无前缀

无前缀技能已全部迁入插件，库顶层不再有实体。`human-core`、`fable-explainer` 两件渠道件曾在 `media-xiaohongshu-note`（现 `xiaohongshu-note-studio`）包内，移出判据是「非小红书专属，与插件名不符」。**不要给这两件补前缀改名**：xiaohongshu-note-studio 的 agent 正文按裸名做「包外探测」路由，改名会让探测落空；探测现解析为 `media-note-studio:human-core`、`util-studio:fable-explainer`。自有件 `hot-topic-top-posts`、`hv-analysis` 同理，裸名探测解析为 `util-studio:<名>`。

`oil-ui` 是 skills.sh 渠道件（`oil-oil/oil-ui@oil-ui`），现居 media-web-studio：Qoder 经插件加载，千问办公经软链指向插件内实体。升级前的 v0.32.0 实体备份在 `~/.qoder/skills-paused/oil-ui-v0.32.0`（已改名，不与活跃名相撞）。上游随包的 `oil-motion-effect` 是该插件第四件技能（oil-ui 自带 README 仍按上游布局称其「已含」）；升级或重装 oil-ui 会带回它的另一份副本，别在插件外另留。

## 特殊目录

| 目录 | 说明 |
| --- | --- |
| `media-note-studio/` | 本地插件（图文笔记产线）。七件实体在其 `skills/` 内（`boardgame-cover`、`boardgame-post`、`boardgame-research`、`boardgame-draft`、`badminton-coach-notes`、`content-comic-panels`、`human-core`），与库同仓版本化；`~/.qoder/skills/` 下无软链。旧 boardgame-note-studio 插件已解散，外壳快照在 `.backup/20261213-boardgame-plugin-merge/`；千问办公 `~/.qwenworkcn/plugins-custom/boardgame-note-studio/skills/` 四软链与 `~/.qoder/skills-paused/` 两软链指向本插件实体 |
| `media-video-studio/` | 本地插件（视频产线）。三件 media-* 实体在其 `skills/` 内，`video-editor` 是外部件（自带 .git 与 .venv，被本库 gitignore）；`~/.qoder/skills/` 下无 media-* 软链 |
| `xiaohongshu-note-studio/` | 本地插件（小红书笔记创作 + 自媒体小编 agent）。**独立 git 仓库、被本库 gitignore**，无发布通路。包内 6 件全为 `xiaohongshu-*`，移出的包外件由插件 agent 按裸名探测 |
| `util-studio/` | 本地插件（素材检索与研究工具集）。四件实体在其 `skills/` 内，与库同仓版本化；`~/.qoder/skills/` 下无软链 |
| `media-web-studio/` | 本地插件（网页制作产线）。`oil-ui`/`oil-motion-effect`/`html-doc`/`web-github-upload` 四件实体在其 `skills/` 内，与库同仓版本化；`~/.qoder/skills/` 下无软链，千问办公侧 `oil-ui`、`web-github-upload` 软链指向插件实体 |
| `.backup/` | 历史实验与变更前快照（**被 gitignore，只留本地不入库**）：flickr-cc、art-lettering、xhs-quote、extractor 英文草稿、`20261127-boardgame-commands-removal`（commands 删除前）、`20261213-skill-cleanup`（技能库清理前基线）、`20261213-boardgame-plugin-merge`（boardgame 插件解散前的外壳副本）、`20261213-library-relocation`（技能库搬迁前的宿主配置与规则原件、creator-studio 脚本原件、过期规则副本）、`20261213-stale-reference-fix`（旧引用修复前的命令、cron 与 README 原件）、`20261213-skill-moves`（三件技能迁入插件前的 README、清单与规则原件）、`20261213-readme-refresh`（两个 README 精简前的原件）、`20261213-pre-sync-sanitize`（同步远程前脱敏改动的原件）、`20261213-cron-cleanup`（删除已停用「每日同步得到笔记提醒」前的完整定义）、`20261213-personal-kb-upkeep-removal`（该技能删除前的六件文件原件，以及 know-how 侧引用改写前的命令与 README、每周提醒 cron 定义） |
| `_archived/` | 已归档技能（**被 gitignore，只留本地**）：`web-design-extract`（未挂载，与在用的 `firecrawl-website-design-clone` 重叠） |

五个插件的注册都是同一套：`~/.qoder/plugins/installed_plugins_v2.json` 的 `plugins["<name>@local"]`（installPath 直指本库目录）+ `~/.qoder/settings.json` 的 `enabledPlugins["<name>@local"] = true`。**条目值必须是单元素数组** `[{displayName, installPath, installedAt, scope, version}]`；写成裸对象会被宿主判 `V2_INVALID` 整条丢弃（证据在 run 日志的 `[InstalledPlugins]` 警告行），该插件技能一件都不加载，而 `qodercli plugins validate` 照样全绿。xiaohongshu-note-studio 另有 `~/.qoder/plugins/cache/local/<name>/local` 软链兜底，media-video-studio、media-web-studio、media-note-studio 与 util-studio 没有 cache 副本。**改插件名或首次注册要重启 Qoder**（清单是会话启动快照）。

仓库行尾：`core.autocrlf=input`，当前工作树无 CRLF 文件，无需 `.gitattributes`。

## 已知问题

- **暂停区与活跃区有九处同名不同内容**：活跃侧九件（`~/.qoder/skills/` 下的 social-media-competitive-analysis、ocr-skill、notion-infographic、drafter-diagram、baoyu-article-illustrator、baoyu-xhs-images，加本库的 human-core〔现居 media-note-studio/skills〕、html-doc〔现居 media-web-studio/skills〕与 hv-analysis〔现居 util-studio/skills〕）在 `~/.qoder/skills-paused/` 下各有一份**未清洗**旧副本（仍带 `install_source`／`skill_id`／`package.json` 等渠道注入物），内容逐件不同。暂停区不被加载，当前不构成双实体；但**从暂停区恢复任何一件都会与活跃区撞名**，恢复前先决定留哪一边。
- **发现同名双实体或软链指向漂移，先停下说明，不静默覆盖任何一侧。**
- **两条悬空的软链**：`~/.qwenworkcn/skills/p9` 指向库内不存在的 `p9`（库内实为 `personal-p9`）；`~/.qoder/skills-paused/hv-analysis/hv-analysis` 指向库顶层 `hv-analysis`（该件已移入 `util-studio/skills/`）。两者均未被加载，修复需先决定留哪一边。
