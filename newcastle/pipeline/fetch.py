"""Step 1: download the open data once and keep it in data/raw. Re-running only fetches what's missing.

  Overture Maps (OpenStreetMap + Microsoft footprints), from its public S3 bucket
  OpenStreetMap planet file on AWS Open Data: just the blocks holding our ways, by range request
  Terrain tiles on AWS Open Data: here these are the Environment Agency's 2 m LIDAR DTM
"""
import json, os, struct, time, zlib, bisect, math
from concurrent.futures import ThreadPoolExecutor
import requests
from common import *

REL = '2026-12-16.0'
PLANET = 'https://osm-planet-eu-central-1.s3.eu-central-1.amazonaws.com/planet/pbf/2026/planet-261221.osm.pbf'
PAD = 0.003
ses = requests.Session()
ses.mount('https://', requests.adapters.HTTPAdapter(pool_maxsize=32, max_retries=5))

# ------------------------------------------------------------------ Overture
def overture():
    import pyarrow.fs as pf, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq
    fs = pf.S3FileSystem(anonymous=True, region='us-west-2', proxy_options=os.environ.get('HTTPS_PROXY') or None)
    x0, x1, y0, y1 = LON0 - PAD, LON1 + PAD, LAT0 - PAD, LAT1 + PAD
    f = (pc.field('bbox', 'xmin') < x1) & (pc.field('bbox', 'xmax') > x0) & (pc.field('bbox', 'ymin') < y1) & (pc.field('bbox', 'ymax') > y0)
    def one(a):
        th, ty = a
        p = RAW / f'overture-{ty}.parquet'
        if p.exists(): return
        t = time.time()
        d = ds.dataset(f'overturemaps-us-west-2/release/{REL}/theme={th}/type={ty}/', filesystem=fs, format='parquet')
        tb = d.to_table(filter=f)
        pq.write_table(tb, p)
        print('overture', ty, tb.num_rows, f'{time.time()-t:.0f}s', flush=True)
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(one, [('buildings', 'building'), ('buildings', 'building_part'), ('transportation', 'segment'), ('transportation', 'connector'),
                          ('base', 'land_use'), ('base', 'land'), ('base', 'water'), ('base', 'infrastructure'), ('places', 'place')]))

# ------------------------------------------------------------------ OSM planet: tags by id
def varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1
        r |= (c & 127) << s; s += 7
        if c < 128: return r, i

def fields(b):
    i, n = 0, len(b)
    while i < n:
        k, i = varint(b, i)
        w = k & 7
        if w == 0: v, i = varint(b, i)
        elif w == 2:
            l, i = varint(b, i); v = b[i:i + l]; i += l
        elif w == 5: v = b[i:i + 4]; i += 4
        else: v = b[i:i + 8]; i += 8
        yield k >> 3, v

def packed(b):
    i, out = 0, []
    while i < len(b):
        v, i = varint(b, i); out.append(v)
    return out

zz = lambda v: (v >> 1) ^ -(v & 1)
KIND = {'n': 0, 'w': 1, 'r': 2}

def get(a, b):
    r = ses.get(PLANET, headers={'Range': f'bytes={a}-{b}'}, timeout=60)
    r.raise_for_status()
    return r.content

def block_at(off, size):
    """The first whole data block starting at or after a byte offset: (start, end, bytes)."""
    n = 1 << 18
    while True:
        buf = get(off, min(off + n, size) - 1)
        j = buf.find(b'\x0a\x07OSMData')
        if j >= 4:
            hl = struct.unpack('>I', buf[j - 4:j])[0]
            ds = [v for k, v in fields(buf[j:j + hl]) if k == 3][0]
            s, e = j - 4, j + hl + ds
            if e > len(buf): buf += get(off + len(buf), off + e - 1)
            return off + s, off + e, buf[j + hl:e]
        if off + n >= size: return None
        n *= 4

def decode(blob):
    raw = b''
    for k, v in fields(blob):
        if k == 3: raw = zlib.decompress(v)
        elif k == 1: raw = v
        elif k == 7:
            import zstandard
            raw = zstandard.ZstdDecompressor().decompress(v, max_output_size=1 << 26)
    st, groups = [], []
    for k, v in fields(raw):
        if k == 1: st = [x for kk, x in fields(v) if kk == 1]
        elif k == 2: groups.append(v)
    return st, groups

def ents(groups):
    """(kind, id, message) for ways and relations; for nodes only each group's first and last id."""
    for g in groups:
        for k, v in fields(g):
            if k == 2:
                ids = packed(dict(fields(v))[1])
                t = 0; first = None
                for d in ids:
                    t += zz(d)
                    if first is None: first = t
                yield 0, first, None
                yield 0, t, None
            elif k in (3, 4):
                yield (1 if k == 3 else 2), next(x for kk, x in fields(v) if kk == 1), v

def planet_tags(want):
    p = RAW / 'osm-tags.json'
    have = json.loads(p.read_text()) if p.exists() else {}
    todo = sorted({(KIND[w[0]], int(w[1:])) for w in want if w not in have and w[0] in 'wr'})
    if not todo: return have
    size = int(ses.head(PLANET, timeout=30).headers['content-length'])
    print('osm: looking up', len(todo), 'ways in', size >> 30, 'GB', flush=True)
    t0 = time.time(); probes = 0
    # Work on byte ranges a level at a time, probing the middle of each.
    level = [(0, size, todo)]
    with ThreadPoolExecutor(24) as ex:
        while level:
            def probe(job):
                a, b, ids = job
                r = block_at((a + b) // 2 if b - a > 400_000 else a, size)
                if r is None or r[0] >= b:
                    if b - a > 400_000: return {}, [(a, (a + b) // 2, ids)]
                    return {}, []
                s, e, blob = r
                st, gr = decode(blob)
                es = list(ents(gr)); ks = [(k, i) for k, i, _ in es]
                lo, hi = min(ks), max(ks)
                L, R = bisect.bisect_left(ids, lo), bisect.bisect_right(ids, hi)
                found = {}
                mine = set(ids[L:R])
                if mine:
                    for k, i, m in es:
                        if (k, i) in mine and m is not None:
                            f = {}
                            for kk, v in fields(m):
                                if kk in (2, 3): f[kk] = packed(v)
                            tags = {st[x].decode(): st[y].decode() for x, y in zip(f.get(2, []), f.get(3, []))}
                            found['nwr'[k] + str(i)] = tags
                nxt = []
                if L > 0 and s > a: nxt.append((a, s, ids[:L]))
                if R < len(ids) and e < b: nxt.append((e, b, ids[R:]))
                return found, nxt
            res = list(ex.map(probe, level)); probes += len(level); level = []
            for f, n in res:
                have.update(f); level += n
            p.write_text(json.dumps(have))
            print(f'  {len(have)} found, {len(level)} ranges left, {probes} blocks read, {time.time()-t0:.0f}s', flush=True)
    return have

def wanted():
    import pyarrow.parquet as pq
    ids = set()
    for ty in ('segment', 'building', 'building_part', 'water'):
        for r in pq.read_table(RAW / f'overture-{ty}.parquet', columns=['sources']).to_pylist():
            for s in r['sources'] or []:
                if s['dataset'] == 'OpenStreetMap': ids.add(s['record_id'].split('@')[0])
    return ids

# ------------------------------------------------------------------ terrain
def terrain():
    z = 15; n = 2 ** z
    tx = lambda lo: (lo + 180) / 360 * n
    ty = lambda la: (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n
    d = RAW / 'terrain'; d.mkdir(exist_ok=True)
    src = {}
    jobs = [(x, y) for x in range(int(tx(LON0 - PAD)), int(tx(LON1 + PAD)) + 1) for y in range(int(ty(LAT1 + PAD)), int(ty(LAT0 - PAD)) + 1)]
    for x, y in jobs:
        p = d / f'{z}-{x}-{y}.png'
        if p.exists(): continue
        r = ses.get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', timeout=60); r.raise_for_status()
        p.write_bytes(r.content); src[p.name] = r.headers.get('x-amz-meta-x-imagery-sources')
    if src: (d / 'sources.json').write_text(json.dumps(src, indent=1))
    print('terrain tiles', len(jobs), sorted(set(src.values()), key=str)[:4], flush=True)

if __name__ == '__main__':
    print(CRS_NOTE, 'origin', ORIGIN, 'extent', X0, X1, Y0, Y1)
    overture(); terrain()
    w = wanted(); t = planet_tags(w)
    print('osm tags for', len(t), 'of', len(w))
