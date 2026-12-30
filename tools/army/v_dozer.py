"""Armoured bulldozer: a tall cab with slit windows, tracks round a raised sprocket, a great curved blade and a ripper."""
exec(compile(open(__file__.replace('kit.py', 'v_tank.py')).read().split('\ndef build')[0], 'tracks', 'exec'), globals())


def build():
    X = 1.2; WZ = [-1.45, -.95, -.45, .05, .55, 1.05, 1.5]
    MODEL.info['pivots'] = {'blade': [0, .75, .15]}
    MODEL.sooty.append([-.45, 2.9, -1.1, .4])
    # --- Body between the tracks, engine hood
    prism([(-.72, .55), (.72, .55), (.8, .9), (.8, 1.3), (-.8, 1.3), (-.8, .9)], 'z', -2.3, 2.1, PAINT2, .025)
    hd = []
    for z, y, x in ((-2.42, 1.0, .74), (-2.42, 2.02, .66), (-2.3, 2.14, .6), (-.1, 1.0, .82), (-.1, 2.18, .76), (-.1, 2.3, .66)): hd += [(x, y, z), (-x, y, z)]
    hull(hd, PAINT, .035)
    # Grille in a heavy guard
    box(0, 1.52, -2.435, 1.18, .9, .02, GAP, 0)
    for i in range((10, 6, 0)[LV]): box(0, 1.12 + i * (.09 if LV == 0 else .16), -2.46, 1.2, .035, .05, PAINT, .008, rx=24)
    for x in (-.62, 0, .62): box(x, 1.52, -2.475, .07, .98, .05, PAINT, .012)
    for s in both():
        hull([(.66, 1.0, -2.44), (.9, 1.0, -2.36), (.66, 2.0, -2.44), (.84, 1.95, -2.34), (.72, 1.0, -2.2), (.92, 1.0, -2.2), (.7, 2.0, -2.2), (.86, 1.95, -2.2)], PAINT, .016)
        # Louvred side armour on the hood
        f = lambda z, y: .8 - (y - 1.0) / 1.18 * .07 + (z + 2.42) / 2.32 * .06
        for z0, z1 in ((-2.1, -1.2), (-1.14, -.24)):
            lid(around(f, [(z0, 1.12), (z1, 1.12), (z1, 1.98), (z0, 1.98)]), 0, t=.035, out=(1, .06, 0), b=.012)
            if LV < 2:
                for i in range(6 if LV == 0 else 3):
                    y = 1.24 + i * (.125 if LV == 0 else .25); z = (z0 + z1) / 2; box(f(z, y) + .037, y, z, .006, .06, z1 - z0 - .16, GAP, 0); box(f(z, y) + .05, y + .035, z, .05, .012, z1 - z0 - .14, PAINT, .004, rz=-24)
            handle((f(z1, 1.5) + .035, 1.4, z1 - .05), (f(z1, 1.5) + .035, 1.62, z1 - .05), (1, 0, 0), .012)
        # Fenders over the tracks with grab rails
        box(1.16, 1.62, .95, .78, .05, 2.0, PAINT, .01) if 0 else None
    for x in (-.4, .4): rod((x, 2.18, -1.1), (x, 2.75, -1.1), .085, BURNT, 16, b=.01); tube([(x, 2.7, -1.1), (x, 3.0, -1.1), (x, 3.1, -1.0)], .052, BURNT, 10, round_=.06)
    lathe_at(0, 2.28, -.7, [(.12, 0), (.12, .2), (.2, .24), (.2, .42), (.1, .5), (0, .5)], PAINT2, 20, 'y', .01)
    lathe_at(0, 2.16, -2.0, [(.07, 0), (.07, .05), (.05, .07), (0, .07)], STEEL, 14)
    # --- Cab: faceted steel box, small thick windows with bars
    c0, c1, w0, w1, y0, y1 = -.12, 1.62, .98, .84, 1.3, 3.16
    pts = []
    for z, y, x in ((c0, y0, .84), (c0 - .02, 2.05, w0), (c0 + .2, y1 - .06, w1), (c0 + .34, y1, w1 - .1), (c1 - .12, y1, w1 - .1), (c1, y1 - .08, w1), (c1 + .06, 2.05, w0), (c1, y0, .84)): pts += [(x, y, z), (-x, y, z)]
    hull(pts, PAINT, .03)
    nr = np.array([0, .2, -.98])
    def win(q, n, bars=3):
        q = [np.asarray(p, float) for p in q]; n = np.asarray(n, float); n = n / np.linalg.norm(n)
        plate(q, .06, PAINT, .014, -.03, out=n); pane([p + n * .06 for p in q], .02, out=n, frame=.05)
        if LV == 0:
            for i in range(bars):
                t = (i + 1) / (bars + 1); a = q[0] + (q[1] - q[0]) * t + n * .1; b = q[3] + (q[2] - q[3]) * t + n * .1; rod(a, b, .014, GUNMETAL, 6)
            for t in (.06, .5, .94):
                for a, b in ((q[0], q[1]), (q[3], q[2])): bolt(a + (b - a) * t + n * .06, n, .016, .012, STEEL)
    zf = lambda y: c0 - .02 + (y - 2.05) / (y1 - .06 - 2.05) * .22
    for s in both(): win([(.1, 2.36, zf(2.36)), (.8, 2.36, zf(2.36)), (.76, 2.92, zf(2.92)), (.1, 2.92, zf(2.92))], nr)
    zb = lambda y: c1 + .06 - (y - 2.05) / 1.03 * .06
    win([(-.5, 2.4, zb(2.4)), (.5, 2.4, zb(2.4)), (.5, 2.9, zb(2.9)), (-.5, 2.9, zb(2.9))], (0, .06, 1), 4)
    for s in both():
        f = lambda z, y: w0 - (y - 2.05) / (y1 - .06 - 2.05) * (w0 - w1) if y > 2.05 else .84 + (y - y0) / .75 * (w0 - .84)
        lid(around(f, [(.42, 2.08), (1.28, 2.08), (1.28, 3.0), (.42, 3.0)]), 0, t=.05, out=(1, .13, 0), b=.014); lid(around(f, [(.42, 1.36), (1.28, 1.36), (1.28, 2.04), (.42, 2.04)]), 0, t=.04, out=(1, -.18, 0), b=.012)
        win(around(lambda z, y: f(z, y) + .05, [(.58, 2.4), (1.12, 2.4), (1.12, 2.86), (.58, 2.86)]), (1, .13, 0), 2)
        box(f(0, 2.2) + .07, 2.2, 1.14, .03, .05, .18, GUNMETAL, .01); handle((w0 - .02, 2.0, 1.42), (w1 + .02, 2.9, 1.42), (1, .1, 0), .016, lift=.08)
        for y in (2.2, 2.86): rod((f(0, y) + .06, y - .07, .4), (f(0, y) + .06, y + .07, .4), .022, STEEL, 8)
        # Work lamps
        for x, z, r_ in ((.6, c0 + .26, 0),): box(x, y1 + .04, z, .3, .03, .1, GUNMETAL, .006); headlamp(x, y1 + .14, z - .02, .085, False)
        box(.6, y1 + .1, c1 - .16, .16, .14, .1, GUNMETAL, .014); box(.6, y1 + .1, c1 - .105, .13, .1, .01, LAMP, .004)
        headlamp(.5, 2.2, -2.36, .085)
        # Steps up the side
        for i, (y, x) in enumerate(((1.36, 1.0),)): box(x + .1, y, .85, .44, .03, .6, GUNMETAL, .006)
    hatch(0, y1, .8, .3, ry=180); lathe_at(-.55, y1, .9, [(.07, 0), (.07, .05), (.05, .11), (0, .12)], AMBER, 14); antenna(.68, y1 - .02, 1.4, 1.8, 6); box(.0, y1 + .04, 1.36, .7, .08, .24, PAINT2, .014)
    # --- Tail: fuel tank, lamps, ripper with its rams
    box(0, 1.34, 1.98, 1.5, .84, .62, PAINT, .035); lid([(-.4, 1.3, 2.29), (.4, 1.3, 2.29), (.4, 1.66, 2.29), (-.4, 1.66, 2.29)], 0, t=.012, out=(0, 0, 1)); chevrons(-.6, .6, 1.1, 2.295, .16, 8)
    for s in both():
        taillamp(.62, 1.6, 2.28, .18, .1)
        prism([(2.0, .56), (2.95, .5), (2.95, .64), (2.0, .78)], 'x', .44, .56, GUNMETAL, .012); rod((.5, 1.0, 2.24), (.5, .86, 2.7), .05, PAINT2, 12, b=.006); rod((.5, .87, 2.66), (.5, .82, 2.86), .028, CHROME, 10)
    box(0, .62, 2.94, 1.5, .24, .22, PAINT, .025)
    for x in (-.55, 0, .55): prism([(2.86, .98), (3.04, .98), (3.06, .55), (3.02, .3), (2.8, .22), (2.86, .34), (2.88, .55)], 'x', x - .045, x + .045, PAINT2, .014); prism([(2.95, .36), (3.03, .36), (2.99, .28), (2.72, .17)], 'x', x - .055, x + .055, STEEL, .008)

    # --- Tracks round the high sprocket
    with part('road'):
        with at(s=.82): road_wheel(.24 / .82)
    with part('idler'): 
        with at(s=.95): road_wheel(.4 / .95)
    with part('sprocket'): sprocket(.44, 14)
    for z in WZ: put_wheel('road', X, .3, z, 3, .26)
    put_wheel('idler', X, .5, -1.98, 3, .44); put_wheel('idler', X, .5, 2.02, 3, .44); put_wheel('sprocket', X, 1.34, .85, 3, .44)
    for s in both():
        prism([(-1.8, .36), (1.85, .36), (1.95, .56), (1.2, .72), (-1.5, .72), (-1.95, .58)], 'x', .98, 1.34, PAINT, .02)
        if LV == 0: bolts((1.341, .5, -1.5), (1.341, .5, 1.5), 12, (1, 0, 0), .022, STEEL)
        text('EB 6', .16, WHITE, 1.343, .56, -.2, ry=90) if 0 else None
        lathe_at(.78, 1.34, .85, [(0, 0), (.42, 0), (.42, .16), (.34, .2), (0, .2)], PAINT2, 26, 'x', .01)
        for z in (-.6,): lathe_at(1.0, .98, z, [(0, -.2), (.08, -.2), (.08, .28), (0, .28)], GUNMETAL, 14, 'x', .006)
    P = belt([(-1.98, .5, .46), (2.02, .5, .46), (.85, 1.34, .47)])
    P[:, 1] = np.maximum(P[:, 1], .04)
    def grouser(L):
        """A dozer's shoe: one flat plate with a tall bar across it."""
        box(0, .06, 0, .56, .03, L * .92, GUNMETAL, .005 if LV == 0 else 0); box(0, .02, -L * .3, .56, .055, .028, STEEL, .006 if LV == 0 else 0)
        if LV < 2: [box(x, .1, 0, .05, .07, L * .96, GUNMETAL, .008 if LV == 0 else 0) for x in (-.09, .09)]
        if LV == 0: [bolt((x, .044, L * .1), (0, -1, 0), .016, .01, STEEL) for x in (-.2, .2)]
    track('link', X, P, .19 if LV < 2 else .38, grouser)

    # --- The blade: curved face, ribs behind, arms back to the pivots, rams
    with part('blade'):
        bz = -3.05; HB = 1.32; n = (9, 6, 4)[LV]
        prof = [(bz - .3 + .34 * math.sin(t * math.pi * .93 + .05) , .1 + HB * t) for t in np.linspace(0, 1, n)]
        back = [(z + .05, y) for z, y in prof]
        prism(prof + back[::-1], 'x', -1.78, 1.78, STEEL, .006, soft=.7) if 0 else prism(prof + back[::-1], 'x', -1.78, 1.78, PAINT, .006, soft=.7)
        prism([(bz - .38, .04), (bz - .22, .2), (bz - .18, .2), (bz - .33, .03)], 'x', -1.8, 1.8, STEEL, .006)     # cutting edge
        for s in both():
            q = prof + [(bz + .16, .1 + HB), (bz + .16, .12)]; prism([(prof[0][0], .08)] + prof[1:-1] + [(prof[-1][0], .1 + HB), (bz + .2, .1 + HB), (bz + .2, .1)], 'x', 1.76, 1.82, PAINT, .01)
            prism([(prof[0][0] - .1, .05), (prof[0][0] + .16, .05), (prof[0][0] + .2, .34), (prof[1][0] - .02, .34)], 'x', 1.8, 1.835, STEEL, .008)
            # Push arm outside the track, stay, lift ram
            prism([(.3, .6), (.3, .9), (.1, .92), (-2.8, .78), (-2.8, .5)], 'x', 1.6, 1.74, PAINT, .02); lathe_at(1.5, .75, .15, [(0, 0), (.13, 0), (.13, .3), (0, .3)], STEEL, 18, 'x', .008)
            rod((1.66, .86, -1.6), (1.55, 1.24, -2.72), .045, PAINT2, 12)
            rod((.62, 1.96, -2.42), (.66, 1.1, -2.72), .05, CHROME, 12); rod((.6, 2.0, -2.4), (.64, 1.5, -2.58), .078, PAINT2, 14, b=.01)
            if LV < 2: tube([(.6, 2.02, -2.36), (.6, 2.2, -2.3), (.55, 2.2, -2.1)], .016, HOSE, 6, round_=.05)
        for y in (.36, .84, 1.3): box(0, y, bz + .16, 3.5, .13, .18, PAINT, .014)
        for x in (-1.2, -.64, 0, .64, 1.2): box(x, .76, bz + .14, .06, 1.2, .2, PAINT, .01)
        prism([(prof[-1][0], .1 + HB), (prof[-1][0] + .05, .1 + HB), (prof[-1][0] - .02, .1 + HB + .28), (prof[-1][0] - .06, .1 + HB + .28)], 'x', -1.0, 1.0, PAINT, .008)     # spill guard
        if LV == 0:
            for i in range(9): bolt((-1.6 + i * .4, .16, bz - .31), (0, .5, -1), .024, .014, STEEL)
        text('KEEP BACK 20 M', .13, YELLOW, 0, .1 + HB + .14, prof[-1][0] - .044, ry=180, rx=-14) if 0 else None
    for s in (-1, 1):
        text('EB 6', .2, WHITE, s * .905, 1.72, .84, ry=s * 90) if 0 else None
        emblem(.22, x=s * (w1 - .03 + .02), y=2.2, z=.22, ry=s * 90) if 0 else None
        text('EB 6', .2, WHITE, s * .765, 1.34, 1.98, ry=s * 90) if 0 else text('EB 6', .2, WHITE, s * .753, 1.5, 1.98, ry=s * 90)
    text('EB 6', .13, WHITE, 0, 1.5, 2.304)
