#!/usr/bin/env python3
"""百炼声音复刻 + 长稿批量合成 CLI。

只依赖标准库与 ffmpeg：
  cosy.py sample   --from <长音频> --start <秒> --dur <秒> -o ref.wav
  cosy.py check    --audio ref.wav
  cosy.py create   --audio ref.wav [--target-model ...] [--prefix ...]
  cosy.py voices
  cosy.py say      --file 稿.txt -o out.mp3 [--voice <voice_id>]
  cosy.py delete   --voice <voice_id>

凭据：~/.dashscope/api_key（或环境变量 DASHSCOPE_API_KEY）；
可选 ~/.dashscope/workspace_id 指定业务空间专属域名，缺省走 dashscope.aliyuncs.com。
已建音色记在 ~/.dashscope/voice_state.json，也可用 --voice 显式指定。
"""

import argparse
import base64
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from types import SimpleNamespace

ENROLL_MODEL = "voice-enrollment"
DEFAULT_TARGET_MODEL = "cosyvoice-v3.5-plus"
DEFAULT_PREFIX = "voice"
MAX_CHUNK_CHARS = 300
SENTENCE_END = "。！？!?；;…"


class ApiError(RuntimeError):
    pass


CRED_DIR = os.path.expanduser("~/.dashscope")
# 音色与账户绑定，不随工作目录变化，故与凭据放在一起
STATE_FILE = os.path.join(CRED_DIR, "voice_state.json")


def read_secret(name):
    path = os.path.join(CRED_DIR, name)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            return fh.readline().strip()
    return None


def endpoint(path):
    key = os.environ.get("DASHSCOPE_API_KEY") or read_secret("api_key")
    ws = os.environ.get("DASHSCOPE_WORKSPACE_ID") or read_secret("workspace_id")
    region = os.environ.get("DASHSCOPE_REGION", "cn-beijing")
    if not key:
        sys.exit("缺 API Key：mkdir -p ~/.dashscope && echo 'sk-xxx' > ~/.dashscope/api_key && chmod 600 ~/.dashscope/api_key")
    host = f"https://{ws}.{region}.maas.aliyuncs.com" if ws else "https://dashscope.aliyuncs.com"
    return f"{host}/api/v1/services/{path}", key


def post(path, body, timeout=120):
    url, key = endpoint(path)
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    started = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")
        raise ApiError(f"HTTP {exc.code} {detail[:800]}") from exc
    except urllib.error.URLError as exc:
        raise ApiError(f"网络失败：{exc.reason}") from exc
    if payload.get("code"):
        raise ApiError(f"{payload['code']}: {payload.get('message')}")
    return payload, time.time() - started


def data_uri(path):
    with open(path, "rb") as fh:
        raw = fh.read()
    mime = {".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4"}.get(
        os.path.splitext(path)[1].lower()
    )
    if mime is None:
        sys.exit("参考音频仅支持 wav / mp3 / m4a")
    if len(raw) > 10 * 1024 * 1024:
        sys.exit("参考音频超过 10MB，请缩短时长或降采样")
    return f"data:{mime};base64,{base64.b64encode(raw).decode()}"


def load_state():
    if os.path.exists(STATE_FILE):
        with open(STATE_FILE, encoding="utf-8") as fh:
            return json.load(fh)
    return {}


def save_state(state):
    os.makedirs(CRED_DIR, exist_ok=True)
    with open(STATE_FILE, "w", encoding="utf-8") as fh:
        json.dump(state, fh, ensure_ascii=False, indent=2)
    os.chmod(STATE_FILE, 0o600)


def run(cmd):
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        sys.exit(f"命令失败：{' '.join(cmd)}\n{proc.stderr[-800:]}")
    return proc.stdout + proc.stderr


def cmd_sample(args):
    run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-ss", str(args.start), "-t", str(args.dur), "-i", args.source,
        "-ac", "1", "-ar", "16000", "-sample_fmt", "s16", args.output,
    ])
    text = run([
        "ffprobe", "-v", "error", "-show_entries", "format=duration,size",
        "-of", "default=noprint_wrappers=1", args.output,
    ])
    print(f"已切出参考音频 {args.output}\n{text.strip()}")
    print("上传前请先试听，确认无背景音乐、无他人声、无长静音")


def cmd_check(args):
    info = run([
        "ffprobe", "-v", "error", "-select_streams", "a:0",
        "-show_entries", "stream=sample_rate,channels:format=duration,size",
        "-of", "json", args.audio,
    ])
    fmt = json.loads(info)
    stream = fmt["streams"][0]
    sr, ch = int(stream["sample_rate"]), int(stream["channels"])
    dur, size = float(fmt["format"]["duration"]), int(fmt["format"]["size"])

    stats = run(["ffmpeg", "-hide_banner", "-nostats", "-i", args.audio,
                 "-af", "volumedetect", "-f", "null", "-"])
    mean = _grep_db(stats, "mean_volume")
    peak = _grep_db(stats, "max_volume")

    sil = run(["ffmpeg", "-hide_banner", "-nostats", "-i", args.audio,
               "-af", f"silencedetect=noise={args.silence_db}dB:d=0.4", "-f", "null", "-"])
    silent = sum(float(x) for x in re.findall(r"silence_duration: ([\d.]+)", sil))
    ratio = silent / dur if dur else 0.0

    print(f"{os.path.basename(args.audio)}：{dur:.1f}s / {sr}Hz / {ch}ch / {size / 1024:.0f}KB")
    print(f"  平均电平 {mean} dBFS，峰值 {peak} dBFS，静音占比 {ratio:.0%}")

    problems = []
    if sr < 16000:
        problems.append("采样率低于 16kHz，建议重采样")
    if dur > 60:
        problems.append("超过 60 秒硬上限")
    if size > 10 * 1024 * 1024:
        problems.append("超过 10MB 硬上限")
    if dur < 10:
        problems.append("不足 10 秒，音色相似度会打折")
    if not (10 <= dur <= 20):
        problems.append(f"时长 {dur:.1f}s 不在推荐的 10–20 秒区间")
    if peak is not None and peak > -0.5:
        problems.append("峰值接近满刻度，可能削波")
    if mean is not None and mean < -30:
        problems.append("平均电平过低，建议加 --volume-normalization 或重录")
    if ratio > 0.4:
        problems.append("静音占比过高，可能含非口播段落，建议重切")
    if ch > 1:
        problems.append("非单声道，建议转 mono")

    for p in problems:
        print(f"  ! {p}")
    print("  结论：" + ("可以送 create_voice" if not problems else "先修正上面各项"))
    if problems and any("硬上限" in p or "16kHz" in p for p in problems):
        sys.exit(1)


def _grep_db(text, key):
    m = re.search(rf"{key}: (-?[\d.]+) dB", text)
    return float(m.group(1)) if m else None


def cmd_create(args):
    if not args.skip_check:
        cmd_check(SimpleNamespace(audio=args.audio, silence_db=-32.0))
    body = {
        "model": ENROLL_MODEL,
        "input": {
            "action": "create_voice",
            "target_model": args.target_model,
            "prefix": args.prefix,
            "audio": data_uri(args.audio),
        },
    }
    if args.volume_normalization:
        body["input"]["enable_volume_normalization"] = True
    payload, elapsed = post("audio/tts/customization", body)
    output = payload.get("output", {})
    voice_id = output.get("voice_id")
    if not voice_id:
        sys.exit(f"未返回 voice_id，原始响应：{json.dumps(payload, ensure_ascii=False)[:800]}")
    print(f"create_voice 用时 {elapsed:.1f}s，voice_id={voice_id}")

    deadline = time.time() + args.wait
    delay = 2
    status = output.get("status", "DEPLOYING")
    while status == "DEPLOYING" and time.time() < deadline:
        time.sleep(delay)
        detail, _ = post("audio/tts/customization", {
            "model": ENROLL_MODEL,
            "input": {"action": "query_voice", "voice_id": voice_id},
        })
        status = detail.get("output", {}).get("status", "DEPLOYING")
        print(f"  status={status}")
        delay = min(delay * 2, 8)

    if status != "OK":
        sys.exit(f"音色状态为 {status}，不可用（UNDEPLOYED 通常是音频质量或合规问题）")

    state = load_state()
    state.update({"voice_id": voice_id, "target_model": args.target_model})
    save_state(state)
    print(f"音色就绪，已写入 {STATE_FILE}")


def cmd_voices(args):
    payload, _ = post("audio/tts/customization", {
        "model": ENROLL_MODEL,
        "input": {"action": "list_voice", "page_size": args.limit},
    })
    for item in payload.get("output", {}).get("voice_list", []):
        print(f"{item.get('status', '?'):12} {item.get('voice_id')}  {item.get('gmt_create', '')}")


def cmd_delete(args):
    post("audio/tts/customization", {
        "model": ENROLL_MODEL,
        "input": {"action": "delete_voice", "voice_id": args.voice},
    })
    print(f"已删除 {args.voice}")


def split_chunks(text, limit=MAX_CHUNK_CHARS):
    text = re.sub(r"\n{2,}", "\n", text.strip())
    sentences, buf = [], ""
    for ch in text:
        if ch == "\n":
            if buf.strip():
                sentences.append(buf.strip())
            buf = ""
            continue
        buf += ch
        if ch in SENTENCE_END:
            sentences.append(buf.strip())
            buf = ""
    if buf.strip():
        sentences.append(buf.strip())

    chunks, cur = [], ""
    for sent in sentences:
        pieces = [sent] if len(sent) <= limit else break_long(sent, limit)
        for piece in pieces:
            if len(cur) + len(piece) > limit and cur:
                chunks.append(cur)
                cur = piece
            else:
                cur += piece
    if cur:
        chunks.append(cur)
    return [c for c in chunks if c.strip()]


def break_long(sent, limit):
    """超长子句先按次级标点切，仍超长才硬切，避免把数字或编号切成两半。"""
    parts, buf = [], ""
    for ch in sent:
        buf += ch
        if ch in "、，,：: " and len(buf) >= limit * 0.6:
            parts.append(buf)
            buf = ""
    if buf:
        parts.append(buf)

    out = []
    for part in parts:
        while len(part) > limit:
            out.append(part[:limit])
            part = part[limit:]
        if part:
            out.append(part)
    return out


def synthesize(text, voice, model, args):
    body = {
        "model": model,
        "input": {"text": text, "voice": voice},
        "parameters": {
            "format": args.format,
            "sample_rate": args.sample_rate,
            "volume": args.volume,
            "rate": args.rate,
            "pitch": args.pitch,
            "seed": args.seed,
        },
    }
    if args.language_hint:
        body["parameters"]["language_hints"] = args.language_hint
    payload, elapsed = post("audio/tts/SpeechSynthesizer", body, timeout=args.timeout)
    audio = payload.get("output", {}).get("audio", {})
    url = audio.get("url")
    if not url:
        raise ApiError(f"无音频 URL，原始响应：{json.dumps(payload, ensure_ascii=False)[:600]}")
    return url, elapsed, payload.get("usage", {}).get("characters", len(text))


def cmd_say(args):
    state = load_state()
    voice = args.voice or state.get("voice_id")
    model = args.model or state.get("target_model") or DEFAULT_TARGET_MODEL
    if not voice:
        sys.exit("未指定 --voice，且没有可用的已建音色")

    raw = sys.stdin.read() if args.file == "-" else open(args.file, encoding="utf-8").read()
    chunks = split_chunks(raw, args.chunk_chars)
    if args.format == "pcm" and len(chunks) > 1:
        sys.exit("pcm 无文件头，多段无法拼接；多段请用 --format wav 或 mp3")
    print(f"文本 {len(raw.strip())} 字符 → {len(chunks)} 段，音色 {voice} / 模型 {model}")

    tmp = os.path.join(os.path.dirname(os.path.abspath(args.output)) or ".", ".cosy_parts")
    os.makedirs(tmp, exist_ok=True)
    total_chars, total_api = 0, 0.0
    manifest = os.path.join(tmp, "list.txt")
    with open(manifest, "w", encoding="utf-8") as fh:
        for i, chunk in enumerate(chunks, 1):
            url, elapsed, billed = synthesize(chunk, voice, model, args)
            part = os.path.join(tmp, f"{i:04d}.{args.format}")
            with urllib.request.urlopen(url, timeout=120) as resp, open(part, "wb") as out:
                out.write(resp.read())
            total_chars += billed
            total_api += elapsed
            fh.write(f"file '{os.path.abspath(part)}'\n")
            print(f"  [{i}/{len(chunks)}] {len(chunk)} 字符，计费 {billed}，合成 {elapsed:.1f}s")

    normalize = [] if args.no_normalize else [
        "-af", f"loudnorm=I=-16:TP=-1.5,aresample={min(args.sample_rate, 48000)}"
    ]
    run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0",
         "-i", manifest, *normalize, args.output])
    probe = run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                 "-of", "default=noprint_wrappers=1:nokey=1", args.output])
    print(f"\n产出 {args.output}（{float(probe.strip()):.1f} 秒音频）")
    print(f"累计计费字符 {total_chars}，接口耗时 {total_api:.1f}s，含下载与拼接")
    if not args.keep_parts:
        for name in os.listdir(tmp):
            os.remove(os.path.join(tmp, name))
        os.rmdir(tmp)


def build_parser():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("sample", help="从长音频切出参考干声")
    s.add_argument("--from", dest="source", required=True)
    s.add_argument("--start", type=float, required=True)
    s.add_argument("--dur", type=float, default=17.0)
    s.add_argument("-o", "--output", default="reference.wav")
    s.set_defaults(func=cmd_sample)

    k = sub.add_parser("check", help="按官方约束体检参考音频")
    k.add_argument("--audio", required=True)
    k.add_argument("--silence-db", type=float, default=-32.0)
    k.set_defaults(func=cmd_check)

    c = sub.add_parser("create", help="用参考音频创建复刻音色")
    c.add_argument("--audio", required=True)
    c.add_argument("--target-model", default=DEFAULT_TARGET_MODEL)
    c.add_argument("--prefix", default=DEFAULT_PREFIX)
    c.add_argument("--wait", type=float, default=180.0)
    c.add_argument("--volume-normalization", action="store_true")
    c.add_argument("--skip-check", action="store_true")
    c.set_defaults(func=cmd_create)

    v = sub.add_parser("voices", help="列出现有音色")
    v.add_argument("--limit", type=int, default=50)
    v.set_defaults(func=cmd_voices)

    d = sub.add_parser("delete", help="删除音色")
    d.add_argument("--voice", required=True)
    d.set_defaults(func=cmd_delete)

    y = sub.add_parser("say", help="整篇稿子合成成一个音频文件")
    y.add_argument("--file", required=True, help="稿子路径，- 表示标准输入")
    y.add_argument("-o", "--output", default="narration.mp3")
    y.add_argument("--voice")
    y.add_argument("--model")
    y.add_argument("--format", default="mp3", choices=["mp3", "wav", "pcm", "opus"])
    y.add_argument("--sample-rate", type=int, default=24000)
    y.add_argument("--volume", type=int, default=50)
    y.add_argument("--rate", type=float, default=1.0)
    y.add_argument("--pitch", type=float, default=1.0)
    y.add_argument("--seed", type=int, default=0)
    y.add_argument("--language-hint", nargs="*", default=["zh"])
    y.add_argument("--chunk-chars", type=int, default=MAX_CHUNK_CHARS)
    y.add_argument("--timeout", type=float, default=300.0)
    y.add_argument("--no-normalize", action="store_true")
    y.add_argument("--keep-parts", action="store_true")
    y.set_defaults(func=cmd_say)
    return p


if __name__ == "__main__":
    args = build_parser().parse_args()
    try:
        args.func(args)
    except ApiError as exc:
        sys.exit(f"接口失败：{exc}")
