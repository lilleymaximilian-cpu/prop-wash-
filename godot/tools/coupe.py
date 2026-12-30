"""The player's car: a rear-engined 911 GT3 RS shape, sculpted from its published dimensions and by eye against photographs. x right, y up, -z forwards."""
import shapely, shapely.affinity
from kit import *
from sculpt import *
from matplotlib.textpath import TextPath
from matplotlib.font_manager import FontProperties
U = V(0, 1, 0); X, Y, Z = 0, 1, 2; HERE_F = f'{HERE}/../assets/fonts/'
def up_quad(M, m, q, up=True):
    n = np.cross(q[1] - q[0], q[3] - q[0]); M.quad(m, *(q if (n[1] > 0) == up else q[::-1]))
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
FZ, RZ, FR, RR = -1.25, 1.207, .352, .367          # axles and tyre radii
AF, AR = .384, .400          # wheel openings
wide = curve([(-2.35, .86), (-1.9, .915), (-1.6, .935), (-1.25, .945), (-.95, .93), (-.65, .895), (-.3, .872), (.1, .872), (.5, .892), (.85, .928), (1.2, .950), (1.6, .940), (1.95, .905), (2.3, .87)])
hood = curve([(-2.34, .55), (-2.27, .60), (-2.15, .655), (-1.95, .718), (-1.7, .785), (-1.45, .840), (-1.2, .885), (-.95, .925), (-.7, .945), (0, .93), (.6, .915), (1.0, .915), (1.4, .905), (1.7, .895), (1.88, .905), (2.0, .930), (2.055, .938), (2.075, .925), (2.10, .85), (2.2, .82), (2.34, .80)])
crest = curve([(-2.3, 0), (-2.1, .012), (-1.9, .040), (-1.65, .062), (-1.35, .058), (-1.0, .026), (-.75, 0), (.4, 0), (.8, .012), (1.2, .030), (1.6, .018), (1.95, 0), (2.3, 0)])
roof = curve([(-1.12, .80), (-1.0, .872), (-.88, .938), (-.70, 1.032), (-.5, 1.126), (-.3, 1.206), (-.12, 1.258), (.05, 1.286), (.22, 1.296), (.4, 1.288), (.65, 1.252), (.9, 1.190), (1.2, 1.096), (1.5, .994), (1.72, .915), (1.95, .82), (2.2, .72)])
belt = curve([(-1.2, .66), (-.9, .715), (-.6, .765), (-.2, .785), (.3, .780), (.7, .735), (1.0, .670), (1.3, .590), (1.6, .505), (1.9, .43)])
nose = curve([(.08, -2.20), (.16, -2.235), (.30, -2.262), (.42, -2.290), (.50, -2.290), (.57, -2.265), (.64, -2.20), (.70, -2.12), (.80, -1.92), (.95, -1.55), (1.2, -.9), (1.5, -.1)])
tail = curve([(.08, 1.88), (.2, 2.02), (.30, 2.17), (.42, 2.255), (.56, 2.285), (.66, 2.275), (.74, 2.225), (.785, 2.175), (.83, 2.150), (.88, 2.120), (.94, 2.085), (1.1, 1.99), (1.5, 1.8)])
def body(P, cut=True):
    x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]
    door = ss(-.95, -.60, z) * ss(.85, .35, z)          # 1 along the doors, 0 over the wheels
    side = wide(z) - np.clip(y - .60, 0, 1) ** 2 * (.75 + .85 * door) - np.clip(.30 - y, 0, 1) ** 2 * .8 * (1 - door)
    side = side - door * (.030 * np.exp(-((y - .46) / .12) ** 2) - .022 * ss(.30, .17, y))      # hollow door, flared sill
    fold = .690 - .115 * (z + .85); side = side - .055 * ss(-.90, -.86, z) * ss(.15, -.65, z) * ss(fold + .018, fold - .026, y) * ss(.16, .24, y)          # the step behind the front wheel
    side = side + .016 * np.exp(-((z - 1.9) / .35) ** 2) * np.exp(-((y - .60) / .05) ** 2)
    top = hood(z) + crest(z) * np.exp(-((x - .715) / (.17 + .05 * (z > 0))) ** 2) - .030 * np.clip(x / .9, 0, 1) ** 4 * (z < 1.2) - (.028 * ss(.60, .78, x)) * ss(1.75, 2.0, z) - y
    front = z - nose(y) - .293 * x ** 2 - .72 * x ** 6; back = tail(y) - .10 * x ** 2 - .42 * x ** 6 - z
    f = smin(smin(side - x, top, .15 + .05 * ss(0, -1., z)), front, .07 + .05 * ss(.5, .7, y)); f = smin(f, back, .035 + .05 * ss(.75, .5, y)); f = smin(f, y - .115 - .15 * ss(1.62, 2.10, z) * ss(.40, .75, x) - .05 * ss(1.62, 2.10, z), .03)
    zz = z - .36 * x ** 2 * ss(.3, -.4, z); up = np.clip(y - .90, 0, 1); c = smin((belt(z) - up * .40 - up ** 2 * .75 - x) * .9, (roof(zz) - .045 * (x / .55) ** 2 - y) * .87, .12)
    c = smin(smin(c, 2.0 - z, .05), zz + 1.10, .03); f = smax(f, smin(c, y - .70, .02), .035 + .10 * ss(.3, 1.2, z))
    for wz, r in ((FZ, AF), (RZ, AR)): d = np.hypot(y - .352, z - wz); f = f + .010 * np.exp(-((d - r - .010) / .022) ** 2) * (x > .7) * ss(.25, .45, y)      # rolled lip
    q = 1 - np.sqrt(((z - .700 - (y - .74) * .42) / .062) ** 2 + (np.abs(y - .735) / .155) ** 2.6); f = f - ss(0, .75, q) * .066 * (x > .6)      # intake ahead of the back wheel
    if not cut: return f
    m = smin(smin(.485 - x + np.clip(.32 - y, 0, .2) * .0, .315 - y + .10 * np.clip(x - .15, 0, 1) * .8, .02), y - .175 - .10 * np.clip(x - .33, 0, 1), .02); f = f - ss(0, .022, m) * .085 * (z < -1.9)      # mouth
    m = smin(smin(x - .545, .745 - x, .02), smin(.375 - y, y - .215, .02), .02); f = f - ss(0, .03, m) * .035 * (z < -1.6)
    m = smin(smin(x - .108 - .05 * np.clip(z + 1.70, 0, 1), .405 + .10 * (z + 1.6) - x, .015), smin(z + 1.70, -1.395 - z - .12 * (.40 - x), .015), .015); f = f - ss(0, .018, m) * (.018 + .13 * np.clip(z + 1.72, 0, .33)) * (y > .6)       # bonnet vents, deeper towards the back
    for wz, r in ((FZ, AF), (RZ, AR)): f = smin(f, np.maximum(np.hypot(y - .352, z - wz) - r, .60 - x), .010)
    return f
def on(P0, d, reach=.5):
    """The point on the bodywork reached by looking from P0 along d."""
    P0 = np.atleast_2d(np.asarray(P0, float)); d = np.asarray(d, float); t = np.linspace(0, reach, 240); F = np.stack([body(P0 + d * k) for k in t]); i = np.argmax(F > 0, 0); i = np.where((F > 0).any(0), np.maximum(i, 1), len(t) - 1); r = np.arange(len(P0)); a, b = F[i - 1, r], F[i, r]; k = t[i - 1] + (t[1] - t[0]) * np.clip(-a / np.where(b == a, 1, b - a), 0, 1); OUT = P0 + d * k[:, None]; OUT[~(F > 0).any(0)] = np.nan; return OUT
def line(M, pts, d, r=.0028, m='black', off=.0, k=5, step=.02):
    p = LineString(pts).segmentize(step); q = on(np.array(p.coords), d, 1.); q = q[~np.isnan(q[:, 0])]; [M.tube(m, a, r, k) for a in (q, q * [-1, 1, 1]) if len(q) > 2]
def words(M, text, at, h, d, mat, font, flip=False, skew=.0, base=None):
    """Lettering laid on the bodywork: at maps (across, up) to a point beside the car, d looks towards it."""
    t = TextPath((0, 0), text, size=1, prop=FontProperties(fname=font)); ps = [Polygon(q) for q in t.to_polygons() if len(q) > 3]; ps.sort(key=lambda p: -p.area); shp = Polygon()
    for p in ps: p = p.buffer(0); shp = shp.symmetric_difference(p)
    x0, y0, x1, y1 = shp.bounds; k = h / (y1 - y0)
    import mapbox_earcut as ec
    for g in polys(shp):
        g = g.segmentize(.12); R = [np.array(r.coords)[:-1] for r in (g.exterior, *g.interiors)]; Q = np.vstack(R); I = ec.triangulate_float64(Q, np.cumsum([len(r) for r in R])).astype(int); L = [at(((u - (x0 + x1) / 2) + skew * (w - y0)) * k, (w - y0) * k) for u, w in Q]; W = (on(L, d) if base is None else np.array(L)) - np.asarray(d) * .004; T = I.reshape(-1, 3); nn = np.cross(W[T[:, 1]] - W[T[:, 0]], W[T[:, 2]] - W[T[:, 0]]) @ d; T = np.where((nn > 0)[:, None], T[:, ::-1], T); M.tri_soup(mat, W, [tuple(-np.asarray(d, float))] * len(W), Q, T.ravel())
def fix(v, n, f):
    """Settles the points exactly on the surface."""
    d = f(v); return v - n * np.clip(d, -.006, .006)[:, None] * -1
side_w = [(-.655, .950), (-.55, 1.012), (-.36, 1.102), (-.16, 1.178), (.04, 1.222), (.24, 1.232), (.46, 1.212), (.68, 1.158), (.86, 1.090), (.985, 1.022), (1.00, .990), (.93, .968), (.6, .945), (.1, .932), (-.4, .930)]
def grow(p, r): q = Polygon(p).buffer(r, join_style=1); return list(q.exterior.coords)[:-1]
screen_w = [(-.5, -.955), (0, -.955), (.33, -.905), (.60, -.775), (.635, -.725), (.525, -.175), (.505, -.120), (.30, -.155), (0, -.170), (-.5, -.170)]
back_w = [(-.5, .735), (0, .735), (.36, .755), (.455, .80), (.468, .86), (.385, 1.44), (.36, 1.52), (0, 1.55), (-.5, 1.55)]
lidc = [(-.4, 1.575), (0, 1.575), (.355, 1.55), (.375, 1.60), (.40, 1.86), (.38, 1.90), (0, 1.925), (-.4, 1.925)]
def windows(e=0.):
    a, b, c = outline(grow(side_w, e) if e else side_w, Z, Y), outline(grow(screen_w, e) if e else screen_w, X, Z), outline(grow(back_w, e) if e else back_w, X, Z)
    return (lambda v, n: np.minimum(a(v), np.minimum((n[:, 0] - .45) * .3, v[:, 0] - .45)), lambda v, n: np.minimum(np.minimum(b(v), v[:, 1] - .905), (.86 - n[:, 0]) * .3), lambda v, n: np.minimum(c(v), v[:, 1] - .9))
LC = V(.700, 0, -1.945)
def lampframe():
    c = on([[LC[0], 1.3, LC[2]]], (0, -1, 0), 1.)[0]; n = normals(body, c[None])[0]; u = unit(np.cross(U, n)); return c, n, u, np.cross(n, u)
def lamp_(v):
    c, n, u, w = lampframe(); d = v - c; return (1 - np.sqrt((d @ u / .128) ** 2 + (np.abs(d @ w) / .172) ** 2)) * .14
def shell(M, step, inside=True):
    v, n, t = mesh(body, (0., .08, -2.36), (1.02, 1.36, 2.36), step); v[:, 0] = np.maximum(v[:, 0], 0); keep = ~((v[t][:, :, 0] < 1e-6).all(1)); t = t[keep]; n[np.abs(v[:, 0]) < 1e-4, 0] = 0
    for wz, r in ((FZ, AF), (RZ, AR)):      # true circles for the wheel openings
        d = np.hypot(v[:, 1] - .352, v[:, 2] - wz); m = (np.abs(d - r) < step * .6) & (v[:, 0] > .62); v[m, 1] = .352 + (v[m, 1] - .352) * r / d[m]; v[m, 2] = wz + (v[m, 2] - wz) * r / d[m]
    lo = np.minimum; R = []; x_, y_, z_ = (lambda v: v[:, 0]), (lambda v: v[:, 1]), (lambda v: v[:, 2])
    for a, b in zip(windows(.014), windows()): R += [('car_black', a)]
    for b in windows(): R.append(('car_glass', b))
    R.append(('car_black', lambda v, n: lo(windows()[0](v, n) + .002, .012 - np.abs(v[:, 2] - .47 - (v[:, 1] - 1.05) * .32))))      # door pillar
    lid = outline(lidc, X, Z); R.append(('car_black', lambda v, n: lo(lid(v), v[:, 1] - .85)))
    # Black lower bumpers, front and back.
    fb = outline([(-.5, .345), (0, .345), (.26, .350), (.46, .385), (.60, .428), (.785, .432), (.800, .36), (.862, .16), (.99, .15), (.99, 0), (-.5, 0)], X, Y); R.append(('car_trim', lambda v, n: lo(fb(v), -1.62 - v[:, 2])))
    rb = outline([(-.5, .612), (0, .612), (.56, .605), (.64, .565), (.735, .36), (.80, .285), (1.1, .262), (1.1, 0), (-.5, 0)], X, Y); R.append(('car_trim', lambda v, n: lo(rb(v), v[:, 2] - 1.62)))
    mouth = lambda v: lo(lo(.480 - v[:, 0], .312 - v[:, 1] + .08 * np.clip(v[:, 0] - .15, 0, 1)), lo(v[:, 1] - .178 - .1 * np.clip(v[:, 0] - .33, 0, 1), -1.9 - v[:, 2])); R.append(('car_mesh', lambda v, n: lo(mouth(v), .9 - np.abs(n[:, 1]))))
    R.append(('car_mesh', lambda v, n: lo(lo(lo(v[:, 0] - .565, .725 - v[:, 0]), lo(.360 - v[:, 1], v[:, 1] - .230)), -1.6 - v[:, 2])))
    R.append(('car_trim', lambda v, n: lo(.172 + .02 * np.clip(v[:, 2], 0, 1) - v[:, 1], lo(.95 + v[:, 2], .9 - v[:, 2]))))      # sill edge
    R.append(('car_trim', lambda v, n: lo(lo(.30 - v[:, 1], v[:, 0] - .6), np.maximum(lo(v[:, 2] + 1.75, -1.5 - v[:, 2]), lo(v[:, 2] - 1.5, 1.80 - v[:, 2])))))
    # Vents: bonnet, tops of the wings, ahead of the back wheels.
    R.append(('car_black', lambda v, n: lo(lo(lo(v[:, 0] - .112 - .05 * np.clip(v[:, 2] + 1.70, 0, 1), .400 + .10 * (v[:, 2] + 1.6) - v[:, 0]), lo(v[:, 2] + 1.695, -1.385 - v[:, 2] - .12 * (.40 - v[:, 0]))), v[:, 1] - .6)))
    lou = outline([(.60, -1.36), (.78, -1.42), (.95, -1.36), (.95, -1.12), (.83, -1.05), (.66, -1.00), (.585, -1.06), (.70, -1.17), (.70, -1.25)], X, Z); R.append(('car_black', lambda v, n: lo(lou(v), v[:, 1] - .752)))
    R.append(('car_black', lambda v, n: lo((1 - np.sqrt(((v[:, 2] - .700 - (v[:, 1] - .74) * .42) / .056) ** 2 + (np.abs(v[:, 1] - .735) / .148) ** 2.6) - .10) * .06, v[:, 0] - .6)))
    fold = lambda v: .690 - .115 * (v[:, 2] + .85); R.append(('car_black', lambda v, n: lo(lo(v[:, 2] + .90, -.735 + .10 * (v[:, 1] - .4) - v[:, 2]), lo(fold(v) - .012 - v[:, 1], v[:, 0] - .6))))
    # Lamps.
    R.append(('black', lambda v, n: lo(lamp_(v) + .007, v[:, 1] - .4))); R.append(('car_lens', lambda v, n: lo(lamp_(v), v[:, 1] - .4)))
    R.append(('black', lambda v, n: lo(lo(.0135 - np.abs(v[:, 1] - .447 + .03 * (v[:, 0] - .65)), lo(v[:, 0] - .505, .765 - v[:, 0])), -1.6 - v[:, 2]))); R.append(('car_drl', lambda v, n: lo(lo(.0055 - np.abs(v[:, 1] - .449 + .03 * (v[:, 0] - .65)), lo(v[:, 0] - .515, .755 - v[:, 0])), -1.6 - v[:, 2])))
    ly = lambda v: .800 - .045 * np.clip(v[:, 0] - .5, 0, 1); taper = lambda v: .034 * ss(1.76, 1.96, v[:, 2]); R.append(('black', lambda v, n: lo(taper(v) * (.55 + .45 * ss(.45, .62, v[:, 0])) - np.abs(v[:, 1] - ly(v) + .012), v[:, 2] - 1.77)))
    R.append(('car_tail', lambda v, n: lo(.0085 - np.abs(v[:, 1] - ly(v) - .006), v[:, 2] - 1.86))); R.append(('car_tail', lambda v, n: lo(lo(.0065 - np.abs(v[:, 1] - ly(v) + .024), lo(v[:, 0] - .56, .80 - v[:, 0])), v[:, 2] - 1.90)))
    R.append(('car_reflector', lambda v, n: lo(lo(.020 - np.abs(v[:, 1] - .425 - .05 * (v[:, 0] - .6)), lo(v[:, 0] - .50, .700 - v[:, 0])), v[:, 2] - 1.9)))
    R.append(('car_black', lambda v, n: lo(np.maximum(AF + .003 - np.hypot(v[:, 1] - .352, v[:, 2] - FZ), AR + .003 - np.hypot(v[:, 1] - .352, v[:, 2] - RZ)), v[:, 0] - .5)))      # inside the wheel arches
    v, n, parts = paint(v, n, t, 'car_paint', R); k = np.array([-1, 1, 1])
    for m, tri in parts.items(): a, b, c, _ = thin(v, n, tri, .16 if inside else .5); put(M, a, b, {m: c}); put(M, a * k, b * k, {m: c})
    if not inside: return
    g = lambda P: smin(smin(body(P, False) - .035, P[..., 1] - .30, .05), smin(P[..., 2] + 1.02 - .24 * ss(.82, .70, P[..., 1]), 1.62 - P[..., 2], .05), .03)
    v, n, t = mesh(g, (0., .25, -1.1), (1., 1.32, 1.7), .035); v[:, 0] = np.maximum(v[:, 0], 0); W = windows(-.004); o = v + n * .035; v, n, parts = paint(v, n, t, 'car_cabin', [('hole', lambda v, n, w=w: w(v + n * .035, n)) for w in W]); q = orient(v, -n, parts['car_cabin'])
    for k in (1, -1): put(M, v * [k, 1, 1], -n * [k, 1, 1], {'car_cabin': q})
def blade(M, ring, x0, x1, m='car_trim'):
    """A plate cut to a (z, y) outline between two distances from the middle, on both sides of the car."""
    ring = ccw(ring); P = Polygon(ring); T = [k for k in shapely.constrained_delaunay_triangles(P).geoms]
    for s in (-1, 1):
        for x, w in ((x0, -1), (x1, 1)):
            for k in T:
                q = [V(s * (x(z, y) if callable(x) else x), y, z) for z, y in list(k.exterior.coords)[:3]]; nn = np.cross(q[1] - q[0], q[2] - q[0]); q = q if nn[0] * s * w > 0 else q[::-1]; M.tri_soup(m, q, [(s * w, 0, 0)] * 3, [(p[2], p[1]) for p in q], (0, 1, 2))
        for a, b in zip(ring, ring[1:] + ring[:1]):
            f = lambda x, p: V(s * (x(*p) if callable(x) else x), p[1], p[0]); q = [f(x0, a), f(x1, a), f(x1, b), f(x0, b)]; M.quad(m, *q); M.quad(m, *q[::-1])
def foil(M, z0, y0, chord, a, thick, m, half, under=None, droop=0.):
    T = np.linspace(0, 1, 15); c = lambda t: -.07 * math.sin(math.pi * t); pt = lambda x, t, h: V(x, y0 + h * chord + math.sin(a) * t * chord - droop * (x / half) ** 2, z0 + t * chord * math.cos(a)); th = lambda t: thick * 2.6 * math.sqrt(t) * (1 - t) + .004; xs = np.linspace(-half, half, 13)
    for x0, x1 in zip(xs, xs[1:]):
        for t0, t1 in zip(T, T[1:]):
            for sg, mm in ((1, m), (-.55, under or m)): q = [pt(x0, t0, c(t0) + sg * th(t0)), pt(x1, t0, c(t0) + sg * th(t0)), pt(x1, t1, c(t1) + sg * th(t1)), pt(x0, t1, c(t1) + sg * th(t1))]; up_quad(M, mm, q, sg > 0)
        for t in (0, 1): q = [pt(x0, t, c(t) - .55 * th(t)), pt(x1, t, c(t) - .55 * th(t)), pt(x1, t, c(t) + th(t)), pt(x0, t, c(t) + th(t))]; M.quad(m, *q); M.quad(m, *q[::-1])
def detail(M):
    sides = (-1, 1); K = 'car_trim'
    c, n, u, w = lampframe()
    for s in sides:
        m = V(s, 1, 1); L = lambda a, b, h: (lambda p: p * m)(on([c + u * a + w * b + n * .2], -n, .5)[0] + n * h)
        N = n * m; M.tube('alu_grey', [L(math.cos(t) * .111, math.sin(t) * .150, .001) for t in np.linspace(0, 2 * math.pi, 41)], .0030, 6, False)
        for a, b in ((-.045, .040), (.045, .040), (-.045, -.050), (.045, -.050)): p = L(a, b, .0015); M.tube('car_drl', [p, p + N * .002], .0125, 12)
        p = L(0, -.005, .001); M.tube('alu_grey', [p, p + N * .002], .042, 20); M.tube('car_lens', [p, p + N * .0035], .036, 20)
        # Mirror
        f = lambda P: smax(smin(ball(P, (s * .970, .985, -.500), (.120, .060, .078)), .055 - (P[..., 2] + .500), .02), capsule(P, (s * .775, .925, -.52), (s * .915, .950, -.505), .020, .015), .025)
        lo, hi = sorted((s * .74, s * 1.11)); v, nn, t = mesh(f, (lo, .88, -.60), (hi, 1.08, -.40), .009); v, nn, p = paint(v, nn, t, 'car_paint', [('car_black', lambda v, n: np.maximum(.955 - v[:, 1], .865 - s * v[:, 0])), ('car_mirror', lambda v, n: np.minimum((n[:, 2] - .86) * .2, s * v[:, 0] - .86))]); put(M, v, nn, p)
        # Swan-neck wing stays: a thick front leg that hooks over the wing, and a brace behind.
        P = [V(s * .33, .900, 1.60), V(s * .33, 1.10, 1.715), V(s * .33, 1.303, 1.815), V(s * .33, 1.408, 1.88), V(s * .33, 1.435, 1.965), V(s * .33, 1.418, 2.06)]; W = [.085, .072, .060, .052, .046, .03]
        B = [V(s * .33, .90, 1.80), V(s * .33, 1.303, 1.845)]
        for Q, ww, e in ((P, W, .0095), (B, [.050, .036], .0075)):
            for a, b, w0, w1 in zip(Q, Q[1:], ww, ww[1:]):
                d = unit(b - a); g = np.cross(d, V(1, 0, 0)); q = [a - g * w0 / 2, a + g * w0 / 2, b + g * w1 / 2, b - g * w1 / 2]; e_ = V(e, 0, 0)
                for z in (1, -1): r = [k + e_ * z for k in q]; r = r if np.cross(r[1] - r[0], r[2] - r[0])[0] * z > 0 else r[::-1]; M.quad(K, *r)
                for i, j in ((0, 3), (1, 2)): r = [q[i] - e_, q[i] + e_, q[j] + e_, q[j] - e_]; M.quad(K, *r); M.quad(K, *r[::-1])
        M.tube('alu_dark', [V(s * .056, .290, 2.10), V(s * .056, .298, 2.285), V(s * .056, .298, 2.290), V(s * .056, .298, 2.282)], [.047, .050, .047, .042], 26, False); M.tube('black', [V(s * .056, .296, 2.20), V(s * .056, .298, 2.281)], .043, 22)
        for z, r, a0 in ((FZ, FR, .25), (RZ, RR, math.pi - .25)): A = [V(s * .775, .355 + math.sin(k) * .158, z + math.cos(k) * .158) for k in np.linspace(a0 - .55, a0 + .55, 9)]; M.tube('car_caliper', A, [.018, .048, .052, .052, .052, .052, .052, .048, .018], 8)
        for i, x in enumerate((.16, .29, .42, .55)): z = 2.20 - .05 * i; q = [V(s * x, .235, z - .30), V(s * x, .235, z), V(s * x, .135, z - .05), V(s * x, .145, z - .30)]; M.quad(K, *q); M.quad(K, *q[::-1])
    foil(M, 1.850, 1.345, .315, .085, .050, 'car_paint', .895, 'car_paint'); foil(M, 2.145, 1.391, .175, .30, .045, K, .895)
    blade(M, [(1.815, 1.273), (1.86, 1.235), (2.05, 1.235), (2.30, 1.308), (2.352, 1.358), (2.352, 1.465), (2.325, 1.481), (1.95, 1.398), (1.815, 1.358)], .893, .908)
    # Air blades: in front of and behind the front wheels, behind the back wheels; sills and splitter.
    fl = lambda z, y: float(wide(z)) - .010 - .02 * max(0, .3 - y) - .11 * max(0, (-1.66 - z)) ; blade(M, [(-1.80, .125), (-1.575, .125), (-1.628, .28), (-1.632, .40), (-1.605, .545), (-1.655, .565), (-1.735, .53)], lambda z, y: fl(z, y) - .03, lambda z, y: fl(z, y) + .004)
    blade(M, [(-.868, .150), (-.755, .125), (-.690, .150), (-.700, .30), (-.745, .47), (-.790, .610), (-.850, .628)], .875, .918)
    rl = lambda z, y: .942 - .10 * max(0, z - 1.66) - .02 * max(0, .4 - y); blade(M, [(1.590, .200), (1.800, .200), (1.790, .33), (1.730, .600), (1.690, .590), (1.600, .580), (1.580, .52), (1.592, .42)], lambda z, y: rl(z, y) - .05, lambda z, y: rl(z, y) + .006)
    blade(M, [(-.76, .112), (.80, .112), (.80, .138), (-.76, .138)], .80, .935); blade(M, [(.62, .138), (.80, .138), (.80, .250), (.74, .250)], .905, .925)
    zf = lambda x: -2.262 + .293 * x * x + .72 * abs(x) ** 6; xs = np.linspace(-.90, .90, 41)
    for a, b in zip(xs, xs[1:]):
        q = [V(a, .118, zf(a) - .040), V(b, .118, zf(b) - .040), V(b, .118, zf(b) + .28), V(a, .118, zf(a) + .28)]; up_quad(M, K, q); up_quad(M, K, [k - U * .018 for k in q], False); r = [q[0] - U * .018, q[1] - U * .018, q[1], q[0]]; M.quad(K, *r); M.quad(K, *r[::-1])
    # Vanes standing in the bonnet vents, louvres over the front wheels, fins on the roof.
    for s in sides:
        a, b, d = [on([[x, 1.3, z]], (0, -1, 0), 1.)[0] * V(s, 1, 1) for x, z in ((.125, -1.690), (.235, -1.440), (.150, -1.425))]; a2, b2 = a + U * .004, b + U * (float(hood(-1.44)) - b[1] + .030); d2 = d + U * (float(hood(-1.425)) - d[1] + .016)
        for q in ([a, b, b2, a2], [a2, b2, d2, a2], [b, d, d2, b2]): M.quad('car_black', *q); M.quad('car_black', *q[::-1])
        for z0 in (-1.33, -1.235, -1.14):
            Q = on([[x, 1.3, z0 + .10 * (x - .62)] for x in np.linspace(.635, .875, 9)], (0, -1, 0), 1.); Q = Q[~np.isnan(Q[:, 0])]
            for p, q in zip(Q, Q[1:]): r = [p * V(s, 1, 1), q * V(s, 1, 1), q * V(s, 1, 1) + V(0, .017, .050), p * V(s, 1, 1) + V(0, .017, .050)]; M.quad(K, *r); M.quad(K, *r[::-1])
        Q = on([[.40 + .02 * (z - .1), 1.6, z] for z in np.linspace(.02, .74, 18)], (0, -1, 0)); h = lambda i: .038 * float(ss(0, 5, i)) * float(ss(18.5, 15, i))
        for i, (p, q) in enumerate(zip(Q, Q[1:])):
            for o in (.009, -.009): r = [V(s * p[0] + o * 1.6, p[1] - .012, p[2]), V(s * p[0] + o * .6, p[1] + h(i), p[2]), V(s * q[0] + o * .6, q[1] + h(i + 1), q[2]), V(s * q[0] + o * 1.6, q[1] - .012, q[2])]; M.quad(K, *(r if o < 0 else r[::-1]))
            r = [V(s * p[0] - .0054, p[1] + h(i), p[2]), V(s * p[0] + .0054, p[1] + h(i), p[2]), V(s * q[0] + .0054, q[1] + h(i + 1), q[2]), V(s * q[0] - .0054, q[1] + h(i + 1), q[2])]; up_quad(M, K, r)
    for z in np.arange(1.60, 1.90, .040):      # engine cover slats
        Q = on([[x, 1.4, z] for x in np.linspace(-.36, .36, 13)], (0, -1, 0), 1.); [M.bar('car_trim', p + U * .004, q + U * .004, .016, .010) for p, q in zip(Q, Q[1:])]
    for wz, r, a0, a1 in ((FZ, AF, -.42, math.pi + .30), (RZ, AR, -.30, math.pi + .30)):      # a clean black edge round each wheel opening
        A = np.linspace(a0, a1, 70); Q = on([[1.3, .352 + math.sin(a) * (r + .010), wz + math.cos(a) * (r + .010)] for a in A], (-1, 0, 0), .8); Q = Q[~np.isnan(Q[:, 0])]; Q[2:-2, 0] = np.convolve(Q[:, 0], np.ones(5) / 5, 'valid')
        for s in sides: M.tube(K, [V(s * (p[0] - .003), .352 + (p[1] - .352) * r / (r + .010), wz + (p[2] - wz) * r / (r + .010)) for p in Q], .013, 8)
    # Plates, lettering and shut lines.
    M.box('black', V(0, .520, 2.292), (.550, .140, .020)); M.box('paint_yellow', V(0, .520, 2.300), (.520, .111, .012)); words(M, 'TYN 3E', lambda a, b: V(a, .482 + b, 2.3075), .076, (0, 0, -1), 'black', HERE_F + 'Rajdhani-Bold.ttf', base=1)
    F = HERE_F + 'Rajdhani-Bold.ttf'; words(M, 'GT3 RS', lambda a, b: V(a, .690 + b, 2.6), .034, (0, 0, -1), 'car_black', F, skew=.35)
    for s in sides:
        band = Polygon([(-.665, .296), (.690, .296), (.690, .372), (-.665, .372)]); sticker(M, band, s, 'car_black', .0015); g = glyphs('GT3RS', F, .150, 1.42, .42); g = shapely.affinity.translate(g, .045 if s > 0 else .045, .272); g = g if s > 0 else g
        sticker(M, g.buffer(.0125), s, 'car_black', .0022, True); sticker(M, g, s, 'car_paint', .0032, True)
    D = lambda p, d, **k: line(M, p, d, **{**dict(r=.0022, k=4), **k}); L = (-1, 0, 0)
    D([(1.2, .925, -.640), (1.2, .80, -.690), (1.2, .55, -.700), (1.2, .30, -.660), (1.2, .215, -.60), (1.2, .205, -.1), (1.2, .215, .44), (1.2, .33, .545), (1.2, .55, .600), (1.2, .75, .585), (1.2, .930, .515)], L)
    D([(.0, 1.4, -2.115), (.36, 1.4, -2.085), (.415, 1.4, -2.05), (.445, 1.4, -1.85), (.55, 1.4, -1.25), (.655, 1.4, -.80)], (0, -1, 0)); D([(0, 1.4, 1.560), (.375, 1.4, 1.535)], (0, -1, 0)); D([(.42, 1.4, 1.50), (.47, 1.4, 1.80), (.56, 1.4, 2.02)], (0, -1, 0))
    D([(.0, .575, -2.6), (.30, .578, -2.6), (.55, .585, -2.6)], (0, 0, 1), reach=1.2) if 0 else None
    for s in sides:          # door handles
        A = on([[1.2, .735, z] for z in np.linspace(.315, .485, 9)], L); M.tube('black', [p * V(s, 1, 1) - V(s * .002, .012, 0) for p in A], .0075, 6); M.tube('car_paint', [p * V(s, 1, 1) + V(s * .010, .003, 0) for p in A], [.004] + [.0115] * 7 + [.004], 8)
    M.tube('black', [on([[x, 1.4, -.955 + .30 * abs(x) ** 2.2]], (0, -1, 0), 1.)[0] + U * .004 for x in np.linspace(-.60, .60, 21)], .010, 6)
    for x0, x1 in ((-.10, .42), (-.56, -.02)): A = on([[x, 1.5, -.925 + .33 * abs(x) ** 2.2] for x in np.linspace(x0, x1, 9)], (0, -1, 0), 1.); M.tube('black', [p + U * .014 for p in A], .006, 5)
    cabin(M)
def glyphs(text, font, h, stretch, skew):
    t = TextPath((0, 0), text, size=1, prop=FontProperties(fname=font)); ps = [Polygon(q) for q in t.to_polygons() if len(q) > 3]; ps.sort(key=lambda p: -p.area); shp = Polygon()
    for p in ps: shp = shp.symmetric_difference(p.buffer(0))
    x0, y0, x1, y1 = shp.bounds; k = h / (y1 - y0); return shapely.affinity.affine_transform(shp, [k * stretch, k * skew, 0, k, -(x0 + x1) / 2 * k * stretch - y0 * k * skew, -y0 * k])
def sticker(M, shp, s, m, up, text=False):
    """Vinyl on the flank: the shape's x runs towards the reader's right on each side of the car."""
    import mapbox_earcut as ec
    for g in getattr(shp, 'geoms', [shp]):
        g = g.segmentize(.02); R = [np.array(r.coords)[:-1] for r in (g.exterior, *g.interiors)]
        if not text:      # a grid, so the band follows the door
            xs = np.arange(g.bounds[0], g.bounds[2] + .02, .02); ys = np.linspace(g.bounds[1], g.bounds[3], 6); Q = np.array([(a, b) for a in xs for b in ys]); n_ = len(ys); T = np.array([t for i in range(len(xs) - 1) for j in range(n_ - 1) for a in [i * n_ + j] for t in ((a, a + 1, a + n_), (a + 1, a + n_ + 1, a + n_))])
        else: Q = np.vstack(R); T = ec.triangulate_float64(Q, np.cumsum([len(r) for r in R])).astype(int).reshape(-1, 3)
        zz = Q[:, 0] if not text else -s * Q[:, 0] + .09 * 1; W = on([[1.3, y, z] for z, y in zip(zz, Q[:, 1])], (-1, 0, 0), .8); ok = ~np.isnan(W[:, 0]) & (W[:, 0] > .7); N = normals(body, np.nan_to_num(W)); W = (W + N * up) * V(s, 1, 1); N = N * V(s, 1, 1); T = T[ok[T].all(1)]; W = np.nan_to_num(W); nn = (np.cross(W[T[:, 1]] - W[T[:, 0]], W[T[:, 2]] - W[T[:, 0]]) * N[T[:, 0]]).sum(1); T = np.where((nn < 0)[:, None], T[:, ::-1], T); M.tri_soup(m, W, N, Q, T.ravel())
def cabin(M):
    def seat(P):
        x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]; lean = z - .16 - (y - .45) * .30; w = .235 - .05 * ss(.80, .98, y) - .03 * np.exp(-((y - .86) / .05) ** 2); b = smin(smin(w - x, .040 - np.abs(lean + .02 - .55 * np.clip(x - .13, 0, 1)), .03), smin(1.06 - y, y - .40, .08), .05)
        q = smin(smin(.235 - x, .05 - np.abs(y - .43 - .25 * np.clip(-z - .05, 0, 1) * .4 - .7 * np.clip(x - .15, 0, 1)), .03), smin(z + .36, .22 - z, .05), .04); return np.maximum(b, q)
    v, n, t = mesh(seat, (-.27, .33, -.40), (.27, 1.10, .45), .02)
    for x in (-.36, .36): put(M, v + V(x, 0, .10), n, {'car_seat': t}); [M.box('paint_red', V(x + k * .075, .80, .222), (.045, .34, .008), [V(1, 0, 0), unit(V(0, 1, .30)), unit(V(0, -.30, 1))]) for k in (-1, 1)]
    f = lambda P: smin(smin(.76 - np.abs(P[..., 0]), .13 - np.abs(P[..., 1] - .79 + .5 * np.clip(-.60 - P[..., 2], 0, 1) * 0), .05), smin(P[..., 2] + 1.0, -.56 - P[..., 2], .08), .05); v, n, t = mesh(f, (-.8, .62, -1.05), (.8, .95, -.52), .04); put(M, v, n, {'car_cabin': t})
    M.tube('car_cabin', [V(.36, .755, -.445), V(.36, .70, -.66)], .035, 10)
    M.box('car_cabin', V(.36, .935, -.70), (.34, .11, .16)); M.box('car_dial', V(.36, .940, -.618), (.29, .075, .006)); M.box('car_dial', V(0, .845, -.555), (.25, .085, .006), [V(1, 0, 0), unit(V(0, 1, -.2)), unit(V(0, .2, 1))])
    c = 'alu_dark'; r = .021; T = [V(s * k, y, .52) for s, k, y in ((-1, .64, .35), (-1, .62, .95), (-1, .46, 1.19), (1, .46, 1.19), (1, .62, .95), (1, .64, .35))]; M.tube(c, T, r, 8); [M.tube(c, [V(s * .46, 1.18, .53), V(s * .44, .72, 1.25)], r, 8) for s in (-1, 1)]; M.tube(c, [V(-.46, 1.18, .53), V(.44, .72, 1.25)], r, 8); M.tube(c, [V(.46, 1.18, .53), V(-.44, .72, 1.25)], r, 8)
    M.box('car_cabin', V(0, .50, 1.05), (1.1, .30, .85)); M.box('car_cabin', V(0, .42, -.25), (.20, .26, .8)); M.box('black', V(0, 1.155, -.36), (.20, .055, .02))
def steering():
    """The steering wheel, facing +z round its own middle."""
    M = Mesh(); a, b = V(1, 0, 0), V(0, 1, 0); M.tube('car_seat', [(a * math.cos(k) + b * math.sin(k)) * .176 for k in np.linspace(0, 2 * math.pi, 49)], .0155, 10, False); M.tube('car_seat', [V(0, 0, -.03), V(0, 0, .012)], .050, 24); M.tube('car_black', [V(0, 0, .010), V(0, 0, .014)], .030, 20)
    for k in (0, math.pi, -math.pi / 2): d = a * math.cos(k) + b * math.sin(k); M.bar('alu_dark', d * .04 - V(0, 0, .008), d * .168, .030, .010, up=(0, 0, 1))
    M.box('paint_yellow', V(0, .176, .003), (.020, .034, .034)); M.save('car_steer', None, False)
def wheel(name, R, w, low=False):
    """Centre-lock wheel with seven split spokes. The outside faces +x."""
    M = Mesh(); k = 24 if low else 72; rim = 'car_rim_blue'; ax = lambda x, r, a: V(x, math.cos(a) * r, math.sin(a) * r); h = w / 2; rr = .254 if R < .36 else .267
    def spin(m, pts, k=k, two=True):
        p = np.array(pts, float); d = np.gradient(p, axis=0); nn = np.stack([d[:, 1], -d[:, 0]], 1); nn = nn / np.maximum(np.linalg.norm(nn, axis=1), 1e-9)[:, None]; A = np.linspace(0, 2 * math.pi, k + 1)
        G = np.array([[ax(x, r, a) for a in A] for x, r in pts]).reshape(-1, 3); N_ = np.array([[ax(n[0], n[1], a) for a in A] for n in nn]).reshape(-1, 3); I = np.array([t for i in range(len(pts) - 1) for j in range(k) for a in [i * (k + 1) + j] for t in ((a, a + k + 1, a + k + 2), (a, a + k + 2, a + 1))])
        for q in ((1, -1) if two else (1,)): nq = N_ * q; g = (np.cross(G[I[:, 1]] - G[I[:, 0]], G[I[:, 2]] - G[I[:, 0]]) * nq[I].mean(1)).sum(1); J = np.where((g < 0)[:, None], I[:, ::-1], I); M.tri_soup(m, G, nq, [(0, 0)] * len(G), J.ravel())
    def disc(m, x, r0, r1): spin(m, [(x, r0), (x, r1)])
    # Tyre: bulged sidewall with a rim guard, square shoulders, grooves round the tread.
    S = [(-h * .80, rr), (-h * .97, rr + .018), (-h * 1.0, rr + .045), (-h * .985, R - .030), (-h * .93, R - .010), (-h * .82, R - .001)]; g = [-.55, -.18, .18, .55]; T = [(-h * .82, R - .001)]
    for q in g: T += [(h * q - .006, R), (h * q - .0045, R - .007), (h * q + .0045, R - .007), (h * q + .006, R)]
    T += [(h * .82, R - .001)]; spin('rubber', S); spin('rubber', T); spin('rubber', [(-a, b) for a, b in S]); spin('rubber', [(h * 1.0 - .001, rr + .040), (h * 1.0 + .0025, rr + .046), (h * 1.0 - .001, rr + .052)])
    spin(rim, [(h * .80, rr), (h * .90, rr + .010), (h * .915, rr + .004), (h * .90, rr - .006), (h * .80, rr - .013), (h * .55, rr - .020), (-h * .7, rr - .028)])
    disc('car_disc', -h * .10, .05, .200 if not low else .20); disc('car_disc', h * .02, .11, .200); spin('car_disc', [(-h * .10, .200), (h * .02, .200)]); disc('alu_dark', h * .06, .0, .112); disc('black', -h * .35, .0, rr - .03)
    if not low: [M.tube('black', [ax(h * .021, q, a), ax(h * .024, q, a)], .0045, 5) for i in range(36) for q, a in [(.135 + .026 * (i % 3), i * math.pi / 18)]]
    n = 7; xo = lambda r: h * (.40 + .42 * (r / rr) ** 1.4)          # dished: the hub sits well inside the rim
    def bar(P, W, D):
        """One spoke: a bevelled bar along the points, W wide and D deep."""
        P = [np.array(p) for p in P]
        for i, (p, q) in enumerate(zip(P, P[1:])):
            C = []
            for pt, w_, d_ in ((p, W[i], D[i]), (q, W[i + 1], D[i + 1])): e = unit(V(0, pt[1], pt[2])); t = np.cross(V(1, 0, 0), e); C.append([pt - V(d_, 0, 0) - t * w_ * .42, pt - V(.006, 0, 0) - t * w_ / 2, pt - t * w_ * .30, pt + t * w_ * .30, pt - V(.006, 0, 0) + t * w_ / 2, pt - V(d_, 0, 0) + t * w_ * .42])
            for j in range(6): r = [C[0][j], C[0][(j + 1) % 6], C[1][(j + 1) % 6], C[1][j]]; o = (p + q) / 2 - V(D[i] / 2, 0, 0); nn = np.cross(r[1] - r[0], r[3] - r[0]); M.quad(rim, *(r if nn @ ((r[0] + r[2]) / 2 - o) > 0 else r[::-1]))
    for i in range(n):
        a = 2 * math.pi * i / n; s_ = .56 * math.pi / n
        bar([ax(xo(r), r, a) for r in (.045, .085, .125, .150)], [.052, .036, .032, .040], [.030, .034, .034, .032])
        for sg in (-1, 1): bar([ax(xo(r), r, a + sg * s_ * f) for r, f in ((.138, .10), (.175, .52), (.215, .84), (rr - .004, 1.0))], [.024, .021, .020, .026], [.032, .030, .027, .024])
    M.tube(rim, [V(h * .15, 0, 0), V(xo(.05) + .002, 0, 0)], .062, 28); M.tube('car_black', [V(xo(.05), 0, 0), V(xo(.05) + .022, 0, 0), V(xo(.05) + .026, 0, 0)], [.040, .036, .030], 8 if low else 24); M.tube(rim, [V(xo(.05) + .02, 0, 0), V(xo(.05) + .0275, 0, 0)], .018, 6)
    M.save(name, None, False)
if __name__ == '__main__':
    import sys
    M = Mesh(); shell(M, .012); detail(M); M.save('car_body', None, False)
    steering(); wheel('car_wheel', FR, .275); wheel('car_wheel_back', RR, .325)
    M = Mesh(); shell(M, .05, False); M.save('car_body_far', None, False); wheel('car_wheel_far', FR, .30, True)
