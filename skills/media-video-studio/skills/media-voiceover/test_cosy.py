#!/usr/bin/env python3
"""离线自证：用桩替身跑通 create / say 的完整代码路径。

只验证我这边的逻辑（分段、请求体、轮询、下载、拼接、响度归一、清理），
不验证百炼接口本身的行为——那需要真实 Key。

用法：python3 test_cosy.py
"""

import importlib.util
import io
import os
import re
import subprocess
import sys
import urllib.request
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("cosy", os.path.join(HERE, "cosy.py"))
cosy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cosy)

FAILS = []


def check(name, cond, detail=""):
    print(("  ok   " if cond else "  FAIL ") + name + (f" — {detail}" if detail and not cond else ""))
    if not cond:
        FAILS.append(name)


def make_audio(path, seconds, fmt):
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
           "-i", f"sine=frequency=440:sample_rate=24000:duration={seconds}"]
    if fmt == "wav":
        cmd += ["-sample_fmt", "s16"]
    cmd.append(path)
    subprocess.run(cmd, check=True)


class StubResp:
    def __init__(self, payload):
        self._payload = payload

    def read(self):
        return self._payload

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_say(fmt):
    print(f"\n[say/{fmt}] 分段 → 请求 → 下载 → 拼接 → 归一 → 清理")
    work = os.path.join(HERE, f".stub_{fmt}")
    os.makedirs(work, exist_ok=True)
    parts = [os.path.join(work, f"p1.{fmt}"), os.path.join(work, f"p2.{fmt}")]
    make_audio(parts[0], 1.0, fmt)
    make_audio(parts[1], 1.2, fmt)
    blobs = [open(p, "rb").read() for p in parts]

    sent, calls = [], {"n": 0}

    def fake_post(path, body, timeout=120):
        assert path == "audio/tts/SpeechSynthesizer", path
        sent.append(body["input"]["text"])
        idx = min(calls["n"], len(blobs) - 1)
        calls["n"] += 1
        payload = {"output": {"audio": {"url": f"http://stub/{idx}.{fmt}"}},
                   "usage": {"characters": len(body["input"]["text"])}}
        return payload, 0.01

    def fake_urlopen(req, timeout=120):
        url = req if isinstance(req, str) else req.full_url
        idx = int(re.search(r"/(\d+)\.", url).group(1))
        return StubResp(blobs[idx])

    cosy.post, cosy.urlopen_backup = fake_post, cosy.urllib.request.urlopen
    cosy.urllib.request.urlopen = fake_urlopen

    text = "第一句话讲完了。" * 20 + "这是收尾的一句。"
    script = os.path.join(work, "稿.txt")
    out = os.path.join(work, f"out.{fmt}")
    with open(script, "w", encoding="utf-8") as fh:
        fh.write(text)

    args = SimpleNamespace(file=script, output=out, voice="stub-voice", model="cosyvoice-v3.5-plus",
                           format=fmt, sample_rate=24000, volume=50, rate=1.0, pitch=1.0,
                           seed=0, language_hint=["zh"], chunk_chars=100, timeout=300.0,
                           no_normalize=False, keep_parts=False)
    try:
        cosy.cmd_say(args)
    finally:
        cosy.urllib.request.urlopen = cosy.urlopen_backup

    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                            "-of", "default=noprint_wrappers=1:nokey=1", out],
                           capture_output=True, text=True).stdout.strip()
    dur = float(probe)
    check("输出文件存在", os.path.exists(out))
    check("时长等于各段之和", 2.0 < dur < 2.6, f"实测 {dur}s，期望 ≈2.2s")
    check("分段文本无丢字", "".join(sent).replace(" ", "") == text.replace(" ", "").replace("\n", ""))
    check("分段数与请求数一致", len(sent) == calls["n"] == 2, f"sent={len(sent)} calls={calls['n']}")
    tmp_dir = os.path.join(work, ".cosy_parts")
    check("临时片段目录已清理", not os.path.exists(tmp_dir), f"{tmp_dir} 仍存在")

    sr = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0",
                         "-show_entries", "stream=sample_rate",
                         "-of", "default=noprint_wrappers=1:nokey=1", out],
                        capture_output=True, text=True).stdout.strip()
    check("响度归一未把采样率抬到 192kHz", sr == "24000", f"实测 {sr}")


def test_pcm_guard():
    print("\n[pcm] 多段拼接守卫")
    work = os.path.join(HERE, ".stub_pcm")
    os.makedirs(work, exist_ok=True)
    script = os.path.join(work, "稿.txt")
    with open(script, "w", encoding="utf-8") as fh:
        fh.write("一句。" * 60)
    args = SimpleNamespace(file=script, output=os.path.join(work, "o.pcm"), voice="v", model="m",
                           format="pcm", sample_rate=24000, volume=50, rate=1.0, pitch=1.0,
                           seed=0, language_hint=["zh"], chunk_chars=100, timeout=300.0,
                           no_normalize=True, keep_parts=False)
    try:
        cosy.cmd_say(args)
        check("多段 pcm 被拦下", False, "未抛 SystemExit")
    except SystemExit as exc:
        check("多段 pcm 被拦下", "pcm" in str(exc), str(exc))


def test_create_body():
    print("\n[create] 请求体形状与轮询")
    ref = os.path.join(HERE, ".stub_ref.wav")
    make_audio(ref, 1.0, "wav")
    bodies, statuses = [], iter(["DEPLOYING", "OK"])

    def fake_post(path, body, timeout=120):
        bodies.append(body)
        if body["input"]["action"] == "create_voice":
            return {"output": {"voice_id": "cosyvoice-v3.5-plus-stub-123", "status": "DEPLOYING"}}, 0.5
        return {"output": {"status": next(statuses)}}, 0.1

    backup = cosy.post
    cosy.post = fake_post
    args = SimpleNamespace(audio=ref, target_model="cosyvoice-v3.5-plus", prefix="golden",
                           wait=30.0, volume_normalization=False, skip_check=True)
    state_path = cosy.STATE_FILE
    if os.path.exists(state_path):
        os.remove(state_path)
    try:
        cosy.cmd_create(args)
    finally:
        cosy.post = backup

    create = bodies[0]
    check("model 固定为 voice-enrollment", create["model"] == "voice-enrollment")
    check("action 为 create_voice", create["input"]["action"] == "create_voice")
    check("target_model 透传", create["input"]["target_model"] == "cosyvoice-v3.5-plus")
    check("prefix 透传", create["input"]["prefix"] == "golden")
    check("audio 用 base64 data URI", create["input"]["audio"].startswith("data:audio/wav;base64,"))
    check("轮询用 query_voice", bodies[1]["input"]["action"] == "query_voice")
    check("就绪后写入 state", os.path.exists(state_path))
    os.remove(state_path)


def test_create_undeployed():
    print("\n[create] 审核不通过时不落 state")
    state_path = cosy.STATE_FILE
    if os.path.exists(state_path):
        os.remove(state_path)

    def fake_post(path, body, timeout=120):
        if body["input"]["action"] == "create_voice":
            return {"output": {"voice_id": "v-undeployed", "status": "DEPLOYING"}}, 0.1
        return {"output": {"status": "UNDEPLOYED"}}, 0.1

    original = cosy.post
    cosy.post = fake_post
    args = SimpleNamespace(audio=os.path.join(HERE, ".stub_ref.wav"), target_model="cosyvoice-v3.5-plus",
                           prefix="golden", wait=6.0, volume_normalization=False, skip_check=True)
    try:
        cosy.cmd_create(args)
        check("UNDEPLOYED 直接终止", False, "未抛 SystemExit")
    except SystemExit as exc:
        check("UNDEPLOYED 直接终止", "UNDEPLOYED" in str(exc), str(exc))
    finally:
        cosy.post = original
    check("UNDEPLOYED 时不写 state", not os.path.exists(state_path))


def test_state_roundtrip():
    print("\n[state] 音色状态文件读写与权限")
    cosy.save_state({"voice_id": "v-1", "target_model": "m-1"})
    state = cosy.load_state()
    mode = oct(os.stat(cosy.STATE_FILE).st_mode & 0o777)
    check("回读一致", state == {"voice_id": "v-1", "target_model": "m-1"}, str(state))
    check("文件权限 600", mode == "0o600", mode)
    os.remove(cosy.STATE_FILE)
    check("空目录回读为空", cosy.load_state() == {})


def isolate_state():
    """把 state 路径挪到临时文件，避免自测覆盖或删掉真实音色配置。"""
    sandbox = os.path.join(HERE, ".stub_state.json")
    real = cosy.STATE_FILE
    cosy.STATE_FILE = sandbox
    if os.path.exists(sandbox):
        os.remove(sandbox)
    return sandbox, real


def cleanup():
    for name in (".stub_mp3", ".stub_wav", ".stub_pcm", ".stub_ref.wav"):
        path = os.path.join(HERE, name)
        if os.path.isfile(path):
            os.remove(path)
        elif os.path.isdir(path):
            for root, _, files in os.walk(path, topdown=False):
                for f in files:
                    os.remove(os.path.join(root, f))
                os.rmdir(root)


if __name__ == "__main__":
    os.chdir(HERE)
    sandbox, real = isolate_state()
    real_before = open(real, encoding="utf-8").read() if os.path.exists(real) else None
    try:
        test_say("mp3")
        test_say("wav")
        test_pcm_guard()
        test_create_body()
        test_create_undeployed()
        test_state_roundtrip()
    finally:
        cleanup()
        if os.path.exists(sandbox):
            os.remove(sandbox)
    real_after = open(real, encoding="utf-8").read() if os.path.exists(real) else None
    check("真实 state 未被改动", real_before == real_after, f"{real_before!r} → {real_after!r}")
    print("\n结果：" + ("全部通过" if not FAILS else f"{len(FAILS)} 项失败：{FAILS}"))
    sys.exit(1 if FAILS else 0)
