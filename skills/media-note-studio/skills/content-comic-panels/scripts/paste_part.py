#!/usr/bin/env python3
"""把基准格部件像素透视贴入目标格原线稿，跨格形象像素级同源。用法见 references/consistency-paste.md。"""
import argparse
import math
from PIL import Image, ImageDraw, ImageFilter


def parse_pts(s):
    return [tuple(int(v) for v in p.split(',')) for p in s.split()]


def solve8(m, rhs):
    n = len(rhs)
    a = [row[:] + [rhs[i]] for i, row in enumerate(m)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(a[r][c]))
        a[c], a[p] = a[p], a[c]
        for r in range(n):
            if r != c and a[r][c]:
                f = a[r][c] / a[c][c]
                for k in range(c, n + 1):
                    a[r][k] -= f * a[c][k]
    return [a[i][n] / a[i][i] for i in range(n)]


def persp_coeffs(dst, src):
    # 系数映射 输出→输入，PIL PERSPECTIVE  transform 要求的正是这个方向
    m, rhs = [], []
    for (x, y), (u, v) in zip(dst, src):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); rhs.append(u)
        m.append([0, 0, 0, x, y, 1, -v * x, -v * y]); rhs.append(v)
    return solve8(m, rhs)


def seg_dist(p, a, b):
    ax, ay = a; bx, by = b; x, y = p
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(x - (ax + t * dx), y - (ay + t * dy))


def clean_edges(img, quad, band, edges):
    # 直弦边切过弧形轮廓时会把源图背景白带进部件；用边内侧笔触纹理补，平涂灰带在 2× 下是可见伪影
    px = img.load()
    TL, TR, BR, BL = quad
    segs = {'top': (TL, TR), 'left': (TL, BL), 'bottom': (BR, BL), 'right': (TR, BR)}
    dirs = {'top': (0, 1), 'left': (1, 0), 'bottom': (0, -1), 'right': (-1, 0)}
    chosen = [(e, segs[e]) for e in edges]
    xs = [p[0] for p in quad]; ys = [p[1] for p in quad]
    pad = band + 2
    for y in range(max(0, min(ys) - pad), min(img.height, max(ys) + pad)):
        for x in range(max(0, min(xs) - pad), min(img.width, max(xs) + pad)):
            c = px[x, y]
            if (c[0] + c[1] + c[2]) / 3 > 242:
                ds = [seg_dist((x, y), a, b) for _, (a, b) in chosen]
                if min(ds) < band:
                    # 取最近边；等距取靠后的边（top,left 序下即 left），与首版实现逐字节一致
                    e = chosen[min(range(len(ds)), key=lambda i: (ds[i], -i))][0]
                    dx, dy = dirs[e]
                    repl = None
                    for off in (16, 24, 32, 40):
                        sx, sy = x + dx * off, y + dy * off
                        if 0 <= sx < img.width and 0 <= sy < img.height:
                            c2 = px[sx, sy]
                            if (c2[0] + c2[1] + c2[2]) / 3 <= 242:
                                repl = c2
                                break
                    px[x, y] = repl or (60, 60, 60)
    return img


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--src', required=True, help='基准格线稿')
    ap.add_argument('--src-quad', required=True, help='源部件四边形 TL,TR,BR,BL，空格分隔')
    ap.add_argument('--dst', required=True, help='目标格原线稿（修正前备份件）')
    ap.add_argument('--dst-quad', required=True, help='目标部件四边形 TL,TR,BR,BL')
    ap.add_argument('--mask-poly', help='随形轮廓掩膜多边形（弧形边界用），缺省 dst-quad')
    ap.add_argument('--out', required=True)
    ap.add_argument('--seam', choices=['hard', 'feather'], default='hard',
                    help='hard=掩膜直贴（缝落原描边）；feather=羽化2px+补描3px')
    ap.add_argument('--clean', type=int, default=0, help='源四边形边带清理宽度 px，0=不清理')
    ap.add_argument('--clean-edges', default='top,left')
    a = ap.parse_args()
    src_quad, dst_quad = parse_pts(a.src_quad), parse_pts(a.dst_quad)
    src = Image.open(a.src).convert('RGB')
    if a.clean:
        clean_edges(src, src_quad, a.clean, a.clean_edges.split(','))
    dst = Image.open(a.dst).convert('RGB')
    warp = src.transform(dst.size, Image.PERSPECTIVE, persp_coeffs(dst_quad, src_quad), Image.BICUBIC)
    poly = parse_pts(a.mask_poly) if a.mask_poly else dst_quad
    mask = Image.new('L', dst.size, 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    if a.seam == 'feather':
        mask = mask.filter(ImageFilter.GaussianBlur(2))
    dst.paste(warp, (0, 0), mask)
    if a.seam == 'feather':
        ImageDraw.Draw(dst).line(poly + [poly[0]], fill=(35, 35, 35), width=3)
    dst.save(a.out)
    print('saved', a.out, dst.size)


if __name__ == '__main__':
    main()