"""Turns the drone game's sculpted supercar (public/models/towncar.bin) into a model Godot can use."""
import numpy as np
from lib import *
NAMES = ['car_paint', 'car_glass', 'car_black', 'car_carbon', 'black', 'car_drl', 'car_tail', 'steel', 'rubber', 'car_rim', 'car_caliper', 'car_marker', 'black', 'steel', 'car_glass', 'white', 'car_tail']
def main():
    buf = open(f'{HERE}/../../public/models/towncar.bin', 'rb').read(); at = 0
    for k in range(4):
        n, i = np.frombuffer(buf, 'u4', 2, at); at += 8; P = np.frombuffer(buf, 'i2', n * 4, at).reshape(-1, 4); at += n * 8; Q = np.frombuffer(buf, 'i1', n * 4, at).reshape(-1, 4); at += n * 4; I = np.frombuffer(buf, 'u4', i, at).reshape(-1, 3); at += i * 4
        M = Mesh(); mat = P[:, 3][I].max(1) if 0 else np.median(P[:, 3][I], axis=1).astype(int); pos, nor = P[:, :3] / 12000., Q[:, :3] / 127.
        for m in np.unique(mat):
            T = I[mat == m]; u, inv = np.unique(T, return_inverse=True); M.tri_soup(NAMES[m], pos[u], nor[u], pos[u][:, [0, 2]], inv.ravel())
        print(k, pos.min(0), pos.max(0)); M.save(['car_body', 'car_wheel', 'car_body_far', 'car_wheel_far'][k], None, False)
def hatch():
    buf = open(f'{HERE}/../../public/models/hatchback.bin', 'rb').read(); at = 0; X = []
    N2 = {0: 'hatch_paint', 1: 'car_glass', 2: 'car_black', 3: 'car_carbon', 4: 'black', 5: 'car_drl', 6: 'traffic_tail', 7: 'steel', 8: 'rubber', 9: 'steel', 11: 'car_marker', 12: 'black', 13: 'steel', 14: 'car_glass', 15: 'white', 23: 'steel', 24: 'traffic_tail', 25: 'white', 27: 'paint_yellow', 28: 'car_carbon', 29: 'steel'}
    for k in range(6):
        n, i = np.frombuffer(buf, 'u4', 2, at); P = np.frombuffer(buf, 'i2', n * 4, at + 8).reshape(-1, 4); at += 8 + n * 8; Q = np.frombuffer(buf, 'i1', n * 4, at).reshape(-1, 4); at += n * 4; X.append((P, Q, np.frombuffer(buf, 'u4', i, at).reshape(-1, 3))); at += i * 4
    print([ (len(x[2]), (x[0][:, :3].min(0) / 9000).round(2), (x[0][:, :3].max(0) / 9000).round(2)) for x in X])
    for lv, name in ((1, 'hatchback'), (2, 'hatchback_far')):
        M = Mesh(); body, wheel = sorted((X[lv * 2], X[lv * 2 + 1]), key=lambda x: -np.ptp(x[0][:, 2].astype(int)))
        for (P, Q, I), places in ((body, [(0, 0, 0, 1)]), (wheel, [(sx * .79, .33, z, sx) for sx in (-1, 1) for z in (-1.3, 1.3)])):
            mat = np.median(P[:, 3][I], axis=1).astype(int)
            for (x, y, z, sx) in places:
                pos = P[:, :3] / 9000. * [sx, 1, sx] + [x, y, z]; nor = Q[:, :3] / 127. * [sx, 1, sx]
                for m in np.unique(mat): u, inv = np.unique(I[mat == m], return_inverse=True); M.tri_soup(N2.get(int(m), 'car_black'), pos[u], nor[u], pos[u][:, [0, 2]], inv.ravel())
        M.save('car_' + name, None, False)
main(); hatch()
