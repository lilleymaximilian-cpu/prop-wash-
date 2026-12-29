"""Small binary mesh files, one per 128 m chunk, that the game can read straight into the graphics card.

Layout: uint32 header length, JSON header (padded to 4 bytes), then the arrays it lists.
Axes in the file are the game's: x east, y up, z south. Positions are 1/128 m from the chunk's corner.
"""
import json, struct
from common import *

Q = 128.0
class Store:
    def __init__(self):
        self.c = {}
    def key(self, x, y):
        return int((x - X0) // CHUNK), int((y - Y0) // CHUNK)
    def add(self, key, name, **arr):
        self.c.setdefault(key, {})[name] = arr
    def write(self, d, prefix):
        d.mkdir(parents=True, exist_ok=True)
        for f in d.glob(prefix + '_*.bin'): f.unlink()
        n = 0
        for (i, j), meshes in self.c.items():
            head, body, off = {}, [], 0
            for name, arr in meshes.items():
                h = {}
                for k, a in arr.items():
                    if not isinstance(a, np.ndarray): h[k] = a; continue
                    b = a.tobytes(); pad = -len(b) % 4
                    h[k] = [str(a.dtype), off, a.size]; body.append(b + b'\0' * pad); off += len(b) + pad
                head[name] = h
            hj = json.dumps(head, separators=(',', ':')).encode(); hj += b' ' * (-len(hj) % 4)
            data = struct.pack('<I', len(hj)) + hj + b''.join(body)
            (d / f'{prefix}_{i}_{j}.bin').write_bytes(data); n += len(data)
        return n

def corner(key):
    return X0 + key[0] * CHUNK, Y0 + key[1] * CHUNK

def pack_pos(key, x, y, z):
    cx, cy = corner(key)
    p = np.stack([(np.asarray(x) - cx) * Q, np.asarray(z) * Q, -(np.asarray(y) - cy) * Q], -1)
    return np.clip(np.round(p), -32768, 32767).astype(np.int16)

def pack_n(nx, ny, nz):
    n = np.stack([nx, nz, -np.asarray(ny), np.zeros_like(nx)], -1)
    return np.clip(np.round(n * 127), -127, 127).astype(np.int8)
