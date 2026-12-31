"""Street furniture, trees, railings, artworks and boats."""
from kit import *; import pickle, sys
D = pickle.load(open(f'{HERE}/data/surfaces.pkl', 'rb')); ROAD = D['road']; BUILT = unary_union([p.buffer(0) for b in load('building') for p in polys(b['g'])])
CORE = box(-430, -300, 560, 130); EXTRA = []; Gh = lambda x, z: H(float(x), float(z)) + .11
def free(x, z, r=.6): q = Point(x, z); return CORE.contains(q) and not ROAD.buffer(r).contains(q) and BUILT.distance(q) > r + .4 and not river.contains(q)

# The north bank, west to east.
bank = max((r for p in polys(river) for r in [p.exterior]), key=lambda r: r.length); north = [c for c in bank.segmentize(3).coords if -430 < c[0] < 700 and c[1] < (128 if c[0] < -300 else 60 - (c[0] + 200) * .28 if c[0] < 100 else -60)]; north.sort(); NB = LineString(north).simplify(.4)
def along(line, step, off, a=None, b=None):
    """Points beside the bank: `off` metres inland."""
    s = 0; o = line.parallel_offset(off, 'left') if False else None
    while s < line.length:
        p, q = np.array(line.interpolate(s).coords[0]), np.array(line.interpolate(min(s + 1, line.length)).coords[0]); s += step; d = q - p
        if np.linalg.norm(d) < .01: continue
        d /= np.linalg.norm(d); n = np.array([d[1], -d[0]]); w = p + n * off
        if (a is None or w[0] > a) and (b is None or w[0] < b): yield w, d, n

def rail(M, solid):
    """The Quayside's black posts with rounded caps and two round rails, on a stone edge; dark timber fenders below."""
    c = list(NB.segmentize(2.4).coords)
    for a, b in zip(c, c[1:]):
        a, b = np.array(a), np.array(b); d = b - a; L = np.linalg.norm(d)
        if L < .3 or L > 4: continue
        n = np.array([d[1], -d[0]]) / L; a2, b2 = a + n * .75, b + n * .75; A, B = V(a2[0], Gh(*a2), a2[1]), V(b2[0], Gh(*b2), b2[1]); u = V(0, 1, 0); m = 'gloss_black'
        if L > 1.2: M.tube(m, [A, A + u * .05, A + u * .06, A + u * .84, A + u * .85, A + u * .89, A + u * .90, A + u * .99, A + u * 1.06, A + u * 1.10], [.21, .21, .115, .115, .14, .14, .11, .135, .10, .02], 14)
        [M.tube(m, [A + u * h, B + u * h], .032, 7, False) for h in (.42, .78)]
        solid.quad('concrete', A - u * .5, B - u * .5, B + u * 1.4, A + u * 1.4)
    for w, d, n in along(NB, 3.1, -.22, -420, 690): t = Gh(*(w + n * 1.5)); M.box('timber_dark', V(w[0], t / 2 - .3, w[1]), (.36, t + .5, .42), [V(d[0], 0, d[1]), V(0, 1, 0), np.cross(V(d[0], 0, d[1]), V(0, 1, 0))])

def palm(M, w, seed):
    r = random.Random(seed); p = V(w[0], Gh(*w), w[1]); M.box('timber', p + V(0, .45, 0), (1.5, .9, 1.5)); M.box('bark', p + V(0, .91, 0), (1.3, .05, 1.3)); h = r.uniform(3.2, 4.2); M.tube('bark', [p + V(0, .9, 0), p + V(.05, .9 + h * .5, 0), p + V(.1, .9 + h, .05)], [.17, .15, .19], 10); t = p + V(.1, .95 + h, .05)
    for i in range(26):
        a = i * 2.4; e = 1.25 - i * .075; f = V(math.cos(a), 0, math.sin(a)); s = np.cross(f, V(0, 1, 0)); L = r.uniform(.9, 1.15); q = t + (f * math.cos(e) + V(0, math.sin(e), 0)) * L; M.bar('palm', t, q, .03)
        for k in np.linspace(-1.25, 1.25, 15):      # a fan of narrow blades, drooping at the tips
            v = (f * math.cos(e) + V(0, math.sin(e), 0)) * math.cos(k) + s * math.sin(k); tip = q + v * .85 - V(0, .22, 0); x = unit(np.cross(v, V(0, 1, .1))) * .035; M.tri_soup('palm', [q - x * .4, q + x * .4, tip], [(0, 1, 0)] * 3, [(0, 0)] * 3, (0, 1, 2), (r.uniform(.8, 1.2),) * 3 + (1,))

def tree(kind, seed, h=7.5, fairy=False):
    M = Mesh(); r = random.Random(seed); t = [V(0, 0, 0)]
    for i in range(5): t.append(t[-1] + V(r.uniform(-.09, .09), h * .12, r.uniform(-.09, .09)))
    M.tube('bark', t, [.13, .11, .10, .09, .08, .07], 8); top = t[-1]; tips = []
    for i in range(9):
        a = i * 2.4 + r.random(); e = r.uniform(.35, 1.15); L = h * r.uniform(.24, .40); d = V(math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)); b0 = t[3] + (top - t[3]) * r.random(); m = b0 + d * L * .55; e2 = m + (d + V(0, .35, 0)) * L * .5; M.tube('bark', [b0, m, e2], [.05, .035, .015], 5, False); tips += [(m, .8), (e2, 1.0)]
        for k in range(2): g = d + V(r.uniform(-.7, .7), r.uniform(-.1, .6), r.uniform(-.7, .7)); q = m + unit(g) * L * .5; M.tube('bark', [m, q], [.025, .01], 4, False); tips.append((q, .9))
    cen = V(0, h * .68, 0)
    for q, s in tips:
        for k in range(5):
            a = r.random() * 6.28; e = r.uniform(-.7, .7); x = V(math.cos(a), 0, math.sin(a)); y = unit(V(-math.sin(a) * math.sin(e), math.cos(e), math.cos(a) * math.sin(e))); w = h * .115 * s * r.uniform(.8, 1.25); c = q + V(r.uniform(-.3, .3), r.uniform(-.2, .3), r.uniform(-.3, .3)); v = r.uniform(.75, 1.15)
            P = [c - x * w - y * w, c + x * w - y * w, c + x * w + y * w, c - x * w + y * w]; o = len(M._b('leaves')['p']); M.tri_soup('leaves', P, [tuple(unit(unit(z - cen) + V(0, .35, 0))) for z in P], [(0, 1), (1, 1), (1, 0), (0, 0)], (0, 1, 2, 0, 2, 3), (min(v, 1), min(v, 1), min(v, 1) * .95, 1))
    if fairy:      # small lights wound tightly up the leaning trunk
        for k in range(110):
            q = .25 + k * .031; j = min(int(q / (h * .12)), 4); f = q / (h * .12) - j; c = t[j] + (t[j + 1] - t[j]) * f; a = k * .85; rr = .135 - .012 * (j + f); M.box('fairy', c + V(math.cos(a) * rr, 0, math.sin(a) * rr), (.018, .018, .018))
    M.save('prop_tree_' + kind + ('_lit' if fairy else ''), None, False)

def lamp_post(M, w, toward, h=8., arm=1.6, two=False):
    p = V(w[0], Gh(*w), w[1]); t = unit(V(toward[0], 0, toward[1])); M.tube('gloss_black', [p, p + V(0, h, 0)], [.095, .055], 10); M.cyl('gloss_black', p, .14, .9, 10); X = [t, V(0, 1, 0), np.cross(t, V(0, 1, 0))]
    for s in ((1, -1) if two else (1,)): M.bar('gloss_black', p + V(0, h - .05, 0), p + V(0, h + .12, 0) + t * s * arm, .06); c = p + V(0, h + .12, 0) + t * s * (arm + .25); M.box('gloss_black', c, (.75, .09, .3), X); M.box('lamp', c - V(0, .055, 0), (.6, .03, .22), X); lamp(c - V(0, .1, 0), '#ffe6c4', 5.5, 19, angle=66)

def boat(M, c, x, L, hull, kind):
    """A moored boat with a proper shaped hull. kind: fishing, cruiser or river (trip boat)."""
    u = V(0, 1, 0); z = np.cross(x, u); X = [x, u, z]; B_ = L * (.15 if L < 20 else .10); f = .075 * L if L < 20 else 1.5; at = lambda a, h, s=0.: c + x * a * L + u * h + z * s
    T = np.linspace(-.5, .5, 25); half = lambda t: B_ * (1 - max(0, (t + .06) / .56) ** 2.3) * (.9 + .1 * min(1, (t + .5) / .3)) + .03; sheer = lambda t: f * (1 + .55 * max(0, t + .1) ** 1.6 * 2)
    def face(mat, q, out):
        m = np.cross(q[1] - q[0], q[2] - q[0]); M.quad(mat, *(q if m @ out > 0 else q[::-1]))
    for a, b in zip(T, T[1:]):
        for s in (-1, 1):
            low = lambda t: at(t - .03 * max(0, t), -.4, s * half(t) * .72); mid = lambda t: at(t - .012 * max(0, t), .22, s * half(t) * .86); top = lambda t: at(t, sheer(t), s * half(t)); o = z * s
            face('paint_red' if hull != 'paint_red' else 'black', [low(a), low(b), mid(b), mid(a)], o); face(hull, [mid(a), mid(b), top(b), top(a)], o); face('steel_white', [top(a), top(b), top(b) + u * .3, top(a) + u * .3], o); face('steel_white', [top(a) - z * s * .1, top(b) - z * s * .1, top(b) - z * s * .1 + u * .3, top(a) - z * s * .1 + u * .3], -o); M.bar('timber', top(a) + u * .32, top(b) + u * .32, .16, .06)
        face('timber', [at(a, sheer(a) - .02, -half(a)), at(b, sheer(b) - .02, -half(b)), at(b, sheer(b) - .02, half(b)), at(a, sheer(a) - .02, half(a))], u)
    h = half(-.5); face(hull, [at(-.5, -.4, -h * .72), at(-.5, -.4, h * .72), at(-.5, f + .3, h), at(-.5, f + .3, -h)], -x)
    def cabin(a0, a1, y, ht, wd, rake=.6, win=(.45, .85), mat='steel_white'):
        """Deckhouse with raked ends and a band of windows."""
        lo_, hi_ = a0 * L, a1 * L; P = lambda a, v, s, e=0.: c + x * a + u * (y + v * ht) + z * s * (wd / 2 * (1 - .10 * v) + e); fr = lambda v: hi_ - rake * v * ht; bk = lambda v: lo_ + .12 * v * ht
        for s in (-1, 1):
            face(mat, [P(bk(0), 0, s), P(fr(0), 0, s), P(fr(1), 1, s), P(bk(1), 1, s)], z * s); k = max(2, int((hi_ - lo_) / 1.5)); A = np.linspace(bk(win[0]) + .25, fr(win[1]) - .25, k + 1)
            for p, q in zip(A, A[1:]): face('glass_dark', [P(p + .06, win[0], s, .02), P(q - .06, win[0], s, .02), P(q - .06, win[1], s, .02), P(p + .06, win[1], s, .02)], z * s)
        face(mat, [P(fr(0), 0, -1), P(fr(0), 0, 1), P(fr(1), 1, 1), P(fr(1), 1, -1)], x); face(mat, [P(bk(0), 0, -1), P(bk(0), 0, 1), P(bk(1), 1, 1), P(bk(1), 1, -1)], -x); g = lambda v, s: P(fr(v) + .03, v, s * .88); face('glass_dark', [g(win[0], -1), g(win[0], 1), g(win[1], 1), g(win[1], -1)], x)
        M.box(mat, c + x * ((bk(1) + fr(1)) / 2 + .1) + u * (y + ht + .05), (fr(1) - bk(1) + .5, .1, wd * .98), X); return y + ht + .1
    y = f
    if kind == 'fishing': r = cabin(-.02, .2, y, 2.1, B_ * 1.15, .1); M.tube('timber', [at(-.08, y), at(-.08, r + 3.4)], .07, 8); M.bar('timber', at(-.08, y + 1.2), at(-.42, r + 1.8), .09, .09); M.bar('steel', at(-.08, r + 3.3), at(.47, sheer(.47)), .02); M.bar('steel', at(-.08, r + 3.3), at(-.42, r + 1.8), .02); [M.box(('paint_blue', 'paint_red', 'paint_yellow')[i], at(-.3 + i * .07, y + .25, .4 * (i - 1)), (.7, .5, .5), X) for i in range(3)]
    elif kind == 'cruiser': r = cabin(-.3, .26, y, 1.7, B_ * 1.55, 1.2); r2 = cabin(-.22, .06, r, 1.35, B_ * 1.25, .9, (.35, .85)); M.tube('steel_white', [at(-.2, r2), at(-.2, r2 + 1.6)], .05, 6); M.box('steel_white', at(-.2, r2 + 1.1), (.2, .18, 1.1), X)
    else: r = cabin(-.4, .3, y, 2.3, B_ * 1.6, .5); [M.bar('steel_white', at(t, r, s * B_ * .74), at(t, r + 1.05, s * B_ * .74), .05, .05) for t in np.linspace(-.39, .1, 12) for s in (-1, 1)]; [M.bar('steel_white', at(-.39, r + q, s * B_ * .74), at(.1, r + q, s * B_ * .74), .05, .05) for q in (.55, 1.05) for s in (-1, 1)]; cabin(.11, .22, r, 2.0, B_ * 1.0, .2)
    for t in np.linspace(.12, .49, 8):      # bow rail and fenders
        for s in (-1, 1): M.bar('steel', at(t, sheer(t) + .3, s * half(t) * .95), at(t, sheer(t) + 1.0, s * half(t) * .95), .03)
    for a, b in zip(np.linspace(.12, .49, 8), np.linspace(.12, .49, 8)[1:]): [M.bar('steel', at(a, sheer(a) + 1.0, s * half(a) * .95), at(b, sheer(b) + 1.0, s * half(b) * .95), .035) for s in (-1, 1)]
    for t in (-.3, -.05, .15): [M.tube('white', [at(t, f - .75, s * (half(t) + .14)), at(t, f - .05, s * (half(t) + .14))], .13, 8) for s in (-1, 1)]

def bench(M, w, d):
    p = V(w[0], Gh(*w), w[1]); x = V(d[0], 0, d[1]); X = [x, V(0, 1, 0), np.cross(x, V(0, 1, 0))]
    for s in (-.75, .75): M.box('sandstone_pale', p + x * s + V(0, .2, 0), (.3, .42, .48), X)
    for k in (-.18, -.06, .06, .18): M.box('timber', p + X[2] * k + V(0, .45, 0), (2.0, .05, .1), X)

def bus_stop(M, w, d):
    p = V(w[0], Gh(*w), w[1]); x = V(d[0], 0, d[1]); z = np.cross(x, V(0, 1, 0)); X = [x, V(0, 1, 0), z]
    for s in (-1.8, 0, 1.8): M.box('alu_dark', p + x * s + V(0, 1.2, 0), (.08, 2.4, .08), X)
    M.box('alu_dark', p + z * .6 + V(0, 2.45, 0), (4.0, .1, 1.5), X); M.box('alu_dark', p + z * .15 + V(0, .5, 0), (3.2, .05, .35), X)
    for s in (-.9, .9): q = p + x * s; M.quad('clear', q - x * .85 + V(0, .2, 0), q + x * .85 + V(0, .2, 0), q + x * .85 + V(0, 2.3, 0), q - x * .85 + V(0, 2.3, 0))
    # The advert panel: a dark case with a simple made-up poster on each side.
    c = p + x * 1.95 + z * .6 + V(0, 1.3, 0); k = int(abs(w[0] * 7 + w[1] * 13)) % 4; ink = [('paint_green', 'paint_yellow'), ('bridge_red', 'sign_white'), ('paint_yellow', 'gloss_black'), ('sign_white', 'paint_green')][k]
    M.box('alu_dark', c, (.12, 2.0, 1.3), X); M.box('sign_white', c, (.13, 1.8, 1.12), X); M.box(ink[0], c + V(0, .22, 0), (.14, 1.3, 1.06), X)
    for sg in (-1, 1): M.tube(ink[1], [c + x * sg * .06 + V(0, .32, 0), c + x * sg * .08 + V(0, .32, 0)], .34, 24)
    M.box(ink[0], c + V(0, .32 - .17 * (k % 2), 0) , (.17, .1, .5), X); [M.box('gloss_black', c + V(0, y, 0), (.14, h, l), X) for y, h, l in ((-.56, .09, .8), (-.70, .04, .62), (-.78, .04, .5))]
    lamp(p + z * .7 + V(0, 2.35, 0), '#eef4ff', 1.3, 6, angle=75, seen=110)

def signal(M, w, face):
    p = V(w[0], Gh(*w), w[1]); f = V(face[0], 0, face[1]); x = np.cross(V(0, 1, 0), f); X = [x, V(0, 1, 0), f]; M.tube('alu_dark', [p, p + V(0, 3.4, 0)], .057, 10); c = p + V(0, 2.85, 0) + f * .18; M.box('black', c, (.36, 1.1, .2), X); M.box('black', c - f * .06, (.56, 1.3, .03), X)
    for k, m in enumerate(('signal_off', 'signal_off', 'signal_green')): q = c + V(0, .33 - .33 * k, 0) + f * .1; M.tube(m, [q, q + f * .02], .1, 14); M.box('black', q + f * .1 + V(0, .11, 0), (.24, .02, .2), X)

def main():
    M, solid = Mesh(), Mesh(); rnd = random.Random(4); rail(M, solid); trees = []
    # The avenue of trees and the lamps along the promenade.
    for i, (w, d, n) in enumerate(along(NB, 9, 8.2, -150, 505)):
        if free(*w, 1.0): trees.append((w, i))
    for i, (w, d, n) in enumerate(along(NB, 22, 4.2, -395, 690)):
        if free(*w, .4): lamp_post(M, w, n, 6.0, .9)
    for i, (w, d, n) in enumerate(along(NB, 22, 2.6, -380, 690)):
        w = w + d * 9
        if free(*w, .4): bench(M, w, d)
    for i, (w, d, n) in enumerate(along(NB, 7, 13, -380, 505)):      # bollards beside the river road
        for off in (0,):
            q = Point(*w)
            if free(*w, .3) and ROAD.distance(q) < 5: a, b = ROAD.exterior if ROAD.geom_type == 'Polygon' else None, None
    for r in load('segment'):       # tall lamps along the main roads
        if r['subtype'] == 'road' and r['class'] in ('secondary', 'unclassified', 'primary', 'trunk') and not flag(r, 'is_bridge') and not flag(r, 'is_tunnel'):
            for g in getattr(r['g'], 'geoms', [r['g']]):
                for k, s in enumerate(np.arange(8, g.length, 30)):
                    p, q = np.array(g.interpolate(s).coords[0]), np.array(g.interpolate(min(s + 1, g.length)).coords[0]); d = q - p
                    if np.linalg.norm(d) < .01: continue
                    d /= np.linalg.norm(d); sd = 1 if k % 2 else -1; n = np.array([-d[1], d[0]]) * sd; w = p + n * 4.7
                    if free(*w, .35) and all(math.dist(w, o) > 14 for o in EXTRA): EXTRA.append(tuple(w)); lamp_post(M, w, -n, 8.5, 1.5)
    for r in load('infrastructure'):
        g = r['g'].centroid; w = np.array([g.x, g.y]); c = r['class']
        if not CORE.contains(g) or r['g'].geom_type != 'Point': continue
        near = min((s for s in load_roads), key=lambda s: s.distance(g)); t = near.project(g); a, b = np.array(near.interpolate(max(t - 1, 0)).coords[0]), np.array(near.interpolate(min(t + 1, near.length)).coords[0]); d = (b - a) / max(np.linalg.norm(b - a), .01); to = np.array(near.interpolate(t).coords[0]) - w; dist = np.linalg.norm(to)
        if c in ('traffic_signals', 'crossing') and dist < 2:
            for s in (-1, 1):
                q = w + np.array([-d[1], d[0]]) * s * 4.4
                if free(*q, .25): signal(M, q, d * s) if c == 'traffic_signals' else None
        elif c == 'bench' and free(*w, .4): bench(M, w, d)
        elif c == 'bus_stop' and dist < 14:
            q = w if free(*w, .8) else w - to / max(dist, .1) * (6.4 - dist) if dist > .2 else w
            if free(*q, .7): bus_stop(M, q, d if np.cross(V(d[0], 0, d[1]), V(0, 1, 0)) @ V(to[0], 0, to[1]) > 0 else -d)
        elif c == 'waste_basket' and free(*w, .3): p = V(w[0], Gh(*w), w[1]); M.cyl('alu_dark', p, .28, .95, 14); M.cyl('steel', p + V(0, .95, 0), .3, .08, 14)
        elif c == 'bollard' and free(*w, .2): p = V(w[0], Gh(*w), w[1]); M.cyl('steel', p, .085, 1.0, 12)
        elif c == 'post_box' and free(*w, .2): p = V(w[0], Gh(*w), w[1]); M.cyl('paint_red', p, .23, 1.35, 18); M.cyl('paint_red', p + V(0, 1.35, 0), .27, .1, 18); M.cyl('black', p - V(0, .01, 0), .25, .22, 18)
        elif c == 'bicycle_parking' and free(*w, .5):
            for k in range(4): p = V(w[0], Gh(*w), w[1]) + V(d[0], 0, d[1]) * k * .9; o = V(-d[1], 0, d[0]) * .4; M.tube('steel', [p - o, p - o + V(0, .7, 0), p - o * .7 + V(0, .8, 0), p + o * .7 + V(0, .8, 0), p + o + V(0, .7, 0), p + o], .024, 7, False)
    for r in load('land'):
        g = r['g']
        if r['class'] == 'tree' and free(g.x, g.y, .4): trees.append(((g.x, g.y), len(trees)))
        elif r['class'] == 'tree_row':
            for l in getattr(g, 'geoms', [g]):
                for s in np.arange(2, l.length, 8): q = l.interpolate(s); free(q.x, q.y, .4) and trees.append(((q.x, q.y), len(trees)))
    for p in polys(D['green'].intersection(box(-430, -330, 700, 330))):      # and the grass banks
        for k in range(int(min(p.area / 160, 40))):
            x0, z0, x1, z1 = p.bounds; q = Point(rnd.uniform(x0, x1), rnd.uniform(z0, z1))
            if p.buffer(-2).contains(q) and BUILT.distance(q) > 4: trees.append(((q.x, q.y), len(trees)))
    keep = []
    bank = random.Random(9)      # the wooded slope below the Glasshouse
    for _ in range(4000):
        x, y = bank.uniform(-230, 60), bank.uniform(118, 262); q = Point(x, y)
        if len(trees) < 290 and 6 < Gh(x, y) < 24 and BUILT.distance(q) > 4.5 and ROAD.distance(q) > 3.5 and not river.contains(q) and all((x - a) ** 2 + (y - b) ** 2 > 38 for (a, b), _ in trees): trees.append(((x, y), len(trees)))
    for w, i in trees:
        if all(math.dist(w, k[0]) > 4.5 for k in keep): keep.append((w, i))
    inst = [dict(model=f'prop_tree_{"abc"[i % 3]}' + ('_lit' if FRONT.distance(Point(w)) < 30 and w[0] < 110 else ''), at=[round(float(w[0]), 2), round(H(float(w[0]), float(w[1])) + .1, 2), round(float(w[1]), 2)], turn=round(rnd.random() * 6.28, 2), scale=round(rnd.uniform(1.25, 1.6) if FRONT.distance(Point(w)) < 30 else rnd.uniform(.85, 1.25), 2)) for w, i in keep]
    for w, i in keep:
        if FRONT.distance(Point(w)) < 30: p = V(w[0], Gh(*w), w[1]); M.box('iron', p + V(0, .004, 0), (1.3, .03, 1.3)); solid.cyl('concrete', p, .2, 3, 6)
        if FRONT.distance(Point(w)) < 30 and w[0] < 110:      # fairy lights wound round the trunks
            lamp(p + V(.5, .5, .5), '#fff0c8', 1.6, 9, to=(0, 1, 0), angle=55, seen=420)
    for i, (w, d, n) in enumerate(along(NB, 26, 3.4, -205, 60)):
        if free(*w, .8): palm(M, w, i); solid.box('concrete', V(w[0], Gh(*w) + .5, w[1]), (1.5, 1, 1.5))
    # Blacksmiths Needle: a tapering cone of forged iron panels.
    w = next(w for w, d, n in along(NB, 1, 5.5, 185, 700)); p = V(w[0], Gh(*w), w[1]); M.cyl('setts', p, 2.4, .18, 24); solid.cyl('concrete', p, 1.0, 4, 8)
    for k in range(6):
        a = k * math.pi / 3; M.tube('iron', [p + V(math.cos(a + t * 1.2) * .85 * (1 - t) ** .9, .18 + 7.6 * t, math.sin(a + t * 1.2) * .85 * (1 - t) ** .9) for t in np.linspace(0, .98, 16)], .035, 6, False)
    for t in np.linspace(.05, .9, 7): M.tube('iron', [p + V(math.cos(a) * .85 * (1 - t) ** .9, .18 + 7.6 * t, math.sin(a) * .85 * (1 - t) ** .9) for a in np.linspace(0, 2 * math.pi, 17)], .028, 5, False)
    # Swirle Pavilion: an open stone ring of columns with a gold globe on top.
    w = next(w for w, d, n in along(NB, 1, 8, 292, 700)); p = V(w[0], Gh(*w), w[1]); M.cyl('sandstone_pale', p, 4.2, .3, 28)
    for k in range(8): a = k * math.pi / 4 + .2; q = p + V(math.cos(a) * 3.2, .3, math.sin(a) * 3.2); M.cyl('sandstone_pale', q, .36, 4.2, 14, .31); solid.cyl('concrete', q, .5, 4, 6)
    M.tube('sandstone_pale', [p + V(math.cos(a) * 3.2, 4.75, math.sin(a) * 3.2) for a in np.linspace(0, 2 * math.pi, 33)], .5, 8, False)
    for k in range(4): a = k * math.pi / 4 + .2; M.tube('steel', [p + V(math.cos(a) * 3.2 * math.cos(t), 5.1 + 1.7 * math.sin(t), math.sin(a) * 3.2 * math.cos(t)) for t in np.linspace(0, math.pi, 15)], .05, 6, False)
    c = p + V(0, 7.7, 0); M.tube('gold', [c + V(0, -.85 * math.cos(t), 0) for t in np.linspace(0, math.pi, 13)], [max(.01, .85 * math.sin(t)) for t in np.linspace(0, math.pi, 13)], 20, False); lamp(p + V(0, .5, 0), '#ffd9a0', 2.5, 10, 'omni')
    # River boats moored at the quay.
    for x, L, hull, kind in ((-262, 13, 'paint_red', 'fishing'), (-238, 15, 'steel_white', 'cruiser'), (-212, 11, 'paint_blue', 'fishing'), (-186, 12, 'steel_white', 'cruiser'), (-60, 28, 'paint_blue', 'river'), (400, 20, 'steel_white', 'cruiser')):
        w, d, n = next(q for q in along(NB, 1, -(1.6 + L * .12), x, 700)); boat(M, V(w[0], WATER_Y, w[1]), V(d[0], 0, d[1]), L, hull, kind)
    # Parked cars in the mapped bays beside the main street.
    cars = []; paint = ['1c2023', 'd8dadb', '7e858b', '24406e', '8c1d1d', 'b9bdc0', '33383c', 'e8e8e4', '3c5a4a']
    lanes = unary_union([LineString([(q[0], q[2]) for q in r]) for r in json.load(open(f'{HERE}/../assets/routes.json'))]).buffer(3.4)
    for r in load('infrastructure'):
        if r['class'] != 'parking' or r['g'].geom_type == 'Point': continue
        for p in polys(r['g']):
            if not box(-430, -330, 700, 330).intersects(p) or p.area < 60: continue
            e = ccw(p.minimum_rotated_rectangle.exterior.coords)[:4]; e = [np.array(k) for k in e]
            if np.linalg.norm(e[1] - e[0]) < np.linalg.norm(e[2] - e[1]): e = e[1:] + e[:1]
            d, n = e[1] - e[0], e[2] - e[1]; L, W = np.linalg.norm(d), np.linalg.norm(n); d, n = d / L, n / W; rows = [W / 2] if W < 11 else [3.0, W - 3.0]
            for o in rows:
                for t in np.arange(2.0, L - 1.5, 2.7):
                    c = e[0] + d * t + n * o; q = Point(c); f = LineString([c - n * 2.2, c + n * 2.2]).buffer(.95)
                    if rnd.random() < .62 and p.buffer(.5).contains(f) and not BUILT.intersects(f) and not lanes.intersects(f): cars.append(dict(at=[round(float(c[0]), 2), round(H(*map(float, c)) + (0 if ROAD.contains(q) else .11), 2), round(float(c[1]), 2)], turn=round(math.atan2(-n[0], -n[1]) + (math.pi if rnd.random() < .3 else 0), 3), paint=rnd.choice(paint)))
    for k, s in zip('abc', (3, 14, 27)): tree(k, s, 7.2 + s % 3); tree(k, s, 7.2 + s % 3, True)
    # The Millennium Bridge's arch is lit in changing colours after dark.
    A, B = V(99, 0, -62), V(139, 0, 34); sd = unit(np.cross(B - A, V(0, 1, 0))); sd = sd if sd[0] < 0 else -sd
    for k, u in enumerate(np.repeat(np.linspace(.04, .96, 15), 2)):
        q = 4 * u * (1 - u); lamp(A + (B - A) * u + sd * (17.5 * q + (-3.4 if k % 2 else 3.0)) + V(0, (2.5 if k % 2 else 1.0) + 46 * q, 0), ('#ff3aa8', '#b04cff', '#4a6bff', '#35b8ff', '#4a6bff', '#b04cff', '#ff3aa8')[min(6, k * 7 // 30)], 5, 15, 'omni', seen=900)
    M.save('street'); solid.save('solid_street'); json.dump([SIGNS, LAMPS], open(f'{HERE}/data/street_extra.json', 'w')); json.dump(dict(inst=inst, cars=cars), open(f'{HERE}/data/street_inst.json', 'w')); print(len(inst), 'trees', len(LAMPS), 'lamps', len(cars), 'parked cars')
load_roads = [q for s in load('segment') if s['subtype'] == 'road' and s['class'] in ('secondary', 'primary', 'trunk', 'unclassified', 'service', 'residential') for q in getattr(s['g'], 'geoms', [s['g']])]
if __name__ == '__main__': main()
