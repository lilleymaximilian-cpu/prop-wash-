import { AdditiveBlending, CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, BoxGeometry, DoubleSide, type Object3D } from 'three';
import { terrainHeight } from '../terrain';
import { StaticBuilder, type Hole } from '../builder';
import { makeSign } from '../sign';
import {
  bayLamp, batten, cabinet, catwalkDeck, container, conveyor, crate, crateStack, crateWall, decal, desk, forklift,
  hazardStrip, loadedPallet, palletStack, post, rack, railing, seeded,
} from './rifleProps';

/**
 * The Warehouse rifle arena: a big closed distribution warehouse floating well
 * clear of the town (like the sniper platform), built only for rifle fights.
 *
 * Local frame: x runs from A's spawn (−x) to B's (+x), z from the office and
 * dock blocks (−z) to the racking (+z); y 0 is the floor top. The layout is
 * mirrored across x = 0 so both sides get the same routes and cover (the
 * dressing differs: offices at A's end, the dock rooms at B's).
 *
 *   north  z 12..30   RACKING: three 5.6 m rows with aisles, a catwalk over the back aisle
 *   centre z −12..12  MAIN FLOOR: a container divider, crate walls with peek slits, plant
 *   south  z −30..−12 roofed OFFICE / DOCK blocks either side; between them the hall under
 *                     the mezzanine, whose shift office has its own roof
 *   upper  y 5        north catwalk, an east–west gantry over the main floor, the mezzanine,
 *                     and a bridge joining all three; six flights of stairs
 */
export const RIFLE_ARENA = { x: 470, z: -470 };
export const HALF_X = 46;
export const HALF_Z = 30;
export const ROOF_Y = 12.5;
/** Height of the catwalk, gantry and mezzanine floors. */
export const UPPER_Y = 5;
const T = 0.3;
/** Spawn-room wall (inner face) and the office/dock blocks' ceiling height. */
const SPAWN_X = 40;
const BLOCK_X = 14;
const BLOCK_H = 3.6;

const WALL = 0x8a9094;
const FLOOR = 0x8f8c85;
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
  const [x, y, z] = arenaWorld(side === 0 ? -43.5 : 43.5, 1.5);
  return { x, y: y + 0.05, z, headingDeg: side === 0 ? 90 : 270 };
}

/**
 * Every flight of stairs as [bottom x, bottom z, top x, top z] (local), for
 * the soldiers' route map. Mirrored pairs.
 */
export const RIFLE_STAIRS: [number, number, number, number][] = [];
for (const s of [1, -1]) {
  RIFLE_STAIRS.push([s * 32, 26, s * 25.5, 26]); // up to the north catwalk
  RIFLE_STAIRS.push([s * 37, 10, s * 30, 10]); // up to the east–west gantry
  RIFLE_STAIRS.push([s * 13.1, -10, s * 13.1, -17]); // up to the mezzanine
}

/** Both mirror images of a part on the +x side. */
function both(f: (s: 1 | -1) => void): void {
  f(1);
  f(-1);
}

/** Rack rows along x, as segments on the +x half: crossings at x ±10..13 and ±24..27 (and the middle of row 2). */
const RACK_ROWS = [
  { z: 15.0, segs: [[2, 10], [13, 24], [27, 37]] },
  { z: 19.5, segs: [[2, 10], [13, 24], [27, 37]] },
  { z: 24.0, segs: [[2, 10], [13, 24], [27, 37]] },
] as const;

const nc = { collide: false } as const;

/** The arena's lights: off (not drawn) unless someone is inside. */
let arenaLights: Object3D[] = [];
/** Show the arena's lamps, light shafts and pools (only while a player is in there). */
export function showRifleArenaLights(on: boolean): void {
  for (const l of arenaLights) l.visible = on;
}

/** A soft round glow for light pools on the floor. */
function poolTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,244,214,0.5)');
  r.addColorStop(0.5, 'rgba(255,240,200,0.16)');
  r.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

/**
 * Build the arena: the shell, the three lanes with their cover (each prop
 * with colliders matching it), the upper level and stairs, the roof
 * structure, floor markings, signs and lights. Returns the parts that need
 * their own material (lamps, signs, light pools and shafts).
 */
export function buildRifleArena(b: StaticBuilder): Group {
  const [ox, oy, oz] = arenaWorld(0, 0);
  b.setFrame(ox, oy, oz, 0);
  const glow = new StaticBuilder(null, 61);
  glow.setFrame(ox, oy, oz, 0);
  const out = new Group();
  const rnd = seeded(4242);
  arenaLights = [];

  // ---- Shell ---------------------------------------------------------------
  b.slab(-HALF_X - T, HALF_X + T, -HALF_Z - T, HALF_Z + T, 0, 0.6, FLOOR, [], { jitter: 0.03 });
  // Expansion joints in the slab every 6 m (lifted clear, so they never flicker).
  for (let x = -42; x <= 42; x += 6) decal(b, x, 0, 0.04, HALF_Z * 2, 0x75726c, 0, 1);
  for (let z = -24; z <= 24; z += 6) decal(b, 0, z, HALF_X * 2, 0.04, 0x75726c, 0, 1);
  b.wall('x', -HALF_Z - T / 2, -HALF_X - T, HALF_X + T, 0, ROOF_Y, T, WALL, []);
  b.wall('x', HALF_Z + T / 2, -HALF_X - T, HALF_X + T, 0, ROOF_Y, T, WALL, []);
  b.wall('z', -HALF_X - T / 2, -HALF_Z, HALF_Z, 0, ROOF_Y, T, WALL, []);
  b.wall('z', HALF_X + T / 2, -HALF_Z, HALF_Z, 0, ROOF_Y, T, WALL, []);
  // A darker painted dado to 2.4 m, and a band of pale cladding at the top.
  b.box(0, 1.2, -HALF_Z + 0.015, HALF_X * 2, 2.4, 0.03, 0x6f777c, nc);
  b.box(0, 1.2, HALF_Z - 0.015, HALF_X * 2, 2.4, 0.03, 0x6f777c, nc);
  for (const s of [-1, 1]) b.box(s * (HALF_X - 0.015), 1.2, 0, 0.03, 2.4, HALF_Z * 2, 0x6f777c, nc);
  b.box(0, ROOF_Y - 1.2, -HALF_Z + 0.015, HALF_X * 2, 2.4, 0.03, 0xa3a9ad, nc);
  b.box(0, ROOF_Y - 1.2, HALF_Z - 0.015, HALF_X * 2, 2.4, 0.03, 0xa3a9ad, nc);
  // Steel columns along both long walls every 8 m.
  for (const s of [-1, 1]) for (let x = -32; x <= 32; x += 8) {
    if (s > 0 && Math.abs(Math.abs(x) - 28) < 5) continue; // the catwalk stairs run along the north side there
    b.box(x, ROOF_Y / 2, s * (HALF_Z - 0.2), 0.4, ROOF_Y, 0.4, 0x3e4449, nc);
    b.box(x, 0.3, s * (HALF_Z - 0.2), 0.5, 0.6, 0.5, 0xd8b21c, nc); // painted column foot
    b.collider(x, ROOF_Y / 2, s * (HALF_Z - 0.2), 0.4, ROOF_Y, 0.4);
  }
  b.slab(-HALF_X - T, HALF_X + T, -HALF_Z - T, HALF_Z + T, ROOF_Y + 0.3, 0.3, 0x3f4549);
  // The roof's underside: pale insulated panels, with seams hung clearly below them.
  b.box(0, ROOF_Y - 0.02, 0, HALF_X * 2, 0.04, HALF_Z * 2, 0xa7aeb3, { collide: false, jitter: 0.03 });
  for (let x = -44; x <= 44; x += 2) b.box(x, ROOF_Y - 0.08, 0, 0.05, 0.04, HALF_Z * 2, 0x7c8388, nc);

  // Roof structure: trusses across the span every 8 m, purlins, ducts, pipes and cable trays.
  for (let x = -40; x <= 40; x += 8) {
    b.box(x, ROOF_Y - 2.4, 0, 0.2, 0.2, HALF_Z * 2, STEEL, nc); // bottom chord
    b.box(x, ROOF_Y - 0.2, 0, 0.2, 0.14, HALF_Z * 2, STEEL, nc); // top chord
    for (let z = -28; z <= 28; z += 3.5) {
      b.box(x, ROOF_Y - 1.3, z, 0.08, 2.1, 0.08, STEEL, nc);
      b.box(x, ROOF_Y - 1.3, z + 1.75, 0.08, 2.6, 0.08, STEEL, { collide: false, pitchDeg: 40 });
    }
  }
  for (const z of [-22, -11, 0, 11, 22]) b.box(0, ROOF_Y - 0.3, z, HALF_X * 2, 0.16, 0.12, 0x4d5358, nc);
  b.rod(0, ROOF_Y - 3.2, -3, 0.5, HALF_X * 2 - 1, 0xa9aeb2, { collide: false, rollDeg: 90, jitter: 0.04 });
  for (let x = -42; x <= 42; x += 3) b.rod(x, ROOF_Y - 3.2, -3, 0.52, 0.07, 0x7f858a, { collide: false, rollDeg: 90 });
  for (let x = -40; x <= 40; x += 8) b.box(x, ROOF_Y - 2.6, -3, 0.06, 0.8, 0.06, 0x2a2e31, nc); // duct hangers
  b.collider(0, ROOF_Y - 3.2, -3, HALF_X * 2 - 1, 1.0, 1.0);
  for (const [z, y, c] of [[-29.6, 8.0, 0xb8352b], [-29.5, 7.7, 0x3a6ea5], [-29.4, 7.4, 0x9aa0a6]] as const) b.rod(0, y, z, 0.08, HALF_X * 2 - 0.6, c, { collide: false, rollDeg: 90 });
  b.collider(0, 7.7, -29.5, HALF_X * 2 - 0.6, 0.9, 0.3);
  for (const z of [17.25, 21.75]) {
    b.box(0, 7.8, z, 74, 0.06, 0.45, 0x7a7f84, nc);
    b.box(0, 7.86, z, 74, 0.06, 0.3, 0x2a2a2a, nc); // cables
    b.collider(0, 7.83, z, 74, 0.12, 0.45);
  }
  // Sprinkler mains along the trusses.
  for (const z of [-15, 6, 26]) b.rod(0, ROOF_Y - 2.0, z, 0.06, HALF_X * 2 - 1, 0xb8352b, { collide: false, rollDeg: 90 });

  // Skylights: bright panels in the roof, with soft shafts of light below.
  const shaftMat = new MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0.04, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  for (const x of [-30, -14, 14, 30]) for (const z of [-2, 19]) {
    glow.box(x, ROOF_Y - 0.06, z, 2.4, 0.04, 3.6, 0xdfeeff, nc);
    b.box(x, ROOF_Y - 0.1, z, 2.8, 0.06, 4.0, 0x2a2e31, nc);
    const sh = new Mesh(new BoxGeometry(2.2, ROOF_Y - 0.2, 3.4), shaftMat);
    const [wx, wy, wz] = arenaWorld(x + 0.8, z + 0.4, (ROOF_Y - 0.2) / 2);
    sh.position.set(wx, wy, wz);
    sh.rotation.z = -0.12;
    out.add(sh);
    arenaLights.push(sh);
  }

  // ---- Spawn rooms (x ±40..46): staging areas with lockers, three exits each.
  both((s) => {
    const holes: Hole[] = [
      { a0: 18.6, a1: 21.4, b0: 0, b1: 2.7 }, // to the racking
      { a0: 1.6, a1: 4.4, b0: 0, b1: 2.7 }, // to the main floor
      { a0: -14.9, a1: -12.1, b0: 0, b1: 2.7 }, // to the office / dock corridor
    ];
    b.wall('z', s * SPAWN_X, -HALF_Z, HALF_Z, 0, ROOF_Y, T, SPAWN, holes);
    for (const h of holes) {
      for (const e of [h.a0, h.a1]) b.box(s * SPAWN_X, 1.35, e, 0.4, 2.7, 0.08, 0x3a3f44, nc); // door frames
      b.box(s * SPAWN_X, 2.74, (h.a0 + h.a1) / 2, 0.4, 0.08, h.a1 - h.a0 + 0.08, 0x3a3f44, nc);
    }
    // A ceiling over the spawn room at 3.6 m, so it reads as a room inside the shed.
    b.slab(s > 0 ? SPAWN_X + T / 2 : -HALF_X, s > 0 ? HALF_X : -SPAWN_X - T / 2, -HALF_Z, HALF_Z, 3.8, 0.2, 0x9aa1a6);
    glow.box(s * 43.1, 3.59, 0, 5.7, 0.016, HALF_Z * 2, 0x8b9094, nc);
    // Screens just inside each door, so no one can look in.
    for (const z of [20, 3, -13.5]) {
      b.box(s * 41.8, 1.3, z, 0.12, 2.6, 3.4, 0x4a5560, nc);
      b.box(s * 41.8, 2.62, z, 0.2, 0.06, 3.5, 0xd8b21c, nc);
      b.collider(s * 41.8, 1.3, z, 0.14, 2.6, 3.4);
      hazardStrip(b, s * 40.3, s * 41.6, z + 1.9);
    }
    // Lockers along the back wall, clear of the fire exit.
    for (let z = -28; z <= 27.5; z += 0.62) {
      if (Math.abs(z - 8) < 2) continue;
      b.box(s * 45.6, 0.95, z, 0.5, 1.9, 0.6, s > 0 ? 0x7a4646 : 0x46607a, { collide: false, jitter: 0.06 });
      b.box(s * 45.34, 1.5, z, 0.02, 0.18, 0.3, 0x24282c, nc);
    }
    b.collider(s * 45.6, 0.95, -17.15, 0.5, 1.9, 22.2);
    b.collider(s * 45.6, 0.95, 18.0, 0.5, 1.9, 20);
    // Benches, ammo, a gear table and a rifle rack.
    for (const z of [-22, 12]) {
      b.box(s * 44.6, 0.25, z, 0.4, 0.45, 3, 0x6b5a45, nc);
      b.collider(s * 44.6, 0.25, z, 0.4, 0.5, 3);
    }
    for (const z of [-8, -4, 26]) {
      crate(b, rnd, s * 44.85, z, 0.7, 0.55, 1.0);
      b.box(s * 44.85, 0.66, z - 0.22, 0.3, 0.18, 0.4, 0x4b5a3a, nc);
      b.box(s * 44.85, 0.66, z + 0.24, 0.3, 0.18, 0.4, 0x4b5a3a, nc);
    }
    b.box(s * 44.8, 0.78, -1.0, 0.8, 0.06, 1.6, 0x5a5e63, nc);
    b.box(s * 44.8, 0.38, -1.0, 0.7, 0.76, 0.06, 0x3a3e43, nc);
    b.collider(s * 44.8, 0.4, -1.0, 0.8, 0.8, 1.6);
    b.box(s * 44.75, 0.86, -1.4, 0.34, 0.1, 0.5, 0x2c3a2c, nc);
    b.box(s * 44.75, 0.85, -0.6, 0.22, 0.08, 0.3, 0x1c1e20, nc);
    b.box(s * 45.25, 1.6, 15.0, 0.1, 1.6, 1.9, 0x3a3e43, nc);
    for (let i = 0; i < 5; i++) {
      const z = 14.25 + i * 0.38;
      b.box(s * 45.12, 1.45, z, 0.08, 1.0, 0.06, 0x1a1c1e, nc);
      b.box(s * 45.1, 1.2, z, 0.12, 0.22, 0.08, 0x1a1c1e, nc);
    }
    decal(b, s * 43, 3, 3.4, 3.4, s > 0 ? 0x6b2b2b : 0x2b4a6b, 0, 1);
    for (let i = 0; i < 6; i++) batten(glow, glow, s * 43, -25 + i * 10, 3.5, 2.4);
    for (let i = 0; i < 6; i++) b.box(s * 43, 3.64, -25 + i * 10, 2.4, 0.06, 0.16, 0xdcdcd6, nc);
    // Team-coloured band and kick rail along the inner wall, so each side reads at a glance.
    const team = s > 0 ? 0x8a2f2a : 0x2a5a8a;
    let from = -HALF_Z + 0.2;
    for (const g of [...[...holes].sort((p, q) => p.a0 - q.a0), { a0: HALF_Z - 0.2, a1: HALF_Z }]) {
      const len = g.a0 - 0.1 - from;
      if (len > 0.1) {
        b.box(s * (SPAWN_X + 0.17), 1.15, from + len / 2, 0.04, 0.32, len, team, nc);
        b.box(s * (SPAWN_X + 0.17), 0.12, from + len / 2, 0.05, 0.24, len, 0x2a2e33, nc);
      }
      from = g.a1 + 0.1;
    }
  });

  // ---- North: racking --------------------------------------------------------
  for (const row of RACK_ROWS) for (const [a, c] of row.segs) both((s) => rack(b, rnd, Math.min(s * a, s * c), Math.max(s * a, s * c), row.z));
  // Stock parked in the aisles breaks the long views down them (staggered, never closing an aisle).
  for (const [x, z, k] of [[6, 17.9, 0], [-18, 16.6, 1], [-6, 22.4, 0], [18, 21.1, 1], [31, 17.25, 2], [-31, 21.75, 2]] as const) {
    if (k === 0) palletStack(b, rnd, x, z, 2.4, 1.8);
    else if (k === 1) crateStack(b, rnd, x, z, 2.2, 1.8);
    else loadedPallet(b, rnd, x, z, 1.2, 1.2, 1.1, 'drums');
  }
  both((s) => {
    crateWall(b, rnd, s * 18.5, 27.0, 2.6, false, [0.5]); // across the back aisle, with a peek slit
    palletStack(b, rnd, s * 11.5, 13.5, 1.6, 1.4); // full height by the crossings
    // Solid end frames on the outer end of each rack run (no seeing down inside a row).
    for (const z of [15.0, 19.5, 24.0]) {
      b.box(s * 37.08, 2.8, z, 0.06, 5.6, 1.2, 0x2f5fa0, nc);
      b.box(s * 37.12, 1.6, z, 0.02, 0.5, 0.9, 0xf2c21b, nc);
      b.collider(s * 37.08, 2.8, z, 0.06, 5.6, 1.2);
    }
    palletStack(b, rnd, s * 25.5, 12.9, 1.6, 1.2, 1.2);
  });
  // Aisle floors a shade darker with worn yellow edge lines; aisle letters on the rack ends.
  for (const [z, name, w] of [[17.25, 'A1', 3.3], [21.75, 'A2', 3.3], [27.3, 'A3', 5.4]] as const) {
    decal(b, 0, z, 74, w, 0x7b7872, 0, 2);
    for (const e of [-1, 1]) decal(b, 0, z + e * (w / 2 - 0.1), 74, 0.08, 0xc8a21c, 0, 3);
    both((s) => sign(out, b, name, s * 37.2, 3.4, z, 0.8, 0.5, '#f2c21b', '#111111', s > 0 ? -90 : 90));
  }
  for (const x of [-30, -18, -6, 6, 18, 30]) {
    batten(b, glow, x, 17.25, 7.2, 2.4);
    batten(b, glow, x + 6, 21.75, 7.2, 2.4);
  }

  // ---- Main floor -------------------------------------------------------------
  // The divider: a 40 ft container with a pallet stack beyond it, two passages around.
  container(b, 0, -1.5, 12.2, 0x2f5d7c);
  palletStack(b, rnd, 0, 8.4, 2.4, 2.8);
  crateWall(b, rnd, 0, -10.2, 2.6, false, [0.5]);
  both((s) => {
    // Near the divider.
    crateStack(b, rnd, s * 5, -4, 1.4, 3.0);
    palletStack(b, rnd, s * 5, 5.5, 1.4, 3.0);
    crateWall(b, rnd, s * 9.5, 0.5, 4.2, false, [0.3, 0.72]);
    // Chest-high cover.
    loadedPallet(b, rnd, s * 12.5, 6.5, 2.4, 1.2, 1.1, 'cartons');
    palletStack(b, rnd, s * 14.5, -7.8, 2.4, 1.2);
    crateStack(b, rnd, s * 22, -11.2, 1.4, 1.2); // against the block wall
    palletStack(b, rnd, s * 7.5, -11.1, 1.6, 1.2);
    crate(b, rnd, s * 16.5, -1.5, 1.2, 1.1, 2.4);
    loadedPallet(b, rnd, s * 22.5, 8.0, 2.4, 1.2, 1.1, 'sacks');
    loadedPallet(b, rnd, s * 27.5, -6.5, 2.4, 1.2, 1.1, 'cartons');
    // Plant.
    conveyor(b, s * 21 - 3, s * 21 + 3, 3.0, rnd);
    forklift(b, s * 20.5, -3.5, s > 0 ? 200 : -20, s > 0 ? 0xd9a21b : 0xc8471f);
    // Full-height cover and a peek wall.
    palletStack(b, rnd, s * 25.5, 0.5, 2.4, 2.4);
    crateStack(b, rnd, s * 31.5, -2.5, 2.4, 1.6);
    container(b, s * 31.5, 7.6, 6.1, s > 0 ? 0x7c3b2f : 0x3f6b3a, true);
    crateWall(b, rnd, s * 32, -9.5, 4.2, true, [0.35, 0.75]);
    loadedPallet(b, rnd, s * 36, -8.5, 1.2, 1.2, 1.0, 'drums');
    crateStack(b, rnd, s * 36.5, 6.5, 1.6, 1.6);
    // Gantry posts (the east–west catwalk overhead).
    for (const x of [6, 14, 22]) for (const z of [9.1, 10.9]) post(b, s * x, z, UPPER_Y - 0.14, 0.18);
  });
  // Floor markings: walkway lines, a forklift route, bay numbers, stains and tyre marks.
  for (const z of [-11.4, 11.9]) decal(b, 0, z, 78, 0.12, 0xd8b21c, 0, 2);
  for (let i = 0; i < 13; i++) decal(b, -36 + i * 6, -11.0, 0.5, 0.5, 0xd8b21c, 0, 3);
  for (let i = 0; i < 40; i++) {
    const x = (rnd() - 0.5) * 74;
    const z = (rnd() - 0.5) * 20;
    decal(b, x, z, 0.4 + rnd() * 0.9, 0.3 + rnd() * 0.7, rnd() < 0.5 ? 0x84817a : 0x7d7a74, rnd() * 180, 4); // stains and scuffs
  }
  for (const s of [-1, 1]) for (let t = 0; t < 16; t++) {
    const a = t * 0.12;
    decal(b, s * (16 + Math.cos(a) * 6), -1 + Math.sin(a) * 6, 0.5, 0.18, 0x4b4945, (-a * 180) / Math.PI + 90, 5); // tyre arcs
  }
  for (const [x, z] of [[-24, -4], [24, 4], [0, 10.4], [-10, 9]] as const) {
    b.box(x, 0.006, z, 0.6, 0.012, 0.6, 0x2c2e30, nc); // drain grates
    for (let i = -2; i <= 2; i++) b.box(x + i * 0.11, 0.014, z, 0.03, 0.006, 0.55, 0x55595e, nc);
  }
  sign(out, b, 'FORKLIFT ROUTE', -16, 2.4, -11.85, 2.2, 0.5, '#f2c21b', '#111111', 0);
  sign(out, b, 'FORKLIFT ROUTE', 16, 2.4, -11.85, 2.2, 0.5, '#f2c21b', '#111111', 0);
  for (let x = -36; x <= 36; x += 8) for (const z of [-6, 4]) bayLamp(b, glow, x, z, 8.4, ROOF_Y);

  // ---- South: roofed office / dock blocks, the hall under the mezzanine -----
  both((s) => {
    const x0 = s > 0 ? BLOCK_X : -SPAWN_X;
    const x1 = s > 0 ? SPAWN_X : -BLOCK_X;
    const docks = s > 0;
    // Front wall onto the main floor: three doors and two windows.
    const front: Hole[] = [];
    for (const x of [17, 26.5, 35.5]) front.push({ a0: s * x - 1.3, a1: s * x + 1.3, b0: 0, b1: 2.6 });
    for (const x of [21.5, 31]) front.push({ a0: s * x - 1.4, a1: s * x + 1.4, b0: 1.0, b1: 2.2 });
    b.wall('x', -12, x0, x1, 0, BLOCK_H, T, OFFICE, front);
    // The side wall facing the mezzanine hall.
    b.wall('z', s * BLOCK_X, -HALF_Z, -12, 0, BLOCK_H, T, OFFICE, []);
    // Corridor wall with a door into each room, and the room partitions.
    const inner: Hole[] = [];
    for (const x of [18, 27, 36]) inner.push({ a0: s * x - 1.3, a1: s * x + 1.3, b0: 0, b1: 2.6 });
    b.wall('x', -15.2, x0, x1, 0, BLOCK_H, 0.2, OFFICE, inner);
    b.wall('z', s * 22, -HALF_Z, -15.2, 0, BLOCK_H, 0.2, OFFICE, [{ a0: -25.3, a1: -22.7, b0: 0, b1: 2.6 }]);
    b.wall('z', s * 31, -HALF_Z, -15.2, 0, BLOCK_H, 0.2, OFFICE, [{ a0: -20.3, a1: -17.7, b0: 0, b1: 2.6 }]);
    // The block's ceiling and roof (no room open to the shed above).
    b.slab(x0, x1, -HALF_Z, -12 + T / 2, BLOCK_H + 0.25, 0.25, 0x8e959a);
    glow.box((x0 + x1) / 2, BLOCK_H - 0.01, -21, x1 - x0, 0.016, 18, 0x9a9d99, nc); // ceiling tiles (lit by the room lights)
    for (let x = Math.min(x0, x1) + 1.2; x < Math.max(x0, x1); x += 1.2) b.box(x, BLOCK_H - 0.025, -21, 0.03, 0.012, 18, 0x6c6f6c, nc); // tile grid
    b.box((x0 + x1) / 2, BLOCK_H + 0.26, -21, x1 - x0, 0.02, 18, 0x5d6267, nc); // roof membrane
    for (const [x, z] of [[s * 20, -24], [s * 33, -20]] as const) {
      b.box(x, BLOCK_H + 0.75, z, 1.6, 0.9, 1.1, 0x9aa0a6, { collide: false, jitter: 0.05 }); // air-con units on the roof
      b.cylinder(x, BLOCK_H + 1.2, z, 0.35, 0.05, 0x2a2e31, nc);
      b.collider(x, BLOCK_H + 0.75, z, 1.6, 0.9, 1.1);
    }
    // Door frames on the front and corridor walls.
    for (const [x, z] of [[17, -12], [26.5, -12], [35.5, -12], [18, -15.2], [27, -15.2], [36, -15.2]] as const) {
      for (const e of [-1, 1]) b.box(s * x + e * 1.33, 1.3, z, 0.08, 2.6, 0.42, 0x3a3f44, nc);
      b.box(s * x, 2.64, z, 2.74, 0.08, 0.42, 0x3a3f44, nc);
    }
    for (const x of [21.5, 31]) for (const y of [1.0, 2.2]) b.box(s * x, y, -12, 2.9, 0.08, 0.38, 0xe2e2dc, nc); // window frames
    // Corridor: darker floor, skirting, lights, notice boards, extinguishers.
    decal(b, (x0 + x1) / 2, -13.6, x1 - x0, 3.0, 0x86837d, 0, 2);
    for (const x of [18, 24, 30, 36]) {
      b.box(s * x, BLOCK_H - 0.04, -13.6, 2.0, 0.06, 0.16, 0xdcdcd6, nc);
      glow.box(s * x, BLOCK_H - 0.08, -13.6, 1.9, 0.02, 0.1, 0xeef4ff, nc);
    }
    for (const z of [-12.17, -15.07]) b.box((x0 + x1) / 2, 0.06, z, x1 - x0, 0.12, 0.03, 0x4a4f54, nc);
    for (const x of [22.5, 32]) {
      b.box(s * x, 1.6, -15.08, 1.0, 0.7, 0.03, 0x7b5a3a, nc);
      for (let i = 0; i < 4; i++) b.box(s * x - 0.35 + i * 0.23, 1.6 + (i % 2) * 0.12, -15.05, 0.18, 0.24, 0.006, [0xf2f0e6, 0xe9d36b, 0xf2f0e6, 0x9ec3e6][i]!, nc);
    }
    b.cylinder(s * 39.4, 0.15, -14.9, 0.09, 0.55, 0xc0261e, nc);
    sign(out, b, docks ? 'DISPATCH' : 'OFFICES', s * 26.5, 3.1, -11.82, 1.8, 0.45, docks ? '#1c3c66' : '#e8e4d8', docks ? '#ffffff' : '#202020', 0);
    // Room lights.
    for (const [x, z] of [[18, -22.5], [26.5, -22.5], [35.5, -22.5], [18, -27], [26.5, -27], [35.5, -27]] as const) {
      b.box(s * x, BLOCK_H - 0.04, z, 1.4, 0.06, 0.5, 0xdcdcd6, nc);
      glow.box(s * x, BLOCK_H - 0.08, z, 1.3, 0.02, 0.4, 0xeef4ff, nc);
    }
    if (!docks) {
      // Offices: desks and cabinets; records room lined with shelving; a break room.
      desk(b, rnd, s * 16.5, -18.5, 180);
      desk(b, rnd, s * 19.5, -18.5, 180);
      desk(b, rnd, s * 16.5, -27.5, 0);
      desk(b, rnd, s * 19.5, -27.5, 0);
      for (const z of [-29.4, -28.8]) cabinet(b, s * 21.4, z, 90 * s);
      for (let z = -29.3; z <= -16.5; z += 0.7) cabinet(b, s * 30.4, z, -90 * s, 0x7c858c);
      for (const z of [-21, -26]) crateWall(b, rnd, s * 26.5, z, 4.0, true, [0.5], 0.8);
      b.box(s * 35.5, 0.38, -24, 2.4, 0.04, 1.2, 0xc9b99a, nc); // break-room table
      for (const dx of [-1, 1]) b.box(s * 35.5 + dx * 1.1, 0.18, -24, 0.06, 0.36, 1.1, 0x5a5e63, nc);
      b.collider(s * 35.5, 0.2, -24, 2.4, 0.4, 1.2);
      b.box(s * 39.6, 1.0, -27.5, 0.6, 2.0, 0.8, 0xd8d8d2, nc); // fridge
      b.collider(s * 39.6, 1.0, -27.5, 0.6, 2.0, 0.8);
      for (const x of [16.5, 19.5]) b.box(s * x, 1.8, -29.82, 1.4, 0.9, 0.03, 0xe9e6dc, nc); // whiteboards
      sign(out, b, 'RECORDS', s * 26.5, 3.0, -15.35, 1.4, 0.4, '#e8e4d8', '#202020', 180);
    } else {
      // Dock rooms: dispatch office, a lorry trailer bay you fight through, a parts store with roller doors.
      desk(b, rnd, s * 18, -18.5, 180);
      desk(b, rnd, s * 18, -27.5, 0);
      cabinet(b, s * 21.4, -29.3, 90 * s);
      for (const z of [-20.5, -24.5]) {
        b.box(s * 26.5, 1.5, z, 7.2, 3.0, 0.2, 0xe6e6e0, { collide: false, jitter: 0.04 }); // trailer sides
        b.collider(s * 26.5, 1.5, z, 7.2, 3.0, 0.2);
        for (let x = 23.2; x < 30; x += 0.6) b.box(s * x, 1.5, z + (z > -22 ? 0.11 : -0.11), 0.06, 2.8, 0.03, 0xcfcfc8, nc);
      }
      b.box(s * 26.5, 3.05, -22.5, 7.2, 0.1, 4.2, 0xd0d0ca, nc);
      glow.box(s * 26.5, 2.995, -22.5, 7.0, 0.01, 3.8, 0x9a9a94, nc); // trailer roof lining
      b.collider(s * 26.5, 3.05, -22.5, 7.2, 0.1, 4.2);
      decal(b, s * 26.5, -22.5, 7.2, 3.8, 0x6b5a45, 0, 2); // trailer floor
      for (const z of [-24.1, -20.9]) for (const x of [23.6, 24.8, 28.2, 29.4]) b.rod(s * x, 0.3, z, 0.3, 0.25, 0x1a1a1a, { collide: false, pitchDeg: 90 });
      for (const x of [34, 38]) {
        b.box(s * x, 1.8, -29.82, 3.0, 3.4, 0.06, 0x8d949a, nc); // roller doors
        for (let y = 0.2; y < 3.5; y += 0.22) b.box(s * x, y, -29.78, 3.0, 0.04, 0.03, 0x6e757b, nc);
        hazardStrip(b, s * x - 1.5, s * x + 1.5, -29.2, 0.4);
      }
      loadedPallet(b, rnd, s * 34, -24, 2.4, 1.2, 1.1, 'wrap');
      crateStack(b, rnd, s * 38.2, -19, 1.6, 1.6);
      loadedPallet(b, rnd, s * 33, -17.5, 1.2, 1.0, 1.0, 'drums');
      b.box(s * 37, 0.12, -26.5, 0.55, 0.12, 1.2, 0xc8471f, nc); // pallet truck
      b.box(s * 37, 0.7, -25.95, 0.08, 1.1, 0.08, 0x1d1f22, nc);
      sign(out, b, 'BAY 2', s * 26.5, 2.9, -15.35, 1.2, 0.4, '#1c3c66', '#ffffff', 180);
    }
  });

  // The hall under the mezzanine (x −14..14, z −30..−17): server racks, crates, columns.
  for (const z of [-27.9, -26.75, -25.6, -24.45]) {
    b.box(0, 1.2, z, 2.4, 2.4, 1.1, 0x1f2326, { collide: false, jitter: 0.04 });
    for (let y = 0.4; y < 2.2; y += 0.3) for (const sx of [-1, 1]) glow.box(sx * 1.205, y, z + (rnd() - 0.5) * 0.6, 0.01, 0.03, 0.05, rnd() < 0.7 ? 0x39ff6a : 0xffb020, nc);
  }
  b.collider(0, 1.2, -26.2, 2.4, 2.4, 4.4);
  both((s) => {
    crate(b, rnd, s * 5.5, -21, 1.2, 1.1, 2.4);
    crateWall(b, rnd, s * 9.5, -26, 3.0, false, [0.5]);
    for (const z of [-17.4, -24]) post(b, s * 7, z, UPPER_Y - 0.3, 0.4);
    for (const x of [4, 10]) batten(b, glow, s * x, -22, UPPER_Y - 0.4, 2.0);
  });
  glow.box(0, UPPER_Y - 0.31, -23.5, 28, 0.02, 13, 0x6f7477, nc); // the mezzanine's underside
  for (let x = -12; x <= 12; x += 3) b.box(x, UPPER_Y - 0.42, -23.5, 0.18, 0.2, 13, 0x3e4449, nc); // its joists

  // ---- Upper level -------------------------------------------------------------
  // Mezzanine (x −14..14, z −30..−17) with its shift office, which has its own roof.
  b.slab(-BLOCK_X, BLOCK_X, -HALF_Z, -17, UPPER_Y, 0.3, STEEL);
  for (let x = -13.5; x <= 13.5; x += 1) decal(b, x, -23.5, 0.03, 13, 0x3c4146, 0, 1 + UPPER_Y / 0.012);
  const mezzWin = (a0: number, a1: number): Hole[] => {
    const h: Hole[] = [];
    for (let a = a0 + 0.3; a + 1.6 <= a1 - 0.3; a += 2.1) h.push({ a0: a, a1: a + 1.6, b0: UPPER_Y + 1.0, b1: UPPER_Y + 2.2 });
    return h;
  };
  b.wall('x', -23, -8, 8, UPPER_Y, UPPER_Y + 2.8, 0.14, 0xc9c4b6, [{ a0: -1.3, a1: 1.3, b0: UPPER_Y, b1: UPPER_Y + 2.3 }, ...mezzWin(1.3, 8), ...mezzWin(-8, -1.3)]);
  for (const s of [-1, 1]) b.wall('z', s * 8, -HALF_Z, -23, UPPER_Y, UPPER_Y + 2.8, 0.14, 0xc9c4b6, [{ a0: -27.8, a1: -25.2, b0: UPPER_Y, b1: UPPER_Y + 2.3 }]);
  b.slab(-8.07, 8.07, -HALF_Z, -22.93, UPPER_Y + 3.0, 0.2, 0xbdb8aa); // office roof
  glow.box(0, UPPER_Y + 2.79, -26.5, 16, 0.02, 7, 0x9d9b94, nc); // ceiling tiles
  b.pushFrame(0, UPPER_Y, 0);
  desk(b, rnd, -4, -29, 0);
  desk(b, rnd, 4, -29, 0);
  desk(b, rnd, 0, -26, 180);
  cabinet(b, -7.5, -24.5, 90);
  cabinet(b, 7.5, -24.5, -90);
  b.popFrame();
  for (const x of [-4, 4]) {
    b.box(x, UPPER_Y + 2.74, -26.5, 1.4, 0.06, 0.5, 0xdcdcd6, nc);
    glow.box(x, UPPER_Y + 2.7, -26.5, 1.3, 0.02, 0.4, 0xeef4ff, nc);
  }
  sign(out, b, 'SHIFT OFFICE', 0, UPPER_Y + 2.45, -22.85, 1.8, 0.4, '#e8e4d8', '#202020', 0);
  // Mezzanine edge rails: along the front (gaps for the bridge and both stairs) and both sides.
  both((s) => {
    railing(b, 'x', -17, s > 0 ? 1.2 : -12.2, s > 0 ? 12.2 : -1.2, UPPER_Y);
    railing(b, 'z', s * BLOCK_X, -HALF_Z, -17, UPPER_Y);
  });

  // North catwalk (z 27..30) with landings for its stairs.
  catwalkDeck(b, -37, 37, 27, HALF_Z, UPPER_Y);
  both((s) => {
    catwalkDeck(b, s > 0 ? 23.5 : -25.5, s > 0 ? 25.5 : -23.5, 25, 27, UPPER_Y);
    railing(b, 'x', 27, s > 0 ? 1.2 : -23.5, s > 0 ? 23.5 : -1.2, UPPER_Y);
    railing(b, 'x', 27, s > 0 ? 25.5 : -37, s > 0 ? 37 : -25.5, UPPER_Y);
    railing(b, 'x', 25, s > 0 ? 23.5 : -25.5, s > 0 ? 25.5 : -23.5, UPPER_Y);
    railing(b, 'z', s * 23.5, 25, 27, UPPER_Y);
    railing(b, 'z', s * 37, 27, HALF_Z, UPPER_Y);
  });
  // Kit left on the walkways (staggered so no view runs the length of one).
  both((s) => {
    crate(b, rnd, s * 12, 29.3, 1.4, 1.3, 1.1, UPPER_Y);
    crate(b, rnd, s * 6, 27.6, 1.2, 1.1, 0.9, UPPER_Y);
    crate(b, rnd, s * 31, 29.3, 1.2, 1.3, 1.1, UPPER_Y);
    crate(b, rnd, s * 9, 9.45, 1.2, 1.1, 0.8, UPPER_Y);
    crate(b, rnd, s * 20, 10.55, 1.2, 1.3, 0.8, UPPER_Y);
  });
  // East–west gantry over the main floor (z 9..11, x −30..30).
  catwalkDeck(b, -30, 30, 9, 11, UPPER_Y);
  both((s) => {
    railing(b, 'x', 9, s > 0 ? 1.2 : -30, s > 0 ? 30 : -1.2, UPPER_Y);
    railing(b, 'x', 11, s > 0 ? 1.2 : -30, s > 0 ? 30 : -1.2, UPPER_Y);
  });
  // The bridge joining the mezzanine, the gantry and the catwalk (x −1.2..1.2).
  catwalkDeck(b, -1.2, 1.2, -17, 27, UPPER_Y);
  for (const s of [-1, 1]) {
    railing(b, 'z', s * 1.2, -17, 9, UPPER_Y);
    railing(b, 'z', s * 1.2, 11, 27, UPPER_Y);
  }
  for (const z of [-8, 13.2]) post(b, 0, z, UPPER_Y - 0.14, 0.18);

  // ---- Stairs: six ways up -------------------------------------------------
  both((s) => {
    stairsX(b, s * 32, s * 25.5, 26, 2.0, 0, UPPER_Y);
    railing2(b, s * 32, s * 25.5, 25, 0, UPPER_Y);
    stairsX(b, s * 37, s * 30, 10, 2.0, 0, UPPER_Y);
    railing2(b, s * 37, s * 30, 9, 0, UPPER_Y);
    railing2(b, s * 37, s * 30, 11, 0, UPPER_Y);
    stairsZ(b, s * 13.1, -10, -17, 1.8, 0, UPPER_Y);
    railing2Z(b, s * 12.2, -10, -17, 0, UPPER_Y);
    railing2Z(b, s * 14.0, -10, -17, 0, UPPER_Y);
  });

  // ---- Signs --------------------------------------------------------------------
  both((s) => {
    sign(out, b, s > 0 ? 'B' : 'A', s * (SPAWN_X - 0.2), 3.2, 3, 0.9, 0.9, s > 0 ? '#b8352b' : '#2f6fb8', '#ffffff', s > 0 ? -90 : 90);
    sign(out, b, 'FIRE EXIT', s * 45.8, 2.4, 8, 1.2, 0.4, '#1f8a3c', '#ffffff', s > 0 ? -90 : 90);
  });
  sign(out, b, 'NO SMOKING', -10, 2.2, 29.8, 1.2, 0.4, '#e8e4d8', '#b8352b', 180);
  sign(out, b, 'HI-VIS MUST BE WORN', 10, 2.2, 29.8, 2.2, 0.4, '#1c3c66', '#ffffff', 180);
  sign(out, b, 'MAX LOAD 1000 KG PER BAY', 6, 3.4, 14.38, 2.6, 0.35, '#f2c21b', '#111111', 180);

  // ---- Lighting ---------------------------------------------------------------
  const lit = glow.build();
  lit.material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  lit.castShadow = false;
  lit.receiveShadow = false;
  out.add(lit);
  // Four real lights (no shadows: each light costs every pixel).
  for (const [x, y, z, c, i, r] of [
    [-18, 8, 0, 0xfff0d8, 44, 30], [18, 8, 0, 0xfff0d8, 44, 30],
    [0, 8, 20, 0xf4efe4, 34, 30], [0, 4.2, -24, 0xf4ecdf, 24, 18],
  ] as const) {
    const l = new PointLight(c, i, r, 1.5);
    const [wx, wy, wz] = arenaWorld(x, z, y);
    l.position.set(wx, wy, wz);
    out.add(l);
    arenaLights.push(l);
  }
  // Pools of light on the floor under the lamps.
  const pool = new MeshBasicMaterial({ map: poolTexture(), transparent: true, depthWrite: false, blending: AdditiveBlending });
  const disc = new PlaneGeometry(7, 7).rotateX(-Math.PI / 2);
  for (let x = -36; x <= 36; x += 8) for (const z of [-6, 4]) {
    const m = new Mesh(disc, pool);
    const [wx, wy, wz] = arenaWorld(x, z, 0.08);
    m.position.set(wx, wy, wz);
    out.add(m);
    arenaLights.push(m);
  }
  showRifleArenaLights(false);
  return out;
}

/** A wall sign at local (x, y, z) facing `yawDeg`. */
function sign(out: Group, b: StaticBuilder, text: string, x: number, y: number, z: number, w: number, h: number, bg: string, fg: string, yawDeg: number): void {
  const m = makeSign(text, w, h, bg, fg);
  const p = b.toWorld(x, y, z);
  m.position.copy(p);
  m.rotation.y = (yawDeg * Math.PI) / 180;
  out.add(m);
}

/** A flight of steps along x from (x0, y0) to (x1, y1) at z, `w` wide. Solid underneath, with a nosing on each tread. */
function stairsX(b: StaticBuilder, x0: number, x1: number, z: number, w: number, y0: number, y1: number): void {
  const n = Math.ceil((y1 - y0) / 0.29);
  const run = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const top = y0 + ((i + 1) * (y1 - y0)) / n;
    b.box(x0 + run * (i + 0.5), top / 2, z, Math.abs(run), top, w, STEEL, { jitter: 0.03 });
    b.box(x0 + run * (i + 0.5) - run * 0.42, top + 0.008, z, 0.06, 0.016, w, 0xd8b21c, nc);
  }
}

/** The same along z. */
function stairsZ(b: StaticBuilder, x: number, z0: number, z1: number, w: number, y0: number, y1: number): void {
  const n = Math.ceil((y1 - y0) / 0.29);
  const run = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const top = y0 + ((i + 1) * (y1 - y0)) / n;
    b.box(x, top / 2, z0 + run * (i + 0.5), w, top, Math.abs(run), STEEL, { jitter: 0.03 });
    b.box(x, top + 0.008, z0 + run * (i + 0.5) - run * 0.42, w, 0.016, 0.06, 0xd8b21c, nc);
  }
}

/** A sloping handrail with posts beside a flight running along x. Solid to walk into, open to bullets. */
function railing2(b: StaticBuilder, x0: number, x1: number, z: number, y0: number, y1: number): void {
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    b.box(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 0.5, z, 0.05, 1.0, 0.05, 0xd8b21c, nc);
  }
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ang = (Math.atan2(y1 - y0, Math.abs(x1 - x0)) * 180) / Math.PI;
  const roll = x1 > x0 ? ang : -ang;
  b.box((x0 + x1) / 2, (y0 + y1) / 2 + 1.0, z, len, 0.05, 0.05, 0xd8b21c, { collide: false, rollDeg: roll });
  b.box((x0 + x1) / 2, (y0 + y1) / 2 + 0.5, z, len, 0.04, 0.04, 0xd8b21c, { collide: false, rollDeg: roll });
  b.collider((x0 + x1) / 2, (y0 + y1) / 2 + 0.55, z, len, 1.1, 0.08, { seeThrough: true, rollDeg: roll });
}

/** The same beside a flight running along z. */
function railing2Z(b: StaticBuilder, x: number, z0: number, z1: number, y0: number, y1: number): void {
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    b.box(x, y0 + (y1 - y0) * t + 0.5, z0 + (z1 - z0) * t, 0.05, 1.0, 0.05, 0xd8b21c, nc);
  }
  const len = Math.hypot(z1 - z0, y1 - y0);
  const ang = (Math.atan2(y1 - y0, Math.abs(z1 - z0)) * 180) / Math.PI;
  // Pitch tips the rail's far end (−z) up when the flight climbs towards −z.
  const pitch = z1 < z0 ? ang : -ang;
  b.box(x, (y0 + y1) / 2 + 1.0, (z0 + z1) / 2, 0.05, 0.05, len, 0xd8b21c, { collide: false, pitchDeg: pitch });
  b.box(x, (y0 + y1) / 2 + 0.5, (z0 + z1) / 2, 0.04, 0.04, len, 0xd8b21c, { collide: false, pitchDeg: pitch });
  b.collider(x, (y0 + y1) / 2 + 0.55, (z0 + z1) / 2, 0.08, 1.1, len, { seeThrough: true, pitchDeg: pitch });
}
