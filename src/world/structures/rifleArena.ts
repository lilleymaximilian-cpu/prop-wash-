import { terrainHeight } from '../terrain';
import type { StaticBuilder, Hole } from '../builder';

/**
 * The Warehouse rifle arena: a closed indoor warehouse floating well clear of
 * the town (like the sniper platform), built only for rifle fights.
 *
 * Local frame: x runs from A's spawn (−x) to B's (+x), z from the offices
 * and loading bay (−z) to the shelving aisles (+z); y 0 is the floor top.
 * The layout is mirrored across x = 0 so both sides get the same routes and
 * cover (the dressing differs: offices at A's end, the loading bay at B's).
 *
 *   north  z  8..20   SHELVING AISLES: three racking rows, 2.8 m aisles
 *   centre z −8..8    MAIN FLOOR: a centre divider with two dog-leg passages
 *   south  z −20..−8  OFFICES / LOADING BAY: rooms off a corridor, and a
 *                     mezzanine office above the middle
 *   upper  y 4.5      catwalk along the north wall, the mezzanine, and a
 *                     bridge between them over the divider
 */
export const RIFLE_ARENA = { x: 470, z: -470 };
export const HALF_X = 32;
export const HALF_Z = 20;
export const ROOF_Y = 9;
/** Height of the catwalk and mezzanine floors. */
export const UPPER_Y = 4.5;
const T = 0.3;

const WALL = 0x8a9094;
const FLOOR = 0x8f8c85;
const RACK = 0x3f6fa8;
const CRATE = 0x9b7a4c;
const STACK = 0xb8b2a4;
const CONTAINER = 0x2f5d7c;
const LOW = 0xa39a82;
const STEEL = 0x55595e;
const SPAWN = 0x5a6670;
const OFFICE = 0xb9b4a6;

let floorY: number | null = null;

/** World y of the arena floor: well above the highest ground under it. */
export function rifleFloorY(): number {
  if (floorY !== null) return floorY;
  let top = -Infinity;
  for (let x = -HALF_X - 6; x <= HALF_X + 6; x += 4) for (let z = -HALF_Z - 6; z <= HALF_Z + 6; z += 4) top = Math.max(top, terrainHeight(RIFLE_ARENA.x + x, RIFLE_ARENA.z + z));
  floorY = Math.round(top + 40);
  return floorY;
}

/** Local (x, z) to world (x, y, z) on the floor. */
export function arenaWorld(x: number, z: number, y = 0): [number, number, number] {
  return [RIFLE_ARENA.x + x, rifleFloorY() + y, RIFLE_ARENA.z + z];
}

/** Is world (x, z) inside the arena (with `margin` m)? */
export function inRifleArena(x: number, z: number, margin = 0): boolean {
  return Math.abs(x - RIFLE_ARENA.x) < HALF_X + margin && Math.abs(z - RIFLE_ARENA.z) < HALF_Z + margin;
}

/** 1v1 spawns: side 0 (A) at −x, side 1 (B) at +x, facing into the map. */
export function rifleSpawn(side: 0 | 1): { x: number; y: number; z: number; headingDeg: number } {
  const [x, y, z] = arenaWorld(side === 0 ? -30.5 : 30.5, 1.5);
  return { x, y: y + 0.05, z, headingDeg: side === 0 ? 90 : 270 };
}

/** Both mirror images of a part on the +x side. */
function both(f: (s: 1 | -1) => void): void {
  f(1);
  f(-1);
}

/** Rack row segments along x on the +x half: crossings between aisles at x ±10.3 and ±18.9. */
const RACK_ROWS = [
  { z: 9.0, segs: [[0, 9], [11.6, 17.6], [20.2, 26]] },
  { z: 13.0, segs: [[0, 9], [11.6, 17.6], [20.2, 26]] },
  { z: 17.0, segs: [[0, 9], [11.6, 17.6], [20.2, 24.2]] },
] as const;
const RACK_D = 1.2;
const RACK_H = 4.0;

/** Build the blockout: shell, lanes, cover, upper level and stairs. */
export function buildRifleArena(b: StaticBuilder): void {
  const [ox, oy, oz] = arenaWorld(0, 0);
  b.setFrame(ox, oy, oz, 0);

  // ---- Shell ---------------------------------------------------------------
  b.slab(-HALF_X - T, HALF_X + T, -HALF_Z - T, HALF_Z + T, 0, 0.6, FLOOR);
  b.wall('x', -HALF_Z - T / 2, -HALF_X - T, HALF_X + T, 0, ROOF_Y, T, WALL, []);
  b.wall('x', HALF_Z + T / 2, -HALF_X - T, HALF_X + T, 0, ROOF_Y, T, WALL, []);
  b.wall('z', -HALF_X - T / 2, -HALF_Z, HALF_Z, 0, ROOF_Y, T, WALL, []);
  b.wall('z', HALF_X + T / 2, -HALF_Z, HALF_Z, 0, ROOF_Y, T, WALL, []);
  b.slab(-HALF_X - T, HALF_X + T, -HALF_Z - T, HALF_Z + T, ROOF_Y + 0.3, 0.3, STEEL);

  // ---- Spawn rooms (x ±27..32): three exits, one per lane, none lined up with the other side's.
  both((s) => {
    const holes: Hole[] = [
      { a0: 10.1, a1: 12.3, b0: 0, b1: 2.6 }, // to aisle 1
      { a0: 0.2, a1: 2.8, b0: 0, b1: 2.6 }, // to the main floor
      { a0: -10.8, a1: -8.4, b0: 0, b1: 2.6 }, // to the south corridor
      { a0: 18.0, a1: 19.85, b0: 0, b1: 2.6 }, // straight onto the catwalk stairs
    ];
    b.wall('z', s * 27, -HALF_Z, HALF_Z, 0, ROOF_Y, T, SPAWN, holes);
    // A screen inside each room so no one can look in from the doorways.
    b.box(s * 28.8, 1.3, 1.5, 0.4, 2.6, 3.4, SPAWN);
    b.box(s * 28.8, 1.3, 11.2, 0.4, 2.6, 3.0, SPAWN);
    b.box(s * 28.8, 1.3, -9.6, 0.4, 2.6, 3.0, SPAWN);
  });

  // ---- North: shelving aisles ----------------------------------------------
  for (const row of RACK_ROWS) {
    for (const [a, c] of row.segs) {
      both((s) => {
        const x0 = s * a, x1 = s * c;
        b.box((x0 + x1) / 2, RACK_H / 2, row.z, Math.abs(x1 - x0), RACK_H, RACK_D, RACK);
      });
    }
  }
  // Pallet stacks filling each aisle somewhere between the crossings: no aisle runs end to end.
  b.box(0, 1.2, 11.0, 2.4, 2.4, 2.75, STACK);
  both((s) => b.box(s * 14.9, 1.2, 15.0, 2.4, 2.4, 2.75, STACK));
  b.box(0, 1.2, 18.8, 2.4, 2.4, 2.35, STACK);

  // ---- Main floor: the centre divider with two dog-leg passages -------------
  // Divider at x = 0 from z −8 to 8.4: a container and crate stacks, passages at z −6.4..−3.8 and 4.4..7.0.
  b.box(0, 1.3, -0.3, 2.44, 2.6, 8.2, CONTAINER); // z −4.4..3.8 (blocks the middle)
  b.box(0, 1.2, 7.7, 2.4, 2.4, 1.4, STACK); // z 7.0..8.4
  b.box(0, 1.2, -7.2, 2.4, 2.4, 1.6, STACK); // z −8..−6.4
  b.box(0, 1.2, 4.1, 1.2, 2.4, 0.6, CRATE); // passage jamb
  // Stacks either side of each passage: you have to turn to go through.
  both((s) => {
    b.box(s * 4.6, 1.2, -5.1, 1.4, 2.4, 3.0, STACK);
    b.box(s * 4.6, 1.2, 5.7, 1.4, 2.4, 3.0, STACK);
  });
  // Chest-high cover across the floor, staggered.
  both((s) => {
    b.box(s * 9.5, 0.55, 2.5, 2.4, 1.1, 1.2, LOW);
    b.box(s * 13.5, 0.55, -2.0, 1.2, 1.1, 2.4, LOW);
    b.box(s * 18.0, 0.55, 4.0, 2.4, 1.1, 1.2, LOW);
    b.box(s * 22.5, 0.55, -1.5, 1.2, 1.1, 2.4, LOW);
    b.box(s * 8.5, 0.5, -3.5, 4.0, 1.0, 0.9, LOW); // conveyor line
    // Full-height cover breaking the long lines across the floor.
    b.box(s * 15.5, 1.2, 1.5, 2.4, 2.4, 2.4, CRATE);
    b.box(s * 20.0, 1.2, -5.0, 2.4, 2.4, 2.4, CRATE);
    b.box(s * 24.5, 1.2, 6.0, 2.4, 2.4, 1.6, CRATE);
  });

  // ---- South: corridor, rooms, the under-mezzanine hall --------------------
  // The wall between the main floor and the corridor (z −8), with doorways at x ±5.5, ±15.5, ±24 (never lined up with the room doors).
  const southDoors: Hole[] = [];
  for (const x of [5.5, 15.5, 24.0]) for (const s of [1, -1]) southDoors.push({ a0: s * x - 1.3, a1: s * x + 1.3, b0: 0, b1: 2.6 });
  b.wall('x', -8, -27, 27, 0, UPPER_Y, T, OFFICE, southDoors);
  // The rooms' front wall (z −11), with a door into each room.
  const roomDoors: Hole[] = [];
  for (const x of [2.5, 12.5, 21.2]) for (const s of [1, -1]) roomDoors.push({ a0: s * x - 1.3, a1: s * x + 1.3, b0: 0, b1: 2.6 });
  b.wall('x', -11, -27, 27, 0, UPPER_Y, T, OFFICE, roomDoors);
  // Room dividers, each with a door through to the next room.
  both((s) => {
    b.wall('z', s * 10, -20, -11, 0, UPPER_Y, T, OFFICE, [{ a0: -17.6, a1: -15.0, b0: 0, b1: 2.6 }]);
    b.wall('z', s * 20, -20, -11, 0, UPPER_Y, T, OFFICE, [{ a0: -14.2, a1: -11.6, b0: 0, b1: 2.6 }]);
    // The trailer / long room: a tunnel you fight through (open both ends).
    b.box(s * 15, 1.5, -18.6, 6, 3.0, 0.2, STEEL);
    b.box(s * 15, 1.5, -15.9, 6, 3.0, 0.2, STEEL);
    b.box(s * 15, 3.05, -17.25, 6, 0.1, 2.9, STEEL, { collide: true });
    // Cover in the end rooms.
    b.box(s * 23.5, 0.55, -16.5, 2.4, 1.1, 1.2, LOW);
    b.box(s * 25.5, 1.2, -13.0, 1.6, 2.4, 1.6, CRATE);
    // Corridor: a stack mid-way along each half so it doesn't run straight.
    b.box(s * 19.2, 1.2, -9.5, 1.2, 2.4, 1.0, CRATE);
    // Under the mezzanine: pillars and low cover.
    b.box(s * 4.5, 0.55, -15.5, 1.2, 1.1, 2.4, LOW);
  });
  // The corridor is closed at the middle: go round through the hall under the mezzanine.
  b.box(0, 1.3, -9.5, 2.4, 2.6, 2.6, STACK);
  // A bank of server cabinets in the middle of the hall: the south lane never runs straight through.
  b.box(0, 1.2, -16.2, 2.4, 2.4, 4.4, STEEL);
  for (const [x, z] of [[-8, -12], [8, -12], [-8, -19], [8, -19]] as const) b.box(x, UPPER_Y / 2, z, 0.4, UPPER_Y, 0.4, STEEL);

  // ---- Upper level ---------------------------------------------------------
  // Mezzanine over the south middle (x −9..9, z −20..−5.4), reaching over the main floor's south edge.
  b.slab(-9, 9, -20, -5.4, UPPER_Y, 0.3, STEEL);
  // The mezzanine office: glass on the floor side, an open walk round it.
  b.wall('x', -11, -6, 6, UPPER_Y, UPPER_Y + 2.6, 0.12, 0x9fb7c4, [{ a0: -1.3, a1: 1.3, b0: UPPER_Y, b1: UPPER_Y + 2.3 }]);
  b.wall('z', -6, -20, -11, UPPER_Y, UPPER_Y + 2.6, 0.12, 0x9fb7c4, [{ a0: -16.8, a1: -14.2, b0: UPPER_Y, b1: UPPER_Y + 2.3 }]);
  b.wall('z', 6, -20, -11, UPPER_Y, UPPER_Y + 2.6, 0.12, 0x9fb7c4, [{ a0: -16.8, a1: -14.2, b0: UPPER_Y, b1: UPPER_Y + 2.3 }]);
  // Rails round the mezzanine's open edges (chest-high).
  both((s) => {
    b.box(s * 5.1, UPPER_Y + 0.55, -5.45, 7.8, 1.1, 0.08, STEEL); // north edge, either side of the bridge
    b.box(s * 8.95, UPPER_Y + 0.55, -13.8, 0.08, 1.1, 12.4, STEEL); // east / west edges, up to the stair tops
  });
  // Catwalk along the north wall (z 18..20).
  b.slab(-19.4, 19.4, 18, HALF_Z, UPPER_Y, 0.25, STEEL);
  both((s) => b.box(s * 10.3, UPPER_Y + 0.55, 18.05, 18.2, 1.1, 0.06, STEEL));
  // The bridge from the mezzanine to the catwalk over the divider (x −1.2..1.2).
  b.slab(-1.2, 1.2, -5.4, 18, UPPER_Y, 0.25, STEEL);
  b.box(-1.25, UPPER_Y + 0.55, 6.3, 0.06, 1.1, 23.4, STEEL);
  b.box(1.25, UPPER_Y + 0.55, 6.3, 0.06, 1.1, 23.4, STEEL);

  // ---- Stairs: four ways up ------------------------------------------------
  both((s) => {
    // Catwalk stairs along the north wall, from the spawn room's back door up to the catwalk's end.
    stairs(b, s * 26.85, s * 19.4, 18.9, 2.0, 0, UPPER_Y, 'x');
    // Mezzanine stairs on the main floor: bottom at x ±16, top at ±9 (z −7.6..−5.6).
    stairs(b, s * 16, s * 9, -6.6, 2.0, 0, UPPER_Y, 'x');
  });
}

/** A flight of steps along x from (x0, y0) to (x1, y1) at z, `w` wide. Solid underneath. */
function stairs(b: StaticBuilder, x0: number, x1: number, z: number, w: number, y0: number, y1: number, _axis: 'x'): void {
  const n = Math.ceil((y1 - y0) / 0.3);
  const run = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const top = y0 + ((i + 1) * (y1 - y0)) / n;
    b.box(x0 + run * (i + 0.5), top / 2, z, Math.abs(run), top, w, STEEL);
  }
}
