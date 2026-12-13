import os, sys
from PIL import Image

# 用法: python3 normalize.py <episode_dir> <src>=<role> ...
# 把 AI 出图的近白背景统一压到 #F8F8F8，存为 episode_dir/assets/<role>.png
EP = os.path.abspath(sys.argv[1])
A = os.path.join(EP, 'assets')
os.makedirs(A, exist_ok=True)
TARGET = (248, 248, 248)

for arg in sys.argv[2:]:
    src, role = arg.rsplit('=', 1)
    im = Image.open(src).convert('RGB')
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if 0.299*r + 0.587*g + 0.114*b > 200:
                px[x, y] = TARGET
    out = os.path.join(A, role + '.png')
    im.save(out)
    print(role, im.size, '->', out)
