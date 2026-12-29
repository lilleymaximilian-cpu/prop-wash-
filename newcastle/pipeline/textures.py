"""Step 4: every surface texture, made here from noise and measured drawing (no photos, nothing to license).

Two sheets of tiles come out: the ground (tiling squares of tarmac, flags, grass...) and the facades,
where each tile is one bay of one storey: colour + a glass mask, and relief (normals) + roughness.
"""
import json
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.ndimage import gaussian_filter, zoom
from common import *

N = 512
D = OUT.parent / 'textures'; D.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(1902)

def noise(n=N, beta=2.0, lo=1, hi=None, seed=None, ax=1.0, ay=1.0):
    """Tiling fractal noise, 0 mean, unit spread."""
    r = np.random.default_rng(seed if seed is not None else int(rng.integers(1 << 30)))
    fx = np.fft.fftfreq(n)[None] * n * ax; fy = np.fft.fftfreq(n)[:, None] * n * ay
    f = np.hypot(fx, fy); a = np.where(f >= lo, 1 / np.maximum(f, 1e-6) ** (beta / 2), 0)
    if hi: a *= np.exp(-(f / hi) ** 2)
    v = np.fft.ifft2(np.fft.fft2(r.standard_normal((n, n))) * a).real
    return (v - v.mean()) / v.std()

rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
def normals(h, scale):
    """h in metres, scale = metres per tile side (x, y)."""
    n = h.shape[0]
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * scale[0] / n); dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / (2 * scale[1] / n)
    v = np.stack([-dx, -dy, np.ones_like(h)], -1); return v / np.linalg.norm(v, axis=-1, keepdims=True)

def save(name, tiles):
    """tiles: list of (colour rgb 0..1, alpha 0..1, normal, roughness 0..1). One tall sheet each."""
    a = np.concatenate([np.dstack([np.clip(c, 0, 1), np.clip(al, 0, 1)]) for c, al, *_ in tiles])
    b = np.concatenate([np.dstack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, np.clip(r, 0, 1), np.ones_like(r)]) for *_, n, r in tiles])
    # The mask goes in its own picture: browsers throw away the colour under alpha 0.
    a8 = (a * 255 + .5).astype(np.uint8); Image.fromarray(a8[..., :3]).save(D / f'{name}-a.webp', quality=86, method=4)
    Image.fromarray(a8[..., 3]).save(D / f'{name}-m.webp', quality=85, method=4)
    Image.fromarray((b[..., :3] * 255 + .5).astype(np.uint8)).save(D / f'{name}-n.webp', quality=88, method=4)

# =============================================================== ground
def cells(nx, ny, stagger=0.0, gap=.03, jitter=.0, seed=1):
    """A paving pattern: per-pixel cell id value, distance to the joint (0 at the joint .. 1)."""
    y, x = np.mgrid[0:N, 0:N] / N
    r = np.random.default_rng(seed)
    v = y * ny; row = np.floor(v).astype(int) % ny
    u = x * nx + (row % 2) * stagger; col = np.floor(u).astype(int) % nx
    fu, fv = u - np.floor(u), v - np.floor(v)
    val = r.random((ny, nx))[row, col]
    e = np.minimum(np.minimum(fu, 1 - fu) / nx, np.minimum(fv, 1 - fv) / ny) * 1.0
    return val, np.clip(e / gap, 0, 1), (row, col)

def ground():
    t = []
    fine = noise(beta=.4, seed=1); mid = noise(beta=1.6, lo=3, seed=2); big = noise(beta=2.4, seed=3)
    def tile(col, h, rough, size): t.append((col, np.clip(h / (abs(h).max() + 1e-9) * .5 + .5, 0, 1), normals(h, (size, size)), rough))
    g = lambda v: np.repeat(v[..., None], 3, 2)
    # 0 carriageway tarmac: aggregate, wear, the odd sealed crack
    stones = np.clip(noise(beta=.1, hi=150, seed=4), -2, 3)
    c = .175 + stones * .030 + mid * .012 + big * .008
    crack = np.abs(noise(beta=2.2, lo=2, seed=5)); cr = np.exp(-(crack / .012) ** 2) * (noise(beta=2.5, seed=6) > .7)
    col = g(c - cr * .07) * [1.0, 1.0, 1.02]; tile(col, stones * .0016 - cr * .004, .86 + stones * .03, 4)
    # 1 service tarmac: paler, patched
    patch = gaussian_filter((noise(beta=3, seed=7) > .6).astype(float), 1.2, mode='wrap')
    c = .24 + stones * .032 + mid * .022 - patch * .06; tile(g(c), stones * .0018 + patch * .002, .9 - patch * .05, 4)
    # 2 pedestrian streets: big sawn sandstone/granite slabs
    v, e, _ = cells(5, 8, .5, .008, seed=8); c = .60 + (v - .5) * .14 + mid * .022 + fine * .022
    tile(g(c) * [1.0, .955, .88] * (0.62 + .38 * g(e)), np.minimum(e, 1) * .004 + fine * .0003, .74 + fine * .03, 4)
    # 3 pavement flags: 600 x 450 concrete, stained
    v, e, _ = cells(5, 7, .5, .007, seed=9); c = .50 + (v - .5) * .10 + mid * .030 + fine * .025 - (big > 1.3) * .03
    tile(g(c) * [1.0, .985, .95] * (0.55 + .45 * g(e)), np.minimum(e, 1) * .004 + fine * .0004, .84 + fine * .03, 3.2)
    # 4 kerb: granite
    c = .56 + noise(beta=.2, hi=120, seed=10) * .07 + mid * .02; tile(g(c) * [.98, .98, 1.0], fine * .0004, .7 + fine * .04, 2)
    # 5 grass
    bl = noise(beta=.9, ax=2.4, seed=11); c = np.stack([.20 + bl * .05 + big * .03, .30 + bl * .06 + big * .02, .09 + bl * .025], -1); tile(c, bl * .012, .95 + 0 * bl, 3)
    # 6 yards: worn concrete and tarmac
    v, e, _ = cells(2, 2, 0, .005, seed=12); c = .42 + mid * .035 + big * .03 + fine * .02; tile(g(c) * [1, .985, .95] * (.75 + .25 * g(e)), e * .003 + fine * .0005, .88 + fine * .03, 6)
    # 7 setts: 100 x 200 stone blocks
    v, e, _ = cells(10, 22, .5, .011, seed=13); hh = np.sqrt(np.clip(e, 0, 1)); c = .33 + (v - .5) * .16 + fine * .025
    tile(g(c) * [1, .97, .93] * (.42 + .58 * g(hh)), hh * .016 + fine * .0006, .62 + (1 - e) * .3, 2)
    # 8 ballast
    st = noise(beta=.6, lo=8, hi=70, seed=14); c = .37 + st * .09; tile(g(c) * [1, .94, .87], st * .02, .95 + 0 * st, 2)
    # 9 concrete (structures): board marks and streaks
    stk = noise(beta=1.6, ay=.12, seed=15); c = .55 + stk * .035 + fine * .02 + mid * .02; y = np.mgrid[0:N, 0:N][0] / N
    j = np.exp(-(((y * 4) % 1) / .012) ** 2); tile(g(c - j * .08) * [1, .985, .95], -j * .004 + fine * .0004, .86 + fine * .03, 4)
    # 10 quay stone / 11 railway brick
    v, e, _ = cells(4, 9, .5, .010, seed=16); c = .47 + (v - .5) * .16 + mid * .04 + fine * .02; tile(g(c) * [1, .93, .82] * (.5 + .5 * g(e)), np.sqrt(e) * .015 + mid * .002, .9 + fine * .02, 4)
    v, e, (r, cc) = cells(9, 27, .5, .0062, seed=17); base = rgb('#7d4a38') * (0.72 + .55 * v[..., None]) + g(mid * .02)
    tile(np.where(g(e) > .5, base, rgb('#8d857a')) * (1 - .25 * g(np.clip(-big, 0, 1))), e * .006, .92 + 0 * v, 2.05)
    # 12 river bed mud, 13 painted steel / parapet stone, 14 steel
    tile(np.stack([.27 + mid * .02, .23 + mid * .02, .17 + mid * .015], -1), mid * .01, .7 + 0 * mid, 4)
    c = .60 + mid * .03 + fine * .02; tile(g(c) * [1, .97, .9], fine * .0005, .8 + fine * .02, 3)
    tile(g(.42 + mid * .02), fine * .0002, .45 + fine * .03, 3)
    save('ground', t)
    json.dump(dict(size=[4, 4, 4, 3.2, 2, 3, 6, 2, 2, 4, 4, 2.05, 4, 3, 3], n=len(t)), open(D / 'ground.json', 'w'))

# =============================================================== facades
S = 2             # drawn at twice the size, then halved
class Bay:
    """One bay of one storey, drawn in metres from its bottom left corner."""
    def __init__(self, w, h, wall):
        self.w, self.h, self.n = w, h, N * S
        n = self.n; self.c = np.zeros((n, n, 3)); self.z = np.zeros((n, n)); self.r = np.full((n, n), .85); self.g = np.zeros((n, n))
        yy, xx = np.mgrid[0:n, 0:n]; self.X = (xx + .5) / n * w; self.Y = (n - yy - .5) / n * h
        wall(self)
    def noise(self, **k): return np.kron(noise(**k), np.ones((S, S)))
    def m(self, x0, y0, x1, y1): return (self.X >= x0) & (self.X < x1) & (self.Y >= y0) & (self.Y < y1)
    def box(self, x0, y0, x1, y1, col=None, z=None, dz=None, r=None, g=None, k=None):
        s = self.m(x0, y0, x1, y1) if k is None else k
        if col is not None: self.c[s] = rgb(col) if isinstance(col, str) else col
        if z is not None: self.z[s] = z
        if dz is not None: self.z[s] += dz
        if r is not None: self.r[s] = r
        if g is not None: self.g[s] = g
        return s
    def tint(self, s, f, z=None):
        self.c[s] *= f
        if z is not None: self.z[s] = z
    def glass(self, x0, y0, x1, y1, z=-.12, k=None):
        s = self.box(x0, y0, x1, y1, '#1c242b', z, r=.06, g=1, k=k); 
        t = (self.Y[s] - y0) / max(y1 - y0, .01); self.c[s] *= (.75 + .5 * t)[:, None]
    def shade(self, x0, y0, x1, y1, d=.10):
        """Grime and shadow under a ledge."""
        s = self.m(x0, y0, x1, y1); t = (self.Y[s] - y0) / (y1 - y0); self.c[s] *= (1 - d * 3 * t ** 2)[:, None]
    def sash(self, x, y, w, h, bars=(2, 2), frame='#e9e6dc', z=-.12, arch=0, fw=.07):
        """A sliding sash window: frame, two sashes, glazing bars; optionally a round or cambered head."""
        k = None
        if arch:
            cx, r = x + w / 2, w / 2; ry = r * arch; cy = y + h - ry
            k = self.m(x, y, x + w, y + h) & ((self.Y < cy) | (((self.X - cx) / r) ** 2 + ((self.Y - cy) / ry) ** 2 < 1))
        self.box(x, y, x + w, y + h, frame, z + .04, r=.5, g=0, k=k)
        gk = self.m(x + fw, y + fw, x + w - fw, y + h - fw)
        if arch: gk &= (self.Y < cy) | (((self.X - cx) / (r - fw)) ** 2 + ((self.Y - cy) / (ry - fw)) ** 2 < 1)
        self.glass(x, y, x + w, y + h, z, gk)
        mid = y + h * .5; b = gk & (abs(self.Y - mid) < .035); self.box(0, 0, 0, 0, frame, z + .03, r=.5, g=0, k=b)
        for i in range(1, bars[0]): self.box(0, 0, 0, 0, frame, z + .02, r=.5, g=0, k=gk & (abs(self.X - (x + w * i / bars[0])) < .015))
        for j in range(1, bars[1]):
            for q in (y + (h / 2) * j / bars[1], mid + (h / 2) * j / bars[1]): self.box(0, 0, 0, 0, frame, z + .02, r=.5, g=0, k=gk & (abs(self.Y - q) < .015))
    def done(self):
        f = lambda a: a.reshape(N, S, N, S, *a.shape[2:]).mean((1, 3))
        z = self.z; n = normals(z, (self.w, self.h)); 
        # A little shade in the corners of the relief.
        occ = np.clip((gaussian_filter(z, 14) - z) * 3.2, 0, .5); c = self.c * (1 - occ[..., None])
        n = f(n); n /= np.linalg.norm(n, axis=-1, keepdims=True); return f(c), f(self.g), n, f(self.r)

def ashlar(base='#c9b68f', course=.36, block=.9, joint=.008, rust=0, dirt=.5, seed=0):
    def f(b):
        ny = max(1, round(b.h / course)); nx = max(1, round(b.w / block)); r = np.random.default_rng(seed + 5)
        v = b.Y / b.h * ny; row = v.astype(int); u = b.X / b.w * nx + (row % 2) * .5; col = np.floor(u).astype(int) % nx
        val = r.random((ny + 1, nx))[row, col]; e = np.minimum(np.minimum(u % 1, 1 - u % 1) * b.w / nx, np.minimum(v % 1, 1 - v % 1) * b.h / ny)
        nn = b.noise(beta=1.8, lo=2, seed=seed + 1); fi = b.noise(beta=.5, seed=seed + 2); st = b.noise(beta=1.8, ay=.15, seed=seed + 3)
        b.c = rgb(base) * (0.93 + .15 * val + nn * .028 + fi * .02 - np.clip(st, 0, 2) * .05 * dirt)[..., None]
        j = np.clip(e / (joint if not rust else rust), 0, 1); b.c *= (.72 + .28 * j)[..., None]; b.z = (j - 1) * (.004 if not rust else .035) + fi * .0008; b.r[:] = .88
    return f
def brick(base='#8a4a35', mortar='#a59c8e', var=.35, seed=0):
    def f(b):
        ny = round(b.h / .075); nx = max(1, round(b.w / .225)); r = np.random.default_rng(seed + 5)
        v = b.Y / b.h * ny; row = v.astype(int); u = b.X / b.w * nx + (row % 2) * .5; col = np.floor(u).astype(int) % nx
        val = r.random((ny + 1, nx))[row, col]; e = np.minimum(np.minimum(u % 1, 1 - u % 1) * b.w / nx, np.minimum(v % 1, 1 - v % 1) * b.h / ny)
        nn = b.noise(beta=2, seed=seed + 1); j = e > .006
        b.c = np.where(j[..., None], rgb(base) * (1 - var / 2 + var * val + nn * .04)[..., None], rgb(mortar) * (.9 + nn * .04)[..., None]); b.z = np.where(j, 0, -.006); b.r[:] = .92
    return f
def plain(base, panel=None, seed=0, r=.8):
    def f(b):
        nn = b.noise(beta=2, seed=seed + 1); st = b.noise(beta=1.8, ay=.12, seed=seed + 2)
        b.c = rgb(base) * (1 + nn * .02 - np.clip(st, 0, 2) * .035)[..., None]; b.r[:] = r
        if panel:
            u, v = b.X / panel[0], b.Y / panel[1]; e = np.minimum(np.minimum(u % 1, 1 - u % 1) * panel[0], np.minimum(v % 1, 1 - v % 1) * panel[1]); j = np.clip(e / .012, 0, 1); b.c *= (.55 + .45 * j)[..., None]; b.z = (j - 1) * .012
    return f
SAND, SAND2, TRIM = '#cbb78f', '#bfa983', '#d8c8a4'

def facades():
    L = []        # (name, bay width m, storey height m, tile)
    def add(name, b): L.append((name, b.w, b.h, b.done()))
    # ---- Grainger Town: main floors with architraves and alternating heads
    for name, ped in (('georgian', True), ('georgianB', False)):
        b = Bay(3.1, 3.9, ashlar(SAND, seed=10 + ped))
        b.box(.75, .55, 2.35, 3.25, TRIM, .05); b.shade(.7, 3.25, 2.4, 3.6, .1)
        if ped:
            k = (b.Y > 3.35) & (b.Y < 3.35 + .42 * (1 - abs(b.X - 1.55) / 1.05)); b.box(.5, 3.25, 2.6, 3.36, TRIM, .16); b.box(0, 0, 0, 0, TRIM, .12, k=k)
        else: b.box(.6, 3.25, 2.5, 3.42, TRIM, .14)
        b.box(.65, .42, 2.45, .56, TRIM, .12); b.shade(.65, .1, 2.45, .42, .12); b.sash(.95, .6, 1.2, 2.55, (2, 2)); add(name, b)
    b = Bay(3.1, 3.0, ashlar(SAND, seed=14)); b.box(.85, .5, 2.25, 2.5, TRIM, .04); b.box(.75, .38, 2.35, .5, TRIM, .1); b.sash(1.0, .55, 1.1, 1.85, (2, 2)); b.box(0, 2.82, 3.1, 3.0, TRIM, .06); add('georgianTop', b)
    # ---- giant pilasters between the bays
    b = Bay(3.4, 3.9, ashlar(SAND, seed=16)); b.box(0, 0, .32, 3.9, TRIM, .16); b.box(3.08, 0, 3.4, 3.9, TRIM, .16); b.box(.95, .5, 2.45, 3.3, TRIM, .05); b.box(.8, 3.3, 2.6, 3.45, TRIM, .14); b.sash(1.12, .6, 1.16, 2.6, (2, 2)); add('pilaster', b)
    # ---- Victorian and Edwardian
    b = Bay(3.0, 3.6, brick('#8b4b37', seed=20)); b.box(.75, .5, 2.25, .66, '#c9b68f', .06); b.box(.75, 2.85, 2.25, 3.15, '#c9b68f', .04); b.sash(.9, .66, 1.2, 2.2, (2, 1)); b.box(0, 3.45, 3.0, 3.6, '#c0ab84', .06); add('victorian', b)
    b = Bay(3.4, 3.8, ashlar('#b39b74', course=.3, seed=22))
    for x in (.45, 1.8):
        k = b.m(x - .12, .6, x + 1.27, 3.4) & ((b.Y < 2.75) | (((b.X - x - .575) / .7) ** 2 + ((b.Y - 2.75) / .65) ** 2 < 1)); b.box(0, 0, 0, 0, TRIM, .06, k=k); b.sash(x, .65, 1.15, 2.6, (1, 1), arch=1)
    b.box(.3, .5, 3.1, .64, TRIM, .12); b.box(0, 3.6, 3.4, 3.8, TRIM, .10); add('venetian', b)
    b = Bay(3.6, 3.7, ashlar('#d3c8ae', course=.45, block=1.2, seed=24)); b.box(.35, .45, 3.25, 3.2, '#c4b897', -.05); b.box(.4, .5, 3.2, 3.15, '#3a4238', -.1, r=.5)
    for i in range(3): b.glass(.47 + i * .92, .57, .47 + i * .92 + .82, 2.3, -.14); b.glass(.47 + i * .92, 2.38, .47 + i * .92 + .82, 3.08, -.14)
    b.box(.3, .35, 3.3, .46, TRIM, .08); add('interwar', b)
    # ---- post-war and modern
    b = Bay(3.6, 3.5, plain('#a8a294', (3.6, 3.5), 26)); b.box(0, 1.0, 3.6, 2.75, '#5b5f5e', -.06, r=.5)
    for i in range(3): b.glass(.06 + i * 1.2, 1.08, 1.14 + i * 1.2, 2.67, -.1)
    b.box(0, .9, 3.6, 1.0, '#8d887b', .05); add('ribbon', b)
    b = Bay(3.0, 3.6, plain('#2a3238', None, 28, .3)); 
    for i in range(2): b.glass(.03 + i * 1.5, .75, 1.47 + i * 1.5, 3.55, -.03); b.box(.03 + i * 1.5, .05, 1.47 + i * 1.5, .7, '#3f4d55', -.03, r=.15, g=.45)
    for x in (0, 1.47, 2.97): b.box(x, 0, x + .05, 3.6, '#9aa1a5', .05, r=.35)
    add('curtain', b)
    b = Bay(3.6, 3.0, brick('#94573d', '#8f877b', .3, 30)); b.box(.6, .1, 2.1, 2.45, '#33373a', -.12, r=.4); b.glass(.66, .16, 1.32, 2.39, -.16); b.glass(1.38, .16, 2.04, 2.39, -.16)
    for x in np.arange(.55, 2.2, .11): b.box(x, .1, x + .02, 1.15, '#4a4f52', .05, r=.4, g=0)
    b.box(.5, 1.12, 2.2, 1.17, '#4a4f52', .06, r=.4, g=0); b.box(2.6, .9, 3.2, 2.45, '#33373a', -.1); b.glass(2.65, .95, 3.15, 2.4, -.14); add('flatsBrick', b)
    b = Bay(3.4, 3.1, plain('#d5d2c9', (1.7, 1.55), 32)); b.box(.35, .5, 1.45, 2.6, '#2d3134', -.08, r=.4); b.glass(.41, .56, 1.39, 2.54, -.12); b.box(1.9, .5, 3.1, 2.6, '#7d8a8c', -.02); b.box(2.0, .6, 2.5, 2.5, '#2d3134', -.08); b.glass(2.05, .65, 2.45, 2.45, -.12); add('cladding', b)
    b = Bay(3.4, 2.75, brick('#9a6b4c', '#9b9488', .25, 34)); b.box(.6, .8, 2.8, 2.2, '#e4e2da', -.08, r=.5); b.glass(.68, .88, 1.66, 2.12, -.12); b.glass(1.74, .88, 2.72, 2.12, -.12); b.box(0, 0, 3.4, .22, '#a7a294', .02); add('councilFlat', b)
    b = Bay(3.4, 3.5, brick('#7f4a38', '#8a8176', .4, 36)); b.box(.75, .5, 2.65, .66, '#a99775', .06); k = b.m(.68, .66, 2.72, 3.2) & ((b.Y < 2.6) | (((b.X - 1.7) / 1.02) ** 2 + ((b.Y - 2.6) / .55) ** 2 < 1)); b.box(0, 0, 0, 0, '#6a3b2c', .03, k=k); b.sash(.85, .66, 1.7, 2.3, (4, 2), '#3b4a45', arch=.45); add('warehouse', b)
    b = Bay(2.7, 2.9, brick('#96543c', '#9c9285', .3, 38)); b.box(.65, .55, 2.05, .68, '#bfb39a', .05); b.box(.65, 2.3, 2.05, 2.55, '#bfb39a', .03); b.sash(.8, .68, 1.1, 1.62, (1, 1)); add('terrace', b)
    # ---- blanks
    add('blankBrick', Bay(4, 3.6, brick('#87503b', seed=40))); add('blankStone', Bay(3.6, 3.6, ashlar(SAND2, seed=42))); add('blankPanel', Bay(3.6, 3.6, plain('#bdb8ab', (3.6, 1.8), 44)))
    b = Bay(4.8, 2.9, plain('#9c988c', None, 46)); b.box(0, 1.15, 4.8, 2.5, '#15181a', -.5, r=.9); b.box(0, 1.0, 4.8, 1.15, '#c2beb2', .04); b.box(0, 2.5, 4.8, 2.6, '#7c786d', .02)
    for x in np.arange(0, 4.8, .6): b.box(x, 1.15, x + .035, 2.0, '#8b9092', .02, r=.4)
    b.box(2.25, 0, 2.55, 2.9, '#a8a497', .06); add('carPark', b)
    # ---- ground floors
    def shop(b, frame, glassx, y0=.45, y1=3.1, door=None):
        b.box(.2, 0, b.w - .2, 3.25, frame, -.06, r=.45); b.box(.2, 0, b.w - .2, y0, frame, -.02, r=.5)
        for x0, x1 in glassx: b.glass(x0, y0 + .08, x1, y1, -.16)
        if door: b.box(door[0], .02, door[1], 2.35, frame, -.3, r=.4); b.glass(door[0] + .1, .3, door[1] - .1, 2.25, -.34); b.glass(door[0] + .05, 2.45, door[1] - .05, y1, -.2)
    b = Bay(4.2, 4.4, ashlar(SAND, seed=50)); shop(b, '#26352f', ((.4, 1.5), (2.7, 3.8)), door=(1.62, 2.58))
    for x in (0, 3.86): b.box(x, 0, x + .34, 3.75, '#2f4038', .10, r=.45); b.box(x - .03, 3.3, x + .37, 3.75, '#3c5147', .16, r=.45)
    b.box(0, 3.25, 4.2, 3.85, '#21302a', .12, r=.4); b.box(0, 3.85, 4.2, 4.0, '#d8c8a4', .26); add('shopOld', b)
    b = Bay(4.2, 4.4, ashlar(SAND, seed=52)); shop(b, '#3b1f22', ((.35, 2.6),), door=(2.75, 3.85)); b.box(0, 0, .22, 3.8, TRIM, .08); b.box(3.98, 0, 4.2, 3.8, TRIM, .08); b.box(.2, 3.25, 4.0, 3.85, '#331a1d', .08, r=.4); b.box(0, 3.85, 4.2, 4.02, TRIM, .2); add('shopOldB', b)
    b = Bay(4.8, 4.2, plain('#cfccc3', None, 54)); b.box(.12, 0, 4.68, 3.2, '#2b2e31', -.06, r=.35)
    for x0, x1 in ((.2, 1.75), (1.82, 2.98), (3.05, 4.6)): b.glass(x0, .12, x1, 3.12, -.14)
    b.box(1.82, .12, 2.98, .2, '#2b2e31', -.1); b.box(2.37, .12, 2.43, 2.4, '#85898c', -.08, r=.3, g=0); b.box(1.82, 2.4, 2.98, 2.47, '#2b2e31', -.08, g=0); b.box(0, 3.25, 4.8, 3.95, '#44484c', .1, r=.4); add('shopNew', b)
    b = Bay(3.1, 4.4, ashlar(SAND, course=.44, block=1.0, rust=.045, seed=56)); k = b.m(.85, .7, 2.25, 3.6) & ((b.Y < 2.9) | ((b.X - 1.55) ** 2 + (b.Y - 2.9) ** 2 < .49)); b.box(0, 0, 0, 0, TRIM, -.02, k=k); b.sash(.98, .8, 1.14, 2.68, (2, 2), arch=1); b.box(.8, .62, 2.3, .78, TRIM, .1); b.box(0, 0, 3.1, .5, '#a99772', .1); b.box(0, 4.1, 3.1, 4.4, TRIM, .12); add('rusticated', b)
    b = Bay(3.1, 4.4, ashlar(SAND, course=.44, block=1.0, rust=.045, seed=58)); b.box(.75, 0, 2.35, 3.5, TRIM, .06); b.box(.95, 0, 2.15, 2.6, '#243c34', -.2, r=.35)
    for x in (1.05, 1.62): 
        for y in (.25, 1.1, 1.75): b.box(x, y, x + .43, y + (.65 if y < 1 else .5), '#2d4a41', -.16)
    b.glass(.95, 2.7, 2.15, 3.35, -.2); b.box(.6, 3.5, 2.5, 3.72, TRIM, .3); b.box(0, 0, .75, .5, '#a99772', .1); b.box(2.35, 0, 3.1, .5, '#a99772', .1); b.box(0, 4.1, 3.1, 4.4, TRIM, .12); add('stoneDoor', b)
    b = Bay(4.0, 4.2, plain('#8f9496', None, 60, .4))
    for x in (.05, 1.38, 2.71): b.glass(x, .1, x + 1.24, 3.6, -.1)
    b.box(0, 3.65, 4.0, 4.2, '#6d7376', .06, r=.35); add('lobby', b)
    b = Bay(5.4, 2.9, brick('#96543c', '#9c9285', .3, 62)); b.box(.7, .55, 2.5, .68, '#bfb39a', .05); b.sash(.85, .68, 1.5, 1.72, (2, 1)); b.box(.7, 2.4, 2.5, 2.62, '#bfb39a', .03); b.box(3.5, 0, 4.6, 2.62, '#bfb39a', .03); b.box(3.62, 0, 4.48, 2.05, '#6c1f24', -.12, r=.4); b.glass(3.62, 2.1, 4.48, 2.45, -.12); add('house', b)
    b = Bay(4.2, 3.8, brick('#7f5240', '#8a8176', .35, 64)); b.box(.5, 0, 3.7, 3.0, '#70777a', -.08, r=.5); 
    for y in np.arange(.04, 3, .1): b.box(.5, y, 3.7, y + .02, '#4f5558', -.1)
    b.box(.4, 3.0, 3.8, 3.35, '#b7ac94', .04); add('shutter', b)
    b = Bay(4.6, 4.2, ashlar('#b9a580', seed=66)); b.box(.1, 0, 4.5, 3.3, '#1f2a3d', .02, r=.35); b.box(.1, 0, 4.5, .9, '#1a2333', .06, r=.4)
    for x in (.35, 1.2): b.glass(x, 1.0, x + .75, 2.9, -.05)
    b.glass(3.0, 1.0, 4.25, 2.9, -.05); b.box(2.1, 0, 2.85, 2.5, '#5a3c22', -.25, r=.35); b.glass(2.2, 1.2, 2.75, 2.3, -.28); b.box(0, 3.3, 4.6, 3.9, '#18202f', .12, r=.35); b.box(0, 3.9, 4.6, 4.02, '#c9a24a', .2, r=.35); add('pub', b)
    # ---- roofs (these tile by the metre)
    def roof(name, w, h, f): b = Bay(w, h, f); add(name, b)
    def slate(b):
        ny, nx = 14, 12; r = np.random.default_rng(70); v = b.Y / b.h * ny; row = v.astype(int); u = b.X / b.w * nx + (row % 2) * .5; col = np.floor(u).astype(int) % nx; val = r.random((ny + 1, nx))[row, col]; nn = b.noise(beta=2, seed=71)
        b.c = rgb('#4b5058') * (.8 + .38 * val + nn * .06)[..., None]; e = (v % 1); b.z = (1 - e) * .012 - ((np.minimum(u % 1, 1 - u % 1) * b.w / nx) < .006) * .008; b.c *= (1 - .4 * (e < .08))[..., None]; b.r[:] = .62
    roof('slate', 4, 4, slate)
    def felt(b): nn = b.noise(beta=1.9, seed=73); fi = b.noise(beta=.3, seed=74); b.c = rgb('#7b7a74') * (1 + nn * .07 + fi * .07)[..., None]; b.z = fi * .001 - ((b.X % 1.0) < .02) * .003; b.r[:] = .92
    roof('felt', 4, 4, felt)
    def seam(b): nn = b.noise(beta=2, seed=75); k = (b.X % .5) < .035; b.c = rgb('#8b9499') * (1 + nn * .03 + k * .12)[..., None]; b.z = k * .03; b.r[:] = .42
    roof('metal', 4, 4, seam)
    def tile(b): b.c = rgb('#8c4a35') * (.85 + .25 * b.noise(beta=1, seed=76) * .3 + .1)[..., None]; v = (b.Y / .3) % 1; b.z = np.sin(b.X / .25 * 2 * np.pi) * .015 + (1 - v) * .015; b.c *= (1 - .35 * (v < .1))[..., None]; b.r[:] = .85
    roof('tile', 4, 4.2, tile)
    save('facade', [t for *_, t in L])
    json.dump([dict(name=n, w=w, h=h) for n, w, h, _ in L], open(D / 'facade.json', 'w'))
    print(len(L), 'facade tiles', {n: i for i, (n, *_) in enumerate(L)})

if __name__ == '__main__':
    ground(); facades()
    for f in sorted(D.glob('*.webp')): print(f.name, f.stat().st_size >> 10, 'KB')
    for n, q in (('facade', 8), ('ground', 5)):
        im = Image.open(D / f'{n}-a.webp').convert('RGB'); k = im.height // N; sh = Image.new('RGB', (q * 256, -(-k // q) * 256))
        for i in range(k): sh.paste(im.crop((0, i * N, N, i * N + N)).resize((256, 256)), (i % q * 256, i // q * 256))
        sh.save(WORK / f'{n}-sheet.png')
