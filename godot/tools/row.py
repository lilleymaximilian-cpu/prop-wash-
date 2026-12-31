"""The stone riverside row, the domed corner building, the Glasshouse shell and the skyline landmarks, modelled from photographs supplied by the owner."""
from kit import *; import shapely
from shapely.geometry import Point, LineString, Polygon, box
WARM = '#ffd592'
def uplight(F, u, v=.5, e=5, r=17, d=.9, c=WARM): lamp(F.at(u, v, d), c, e, r, to=tuple(V(0, 1, 0) - F.n * .10), angle=34, seen=480)
def tri(F, mat, u, v, w, h, d):
    """A small triangular pediment standing off the wall."""
    a, b, c = F.at(u - w / 2, v, d), F.at(u + w / 2, v, d), F.at(u, v + h, d); F.M.tri_soup(mat, [a, b, c], [tuple(F.n)] * 3, [(0, 0), (w, 0), (w / 2, -h)], (0, 1, 2)); F.M.bar(mat, F.at(u - w / 2 - .08, v, d / 2 + .1), F.at(u, v + h, d / 2 + .1), .16, d + .14); F.M.bar(mat, F.at(u + w / 2 + .08, v, d / 2 + .1), F.at(u, v + h, d / 2 + .1), .16, d + .14); F.box(mat, u - w / 2 - .1, v - .14, u + w / 2 + .1, v + .02, 0, d + .16, skip='')
def seg(F, mat, u, v, w, h, d):
    """The curved kind."""
    P = [(u - w / 2 * math.cos(t), v + h * math.sin(t)) for t in np.linspace(0, math.pi, 9)]
    for a, b in zip(P, P[1:]): F.M.quad(mat, F.at(a[0], v, d), F.at(b[0], v, d), F.at(*b, d), F.at(*a, d)); F.M.bar(mat, F.at(*a, d / 2 + .1), F.at(*b, d / 2 + .1), .15, d + .14)
    F.box(mat, u - w / 2 - .1, v - .14, u + w / 2 + .1, v + .02, 0, d + .16, skip='')

def classic(F, floors, bay, wall='honey', trim='honey_pale', win=1.2, frame='alu_white', pil=False, uplit=True, gables=(), arcade_glass='glass_shop', plainwall=False):
    """A Victorian stone front. floors: (height, kind) from the pavement up. Kinds: arcade, ped, seg, mix, arch, plain, shop, small."""
    M = F.M; w = F.w; n = max(1, round(w / bay)); b = w / n; v = 0; cen = [(i + .5) * b for i in range(n)]
    for f, (fh, kind) in enumerate(floors):
        t = v + fh
        if plainwall: F.rect(wall, 0, v, w, t); v = t; continue
        if kind in ('arcade', 'arch'):
            ww = min(b * .66, 3.0) if kind == 'arcade' else min(win * 1.05, b - .6); lo = v if kind == 'arcade' else v + .8; hi = t - .75
            hi = max(hi, lo + ww / 2 + .4)
            for i, c in enumerate(cen):
                a, z = c - ww / 2, c + ww / 2; F.rect(wall, i * b, v, a, t); F.rect(wall, z, v, (i + 1) * b, t); F.rect(wall, a, v, z, lo); F.rect(wall, a, hi, z, t); arch_fill(F, wall, a, z, lo, hi, 0, .42)
                F.window(a, lo, z, hi, -.40, 'alu_dark' if kind == 'arcade' else frame, 2, glass=arcade_glass if kind == 'arcade' else 'glass', splits=[.62])
                P = [(c - (ww / 2 + .13) * math.cos(q), hi - ww / 2 + (ww / 2 + .13) * math.sin(q)) for q in np.linspace(0, math.pi, 13)]; [M.bar(trim, F.at(*p, .04), F.at(*q, .04), .24, .16) for p, q in zip(P, P[1:])]; F.box(trim, c - .16, hi - .05, c + .16, hi + .38, 0, .2)
                if kind == 'arcade': [F.box(trim, u - .2, hi - ww / 2 - .22, u + .2, hi - ww / 2, 0, .14) for u in (a - .2, z + .2)]
        elif kind == 'shop':
            k = max(1, round(w / 5)); q = w / k; rnd = random.Random(int(abs(F.a[0]) * 7))
            for i in range(k): F.rect(wall, i * q, v, i * q + .4, t); F.rect(wall, (i + 1) * q - .4, v, (i + 1) * q, t); F.rect(wall, i * q + .4, t - .5, (i + 1) * q - .4, t); shopfront(F, i * q + .4, (i + 1) * q - .4, t - .15, rnd)
        else:
            sm = kind == 'small'; ww = win * (.95 if sm else 1); h0 = v + (.75 if not sm else .6); h1 = t - (.55 if sm else .95); Hs = [(c - ww / 2, h0, c + ww / 2, h1) for c in cen]; F.holes(wall, Hs, 0, v, w, t, .3)
            for i, h in enumerate(Hs):
                F.window(*h, -.3, frame, 1, splits=[.5], glass='glass', seed=f); [F.box(trim, u, h0, u + .15, h1, 0, .10) for u in (h[0] - .17, h[2] + .02)]; F.box(trim, h[0] - .25, h0 - .2, h[2] + .25, h0, 0, .2)
                k = kind if kind != 'mix' else ('ped', 'seg')[i % 2]
                if k == 'ped': tri(F, trim, cen[i], h1 + .2, ww + .6, .5, .16)
                elif k == 'seg': seg(F, trim, cen[i], h1 + .2, ww + .6, .42, .16)
                else: F.box(trim, h[0] - .25, h1 + .02, h[2] + .25, h1 + .2, 0, .15)
        F.box(trim, 0, t - .2, w, t + .06, 0, .24, skip=''); F.box(trim, 0, t - .34, w, t - .2, 0, .12); v = t
        if pil and f > 0:
            for i in range(n + 1): u = min(max(i * b, .22), w - .22); F.box(trim, u - .2, t - fh, u + .2, t - .3, 0, .16); F.box(trim, u - .28, t - .55, u + .28, t - .32, 0, .22)
    F.box(trim, -.1, v - .25, w + .1, v + .05, 0, .5, skip=''); F.box(trim, -.2, v + .05, w + .2, v + .28, 0, .72, skip='')
    if not plainwall:
        for i in range(int(w / .62)): F.box(trim, .15 + i * .62, v - .5, .37 + i * .62, v - .25, 0, .4, skip='')
        if uplit: [uplight(F, i * b if 0 < i < n else (.3 if i == 0 else w - .3)) for i in range(0, n + 1, 1 if b > 3.2 else 2)]
    for g, gw, gh in gables:       # dormer gables breaking the roof line
        u = w * g; F.rect(wall, u - gw / 2, v + .28, u + gw / 2, v + gh, -.02); F.box(trim, u - gw / 2 - .12, v + .28, u - gw / 2 + .22, v + gh, -.3, .12, skip=''); F.box(trim, u + gw / 2 - .22, v + .28, u + gw / 2 + .12, v + gh, -.3, .12, skip=''); F.window(u - gw * .2, v + .7, u + gw * .2, v + gh - .5, .02, frame, 2, splits=[.5]); (seg if gw > 2.6 else tri)(F, trim, u, v + gh, gw, gw * .34, .2)
        for s in (-1, 1): q = [F.at(u + s * gw / 2, v + .2, 0), F.at(u + s * gw / 2, v + .2, -3.4), F.at(u + s * gw / 2, v + gh, -3.4), F.at(u + s * gw / 2, v + gh, 0)]; M.quad(wall, *(q if s > 0 else (q[1], q[0], q[3], q[2]))); M.quad('slate', *([F.at(u, v + gh + gw * .34, 0), F.at(u + gw / 2, v + gh, 0), F.at(u + gw / 2, v + gh, -4), F.at(u, v + gh + gw * .34, -4)] if s > 0 else [F.at(u - gw / 2, v + gh, 0), F.at(u, v + gh + gw * .34, 0), F.at(u, v + gh + gw * .34, -4), F.at(u - gw / 2, v + gh, -4)]))
    return v

def block(M, p, floors, bay, others=None, rise=4., gables=(), chim=2, full=lambda F: F.n[2] > .55 and F.w > 4, **k):
    r = tidy(p, .35); lo, g = base(r); T = sum(f[0] for f in floors)
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); F.rect('sandstone_old', 0, lo - g, F.w, 0)
        if F.w < .05: continue
        m = F.at(F.w / 2, 0, 1.0); party = others is not None and others.contains(Point(m[0], m[2]))
        if party or F.w < 2: classic(F, floors, bay, plainwall=True, **k)
        elif full(F): classic(F, floors, bay, gables=gables, **k)
        else: classic(F, [(h, 'plain') for h, _ in floors], bay * 1.15, **{**k, 'uplit': False})
    hip(M, 'slate', r, g + T + .25, rise, .5); c = p.representative_point(); R = p.minimum_rotated_rectangle; e = np.array(R.exterior.coords); d = unit(V(*[(e[1] - e[0])[0], 0, (e[1] - e[0])[1]])); wall = k.get('wall', 'honey')
    for i in range(chim):
        q = np.array(p.buffer(-1.6).exterior.interpolate((i + .3) / chim, True).coords[0]) if not p.buffer(-1.6).is_empty and p.buffer(-1.6).geom_type == 'Polygon' else np.array(c.coords[0]); o = V(q[0], g + T + 2.6, q[1]); M.box(wall if 'panel' not in wall else 'brick_dark', o, (1.9, 4.6, .8), [d, V(0, 1, 0), np.cross(d, V(0, 1, 0))])
        for j in (-.6, 0, .6): M.cyl('panel_copper', o + d * j + V(0, 2.3, 0), .15, .6, 8)
    return r, g, T

def row(B):
    get = lambda k: max(B[k], key=lambda p: p.area); ids = ['92b69', 'de2f2', 'ee5e3', 'a046f', '2d470', 'c668e', 'ea208', '15974', '7268a']; P = {k: get(k) for k in ids}; P['ex'] = get('Exchange Buildings'); P['bc'] = get('Baltic Chambers'); al = lambda k: unary_union([v for q, v in P.items() if q != k]).buffer(.4)
    M = Mesh(); r, g, T = block(M, P['ex'], [(5.6, 'arcade'), (4.4, 'mix'), (4.2, 'seg'), (3.6, 'arch')], 3.4, al('ex'), 4.4, gables=[(.06, 3.2, 3.0), (.3, 2.0, 2.4), (.5, 3.6, 3.2), (.7, 2.0, 2.4), (.94, 3.2, 3.0)], chim=6, full=lambda F: (F.n[2] > .4 or F.n[0] < -.6) and F.w > 4, arcade_glass='glass_shop'); M.save('exchange_buildings')
    p = get('44713'); M = Mesh()      # the ornate hotel facing the Guildhall
    block(M, p, [(5.4, 'arcade'), (4.0, 'mix'), (3.7, 'seg'), (3.4, 'ped'), (3.0, 'arch')], 3.3, unary_union([q for k, v in B.items() if k not in ('44713',) for q in v if q.distance(p) < 3 and q.intersection(p).area < p.area * .5]).buffer(.3), 4.2, gables=[(.08, 3.2, 3.2), (.29, 2.0, 2.4), (.5, 3.6, 3.4), (.71, 2.0, 2.4), (.92, 3.2, 3.2)], chim=5, full=lambda F: F.n[2] > .1 and F.w > 4); M.save('sandhill_hotel')
    M = Mesh()
    block(M, P['92b69'], [(4.6, 'arcade'), (3.7, 'ped'), (3.4, 'plain'), (3.0, 'small')], 2.6, al('92b69'), 2.4)
    block(M, P['de2f2'], [(4.8, 'arcade'), (4.0, 'ped'), (3.6, 'arch'), (3.0, 'small')], 2.8, al('de2f2'), 4, gables=[(.22, 3.4, 3.4), (.78, 3.4, 3.4)], pil=True)
    block(M, P['ee5e3'], [(4.2, 'shop'), (3.4, 'plain'), (3.4, 'plain'), (3.4, 'plain'), (3.2, 'plain')], 2.2, al('ee5e3'), 2.0, chim=0, wall='panel_red', trim='panel_red', frame='alu_dark', win=1.7, uplit=False)
    block(M, P['a046f'], [(4.6, 'arch'), (4.4, 'ped'), (3.0, 'small')], 3.0, al('a046f'), 5.2, win=1.25)      # the Custom House
    block(M, P['2d470'], [(4.4, 'shop'), (3.8, 'seg'), (3.4, 'plain'), (2.8, 'small')], 2.7, al('2d470'), 4.6)
    p = P['c668e']; r = tidy(p, .35); lo, g = base(r); o = al('c668e'); rnd = random.Random(2)      # white modern grid with deep upright slots
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); F.rect('concrete', 0, lo - g, F.w, 0); m = F.at(F.w / 2, 0, 1); w = 'render_white'; Hh = 15.4
        if F.w < 2 or o.contains(Point(m[0], m[2])): F.rect(w, 0, 0, F.w, Hh); continue
        n = max(1, round(F.w / 2.6)); bb = F.w / n
        for i in range(n):
            Hs = [((i + .5) * bb - .55, v0, (i + .5) * bb + .55, v1) for v0, v1 in ((5.0, 9.0), (10.0, 14.4))]; F.holes(w, Hs, i * bb, 4.2, (i + 1) * bb, Hh, .55); [F.window(*h, -.52, 'alu_dark', 1, glass='glass_office', splits=[.5]) for h in Hs]
            F.window(i * bb + .15, 0, (i + 1) * bb - .15, 3.7, -.5, 'alu_dark', 2, glass='glass_shop'); F.box('panel_copper' if F.n[2] > .5 else 'panel_dark', i * bb - .15, 0, i * bb + .15, 4.2, -.5, .02); F.rect('panel_dark', i * bb, 3.7, (i + 1) * bb, 4.2)
    flat_roof(M, r, g + 15.4, S['office_white'], rnd, 1, 'attic')
    block(M, P['ea208'], [(4.0, 'shop'), (3.5, 'plain'), (3.3, 'plain'), (3.1, 'plain')], 1.8, al('ea208'), 3.6, wall='timber_dark', trim='alu_white', win=1.25, frame='alu_white', uplit=False, chim=1)
    block(M, P['15974'], [(5.0, 'arcade'), (4.2, 'seg'), (3.8, 'arch')], 3.6, al('15974'), 4.6, gables=[(.2, 3.2, 3.2), (.5, 2.0, 2.2), (.8, 3.2, 3.2)], pil=True)
    block(M, P['7268a'], [(4.2, 'plain'), (3.4, 'plain'), (3.4, 'plain'), (3.0, 'small')], 2.8, al('7268a'), 4.0, wall='brick_dark', trim='sandstone_red', full=lambda F: F.n[2] > .6 and F.w > 4, gables=[(.25, 2.2, 2.4), (.75, 2.2, 2.4)], uplit=False); M.save('stone_row')
    # The domed corner building.
    M = Mesh(); p = P['bc']; r, g, T = block(M, p, [(4.6, 'shop'), (3.8, 'plain'), (3.6, 'plain'), (3.6, 'plain'), (3.2, 'small')], 2.9, al('bc'), 5.0, gables=[(.3, 2.0, 2.4)], full=lambda F: F.n[2] > -.2 and F.w > 4, pil=True, chim=1); c = V(-143.2, 0, 9.4); R = 4.3; U = V(0, 1, 0)
    ang = np.linspace(-1.15, 2.75, 7); dr = lambda t: V(math.cos(t), 0, math.sin(t)); fr = lambda t: [unit(np.cross(U, dr(t))), U, dr(t)]; at = lambda t, q, y: c + dr(t) * q + V(0, g + y, 0)
    M.cyl('honey', c + V(0, g - 1.5, 0), R, 17.4, 32); y1 = 15.9
    for t in ang:
        for y, h in ((6.6, 1.8), (10.3, 1.9), (13.9, 1.3)): M.box('glass_office', at(t, R, y), (1.15, h, .12), fr(t), (abs(math.sin(t * 7 + y)), .12, h / 10, 1)); M.box('honey_pale', at(t, R + .03, y + h / 2 + .12), (1.5, .2, .26), fr(t)); M.box('honey_pale', at(t, R + .03, y - h / 2 - .08), (1.5, .16, .3), fr(t)); M.box('alu_dark', at(t, R + .07, y), (.07, h, .06), fr(t))
    for t in ang[1:-1]: M.box('glass_shop', at(t, R, 1.9), (2.0, 3.2, .16), fr(t), (abs(math.sin(t * 5)), .2, .32, 1))
    for y, q, h in ((3.7, .22, .75), (8.1, .16, .3), (12.0, .2, .3), (15.4, .5, .3), (15.7, .75, .35)): M.cyl('honey_pale' if y != 3.7 else 'panel_dark', c + V(0, g + y, 0), R + q, h, 32)
    sign('CORNER COFFEE', at(.8, R + .3, 4.05), dr(.8), .62, 'sign_warm')
    M.cyl('glass_office', c + V(0, g + 16.0, 0), R - 1.1, 6.6, 24)      # glazed drum behind a ring of columns
    for t in np.linspace(0, 2 * math.pi, 12, endpoint=False): M.cyl('honey_pale', at(t, R - .35, 16.05), .27, 5.6, 14, .23); M.box('honey_pale', at(t, R - .35, 21.75), (.75, .3, .75), fr(t))
    M.cyl('honey_pale', c + V(0, g + 21.9, 0), R + .15, .5, 32); M.cyl('honey_pale', c + V(0, g + 22.4, 0), R + .5, .3, 32); M.cyl('glass_office', c + V(0, g + 22.7, 0), R - .7, 2.3, 24); [M.box('alu_grey', at(t, R - .68, 23.85), (.12, 2.3, .12), fr(t)) for t in np.linspace(0, 2 * math.pi, 16, endpoint=False)]; M.cyl('verdigris', c + V(0, g + 25.0, 0), R - .35, .35, 28)
    q = np.linspace(0, math.pi / 2, 10); M.tube('verdigris', [c + V(0, g + 25.3 + 4.2 * math.sin(k), 0) for k in q], [max(.05, (R - .55) * math.cos(k)) for k in q], 28); [M.tube('gold', [at(t, (R - .5) * math.cos(k), 25.32 + 4.25 * math.sin(k)) for k in q], .05, 5, False) for t in np.linspace(0, 2 * math.pi, 12, endpoint=False)]; M.cyl('gold', c + V(0, g + 29.4, 0), .06, 1.8, 6)
    for t in ang: lamp(at(t, R + 1.0, .5), WARM, 6, 22, to=tuple(U - dr(t) * .06), angle=26, seen=480)
    for t in ang[::2]: lamp(at(t, R + .4, 16.3), '#ffd27a', 4, 9, to=(0, 1, 0), angle=45, seen=480); lamp(at(t, R + .6, 23.0), '#8dffc0', 2.6, 9, to=tuple(U - dr(t) * .2), angle=50, seen=480)
    M.save('baltic_chambers')

def guildhall(B):
    M = Mesh(); p = max(B['The Guildhall'], key=lambda p: p.area); r = tidy(p, .2); lo, g = base(r); E = [Face(M, a, b, g) for a, b in zip(r, r[1:] + r[:1])]
    for F in E:
        F.rect('sandstone_old', 0, lo - g, F.w, 0)
        if F.w < 1.2: F.rect('honey', 0, 0, F.w, 11.4); continue
        round_ = F.at(0, 0)[0] > -372; 
        if round_:      # the bowed east end, with its ring of Doric columns
            F.rect('glass_shop', 0, 0, F.w, 4.4, -1.6, (.3, F.w / 10, .4, 1), [(0, 0), (F.w, 0), (F.w, 4), (0, 4)]); F.rect('paving', 0, 0, F.w, .02, -.8); classic(F, [(4.4, 'plain')], 3, plainwall=True) if False else None; F.box('honey_pale', 0, 4.2, F.w, 4.9, -1.6, .15, skip=''); G_ = Face(M, tuple(F.a[[0, 2]]), tuple(F.b[[0, 2]]), g + 4.9); classic(G_, [(3.7, 'ped' if F.w > 2.4 else 'plain'), (2.8, 'small')], 3.0, uplit=False, win=min(1.2, F.w * .5)); M.cyl('honey_pale', F.at(0, 0, -.35), .46, 4.2, 16, .38); M.box('honey_pale', F.at(0, 4.12, -.35), (1.1, .2, 1.1), F.R); uplight(F, F.w / 2, .4, 4, 14, .8)
        else: classic(F, [(4.7, 'arcade'), (4.0, 'arch'), (2.7, 'small')], 3.3)
    hip(M, 'slate', r, g + 11.6, 3.2, .4); F = max(E, key=lambda F: F.w * (F.n[2] < 0)); F = Face(M, tuple(F.a[[0, 2]]), tuple(F.b[[0, 2]]), g); tri(F, 'honey', F.w * .5, 11.7, 13, 2.7, .25)
    c = p.centroid; o = V(c.x - 14, g + 13, c.y); M.box('honey_pale', o + V(0, 1, 0), (4, 3, 4)); M.cyl('honey_pale', o + V(0, 2.4, 0), 1.7, 3.0, 8); [M.box('glass_dark', o + V(math.cos(t) * 1.6, 3.9, math.sin(t) * 1.6), (.9, 1.9, .9)) for t in np.arange(4) * math.pi / 2]; q = np.linspace(0, math.pi / 2, 7); M.tube('zinc', [o + V(0, 5.4 + 1.6 * math.sin(k), 0) for k in q], [max(.05, 1.9 * math.cos(k)) for k in q], 16); M.cyl('gold', o + V(0, 7, 0), .05, 1.4, 6); M.save('guildhall')

def glasshouse(B):
    """Three bulging halls under one steel shell that rolls right down on the river side, open and glazed at both ends."""
    from scipy.interpolate import CubicSpline
    from heroes import rect_of
    M = Mesh(); p = max(B['The Glasshouse'], key=lambda p: p.area); q = rect_of(p); F = Face(M, q[2], q[3], 0); W = F.w; g = 11.; NU, NV = 96, 46
    K = np.array([(-3, 0), (2.5, 4), (5.5, 10), (5.2, 17), (0, 25), (-9, 31.5), (-21, 35), (-34, 34.5), (-48, 30), (-60, 23), (-70, 14), (-76, 4)], float); t = np.linspace(0, 1, len(K)); cs = CubicSpline(t, K); C = cs(np.linspace(0, 1, NV + 1))
    hump = lambda x: (.80 + .20 * abs(math.sin(math.pi * (x * .92 + .36))) ** .55) * (1.04 - .035 * x)      # x: 0 at the west end, 3 at the east
    def pt(i, j, k=1.): x = i / NU * 3; s = hump(x); d, h = C[j]; return F.at(W - W * i / NU, 0, (d + 30) * s - 30 - 3) + V(0, g + h * s * k, 0)
    P = [[pt(i, j) for j in range(NV + 1)] for i in range(NU + 1)]
    for i in range(NU):
        for j in range(NV):
            top = 13 + (i * 5 % 7) - (i * 3 % 4) if i % 8 < 5 else 7 + i % 3; gl = 1 <= j < top; a, b, c, d = P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]; n = np.cross(b - a, d - a); out = (a + c) / 2 - (F.at(W - W * i / NU, 0, -33) + V(0, g + 10, 0)); v = (a, b, c, d) if n @ out > 0 else (b, a, d, c); m = 'glass_office' if gl else 'shell'
            M.quad(m, *v, [(0, 0), (1.2, 0), (1.2, 1.2), (0, 1.2)] if gl else None, ((i // 6 * .137 + .3) % 1, .7, .5, 1) if gl else None); M.quad('steel_white' if not gl else 'clear', *v[::-1])
    for i in range(0, NU + 1, 2): [M.bar('steel', P[i][j], P[i][j + 1], .11, .16) for j in range(NV)]
    for j in range(0, NV + 1, 2): [M.bar('steel', P[i][j], P[i + 1][j], .09, .14) for i in range(NU)]
    for e, i in ((1, 0), (-1, NU)):       # glazed ends, set back under a white rim
        M.tube('steel_white', [P[i][j] for j in range(NV + 1)], .85, 8); sc = hump(i / NU * 3); u = W - W * i / NU; D = (C[:, 0] + 30) * sc - 33; Y = C[:, 1] * sc; k = int(np.argmax(D)); hx, hy = D[k:][::-1], Y[k:][::-1]; ds = np.linspace(hx[0] + .5, hx[-1] - .2, 27); back = u - e * 5
        for a, b in zip(ds, ds[1:]):
            ya, yb = np.interp(a, hx, hy) - .4, np.interp(b, hx, hy) - .4; Z = [F.at(back, 0, a) + V(0, g - 1, 0), F.at(back, 0, b) + V(0, g - 1, 0), F.at(back, 0, b) + V(0, g + yb, 0), F.at(back, 0, a) + V(0, g + ya, 0)]; n = np.cross(Z[1] - Z[0], Z[3] - Z[0]); v = Z if n @ (F.x * e) > 0 else [Z[1], Z[0], Z[3], Z[2]]
            M.quad('glass_office', *v, [(0, 0), (3, 0), (3, yb), (0, ya)], (.31, .5, .9, 1)); M.bar('steel_white', Z[0], Z[3], .16, .3)
        for h in np.arange(4, 34, 4.2):
            ok = [d for d in ds if np.interp(d, hx, hy) > h + .4]
            if len(ok) > 1: M.bar('steel_white', F.at(back, 0, ok[0]) + V(0, g + h, 0), F.at(back, 0, ok[-1]) + V(0, g + h, 0), .14, .25)
        for a in (.2, .4, .6, .8): lamp(F.at(back + e * 1.5, 0, hx[0] + (hx[-1] - hx[0]) * a) + V(0, g + 9, 0), '#ffd58a', 12, 30, 'omni', seen=800)
    for a in np.linspace(.08, .92, 7): lamp(F.at(W * a, 0, 9) + V(0, g + 1, 0), '#9fc4ff', 12, 45, to=tuple(V(0, 1, 0) - F.n * .35), angle=46, seen=800)
    r = ccw(p.buffer(.5).intersection(Polygon([tuple(F.at(u, 0, d)[[0, 2]]) for u, d in ((2, -4), (W - 2, -4), (W - 2, -76), (2, -76))])).exterior.coords); M.wall('concrete_pale', r, 4, g + .6); M.flat('concrete_pale', r, g + .6); M.save('glasshouse', 200, False)

def landmarks(B):
    """All Saints' spire and the Castle Keep, on the skyline above the row."""
    M = Mesh(); p = B['068b8'][0]; c = p.centroid; g = H(c.x, c.y); m = 'honey_pale'; k = V(c.x + 4, g, c.y + p.bounds[3] * 0 + 9); M.box(m, k + V(0, 13, 0), (8, 26, 8)); y = 26
    for w, h in ((6.8, 7), (5.4, 6)):      # square stages with clocks and paired openings
        M.box(m, k + V(0, y + h / 2, 0), (w, h, w)); M.box(m, k + V(0, y + h, 0), (w + .9, .5, w + .9))
        for a in range(4): d = V(math.cos(a * math.pi / 2), 0, math.sin(a * math.pi / 2)); X = [np.cross(V(0, 1, 0), d), V(0, 1, 0), d]; (M.tube('white', [k + d * (w / 2) + V(0, y + 3, 0), k + d * (w / 2 + .12) + V(0, y + 3, 0)], 1.5, 24) if y == 26 else M.box('glass_dark', k + d * (w / 2 + .01) + V(0, y + 2.9, 0), (1.6, 3.6, .1), X))
        for a in (-1, 1):
            for b in (-1, 1): M.cyl(m, k + V(a * w * .47, y + h, b * w * .47), .35, 1.8, 8, .05)
        y += h
    for r0, r1, h in ((2.1, 1.9, 6.5), (1.5, .06, 17)): M.cyl(m, k + V(0, y, 0), r0, h, 8, r1); M.cyl(m, k + V(0, y, 0), r0 + .4, .5, 8); y += h
    M.cyl('gold', k + V(0, y - .3, 0), .06, 2.2, 6)
    for a in range(4): d = V(math.cos(a * math.pi / 2), 0, math.sin(a * math.pi / 2)); [lamp(k + d * 5 + V(0, q, 0), '#ffc56a', 6, 26, to=tuple(V(0, 1, 0) - d * .18), angle=26, seen=700) for q in (14, 32)]
    k = V(-528, H(-528, 74), 74); w = 'sandstone_old'; M.box(w, k + V(0, 11, 0), (19, 24, 17))
    for a in (-1, 1):
        for b in (-1, 1): M.box(w, k + V(a * 8.4, 13.5, b * 7.4), (4.6, 29, 4.6)); [M.box(w, k + V(a * 8.4 + i * 1.8, 28.5, b * 7.4 + j * 1.8), (.9, 1.2, .9)) for i in (-1, 0, 1) for j in (-1, 0, 1) if i or j]
    for i in range(-5, 6): [M.box(w, k + V(i * 1.6, 23.6, s * 8.2), (.85, 1.3, .6)) for s in (-1, 1)]; [M.box(w, k + V(s * 9.2, 23.6, i * 1.4), (.6, 1.3, .8)) for s in (-1, 1)]
    M.cyl('steel_white', k + V(8, 28, -7), .07, 9, 6); M.box('paint_red', k + V(9.3, 36, -7), (2.4, 1.4, .04)); [lamp(k + V(a, 1, b), '#ffb454', 6, 30, to=(-a / 60, 1, -b / 60), angle=36, seen=700) for a, b in ((13, 0), (0, 12), (13, 11), (0, -12))]; M.save('landmarks')
