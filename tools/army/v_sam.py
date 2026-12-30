"""Air defence lorry: a low armoured cab, a radar on a mast behind it and four missile canisters on a turntable."""


def build():
    AX = (-3.2, 1.6, 3.0)
    MODEL.info['pivots'] = {'turret': [0, 3.4, 1.7], 'radar': [0, 2.62, -1.45]}
    MODEL.sooty.append([1.12, 1.6, -.6, .5]); MODEL.sooty.append([0, 1.7, 3.2, 1.3])
    chassis(-3.9, 4.1, .86, AX, .55, 1.1)
    # --- Cab: faceted armour, narrow windows, nose hanging ahead of the wheels
    W = 1.2
    pts = []
    for z, y, x in ((-4.12, 1.0, 1.12), (-4.3, 1.42, 1.12), (-3.98, 1.98, 1.2), (-3.42, 2.72, 1.04), (-2.05, 2.76, 1.04), (-1.92, 1.98, 1.2), (-1.92, 1.36, 1.2), (-3.98, 1.36, 1.2)): pts += [(x, y, z), (-x, y, z)]
    hull(pts, PAINT, .035)
    prism([(-4.1, .98), (-4.02, 1.38), (-3.96, 1.38)] + bay(-3.2, .55, .72, a0=25, a1=155)[::-1][::-1] + [(-2.45, 1.38), (-1.94, 1.38), (-1.94, 1.1), (-2.44, .98)], 'x', -1.14, 1.14, PAINT, .02) if 0 else None
    A = np.array([(-1.17, 2.0, -3.965), (1.17, 2.0, -3.965)]); T = np.array([(-1.03, 2.7, -3.435), (1.03, 2.7, -3.435)]); nr = np.array([0, .6, -.8])
    for s in (-1, 1):
        q = [A.mean(0) + [s * .07, .07, .053], A[(s + 1) // 2] + [-s * .1, .07, .053], T[(s + 1) // 2] + [-s * .08, -.09, -.068], T.mean(0) + [s * .07, -.09, -.068]]
        plate(q, .035, PAINT, .01, -.03, out=nr); pane([np.array(p) + nr * .035 for p in q], .03, frame=.045, out=nr)
    wipers(A + nr * .06, T + nr * .06)
    # Armoured shutters folded up on the roof
    for s in both(): plate([(.08, 2.77, -3.36), (.98, 2.77, -3.36), (.98, 2.79, -2.86), (.08, 2.79, -2.86)], .03, PAINT, .01, lift=.01); hinge((.3, 2.79, -3.38), (1, 0, 0), .018, .12); hinge((.76, 2.79, -3.38), (1, 0, 0), .018, .12)
    # Face: vents, lamps deep in armoured holes, tow gear
    f0, f1 = np.array([0, 1.42, -4.3]), np.array([0, 1.98, -3.98]); d = f1 - f0; fn = np.array([0, d[2], -d[1]]); fn = fn / np.linalg.norm(fn); fn = fn if fn[2] < 0 else -fn
    F = lambda x, t, l=0: tuple(f0 + d * t + fn * l + np.array([x, 0, 0]))
    lid([F(-.62, .12), F(.62, .12), F(.62, .88), F(-.62, .88)], 0, t=.02, out=fn, b=.01)
    for i in range((7, 4, 0)[LV]):
        t = .22 + i * (.095 if LV == 0 else .17); plate([F(-.54, t, .022), F(.54, t, .022), F(.54, t + .05, .022), F(-.54, t + .05, .022)], .003, GAP, 0, out=fn); plate([F(-.55, t + .05, .02), F(.55, t + .05, .02), F(.55, t + .075, .05), F(-.55, t + .075, .05)], .012, PAINT, .003, out=fn)
    prism([(-4.5, .7), (-4.42, .62), (-4.0, .62), (-4.0, 1.12), (-4.34, 1.12), (-4.5, .98)], 'x', -1.22, 1.22, PAINT2, .025)
    for s in both():
        box(.88, .88, -4.5, .5, .24, .03, GAP, .004); headlamp(1.0, .88, -4.5, .088); headlamp(.77, .88, -4.49, .064, False, GUNMETAL); shackle(.38, .8, -4.5, -1, .06)
        box(1.17, 1.24, -4.18, .06, .12, .05, AMBER, .012); box(.86, 1.25, -4.24, .36, .1, .04, CONVOY, .01) if 0 else None
        handle((.78, 1.5, -4.27), (.78, 1.9, -4.04), fn, .012, lift=.05)
        # Door, step, mirrors
        dr = [(1.2, 1.44, -3.62), (1.2, 1.44, -2.5), (1.2, 1.97, -2.5), (1.2, 1.97, -3.62)]
        lid(dr, 0, t=.022, out=(1, 0, 0)); up = lambda z, y: 1.2 - (y - 1.98) / .76 * .16
        plate(around(up, [(-3.74, 2.0), (-2.5, 2.0), (-2.5, 2.7), (-3.32, 2.7)]), .02, PAINT, .008, .012, out=(1, .2, 0)); pane(around(lambda z, y: up(z, y) + .02, [(-3.6, 2.08), (-2.62, 2.08), (-2.62, 2.58), (-3.3, 2.58)]), 0, out=(1, .2, 0), frame=.045)
        box(1.235, 1.86, -2.68, .03, .05, .2, GUNMETAL, .01); handle((1.21, 1.5, -2.4), (1.21, 1.94, -2.4), (1, 0, 0), .014, lift=.07); hinge((1.23, 1.56, -3.64), (0, 1, 0), .018, .12); hinge((1.23, 1.86, -3.64), (0, 1, 0), .018, .12)
        plate(around(up, [(-2.4, 2.1), (-2.06, 2.1), (-2.1, 2.55), (-2.4, 2.55)]), .012, PAINT, .006, out=(1, .2, 0))
        mirror_arm(1.17, 2.06, -3.82, .5, .26); arch(-3.2, .55, .72, .82, 1.26, 8, 172, .035, PAINT)
        tube([(1.06, 1.2, -2.38), (1.16, .86, -2.38), (1.16, .86, -2.02), (1.06, 1.2, -2.02)], .017, GUNMETAL, 6); box(1.16, .86, -2.2, .2, .03, .36, GUNMETAL, .005)
        smokers(.92, 2.86, -2.3, 3, -28, 40, 10)
    hatch(-.45, 2.77, -2.45, .28, ry=180, scopes=3)
    with at(.42, 2.76, -2.45): rod((0, 0, 0), (0, .12, 0), .1, PAINT2, 14); lathe_at(0, .12, 0, [(.13, 0), (.13, .2), (.09, .25), (0, .26)], PAINT2, 18, 'y', .01); box(0, .24, -.12, .14, .1, .02, GLASS, .004)
    antenna(1.0, 2.7, -2.1, 2.2, 6); antenna(-1.0, 2.7, -2.1, 1.6, 9)

    # --- Equipment bay behind the cab: generator, radar mast
    box(0, 1.72, -1.32, 2.36, 1.12, 1.0, PAINT, .03); box(0, 2.31, -1.32, 2.2, .06, .9, PAINT2, .01)
    for s in both():
        for z0, z1 in ((-1.77, -1.35), (-1.3, -.88)): lid([(1.18, 1.24, z0), (1.18, 1.24, z1), (1.18, 2.2, z1), (1.18, 2.2, z0)], 0, t=.018, out=(1, 0, 0))
        if LV < 2:
            for i in range(8 if LV == 0 else 4): box(1.2, 1.36 + i * (.085 if LV == 0 else .17), -1.56, .02, .04, .32, GUNMETAL, .004, rz=28)
        box(1.21, 1.74, -.98, .02, .12, .05, STEEL, .005)
    tube([(1.0, 1.3, -.74), (1.12, 1.36, -.66), (1.12, 2.5, -.66), (1.12, 2.62, -.56)], .05, BURNT, 9, round_=.07); rod((1.12, 1.55, -.66), (1.12, 2.2, -.66), .09, BURNT, 14, b=.02)
    with part('radar'):
        rod((0, 2.33, -1.45), (0, 2.56, -1.45), .17, PAINT2, 18, b=.01); box(0, 2.64, -1.45, .56, .2, .42, PAINT, .03)
        for s in both(): prism([(-1.55, 2.6), (-1.35, 2.6), (-1.36, 2.98), (-1.5, 2.98)], 'x', .3, .35, PAINT, .008)
        with at(0, 3.12, -1.5, rx=14):
            box(0, 0, 0, 1.9, .82, .13, PAINT, .025); box(0, 0, -.068, 1.8, .72, .012, PAINT2, .004); box(0, 0, .1, .7, .5, .12, PAINT2, .02)
            if LV == 0:
                for i in range(12): box(-.825 + i * .15, 0, -.078, .012, .7, .012, GUNMETAL, .001)
                for i in range(4): box(0, -.24 + i * .16, -.078, 1.78, .012, .012, GUNMETAL, .001)
                for x in (-.7, .7): box(x, 0, .075, .05, .78, .04, PAINT, .006)
            box(0, .47, -.02, 1.3, .1, .09, PAINT2, .014)

    # --- Flat bed with the launcher's turntable, lockers and jacks
    box(0, 1.24, 1.72, 2.4, .14, 4.7, PAINT2, .02)
    for s in both(): prism([(-.62, 1.0), (4.05, 1.0), (4.05, 1.17), (-.62, 1.17)], 'x', .42, .56, GUNMETAL, .01)
    if LV == 0:
        for i in range(30):
            for x in (-.98, .98): box(x, 1.314, -.5 + i * .148, .34, .008, .05, GUNMETAL, .001)
    lathe_at(0, 1.3, 1.7, [(.86, 0), (.86, .08), (.78, .11), (.78, .16), (0, .16)], PAINT, 30, 'y', .008)
    if LV == 0:
        for i in range(24): a = i / 24 * 2 * math.pi; bolt((.82 * math.cos(a), 1.395, 1.7 + .82 * math.sin(a)), (0, 1, 0), .022, .016, STEEL)
    for s in both():
        box(1.02, .82, .0, .4, .5, 1.0, PAINT, .018)
        for z in (-.26, .24): lid([(1.22, .6, z - .22), (1.22, .6, z + .22), (1.22, 1.04, z + .22), (1.22, 1.04, z - .22)], 0, t=.014, out=(1, 0, 0)); box(1.242, .98, z, .02, .03, .1, STEEL, .005)
        arch(1.6, .55, .66, .88, 1.28, 22, 158, .025, PAINT); arch(3.0, .55, .66, .88, 1.28, 22, 158, .025, PAINT)
        for z in (-.45, .75, 2.3, 3.8): box(1.21, 1.24, z, .02, .05, .1, AMBER, .006)
        # Stabiliser jacks, feet raised
        for z in (.68 if 0 else .72, 3.88):
            box(1.06, .98, z, .36, .16, .16, PAINT, .014); box(1.24, .92, z, .18, .5, .2, PAINT, .016); rod((1.24, .7, z), (1.24, .36, z), .05, STEEL, 12); lathe_at(1.24, .3, z, [(.0, 0), (.17, 0), (.17, .035), (.06, .08), (0, .08)], GUNMETAL, 16, 'y', .006)
            if LV < 2: chevrons(1.16, 1.32, .98, z + .102, .24, 2)
    # Back end
    box(0, 1.0, 4.08, 2.36, .3, .1, PAINT, .016)
    for s in both(): taillamp(.98, 1.02, 4.13, .26, .11); shackle(.42, .92, 4.13, 1, .06)
    chevrons(-.68, .68, 1.07, 4.133, .13, 9); text('40 AD 27', .1, WHITE, 0, .93, 4.133)
    ladder((-.72, .6, 4.2), (-.72, 1.32, 4.16), .34, 3); box(1.09 if 0 else 0, .7, 4.1, .3, .2, .06, GUNMETAL, .012)

    # --- Launcher
    with part('turret'):
        c = 1.7
        lathe_at(0, 1.47, c, [(.74, 0), (.74, .1), (.66, .14), (0, .14)], PAINT, 28, 'y', .01)
        box(0, 1.72, c + .1, 1.36, .28, 1.5, PAINT, .03)
        for s in both():
            prism([(c - .3, 1.8), (c + .86, 1.8), (c + 1.12, 2.1), (c + 1.12, 2.42), (c + .84, 2.42), (c + .3, 2.08)], 'x', .74, .84, PAINT, .018)
            lathe_at(.84, 2.22, c + .94, [(.13, 0), (.13, .05), (.07, .07), (0, .07)], GUNMETAL, 16, 'x', .006)
            box(.86, 1.74, c - .34, .3, .36, .62, PAINT2, .02); lid([(1.01, 1.6, c - .6), (1.01, 1.6, c - .08), (1.01, 1.88, c - .08), (1.01, 1.88, c - .6)], 0, t=.012, out=(1, 0, 0), mat=PAINT2)
            # Rams that raise it
            rod((.5, 1.88, c - .42), (.5, 2.42, c + .02), .075, PAINT2, 14, b=.01); rod((.5, 2.4, c + .0), (.5, 2.9, c + .4), .045, CHROME if 'CHROME' in globals() else STEEL, 12)
        with at(0, 2.22, c + .94, rx=55):
            # Cradle: rails, cross-frames
            for s in both(): box(.5, -.12, -1.6, .12, .16, 3.0, PAINT, .014)
            for z in (-.2, -1.1, -2.0, -2.95):
                box(0, -.12, z, 1.36, .12, .12, PAINT, .012)
                for x in (-.71, .0, .71): box(x, .64, z, .05, 1.44, .1, PAINT, .01)
                for y in (.64, 1.36): box(0, y, z, 1.46, .05, .1, PAINT, .01)
            for x in (-.355, .355):
                for y in (.28, .99):
                    lathe_at(x, y, -3.62, [(0, .05), (.2, .03), (.285, 0), (.31, .03), (.31, .14), (.29, .16), (.29, 3.72), (.31, 3.74), (.31, 3.84), (.24, 3.9), (0, 3.9)], PAINT, 26, 'z', .008, mats=None)
                    lathe_at(x, y, -3.635, [(0, .02), (.19, .012)], RED, 24, 'z')
                    for z in (-3.0, -2.45, -1.55, -.65): lathe_at(x, y, z, [(.29, 0), (.312, .006), (.312, .05), (.29, .056)], PAINT2, 26, 'z') if LV < 2 else None
                    if LV == 0:
                        for a in range(8): p = a / 8 * 2 * math.pi + .2; bolt((x + .315 * math.cos(p), y + .315 * math.sin(p), -3.53), (math.cos(p), math.sin(p), 0), .014, .012, STEEL)
                    for s in (-1, 1):
                        if s * x > 0: text('AD-4 LIVE', .1, YELLOW, x + s * .292, y, -2.0, ry=s * 90) if LV < 2 else None
            for x in (-.2, .2): tube([(x, -.02, .34), (x, -.2, .1), (x * 1.8, -.24, -.4)], .02, BLACK, 7, round_=.06)
        for s in both(): tube([(.6, 1.86, c + .7), (.62, 2.05, c + 1.0), (.4, 2.0, c + 1.3), (.3, 1.9, c + 1.0)], .018, BLACK, 7, round_=.08)
    for s in (-1, 1):
        text('AD 27', .17, WHITE, s * 1.2225, 1.72, -3.24, ry=s * 90); emblem(.26, x=s * 1.2225, y=1.72, z=-2.7 - (.06 if s < 0 else 0), ry=s * 90)
        text('NO STEP', .05, YELLOW, s * 1.2, 1.15, .25, ry=s * 90) if 0 else None
    text('40 AD 27', .1, WHITE, 0, .98, -4.503, ry=180)
    wheel('wheel', .55, .36, .3, 22, 'chevron', 10, hubcap='cap', deep=.07)
    put_wheel('wheel', 1.1, .55, -3.2, 2); put_wheel('wheel', 1.1, .55, 1.6, 1); put_wheel('wheel', 1.1, .55, 3.0, 1)
