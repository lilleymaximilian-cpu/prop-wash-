import { mulberry32, type Hole, type StaticBuilder } from '../builder';

/** Top of each floor slab: ground, 1st, 2nd, roof. The ground storey is tall enough for a race gate. */
const LEVEL_Y = [0.15, 5.2, 8.8, 12.4] as const;
const SLAB = 0.3;
const level = (i: number) => LEVEL_Y[i] ?? 0;
const X0 = -10;
const X1 = 10;
const Z0 = -8;
const Z1 = 8;
/** Column grid. The middle bay along X is 6.7 m wide so the gate fits through the ground floor. */
const COLS_X = [-10, -3.35, 3.35, 10];
const COLS_Z = [-8, 0, 8];

const CONCRETE = 0x9d9a93;
const DARK_CONCRETE = 0x7e7b75;
const BRICK = 0x9c5b45;
const GRAFFITI = [0xe63946, 0x2a9d8f, 0xf4a261, 0x8338ec, 0x3a86ff];

/** Bay (cell) of the 4 × 4 slab grid, as a hole. Cells are 5 m (X) by 4 m (Z). */
const cell = (i: number, j: number): Hole => ({ a0: X0 + i * 5, a1: X0 + (i + 1) * 5, b0: Z0 + j * 4, b1: Z0 + (j + 1) * 4 });

/**
 * Bando: an abandoned, unfinished 3-storey concrete frame, 20 × 16 m, 12.4 m tall.
 * Open floors on columns, a stair void and collapsed bays to dive through,
 * some brick infill walls with window holes, a ramp, rubble and graffiti.
 */
export function buildBando(b: StaticBuilder): void {
  const rand = mulberry32(42);

  // Ground slab and three suspended slabs (the top one is the roof), each with holes.
  b.slab(X0, X1, Z0, Z1, 0.15, 0.3, DARK_CONCRETE);
  const holesByLevel: Hole[][] = [
    [cell(0, 0), cell(3, 3)], // 1st floor: stair void + collapsed corner
    [cell(0, 0), cell(2, 1), cell(1, 3)], // 2nd floor
    [cell(0, 0), cell(1, 1), cell(2, 2), cell(3, 0)], // roof: badly broken
  ];
  holesByLevel.forEach((holes, i) => b.slab(X0, X1, Z0, Z1, level(i + 1), SLAB, CONCRETE, holes, { jitter: 0.1 }));

  // Columns, storey by storey, so each one stops under the slab above.
  for (let lv = 0; lv < 3; lv++) {
    const y0 = level(lv);
    const y1 = level(lv + 1) - SLAB;
    for (const x of COLS_X) for (const z of COLS_Z) b.box(x, (y0 + y1) / 2, z, 0.5, y1 - y0, 0.5, CONCRETE, { jitter: 0.12 });
  }
  // Rebar stubs sticking up from the roof columns (visual only).
  for (const x of COLS_X) for (const z of COLS_Z) b.box(x, level(3) + 0.5, z, 0.05, 1, 0.05, 0x5a3a2a, { collide: false });

  // Brick infill on a few perimeter bays, with window holes.
  const win = (a: number): Hole => ({ a0: a - 0.8, a1: a + 0.8, b0: 1.0, b1: 2.4 });
  for (let lv = 0; lv < 3; lv++) {
    const y0 = level(lv);
    const y1 = level(lv + 1) - SLAB;
    // West face on every storey; window holes in each bay.
    b.wall('z', X0, Z0 + 0.25, Z1 - 0.25, y0, y1, 0.25, BRICK, [win(-4 + 0), win(4)].map((h) => ({ ...h, b0: h.b0 + y0, b1: h.b1 + y0 })), { jitter: 0.15 });
    // A partial east wall on upper storeys only.
    if (lv > 0) b.wall('z', X1, 0.25, Z1 - 0.25, y0, y1, 0.25, BRICK, [{ a0: 3, a1: 4.6, b0: y0 + 1, b1: y0 + 2.4 }], { jitter: 0.15 });
  }
  // A ruined, half-height wall on the 2nd floor north edge.
  b.wall('x', Z0, -3.1, 3.1, level(2), level(2) + 1.2, 0.25, BRICK, [], { jitter: 0.2 });

  // Ramp from the ground up into the 1st-floor stair void.
  b.box(X0 + 2.5, 2.6, Z0 + 2, 1.6, 0.25, 6.8, DARK_CONCRETE, { pitchDeg: 50 });

  // Rubble on the ground floor and around the outside.
  for (let i = 0; i < 18; i++) {
    const x = X0 - 3 + rand() * 26;
    const z = Z0 - 3 + rand() * 22;
    if (Math.abs(x) < 3) continue; // keep the gate line (along Z through the middle) clear
    const s = 0.3 + rand() * 0.9;
    b.box(x, 0.15 + s / 3, z, s * 1.4, s * 0.6, s, CONCRETE, { yawDeg: rand() * 90, rollDeg: rand() * 20, jitter: 0.3 });
  }

  // Graffiti panels (thin, visual only) on columns and the brick wall.
  for (let i = 0; i < 10; i++) {
    const col = GRAFFITI[i % GRAFFITI.length] ?? 0xffffff;
    const x = COLS_X[i % COLS_X.length] ?? 0;
    const z = COLS_Z[i % COLS_Z.length] ?? 0;
    const y = level(i % 3) + 0.8;
    b.box(x + 0.26, y, z, 0.02, 0.9 + rand(), 0.45, col, { collide: false });
  }
  b.box(X0 - 0.14, 1.6, -2, 0.02, 1.4, 3.2, GRAFFITI[0] ?? 0xffffff, { collide: false });
  b.box(X0 - 0.14, 1.4, 5, 0.02, 1.1, 2.4, GRAFFITI[3] ?? 0xffffff, { collide: false });
}
