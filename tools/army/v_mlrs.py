"""Rocket artillery: a flat-faced armoured cab, and two six-tube pods on a cradle that lifts from the back."""


def build():
    AX = (-3.05, 1.55, 2.95)
    MODEL.info['pivots'] = {'turret': [0, 1.7, 2.35]}
    chassis(-3.9, 4.0, .86, AX, .55, 1.1)
    MODEL.sooty += [[0, 1.5, 3.3, 1.3], [-1.05, 2.0, -1.75, .5]]
    # --- Cab: slab sides, upright screen, louvred armour below it
    W = 1.24; b0, b1 = -4.22, -2.05
    pts = []
    for z, y, x in ((b0 + .1, 1.02, 1.16), (b0, 1.2, 1.2), (b0 - .02, 1.78, W), (b0 + .3, 2.62, 1.12), (b0 + .55, 2.74, 1.0), (b1 - .12, 2.74, 1.0), (b1, 2.62, 1.12), (b1, 1.78, W), (b1, 1.35, 1.2), (b1 - .5, 1.35, 1.2)): pts += [(x, y, z), (-x, y, z)]
    hull(pts, PAINT, .035)
    A = np.array([(-W + .04, 1.82, b0 - .002), (W - .04, 1.82, b0 - .002)]); T = np.array([(-1.1, 2.6, b0 + .285), (1.1, 2.6, b0 + .285)]); nr = np.array([0, .32, -.95])
    for i in range(3):   # three panes in bolted frames
        a, c = i / 3 + .014, (i + 1) / 3 - .014
        q = [A[0] + (A[1] - A[0]) * a, A[0] + (A[1] - A[0]) * c, T[0] + (T[1] - T[0]) * c, T[0] + (T[1] - T[0]) * a]
        q = [np.array(q[0]) + [0, .03, .01], np.array(q[1]) + [0, .03, .01], np.array(q[2]) + [0, -.03, -.01], np.array(q[3]) + [0, -.03, -.01]]
        plate(q, .035, PAINT, .01, 0, out=nr); pane([p + nr * .036 for p in q], .035, frame=.04, out=nr)
        if LV == 0: bolts(q[0] + nr * .035 + [.02, .05, 0], q[3] + nr * .035 + [.02, -.05, 0], 5, nr, .013, STEEL)
    wipers(A + nr * .07, T + nr * .07, 3)
    # Blast louvres hinged up over the screen
    with at(0, 2.66, b0 + .2, rx=-14): box(0, 0, -.12, 2.14, .03, .4, PAINT, .01); [box(0, -.02, -.28 + i * .09, 2.06, .03, .012, PAINT2, .003) for i in range(4)] if LV == 0 else None; [hinge((x, .02, .1), (1, 0, 0), .02, .16) for x in (-.8, 0, .8)]
    # Face: grille, lamps, bumper with steps
    lid([(-.72, 1.22, b0 - .004), (.72, 1.22, b0 - .004), (.72, 1.72, b0 - .022), (-.72, 1.72, b0 - .022)], 0, t=.03, out=(0, 0, -1), b=.012); grille(0, 1.47, b0 - .055, 1.26, .38, (15, 9, 0)[LV], .03, PAINT, True)
    prism([(b0 - .22, .72), (b0 - .16, .62), (b0 + .16, .62), (b0 + .16, 1.08), (b0 - .16, 1.08), (b0 - .22, 1.0)], 'x', -1.26, 1.26, PAINT2, .025)
    for s in both():
        box(.98, .87, b0 - .215, .44, .26, .03, GAP, .004); headlamp(1.06, .87, b0 - .245, .095); headlamp(.84, .87, b0 - .24, .06, False, GUNMETAL); box(1.0, 1.42, b0 - .03, .2, .1, .04, AMBER, .012); shackle(.42, .82, b0 - .22, -1, .06)
        # Doors, steps, mirrors, side glass
        z0, z1 = b0 + .3, b0 + 1.36; x = 1.225
        f = lambda z, y: 1.2 + (y - 1.2) / .58 * .04 if y < 1.78 else W - (y - 1.78) / .84 * .12
        lid(around(f, [(z0, 1.38), (z1, 1.38), (z1, 1.77), (z0, 1.77)]), 0, t=.04, out=(1, -.05, 0), b=.012); lid(around(f, [(z0, 1.79), (z1, 1.79), (z1, 2.56), (z0 + .16, 2.56)]), 0, t=.04, out=(1, .14, 0), b=.012)
        pane(around(lambda z, y: f(z, y) + .04, [(z0 + .14, 1.92), (z1 - .12, 1.92), (z1 - .12, 2.46), (z0 + .26, 2.46)]), 0, out=(1, .14, 0), frame=.05)
        if LV == 0: bolts((f(0, 1.45) + .04, 1.45, z0 + .08), (f(0, 1.45) + .04, 1.45, z1 - .08), 7, (1, 0, 0), .016, STEEL)
        box(W + .045, 1.66, z1 - .16, .03, .05, .2, GUNMETAL, .01); handle((W - .01, 1.5, z1 + .1), (W - .06, 2.3, z1 + .1), (1, 0, 0), .016, lift=.07)
        for i, y in enumerate((1.16, .84)): box(1.12 + i * .03, y, b0 + .3 + .2, .2, .035, .44, GUNMETAL, .006)
        mirror_arm(W - .02, 1.95, b0 + .16, .5, .3, .22, .42)
        arch(-3.05, .55, .74, .86, 1.24, 12, 168, .03, PAINT, 15)
        shell = [(z, y) for z, y in ((b1 - .5, 1.36), (b1, 1.36), (b1, 1.0), (b1 - .24, .74))]; prism(shell, 'x', 1.0, 1.2, PAINT, .012)
        prism([(b0 + .1, 1.03), (b0 + .52, 1.03), (b0 + .3, .74), (b0 + .16, .74)], 'x', .9, 1.18, PAINT, .012)
    # Roof: hatch, gun ring cover, beacon, aerials, camouflage net
    hatch(.46, 2.74, -3.05, .32, ry=180, scopes=4); roll((-.98, 2.84, -2.4), (.98, 2.84, -2.4), .11); lathe_at(-.55, 2.74, -3.3, [(.07, 0), (.07, .05), (.05, .1), (0, .11)], AMBER, 14); box(-.5, 2.8, -2.85, .5, .1, .4, PAINT2, .02)
    antenna(-1.0, 2.72, -2.2, 2.3, 6); antenna(1.0, 2.72, -2.2, 1.8, 9)
    # --- Behind the cab: blast wall, exhaust, power pack, spare
    prism([(-1.98, 1.02), (-1.92, 1.02), (-1.86, 2.7), (-1.95, 2.72)], 'x', -1.16, 1.16, PAINT2, .012)
    if LV == 0: [box(x, 1.85, -1.885, .05, 1.6, .05, PAINT2, .008) for x in (-1.0, -.5, 0, .5, 1.0)]
    rod((-1.06, 1.2, -1.7), (-1.06, 2.2, -1.7), .1, BURNT, 16, b=.02); tube([(-1.06, 2.15, -1.7), (-1.06, 2.75, -1.7), (-1.06, 2.86, -1.56)], .055, BURNT, 10, round_=.08); tube([(-.8, .8, -1.9), (-1.06, .9, -1.7), (-1.06, 1.25, -1.7)], .05, BURNT, 9, round_=.08)
    box(.72, 1.42, -1.55, .8, .72, .52, PAINT, .025); lid([(1.12, 1.12, -1.76), (1.12, 1.12, -1.34), (1.12, 1.72, -1.34), (1.12, 1.72, -1.76)], 0, t=.014, out=(1, 0, 0)); grille(.72, 1.48, -1.28, .62, .4, 9, .02, GUNMETAL, False)
    # --- Bed: flat steel deck, walkways, lockers, jacks at the back
    F = 1.28
    box(0, F, 1.2, 2.44, .08, 5.55, PAINT2, .012)
    for i in range((11, 6, 0)[LV]): box(0, F + .046, -1.3 + i * (.5 if LV == 0 else .95), 2.36, .012, .06, PAINT2, .003)
    for s in both():
        prism([(-1.55, F - .22), (3.96, F - .22), (3.96, F - .04), (-1.55, F - .04)], 'x', .42, .54, GUNMETAL, .008)
        for a, b_ in ((-1.42, -.5), (-.44, .48)):
            box(1.04, .88, (a + b_) / 2, .36, .56, b_ - a, PAINT, .018); lid([(1.22, .66, a + .05), (1.22, .66, b_ - .05), (1.22, 1.1, b_ - .05), (1.22, 1.1, a + .05)], 0, t=.016, out=(1, 0, 0), b=.008); box(1.245, 1.02, (a + b_) / 2, .02, .05, .16, GUNMETAL, .006)
            for z in (a + .2, b_ - .2): hinge((1.24, .66, z), (0, 0, 1), .014, .1)
        arch(1.55, .55, .7, .86, 1.26, 20, 160, .03, PAINT, 13); arch(2.95, .55, .7, .86, 1.26, 20, 160, .03, PAINT, 13)
        # Jacks folded up beside the tail
        with at(1.06, 1.02, 3.78): rod((0, -.42, 0), (0, .3, 0), .075, PAINT2, 14, b=.008); rod((0, -.52, 0), (0, -.4, 0), .045, CHROME, 12); lathe_at(0, -.58, 0, [(0, 0), (.17, 0), (.17, .03), (.06, .07), (0, .07)], STEEL, 18, 'y', .005); box(-.2, .1, 0, .5, .14, .16, GUNMETAL, .012)
        taillamp(.78, .88, 4.02, .24, .12); shackle(.46, .84, 4.0, 1); box(1.06, .5, 3.7, .0, .0, .0, GAP, 0) if 0 else None
        for z in (-1.2, .6, 2.3, 3.7): box(1.225, F - .02, z, .02, .05, .1, AMBER, .006)
        tube([(1.2, F + .04, -1.4), (1.2, F + .3, -1.4), (1.2, F + .3, .2), (1.2, F + .04, .2)], .014, GUNMETAL, 6, round_=.05) if LV < 2 else None
    chevrons(-.62, .62, .98, 4.03, .2, 8); box(0, .82, 4.0, .3, .2, .06, GUNMETAL, .012); tube([(0, .86, 4.03), (0, .9, 4.14), (0, .81, 4.2), (0, .74, 4.14), (0, .75, 4.03)], .028, GUNMETAL, 8)
    # --- Turntable and cradle
    lathe_at(0, F + .04, 2.35, [(.86, 0), (.86, .08), (.76, .12), (0, .12)], GUNMETAL, 40, 'y', .008)
    if LV == 0:
        for i in range(24): a = i / 24 * 2 * math.pi; bolt((.81 * math.cos(a), F + .15, 2.35 + .81 * math.sin(a)), (0, 1, 0), .02, .014, STEEL)
    with part('turret'):
        PY, PZ = 1.78, 3.05
        lathe_at(0, F + .17, 2.35, [(.78, 0), (.78, .1), (.7, .14), (0, .14)], PAINT, 36, 'y', .008)
        for s in both():
            prism([(1.75, F + .24), (3.3, F + .24), (3.3, PY - .04), (3.17, PY + .1), (2.95, PY + .1), (2.7, PY - .1)], 'x', .5, .6, PAINT, .014); lathe_at(.6, PY, PZ, [(.12, 0), (.12, .06), (.07, .08), (0, .08)], STEEL, 18, 'x', .005)
            box(.3, F + .36, 2.0, .24, .2, .5, PAINT2, .02)
        # Aimer's box on the left: sight, handwheel
        box(-.86, F + .62, 2.9, .3, .4, .36, PAINT2, .02); box(-.86, F + .74, 2.71, .2, .1, .02, SCREEN, .003); tube([(-1.05 + .11 * math.cos(a), F + .55 + .11 * math.sin(a), 2.9) for a in np.linspace(0, 2 * math.pi, 15)[:-1]], .01, STEEL, 5, closed=True) if LV == 0 else None
        with hub(0, PY, PZ, 5):
            L0, L1 = -1.5, 3.42; Y0, H = 1.86, .98
            for s in both():
                box(.42, Y0 - .05, .95, .13, .12, 4.5, GUNMETAL, .012)      # cradle rails
                rod((.42, Y0 - .12, 1.45), (.36, F + .5, 2.05), .05, CHROME, 12); rod((.39, Y0 - .32, 1.78), (.35, F + .42, 2.1), .075, PAINT2, 14, b=.008)
            for z in (-1.1, .3, 1.7, 3.1): box(0, Y0 - .05, z, 1.0, .1, .1, GUNMETAL, .008)
            for s in both():
                cx = .6; w = 1.12
                # Pod: ribbed skin, end frames, six tubes with their covers
                box(cx, Y0 + H / 2, (L0 + L1) / 2, w - .04, H - .04, L1 - L0 - .1, PAINT, .02)
                for z in (L0, L0 + .9, L0 + 1.8, L0 + 2.7, L0 + 3.6, L1): 
                    box(cx, Y0 + H / 2, z, w, H, .09, PAINT, .014)
                if LV == 0:
                    for z in (L0 + .45, L0 + 1.35, L0 + 2.25, L0 + 3.15, L0 + 4.25):
                        box(cx + w / 2 - .014, Y0 + H / 2, z, .02, H - .12, .05, PAINT, .006); box(cx, Y0 + H - .014, z, w - .12, .02, .05, PAINT, .006)
                    for z in (L0 + .9, L0 + 3.6): tube([(cx - .16, Y0 + H + .01, z), (cx - .16, Y0 + H + .09, z), (cx + .16, Y0 + H + .09, z), (cx + .16, Y0 + H + .01, z)], .018, STEEL, 6, round_=.04)
                    bolts((cx + w / 2 + .001, Y0 + .1, L0), (cx + w / 2 + .001, Y0 + H - .1, L0), 5, (1, 0, 0), .016, STEEL); bolts((cx + w / 2 + .001, Y0 + .1, L1), (cx + w / 2 + .001, Y0 + H - .1, L1), 5, (1, 0, 0), .016, STEEL)
                for i in range(6):
                    x = cx + (i % 3 - 1) * .345; y = Y0 + .27 + (i // 3) * .44
                    with at(x, y, L0 - .045): lathe([(.158, .01), (.158, -.035), (.145, -.04), (.14, -.02)][::-1], PAINT2, 22, 'z', .003); lathe([(.14, -.022), (.05, -.034), (0, -.034)][::-1], RED if (i + (s > 0)) % 3 == 0 and 0 else BLACK, 20, 'z')
                    if LV == 0:
                        for a in (0, 90): 
                            with at(x, y, L0 - .078, rz=a + 45): box(0, 0, 0, .26, .012, .006, YELLOW, 0)
                    with at(x, y, L1 + .045): lathe([(.15, -.01), (.15, .03), (.13, .035), (.12, -.02), (.06, -.03), (0, -.03)], GUNMETAL, 20, 'z', .003); lathe([(.07, -.028), (.075, .0), (.05, -.02), (0, -.02)], BURNT, 14, 'z')
                text('ROCKETS', .11, YELLOW, s * (cx + w / 2 - .012), Y0 + .3, s * 0 + 1.05, ry=s * 90) if 0 else None
    for s in (-1, 1):
        text('RA 40', .16, WHITE, s * (1.222), 1.5, -2.42, ry=s * 90, align=.5) if 0 else None
        emblem(.3, x=s * 1.243, y=1.63, z=-2.4, ry=s * 90); text('RA 40', .1, WHITE, s * 1.226, 1.43, -2.4, ry=s * 90)
        text('STAND CLEAR 30 M', .07, YELLOW, s * 1.2405, .72, -.94, ry=s * 90) if 0 else text('STAND CLEAR 30 M', .055, YELLOW, s * 1.2365, .8, .02, ry=s * 90)
    text('40 RV 640', .1, WHITE, -.0, .76, b0 - .222, ry=180); text('40 RV 640', .09, WHITE, -.0, 1.2, 3.976)
    wheel('wheel', .55, .38, .3, 22, 'chevron', 8)
    put_wheel('wheel', 1.09, .55, AX[0], 2); put_wheel('wheel', 1.09, .55, AX[1], 1); put_wheel('wheel', 1.09, .55, AX[2], 1)
