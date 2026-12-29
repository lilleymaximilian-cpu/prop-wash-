"""Pedestrians: one jointed figure (the walk is done in its shader) and the lines they stroll along."""
import json, random, math
from kit import *; import ground
from shapely.geometry import Point, LineString
def figure(M, woman):
    """COLOR: r = part (skin, top, trousers, hair, shoes, bag), g = limb (0 body, then left and right leg, left and right arm)."""
    C = lambda part, limb=0: (part / 8 + .02, limb / 8 + .02, 0, 1); m = 'person'; T = lambda P, r, c, k=8: M.tube(m, [V(*p) for p in P], r, k, True, c); U_ = .06 if woman else 0
    T([(0, .86, 0), (0, .98, 0), (0, 1.12, 0), (0, 1.30, 0), (0, 1.42, 0), (0, 1.48, 0)], [.155 + U_ * .3, .165, .135 - U_ * .2, .175 - U_ * .2, .165 - U_ * .2, .07], C(1), 12); T([(0, 1.44, 0), (0, 1.54, 0)], [.055, .05], C(0)); T([(0, 1.52, 0), (0, 1.57, 0), (0, 1.65, .005), (0, 1.73, 0), (0, 1.77, 0)], [.045, .085, .10, .075, .02], C(0), 12)
    T([(0, 1.62, .035), (0, 1.70, .02), (0, 1.76, .01), (0, 1.79, .01)], [.095, .108, .085, .02], C(3), 12)
    [T([(s * .036, 1.665, -.090), (s * .036, 1.665, -.104)], [.014, .010], C(4)) for s in (-1, 1)]; T([(0, 1.655, -.09), (0, 1.63, -.118), (0, 1.62, -.10)], [.008, .016, .012], C(0)); T([(-.028, 1.598, -.088), (.028, 1.598, -.088)], .007, C(5))
    if woman: T([(0, 1.70, .06), (0, 1.55, .09), (0, 1.38, .10)], [.085, .09, .05], C(3), 10); T([(0, .98, 0), (0, .8, 0), (0, .62, 0)], [.165, .20, .22], C(2), 12)
    for i, s in enumerate((-1, 1)):
        x = s * .085; T([(x, .92, 0), (x, .5, -.01), (x, .1, 0)], [.085, .062, .045], C(2, 1 + i)); T([(x, .07, .04), (x, .05, -.05), (x, .04, -.16)], [.05, .055, .035], C(4, 1 + i))
        x = s * (.205 - U_ * .3); T([(x * .70, 1.445, 0), (x * .84, 1.42, 0), (x * .96, 1.36, 0), (x * 1.06, 1.15, .01), (x * 1.10, .93, -.03)], [.022, .052, .057, .046, .036], C(1, 3 + i)); T([(x * 1.10, .93, -.03), (x * 1.10, .83, -.04)], [.036, .03], C(0, 3 + i))
    if not woman: T([(0, 1.02, .17), (0, 1.2, .20), (0, 1.38, .17)], [.10, .13, .09], C(5), 10)
for n, w in (('person_a', False), ('person_b', True)): M = Mesh(); figure(M, w); M.save(n, None, False)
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
