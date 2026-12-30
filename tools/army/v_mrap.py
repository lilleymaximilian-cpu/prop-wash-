"""Mine-resistant truck: a tall armoured box on a V-shaped hull, thick little windows, gun ring on the roof."""


def build():
    AX = (-2.2, 1.9)
    MODEL.sooty.append([1.2, 1.5, -.1, .4])
    # --- V hull underneath and running gear
    V = [(-1.12, 1.32), (1.12, 1.32), (.2, .62), (-.2, .62)]
    prism(V, 'z', -1.55, 3.05, PAINT, .02)
    if LV == 0:
        for s in both(): weld([(.21, .632, -1.5), (.21, .632, 3.0)], GUNMETAL, .012); bolts((.66, .955, -1.3), (.66, .955, 2.9), 14, (.6, -.78, 0), .018, STEEL)
    for s in both():
        box(.42, .84, -2.55, .1, .22, 1.9, GUNMETAL, .01)
        for z in AX:
            coil(.62, .74, 1.34, z + .16, .1, .02, 6); rod((.78, .7, z - .2), (.7, 1.4, z - .26), .04, PAINT2, 10); rod((.3, .62, z), (.98, .62, z), .075, GUNMETAL, 10); hull([(.35, .5, z - .12), (.35, .5, z + .12), (.9, .56, z - .07), (.9, .56, z + .07), (.9, .66, z - .07), (.9, .66, z + .07), (.35, .6, z - .1), (.35, .6, z + .1)], GUNMETAL, .012)
        arch(-2.2, .62, .78, .82, 1.33, 14, 166, .035, PAINT); arch(1.9, .62, .78, .82, 1.33, 14, 166, .035, PAINT)
    for z in AX: axle(.62, z, .5, .09, diff=0)
    # --- Bonnet: short, armoured, sloped, with big louvres
    N0, N1 = -3.2, -1.62
    nose = [(-.78, 1.0, N0), (.78, 1.0, N0), (-.78, 1.66, N0), (.78, 1.66, N0), (-1.06, 1.2, -1.6), (1.06, 1.2, -1.6), (-1.06, 1.98, N1), (1.06, 1.98, N1), (-.7, 1.76, -3.08), (.7, 1.76, -3.08), (-.98, 2.06, N1), (.98, 2.06, N1), (-.98, 1.42, -2.2), (.98, 1.42, -2.2)]
    hull(nose, PAINT, .03)
    lid([(-.56, 1.785, -2.98), (.56, 1.785, -2.98), (.72, 2.045, -1.78), (-.72, 2.045, -1.78)], 0, t=.03, out=(0, 1, 0))
    if LV == 0:
        for i in range(6):
            t = .2 + i * .1; z = -2.98 + t * 1.2; y = 1.785 + t * .26 + .034
            with at(0, y, z, rx=-12): box(0, .006, 0, .62, .012, .05, GAP, 0); box(0, .02, -.025, .64, .02, .05, PAINT, .006, rx=22)
        for s in both(): hinge((.5, 2.075, -1.74), (1, 0, 0), .022, .2); handle((.42, 1.83, -2.84), (.6, 1.84, -2.82), (0, 1, 0), .012)
    # Grille: heavy bars in a frame, lamps in armoured pods
    prism([(-.7, 1.02), (.7, 1.02), (.7, 1.6), (.62, 1.68), (-.62, 1.68), (-.7, 1.6)], 'z', N0 - .07, N0, PAINT, .02)
    grille(0, 1.36, N0 - .085, 1.04, .46, (9, 6, 0)[LV], .05, PAINT, True)
    for y in (1.2, 1.5): box(0, y, N0 - .115, 1.08, .035, .02, PAINT, .006)
    for s in both():
        prism([(.62, .98), (1.08, 1.04), (1.1, 1.42), (.72, 1.46), (.62, 1.4)], 'z', N0 - .02, N0 + .5, PAINT, .025)
        headlamp(.86, 1.24, N0 - .03, .115); box(1.03, 1.12, N0 - .03, .07, .07, .04, AMBER, .012)
        if LV < 2: tube([(.68, 1.44, N0 - .03), (.68, 1.5, N0 - .16), (.68, 1.0, N0 - .16), (.68, 1.0, N0)], .014, GUNMETAL, 6, round_=.03); tube([(1.06, 1.42, N0 - .03), (1.06, 1.46, N0 - .16), (1.06, 1.04, N0 - .16), (1.06, 1.04, N0)], .014, GUNMETAL, 6, round_=.03)
    # Bumper, winch, shackles
    hull([(-1.2, .72, N0 - .1), (1.2, .72, N0 - .1), (-1.2, 1.0, N0 - .1), (1.2, 1.0, N0 - .1), (-1.0, .76, N0 - .3), (1.0, .76, N0 - .3), (-1.0, .98, N0 - .3), (1.0, .98, N0 - .3), (-1.2, .74, N0 + .05), (1.2, .74, N0 + .05), (-1.2, 1.0, N0 + .05), (1.2, 1.0, N0 + .05)], GUNMETAL, .02)
    box(0, .87, N0 - .306, .5, .13, .03, GAP, .004)
    for x in (-.14, .14): rod((x, .81, N0 - .32), (x, .93, N0 - .32), .022, STEEL, 8)
    for y in (.82, .92): rod((-.2, y, N0 - .32), (.2, y, N0 - .32), .018, STEEL, 8)
    tube([(0, .87, N0 - .3), (.0, .85, N0 - .37), (.03, .8, N0 - .4), (.0, .74, N0 - .4), (-.03, .78, N0 - .4)], .016, RED, 6)
    for s in both(): shackle(.68, .86, N0 - .27, -1, .06)
    text('MR 14', .11, WHITE, -.62 + .0, 1.63, N0 - .072, ry=180, align=.5) if 0 else None

    # --- The armoured box
    F, R = -1.68, 3.1; lo, hi, w = 1.3, 2.98, 1.3
    side = [(F, lo), (R, lo), (R + .04, 2.1), (R - .06, hi), (-.98, hi), (F, 2.02)]
    prism(side, 'x', -w + .06, w - .06, PAINT, .03)
    # Sides: lower skirt leaning in, bolted-on plates leaning back a touch
    def lean(z, y): return w - .06 + (.012 if y < 2.2 else 0)
    for s in both():
        x = w - .06
        # Door
        door = [(x, 1.42, -1.34), (x, 1.42, -.32), (x, 2.8, -.32), (x, 2.8, -.86), (x, 2.12, -1.34)]
        lid(door, 0, t=.05, gap=.016, out=(1, 0, 0), b=.014)
        pane([(x + .05, 2.14, -1.2), (x + .05, 2.14, -.46), (x + .05, 2.66, -.46), (x + .05, 2.66, -.82)], 0, out=(1, 0, 0), frame=.05)
        box(x + .075, 1.95, -.48, .04, .06, .24, GUNMETAL, .012); box(x + .06, 1.95, -.48, .02, .13, .3, PAINT, .01)
        handle((x + .0, 1.5, -.18), (x + .0, 2.4, -.18), (1, 0, 0), .017, lift=.08)
        for y in (1.6, 2.02): box(x + .05, y, -1.37, .07, .13, .15, PAINT, .016); rod((x + .085, y - .08, -1.38), (x + .085, y + .08, -1.38), .02, STEEL, 8)
        # Two side windows, thick frames bolted on, with firing ports
        for z in (.42, 1.46):
            q = [(x, 2.16, z - .36), (x, 2.16, z + .36), (x, 2.72, z + .36), (x, 2.72, z - .36)]
            plate(q, .05, PAINT, .012, -.02, out=(1, 0, 0)); pane([(a + .05, b, c) for a, b, c in q], .03, out=(1, 0, 0), frame=.055)
            if LV == 0:
                for a in (-.35, 0, .35):
                    for y in (2.165, 2.715): bolt((x + .05, y, z + a), (1, 0, 0), .014, .01, STEEL)
            lathe_at(x + .0, 2.03, z, [(.09, 0), (.09, .04), (.05, .06), (.0, .06)], PAINT2, 14, 'x', .004)
        # Lockers low down, steps, exhaust guard
        for a, b in ((.02, .86), (.94, 1.12), ):
            if b - a > .3: lid([(x, 1.4, a), (x, 1.4, b), (x, 1.88, b), (x, 1.88, a)], 0, t=.035, out=(1, 0, 0), b=.012); box(x + .045, 1.8, (a + b) / 2, .02, .03, .16, GUNMETAL, .005)
        for i, y in enumerate((1.12, .78)):
            box(x - .04 + i * .02, y, -.78, .24, .035, .7, GUNMETAL, .006)
            for z in (-1.08, -.48): box(x - .1 + i * .02, y + .14, z, .03, .3, .04, GUNMETAL, .004)
        if LV == 0: bolts((x + .001, 1.345, F + .15), (x + .001, 1.345, R - .1), 22, (1, 0, 0), .016); bolts((x + .001, 2.93, -.8), (x + .001, 2.93, R - .2), 18, (1, 0, 0), .016)
        # Kit hung on the back quarter: net pack, jerrycans, camouflage bag
        box(x + .11, 1.42, 2.5, .24, .03, .9, GUNMETAL, .005); jerrycan(x + .12, 1.435, 2.18, 0); jerrycan(x + .12, 1.435, 2.55, 0, PAINT2)
        box(x + .235, 1.62, 2.5, .02, .04, .9, GUNMETAL, .004)
        mirror_arm(1.16, 2.02, F + .02, .5, .3, .2, .38)
        # Mudflaps
        box(1.09, .62, 2.76, .44, .56, .018, RUBBER, .004)
    # Windscreen: two thick panes in a frame leaning back
    A = [(-w + .06, 2.02, F), (w - .06, 2.02, F)]; T = [(-w + .06, hi, -.98), (w - .06, hi, -.98)]
    plate([A[0], A[1], T[1], T[0]], .1, PAINT, .014, .0, lift=-.05, out=(0, .59, -.81))
    nz = np.array([0, .7, -.96]); nz = nz / np.linalg.norm(nz) * .05
    for sx in (-1, 1): 
        a = np.array([(sx * .07, 2.06, F + .03), (sx * 1.14, 2.06, F + .03), (sx * 1.14, 2.92, -1.02), (sx * .07, 2.92, -1.02)]) + nz; pane(a, .05, out=(0, .5, -1), frame=.05)
    wipers(np.array([(-1.1, 2.06, F + .03), (1.1, 2.06, F + .03)]) + nz, np.array([(-1.1, 2.92, -1.02), (1.1, 2.92, -1.02)]) + nz, 2, .035)
    if LV == 0:
        for sx in (-1.12, 0, 1.12): bolts(np.array([sx, 2.1, F + .08]) + nz, np.array([sx, 2.9, -1.0]) + nz, 5, (0, .59, -.81), .016, STEEL)
    # --- Back: big door, spare wheel, ladder, lamps
    lid([(-.62, 1.42, R + .012), (.62, 1.42, R + .012), (.62, 2.1, R + .04), (-.62, 2.1, R + .04)], 0, t=.05, out=(0, 0, 1), b=.014); lid([(-.62, 2.12, R + .038), (.62, 2.12, R + .038), (.62, 2.84, R - .046), (-.62, 2.84, R - .046)], 0, t=.05, out=(0, 0, 1), b=.014)
    with at(.1, 1.95, R + .29): spare(0, 0, 0, .55, .38)
    ladder((-.96, 1.0, R + .13), (-.96, 3.02, R + .1), .36, 7)
    for y in (1.3, 2.8):
        for x in (-1.14, -.78): tube([(x, y, R), (x, y, R + .13)], .014, GUNMETAL, 6)
    for s in both(): taillamp(1.06, 1.5, R + .03, .22, .12); shackle(.72, 1.12, R + .16, 1, .06)
    prism([(R - .1, 1.0), (R + .16, 1.0), (R + .16, 1.24), (R - .1, 1.24)], 'x', -1.14, 1.14, GUNMETAL, .02); chevrons(-.5, .5, 1.12, R + .167, .16, 6)
    # --- Roof: gun ring with armour and hatch, smoke launchers, aerials, stowage rack
    gz = .6
    lathe_at(0, hi, gz, [(.62, 0), (.62, .05), (.56, .07), (.56, .12), (.5, .12), (.5, .02)], PAINT, 28, 'y', .006)
    lathe_at(0, hi + .004, gz, [(.5, 0), (0, 0)], GAP, 24)
    def shield(a0, a1, r=.66, h=.44, y=hi + .1):
        p0 = (math.sin(a0) * r, y, gz - math.cos(a0) * r); p1 = (math.sin(a1) * r, y, gz - math.cos(a1) * r); q0 = (math.sin(a0) * r * .93, y + h, gz - math.cos(a0) * r * .93); q1 = (math.sin(a1) * r * .93, y + h, gz - math.cos(a1) * r * .93)
        plate([p0, p1, q1, q0], .03, PAINT, .008, 0, out=np.array([math.sin((a0 + a1) / 2), 0, -math.cos((a0 + a1) / 2)]))
        if LV == 0:
            m = np.array([math.sin((a0 + a1) / 2), 0, -math.cos((a0 + a1) / 2)]); c = (np.array(p0) + p1 + q0 + q1) / 4 + m * .03; u = np.array(p1) - p0
            for i in (-.38, .38):
                for j in (-.17, .17): bolt(c + u * i + np.array([0, j, 0]), m, .014, .01, STEEL)
    for a in (50, 95, 140, -50, -95, -140):
        shield(math.radians(a - 21), math.radians(a + 21))
    shield(math.radians(-28), math.radians(-7), h=.5); shield(math.radians(7), math.radians(28), h=.5)
    machinegun(0, hi + .52, gz - .42, True, False)
    with at(0, hi + .1, gz + .72, rx=-68): box(0, 0, .0, .62, .05, .5, PAINT, .014)
    for s in both(): smokers(.86, hi + .1, -.72, 3, -20 if 0 else 0, 40, 10); periscope(.62, hi, -.8)
    for x0, z0, z1 in ((0, 1.62, 2.95),):
        for z in (z0, z1): tube([(-1.02, hi, z), (-1.02, hi + .24, z), (1.02, hi + .24, z), (1.02, hi, z)], .017, GUNMETAL, 6, round_=.05)
        for s in both(): tube([(1.02, hi + .24, z0), (1.02, hi + .24, z1)], .017, GUNMETAL, 6); tube([(1.02, hi + .12, z0), (1.02, hi + .12, z1)], .012, GUNMETAL, 6)
    pack(-.62, hi, 2.0, 20, 1.05); pack(-.5, hi, 2.56, -70, 1.0); crate(.35, hi, 2.0, .6, .28, .42, 4, PAINT2, 'RATIONS'); roll((.0, hi + .13, 2.62), (.92, hi + .13, 2.62), .13); ammocan(.86, hi, 1.86, 5)
    with at(-.86, hi, -.1): rod((0, 0, 0), (0, .14, 0), .09, PAINT2, 14); lathe_at(0, .14, 0, [(.13, 0), (.13, .16), (.1, .2), (0, .21)], PAINT2, 18, 'y', .01); box(0, .22, -.12, .13, .1, .02, GLASS, .004)
    antenna(1.08, hi, 2.98, 2.2, 5); antenna(-1.08, hi, 2.98, 1.7, 9)
    # Exhaust up the side
    tube([(.9, 1.1, -1.5), (1.32, 1.28, -1.52), (1.34, 1.6, -1.52), (1.34, 2.9, -1.52 + .5)], .0, BURNT, 6) if 0 else None
    for s in (-1, 1):
        text('MR 14', .16, WHITE, s * (w - .058 + .036), 1.62, .44, ry=s * 90); emblem(.3, x=s * (w - .008), y=1.78, z=-.86, ry=s * 90)
        text('TP 55', .045, WHITE, s * (w - .058), 1.36, 1.35, ry=s * 90); text('DOOR 210 KG', .04, YELLOW, s * (w - .008), 1.5, -.72, ry=s * 90)
    text('40 RV 301', .09, WHITE, .72, 1.34, R + .012); text('40 RV 301', .1, WHITE, 0, .87 + .0, N0 - .302, ry=180, align=.5) if 0 else None
    wheel('wheel', .62, .42, .34, 24, 'block', 10)
    put_wheel('wheel', 1.12, .62, -2.2, 2); put_wheel('wheel', 1.12, .62, 1.9, 1)
