import { mulberry32, type StaticBuilder } from '../builder';
import { ball, cone, nc, put, ring, shrub, soft, tuft, type Pictures } from './banjoKit';
import { CylinderGeometry } from 'three';

/*
 * What's inside Banjo's house, room by room. Drawn into `v` (seen from near
 * the house, softly lit); the things you'd bump into get plain box colliders
 * on `b`; bulbs and screens' glow go in `l`. Coordinates are the house's own.
 */

const G = 0.4;
const F = 3.8;
const C = 3.4;
const PINK = 0xff3df2;
const GLOW = 0xf6f8ff;
const BLACK = 0x17181a;
const STEEL = 0x9aa0a6;
const OAK = 0xa8794a;
const WALNUT = 0x5f412b;
const WHITE = 0xf3f1ea;
const BRASS = 0xc9a24a;
const WARM = 0xfff0cc;

export function furnishBanjos(b: StaticBuilder, v: StaticBuilder, l: StaticBuilder, pics: Pictures): void {
  const solid = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => b.collider(x, y + sy / 2, z, sx, sy, sz);
  const down = (x: number, y: number, z: number) => {
    v.box(x, y - 0.012, z, 0.16, 0.012, 0.16, 0xffffff, nc);
    l.box(x, y - 0.022, z, 0.1, 0.012, 0.1, WARM, nc);
  };
  const pendant = (x: number, top: number, z: number, y: number, r: number, colour: number) => {
    v.box(x, (top + y) / 2, z, 0.012, top - y, 0.012, BLACK, nc);
    cone(v, x, y - r * 0.9, z, r, 0.04, r * 0.9, colour, 18);
    ball(l, x, y - r * 0.78, z, r * 0.42, WARM);
  };
  /** Curtains gathered at one side of a window; `axis` is the way the window runs. */
  const curtain = (axis: 'x' | 'z', at: number, a0: number, a1: number, y0: number, y1: number, colour: number) => {
    const n = Math.max(3, Math.round((a1 - a0) / 0.09));
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i + 0.5) * (a1 - a0)) / n;
      const off = i % 2 ? 0.03 : -0.02;
      const w = (a1 - a0) / n + 0.02;
      if (axis === 'x') v.box(a, (y0 + y1) / 2, at + off, w, y1 - y0, 0.05, colour, { collide: false, jitter: 0.05 });
      else v.box(at + off, (y0 + y1) / 2, a, 0.05, y1 - y0, w, colour, { collide: false, jitter: 0.05 });
    }
  };
  const pole = (axis: 'x' | 'z', at: number, a0: number, a1: number, y: number) => (axis === 'x' ? v.box((a0 + a1) / 2, y, at, a1 - a0, 0.03, 0.03, BRASS, nc) : v.box(at, y, (a0 + a1) / 2, 0.03, 0.03, a1 - a0, BRASS, nc));
  const rug = (x: number, y: number, z: number, sx: number, sz: number, colour: number, edge: number) => {
    v.box(x, y + 0.026, z, sx, 0.014, sz, edge, nc);
    v.box(x, y + 0.03, z, sx - 0.24, 0.014, sz - 0.24, colour, nc);
  };
  const books = (x: number, y: number, z: number, len: number, seed: number, axis: 'x' | 'z' = 'z') => {
    const r = mulberry32(seed);
    const cols = [0x8a2f2f, 0x2f4a6a, 0xd8c8a0, 0x3a5a40, 0x1f1f24, 0xb06a30, 0xe8e2d4, 0x6a3a6a];
    for (let a = 0; a < len - 0.04; ) {
      const w = 0.025 + r() * 0.03;
      const h = 0.19 + r() * 0.1;
      const col = cols[Math.floor(r() * cols.length)]!;
      const p = -len / 2 + a + w / 2;
      if (axis === 'z') v.box(x, y + h / 2, z + p, 0.17, h, w - 0.004, col, nc);
      else v.box(x + p, y + h / 2, z, w - 0.004, h, 0.17, col, nc);
      a += w;
      if (r() < 0.06) a += 0.12;
    }
  };
  /** A sofa facing −Z in its own frame. */
  const sofa = (x: number, y: number, z: number, yaw: number, w: number, colour: number, seats: number, chaise = false) => {
    for (const s of [b, v]) s.pushFrame(x, y, z, yaw);
    v.box(0, 0.07, 0, w - 0.2, 0.08, 0.7, BLACK, nc);
    soft(v, 0, 0.25, 0, w, 0.26, 0.92, colour, 0.06);
    const sw = (w - 0.44) / seats;
    for (let i = 0; i < seats; i++) {
      const sx = -w / 2 + 0.22 + sw * (i + 0.5);
      soft(v, sx, 0.45, -0.08, sw - 0.02, 0.19, 0.76, colour, 0.07);
      soft(v, sx, 0.72, 0.27, sw - 0.03, 0.46, 0.2, colour, 0.09, { pitch: -10 });
    }
    for (const s of [-1, 1]) soft(v, s * (w / 2 - 0.1), 0.44, 0, 0.22, 0.42, 0.92, colour, 0.08);
    soft(v, 0, 0.55, 0.4, w - 0.1, 0.55, 0.16, colour, 0.07);
    b.collider(0, 0.24, -0.04, w, 0.48, 0.84);
    b.collider(0, 0.5, 0.36, w, 0.8, 0.22);
    if (chaise) {
      soft(v, w / 2 - 0.5, 0.25, -0.85, 1.0, 0.26, 0.95, colour, 0.06);
      soft(v, w / 2 - 0.5, 0.45, -0.88, 0.96, 0.19, 0.9, colour, 0.07);
      b.collider(w / 2 - 0.5, 0.24, -0.88, 1, 0.48, 0.9);
    }
    for (const s of [b, v]) s.popFrame();
  };
  const cushion = (x: number, y: number, z: number, colour: number, yaw: number, pitch = -16) => soft(v, x, y, z, 0.42, 0.4, 0.15, colour, 0.07, { yaw, pitch });
  const pot = (x: number, y: number, z: number, r: number, h: number, colour: number, leaf: number, tall: number) => {
    cone(v, x, y, z, r * 0.75, r, h, colour, 16);
    cone(v, x, y + h - 0.02, z, r * 0.9, r * 0.9, 0.015, 0x3b2c20, 14);
    v.cylinder(x, y + h, z, 0.018, tall * 0.5, 0x6b543c, nc);
    for (let k = 0; k < 11; k++) {
      const a = k * 2.4;
      const hh = tall * (0.45 + ((k * 37) % 11) / 20);
      put(v, new CylinderGeometry(0.004, 0.012, hh * 0.8, 4), x + Math.cos(a) * 0.05, y + h + hh * 0.4, z + Math.sin(a) * 0.05, 0x4a6a34, { yaw: -a * 57.3, roll: 14 });
      soft(v, x + Math.cos(a) * (0.08 + hh * 0.22), y + h + hh * 0.85, z + Math.sin(a) * (0.08 + hh * 0.22), 0.3, 0.02, 0.17, leaf, 0.01, { yaw: -a * 57.3, roll: -32 });
    }
    if (h > 0.3) solid(x, y, z, r * 1.7, h, r * 1.7);
  };
  const stool = (x: number, y: number, z: number, h: number, seat: number) => {
    cone(v, x, y + 0.02, z, 0.2, 0.19, 0.02, BLACK, 18);
    v.cylinder(x, y + 0.03, z, 0.025, h - 0.08, BLACK, nc);
    ring(v, x, y + h * 0.36, z, 0.14, 0.012, BRASS, { pitch: 90 }, 20);
    put(v, new CylinderGeometry(0.19, 0.17, 0.08, 20), x, y + h - 0.02, z, seat);
  };

  drawPictures(v, l, pics);
  hall();
  living();
  kitchen();
  games();
  garage();
  bedroom();
  music();
  bathroom();

  function hall(): void {
    // Console with a bowl of keys and a lamp, a round mirror, coats, shoes, a runner.
    soft(v, 0.62, G + 0.8, 1.7, 0.36, 0.05, 1.5, WALNUT, 0.02);
    for (const z of [1.02, 2.38]) v.box(0.62, G + 0.4, z, 0.3, 0.78, 0.04, BLACK, nc);
    soft(v, 0.62, G + 0.35, 1.7, 0.32, 0.03, 1.36, WALNUT, 0.01);
    solid(0.62, G, 1.7, 0.36, 0.82, 1.5);
    cone(v, 0.6, G + 0.83, 1.95, 0.07, 0.13, 0.05, BRASS, 18);
    cone(v, 0.62, G + 0.83, 1.2, 0.08, 0.05, 0.22, 0x2b8a9c, 14);
    cone(l, 0.62, G + 1.06, 1.2, 0.15, 0.1, 0.2, 0xffe6b8, 18);
    ring(v, 0.86, G + 1.7, 1.7, 0.42, 0.025, BRASS, { yaw: 90 }, 36);
    put(v, new CylinderGeometry(0.41, 0.41, 0.012, 36), 0.868, G + 1.7, 1.7, 0xc4d4dc, { roll: 90 });
    for (const [z, c] of [[1.45, 0x2a2c30], [1.75, 0xe9e5dc], [2.05, 0xa02828]] as const) for (const s of [-0.055, 0.055]) soft(v, 0.62, G + 0.42, z + s, 0.28, 0.1, 0.09, c, 0.04);
    v.box(-1.3, G + 0.026, -0.2, 1.1, 0.014, 4.2, 0x3a3f4a, nc);
    v.box(-1.3, G + 0.03, -0.2, 0.9, 0.014, 4.0, 0x515a6a, nc);
    for (let z = -2; z < 1.8; z += 0.4) v.box(-1.3, G + 0.034, z, 0.9, 0.014, 0.05, PINK, nc);
    // Oak slats up the wall between the hall and the living room, right through both floors, with a line of light behind.
    for (let z = -3.7; z < -1.8; z += 0.13) v.box(0.875, 4.0, z, 0.03, 7.1, 0.075, OAK, { collide: false, jitter: 0.07 });
    l.box(0.885, 4.0, -1.74, 0.012, 7.1, 0.03, GLOW, nc);
    for (let z = 0.4; z < 2.8; z += 0.13) v.box(-3.815, G + 1.35 - Math.max(0, (1.9 - z) * 0.55), z, 0.02, 2.5 - Math.max(0, (1.9 - z) * 1.1), 0.075, OAK, { collide: false, jitter: 0.07 });
    // Hooks by the garage door.
    v.box(-5.06, G + 1.75, -2.15, 0.03, 0.12, 0.5, WALNUT, nc);
    for (const [z, c] of [[-2.3, 0x2f4a36], [-2.02, 0x1f1f24]] as const) soft(v, -4.98, G + 1.32, z, 0.14, 0.85, 0.26, c, 0.05);
    pot(0.45, G, -3.3, 0.2, 0.42, 0xe9e5dc, 0x3f7a3a, 1.3);
    // A cluster of pendants down the double height.
    ([[-1.9, 5.0], [-1.45, 4.35], [-1.0, 5.35], [-2.3, 4.55], [-0.6, 4.75]] as const).forEach(([x, y], i) => {
      const z = -2.75 + (i % 3) * 0.32;
      v.box(x, (7.62 + y) / 2, z, 0.012, 7.62 - y, 0.012, BLACK, nc);
      ball(l, x, y - 0.1, z, 0.13 + (i % 2) * 0.04, WARM);
      cone(v, x, y, z, 0.05, 0.03, 0.07, BRASS, 12);
    });
    for (const x of [-2.6, -0.6]) for (const z of [0.2, 2.2]) down(x, C - 0.02, z);
    // Landing: a plant, and a sideboard with the drone trophy.
    v.box(0.62, F + 0.45, -0.95, 0.4, 0.86, 1.0, WALNUT, nc);
    b.collider(0.62, F + 0.45, -0.95, 0.4, 0.9, 1.0);
    cone(v, 0.62, F + 0.88, -0.95, 0.1, 0.05, 0.12, BLACK, 14);
    v.cylinder(0.62, F + 1.0, -0.95, 0.012, 0.18, BRASS, nc);
    v.box(0.62, F + 1.19, -0.95, 0.07, 0.03, 0.16, BRASS, nc);
    for (const a of [45, 135]) v.box(0.62, F + 1.19, -0.95, 0.44, 0.014, 0.03, BRASS, { collide: false, yawDeg: a });
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) ring(v, 0.62 + dx * 0.15, F + 1.21, -0.95 + dz * 0.15, 0.085, 0.008, BRASS, { pitch: 90 }, 18);
    pot(0.5, F, 4.05, 0.17, 0.36, 0x2b2d31, 0x4a8a44, 1.1);
    for (const x of [-4.4, -2, 0.2]) down(x, 7.63, 3.7);
  }

  function living(): void {
    // Dark media wall on the right-hand side: a huge telly over a long low unit, with a fire under it.
    const X = 9.94;
    v.box(X - 0.1, G + 1.45, 0.8 - 1.9, 0.18, 2.96, 3.6, 0x25282d, nc);
    b.collider(X - 0.1, G + 1.45, -1.1, 0.2, 2.9, 3.6);
    for (let z = -2.86; z < 0.7; z += 0.2) if (z > -2.5 && z < 0.2) void 0; else v.box(X - 0.21, G + 1.45, z, 0.03, 2.9, 0.07, OAK, nc);
    v.box(X - 0.215, G + 1.85, -1.1, 0.05, 1.32, 2.3, 0x0b0c0e, nc);
    v.box(X - 0.215, G + 0.72, -1.1, 0.03, 0.34, 1.9, 0x08080a, nc);
    for (let k = 0; k < 15; k++) l.box(X - 0.24, G + 0.63 + ((k * 7) % 5) * 0.012, -1.96 + k * 0.122, 0.012, 0.12 + ((k * 5) % 4) * 0.035, 0.05, k % 3 ? 0xffa030 : 0xff6a1a, { collide: false, rollDeg: 0, pitchDeg: ((k * 13) % 9) * 3 - 12 });
    soft(v, X - 0.42, G + 0.24, -1.1, 0.44, 0.34, 3.5, WALNUT, 0.02);
    solid(X - 0.42, G, -1.1, 0.44, 0.42, 3.5);
    for (const z of [-2.0, -1.1, -0.2]) v.box(X - 0.645, G + 0.24, z, 0.006, 0.3, 0.012, BLACK, nc);
    v.box(X - 0.45, G + 0.44, -2.5, 0.28, 0.06, 0.36, BLACK, nc); // console and pads
    for (const z of [0.2, 0.42]) soft(v, X - 0.5, G + 0.45, z, 0.1, 0.05, 0.15, z > 0.3 ? PINK : 0xe8e8e8, 0.02);
    for (const z of [-3.15, 0.95]) {
      soft(v, X - 0.35, G + 0.62, z, 0.3, 1.2, 0.26, BLACK, 0.03);
      for (const [y, r] of [[0.35, 0.09], [0.62, 0.09], [0.92, 0.045]] as const) put(v, new CylinderGeometry(r, r, 0.012, 18), X - 0.505, G + y, z, 0x4a4e55, { roll: 90 });
      solid(X - 0.35, G, z, 0.3, 1.2, 0.26);
    }
    rug(5.9, G, -1.1, 3.6, 3.9, 0xc8bfae, 0x8a7f70);
    for (let i = 0; i < 6; i++) v.box(4.6 + i * 0.52, G + 0.036, -1.1 + Math.sin(i * 2.1) * 0.5, 0.05, 0.008, 2.4, i % 2 ? 0x34383f : PINK, nc);
    sofa(3.7, G, -1.0, 90, 3.3, 0x4a5a6a, 3);
    sofa(6.4, G, 2.0, 0, 2.2, 0x4a5a6a, 2);
    cushion(3.75, G + 0.75, -2.1, PINK, 75);
    cushion(3.72, G + 0.75, 0.05, 0xf2c230, 105);
    cushion(5.7, G + 0.75, 2.02, 0xe9e5dc, 10);
    cushion(7.1, G + 0.75, 2.02, PINK, -12);
    soft(v, 3.42, G + 0.72, -1.05, 0.95, 0.03, 0.7, 0xe0d2b8, 0.01); // a throw over the back
    // An egg of a chair by the window, and a floor lamp arching over.
    put(v, new CylinderGeometry(0.46, 0.34, 0.5, 22), 8.35, G + 0.42, -3.95, 0xd98a3a);
    put(v, new CylinderGeometry(0.4, 0.4, 0.1, 22), 8.35, G + 0.62, -3.95, 0xe8a04a);
    soft(v, 8.62, G + 0.82, -4.05, 0.2, 0.62, 0.8, 0xd98a3a, 0.09, { roll: -8 });
    cone(v, 8.35, G, -3.95, 0.24, 0.05, 0.18, STEEL, 20);
    solid(8.35, G, -3.95, 0.85, 0.65, 0.8);
    cone(v, 2.9, G + 0.02, -3.6, 0.2, 0.18, 0.04, BLACK, 20);
    v.cylinder(2.9, G, -3.6, 0.018, 2.0, BRASS, nc);
    v.box(3.35, G + 2.1, -3.35, 1.05, 0.022, 0.022, BRASS, { collide: false, yawDeg: -28, rollDeg: 12 });
    put(v, new CylinderGeometry(0.1, 0.24, 0.2, 20), 3.8, G + 2.08, -3.1, BRASS);
    ball(l, 3.8, G + 2.0, -3.1, 0.1, WARM);
    // Coffee table: two rounds, magazines, mugs, a drone half in bits.
    for (const [x, z, r, h, c] of [[5.6, -1.35, 0.55, 0.36, WALNUT], [6.15, -0.65, 0.4, 0.27, 0xe9e5dc]] as const) {
      put(v, new CylinderGeometry(r, r, 0.05, 28), x, G + h, z, c);
      v.cylinder(x, G + 0.03, z, 0.05, h - 0.04, BLACK, nc);
      put(v, new CylinderGeometry(r * 0.6, r * 0.6, 0.02, 24), x, G + 0.05, z, BLACK);
    }
    solid(5.75, G, -1.1, 0.95, 0.36, 1.1);
    v.box(5.45, G + 0.4, -1.6, 0.21, 0.02, 0.28, 0xd84a3a, { collide: false, yawDeg: 20 });
    v.box(5.47, G + 0.42, -1.58, 0.21, 0.015, 0.28, 0xf2efe8, { collide: false, yawDeg: 8 });
    cone(v, 5.85, G + 0.385, -1.45, 0.035, 0.042, 0.09, 0x2b8a9c, 12);
    cone(v, 6.2, G + 0.295, -0.55, 0.035, 0.042, 0.09, PINK, 12);
    v.box(5.65, G + 0.41, -1.1, 0.05, 0.025, 0.14, 0x2a2c30, nc);
    for (const a of [45, 135]) v.box(5.65, G + 0.405, -1.1, 0.3, 0.008, 0.02, 0x2a2c30, { collide: false, yawDeg: a });
    // Shelves either side of the opening to the hall.
    for (const z of [-3.6, 1.85]) {
      const len = 1.5;
      for (const y of [0.4, 0.95, 1.5, 2.05]) {
        v.box(1.26, G + y, z, 0.28, 0.035, len, WALNUT, nc);
        for (const s of [-1, 1]) v.box(1.13, G + y - 0.05, z + s * 0.6, 0.02, 0.08, 0.04, BLACK, nc);
      }
      books(1.24, G + 0.42, z - 0.25, 0.9, Math.round(z * 10) + 90);
      books(1.24, G + 1.52, z + 0.15, 1.0, Math.round(z * 10) + 91);
      cone(v, 1.26, G + 0.97, z - 0.45, 0.07, 0.04, 0.24, 0x2b8a9c, 12);
      ball(v, 1.26, G + 1.06, z - 0.1, 0.09, BRASS);
      v.box(1.26, G + 1.07, z + 0.35, 0.03, 0.2, 0.16, BLACK, nc);
      shrub(v, 1.26, G + 2.2, z - 0.4, 0.13, 0x4a8a44, 0.8);
      ring(v, 1.26, G + 2.2, z + 0.25, 0.11, 0.02, PINK, { yaw: 90 }, 20);
      b.collider(1.26, G + 1.2, z, 0.3, 2.0, len);
    }
    pot(9.4, G, 2.35, 0.24, 0.48, 0x2b2d31, 0x3f7a3a, 1.5);
    curtain('x', -4.68, 1.35, 1.95, G + 0.03, C - 0.12, 0xb8a890);
    curtain('x', -4.68, 9.35, 9.85, G + 0.03, C - 0.12, 0xb8a890);
    pole('x', -4.66, 1.2, 9.95, C - 0.1);
    for (const x of [2.6, 5, 7.6]) for (const z of [-3.6, 1.2]) down(x, C - 0.02, z);
    ring(v, 5.7, C - 0.55, -1.0, 0.62, 0.02, BRASS, { pitch: 90 }, 40);
    for (let k = 0; k < 10; k++) ball(l, 5.7 + Math.cos((k / 10) * 6.283) * 0.62, C - 0.55, -1.0 + Math.sin((k / 10) * 6.283) * 0.62, 0.05, WARM);
    for (const a of [0, 2.09, 4.19]) v.box(5.7 + Math.cos(a) * 0.31, C - 0.28, -1.0 + Math.sin(a) * 0.31, 0.01, 0.8, 0.01, BLACK, { collide: false, rollDeg: Math.cos(a) * 48, pitchDeg: -Math.sin(a) * 48 });
  }

  function kitchen(): void {
    const SAGE = 0x71856b;
    const TOP = 0xf0ede6;
    // Units along the right-hand and back walls.
    const units = (x: number, z: number, sx: number, sz: number, face: 'x' | 'z', dir: number, step = 0.6) => {
      v.box(x, G + 0.06, z, sx - 0.08, 0.1, sz - 0.08, BLACK, nc);
      v.box(x, G + 0.48, z, sx, 0.76, sz, SAGE, nc);
      const len = face === 'x' ? sz : sx;
      const n = Math.round(len / step);
      for (let i = 0; i < n; i++) {
        const a = -len / 2 + ((i + 0.5) * len) / n;
        const w = len / n - 0.012;
        if (face === 'x') {
          v.box(x + dir * (sx / 2 + 0.008), G + 0.48, z + a, 0.016, 0.74, w, new_(SAGE, i), nc);
          v.box(x + dir * (sx / 2 + 0.03), G + 0.76, z + a, 0.02, 0.018, 0.22, BRASS, nc);
        } else {
          v.box(x + a, G + 0.48, z + dir * (sz / 2 + 0.008), w, 0.74, 0.016, new_(SAGE, i), nc);
          v.box(x + a, G + 0.76, z + dir * (sz / 2 + 0.03), 0.22, 0.018, 0.02, BRASS, nc);
        }
      }
      soft(v, x + (face === 'x' ? dir * 0.02 : 0), G + 0.885, z + (face === 'z' ? dir * 0.02 : 0), sx + (face === 'x' ? 0.04 : 0), 0.04, sz + (face === 'z' ? 0.04 : 0), TOP, 0.01);
      b.collider(x, G + 0.45, z, sx, 0.9, sz);
    };
    const new_ = (c: number, i: number) => (i % 2 ? c : c + 0x020302);
    units(9.66, 6.0, 0.6, 5.0, 'x', -1);
    units(7.0, 8.95, 4.7, 0.6, 'z', -1);
    v.box(9.66, G + 0.48, 8.88, 0.6, 0.8, 0.75, SAGE, nc);
    soft(v, 9.66, G + 0.885, 8.9, 0.64, 0.04, 0.72, TOP, 0.01);
    b.collider(9.66, G + 0.45, 8.9, 0.6, 0.9, 0.72);
    // Tall run: double fridge, two ovens.
    soft(v, 9.6, G + 1.05, 3.55, 0.72, 2.06, 0.85, 0xb4b9bf, 0.02);
    v.box(9.236, G + 1.05, 3.55, 0.006, 2.0, 0.012, 0x5a5e64, nc);
    for (const s of [-0.06, 0.06]) v.box(9.21, G + 1.15, 3.55 + s, 0.03, 0.9, 0.022, STEEL, nc);
    v.box(9.234, G + 1.25, 3.33, 0.008, 0.3, 0.2, 0x0c0e12, nc);
    b.collider(9.6, G + 1.05, 3.55, 0.74, 2.1, 0.86);
    // Hob, extractor, wall cupboards, tiled splashback.
    v.box(9.62, G + 0.91, 6.0, 0.46, 0.012, 0.78, 0x0b0c0e, nc);
    for (const [dx, dz] of [[-0.1, -0.2], [0.12, -0.2], [-0.1, 0.2], [0.12, 0.2]] as const) ring(v, 9.62 + dx, G + 0.918, 6.0 + dz, 0.07, 0.004, 0x6a2a20, { pitch: 90 }, 18);
    v.box(9.352, G + 0.46, 6.0, 0.02, 0.58, 0.58, 0x101215, nc);
    v.box(9.33, G + 0.68, 6.0, 0.03, 0.025, 0.5, STEEL, nc);
    cone(v, 9.6, G + 0.92, 6.2, 0.11, 0.11, 0.13, 0xb8462c, 18);
    cone(v, 9.6, G + 0.92, 5.8, 0.1, 0.12, 0.05, 0x24262a, 18);
    v.box(9.5, G + 0.95, 5.55, 0.22, 0.02, 0.025, BLACK, { collide: false, yawDeg: 20 });
    // Sink under the back window, tap, kettle, toaster, knives, fruit.
    v.box(7.0, G + 0.908, 8.93, 0.62, 0.012, 0.4, 0x7a8086, nc);
    v.box(7.0, G + 0.9, 8.93, 0.54, 0.012, 0.32, 0x3a3e44, nc);
    v.cylinder(7.0, G + 0.9, 9.17, 0.016, 0.3, BRASS, nc);
    ring(v, 7.0, G + 1.2, 9.08, 0.09, 0.014, BRASS, { yaw: 90 }, 18);
    cone(v, 5.2, G + 0.905, 8.95, 0.09, 0.07, 0.2, PINK, 16);
    soft(v, 5.6, G + 0.99, 8.98, 0.3, 0.18, 0.18, 0xd8dade, 0.04);
    v.box(8.5, G + 1.0, 9.0, 0.12, 0.2, 0.18, WALNUT, nc);
    for (let k = 0; k < 4; k++) v.box(8.46 + k * 0.027, G + 1.14, 8.97, 0.014, 0.09, 0.022, BLACK, nc);
    cone(v, 9.6, G + 0.905, 4.6, 0.09, 0.09, 0.26, 0xe9e5dc, 16);
    for (let k = 0; k < 4; k++) v.box(9.58 + (k % 2) * 0.05, G + 1.22, 4.57 + k * 0.022, 0.014, 0.24, 0.03, [WALNUT, STEEL, OAK, BLACK][k]!, { collide: false, rollDeg: k * 5 - 8 });
    soft(v, 9.64, G + 1.04, 7.9, 0.42, 0.27, 0.5, 0x24262a, 0.02); // microwave
    v.box(9.425, G + 1.04, 7.84, 0.01, 0.2, 0.34, 0x0b0c0e, nc);
    // Island with a waterfall top, a wine shelf and four stools.
    v.box(5.4, G + 0.45, 6.15, 3.0, 0.84, 0.95, 0x2f3a36, nc);
    soft(v, 5.4, G + 0.92, 6.15, 3.3, 0.06, 1.15, TOP, 0.015);
    for (const x of [3.79, 7.01]) v.box(x, G + 0.46, 6.15, 0.05, 0.88, 1.12, TOP, nc);
    b.collider(5.4, G + 0.47, 6.15, 3.3, 0.94, 1.15);
    for (let k = 0; k < 6; k++) put(v, new CylinderGeometry(0.05, 0.05, 0.02, 12), 4.1 + k * 0.16, G + 0.55 + (k % 2) * 0.16, 6.64, 0x3a1a20, { pitch: 90 });
    for (const x of [4.35, 5.05, 5.75, 6.45]) stool(x, G, 5.25, 0.74, x === 5.05 ? PINK : 0x3a3f46);
    cone(v, 5.5, G + 0.95, 6.2, 0.09, 0.2, 0.08, OAK, 20);
    for (const [dx, dz, c] of [[0, 0, 0xd8402c], [0.09, 0.03, 0x7aa83a], [-0.08, 0.05, 0xf0a020], [0.01, -0.09, 0xf0a020], [-0.03, 0.09, 0xd8402c]] as const) ball(v, 5.5 + dx, G + 1.04, 6.2 + dz, 0.05, c);
    v.box(4.5, G + 0.965, 6.3, 0.42, 0.022, 0.28, OAK, { collide: false, yawDeg: 12 });
    soft(v, 4.45, G + 1.02, 6.3, 0.24, 0.1, 0.12, 0xc8904a, 0.04, { yaw: 12 });
    for (const x of [4.3, 5.4, 6.5]) pendant(x, C - 0.02, 6.15, 2.35, 0.19, x === 5.4 ? PINK : 0x2b2d31);
    // Dining: a long oak table, a bench and mismatched chairs, by the glass doors.
    soft(v, -0.7, G + 0.74, 6.3, 1.0, 0.06, 2.5, OAK, 0.02);
    for (const z of [5.35, 7.25]) for (const x of [-1.05, -0.35]) v.box(x, G + 0.36, z, 0.07, 0.72, 0.07, BLACK, nc);
    b.collider(-0.7, G + 0.38, 6.3, 0.95, 0.76, 2.45);
    soft(v, -1.55, G + 0.44, 6.3, 0.36, 0.06, 2.1, OAK, 0.02);
    for (const z of [5.5, 7.1]) v.box(-1.55, G + 0.21, z, 0.3, 0.42, 0.05, BLACK, nc);
    b.collider(-1.55, G + 0.23, 6.3, 0.36, 0.46, 2.1);
    for (const [z, c] of [[5.55, 0xe9e5dc], [6.3, PINK], [7.05, 0xe9e5dc]] as const) {
      soft(v, 0.12, G + 0.45, z, 0.44, 0.05, 0.44, c, 0.02);
      soft(v, 0.31, G + 0.72, z, 0.045, 0.42, 0.42, c, 0.02, { roll: -8 });
      for (const dx of [-0.17, 0.17]) for (const dz of [-0.17, 0.17]) v.box(0.12 + dx, G + 0.21, z + dz, 0.028, 0.42, 0.028, OAK, nc);
    }
    for (const [x, z] of [[-1.0, 5.55], [-1.0, 6.4], [-0.42, 5.55], [-0.42, 7.05]] as const) {
      put(v, new CylinderGeometry(0.13, 0.1, 0.015, 20), x, G + 0.78, z, WHITE);
      put(v, new CylinderGeometry(0.03, 0.025, 0.1, 10), x + 0.1, G + 0.82, z - 0.18, 0xc8dce4);
    }
    cone(v, -0.7, G + 0.77, 6.35, 0.06, 0.09, 0.2, 0x2b8a9c, 14);
    for (let k = 0; k < 7; k++) ball(v, -0.7 + Math.cos(k * 2.4) * 0.09, G + 1.06 + (k % 3) * 0.05, 6.35 + Math.sin(k * 2.4) * 0.09, 0.05, [PINK, 0xf2c230, 0xffffff][k % 3]!);
    for (const z of [5.7, 6.9]) pendant(-0.7, C - 0.02, z, 2.3, 0.24, BRASS);
    // A dresser with plates, and the cat's bowl nobody has filled.
    v.box(-3.0, G + 0.45, 7.9, 0.45, 0.88, 1.7, WALNUT, nc);
    b.collider(-3.0, G + 0.45, 7.9, 0.45, 0.9, 1.7);
    for (const z of [7.48, 8.32]) v.box(-2.77, G + 0.45, z, 0.012, 0.78, 0.78, 0x6b4a32, nc);
    for (const y of [1.35, 1.75]) v.box(-3.14, G + y, 7.9, 0.2, 0.03, 1.6, WALNUT, nc);
    for (const y of [1.48, 1.88]) for (let k = 0; k < 5; k++) put(v, new CylinderGeometry(0.11, 0.11, 0.015, 18), -3.18, G + y, 7.3 + k * 0.3, k % 2 ? 0x2b8a9c : WHITE, { roll: 80 });
    pot(-2.9, G, 3.6, 0.2, 0.42, 0xe9e5dc, 0x3f7a3a, 1.4);
    for (const x of [-2.2, 1.8, 8.4]) for (const z of [4.1, 8.3]) down(x, C - 0.02, z);
    curtain('x', 9.18, 3.42, 3.9, G + 0.03, C - 0.12, 0xd8d0be);
    curtain('x', 9.18, -2.75, -2.25, G + 0.03, C - 0.12, 0xd8d0be);
    pole('x', 9.16, -2.85, 4.0, C - 0.1);
  }

  function games(): void {
    // Pool table with pink baize.
    const [x, z] = [-7.2, 6.4];
    soft(v, x, G + 0.72, z, 2.6, 0.2, 1.45, WALNUT, 0.05);
    v.box(x, G + 0.815, z, 2.3, 0.012, 1.15, 0xc2399f, nc);
    for (const s of [-1, 1]) {
      v.box(x, G + 0.84, z + s * 0.61, 2.34, 0.05, 0.09, 0xa82e8a, nc);
      v.box(x + s * 1.18, G + 0.84, z, 0.09, 0.05, 1.18, 0xa82e8a, nc);
    }
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) put(v, new CylinderGeometry(0.065, 0.065, 0.02, 14), x + sx * 1.14, G + 0.86, z + sz * 0.57, 0x08080a);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cone(v, x + sx * 1.02, G, z + sz * 0.5, 0.08, 0.13, 0.64, WALNUT, 14);
    b.collider(x, G + 0.42, z, 2.6, 0.84, 1.45);
    const cols = [0xf2c230, 0x2a4fc8, 0xc8281e, 0x5a2a8a, 0xe86a20, 0x1f7a3a, 0x7a1a1a, 0x111111, 0xf2c230, 0x2a4fc8];
    let n = 0;
    for (let r = 0; r < 4; r++) for (let k = 0; k <= r; k++) ball(v, x + 0.55 + r * 0.056, G + 0.85, z + (k - r / 2) * 0.062, 0.03, cols[n++]!);
    ball(v, x - 0.7, G + 0.85, z + 0.1, 0.03, 0xffffff);
    put(v, new CylinderGeometry(0.008, 0.014, 1.45, 8), x - 0.75, G + 0.9, z - 0.35, 0xd8a868, { roll: 88, yaw: 25 });
    v.box(x, C - 0.7, z, 1.7, 0.09, 0.34, BLACK, nc);
    l.box(x, C - 0.75, z, 1.6, 0.012, 0.26, 0xfff6e0, nc);
    for (const s of [-0.6, 0.6]) v.box(x + s, C - 0.35, z, 0.012, 0.66, 0.012, BLACK, nc);
    // Bar in the corner with a lit back shelf, taps and stools.
    v.box(-5.2, G + 0.52, 4.15, 2.4, 1.04, 0.5, 0x20262b, nc);
    for (let k = 0; k < 12; k++) v.box(-6.3 + k * 0.2, G + 0.52, 4.41, 0.13, 0.94, 0.03, OAK, nc);
    soft(v, -5.2, G + 1.07, 4.18, 2.55, 0.06, 0.64, 0x2a211b, 0.02);
    b.collider(-5.2, G + 0.55, 4.15, 2.45, 1.1, 0.55);
    l.box(-5.2, G + 1.02, 4.44, 2.4, 0.02, 0.02, GLOW, nc);
    for (const dx of [-0.12, 0, 0.12]) {
      v.cylinder(-5.2 + dx, G + 1.1, 4.15, 0.018, 0.3, BRASS, nc);
      soft(v, -5.2 + dx, G + 1.46, 4.17, 0.045, 0.16, 0.03, [PINK, 0xf2c230, 0x2b8a9c][Math.round(dx * 8) + 1]!, 0.01);
    }
    for (const xx of [-6.0, -5.2, -4.4]) stool(xx, G, 4.85, 0.8, 0x7a2a2a);
    for (const y of [1.35, 1.8, 2.25]) {
      v.box(-5.0, G + y, 3.22, 2.6, 0.03, 0.2, BLACK, nc);
      l.box(-5.0, G + y + 0.02, 3.14, 2.6, 0.012, 0.012, GLOW, nc);
      for (let k = 0; k < 15; k++) {
        const c = [0x2f5d2a, 0x8a4a1a, 0xc8dce4, 0x7a1f2a, 0xd8a840, 0x2a5a8a][(k * 5 + Math.round(y * 10)) % 6]!;
        const bx = -6.15 + k * 0.165;
        put(v, new CylinderGeometry(0.036, 0.038, 0.19, 9), bx, G + y + 0.11, 3.24, c);
        put(v, new CylinderGeometry(0.014, 0.022, 0.1, 7), bx, G + y + 0.25, 3.24, c);
      }
    }
    // Arcade cabinets, a dartboard, cue rack, a lounge corner by the glass.
    for (const [zz, c] of [[4.0, 0x2a4fc8], [4.75, PINK], [5.5, 0xf2a020]] as const) {
      const ax = -11.6;
      soft(v, ax, G + 0.5, zz, 0.66, 1.0, 0.62, BLACK, 0.02);
      v.box(ax - 0.06, G + 1.35, zz, 0.5, 0.75, 0.62, BLACK, nc);
      soft(v, ax + 0.02, G + 1.82, zz, 0.62, 0.22, 0.64, BLACK, 0.03);
      for (const s of [-1, 1]) v.box(ax, G + 0.95, zz + s * 0.315, 0.66, 1.88, 0.02, c, nc);
      v.box(ax + 0.24, G + 1.0, zz, 0.3, 0.05, 0.6, 0x2a2c30, { collide: false, rollDeg: -10 });
      v.cylinder(ax + 0.26, G + 1.03, zz - 0.14, 0.01, 0.09, 0xd0d0d0, nc);
      ball(v, ax + 0.26, G + 1.14, zz - 0.14, 0.026, 0xc8281e);
      for (let k = 0; k < 4; k++) put(v, new CylinderGeometry(0.018, 0.018, 0.02, 10), ax + 0.25 + (k % 2) * 0.06, G + 1.035, zz + 0.05 + Math.floor(k / 2) * 0.07, [0xf2c230, 0x2ac84a, PINK, 0xffffff][k]!);
      l.box(ax + 0.335, G + 1.82, zz, 0.012, 0.15, 0.56, c, nc);
      b.collider(ax, G + 0.97, zz, 0.68, 1.94, 0.64);
    }
    put(v, new CylinderGeometry(0.23, 0.23, 0.03, 28), -3.53, G + 1.73, 7.6, 0x17181a, { roll: 90 });
    for (const [r, c] of [[0.17, 0xc8281e], [0.155, 0xe9e0c4], [0.1, 0x1f7a3a], [0.088, 0x17181a], [0.02, 0xc8281e]] as const) put(v, new CylinderGeometry(r, r, 0.034 + (0.2 - r) * 0.05, 24), -3.535, G + 1.73, 7.6, c, { roll: 90 });
    v.box(-3.54, G + 1.3, 8.7, 0.04, 1.5, 0.6, WALNUT, nc);
    for (let k = 0; k < 4; k++) put(v, new CylinderGeometry(0.008, 0.015, 1.4, 7), -3.6, G + 1.28, 8.5 + k * 0.13, k % 2 ? 0xd8a868 : 0x8a4a2a);
    sofa(-11.35, G, 8.2, 90, 1.9, 0x8a3a6a, 2);
    rug(-9.5, G, 8.4, 2.0, 1.4, 0x2a2f3a, PINK);
    put(v, new CylinderGeometry(0.34, 0.34, 0.04, 24), -10.0, G + 0.42, 8.3, 0x22262c);
    v.cylinder(-10.0, G, 8.3, 0.03, 0.42, BRASS, nc);
    solid(-10.0, G, 8.3, 0.55, 0.42, 0.55);
    for (const xx of [-10.5, -4.6]) for (const zz of [5.0, 8.2]) down(xx, C - 0.02, zz);
    curtain('x', 9.18, -11.1, -10.65, G + 0.03, C - 0.12, 0x5a2450);
    curtain('x', 9.18, -6.15, -5.7, G + 0.03, C - 0.12, 0x5a2450);
    pole('x', 9.16, -11.3, -5.5, C - 0.1);
  }

  function garage(): void {
    const Y = 0.26;
    // Bench along the left wall with a vice, tool board, red chest, tyres, shelves of bits.
    soft(v, -11.6, Y + 0.88, 0.6, 0.62, 0.07, 2.6, OAK, 0.01);
    for (const z of [-0.6, 0.6, 1.8]) v.box(-11.6, Y + 0.43, z, 0.5, 0.84, 0.06, 0x3a3d42, nc);
    v.box(-11.6, Y + 0.25, 0.6, 0.5, 0.04, 2.4, 0x5a5e64, nc);
    b.collider(-11.62, Y + 0.46, 0.6, 0.6, 0.92, 2.6);
    v.box(-11.94, Y + 1.65, 0.6, 0.03, 1.1, 2.5, 0x2b2e33, nc);
    const rr = mulberry32(8);
    for (let k = 0; k < 16; k++) {
      const [z, y] = [-0.5 + (k % 8) * 0.31, Y + 1.4 + Math.floor(k / 8) * 0.45];
      const h = 0.16 + rr() * 0.16;
      v.box(-11.91, y, z, 0.02, h, 0.022, STEEL, nc);
      v.box(-11.9, y - h / 2 + 0.04, z, 0.03, 0.1, 0.035, [0xc8281e, 0xf2c230, BLACK][k % 3]!, nc);
      if (k % 3 === 0) v.box(-11.91, y + h / 2, z, 0.022, 0.035, 0.09, STEEL, nc);
    }
    soft(v, -11.5, Y + 0.98, 1.6, 0.14, 0.14, 0.22, 0x2a4f8a, 0.02);
    v.box(-11.55, Y + 0.93, 0.2, 0.3, 0.04, 0.24, 0x2a2c30, nc);
    for (const a of [45, 135]) v.box(-11.55, Y + 0.97, 0.2, 0.3, 0.012, 0.024, 0x1a1c20, { collide: false, yawDeg: a });
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) ring(v, -11.55 + dx * 0.105, Y + 0.985, 0.2 + dz * 0.105, 0.06, 0.004, PINK, { pitch: 90 }, 14);
    soft(v, -11.62, Y + 0.5, 2.5, 0.52, 0.98, 0.72, 0xb0201c, 0.02);
    for (let k = 0; k < 6; k++) {
      v.box(-11.355, Y + 0.16 + k * 0.145, 2.5, 0.012, 0.125, 0.66, 0xc02a24, nc);
      v.box(-11.34, Y + 0.2 + k * 0.145, 2.5, 0.02, 0.014, 0.5, STEEL, nc);
    }
    b.collider(-11.62, Y + 0.5, 2.5, 0.52, 1, 0.72);
    for (let k = 0; k < 4; k++) ring(v, -5.75, Y + 0.12 + k * 0.23, -0.9, 0.23, 0.105, 0x141518, { pitch: 90 }, 26);
    b.collider(-5.75, Y + 0.45, -0.9, 0.66, 0.9, 0.66);
    for (const y of [0.4, 1.0, 1.6]) v.box(-5.6, Y + y, 1.4, 0.45, 0.04, 2.2, STEEL, nc);
    for (const z of [0.35, 2.45]) for (const dx of [-0.2, 0.2]) v.box(-5.6 + dx, Y + 1.0, z, 0.03, 2.0, 0.03, STEEL, nc);
    b.collider(-5.6, Y + 1.0, 1.4, 0.45, 2.0, 2.2);
    for (let k = 0; k < 11; k++) {
      const [y, z] = [[0.42, 1.02, 1.62][k % 3]!, 0.6 + Math.floor(k / 3) * 0.52];
      const c = [0x2a4f8a, 0xf2c230, 0x3a3d42, 0xc8281e, 0xe9e5dc][k % 5]!;
      if (k % 2) soft(v, -5.6, Y + y + 0.13, z, 0.34, 0.24, 0.4, c, 0.02);
      else for (const dz of [-0.09, 0.09]) cone(v, -5.6, Y + y, z + dz, 0.075, 0.075, 0.2, c, 14);
    }
    // A pink racing stripe along the wall, strip lights, a pushbike on hooks.
    v.box(-11.945, Y + 2.5, -0.7, 0.012, 0.12, 7.1, PINK, nc);
    v.box(-5.33, Y + 2.72, -0.7, 0.012, 0.12, 7.1, PINK, nc);
    for (const x of [-10.2, -7.4]) for (const z of [-0.2, 1.9]) {
      v.box(x, C - 0.05, z, 0.18, 0.06, 1.5, WHITE, nc);
      l.box(x, C - 0.085, z, 0.12, 0.02, 1.44, 0xffffff, nc);
    }
    v.box(-11.94, Y + 1.7, -2.6, 0.03, 0.9, 1.7, 0xe0dcd2, nc);
    for (const z of [-3.05, -2.05]) ring(v, -11.85, Y + 1.62, z, 0.32, 0.018, BLACK, { yaw: 90 }, 28);
    v.box(-11.85, Y + 1.88, -2.5, 0.03, 0.03, 0.62, PINK, nc);
    v.box(-11.85, Y + 1.72, -2.7, 0.03, 0.03, 0.5, PINK, { collide: false, pitchDeg: 40 });
    v.box(-11.85, Y + 1.73, -2.35, 0.03, 0.03, 0.48, PINK, { collide: false, pitchDeg: -50 });
    v.box(-11.85, Y + 1.99, -2.86, 0.07, 0.03, 0.2, BLACK, nc);
    v.box(-11.85, Y + 2.02, -2.15, 0.3, 0.025, 0.03, BLACK, nc);
  }

  function bedroom(): void {
    // A low walnut bed against the dark wall, with a padded headboard and lights behind it.
    const [x, z] = [8.9, 0.9 - 1.4];
    soft(v, x - 0.05, F + 0.2, z, 2.5, 0.22, 2.4, WALNUT, 0.03);
    soft(v, x, F + 0.42, z, 2.15, 0.28, 2.0, WHITE, 0.09);
    soft(v, x - 0.35, F + 0.5, z, 1.5, 0.2, 2.1, 0x2c3656, 0.08);
    soft(v, x - 0.75, F + 0.59, z, 0.55, 0.08, 2.14, PINK, 0.03);
    for (const dz of [-0.5, 0.5]) {
      soft(v, x + 0.78, F + 0.66, z + dz, 0.46, 0.2, 0.78, 0xffffff, 0.09, { roll: 16 });
      soft(v, x + 0.55, F + 0.68, z + dz, 0.36, 0.17, 0.6, 0x5a6a9a, 0.08, { roll: 24 });
    }
    for (let k = 0; k < 8; k++) soft(v, 10.3, F + 0.95, z - 1.4 + k * 0.4, 0.12, 1.15, 0.38, 0x3a4468, 0.05);
    l.box(10.355, F + 1.56, z, 0.02, 0.03, 3.1, GLOW, nc);
    b.collider(x, F + 0.28, z, 2.5, 0.56, 2.4);
    for (const s of [-1, 1]) {
      soft(v, 10.05, F + 0.3, z + s * 1.55, 0.44, 0.4, 0.5, WALNUT, 0.02);
      b.collider(10.05, F + 0.26, z + s * 1.55, 0.44, 0.52, 0.5);
      cone(v, 10.05, F + 0.5, z + s * 1.55, 0.06, 0.03, 0.18, BRASS, 14);
      cone(l, 10.05, F + 0.7, z + s * 1.55, 0.13, 0.09, 0.18, 0xffe0b0, 18);
    }
    v.box(9.95, F + 0.51, z - 1.68, 0.14, 0.03, 0.2, 0x8a2f2f, { collide: false, yawDeg: 14 });
    rug(7.6, F, z, 3.4, 3.4, 0xb8b0c4, 0x6a6480);
    // Wardrobes along the back, one door ajar on a rail of tracksuits.
    v.box(7.7, F + 1.2, 2.45, 5.1, 2.36, 0.6, 0x3a3542, nc);
    for (let k = 0; k < 8; k++) if (k !== 3) {
      v.box(5.48 + k * 0.635, F + 1.2, 2.14, 0.62, 2.3, 0.025, k === 2 || k === 5 ? 0x9fb2bc : 0x453f4e, nc);
      v.box(5.48 + k * 0.635 + (k % 2 ? -0.26 : 0.26), F + 1.2, 2.115, 0.02, 0.5, 0.02, BRASS, nc);
    }
    v.box(7.385, F + 1.2, 2.143, 0.6, 2.28, 0.01, 0x17141c, nc);
    for (let k = 0; k < 7; k++) soft(v, 7.14 + k * 0.08, F + 1.45, 2.12, 0.05, 0.85, 0.05, [PINK, 0x1f1f24, 0x2a4f8a, 0xe9e5dc, 0x1f1f24, 0xa02828, 0x3a5a40][k]!, 0.02);
    b.collider(7.7, F + 1.2, 2.45, 5.1, 2.4, 0.62);
    // A desk with a laptop and goggles, a mirror, a chair with yesterday's clothes on it.
    soft(v, 1.55, F + 0.74, -1.4, 0.7, 0.05, 1.7, OAK, 0.01);
    for (const zz of [-2.15, -0.65]) v.box(1.55, F + 0.36, zz, 0.6, 0.72, 0.04, BLACK, nc);
    b.collider(1.52, F + 0.38, -1.4, 0.68, 0.76, 1.7);
    v.box(1.62, F + 0.775, -1.5, 0.24, 0.015, 0.34, 0x8a8e94, nc);
    v.box(1.46, F + 0.89, -1.5, 0.015, 0.23, 0.34, 0x8a8e94, { collide: false, rollDeg: 12 });
    l.box(1.475, F + 0.89, -1.5, 0.006, 0.2, 0.31, 0x9ad0ff, { collide: false, rollDeg: 12 });
    soft(v, 1.55, F + 0.83, -0.9, 0.14, 0.11, 0.2, BLACK, 0.03);
    v.box(1.62, F + 0.83, -0.9, 0.012, 0.06, 0.16, 0x2a4a5a, nc);
    soft(v, 2.3, F + 0.46, -1.4, 0.5, 0.08, 0.5, 0x3a3f46, 0.03);
    soft(v, 2.54, F + 0.8, -1.4, 0.06, 0.6, 0.48, 0x3a3f46, 0.03, { roll: -8 });
    cone(v, 2.3, F + 0.02, -1.4, 0.26, 0.04, 0.4, BLACK, 5);
    soft(v, 2.52, F + 1.02, -1.35, 0.14, 0.3, 0.44, PINK, 0.05);
    b.collider(2.36, F + 0.4, -1.4, 0.5, 0.8, 0.5);
    v.box(1.12, F + 1.15, 2.1, 0.03, 1.9, 0.7, BRASS, nc);
    v.box(1.14, F + 1.15, 2.1, 0.03, 1.8, 0.62, 0xb8ccd6, nc);
    pot(1.75, F, -4.25, 0.2, 0.4, 0xe9e5dc, 0x3f7a3a, 1.35);
    // Somewhere to sit by the balcony doors: a sofa, a low table, a telescope and a trophy shelf.
    sofa(4.2, F, 0.9, 0, 1.9, 0x5a6a9a, 2);
    cushion(3.8, F + 0.75, 0.92, PINK, 10);
    rug(4.2, F, -0.5, 2.3, 1.7, 0x2c3656, 0xc9a24a);
    put(v, new CylinderGeometry(0.4, 0.4, 0.05, 28), 4.2, F + 0.36, -0.55, WALNUT);
    cone(v, 4.2, F + 0.03, -0.55, 0.22, 0.05, 0.33, BLACK, 18);
    solid(4.2, F, -0.55, 0.65, 0.38, 0.65);
    cone(v, 4.3, F + 0.385, -0.5, 0.035, 0.042, 0.09, 0xf2c230, 12);
    v.box(4.05, F + 0.4, -0.65, 0.21, 0.02, 0.28, 0x2b8a9c, { collide: false, yawDeg: 24 });
    for (const a of [0, 120, 240]) v.box(3.2 + Math.sin((a * Math.PI) / 180) * 0.2, F + 0.55, -3.9 + Math.cos((a * Math.PI) / 180) * 0.2, 0.025, 1.12, 0.025, OAK, { collide: false, yawDeg: -a, pitchDeg: 20 });
    put(v, new CylinderGeometry(0.055, 0.075, 0.95, 16), 3.2, F + 1.25, -3.95, 0xe9e5dc, { pitch: -62 });
    put(v, new CylinderGeometry(0.03, 0.03, 0.2, 12), 3.2, F + 1.0, -3.47, BLACK, { pitch: -62 });
    v.box(3.1, F + 0.86, 2.68, 1.9, 0.04, 0.22, WALNUT, nc);
    for (let k = 0; k < 5; k++) {
      const x3 = 2.35 + k * 0.38;
      const gold = [BRASS, 0xc4c8cc, BRASS, 0xa8683a, BRASS][k]!;
      cone(v, x3, F + 0.88, 2.68, 0.06, 0.045, 0.06, BLACK, 12);
      cone(v, x3, F + 0.94, 2.68, 0.012, 0.012, 0.06, gold, 8);
      cone(v, x3, F + 1.0, 2.68, 0.025, 0.07, 0.12 + (k % 2) * 0.05, gold, 16);
    }
    curtain('x', -4.6, 1.2, 1.7, F + 0.03, 6.5, 0x38415e);
    curtain('x', -4.6, 9.7, 10.3, F + 0.03, 6.5, 0x38415e);
    pole('x', -4.58, 1.15, 10.35, 6.53);
    ball(l, 5.8, F + 2.35, -0.9, 0.26, 0xfff4dc);
    v.box(5.8, F + 2.72, -0.9, 0.012, 0.26, 0.012, BLACK, nc);
    for (const xx of [2.6, 9]) for (const zz of [-3.6, 1.6]) down(xx, 6.63, zz);
  }

  function music(): void {
    // Decks on a black stand under a line of light, speaker stacks, a drum kit, and a wall of banjos.
    const X = -11.25;
    v.box(X, F + 0.46, 6.2, 0.7, 0.92, 2.3, 0x1c1a20, nc);
    for (let k = 0; k < 9; k++) l.box(X + 0.356, F + 0.14 + k * 0.088, 6.2, 0.008, 0.024, 2.1 - Math.abs(k - 4) * 0.32, k % 2 ? GLOW : 0x3de0ff, nc);
    soft(v, X, F + 0.95, 6.2, 0.78, 0.05, 2.4, BLACK, 0.01);
    b.collider(X, F + 0.48, 6.2, 0.76, 0.98, 2.4);
    for (const s of [-1, 1]) {
      v.box(X, F + 1.0, 6.2 + s * 0.62, 0.42, 0.07, 0.46, 0x2a2c30, nc);
      put(v, new CylinderGeometry(0.165, 0.165, 0.02, 28), X, F + 1.045, 6.2 + s * 0.62, 0x0c0c0e);
      put(v, new CylinderGeometry(0.055, 0.055, 0.022, 18), X, F + 1.047, 6.2 + s * 0.62, PINK);
      v.box(X + 0.1, F + 1.075, 6.2 + s * 0.62 - 0.19, 0.24, 0.012, 0.014, STEEL, { collide: false, yawDeg: 20 });
    }
    v.box(X, F + 1.0, 6.2, 0.4, 0.07, 0.34, 0x17181c, nc);
    for (let k = 0; k < 12; k++) put(v, new CylinderGeometry(0.014, 0.014, 0.03, 8), X - 0.13 + (k % 4) * 0.08, F + 1.05, 6.1 + Math.floor(k / 4) * 0.1, [0xd0d0d0, PINK, 0x3de0ff][Math.floor(k / 4)]!);
    for (const z of [4.4, 8.0]) for (const [y, s, r] of [[0.42, 0.84, 0.28], [1.2, 0.7, 0.2]] as const) {
      soft(v, X - 0.1, F + y, z, 0.6, s, 0.72, 0x121216, 0.02);
      put(v, new CylinderGeometry(r, r * 0.55, 0.05, 26), X + 0.205, F + y - 0.04, z, 0x2c2c32, { roll: -90 });
      ring(v, X + 0.215, F + y - 0.04, z, r, 0.018, 0x4a4a52, { yaw: 90 }, 26);
      b.collider(X - 0.1, F + y, z, 0.6, s, 0.72);
    }
    // Drums.
    const [dx, dz] = [-7.3, 8.1];
    put(v, new CylinderGeometry(0.28, 0.28, 0.4, 26), dx, F + 0.29, dz - 0.35, PINK, { pitch: 90 });
    put(v, new CylinderGeometry(0.265, 0.265, 0.41, 26), dx, F + 0.29, dz - 0.35, 0xf2efe8, { pitch: 90 });
    for (const [ox, oy, oz, r, h] of [[-0.2, 0.68, -0.32, 0.15, 0.2], [0.2, 0.68, -0.32, 0.15, 0.2], [0.55, 0.4, 0.05, 0.2, 0.36], [-0.5, 0.56, 0.08, 0.17, 0.13]] as const) {
      put(v, new CylinderGeometry(r, r, h, 22), dx + ox, F + oy, dz + oz, PINK);
      put(v, new CylinderGeometry(r * 0.95, r * 0.95, h + 0.008, 22), dx + ox, F + oy, dz + oz, 0xf2efe8);
      if (oy < 0.6) v.cylinder(dx + ox, F, dz + oz, 0.012, oy, STEEL, nc);
    }
    for (const [ox, oz, y] of [[-0.75, -0.35, 1.05], [0.75, -0.4, 1.15], [-0.85, 0.2, 0.85]] as const) {
      put(v, new CylinderGeometry(0.03, 0.21, 0.02, 26), dx + ox, F + y, dz + oz, BRASS, { pitch: 8 });
      v.cylinder(dx + ox, F, dz + oz, 0.01, y, STEEL, nc);
    }
    put(v, new CylinderGeometry(0.17, 0.17, 0.08, 20), dx, F + 0.48, dz + 0.45, BLACK);
    v.cylinder(dx, F, dz + 0.45, 0.02, 0.45, STEEL, nc);
    b.collider(dx, F + 0.4, dz, 1.5, 0.8, 1.1);
    rug(dx, F, dz, 2.4, 1.9, 0x6a2438, 0xd8b060);
    // Banjos along the wall by the door, from old wood to solid gold.
    ([[4.95, 0x8a5a30, WHITE], [5.55, 0x3a2a20, 0xe9dcc0], [6.15, BRASS, 0xfff4d0], [6.75, PINK, WHITE], [7.35, 0x2a4f8a, 0xe9e5dc]] as const).forEach(([z, body, skin], i) => {
      const x = -5.36;
      const y = F + 1.35 + (i % 2) * 0.14;
      put(v, new CylinderGeometry(0.19, 0.19, 0.07, 26), x, y, z, body, { roll: 90 });
      put(v, new CylinderGeometry(0.165, 0.165, 0.076, 26), x - 0.003, y, z, skin, { roll: 90 });
      ring(v, x - 0.04, y, z, 0.18, 0.012, BRASS, { yaw: 90 }, 26);
      v.box(x - 0.01, y + 0.52, z, 0.03, 0.7, 0.05, 0x3a2618, nc);
      v.box(x - 0.01, y + 0.94, z, 0.03, 0.17, 0.085, body, nc);
      for (const s of [-1, 1]) for (const k of [0, 1]) v.box(x - 0.01, y + 0.9 + k * 0.07, z + s * 0.065, 0.014, 0.018, 0.045, STEEL, nc);
      for (const s of [-1.5, -0.5, 0.5, 1.5]) v.box(x - 0.047, y + 0.36, z + s * 0.012, 0.003, 1.02, 0.003, 0xe8e8e8, nc);
      v.box(x - 0.05, y - 0.06, z, 0.012, 0.015, 0.09, OAK, nc);
      l.box(-5.33, F + 2.66, z, 0.05, 0.02, 0.1, WARM, nc);
    });
    // A mic on a stand, an amp, a stool, vinyl in crates, foam on the wall.
    cone(v, -8.9, F + 0.02, 5.3, 0.15, 0.13, 0.03, BLACK, 18);
    v.cylinder(-8.9, F, 5.3, 0.012, 1.5, STEEL, nc);
    put(v, new CylinderGeometry(0.03, 0.02, 0.16, 12), -8.9, F + 1.56, 5.35, BLACK, { pitch: 60 });
    ball(v, -8.9, F + 1.6, 5.43, 0.035, 0x8a8e94);
    stool(-8.3, F, 5.9, 0.62, 0x7a2a2a);
    soft(v, -5.75, F + 0.32, 8.75, 0.55, 0.6, 0.7, 0x1c1a20, 0.03);
    v.box(-6.03, F + 0.28, 8.75, 0.01, 0.42, 0.6, 0x4a4038, nc);
    b.collider(-5.75, F + 0.32, 8.75, 0.55, 0.62, 0.7);
    for (const z of [8.9]) for (const x of [-9.6, -10.1]) {
      v.box(x, F + 0.2, z, 0.42, 0.36, 0.42, OAK, nc);
      books(x, F + 0.24, z, 0.36, Math.round(x * 10) + 400, 'x');
    }
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) for (let s = 0; s < 3; s++) v.box(-11.93, F + 1.75 + k * 0.32, 3.55 + i * 0.0 + s * 0.1 + i * 1.62, 0.05, 0.3, 0.05, (i + k) % 2 ? 0x2a1c30 : 0x5a3064, nc);
    l.box(-8.6, 6.6, 6.2, 5.0, 0.02, 0.05, GLOW, nc);
    l.box(-8.6, 6.6, 8.6, 5.0, 0.02, 0.05, 0x3de0ff, nc);
    for (const z of [4.2, 7.4]) down(-8.5, 6.63, z);
    curtain('x', 3.34, -11.4, -10.85, F + 0.03, 6.45, 0x2a1c30);
    curtain('x', 3.34, -6.75, -6.2, F + 0.03, 6.45, 0x2a1c30);
  }

  function bathroom(): void {
    // Freestanding bath under the window, walk-in shower, twin basins, loo.
    const [bx, bz] = [-2.0, 8.5];
    put(v, new CylinderGeometry(0.46, 0.36, 0.56, 30).scale(1.9, 1, 1), bx, F + 0.32, bz, 0xffffff);
    put(v, new CylinderGeometry(0.4, 0.4, 0.02, 30).scale(1.92, 1, 1), bx, F + 0.595, bz, 0x9ad0d8);
    put(v, new CylinderGeometry(0.47, 0.46, 0.03, 30).scale(1.9, 1, 1), bx, F + 0.585, bz, 0xffffff);
    for (let k = 0; k < 14; k++) ball(v, bx - 0.45 + ((k * 37) % 50) / 60, F + 0.61, bz - 0.15 + ((k * 23) % 30) / 90, 0.05 + (k % 3) * 0.015, 0xffffff);
    soft(v, bx + 0.4, F + 0.65, bz - 0.05, 0.09, 0.06, 0.12, 0xf2c230, 0.025); // a duck, obviously
    ball(v, bx + 0.43, F + 0.71, bz - 0.05, 0.035, 0xf2c230);
    b.collider(bx, F + 0.31, bz, 1.7, 0.62, 0.86);
    v.cylinder(bx - 1.05, F, bz, 0.018, 0.95, BRASS, nc);
    ring(v, bx - 0.96, F + 0.95, bz, 0.09, 0.014, BRASS, {}, 16);
    // Shower behind glass in the corner.
    v.box(-4.45, F + 0.03, 8.5, 1.25, 0.05, 1.5, 0xe9e7e1, nc);
    v.box(-3.82, F + 1.05, 8.72, 0.02, 2.0, 1.05, 0xb8d4dc, nc);
    v.box(-3.82, F + 2.06, 8.72, 0.03, 0.03, 1.05, BLACK, nc);
    b.collider(-3.82, F + 1.05, 8.72, 0.04, 2.1, 1.05, { seeThrough: true });
    v.box(-5.05, F + 1.35, 8.55, 0.03, 1.3, 0.03, BRASS, nc);
    v.box(-4.85, F + 2.0, 8.55, 0.42, 0.025, 0.025, BRASS, nc);
    put(v, new CylinderGeometry(0.14, 0.14, 0.02, 24), -4.65, F + 1.97, 8.55, BRASS);
    // Vanity on the right-hand wall.
    soft(v, 0.55, F + 0.62, 6.6, 0.5, 0.44, 1.9, WALNUT, 0.02);
    soft(v, 0.54, F + 0.86, 6.6, 0.54, 0.04, 1.96, 0xf0ede6, 0.01);
    b.collider(0.55, F + 0.45, 6.6, 0.52, 0.9, 1.95);
    for (const z of [6.12, 7.08]) {
      cone(v, 0.52, F + 0.88, z, 0.12, 0.19, 0.11, 0xffffff, 24);
      cone(v, 0.52, F + 0.985, z, 0.15, 0.15, 0.006, 0xb8ccd2, 24);
      v.cylinder(0.74, F + 0.88, z, 0.014, 0.26, BRASS, nc);
      v.box(0.66, F + 1.13, z, 0.17, 0.02, 0.022, BRASS, nc);
      ring(l, 0.785, F + 1.62, z, 0.33, 0.014, 0xfff4dc, { yaw: 90 }, 34);
      put(v, new CylinderGeometry(0.32, 0.32, 0.012, 32), 0.79, F + 1.62, z, 0xc4d6de, { roll: 90 });
    }
    cone(v, 0.5, F + 0.88, 6.6, 0.035, 0.035, 0.13, PINK, 12);
    cone(v, 0.5, F + 0.88, 6.72, 0.035, 0.04, 0.09, 0x2b8a9c, 12);
    // Loo, in its own nook by the door; towels; a plant; a mat.
    soft(v, 0.5, F + 0.24, 5.15, 0.5, 0.4, 0.36, 0xffffff, 0.12);
    put(v, new CylinderGeometry(0.19, 0.17, 0.05, 24), 0.33, F + 0.45, 5.15, 0xffffff);
    soft(v, 0.72, F + 0.65, 5.15, 0.16, 0.5, 0.42, 0xffffff, 0.04);
    b.collider(0.5, F + 0.24, 5.15, 0.56, 0.48, 0.4);
    v.box(-4.9, F + 1.3, 5.9, 0.05, 1.2, 0.5, STEEL, nc);
    for (const [y, c] of [[1.62, PINK], [1.1, 0xf3f1ea]] as const) soft(v, -4.86, F + y, 5.9, 0.08, 0.4, 0.46, c, 0.03);
    soft(v, -2.0, F + 0.035, 7.55, 1.0, 0.03, 0.6, 0x6a8a94, 0.014);
    pot(-4.65, F, 5.1, 0.17, 0.34, 0xe9e5dc, 0x4a8a44, 1.0);
    for (const x of [-3.8, -0.9]) for (const z of [5.7, 7.9]) down(x, 6.63, z);
    curtain('x', 9.2, -3.9, -3.62, F + 1.2, 6.45, 0xd8e4e4);
    curtain('x', 9.2, -0.58, -0.3, F + 1.2, 6.45, 0xd8e4e4);
    tuft(v, 0.55, F + 0.88, 7.45, 0.3, 0x5a8a44, 3);
  }
}

/** Screens, posters, prints and plates, all off one sheet. */
function drawPictures(v: StaticBuilder, l: StaticBuilder, pics: Pictures): void {
  void l;
  const banjo = (g: CanvasRenderingContext2D, x: number, y: number, s: number, body: string, skin: string) => {
    g.save();
    g.translate(x, y);
    g.rotate(0.5);
    g.fillStyle = body;
    g.fillRect(-s * 0.07, -s * 1.9, s * 0.14, s * 1.6);
    g.fillRect(-s * 0.13, -s * 2.3, s * 0.26, s * 0.45);
    g.beginPath();
    g.arc(0, 0, s * 0.62, 0, 7);
    g.fill();
    g.fillStyle = skin;
    g.beginPath();
    g.arc(0, 0, s * 0.5, 0, 7);
    g.fill();
    g.strokeStyle = body;
    g.lineWidth = s * 0.02;
    for (const k of [-1.5, -0.5, 0.5, 1.5]) {
      g.beginPath();
      g.moveTo(k * s * 0.035, -s * 1.9);
      g.lineTo(k * s * 0.035, s * 0.2);
      g.stroke();
    }
    g.restore();
  };
  const quad = (g: CanvasRenderingContext2D, x: number, y: number, s: number, col: string) => {
    g.strokeStyle = g.fillStyle = col;
    g.lineWidth = s * 0.08;
    for (const [dx, dy] of [[1, 0.6], [1, -0.6], [-1, 0.6], [-1, -0.6]] as const) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + dx * s, y + dy * s);
      g.stroke();
      g.beginPath();
      g.ellipse(x + dx * s, y + dy * s, s * 0.5, s * 0.3, 0, 0, 7);
      g.lineWidth = s * 0.05;
      g.stroke();
      g.lineWidth = s * 0.08;
    }
    g.fillRect(x - s * 0.2, y - s * 0.3, s * 0.4, s * 0.6);
  };
  // The telly: a drone's-eye view racing down a street at sunset.
  const tv = pics.draw(500, 282, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h * 0.55);
    sky.addColorStop(0, '#2a1a5a');
    sky.addColorStop(0.6, '#d8488a');
    sky.addColorStop(1, '#ffb060');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe0a0';
    g.beginPath();
    g.arc(w / 2, h * 0.47, 26, 0, 7);
    g.fill();
    const r = mulberry32(12);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
      const d = 1 - i / 10;
      const x = w / 2 + s * (30 + (w / 2) * Math.pow(1 - d + 0.02, 1.5) * 1.15);
      const bw = 14 + (1 - d) * 90;
      const bh = 26 + (1 - d) * 190 * (0.7 + r() * 0.5);
      g.fillStyle = `rgb(${30 + i * 5},${20 + i * 4},${52 + i * 6})`;
      g.fillRect(s < 0 ? x - bw : x, h * 0.55 - bh * 0.55, bw, bh);
      g.fillStyle = 'rgba(255,220,140,0.85)';
      for (let k = 0; k < 5; k++) if (r() < 0.6) g.fillRect((s < 0 ? x - bw : x) + bw * 0.2 * k + 2, h * 0.55 - bh * 0.4 + r() * bh * 0.5, 2 + i * 0.6, 3 + i * 0.7);
    }
    g.fillStyle = '#1c1826';
    g.beginPath();
    g.moveTo(w / 2 - 12, h * 0.55);
    g.lineTo(w / 2 + 12, h * 0.55);
    g.lineTo(w * 1.05, h);
    g.lineTo(-w * 0.05, h);
    g.fill();
    g.fillStyle = '#ffd860';
    for (let i = 0; i < 6; i++) g.fillRect(w / 2 - 1 - i * 1.1, h * (0.58 + i * i * 0.013), 2 + i * 2.2, 3 + i * 4);
    g.strokeStyle = '#ff3df2';
    g.lineWidth = 6;
    g.strokeRect(w / 2 - 46, h * 0.34, 92, 72);
    g.strokeStyle = '#40ffb0';
    g.lineWidth = 2;
    g.strokeRect(w / 2 - 22, h * 0.41, 44, 34);
    g.fillStyle = '#fff';
    g.font = 'bold 17px monospace';
    g.fillText('142 KM/H', 16, h - 18);
    g.fillText('ALT 12', w - 88, h - 18);
    g.fillText('LAP 3/3', 16, 28);
    g.fillStyle = '#ff4040';
    g.beginPath();
    g.arc(w - 60, 22, 6, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.fillText('REC', w - 48, 28);
  });
  const G2 = 0.4;
  pics.hang(v, tv, 9.94 - 0.245, G2 + 1.85, -1.1, 2.2, 1.24, -90, { lit: true });
  const screens = (['#3050ff', '#ff3df2', '#ffa020'] as const).map((c, i) => pics.draw(110, 90, (g, w, h) => {
    g.fillStyle = '#06060c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = c;
    const r = mulberry32(40 + i);
    for (let k = 0; k < 24; k++) g.fillRect(8 + (k % 8) * 12, 12 + Math.floor(k / 8) * 11, 8, 6);
    g.fillStyle = '#fff';
    g.fillRect(w * (0.3 + r() * 0.4), h - 16, 12, 6);
    for (let k = 0; k < 5; k++) g.fillRect(r() * w, 48 + r() * 24, 2, 5);
  }));
  screens.forEach((s, i) => pics.hang(v, s, -11.6 + 0.2, G2 + 1.38, 4.0 + i * 0.75, 0.52, 0.42, 90, { lit: true, pitch: 0 }));

  // Prints.
  const card = (cw: number, ch: number, bg: string, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void) => pics.draw(cw, ch, (g, w, h) => {
    g.fillStyle = '#f4f0e6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = bg;
    g.fillRect(10, 10, w - 20, h - 20);
    g.save();
    g.beginPath();
    g.rect(10, 10, w - 20, h - 20);
    g.clip();
    paint(g, w, h);
    g.restore();
  });
  const p1 = card(180, 240, '#ff3df2', (g, w, h) => banjo(g, w * 0.4, h * 0.68, 62, '#1a1024', '#fff4d8'));
  const p2 = card(180, 240, '#f2c230', (g, w, h) => quad(g, w / 2, h / 2, 46, '#17181a'));
  const p3 = card(180, 240, '#2b8a9c', (g, w, h) => {
    g.fillStyle = '#ffd8a0';
    g.beginPath();
    g.arc(w * 0.62, h * 0.36, 34, 0, 7);
    g.fill();
    g.fillStyle = '#123a44';
    for (let i = 0; i < 8; i++) g.fillRect(i * 26, h * (0.5 + ((i * 7) % 5) * 0.05), 22, h);
  });
  const p4 = card(300, 150, '#1c1a26', (g, _w, h) => {
    const cols = ['#ff3df2', '#3de0ff', '#f2c230', '#ff6a40'];
    for (let k = 0; k < 40; k++) {
      g.fillStyle = cols[k % 4]!;
      const a = Math.abs(Math.sin(k * 0.7) * Math.cos(k * 0.23)) * 48 + 5;
      g.fillRect(16 + k * 6.8, h / 2 - a, 4, a * 2);
    }
  });
  const p5 = card(240, 180, '#e8d8c0', (g, w, h) => {
    const cols = ['#d86a4a', '#2f4a6a', '#f2b84a', '#8aa088'];
    [[70, 80, 46], [140, 70, 38], [120, 120, 44], [185, 110, 30]].forEach(([x, y, r], i) => {
      g.fillStyle = cols[i]!;
      g.globalAlpha = 0.9;
      g.beginPath();
      g.arc(x!, y!, r!, 0, 7);
      g.fill();
    });
    void w;
    void h;
  });
  const framed = (pic: ReturnType<Pictures['draw']>, x: number, y: number, z: number, w: number, h: number, yaw: number) => {
    const s = Math.sin((yaw * Math.PI) / 180);
    const c = Math.cos((yaw * Math.PI) / 180);
    const side = Math.abs(s) > 0.5;
    v.box(x, y, z, side ? 0.03 : w + 0.06, h + 0.06, side ? w + 0.06 : 0.03, 0x17181a, nc);
    pics.hang(v, pic, x + s * 0.018, y, z + c * 0.018, w, h, yaw);
  };
  // Living room, over the sofas and by the opening.
  framed(p5, 2.15, G2 + 1.75, 2.86, 1.3, 0.98, 180);
  framed(p3, 8.65, G2 + 1.7, 2.86, 0.7, 0.93, 180);
  // Hall, up the stairs.
  framed(p1, -5.07, G2 + 2.0, -0.6, 0.75, 1.0, 90);
  framed(p2, -5.07, G2 + 2.75, 0.55, 0.75, 1.0, 90);
  framed(p3, -5.07, G2 + 3.55, 1.7, 0.75, 1.0, 90);
  framed(p4, -3.9, 5.75, 4.47, 1.6, 0.8, 180);
  framed(p2, -0.1, 5.5, 4.47, 0.75, 1.0, 180);
  // Kitchen, games, bedroom, music.
  framed(p5, 1.9, G2 + 1.75, 3.14, 1.2, 0.9, 0);
  framed(p2, -10.1, G2 + 1.8, 3.14, 0.75, 1.0, 0);
  framed(p1, -11.2, G2 + 1.8, 3.14, 0.75, 1.0, 0);
  framed(p4, -11.93, G2 + 1.9, 8.55, 1.3, 0.65, 90);
  framed(p1, 1.13, 5.55, -3.1, 0.8, 1.07, 90);
  framed(p4, 1.13, 5.4, -1.4, 1.5, 0.75, 90);
  // A lit sign over the bar.
  const bar = pics.draw(400, 96, (g, w, h) => {
    g.fillStyle = '#0d0f14';
    g.fillRect(0, 0, w, h);
    g.shadowColor = '#ffffff';
    g.shadowBlur = 16;
    g.fillStyle = '#ffffff';
    g.font = 'italic bold 56px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText("Banjo's Bar", w / 2, h / 2 + 2);
  });
  pics.hang(v, bar, -5.0, G2 + 2.72, 3.15, 2.0, 0.48, 0, { lit: true });
}
