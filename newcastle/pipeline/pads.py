"""Step 7: smooth ramps over the few joins the measured surface test still finds rough.

`tests/surface.test.ts` drives rays along every road over the finished meshes and lists each step or hole. This lays a thin strip of
asphalt there: the highest surface along the road, with its slope limited, so a wheel meets a ramp and never an edge.
`pads.py clear` takes the strips off again (do that before measuring)."""
import json, re, struct, sys, collections
from common import *
from chunkio import pack_pos, pack_n

D = OUT / 'chunks'; SIZE = dict(int16=2, uint16=2, uint32=4, int8=1)
def read(f):
    b = f.read_bytes(); h = struct.unpack('<I', b[:4])[0]; return json.loads(b[4:4 + h]), b[4 + h:]
def write(f, head, body):
    hj = json.dumps(head, separators=(',', ':')).encode(); hj += b' ' * (-len(hj) % 4); f.write_bytes(struct.pack('<I', len(hj)) + hj + body)
NAME = 'pad2' if sys.argv[1:] == ['more'] else 'pad'
for f in D.glob('g_*.bin'):
    if NAME == 'pad2': break
    head, body = read(f); head.pop('pad2', None)
    if 'pad' in head: del head['pad']; write(f, head, body[:max(v[1] + v[2] * SIZE[v[0]] + (-v[2] * SIZE[v[0]]) % 4 for m in head.values() for k, v in m.items() if k != 'groups')])
if sys.argv[1:] == ['clear']: sys.exit()

cache = {}
def tris(key):
    if key not in cache:
        f = D / f'g_{key[0]}_{key[1]}.bin'; out = []
        if f.exists():
            head, body = read(f)
            for m in head.values():
                p = np.frombuffer(body, '<i2', m['pos'][2], m['pos'][1]).reshape(-1, 3) / 128; p = np.column_stack([p[:, 0] + X0 + key[0] * CHUNK, Y0 + key[1] * CHUNK - p[:, 2], p[:, 1]])
                out.append(p[np.frombuffer(body, '<u2' if m['idx'][0] == 'uint16' else '<u4', m['idx'][2], m['idx'][1]).reshape(-1, 3)])
        cache[key] = np.concatenate(out) if out else np.zeros((0, 3, 3))
    return cache[key]
def top(x, y, z):
    """The surface a wheel would find coming down from 1.4 m above z."""
    t = tris((int((x - X0) // CHUNK), int((y - Y0) // CHUNK))); A, B, C = t[:, 0], t[:, 1], t[:, 2]
    d = (B[:, 1] - C[:, 1]) * (A[:, 0] - C[:, 0]) + (C[:, 0] - B[:, 0]) * (A[:, 1] - C[:, 1]); ok = np.abs(d) > 1e-9; d = np.where(ok, d, 1)
    u = ((B[:, 1] - C[:, 1]) * (x - C[:, 0]) + (C[:, 0] - B[:, 0]) * (y - C[:, 1])) / d; v = ((C[:, 1] - A[:, 1]) * (x - C[:, 0]) + (A[:, 0] - C[:, 0]) * (y - C[:, 1])) / d
    h = (u * A[:, 2] + v * B[:, 2] + (1 - u - v) * C[:, 2])[ok & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)]; h = h[(h < z + 1.4) & (h > z - 1.6)]
    return h.max() if len(h) else np.nan

ROOT_ = ROOT / 'test-results' / 'surface.json'; rep = json.loads(ROOT_.read_text()); roads = [(np.array(r['p']).reshape(-1, 3), r) for r in json.load(open(OUT / 'roads.json'))['roads'] if r['c'] != 'rail']
spots = collections.defaultdict(list)
for s in rep['holes'] + rep['steps']:
    x, y = map(float, re.search(r'(-?[\d.]+),(-?[\d.]+)', s).groups()); best = None
    for k, (p, r) in enumerate(roads):
        if not s.startswith(str(r.get('n') or r['c'])): continue
        a, b = p[:-1, :2], p[1:, :2]; e = b - a; L2 = np.maximum((e ** 2).sum(1), 1e-9); t = np.clip((([x, y] - a) * e).sum(1) / L2, 0, 1); d = np.hypot(*(a + e * t[:, None] - [x, y]).T); i = int(d.argmin())
        if best is None or d[i] < best[0]: best = (d[i], k, np.hypot(*np.diff(p[:, :2], axis=0).T)[:i].sum() + t[i] * L2[i] ** .5)
    if best and best[0] < 1.5: spots[best[1]].append(best[2])
pads = collections.defaultdict(lambda: ([], [], [])); n = 0
for k, ss in spots.items():
    p, r = roads[k]; S = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]; ss = sorted(ss); runs = [[ss[0], ss[0]]]
    for s in ss[1:]:
        if s - runs[-1][1] < 14: runs[-1][1] = s
        else: runs.append([s, s])
    for lo, hi in runs:
        q = np.arange(max(0, lo - 7), min(S[-1], hi + 7) + .01, .4); c = np.column_stack([np.interp(q, S, p[:, i]) for i in range(3)])
        if len(q) < 4: continue
        t = np.gradient(c[:, :2], axis=0); t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]; nr = np.column_stack([-t[:, 1], t[:, 0]]); half = max(1.5, min(r['w'] / 2 - .1, 3.4)); offs = np.linspace(-1, 1, 7) * half
        h = np.array([[top(*(c[i, :2] + nr[i] * o), c[i, 2]) for o in offs] for i in range(len(q))]); mid = np.nanmedian(h, 1); mid = np.where(np.isnan(mid), c[:, 2], mid)
        h = np.where(np.isnan(h) | (np.abs(h - mid[:, None]) > .9), mid[:, None], h)
        e = np.max(h[None] - (.32 if r['c'] == 'service' else .2) * np.abs(q[:, None] - q[None])[:, :, None], 1); e = np.max(e[:, None, :] - .12 * np.abs(offs[None, :, None] - offs[None, None, :]), 2) + .012
        key = (int((c[len(q) // 2, 0] - X0) // CHUNK), int((c[len(q) // 2, 1] - Y0) // CHUNK)); V, N, T = pads[key]; base = sum(len(a) for a in V)
        cols = np.r_[offs[0] - .5, offs, offs[-1] + .5]; e = np.column_stack([e[:, 0] - .16, e, e[:, -1] - .16]); m = len(cols)
        V.append(np.array([[*(c[i, :2] + nr[i] * o), e[i, j]] for i in range(len(q)) for j, o in enumerate(cols)])); N.append(np.tile([0, 0, 1.0], (len(q) * m, 1)))
        T.append(np.array([w for i in range(len(q) - 1) for j in range(m - 1) for w in ((base + i * m + j, base + (i + 1) * m + j, base + i * m + j + 1), (base + i * m + j + 1, base + (i + 1) * m + j, base + (i + 1) * m + j + 1))])); n += 1
for key, (V, N, T) in pads.items():
    v, nn, t = np.concatenate(V), np.concatenate(N), np.concatenate(T); a, b, c = (v[t[:, i]] for i in range(3)); s = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]); t = np.where((s > 0)[:, None], t, t[:, [0, 2, 1]])
    f = D / f'g_{key[0]}_{key[1]}.bin'; head, body = read(f) if f.exists() else ({}, b''); body += b'\0' * (-len(body) % 4); m = {}
    for name, arr in (('pos', pack_pos(key, *v.T)), ('nor', pack_n(*nn.T)), ('idx', t.astype(np.uint16))): b_ = arr.tobytes(); m[name] = [str(arr.dtype), len(body), arr.size]; body += b_ + b'\0' * (-len(b_) % 4)
    m['groups'] = [[0, 0, int(t.size)]]; head[NAME] = m; write(f, head, body)
print(f'{n} ramps laid')
