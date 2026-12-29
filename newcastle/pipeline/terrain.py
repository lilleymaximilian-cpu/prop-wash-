"""The bare ground from the LIDAR DTM tiles, resampled on to our grid."""
import math
from functools import lru_cache
from PIL import Image
from scipy.ndimage import map_coordinates
from common import *

Z = 15
def _mosaic():
    fs = sorted((RAW / 'terrain').glob(f'{Z}-*.png'))
    xs = sorted({int(f.stem.split('-')[1]) for f in fs}); ys = sorted({int(f.stem.split('-')[2]) for f in fs})
    m = np.zeros((len(ys) * 256, len(xs) * 256), np.float32)
    for f in fs:
        _, x, y = f.stem.split('-')
        a = np.asarray(Image.open(f).convert('RGB')).astype(np.float32)
        h = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        j, i = ys.index(int(y)) * 256, xs.index(int(x)) * 256
        m[j:j + 256, i:i + 256] = h
    return m, xs[0], ys[0]

_m, _tx, _ty = _mosaic()

def dtm(x, y):
    """Ground height (m, ODN) at local positions."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    lon, lat = local_to_lonlat(x.ravel(), y.ravel())
    n = 2 ** Z
    px = ((lon + 180) / 360 * n - _tx) * 256 - 0.5
    py = ((1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n - _ty) * 256 - 0.5
    return map_coordinates(_m, [py, px], order=1, mode='nearest').reshape(x.shape)

def grid():
    gx, gy = np.meshgrid(np.arange(X0, X1 + 1, CELL), np.arange(Y0, Y1 + 1, CELL))
    return dtm(gx, gy)
