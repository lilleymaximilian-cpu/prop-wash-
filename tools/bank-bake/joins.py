"""Where two pieces of wall lining meet, a pixel here and there catches what's in the join: the ends of the pieces, black
because they're shut in, or the hollow behind. This lights the ends like the wall they belong to, and puts back the strips
behind the joins (dropped by the light tool as never seen), lit like the wall in front.   joins.py scene.bin light.bin"""
import struct
import sys

import numpy as np

scene, light = (open(p, 'rb').read() for p in sys.argv[1:3])
at = 0


def num(d):
    global at
    at += 4
    return struct.unpack_from('<I', d, at - 4)[0]


def rows(n, t='<f4'):
    global at
    at += n * 12
    return np.frombuffer(scene, t, n * 3, at - n * 12).reshape(n, 3)


skins = []
for _ in range(num(scene)):
    how, _out, nv, nt = (num(scene) for _ in range(4))
    skins.append((how, rows(nv), rows(nv), rows(nv), rows(nt, '<u4')))
at = 0
head = [num(light), num(light)]
counts = [(num(light), num(light)) for _ in range(head[1])]
size = [num(light), num(light)]
out = struct.pack(f'<{4 + 2 * len(counts)}I', *head, *[v for c in counts for v in c], *size)
back = alone = ends_lit = 0
for (_how, p, n, _c, ix), (nv, nt) in zip(skins, counts):
    quads = num(light)
    nbits = (nt + 31) // 32 * 4
    bits = bytearray(light[at:at + nbits])
    at += nbits
    known = [struct.unpack_from('<4I', light, at + 16 * i) for i in range(quads)]
    at += 16 * quads
    corners = light[at:at + nv * 4]
    at += nv * 4
    boxes = [(n[v], p[v:v + 4].min(0), p[v:v + 4].max(0), x, y, wh & 65535, wh >> 16) for v, x, y, wh in known]
    more = []
    joins = set()
    for t in range(nt - 1):
        v = int(ix[t][0])
        if list(ix[t]) != [v, v + 2, v + 1] or list(ix[t + 1]) != [v + 2, v + 3, v + 1]:
            continue
        a, b = p[v:v + 4].min(0), p[v:v + 4].max(0)
        # 5 cm wide, floor to ceiling or so, facing along the ground.
        side = 0 if abs(n[v][0]) > 0.99 else 2 if abs(n[v][2]) > 0.99 else 1
        along = 2 - side
        if side == 1 or abs(b[along] - a[along] - 0.05) > 0.002 or b[1] - a[1] < 0.3:
            continue
        mid = (a[along] + b[along]) / 2
        for m, c, d, x, y, w, h in boxes:
            # The piece of wall just in front, ending down the middle of the strip.
            if m @ n[v] < 0.99 or not 0.002 < (c - a) @ n[v] < 0.009 or abs(c[1] - a[1]) + abs(d[1] - b[1]) > 0.01:
                continue
            ends = [abs(c[along] - mid) < 0.002, abs(d[along] - mid) < 0.002]
            if not any(ends):
                continue
            first = p[v + 1][along] > p[v][along]  # which way the picture runs
            col = x if ends[0] == first else x + w - 2
            # Its other sides are never worth drawing (they only fight with the wall for a pixel).
            for t2 in range(nt - 1):
                v2 = int(ix[t2][0])
                if v2 == v or list(ix[t2]) != [v2, v2 + 2, v2 + 1] or not v - 24 < v2 < v + 24:
                    continue
                e = p[v2:v2 + 4]
                if (e.min(0) > np.minimum(a, a - n[v] * 0.0245) - 0.001).all() and (e.max(0) < np.maximum(b, b - n[v] * 0.0245) + 0.001).all():
                    bits[t2 >> 3] &= ~(1 << (t2 & 7)) & 255
                    bits[t2 + 1 >> 3] &= ~(1 << (t2 + 1 & 7)) & 255
            joins.add((side, round(float(c[side]), 3), round(float(mid), 3)))
            if bits[t >> 3] >> (t & 7) & 1:
                break
            more.append((v, col, y, 2 | h << 16))
            bits[t >> 3] |= 1 << (t & 7)
            bits[t + 1 >> 3] |= 1 << (t + 1 & 7)
            back += 1
            break
        else:
            alone += 1
    for i, (m, a, b, x, y, w, h) in enumerate(boxes):
        # An end: 3 cm deep, upright, facing along the wall, with a wall face of the same height starting from it.
        along = 0 if abs(m[0]) > 0.99 else 2 if abs(m[2]) > 0.99 else 1
        side = 2 - along
        if along == 1 or abs(b[side] - a[side] - 0.03) > 0.001:
            continue
        for m2, c, d, x2, y2, w2, h2 in boxes:
            if abs(m2[side]) < 0.99 or h2 != h or abs(c[1] - a[1]) + abs(d[1] - b[1]) > 0.002 or d[along] - c[along] < 0.1:
                continue
            face = c[side]
            if (side, round(float(face), 3), round(float(a[along]), 3)) not in joins:
                continue
            if abs(face - (b if m2[side] > 0 else a)[side]) > 0.001:
                continue
            if abs((d if m[along] > 0 else c)[along] - a[along]) > 0.001:
                continue
            v2 = next(k[0] for k, q in zip(known, boxes) if q[1] is c)
            first = p[v2 + 1][along] > p[v2][along]
            col = x2 if (m[along] < 0) == first else x2 + w2 - 2
            known[i] = (known[i][0], col, y2, 2 | h << 16)
            ends_lit += 1
            break
    out += struct.pack('<I', quads + len(more)) + bytes(bits)
    out += b''.join(struct.pack('<4I', *q) for q in known + more) + corners
out += light[at:]
open(sys.argv[2], 'wb').write(out)
print(f'joins in the walls: {ends_lit} ends lit, {back} strips put back, {alone} with no wall in front')
