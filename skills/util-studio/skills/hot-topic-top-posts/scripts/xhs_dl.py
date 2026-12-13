#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
xhs_dl.py —— 小红书单条笔记「正文 + 全部原图」下载器

特点：零第三方依赖（纯 Python 标准库）、无需登录 Cookie、无需浏览器内核。
原理：分享链接自带 xsec_token，服务端直出 SSR HTML，正文与图片 fileId 都在
      window.__INITIAL_STATE__ 里；原图走 sns-img-qc.xhscdn.com/{fileId}。

用法：
    python3 xhs_dl.py "<分享链接或整段分享文案>"
    python3 xhs_dl.py "<链接>" -o ~/Documents/Obsidian/creator-studio/attachments
    pbpaste | python3 xhs_dl.py            # 直接读剪贴板（macOS）

参数：
    -o/--out    输出根目录，默认 ./xhs-out
    -j/--jobs   图片并发数，默认 6
    --jpg       下载 jpg 而非 png（分辨率一致、体积小一个量级，但属 JPEG 有损压缩；
                长期存档建议用默认 png）
    --flat      图片直接放在输出根目录，不建单独子文件夹（写 Obsidian attachments 用）
"""

import argparse
import json
import os
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
HEADERS = {"User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9",
           "Referer": "https://www.xiaohongshu.com/"}
IMG_HOST = "https://sns-img-qc.xhscdn.com/"


def fetch(url, retries=3, timeout=20):
    """带重试的 GET，返回 bytes。"""
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:                      # noqa: BLE001
            last = e
            time.sleep(0.6 * (i + 1))
    raise RuntimeError(f"请求失败 {url}\n  {last}")


def parse_share(text):
    """从分享链接 / 整段分享文案里抠出 note_id 和 xsec_token。"""
    m = re.search(r"https?://[^\s\u4e00-\u9fff]+xiaohongshu\.com/[^\s\u4e00-\u9fff]+", text)
    if not m:
        raise SystemExit("没找到小红书链接，请把分享链接或整段分享文案传进来。")
    url = m.group(0).rstrip("，。,.")
    nid = re.search(r"/(?:item|explore|discovery/item)/([0-9a-f]{20,32})", url)
    tok = re.search(r"xsec_token=([^&\s]+)", url)
    if not nid:
        raise SystemExit(f"链接里没解析出 note_id：{url}")
    if not tok:
        raise SystemExit("链接缺少 xsec_token，请用小红书「分享 → 复制链接」得到的完整链接。")
    return nid.group(1), tok.group(1), url


def load_note(note_id, token):
    """请求 SSR 页面并解析 __INITIAL_STATE__，返回 note 字典。"""
    url = (f"https://www.xiaohongshu.com/explore/{note_id}"
           f"?xsec_token={token}&xsec_source=pc_share")
    html = fetch(url).decode("utf-8", "ignore")
    anchor = re.search(r"window\.__INITIAL_STATE__\s*=\s*", html)
    if not anchor:
        raise SystemExit("页面里没有 __INITIAL_STATE__，可能已被风控或笔记被删。")
    tail = html[anchor.end():]
    blob = tail[:tail.find("</script>")].strip().rstrip(";")
    # SSR 里会塞裸 undefined，JSON 不认，替换成 null
    data = json.loads(re.sub(r"\bundefined\b", "null", blob))
    detail = (data.get("note") or {}).get("noteDetailMap", {}).get(note_id) or {}
    note = detail.get("note")
    if not note:
        raise SystemExit("拿到了页面但没有笔记数据，通常是 xsec_token 过期，重新复制链接再试。")
    return note


def clean(name, limit=60):
    """把标题洗成安全的文件夹名。"""
    name = re.sub(r"[/\\:*?\"<>|\n\r\t]", " ", name or "").strip()
    name = re.sub(r"\s+", " ", name)
    return (name[:limit] or "xhs-note").rstrip(" .")


def build_md(note, files, src_url):
    """拼 Markdown：元信息 + 正文 + 图片嵌入。"""
    desc = re.sub(r"\[话题\]#", "", note.get("desc") or "")
    tags = " ".join("#" + t["name"] for t in note.get("tagList") or []
                    if t.get("type") == "topic")
    it = note.get("interactInfo") or {}
    ts = note.get("time")
    date = time.strftime("%Y-%m-%d", time.localtime(ts / 1000)) if ts else ""
    head = [
        f"# {note.get('title') or '(无标题)'}",
        "",
        f"- 作者：{(note.get('user') or {}).get('nickname', '')}",
        f"- 发布：{date}",
        f"- 互动：赞 {it.get('likedCount', '')} / 藏 {it.get('collectedCount', '')} "
        f"/ 评 {it.get('commentCount', '')}",
        f"- 原文：{src_url}",
        "",
        "## 正文",
        "",
        desc.strip(),
        "",
    ]
    if tags:
        head += [f"**话题**：{tags}", ""]
    head += ["## 图片", ""] + [f"![]({f})" for f in files] + [""]
    return "\n".join(head)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("share", nargs="?", help="分享链接或整段分享文案")
    ap.add_argument("-o", "--out", default="./xhs-out")
    ap.add_argument("-j", "--jobs", type=int, default=6)
    ap.add_argument("--jpg", action="store_true")
    ap.add_argument("--flat", action="store_true")
    a = ap.parse_args()

    raw = a.share or sys.stdin.read()
    note_id, token, src_url = parse_share(raw)

    t0 = time.time()
    note = load_note(note_id, token)
    title = clean(note.get("title") or note_id)
    ts = note.get("time")
    date = time.strftime("%Y-%m-%d", time.localtime(ts / 1000)) if ts else "nodate"
    stem = f"{date}-{title}"

    root = os.path.expanduser(a.out)
    outdir = root if a.flat else os.path.join(root, stem)
    os.makedirs(outdir, exist_ok=True)

    ext = "jpg" if a.jpg else "png"
    suffix = "?imageView2/format/jpg" if a.jpg else ""
    imgs = note.get("imageList") or []
    tasks = []
    for i, im in enumerate(imgs, 1):
        fname = f"{stem}-{i:02d}.{ext}" if a.flat else f"{i:02d}.{ext}"
        tasks.append((IMG_HOST + im["fileId"] + suffix,
                      os.path.join(outdir, fname), fname,
                      (im.get("infoList") or [{}])[-1].get("url")))

    def grab(t):
        url, path, fname, fallback = t
        try:
            blob = fetch(url)
        except RuntimeError:
            if not fallback:
                raise
            blob = fetch(fallback)          # 原图挂了退回页面压缩图
        with open(path, "wb") as f:
            f.write(blob)
        return fname, len(blob)

    done = []
    with ThreadPoolExecutor(max_workers=a.jobs) as ex:
        for fname, size in ex.map(grab, tasks):
            done.append(fname)
            print(f"  ✓ {fname}  {size/1024:.0f} KB")

    md_name = f"{stem}.md" if a.flat else "note.md"
    md_path = os.path.join(outdir, md_name)
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(build_md(note, sorted(done), src_url))

    # 完整原始数据留一份，方便以后补字段
    with open(os.path.join(outdir, f"{stem}.json" if a.flat else "raw.json"),
              "w", encoding="utf-8") as f:
        json.dump(note, f, ensure_ascii=False, indent=2)

    if note.get("type") == "video":
        print("  ! 这是视频笔记，本脚本只取封面图与正文；视频地址见 raw.json 的 video 字段")

    print(f"\n{note.get('title')}\n{len(done)} 张图 + 正文 → {outdir}"
          f"\n耗时 {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
