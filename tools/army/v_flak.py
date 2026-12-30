"""Tracked anti-aircraft gun: a flat hull, a big turret with a long gun on each cheek, a search radar turning at the back."""
exec(compile(open(__file__.replace('kit.py', 'v_tank.py')).read().split('\ndef build')[0], 'tracks', 'exec'), globals())


def build():
    X = 1.22; K = .84; RW = .3; WZ = [-1.95, -1.15, -.35, .45, 1.25, 2.05]
    MODEL.info['pivots'] = {'turret': [0, 1.55, .35], 'radar': [0, 2.72, 1.72]}; MODEL.info['on'] = {'radar': 'turret'}
    MODEL.sooty.append([1.45, 1.1, 1.6, .5])
    # --- Hull
    prism([(-.92, .42), (.92, .42), (.92, .98), (-.92, .98)], 'z', -2.7, 2.95, PAINT, .02)
    hull([(-1.44, 1.0, -2.75), (1.44, 1.0, -2.75), (-1.44, 1.12, -3.05), (1.44, 1.12, -3.05), (-1.44, 1.52, -1.5), (1.44, 1.52, -1.5), (-1.44, 1.52, 2.95), (1.44, 1.52, 2.95), (-1.44, .98, 3.05), (1.44, .98, 3.05), (-1.44, 1.2, 3.1), (1.44, 1.2, 3.1)], PAINT, .025)
    hull([(-.92, .98, -2.7), (.92, .98, -2.7), (-.92, 1.12, -3.04), (.92, 1.12, -3.04), (-.92, .62, -3.0), (.92, .62, -3.0), (-.92, .42, -2.62), (.92, .42, -2.62)], PAINT, .02)
    # Glacis: spare links, driver's hatch and scopes, trim, lamps
    ga = math.degrees(math.atan2(.4, 1.55)); G = lambda x, t, l=0: (x, 1.12 + .4 * t + l, -3.05 + 1.55 * t - l * .25)
    with at(*G(-.7, .72), rx=-ga): hatch(0, 0, 0, .3, ry=180)
    for x in (-.93, -.7, -.47):
        with at(*G(x, .44), rx=-ga): periscope(0, 0, 0, .18)
    lid([G(.1, .3), G(1.1, .3), G(1.1, .92), G(.1, .92)], 0, t=.025, out=(0, 1, -.25), b=.012)
    if LV == 0:
        for i in range(7):
            with at(*G(.6, .38 + i * .072, .028), rx=-ga): box(0, 0, 0, .84, .01, .06, GAP, 0); box(0, .015, -.03, .86, .014, .05, PAINT, .004, rx=24)
    for i in range(4):
        with at(-.42 + i * .28, .8, -3.05, rx=-68, s=.72): box(0, .03, 0, .34, .06, .3, GUNMETAL, .012); box(0, .09, 0, .05, .1, .16, GUNMETAL, .01)
    for s in both():
        headlamp(1.22, 1.24, -3.0, .09); box(1.38, 1.24, -2.96, .06, .08, .06, AMBER, .01)
        if LV < 2: tube([(1.06, 1.16, -2.98), (1.06, 1.3, -3.12), (1.38, 1.3, -3.12), (1.38, 1.16, -2.98)], .014, GUNMETAL, 6, round_=.05)
        shackle(.62, .78, -3.02, -1, .06); shackle(.62, .7, 3.0, 1, .06)
        # Skirts over the top run: three hung plates with rubber hems
        for a, b_ in ((-2.7, -1.0), (-.96, .74), (.78, 2.85)):
            box(1.475, 1.14, (a + b_) / 2, .03, .34, b_ - a, PAINT, .01); box(1.475, .93, (a + b_) / 2, .016, .12, b_ - a - .04, RUBBER, .004)
            if LV == 0: bolts((1.491, 1.24, a + .12), (1.491, 1.24, b_ - .12), 5, (1, 0, 0), .02, STEEL); bolts((1.491, 1.03, a + .12), (1.491, 1.03, b_ - .12), 5, (1, 0, 0), .014, STEEL)
        prism([(-3.0, 1.08), (-3.14, .86), (-3.12, .84), (-2.96, 1.05)], 'x', .94, 1.48, RUBBER, .006)
        # Deck: lockers, tools
        box(1.14, 1.6, -1.05, .5, .16, .7, PAINT2, .016); lid([(.92, 1.681, -1.36), (1.36, 1.681, -1.36), (1.36, 1.681, -.74), (.92, 1.681, -.74)], 0, t=.01, out=(0, 1, 0), mat=PAINT2)
        taillamp(1.2, 1.32, 3.1, .22, .1)
    with at(1.5, 1.38, .2, s=.0001): pass
    for i in range((8, 4, 0)[LV]): z = 2.0 + i * (.1 if LV == 0 else .2); box(0, 1.526, z, 1.7, .012, .05, GAP, 0); box(0, 1.542, z - .03, 1.74, .014, .05, PAINT, .004, rx=24)
    box(1.5, 1.34, 1.75, .14, .2, .7, BURNT, .02); [box(1.575, 1.34, 1.48 + i * .09, .008, .14, .045, GAP, 0) for i in range(7)] if LV == 0 else None
    box(-.55, 1.1, 3.18, .7, .34, .2, PAINT2, .02); jerrycan(.35, .98, 3.2, 90); jerrycan(.58, .98, 3.2, 90, PAINT2); box(.46, .95, 3.18, .5, .04, .24, GUNMETAL, .005)
    text('40 T 208', .1, WHITE, -.55, 1.12, 3.281); text('40 T 208', .09, WHITE, -.0, 1.03, -3.03, ry=180, rx=0) if 0 else None

    # --- Running gear
    with part('road'):
        with at(s=.9): road_wheel(RW / .9)
    with part('sprocket'):
        with at(s=K): sprocket(.38 / K, 12)
    for z in WZ: put_wheel('road', X, .36, z, 3, .33)
    put_wheel('sprocket', X, .7, -2.68, 3, .38); put_wheel('road', X, .64, 2.72, 3, .33)
    for s in both():
        for z in WZ: hull([(.9, .56, z - .34), (.9, .66, z - .34), (.9, .56, z - .24), (.9, .66, z - .24), (.98, .31, z - .04), (.98, .41, z - .04), (.98, .31, z + .04), (.98, .41, z + .04)], GUNMETAL, .008) if LV < 2 else None
        for z in (-1.55, .05, 1.65): lathe_at(1.0, .84, z, [(0, -.1), (.075, -.1), (.075, .3), (0, .3)], GUNMETAL, 14, 'x', .006)
    P = belt([(WZ[0], .36, .36), (WZ[-1], .36, .36), (2.72, .64, .34), (-2.68, .7, .4)])
    Q = []
    for a, b in zip(P, np.roll(P, -1, 0)):
        k = max(1, int(np.linalg.norm(b - a) / .15)); Q += [a + (b - a) * j / k for j in range(k)]
    Q = np.array(Q); top = Q[:, 1] > .95; Q[top, 1] -= .05 * np.abs(np.sin((Q[top, 0] + 1.55) / 1.6 * math.pi))
    def small(L):
        with at(s=K): link(L / K)
    track('link', X, Q, .14 if LV < 2 else .28, small)

    # --- Turret
    with part('turret'):
        c = .35
        lathe_at(0, 1.5, c, [(1.1, 0), (1.1, .09), (1.02, .12), (0, .12)], PAINT, 40, 'y', .01)
        pts = []
        for x, y, z in ((.72, 1.62, -.95), (1.0, 1.62, -.5), (1.0, 1.62, 1.5), (.62, 2.42, -.55), (.86, 2.5, -.1), (.86, 2.5, 1.45), (.86, 1.72, 1.95), (.76, 2.46, 1.9)): pts += [(x, y, z), (-x, y, z)]
        hull(pts, PAINT, .03)
        # Side plates, handholds, boxes
        for s in both():
            for z0, z1 in ((-.3, .4), (.45, 1.25)):
                plate([(1.0, 1.7, z0), (1.0, 1.7, z1), (.872, 2.4, z1), (.872, 2.4, z0)], .05, PAINT, .014, .004, out=(1, .18, 0))
            # Gun cradle on the cheek: trunnion, sleeve, feed chute
            lathe_at(1.02, 2.08, .1, [(.3, 0), (.3, .1), (.22, .15), (0, .15)], PAINT, 24, 'x', .01)
            if LV < 2: tube([(.98, 1.8, .75), (1.2, 1.82, .7), (1.28, 1.96, .45), (1.28, 2.02, .25)], .07, GUNMETAL, 8, round_=.1)
            tube([(.88, 2.47, -.05), (.95, 2.56, 0), (.95, 2.56, .5), (.88, 2.47, .55)], .013, GUNMETAL, 6, round_=.04)
            smokers(.7, 1.9, -.98, 3, -30, 30, 11)
        # The guns: long finned barrels with flash cones, in box housings that lift together
        with hub(0, 2.08, .1, 5):
            for s in both():
                gx = 1.32
                box(gx, 2.08, .1, .26, .34, 1.15, PAINT, .025); box(gx, 2.26, .2, .2, .05, .6, PAINT2, .01); box(gx, 2.08, .72, .2, .26, .14, GUNMETAL, .02)
                lathe_at(gx, 2.08, 0, [(0, -.44), (.1, -.44), (.1, -.62), (.075, -.66), (.075, -1.25), (.058, -1.3), (.05, -2.5), (.045, -3.02), (0, -3.02)][::-1], GUNMETAL, 18, 'z', .004)
                lathe_at(gx, 2.08, 0, [(.045, -2.94), (.06, -2.98), (.072, -3.3), (.062, -3.32), (.04, -3.06), (0, -3.06)][::-1], GUNMETAL, 18, 'z', .003)
                if LV == 0:
                    for i in range(10): lathe_at(gx, 2.08, -.7 - i * .055, [(.075, -.008), (.092, 0), (.075, .008)], GUNMETAL, 16, 'z')
                    for a in range(6): 
                        with at(gx, 2.08, -3.18, rz=a * 60): box(0, .0665, 0, .014, .01, .13, GAP, 0)
                    box(gx, 2.08, -2.4, .07, .14, .1, GUNMETAL, .012); bolts((gx + .131, 1.96, -.35), (gx + .131, 1.96, .55), 6, (1, 0, 0), .016, STEEL); bolts((gx + .131, 2.2, -.35), (gx + .131, 2.2, .55), 6, (1, 0, 0), .016, STEEL)
        # Tracking dish on the face, sights each side
        box(0, 2.1, -.82, .5, .4, .22, PAINT2, .025); lathe_at(0, 2.14, -.94, [(0, -.05), (.12, -.07), (.24, -.13), (.27, -.18), (.285, -.18), (.26, -.1), (.12, -.0), (0, .02)][::-1], PAINT2, 28, 'z', .003); rod((0, 2.14, -.98), (0, 2.14, -1.18), .014, GUNMETAL, 8); lathe_at(0, 2.14, -1.18, [(0, -.03), (.035, -.02), (.035, .02), (0, .03)][::-1], BLACK, 12, 'z')
        box(.42, 2.52, -.3, .22, .2, .24, PAINT2, .02); box(.42, 2.54, -.425, .16, .12, .012, GLASS, .004)
        hatch(-.4, 2.48, .3, .3, ry=180, scopes=5); hatch(.4, 2.49, .55, .27, ry=180)
        machinegun(-.4, 2.78, -.05, False, False)
        # Radar mast (the turning dish is its own piece)
        prism([(1.3, 2.4), (2.0, 2.4), (1.9, 2.62), (1.5, 2.62)], 'x', -.3, .3, PAINT, .02); lathe_at(0, 2.6, 1.72, [(.17, 0), (.17, .08), (.12, .12), (0, .12)], GUNMETAL, 22, 'y', .006)
        # Basket round the back
        if LV < 2:
            for y in (1.78, 2.0, 2.2): tube([(.84, y, 1.9), (.84, y, 2.36), (-.84, y, 2.36), (-.84, y, 1.9)], .013, GUNMETAL, 6, round_=.08)
            for x in (-.6, -.2, .2, .6): tube([(x, 1.76, 1.95), (x, 1.76, 2.36), (x, 2.22, 2.36)], .011, GUNMETAL, 6)
        roll((-.72, 1.92, 2.14), (.0, 1.92, 2.14), .13); crate(.42, 1.78, 2.14, .5, .26, .32, 0, PAINT2, '35 MM')
        antenna(.78, 2.46, 1.75, 1.9, 8)
        for s in (-1, 1): text('AA 77', .22, WHITE, s * (.993 + .005), 2.0, .85, rx=0, ry=s * 90) if 0 else None
        with at(.93, 2.0, 1.56, ry=0, rz=10.3): text('AA 77', .17, WHITE, .012, 0, 0, ry=90)
        with at(-.93, 2.0, 1.56, ry=0, rz=-10.3): text('AA 77', .17, WHITE, -.012, 0, 0, ry=-90)
    with part('radar'):
        rod((0, 2.7, 1.72), (0, 2.86, 1.72), .07, GUNMETAL, 14); box(0, 2.9, 1.72, .5, .09, .16, PAINT2, .014)
        # Curved open-work reflector and its feed horn
        rows = [np.linspace(-.72, .72, (15, 9, 5)[LV])]
        def sf(u, v): x = (u - .5) * 1.5; y = v * .5; return np.array([x, 2.95 + y, 1.72 + .1 - .28 * (x / .75) ** 2 - .1 * (v - .5) ** 2])
        g = [[sf(u, v) for v in np.linspace(0, 1, 5)] for u in np.linspace(0, 1, (15, 9, 5)[LV])]
        for r_ in range(5): tube([row[r_] for row in g], .013, PAINT2, 6)
        for row in (g[::1] if LV == 0 else g[::2]): tube(row, .009 if LV == 0 else .012, PAINT2, 5)
        plate([g[0][0], g[-1][0], g[-1][4], g[0][4]], .004, GUNMETAL, 0, .3, lift=.06, out=(0, 0, 1)) if 0 else None
        for s in both(): rod((.2, 2.93, 1.72), (.3, 2.98, 1.76), .02, GUNMETAL, 8)
        tube([(0, 2.92, 1.66), (0, 2.98, 1.35), (0, 3.14, 1.24)], .016, GUNMETAL, 6, round_=.06); box(0, 3.18, 1.25, .26, .09, .1, BLACK, .012)
