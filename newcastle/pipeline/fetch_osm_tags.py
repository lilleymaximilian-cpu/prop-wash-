"""Raw OpenStreetMap tags for the ways in the area (lanes, bus lanes, materials: things Overture drops).

Overpass isn't reachable from every network, so this reads OSM's official planet file on AWS Open Data.
The file is sorted by type then id, so each wanted way is found by interpolation search with small range
requests; nothing like the whole 90 GB is downloaded. Results are cached in data/raw/osm_ways.json."""
import json, re, struct, sys, zlib, threading, urllib.request, bisect
from concurrent.futures import ThreadPoolExecutor
import pyarrow.parquet as pq, requests
from common import *
PLANET = '261221'
URL = f'https://osm-planet-eu-central-1.s3.eu-central-1.amazonaws.com/planet/pbf/20{PLANET[:2]}/planet-{PLANET}.osm.pbf'
loc = threading.local()
def rng(a, n):
    s = getattr(loc, 's', None) or requests.Session(); loc.s = s
    for k in range(6):
        try:
            r = s.get(URL, headers={'Range': f'bytes={a}-{a+n-1}'}, timeout=60); r.raise_for_status(); return r.content
        except Exception:
            if k == 5: raise
def varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1; r |= (c & 127) << s; s += 7
        if c < 128: return r, i
def fields(b, i=0, end=None):
    end = len(b) if end is None else end
    while i < end:
        k, i = varint(b, i); w = k & 7; f = k >> 3
        if w == 0: v, i = varint(b, i)
        elif w == 2: n, i = varint(b, i); v = (i, i+n); i += n
        elif w == 1: v = None; i += 8
        elif w == 5: v = None; i += 4
        else: raise ValueError(w)
        yield f, v
MARK = b'\x0a\x07OSMData'
def blobs(buf, base):
    """Whole blobs in a buffer: (file offset, end, start in buf, size)."""
    i = 0
    while True:
        i = buf.find(MARK, i)
        if i < 4: return
        hl = struct.unpack('>I', buf[i-4:i])[0]
        if hl > 200: i += 5; continue
        try: size = [v for f, v in fields(buf, i, i+hl) if f == 3][0]
        except Exception: i += 5; continue
        s = i + hl
        if s + size > len(buf): return
        yield base+i-4, base+s+size, s, size
        i = s + size
def inflate(buf, s, size):
    for f, v in fields(buf, s, s+size):
        if f == 3: return zlib.decompress(buf[v[0]:v[1]])
        if f == 1: return buf[v[0]:v[1]]
        if f == 7:
            import zstandard; return zstandard.ZstdDecompressor().decompress(buf[v[0]:v[1]], max_output_size=64 << 20)
def first(buf, s, size):
    """Kind and id of the first thing in a blob."""
    d = inflate(buf, s, size)
    for f, v in fields(d):
        if f == 2:
            for g, w in fields(d, *v):
                if g in (1, 2): return ('n', 0)
                if g == 4: return ('r', 0)
                if g == 3:
                    for h, x in fields(d, *w):
                        if h == 1: return ('w', x)
    return None
def tags_in(raw, header, want):
    import osmium
    fp = osmium.FileProcessor(osmium.io.FileBuffer(header + raw, 'pbf'), osmium.osm.WAY).with_filter(osmium.filter.IdFilter(want))
    return {o.id: dict(o.tags) for o in fp}
ORDER = {'n': 0, 'w': 1, 'r': 2}
def main():
    out = RAW/'osm_ways.json'
    if out.exists(): return print('cached')
    want = set()
    DRIVE = {'motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street','pedestrian'}
    for r in pq.read_table(RAW/'segment.parquet', columns=['sources', 'class', 'subtype']).to_pylist():
        if r['class'] not in DRIVE: continue
        for x in r['sources'] or []:
            m = re.match(r'w(\d+)@', x.get('record_id') or '')
            if m: want.add(int(m[1]))
    head = rng(0, 200_000); hend = [e for *_, e in [(0, 4+struct.unpack('>I', head[:4])[0])]][0]
    hsize = [v for f, v in fields(head, 4, hend) if f == 3][0]; header = head[:hend+hsize]
    size = int(requests.head(URL).headers['Content-Length']); print(len(want), 'ways wanted; planet', size/1e9, 'GB', flush=True)
    index = {}; lock = threading.Lock()
    def probe(off):
        buf = rng(max(0, off), 4_500_000); res = []
        for a, b, s, n in blobs(buf, max(0, off)):
            k = first(buf, s, n)
            if k: res.append(((ORDER[k[0]], k[1]), a, b))
            break
        with lock:
            for k, a, b in res: index[a] = (k, b)
    ex = ThreadPoolExecutor(24)
    list(ex.map(probe, range(int(size*.6), size, size//700)))
    tags = {}; left = sorted(want)
    for step in range(14):
        if step == 0: index.setdefault(0, ((0, 0), 1))
        P = sorted((k, a, b) for a, (k, b) in index.items()); K = [p[0] for p in P]; jobs = {}; ready = {}
        for w in left:
            j = bisect.bisect_right(K, (1, w)) - 1; k, a, b = P[j]
            if j+1 < len(P): k2, a2, _ = P[j+1]
            else: k2, a2 = (2, 0), size
            if a2 <= b + 4: ready.setdefault(a, (b, []))[1].append(w)
            elif a2 - a < 9_000_000: ready.setdefault(a, (a2, []))[1].append(w)
            else:
                f = (w-k[1])/(k2[1]-k[1]) if k[0] == k2[0] == 1 and k2[1] > k[1] and step < 9 else .5
                jobs[int(a+(a2-a)*min(.98, max(.02, f)))-1_000_000 if step % 3 != 2 else (a+a2)//2] = 1
        def read(it):
            a, (e, ws) = it; buf = rng(a, e-a); W = set(ws)
            tags.update(tags_in(buf, header, W))
            return ws
        done = set(w for ws in ex.map(read, ready.items()) for w in ws)
        left = [w for w in left if w not in done]
        print('step', step, 'left', len(left), 'tags', len(tags), flush=True)
        if not left: break
        list(ex.map(probe, jobs))
    json.dump({'planet': PLANET, 'missing': sorted(want-set(tags)), 'ways': tags}, open(out, 'w'))
    print('ways', len(tags), 'missing', len(want)-len(tags))
if __name__ == '__main__': main()
