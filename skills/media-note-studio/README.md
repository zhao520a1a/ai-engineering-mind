# 图文笔记产线 · media-note-studio

本地插件，把「素材 → 一条能发出去的图文笔记」收成一件，覆盖三条子产线：桌游图文（素材核验→梗文→封面→教学卡→归档入表）、羽毛球教练手绘笔记单页、脚本/文章→黑白多格漫画成套。作者自己制作，受众只用成品。

## 路由

七件技能实体在插件 `skills/` 内（**不要改名**：技能交叉引用、脚本路径与 xiaohongshu-note-studio agent 的裸名探测按现名路由）：

| 技能 | 产线环节 |
|---|---|
| `boardgame-post` | 桌游产线编排入口、机制梗短笑话、归档、简介清理 |
| `boardgame-cover` | 桌游盒图 → 联想检索 + 一体化二创 3:4 风格样张；选定后本地排标题标签 |
| `boardgame-research` | 桌游素材收集与规则核验，补全目录事实与官方高清盒图 |
| `boardgame-draft` | 把已确认的桌游图文经连接的浏览器预填进小红书草稿并标注 AI，只存草稿不发布（承接 `boardgame-post` 的「仅存草稿／预填」分支） |
| `badminton-coach-notes` | 动作参考底图 → 统一风格「教练手绘笔记」单页（双垫图重绘） |
| `content-comic-panels` | 口播稿/文章 → 粗糙钢笔速写风黑白多格漫画（AI 线稿 + SVG 排字合成） |
| `human-core` | 去 AI 味润色与有人味的写作（先破后立，5 维 50 分门禁，中英双语；跨产线通用件） |

分工：桌游四件按 `boardgame-post` 正文编排（`boardgame-draft` 只承接其中「仅存草稿／预填」的分支）；羽毛球与漫画是独立单件，与桌游共享「3:4 竖图 + 本地确定性排字」的手感但不互调；`human-core` 是产线通用件，2026-12-13 自库顶层平移入库（用户指示），被小红书产线 media-editor agent 按裸名包外探测。

无 `commands/`：七件由技能 `description` 直接触发即可。原 boardgame 8 个薄路由命令已于 2026-11-27 删除，备份在仓库 `.backup/20261127-boardgame-commands-removal/`；宿主按约定目录自动加载 `commands/`，只在清单里不声明拦不住——**不要再建这个目录**。

## 判据在哪

- **桌游生图契约**（联想搜索、一体化二创、真实盒面、独立样张、模型纪律与本地排字）：`skills/boardgame-cover/SKILL.md`。**输入门 P1–P3 与 H1–H7 验收清单、批量产线契约**（manifest schema、批审片单、委托信封、退出条件）：`PRODUCTION-LINE.md`。本文不复述，改判据只改那两处。
- **羽毛球风格不变量**：`skills/badminton-coach-notes` 正文与系列垫图锚点。
- **漫画分格与排字契约**：`skills/content-comic-panels` 正文（storyboard schema、prompt 模板、像素粘贴一致性）。
- **桌游产线 SOP 与未闭合项**：`~/Documents/Obsidian/creator-studio/20-项目/01-桌游笔记/outputs/boardgame-note-sop-20261001.md`（本机路径，不进公开仓）。

## 会踩坏的不变量

- 注册：`~/.qoder/plugins/installed_plugins_v2.json` 的 `plugins["media-note-studio@local"]`（installPath 直指本仓库目录）+ `~/.qoder/settings.json` 的 `enabledPlugins` 同名键 = true。boardgame 原有 `~/.qoder/plugins/cache/local/boardgame-note-studio/local` 软链兜底随旧插件一并移除，新插件无 cache 副本。`~/.qoder/skills/` 下**没有**这七件的软链——技能只经插件命名空间 `media-note-studio:*` 加载。
- **千问办公版是另一份外壳**：`~/.qwenworkcn/plugins-custom/boardgame-note-studio/`，其 `skills/` 四个软链指向本插件 `media-note-studio/skills/` 内实体（2026-12-13 随迁入重指向；`boardgame-draft` 同日由该外壳的本地实体迁入本插件后回指），外壳文件是彼此的副本。该宿主没有本地插件安装机制，能否加载未实证。
- `~/.qoder/skills-paused/` 下 boardgame-cover/post 两个暂停软链已重指向本插件实体。要回到用户级软链形态：`python3 ~/.qoder/skills/skill-manager-pro/scripts/pause-resume-skill.py --resume boardgame-post --paused-dir ~/.qoder/skills-paused`（cover 同理）。
- `content-comic-panels` 的 PIL 依赖 `arch -x86_64 python3`（本机 Rosetta 约束），且不能与 NumPy 同进程；venv 与脚本随目录整体迁移不受影响。

## 不在包内

生图能力（IFS / ImageGen）、`dingtalk:dingtalk-aitable`（读表）与浏览器（Ego Lite）属外部能力，见 `CONNECTORS.md`。素材、成图、表格数据一律留在项目 `outputs/` 与线上表格，插件只装方法论。`hooks/`、`rules/`、`agents/`、`mcp.json`、`canvases/` 没有对应文件，清单里也就不声明。

上游仓库：六件桌游/羽毛球/漫画技能无上游，非导入件，`plugin.json` 不写 `homepage` 与 `repository`。`human-core` 是渠道件（v0.3.0），入库时已清洗、无 `install_source` 残留；升级需手动覆盖。`assets/avatar.svg` 是本地手写 SVG，无授权问题。

## 校验

```bash
python3 ~/.qoder/plugins/cache/qoder-bundler/qoder-create-plugin/skills/create-plugin/scripts/validate_qoder_plugin.py \
  --json ~/Documents/Obsidian/ai-engineering-mind/skills/media-note-studio
```

新开会话技能清单应出现七个 `media-note-studio:*` 技能、无裸名重复项。校验器只查结构与清单一致性，不代表技能在真实会话里跑得通。

桌游子产线跑通状态（承接旧插件记录）：三技能加载已实证；2026-11-24《竹林之中》已跑通封面全链，产物在项目 `outputs/竹林之中-cover/`。**尚未跑通**：发布包的端到端验收、整篇图文的产线联跑。
