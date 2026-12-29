"""Real building heights: the 1 m LIDAR surface inside each footprint, minus the ground around it."""
import shapely
from common import *
D = np.load(RAW / 'ea-dsm-1m.npz')['z']; G = np.load(RAW / 'ea-dtm-1m.npz')['z']; R, C = D.shape
import pickle
from scipy.spatial import cKDTree
DECKS = [(d['g'].buffer(1.5), cKDTree(d['dz'][0]), d['dz'][1]) for d in pickle.load(open(WORK / 'ground.pkl', 'rb'))['decks']]
OVER = shapely.union_all([d[0] for d in DECKS]); shapely.prepare(OVER)

def ceiling(g):
    """The highest a building may reach where a bridge or viaduct passes over it."""
    return min((float(z[t.query(np.array(shapely.get_coordinates(q)))[1]].min()) - 1.6 for d, t, z in DECKS for q in [g.intersection(d)] if q.area > .5), default=None)

def cells(g, inset=1.0):
    """Survey squares whose centres lie inside a footprint, kept clear of its edge where there is room."""
    x0, y0, x1, y1 = g.bounds; i, j = np.meshgrid(np.arange(max(0, int(x0 - X0)), min(C, int(x1 - X0) + 2)), np.arange(max(0, int(y0 - Y0)), min(R, int(y1 - Y0) + 2)))
    for q in (g.buffer(-inset), g.buffer(-inset / 2), g):
        if q.is_empty: continue
        m = shapely.contains_xy(q, i + X0 + .5, j + Y0 + .5) & ~shapely.contains_xy(OVER, i + X0 + .5, j + Y0 + .5)      # not the bridge above
        if m.sum() >= 6: return i[m], j[m]
    return None

def roof(g):
    """Eaves and top (m ODN), and how far from flat the roof is; None if the survey shows no building here."""
    c = cells(g)
    if c is None: return None
    i, j = c; z, base = D[j, i], G[j, i]; h = z - base; ok = h > 2.0
    if ok.sum() < 5 or ok.mean() < .45: return None
    z = z[ok]; p10, p25, p50, p75, p95 = np.percentile(z, [10, 25, 50, 75, 95])
    gy, gx = np.gradient(D[max(0, j.min() - 1):j.max() + 2, max(0, i.min() - 1):i.max() + 2]); sl = np.hypot(gx, gy)[j - max(0, j.min() - 1), i - max(0, i.min() - 1)][ok]; near = np.abs(sl) < 2.5
    return dict(flat=float((sl[near] < .27).mean()) if near.any() else 1.0, p10=float(p10), p25=float(p25), mid=float(p50), p75=float(p75), top=float(p95), ground=float(np.median(base[ok])), n=int(ok.sum()), cover=float(ok.mean()))

def upper(g, level, step=3.2, least=45):
    """Parts of a building standing well above its main roof: [(outline, roof height m ODN)], squared up."""
    c = cells(g, .5)
    if c is None: return []
    from scipy.ndimage import label, binary_opening
    i, j = c; i0, j0 = i.min() - 1, j.min() - 1; m = np.zeros((j.max() - j0 + 2, i.max() - i0 + 2), bool); m[j - j0, i - i0] = D[j, i] > level + step; m = binary_opening(m, np.ones((3, 3))); lab, n = label(m); out = []
    for k in range(1, n + 1):
        b, a = np.nonzero(lab == k)
        if len(a) < least: continue
        z = D[b + j0, a + i0]; p = shapely.union_all(shapely.box(a + i0 + X0, b + j0 + Y0, a + i0 + X0 + 1, b + j0 + Y0 + 1)).buffer(.6, join_style='mitre').intersection(g); p = max(getattr(p, 'geoms', [p]), key=lambda q: q.area)
        if p.geom_type != 'Polygon' or p.area < 30: continue
        r = p.minimum_rotated_rectangle; q = r.intersection(g) if p.area > .74 * r.area else shapely.Polygon(p.exterior).simplify(1.5); q = max(getattr(q, 'geoms', [q]), key=lambda t: t.area)
        if q.geom_type == 'Polygon' and q.is_valid and q.area > 30: out.append((q, float(np.percentile(z, 60))))
    return out

def shell(g, cell=2):
    """A curved roof as a grid of heights (m ODN). The survey sees through glass, so gaps are filled smoothly from what surrounds them."""
    from scipy.ndimage import gaussian_filter, binary_erosion
    x0, y0, x1, y1 = (int(v) for v in g.buffer(8).bounds); i, j = np.meshgrid(np.arange(x0 - X0, x1 - X0), np.arange(y0 - Y0, y1 - Y0)); z, base = D[j, i], G[j, i]
    inside = shapely.contains_xy(g, i + X0 + .5, j + Y0 + .5); good = inside & (z - base > 11); good = binary_erosion(good, iterations=1) & good
    edge = ~shapely.contains_xy(g.buffer(1.5), i + X0 + .5, j + Y0 + .5); low = np.where(inside, 0, float(np.median(base[inside])) + 5.0)
    v = np.where(good, z, np.where(edge, low, float(np.median(z[good])))); fixed = good | edge
    for _ in range(3000): m = (np.roll(v, 1, 0) + np.roll(v, -1, 0) + np.roll(v, 1, 1) + np.roll(v, -1, 1)) / 4; v = np.where(fixed, v, m)
    v = np.where(edge, v, gaussian_filter(v, 2.4)); return dict(x=x0 + .5, y=y0 + .5, cell=cell, nx=len(range(0, v.shape[1], cell)), z=np.round(v[::cell, ::cell], 1).ravel().tolist())
