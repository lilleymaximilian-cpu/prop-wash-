"""Sculpting: a solid is a function that is positive inside it; this turns one into a smooth mesh and cuts materials into the surface."""
import numpy as np
from skimage.measure import marching_cubes
from matplotlib.path import Path
def smin(a, b, k):
    """Overlap of two solids, with the edge between them rounded over about k metres."""
    h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * h * k / 6
def smax(a, b, k): return -smin(-a, -b, k)
def curve(pts):
    """A smooth line through (position, value) pairs that never overshoots them."""
    from scipy.interpolate import PchipInterpolator
    p = np.array(pts, float); f = PchipInterpolator(p[:, 0], p[:, 1]); return lambda t: f(np.clip(t, p[0, 0], p[-1, 0]))
def capsule(P, a, b, r0, r1=None):
    a, b = np.asarray(a, float), np.asarray(b, float); r1 = r0 if r1 is None else r1; d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1); return r0 + (r1 - r0) * t - np.linalg.norm(P - a - t[..., None] * d, axis=-1)
def ball(P, c, r):
    """An ellipsoid; r is a radius or three."""
    r = np.broadcast_to(np.asarray(r, float), 3); return (1 - np.linalg.norm((P - np.asarray(c, float)) / r, axis=-1)) * r.min()
def mesh(f, lo, hi, step):
    """Vertices, normals and triangles of the surface f = 0 inside the box lo to hi."""
    ax = [np.arange(a, b + step, step) for a, b in zip(lo, hi)]; g = np.empty([len(a) for a in ax], 'f4')
    for i, x in enumerate(ax[0]): g[i] = f(np.stack(np.broadcast_arrays(x, *np.meshgrid(ax[1], ax[2], indexing='ij')), -1))
    v, t, _, _ = marching_cubes(g, 0.); v = v * step + np.array(lo, float); return v, normals(f, v), t.astype(int)[:, ::-1]
def normals(f, v, e=.003):
    n = np.stack([f(v - e * d) - f(v + e * d) for d in np.eye(3)], -1); n /= np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]; return n
def orient(v, n, t):
    c = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); bad = (c * n[t].mean(1)).sum(1) < 0; t = t.copy(); t[bad] = t[bad][:, ::-1]; return t
def split(v, n, t, d):
    """Cuts triangles along d = 0 (a value for every vertex). Returns the new mesh and, for each triangle, whether it is on the inside, d > 0."""
    d = np.where(np.abs(d) < 1e-6, 1e-6, d); s = d[t] > 0; k = s.sum(1); keep = (k == 0) | (k == 3); T = [t[keep]]; side = [k[keep] == 3]; new_v, new_n, seen = [], [], {}; base = len(v)
    def mid(a, b):
        q = (a, b) if a < b else (b, a)
        if q not in seen: w = d[a] / (d[a] - d[b]); seen[q] = base + len(new_v); new_v.append(v[a] + (v[b] - v[a]) * w); m = n[a] + (n[b] - n[a]) * w; new_n.append(m / max(np.linalg.norm(m), 1e-9))
        return seen[q]
    extra, es = [], []
    for tri, sg, c in zip(t[~keep], s[~keep], k[~keep]):
        odd = int(np.argmax(sg if c == 1 else ~sg)); a, b, e = (int(tri[(odd + j) % 3]) for j in range(3)); p, q = mid(a, b), mid(a, e); extra += [(a, p, q), (p, b, e), (p, e, q)]; es += [c == 1, c != 1, c != 1]
    if extra: T.append(np.array(extra)); side.append(np.array(es)); v = np.vstack([v, new_v]); n = np.vstack([n, new_n])
    return v, n, np.vstack(T), np.concatenate(side)
def paint(v, n, t, base, regions):
    """regions: (material, function of vertices and normals that is positive inside the region). Later ones go on top. Returns {material: (v, n, triangles)}."""
    mat = np.zeros(len(t), int); names = [base] + [r[0] for r in regions]
    for i, (_, f) in enumerate(regions, 1):
        tag = np.arange(len(t)); v2, n2, t2, inside = _split_tagged(v, n, t, f(v, n), mat); v, n, t, mat = v2, n2, t2, inside[1]; mat = np.where(inside[0], i, mat)
    out = {}
    for i in np.unique(mat): out.setdefault(names[i], []).append(t[mat == i])
    return v, n, {k: np.vstack(x) for k, x in out.items()}
def _split_tagged(v, n, t, d, mat):
    side = np.zeros(0, bool); T, M = [], []
    for m in np.unique(mat):
        v2, n2, t2, s = split(v, n, t[mat == m], np.concatenate([d, np.zeros(len(v) - len(d))]) if len(v) > len(d) else d); T.append(t2); M.append(np.full(len(t2), m)); side = np.concatenate([side, s])
        d = np.concatenate([d, np.full(len(v2) - len(v), 1e-7)]) if len(v2) > len(v) else d; v, n = v2, n2
    return v, n, np.vstack(T), (side, np.concatenate(M))
def outline(pts, a, b, round_=0.):
    """Distance inside an outline drawn in the plane of axes a and b."""
    p = np.array(pts, float); path = Path(np.vstack([p, p[:1]]))
    def f(q):
        x = q[:, [a, b]]; d = np.full(len(x), 9.)
        for u, w in zip(p, np.roll(p, -1, 0)): e = w - u; k = np.clip(((x - u) @ e) / (e @ e), 0, 1); d = np.minimum(d, np.linalg.norm(x - u - k[:, None] * e, axis=1))
        return np.where(path.contains_points(x), d, -d) + round_
    return f
def put(M, v, n, parts, col=None, uv=1.):
    for m, t in parts.items():
        t = orient(v, n, t); u, inv = np.unique(t, return_inverse=True); M.tri_soup(m, v[u], n[u], v[u][:, [2, 1]] * uv, inv.ravel(), col)
def mirror(v, n, t):
    """The other half of something sculpted for x > 0."""
    k = np.array([-1, 1, 1]); return np.vstack([v, v * k]), np.vstack([n, n * k]), np.vstack([t, t[:, ::-1] + len(v)])

def thin(v, n, tri, share, floor=400):
    """Fewer triangles for the same shape. Edges stay exactly where they are, so neighbouring parts still meet."""
    import pyfqmr
    from scipy.spatial import cKDTree
    tri = np.asarray(tri).reshape(-1, 3)
    if len(tri) < floor: return v, n, tri, np.arange(len(v))
    u, inv = np.unique(tri, return_inverse=True); q = pyfqmr.Simplify(); q.setMesh(v[u].astype(float), inv.reshape(-1, 3)); q.simplify_mesh(target_count=max(floor, int(len(tri) * share)), aggressiveness=4, preserve_border=True, verbose=False)
    a, t, _ = q.getMesh(); t = np.asarray(t).reshape(-1, 3); near = u[cKDTree(v[u]).query(a)[1]]; return a, n[near], t, near
