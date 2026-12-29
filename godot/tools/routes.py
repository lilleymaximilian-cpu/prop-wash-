"""Paths for the moving traffic: loops along the mapped roads, driving on the left."""
from geo import *; import networkx as nx, math
def main():
    G = nx.DiGraph(); ok = ('secondary', 'primary', 'trunk', 'unclassified', 'tertiary')
    for s in load('segment'):
        if s['subtype'] != 'road' or s['class'] not in ok or s['name'] in ('Tyne Bridge', 'High Level Bridge', 'Central Motorway East'): continue
        for g in getattr(s['g'], 'geoms', [s['g']]):
            c = [tuple(np.round(q, 1)) for q in g.coords]
            for a, b in zip(c, c[1:]):
                if a != b: L = math.dist(a, b); G.add_edge(a, b, weight=L); G.add_edge(b, a, weight=L)
    near = lambda x, z: min(G.nodes, key=lambda n: math.dist(n, (x, z))); out = []
    for stops in ([(-400, 122), (-120, 8), (-30, -85), (-10, -145), (200, -270), (330, -275)], [(330, -275), (200, -270), (0, -150), (-30, -85), (-120, 8), (-400, 122)], [(330, -275), (560, -285), (690, -260)], [(690, -260), (560, -285), (330, -275)]):
        p = []
        for a, b in zip(stops, stops[1:]):
            try: q = nx.shortest_path(G, near(*a), near(*b), 'weight')
            except Exception as e: print('no way', a, b); continue
            p += q if not p else q[1:]
        l = LineString(p).simplify(.3); n = int(l.length / 3); pts = []
        for i in range(n + 1):
            s = l.length * i / n; a, b = np.array(l.interpolate(max(s - 2.5, 0)).coords[0]), np.array(l.interpolate(min(s + 2.5, l.length)).coords[0]); d = (b - a) / max(np.linalg.norm(b - a), .01); w = (a + b) / 2 + np.array([d[1], -d[0]]) * 1.75; pts.append([round(float(w[0]), 2), round(H(float(w[0]), float(w[1])), 2), round(float(w[1]), 2)])
        out.append(pts); print(len(pts) * 3, 'm')
    json.dump(out, open(f'{HERE}/../assets/routes.json', 'w'))
main()
