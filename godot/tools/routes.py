"""Paths for the moving traffic: loops along the mapped roads, driving on the left."""
from geo import *; import networkx as nx, math, ground
def main():
    G = nx.DiGraph(); ground.seg = load('segment', ALL)
    for s, g, w in ground.roads():
        if s['class'] in ('service', 'motorway', 'living_street'): continue
        c = [tuple(np.round(q, 1)) for q in g.coords]
        for a, b in zip(c, c[1:]):
            if a != b: L = math.dist(a, b) * {'primary': 1, 'secondary': 1, 'trunk': 1, 'tertiary': 1.2}.get(s['class'], 1.8); G.add_edge(a, b, weight=L); G.add_edge(b, a, weight=L)
    near = lambda x, z: min(G.nodes, key=lambda n: math.dist(n, (x, z))); out = []
    for stops in ([(-400, 122), (-120, 8), (-30, -85), (-10, -145), (200, -270), (330, -275)], [(330, -275), (200, -270), (0, -150), (-30, -85), (-120, 8), (-400, 122)], [(330, -275), (560, -285), (690, -260)], [(690, -260), (560, -285), (330, -275)],
        UP := [(-400, 122), (-500, -60), (-620, -210), (-690, -330), (-640, -400), (-590, -480), (-555, -700), (-640, -920), (-790, -925), (-870, -760), (-985, -560), (-1180, -450)], UP[::-1], ACROSS := [(-1180, 135), (-1000, 45), (-870, 0), (-700, -80), (-560, -160), (-300, -235), (0, -250), (330, -275)], ACROSS[::-1], TOWN := [(-1000, -500), (-1010, -380), (-960, -260), (-900, -120), (-870, -10), (-640, -50), (-560, -150)], TOWN[::-1]):
        p = []
        for a, b in zip(stops, stops[1:]):
            try: q = nx.shortest_path(G, near(*a), near(*b), 'weight')
            except Exception as e: print('no way', a, b); continue
            p += q if not p else q[1:]
        i = 1
        while i < len(p) - 1:       # no out-and-back spurs where a stop lies just off the way through
            if p[i - 1] == p[i + 1]: del p[i:i + 2]; i = max(1, i - 1)
            else: i += 1
        q = np.array(LineString(p).simplify(.3).segmentize(6.).coords)
        for _ in range(2): q = np.vstack([q[:1], np.column_stack([q[:-1] * .75 + q[1:] * .25, q[:-1] * .25 + q[1:] * .75]).reshape(-1, 2), q[-1:]])       # round the corners
        l = LineString(q); n = int(l.length / 3); pts = []
        for i in range(n + 1):
            s = l.length * i / n; a, b = np.array(l.interpolate(max(s - 2.5, 0)).coords[0]), np.array(l.interpolate(min(s + 2.5, l.length)).coords[0]); d = (b - a) / max(np.linalg.norm(b - a), .01); w = (a + b) / 2 + np.array([d[1], -d[0]]) * 1.75; pts.append([round(float(w[0]), 2), round(H(float(w[0]), float(w[1])), 2), round(float(w[1]), 2)])
        # Keeping left on a tight left-hand bend folds the line back on itself: take the fold out, then ease the corner.
        P = [np.array([k[0], k[2]]) for k in pts]; i = 1
        while i < len(P) - 1:
            u, v = P[i] - P[i - 1], P[i + 1] - P[i]
            if u @ v <= .25 * np.linalg.norm(u) * np.linalg.norm(v) or np.linalg.norm(u) < 1.: del P[i]; i = max(1, i - 1)
            else: i += 1
        P = np.array(P); f = np.array(LineString(P).segmentize(2.).coords)
        for _ in range(4): f[1:-1] = (f[:-2] + 2 * f[1:-1] + f[2:]) / 4
        l = LineString(f); f = [l.interpolate(l.length * i / int(l.length / 3)).coords[0] for i in range(int(l.length / 3) + 1)]; pts = [[round(x, 2), round(H(x, z), 2), round(z, 2)] for x, z in f]
        out.append(pts); print(len(pts) * 3, 'm')
    json.dump(out, open(f'{HERE}/../assets/routes.json', 'w'))
main()
