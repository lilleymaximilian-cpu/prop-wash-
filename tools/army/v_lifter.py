"""Heavy transport helicopter: a long square cabin under two big rotors turning opposite ways, with a ramp at the back."""


def build():
    MODEL.info['pivots'] = {'rotor': [0, 4.15, -3.9], 'tail': [0, 5.4, 4.3], 'ramp': [0, .84, 2.86]}
    MODEL.sooty += [[1.05, 3.5, 5.5, 1.0], [-1.05, 3.5, 5.5, 1.0]]
    W = 1.28
    S = Skin([(-6.25, .32, 1.0, 1.62, 2.6), (-6.05, .62, .82, 1.92, 2.9), (-5.6, .92, .68, 2.3, 3.3), (-5.0, 1.12, .6, 2.74, 3.8), (-4.3, 1.24, .58, 3.0, 4.4), (-3.6, W, .58, 3.06, 5), (2.8, W, .58, 3.06, 5), (5.0, 1.24, .62, 3.04, 5)])
    S.body(PAINT, 40, .5, z1=-2.5)
    [S.patch(z0, z1, a0, 180 - a0, PAINT, .07, -.07, gap=0) for z0, z1, a0 in ((-2.52, 2.86, -52), (2.84, 5.0, -21))] if LV < 2 else S.body(PAINT, 40, .5, z0=-2.5, z1=4.2)
    box(0, .7, .15, 2.1, .2, 5.4, PAINT, .03)
    # Joints, frames and rivets
    for z in (-5.2, -4.4, -3.4, -2.5, -1.5, -.5, .5, 1.5, 2.5, 3.5, 4.4): S.seam(z, -50 if z < 2.8 else -19, 230 if z < 2.8 else 199, .1)
    for a in (-24, 58, 122, 204): S.line(a, -4.3, 4.9, .1)
    # --- Cockpit glass: two windscreens, eyebrows, chin and side windows
    for m in (0, 1):
        A = lambda a, b: (a, b) if not m else (180 - b, 180 - a)
        S.window(-5.86, -4.98, *A(36, 87)); S.window(-5.6, -4.86, *A(-4, 30)); S.window(-4.82, -4.24, *A(-6, 34)); S.window(-5.86, -5.2, *A(-62, -26)); S.window(-4.9, -4.42, *A(52, 82))
        S.patch(-4.88, -3.9, *A(-38, 40), PAINT, .016) if 0 else None
    for s in both():
        if LV < 2: tube([(.1, 2.32, -5.62), (.42, 2.6, -5.3), (.5, 2.72, -5.12)], .011, BLACK, 5)
        lathe_at(.5, .74, -5.4, [(0, -.1), (.12, -.08), (.13, .02)], LAMP, 16, 'y')
        handle((1.24, 1.5, -4.0), (1.24, 2.1, -4.0), (1, 0, 0), .012)
        # Portholes, bulging a little
        for z in (-.95, .15, 1.25, 2.35, 3.5):
            q = S.at(z, 8 if s > 0 else 8); lathe_at(q[0] - .01, 2.12, z, [(.24, 0), (.24, .022), (.2, .03), (.195, .018)], RUBBER, 24, 'x'); lathe_at(q[0] - .01, 2.12, z, [(.196, .016), (.1, .036), (0, .042)], GLASS, 24, 'x')
    # Crew door to starboard with its step, hatch to port
    S.patch(-2.32, -1.48, -36, 42, PAINT, .018); S.patch(-2.2, -1.6, 140, 176, PAINT, .018)
    lathe_at(W - .01, 2.1, -1.9, [(.2, 0), (.2, .034), (.17, .04), (.165, .024)], RUBBER, 22, 'x'); lathe_at(W - .01, 2.1, -1.9, [(.166, .03), (0, .046)], GLASS, 22, 'x'); box(W + .02, 1.5, -1.62, .03, .05, .17, GUNMETAL, .01)
    box(W + .08, .66, -1.9, .3, .03, .6, GUNMETAL, .006)
    # --- Sponsons down both sides, legs and wheels
    for s in both():
        P = Skin([(-3.05, .08, .82, 1.06, 2.4), (-2.7, .25, .66, 1.24, 3), (-2.1, .32, .6, 1.3, 3.6), (2.6, .32, .6, 1.3, 3.6), (3.3, .25, .66, 1.24, 3), (3.9, .08, .86, 1.1, 2.4)], x=1.42)
        P.body(PAINT, 22, .8)
        for z in (-1.9, -.8, .3, 1.4, 2.5): P.seam(z, -70, 80, .1)
        for z0, z1 in ((-1.7, -1.0), (.5, 1.2)): P.patch(z0, z1, -34, 34)
        if LV < 2:
            for z in (-.25, 1.95): lathe_at(1.74, 1.0, z, [(.07, 0), (.07, .012), (0, .016)], STEEL, 16, 'x')
        box(1.36, 1.315, .3, .4, .02, 3.8, BLACK, .003)
        oleo((1.4, .9, -2.35), (1.4, .36, -2.35), .075); oleo((1.44, .9, 3.05), (1.44, .36, 3.05), .075)
        for z, x in ((-2.35, 1.4), (3.05, 1.44)):
            rod((x - .2, .34, z), (x + .2, .34, z), .045, STEEL, 10)
            if LV < 2: tube([(x, .78, z + .1), (x, .6, z + .22), (x, .42, z + .08)], .02, STEEL, 6)
    wheel('main', .34, .2, .16, 0, 'block', 6, hubcap='cap', lugs=False)
    for x, z in ((1.4, -2.35), (1.44, 3.05)):
        for d in (-.17, .17):
            for s in (1, -1): MODEL.places.append(['main', s * (x + d), .34, z, 0, s < 0])
    # --- Front pylon
    F = Skin([(-5.35, .1, 2.6, 2.8, 2.5), (-4.9, .36, 2.6, 3.3, 3), (-4.3, .5, 2.7, 3.74, 3.4), (-3.5, .5, 2.7, 3.76, 3.4), (-2.7, .36, 2.7, 3.46, 3), (-1.9, .16, 2.8, 3.16, 2.5)]); F.body(PAINT, 28, .35); F.seam(-4.6, -10, 190); F.seam(-3.1, -10, 190)
    F.patch(-4.4, -3.4, 2, 46); F.patch(-4.4, -3.4, 134, 178)
    for m in range(2):
        if LV == 0:
            for i in range(5): q = F.at(-4.88 + i * .06, 90); box(0, q[1], q[2], .3, .02, .025, GAP, 0) if m == 0 else None
    # Spine tunnel
    T = Skin([(-2.4, .2, 2.95, 3.2, 3), (3.2, .22, 2.95, 3.24, 3)]); T.body(PAINT, 16, 1.2)
    for z in (-1.2, .0, 1.2, 2.3): T.seam(z, 10, 170, 0)
    # --- Rear pylon: tall, rounded nose, blunt tail
    R = Skin([(0.0, .4, 0, 1, 3), (1, .4, 0, 1, 3)])
    def level(y):
        t = (y - 2.85) / (5.02 - 2.85); z0 = 2.35 + t * 1.0; z1 = 5.75 + t * .1; w = .62 - t * .1; n = (22, 14, 8)[LV]
        out = []
        for i in range(n):
            a = 2 * math.pi * i / n; c, s_ = math.cos(a), math.sin(a); zc = (z0 + z1) / 2; h = (z1 - z0) / 2
            out.append((w * math.copysign(abs(s_) ** .7, s_), y, zc + h * math.copysign(abs(c) ** .82, c)))
        return out
    loft([level(y) for y in ((2.85, 3.4, 4.0, 4.55, 4.9), (2.85, 4.0, 4.9), (2.85, 4.9))[LV]] + [[(x * .72, 5.06, 4.3 + (z - 4.3) * .78) for x, _, z in level(4.9)]], PAINT, .006, soft=.6)
    if LV == 0:
        for y in (3.55, 4.25): tube([tuple(np.array(p) * [1.003, 1, 1.0]) for p in level(y)], .004, GAP, 4, closed=True, wear=0)
    for s in both():
        lid([(.605, 3.62, 3.55), (.605, 3.62, 4.6), (.57, 4.2, 4.6), (.57, 4.2, 3.75)], 0, t=.014, out=(1, 0, 0), lift=.008)
        if LV < 2:
            for i in range(6): box(.56, 4.4 + i * .055, 4.3, .05, .018, .6, GAP, .002)
        # Engines
        E = Skin([(2.55, .27, 3.18, 3.76, 2.2), (2.9, .35, 3.1, 3.86, 2.4), (3.7, .37, 3.08, 3.88, 2.6), (4.7, .32, 3.14, 3.8, 2.4), (5.1, .24, 3.24, 3.7, 2.1)], x=1.02); E.body(PAINT, 26, .4)
        for z in (3.05, 3.7, 4.4): E.seam(z)
        E.patch(3.12, 3.62, -20, 60); E.patch(3.78, 4.32, -20, 60)
        lathe_at(1.02, 3.47, 2.52, [(0, .16), (.18, .14), (.22, .02), (.265, -.02), (.29, .05)], GUNMETAL, 24, 'z'); lathe_at(1.02, 3.47, 2.42, [(0, 0), (.09, .08), (.12, .26)], STEEL, 16, 'z')
        lathe_at(1.02, 3.47, 5.06, [(.2, 0), (.235, .02), (.25, .42), (.225, .42), (.2, .1)], BURNT, 24, 'z', .004); rod((1.02, 3.47, 4.95), (1.02, 3.47, 5.16), .215, GAP, 20, b=0); lathe_at(1.02, 3.47, 5.16, [(.09, 0), (.05, .16), (0, .2)], BURNT, 14, 'z')
        hull([(.5, 3.2, 3.0), (.5, 3.7, 3.0), (.75, 3.3, 3.1), (.75, 3.66, 3.1), (.5, 3.2, 4.8), (.5, 3.7, 4.8), (.75, 3.3, 4.6), (.75, 3.66, 4.6)], PAINT, .02)
    # Rear corners, tail lamps, beacons, aerials, chaff
    for s in both():
        taillamp(.36, 3.2, 5.77, .1, .08)
        with at(W, 2.55, 4.1, rz=0): box(0, 0, 0, .1, .3, .42, PAINT2, .012); [box(.052, -.1 + j * .066, -.15 + i * .075, .006, .046, .05, GAP, 0) for i in range(5) for j in range(4)] if LV == 0 else None
        tube([(1.0, 2.96, -2.0), (1.06, 3.2, -1.9), (1.06, 3.2, 1.6), (1.0, 2.96, 1.7)], .012, GUNMETAL, 6, round_=.06)
    lathe_at(0, 3.24, .6, [(.07, 0), (.07, .06), (0, .11)], RED, 14, 'y'); lathe_at(0, .5, .0, [(0, 0), (.07, .03), (.07, .1)], RED, 14, 'y'); foil((0, 3.22, 1.5), (0, 3.62, 1.72), .3, .16, .035, .02, up=(1, 0, 0)); foil((0, .62, -3.6), (0, .28, -3.45), .26, .16, .03, .02, up=(1, 0, 0))
    rod((.4, 1.3, -6.0), (.42, 1.3, -6.7), .014, STEEL, 8); rod((-.4, 1.3, -6.0), (-.42, 1.3, -6.7), .014, STEEL, 8)
    # --- Cabin: floor with roller strips, ribs, quilted lining, webbing seats, lamps
    if LV < 2:
        box(0, .82, .2, 2.28, .05, 5.34, GUNMETAL, .004); box(0, 1.9, -2.5, 2.4, 2.2, .06, PAINT2, .01)
        for x in (-.66, -.22, .22, .66):
            box(x, .85, .2, .1, .014, 5.3, STEEL, .002)
            if LV == 0:
                for i in range(27): rod((x - .035, .862, -2.3 + i * .195), (x + .035, .862, -2.3 + i * .195), .014, STEEL, 5)
        for z in np.arange(-2.2, 5.0, .6): S.patch(z - .03, z + .03, -44 if z < 2.8 else -20, 224 if z < 2.8 else 200, PAINT2, .05, -.115, gap=0, b=0)
        for s in both():
            box(1.0, 1.24, .2, .42, .03, 4.6, RED, .008); box(1.17, 1.62, .2, .03, .5, 4.6, RED, .01)
            tube([(.8, 1.24, -2.1), (.8, 1.24, 2.5)], .016, STEEL, 6); tube([(1.16, 1.88, -2.1), (1.16, 1.88, 2.5)], .014, STEEL, 6)
            for z in np.arange(-2.0, 2.6, .92): tube([(.8, 1.24, z), (.86, .86, z)], .013, STEEL, 6); strapr((1.15, 1.88, z), (1.15, 2.6, z + .12), .04) if LV == 0 else None
            for z in (-1.4, .3, 2.0, 3.7): box(.72, 2.93, z, .1, .04, .34, WHITE, .006)
            tube([(.5, 2.9, -2.4), (.5, 2.9, 4.8)], .035, STEEL, 7)
    # Rear frame round the opening, hydraulic rams for the ramp
    S.patch(4.9, 5.03, -21, 201, PAINT2, .035, -.09, gap=0, b=.004)
    # --- The ramp, lying straight back from its hinge
    with part('ramp'):
        z0, z1 = 2.86, 5.05
        box(0, .8, (z0 + z1) / 2, 2.12, .1, z1 - z0, PAINT, .016); box(0, .855, (z0 + z1) / 2, 2.0, .02, z1 - z0 - .06, GUNMETAL, .003)
        for x in (-.66, -.22, .22, .66): box(x, .87, (z0 + z1) / 2, .1, .014, z1 - z0 - .1, STEEL, .002)
        if LV == 0:
            for i in range(9): box(0, .87, z0 + .16 + i * .235, 1.96, .012, .03, STEEL, .002)
        for x in (-.7, 0, .7): prism([(z1 - .02, .76), (z1 - .02, .86), (z1 + .42, .775), (z1 + .42, .765)], 'x', x - .3, x + .3, PAINT2, .003)
        for s in both(): box(1.03, .93, (z0 + z1) / 2 - .1, .05, .2, z1 - z0 - .5, PAINT2, .01)
        chevrons(-.95, .95, .8, z1 + .001, .07, 14)
    # Markings
    for s in (-1, 1):
        text('ARMY', .42, WHITE, s * (W + .012), 1.72 if 0 else 2.7, 1.0 if 0 else -.4, ry=s * 90) if 0 else None
        text('ARMY', .4, WHITE, s * 1.29, 2.62, 2.45 if 0 else .7, ry=s * 90, lift=.004); text('CH 218', .16, WHITE, s * 1.285, 1.56, 4.35, ry=s * 90); emblem(.5, x=s * 1.285, y=1.66, z=-3.1, ry=s * 90)
        text('RESCUE', .06, YELLOW, s * 1.302, 1.78, -2.05, ry=s * 90)

    def head(y, z, flip):
        with at(0, y, z):
            lathe([(0, -.16), (.24, -.16), (.3, -.08), (.3, .08), (.2, .18), (0, .2)], GUNMETAL, 26, 'y', b=.01); lathe([(.42, -.38), (.42, -.32), (.15, -.3), (.15, -.38)][::-1], STEEL, 26, 'y', b=.004); rod((0, -.6, 0), (0, -.1, 0), .15, STEEL, 16)
            for i in range(3):
                with at(ry=i * 120 + (60 if flip else 0)):
                    box(.52, 0, 0, .56, .14, .24, GUNMETAL, .025); rod((.7, 0, 0), (1.2, .0, 0), .085, STEEL, 14, b=.01); box(1.25, .01, 0, .3, .1, .18, GUNMETAL, .02)
                    if LV < 2: rod((.4, -.34, .2), (.78, -.02, .22), .024, STEEL, 8); rod((.44, .02, -.2), (1.0, .02, -.2), .045, GUNMETAL, 10)
                    if flip:
                        with at(s=1, rx=180): blade(1.35, 6.6, .62, 0, -.26)
                    else: blade(1.35, 6.6, .62, 0, .26)
    with part('rotor'): head(4.15, -3.9, False)
    with part('tail'): head(5.4, 4.3, True)
