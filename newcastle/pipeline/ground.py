"""Step 3: every surface you can drive or walk on, cut from one height field.

All the ground (carriageways, kerbs, pavements, grass, water) is one flat jigsaw of polygons cut on
a 4 m grid, and every corner takes its height from the same field H, so neighbouring surfaces always
meet. Bridges are separate decks with their own heights; tunnels are separate tubes.
"""
import pickle, json, collections, time, os, sys
import pyarrow.parquet as pq
import shapely
from shapely.ops import unary_union
from shapely import STRtree
import mapbox_earcut as earcut
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt
from common import *
from chunkio import *
import terrain

ASPHALT, SERVICE, PEDS, FLAGS, KERB, GRASS, YARD, SETTS, BALLAST, CONCRETE, STONE, BRICK, BED, PARAPET, STEEL = range(15)
LOWER = {ASPHALT, SERVICE, SETTS}
UP = 0.10                 # kerb height
WATER = 1.2               # the river's level (m ODN), about mid-tide
DECK = 0.8                # thickness of a road deck

t0 = time.time()
def log(*a): print(f'[{time.time()-t0:5.1f}s]', *a, flush=True)
def rect(g, x0, y0, x1, y1):
    try: return shapely.clip_by_rect(g, x0, y0, x1, y1)
    except shapely.errors.GEOSException: return g.buffer(0).intersection(shapely.box(x0, y0, x1, y1))
polys = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 0.02]

net = pickle.load(open(WORK / 'network.pkl', 'rb'))
ws, foot, P, Z, E, W, kind = (net[k] for k in ('net', 'foot', 'P', 'z', 'E', 'W', 'kind'))
AREA = shapely.box(X0, Y0, X1, Y1)

BOX = shapely.box(LON0 - .008, LAT0 - .008, LON1 + .008, LAT1 + .008)      # some shapes (the sea) go on for miles
def load(ty):
    out = []
    for r in pq.read_table(RAW / f'overture-{ty}.parquet').to_pylist():
        g = shapely.from_wkb(r['geometry'])
        g = (g if g.is_valid else g.buffer(0)).intersection(BOX) if g.geom_type != 'Point' else g
        if g.is_empty: continue
        g = shapely.transform(g, lambda c: np.column_stack(to_local(c[:, 0], c[:, 1])))
        r['g'] = g if g.is_valid else g.buffer(0)
        r['tags'] = dict(r.get('source_tags') or [])
        out.append(r)
    return out

# ---------------------------------------------------------------- runs of each way by what carries them
first = {}
byway = collections.defaultdict(list)
for k, i in enumerate(W): byway[i].append(k)
runs = []          # (way index, kind, [sample indices])
for i, ks in byway.items():
    cur = [E[ks[0]][0]]; kd = kind[ks[0]]
    for k in ks:
        a, b = E[k]
        if kind[k] != kd or a != cur[-1]:
            if len(cur) > 1: runs.append((i, kd, cur))
            cur, kd = [a], kind[k]
        cur.append(b)
    if len(cur) > 1: runs.append((i, kd, cur))
line = lambda idx: shapely.LineString(P[idx])

# ---------------------------------------------------------------- flat polygons
def corridor(sel, pad=0.0, cap='round'):
    g = [line(idx).buffer(ws[i]['w'] / 2 + pad, cap_style=cap, quad_segs=4) for i, k, idx in runs if sel(ws[i], k, i)]
    return unary_union(g) if g else shapely.Polygon()

blds = [r for r in load('building') if r['g'].geom_type in ('Polygon', 'MultiPolygon')]
STAY = ('roof',)
solid = [r['g'] for r in blds if r['class'] not in STAY and (r['tags'].get('layer') or 0) in (0, '0')]
bt = STRtree(solid)
main = lambda w: w['cls'] in ('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street')
setts = lambda w: w['tags'].get('surface') in ('sett', 'cobblestone', 'unhewn_cobblestone')
G = 0
car = corridor(lambda w, k, i: k == G and main(w))
# Rounded corners at junctions, but no tarmac across the bank between two roads at different levels.
car0 = car; fill = car.buffer(4, quad_segs=5).buffer(-4, quad_segs=5).difference(car)
rs_ = [(P[s], Z[s]) for i, k, idx in runs if k == G and main(ws[i]) for s in idx]; rt_ = cKDTree(np.array([q[0] for q in rs_])); rz_ = np.array([q[1] for q in rs_]); keep_ = []
for q in getattr(fill, 'geoms', [fill]):
    if q.is_empty or q.geom_type != 'Polygon': continue
    if q.area > 4: near_ = [j for v in np.array(q.exterior.coords)[::3] for j in rt_.query_ball_point(v, 7)]
    else: near_ = rt_.query_ball_point(np.array(q.centroid.coords[0]), 9)
    if len(near_) < 2 or np.ptp(rz_[near_]) < 1.5: keep_.append(q)
car = unary_union([car, *[q.buffer(.02) for q in keep_]])
svc = corridor(lambda w, k, i: k == G and w['cls'] == 'service')
svc = svc.buffer(2).buffer(-2)
ped = corridor(lambda w, k, i: k == G and w['cls'] == 'pedestrian')
sett = corridor(lambda w, k, i: k == G and main(w) and setts(w))
rail = corridor(lambda w, k, i: k == G and w['rail'], pad=0.6).buffer(1.5).buffer(-1.5)
log('corridors')

lu, land, water, infra = load('land_use'), load('land'), load('water'), load('infrastructure')
area_of = lambda rs, f: unary_union([r['g'].buffer(0) for r in rs if f(r) and r['g'].geom_type in ('Polygon', 'MultiPolygon')])
river = area_of(water, lambda r: r['class'] in ('river', 'sea')).intersection(AREA)
# Jetties drawn as thin outlines in the river: open water here, with the timber deck itself built by hand.
jetty = [q.convex_hull for q in polys(river.buffer(5).buffer(-5).difference(river)) if q.area > 400] if 'polys' in globals() else [q.convex_hull for q in getattr(river.buffer(5).buffer(-5).difference(river), 'geoms', []) if q.area > 400]
river = unary_union([river, *jetty])
pond = area_of(water, lambda r: r['class'] in ('pond', 'basin', 'water')).intersection(AREA)
peda = area_of(lu, lambda r: r['class'] in ('pedestrian', 'plaza')).intersection(AREA)
grass = area_of(lu, lambda r: r['class'] in ('grass', 'garden', 'park', 'playground', 'pitch', 'cemetery', 'grave_yard', 'flowerbed', 'recreation_ground', 'allotments', 'orchard', 'wilderness_area'))
grass = unary_union([grass, area_of(land, lambda r: r['class'] in ('wood', 'forest', 'scrub'))]).intersection(AREA)
park = area_of(infra, lambda r: r['class'] in ('parking',) and r['tags'].get('parking') in (None, 'surface', 'street_side', 'lane')).intersection(AREA)

# Buildings are in the way of roads whose width we had to guess: the road gives way, unless it runs right through.
near = unary_union([g for g in solid]).buffer(0.25)
throughs = []
for i, k, idx in runs:
    w = ws[i]
    if k != G or w['rail']: continue
    ln = line(idx); q = bt.query(ln)
    inside = unary_union([ln.intersection(solid[j]) for j in q]) if len(q) else None
    if inside is not None and inside.length > 1.0:
        throughs.append(inside.buffer((w['w'] + .8 if main(w) else min(w['w'], 6.4)) / 2 + 0.3, cap_style='flat').union(inside.buffer(1.5)))
passage = unary_union(throughs) if throughs else shapely.Polygon()
near = near.difference(passage)
car, svc, ped = car.difference(near), svc.difference(near), ped.difference(near)
pickle.dump(dict(passage=passage, car=car, svc=svc, ped=ped), open(WORK / 'polys.pkl', 'wb'))

# Where tunnels surface, and just under the ends of bridges, the ground is cut away.
deg = collections.defaultdict(set)
for (a, b), k in zip(E, kind): deg[a].add(k); deg[b].add(k)
surf_ = corridor(lambda w, k, i: k == G and not w['rail'], pad=.3); cut, tubes = [], []; opened = net.get('opened', set())
for i, k, idx in runs:
    if k != -1 or ws[i]['rail']: continue
    ln = line(idx); half = ws[i]['w'] / 2 + 0.6
    for e, r in ((idx[0], ln), (idx[-1], ln.reverse())):
        if G in deg[e]: cut.append(shapely.ops.substring(r, 0, min(9, r.length)).buffer(half, cap_style='flat'))
    for a, b in zip(idx, idx[1:]):       # stretches found (on the first pass) to have too little ground over them are open cuttings
        if a in opened and b in opened: cut.append(shapely.LineString([P[a], P[b]]).buffer(half, cap_style='square').difference(surf_))
for i, k, idx in runs:
    if k != 1 or ws[i]['rail']: continue
    ln = line(idx)
    for e, r in ((idx[0], ln), (idx[-1], ln.reverse())):
        if G in deg[e]: cut.append(shapely.ops.substring(r, 0, min(2.6, r.length)).buffer(ws[i]['w'] / 2 + 0.3, cap_style='flat'))
cut = unary_union(cut) if cut else shapely.Polygon()

wet = unary_union([river, pond]).simplify(.1)
car, svc, ped = (g.simplify(0.04).buffer(0) for g in (car, svc, ped))
lower = unary_union([car, svc]).difference(wet)
kerbs = lower.buffer(0.16, join_style='mitre', mitre_limit=2).difference(lower)
flags = car.buffer(3.0, quad_segs=3)
layers = []
def lay_down(mat, g):
    layers.append([mat, g])
lay_down(SETTS, sett.intersection(car)); lay_down(ASPHALT, car); lay_down(SERVICE, svc)
lay_down(PEDS, ped.union(peda)); lay_down(BALLAST, rail); lay_down(KERB, kerbs)
lay_down(SERVICE, park.difference(car.buffer(1.2)))
lay_down(FLAGS, flags); lay_down(GRASS, grass); lay_down(YARD, AREA)
used = unary_union([wet, cut])
for l in layers:
    g = l[1].difference(used).intersection(AREA)
    l[1] = g; used = unary_union([used, g])
log('surfaces', [(m, round(g.area)) for m, g in layers])

# ---------------------------------------------------------------- the height field
gx, gy = np.meshgrid(np.arange(X0, X1 + 1, CELL), np.arange(Y0, Y1 + 1, CELL))
H = terrain.grid()
shapely.prepare(wet)
inw = shapely.contains_xy(wet.buffer(3.5), gx, gy)
# Quay walls are vertical, but the LIDAR smears them: carry the level of the quayside out to its edge.
_, (jj, ii) = distance_transform_edt(inw, return_indices=True)
H = np.where(inw, np.maximum(H[jj, ii], WATER + 1.4), H)
# The Swing Bridge's pier stands on a long masonry island, which the survey leaves at river level.
for q_ in getattr(AREA.difference(river), 'geoms', []):
    if 300 < q_.area < 6000 and river.buffer(1).contains(shapely.LineString(q_.exterior.coords)) : H = np.where(shapely.contains_xy(q_.buffer(6), gx, gy), WATER + 3.4, H); log('island', round(q_.area))
pts, pz, ph = [], [], []
for i, k, idx in runs:
    if k == -1: continue
    w = ws[i]
    if k == G:
        for s in idx: pts.append(P[s]); pz.append(Z[s]); ph.append(w['w'] / 2)
    elif not w['rail']:
        for e, r in ((idx[0], idx), (idx[-1], idx[::-1])):
            if G not in deg[e]: continue
            d = 0
            for a, b in zip(r, r[1:]):
                d += float(np.hypot(*(P[a] - P[b])))
                if d > 4: break
                pts.append(P[b]); pz.append(Z[b] - 0.06 * d); ph.append(w['w'] / 2)
pts, pz, ph = np.array(pts), np.array(pz), np.array(ph)
q = np.column_stack([gx.ravel(), gy.ravel()])
d, j = cKDTree(pts).query(q, k=14, distance_upper_bound=24)
ok = np.isfinite(d); j = np.where(ok, j, 0)
e = np.where(ok, np.maximum(d - ph[j], 0), 1e3)           # distance outside each road's edge
wgt = np.where(ok, 1 / (0.35 + d * 0.15 + e) ** 4, 0)
road = (wgt * pz[j]).sum(1) / np.maximum(wgt.sum(1), 1e-12)
m = e.min(1)
f = np.clip((m - 3.2) / 6.0, 0, 1); f = f * f * (3 - 2 * f)
f = np.where(m > 900, 1, f).reshape(H.shape); road = road.reshape(H.shape)
raw = H.copy()
H = np.where(f < 1, road * (1 - f) + H * f, H).astype(np.float64)
def corners(p):
    u = (p - [X0, Y0]) / CELL; i = np.clip(u.astype(int), 0, [NX - 2, NY - 2]); u = u - i; n = i[:, 1] * NX + i[:, 0]
    return np.column_stack([n, n + 1, n + NX, n + NX + 1]), np.column_stack([(1 - u[:, 0]) * (1 - u[:, 1]), u[:, 0] * (1 - u[:, 1]), (1 - u[:, 0]) * u[:, 1], u[:, 0] * u[:, 1]])
def fit(H):
    """Move the grid as little as needed for its surface to pass through the roads that lie on it, above all where they meet a bridge or a tunnel."""
    import scipy.sparse as sp
    from scipy.sparse.linalg import spsolve
    p, z, w = [], [], []
    for i, k, idx in runs:
        if k != G or ws[i]['rail']: continue
        q, h = P[idx], Z[idx]; t = np.gradient(q, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]; nr = np.column_stack([-t[:, 1], t[:, 0]])
        ends = np.array([len(deg[s]) > 1 for s in idx]); near_ = np.array([ends[max(0, a - 2):a + 3].any() for a in range(len(idx))])
        for o in (0, .33, -.33): p.append(q + nr * ws[i]['w'] * o); z.append(h); w.append(np.where(near_, 6.0, 1.0) * (1 if o == 0 else .5))
        m_ = (q[1:] + q[:-1]) / 2; p.append(m_); z.append((h[1:] + h[:-1]) / 2); w.append(np.ones(len(m_)))
        # Carry the road's level on past its end, so the last cell before a deck or a tunnel is flat to it.
        for a, b in ((0, 1), (-1, -2)):
            if ends[a]:
                for e_ in (1.5, 3.0):
                    d_ = q[a] - q[b]; d_ = d_ / max(np.hypot(*d_), .3); far = min(3, len(idx) - 1) * (1 if a == 0 else -1) + a; g_ = np.clip((h[a] - h[far]) / max(np.hypot(*(q[a] - q[far])), 1.0), -.15, .15)
                    for o in (-.33, 0, .33): p.append((q[a] + d_ * e_ + nr[a] * ws[i]['w'] * o)[None]); z.append(np.array([h[a] + g_ * e_])); w.append(np.array([3.0]))
    # Over a tunnel the ground stays above its roof.
    gr_ = cKDTree(np.concatenate(p))      # but never at the cost of a road on the surface
    for i, k, idx in runs:
        if k != -1 or ws[i]['rail']: continue
        q = P[idx]; s_ = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; in_ = np.ones(len(idx), bool)
        if G in deg[idx[0]]: in_ &= s_ > 8.5
        if G in deg[idx[-1]]: in_ &= s_ < s_[-1] - 8.5
        for o in (-.6, 0, .6):
            t = np.gradient(q, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]; r = (q + np.column_stack([-t[:, 1], t[:, 0]]) * ws[i]['w'] * o)[in_]; far_ = gr_.query(r)[0] > 7 if len(r) else in_[:0]; zt_ = Z[idx][in_][far_]; r = r[far_]
            if len(r): cc, vv = corners(np.clip(r, [X0, Y0], [X1 - .01, Y1 - .01])); p.append(r); z.append(np.maximum((H.ravel()[cc] * vv).sum(1), zt_ + 5.6)); w.append(np.full(len(r), 3.0))
    p, z, w = np.concatenate(p), np.concatenate(z), np.concatenate(w); ok = (p[:, 0] > X0) & (p[:, 0] < X1) & (p[:, 1] > Y0) & (p[:, 1] < Y1); p, z, w = p[ok], z[ok], w[ok]
    c, v = corners(p); A = sp.csr_matrix((v.ravel(), (np.repeat(np.arange(len(p)), 4), c.ravel())), (len(p), H.size)); n = H.size; g = np.arange(n).reshape(H.shape); I = []
    for a, b in ((g[:, :-1], g[:, 1:]), (g[:-1], g[1:])): I.append(sp.csr_matrix((np.r_[np.ones(a.size), -np.ones(a.size)], (np.r_[np.arange(a.size)] .tolist() * 2, np.r_[a.ravel(), b.ravel()])), (a.size, n)))
    L = sp.vstack(I); res = z - A @ H.ravel(); w = w / (1 + (res / 2.5) ** 2); W_ = sp.diags(w)
    dH = spsolve((A.T @ W_ @ A + .03 * L.T @ L + .01 * sp.eye(n)).tocsc(), A.T @ (w * res))
    log(f'ground fitted to roads: miss {np.percentile(np.abs(res), 99):.2f} -> {np.percentile(np.abs(res - A @ dH), 99):.2f} m (99%)'); return H + dH.reshape(H.shape)
H = fit(H)
# A road the ground still can't reach is carried on a short deck: mark it and start again (at most three times).
hgt = lambda q: (lambda c, v: (H.ravel()[c] * v).sum(1))(*corners(q))
tries = int(os.environ.get('GROUND_PASS', 0)); moved = 0
for e_, (a, b) in enumerate(E):
    if kind[e_] != G or ws[W[e_]]['rail']: continue
    m_ = (P[a] + P[b]) / 2
    if X0 + 5 < m_[0] < X1 - 5 and Y0 + 5 < m_[1] < Y1 - 5 and (Z[a] + Z[b]) / 2 - hgt(m_[None])[0] > .7: net['kind'][e_] = 1; moved += 1
if tries == 0:
    thin = set()
    for i, k, idx in runs:
        if k == -1 and not ws[i]['rail']:
            u_ = np.clip(P[idx], [X0, Y0], [X1 - .01, Y1 - .01]); thin |= {s for s, c_ in zip(idx, hgt(u_) - Z[idx] < 4.9) if c_}
    net['opened'] = thin; moved += len(thin) > 0
elif not opened: net['opened'] = opened
if moved and tries < 3 and __name__ == '__main__':
    log(f'{moved} pieces of road moved on to decks, {len(net.get("opened", ()))} tunnel points opened up'); pickle.dump(net, open(WORK / 'network.pkl', 'wb')); os.environ['GROUND_PASS'] = str(tries + 1); os.execv(sys.executable, [sys.executable, __file__])
H = fit(H)
# Decks and tunnels ease on to the ground as it was finally built.
ZD = {}
for r_, (i, k, idx) in enumerate(runs):
    h = Z[idx].copy()
    if k != G and not ws[i]['rail']:
        sd_ = np.r_[0, np.cumsum(np.hypot(*np.diff(P[idx], axis=0).T))]
        off_ = [(sd_[a], np.clip(hgt(P[s][None])[0] - Z[s], -.8, .8)) for a, s in enumerate(idx) if G in deg[s] and X0 < P[s][0] < X1 and Y0 < P[s][1] < Y1]
        if off_:
            wt_ = np.array([np.clip(1 - np.abs(sd_ - a) / 14, 0, 1) for a, _ in off_]); wt_ = wt_ * wt_ * (3 - 2 * wt_); h += (wt_ * np.array([o for _, o in off_])[:, None]).sum(0) / np.maximum(1, wt_.sum(0))
    ZD[r_] = h
np.save(WORK / 'H.npy', H)

def hat(x, y):
    u = (np.asarray(x) - X0) / CELL; v = (np.asarray(y) - Y0) / CELL
    i = np.clip(u.astype(int), 0, NX - 2); j = np.clip(v.astype(int), 0, NY - 2); u = u - i; v = v - j
    return (H[j, i] * (1 - u) + H[j, i + 1] * u) * (1 - v) + (H[j + 1, i] * (1 - u) + H[j + 1, i + 1] * u) * v

if __name__ == '__main__':
    HY, HX = np.gradient(H, CELL)
    def nat(x, y):
        i = np.clip(np.round((np.asarray(x) - X0) / CELL).astype(int), 0, NX - 1); j = np.clip(np.round((np.asarray(y) - Y0) / CELL).astype(int), 0, NY - 1)
        n = np.stack([-HX[j, i], -HY[j, i], np.ones(len(i))], 1); return n / np.linalg.norm(n, axis=1)[:, None]

    # ------------------------------------------------------------ cutting on the grid
    def clip(g, x, y, s, out):
        """Quarter a polygon until each piece sits in one 4 m cell."""
        if g.is_empty: return
        if g.area > s * s - 1e-6:
            if s == CELL: out.append((x, y, None))
            else: out.append((x, y, s))
            return
        if s == CELL:
            for p in polys(g): out.append((x, y, p))
            return
        h = s / 2
        for a, b in ((0, 0), (h, 0), (0, h), (h, h)):
            c = rect(g, x + a, y + b, x + a + h, y + b + h)
            if not c.is_empty: clip(c, x + a, y + b, h, out)

    class Mesh:
        """Triangles gathered per chunk and material."""
        def __init__(self): self.c = collections.defaultdict(lambda: collections.defaultdict(lambda: ([], [], [])))
        def add(self, key, mat, xyz, n, tri):
            v, nn, t = self.c[key][mat]
            base = sum(len(a) for a in v); v.append(np.asarray(xyz, float)); nn.append(np.asarray(n, float)); t.append(np.asarray(tri, np.int64).reshape(-1, 3) + base)
        def store(self, st, name):
            tris = 0
            for key, mats in self.c.items():
                V, N, T, groups, base, at = [], [], [], [], 0, 0
                for mat in sorted(mats):
                    v, n, t = (np.concatenate(a) for a in mats[mat])
                    p = pack_pos(key, v[:, 0], v[:, 1], v[:, 2]); nn = pack_n(n[:, 0], n[:, 1], n[:, 2])
                    u, inv = np.unique(np.hstack([p.astype(np.int32), nn.astype(np.int32)]), axis=0, return_inverse=True); inv = inv.ravel()
                    t = inv[t]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
                    V.append(u[:, :3].astype(np.int16)); N.append(u[:, 3:].astype(np.int8)); T.append(t + base)
                    groups.append([int(mat), at, int(t.size)]); base += len(u); at += t.size; tris += len(t)
                T = np.concatenate(T)
                st.add(key, name, pos=np.concatenate(V), nor=np.concatenate(N), idx=T.astype(np.uint16 if base < 65536 else np.uint32), groups=groups)
            return tris

    def tri2d(p):
        rings = [np.array(r.coords)[:-1] for r in (p.exterior, *p.interiors)]
        rings = [r for r in rings if len(r) > 2]
        v = np.concatenate(rings); return v, earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype(np.uint32)).reshape(-1, 3), rings
    def upward(v, t):
        a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
        s = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
        t = t[np.abs(s) > 1e-7]; s = s[np.abs(s) > 1e-7]
        return np.where((s > 0)[:, None], t, t[:, [0, 2, 1]])

    M = Mesh(); st = Store()
    lowb = lower.boundary; shapely.prepare(lowb)
    wetb = wet.boundary; shapely.prepare(wetb)
    cutb = cut.boundary if not cut.is_empty else shapely.LineString(); shapely.prepare(cutb); shapely.prepare(lower)
    def raise_(mat, v):
        if mat in LOWER: return np.zeros(len(v))
        if mat == BALLAST: return np.full(len(v), 0.04)
        if mat == PEDS: return UP * np.clip(shapely.distance(car, shapely.points(v)) / 2.5, 0, 1)
        return np.full(len(v), UP)
    shapely.prepare(car)
    inside = unary_union([g.buffer(-0.5) for g in solid]).difference(unary_union([lower, passage]).buffer(5)); shapely.prepare(inside)
    def work(ck):
      M = Mesh(); cx, cy = ck; X, Y = X0 + cx * CHUNK, Y0 + cy * CHUNK
      for mat, g in layers:
        out = []
        g = rect(g, X, Y, X + CHUNK, Y + CHUNK)
        for p in polys(g): clip(p, X, Y, CHUNK, out)
        full = collections.defaultdict(list); part = []
        for x, y, p in out:
            if (p is None or not isinstance(p, (int, float))) and mat in (YARD, FLAGS) and shapely.contains_properly(inside, shapely.box(x, y, x + CELL, y + CELL)): continue
            if p is None: full[int((x - X0) // CHUNK), int((y - Y0) // CHUNK)].append((x, y))
            elif isinstance(p, (int, float)):
                full[int((x - X0) // CHUNK), int((y - Y0) // CHUNK)] += [(x + a, y + b) for a in np.arange(0, p, CELL) for b in np.arange(0, p, CELL)]
            else: part.append((x, y, p))
        for key, c in full.items():
            c = np.array(c, float); n = len(c)
            v = np.concatenate([c, c + [CELL, 0], c + [CELL, CELL], c + [0, CELL]]); k = np.arange(n)
            t = np.concatenate([np.stack([k, k + n, k + 2 * n], 1), np.stack([k, k + 2 * n, k + 3 * n], 1)])
            up = raise_(mat, v)
            M.add(key, mat, np.column_stack([v, hat(v[:, 0], v[:, 1]) + up]), nat(v[:, 0], v[:, 1]), t)
        for x, y, p in part:
            v, t, rings = tri2d(p)
            if not len(t): continue
            t = upward(v, t); key = (int((x - X0) // CHUNK), int((y - Y0) // CHUNK))
            z = hat(v[:, 0], v[:, 1]) + raise_(mat, v); n = nat(v[:, 0], v[:, 1])
            M.add(key, mat, np.column_stack([v, z]), n, t)
            # Upright faces: kerbs down to the road, quay walls down to the river bed, cuttings at tunnel mouths.
            for r in rings:
                a, b = r, np.roll(r, -1, 0); mid = (a + b) / 2
                on = (np.abs(mid[:, 0] - np.round((mid[:, 0] - X0) / CELL) * CELL - X0) < 1e-4) | (np.abs(mid[:, 1] - np.round((mid[:, 1] - Y0) / CELL) * CELL - Y0) < 1e-4)
                sh = shapely.points(mid)
                for tb, depth, fm in ((lowb, UP + .06, KERB if mat not in (GRASS,) else GRASS), (wetb, None, STONE), (cutb, 1.0, CONCRETE)):
                    if tb is lowb and mat in LOWER: continue
                    hit = ~on & (shapely.distance(tb, sh) < 0.02)
                    if tb is lowb and mat == PEDS: hit &= shapely.distance(car, sh) > 0.3
                    if not hit.any(): continue
                    A, B = a[hit], b[hit]; k = np.arange(len(A)); nq = len(A)
                    za, zb = (hat(A[:, 0], A[:, 1]) + raise_(mat, A)), (hat(B[:, 0], B[:, 1]) + raise_(mat, B))
                    la, lb = (za - depth, zb - depth) if depth else (np.full(nq, WATER - 3.0),) * 2
                    d = B - A; nn = np.column_stack([d[:, 1], -d[:, 0], np.zeros(nq)]); nn /= np.maximum(np.linalg.norm(nn, axis=1), 1e-9)[:, None]
                    if not shapely.LinearRing(r).is_ccw: nn = -nn
                    if r is not rings[0]: pass
                    # Which way is out? Away from this piece.
                    test = mid[hit] + nn[:, :2] * 0.03
                    flip = shapely.contains_xy(p, test[:, 0], test[:, 1]); nn[flip] = -nn[flip]
                    v3 = np.concatenate([np.column_stack([A, la]), np.column_stack([B, lb]), np.column_stack([B, zb]), np.column_stack([A, za])])
                    t2 = np.concatenate([np.stack([k, k + nq, k + 2 * nq], 1), np.stack([k, k + 2 * nq, k + 3 * nq], 1)])
                    e1 = v3[t2[:, 1]] - v3[t2[:, 0]]; e2 = v3[t2[:, 2]] - v3[t2[:, 0]]
                    s = (np.cross(e1, e2) * np.tile(nn, (2, 1))).sum(1) < 0
                    t2[s] = t2[s][:, [0, 2, 1]]
                    M.add(key, fm, v3, np.tile(nn, (4, 1)), t2)
      return {k: {m: tuple(np.concatenate(a) for a in v) for m, v in d.items()} for k, d in M.c.items()}
    import multiprocessing as mp
    with mp.get_context('fork').Pool(os.cpu_count()) as pool:
        for res in pool.imap_unordered(work, [(a, b) for a in range((X1 - X0) // CHUNK) for b in range((Y1 - Y0) // CHUNK)], chunksize=4):
            for k, d in res.items():
                for m, (v, n, t) in d.items(): M.add(k, m, v, n, t)
    n = M.store(st, 'ground'); log('ground triangles', n)

    # ------------------------------------------------------------ bridges
    D = Mesh(); solidmesh = Mesh()          # what you see, and parapets etc. are in both
    parent = list(range(len(runs)))
    def find(a):
        while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    at = collections.defaultdict(list)
    for r, (i, k, idx) in enumerate(runs):
        if k == 1:
            for s in (idx[0], idx[-1]): at[s, ws[i]['rail']].append(r)
            for s in idx[1:-1]: at[s, ws[i]['rail']].append(r)
    # Decks that cross over each other stay separate even when they are joined further along.
    rgeo = {r: line(idx) for r, (i, k, idx) in enumerate(runs) if k == 1}; rkeys = list(rgeo); rtree = shapely.STRtree([rgeo[r] for r in rkeys]); clash = set()
    for r in rkeys:
        A_ = runs[r][2]; wa = ws[runs[r][0]]['w'] / 2
        for u in rtree.query(rgeo[r].buffer(wa + 9)):
            o = rkeys[u]
            if o <= r: continue
            B_ = runs[o][2]; dd, jj = cKDTree(P[B_]).query(P[A_])
            if ((dd < wa + ws[runs[o][0]]['w'] / 2 + 5) & (np.abs(Z[A_] - Z[np.array(B_)[jj]]) > 2.5)).any(): clash.add((r, o))
    members = {r: {r} for r in rkeys}
    def bad_(a, b): return any((min(x, y), max(x, y)) in clash for x in members[a] for y in members[b])
    shared = [np.empty((0, 2))]
    for (s_, _), l in at.items():
        for a in l[1:]:
            u, v = find(a), find(l[0])
            if u == v: continue
            if bad_(u, v): shared.append(P[s_][None]); continue
            parent[u] = v; members[v] |= members.pop(u)
    shared = cKDTree(np.concatenate(shared)) if len(shared) > 1 else None
    groups = collections.defaultdict(list)
    for r, (i, k, idx) in enumerate(runs):
        if k == 1: groups[find(r)].append(r)
    carU = unary_union([car, svc]).buffer(0.4); shapely.prepare(carU)
    wayU = unary_union([car, svc, ped]); shapely.prepare(wayU)
    piers = []; decks_info = []; overhead = []
    # Where one deck runs alongside or into another, no parapet stands in the other's road.
    dk_ = [(k_, line(runs[r][2]).buffer(ws[runs[r][0]]['w'] / 2), P[runs[r][2]], ZD[r]) for k_, g in groups.items() for r in g if not ws[runs[r][0]]['rail']]; dkt = shapely.STRtree([q[1] for q in dk_])
    def inroad(own, mm, za):
        for j_ in dkt.query(shapely.Point(mm), predicate='intersects'):
            if dk_[j_][0] != own and abs(dk_[j_][3][np.hypot(*(dk_[j_][2] - mm).T).argmin()] - za) < 1.5: return True
        return False
    for gk, g in groups.items():
        rl = ws[runs[g[0]][0]]['rail']
        name = next((ws[runs[r][0]]['name'] for r in g if ws[runs[r][0]]['name']), None)
        smp = np.array(sorted({s for r in g for s in runs[r][2]})); tree = cKDTree(P[smp]); zz = Z[smp]
        # Finer samples along the lines, so height across the deck comes from the nearest point on it.
        fp, fz = [], []
        for r in g:
            for a, b, za_, zb_ in zip(runs[r][2], runs[r][2][1:], ZD[r], ZD[r][1:]):
                for u in (0, .25, .5, .75, 1): fp.append(P[a] * (1 - u) + P[b] * u); fz.append(za_ * (1 - u) + zb_ * u)
            # Past a joint with the ground, the deck's rounded end follows the ground.
            ids = runs[r][2]
            for s_, t_ in ((ids[0], ids[1]), (ids[-1], ids[-2])):
                if G not in deg[s_] or rl: continue
                d_ = P[s_] - P[t_]; d_ = d_ / max(np.hypot(*d_), .3); hw = ws[runs[r][0]]['w'] / 2
                for m_ in np.arange(.5, hw + 3, .5):
                    for o_ in (-.8, -.4, 0, .4, .8):
                        c_ = P[s_] + d_ * m_ + np.array([-d_[1], d_[0]]) * hw * o_
                        if X0 < c_[0] < X1 and Y0 < c_[1] < Y1 and abs(hat(*c_[:, None])[0] - Z[s_]) < 1.2: fp.append(c_); fz.append(hat(*c_[:, None])[0] + .004)
        fp, fz = np.array(fp), np.array(fz); ft = cKDTree(fp)
        def dz(v, ft=ft, fp=fp, fz=fz):
            d, j = ft.query(v, k=min(12, len(fp))); w = 1 / (0.2 + d) ** 5
            for _ in range(4): m_ = (w * fz[j]).sum(1) / w.sum(1); w = 1 / (0.2 + d) ** 5 / (1 + ((fz[j] - m_[:, None]) / 1.2) ** 4)      # a road at another level nearby has no say
            return (w * fz[j]).sum(1) / w.sum(1)
        def side(w):
            if w['rail']: return 0.8
            if w['name'] in ('Tyne Bridge',): return 2.6
            if w['name'] in ('High Level Bridge',): return 1.9
            if w['cls'] == 'motorway' or '_link' in (w['tags'].get('highway') or ''): return 0.7
            return 0.4 if w['cls'] == 'service' else 2.0
        ext = lambda idx: line(idx)
        body = unary_union([line(runs[r][2]).buffer(ws[runs[r][0]]['w'] / 2, cap_style='flat').union(line(runs[r][2][1:-1] if len(runs[r][2]) > 3 else runs[r][2]).buffer(ws[runs[r][0]]['w'] / 2)) for r in g]).buffer(.6).buffer(-.6)
        whole = unary_union([line(runs[r][2]).buffer(ws[runs[r][0]]['w'] / 2 + side(ws[runs[r][0]]), cap_style='flat') for r in g]).union(body).buffer(1).buffer(-1)
        # Joints between ways bend: fill the outside of each bend.
        cnt = collections.Counter(s for r in g for s in (runs[r][2][0], runs[r][2][-1]))
        whole = unary_union([whole] + [shapely.Point(P[s]).buffer(min(ws[runs[r][0]]['w'] / 2 for r in g if s in (runs[r][2][0], runs[r][2][-1]))) for s, c in cnt.items() if c > 1]).intersection(AREA)
        body = body.intersection(whole)
        top = BALLAST if rl else ASPHALT
        thick = 1.3 if rl else DECK
        edge = whole.boundary; shapely.prepare(edge)
        decks_info.append(dict(name=name, rail=bool(rl), g=whole, dz=(fp, fz))); overhead.append((whole, dz))
        for mat, gg in ((top, body), (FLAGS if not rl else BALLAST, whole.difference(body))):
            out = []
            for p in polys(gg):
                x0, y0, x1, y1 = p.bounds
                for x in np.arange(X0 + (x0 - X0) // CELL * CELL, x1, CELL):
                    for y in np.arange(Y0 + (y0 - Y0) // CELL * CELL, y1, CELL):
                        for c in polys(rect(p, x, y, x + CELL, y + CELL)): out.append((x, y, c))
            for x, y, p in out:
                key = st.key(min(x + .1, X1 - 1), min(y + .1, Y1 - 1)); v, t, rings = tri2d(p)
                if not len(t): continue
                t = upward(v, t); base = dz(v); up = 0.0 if mat == top else 0.09
                n = np.tile([0, 0, 1.0], (len(v), 1))
                D.add(key, mat, np.column_stack([v, base + up]), n, t)
                D.add(key, BRICK if rl else CONCRETE, np.column_stack([v, base - thick]), -n, t[:, [0, 2, 1]])
                for r in rings:
                    a, b = r, np.roll(r, -1, 0); mid = (a + b) / 2; sh = shapely.points(mid)
                    L = np.hypot(*(b - a).T)
                    hit = (shapely.distance(edge, sh) < 0.02) & (L > 0.02)
                    for A, B, mm in zip(a[hit], b[hit], mid[hit]):
                        dd = B - A; nn = np.array([dd[1], -dd[0]]) / np.hypot(*dd)
                        if shapely.contains_xy(p, *(mm + nn * 0.02)): nn = -nn
                        za, zb = dz(np.array([A, B]))
                        # Open where the road runs off the end of the bridge, or on to another one.
                        joint = shapely.distance(wayU, shapely.Point(mm)) < 0.1 and abs(hat(*mm[:, None])[0] - za) < 0.7 and not rl
                        if not rl and hat(*(mm + nn * .8)[:, None])[0] > za - .6: joint = True      # level ground alongside: nothing to fall off
                        if shared is not None and shared.query(mm)[0] < 5: joint = True
                        if not rl and not joint and inroad(gk, mm, za): joint = True
                        fm = BRICK if rl else CONCRETE
                        def quad(m3, p0, p1, z0a, z0b, z1a, z1b, n2, both=False):
                            vv = np.array([[*p0, z0a], [*p1, z0b], [*p1, z1b], [*p0, z1a]]); tt = np.array([[0, 1, 2], [0, 2, 3]])
                            if np.cross(vv[1] - vv[0], vv[2] - vv[0]) @ np.array([*n2, 0]) < 0: tt = tt[:, [0, 2, 1]]
                            D.add(key, m3, vv, np.tile([*n2, 0.0], (4, 1)), tt)
                        quad(fm, A, B, za - thick, zb - thick, za + up, zb + up, nn)
                        if joint: continue
                        ph_ = 0.9 if rl else 1.05
                        I0, I1 = A - nn * 0.25, B - nn * 0.25; m3 = BRICK if rl else PARAPET
                        quad(m3, A, B, za, zb, za + ph_, zb + ph_, nn); quad(m3, I0, I1, za, zb, za + ph_, zb + ph_, -nn)
                        vv = np.array([[*A, za + ph_], [*B, zb + ph_], [*I1, zb + ph_], [*I0, za + ph_]]); tt = np.array([[0, 1, 2], [0, 2, 3]])
                        if np.cross(vv[1] - vv[0], vv[2] - vv[0])[2] < 0: tt = tt[:, [0, 2, 1]]
                        D.add(key, m3, vv, np.tile([0, 0, 1.0], (4, 1)), tt)
        # Piers, clear of anything that runs underneath.
        named = name in ('Tyne Bridge', 'Swing Bridge', 'High Level Bridge', 'Gateshead Millennium Bridge')
        if named: continue
        for r in g:
            i, _, idx = runs[r]; ln = line(idx); L = ln.length; gap = 11 if rl else 20; w = ws[i]['w'] / 2 + (0.6 if rl else 0.2)
            for s in np.arange(gap * .6, L - 3, gap):
                c = np.array(ln.interpolate(s).coords[0]); q2 = np.array(ln.interpolate(min(L, s + 1)).coords[0]); dr = q2 - c
                if np.hypot(*dr) < .5: continue
                dr /= np.hypot(*dr); nr = np.array([-dr[1], dr[0]]); z = dz(c[None])[0] - thick; zg = hat(c[0], c[1])
                if z - zg < 2.2: continue
                box = shapely.Polygon([c + nr * w + dr * .55, c + nr * w - dr * .55, c - nr * w - dr * .55, c - nr * w + dr * .55])
                if shapely.distance(carU, box) < .2 or box.intersects(river): continue
                key = st.key(*c)
                if not (0 <= key[0] < (X1 - X0) // CHUNK and 0 <= key[1] < (Y1 - Y0) // CHUNK): continue
                b = np.array(box.exterior.coords)[:-1]
                for A, B in zip(b, np.roll(b, -1, 0)):
                    dd = B - A; nn = np.array([dd[1], -dd[0]]) / np.hypot(*dd)
                    if (A + B) / 2 @ nn < c @ nn: nn = -nn
                    vv = np.array([[*A, zg - 2], [*B, zg - 2], [*B, z], [*A, z]]); tt = np.array([[0, 1, 2], [0, 2, 3]])
                    if np.cross(vv[1] - vv[0], vv[2] - vv[0]) @ np.array([*nn, 0]) < 0: tt = tt[:, [0, 2, 1]]
                    D.add(key, BRICK if rl else CONCRETE, vv, np.tile([*nn, 0.0], (4, 1)), tt)
    # ------------------------------------------------------------ tunnels
    low_ = [(r, line(idx), P[idx], Z[idx], ws[i]['w'] / 2) for r, (i, k, idx) in enumerate(runs) if k <= 0 and not ws[i]['rail']]; lowt = shapely.STRtree([q[1] for q in low_])
    def beside(own, m_, z_):         # two underpasses side by side share one space: no wall between their lanes
        pt_ = shapely.Point(m_)
        for j_ in lowt.query(pt_.buffer(9)):
            r, ln, pp, zz, hw = low_[j_]
            if r != own and ln.distance(pt_) < hw + .5 and abs(zz[np.hypot(*(pp - m_).T).argmin()] - z_) < 1.3: return True
        return False
    for r_, (i, k, idx) in enumerate(runs):
        if k != -1 or ws[i]['rail']: continue
        w = ws[i]['w'] / 2 + 0.6; q = P[idx]; z = ZD[r_]
        tan = np.gradient(q, axis=0); tan /= np.maximum(np.hypot(*tan.T), 1e-6)[:, None]; nr = np.column_stack([-tan[:, 1], tan[:, 0]])
        L_, R_ = q + nr * w, q - nr * w
        top = z + 5.1
        def under(v, z_):               # the underside of any deck overhead
            pt_ = shapely.Point(v); l = [h_ - .85 for h_ in (float(dz_(v[None])[0]) for g_, dz_ in overhead if g_.distance(pt_) < .6) if h_ > z_ + 3]; return min(l, default=1e9)
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        openend = np.zeros(len(q), bool)
        if G in deg[idx[0]]: openend |= s < 9
        if G in deg[idx[-1]]: openend |= s > s[-1] - 9
        openend |= np.isin(idx, list(opened))
        cap_ = np.array([[under(v, h) for v, h in zip(sd, z)] for sd in (L_, R_)])
        wL, wR = (np.minimum(np.where(openend, np.clip(hat(*sd.T) + .9, z + .9, z + 7), top + .2), c_) for sd, c_ in zip((L_, R_), cap_))
        for a in range(len(q) - 1):
            key = st.key(*q[a]); b = a + 1
            def quad(m3, v0, v1, v2, v3, n):
                vv = np.array([v0, v1, v2, v3], float); tt = np.array([[0, 1, 2], [0, 2, 3]])
                if np.cross(vv[1] - vv[0], vv[2] - vv[0]) @ np.array(n) < 0: tt = tt[:, [0, 2, 1]]
                D.add(key, m3, vv, np.tile(n, (4, 1)), tt)
            quad(ASPHALT, [*L_[a], z[a]], [*R_[a], z[a]], [*R_[b], z[b]], [*L_[b], z[b]], [0, 0, 1.0])
            for sd, n, wl in ((L_, -nr[a], wL), (R_, nr[a], wR)):
                if beside(r_, (sd[a] + sd[b]) / 2, z[a]): continue
                quad(CONCRETE, [*sd[a], z[a]], [*sd[b], z[b]], [*sd[b], wl[b]], [*sd[a], wl[a]], [*n, 0.0])
                quad(CONCRETE, [*sd[a], z[a]], [*sd[b], z[b]], [*sd[b], wl[b]], [*sd[a], wl[a]], [*-n, 0.0])
            if not (openend[a] or openend[b]):
                quad(CONCRETE, [*L_[a], top[a]], [*R_[a], top[a]], [*R_[b], top[b]], [*L_[b], top[b]], [0, 0, -1.0])
            elif openend[a] != openend[b]:
                e = b if openend[a] else a; zt = min(max(hat(*L_[e]), hat(*R_[e])) + .9, cap_[:, e].min())
                if zt > top[e]:
                    for sg in (1, -1): quad(CONCRETE, [*L_[e], top[e]], [*R_[e], top[e]], [*R_[e], zt], [*L_[e], zt], [*(tan[e] * sg), 0.0])
    log('deck triangles', D.store(st, 'deck'))
    n = st.write(OUT / 'chunks', 'g'); log('wrote', len(st.c), 'chunks', n >> 20, 'MB')

    # ------------------------------------------------------------ for the game: heights, water
    (OUT / 'height.bin').write_bytes(np.round(H * 128).astype('<i2').tobytes())
    def flat(g):
        out = []
        for p in polys(g):
            v, t, _ = tri2d(p.simplify(.2)); out.append(dict(v=np.round(v, 2).ravel().tolist(), t=upward(v, t).ravel().tolist()))
        return out
    json.dump(dict(level=WATER, river=flat(river), ponds=[dict(level=round(float(np.median(hat(*np.array(p.exterior.coords).T))) - .25, 2), **flat(p)[0]) for p in polys(pond)]), open(OUT / 'water.json', 'w'))
    pickle.dump(dict(runs=runs, river=river, lower=lower, flags=flags, grass=grass, decks=decks_info, cut=cut, wet=wet, jetty=jetty), open(WORK / 'ground.pkl', 'wb'))
    log('done')
