import type { StaticBuilder, Hole } from '../builder';

const L = 48; // length along local X
const W = 26; // width along local Z
const H = 10; // wall height
const T = 0.3; // wall thickness

const WALL = 0x7d8a8f;
const RUST = 0x8a5a3c;
const BOARD = 0x6b5a45;
const STEEL = 0x4a4f55;
const CONCRETE = 0x9a978f;
const CRATE = 0xa07a4a;

/**
 * Abandoned warehouse, 48 × 26 m, centred on the builder's frame. Long axis
 * along local X. Big doors at both ends (the east one with its shutter half
 * down), rows of broken windows high on the long walls (a few boarded up), a
 * collapsed section of the south wall, skylight holes in the roof, steel
 * columns, roof beams, a mezzanine catwalk and stacked crates.
 */
export function buildWarehouse(b: StaticBuilder): void {
  // Floor slab.
  b.slab(-L / 2, L / 2, -W / 2, W / 2, 0.1, 0.4, CONCRETE, [], { jitter: 0.05 });

  // Long walls: windows every 6 m between 5.5 and 8 m up.
  const windows: Hole[] = [];
  for (let x = -21; x <= 21; x += 6) windows.push({ a0: x - 1.5, a1: x + 1.5, b0: 5.5, b1: 8 });
  // North wall: all windows broken out.
  b.wall('x', -W / 2, -L / 2, L / 2, 0, H, T, WALL, windows, { jitter: 0.15 });
  // South wall: windows plus a collapsed section big enough to fly through.
  const collapse: Hole = { a0: 8, a1: 13, b0: 0.1, b1: 3.8 };
  b.wall('x', W / 2, -L / 2, L / 2, 0, H, T, WALL, [...windows, collapse], { jitter: 0.15 });
  // Board up a few south windows (the rest are open).
  for (const x of [-15, 3, 21]) b.box(x, 6.75, W / 2 - 0.05, 3, 2.5, 0.1, BOARD, { jitter: 0.2 });
  // Rubble from the collapse.
  b.box(10, 0.4, W / 2 + 1.2, 2.2, 0.7, 1.4, WALL, { yawDeg: 20, rollDeg: 8, jitter: 0.2 });
  b.box(12.5, 0.3, W / 2 + 2, 1.4, 0.5, 1.1, WALL, { yawDeg: -35, jitter: 0.2 });

  // End walls: 6 m wide doors. West fully open; east shutter half down (opening 4.5 m high).
  const door: Hole = { a0: -3, a1: 3, b0: 0.1, b1: 6.5 };
  const endWindows: Hole[] = [
    { a0: -9.5, a1: -6.5, b0: 5.5, b1: 8 },
    { a0: 6.5, a1: 9.5, b0: 5.5, b1: 8 },
  ];
  b.wall('z', -L / 2, -W / 2, W / 2, 0, H, T, WALL, [door, ...endWindows], { jitter: 0.15 });
  b.wall('z', L / 2, -W / 2, W / 2, 0, H, T, WALL, [door, ...endWindows], { jitter: 0.15 });
  b.box(L / 2 - 0.05, 5.5, 0, 0.12, 2, 6, RUST, { jitter: 0.1 }); // shutter, 4.5–6.5 m

  // Roof: 6 × 6.5 m panels on top of the walls, with three missing (skylight holes).
  const missing = new Set(['1,1', '4,2', '6,1']);
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 4; j++) {
      if (missing.has(`${i},${j}`)) continue;
      b.box(-L / 2 + 3 + i * 6, H + 0.1, -W / 2 + 3.25 + j * 6.5, 6, 0.2, 6.5, RUST, { jitter: 0.25 });
    }
  }
  // Roof beams across the width, every 6 m.
  for (let x = -18; x <= 18; x += 6) b.box(x, H - 0.4, 0, 0.3, 0.6, W - T, STEEL);

  // Two rows of steel columns, leaving the centre aisle clear for the gate.
  for (const x of [-12, 0, 12]) for (const z of [-6, 6]) b.box(x, H / 2, z, 0.4, H, 0.4, STEEL);

  // Mezzanine catwalk along the north wall at 4.5 m, with a railing and legs.
  b.box(0, 4.4, -W / 2 + 1.6, 40, 0.2, 2.9, STEEL);
  b.box(0, 5.4, -W / 2 + 3, 40, 0.06, 0.06, STEEL);
  for (let x = -20; x <= 20; x += 5) {
    b.box(x, 2.2, -W / 2 + 3, 0.15, 4.4, 0.15, STEEL);
    b.box(x, 4.95, -W / 2 + 3, 0.05, 0.9, 0.05, STEEL, { collide: false });
  }

  // Crate stacks and pallets along the south side.
  const crates: [number, number, number][] = [
    [-20, 0, 9], [-18.6, 0, 9], [-20, 1.3, 9], [-19.3, 0, 10.4],
    [16, 0, 9.5], [17.4, 0, 9.5], [16.7, 1.3, 9.5], [-6, 0, 10.5],
  ];
  for (const [x, y, z] of crates) b.box(x, 0.75 + y, z, 1.3, 1.3, 1.3, CRATE, { jitter: 0.25, yawDeg: (x * 7) % 15 });
  b.box(4, 0.25, 9, 1.2, 0.15, 1, CRATE, { jitter: 0.2 });
  b.box(-10, 0.25, -9, 1.2, 0.15, 1, CRATE, { jitter: 0.2, yawDeg: 30 });
}
