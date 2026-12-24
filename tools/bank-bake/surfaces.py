"""Draws the bank's materials: a pattern and a height for each, all repeating every way. See run.sh."""
import sys
import numpy as np
from PIL import Image

N = 512
rng = np.random.default_rng(20)
yy, xx = np.mgrid[0:N, 0:N] / N


def lumps(fx, fy=None, r=rng):
    """Smooth random lumps, fx by fy of them across the picture."""
    fy = fy or fx
    g = r.standard_normal((fy, fx))
    u, v = xx * fx, yy * fy
    x0, y0 = np.floor(u).astype(int), np.floor(v).astype(int)
    s = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
    a, b = s(u - x0), s(v - y0)
    p = lambda i, j: g[(y0 + j) % fy, (x0 + i) % fx]
    return (p(0, 0) * (1 - a) + p(1, 0) * a) * (1 - b) + (p(0, 1) * (1 - a) + p(1, 1) * a) * b


def cloud(f, n=5, fall=0.55):
    out, k = 0, 1
    for i in range(n):
        out = out + lumps(f * 2**i) * k
        k *= fall
    return out / np.std(out)


def at(img, u, v):
    """Look `img` up at (u, v), wrapping, smoothly."""
    u, v = (u % 1) * N, (v % 1) * N
    x0, y0 = np.floor(u).astype(int), np.floor(v).astype(int)
    a, b = u - x0, v - y0
    p = lambda i, j: img[(y0 + j) % N, (x0 + i) % N]
    return (p(0, 0) * (1 - a) + p(1, 0) * a) * (1 - b) + (p(0, 1) * (1 - a) + p(1, 1) * a) * b


def blur(img, sx, sy=None):
    sy = sx if sy is None else sy
    f = np.fft.fft2(img)
    kx, ky = np.fft.fftfreq(N)[None, :], np.fft.fftfreq(N)[:, None]
    return np.real(np.fft.ifft2(f * np.exp(-2 * np.pi**2 * ((kx * sx) ** 2 + (ky * sy) ** 2))))


def grain(sx, sy=None):
    g = blur(rng.standard_normal((N, N)), sx, sy)
    return g / np.std(g)


def fit(img, spread=2.6):
    img = (img - np.mean(img)) / np.std(img)
    return np.clip(0.5 + img / (2 * spread), 0, 1)


def plaster():
    return fit(cloud(4) * 0.8 + grain(1.2) * 0.25), fit(cloud(16, 4) + grain(1.5) * 0.7)


def limestone():
    bed = lumps(3, 22) * 0.32 + lumps(5, 60) * 0.18
    pits = np.clip(grain(1.6) - 1.7, 0, 2)
    shell = np.clip(grain(2.6, 1.1) - 1.6, 0, 2)
    tone = cloud(3) * 0.75 + bed + grain(0.8) * 0.4 - pits * 1.6 + shell * 1.1
    return fit(tone), fit(cloud(24, 3) * 0.6 + grain(1.0) * 0.5 - pits * 3.2)


def marble():
    w1, w2 = cloud(2, 5), cloud(2, 5)
    u, v = xx + w1 * 0.075, yy + w2 * 0.075
    vein = 0
    for f, k, w in ((3, 1.0, 0.045), (5, 0.6, 0.03), (9, 0.35, 0.02)):
        n = at(cloud(f, 2), u, v)
        near = np.exp(-(n / w / 6) ** 2) * (0.35 + 0.65 * np.clip(lumps(4) + 0.4, 0, 1))
        vein = vein + near * k
    soft = at(cloud(2, 4), u, v)
    tone = 0.62 + soft * 0.06 - np.clip(vein, 0, 1.2) * 0.42 + grain(0.8) * 0.008
    return np.clip(tone, 0, 1), np.full((N, N), 0.5) + cloud(6, 3) * 0.05


def wood():
    # Rings cut lengthways: the grain runs along x, with a cathedral here and there.
    warp = lumps(2, 3) * 0.5 + lumps(4, 6) * 0.16
    rings = np.sin((yy * 13 + warp * 1.9) * 2 * np.pi)
    fine = grain(26, 0.7) * 0.5 + grain(60, 1.6) * 0.6
    pores = np.clip(grain(9, 0.6) - 1.35, 0, 2)
    tone = np.sign(rings) * np.abs(rings) ** 0.7 * 0.55 + fine * 0.8 + lumps(2, 5) * 0.5 - pores * 1.1
    return fit(tone), fit(fine * 0.5 - pores * 1.6)


def brushed():
    line = grain(70, 0.55) + grain(28, 0.6) * 0.5
    return fit(line * 0.8 + cloud(3, 4) * 0.55), fit(line)


def terrazzo():
    n = 620
    px, py = rng.random(n) * N, rng.random(n) * N
    size = rng.uniform(4, 13, n)
    shade = rng.choice([0.86, 0.74, 0.6, 0.3, 0.2], n)
    tone = np.full((N, N), 0.5) + cloud(5, 3) * 0.025
    gx, gy = np.meshgrid(np.arange(N), np.arange(N))
    for i in range(n):
        dx = (gx - px[i] + N / 2) % N - N / 2
        dy = (gy - py[i] + N / 2) % N - N / 2
        m = (np.abs(dx) < 18) & (np.abs(dy) < 18)
        a = np.arctan2(dy[m], dx[m])
        ph, k = rng.random() * 6.28, rng.integers(3, 6)
        edge = size[i] * (0.62 + 0.2 * np.cos(k * a + ph) + 0.1 * np.cos(2 * a + ph * 2)) - np.hypot(dx[m], dy[m])
        c = np.clip(edge, 0, 1)
        tone[m] = tone[m] * (1 - c) + shade[i] * c
    return np.clip(tone + grain(0.7) * 0.012, 0, 1), np.full((N, N), 0.5) + grain(3) * 0.06


def pile():
    tuft = np.sin(xx * 2 * np.pi * 64) * np.sin(yy * 2 * np.pi * 64)
    return fit(tuft * 0.7 + grain(1.1) * 0.9 + cloud(3, 3) * 0.18), fit(tuft + grain(1.3) * 0.8)


rows = [np.hstack(m()) for m in (plaster, limestone, marble, wood, brushed, terrazzo, pile)]
out = (np.clip(np.vstack(rows), 0, 1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(out).convert('RGB').save(sys.argv[1], quality=88, method=6)
