#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
B 站话题 TOP N 热帖抓取（零依赖 / 无需登录 / 单次 1~2 请求）

用法:
  python3 hot_top.py 羽毛球
  python3 hot_top.py 羽毛球 --by like --top 5
  python3 hot_top.py 羽毛球 --type article
  python3 hot_top.py 羽毛球 --pages 2 --json

排序口径:
  --by like   本地按点赞重排（推荐，B站搜索无原生点赞排序）
  --by fav    本地按收藏重排
  --by play   本地按播放重排
  服务端始终用 order=stow（最多收藏）召回，保证候选池已是高热内容。
"""
import argparse
import gzip
import io
import json
import re
import sys
import urllib.parse
import urllib.request

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
TAG_RE = re.compile(r"<[^>]+>")


def _open(url, cookie=None):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Referer": "https://www.bilibili.com/",
        "Accept": "application/json, text/plain, */*",
        "Accept-Encoding": "gzip",
    })
    if cookie:
        req.add_header("Cookie", cookie)
    resp = urllib.request.urlopen(req, timeout=15)
    raw = resp.read()
    if resp.headers.get("Content-Encoding") == "gzip":
        raw = gzip.GzipFile(fileobj=io.BytesIO(raw)).read()
    return resp, raw


def get_cookie():
    """B站要求携带 buvid3，否则返回 -412 拦截。访问首页即可拿到。"""
    resp, _ = _open("https://www.bilibili.com")
    jar = []
    for k, v in resp.headers.items():
        if k.lower() == "set-cookie":
            jar.append(v.split(";")[0])
    return "; ".join(jar)


def search(keyword, cookie, search_type="video", pages=1, order="stow"):
    out = []
    for p in range(1, pages + 1):
        q = urllib.parse.urlencode({
            "search_type": search_type,
            "keyword": keyword,
            "order": order,
            "page": p,
        })
        _, raw = _open("https://api.bilibili.com/x/web-interface/search/type?" + q, cookie)
        d = json.loads(raw)
        if d.get("code") != 0:
            raise RuntimeError("bilibili code=%s msg=%s" % (d.get("code"), d.get("message")))
        out.extend((d.get("data") or {}).get("result") or [])
    return out


def normalize(items, search_type):
    rows = []
    for it in items:
        title = TAG_RE.sub("", it.get("title") or "").strip()
        if search_type == "article":
            url = "https://www.bilibili.com/read/cv%s" % it.get("id")
            play = it.get("view") or 0
            fav = it.get("favorites") or 0
        else:
            url = "https://www.bilibili.com/video/%s" % it.get("bvid")
            play = it.get("play") or 0
            fav = it.get("favorites") or 0
        rows.append({
            "title": title,
            "author": it.get("author") or "",
            "like": it.get("like") or 0,
            "fav": fav,
            "play": play,
            "url": url,
        })
    # 同一视频可能跨页重复，按 url 去重
    seen, uniq = set(), []
    for r in rows:
        if r["url"] in seen:
            continue
        seen.add(r["url"])
        uniq.append(r)
    return uniq


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("keyword")
    ap.add_argument("--type", default="video", choices=["video", "article"])
    ap.add_argument("--by", default="like", choices=["like", "fav", "play"])
    ap.add_argument("--top", type=int, default=5)
    ap.add_argument("--pages", type=int, default=1)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()

    ck = get_cookie()
    rows = normalize(search(a.keyword, ck, a.type, a.pages), a.type)
    rows.sort(key=lambda r: r[a.by], reverse=True)
    rows = rows[:a.top]

    if a.json:
        print(json.dumps(rows, ensure_ascii=False, indent=2))
        return

    label = {"like": "点赞", "fav": "收藏", "play": "播放"}[a.by]
    print("# B站「%s」TOP%d（按%s排序）\n" % (a.keyword, a.top, label))
    print("| # | 标题 | UP | 点赞 | 收藏 | 播放 | 链接 |")
    print("|---|---|---|---|---|---|---|")
    for i, r in enumerate(rows, 1):
        print("| %d | %s | %s | %s | %s | %s | %s |" % (
            i, r["title"][:34], r["author"][:12], r["like"], r["fav"], r["play"], r["url"]))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("ERROR: %s" % e, file=sys.stderr)
        sys.exit(1)
