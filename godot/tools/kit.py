"""Building kit: turns a mapped outline into a detailed building in a given style."""
from shapely.geometry import Point
from geo import *; from lib import *; import random, zlib
SIGNS, LAMPS = [], []
FRONT = LineString([(-420, 132), (-300, 112), (-190, 62), (-90, -8), (0, -58), (100, -115), (200, -160), (330, -190), (520, -190), (700, -200)])
def sign(text, at, n, size=.8, mat='alu_white', font='Rajdhani-Bold', depth=.08): SIGNS.append(dict(text=text, at=[round(float(v), 3) for v in at], n=[round(float(v), 4) for v in n], size=size, mat=mat, font=font, depth=depth))
def lamp(at, colour='#ffe2b8', energy=3., rng=16., kind='spot', to=(0, -1, 0), angle=65, seen=170): LAMPS.append(dict(at=[round(float(v), 2) for v in at], colour=colour, energy=energy, range=rng, kind=kind, to=list(map(float, to)), angle=angle, seen=seen))

def tidy(p, tol=.35):
    q = p.simplify(tol); r = ccw(q.exterior.coords); return r
def base(ring):
    h = [H(float(x), float(z)) for x, z in ring]; return min(h) - .6, float(np.median(h)) + .12

def arch_fill(F, mat, u0, u1, v0, v1, d, deep, reveal=None, k=14, col=None):
    """Wall around a round arch: opening u0-u1, springing where the half circle starts, crown touching v1."""
    r = (u1 - u0) / 2; c = (u0 + u1) / 2; sp = v1 - r; P = [(c + r * math.cos(a), sp + r * math.sin(a)) for a in np.linspace(math.pi, 0, k + 1)]
    for a, b in zip(P, P[1:]): F.M.quad(mat, F.at(*a, d), F.at(*b, d), F.at(b[0], v1, d), F.at(a[0], v1, d), [(a[0], -a[1] - F.a[1]), (b[0], -b[1] - F.a[1]), (b[0], -v1 - F.a[1]), (a[0], -v1 - F.a[1])], col); F.M.quad(reveal or mat, F.at(*a, d - deep), F.at(*b, d - deep), F.at(*b, d), F.at(*a, d), col=col)
    for u, s in ((u0, 0), (u1, 1)): q = [F.at(u, v0, d), F.at(u, v0, d - deep), F.at(u, sp, d - deep), F.at(u, sp, d)]; F.M.quad(reveal or mat, *(q if s == 0 else [q[1], q[0], q[3], q[2]]), col=col)
    return sp

def style(**k):
    s = dict(wall='brick', ground=None, base='concrete', fh=3.0, gh=3.6, bay=3.4, w=1.5, h=1.7, sill=.75, nx=2, splits=None, frame='alu_dark', glass='glass', deep=.18, band=None, cornice=None, balcony=0., bkind='glass', shop=0., roof='flat', top=None, corner=0, lintel=None, pier=None, strip=False, eaves=.4, rw='roofing', panel=None); s.update(k); return s

S = dict(
    flats=style(wall='brick_orange', ground='brick_dark', balcony=.5, w=1.9, h=2.05, sill=.35, panel='panel_grey', top='attic'),
    flats_buff=style(wall='buff_pale', ground='sandstone_pale', balcony=.45, w=1.8, h=2.05, sill=.35, top='attic', panel='panel_white'),
    flats_white=style(wall='render_white', ground='brick_dark', balcony=.6, w=2.2, h=2.1, sill=.3, top='attic', panel='panel_dark'),
    flats_dark=style(wall='brick_dark', ground='panel_dark', balcony=.4, w=2.0, h=2.1, sill=.3, top='attic', panel='panel_copper'),
    office=style(wall='panel_grey', ground='panel_dark', fh=3.8, gh=4.6, bay=3.0, w=2.84, h=2.9, sill=.55, nx=2, splits=[.25], glass='glass_office', deep=.10, shop=1., strip=True),
    office_white=style(wall='panel_white', ground='panel_dark', fh=3.7, gh=4.4, bay=3.0, w=2.5, h=2.4, sill=.7, nx=2, glass='glass_office', deep=.22, shop=.8),
    office_stone=style(wall='sandstone_pale', ground='sandstone_pale', fh=3.6, gh=4.4, bay=3.2, w=2.1, h=2.3, sill=.7, nx=2, glass='glass_office', deep=.3, shop=.7, top='attic'),
    hotel=style(wall='panel_white', ground='panel_dark', fh=2.9, gh=4.2, bay=3.3, w=1.5, h=1.8, sill=.6, nx=1, panel='panel_grey', shop=1.),
    student=style(wall='brick_dark', ground='panel_dark', fh=2.8, gh=3.6, bay=2.9, w=1.25, h=2.0, sill=.4, nx=1, splits=[.3], panel='panel_copper', shop=.5),
    old_stone=style(wall='honey', ground='honey', fh=3.5, gh=4.2, bay=2.9, w=1.15, h=2.05, sill=.75, nx=1, ny=2, splits=[.5], frame='alu_white', deep=.24, band='sandstone_pale', cornice='sandstone_pale', shop=.75, roof='hip', rw='slate', lintel='sandstone_pale', base='sandstone_old'),
    old_brick=style(wall='brick', ground='sandstone', fh=3.3, gh=4.0, bay=2.8, w=1.1, h=1.9, sill=.75, nx=1, splits=[.5], frame='alu_white', deep=.2, cornice='sandstone_pale', shop=.75, roof='hip', rw='slate', lintel='sandstone_pale', base='sandstone_old'),
    warehouse=style(wall='brick', ground='brick', fh=3.2, gh=3.8, bay=3.4, w=1.4, h=1.9, sill=.7, nx=2, splits=[.33, .66], frame='alu_dark', roof='hip', rw='slate', lintel='brick_dark', shop=.6),
    shed=style(wall='panel_grey', ground='panel_grey', fh=4.5, gh=4.5, bay=6., w=3., h=1.2, sill=2.6, nx=3, deep=.05, roof='flat'),
    parking=style(wall='concrete_pale', ground='concrete', fh=2.8, gh=3.0, bay=5., w=4.6, h=1.5, sill=1.0, nx=1, deep=.4, glass='black', frame='steel'),
)
SHOPCOL = ['iron', 'paint_teal', 'paint_blue', 'alu_grey', 'alu_dark', 'black', 'sandstone_pale']
SHOPS = ['Bridge Coffee', 'Quay Ingredient', 'North Shore', 'The Tide Room', 'Keel & Co', 'Riverhouse', 'Bar Tideway', 'Sandhill Kitchen', 'Vault 39', 'Broad Chare', 'Ferry & Finch', 'Slack Water', 'Otter & Oak', 'The Long Table', 'Pilot House', 'Marram', 'Candlewick', 'Sallyport Books', 'Lowtide', 'Grain & Glass', 'Hawthorn', 'The Chart Room', 'Swift & Sons', 'Tollhouse']

NAMED_ = []
def fresh(at, names):
    """The name last used furthest from here."""
    k = max(names, key=lambda n: (min([(x - at[0]) ** 2 + (z - at[2]) ** 2 for x, z, m in NAMED_ if m == n], default=1e9), n)); NAMED_.append((at[0], at[2], k)); return k
def shopfront(F, u0, u1, h, rnd, named=True):
    """A modern shop or restaurant front: big glass, stall riser, slim frame, fascia with a lit name."""
    c = rnd.choice(SHOPCOL); w = u1 - u0; F.rect('black', u0, 0, u1, h, -.34); fas = .62; H1 = h - .35
    F.box(c, u0, H1 - fas, u1, H1, -.3, .10); F.box('steel', u0, H1 - fas - .05, u1, H1 - fas, -.3, .12); F.box(c, u0, 0, u0 + .22, H1, -.3, .06); F.box(c, u1 - .22, 0, u1, H1, -.3, .06); d = u0 + .22 + (w - 1.6) * rnd.choice((.0, .45, .95)); d = min(max(d, u0 + .22), u1 - 1.4)
    for a, b in ((u0 + .22, d), (d + 1.15, u1 - .22)):
        if b - a > .4: F.box(c, a, 0, b, .42, -.3, 0); F.window(a, .42, b, H1 - fas - .05, -.22, 'alu_dark', max(1, round((b - a) / 1.7)), glass='glass_shop', edge=.05, splits=[.82], bar=.04)
    F.window(d, .02, d + 1.15, H1 - fas - .05, -.5, 'alu_dark', 1, glass='glass_shop', splits=[.8]); F.box('steel', d + .95, .9, d + 1.0, 1.6, -.46, -.36)
    if named and w > 3.2: rnd.choice(SHOPS); s = fresh(F.at((u0 + u1) / 2, 0), SHOPS); sign(s, F.at((u0 + u1) / 2, H1 - fas / 2, .12), F.n, min(.42, (w - 1) / len(s) * 1.5), rnd.choice(('sign_warm', 'sign_white', 'alu_white')))
    lamp(F.at((u0 + u1) / 2, H1 - .1, 1.3), '#ffd9a0', 1.6, 7, angle=75, seen=90)

def front(F, st, floors, y0, rnd, detail=1, party=False):
    """Covers one wall. F starts at pavement level; y0 is how far below that the wall goes."""
    M = F.M; w = F.w; n = max(1, round(w / st['bay'])); b = w / n; H_ = st['gh'] + (floors - 1) * st['fh']
    if y0 < 0: F.rect(st['base'], 0, y0, w, 0, .02 if st['base'] != st['wall'] else 0)
    if party or w < 1.8: F.rect(st['wall'], 0, 0, w, H_); return
    ww = min(st['w'], b - .16) if w > 2.4 else min(st['w'], w - .6)
    near = detail and FRONT.distance(Point(F.at(w / 2, 0)[[0, 2]])) < 75; H0 = []; shops = near and rnd.random() < st['shop'] and w > 4 and abs(H(*map(float, F.a[[0, 2]])) - H(*map(float, F.b[[0, 2]]))) < 1.2
    g = st['ground'] or st['wall']; gh = st['gh']
    if shops:
        k = max(1, round(w / 5.6)); q = w / k
        for i in range(k): F.rect(g, i * q, 0, i * q + .28, gh); F.rect(g, (i + 1) * q - .28, 0, (i + 1) * q, gh); F.rect(g, i * q + .28, gh - .35, (i + 1) * q - .28, gh); shopfront(F, i * q + .28, (i + 1) * q - .28, gh, rnd)
    else:
        door = n // 2 if w > 7 else -1
        for i in range(n): c = (i + .5) * b; H0.append((c - ww / 2, 0 if i == door else st['sill'] + .15, c + ww / 2, min(gh - .5, st['sill'] + .15 + st['h'] + .2)))
        F.holes(g, H0, 0, 0, w, gh, st['deep'])
        for i, h in enumerate(H0):
            F.window(*h, -st['deep'], st['frame'], st['nx'], glass=st['glass'] if i != door else 'glass_shop', splits=[.78] if i == door else st['splits'])
            if i == door: F.box('steel_white' if st['frame'] == 'alu_white' else 'alu_dark', h[0] - .5, h[3] + .12, h[2] + .5, h[3] + .26, 0, 1.3); lamp(F.at((h[0] + h[2]) / 2, h[3], 1.0), rng=6, energy=1.2, seen=80)
    if st['band'] or st['ground']: F.box(st['band'] or 'alu_grey', 0, gh - .12, w, gh + .12, 0, .10)
    bal = [near or rnd.random() < .7 for _ in range(n)]; pick = [rnd.random() < st['balcony'] for _ in range(n)]
    HH = [(((i + .5) * b - ww / 2), gh + f * st['fh'] + (st['sill'] if not pick[i] else .05), ((i + .5) * b + ww / 2), gh + f * st['fh'] + st['sill'] + st['h']) for f in range(floors - 1) for i in range(n)]
    F.holes(st['wall'], HH, 0, gh, w, H_, st['deep'], 'alu_grey' if st['wall'].startswith('panel') else None)
    for j, h in enumerate(HH):
        i, f = j % n, j // n
        if not detail: F.rect(st['glass'], *h, -st['deep'], ((zlib.crc32(b'%d%d' % (j, int(F.a[0] * 9))) % 4096) / 4096, min((h[2] - h[0]) / 10, 1), min((h[3] - h[1]) / 10, 1), 1), [(0, 0), (h[2] - h[0], 0), (h[2] - h[0], h[3] - h[1]), (0, h[3] - h[1])]); F.box(st['frame'], (h[0] + h[2]) / 2 - .04, h[1], (h[0] + h[2]) / 2 + .04, h[3], -st['deep'], -st['deep'] + .06, skip='zyY') if st['nx'] > 1 else None; continue
        F.window(*h, -st['deep'], st['frame'], st['nx'], glass=st['glass'], splits=st['splits'], seed=f)
        if pick[i]: F.rail(max(.1, h[0] - .45), min(w - .1, h[2] + .45), gh + f * st['fh'] + .02, 0, 1.45, 1.1, st['bkind'])
        elif st['lintel']: F.box(st['lintel'], h[0] - .14, h[3], h[2] + .14, h[3] + .28, 0, .05); F.box(st['lintel'], h[0] - .12, h[1] - .14, h[2] + .12, h[1], 0, .11)
        elif st['wall'][:5] in ('brick', 'buff_', 'buff'): F.box('sandstone_pale', h[0] - .08, h[1] - .09, h[2] + .08, h[1], -.05, .06)
        if st['panel'] and not pick[i] and (i * 7 + f) % 3 == 0 and h[2] + .7 < (i + 1) * b: F.box(st['panel'], h[2] + .04, h[1], h[2] + .62, h[3], -.1, .02)
    if st['strip']:
        for i in range(n + 1): u = min(max(i * b, .06), w - .06); F.box('alu_grey', u - .05, gh, u + .05, H_, 0, .16)
        for f in range(floors): F.box('alu_grey', 0, gh + f * st['fh'] - .06, w, gh + f * st['fh'] + .06, 0, .1)
    if st['cornice']: F.box(st['cornice'], -.1, H_ - .55, w + .1, H_ - .3, 0, .22, skip=''); F.box(st['cornice'], -.2, H_ - .3, w + .2, H_, 0, .42, skip='')

def hip(M, mat, ring, y, rise, eaves=.35):
    """Sloping roof over any outline: a skirt up to a smaller flat or ridge."""
    p = Polygon(ring); o = p.buffer(eaves, join_style='mitre'); R = p.minimum_rotated_rectangle; e = list(R.exterior.coords); a, b = np.subtract(e[1], e[0]), np.subtract(e[2], e[1]); la, lb = np.linalg.norm(a), np.linalg.norm(b)
    if p.area / R.area > .86 and min(la, lb) < 17:
        r = ccw(R.buffer(eaves, join_style='mitre').exterior.coords)[:4]; q = [np.array(k) for k in r]
        if np.linalg.norm(q[1] - q[0]) < np.linalg.norm(q[2] - q[1]): q = q[1:] + q[:1]
        w = np.linalg.norm(q[2] - q[1]); d = unit(q[1] - q[0]); m0, m1 = (q[0] + q[3]) / 2 + d * w * .5, (q[1] + q[2]) / 2 - d * w * .5
        if (m1 - m0) @ d < 0: m0 = m1 = (m0 + m1) / 2
        P = lambda k, h=0: V(k[0], y + h, k[1]); t = min(rise, w * .42)
        for quad in ((P(q[0]), P(q[1]), P(m1, t), P(m0, t)), (P(q[2]), P(q[3]), P(m0, t), P(m1, t)), (P(q[1]), P(q[2]), P(m1, t), P(m1, t)), (P(q[3]), P(q[0]), P(m0, t), P(m0, t))):
            u = unit(quad[1] - quad[0]); s = unit(np.cross(np.cross(u, quad[2] - quad[0]), u)); M.quad(mat, *quad, [((k - quad[0]) @ u, -((k - quad[0]) @ s)) for k in quad])
        M.flat('render_white', [tuple(k) for k in q], y, False)
    else:
        # Rings stepping inwards, each a little higher; every triangle is flat and its slates run down the slope.
        import shapely
        o = o.simplify(.15); edge = o.exterior; run = rise * 1.1 + eaves; hgt = lambda x, z: y + rise * min(1, edge.distance(Point(x, z)) / run)
        steps = [o.buffer(-run * k / 4, join_style='mitre') for k in range(5)]
        for k in range(5):
            band = steps[k].difference(steps[k + 1]) if k < 4 else steps[4]
            for A in polys(band):
                if A.area < .02: continue
                for t in shapely.constrained_delaunay_triangles(A).geoms:
                    P = [V(c[0], hgt(*c), c[1]) for c in t.exterior.coords[:3]]; n = np.cross(P[1] - P[0], P[2] - P[0])
                    if abs(n[1]) < 1e-6: continue
                    if n[1] < 0: P = [P[0], P[2], P[1]]; n = -n
                    n = unit(n); u = np.cross(V(0, 1, 0), n); flat_ = np.linalg.norm(u) < .05; u = V(1, 0, 0) if flat_ else unit(u); w = np.cross(u, n); M.tri_soup('roofing' if flat_ and k == 4 else mat, P, [tuple(n)] * 3, [(q @ u, q @ w) for q in P], (0, 1, 2))
        M.flat('render_white', o.exterior.coords, y, False)

def flat_roof(M, ring, y, st, rnd, detail=1, top=None):
    p = Polygon(ring); M.flat(st['rw'] if st['rw'] != 'slate' else 'roofing', ring, y); ph = .9; i = p.buffer(-.3, join_style='mitre')
    m = st['wall']; M.wall(m, ring, y, y + ph)
    for q in polys(i): r = ccw(q.exterior.coords); M.wall('concrete', r[::-1], y, y + ph); M.flat('alu_grey', ring, y + ph, True, [r])
    if top == 'attic' and p.area > 160:      # set-back glazed top floor under wide eaves
        for q in polys(p.buffer(-2.2, join_style='mitre')):
            r = tidy(q, .3)
            for a, b in zip(r, r[1:] + r[:1]):
                F = Face(M, a, b, y)
                if F.w < .3: continue
                k = max(1, round(F.w / 1.7)); F.rect('alu_grey', 0, 0, F.w, .15); 
                for t in range(k): F.window(F.w * t / k, .15, F.w * (t + 1) / k, 2.7, 0, 'alu_dark', 1, glass='glass_office')
            o = q.buffer(1.0, join_style='mitre'); c = ccw(o.exterior.coords); M.wall('alu_grey', c, y + 2.7, y + 2.98); M.flat('zinc', c, y + 2.98); M.flat('panel_white', c, y + 2.7, False); y2 = y + 2.98
            _plant(M, q, y2, rnd, detail)
    else: _plant(M, p, y, rnd, detail)
def _plant(M, p, y, rnd, detail):
    q = p.buffer(-3.2)
    if q.is_empty or p.area < 120: return
    c = q.representative_point(); R = p.minimum_rotated_rectangle; e = np.array(R.exterior.coords); d = unit(np.array([*(e[1] - e[0]), 0])[[0, 2, 1]] * [1, 0, 1]) if 0 else unit(V(e[1][0] - e[0][0], 0, e[1][1] - e[0][1])); X = [d, V(0, 1, 0), np.cross(d, V(0, 1, 0))]; k = min(1., math.sqrt(p.area) / 40)
    M.box('panel_grey', V(c.x, y + 1.1, c.y), (7 * k + 1, 2.2, 4 * k + 1), X)
    if detail:
        for i in range(int(3 + p.area / 250)):
            a = rnd.random() * 6.28; u = V(c.x, y, c.y) + V(math.cos(a), 0, math.sin(a)) * rnd.uniform(4, 9)
            if q.contains(Point(u[0], u[2])): M.box('steel', u + V(0, .5, 0), (1.2, 1, .9), X); M.cyl('iron', u + V(0, 1, 0), .35, .06, 10)

def building(M, poly, st, floors, seed=0, detail=1, others=None, y=None):
    """The whole of an ordinary building. others: neighbouring outlines, so shared walls get no windows."""
    st = S[st] if isinstance(st, str) else st; rnd = random.Random(seed); r = tidy(poly); lo, g = base(r); g = y if y is not None else g
    if len(r) < 3: return g
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g)
        if F.w < .05: continue
        mid = F.at(F.w / 2, 0, .8); party = others is not None and others.contains(Point(mid[0], mid[2])); front(F, st, floors, lo - g, rnd, detail, party)
    top = g + st['gh'] + (floors - 1) * st['fh']
    if st['roof'] == 'hip': hip(M, st['rw'], r, top, 3.4, st['eaves'])
    else: flat_roof(M, r, top, st, rnd, detail, st['top'])
    return top
