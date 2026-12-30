"""Army motorbike: a tall single on knobbly tyres, guards on everything, canvas panniers and a rifle in a scabbard."""


def spoked(name, r, w, rim, disc):
    """A spoked wheel with a knobbly tyre."""
    with part(name):
        h = w / 2; c = r - .016
        lathe([(rim, -h * .55), (rim + .02, -h * .8), ((rim + c) / 2, -h), (c * .96, -h * .85), (c, -h * .45), (c, h * .45), (c * .96, h * .85), ((rim + c) / 2, h), (rim + .02, h * .8), (rim, h * .55)], RUBBER, (36, 32, 40)[LV], 'x', soft=.5)
        lathe([(rim - .02, -h * .5), (rim + .012, -h * .6), (rim + .012, h * .6), (rim - .02, h * .5), (rim - .026, 0)], STEEL, (32, 28, 36)[LV], 'x', soft=.6, closed=True)
        for i in range((26, 0, 0)[LV]):
            for x, y in ((0, 0), (-.55, .5), (.55, .5)):
                with at(rx=(i + y) / 26 * 360): box(x * w * .62, c + .008, 0, w * (.34 if not x else .24), .022, .042, RUBBER, .004, wear=0, rz=-x * 28)
        lathe([(0, -.05), (.04, -.05), (.04, -.035), (.026, -.03), (.026, .03), (.04, .035), (.04, .05), (0, .05)], STEEL, 16, 'x', b=.003)
        n = (28, 14, 6)[LV]
        for i in range(n):
            a = i / n * 2 * math.pi; b = a + (.35 if i % 2 else -.35); sx = .034 if i % 4 < 2 else -.034
            tube([(sx, .036 * math.cos(b), .036 * math.sin(b)), (0, (rim - .02) * math.cos(a), (rim - .02) * math.sin(a))], .0028 if LV == 0 else .004, STEEL, 4)
        lathe_at(disc, 0, 0, [(.07, -.003), (.12, -.003), (.12, .003), (.07, .003)], STEEL, 26, 'x', closed=True)
        if LV == 0: [bolt((disc + math.copysign(.004, disc), .05 * math.cos(a), .05 * math.sin(a)), (math.copysign(1, disc), 0, 0), .006, .004) for a in np.linspace(0, 2 * math.pi, 7)[:-1]]


def build():
    MODEL.info['inside'] = True; MODEL.info['fine'] = .06; MODEL.info['low'] = .55; MODEL.info['pivots'] = {'bars': [0, .34, -.74]}
    MODEL.sooty.append([.15, .62, .8, .2])
    n = (10, 7, 5)[LV]; T = lambda pts, r=.016, m=PAINT2, round_=.05: tube(pts, r, m, n, round_=round_ if LV < 2 else 0, wear=1)
    # --- Frame: headstock, spine, cradle under the engine, subframe, swinging arm and shock
    T([(0, .96, -.44), (0, .86, -.1), (0, .8, .22)], .026)
    for s in both():
        T([(.02, .86, -.46), (.1, .5, -.36), (.12, .24, -.18), (.12, .22, .2), (.09, .42, .3), (.07, .82, .22)], .016)
        T([(.05, .83, .1), (.12, .86, .5), (.12, .84, .92)], .014); T([(.09, .46, .28), (.12, .84, .72)], .012)
        T([(.1, .4, .22), (.1, .36, .5), (.1, .34, .74)], .022, STEEL, .02)
        box(.1, .34, .74, .02, .06, .1, STEEL, .008)
        # Foot pegs, brake, gear, engine guard
        T([(.12, .3, .06), (.27, .3, .06)], .012, STEEL, 0); box(.23, .315, .06, .08, .012, .05, RUBBER, .003); T([(.13, .42, .42), (.25, .42, .42)], .01, STEEL, 0)
        T([(.1, .5, -.36), (.3, .5, -.32), (.31, .34, -.22), (.12, .25, -.16)], .013, GUNMETAL, .07)
    rod((0, .38, .42), (0, .72, .22), .03, GUNMETAL, 12); 
    if LV < 2:
        u = np.array([0, .34, -.2]); tube([tuple(np.array([0, .36, .44]) + u * (.1 + .8 * i / 40) + np.array([math.cos(i / 40 * 12 * math.pi) * .042, math.sin(i / 40 * 12 * math.pi) * .042 * .5, math.sin(i / 40 * 12 * math.pi) * .036])) for i in range(41)], .007, RED, 5)
    prism([(-.34, .26), (-.18, .19), (.18, .18), (.2, .2), (-.17, .21), (-.32, .28)], 'x', -.13, .13, STEEL, .005)
    # --- Engine: cases, finned barrel and head, carb, exhaust round to the silencer
    hull([(-.1, .24, -.2), (.1, .24, -.2), (-.1, .22, .2), (.1, .22, .2), (-.13, .38, -.24), (.13, .38, -.24), (-.13, .44, .24), (.13, .44, .24), (-.1, .5, -.1), (.1, .5, -.1), (-.1, .5, .2), (.1, .5, .2)], GUNMETAL, .02)
    for s in both(): lathe_at(.12, .35, -.05 if s > 0 else -.02, [(0, .03), (.09, .03), (.11, .015), (.115, 0)][::-1], STEEL, 22, 'x', .004); lathe_at(.12, .36, .15, [(0, .02), (.06, .02), (.07, 0)][::-1], GUNMETAL, 18, 'x', .003)
    with at(0, .5, -.06, rx=9):
        for i in range((9, 5, 0)[LV]): box(0, .01 + i * (.024 if LV == 0 else .045), 0, .2 if i < 6 else .22, .011, .2 if i < 6 else .23, GUNMETAL, .003 if LV == 0 else 0)
        box(0, .1, 0, .13, .22, .14, GUNMETAL, .01); box(0, .235, 0, .15, .05, .18, STEEL, .012); lathe_at(.075, .1, .0, [(0, 0), (0, 0)], STEEL, 4) if 0 else None
    box(0, .62, .15, .08, .09, .12, STEEL, .014); box(0, .62, .25, .16, .2, .14, BLACK, .025)
    tube([(.03, .7, -.16), (.05, .68, -.32), (.13, .52, -.34), (.16, .34, -.2), (.16, .42, .15), (.17, .55, .4)], .021, BURNT, 9, round_=.09); 
    with at(.18, .6, .62, rx=-14): lathe([(0, -.24), (.03, -.24), (.055, -.19), (.058, .2), (.045, .24), (.02, .24), (.018, .2), (0, .2)], BURNT, 18, 'z', .004); box(.056, 0, 0, .01, .07, .3, GUNMETAL, .004)
    # Chain, sprocket
    if LV < 2: tube([(-.13, .4, .16), (-.13, .39, .74)], .008, GUNMETAL, 5); tube([(-.13, .31, .16), (-.13, .29, .74)], .008, GUNMETAL, 5); box(-.14, .41, .45, .012, .05, .5, PAINT2, .006)
    lathe_at(-.13, .34, .74, [(.05, -.004), (.085, -.004), (.085, .004), (.05, .004)], GUNMETAL, 22, 'x', closed=True)
    # --- Tank, seat, side panels, rear guard, rack
    hull([(-.1, .85, -.36), (.1, .85, -.36), (-.14, .92, -.34), (.14, .92, -.34), (-.09, 1.04, -.33), (.09, 1.04, -.33), (-.155, .84, -.12), (.155, .84, -.12), (-.15, 1.03, -.14), (.15, 1.03, -.14), (-.07, 1.085, -.16), (.07, 1.085, -.16), (-.08, .84, .12), (.08, .84, .12), (-.09, .95, .12), (.09, .95, .12), (-.05, .98, .1), (.05, .98, .1)], PAINT, .022, soft=.4)
    lathe_at(0, 1.075, -.2, [(.036, 0), (.036, .012), (.03, .02), (0, .022)], STEEL, 16)
    hull([(-.09, .86, .04), (.09, .86, .04), (-.1, .95, .08), (.1, .95, .08), (-.13, .87, .5), (.13, .87, .5), (-.13, .93, .46), (.13, .93, .46), (-.12, .88, .84), (.12, .88, .84), (-.12, .97, .8), (.12, .97, .8), (-.12, .96, .54), (.12, .96, .54)], SEAT, .025, soft=.3)
    for s in both(): plate([(.125, .58, .16), (.135, .6, .42), (.13, .84, .5), (.115, .84, .14)], .014, PAINT, .006, 0, out=(1, 0, 0))
    k = 9; th = np.radians(np.linspace(20, 118, k)); sheet(lambda u, v: np.array([(v - .5) * .16, .36 + math.sin(math.radians(20 + 98 * u)) * (.43 + .012 * (1 - (2 * v - 1) ** 2)), .74 + math.cos(math.radians(20 + 98 * u)) * (.43 + .012 * (1 - (2 * v - 1) ** 2))]), k, 4, PAINT, double=True)
    for x in (-.13, .13): T([(x, .97, .56), (x, .99, 1.08)], .008, GUNMETAL, 0)
    for z in (.88, .98, 1.08): T([(-.13, .985, z), (.13, .985, z)], .007, GUNMETAL, 0)
    pack(0, .99, .98, 90, .62) if 0 else roll((-.2, 1.07, .98), (.2, 1.07, .98), .075)
    taillamp(0, .84, 1.16, .1, .06); T([(0, .92, 1.02), (0, .88, 1.12)], .01, GUNMETAL, 0)
    # Panniers, jerrycan, scabbard with a rifle's butt showing
    for s in both():
        T([(.13, .88, .56), (.22, .86, .58), (.22, .56, .6), (.22, .56, .98), (.22, .86, 1.0), (.13, .9, 1.0)], .008, GUNMETAL, .04)
        if s < 0: box(.3, .72, .79, .14, .3, .38, CANVAS, .035); box(.3, .85, .79, .155, .08, .39, CANVAS, .025); [strapr((.376, .88, z), (.376, .66, z), .024, STRAP) for z in (.69, .89)]
    box(.29, .72, .8, .12, .32, .36, PAINT, .02); box(.352, .72, .8, .01, .24, .28, PAINT, .006); 
    if LV == 0: [box(.36, .86, z, .02, .05, .03, STEEL, .004) for z in (.7, .9)]
    # --- Front end: forks, headlamp, bars, guard (turns with the wheel)
    with part('bars'):
        ax = np.array([0, .34, -.74]); tp = np.array([0, 1.02, -.42]); u = (tp - ax); D = lambda t, x=0, f=0: tuple(ax + u * t + np.array([x, 0, f]))
        for s in both():
            rod(D(-.02, .085), D(.5, .085), .029, PAINT2, 14, b=.004); rod(D(.48, .085), D(1.02, .085), .019, CHROME, 12); lathe_at(*[0, 0, 0], [(0, 0), (0, 0)], STEEL, 4) if 0 else None
            if LV < 2: rod(D(.5, .085), D(.7, .085), .027, RUBBER, 12)
            box(.08, .34, -.74, .05, .07, .07, PAINT2, .012)
            # Bars: rise, bend back, grips, levers, mirror
            T([(.0, 1.1, -.42), (.09, 1.1, -.42), (.17, 1.17, -.4), (.36, 1.19, -.32)], .011, GUNMETAL, .04); rod((.27, 1.182, -.36), (.39, 1.193, -.307), .017, RUBBER, 10); T([(.25, 1.18, -.38), (.28, 1.17, -.43), (.39, 1.175, -.375)], .006, STEEL, .02)
            T([(.2, 1.18, -.385), (.24, 1.32, -.4)], .005, GUNMETAL, 0); lathe_at(.25, 1.34, -.4, [(0, .012), (.05, .01), (.05, -.004), (0, -.004)][::-1], CHROME, 16, 'z') ; box(.4, 1.2, -.4, .03, .09, .14, BLACK, .012) if 0 else None
        for t in (.72, 1.0): box(*D(t), .24, .035, .09, PAINT2, .012, rx=-25)
        if LV < 2: tube([D(.95, .03, -.06), (.05, .95, -.58), D(.55, .07, -.05), D(.12, .085, -.03)], .006, HOSE, 5, round_=.06); tube([D(1.0, -.04, -.05), (-.05, 1.0, -.6), (-.02, .86, -.4)], .006, HOSE, 5, round_=.06)
        with at(0, .99, -.6): headlamp(0, 0, 0, .08, False)
        for s in both(): hull([(.03, 1.02, -.45), (.06, 1.02, -.45), (.03, 1.02, -.39), (.06, 1.02, -.39), (.03, 1.115, -.445), (.06, 1.115, -.445), (.03, 1.115, -.395), (.06, 1.115, -.395)], PAINT2, .006)
        for s in both(): T([(.085, .98, -.5), (.1, .99, -.6)], .008, GUNMETAL, 0); box(.15, .98, -.56, .06, .04, .04, AMBER, .012); box(.12, .98, -.55, .05, .012, .012, BLACK, .003)
        lathe_at(-.0, 1.12, -.5, [(.042, 0), (.045, .025), (.038, .03), (0, .03)], BLACK, 16, 'y', .003)
        sheet(lambda u, v: np.array([(v - .5) * .13, .34 + math.sin(math.radians(35 + 115 * u)) * (.4 + .012 * (1 - (2 * v - 1) ** 2)), -.74 + math.cos(math.radians(35 + 115 * u)) * (.4 + .012 * (1 - (2 * v - 1) ** 2))]), 10, 4, PAINT, double=True)
        for s in both(): T([(.066, .7, -.74), (.09, .55, -.68)], .007, GUNMETAL, 0)
        plate([(-.1, .8, -.555), (.1, .8, -.555), (.1, .9, -.56), (-.1, .9, -.56)], .006, BLACK, .002, 0, out=(0, 0, -1)) if 0 else None
    for s in (-1, 1): text('MB 3', .07, WHITE, s * .1505, .95, -.15, ry=s * 90) if 0 else None
    text('MB 3', .075, WHITE, .358, .73, .8, ry=90); text('MB 3', .05, WHITE, 0, .73, 1.177) if 0 else None
    spoked('front', .34, .1, .24, .07); spoked('back', .34, .13, .22, .07)
    for n_, z, k_ in (('front', -.74, 2), ('back', .74, 1)): MODEL.places.append([n_, 0, .34, z, k_, False]); MODEL.muddy.append([0, .34, z, .5])
