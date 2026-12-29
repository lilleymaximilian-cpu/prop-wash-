"""Makes every surface texture (tileable, 1024 px): colour, normal, and roughness/occlusion. No outside images are used."""
import numpy as np, os
from PIL import Image, ImageDraw
from concurrent.futures import ProcessPoolExecutor
N = 1024; OUT = os.path.join(os.path.dirname(__file__), '../assets/tex')

def noise(seed, beta=1.0, lo=1, hi=N, ax=1.0, ay=1.0):
    """Tileable noise, mean 0, spread 1. ax/ay stretch it."""
    r = np.random.default_rng(seed); f = np.fft.fft2(r.standard_normal((N, N)))
    k = np.fft.fftfreq(N, 1 / N); kx, ky = np.meshgrid(k, k); q = np.hypot(kx * ax, ky * ay); q[0, 0] = 1
    a = q ** -beta * ((q >= lo) & (q <= hi)); a[0, 0] = 0
    z = np.real(np.fft.ifft2(f * a)); return (z - z.mean()) / z.std()

def mix(a, b, t): t = np.clip(t, 0, 1)[..., None]; return np.asarray(a) * (1 - t) + np.asarray(b) * t
def smooth(e0, e1, x): t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def save(name, col, h, rough, strength, size, ao=None):
    """h is in metres, size is the tile's size in metres."""
    px = size / N; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px); gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
    n = np.dstack([-gx * strength, gy * strength, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray((np.clip(col, 0, 1) * 255).astype('u1')).save(f'{OUT}/{name}_c.jpg', quality=93)
    Image.fromarray(((n * .5 + .5) * 255).astype('u1')).save(f'{OUT}/{name}_n.jpg', quality=96, subsampling=0)
    if ao is None: ao = np.ones_like(h)
    Image.fromarray((np.clip(np.dstack([ao, np.broadcast_to(rough, h.shape), h * 0]), 0, 1) * 255).astype('u1')).save(f'{OUT}/{name}_r.jpg', quality=92)
    print(name, flush=True)

def blocks(cols, rows, joint, seed, offset=.5, jitter=0., size=1.):
    """Running-bond layout. Gives: distance to the nearest joint (m), a random value per block, and position inside it."""
    y, x = np.mgrid[0:N, 0:N] / N; r = np.floor(y * rows).astype(int); fy = y * rows - r
    rng = np.random.default_rng(seed); shift = (r % 2) * offset
    if jitter: shift = shift + (rng.random(rows) * jitter)[r]
    u = x * cols + shift; c = np.floor(u).astype(int) % cols; fx = u - np.floor(u)
    d = np.minimum(np.minimum(fx, 1 - fx) * size / cols, np.minimum(fy, 1 - fy) * size / rows)
    return d, lambda s: np.random.default_rng(seed + s).random((rows, cols))[r, c], fx, fy

def brick(name, a, b, c, mortar, seed):
    S = 1.8; d, v, fx, fy = blocks(8, 24, .01, seed, size=S)
    edge = d + noise(seed + 1, 1, 8, 200) * .0012; m = smooth(.0035, .0075, edge)
    v1, v2 = v(1), v(2); col = mix(mix(a, b, v1), c, smooth(.8, .95, v2)); fine = noise(seed + 2, .7, 20); big = noise(seed + 3, 1.6)
    col = col * (1 + .07 * fine + .05 * noise(seed + 4, 1, 4, 60))[..., None]
    col = mix(np.asarray(mortar) * (1 + .06 * fine)[..., None], col, m) * (1 + .035 * big)[..., None]
    h = m * (.005 + .0015 * v2) + fine * .00025
    save(name, col, h, .86 + .05 * fine - .04 * v1 * m, 1.0, S, .72 + .28 * m)

def ashlar():
    S = 3.6; d, v, fx, fy = blocks(4, 12, .01, 31, jitter=.22, size=S); f = noise(32, .8, 12); b = noise(33, 1.7); bed = noise(34, 1.1, 2, 300, ax=.25, ay=2)
    m = smooth(.002, .006, d + f * .0006); col = mix([.60, .52, .40], [.72, .65, .53], v(1)); col = mix(col, [.52, .47, .39], smooth(.8, 1, v(2)) * .7)
    col = col * (1 + .045 * f + .05 * bed + .05 * b)[..., None]; col = mix(np.array([.46, .42, .35]) * (1 + .05 * f)[..., None], col, m)
    save('ashlar', col, m * .004 + f * .0004 + bed * .0004, .88 + .03 * f, 1.0, S, .8 + .2 * m)

def render():
    f = noise(41, .6, 30); b = noise(42, 1.8); st = noise(43, 1.2, 1, 200, ax=.12, ay=1)
    save('render', np.array([.83, .82, .79]) * (1 + .012 * f + .02 * b + .015 * st)[..., None], f * .0003, .8 + .03 * f, 1.0, 3)

def concrete():
    f = noise(51, .7, 15); b = noise(52, 1.7); st = noise(53, 1.2, 1, 200, ax=.15, ay=1); pores = smooth(2.3, 3, noise(54, .2, 60, 400))
    save('concrete', np.array([.55, .545, .53]) * (1 + .03 * f + .06 * b + .04 * st - .25 * pores)[..., None], f * .0003 - pores * .002, .82 + .04 * b, 1.0, 4)

def paving():
    # Modern sawn stone, 600 x 400 mm in courses: warm grey and buff mixed.
    S = 3.6; d, v, fx, fy = blocks(6, 9, .006, 61, offset=.5, size=S); f = noise(62, .5, 30); b = noise(63, 1.6); vein = noise(64, 1.4, 2, 120, ax=.4, ay=1.4)
    m = smooth(.0015, .004, d); t = v(1); col = mix([.47, .455, .43], [.58, .55, .50], t); col = mix(col, [.40, .395, .385], (v(2) > .82) * .8)
    spots = smooth(2.6, 3.0, noise(65, .9, 8, 90)); col = col * (1 + .045 * f + .05 * vein + .055 * b - .22 * spots)[..., None]
    col = mix(np.array([.25, .24, .23]), col, m); save('paving', col, m * .003 + v(3) * .0012 * m + f * .00018, .74 + .05 * f + .05 * b - .06 * t, 1.0, S, .7 + .3 * m)

def setts():
    S = 2.0; d, v, fx, fy = blocks(10, 20, .008, 71, size=S); f = noise(72, .8, 12); e = d + noise(73, 1, 6, 90) * .002; m = smooth(.003, .014, e)
    col = mix([.30, .30, .31], [.47, .45, .43], v(1)) * (1 + .10 * f)[..., None]; col = mix([.17, .16, .145], col, m)
    save('setts', col, m * .010 + f * .0006, .8 + .05 * f - .1 * m, 1.0, S, .6 + .4 * m)

def asphalt():
    S = 4.0; g = noise(81, .15, 90, 460); g2 = noise(82, .3, 40, 300); b = noise(83, 1.7); ch = smooth(.9, 1.9, g)
    col = np.array([.135, .135, .14]) * (1 + .16 * g + .10 * b)[..., None]; col = mix(col, [.36, .35, .34], ch * .45)
    save('asphalt', col, g * .0011 + g2 * .0007, .88 - .06 * ch + .04 * b, 1.0, S, .85 + .1 * np.clip(g, -1, 1))

def timber():
    S = 2.4; y, x = np.mgrid[0:N, 0:N] / N; n = 16; c = np.floor(x * n).astype(int); fx = x * n - c; r = np.random.default_rng(91); v = r.random(n)[c]
    gr = noise(92, 1.0, 2, 500, ax=.05, ay=1.0) if False else noise(92, 1.0, 2, 500, ax=1.0, ay=14); d = np.minimum(fx, 1 - fx) * S / n; m = smooth(.002, .006, d)
    col = mix([.33, .22, .14], [.50, .36, .24], v) * (1 + .13 * gr)[..., None]; save('timber', mix([.05, .04, .03], col, m), m * .008 + gr * .0003, .72 + .06 * gr, 1.0, S, .5 + .5 * m)

def slate():
    S = 3.0; d, v, fx, fy = blocks(10, 15, .004, 101, size=S); f = noise(102, .8, 10); m = smooth(.001, .004, d)
    col = mix([.17, .18, .20], [.27, .28, .30], v(1)) * (1 + .06 * f + .05 * noise(103, 1.6))[..., None]; save('slate', mix([.05, .05, .055], col, m), m * .002 + fy * .006 + f * .0004, .62 + .05 * f, 1.0, S, .7 + .3 * m)

def zinc():
    S = 4.0; y, x = np.mgrid[0:N, 0:N] / N; n = 8; fx = x * n % 1; rib = np.exp(-((fx - .5) / .02) ** 2); st = noise(112, 1.3, 1, 200, ax=.12, ay=1); f = noise(113, 1.0, 6)
    save('zinc', np.array([.46, .48, .50]) * (1 + .035 * st + .02 * f)[..., None], rib * .025, .42 + .05 * st, 1.0, S)

def panel():
    # Smooth metal or composite cladding, 1.5 x 0.75 m sheets with dark joints.
    S = 3.0; d, v, fx, fy = blocks(2, 4, .01, 121, offset=0, size=S); m = smooth(.004, .007, d); st = noise(122, 1.3, 1, 200, ax=.1, ay=1)
    save('panel', mix([.07, .07, .075], np.array([.80, .81, .82]) * (1 + .02 * st + .03 * (v(1) - .5))[..., None], m), m * .012, .36 + .04 * st + .05 * v(2), 1.0, S, .5 + .5 * m)

def grass():
    f = noise(131, .3, 40); b = noise(132, 1.5); st = noise(133, .5, 30, 500, ax=1, ay=.4)
    save('grass', mix([.10, .17, .045], [.22, .29, .09], .5 + .28 * f + .15 * st) * (1 + .10 * b)[..., None], (f + st) * .004, .95, 1.0, 3, .75 + .12 * f)

def leaves():
    # A spray of small leaves on a clear background, for tree crowns.
    r = np.random.default_rng(141); W = 1024; im = Image.new('RGBA', (W, W), (62, 92, 30, 0)); D = ImageDraw.Draw(im)
    for k in range(9):
        a = r.random() * 6.28; p = np.array([W / 2, W / 2]); q = p + np.array([np.cos(a), np.sin(a)]) * W * .4; D.line([*p, *q], fill=(70, 58, 40, 255), width=5)
    for i in range(520):
        a = r.random() * 6.28; R = W * .45 * r.random() ** .55; c = np.array([W / 2 + np.cos(a) * R, W / 2 + np.sin(a) * R]); t = a + r.normal() * .9; L = r.uniform(24, 40); w = L * r.uniform(.42, .55)
        u, v = np.array([np.cos(t), np.sin(t)]), np.array([-np.sin(t), np.cos(t)]); s = r.uniform(.55, 1.15); y = r.random()
        pts = [tuple(c + u * L * np.cos(k / 14 * 6.283) * (1 if abs(k) else 1) + v * w * np.sin(k / 14 * 6.283) * (.6 + .4 * np.cos(k / 14 * 6.283 + 2.2))) for k in range(14)]
        D.polygon(pts, fill=(int((58 + 45 * y) * s), int((96 + 34 * y) * s), int(34 * s), 255)); D.line([tuple(c - u * L * .9), tuple(c + u * L * .9)], fill=(int(120 * s), int(140 * s), int(70 * s), 255), width=2)
    im.save(f'{OUT}/leaves.png')
    print('leaves', flush=True)

def misc():
    b = noise(151, 1.4); f = noise(152, .9); Image.fromarray((np.clip(np.dstack([b * .18 + .5, f * .18 + .5, noise(153, 1.1, 1, 60) * .18 + .5]), 0, 1) * 255).astype('u1')).save(f'{OUT}/macro.png')
    # Two sets of river ripples, as a normal map.
    h = noise(161, 1.55, 3, 260, ax=1, ay=.7) * .03; px = 8 / N; n = np.dstack([-(np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px), (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px), np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray(((n * .5 + .5) * 255).astype('u1')).save(f'{OUT}/ripples.png'); print('misc', flush=True)

def brick_red(): brick('brick', [.46, .20, .13], [.56, .28, .18], [.33, .15, .12], [.55, .51, .45], 11)
def brick_buff(): brick('buff', [.66, .54, .37], [.74, .63, .46], [.55, .44, .31], [.62, .58, .50], 21)

if __name__ == '__main__':
    with ProcessPoolExecutor(4) as x:
        for r in [x.submit(f) for f in (brick_red, brick_buff, ashlar, render, concrete, paving, setts, asphalt, timber, slate, zinc, panel, grass, leaves, misc)]: r.result()
