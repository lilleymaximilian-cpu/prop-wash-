"""Main battle tank: low wide hull, seven road wheels a side, linked tracks, a wedge-fronted turret and a long gun."""


def link(L):
    """One track link: two ground pads, a web between, guide horns inside, connectors at the ends."""
    w = .29
    for s in both():
        box(.145, .022, 0, .25, .044, L * .84, GUNMETAL, .006 if LV == 0 else 0, wear=.6)
        if LV == 0: box(.145, .003, -L * .16, .2, .03, L * .2, RUBBER, .004, wear=0); box(.145, .003, L * .16, .2, .03, L * .2, RUBBER, .004, wear=0); box(.285, .026, L * .5, .04, .05, L * .5, STEEL, .008)
    if LV == 0: rod((-.26, .026, L * .5), (.26, .026, L * .5), .016, STEEL, 6)
    if LV < 2: box(0, .075, 0, .045, .11, L * .5, GUNMETAL, .008 if LV == 0 else 0, top=(.6, .5))
    else: box(0, .03, 0, .5, .05, L * .98, GUNMETAL, 0)


def road_wheel(r):
    """A twin road wheel: two rubber-tyred discs with a gap for the horns."""
    for s in (-1, 1):
        lathe_at(s * .14, 0, 0, [(r - .055, -.085), (r - .008, -.085), (r, -.075), (r, .075), (r - .008, .085), (r - .055, .085)], RUBBER, 28, 'x', .003)
        lathe_at(s * .14, 0, 0, [(r - .05, -.08), (r - .05, .08), (r - .075, .07), (r * .55, .0 + .02), (r * .4, .05), (0, .05)], PAINT, 26, 'x', .004) if s > 0 else lathe_at(s * .14, 0, 0, [(0, -.05), (r * .55, -.05), (r - .05, -.08), (r - .05, .08)], PAINT, 22, 'x', .004)
    lathe_at(.17, 0, 0, [(.115, 0), (.115, .06), (.085, .085), (0, .085)], PAINT2, 18, 'x', .006)
    if LV == 0:
        for i in range(10): a = i / 10 * 2 * math.pi; bolt((.2, r * .47 * math.cos(a), r * .47 * math.sin(a)), (1, 0, 0), .014, .014, STEEL)
        for i in range(6): a = i / 6 * 2 * math.pi; bolt((.24, .1 * math.cos(a), .1 * math.sin(a)), (1, 0, 0), .008, .01, STEEL)


def sprocket(r, n):
    for s in (-1, 1):
        lathe_at(s * .2, 0, 0, [(r * .5, -.02), (r * .86, -.022), (r * .86, .022), (r * .5, .02)], STEEL, 26, 'x', .004)
        for i in range((n, n, 0)[LV]):
            with at(s * .2, 0, 0, rx=i / n * 360): box(0, r * .92, 0, .042, r * .24, .075, STEEL, .008 if LV == 0 else 0, top=(1, .4))
    lathe_at(0, 0, 0, [(0, -.24), (r * .55, -.24), (r * .55, .2), (r * .42, .26), (r * .2, .3), (0, .3)], PAINT, 24, 'x', .008)
    if LV == 0:
        for i in range(12): a = i / 12 * 2 * math.pi; bolt((.225, r * .7 * math.cos(a), r * .7 * math.sin(a)), (1, 0, 0), .018, .014, STEEL)


def build():
    X = 1.42; RW = .34; WZ = [-2.34, -1.56, -.78, 0, .78, 1.56, 2.34]
    MODEL.info['pivots'] = {'turret': [0, 2.1, .4]}
    MODEL.sooty += [[-.75, 1.3, 3.65, .6], [.75, 1.3, 3.65, .6]]
    # --- Hull
    prism([(-3.42, .92), (-2.7, .48), (2.9, .48), (3.55, .82), (3.6, 1.52), (.95, 1.52), (-1.5, 1.52), (-3.42, 1.12)], 'x', -1.1, 1.1, PAINT, .025)
    # Sponsons over the tracks
    prism([(-3.3, 1.13), (3.55, 1.13), (3.58, 1.52), (-1.5, 1.52), (-3.3, 1.18)], 'x', -1.68, 1.68, PAINT, .02)
    # Engine deck, a step up at the back
    prism([(1.75, 1.5), (3.62, 1.5), (3.62, 1.62), (1.9, 1.66)], 'x', -1.55, 1.55, PAINT, .02)
    # Glacis: spare links, tiles, splash bar, driver's hatch, lamps
    g0, g1 = np.array([0, 1.12, -3.42]), np.array([0, 1.52, -1.5]); gd = g1 - g0; gn = np.array([0, gd[2], -gd[1]]) / np.linalg.norm(gd); ga = -math.degrees(math.atan2(gd[1], gd[2]))
    G = lambda x, t, l=0: tuple(g0 + gd * t + gn * l + np.array([x, 0, 0]))
    def brick(x, t, w=.42, h=.2, hh=.09):
        with at(*G(x, t), rx=ga):
            box(0, hh / 2, 0, w, hh, h * 1.92, PAINT, .014 if LV < 2 else 0)
            if LV == 0:
                for a in (-1, 1): bolt((a * w * .36, hh, 0), (0, 1, 0), .018, .012, STEEL)
    for i in range(6):
        for j in range(3): brick(-1.1 + i * .44, .14 + j * .215)
    for s in both():
        with at(*G(1.42, .2, .05), rx=ga):
            box(0, .1, 0, .3, .2, .24, PAINT, .02); headlamp(.0, .1, -.12, .075, True)
            if LV < 2: tube([(-.17, 0, -.18), (-.17, .24, -.2), (.17, .24, -.2), (.17, 0, -.18)], .014, GUNMETAL, 6, round_=.04)
            box(.2, .1, -.06, .05, .08, .1, AMBER, .01)
    with at(*G(0, .8), rx=ga):
        lathe_at(0, 0, .12, [(.34, 0), (.34, .05), (.3, .075), (0, .085)], PAINT, 26, 'y', .008); handle((-.1, .08, .2), (.1, .08, .2), (0, 1, 0), .012)
        for x, r in ((-.3, 24), (0, 0), (.3, -24)): periscope(x, 0, -.26 + abs(x) * .2, .2)
    prism([(-1.72, 1.47), (-1.68, 1.47), (-1.62, 1.6), (-1.65, 1.6)], 'x', -1.5, 1.5, PAINT, .004)
    # Lower nose: tow eyes, spare track links, dozer mounts
    for s in both():
        shackle(.78, .86, -3.36, -1, .07)
        prism([(-3.48, .78), (-3.3, .7), (-3.3, .95), (-3.48, .92)], 'x', .7, .86, PAINT, .012) if 0 else None
    ln = np.array([0, -.85, -.53]) / 1.0
    for i in range(5):
        with at(-.44 + i * .22, .74, -3.115, rx=-31.4 - 90): box(0, .03, 0, .2, .05, .34, GUNMETAL, .01); box(0, .07, 0, .04, .06, .12, GUNMETAL, .006) if LV < 2 else None
    # --- Mudguards front and back, rubber flaps
    for s in both():
        prism([(-3.62, .98), (-3.5, 1.16), (-3.3, 1.2), (-3.3, 1.17), (-3.48, 1.13), (-3.58, .96)], 'x', 1.12, 1.72, PAINT, .006); box(X, .84, -3.6, .56, .28, .018, RUBBER, .004, rx=12)
        prism([(3.5, 1.2), (3.68, 1.12), (3.74, .92), (3.7, .91), (3.65, 1.09), (3.5, 1.16)], 'x', 1.12, 1.72, PAINT, .006); box(X, .8, 3.72, .56, .26, .018, RUBBER, .004)
        # --- Skirts: reactive blocks forward, steel and rubber panels behind
        L = .6
        for i in range(5):
            z = -3.12 + i * L
            for j, (y, h) in enumerate(((1.24, .34), (.86, .36))):
                box(1.8, y, z + L / 2, .17, h, L - .03, PAINT, .018)
                if LV == 0:
                    for a in (-.2, .2): bolt((1.885, y + h * .3, z + L / 2 + a), (1, 0, 0), .018, .012, STEEL); bolt((1.885, y - h * .3, z + L / 2 + a), (1, 0, 0), .018, .012, STEEL)
        for i in range(5):
            z = -.1 + i * .72; h = .72 if i < 4 else .5
            box(1.74, 1.42 - h / 2, z + .36, .035, h, .7, PAINT, .01)
            if LV < 2: box(1.762, 1.42 - h * .5, z + .36, .02, .05, .68, PAINT, .006); box(1.762, 1.36, z + .36, .02, .05, .68, PAINT, .006); box(1.74, 1.4 - h - .06, z + .36, .02, .16, .68, RUBBER, .004)
            if LV == 0: hinge((1.765, 1.425, z + .18), (0, 0, 1), .018, .14); hinge((1.765, 1.425, z + .54), (0, 0, 1), .018, .14)
        # Along the top of the guards: bins, cable, tools
        box(1.5, 1.6, 2.5 if 0 else .0, .0001, .0001, .0001, PAINT, 0) if 0 else None
        tube([(1.62, 1.555, -1.3), (1.66, 1.56, .2), (1.62, 1.555, 1.4), (1.64, 1.69, 1.9), (1.6, 1.69, 3.3)], .022, STEEL, 8, round_=.2)
        if LV < 2:
            for z in (-.6, .9): box(1.64, 1.575, z, .1, .04, .05, GUNMETAL, .006)
    with at(1.38, 1.68, 2.9, rz=90): pioneer(0, 0, 0)
    # --- Engine deck: louvred covers, fan grilles, fuel drums, exhausts, gun travel lock
    for s in both():
        lid([(.12, 1.655, 1.98), (.98, 1.655, 1.98), (.98, 1.632, 2.86), (.12, 1.632, 2.86)], 0, t=.02, out=(0, 1, 0))
        if LV < 2:
            for i in range(9 if LV == 0 else 4): z = 2.06 + i * (.09 if LV == 0 else .2); box(.55, 1.672 - i * .002, z, .76, .012, .045, GAP, 0); box(.55, 1.688 - i * .002, z - .03, .78, .014, .05, PAINT, .004, rx=24)
        lathe_at(.55, 1.625, 3.22, [(.3, 0), (.3, .035), (.27, .035), (.27, .01), (0, .01)], PAINT, 26, 'y', .005); lathe_at(.55, 1.637, 3.22, [(.27, 0), (0, 0)], GAP, 22)
        if LV == 0:
            for a in range(6):
                with at(.55, 1.655, 3.22, ry=a * 30): box(0, 0, 0, .54, .012, .014, GUNMETAL, .002)
            for r_ in (.1, .19): tube([(.55 + r_ * math.cos(a), 1.655, 3.22 + r_ * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 17)[:-1]], .007, GUNMETAL, 5, closed=True)
        box(1.28, 1.7, 2.35, .42, .12, .8, PAINT2, .016) if s < 0 else None
        # Rear plate: exhaust louvres, lamps, drums
        box(.68, 1.28, 3.6, .74, .3, .08, BURNT, .016); box(.68, 1.28, 3.645, .64, .22, .01, GAP, 0)
        if LV < 2:
            for i in range(5): box(.68, 1.19 + i * .045, 3.655, .64, .012, .05, BURNT, .003, rx=-30)
        taillamp(1.4, 1.36, 3.6, .22, .1); shackle(.8, .82, 3.58, 1, .07)
        with at(.62, 1.86, 3.72): lathe([(0, -.46), (.24, -.46), (.255, -.44), (.255, -.2), (.265, -.18), (.255, -.16), (.255, .16), (.265, .18), (.255, .2), (.255, .44), (.24, .46), (0, .46)], PAINT2, 24, 'x', b=.006); [tube([(k, .262 * math.cos(a), .262 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 17)[:-1]], .01, STRAP, 5, closed=True) for k in (-.3, .3)] if LV < 2 else None
        for k in (-.3, .3): prism([(3.5, 1.52), (3.62, 1.52), (3.98, 1.76), (3.9, 1.8), (3.72, 1.62), (3.5, 1.62)], 'x', .62 + k - .02, .62 + k + .02, GUNMETAL, .005)
    box(0, .98, 3.6, .34, .24, .08, GUNMETAL, .014); tube([(0, 1.0, 3.64), (0, 1.04, 3.78), (0, .96, 3.84), (0, .88, 3.76), (0, .9, 3.66)], .03, GUNMETAL, 8)
    text('40 T 114', .07, WHITE, 0, 1.4, 3.603); box(-.95, 1.44, 3.64, .0001, .0001, .0001, GAP, 0) if 0 else None

    # --- Running gear
    with part('road'): road_wheel(RW)
    with part('sprocket'): sprocket(.42, 13)
    with part('idler'): road_wheel(.32)
    for z in WZ: put_wheel('road', X, .4, z, 3, .37)
    put_wheel('sprocket', X, .74, 2.98, 3, .42); put_wheel('idler', X, .7, -3.0, 3, .36)
    for s in both():
        for i, z in enumerate(WZ): hull([(1.06, .62, z - .42), (1.06, .74, z - .42), (1.06, .62, z - .3), (1.06, .74, z - .3), (1.14, .34, z - .05), (1.14, .46, z - .05), (1.14, .34, z + .05), (1.14, .46, z + .05), (1.18, .36, z), (1.18, .44, z)], GUNMETAL, .01) if LV < 2 else None
        for z in (-1.95, -.4, 1.17): lathe_at(1.2, .985 if 0 else .93, z, [(0, -.1), (.09, -.1), (.09, .32), (0, .32)], GUNMETAL, 14, 'x', .006)
    P = belt([(WZ[0], .4, .4), (WZ[-1], .4, .4), (2.98, .74, .43), (-3.0, .7, .4)])
    # The top run dips between its rollers.
    Q = []
    for a, b in zip(P, np.roll(P, -1, 0)):
        k = max(1, int(np.linalg.norm(b - a) / .15)); Q += [a + (b - a) * j / k for j in range(k)]
    Q = np.array(Q); top = Q[:, 1] > 1.05; Q[top, 1] -= .045 * np.abs(np.sin((Q[top, 0] + 1.95) / 1.55 * math.pi))
    track('link', X, Q, .165 if LV < 2 else .33, link)

    # --- Turret
    with part('turret'):
        c = .4
        lathe_at(0, 1.52, c, [(1.22, 0), (1.22, .1), (1.14, .13), (0, .13)], PAINT, 40, 'y', .01)
        # Core
        pts = []
        for x, y, z in ((.5, 1.66, -1.32), (1.3, 1.66, -.4), (1.36, 1.66, 1.5), (.5, 2.38, -.98), (1.16, 2.42, -.25), (1.18, 2.44, 1.45), (1.1, 1.74, 2.3), (1.05, 2.42, 2.3)): pts += [(x, y, z), (-x, y, z)]
        hull(pts, PAINT, .025)
        # Wedge armour at the front, split by the gun; bolted modules at the sides
        for s in both():
            w = [(.36, 1.98, -1.86), (.36, 1.7, -1.4), (.36, 2.4, -1.04), (1.02, 1.98, -1.36), (1.36, 1.98, -.72), (1.34, 1.68, -.5), (1.2, 2.42, -.36), (.98, 1.7, -1.02), (.94, 2.4, -.74), (.36, 1.7, -.9), (.36, 2.3, -.7), (1.2, 1.9, -.2)]
            hull(w, PAINT, .02, wear=.8)
            for i, (z0, z1) in enumerate(((-.28, .4), (.43, 1.11), (1.14, 1.72))):
                q = [(1.375, 1.7, z0), (1.375, 1.7, z1), (1.22, 2.38, z1), (1.22, 2.38, z0)]
                plate(q, .1, PAINT, .018, .004, lift=-.01, out=(1, .2, 0))
                if LV == 0:
                    for zz in (z0 + .08, z1 - .08):
                        for t in (.12, .88): bolt((1.375 - .155 * t + .09, 1.7 + .68 * t + .02, zz), (.975, .22, 0), .024, .014, STEEL)
            smokers(1.32, 2.34, 1.42 if 0 else -.02, 4, -52, 32, 11)
            # Stowage bin on the bustle's side
            box(1.2, 2.06, 2.0, .28, .56, .56, PAINT2, .02); lid([(1.34, 1.82, 1.76), (1.34, 1.82, 2.24), (1.34, 2.3, 2.24), (1.34, 2.3, 1.76)], 0, t=.014, out=(1, 0, 0), mat=PAINT2)
            handle((1.3, 2.46 if 0 else 2.42, .3), (1.3, 2.42, .85), (.4, 1, 0), .013, lift=.05)
            lathe_at(.98, 2.42, -.18, [(.07, 0), (.07, .1), (.05, .13), (0, .13)], PAINT2, 12, 'y', .006)
        # Mantlet and gun
        hull([(-.33, 1.78, -1.0), (.33, 1.78, -1.0), (-.33, 2.38, -.95), (.33, 2.38, -.95), (-.3, 1.86, -1.62), (.3, 1.86, -1.62), (-.3, 2.32, -1.5), (.3, 2.32, -1.5), (-.22, 1.94, -1.76), (.22, 1.94, -1.76), (-.22, 2.26, -1.72), (.22, 2.26, -1.72)], PAINT, .025)
        with hub(0, 2.1, -1.1, 5):
            y = 2.1
            lathe_at(0, y, -1.98, [(.1, 0), (.17, .02), (.2, .28)], GUNMETAL, 24, 'z', .006)
            rod((0, y, -1.8), (0, y, -6.5), .078, GUNMETAL, 20)
            for z0, z1, r in ((-1.98, -2.78, .118), (-2.82, -3.62, .116), (-4.46, -5.3, .108), (-5.34, -6.18, .104)):
                rod((0, y, z0), (0, y, z1), r, PAINT, 24, b=.01)
                if LV < 2:
                    for zz in (z0 - .08, z1 + .08): lathe_at(0, y, zz, [(r, -.016), (r + .009, -.014), (r + .009, .014), (r, .016)], GUNMETAL, 24, 'z')
            lathe_at(0, y, -4.44, [(.1, 0), (.16, .07), (.165, .12), (.165, .66), (.16, .7), (.1, .8)], PAINT, 26, 'z', .006)      # bore evacuator
            lathe_at(0, y, -6.52, [(.06, 0), (.098, 0), (.104, .01), (.104, .2), (.08, .24)], GUNMETAL, 22, 'z', .004); lathe_at(0, y, -6.5, [(0, 0), (.062, 0)], GAP, 18, 'z')
            box(0, y + .125, -6.36, .07, .06, .16, GUNMETAL, .012)
            rod((.24, 2.12, -1.6), (.24, 2.12, -1.98), .022, GUNMETAL, 10)
        # Roof: gunner's sight, commander's sight and cupola, loader's hatch
        t = 2.43
        box(-.76, t + .14, -.36, .5, .32, .5, PAINT, .025); box(-.76, t + .15, -.615, .36, .2, .012, GLASS, .004); prism([(-.7, t + .3), (-.1, t + .3), (-.1, t + .325), (-.7, t + .325)], 'x', -1.03, -.49, PAINT, .004)
        for sx in (-1.0, -.52): plate([(sx, t + .04, -.62), (sx, t + .27, -.62), (sx + (.0), t + .27, -.8), (sx, t + .04, -.8)], .014, PAINT, .003, out=(1, 0, 0))
        with at(.56, t, -.18): rod((0, 0, 0), (0, .2, 0), .11, PAINT2, 18, b=.006); lathe_at(0, .2, 0, [(.18, 0), (.2, .03), (.2, .3), (.15, .37), (0, .38)], PAINT, 24, 'y', .01); box(0, .37, -.185, .2, .17, .04, GUNMETAL, .01); box(0, .37, -.208, .16, .13, .008, GLASS, .002)
        hatch(.56, t, .78, .32, ry=180, scopes=7); hatch(-.5, t, .72, .29, ry=180, scopes=2)
        # Remote gun on its mount
        with at(-.62, t, 1.42): lathe_at(0, 0, 0, [(.24, 0), (.24, .07), (.16, .1), (.16, .16), (0, .16)], PAINT, 20, 'y', .008); [box(s * .13, .28, 0, .035, .3, .24, PAINT, .01) for s in (-1, 1)]; box(.27, .32, -.06, .2, .2, .3, PAINT2, .016); box(.27, .33, -.215, .13, .11, .01, GLASS, .002)
        machinegun(-.62, t + .4, 1.36, True, False)
        if LV == 0:
            for (a, b) in (((-.3, t + .004, -.1), (-.3, t + .004, .35)), ((.1, t + .004, .1), (.1, t + .004, 1.9))): weld([a, b])
            for x, z in ((.0, -.55), (.25, 1.5), (0, 1.0)): box(x, t + .02, z, .22, .02, .2, PAINT, .006); handle((x - .05, t + .03, z), (x + .05, t + .03, z), (0, 1, 0), .008, lift=.03)
        # Bustle basket with kit
        for y in (1.86, 2.08, 2.3): tube([(1.02, y, 2.28), (1.06, y, 2.92), (-1.06, y, 2.92), (-1.02, y, 2.28)], .017, GUNMETAL, 7, round_=.08)
        if LV < 2:
            for x in np.linspace(-1.0, 1.0, 9): tube([(x, 1.84, 2.92), (x, 2.32, 2.92)], .012, GUNMETAL, 6)
            box(0, 1.84, 2.6, 2.08, .014, .62, GUNMETAL, .003)
        pack(-.7, 1.86, 2.6, 12, 1.0); pack(-.24, 1.86, 2.62, -14, .95); jerrycan(.92, 1.86, 2.62, 90); roll((.1, 2.02, 2.62), (.78, 2.02, 2.62), .15); roll((-.96, 2.5, 2.1), (.1, 2.5, 2.1), .1, CANVAS); crate(.5, 2.43, 2.0, .55, .24, .34, 8, PAINT2, '7.62')
        antenna(-1.0, 2.43, 1.75, 2.4, 6); antenna(1.0, 2.43, 1.75, 2.0, 9)
        rod((.12, 2.43, 2.2), (.12, 2.95, 2.2), .012, GUNMETAL, 7); box(.12, 2.98, 2.2, .06, .07, .06, GUNMETAL, .01)
        for s in (-1, 1):
            with at(s * 1.395, 2.06, .77, rz=s * 12.8): text('114', .3, WHITE, s * .003, 0, 0, ry=s * 90)
            with at(s * 1.395, 2.06, .06, rz=s * 12.8): emblem(.34, x=s * .003, ry=s * 90)
