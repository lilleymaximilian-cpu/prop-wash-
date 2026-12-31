"""The corner by St Mary's Cathedral looking at Central Station, made by eye from the owner's own video: the garden and its statue, and the two buildings across the road."""
import math, random, shapely
from kit import *; import row, sculpt as sc
from shapely.geometry import Point, LineString, Polygon
U = V(0, 1, 0); st = 'stone_brown'; pale = 'stone_brown_pale'
G = lambda x, z: H(float(x), float(z))
def inset(r, d):
    """The outline moved in by d, corner for corner."""
    P = [np.array(p, float) for p in r]; o = []
    for a, b, c in zip(P[-1:] + P[:-1], P, P[1:] + P[:1]):
        u, v = unit(b - a), unit(c - b); n, m = np.array([u[1], -u[0]]), np.array([v[1], -v[0]]); k = n + m; k = k / max(1 + n @ m, .25); o.append(b + k * d)
    if not Polygon(r).contains(Point(o[0])): return inset(r, -d) if d > 0 else o
    return o
def rustic(F, u0, v0, u1, v1, m, d=.09, h=.42):
    """Deep-jointed stone blocks."""
    for j in range(int((v1 - v0) / h)): F.box(m, u0, v0 + j * h + .035, u1, v0 + (j + 1) * h, 0, d)
def crest(F, u, v, r=.8):
    """A carved wreath and shield."""
    M = F.M; P = [F.at(u + r * math.cos(a), v + r * math.sin(a), .1) for a in np.linspace(0, 2 * math.pi, 15)]; M.tube(pale, P, r * .2, 6, False); M.tube(pale, [F.at(u, v, 0), F.at(u, v, .24)], [r * .62, r * .4], 12)
    for a in np.arange(8) * math.pi / 4 + .4: M.tube(pale, [F.at(u + r * math.cos(a) * .95, v + r * math.sin(a) * .95, .1), F.at(u + r * math.cos(a) * 1.35, v + r * math.sin(a) * 1.35, .06)], [r * .2, .03], 6)

def town_wall(p, others, solid):
    """Tall Victorian corner building in weathered brown stone, over a pinkish ground floor."""
    M = Mesh(); r = tidy(p, .5); g = min(G(*q) for q in r) + .12; hi = max(G(*q) for q in r); GH = 5.0 + hi - g; fl = [(4.9, 'ped'), (3.9, 'plain'), (3.7, 'plain'), (3.3, 'small')]; T = GH + sum(f[0] for f in fl)
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); w = F.w; q = F.at(w / 2, 0, 1.); party = others.contains(Point(q[0], q[2])); F.rect(st, 0, -2, w, 0)
        if party or w < 2: F.rect(st, 0, 0, w, T); continue
        n = max(1, round(w / 3.7)); bw = w / n; ye = lambda u: G(*F.at(u, 0, .4)[[0, 2]]) + .1 - g; hs = []; door = n - 2 if n > 4 else -1
        for i in range(n):
            c = (i + .5) * bw; y = ye(c)
            if i == door: hs.append((c - .85, y, c + .85, y + 2.7))
            else: hs.append((c - .8, y + 1.45, c + .8, min(y + 3.75, GH - .7)))
        F.holes('sandstone_pink', hs, 0, 0, w, GH, .4)
        for i, h in enumerate(hs):
            if i == door: F.rect('timber_dark', *h, -.38); F.box('gloss_black', (h[0] + h[2]) / 2 - .02, h[1], (h[0] + h[2]) / 2 + .02, h[3], -.38, -.34); P = [((h[0] + h[2]) / 2 - 1.05 * math.cos(t), h[3] + .15 + 1.0 * math.sin(t)) for t in np.linspace(0, math.pi, 13)]; [M.bar('sandstone_pink', F.at(*x, .12), F.at(*y_, .12), .3, .24, up=F.n) for x, y_ in zip(P, P[1:])]; M.tri_soup('glass_shop', [F.at(*x, .02) for x in P], [F.n] * 13, [(x[0], x[1]) for x in P], sum([[0, k + 1, k] for k in range(1, 12)], []), (.4, .2, .1, 1)); [F.box('sandstone_pink', x - .2, h[1], x + .2, h[3] + .2, 0, .26, skip='') for x in (h[0] - .2, h[2] + .2)]
            else: F.window(*h, -.36, 'alu_white', 3, splits=[.25, .5, .75], bar=.035)
            u0, u1 = i * bw, (i + 1) * bw; [rustic(F, x0, ye((x0 + x1) / 2), x1, GH - .75, 'sandstone_pink') for x0, x1 in ((u0, h[0] - .06), (h[2] + .06, u1)) if x1 - x0 > .15]
        F.box(pale, 0, GH - .5, w, GH, 0, .3, skip='')
        k = max(1, round(n * .42)) * bw if n > 4 else 0      # the grander half has tall arched windows on the first floor
        a2 = F.at(k, 0)
        for (e0, e1), first in (((F.a, a2), 'arch'), ((a2, F.b), 'ped')):
            if np.linalg.norm(e1 - e0) > 1: row.classic(Face(M, tuple(e0[[0, 2]]), tuple(e1[[0, 2]]), g + GH), [(4.9, first)] + fl[1:], bw, wall=st, trim=pale, win=1.35, uplit=False, pil=first == 'arch')
        [M.tube('gloss_black', [F.at(u, GH, .2), F.at(u, T - .6, .2)], .07, 6) for u in ((k, w - .5) if k else (w - .5,))]
        if k: crest(F, k + (w - k) / 2, GH + 4.9 + 3.9 + 1.9, .62)
    i1, i2 = inset(r, 1.7), inset(r, 1.9); tp = g + T + .25
    for j, (a, b, c, d) in enumerate(zip(r, r[1:] + r[:1], i1[1:] + i1[:1], i1)):
        W = lambda q, y: V(q[0], tp + y, q[1]); q = [W(a, 0), W(b, 0), W(c, 3.6), W(d, 3.6)]; L = np.linalg.norm(q[1] - q[0]); M.quad('slate', *q, uv=[(0, 0), (L, 0), (L, -4), (0, -4)]); F = Face(M, a, b, tp); q_ = F.at(L / 2, 0, 1.); M.bar('lead', q[2], q[3], .3)
        if L < 5 or others.contains(Point(q_[0], q_[2])): continue
        for u in np.arange(max(1, round(L / 5.5))) * L / max(1, round(L / 5.5)) + L / max(1, round(L / 5.5)) / 2:
            F.box(pale, u - .95, .3, u + .95, 2.7, -1.6, -.12, skip=''); F.window(u - .6, .6, u + .6, 2.4, -.08, 'alu_white', 1, splits=[.5]); row.tri(F, pale, u, 2.7, 2.3, .8, .0)
    M.flat('lead', [tuple(q) for q in i1], tp + 3.6)
    for x, z in (i2[0], i2[2], i2[-1]): M.box(st, V(x, tp + 4.6, z), (1.8, 3.4, 1.1)); [M.cyl('sandstone_pink', V(x + k, tp + 6.3, z), .18, .7, 8) for k in (-.5, 0, .5)]
    solid.wall('concrete', r, g - 2, g + T); M.save('st_marys_place_stone', None)

def silver(p, others, solid):
    """1960s office floors in silver and glass on a dark two-storey base with a bar in it."""
    M = Mesh(); r = tidy(p, .5); g = min(G(*q) for q in r) + .1; B0 = 8.2; fl = 6; fh = 3.15; T = B0 + fl * fh; signed = False
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); w = F.w; q = F.at(w / 2, 0, 1.); party = others.contains(Point(q[0], q[2])); F.rect('panel_slate', 0, -2, w, 0)
        if party or w < 1.8: F.rect('panel_slate', 0, 0, w, B0); F.rect('panel_silver', 0, B0, w, T); continue
        n = max(2, round(w / 1.25)); b_ = w / n; F.rect('panel_silver', 0, T - .25, w, T + .5); F.rect('panel_silver', 0, B0, w, B0 + .3)
        for j in range(fl):
            y = B0 + j * fh
            for i in range(n):
                u0, u1 = i * b_, (i + 1) * b_; F.rect('panel_white' if (i * 3 + j) % 7 else 'panel_silver', u0, y + .3, u1, y + 1.2, .02)
                if (i * 5 + j * 3) % 4 == 0: F.rect('panel_pale', u0, y + 1.2, u1, y + fh + .05, .02)
                else: F.window(u0 + .04, y + 1.2, u1 - .04, y + fh - .04, .0, 'alu_white', 1, glass='glass_office', edge=.05, splits=[.72])
            F.box('panel_silver', 0, y + 1.14, w, y + 1.22, 0, .09)
        for i in range(n + 1): F.box('panel_silver', i * b_ - .045, B0, i * b_ + .045, T + .3, 0, .22, skip='')
        # The base: dark stone, broken by the bar's front with its green tiles.
        ye = G(*F.at(w / 2, 0, .4)[[0, 2]]) + .1 - g; m = max(1, round(w / 6)); hs = [((i + .5) * w / m - 2.0, ye + .35, (i + .5) * w / m + 2.0, ye + 6.3) for i in range(m)] if w > 5.5 else []; F.holes('panel_slate', hs, 0, 0, w, B0, .45)
        [F.box('black', 0, y, w, y + .025, 0, .012) for y in np.arange(.9, B0, .9)]
        for h in hs: F.window(h[0], h[1], h[2], ye + 3.1, -.42, 'gloss_black', 3, glass='glass_shop', splits=[.8]); F.box('tile_green', h[0], ye + 3.1, h[2], ye + 4.1, -.42, -.12); [F.box('black', h[0], ye + 3.1 + k * .2, h[2], ye + 3.12 + k * .2, -.12, -.115) for k in range(1, 5)]; F.window(h[0], ye + 4.1, h[2], h[3], -.42, 'gloss_black', 4, glass='glass_office'); lamp(F.at((h[0] + h[2]) / 2, ye + 4.6, .9), '#7dffa0', 2.2, 7, angle=70, seen=200)
        if w > 5.5: sign("KEELMAN'S REST", F.at(w / 2, ye + 6.9, .06), F.n, .7, 'sign_warm')
        if hs: u = min(1.0, w * .07); F.box('gloss_black', u - .1, ye + 1.0, u + 1.5 if w > 8 else u + .9, ye + 3.4, 0, .1, skip=''); sign('LIVE', F.at(u + .55, ye + 2.8, .12), F.n, .42, 'white'); sign('SPORT', F.at(u + .55, ye + 2.35, .12), F.n, .42, 'white'); M.bar('gloss_black', F.at(u + .3, ye + 5.2, 0), F.at(u + .3, ye + 5.2, 1.3), .06); M.box('timber_dark', F.at(u + .3, ye + 4.5, .75), (.09, 1.1, .9), F.R)
    M.flat('roofing', r, g + T, holes=()); c = Polygon(r).representative_point(); M.box('panel_grey', V(c.x, g + T + 1.5, c.y), (7, 3, 5)); solid.wall('concrete', r, g - 2, g + T); M.save('st_marys_place_silver', None)

def monk(M, o, face, s):
    """A robed churchman in bronze, one hand held out: sculpted as one smooth solid."""
    c = lambda *a: np.array(a, float)
    def f(P):
        y = P[..., 1]; t = np.clip(y / 1.4, 0, 1); an = np.arctan2(P[..., 2], P[..., 0]); fold = (.016 * np.sin(an * 13 + 2 * np.sin(y * 3)) + .008 * np.sin(an * 29 + y * 6)) * np.clip(1.35 - y, 0, 1)
        rx, rz = .30 - .085 * t + .03 * np.exp(-((y - 1.42) / .16) ** 2), .27 - .10 * t; q = np.sqrt((P[..., 0] / rx) ** 2 + (P[..., 2] / rz) ** 2); F = (1 - q) * .22 + fold; F = sc.smin(F, np.minimum(y - .06, 1.60 - y), .06)
        F = sc.smax(F, sc.capsule(P, (-.17, 1.47, .02), (.17, 1.47, .02), .10), .08)
        F = sc.smax(F, sc.smax(sc.capsule(P, (-.22, 1.45, .0), (-.33, 1.18, -.06), .085, .08), sc.capsule(P, (-.33, 1.18, -.06), (-.42, .98, -.26), .085, .10), .04), .05)      # wide sleeve, held out
        F = sc.smax(F, sc.smax(sc.capsule(P, (.22, 1.45, .0), (.29, 1.18, -.04), .085, .08), sc.capsule(P, (.29, 1.18, -.04), (.10, 1.10, -.20), .08, .085), .04), .05)
        F = np.maximum(F, sc.smax(sc.ball(P, (-.445, .915, -.315), (.038, .055, .05)), sc.capsule(P, (-.45, .90, -.33), (-.47, .83, -.39), .022, .012), .03)); F = np.maximum(F, np.max([sc.capsule(P, (-.45 + k, .89, -.33), (-.47 + k * 1.6, .82, -.375), .013, .008) for k in (-.03, .03)], 0))
        hood = sc.smax(sc.ball(P, (0, 1.53, .10), (.17, .11, .13)), sc.capsule(P, (0, 1.50, .16), (0, 1.22, .20), .085, .012), .06); F = sc.smax(F, hood, .03); F = sc.smax(F, sc.capsule(P, (0, 1.5, .0), (0, 1.62, -.01), .062), .03)
        F = np.maximum(F, sc.smax(sc.smax(sc.ball(P, (0, 1.735, -.01), (.082, .118, .10)), sc.ball(P, (0, 1.66, -.055), (.05, .045, .05)), .04), sc.capsule(P, (0, 1.735, -.10), (0, 1.705, -.125), .012, .016), .02))
        F = sc.smax(F, sc.smin(sc.smin((1 - q) * .22 + .02, .11 - np.abs(P[..., 0]), .01), sc.smin(y - .16, 1.46 - y, .01), .01), .008)      # scapular
        F = np.maximum(F, .022 - np.sqrt(((1 - q) * .22 + .012) ** 2 + (y - 1.06) ** 2)); b = sc.smin(sc.smin(.36 - np.abs(P[..., 0]), .31 - np.abs(P[..., 2]), .1), np.minimum(.09 + .012 * np.sin(P[..., 0] * 40) * np.sin(P[..., 2] * 37) - y, y), .02); return np.maximum(F, b) + .0022 * np.sin(P[..., 0] * 95) * np.sin(y * 88) * np.sin(P[..., 2] * 91)
    v, n, t = sc.mesh(f, (-.55, -.01, -.45), (.45, 1.90, .42), .0165); d = unit(V(*face)); R = np.stack([np.cross(d, U), U, -d], 1); sc.put(M, o + (v * s) @ R.T, n @ R.T, {'bronze': t})

def strip(M, m, a, b, up, w=None):
    """Lays a ribbon between two lines on the ground."""
    n = int(max(a.length, b.length) / .55); P = [[np.array(l.interpolate(i / n, normalized=True).coords[0]) for i in range(n + 1)] for l in (a, b)]; W = lambda q: V(q[0], G(*q) + up, q[1]); s = 0
    for i in range(n):
        q = [W(P[0][i]), W(P[0][i + 1]), W(P[1][i + 1]), W(P[1][i])]; e = s + np.linalg.norm(q[1] - q[0]); uv = [(s, 0), (e, 0), (e, 1), (s, 1)]; s = e
        if np.cross(q[1] - q[0], q[3] - q[0])[1] < 0: q, uv = q[::-1], uv[::-1]
        M.quad(m, *q, uv=uv)

def garden(solid):
    M = Mesh(); rnd = random.Random(5); plaza = Polygon([(-1080.9, 49.6), (-1079.7, 51.2), (-1079.5, 53.6), (-1079.6, 55.6), (-1080.3, 57.6), (-1083.4, 59.7), (-1106.5, 71.1), (-1111, 66.8), (-1101.4, 41.1), (-1082.8, 48.5)])
    # Kerb-side edge, rounded; everything is laid out inwards from it.
    e = LineString([(-1102.5, 43.5), (-1094, 46.8), (-1086, 50), (-1082.6, 52.2), (-1082.2, 55.0), (-1085, 57.8), (-1095, 62.6), (-1103, 66.5)]); c = np.array(e.segmentize(1.).coords)
    for _ in range(14): c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
    e = LineString(c); s = 1 if plaza.contains(e.parallel_offset(1, 'left').centroid) and e.parallel_offset(3, 'left').length < e.length else -1; mid = Point(-1096, 55)
    L = min((lambda k: (lambda d: LineString(np.array(e.offset_curve(d * k).segmentize(.8).coords))) for k in (1, -1)), key=lambda f: f(3.).distance(mid)) if False else None
    sg = 1 if e.offset_curve(3.).distance(mid) < e.offset_curve(-3.).distance(mid) else -1; L = lambda d: e if d == 0 else e.offset_curve(sg * d)
    strip(M, 'slab_grey', L(.0), L(1.1), .125); strip(M, 'slab_white', L(1.1), L(4.3), .13); strip(M, 'slab_grey', L(4.3), L(5.5), .125)
    for d0, k in ((.08, 11), (4.38, 12)): [strip(M, 'black~', L(d0 + i * .092), L(d0 + i * .092 + .034), .134) for i in range(k)]
    for d in (1.9, 2.7, 3.5): [strip(M, 'slab_joint~', L(d + i * .07), L(d + i * .07 + .02), .137) for i in range(3)]; strip(M, 'slab_joint', L(d + .30), L(d + .33), .137)
    # Big uneven flags, each cut to its own size.
    inner = Polygon(list(L(5.5).coords)).buffer(0).union(Polygon([(-1100, 47), (-1092, 52), (-1092, 58), (-1101, 63), (-1108, 60)])); inner = max(polys(inner.intersection(Polygon([(-1104, 43), (-1080, 43), (-1080, 70), (-1104, 70)]))), key=lambda q: q.area); inner = max(polys(inner.difference(Polygon(list(e.coords) + list(L(5.5).coords)[::-1]).buffer(.02))), key=lambda q: q.area); a = .55; ca, sa = math.cos(a), math.sin(a); W = lambda u, v: (-1094 + u * ca - v * sa, 55 + u * sa + v * ca); v = -16.
    def lay(m, q, up):
        t = [k for k in shapely.constrained_delaunay_triangles(q).geoms] if hasattr(shapely, 'constrained_delaunay_triangles') else [k for k in shapely.ops.triangulate(q) if q.contains(k.representative_point())]
        for k in t: c = ccw(k.exterior.coords); P = [V(x, G(x, z) + up, z) for x, z in c][:3]; P = P if np.cross(P[1] - P[0], P[2] - P[0])[1] > 0 else P[::-1]; M.tri_soup(m, P, [(0, 1, 0)] * 3, [(p[0], p[2]) for p in P], (0, 1, 2))
    lay('slab_joint', inner.segmentize(1.5), .112)
    while v < 16:
        h = rnd.uniform(1.1, 1.9); u = -18 + rnd.random()
        while u < 18:
            w = rnd.uniform(1.2, 2.6); q = Polygon([W(u + .015, v + .015), W(u + w - .015, v + .015), W(u + w - .015, v + h - .015), W(u + .015, v + h - .015)]).intersection(inner.buffer(-.02)); u += w
            for k in polys(q):
                if k.area > .05: lay(rnd.choice(('flag_grey', 'flag_buff', 'flag_buff', 'flag_pale')), k, .135)
        v += h
    # The boulder of a plinth, mossy on top and broken at the sides.
    P2 = [(-1098.4, 51.8), (-1096.3, 51.6), (-1094.3, 53.6), (-1093.0, 56.6), (-1094.3, 58.3), (-1096.4, 57.7), (-1098.0, 55.4), (-1098.9, 53.4)]; o = V(-1096, G(-1096, 55), 55); poly = sc.outline([(x + 1096, z - 55) for x, z in P2], 0, 2)
    def f(P): q = P.reshape(-1, 3); d = poly(q).reshape(P.shape[:-1]) + .07 * np.sin(P[..., 0] * 5.1 + P[..., 1] * 9) * np.sin(P[..., 2] * 4.3 - P[..., 1] * 7) + .035 * np.sin(P[..., 0] * 13 + P[..., 2] * 11 + P[..., 1] * 17); top = .62 - P[..., 1] + .02 * np.sin(P[..., 0] * 3.1) * np.sin(P[..., 2] * 2.7); return sc.smin(sc.smin(d, top, .07), P[..., 1] + .5, .02)
    v_, n_, t_ = sc.mesh(f, (-3.2, -.45, -3.7), (3.3, .8, 3.6), .075); vv, nn, parts = sc.paint(v_, n_, t_, 'stone_dark', [('moss', lambda v, n: n[:, 1] - .72)]); sc.put(M, vv + o, nn, parts); solid.box('concrete', o + V(0, .1, 0), (4.2, 1.1, 4.6), [unit(V(.55, 0, .83)), U, np.cross(unit(V(.55, 0, .83)), U)])
    m = V(-1097.0, o[1] + .60, 53.4); monk(M, m, (.62, 0, -.78), 1.62); solid.cyl('concrete', m, .5, 3, 8)
    for x, z in ((-1099.4, 51.0), (-1099.9, 54.6), (-1097.4, 57.6), (-1091.9, 54.6), (-1094.6, 50.6)): q = V(x, G(x, z) + .137, z); M.cyl('alu_grey', q - U * .02, .24, .035, 20); M.cyl('clear', q + U * .01, .18, .012, 18); M.cyl('lamp', q + U * .008, .13, .01, 16); d = unit(m + U * 1.8 - q); lamp(q + U * .25, '#fff0d8', 1.8, 15, to=tuple(d), angle=30, seen=260)
    # Handrails down the steps: twisted-iron posts and curled ends.
    for frac in (.26, .40, .66, .80):
        A, B = [np.array(L(d).interpolate(frac, normalized=True).coords[0]) for d in (4.9, .9)]; W3 = lambda q, y: V(q[0], G(*q) + .13 + y, q[1]); d = unit(W3(B, 0) - W3(A, 0)); top = [W3(A, 1.0), W3((A + B) / 2, 1.0), W3(B, 1.0)]; curl = lambda p, dr: [p + dr * (.05 + .10 * math.sin(t)) - U * (.10 - .10 * math.cos(t)) for t in np.linspace(0, 4.4, 10)]; M.tube('gloss_black', curl(top[0], -d)[::-1] + top[:1] + top[1:] + curl(top[2], d), .024, 8)
        for q in top:
            b = q - U * 1.0; M.tube('gloss_black', [b, b + U * .06], [.05, .03], 8); M.tube('gloss_black', [b, b + U * .34], .018, 6); M.tube('gloss_black', [b + U * .68, q], .018, 6)
            for k in range(4): M.tube('gloss_black', [b + U * (.32 + .38 * t) + V(math.cos(k * 1.571 + t * 4.4), 0, math.sin(k * 1.571 + t * 4.4)) * .062 * math.sin(math.pi * t) for t in np.linspace(0, 1, 11)], .011, 5)
            solid.cyl('concrete', b, .05, 1.0, 5)
    # Planter and bollards along the kerb.
    q = np.array(L(-1.1).interpolate(.33, normalized=True).coords[0]); y = G(*q) + .12; o2 = V(q[0], y, q[1]); X = [unit(V(.93, 0, .37)), U, unit(V(-.37, 0, .93))]; M.box('gloss_black', o2 + U * .42, (1.5, .84, 1.5), X); M.box('black', o2 + U * .86, (1.6, .08, 1.6), X); M.box('ground', o2 + U * .905, (1.4, .02, 1.4), X); solid.box('concrete', o2 + U * .5, (1.6, 1, 1.6), X)
    for i in range(60): a_, b_ = rnd.uniform(-.62, .62), rnd.uniform(-.62, .62); z = o2 + U * .9 + X[0] * a_ + X[2] * b_; M.tube('leaves_flat', [z, z + V(rnd.uniform(-.12, .12), rnd.uniform(.12, .32), rnd.uniform(-.12, .12))], [.05, .004], 4)
    edge = L(-2.0)
    for d in np.arange(1.5, edge.length, 3.1):
        q = edge.interpolate(d); q = V(q.x, G(q.x, q.y) + .1, q.y)
        if ROAD.distance(Point(q[0], q[2])) < .25: continue
        M.tube('gloss_black', [q, q + U * .98, q + U * 1.03], [.085, .085, .05], 12); M.cyl('alu_white', q + U * .82, .088, .05, 12); solid.cyl('concrete', q, .09, 1, 6)
    M.save('st_marys_garden', None)

def build(B, solid):
    global ROAD
    import ground; ROAD = unary_union([g.buffer(w / 2) for _, g, w in ground.roads()]); t, s = B['134a4'], B['1b33c']; o = unary_union([p.buffer(.05) for k, p in B.items() if p.distance(t) < 3 or p.distance(s) < 3])
    town_wall(t, o.difference(t.buffer(.1)), solid); silver(s, o.difference(s.buffer(.1)), solid); garden(solid)
