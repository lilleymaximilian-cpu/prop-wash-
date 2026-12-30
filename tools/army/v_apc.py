"""Eight-wheeled armoured carrier: a long boat-nosed hull, bolted armour, two-man turret with an autocannon, ramp at the back."""


def build():
    AX = (-2.6, -1.1, 1.0, 2.5)
    MODEL.info['pivots'] = {'turret': [0, 2.75, -.4]}
    MODEL.sooty.append([1.3, 1.95, -1.9, .5])
    w, hi = 1.4, 2.42
    # --- Lower hull between the wheels, and suspension
    prism([(-.72, 1.25), (.72, 1.25), (.6, .55), (-.6, .55)], 'z', -3.05, 3.55, PAINT, .025)
    hull([(-.6, .55, -3.05), (.6, .55, -3.05), (-.72, 1.25, -3.05), (.72, 1.25, -3.05), (-.6, .98, -3.62), (.6, .98, -3.62), (-.6, 1.25, -3.8), (.6, 1.25, -3.8)], PAINT, .02)
    for z in AX:
        for s in both():
            rod((.55, .62, z), (1.1, .6, z), .075, GUNMETAL, 10); hull([(.6, .72, z - .16), (.6, .72, z + .16), (1.05, .66, z - .08), (1.05, .66, z + .08), (.6, .8, z - .16), (.6, .8, z + .16), (1.05, .74, z - .08), (1.05, .74, z + .08)], GUNMETAL, .012)
            rod((.98, .72, z + .1), (.8, 1.4, z + .2), .05, PAINT2, 10); coil(.86, .8, 1.3, z - .12, .08, .016, 5)
    # --- Upper hull: long wedge nose, sides sloping in above a sharp waist
    waist, top = 1.55, hi
    up = [(-3.86, 1.42), (-3.3, 1.18), (3.72, 1.18), (3.78, 1.55), (3.6, hi), (-1.95, hi), (-3.72, 1.6)]
    def sect(z, y): return None
    pts = []
    for z, y, x in ((-3.88, 1.42, 1.0), (-3.3, 1.2, 1.24), (3.74, 1.2, 1.28), (3.78, waist, 1.46), (-3.2, waist, 1.46), (-3.78, 1.52, 1.06), (3.62, hi, 1.2), (-1.9, hi, 1.18), (-3.3, 1.92, 1.1)): pts += [(x, y, z), (-x, y, z)]
    hull(pts, PAINT, .03)
    # Trim vane folded on the nose, hinges and stays
    n0, n1 = np.array([0, 1.52, -3.78]), np.array([0, 1.92, -3.3]); d = n1 - n0
    P = lambda x, t: tuple(n0 + d * t + np.array([x, 0, 0]))
    lid([P(-.86, .12), P(.86, .12), P(.88, .92), P(-.88, .92)], 0, t=.035, out=(0, 1, -1), b=.012)
    if LV == 0:
        for x in (-.6, 0, .6): hinge(P(x, .1), (1, 0, 0), .022, .16)
        for x in (-.45, .45): plate([P(x - .3, .24), P(x + .3, .24), P(x + .3, .8), P(x - .3, .8)], .012, PAINT, .01, lift=.034, out=(0, 1, -1))
    # Glacis: driver's hatch, vision blocks, engine deck louvres
    g0, g1 = np.array([0, 1.92, -3.3]), np.array([0, hi, -1.9]); gd = g1 - g0; gn = np.array([0, gd[2], -gd[1]]); gn /= np.linalg.norm(gn); ga = math.degrees(math.atan2(gd[1], gd[2]))
    G = lambda x, t, l=0: tuple(g0 + gd * t + gn * l + np.array([x, 0, 0]))
    with at(*G(-.62, .62), rx=-ga): hatch(0, 0, 0, .3, ry=180)
    for x in (-.84, -.62, -.4):
        with at(*G(x, .3), rx=-ga, ry=0): periscope(0, 0, 0, .18)
    lid([G(.12, .2), G(1.0, .2), G(1.02, .86), G(.12, .86)], 0, t=.03, out=gn, b=.012)
    if LV == 0:
        for i in range(8):
            with at(*G(.57, .28 + i * .068, .032), rx=-ga): box(0, .004, 0, .74, .01, .055, GAP, 0); box(0, .02, -.03, .76, .014, .05, PAINT, .004, rx=24)
    # Lamps in guarded pods on the nose corners, tow points, headlamp brush guards
    for s in both():
        box(.98, 1.74, -3.5, .3, .2, .22, PAINT, .025); headlamp(.98, 1.74, -3.62, .085, guard=False); box(1.16, 1.68, -3.5, .05, .07, .1, AMBER, .012)
        if LV < 2: tube([(.84, 1.62, -3.6), (.84, 1.72, -3.76), (.84, 1.9, -3.62), (.84, 1.9, -3.4)], .014, GUNMETAL, 6, round_=.04); tube([(1.12, 1.62, -3.6), (1.12, 1.72, -3.76), (1.12, 1.9, -3.62), (1.12, 1.9, -3.4)], .014, GUNMETAL, 6, round_=.04); tube([(.84, 1.76, -3.74), (1.12, 1.76, -3.74)], .012, GUNMETAL, 6)
        shackle(.55, 1.12, -3.68, -1, .065); shackle(.6, 1.0, 3.64, 1, .065)
        # Mudguards: continuous over the wheels, folded edge
        prism([(1.3, 1.25), (1.5, 1.22), (1.5, 1.27), (1.44, 1.42), (1.3, 1.42)], 'z', -3.3, 3.3, PAINT, .012)
        for z in AX: arch(z, .6, .7, 1.05, 1.5, 28, 152, .022, PAINT)
        box(1.27, .72, 3.22, .42, .52, .018, RUBBER, .004)
        # Side: bolted armour tiles following the slope, vision block, tools, step
        sl = lambda y: 1.46 - (y - waist) / (hi - waist) * .27
        nn = (.95, .3, 0)
        def tile(z0, z1, y0, y1, t=.06):
            q = [(sl(y0), y0, z0), (sl(y0), y0, z1), (sl(y1), y1, z1), (sl(y1), y1, z0)]
            plate(q, t, PAINT, .014, .008, out=nn)
            if LV == 0:
                for zz in (z0 + .07, z1 - .07):
                    for yy in (y0 + .07, y1 - .07): bolt((sl(yy) + t * .955, yy + t * .3, zz), nn, .024, .012, STEEL)
        for a, b in ((-2.75, -1.86), (-1.82, -.93), (-.89, .0), (.04, .93), (.97, 1.86), (1.9, 2.79)): tile(a, b, 1.6, 2.2)
        with at(sl(2.3) + .03, 2.29, 1.4, ry=-90, rx=0): periscope(0, -.04, 0, .22)
        with at(sl(1.9) + .075, 1.9, 1.92, rz=17): pioneer(0, .0, .0) if s > 0 else None
        if s < 0:
            tube([(sl(1.75) + .1, 1.78, -.8), (sl(1.75) + .13, 1.72, .1), (sl(1.75) + .13, 1.72, 1.1), (sl(1.75) + .1, 1.8, 1.9)], .022, STEEL, 8, round_=.1)
        handle((sl(2.1) + .07, 2.1, -2.6), (sl(2.1) + .07, 2.1, -2.2), nn, .014, lift=.07)
        box(1.4, .98, -1.85, .16, .035, .34, GUNMETAL, .006)
    # Exhaust on the right side, shrouded
    with at(1.3, 2.18, -2.2, rz=16): box(0, 0, 0, .2, .26, .9, BURNT, .03); [box(.105, 0, -.34 + i * .1, .012, .2, .05, GAP, 0) for i in range(8)] if LV == 0 else None; tube([(0, .0, .4), (.04, .05, .6), (.12, .12, .7)], .055, BURNT, 9)
    # --- Roof: hatches at the back, vents, stowage
    for s in both():
        lid([(.08, hi, 1.35), (.95, hi, 1.35), (.95, hi, 2.6), (.08, hi, 2.6)], 0, t=.045, out=(0, 1, 0), b=.014)
        if LV == 0: handle((.4, hi + .045, 1.6), (.64, hi + .045, 1.6), (0, 1, 0), .012); [hinge((.97, hi + .04, z), (0, 0, 1), .022, .16) for z in (1.6, 2.35)]
        lathe_at(.8, hi, 3.1, [(.15, 0), (.15, .1), (.19, .12), (.19, .16), (0, .19)], PAINT, 16, 'y', .008)
        smokers(1.0, hi + .06, 1.0, 3, 0, 40, 10) if 0 else None
    hatch(-.55, hi, -1.62, .27, ry=180, scopes=3)
    roll((-.9, hi + .15, 2.95), (.9, hi + .15, 2.95), .14); box(0, hi + .015, 2.95, 1.9, .03, .34, GUNMETAL, .005)
    antenna(1.08, hi, 3.42, 2.2, 6)
    # --- Back: ramp with a door in it, jerrycans, bins
    q = [(-.92, 1.26, 3.735), (.92, 1.26, 3.735), (.92, 1.56, 3.78), (-.92, 1.56, 3.78)]
    plate(q, .05, PAINT, .012, .01, out=(0, 0, 1)); lid([(-.92, 1.58, 3.777), (.92, 1.58, 3.777), (.86, 2.3, 3.64), (-.86, 2.3, 3.64)], 0, t=.05, out=(0, 0, 1), b=.014)
    lid([(-.3, 1.62, 3.82), (.42, 1.62, 3.82), (.4, 2.22, 3.7), (-.28, 2.22, 3.7)], 0, t=.03, lift=.0, out=(0, 0, 1), b=.01); box(.3, 1.92, 3.81, .16, .05, .03, GUNMETAL, .01)
    for s in both():
        for y in (1.3,): rod((.62, y, 3.8), (.86, y, 3.8), .04, STEEL, 10)
        taillamp(1.16, 1.5, 3.8, .2, .11)
        with at(1.02 if 0 else 1.08, 1.72, 3.74): box(0, .22, .1, .3, .5, .22, PAINT2, .02); lid([(-.13, .0, .21), (.13, .0, .21), (.13, .44, .21), (-.13, .44, .21)], 0, t=.01, out=(0, 0, 1), mat=PAINT2)
    text('40 AC 08', .1, WHITE, -.6, 1.41, 3.815) if LV < 2 else None
    chevrons(.2, .8, 1.41, 3.83, .14, 4)
    for s in (-1, 1): 
        with at(s * (sl_(1.9) + .066), 1.9 + .02, -.44, rz=s * 17.2): text('C 21', .3, WHITE, 0, 0, 0, ry=s * 90)
        with at(s * (sl_(1.9) + .066), 1.9 + .02, .49, rz=s * 17.2): emblem(.32, ry=s * 90)
    text('40 AC 08', .11, WHITE, -.02, 1.33, -3.66, ry=180, rx=0) if 0 else None

    # --- Turret
    with part('turret'):
        c = -.4; y0 = hi + .02
        lathe_at(0, y0 - .02, c, [(.78, 0), (.78, .05), (.72, .08), (0, .08)], PAINT, 30, 'y', .008)
        pts = []
        for x, y, z in ((.44, .1, -1.05), (.5, .34, -.98), (.78, .08, -.3), (.8, .08, .7), (.62, .08, 1.02), (.62, .46, -.42), (.64, .5, .55), (.52, .46, .95), (.4, .44, -.9)): pts += [(x, y0 + y, c + z), (-x, y0 + y, c + z)]
        hull(pts, PAINT, .024)
        # Cheek plates
        for s in both():
            plate([(.5, y0 + .14, c - .98), (.8, y0 + .13, c - .28), (.67, y0 + .42, c - .36), (.53, y0 + .33, c - .92)], .05, PAINT, .012, .015, out=(.8, .3, -.4))
            plate([(.81, y0 + .13, c - .2), (.82, y0 + .13, c + .62), (.68, y0 + .45, c + .5), (.67, y0 + .45, c - .28)], .045, PAINT, .012, .015, out=(1, .4, 0))
            smokers(.86, y0 + .34, c - .05, 3, -48, 34, 12)
            if LV == 0: bolts((.835, y0 + .2, c - .1), (.835, y0 + .2, c + .5), 4, (.93, .36, 0), .02, STEEL)
        # Mantlet and gun
        hull([(-.26, y0 + .12, c - .98), (.26, y0 + .12, c - .98), (-.26, y0 + .42, c - .94), (.26, y0 + .42, c - .94), (-.17, y0 + .17, c - 1.24), (.17, y0 + .17, c - 1.24), (-.17, y0 + .36, c - 1.22), (.17, y0 + .36, c - 1.22)], PAINT, .02)
        with hub(0, y0 + .27, c - .95, 5):
            rod((0, y0 + .27, c - 1.2), (0, y0 + .27, c - 1.62), .062, GUNMETAL, 16, r1=.052, b=.006); rod((0, y0 + .27, c - 1.6), (0, y0 + .27, c - 2.86), .034, GUNMETAL, 14)
            if LV == 0:
                for i in range(7): lathe_at(0, y0 + .27, c - 1.72 - i * .05, [(.034, 0), (.044, .008), (.044, .022), (.034, .03)], GUNMETAL, 14, 'z')
            lathe_at(0, y0 + .27, c - 3.04, [(.03, 0), (.056, .004), (.056, .17), (.036, .2)], GUNMETAL, 14, 'z', .004); lathe_at(0, y0 + .27, c - 3.042, [(.026, 0), (0, 0)][::-1], GAP, 12, 'z')
            if LV == 0:
                for i in range(3):
                    for a in (0, 180):
                        with at(0, y0 + .27, c - 3.0 + i * .045, rz=a): box(.056, 0, 0, .006, .05, .022, GAP, 0)
            rod((.14, y0 + .25, c - 1.18), (.14, y0 + .25, c - 1.7), .016, GUNMETAL, 9); lathe_at(.14, y0 + .25, c - 1.72, [(.02, 0), (.02, .05)], GUNMETAL, 9, 'z')
        # Roof: hatches, sights, gun on a mount
        t = y0 + .5
        hatch(.3, t - .005, c + .3, .25, scopes=4); hatch(-.32, t - .005, c + .3, .25, scopes=4)
        box(.3, t + .08, c - .5, .26, .22, .28, PAINT, .02); box(.3, t + .09, c - .645, .19, .13, .012, GLASS, .003); prism([(c - .36, t + .19), (c - .74, t + .19), (c - .74, t + .205), (c - .36, t + .205)], 'x', .15, .45, PAINT, .003)
        with at(-.3, t + .0, c - .5): rod((0, 0, 0), (0, .12, 0), .07, PAINT2, 14); lathe_at(0, .12, 0, [(.11, 0), (.11, .2), (.08, .24), (0, .25)], PAINT2, 18, 'y', .01); box(0, .23, -.1, .12, .1, .03, GLASS, .004)
        machinegun(-.36, t + .36, c + .12, False, False)
        # Bustle rack
        for y in (.12, .3):
            tube([(.56, y0 + y, c + .98), (.6, y0 + y, c + 1.42), (-.6, y0 + y, c + 1.42), (-.56, y0 + y, c + .98)], .015, GUNMETAL, 6, round_=.06)
        if LV < 2:
            for x in (-.58, -.3, 0, .3, .58): tube([(x, y0 + .1, c + 1.42), (x, y0 + .32, c + 1.42)], .012, GUNMETAL, 6)
            box(0, y0 + .1, c + 1.2, 1.12, .012, .42, GUNMETAL, .003)
        pack(-.3, y0 + .11, c + 1.2, 8, .72); roll((.02, y0 + .23, c + 1.2), (.54, y0 + .23, c + 1.2), .12)
        antenna(-.6, y0 + .46, c + .85, 1.8, 7)
        for s in (-1, 1): text('21', .22, WHITE, 0, y0 + .28, c + 1.02) if 0 else None
    wheel('wheel', .6, .4, .33, 24, 'chevron', 8)
    put_wheel('wheel', 1.3, .6, -2.6, 2); put_wheel('wheel', 1.3, .6, -1.1, 2); put_wheel('wheel', 1.3, .6, 1.0, 1); put_wheel('wheel', 1.3, .6, 2.5, 1)


def sl_(y): return 1.46 - (y - 1.55) / (2.42 - 1.55) * .27
