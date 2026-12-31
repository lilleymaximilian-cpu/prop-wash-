"""Mesh toolkit: collects faces by material and writes a .glb. Metres, y up, x east, z south; the origin is OSGB 425600, 563950."""
import json, struct, math, os
import numpy as np
import mapbox_earcut as earcut
E0, N0 = 425600.0, 563950.0
HERE = os.path.dirname(os.path.abspath(__file__)); MODELS = os.path.join(HERE, '../assets/models')
V = lambda *a: np.array(a, float)
def unit(v): n = np.linalg.norm(v); return v / n if n else v

class Mesh:
    def __init__(s): s.m = {}
    def _b(s, mat): return s.m.setdefault(mat, dict(p=[], n=[], u=[], c=[], i=[]))
    def tri_soup(s, mat, P, Nn, U, I, col=None):
        b = s._b(mat); o = len(b['p']); b['p'] += list(map(tuple, P)); b['n'] += list(map(tuple, Nn)); b['u'] += list(map(tuple, U)); b['c'] += [tuple(col or (1, 1, 1, 1))] * len(P); b['i'] += [o + int(k) for k in I]
    def quad(s, mat, a, b, c, d, uv=None, col=None, n=None):
        """a b c d anticlockwise seen from the front. Texture coordinates are in metres along a-b and a-d."""
        a, b, c, d = map(np.asarray, (a, b, c, d)); nn = np.cross(b - a, d - a) if np.linalg.norm(b - a) > 1e-9 else np.cross(c - b, d - b); L = np.linalg.norm(nn)
        if L < 1e-10: return
        nn = nn / L if n is None else n
        if uv is None:
            w, h = np.linalg.norm(b - a), np.linalg.norm(d - a); ou, ov = (abs(a[0]) + abs(a[2])) % 7.2, a[1]; uv = [(ou, -ov), (ou + w, -ov), (ou + w, -ov - h), (ou, -ov - h)]
        s.tri_soup(mat, (a, b, c, d), [nn] * 4, uv, (0, 1, 2, 0, 2, 3), col)
    def box(s, mat, c, size, R=None, col=None, skip=''):
        """Box centred at c. R holds three rows: the box's own x, y and z directions. skip leaves out faces, from 'x X y Y z Z'."""
        R = np.eye(3) if R is None else np.asarray(R); c = np.asarray(c, float)
        if sorted(size)[1] < .21 and mat[-1] != '~': mat += '~'       # '~' marks fine detail, only drawn close up
        hx, hy, hz = [R[k] * size[k] / 2 for k in range(3)]
        for f, (o, u, v) in dict(X=(hx, -hz, hy), x=(-hx, hz, hy), Y=(hy, hx, -hz), y=(-hy, hx, hz), Z=(hz, hx, hy), z=(-hz, -hx, hy)).items():
            if f not in skip: q = c + o; s.quad(mat, q - u - v, q + u - v, q + u + v, q - u + v, col=col)
    def bar(s, mat, a, b, w, h=None, col=None, up=(0, 1, 0)):
        a, b = np.asarray(a, float), np.asarray(b, float); d = unit(b - a); up = np.asarray(up, float)
        if abs(d @ up) > .99: up = V(1, 0, 0)
        x = unit(np.cross(up, d)); s.box(mat, (a + b) / 2, (w, h or w, np.linalg.norm(b - a)), [x, np.cross(d, x), d], col)
    def tube(s, mat, pts, r, k=8, caps=True, col=None):
        """Round tube along points; r is one radius or one per point."""
        if np.max(r) < .06 and mat[-1] != '~': mat += '~'
        pts = np.asarray(pts, float); n = len(pts); r = np.full(n, r) if np.isscalar(r) else np.asarray(r); t = np.gradient(pts, axis=0); up = V(0, 1, 0) if abs(unit(t[0])[1]) < .95 else V(1, 0, 0); P, Q, U = [], [], []; L = 0
        for i in range(n):
            d = unit(t[i]); x = unit(np.cross(up, d)); y = np.cross(d, x); up = y; L += np.linalg.norm(pts[i] - pts[i - 1]) if i else 0
            for j in range(k + 1):
                a = j / k * 2 * math.pi; q = x * math.cos(a) + y * math.sin(a); P.append(pts[i] + q * r[i]); Q.append(q); U.append((j / k * 2 * math.pi * max(r[i], .05), L))
        I = []
        for i in range(n - 1):
            for j in range(k): a = i * (k + 1) + j; I += [a, a + 1, a + k + 2, a, a + k + 2, a + k + 1]
        s.tri_soup(mat, P, Q, U, I, col)
        if caps:
            for i, sg in ((0, -1), (n - 1, 1)):
                if r[i] < .002: continue
                d = unit(t[i]) * sg; R = [P[i * (k + 1) + j] for j in range(k)]; s.tri_soup(mat, [pts[i]] + R, [d] * (k + 1), [(0, 0)] * (k + 1), sum([[0, 1 + j, 1 + (j + 1) % k] if sg > 0 else [0, 1 + (j + 1) % k, 1 + j] for j in range(k)], []), col)
    def cyl(s, mat, c, r, h, k=16, r2=None, col=None): c = np.asarray(c, float); s.tube(mat, [c, c + V(0, h, 0)], [r, r if r2 is None else r2], k, True, col)
    def flat(s, mat, poly, y, up=True, holes=(), col=None):
        """Horizontal polygon. y is a height, or a function of x and z."""
        rings = [np.asarray(r, float)[:, :2] for r in (poly, *holes)]; rings = [r[:-1] if np.allclose(r[0], r[-1]) else r for r in rings]
        P = np.vstack(rings); P = P.astype(float); I = earcut.triangulate_float64(P, np.cumsum([len(r) for r in rings])).astype(int); f = y if callable(y) else (lambda x, z: y)
        L = P.tolist(); Q = [(x, f(x, z), z) for x, z in L]; T = I.reshape(-1, 3); a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]); T = np.where((area > 0)[:, None] == up, T[:, ::-1], T)
        Nn = [tuple(unit(V(f(x - 1, z) - f(x + 1, z), 2, f(x, z - 1) - f(x, z + 1)))) for x, z in L] if callable(y) else [(0, 1 if up else -1, 0)] * len(Q)
        s.tri_soup(mat, Q, Nn, [(x, z) for x, z in P], T.ravel(), col)
    def wall(s, mat, ring, y0, y1, closed=True, col=None):
        """Walls round a ring whose outside is on the right-hand side going round (see ccw)."""
        r = [tuple(p[:2]) for p in ring]; r = r[:-1] if closed and np.allclose(r[0], r[-1]) else r; L = 0
        for i in range(len(r) if closed else len(r) - 1):
            a, b = r[i], r[(i + 1) % len(r)]; w = math.dist(a, b); f0 = y0 if callable(y0) else lambda x, z: y0
            s.quad(mat, V(a[0], f0(*a), a[1]), V(b[0], f0(*b), b[1]), V(b[0], y1, b[1]), V(a[0], y1, a[1]), [(L, -f0(*a)), (L + w, -f0(*b)), (L + w, -y1), (L, -y1)], col); L += w
    def add(s, o, M=None):
        R, t = (np.eye(3), np.zeros(3)) if M is None else M
        for k, b in o.m.items():
            if b['p']: d = s._b(k); n = len(d['p']); d['p'] += list(map(tuple, np.asarray(b['p']) @ R + t)); d['n'] += list(map(tuple, np.asarray(b['n']) @ R)); d['u'] += b['u']; d['c'] += b['c']; d['i'] += [n + i for i in b['i']]
    def tris(s): return sum(len(b['i']) // 3 for b in s.m.values())
    def save(s, name, cell=70., fine=True):
        """Writes the model as blocks `cell` metres across, so the game can skip those out of view. Fine detail goes in blocks of its own."""
        os.makedirs(MODELS, exist_ok=True); B = bytearray(); mats = []; ids = {}
        g = dict(asset=dict(version='2.0'), extensionsUsed=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[])
        def acc(a, ct, ty, tgt, mm=False, norm=False, stride=0):
            while len(B) % 4: B.append(0)
            g['bufferViews'].append(dict(buffer=0, byteOffset=len(B), byteLength=a.nbytes, target=tgt)); B.extend(a.tobytes()); d = dict(bufferView=len(g['bufferViews']) - 1, componentType=ct, count=len(a), type=ty)
            if norm: d['normalized'] = True
            if stride: g['bufferViews'][-1]['byteStride'] = stride
            if mm: d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
            g['accessors'].append(d); return len(g['accessors']) - 1
        blocks = {}
        for k in sorted(s.m):
            b = s.m[k]
            if not b['i']: continue
            P, Nn, U, C = np.array(b['p'], 'f4'), np.array(b['n']), np.array(b['u'], 'f4'), np.array(b['c']); I = np.array(b['i'], 'u4').reshape(-1, 3); m = k.rstrip('~'); f = k[-1] == '~' and fine; cc = P[I].mean(1); key = np.floor(cc[:, [0, 2]] / cell).astype(int) if cell else np.zeros((len(I), 2), int)
            for q in np.unique(key, axis=0): t = I[(key == q).all(1)]; u, inv = np.unique(t, return_inverse=True); blocks.setdefault((f, *map(int, q)), {}).setdefault(m, []).append((P[u], Nn[u], U[u], C[u], inv.ravel()))
        for (f, x, z), M in sorted(blocks.items()):
            pr = []
            for m, parts in M.items():
                o = np.cumsum([0] + [len(p[0]) for p in parts]); P, Nn, U, C = [np.concatenate([p[j] for p in parts]) for j in range(4)]; I = np.concatenate([p[4] + o[j] for j, p in enumerate(parts)]).astype('u4')
                at = dict(POSITION=acc(P, 5126, 'VEC3', 34962, True), NORMAL=acc(np.pad(np.round(Nn * 127).astype('i1'), ((0, 0), (0, 1))), 5120, 'VEC3', 34962, norm=True, stride=4), TEXCOORD_0=acc(U, 5126, 'VEC2', 34962))
                if not (C == 1).all(): at['COLOR_0'] = acc(np.round(np.clip(C, 0, 1) * 65535).astype('u2'), 5123, 'VEC4', 34962, norm=True)
                if m not in ids: ids[m] = len(ids); g['materials'].append(dict(name=m))
                pr.append(dict(attributes=at, indices=acc(I, 5125, 'SCALAR', 34963), material=ids[m]))
            nm = f'{"fine" if f else "block"}_{x}_{z}'; g['meshes'].append(dict(name=nm, primitives=pr)); g['nodes'].append(dict(name=nm, mesh=len(g['meshes']) - 1)); g['scenes'][0]['nodes'].append(len(g['nodes']) - 1)
        while len(B) % 4: B.append(0)
        g['buffers'] = [dict(byteLength=len(B))]; j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
        open(f'{MODELS}/{name}.glb', 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(B), 0x004E4942) + bytes(B)); print(f'{name:22s}{s.tris():8d} triangles in {len(blocks)} blocks', flush=True)

def ccw(ring):
    """Orders a ring of (x, z) so that wall() faces outwards."""
    r = [tuple(map(float, p[:2])) for p in ring]; r = r[:-1] if np.allclose(r[0], r[-1]) else r; a = sum(r[i][0] * r[(i + 1) % len(r)][1] - r[(i + 1) % len(r)][0] * r[i][1] for i in range(len(r))); return r if a < 0 else r[::-1]

class Face:
    """A flat piece of wall to put things on: u along it (m), v up from its foot, d out from it."""
    def __init__(s, M, a, b, y0): s.M, s.a, s.b = M, V(a[0], y0, a[1]), V(b[0], y0, b[1]); s.w = float(np.linalg.norm(s.b - s.a)); s.x = unit(s.b - s.a); s.y = V(0, 1, 0); s.n = np.cross(s.x, s.y); s.R = [s.x, s.y, s.n]
    def at(s, u, v, d=0.): return s.a + s.x * u + s.y * v + s.n * d
    def rect(s, mat, u0, v0, u1, v1, d=0., col=None, uv=None):
        if u1 - u0 > 1e-4 and v1 - v0 > 1e-4: s.M.quad(mat, s.at(u0, v0, d), s.at(u1, v0, d), s.at(u1, v1, d), s.at(u0, v1, d), uv or [(u0, -v0 - s.a[1]), (u1, -v0 - s.a[1]), (u1, -v1 - s.a[1]), (u0, -v1 - s.a[1])], col)
    def box(s, mat, u0, v0, u1, v1, d0, d1, col=None, skip='z'): s.M.box(mat, s.at((u0 + u1) / 2, (v0 + v1) / 2, (d0 + d1) / 2), (u1 - u0, v1 - v0, d1 - d0), s.R, col, skip)
    def holes(s, mat, H, u0, v0, u1, v1, deep=.2, reveal=None, d=0., col=None):
        """Wall from (u0,v0) to (u1,v1) with real rectangular openings cut through it, each `deep` metres deep."""
        U = sorted({u0, u1, *[min(max(h[k], u0), u1) for h in H for k in (0, 2)]}); Vv = sorted({v0, v1, *[min(max(h[k], v0), v1) for h in H for k in (1, 3)]})
        for j in range(len(Vv) - 1):
            y = (Vv[j] + Vv[j + 1]) / 2; run = None
            for i in range(len(U) - 1):
                x = (U[i] + U[i + 1]) / 2; solid = not any(h[0] < x < h[2] and h[1] < y < h[3] for h in H)
                if solid and run is None: run = U[i]
                if not solid and run is not None: s.rect(mat, run, Vv[j], U[i], Vv[j + 1], d, col); run = None
            if run is not None: s.rect(mat, run, Vv[j], U[-1], Vv[j + 1], d, col)
        for a, b, c, e in H:
            A = s.at; m = reveal or mat; q = d - deep; s.M.quad(m, A(a, b, d), A(c, b, d), A(c, b, q), A(a, b, q), col=col); s.M.quad(m, A(a, e, q), A(c, e, q), A(c, e, d), A(a, e, d), col=col); s.M.quad(m, A(a, b, d), A(a, b, q), A(a, e, q), A(a, e, d), col=col); s.M.quad(m, A(c, b, q), A(c, b, d), A(c, e, d), A(c, e, q), col=col)
    def window(s, u0, v0, u1, v1, d=-.15, frame='alu_dark', nx=1, ny=1, bar=.05, edge=.07, glass='glass', splits=None, seed=0, col=None):
        """Framed glazing. The glass carries a room number in its colour, for the rooms seen behind it."""
        r = ((math.sin((s.at(u0, v0) @ V(12.9898, 78.233, 37.719)) + seed) * 43758.5453) % 1 + 1) % 1; w, h = u1 - u0, v1 - v0; s.rect(glass, u0, v0, u1, v1, d, (r, min(w / 10, 1), min(h / 10, 1), 1), [(0, 0), (w, 0), (w, h), (0, h)]); t = .06
        for a, b, c, e in ((u0, v0, u1, v0 + edge), (u0, v1 - edge, u1, v1), (u0, v0 + edge, u0 + edge, v1 - edge), (u1 - edge, v0 + edge, u1, v1 - edge)): s.box(frame, a, b, c, e, d, d + t, col)
        for i in range(1, nx): x = u0 + w * i / nx; s.box(frame, x - bar / 2, v0 + edge, x + bar / 2, v1 - edge, d, d + t * .8, col, 'zyY')
        for y in (splits if splits is not None else [i / ny for i in range(1, ny)]): y = v0 + h * y; s.box(frame, u0 + edge, y - bar / 2, u1 - edge, y + bar / 2, d, d + t * .8, col, 'zxX')
    def rail(s, u0, u1, v, d0, d1, h=1.1, kind='glass'):
        """Balcony: slab, and a glass or bar balustrade on three sides."""
        s.box('concrete', u0, v - .2, u1, v, d0, d1, skip=''); 
        for a, b in (((u0, d1), (u1, d1)), ((u0, d0), (u0, d1)), ((u1, d0), (u1, d1))):
            A, B = s.at(a[0], v, a[1] - (.05 if a[1] == d1 else 0)), s.at(b[0], v, b[1] - .05); s.M.bar('steel', A + V(0, h, 0), B + V(0, h, 0), .05, .04)
            if kind == 'glass': o = V(0, .06, 0); t = V(0, h - .03, 0); s.M.quad('clear', A + o, B + o, B + t, A + t)
            else:
                n = max(1, int(np.linalg.norm(B - A) / .13))
                for i in range(n + 1): q = A + (B - A) * i / n; s.M.bar('steel', q, q + V(0, h, 0), .016)
