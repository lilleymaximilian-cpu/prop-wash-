"""The city centre's best-known places, each modelled by hand on its mapped outline."""
import math, random
from kit import *; import row
from shapely.geometry import Point, LineString, Polygon, box
SKIP = {'134a4', '1b33c', 'a19fe', '372d1', '79ff0', '8dc27', '33a9d', '6394c', '73325', '3f0ce', 'fc66a', 'fac22', '4ee93', '8da97', 'cb83e', 'bb7c3', '37fb3', '2177a', '24911', 'b5d3a'}
U = V(0, 1, 0); st = 'honey'; pale = 'honey_pale'; old = 'sandstone_old'
def flood(p, to=(0, 1, 0), e=8, r=40, c='#ffd592', a=34, seen=600): lamp(p, c, e, r, to=to, angle=a, seen=seen)
def turn(a): return [V(math.cos(a), 0, math.sin(a)), U, V(-math.sin(a), 0, math.cos(a))]
def lathe_(M, o): M.tube('lamp', [o, o + U * .25, o + U * .6, o + U * .9], [.05, .24, .28, .08], 10); M.tube('gloss_black', [o + U * .86, o + U * .98], [.3, .1], 10); lamp(o, '#ffd9a0', 2.5, 8, 'omni', seen=150)
def figure(M, o, R, s=1., m='iron'):
    """A standing statue in a long coat."""
    M.tube(m, [o, o + U * .5 * s, o + U * 1.2 * s, o + U * 1.7 * s], [.34 * s, .30 * s, .27 * s, .32 * s], 10); M.tube(m, [o + U * 1.7 * s, o + U * 2.3 * s, o + U * 2.45 * s], [.34 * s, .36 * s, .15 * s], 10); t = np.linspace(0, math.pi, 7); M.tube(m, [o + U * (2.72 - .22 * math.cos(k)) * s for k in t], [max(.02, .2 * math.sin(k)) * s for k in t], 10); [M.bar(m, o + R[0] * .38 * k * s + U * 2.2 * s, o + R[0] * .42 * k * s + R[2] * .2 * s + U * 1.4 * s, .17 * s) for k in (-1, 1)]

def lancet(F, c, v0, w, h, m, lights=2, glass='glass_dark'):
    """A pointed church window: moulded stone surround, mullions and tracery over dark leaded glass."""
    r = w * 1.02; sp = v0 + h - r * .87; q = lambda k, e=0.: [(c + k * (w / 2 + e), v0 - e * .4), (c + k * (w / 2 + e), sp)] + [(c + k * ((r + e) * math.cos(t) - (r - w / 2)), sp + (r + e) * math.sin(t)) for t in np.linspace(0, math.acos((r - w / 2) / (r + e)), 9)[1:]]
    L, R_ = q(-1), q(1); P = L + R_[::-1][1:]; o = (c, v0 + h * .45); M = F.M; M.tri_soup(glass, [F.at(*o, .03)] + [F.at(*p, .03) for p in P], [F.n] * (len(P) + 1), [(p[0] - c, p[1] - v0) for p in [o] + P], sum([[0, i + 1, (i + 1) % len(P) + 1][::-1] for i in range(len(P))], []), (.37, w / 10, h / 10, 1))
    for k in (-1, 1):
        for e, d, b in ((.10, .12, .24), (.34, .22, .20)): Q = q(k, e); [M.bar(m, F.at(*x, d / 2), F.at(*y, d / 2), b, d, up=F.n) for x, y in zip(Q[1 if e > .2 else 0:], Q[2 if e > .2 else 1:])]
    F.box(m, c - w / 2 - .4, v0 - .35, c + w / 2 + .4, v0, 0, .3, skip=''); b = w / lights
    for i in range(1, lights): F.box(m, c - w / 2 + i * b - .06, v0, c - w / 2 + i * b + .06, sp + (.25 * w if lights % 2 or i != lights // 2 else .55 * w), .02, .13, skip='')
    for i in range(lights):
        u = c - w / 2 + (i + .5) * b
        for k in (-1, 1): M.bar(m, F.at(u + k * b / 2, sp - b * .15, .08), F.at(u, sp + b * .55, .08), .09, .1, up=F.n)
    if lights > 1: T = [F.at(c + w * .16 * math.cos(t), sp + w * .46 + w * .16 * math.sin(t), .08) for t in np.linspace(0, 2 * math.pi, 13)]; [M.bar(m, x, y, .08, .1, up=F.n) for x, y in zip(T, T[1:])]
    [F.box('gloss_black', c - w / 2, y, c + w / 2, y + .025, .03, .045) for y in np.arange(v0 + .8, sp, .8)]

def column_row(M, F, us, d, y0, y1, r=.5, corinth=True):
    for u in us:
        p = F.at(u, y0, d); M.box(pale, p + U * .2, (r * 2.7, .4, r * 2.7), F.R); M.cyl(pale, p + U * .4, r * 1.2, .25, 18); __import__('centre_photos').lathe(M, st, p + U * .6, [(r * 1.12, 0), (r, .18), (r * .97, (y1 - y0) * .4), (r * .84, y1 - y0 - 1.7)], flute=20, depth=.09); M.tube(pale, [F.at(u, y1 - 1.1, d), F.at(u, y1 - .7, d), F.at(u, y1 - .2, d)], [r * .86, r * 1.05, r * 1.45], 12); M.box(pale, F.at(u, y1 - .1, d), (r * 3, .22, r * 3), F.R)
        for k in range(8): a = k * math.pi / 4; e = F.x * math.cos(a) + F.n * math.sin(a); M.bar(pale, F.at(u, y1 - .95, d) + e * r * .85, F.at(u, y1 - .4, d) + e * r * 1.35, .14)

def theatre(p, solid):
    """Theatre Royal, Grey Street, 1837: six Corinthian columns over the pavement under a carved pediment."""
    M = Mesh(); r = tidy(p, .6); g = min(H(-701., -416.), H(-692., -389.)) + .1; T = 14.6
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g)
        if F.w > 20 and F.n[0] < -.6:
            W = F.w; row.classic(F, [(5.6, 'arcade'), (4.6, 'ped'), (4.4, 'plain')], 3.55, uplit=False, pil=True); c = W / 2; pw = 17.6; D = 4.6; F.box(pale, c - pw / 2, -1.5, c + pw / 2, .12, 0, D + .7, skip=''); us = np.linspace(c - pw / 2 + 1, c + pw / 2 - 1, 6); column_row(M, F, us, D - .3, .1, 11.4, .62); column_row(M, F, (us[0], us[-1]), 1.0, .1, 11.4, .55)
            F.box(pale, c - pw / 2, 11.4, c + pw / 2, 12.5, 0, D + .4, skip=''); F.box(st, c - pw / 2 + .1, 12.5, c + pw / 2 - .1, 13.3, 0, D + .3, skip=''); F.box(pale, c - pw / 2 - .4, 13.3, c + pw / 2 + .4, 13.75, 0, D + .9, skip='')
            [F.box(pale, u, 13.12, u + .22, 13.3, D + .3, D + .5, skip='') for u in np.arange(c - pw / 2 + .1, c + pw / 2 - .2, .48)]; [F.box(pale, c - pw / 2 - .3 - k * .5, -1.5, c + pw / 2 + .3 + k * .5, .0 - k * .16, 0, D + 1.1 + k * .4, skip='') for k in range(3)]
            [(M.tube(pale, [F.at(c + s * x, 14.05 + .1 * k, D + .2), F.at(c + s * (x + .55), 14.7 - .28 * k, D + .42), F.at(c + s * (x + 1.0), 14.25, D + .2)], [.16, .26, .08], 8), M.tube(pale, [F.at(c + s * x, 14.1, D + .3), F.at(c + s * (x + .1), 14.8 - .25 * k, D + .4)], [.2, .11], 8)) for s in (-1, 1) for k, x in enumerate((1.3, 2.6, 3.9, 5.2))]; [(M.bar('gloss_black', F.at(u, 7.4, D - .3), F.at(u, 6.6, D - .3), .05), lathe_(M, F.at(u, 5.7, D - .3))) for u in (us[1:] + us[:-1]) / 2]
            [(F.box('gloss_black', u - .62, 1.0, u + .62, 3.0, 0, .12, skip=''), F.rect('boards_cream', u - .52, 1.1, u + .52, 2.9, .13), F.rect('paint_red', u - .52, 2.2, u + .52, 2.75, .135)) for u in (1.0, W - 1.0)]
            A, B, C = F.at(c - pw / 2, 13.75, D + .2), F.at(c + pw / 2, 13.75, D + .2), F.at(c, 17.3, D + .2); M.tri_soup(st, [A, B, C], [tuple(F.n)] * 3, [(0, 0), (pw, 0), (pw / 2, -3.5)], (0, 1, 2))
            for s in (-1, 1): e0, e1 = F.at(c + s * (pw / 2 + .5), 13.8, 0), F.at(c, 17.55, 0); q = [e0, e0 + F.n * (D + .8), e1 + F.n * (D + .8), e1]; q = q if np.cross(q[1] - q[0], q[3] - q[0])[1] > 0 else q[::-1]; M.quad('slate', *q); M.bar(pale, F.at(c + s * (pw / 2 + .4), 13.85, D + .5), F.at(c, 17.5, D + .5), .55, .4)
            M.tube(pale, [F.at(c, 15.1, D + .15), F.at(c, 15.1, D + .5)], 1.0, 18); figure(M, F.at(c, 17.5, D), F.R, .8, pale); sign('THEATRE ROYAL', F.at(c, 12.80, D + .38), F.n, .56, 'gold'); [flood(F.at(u, .4, D + 1.6), tuple(U - F.n * .16), 7, 24) for u in us[::2]]; [lamp(F.at(u, 9, 2.4), '#ffd9a0', 4, 12, seen=200) for u in (us[1], us[4])]
            for u in us: solid.box('concrete', F.at(u, 1.5, D - .3), (1.4, 3, 1.4), F.R)
        else: row.classic(F, [(5.6, 'plain'), (4.6, 'plain'), (4.4, 'plain')], 3.6, uplit=False, plainwall=F.w < 3)
        F.rect(old, 0, -3, F.w, 0)
    hip(M, 'slate', r, g + T + .3, 4.2, .3); solid.wall('concrete', r, g - 3, g + T); M.save('theatre_royal')

def stadium(p, solid):
    """St James' Park: black, white and grey, with the high cantilevered roof over two sides."""
    M = Mesh(); O = Polygon(p.exterior); c = np.array([-1301., -661.]); g = float(np.median([H(float(x), float(z)) for x, z in O.exterior.coords])); e = np.array(O.minimum_rotated_rectangle.exterior.coords); ax = max(((e[i + 1] - e[i]) for i in range(4)), key=np.linalg.norm); ax = ax / np.linalg.norm(ax); ay = np.array([-ax[1], ax[0]])
    pit = lambda t, a=52.5 + 4, b=34 + 4: (lambda C, S: c + ax * a * np.sign(C) * abs(C) ** .35 + ay * b * np.sign(S) * abs(S) ** .35)(math.cos(t), math.sin(t)); N = 120; T = np.linspace(0, 2 * math.pi, N + 1)
    def outer(t): d = pit(t) - c; l = LineString([c, c + d / np.linalg.norm(d) * 260]).intersection(O.exterior); q = max(getattr(l, 'geoms', [l]), key=lambda q: q.distance(Point(c))); return np.array([q.x, q.y])
    def tall(t): d = unit(pit(t) - c); k = d @ unit(np.array([-.75, -.66])); return 23 + 25 / (1 + math.exp(-k * 9))
    Q = [(pit(t), outer(t), tall(t)) for t in T]; W = lambda q, y: V(q[0], g + y, q[1])
    for i in range(N):
        (a, A, h), (b, B, k) = Q[i], Q[i + 1]
        def f(m, q, up=True, **kw): n = np.cross(q[1] - q[0], q[3] - q[0]); M.quad(m, *(q if (n[1] > 0) == up else q[::-1]), **kw)
        def face(m, q, out, **kw): n = np.cross(q[1] - q[0], q[2] - q[0]); s_ = V(*[(A - c)[0], 0, (A - c)[1]]) @ n > 0; M.quad(m, *(q if s_ == out else [q[1], q[0], q[3], q[2]]), **kw)
        if O.exterior.distance(Point(A)) < 1:
            lo = min(H(*map(float, A)), H(*map(float, B))) - g - 1; w = math.dist(A, B)
            face('f_curtain', [W(A, lo), W(B, lo), W(B, k * .45), W(A, h * .45)], True, uv=[(0, 0), (max(1, round(w / 3)), 0), (max(1, round(w / 3)), 3), (0, 3)], col=(.4, w / max(1, round(w / 3)) / 10, h * .15 / 10, 1)); face('panel_silver', [W(A, h * .45), W(B, k * .45), W(B, k), W(A, h)], True)
            for z in (.45, .72, 1): M.bar('steel_white', W(A, h * z), W(B, k * z), .5)
            if i % 3 == 0: M.bar('steel_white', W(A, lo), W(A, h + 3), .7)
        mid = lambda x, X, s: x + (X - x) * s; f('panel_dark' if (i // 5) % 4 else 'panel_silver', [W(a, .8), W(b, .8), W(mid(b, B, .82), k * .72), W(mid(a, A, .82), h * .72)])     # seats
        inn, inm = mid(a, A, .12), mid(b, B, .12); f('panel_white', [W(inn, h + 2), W(inm, k + 2), W(B, k + .4), W(A, h + .4)]); f('zinc', [W(inn, h + 1.4), W(inm, k + 1.4), W(B, k), W(A, h)], False); face('steel_white', [W(inn, h + .8), W(inm, k + .8), W(inm, k + 2.4), W(inn, h + 2.4)], False)
        if i % 3 == 0:      # cantilever trusses standing on the roof
            up_ = 7 if h > 40 else 4.4; Z = [(W(mid(A, inn, s), h + .5 + 1.6 * s), W(mid(A, inn, s), h + .5 + up_ + (1.9 - up_) * s)) for s in np.linspace(0, 1, 8)]; [M.bar('steel_white', x[1], y[1], .42) for x, y in zip(Z, Z[1:])]; [M.bar('steel_white', x[0], x[1], .24) for x in Z]; [M.bar('steel_white', x[j_ % 2], y[1 - j_ % 2], .2) for j_, (x, y) in enumerate(zip(Z, Z[1:]))]; M.bar('steel_white', Z[0][1], W(A + (A - inn) / max(np.linalg.norm(A - inn), 1) * .6, 1), .3)
        if O.exterior.distance(Point(A)) < 1: w_ = math.dist(A, B); [M.box('black' if (i * 4 + j_) % 2 else 'white', W(mid(A, B, (j_ + .5) / 4), h * .45 + 1.4) + unit(V((A - c)[0], 0, (A - c)[1])) * .3, (w_ / 4, 2.6, .12), (lambda e_: [e_, U, np.cross(e_, U)])(unit(V(*[(B - A)[0], 0, (B - A)[1]])))) for j_ in range(4)]
        if i % 4 == 0: M.bar('steel_white', W(inn, h + 2.4), W(A, h + (5 if h > 40 else 2.4)), .5); M.bar('steel_white', W(A, h), W(A, h + (5 if h > 40 else 2.4)), .6)
        if i % 6 == 0: lamp(W(inn, h), '#f4f8ff', 5, 70, to=tuple(unit(V((c - inn)[0], -40, (c - inn)[1]))), angle=48, seen=500)
    P = [W(c + ax * x + ay * y, .25) for x, y in ((-58, -39), (58, -39), (58, 39), (-58, 39))]; M.quad('grass', *(P if np.cross(P[1] - P[0], P[3] - P[0])[1] > 0 else P[::-1])); r = ccw(O.simplify(1).exterior.coords); solid.wall('concrete', r, g - 8, g + 20); F = min((Face(M, x, y, g) for x, y in zip(r, r[1:] + r[:1]) if math.dist(x, y) > 40), key=lambda F: -F.n[2] - F.n[0] * .4); sign("ST JAMES' PARK", F.at(F.w / 2, 16, 1.2), F.n, 4.0, 'white', depth=.3); M.save('st_james_park', 200, False)

def lantern(M, o, R, w, h, m, spike):
    """Four flying ribs carrying a pinnacled lantern: St Nicholas's crown."""
    for i in (-1, 1):
        for j in (-1, 1):
            a = o + R[0] * i * w * .46 + R[2] * j * w * .46; M.box(m, a + U * 1.6, (1.5, 4, 1.5), R); M.tube(m, [a + U * 3.6, a + U * 9.5], [.8, .04], 8); t = np.linspace(0, 1, 8); P = [a + (o - a) * k * .82 + U * (1.5 + h * math.sin(k * math.pi / 2)) for k in t]; P = [p for p in P]; [M.bar(m, x, y, .75, 1.0) for x, y in zip(P, P[1:])]; [M.tube(m, [p, p + U * 1.8], [.22, .02], 6) for p in P[2:7:2]]
    y = h + 1.2; M.box(m, o + U * (y + .3), (3.4, .7, 3.4), R)
    for i in (-1, 1):
        for j in (-1, 1): a = o + R[0] * i * 1.3 + R[2] * j * 1.3 + U * (y + .6); M.box(m, a + U * 2.2, (.55, 4.4, .55), R); M.tube(m, [a + U * 4.4, a + U * 7], [.35, .02], 6)
    M.box(m, o + U * (y + 5.2), (3.2, .5, 3.2), R); M.tube(m, [o + U * (y + 5.4), o + U * (y + 5.4 + spike)], [1.15, .05], 8); M.cyl('gold', o + U * (y + 5.2 + spike), .06, 1.8, 5)

def gothic(M, p, wall, H_, others=None, rise=6., g=None):
    r = tidy(p, .8); lo, g0 = base(r); g = g or g0
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); n = max(1, round(F.w / 4.2)); F.rect(wall, 0, lo - g, F.w, 0)
        if F.w < 2.4: F.rect(wall, 0, 0, F.w, H_); continue
        F.rect(wall, 0, 0, F.w, H_); [lancet(F, (i + .5) * F.w / n, 2.0, min(2.5, F.w / n - 1.5), H_ - 4.2, 'sandstone_pale', 3 if F.w / n > 3.6 else 2) for i in range(n)]; F.box(wall, 0, 1.2, F.w, 1.5, 0, .22, skip=''); [F.box(wall, u, H_ + .9, u + .55, H_ + 1.5, -.4, .15, skip='') for u in np.arange(.3, F.w - .6, 1.1)]; F.box(wall, 0, H_ - .2, F.w, H_ + .9, -.4, .15, skip='')
        for i in range(n + 1): u = min(max(i * F.w / n, .4), F.w - .4); F.box(wall, u - .4, 0, u + .4, H_ - 1.5, 0, .9, skip=''); M.tube(wall, [F.at(u, H_ - 1.5, .5), F.at(u, H_ + 2.4, .2)], [.5, .03], 4)
    hip(M, 'slate', r, g + H_ + .1, rise, .1); return g, r

def cathedral(p, solid):
    M = Mesh(); m = old; g, r = gothic(M, p, m, 12.5); solid.wall('concrete', r, g - 4, g + 12); d = unit(np.array([-648, -48.]) - np.array([-576, -70.])); R = turn(math.atan2(d[1], d[0])); o = V(-644., g, -50.5); M.box(m, o + U * 15.5, (11, 33, 11), R); solid.box('concrete', o + U * 5, (11, 14, 11), R)
    for k in range(4):
        e = R[0] * math.cos(k * math.pi / 2) + R[2] * math.sin(k * math.pi / 2); X = [np.cross(U, e), U, e]; W_ = Face(M, tuple((o + e * 5.5 - X[0] * 5.5)[[0, 2]]), tuple((o + e * 5.5 + X[0] * 5.5)[[0, 2]]), g); W_ = W_ if W_.n @ e > 0 else Face(M, tuple(W_.b[[0, 2]]), tuple(W_.a[[0, 2]]), g); [lancet(W_, 5.5 + u, 22.6, 1.7, 7.0, 'sandstone_pale', 2, 'louvre') for u in (-1.75, 1.75)]; lancet(W_, 5.5, 8.5, 3.4, 9.2, 'sandstone_pale', 4); [W_.box(m, 0, y, 11, y + .35, 0, .25, skip='') for y in (7, 18.6, 21.6, 30.6)]; M.box(m, o + e * 5.3 + U * 32.6, (11.4, 1.6, .7), X); [M.box(m, o + e * 5.3 + X[0] * u + U * 33.8, (.9, 1.0, .7), X) for u in np.linspace(-4.6, 4.6, 6)]
        for u in (-5.3, 5.3): M.box(m, o + e * 5.6 + X[0] * u + U * 13, (1.3, 27, 1.3), X)
        flood(o + e * 13 + U * 2, tuple(unit(U - e * .28)), 16, 75, a=20)
    M.tube('white', [o + R[0] * 5.55 + U * 20.5, o + R[0] * 5.7 + U * 20.5], 1.5, 24); lantern(M, o + U * 32, R, 11, 11, m, 11.5); M.save('st_nicholas_cathedral')

def st_mary(p, solid):
    M = Mesh(); m = 'stone_brown'; g, r = gothic(M, p, m, 10.5, rise=8); solid.wall('concrete', r, g - 4, g + 11); o = V(-1157., g, 68.); R = turn(.38); M.box(m, o + U * 15, (7.4, 32, 7.4), R); solid.box('concrete', o + U * 5, (7.4, 14, 7.4), R)
    for k in range(4): e = R[0] * math.cos(k * math.pi / 2) + R[2] * math.sin(k * math.pi / 2); X = [np.cross(U, e), U, e]; [M.box('glass_dark', o + e * 3.72 + X[0] * u + U * 26, (1.0, 6, .1), X) for u in (-1.1, 1.1)]; flood(o + e * 9 + U * 2, tuple(unit(U - e * .16)), 14, 80, a=16)
    for i in (-1, 1):
        for j in (-1, 1): a = o + R[0] * i * 3.4 + R[2] * j * 3.4; M.box(m, a + U * 16, (1.4, 34, 1.4), R); M.tube(m, [a + U * 33, a + U * 39], [.8, .04], 8)
    M.tube(m, [o + U * 31, o + U * 66], [3.5, .06], 8); [M.tube(m, [o + U * y, o + U * (y + .4)], [3.5 * (66 - y) / 35 + .12] * 2, 8) for y in (38, 45, 52)]; M.cyl('gold', o + U * 66, .07, 2.6, 5); M.save('st_marys_cathedral')

def civic(p, solid):
    """Civic Centre, 1967: pale stone ranges round a garden, the round council chamber, and the copper-crowned tower."""
    M = Mesh(); r = tidy(p, 1.2); lo, g = base(r); w = 'sandstone_pale'
    for ring, out in ((r, True), (ccw(p.interiors[0].simplify(1.).coords)[::-1] if p.interiors else [], False)):
        for a, b in zip(ring, ring[1:] + ring[:1]):
            F = Face(M, a, b, g); n = max(1, round(F.w / 1.9)); F.rect(w, 0, lo - g, F.w, 0)
            if F.w > .5: M.quad('f_portland', F.at(0, 0), F.at(F.w, 0), F.at(F.w, 19), F.at(0, 19), [(0, 0), (n, 0), (n, 5), (0, 5)], (.2, F.w / n / 10, .38, 1)); F.box(w, 0, 18.7, F.w, 20, -.5, .5, skip=''); F.box('sandstone', 0, 3.75, F.w, 4.05, 0, .42, skip=''); [F.box('sandstone_pale', i * F.w / n - .11, 3.9, i * F.w / n + .11, 18.8, 0, .42) for i in range(n + 1)]; [F.box(w, i * F.w / n - .16, 0, i * F.w / n + .16, 3.8, 0, .36) for i in range(0, n + 1, 3)]
    M.flat('roofing', r, g + 19, True, [p.interiors[0].simplify(1.).coords] if p.interiors else ()); solid.wall('concrete', r, lo, g + 19)
    c = V(-660.5, g, -1061.); M.cyl(w, c, 11.8, 21, 40); [M.box('sandstone', c + V(math.cos(a) * 11.9, 11, math.sin(a) * 11.9), (.5, 20, .6), [V(-math.sin(a), 0, math.cos(a)), U, V(math.cos(a), 0, math.sin(a))]) for a in np.arange(36) * math.pi / 18]; M.cyl('verdigris', c + U * 21, 12.2, .9, 40); solid.cyl('concrete', c, 11.8, 12, 20)
    o = V(-632., g, -1083.); x, z = 21., 14.; ht = 46       # tower
    for F in [Face(M, a, b, g) for q in [ccw([(o[0] + i * x / 2, o[2] + j * z / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])] for a, b in zip(q, q[1:] + q[:1])]: n = round(F.w / 1.9); M.quad('f_portland', F.at(0, 0), F.at(F.w, 0), F.at(F.w, ht), F.at(0, ht), [(0, 0), (n, 0), (n, 13), (0, 13)], (.25, F.w / n / 10, ht / 130, 1)); F.box(w, 0, ht - .2, F.w, ht + 1.2, -.4, .5, skip=''); [F.box('sandstone_pale', i * F.w / n - .11, 0, i * F.w / n + .11, ht, 0, .40) for i in range(n + 1)]
    M.box('roofing', o + U * (ht + .1), (x, .3, z)); k = o + U * (ht + 1); M.box(w, k + U * 3, (9, 6, 9)); M.cyl('verdigris', k + U * 6, 4.6, .8, 12); [M.tube('verdigris', [k + V(math.cos(a) * 4.2, 6.6, math.sin(a) * 4.2), k + V(math.cos(a) * 4.9, 9, math.sin(a) * 4.9), k + V(math.cos(a) * 3.2, 12, math.sin(a) * 3.2), k + V(math.cos(a) * 1.2, 14.5, math.sin(a) * 1.2)], [.35, .5, .38, .2], 7) for a in np.arange(12) * math.pi / 6]; M.cyl('verdigris', k + U * 6.6, 2.2, 7.5, 12, .8); M.tube('verdigris', [k + U * 14, k + U * 21], [.9, .05], 8)
    # Sea-horses round the crown, the river god on the chamber wall, flagpoles, and the long pool.
    for a in np.arange(12) * math.pi / 6: d = V(math.cos(a), 0, math.sin(a)); b_ = k + d * 5.0 + U * 5.6; M.tube('verdigris', [b_ + d * (.1 + .9 * math.sin(t * 5)) + U * t * 3.0 for t in np.linspace(0, 1, 10)] + [b_ + d * .55 + U * 3.2, b_ + d * 1.15 + U * 2.8], [.08, .16, .26, .34, .36, .32, .27, .24, .24, .26, .24, .10], 8)
    a = math.atan2(1.0, -.35); d = V(math.cos(a), 0, math.sin(a)); X = [np.cross(U, d), U, d]; b_ = c + d * 12.7 + U * 8.5; T = lambda x, y, z: b_ + X[0] * x + U * y + d * z
    M.tube('bronze', [T(0, 0, .1), T(0, 1.0, .25), T(0, 1.9, .2), T(0, 2.3, .15)], [.36, .42, .52, .2], 12); M.tube('bronze', [T(0, 2.35, .3), T(0, 2.6, .35), T(0, 2.95, .3)], [.16, .25, .1], 12); M.tube('bronze', [T(-.45, 1.95, .2), T(-.95, 2.6, .5), T(-1.0, 3.5, .8)], [.17, .13, .09], 8); M.tube('bronze', [T(.45, 1.95, .2), T(.9, 1.3, .5), T(.6, .7, .9)], [.17, .13, .09], 8); [M.tube('bronze', [T(s * .22, .1, .1), T(s * .35, -.95, .55), T(s * .28, -2.0, .1)], [.24, .17, .09], 8) for s in (-1, 1)]; M.tube('bronze', [T(-1.0, 3.5, .8), T(-.9, 1.5, 1.1), T(-.7, -1.5, .7)], [.05, .10, .03], 6)
    [M.tube('steel_white', [p_ , p_ + U * 11], [.09, .04], 8) for p_ in [V(-676 - j * 5., H(-676. - j * 5, -1036.), -1036.) for j in range(5)]]
    [flood(k + V(math.cos(a) * 5.5, 5, math.sin(a) * 5.5), (0, 1, 0), 9, 26, '#9fffd8', 40, 900) for a in np.arange(4) * 1.57]; M.save('civic_centre')

def stephenson(solid):
    M = Mesh(); x, z = -817., -17.; o = V(x, H(x, z), z); R = turn(-.25); [M.box(old, o + U * (.1 + i * .3), (6.6 - i, .32, 6.6 - i), R) for i in range(3)]; M.box(st, o + U * 3, (3, 4.4, 3), R); M.box(pale, o + U * 5.4, (3.6, .4, 3.6), R); figure(M, o + U * 5.6, R, 1.6, 'verdigris'); [figure(M, o + U * .9 + (R[0] * a + R[2] * b) * 2.0, R, .75, 'verdigris') for a in (-1, 1) for b in (-1, 1)]; solid.box('concrete', o + U * 2, (5, 5, 5), R); M.save('stephenson_monument', None)

def build(B, solid):
    import centre_photos, corner
    theatre(B['fac22'], solid); stadium(B['a19fe'], solid); cathedral(B['79ff0'], solid); st_mary(B['8dc27'], solid); civic(B['372d1'], solid); stephenson(solid); centre_photos.build(B, solid); corner.build(B, solid)
