"""The Quayside's main buildings, each modelled on its own from its published description (see SOURCES.md)."""
from kit import *
from shapely.geometry import LineString, Point
B = {}
for b in load('building'):
    for p in polys(b['g']): B.setdefault(b['name'] or b['id'][:5], []).append(p.buffer(0)); B.setdefault(b['id'][:5], []).append(p.buffer(0))
def near(name, x, z): return min(B[name], key=lambda p: p.distance(Point(x, z)))
def edges(M, r, y): return [Face(M, a, b, y) for a, b in zip(r, r[1:] + r[:1])]
def river_side(F): return F.n[2] > .45 and F.w > 5
R0 = lambda k: random.Random(k)

def rect_of(p):
    """The outline squared off: corners in order, longest river-facing side first."""
    r = ccw(p.minimum_rotated_rectangle.exterior.coords)[:4]; r = r if len(r) == 4 else r[:4]; i = max(range(4), key=lambda k: (unit(V(-(r[(k + 1) % 4][1] - r[k][1]), 0, r[(k + 1) % 4][0] - r[k][0])))[2]); return r[i:] + r[:i]

def law_courts():
    """1990. Red Dumfriesshire sandstone; nine bays; tall columns carrying a balcony; a glass atrium with a curved roof in the middle."""
    M = Mesh(); p = near('Law Courts', -122, -47); r = tidy(p, .8); lo, g = base(r); H_ = 18.5; w = 'sandstone_red'; q = rect_of(p)
    for F in edges(M, r, g):
        F.rect(w, 0, lo - g, F.w, 0)
        if F.w < 1: F.rect(w, 0, 0, F.w, H_); continue
        if F.n[2] > .3 and LineString([(-136, -10), (-74, -56)]).distance(Point(*F.at(F.w / 2, 0)[[0, 2]])) < 7: continue
        else:
            n = max(1, round(F.w / 4.2)); bw = F.w / n; Hs = [((i + .5) * bw - 1.0, .9 + f * 4.4, (i + .5) * bw + 1.0, 3.5 + f * 4.4) for f in range(4) for i in range(n)] if F.w > 3 else []
            F.holes(w, Hs, 0, 0, F.w, H_, .3); [F.window(*h, -.3, 'alu_dark', 2, glass='glass_office') for h in Hs]; [F.box('sandstone_pale', 0, k, F.w, k + .3, 0, .1) for k in (4.3, 13.1)]
    # The river front, across the whole width.
    c = p.exterior.coords; F = Face(M, min(c, key=lambda k: math.dist(k, (-136, -10))), min(c, key=lambda k: math.dist(k, (-74, -56))), g); W = F.w; F.rect(w, 0, lo - g - 1, W, 0); n = 9; b = W / n; mid = 4
    for i in range(n):
        if i == mid: continue
        u0, u1 = i * b, (i + 1) * b; F.holes(w, [(u0 + 1.0, 0, u1 - 1.0, 4.1), (u0 + 1.1, 5.4, u1 - 1.1, 12.6), (u0 + 1.1, 14.2, u1 - 1.1, 16.8)], u0, 0, u1, H_, .55)
        F.window(u0 + 1.0, 0, u1 - 1.0, 4.1, -.55, 'alu_dark', 3, glass='glass_office', splits=[.7]); F.window(u0 + 1.1, 5.4, u1 - 1.1, 12.6, -.55, 'alu_dark', 3, glass='glass_office', splits=[.22, .5, .72]); F.window(u0 + 1.1, 14.2, u1 - 1.1, 16.8, -.55, 'alu_dark', 3, glass='glass_office'); F.box('panel_dark', u0 + 1.1, 8.7, u1 - 1.1, 9.3, -.55, -.35)
    F.box('sandstone_pale', 0, 4.6, W, 5.1, 0, .25); F.box('sandstone_pale', -.2, H_ - .5, W + .2, H_ + .1, 0, .6, skip='')
    for i in range(n + 1):      # giant round columns carrying the balcony
        if i in (mid, mid + 1): continue
        u = min(max(i * b, .9), W - .9); c = F.at(u, 0, 2.6); M.box('sandstone_old', c + V(0, .3, 0), (1.7, .7, 1.7), F.R); M.cyl('sandstone_pale', c + V(0, .6, 0), .62, 12.1, 20, .55); M.cyl('sandstone_pale', c + V(0, 12.6, 0), .8, .3, 20); M.box('sandstone_pale', c + V(0, 13.05, 0), (1.7, .4, 1.7), F.R); lamp(c + V(0, .8, 1.2), to=(0, 1, -.15), energy=2.4, rng=15, angle=38)
    for a, z in ((0, mid * b), ((mid + 1) * b, W)): F.box('sandstone_pale', a, 13.2, z, 13.7, 0, 3.5, skip=''); M.bar('steel', F.at(a, 14.7, 3.35), F.at(z, 14.7, 3.35), .06); M.quad('clear', F.at(a + .1, 13.75, 3.35), F.at(z - .1, 13.75, 3.35), F.at(z - .1, 14.62, 3.35), F.at(a + .1, 14.62, 3.35))
    u0, u1 = mid * b - .6, (mid + 1) * b + .6; pd = 6.0; ht = 20.5       # the atrium, standing forward under a curved roof
    A = Face(M, tuple(F.at(u0, 0, pd)[[0, 2]]), tuple(F.at(u1, 0, pd)[[0, 2]]), g); k = 5; c, cr = A.w / 2, A.w / 2
    for i in range(k):
        for j in range(6): A.window(A.w * i / k, j * 3.3, A.w * (i + 1) / k, (j + 1) * 3.3, 0, 'alu_grey', 1, glass='glass_office', edge=.05)
    ar = [(c - cr * math.cos(t), 19.8 + 3.4 * math.sin(t)) for t in np.linspace(0, math.pi, 17)]
    for x, y in zip(ar, ar[1:]):
        M.quad('glass_office', A.at(x[0], 19.8), A.at(y[0], 19.8), A.at(*y), A.at(*x), col=(.3, 1, .5, 1)); M.quad('zinc', A.at(*x, .5), A.at(*y, .5), A.at(*y, -pd - 12), A.at(*x, -pd - 12)); M.bar('steel_white', A.at(*x, .45), A.at(*y, .45), .35)
    for sg, u in ((0, 0), (1, A.w)):
        L = Face(M, *((tuple(F.at(u0, 0, 0)[[0, 2]]), tuple(A.at(0, 0)[[0, 2]])) if sg == 0 else (tuple(A.at(A.w, 0)[[0, 2]]), tuple(F.at(u1, 0, 0)[[0, 2]]))), g)
        for j in range(6): L.window(0, j * 3.3, L.w, (j + 1) * 3.3, 0, 'alu_grey', 3, glass='glass_office')
        M.cyl('sandstone_pale', A.at(-.9 if sg == 0 else A.w + .9, 0, .3), .6, 19.6, 20)
    A.box('steel_white', 1.2, 3.4, A.w - 1.2, 3.65, 0, 3.0, skip=''); sign('LAW COURTS', A.at(c, 4.3, .15), A.n, .8, 'steel_white'); lamp(A.at(c, 3.3, 1.5), energy=2.5, rng=9)
    for i in range(1, 5): F.box('paving', u0 - 3, -.15 * i, u1 + 3, .15 - .15 * i, 0, pd + 1 + i * .4)
    flat_roof(M, r, g + H_, S['office_stone'], R0(1)); M.save('law_courts')

def malmaison():
    """The CWS warehouse, 1897-1900: early concrete on a tight grid, eight floors and a barrel-vaulted top; pale stone colour, big metal windows."""
    M = Mesh(); p = near('Malmaison', 81, -132); q = rect_of(p); lo, g = base(q); w = 'render_cream'; fh = 3.35; n = 7; top = 4.6 + (n - 1) * fh
    for k, F in enumerate(edges(M, q, g)):
        F.rect('sandstone_old', 0, lo - g, F.w, 0); c = max(3, round(F.w / 3.9)); b = F.w / c; front_ = k in (0, 2)
        Hs = [(i * b + .62, .5 if i != c // 2 else 0, (i + 1) * b - .62, 3.7) for i in range(c)] + [(i * b + .68, 4.6 + f * fh + .75, (i + 1) * b - .68, 4.6 + f * fh + 2.95) for f in range(n - 1) for i in range(c)]
        F.holes(w, Hs, 0, 0, F.w, top, .42)
        for i, h in enumerate(Hs):
            F.window(*h, -.42, 'alu_dark', 4 if h[2] - h[0] > 2 else 2, glass='glass_shop' if i < c else 'glass', splits=[.36, .70] if i >= c else [.74], bar=.04)
            if i < c and front_: x = (h[0] + h[2]) / 2; M.quad('black', F.at(h[0] - .1, 3.75, .02), F.at(h[2] + .1, 3.75, .02), F.at(h[2] + .1, 2.85, 1.25), F.at(h[0] - .1, 2.85, 1.25)); M.quad('black', F.at(h[0] - .1, 2.85, 1.25), F.at(h[2] + .1, 2.85, 1.25), F.at(h[2] + .1, 3.75, .02), F.at(h[0] - .1, 3.75, .02)); F.box('black', h[0] - .1, 2.6, h[2] + .1, 2.87, 1.2, 1.25, skip='')
        for i in range(c + 1): u = min(max(i * b, .4), F.w - .4); F.box(w, u - .4, 0, u + .4, top, 0, .22); F.box('render_white', u - .5, top - .9, u + .5, top - .3, 0, .34); (i % 2 == 0 and lamp(F.at(u, 4.7, .5), '#ffc27a', 3.2, 24, to=(-F.n[0] * .12, 1, -F.n[2] * .12), angle=24))
        for y in (4.15, top - .3): F.box('render_white', -.15, y, F.w + .15, y + .38, 0, .42, skip='')
        for f in range(1, n - 1): F.box(w, 0, 4.6 + f * fh - .12, F.w, 4.6 + f * fh + .22, 0, .1)
        F.box(w, 0, top, F.w, top + .9, -.3, 0, skip='')
        if k == 0: sign('MALMAISON', F.at(F.w / 2, top - 1.15, .30), F.n, 1.35, 'sign_warm', 'Rajdhani-Bold', .12); sign('M A L M A I S O N', F.at(F.w / 2, 3.98, .5), F.n, .5, 'gold')
    F = Face(M, q[0], q[1], g); D = math.dist(q[1], q[2]); o = [(D / 2 - (D / 2 - 1.3) * math.cos(t), 1.4 + 4.1 * math.sin(t)) for t in np.linspace(0, math.pi, 17)]       # barrel vault, end to end
    M.flat('roofing', q, g + top + .05)
    for a, b in zip(o, o[1:]): M.quad('zinc', F.at(1.2, top + a[1], -a[0]), F.at(F.w - 1.2, top + a[1], -a[0]), F.at(F.w - 1.2, top + b[1], -b[0]), F.at(1.2, top + b[1], -b[0]))
    for i in range(int((F.w - 3) / 2.6)): F.box('alu_dark', 1.9 + i * 2.6, top + .1, 3.6 + i * 2.6, top + 1.35, -1.6, -1.25, skip=''); F.rect('glass', 2.0 + i * 2.6, top + .2, 3.5 + i * 2.6, top + 1.25, -1.24, (.1 * i % 1, .15, .1, 1), [(0, 0), (1.5, 0), (1.5, 1), (0, 1)])
    for u, s in ((1.2, 1), (F.w - 1.2, -1)):
        for a, b in zip(o, o[1:]): t = (F.at(u, top, -a[0]), F.at(u, top, -b[0]), F.at(u, top + b[1], -b[0]), F.at(u, top + a[1], -a[0])); M.quad(w, *(t if s > 0 else (t[1], t[0], t[3], t[2])))
    M.save('malmaison')

def pitcher():
    """Panter Hudspith, 1995-7: a plain masonry block with a glazed river front behind a curved loggia, under a wave roof."""
    M = Mesh(); p = near('Pitcher & Piano', 136, -111); q = rect_of(p); lo, g = base(q); F0 = Face(M, q[0], q[1], g); W, D = F0.w, math.dist(q[1], q[2]); print('P&P', round(W, 1), round(D, 1)); at = lambda u, v, d: F0.at(u, v, -d); wave = lambda d: 7.4 + 1.5 * math.sin((d / D) * math.pi * 1.55 - .35) + d * .03; hw = lambda u: 0
    C = Face(M, tuple(at(0, 0, 2.6)[[0, 2]]), tuple(at(W, 0, 2.6)[[0, 2]]), g); k = max(6, round(W / 2.1)); F0.rect('concrete', 0, lo - g, W, 0)
    for i in range(k): a, b = W * i / k, W * (i + 1) / k; C.window(a, .05, b, 3.5, 0, 'alu_grey', 1, glass='glass_shop', splits=[.72], edge=.05); C.window(a, 3.9, b, wave(2.6) - .1, 0, 'alu_grey', 1, glass='glass_shop', edge=.05)
    C.box('panel_dark', 0, 3.5, W, 3.9, 0, .12); C.box('timber_grey', 0, 3.62, W, 3.84, 0, 2.3, skip=''); M.bar('steel', C.at(0, 4.95, 2.2), C.at(W, 4.95, 2.2), .06); M.quad('clear', C.at(0, 3.9, 2.2), C.at(W, 3.9, 2.2), C.at(W, 4.88, 2.2), C.at(0, 4.88, 2.2))
    for i in range(k // 2 + 1): u = W * i / (k // 2); u = min(max(u, .15), W - .15); M.tube('steel_white', [at(u, 0, .2), at(u, 3.6, .1), at(u, wave(0) - .2, -.4)], [.11, .1, .08], 10)
    for (a, b), s in ((((W, 0), (W, D)), 0), (((W, D), (0, D)), 1), (((0, D), (0, 0)), 2)):      # masonry sides and back
        E = Face(M, tuple(at(a[0], 0, a[1])[[0, 2]]), tuple(at(b[0], 0, b[1])[[0, 2]]), g); E.rect('concrete', 0, lo - g, E.w, 0); n = max(2, round(E.w / 3))
        if s == 1:
            h = wave(D); Hs = [(E.w * (i + .5) / n - .5, .4, E.w * (i + .5) / n + .5, h - 1.2) for i in range(n) if i % 3 == 1]; E.holes('sandstone_pale', Hs, 0, 0, E.w, h, .3); [E.window(*x, -.3, 'alu_dark', 1, glass='glass_shop', splits=[.4, .7]) for x in Hs]; sign('PITCHER & PIANO', E.at(E.w * .5, h - .75, .06), E.n, .62, 'sign_warm')
        else:
            st = 24
            for i in range(st):
                u, v = E.w * i / st, E.w * (i + 1) / st; du = (lambda t: t if s == 0 else D - t); M.quad('sandstone_pale' if du(u) > 2.5 and du(v) > 2.5 else 'glass_office', E.at(u, 0), E.at(v, 0), E.at(v, wave(du(v))), E.at(u, wave(du(u))), [(u, -g), (v, -g), (v, -g - wave(du(v))), (u, -g - wave(du(u)))])
    st = 28; ov = 1.7
    for i in range(st):
        a, b = -ov + (D + ov + .7) * i / st, -ov + (D + ov + .7) * (i + 1) / st; ya, yb = wave(a), wave(b); M.quad('zinc', at(-.8, ya + .34, a), at(W + .8, ya + .34, a), at(W + .8, yb + .34, b), at(-.8, yb + .34, b)); M.quad('timber', at(-.8, yb, b), at(W + .8, yb, b), at(W + .8, ya, a), at(-.8, ya, a), [(0, b), (W, b), (W, a), (0, a)])
        for u, s in ((-.8, 0), (W + .8, 1)): t = (at(u, ya, a), at(u, yb, b), at(u, yb + .34, b), at(u, ya + .34, a)); M.quad('alu_grey', *(t if s else (t[1], t[0], t[3], t[2])))
    M.quad('alu_grey', at(-.8, wave(-ov), -ov), at(W + .8, wave(-ov), -ov), at(W + .8, wave(-ov) + .34, -ov), at(-.8, wave(-ov) + .34, -ov)); sign('PITCHER & PIANO', at(W / 2, wave(-ov) - .42, -.7), F0.n, .62, 'sign_warm')
    for i in range(4): lamp(at(W * (i + .5) / 4, 3.4, 1), '#ffca86', 1.6, 7, angle=70)
    M.box('sandstone_pale', at(W / 2, g * 0 + .1, D / 2), (W, .3, D), F0.R); M.save('pitcher_and_piano')

def ribbon_office(M, p, floors, fh=3.7, gh=4.6, wall='sandstone_pale', brise=True, top=None, eave=2.0, seed=3, drum=None, wave=None):
    """Curved offices: stone piers, long glazing, metal sunshades."""
    r = tidy(p, .25); lo, g = base(r); H_ = gh + (floors - 1) * fh
    for F in edges(M, r, g):
        F.rect('sandstone_old', 0, lo - g, F.w, 0)
        if F.w < .05: continue
        n = max(1, round(F.w / 3.1)); b = F.w / n; m = min(.42, b * .2)
        Hs = [(i * b + m, .15, (i + 1) * b - m, gh - .7) for i in range(n)] + [(i * b + m, gh + f * fh + .8, (i + 1) * b - m, gh + f * fh + 3.0) for f in range(floors - 1) for i in range(n)]; F.holes(wall, Hs, 0, 0, F.w, H_, .3)
        for i, h in enumerate(Hs): F.window(*h, -.3, 'alu_grey', 2 if b > 1.6 else 1, glass='glass_office', splits=[.72] if i < n else [.25])
        F.box('panel_dark', 0, gh - .5, F.w, gh - .1, 0, .12)
        if brise and F.n[2] > .1: [F.box('steel', 0, gh + f * fh + 3.05, F.w, gh + f * fh + 3.12, 0, .75, skip='') for f in range(floors - 1)]
    return r, g, H_

def sandgate():
    """Sandgate House and Keel Row House (Ryder Nicklin): a tall curved block with a wave roof rising west, and matching drums at the north-west corners."""
    for i, (x, z, nm) in enumerate(((38, -165, 'sandgate_house'), (52, -120, 'keel_row_house'))):
        M = Mesh(); p = near('Ward Hadaway', x, z); fl = 6 if i == 0 else 5; r, g, H_ = ribbon_office(M, p, fl, seed=i); c = p.centroid; x0, x1 = p.bounds[0], p.bounds[2]
        rise = lambda X, Z: g + H_ + .5 + (3.2 if i == 0 else 1.2) * max(0, (x1 - X) / (x1 - x0)) ** 1.4 + .8 * math.sin((X - x0) / (x1 - x0) * 5.5)
        o = p.buffer(1.5); full = Polygon(o.exterior).simplify(.2)
        for j in range(int(x0) - 3, int(x1) + 4, 2):
            for q in polys(full.intersection(box(j, -400, j + 2, 100))): M.flat('zinc', q.exterior.coords, rise); M.flat('panel_white', q.exterior.coords, lambda X, Z: rise(X, Z) - .35, False)
        rr = ccw(full.segmentize(2).exterior.coords); rr.append(rr[0])
        for a, b in zip(rr, rr[1:]): M.quad('alu_grey', V(a[0], rise(*a) - .35, a[1]), V(b[0], rise(*b) - .35, b[1]), V(b[0], rise(*b), b[1]), V(a[0], rise(*a), a[1]))
        rs = ccw(p.segmentize(2).exterior.coords); rs.append(rs[0]) if rs[0] != rs[-1] else None      # clerestory between wall and roof
        for a, b in zip(rs, rs[1:]): M.quad('glass_office', V(a[0], g + H_, a[1]), V(b[0], g + H_, b[1]), V(b[0], rise(*b) - .35, b[1]), V(a[0], rise(*a) - .35, a[1]), [(0, 0), (2, 0), (2, 1), (0, 1)], (.37, .2, .1, 1))
        k = min(r, key=lambda q: q[0] + q[1]); R = 4.4; cx, cz = k[0] + 2.2, k[1] + 2.2; Hd = H_ + 5.5; N = 24; rg = [(cx + R * math.cos(t), cz + R * math.sin(t)) for t in np.linspace(0, 2 * math.pi, N, endpoint=False)]; rg = ccw(rg)
        for F in edges(M, rg, g):
            F.rect('sandstone_old', 0, -1.5, F.w, 0); Hs = [(.12, 1 + f * 3.7, F.w - .12, 3.2 + f * 3.7) for f in range(int(Hd / 3.7))]; F.holes('sandstone_pale', Hs, 0, 0, F.w, Hd, .2); [F.window(*h, -.2, 'alu_grey', 1, glass='glass_office') for h in Hs]
        M.cyl('zinc', V(cx, g + Hd, cz), R + .5, .4, 24); M.flat('panel_white', [(cx + (R + .5) * math.cos(t), cz + (R + .5) * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 24, endpoint=False)], g + Hd, False)
        F = max((F for F in edges(Mesh(), r, g) if F.w > 2), key=lambda F: F.n[2] * F.w); F.M = M; sign('SANDGATE HOUSE' if i == 0 else 'KEEL ROW HOUSE', F.at(F.w / 2, 4.35, .2), F.n, .4, 'steel_white') if F.w > 5 else None
        M.save(nm)

def quayside_house():
    """About 1995: pale brick with a recessed glazed attic under wide eaves, sized to balance the Malmaison."""
    M = Mesh(); p = max(B['0dace'], key=lambda p: p.area); st = style(wall='buff_pale', ground='sandstone_pale', fh=3.6, gh=4.8, bay=3.6, w=2.3, h=2.2, sill=.75, nx=2, splits=[.3], frame='alu_dark', glass='glass_office', deep=.35, band='sandstone_pale', shop=.35)
    r = tidy(p, .3); lo, g = base(r); fl = 5; rnd = R0(11)
    for F in edges(M, r, g): front(F, st, fl, lo - g, rnd)
    y = g + st['gh'] + (fl - 1) * st['fh']; M.flat('roofing', r, y); M.wall('sandstone_pale', r, y, y + .5); [M.wall('concrete', ccw(q.exterior.coords)[::-1], y, y + .5) for q in polys(p.buffer(-.35, join_style='mitre'))]; M.flat('sandstone_pale', r, y + .5, True, [ccw(q.exterior.coords) for q in polys(p.buffer(-.35, join_style='mitre'))[:1]])
    for q in polys(p.buffer(-1.8, join_style='mitre')):
        rr = tidy(q, .25)
        for F in edges(M, rr, y):
            if F.w < .2: continue
            k = max(1, round(F.w / 1.8)); [F.window(F.w * i / k, .05, F.w * (i + 1) / k, 3.1, 0, 'alu_dark', 1, glass='glass_office') for i in range(k)]
            if F.w > 5: [M.bar('steel_white', F.at(F.w * i / (k // 2 + 1), 2.2, 0), F.at(F.w * i / (k // 2 + 1), 3.1, 1.9), .09) for i in range(1, k // 2 + 1)]
        o = ccw(q.buffer(2.7, join_style='mitre').simplify(.2).exterior.coords); M.wall('alu_grey', o, y + 3.1, y + 3.4); M.flat('zinc', o, y + 3.4); M.flat('timber', o, y + 3.1, False)
    M.save('quayside_house')

def st_anns_wharf():
    """CZWG: a U-shaped block with two tall stone arches in the middle and a stone top storey on long brackets under wide eaves. Part is now the Dakota hotel."""
    M = Mesh(); p = near('Dakota Newcastle', 204, -189); r = tidy(p, .3); lo, g = base(r); st = style(wall='brick_dark', ground='sandstone_pale', fh=3.5, gh=4.6, bay=3.3, w=1.9, h=2.2, sill=.6, nx=2, frame='alu_dark', glass='glass_office', deep=.3, band='sandstone_pale', shop=.35); fl = 5; rnd = R0(8)
    for F in edges(M, r, g): front(F, st, fl, lo - g, rnd)
    y = g + st['gh'] + (fl - 1) * st['fh']; HH = 3.6
    for F in edges(M, r, y):
        F.box('sandstone_pale', 0, -.25, F.w, .1, 0, .15); n = max(1, round(F.w / 3.3)); b = F.w / n
        if F.w < 1.5: F.rect('sandstone_pale', 0, 0, F.w, HH); continue
        Hs = [((i + .5) * b - .95, .7, (i + .5) * b + .95, 2.8) for i in range(n)]; F.holes('sandstone_pale', Hs, 0, 0, F.w, HH, .3); [F.window(*h, -.3, 'alu_dark', 2, glass='glass_office') for h in Hs]
        for i in range(n + 1): u = min(max(i * b, .15), F.w - .15); M.bar('iron', F.at(u, -1.4, .05), F.at(u, HH - .1, 1.55), .13); M.bar('iron', F.at(u, HH - .12, 0), F.at(u, HH - .12, 1.6), .13)
    o = ccw(p.buffer(1.75, join_style='mitre').simplify(.3).exterior.coords); M.wall('alu_dark', o, y + HH, y + HH + .28); M.flat('zinc_dark', o, y + HH + .28); M.flat('panel_white', o, y + HH, False); _ = p
    S_ = [F for F in edges(M, r, g) if F.n[2] > .3]; c = p.centroid; F = min(S_, key=lambda F: abs(F.at(F.w / 2, 0)[0] - c.x) + (0 if F.w > 8 else 40)); q = rect_of(p); A = Face(M, q[0], q[1], g); aw = 6.4; mid = A.w / 2; d0 = -(A.at(mid, 0) - F.at(F.w / 2, 0)) @ A.n * -1 if 0 else (F.at(F.w / 2, 0) - A.at(mid, 0)) @ A.n + 1.4
    for sg in (-1, 1):       # the pair of arches
        u = mid + sg * (aw / 2 + .5); sp = arch_fill(A, 'sandstone_pale', u - aw / 2, u + aw / 2, 0, 15.2, d0, 1.35); [A.rect('sandstone_pale', a, 0, b, 15.2, d0) for a, b in ((u - aw / 2 - .6, u - aw / 2), (u + aw / 2, u + aw / 2 + .6))]; A.window(u - aw / 2, 0, u + aw / 2, 15.2, d0 - 1.32, 'alu_dark', 4, 5, glass='glass_office'); lamp(A.at(u, .4, d0 + .8), energy=3.5, rng=20, to=(0, 1, 0), angle=30)
    A.box('sandstone_pale', mid - aw - 1.1, 15.2, mid + aw + 1.1, 16.6, d0 - 1.4, d0 + .1, skip=''); A.box('sandstone_pale', mid - aw - 1.12, 0, mid - aw - 1.1, 15.2, d0 - 1.35, d0, skip=''); A.box('sandstone_pale', mid + aw + 1.1, 0, mid + aw + 1.12, 15.2, d0 - 1.35, d0, skip=''); sign('DAKOTA', A.at(mid, 15.9, d0 + .15), A.n, .9, 'sign_white'); M.save('st_anns_wharf')

def st_anns_quay():
    """Riverside flats: pale brick and white render, glass balconies stacked up the river side, set-back top floor."""
    for i, k in enumerate(('a1202', '747ec', 'c8c79')):
        M = Mesh(); p = max(B[k], key=lambda p: p.area); building(M, p, style(wall='buff_pale' if i != 1 else 'render_white', ground='sandstone_pale', bay=3.7, w=2.5, h=2.2, sill=.15, nx=3, frame='alu_dark', balcony=.75 if i < 2 else 0, top='attic', panel='panel_copper' if i else 'panel_dark', fh=2.95, gh=4.0, shop=.6, glass='glass' if i < 2 else 'glass_office'), (8, 7, 4)[i], 40 + i); M.save(('st_anns_quay_west', 'st_anns_quay', 'rotterdam_house')[i])

def baltic_chambers():
    """Around 1900: sandstone, four storeys, Second Empire style, with the corner tower added in 1991."""
    M = Mesh(); p = near('Baltic Chambers', -150, 10); st = style(**{**S['old_stone'], 'shop': 1., 'fh': 3.7, 'bay': 2.7}); top = building(M, p, st, 4, 5); r = tidy(p); k = max(r, key=lambda q: q[0] + q[1]); c = V(k[0] - 1.6, 0, k[1] - 1.6); g = base(r)[1]
    M.cyl('sandstone', c + V(0, g - 1, 0), 2.5, top - g + 2.2, 20)
    for f in range(4):
        for t in np.linspace(-.9, 2.4, 5): n = V(math.cos(t), 0, math.sin(t)); x = V(-n[2], 0, n[0]); M.box('glass', c + n * 2.5 + V(0, g + 2.4 + f * 3.7, 0), (.95, 2.1, .1), [-x, V(0, 1, 0), n], (.2 + .13 * f, .1, .2, 1)); M.box('sandstone_pale', c + n * 2.52 + V(0, g + 3.6 + f * 3.7, 0), (1.25, .22, .2), [-x, V(0, 1, 0), n])
    for y, q in ((4.2, 2.7), (top - g - .2, 2.85), (top - g + 1.1, 2.9)): M.cyl('sandstone_pale', c + V(0, g + y, 0), q, .3, 20)
    t = np.linspace(0, 1, 9); M.tube('slate', [c + V(0, top + 1.3 + 4.6 * a, 0) for a in t], [2.6 * (1 - a) ** .55 + .12 for a in t], 20); M.cyl('gold', c + V(0, top + 5.9, 0), .05, 1.6, 6); M.save('baltic_chambers')

def exchange():
    """Exchange Buildings and the Guildhall, the older west end of the Quayside."""
    M = Mesh(); p = near('Exchange Buildings', -291, 64); st = style(**{**S['old_stone'], 'fh': 3.7, 'gh': 5.0, 'bay': 3.1, 'w': 1.35, 'shop': 1.}); top = building(M, p, st, 5, 6); r = tidy(p)
    for q in r[:]:
        if q[1] > p.centroid.y + 8: M.cyl('sandstone', V(q[0], base(r)[1] + 6, q[1]), 1.7, top - base(r)[1] - 5, 16); M.tube('sandstone_pale', [V(q[0], base(r)[1] + 4.6 + 1.4 * a, q[1]) for a in np.linspace(0, 1, 6)], [.15 + 1.6 * a ** .6 for a in np.linspace(0, 1, 6)], 16); M.tube('slate', [V(q[0], top + 1 + a * 4, q[1]) for a in np.linspace(0, 1, 7)], [1.9 * (1 - a) ** .6 + .08 for a in np.linspace(0, 1, 7)], 16)
    F = max(edges(M, r, base(r)[1]), key=lambda F: F.n[2] * F.w); sign('EXCHANGE BUILDINGS', F.at(F.w / 2, 5.15, .16), F.n, .55, 'gold'); M.save('exchange_buildings')
    M = Mesh(); p = near('The Guildhall', -387, 116); r = tidy(p, .2); lo, g = base(r); w = 'sandstone_pale'
    for F in edges(M, r, g):
        F.rect('sandstone_old', 0, lo - g, F.w, 0); n = max(1, round(F.w / 3.4)); b = F.w / n
        if F.w < 1.2: F.rect(w, 0, 0, F.w, 11); continue
        for i in range(n):
            u0, u1 = i * b, (i + 1) * b; m = b * .22; arch_fill(F, w, u0 + m, u1 - m, 0, 4.4, 0, .5); F.rect(w, u0, 0, u0 + m, 4.4); F.rect(w, u1 - m, 0, u1, 4.4); F.window(u0 + m, 0, u1 - m, 4.4, -.45, 'alu_dark', 2, glass='glass_shop', splits=[.7])
            h = (u0 + m, 5.9, u1 - m, 9.0); F.holes(w, [h], u0, 4.4, u1, 11, .28); F.window(*h, -.28, 'alu_white', 2, 3); F.box(w, u0 - .3, 5.1, u0 + .3, 10.2, 0, .2)
        F.box(w, -.1, 4.7, F.w + .1, 5.1, 0, .3, skip=''); F.box(w, -.2, 10.3, F.w + .2, 11, 0, .5, skip='')
    hip(M, 'slate', r, g + 11, 3.6, .3); c = p.centroid; M.box('sandstone_pale', V(c.x, g + 15, c.y), (3.4, 4, 3.4)); M.cyl('slate', V(c.x, g + 17, c.y), 2.3, 2.2, 8, .1); M.save('guildhall')

def baltic():
    """The 1950 flour mill turned art centre, 42 m: brick side walls with corner towers and the old lettering, fully glazed ends."""
    M = Mesh(); whole = max(B['BALTIC Centre'], key=lambda p: p.area); p = Polygon([(237, 20), (235, 13), (291, -3), (297, 21), (241, 37)]).convex_hull; q = rect_of(p); building(M, polys(whole.difference(p.buffer(.6, join_style='mitre')))[0], style(**{**S['office'], 'fh': 4.2, 'shop': 0}), 3, 9); g = base(q)[1]; F = [Face(M, q[i], q[(i + 1) % 4], g) for i in range(4)]; print('baltic', [round(f.w) for f in F]); Hh = 36.; Ht = 41.5
    for f in F:
        W = f.w; f.rect('concrete', 0, -1.5, W, 0)
        if W > 36:       # brick sides: tall ribs with slit windows
            f.rect('brick_orange', 0, 0, W, Hh); n = 13; T = 7.2
            for i in range(n): u = T + (W - 2 * T) * (i + .5) / n; f.box('brick_orange', u - 1.05, 5.2, u + 1.05, Hh - 7.5, 0, .55); f.box('brick_dark', u - 1.05, Hh - 7.5, u + 1.05, Hh - 7.2, 0, .6)
            f.box('sandstone_pale', 0, Hh - .5, W, Hh, 0, .3)
            for j in range(3): [f.window(T + (W - 2 * T) * (i + .1) / 5, 1 + j * 0, T + (W - 2 * T) * (i + .9) / 5, 4.4, .02, 'alu_dark', 4, glass='glass_shop') for i in range(5)] if j == 0 else None
            sign('BALTIC FLOUR MILLS', f.at(W / 2, Hh - 4.0, .1), f.n, 4.6, 'white', 'BebasNeue-Regular', .15)
        else:            # glazed ends
            T = 5.2; n = 9
            for j in range(9):
                for i in range(n): f.window(T + (W - 2 * T) * i / n, .2 + j * 3.95, T + (W - 2 * T) * (i + 1) / n, .2 + (j + 1) * 3.95, -.8, 'alu_grey', 1, glass='glass_office', edge=.06)
                f.box('steel', T, (j + 1) * 3.95, W - T, (j + 1) * 3.95 + .15, -.8, .2, skip='')
        for a in (0, W): pass
    for i in range(4):     # corner towers
        c = V(q[i][0], g, q[i][1]); d0, d1 = F[i].x, -F[i - 1].x; c2 = c + d0 * 3.1 + d1 * 3.1; M.box('brick_orange', c2 + V(0, Ht / 2, 0), (7, Ht, 7), F[i].R); M.box('sandstone_pale', c2 + V(0, Ht + .2, 0), (7.4, .5, 7.4), F[i].R)
        for h in range(9):
            for ax, sg in ((F[i].n, 1), (F[i].x, -1)): M.box('glass_dark', c2 + ax * sg * 3.52 + V(0, 4 + h * 4, 0), (1.1, 2, .1), [np.cross(V(0, 1, 0), ax * sg), V(0, 1, 0), ax * sg])
    c = p.centroid; M.flat('roofing', q, g + Hh); M.box('glass_office', V(c.x, g + Hh + 2.2, c.y), (F[0].w - 16, 4.4, F[1].w - 6), F[0].R, (.5, .6, .4, 1)); M.box('zinc', V(c.x, g + Hh + 4.6, c.y), (F[0].w - 13, .5, F[1].w - 3), F[0].R)
    for a in np.linspace(.1, .9, 5): lamp(F[0].at(F[0].w * a, .5, 2.5), '#ffd0a0', 5, 42, to=(0, 1, 0), angle=26, seen=600)
    M.save('baltic')

def glasshouse():
    """Foster + Partners: three halls under one billowing shell of steel and glass, glazed along the river."""
    M = Mesh(); p = max(B['The Glasshouse'], key=lambda p: p.area); q = rect_of(p); F = Face(M, q[0], q[1], 0); W = F.w; D = math.dist(q[1], q[2]); g = 12.; print('glasshouse', round(W), round(D)); NU, NV = 88, 44
    # Three bulges along the river, highest in the west, each swelling and falling like cloth.
    def hgt(u, v):
        s = sum(a * math.exp(-((u - c) / w) ** 2) for c, w, a in ((.20, .165, 1.0), (.53, .15, .80), (.83, .14, .92))); s = max(s, .52 * math.exp(-((u - .5) / .52) ** 6)); e = max(0, 1 - abs(2 * v - .94) ** 2.6) ** .52; f = max(0, 1 - abs(2 * u - 1) ** 7) ** .6; return 34 * s * e * f + 1.2
    P = [[F.at(W * i / NU, 0, -D * j / NV * (1) + 3) * [1, 0, 1] + V(0, g + hgt(i / NU, j / NV), 0) for j in range(NV + 1)] for i in range(NU + 1)]
    for i in range(NU):
        for j in range(NV):
            a, b, c, d = P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]; gl = j < 13 or (i * 7 + j * 3) % 23 == 0; M.quad('glass_office' if gl else 'panel_silver', a, b, c, d, [(0, 0), (1.2, 0), (1.2, 1.2), (0, 1.2)] if gl else None, (((i // 4) * .137 + (j // 5) * .21) % 1, .4, .3, 1) if gl else None)
        for j in range(0, NV + 1, 3): M.bar('steel', P[i][j], P[i + 1][j], .14)
    for i in range(0, NU + 1, 2):
        for j in range(NV): M.bar('steel', P[i][j], P[i][j + 1], .14)
    r = ccw(p.buffer(1).exterior.coords); M.wall('concrete_pale', r, 5, g + 1.2); 
    for i in range(14): x = F.at(W * (i + .5) / 14, 0, 3.4) * [1, 0, 1]; lamp(x + V(0, g + 4, 0), '#ffc890', 1.8, 22, 'omni', seen=700)
    M.save('glasshouse', 200, False)

def hilton():
    M = Mesh(); p = max(B['Hilton Newcastle Gateshead'], key=lambda p: p.area); building(M, p, style(**{**S['hotel'], 'wall': 'buff_pale', 'shop': 0, 'w': 1.7}), 9, 3, 1); r = tidy(p); F = max(edges(M, r, base(r)[1]), key=lambda F: F.n[2] * -1 * F.w); sign('Hilton', F.at(F.w / 2, 27.6, .2), F.n, 3.0, 'sign_white', depth=.3); M.save('hilton')

ALL = [law_courts, malmaison, pitcher, sandgate, quayside_house, st_anns_wharf, st_anns_quay, baltic_chambers, exchange, baltic, glasshouse, hilton]
if __name__ == '__main__':
    import sys
    for f in ALL:
        if len(sys.argv) < 2 or f.__name__ in sys.argv[1:]: f()
    if len(sys.argv) < 2: json.dump([SIGNS, LAMPS], open(f'{HERE}/data/hero_extra.json', 'w'))
