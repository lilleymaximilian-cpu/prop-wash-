"""Step 2: the road and rail network, and one consistent height for every metre of it.

Roads come from Overture (OSM geometry) with the original OSM tags. Heights are solved for all of
them at once: roads on the ground follow the LIDAR, bridges and tunnels run smoothly between their
ends, and wherever one passes over another there must be room underneath.
"""
import json, collections, pickle
import pyarrow.parquet as pq
import shapely
from shapely.ops import substring
from scipy.spatial import cKDTree
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve
from common import *
import terrain

STEP = 4.0
CLEAR = 6.3           # road surface to road surface where one passes over another (m): 5.0 m headroom + 0.8 m deck + 0.5 m to spare
MAIN = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'}
DRIVE = MAIN | {'service', 'pedestrian'}
# Deck levels we know better than the LIDAR does: (how far along the way, height of the road in m ODN).
# Tyne Bridge: 26 m clear above high water (about 2.6 m ODN) plus the depth of the deck.
PINS = {'w28871632': ((0.42, 30.2), (1.0, 27.2))}
RAIL = {'standard_gauge', 'light_rail', 'narrow_gauge', 'subway'}
LANE = {'motorway': 3.5, 'trunk': 3.4, 'primary': 3.3, 'secondary': 3.2, 'tertiary': 3.1, 'unclassified': 3.0, 'residential': 2.8, 'living_street': 2.6}

def num(s, d=None):
    try: return float(str(s).split()[0].split(';')[0].replace('m', ''))
    except Exception: return d

def road_width(cls, t):
    """(carriageway width, lanes) from the tags, or typical UK figures where OSM has none."""
    one = t.get('oneway') in ('yes', '-1', '1') or t.get('junction') == 'roundabout'
    lanes = num(t.get('lanes'))
    w = num(t.get('width'))
    if cls == 'service':
        return min(w or (5.5 if t.get('service') is None and not one else 3.6), 8), 1 if one else 2
    if cls == 'pedestrian':
        return min(w or 7.0, 14), 0
    if cls in RAIL: return 4.0, 0
    if lanes is None: lanes = (2 if cls in ('motorway', 'trunk') else 1) if one else 2
    if w and w > 3: return min(w, 18), int(lanes)
    w = lanes * LANE.get(cls, 3.0)
    if cls in ('motorway', 'trunk'): w += 1.0
    if lanes == 1: w = max(w, 4.2)
    if cls in ('residential', 'unclassified') and not one: w = max(w, 6.2)
    if cls in ('residential', 'unclassified') and one: w = max(w, 4.8)
    return w, int(lanes)

def layer_of(t):
    l = num(t.get('layer'))
    if t.get('bridge') and t.get('bridge') != 'no': return int(l) if l and l > 0 else 1
    if t.get('tunnel') and t.get('tunnel') not in ('no', 'building_passage', 'covered'): return int(l) if l and l < 0 else -1
    return 0

def ways():
    """One record per OSM way piece: centreline in local metres plus tags."""
    tags = json.loads((RAW / 'osm-tags.json').read_text())
    area = shapely.box(X0 + 1, Y0 + 1, X1 - 1, Y1 - 1)
    out, seen = [], set()
    for r in pq.read_table(RAW / 'overture-segment.parquet').to_pylist():
        rail = r['subtype'] == 'rail'
        cls = r['class']
        if not rail and cls not in DRIVE: 
            if cls not in ('footway', 'cycleway', 'steps', 'path', 'unknown'): continue
        g = shapely.from_wkb(r['geometry'])
        x, y = to_local(*np.array(g.coords).T)
        ln = shapely.LineString(np.c_[x, y])
        for s in r['sources']:
            if s['dataset'] != 'OpenStreetMap' or not (s['record_id'] or '').startswith('w'): continue   # ways only, not routes
            wid = s['record_id'].split('@')[0]
            a, b = s['between'] or (0, 1)
            if (wid, r['id'], a) in seen: continue
            seen.add((wid, r['id'], a))
            p = substring(ln, a, b, normalized=True)
            if p.length < 0.05: continue
            t = tags.get(wid, {})
            if not t:   # not in the planet file (yet): the little Overture itself knows
                t = {}
                for fl in r['road_flags'] or []:
                    if 'is_bridge' in fl['values']: t['bridge'] = 'yes'
                    if 'is_tunnel' in fl['values']: t['tunnel'] = 'yes'
            nm = t.get('name') or ((r['names'] or {}).get('primary') if len(r['sources']) == 1 else None)
            for q in getattr(p.intersection(area), 'geoms', [p.intersection(area)]):
                if q.is_empty or q.geom_type != 'LineString' or q.length < 0.05: continue
                out.append(dict(id=wid, cls=cls or 'rail', rail=rail, line=q, tags=t, name=nm, layer=layer_of(t)))
    return out

def drivable(w):
    t = w['tags']; c = w['cls']
    if w['rail'] or c not in DRIVE: return False
    if c == 'service':
        l = num(t.get('layer'), 0)
        if l < 0 or t.get('indoor') == 'yes' or (t.get('tunnel') in ('yes', 'covered')) or t.get('covered') == 'yes': return False
        if l > 0 and not t.get('bridge'): return False        # ramps and decks inside car parks
        if t.get('service') in ('parking_aisle', 'drive-through') and l != 0: return False
    if t.get('area') == 'yes': return False
    return True

def access(w):
    """Who may drive here: 'all', 'bus' (buses, taxis, cycles), 'ped' or 'private'."""
    t, c = w['tags'], w['cls']
    mv = t.get('motor_vehicle') or t.get('vehicle') or t.get('motorcar')
    if c == 'pedestrian': return 'ped'
    if any(t.get(k) in ('yes', 'designated') for k in ('bus', 'psv', 'taxi')) and (mv in ('no', 'private') or t.get('access') in ('no', 'private')): return 'bus'
    if mv == 'no' or t.get('access') == 'no': return 'ped' if c in ('service', 'living_street') else 'bus'
    if t.get('access') == 'private' or mv == 'private': return 'private'
    return 'all'

def solve(ws, log=print):
    """Samples along every line, joined where OSM nodes are shared, and their heights."""
    key, P, E = {}, [], []            # E: (a, b, way index)
    def node(x, y):
        k = (round(x * 20), round(y * 20))
        if k not in key: key[k] = len(P); P.append((x, y))
        return key[k]
    for i, w in enumerate(ws):
        c = np.array(w['line'].coords); idx = [node(*c[0])]
        for a, b in zip(c[:-1], c[1:]):
            d = np.hypot(*(b - a)); n = max(1, int(np.ceil(d / STEP)))
            for k in range(1, n):
                P.append(tuple(a + (b - a) * k / n)); idx.append(len(P) - 1)
            idx.append(node(*b))
        w['idx'] = [idx[0]] + [q for p, q in zip(idx, idx[1:]) if q != p]
        for a, b in zip(w['idx'], w['idx'][1:]): E.append((a, b, i))
    P = np.array(P); n = len(P)
    ground = terrain.dtm(P[:, 0], P[:, 1])
    nb = collections.defaultdict(list)
    for a, b, i in E:
        d = max(0.3, float(np.hypot(*(P[a] - P[b])))); nb[a].append((b, d, i)); nb[b].append((a, d, i))
    flat = np.zeros(n, bool)
    for a, b, i in E:
        if ws[i]['layer'] == 0: flat[a] = flat[b] = True

    # Where does one line pass over another?
    ea = np.array([(a, b) for a, b, _ in E]); ew = np.array([i for *_, i in E])
    mid = (P[ea[:, 0]] + P[ea[:, 1]]) / 2
    half = np.array([w['w'] / 2 for w in ws])
    lay = np.array([w['layer'] for w in ws])
    tree = cKDTree(mid)
    pairs = tree.query_pairs(14, output_type='ndarray')
    lu = lay[ew[pairs[:, 0]]]; lv = lay[ew[pairs[:, 1]]]
    pairs = pairs[lu != lv]; 
    d = np.hypot(*(mid[pairs[:, 0]] - mid[pairs[:, 1]]).T)
    pairs = pairs[d < half[ew[pairs[:, 0]]] + half[ew[pairs[:, 1]]] + 1.0]
    def near(a, lim=48):
        dist = {a: 0}; q = [a]
        while q:
            u = q.pop()
            for v, dd, _ in nb[u]:
                nd = dist[u] + dd
                if nd < lim and nd < dist.get(v, 1e9): dist[v] = nd; q.append(v)
        return dist
    cache, over, cross = {}, [], {}
    for i, j in pairs:
        if lay[ew[i]] < lay[ew[j]]: i, j = j, i
        a = ea[i][0]
        if a not in cache: cache[a] = near(a)
        if ea[j][0] in cache[a] or ea[j][1] in cache[a]: continue
        # Only a real crossing counts (or one line lying right on top of another, like the High Level Bridge).
        k = (ew[i], ew[j])
        if k not in cross:
            x = ws[k[0]]['line'].intersection(ws[k[1]]['line'])
            cross[k] = np.array([q.coords[0] for q in getattr(x, 'geoms', [x]) if not q.is_empty]).reshape(-1, 2)
        c = cross[k]; dd = np.hypot(*(mid[i] - mid[j]))
        if dd < 2.6 or (len(c) and np.hypot(*(c - (mid[i] + mid[j]) / 2).T).min() < half[k[0]] + half[k[1]] + 1): over.append((i, j))
    over = np.array(over).reshape(-1, 2)
    log(f'{n} samples, {len(E)} edges, {len(over)} places where one passes over another')

    # The ground can't be trusted for an upper road right where it crosses something.
    trust = np.where(flat, 1.0, 0.0)
    up = np.zeros(n, bool); up[ea[over[:, 0]].ravel()] = True
    if up.any():
        dd, _ = cKDTree(P[up]).query(P); 
        above = set(ew[over[:, 0]])
        onup = np.zeros(n, bool)
        for a, b, i in E:
            if i in above: onup[a] = onup[b] = True
        trust[(dd < 9) & onup] = 0
        railway = np.zeros(n, bool)
        for a, b, i in E:
            if ws[i]['rail']: railway[a] = railway[b] = True
        trust[(dd < 45) & onup & railway] = 0
        low = np.unique(ea[over[:, 1]].ravel())
        trust[low[flat[low]]] = 8            # the road underneath stays on the ground; what's over it moves up
    # The LIDAR has had its bridges taken out, and sags for a few metres either side of where they were.
    for i, w in enumerate(ws):
        if w['layer'] <= 0: continue
        for a in (w['idx'][0], w['idx'][-1]):
            for q, dq in near(a, 26).items():
                if flat[q] and trust[q] < 5: trust[q] *= 0.02 if dq < 14 else 0.3
    # Smoothness: second differences through every node along each way, and through joints.
    rows, cols, vals, wt = [], [], [], []
    m = 0
    def second(a, b, c, w):
        nonlocal m
        d1 = max(0.5, np.hypot(*(P[b] - P[a]))); d2 = max(0.5, np.hypot(*(P[c] - P[b])))
        s = 2 / (d1 + d2) * STEP
        rows.extend([m] * 3); cols.extend([a, b, c]); vals.extend([s / d1 * STEP, -(s / d1 + s / d2) * STEP, s / d2 * STEP]); wt.append(w); m += 1
    for w in ws:
        k = 14.0 if w['rail'] else {'motorway': 10, 'trunk': 9, 'primary': 7}.get(w['cls'], 5.0 if w['cls'] != 'service' else 2.5)
        if w['layer']: k *= 2
        for a, b, c in zip(w['idx'], w['idx'][1:], w['idx'][2:]): second(a, b, c, k)
    ends = collections.defaultdict(list)
    for w in ws:
        ends[w['idx'][0]].append((w['idx'][1], w)); ends[w['idx'][-1]].append((w['idx'][-2], w))
    for b, l in ends.items():
        for u in range(len(l)):
            for v in range(u + 1, len(l)):
                p, q = P[l[u][0]] - P[b], P[l[v][0]] - P[b]
                c = p @ q / (np.hypot(*p) * np.hypot(*q) + 1e-9)
                if c < -0.8: second(l[u][0], b, l[v][0], 5)
    D = sp.csr_matrix((vals, (rows, cols)), (m, n)); W = sp.diags(np.array(wt) ** 2)
    S = (D.T @ W @ D).tocsr()
    # A gentle pull along each edge keeps loose ends level.
    e = np.arange(len(E)); G = sp.csr_matrix((np.r_[np.ones(len(E)), -np.ones(len(E))], (np.r_[e, e], np.r_[ea[:, 0], ea[:, 1]])), (len(E), n))
    S = S + 0.004 * (G.T @ G) + 1e-7 * sp.eye(n)
    bridge = np.array([lay[i] > 0 for i in ew], float)
    S = S + G.T @ sp.diags(bridge * 0.25) @ G
    # Where joined roads overlap side by side (slip lanes, roundabout arms) they share one surface.
    sd = tree.query_pairs(9, output_type='ndarray'); a_, b_ = sd.T; dd = np.hypot(*(mid[a_] - mid[b_]).T); rl = np.array([bool(w['rail']) for w in ws])
    ok = (ew[a_] != ew[b_]) & (lay[ew[a_]] == lay[ew[b_]]) & ~rl[ew[a_]] & ~rl[ew[b_]] & (dd < half[ew[a_]] + half[ew[b_]] - .6); ov = {(min(i, j), max(i, j)) for i, j in over}
    sd = np.array([(i, j) for i, j in sd[ok] if (min(i, j), max(i, j)) not in ov]).reshape(-1, 2); r_ = np.arange(len(sd))
    T = sp.csr_matrix((np.r_[np.full(2 * len(sd), .5), np.full(2 * len(sd), -.5)], (np.tile(r_, 4), np.r_[ea[sd[:, 0], 0], ea[sd[:, 0], 1], ea[sd[:, 1], 0], ea[sd[:, 1], 1]])), (len(sd), n)); S = S + .8 * (T.T @ T)
    ja, jb = [], []
    for b, l in ends.items():
        big = max((ws[i]['w'] / 2 for *_, i in nb[b] if not ws[i]['rail']), default=0) if len(nb[b]) > 1 else 0
        for a, w in l:
            if w['rail'] or not big: continue
            ks = w['idx'] if w['idx'][0] == b else w['idx'][::-1]; d_ = 0
            for p, q in zip(ks, ks[1:]):
                d_ += float(np.hypot(*(P[p] - P[q])))
                if d_ > big + 2.5: break
                ja.append(q); jb.append(b)
    r_ = np.arange(len(ja)); J = sp.csr_matrix((np.r_[np.ones(len(ja)), -np.ones(len(ja))], (np.r_[r_, r_], np.r_[ja, jb])), (len(ja), n)); S = S + 3 * (J.T @ J)
    pin = np.zeros(n); level = np.zeros(n)
    for w in ws:
        if w['id'] in PINS:
            for f, h in PINS[w['id']]:
                q = w['idx'][int(f * (len(w['idx']) - 1))]; pin[q] = 40; level[q] = h
    z = ground.copy(); lam = np.zeros(len(over))
    C = sp.csr_matrix((np.r_[np.full(2 * len(over), .5), np.full(2 * len(over), -.5)],
        (np.r_[np.tile(np.arange(len(over)), 2), np.tile(np.arange(len(over)), 2)], np.r_[ea[over[:, 0], 0], ea[over[:, 0], 1], ea[over[:, 1], 0], ea[over[:, 1], 1]])), (len(over), n))
    need = np.array([CLEAR + (0.6 if ws[ew[i]]['rail'] else 0) for i, _ in over])
    act = np.zeros(len(over))
    for it in range(40):
        r = z - ground
        w = trust / (1 + (r / 1.2) ** 2) if it else trust.copy()
        gr = np.abs(z[ea[:, 0]] - z[ea[:, 1]]) / np.maximum(.5, np.hypot(*(P[ea[:, 0]] - P[ea[:, 1]]).T)); steep = np.maximum(steep, np.clip((gr - .26) * 8, 0, 1.0)) if it > 2 else np.zeros(len(E))
        for q in (0, 1): w[ea[steep > .1, q]] *= .5
        A = S + G.T @ sp.diags(steep) @ G + sp.diags(w + pin) + C.T @ sp.diags(act * 12) @ C
        b = w * ground + pin * level + C.T @ (act * 12 * (need + lam))
        z = spsolve(A.tocsc(), b)
        gap = C @ z - need
        lam = np.clip(lam - gap * .6 * (act > 0), 0, 3)
        act = np.where((gap < 0.05) | (lam > 0.01), 1.0, 0.0)
    log(f'smallest gap where roads cross: {(C @ z).min():.2f} m (wanted {CLEAR}); median distance from LIDAR on the ground {np.median(np.abs(z - ground)[flat]):.3f} m, 95% {np.percentile(np.abs(z - ground)[flat], 95):.2f} m')

    # What carries each edge: 0 the ground, 1 a deck, -1 a tunnel.
    ze = (z[ea[:, 0]] + z[ea[:, 1]]) / 2; ge = terrain.dtm(mid[:, 0], mid[:, 1])
    kind = np.zeros(len(E), int)
    le = lay[ew]
    kind[le > 0] = 1
    for i, j in over:
        if le[i] > 0: continue
        if ge[i] > (ze[i] + ze[j]) / 2: kind[j] = -1       # the ground is the upper road's: the lower one is in a tunnel
        else: kind[i] = 1                                  # the ground is the lower road's: the upper one is a bridge
    kind[(le < 0) & (ge - ze > 3.8) & (kind == 0)] = -1
    # Tidy: no single odd pieces along a line.
    byway = collections.defaultdict(list)
    for k, (_, _, i) in enumerate(E): byway[i].append(k)
    for i, ks in byway.items():
        v = kind[ks]
        for a in (1, -1):
            on = np.flatnonzero(v == a)
            for p, q in zip(on, on[1:]):
                if 1 < q - p <= 4: v[p:q] = a
        kind[ks] = v
        # A deck reaches firm ground one piece past the crossing at each end.
        if lay[i] == 0 and (v == 1).any():
            on = v == 1; g = on | np.r_[on[1:], False] | np.r_[False, on[:-1]]
            hi = ze[ks] - ge[ks] > 1.6
            v = np.where(g & (hi | on), 1, v)
            for _ in range(8):
                on = v == 1; v = np.where((np.r_[on[1:], False] | np.r_[False, on[:-1]]) & (ze[ks] - ge[ks] > 3.0) & (v == 0), 1, v)
            kind[ks] = v
    # One height field can't be in two places at once: where two roads on the ground pass close by at different
    # levels, the one nearer the surveyed ground keeps it and the other gets a deck, or a tunnel.
    rail = np.array([bool(w['rail']) for w in ws])
    close = tree.query_pairs(17, output_type='ndarray'); close = close[(ew[close[:, 0]] != ew[close[:, 1]])]
    dd = np.hypot(*(mid[close[:, 0]] - mid[close[:, 1]]).T); dh = np.abs(ze[close[:, 0]] - ze[close[:, 1]])
    room = np.maximum(0, dd - half[ew[close[:, 0]]] - half[ew[close[:, 1]]]); close = close[(dh > 2.4) & (dh > room * .55 + .5) & (room < 6)]
    for i, j in sorted(map(tuple, close), key=lambda q: -abs(ze[q[0]] - ze[q[1]])):
        if ze[i] < ze[j]: i, j = j, i
        a = ea[i][0]
        if a not in cache: cache[a] = near(a)
        if ea[j][0] in cache[a] or ea[j][1] in cache[a]: continue
        if kind[i] == 0 and kind[j] == 0:
            if ge[i] - ze[i] > -.8 and ge[j] - ze[j] > 2 and lay[ew[j]] < 0: kind[j] = -1
            elif ze[i] - min(ge[i], ge[j]) > .8 or ge[j] - ze[j] < 1.5: kind[i] = 1
    # A deck needs something to cross: short hops over nothing go back on the ground.
    lowk = cKDTree(mid)
    for i in np.flatnonzero((kind == 1) & (lay[ew] == 0) & (ze - ge < 3.0)):
        q = [j for j in lowk.query_ball_point(mid[i], 16) if ew[j] != ew[i] and ze[j] < ze[i] - 2.4 and np.hypot(*(mid[i] - mid[j])) < half[ew[i]] + half[ew[j]] + 6 and (kind[j] != -1 or ze[i] - ge[i] > .8)]
        if not q: kind[i] = 0
    hi_ = (kind == 0) & (ze - ge > 4.0) & (lay[ew] >= 0); log(f'{hi_.sum()} pieces stand well clear of the ground: carried on decks', sorted({str(ws[i]['name']) for i in ew[hi_]})); kind[hi_] = 1
    for i, ks in byway.items():      # and no odd gaps left between pieces
        v = kind[ks]
        for a in (1, -1):
            on = np.flatnonzero(v == a)
            for p, q in zip(on, on[1:]):
                if 1 < q - p <= 5 and (np.abs(ze[ks[p:q]] - ge[ks[p:q]]) > 1.0).all(): v[p:q] = a
        # A stretch only counts as a tunnel or a hop if the survey puts the ground well away from it somewhere.
        q = 0
        while q < len(v):
            p = q
            while q < len(v) and v[q] == v[p]: q += 1
            off = np.abs(ze[ks[p:q]] - ge[ks[p:q]]).max()
            if (v[p] == -1 and off < 1.5) or (v[p] == 1 and lay[i] == 0 and off < .8): v[p:q] = 0
        kind[ks] = v
    return dict(P=P, z=z, ground=ground, E=ea, W=ew, kind=kind, over=over, gap=C @ z)

def build():
    ws = ways()
    foot = [w for w in ws if not w['rail'] and not (w['cls'] in DRIVE)]
    net = [w for w in ws if drivable(w) or (w['rail'] and w['tags'].get('railway') in ('rail', 'light_rail', None) and not (w['layer'] < 0 and w['cls'] in ('light_rail', 'subway')))]
    for w in net:
        w['w'], w['lanes'] = road_width(w['cls'], w['tags'])
        w['access'] = 'rail' if w['rail'] else access(w)
        w['oneway'] = {'yes': 1, '1': 1, '-1': -1}.get(w['tags'].get('oneway'), 1 if w['tags'].get('junction') == 'roundabout' else 0)
    s = solve(net)
    pickle.dump(dict(net=net, foot=foot, **s), open(WORK / 'network.pkl', 'wb'))
    return net, s

if __name__ == '__main__':
    net, s = build()
    k = s['kind']; print('edges on ground/deck/tunnel', (k == 0).sum(), (k == 1).sum(), (k == -1).sum())
    c = collections.defaultdict(float)
    for i, w in enumerate(net): c[w['cls'], w['access']] += w['line'].length
    for q, v in sorted(c.items(), key=lambda a: -a[1])[:16]: print(q, round(v))
    for nm in ('Tyne Bridge', 'Swing Bridge', 'High Level Bridge', 'Central Motorway East', 'Grey Street', 'Dean Street', 'Mosley Street', 'Northumberland Street'):
        for w in [w for w in net if w['name'] == nm][:5]:
            z = s['z'][w['idx']]; print(nm, w['id'], w['cls'], w['access'], 'w', w['w'], 'lanes', w['tags'].get('lanes'), 'one', w['oneway'], f'z {z[0]:.1f}→{z[-1]:.1f} max {z.max():.1f}', round(w['line'].length), 'layer', w['layer'])
