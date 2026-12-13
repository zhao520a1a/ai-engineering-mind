---
name: media-voiceover
description: 用自己的复刻音色把整篇口播稿一次性合成成可直接进剪辑软件的配音（mp3/wav），含参考干声切取、官方约束体检、音色创建与复用、长稿分段拼接、响度归一。当用户说「用我的声音念这段稿」「给这个视频/课件配音」「把我的声音克隆一个用来读口播稿」「录播课的旁白」「文字转我声音的音频」时使用；即便用户只给了一篇稿子加一句「配音用我的声音」，只要终点是一段成品旁白也应触发。不用于转录提取文字稿（归 media-transcriber）、字幕校对入剪映（归 media-subtitle-proofread）、视频章节（归 media-video-chapters）；不做本地离线合成，需要百炼 Key 与网络。
---

# 文稿转本人配音

把一篇中文口播稿变成一段用用户本人音色合成的旁白音频，产物可直接拖进剪映/必剪。走阿里云百炼的声音复刻 + 零样本合成，**只推理、不训练**，一次建音色长期复用。

## 运行时位置（自包含技能）

`cosy.py`（主 CLI，仅依赖标准库 + ffmpeg）、`test_cosy.py`（离线自证套，20 项断言）与本文件同级。

```bash
python3 ~/Documents/Obsidian/ai-engineering-mind/skills/media-video-studio/skills/media-voiceover/cosy.py <子命令> ...
```

凭据与音色状态都不写在技能目录里，避免换目录跑就找不到：

| 文件 | 内容 | 权限 |
|------|------|------|
| `~/.dashscope/api_key` | 百炼 API Key | 600 |
| `~/.dashscope/workspace_id` | 可选，业务空间专属域名；缺省走 `dashscope.aliyuncs.com` | 600 |
| `~/.dashscope/voice_state.json` | `voice_id` + 绑定的 `target_model` | 600 |

环境变量 `DASHSCOPE_API_KEY` 优先于文件。任何情况下都不把 Key 打印到对话或日志里。

## 工作流

### 0. 先看有没有现成音色

```bash
cat ~/.dashscope/voice_state.json          # 有 voice_id 就直奔第 3 步
python3 .../cosy.py voices                 # 列账户下全部音色与状态
```

音色缺失才走 1–2；已有音色**不要重复建**，账户音色上限 1000，且每次建都占一份额度。

### 1. 切一段参考干声

从已有录音（会议、Cap 录屏、口播素材）里切 10–20 秒连续、清晰、只有本人声音的段落：

```bash
python3 .../cosy.py sample --from <长音频> --start <秒> --dur 17 -o ref.wav
```

硬约束（超了接口直接拒）：≤60 秒、≤10MB、≥16kHz、WAV16/MP3/M4A；不能含背景音乐、他人声、长静音段。切完**先试听再上传**——脚本无法判断「这段是不是本人」。

### 2. 体检并建音色

```bash
python3 .../cosy.py check --audio ref.wav        # 独立体检
python3 .../cosy.py create --audio ref.wav        # 默认自动先跑 check
```

`create` 会轮询状态直到 `OK` 才写 `voice_state.json`；停在 `UNDEPLOYED` 通常是音频质量或合规问题，换一个片段重来。产物里的 `voice_id` 与 `--target-model`（默认 `cosyvoice-v3.5-plus`）**强绑定**：换合成模型必须用新模型重新建音色，不能拿旧 `voice_id` 直接试。

跳过体检只在你已经确认过音频合格时用 `--skip-check`。

### 3. 整篇合成

```bash
python3 .../cosy.py say --file 稿.txt -o 配音.mp3
```

- 稿子按句子边界切成 ≤300 字的段（次级标点其次，硬切最后，避免把数字/编号切成两半），逐段请求后拼接。
- 默认输出 mp3、24kHz，末尾统一 `loudnorm=I=-16:TP=-1.5` 归一到适合视频的电平；`--no-normalize` 关掉。
- 也可 `--file -` 从标准输入读，适合配合上一步转录稿。
- 调语速/音量/音高用 `--rate` `--volume` `--pitch`；`--seed` 固定可复现同一段的念法。

跑完会打印每段计费字符数、接口耗时与成品时长，直接把这几个数报给用户。

## 实测口径（用于事前告知，别照抄宣传话术）

- **计费按字符**，实测约为稿件长度的 1.75 倍（22 字稿件计费 42 字符）。给耗时/费用预估时按这个倍数算。
- **速度**：366 字稿件 → 2 段 → 56.4 秒音频，总墙钟 23 秒（约 2.7 倍实时）。长稿的主要开销在网络往返与下载，不在模型。
- **相似度**：主观听感达标；实测转录回读与稿件文本一致率 0.967，差异集中在 ASR 同音字选择（蹬/登、髋/宽），不是合成念错。
- 曾疑似的两处读错（「散」读成「洒」、「挥」读成「回」）经单句重合成复验均为误判，数字与单位（km/h → 千米每小时）读法正确。**遇到疑似念错，先单独合成那一句复听，再下结论。**

## 已知的坑

- `--format pcm` 且稿件超过一段会产出损坏文件（裸 pcm 无文件头无法拼接），脚本已直接拦下并报原因，多段请用 mp3/wav。
- 响度归一内部跑在 192kHz，不降采样会让 mp3 编码失败——脚本已在 `loudnorm` 后接 `aresample`，自己拼 ffmpeg 命令时别漏。
- 音频 URL 24 小时内有效，脚本每次都是现下现拼，不留半成品。
- 参考音频 16kHz 单声道是「能用」的下限，不是「好用」的目标；电平过低（平均 < −30 dBFS）先考虑 `--volume-normalization` 或重录，别指望模型救。

## 自证

改动 `cosy.py` 后跑离线套，桩替身覆盖 create/say 全路径，不需要真实 Key、不产生费用：

```bash
python3 ~/Documents/Obsidian/ai-engineering-mind/skills/media-video-studio/skills/media-voiceover/test_cosy.py
```

它会额外断言「真实 `voice_state.json` 未被改动」——自测不许碰生产配置。
