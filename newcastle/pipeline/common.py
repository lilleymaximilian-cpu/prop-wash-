"""Shared settings: the area, the coordinate system and where files live."""
import os, sys
from pathlib import Path
import numpy as np
from pyproj import Transformer
from pyproj.transformer import TransformerGroup
import pyproj

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / 'data' / 'raw'          # cached downloads, never edited
WORK = ROOT / 'data' / 'work'        # intermediate results
OUT = ROOT / 'public' / 'data'       # what the game loads
for p in (RAW, WORK, OUT):
    p.mkdir(parents=True, exist_ok=True)

LAT0, LAT1, LON0, LON1 = 54.964, 54.982, -1.628, -1.596
# Local origin: Grey's Monument (OSM position), rounded to a whole metre in British National Grid.
MONUMENT = (54.973829, -1.613165)

# OSTN15 is what Ordnance Survey uses to turn GPS positions into National Grid ones (0.1 m).
# pyproj needs a separate grid download for it (cdn.proj.org); if that isn't installed we use the
# convertbng package, which has the same OSTN15 grid built in, and pyproj only as a cross-check.
pyproj.network.set_network_enabled(False)
import warnings
(RAW / 'proj').mkdir(exist_ok=True)
pyproj.datadir.append_data_dir(str(RAW / 'proj'))
warnings.filterwarnings('ignore', message='Best transformation')
_tg = TransformerGroup('EPSG:4326', 'EPSG:27700', always_xy=True)
PYPROJ_HAS_OSTN15 = bool(_tg.best_available) and (RAW / 'proj' / 'uk_os_OSTN15_NTv2_OSGBtoETRS.tif').exists()
_fwd = _tg.transformers[0]
from convertbng.cutil import convert_bng, convert_lonlat
CRS_NOTE = 'OSTN15 via pyproj' if PYPROJ_HAS_OSTN15 else 'OSTN15 via convertbng (pyproj lacks its grid here)'

def to_bng(lon, lat):
    lon, lat = np.atleast_1d(np.asarray(lon, float)), np.atleast_1d(np.asarray(lat, float))
    if PYPROJ_HAS_OSTN15:
        x, y = _fwd.transform(lon, lat)
    else:
        x, y = convert_bng(lon, lat)
    return np.asarray(x), np.asarray(y)

def pyproj_bng(lon, lat):
    return _fwd.transform(lon, lat)

_ox, _oy = to_bng(MONUMENT[1], MONUMENT[0])
ORIGIN = (round(float(_ox[0])), round(float(_oy[0])))

def to_local(lon, lat):
    """WGS84 -> metres east and north of the origin."""
    x, y = to_bng(lon, lat)
    return x - ORIGIN[0], y - ORIGIN[1]

def local_to_lonlat(x, y):
    a, b = convert_lonlat(np.atleast_1d(np.asarray(x, float)) + ORIGIN[0], np.atleast_1d(np.asarray(y, float)) + ORIGIN[1])
    return np.asarray(a), np.asarray(b)

_cx, _cy = to_local(np.array([LON0, LON1, LON0, LON1]), np.array([LAT0, LAT0, LAT1, LAT1]))
CHUNK = 128
# The square we build, on whole chunks, covering the bounding box.
import math
X0 = math.floor(_cx.min() / CHUNK) * CHUNK
X1 = math.ceil(_cx.max() / CHUNK) * CHUNK
Y0 = math.floor(_cy.min() / CHUNK) * CHUNK
Y1 = math.ceil(_cy.max() / CHUNK) * CHUNK
CELL = 4                              # height grid the ground is cut on (m)
NX, NY = (X1 - X0) // CELL + 1, (Y1 - Y0) // CELL + 1
