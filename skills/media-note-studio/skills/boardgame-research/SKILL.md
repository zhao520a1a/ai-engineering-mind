---
name: boardgame-research
name_en: Boardgame Research
name_zh: 桌游调研
description: Verifies boardgame rules and catalog facts, updates DingTalk catalog records, and fills missing authentic high-resolution box art. Use for boardgame research, catalog completion or collecting official box images; not creative covers, posts or table migrations.
description_en: Researches boardgames and updates catalog facts, introductions and missing authentic box art.
description_zh: 调研桌游、补全资料并入表，默认补缺失的官方高清盒图；用于“调研并更新素材库”“没有就新增”“补高清盒图”，不制作创意封面或帖子、不迁移表列。
argument-hint: <boardgame> [edition] [table URL] [research only | create if missing]
argument-hint-en: <boardgame> [edition] [table URL] [research only | create if missing]
argument-hint-zh: <桌游名称> [版本] [表格链接] [只调研／没有则新增]
user-invocable: true
version: 1.2.0
agent_created: true
---

# 桌游调研

默认资料核验＋缺失真实盒图。先判断交付，按下列最短分支加载，不让所有任务走完整流水线。

| 请求 | 加载与执行 |
|---|---|
| 只调研、不写表 | [research-evidence.md](references/research-evidence.md)；无表格需求不加载钉钉表格能力，已有同版资料先复用 |
| 调研并入库 | 调用当前宿主已配置的外部表格读写能力（如钉钉 AI 表格；由宿主提供或需用户预先授权配置），读 [writeback.md](references/writeback.md) 与 [field-mapping.md](references/field-mapping.md)；研究时读证据规范，缺图时先读 [box-art.md](references/box-art.md) 准备原图，之后才受控写入。表格能力未配置或返回“需要授权”时停止重试、告知用户先完成连接配置 |
| 只补真实盒图 | 读写入规范，先查目标附件；已有且未授权更换即停止，无须重查整套规则。缺图才读 [box-art.md](references/box-art.md) |
| 续作／已有本地资料 | [handoff.md](references/handoff.md)，仅补缺项；重新确认当前表状态，不重复已完成写入 |
| 程序算尺寸、哈希、回下载比对，或跑字段格式门禁 | [local-tools.md](references/local-tools.md)，只执行脚本，不读脚本实现 |

## 最小控制规则

1. 目标：用户本轮链接 → 当前已确认库 → [本机配置](references/workspace.json)。配置快照只作定位提示，每个新表格任务实时读fieldId/type/config；不恢复旧列或顺序。
2. 授权：“先看”不写；明确入库才写。用户须明确允许新增（如“没有就新增”）；否则零命中后问一次。已有授权不重复问，同名多版本/多记录先消歧。
3. 分工：标签表放参数、来源、真实盒图；简介表放资料简介。各表独立recordId；不改帖子、教学页、选定封面、生图记录，不自动加列或选项。
4. 证据：规则按对应官方版本，推荐与实测分开；不编数字或口碑，性价比一律不取价、不写金额（口径见 field-mapping）。身份/规则判断由AI完成，网址和哈希不手拼、不截短。
5. 成本：同任务目录/Schema只读一次并复用；错误、字段变化或profile变化使缓存作废。只让一个执行者操作表格；独立研究可并行，派发明确分工且只回关键证据/文件清单，不重复搜同一主题。
6. 失败：查询报错不是不存在；retryable=false停止自动尝试。写入/上传状态未知只读对账，不换参数重放。创建后真实ID回读、写前并发复查、附件回下载SHA验收均不可省。

## 交付

入库完成只报变更、版本、原图尺寸、已验/未验项和目标入口，不再次粘贴长资料。文件卡失败与表格失败分开；无新证据不重复尝试，不因卡片失败重做业务。

维护时静态推演 [行为用例](evals/evals.json)，运行本地工具测试；不向真实库写演示记录。仅排查字段历史时读 [旧结构快照](references/schema-snapshot.json)，正常任务不加载、不据此写入。
