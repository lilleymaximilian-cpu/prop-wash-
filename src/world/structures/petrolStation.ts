import { AdditiveBlending, CanvasTexture, CylinderGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type Object3D } from 'three';
import { addBin } from '../bins';
import { StaticBuilder, mulberry32 } from '../builder';
import { makeSign } from '../sign';
import { put } from './park';

/*
 * The petrol station opposite the start: a lit canopy over four pumps, a
 * shop you can walk into, a drive-through car wash and the price board on
 * the corner. Square to the map, the road along its west side (−X).
 */

const nc = { collide: false } as const;
const RED = 0xc4252b;
const WHITE = 0xeceae4;
const GREY = 0x8f9499;
const DARK = 0x25292e;
const ISLES = [-7.2, 0.2];
const CX = -3.5;

export function buildPetrolStation(b: StaticBuilder, glow: StaticBuilder, glass: (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => void): Object3D[] {
  const extra: Object3D[] = [];
  const sign = (text: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, faceDeg: number) => {
    const s = makeSign(text, w, h, bg, fg, false, 'Arial Black, Arial, sans-serif');
    s.position.copy(b.toWorld(x, y, z));
    s.rotation.y = (-faceDeg * Math.PI) / 180;
    extra.push(s);
  };
  canopy(b, glow, sign);
  for (const x of ISLES) {
    b.box(x, 0.13, -0.25, 1.15, 0.24, 12.4, 0xb9b7ae);
    for (const s of [-1, 1]) {
      put(b, new CylinderGeometry(0.575, 0.575, 0.24, 18), x, 0.13, -0.25 + s * 6.2, 0xb9b7ae);
      b.rod(x, 0.75, -0.25 + s * 6.35, 0.055, 1.1, 0xe3b52a);
    }
    for (const z of [-3.6, 3.0]) PUMP_SPOTS.push(b.toWorld(x, 0.25, z));
  }
  shop(b, glow, glass, sign);
  carWash(b, glow, sign);
  board(b, extra);
  paint(b);
  extra.push(spill(b));
  // Air and water, a cage of gas bottles, bagged logs, the tank fillers and a lamp-lit bin by each island.
  b.box(12.6, 0.75, 14, 0.7, 1.5, 0.5, 0x2f6fb4);
  glow.box(12.6, 1.2, 13.74, 0.4, 0.25, 0.02, 0xd8f0ff, nc);
  b.rod(12.6, 0.6, 13.7, 0.2, 0.06, 0x15181b, { ...nc, pitchDeg: 90 });
  for (let i = 0; i < 3; i++) b.cylinder(-11.5 + i * 1.3, 0.05, 13.6, 0.32, 0.06, 0x5c6166, nc);
  for (const x of ISLES) addBin(b, x, 0.16, -0.3, 'litter', 0x2a2d31, RED);
  return extra;
}

function canopy(b: StaticBuilder, glow: StaticBuilder, sign: (t: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, f: number) => void): void {
  const [hx, hz, y] = [7.6, 7.4, 5.1];
  b.box(CX, y + 0.45, 0, hx * 2, 0.9, hz * 2, WHITE);
  // The fascia: a red band round it with a thin lit line underneath.
  for (const s of [-1, 1]) {
    b.box(CX + s * (hx + 0.05), y + 0.5, 0, 0.14, 0.94, hz * 2 + 0.24, RED, nc);
    b.box(CX, y + 0.5, s * (hz + 0.05), hx * 2 + 0.24, 0.94, 0.14, RED, nc);
    glow.box(CX + s * (hx + 0.13), y + 0.1, 0, 0.03, 0.07, hz * 2 + 0.3, 0xfff4e0, nc);
    glow.box(CX, y + 0.1, s * (hz + 0.13), hx * 2 + 0.3, 0.07, 0.03, 0xfff4e0, nc);
  }
  glow.box(CX, y + 0.005, 0, hx * 2 - 0.1, 0.02, hz * 2 - 0.1, 0xa9aaa6, nc);
  // Underside: panel joints and rows of lights.
  for (let i = -3; i <= 3; i++) b.box(CX + i * 2.1, y - 0.01, 0, 0.04, 0.02, hz * 2 - 0.2, 0xb9bbb8, nc);
  for (const x of [-5.3, -1.8, 1.8, 5.3]) for (const z of [-5, 0, 5]) {
    b.box(CX + x, y - 0.03, z, 1.0, 0.05, 1.0, 0xc9ccca, nc);
    glow.box(CX + x, y - 0.06, z, 0.84, 0.02, 0.84, 0xfffaf0, nc);
  }
  // Four legs, on the islands.
  for (const x of ISLES) for (const z of [-5.7, 5.2]) {
    b.box(x, y / 2, z, 0.42, y, 0.42, WHITE);
    b.box(x, 0.75, z, 0.5, 1.2, 0.5, RED, nc);
  }
  sign('SHIFTERS FUEL', 5.6, 0.74, '#c4252b', '#ffffff', CX - hx - 0.14, y + 0.52, 0, 90);
  sign('SHIFTERS FUEL', 5.6, 0.74, '#c4252b', '#ffffff', CX, y + 0.52, -hz - 0.14, 180);
  sign('SHIFTERS FUEL', 5.6, 0.74, '#c4252b', '#ffffff', CX, y + 0.52, hz + 0.14, 0);
}

/** Where the pumps stand (they're drawn on their own: see pumps.ts), filled in as the station's built. */
export const PUMP_SPOTS: Vector3[] = [];

/** A pump, its lit screens, and what's left of one that's gone up. */
export function pumpModels(): { body: Mesh; glow: Mesh; burnt: Mesh } {
  const [b, glow, burnt] = [new StaticBuilder(null, 5), new StaticBuilder(null, 6), new StaticBuilder(null, 7)];
  b.levelPlot = glow.levelPlot = burnt.levelPlot = true;
  pump(b, glow);
  // The plinth, a split and buckled shell, bent pipes and a scatter of bits, all black.
  const rand = mulberry32(13);
  burnt.box(0, 0.05, 0, 1.13, 0.02, 2.6, 0x1b1a18, nc);
  burnt.box(0, 0.16, 0, 0.66, 0.32, 1.09, 0x201d1a, nc);
  burnt.box(-0.2, 0.55, -0.1, 0.05, 0.75, 0.9, 0x2a2420, { ...nc, rollDeg: 14, yawDeg: 8 });
  burnt.box(0.24, 0.42, 0.15, 0.05, 0.5, 0.7, 0x35291f, { ...nc, rollDeg: -24, yawDeg: -12 });
  burnt.box(0.05, 0.42, 0.5, 0.5, 0.42, 0.05, 0x1f1c19, { ...nc, pitchDeg: 18 });
  for (let i = 0; i < 4; i++) burnt.rod(-0.15 + i * 0.1, 0.55, -0.3 + i * 0.18, 0.022, 0.6, 0x3a2a20, { ...nc, rollDeg: (rand() - 0.5) * 70, pitchDeg: (rand() - 0.5) * 60 });
  for (let i = 0; i < 9; i++) burnt.box((rand() - 0.5) * 1.0, 0.08, (rand() - 0.5) * 2.4, 0.08 + rand() * 0.2, 0.04, 0.06 + rand() * 0.2, i % 3 ? 0x23201d : 0x4a3626, { ...nc, yawDeg: rand() * 90, rollDeg: rand() * 20 });
  return { body: b.build(), glow: glow.build(), burnt: burnt.build() };
}

function pump(b: StaticBuilder, glow: StaticBuilder): void {
  b.box(0, 0.95, 0, 0.62, 1.9, 1.05, WHITE);
  b.box(0, 0.2, 0, 0.66, 0.4, 1.09, DARK, nc);
  b.box(0, 1.98, 0, 0.7, 0.16, 1.13, RED, nc);
  for (const s of [-1, 1]) {
    const f = s * 0.32;
    b.box(f, 1.5, 0, 0.03, 0.52, 0.86, DARK, nc);
    glow.box(f + s * 0.02, 1.6, -0.1, 0.01, 0.2, 0.52, 0xbfe8c8, nc);
    glow.box(f + s * 0.02, 1.36, -0.1, 0.01, 0.1, 0.52, 0xe8e2b0, nc);
    b.box(f + s * 0.01, 1.48, 0.32, 0.03, 0.3, 0.14, 0x3b4148, nc);
    // Two hoses each side: green for petrol, black for diesel, each looping down to its nozzle.
    [[-0.3, 0x2e8b45], [0.3, 0x17191c]].forEach(([oz, c]) => {
      b.box(f + s * 0.04, 0.98, oz!, 0.09, 0.32, 0.12, c!, nc);
      b.rod(f + s * 0.1, 1.06, oz!, 0.022, 0.22, 0x9aa0a6, { ...nc, rollDeg: s * 40 });
      const pts: [number, number][] = [[0.06, 0.85], [0.16, 0.5], [0.2, 0.3], [0.12, 0.16], [0.03, 0.3], [0.02, 1.7]];
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i]!;
        const [cx, cy] = pts[i + 1]!;
        b.rod(f + (s * (ax + cx)) / 2, (ay + cy) / 2, oz! + 0.07 * Math.sign(oz!), 0.018, Math.hypot(cx - ax, cy - ay) + 0.02, 0x17191c, { ...nc, rollDeg: (-Math.atan2(s * (cx - ax), cy - ay) * 180) / Math.PI });
      }
    });
  }
}

function shop(b: StaticBuilder, glow: StaticBuilder, glass: (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => void, sign: (t: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, f: number) => void): void {
  // Front face at x0, looking west over the pumps.
  const [x0, x1, z0, z1, H] = [7.4, 13.8, -6.2, 6.6, 3.3];
  const mid = (z0 + z1) / 2;
  b.box((x0 + x1) / 2, 0.06, mid, x1 - x0 + 0.1, 0.14, z1 - z0 + 0.1, 0xa8a69e); // floor
  b.box((x0 + x1) / 2 - 0.05, 0.14, mid, x1 - x0 - 0.5, 0.02, z1 - z0 - 0.5, 0xd8d6cf, nc);
  for (let i = 0; i < 6; i++) b.box(x0 + 0.8 + i, 0.153, mid, 0.02, 0.01, z1 - z0 - 0.5, 0xb4b2aa, nc);
  for (let i = 0; i < 12; i++) b.box((x0 + x1) / 2, 0.153, z0 + 0.8 + i, x1 - x0 - 0.5, 0.01, 0.02, 0xb4b2aa, nc);
  // Walls: the front is mostly glass with a doorway; brick below the back windows.
  b.wall('x', z0 + 0.12, x0, x1, 0, H, 0.24, 0x9b9e9f);
  b.wall('x', z1 - 0.12, x0, x1, 0, H, 0.24, 0x9b9e9f);
  b.wall('z', x1 - 0.12, z0, z1, 0, H, 0.24, 0x9b9e9f);
  const panes: [number, number][] = [[z0 + 0.3, -3.1], [-3.0, 0], [1.9, 4.1], [4.2, z1 - 0.3]];
  b.wall('z', x0 + 0.12, z0, z1, 0, H, 0.24, WHITE, [...panes.map(([a0, a1]) => ({ a0, a1, b0: 0.45, b1: 2.7 })), { a0: 0.15, a1: 1.75, b0: 0.13, b1: 2.55 }]);
  for (const [a, c] of panes) {
    glass(x0 + 0.12, 1.575, (a + c) / 2, 0.03, 2.25, c - a);
    for (const y of [0.47, 2.68]) b.box(x0 + 0.02, y, (a + c) / 2, 0.08, 0.07, c - a, DARK, nc);
    for (const e of [a, c]) b.box(x0 + 0.02, 1.57, e, 0.08, 2.25, 0.07, DARK, nc);
  }
  b.box(x0 + 0.02, 2.58, 0.95, 0.1, 0.08, 1.7, DARK, nc);
  // Sliding doors stood open.
  for (const z of [0.1, 1.8]) glass(x0 + 0.27, 1.3, z, 0.03, 2.3, 0.35);
  // Fascia, flat roof with its edge, plant on top.
  b.box((x0 + x1) / 2, H + 0.12, mid, x1 - x0 + 0.5, 0.26, z1 - z0 + 0.5, 0x6d7276);
  b.box(x0 - 0.18, H - 0.15, mid, 0.12, 0.78, z1 - z0 + 0.5, RED, nc);
  glow.box(x0 - 0.25, H - 0.58, mid, 0.03, 0.06, z1 - z0 + 0.5, 0xfff4e0, nc);
  sign('PIT STOP', 3.6, 0.62, '#c4252b', '#ffffff', x0 - 0.26, H - 0.14, mid, 90);
  b.box(11.5, H + 0.75, -2.6, 1.6, 1.0, 1.3, 0xa3a8ac);
  b.rod(11.5, H + 1.28, -2.6, 0.45, 0.08, 0x3a3f44, nc);
  b.box(10.4, H + 0.55, 3.2, 1.0, 0.6, 2.2, GREY);

  // Inside: lit ceiling panels, the till, a wall of fridges, three runs of shelves, coffee and hot food.
  glow.box((x0 + x1) / 2, H - 0.06, mid, x1 - x0 - 0.4, 0.05, z1 - z0 - 0.4, 0xb4b2ac, nc);
  for (const z of [-4, -0.4, 3.6]) for (const x of [9.2, 11.8]) glow.box(x, H - 0.1, z, 1.2, 0.03, 0.6, 0xffffff, nc);
  // Cream walls with a red stripe, lit by the panels overhead; offers and a menu board on them.
  const lining = (x: number, z: number, sx: number, sz: number) => {
    glow.box(x, 1.66, z, sx, 3.0, sz, 0xbdb39c, nc);
    b.box(x, 2.55, z, sx + 0.02, 0.22, sz + 0.02, RED, nc);
  };
  lining((x0 + x1) / 2, z0 + 0.255, x1 - x0 - 0.5, 0.02);
  lining((x0 + x1) / 2, z1 - 0.255, x1 - x0 - 0.5, 0.02);
  lining(x1 - 0.255, mid, 0.02, z1 - z0 - 0.5);
  sign('HOT DRINKS', 1.7, 0.4, '#2a1d17', '#ffd76a', 8.7, 2.1, z1 - 0.29, 180);
  sign('SNACKS', 1.5, 0.36, '#1f5a3a', '#ffffff', 9.3, 2.1, z0 + 0.29, 0);
  sign('COLD DRINKS', 2.4, 0.36, '#2c5fa8', '#ffffff', x1 - 0.72, 2.5, -2.9, 90);
  sign('PAY HERE', 1.3, 0.34, '#ffd76a', '#23262a', 9.83, 0.68, 4.3, 90);
  // A rack of crisps by the door side and a chest freezer in the middle of the floor.
  b.box(11.1, 0.5, 0.9, 1.7, 0.75, 0.8, 0xdfe6ea);
  glow.box(11.1, 0.89, 0.9, 1.5, 0.02, 0.62, 0x9fd0f0, nc);
  b.box(11.1, 0.6, 0.49, 1.6, 0.3, 0.02, 0x2c5fa8, nc);
  const rand = mulberry32(5150);
  const tones = [0xc8382c, 0xe7b12b, 0x2f7f49, 0x2c5fa8, 0xe8e4d8, 0xd97b2a, 0x6b3f8f, 0x49a7b8];
  const stock = (x: number, y: number, z: number, along: 'x' | 'z', len: number, face: number) => {
    for (let p = -len / 2 + 0.1; p < len / 2 - 0.08; p += 0.21) {
      const h = 0.18 + rand() * 0.12;
      const c = tones[Math.floor(rand() * tones.length)]!;
      if (along === 'x') b.box(x + p, y + h / 2, z + face, 0.17, h, 0.13, c, nc);
      else b.box(x + face, y + h / 2, z + p, 0.13, h, 0.17, c, nc);
    }
  };
  for (const z of [-4.1, -2.0]) {
    b.box(10.3, 0.85, z, 2.9, 1.4, 0.12, 0xc9b28a);
    for (const y of [0.3, 0.75, 1.2]) {
      b.box(10.3, y, z, 2.9, 0.04, 0.75, 0xe0cfa8, nc);
      for (const s of [-0.25, 0.25]) stock(10.3, y + 0.02, z, 'x', 2.9, s);
    }
    b.collider(10.3, 0.8, z, 2.9, 1.5, 0.75);
  }
  // Fridges along the back, their light on the bottles.
  for (let i = 0; i < 5; i++) {
    const z = -5.2 + i * 1.12;
    b.box(13.2, 1.2, z, 0.7, 2.1, 1.08, 0xe4e6e6);
    glow.box(12.86, 1.25, z, 0.02, 1.75, 0.94, 0xbfd6dc, nc);
    for (const y of [0.45, 0.9, 1.35, 1.8]) for (let k = 0; k < 6; k++) b.cylinder(12.8, y, z - 0.38 + k * 0.15, 0.045, 0.28, tones[Math.floor(rand() * tones.length)]!, nc);
    b.box(12.72, 1.2, z + 0.42, 0.04, 0.6, 0.04, DARK, nc);
  }
  // The counter, across the north end by the door, tills and a rack behind it.
  b.box(10.2, 0.6, 4.3, 0.7, 0.95, 3.0, RED);
  b.box(10.2, 1.1, 4.3, 0.82, 0.05, 3.1, 0x3a3f44, nc);
  for (const z of [3.7, 5.0]) {
    b.box(10.25, 1.27, z, 0.3, 0.28, 0.36, DARK, nc);
    glow.box(10.42, 1.32, z, 0.02, 0.18, 0.28, 0x9fd0f0, nc);
  }
  b.box(13.3, 1.4, 4.3, 0.35, 2.4, 3.6, 0x4a4f55);
  for (const y of [0.9, 1.35, 1.8, 2.2]) stock(13.05, y, 4.3, 'z', 3.4, 0);
  b.box(8.3, 0.95, 6.05, 1.1, 1.6, 0.5, 0x2a1d17); // coffee machine
  glow.box(8.3, 1.35, 5.79, 0.7, 0.4, 0.02, 0xe8b56a, nc);
  // Out front: firewood nets, flowers in buckets, gas bottles in a cage and a cash machine.
  for (let i = 0; i < 6; i++) b.box(x0 - 0.45, 0.2 + (i % 2) * 0.32, -5.4 + Math.floor(i / 2) * 0.55, 0.55, 0.3, 0.48, i % 2 ? 0xb98a55 : 0xa87a48, nc);
  b.collider(x0 - 0.45, 0.3, -4.85, 0.55, 0.65, 1.6);
  for (let i = 0; i < 4; i++) {
    b.cylinder(x0 - 0.45, 0, 2.5 + i * 0.42, 0.15, 0.34, 0x2b3036, nc);
    for (let k = 0; k < 5; k++) b.box(x0 - 0.45 + (rand() - 0.5) * 0.2, 0.5 + rand() * 0.12, 2.5 + i * 0.42 + (rand() - 0.5) * 0.2, 0.09, 0.09, 0.09, [0xe67fae, 0xf0c03a, 0xd8433c, 0xf3efe2][(i + k) % 4]!, nc);
  }
  for (let i = 0; i < 4; i++) for (const y of [0.05, 0.85]) b.cylinder(x0 - 0.5, y, 4.6 + i * 0.42, 0.16, 0.6, i % 2 ? 0xd8a12b : 0x2c5fa8, nc);
  for (const y of [0.02, 0.78, 1.6]) b.box(x0 - 0.5, y, 5.25, 0.62, 0.04, 1.95, 0x9aa0a6, nc);
  for (let i = 0; i < 13; i++) b.box(x0 - 0.8, 0.8, 4.3 + i * 0.158, 0.02, 1.6, 0.02, 0x9aa0a6, nc);
  b.collider(x0 - 0.5, 0.8, 5.25, 0.65, 1.6, 1.95);
}

function carWash(b: StaticBuilder, glow: StaticBuilder, sign: (t: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, f: number) => void): void {
  // A drive-through bay across the back of the plot, in from the road.
  b.pushFrame(4, 0, -11.2);
  const L = 9;
  for (const s of [-1, 1]) {
    b.box(0, 0.45, s * 2.35, L, 0.9, 0.3, WHITE);
    b.box(0, 3.35, s * 2.35, L, 0.5, 0.3, RED);
    for (let i = 0; i <= 6; i++) b.box(-L / 2 + (L * i) / 6, 1.9, s * 2.35, 0.16, 2.9, 0.32, WHITE, i % 6 ? nc : {});
    b.collider(0, 2, s * 2.35, L, 2.4, 0.06, { seeThrough: true });
    // Brushes stood either side, striped blue and red.
    for (const x of [-1.8, 1.6]) {
      for (let k = 0; k < 6; k++) b.cylinder(x, 0.35 + k * 0.38, s * 1.6, 0.46, 0.36, k % 2 ? 0x2c5fa8 : 0x3f7fd0, nc);
      b.cylinder(x, 0.1, s * 1.6, 0.05, 3.1, GREY, nc);
    }
  }
  b.box(0, 3.62, 0, L + 0.3, 0.16, 5.2, 0x6d7276);
  glow.box(0, 3.53, 0, L, 0.02, 4.4, 0x8f979b, nc);
  for (let k = 0; k < 11; k++) b.rod(-0.1, 2.75, -1.75 + k * 0.35, 0.4, 0.33, k % 2 ? RED : 0xd9584a, { ...nc, pitchDeg: 90 });
  for (const x of [-3, 3]) glow.box(x, 3.5, 0, 0.2, 0.05, 3.6, 0xeaf6ff, nc);
  b.box(0, 0.07, 0, L, 0.06, 1.0, 0x4a4f55, nc); // drain
  for (let i = 0; i < 28; i++) b.box(-L / 2 + 0.16 + i * 0.322, 0.105, 0, 0.05, 0.02, 0.96, 0x23262a, nc);
  sign('CAR WASH', 3.0, 0.5, '#c4252b', '#ffffff', -L / 2 - 0.02, 3.36, 0, 90);
  b.box(-L / 2 - 0.02, 3.36, 0, 0.14, 0.62, 5.0, RED, nc);
  sign('CAR WASH', 3.0, 0.5, '#c4252b', '#ffffff', -L / 2 - 0.11, 3.36, 0, 90);
  b.box(-L / 2 - 1.6, 0.75, -2.3, 0.4, 1.5, 0.4, DARK);
  glow.box(-L / 2 - 1.81, 1.15, -2.3, 0.02, 0.3, 0.26, 0x9fe0a8, nc);
  b.popFrame();
}

/** The price board on the corner. */
function board(b: StaticBuilder, extra: Object3D[]): void {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 640;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = '#c4252b';
  g.fillRect(0, 0, 256, 640);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.font = '900 46px Arial Black, Arial, sans-serif';
  g.fillText('SHIFTERS', 128, 74, 230);
  g.font = 'bold 40px Arial, sans-serif';
  g.fillText('FUEL', 128, 120);
  [['UNLEADED', '139.9', '#2e8b45'], ['DIESEL', '146.9', '#17191c'], ['SUPER', '154.9', '#2c5fa8']].forEach(([n, p, c], i) => {
    const y = 160 + i * 150;
    g.fillStyle = c!;
    g.fillRect(16, y, 224, 134);
    g.fillStyle = '#ffffff';
    g.font = 'bold 30px Arial, sans-serif';
    g.fillText(n!, 128, y + 38);
    g.fillStyle = '#ffd76a';
    g.font = 'bold 74px Arial, sans-serif';
    g.fillText(p!, 128, y + 112);
  });
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  const mat = new MeshBasicMaterial({ map: tex, toneMapped: false });
  b.pushFrame(-12.9, 0, 13.2);
  b.box(0, 0.2, 0, 2.6, 0.4, 0.7, 0xa8a69e);
  b.box(0, 3.4, 0, 2.3, 6.0, 0.36, DARK);
  for (const s of [1, -1]) {
    const m = new Mesh(new PlaneGeometry(2.2, 5.5), mat);
    m.position.copy(b.toWorld(0, 3.5, 0));
    // Faces up and down the road.
    m.position.z += s * 0.19;
    if (s < 0) m.rotation.y = Math.PI;
    extra.push(m);
  }
  b.popFrame();
}

/** The canopy's light on the forecourt at night. */
function spill(b: StaticBuilder): Mesh {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  const px = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    // Even under the canopy, fading off past its edge.
    const out = Math.hypot(Math.max(0, Math.abs(x - 63.5) - 34), Math.max(0, Math.abs(y - 63.5) - 34)) / 29;
    const v = Math.max(0, 1 - out) ** 2 * 255;
    px.data.set([v, v * 0.94, v * 0.82, 255], (y * 128 + x) * 4);
  }
  g.putImageData(px, 0, 0);
  const mat = new MeshBasicMaterial({ map: new CanvasTexture(cv), transparent: true, blending: AdditiveBlending, depthWrite: false, opacity: 0.17 });
  const m = new Mesh(new PlaneGeometry(27, 27).rotateX(-Math.PI / 2), mat);
  m.position.copy(b.toWorld(CX, 0.1, 0));
  m.updateMatrixWorld(true);
  m.visible = false;
  m.userData.night = (on: boolean) => (m.visible = on);
  return m;
}

/** Lines and arrows on the forecourt, and parking bays by the shop. */
function paint(b: StaticBuilder): void {
  const y = 0.085;
  const line = (x: number, z: number, sx: number, sz: number, c = 0xdcdad2, yawDeg = 0) => b.box(x, y, z, sx, 0.012, sz, c, { ...nc, yawDeg });
  for (let i = 0; i <= 3; i++) line(-1 + i * 2.9, 11.6, 0.1, 5);
  line(3.35, 14.1, 8.8, 0.1);
  for (const x of [-3.5, -10.6]) for (const z of [-6, 6.2]) {
    line(x, z, 0.14, 1.6);
    line(x - 0.25, z - 0.7, 0.14, 0.8, 0xdcdad2, -45);
    line(x + 0.25, z - 0.7, 0.14, 0.8, 0xdcdad2, 45);
  }
  // Kerbed bed along the road between the way in and the way out.
  b.box(-13.8, 0.12, 0, 0.9, 0.26, 12, 0xb9b7ae);
  b.box(-13.8, 0.27, 0, 0.6, 0.06, 11.7, 0x4a3526, nc);
  const rand = mulberry32(31);
  for (let i = 0; i < 30; i++) {
    const s = 0.28 + rand() * 0.16;
    b.box(-13.8 + (rand() - 0.5) * 0.2, 0.42, -5.6 + i * 0.386, s, s, s, [0x3f6a2c, 0x4f7a36, 0x35592a][i % 3]!, { ...nc, yawDeg: rand() * 90, pitchDeg: rand() * 40 });
  }
}

/** Lamps under the canopy and over the shop door, relative to the plot. */
export const PETROL_LIGHTS: [number, number, number][] = [[-7.5, 4.9, 0], [0.3, 4.9, 0], [6.6, 3, 0.9], [4, 3.3, -11.2]];
