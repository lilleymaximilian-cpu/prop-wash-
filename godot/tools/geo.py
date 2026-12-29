"""Shared map helpers: loads the map data into game coordinates (x east, z south, metres)."""
import json, gzip, os, numpy as np, shapely
from shapely.geometry import shape, Polygon, LineString, Point, box
from shapely.ops import unary_union
from shapely.prepared import prep
from pyproj import Transformer
from scipy import ndimage as nd
from lib import E0, N0, HERE
_T = Transformer.from_crs(4326, 27700, always_xy=True)
AREA = box(-540, -480, 730, 430)          # what is built: x from, z from, x to, z to
def xz(g): return shapely.transform(g, lambda c: np.column_stack([(q := np.column_stack(_T.transform(c[:, 0], c[:, 1])))[:, 0] - E0, N0 - q[:, 1]]))
def load(k):
    o = json.load(gzip.open(f'{HERE}/data/{k}.json.gz', 'rt'))
    for r in o: r['g'] = xz(shape(r['g'])); r['name'] = ((r.get('names') or {}).get('primary')) or ''
    return [r for r in o if r['g'].intersects(AREA)]
def polys(g): return [p for p in ([g] if g.geom_type == 'Polygon' else getattr(g, 'geoms', [])) if p.geom_type == 'Polygon' and p.area > .01]
def flag(r, f): return any(f in v['values'] for v in (r.get('road_flags') or []))

WATER_Y = 1.2
river = unary_union([p for w in load('water') for p in polys(w['g']) if p.area > 2000]).buffer(0)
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
