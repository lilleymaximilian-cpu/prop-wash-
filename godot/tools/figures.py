"""Six sculpted pedestrians, each close up and far off. The walk is done in shaders/person.gdshader.
COLOR: r = part (skin, top, trousers, hair, shoes, bag, eyes), g = limb (0 body, left and right leg, left and right arm), b = how much of the limb's swing a point takes."""
from kit import *
from sculpt import *
KINDS = dict(a=dict(top=.014, hair='short'), b=dict(slim=1, top=.012, hair='long', coat=.60), c=dict(top=.024, hair='short', hood=1, pack=1), d=dict(top=.022, hair='thin', coat=.56, tall=1), e=dict(slim=1, top=.032, hair='bun', bag=1), f=dict(top=.028, hair='hat', hood=1, coat=.74))
def parts(k):
    sl = k.get('slim', 0); wd = 1 - .10 * sl; T = k['top']; c = lambda *a: np.array(a, float)
    def m(P): Q = P.copy(); Q[..., 0] = np.abs(Q[..., 0]); return Q
    def skin(P):
        Q = m(P); f = ball(Q, (0, 1.640, .005), (.074, .106, .094)); f = smax(f, ball(Q, (0, 1.568, -.028), (.050, .056, .060)), .05); f = smax(f, capsule(Q, (0, 1.625, -.092), (0, 1.598, -.108), .008, .013), .02); f = smax(f, ball(Q, (.074, 1.612, .012), (.012, .030, .018)), .012)
        f = smax(f, capsule(Q, (0, 1.40, .015), (0, 1.56, .005), .056 - .008 * sl, .050 - .006 * sl), .035); f = smax(f, ball(Q, (0, 1.578, -.086), (.024, .008, .010)), .012); f = f - .010 * np.exp(-(((Q[..., 0] - .032) / .017) ** 2 + ((Q[..., 1] - 1.640) / .013) ** 2 + ((Q[..., 2] + .088) / .02) ** 2))
        h = smax(ball(Q, (.250 * wd, .805, -.052), (.019, .050, .034)), ball(Q, (.249 * wd, .755, -.064), (.014, .034, .024)), .02); h = smax(h, capsule(Q, (.240 * wd, .825, -.070), (.232 * wd, .785, -.092), .011, .009), .012); h = smax(h, capsule(Q, (.240 * wd, .96, -.012), (.250 * wd, .825, -.048), .026, .023), .015); return np.maximum(f, h)
    def top(P):
        Q = m(P); f = ball(Q, (0, 1.27, .004), (.165 * wd, .215, .112)); f = smax(f, ball(Q, (0, 1.05, .0), (.140 * wd, .19, .098)), .10); f = smax(f, ball(Q, (0, .945, .006), (.160 + .006 * sl, .10, .112)), .06); f = smax(f, capsule(Q, (0, 1.405, .012), (.172 * wd, 1.385, .010), .062, .055), .06)
        if sl: f = smax(f, ball(Q, (.062, 1.255, -.080), (.066, .062, .036)), .07)
        a = smax(capsule(Q, (.180 * wd, 1.375, .008), (.226 * wd, 1.125, .020), .052 - .006 * sl, .043 - .006 * sl), capsule(Q, (.226 * wd, 1.125, .020), (.249 * wd, .870, -.036), .043 - .006 * sl, .033 - .003 * sl), .02); y = Q[..., 1]
        f = smax(f, a, .035) + T; f = smin(f, y - .885, .02)
        if 'coat' in k: b = k['coat']; t = np.clip((1.02 - y) / (1.02 - b), 0, 1); r = np.sqrt((Q[..., 0] / (.158 + .042 * t)) ** 2 + ((Q[..., 2] - .004) / (.110 + .050 * t)) ** 2); f = smax(f, smin(smin((1 - r) * .13 + T, y - b, .015), 1.06 - y, .05), .03)
        f = smax(f, smin(ball(Q, (0, 1.455, .016), (.082, .038, .078)), .3 - Q[..., 0], .01), .025)          # collar
        if k.get('hood'): f = smax(f, ball(Q, (0, 1.45, .085), (.100, .070, .058)), .03)
        w = np.sin(y * 52 + 2.6 * np.sin(P[..., 0] * 19 + P[..., 2] * 13)) * np.sin(P[..., 0] * 23 + y * 11); f = f + .0018 * w * (y < 1.40)
        return f - np.clip(.004 - np.abs(P[..., 0]), 0, .004) * .8 * (P[..., 2] < 0) * (y < 1.42)
    def legs(P):
        Q = m(P); g = .004 if sl else .015; f = smax(capsule(Q, (.082, .915, .004), (.092, .50, -.012), .086, .055), capsule(Q, (.092, .50, -.012), (.094, .085, .014), .055, .038), .03); f = smax(f, ball(Q, (.030, .93, .008), (.125, .10, .108)), .05) + g
        y = Q[..., 1]; f = f + .003 * np.sin(y * 60 + 9 * P[..., 0]) * np.exp(-((y - .47) / .10) ** 2) + .004 * np.sin(y * 75) * np.exp(-((y - .13) / .05) ** 2); return smin(f, y - .075, .01)
    def shoes(P):
        Q = m(P); f = smax(ball(Q, (.095, .055, .030), (.041, .058, .056)), ball(Q, (.099, .035, -.085), (.043, .040, .098)), .05); return np.minimum(f, Q[..., 1] - .002)
    def hair(P):
        Q = m(P); y, z = Q[..., 1], Q[..., 2]; h = k['hair']; cap = ball(Q, (0, 1.660, .014), (.084, .104, .103)); edge = (z + .062) + (y - 1.655) * 1.25
        if h == 'short': return smin(cap + .004 * np.sin(P[..., 0] * 90) * np.sin(z * 70), np.minimum(edge, y - 1.572 - .05 * (z < .02)), .012)
        if h == 'thin': return smin(cap - .008, np.minimum(np.minimum(z - .012, y - 1.575), 1.0 - y * 0), .012)
        if h == 'hat': return np.maximum(smin(ball(Q, (0, 1.672, .008), (.092, .112, .110)) + .002 * np.sin(np.arctan2(P[..., 0], z) * 40), y - 1.655 + .0 * z, .010), ball(Q, (0, 1.79, .01), .030))
        s = smin(cap + .003, edge, .015)
        if h == 'bun': return np.maximum(s, ball(Q, (0, 1.715, .105), (.045, .045, .042)))
        l = smax(ball(Q, (0, 1.54, .066), (.094, .165, .050)), ball(Q, (.066, 1.55, .020), (.028, .130, .052)), .03) + .004 * np.sin(P[..., 0] * 110); return smax(s, l, .03)
    def bag(P):
        f = np.full(P.shape[:-1], -9.)
        if k.get('pack'):
            Q = m(P); f = smax(ball(Q, (0, 1.22, .205), (.145, .215, .085)), ball(Q, (0, 1.12, .275), (.105, .10, .040)), .03); f = np.maximum(f, np.minimum(.022 - np.abs(Q[..., 0] - .105), np.minimum(np.minimum(top(P) + .012, Q[..., 1] - 1.10), 1.5 - Q[..., 1])))
        if k.get('bag'): f = np.maximum(ball(P, (.262, .925, .03), (.045, .110, .125)), np.minimum(.013 - np.abs((P[..., 0] - .20) * .82 + (P[..., 1] - 1.0) * .56), np.minimum(top(P) + .009, np.minimum(P[..., 1] - 1.0, 1.42 - P[..., 1]))))
        return f
    return [skin, top, legs, hair, shoes, bag]
def ease(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def make(name, k, step, eyes=True):
    F = parts(k); f = lambda P: np.max([g(P) for g in F], 0); v, n, t = mesh(f, (-.36, -.01, -.24), (.38, 1.86, .36), step); D = np.stack([g(v) for g in F]); own = D.argmax(0)
    R = [(str(i), (lambda i: lambda v, n: (lambda D: D[i] - np.max(np.delete(D, i, 0), 0))(np.stack([g(v) for g in F])))(i)) for i in range(1, 6)]; v, n, P = paint(v, n, t, '0', R); M = Mesh(); y, x = v[:, 1], v[:, 0]; ax = np.abs(x)
    wd = 1 - .10 * k.get('slim', 0); arm = np.maximum(capsule(np.stack([ax, y, v[:, 2]], 1), (.185 * wd, 1.36, .008), (.226 * wd, 1.125, .02), .052), capsule(np.stack([ax, y, v[:, 2]], 1), (.226 * wd, 1.125, .02), (.25 * wd, .74, -.06), .05)); wa = ease(-.030 - k['top'], -.004 - k['top'] * .2, arm) * ease(.125, .165, ax) * ease(1.45, 1.33, y); wl = ease(.98, .78, y) * np.maximum(ease(.0, .035, ax), ease(.80, .70, y)) * (1 - wa)
    limb = np.where(wa > wl, np.where(x < 0, 3, 4), np.where(x < 0, 1, 2)); w = np.maximum(wa, wl)
    for m, tri in P.items():
        m = int(m); tri = orient(v, n, tri)
        if not eyes: _, _, tri, near = thin(v, n, tri, .16, 40); tri = near[tri]; tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
        u, inv = np.unique(tri, return_inverse=True); ww = w[u] * np.where((m == 1) & (limb[u] < 3), .55, 1) if 'coat' in k else w[u]; M.tri_soup('person', v[u], n[u], [(0, 0)] * len(u), inv.ravel()); b = M._b('person'); b['c'][-len(u):] = [(m / 8 + .02, l / 8 + .02, float(q), 1) for l, q in zip(limb[u], ww)]
    if eyes:
        C = lambda p: (p / 8 + .02, .02, 0, 1)
        for s in (-1, 1): M.tube('person', [V(s * .032, 1.638, -.072), V(s * .032, 1.638, -.0835)], [.0105, .0085], 10, True, C(6)); M.tube('person', [V(s * .032, 1.638, -.080), V(s * .032, 1.637, -.0852)], .0062, 8, True, C(4)); M.tube('person', [V(s * .017, 1.660, -.0925), V(s * .034, 1.664, -.089), V(s * .050, 1.658, -.078)], [.0035, .0045, .002], 5, True, C(3)); M.tube('person', [V(s * .020, 1.6435, -.084), V(s * .032, 1.6475, -.0855), V(s * .044, 1.6435, -.080)], [.003, .0042, .003], 6, True, C(0))
    M.save(name, None, False)
if __name__ == '__main__':
    for n, k in KINDS.items(): make(f'person_{n}', k, .0165); make(f'person_{n}_far', k, .036, False)
