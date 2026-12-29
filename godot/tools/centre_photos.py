"""Central Station, the Monument and its square, and Haymarket: modelled by eye from photographs of the real places."""
import math, random, shapely
from kit import *; import row
from shapely.geometry import Point, LineString, Polygon, box
U = V(0, 1, 0); st = 'honey'; pale = 'honey_pale'; dark = 'stone_dark'; soot = 'stone_soot'
def flood(p, to=(0, 1, 0), e=8, r=40, c='#ffd592', a=34, seen=600): lamp(p, c, e, r, to=to, angle=a, seen=seen)
def turn(a): return [V(math.cos(a), 0, math.sin(a)), U, V(-math.sin(a), 0, math.cos(a))]
def up_quad(M, m, q, up=True, **k): n = np.cross(q[1] - q[0], q[3] - q[0]); M.quad(m, *(q if (n[1] > 0) == up else q[::-1]), **k)

def lathe(M, m, o, prof, k=24, R=None, sq=1., flute=0, depth=.05):
    """Turned shape. prof: (radius, height) pairs; sq squashes it front to back; flute cuts that many hollows."""
    n = k if not flute else flute * 6; R = R or [V(1, 0, 0), U, V(0, 0, 1)]; P, N, X = [], [], []
    for i, (r, y) in enumerate(prof):
        a_, b_ = prof[max(i - 1, 0)], prof[min(i + 1, len(prof) - 1)]; dr, dy = b_[0] - a_[0], b_[1] - a_[1]
        for j in range(n + 1):
            a = j / n * 2 * math.pi; w = abs(math.sin(a * flute / 2)) if flute else 1; q = r * (1 - depth * w) if flute else r; e = R[0] * math.cos(a) + R[2] * math.sin(a) * sq
            t = (R[2] * math.cos(a) - R[0] * math.sin(a)) * (math.cos(a * flute / 2) * (1 if math.sin(a * flute / 2) >= 0 else -1) * .75 if flute else 0); P.append(o + e * q + U * y); N.append(unit((e + t) * dy - U * dr)); X.append((j / n * 2 * math.pi * r, -y))
    I = []
    for i in range(len(prof) - 1):
        for j in range(n): a = i * (n + 1) + j; I += [a, a + n + 1, a + n + 2, a, a + n + 2, a + 1]
    q = [P[I[0]], P[I[1]], P[I[2]]]
    if np.cross(q[1] - q[0], q[2] - q[0]) @ N[I[0]] < 0: I = [v for t in range(0, len(I), 3) for v in (I[t], I[t + 2], I[t + 1])]
    M.tri_soup(m, P, N, X, I)

def statue(M, o, R, s, m):
    """A standing man in a long robe, one hand to his chest."""
    lathe(M, m, o, [(.44 * s, 0), (.42 * s, .25 * s), (.36 * s, .7 * s), (.30 * s, 1.05 * s), (.31 * s, 1.25 * s), (.36 * s, 1.45 * s), (.33 * s, 1.58 * s), (.12 * s, 1.66 * s), (.085 * s, 1.72 * s)], 18, R, .72, flute=0)
    lathe(M, m, o, [(.06 * s, 1.70 * s), (.115 * s, 1.78 * s), (.13 * s, 1.88 * s), (.115 * s, 1.98 * s), (.05 * s, 2.05 * s), (.004, 2.06 * s)], 14, R, 1.12)
    for k in (-1, 1): sh = o + R[0] * .31 * k * s + U * 1.5 * s; el = o + R[0] * .40 * k * s + U * 1.16 * s + R[2] * .05 * s; M.tube(m, [sh, el, o + R[0] * (.10 if k > 0 else -.34) * s + U * (1.3 if k > 0 else .86) * s + R[2] * .30 * s], [.10 * s, .085 * s, .06 * s], 10)
    for k in range(7): a = -1.1 + k * .36; e = R[0] * math.sin(a) + R[2] * math.cos(a) * .72; M.tube(m, [o + e * .40 * s, o + e * .34 * s + U * .8 * s, o + e * .33 * s + U * 1.3 * s], [.05 * s, .035 * s, .02 * s], 6)

def dial(F, u, v, r, d=.1, ring='gloss_black', face='white'):
    M = F.M; M.tube(ring, [F.at(u, v, d), F.at(u, v, d + .12)], r, 32); M.tube(face, [F.at(u, v, d + .1), F.at(u, v, d + .14)], r * .9, 32); q = lambda a, k: F.at(u + math.sin(a) * r * k, v + math.cos(a) * r * k, d + .16)
    for i in range(12): a = i * math.pi / 6; M.bar(ring, q(a, .66), q(a, .84), r * .07, .02, up=F.n)
    M.bar(ring, q(-1.05, -.1), q(-1.05, .5), r * .08, .03, up=F.n); M.bar(ring, q(1.05, -.12), q(1.05, .74), r * .055, .03, up=F.n)

# ---------------------------------------------------------------- Central Station
def arcade(F, n, aw, crown, glass=True, open_=(), T=11.4, face=True, solid=None, deep=1.4):
    """A run of great round arches between paired pilasters, with a full cornice and tall parapet above."""
    M, W = F.M, F.w; b = W / n
    for i in range(n):
        c = (i + .5) * b; a, z = c - aw / 2, c + aw / 2; sp = crown - aw / 2; F.rect(st, i * b, 0, a, T); F.rect(st, z, 0, (i + 1) * b, T); F.rect(st, a, crown, z, T); arch_fill(F, st, a, z, 0, crown, 0, deep, k=28)
        if glass and i not in open_:
            for x0, x1 in ((a, a + aw * .3), (a + aw * .3, z - aw * .3), (z - aw * .3, z)): F.window(x0, 0, x1, sp, -deep + .15, 'gloss_black', 1, glass='glass_shop', splits=[.36, .72], edge=.07)
            P = [(c - aw / 2 * math.cos(q), sp + aw / 2 * math.sin(q)) for q in np.linspace(0, math.pi, 21)]; M.tri_soup('glass_shop', [F.at(c, sp, -deep + .1)] + [F.at(*p, -deep + .1) for p in P], [F.n] * 22, [(0, 0)] + [((p[0] - c), p[1] - sp) for p in P], sum([[0, k + 2, k + 1] for k in range(20)], []), (.4, aw / 10, .4, 1)); [M.bar('gloss_black', F.at(c, sp, -deep + .16), F.at(c - aw / 2 * math.cos(q), sp + aw / 2 * math.sin(q), -deep + .16), .08) for q in (math.pi * .25, math.pi * .5, math.pi * .75)]
        for rr, w_, pr in ((aw / 2 + .22, .44, .16), (aw / 2 + .62, .22, .30)):       # mouldings round the arch
            P = [(c - rr * math.cos(q), sp + rr * math.sin(q)) for q in np.linspace(0, math.pi, 25)]; [M.bar(pale, F.at(*p, pr / 2), F.at(*q, pr / 2), pr, w_, up=F.n) if 0 else M.bar(pale, F.at(*p, pr / 2), F.at(*q, pr / 2), w_, pr, up=F.n) for p, q in zip(P, P[1:])]
        F.box(pale, c - .42, crown - .15, c + .42, crown + .95, 0, .5, skip=''); [F.box(pale, x - .55, sp - .45, x + .55, sp, 0, .22, skip='') for x in (a - .45, z + .45)]
        if solid is not None and i not in open_ and glass: solid.box('concrete', F.at(c, 4, -.8), (aw + .4, 10, .8), F.R)
    if not face: return
    for i in range(n + 1):
        u = i * b; half = b / 2 - aw / 2 - .75; cs = [x for x in (u - half * .52, u + half * .52) if .3 < x < W - .3] if 0 < i < n else [.62, .62 + max(1.25, half * .8)] if i == 0 else [W - .62, W - .62 - max(1.25, half * .8)]
        F.box(st, max(0, min(cs) - .75), 0, min(W, max(cs) + .75), 1.5, 0, .62, skip='')
        for x in cs: F.box(pale, x - .5, 1.5, x + .5, 1.85, 0, .52, skip=''); F.box(st, x - .42, 1.85, x + .42, T - .75, 0, .38, skip=''); F.box(pale, x - .5, T - .75, x + .5, T - .4, 0, .5, skip=''); F.box(pale, x - .56, T - .4, x + .56, T, 0, .58, skip='')
        if solid is not None and 0 < i < n: solid.box('concrete', F.at(u, 4, -.4), (b - aw, 10, 1.6), F.R)
    F.box(pale, -.5, T, W + .5, T + .55, -1, .55, skip=''); F.box(st, -.42, T + .55, W + .42, T + 1.35, -1, .42, skip=''); F.box(pale, -.7, T + 1.35, W + .7, T + 1.6, -1, .75, skip='')
    for i in range(int(W / .8) + 1): F.box(pale, i * .8 - .18, T + 1.6, i * .8 + .18, T + 1.86, 0, 1.0, skip='')
    F.box(pale, -1.2, T + 1.86, W + 1.2, T + 2.25, -1, 1.25, skip=''); F.box(st, -.15, T + 2.25, W + .15, T + 4.7, -1, .15, skip=''); F.box(pale, -.35, T + 4.7, W + .35, T + 5.1, -1.2, .4, skip=''); F.box(pale, -.25, T + 2.25, W + .25, T + 2.7, -1, .28, skip='')
    for i in range(n): F.box(pale, i * b + 1.0, T + 3.0, (i + 1) * b - 1.0, T + 3.1, 0, .22); F.box(pale, i * b + 1.0, T + 4.35, (i + 1) * b - 1.0, T + 4.45, 0, .22)

def clock_stone(F, u, v):
    """The white-framed clocks standing on the parapet."""
    F.box('sandstone_pale', u - 1.75, v - .2, u + 1.75, v + 3.3, -.9, .42, skip=''); F.box('sandstone_pale', u - 1.95, v + 3.3, u + 1.95, v + 3.65, -1, .62, skip=''); F.box('sandstone_pale', u - 1.95, v - .45, u + 1.95, v - .15, -.9, .6, skip=''); dial(F, u, v + 1.55, 1.3, .42); lamp(F.at(u, v + 1.5, 2.4), '#fff4e0', 1.6, 5, to=tuple(-F.n), angle=50, seen=500)

def station(front, shed, solid):
    global st, pale; st, pale = 'stone_brown', 'stone_brown_pale'
    M = Mesh(); G = Mesh(); a, b = V(-1042, 0, 65), V(-981, 0, 46); g = 36.15; F = Face(M, (a[0], a[2]), (b[0], b[2]), g); F = F if F.n[2] < 0 else Face(M, (b[0], b[2]), (a[0], a[2]), g); W = F.w; dp = 18.; T = 11.4
    arcade(F, 7, 6.2, 10.3, solid=solid); clock_stone(F, W / 2, T + 2.5); solid.box('concrete', F.at(W / 2, 14, -.6), (W, 8, 1.2), F.R)
    L = Face(M, tuple(F.at(0, 0, -dp)[[0, 2]]), tuple(F.at(0, 0)[[0, 2]]), g); R_ = Face(M, tuple(F.at(W, 0)[[0, 2]]), tuple(F.at(W, 0, -dp)[[0, 2]]), g)
    for E in (L, R_): arcade(E, 1, 8.6, 10.6, open_=(0,)); clock_stone(E, E.w / 2, T + 2.5); [solid.box('concrete', E.at(u, 5, -.6), (4.6, 12, 1.4), E.R) for u in (2.3, E.w - 2.3)]
    I = Face(M, tuple(F.at(W, 0, -dp)[[0, 2]]), tuple(F.at(0, 0, -dp)[[0, 2]]), g); arcade(I, 7, 6.2, 9.4, glass=False, face=False, deep=1.); J = Face(M, tuple(F.at(0, 0, -dp + 1.)[[0, 2]]), tuple(F.at(W, 0, -dp + 1.)[[0, 2]]), g); arcade(J, 7, 6.2, 9.4, glass=False, face=False, deep=.02)
    for i in range(8): solid.box('concrete', I.at(min(max(i * W / 7, .8), W - .8), 4, -.5), (2.9, 10, 1.2), I.R)
    q = [F.at(0, T + 2.3, 0), F.at(W, T + 2.3, 0), F.at(W, T + 2.3, -dp), F.at(0, T + 2.3, -dp)]; M.quad('roofing', *q); M.quad('render_cream', *[p - U * 1.2 for p in q[::-1]])
    F.box('glass_office', 9, T + 2.3, W - 9, T + 5.6, -12.5, -6.5, (.4, .3, .33, 1), ''); F.box('zinc', 8.4, T + 5.6, W - 8.4, T + 5.9, -13, -6, skip=''); [F.box(st, u - 1, T + 2.3, u + 1, T + 8, -15.5, -14.2, skip='') for u in (6, W / 2, W - 6)]
    for i in range(7):
        u = (i + .5) * W / 7; lamp(F.at(u, 8.6, -5), '#ffe3b4', 5, 17, 'omni', seen=330); [flood(F.at(i * W / 7 + k, .5, 1.5), tuple(U - F.n * .13), 9, 22, '#ffb45c', 26) for k in (.6,)]; M.tube('gloss_black', [F.at(u, 11.6, -9), F.at(u, 9, -9)], .03, 5); lathe(M, 'lamp', F.at(u, 8.3, -9), [(.05, .75), (.3, .6), (.42, .2), (.38, 0), (.02, -.08)], 14)
    [flood(E.at(u, .5, 1.5), tuple(U - E.n * .13), 9, 22, '#ffb45c', 26) for E in (L, R_) for u in (1.5, E.w - 1.5)]
    # Lower wings: half-moon windows over tall square-headed ones.
    for p0, p1 in (((-1096., 105.), (-1042., 85.)), ((-975., 62.), (-920., 44.))):
        E = Face(M, p0, p1, float(np.mean([H(*p0), H(*p1)])) + .12); E = E if E.n[2] < 0 else Face(M, p1, p0, E.a[1]); n = round(E.w / 5.6); w = E.w / n; E.rect(st, 0, -2, E.w, 0); hh = 9.6
        for i in range(n):
            c = (i + .5) * w; x0, x1 = i * w, (i + 1) * w; E.holes(st, [(c - .95, 1.1, c + .95, 4.3)], x0, 0, x1, 5.2, .35); E.window(c - .95, 1.1, c + .95, 4.3, -.35, 'alu_white', 2, glass='glass', splits=[.5]); r = 1.75; y = 5.9; E.rect(st, x0, 5.2, x1, y); E.rect(st, x0, y, c - r, y + r); E.rect(st, c + r, y, x1, y + r); E.rect(st, x0, y + r, x1, hh); arch_fill(E, st, c - r, c + r, y, y + r, 0, .35, k=16)
            P = [(c - r * math.cos(q), y + r * math.sin(q)) for q in np.linspace(0, math.pi, 13)]; M.tri_soup('glass', [E.at(c, y, -.3)] + [E.at(*p, -.3) for p in P], [E.n] * 14, [(0, 0)] + [(p[0] - c, p[1] - y) for p in P], sum([[0, k + 2, k + 1] for k in range(12)], []), (.2, .3, .2, 1)); [M.bar('alu_white', E.at(c, y, -.26), E.at(c - r * math.cos(q), y + r * math.sin(q), -.26), .07) for q in (math.pi / 3, math.pi * 2 / 3)]
            P = [(c - (r + .2) * math.cos(q), y + (r + .2) * math.sin(q)) for q in np.linspace(0, math.pi, 15)]; [M.bar(pale, E.at(*p, .07), E.at(*q, .07), .36, .14, up=E.n) for p, q in zip(P, P[1:])]; E.box(pale, c - 1.3, 4.35, c + 1.3, 4.75, 0, .3, skip=''); E.box(pale, c - 1.2, .85, c + 1.2, 1.1, 0, .22, skip='')
            if i % 2 == 0: k = E.at(x0 + .1, 4.6, .7); M.bar('gloss_black', E.at(x0 + .1, 5, 0), k + U * .4, .06); lathe(M, 'lamp', k, [(.08, .35), (.2, .3), (.14, 0), (.02, -.02)], 8); lamp(k, '#fff0d8', 2.5, 9, seen=200)
        import corner; [corner.crest(E, i * w, 7.0, .72) if i % 3 == 2 else (M.tube(pale, [E.at(i * w, 7.0, 0), E.at(i * w, 7.0, .16)], [.62, .5], 18), M.tube(st, [E.at(i * w, 7.0, .1), E.at(i * w, 7.0, .18)], .34, 14)) for i in range(1, n)]; [(E.box(st, u - .9, hh + 1.6, u + .9, hh + 3.3, -5.4, -4.4, skip=''), E.box(pale, u - 1.0, hh + 3.3, u + 1.0, hh + 3.5, -5.5, -4.3, skip=''), [M.cyl('sandstone_red', E.at(u + k, hh + 3.5, -4.9), .16, .6, 8) for k in (-.5, 0, .5)]) for u in np.arange(6, E.w - 4, 11.)]
        E.box(pale, 0, 5.2, E.w, 5.45, 0, .16); E.box(pale, 0, hh - .5, E.w, hh, 0, .3, skip=''); E.box(pale, 0, hh, E.w, hh + .4, -.6, .7, skip=''); E.box(st, 0, hh + .4, E.w, hh + 1.6, -.6, .05, skip=''); E.box(pale, 0, hh + 1.6, E.w, hh + 1.85, -.7, .2, skip=''); E.box(st, 0, 0, E.w, .8, 0, .15)
        solid.box('concrete', E.at(E.w / 2, 4, -6), (E.w, 12, 12), E.R); q = [E.at(0, hh + .5, 0), E.at(E.w, hh + .5, 0), E.at(E.w, hh + .5, -14), E.at(0, hh + .5, -14)]; M.quad('slate', *q); q = [E.at(E.w, 0, -13), E.at(0, 0, -13), E.at(0, hh, -13), E.at(E.w, hh, -13)]; k = round(E.w / 5); M.quad(st, *q); q = [p + E.n * -.05 for p in q]; q[2], q[3] = q[1] + U * 4.6, q[0] + U * 4.6; concourse_wall(M, Face(M, tuple(E.at(E.w, 0, -13.05)[[0, 2]]), tuple(E.at(0, 0, -13.05)[[0, 2]]), 0.), E.a[1])
        for u in (0, E.w): q = [E.at(u, 0, 0), E.at(u, 0, -14), E.at(u, hh, -14), E.at(u, hh, 0)]; M.quad(st, *q); M.quad(st, *q[::-1])
    strip = lambda p0, p1, d0, d1: (lambda n: Polygon([(p0[0] + n[0] * d0, p0[1] + n[1] * d0), (p1[0] + n[0] * d0, p1[1] + n[1] * d0), (p1[0] + n[0] * d1, p1[1] + n[1] * d1), (p0[0] + n[0] * d1, p0[1] + n[1] * d1)]))(np.array([p0[1] - p1[1], p1[0] - p0[0]]) / math.dist(p0, p1))
    cut = shed.difference(unary_union([strip((-1099, 106.2), (-1041.5, 84.8), -6, 13.4), strip((-975.5, 62.2), (-917, 43), -6, 13.4), Polygon([tuple(F.at(u, 0, d)[[0, 2]]) for u, d in ((-1, 3), (W + 1, 3), (W + 1, -dp), (-1, -dp))])])); cut = max(polys(cut), key=lambda q: q.area)
    train_shed(M, G, F, W, dp, cut, solid, g); st, pale = 'honey', 'honey_pale'
    M.save('central_station'); G.save('ground_station', 60, False)

def concourse_wall(M, I, gy):
    """Inside wall of the station: shop units under round-headed windows, between flat pilasters."""
    n = max(1, round(I.w / 6.2)); b_ = I.w / n; I.box(st, 0, gy, I.w, gy + .5, 0, .12); I.box(pale, 0, gy + 4.55, I.w, gy + 4.85, 0, .22, skip=''); I.box(pale, 0, gy + 7.2, I.w, gy + 7.55, 0, .3, skip='')
    for i in range(n):
        u0 = i * b_; c_ = u0 + b_ / 2; k_ = (i * 53 + int(I.w * 7)) % 200 / 255; h_ = min(b_ / 2 - .8, 1.7); I.box(pale, u0 - .3, gy, u0 + .3, gy + 7.2, 0, .18)
        M.quad('f_shop_dark' if i % 3 else 'f_shop_pale', I.at(u0 + .45, gy + .02, .10), I.at(u0 + b_ - .45, gy + .02, .10), I.at(u0 + b_ - .45, gy + 4.5, .10), I.at(u0 + .45, gy + 4.5, .10), [(0, 0), (1, 0), (1, 1), (0, 1)], (k_, (b_ - .9) / 10, .448, 1))
        P_ = [I.at(c_ - h_ * math.cos(q), gy + 5.15 + h_ * math.sin(q), .05) for q in np.linspace(0, math.pi, 17)]; M.tri_soup('glass_dark', [I.at(c_, gy + 5.15, .05)] + P_, [I.n] * 18, [(0, 0)] * 18, sum([[0, j + 2, j + 1] for j in range(16)], []), (.4, .3, .3, 1)); [M.bar(pale, x_, y_, .22, .12, up=I.n) for x_, y_ in zip(P_, P_[1:])]; [M.bar('steel_white', I.at(c_, gy + 5.15, .09), I.at(c_ - h_ * math.cos(q), gy + 5.15 + h_ * math.sin(q), .09), .06) for q in (math.pi / 3, math.pi / 2, 2 * math.pi / 3)]

def train_shed(M, G, F, W, dp, shed, solid, gy):
    """The curved train shed: boarded barrel roofs on dark iron ribs, a glazed strip along each crown, grey columns, trains in the platforms."""
    C = np.array([-985., 430.]); rs = [278, 303, 328, 353]; A = np.radians(np.linspace(-108, -74, 27)); N = 16; at = lambda a, r, y=0.: V(C[0] + r * math.cos(a), gy + y, C[1] + r * math.sin(a))
    def ring(r0, r1, a0=A[0], a1=A[-1], n=40): t = np.linspace(a0, a1, n); return Polygon([tuple(at(x, r1)[[0, 2]]) for x in t] + [tuple(at(x, r0)[[0, 2]]) for x in t[::-1]])
    hall = Polygon([tuple(F.at(u, 0, d)[[0, 2]]) for u, d in ((0, .0), (W, .0), (W, -dp - 9), (0, -dp - 9))]); gap = [hall]
    wings = [Polygon([tuple(q) for q in w]) for w in ()]; whole = shed.union(ring(278, 353)).buffer(.1); tracks = unary_union([ring(316, 322.4), ring(293, 305.6), ring(279, 285)]); floor = unary_union([hall, whole.intersection(ring(279, 372))]).difference(tracks).buffer(0)
    for p in polys(floor):
        if p.area > 5: G.flat('terrazzo', p.exterior.coords, gy + .03, True, [r.coords for r in p.interiors])
    for p in polys(tracks): G.flat('ground', p.exterior.coords, gy - 1.05)
    for r0, sg in ((316, 1), (322.4, -1), (293, 1), (305.6, -1), (279, 1), (285, -1)):       # platform edges
        for a0, a1 in zip(A, A[1:]): q = [at(a0, r0, -1.05), at(a1, r0, -1.05), at(a1, r0, .03), at(a0, r0, .03)]; M.quad('concrete', *q); M.quad('concrete', *q[::-1]); e = r0 - sg * .5; up_quad(M, 'line_yellow', [at(a0, e - .08, .05), at(a1, e - .08, .05), at(a1, e + .08, .05), at(a0, e + .08, .05)]); up_quad(M, 'paving_grey', [at(a0, r0 - sg * .02, .045), at(a1, r0 - sg * .02, .045), at(a1, r0 - sg * .4, .045), at(a0, r0 - sg * .4, .045)])
    for r0 in (319.2, 302.6, 296., 282.):
        for a0, a1 in zip(A, A[1:]): [M.bar('steel', at(a0, r0 + o, -.95), at(a1, r0 + o, -.95), .09, .14) for o in (-.75, .75)]
    # Outer walls, inside and out, leaving the way in from the portico.
    r = tidy(shed, 1.5); way = hall.buffer(1.5)
    for x, y in zip(r, r[1:] + r[:1]):
        E = Face(M, x, y, 0.); lo = min(H(*map(float, x)), H(*map(float, y))) - 1; m = Point((x[0] + y[0]) / 2, (x[1] + y[1]) / 2)
        if way.contains(m): continue
        E.rect(st, 0, lo, E.w, gy + 9.2); I = Face(M, y, x, 0.); I.rect(st, 0, gy, I.w, gy + 7.7); solid.quad('concrete', E.at(0, lo), E.at(E.w, lo), E.at(E.w, gy + 9), E.at(0, gy + 9))
        if I.w > 5: concourse_wall(M, I, gy)
        if I.w > 5:
            n = max(1, round(E.w / 5)); [E.box(pale, u - .35, lo, u + .35, gy + 7.4, 0, .16) for u in np.linspace(.35, E.w - .35, n + 1)]; E.box(pale, 0, gy + 4.4, E.w, gy + 4.7, 0, .14)
        if E.w > 5 and E.n[2] > .2: E.box(pale, 0, gy + 7.4, E.w, gy + 8., 0, .4)
    rise = 8.6; sp = 7.7; pt = lambda a, r0, r1, k, d=0.: at(a, r0 + (r1 - r0) * k / N, sp - d + rise * math.sin(math.pi * k / N) ** .72)
    inside = shed.union(hall).buffer(.8); shapely.prepare(inside); ok = lambda p: inside.contains(Point(p[0], p[2]))
    for s, (r0, r1) in enumerate(zip(rs, rs[1:])):
        for i in range(len(A) - 1):
            for k in range(N):
                if s == 2 and not ok(at((A[i] + A[i + 1]) / 2, r0 + 25 * (k + .5) / N)): continue
                sky = 6 <= k <= 9; q = [pt(A[i], r0, r1, k), pt(A[i + 1], r0, r1, k), pt(A[i + 1], r0, r1, k + 1), pt(A[i], r0, r1, k + 1)]; u = [(0, 0), (6, 0), (6, 1.6), (0, 1.6)]
                up_quad(M, 'glass_roof' if sky else 'zinc', q); up_quad(M, 'glass_roof' if sky else 'boards_cream', [p - U * .12 for p in q], False)
                if sky: [M.bar('steel_white', q[0] + (q[1] - q[0]) * t - U * .1, q[3] + (q[2] - q[3]) * t - U * .1, .06, .12) for t in (.2, .4, .6, .8)]
                elif k in (5, 10): M.bar('steel_white', q[0 if k == 10 else 3] - U * .1, q[1 if k == 10 else 2] - U * .1, .2, .25)
        for i, a in enumerate(A):
            for k in [k for k in range(N) if s < 2 or ok(at(a, r0 + 25 * (k + 1) / N))]: M.bar('iron_navy', pt(a, r0, r1, k, .30), pt(a, r0, r1, k + 1, .30), .16, .42)
            if s == 2 and not ok(at(a, r1 - .5)): continue
            M.bar('iron_navy', at(a, r0 + .5, sp + 3.2), at(a, r1 - .5, sp + 3.2), .05); m = pt(a, r0, r1, 8, .5); M.bar('iron_navy', m, at(a, (r0 + r1) / 2, sp + 3.2), .05)
            if i % 2: [lathe(M, 'lamp', at(a, r0 + 25 * t, sp + 1.4), [(.03, .9), (.05, .6), (.34, .35), (.42, .05), (.36, 0), (.01, -.05)], 12) for t in (.25, .75)]; [M.bar('iron_navy', at(a, r0 + 25 * t, sp + 2.2), at(a, r0 + 25 * t, sp + 5.4), .035) for t in (.25, .75)]; lamp(at(a, (r0 + r1) / 2, sp + 1.4), '#fff1dc', 5, 24, 'omni', seen=260) if i % 4 == 1 else None
        for a_ in (A[0], A[-1]):
            for k in range(N):
                u, v = pt(a_, r0, r1, k), pt(a_, r0, r1, k + 1)
                if u[1] + v[1] > 2 * (gy + sp) + .1: q = [V(u[0], gy + sp, u[2]), V(v[0], gy + sp, v[2]), v, u]; [M.quad('glass_office', *z, col=(.3, .2, .5, 1)) for z in (q, q[::-1])]; M.bar('steel_white', V(u[0], gy + sp, u[2]), u, .1)
    for r0 in rs:                 # columns and the panelled girders they carry
        for i, (a0, a1) in enumerate(zip(A, A[1:])):
            p, q = at(a0, r0), at(a1, r0); 
            if r0 == 353 and not (ok(p) and ok(q)): continue
            if r0 < 353 or not way.buffer(4).contains(Point(p[0], p[2])): M.bar('panel_grey', p + U * (sp - .75), q + U * (sp - .75), .3, 1.3); [M.bar('panel_white', p + (q - p) * t + U * (sp - .75) + unit(np.cross(U, q - p)) * sg * .17, p + (q - p) * (t + .24) + U * (sp - .75) + unit(np.cross(U, q - p)) * sg * .17, .05, .8) for t in (.05, .38, .71) for sg in (-1, 1)]
            if i % 2 == 0 and r0 in rs[1:3]:
                lathe(M, 'panel_grey', p, [(.42, 0), (.42, .5), (.3, .62), (.24, .8), (.2, 4.7), (.24, 4.8), (.4, 5.1), (.42, 5.3), (.3, 5.35)], 16); solid.cyl('concrete', p, .4, 5, 8); d = unit(q - p)
                for sg in (-1, 1): z = [p + d * sg * (.2 + 2.6 * t) + U * (5.1 + 1.3 * t ** .5) for t in np.linspace(0, 1, 6)]; [M.bar('bridge_red' if k % 5 == 0 else 'iron_navy', x, y, .12, .2) for k, (x, y) in enumerate(zip(z, z[1:]))]
    lid = unary_union([shed.buffer(.3), Polygon([tuple(F.at(u, 0, d)[[0, 2]]) for u, d in ((0, -dp + .5), (W, -dp + .5), (W, -dp - 12), (0, -dp - 12))])]).difference(ring(270, 353.2)).difference(Polygon([tuple(F.at(u, 0, d)[[0, 2]]) for u, d in ((-1, 2), (W + 1, 2), (W + 1, -dp + .4), (-1, -dp + .4))]))       # flat ceiling between the front building and the first arched roof
    for p in polys(lid):
        if p.area > 8 and p.bounds[3] < 170: M.flat('boards_cream', p.exterior.coords, gy + 9.2, False); M.flat('roofing', p.exterior.coords, gy + 9.6)
    for a0, a1 in [z for z in zip(A, A[1:]) if ok(at(z[0], 353)) and ok(at(z[1], 353))]: q = [at(a0, 353, sp - .2), at(a1, 353, sp - .2), at(a1, 353, 9.7), at(a0, 353, 9.7)]; M.quad('panel_white', *q); M.quad('panel_white', *q[::-1])
    # Ticket gates between the concourse and the platforms.
    for i, (a0, a1) in enumerate(zip(np.linspace(A[3], A[-3], 44), np.linspace(A[3], A[-3], 44)[1:])): p, q = at(a0, 331), at(a1, 331); M.bar('steel', p + U * .55, p + (q - p) * .3 + U * .55, .3, 1.05) if i % 2 else M.bar('clear', p + U * .7, q + U * .7, .04, 1.1); solid.quad('concrete', p, q, q + U * 1.6, p + U * 1.6); solid.quad('concrete', q, p, p + U * 1.6, q + U * 1.6)
    a = math.radians(-92.2); d = unit(at(a, 340) - at(a, 341)); t = np.cross(U, d); c = at(a, 341, 8.3)       # the great hanging clock
    for sg in (-1, 1): E = Face(M, tuple((c + d * sg * .3 - t * sg * 1.6)[[0, 2]]), tuple((c + d * sg * .3 + t * sg * 1.6)[[0, 2]]), c[1]); E = E if E.n @ d * sg > 0 else Face(M, tuple(E.b[[0, 2]]), tuple(E.a[[0, 2]]), c[1]); dial(E, E.w / 2, 0, 1.25, 0)
    M.tube('gloss_black', [c - d * .32, c + d * .32], 1.27, 32); [M.bar('gloss_black', c + U * 1.2 + t * k * .3, c + U * 6.4 + t * k * 1.6, .05) for k in (-1, 1)]
    a = math.radians(-84); P = [at(a, r, 5.4) for r in np.arange(287, 335, 1.2)]; side = unit(np.cross(U, P[1] - P[0]))       # lattice footbridge
    M.bar('steel_white', P[0], P[-1], 2.8, .18)
    end = P[-1]; ramp = [end + side * 1.4 * 0 - side * k * 1.2 - U * (5.3 * k / 13) for k in range(14)]
    for L_, w in ((P, side), (ramp, unit(P[1] - P[0]))):
        for o in (-1.4, 1.4):
            for x, y in zip(L_, L_[1:]): x, y = x + w * o, y + w * o; M.bar('steel_white', x + U * 1.2, y + U * 1.2, .12); M.bar('steel_white', x, y, .12, .25); M.bar('steel_white', x + U * .1, y + U * 1.1, .06); M.bar('steel_white', x + U * 1.1, y + U * .1, .06)
    for x, y in zip(ramp, ramp[1:]): M.bar('steel_white', x, y, 2.8, .12, up=U)
    solid.box('concrete', ramp[8] + U * -.5, (3.2, 4, 3.2)); [M.cyl('panel_grey', at(a, r) + side * o, .16, 5.3, 10) for r in (289, 309, 327) for o in (-1.2, 1.2)]
    for r0, a0, n, m1, m2 in ((319.2, -106, 6, 'panel_white', 'bridge_red'), (302.6, -98, 6, 'panel_dark', 'paint_teal'), (296., -106, 3, 'panel_silver', 'paint_blue'), (282., -100, 5, 'panel_white', 'bridge_red')):
        for k in range(n):
            w = 20.4 / r0; x, y = at(math.radians(a0) + k * w * 1.0, r0), at(math.radians(a0) + (k + .97) * w, r0); c = (x + y) / 2; d = unit(y - x); R = [np.cross(U, d), U, d]; L = np.linalg.norm(y - x); M.box(m1, c + U * 1.15, (2.7, 2.5, L), R); M.box('glass_dark', c + U * 1.75, (2.74, .85, L - 1.6), R, (.3, .2, .1, 1)); M.box(m2, c + U * .55, (2.75, .5, L), R); M.box('alu_dark', c - U * .4, (2.4, .7, L - 1), R); M.tube('zinc', [x + U * 2.35, y + U * 2.35], 1.25, 14); [M.box(m2, c + d * o + U * 1.1, (2.77, 2.1, 1.1), R) for o in (-L * .3, L * .3)]
            if k in (0, n - 1): e, s_ = (x, -1) if k == 0 else (y, 1); [M.box(m2 if j < 2 else m1, e + d * s_ * (.5 + j * .8) + U * (1.0 - j * .16), (2.6 - j * .3, 2.6 - j * .55, .9), R) for j in range(3)]; M.box('glass_dark', e + d * s_ * 1.05 + U * 1.9, (2.0, .7, .4), R)
    for a0, r0, w in ((-96, 344, 6), (-97.5, 335, 4), (-88, 337, 5), (-80.5, 344, 6)):        # kiosks
        a = math.radians(a0); d = unit(at(a, 1) - at(a, 0)); R = [np.cross(U, d), U, d]; c = at(a, r0); M.box('panel_dark', c + U * 1.4, (w, 2.8, 2.6), R); M.box('timber', c + U * .55, (w + .1, 1.0, 2.7), R); M.box('sign_warm', c + U * 2.5, (w * .8, .35, 2.7), R); solid.box('concrete', c + U * 1.4, (w, 2.8, 2.6), R)
    for a0 in (-96, -90.5): a = math.radians(a0); d = unit(at(a, 1) - at(a, 0)); R = [np.cross(U, d), U, d]; c = at(a, 333, 4.6); M.box('gloss_black', c, (5.4, 1.7, .25), R); [M.box('sign_warm', c + U * (.55 - j * .27) + R[0] * (k * 1.7) + d * .14, (1.2 - (j * 7 + k) % 3 * .2, .09, .02), R) for j in range(5) for k in (-1, 0, 1)]; [M.bar('iron_navy', c + R[0] * k + U * .8, c + R[0] * k + U * 6.5, .06) for k in (-2, 2)]

# ---------------------------------------------------------------- Monument
def monument(solid):
    M = Mesh(); x, z = -741., -478.; g = H(x, z) + .1; o = V(x, g, z); R = turn(-.33); m = dark
    M.box('sandstone', o + U * .02, (13.6, .36, 13.6), R); M.box('sandstone_pale', o + U * .02, (14.4, .3, 14.4), R); solid.box('concrete', o, (13.6, .36, 13.6), R); solid.box('concrete', o + U * 4, (6.6, 9, 6.6), R)
    M.box(m, o + U * 1.0, (6.9, 1.7, 6.9), R); y = 1.85
    for w, h in ((6.5, .25), (6.15, .3), (5.75, .3)): M.box(m, o + U * (y + h / 2), (w, h, w), R); y += h
    M.box(m, o + U * (y + 2.5), (5.1, 5.0, 5.1), R)
    for k in range(4):
        d = R[0] * math.cos(k * math.pi / 2) + R[2] * math.sin(k * math.pi / 2); X = [np.cross(U, d), U, d]; c = o + d * 2.56 + U * (y + 2.5); M.box('sandstone', c, (3.7, 3.4, .06), X)
        for a, b, w in ((-1.95, 0, (.2, 3.9, .2)), (1.95, 0, (.2, 3.9, .2)), (0, 1.8, (4.1, .2, .2)), (0, -1.8, (4.1, .2, .2))): M.box(m, c + X[0] * a + U * b, w, X)
        [M.box('gloss_black', c + X[0] * ((j * 37 % 5 - 2) * .05) + U * (1.2 - j * .3) + d * .035, (2.9 - (j * 29 % 7) * .12, .07, .01), X) for j in range(9)]
    y += 5
    for w, h in ((5.4, .3), (6.0, .25), (6.5, .4), (5.9, .2), (4.7, .9)): M.box(m, o + U * (y + h / 2), (w, h, w), R); y += h
    lathe(M, m, o + U * y, [(2.35, 0), (2.42, .2), (2.35, .42), (2.1, .5), (2.02, .65), (2.12, .8), (2.12, .95), (1.9, 1.05), (1.85, 1.2)], 36); y += 1.2; sh = 22.6; lathe(M, m, o + U * y, [(1.82 - .36 * t ** 1.5, sh * t) for t in np.linspace(0, 1, 12)], flute=24, depth=.075); y += sh
    lathe(M, m, o + U * y, [(1.48, 0), (1.6, .12), (1.5, .25), (1.5, .75), (1.75, .95), (2.1, 1.35), (2.2, 1.5)], 36); [M.box(m, o + V(math.cos(a) * 1.55, y + .5, math.sin(a) * 1.55), (.16, .4, .22), [V(math.cos(a), 0, math.sin(a)), U, V(-math.sin(a), 0, math.cos(a))]) for a in np.arange(28) * math.pi / 14]; y += 1.5
    M.box(m, o + U * (y + .35), (4.7, .7, 4.7), R); M.box(m, o + U * (y + .8), (5.0, .2, 5.0), R); y += .9
    for sg in (-1, 1):
        for ax in (0, 2):
            c = o + R[ax] * sg * 2.3 + U * y; t = R[2 - ax]; [M.bar('gloss_black', c - t * 2.3 + U * h, c + t * 2.3 + U * h, .07) for h in (.15, 1.25)]; [M.bar('gloss_black', c + t * k, c + t * k + U * 1.3, .035) for k in np.linspace(-2.3, 2.3, 21)]
            t0 = c - t * 2.3; M.tube('gloss_black', [t0, t0 + U * 1.5], .07, 6)
    lathe(M, m, o + U * y, [(1.3, 0), (1.3, 1.9), (1.45, 2.0), (1.45, 2.25), (.02, 2.3)], 24); y += 2.2; M.box(m, o + U * (y + .5), (1.5, 1.0, 1.5), R); y += 1.0; statue(M, o + U * y, turn(math.pi * .5 + 1.2), 1.95, m)
    for a in range(4): d = V(math.cos(a * math.pi / 2 + .45), 0, math.sin(a * math.pi / 2 + .45)); flood(o + d * 7.2 + U * .5, tuple(U - d * .14), 14, 60, a=17)
    square(M, solid, o); M.save('greys_monument', None)

def lantern_post(M, p, solid=None, h=4.6):
    """A black Victorian street lantern on a fluted cast-iron column."""
    b = 'gloss_black'; lathe(M, b, p, [(.30, 0), (.30, .2), (.24, .3), (.22, .75), (.27, .85), (.16, .98), (.12, 1.2), (.105, 1.25)], 12); lathe(M, b, p + U * 1.2, [(.115, 0), (.075, h - 1.75)], flute=8, depth=.14); lathe(M, b, p + U * (h - .6), [(.09, 0), (.15, .08), (.08, .18), (.06, .35), (.16, .45), (.17, .5)], 10)
    M.bar(b, p + U * (h - .75) - V(.42, 0, 0), p + U * (h - .75) + V(.42, 0, 0), .045); q = p + U * (h - .08); lathe(M, 'lamp', q, [(.13, 0), (.30, .72)], 6); [M.bar(b, q + V(math.cos(a) * .135, 0, math.sin(a) * .135), q + V(math.cos(a) * .315, .74, math.sin(a) * .315), .03) for a in np.arange(6) * math.pi / 3]; lathe(M, b, q, [(.36, .72), (.36, .78), (.22, .98), (.12, 1.05), (.10, 1.18), (.03, 1.25), (.05, 1.32), (.005, 1.45)], 12)
    [M.box(b + '~', q + V(math.cos(a) * .35, .82, math.sin(a) * .35), (.05, .1, .05)) for a in np.arange(12) * math.pi / 6]; lamp(q + U * .35, '#ffd9a0', 2.6, 13, 'omni', seen=180)
    if solid is not None: solid.cyl('concrete', p, .22, 3, 6)

def square(M, solid, o):
    """The paved square: pale bands, lanterns, round planters and the Metro stairs."""
    lay = lambda a, b, w, m='sandstone_pale': [up_quad(M, m, [V(q[0], H(float(q[0]), float(q[1])) + .125, q[1]) for q in (p - n * w / 2, r - n * w / 2, r + n * w / 2, p + n * w / 2)]) for a, b in ((np.array(a, float), np.array(b, float)),) for k in [max(1, int(np.linalg.norm(b - a) / 4))] for n in [np.array([-(b - a)[1], (b - a)[0]]) / np.linalg.norm(b - a)] for p, r in [(a + (b - a) * i / k, a + (b - a) * (i + 1) / k) for i in range(k)]]
    for a, b in (((-733, -473), (-712, -414)), ((-722, -470), (-703, -412)), ((-749, -473), (-781, -402)), ((-756, -470), (-788, -404)), ((-731, -484), (-722, -487)), ((-750, -487), (-745, -491))): lay(a, b, .55)
    for i in range(5): p = (-727.5 + i * 3.1, -468 + i * 9.); lantern_post(M, V(p[0], H(*p) + .1, p[1]), solid)
    for i in range(3): p = (-752.5 - i * 4.0, -466 + i * 9.); lantern_post(M, V(p[0], H(*p) + .1, p[1]), solid)
    for x, z in ((-729, -487), (-734, -489.5), (-724.5, -482), (-753.5, -484), (-756, -478), (-723, -475)):
        p = V(x, H(float(x), float(z)) + .1, z); lathe(M, 'rust_panel', p, [(1.0, 0), (1.05, .5), (1.05, .55)], 24); lathe(M, 'timber', p, [(1.06, .5), (1.06, .6), (.7, .6)], 24); lathe(M, 'leaves_flat', p, [(.72, .55), (.6, .85), (.3, 1.05), (.01, 1.1)], 12); solid.cyl('concrete', p, 1.05, .9, 10)
    p = np.array([-733.5, -455.]); d = np.array([.33, .944]); n = np.array([-d[1], d[0]]); w3 = lambda a, b, y: V(p[0] + d[0] * a + n[0] * b, H(*map(float, p)) + .1 + y, p[1] + d[1] * a + n[1] * b); X = [V(n[0], 0, n[1]), U, V(d[0], 0, d[1])]
    for b in (-2.6, 2.6): M.box('granite', w3(0, b, .55), (.7, 1.3, 10), X); solid.box('concrete', w3(0, b, .5), (.7, 1.6, 10), X); M.bar('steel', w3(-4.5, b * .82, 1.0), w3(4.8, b * .82, .75), .06)
    M.box('granite', w3(-4.8, 0, .55), (5.9, 1.3, .7), X); solid.box('concrete', w3(0, 0, .2), (4.5, 1.2, 9.4), X); M.box('black', w3(-1.2, 0, .015), (4.5, .05, 6.6), X)
    [M.box('granite', w3(4.6 - i * .42, 0, .1 - i * .012), (4.5, .06, .3), X) for i in range(7)]; M.box('paint_yellow', w3(-4.42, 0, .98), (4.5, .34, .08), X); sign('Monument', w3(-4.36, 0, .98), X[2], .26, 'black'); q = w3(5.6, -3.4, 0); M.box('alu_dark', q + U * 1.6, (.2, 3.2, .2), X); M.box('paint_yellow', q + U * 3.6, (1.1, 1.1, 1.1), X); [sign('M', q + U * 3.6 + e * .56, e, .95, 'black') for e in (X[2], -X[2], X[0], -X[0])]; solid.box('concrete', q + U, (.4, 2, .4), X)

def rib_dome(M, c, y, r, glass=False, drum=2.0, ribs=24, sq=1.05):
    """A big ribbed dome in lead or glass, with its lantern and crown."""
    m = 'glass_roof' if glass else 'lead'; lathe(M, 'steel_white' if glass else pale, c + U * y, [(r * 1.08, 0), (r * 1.08, .3), (r, .35), (r, drum), (r * 1.06, drum + .05), (r * 1.06, drum + .35)], 40); y += drum + .3; q = np.linspace(0, 1.42, 13); lathe(M, m, c + U * y, [(r * math.cos(k), r * sq * math.sin(k)) for k in q], 48)
    for i in range(ribs): a = i / ribs * 2 * math.pi; e = V(math.cos(a), 0, math.sin(a)); M.tube('steel_white' if glass else 'alu_grey', [c + e * r * 1.012 * math.cos(k) + U * (y + r * sq * 1.012 * math.sin(k)) for k in q], .10 if glass else .08, 5, False)
    if glass: [M.tube('steel_white', [c + V(math.cos(a) * r * 1.01 * math.cos(k), y + r * sq * 1.01 * math.sin(k), math.sin(a) * r * 1.01 * math.cos(k)) for a in np.linspace(0, 2 * math.pi, 49)], .06, 4, False) for k in q[2:-1:2]]
    t = y + r * sq * math.sin(1.42); u = r * .16; lathe(M, 'steel_white' if glass else 'verdigris', c + U * t, [(u * 1.3, 0), (u * 1.3, .2), (u, .3), (u, u * 1.7), (u * 1.35, u * 1.8), (u * .9, u * 2.5), (u * .2, u * 3.1), (.06, u * 3.2), (.05, u * 4.2), (.005, u * 4.4)], 14)

def drum_corner(M, q, g, r, floors, n=14, solid=None, attic=True, cone=None):
    """A round corner with a shop below and giant columns rising through two floors."""
    y1, y2, y3 = floors; M.cyl('panel_dark', q + U * (g - 3), r - .25, y1 + 2.6, 40); lathe(M, 'gloss_black', q + U * g, [(r + .12, y1 - .75), (r + .16, y1 - .1), (r + .4, y1), (r + .3, y1 + .3), (r, y1 + .32)], 40); M.cyl(st, q + U * (g + y1), r, y3 - y1, 40)
    for i in range(n):
        a = (i + .5) / n * 2 * math.pi; e = V(math.cos(a), 0, math.sin(a)); X = [np.cross(U, e), U, e]; w = min(1.25, 2 * math.pi * r / n * .5); s = q + e * (r + .02) + U * g
        M.box('glass_shop', s + U * (y1 * .42) - e * .15, (2 * math.pi * r / n * .84, y1 * .8, .12), X, (a % 1, .3, .36, 1)); M.box('gloss_black', q + V(math.cos(a + math.pi / n), 0, math.sin(a + math.pi / n)) * r + U * (g + y1 / 2), (.3, y1, .3), X)
        for v0, v1 in ((y1 + 1.0, y1 + 1.0 + (y2 - y1) * .30), (y1 + (y2 - y1) * .56, y2 - .7), *(((y2 + .9, y3 - .7),) if attic else ())):
            M.box('glass_dark', s + U * (v0 + v1) / 2, (w, v1 - v0, .1), X, (a % 1, .12, .2, 1)); M.box('alu_white', s + U * (v0 + v1) / 2 + e * .06, (w, .07, .04), X); M.box('alu_white', s + U * (v0 + v1) / 2 + e * .06, (.05, v1 - v0, .04), X); [M.box(pale, s + X[0] * k * (w / 2 + .1) + U * (v0 + v1) / 2, (.2, v1 - v0 + .3, .22), X) for k in (-1, 1)]; M.box(pale, s + U * (v0 - .12), (w + .6, .22, .4), X); M.box(pale, s + U * (v1 + .15), (w + .6, .26, .36), X)
        c = q + V(math.cos(a + math.pi / n), 0, math.sin(a + math.pi / n)) * (r + .22) + U * g; lathe(M, st, c, [(.5, y1 + .3), (.5, y1 + .6), (.38, y1 + .75), (.36, y1 + 1.2), (.30, y2 - 1.1), (.34, y2 - 1.0), (.5, y2 - .4), (.55, y2 - .3), (.55, y2 - .1)], 12)
    lathe(M, pale, q + U * g, [(r + .65, y2 - .1), (r + .65, y2 + .35), (r + .5, y2 + .4), (r + .5, y2 + .75), (r + 1.0, y2 + .9), (r + 1.05, y2 + 1.15), (r, y2 + 1.2)], 48); lathe(M, pale, q + U * g, [(r, y3 - .4), (r + .5, y3 - .2), (r + .55, y3), (r * .5, y3 + .05)], 40)
    [flood(q + V(math.cos(a) * (r + 1.1), g + y1 + .5, math.sin(a) * (r + 1.1)), (0, 1, 0), 3.5, 14, a=38, seen=420) for a in np.arange(5) * 1.256]
    if solid is not None: solid.cyl('concrete', q + U * (g - 2), r, 10, 14)

def exchange(p, solid):
    M = Mesh(); r = tidy(p, 2.6); hs = [H(float(a), float(b)) for a, b in r]; g = float(np.quantile(hs, .7)) + .1
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); lo = min(H(*map(float, a)), H(*map(float, b))) - 1; F.rect(st, 0, lo - g, F.w, 0)
        if F.w < 6: row.classic(F, [(4.8, 'plain'), (4.4, 'plain'), (3.8, 'plain'), (2.9, 'small')], 3., uplit=False); continue
        row.classic(F, [(4.8, 'shop'), (4.4, 'ped'), (3.8, 'plain'), (2.9, 'small')], 3.3, uplit=True); n = round(F.w / 3.3)
        for i in range(0, n + 1, 1): u = min(max(i * F.w / n, .3), F.w - .3); F.box(st, u - .3, 5.0, u + .3, 12.2, 0, .3, skip=''); F.box(pale, u - .42, 12.2, u + .42, 12.8, 0, .42, skip='')
    solid.wall('concrete', r, g - 4, g + 13); M.flat('slate', r, g + 16.1); hip(M, 'slate', tidy(p.buffer(-2.5), 2.), g + 16.1, 3.2, .2)
    for k, c in enumerate(((-740.2, -441.8), (-771.2, -367.6), (-720., -384.8))): q = V(c[0], 0, c[1]); drum_corner(M, q, g, 5.6, (4.8, 13.0, 16.9), solid=solid); rib_dome(M, q, g + 16.9, 5.0, drum=1.6, ribs=20)
    M.save('central_exchange')

def monument_mall(p, solid):
    """The domed corner: pale classical stone sweeping round, a tall glass entrance, and a glass dome."""
    M = Mesh(); r = tidy(p, .5); lo, g = base(r); g = float(np.quantile([H(float(a), float(b)) for a, b in r], .8)) + .1; T = 14.2; solid.wall('concrete', r, lo - 1, g + T); axis = V(-756, 0, -512); d = unit(V(-745, 0, -524) - V(-757, 0, -513)) * -1
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); m = F.at(F.w / 2, 0); near = math.dist((m[0], m[2]), (-755.5, -513)) < 17; F.rect(st, 0, lo - g - 1, F.w, 0)
        if F.w < .5: F.rect(st, 0, 0, F.w, T); continue
        n = max(1, round(F.w / 3.4)); b_ = F.w / n
        F.rect('panel_dark', 0, 0, F.w, 4.4, -.25)
        for i in range(n):
            c = (i + .5) * b_; w = min(b_ * .5, 1.6); F.window(i * b_ + .18, .15, (i + 1) * b_ - .18, 3.5, -.12, 'gloss_black', 1, glass='glass_shop', splits=[.8]); F.box(st, i * b_ - .2, 0, i * b_ + .2, 4.4, -.2, .05, skip=''); F.holes(st, [(c - w / 2, 5.6, c + w / 2, 8.3), (c - w / 2, 9.7, c + w / 2, 12.0)], i * b_, 4.4, (i + 1) * b_, T, .3); [F.window(c - w / 2, v0, c + w / 2, v1, -.3, 'gloss_black', 1, glass='glass', splits=[.5]) for v0, v1 in ((5.6, 8.3), (9.7, 12.0))]; F.box(pale, c - w / 2 - .2, 5.35, c + w / 2 + .2, 5.6, 0, .2, skip=''); F.box(pale, c - w / 2 - .2, 9.45, c + w / 2 + .2, 9.7, 0, .2, skip='')
        F.box(pale, 0, 4.1, F.w, 4.7, 0, .3, skip=''); F.box(pale, 0, 8.8, F.w, 9.05, 0, .12); F.box(pale, 0, 12.7, F.w, 13.1, 0, .25, skip=''); F.box(pale, 0, 13.1, F.w, 13.5, -.4, .7, skip=''); F.box(st, 0, 13.5, F.w, T + .4, -.5, .1, skip='')
    e = V(-756.3, 0, -512.3); X = [np.cross(U, d), U, d]       # the tall entrance bay
    M.box(st, e + d * .2 + U * (g + 7), (13, 14.2, 2.2), X); M.box('glass_teal', e + d * 1.38 + U * (g + 6.6), (7.0, 11.4, .12), X, (.4, .35, .4, 1)); [M.box('gloss_black', e + d * 1.46 + X[0] * k + U * (g + 6.6), (.1, 11.4, .1), X) for k in np.linspace(-3.5, 3.5, 5)]; [M.box('gloss_black', e + d * 1.46 + U * (g + k), (7, .12, .1), X) for k in (3.4, 6.2, 9.2, 12.2)]
    for k in (-5.6, -4.3, 4.3, 5.6): c = e + d * 1.75 + X[0] * k + U * g; lathe(M, st, c, [(.62, 0), (.62, .9), (.5, 1.1), (.45, 1.6), (.38, 11), (.44, 11.2), (.62, 11.9), (.66, 12.2)], 14)
    M.box(pale, e + d * .7 + U * (g + 12.7), (13.6, 1.0, 3.6), X); M.box(pale, e + d * .8 + U * (g + 13.4), (14.4, .45, 4.4), X); M.box(st, e + d * .4 + U * (g + 14.4), (13, 1.6, 3), X); solid.box('concrete', e + U * (g + 4), (13, 10, 4), X); [flood(e + d * 3 + X[0] * k + U * (g + .4), tuple(U - d * .15), 7, 24) for k in (-5, 5)]
    M.flat('roofing', r, g + T); rib_dome(M, V(-743.5, 0, -524.5), g + T, 8.6, True, 2.2, 28, 1.12); lamp(V(-743.5, g + T + 3, -524.5), '#ffe8c0', 8, 16, 'omni', seen=600); M.box('glass_roof', V(-712, g + T + 1.2, -540), (46, 2.2, 14), turn(-.36)); M.save('monument_mall')

def emerson(p, solid):
    """Emerson Chambers, 1903: a riot of gables, bay windows, tall chimneys and green copper cupolas."""
    M = Mesh(); r = tidy(p, .7); lo, g = base(r); solid.wall('concrete', r, lo - 1, g + 14); T = 16.6
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); F.rect(st, 0, lo - g - 1, F.w, 0)
        if F.w < 4: F.rect(st, 0, 0, F.w, T); continue
        row.classic(F, [(4.8, 'arcade'), (4.2, 'mix'), (4.0, 'plain'), (3.4, 'arch')], 2.7, arcade_glass='glass_shop'); F.box('gloss_black', 0, 4.1, F.w, 4.75, 0, .32, skip='')
        k = max(1, round(F.w / 9))
        for i in range(k):       # oriel bays under shaped gables
            u = (i + .5) * F.w / k; F.box(st, u - 1.7, 5.2, u + 1.7, 16.4, 0, .9, skip=''); [(F.window(u - 1.45, v, u + 1.45, v + 2.5, .95, 'alu_white', 3, glass='glass', splits=[.6]), F.box(pale, u - 1.85, v - .5, u + 1.85, v - .15, 0, 1.12, skip='')) for v in (5.9, 10.0, 13.6)]
            P = [(-2.7, 0), (-2.7, 1.6), (-2.1, 1.7), (-1.9, 3.0), (-1.1, 3.3), (-.9, 4.6), (0, 5.4), (.9, 4.6), (1.1, 3.3), (1.9, 3.0), (2.1, 1.7), (2.7, 1.6), (2.7, 0)]; gable(F, u, T, P, st, pale, .35); F.window(u - .8, T + .6, u + .8, T + 2.5, .4, 'alu_white', 2, glass='glass', splits=[.6]); [lathe(M, pale, F.at(u + s, T + h, .15), [(.2, 0), (.2, .3), (.08, .4), (.2, .7), (.02, 1.3)], 8) for s, h in ((0, 5.4), (-2.7, 1.6), (2.7, 1.6))]
    hip(M, 'slate', r, g + T + .1, 7.5, .3); c = p.centroid
    for x, z in ((-761.5, -507.), (-781.5, -509.)):       # corner turrets
        q = V(x, 0, z); lathe(M, st, q + U * g, [(2.3, 4.8), (2.6, 5.4), (2.4, 5.6), (2.4, T + 1.8), (2.8, T + 2.1), (2.8, T + 2.5), (2.2, T + 2.6)], 24)
        for a in np.arange(8) * math.pi / 4: e = V(math.cos(a), 0, math.sin(a)); X = [np.cross(U, e), U, e]; [M.box('glass_dark', q + e * 2.4 + U * (g + v), (1.0, 2.1, .1), X, (.3, .1, .2, 1)) for v in (7.2, 11.2, 14.9)]; lathe(M, pale, q + e * 1.9 + U * g, [(.2, T + 2.5), (.17, T + 4.6), (.28, T + 4.8)], 8)
        lathe(M, 'verdigris', q + U * (g + T), [(2.5, 4.8), (2.6, 5.1), (2.3, 5.3), (2.25, 6.2), (1.7, 7.4), (.7, 8.1), (.5, 8.3), (.5, 9.1), (.65, 9.2), (.3, 9.8), (.05, 10.2), (.03, 11.6)], 24)
    for x, z in ((-771, -512), (-776, -524), (-767, -523)): M.box(st, V(x, g + T + 5.5, z), (2.6, 8, 1.3), turn(.2)); M.box(pale, V(x, g + T + 9.3, z), (3.0, .5, 1.7), turn(.2)); [M.cyl('panel_copper', V(x + k * .55, g + T + 9.5, z), .18, .8, 8) for k in (-1.5, -.5, .5, 1.5)]
    M.save('emerson_chambers')

def gable(F, u, v, P, m, trim, d=.0, thick=.45):
    """A shaped gable standing on a wall: outline P relative to (u, v)."""
    M = F.M; n = len(P); c = (0, 0)
    for s, dd in ((1, d), (-1, d - thick)): q = [F.at(u, v, dd)] + [F.at(u + x, v + y, dd) for x, y in P]; I = sum([[0, k + 2, k + 1] if s > 0 else [0, k + 1, k + 2] for k in range(n - 1)], []); M.tri_soup(m, q, [F.n * s] * (n + 1), [(0, -v)] + [(x, -v - y) for x, y in P], I)
    for a, b in zip(P, P[1:]): M.bar(trim, F.at(u + a[0], v + a[1], d - thick / 2), F.at(u + b[0], v + b[1], d - thick / 2), thick + .25, .22)

def west_side(p, q, east, solid):
    """The bank's giant pilasters west of the Monument, the round glass-fronted building north of it and the curved stone corner opposite."""
    M = Mesh(); r = tidy(p, .9); lo, g = base(r); solid.wall('concrete', r, lo - 1, g + 14)
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); F.rect(st, 0, lo - g - 1, F.w, 0)
        if F.w < 2.4: F.rect(st, 0, 0, F.w, 17.2); continue
        row.classic(F, [(5.0, 'shop'), (4.4, 'arch'), (4.2, 'ped'), (3.6, 'small')], 3.5); n = max(1, round(F.w / 3.5)); [(F.box(pale, u - .42, 5.2, u + .42, 5.7, 0, .5, skip=''), F.box(st, u - .33, 5.7, u + .33, 12.6, 0, .38, skip=''), F.box(pale, u - .45, 12.6, u + .45, 13.3, 0, .55, skip='')) for u in [min(max(i * F.w / n, .4), F.w - .4) for i in range(n + 1)]]
    hip(M, 'slate', r, g + 17.5, 3.4, .3); r = tidy(q, .4); lo, g = base(r); solid.wall('concrete', r, lo - 1, g + 14)
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); F.rect('panel_dark', 0, lo - g - 1, F.w, 0); n = max(1, round(F.w / 2.2))
        for k, (v0, v1) in enumerate(((0, 4.4), (4.8, 8.2), (8.6, 12.0))): [F.window(F.w * i / n, v0, F.w * (i + 1) / n, v1, 0, 'gloss_black', 1, glass='glass_teal' if k else 'glass_shop', edge=.05) for i in range(n)]; F.box('panel_dark', 0, v1, F.w, v1 + .4, -.1, .2, skip='')
        F.rect('brass', 0, 12.4, F.w, 15.4, .15); [F.box('brass', F.w * i / (n * 3), 12.4, F.w * i / (n * 3) + .06, 15.4, .15, .28) for i in range(n * 3)]; F.box('panel_dark', 0, 15.4, F.w, 15.8, -.3, .4, skip='')
    M.flat('roofing', r, g + 15.4); r = tidy(east, .8); lo, g = base(r); solid.wall('concrete', r, lo - 1, g + 14)
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); F.rect(st, 0, lo - g - 1, F.w, 0)
        if F.w < 1.6: F.rect(st, 0, 0, F.w, 15.4); continue
        row.classic(F, [(4.6, 'shop'), (4.2, 'plain'), (3.8, 'plain'), (2.8, 'small')], 2.9, uplit=F.w > 5)
    hip(M, 'slate', r, g + 15.6, 3.2, .3); M.save('monument_square')

# ---------------------------------------------------------------- Haymarket
def hub(p, metro, bus, solid):
    """The Haymarket building: a swelling zinc roof over four glass walls, each framed by a great arch."""
    M = Mesh(); c = p.centroid; g = 48.05; o = V(c.x, g, c.y); e = np.array(p.minimum_rotated_rectangle.exterior.coords); d0 = (e[1] - e[0]) / np.linalg.norm(e[1] - e[0]); th = math.atan2(d0[1], d0[0]); ring = p.buffer(-6).buffer(6); L = ring.exterior.length; N = 96; T = np.linspace(0, 2 * math.pi, N + 1)
    def edge(t): v = np.array([math.cos(t + th), math.sin(t + th)]); l = LineString([(c.x, c.y), (c.x + v[0] * 90, c.y + v[1] * 90)]).intersection(ring.exterior); return np.array([l.x, l.y])
    E = [edge(t) for t in T]; ht = lambda t: 9.6 + 3.6 * max(0, math.cos(2 * t) ** 2 * 2 - 1) ** .8 if abs(math.cos(2 * t)) > .7072 else 9.6; at = lambda i, s, y: V(c.x + (E[i][0] - c.x) * s, g + y, c.y + (E[i][1] - c.y) * s); top = 18.2; roof = lambda i, s: at(i, s, top - (top - ht(T[i]) - .25) * s ** 2.1)
    for i in range(N):
        a, b = at(i, 1, 0), at(i + 1, 1, 0); q = [a, b, b + U * ht(T[i + 1]), a + U * ht(T[i])]; q = [q[1], q[0], q[3], q[2]] if np.cross(q[1] - q[0], q[3] - q[0]) @ (a - o) < 0 else q; M.quad('glass_teal', *q, [(0, 0), (1.3, 0), (1.3, ht(T[i])), (0, ht(T[i]))], ((i // 3 * .37) % 1, .3, .33, 1)); M.bar('alu_dark', a, a + U * ht(T[i]), .1, .16)
        for y in (3.2, 6.4, 9.4): M.bar('alu_dark', a + U * y, b + U * y, .1)
        if i % 3 == 0: M.bar('panel_silver', a + U * .3 + (a - o) * .002, b + U * .3, .14, .6)
        S_ = np.linspace(0, 1.045, 13)
        for s0, s1 in zip(S_, S_[1:]): q = [roof(i, s0), roof(i, s1), roof(i + 1, s1), roof(i + 1, s0)]; (up_quad(M, 'zinc', q) if s0 > 0 else M.tri_soup('zinc', q[:3] if np.cross(q[1] - q[0], q[2] - q[0])[1] > 0 else [q[0], q[2], q[1]], [U] * 3, [(0, 0), (1, 0), (1, 1)], (0, 1, 2))); up_quad(M, 'panel_silver', [p_ - U * .3 for p_ in q], False) if s0 > .8 else None
        if i % 2 == 0: P = [roof(i, s) + U * .04 for s in S_[1:]]; [M.bar('zinc', x, y, .07, .12) for x, y in zip(P[1 if i % 4 else 0:], P[(1 if i % 4 else 0) + 1:])]
        x, y = roof(i, 1.045), roof(i + 1, 1.045); M.bar('zinc', x - U * .12, y - U * .12, .3, .5)
    for k in range(4):       # the arches, springing from the pavement
        t = k * math.pi / 2; m = edge(t); v = V(m[0] - c.x, 0, m[1] - c.y); n = unit(v); sd = np.cross(U, n); hw = min(math.dist(edge(t - .62), edge(t + .62)) / 2, 16.); P = [V(m[0], g, m[1]) + n * (.9 - 2.4 * (abs(math.cos(q)) ** 3)) + sd * hw * math.cos(q) + U * 13.6 * math.sin(q) ** .82 for q in np.linspace(0, math.pi, 33)]; [M.bar('zinc', x, y, 1.5, .75) for x, y in zip(P, P[1:])]; [M.bar('panel_silver', x - n * .1, y - n * .1, 1.2, .95) for x, y in zip(P, P[1:])]; flood(V(m[0], g + .4, m[1]) + n * 2.5, tuple(U - n * .3), 6, 22, '#fff0d8', 40)
        F = Face(M, tuple((V(m[0], 0, m[1]) + n * .25 - sd * 3)[[0, 2]]), tuple((V(m[0], 0, m[1]) + n * .25 + sd * 3)[[0, 2]]), g); F = F if F.n @ n > 0 else Face(M, tuple(F.b[[0, 2]]), tuple(F.a[[0, 2]]), g); F.box('panel_silver', 0, 0, 6, 3.4, -.2, .5, skip=''); F.window(.4, 0, 5.6, 2.9, .55, 'alu_dark', 4, glass='glass_shop'); lamp(F.at(3, 3, 1.5), '#fff0d8', 3, 10, seen=240)
    solid.wall('concrete', ccw(ring.simplify(.4).exterior.coords), g - 2, g + 14)
    q = metro.centroid; w = V(q.x, H(q.x, q.y) + .1, q.y); R = turn(1.22); M.box('panel_silver', w + U * 3.1, (13, .4, 6.4), R); 
    for sx, sz, l, ax in ((0, 1, 11.4, 0), (0, -1, 11.4, 0), (1, 0, 4.8, 2), (-1, 0, 4.8, 2)):       # the Metro entrance: glazed on every side, a yellow band above the doors
        m_ = w + R[0] * sx * 5.7 + R[2] * sz * 2.4; e_ = R[ax] * l / 2; F = Face(M, tuple((m_ - e_)[[0, 2]]), tuple((m_ + e_)[[0, 2]]), w[1]); F = F if F.n @ (m_ - w) > 0 else Face(M, tuple(F.b[[0, 2]]), tuple(F.a[[0, 2]]), w[1]); n = round(l / 1.9)
        F.box('paint_yellow', 0, 2.45, l, 2.9, -.1, .06, skip=''); F.box('panel_dark', 0, -.6, l, .15, -.1, .05, skip='')
        for i in range(n): F.window(l * i / n, .15, l * (i + 1) / n, 2.45, 0, 'alu_dark', 2 if i % 3 == 1 else 1, glass='glass_shop', splits=[.85], seed=i)
    solid.box('concrete', w + U * 1.5, (11.6, 4, 5), R)
    for s in (-1, 1): sign('HAYMARKET', w + R[2] * s * 3.24 + U * 3.1, R[2] * s, .34, 'gloss_black'); u = w + R[2] * s * 3.0 + R[0] * 7.4; M.box('paint_yellow', u + U * 3.4, (1.1, 1.1, 1.1), R); M.box('alu_dark', u + U * 1.4, (.16, 2.9, .16), R); [sign('M', u + U * 3.4 + e_ * .56, e_, .95, 'black') for e_ in (R[0], R[2], -R[2])]
    memorial(M, solid); M.save('haymarket')

def memorial(M, solid):
    x, z = -792., -919.; g = H(x, z); o = V(x, g, z); m = 'sandstone_old'; [lathe(M, m, o, [(5.4 - i * .55, i * .3), (5.4 - i * .55, (i + 1) * .3), (4.7 - i * .55, (i + 1) * .3)], 8) for i in range(5)]; lathe(M, m, o + U * 1.5, [(2.6, 0), (2.6, .4), (2.2, .6), (2.1, 3.6), (2.4, 3.9), (2.4, 4.3), (1.7, 4.6), (1.55, 5.2)], 8); y = 6.7; lathe(M, m, o + U * y, [(1.5, 0), (1.35, 4), (1.1, 13.5)], 8); y += 13.5
    lathe(M, 'verdigris', o + U * y, [(1.12, 0), (1.2, .2), (1.15, .4), (1.3, 1.0), (1.75, 1.6), (1.8, 1.9), (.9, 2.0), (.9, 2.6), (.6, 2.8)], 12); [M.bar('verdigris', o + V(math.cos(a) * 1.15, y + .5, math.sin(a) * 1.15), o + V(math.cos(a) * 1.75, y + 1.5, math.sin(a) * 1.75), .22) for a in np.arange(8) * math.pi / 4]; y += 2.7
    R = turn(.6); statue(M, o + U * y, R, 1.5, 'verdigris'); M.tube('verdigris', [o + U * (y + 2.2) + R[0] * .45, o + U * (y + 3.3) + R[0] * .75 + R[2] * .4], [.13, .08], 8)
    for s in (-1, 1):         # Victory's wings, folded back in long feathers
        for k in range(9): a = o + U * (y + 2.3 - k * .06) - R[2] * .25 + R[0] * s * .15; M.tube('verdigris', [a, a + R[0] * s * (.55 + .06 * k) + U * (.75 - .12 * k) - R[2] * .35, a + R[0] * s * (.75 + .03 * k) + U * (.35 - .32 * k) - R[2] * .55], [.07, .11, .03], 6)
    statue(M, o + U * 1.5 + R[2] * 3.0, R, 1.35, 'verdigris'); [M.box('verdigris', o + U * 3.6 + V(math.cos(a) * 2.12, 0, math.sin(a) * 2.12), (1.1, 1.5, .1), [V(-math.sin(a), 0, math.cos(a)), U, V(math.cos(a), 0, math.sin(a))]) for a in np.arange(8) * math.pi / 4 + math.pi / 8]
    solid.cyl('concrete', o, 5.2, 8, 8); [flood(o + V(math.cos(a) * 6, .4, math.sin(a) * 6), (-math.cos(a) * .2, 1, -math.sin(a) * .2), 10, 44, a=17) for a in (0, 2.1, 4.2)]

def bus_store(p, bus, solid):
    """The big red brick store with shaped gables and a copper-domed corner tower, and the bus station in front of it."""
    M = Mesh(); r = tidy(p, 1.6); lo, g = base(r); g = 48.35; T = 10.6; k = V(-861., 0, -746.); bands = 'sandstone_pale'; br = 'brick'
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); m = F.at(F.w / 2, 0); fine = F.w > 14 and (F.n[0] < -.6 and m[0] < -835 or F.n[2] > .6 and m[0] < -800); lo_ = min(H(*map(float, a)), H(*map(float, b))) - g - 1; F.rect(br, 0, lo_, F.w, 0)
        solid.quad('concrete', F.at(0, lo_), F.at(F.w, lo_), F.at(F.w, T), F.at(0, T))
        if not fine:
            n = max(1, round(F.w / 3.4)); M.quad('f_brick_new', F.at(0, 0), F.at(F.w, 0), F.at(F.w, T), F.at(0, T), [(0, 0), (n, 0), (n, 3), (0, 3)], (.4, F.w / n / 10, T / 30, 1)); F.box(bands, 0, T - .1, F.w, T + .5, -.3, .1, skip=''); continue
        n = max(1, round(F.w / 13)); w = F.w / n
        for i in range(n):
            u0 = i * w; c = u0 + w / 2; q = [(u0 + 1.0 + j * (w - 2) / 3, .1, u0 + .7 + (j + 1) * (w - 2) / 3, 3.7) for j in range(3)]; s = [(u0 + 1.2 + j * 1.35, 6.5, u0 + 2.3 + j * 1.35, 8.5) for j in range(int((w - 2.4) / 1.35))]; F.holes(br, q + s, u0, 0, u0 + w, T, .3); [F.window(*h, -.3, 'gloss_black', 2, glass='glass_shop', splits=[.78]) for h in q]; [F.window(*h, -.3, 'paint_green', 2, glass='glass', splits=[.4, .7]) for h in s]
            G_ = [(-4.4, 0), (-4.4, .9), (-3.6, 1.0), (-3.3, 2.3), (-2.4, 2.6), (-2.1, 3.6), (-1.2, 4.5), (0, 4.8), (1.2, 4.5), (2.1, 3.6), (2.4, 2.6), (3.3, 2.3), (3.6, 1.0), (4.4, .9), (4.4, 0)]; gable(F, c, T, G_, br, bands, .06); M.tube(bands, [F.at(c, T + 2.4, 0), F.at(c, T + 2.4, .2)], 1.05, 20); M.tube('glass_dark', [F.at(c, T + 2.4, .1), F.at(c, T + 2.4, .24)], .75, 20); lathe(M, bands, F.at(c, T + 4.8, -.1), [(.3, 0), (.3, .3), (.15, .5), (.28, .9), (.01, 1.3)], 8)
        for v0, v1, d in ((4.3, 5.7, .14), (8.9, 9.3, .1), (T - .25, T + .1, .22)): F.box(bands, 0, v0, F.w, v1, 0, d, skip='')
        q = [F.at(-.2, T, .3), F.at(F.w + .2, T, .3), F.at(F.w - 3, T + 5.2, -9), F.at(3, T + 5.2, -9)]; M.quad('slate', *q); q = [F.at(F.w - 3, T + 5.2, -9), F.at(F.w - 3, T, -16), F.at(3, T, -16), F.at(3, T + 5.2, -9)]; up_quad(M, 'slate', q)
    M.flat('roofing', r, g + T); q = V(k[0], g, k[2]); turnd = [V(math.cos(.39), 0, math.sin(.39)), U, V(-math.sin(.39), 0, math.cos(.39))]
    lathe(M, br, q, [(4.4, -1), (4.4, 6.3)], 8, turnd); lathe(M, bands, q, [(4.4, 4.3), (4.6, 4.35), (4.6, 5.6), (4.4, 5.7)], 8, turnd); lathe(M, bands, q, [(4.4, 6.3), (4.4, 13.4), (4.9, 13.7), (5.1, 14.1), (4.6, 14.2)], 8, turnd); lathe(M, 'copper_brown', q, [(5.2, 14.1), (5.1, 14.4), (4.6, 14.9), (4.4, 15.8), (4.2, 17.0), (3.4, 18.6), (2.0, 19.8), (.7, 20.3), (.3, 20.5), (.25, 21.2), (.42, 21.5), (.02, 22.0)], 8, turnd); solid.cyl('concrete', q - U * 2, 4.4, 12, 8)
    for a in np.arange(8) * math.pi / 4 + .39 + math.pi / 8: e = V(math.cos(a), 0, math.sin(a)); X = [np.cross(U, e), U, e]; s = q + e * 4.09; M.box('glass_shop', s + U * 2, (2.4, 3.4, .1), X, (.3, .24, .34, 1)); [M.box('glass_dark', s + X[0] * o + U * 7.7, (.6, 1.5, .1), X) for o in (-.7, .7)]
    for a in (2.5, 1.7): e = V(math.cos(a), 0, math.sin(a)); F = Face(M, tuple((q + e * 4.12 + np.cross(U, e) * 1.5)[[0, 2]]), tuple((q + e * 4.12 - np.cross(U, e) * 1.5)[[0, 2]]), g); F = F if F.n @ e > 0 else Face(M, tuple(F.b[[0, 2]]), tuple(F.a[[0, 2]]), g); dial(F, F.w / 2, 11.2, 1.1, .1)
    # Bus station: a long grey canopy, glass waiting hall and railings.
    r = tidy(bus, .4); gb = max(H(float(a), float(b)) for a, b in r) + .1; M.wall('panel_silver', r, gb + 4.0, gb + 4.9); M.flat('zinc', r, gb + 4.9); M.flat('panel_white', r, gb + 4.0, False); inner = bus.buffer(-3.2)
    for s in polys(inner): z = tidy(s, .4); solid.wall('concrete', z, gb - 1, gb + 5)
    for z in [tidy(s, .4) for s in polys(inner)]:
        for a, b in zip(z, z[1:] + z[:1]):      # glazed bays, with doors every fourth one
            F = Face(M, a, b, gb); n = max(1, round(F.w / 2.4)); F.rect('panel_dark', 0, -1.2, F.w, .12)
            for i in range(n): u0, u1 = F.w * i / n, F.w * (i + 1) / n; F.window(u0, .12, u1, 4.0, 0, 'alu_dark', 2 if i % 4 == 2 else 1, glass='glass_shop', splits=[.62], seed=i); F.box('paint_yellow' if i % 4 == 2 else 'white', u0 + .1, 1.22, u1 - .1, 1.3, .0, .02) if i % 4 == 2 else None
            [F.box('steel_white', u - .06, 0, u + .06, 4.0, .05, .3) for u in np.arange(0, F.w + .1, F.w / max(1, round(F.w / 4.8)))]
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, gb)
        if F.w > 10 or F.n[2] > .5 and F.w > 5: sign('HAYMARKET', F.at(F.w / 2, 4.45, .08), F.n, .62, 'gloss_black'); [lamp(F.at(u, 3.9, -1.6), '#f4f6ff', 3.5, 11, seen=220) for u in np.arange(5, F.w, 9)]
    M.save('haymarket_store')

def st_thomas(p, solid):
    """St Thomas the Martyr, 1830: soot-dark stone, a tall open lantern tower with eight pinnacles, buttresses all along."""
    M = Mesh(); m = soot; r = tidy(p, .8); lo, g = base(r); T = 11.; solid.wall('concrete', r, g - 3, g + 11)
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, g); F.rect(m, 0, lo - g, F.w, 0); n = max(1, round(F.w / 4.4)); b_ = F.w / n
        if F.w < 2.5: F.rect(m, 0, 0, F.w, T); continue
        for i in range(n):
            c = (i + .5) * b_; w = 1.5; F.rect(m, i * b_, 0, c - w / 2, T); F.rect(m, c + w / 2, 0, (i + 1) * b_, T); F.rect(m, c - w / 2, 0, c + w / 2, 2.4); F.rect(m, c - w / 2, 9, c + w / 2, T); arch_fill(F, m, c - w / 2, c + w / 2, 2.4, 9, 0, .5); F.window(c - w / 2, 2.4, c + w / 2, 8.95, -.48, m, 2, glass='glass_dark', splits=[.72], bar=.1); P = [(c - (w / 2 + .12) * math.cos(q), 8.25 + (w / 2 + .12) * math.sin(q)) for q in np.linspace(0, math.pi, 11)]; [M.bar('sandstone_old', F.at(*x, .06), F.at(*y, .06), .2, .14, up=F.n) for x, y in zip(P, P[1:])]
        for i in range(n + 1): u = min(max(i * b_, .4), F.w - .4); F.box(m, u - .42, 0, u + .42, 5.2, 0, 1.3, skip=''); F.box(m, u - .38, 5.2, u + .38, 9.6, 0, .85, skip=''); spire(M, m, F.at(u, 9.6, .45), F.R, .75, 3.0, 2.8)
        F.box(m, 0, T, F.w, T + 1.1, -.4, .1, skip=''); F.box('sandstone_old', 0, T - .2, F.w, T + .05, 0, .25, skip=''); [F.box(m, .5 + i * 1.3, T + 1.1, 1.2 + i * 1.3, T + 1.7, -.4, .1, skip='') for i in range(int((F.w - .5) / 1.3))]
    hip(M, 'slate', r, g + T + .1, 4.6, .1); o = V(-743.5, g, -957.8); s = 4.3; R = turn(0); solid.box('concrete', o + U * 5, (9, 12, 9), R); M.box(m, o + U * 9.5, (2 * s, 21, 2 * s), R)
    for k in range(4):
        e = R[0] * math.cos(k * math.pi / 2) + R[2] * math.sin(k * math.pi / 2); X = [np.cross(U, e), U, e]; F = Face(M, tuple((o + e * s + X[0] * s)[[0, 2]]), tuple((o + e * s - X[0] * s)[[0, 2]]), g); F = F if F.n @ e > 0 else Face(M, tuple(F.b[[0, 2]]), tuple(F.a[[0, 2]]), g); W = F.w
        if k == 2: [F.box('sandstone_old', W / 2 - 1.8 + j * .25, 0, W / 2 + 1.8 - j * .25, 5.6 - j * .3, 0, .3 + .12 * (3 - j), skip='') for j in range(2)]; F.window(W / 2 - 1.1, 0, W / 2 + 1.1, 4.2, .75, 'timber', 2, glass='glass_dark')
        F.window(W / 2 - 1.0, 8.5, W / 2 + 1.0, 13.5, .04, m, 2, glass='glass_dark', bar=.1); [F.box('sandstone_old', 0, v, W, v + .35, 0, .22, skip='') for v in (6.6, 14.6, 19.6)]; dial(F, W / 2, 17.2, 1.35, .1); [F.window(W / 2 + u - .4, 14.9, W / 2 + u + .4, 16.0, .05, m, 1, glass='glass_dark') for u in (-2.8, 2.8)]
        F.box(m, 0, 20, .95, 33.0, -1.0, 0, skip=''); F.box(m, W - .95, 20, W, 33.0, -1.0, 0, skip=''); F.box(m, W / 2 - .3, 20, W / 2 + .3, 33.0, -.8, 0, skip='')       # the open lantern: two tall slender arches on each side
        for a, b in ((.95, W / 2 - .3), (W / 2 + .3, W - .95)):
            c = (a + b) / 2; w = b - a; P = [(a, 28.2), (a + w * .12, 29.8), (a + w * .3, 31.1), (c, 32.0), (b - w * .3, 31.1), (b - w * .12, 29.8), (b, 28.2)]
            for x, y in zip(P, P[1:]): [M.quad(m, *(q if d_ == 0 else q[::-1])) for d_ in (0, -.8) for q in [[F.at(x[0], x[1], d_), F.at(y[0], y[1], d_), F.at(y[0], 33, d_), F.at(x[0], 33, d_)]]]; M.quad(m, F.at(*y, 0), F.at(*x, 0), F.at(*x, -.8), F.at(*y, -.8)); M.bar('sandstone_old', F.at(*x, .05), F.at(*y, .05), .16, .16)
        F.box('sandstone_old', -.1, 32.8, W + .1, 33.3, -.9, .25, skip=''); [F.box(m, j * W / 7 + .12, 33.3, j * W / 7 + .85, 34.4, -.6, .05, skip='') for j in range(7)]; spire(M, m, F.at(W / 2, 33.3, -.3), F.R, .7, 2.0, 3.6)
        flood(o + e * 10 + U * 1.0, tuple(unit(U - e * .22)), 14, 60, '#ffcf90', 20)
        for sg in (0, W): F.box(m, sg - .7, 0, sg + .7, 13, 0, 1.2, skip=''); F.box(m, sg - .6, 13, sg + .6, 20, 0, .7, skip='')
    for i in (-1, 1):
        for j in (-1, 1): spire(M, m, o + V(i * (s - .2), 33.0, j * (s - .2)), R, 1.25, 3.0, 6.4)
    M.flat(m, [(o[0] + a * s, o[2] + b * s) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], g + 20.05); lamp(o + U * 22, '#ffcf90', 7, 18, 'omni', seen=500); M.save('st_thomas_church')

def spire(M, m, p, R, w, h, s):
    """A gothic pinnacle with a crocketed tip."""
    M.box(m, p + U * h / 2, (w, h, w), R); M.box('sandstone_old', p + U * h, (w * 1.25, .18, w * 1.25), R); lathe(M, m, p + U * h, [(w * .62, 0), (w * .3, s * .5), (.03, s)], 4, [unit(R[0] + R[2]), U, unit(R[2] - R[0])]); [M.box(m + '~', p + U * (h + s * t) + (R[0] * a + R[2] * b) * w * .55 * (1 - t), (w * .16, w * .22, w * .16), R) for t in (.2, .42, .64) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))]; M.box(m, p + U * (h + s), (w * .22,) * 3, R)

def build(B, solid):
    station(B['3f0ce'], B['fc66a'], solid); monument(solid); exchange(B['4ee93'], solid); monument_mall(B['cb83e'], solid); emerson(B['bb7c3'], solid); west_side(B['37fb3'], B['2177a'], B['24911'], solid); hub(B['8da97'], B['6394c'], B['73325'], solid); bus_store(B['b5d3a'], B['73325'], solid); st_thomas(B['33a9d'], solid)
