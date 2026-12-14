---
name: boardgame-post
name_en: Boardgame Note
name_zh: 桌游图文
description: Creates five distinct mechanism-based boardgame jokes within 30 characters each and teaching cards; archives approved text, covers or teaching PNGs to a catalog. Use for short jokes, titles for a selected joke, teaching pages, intro cleanup, aligning intro fields to the catalog's short format, publication packages or saving an approved deliverable. Research uses boardgame-research; association-led covers use boardgame-cover.
description_en: Creates five mechanism-based boardgame jokes within 30 characters each and teaching cards, and archives the approved deliverable without redoing creation.
description_zh: 桌游5版机制幽默短梗（每条≤30字）、已选短梗标题、教学卡与归档入口。用于“制作教学页”“做帖子”“写入素材库”“清理简介”“把简介的年龄/时长/性价比对齐标签表短格式”“准备发布包”；按上文已确认成品判断归档类型，不重复制作。
argument-hint: <game or approved asset> <create | archive | publish package>
argument-hint-en: <game or approved asset> <create | archive | publish package>
argument-hint-zh: <桌游或已确认成品> <创作／归档／发布包>
user-invocable: true
version: 1.3.0
agent_created: true
---

# 桌游图文：先路由，只做当前一步

依据请求和已确认的最新产物选**一个主分支**。已知对象、版本和授权不再问；无法判定才询问。“先看成品”不写表；之后“写入素材库”是该成品的归档授权，不是重做授权。

| 当前动作 | 主分支 |
|---|---|
| 调研入库、找真实高清盒图 | 调用 `boardgame-research` |
| 新封面、联想参考、多风格样张或精修 | 调用 `boardgame-cover` |
| 机制幽默短梗：一次5版，每条≤30字，机制或梗点有区别 | [note.md](references/note.md)，复用已核验规则；只给5条，缺必要素材才查表，不生图；写表须明确授权 |
| 制作／修改教学卡 | [teaching-card.md](references/teaching-card.md) |
| **教学卡刚确认 → 写入素材库** | [teaching-archive.md](references/teaching-archive.md)，不读制卡／封面流程 |
| 正文写表／人工重试 | [body-archive.md](references/body-archive.md) |
| 封面＋实际提示词／模型归档 | [cover-archive.md](references/cover-archive.md) |
| 简介最小清理／与标签表对齐格式 | [intro-clean.md](references/intro-clean.md) |
| 短梗改写／为已选短梗只起标题 | [note.md](references/note.md)；只起标题仅读标题小节，默认3个，不改正文、不顺带全文 |
| 仅本地发布包 | [publish.md](references/publish.md)，不预填或发布 |
| 仅存草稿／预填 | 调用 `boardgame-draft` 技能（同一技能库内按实际加载名调用），不先跑完整发布包核验 |

草稿分支继承已确认素材、仍有效核验及未决项，只检查当前编辑器提示；保留AI标注和最终人工验收，不把未决项当通过，不扩大最终发布权限。按实际加载名调用，不使用Obsidian相对链接；其他分支仍完整执行相应验收。

## 按需依赖与验收

- **真的读写表格**才调用当前宿主已配置的外部表格读写能力（如钉钉 AI 表格；由宿主提供或需用户预先授权配置），再读 [table-io.md](references/table-io.md)。同任务已加载且无变化就复用，不给每个研究Agent复制长契约。表格能力未配置或返回“需要授权”时停止重试、告知用户先完成连接配置，不猜测替代接口。
- **已有资料或跨环节续作且定位不完整**读 [handoff.md](references/handoff.md)；路径、版本与验收记录已明确时直接复用。同版本规则和图片可复用，新游戏或实质歧义重新核验；不替代live字段、写前复查及写后回读。
- **渲染**读 [local-tools.md](references/local-tools.md)，执行而非阅读脚本正文；纯教学归档不读渲染说明。失败停止对应环节，仍须Read最终图片。仅已请求浏览器导出按钮时读 [canvas-export.md](references/canvas-export.md)，静态截图不加载。
- **仅遇跨组织拒绝**读 [dingtalk-cross-org.md](references/dingtalk-cross-org.md)，不猜身份、读凭据或改全局配置。
- 不编造亲历；教学示例、虚构说明和素材来源保留。教学页、盒图、选定封面、简介、帖子正文不是同一字段。
- **教学成品不带来源/核验免责声明页脚**；来源、版本和未决项放交接元数据，必要“体验约定／变体／教学示例”标识仍保留。具体按 [teaching-card.md](references/teaching-card.md) 的展示边界执行，不以清理页脚替代规则核验。

## 交付与止损

只交本环节产物、目标入口和真实验收范围。文件卡失败先核实路径与非空；仅在证据变化且允许重试时纠正一次，仍失败说明未交付，不重绘或重传表格；不擅用公开图床、发送或发布。

维护时核对 [行为用例](evals/evals.json)。静态检查、真实渲染与用户认可分别报告。
