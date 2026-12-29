"""Overture Maps extract of the area (OpenStreetMap geometry plus ML building heights)."""
import os, sys, pyarrow.fs as pf, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq
from concurrent.futures import ThreadPoolExecutor
from common import *
LAYERS = [('buildings','building'),('buildings','building_part'),('transportation','segment'),('transportation','connector'),
          ('base','land_use'),('base','water'),('base','infrastructure'),('base','land'),('places','place')]
PAD = 0.0025
def go(a):
    th, ty = a; out = RAW / f'{ty}.parquet'
    if out.exists(): return
    px = os.environ.get('HTTPS_PROXY')
    fs = pf.S3FileSystem(anonymous=True, region='us-west-2', **({'proxy_options': px} if px else {}))
    b = lambda k: pc.field('bbox', k)
    f = (b('xmin') < LON1+PAD) & (b('xmax') > LON0-PAD) & (b('ymin') < LAT1+PAD) & (b('ymax') > LAT0-PAD)
    t = ds.dataset(f'overturemaps-us-west-2/release/{OVERTURE}/theme={th}/type={ty}/', filesystem=fs, format='parquet').to_table(filter=f)
    pq.write_table(t, out); print(ty, t.num_rows, flush=True)
if __name__ == '__main__':
    with ThreadPoolExecutor(3) as ex: list(ex.map(go, LAYERS))
