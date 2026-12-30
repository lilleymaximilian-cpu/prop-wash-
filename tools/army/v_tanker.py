"""Fuel bowser: a flat-fronted cab ahead of an oval tank, with catwalk, hose lockers and warning boards."""


def oval(w, h, n):
    return [(w * math.copysign(abs(math.cos(a)) ** .82, math.cos(a)), h * math.copysign(abs(math.sin(a)) ** .82, math.sin(a))) for a in np.arange(n) / n * 2 * math.pi]


def build():
    AX = (-3.4, 1.4, 3.0)
    chassis(-4.2, 4.3, .86, AX, .55, 1.1)
    MODEL.sooty.append([-1.1, 2.6, -1.95, .5])
    # --- Cab: tall flat face, raked a little, sitting right over the front wheels
    W = 1.18
    prism([(-4.38, 1.02), (-4.38, 1.95), (-4.34, 2.0), (-2.62, 2.0), (-2.62, 1.3), (-2.68, 1.24)] + [(z, y) for z, y in bay(-3.4, .55, .74, a0=8, a1=150)][::-1] + [(-4.2, .92)], 'x', -W, W, PAINT, .03)
    A = [(-W, 1.98, -4.36), (W, 1.98, -4.36)]; T = [(-1.1, 2.86, -4.12), (1.1, 2.86, -4.12)]
    hull(A + T + [(-W, 1.98, -2.62), (W, 1.98, -2.62), (-1.1, 2.88, -2.7), (1.1, 2.88, -2.7)], PAINT, .04)
    hull([(-1.12, 2.86, -4.1), (1.12, 2.86, -4.1), (-1.12, 2.88, -2.72), (1.12, 2.88, -2.72), (-.95, 2.98, -3.95), (.95, 2.98, -3.95), (-.95, 2.98, -2.84), (.95, 2.98, -2.84)], PAINT, .03)
    cab_glass(A, T, .1, 0); wipers(A, T, 3)
    # Face: ribbed grille panel, lamps in the bumper, grab rails
    lid([(-.92, 1.2, -4.38), (.92, 1.2, -4.38), (.92, 1.88, -4.38), (-.92, 1.88, -4.38)], 0, t=.012, out=(0, 0, -1))
    box(0, 1.48, -4.396, 1.3, .34, .01, GAP, 0)
    for i in range((6, 4, 0)[LV]): box(0, 1.35 + i * .054 * (1 if LV == 0 else 1.6), -4.402, 1.3, .024, .03, PAINT, .006, rx=-20)
    emblem(.24, x=0, y=1.77, z=-4.396, ry=180)
    for s in both():
        handle((.98, 1.4, -4.385), (.98, 1.9, -4.385), (0, 0, -1), .012, lift=.05); box(1.05, 1.66, -4.385, .09, .14, .03, AMBER, .012)
    hull([(-1.25, .62, -4.46), (1.25, .62, -4.46), (-1.25, 1.02, -4.46), (1.25, 1.02, -4.46), (-1.25, .7, -4.14), (1.25, .7, -4.14), (-1.25, 1.04, -4.14), (1.25, 1.04, -4.14), (-1.2, .56, -4.4), (1.2, .56, -4.4)], PAINT, .025)
    for s in both():
        box(.88, .82, -4.462, .5, .23, .02, GAP, .004); headlamp(.99, .82, -4.478, .088); headlamp(.77, .82, -4.474, .066, guard=False, mat=GUNMETAL); shackle(.4, .72, -4.46)
        box(1.18, .82, -4.44, .07, .16, .05, AMBER, .01)
        if LV == 0: box(.35, .95, -4.465, .4, .05, .01, BLACK, .002)
    text('40 RV 655', .11, WHITE, 0, .82, -4.462, ry=180)
    for s in both():
        cab_door(W, -4.02, -3.0, 1.38, 2.02, 2.82, -3.92, -3.06, 1.108, steps=0); mirror_arm(W, 2.05, -4.18, .55, .26); mirror_arm(W, 2.6, -4.14, .16, .2, .2, .16)
        tube([(1.12, .98, -4.0), (1.2, .7, -4.02), (1.2, .7, -3.86)], .018, GUNMETAL, 6)
        arch(-3.4, .55, .72, .92, 1.27, 12, 172, .03, BLACK); lathe_at(1.0, 2.98, -3.98, [(.055, 0), (.055, .04), (0, .06)], ORANGE, 12)
        with at(.5, 2.98, -3.9): box(0, .05, 0, .28, .1, .12, ORANGE, .02)
    # Air intake snorkel and stack behind the cab
    box(.95, 1.9, -2.42, .32, 1.7, .26, PAINT2, .02); box(.95, 2.86, -2.42, .4, .24, .34, PAINT2, .03)
    if LV == 0:
        for i in range(4): box(.95, 2.79 + i * .045, -2.595, .34, .016, .01, GAP, 0)
    tube([(-1.02, .8, -2.3), (-1.08, 1.0, -2.3), (-1.08, 1.5, -2.3)], .05, BURNT, 9); rod((-1.08, 1.4, -2.3), (-1.08, 2.3, -2.3), .1, BURNT, 16, b=.02); tube([(-1.08, 2.25, -2.3), (-1.08, 2.95, -2.3), (-1.08, 3.05, -2.18)], .055, BURNT, 10, round_=.08)
    with at(0, 1.7, -2.24): spare(0, 0, 0, .53, .34)

    # --- The tank: oval, dished ends, seams with rivet rows, cradles
    Y, Z0, Z1, w, h = 2.22, -1.98, 4.2, 1.2, .92; n = (40, 24, 14)[LV]
    rings = [[(x * k, Y + y * k, z) for x, y in oval(w, h, n)] for z, k in ((Z1 + .12, .6), (Z1 + .06, .88), (Z1, 1), (2.65, 1), (1.1, 1), (-.45, 1), (Z0, 1), (Z0 - .06, .88), (Z0 - .12, .6))]
    loft(rings, PAINT, .012, soft=.5)
    for z in (Z0 + .05, -.45, 1.1, 2.65, Z1 - .05):
        lo = [[(x * k, Y + y * k, a) for x, y in oval(w, h, n)] for a, k in ((z + .045, 1.0), (z + .04, 1.012), (z - .04, 1.012), (z - .045, 1.0))]
        if LV < 2: loft(lo, PAINT, .002, soft=.5, caps=False)
        if LV == 0:
            for i, (x, y) in enumerate(oval(w * 1.013, h * 1.013, 44)):
                if y > -.7: bolt((x, Y + y, z), (x / w, y / h, 0), .012, .008, PAINT)
    for z in (-1.4, .2, 1.9, 3.6):
        for s in both(): hull([(.35, .96, z - .06), (.35, .96, z + .06), (.95, 1.0, z - .06), (.95, 1.0, z + .06), (1.08, 1.68, z - .05), (1.08, 1.68, z + .05), (.35, 1.3, z - .06), (.35, 1.3, z + .06)], PAINT2, .012)
        if LV < 2: tube([(w * 1.02 * math.cos(a), Y + h * 1.02 * math.sin(a), z) for a in np.linspace(-.5, math.pi + .5, 22)], .014, STEEL, 5)
    # Top: catwalk with grating, manholes, rails; ladder at the back
    top = Y + h
    box(0, top + .05, 1.1, .8, .035, 5.6, PAINT2, .006)
    if LV == 0:
        for i in range(38): box(0, top + .071, -1.6 + i * .147, .76, .008, .05, GUNMETAL, .001)
    for z in (-1.2, .35, 1.9, 3.4):
        lathe_at(0, top + .06, z, [(.3, 0), (.3, .06), (.26, .08), (.26, .11), (0, .13)], PAINT, 20, 'y', .006)
        if LV == 0:
            for a in range(6): c, d = math.cos(a * 1.047), math.sin(a * 1.047); box(c * .29, top + .16, z + d * .29, .04, .05, .04, STEEL, .006)
            handle((-.08, top + .185, z), (.08, top + .185, z), (0, 1, 0), .01)
    if LV < 2:
        for s in both():
            tube([(.52, top - .02, -1.75), (.52, top + .55, -1.75), (.52, top + .55, 3.95), (.52, top - .02, 3.95)], .017, GUNMETAL, 6, round_=.08); tube([(.52, top + .3, -1.75), (.52, top + .3, 3.95)], .013, GUNMETAL, 6)
            for z in (-.6, .55, 1.7, 2.85): tube([(.52, top - .02, z), (.52, top + .55, z)], .015, GUNMETAL, 6)
        ladder((.62, 1.15, Z1 + .2), (.62, top + .5, Z1 + .16), .36, 7)
    # --- Along the sides: hose tubes, lockers, pump cabinet, extinguishers
    for s in both():
        rod((1.02, 1.18, -1.7), (1.02, 1.18, .55), .13, PAINT2, 16, b=.012); lathe_at(1.02, 1.18, -1.74, [(0, 0), (.14, 0), (.14, .05), (0, .05)], GUNMETAL, 16, 'z', .006)
        box(1.03, .74, -1.0, .42, .52, .9, PAINT, .018)
        for z in (-1.22, -.78): lid([(1.24, .54, z - .2), (1.24, .54, z + .2), (1.24, .94, z + .2), (1.24, .94, z - .2)], 0, t=.012, out=(1, 0, 0)); box(1.262, .74, z + .13, .014, .1, .03, STEEL, .004)
        arch(1.4, .55, .68, .9, 1.28, 20, 160); arch(3.0, .55, .68, .9, 1.28, 20, 160); box(1.09, .52, 3.82, .4, .48, .015, RUBBER, .004)
        box(1.03, .82, .22, .36, .4, .6, PAINT, .016)
        with at(1.13, .92, -1.72, s=1.15): lathe([(0, 0), (.07, 0), (.07, .38), (.04, .43), (.02, .44), (.02, .49), (0, .49)], RED, 14, 'y', b=.008); box(0, .5, .03, .03, .035, .12, BLACK, .004); box(-.05, .2, 0, .06, .06, .18, GUNMETAL, .004)
        for z in (-.2, .75, 2.2, 3.7): box(1.245, 1.02, z, .02, .05, .09, AMBER, .006)
    if LV < 2:
        for s in (-1, 1): text('FLAMMABLE', .19, WHITE, s * (w + .016), Y + .08, .325, ry=s * 90); text('AVIATION FUEL', .11, YELLOW, s * (w + .016), Y - .12, 1.875, ry=s * 90); text('NO SMOKING WITHIN 15 M', .085, WHITE, s * (w + .016), Y + .1, 1.875, ry=s * 90); emblem(.42, x=s * (w + .016), y=Y + .05, z=3.4, ry=s * 90); text('BAY 4', .1, WHITE, s * (w + .016), Y + .05, -1.2, ry=s * 90)
    # --- Rear: pump panel, reels, lamps, boards
    box(0, 1.22, Z1 + .12, 1.2, .66, .22, PAINT, .02)
    if LV < 2:
        for x in (-.36, 0, .36): lathe_at(x, 1.16, Z1 + .23, [(.09, 0), (.09, .05), (.065, .06), (.065, .13), (.08, .135), (.08, .17), (0, .175)], STEEL, 14, 'z', .004)
        for x in (-.4, -.2): lathe_at(x, 1.42, Z1 + .232, [(.06, 0), (.06, .012), (.05, .012), (.05, .006), (0, .006)], WHITE, 14, 'z')
        for x in (.12, .36): tube([(x - .08, 1.42, Z1 + .26), (x + .08, 1.42, Z1 + .26)], .012, RED, 6); rod((x, 1.42, Z1 + .22), (x, 1.42, Z1 + .26), .012, STEEL, 6)
    box(0, .8, 4.3, 2.4, .16, .12, PAINT, .014)
    chevrons(-1.18, -.68, 1.12, 4.32, .28, 4); chevrons(.68, 1.18, 1.12, 4.32, .28, 4)
    for s in both(): taillamp(.98, .8, 4.36, .28, .1); shackle(.45, .78, 4.36, 1)
    text('40 RV 655', .1, WHITE, 0, .8, 4.362); text('HIGHLY FLAMMABLE', .1, WHITE, 0, Y + .1, Z1 + .1305) if LV < 2 else None
    for s in (-1, 1): text('4 FUEL', .1, WHITE, s * 1.197, 1.6, -3.5, ry=s * 90)
    wheel('wheel', .55, .36, .3, 22, 'block', 10, hubcap='cap', deep=.075)
    put_wheel('wheel', 1.1, .55, -3.4, 2); put_wheel('wheel', 1.1, .55, 1.4, 1); put_wheel('wheel', 1.1, .55, 3.0, 1)
