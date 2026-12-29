"""Terrain: AWS Terrain Tiles z15 (about 2.7 m), whose source here is the Environment Agency 2 m LiDAR DTM."""
import math, io, urllib.request
from PIL import Image
from common import *
Z = 15; N = 2**Z
def tx(lon): return (lon+180)/360*N
def ty(lat): return (1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*N
def mosaic():
    a, b = int(tx(LON0-.003)), int(tx(LON1+.003)); c, d = int(ty(LAT1+.002)), int(ty(LAT0-.002))
    M = np.zeros(((d-c+1)*256, (b-a+1)*256), np.float32); src = set()
    for i in range(a, b+1):
        for j in range(c, d+1):
            u = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{i}/{j}.png'
            im = np.asarray(Image.open(fetch(u, RAW/'dem'/f'{i}_{j}.png')).convert('RGB')).astype(np.float32)
            M[(j-c)*256:(j-c+1)*256, (i-a)*256:(i-a+1)*256] = im[...,0]*256+im[...,1]+im[...,2]/256-32768
    return M, a, c
def sample_grid(xs, ys):
    """Bicubic heights on a local-metre grid; rows follow ys."""
    from scipy.ndimage import map_coordinates
    M, a, c = mosaic(); X, Y = np.meshgrid(xs, ys); lon, lat = unproject(X, Y)
    px = ((lon+180)/360*N - a)*256 - .5
    py = ((1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)/2*N - c)*256 - .5
    return map_coordinates(M, [py, px], order=3, mode='nearest').astype(np.float32)
if __name__ == '__main__':
    M, *_ = mosaic(); print('dem', M.shape, M.min(), M.max())
