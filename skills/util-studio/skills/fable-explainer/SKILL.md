---
name: fable-explainer
version: 0.1.0
description: 帮零基础小白用生活化小故事快速搞懂新技术概念——先读得懂，再知道叫什么。 触发后直接输出，不追问、不确认模式。默认 Markdown 速懂版（1–2 分钟读完），概念名只在结尾揭晓。 用户要网页/HTML/图文并茂/可视化/做成页面时，输出自包含 HTML 单页（活泼版式、形象配图、专业配色）。 触发：「X 是什么」「解释一下」「太抽象」「听不懂」「打个比方」「用故事讲」「通俗点」；粘贴概念名或文章链接。 即使用户未说「寓言」，只要意图是零基础快速建立直觉，就用本技能。 勿用于：API 文档、代码逐行讲解、面试深挖、用户明确要技术实现教程。
name_zh: 概念故事讲-新技术概念，1 分钟看懂
agent_created: true
---


# Fable Explainer · 小白速懂

**定位**：零基础 1–2 分钟搞懂「这是干嘛的、怎么 roughly 运作」。

**铁律：直接输出** — 触发后立即写内容，**禁止**先问「要不要寓言/网页/详细版」、**禁止**输出计划或提纲占位。仅当用户同时缺概念且缺格式、无法判断 Markdown 还是 HTML 时，才用一句话确认格式。

**核心手法**：生活小场景讲故事，**正文零术语**；结尾「原来如此」才点名概念。

---

## 输出格式选择

| 条件 | 格式 |
|------|------|
| 默认 / 未提网页 | **Markdown 速懂版** → 直接贴在回复里 |
| 「网页」「HTML」「图文并茂」「做成页面」「可视化呈现」 | **HTML 网页版** → 生成 `.html` 文件并告知路径 |
| 「简单打个比方」「一句话」 | **极简版** Markdown |
| 「详细寓言」「多章故事」 | **完整寓言** Markdown（≤5 短章）· 先读 [references/writing-methodology.md](references/writing-methodology.md) |
| 「A 和 B 啥区别」 | **对比版**（Markdown 或 HTML，随用户格式要求） |

---

## Markdown 速懂版（默认）

```markdown
# [不泄露概念的小标题]

[300–600 字。一人一事，大白话，零术语。]

---

## 原来如此：[概念名]

**一句话**：…

| 故事里 | 其实就是 | 为啥这样理解 |
|--------|---------|-------------|
| … | … | … |

**带走一句**：…
```

**规则**：一个场景 · 一个核心机制 · 对照表 3–5 行 · 「其实就是」列仍用大白话 · 术语只出现在「原来如此」区块。

动笔前内心三问（不输出）：解决啥麻烦？谁和谁怎么配合？用什么生活场景能演出来？

---

## HTML 网页版

用户要图文并茂时：**生成单个 `.html` 文件**，回复只给路径 + 一句摘要。

### 两档模板（自动选择，勿询问）

| 档位 | 条件 | 参考 |
|------|------|------|
| **速懂 HTML** | 默认网页；简单概念 | [assets/page-template.html](assets/page-template.html) · 2–4 分镜 |
| **典藏 HTML** | 「详细网页寓言」或多机制复杂概念 | [examples/loop-engineering-fable.html](examples/loop-engineering-fable.html) · 先读 [examples/GOLDEN-HTML.md](examples/GOLDEN-HTML.md) |

**配图**：速懂可用出图或简 SVG；典藏**仿金样每章内联 SVG 场景插画**（不依赖外链图）。

**小白 HTML 规则**（相对金样须简化）：
- 对照表用大白话，勿满屏英文术语
- 默认到「带走一句」；技术增补折叠或省略
- `<title>` 与 Hero 不泄露概念名

细节：[references/html-guide.md](references/html-guide.md)

---

## 选场景

| 想讲的事 | 生活场景 |
|---------|---------|
| 存取常用 | 小卖部后仓 |
| 多人一致 | 村委会投票 |
| 分工协作 | 餐厅出餐 |
| 排队限流 | 银行叫号 |
| 授权凭证 | 小区门禁卡 |
| 备份容错 | 重要文件多份存放 |

更多见 [references/allegory-catalog.md](references/allegory-catalog.md)。

---

## 完整寓言（仅用户明确要求时）

用户说「详细寓言」「多章故事」「写长一点」「完整版」时，切换到深度模式：

1. **先读** [references/writing-methodology.md](references/writing-methodology.md)（概念拆解五步法 + 叙事结构 + 反模式）
2. 按五步法拆解概念，再按渐进揭示结构组织章节
3. 控制在 4–5 短章，每章 150–250 字，章末一行斜体感悟
4. 结尾仍用「原来如此 + 对照表 + 带走一句」收束

**注意**：即使写详细寓言，正文仍零术语、对照表仍大白话。方法论只影响构思深度，不影响语言风格。

## 语言

中文大白话 · 短句短段 · 不假设懂编程 · 对照表继续大白话。

## 交付前自检

- [ ] **已直接输出**，无前置确认废话
- [ ] 正文零术语，概念名仅在「原来如此」
- [ ] 小白能复述「带走一句」
- [ ] HTML：单文件可开、有图、移动端不崩、路径已告知

## 反模式

| 别 | 要 |
|----|-----|
| 先问要不要讲故事 | 直接写 |
| 开篇「XX 是一种…」 | 先场景后揭示 |
| HTML 纯文字墙 | 分镜卡片 + 配图 |
| 默认 7 章长篇 | 默认速懂版 |
| 故事后堆 formal 定义 | 到「带走一句」止（HTML 同） |

## 范例

- Markdown 速懂：[examples.md](examples.md)
- HTML 速懂骨架：[assets/page-template.html](assets/page-template.html)
- **HTML 典藏金样**：[examples/loop-engineering-fable.html](examples/loop-engineering-fable.html) · [examples/GOLDEN-HTML.md](examples/GOLDEN-HTML.md)
- HTML 规范：[references/html-guide.md](references/html-guide.md)
- 深度写作方法论：[references/writing-methodology.md](references/writing-methodology.md)（详细寓言时参考）
