"""Roads, kerbs, paving, grass, quay walls and road markings."""
from geo import *; from lib import *; import collections
WIDTH = dict(trunk=7.2, primary=7.2, secondary=7.4, tertiary=7.4, residential=6.2, unclassified=6.2, service=4.6, motorway=7.6, living_street=5.0)
DRIVE = {'Side'}       # now part pedestrian on the map, kept open to cars here
seg = load('segment'); built = unary_union([p.buffer(0) for b in load('building') for p in polys(b['g'])])
KERB = .11

def roads(kinds=('ground', 'covered')):
    R = []
    for s in seg:
        c = s['class'] if s['class'] in WIDTH else 'unclassified' if s['name'] in DRIVE and s['class'] == 'pedestrian' else None
        if s['subtype'] != 'road' or c is None: continue
        if s['name'] == '' and s['class'] == 'service' and s['g'].length < 14: continue
        R += [({**s, 'class': c}, q, WIDTH[c]) for k, q in spans(s) if k in kinds and q.length > 1]
    return R

def tile(M, mat, poly, lift, cell=5., col=None):
    """Lays a surface that follows the ground."""
    f = lambda x, z: H(x, z) + lift
    for p in polys(poly):
        x0, z0, x1, z1 = p.bounds; pp = prep(p)
        for i in range(int(np.floor(x0 / cell)), int(np.ceil(x1 / cell))):
            for j in range(int(np.floor(z0 / cell)), int(np.ceil(z1 / cell))):
                c = box(i * cell, j * cell, (i + 1) * cell, (j + 1) * cell)
                if not pp.intersects(c): continue
                for q in ([c] if pp.contains(c) else polys(p.intersection(c))): M.flat(mat, q.exterior.coords, f, True, [r.coords for r in q.interiors], col)

def edge(M, mat, poly, lo, hi, skip=None):
    for p in polys(poly):
        for r in (p.exterior, *p.interiors):
            g = r.segmentize(4.); c = list(g.coords)
            if p.exterior is r: c = ccw(c); c.append(c[0])
            else: c = ccw(c)[::-1]; c.append(c[0])
            L = 0
            for a, b in zip(c, c[1:]):
                if a == b or (skip is not None and skip.contains(Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))): continue
                ha, hb = H(*a), H(*b); w = float(np.hypot(b[0] - a[0], b[1] - a[1])); l = (lo, lo) if lo < -1 else (ha + lo, hb + lo)
                M.quad(mat, V(a[0], l[0], a[1]), V(b[0], l[1], b[1]), V(b[0], hb + hi, b[1]), V(a[0], ha + hi, a[1]), [(L, -l[0]), (L + w, -l[1]), (L + w, -hb - hi), (L, -ha - hi)]); L += w

def main(A=AREA, name='ground', core=None):
    global seg, built
    B = box(*A.bounds); seg = load('segment', B); R = roads(); under = unary_union([g.buffer(w / 2 + 2.5) for _, g, w in roads(('covered',))])
    built = unary_union([p.buffer(0) for b in load('building', B) if b.get('class') != 'roof' and b['id'][:5] not in ('73325', '6394c') for p in polys(b['g'])]).difference(unary_union([under, *(g.buffer(w / 2 + .6) for _, g, w in R if _['class'] != 'service')])); land = A.difference(river); border = A.boundary.buffer(.05)
    cut = lambda a, b: border.contains(LineString([a, b]))
    road = unary_union([g.buffer(w / 2, cap_style='flat' if 0 else 'round') for _, g, w in R]).buffer(1.5).buffer(-1.5).intersection(land.buffer(-2.2)).difference(built.buffer(.6)).buffer(-.3).buffer(.3).simplify(.06)
    green = unary_union([p for r in load('land_use', B) + load('land', B) if r['class'] in ('park', 'grass', 'garden', 'recreation_ground', 'grassland', 'wood', 'forest', 'scrub', 'village_green', 'meadow', 'flowerbed', 'greenfield') for p in polys(r['g'])])
    steep = []   # banks too steep to pave are grass
    for i in range(int(B.bounds[0]), int(B.bounds[2]), 10):
        for j in range(int(B.bounds[1]), int(B.bounds[3]), 10):
            z = H(np.array([i, i + 10, i, i + 10]), np.array([j, j, j + 10, j + 10]))
            if z.max() - z.min() > 3.2: steep.append(box(i, j, i + 10, j + 10))
    green = green.union(unary_union(steep).buffer(3).buffer(-3)).difference(road.buffer(2.2)).difference(built.buffer(1.0)).intersection(land).buffer(-.5).buffer(.5).simplify(.2)
    quay = unary_union([river.buffer(26)]).intersection(land)
    setts = unary_union([g.buffer(w / 2) for s, g, w in R if s['name'] in ('King Street', 'Broad Garth', 'Blue Anchor Court', 'Love Lane', 'Cox Chare', 'Lombard Street')] + [s['g'].buffer(3) for s in seg if s['name'] in ('Broad Chare', 'Sandhill') and s['class'] == 'pedestrian']).intersection(land)
    pave = land.difference(road).difference(green).difference(built.buffer(-.4)); core = core or box(-540, -480, 520, 130)
    G = Mesh(); tile(G, 'asphalt', road.difference(setts), 0); tile(G, 'setts', road.intersection(setts), 0)
    band = river.buffer(.7).intersection(land); tile(G, 'kerb', band, KERB)
    # The promenade is buff stone by the river, grey further back.
    tile(G, 'paving_buff', pave.intersection(quay).difference(band).intersection(core), KERB); tile(G, 'paving' if name == 'ground' else 'paving_grey', pave.difference(quay).intersection(core), KERB); tile(G, 'ground', pave.difference(core).difference(band), KERB, 8)
    tile(G, 'grass', green, KERB + .02); kerb = road.buffer(.16).difference(road); tile(G, 'kerb', kerb.intersection(core), KERB + .004); edge(G, 'kerb', road.buffer(.001), -.02, KERB + .004) if 0 else None
    # Kerb faces look into the road, so they go round the road the other way.
    for p in polys(road):
        for r in (p.exterior, *p.interiors):
            c = ccw(list(r.segmentize(4.).coords)); c = c[::-1] if r is p.exterior else c; c.append(c[0])
            for a, b in zip(c, c[1:]):
                if a != b and not cut(a, b): ha, hb = H(*a), H(*b); G.quad('kerb', V(a[0], ha - .02, a[1]), V(b[0], hb - .02, b[1]), V(b[0], hb + KERB + .004, b[1]), V(a[0], ha + KERB + .004, a[1]))
    # Quay wall, seen from the river.
    for p in polys(river):
        for r in (p.exterior, *p.interiors):
            c = ccw(list(r.segmentize(5.).coords)); c = c[::-1] if r is p.exterior else c; c.append(c[0]); L = 0
            for a, b in zip(c, c[1:]):
                if a == b or not A.buffer(1).contains(Point(a)): continue
                w = float(np.hypot(b[0] - a[0], b[1] - a[1])); ha, hb = H(*a) + KERB, H(*b) + KERB; G.quad('quaywall', V(a[0], -3, a[1]), V(b[0], -3, b[1]), V(b[0], hb, b[1]), V(a[0], ha, a[1]), [(L, 3), (L + w, 3), (L + w, -hb), (L, -ha)]); L += w
    # Markings: centre dashes and double yellow lines.
    done = []; K = Mesh()
    def strip(line, w, mat, lift=.012, on=None, off=0):
        L = line.length; s = 0.
        while s < L:
            e = min(s + (on or 3.), L); a, b = np.array(line.interpolate(s).coords[0]), np.array(line.interpolate(e).coords[0]); d = unit(b - a); n = np.array([-d[1], d[0]]) * w / 2
            q = [a + n, b + n, b - n, a - n]
            if np.linalg.norm(b - a) > .2: P = [V(x, H(x, z) + lift, z) for x, z in q]; K.quad(mat, P[3], P[2], P[1], P[0], n=V(0, 1, 0)) if np.cross(P[1] - P[0], P[2] - P[0])[1] < 0 else K.quad(mat, *P, n=V(0, 1, 0))
            s = e + off
    nodes = collections.Counter(tuple(np.round(c, 1)) for _, g, _ in R for c in (g.coords[0], g.coords[-1]))
    clear = unary_union([Point(k).buffer(7) for k, v in nodes.items() if v > 2] or [Point(0, 9999)])
    for s, g, w in R:
        if s['class'] in ('service', 'living_street') or s['name'] in ('King Street', 'Broad Garth', 'Love Lane'): continue
        for q in getattr(g.difference(clear), 'geoms', [g.difference(clear)]):
            if q.length > 6: strip(q, .1, 'line_white', on=2, off=4) if s['class'] not in ('primary',) else strip(q, .12, 'line_white', on=4, off=2)
    rim = road.buffer(-.28); rim2 = road.buffer(-.46); near = unary_union([g.buffer(9) for s, g, _ in R if s['class'] in ('secondary', 'primary', 'unclassified', 'tertiary', 'trunk')]).intersection(core).difference(clear.buffer(-3)).difference(setts.buffer(.5))
    for q in (rim, rim2):
        for p in polys(q):
            for r in (p.exterior, *p.interiors):
                for l in getattr(r.intersection(near), 'geoms', [r.intersection(near)]):
                    if l.length > 4: strip(LineString(l.coords), .07, 'line_yellow', on=2.5)
    G.add(K); G.save(name)
    if name == 'ground': W = Mesh(); W.flat('water', box(-1900, -760, 1900, 1100).exterior.coords, WATER_Y); W.save('river')
    import pickle; pickle.dump(dict(road=road, green=green, pave=pave, setts=setts), open(f'{HERE}/data/surfaces' + ('' if name == 'ground' else '_' + name) + '.pkl', 'wb'))
if __name__ == '__main__':
    import sys
    if 'wide' in sys.argv: main(WIDE.difference(AREA), 'ground_centre', box(-1300, -1050, -300, 330))
    else: main()
