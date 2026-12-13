#!/usr/bin/env python3
"""给线稿叠红色坐标网格，供实测部件四边形/掩膜多边形坐标。"""
import argparse
from PIL import Image, ImageDraw, ImageFont


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('img')
    ap.add_argument('--step', type=int, default=64)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    im = Image.open(a.img).convert('RGB')
    d = ImageDraw.Draw(im)
    try:
        font = ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc', 20)
    except OSError:
        font = ImageFont.load_default()
    for x in range(0, im.width, a.step):
        d.line([(x, 0), (x, im.height)], fill=(255, 0, 0), width=1)
        d.text((x + 2, 2), str(x), font=font, fill=(255, 0, 0))
    for y in range(0, im.height, a.step):
        d.line([(0, y), (im.width, y)], fill=(255, 0, 0), width=1)
        d.text((2, y + 2), str(y), font=font, fill=(255, 0, 0))
    im.save(a.out)
    print('saved', a.out, im.size)


if __name__ == '__main__':
    main()