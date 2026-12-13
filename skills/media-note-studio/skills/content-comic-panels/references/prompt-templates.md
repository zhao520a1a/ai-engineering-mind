# 线稿 prompt 模板

## 通用结构

```
<场景与人物动作，Q版/夸张表情> + <背景道具清单> + <style_suffix> + <防文字/防复制条款>
```

style_suffix（每格必带，缺一格就漂一格）：

> 粗糙钢笔速写黑白漫画：墨线粗细不均、拐角线条出头overshoot、局部复线补笔与少量排线阴影；场景带完整环境道具（家具、盆栽、门窗斜线阴影、地板透视线等）；背景米白 #F8F8F8，墨色 #111；禁止空背景、禁止灰度色块、禁止彩色。

防文字条款（AI 图里出现文字会毁掉 SVG 排字层）：

> 画面中禁止出现任何文字、字母、数字、对话框、气泡。

## ImageGen 回退模板（带风格参考图）

```
images: [<episode>/assets/style_ref_rough.png]
size: 768x1024
name: art_XX（必填，缺了会报错）

prompt:
Use case: story-art
Input images: Image 1: 风格参考（只借笔触与粗糙度，不复制内容）
Primary request: <场景句>
Style/medium: <style_suffix>
Constraints: 严禁复制参考图里的人物、场景、分格分割、任何文字与气泡；
整幅仅一格单幅画面；画面中禁止出现任何文字、字母、数字、对话框。
```

**防泄漏是硬要求**：不带"严禁复制参考图内容"条款时，ImageGen 会连参考图的双格分割和图内中文一起照抄（已两次踩中）。

## 人数/道具收敛条款（按需追加）

- 双人对话格：`恰好两个人，禁止多余人物与办公椅`（曾生成 4 人+椅子）。
- 人机对话格：`恰好一个真人角色 + 屏幕里一个AI小人`（曾生成两个真人）。
- 子帧特写图：单独成句，如 `一幅画作特写：画框、画布笔触、挂墙阴影` + style_suffix + 防文字条款。

## IFS 续聊（首选通道）

```bash
ifs auth switch buc   # canvas 子命令前强制
ifs canvas run "<prompt>" --canvas-id <id> --session-id <sid> --create-only
ifs canvas poll --session-id <sid> --canvas-id <id> --timeout 600 --save-dir <episode>/assets
```

- create 成功但 poll timeout 是常态（状态接口不稳）：**不要重复 create**，稍后对同一对 id 续 poll，或直接回退 ImageGen。
- `--image` 多传只保留最后一张；参考图一次只给一张。
- 中文多文字页选 qwen-image-2.0；本管线图内无文字，默认模型即可。

## 渲染链（顺序固定）

```bash
arch -x86_64 python3 <skill>/scripts/normalize.py <episode> src1.png=art_01 src2.png=art_01b ...
python3 <skill>/scripts/compositor.py <episode>
for i in 01 02 ...; do rsvg-convert -w 1080 -h 1440 <episode>/panels/panel_$i.svg -o <episode>/panels/panel_$i.png; done
# contact sheet / 竖拼长图用 arch -x86_64 python3 + PIL
```
