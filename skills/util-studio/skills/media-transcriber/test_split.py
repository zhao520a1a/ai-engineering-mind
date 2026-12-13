#!/usr/bin/env python3
"""自检 split_long_cue：拆条阈值、文本守恒、对不齐时原样返回。"""
import importlib.util
import os

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("tr", os.path.join(HERE, "transcribe.py"))
tr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tr)

fails = []


def check(name, cond, detail=""):
    print(("  ok   " if cond else "  FAIL ") + name + (f" — {detail}" if detail and not cond else ""))
    if not cond:
        fails.append(name)


def spaced(tokens, start_ms, step_ms, gap_ms):
    """每字占 step_ms，字之间留 gap_ms——模拟数拍口令。"""
    out, t = [], start_ms
    for _ in tokens:
        out.append([t, t + step_ms])
        t += step_ms + gap_ms
    return out


# 实测最长的一条：12 个 token 覆盖 36.2s
text = "一二三四五六七八体转运动、"
ts = spaced(text[:-1], 125560, 400, 2800)
out = tr.split_long_cue(125560, ts[-1][1], text, ts)
check("超过 7s 被拆开", len(out) > 1, f"得到 {len(out)} 段")
check("每段都不超阈值", all(b - a <= tr.MAX_CUE_SECONDS + 1e-6 for a, b, _ in out),
      str([round(b - a, 1) for a, b, _ in out]))
check("文本守恒不丢字", "".join(t for _, _, t in out) == text)
check("段间单调递增", all(out[i][1] <= out[i + 1][0] for i in range(len(out) - 1)))
check("标点跟在其字之后", all(not t.startswith(p) for _, _, t in out for p in "、，。"))

# 短句不动
short = tr.split_long_cue(0, 3000, "你好，世界。", spaced("你好世界", 100, 400, 200))
check("短 cue 原样返回", short == [(0.0, 3.0, "你好，世界。")], str(short))

# 对不齐：原样返回，不崩
bad = tr.split_long_cue(0, 40000, "对不齐的一句话。", [[0, 100]])
check("对不齐时原样返回", bad == [(0.0, 40.0, "对不齐的一句话。")], str(bad))
bad2 = tr.split_long_cue(0, 40000, "完全没有时间戳。", [])
check("无时间戳时原样返回", bad2 == [(0.0, 40.0, "完全没有时间戳。")], str(bad2))
pure = tr.split_long_cue(0, 40000, "。", [])
check("纯标点不崩", pure == [(0.0, 40.0, "。")], str(pure))

# 句中标点也要能对齐
mid = "第一句，第二句，走完了这整套动作。"
ts_mid = spaced("第一句第二句走完了这整套动作", 0, 1500, 2200)
out_mid = tr.split_long_cue(0, ts_mid[-1][1], mid, "第一句第二句走完了这整套动作" and ts_mid)
check("句中标点仍能拆", all(b - a <= tr.MAX_CUE_SECONDS + 1e-6 for a, b, _ in out_mid),
      str([round(b - a, 1) for a, b, _ in out_mid]))
check("句中标点文本守恒", "".join(t for _, _, t in out_mid) == mid)

print("\n" + ("全部通过" if not fails else f"失败 {len(fails)} 项: {fails}"))
raise SystemExit(1 if fails else 0)
