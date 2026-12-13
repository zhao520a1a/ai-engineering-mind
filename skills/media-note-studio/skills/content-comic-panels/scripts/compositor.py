import json, math, random, os, base64, sys

# 用法: python3 compositor.py <episode_dir> [storyboard.json 文件名]
# episode_dir 下需有 assets/art_*.png，输出到 panels/
EP = SB = OUT = ASSETS = None

# 其他版式脚本 import 本模块时只取笔触与排字函数，不触发整册排字
if os.path.basename(sys.argv[0]).startswith('compositor'):
    EP = os.path.abspath(sys.argv[1])
    SB = os.path.join(EP, sys.argv[2] if len(sys.argv) > 2 else 'storyboard.json')
    OUT = os.path.join(EP, 'panels')
    ASSETS = os.path.join(EP, 'assets')
    os.makedirs(OUT, exist_ok=True)

W, H = 1080, 1440
BG = '#F8F8F8'
INK = '#111111'
FONT = 'PingFang SC'

def wobbly_pts(p0, p1, seed, jit=3.5, step=34, bow=0.0):
    rnd = random.Random(seed)
    L = math.hypot(p1[0]-p0[0], p1[1]-p0[1])
    n = max(2, int(L / step))
    dx, dy = (p1[0]-p0[0])/L, (p1[1]-p0[1])/L
    nx, ny = -dy, dx
    b = rnd.uniform(-bow, bow)
    pts = []
    for k in range(n + 1):
        t = k / n
        off = rnd.uniform(-jit, jit) + b * math.sin(math.pi * t)
        pts.append((p0[0]+dx*L*t+nx*off, p0[1]+dy*L*t+ny*off))
    return pts


def path_of(pts, close=False):
    d = 'M %.1f %.1f ' % pts[0] + ' '.join('L %.1f %.1f' % p for p in pts[1:])
    return d + (' Z' if close else '')


def rough_border(x, y, w, h, seed, over=30, jit=6.0):
    c = [(x, y), (x+w, y), (x+w, y+h), (x, y+h)]
    strokes = []
    for k in range(4):
        p0, p1 = c[k], c[(k+1) % 4]
        dx, dy = p1[0]-p0[0], p1[1]-p0[1]
        L = math.hypot(dx, dy)
        ux, uy = dx/L, dy/L
        q0 = (p0[0]-ux*over, p0[1]-uy*over)
        q1 = (p1[0]+ux*over, p1[1]+uy*over)
        strokes.append(path_of(wobbly_pts(q0, q1, seed+k, jit=jit, bow=10)))
    return strokes


def rough_rect(x, y, w, h, seed, jit=4.0):
    c = [(x, y), (x+w, y), (x+w, y+h), (x, y+h)]
    pts = []
    for k in range(4):
        pts += wobbly_pts(c[k], c[(k+1) % 4], seed+k, jit=jit, step=28)[:-1]
    return path_of(pts, close=True)


def burst_poly(cx, cy, rx, ry, seed, spikes=13, amp=0.30):
    rnd = random.Random(seed)
    pts = []
    N = spikes * 2
    for k in range(N):
        a = 2*math.pi*k/N - math.pi/2
        f = 1.0 + (amp*rnd.uniform(0.7, 1.25) if k % 2 else 0.0)
        pts.append((cx+rx*f*math.cos(a), cy+ry*f*math.sin(a)))
    return path_of(pts, close=True)


def round_bubble(cx, cy, rx, ry, seed):
    rnd = random.Random(seed)
    pts = []
    N = 18
    for k in range(N):
        a = 2*math.pi*k/N
        f = 1.0 + rnd.uniform(-0.06, 0.06)
        pts.append((cx+rx*f*math.cos(a), cy+ry*f*math.sin(a)))
    return path_of(pts, close=True)


def bubble_tail(cx, cy, rx, ry, tx, ty, seed):
    rnd = random.Random(seed)
    a = math.atan2(ty-cy, tx-cx)
    spread = 0.35
    p1 = (cx+rx*0.92*math.cos(a-spread), cy+ry*0.92*math.sin(a-spread))
    p2 = (cx+rx*0.92*math.cos(a+spread), cy+ry*0.92*math.sin(a+spread))
    tip = (tx+rnd.uniform(-6, 6), ty+rnd.uniform(-6, 6))
    return path_of([p1, tip, p2])

def wrap(text, per_line):
    lines, cur = [], ''
    for ch in text:
        cur += ch
        if len(cur) >= per_line:
            lines.append(cur); cur = ''
    if cur: lines.append(cur)
    PUNCT = '，。！？、；：」』'
    for k in range(1, len(lines)):
        while lines[k] and lines[k][0] in PUNCT:
            lines[k-1] += lines[k][0]
            lines[k] = lines[k][1:]
    return [l for l in lines if l]

def text_w(s, size):
    return sum(size if ord(ch) > 0x2E80 else size * 0.55 for ch in s)

def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

def text_block(lines, x, y, lh, size, weight, anchor):
    out = []
    for k, ln in enumerate(lines):
        out.append('<text x="%d" y="%d" font-family="%s" font-size="%d" font-weight="%d" fill="%s" text-anchor="%s">%s</text>'
                   % (x, y+k*lh, FONT, size, weight, INK, anchor, esc(ln)))
    return out


sb = json.load(open(SB)) if SB else {'panels': []}
for p in sb['panels']:
    i = p['i']
    frames = p.get('frames') or [{'art': 'art_%02d' % i, 'box': [64, 64, W-128, H-128]}]
    svg = []
    svg.append('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="%d" height="%d" viewBox="0 0 %d %d">' % (W, H, W, H))
    svg.append('<rect width="%d" height="%d" fill="%s"/>' % (W, H, BG))
    for fi, f in enumerate(frames):
        fp = os.path.join(ASSETS, f['art'] + '.png')
        if not os.path.exists(fp):
            print('panel_%02d frame %s missing' % (i, f['art']))
            continue
        uri = 'data:image/png;base64,' + base64.b64encode(open(fp, 'rb').read()).decode()
        x, y, w, h = f['box']
        svg.append('<image x="%d" y="%d" width="%d" height="%d" preserveAspectRatio="xMidYMid slice" href="%s"/>'
                   % (x, y, w, h, uri))
        svg.append('<path d="%s" fill="none" stroke="%s" stroke-width="6" stroke-linejoin="round"/>'
                   % (rough_rect(x, y, w, h, seed=i*11+7+fi), INK))
        fc = f.get('cap')
        if fc:
            fs = max(24, min(46, int((w-40)/max(1, len(fc)))))
            sh = fs + 24
            svg.append('<path d="%s" fill="%s" stroke="%s" stroke-width="5" stroke-linejoin="round"/>'
                       % (rough_rect(x+8, y+h-sh-8, w-16, sh, seed=i*11+7+fi*3), BG, INK))
            svg.extend(text_block([fc], int(x+w/2), int(y+h-26), 1, fs, 700, 'middle'))
    for s in rough_border(40, 40, W-80, H-80, seed=i*7+3):
        svg.append('<path d="%s" fill="none" stroke="%s" stroke-width="8" stroke-linecap="round"/>' % (s, INK))

    cap = p['caption']
    cap_lines = cap.split('\n') if '\n' in cap else wrap(cap, 13)
    lh = 62
    per = max(len(l) for l in cap_lines)
    bw = per*46 + 64
    bh = len(cap_lines)*lh + 44
    bx, by = 76, 84
    svg.append('<path d="%s" fill="%s" stroke="%s" stroke-width="6" stroke-linejoin="round"/>'
               % (rough_rect(bx, by, bw, bh, seed=i*11+1), BG, INK))
    svg.extend(text_block(cap_lines, bx+32, by+62, lh, 46, 700, 'start'))

    tag = p.get('tag')
    if tag:
        tsize = 42
        tw2, th2 = len(tag)*tsize + 56, tsize + 40
        tx, ty = W - 76 - tw2, 84
        svg.append('<path d="%s" fill="%s" stroke="%s" stroke-width="6" stroke-linejoin="round"/>'
                   % (rough_rect(tx, ty, tw2, th2, seed=i*11+2), BG, INK))
        svg.extend(text_block([tag], int(tx+tw2/2), ty+th2-16, 1, tsize, 700, 'middle'))

    if p.get('dialog'):
        segs = [s for s in p['dialog'].split('｜') if s.strip()]
        types = p.get('bubble_types', [])
        n = len(segs)
        for si, seg in enumerate(segs):
            btype = types[si] if si < len(types) else 'round'
            if btype == 'shout':
                dl = wrap(seg, 11)
                lh = 58
                a = max(text_w(l, 44) for l in dl) / 2 + 22
                b = lh * (len(dl) - 1) / 2 + 44 / 2 + 22
                rx = int(max(a * 1.6, 90))
                ry = int(max(b * 1.6, 84))
                if n > 1 and si == 0:
                    cx, cy = 90+rx, 330+ry
                else:
                    cx, cy = W-90-rx, 1320-ry
                svg.append('<path d="%s" fill="%s" stroke="%s" stroke-width="7" stroke-linejoin="round"/>'
                           % (burst_poly(cx, cy, rx, ry, seed=i*13+5+si*3), BG, INK))
                svg.extend(text_block(dl, int(cx), int(cy - lh*(len(dl)-1)/2 + 15), lh, 44, 700, 'middle'))
            else:
                dl = wrap(seg, 10)
                lh = 56
                a = max(text_w(l, 44) for l in dl) / 2 + 18
                b = lh * (len(dl) - 1) / 2 + 44 / 2 + 18
                rx = int(max(a * 1.6, 66))
                ry = int(max(b * 1.6, 62))
                if n > 1 and si == 0:
                    cx, cy = 90+rx, 330+ry
                    tail = (cx+rx*0.5, cy+ry+70)
                else:
                    cx, cy = W-90-rx, 1310-ry
                    tail = (cx-rx*0.4, cy-ry-70)
                svg.append('<path d="%s" fill="%s" stroke="%s" stroke-width="6" stroke-linejoin="round"/>'
                           % (bubble_tail(cx, cy, rx, ry, tail[0], tail[1], seed=i*17+si), BG, INK))
                svg.append('<path d="%s" fill="%s" stroke="%s" stroke-width="7" stroke-linejoin="round"/>'
                           % (round_bubble(cx, cy, rx, ry, seed=i*13+5+si*3), BG, INK))
                svg.extend(text_block(dl, int(cx), int(cy - lh*(len(dl)-1)/2 + 15), lh, 44, 600, 'middle'))
    svg.append('</svg>')
    open(os.path.join(OUT, 'panel_%02d.svg' % i), 'w').write('\n'.join(svg))
    print('panel_%02d.svg' % i, 'cap_lines=%d' % len(cap_lines))
