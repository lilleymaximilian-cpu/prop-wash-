import type { StaticBuilder } from '../builder';

/**
 * A safe house: a single-storey brick house, 14 × 10 m, front door at local
 * −Z under a porch canopy, with a pitched tiled roof, chimney, gutters and a
 * walled front garden. Inside: a hallway from the front door, a living room
 * (front left), a bedroom (front right) and a kitchen across the back, all
 * furnished and stocked for a siege. Every opening (the front door and the
 * windows) can be boarded up in zombie mode; their positions are shared with
 * the barricade code.
 */
export const SAFE_W = 7; // half width (local X)
export const SAFE_D = 5; // half depth (local Z)
export const SAFE_H = 3.2; // eaves height

/** An opening in the shell, in the house's frame: centre along the wall, outward normal, size. */
export interface SafeOpening {
  /** Centre (local x, z) in the wall plane. */
  x: number;
  z: number;
  /** Outward unit normal (local). */
  nx: number;
  nz: number;
  /** Half width along the wall, and sill / head heights. */
  half: number;
  y0: number;
  y1: number;
  door: boolean;
}

export const SAFE_OPENINGS: SafeOpening[] = [
  { x: 0, z: -SAFE_D, nx: 0, nz: -1, half: 0.6, y0: 0, y1: 2.15, door: true },
  { x: -4, z: -SAFE_D, nx: 0, nz: -1, half: 0.9, y0: 0.9, y1: 2.2, door: false },
  { x: 4, z: -SAFE_D, nx: 0, nz: -1, half: 0.9, y0: 0.9, y1: 2.2, door: false },
  { x: -SAFE_W, z: -2.3, nx: -1, nz: 0, half: 0.75, y0: 0.9, y1: 2.2, door: false },
  { x: SAFE_W, z: -2.3, nx: 1, nz: 0, half: 0.75, y0: 0.9, y1: 2.2, door: false },
  { x: -SAFE_W, z: 2.8, nx: -1, nz: 0, half: 0.6, y0: 1.1, y1: 2.2, door: false },
  { x: -3.5, z: SAFE_D, nx: 0, nz: 1, half: 0.9, y0: 1.0, y1: 2.2, door: false },
  { x: 3.5, z: SAFE_D, nx: 0, nz: 1, half: 0.9, y0: 0.9, y1: 2.2, door: false },
];

/** Where the ammo crate and the perk cabinet stand (local x, z). */
export const SAFE_AMMO = { x: 6.2, z: 4.3 };
export const SAFE_PERK = { x: -6.3, z: -4.3 };

const BRICK = 0x9a5a44;
const BRICK_DK = 0x7c4636;
const QUOIN = 0xc9b79a;
const PLINTH = 0x6f6a63;
const PLASTER = 0xd8cfbf;
const PLASTER_2 = 0xc9d3cf;
const PLASTER_3 = 0xd9c9a8;
const ROOF = 0x4a4c52;
const RIDGE = 0x3a3c41;
const FLOOR = 0x7a6248;
const TILE_FLOOR = 0xb9b3a8;
const CARPET = 0x5c6670;
const TRIM = 0xeeeae2;
const WOOD = 0x6b4f36;
const WOOD_LT = 0x9c7a55;
const FABRIC = 0x56677a;
const FABRIC_2 = 0x7a5a4a;
const METAL = 0x8c9196;
const DARK = 0x1b1d20;
const OLIVE = 0x4b5320;
const T = 0.25;
const nc = { collide: false } as const;

export function buildSafeHouse(b: StaticBuilder, perkColour = 0x888888): void {
  const W = SAFE_W;
  const D = SAFE_D;
  const H = SAFE_H;
  const F = 0.15; // floor top

  // ---- Shell ----
  b.slab(-W, W, -D, D, F, 0.45, FLOOR);
  b.box(0, F / 2, 0, W * 2 + 0.2, F + 0.02, D * 2 + 0.2, PLINTH, nc); // plinth band
  const holes = (along: 'x' | 'z', side: number) =>
    SAFE_OPENINGS.filter((o) => (along === 'x' ? o.nz === side : o.nx === side)).map((o) => {
      const c = along === 'x' ? o.x : o.z;
      return { a0: c - o.half, a1: c + o.half, b0: o.y0 + F, b1: o.y1 + F };
    });
  b.wall('x', -D, -W, W, 0, H, T, BRICK, holes('x', -1));
  b.wall('x', D, -W, W, 0, H, T, BRICK, holes('x', 1));
  b.wall('z', -W, -D, D, 0, H, T, BRICK, holes('z', -1));
  b.wall('z', W, -D, D, 0, H, T, BRICK, holes('z', 1));
  // Plaster lining on the inside faces, so the rooms are painted, not bare brick.
  const IN = T / 2 + 0.012;
  b.wall('x', -D + IN, -W + 0.15, W - 0.15, F, H, 0.02, PLASTER, holes('x', -1), nc);
  b.wall('x', D - IN, -W + 0.15, W - 0.15, F, H, 0.02, PLASTER, holes('x', 1), nc);
  b.wall('z', -W + IN, -D + 0.15, D - 0.15, F, H, 0.02, PLASTER, holes('z', -1), nc);
  b.wall('z', W - IN, -D + 0.15, D - 0.15, F, H, 0.02, PLASTER, holes('z', 1), nc);
  // Plinth course, a darker brick band at sill height, and pale stone quoins at the corners.
  for (const z of [-D, D]) {
    b.box(0, 0.25, z + Math.sign(z) * 0.14, W * 2 + 0.3, 0.3, 0.04, PLINTH, nc);
    b.box(0, H - 0.18, z + Math.sign(z) * 0.135, W * 2 + 0.26, 0.14, 0.03, BRICK_DK, nc);
  }
  for (const x of [-W, W]) {
    b.box(x + Math.sign(x) * 0.14, 0.25, 0, 0.04, 0.3, D * 2 + 0.3, PLINTH, nc);
    b.box(x + Math.sign(x) * 0.135, H - 0.18, 0, 0.03, 0.14, D * 2 + 0.26, BRICK_DK, nc);
  }
  for (const x of [-W, W]) for (const z of [-D, D]) {
    for (let k = 0; k < 7; k++) {
      const y = 0.55 + k * 0.4;
      const big = k % 2 === 0;
      b.box(x + Math.sign(x) * 0.02, y, z + Math.sign(z) * 0.02, big ? 0.34 : 0.3, 0.32, big ? 0.3 : 0.34, QUOIN, nc);
    }
  }

  // Window and door surrounds: uPVC frames inside each opening, stone sills, soldier-course heads.
  for (const o of SAFE_OPENINGS) {
    const alongX = o.nz !== 0;
    const w = o.half * 2;
    const at = (u: number, y: number, out: number, su: number, sy: number, so: number, col: number) =>
      b.box(o.x + (alongX ? u : 0) + o.nx * out, y, o.z + (alongX ? 0 : u) + o.nz * out, alongX ? su : so, sy, alongX ? so : su, col, nc);
    at(0, o.y1 + F + 0.12, 0.13, w + 0.3, 0.2, 0.04, BRICK_DK); // brick head
    if (!o.door) {
      at(0, o.y0 + F - 0.04, 0.16, w + 0.25, 0.07, 0.16, QUOIN); // sill
      for (const u of [-o.half + 0.03, o.half - 0.03]) at(u, (o.y0 + o.y1) / 2 + F, 0, 0.06, o.y1 - o.y0, 0.27, TRIM);
      at(0, o.y1 + F - 0.03, 0, w, 0.06, 0.27, TRIM);
      at(0, o.y0 + F + 0.03, 0, w, 0.06, 0.27, TRIM);
    } else {
      for (const u of [-o.half - 0.04, o.half + 0.04]) at(u, (o.y1 + F) / 2, 0, 0.08, o.y1 + F, 0.3, TRIM);
      at(0, o.y1 + F + 0.02, 0, w + 0.16, 0.08, 0.3, TRIM);
    }
  }

  // ---- Roof: gable ends front and back, ridge tiles, fascia, gutters, downpipes, chimney ----
  const rise = 2.4;
  b.slab(-W, W, -D, D, H + 0.1, 0.12, PLASTER); // ceiling
  b.prism(0, H + 0.1, 0, W * 2 + 0.7, D * 2 + 0.7, rise, ROOF);
  b.box(0, H + 0.1 + rise + 0.04, 0, 0.26, 0.14, D * 2 + 0.8, RIDGE, nc);
  for (let k = 1; k < 6; k++) {
    const t = k / 6;
    for (const s of [-1, 1]) b.box(s * (W + 0.35) * (1 - t), H + 0.12 + rise * t, 0, 0.05, 0.035, D * 2 + 0.72, RIDGE, nc); // tile courses
  }
  for (const x of [-W - 0.38, W + 0.38]) {
    b.box(x, H + 0.04, 0, 0.06, 0.22, D * 2 + 0.75, TRIM, nc); // fascia
    b.box(x + Math.sign(x) * 0.07, H + 0.02, 0, 0.12, 0.1, D * 2 + 0.75, DARK, nc); // gutter
    for (const z of [-D + 0.4, D - 0.4]) b.box(x, H / 2, z, 0.08, H, 0.08, DARK, nc); // downpipes
  }
  b.box(3.2, H + rise + 0.2, 1.6, 0.8, 2.2, 0.6, BRICK); // chimney
  b.box(3.2, H + rise + 1.33, 1.6, 0.9, 0.08, 0.7, QUOIN, nc);
  for (const x of [3.05, 3.35]) b.box(x, H + rise + 1.48, 1.6, 0.13, 0.25, 0.13, 0x8a5a3a, nc); // pots
  b.box(-4.2, H + 1.7, -1.6, 0.06, 0.06, 0.4, METAL, nc); // satellite dish arm
  b.box(-4.2, H + 1.75, -1.85, 0.55, 0.5, 0.06, 0xd6d8d8, nc);

  // ---- Porch: canopy on brackets, outside light, house number, step ----
  b.box(0, 2.62 + F, -D - 0.55, 2.2, 0.1, 1.1, TRIM, nc);
  b.box(0, 2.72 + F, -D - 0.55, 2.3, 0.06, 1.2, ROOF, nc);
  for (const x of [-0.95, 0.95]) b.box(x, 2.35 + F, -D - 0.3, 0.08, 0.5, 0.6, TRIM, nc);
  b.box(0.95, 1.9 + F, -D - 0.15, 0.16, 0.24, 0.1, DARK, nc);
  b.box(0.95, 1.9 + F, -D - 0.21, 0.1, 0.14, 0.02, 0xffe6a8, nc);
  b.box(-1.05, 1.6 + F, -D - 0.14, 0.3, 0.2, 0.02, 0x1e2a3a, nc);
  b.box(0, 0.1, -D - 0.45, 1.8, 0.2, 0.9, 0x9a978f);

  // ---- Front garden: low brick wall with a gap, path, hedge, wheelie bins ----
  const GZ = -D - 3.2;
  for (const s of [-1, 1]) {
    b.box(s * (W * 0.5 + 0.7), 0.4, GZ, W - 1.4, 0.8, 0.3, BRICK);
    b.box(s * (W * 0.5 + 0.7), 0.84, GZ, W - 1.3, 0.08, 0.36, QUOIN, nc);
    b.box(s * 1.1, 0.55, GZ, 0.4, 1.1, 0.4, BRICK);
    b.box(s * 1.1, 1.13, GZ, 0.46, 0.08, 0.46, QUOIN, nc);
    b.box(s * (W - 0.1), 0.4, GZ / 2 - D / 2, 0.3, 0.8, -GZ - D, BRICK);
  }
  b.box(0, 0.05, (GZ - D) / 2, 1.4, 0.1, -GZ - D - 0.9, 0x9a978f, nc); // path
  for (const x of [-4.8, -3.4]) b.box(x, 0.5, GZ + 0.6, 1.2, 0.9, 0.6, 0x3c5a2c, nc); // hedge
  b.box(-3.2, 0.5, GZ + 0.6, 4.6, 0.95, 0.65, 0x3c5a2c, nc);
  for (const [x, col] of [[4.6, 0x2b2d30], [5.5, 0x2c4f7a]] as const) {
    b.box(x, 0.55, GZ + 0.7, 0.62, 1.05, 0.72, col);
    b.box(x, 1.1, GZ + 0.66, 0.66, 0.06, 0.78, col, nc);
    b.box(x, 0.08, GZ + 1.02, 0.5, 0.16, 0.1, DARK, nc); // wheels
  }

  // ---- Inside: hallway walls, kitchen across the back ----
  // Back wall of the front rooms (z = 0.6) with doorways into the kitchen.
  b.wall('x', 0.6, -W, W, F, H, 0.14, PLASTER, [{ a0: -4.6, a1: -3.6, b0: F, b1: 2.2 + F }, { a0: -0.6, a1: 0.6, b0: F, b1: 2.2 + F }, { a0: 3.6, a1: 4.6, b0: F, b1: 2.2 + F }]);
  // Hallway walls either side of the front door, each with a doorway into its room.
  for (const s of [-1, 1]) b.wall('z', s * 1.2, -D, 0.6, F, H, 0.12, PLASTER, [{ a0: -2.6, a1: -1.7, b0: F, b1: 2.2 + F }]);
  // Floors: carpet in the rooms, tiles in the hall and kitchen; skirting.
  b.box(-4.1, F + 0.01, -2.2, 5.6, 0.02, 5.2, CARPET, nc);
  b.box(4.1, F + 0.01, -2.2, 5.6, 0.02, 5.2, 0x6b5a6e, nc);
  b.box(0, F + 0.01, 2.8, W * 2 - 0.5, 0.02, 4.2, TILE_FLOOR, nc);
  b.box(0, F + 0.01, -2.2, 2.2, 0.02, 5.2, TILE_FLOOR, nc);
  for (const z of [-D + 0.15, D - 0.15]) b.box(0, F + 0.06, z, W * 2 - 0.3, 0.1, 0.03, TRIM, nc);
  for (const x of [-W + 0.15, W - 0.15]) b.box(x, F + 0.06, 0, 0.03, 0.1, D * 2 - 0.3, TRIM, nc);
  // Paint the room walls their own colours (thin panels just inside the brick).
  b.wall('x', -D + IN + 0.015, -6.85, -1.35, F, H, 0.02, PLASTER_2, holes('x', -1), nc);
  b.wall('x', -D + IN + 0.015, 1.35, 6.85, F, H, 0.02, PLASTER_3, holes('x', -1), nc);
  // Ceiling lights: a pendant in each room.
  for (const [x, z] of [[-4.1, -2.2], [4.1, -2.2], [0, 2.8], [-4.5, 2.8], [4.5, 2.8], [0, -2.5]] as const) {
    b.box(x, H - 0.25, z, 0.02, 0.4, 0.02, DARK, nc);
    b.box(x, H - 0.5, z, 0.3, 0.16, 0.3, 0xf3e7c2, nc);
  }

  // ---- Living room (front left) ----
  b.box(-4.3, 0.37, -1.1, 2.6, 0.45, 0.95, FABRIC); // sofa seat
  b.box(-4.3, 0.85, -0.72, 2.6, 0.6, 0.22, FABRIC, nc); // back
  for (const x of [-5.55, -3.05]) b.box(x, 0.62, -1.1, 0.22, 0.55, 0.95, FABRIC, nc); // arms
  for (const x of [-4.9, -3.7]) b.box(x, 0.64, -1.0, 1.05, 0.12, 0.75, 0x667a8f, nc); // cushions
  b.box(-6.2, 0.45, -2.8, 0.9, 0.6, 0.9, FABRIC_2); // armchair
  b.box(-6.55, 0.9, -2.8, 0.22, 0.6, 0.9, FABRIC_2, nc);
  b.box(-4.3, F + 0.02, -2.4, 3.0, 0.02, 2.0, 0x8a3a32, nc); // rug
  b.box(-4.3, 0.42, -2.4, 1.2, 0.06, 0.65, WOOD_LT); // coffee table
  for (const x of [-4.8, -3.8]) for (const z of [-2.65, -2.15]) b.box(x, 0.28, z, 0.05, 0.28, 0.05, WOOD_LT, nc);
  b.box(-4.3, 0.47, -2.4, 0.3, 0.04, 0.22, 0x3a7a9a, nc); // magazine
  b.box(-4.3, 0.45, -4.55, 1.8, 0.6, 0.45, WOOD); // TV unit
  b.box(-4.3, 1.15, -4.62, 1.4, 0.8, 0.06, DARK, nc); // TV
  b.box(-4.3, 1.15, -4.59, 1.3, 0.7, 0.01, 0x22333f, nc);
  b.box(-2.0, 1.0, -4.6, 0.9, 1.7, 0.35, WOOD); // bookshelf
  for (let k = 0; k < 4; k++) {
    b.box(-2.0, 0.4 + k * 0.42, -4.48, 0.86, 0.03, 0.3, WOOD_LT, nc);
    for (let i = 0; i < 6; i++) b.box(-2.32 + i * 0.13, 0.55 + k * 0.42, -4.5, 0.08, 0.25, 0.22, [0x8a3a32, 0x2c4f7a, 0x3c5a2c, 0xd8c98a][(i + k) % 4]!, nc);
  }
  b.box(-6.85, 1.6, -0.4, 0.03, 0.6, 0.9, 0x2a3a2a, nc); // map pinned to the wall
  // Siege: a mattress propped by the window, sandbags under it.
  b.box(-6.3, 1.0, 0.0, 1.3, 1.8, 0.2, 0xd8d0be, nc);
  for (let i = 0; i < 3; i++) b.box(-5.9 + i * 0.5, 0.3, -4.5, 0.5, 0.28, 0.32, 0x9a8a62);

  // ---- Bedroom (front right) ----
  b.box(4.6, 0.4, -1.3, 2.0, 0.5, 2.2, WOOD); // bed frame
  b.box(4.6, 0.72, -1.3, 1.9, 0.18, 2.1, 0xe8e4da, nc); // mattress
  b.box(4.6, 0.84, -1.55, 1.95, 0.08, 1.6, 0x4a6a8a, nc); // duvet
  for (const x of [4.15, 5.05]) b.box(x, 0.88, -0.5, 0.65, 0.14, 0.38, 0xf3f0e8, nc); // pillows
  b.box(4.6, 1.0, -0.2, 2.0, 1.1, 0.1, WOOD, nc); // headboard
  b.box(6.2, 0.35, -0.5, 0.5, 0.5, 0.45, WOOD_LT); // bedside table
  b.box(6.2, 0.75, -0.5, 0.18, 0.3, 0.18, 0xf3e7c2, nc); // lamp
  b.box(2.0, 1.05, -4.5, 1.4, 2.1, 0.6, WOOD); // wardrobe
  b.box(2.0, 1.05, -4.19, 0.02, 1.9, 0.02, DARK, nc);
  b.box(6.4, 0.45, -3.6, 0.6, 0.6, 1.4, 0x3c4a2c); // kit bags
  b.box(4.0, F + 0.02, -3.2, 1.6, 0.02, 1.0, 0x7a6a50, nc); // rug

  // ---- Kitchen (across the back) ----
  b.box(-3.5, 0.5, D - 0.45, 6.2, 0.9, 0.6, 0xe8e2d6); // base units
  b.box(-3.5, 0.98, D - 0.45, 6.3, 0.05, 0.66, 0x3a3c40, nc); // worktop
  for (let i = 0; i < 9; i++) {
    b.box(-6.3 + i * 0.7, 0.5, D - 0.76, 0.66, 0.8, 0.02, 0xf2ede4, nc); // doors
    b.box(-6.3 + i * 0.7 + 0.2, 0.75, D - 0.78, 0.1, 0.02, 0.02, METAL, nc); // handles
  }
  for (let i = 0; i < 4; i++) b.box(-6.0 + i * 0.75, 2.2, D - 0.32, 0.7, 0.7, 0.35, 0xf2ede4); // wall cupboards
  b.box(-1.5, 2.2, D - 0.32, 0.7, 0.7, 0.35, 0xf2ede4);
  b.box(-3.5, 1.0, D - 0.45, 0.7, 0.03, 0.45, METAL, nc); // sink
  b.box(-3.5, 1.2, D - 0.2, 0.04, 0.35, 0.04, METAL, nc); // tap
  b.box(-1.2, 0.5, D - 0.45, 0.62, 0.92, 0.6, 0xd9dbdc); // cooker
  for (const x of [-1.35, -1.05]) for (const z of [D - 0.6, D - 0.3]) b.box(x, 0.97, z, 0.18, 0.02, 0.18, DARK, nc); // hob rings
  b.box(-1.2, 0.45, D - 0.76, 0.5, 0.35, 0.02, DARK, nc); // oven door
  b.box(0.4, 0.95, D - 0.4, 0.7, 1.8, 0.65, 0xeceeee); // fridge
  b.box(0.4, 1.3, D - 0.74, 0.02, 0.5, 0.02, METAL, nc);
  b.box(1.4, 1.0, D - 0.3, 0.9, 0.3, 0.05, 0x2a3a2a, nc); // radio set on the counter...
  b.box(3.0, 0.75, 2.6, 1.6, 0.06, 0.95, WOOD_LT); // table
  for (const x of [2.35, 3.65]) for (const z of [2.2, 3.0]) b.box(x, 0.38, z, 0.06, 0.72, 0.06, WOOD_LT, nc);
  for (const [x, z, f] of [[2.5, 1.9, -1], [3.5, 1.9, -1], [2.5, 3.3, 1], [3.5, 3.3, 1]] as const) {
    b.box(x, 0.45, z, 0.42, 0.05, 0.42, WOOD); // chair seat
    b.box(x, 0.72, z + f * 0.19, 0.42, 0.5, 0.05, WOOD, nc); // back
    for (const dx of [-0.17, 0.17]) for (const dz of [-0.17, 0.17]) b.box(x + dx, 0.22, z + dz, 0.04, 0.44, 0.04, WOOD, nc);
  }
  b.box(3.0, 0.82, 2.6, 0.4, 0.08, 0.3, 0x2a3a2a, nc); // radio on the table
  b.box(3.15, 1.0, 2.6, 0.02, 0.3, 0.02, DARK, nc);
  // Supplies stacked by the back door wall: water, tins, jerry cans.
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) b.box(5.2 + i * 0.32, 0.3 + j * 0.3, 1.2, 0.3, 0.28, 0.3, 0x3a8ac0, nc);
  b.box(5.5, 0.15, 1.2, 1.0, 0.3, 0.32, 0x8a8a7a);
  for (const x of [6.4, 6.75]) b.box(x, 0.4, 1.4, 0.3, 0.5, 0.18, 0x5a6a2a);

  // ---- Ammo crate and the perk cabinet ----
  b.box(SAFE_AMMO.x, 0.5, SAFE_AMMO.z, 0.9, 0.7, 0.6, OLIVE);
  b.box(SAFE_AMMO.x, 0.87, SAFE_AMMO.z, 0.95, 0.06, 0.65, 0x3a4019, nc);
  b.box(SAFE_AMMO.x - 0.465, 0.55, SAFE_AMMO.z, 0.02, 0.18, 0.4, 0xd8c98a, nc);
  b.box(SAFE_PERK.x, 1.05, SAFE_PERK.z, 0.7, 1.8, 0.6, 0x2a2c30);
  b.box(SAFE_PERK.x + 0.36, 1.2, SAFE_PERK.z, 0.03, 1.2, 0.48, perkColour, nc);
}
