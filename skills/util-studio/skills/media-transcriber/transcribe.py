#!/usr/bin/env python3
"""把分享链接的音频转成文字稿（txt + srt）。"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from types import SimpleNamespace

os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"


def http_get(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "ignore")


def resolve_xiaoyuzhou(url: str) -> str:
    """从小宇宙 episode 页面抽出音频直链。"""
    html = http_get(url)
    m = re.search(r'"enclosure"\s*:\s*{[^}]*?"url"\s*:\s*"([^"]+)"', html)
    if not m:
        m = re.search(r'(https://media\.xyzcdn\.net/[^"\\\s]+\.(?:m4a|mp3|aac))', html)
    if not m:
        raise RuntimeError("没在小宇宙页面里找到音频直链，可能页面结构变了")
    return m.group(1).replace("\\u002F", "/").replace("\\/", "/")


def download(url: str, outdir: Path, cookies: str | None) -> Path:
    """下载音频到本地文件，返回路径。"""
    if "xiaoyuzhoufm.com" in url:
        media = resolve_xiaoyuzhou(url)
        print(f"[小宇宙直链] {media}", file=sys.stderr)
        ext = Path(media.split("?")[0]).suffix or ".m4a"
        target = outdir / f"audio{ext}"
        req = urllib.request.Request(media, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r, open(target, "wb") as f:
            f.write(r.read())
        return target

    target = outdir / "audio.%(ext)s"
    cmd = [
        "yt-dlp", "-f", "bestaudio/best", "-x", "--audio-format", "mp3",
        "-o", str(outdir / "audio.mp3"), "--no-playlist", url,
    ]
    if cookies:
        cmd += ["--cookies", cookies]
    print("[yt-dlp] " + " ".join(cmd), file=sys.stderr)
    subprocess.run(cmd, check=True)
    mp3 = outdir / "audio.mp3"
    if mp3.exists():
        return mp3
    found = list(outdir.glob("audio.*"))
    if not found:
        raise RuntimeError("下载失败，没找到音频文件")
    return found[0]


def transcribe(audio: Path, model_name: str, lang: str | None):
    import time
    from faster_whisper import WhisperModel
    print(f"[whisper] 加载模型 {model_name} ...", file=sys.stderr)
    model = None
    for attempt in range(1, 6):
        try:
            model = WhisperModel(model_name, device="cpu", compute_type="int8")
            break
        except Exception as e:
            if attempt == 5:
                raise
            wait = 15 * attempt
            print(f"[whisper] 模型下载失败({type(e).__name__})，{wait}s 后重试 {attempt}/5 ...", file=sys.stderr)
            time.sleep(wait)
    segments, info = model.transcribe(str(audio), language=lang, vad_filter=True)
    segs = []
    for s in segments:
        segs.append((s.start, s.end, s.text.strip()))
        print(f"  [{s.start:6.1f}-{s.end:6.1f}] {s.text.strip()}", file=sys.stderr)
    return segs, info


def probe_duration(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        capture_output=True, text=True)
    return float(out.stdout.strip() or 0)


PUNCT = set("，。、？！：；—…“”‘’")
MAX_CUE_SECONDS = 7.0


def align_tokens(text, ts_list):
    """逐字时间戳只覆盖实词，标点没有时间戳；对不上就返回 None。"""
    tokens, after, before = [], [], ""
    for ch in text:
        if ch in PUNCT:
            if tokens:
                after[-1] += ch
            else:
                before += ch
            continue
        tokens.append(ch)
        after.append("")
    if len(tokens) != len(ts_list):
        return None
    return before, list(zip(tokens, ts_list)), after


def split_long_cue(start_ms, end_ms, text, ts_list, limit=MAX_CUE_SECONDS):
    """超过 limit 秒的 cue 按最大停顿递归拆开——数拍/口令段标点模型不分会并成一条。"""
    if (end_ms - start_ms) / 1000.0 <= limit:
        return [(start_ms / 1000.0, end_ms / 1000.0, text)]
    aligned = align_tokens(text, ts_list or [])
    if aligned is None:
        return [(start_ms / 1000.0, end_ms / 1000.0, text)]
    before, pairs, after = aligned
    if not pairs:
        return [(start_ms / 1000.0, end_ms / 1000.0, text)]
    out = []

    def walk(a, b, lead):
        seg_start, seg_end = pairs[a][1][0], pairs[b - 1][1][1]
        if b - a <= 1 or (seg_end - seg_start) / 1000.0 <= limit:
            body = "".join(pairs[i][0] + after[i] for i in range(a, b))
            out.append((seg_start / 1000.0, seg_end / 1000.0, lead + body))
            return
        cut = max(range(a + 1, b), key=lambda i: pairs[i][1][0] - pairs[i - 1][1][1])
        walk(a, cut, lead)
        walk(cut, b, "")

    walk(0, len(pairs), before)
    return out


def transcribe_funasr(audio: Path, model_name: str):
    """FunASR 通路：Paraformer + VAD + 标点模型，句级时间轴自带中文标点。"""
    import time
    from funasr import AutoModel
    print(f"[funasr] 加载模型 {model_name} ...", file=sys.stderr)
    model = None
    for attempt in range(1, 4):
        try:
            model = AutoModel(model=model_name, vad_model="fsmn-vad",
                              punc_model="ct-punc", disable_update=True)
            break
        except Exception as e:
            if attempt == 3:
                raise
            wait = 15 * attempt
            print(f"[funasr] 模型下载失败({type(e).__name__})，{wait}s 后重试 {attempt}/3 ...", file=sys.stderr)
            time.sleep(wait)
    # 模型从 ModelScope 拉取，缓存在 ~/.cache/modelscope
    res = model.generate(input=str(audio), batch_size_s=300, sentence_timestamp=True)
    segs = []
    for s in (res[0].get("sentence_info") if res else None) or []:
        text = (s.get("text") or "").strip()
        if not text:
            continue
        for a, b, t in split_long_cue(s["start"], s["end"], text, s.get("timestamp")):
            segs.append((a, b, t))
            print(f"  [{a:6.1f}-{b:6.1f}] {t}", file=sys.stderr)
    return segs, SimpleNamespace(duration=probe_duration(audio))


def ts(t: float) -> str:
    h, rem = divmod(int(t * 1000), 3600000)
    m, rem = divmod(rem, 60000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def write_outputs(segs, outbase: Path, title: str):
    # 名字里常有点（如「01._首课….40352352103」），with_suffix 会把尾段当扩展名吃掉
    txt = Path(str(outbase) + ".txt")
    srt = Path(str(outbase) + ".srt")
    txt.write_text("\n".join(s[2] for s in segs), encoding="utf-8")
    lines = []
    for i, (a, b, text) in enumerate(segs, 1):
        lines += [str(i), f"{ts(a)} --> {ts(b)}", text, ""]
    srt.write_text("\n".join(lines), encoding="utf-8")
    return txt, srt


def main():
    p = argparse.ArgumentParser(description="分享链接 → 文字稿")
    p.add_argument("url", help="小宇宙/B站/抖音/喜马拉雅/小红书 分享链接，或本地音频文件")
    p.add_argument("--engine", default="funasr", choices=["whisper", "funasr"],
                   help="识别引擎：funasr（默认，中文带标点）或 whisper（多语言、无需第二套环境）")
    p.add_argument("--model", help="funasr: ModelScope 模型名（默认 paraformer-zh）；whisper: tiny/base/small/medium/large-v3（默认 medium）")
    p.add_argument("--lang", default="zh", help="语言代码，默认 zh；自动检测传 auto；仅 whisper 引擎生效")
    p.add_argument("--out", default=".", help="输出目录，默认当前目录")
    p.add_argument("--cookies", help="yt-dlp cookies 文件（抖音/小红书登录内容需要）")
    args = p.parse_args()

    lang = None if args.lang in ("auto", "") else args.lang
    outdir = Path(args.out).expanduser().resolve()
    outdir.mkdir(parents=True, exist_ok=True)

    local = Path(args.url)
    if local.exists():
        audio = local
        tmp = None
    else:
        tmp = tempfile.mkdtemp(prefix="transcribe_")
        audio = download(args.url, Path(tmp), args.cookies)

    print(f"[音频] {audio}", file=sys.stderr)
    if args.engine == "funasr":
        segs, info = transcribe_funasr(audio, args.model or "paraformer-zh")
    else:
        segs, info = transcribe(audio, args.model or "medium", lang)
    if not segs:
        print("没识别到任何语音", file=sys.stderr)
        sys.exit(1)

    stem = audio.stem if local else re.sub(r"[^\w.-]+", "_", args.url.rstrip("/").split("/")[-1] or "transcript")[:80]
    outbase = outdir / stem
    txt, srt = write_outputs(segs, outbase, args.url)
    print(f"\n✅ 文字稿: {txt}\n✅ 字幕:   {srt}\n共 {len(segs)} 段，约 {info.duration:.0f}s 音频（引擎 {args.engine}）", file=sys.stderr)


if __name__ == "__main__":
    main()
