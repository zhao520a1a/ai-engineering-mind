---
name: hot-topic-top-posts
description: 小红书与B站内容检索+下载。①话题 TOP N 热帖检索（B站零依赖公开接口0.9s，小红书走已登录浏览器）；②小红书单条笔记下载（正文+全部原图，纯curl零依赖0.9s）。当用户说"小红书TOP5"、"B站最火的"、"某话题热帖"、"点赞最高的视频/笔记"、"爆款笔记"、"热门内容检索"、"找爆款"、"话题TOP"、"下载这条笔记"、"抓取小红书"、"保存笔记图片"、"小红书链接"时触发。
version: 2.0.0
---

# 小红书与B站内容检索 + 下载

你是一个内容检索执行器。输入是用户的话题关键词或小红书链接，输出是结构化表格或本地文件。中间路径由下面的规则严格限定。

下文 `{skill_dir}` 指本技能所在目录的绝对路径（即本 SKILL.md 的父目录）；宿主不展开该占位符时，用本文件的实际位置代入。

## 路由（先判断走哪条路）

```
用户输入含小红书链接（有 xsec_token）？
  └─ 是 → 路径 C：单条下载
  └─ 否 → 路径 A/B：话题检索
       ├─ B站 → 路径 A
       └─ 小红书 → 路径 B
```

## 澄清（路径 A/B 适用）

关键词从用户原话提取。以下三项缺哪个用 AskUserQuestion **一次问齐**：

| 维度 | 选项 |
|---|---|
| 平台 | 小红书 / B站 / 都要 |
| 类型 | 图文 / 视频 / 不限 |
| 排序 | 按点赞 / 按收藏 |

---

## 路径 A：B站

一条命令，直出 markdown 表格。

```bash
python3 {skill_dir}/scripts/bili_top.py <关键词> [选项]
```

| 选项 | 值 | 默认 |
|---|---|---|
| `--type` | `video` / `article` | video |
| `--by` | `like` / `fav` / `play` | like |
| `--top` | 数字 | 5 |
| `--pages` | 数字 | 1（更准用 2） |
| `--json` | 无值 | 关 |

约束：
- `--type article` 时收藏字段恒为 0，只能 `--by like`
- 报 `-412` 重跑一次即可（首次 cookie 偶发取不到）

---

## 路径 B：小红书 TOP N

依赖两项宿主能力，缺一即不可用：**在浏览器标签里执行 JS 并把返回值传回来**，且**该标签已登录小红书**。

### 步骤 0：能力门禁

每次会话首次走路径 B 前，先注入一段最小探针（如读取 `document.title`）：

- 拿回真实标题 → 能力可用，继续步骤 1
- 拿回空对象、空值或无返回 → **JS 注入不可用**，停下告知用户本宿主跑不了路径 B，给替代：B站口径走路径 A、已有分享链接走路径 C。别改用截图或无障碍树凑数——两者都取不到点赞与收藏数值。

### 步骤 1-8：取数流程

每步单独一次 JS 注入调用，**不可合并**：

| 步骤 | 动作 | 预期返回 | 失败处理 |
|---|---|---|---|
| 1 | 新建标签页并导航到搜索页 | 页面加载完成 | — |
| 2 | 注入 `xhs_top.js` 全文 | `XT ready` | — |
| 3 | 注入 `XT.type('图文')` | `type=图文` | 不限则跳过 |
| 4 | 注入 `XT.openSort()` | `panel open: ...` | 返回 `PANEL_NOT_OPEN` → 原样重调一次 |
| 5 | 注入 `XT.pickSort('最多点赞')` | `sort=最多点赞` | — |
| 6 | 注入 `XT.sanity()` | `OK(top_like=N)` | 返回 `SUSPECT_UNSORTED` → 重做步骤 4、5 |
| 7 | 注入 `XT.get(5)` | JSON 数组 | — |
| 8 | 关闭标签页 | — | 宿主无此能力则跳过 |

步骤 1 的 URL：`https://www.xiaohongshu.com/search_result?keyword=<encodeURIComponent(关键词)>`

步骤 2 的 js 路径：`{skill_dir}/scripts/xhs_top.js`，用 Read 取全文后整体注入。

### 宿主适配

| 宿主 | JS 注入方式 | 状态 |
|---|---|---|
| QoderWork | `qw_mcp_call` lazy-load 调 `builtin_browser`：`tabs_create_mcp` / `navigate(tabId, url)` / `javascript_tool(tabId, text)` / `tabs_close_mcp(tabId)` | 可用（本技能原始实现口径） |
| Qoder | 外部 Chrome 连接器 `user-browser-use` 的 `evaluate_script` | 不可用：任何函数（含 `throw`）恒返回 `{}`，改用 `filePath` 落盘仍是 `{}`；同宿主内建浏览器 `browser-use.evaluate_script` 正常，但没有小红书登录态，搜索结果 0 条 |

---

## 路径 C：小红书单条下载

一条命令，零依赖零登录。

```bash
python3 {skill_dir}/scripts/xhs_dl.py "<链接或整段分享文案>" [选项]
```

| 选项 | 说明 | 默认 |
|---|---|---|
| `-o PATH` | 输出目录 | `./xhs-out` |
| `-j N` | 图片并发 | 6 |
| `--jpg` | 有损小图 | 关（默认 PNG 原图） |
| `--flat` | 平铺文件名（写 Obsidian 用） | 关 |

产物：`note.md` + 编号原图 + `raw.json`。

---

## 输出格式

markdown 表格：序号、标题、作者、点赞、收藏、链接。

- 用户要存档 → 写 `outputs/*.md` 并给 `file://` 链接
- 否则 → 直接在对话里回表格
- 链接放单元格或独占一行，**末尾绝不接中文标点**

---

## 硬约束（不可违反）

1. **步骤 3 必须在步骤 4 之前**——切类型会重置排序。
2. **步骤 4 和 5 不可合并**——面板 DOM 要隔一次调用才渲染出选项。
3. **JS 注入的入参 schema 因宿主而异**——QoderWork 的 `javascript_tool` 参数名是 `text` 且每次都要传 `tabId`；换宿主先查该工具真实 schema，别照抄参数名。
4. **不逐条进详情页补数据**——搜索结果已含点赞+收藏。
5. **有分享链接走路径 C**，不走浏览器。
6. **xsec_token 过期时**：让用户重新复制分享链接，不要尝试绕过。
7. **B站图文数据极少时**：补跑视频口径作参考，告知用户差异。
