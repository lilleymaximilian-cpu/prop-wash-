import type { StaticBuilder } from '../builder';

/**
 * A safe house: a single-storey brick bungalow, 10 × 8 m, front door at
 * local −Z. Inside: a living room and a kitchen split by a wall with a wide
 * doorway. Every opening (the door and five windows) can be boarded up in
 * zombie mode; their positions are shared with the barricade code below.
 */
export const SAFE_W = 5; // half width (local X)
export const SAFE_D = 4; // half depth (local Z)
export const SAFE_H = 3; // eaves height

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
  { x: 0, z: -SAFE_D, nx: 0, nz: -1, half: 0.6, y0: 0, y1: 2.1, door: true },
  { x: -3, z: -SAFE_D, nx: 0, nz: -1, half: 0.75, y0: 0.9, y1: 2.1, door: false },
  { x: 3, z: -SAFE_D, nx: 0, nz: -1, half: 0.75, y0: 0.9, y1: 2.1, door: false },
  { x: -SAFE_W, z: 0, nx: -1, nz: 0, half: 0.75, y0: 0.9, y1: 2.1, door: false },
  { x: SAFE_W, z: 0, nx: 1, nz: 0, half: 0.75, y0: 0.9, y1: 2.1, door: false },
  { x: 0, z: SAFE_D, nx: 0, nz: 1, half: 0.75, y0: 0.9, y1: 2.1, door: false },
];

const BRICK = 0x9a5a44;
const BRICK_IN = 0xd8cfbf;
const ROOF = 0x4a4c52;
const FLOOR = 0x7a6248;
const TRIM = 0xe8e2d6;
const WOOD = 0x6b4f36;
const FABRIC = 0x5a6b7d;
const T = 0.25;

export function buildSafeHouse(b: StaticBuilder): void {
  b.slab(-SAFE_W, SAFE_W, -SAFE_D, SAFE_D, 0.15, 0.4, FLOOR);
  const holes = (along: 'x' | 'z', side: number) =>
    SAFE_OPENINGS.filter((o) => (along === 'x' ? o.nz === side : o.nx === side)).map((o) => {
      const c = along === 'x' ? o.x : o.z;
      return { a0: c - o.half, a1: c + o.half, b0: o.y0 + 0.15, b1: o.y1 + 0.15 };
    });
  b.wall('x', -SAFE_D, -SAFE_W, SAFE_W, 0, SAFE_H, T, BRICK, holes('x', -1));
  b.wall('x', SAFE_D, -SAFE_W, SAFE_W, 0, SAFE_H, T, BRICK, holes('x', 1));
  b.wall('z', -SAFE_W, -SAFE_D, SAFE_D, 0, SAFE_H, T, BRICK, holes('z', -1));
  b.wall('z', SAFE_W, -SAFE_D, SAFE_D, 0, SAFE_H, T, BRICK, holes('z', 1));
  // Inner faces, sills and lintels in pale paint so the rooms read from outside.
  for (const o of SAFE_OPENINGS) {
    const alongX = o.nz !== 0;
    const w = o.half * 2 + 0.2;
    b.box(o.x, o.y1 + 0.25, o.z, alongX ? w : 0.32, 0.12, alongX ? 0.32 : w, TRIM, { collide: false });
    if (!o.door) b.box(o.x + o.nx * 0.06, o.y0 + 0.1, o.z + o.nz * 0.06, alongX ? w : 0.4, 0.08, alongX ? 0.4 : w, TRIM, { collide: false });
  }
  // Dividing wall with a wide doorway: living room (front) and kitchen (back).
  b.wall('x', 1, -SAFE_W, SAFE_W, 0.15, SAFE_H, 0.15, BRICK_IN, [{ a0: -1.2, a1: 1.2, b0: 0.15, b1: 2.3 }]);
  // Flat roof with a low parapet.
  b.slab(-SAFE_W - 0.3, SAFE_W + 0.3, -SAFE_D - 0.3, SAFE_D + 0.3, SAFE_H + 0.2, 0.25, ROOF);
  b.box(0, SAFE_H + 0.45, -SAFE_D - 0.2, SAFE_W * 2 + 0.6, 0.3, 0.2, BRICK, { collide: false });
  // Living room: sofa, coffee table, telly on a unit.
  b.box(-2.6, 0.55, -1.2, 2.2, 0.8, 0.9, FABRIC);
  b.box(-2.6, 0.35, -2.4, 1.1, 0.4, 0.6, WOOD);
  b.box(2.8, 0.45, -0.2, 1.6, 0.6, 0.5, WOOD);
  b.box(2.8, 1.05, -0.2, 1.1, 0.65, 0.08, 0x1a1c1f, { collide: false });
  // Kitchen: worktop along the back, table and chairs.
  b.box(-2.5, 0.6, 3.5, 4.5, 0.9, 0.6, 0xcfc6b2);
  b.box(2.5, 0.55, 2.6, 1.4, 0.8, 0.9, WOOD);
  b.box(1.6, 0.4, 2.6, 0.45, 0.5, 0.45, WOOD);
  b.box(3.4, 0.4, 2.6, 0.45, 0.5, 0.45, WOOD);
  // Front path.
  b.box(0, 0.05, -SAFE_D - 1.4, 1.4, 0.1, 2.4, 0x9a978f, { collide: false });
}
