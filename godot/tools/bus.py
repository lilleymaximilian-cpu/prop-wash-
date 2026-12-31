"""Double-decker buses, modelled by eye. No operator's name or badge."""
from kit import *
from sculpt import *
def body(P, step=1):
    x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]; rake = np.clip((y - 1.2) / 3., 0, 1) ** 1.6 * .42; f = smin(1.265 - x, smin(4.30 - y, y - .30, .1), .22); f = smin(f, smin(z + 5.42 - rake, 5.42 - .10 * np.clip(y - 2, 0, 3) - z, .1), .34)
    for c in (-3.05, 2.75): f = smin(f, np.sqrt((z - c) ** 2 + (y - .50) ** 2) - .60, .03) if step else f
    return f
def make(name, low, high, tail, step, far=False):
    M = Mesh(); v, n, t = mesh(body, (-1.45, .1, -5.7), (1.45, 4.5, 5.7), step); X, Y, Z = 0, 1, 2; a = lambda q, i: q[:, i]; side = lambda n: np.abs(n[:, 0]) - .6
    swoop = lambda v: a(v, Y) - (2.28 + .75 * np.clip((a(v, Z) - .5) / 4.5, 0, 1) ** 1.5 - .5 * np.clip((-2 - a(v, Z)) / 3, 0, 1)); m = np.minimum
    band = lambda y0, y1, z0, z1: (lambda v, n: m(side(n), m(m(a(v, Y) - y0, y1 - a(v, Y)), m(a(v, Z) - z0, z1 - a(v, Z))) * 1.))
    front = lambda y0, y1: (lambda v, n: m(-n[:, 2] - .55, m(m(a(v, Y) - y0, y1 - a(v, Y)), 1.12 - np.abs(a(v, X)))))
    R = [(high, lambda v, n: swoop(v)), (tail, lambda v, n: m(a(v, Z) - 1.8 - .8 * (a(v, Y) - 2.3), 9 - a(v, Z))), ('white', lambda v, n: .05 - np.abs(swoop(v)) if tail != high else np.full(len(v), -1.)), ('glass_bus', band(1.32, 2.12, -5.25, 3.7)), ('glass_bus', band(2.86, 3.66, -4.95, 5.0)), ('glass_bus', front(1.18, 2.25)), ('glass_bus', front(2.80, 3.80)), ('gloss_black', front(2.34, 2.76)), ('glass_bus', lambda v, n: m(n[:, 2] - .55, m(m(a(v, Y) - 2.95, 3.7 - a(v, Y)), 1. - np.abs(a(v, X))))), ('rubber', lambda v, n: .56 - a(v, Y))]
    if step > .15: R = R[:7]
    v, n, parts = paint(v, n, t, low, R); put(M, v, n, parts)
    if not far:
        for s in (-1, 1):
            for z in (-3.7, -2.2, -.7, .8, 2.3): M.box('gloss_black', V(s * 1.268, 1.72, z), (.012, .8, .06)); M.box('gloss_black', V(s * 1.268, 3.26, z + .2), (.012, .8, .06))
            M.box('gloss_black', V(s * 1.36, 2.05, -5.25), (.10, .42, .2)); M.bar('gloss_black', V(s * 1.2, 2.35, -5.1), V(s * 1.36, 2.25, -5.25), .05); M.tube('car_lens', [V(s * .92, .86, -5.36), V(s * .92, .86, -5.47)], .13, 14); M.tube('gloss_black', [V(s * .92, .86, -5.3), V(s * .92, .86, -5.435)], .17, 14); M.box('traffic_tail', V(s * 1.02, 1.25, 5.42), (.16, .55, .05)); M.box('paint_yellow', V(s * 1.0, .82, 5.42), (.14, .14, .05))
        for y, z in ((1.18, -4.55),): M.box('gloss_black', V(-1.27, 1.25, z), (.012, 1.8, .05)); M.box('gloss_black', V(-1.27, 1.25, z + .62), (.012, 1.8, .05)); M.box('glass_bus', V(-1.264, 1.2, z + .02), (.012, 1.6, 1.2))      # doors, on the kerb side
        M.box('paint_yellow', V(0, .75, 5.43), (.52, .11, .02)); M.box('white', V(0, .62, -5.44), (.52, .11, .02)); M.box('gloss_black', V(0, 1.25, 5.42), (1.6, .7, .04))
        from coupe import words
        font = f'{HERE}/../assets/fonts/Rajdhani-Bold.ttf'
        for text, u in (('CITY CENTRE', -.22), ('1' if high == 'bus_sky' else '58', .86)): words(M, text, lambda a_, b_, u=u: V(-(u + a_) if 0 else -u - a_, 2.47 + b_, -5.37), .165, (0, 0, 1), 'sign_warm', font, base=1)
    for z in (-3.05, 2.75):
        for s in (-1, 1): M.tube('rubber', [V(s * .92, .50, z), V(s * 1.24, .50, z)], .50, 12 if far else 26); M.tube('alu_grey', [V(s * 1.2, .50, z), V(s * 1.25, .50, z)], .29, 8 if far else 18)
    M.save(name, None, False)
if __name__ == '__main__':
    for i, (l, h, t) in enumerate((('bus_navy', 'bus_sky', 'bus_sky'), ('bus_blue', 'bus_blue', 'bus_red'))): make(f'car_bus_{"ab"[i]}', l, h, t, .10); make(f'car_bus_{"ab"[i]}_far', l, h, t, .22, True)
