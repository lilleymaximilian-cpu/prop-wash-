import { mulberry32, type StaticBuilder } from '../builder';

/*
 * Military props and the forward operating base. Everything is generic and
 * fictional: no insignia, nations or real-world units.
 *
 * Vehicle and prop functions draw at the builder's current frame
 * (local −Z = the way the vehicle faces); use place() to position one.
 */

const OLIVE = 0x4b5320;
const DARK_OLIVE = 0x3a4019;
const TAN = 0xa89566;
const CANVAS = 0x6b6a45;
const TIRE = 0x1c1c1c;
const GLASS = 0x1f2a30;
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

/** 6×6 cargo truck with a canvas-covered bed. ~8 m long. */
export const truck: Draw = (b) => {
  b.box(0, 1.0, 0, 2.2, 0.4, 7.6, DARK_OLIVE);
  b.box(0, 1.95, -2.9, 2.4, 1.5, 2.0, OLIVE, { jitter: 0.1 });
  b.box(0, 1.45, -4.15, 2.3, 0.8, 0.6, OLIVE, { jitter: 0.1 });
  b.box(0, 2.25, -3.91, 2.0, 0.6, 0.05, GLASS, { collide: false });
  b.box(0, 1.6, 1.3, 2.5, 0.8, 5, OLIVE, { jitter: 0.1 });
  b.box(0, 2.7, 1.3, 2.45, 1.4, 4.9, CANVAS, { jitter: 0.1 });
  for (const z of [-3.1, 0.9, 2.5]) for (const x of [-1.1, 1.1]) b.rod(x, 0.55, z, 0.55, 0.4, TIRE, { rollDeg: 90, collide: false });
};

/** Eight-wheeled armoured personnel carrier hull. ~7.5 m long. Its turret is apcTurret. */
export const apcHull: Draw = (b) => {
  b.box(0, 1.6, 0.3, 2.9, 1.6, 6.6, TAN, { jitter: 0.08 });
  b.box(0, 1.45, -3.4, 2.9, 1.3, 1.2, TAN, { pitchDeg: 35, jitter: 0.08 });
  for (const z of [-2.6, -1.1, 1.0, 2.5]) for (const x of [-1.3, 1.3]) b.rod(x, 0.6, z, 0.6, 0.45, TIRE, { rollDeg: 90, collide: false });
};

/** The APC's small turret and cannon, in hull coordinates. */
export const apcTurret: Draw = (b) => {
  b.box(0, 2.7, -0.3, 1.4, 0.6, 1.7, TAN, { jitter: 0.08 });
  b.rod(0, 2.75, -2.1, 0.07, 2.2, STEEL, { pitchDeg: -90, collide: false });
};

/** Main battle tank hull on tracks. ~7 m long. Its turret is tankTurret. */
export const tankHull: Draw = (b) => {
  for (const x of [-1.55, 1.55]) b.box(x, 0.6, 0, 0.75, 1.1, 7.0, 0x2a2a24, { jitter: 0.05 });
  b.box(0, 1.2, 0.2, 3.4, 0.9, 6.4, 0x5a5e3a, { jitter: 0.06 });
  b.box(0, 1.25, -3.4, 3.3, 0.8, 1.0, 0x5a5e3a, { pitchDeg: 28, jitter: 0.06 });
  for (const x of [-1.75, 1.75]) b.box(x, 1.05, 0, 0.08, 0.6, 6.8, 0x50543a, { collide: false }); // side skirts
};

/** The tank's turret, long gun and commander's hatch, in hull coordinates. */
export const tankTurret: Draw = (b) => {
  b.box(0, 2.05, 0.5, 2.6, 0.8, 3.2, 0x5a5e3a, { jitter: 0.06 });
  b.box(0, 2.05, -1.35, 2.2, 0.7, 0.6, 0x5a5e3a, { pitchDeg: -20 });
  b.rod(0, 2.1, -3.9, 0.1, 5, 0x4a4d30, { pitchDeg: -90, collide: false });
  b.box(0.6, 2.6, 1.0, 0.7, 0.3, 0.7, 0x4a4d30);
};

/** Open-topped light utility vehicle with a roll bar. ~4.6 m long; seats are open, so its crew can be hit. */
export const jeep: Draw = (b) => {
  b.box(0, 0.75, 0, 1.9, 0.5, 4.5, OLIVE, { jitter: 0.08 });
  b.box(0, 1.15, -1.5, 1.8, 0.35, 1.4, OLIVE, { jitter: 0.08 }); // bonnet
  b.box(0, 1.5, -0.75, 1.7, 0.5, 0.05, GLASS, { pitchDeg: -15 });
  b.box(0, 1.05, 0.2, 1.7, 0.15, 0.6, DARK_OLIVE); // seat bench
  b.box(0, 1.05, 1.4, 1.7, 0.15, 0.6, DARK_OLIVE);
  for (const x of [-0.85, 0.85]) b.box(x, 1.6, 0.8, 0.08, 1.1, 0.08, STEEL);
  b.box(0, 2.15, 0.8, 1.78, 0.08, 0.08, STEEL); // roll bar
  for (const z of [-1.5, 1.5]) for (const x of [-0.95, 0.95]) b.rod(x, 0.42, z, 0.42, 0.3, TIRE, { rollDeg: 90, collide: false });
};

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
