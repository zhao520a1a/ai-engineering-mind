---
name: content-comic-panels
description: 把口播稿/文章/脚本改编成粗糙钢笔速写风黑白多格漫画（1080×1440 竖版成套），AI 画线稿 + 确定性 SVG 排字合成。用户说"做成漫画""口播改漫画""多格黑白漫""大手贝风格""粗糙速写漫画"或给出脚本要求分格配图时使用；职场/大厂/打工人题材或续作《大厂生活》系列时另读系列配方 references/series/blackduck-workplace.md（角色 spec、示例图文、防幻觉条款、封面 A/B）。用户指出跨格角色/道具形象不一致、要求统一或"粘贴复制"时，务必读 references/consistency-paste.md 走像素粘贴复制（scripts/paste_part.py），不用 AI 重渲染替换。不用于彩色条漫、单张插画、视频分镜。
---

# content-comic-panels — 脚本 → 粗糙黑白多格漫画

产出一套 8 格左右、1080×1440 的黑白漫画：AI 生成粗糙钢笔速写线稿，`scripts/compositor.py` 确定性地画抖动边框、旁白框、气泡并排字，rsvg-convert 出成品 PNG。**画面文字全部由 SVG 排，AI 图里禁止出现文字**——这是整套管线可复用的根基。

## 系列配方层

引擎只管排字与边框；特定题材的角色 spec、版式语法、示例图文与防幻觉条款放在 `references/series/` 下，一个题材一个文件：

- [references/series/blackduck-workplace.md](references/series/blackduck-workplace.md) — 大厂职场黑鸭漫（《大厂生活十三格》）：黑鸭员工/中年主管角色 spec、多子帧 cap 语法、5 组「图→storyboard 真值→prompt 原文」对照、反幻觉黑名单、首图封面 A/B 配方、小红书打包口径。

做对应题材或续作时**先读配方再拆稿**；角色 spec 与防条款逐字复制进 prompt，不许凭记忆改写。样张在 `assets/samples/`（540 宽），全分辨率成品在仓库 episode 目录。

## 目录约定

每部作品一个 episode 目录：

```
<episode>/
  storyboard.json      # 唯一真值：分镜、台词、frames 布局
  assets/art_*.png     # normalize 后的线稿（含子帧 art_05a 等）
  assets/style_ref_rough.png   # 风格参考图（可从本 skill assets/ 复制）
  panels/panel_*.svg   # 合成中间产物
  panels/panel_*.png   # 成品
```

## 流程

1. **拆稿**：读用户脚本（只读，不改原文件），拆成 6–8 个 beat，每格一句旁白（≤13 字/行，见 wrap）、可选台词。写入 storyboard.json，schema 见 [references/storyboard-schema.md](references/storyboard-schema.md)。
2. **出图**：逐格生成线稿。首选 IFS 续聊画布；IFS 超时则回退 ImageGen 带风格参考图，prompt 模板与防泄漏条款见 [references/prompt-templates.md](references/prompt-templates.md)。重点信息格可拆多张子帧图（art_05a/b/c），简单 beat 一张草图带过。
3. **normalize**：`arch -x86_64 python3 scripts/normalize.py <episode> <src>=art_01 ...` 把近白背景压到 #F8F8F8。
4. **合成**：`python3 scripts/compositor.py <episode> [storyboard文件名]`（缺省 storyboard.json，样张可传 storyboard_sample.json）→ 逐格 `rsvg-convert -w 1080 -h 1440 panels/panel_XX.svg -o panels/panel_XX.png`。
5. **样张拍板（门禁，不可跳过）**：先只出 2–3 格覆盖版式边界（多子帧格、怒吼泡格、双人气泡格）拼 contact sheet 给用户拍板，认可后才量产全套。用户反馈"更粗糙/加吼句/一格多图"这类改法直接改 storyboard.json 与 prompt 后重跑。
6. **交付**：全套 panel PNG + contact 拼图 + 竖拼长图，逐格给 file:// 链接和版式说明。

## 跨格一致性（像素粘贴复制）

同一角色／道具在多格间形象漂移时，把基准格部件像素透视贴入目标格原线稿，不让 AI 重渲染替换——重渲染会重画结构（皮带／提手／扣具丢失），《背壳记》2026-11-19 两轮推翻实证。测量、随形掩膜、缝处理、边带清理与验收协议见 [references/consistency-paste.md](references/consistency-paste.md)；确定性执行用 `scripts/paste_part.py`，坐标测量用 `scripts/grid_overlay.py`。

## 硬约束（每条都踩过坑）

- **顺序不可换**：normalize 后必须重跑 compositor 再 rsvg-convert——SVG 在合成时把图 base64 内嵌，跳过 compositor 会出旧图。
- **rsvg-convert 只认 base64 data URI**，`href="file://..."` 会静默空白。compositor 已内嵌，别手改 SVG 引外链。
- **PIL 必须 `arch -x86_64 python3`**，且不能与 NumPy 同进程（本机架构坑）。
- **ImageGen 会复制参考图内容**（人物、分格、参考图里的文字），prompt 必须带防复制条款，见 references/prompt-templates.md。
- **IFS poll 常 timeout 而 create 成功**：不要重复 create；回退 ImageGen，或稍后对原 canvas-id/session-id 续 poll。
- **风格漂移**：每格 prompt 都要带完整 style_suffix（粗糙速写描述），并列出背景道具，禁止空背景。
- **跨格形象一致＝像素同源**：AI 重渲染保证不了结构同一；修正走 paste_part.py 粘贴复制，验收含跨格比对条与原尺寸／2× 缝亲验（references/consistency-paste.md）。

## 已知边界

- 字体 PingFang SC；加载失败改 Hiragino Sans GB W6（compositor 顶部 FONT 常量）。
- 台词分隔符是全角 `｜`；bubble_types 与分段一一对应，缺省 round。
- 旁白框固定左上、每行 13 字；超长旁白会撑高框体，拆稿时控制在 2 行内。
