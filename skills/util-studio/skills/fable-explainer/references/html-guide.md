# HTML 网页版规范

## 两档 HTML（必选对）

| 档位 | 何时用 | 模板 | 章节 |
|------|--------|------|------|
| **速懂 HTML** | 默认网页请求；简单概念 | [assets/page-template.html](../assets/page-template.html) | 2–4 分镜卡，600 字内 |
| **典藏 HTML** | 「详细网页寓言」；复杂多机制概念 | [examples/loop-engineering-fable.html](../examples/loop-engineering-fable.html) | 3–7 章 + SVG 插画 |

生成典藏页前 **先读** [examples/GOLDEN-HTML.md](../examples/GOLDEN-HTML.md) 与金样 HTML 的结构，仿写而非复制 1700 行 CSS。

---

## 速懂 HTML · 信息架构

```
Hero（小标题 + 主视觉）
  → Story Beats 2–4 卡（小图 + 短段）
  → Reveal（原来如此 + 一句话）
  → Mapping 卡片网格
  → 带走一句
```

完整规范见下文 Design Token（靛蓝系 `#4F46E5`）。

---

## 典藏 HTML · 信息架构（金样）

```
Hero（动画/主视觉 SVG，不泄露概念）
  → Chapter × N（.illustration 内联 SVG + 正文 + blockquote）
  → Reveal（概念名 + mapping-table + core-quote）
  → tech-section（可选，小白向应折叠或省略）
  → footer + scroll 淡入脚本
```

**金样亮点**（见 `loop-engineering-fable.html`）：
- 每章独立 SVG 场景插画（`.illust-scene`）
- 羊皮纸 + 黄铜配色（`--paper` / `--gold` / `--night-deep`）
- Hero 齿轮动画、章节首字下沉、对话气泡组件
- 对照用 `<table class="mapping-table">`（典藏版可接受；速懂版仍用卡片网格）

**小白适配规则**（相对金样须改）：
- 对照表「技术上的」列 → 改大白话「其实就是」
- 技术增补 → 省略或 `<details>` 折叠
- 章号 → 「第一章」而非 `Chapter I`
- `<title>` / Hero **不得**出现概念英文名

---

## 速懂 Design Token

| Token | 值 | 用途 |
|-------|-----|------|
| `--color-primary` | `#4F46E5` | 主色 |
| `--color-accent` | `#F59E0B` | 高亮 |
| `--color-bg` | `#F8FAFC` | 页背景 |
| `--color-success` | `#10B981` | 带走一句 |

字体：`"PingFang SC", "Noto Sans SC", system-ui, sans-serif`

## 典藏 Design Token（金样）

| Token | 值 |
|-------|-----|
| `--paper` | `#f6efe1` |
| `--gold-light` | `#c9a64a` |
| `--ink` | `#2a241c` |
| `--night-deep` | `#0a1428` |

---

## 配图

| 档位 | 做法 |
|------|------|
| 速懂 | GenerateImage base64 或简单 SVG |
| 典藏 | **优先内联 SVG 场景**（金样做法），每章一景 |

GenerateImage prompt（速懂）：
```
Flat vector illustration, [场景], indigo #4F46E5 and amber #F59E0B,
no text, no logos, Chinese daily life setting
```

---

## 交付

- 文件名：`fable-[概念].html`
- 单文件自包含；回复只给路径 + 一句摘要
- 典藏生成后对照 [examples/GOLDEN-HTML.md](../examples/GOLDEN-HTML.md) 自检

## HTML 自检

- [ ] 375px 无横向滚动
- [ ] Reveal 前正文无概念名
- [ ] 至少 1 处场景级视觉
- [ ] 档位选对（简单概念勿写 7 章）
- [ ] 小白能复述「带走一句」
