import type { Vector3 } from 'three';
import { mulberry32, type Hole, type StaticBuilder } from '../builder';

/*
 * Military props and the forward operating base. Everything is generic and
 * fictional: no insignia, nations or real-world units.
 *
 * Prop functions draw at the builder's current frame (local −Z = the way
 * the prop faces); use place() to position one. Vehicles are in vehicles.ts.
 */

const OLIVE = 0x4b5320;
const DARK_OLIVE = 0x3a4019;
const CANVAS = 0x6b6a45;
const HESCO = 0xb4a27a;
const SANDBAG = 0x9c8a62;
const CONCRETE = 0x9d9a93;
const STEEL = 0x50555b;

export type Draw = (b: StaticBuilder) => void;

/** Draw `fn` with the builder's frame moved to world (x, y, z) at `headingDeg`. */
export function place(b: StaticBuilder, x: number, y: number, z: number, headingDeg: number, fn: Draw): void {
  b.setFrame(x, y, z, headingDeg);
  fn(b);
}

/** Shipping container, 2.44 × 2.6 × 6.06 m. */
export const container = (color: number): Draw => (b) => b.box(0, 1.3, 0, 2.44, 2.6, 6.06, color, { jitter: 0.12 });

/** Large canvas tent: low walls with a pitched roof, 6 × 10 m. */
export const tent: Draw = (b) => {
  b.box(0, 0.8, 0, 6, 1.6, 10, CANVAS, { jitter: 0.08 });
  b.prism(0, 1.6, 0, 6.2, 10.2, 2.2, OLIVE);
};

/** Concrete jersey barrier, 3.5 m long across local X. */
export const jersey: Draw = (b) => b.box(0, 0.4, 0, 3.5, 0.8, 0.6, CONCRETE, { jitter: 0.1 });

/**
 * A straight run of HESCO barrier units (gabions) along local X from x0 to x1,
 * drawn unit by unit for the lumpy look but sharing one collider.
 */
export function hescoRun(b: StaticBuilder, x0: number, x1: number, z: number): void {
  const unit = 1.1;
  const n = Math.max(1, Math.round((x1 - x0) / unit));
  const step = (x1 - x0) / n;
  for (let i = 0; i < n; i++) b.box(x0 + step * (i + 0.5), 0.7, z, step * 0.97, 1.4, 1.1, HESCO, { jitter: 0.18, collide: false });
  b.collider((x0 + x1) / 2, 0.7, z, Math.abs(x1 - x0), 1.4, 1.1);
}

/** Sandbag wall along local X: courses of bags, one collider. */
export function sandbagWall(b: StaticBuilder, x0: number, x1: number, z: number, courses = 3): void {
  const rand = mulberry32(Math.round(x0 * 31 + z * 17));
  const bag = 0.7;
  for (let c = 0; c < courses; c++) {
    const off = (c % 2) * bag * 0.5;
    for (let x = x0 + off; x + bag <= x1 + 0.01; x += bag) {
      b.box(x + bag / 2, 0.15 + c * 0.27, z, bag * 0.95, 0.26, 0.42, SANDBAG, { jitter: 0.2, yawDeg: (rand() - 0.5) * 6, collide: false });
    }
  }
  b.collider((x0 + x1) / 2, (courses * 0.27) / 2 + 0.02, z, x1 - x0, courses * 0.27, 0.45);
}

/** Watchtower: four legs, a sandbagged platform at 6 m and a roof. */
export const watchtower: Draw = (b) => {
  for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) b.box(x, 3, z, 0.25, 6, 0.25, 0x6b5a45);
  b.box(0, 6.05, 0, 3.8, 0.2, 3.8, 0x6b5a45);
  for (const z of [-1.8, 1.8]) b.box(0, 6.55, z, 3.8, 0.8, 0.4, SANDBAG, { jitter: 0.15 });
  for (const x of [-1.8, 1.8]) b.box(x, 6.55, 0, 0.4, 0.8, 3.0, SANDBAG, { jitter: 0.15 });
  for (const x of [-1.7, 1.7]) for (const z of [-1.7, 1.7]) b.box(x, 7.5, z, 0.12, 1.9, 0.12, 0x6b5a45, { collide: false });
  b.box(0, 8.5, 0, 4.4, 0.15, 4.4, DARK_OLIVE);
};

/**
 * Forward operating base, ~80 × 64 m inside a HESCO wall, centred on the
 * builder frame. Entrances on the west (main road) and north (east road).
 * Helipad (a spawn point), tents, containers, watchtowers, a vehicle park
 * under camo netting, a radio mast, fuel drums. The vehicles themselves are
 * strike targets (strike/placements.ts), not part of the static scenery.
 */
export function buildBase(b: StaticBuilder, x: number, y: number, z: number): void {
  const W = 40;
  const D = 32;
  const at = (lx: number, lz: number, heading: number, fn: Draw) => place(b, x + lx, y, z + lz, heading, fn);

  // Perimeter: north/south walls run along X; west/east walls are drawn in a frame turned 90°.
  at(0, 0, 0, (bb) => {
    hescoRun(bb, -W, 6, -D); // north wall, gap for the north entrance from x 6 to 18
    hescoRun(bb, 18, W, -D);
    hescoRun(bb, -W, W, D); // south wall
  });
  at(0, 0, 90, (bb) => {
    // In this frame local X runs along world +Z, and local z = −(world x offset).
    hescoRun(bb, -D, D, -W); // east wall (world x = +W)
    hescoRun(bb, -D, -6, W); // west wall, gap for the main gate from z −6 to +6
    hescoRun(bb, 6, D, W);
  });

  // Main gate: sandbag positions and jersey barriers either side of the west entrance.
  at(-W - 4, -9, 90, (bb) => sandbagWall(bb, -2, 2, 0, 4));
  at(-W - 4, 9, 90, (bb) => sandbagWall(bb, -2, 2, 0, 4));
  at(-W - 9, -4, 90, jersey);
  at(-W - 9, 4, 90, jersey);

  // Watchtowers in two corners.
  at(-W + 3, -D + 3, 0, watchtower);
  at(W - 3, D - 3, 0, watchtower);

  // Helipad (spawn point "Base helipad" is at its centre).
  at(-14, -12, 0, (bb) => {
    bb.slab(-10, 10, -10, 10, 0.15, 0.3, CONCRETE, [], { jitter: 0.05 });
    bb.box(-2.2, 0.16, 0, 0.6, 0.02, 6, 0xeeeeee, { collide: false });
    bb.box(2.2, 0.16, 0, 0.6, 0.02, 6, 0xeeeeee, { collide: false });
    bb.box(0, 0.16, 0, 4.4, 0.02, 0.6, 0xeeeeee, { collide: false });
  });

  // Second helipad, in the north-east corner: the helicopter anyone can take sits on it (strike/stolenHeli.ts).
  at(18, -14, 0, (bb) => {
    bb.slab(-8, 8, -8, 8, 0.15, 0.3, CONCRETE, [], { jitter: 0.05 });
    // A yellow ring and an H.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      bb.box(Math.cos(a) * 6, 0.16, Math.sin(a) * 6, 0.4, 0.02, 2.4, 0xe0b020, { collide: false, yawDeg: (-a * 180) / Math.PI });
    }
    bb.box(-2, 0.16, 0, 0.6, 0.02, 5, 0xeeeeee, { collide: false });
    bb.box(2, 0.16, 0, 0.6, 0.02, 5, 0xeeeeee, { collide: false });
    bb.box(0, 0.16, 0, 4, 0.02, 0.6, 0xeeeeee, { collide: false });
  });

  // Tents in a row along the south side.
  for (const lx of [-28, -18, -8]) at(lx, 20, 0, tent);

  // Containers, one stacked.
  at(4, 22, 90, container(0x7a4b32));
  at(4, 25, 90, container(0x4f5b3a));
  at(10, 22, 90, container(0x3d5566));
  place(b, x + 4, y + 2.6, z + 22, 90, container(0x5c4a3a));

  // Vehicle park under camo netting (the tank and APC under it are targets).
  at(20, 10, 0, (bb) => {
    for (const px of [-7, 7]) for (const pz of [-5, 5]) bb.box(px, 2, pz, 0.15, 4, 0.15, 0x6b5a45);
    bb.box(0, 4.05, 0, 14.4, 0.1, 10.4, 0x3d4a2a, { jitter: 0.1 });
  });

  // Radio mast and a cluster of fuel drums.
  at(-34, -26, 0, (bb) => {
    bb.cylinder(0, 0, 0, 0.15, 22, STEEL);
    bb.box(0.6, 18, 0, 0.1, 1.4, 1.4, 0xdddddd, { collide: false });
  });
  at(32, -10, 0, (bb) => {
    for (let i = 0; i < 9; i++) bb.cylinder((i % 3) * 0.7, 0, Math.floor(i / 3) * 0.7, 0.3, 0.9, i % 2 ? OLIVE : 0x3d5566);
  });

  // Watchtowers in the other two corners too.
  at(-W + 3, D - 3, 0, watchtower);
  at(W - 3, -D + 3, 0, watchtower);

  // Razor wire coiled along the top of the whole perimeter (the gate gaps left open).
  at(0, 0, 0, (bb) => {
    razorWire(bb, -W, 6, -D);
    razorWire(bb, 18, W, -D);
    razorWire(bb, -W, W, D);
  });
  at(0, 0, 90, (bb) => {
    razorWire(bb, -D, D, -W);
    razorWire(bb, -D, -6, W);
    razorWire(bb, 6, D, W);
  });

  // Headquarters in the south-east: a two-storey block with the base's comms on its roof, a flagpole out front.
  at(26, 24, 0, headquarters);
  at(17, 18, 0, flagpole);
  // Generator and fuel tank beside it, behind a low sandbag wall.
  at(15.5, 25, 0, (bb) => {
    bb.box(0, 0.75, 0, 1.6, 1.5, 3, OLIVE, { jitter: 0.1 });
    bb.box(0, 1.55, -0.6, 0.12, 0.3, 0.12, 0x222222, { collide: false }); // exhaust
    bb.rod(0, 0.8, 2.6, 0.7, 2.2, 0x6e6e60, { pitchDeg: 90 });
    sandbagWall(bb, -1.5, 1.5, -2.1, 2);
  });

  // Barracks: two long prefab huts in the middle of the base.
  at(-14, 6, 0, barracks);
  at(2, 6, 0, barracks);

  // Gatehouse with a lifting barrier across the main gate.
  at(-36.5, -9.5, 0, gatehouse);
  at(-W + 1, 0, 0, (bb) => {
    bb.box(0, 0.6, -6, 0.4, 1.2, 0.4, 0xd0d0d0);
    // The barrier arm, red and white, across the gap (it doesn't stop anything: it's raised for traffic in spirit).
    for (let i = 0; i < 8; i++) bb.box(0, 1.1, -5.3 + i * 1.3 + 0.65, 0.12, 0.12, 1.3, i % 2 ? 0xeeeeee : 0xc02020, { collide: false });
  });

  // A sandbagged bunker in the north, by the old helipad.
  at(-4, -27, 0, bunker);

  // More fuel drums and a crate stack by the vehicle park.
  at(28, 0, 0, (bb) => {
    for (let i = 0; i < 6; i++) bb.cylinder((i % 3) * 0.7, 0, Math.floor(i / 3) * 0.7, 0.3, 0.9, i % 2 ? 0x3d5566 : OLIVE);
    bb.box(3, 0.45, 0, 1.2, 0.9, 1.2, 0x7a6a45, { jitter: 0.15 });
    bb.box(3, 1.3, 0.1, 1.1, 0.8, 1.1, 0x6e5f3d, { jitter: 0.15 });
    bb.box(4.3, 0.45, 0.3, 1.2, 0.9, 1.2, 0x7a6a45, { jitter: 0.15 });
  });
}

/** Coils of razor wire along the top of a HESCO run (local X from x0 to x1). */
function razorWire(b: StaticBuilder, x0: number, x1: number, z: number): void {
  const len = x1 - x0;
  b.rod((x0 + x1) / 2, 1.68, z, 0.22, len, 0x38393b, { rollDeg: 90, collide: false });
  // Pickets holding it, every few metres.
  for (let x = x0 + 1.5; x < x1; x += 4) b.box(x, 1.65, z, 0.05, 0.6, 0.05, 0x2a2b2d, { collide: false });
}

/** Two-storey prefab headquarters, 14 × 8 m, door and windows on the front (local −Z), aerials and a dish on the roof. */
const headquarters: Draw = (b) => {
  const PANEL = 0xa49a82;
  const TRIM = 0x6f6a5c;
  const GLASS = 0x2a3440;
  const front: Hole[] = [{ a0: -0.7, a1: 0.7, b0: 0, b1: 2.3 }];
  for (const x of [-5, -2.6, 2.6, 5]) front.push({ a0: x - 0.6, a1: x + 0.6, b0: 1.1, b1: 2.3 });
  for (const x of [-5, -2.6, 0, 2.6, 5]) front.push({ a0: x - 0.6, a1: x + 0.6, b0: 4.3, b1: 5.5 });
  const back: Hole[] = [-4, 0, 4].flatMap((x) => [{ a0: x - 0.6, a1: x + 0.6, b0: 1.1, b1: 2.3 }, { a0: x - 0.6, a1: x + 0.6, b0: 4.3, b1: 5.5 }]);
  b.wall('x', -4, -7, 7, 0, 6.8, 0.25, PANEL, front, { jitter: 0.05 });
  b.wall('x', 4, -7, 7, 0, 6.8, 0.25, PANEL, back, { jitter: 0.05 });
  b.wall('z', -7, -4, 4, 0, 6.8, 0.25, PANEL, [], { jitter: 0.05 });
  b.wall('z', 7, -4, 4, 0, 6.8, 0.25, PANEL, [], { jitter: 0.05 });
  // Glass in the windows, dark; a door and a step.
  for (const h of front.slice(1)) b.box((h.a0 + h.a1) / 2, (h.b0 + h.b1) / 2, -4.02, h.a1 - h.a0, h.b1 - h.b0, 0.05, GLASS, { collide: false });
  for (const h of back) b.box((h.a0 + h.a1) / 2, (h.b0 + h.b1) / 2, 4.02, h.a1 - h.a0, h.b1 - h.b0, 0.05, GLASS, { collide: false });
  b.box(0, 1.15, -3.95, 1.4, 2.3, 0.06, 0x3a3f36, { collide: false });
  b.box(0, 0.1, -4.6, 2.4, 0.2, 1.2, 0x9d9a93);
  // Floors, roof with a parapet, a band between the storeys.
  b.slab(-7, 7, -4, 4, 0.2, 0.2, 0x8a877f);
  b.slab(-7, 7, -4, 4, 3.5, 0.2, 0x8a877f);
  b.slab(-7, 7, -4, 4, 6.8, 0.25, TRIM);
  b.box(0, 3.45, -4.1, 14.3, 0.25, 0.1, TRIM, { collide: false });
  for (const z of [-4, 4]) b.box(0, 7.1, z, 14.2, 0.5, 0.2, TRIM);
  for (const x of [-7, 7]) b.box(x, 7.1, 0, 0.2, 0.5, 8, TRIM);
  // Air conditioners on the side wall, sandbags round the roof, an awning over the door.
  for (const y of [1.6, 4.8]) b.box(7.4, y, 1.5, 0.6, 0.7, 1, 0xd8d8d0, { jitter: 0.08 });
  b.box(0, 2.6, -4.7, 2.6, 0.1, 1.4, OLIVE, { collide: false });
  // Comms on the roof: two whip aerials, a mast and a satellite dish.
  for (const x of [-5.5, -4.6]) b.cylinder(x, 6.8, 2.5, 0.03, 4.5, 0x222222, { collide: false });
  b.cylinder(4.5, 6.8, 2, 0.08, 6, STEEL);
  b.box(4.5, 12, 2, 0.6, 0.06, 0.6, STEEL, { collide: false });
  b.rod(-2, 7.6, 1.5, 0.08, 0.9, STEEL, { collide: false });
  b.cylinder(-2, 8.1, 1.5, 0.9, 0.12, 0xcfcfc8, { pitchDeg: -35, collide: false });
};

/** A flagpole with a plain sand-and-olive pennant (no nation's flag). */
const flagpole: Draw = (b) => {
  b.cylinder(0, 0, 0, 0.07, 9, 0xbcbcbc);
  b.box(0.75, 8.4, 0, 1.4, 0.8, 0.03, 0xb9a37a, { collide: false });
  b.box(0.75, 8.1, 0, 1.4, 0.2, 0.031, DARK_OLIVE, { collide: false });
  b.box(0, 0.15, 0, 1.2, 0.3, 1.2, CONCRETE);
};

/** Prefab barracks hut, 12 × 5 m, a door each end and a row of windows down each side. */
const barracks: Draw = (b) => {
  const WALL = 0x7d7a5e;
  const side: Hole[] = [-4, -1.5, 1.5, 4].map((x) => ({ a0: x - 0.5, a1: x + 0.5, b0: 1.1, b1: 1.9 }));
  const end: Hole[] = [{ a0: -0.5, a1: 0.5, b0: 0, b1: 2.1 }];
  b.wall('x', -2.5, -6, 6, 0.3, 2.8, 0.15, WALL, side, { jitter: 0.06 });
  b.wall('x', 2.5, -6, 6, 0.3, 2.8, 0.15, WALL, side, { jitter: 0.06 });
  b.wall('z', -6, -2.5, 2.5, 0.3, 2.8, 0.15, WALL, end, { jitter: 0.06 });
  b.wall('z', 6, -2.5, 2.5, 0.3, 2.8, 0.15, WALL, end, { jitter: 0.06 });
  for (const h of side) for (const z of [-2.53, 2.53]) b.box((h.a0 + h.a1) / 2, 1.5, z, 1, 0.8, 0.04, 0x2a3440, { collide: false });
  b.slab(-6, 6, -2.5, 2.5, 0.3, 0.3, CONCRETE);
  b.prism(0, 2.8, 0, 12.4, 5.4, 0.9, DARK_OLIVE);
  // Steps up to each door.
  for (const x of [-6.5, 6.5]) b.box(x, 0.12, 0, 0.8, 0.24, 1.4, CONCRETE);
  // Sandbag blast walls along both sides.
  sandbagWall(b, -5.5, 5.5, -3.4, 3);
  sandbagWall(b, -5.5, 5.5, 3.4, 3);
};

/** Guard hut by the main gate: a small booth with windows all round and a flat roof. */
const gatehouse: Draw = (b) => {
  const holes = (len: number): Hole[] => [{ a0: -len / 2 + 0.4, a1: len / 2 - 0.4, b0: 1.1, b1: 2.0 }];
  b.wall('x', -1.5, -1.5, 1.5, 0, 2.5, 0.12, 0xb8b2a0, holes(3));
  b.wall('x', 1.5, -1.5, 1.5, 0, 2.5, 0.12, 0xb8b2a0, holes(3));
  b.wall('z', -1.5, -1.5, 1.5, 0, 2.5, 0.12, 0xb8b2a0, [{ a0: -0.45, a1: 0.45, b0: 0, b1: 2.0 }]);
  b.wall('z', 1.5, -1.5, 1.5, 0, 2.5, 0.12, 0xb8b2a0, holes(3));
  b.box(0, 2.6, 0, 3.6, 0.2, 3.6, DARK_OLIVE);
  sandbagWall(b, -2, 2, -2.3, 3);
};

/** Sandbagged bunker: thick bag walls, a log-and-sheet roof with bags on top, a firing slit at the front. */
const bunker: Draw = (b) => {
  sandbagWall(b, -2.5, 2.5, -2, 5);
  sandbagWall(b, -2.5, 2.5, 2, 5);
  b.pushFrame(0, 0, 0, 90);
  sandbagWall(b, -2, 2, -2.5, 5);
  sandbagWall(b, -2, 0.8, 2.5, 5);
  b.popFrame();
  b.box(0, 1.5, 0, 5.6, 0.2, 4.6, 0x6b5a45);
  for (let i = 0; i < 6; i++) b.box(-2.1 + i * 0.85, 1.72, 0, 0.8, 0.26, 4.4, SANDBAG, { jitter: 0.2, collide: false });
};

/**
 * Floodlight masts round the base, lit after dark like the street lamps:
 * returns where each lamp head is (and the floor it lights), drawing the
 * masts into `b` and the glowing lamp glass into `glass`.
 */
export function baseLights(b: StaticBuilder, glass: StaticBuilder, x: number, y: number, z: number): { head: Vector3; floor: number; pool: number }[] {
  const out: { head: Vector3; floor: number; pool: number }[] = [];
  const spots: [number, number][] = [
    [-30, -4],
    [0, -10],
    [30, -2],
    [-20, 26],
    [8, 14],
  ];
  for (const [lx, lz] of spots) {
    b.setFrame(x + lx, y, z + lz);
    glass.setFrame(x + lx, y, z + lz);
    b.cylinder(0, 0, 0, 0.12, 9, STEEL);
    b.box(0, 9.1, 0, 1.4, 0.12, 0.2, STEEL, { collide: false });
    for (const s of [-0.5, 0.5]) {
      b.box(s, 9.35, 0, 0.45, 0.4, 0.3, 0x2a2b2d, { collide: false });
      glass.box(s, 9.3, -0.16, 0.38, 0.3, 0.04, 0xfff3d8, { collide: false });
    }
    out.push({ head: b.toWorld(0, 9.2, 0), floor: y, pool: 16 });
  }
  return out;
}

/**
 * Road checkpoint: a chicane of jersey barriers across the road and a sandbag
 * position at the roadside. Drawn at the builder frame, with local −Z along
 * the road. Its vehicles and guards are strike targets.
 */
export function buildCheckpoint(b: StaticBuilder, x: number, y: number, z: number, headingDeg: number): void {
  const at = (lx: number, lz: number, fn: Draw) => {
    const h = (-headingDeg * Math.PI) / 180;
    // Rotate the local offset by the checkpoint heading (same convention as setFrame).
    place(b, x + lx * Math.cos(h) + lz * Math.sin(h), y, z - lx * Math.sin(h) + lz * Math.cos(h), headingDeg, fn);
  };
  at(-1.8, -7, jersey);
  at(1.8, 0, jersey);
  at(-1.8, 7, jersey);
  at(7, 0, (bb) => {
    sandbagWall(bb, -1.8, 1.8, -1.6, 4);
    sandbagWall(bb, -1.8, 1.8, 1.6, 4);
    bb.box(0, 2.0, 0, 4.2, 0.12, 4.2, DARK_OLIVE);
    for (const px of [-1.9, 1.9]) for (const pz of [-1.6, 1.6]) bb.box(px, 1.5, pz, 0.12, 1, 0.12, 0x6b5a45, { collide: false });
  });
}
