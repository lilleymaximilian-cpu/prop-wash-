import { CanvasTexture, CylinderGeometry, Mesh, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace, TorusGeometry } from 'three';
import { addBin } from '../bins';
import type { StaticBuilder } from '../builder';
import type { Doors, Leaf } from '../doors';
import { GARAGES } from '../layout';
import { cone, put, ring, soft, tuft } from './banjoKit';

/*
 * The lock-ups behind Banjo's: three rows of garages with narrow alleys
 * between and behind them, a mechanic's workshop, and a strip of back yards
 * with sheds and washing. Made for being chased through: every row can be cut
 * through or climbed over, three garages are open at both ends, and some have
 * doors you can pull down behind you. +X is east, +Z south.
 */

const nc = { collide: false } as const;
const BRICK = 0x74463a;
const BRICK2 = 0x6a4a40;
const SOOT = 0x4d3a34;
const COPING = 0x9a958a;
const CONC = 0x8b8880;
const SHEET = 0x74787a;
/** Whitewashed blockwork inside, gone grey. */
const PLASTER = 0xc2bbae;
const TIMBER = 0x6b5038;
const RUST = 0x6e4630;
const STEEL = 0x5a5f64;
const DOORS = [0x3f5b72, 0x4a5e48, 0x6b2f2c, 0xa7a599, 0x59626b, 0x33524f, 0x8a7a52];

/** Garages, each big enough to drive a car into and shut the door: this wide and deep (m), the roof's top, and the doorway. */
const BAY = 4.4;
const DEEP = 7.2;
const ROOF = 2.95;
const OPEN_W = 3.7;
const OPEN_H = 2.6;

/** Height inside, under the roof slab. */
const IN = ROOF - 0.14;

/** What a garage is: shut for good, a door you can work, standing open, or open right through to the alley. */
type Kind = 'shut' | 'door' | 'open' | 'through';
interface Row {
  /** West end of each run of garages, and what's in it. */
  runs: [number, Kind[]][];
  /** The line of the doors, and which way they face. */
  front: number;
  face: 1 | -1;
}
const ROWS: Row[] = [
  { front: -6.8, face: 1, runs: [[-26, ['shut', 'door', 'open', 'shut']], [-6.5, ['shut', 'door', 'shut', 'through']]] },
  { front: 2.5, face: -1, runs: [[-24, ['shut', 'through', 'shut', 'door', 'shut']], [-0.2, ['door', 'shut', 'open']]] },
  { front: 19.1, face: 1, runs: [[-24, ['shut', 'door', 'open']], [-9, ['shut', 'door', 'shut', 'through', 'shut']]] },
];
/** The workshop (x0, x1, z0, z1). Its big door faces south. */
const SHOP = [13, 27, -14.8, -3.4] as const;
/** The whole of the hard standing, and the yards north of it. */
const YARD = { x0: -28, x1: 27, z0: -16, z1: 27 };
const BACK = -27;

/**
 * How well hidden somebody at (x, z) is, `up` metres above the ground here:
 * 0 not in the lock-ups, 1 in among them, 2 inside one of the buildings.
 */
export function lyingLow(x: number, z: number, up: number): 0 | 1 | 2 {
  const lx = x - GARAGES.x;
  const lz = z - GARAGES.z;
  if (lx < YARD.x0 || lx > YARD.x1 || lz < BACK || lz > YARD.z1 || up > 2.6) return 0;
  if (lx > SHOP[0] && lx < SHOP[1] && lz > SHOP[2] && lz < SHOP[3]) return 2;
  for (const r of ROWS) {
    const d = (r.front - lz) * r.face;
    if (d < 0 || d > DEEP) continue;
    if (r.runs.some(([w, kinds]) => lx > w && lx < w + kinds.length * BAY)) return 2;
  }
  return 1;
}

/** Where the lamps on posts stand (world x, z, heading). */
export const GARAGE_LAMPS: [number, number, number][] = [
  [GARAGES.x + 26.5, GARAGES.z + 3.5, 270],
  [GARAGES.x - 27.6, GARAGES.z + 18, 90],
  [GARAGES.x - 27.6, GARAGES.z - 8, 90],
];

export function buildGarages(b: StaticBuilder, glow: StaticBuilder, doors: Doors): Mesh[] {
  let n = 0;
  for (const r of ROWS) for (const [west, kinds] of r.runs) row(b, glow, doors, r, west, kinds, (n += 7));
  workshop(b, glow, doors);
  walls(b);
  backYards(b);
  clutter(b);
  return [mural()];
}

function row(b: StaticBuilder, glow: StaticBuilder, doors: Doors, r: Row, west: number, kinds: Kind[], seed: number): void {
  const { front, face } = r;
  const back = front - face * DEEP;
  const mid = (front + back) / 2;
  const len = kinds.length * BAY;
  const cx = west + len / 2;
  const brick = seed % 2 ? BRICK : BRICK2;
  // Roof: a slab you can run along, ribbed sheets on it and a concrete beam over the doors.
  b.box(cx, ROOF - 0.07, mid, len + 0.16, 0.14, DEEP + 0.2, SHEET);
  for (let x = west + 0.2; x < west + len; x += 0.4) b.box(x, ROOF + 0.012, mid, 0.09, 0.03, DEEP + 0.2, 0x686c6e, nc);
  b.box(cx, ROOF - 0.19, front + face * 0.06, len + 0.2, 0.36, 0.2, CONC, nc);
  b.box(cx, ROOF - 0.02, front + face * 0.1, len + 0.24, 0.05, 0.3, 0x5d6063, nc);
  // Gutter and downpipes along the back.
  b.box(cx, ROOF - 0.18, back - face * 0.13, len, 0.09, 0.1, 0x3b3f42, nc);
  for (const x of [west + 0.3, west + len - 0.3]) b.box(x, (ROOF - 0.2) / 2, back - face * 0.09, 0.07, ROOF - 0.2, 0.07, 0x3b3f42, nc);
  // Back wall: closed but for the ones open right through.
  let from = west;
  const wallTo = (to: number) => {
    if (to - from > 0.05) {
      b.box((from + to) / 2, IN / 2, back + face * 0.1, to - from, IN, 0.2, brick);
      b.box((from + to) / 2, 0.16, back - face * 0.012, to - from, 0.32, 0.03, SOOT, nc);
    }
  };
  kinds.forEach((k, i) => {
    if (k !== 'through') return;
    const x = west + (i + 0.5) * BAY;
    wallTo(x - 0.75);
    b.box(x, 2.03, back + face * 0.1, 1.5, 0.18, 0.2, CONC, nc);
    b.box(x, (2.12 + IN) / 2, back + face * 0.1, 1.5, IN - 2.12, 0.2, brick);
    for (const s of [-1, 1]) b.box(x + s * 0.72, 0.97, back + face * 0.1, 0.07, 1.94, 0.24, TIMBER, nc);
    from = x + 0.75;
  });
  wallTo(west + len);
  // Walls between, with a pier at the front of each.
  for (let i = 0; i <= kinds.length; i++) {
    const x = west + i * BAY;
    const end = i === 0 || i === kinds.length;
    const used = kinds[i - 1] !== 'shut' || kinds[i] !== 'shut' || end;
    const w = end ? 0.22 : 0.14;
    const at = end ? x + (i ? -1 : 1) * 0.11 : x;
    if (used) b.box(at, IN / 2, mid, w, IN, DEEP - 0.1, end ? brick : PLASTER);
    b.box(at, OPEN_H / 2, front - face * 0.08, end ? 0.48 : BAY - OPEN_W, OPEN_H, 0.22, brick);
    b.box(at, 0.14, front + face * 0.035, end ? 0.5 : BAY - OPEN_W + 0.02, 0.28, 0.03, SOOT, nc);
  }
  kinds.forEach((k, i) => {
    const x = west + (i + 0.5) * BAY;
    const colour = DOORS[(seed + i * 3) % DOORS.length]!;
    // A step of concrete at each door, stained down the middle.
    b.box(x, 0.02, front + face * 0.45, BAY - 0.08, 0.05, 0.9, 0x7c7a74, nc);
    b.box(x + 0.1, 0.05, front + face * 0.5, 0.7, 0.006, 0.6, 0x4a4844, nc);
    if (k === 'shut') {
      const z = front - face * 0.1;
      b.box(x, OPEN_H / 2, z, OPEN_W, OPEN_H, 0.06, colour);
      doorFace(b, x, z + face * 0.035, face, colour, (seed + i) % 4);
      return;
    }
    // Inside: a worn floor, whitewashed walls with a painted band, boards overhead, bare rafters and somebody's junk.
    for (const s of [-1, 1]) {
      const at = x + s * (BAY / 2 - ((s < 0 ? i === 0 : i === kinds.length - 1) ? 0.23 : 0.08));
      b.box(at, IN / 2, mid, 0.012, IN - 0.02, DEEP - 0.5, PLASTER, nc);
      b.box(at - s * 0.008, 0.5, mid, 0.012, 0.98, DEEP - 0.5, shade(colour, 0.9), nc);
      b.box(at - s * 0.01, 1.0, mid, 0.014, 0.05, DEEP - 0.5, 0x2f3234, nc);
    }
    if (k !== 'through') {
      b.box(x, IN / 2, back + face * 0.212, BAY - 0.3, IN - 0.02, 0.012, PLASTER, nc);
      b.box(x, 0.5, back + face * 0.22, BAY - 0.3, 0.98, 0.012, shade(colour, 0.9), nc);
    }
    b.box(x, IN - 0.012, mid, BAY - 0.2, 0.016, DEEP - 0.3, 0xb9b09e, nc);
    b.box(x, 0.015, mid, BAY - 0.14, 0.04, DEEP - 0.2, 0x6f6c66, nc);
    for (const z of [-2.4, -0.8, 0.8, 2.4]) b.box(x, IN - 0.05, mid + z, BAY - 0.2, 0.09, 0.07, TIMBER, nc);
    junk(b, glow, x, mid, face, k, seed + i);
    if (k === 'door') lockUp(b, doors, x, front - face * 0.1, face, colour);
    // Standing open: the door's up under the roof, its edge showing.
    else {
      b.box(x, OPEN_H + 0.03, front - face * 1.45, OPEN_W, 0.05, OPEN_H, colour, nc);
      for (const s of [-1, 1]) b.box(x + s * (OPEN_W / 2 - 0.03), OPEN_H - 0.01, front - face * 1.45, 0.04, 0.05, 2.7, STEEL, nc);
    }
  });
}

/** An up-and-over door: pressed ribs, a handle, and rust or a patch on the older ones. */
function doorFace(b: StaticBuilder, x: number, z: number, face: number, colour: number, wear: number): void {
  const dark = shade(colour, 0.78);
  const light = shade(colour, 1.14);
  if (wear % 2) for (let i = 0; i < 13; i++) b.box(x - 1.65 + i * 0.275, OPEN_H / 2, z, 0.13, OPEN_H - 0.18, 0.025, i % 2 ? light : dark, nc);
  else for (let i = 0; i < 8; i++) b.box(x, 0.23 + i * 0.31, z, OPEN_W - 0.14, 0.2, 0.025, i % 2 ? light : dark, nc);
  b.box(x, 0.05, z, OPEN_W, 0.1, 0.03, wear === 1 ? RUST : dark, nc);
  b.box(x, 1.05, z + face * 0.02, 0.17, 0.09, 0.04, 0xb9bcbd, nc);
  b.box(x, 1.05, z + face * 0.05, 0.03, 0.03, 0.06, 0x8f9394, nc);
  if (wear === 3) b.box(x + 0.6, 0.5, z + face * 0.018, 0.5, 0.42, 0.02, 0x9da1a2, nc);
  if (wear === 2) b.box(x - 0.8, 0.14, z + face * 0.018, 0.55, 0.16, 0.02, RUST, nc);
}

/** A garage door in sections that you can pull up and down. */
function lockUp(b: StaticBuilder, doors: Doors, x: number, z: number, face: number, colour: number): void {
  const N = 3;
  const tall = OPEN_H / N;
  const leaves: Leaf[] = [];
  for (let i = 0; i < N; i++) {
    const y = tall * (i + 0.5);
    leaves.push({
      at: [x, y, z],
      motion: { roll: { y, top: OPEN_H + 0.04, back: -face } },
      draw: (l) => {
        l.box(x, y, z, OPEN_W - 0.03, tall - 0.012, 0.045, colour, nc);
        for (const s of [-1, 1]) l.box(x, y + s * tall * 0.22, z + face * 0.028, OPEN_W - 0.16, tall * 0.38, 0.018, shade(colour, s > 0 ? 1.14 : 0.82), nc);
        if (i === 1) for (const s of [-1, 1]) l.box(x, y - tall * 0.42, z + s * 0.045, 0.3, 0.03, 0.05, 0xc2c5c6, nc);
      },
    });
  }
  doors.add(b, 'LOCK-UP', [x, OPEN_H / 2, z], [OPEN_W, OPEN_H, 0.1], leaves, { seconds: 1.2, forCars: true, dress: noShadow });
  for (const s of [-1, 1]) {
    b.box(x + s * (OPEN_W / 2 + 0.01), OPEN_H / 2, z - face * 0.08, 0.04, OPEN_H, 0.07, STEEL, nc);
    b.box(x + s * (OPEN_W / 2 + 0.01), OPEN_H + 0.05, z - face * 1.4, 0.04, 0.05, 2.6, STEEL, nc);
  }
}

/** What's kept in a garage. `mid` is its middle; the way in is at `face`. The middle's left clear to run or park in. */
function junk(b: StaticBuilder, glow: StaticBuilder, x: number, mid: number, face: number, kind: Kind, seed: number): void {
  const in_ = (d: number) => mid - face * d; // towards the back
  // Shelving down one side: too thin to be in the way.
  const s = seed % 2 ? 1 : -1;
  const wall = x + s * (BAY / 2 - 0.27);
  for (const y of [0.5, 1.05, 1.6, 2.15]) b.box(wall, y, in_(0.7), 0.36, 0.03, 2.6, 0x8b7a5c, nc);
  for (const d of [-0.6, 0.7, 2]) b.box(wall, 1.1, in_(d), 0.36, 2.2, 0.04, STEEL, nc);
  b.collider(wall, 1.1, in_(0.7), 0.36, 2.2, 2.6);
  const bits = [0x8c6a42, 0x9b2f2a, 0x2f4e6d, 0xc0bba8, 0x3c4a35, 0xb08a34, 0x222428];
  let k = seed;
  for (const y of [0.515, 1.065, 1.615, 2.165]) for (let d = -0.42; d < 1.9; d += 0.42) {
    k = (k * 7 + 3) % 97;
    if (k % 5 === 0) continue;
    const c = bits[k % bits.length]!;
    const h = 0.12 + (k % 4) * 0.055;
    if (k % 3) b.box(wall, y + h / 2, in_(d), 0.27, h, 0.3, c, nc);
    else cone(b, wall, y, in_(d), 0.085, 0.085, 0.2, c, 10);
  }
  // A bare tube on the ceiling.
  glow.box(x, IN - 0.11, in_(0.9), 0.06, 0.03, 1.5, 0xdfe8dc, nc);
  if (kind === 'through') {
    b.box(x + s * 0.3, 0.045, mid, 0.9, 0.008, 1.3, 0x3a3835, nc); // oil
    return;
  }
  const end = (d: number) => in_(d + DEEP / 2 - 2.75);
  // At the back: a bench with a vice, a mattress on its end, or tyres and an old motor.
  const o = x - s * 0.35;
  if (seed % 3 === 0) {
    b.box(o, 0.84, end(2.4), 1.7, 0.07, 0.55, 0x7a5d3c);
    for (const q of [-0.75, 0.75]) b.box(o + q, 0.4, end(2.4), 0.08, 0.8, 0.45, TIMBER, nc);
    b.box(o + 0.55, 0.95, end(2.3), 0.12, 0.16, 0.22, 0x2f4e6d, nc);
    b.box(o - 0.4, 0.96, end(2.45), 0.46, 0.18, 0.24, 0xa3352b, nc);
    b.box(o, 1.5, end(2.6), 1.6, 0.8, 0.03, 0x9a7f55, nc);
    for (let i = 0; i < 6; i++) b.box(o - 0.65 + i * 0.26, 1.5, end(2.57), 0.04, 0.3 + (i % 3) * 0.09, 0.03, i % 2 ? 0xb9bcbd : 0x4a4d50, nc);
  } else if (seed % 3 === 1) {
    soft(b, o, 0.72, end(2.42), 1.35, 1.4, 0.22, 0xb7ad99, 0.08, { pitch: face * 7 });
    soft(b, o + 0.1, 0.24, end(1.75), 1.2, 0.42, 0.5, 0x54463c, 0.09);
    b.collider(o, 0.7, end(2.2), 1.4, 1.4, 0.9);
  } else {
    tyres(b, o - 0.4, end(2.2), 4);
    tyres(b, o + 0.42, end(2.25), 2);
    b.box(o + 0.42, 0.62, end(2.25), 0.5, 0.3, 0.4, 0x4f5357, nc);
  }
}

const noShadow = (m: Mesh) => {
  m.castShadow = false;
};

function tyres(b: StaticBuilder, x: number, z: number, n: number): void {
  for (let i = 0; i < n; i++) put(b, new TorusGeometry(0.24, 0.1, 6, 14).rotateX(Math.PI / 2), x + (i % 2) * 0.03, 0.1 + i * 0.19, z, 0x1b1c1e);
  b.collider(x, n * 0.1, z, 0.62, n * 0.19, 0.62);
}

function shade(c: number, k: number): number {
  const f = (s: number) => Math.min(255, Math.round(((c >> s) & 255) * k)) << s;
  return f(16) | f(8) | f(0);
}

// ---- The workshop ----

function workshop(b: StaticBuilder, glow: StaticBuilder, doors: Doors): void {
  const [x0, x1, z0, z1] = SHOP;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const H = 4.4;
  const wide = 4.6;
  const high = 3.4; // its doorway
  const up = (2.1 + H) / 2;
  const door = cx - 1.4;
  const GREEN = 0x2f5546;
  b.box(cx, 0.03, cz, x1 - x0, 0.06, z1 - z0, 0x77756f, nc);
  // Walls: brick to head height, corrugated sheet above. The back door's on the west side, to the alley.
  const wall = (x: number, z: number, sx: number, sz: number) => {
    b.box(x, 1.05, z, sx, 2.1, sz, BRICK2);
    b.box(x, up, z, sx, H - 2.1, sz, GREEN);
  };
  wall(cx, z0 + 0.1, x1 - x0, 0.2);
  wall(x1 - 0.1, cz, 0.2, z1 - z0 - 0.4);
  const back = z0 + 1.7; // the back door's middle
  wall(x0 + 0.1, (z0 + back - 0.5) / 2 + 0.1, 0.2, back - 0.5 - z0 - 0.2);
  wall(x0 + 0.1, (back + 0.5 + z1) / 2 - 0.1, 0.2, z1 - back - 0.5 - 0.2);
  b.box(x0 + 0.1, up, back, 0.2, H - 2.1, 1, GREEN);
  const l = door - wide / 2;
  const r = door + wide / 2;
  wall((x0 + l) / 2, z1 - 0.1, l - x0, 0.2);
  wall((r + x1) / 2, z1 - 0.1, x1 - r, 0.2);
  b.box(door, (high + H) / 2, z1 - 0.1, wide, H - high, 0.2, GREEN);
  for (let x = x0 + 0.2; x < x1; x += 0.34) for (const [z, f] of [[z1, 1], [z0, -1]] as const) if (z === z0 || x < l || x > r) b.box(x, up, z + f * 0.02, 0.12, H - 2.1, 0.05, shade(GREEN, 0.86), nc);
  for (let z = z0 + 0.3; z < z1; z += 0.34) for (const [x, f] of [[x1, 1], [x0, -1]] as const) b.box(x + f * 0.02, up, z, 0.05, H - 2.1, 0.12, shade(GREEN, 0.86), nc);
  // Low pitched roof with clear sheets let in, and a flue.
  b.box(cx, H + 0.06, cz, x1 - x0 + 0.5, 0.14, z1 - z0 + 0.5, 0x5e6468);
  for (let x = x0; x < x1; x += 0.5) b.box(x, H + 0.15, cz, 0.12, 0.05, z1 - z0 + 0.5, 0x545a5e, nc);
  for (const x of [cx - 2.4, cx + 2.4]) b.box(x, H + 0.17, cz, 0.9, 0.04, 5, 0xa9b8b6, nc);
  cone(b, x1 - 1.2, H, z0 + 1.2, 0.13, 0.13, 1.3, 0x7d8285, 12);
  cone(b, x1 - 1.2, H + 1.36, z0 + 1.2, 0.24, 0.02, 0.16, 0x7d8285, 12);
  // Frame of the big door, and the shutter itself (up when you find it).
  for (const s of [-1, 1]) b.box(door + s * (wide / 2 + 0.05), high / 2, z1 + 0.03, 0.14, high, 0.1, 0xc4a13a, nc);
  const N = 4;
  const tall = high / N;
  const z = z1 - 0.16;
  doors.add(b, 'SHUTTER', [door, high / 2, z], [wide, high, 0.1], Array.from({ length: N }, (_, i): Leaf => {
    const y = tall * (i + 0.5);
    return {
      at: [door, y, z],
      motion: { roll: { y, top: high + 0.1, back: -1 } },
      draw: (v) => {
        for (let k = 0; k < 5; k++) v.box(door, y - tall / 2 + tall * (k + 0.5) / 5, z, wide - 0.04, tall / 5 - 0.012, 0.045, k % 2 ? 0x9aa0a4 : 0x8c9296, nc);
      },
    };
  }), { seconds: 1.8, open: true, forCars: true, dress: noShadow });
  // Inside: a two-post lift with a car stripped down on it, benches, a tool chest, an engine on a hoist, posters of parts.
  const lx = cx + 2.6;
  const lz = cz - 0.4;
  for (const s of [-1, 1]) {
    b.box(lx + s * 1.35, 1.5, lz, 0.28, 3, 0.32, 0x2c62a3);
    b.box(lx + s * 1.35, 0.08, lz, 0.6, 0.06, 0.9, 0x24507f, nc);
    for (const q of [-1, 1]) b.box(lx + s * 0.85, 1.5, lz + q * 0.7, 0.9, 0.09, 0.1, 0x24507f, { ...nc, yawDeg: s * q * 34 });
  }
  b.box(lx, 3.02, lz, 3, 0.12, 0.2, 0x2c62a3, nc);
  shell(b, lx, 1.62, lz);
  b.collider(lx, 2.05, lz, 1.7, 0.85, 4);
  b.box(x0 + 0.55, 0.9, cz + 1.9, 0.6, 0.07, 3, 0x6d5338);
  for (const d of [0.6, 1.9, 3.2]) b.box(x0 + 0.55, 0.43, cz + d, 0.5, 0.86, 0.08, STEEL, nc);
  b.box(x0 + 0.23, 1.75, cz + 1.9, 0.04, 1.1, 2.7, 0x3d4246, nc);
  for (let i = 0; i < 11; i++) b.box(x0 + 0.27, 1.75 + ((i * 5) % 3) * 0.1, cz + 0.7 + i * 0.24, 0.03, 0.22 + (i % 4) * 0.09, 0.045, [0xb9bcbd, 0xa3352b, 0xc4a13a][i % 3]!, nc);
  // Tool chest.
  b.box(x0 + 0.6, 0.55, cz - 0.7, 0.55, 1, 0.8, 0xa3271f);
  for (let i = 0; i < 5; i++) b.box(x0 + 0.885, 0.2 + i * 0.18, cz - 0.7, 0.02, 0.13, 0.7, 0xc13a30, nc);
  // Engine on a hoist, drip tray under it.
  const ex = cx - 1.2;
  const ez = z0 + 1.5;
  b.box(ex, 1.02, ez, 0.62, 0.42, 0.5, 0x6d7276, nc);
  b.box(ex, 1.28, ez, 0.5, 0.12, 0.4, 0x9b2f2a, nc);
  for (const s of [-1, 1]) cone(b, ex + s * 0.36, 0.9, ez, 0.11, 0.11, 0.2, 0x3b3f42, 10);
  b.box(ex, 1.75, ez, 0.03, 0.85, 0.03, 0x2a2c2e, nc);
  b.box(ex + 0.5, 2.15, ez, 1.3, 0.1, 0.1, 0xd0a52e, nc);
  b.box(ex + 1.1, 1.1, ez, 0.12, 2.1, 0.12, 0xd0a52e);
  b.box(ex + 0.4, 0.11, ez, 1.6, 0.08, 0.7, 0xd0a52e, nc);
  tyres(b, x1 - 0.7, z0 + 0.8, 6);
  tyres(b, x1 - 1.45, z0 + 0.75, 4);
  tyres(b, x1 - 0.7, z1 - 0.8, 5);
  for (const [x, c] of [[r + 0.6, 0x2f4e6d], [r + 1.2, 0x9b2f2a]] as const) {
    cone(b, x, 0.06, z1 - 0.7, 0.28, 0.28, 0.86, c, 16);
    for (const y of [0.32, 0.62]) ring(b, x, y, z1 - 0.7, 0.285, 0.014, shade(c, 0.7), { pitch: 90 }, 18);
    b.collider(x, 0.45, z1 - 0.7, 0.55, 0.9, 0.55);
  }
  b.box(door, 0.065, cz + 1, 1.4, 0.008, 2.2, 0x45433f, nc);
  for (const x of [cx - 2.4, cx + 0.4]) {
    b.box(x, H - 0.12, cz, 0.16, 0.1, 4.6, 0xb9bcbd, nc);
    glow.box(x, H - 0.18, cz, 0.1, 0.03, 4.4, 0xf2f6ea, nc);
  }
}

/** A car's bare body on the lift, no wheels on it. */
function shell(b: StaticBuilder, x: number, y: number, z: number): void {
  const C = 0x3a6b8c;
  soft(b, x, y + 0.32, z, 1.66, 0.46, 3.9, C, 0.12);
  soft(b, x, y + 0.68, z + 0.15, 1.42, 0.5, 1.95, C, 0.16);
  b.box(x, y + 0.7, z + 0.15, 1.45, 0.3, 1.6, 0x14181b, nc);
  b.box(x, y + 0.07, z, 1.3, 0.08, 3.4, 0x2a2c2e, nc);
  for (const s of [-1, 1]) for (const q of [-1, 1]) {
    put(b, new CylinderGeometry(0.33, 0.33, 0.06, 16).rotateZ(Math.PI / 2), x + s * 0.82, y + 0.24, z + q * 1.22, 0x121314);
    put(b, new CylinderGeometry(0.15, 0.15, 0.08, 12).rotateZ(Math.PI / 2), x + s * 0.84, y + 0.24, z + q * 1.22, 0x8f9394);
  }
  for (const s of [-1, 1]) {
    b.box(x + s * 0.58, y + 0.42, z - 1.94, 0.34, 0.13, 0.05, 0xdfe4e4, nc);
    b.box(x + s * 0.62, y + 0.42, z + 1.94, 0.26, 0.14, 0.05, 0x7c1c18, nc);
  }
}

// ---- Walls, yards and everything lying about ----

/** A brick wall you can get over: piers, a soot line and a coping. */
function brickWall(b: StaticBuilder, axis: 'x' | 'z', at: number, from: number, to: number): void {
  const H = 1.85;
  const p = (u: number, y: number, su: number, sy: number, t: number, c: number, solid = false) =>
    axis === 'x' ? b.box(u, y, at, su, sy, t, c, solid ? {} : nc) : b.box(at, y, u, t, sy, su, c, solid ? {} : nc);
  const mid = (from + to) / 2;
  p(mid, H / 2, to - from, H, 0.22, BRICK, true);
  p(mid, 0.2, to - from + 0.01, 0.4, 0.235, SOOT);
  p(mid, H + 0.03, to - from + 0.08, 0.09, 0.32, COPING);
  const n = Math.max(1, Math.round((to - from) / 3.4));
  for (let i = 0; i <= n; i++) {
    const u = from + 0.17 + ((to - from - 0.34) * i) / n;
    p(u, H / 2 + 0.03, 0.34, H + 0.06, 0.34, BRICK2);
    p(u, H + 0.11, 0.42, 0.1, 0.42, COPING);
  }
}

function walls(b: StaticBuilder): void {
  const { x0, x1, z0, z1 } = YARD;
  brickWall(b, 'z', x0, z0, -3.4);
  brickWall(b, 'z', x0, 0.4, z1);
  brickWall(b, 'x', z1, x0, -8.8);
  brickWall(b, 'x', z1, -2.5, x1);
  brickWall(b, 'z', x1, -3.1, 8.1);
  brickWall(b, 'z', x1, 16.3, z1);
}

/** Close-boarded fence. */
function fence(b: StaticBuilder, axis: 'x' | 'z', at: number, from: number, to: number, tint = 0x77593d): void {
  const H = 1.75;
  const n = Math.max(1, Math.round((to - from) / 1.85));
  const p = (u: number, y: number, su: number, sy: number, t: number, off: number, c: number) =>
    axis === 'x' ? b.box(u, y, at + off, su, sy, t, c, nc) : b.box(at + off, y, u, t, sy, su, c, nc);
  const mid = (from + to) / 2;
  if (axis === 'x') b.collider(mid, H / 2, at, to - from, H, 0.1);
  else b.collider(at, H / 2, mid, 0.1, H, to - from);
  for (let i = 0; i <= n; i++) p(from + ((to - from) * i) / n, H / 2 + 0.04, 0.11, H + 0.1, 0.13, 0, 0x54402c);
  for (const y of [0.4, 1.35]) p(mid, y, to - from, 0.07, 0.05, 0.05, 0x5f4731);
  const boards = Math.round((to - from) / 0.3);
  for (let i = 0; i < boards; i++) {
    const k = (i * 37 + Math.round(at * 10)) % 11;
    p(from + ((to - from) * (i + 0.5)) / boards, H / 2 - 0.02 + (k % 3) * 0.012, (to - from) / boards - 0.012, H - 0.06, 0.026, 0, shade(tint, 0.86 + k * 0.026));
  }
}

function backYards(b: StaticBuilder): void {
  const z0 = YARD.z0;
  // Along the alley behind the top row, with a gate standing open into each yard.
  const gate = (u0: number, u1: number) => {
    fence(b, 'x', z0, u0, u1);
  };
  gate(-28, -19);
  gate(-17.7, -5.5);
  gate(-4.2, 6.5);
  gate(7.8, 12.9);
  for (const x of [-19, -5.5, 6.5]) {
    // The gate itself, swung in.
    b.box(x + 0.03, 0.88, z0 - 0.62, 0.05, 1.6, 1.15, 0x5b6f5a, nc);
    for (const y of [0.4, 1.35]) b.box(x + 0.07, y, z0 - 0.62, 0.04, 0.08, 1.1, 0x4a5b49, nc);
  }
  fence(b, 'x', BACK, -28, -13, 0x6d5a45);
  fence(b, 'x', BACK, -11, 2.6, 0x7d6143);
  fence(b, 'x', BACK, 4.6, 12.9, 0x6d5a45);
  fence(b, 'z', -28, BACK, z0);
  fence(b, 'z', -12, BACK, z0, 0x6d5a45);
  fence(b, 'z', 1.2, BACK, z0, 0x826748);
  fence(b, 'z', 12.9, BACK, z0);
  // First yard: a shed, a washing line and vegetable beds.
  shed(b, -21.9, -24.6, 0x5a6b58, 1);
  washing(b, -14, -18.4, -14, -25.4, 3);
  for (const [x, z] of [[-18.2, -25.4], [-16.4, -25.4]] as const) {
    b.box(x, 0.14, z, 1.3, 0.28, 2.2, 0x6b5038);
    b.box(x, 0.285, z, 1.16, 0.02, 2.06, 0x3a2c20, nc);
    for (let i = 0; i < 8; i++) tuft(b, x - 0.32 + (i % 2) * 0.64, 0.28, z - 0.8 + Math.floor(i / 2) * 0.53, 0.26 + (i % 3) * 0.08, i % 2 ? 0x4d7a35 : 0x5f8f3e, i + x);
  }
  // Second: another line across, a table and chairs, a pigeon loft.
  washing(b, -10.8, -20.2, 0, -20.2, 8);
  shed(b, -9.6, -24.8, 0x7c5a3c, -1);
  loft(b, -2.2, -25.2);
  // Third: a shed, a sofa left out and a pile of pallets to climb.
  shed(b, 9.9, -24.7, 0x4b5f70, 1);
  soft(b, 3.6, 0.24, -18.1, 2, 0.42, 0.85, 0x6d5a4a, 0.1, { yaw: 12 });
  soft(b, 3.5, 0.62, -18.5, 2, 0.5, 0.25, 0x64523f, 0.1, { yaw: 12 });
  b.collider(3.6, 0.3, -18.2, 2, 0.6, 0.95, { yawDeg: 12 });
  pallets(b, 5, -25.8, 5);
}

function shed(b: StaticBuilder, x: number, z: number, c: number, door: 1 | -1): void {
  b.box(x, 1, z, 2.4, 2, 1.9, c);
  for (let i = 0; i < 6; i++) b.box(x, 0.17 + i * 0.33, z, 2.44, 0.02, 1.94, shade(c, 0.7), nc);
  for (const s of [-1, 1]) b.box(x, 2.12, z + s * 0.52, 2.7, 0.07, 1.16, 0x3b3f42, { ...nc, pitchDeg: s * 14 });
  b.box(x, 2.05, z, 2.36, 0.22, 0.6, c, nc);
  b.box(x + door * 0.45, 0.94, z + 0.96, 0.8, 1.74, 0.05, shade(c, 0.82), nc);
  b.box(x + door * 0.16, 0.95, z + 1, 0.05, 0.14, 0.04, 0xb9bcbd, nc);
  b.box(x - door * 0.6, 1.3, z + 0.96, 0.6, 0.5, 0.04, 0x26313a, nc);
  b.box(x - door * 0.6, 1.3, z + 0.985, 0.04, 0.5, 0.03, shade(c, 1.2), nc);
}

/** Two posts, a line and the week's washing. */
function washing(b: StaticBuilder, ax: number, az: number, bx: number, bz: number, seed: number): void {
  const L = Math.hypot(bx - ax, bz - az);
  const yaw = (Math.atan2(bz - az, bx - ax) * 180) / Math.PI;
  for (const [x, z] of [[ax, az], [bx, bz]] as const) {
    cone(b, x, 0, z, 0.045, 0.045, 2.15, 0x8f9394, 8);
    b.collider(x, 1, z, 0.12, 2, 0.12);
  }
  b.pushFrame((ax + bx) / 2, 0, (az + bz) / 2, yaw);
  b.box(0, 2.05, 0, L, 0.015, 0.015, 0xd8d8d2, nc);
  const colours = [0xd9d6cc, 0x6f8db0, 0xa84a45, 0xe2dfd6, 0x3b4654, 0x9fb08a, 0xc9a84e];
  let u = -L / 2 + 0.7;
  for (let i = seed; u < L / 2 - 0.9; i++) {
    const kind = (i * 5) % 4;
    const c = colours[(i * 3) % colours.length]!;
    if (kind === 0) {
      // A sheet, bellied out by the breeze.
      for (let k = 0; k < 4; k++) b.box(u + 0.7, 1.86 - k * 0.36, [0.01, 0.06, 0.09, 0.05][k]!, 1.4, 0.37, 0.015, shade(c, 1 - k * 0.03), { ...nc, pitchDeg: [-9, -5, 3, 9][k]! });
      u += 1.65;
    } else if (kind === 1) {
      b.box(u + 0.25, 1.72, 0, 0.44, 0.64, 0.03, c, nc);
      for (const s of [-1, 1]) b.box(u + 0.25 + s * 0.28, 1.86, 0, 0.2, 0.2, 0.03, c, { ...nc, rollDeg: s * -28 });
      u += 0.85;
    } else if (kind === 2) {
      b.box(u + 0.2, 1.95, 0, 0.38, 0.18, 0.04, c, nc);
      for (const s of [-1, 1]) b.box(u + 0.2 + s * 0.1, 1.5, 0.01, 0.16, 0.85, 0.035, c, { ...nc, rollDeg: s * 2 });
      u += 0.65;
    } else {
      b.box(u + 0.2, 1.75, 0, 0.36, 0.58, 0.02, c, nc);
      u += 0.55;
    }
  }
  b.popFrame();
}

/** A pigeon loft on legs. */
function loft(b: StaticBuilder, x: number, z: number): void {
  b.box(x, 1.25, z, 2.6, 1.5, 1.3, 0xb9b2a0);
  b.box(x, 2.06, z, 2.9, 0.08, 1.7, 0x3f5b48, { ...nc, pitchDeg: 7 });
  for (const s of [-1, 1]) for (const q of [-1, 1]) b.box(x + s * 1.15, 0.25, z + q * 0.5, 0.1, 0.5, 0.1, TIMBER, nc);
  for (let i = 0; i < 4; i++) {
    b.box(x - 0.95 + i * 0.62, 1.5, z + 0.66, 0.34, 0.34, 0.03, 0x1d1c1a, nc);
    b.box(x - 0.95 + i * 0.62, 1.3, z + 0.76, 0.42, 0.03, 0.2, 0x3f5b48, nc);
  }
  for (let i = 0; i < 3; i++) {
    const px = x - 0.9 + i * 0.75;
    soft(b, px, 2.22, z + 0.3, 0.1, 0.12, 0.24, i === 1 ? 0xd8d6d0 : 0x737b86, 0.05, { yaw: i * 50, pitch: -14 });
    soft(b, px + 0.02, 2.31, z + 0.38, 0.07, 0.08, 0.08, 0x59616e, 0.03);
  }
}

function pallets(b: StaticBuilder, x: number, z: number, n: number): void {
  for (let i = 0; i < n; i++) {
    b.pushFrame(x, i * 0.15, z, (i * 7) % 11 - 5);
    for (let k = 0; k < 5; k++) b.box(-0.48 + k * 0.24, 0.125, 0, 0.16, 0.025, 1.05, k % 2 ? 0x9a7d57 : 0x8a6f4c, nc);
    for (const q of [-0.45, 0, 0.45]) b.box(0, 0.06, q, 1.15, 0.1, 0.1, 0x7a6243, nc);
    b.popFrame();
  }
  b.collider(x, n * 0.075, z, 1.2, n * 0.15, 1.1);
}

function clutter(b: StaticBuilder): void {
  // Bins up against the walls: a leg-up on to the roofs, and they go over when you hit them.
  const bin = (x: number, z: number, yaw: number, lid = 0x1f2f26) => addBin(b, x, 0, z, 'wheelie', 0x26352c, lid, yaw);
  bin(-9.2, -14.55, 180);
  bin(-13.4, 10.08, 0, 0x6d2a26);
  bin(-12.7, 10.08, 4);
  bin(5.4, 10.08, 0);
  bin(-27.4, 8.5, 90, 0x2a4f8c);
  bin(-27.4, 9.3, 90);
  bin(12.55, -10.5, 270);
  // A skip, half full, by the way in.
  const sx = 23.4;
  const sz = 24;
  b.box(sx, 0.62, sz, 3.4, 0.9, 1.6, 0xb58b2a);
  for (const s of [-1, 1]) {
    b.box(sx + s * 1.95, 0.86, sz, 0.75, 0.42, 1.58, 0xb58b2a, { ...nc, rollDeg: s * 38 });
    b.box(sx, 1.09, sz + s * 0.82, 4.1, 0.09, 0.1, 0x94711f, nc);
    for (const q of [-1.1, 0, 1.1]) b.box(sx + q, 0.62, sz + s * 0.82, 0.09, 0.9, 0.06, 0x94711f, nc);
  }
  b.box(sx, 1.05, sz, 3.3, 0.1, 1.5, 0x5b534a, nc);
  b.box(sx - 0.7, 1.2, sz + 0.1, 1.1, 0.2, 0.7, 0x8d8a80, { ...nc, yawDeg: 24, rollDeg: 9 });
  b.box(sx + 0.8, 1.24, sz - 0.2, 0.14, 0.12, 1.7, TIMBER, { ...nc, yawDeg: 40, pitchDeg: 10 });
  soft(b, sx + 0.3, 1.24, sz + 0.3, 0.6, 0.35, 0.45, 0x1f2124, 0.12, { yaw: 30 });
  // A burnt-out car up on bricks in the lower court.
  wreck(b, -19.6, 24, 82);
  pallets(b, 14, 9.3, 6);
  pallets(b, 10, 25.9, 4);
  tyres(b, 14.3, 17.8, 3);
  tyres(b, 12.5, -9.2, 4);
  // Bags and boxes in the alleys, tight in to the walls.
  for (const [x, z, y] of [[-16.6, -15.6, 0], [-0.7, 11.6, 40], [-17.2, 10.05, 10], [-10.2, 12.6, 70], [2.4, -15.55, 20], [2.95, -15.6, 60]] as const) soft(b, x, 0.2, z, 0.5, 0.4, 0.42, 0x1b1d20, 0.16, { yaw: y });
  for (const [x, z] of [[8, -15.6], [-14.9, -14.4], [-7.3, 5]] as const) {
    b.box(x, 0.18, z, 0.5, 0.36, 0.4, 0x9a774c, { ...nc, yawDeg: 14 });
    b.box(x + 0.05, 0.46, z, 0.36, 0.22, 0.32, 0x8b6a42, { ...nc, yawDeg: -9 });
  }
  // Wires strung over the alleys between the rows, and telegraph pole.
  cone(b, 12.55, 0, -15.62, 0.13, 0.1, 7.2, 0x4e3f31, 10);
  b.collider(12.55, 2, -15.62, 0.26, 4, 0.26);
  for (const y of [6.7, 6.3]) b.box(12.55, y, -15.62, 1.5, 0.09, 0.09, 0x4e3f31, nc);
  // Drains and weeds along the foot of the walls.
  for (const [x, z] of [[-3, -2.2], [-12, 22.6], [17, 5], [4, 22.6]] as const) {
    b.box(x, 0.045, z, 0.5, 0.02, 0.5, 0x2a2c2e, nc);
    for (let i = 0; i < 4; i++) b.box(x - 0.15 + i * 0.1, 0.06, z, 0.05, 0.015, 0.42, 0x4d5256, nc);
  }
  for (let i = 0; i < 26; i++) {
    const t = (i * 0.618) % 1;
    const [x, z] = i % 3 === 0 ? [YARD.x0 + 0.3, YARD.z0 + 1 + t * 41] : i % 3 === 1 ? [YARD.x0 + 1 + t * 53, YARD.z1 - 0.3] : [-25 + t * 35, -14.25];
    if ((z > -3.6 && z < 0.6 && i % 3 === 0) || (i % 3 === 1 && x > -9 && x < -2.3)) continue;
    for (let k = 0; k < 3; k++) cone(b, x + (k - 1) * 0.09, 0, z + ((k * 7) % 3) * 0.05, 0.05, 0.01, 0.16 + ((i + k) % 4) * 0.06, i % 2 ? 0x55753a : 0x6b7f3f, 5);
  }
}

function wreck(b: StaticBuilder, x: number, z: number, yaw: number): void {
  b.pushFrame(x, 0, z, yaw);
  const C = 0x4a3a30;
  soft(b, 0, 0.55, 0, 1.68, 0.5, 4, C, 0.12);
  for (const s of [-1, 1]) for (const [q, p] of [[-0.85, 28], [0.95, -24]] as const) b.box(s * 0.68, 1.02, q, 0.07, 0.62, 0.08, 0x3a2f29, { ...nc, pitchDeg: p });
  soft(b, 0, 1.32, 0.05, 1.4, 0.09, 1.5, 0x54402f, 0.04);
  b.box(0, 0.82, 0.05, 1.44, 0.04, 1.9, 0x191817, nc);
  for (const s of [-1, 1]) soft(b, s * 0.36, 0.98, 0.35, 0.46, 0.5, 0.14, 0x211f1d, 0.05, { pitch: -12 });
  b.box(0, 0.83, -1.35, 1.3, 0.03, 1, 0x5e4633, { ...nc, pitchDeg: 6 });
  for (const s of [-1, 1]) for (const q of [-1.25, 1.25]) {
    b.box(s * 0.62, 0.16, q, 0.24, 0.32, 0.34, 0x9b8f82, nc);
    put(b, new CylinderGeometry(0.31, 0.31, 0.05, 14).rotateZ(Math.PI / 2), s * 0.83, 0.5, q, 0x151413);
  }
  b.collider(0, 0.42, 0, 1.7, 0.84, 4.05);
  b.collider(0, 1.05, 0.05, 1.42, 0.6, 1.8);
  b.popFrame();
}

/** Spray paint on the end of the middle row: the game's own name. */
function mural(): Mesh {
  const W = 1024;
  const H = 400;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // A cloud of overspray behind, then letters leaning into each other: shadow, outline, fill, shine.
  for (let i = 0; i < 60; i++) {
    const x = W * (0.1 + 0.8 * ((i * 0.618) % 1));
    const y = H * (0.32 + 0.4 * ((i * 0.377) % 1));
    const r = 40 + ((i * 13) % 50);
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, i % 2 ? 'rgba(40,120,140,0.30)' : 'rgba(20,60,90,0.30)');
    f.addColorStop(1, 'rgba(20,60,90,0)');
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const word = 'SHIFTERS';
  g.font = '900 218px Impact, "Arial Black", sans-serif';
  const step = 112;
  const each = (draw: (ch: string) => void) => {
    [...word].forEach((ch, i) => {
      g.save();
      g.translate(W / 2 + (i - (word.length - 1) / 2) * step, H / 2 + (i % 2 ? 9 : -9));
      g.rotate((i % 2 ? 1 : -1) * 0.05);
      g.transform(1, 0, -0.16, 1, 0, 0);
      draw(ch);
      g.restore();
    });
  };
  each((ch) => { g.strokeStyle = '#0b0d10'; g.lineWidth = 44; g.strokeText(ch, 9, 11); });
  each((ch) => { g.strokeStyle = '#e8ecec'; g.lineWidth = 22; g.strokeText(ch, 0, 0); });
  const fill = g.createLinearGradient(0, -100, 0, 100);
  fill.addColorStop(0, '#9fe3d4');
  fill.addColorStop(0.5, '#2f94a0');
  fill.addColorStop(1, '#17395c');
  each((ch) => { g.strokeStyle = '#0b0d10'; g.lineWidth = 9; g.strokeText(ch, 0, 0); g.fillStyle = fill; g.fillText(ch, 0, 0); });
  // Drips.
  g.fillStyle = '#17395c';
  for (let i = 0; i < 9; i++) g.fillRect(150 + i * 88, 292, 5, 18 + ((i * 29) % 58));
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new Mesh(new PlaneGeometry(6.2, 2.42), new MeshLambertMaterial({ map: tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  mesh.name = 'mural';
  mesh.receiveShadow = true;
  // East end of the middle row, seen as you drive in.
  mesh.position.set(13.02, 1.42, 6.1);
  mesh.rotation.y = Math.PI / 2;
  return mesh;
}
