"""Everything on the map that isn't modelled on its own: gives each building a style, by name, use and place."""
from kit import *; import sys, pickle, collections
HERO = {'Law Courts', 'Malmaison', 'Pitcher & Piano', 'BALTIC Centre', 'The Glasshouse', 'Baltic Chambers', 'Dakota Newcastle', 'Ward Hadaway', 'Exchange Buildings', 'The Guildhall', 'Hilton Newcastle Gateshead'}
HERO_ID = {'44713', '92b69', 'de2f2', 'ee5e3', 'a046f', '2d470', 'c668e', 'ea208', '15974', '7268a', '0dace', '69941', '1f049', '46467'}
OLD = {'The Keelmen\'s Hospital': ('old_brick', 2), 'Trinity House': ('old_brick', 3), 'Live Theatre': ('warehouse', 4), 'Hanover Mill': ('warehouse', 6), 'Moot Hall': ('old_stone', 3), 'Bridge Hotel': ('old_brick', 3), 'Vermont Hotel': ('old_stone', 7), 'Holy Jesus Hospital': ('old_brick', 3), 'Ouseburn Mission': ('old_brick', 3), 'Lombard House': ('old_stone', 4), 'Phoenix House': ('old_brick', 5), 'Waterside Hotel': ('old_brick', 4), 'Whosit Whatsit': ('old_brick', 4), 'Riverside': ('warehouse', 3), 'Chart House': ('old_brick', 4), 'Trinity Chambers': ('old_brick', 3), 'Hotel du Vin': ('old_brick', 3), 'Sambuca': ('old_brick', 4), 'All Saints Presbyterian Church': ('old_stone', 3), "St Mary's Heritage Centre": ('old_stone', 2), 'The Bridge Tavern': ('old_brick', 2), 'The Sailors\' Bethel': ('old_brick', 2)}
NEW = {'Mariners Wharf': ('flats', 5), 'High Quay': ('flats_buff', 6), 'Barclays Wealth': ('office_stone', 5), 'St Ann\'s Car Park': ('office_stone', 2), 'Baltic Quay': ('flats_white', 14), 'Baltic Place': ('office', 8), 'Leonardo Hotel Newcastle Quayside': ('hotel', 6), 'Travelodge Newcastle Central': ('hotel', 5), 'ZeroLight': ('office', 4), 'Gusto': ('office', 2), 'Victors Restaurant and Bar': ('office', 2), 'Premier Inn': ('hotel', 5), 'Sallyport Crescent': ('flats_buff', 3), 'Manor Chare Apartments': ('flats', 6), 'Urban Study Tyne Bridge': ('student', 7), '156 Pilgrim Street': ('student', 18), 'Quayside Multi-Storey': ('parking', 6), 'Copthorne Hotel': ('flats_buff', 6), 'Travelodge': ('hotel', 5), 'INNSiDE': ('office_white', 8), 'Aerial House': ('office', 4), 'Northern Design Centre': ('office', 5), 'Baltimore House': ('office_white', 5), 'Rialto Building': ('student', 9), '55 Degrees North': ('office_white', 11), 'Baltic Quay Residents Parking': ('parking', 3), 'The Quays Multi Storey Car Park': ('parking', 5), 'Dean Street Car Park': ('parking', 5), 'Manors Car Park': ('parking', 4), 'Tyne Bridge House': ('office', 2), 'Ramada Encore by Wyndham Newcastle-Gateshead': ('hotel', 7), 'Riga': ('flats_dark', 7), 'Curzon Place (1 - 104)': ('flats', 6), 'The Open University': ('office_white', 5), 'Aspire': ('office', 3), 'Roman House': ('flats_buff', 6), 'Quay Point': ('student', 7), 'Opto': ('student', 8)}
def main():
    B = [b for b in load('building')]; P = [(b, p) for b in B for p in polys(b['g'])]; tree = shapely.STRtree([p for _, p in P]); groups = collections.defaultdict(Mesh); solid = Mesh(); n = 0; road = pickle.load(open(f'{HERE}/data/surfaces.pkl', 'rb'))['road']
    bridge = LineString([(-403, -33), (-393.4, -15.0), (-143, 406)]).buffer(9)
    for k, (b, p) in enumerate(P):
        if p.area < 14 or not AREA.contains(p.centroid): continue
        nm = b['name']; c = p.centroid; hero = nm in HERO or b['id'][:5] in HERO_ID; seed = zlib.crc32(b['id'].encode()); rnd = random.Random(seed)
        if not hero or nm not in ('Pitcher & Piano',):
            r = tidy(p); lo, g = base(r); solid.wall('concrete', r, lo - 1, g + 14)
        if hero or (river.contains(c)) or p.intersection(bridge).area > p.area * .5: continue
        d = FRONT.distance(p); north = c.y < 60 if c.x > -200 else c.y < 170; f = b.get('num_floors'); h = b.get('height') or 0; cl, sub = b.get('class') or '', b.get('subtype') or ''
        if b['id'][:5] == 'ef133': st, f = style(wall='panel_grey', ground='brick_dark', fh=3.0, gh=3.4, bay=5, w=1.8, h=1.2, sill=1.1, roof='hip', rw='zinc', eaves=.5, frame='alu_white'), 2      # the low quay sheds below the Glasshouse
        elif nm in OLD: st, f = OLD[nm]
        elif nm in NEW: st, f = NEW[nm]
        elif 'parking' in cl: st, f = 'parking', f or 4
        elif not north and c.x > 480: st, f = 'shed', f or 1
        elif c.x < -165 and north and p.area < 900: st = rnd.choice(('old_stone', 'old_stone', 'old_stone', 'old_brick')); f = f or max(2, round((h or 13) / 3.4)) + (d < 25)
        elif sub == 'residential' or cl in ('apartments', 'residential', 'dormitory', 'terrace', 'house'): st = rnd.choice(('flats', 'flats_buff', 'flats_dark', 'flats_white')) if cl != 'dormitory' else 'student'; f = f or max(3, round((h or 14) / 3))
        elif cl in ('church', 'cathedral'): st, f = 'old_stone', 3
        elif cl == 'hotel': st, f = 'hotel', f or 6
        else: st = rnd.choice(('office', 'office_white', 'office_stone')) if p.area > 250 else rnd.choice(('flats_buff', 'old_brick')); f = f or max(2, round((h or 11) / 3.7))
        f = int(min(f, 20)); near = [P[i][1] for i in tree.query(p.buffer(1)) if i != k]; det = 1 if d < 130 else 0; key = 'near' if d < 130 else 'far'
        try: building(groups[f"{key}_{'west' if c.x < -200 else 'mid' if c.x < 200 else 'east'}_{'north' if north else 'south'}"], p.buffer(0), st, f, seed, det, unary_union(near) if near else None); n += 1
        except Exception as e: print('skipped', b['id'][:6], nm, type(e).__name__, e)
    # Far skyline, so the city doesn't stop at the edge of the map.
    R = random.Random(5); sky = Mesh()
    for i in range(620):
        x, z = R.uniform(-1500, 1800), R.uniform(-1500, 1300)
        if AREA.buffer(25).contains(Point(x, z)) or (abs(z - (140 if x < 0 else -100)) < 330 and True): continue
        w, dd = R.uniform(12, 45), R.uniform(10, 24); h = R.choice((8, 9, 11, 14, 18, 24)) * R.uniform(.8, 1.2) * (1.8 if R.random() < .05 else 1); y = min(H(min(max(x, -530), 720), min(max(z, -470), 420)), 40); a = R.random() * 3.14; X = [V(math.cos(a), 0, math.sin(a)), V(0, 1, 0), V(-math.sin(a), 0, math.cos(a))]; m = R.choice(('brick', 'brick_orange', 'render_white', 'sandstone', 'panel_grey', 'buff_pale')); sky.box(m, V(x, y + h / 2 - 3, z), (w, h + 6, dd), X); sky.box('roofing', V(x, y + h + .1, z), (w + .3, .3, dd + .3), X)
        for f in range(int(h / 3.2)):
            for sg in (-1, 1): sky.box('glass_dark', V(x, y + 1.7 + f * 3.2, z) + X[2] * sg * (dd / 2 + .02), (w * .86, 1.4, .06), X)
    for x0, z0, x1, z1 in ((-1700, -1600, 2000, -480), (-1700, 430, 2000, 1400)): sky.quad('ground', V(x0, 14 if z0 < 0 else 18, z1), V(x1, 14 if z0 < 0 else 18, z1), V(x1, 30, z0), V(x0, 30, z0)) if z0 < 0 else sky.quad('ground', V(x0, 40, z1), V(x1, 40, z1), V(x1, 14, z0), V(x0, 14, z0))
    for x0, x1, za in ((-1700, -540, -60), (730, 2000, -330)): sky.quad('ground', V(x0, 14, za), V(x1, 14, za), V(x1, 14, -480), V(x0, 14, -480)); sky.quad('ground', V(x0, 14, 430), V(x1, 14, 430), V(x1, 10, za + 330), V(x0, 10, za + 330))
    sky.save('skyline', 800, False)
    for k, m in groups.items(): m.save('city_' + k)
    solid.save('solid_buildings'); print(n, 'buildings'); return SIGNS, LAMPS
if __name__ == '__main__':
    s, l = main(); json.dump([s, l], open(f'{HERE}/data/city_extra.json', 'w'))
