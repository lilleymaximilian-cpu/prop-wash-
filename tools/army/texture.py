"""The one repeating texture every military vehicle's surface detail comes from: red blotches, green fine grain (also the bumps), blue scratches."""
import os
import numpy as np
from PIL import Image, ImageDraw
N = 512; rng = np.random.default_rng(7)
def noise(lo, hi, p=1.0):
    f = np.fft.fftfreq(N) * N; r = np.hypot(*np.meshgrid(f, f)); a = np.where((r >= lo) & (r <= hi), 1 / np.maximum(r, 1) ** p, 0)
    q = np.real(np.fft.ifft2(a * np.exp(2j * np.pi * rng.random((N, N))))); return q / q.std()
u = lambda q, k=2.2: np.clip(q / k * .5 + .5, 0, 1)
blotch = u(noise(2, 90, 1.35)); grain = u(noise(24, 220, .55) * .75 + noise(6, 40, 1) * .5)
S = Image.new('L', (N * 2, N * 2), 0); d = ImageDraw.Draw(S)
for _ in range(210):
    x, y = rng.random(2) * N * 2; a = rng.normal(0, .5) + (np.pi / 2 if rng.random() < .25 else 0); L = rng.exponential(60) + 12; v = int(70 + 185 * rng.random() ** 2)
    for ox in (-2 * N, 0, 2 * N):
        for oy in (-2 * N, 0, 2 * N):
            X = x + ox; Y = y + oy; d.line([(X, Y), (X + np.cos(a) * L * .5, Y + np.sin(a) * L * .5 + rng.normal(0, 0)), (X + np.cos(a + .06) * L, Y + np.sin(a + .06) * L)], fill=v, width=2 if v > 190 else 1)
sc = np.asarray(S.resize((N, N), Image.BOX), float) / 255; sc = np.clip(sc * 1.9, 0, 1)
im = np.stack([blotch, grain, sc], 2)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'models', 'army'); os.makedirs(out, exist_ok=True)
Image.fromarray((im * 255).astype('u1')).save(os.path.join(out, 'wear.webp'), quality=82)
print(os.path.getsize(os.path.join(out, 'wear.webp')))
