"""Pedestrians: the lines they stroll along. The figures themselves are in figures.py."""
import json, random, math
from kit import *; import ground
from shapely.geometry import Point, LineString
def main():
    rnd = random.Random(5); W = load('segment', ALL); ground.seg = W; road = unary_union([g.buffer(w / 2 + .8) for _, g, w in ground.roads()]); B = unary_union([p.buffer(.9) for b in load('building', ALL) if b.get('class') != 'roof' for p in polys(b['g'])])
    posts = [Point(*p).buffer(1.1) for p in json.load(open(f'{HERE}/data/walk_blocks.json'))] + [Point(x, z).buffer(r + .35) for x, z, r in json.load(open(f'{HERE}/data/street_spots.json'))]      # lamp posts and the like, as found by the drive test
    keep = unary_union(posts + [Point(-741, -478).buffer(8.2), Point(-792, -919).buffer(6), Point(-733.5, -455).buffer(6.5), Point(-729, -487).buffer(1.6), Point(-734, -489.5).buffer(1.6)]); bad = unary_union([road, B, keep, river.buffer(3)]); L = []
    def add(a, b, n):
        for _ in range(n):
            o = rnd.uniform(-1, 1); q = LineString([a, b]).parallel_offset(abs(o) * 2.6, 'left' if o > 0 else 'right') if abs(o) > .05 else LineString([a, b]); g = q.difference(bad)
            for h in getattr(g, 'geoms', [g]):
                if h.geom_type == 'LineString' and h.length > 9: c = list(h.simplify(.4).coords); L.append([[round(x, 2), round(H(x, z) + .1, 2), round(z, 2)] for x, z in LineString(c).segmentize(7).coords])
    # The square, the shopping streets, and pavements either side of the main roads.
    for a, b, n in (((-770, -492), (-715, -500), 5), ((-752, -496), (-790, -400), 8), ((-722, -492), (-690, -380), 10), ((-690, -380), (-655, -270), 7), ((-655, -270), (-600, -170), 5), ((-760, -500), (-735, -400), 6), ((-765, -470), (-712, -462), 6), ((-785, -500), (-720, -470), 5), ((-752, -497), (-722, -497), 4), ((-840, -900), (-800, -930), 5), ((-815, -905), (-760, -905), 5), ((-805, -855), (-760, -858), 5), ((-1080, 60), (-960, 36), 7), ((-1035, 55), (-975, 36), 6)): add(a, b, n)
    for s in W:
        if s['subtype'] == 'road' and s['g'].geom_type == 'LineString' and s['class'] == 'pedestrian' and s['g'].length > 20 and s['name']:
            c = s['g'].simplify(3); [add(a, b, 1 + int(math.dist(a, b) / 22)) for a, b in zip(c.coords, list(c.coords)[1:]) if math.dist(a, b) > 10]
    for s, g, w in ground.roads():
        if s['name'] in ('Grey Street', 'Neville Street', 'Percy Street', 'Blackett Street', 'Mosley Street', 'Collingwood Street', 'Dean Street', 'Side', 'Sandhill', 'Quayside', 'Clayton Street', 'Newgate Street', 'Pilgrim Street', "Saint Mary's Place", 'Market Street', 'John Dobson Street', 'Barras Bridge') and g.length > 14:
            for sg in (1, -1):
                q = g.parallel_offset(w / 2 + 2.0, 'left' if sg > 0 else 'right').simplify(1.); q = max(getattr(q, 'geoms', [q]), key=lambda z: z.length)
                for a, b in zip(q.coords, list(q.coords)[1:]):
                    if math.dist(a, b) > 12: add(a, b, 1)
    # Station concourse, between the kiosks.
    C = (-985., 430.)
    for r in (333, 339.7, 340.5, 341.3, 347.3, 349): t = np.radians(np.linspace(-97 if r > 335 else -95, -80 if r > 335 else -86, 14)); L.append([[round(C[0] + r * math.cos(k), 2), 36.2, round(C[1] + r * math.sin(k), 2)] for k in t]); L.append(L[-1][3:9][::-1])
    json.dump(L, open(f'{HERE}/../assets/walks.json', 'w')); print(len(L), 'walks')
main()
