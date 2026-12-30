"""The wide, low utility truck, in three bodies: 'gun' (hard top, gun ring), 'bed' (two-door pickup), 'armour' (thick doors, small windows)."""


def humvee(kind):
    gun, bed, arm = kind == 'gun', kind == 'bed', kind == 'armour'
    AX = (-1.65, 1.65); W = 1.07; belt_y = 1.16; roof = 1.88 + (.06 if arm else 0)
    MODEL.sooty.append([1.0, .5, 1.9, .3])
    if gun: MODEL.info['pivots'] = {'turret': [0, roof, .3]}
    cab1 = .32 if bed else 1.12     # back of the cab
    # --- Running gear: portal hubs, wishbones, springs, driveline
    for s in both():
        box(.44, .6, 0, .08, .16, 4.4, GUNMETAL, .008)
        for z in AX:
            hull([(.45, .5, z - .2), (.45, .5, z + .2), (.8, .42, z - .06), (.8, .42, z + .06), (.45, .55, z - .2), (.45, .55, z + .2), (.8, .47, z - .06), (.8, .47, z + .06)], GUNMETAL, .01)
            hull([(.45, .74, z - .14), (.45, .74, z + .14), (.78, .7, z - .05), (.78, .7, z + .05), (.45, .78, z - .14), (.45, .78, z + .14), (.78, .74, z - .05), (.78, .74, z + .05)], GUNMETAL, .01)
            coil(.6, .54, .96, z + .02, .075, .015, 6); rod((.6, .5, z + .02), (.6, 1.0, z + .02), .026, PAINT2, 9); rod((.2, .58, z), (.8, .5, z), .03, STEEL, 9)
    for z in AX: box(0, .6, z, .36, .24, .34, GUNMETAL, .04)
    for z in (-2.1, -.8, .7, 2.1): box(0, .6, z, .86, .09, .09, GUNMETAL, .006)
    rod((0, .6, -1.5), (0, .62, 1.5), .035, STEEL, 9); box(0, .68, -.5, .4, .28, .9, GUNMETAL, .05)
    if LV < 2: tube([(.3, .6, -.9), (.34, .5, -.3), (.34, .5, 1.2), (.7, .52, 1.75), (1.02, .52, 1.82)], .032, BURNT, 8, round_=.08)
    prism([(-.95, .5), (.95, .5), (W, .62), (W, .72), (-W, .72), (-W, .62)], 'z', -.98, .98, PAINT, .012)

    # --- Bonnet: one big wide moulding, low and flat, its nose sloping
    top = lambda z: 1.1 + (z + 2.2) / 1.35 * .14
    fr, bk = -2.28, -.86
    hull([(-.98, .92, fr), (.98, .92, fr), (-1.0, 1.06, fr + .03), (1.0, 1.06, fr + .03), (-.86, 1.115, fr + .1), (.86, 1.115, fr + .1), (-W, .98, bk), (W, .98, bk), (-W, 1.17, bk), (W, 1.17, bk), (-.92, 1.25, bk), (.92, 1.25, bk)], PAINT, .03)
    for s in both():
        # Flared arches run into the bonnet's sides
        arch(-1.65, .47, .56, .78, W + .02, 8, 172, .045, PAINT, 17); arch(1.65, .47, .56, .78, W + .02, 8, 172, .045, PAINT, 17)
        hull([(.8, .72, -2.24), (.97, .72, -2.24), (.8, .95, -2.27), (.98, .95, -2.27), (.8, .72, -2.17), (W, .72, -2.17), (.8, .97, -2.15), (W, .97, -2.15)], PAINT, .016)
        box(1.0, .74, -.97, .12, .5, .16, PAINT, .014)
        # Bonnet catch, lifting eye
        box(W + .005, 1.04, -.96, .03, .09, .06, BLACK, .008)
        tube([(.62, top(-2.0) + .0, -2.06), (.62, top(-2.0) + .07, -2.0), (.62, top(-1.9), -1.9)], .015, GUNMETAL, 6, round_=.03)
        lathe_at(.93, 1.09, -2.12, [(.036, 0), (.036, .02), (.03, .035), (0, .04)], AMBER, 12, 'y')
    lid([(-.5, top(-1.95) + .012, -1.95), (.5, top(-1.95) + .012, -1.95), (.55, top(-1.05) + .012, -1.05), (-.55, top(-1.05) + .012, -1.05)], 0, t=.02, out=(0, 1, 0), b=.01)
    if LV == 0:
        for i in range(9):
            z = -1.86 + i * .085
            with at(0, top(z) + .036, z, rx=-6): box(0, 0, 0, .84, .008, .04, GAP, 0); box(0, .01, -.02, .86, .012, .03, PAINT, .004, rx=26)
    # Nose panel: a wide mesh grille behind upright bars, lamps set in at the ends
    prism([(-.98, .66), (.98, .66), (1.0, 1.0), (.94, 1.05), (-.94, 1.05), (-1.0, 1.0)], 'z', fr - .02, fr + .06, PAINT, .018)
    box(0, .86, fr - .026, 1.16, .27, .012, GAP, 0)
    n = (13, 9, 0)[LV]
    for i in range(n): box(-.56 + i * 1.12 / max(1, n - 1), .86, fr - .034, .03, .285, .034, PAINT, .006)
    for y in (.722, .998): box(0, y, fr - .034, 1.2, .024, .036, PAINT, .006)
    for s in both():
        headlamp(.76, .87, fr - .05, .1); box(.76, .725, fr - .032, .16, .05, .03, AMBER, .008); box(.925, .87, fr - .03, .06, .1, .03, CONVOY, .008)
    # Bumper: channel with a winch and tow shackles; a push bar on the armoured one
    prism([(fr - .24, .52), (fr - .24, .72), (fr - .1, .72), (fr - .1, .69), (fr - .22, .69), (fr - .22, .55), (fr - .1, .55), (fr - .1, .52)], 'x', -.92, .92, GUNMETAL, .006)
    for s in both(): box(.5, .62, fr - .06, .1, .14, .16, GUNMETAL, .006); shackle(.7, .62, fr - .24, -1, .05)
    box(0, .62, fr - .246, .42, .1, .02, GAP, .003); rod((-.17, .62, fr - .25), (.17, .62, fr - .25), .024, STEEL, 8)
    if bed or arm:
        rod((-.24, .8, fr - .15), (.24, .8, fr - .15), .062, STEEL, 14)
        for s in both(): rod((.2, .8, fr - .15), (.34, .8, fr - .15), .085, GUNMETAL, 14, b=.01)
        if LV == 0: [lathe_at(-.18 + i * .026, .8, fr - .15, [(.062, -.012), (.073, 0), (.062, .012)], STEEL, 12, 'x') for i in range(15)]
        tube([(.04, .74, fr - .2), (.04, .66, fr - .27), (.0, .6, fr - .28), (-.03, .64, fr - .28)], .013, RED, 6)
    if arm:
        tube([(-.62, .6, fr - .26), (-.62, 1.1, fr - .3), (.62, 1.1, fr - .3), (.62, .6, fr - .26)], .034, GUNMETAL, 9, round_=.12); tube([(-.62, .86, fr - .28), (.62, .86, fr - .28)], .026, GUNMETAL, 8)
        for x in (-.24, .24): tube([(x, .7, fr - .26), (x, 1.1, fr - .3)], .024, GUNMETAL, 8)
        lathe_at(1.0, 1.0, -1.06, [(.055, 0), (.055, .92), (.09, .95), (.09, 1.1), (.05, 1.16), (0, 1.16)], PAINT2, 14, 'y', .006)   # snorkel

    # --- Cab: flat sides, windscreen in a thick frame
    zs = -.84; lean = .16
    lo = .72; side = [(zs, lo), (cab1, lo), (cab1, belt_y), (zs, belt_y)]
    prism(side, 'x', -W + .015, W - .015, PAINT, .02)
    tx = W - .1   # roof half-width
    hull([(-W + .015, belt_y - .02, zs), (W - .015, belt_y - .02, zs), (-W + .015, belt_y - .02, cab1), (W - .015, belt_y - .02, cab1), (-tx, roof, zs + lean + .06), (tx, roof, zs + lean + .06), (-tx, roof, cab1 - .02), (tx, roof, cab1 - .02)], PAINT, .03)
    A = [(-W + .05, belt_y + .06, zs - .004 + .02), (W - .05, belt_y + .06, zs + .016)]; T = [(-tx + .03, roof - .07, zs + lean + .035), (tx - .03, roof - .07, zs + lean + .035)]
    cab_glass(A, T, .05 if not arm else .09, split=1); wipers(A, T, 2)
    if arm and LV == 0:
        for x in (-.9, 0, .9): bolts((x, belt_y + .1, zs - .004), (x * .93, roof - .1, zs + lean + .01), 5, (0, .25, -1), .016, STEEL)
    doors = [(zs + .06, .2), (.27, 1.02)] if not bed else [(zs + .06, .24)]
    x = W - .015
    f = lambda z, y: x if y < belt_y else x - (y - belt_y) / (roof - belt_y) * (x - tx)
    for s in both():
        for i, (z0, z1) in enumerate(doors):
            t = .05 if arm else .018
            zt = z0 + (.14 if i == 0 else 0)
            lid(around(f, [(z0, .78), (z1, .78), (z1, belt_y), (z0, belt_y)]), 0, t=t, out=(1, 0, 0), b=.012 if arm else .007)
            lid(around(f, [(z0, belt_y + .008), (z1, belt_y + .008), (z1, roof - .06), (zt, roof - .06)]), 0, t=t, out=(1, .12, 0), b=.01)
            d = .16 if arm else .055
            q = around(lambda z, y: f(z, y) + t, [(z0 + .06 + (d * .4 if arm else 0), belt_y + d * .8), (z1 - d, belt_y + d * .8), (z1 - d, roof - .07 - d * .8), (zt + d, roof - .07 - d * .8)])
            pane(q, .0, out=(1, .12, 0), frame=.035 if arm else .025)
            if arm and LV == 0: bolts((x + t, .84, z0 + .06), (x + t, .84, z1 - .06), 6, (1, 0, 0), .018, STEEL); bolts((x + t, 1.1, z0 + .06), (x + t, 1.1, z1 - .06), 6, (1, 0, 0), .018, STEEL)
            elif LV < 2:
                # Pressed stiffening: a raised rectangle
                plate(around(x + t, [(z0 + .1, .86), (z1 - .1, .86), (z1 - .1, 1.04), (z0 + .1, 1.04)]), .01, PAINT, .006, 0, out=(1, 0, 0))
            box(x + t + .012, 1.1, z1 - .12, .025, .045, .13, BLACK, .008)
            for y in (.88, 1.08): rod((x + t + .008, y - .045, z0 + .008), (x + t + .008, y + .045, z0 + .008), .014, PAINT2, 8)
        box(W - .0, .64, .08 if not bed else -.3, .14, .03, 1.7 if not bed else .95, GUNMETAL, .006); [box(W - .06, .6, z, .05, .09, .05, GUNMETAL, .004) for z in ((-.6, .1, .8) if not bed else (-.65, .05))]
        mirror_arm(W - .02, belt_y - .05, zs + .02, .3, .2, .15, .24)
    if LV < 2:
        lathe_at(0, roof, cab1 - .14, [(.05, 0), (.05, .03), (0, .045)], AMBER, 12, 'y')
        for s in both(): tube([(tx - .02, roof + .002, zs + .3), (tx - .02, roof + .002, cab1 - .06)], .012, PAINT, 6)
    # --- Behind the cab
    e = 2.3
    if gun or arm:
        # Slanted hard back over the boot
        for s in both():
            hull([(W - .06, .74, cab1 - .03), (W - .015, .74, cab1 - .03), (W - .06, .74, e), (W - .015, .74, e), (W - .06, 1.1, e), (W - .015, 1.1, e), (W - .06, belt_y, cab1 - .03), (W - .015, belt_y, cab1 - .03)], PAINT, .012)
        hull([(-W + .015, .74, cab1 - .04), (W - .015, .74, cab1 - .04), (-W + .015, .74, e), (W - .015, .74, e), (-W + .015, 1.12, e), (W - .015, 1.12, e), (-W + .015, belt_y, cab1 - .04), (W - .015, belt_y, cab1 - .04), (-tx, roof, cab1 - .04), (tx, roof, cab1 - .04), (-tx + .02, roof - .08, cab1 + .2), (tx - .02, roof - .08, cab1 + .2), (-W + .06, 1.18, e - .06), (W - .06, 1.18, e - .06)], PAINT, .028)
        a = np.array([0, roof - .08, cab1 + .2]); b_ = np.array([0, 1.18, e - .06]); L = lambda x_, t_: tuple(a + (b_ - a) * t_ + np.array([x_, 0, 0])); nn = np.array([0, e - .06 - cab1 - .2, roof - .08 - 1.18]); nn = nn / np.linalg.norm(nn)
        lid([L(-.82, .1), L(.82, .1), L(.9, .93), L(-.9, .93)], 0, t=.025, out=nn, b=.012); 
        if LV < 2:
            for x_ in (-.5, 0, .5): plate([L(x_ - .035, .16), L(x_ + .035, .16), L(x_ + .035, .87), L(x_ - .035, .87)], .012, PAINT, .005, 0, lift=.024, out=nn)
            for x_ in (-.6, .6): hinge(tuple(np.array(L(x_, .07)) + nn * .02), (1, 0, 0), .018, .16)
            handle(tuple(np.array(L(-.12, .9)) + nn * .025), tuple(np.array(L(.12, .9)) + nn * .025), nn, .012)
        # Load on the slope: jerrycans in a rack, camouflage net
        roll(tuple(np.array(L(-.6, .5)) + nn * .14), tuple(np.array(L(.6, .5)) + nn * .14), .12) if arm else None
    else:
        # Pickup bed: floor, drop sides, benches, hoops folded, open for four
        box(0, .8, 1.32, 2.02, .06, 1.96, PAINT2, .006)
        for i in range((9, 0, 0)[LV]): box(-.8 + i * .2, .834, 1.32, .06, .01, 1.9, PAINT2, .002)
        for s in both():
            bed_side(W - .06, .38, 2.3, .8, 1.2, 4)
            box(.78, 1.12, 1.35, .3, .04, 1.74, WOOD, .008); [box(.78, .97, z, .04, .28, .04, GUNMETAL, .004) for z in (.6, 1.35, 2.1)]
            for z in (.46, 1.32, 2.2): rod((W - .06, 1.18, z), (W - .06, 1.52, z), .018, GUNMETAL, 8)
            for y in (1.36, 1.5): box(W - .06, y, 1.33, .025, .07, 1.86, WOOD, .006)
        box(0, 1.06, .36, 2.02, .56, .035, PAINT, .008); grille(0, 1.52, .36, 1.7, .46, 9, .03, GUNMETAL, True)
        box(0, 1.0, 2.32, 1.96, .4, .04, PAINT, .01); [box(x_, 1.0, 2.344, .56, .26, .016, PAINT, .006) for x_ in (-.64, 0, .64)]
        crate(.0, .83, .68, .62, .3, .42, 0, PAINT2, 'STORES'); spare(-.0, 1.3, 2.52, .46, .3) if 0 else None; jerrycan(-.22, .83, 1.1); jerrycan(.22, .83, 1.1, 0, PAINT2); roll((-.5, .95, 2.14), (.5, .95, 2.14), .11)
    # Tail panel, lamps, bumper, spare and cans
    prism([(-W + .02, .62), (W - .02, .62), (W - .02, 1.1), (-W + .02, 1.1)], 'z', e - .02, e + .02, PAINT, .012) if not bed else box(0, .7, e, 2.0, .16, .05, PAINT, .01)
    for s in both(): taillamp(.9, .9 if not bed else .7, e + .035, .16, .1); shackle(.6, .62, e + .16, 1, .05); box(.55, .6, e + .06, .1, .12, .14, GUNMETAL, .006); box(.94, .5, 2.18, .3, .36, .014, RUBBER, .003)
    prism([(e + .06, .54), (e + .2, .54), (e + .2, .7), (e + .06, .7)], 'x', -.8, .8, GUNMETAL, .01); tube([(0, .62, e + .2), (0, .66, e + .28), (0, .6, e + .32), (0, .55, e + .28)], .018, GUNMETAL, 7)
    if not bed:
        with at(-.3, .98, e + .17): spare(0, 0, 0, .43, .27)
        box(.5, .76, e + .13, .44, .03, .24, GUNMETAL, .004); jerrycan(.4, .775, e + .15, 90); jerrycan(.62, .775, e + .15, 90, PAINT2) if arm else None
    antenna(-.94, 1.17 if not bed else 1.2, e - .1, 2.4, 6); antenna(.94, 1.17, e - .1, 1.7, 9) if arm else None
    # --- Roof
    if gun:
        lathe_at(0, roof - .01, .3, [(.56, 0), (.56, .05), (.5, .07), (.44, .07), (.44, .0)], PAINT, 28, 'y', .006); lathe_at(0, roof + .012, .3, [(.45, 0), (0, 0)], GAP, 24)
        with part('turret'):
            lathe_at(0, roof + .055, .3, [(.53, 0), (.53, .04), (.46, .04), (.46, 0)], GUNMETAL, 28, 'y', .004, closed=True)
            # Gun shield: three plates in front, two low at the sides, open at the back
            Y = roof + .08
            def sh(a0, a1, h, r=.58):
                P_ = lambda a, k, y: (math.sin(math.radians(a)) * r * k, y, .3 - math.cos(math.radians(a)) * r * k)
                q = [P_(a0, 1, Y), P_(a1, 1, Y), P_(a1, .93, Y + h), P_(a0, .93, Y + h)]; m = np.array([math.sin(math.radians((a0 + a1) / 2)), .1, -math.cos(math.radians((a0 + a1) / 2))])
                plate(q, .025, PAINT, .008, 0, out=m)
                if LV == 0:
                    c = np.mean(q, 0) + m * .026; u = np.array(q[1]) - q[0]
                    for i in (-.36, .36):
                        for j in (-.34, .34): bolt(c + u * i + np.array([0, j * h, 0]), m, .014, .01, STEEL)
            sh(-34, -8, .46); sh(8, 34, .46); sh(36, 78, .4); sh(-78, -36, .4); sh(80, 128, .32); sh(-128, -80, .32)
            with hub(0, Y + .3, .3 - .34, 5): machinegun(0, Y + .3, .3 - .34, True, False)
            tube([(0, Y - .02, -.16), (0, Y + .24, -.06)], .03, GUNMETAL, 10)
        for s in both(): smokers(.72, roof + .01, -.42, 3, 0, 40, 11)
        crate(-.0, roof - .16, 1.36, .0, .0, .0) if 0 else None
    elif arm:
        hatch(-.36, roof, .22, .3, ry=180); 
        for s in both(): smokers(.78, roof + .01, -.4, 4, 0, 40, 9)
        # Flat rack with kit
        for z in (.62, 1.06): tube([(-.86, roof, z), (-.86, roof + .16, z), (.86, roof + .16, z), (.86, roof, z)], .014, GUNMETAL, 6, round_=.05)
        for s in both(): tube([(.86, roof + .16, .62), (.86, roof + .16, 1.06)], .014, GUNMETAL, 6)
        pack(-.56, roof, .84, 80); ammocan(-.0, roof, .8, 0); ammocan(.2, roof, .86, 8); crate(.58, roof, .84, .42, .2, .3, 5, PAINT2, 'MED')
        with at(.5, roof, .05): rod((0, 0, 0), (0, .1, 0), .07, PAINT2, 14); lathe_at(0, .1, 0, [(.11, 0), (.11, .13), (.08, .17), (0, .18)], PAINT2, 18, 'y', .01); box(0, .17, -.1, .11, .08, .02, GLASS, .004)
        text('AV 61', .12, WHITE, 0, roof + .002, -.4, rx=-90)
    elif bed:
        with at(0, roof, -.2): crate(.36, 0, 0, .5, .2, .4, 3, PAINT2); roll((-.62, .11, .1), (.0, .11, .1), .1); [box(0, .012, z, 1.5, .024, .04, GUNMETAL, .004) for z in (-.14, .2)]
    num = {'gun': 'HV 12', 'bed': 'HV 33', 'armour': 'HV 58'}[kind]
    for s in (-1, 1):
        text(num, .11, WHITE, s * (x + (.05 if arm else .03)), .95, -.4 if not bed else -.4, ry=s * 90); emblem(.24, x=s * (W + .003), y=1.02, z=2.02 if not bed else 0, ry=s * 90) if not bed else None
    text(num, .085, WHITE, -.38 if gun else -.38, .62, fr - .2405, ry=180); text(num, .08, WHITE, .3 if bed else .36, 1.02 if bed else 1.04, e + (.0535 if bed else .021)) if bed else None
    text('MAX 2 TONNES', .04, YELLOW, .0, .88, e + .0535) if bed else None
    wheel('wheel', .47, .32, .23, 20, 'block', 8)
    put_wheel('wheel', .92, .47, -1.65, 2); put_wheel('wheel', .92, .47, 1.65, 1)
