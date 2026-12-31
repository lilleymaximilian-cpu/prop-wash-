"""Shared map helpers: loads the map data into game coordinates (x east, z south, metres)."""
import json, gzip, os, numpy as np, shapely, shapely.ops
from shapely.geometry import shape, Polygon, LineString, Point, box
from shapely.ops import unary_union
from shapely.prepared import prep
from pyproj import Transformer
from scipy import ndimage as nd
from lib import E0, N0, HERE
_T = Transformer.from_crs(4326, 27700, always_xy=True)
AREA = box(-540, -480, 730, 430)          # the Quayside, built first: x from, z from, x to, z to
WIDE = box(-1450, -1130, 150, 480)        # the city centre: Haymarket, Monument, Central Station
ALL = AREA.union(WIDE)
def xz(g): return shapely.transform(g, lambda c: np.column_stack([(q := np.column_stack(_T.transform(c[:, 0], c[:, 1])))[:, 0] - E0, N0 - q[:, 1]]))
def load(k, area=AREA):
    o = json.load(gzip.open(f'{HERE}/data/{k}.json.gz', 'rt'))
    for r in o: r['g'] = xz(shape(r['g'])); r['name'] = ((r.get('names') or {}).get('primary')) or ''
    return [r for r in o if r['g'].intersects(area)]
def polys(g): return [p for p in ([g] if g.geom_type == 'Polygon' else getattr(g, 'geoms', [])) if p.geom_type == 'Polygon' and p.area > .01]
def flag(r, f): return any(f in v['values'] for v in (r.get('road_flags') or []))

def west(c):
    """The old streets climbing from the Quayside (Side, Dean Street, Pilgrim Street), built with the city centre."""
    return c.x < -425 and c.y < 60

def spans(s):
    """Splits a mapped road or railway into ground, bridge and tunnel lengths."""
    g = s['g']; out = []
    if g.geom_type != 'LineString': return [('ground', q) for q in getattr(g, 'geoms', [g]) if q.length > .5]
    cuts = []; deep = [r.get('between') or [0, 1] for r in s.get('level_rules') or [] if (r.get('value') or 0) < 0]
    for f in (s.get('road_flags') or []) + (s.get('rail_flags') or []):
        b = f.get('between') or [0, 1]
        if 'is_bridge' in f['values']: cuts.append((*b, 'bridge'))
        elif 'is_tunnel' in f['values']: cuts.append((*b, 'tunnel' if any(d[0] < b[1] and d[1] > b[0] for d in deep) else 'covered'))
    at = 0.
    for a, b, k in sorted(cuts) + [(1., 1., None)]:
        a = max(a, at)
        if a - at > 1e-6 and (a - at) * g.length > .5: out.append(('ground', shapely.ops.substring(g, at, a, normalized=True)))
        if k and (b - a) * g.length > .5: out.append((k, shapely.ops.substring(g, a, b, normalized=True)))
        at = max(at, b)
    return out

WATER_Y = 1.2
river = unary_union([p for w in load('water', box(-1760, -1400, 1360, 1060)) for p in polys(w['g']) if p.area > 2000]).buffer(0)
_d = np.load(f'{HERE}/data/dem.npz'); _z = _d['z'].astype(float); _st = float(_d['step']); _x0 = float(_d['e0']) - E0; _z0 = N0 - float(_d['n0'])
def _clean():
    """Quay edges in the survey slope into the river: carry the level of the quay out to its edge instead, then smooth."""
    h, w = _z.shape; X, Zz = np.meshgrid(_x0 + np.arange(w) * _st, _z0 - np.arange(h) * _st); wet = shapely.contains_xy(river.buffer(5), X, Zz)
    i = nd.distance_transform_edt(wet, return_distances=False, return_indices=True); q = _z[tuple(i)]
    near = shapely.contains_xy(river.buffer(30), X, Zz); q = np.where(near, np.maximum(q, 3.7), q)
    return nd.gaussian_filter(nd.median_filter(q, 5), 1.6)
_h = _clean()
_g = _h.tolist(); _hh, _hw = _h.shape
def H(x, z):
    """Ground height at x, z."""
    if not isinstance(x, (int, float)): return nd.map_coordinates(_h, [(_z0 - np.asarray(z, float)) / _st, (np.asarray(x, float) - _x0) / _st], order=1, mode='nearest')
    r, c = min(max((_z0 - z) / _st, 0), _hh - 1.001), min(max((x - _x0) / _st, 0), _hw - 1.001); i, j = int(r), int(c); r -= i; c -= j; a, b = _g[i], _g[i + 1]
    return (a[j] * (1 - c) + a[j + 1] * c) * (1 - r) + (b[j] * (1 - c) + b[j + 1] * c) * r

def driven():
    """The lines cars drive along, and the places where they turn sharply, where a car swings wide or cuts in and needs more room."""
    import json, os
    lines, tight = [], []
    for r in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../assets/routes.json'))):
        p = np.array(r)[:, [0, 2]]; lines.append(LineString(p))
        for i in range(3, len(p) - 3):
            u, v = p[i] - p[i - 3], p[i + 3] - p[i]
            if u @ v < .965 * np.linalg.norm(u) * np.linalg.norm(v): tight.append(Point(p[i]))
    a, b = unary_union(lines), unary_union(tight); shapely.prepare(a); shapely.prepare(b); return a, b
