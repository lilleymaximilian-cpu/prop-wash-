"""Everything painted on, set into or standing beside the roads: lines, crossings, drains, repairs, signals, bus stops, bins, parked cars.
Crossings, signals, stops, bins, benches, bollards and cycle stands stand where the map records them."""
from kit import *; import kit, ground, pickle, collections, sys, street
from shapely.geometry import Polygon; from shapely import affinity
U = V(0, 1, 0); K = .11
RANK = dict(motorway=5, trunk=4, primary=4, secondary=3, tertiary=2, unclassified=1, residential=1, living_street=.5, service=0)
ground.seg = load('segment', ALL); R = [r for r in ground.roads()]; ZONE = box(-1300, -1050, -300, 330).union(box(-540, -480, 640, 130)); QUAY = box(-430, -300, 560, 130)
pk = [pickle.load(open(f'{HERE}/data/surfaces{n}.pkl', 'rb')) for n in ('', '_ground_centre')]; ROAD = unary_union([p['road'].buffer(.02) for p in pk]); SETTS = unary_union([p['setts'] for p in pk]); PAVE = unary_union([p['pave'].buffer(.02) for p in pk])
BUILT = unary_union([p.buffer(0) for b in load('building', ALL) for p in polys(b['g'])]); [shapely.prepare(g) for g in (ROAD, PAVE, BUILT, ZONE)]
WAYS, TIGHT = driven(); LINES = [g for _, g, _ in R]; TREE = shapely.STRtree(LINES); NODES = ground.degree(R); INFRA = [r for r in load('infrastructure', ALL) if r['g'].geom_type == 'Point' and ZONE.contains(r['g'])]
JOIN = [k for k, v in NODES.items() if v > 2]; JT = shapely.STRtree([Point(k) for k in JOIN]); M, solid, rnd = Mesh(), Mesh(), random.Random(12); SPOTS = []; CARS = []

def direction(g, s): a, b = np.array(g.interpolate(max(s - .5, 0)).coords[0]), np.array(g.interpolate(min(s + .5, g.length)).coords[0]); return (b - a) / max(np.linalg.norm(b - a), 1e-6)
def left(t): return np.array([t[1], -t[0]])
def at(g, s): return np.array(g.interpolate(s).coords[0])
def lay(mat, q, lift=.015, uv=None, col=None):
    """A flat shape on the road, face up."""
    P = [V(x, H(float(x), float(z)) + lift, z) for x, z in q]; uv = uv or [(x, z) for x, z in q]
    if np.cross(P[1] - P[0], P[2] - P[0])[1] < 0: P, uv = P[::-1], uv[::-1]
    M.quad(mat, *P, uv, col, n=U)
def rect(mat, c, t, l, w, **k): n = left(t); lay(mat, [c - t * l / 2 - n * w / 2, c + t * l / 2 - n * w / 2, c + t * l / 2 + n * w / 2, c - t * l / 2 + n * w / 2], **k)
def decal(kind, c, t, l, w, seed=None, lift=.012): rect('road_decal', c, t, l, w, lift=lift, uv=[(0, 0), (l, 0), (l, w), (0, w)], col=(kind / 8, l / 20, w / 20, rnd.random() if seed is None else seed))
def area(mat, poly, lift=.015):
    for p in polys(poly): M.flat(mat, p.exterior.coords, lambda x, z: H(x, z) + lift, True, [r.coords for r in p.interiors])
def strip(line, w, mat, on=3., off=0.):
    L = line.length; s = 0.
    while s < L:
        e = min(s + on, L); a, b = at(line, s), at(line, e); d = b - a; l = np.linalg.norm(d)
        if l > .2: rect(mat, (a + b) / 2, d / l, l + (.01 if off == 0 else 0), w)
        s = e + off
def parts(g): return [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'LineString' and q.length > .3]
def text(t, c, d, h, w, mat='line_yellow'):
    """Letters painted on the road, read by someone driving along d."""
    from matplotlib.textpath import TextPath; from matplotlib.font_manager import FontProperties
    tp = TextPath((0, 0), t, size=1, prop=FontProperties(fname=f'{HERE}/../assets/fonts/Rajdhani-Bold.ttf')); g = Polygon()
    for q in tp.to_polygons(): g = g.symmetric_difference(Polygon(q).buffer(0))
    x0, y0, x1, y1 = g.bounds; n = left(d); f = lambda P: np.array([c + d * ((y - y0) / (y1 - y0) - .5) * h - n * ((x - x0) / (x1 - x0) - .5) * w for x, y in P]); area(mat, shapely.transform(g, f))

# ------------------------------------------------------------------ what goes where
def nearest(p, main=False, d=14.):
    k = [i for i in TREE.query(p, 'dwithin', d) if not main or R[i][0]['class'] != 'service']
    return min(k, key=lambda i: LINES[i].distance(p) - R[i][2] / 4) if k else None
signals = [r['g'] for r in INFRA if r['class'] == 'traffic_signals']; ST = shapely.STRtree(signals)
crossings = []; busy = []
for r in INFRA:
    if r['class'] != 'crossing': continue
    i = nearest(r['g'], d=3.)
    if i is None or R[i][0]['class'] in ('service', 'living_street', 'motorway') or any(math.dist(c['p'], r['g'].coords[0]) < 7 for c in crossings): continue
    g, w = R[i][1:]; s = g.project(r['g'])
    if s < 1.2 or s > g.length - 1.2: continue
    p, t = at(g, s), direction(g, s); n = left(t)
    if not ROAD.contains(LineString([p - n * (w / 2 - .6), p + n * (w / 2 - .6)])): continue
    lit = len(ST.query(Point(p), 'dwithin', 22)) > 0 or RANK[R[i][0]['class']] >= 3; crossings.append(dict(p=p, t=t, n=n, w=w, lit=lit, cls=R[i][0]['class'])); busy.append(Polygon([p + t * a + n * b for a, b in ((-3.4, -w / 2 - 2), (3.4, -w / 2 - 2), (3.4, w / 2 + 2), (-3.4, w / 2 + 2))]))
CROSS = unary_union(busy) if busy else Polygon()
stops = []
for r in INFRA:
    if r['class'] != 'bus_stop': continue
    i = nearest(r['g'], True)
    if i is None: continue
    g, w = R[i][1:]; s = g.project(r['g']); p, t = at(g, s), direction(g, s); n = left(t); side = 1 if (np.array(r['g'].coords[0]) - p) @ n > 0 else -1; t, n = t * side, n * side      # traffic beside the stop drives along t
    c = p + n * (w / 2 - 1.35); bay = Polygon([c + t * a + n * b for a, b in ((-8, -1.25), (8, -1.25), (8, 1.1), (-8, 1.1))])
    if g.length > 22 and ROAD.contains(bay) and not bay.intersects(CROSS) and all(bay.distance(o['bay']) > 3 for o in stops) and JT.query(Point(c), 'dwithin', 13).size == 0: stops.append(dict(c=c, t=t, n=n, bay=bay, w=w, name=r['name'], g=g, p=p))
BAYS = unary_union([s['bay'].buffer(1) for s in stops]) if stops else Polygon()

ends = collections.defaultdict(list)       # every arm of every junction
for i, (s, g, w) in enumerate(R):
    c = [tuple(np.round(p[:2], 1)) for p in g.coords]; q = LineString(c)
    for k, v in enumerate(c):
        if NODES[v] < 3: continue
        L = g.project(Point(v))
        if L > 1: ends[v].append((i, L, -1))
        if L < g.length - 1: ends[v].append((i, L, 1))
halts = []       # (point, direction of travel, half width, signalled, rank)
for v, arms in ends.items():
    if not ZONE.contains(Point(v)) or len(arms) < 3: continue
    lit = ST.query(Point(v), 'dwithin', 16).size > 0
    for i, L, sg in arms:
        s, g, w = R[i]; me = RANK[s['class']]
        if s['class'] in ('motorway',): continue
        room = L if sg < 0 else g.length - L; t0 = direction(g, L + sg * min(2, room / 2)) * sg; oth = [a for a in arms if a[0] != i or a[2] != sg]
        cross = [a for a in oth if abs(direction(R[a[0]][1], a[1] + a[2] * 1.5) @ t0) < .82 and RANK[R[a[0]][0]['class']] >= max(me, .5)]
        if not cross or (not lit and max(RANK[R[a[0]][0]['class']] for a in cross) <= me and len([a for a in cross]) < 2): continue
        if me == 0 and room < 12: continue
        body = unary_union([shapely.ops.substring(R[a[0]][1], *(sorted((a[1], a[1] + a[2] * 14)))).buffer(R[a[0]][2] / 2, cap_style='flat') for a in cross]); d = 2.
        while d < min(16, room - 3) and body.distance(Point(at(g, L + sg * d))) < (.7 if not lit or me == 0 else 2.2): d += .4
        if d > min(16, room - 3) or (lit and me >= 1 and room < 9): continue
        p, t = at(g, L + sg * d), -direction(g, L + sg * d) * sg
        if any(math.dist(p, h[0]) < 6 and h[1] @ t > .5 for h in halts) or Point(p).distance(CROSS) < (0 if CROSS.is_empty else .4) and not CROSS.is_empty: continue
        halts.append((p, t, w / 2, lit and me >= 1, me, room))
CLEAR = unary_union([Point(k).buffer(6.5) for k in JOIN] + [CROSS] + [Polygon([h[0] + h[1] * a + left(h[1]) * b for a, b in ((-.6, -4), (4, -4), (4, 4), (-.6, 4))]) for h in halts]); shapely.prepare(CLEAR)

# ------------------------------------------------------------------ parked cars on quiet streets
routes = unary_union([LineString([(q[0], q[2]) for q in r]) for r in json.load(open(f'{HERE}/../assets/routes.json'))]).buffer(3.6); paint = ['8f959a', 'd8dadb', '2a2f36', '24406e', '8c1d1d', 'b9bdc0', '5b6b78', 'e8e8e4', '3c5a4a', '9aa7b0', 'c4b79a']; parked = []
for s, g, w in R:
    if s['class'] not in ('residential', 'unclassified') or not ZONE.contains(g) or QUAY.intersects(g) or g.length < 30 or zlib.crc32(s['id'].encode()) % 5 > 2: continue
    side = 1 if zlib.crc32(s['id'].encode()) & 8 else -1; run = []
    for d in np.arange(9, g.length - 9, 5.8):
        t = direction(g, d); n = left(t) * side; c = at(g, d) + n * (w / 2 - 1.12); f = Polygon([c + t * a + n * b for a, b in ((-2.8, -.95), (2.8, -.95), (2.8, .85), (-2.8, .85))])
        if ROAD.contains(f) and not f.intersects(CLEAR) and not f.intersects(BAYS) and not f.intersects(routes) and not f.intersects(SETTS):
            parked.append(f); rect('line_white', c - n * .98 + t * 0, t, 1.6, .09); 
            if rnd.random() < .74: CARS.append(dict(at=[round(float(c[0]), 2), round(H(*map(float, c)), 2), round(float(c[1]), 2)], turn=round(math.atan2(-t[0], -t[1]) + (0 if side > 0 else math.pi), 3), paint=rnd.choice(paint)))
PARK = unary_union(parked).buffer(.4) if parked else Polygon()

# ------------------------------------------------------------------ paint
def markings():
    for s, g, w in R:
        if s['class'] in ('service', 'living_street') or not ZONE.intersects(g): continue
        for q in parts(g.difference(CLEAR).difference(SETTS).intersection(ZONE)):
            if q.length < 5: continue
            hot = min(JT.geometries[JT.nearest(Point(at(q, x)))].distance(Point(at(q, x))) for x in (0, q.length)) < 9
            strip(q, .1, 'line_white', *((4, 2) if RANK[s['class']] >= 3 or hot and q.length < 25 else (2, 4)))
        # Reflecting studs between the dashes.
    near = unary_union([g.buffer(9) for s, g, _ in R if RANK[s['class']] >= 1 and s['class'] != 'motorway']).intersection(ZONE).difference(SETTS.buffer(.5)).difference(CROSS).difference(PARK).difference(BAYS)
    for q in (ROAD.buffer(-.27), ROAD.buffer(-.44)):
        for p in polys(q):
            for r in (p.exterior, *p.interiors):
                for l in parts(shapely.line_merge(r.intersection(near)) if r.intersection(near).geom_type != 'LineString' else r.intersection(near)):
                    if l.length > 3: strip(l, .075, 'line_yellow', on=2.)
    for p, t, h, lit, me, room in halts:
        n = left(t); lane = p + n * h / 2; f = lambda b: min(h - .3, h)
        if lit:
            rect('line_white', lane, n, h - .45, .28)
            for k, d in enumerate((9., 21.)):
                c = lane - t * d
                if room > d + 12 and ROAD.contains(Point(c)) and not CROSS.intersects(Point(c).buffer(2)) and not BAYS.intersects(Point(c)): arrow(c, t)
        else:
            for o in (0, .36):
                for b in np.arange(.2, h - .5, .9): rect('line_white', p + n * (b + .3) - t * o, n, .6, .2)
            if me >= 1 and room > 14: tri(lane - t * 4.2, t)
    for c in crossings:
        p, t, n, w = c['p'], c['t'], c['n'], c['w']
        if c['lit']:
            for o in (-1.45, 1.45): [rect('line_white', p + t * o + n * b, t, .13, .13) for b in np.arange(-w / 2 + .3, w / 2 - .2, .42)]
            for sd in (1, -1):        # stop line on the approach side of each lane, with the zigzags behind it
                q = p - t * sd * 3.1 + n * sd * w / 4
                if ROAD.contains(Point(q)) : rect('line_white', q, n, w / 2 - .45, .26); zig(p, t * sd, n * sd, w)
        else:
            for k, b in enumerate(np.arange(-w / 2 + .35, w / 2 - .3, 1.1)): rect('line_white', p + n * (b + .27), t, 2.9, .55)
            for sd in (1, -1): [rect('line_white', p - t * sd * 2.7 + n * sd * b, n, .5, .2) for b in np.arange(.4, w / 2 - .4, .85)]; zig(p, t * sd, n * sd, w)
    for s in stops:
        c, t, n = s['c'], s['t'], s['n']; A = [c + t * a + n * b for a, b in ((-8, -1.25), (8, -1.25), (8, 1.05), (-8, 1.05))]
        for a, b in zip(A, A[1:] + A[:1]): strip(LineString([a, b]), .1, 'line_yellow', .9, .6) if np.linalg.norm(b - a) > 5 else strip(LineString([a, b]), .1, 'line_yellow')
        text('BUS STOP', c, t, 1.5, 0, 'line_yellow') if 0 else [text(w_, c + t * o, t, 2.0, 1.75, 'line_yellow') for w_, o in (('BUS', -1.6), ('STOP', 1.6))]
    # Yellow box junctions where the busiest lit streets cross.
    done = []
    for v, arms in sorted(ends.items(), key=lambda z: -sum(RANK[R[a[0]][0]['class']] for a in z[1])):
        if len(done) > 11 or len(arms) < 4 or not ZONE.contains(Point(v)) or not ST.query(Point(v), 'dwithin', 25).size or any(math.dist(v, o) < 60 for o in done) or sorted(RANK[R[a[0]][0]['class']] for a in arms)[-3] < 2: continue
        t = direction(R[arms[0][0]][1], arms[0][1] + arms[0][2] * 2); n = left(t); q = Polygon([np.array(v) + t * a + n * b for a, b in ((-5.5, -5.5), (5.5, -5.5), (5.5, 5.5), (-5.5, 5.5))]).intersection(ROAD.buffer(-.5)).difference(CROSS.buffer(.4))
        if q.is_empty or max(polys(q), key=lambda p: p.area).area < 55: continue
        q = max(polys(q), key=lambda p: p.area).simplify(.1); done.append(v); area('line_yellow', q.difference(q.buffer(-.18)))
        for sg in (1, -1):
            d = (t + n * sg) / math.sqrt(2); m = left(d); [area('line_yellow', LineString([np.array(v) + m * o - d * 9, np.array(v) + m * o + d * 9]).buffer(.055, cap_style='flat').intersection(q)) for o in np.arange(-8.75, 8.8, 1.45)]
    print(len(done), 'box junctions')

def arrow(c, t, L=4.):
    n = left(t); f = lambda P: [c + t * a + n * b for a, b in P]; area('line_white', Polygon(f(((-L / 2, -.08), (L / 2 - 1.3, -.08), (L / 2 - 1.3, -.36), (L / 2, 0), (L / 2 - 1.3, .36), (L / 2 - 1.3, .08), (-L / 2, .08)))))
def tri(c, t):
    n = left(t); P = Polygon([c + t * a + n * b for a, b in ((1.4, -.62), (1.4, .62), (-1.9, 0))]); area('line_white', P.difference(P.buffer(-.17, join_style='mitre')))
def zig(p, t, n, w):
    """Zigzags on the kerb side, before the crossing."""
    a = [p - t * (3.6 + k * 2.) + n * (w / 2 - .62 + (.26 if k % 2 else -.26)) for k in range(6)]
    for x, y in zip(a, a[1:]):
        m = (x + y) / 2
        if not ROAD.contains(Point(m).buffer(.4)) or JT.query(Point(m), 'dwithin', 8).size: return
        rect('line_white', m, (y - x) / np.linalg.norm(y - x), 1.75, .1)

# ------------------------------------------------------------------ ironwork, repairs, tactile paving
def set_in():
    for s, g, w in R:
        if not ZONE.intersects(g) or s['class'] == 'motorway': continue
        old = zlib.crc32(s['id'].encode()) % 100 / 100; small = s['class'] in ('service', 'living_street')
        for d in np.arange(rnd.uniform(3, 9), g.length - 2, 16 if not small else 26):
            p, t = at(g, d), direction(g, d); n = left(t)
            for sd in (1, -1):
                c = p + n * sd * (w / 2 - .26)
                if ROAD.contains(Point(c).buffer(.24)) and ROAD.exterior.distance(Point(c)) < .6 if ROAD.geom_type == 'Polygon' else ROAD.contains(Point(c).buffer(.24)) and ROAD.boundary.distance(Point(c)) < .6: decal(2, c, t, .45, .38)
        for d in np.arange(rnd.uniform(2, 14), g.length - 3, 23):
            p, t = at(g, d), direction(g, d); n = left(t); c = p + n * rnd.choice((-1, 1)) * rnd.uniform(.5, w / 2 - 1.1); ok = ROAD.contains(Point(c).buffer(.8)) and not CROSS.intersects(Point(c).buffer(.6))
            if not ok: continue
            if rnd.random() < .5: decal(0, c, t, 1.5, 1.35, rnd.uniform(0, .45), .009)
            decal(1, c, t, .78, .78) if rnd.random() < .7 else decal(3, c, t, .9, .7)
        k = 0
        while k < g.length / (24 if old > .4 else 45):      # trenches and pot-hole repairs
            k += 1; d = rnd.uniform(1, g.length - 1) if g.length > 3 else 1; p, t = at(g, d), direction(g, d); n = left(t); l, b = (rnd.uniform(4, 13), rnd.uniform(.55, .95)) if rnd.random() < .45 else (rnd.uniform(.9, 2.6), rnd.uniform(.7, 1.7)); 
            if rnd.random() < .22: t, n = n, -t; l = min(l, w - .3); c = p
            else: c = p + n * rnd.choice((-1, 1)) * rnd.uniform(.3, max(.4, w / 2 - b / 2 - .5))
            f = Polygon([c + t * a + n * e for a, e in ((-l / 2, -b / 2), (l / 2, -b / 2), (l / 2, b / 2), (-l / 2, b / 2))])
            if ROAD.contains(f) and not f.intersects(CROSS) and not f.intersects(SETTS): decal(0, c, t, l, b, lift=.007)
    for s in stops: [decal(5, s['c'] + s['t'] * rnd.uniform(-5, 6) + s['n'] * rnd.uniform(-.4, .4), s['t'], rnd.uniform(.8, 2.2), rnd.uniform(.5, 1.)) for _ in range(5)]
    for f in parked: c = np.array(f.centroid.coords[0]); decal(5, c, np.array([1., 0]), rnd.uniform(.5, 1.1), rnd.uniform(.5, 1.1))
    for c in crossings:
        for sd in (1, -1):
            for k in range(7):
                for j in range(2 if not c['lit'] else 3):
                    q = c['p'] + c['n'] * sd * (c['w'] / 2 + .52 + j * .4) + c['t'] * (k - 3) * .4
                    if PAVE.contains(Point(q).buffer(.18)): decal(4, q, c['t'], .4, .4, .9 if c['lit'] else .1, K + .006)

# ------------------------------------------------------------------ things that stand on the pavement
posts = [tuple(p) for p in json.load(open(f'{HERE}/data/posts.json'))]; near_b = shapely.STRtree(polys(BUILT)); STATION = Polygon([(-1120, 60), (-900, 0), (-880, 130), (-1100, 200)])
def free(p, r=.4, wall=.35, gap=1.1):
    q = Point(p); c = q.buffer(r)
    return not WAYS.dwithin(q, r + 1.75) and not TIGHT.dwithin(q, r + 4.) and ZONE.contains(q) and not QUAY.contains(q) and PAVE.contains(c) and not ROAD.intersects(q.buffer(r + .25)) and near_b.query(q, 'dwithin', r + wall).size == 0 and math.dist(p, (-741, -478)) > 21 and math.dist(p, (-792, -919)) > 9 and all((p[0] - a) ** 2 + (p[1] - b) ** 2 > (r + gap) ** 2 for a, b in posts)
def claim(p, r): posts.append((float(p[0]), float(p[1]))); SPOTS.append([round(float(p[0]), 2), round(float(p[1]), 2), round(r, 2)])
def v3(p, e=0.): return V(p[0], H(float(p[0]), float(p[1])) + K + e, p[1])
def frame(t): t = V(t[0], 0, t[1]); return [t, U, np.cross(t, U)]
def shove(p, r, n):
    """Moves a thing recorded on the map to the nearest clear bit of pavement."""
    for d in (0, .5, 1., 1.6, 2.4, -.6, -1.2):
        if free(p + n * d, r): return p + n * d

def furniture():
    n_ = collections.Counter()
    for c in crossings:
        for sd in (1, -1):
            for al in ((1,) if c['lit'] else (1, -1)):
                q = c['p'] + c['n'] * sd * (c['w'] / 2 + .75) - c['t'] * sd * al * 1.95
                if not free(q, .16, .1, .3): continue
                if c['lit']: street.Gh = lambda x, z: H(float(x), float(z)) + K; street.signal(M, q, -c['t'] * sd); w = v3(q, 1.05) + V(c['n'][0], 0, c['n'][1]) * -sd * .0; M.box('paint_yellow', w + V(-c['t'][0], 0, -c['t'][1]) * .1 * sd, (.14, .24, .12), frame(c['t'])); n_['signals'] += 1
                else:
                    if al < 0: continue
                    p = v3(q); [M.cyl('white' if i % 2 else 'black', p + U * i * .45, .055, .45, 10) for i in range(6)]; M.tube('sign_warm', [p + U * (2.7 + .3 * k) for k in np.linspace(0, 1, 7)], [.02, .11, .15, .16, .15, .11, .02], 12); lamp(p + U * 2.6, '#ffb040', .8, 5, 'omni', seen=90); n_['beacons'] += 1
                solid.cyl('concrete', v3(q), .1, 3, 5); claim(q, .25)
    for p, t, h, lit, me, room in halts:
        if not lit: continue
        q = p + left(t) * (h + .6) - t * .4
        if free(q, .16, .1, .3): street.signal(M, q, -t); solid.cyl('concrete', v3(q), .1, 3, 5); claim(q, .25); n_['signals'] += 1
    for s in stops:
        p = s['p'] + s['n'] * (s['w'] / 2 + 1.9); done = False
        for a in (0, 3, -3, 6, -6):
            q = p + s['t'] * a
            if all(free(q + s['t'] * b, .8, .5, .4) for b in (-1.6, 0, 1.6)): street.bus_stop(M, q, s['t']); solid.box('concrete', v3(q, 1.), (4., 2.4, 1.3), frame(s['t'])); [claim(q + s['t'] * b, 1.1) for b in (-1.6, 0, 1.6)]; done = True; n_['shelters'] += 1; break
        q = s['p'] + s['n'] * (s['w'] / 2 + .7) + s['t'] * (4.6 if done else 0)
        if free(q, .12, .1, .3): w = v3(q); M.cyl('alu_grey', w, .045, 2.9, 8); X = frame(s['n']); M.box('paint_yellow', w + U * 2.65 + X[0] * .28, (.5, .62, .04), X); M.box('black', w + U * 2.8 + X[0] * .28, (.36, .1, .05), X); M.box('white', w + U * 1.45 + X[0] * .02, (.34, .5, .07), X); solid.cyl('concrete', w, .08, 3, 5); claim(q, .2); n_['flags'] += 1
    for r in INFRA:
        c = r['class']
        if c not in ('waste_basket', 'bench', 'bicycle_parking', 'bollard', 'post_box', 'atm', 'information', 'fire_hydrant', 'charging_station', 'vending_machine'): continue
        p = np.array(r['g'].coords[0]); i = nearest(r['g'], d=30); t = direction(LINES[i], LINES[i].project(r['g'])) if i is not None else np.array([1., 0]); n = left(t); n = n if i is None or (p - at(LINES[i], LINES[i].project(r['g']))) @ n > 0 else -n; big = dict(bench=.9, bicycle_parking=1.4, waste_basket=.35, charging_station=.4, vending_machine=.5).get(c, .2); q = shove(p, big, n)
        if q is None or c in ('atm',): continue
        if c == 'waste_basket': bin_(q, t)
        elif c == 'bench': street.bench(M, q, t); solid.box('concrete', v3(q, .3), (2., .6, .5), frame(t))
        elif c == 'bollard': M.cyl('gloss_black', v3(q), .08, .95, 10); M.cyl('steel', v3(q, .78), .083, .07, 10); solid.cyl('concrete', v3(q), .1, 1, 5)
        elif c == 'post_box': w = v3(q); M.cyl('paint_red', w, .23, 1.35, 18); M.cyl('paint_red', w + U * 1.35, .27, .1, 18); M.cyl('black', w, .25, .22, 18); M.box('black', w + U * 1.15 + V(-n[0], 0, -n[1]) * .22, (.2, .04, .04), frame(t)); solid.cyl('concrete', w, .25, 1.4, 6)
        elif c == 'bicycle_parking':
            for k in (-1.2, -.4, .4, 1.2):
                w = v3(q + t * k); o = V(n[0], 0, n[1]) * .38; M.tube('steel', [w - o, w - o + U * .68, w - o * .75 + U * .8, w + o * .75 + U * .8, w + o + U * .68, w + o], .024, 7, False)
                if rnd.random() < .5: cycle(w + V(t[0], 0, t[1]) * .12, V(n[0], 0, n[1]))
            solid.box('concrete', v3(q, .4), (2.6, .8, .8), frame(t))
        elif c == 'fire_hydrant': M.box('paint_yellow', v3(q, .75), (.22, .28, .04), frame(t)); M.cyl('concrete', v3(q), .04, .65, 6)
        else: M.box('panel_dark', v3(q, .85), (.55, 1.7, .4), frame(t)); M.box('sign_blue', v3(q, 1.3), (.45, .6, .42), frame(t)); solid.box('concrete', v3(q, .85), (.55, 1.7, .4), frame(t))
        claim(q, big + .15); n_[c] += 1
    # Between those: bins, cabinets, planters and seats along the streets people use.
    for s, g, w in R:
        if RANK[s['class']] < 1 or s['class'] == 'motorway' or not s['name']: continue
        for k, d in enumerate(np.arange(9, g.length - 6, 13.)):
            t = direction(g, d); sd = 1 if k % 2 else -1; n = left(t) * sd; edge = at(g, d) + n * (w / 2 + .85); v = rnd.random()
            if v < .26 and free(edge, .35): bin_(edge, t); claim(edge, .5); n_['more bins'] += 1
            elif v < .44:
                q = edge + n * .1
                if free(q, .55): h = rnd.uniform(1.1, 1.45); M.box('paint_green' if rnd.random() < .5 else 'alu_grey', v3(q, h / 2), (rnd.uniform(.8, 1.3), h, .38), frame(t)); M.box('black', v3(q, .06), (1.3, .12, .42), frame(t)); solid.box('concrete', v3(q, .6), (1.2, 1.2, .4), frame(t)); claim(q, .75); n_['cabinets'] += 1
            elif v < .62 and free(edge, .1, .1, .5): sign_post(edge, t, n, rnd.choice(('20', 'P', 'loading', 'none'))); claim(edge, .2); n_['signs'] += 1
            elif v < .72 and free(edge + n * .3, .75): planter(edge + n * .3); claim(edge + n * .3, .85); n_['planters'] += 1
    # Pavement cafes and A-boards outside shops in the pedestrian streets.
    for s in ground.seg:
        if s['class'] != 'pedestrian' or s['g'].geom_type != 'LineString' or not s['name'] or s['g'].length < 25: continue
        g = s['g']
        for k, d in enumerate(np.arange(6, g.length - 4, 8.)):
            t = direction(g, d); n = left(t) * (1 if k % 2 else -1); p = at(g, d); far = next((e for e in np.arange(2.5, 13, .5) if BUILT.contains(Point(p + n * e))), None)
            if far is None or far < 4: continue
            v = rnd.random(); q = p + n * (far - 1.8)
            if v < .34 and free(q, 1.05): cafe(q, t); claim(q, 1.2); n_['cafe tables'] += 1
            elif v < .52 and free(p + n * (far - 1.2), .35): board(p + n * (far - 1.2), t); claim(p + n * (far - 1.2), .5); n_['boards'] += 1
            elif v < .66 and free(p + n * (far - 2.6), .75): planter(p + n * (far - 2.6)); claim(p + n * (far - 2.6), .85); n_['planters'] += 1
            elif v < .76 and free(p + n * 2.4, .35): bin_(p + n * 2.4, t); claim(p + n * 2.4, .5); n_['more bins'] += 1
    print(dict(n_))

def bin_(q, t):
    X = frame(t); w = v3(q); M.box('gloss_black', w + U * .52, (.52, 1.0, .5), X); M.box('black', w + U * .86, (.36, .16, .53), X); M.box('steel', w + U * 1.04, (.56, .05, .54), X); M.box('gold', w + U * .55, (.2, .2, .515), X); solid.box('concrete', w + U * .5, (.5, 1, .5), X)
def cycle(w, f):
    c = rnd.choice(('paint_blue', 'paint_red', 'paint_teal', 'black', 'steel')); s = np.cross(f, U); r = .33; A, B = w - f * .5 + U * r, w + f * .52 + U * r; C = [V(math.cos(a), math.sin(a), 0) for a in np.linspace(0, 2 * math.pi, 17)]
    for h in (A, B): M.tube('rubber', [h + (f * c_[0] + U * c_[1]) * r for c_ in C], .02, 5, False)
    bb, seat, head = w + U * .3 - f * .06, w + U * .85 - f * .22, w + U * .85 + f * .36
    for a, b in ((A, bb), (bb, seat), (bb, head), (seat, head), (A, seat), (B, head)): M.bar(c, a, b, .032)
    M.box('black', seat + U * .05, (.12, .05, .26), [s, U, -f]); M.bar('black', head + U * .12 - s * .26, head + U * .12 + s * .26, .03); M.bar('black', head, head + U * .12, .03)
def sign_post(q, t, n, kind):
    w = v3(q); X = frame(t); M.cyl('alu_grey', w, .038, 2.75, 8); f = -X[0]; solid.cyl('concrete', w, .07, 3, 5); c = w + U * 2.45; f = V(-t[0], 0, -t[1]) if n @ left(t) > 0 else V(t[0], 0, t[1])
    disc = lambda m, r, o: M.tube(m, [c + f * o, c + f * (o + .012)], r, 20)
    if kind == '20': disc('paint_red', .26, .05); disc('white', .195, .065); sign('20', c + f * .085, f, .2, 'black', depth=.01)
    elif kind == 'P': Y = [np.cross(U, f), U, f]; M.box('sign_blue', c + f * .055, (.42, .56, .02), Y); sign('P', c + f * .075, f, .36, 'white', depth=.01)
    elif kind == 'loading': Y = [np.cross(U, f), U, f]; M.box('white', c - U * .3 + f * .055, (.32, .42, .02), Y); M.box('paint_yellow', c - U * .22 + f * .067, (.26, .12, .02), Y)
    else: disc('paint_red', .26, .05); M.box('white', c + f * .07, (.36, .09, .02), [np.cross(U, f), U, f])
def planter(q):
    w = v3(q); r = .55; M.tube('concrete_pale' if rnd.random() < .5 else 'panel_dark', [w, w + U * .55, w + U * .56], [r * .8, r, r * .94], 18); M.cyl('bark', w + U * .5, r * .93, .04, 16); solid.cyl('concrete', w, r, .8, 7)
    for i in range(16): a = rnd.random() * 6.28; d = rnd.random() ** .5 * r * .75; p = w + V(math.cos(a) * d, .54, math.sin(a) * d); h = rnd.uniform(.14, .42); M.tube('leaves_flat', [p, p + U * h * .5, p + U * h], [.05, .13, .02], 6, False); rnd.random() < .6 and M.box(rnd.choice(('paint_red', 'paint_yellow', 'white', 'sandstone_pink')), p + U * h, (.09, .07, .09))
def board(q, t):
    w = v3(q); X = frame(t); [M.box('black', w + U * .5 + X[2] * s * .16, (.6, 1.0, .03), [X[0], unit(U - X[2] * s * .28), np.cross(X[0], unit(U - X[2] * s * .28))]) for s in (1, -1)]; [M.box('white', w + U * (.8 - k * .15) + X[2] * s * (.10 + k * .042), (.4 - .1 * (k % 2), .045, .03), X) for k in range(4) for s in (1, -1)]
def cafe(q, t):
    X = frame(t); w = v3(q); M.cyl('steel', w, .22, .03, 14); M.cyl('steel', w, .03, .72, 8); M.cyl('timber', w + U * .72, .36, .035, 18); solid.cyl('concrete', w, .5, .8, 6)
    for a in (0.3, 2.3, 4.3):
        d = V(math.cos(a), 0, math.sin(a)); c = w + d * .68; Y = [np.cross(U, d), U, d]; M.box('alu_dark', c + U * .45, (.4, .035, .4), Y); M.box('alu_dark', c + d * .2 + U * .68, (.4, .42, .03), Y); [M.bar('alu_dark', c + Y[0] * i * .17 + d * j * .17, c + Y[0] * i * .17 + d * j * .17 + U * .45, .022) for i in (1, -1) for j in (1, -1)]
    if rnd.random() < .5:
        m = rnd.choice(('paint_red', 'paint_teal', 'paint_green', 'render_cream', 'paint_blue')); M.cyl('steel', w + U * .75, .022, 1.75, 6); T = w + U * 2.75
        for k in range(8): a, b = k * math.pi / 4, (k + 1) * math.pi / 4; A, B = (w + V(math.cos(x) * 1.25, 2.2, math.sin(x) * 1.25) for x in (a, b)); M.tri_soup(m, [T, B, A], [unit((A + B) / 2 - w - U * 1.3)] * 3, [(0, 0), (1, 0), (1, 1)], (0, 1, 2)); M.tri_soup(m, [T, A, B], [-U] * 3, [(0, 0), (1, 0), (1, 1)], (0, 1, 2)); M.quad(m, A - U * .14, B - U * .14, B, A); M.quad(m, B - U * .14, A - U * .14, A, B)

if __name__ == '__main__':
    print(len(crossings), 'crossings', len(stops), 'bus stops', len(halts), 'stop and give-way lines', len(CARS), 'cars'); markings(); set_in(); furniture()
    M.save('roads'); solid.save('solid_roads', 90, False); json.dump([SIGNS, LAMPS], open(f'{HERE}/data/roads_extra.json', 'w')); json.dump(CARS, open(f'{HERE}/data/roads_cars.json', 'w')); json.dump(SPOTS, open(f'{HERE}/data/street_spots.json', 'w'))
