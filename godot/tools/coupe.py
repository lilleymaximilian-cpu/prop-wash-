"""The player's car: a rear-engined 911 GT3 RS shape, sculpted from its published dimensions and by eye against photographs. x right, y up, -z forwards."""
from kit import *
from sculpt import *
from matplotlib.textpath import TextPath
from matplotlib.font_manager import FontProperties
U = V(0, 1, 0)
def up_quad(M, m, q, up=True):
    n = np.cross(q[1] - q[0], q[3] - q[0]); M.quad(m, *(q if (n[1] > 0) == up else q[::-1]))
FZ, RZ, FR, RR = -1.25, 1.207, .36, .36          # axles and tyre radii
wide = curve([(-2.27, .60), (-2.2, .74), (-2.05, .845), (-1.8, .905), (-1.25, .935), (-.85, .915), (-.4, .885), (.2, .885), (.6, .905), (.95, .945), (1.25, .957), (1.6, .945), (1.95, .895), (2.2, .80), (2.33, .70)])
bonnet = curve([(-2.3, .52), (-2.2, .585), (-2.05, .645), (-1.8, .715), (-1.5, .775), (-1.2, .83), (-.9, .885), (-.6, .925), (0, .915), (.6, .905), (1.1, .895), (1.6, .87), (1.95, .845), (2.12, .845), (2.2, .845), (2.33, .82)])
wing_ = curve([(-2.3, 0), (-2.15, .03), (-1.9, .095), (-1.6, .14), (-1.3, .135), (-1.0, .085), (-.7, .025), (-.4, 0), (.5, 0), (.8, .012), (1.2, .035), (1.6, .02), (2.0, 0), (2.33, 0)])
roof = curve([(-1.05, .70), (-.80, .915), (-.62, 1.03), (-.40, 1.145), (-.15, 1.242), (.08, 1.286), (.28, 1.294), (.5, 1.276), (.75, 1.226), (1.0, 1.152), (1.3, 1.045), (1.55, .955), (1.8, .885), (2.0, .84), (2.2, .78)])
belt = curve([(-1.1, .80), (-.6, .785), (0, .775), (.4, .755), (.8, .70), (1.2, .60), (1.6, .47), (2.0, .34)])
nose = curve([(.05, -2.17), (.2, -2.23), (.35, -2.265), (.5, -2.25), (.6, -2.21), (.75, -2.10)])
tail = curve([(.1, 1.95), (.2, 2.06), (.33, 2.23), (.45, 2.31), (.58, 2.325), (.68, 2.29), (.73, 2.255), (.80, 2.25), (.86, 2.23), (.95, 2.18)])
def body(P):
    x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]
    low = np.clip((.42 - y) / .3, 0, 1); side = wide(z) - .045 * low ** 2 - np.clip((y - .60) / .3, 0, 1.5) ** 2 * .055 - x          # the sides tuck in below and above the wheels
    side = side - .018 * np.exp(-((y - .47) / .10) ** 2) * np.exp(-((z + .15) / .55) ** 2)
    top = bonnet(z) + wing_(z) * np.exp(-((x - .69) / .175) ** 2) - .035 * np.clip(x / .9, 0, 1) ** 4 - y
    ends = smin((y * 0 + z) - nose(y) - .38 * np.clip(x - .15, 0, 1) ** 2.2, tail(y) - .20 * np.clip(x - .2, 0, 1) ** 2.2 - z, .02)
    f = smin(smin(side, top, .17), ends, .13); f = smin(f, y - .115, .05)
    zz = z - .42 * x ** 2 * np.clip((.4 - z) / .5, 0, 1); c = smin(belt(z) - np.clip(y - .88, 0, 1) * .60 - np.clip(y - 1.1, 0, 1) * .35 - x, (roof(zz) - .05 * (x / .6) ** 2 - y) * .86, .15)
    c = smin(c, 2.02 - z, .10); f = smax(f, smin(c, y - .7, .02), .05 + .07 * np.clip((z - .3) / .8, 0, 1))
    for wz, r in ((FZ, .392), (RZ, .408)):
        d = np.hypot(y - .355, z - wz); f = f + .014 * np.exp(-((d - r - .012) / .028) ** 2) * (x > .7) * np.clip((y - .2) / .15, 0, 1)
    for cz, cy, a, b, dep in ((.70, .66, .085, .15, .05),):      # the intake ahead of each back wheel
        q = 1 - np.sqrt(((z - cz - (y - cy) * .35) / a) ** 2 + ((y - cy) / b) ** 2); f = f - np.clip(q, 0, .5) * 2 * dep * (x > .6)
    q = smin(.46 - x, .115 - np.abs(y - .295), .03); f = f - np.clip(q, 0, .05) * 1.0 * (z < -1.9)      # the big centre intake
    q = smin(.145 - np.abs(x - .655), .10 - np.abs(y - .305), .03); f = f - np.clip(q, 0, .05) * .8 * (z < -1.8)
    for cx, a, b in ((.235, .165, .15),):      # bonnet outlets
        q = 1 - np.sqrt(((x - cx) / a) ** 4 + ((z + 1.55) / b) ** 4); f = f - np.clip(q, 0, .4) * .09 * (y > .6)
    return f
def lens(z, x, a, b, c):     # headlight outline, in the plane seen from the front and above
    pass
def on(P0, d, reach=.5):
    """The point on the bodywork reached by looking from P0 along d."""
    P0 = np.atleast_2d(np.asarray(P0, float)); d = np.asarray(d, float); t = np.linspace(0, reach, 240); F = np.stack([body(P0 + d * k) for k in t]); i = np.argmax(F > 0, 0); i = np.where((F > 0).any(0), np.maximum(i, 1), len(t) - 1); r = np.arange(len(P0)); a, b = F[i - 1, r], F[i, r]; k = t[i - 1] + (t[1] - t[0]) * np.clip(-a / np.where(b == a, 1, b - a), 0, 1); OUT = P0 + d * k[:, None]; OUT[~(F > 0).any(0)] = np.nan; return OUT
def line(M, pts, d, r=.0028, m='black', off=.0, k=5, step=.02):
    p = LineString(pts).segmentize(step); q = on(np.array(p.coords), d); q = q[~np.isnan(q[:, 0])]; [M.tube(m, a, r, k) for a in (q, q * [-1, 1, 1]) if len(q) > 2]
def words(M, text, at, h, d, mat, font, flip=False, skew=.0, base=None):
    """Lettering laid on the bodywork: at maps (across, up) to a point beside the car, d looks towards it."""
    t = TextPath((0, 0), text, size=1, prop=FontProperties(fname=font)); ps = [Polygon(q) for q in t.to_polygons() if len(q) > 3]; ps.sort(key=lambda p: -p.area); shp = Polygon()
    for p in ps: p = p.buffer(0); shp = shp.symmetric_difference(p)
    x0, y0, x1, y1 = shp.bounds; k = h / (y1 - y0)
    import mapbox_earcut as ec
    for g in polys(shp):
        g = g.segmentize(.12); R = [np.array(r.coords)[:-1] for r in (g.exterior, *g.interiors)]; Q = np.vstack(R); I = ec.triangulate_float64(Q, np.cumsum([len(r) for r in R])).astype(int); L = [at(((u - (x0 + x1) / 2) + skew * (w - y0)) * k, (w - y0) * k) for u, w in Q]; W = (on(L, d) if base is None else np.array(L)) - np.asarray(d) * .004; T = I.reshape(-1, 3); nn = np.cross(W[T[:, 1]] - W[T[:, 0]], W[T[:, 2]] - W[T[:, 0]]) @ d; T = np.where((nn > 0)[:, None], T[:, ::-1], T); M.tri_soup(mat, W, [tuple(-np.asarray(d, float))] * len(W), Q, T.ravel())
def shell(M, step):
    v, n, t = mesh(body, (-.0, .08, -2.36), (1.02, 1.36, 2.40), step); v[:, 0] = np.maximum(v[:, 0], 0); keep = ~((v[t][:, :, 0] < 1e-6).all(1)); t = t[keep]; X, Y, Z = 0, 1, 2
    n[np.abs(v[:, 0]) < 1e-4, 0] = 0
    side = outline([(-.60, .965), (-.42, 1.075), (-.16, 1.178), (.1, 1.228), (.35, 1.232), (.62, 1.19), (.80, 1.125), (.93, 1.045), (.90, .995), (.6, .968), (0, .955)], Z, Y); screen = outline([(0, -.80), (.35, -.755), (.60, -.60), (.655, -.555), (.50, -.115), (.3, -.165), (0, -.185), (-.4, -.185), (-.4, -.80)], X, Z); back = outline([(-.4, .77), (0, .77), (.38, .80), (.475, .86), (.41, 1.30), (.33, 1.53), (0, 1.56), (-.4, 1.56)], X, Z)
    d = lambda q, f: np.minimum(q, f); R = []
    R.append(('car_glass', lambda v, n: np.minimum(side(v), np.minimum((n[:, 0] - .52) * .3, (v[:, 0] - .45)))))
    R.append(('car_glass', lambda v, n: np.minimum(np.minimum(screen(v), v[:, 1] - .90), (.80 - n[:, 0]) * .3)))
    R.append(('car_glass', lambda v, n: np.minimum(back(v), v[:, 1] - .9)))
    arch = lambda v: np.minimum(np.hypot(v[:, 1] - .355, v[:, 2] - FZ) - .397, np.hypot(v[:, 1] - .355, v[:, 2] - RZ) - .413)
    R.append(('car_black', lambda v, n: np.minimum(.262 - v[:, 1] + .03 * np.clip((v[:, 2] - .2) / .6, 0, 1), np.minimum(1.0 + v[:, 2] - .0, 1.0 - v[:, 2]))))      # sills
    R.append(('car_black', lambda v, n: np.minimum(v[:, 2] - 1.55, .385 + .05 * np.clip(v[:, 0] - .55, 0, 1) * 3 - v[:, 1])))        # lower back bumper
    R.append(('car_black', lambda v, n: np.minimum(-1.62 - v[:, 2], .175 - v[:, 1])))
    q1 = outline([(.0, .185), (.43, .185), (.45, .30), (.40, .405), (0, .405), (-.4, .405), (-.4, .185)], X, Y); q2 = outline([(.52, .21), (.79, .22), (.79, .37), (.70, .40), (.53, .40)], X, Y); R.append(('car_black', lambda v, n: np.minimum(-1.85 - v[:, 2], np.maximum(q1(v), q2(v)))))
    out = outline([(.09, -1.68), (.36, -1.70), (.395, -1.62), (.385, -1.44), (.30, -1.41), (.09, -1.415)], X, Z); R.append(('car_black', lambda v, n: np.minimum(out(v), v[:, 1] - .6)))
    take = outline([(.60, .80), (.70, .83), (.755, .70), (.74, .52), (.655, .50), (.62, .64)], Z, Y); R.append(('car_black', lambda v, n: np.minimum(take(v), v[:, 0] - .7)))
    vent = outline([(-.90, .30), (-.80, .28), (-.70, .62), (-.735, .76), (-.80, .80), (-.845, .62)], Z, Y); R.append(('car_black', lambda v, n: np.minimum(vent(v), v[:, 0] - .7)))       # the cut-out behind each front wheel
    slot = outline([(.58, -1.42), (.80, -1.40), (.80, -1.05), (.60, -1.03)], X, Z); R.append(('car_black', lambda v, n: np.minimum(np.minimum(slot(v), v[:, 1] - .80), .013 - np.abs((v[:, 2] + 1.0) % .075 - .0375))))
    lc = on([[.665, 1.2, -1.93]], (0, -1, 0), 1.)[0]; lamp_ = lambda v: (1 - np.sqrt(((v[:, 0] - lc[0]) / .108) ** 2 + ((v[:, 1] - lc[1]) ** 2 + (v[:, 2] - lc[2]) ** 2) / .135 ** 2)) * .108; R.append(('black', lambda v, n: np.minimum(lamp_(v) + .010, v[:, 1] - .5))); R.append(('car_lens', lambda v, n: np.minimum(lamp_(v), v[:, 1] - .5)))
    bar_ = lambda v: np.minimum(np.minimum(.026 - np.abs(v[:, 1] - .752), v[:, 2] - 1.95), .80 - v[:, 0]); R.append(('black', lambda v, n: bar_(v) + .012)); R.append(('car_tail', lambda v, n: np.minimum(bar_(v) - .010, v[:, 0] + 1)))
    R.append(('car_black', lambda v, n: np.minimum(np.minimum(v[:, 2] - 1.60, 2.06 - v[:, 2]), np.minimum(np.minimum(.34 - v[:, 0], v[:, 1] - .8), .014 - np.abs(v[:, 2] % .055 - .0275)))))       # engine cover slats
    R.append(('car_black', lambda v, n: np.minimum(np.minimum(v[:, 2] - 2.0, v[:, 0] - .60), .024 - np.abs(v[:, 1] - .47))))
    R.append(('hole', lambda v, n: np.minimum(-arch(v), v[:, 0] - .5)))
    v, n, parts = paint(v, n, t, 'car_paint', R); parts.pop('hole', None); k = np.array([-1, 1, 1]); put(M, v, n, parts); put(M, v * k, n * k, parts)
    for wz, rad in ((FZ, .397), (RZ, .413)):          # the wheel arches behind them
        A = np.linspace(-.42, math.pi + .42, 40); E = on([[1.3, .355 + math.sin(a) * rad, wz + math.cos(a) * rad] for a in A], (-1, 0, 0), .8)
        for a, b in zip(E, E[1:]):
            for sg in (1, -1): q = [V(sg * a[0], a[1], a[2]), V(sg * b[0], b[1], b[2]), V(sg * .5, b[1], b[2]), V(sg * .5, a[1], a[2])]; M.quad('car_black', *q); M.quad('car_black', *q[::-1]); w = [V(sg * .5, .355, wz), q[3], q[2]]; [M.tri_soup('car_black', z_, [(sg, 0, 0)] * 3, [(0, 0)] * 3, (0, 1, 2)) for z_ in (w, w[::-1])]
def detail(M):
    X = np.eye(3); sides = (-1, 1)
    for s in sides:          # lamps, mirrors, wing stays, tail pipes, brakes
        c = on([[.655 , 1.2, -1.905]], (0, -1, 0), 1.)[0]
        for a, b in ((-.045, -.045), (.045, -.045), (-.045, .045), (.045, .045)): q = on([[.665 + a, 1.2, -1.93 + b * 1.15]], (0, -1, 0), 1.)[0]; nn = normals(body, q[None])[0]; q, nn = q * [s, 1, 1], nn * [s, 1, 1]; M.tube('car_drl', [q - nn * .002, q + nn * .004], .020, 14); M.tube('car_rim_blue' if 0 else 'black', [q + nn * .003, q + nn * .0045], .011, 12)
        for f in (lambda P: smax(ball(P, (s * .985, .985, -.47), (.115, .073, .062)), capsule(P, (s * .80, .93, -.42), (s * .95, .965, -.46), .020, .016), .03),):
            lo, hi = sorted((s * .76, s * 1.12)); v, n, t = mesh(f, (lo, .88, -.56), (hi, 1.08, -.36), .012); v, n, p = paint(v, n, t, 'car_paint', [('car_black', lambda v, n: np.maximum(.945 - v[:, 1], .88 - s * v[:, 0])), ('car_mirror', lambda v, n: np.minimum((n[:, 2] - .80) * .2, s * v[:, 0] - .88))]); put(M, v, n, p)
        P = [V(s * .44, .84, 1.93), V(s * .44, 1.05, 1.985), V(s * .44, 1.27, 2.05), V(s * .44, 1.375, 2.12), V(s * .44, 1.385, 2.20)]; W = [.17, .10, .075, .08, .06]          # swan necks
        for a, b, w0, w1 in zip(P, P[1:], W, W[1:]):
            q = [a + [0, 0, -w0 / 2], a + [0, 0, w0 / 2], b + [0, 0, w1 / 2], b + [0, 0, -w1 / 2]]; e = V(.008, 0, 0); M.quad('car_carbon', *[k - e for k in q]); M.quad('car_carbon', *[k + e for k in q[::-1]]); M.quad('car_carbon', q[1] - e, q[1] + e, q[2] + e, q[2] - e); M.quad('car_carbon', q[0] + e, q[0] - e, q[3] - e, q[3] + e)
        ring = ccw([(2.02, 1.225), (2.40, 1.265), (2.475, 1.36), (2.46, 1.44), (2.05, 1.345), (1.99, 1.29)]); x = s * .915         # end plates
        for e, up in ((.011, 1), (-.011, -1)): C = [V(x + e, y, z) for z, y in ring]; C = C if up > 0 else C[::-1]; nn = np.cross(C[1] - C[0], C[2] - C[0])[0] * e; C = C if nn > 0 else C[::-1]; M.tri_soup('car_carbon', C, [(up, 0, 0)] * 6, [(p[2], p[1]) for p in C], [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5])
        for (z0, y0), (z1, y1) in zip(ring, ring[1:] + ring[:1]): q = [V(x - .011, y0, z0), V(x + .011, y0, z0), V(x + .011, y1, z1), V(x - .011, y1, z1)]; M.quad('car_carbon', *q); M.quad('car_carbon', *q[::-1])
        M.tube('steel', [V(s * .062, .30, 2.14), V(s * .062, .305, 2.335)], [.052, .054], 24, False); M.tube('steel', [V(s * .062, .305, 2.335), V(s * .062, .305, 2.337), V(s * .062, .305, 2.20)], [.054, .046, .045], 24, False); M.tube('black', [V(s * .062, .305, 2.330), V(s * .062, .305, 2.3385)], .043, 20)
        for z, r in ((FZ, FR), (RZ, RR)): a = -.45 if z < 0 else math.pi + .45; A = [V(s * .80, r + math.sin(k) * .165, z + math.cos(k) * .165) for k in np.linspace(a - .42 + 0, a + .42, 7)]; M.tube('car_caliper', A, [.02, .05, .055, .055, .055, .05, .02], 8)
        for x in (.17, .30, .43, .56): M.box('car_black', V(s * x, .205, 2.08), (.012, .12, .28))
        M.box('car_black', V(s * .885, .125, -.02), (.10, .025, 1.55)); M.box('car_black', V(s * .92, .17, .62), (.03, .10, .22)); M.box('car_reverse', V(s * .70, .47, 2.215), (.10, .018, .02)); [M.box('car_black', V(s * (.80 + .02 * i), .20 + .055 * i, -2.03 + .05 * i), (.15 - .02 * i, .008, .16), [unit(V(1, .25 * s, .25 * s)), unit(V(-.25 * s, 1, 0)), unit(V(-.25 * s, 0, 1))]) for i in range(2)]
        w = on([[.52, .54, -2.6]], (0, 0, 1), 1.)[0]
    # The wing: a cambered main plane and a flap behind it.
    def foil(z0, y0, chord, a, thick, m, half):
        T = np.linspace(0, 1, 13); up = [(t, thick * (2.0 * t ** .5 * (1 - t)) - .055 * math.sin(math.pi * t)) for t in T]; dn = [(t, -.35 * thick * (2 * t ** .5 * (1 - t)) - .055 * math.sin(math.pi * t)) for t in T[::-1]]; ring = up + dn[1:-1]; pt = lambda x, p: V(x, y0 + (p[1] + 0) * chord + math.sin(a) * p[0] * chord - .02 * abs(x / half) ** 3 * 0, z0 + p[0] * chord * math.cos(a)); xs = np.linspace(-half, half, 9)
        for x0, x1 in zip(xs, xs[1:]):
            for p, q in zip(ring, ring[1:] + ring[:1]): k = [pt(x0, p), pt(x1, p), pt(x1, q), pt(x0, q)]; k = k if (np.cross(k[1] - k[0], k[3] - k[0]) @ ((k[0] + k[2]) / 2 - pt((x0 + x1) / 2, (.45, -.03)))) > 0 else k[::-1]; M.quad(m, *k)
    foil(2.01, 1.335, .33, .13, .055, 'car_black', .905); foil(2.31, 1.40, .155, .42, .05, 'car_black', .905)
    # Front splitter, plates, wipers, shut lines and the name along the doors.
    z = lambda x: -2.285 + .38 * max(0, abs(x) - .15) ** 2.2; xs = np.linspace(-.84, .84, 25)
    for a, b in zip(xs, xs[1:]): q = [V(a, .108, z(a) - .035), V(b, .108, z(b) - .035), V(b, .108, z(b) + .30), V(a, .108, z(a) + .30)]; up_quad(M, 'car_black', q); up_quad(M, 'car_black', [k - U * .02 for k in q], False); M.bar('car_black', q[0] - U * .01, q[1] - U * .01, .012, .02)
    M.box('paint_yellow', V(0, .505, 2.338), (.52, .112, .012)); M.box('black', V(0, .505, 2.333), (.545, .135, .012)); M.box('white', V(0, .315, -2.285), (.52, .112, .012))
    F = f'{HERE}/../assets/fonts/'; words(M, 'TYN 3E', lambda u, w: V(u, .468 + w, 2.350), .075, (0, 0, -1), 'black', F + 'Rajdhani-Bold.ttf', base=1); words(M, 'TYN 3E', lambda u, w: V(-u, .278 + w, -2.295), .075, (0, 0, 1), 'black', F + 'Rajdhani-Bold.ttf', base=1)
    for s in sides: words(M, 'GT3 RS', lambda u, w: V(s * 1.2, (.315 + w), -.02 - s * u), .165, (-s, 0, 0), 'car_black', F + 'Rajdhani-Bold.ttf', skew=.22)
    words(M, 'GT3 RS', lambda u, w: V(u, .632 + w, 2.6), .040, (0, 0, -1), 'car_black', F + 'Rajdhani-Bold.ttf', skew=.2)
    line(M, [(1.2, .955, -.555), (1.2, .80, -.60), (1.2, .55, -.605), (1.2, .30, -.56), (1.2, .285, -.1), (1.2, .29, .40), (1.2, .45, .52), (1.2, .70, .56), (1.2, .955, .53)], (-1, 0, 0)); line(M, [(1.2, .77, .30), (1.2, .775, .47)], (-1, 0, 0), .009, 'car_paint'); line(M, [(1.2, .755, .28), (1.2, .757, .48)], (-1, 0, 0), .004)
    line(M, [(.02, 1.4, -2.02), (.30, 1.4, -2.02), (.50, 1.4, -1.93), (.555, 1.4, -1.6), (.60, 1.4, -1.2), (.64, 1.4, -.76)], (0, -1, 0)); line(M, [(0, 1.4, -2.02), (.02, 1.4, -2.02)], (0, -1, 0)); line(M, [(0, 1.4, 1.60), (.36, 1.4, 1.58), (.47, 1.4, 1.75), (.52, 1.4, 2.16)], (0, -1, 0))
    line(M, [(.96, .62, 3.), (.60, .62, 3.), (.0, .62, 3.)], (0, 0, -1), step=.03, reach=1.) if 0 else None
    line(M, [(.02, 1.4, -.79), (.30, 1.4, -.765), (.56, 1.4, -.60)], (0, -1, 0), .006)
    for s in sides:      # roof fins and the ridge down each side of it
        q = on([[.33, 1.6, z_] for z_ in np.linspace(.02, .70, 14)], (0, -1, 0)); [M.quad('car_black', *(k if o > 0 else k[::-1])) for a, b, i in zip(q, q[1:], range(13)) for o in (1, -1) for k in [[V(s * a[0] + o * .004, a[1] - .01, a[2]), V(s * a[0] + o * .004, a[1] + .035 * min(1, i / 5), a[2]), V(s * b[0] + o * .004, b[1] + .035 * min(1, (i + 1) / 5), b[2]), V(s * b[0] + o * .004, b[1] - .01, b[2])]]]
def wheel(name, R, w, low=False):
    """Centre-lock wheel with split spokes. The outside faces +x."""
    M = Mesh(); k = 20 if low else 56; rim = 'car_rim_blue'; ax = lambda x, r, a: V(x, math.cos(a) * r, math.sin(a) * r); h = w / 2
    def spin(m, pts, k=k):
        P = np.array([[ax(x, r, a) for a in np.linspace(0, 2 * math.pi, k + 1)] for x, r in pts]); d = np.gradient(np.array(pts, float), axis=0); nn = np.stack([-d[:, 1] * -1, -d[:, 0]], 1) * [1, 1]; nn = nn / np.linalg.norm(nn, axis=1)[:, None]
        for i in range(len(pts) - 1):
            for j in range(k):
                q = [P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]]; a0, a1 = 2 * math.pi * j / k, 2 * math.pi * (j + 1) / k; N_ = [ax(nn[e][0], nn[e][1], a) for e, a in ((i, a0), (i + 1, a0), (i + 1, a1), (i, a1))]; g = np.cross(q[1] - q[0], q[3] - q[0]); N_ = [-z if z @ g < 0 else z for z in N_]; M.tri_soup(m, q, N_, [(0, 0)] * 4, (0, 1, 2, 0, 2, 3)); M.tri_soup(m, q, [-z for z in N_], [(0, 0)] * 4, (0, 2, 1, 0, 3, 2))
    rr = R - (.085 if R < .36 else .078)
    spin('rubber', [(-h * .72, rr), (-h * .98, rr + .03), (-h, R - .035), (-h * .90, R - .008), (-h * .6, R), (h * .6, R), (h * .90, R - .008), (h, R - .035), (h * .98, rr + .03), (h * .80, rr)])
    spin(rim, [(h * .80, rr), (h * .86, rr + .008), (h * .84, rr - .012), (h * .70, rr - .022), (-h * .6, rr - .035)]); spin('car_disc', [(-h * .1, rr - .034), (-h * .1, .02)]); spin('steel', [(-h * .02, .195), (h * .06, .195)]); spin('steel', [(h * .06, .195), (h * .06, .09)])
    n = 5
    for i in range(n):
        for sg in (-1, 1):
            a = 2 * math.pi * (i + sg * .17) / n; b = 2 * math.pi * (i + sg * .31) / n; c = 2 * math.pi * (i + sg * .115) / n; P = [ax(h * .46, .045, a), ax(h * .52, .12, a), ax(h * .62, (rr) * .62, a)]
            for p, q, w0 in ((P[0], P[1], .034), (P[1], P[2], .027), (P[2], ax(h * .76, rr - .010, b), .020), (P[2], ax(h * .76, rr - .010, c), .020)): M.bar(rim, p, q, w0 * 1.25, .036, up=(1, 0, 0))
    M.tube(rim, [V(h * .2, 0, 0), V(h * .58, 0, 0)], .068, 24); M.tube('car_black', [V(h * .5, 0, 0), V(h * .70, 0, 0)], [.040, .034], 6 if low else 12); M.save(name, None, False)
if __name__ == '__main__':
    import sys
    M = Mesh(); shell(M, .024); detail(M); M.save('car_body', None, False)
    wheel('car_wheel', FR, .275); wheel('car_wheel_back', RR, .325)
    M = Mesh(); shell(M, .055); M.save('car_body_far', None, False); wheel('car_wheel_far', FR, .30, True)
