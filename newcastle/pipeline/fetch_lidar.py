"""Environment Agency LIDAR Composite 2022, 1 m: terrain (DTM) and last-return surface (DSM), from the agency's survey download service. Cached in data/raw."""
import io, time, zipfile
import numpy as np, requests, rasterio
from common import *

SETS = dict(dtm='lidar_composite_dtm', dsm='lidar_composite_last_return_dsm'); TILES = ('NZ2060', 'NZ2065', 'NZ2560', 'NZ2565')
E0, N0, W, H = 424861 + X0, 564425 + Y0, X1 - X0, Y1 - Y0

def download(p, t):
    f = RAW / 'lidar' / f'{p}-{t}.zip'; f.parent.mkdir(exist_ok=True)
    for k in range(4):
        if f.exists(): return f
        r = requests.get(f'https://environment.data.gov.uk/tiles/collections/survey/{p}/2022/1/{t}', timeout=300)
        if r.ok and r.content[:2] == b'PK': f.write_bytes(r.content); time.sleep(5); return f
        w = int(r.headers.get('retry-after') or 60 * (k + 1)); print(t, r.status_code, 'waiting', w, flush=True); time.sleep(w)
    raise SystemExit(f'{p} {t}: refused')

def main():
    for k, p in SETS.items():
        out = RAW / f'ea-{k}-1m.npz'
        if out.exists(): continue
        a = np.full((H, W), np.nan, 'f4')          # row 0 is the south edge; each value covers 1 m square
        for t in TILES:
            z = zipfile.ZipFile(download(p, t)); n = next(n for n in z.namelist() if n.lower().endswith(('.tif', '.tiff')))
            with rasterio.open(io.BytesIO(z.read(n))) as d:
                assert d.res == (1, 1), d.res; b = d.bounds; win = rasterio.windows.from_bounds(max(b.left, E0), max(b.bottom, N0), min(b.right, E0 + W), min(b.top, N0 + H), d.transform); q = d.read(1, window=win).astype('f4')
                q[(q < -50) | (q > 900)] = np.nan; i, j = round(max(b.left, E0) - E0), round(max(b.bottom, N0) - N0); a[j:j + q.shape[0], i:i + q.shape[1]] = q[::-1]
        np.savez_compressed(out, z=a); print(k, a.shape, 'missing', f'{np.isnan(a).mean():.2%}', 'range', np.nanmin(a), np.nanmax(a), flush=True)

if __name__ == '__main__': main()
