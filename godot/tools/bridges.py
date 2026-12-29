"""The Tyne crossings. Sizes are the published ones: Tyne Bridge 162 m arch, 59 m high; Millennium Bridge arch 50 m high."""
from geo import *; from lib import *

class Line3:
    """A straight bridge: s along it, y up, o to its right."""
    def __init__(s, a, b): s.a = V(a[0], 0, a[1]); s.d = unit(V(b[0] - a[0], 0, b[1] - a[1])); s.r = np.cross(s.d, V(0, 1, 0)); s.L = float(np.hypot(b[0] - a[0], b[1] - a[1]))
    def p(s, t, y, o=0.): return s.a + s.d * t + s.r * o + V(0, y, 0)
    @property
    def R(s): return [s.r, V(0, 1, 0), -s.d]

def lattice(M, mat, A, B, w, n):
    """Light bracing between two chords."""
    for i in range(n):
        a0, a1, b0, b1 = [P0 + (P1 - P0) * k / n for P0, P1 in (A, B) for k in (i, i + 1)]; M.bar(mat, a0, b1, w); M.bar(mat, a1, b0, w)

def tower(M, L, s, o, y0, y1, w, d):
    c = L.p(s, 0, o); m = 'sandstone_pale'
    def b(y, h, ew, ed, mat=m): M.box(mat, c + V(0, y + h / 2, 0), (w + ew, h, d + ed), L.R)
    b(y0, 4, 1.4, 1.4); b(y0 + 4, 1, .8, .8); b(y0 + 5, y1 - y0 - 11, 0, 0); b(y1 - 6, .8, 1.0, 1.0); b(y1 - 5.2, 3.6, -.8, -.8); b(y1 - 1.6, .7, .2, .2); b(y1 - .9, 1.6, -2.4, -2.4)
    for sx in (-1, 1):       # corner strips and tall slit windows
        for sz in (-1, 1): M.box(m, c + L.r * sx * (w / 2 - .5) + L.d * sz * (d / 2 - .5) + V(0, (y0 + y1 - 6) / 2, 0), (1.5, y1 - y0 - 6, 1.5), L.R)
    n = int((y1 - y0 - 14) / 5)
    for k in range(n):
        y = y0 + 8 + k * 5
        for q in (-1, 0, 1):
            for sg in (-1, 1): M.box('glass_dark', c + L.d * (d / 2 + .02) * sg + L.r * q * w * .22 + V(0, y, 0), (.9, 2.8, .1), L.R); M.box('glass_dark', c + L.r * (w / 2 + .02) * sg + L.d * q * d * .22 + V(0, y, 0), (.1, 2.8, .9), L.R)

def tyne():
    M = Mesh(); g = 'tyne_green'; L = Line3((-393.4, -15.0), (-188.6, 331.6)); ax = LineString([(L.p(0, 0)[0], L.p(0, 0)[2]), (L.p(L.L, 0)[0], L.p(L.L, 0)[2])]); w = ax.intersection(river); w = max(getattr(w, 'geoms', [w]), key=lambda q: q.length)
    s0, s1 = sorted(ax.project(Point(c)) for c in (w.coords[0], w.coords[-1])); m = (s0 + s1) / 2; hs = 81.; print('river span', round(s1 - s0, 1)); D = 27.6; hw = 7.3; N = 28
    lo = lambda t: 4.5 + 45.5 * (1 - t * t); hi = lambda t: lo(t) + 6.2 + 5.5 * abs(t) ** 2.2
    T = np.linspace(-1, 1, N + 1); S_ = m + T * hs
    for o in (-hw, hw):
        for i in range(N):
            a, b, c, d = L.p(S_[i], lo(T[i]), o), L.p(S_[i + 1], lo(T[i + 1]), o), L.p(S_[i], hi(T[i]), o), L.p(S_[i + 1], hi(T[i + 1]), o)
            M.bar(g, a, b, .85, 1.0); M.bar(g, c, d, .8, .9); M.bar(g, a, c, .42, .5)
            M.bar(g, *((c, b) if T[i] < -1e-6 else (a, d)), .38, .45)
            for q in (.33, .66): M.bar(g, a + (c - a) * q + (b - a) * .0, b + (d - b) * q, .12) if i % 2 == 0 and abs(T[i]) > .7 else None
        M.bar(g, L.p(S_[N], lo(1), o), L.p(S_[N], hi(1), o), .5)
    for i in range(N + 1):       # bracing across the top, and the deck's hangers and posts
        y = lo(T[i]); yh = hi(T[i])
        if y > D + 6.5: M.bar(g, L.p(S_[i], y, -hw), L.p(S_[i], y, hw), .4, .6); M.bar(g, L.p(S_[i], yh, -hw), L.p(S_[i], yh, hw), .35, .45)
        if y > D + 6.5 and i < N and lo(T[i + 1]) > D + 6.5: M.bar(g, L.p(S_[i], yh, -hw), L.p(S_[i + 1], hi(T[i + 1]), hw), .22); M.bar(g, L.p(S_[i], yh, hw), L.p(S_[i + 1], hi(T[i + 1]), -hw), .22); M.bar(g, L.p(S_[i], y, -hw), L.p(S_[i + 1], lo(T[i + 1]), hw), .22); M.bar(g, L.p(S_[i], y, hw), L.p(S_[i + 1], lo(T[i + 1]), -hw), .22)
        for o in (-hw, hw):
            if y > D + 1: M.bar(g, L.p(S_[i], y, o), L.p(S_[i], D, o), .3)
            elif yh < D - 1: M.bar(g, L.p(S_[i], yh, o), L.p(S_[i], D - 1, o), .5); 
        if y < D: M.bar(g, L.p(S_[i], y, -hw), L.p(S_[i], y, hw), .4)
        M.bar(g, L.p(S_[i], D - 1.1, -8.4), L.p(S_[i], D - 1.1, 8.4), .5, 1.3)
    def deck(a, b):
        n = max(1, int((b - a) / 10))
        for i in range(n):
            u, v = a + (b - a) * i / n, a + (b - a) * (i + 1) / n; c = L.p((u + v) / 2, D - .25); M.box('asphalt', c, (11.4, .5, v - u), L.R); 
            for sg in (-1, 1): M.box('paving', c + L.r * sg * 7.1 + V(0, .1, 0), (2.8, .5, v - u), L.R); M.box(g, c + L.r * sg * 8.55 + V(0, -.75, 0), (.25, 2.2, v - u), L.R); M.box(g, c + L.r * sg * 6.4 + V(0, -.8, 0), (.4, 1.5, v - u), L.R)
            k = int((v - u) / .32)
            for sg in (-1, 1):
                for q in range(k + 1): z = u + (v - u) * q / k; M.bar(g, L.p(z, D + .3, 8.5 * sg), L.p(z, D + 1.45, 8.5 * sg), .035) if q % 5 else M.bar(g, L.p(z, D + .3, 8.5 * sg), L.p(z, D + 1.6, 8.5 * sg), .1)
                M.bar(g, L.p(u, D + 1.48, 8.5 * sg), L.p(v, D + 1.48, 8.5 * sg), .1); M.bar(g, L.p(u, D + .42, 8.5 * sg), L.p(v, D + .42, 8.5 * sg), .06)
    deck(-14, L.L + 70)
    for s in np.arange(m - hs, m + hs, 27.):      # deck lamps
        for sg in (-1, 1): M.bar('iron', L.p(s, D, 6 * sg), L.p(s, D + 7, 6 * sg), .14); M.box('lamp', L.p(s, D + 7, 5.4 * sg), (1.0, .12, .3), L.R)
    for e in (-1, 1):
        for o in (-1, 1): tower(M, L, m + e * (hs + (13.5 if e < 0 else 9.5)), o * 14.2, 2.5, 41.5, 11, 13)
        c = L.p(m + e * (hs + 9.5), 0); M.box('sandstone_pale', c + V(0, 13, 0), (18, 23, 6), L.R); M.box('sandstone_pale', L.p(m + e * (hs + 2), 3.4), (22, 5, 5), L.R)
    for a, b in ((-8, m - hs - 16), (m + hs + 16, L.L + 60)):      # approach spans on steel columns
        for s in np.arange(a + 8, b, 17.):
            y = H(*L.p(s, 0)[[0, 2]])
            if y > D - 5: continue
            for o in (-6, 6): M.box('sandstone_pale', L.p(s, y + .6, o), (2, 1.8, 2), L.R); M.bar(g, L.p(s, y, o), L.p(s, D - 1.4, o), 1.0)
            M.bar(g, L.p(s, D - 1.8, -8), L.p(s, D - 1.8, 8), .8, 1.3)
        for o in (-6, -2, 2, 6): M.bar(g, L.p(a, D - 1.3, o), L.p(b, D - 1.3, o), .45, 1.6)
    M.save('tyne_bridge', 90, False)

def millennium():
    M = Mesh(); w = 'steel_white'; A, B = V(99, 0, -62), V(139, 0, 34); N = 48; t = np.linspace(0, 1, N + 1); par = 4 * t * (1 - t); side = unit(np.cross(B - A, V(0, 1, 0)));  side = side if side[0] < 0 else -side
    arch = np.array([A + (B - A) * u + side * 17.5 * p + V(0, 4 + 46 * p, 0) for u, p in zip(t, par)])
    # The arch: a kite-shaped steel box, tapering to its ends.
    for i in range(N):
        a, b = arch[i], arch[i + 1]; k0, k1 = .8 + 1.5 * par[i], .8 + 1.5 * par[i + 1]; d = unit(b - a); n = unit(np.cross(d, side + V(0, .4, 0))); q = np.cross(n, d)
        P = [[a + n * .9 * k0, a + q * .75 * k0, a - n * .9 * k0, a - q * .75 * k0], [b + n * .9 * k1, b + q * .75 * k1, b - n * .9 * k1, b - q * .75 * k1]]
        for j in range(4): e = (j + 1) % 4; M.quad(w, P[0][j], P[0][e], P[1][e], P[1][j]); 
    path = np.array([A + (B - A) * u - side * 22 * p + V(0, 5.4 + 3.4 * p, 0) for u, p in zip(t, par)]); O = [unit(np.cross(unit(path[min(i + 1, N)] - path[max(i - 1, 0)]), V(0, 1, 0))) for i in range(N + 1)]; O = [o if o @ side > 0 else -o for o in O]
    X = lambda i, o, y=0: path[i] + O[i] * o + V(0, y, 0)     # o > 0 is towards the arch
    for i in range(N):
        j = i + 1
        def strip(mat, o0, y0, o1, y1):
            q = (X(i, o0, y0), X(j, o0, y0), X(j, o1, y1), X(i, o1, y1)); n = np.cross(q[1] - q[0], q[3] - q[0]); M.quad(mat, *(q if n[1] > 0 or (abs(n[1]) < .01 and n @ -side > 0) else q[::-1]))
            M.quad(mat, *((q if not (n[1] > 0 or (abs(n[1]) < .01 and n @ -side > 0)) else q[::-1])))
        strip('steel', 1.7, 0, 4.7, 0); strip('steel_white', 1.7, .32, 1.2, .32); strip('steel_white', 1.7, 0, 1.7, .32); strip('paving', 1.2, .32, -2.3, .32); strip(w, 4.7, 0, 3.0, -1.5); strip(w, 3.0, -1.5, -1.5, -1.1); strip(w, -1.5, -1.1, -2.5, .3)
        for o, y in ((1.5, .32), (4.6, 0), (-2.2, .32)): M.bar('steel', X(i, o, y), X(i, o, y + 1.15), .05); M.bar('steel', X(i, o, y + 1.15), X(j, o, y + 1.15), .06); [M.bar('steel', X(i, o, y + k), X(j, o, y + k), .018) for k in (.25, .47, .69, .91)]
        if i % 2 == 0: M.box('sign_white', X(i, 1.62, .18), (.25, .1, .25))
        if 3 <= i <= N - 3 and i % 5 != 9 and (i - 3) % 2 == 0: M.tube('steel', [X(i, 4.7, 0), arch[int(round(N / 2 + (i - N / 2) * .86))]], .045, 5, False)
    for c, sg in ((A, -1), (B, 1)):     # the glass-sided halls at each end
        d = unit(B - A) * sg; M.box('concrete_pale', c + V(0, 1.6, 0) + d * 2, (13, 5.4, 9), [side, V(0, 1, 0), d]); M.tube('steel', [c + V(0, 4.6, 0) - side * 7, c + V(0, 4.6, 0) + side * 5], 1.1, 14); M.box('concrete_pale', c + V(0, 4.9, 0) + d * 8 - side * 4, (7, .9, 14), [side, V(0, 1, 0), d])
        o = c + d * 5 - side * 4 + V(0, 5.35, 0); M.box('glass_dark', o + V(0, .8, 0) + side * 6, (4, 2.4, 6), [side, V(0, 1, 0), d])
    M.save('millennium_bridge', 90, False)

def swing():
    M = Mesh(); L = Line3((-436, 125), (-331, 296)); w = 'steel_white'; D = 7.2; m = L.L / 2 - 2; hs = 43; hw = 7.2
    for i in range(24):
        a, b = L.L * i / 24 - 2, L.L * (i + 1) / 24; c = L.p((a + b) / 2, D - .3); M.box('asphalt', c, (8, .6, b - a), L.R); 
        for sg in (-1, 1): M.box('paving', c + L.r * sg * 5.7 + V(0, .1, 0), (3.2, .6, b - a), L.R)
    f = lambda t: 1.6 + 5.6 * (1 - abs(t) ** 1.7)
    for o in (-hw, hw):
        N = 20
        for i in range(N):
            t0, t1 = -1 + 2 * i / N, -1 + 2 * (i + 1) / N; a, b = m + t0 * hs, m + t1 * hs; M.bar(w, L.p(a, D + f(t0), o), L.p(b, D + f(t1), o), .5, .6); M.bar('paint_blue', L.p(a, D - .3, o), L.p(b, D - .3, o), .5, 1.0); M.bar(w, L.p(a, D, o), L.p(a, D + f(t0), o), .3); M.bar(w, L.p(a, D, o), L.p(b, D + f(t1), o), .16); M.bar(w, L.p(a, D + f(t0), o), L.p(b, D, o), .16)
        for a, b in ((-2, m - hs), (m + hs, L.L)): M.bar(w, L.p(a, D + 1.2, o), L.p(b, D + 1.2, o), .15); M.bar('paint_blue', L.p(a, D - .4, o), L.p(b, D - .4, o), .5, 1.2); [M.bar(w, L.p(s, D, o), L.p(s, D + 1.2, o), .08) for s in np.arange(a, b, .8)]
    for s in (-3, 3):
        for o in (-hw, hw): M.bar(w, L.p(m + s, D, o), L.p(m + s, D + 9.5, o * .45), .4)
    M.box('timber', L.p(m, D + 9.6), (8, .3, 8), L.R); c = L.p(m, D + 9.7); M.cyl('render_white', c, 2.2, 3.2, 12); M.cyl('glass_dark', c + V(0, 1.2, 0), 2.24, 1.4, 12); M.cyl('zinc_dark', c + V(0, 3.2, 0), 2.7, 1.5, 12, .5); M.cyl('steel_white', c + V(0, 4.6, 0), .06, 3, 6)
    M.cyl('quaywall', L.p(m, -3), 7.5, D + 2.0, 24)
    for s in (m - hs - 2, m + hs + 2): M.box('quaywall', L.p(s, 1.7), (17, 9.6, 5), L.R)
    M.box('timber_grey', L.p(m, 1.7, 0) , (74, 1.2, 5), L.R)
    M.save('swing_bridge', 90, False)

def high_level():
    M = Mesh(); L = Line3((-574.5, 111), (-322.8, 444.7)); g = 'zinc'; lo, up = 25.5, 34.5; s0, s1 = 18., L.L - 25; n = 6; sp = (s1 - s0) / n
    M.box('zinc_dark', L.p(L.L / 2 - 40, lo - .5), (13.5, 1.1, L.L + 80), L.R); M.box('zinc_dark', L.p(L.L / 2 - 40, up), (13.5, 1.6, L.L + 80), L.R)
    for i in range(n):
        a = s0 + i * sp
        for o in (-6.2, -3.1, 3.1, 6.2):
            q = [L.p(a + sp * t, lo + 5 * 4 * t * (1 - t) * 1.65, o) for t in np.linspace(0, 1, 15)]
            for u, v in zip(q, q[1:]): M.bar(g, u, v, .5, .8)
            for k in range(1, 14): t = k / 14; M.bar(g, L.p(a + sp * t, lo, o), L.p(a + sp * t, up, o), .22)
    for i in range(n + 1): M.box('sandstone_old', L.p(s0 + i * sp, (lo - 5) / 2 - .5), (15, lo + 4, 4.6), L.R); M.box('sandstone_old', L.p(s0 + i * sp, (lo + up) / 2), (14, up - lo, 2.4), L.R)
    M.save('high_level_bridge', 90, False)

if __name__ == '__main__': tyne(); millennium(); swing(); high_level()
