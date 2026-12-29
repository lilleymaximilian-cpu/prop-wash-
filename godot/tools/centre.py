"""Newcastle city centre: every mapped building west and north of the Quayside, the motorway bridges, the railway, street lamps and the skyline."""
import sys, random, zlib, math, json, pickle, collections
from kit import *; import kit, row, ground
from shapely.geometry import Point, LineString, Polygon, box
import centre_landmarks as cl; from city import HERO, HERO_ID
HONEY, U = 'honey', V(0, 1, 0)
# style: (material for upper floors, plain wall, shop material, bay, floor height, ground floor, roof, cornice)
ST = dict(
    georgian=('f_georgian', 'honey', 'f_shop_stone', 2.7, 3.5, 4.4, 'hip', 'honey_pale'), grand=('f_grand', 'honey', 'f_shop_stone', 3.0, 3.8, 4.8, 'hip', 'honey_pale'), arched=('f_arched', 'honey', 'f_shop_stone', 3.0, 3.9, 4.6, 'hip', 'honey_pale'),
    victorian=('f_victorian', 'brick', 'f_shop_stone', 2.7, 3.4, 4.2, 'hip', 'sandstone_pale'), uni=('f_uni', 'brick', 'f_uni', 3.3, 3.9, 4.2, 'hip', 'sandstone_pale'), terrace=('f_terrace', 'brick', 'f_terrace', 2.6, 2.9, 3.0, 'hip', None),
    brick_new=('f_brick_new', 'brick', 'f_shop_dark', 3.2, 3.1, 4.0, 'flat', None), brick_dark=('f_brick_dark', 'brick_dark', 'f_shop_dark', 2.9, 3.1, 4.0, 'flat', None), buff=('f_buff', 'buff_cream', 'f_shop_dark', 3.2, 3.4, 4.2, 'flat', None),
    strip=('f_strip', 'concrete_pale', 'f_shop_pale', 4.5, 3.6, 4.4, 'flat', None), portland=('f_portland', 'sandstone_pale', 'f_shop_pale', 2.9, 3.6, 4.6, 'flat', 'sandstone_pale'), white=('f_white', 'panel_white', 'f_shop_dark', 3.0, 3.2, 4.2, 'flat', None),
    grey=('f_grey', 'panel_grey', 'f_shop_dark', 3.0, 3.2, 4.2, 'flat', None), curtain=('f_curtain', 'panel_dark', 'f_curtain', 3.0, 3.8, 4.4, 'flat', None), copper=('f_copper', 'panel_copper', 'f_shop_dark', 2.6, 3.1, 4.2, 'flat', None), parking=('f_parking', 'concrete_pale', 'f_parking', 5.0, 2.9, 3.0, 'flat', None), shed=('f_grey', 'panel_grey', 'f_grey', 6.0, 5.0, 5.0, 'flat', None))
NAMED = {'Fenwick': ('portland', 5), 'Monument Mall': ('arched', 5), 'Grainger Market': ('georgian', 3), 'Eldon Square Shopping Centre': ('brick_dark', 4), 'Eldon Square Car Park': ('brick_dark', 5), 'Eldon Garden': ('buff', 4), 'Marks & Spencer': ('portland', 4), 'Primark': ('portland', 4), 'JD Sports': ('strip', 4), 'Superdrug': ('buff', 3), "McDonald's": ('strip', 3), 'Barclays': ('portland', 4),
    'Pearl Assurance House': ('strip', 9), 'City Library': ('curtain', 6), 'Laing Art Gallery': ('arched', 3), 'City Baths': ('portland', 3), 'O2 City Hall': ('portland', 4), 'The Gate': ('curtain', 5), 'The Assembly Rooms': ('georgian', 3), 'Central Exchange': ('grand', 4), 'Bank House': ('curtain', 14), 'The Bloom Project': ('curtain', 5), 'Stack Newcastle': ('copper', 4), 'Market House': ('portland', 7), 'The Old Post Office': ('grand', 4), 'The St Nicholas Building': ('grand', 5),
    'No.1 Cathedral Square': ('brick_new', 6), 'No.2 Cathedral Square': ('arched', 5), 'Lit & Phil': ('arched', 3), 'Four Points Flex': ('arched', 6), 'Royal Station Hotel': ('grand', 5), 'The County Hotel': ('grand', 5), 'VITA Student Westgate': ('brick_new', 6), 'Newgate Court': ('brick_dark', 8), 'Maldron Hotel Newcastle': ('grey', 9), 'Hotel Indigo': ('strip', 5), 'Hotel Indigo Car Park': ('parking', 8), 'NX Newcastle': ('buff', 4), 'Hadrians Tower': ('copper', 26), 'Wellbar Central': ('curtain', 10),
    "St. James' Stack": ('copper', 4), 'One Strawberry Lane': ('grey', 11), 'Sandman Signature Newcastle Hotel': ('strip', 9), 'Leazes Terrace': ('georgian', 5), 'Leazes Square': ('terrace', 5), 'Armstrong Building': ('uni', 4), 'King Edward VII Building': ('uni', 4), "Students' Union": ('uni', 4), 'Hadrian Buildng': ('uni', 3), 'Herschel Building': ('strip', 6), 'Agriculture Building': ('strip', 6), "King's Gate": ('curtain', 6), 'Northern Stage': ('brick_dark', 3), 'Grand Hotel': ('victorian', 5), 'The INTO Building': ('brick_new', 7), 'The Hub': ('curtain', 5), 'New Victoria Wing (RVI)': ('white', 6), 'Claremont Wing (RVI)': ('white', 5), 'Peacock Hall (RVI)': ('uni', 3), 'Great North Museum: Hancock': ('georgian', 2),
    'Centre for Life': ('buff', 5), 'Institute of Genetic Medicine and NESCI at Newcastle': ('buff', 5), 'Crowne Plaza Newcastle': ('grey', 9), 'Central Square North': ('strip', 5), 'Central Square South': ('grey', 5), 'Newcastle City Centre Police Station': ('buff', 5), 'Boiler Shop': ('victorian', 2), 'Royal Mail Delivery Office': ('shed', 1), 'Genting Casino': ('brick_dark', 2), 'Moot Hall': ('georgian', 2), 'Vermont Hotel': ('portland', 7), 'INNSiDE': ('grey', 7), 'Copthorne Hotel': ('buff', 6), 'Hanover Mill': ('victorian', 6), 'The Forge': ('brick_new', 8), 'Sport Central': ('grey', 5), 'Ellison Building': ('strip', 7), 'City Campus East': ('grey', 6), 'The Business School': ('grey', 6), 'Utilita Arena': ('shed', 3), 'Citygate': ('grey', 7), 'Baltic Quay': ('white', 14), '55 Degrees North': ('strip', 9), 'Crown Posada': ('victorian', 4), 'Dean Street Car Park': ('parking', 5)}
SHOPST = {'Grey Street', 'Grainger Street', 'Northumberland Street', 'Blackett Street', 'Clayton Street', 'Newgate Street', 'Market Street', 'Nun Street', 'Bigg Market', 'Percy Street', 'Pilgrim Street', 'Mosley Street', 'Collingwood Street', 'Dean Street', 'Side', 'Haymarket', 'Ridley Place', 'Saville Row', 'High Bridge', 'Cloth Market', 'Groat Market', 'Neville Street', 'Pink Lane', 'Gallowgate', 'Stowell Street', 'Nelson Street', 'Hood Street', 'Shakespeare Street', 'Westgate Road', 'Pudding Chare', "Saint Mary's Place", 'John Dobson Street', 'New Bridge Street West', 'Forth Street', 'Leazes Park Road', 'Strawberry Place', 'Low Friar Street', 'St Nicholas Street', 'Clayton Street West', 'Northumberland Place', 'Barras Bridge', 'High Friar Lane', 'Old Eldon Square'}
STONE = Polygon([(-1130, 40), (-1010, -120), (-930, -330), (-800, -500), (-560, -500), (-540, -150), (-420, -60), (-420, 70), (-620, 110), (-1060, 110)])
seg = load('segment', WIDE); near_shops = unary_union([s['g'] for s in seg if s['name'] in SHOPST and s['subtype'] == 'road']); grey = unary_union([s['g'] for s in seg if s['name'] in ('Grey Street',)])
ROADS = ground.roads.__globals__

def pick(b, p, rnd):
    nm, c, cl_, sub, h, f = b['name'], p.centroid, b.get('class') or '', b.get('subtype') or '', b.get('height') or 0, b.get('num_floors') or 0
    if nm in NAMED: return NAMED[nm]
    if 'Car Park' in nm or 'MSCP' in nm or cl_ == 'parking': return 'parking', f or 5
    a = p.area
    if STONE.contains(c): s = rnd.choices(('georgian', 'grand', 'arched', 'victorian', 'strip', 'brick_new'), (38, 20, 16, 16, 5, 5))[0]; return s, int(max(f, min(5, h / 3.5), 4 if a > 90 else 2))
    if cl_ in ('terrace', 'house', 'residential') and a < 260: return 'terrace', f or 3
    if p.distance(near_shops) < 22: s = rnd.choices(('victorian', 'georgian', 'strip', 'portland', 'buff', 'brick_new', 'grey'), (26, 14, 14, 14, 12, 12, 8))[0]; return s, int(f or max(3, min(7, round(h / 3.4))))
    if c.x < -840 and c.y < -820: s = rnd.choices(('uni', 'strip', 'victorian', 'brick_new'), (45, 20, 20, 15))[0]; return s, int(f or max(3, round(h / 3.6)))
    if a < 60: return 'terrace', 1
    if cl_ in ('dormitory', 'apartments') or sub == 'residential': return rnd.choice(('brick_new', 'brick_dark', 'buff', 'grey', 'white')), int(f or max(4, round(h / 3.1)))
    if a > 3500 and not f and h < 9: return 'shed', 2
    return rnd.choice(('brick_new', 'buff', 'strip', 'grey', 'victorian', 'brick_dark', 'curtain')), int(f or max(2, round((h or rnd.choice((8, 11, 14))) / 3.4)))

NAMED_ = []
def shopname(at):
    """A shop's number: its low six bits pick the name, always the one used furthest away."""
    d = [9e9] * 64
    for x, z, k in NAMED_: d[k] = min(d[k], (x - at[0]) ** 2 + (z - at[2]) ** 2)
    m = max(d); o = [k for k in range(64) if d[k] >= m * .8]; r = random.Random(int(at[0] * 91 + at[2] * 37)); k = r.choice(o); NAMED_.append((at[0], at[2], k)); return (k + 64 * r.randrange(4)) / 255
def bld(M, p, name, floors, seed, others=None, shops=False, lite=False, solid=None, stately=None):
    """One building. Upper floors are window-walls; ground floors step down the hill bay by bay; cornices, roofs and chimneys are modelled."""
    up, wall, shop, bay, fh, gh, roof, corn = ST[name]; r = tidy(p, .6 if not lite else 1.2)
    if len(r) < 3: return
    hs = np.array([H(float(x), float(z)) for x, z in r]); lo = float(hs.min()) - .8; T1 = float(np.quantile(hs, .75)) + gh + .12; top = T1 + (floors - 1) * fh; q = (seed % 251) / 255; rnd = random.Random(seed)
    if solid is not None: solid.wall('concrete', r, lo, max(top, lo + 8))
    for a, b in zip(r, r[1:] + r[:1]):
        F = Face(M, a, b, 0.); w = F.w
        if w < .3: continue
        mid = F.at(w / 2, 0, 1.2); party = others is not None and others.contains(Point(mid[0], mid[2])); fl = floors - 1
        if party or w < 1.6: F.rect(wall, 0, lo, w, top); continue
        n = max(1, round(w / bay)); col = (q, w / n / 10, fh / 10, 1)
        front = stately is not None and w > 5 and stately.distance(Point(mid[0], mid[2])) < 21
        if fl > 0 and front: G = Face(M, a, b, T1); row.classic(G, [(4.1, 'ped'), (3.6, 'plain'), (max(2.6, fl * fh - 7.7), 'small')] if fl > 2 else [(fh, 'ped'), (max(2.6, (fl - 1) * fh), 'plain')], 3.0, pil=True, uplit=False)
        elif fl > 0: M.quad(up, F.at(0, T1), F.at(w, T1), F.at(w, top), F.at(0, top), [(0, 0), (n, 0), (n, fl), (0, fl)], col)
        s = shops and near_shops.distance(Point(mid[0], mid[2])) < 19 and shop.startswith('f_shop'); k = max(1, round(w / 5.0)) if s else max(1, round(w / 9.)); m = shop if s else up
        for i in range(k):       # ground floor
            u0, u1 = w * i / k, w * (i + 1) / k; g0 = min(H(*map(float, F.at(u0, 0)[[0, 2]])), H(*map(float, F.at(u1, 0)[[0, 2]]))) + .1; g0 = max(g0, T1 - 9); hgt = T1 - g0
            if g0 > lo: F.rect(wall, u0, lo, u1, g0)
            if hgt < 2.7: F.rect(wall, u0, g0, u1, T1); continue
            c = min(hgt, 4.7 if s else gh + .3); j = 1 if s else max(1, round((u1 - u0) / bay)); M.quad(m, F.at(u0, g0), F.at(u1, g0), F.at(u1, g0 + c), F.at(u0, g0 + c), [(0, 0), (j, 0), (j, 1), (0, 1)], (shopname(F.at((u0 + u1) / 2, 0)) if s else (q * 255 + i * 17) % 251 / 255, (u1 - u0) / j / 10, c / 10, 1))
            if hgt > c + .02: F.rect(wall, u0, g0 + c, u1, T1)
            if s and not lite and c > 3.4 and u1 - u0 > 2.6:
                k_ = rnd.random(); y = g0 + c
                if k_ < .20:      # awning
                    m_ = rnd.choice(('paint_green', 'paint_red', 'paint_blue', 'render_cream', 'panel_dark', 'paint_teal')); a_, b_ = u0 + .35, u1 - .35; P_ = [F.at(a_, y - 1.12, .04), F.at(b_, y - 1.12, .04), F.at(b_, y - 1.75, 1.25), F.at(a_, y - 1.75, 1.25)]; M.quad(m_, P_[3], P_[2], P_[1], P_[0]); M.quad(m_, *P_); D_ = V(0, -.2, 0); M.quad(m_, P_[3] + D_, P_[2] + D_, P_[2], P_[3]); M.quad(m_, P_[2] + D_, P_[3] + D_, P_[3], P_[2]); [M.bar('alu_grey', F.at(q_, y - 1.9, .05), F.at(q_, y - 1.72, 1.2), .03) for q_ in (a_, b_)]
                elif k_ < .52: q_ = u0 + .3; M.bar('gloss_black', F.at(q_, y - .1, 0), F.at(q_, y - .1, .85), .035); M.box(rnd.choice(('paint_red', 'paint_blue', 'panel_dark', 'paint_teal', 'white', 'gold')), F.at(q_, y - .48, .52), (.05, .62, .62), F.R); M.box('white' , F.at(q_, y - .48, .52), (.06, .2, .4), F.R)
        if lite: continue
        if corn:
            F.box(corn, 0, T1 - .22, w, T1 + .06, 0, .22, skip='')
            if not (fl > 0 and front): F.box(corn, -.05, top - .5, w + .05, top - .2, 0, .3, skip=''); F.box(corn, -.1, top - .2, w + .1, top + .1, 0, .55, skip='')
        else: F.box(wall if name != 'curtain' else 'panel_dark', 0, top - .05, w, top + .7, -.25, .05, skip='')
    try:
        if roof == 'hip' and p.area < 1600 and floors > 1: hip(M, 'slate', r, top + .05, 3.0 if p.area > 120 else 1.8, .4)
        else: M.flat('roofing', r, top); 
    except Exception: M.flat('roofing', r, top)
    if lite: return
    c = p.representative_point(); e = np.array(p.minimum_rotated_rectangle.exterior.coords); d = unit(V((e[1] - e[0])[0], 0, (e[1] - e[0])[1])); X = [d, U, np.cross(d, U)]
    if roof == 'hip' and p.area > 70:
        inn = p.buffer(-1.3)
        if not inn.is_empty and inn.geom_type == 'Polygon':
            for i in range(2 if p.area < 400 else 4): k = inn.exterior.interpolate((i + .35) / (2 if p.area < 400 else 4), normalized=True); M.box(wall, V(k.x, top + 2.4, k.y), (1.7, 3.6, .75), X); [M.cyl('panel_copper', V(k.x, top + 4.2, k.y) + d * o, .15, .55, 6) for o in (-.5, 0, .5)]
    elif roof == 'flat' and p.area > 250 and name != 'parking' and p.buffer(-6).contains(c):
        M.box('panel_grey', V(c.x, top + 1.4, c.y), (min(9, math.sqrt(p.area) * .35), 2.8, min(6, math.sqrt(p.area) * .25)), X); [M.box('alu_grey', V(c.x, top + .8, c.y) + d * o, (1.8, 1.6, 1.6), X) for o in (-7, 7) if p.contains(Point(*(V(c.x, 0, c.y) + d * o)[[0, 2]]))]
    return top

def heights(chains):
    """Heights along bridges: fixed to the ground where they land, evenly graded between."""
    import networkx as nx
    from scipy.sparse import lil_matrix; from scipy.sparse.linalg import spsolve
    G = nx.Graph(); K = lambda c: (round(c[0], 1), round(c[1], 1))
    for g in chains:
        c = list(g.segmentize(5.).coords)
        for a, b in zip(c, c[1:]):
            if K(a) != K(b): G.add_edge(K(a), K(b), w=1 / math.dist(a, b))
    N = list(G); ix = {n: i for i, n in enumerate(N)}; A = lil_matrix((len(N), len(N))); y = np.zeros(len(N))
    for n in N:
        i = ix[n]
        if G.degree(n) == 1: A[i, i] = 1; y[i] = H(*map(float, n)) + .02
        else:
            for m in G[n]: A[i, ix[m]] -= G[n][m]['w']; A[i, i] += G[n][m]['w']
    h = spsolve(A.tocsr(), y); return {n: float(h[ix[n]]) for n in N}, K

def ribbon(line, w):
    c = np.array(line.segmentize(5.).coords)[:, :2]; t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-9; n = np.column_stack([t[:, 1], -t[:, 0]]); return c, c + n * w / 2, c - n * w / 2

def bridges(solid):
    """Road decks over the motorway, the river and the Ouseburn side streets."""
    M = Mesh(); R = [(s, g, w) for s, g, w in ground.roads(('bridge',)) if ALL.intersects(g)]; river_ = {'Tyne Bridge': 9.4, 'High Level Bridge': 6.5, 'Swing Bridge': 7.6}; hh, K = heights([g for s, g, _ in R]); all_ = unary_union([g.buffer(w / 2 + .6) for _, g, w in R]); path = {}; inner = all_.buffer(-.7); shapely.prepare(inner)
    for s, g, w in R:
        nm = s['name']; w = river_.get(nm, w + 1.6); c, l, r = ribbon(g, w); y = [hh[K(p)] for p in c] if all(K(p) in hh for p in c) else None
        if y is None: print('no height', nm); continue
        if nm in river_:       # keep to the level of the modelled bridge, easing down to the street at each end
            D = {'Tyne Bridge': 27.95, 'High Level Bridge': 28.25, 'Swing Bridge': 7.35}[nm]; L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]); e = np.clip(np.minimum(L, L[-1] - L) / 26, 0, 1); e = e * e * (3 - 2 * e); y = [H(*map(float, p)) * (1 - k) + D * k if k < 1 else D for p, k in zip(c, e)]
        path[nm] = 1
        for i in range(len(c) - 1):
            a, b, d_, e_ = V(l[i][0], y[i], l[i][1]), V(l[i + 1][0], y[i + 1], l[i + 1][1]), V(r[i + 1][0], y[i + 1], r[i + 1][1]), V(r[i][0], y[i], r[i][1]); q = [a, b, d_, e_]
            if np.cross(q[1] - q[0], q[3] - q[0])[1] < 0: q = q[::-1]
            uv = [(p[0], p[2]) for p in q]; M.quad('asphalt', *[p + U * .03 for p in q], uv); solid.quad('concrete', *[p + U * .03 for p in q])
            if nm not in river_: M.quad('concrete', *[p - U * 1.0 for p in q[::-1]])
            for s0, s1, o in ((a, b, 1), (e_, d_, -1)):
                m = (s0 + s1) / 2; side = unit((a - e_)) * o; out = m + side * 1.0
                if inner.contains(Point(out[0], out[2])): continue
                solid.quad('concrete', s0, s1, s1 + U * 1.3, s0 + U * 1.3)
                if nm in river_: continue
                M.bar('concrete_pale', s0 - U * .5, s1 - U * .5, .4, 1.4); M.bar('steel', s0 + U * 1.05, s1 + U * 1.05, .07); M.bar('steel', s0 + U * .7, s1 + U * .7, .05); M.bar('steel', s0 + U * .2, s0 + U * 1.05, .07)
            if nm not in river_ and i % 4 == 2:
                m = (a + d_) / 2; gy = H(float(m[0]), float(m[2]))
                if m[1] - gy > 4 and not ROAD8.contains(Point(m[0], m[2])): M.cyl('concrete_pale', V(m[0], gy - 1, m[2]), .7, m[1] - gy, 12)
        if nm not in river_ and s['class'] not in ('service',):
            for i in range(0, len(c) - 1): m0, m1 = V(c[i][0], y[i] + .045, c[i][1]), V(c[i + 1][0], y[i + 1] + .045, c[i + 1][1]); d = unit(m1 - m0); n = np.cross(d, U) * .06; e = m0 + (m1 - m0) * .5; q = [m0 - n, e - n, e + n, m0 + n]; M.quad('line_white', *(q if np.cross(q[1] - q[0], q[3] - q[0])[1] > 0 else q[::-1]))
    M.save('city_bridges'); return hh

def railway():
    """The main line: ballast and rails, and the stone viaduct with its great arch over Dean Street."""
    M = Mesh(); T = [s for s in load('segment', WIDE) if s['subtype'] == 'rail' and s['class'] != 'light_rail']; zone = WIDE.union(AREA); br, gr = [], []
    for s in T:
        for k, g in spans(s): (br if k == 'bridge' else gr if k == 'ground' else []).append(g)
    hh, K = heights(br); D = .5
    def y_of(x, z, pts=None): return None
    P = np.array([k for k in hh]); Y = np.array([hh[tuple(k)] for k in P]); near = lambda x, z: float(Y[np.argmin((P[:, 0] - x) ** 2 + (P[:, 1] - z) ** 2)]) + D if len(P) else 20.
    deck = unary_union([g.buffer(3.6, cap_style='flat') for g in br]).buffer(1.2).buffer(-1.2).difference(box(-600, 90, -300, 470)).intersection(zone)
    for g in br:       # sleepers and rails on the viaduct
        if box(-600, 90, -300, 470).contains(g): continue
        c, l, r = ribbon(g, 1.5); y = [near(*p) for p in c]
        for i in range(len(c) - 1): [M.bar('steel', V(q[i][0], y[i] + .16, q[i][1]), V(q[i + 1][0], y[i + 1] + .16, q[i + 1][1]), .09, .14) for q in (l, r)]
    for p in polys(deck):
        for cc in polys(p) and [box(i, j, i + 8, j + 8) for i in range(int(p.bounds[0]) - 8, int(p.bounds[2]) + 8, 8) for j in range(int(p.bounds[1]) - 8, int(p.bounds[3]) + 8, 8)]:
            for q in polys(p.intersection(cc)): M.flat('ground', q.exterior.coords, near); M.flat('sandstone_old', q.exterior.coords, lambda x, z: near(x, z) - 1.6, False)
        for r in (p.exterior, *p.interiors):
            L = r.length; s = 0.; cuts = [0.]
            c = ccw(list(r.coords)); c = c if r is p.exterior else c[::-1]; r = LineString(c + [c[0]] if c[0] != c[-1] else c)
            while s < L - 6:      # piers keep clear of the streets
                s += 11.
                while s < L and ROAD12.contains(Point(r.interpolate(min(s, L)))): s += 1.
                cuts.append(min(s, L))
            if cuts[-1] < L: cuts.append(L)
            for a, b in zip(cuts, cuts[1:]):
                if b - a < .5: continue
                A, B = r.interpolate(a), r.interpolate(b); F = Face(M, (A.x, A.y), (B.x, B.y), 0.); y = near((A.x + B.x) / 2, (A.y + B.y) / 2); g = min(H(A.x, A.y), H(B.x, B.y)) - .5; w = F.w
                if w < .5: continue
                F.box('sandstone_old', -.05, y - .1, w + .05, y + 1.2, -.45, .1, skip=''); F.box('sandstone_old', -.05, y - .25, w + .05, y, 0, .3, skip='')
                if w < 6 or y - g < 5.5: F.rect('sandstone_old', 0, g, w, y); continue
                pr = 1.1; rad = (w - 2 * pr) / 2; crown = y - 1.0
                if crown - rad > g + 1.5: F.rect('sandstone_old', 0, g, pr, crown); F.rect('sandstone_old', w - pr, g, w, crown); F.rect('sandstone_old', 0, crown, w, y); arch_fill(F, 'sandstone_old', pr, w - pr, g, crown, 0, 3.4, k=16)
                else: F.rect('sandstone_old', 0, g, pr, y); F.rect('sandstone_old', w - pr, g, w, y); F.box('sandstone_old', pr, crown - .9, w - pr, y, -1, 0, skip='')
                M.box('sandstone_old', F.at(0, (g + y) / 2, -1.8), (2.0, y - g, 3.6), F.R)
    for g in gr:
        g = g.intersection(WIDE.union(AREA))
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type != 'LineString' or q.length < 3 or SHED.contains(q.centroid): continue
            c, l, r = ribbon(q, 1.5); _, L2, R2 = ribbon(q, 4.2); f = lambda p, e: V(p[0], H(*map(float, p)) + e, p[1])
            for i in range(len(c) - 1): v = [f(L2[i], .28), f(L2[i + 1], .28), f(R2[i + 1], .28), f(R2[i], .28)]; v = v if np.cross(v[1] - v[0], v[3] - v[0])[1] > 0 else v[::-1]; M.quad('ground', *v); [M.bar('steel', f(z[i], .42), f(z[i + 1], .42), .09, .14) for z in (l, r)]
    M.save('railway')

def furniture(solid):
    """Lamp posts, bollards, benches, metro signs and street trees."""
    M = Mesh(); rnd = random.Random(8); inst = []; done = shapely.STRtree([]); pts = []; tr = shapely.STRtree(polys(BUILT_)); near_b = tr.geometries; B = lambda q: q.distance(near_b[tr.nearest(q)])
    ways, tight = driven()
    def free(x, z, r=.8): q = Point(x, z); return not ways.dwithin(q, 1.9) and not tight.dwithin(q, 4.1) and math.dist((x, z), (-741, -478)) > 30 and math.dist((x, z), (-792, -919)) > 9 and CIN.contains(q) and not ROAD8.contains(q) and B(q) > r and not any((x - a) ** 2 + (z - b) ** 2 < 170 for a, b in pts)
    for s, g, w in ground.roads():
        if s['class'] in ('service', 'motorway', 'living_street') or not CIN.intersects(g): continue
        for k, d in enumerate(np.arange(6, g.length, 17.)):
            p, q = np.array(g.interpolate(d).coords[0]), np.array(g.interpolate(min(d + 1, g.length)).coords[0]); t = unit(q - p); n = np.array([-t[1], t[0]]) * (1 if k % 2 else -1); e = p + n * (w / 2 + .9)
            if free(*e): pts.append(tuple(e)); post(M, e, -n); solid.cyl('concrete', V(e[0], H(*map(float, e)), e[1]), .14, 3, 5)
    walk = [s['g'] for s in seg if s['class'] == 'pedestrian' and s['g'].length > 25 and s['name'] and 'Arcade' not in s['name'] and 'Alley' not in s['name']]
    for g in walk:
        if g.geom_type != 'LineString': continue
        for k, d in enumerate(np.arange(8, g.length, 15.)):
            p, q = np.array(g.interpolate(d).coords[0]), np.array(g.interpolate(min(d + 1, g.length)).coords[0]); t = unit(q - p); n = np.array([-t[1], t[0]]) * (1 if k % 2 else -1); e = p + n * 3.0
            if not free(*e): continue
            pts.append(tuple(e)); y = H(*map(float, e)) + .1
            if k % 3 == 1: M.box('timber', V(e[0], y + .46, e[1]), (.55, .09, 1.9), [V(n[0], 0, n[1]), U, V(t[0], 0, t[1])]); M.box('concrete_pale', V(e[0], y + .2, e[1]), (.45, .42, 1.5), [V(n[0], 0, n[1]), U, V(t[0], 0, t[1])]); solid.box('concrete', V(e[0], y + .3, e[1]), (.6, .7, 1.9), [V(n[0], 0, n[1]), U, V(t[0], 0, t[1])])
            else: post(M, e, -n, 6.)
    green = pickle.load(open(f'{HERE}/data/surfaces_ground_centre.pkl', 'rb'))['green']
    for r in load('land', WIDE):
        g = r['g'].centroid
        if r['class'] == 'tree' and free(g.x, g.y, 2.5): pts.append((g.x, g.y)); inst.append((g.x, g.y))
    for _ in range(6000):
        x, z = rnd.uniform(-1430, 140), rnd.uniform(-1110, 460)
        if len(inst) < 330 and green.contains(Point(x, z)) and not AREA.contains(Point(x, z)) and B(Point(x, z)) > 5 and all((x - a) ** 2 + (z - b) ** 2 > 90 for a, b in inst): inst.append((x, z))
    for x, z in ((-948, 27),):      # Metro
        y = H(float(x), float(z)); M.box('alu_dark', V(x, y + 1.6, z), (.35, 3.2, .35)); M.box('paint_yellow', V(x, y + 4.0, z), (1.7, 1.7, 1.7)); [sign('M', V(x, y + 4.0, z) + n * .87, n, 1.5, 'black') for n in (V(0, 0, 1), V(0, 0, -1), V(1, 0, 0), V(-1, 0, 0))]; solid.box('concrete', V(x, y + 1.5, z), (.4, 3, .4))
    json.dump([[round(float(a), 1), round(float(b), 1)] for a, b in pts + inst], open(f'{HERE}/data/posts.json', 'w')); M.save('city_street'); return [dict(model=f'prop_tree_{"abc"[i % 3]}', at=[round(x, 2), round(H(float(x), float(z)) + .05, 2), round(z, 2)], turn=round(rnd.random() * 6.28, 2), scale=round(rnd.uniform(.95, 1.5), 2)) for i, (x, z) in enumerate(inst)]

def post(M, e, n, h=8.):
    if STONE.contains(Point(*e)) and Point(*e).distance(Point(-1010, 55)) > 90: import centre_photos; centre_photos.lantern_post(M, V(e[0], H(*map(float, e)) + .1, e[1])); return
    p = V(e[0], H(*map(float, e)) + .1, e[1]); t = V(n[0], 0, n[1]); M.tube('gloss_black', [p, p + U * h], [.1, .06], 6, False); M.bar('gloss_black', p + U * h, p + U * (h + .1) + t * 1.4, .07); c = p + U * (h + .1) + t * 1.6; M.box('gloss_black', c, (.75, .1, .32), [t, U, np.cross(t, U)]); M.box('lamp', c - U * .07, (.6, .04, .24), [t, U, np.cross(t, U)]); lamp(c - U * .12, '#ffe6c4', 6, 20, angle=68)

def buildings(P, under, tree, region, solid):
    G = collections.defaultdict(Mesh); far = Mesh(); n = m = 0
    for k, (b, p) in enumerate(P):
        c = p.centroid
        if p.area < 16 or river.contains(c) or AREA.contains(c) and (not west(c) or b['name'] in HERO or b['id'][:5] in HERO_ID): continue
        seed = zlib.crc32(b['id'].encode()); rnd = random.Random(seed); name, f = pick(b, p, rnd); f = int(max(1, min(f, 27)))
        if not WIDE.contains(c) and not AREA.contains(c):
            if p.area > 45: bld(far, p.buffer(0), name, f, seed, lite=True); m += 1
            continue
        if b['id'][:5] in cl.SKIP: continue
        q = p.buffer(0).difference(under) if under.intersects(p) else p.buffer(0); oth = [P[i][1] for i in tree.query(p.buffer(1)) if i != k and P[i][1].area > 16]
        if ROADW.intersects(q) and q.intersection(ROADW).area > .5: q = q.difference(ROAD12)
        for piece in polys(q):
            if piece.area < 16: continue
            try: bld(G[f"{'west' if c.x < -900 else 'mid' if c.x < -540 else 'east'}_{'north' if c.y < -560 else 'centre' if c.y < -150 else 'south'}"], piece, name, f, seed, unary_union(oth) if oth else None, True, solid=solid, stately=grey if STONE.contains(c) else None); n += 1
            except Exception as e: print('skipped', b['id'][:6], b['name'], type(e).__name__, e)
    print(n, 'city buildings', m, 'beyond')
    for k, v in G.items(): v.save('centre_' + k, 90)
    # Country beyond the map, at its real height.
    land = region.difference(WIDE).difference(AREA).difference(river)
    for i in range(-1745, 1345, 40):
        for j in range(-1395, 1045, 40):
            c = box(i, j, i + 40, j + 40)
            for q in polys(c.intersection(land)) if land.intersects(c) else []: far.flat('ground', q.exterior.coords, H, True, [r.coords for r in q.interiors])
    far.save('skyline', 500, False)

def main(part):
    global ROADW, ROAD8, ROAD12, BUILT_, SHED, CIN
    ground.seg = load('segment', ALL); ROADW = unary_union([g.buffer(w / 2) for _, g, w in ground.roads()]); ROAD8, ROAD12 = ROADW.buffer(.6), ROADW.buffer(1.2); [shapely.prepare(q) for q in (ROADW, ROAD8, ROAD12)]; CIN = box(-1300, -1050, -200, 330).difference(AREA)
    region = box(-1745, -1395, 1345, 1045); B = load('building', region); P = [(b, p) for b in B for p in polys(b['g'])]; under = unary_union([g.buffer(w / 2 + 2.5) for _, g, w in ground.roads(('covered',))]); BUILT_ = unary_union([p.buffer(0) for _, p in P if WIDE.intersects(p)]); shapely.prepare(BUILT_); tree = shapely.STRtree([p for _, p in P])
    SHED = Polygon(max((p for b, p in P if b['id'][:5] == 'fc66a'), key=lambda p: p.area).exterior)
    solid = Mesh()
    if part == 'buildings': buildings(P, under, tree, region, solid); solid.save('solid_centre', 90, False); return
    bridges(solid); railway(); trees = furniture(solid); cl.build({b['id'][:5]: p for b, p in P if WIDE.contains(p.centroid)}, solid); solid.save('solid_places', 90, False)
    json.dump([SIGNS, LAMPS], open(f'{HERE}/data/centre_extra.json', 'w')); json.dump(trees, open(f'{HERE}/data/centre_inst.json', 'w')); print(len(trees), 'trees', len(LAMPS), 'lamps', len(SIGNS), 'signs')
if __name__ == '__main__': main(sys.argv[1])       # 'buildings' or 'places'
