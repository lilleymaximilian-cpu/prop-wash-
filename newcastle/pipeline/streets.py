"""Step 6: what's on the streets: markings, lamps, signals, signs, trees, furniture, parked cars, access gates,
plus the network the traffic, minimap and street-name display use, and where the teleport menu puts you."""
import json, pickle, collections, math
import pyarrow.parquet as pq
import shapely
from shapely.ops import unary_union, substring
from shapely import STRtree
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw, ImageFont
from common import *
from chunkio import *
from buildings import hat, zone, ring_pts, rnd
from network import MAIN, layer_of

net = pickle.load(open(WORK / 'network.pkl', 'rb')); ws, foot, P, Z, E, W, kind = (net[k] for k in ('net', 'foot', 'P', 'z', 'E', 'W', 'kind'))
G = pickle.load(open(WORK / 'ground.pkl', 'rb')); fp = pickle.load(open(WORK / 'footprints.pkl', 'rb')); shapely.prepare(fp)
hand = json.load(open(WORK / 'hand.json'))
rng = np.random.default_rng(7)
lower, wet = G['lower'], G['wet']; shapely.prepare(lower); shapely.prepare(wet)
main = [i for i, w in enumerate(ws) if w['cls'] in MAIN]; mset = set(main)
road_area = unary_union([ws[i]['line'].buffer(ws[i]['w'] / 2) for i in main]); shapely.prepare(road_area)
deck_area = unary_union([d['g'] for d in G['decks']]); shapely.prepare(deck_area)
tags_of = lambda r: dict(r.get('source_tags') or [])
def load(ty):
    out = []
    for r in pq.read_table(RAW / f'overture-{ty}.parquet').to_pylist():
        g = shapely.from_wkb(r['geometry'])
        if g.geom_type != 'Point': g = (g if g.is_valid else g.buffer(0)).intersection(shapely.box(LON0 - .008, LAT0 - .008, LON1 + .008, LAT1 + .008))
        if g.is_empty: continue
        r['g'] = shapely.transform(g, lambda c: np.column_stack(to_local(c[:, 0], c[:, 1]))); r['tags'] = tags_of(r); out.append(r)
    return out
inside = lambda x, y, m=2: X0 + m < x < X1 - m and Y0 + m < y < Y1 - m
infra, land, lu = load('infrastructure'), load('land'), load('land_use')

# ------------------------------------------------------------------ roads as paths with heights
class Path:
    def __init__(s, i):
        s.i, s.w = i, ws[i]; idx = s.w['idx']; s.p, s.z = P[idx], Z[idx]
        s.s = np.r_[0, np.cumsum(np.hypot(*np.diff(s.p, axis=0).T))]; s.L = s.s[-1]
        k = [kd for (a, b), kd in zip(zip(idx, idx[1:]), [0] * len(idx))]
    def at(s, d, off=0.0):
        d = np.clip(np.asarray(d, float), 0, s.L); x, y, z = np.interp(d, s.s, s.p[:, 0]), np.interp(d, s.s, s.p[:, 1]), np.interp(d, s.s, s.z)
        a, b = np.clip(d - .8, 0, s.L), np.clip(d + .8, 0, s.L); tx = np.interp(b, s.s, s.p[:, 0]) - np.interp(a, s.s, s.p[:, 0]); ty = np.interp(b, s.s, s.p[:, 1]) - np.interp(a, s.s, s.p[:, 1])
        n = np.maximum(np.hypot(tx, ty), 1e-6); tx, ty = tx / n, ty / n
        return x - ty * off, y + tx * off, z, tx, ty          # +off is to the left
paths = {i: Path(i) for i in range(len(ws)) if not ws[i]['rail']}
nodes = collections.defaultdict(list)
for i in main: nodes[ws[i]['idx'][0]].append((i, 0)); nodes[ws[i]['idx'][-1]].append((i, 1)); 
for i in main:
    for k in ws[i]['idx'][1:-1]:
        if k in nodes: nodes[k].append((i, 2))
def junction(n): return sum(2 if e == 2 else 1 for _, e in nodes[n]) >= 3
bykind = collections.defaultdict(set)
for (a, b), i, k in zip(E, W, kind): bykind[i].add((int(k), int(a), int(b)))
decked = {i: {n for k, a, b in v if k for n in (a, b)} for i, v in bykind.items()}

st = Store(); keyok = lambda k: 0 <= k[0] < (X1 - X0) // CHUNK and 0 <= k[1] < (Y1 - Y0) // CHUNK
MK = collections.defaultdict(lambda: ([], [], [])); DC = collections.defaultdict(lambda: ([], [], []))
WHITE, YELLOW, RED = 0, 1, 2
def bays(w): return w['cls'] in ('unclassified', 'residential') and w['w'] >= 6.1 and int(w['id'][1:]) % 3 == 0      # some side streets have parking on the left in place of yellow lines
onroad = lambda x, y, z: np.where(np.abs(hat(x, y) - z) < .45, hat(x, y), z)
def strip(p, d0, d1, off, width, col):
    """A painted line along a road, following its surface."""
    if d1 - d0 < .15: return
    n = max(2, int(math.ceil((d1 - d0) / 2)) + 1); d = np.linspace(d0, d1, n); x, y, z, tx, ty = p.at(d, off); h = width / 2
    a = np.column_stack([x - ty * h, y + tx * h]); b = np.column_stack([x + ty * h, y - tx * h]); quad_strip(a, b, z, col)
def quad_strip(a, b, z, col):
    key = st.key(*a[0]); 
    if not keyok(key): return
    V, C, I = MK[key]; base = sum(map(len, V)); n = len(a)
    V.append(np.column_stack([np.concatenate([a, b]), np.concatenate([onroad(*a.T, z), onroad(*b.T, z)]) + .012])); C.append(np.full(2 * n, col)); k = np.arange(n - 1)
    I.append(np.concatenate([np.stack([k, k + n, k + n + 1], 1), np.stack([k, k + n + 1, k + 1], 1)]) + base)
def dashes(p, d0, d1, off, on, gap, w, col=WHITE):
    d = d0 + gap / 2
    while d < d1 - .5: strip(p, d, min(d + on, d1), off, w, col); d += on + gap
def across(p, d, o0, o1, thick, col=WHITE, dash=None):
    """A line across the road from offset o0 to o1."""
    n = max(2, int(abs(o1 - o0) / 1.5) + 1) if not dash else 2
    spans = [(o0, o1)] if not dash else [(o, min(o + dash[0], max(o0, o1))) for o in np.arange(min(o0, o1), max(o0, o1) - .1, sum(dash))]
    x, y, z, tx, ty = (float(v) for v in p.at(d))
    for u0, u1 in spans:
        o = np.linspace(u0, u1, n); c = np.column_stack([x - ty * o, y + tx * o]); t = np.array([tx, ty]) * thick / 2
        if u1 > u0: quad_strip(c + t, c - t, z, col)
        else: quad_strip(c - t, c + t, z, col)

# Road words and arrows come from a small sheet.
WORDS = ['BUS', 'LANE', 'KEEP', 'CLEAR', 'SLOW', 'TAXI', '20', '30', '^', '<^', '^>', 'LOOK']
def words():
    im = Image.new('L', (1024, 256 * 3)); d = ImageDraw.Draw(im); f = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'
    for i, w in enumerate(WORDS):
        x, y = (i % 4) * 256, (i // 4) * 256; t = Image.new('L', (256, 256)); q = ImageDraw.Draw(t)
        if '^' in w:
            q.rectangle([118, 60, 138, 250], fill=255); q.polygon([(128, 4), (92, 74), (164, 74)], fill=255)
            if w != '^': m = 1 if '>' in w else -1; q.line([(128, 170), (128 + m * 60, 130)], fill=255, width=20); q.polygon([(128 + m * 104, 112), (128 + m * 54, 86), (128 + m * 58, 158)], fill=255)
        else:
            s = 200
            while q.textlength(w, font=ImageFont.truetype(f, s)) > 246: s -= 4
            ff = ImageFont.truetype(f, s); b = q.textbbox((0, 0), w, font=ff); g = Image.new('L', (256, b[3] - b[1] + 4)); ImageDraw.Draw(g).text(((256 - b[2] + b[0]) / 2 - b[0], 2 - b[1]), w, fill=255, font=ff); t = g.resize((256, 256))
        im.paste(t, (x, y))
    im.save(OUT.parent / 'textures' / 'words.png')
def word(p, d, off, w, fwd=1, width=2.0, length=3.6):
    x, y, z, tx, ty = (float(v) for v in p.at(d, off)); t = np.array([tx, ty]) * fwd; n = np.array([-t[1], t[0]]); c = np.array([x, y]); key = st.key(x, y)
    if not keyok(key): return
    q = np.array([c - t * length / 2 + n * width / 2, c - t * length / 2 - n * width / 2, c + t * length / 2 - n * width / 2, c + t * length / 2 + n * width / 2]); i = WORDS.index(w); u, v = (i % 4) / 4, (i // 4) / 3
    V, U, I = DC[key]; b = sum(map(len, V)); V.append(np.column_stack([q, onroad(*q.T, z) + .016])); U.append([[u, v + 1 / 3], [u + .25, v + 1 / 3], [u + .25, v], [u, v]]); I.append(np.array([[0, 1, 2], [0, 2, 3]]) + b)

# ------------------------------------------------------------------ instances
INST = collections.defaultdict(lambda: collections.defaultdict(list)); count = collections.Counter()
def put(kind_, x, y, z=None, rot=0.0, v=0.0, s=1.0):
    """rot: which way it faces, radians anticlockwise from east."""
    if not inside(x, y): return
    if z is None: z = float(hat(x, y)) + (0.10 if not shapely.contains_xy(lower, x, y) else 0)
    INST[st.key(x, y)][kind_].append((x, y, z, rot, v, s)); count[kind_] += 1
def free(x, y, r=.3, road=.35):
    pt = shapely.Point(x, y)
    return inside(x, y) and not shapely.dwithin(fp, pt, r) and not shapely.dwithin(lower, pt, road) and not shapely.dwithin(wet, pt, .6)

sig = [r for r in infra if r['class'] == 'traffic_signals' and r['g'].geom_type == 'Point']
cross = [r for r in infra if r['class'] == 'crossing' and r['g'].geom_type == 'Point']
give = [r for r in infra if r['class'] == 'give_way' and r['g'].geom_type == 'Point']
MT = STRtree([ws[i]['line'] for i in main])
def nearest(pt, lim=6):
    q = MT.query(pt.buffer(lim)); q = [(ws[main[k]]['line'].distance(pt), main[k]) for k in q]
    return min(q) if q and min(q)[0] < lim else (None, None)
sigp = np.array([[r['g'].x, r['g'].y] for r in sig]); sigt = cKDTree(sigp)
busy = lambda w: w['cls'] in ('trunk', 'primary', 'secondary', 'tertiary')
signal_nodes = []
def main_marks():
    for i in main:
        p, w = paths[i], ws[i]; idx = w['idx']; wd, ln = w['w'], w['lanes'] or 1; mway = w['cls'] == 'motorway' or (w['tags'].get('highway') or '').startswith('trunk') and w['oneway'] and num(w['tags'].get('maxspeed')) >= 40
        # Leave the middle of junctions clear.
        cuts = []
        for k, n in enumerate(idx):
            if n in nodes and junction(n):
                o = max([ws[j]['w'] for j, _ in nodes[n] if j != i] or [0]); same = all(ws[j]['name'] == w['name'] and ws[j]['oneway'] for j, _ in nodes[n])
                cuts.append((p.s[k] - o / 2 - (1.2 if not same else 0), p.s[k] + o / 2 + (1.2 if not same else 0)))
        spans, a = [], 0.0
        for c0, c1 in sorted(cuts):
            if c0 > a: spans.append((a, c0))
            a = max(a, c1)
        if a < p.L: spans.append((a, p.L))
        w['spans'] = spans
        if any(num(w['tags'].get('surface') == 'sett') for _ in (0,)) or w['cls'] == 'living_street': continue
        for d0, d1 in spans:
            if d1 - d0 < 1.5: continue
            if not w['oneway'] and ln >= 2 and wd > 5.2:
                if ln >= 4: strip(p, d0, d1, .1, .1, WHITE); strip(p, d0, d1, -.1, .1, WHITE)
                elif busy(w): dashes(p, d0, d1, 0 if ln != 3 else wd / 6, 4, 2, .10)
                elif wd >= 6: dashes(p, d0, d1, 0, 2, 4, .10)
                per = wd / ln
                if ln >= 4:
                    for q in range(1, ln // 2): dashes(p, d0, d1, q * per, 2, 4, .10); dashes(p, d0, d1, -q * per, 2, 4, .10)
                elif ln == 3: dashes(p, d0, d1, -wd / 6, 2, 4, .10)
            elif w['oneway'] and ln >= 2:
                per = (wd - (1.0 if mway else 0)) / ln
                for q in range(1, ln): dashes(p, d0, d1, -ln * per / 2 + q * per, 2 if not mway else 2, 4 if not mway else 7, .10 if not mway else .15)
            if mway: strip(p, d0, d1, wd / 2 - .35, .15, WHITE); strip(p, d0, d1, -wd / 2 + .35, .15, WHITE)
            elif zone(*p.p[len(p.p) // 2]) in ('grainger', 'centre', 'quay', 'uni', 'west') and (busy(w) or w['cls'] in ('unclassified', 'residential')):
                for sd in (1, -1):
                    if sd == 1 and bays(w): continue
                    for o in (.28, .48): strip(p, d0 + .6, d1 - .6, sd * (wd / 2 - o), .07, YELLOW)
        # Bus lanes: a solid line and the words, on the left.
        t = w['tags']; bl = t.get('bus:lanes') or t.get('psv:lanes') or ''; has = 'designated|' in bl or t.get('lanes:psv') or t.get('lanes:bus') or t.get('busway:left') or t.get('busway') in ('lane',) or t.get('lanes:psv:forward') or t.get('lanes:bus:forward')
        if has and ln >= 2:
            fw = w['oneway'] or 1; o = (wd / 2 - wd / ln) * fw
            for d0, d1 in spans:
                strip(p, d0 + 1, d1 - 1, o, .25, WHITE)
                for d in np.arange(d0 + 8, d1 - 8, 45): word(p, d, o + wd / ln / 2 * fw, 'LANE', fw); word(p, d - 4.4 * fw, o + wd / ln / 2 * fw, 'BUS', fw)
        elif w['access'] == 'bus' and p.L > 25:
            fw = w['oneway'] or 1; word(p, p.L / 2 if fw > 0 else p.L / 2, wd / 4 if not w['oneway'] else 0, 'LANE', fw); word(p, p.L / 2 - 4.4 * fw, wd / 4 if not w['oneway'] else 0, 'BUS', fw)
    # Ends of side roads: stop lines at signals, give-way lines elsewhere.
    rank = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'unclassified': 5, 'residential': 6, 'living_street': 7}
    done = set()
    for n, l in nodes.items():
        if not junction(n) or not inside(*P[n], 6): continue
        ds, _ = sigt.query(P[n]); signalled = ds < 16; best = min(rank[ws[i]['cls']] for i, _ in l)
        for i, e in l:
            if e == 2 or (i, e) in done: continue
            w, p = ws[i], paths[i]
            if (w['oneway'] == 1 and e == 0) or (w['oneway'] == -1 and e == 1): continue     # traffic leaves here, it doesn't arrive
            if signalled or p.L < 7: continue
            others = [ws[j] for j, _ in l if j != i]
            if rank[w['cls']] <= best and sum(rank[o['cls']] <= rank[w['cls']] for o in others) < 2: continue
            if w['cls'] == 'motorway' or all(o['name'] == w['name'] and w['name'] for o in others) or max(o['w'] for o in others) < 5.5: continue
            back = max(o['w'] for o in others) / 2 + .6; d = back if e == 0 else p.L - back; hw = w['w'] / 2 - .3
            if back > p.L - 3: continue
            o0, o1 = (-hw, hw) if w['oneway'] else ((.1, hw) if e == 1 else (-hw, -.1))
            for q in (0, .35): across(p, d - q if e == 1 else d + q, o0, o1, .2, WHITE, (.6, .3))
            done.add((i, e)); x, y, z, tx, ty = (float(v) for v in p.at(d, (w['w'] / 2 + .55) * (1 if e == 1 else -1)))
            if free(x, y, .15, .2): put('sign', x, y, None, math.atan2(-ty, -tx) if e == 1 else math.atan2(ty, tx), 0)
    # Signals, with poles on both sides and a stop line.
    for r in sig:
        x, y = r['g'].x, r['g'].y; d, i = nearest(r['g'], 5)
        if i is None or not inside(x, y, 5): continue
        p, w = paths[i], ws[i]; s = w['line'].project(r['g']) / w['line'].length * p.L; dirn = r['tags'].get('traffic_signals:direction') or r['tags'].get('direction')
        fws = [1] if w['oneway'] == 1 else [-1] if w['oneway'] == -1 else [1] if dirn == 'forward' else [-1] if dirn == 'backward' else ([1] if s > p.L * .5 else [-1]) if min(s, p.L - s) < 14 else [1, -1]
        for fw in fws:
            hw = w['w'] / 2; o = (hw / 2, hw - .25) if not w['oneway'] else None
            if o: across(p, s - fw * 1.0, .12 * fw, (hw - .25) * fw, .3)
            else: across(p, s - fw * 1.0, -hw + .25, hw - .25, .3)
            signal_nodes.append((i, s, fw))
            for sd, dd in ((1, 0), (-1, 1.5)):
                X, Y, z, tx, ty = (float(v) for v in p.at(s + dd * fw, (hw + .6) * sd * fw))
                if not shapely.dwithin(road_area, shapely.Point(X, Y), .2) and not shapely.dwithin(fp, shapely.Point(X, Y), .1): put('signal', X, Y, z + .1 if (abs(z - hat(X, Y)) > .6) else None, math.atan2(-ty * fw, -tx * fw), len(signal_nodes) % 2)
    for r in cross:
        d, i = nearest(r['g'], 2.5)
        if i is None: continue
        p, w = paths[i], ws[i]; s = w['line'].project(r['g']) / w['line'].length * p.L; t = r['tags']; hw = w['w'] / 2
        if s < 1.4 or s > p.L - 1.4: s = min(max(s, 1.4), max(1.4, p.L - 1.4))
        if t.get('crossing') in ('zebra', 'uncontrolled') or t.get('crossing:markings') == 'zebra' or t.get('crossing') == 'marked':
            o = -hw + .3
            while o < hw - .2: strip(p, s - 1.3, s + 1.3, min(o + .3, hw), .6, WHITE); o += 1.2
            for e in (-1, 1):
                across(p, s + e * 1.75, -hw + .2, hw - .2, .2, WHITE, (.5, .5)); x, y, z, tx, ty = (float(v) for v in p.at(s + 1.6 * e, (hw + .5) * e))
                if free(x, y, .15, .2): put('belisha', x, y)
        elif 'signals' in (t.get('crossing') or ''):
            for e in (-1, 1): across(p, s + e * 1.3, -hw + .2, hw - .2, .1, WHITE, (.1, .5))
    # Words on the road now and then.
    for i in main:
        w, p = ws[i], paths[i]
        if p.L > 70 and w['tags'].get('maxspeed') in ('20 mph', '30 mph') and rng.random() < .5: word(p, p.L * .35, w['w'] / 4 if not w['oneway'] else 0, w['tags']['maxspeed'][:2], w['oneway'] or 1, 1.5, 2.6)

def num(s, d=0):
    try: return float(str(s).split()[0])
    except Exception: return d

class Spots:
    """Points in a hash grid: is anything already standing near here?"""
    def __init__(s): s.g = collections.defaultdict(list)
    def add(s, x, y): s.g[int(x // 12), int(y // 12)].append((x, y))
    def near(s, x, y, r):
        a, b = int(x // 12), int(y // 12)
        return any((u - x) ** 2 + (v - y) ** 2 < r * r for i in (-1, 0, 1) for j in (-1, 0, 1) for u, v in s.g.get((a + i, b + j), ()))

# ------------------------------------------------------------------ furniture
def furniture():
    core = {'grainger', 'centre', 'quay'}
    # Lamps: OSM has a couple of hundred; the rest go where they'd stand, every 28 m, on alternate sides.
    lamps, ls, ts, ps = [], Spots(), Spots(), Spots()
    def lamp(x, y, z, rot, v):
        if ls.near(x, y, 11): return
        ls.add(x, y); lamps.append((x, y, (z if z is not None else float(hat(x, y)) + .1))); put('lamp', x, y, z, rot, v)
    for r in infra:
        if r['class'] == 'street_lamp' and r['g'].geom_type == 'Point' and inside(r['g'].x, r['g'].y):
            x, y = r['g'].x, r['g'].y; d, i = nearest(r['g'], 15); rot = 0
            if i is not None: q = ws[i]['line'].interpolate(ws[i]['line'].project(r['g'])); rot = math.atan2(q.y - y, q.x - x)
            lamp(x, y, None, rot, 1 if zone(x, y) in ('grainger',) else 0)
    for i in list(main) + [i for i, w in enumerate(ws) if w['cls'] == 'pedestrian']:
        w, p = ws[i], paths[i]; big = w['cls'] in ('motorway', 'trunk'); step = 34 if big else 27; k = i % 2
        for s in np.arange(step * .4, p.L - 2, step):
            k += 1; sd = 1 if (k % 2 or w['oneway']) else -1; off = (w['w'] / 2 + (1.3 if big else .65)) * sd if w['cls'] != 'pedestrian' else w['w'] * .42 * sd
            x, y, z, tx, ty = (float(v) for v in p.at(s, off)); up = abs(z - float(hat(x, y))) > .6; rot = math.atan2(-tx * sd, ty * sd)
            if up:
                if shapely.contains_xy(deck_area, x, y) or big: lamp(x, y, z + .1, rot, 2 if big else 0) if not shapely.dwithin(road_area, shapely.Point(x, y), .3) else None
            elif w['cls'] == 'pedestrian' and not shapely.dwithin(fp, shapely.Point(x, y), .8) and not shapely.contains_xy(lower, x, y) and inside(x, y): lamp(x, y, None, rot, 1)
            elif free(x, y, .25, .3): lamp(x, y, None, rot, 2 if big else 1 if zone(x, y) == 'grainger' else 0)
    # Trees: every one OSM has, avenues, and woods filled in.
    tr = []
    def tree(x, y, v=None, s=None):
        if not inside(x, y) or shapely.dwithin(fp, shapely.Point(x, y), 1.0) or shapely.dwithin(lower, shapely.Point(x, y), .5) or shapely.contains_xy(wet, x, y) or shapely.contains_xy(deck_area, x, y): return
        tr.append((x, y)); ts.add(x, y); put('tree', x, y, None, rng.random() * 6.28, rng.integers(0, 4) if v is None else v, s or .75 + rng.random() * .5)
    for r in land:
        if r['class'] == 'tree' and r['g'].geom_type == 'Point': tree(r['g'].x, r['g'].y)
        elif r['class'] == 'tree_row' and r['g'].geom_type == 'LineString':
            for s in np.arange(0, r['g'].length, 9): q = r['g'].interpolate(s); tree(q.x, q.y)
    def fill(g, density, v=None):
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type != 'Polygon': continue
            q = q.intersection(shapely.box(X0, Y0, X1, Y1))
            if q.is_empty: continue
            x0, y0, x1, y1 = q.bounds; n = int(q.area * density); pts = np.column_stack([rng.uniform(x0, x1, n * 3 + 3), rng.uniform(y0, y1, n * 3 + 3)]); ok = pts[shapely.contains_xy(q, pts[:, 0], pts[:, 1])][:n]
            for x, y in ok:
                if not ts.near(x, y, 3.6): tree(float(x), float(y), v)
    for r in land:
        if r['class'] in ('wood', 'forest'): fill(r['g'], .016)
        if r['class'] == 'scrub': fill(r['g'], .02, 3)
    for r in lu:
        if r['class'] in ('park', 'cemetery', 'grave_yard', 'garden'): fill(r['g'], .0022)
        elif r['class'] == 'grass' and r['g'].area > 250: fill(r['g'], .0012)
    simple = {'bench': 'bench', 'waste_basket': 'bin', 'post_box': 'postbox', 'bollard': 'bollard', 'vending_machine': 'meter', 'bicycle_parking': 'cyclestand', 'fire_hydrant': None, 'charging_station': 'meter', 'information': 'board', 'telephone': 'board'}
    for r in infra:
        k = simple.get(r['class'])
        if not k or r['g'].geom_type != 'Point': continue
        x, y = r['g'].x, r['g'].y
        if not inside(x, y) or shapely.contains_xy(fp, x, y) or shapely.contains_xy(road_area, x, y): continue
        d, i = nearest(r['g'], 20); rot = 0
        if i is not None: q = ws[i]['line'].interpolate(ws[i]['line'].project(r['g'])); rot = math.atan2(q.y - y, q.x - x)
        put(k, x, y, None, rot)
    for r in infra:
        if r['class'] == 'bus_stop' and r['g'].geom_type == 'Point':
            d, i = nearest(r['g'], 14)
            if i is None: continue
            p, w = paths[i], ws[i]; s = w['line'].project(r['g']) / w['line'].length * p.L; x, y, *_ = p.at(s); q = np.array([r['g'].x - x, r['g'].y - y]); tx, ty = (float(v) for v in p.at(s)[3:]); sd = 1 if tx * q[1] - ty * q[0] >= 0 else -1
            X, Y, z, *_ = (float(v) for v in p.at(s, (w['w'] / 2 + .6) * sd)); rot = math.atan2(-tx * sd, ty * sd)
            if free(X, Y, .1, .2): put('busflag', X, Y, None, rot)
            if r['tags'].get('shelter') != 'no':
                X, Y, *_ = (float(v) for v in p.at(s, (w['w'] / 2 + 2.3) * sd)); 
                if free(X, Y, 1.0, 1.2): put('shelter', X, Y, None, rot)
    # Railings and walls: kept as lines.
    walls = []; lowb = lower.buffer(.25)
    for r in infra:
        hgt = {'wall': 1.6, 'retaining_wall': 1.1, 'fence': 1.4, 'hedge': 1.3, 'city_wall': 5.0}.get(r['class'])
        if not hgt: continue
        g = r['g'].boundary if 'Polygon' in r['g'].geom_type else r['g']; g = g.intersection(shapely.box(X0 + 1, Y0 + 1, X1 - 1, Y1 - 1))
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type != 'LineString' or q.length < 1: continue
            if q.intersection(road_area).length > .2 or q.intersection(lower).length > .2: q = q.difference(lowb)
            for u in getattr(q, 'geoms', [q]):
                if u.geom_type != 'LineString' or u.length < 1 or shapely.intersection(u, fp).length > u.length * .5: continue
                c = np.array(shapely.segmentize(u, 6).coords); walls.append(dict(k=r['class'], h=hgt, p=np.round(np.column_stack([c, hat(*c.T)]), 2).ravel().tolist()))
    # A railing along the quays, set back a little from the edge.
    for q in getattr(G['river'].buffer(.7), 'geoms', [G['river'].buffer(.7)]):
        c = q.exterior.intersection(shapely.box(X0 + 1, Y0 + 1, X1 - 1, Y1 - 1)).difference(unary_union([fp.buffer(.5), deck_area.buffer(1)]))
        for u in getattr(c, 'geoms', [c]):
            if u.length > 2: v = np.array(shapely.segmentize(u.simplify(.15), 5).coords); walls.append(dict(k='quay', h=1.1, p=np.round(np.column_stack([v, hat(*v.T) + .1]), 2).ravel().tolist()))
    # Barriers where a road runs along the top of a drop, as at the sunken motorway.
    alt_ = shapely.STRtree([w['line'] for w in ws])
    def lane_near(i, x, y): q_ = shapely.Point(x, y); return any(j != i and not ws[j]['rail'] and ws[j]['line'].distance(q_) < ws[j]['w'] / 2 + .5 for j in alt_.query(q_.buffer(9)))
    nb_ = 0; solidw = unary_union([road_area.buffer(.15), deck_area.buffer(.3), fp.buffer(.3)]); shapely.prepare(solidw); wet_ = G['river'].buffer(2); shapely.prepare(wet_)
    for i, w in enumerate(ws):
        if w['rail'] or w['cls'] in ('pedestrian',): continue
        p = paths[i]; S_ = np.arange(1, p.L, 2.0)
        for sd in (1, -1):
            run = []
            def close_():
                if len(run) >= 3: walls.append(dict(k='wall', h=.85, p=np.round(np.array(run), 2).ravel().tolist()))
                run.clear()
            for s in S_:
                x, y, z, *_ = (float(v) for v in p.at(s, (w['w'] / 2 + 1.0) * sd)); X, Y, *_ = (float(v) for v in p.at(s, (w['w'] / 2 + 5.0) * sd)); h0 = float(hat(x, y))
                if X0 + 6 < X < X1 - 6 and Y0 + 6 < Y < Y1 - 6 and abs(z - h0) < .6 and h0 - float(hat(X, Y)) > 1.4 and not shapely.contains_xy(solidw, x, y) and not shapely.contains_xy(wet_, x, y) and not lane_near(i, x, y): run.append([x, y, h0])
                else: close_()
            nb_ += 1 if len(run) >= 3 else 0; close_()
    json.dump(walls, open(OUT / 'walls.json', 'w'), separators=(',', ':'))
    # Parked cars: along quieter streets, and in the car parks.
    pk = []; mt_ = shapely.STRtree([ws[i]['line'] for i in main])
    def clear_of(i, x, y):       # not across the mouth of another street
        q_ = shapely.Point(x, y); return not any(main[j] != i and ws[main[j]]['line'].distance(q_) < ws[main[j]]['w'] / 2 + 5.5 for j in mt_.query(q_.buffer(16)))
    for i in main:
        w, p = ws[i], paths[i]
        if w['cls'] not in ('residential', 'unclassified', 'living_street') or w['access'] != 'all' or w['w'] < 4.7 or p.L < 24: continue
        z_ = zone(*p.p[len(p.p) // 2])
        if z_ in ('grainger', 'centre', 'quay', 'uni', 'west') and not bays(w): continue
        pr = .62 if z_ in ('east', 'gateshead', 'west') else .30
        for sd in ((1,) if w['w'] < 6.6 or bays(w) else (1, -1)):
            for d0, d1 in w.get('spans', []):
                s = d0 + 9
                while s < d1 - 9:
                    if rng.random() < pr:
                        x, y, z, tx, ty = (float(v) for v in p.at(s, (w['w'] / 2 - .55) * sd))
                        if abs(z - hat(x, y)) < .3 and not ps.near(x, y, 5.2) and clear_of(i, x, y): ps.add(x, y); put('car', x, y, float(hat(x, y)), math.atan2(ty, tx) + (math.pi if sd < 0 else 0) , rng.integers(0, 1000))
                    s += 5.8
    for r in infra:
        if r['class'] != 'parking' or 'Polygon' not in r['g'].geom_type or r['tags'].get('parking') not in (None, 'surface', 'street_side'): continue
        g = r['g'].buffer(-.4)
        if g.is_empty or g.area < 60: continue
        q = np.array(r['g'].minimum_rotated_rectangle.exterior.coords); a = q[1] - q[0]; b = q[2] - q[1]; a = a if np.hypot(*a) > np.hypot(*b) else b; a = a / np.hypot(*a); b = np.array([-a[1], a[0]]); c = np.array(g.centroid.coords[0]); R = 90
        shapely.prepare(g); bb = r['g'].bounds; R = 6 + np.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2; lanes_ = unary_union([w['line'].buffer(1.9) for w in ws if not w['rail'] and w['line'].distance(g) < 1]); full = .55 + .3 * rng.random()
        for v in np.arange(-R, R, 8.2):
            for e in (0, 5.0) if v % 2 == 0 or True else (0,):
                for u in np.arange(-R, R, 2.6):
                    x, y = c + a * u + b * (v + e * .98); bx = shapely.Polygon([(x + a[0] * i_ * 1.0 + b[0] * j_ * 2.2, y + a[1] * i_ * 1.0 + b[1] * j_ * 2.2) for i_, j_ in ((1, 1), (-1, 1), (-1, -1), (1, -1))])
                    if rng.random() > full or not g.contains(bx) or bx.intersects(lanes_) or bx.intersects(road_area) or fp.intersects(bx): continue
                    if ps.near(x, y, 2.3): continue
                    ps.add(x, y); put('car', float(x), float(y), float(hat(x, y)), math.atan2(b[1], b[0]) + (math.pi if rng.random() < .3 else 0), rng.integers(0, 1000))
    # No-entry and speed signs at the ends of one-way streets.
    for i in main:
        w, p = ws[i], paths[i]
        if w['oneway'] and w['cls'] not in ('motorway', 'trunk') and p.L > 25 and w['tags'].get('junction') != 'roundabout':
            e = p.L if w['oneway'] == 1 else 0; n = w['idx'][-1 if e else 0]
            if n in nodes and junction(n):
                o = max([ws[j]['w'] for j, _ in nodes[n] if j != i] or [6]) / 2 + 2; s = e - o * w['oneway']
                for sd in (1, -1):
                    x, y, z, tx, ty = (float(v) for v in p.at(s, (w['w'] / 2 + .5) * sd))
                    if free(x, y, .1, .2): put('sign', x, y, None, math.atan2(ty * w['oneway'], tx * w['oneway']), 1)
        if w['tags'].get('maxspeed') in ('20 mph', '30 mph', '40 mph', '50 mph') and p.L > 60 and rng.random() < .35:
            fw = w['oneway'] or 1; x, y, z, tx, ty = (float(v) for v in p.at(p.L * .2, (w['w'] / 2 + .55) * fw))
            if free(x, y, .1, .2): put('sign', x, y, None, math.atan2(-ty * fw, -tx * fw), {'20': 2, '30': 3, '40': 4, '50': 5}[w['tags']['maxspeed'][:2]])
    return lamps

# ------------------------------------------------------------------ access gates
def gates():
    """Where a restricted street meets an open one: a row of bollards, used when you choose to obey the signs."""
    allnodes = collections.defaultdict(set)
    for i, w in enumerate(ws):
        if w['rail']: continue
        for n in w['idx']: allnodes[n].add(i)
    out = []
    for i, w in enumerate(ws):
        if w['rail'] or w['access'] not in ('ped', 'bus'): continue
        p = paths[i]
        for e, n in ((0, w['idx'][0]), (1, w['idx'][-1])):
            o = [ws[j] for j in allnodes[n] if j != i]
            if not any(q['access'] == 'all' for q in o): continue
            back = max(q['w'] for q in o if q['access'] == 'all') / 2 + 1.6
            if back > p.L * .6: back = p.L * .5
            x, y, z, tx, ty = (float(v) for v in p.at(back if e == 0 else p.L - back)); width = w['w'] + (4 if w['access'] == 'ped' else 1)
            z = float(onroad(x, y, z))
            out.append(dict(x=round(x, 2), y=round(y, 2), z=round(z, 2), r=round(math.atan2(ty, tx), 3), w=round(width, 1), k=w['access'], n=w['name']))
    return out

# ------------------------------------------------------------------ teleports
LM = [  # key, name, where it is (None: from its footprint), where to look from, (metres out to search)
    ('monument', "Grey's Monument", (-0.05, -0.19), 'Grey Street', 95), ('theatre', 'Theatre Royal', (62, -112), 'Grey Street', 45), ('greystreet', 'Grey Street curve', (118, -262), 'Grey Street', 70),
    ('station', 'Central Station', 'station', 'Neville Street', 60), ('stadium', "St James' Park", 'stadium', None, 190), ('tyne', 'Tyne Bridge', (455.5, -631.5), 'Quayside', 240), ('tynedeck', 'Tyne Bridge deck', (520, -760), 'Tyne Bridge', 200),
    ('millennium', 'Gateshead Millennium Bridge', (880.9, -444.4), 'Quayside', 220), ('swing', 'Swing Bridge', (355.6, -704.1), None, 90), ('highlevel', 'High Level Bridge', (292.1, -754.5), None, 200), ('glasshouse', 'The Glasshouse', 'glasshouse', None, 130),
    ('keep', 'Castle Keep', 'keep', None, 60), ('blackgate', 'Black Gate', 'blackgate', None, 45), ('cathedral', "St Nicholas' Cathedral", 'cathedral', None, 75), ('civic', 'Civic Centre', 'civic', None, 120), ('grainger', 'Grainger Market', 'grainger', 'Grainger Street', 80), ('haymarket', 'Haymarket Metro', 'haymarket', None, 60)]
def teleports():
    out = []
    cand = [(i, s) for i in paths if ws[i]['cls'] in MAIN | {'pedestrian'} and ws[i]['layer'] == 0 for s in np.arange(4, max(4.1, paths[i].L - 3), 5)]
    xy = np.array([[float(v) for v in paths[i].at(s)[:2]] for i, s in cand])
    for key, name, c, street, dist in LM:
        ring = shapely.Polygon(hand[c]['rings'][0]) if isinstance(c, str) else None
        c = tuple(hand[c]['c']) if isinstance(c, str) else c
        d = np.hypot(*(xy - c).T); best = None
        blockers = fp if not ring else fp.difference(ring.buffer(2)); shapely.prepare(blockers)
        for k in np.argsort(np.abs(d - dist))[:900]:
            i, s = cand[k]; w = ws[i]
            if street and w['name'] != street: continue
            if key == 'tynedeck' : pass
            los = shapely.LineString([xy[k], c]); aim = ring.exterior.interpolate(ring.exterior.project(shapely.Point(xy[k]))) if ring else shapely.Point(c); block = shapely.LineString([xy[k], (aim.x, aim.y)]).intersection(blockers).length
            sc = abs(d[k] - dist) + block * 3 + (15 if w['access'] == 'private' else 0)
            if best is None or sc < best[0]: best = (sc, k)
        if best is None: raise SystemExit(f'no view of {name}')
        i, s = cand[best[1]]; x, y, z, tx, ty = (float(v) for v in paths[i].at(s)); a = math.atan2(ty, tx); to = math.atan2(c[1] - y, c[0] - x)
        o_ = ws[i]['oneway'] if ws[i]['access'] == 'all' and ws[i]['cls'] != 'pedestrian' else 0
        if (o_ < 0) or (not o_ and math.cos(a - to) < 0): a += math.pi
        if not ws[i]['oneway'] and ws[i]['cls'] != 'pedestrian': q_ = min(ws[i]['w'] / 4, 1.8); x, y = x - math.sin(a) * q_, y + math.cos(a) * q_      # start in the left lane
        lon, lat = local_to_lonlat(*c); out.append(dict(key=key, name=name, x=round(x, 2), y=round(y, 2), z=round(float(onroad(x, y, z)), 2), r=round(a, 3), look=round(to, 3), at=[round(v, 2) for v in c], street=ws[i]['name'], d=round(float(d[best[1]]), 1)))
    return out

if __name__ == '__main__':
    words(); main_marks(); lamps = furniture(); gt = gates(); tp = teleports()
    for key, (V, C, I) in MK.items():
        v, c, i = map(np.concatenate, (V, C, I)); st.add(key, 'mark', pos=pack_pos(key, *v.T), col=np.column_stack([c, c * 0, c * 0, c * 0]).astype(np.uint8), idx=i.astype(np.uint16 if len(v) < 65536 else np.uint32))
    for key, (V, U, I) in DC.items():
        v, u, i = (np.concatenate(a) for a in (V, U, I)); st.add(key, 'word', pos=pack_pos(key, *v.T), uv=np.round(np.array(u) * 65535).astype(np.uint16), idx=i.astype(np.uint16))
    for key, d in INST.items():
        for k, l in d.items(): 
            a = np.array(l, np.float32); a = np.column_stack([a[:, 0], a[:, 2], -a[:, 1], a[:, 3], a[:, 4], a[:, 5]]).astype(np.float32); st.add(key, 'i:' + k, inst=a.ravel())
    n = st.write(OUT / 'chunks', 's'); print('street chunks', len(st.c), n >> 10, 'KB', dict(count), 'gates', len(gt))
    # The network, for traffic, the minimap and street names.
    roads = []
    for i, w in enumerate(ws):
        if w['rail']: 
            roads.append(dict(c='rail', p=np.round(np.array(w['line'].simplify(.5).coords), 1).ravel().tolist())); continue
        p = paths[i]; keep = [0]; 
        full = np.column_stack([p.p, p.z])
        for k in range(1, len(p.p) - 1):       # leave out only points that sit within 10 cm of a straight line
            a, b, m = full[keep[-1]], full[k + 1], full[keep[-1] + 1:k + 1]; u = np.clip(((m - a) @ (b - a)) / max((b - a) @ (b - a), 1e-9), 0, 1)
            if w['idx'][k] in nodes or p.s[k + 1] - p.s[keep[-1]] > 14 or np.linalg.norm(m - a - u[:, None] * (b - a), axis=1).max() > .1: keep.append(k)
        keep.append(len(p.p) - 1); q = np.column_stack([p.p[keep], p.z[keep]])
        roads.append(dict(n=w['name'], c=w['cls'], w=round(w['w'], 1), l=w['lanes'], o=w['oneway'], a=w['access'], v=num(w['tags'].get('maxspeed'), 30 if w['cls'] in MAIN else 10), k=[int(w['idx'][k]) for k in keep], p=np.round(q, 2).ravel().tolist()))
    sg = [dict(r=i, s=round(float(s), 1), f=f) for i, s, f in signal_nodes]
    json.dump(dict(origin=ORIGIN, x0=X0, y0=Y0, x1=X1, y1=Y1, cell=CELL, chunk=CHUNK, roads=roads, signals=sg), open(OUT / 'roads.json', 'w'), separators=(',', ':'))
    json.dump(dict(gates=gt, teleports=tp), open(OUT / 'places.json', 'w'), separators=(',', ':'))
    (OUT / 'lamps.bin').write_bytes(np.array([(x, z, -y) for x, y, z in lamps], np.float32).tobytes())
    # Shapes the hand-made landmarks are built on.
    br = {}
    for r in infra:
        n = (r['names'] or {}).get('primary')
        if n in ('Tyne Bridge', 'Swing Bridge', 'High Level Bridge', 'Gateshead Millennium Bridge') and 'Polygon' in r['g'].geom_type: g = max(getattr(r['g'], 'geoms', [r['g']]), key=lambda q: q.area); br[n] = np.round(np.array(g.exterior.coords), 2).tolist()
    lines = {}
    for w in ws:
        if w['name'] in ('Tyne Bridge', 'Swing Bridge', 'High Level Bridge') and w['layer'] > 0 : lines.setdefault(w['name'] + (' rail' if w['rail'] else ''), []).append(np.round(np.column_stack([P[w['idx']], Z[w['idx']]]), 2).tolist())
    ml = [np.round(np.array(w['line'].coords), 2).tolist() for w in foot if w['name'] and 'Millen' in w['name'] and w['layer'] > 0]
    tb = next(r for r in load('building') if (r['sources'][0]['record_id'] or '').startswith('w142322456@')); hand['theatre'] = dict(name='Theatre Royal', rings=[np.round(c, 2).tolist() for c in ring_pts(tb['g'])], c=[round(v, 2) for v in tb['g'].centroid.coords[0]])
    import lidar
    json.dump(dict(shell=lidar.shell(shapely.Polygon(hand['glasshouse']['rings'][0]).buffer(0)), jetty=[np.round(np.array(q.exterior.coords)[:-1], 2).tolist() for q in G['jetty']], buildings=hand, bridges=br, lines=lines, millennium=ml, river=[np.round(np.array(q.exterior.simplify(1).coords), 1).tolist() for q in getattr(G['river'], 'geoms', [G['river']])]), open(OUT / 'landmarks.json', 'w'), separators=(',', ':'))
    im = {'grass': G['grass'].simplify(1), 'water': wet.simplify(1), 'buildings': fp.simplify(.6)}
    json.dump({k: [np.round(np.array(q.exterior.coords), 0 if k != 'buildings' else 1).ravel().tolist() for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and q.area > 20] for k, g in im.items()}, open(OUT / 'minimap.json', 'w'), separators=(',', ':'))
    for t in tp: print(t['name'], '| from', t['street'], t['d'], 'm', (t['x'], t['y'], t['z']))
    print({k: len(v) for k, v in br.items()}, 'mill', ml[:1]); 
