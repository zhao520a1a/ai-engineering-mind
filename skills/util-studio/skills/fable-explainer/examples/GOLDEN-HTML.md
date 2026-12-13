# HTML 金样说明 · loop-engineering-fable.html

**用途**：典藏完整寓言网页的参考标准。Agent 生成「详细寓言 + 图文并茂 HTML」时，**先读此文件的结构与 SVG 插画手法**，再按新概念改写内容。

**源文件**：`examples/loop-engineering-fable.html`（由工作区 `loop-engineering-fable.html` 纳入并做小白向微调）

---

## 为何选它作金样

| 维度 | 评价 |
|------|------|
| 叙事 | ✅ 7 章递进，每章一个问题 → 一个机制，符合寓言工程 |
| 配图 | ✅ 每章内联 SVG 场景插画 + Hero 动画齿轮，零外链图依赖 |
| 配色 | ✅ 羊皮纸 + 黄铜 + 靛夜揭示区，专业且有故事感 |
| 揭示 | ✅ 概念名仅在 `.reveal` 区块出现 |
| 对照 | ✅ 完整映射表 + 核心引语 |
| 技术 | ✅ 单文件、scroll 淡入、移动端断点 |
| 自包含 | ✅ 除 Google Fonts 外无外部资源 |

## 与技能默认的关系

| 模式 | 用哪个模板 | 阅读时长 |
|------|-----------|---------|
| **默认 Markdown 速懂** | `examples.md` 金标准 | 1–2 分钟 |
| **HTML 速懂** | `assets/page-template.html`（2–4 分镜卡） | 1–2 分钟 |
| **HTML 典藏完整寓言** | **本文件** `loop-engineering-fable.html` | 5–8 分钟 |

复杂概念（Loop Engineering、Raft、微服务全家桶）或用户明确要求「详细网页寓言」→ 走典藏模板。  
简单概念（Redis 缓存、OAuth）→ 禁止套 7 章，用速懂 HTML。

## 已做优化（相对原版）

1. `<title>` 去掉「Loop Engineering」，避免未读就剧透  
2. Hero / Reveal 英文眉题改为中文「一则关于」「原来如此」  
3. 滚动提示去掉 SCROLL  
4. 技术增补副标题改为「从故事到实践 · 可选阅读」（暗示小白可跳过）

## 仍可改进（生成新概念时注意）

1. **对照表「技术上的」列**：金样含英文术语（Agent、Worktrees…）；**小白 HTML 应改为大白话**，英文收进可选「进阶折叠区」  
2. **技术增补整段**：默认速懂技能到「带走一句」即止；典藏版可保留，但建议 `<details>` 折叠  
3. **章标题**：金样用 `Chapter I`；小白向可改为「第一章」  
4. **Google Fonts**：离线环境可能慢；可加 `system-ui` 前置 fallback（金样已部分有）  
5. **文件体积**：~1700 行；Agent 应**仿结构而非复制 CSS**，新概念按需精简章节（3–5 章 often enough）

## 结构清单（仿写时对照）

```
.hero          → 主视觉 SVG + 标题（不泄露概念）
.chapter × N   → 章头 + .illustration(SVG) + 正文 + blockquote
.divider       → 章节分隔
.reveal        → 概念名 + 映射表 + .core-quote
.tech-section  → 可选，小白模式可省略或折叠
.footer
<script>       → IntersectionObserver 淡入
```

## 配色 token（典藏系，与速懂靛蓝系不同）

| 变量 | 值 | 用途 |
|------|-----|------|
| `--paper` | `#f6efe1` | 页背景 |
| `--gold` / `--gold-light` | `#a07a2c` / `#c9a64a` | 强调、装饰 |
| `--ink` | `#2a241c` | 正文 |
| `--night-deep` | `#0a1428` | 揭示区背景 |
| `--rust` | `#8a3d22` | Strong 强调 |

速懂 HTML 仍用 `assets/page-template.html` 的靛蓝 token；典藏寓言用本金样的暖色工坊系。
