"""
Modelling kit for the military vehicles (public/models/army/*.bin, drawn by
src/strike/army.ts). Every vehicle is a Python function that puts shapes
together; it's run three times, once for each level of detail, and the shapes
leave out what's too small to see from that far.

Coordinates: metres, front towards -Z, +X right, y up from the ground.
Needs numpy, scipy, shapely, fonttools, trimesh and embreex.
"""
import json, math, os, sys
from contextlib import contextmanager
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'public', 'models', 'army')

# ---- What things are made of (the same order as MADE_OF in src/strike/army.ts)
MATS = ('paint paint2 steel gunmetal rubber glass clear canvas gap lamp tail amber wood strap white yellow black red rim brass '
        'seat inside dials chrome burnt net radar missile convoy orange pack screen hose').split()
globals().update({m.upper(): i for i, m in enumerate(MATS)})

LV = 0            # level of detail being built: 0 near, 1 middle, 2 far
MODEL = None      # the model being built
_M = [np.eye(4)]  # transforms
_hub = 0          # which moving hub what's being added belongs to


class Piece:
    def __init__(self):
        self.P, self.N, self.F, self.mat, self.edge, self.hub, self.extra = [], [], [], [], [], [], []
        self.n = 0

    def done(self):
        if not self.n:
            return None
        return dict(P=np.concatenate(self.P), N=np.concatenate(self.N), F=np.concatenate(self.F), mat=np.concatenate(self.mat),
                    edge=np.concatenate(self.edge), hub=np.concatenate(self.hub))


class Model:
    def __init__(self):
        self.pieces = {}
        self.cur = 'hull'
        self.hubs = [[0, 0, 0, 0]]     # x, y, z, kind (0 still, 1 rolls, 2 rolls and steers, 5 recoils)
        self.places = []               # wheels: piece, x, y, z, kind, flip
        self.tracks = []               # piece, x, links [[y, z, angle]...]
        self.sooty = []                # points things are blackened round, with a radius
        self.muddy = []                # wheels' middles, with a radius
        self.info = {}

    def piece(self):
        return self.pieces.setdefault(self.cur, Piece())


@contextmanager
def part(name):
    """Put what's inside into another piece (turret, wheel, ramp...)."""
    old, MODEL.cur = MODEL.cur, name
    try:
        yield
    finally:
        MODEL.cur = old


@contextmanager
def hub(x, y, z, kind):
    """What's inside moves about this point (kind 5: a gun barrel that elevates and recoils)."""
    global _hub
    old = _hub
    MODEL.hubs.append([x, y, z, kind])
    _hub = len(MODEL.hubs) - 1
    try:
        yield
    finally:
        _hub = old


def rot(rx=0, ry=0, rz=0):
    """Degrees: about x, then y, then z of the parent."""
    a, b, c = np.radians([rx, ry, rz])
    X = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    Y = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    Z = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return Z @ Y @ X


@contextmanager
def at(x=0, y=0, z=0, rx=0, ry=0, rz=0, s=1.0, m=None):
    T = np.eye(4)
    T[:3, :3] = (m if m is not None else rot(rx, ry, rz)) * s
    T[:3, 3] = [x, y, z]
    _M.append(_M[-1] @ T)
    try:
        yield
    finally:
        _M.pop()


@contextmanager
def mirror():
    T = np.diag([-1.0, 1, 1, 1])
    _M.append(_M[-1] @ T)
    try:
        yield
    finally:
        _M.pop()


def sym(fn):
    """Both sides."""
    fn(1)
    with mirror():
        fn(-1)


def both():
    """for s in both(): the second time round everything's mirrored left to right."""
    yield 1
    _M.append(_M[-1] @ np.diag([-1.0, 1, 1, 1]))
    yield -1
    _M.pop()


def emit(P, N, F, mat, edge=0.0):
    P = np.asarray(P, float).reshape(-1, 3)
    F = np.asarray(F, int).reshape(-1, 3)
    if not len(F):
        return
    M = _M[-1]
    A = M[:3, :3]
    N = np.asarray(N, float).reshape(-1, 3) @ np.linalg.inv(A)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    P = P @ A.T + M[:3, 3]
    if np.linalg.det(A) < 0:
        F = F[:, ::-1]
    c = MODEL.piece()
    c.P.append(P); c.N.append(N); c.F.append(F + c.n)
    c.mat.append(np.full(len(P), mat)); c.edge.append(np.broadcast_to(np.asarray(edge, float), (len(P),)).copy())
    c.hub.append(np.full(len(P), _hub))
    c.n += len(P)


def big(*d):
    """Is something this big worth having at this level?"""
    m = max(d)
    return m >= (0, 0.13, 0.42)[LV] * MODEL.info.get('fine', 1)    # ('fine': a little vehicle keeps its little parts)


# ---- Flat polygons -------------------------------------------------------

def ears(p):
    """Triangles of a simple polygon (2-D points, anticlockwise)."""
    n = len(p)
    if n == 3:
        return [[0, 1, 2]]
    idx = list(range(n))
    out = []
    cross = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    guard = 0
    while len(idx) > 3 and guard < 4000:
        guard += 1
        best = None
        for k in range(len(idx)):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = p[i], p[j], p[l]
            area = cross(a, b, c)
            if area <= 1e-12:
                continue
            if any(cross(a, b, p[q]) > -1e-12 and cross(b, c, p[q]) > -1e-12 and cross(c, a, p[q]) > -1e-12 for q in idx if q not in (i, j, l)):
                continue
            e = [math.dist(a, b), math.dist(b, c), math.dist(c, a)]
            score = area / max(max(e) ** 2, 1e-12)
            if best is None or score > best[0]:
                best = (score, k)
        if best is None:
            # Nothing but slivers left: cut the flattest off.
            best = (0, min(range(len(idx)), key=lambda k: abs(cross(p[idx[k - 1]], p[idx[k]], p[idx[(k + 1) % len(idx)]]))))
        k = best[1]
        out.append([idx[k - 1], idx[k], idx[(k + 1) % len(idx)]])
        idx.pop(k)
    out.append(idx)
    return out


def _tri(P, n):
    """Triangles of a 3-D polygon facing n."""
    P = np.asarray(P)
    if len(P) == 3:
        return [[0, 1, 2]]
    a = np.cross(n, [1, 0, 0] if abs(n[0]) < .8 else [0, 1, 0]); a /= np.linalg.norm(a)
    b = np.cross(n, a)
    return ears([(float(q @ a), float(q @ b)) for q in P])


def newell(P):
    Q = np.roll(P, -1, 0)
    return np.array([((P[:, 1] - Q[:, 1]) * (P[:, 2] + Q[:, 2])).sum(), ((P[:, 2] - Q[:, 2]) * (P[:, 0] + Q[:, 0])).sum(), ((P[:, 0] - Q[:, 0]) * (P[:, 1] + Q[:, 1])).sum()])


SOFT = math.cos(math.radians(24))


def solid(V, faces, mat, b=.012, soft=SOFT, wear=1.0, skip=()):
    """
    A closed solid with its hard edges bevelled by b (m); edges flatter than
    `soft` (a cosine) are smoothed over instead. Faces: loops of indices.
    skip: faces to leave out (hidden ones).
    """
    V = np.asarray(V, float)
    faces = [list(f) for f in faces]
    dims = V.max(0) - V.min(0)
    if not big(*dims):
        return
    vol = 0.0
    for f in faces:
        for i in range(1, len(f) - 1):
            vol += V[f[0]] @ np.cross(V[f[i]], V[f[i + 1]])
    if vol < 0:
        faces = [f[::-1] for f in faces]
    if LV == 2 or (LV == 1 and max(dims) < .5):
        b = 0
    if LV == 1:
        b = b * 1.0 if b >= .012 else 0
    FN = []
    for f in faces:
        n = newell(V[f]); l = np.linalg.norm(n)
        FN.append(n / l if l > 1e-12 else np.array([0, 1.0, 0]))
    edge_of = {}
    for k, f in enumerate(faces):
        for i in range(len(f)):
            edge_of[(f[i], f[(i + 1) % len(f)])] = (k, i)
    # Is the edge after corner i of face k soft?
    softE = []
    for k, f in enumerate(faces):
        s = []
        for i in range(len(f)):
            o = edge_of.get((f[(i + 1) % len(f)], f[i]))
            s.append(o is None or FN[k] @ FN[o[0]] > soft)
        softE.append(s)
    # Each face's own corners, drawn in from its hard edges, and their normals.
    C, CN = [], []
    for k, f in enumerate(faces):
        n = FN[k]; m = len(f)
        pts, nor = [], []
        for i in range(m):
            v = V[f[i]]; pv = V[f[i - 1]]; nx = V[f[(i + 1) % m]]
            e1 = v - pv; e2 = nx - v
            l1, l2 = np.linalg.norm(e1), np.linalg.norm(e2)
            e1 = e1 / max(l1, 1e-9); e2 = e2 / max(l2, 1e-9)
            d1 = 0 if softE[k][i - 1] else min(b, l2 * .4)
            d2 = 0 if softE[k][i] else min(b, l1 * .4)
            n1, n2 = np.cross(n, e1), np.cross(n, e2)
            c = n1 @ n2
            if c > .999 or abs(1 - c * c) < 1e-6:
                p = v + n1 * max(d1, d2)
            else:
                x = (d1 - d2 * c) / (1 - c * c); y = (d2 - d1 * c) / (1 - c * c)
                p = v + n1 * x + n2 * y
            pts.append(p)
            # Smooth over soft edges round this corner.
            acc = n.copy(); seen = {k}
            for way in (0, 1):
                kk, ii = k, i
                for _ in range(12):
                    if way == 0:   # across the edge arriving at the corner
                        if softE[kk][ii - 1] is not True and not softE[kk][ii - 1]: break
                        g = faces[kk]; o = edge_of.get((g[ii], g[ii - 1]))
                        if o is None or o[0] in seen: break
                        kk, ii = o[0], o[1]
                    else:
                        if not softE[kk][ii]: break
                        g = faces[kk]; o = edge_of.get((g[(ii + 1) % len(g)], g[ii]))
                        if o is None or o[0] in seen: break
                        kk, ii = o[0], (o[1] + 1) % len(faces[o[0]])
                    seen.add(kk); acc = acc + FN[kk]
            nor.append(acc / max(np.linalg.norm(acc), 1e-9))
        C.append(np.array(pts)); CN.append(np.array(nor))
    for k, f in enumerate(faces):
        if k in skip: continue
        emit(C[k], CN[k], _tri(C[k], FN[k]), mat)
    if not b:
        return
    P, N, T = [], [], []
    for (i, j), (k, a) in edge_of.items():
        if i > j or k in skip: continue
        o = edge_of.get((j, i))
        if o is None or softE[k][a] or o[0] in skip: continue
        k2, a2 = o
        m, m2 = len(faces[k]), len(faces[k2])
        q = [C[k][a], C[k2][(a2 + 1) % m2], C[k2][a2], C[k][(a + 1) % m]]
        r = [CN[k][a], CN[k2][(a2 + 1) % m2], CN[k2][a2], CN[k][(a + 1) % m]]
        n0 = len(P); P += q; N += r; T += [[n0, n0 + 1, n0 + 2], [n0, n0 + 2, n0 + 3]]
    # The corners, where three or more bevels meet.
    if LV == 0:
        corner = {}
        for k, f in enumerate(faces):
            for i in range(len(f)): corner.setdefault(f[i], []).append((k, i))
        for v, cs in corner.items():
            if len(cs) < 3 or any(k in skip for k, _ in cs): continue
            loop = [cs[0]]
            for _ in range(len(cs) - 1):
                k, i = loop[-1]; g = faces[k]
                o = edge_of.get((g[i], g[i - 1]))
                if o is None: break
                loop.append(o)
            if len(loop) != len(cs): continue
            n0 = len(P); m = len(loop)
            P += [C[k][i] for k, i in loop]; N += [CN[k][i] for k, i in loop]
            T += [[n0, n0 + q + 1, n0 + q] for q in range(1, m - 1)]
    if T:
        P, N, T = np.array(P), np.array(N), np.array(T)
        # Which way round: with the normals.
        fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        bad = (fn * (N[T[:, 0]] + N[T[:, 1]] + N[T[:, 2]])).sum(1) < 0
        T[bad] = T[bad][:, ::-1]
        good = np.linalg.norm(fn, axis=1) > 1e-10
        emit(P, N, T[good], mat, wear)


def box(x, y, z, w, h, d, mat, b=.012, rx=0, ry=0, rz=0, top=None, wear=1.0):
    """A box about its middle; top=(sx, sz) draws its top face in or out."""
    if not big(w, h, d): return
    sx, sz = top or (1, 1)
    V = [[a * w / 2 * (sx if c > 0 else 1), c * h / 2, e * d / 2 * (sz if c > 0 else 1)] for a in (-1, 1) for c in (-1, 1) for e in (-1, 1)]
    F = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
    with at(x, y, z, rx, ry, rz):
        solid(V, F, mat, b, wear=wear)


def hull(pts, mat, b=.015, soft=SOFT, wear=1.0):
    """The convex shape round some points."""
    from scipy.spatial import ConvexHull
    pts = np.asarray(pts, float)
    if not big(*(pts.max(0) - pts.min(0))): return
    H = ConvexHull(pts, qhull_options='Qt')
    groups = []
    for s, e in zip(H.simplices, H.equations):
        for g in groups:
            if g[0] @ e[:3] > .99995 and abs(g[1] - e[3]) < 2e-3: g[2].update(s); break
        else: groups.append([e[:3], e[3], set(s)])
    F = []
    for n, _, s in groups:
        s = list(s); c = pts[s].mean(0)
        a = np.cross(n, [1, 0, 0] if abs(n[0]) < .8 else [0, 1, 0]); a /= np.linalg.norm(a); bb = np.cross(n, a)
        F.append(sorted(s, key=lambda i: math.atan2((pts[i] - c) @ bb, (pts[i] - c) @ a)))
    solid(pts, F, mat, b, soft, wear)


def prism(poly, axis, a, c, mat, b=.012, soft=SOFT, inset=0, wear=1.0, skip=()):
    """
    A flat outline pushed along an axis from a to c. The outline is (z, y) for
    'x', (x, z) for 'y' and (x, y) for 'z'. inset: the far end drawn in (m).
    """
    p = np.asarray(poly, float)
    ar = (p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]).sum()
    if ar < 0: p = p[::-1]
    n = len(p)
    q = p
    if inset:
        cc = (p.max(0) + p.min(0)) / 2; h = (p.max(0) - p.min(0)) / 2
        q = cc + (p - cc) * (1 - inset / h)
    put = {'x': lambda u, t: [t, u[1], u[0]], 'y': lambda u, t: [u[0], t, u[1]], 'z': lambda u, t: [u[0], u[1], t]}[axis]
    V = [put(u, a) for u in p] + [put(u, c) for u in q]
    F = [list(range(n)), list(range(n, 2 * n))[::-1]] + [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)]
    solid(V, F, mat, b, soft, wear, skip)


def loft(rings, mat, b=.015, soft=SOFT, caps=True, wear=1.0):
    """Rings of points (the same number in each) skinned one to the next."""
    n = len(rings[0]); V = [p for r in rings for p in r]; F = []
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            F.append([k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i])
    if caps: F += [list(range(n))[::-1], list(range((len(rings) - 1) * n, len(rings) * n))]
    solid(V, F, mat, b, soft, wear)


# ---- Round things --------------------------------------------------------

def segs(n, r=1.0):
    k = (n, max(6, round(n * .55)), max(5, round(n * .34)))[LV]
    return k


def lathe(prof, mat, seg=20, axis='y', b=0.0, soft=.72, closed=False, mats=None, wear=1.0):
    """
    A profile [(radius, along)...] turned about an axis. Going from low to high
    along the axis gives an outside surface. b bevels its hard corners. mats:
    a material for each stretch of the profile.
    """
    p = [np.array(q, float) for q in prof]
    ext = max(2 * max(q[0] for q in p), max(q[1] for q in p) - min(q[1] for q in p))
    if not big(ext): return
    ms = list(mats) if mats else [mat] * (len(p) - 1)
    ed = [0.0] * (len(p) - 1)
    if b and LV < 2 and not (LV == 1 and ext < .5):
        q, m2, e2 = [p[0]], [], []
        for i in range(1, len(p) - 1):
            a, c = p[i] - p[i - 1], p[i + 1] - p[i]
            la, lc = np.linalg.norm(a), np.linalg.norm(c)
            if la < 1e-6 or lc < 1e-6 or (a @ c) / (la * lc) > soft:
                m2.append(ms[i - 1]); e2.append(0.0); q.append(p[i]); continue
            d = min(b, la * .4, lc * .4)
            q += [p[i] - a / la * d, p[i] + c / lc * d]; m2 += [ms[i - 1], ms[i - 1]]; e2 += [0.0, wear]
        q.append(p[-1]); m2.append(ms[-1]); e2.append(0.0)
        p, ms, ed = q, m2, e2
    n = segs(seg)
    th = np.arange(n) / n * 2 * math.pi
    cs, sn = np.cos(th), np.sin(th)
    def ring(r, h):
        if axis == 'y': return np.stack([r * cs, np.full(n, h), -r * sn], 1)
        if axis == 'x': return np.stack([np.full(n, h), r * cs, r * sn], 1)
        return np.stack([r * cs, r * sn, np.full(n, h)], 1)
    k = len(p) - 1
    sn2 = []
    for i in range(k):
        d = p[i + 1] - p[i]; l = max(np.linalg.norm(d), 1e-9)
        sn2.append(np.array([d[1], -d[0]]) / l)
    for i in range(k):
        if np.linalg.norm(p[i + 1] - p[i]) < 1e-7: continue
        def nn(j):
            """The normal at end j of this stretch."""
            o = i - 1 if j == i else i + 1
            if closed: o %= k
            if ed[i] and 0 <= o < k: return sn2[o]
            if 0 <= o < k and not ed[o] and sn2[i] @ sn2[o] > soft: v = sn2[i] + sn2[o]; return v / np.linalg.norm(v)
            return sn2[i]
        a, c = nn(i), nn(i + 1)
        P = np.concatenate([ring(*p[i]), ring(*p[i + 1])])
        N = np.concatenate([ring(a[0], a[1]), ring(c[0], c[1])])
        T = []
        for j in range(n):
            l = (j + 1) % n
            if p[i][0] > 1e-6: T.append([j, l, n + l])
            if p[i + 1][0] > 1e-6: T.append([j, n + l, n + j])
        emit(P, N, T, ms[i], ed[i])


def frame_to(d):
    """A rotation taking +y to d."""
    d = np.asarray(d, float); d = d / np.linalg.norm(d)
    a = np.cross(d, [0, 0, 1] if abs(d[2]) < .9 else [1, 0, 0]); a /= np.linalg.norm(a)
    return np.stack([a, d, np.cross(a, d)], 1)


def rod(p0, p1, r, mat, seg=12, r1=None, b=0.004, caps=True, wear=1.0):
    """A round bar from p0 to p1."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    L = np.linalg.norm(p1 - p0); r1 = r if r1 is None else r1
    if not big(L, 2 * r) or (LV == 2 and max(r, r1) < .03) or (LV == 1 and max(r, r1) < .008): return
    pr = [(r, 0), (r1, L)]
    if caps: pr = [(0, 0)] + pr + [(0, L)]
    with at(*p0, m=frame_to(p1 - p0)):
        lathe(pr, mat, seg, 'y', b if r > .01 else 0, wear=wear)


def tube(pts, r, mat, seg=8, closed=False, round_=0.0, wear=0.3):
    """A bent bar or cable through some points; round_ rounds its corners off (m)."""
    P = [np.asarray(p, float) for p in pts]
    L = max(np.ptp(np.array(P), 0))
    if not big(L) or (LV == 2 and r < .03) or (LV == 1 and r < .0072): return
    if round_ and LV < 2:
        Q = [] if closed else [P[0]]
        m = len(P)
        for i in range(m if closed else 1, (m if closed else m - 1)) if not closed else range(m):
            a, v, c = P[i - 1], P[i], P[(i + 1) % m]
            la, lc = np.linalg.norm(a - v), np.linalg.norm(c - v)
            d = min(round_, la * .45, lc * .45)
            s, e = v + (a - v) / la * d, v + (c - v) / lc * d
            for t in ([0, .33, .67, 1] if LV == 0 else [0, 1]): Q.append((1 - t) ** 2 * s + 2 * t * (1 - t) * v + t * t * e)
        if not closed: Q.append(P[-1])
        P = Q
    n = (seg, max(4, seg // 2), 4)[LV]; m = len(P)
    P = np.array(P)
    D = np.zeros_like(P)
    for i in range(m):
        a = P[i] - P[i - 1] if i or closed else P[1] - P[0]
        c = P[(i + 1) % m] - P[i] if i < m - 1 or closed else P[-1] - P[-2]
        d = a / max(np.linalg.norm(a), 1e-9) + c / max(np.linalg.norm(c), 1e-9); D[i] = d / max(np.linalg.norm(d), 1e-9)
    u = np.cross(D[0], [0, 1, 0] if abs(D[0][1]) < .9 else [1, 0, 0]); u /= np.linalg.norm(u)
    R, N = [], []
    for i in range(m):
        u = u - D[i] * (u @ D[i]); u /= np.linalg.norm(u); w = np.cross(D[i], u)
        for j in range(n):
            t = j / n * 2 * math.pi; o = u * math.cos(t) + w * math.sin(t)
            R.append(P[i] + o * r); N.append(o)
    T = []
    for i in range(m if closed else m - 1):
        k = (i + 1) % m
        for j in range(n):
            l = (j + 1) % n
            T += [[i * n + j, i * n + l, k * n + l], [i * n + j, k * n + l, k * n + j]]
    emit(R, N, T, mat, wear * .5)
    if not closed and LV == 0:
        for i, s in ((0, -1), (m - 1, 1)):
            ring = np.array(R[i * n:(i + 1) * n])
            emit(np.vstack([ring, P[i]]), np.tile(D[i] * s, (n + 1, 1)), [[n, (j + (s < 0)) % n, (j + (s > 0)) % n] for j in range(n)], mat)


def bolt(p, n, r=.014, h=.009, mat=STEEL):
    """A bolt head at p standing out along n."""
    if LV: return
    with at(*p, m=frame_to(n)):
        k = 6; th = np.arange(k) / k * 2 * math.pi
        a = np.stack([r * np.cos(th), np.zeros(k), -r * np.sin(th)], 1); c = a * [.82, 1, .82] + [0, h, 0]
        N = a / r + [0, .6, 0]
        emit(np.vstack([a, c]), np.vstack([N, N + [0, .8, 0]]), [[j, (j + 1) % k, k + (j + 1) % k] for j in range(k)] + [[j, k + (j + 1) % k, k + j] for j in range(k)] + [[k, k + j, k + j + 1] for j in range(1, k - 1)], mat, .35)


def bolts(p0, p1, n, nor, r=.014, mat=PAINT, ends=True):
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    for i in range(n):
        t = i / max(1, n - 1) if ends else (i + .5) / n
        bolt(p0 + (p1 - p0) * t, nor, r, mat=mat)


def weld(pts, mat=PAINT, r=.009):
    """A weld bead."""
    if LV == 0: tube(pts, r, mat, 5, wear=.2)


def sheet(fn, nu, nv, mat, double=False, wear=0.0):
    """A smooth surface: fn(u, v) for u, v in 0..1 gives its points."""
    k = (1, .5, .25)[LV]; nu, nv = max(1, round(nu * k)), max(1, round(nv * k))
    U = np.array([[fn(i / nu, j / nv) for j in range(nv + 1)] for i in range(nu + 1)], float)
    if not big(*np.ptp(U.reshape(-1, 3), 0)): return
    du, dv = np.gradient(U, axis=0), np.gradient(U, axis=1)
    N = np.cross(du, dv); N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    ix = lambda i, j: i * (nv + 1) + j
    T = [t for i in range(nu) for j in range(nv) for t in ([ix(i, j), ix(i + 1, j), ix(i + 1, j + 1)], [ix(i, j), ix(i + 1, j + 1), ix(i, j + 1)])]
    emit(U.reshape(-1, 3), N.reshape(-1, 3), T, mat, wear)
    if double: emit(U.reshape(-1, 3), -N.reshape(-1, 3), np.array(T)[:, ::-1], mat, wear)


def flat(poly, mat, lift=.002, x=0, y=0, z=0, rx=0, ry=0, rz=0):
    """Something painted on: a flat outline (x right, y up) facing +z of its own frame."""
    p = np.asarray(poly, float)
    if not big(*np.ptp(p, 0)): return
    if (p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]).sum() < 0: p = p[::-1]
    with at(x, y, z, rx, ry, rz):
        emit(np.column_stack([p, np.full(len(p), lift)]), np.tile([0, 0, 1.0], (len(p), 1)), ears([tuple(q) for q in p]), mat)


_font = {}


def glyph(ch):
    """A stencilled letter: shapely shape, 1 high; and how far on the next one goes."""
    if ch in _font: return _font[ch]
    from fontTools.ttLib import TTFont
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    from shapely.geometry import Polygon, box as sbox
    from shapely.ops import unary_union
    if '_' not in _font: _font['_'] = TTFont(os.path.join(HERE, 'archivo.ttf'))
    f = _font['_']; gs = f.getGlyphSet(); name = f.getBestCmap().get(ord(ch)); cap = f['OS/2'].sCapHeight or 700
    if ch == ' ': _font[ch] = (None, .32); return _font[ch]
    pen = DecomposingRecordingPen(gs); gs[name].draw(pen)
    loops, cur = [], []
    for op, a in pen.value:
        if op == 'moveTo': cur = [a[0]]
        elif op == 'lineTo': cur.append(a[0])
        elif op in ('qCurveTo', 'curveTo'):
            pts = [cur[-1], *a]
            if op == 'qCurveTo':
                off = list(a[:-1]); on = [cur[-1]]; segs_ = []
                for i, q in enumerate(off):
                    e = a[-1] if i == len(off) - 1 else ((q[0] + off[i + 1][0]) / 2, (q[1] + off[i + 1][1]) / 2)
                    segs_.append((on[-1], q, e)); on.append(e)
                for s, q, e in segs_:
                    for t in (.5, 1): cur.append(((1 - t) ** 2 * s[0] + 2 * t * (1 - t) * q[0] + t * t * e[0], (1 - t) ** 2 * s[1] + 2 * t * (1 - t) * q[1] + t * t * e[1]))
            else:
                s, c1, c2, e = pts
                for t in (.33, .67, 1): cur.append(tuple((1 - t) ** 3 * s[i] + 3 * t * (1 - t) ** 2 * c1[i] + 3 * t * t * (1 - t) * c2[i] + t ** 3 * e[i] for i in (0, 1)))
        elif op in ('closePath', 'endPath'): loops.append(cur)
    shp = None
    for l in loops:
        g = Polygon([(x / cap, y / cap) for x, y in l]).buffer(0)
        shp = g if shp is None else shp.symmetric_difference(g)
    x0, y0, x1, y1 = shp.bounds; m = (x0 + x1) / 2
    if ch in '04689ABDOPQR&' or ch in 'CGSJU3':
        shp = shp.difference(sbox(m - .035, -1, m + .035, 2))
    _font[ch] = (shp, f['hmtx'][name][0] / cap)
    return _font[ch]


def text(s, h, mat, x=0, y=0, z=0, rx=0, ry=0, rz=0, lift=.002, align=.5):
    """Stencilled lettering h (m) high, its middle at the point, facing +z of its own frame."""
    if LV == 2 or (LV == 1 and h < .14): return
    from shapely import constrained_delaunay_triangles
    adv = [glyph(c) for c in s]; W = sum(a[1] for a in adv); u = -W * align
    P, T = [], []
    for g, a in adv:
        if g is not None:
            for t in constrained_delaunay_triangles(g).geoms:
                q = np.array(t.exterior.coords)[:3]
                if (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) < (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]): q = q[::-1]
                n0 = len(P); P += [[(u + a_) * h, (b_ - .5) * h, lift] for a_, b_ in q]; T.append([n0, n0 + 1, n0 + 2])
        u += a
    with at(x, y, z, rx, ry, rz): emit(P, np.tile([0, 0, 1.0], (len(P), 1)), T, mat)


# ---- Wheels and tracks ----------------------------------------------------

def wheel(name, r, w, rim, blocks=20, tread='block', nuts=8, hubcap='reduction', deep=.05, lugs=True, rimmat=RIM):
    """A wheel of radius r and width w about its own middle, its outer face towards +x."""
    with part(name):
        h = w / 2; t = .022 if r < .5 else .032
        c = r - t
        # Carcass: round shoulders, bulging walls, a bead at the rim.
        wall = [(rim * .985, -h * .74), (rim * 1.04, -h * .86), (rim + (c - rim) * .35, -h * .99), (rim + (c - rim) * .62, -h), (c * .955, -h * .93), (c * .99, -h * .8), (c, -h * .62)]
        prof = wall + [(c * 1.004, 0)] + [(a, -b) for a, b in wall[::-1]]
        lathe(prof[::1], RUBBER, 32, 'x', soft=.55)
        k = (blocks, 0, 0)[LV]
        for i in range(k):
            for s in (-1, 1):
                a = (i + (.25 if s > 0 else -.25)) / k * 360
                with at(rx=a):
                    with at(s * h * .47, c + t * .42, 0, ry=s * (-14 if tread == 'chevron' else 0)):
                        L = 2 * math.pi * r / k * (.56 if tread != 'chevron' else .42)
                        box(0, 0, 0, h * (.8 if tread != 'chevron' else .96), t * 1.15, L, RUBBER, .005, top=(.94, .84), wear=0)
                    # Shoulder lugs running down the wall.
                    if lugs: box(s * h * .9, c - t * 1.1, 0, h * .16, t * 3.6, 2 * math.pi * r / k * .42, RUBBER, .004, rz=-s * 16, wear=0)
        if LV == 1:
            for i in range(blocks // 2):
                with at(rx=i / (blocks // 2) * 360): box(0, c - t * .1, 0, w * .84, t * 1.7, 2 * math.pi * r / blocks, RUBBER, 0, wear=0)
        # Lettering ring and a scuff line on the outer wall.
        # Rim: flange, barrel and a dished disc, with vent holes and nuts.
        R = rim
        lathe([(R * .6, -h * .5), (R * .97, -h * .5), (R * 1.0, -h * .8), (R * .955, -h * .8), (R * .9, -h * .45)], rimmat, 28, 'x')
        lathe([(R * .9, h * .1), (R * .93, h * .55), (R * 1.0, h * .78), (R * 1.03, h * .8), (R * 1.035, h * .72)][::-1], rimmat, 28, 'x', b=.004)
        lathe([(R * .93, h * .3), (R * .9, h * .16), (R * .8, h * .12), (R * .62, h * (.12 + deep * 4)), (R * .5, h * (.12 + deep * 5)), (R * .4, h * (.12 + deep * 5)), (0, h * (.12 + deep * 5))], rimmat, 28, 'x', b=.004)
        face = h * (.12 + deep * 5)
        if LV == 0:
            for i in range(8):   # vent holes
                with at(rx=i / 8 * 360 + 22):
                    with at(h * (.12 + deep * 2) + .006, R * .715, 0, rz=-62 if deep > .03 else -80): lathe([(R * .075, .002), (0, .002)], GAP, 10, 'y')
            for i in range(nuts):
                a = i / nuts * 2 * math.pi
                bolt([face, R * .45 * math.cos(a), R * .45 * math.sin(a)], [1, 0, 0], R * .045, R * .06, STEEL)
        if hubcap == 'reduction':     # a geared hub standing proud
            lathe([(0, face + h * .42), (R * .16, face + h * .42), (R * .27, face + h * .3), (R * .3, face)][::-1], rimmat, 18, 'x', b=.006)
            if LV == 0:
                for i in range(6):
                    a = (i + .5) / 6 * 2 * math.pi; bolt([face + h * .36, R * .22 * math.cos(a), R * .22 * math.sin(a)], [1, 0, 0], R * .03, R * .03, STEEL)
                lathe([(R * .07, face + h * .42), (R * .07, face + h * .47), (0, face + h * .47)], STEEL, 8, 'x')
        else:
            lathe([(R * .2, face), (R * .2, face + h * .18), (R * .14, face + h * .26), (0, face + h * .26)], rimmat, 16, 'x', b=.005)
        # Brake drum behind.
        lathe([(R * .2, -h * .95), (R * .62, -h * .95), (R * .66, -h * .86), (R * .66, -h * .4)], GUNMETAL, 20, 'x')


def put_wheel(name, x, y, z, kind, r=None):
    """Stand a wheel at both sides: kind 1 rolls, 2 steers too."""
    for s in (1, -1):
        MODEL.places.append([name, s * x, y, z, kind, s < 0] + ([r] if r and kind == 3 else []))
    MODEL.muddy.append([x, y, z, (r or y) * 1.45])


def belt(circles):
    """The line a track takes round circles (z, y, r), in order: backwards along the ground, up, forwards along the top, down."""
    pts = []
    n = len(circles)
    def tangent(a, b):
        d = np.array(b[:2]) - np.array(a[:2]); L = np.hypot(*d); u = d / L
        c = (a[2] - b[2]) / L; s = math.sqrt(max(0, 1 - c * c))
        nrm = u * c + np.array([u[1], -u[0]]) * s
        return np.array(a[:2]) + nrm * a[2], np.array(b[:2]) + nrm * b[2], nrm
    T = [tangent(circles[i], circles[(i + 1) % n]) for i in range(n)]
    for i in range(n):
        c = circles[i]; n0 = T[i - 1][2]; n1 = T[i][2]
        a0, a1 = math.atan2(n0[1], n0[0]), math.atan2(n1[1], n1[0])
        d = (a1 - a0) % (2 * math.pi)
        if d > 2 * math.pi - .6: d -= 2 * math.pi
        k = max(1, int(abs(d) / .12))
        for j in range(k + 1):
            t = a0 + d * j / k; pts.append([c[0] + math.cos(t) * c[2], c[1] + math.sin(t) * c[2]])
    return np.array(pts)


def track(name, x, path, pitch, build, sag=0):
    """Track links along a closed line (z, y); build() makes one link, running along +z, its ground side down at y = 0."""
    P = np.vstack([path, path[:1]]); d = np.linalg.norm(np.diff(P, axis=0), axis=1); s = np.concatenate([[0], np.cumsum(d)]); L = s[-1]
    n = max(8, round(L / pitch)); links = []
    for i in range(n):
        q = i / n * L
        a = [np.interp(q % L, s, P[:, k]) for k in (0, 1)]; b = [np.interp((q + L / n) % L, s, P[:, k]) for k in (0, 1)]
        links.append([round((a[1] + b[1]) / 2, 5), round((a[0] + b[0]) / 2, 5), round(math.atan2(b[1] - a[1], b[0] - a[0]), 5)])
    with part(name): build(L / n)
    for sd in (1, -1): MODEL.tracks.append([name, sd * x, links])
    MODEL.info['pitch'] = L / n


# ---- Fittings most of them share -------------------------------------------

def headlamp(x, y, z, r=.085, guard=True, mat=PAINT):
    """A round headlamp looking forwards in its own bucket, with a wire guard."""
    with at(x, y, z, rx=-90):
        lathe([(r * .7, -.09), (r * 1.12, -.03), (r * 1.16, .012), (r * 1.02, .02), (r * 1.0, .008)], mat, 16, 'y', b=.003)
        lathe([(r * 1.0, .008), (r * .7, .02), (0, .026)], LAMP, 16, 'y')
        if guard and LV == 0:
            for k in (-.5, 0, .5): tube([(k * r * 1.5, .0, -r * 1.15), (k * r * 1.5, .05, -r * .7), (k * r * 1.5, .055, r * .7), (k * r * 1.5, .0, r * 1.15)], .005, GUNMETAL, 5)
            tube([(-r * 1.2, 0, 0), (-r * .8, .06, 0), (r * .8, .06, 0), (r * 1.2, 0, 0)], .005, GUNMETAL, 5)


def taillamp(x, y, z, w=.16, h=.1):
    """A rear lamp cluster facing backwards: red, amber and clear lenses in a black housing."""
    box(x, y, z, w + .04, h + .035, .05, GUNMETAL, .006)
    box(x, y, z + .02, w * .96, h, .03, TAIL, .004)
    if LV == 0:
        for i in range(3): box(x, y - h / 2 + (i + .5) * h / 3, z + .036, w * .9, h * .12, .006, TAIL, .001)
    s = 1 if x > 0 else -1
    box(x - s * (w * .5 + .05), y, z + .008, .06, h, .035, LAMP, .004)
    box(x + s * w * .1, y - h / 2 - .035, z + .008, w * .6, .025, .02, AMBER, .002)


def shackle(x, y, z, out=-1, r=.045, mat=RED):
    """A tow shackle on a lug, on a face looking along out*z."""
    box(x, y, z + out * .035, .03, .09, .08, GUNMETAL, .006)
    tube([(x - .035, y, z + out * .045), (x - .042, y, z + out * .1), (x - .02, y - .0, z + out * .15), (x + .02, y, z + out * .15), (x + .042, y, z + out * .1), (x + .035, y, z + out * .045)], .013, mat, 7)
    rod((x - .055, y, z + out * .05), (x + .055, y, z + out * .05), .012, STEEL, 6)


def jerrycan(x, y, z, ry=0, mat=PAINT2, rx=0):
    """A jerrycan standing on (x, y, z)."""
    with at(x, y, z, rx, ry):
        prism([(-.17, 0), (.17, 0), (.17, .4), (.11, .455), (-.17, .455)], 'x', -.08, .08, mat, .014)
        if LV == 0:
            for s in (-1, 1):
                for a in (-1, 1): box(s * .0815, .21, a * .0, .006, .035, .3, mat, .002, rx=a * 42)
            for k in (-.045, 0, .045): rod((k, .475, -.12), (k, .475, .06), .008, mat, 6)
            for k in (-.12, .06): box(0, .465, k, .11, .03, .016, mat, .002)
            rod((0, .44, .135), (0, .49, .155), .026, GUNMETAL, 8)


def strapr(p0, p1, w=.035, mat=STRAP, n=(1, 0, 0), t=.005):
    """A flat strap from p0 to p1 lying against a face looking along n."""
    if LV == 2: return
    p0, p1, n = (np.asarray(q, float) for q in (p0, p1, n))
    d = p1 - p0; L = np.linalg.norm(d); d /= L; s = np.cross(n, d)
    with at(*((p0 + p1) / 2 + n * t / 2), m=np.stack([s, n, np.cross(s, n)], 1)): box(0, 0, 0, w, t, L, mat, .001, wear=0)


def antenna(x, y, z, L=2.4, lean=6, mat=GUNMETAL):
    """A whip aerial on a sprung base."""
    rod((x, y, z), (x, y + .05, z), .05, GUNMETAL, 10)
    if LV == 0:
        for i in range(5): lathe_at(x, y + .055 + i * .016, z, [(.018, 0), (.026, .008), (.018, .016)], STEEL, 8)
    k = math.tan(math.radians(lean))
    if LV < 2: tube([(x, y + .05, z), (x, y + L * .5, z + L * .5 * k * .7), (x, y + L, z + L * k)], .0085 if LV == 0 else .012, mat, 5)


def lathe_at(x, y, z, prof, mat, seg=12, axis='y', b=0.0, **k):
    with at(x, y, z): lathe(prof, mat, seg, axis, b, **k)


def handle(p0, p1, out, r=.009, mat=GUNMETAL, lift=.045):
    """A grab handle between two points on a face, standing off along out."""
    if LV: return
    p0, p1, o = (np.asarray(q, float) for q in (p0, p1, out)); o = o * lift
    tube([p0, p0 + o, p1 + o, p1], r, mat, 6, round_=.02)


def hinge(p, along, r=.012, L=.09, mat=PAINT):
    if LV: return
    p, a = np.asarray(p, float), np.asarray(along, float)
    rod(p - a * L / 2, p + a * L / 2, r, mat, 7)


def pioneer(x, y, z, ry=0):
    """Shovel, pickaxe handle and crowbar strapped to a side looking towards +x of its frame."""
    with at(x, y, z, ry=ry):
        rod((.03, .09, -.42), (.03, .09, .3), .017, WOOD, 8)
        prism([(.28, .02), (.34, 0), (.52, .03), (.58, .09), (.52, .15), (.34, .18), (.28, .16)], 'x', .022, .034, GUNMETAL, .003)
        rod((.03, -.03, -.5), (.03, -.03, .42), .02, WOOD, 8, r1=.025)
        tube([(.03, -.16, -.45), (.03, -.02, -.52), (.03, .12, -.46)], .016, GUNMETAL, 6)
        if LV == 0:
            rod((.03, -.13, -.35), (.03, -.13, .5), .011, STEEL, 6)
            for k in (-.28, .16): strapr((.045, -.2, k), (.045, .2, k), .03); box(.05, .03, k, .012, .04, .045, STEEL, .002)
        for k in (-.28, .16): box(.004, 0, k, .012, .36, .05, PAINT2, .003)


def roll(p0, p1, r, mat=NET, straps=2):
    """A tarp or net rolled up between two points, strapped round, its ends showing the turns."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float); L = np.linalg.norm(p1 - p0)
    rng = np.random.default_rng(int(L * 1000)); n = (9, 4, 1)[LV]
    with at(*p0, m=frame_to(p1 - p0)):
        pr = [(0, 0), (r * .5, -.006), (r * .92, 0)]
        for i in range(n + 1): pr.append((r * (1 + (rng.random() - .5) * .13 if 0 < i < n else .97), L * (i / n * .98 + .01)))
        lathe(pr + [(r * .92, L), (r * .5, L + .006), (0, L)], mat, 14, 'y', soft=.4)
        if LV == 0:
            for e, s in ((0, -1), (L, 1)):
                th = np.linspace(0, 5 * math.pi, 26); q = [(r * (.18 + .75 * a / th[-1]) * math.cos(a), e + s * .006, r * (.18 + .75 * a / th[-1]) * math.sin(a)) for a in th]
                tube(q, .006, GAP, 4)
        for i in range(straps):
            k = L * (i + .7) / (straps + .4)
            lathe([(r * 1.03, k - .02), (r * 1.055, k - .018), (r * 1.055, k + .018), (r * 1.03, k + .02)], STRAP, 14, 'y')
            if LV == 0: box(0, k, r * 1.07, .05, .045, .014, STEEL, .002)


def pack(x, y, z, ry=0, s=1.0, mat=PACK):
    """A stuffed rucksack standing on (x, y, z)."""
    with at(x, y, z, ry=ry, s=s):
        k = (10, 6, 4)[LV]
        def bag(w, h, d, x0, y0, z0, m):
            rings = []
            for t in np.linspace(0, 1, (7, 4, 3)[LV]):
                f = (1 - abs(2 * t - 1) ** 3.2) ** .3 * .93 + .07 if 0 < t < 1 else .62
                rings.append([(x0 + w / 2 * f * math.copysign(abs(math.cos(a)) ** .55, math.cos(a)), y0 + h * t, z0 + d / 2 * f * math.copysign(abs(math.sin(a)) ** .55, math.sin(a))) for a in np.arange(k) / k * 2 * math.pi])
            loft(rings, m, .008, soft=.35, wear=0)
        bag(.38, .5, .26, 0, 0, 0, mat); bag(.4, .16, .29, 0, .4, 0, mat)
        for sx in (-1, 1): bag(.13, .28, .2, sx * .22, .04, 0, mat)
        bag(.28, .24, .12, 0, .05, .15, mat)
        if LV == 0:
            for sx in (-.1, .1): strapr((sx, .08, .152 + .06), (sx, .5, .146), .028, n=(0, 0, 1)); box(sx, .33, .2, .035, .03, .015, BLACK, .002)
            tube([(-.03, .55, -.1), (-.03, .6, -.1), (.03, .6, -.1), (.03, .55, -.1)], .008, STRAP, 5)


def ammocan(x, y, z, ry=0, mat=PAINT2, s=1.0):
    with at(x, y, z, ry=ry, s=s):
        box(0, .085, 0, .15, .17, .29, mat, .006); box(0, .178, 0, .16, .022, .3, mat, .005)
        if LV == 0:
            tube([(0, .19, -.06), (0, .215, -.05), (0, .215, .05), (0, .19, .06)], .006, GUNMETAL, 5)
            box(0, .13, .152, .05, .07, .012, GUNMETAL, .002); text('7.62', .035, YELLOW, .076, .09, 0, ry=90)


def crate(x, y, z, w=.5, h=.26, d=.34, ry=0, mat=PAINT2, word=None):
    """A wooden ammunition box with battens, a lid and rope handles."""
    with at(x, y, z, ry=ry):
        box(0, h / 2, 0, w, h, d, mat, .006); box(0, h + .008, 0, w + .02, .02, d + .02, mat, .004)
        if LV == 0:
            for s in (-1, 1):
                for k in (-.32, .32): box(k * w, h / 2, s * (d / 2 + .008), .05, h, .016, mat, .003)
                tube([(s * (w / 2 + .004), h * .62, -.06), (s * (w / 2 + .03), h * .5, -.03), (s * (w / 2 + .03), h * .5, .03), (s * (w / 2 + .004), h * .62, .06)], .008, WOOD, 5)
            for k in (-.2, .2): box(k * w, h * .9, d / 2 + .012, .03, .06, .02, STEEL, .002)
            if word: text(word, h * .26, YELLOW, 0, h * .42, d / 2 + .001)


def machinegun(x, y, z, big_=False, shield=False, box_=True):
    """A machine gun on a pintle, its trunnion at (x, y, z), pointing forwards. big_: a heavy one."""
    k = 1.32 if big_ else 1.0
    with at(x, y, z, s=k):
        box(0, .0, .1, .075, .1, .46, GUNMETAL, .006); box(0, .062, .12, .07, .03, .3, GUNMETAL, .006)   # receiver, feed cover
        rod((0, .01, -.12), (0, .01, -.78), .0135 if not big_ else .017, GUNMETAL, 10)                     # barrel
        lathe_at(0, .01, -.13, [(.0, 0), (.03, 0), (.03, -.0)], GUNMETAL, 10, 'z')
        if LV == 0:
            with at(0, .01, -.5): lathe([(.026, -.0), (.026, .36)], GUNMETAL, 12, 'z')
            for i in range(9):
                for a in range(3):
                    with at(0, .01, -.47 + i * .038, rz=a * 120 + (i % 2) * 60): box(0, .0262, 0, .013, .002, .02, GAP, 0)
            lathe_at(0, .01, -.86, [(.012, 0), (.021, 0), (.021, .07), (.014, .08)], GUNMETAL, 10, 'z', .003)
            box(0, .052, -.66, .007, .045, .012, GUNMETAL, .001); box(0, .095, .04, .03, .035, .012, GUNMETAL, .002)
            for i in range(9): rod((-.045 - i * .012, .02 - i * i * .0018, .02), (-.045 - i * .012, .02 - i * i * .0018, .085), .006, BRASS, 6)
            rod((.045, .02, .1), (.07, .02, .1), .008, STEEL, 6)
        for s in (-1, 1): tube([(s * .02, -.02, .33), (s * .05, -.03, .4), (s * .055, .05, .42)], .012, BLACK, 6)
        if box_:
            box(-.17, -.07, .05, .12, .17, .24, PAINT2, .006); box(-.17, .02, .05, .13, .016, .25, PAINT2, .003)
        box(0, -.075, .06, .05, .07, .16, GUNMETAL, .006)
        rod((0, -.11, .06), (0, -.32, .06), .024, GUNMETAL, 10); lathe_at(0, -.34, .06, [(.05, 0), (.05, .03), (.03, .05)], GUNMETAL, 12, 'y', .004)
        if shield:
            for s in both():
                hull([(.05, -.22, -.24), (.05, -.22, -.226), (.42, -.18, -.1), (.42, -.18, -.086), (.05, .3, -.24), (.05, .3, -.226), (.38, .28, -.12), (.38, .28, -.106), (.44, .1, -.1), (.44, .1, -.086)], PAINT, .004)
                if LV == 0: bolts((.09, .25, -.24), (.34, .23, -.14), 4, (0, 0, -1), .01); bolts((.09, -.17, -.24), (.36, -.13, -.13), 4, (0, 0, -1), .01)
            for a in (-.18, .27): box(0, a, -.232, .12, .05, .012, PAINT, .003)


def smokers(x, y, z, n=4, ry=0, pitch=35, fan=9, mat=PAINT2):
    """A bank of smoke grenade launchers, pointing up and out along -z of its frame."""
    with at(x, y, z, ry=ry):
        box(0, -.02, .04, n * .1, .05, .1, mat, .006)
        for i in range(n):
            with at((i - (n - 1) / 2) * .1, .0, 0, rx=pitch, ry=-(i - (n - 1) / 2) * fan):
                lathe([(.0, .1), (.044, .1), (.044, -.17), (.037, -.175), (.035, -.165)][::-1], mat, 12, 'z', b=.003)
                lathe([(.036, -.165), (0, -.165)][::-1], BLACK, 12, 'z')


def grille(x, y, z, w, h, n, d=.03, mat=GUNMETAL, vertical=True, tilt=0):
    """Slats across a hole at the front (facing -z)."""
    box(x, y, z + d * .8, w, h, .01, GAP, 0)
    if LV == 2: return
    for i in range(n):
        k = ((i + .5) / n - .5)
        if vertical: box(x + k * w, y, z, w / n * .42, h, d, mat, .004)
        else: box(x, y + k * h, z, w, h / n * .4, d, mat, .003, rx=tilt)


def hatch(x, y, z, r, mat=PAINT, ry=0, scopes=0, round_=True):
    """A hatch lying on a roof: a thick lid with a rolled lip, hinge, handle and a ring of vision blocks."""
    with at(x, y, z, ry=ry):
        if round_:
            lathe([(r * 1.1, 0), (r * 1.1, .022), (r * 1.03, .03), (r * 1.0, .03), (r * 1.0, .05), (r * .93, .062), (0, .07)], mat, 24, 'y', b=.006)
        else:
            box(0, .012, 0, r * 2.15, .026, r * 2.0, mat, .008); box(0, .045, 0, r * 1.95, .045, r * 1.8, mat, .016)
        for s in (-1, 1): box(s * r * .45, .045, r * 1.12, r * .22, .06, r * .34, mat, .008)
        if LV == 0:
            rod((-r * .7, .06, r * 1.2), (r * .7, .06, r * 1.2), .016, STEEL, 8)
            handle((-r * .3, .062, -r * .45), (r * .3, .062, -r * .45), (0, 1, 0), .01, lift=.05)
            with at(0, .07, 0): lathe([(.04, 0), (.04, .012), (.0, .014)], STEEL, 10)
        for i in range(scopes):
            a = (i / max(1, scopes - 1) - .5) * 200 if scopes > 1 else 0
            with at(ry=-a): periscope(0, .02, -r * 1.24)


def periscope(x, y, z, w=.17, mat=PAINT):
    """A vision block looking along -z."""
    with at(x, y, z):
        prism([(-.045, 0), (.07, 0), (.07, .05), (.04, .1), (-.045, .1)], 'x', -w / 2, w / 2, mat, .006)
        box(0, .062, -.047, w * .82, .05, .006, GLASS, .001)


def coil(x, y0, y1, z, r=.055, t=.012, turns=6, mat=GUNMETAL):
    """A coil spring."""
    if LV: rod((x, y0, z), (x, y1, z), r, mat, 8); return
    n = turns * 9; tube([(x + r * math.cos(i / 9 * 2 * math.pi), y0 + (y1 - y0) * i / n, z + r * math.sin(i / 9 * 2 * math.pi)) for i in range(n + 1)], t, mat, 6)
    rod((x, y0, z), (x, (y0 + y1) / 2, z), r * .45, STEEL, 8); rod((x, (y0 + y1) / 2, z), (x, y1, z), r * .62, PAINT2, 8)


def leaf(x, y, z, L, n=4, w=.06, bow=.08):
    """A leaf spring along z, its middle on the axle at (x, y, z), ends up."""
    for i in range((n, 1, 1)[LV]):
        l = L * (1 - i * .2); q = [(x, y + bow * (2 * t) ** 2 - i * .013, z + l * t) for t in (-.5, -.3, 0, .3, .5)]
        rings = [[(a - w / 2, b, c), (a + w / 2, b, c), (a + w / 2, b + .011, c), (a - w / 2, b + .011, c)] for a, b, c in q]
        loft(rings, GUNMETAL, .001, soft=.5)
    if LV == 0:
        for k in (-.05, .05): tube([(x - w * .6, y + .03, z + k), (x - w * .6, y - .1, z + k), (x + w * .6, y - .1, z + k), (x + w * .6, y + .03, z + k)], .008, STEEL, 5)


def axle(y, z, half, r=.05, diff=0.0, mat=GUNMETAL):
    """A live axle across the car with its differential."""
    rod((-half, y, z), (half, y, z), r, mat, 10)
    with at(diff, y, z): lathe([(0, -.17), (.1, -.13), (.15, -.04), (.15, .06), (.09, .15), (.05, .2)], mat, 14, 'z', b=.01)
    if LV == 0:
        for s in (-1, 1): rod((s * half * .92, y, z), (s * half, y, z), r * 1.8, mat, 12)


def seat(x, y, z, w=.46, mat=SEAT, back=.55, tilt=-10):
    """A canvas-covered seat, its cushion's top at (x, y, z)."""
    box(x, y - .05, z, w, .1, .46, mat, .03, rx=4, wear=0)
    with at(x, y - .02, z + .22, rx=-tilt): box(0, back / 2, .03, w, back, .09, mat, .03, wear=0)
    if LV == 0:
        for k in (-1, 0, 1):
            box(x + k * w * .28, y + .002, z, .006, .004, .4, GAP, 0, rx=4)
        for s in (-1, 1): tube([(x + s * w * .42, y - .1, z - .2), (x + s * w * .42, y - .24, z - .2), (x + s * w * .42, y - .24, z + .2), (x + s * w * .42, y - .1, z + .2)], .012, GUNMETAL, 6)


def steering(x, y, z, r=.2, tilt=62, side=1):
    """A steering wheel on its column."""
    with at(x, y, z, rx=tilt):
        th = np.arange(18) / 18 * 2 * math.pi
        tube([(r * math.cos(a), 0, r * math.sin(a)) for a in th], .013, BLACK, 6, closed=True)
        if LV == 0:
            for a in (0, 120, 240): rod((0, -.01, 0), (r * math.sin(math.radians(a)), 0, r * math.cos(math.radians(a))), .009, GUNMETAL, 6)
        rod((0, .01, 0), (0, -.5, 0), .022, GUNMETAL, 8)


def dash(x, y, z, n=4, r=.045):
    """Dials on a dashboard facing backwards."""
    if LV: return
    for i in range(n):
        with at(x + (i - (n - 1) / 2) * r * 2.6, y, z, rx=90):
            lathe([(r * 1.12, 0), (r * 1.12, .012), (r * .96, .012), (r * .96, .004)], GUNMETAL, 14); lathe([(r * .96, .005), (0, .005)], DIALS, 14)
            box(0, .008, r * .3, .004, .002, r * .8, WHITE, 0, ry=35 * i - 40)


def emblem(h, mat=WHITE, **k):
    """The (made-up) army's sign: a hollow triangle standing on a bar."""
    a = [(-.5, -.3), (.5, -.3), (0, .56)]; b = [(-.29, -.19), (0, .3), (.29, -.19)]
    for p in ([a[0], a[1], b[2], b[0]], [a[1], a[2], b[1], b[2]], [a[2], a[0], b[0], b[1]], [(-.5, -.5), (.5, -.5), (.5, -.38), (-.5, -.38)]):
        flat([(x * h, y * h) for x, y in p], mat, **k)


def spare(x, y, z, r, w):
    """A spare wheel hung on a face looking backwards."""
    with at(x, y, z, ry=-90):
        rim = r * .56; h = w / 2; c = r - .02
        wall = [(rim * .985, -h * .74), (rim + (c - rim) * .35, -h * .99), (rim + (c - rim) * .62, -h), (c * .955, -h * .93), (c, -h * .62)]
        lathe(wall + [(a, -b) for a, b in wall[::-1]], RUBBER, 30, 'x', soft=.5)
        if LV == 0:
            for i in range(22):
                for s in (-1, 1):
                    with at(rx=(i + s * .25) / 22 * 360): box(s * h * .47, c + .012, 0, h * .9, .028, 2 * math.pi * r / 22 * .45, RUBBER, .005, ry=-s * 14, top=(.94, .84), wear=0); box(s * h * .9, c - .022, 0, h * .16, .07, 2 * math.pi * r / 22 * .42, RUBBER, .004, rz=-s * 16, wear=0)
        R = rim
        for s in (1, -1):
            with at(ry=0 if s > 0 else 180):
                lathe([(R * .93, h * .3), (R * .9, h * .16), (R * .8, h * .12), (R * .62, h * .3), (R * .45, h * .34), (0, h * .34)], RIM, 24, 'x', b=.004)
                lathe([(R * .9, h * .1), (R * .93, h * .55), (R * 1.0, h * .78), (R * 1.035, h * .74)][::-1], RIM, 24, 'x')
                if LV == 0:
                    for i in range(8):
                        with at(rx=i / 8 * 360):
                            with at(h * .2 + .008, R * .715, 0, rz=-70): lathe([(R * .075, .002), (0, .002)], GAP, 10, 'y')
        for a in (0, 90): 
            with at(rx=a + 45): box(-h * .52, 0, 0, .02, R * 1.7, .05, GUNMETAL, .004)
        bolt((-h * .52 - .01, 0, 0), (-1, 0, 0), .035, .03, STEEL)


# ---- Bodywork --------------------------------------------------------------

def plate(P, t, mat, b=.008, inset=0, lift=0, out=None, wear=1.0, soft=SOFT, mid=(0, 1.0, 0)):
    """
    A panel lying on a flat face: P are the face's corners in order (anywhere in
    space), t its thickness. It faces away from the vehicle's middle, or along out.
    """
    from shapely.geometry import Polygon
    P = np.asarray(P, float); c = P.mean(0); n = newell(P); n /= np.linalg.norm(n)
    if n @ (np.asarray(out, float) if out is not None else c - np.asarray(mid, float)) < 0: n = -n
    u = P[1] - P[0]; u -= n * (u @ n); u /= np.linalg.norm(u); v = np.cross(u, n)
    q = np.stack([(P - c) @ u, (P - c) @ v], 1)
    if inset:
        g = Polygon(q).buffer(-inset, join_style=2, mitre_limit=4)
        if g.is_empty: return
        if g.geom_type != 'Polygon': g = max(g.geoms, key=lambda k: k.area)
        q = np.array(g.exterior.coords)[:-1]
    with at(*(c + n * lift), m=np.stack([u, n, v], 1)): prism(q, 'y', 0, t, mat, b, soft, wear=wear)


def pane(P, inset=0, mat=GLASS, frame=.03, **k):
    """A window on a flat face: a rubber (or painted) surround and the glass set in it."""
    if LV < 2: plate(P, .014, RUBBER, .004, inset, **k)
    plate(P, .018, mat, .002, inset + frame, wear=0, **k)


def lid(P, inset=0, t=.018, gap=.012, mat=PAINT, b=.007, **k):
    """A door or cover on a flat face, its shut line all round it."""
    if LV < 2: plate(P, .003, GAP, 0, inset - gap if inset else 0, wear=0, **k)
    plate(P, t, mat, b, inset if inset else gap, **k)


def around(f, pts):
    """Corners given as (z, y) on the side at x = f, or x = f(z, y) if it leans."""
    return [(f(z, y) if callable(f) else f, y, z) for z, y in pts]


def arch(z, y, r, x0, x1, a0, a1, t=.025, mat=PAINT, n=9):
    """A curved mudguard over a wheel, from angle a0 to a1 (degrees up from the back)."""
    k = (n, 6, 4)[LV]; th = np.radians(np.linspace(a0, a1, k))
    pr = [(z + math.cos(a) * r, y + math.sin(a) * r) for a in th] + [(z + math.cos(a) * (r + t), y + math.sin(a) * (r + t)) for a in th[::-1]]
    prism(pr, 'x', x0, x1, mat, .005, soft=.75)


def bay(z, y, r, n=10, a0=0, a1=180):
    """The points of a wheel arch cut up into a side outline, front to back (z, y)."""
    k = (n, 7, 5)[LV]
    return [(z - math.cos(a) * r, y + math.sin(a) * r) for a in np.radians(np.linspace(a0, a1, k))]


def mirror_arm(x, y, z, up=.5, out=.24, w=.2, h=.36):
    """A lorry's door mirror on its bracket (offside; mirrored for the other)."""
    tube([(x, y, z), (x + out, y + .03, z - .06), (x + out, y + up, z - .06), (x, y + up - .04, z)], .011, GUNMETAL, 6, round_=.05)
    with at(x + out, y + up * .5, z - .05, ry=-12): box(0, 0, 0, w, h, .045, GUNMETAL, .02); box(0, 0, .024, w * .86, h * .9, .004, CHROME, 0)


def ladder(p0, p1, w, n, side=(1, 0, 0), r=.014, mat=GUNMETAL):
    """Two rails and n rungs from p0 to p1."""
    p0, p1, a = (np.asarray(q, float) for q in (p0, p1, side))
    for s in (-1, 1): tube([p0 + a * s * w / 2, p1 + a * s * w / 2], r, mat, 6)
    for i in range(n if LV < 2 else 0): q = p0 + (p1 - p0) * (i + .5) / n; tube([q - a * w / 2, q + a * w / 2], r * .85, mat, 6)


def chassis(z0, z1, y, axles, r, x=1.1, w=.4, springs=True):
    """A lorry's ladder frame with its axles; axles are z positions."""
    for s in both():
        prism([(z0, y - .11), (z1, y - .11), (z1, y + .11), (z0, y + .11)], 'x', w - .04, w + .04, GUNMETAL, .008)
        if LV == 0: bolts((w + .042, y + .05, z0 + .3), (w + .042, y + .05, z1 - .2), int((z1 - z0) / .28), (1, 0, 0), .013, GUNMETAL)
        for z in axles:
            leaf(w + .11, r + .1, z, 1.15, w=.09); rod((w + .12, r, z + .16), (w + .02, y + .1, z + .3), .035, PAINT2, 10)
    n = int((z1 - z0) / 1.1)
    for i in range(n + 1): box(0, y, z0 + .06 + (z1 - z0 - .12) * i / n, w * 2 - .06, .16, .09, GUNMETAL, .006)
    for z in axles: axle(r, z, x - .12, .065, diff=.0)
    a = sorted(axles)
    for p, q in zip(a, a[1:]): rod((0, r + .06, p + .2), (0, r + .06, q - .2), .045, STEEL, 8)


def chevrons(x0, x1, y, z, h, n, out=1):
    """A striped warning board across the back (or front)."""
    w = (x1 - x0) / n
    box((x0 + x1) / 2, y, z, x1 - x0, h, .012, YELLOW, .002)
    if LV == 2: return
    for i in range(n):
        a = x0 + i * w; k = h * .5
        q = [(a, y - h / 2), (a + w * .5, y - h / 2), (min(x1, a + w * .5 + k), y + h / 2), (min(x1, a + k), y + h / 2)]
        plate([(p, r, z + out * .0065) for p, r in q], .001, BLACK, 0, out=(0, 0, out), wear=0)


def cab_glass(A, T, inset=.09, split=0):
    """A windscreen on the face with bottom corners A and top corners T (left, right), in one pane or two."""
    A, T = np.asarray(A, float), np.asarray(T, float)
    if not split: return pane([A[0], A[1], T[1], T[0]], inset)
    m0, m1 = (A[0] + A[1]) / 2, (T[0] + T[1]) / 2; k = (A[1] - A[0]) * .0
    pane([A[0], m0 - k, m1 - k, T[0]], inset * .62); pane([m0 + k, A[1], T[1], m1 + k], inset * .62)


def wipers(A, T, n=2, lift=.03):
    """Wiper arms parked on a windscreen."""
    if LV: return
    A, T = np.asarray(A, float), np.asarray(T, float); up = T.mean(0) - A.mean(0); ax = A[1] - A[0]; nr = np.cross(ax, up); nr /= np.linalg.norm(nr); nr = nr if nr[2] < 0 else -nr
    for i in range(n):
        o = A[0] + ax * ((i + .32) / n) + up * .1 + nr * lift; e = o + up * .52 + ax / n * .33
        tube([o, e], .009, BLACK, 5); d = (up / np.linalg.norm(up)) * .24
        tube([e - d + ax * .0, e + d * .75], .011, RUBBER, 4)
        with at(*o): box(0, 0, 0, .05, .05, .04, GUNMETAL, .01)


def cab_door(x, z0, z1, y0, ysill, ytop, zt0, zt1, wtop=None, steps=2, mat=PAINT):
    """A lorry cab's side (offside): door with window, handle, grab rail, hinges and steps; the wall leans in from the sill to wtop."""
    w = wtop or x
    lid([(x, y0, z0), (x, y0, z1), (x, ysill, z1), (x, ysill, z0)], .0, t=.016, out=(1, 0, 0), mat=mat)
    f = lambda z, y: x - (y - ysill) / (ytop - ysill) * (x - w)
    pane(around(f, [(z0 + .06, ysill + .05), (z1 - .06, ysill + .05), (zt1 - .06, ytop - .06), (zt0 + .06, ytop - .06)]), .0, out=(1, 0, 0))
    box(x + .03, ysill - .12, z1 - .16, .02, .035, .15, GUNMETAL, .006); box(x + .02, ysill - .12, z1 - .16, .02, .07, .2, mat, .008)
    handle((x + .01, y0 + .25, z1 + .06), (x + .01, ysill + .35, z1 + .06), (1, 0, 0), .013, lift=.06)
    if LV == 0:
        for y in (y0 + .16, ysill - .14): box(x + .025, y, z0 + .03, .03, .05, .1, mat, .008); rod((x + .035, y - .045, z0 - .012), (x + .035, y + .045, z0 - .012), .014, STEEL, 7)
        lid([(x + .016, y0 + .1, z0 + .14), (x + .016, y0 + .1, z1 - .3), (x + .016, ysill - .22, z1 - .3), (x + .016, ysill - .22, z0 + .14)], 0, t=.006, out=(1, 0, 0), gap=.004, mat=mat, b=.006)
    for i in range(steps):
        y = y0 - .2 - i * .3
        box(x - .08, y, (z0 + z1) / 2 + .05, .2, .035, .5, GUNMETAL, .006)
        for z in (-.24, .24): box(x - .1, y + .15, (z0 + z1) / 2 + .05 + z, .03, .3, .035, GUNMETAL, .004)


def bed_side(x, z0, z1, y0, y1, n, mat=PAINT, t=.04):
    """A lorry bed's drop side: planked steel panel with posts and catches."""
    box(x, (y0 + y1) / 2, (z0 + z1) / 2, t, y1 - y0, z1 - z0, mat, .01)
    L = (z1 - z0) / n
    for i in range(n + 1): box(x + t * .5 + .012, (y0 + y1) / 2 - .02, z0 + i * L, .05, y1 - y0 + .06, .075, mat, .01)
    if LV == 2: return
    for i in range(n):
        for k in (.27, .73):
            y = y0 + (y1 - y0) * k; plate([(x + t / 2, y - .1, z0 + i * L + .08), (x + t / 2, y - .1, z0 + (i + 1) * L - .08), (x + t / 2, y + .1, z0 + (i + 1) * L - .08), (x + t / 2, y + .1, z0 + i * L + .08)], .012, mat, .01, out=(1, 0, 0))
        if LV == 0:
            box(x + t * .5 + .03, y1 - .06, z0 + (i + .5) * L, .03, .12, .05, GUNMETAL, .006); hinge((x + t * .5 + .02, y0 - .005, z0 + (i + .5) * L), (0, 0, 1), .018, .2)


def tilt(x, y0, y1, z0, z1, hoops, mat=CANVAS, sag=.05, side_lace=True, open_=False):
    """A canvas cover stretched over hoops: it dips between them, bellies at the sides, and is laced down."""
    n = ((hoops - 1) * 4 + 1, (hoops - 1) * 2 + 1, hoops)[LV]; rings = []; r = .24
    prof = []
    k = (6, 3, 2)[LV]
    for a in np.linspace(0, math.pi / 2, k): prof.append((x - r + math.cos(a) * r, y1 - r + math.sin(a) * r))
    prof += [(-a, b) for a, b in prof[::-1]]
    base = [(x + .012, y0), (x + .008, (y0 + y1) / 2)]
    prof = base + prof + [(-a, b) for a, b in base[::-1]]
    for i in range(n):
        t = i / (n - 1); f = (t * (hoops - 1)) % 1; d = sag * math.sin(f * math.pi) ** 1.0 if 0 < f < 1 else 0
        ring = []
        for j, (a, b) in enumerate(prof):
            top = max(0, (b - y0) / (y1 - y0)); w = d * (top ** 2) * (.4 + .6 * (1 - abs(a) / x)); inx = d * .55 * math.sin(math.pi * min(1, top)) * (1 if a > 0 else -1)
            ring.append((a - inx, b - w, z0 + (z1 - z0) * t))
        rings.append(ring)
    if open_:
        # Open at the z1 end: a skin with an inside to it, and only a front wall.
        m = len(rings[0]); IN = .022
        skin = [r + [(a * (1 - IN / x), b - (IN if b > y0 + .01 else 0), z) for a, b, z in r[::-1]] for r in rings]
        k = 2 * m; V = [q for r in skin for q in r]; F = []
        for h in range(len(skin) - 1):
            for i in range(k): j = (i + 1) % k; F.append([h * k + i, (h + 1) * k + i, (h + 1) * k + j, h * k + j])
        e = (len(skin) - 1) * k
        F += [[e + i, e + k - 1 - i, e + k - 2 - i, e + i + 1] for i in range(m - 1)]
        F += [[i + 1, k - 2 - i, k - 1 - i, i] for i in range(m - 1)]
        solid(V, F, mat, 0, .6, 0)
        prism([(a * .985, b - .01) for a, b in prof], 'z', z0 + .01, z0 + .03, mat, 0)
        for i in range(hoops): 
            z = z0 + (z1 - z0) * min(.99, max(.01, i / (hoops - 1))); w = x - .045
            tube([(w, y0 - .5, z), (w, y1 - r, z), (w - r * .29, y1 - r * .29 - .04, z), (w - r, y1 - .045, z), (-w + r, y1 - .045, z), (-w + r * .29, y1 - r * .29 - .04, z), (-w, y1 - r, z), (-w, y0 - .5, z)], .017, GUNMETAL, 6, round_=.06)
    else: loft(rings[::-1], mat, .004, soft=.6, wear=0)
    if LV == 0:
        for s in (-1, 1):
            tube([(s * (x + .02), y0 + .05, z0), (s * (x + .02), y0 + .05, z1)], .012, STRAP, 5)
            for i in range(int((z1 - z0) / .3)):
                z = z0 + .15 + i * .3; tube([(s * (x + .022), y0 + .05, z), (s * (x + .035), y0 - .08, z + .06), (s * (x + .022), y0 + .05, z + .12)], .006, STRAP, 4)
        for i in range(hoops):
            z = z0 + (z1 - z0) * i / (hoops - 1)
            tube([(x + .016, y0 + .02, z), (x + .012, y1 - r, z), (x - r * .29, y1 - r * .29 + .003, z), (x - r, y1 + .012, z), (-x + r, y1 + .012, z), (-x + r * .29, y1 - r * .29 + .003, z), (-x - .012, y1 - r, z), (-x - .016, y0 + .02, z)], .013, mat, 6, round_=.06)


# ---- Aircraft --------------------------------------------------------------

class Skin:
    """
    A fuselage's surface: at stations along z, a half width, a bottom, a top and
    how square it is (2 round, 4+ boxy), run smoothly from one to the next.
    Angles go round it from +x (0) over the top (90) to -x (180) and under (270).
    """
    def __init__(self, st, x=0):
        from scipy.interpolate import PchipInterpolator
        st = sorted(st); self.z = [q[0] for q in st]; self.f = PchipInterpolator(self.z, np.array([q[1:] for q in st], float)); self.x = x

    def at(self, z, a):
        w, y0, y1, p = self.f(z); a = math.radians(a); c, s = math.cos(a), math.sin(a)
        return np.array([self.x + w * math.copysign(abs(c) ** (2 / p), c), (y0 + y1) / 2 + (y1 - y0) / 2 * math.copysign(abs(s) ** (2 / p), s), z])

    def n(self, z, a):
        u = self.at(z, a + .8) - self.at(z, a - .8); e = .02; z0, z1 = max(z - e, self.z[0]), min(z + e, self.z[-1])
        v = self.at(z1, a) - self.at(z0, a); n = np.cross(u, v); L = np.linalg.norm(n); n = n / L if L > 1e-9 else np.array([0, 0, 1.0])
        return n if n @ (self.at(z, a) - [self.x, float(self.f(z)[1:3].mean()), z]) >= 0 else -n

    def ring(self, z, n, off=0.0):
        return [tuple(self.at(z, a) + (self.n(z, a) * off if off else 0)) for a in np.arange(n) * 360 / n + 180 / n]

    def body(self, mat, n=36, step=.45, z0=None, z1=None, caps=True):
        z0 = self.z[0] if z0 is None else z0; z1 = self.z[-1] if z1 is None else z1
        n = (n, n // 2, max(8, n // 4))[LV]; k = max(2, int(math.ceil((z1 - z0) / (step * (1, 1.8, 3.5)[LV]))))
        zs = sorted({round(float(v), 4) for v in list(np.linspace(z0, z1, k + 1)) + ([q for q in self.z if z0 < q < z1] if LV == 0 else [])}, reverse=True)
        loft([self.ring(z, n) for z in zs], mat, .004, soft=.55, caps=caps, wear=.5)

    def patch(self, z0, z1, a0, a1, mat=PAINT, t=.012, lift=0.0, gap=.008, b=.004, m=None):
        """A panel following the surface: a door, a hatch, a window; its shut line round it."""
        na = max(2, int(abs(a1 - a0) / (6, 12, 24)[LV])); nz = max(1, int((z1 - z0) / (.35, .8, 9)[LV]))
        A = np.linspace(a0, a1, na + 1); Z = np.linspace(z1, z0, nz + 1)
        def go(Z, A, hi, lo, mt, bv):
            loft([[tuple(self.at(z, a) + self.n(z, a) * hi) for a in A] + [tuple(self.at(z, a) + self.n(z, a) * lo) for a in A[::-1]] for z in Z], mt, bv, soft=.6, wear=.7)
        if gap and LV < 2:
            w = float(self.f((z0 + z1) / 2)[0]); da = math.degrees(gap / max(w, .15))
            go(np.linspace(z1 + gap, z0 - gap, nz + 1), np.linspace(a0 - da, a1 + da, na + 1), lift + .0025, lift - .01, GAP, 0)
        go(Z, A, lift + t, lift - .012, mt := mat, b)

    def window(self, z0, z1, a0, a1, mat=GLASS):
        self.patch(z0, z1, a0, a1, RUBBER, .012, gap=0); w = float(self.f((z0 + z1) / 2)[0]); d = .035; da = math.degrees(d / max(w, .2))
        self.patch(z0 + d, z1 - d, a0 + da, a1 - da, mat, .016, gap=0, b=.002)

    def seam(self, z, a0=0, a1=360, rivets=.09):
        """A panel joint round it at z, a row of rivets either side."""
        if LV: return
        k = int(abs(a1 - a0) / 7) + 1; tube([self.at(z, a) + self.n(z, a) * -.001 for a in np.linspace(a0, a1, k + 1)], .004, GAP, 4, wear=0)
        if rivets: self._dots([(z + d, a) for d in (-.028, .028) for a in self._even(z, a0, a1, rivets)])

    def line(self, a, z0, z1, rivets=.09):
        """A panel joint along it."""
        if LV: return
        k = int((z1 - z0) / .22) + 1; tube([self.at(z, a) + self.n(z, a) * -.001 for z in np.linspace(z0, z1, k + 1)], .004, GAP, 4, wear=0)
        if rivets:
            w = float(self.f((z0 + z1) / 2)[0]); da = math.degrees(.028 / max(w, .1))
            self._dots([(z, a + d) for d in (-da, da) for z in np.arange(z0 + rivets / 2, z1, rivets)])

    def _even(self, z, a0, a1, step):
        A = np.linspace(a0, a1, 90); P = np.array([self.at(z, a) for a in A]); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); return np.interp(np.arange(step / 2, s[-1], step), s, A)

    def _dots(self, pts):
        """Flush rivet heads: a little square each."""
        P, N, F = [], [], []
        for z, a in pts:
            p, n = self.at(z, a), self.n(z, a); u = np.cross(n, [0, 0, 1.0]); L = np.linalg.norm(u)
            if L < 1e-6: continue
            u /= L; v = np.cross(n, u); k = len(P)
            for x, y in ((1, 0), (0, 1), (-1, 0), (0, -1)): P.append(p + n * .0022 + (u * x + v * y) * .0075); N.append(n)
            F += [[k, k + 1, k + 2], [k, k + 2, k + 3]]
        if P:
            P, N, F = np.array(P), np.array(N), np.array(F); c = np.cross(P[F[0][1]] - P[F[0][0]], P[F[0][2]] - P[F[0][0]])
            emit(P, N, F if c @ N[0] > 0 else F[:, ::-1], STEEL, .25)


def foil(root, tip, c0, c1, t0, t1, mat=PAINT, up=(0, 1, 0), b=.004, n=9):
    """A wing, fin or blade: from the leading edge's root to its tip, chords c0 and c1 (along +z), thickness t0 and t1 along `up`."""
    n = (n, 5, 3)[LV]; up = np.array(up, float)
    xs = (1 - np.cos(np.linspace(0, math.pi, n))) / 2
    def sec(o, c, t):
        th = lambda x: t * 5 * (.2969 * math.sqrt(x) - .126 * x - .3516 * x * x + .2843 * x ** 3 - .1036 * x ** 4) * .5 * 2
        return [tuple(np.array(o) + [0, 0, x * c] + up * th(x) * .5) for x in xs] + [tuple(np.array(o) + [0, 0, x * c] - up * th(x) * .5) for x in xs[::-1][1:-1]]
    loft([sec(root, c0, t0), sec(tip, c1, t1)], mat, b, soft=.55, wear=.8)


def blade(r0, r1, c, y=0.0, droop=.0, twist=8, tip=YELLOW, sweep=.0, mat=BLACK):
    """A rotor blade out along +x from r0 to r1: cambered, twisted, drooping, with a painted tip."""
    k = (9, 5, 2)[LV]; n = (4, 2, 1)[LV]; xs = np.linspace(0, 1, n + 2); xs = np.concatenate([xs, xs[::-1][1:-1]]); m = n + 2
    def sec(t):
        r = r0 + (r1 - r0) * t; cc = c * (1 - .0 * t); a = math.radians(twist * (.6 - t)); th = .055 * (1 - .4 * t); out = []
        for i, x in enumerate(xs):
            yy = (.5 if i < m else -.28) * th * math.sin(math.pi * min(1, x ** .6)); z = (x - .28) * cc + sweep * max(0, t - .9) * 10
            out.append((r, y - droop * t * t + yy * math.cos(a) - z * math.sin(a), z * math.cos(a) + yy * math.sin(a)))
        return out
    loft([sec(t) for t in np.linspace(0, .93, k + 1)][::-1], mat, .003, soft=.6, wear=.5); loft([sec(t) for t in (.93, 1.0)][::-1], tip, .003, soft=.6, wear=.5)


def oleo(top, bot, r=.06, mat=PAINT2):
    """A landing leg: the cylinder and its bright piston."""
    t, b_ = np.array(top, float), np.array(bot, float); m = t + (b_ - t) * .62
    rod(tuple(t), tuple(m), r, mat, 14, b=.006); rod(tuple(m), tuple(b_), r * .62, CHROME, 12)


# ---- Finishing -------------------------------------------------------------

def split_long(P, A, F, L):
    """Cut every edge longer than L, the same way on both sides of it."""
    for _ in range(7):
        e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); s = np.sort(e, 1)
        u, inv = np.unique(s, axis=0, return_inverse=True); inv = inv.ravel()
        long = np.linalg.norm(P[u[:, 0]] - P[u[:, 1]], axis=1) > L
        if not long.any(): break
        mid = np.full(len(u), -1); mid[long] = len(P) + np.arange(long.sum())
        P = np.vstack([P, (P[u[long, 0]] + P[u[long, 1]]) / 2]); A = np.vstack([A, (A[u[long, 0]] + A[u[long, 1]]) / 2])
        m = mid[inv].reshape(3, -1).T; out = []
        for f, (a, b, c) in zip(F, m):
            i, j, k = f; q = (a >= 0, b >= 0, c >= 0)
            n = sum(q)
            if n == 0: out.append([i, j, k])
            elif n == 3: out += [[i, a, c], [a, j, b], [c, b, k], [a, b, c]]
            else:
                while not (q[0] and not q[2]) : i, j, k, a, b, c = j, k, i, b, c, a; q = (a >= 0, b >= 0, c >= 0)
                if n == 1: out += [[i, a, k], [a, j, k]]
                else: out += [[a, j, b], [i, a, b], [i, b, k]]
        F = np.array(out)
    return P, A, F


_rays = None


def hemi(n):
    global _rays
    if _rays is None or len(_rays) != n:
        i = np.arange(n) + .5; r = np.sqrt(i / n); t = i * 2.399963
        _rays = np.stack([r * np.cos(t), np.sqrt(1 - i / n), r * np.sin(t)], 1)
    return _rays


def cast(mesh, O, N, k, far, ground):
    """For each point: how open its sky is (0..1), and whether anything can be seen of it from outside."""
    d = hemi(k); a = np.cross(N, np.where(np.abs(N[:, :1]) < .8, [[1.0, 0, 0]], [[0, 1.0, 0]])); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(N, a)
    D = (a[:, None] * d[None, :, :1] + N[:, None] * d[None, :, 1:2] + b[:, None] * d[None, :, 2:]).reshape(-1, 3)
    Q = np.repeat(O + N * .004, k, 0)
    t = np.full(len(D), 1e9)
    loc, ray, _ = mesh.ray.intersects_location(Q, D, multiple_hits=False)
    t[ray] = np.linalg.norm(loc - Q[ray], axis=1)
    seen = (t > 6).reshape(-1, k)
    if ground:
        dn = D[:, 1] < -1e-3; g = np.where(dn, Q[:, 1] / np.maximum(-D[:, 1], 1e-3), 1e9); t = np.minimum(t, np.maximum(g, 0) * 1.6)
    return np.clip(t / far, 0, 1).reshape(-1, k).mean(1) ** .8, seen.any(1)


def finish(m, extra=None, ground=True, sky=None, lv=0, keep_hidden=False, room=None):
    """Even the triangles out, throw away hidden ones, work out shading and dirt; pack it."""
    import trimesh
    P, N, F, mat, edge, hb = (m[k] for k in ('P', 'N', 'F', 'mat', 'edge', 'hub'))
    ar = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
    F = F[ar > 1e-9]
    solid_ = F[mat[F[:, 0]] != CLEAR]
    occP, occF = P, solid_
    if extra is not None:
        occF = np.vstack([occF, extra[1] + len(P)]); occP = np.vstack([P, extra[0]])
    mesh = trimesh.Trimesh(occP, occF, process=False)
    if not keep_hidden:
        own = trimesh.Trimesh(P, solid_, process=False)     # (not what's hidden by a turret: that turns)
        c = P[F].mean(1); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True)
        see = np.zeros(len(F), bool)
        for q in (c, P[F[:, 0]] * .9 + c * .1, P[F[:, 1]] * .9 + c * .1, P[F[:, 2]] * .9 + c * .1): see |= cast(own, q, fn, 40, 1, False)[1]
        if room and lv == 0: see |= (abs(c[:, 0]) < room[0]) & (c[:, 1] > room[1]) & (c[:, 1] < room[2]) & (c[:, 2] > room[3]) & (c[:, 2] < room[4])    # (a space you can look into)
        F = F[see]
    A = np.column_stack([N, mat, edge, hb])
    if lv < 2: P, A, F = split_long(P, A, F, (.42, 1.1)[lv])
    N = A[:, :3]; N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); mat = np.round(A[:, 3]); edge = A[:, 4]; hb = np.round(A[:, 5])
    # Join up points that are the same, drop unused ones.
    key = np.column_stack([np.round(P * 4000), np.round(N * 60), mat, np.round(edge * 8), hb]).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    F = inv[F]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    used, F = np.unique(F, return_inverse=True); F = F.reshape(-1, 3); first = first[used]
    P, N, mat, edge, hb = P[first], N[first], mat[first], edge[first], hb[first]
    ao, _ = cast(mesh, P, N, (56, 40, 32)[lv], .9, ground)
    # A dark corner on a big triangle would smear right across it: even those out with what's round them.
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); L = np.linalg.norm(P[e[:, 0]] - P[e[:, 1]], axis=1); w = np.bincount(e.ravel(), np.repeat(L, 2), len(P)); k = np.maximum(np.bincount(e.ravel(), minlength=len(P)), 1)
    near = np.bincount(e[:, 0], ao[e[:, 1]], len(P)) + np.bincount(e[:, 1], ao[e[:, 0]], len(P)); near /= k
    big_ = np.clip((w / k - .1) / .3, 0, 1); ao = np.maximum(ao, ao * (1 - big_) + (near * .5 + .5) * big_ * .92)
    return dict(P=P, N=N, F=F, mat=mat.astype(int), edge=edge, hub=hb.astype(int), ao=ao)


def dirt(m, M, ground=True):
    P, N = m['P'], m['N']
    y = P[:, 1]; low = .95 * M.info.get('low', 1)  # how high the mud gets
    d = np.clip((low - y) / low, 0, 1) ** 1.3 * .75 + np.clip(N[:, 1], 0, 1) * .16 + (1 - m['ao']) * .22 if ground else np.full(len(P), .3) + (1 - m['ao']) * .3
    for x, yy, z, r in M.muddy:
        for s in (-1, 1):
            q = np.linalg.norm(P - [s * x, yy, z], axis=1); d = np.maximum(d, np.clip(1.25 - q / r, 0, 1) * .9)
    s = np.zeros(len(P))
    for x, yy, z, r in M.sooty: s = np.maximum(s, np.clip(1 - np.linalg.norm(P - [x, yy, z], axis=1) / r, 0, 1) ** 1.2)
    return np.clip(d, 0, 1), s


def pack_mesh(m, M, scale, ground=True):
    d, s = dirt(m, M, ground); n = len(m['P'])
    v = np.zeros(n, dtype=[('p', '<i2', 3), ('m', 'u1'), ('e', 'u1'), ('n', 'i1', 3), ('a', 'u1'), ('d', 'u1'), ('s', 'u1'), ('h', 'u1'), ('x', 'u1')])
    v['p'] = np.round(m['P'] / scale * 32767); v['m'] = m['mat']; v['e'] = np.round(m['edge'] * 255); v['n'] = np.round(m['N'] * 127)
    v['a'] = np.round(np.clip(m['ao'], 0, 1) * 255); v['d'] = np.round(d * 255); v['s'] = np.round(s * 255); v['h'] = m['hub']
    i = m['F'].astype('<u2' if n < 65536 else '<u4').tobytes()
    return v.tobytes() + i + b'\0' * (-len(i) % 4), n, m['F'].size


def make(name, build, turret_centre=None):
    """Build a vehicle at every level and write <name>.far.bin and <name>.near.bin."""
    global LV, MODEL
    levels = []
    for LV in (0, 1, 2):
        MODEL = Model(); build(); levels.append(MODEL)
    scale = max(np.abs(p).max() for q in levels[0].pieces.values() for p in q.P) * 1.001
    os.makedirs(OUT, exist_ok=True); line = []
    placed = {p[0] for p in levels[0].places} | {t[0] for t in levels[0].tracks}
    heads = {}
    for f, lvs in (('near', (0,)), ('far', (1, 2))):
        blob, meshes = b'', []
        for lv in lvs:
            M = levels[lv]; done = {k: q.done() for k, q in M.pieces.items()}
            # Everything as it stands, to work out what's in shadow.
            X, XF, n = [], [], 0
            for nm, x, y, z, kd, flip, *_ in M.places:
                q = done[nm]
                if q is None: continue
                p = q['P'] * ([-1, 1, -1] if flip else [1, 1, 1]) + [x, y, z]; X.append(p); XF.append(q['F'] + n); n += len(p)
            for nm, x, links in M.tracks:
                q = done[nm]
                if q is None: continue
                for (y, z, a) in links[:: 1 if lv == 0 else 2]:
                    c, s = math.cos(a), math.sin(a)
                    p = np.column_stack([q['P'][:, 0] + x, q['P'][:, 1] * c + q['P'][:, 2] * s + y, -q['P'][:, 1] * s + q['P'][:, 2] * c + z]); X.append(p); XF.append(q['F'] + n); n += len(p)
            for nm, q in done.items():
                if q is None: continue
                if nm in placed: m = finish(q, None, False, lv=lv)
                else:
                    ex = X[:]; exf = XF[:]; k = n
                    for o, r in done.items():
                        if o != nm and o not in placed and r is not None and o not in M.info.get('loose', ()) :
                            keep = r['F'][r['mat'][r['F'][:, 0]] != CLEAR]; ex.append(r['P']); exf.append(keep + k); k += len(r['P'])
                    m = finish(q, (np.vstack(ex), np.vstack(exf)) if ex else None, True, lv=lv, room=M.info.get('room'))
                clear = m['mat'][m['F'][:, 0]] == CLEAR
                for tag, sel in (('', ~clear), ('+glass', clear)):
                    if not sel.any(): continue
                    F = m['F'][sel]; used, G = np.unique(F, return_inverse=True)
                    mm = {k: v[used] for k, v in m.items() if k != 'F'}; mm['F'] = G.reshape(-1, 3)
                    b, nv, ni = pack_mesh(mm, M, scale, nm not in placed)
                    meshes.append([nm + tag, lv, nv, ni]); blob += b; line.append(f'{nm}{tag}/{lv}:{ni // 3}')
        M = levels[0]
        head = dict(scale=round(float(scale), 6), meshes=meshes, hubs=[[round(float(v), 4) for v in h] for h in M.hubs], places=M.places,
                    tracks=[[a, b, c] for a, b, c in M.tracks], info=M.info)
        if f == 'near': head['places'] = head['tracks'] = head['hubs'] = []
        j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
        open(os.path.join(OUT, f'{name}.{f}.bin'), 'wb').write(np.array([len(j)], '<u4').tobytes() + j + blob)
        line.append(f'[{f} {(len(j) + len(blob)) // 1024} KB]')
    # Triangles as it's drawn, wheels and all.
    for lv in (0, 1, 2):
        M = levels[lv]; c = lambda nm: sum(len(f) for f in M.pieces[nm].F) if nm in M.pieces else 0
        line.append(f'L{lv} {sum(c(k) for k in M.pieces if k not in placed) + sum(c(p[0]) for p in M.places) + sum(c(t[0]) * len(t[2]) for t in M.tracks)}')
    print(name, ' '.join(line))
