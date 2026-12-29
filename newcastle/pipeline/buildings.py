"""Step 5: every building from its real footprint: height, storeys, facade by district and era, roof.

Height comes from, in order: a published figure (KNOWN), the OSM height tag, OSM storeys, Overture's
machine-learned height (which reads low, so it's scaled), then what's usual for that kind of building.
"""
import json, math, pickle, collections, hashlib
import pyarrow.parquet as pq
import shapely
from shapely.ops import unary_union
from shapely import STRtree
import mapbox_earcut as earcut
from PIL import Image, ImageDraw, ImageFont
from common import *
import lidar
from chunkio import *

H = np.load(WORK / 'H.npy'); NYY, NXX = H.shape
def hat(x, y):
    u = np.clip((np.asarray(x, float) - X0) / CELL, 0, NXX - 1.001); v = np.clip((np.asarray(y, float) - Y0) / CELL, 0, NYY - 1.001)
    i, j = u.astype(int), v.astype(int); u, v = u - i, v - j
    return (H[j, i] * (1 - u) + H[j, i + 1] * u) * (1 - v) + (H[j + 1, i] * (1 - u) + H[j + 1, i + 1] * u) * v
TILES = json.load(open(OUT.parent / 'textures' / 'facade.json')); T = {t['name']: i for i, t in enumerate(TILES)}

# What each kind of building is made of: ground floor tiles, main floors, top floor, blank walls, typical floor height, roof.
STYLE = dict(
    georgian=dict(shop=['shopOld', 'shopOldB'], gf=['rusticated', 'rusticated', 'rusticated', 'stoneDoor'], up=['georgian', 'georgianB', 'pilaster'], top='georgianTop', blank='blankStone', gh=4.4, fh=3.7, roof='mansard', cornice=1, n=4),
    venetian=dict(shop=['shopOldB', 'pub'], gf=['rusticated', 'stoneDoor'], up=['venetian', 'pilaster'], top='georgianTop', blank='blankStone', gh=4.4, fh=3.7, roof='mansard', cornice=1, n=4),
    victorian=dict(shop=['shopOldB', 'shopOld', 'pub'], gf=['victorian', 'victorian', 'shutter'], up=['victorian'], top='victorian', blank='blankBrick', gh=4.0, fh=3.4, roof='pitched', cornice=.6, n=3),
    interwar=dict(shop=['shopNew', 'shopOldB'], gf=['stoneDoor', 'rusticated', 'lobby'], up=['interwar'], top='interwar', blank='blankStone', gh=4.6, fh=3.7, roof='flat', cornice=.7, n=5),
    sixties=dict(shop=['shopNew'], gf=['lobby', 'ribbon', 'ribbon'], up=['ribbon'], top='ribbon', blank='blankPanel', gh=4.0, fh=3.4, roof='flat', cornice=0, n=4),
    glass=dict(shop=['shopNew', 'lobby'], gf=['lobby'], up=['curtain'], top='curtain', blank='blankPanel', gh=4.4, fh=3.7, roof='flat', cornice=0, n=6),
    flats=dict(shop=['shopNew'], gf=['lobby', 'flatsBrick'], up=['flatsBrick'], top='flatsBrick', blank='blankBrick', gh=3.6, fh=3.0, roof='flat', cornice=0, n=5),
    cladding=dict(shop=['shopNew'], gf=['lobby', 'cladding'], up=['cladding'], top='cladding', blank='blankPanel', gh=3.8, fh=3.1, roof='flat', cornice=0, n=5),
    council=dict(shop=['shopNew'], gf=['councilFlat'], up=['councilFlat'], top='councilFlat', blank='blankBrick', gh=2.75, fh=2.75, roof='pitched', cornice=0, n=3),
    warehouse=dict(shop=['shopOld', 'shopNew'], gf=['warehouse', 'shutter'], up=['warehouse'], top='warehouse', blank='blankBrick', gh=4.0, fh=3.5, roof='pitched', cornice=.5, n=5),
    terrace=dict(shop=['shopOldB'], gf=['house'], up=['terrace'], top='terrace', blank='blankBrick', gh=2.9, fh=2.9, roof='pitched', cornice=0, n=2),
    shed=dict(shop=['shopNew'], gf=['blankPanel', 'shutter'], up=['blankPanel'], top='blankPanel', blank='blankPanel', gh=4, fh=3.5, roof='metal', cornice=0, n=2),
    carpark=dict(shop=['shopNew'], gf=['carPark'], up=['carPark'], top='carPark', blank='blankPanel', gh=2.9, fh=2.9, roof='flat', cornice=0, n=6),
    mall=dict(shop=['shopNew'], gf=['shopNew', 'lobby'], up=['blankBrick'], top='blankBrick', blank='blankBrick', gh=4.4, fh=3.6, roof='flat', cornice=0, n=4),
    church=dict(shop=['shopOld'], gf=['blankStone'], up=['blankStone'], top='blankStone', blank='blankStone', gh=4, fh=4, roof='steep', cornice=0, n=2),
    stone=dict(shop=['shopOld'], gf=['blankStone', 'stoneDoor'], up=['pilaster', 'georgianB'], top='georgianTop', blank='blankStone', gh=4.4, fh=4, roof='flat', cornice=1, n=3))
# name fragment: (height to the eaves, style, landmark?)  Published heights where there are any, else counted storeys.
KNOWN = {'Hadrians Tower': (82, 'glass'), '55 Degrees North': (39, 'sixties'), 'City Library': (24, 'glass'), 'BALTIC Centre': (42, 'warehouse'), 'Baltic Quay Res': (10, 'carpark'), 'Baltic Quay': (40, 'flats'),
    'Hilton Newcastle': (33, 'cladding'), 'Malmaison': (24, 'interwar'), 'Crowne Plaza': (28, 'cladding'), 'Sandman': (30, 'sixties'), 'Fenwick': (23, 'interwar'), 'Marks & Spencer': (20, 'interwar'), 'Monument Mall': (22, 'georgian'),
    'Eldon Square Shopping': (15, 'mall'), 'Eldon Square Car Park': (24, 'carpark'), 'Eldon Garden': (20, 'mall'), 'Eldon Square MSCP': (22, 'carpark'), 'The Gate': (24, 'glass'), 'Central Exchange': (20, 'georgian'), 'Laing Art': (14, 'stone'),
    'Moot Hall': (13, 'stone'), 'The Guildhall': (13, 'stone'), 'Great North Museum': (13, 'stone'), 'Discovery Museum': (18, 'victorian'), 'O2 City Hall': (15, 'interwar'), 'Utilita': (17, 'shed'), 'Centre for Life': (16, 'cladding'),
    'Newcastle University Business': (45, 'glass'), 'Lit & Phil': (13, 'stone'), 'Assembly Rooms': (13, 'stone'), 'New Victoria Wing': (24, 'cladding'), 'Leazes Wing': (22, 'sixties'), 'Sport Central': (18, 'glass'), 'Trevelyan': (16, 'flats'),
    'Newcastle City Centre Police': (18, 'cladding'), 'Armstrong Building': (18, 'victorian'), 'William Leech': (16, 'sixties'), 'The View': (60, 'cladding'), 'Manors Car Park': (14, 'carpark'), "St Ann's Car Park": (14, 'carpark'), 'Law Courts': (20, 'stone'),
    'TJ Hughes': (19, 'interwar'), 'Newcastle Central Telephone': (24, 'sixties'), 'Philip Robinson': (17, 'warehouse'), 'Tyneside Cinema': (17, 'interwar')}
# Modelled by hand in the game instead.
HAND = {'r2364042': 'civic', 'w132648895': 'haymarket', 'w142322455': 'grainger', 'w145633296': 'cathedral', 'w91964592': 'blackgate', 'w91964590': 'keep', 'w36971484': 'glasshouse', 'w28872801': 'station', 'r1698564': 'stadium', 'w1460548300': 'spire', 'w142322456': 'theatre'}

def zone(x, y):
    p = shapely.Point(x, y)
    if GRAINGER.contains(p): return 'grainger'
    if y < -430 and x > 130 and y > -720: return 'quay'
    if y < -560 and x > 100 or y < -760 and x > -150: return 'gateshead'
    if x > 420: return 'east'
    if y > 420: return 'uni'
    return 'centre' if x > -420 else 'west'
GRAINGER = shapely.Polygon([(-345, -215), (-250, -140), (-60, 40), (60, 25), (130, -20), (215, -180), (250, -330), (190, -430), (60, -470), (-130, -490), (-330, -440)])

def rnd(s): return np.random.default_rng(int(hashlib.md5(str(s).encode()).hexdigest()[:8], 16))

def choose(b, r):
    """A style for a building nobody has told us about."""
    c, z, a, t = b['class'], zone(*b['c']), b['g'].area, b['tags']
    hh = b['mlh'] or 0; m = t.get('building:material')
    if c in ('church', 'cathedral', 'temple', 'chapel'): return 'church'
    if c == 'parking': return 'carpark'
    if c in ('garages', 'garage', 'shed', 'hut', 'industrial', 'service', 'greenhouse', 'stable'): return 'shed' if a > 60 else 'victorian'
    if c in ('house', 'terrace', 'semidetached_house', 'detached'): return 'terrace'
    if t.get('height') and float(t['height'].split()[0]) > 30: return 'cladding' if c in ('residential', 'apartments', 'dormitory') else 'glass'
    if c in ('apartments', 'dormitory', 'residential'):
        if z == 'grainger': return 'georgian'
        if z == 'quay': return r.choice(['warehouse', 'flats', 'flats'])
        if a < 140: return 'terrace'
        return r.choice(['flats', 'cladding', 'council', 'flats'] if z != 'east' else ['council', 'flats', 'council'])
    if c in ('university', 'college', 'school', 'hospital'): return r.choice(['sixties', 'victorian', 'cladding', 'sixties', 'glass'] if a > 500 else ['victorian', 'sixties'])
    if z == 'grainger': return r.choice(['georgian'] * 6 + ['venetian'] * 3 + ['interwar'])
    if z == 'quay': return r.choice(['venetian', 'warehouse', 'warehouse', 'georgian', 'glass'] if a < 1500 else ['glass', 'cladding'])
    if z == 'gateshead': return r.choice(['victorian', 'shed', 'warehouse', 'flats']) if a < 1200 else 'shed'
    if z == 'west': return r.choice(['victorian', 'warehouse', 'victorian', 'sixties'])
    if a > 2500: return r.choice(['sixties', 'glass', 'interwar'])
    return r.choice(['victorian', 'victorian', 'interwar', 'sixties', 'venetian'] if z == 'centre' else ['victorian', 'council', 'warehouse'])

NAMES = dict(food=['TYNESIDE COFFEE', 'THE CORNER CAFE', 'BREAD & BUTTER', 'NOODLE HOUSE', 'THE OLD BAKEHOUSE', 'CURRY LEAF', 'PIZZA OVEN', 'BURGER YARD', 'THE TEA ROOM', 'FISH & CHIPS', 'SUSHI COUNTER', 'STOTTIE BAR', 'TAPAS & CO', 'THE GRIDDLE', 'PANCAKE KITCHEN', 'GELATO'],
    drink=['THE FLEECE', 'THE BLACK BULL', "THE KEELMAN'S REST", 'THE RAILWAY TAP', 'THE WHITE HART', 'VAULTS', 'THE CROWN & ANCHOR', 'COCKTAIL ROOMS'],
    shop=['NORTHERN SHOES', 'BOOKS', 'THE GIFT SHOP', 'MENSWEAR', 'RECORDS', 'HOMEWARE', 'JEWELLERS', 'PHONE REPAIRS', 'OUTDOOR & SKI', 'FASHION', 'TOYS & GAMES', 'OPTICIAN', 'PHARMACY', 'FLOWERS', 'VINTAGE', 'CYCLES'],
    office=['HAIR STUDIO', 'NAILS & BEAUTY', 'BARBERS', 'ESTATE AGENTS', 'TRAVEL', 'BANK', 'SOLICITORS', 'DRY CLEANING'])
ALLN = [n for l in NAMES.values() for n in l]
SIGN = [('#1d2f28', '#e9dfc2'), ('#331a1d', '#efe3c8'), ('#1a2233', '#d8b35a'), ('#24272a', '#f2f2ee'), ('#e8e2d3', '#23282c'), ('#6b1f22', '#f4ead4'), ('#24444f', '#f0ead8'), ('#3a3327', '#e6cf96')]
def signs():
    im = Image.new('RGB', (1024, 64 * 48)); d = ImageDraw.Draw(im)
    import glob
    ff = [f for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', str(ROOT.parent / 'public/fonts/BebasNeue-Regular.ttf')) if Path(f).exists()]
    for i, n in enumerate(ALLN):
        x, y = (i % 2) * 512, (i // 2) * 128; bg, fg = SIGN[(i * 5) % len(SIGN)]; d.rectangle([x, y, x + 511, y + 127], fill=bg)
        s = 70
        while True:
            f = ImageFont.truetype(ff[i % len(ff)], s)
            if d.textlength(n, font=f) < 460: break
            s -= 2
        d.text((x + 256, y + 64), n, fill=fg, font=f, anchor='mm')
    im.save(OUT.parent / 'textures' / 'signs.webp', quality=88)

def ring_pts(g):
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type == 'Polygon':
            for k, r in enumerate((p.exterior, *p.interiors)):
                c = np.array(r.coords)[:-1]
                if len(c) > 2:
                    a = shapely.Polygon(c).exterior.is_ccw
                    yield (c if a == (k == 0) else c[::-1])      # solid always on the left

def main():
    signs()
    gd = pickle.load(open(WORK / 'polys.pkl', 'rb')); passage = gd['passage']; streets = unary_union([gd['car'], gd['ped']]).buffer(0); shapely.prepare(streets)
    tags = json.loads((RAW / 'osm-tags.json').read_text())
    area = shapely.box(X0 + 1, Y0 + 1, X1 - 1, Y1 - 1)
    river = pickle.load(open(WORK / 'ground.pkl', 'rb'))['river']; shapely.prepare(river)
    road = unary_union([gd['car']]).difference(lidar.OVER).buffer(.6); shapely.prepare(road)
    B = []
    parts = pq.read_table(RAW / 'overture-building_part.parquet').to_pylist()
    for r in pq.read_table(RAW / 'overture-building.parquet').to_pylist() + [dict(p, part=1, **{'class': None}) for p in parts]:
        g = shapely.from_wkb(r['geometry']); g = shapely.transform(g, lambda c: np.column_stack(to_local(c[:, 0], c[:, 1])))
        if g.geom_type not in ('Polygon', 'MultiPolygon'): continue
        g = g.buffer(0).simplify(.12)
        if not area.contains(g) or g.area < 9: continue
        w = (r['sources'][0]['record_id'] or '').split('@')[0]; t = tags.get(w, {})
        # Trim what laps on to a street or the side of a bridge, unless the road is known to pass beneath the building.
        if w not in HAND and not passage.intersects(g):
            for z_ in (lidar.OVER, road):
                if z_ is road or g.intersection(z_).area < .4 * g.area:
                    if g.intersection(z_).area > .3: q_ = g.difference(z_); g = max(getattr(q_, 'geoms', [q_]), key=lambda k: k.area) if q_.area > 9 else g
        if r['class'] == 'roof' or t.get('building') == 'roof': kind = 'canopy'
        else: kind = 'building'
        if t.get('location') == 'underground' or (t.get('layer') or '0').startswith('-'): continue
        if river.intersection(g).area > .6 * g.area: continue      # fenders and bridge guards mapped as buildings
        B.append(dict(id=w or r['id'], name=(r['names'] or {}).get('primary') or '', g=g, mlh=r['height'], tags=t, kind=kind, c=(g.representative_point().x, g.representative_point().y), n=r['num_floors'], part=r.get('part'), **{'class': r['class']}))
    # Parts replace nothing; keep one only where it stands above its building.
    tree = STRtree([b['g'] for b in B]); 
    # Nothing generic inside a landmark's own footprint.
    hu = unary_union([b['g'] for b in B if b['id'] in HAND]); shapely.prepare(hu); B = [b for b in B if b['id'] in HAND or b['g'].intersection(hu).area < .5 * b['g'].area]; tree = STRtree([b['g'] for b in B])
    hand = {}; capped = []
    for b in B:
        r = rnd(b['id']); b['r'] = r
        if b['id'] in HAND: hand[HAND[b['id']]] = b; b['kind'] = 'hand'; b['top'] = 12; b['style'] = 'stone'; continue
        k = next((v for n, v in KNOWN.items() if b['name'].startswith(n)), None)
        b['style'] = k[1] if k else choose(b, r); s = STYLE[b['style']]
        th = b['tags'].get('height'); lv = b['tags'].get('building:levels')
        try: th = float(th.split()[0]) if th else None
        except ValueError: th = None
        try: lv = float(lv.split(';')[0]) if lv else b['n']
        except ValueError: lv = None
        z = zone(*b['c'])
        if k: h = k[0]; src = 'published'
        elif th: h = th; src = 'osm height'
        elif lv: h = s['gh'] + max(0, lv - 1) * s['fh']; src = 'osm levels'
        elif b['mlh']:
            h = b['mlh'] * 1.22; src = 'overture ml'
            if z == 'grainger': h = max(h, 14.0 + r.random() * 3)
            if b['g'].area < 40: h = min(h, 5)
            h = max(h, 2.6)
        else:
            n = s['n'] + (r.integers(-1, 2) if s['n'] > 2 else 0); a = b['g'].area
            if a < 45: n = 1
            elif a < 110 and b['style'] not in ('georgian', 'venetian', 'terrace'): n = min(n, 2)
            h = s['gh'] + (n - 1) * s['fh']; src = 'typical'
        b['h'], b['src'] = float(h), src; b['rise'] = None; q = lidar.roof(b['g']) if b['kind'] == 'building' and not b['part'] else None
        # The survey wins, unless it plainly shows an older, lower building than the one mapped since.
        if q and not (src in ('published', 'osm height', 'osm levels') and q['top'] - q['ground'] < .55 * h):
            b['flat'] = q['flat'] > .55 or b['g'].area > 2600; b['src'] = 'lidar'; w = 4 * b['g'].area / b['g'].length
            if b['flat']: b['main'] = q['p25'] if q['p75'] - q['p25'] > 3 else q['mid']
            else: b['main'] = max(q['ground'] + 2.4, min(q['p10'] - .4, q['top'] - .8)); b['rise'] = float(np.clip(q['top'] - b['main'], .8, max(1.5, w * .6))); b['main'] = max(b['main'], q['top'] - b['rise'])
            if b['g'].area > 260: b['up'] = lidar.upper(b['g'], b['main'] + (b['rise'] or 0))
        q = np.concatenate(list(ring_pts(b['g']))); hz = hat(q[:, 0], q[:, 1]); b['lo'], b['hi'] = hz.min(), hz.max()
        b['ref'] = min(b['hi'], b['lo'] + 3.6); b['top'] = b['ref'] + b['h']
        if 'main' in b: b['h'] = max(2.4, b['main'] - b['ref']); b['top'] = b['ref'] + b['h']
        st = b['tags'].get('min_height'); lid = lidar.ceiling(b['g'])
        under = b['g'].intersection(lidar.OVER).area / b['g'].area if lid is not None else 0
        if under < .4: lid = None
        if lid is not None and b['top'] + (b['rise'] or 0) > lid and lid > b['ref'] - 1: b['rise'] = None; b['flat'] = True; b['top'] = max(lid - 1, b['ref'] + 1.5); b['h'] = b['top'] - b['ref']; b['up'] = [u for u in b.get('up', []) if not shapely.intersects(u[0], lidar.OVER)]; capped.append(b['name'] or b['id'])
        if b['kind'] == 'canopy': b['h'] = max(3.2, min(b['h'], 6)); b['top'] = b['ref'] + b['h']
    print(len(capped), 'kept below a bridge', capped[:12])
    # Towers and upper storeys set back on a lower block.
    for b in list(B):
        for k, (p, z) in enumerate(b.get('up', [])):
            B.append(dict(b, id=f"{b['id']}+{k}", g=p, h=z - b['top'], ref=b['top'], top=z, rise=None, flat=True, up=[], part=None, over=True, r=rnd(b['id'] + str(k))))
    # Shopfronts where there really are shops, bars and cafes.
    PL = []
    for p in pq.read_table(RAW / 'overture-place.parquet').to_pylist():
        if p['confidence'] < .4: continue
        h = ' '.join((p['taxonomy'] or {}).get('hierarchy') or []) + ' ' + (p['basic_category'] or '')
        k = 'drink' if any(w in h for w in ('bar', 'pub', 'brewery', 'nightlife')) else 'food' if any(w in h for w in ('food', 'restaurant', 'cafe', 'coffee')) else 'shop' if any(w in h for w in ('shopping', 'store', 'retail')) else 'office' if any(w in h for w in ('beauty', 'hair', 'bank', 'real_estate', 'travel')) else None
        if k: x, y = to_local(*shapely.from_wkb(p['geometry']).coords[0]); PL.append((float(x[0]), float(y[0]), k))
    PLT = STRtree([shapely.Point(x, y) for x, y, _ in PL])

    V = collections.defaultdict(lambda: ([], [], [], [], [], [])); SG = collections.defaultdict(lambda: ([], [], [], []))
    def put(key, xyz, n, uv, layer, tint, seed, tri):
        P, N, U, L, C, I = V[key]; base = sum(map(len, P)); m = len(xyz)
        P.append(np.asarray(xyz, float)); N.append(np.asarray(n, float) if np.ndim(n) == 2 else np.tile(n, (m, 1))); U.append(np.asarray(uv, float))
        L.append(np.tile([layer, seed], (m, 1))); C.append(np.tile(tint, (m, 1))); I.append(np.asarray(tri).reshape(-1, 3) + base)
    QT = np.array([[0, 1, 2], [0, 2, 3]])
    def wall(key, a, b, z0a, z0b, z1, n, layer, u0, u1, v0a, v0b, v1, tint, seed):
        put(key, [[*a, z0a], [*b, z0b], [*b, z1], [*a, z1]], [*n, 0.0], [[u0, v0a], [u1, v0b], [u1, v1], [u0, v1]], layer, tint, seed, QT)
    def slab(key, a, b, z0, z1, n, out, layer, tint, seed, e=0.0):
        """A ledge standing out from a wall: front, top and underside."""
        d = (b - a) / max(np.hypot(*(b - a)), 1e-6); a2, b2 = a - d * e, b + d * e; o = n * out; L = np.hypot(*(b2 - a2)); w = TILES[layer]['w']
        put(key, [[*(a2 + o), z0], [*(b2 + o), z0], [*(b2 + o), z1], [*(a2 + o), z1]], [*n, 0.0], [[0, 0], [L / w, 0], [L / w, .1], [0, .1]], layer, tint, seed, QT)
        put(key, [[*(a2 + o), z1], [*(b2 + o), z1], [*b2, z1], [*a2, z1]], [0, 0, 1.0], [[0, 0], [L / w, 0], [L / w, .1], [0, .1]], layer, tint, seed, QT)
        put(key, [[*a2, z0], [*b2, z0], [*(b2 + o), z0], [*(a2 + o), z0]], [0, 0, -1.0], [[0, 0], [L / w, 0], [L / w, .1], [0, .1]], layer, tint * .7, seed, QT)
        for q, s in ((a2, -1), (b2, 1)):
            f = [[*q, z0], [*(q + o), z0], [*(q + o), z1], [*q, z1]]; put(key, f if s < 0 else f[::-1], [*(d * s), 0.0], [[0, 0], [.1, 0], [.1, .1], [0, .1]], layer, tint, seed, QT)
    def flat_poly(key, p, z, layer, tint, seed, zf=None):
        """A roof surface: flat, or with heights from zf, textured along its own slope."""
        rings = [np.array(r.coords)[:-1] for r in (p.exterior, *p.interiors)]; v = np.concatenate(rings)
        t = earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype(np.uint32)).reshape(-1, 3)
        if not len(t): return
        zz = np.full(len(v), z) if zf is None else zf(v); w, h = TILES[layer]['w'], TILES[layer]['h']
        q = np.column_stack([v, zz])[t]                         # (tri, 3, 3)
        nn = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); f = nn[:, 2] < 0; q[f] = q[f][:, ::-1]; nn[f] *= -1
        ln = np.linalg.norm(nn, axis=1); ok = ln > 1e-6; q, nn = q[ok], nn[ok] / ln[ok][:, None]
        if not len(q): return
        gr = nn[:, :2]; m = np.hypot(*gr.T); up = np.where((m > .05)[:, None], -gr / np.maximum(m, 1e-6)[:, None], [0, 1]); al = np.column_stack([up[:, 1], -up[:, 0]])
        U = (q[..., :2] * al[:, None]).sum(-1) / w; W = (q[..., :2] * up[:, None]).sum(-1) / np.maximum(nn[:, 2], .3)[:, None] / h
        U -= np.floor(U.min(1))[:, None] - 1; W -= np.floor(W.min(1))[:, None] - 1
        put(key, q.reshape(-1, 3), np.repeat(nn, 3, 0), np.column_stack([U.ravel(), W.ravel()]), layer, tint, seed, np.arange(len(q) * 3))
    def boxy(key, c, d, w, l, z0, z1, layer, tint, seed):
        n = np.array([-d[1], d[0]]); q = [c + d * l / 2 + n * w / 2, c - d * l / 2 + n * w / 2, c - d * l / 2 - n * w / 2, c + d * l / 2 - n * w / 2]
        p = shapely.Polygon(q); q = [np.array(x) for x in shapely.geometry.polygon.orient(p).exterior.coords[:-1]]
        for a, b in zip(q, q[1:] + q[:1]):
            e = b - a; L = np.hypot(*e); wall(key, a, b, z0, z0, z1, np.array([e[1], -e[0]]) / L, layer, 0, L / TILES[layer]['w'], 0, 0, (z1 - z0) / TILES[layer]['h'], tint, seed)
        flat_poly(key, p, z1, T['felt'], tint, seed)

    stats = collections.Counter(); shops = 0; meta = []
    solids = [b for b in B if b['kind'] != 'canopy' and not b.get('over') and not (b['part'] and not (b['tags'].get('height') or b['n']))]; ST = STRtree([b['g'] for b in solids])
    for b in B:
        if b['kind'] == 'hand': continue
        r, s, g = b['r'], STYLE[b['style']], b['g']; key = (int((b['c'][0] - X0) // CHUNK), int((b['c'][1] - Y0) // CHUNK)); seed = int(r.integers(1, 255))
        base = np.array([1, 1, 1.0]) * (0.86 + .2 * r.random()); base *= 1 + (r.random(3) - .5) * [.09, .05, .08]
        if b['style'] in ('georgian', 'venetian', 'interwar', 'stone', 'church'): base *= [1, .985, .95 + .06 * r.random()]; base *= .84 + .22 * r.random()      # some cleaned, some still sooty
        tint = np.clip(base, .4, 1.25)
        if b['part']:     # only parts that rise above what they sit on
            if not (b['tags'].get('height') or b['n']): continue
        if b['kind'] == 'canopy':
            flat_poly(key, g if g.geom_type == 'Polygon' else g.geoms[0], b['top'], T['metal'], tint, seed)
            for a in ring_pts(g):
                for p, q in zip(a, np.roll(a, -1, 0)):
                    e = q - p; L = np.hypot(*e)
                    if L > .2: wall(key, p, q, b['top'] - .4, b['top'] - .4, b['top'], np.array([e[1], -e[0]]) / L, T['blankPanel'], 0, L / 3.6, 0, 0, .1, tint, seed)
                    z = hat(*p[:, None])[0]; boxy(key, np.array(p) * .97 + np.array(b['c']) * .03, np.array([1., 0]), .16, .16, z - .3, b['top'] - .3, T['metal'], tint, seed)
            stats['canopy'] += 1; continue
        stats[b['src']] += 1; meta.append(dict(id=b['id'], n=b['name'], h=round(b['h'], 1), src=b['src'], s=b['style']))
        ref, top, gh = b['ref'], b['top'], min(s['gh'], b['h']); nf = max(0, round((b['h'] - gh) / s['fh']))
        if nf == 0: gh = b['h']
        fh = (b['h'] - gh) / nf if nf else 0
        up = T[s['up'][int(r.integers(len(s['up'])))]]; topt = T[s['top']]; blank = T[s['blank']]
        gfs = [T[x] for x in s['gf']]; sfs = [T[x] for x in s['shop']]
        bodies = [(g, None)]
        if passage.intersects(g):
            inside = g.intersection(passage)
            if inside.area > 3 and b['h'] > 6: bodies = [(g.difference(passage), None), (inside, max(ref, float(np.max(hat(*np.array(inside.convex_hull.exterior.coords).T)))) + 4.7)]
            elif inside.area > 3: bodies = [(g.difference(passage), None)]
        if b.get('over'):      # a tower standing on its base: windows all the way up from the base's roof
            bodies = []; nf = max(1, round((top - ref) / s['fh'])); blk = TILES[blank]
            for c in ring_pts(g):
                for a, q in zip(c, np.roll(c, -1, 0)):
                    e = q - a; L = np.hypot(*e)
                    if L < .05: continue
                    n = np.array([e[1], -e[0]]) / L; t0 = blank if L < 1.7 else up; w0 = TILES[t0]['w']
                    wall(key, a, q, ref - .05, ref - .05, top, n, t0, 0, L / w0 if t0 == blank else max(1, round(L / w0)), 0, 0, (top - ref) / blk['h'] if t0 == blank else nf, tint, seed)
        for gg, lift in bodies:
            for c in ring_pts(gg):
                # Straighten: merge edges that carry on in the same direction.
                for a, q in zip(c, np.roll(c, -1, 0)):
                    e = q - a; L = np.hypot(*e)
                    if L < .05: continue
                    n = np.array([e[1], -e[0]]) / L; mid = (a + q) / 2
                    zlow = top + 1
                    pt = shapely.Point(mid + n * .35)
                    for j in ST.query(pt, predicate='intersects'):
                        o = solids[j]
                        if o is not b and (lift is None or not passage.contains(pt)): zlow = min(zlow, -o['top'])
                    party = zlow < top + 1
                    if party: 
                        other = -zlow
                        if other >= top - .3 or lift: continue
                        wall(key, a, q, other - 1.2, other - 1.2, top, n, blank, 0, L / TILES[blank]['w'], 0, 0, (top - other + 1.2) / TILES[blank]['h'], tint, seed); continue
                    za, zb = hat([a[0], q[0]], [a[1], q[1]])
                    if lift:
                        wall(key, a, q, lift, lift, top, n, blank, 0, L / TILES[blank]['w'], 0, 0, (top - lift) / TILES[blank]['h'], tint, seed); continue
                    front = shapely.dwithin(streets, shapely.Point(mid), 13)
                    # What's on the ground floor?
                    gt, kindp = None, None
                    if L > 3 and front:
                        near = PLT.query(shapely.LineString([a, q]).buffer(11)); ks = [PL[j][2] for j in near]
                        if ks and b['style'] not in ('terrace', 'council', 'church', 'carpark'):
                            kindp = collections.Counter(ks).most_common(1)[0][0]; gt = T['pub'] if kindp == 'drink' and 'pub' in s['shop'] else sfs[int(r.integers(len(sfs)))]
                    if gt is None: gt = gfs[int(r.integers(len(gfs)))] if (front or b['style'] in ('terrace', 'council', 'glass', 'flats', 'carpark', 'cladding')) else (gfs[0] if s['gf'][0] not in ('lobby', 'shopNew') else blank)
                    small = L < 1.7
                    # On a hill the ground floor steps down with the street, a few bays at a time.
                    t0 = blank if small else gt; w0 = TILES[t0]['w']; bl = TILES[blank]; nbT = max(1, round(L / w0)); segs = []
                    ns = 1 if small or (abs(za - zb) < .35 and ref - min(za, zb) < .4) else max(1, min(nbT, math.ceil(L / 8))); cut = [round(nbT * j / ns) for j in range(ns + 1)] if not small else [0, 1]; nn = 1 if small else nbT
                    for j in range(len(cut) - 1):
                        p0, p1 = a + e * cut[j] / nn, a + e * cut[j + 1] / nn; ga, gb = hat([p0[0], p1[0]], [p0[1], p1[1]]); fl = min(ref, max(ga, gb)) if not small else ref; tot = ref + gh - fl; rows = max(1, round(tot / gh)); g1 = tot / rows; l = np.hypot(*(p1 - p0)); m = cut[j + 1] - cut[j]
                        if min(ga, gb) < fl - .02: wall(key, p0, p1, ga - .5, gb - .5, fl, n, blank, 0, l / bl['w'], 0, 0, (fl - min(ga, gb) + .5) / bl['h'], tint * .92, seed)
                        wall(key, p0, p1, fl, fl, fl + g1, n, t0, 0, l / w0 if small else m, 0, 0, g1 / TILES[t0]['h'] if small or t0 == blank else 1, tint, seed)
                        if rows > 1: ut0 = blank if small else up; wall(key, p0, p1, fl + g1, fl + g1, ref + gh, n, ut0, 0, l / w0 if small else max(1, round(l / TILES[ut0]['w'])), 0, 0, rows - 1, tint, seed)
                        segs.append((p0, l, m, fl, g1))
                    if nf:
                        ut = blank if small or (not front and r.random() < .15) else up; w1 = TILES[ut]['w']; nb = max(1, round(L / w1)); u1 = L / w1 if ut == blank else nb
                        m = nf - 1 if (nf > 2 and topt != up and ut != blank) else nf
                        wall(key, a, q, ref + gh, ref + gh, ref + gh + m * fh, n, ut, 0, u1, 0, 0, m * fh / TILES[blank]['h'] if ut == blank else m, tint, seed)
                        if m < nf: wall(key, a, q, ref + gh + m * fh, ref + gh + m * fh, top, n, topt, 0, u1, 0, 0, 1, tint, seed)
                    # Real ledges on the classical fronts: string course over the shops, cornice at the top.
                    if s['cornice'] and L > 1.2:
                        k = s['cornice']
                        if nf: slab(key, a, q, ref + gh - .12, ref + gh + .14, n, .16 * k + .04, T['blankStone'], tint * 1.05, seed, .16 * k)
                        slab(key, a, q, top - .62, top - .3, n, .28 * k, T['blankStone'], tint * 1.04, seed, .28 * k); slab(key, a, q, top - .3, top, n, .5 * k, T['blankStone'], tint * 1.08, seed, .5 * k)
                    # Fascia signs.
                    if kindp and not small:
                        d = e / L; fy = {'shopOld': (3.25, 3.85), 'shopOldB': (3.25, 3.85), 'shopNew': (3.25, 3.95), 'pub': (3.3, 3.9)}.get(TILES[t0]['name'])
                        for a0, l, nb, fl, g1 in segs if fy else []:
                            bw = l / nb; zs = g1 / TILES[t0]['h']; k = 0
                            while k < nb:
                                span = min(nb - k, int(r.integers(1, 4))); ln = NAMES[PL[near[int(r.integers(len(near)))]][2]]; i = ALLN.index(ln[int(r.integers(len(ln)))])
                                cx = a0 + d * (k + span / 2) * bw; hh = (fy[1] - fy[0]) * zs; ww = min(span * bw - .5, hh * 5.2); p0, p1 = cx - d * ww / 2 + n * .19, cx + d * ww / 2 + n * .19
                                SP, SN, SU, SI = SG[key]; z0, z1 = fl + fy[0] * zs + .02, fl + fy[1] * zs - .02; bs = sum(map(len, SP)); x, y = (i % 2) * .5, (i // 2) * 128 / 3072
                                SP.append(np.array([[*p0, z0], [*p1, z0], [*p1, z1], [*p0, z1]])); SN.append(np.tile([*n, 0.0], (4, 1))); SU.append(np.array([[x, y + 128 / 3072], [x + .5, y + 128 / 3072], [x + .5, y], [x, y]])); SI.append(QT + bs); k += span; shops += 1
        # ---- roof
        rk = s['roof']; P = [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
        rs = b['tags'].get('roof:shape')
        if rs in ('gabled', 'hipped', 'pyramidal'): rk = 'pitched'
        if rs == 'flat': rk = 'flat'
        if 'flat' in b and b['kind'] == 'building' and rk not in ('mansard',) and not rs: rk = 'flat' if b['flat'] else ('pitched' if rk == 'flat' else rk)
        for p in P:
            if rk in ('flat',) or p.area < 12 or (rk == 'pitched' and p.area > 2600):
                e = .9 if b['h'] > 5 else .25
                flat_poly(key, p, top - (0 if e < .5 else .02), T['felt'], tint * .95, seed)
                if e > .5:           # a parapet
                    inn = p.buffer(-.28, join_style='mitre')
                    for c in ring_pts(p):
                        for a, q in zip(c, np.roll(c, -1, 0)):
                            v = q - a; L = np.hypot(*v)
                            if L < .1: continue
                            n = np.array([v[1], -v[0]]) / L; tt = blank; wall(key, a, q, top - .02, top - .02, top + e, n, tt, 0, L / TILES[tt]['w'], 0, 0, .25, tint, seed)
                    if inn.is_valid and not inn.is_empty:
                        rim = p.difference(inn)
                        for q in getattr(rim, 'geoms', [rim]):
                            if q.geom_type == 'Polygon' and q.area > .05: flat_poly(key, q, top + e, blank, tint, seed)
                        for c in ring_pts(inn):
                            for a, q in zip(c, np.roll(c, -1, 0)):
                                v = a - q; L = np.hypot(*v)
                                if L > .1: wall(key, q, a, top, top, top + e, np.array([v[1], -v[0]]) / L, blank, 0, L / 4, 0, 0, .25, tint * .8, seed)
                    # Plant on the roof.
                    for _ in range(int(min(6, p.area // 350)) + (p.area > 160)):
                        x0, y0, x1, y1 = p.bounds; c = np.array([x0 + (x1 - x0) * r.random(), y0 + (y1 - y0) * r.random()]); w, l = 1.5 + r.random() * 4, 2 + r.random() * 6
                        if p.buffer(-4.5).contains(shapely.Point(c)): boxy(key, c, np.array([1., 0]) if r.random() < .5 else np.array([.8, .6]), w, l, top, top + 1.4 + r.random() * 1.8, T['metal'] if r.random() < .6 else T['blankPanel'], tint * .9, seed)
            else:
                lay = {'metal': T['metal']}.get(rk, T['slate'] if r.random() < .88 or b['style'] != 'terrace' else T['tile']); tan = {'steep': 1.25, 'metal': .22, 'mansard': .75}.get(rk, .68)
                q = p.minimum_rotated_rectangle; qc = np.array(q.exterior.coords)[:-1] if q.geom_type == 'Polygon' else None
                done = False
                if qc is not None and p.area / q.area > .86 and rk != 'mansard' and len(p.interiors) == 0:
                    a, bb, c, d = qc
                    if np.hypot(*(bb - a)) < np.hypot(*(c - bb)): a, bb, c, d = bb, c, d, a
                    W, L = np.hypot(*(c - bb)), np.hypot(*(bb - a))
                    if W < (24 if rk != 'metal' else 60):
                        rise = b['rise'] or W / 2 * tan; m0, m1 = (a + d) / 2, (bb + c) / 2; hip = rk == 'pitched' and L / W < 1.9 and r.random() < .5; ax = (m1 - m0) / L
                        r0, r1 = (m0 + ax * W * .45, m1 - ax * W * .45) if hip else (m0, m1)
                        def zf(v):
                            dd = np.abs((v - m0) @ np.array([-ax[1], ax[0]])); z = top + np.maximum(0, rise * (1 - dd / (W / 2)))
                            if hip: s_ = (v - m0) @ ax; z = np.minimum(z, top + np.minimum(s_, L - s_) / (W * .45) * rise)
                            return np.maximum(z, top)
                        o = .25; quads = [[a, bb, r1, r0], [c, d, r0, r1]]
                        for k in quads: flat_poly(key, shapely.Polygon(k), 0, lay, tint, seed, lambda v: np.where((np.hypot(*(v - r0).T) < 1e-6) | (np.hypot(*(v - r1).T) < 1e-6), top + rise, top))
                        for e0, e1, rr, out in ((d, a, r0, -ax), (bb, c, r1, ax)):
                            if hip: flat_poly(key, shapely.Polygon([e0, e1, rr]), 0, lay, tint, seed, lambda v: np.where(np.hypot(*(v - rr).T) < 1e-6, top + rise, top))
                            else:
                                f = [[*e0, top], [*e1, top], [*rr, top + rise]]; cr = np.cross(np.array(f[1]) - f[0], np.array(f[2]) - f[0]) @ np.array([*out, 0]); f = f if cr > 0 else f[::-1]
                                w = TILES[blank]['w']; put(key, f, [*out, 0.0], [[0, 0], [W / w, 0], [W / w / 2, rise / TILES[blank]['h']]] if cr > 0 else [[W / w / 2, rise / TILES[blank]['h']], [W / w, 0], [0, 0]], blank, tint, seed, [[0, 1, 2]])
                        if rk == 'pitched' and b['style'] in ('terrace', 'victorian', 'council') :
                            for k in range(max(1, int(L // 11))):
                                cc = m0 + ax * (L * (k + .5) / max(1, int(L // 11)) + (r.random() - .5) * 2); nn = np.array([-ax[1], ax[0]]) * W * .12
                                boxy(key, cc + nn, ax, 1.5, .8, top + rise * .4, top + rise + 1.1, T['blankBrick'], tint, seed)
                        done = True
                if not done:
                    if rk != 'mansard' and p.area > 1500: tan *= .6
                    dmax = 0
                    for d in (.8, 1.5, 2.2, 3, 4, 5, 6.5):
                        if d > 3 and rk == 'mansard': break
                        i2 = p.buffer(-d, join_style='mitre', mitre_limit=2)
                        if i2.is_empty or i2.geom_type != 'Polygon' or len(i2.interiors) != len(p.interiors) or i2.area < 4: break
                        dmax = d
                    d = min(dmax, 3 if rk == 'mansard' else 6.5)
                    if d < .8: flat_poly(key, p, top, T['felt'], tint, seed); continue
                    inn = p.buffer(-d, join_style='mitre', mitre_limit=2); rise = b['rise'] if b['rise'] and rk != 'mansard' else d * tan; ib = shapely.MultiLineString([x.coords for x in (inn.exterior, *inn.interiors)])
                    rim = p.difference(inn)
                    for q in getattr(rim, 'geoms', [rim]):
                        if q.geom_type == 'Polygon' and q.area > .05: flat_poly(key, q, 0, lay, tint, seed, lambda v: np.where(shapely.distance(ib, shapely.points(v)) < .02, top + rise, top))
                    flat_poly(key, inn, top + rise, T['felt'], tint, seed)
                    # Chimney stacks along the party walls.
                    if b['style'] in ('georgian', 'venetian', 'victorian', 'warehouse'):
                        for _ in range(1 + int(p.area // 260)):
                            x0, y0, x1, y1 = p.bounds; c = np.array([x0 + (x1 - x0) * r.random(), y0 + (y1 - y0) * r.random()])
                            if inn.buffer(-.8).contains(shapely.Point(c)): boxy(key, c, np.array([.9, -.43]), 1.0, 2.4, top + rise - .3, top + rise + 1.8, T['blankStone' if b['style'] != 'victorian' else 'blankBrick'], tint * .85, seed)
        if b['style'] == 'church' and g.area > 220:      # a west tower and spire
            q = g.minimum_rotated_rectangle; qc = np.array(q.exterior.coords)[:-1]; a, bb, c, d = qc
            if np.hypot(*(bb - a)) < np.hypot(*(c - bb)): a, bb, c, d = bb, c, d, a
            ax = (bb - a) / np.hypot(*(bb - a)); e0, e1 = (a + d) / 2, (bb + c) / 2; w = min(6.5, np.hypot(*(d - a)) * .4); e, sg = (e0, 1) if e0[0] < e1[0] else (e1, -1)
            ends = [(e, sg), (e1 if e is e0 else e0, -sg)]; free = [(p_, s_) for p_, s_ in ends if not road.intersects(shapely.Point(p_ + ax * s_ * (w / 2 + .4)).buffer(w * .75))]
            if not free: continue
            e, sg = free[0]
            c = e + ax * sg * (w / 2 + .4); tall = 60 if 'Cathedral' in b['name'] else 0; z1 = b['ref'] + (38 if tall else b['h'] + 9); boxy(key, c, ax, w, w, b['lo'] - 1, z1, T['blankStone'], tint, seed)
            sp = z1 + (30 if tall else w * 1.8); n = np.array([-ax[1], ax[0]]); q = [c + ax * w / 2 + n * w / 2, c - ax * w / 2 + n * w / 2, c - ax * w / 2 - n * w / 2, c + ax * w / 2 - n * w / 2]
            for a, bb in zip(q, q[1:] + q[:1]): flat_poly(key, shapely.Polygon([a, bb, c]), 0, T['slate'], tint, seed, lambda v: np.where(np.hypot(*(v - c).T) < 1e-6, sp, z1))
    st = Store(); tris = 0
    for key, (P, N_, U, L, C, I) in V.items():
        p, n, u, l, c, i = map(np.concatenate, (P, N_, U, L, C, I)); tris += len(i)
        if not (0 <= key[0] < (X1 - X0) // CHUNK and 0 <= key[1] < (Y1 - Y0) // CHUNK): continue
        st.add(key, 'bld', pos=pack_pos(key, p[:, 0], p[:, 1], p[:, 2]), nor=pack_n(n[:, 0], n[:, 1], n[:, 2]), uv=np.clip(np.round(u * 256), 0, 65535).astype(np.uint16),
               mat=l.astype(np.uint8), col=np.clip(np.round(np.column_stack([c, np.ones(len(c))]) * 200), 0, 255).astype(np.uint8), idx=i.astype(np.uint16 if len(p) < 65536 else np.uint32))
    for key, (P, N_, U, I) in SG.items():
        if key not in st.c: continue
        p, n, u, i = map(np.concatenate, (P, N_, U, I)); st.add(key, 'sign', pos=pack_pos(key, p[:, 0], p[:, 1], p[:, 2]), nor=pack_n(n[:, 0], n[:, 1], n[:, 2]), uv=np.round(u * 65535).astype(np.uint16), idx=i.astype(np.uint16))
    n = st.write(OUT / 'chunks', 'b'); print(len(meta), 'buildings', tris, 'triangles', n >> 20, 'MB', dict(stats), shops, 'shop signs')
    json.dump(meta, open(WORK / 'buildings.json', 'w'))
    lm = {}
    for k, b in hand.items():
        q = np.concatenate(list(ring_pts(b['g']))); hz = hat(q[:, 0], q[:, 1])
        lm[k] = dict(name=b['name'], c=[round(v, 2) for v in b['g'].centroid.coords[0]], z=[round(float(hz.min()), 2), round(float(hz.max()), 2)], rings=[np.round(c, 2).tolist() for c in ring_pts(b['g'])], osm=b['id'])
    json.dump(lm, open(WORK / 'hand.json', 'w')); print('by hand:', {k: v['name'] for k, v in lm.items()})
    pickle.dump(unary_union([b['g'] for b in B if b['kind'] != 'canopy']), open(WORK / 'footprints.pkl', 'wb'))
if __name__ == '__main__': main()
