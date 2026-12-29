"""OSTN15 transformation grid for pyproj, taken from conda-forge's proj-data (cdn.proj.org's official packaging)."""
import io, shutil, tarfile, zipfile
from common import *
NAME = 'uk_os_OSTN15_NTv2_OSGBtoETRS.tif'
def main():
    out = RAW/'proj'/NAME
    if out.exists(): return
    import zstandard
    z = fetch('https://conda.anaconda.org/conda-forge/noarch/proj-data-1.15-hd8ed1ab_0.conda', RAW/'proj'/'tmp.conda')
    with zipfile.ZipFile(z) as f:
        n = [i for i in f.namelist() if i.startswith('pkg-')][0]
        with f.open(n) as h, tarfile.open(fileobj=zstandard.ZstdDecompressor().stream_reader(h), mode='r|') as t:
            for m in t:
                if m.name.endswith(NAME): out.write_bytes(t.extractfile(m).read()); break
    z.unlink(); print('OSTN15', out.stat().st_size)
if __name__ == '__main__': main()
