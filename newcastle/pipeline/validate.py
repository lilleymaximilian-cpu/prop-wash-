"""Step 7: check the built city against its sources and write docs/validation.md. Exits with an error if anything important is out."""
import json, pickle, collections, sys
import pyarrow.parquet as pq
import shapely
from scipy.spatial import cKDTree
from common import *

net = pickle.load(open(WORK / 'network.pkl', 'rb')); roads = json.load(open(OUT / 'roads.json')); lm = json.load(open(OUT / 'landmarks.json')); meta = json.load(open(WORK / 'buildings.json')); places = json.load(open(OUT / 'places.json'))
bad, L = [], []
def row(name, val, want, ok): L.append(f'| {name} | {val} | {want} | {"pass" if ok else "**FAIL**"} |'); ok or bad.append(name); print('ok  ' if ok else 'FAIL', name, val)

# Road centrelines: the lines the game uses against the raw survey lines, measured every 2 m.
raw = []
for r in pq.read_table(RAW / 'overture-segment.parquet', columns=['geometry']).to_pylist():
    g = shapely.from_wkb(r['geometry']); 
    if 'LineString' in g.geom_type: raw += [shapely.transform(q, lambda c: np.column_stack(to_local(c[:, 0], c[:, 1]))) for q in getattr(g, 'geoms', [g])]
tree = shapely.STRtree(raw); pts = []
for r in roads['roads']:
    if r['c'] == 'rail': continue
    q = shapely.LineString(np.array(r['p']).reshape(-1, 3)[:, :2]); pts += [q.interpolate(s) for s in np.arange(0, q.length, 2)]
d = np.array([raw[i].distance(p) for i, p in zip(tree.nearest(pts), pts)])
k = int(d.argmax()); print('worst at', pts[k].coords[0], (d > 1.5).sum())
row('Road centrelines against OSM, worst of %s points' % f'{len(d):,}', f'{d.max():.2f} m', 'under 2 m', d.max() < 2)
row('Road centrelines, typical (median)', f'{np.median(d):.2f} m', '', True)
# Coordinates.
import pyproj
if (RAW / 'proj').exists(): pyproj.datadir.append_data_dir(str(RAW / 'proj'))
x, y = to_local(np.array([-1.61315]), np.array([54.97385]))
row("Grey's Monument from the map origin", f'{np.hypot(x[0], y[0]):.1f} m', 'under 5 m', np.hypot(x[0], y[0]) < 5)
# Heights: road surface against the Environment Agency terrain where the road is on the ground.
on = np.zeros(len(net['P']), bool); dk = np.zeros(len(net['P']), bool)
for (a, b), k in zip(net['E'], net['kind']): (on if k == 0 else dk)[[a, b]] = True
e = np.abs(net['z'] - net['ground'])[on & ~dk]
row('Road height against LIDAR, median', f'{np.median(e):.3f} m', 'under 0.1 m', np.median(e) < .1); row('Road height against LIDAR, 95% within', f'{np.percentile(e, 95):.2f} m', '', True)
gap = np.array([o[-1] if isinstance(o, (tuple, list, np.ndarray)) else o for o in net['gap']], float) if len(net['gap']) else np.array([9.])
row('Smallest clearance designed under a bridge', f'{np.nanmin(gap):.2f} m', 'at least 5 m', np.nanmin(gap) > 5)
# Landmarks: outlines the models stand on against the source outlines.
src = {}
for t in ('building', 'building_part'):
    for r in pq.read_table(RAW / f'overture-{t}.parquet').to_pylist(): src[(r['sources'][0]['record_id'] or '').split('@')[0]] = shapely.transform(shapely.from_wkb(r['geometry']), lambda c: np.column_stack(to_local(c[:, 0], c[:, 1])))
from buildings import HAND
for w, k in HAND.items():
    a, b = shapely.Polygon(lm['buildings'][k]['rings'][0]).centroid, shapely.Polygon(max(getattr(src[w], 'geoms', [src[w]]), key=lambda q: q.area).exterior).centroid; row(f'Landmark: {k}', f'{a.distance(b):.2f} m', 'under 5 m', a.distance(b) < 5)
lk = {t['key']: t['at'] for t in places['teleports']}; gold = {}
for w, k in HAND.items(): c = shapely.Polygon(max(getattr(src[w], 'geoms', [src[w]]), key=lambda q: q.area).exterior).centroid; gold[k] = [round(c.x, 2), round(c.y, 2)]
br = collections.defaultdict(list)
for r in pq.read_table(RAW / 'overture-segment.parquet').to_pylist():
    nm = (r['names'] or {}).get('primary')
    if nm in ('Tyne Bridge', 'Swing Bridge', 'High Level Bridge', 'Gateshead Millennium Bridge') and r['subtype'] == 'road': g_ = shapely.from_wkb(r['geometry']); br[nm] += np.column_stack(to_local(*np.array(g_.coords).T)).round(2).tolist()
json.dump(dict(note='Taken from the downloaded map data by pipeline/validate.py; metres from the local origin.', landmarks=gold, bridges=br), open(ROOT / 'tests' / 'sources.json', 'w'))
h = collections.Counter(m['src'] for m in meta); n = sum(h.values())
names = {'lidar': 'Measured: 1 m LIDAR surface minus ground', 'typical': 'typical for its street and era (a guess)', 'overture ml': 'Microsoft building heights, scaled', 'osm levels': 'storeys in OSM', 'published': 'published figure', 'osm height': 'height in OSM'}
doc = f'''# Validation report

Made by `pipeline/validate.py`. Area: {(X1 - X0) / 1000:.1f} × {(Y1 - Y0) / 1000:.1f} km round Grey's Monument, British National Grid with a local origin at {ORIGIN}.

| Check | Result | Wanted | |
|---|---|---|---|
''' + '\n'.join(L) + f'''

## What's in the city

- {len([r for r in roads['roads'] if r['c'] != 'rail']):,} roads and paths, {sum(shapely.LineString(np.array(r['p']).reshape(-1, 3)[:, :2]).length for r in roads['roads'] if r['c'] != 'rail') / 1000:.0f} km
- {n:,} buildings, plus {len(HAND)} landmark footprints built by hand and five bridges and monuments
- {len(places['gates'])} places where a restricted street meets an open one

## Where building heights came from

| Source | Buildings | Share |
|---|---|---|
''' + '\n'.join(f'| {names[k]} | {v} | {100 * v / n:.0f}% |' for k, v in h.most_common()) + '''

There is no surface model (DSM) in these heights: the Environment Agency's download service couldn't be reached, so most heights are estimates. See DECISIONS.md.

The driving surface itself (steps, gaps and headroom, measured on the finished collision meshes) is checked by `npm test`.
'''
(ROOT / 'docs').mkdir(exist_ok=True); (ROOT / 'docs' / 'validation.md').write_text(doc)
sys.exit(1 if bad else 0)
