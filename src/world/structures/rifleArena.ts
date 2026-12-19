import { AdditiveBlending, CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, BoxGeometry, DoubleSide, type Object3D } from 'three';
import { terrainHeight } from '../terrain';
import { StaticBuilder, type Hole } from '../builder';
import { makeSign } from '../sign';
import { bayLamp, batten, cabinet, conveyor, container, crate, crateStack, decal, desk, forklift, hazardStrip, loadedPallet, palletStack, rack, seeded } from './rifleProps';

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
const CONTAINER = 0x2f5d7c;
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

const nc = { collide: false } as const;
/** Railing colliders: you can't walk through them, but bullets and eyes pass between the bars. */
const RAIL = { seeThrough: true } as const;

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
  r.addColorStop(0, 'rgba(255,244,214,0.55)');
  r.addColorStop(0.5, 'rgba(255,240,200,0.18)');
  r.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

/**
 * Build the arena: the shell, the three lanes with their cover (each prop
 * with a collider matching it), the upper level and stairs, the roof
 * structure, floor markings, signs and lights. Returns the parts that need
 * their own material (lamps, glass, signs, light pools and shafts).
 */
export function buildRifleArena(b: StaticBuilder): Group {
  const [ox, oy, oz] = arenaWorld(0, 0);
  b.setFrame(ox, oy, oz, 0);
  const glow = new StaticBuilder(null, 61);
  glow.setFrame(ox, oy, oz, 0);
  const out = new Group();
  const rnd = seeded(4242);

  // ---- Shell ---------------------------------------------------------------
  b.slab(-HALF_X - T, HALF_X + T, -HALF_Z - T, HALF_Z + T, 0, 0.6, FLOOR, [], { jitter: 0.03 });
  // Walls: painted block to 2.4 m (a darker dado), cladding above, with a steel column every 8 m.
  b.wall('x', -HALF_Z - T / 2, -HALF_X - T, HALF_X + T, 0, ROOF_Y, T, WALL, []);
  b.wall('x', HALF_Z + T / 2, -HALF_X - T, HALF_X + T, 0, ROOF_Y, T, WALL, []);
  b.wall('z', -HALF_X - T / 2, -HALF_Z, HALF_Z, 0, ROOF_Y, T, WALL, []);
  b.wall('z', HALF_X + T / 2, -HALF_Z, HALF_Z, 0, ROOF_Y, T, WALL, []);
  b.box(0, 1.2, -HALF_Z + 0.01, HALF_X * 2, 2.4, 0.02, 0x6f777c, nc);
  b.box(0, 1.2, HALF_Z - 0.01, HALF_X * 2, 2.4, 0.02, 0x6f777c, nc);
  for (const s of [-1, 1]) b.box(s * (HALF_X - 0.01), 1.2, 0, 0.02, 2.4, HALF_Z * 2, 0x6f777c, nc);
  for (const s of [-1, 1]) for (let x = -24; x <= 24; x += 8) {
    if (s > 0 && Math.abs(x) >= 20) continue; // the catwalk stairs run along the north wall there
    b.box(x, ROOF_Y / 2, s * (HALF_Z - 0.15), 0.35, ROOF_Y, 0.3, 0x3e4449, nc);
    b.collider(x, ROOF_Y / 2, s * (HALF_Z - 0.15), 0.35, ROOF_Y, 0.3);
  }
  b.slab(-HALF_X - T, HALF_X + T, -HALF_Z - T, HALF_Z + T, ROOF_Y + 0.3, 0.3, 0x3f4549);
  // The roof's underside: pale insulated panels with seams, so the ceiling isn't a black void.
  b.box(0, ROOF_Y - 0.01, 0, HALF_X * 2, 0.02, HALF_Z * 2, 0xa7aeb3, { collide: false, jitter: 0.03 });
  for (let x = -30; x <= 30; x += 2) b.box(x, ROOF_Y - 0.03, 0, 0.04, 0.02, HALF_Z * 2, 0x7c8388, nc);

  // Roof structure: trusses across the short span every 8 m, purlins, a big duct, pipes and cable trays.
  for (let x = -28; x <= 28; x += 8) {
    b.box(x, 7.7, 0, 0.18, 0.18, HALF_Z * 2, STEEL, nc);
    b.box(x, ROOF_Y - 0.05, 0, 0.18, 0.12, HALF_Z * 2, STEEL, nc);
    for (let z = -18; z <= 18; z += 3) {
      b.box(x, 8.35, z, 0.08, 1.3, 0.08, STEEL, nc);
      b.box(x, 8.35, z + 1.5, 0.08, 1.6, 0.08, STEEL, { collide: false, rollDeg: 0, pitchDeg: 40 });
    }
  }
  for (const z of [-15, -7.5, 0, 7.5, 15]) b.box(0, ROOF_Y - 0.15, z, HALF_X * 2, 0.14, 0.1, 0x4d5358, nc);
  b.rod(0, 8.1, 4.5, 0.42, HALF_X * 2 - 1, 0xa9aeb2, { collide: false, rollDeg: 90, jitter: 0.04 });
  for (let x = -28; x <= 28; x += 3) b.rod(x, 8.1, 4.5, 0.44, 0.06, 0x7f858a, { collide: false, rollDeg: 90 });
  for (const [z, y, c] of [[-19.6, 6.9, 0xb8352b], [-19.5, 6.6, 0x3a6ea5], [-19.4, 6.3, 0x9aa0a6]] as const) b.rod(0, y, z, 0.07, HALF_X * 2 - 0.6, c, { collide: false, rollDeg: 90 });
  b.collider(0, 8.1, 4.5, HALF_X * 2 - 1, 0.84, 0.84); // the duct and pipes stop bullets
  b.collider(0, 6.6, -19.5, HALF_X * 2 - 0.6, 0.8, 0.3);
  for (const z of [11, 15]) {
    b.collider(0, 6.63, z, 52, 0.12, 0.4);
    b.box(0, 6.6, z, 52, 0.06, 0.4, 0x7a7f84, nc);
    b.box(0, 6.66, z, 52, 0.06, 0.25, 0x2a2a2a, nc); // cables
  }

  // Skylights: bright panels in the roof, with soft shafts of light below.
  const shaftMat = new MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0.045, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  for (const x of [-20, -4, 4, 20]) for (const z of [-2, 13]) {
    glow.box(x, ROOF_Y - 0.02, z, 2.2, 0.04, 3.2, 0xdfeeff, nc);
    b.box(x, ROOF_Y - 0.06, z, 2.5, 0.06, 3.5, 0x2a2e31, nc);
    const sh = new Mesh(new BoxGeometry(2.0, ROOF_Y - 0.1, 3.0), shaftMat);
    const [wx, wy, wz] = arenaWorld(x + 0.6, z + 0.4, (ROOF_Y - 0.1) / 2);
    sh.position.set(wx, wy, wz);
    sh.rotation.z = -0.12;
    out.add(sh);
    arenaLights.push(sh);
  }

  // ---- Spawn rooms (x ±27..32): staging areas with lockers, four exits each.
  both((s) => {
    const holes: Hole[] = [
      { a0: 10.1, a1: 12.3, b0: 0, b1: 2.6 }, // to aisle 1
      { a0: 0.2, a1: 2.8, b0: 0, b1: 2.6 }, // to the main floor
      { a0: -10.8, a1: -8.4, b0: 0, b1: 2.6 }, // to the south corridor
      { a0: 18.0, a1: 19.85, b0: 0, b1: 2.6 }, // straight onto the catwalk stairs
    ];
    b.wall('z', s * 27, -HALF_Z, HALF_Z, 0, ROOF_Y, T, SPAWN, holes);
    // Screens just inside each door (no one can look in), as steel mesh-and-frame partitions.
    for (const [z, w] of [[1.5, 3.4], [11.2, 3.0], [-9.6, 3.0]] as const) {
      b.box(s * 28.8, 1.3, z, 0.12, 2.6, w, 0x4a5560, nc);
      b.box(s * 28.8, 2.62, z, 0.2, 0.06, w + 0.1, 0xd8b21c, nc);
      b.collider(s * 28.8, 1.3, z, 0.14, 2.6, w);
    }
    // Lockers along the back wall, benches.
    for (let z = -18; z <= 16; z += 0.62) {
      if (Math.abs(z - 6.2) < 2 || Math.abs(z + 4.5) < 1) continue;
      b.box(s * 31.6, 0.95, z, 0.5, 1.9, 0.6, s > 0 ? 0x7a4646 : 0x46607a, { collide: false, jitter: 0.06 });
      b.box(s * 31.34, 1.5, z, 0.02, 0.18, 0.3, 0x24282c, nc);
    }
    for (const [z0, z1] of [[-18.3, -5.5], [-3.5, 4.2], [8.2, 16.3]] as const) b.collider(s * 31.6, 0.95, (z0 + z1) / 2, 0.5, 1.9, z1 - z0);
    b.box(s * 30.6, 0.25, -16.5, 0.4, 0.45, 3, 0x6b5a45, nc);
    b.collider(s * 30.6, 0.25, -16.5, 0.4, 0.5, 3);
    decal(b, s * 29.8, 1.5, 3.4, 3.4, s > 0 ? 0x6b2b2b : 0x2b4a6b);
    for (let i = 0; i < 4; i++) batten(b, glow, s * 29.8, -15 + i * 10, 4.2, 2.4);
    // Team-coloured band and kick rail along the inner wall, so each side reads at a glance.
    const team = s > 0 ? 0x8a2f2a : 0x2a5a8a;
    const gaps = [...holes].sort((p, q) => p.a0 - q.a0);
    let from = -HALF_Z + 0.2;
    for (const g of [...gaps, { a0: HALF_Z - 0.2, a1: HALF_Z }]) {
      const len = g.a0 - 0.05 - from;
      if (len > 0.1) {
        b.box(s * (27 + (s > 0 ? 0.16 : -0.16) * s), 1.15, from + len / 2, 0.04, 0.32, len, team, nc);
        b.box(s * (27 + (s > 0 ? 0.16 : -0.16) * s), 0.12, from + len / 2, 0.05, 0.24, len, 0x2a2e33, nc);
      }
      from = g.a1 + 0.05;
    }
    // Kit against the lockers (clear of the doors and the fire exit): ammo cans, a gear table, a rifle rack.
    for (const z of [-12.5, -6.8, 13.6]) {
      crate(b, rnd, s * 30.85, z, 0.7, 0.55, 1.0);
      b.box(s * 30.85, 0.66, z - 0.22, 0.3, 0.18, 0.4, 0x4b5a3a, nc); // ammo can on top
      b.box(s * 30.85, 0.66, z + 0.24, 0.3, 0.18, 0.4, 0x4b5a3a, nc);
    }
    b.box(s * 30.8, 0.78, -1.9, 0.8, 0.06, 1.6, 0x5a5e63, nc); // gear table
    b.box(s * 30.8, 0.38, -1.9, 0.7, 0.76, 0.06, 0x3a3e43, nc);
    b.collider(s * 30.8, 0.4, -1.9, 0.8, 0.8, 1.6);
    b.box(s * 30.75, 0.86, -2.3, 0.34, 0.1, 0.5, 0x2c3a2c, nc); // folded vest
    b.box(s * 30.75, 0.85, -1.5, 0.22, 0.08, 0.3, 0x1c1e20, nc); // radio
    b.box(s * 31.25, 1.6, 9.9, 0.1, 1.6, 1.9, 0x3a3e43, nc); // rifle rack board
    for (let i = 0; i < 5; i++) {
      const z = 9.15 + i * 0.38;
      b.box(s * 31.12, 1.45, z, 0.08, 1.0, 0.06, 0x1a1c1e, nc); // racked rifle
      b.box(s * 31.1, 1.2, z, 0.12, 0.22, 0.08, 0x1a1c1e, nc); // its magazine
    }
    // Exit markings on the floor at the doors.
    for (const z of [11.2, 1.5, -9.6]) hazardStrip(b, s * 27.3, s * 28.6, z + 1.9);
  });

  // ---- North: shelving aisles ----------------------------------------------
  for (const row of RACK_ROWS) for (const [a, c] of row.segs) both((s) => rack(b, rnd, Math.min(s * a, s * c), Math.max(s * a, s * c), row.z));
  palletStack(b, rnd, 0, 11.0, 2.4, 2.75);
  both((s) => palletStack(b, rnd, s * 14.9, 15.0, 2.4, 2.75));
  palletStack(b, rnd, 0, 18.8, 2.4, 2.35);
  // Aisle floors a shade darker, with worn yellow edge lines; aisle letters on the rack ends.
  for (const [z, name] of [[11, 'A1'], [15, 'A2'], [18.8, 'A3']] as const) {
    decal(b, 0, z, 52, z > 18 ? 2.2 : 2.6, 0x7b7872, 0, 0.002);
    for (const e of [-1, 1]) decal(b, 0, z + e * (z > 18 ? 1.05 : 1.25), 52, 0.08, 0xc8a21c, 0, 0.004);
    both((s) => sign(out, b, name, s * 26.2, 3.2, z, 0.7, 0.45, '#f2c21b', '#111111', s > 0 ? -90 : 90));
  }
  for (const x of [-22, -14, -6, 6, 14, 22]) batten(b, glow, x, 11, 6.2, 2.4);
  for (const x of [-18, -2, 10]) batten(b, glow, x, 15, 6.2, 2.4);
  for (const x of [-14, 4, 16]) batten(b, glow, x, 18.9, 4.05, 2.0);

  // ---- Main floor ----------------------------------------------------------
  container(b, 0, -0.3, 8.2, CONTAINER);
  palletStack(b, rnd, 0, 7.7, 2.4, 1.4);
  palletStack(b, rnd, 0, -7.2, 2.4, 1.6);
  crate(b, rnd, 0, 4.1, 1.2, 2.4, 0.6);
  both((s) => {
    crateStack(b, rnd, s * 4.6, -5.1, 1.4, 3.0);
    palletStack(b, rnd, s * 4.6, 5.7, 1.4, 3.0);
    // Chest-high cover.
    loadedPallet(b, rnd, s * 9.5, 2.5, 2.4, 1.2, 1.1, 'cartons');
    crate(b, rnd, s * 13.5, -2.0, 1.2, 1.1, 2.4);
    loadedPallet(b, rnd, s * 18.0, 4.0, 2.4, 1.2, 1.1, 'wrap');
    crate(b, rnd, s * 22.5, -1.5, 1.2, 1.1, 2.4);
    conveyor(b, s * 8.5 - 2, s * 8.5 + 2, -3.5, rnd);
    // Full-height cover.
    crateStack(b, rnd, s * 15.5, 1.5, 2.4, 2.4);
    palletStack(b, rnd, s * 20.0, -5.0, 2.4, 2.4);
    crateStack(b, rnd, s * 24.5, 6.0, 2.4, 1.6);
    forklift(b, s * 18.5, -1.0, s > 0 ? 200 : -20, s > 0 ? 0xd9a21b : 0xc8471f);
  });
  // Floor markings: walkway lines, forklift route, hatched zones at the doors, bay numbers, stains and tyre marks.
  for (const z of [-7.4, 7.9]) decal(b, 0, z, 54, 0.1, 0xd8b21c);
  for (const x of [-26, 26]) for (const z of [-1, 4]) hazardStrip(b, x - 1, x + 1, z, 0.35);
  for (let i = 0; i < 9; i++) {
    const x = -24 + i * 6;
    decal(b, x, -7.0, 0.5, 0.5, 0xd8b21c, 0, 0.005);
  }
  for (let i = 0; i < 26; i++) {
    const x = (rnd() - 0.5) * 50;
    const z = (rnd() - 0.5) * 14;
    decal(b, x, z, 0.4 + rnd() * 0.8, 0.3 + rnd() * 0.6, rnd() < 0.5 ? 0x84817a : 0x7d7a74, rnd() * 180, 0.003); // stains and scuffs
  }
  for (const s of [-1, 1]) for (let t = 0; t < 14; t++) {
    const a = t * 0.13;
    decal(b, s * (14 + Math.cos(a) * 5), -1 + Math.sin(a) * 5, 0.5, 0.18, 0x4b4945, (-a * 180) / Math.PI + 90, 0.0035); // tyre arcs
  }
  sign(out, b, 'FORKLIFT ROUTE', -12, 2.4, -7.85, 2.2, 0.5, '#f2c21b', '#111111', 0);
  sign(out, b, 'FORKLIFT ROUTE', 12, 2.4, -7.85, 2.2, 0.5, '#f2c21b', '#111111', 0);
  for (const x of [-20, -12, -4, 4, 12, 20]) for (const z of [-3.5, 4.5]) bayLamp(b, glow, x, z, 7.0, ROOF_Y);

  // ---- South: corridor, offices (A), loading bay (B), the hall under the mezzanine
  const southDoors: Hole[] = [];
  for (const x of [5.5, 15.5, 24.0]) for (const s of [1, -1]) southDoors.push({ a0: s * x - 1.3, a1: s * x + 1.3, b0: 0, b1: 2.6 });
  // Interior windows looking over the main floor, between the doors.
  for (const x of [10.5, 20]) for (const s of [1, -1]) southDoors.push({ a0: s * x - 1.2, a1: s * x + 1.2, b0: 1.1, b1: 2.1 });
  b.wall('x', -8, -27, 27, 0, UPPER_Y, T, OFFICE, southDoors);
  const roomDoors: Hole[] = [];
  for (const x of [2.5, 12.5, 21.2]) for (const s of [1, -1]) roomDoors.push({ a0: s * x - 1.3, a1: s * x + 1.3, b0: 0, b1: 2.6 });
  b.wall('x', -11, -27, 27, 0, UPPER_Y, T, OFFICE, roomDoors);
  for (const x of [10.5, 20]) for (const s of [1, -1]) for (const y of [1.1, 2.1]) b.box(s * x, y, -8, 2.5, 0.08, 0.36, 0xe2e2dc, nc); // window frames
  decal(b, 0, -9.5, 54, 3, 0x86837d, 0, 0.002); // corridor floor
  for (const x of [-22, -14, -6, 6, 14, 22]) batten(b, glow, x, -9.5, 4.2, 2.0);
  // Door frames, skirting, notice boards and fire points along the corridor and rooms.
  for (const [x, z] of [[5.5, -8], [15.5, -8], [24, -8], [2.5, -11], [12.5, -11], [21.2, -11]] as const) for (const s of [-1, 1]) {
    for (const e of [-1, 1]) b.box(s * x + e * 1.33, 1.3, z, 0.08, 2.6, 0.4, 0x3a3f44, nc);
    b.box(s * x, 2.64, z, 2.74, 0.08, 0.4, 0x3a3f44, nc);
  }
  for (const z of [-8.17, -10.83]) b.box(0, 0.06, z, 54, 0.12, 0.02, 0x4a4f54, nc);
  for (const [x, z, f] of [[-9, -8.2, 1], [9, -8.2, 1], [-17, -10.8, -1], [17, -10.8, -1]] as const) {
    b.box(x, 1.6, z - f * 0.02, 1.0, 0.7, 0.03, 0x7b5a3a, nc); // notice board
    for (let i = 0; i < 4; i++) b.box(x - 0.35 + i * 0.23, 1.6 + (i % 2) * 0.12, z - f * 0.04, 0.18, 0.24, 0.005, [0xf2f0e6, 0xe9d36b, 0xf2f0e6, 0x9ec3e6][i]!, nc);
  }
  for (const x of [-26.4, 26.4, -3.2, 3.2]) {
    b.cylinder(x, 0.15, -10.7, 0.09, 0.55, 0xc0261e, nc); // extinguisher
    b.box(x, 1.15, -10.83, 0.35, 0.25, 0.01, 0xc0261e, nc);
  }
  both((s) => {
    b.wall('z', s * 10, -20, -11, 0, UPPER_Y, T, OFFICE, [{ a0: -17.6, a1: -15.0, b0: 0, b1: 2.6 }]);
    b.wall('z', s * 20, -20, -11, 0, UPPER_Y, T, OFFICE, [{ a0: -14.2, a1: -11.6, b0: 0, b1: 2.6 }]);
    // The long room / trailer you fight through (open both ends).
    const trailer = s > 0;
    const sideC = trailer ? 0xe6e6e0 : 0xb9b4a6;
    for (const z of [-18.6, -15.9]) {
      b.box(s * 15, 1.5, z, 6, 3.0, 0.2, sideC, { collide: false, jitter: 0.04 });
      b.collider(s * 15, 1.5, z, 6, 3.0, 0.2);
      if (trailer) for (let x = 12.2; x < 18; x += 0.5) b.box(s * x, 1.5, z + (z < -17 ? 0.11 : -0.11), 0.06, 2.8, 0.03, 0xcfcfc8, nc);
    }
    b.box(s * 15, 3.05, -17.25, 6, 0.1, 2.9, trailer ? 0xd0d0ca : 0x9c978a, nc);
    b.collider(s * 15, 3.05, -17.25, 6, 0.1, 2.9);
    if (trailer) {
      decal(b, s * 15, -17.25, 6, 2.5, 0x6b5a45, 0, 0.01); // trailer floor boards
      for (const z of [-18.3, -16.2]) for (const x of [12.4, 13.6, 16.6, 17.8]) b.rod(s * x, 0.3, z, 0.3, 0.25, 0x1a1a1a, { collide: false, pitchDeg: 90 });
      sign(out, b, 'BAY 2', s * 15, 2.4, -18.47, 1.2, 0.45, '#1c3c66', '#ffffff', 0);
    } else {
      for (const x of [13, 15, 17]) b.box(s * x, 1.6, -15.95, 0.9, 0.6, 0.02, 0x5a6a7a, nc); // pinboards
      sign(out, b, 'RECORDS', s * 15, 2.4, -18.47, 1.4, 0.45, '#e8e4d8', '#202020', 0);
    }
    // End room cover: a reception counter (offices) / a loaded pallet (bay); a tall unit.
    if (trailer) {
      loadedPallet(b, rnd, s * 23.5, -16.5, 2.4, 1.2, 1.1, 'wrap');
      crateStack(b, rnd, s * 25.5, -13.0, 1.6, 1.6);
      loadedPallet(b, rnd, s * 21.6, -19.0, 1.2, 1.0, 1.0, 'drums');
      crateStack(b, rnd, s * 19.2, -9.5, 1.2, 1.0);
    } else {
      b.box(s * 23.5, 0.55, -16.5, 2.4, 1.1, 1.2, 0x8a7a62, { collide: false, jitter: 0.05 });
      b.box(s * 23.5, 1.12, -16.5, 2.5, 0.05, 1.3, 0xd8d2c0, nc);
      b.collider(s * 23.5, 0.55, -16.5, 2.4, 1.1, 1.2);
      b.box(s * 25.5, 1.2, -13.0, 1.6, 2.4, 1.6, 0x6f7c88, { collide: false, jitter: 0.05 }); // stationery cupboard
      for (const y of [0.6, 1.2, 1.8]) b.box(s * 25.5 - s * 0.81, y, -13, 0.02, 0.03, 1.4, 0x2a2c2e, nc);
      b.collider(s * 25.5, 1.2, -13.0, 1.6, 2.4, 1.6);
      b.box(s * 19.2, 1.2, -9.5, 1.2, 2.4, 1.0, 0x5d6b78, { collide: false, jitter: 0.05 }); // tall lockers
      b.box(s * 19.2 - s * 0.61, 1.2, -9.5, 0.02, 2.3, 0.02, 0x2a2c2e, nc);
      b.collider(s * 19.2, 1.2, -9.5, 1.2, 2.4, 1.0);
    }
    // Under the mezzanine: low cover.
    crate(b, rnd, s * 4.5, -15.5, 1.2, 1.1, 2.4);
    // Room furniture, kept to the walls.
    if (!trailer) {
      desk(b, rnd, s * 14.5, -12.2, 180);
      desk(b, rnd, s * 24.8, -19.2, 0);
      for (const z of [-19.5, -18.9]) cabinet(b, s * 21.0, z + 0.0, 90 * s);
      cabinet(b, s * 26.6, -17.6, -90 * s);
      cabinet(b, s * 26.6, -18.2, -90 * s);
      for (const x of [21.5, 24.5]) b.box(s * x, 1.7, -19.84, 1.2, 0.8, 0.03, 0xe9e6dc, nc); // whiteboards
      sign(out, b, 'OFFICES', s * 18, 3.3, -11.18, 1.6, 0.45, '#e8e4d8', '#202020', 180);
    } else {
      // Loading bay: roller doors and dock levellers on the outside wall, a cage, a pallet truck.
      for (const x of [13, 23]) {
        b.box(s * x, 2.0, -19.83, 3.4, 4.0, 0.06, 0x8d949a, nc);
        for (let y = 0.2; y < 4; y += 0.22) b.box(s * x, y, -19.79, 3.4, 0.04, 0.02, 0x6e757b, nc);
        b.box(s * x, 4.1, -19.75, 3.8, 0.3, 0.2, 0x3e4449, nc);
        hazardStrip(b, s * x - 1.7, s * x + 1.7, -19.2, 0.4);
        decal(b, s * x, -18.2, 3.2, 1.6, 0x55595e, 0, 0.006); // dock leveller plate
      }
      b.box(s * 24.6, 0.12, -12.2, 0.55, 0.12, 1.2, 0xc8471f, nc); // pallet truck
      b.box(s * 24.6, 0.7, -11.65, 0.08, 1.1, 0.08, 0x1d1f22, nc);
      sign(out, b, 'LOADING BAY', s * 18, 3.3, -11.18, 1.9, 0.45, '#1c3c66', '#ffffff', 180);
    }
  });
  palletStack(b, rnd, 0, -9.5, 2.4, 2.6);
  // Server cabinets in the middle of the hall, with blinking lights.
  for (const z of [-17.9, -16.75, -15.6, -14.45]) {
    b.box(0, 1.2, z, 2.4, 2.4, 1.1, 0x1f2326, { collide: false, jitter: 0.04 });
    for (let y = 0.4; y < 2.2; y += 0.3) for (const sx of [-1, 1]) glow.box(sx * 1.205, y, z + (rnd() - 0.5) * 0.6, 0.01, 0.03, 0.05, rnd() < 0.7 ? 0x39ff6a : 0xffb020, nc);
  }
  b.collider(0, 1.2, -16.2, 2.4, 2.4, 4.4);
  for (const [x, z] of [[-8, -12], [8, -12], [-8, -19], [8, -19]] as const) b.box(x, UPPER_Y / 2, z, 0.4, UPPER_Y, 0.4, STEEL);
  for (const x of [-20, -14, 14, 20]) batten(b, glow, x, -15.5, 4.2, 2.4);
  for (const x of [-4, 4]) batten(b, glow, x, -13, 4.1, 2.0);

  // ---- Upper level ---------------------------------------------------------
  b.slab(-9, 9, -20, -5.4, UPPER_Y, 0.3, STEEL);
  b.box(0, UPPER_Y - 0.31, -12.7, 18, 0.02, 14.6, 0x9aa1a6, nc); // the mezzanine's underside: pale boards
  for (let x = -8.5; x <= 8.5; x += 1) decal(b, x, -12.7, 0.03, 14.6, 0x3c4146, 0, UPPER_Y + 0.004); // floor plates
  // The mezzanine office: framed windows on three sides (no glass: the panes are long gone), a door, desks.
  const mezzWin = (a0: number, a1: number): Hole[] => {
    const h: Hole[] = [];
    for (let a = a0 + 0.3; a + 1.6 <= a1 - 0.3; a += 2.1) h.push({ a0: a, a1: a + 1.6, b0: UPPER_Y + 1.0, b1: UPPER_Y + 2.2 });
    return h;
  };
  b.wall('x', -11, -6, 6, UPPER_Y, UPPER_Y + 2.6, 0.12, 0xc9c4b6, [{ a0: -1.3, a1: 1.3, b0: UPPER_Y, b1: UPPER_Y + 2.3 }, ...mezzWin(1.3, 6), ...mezzWin(-6, -1.3)]);
  b.wall('z', -6, -20, -11, UPPER_Y, UPPER_Y + 2.6, 0.12, 0xc9c4b6, [{ a0: -16.8, a1: -14.2, b0: UPPER_Y, b1: UPPER_Y + 2.3 }, ...mezzWin(-14.2, -11), ...mezzWin(-20, -16.8)]);
  b.wall('z', 6, -20, -11, UPPER_Y, UPPER_Y + 2.6, 0.12, 0xc9c4b6, [{ a0: -16.8, a1: -14.2, b0: UPPER_Y, b1: UPPER_Y + 2.3 }, ...mezzWin(-14.2, -11), ...mezzWin(-20, -16.8)]);
  b.box(0, UPPER_Y + 2.65, -15.5, 12.2, 0.1, 9.2, 0xbdb8aa); // office ceiling
  b.pushFrame(0, UPPER_Y, 0);
  desk(b, rnd, -3, -18.6, 0);
  desk(b, rnd, 3, -18.6, 0);
  cabinet(b, -5.5, -14, 90);
  cabinet(b, 5.5, -16, -90);
  b.popFrame();
  batten(glow, glow, 0, -15.5, UPPER_Y + 2.55, 2.0);
  sign(out, b, 'SHIFT OFFICE', 0, UPPER_Y + 2.35, -10.9, 1.8, 0.4, '#e8e4d8', '#202020', 180);
  both((s) => {
    b.box(s * 5.1, UPPER_Y + 0.55, -5.45, 7.8, 0.05, 0.05, 0xd8b21c, nc); // rails: top tube, mid rail, posts
    b.box(s * 5.1, UPPER_Y + 1.08, -5.45, 7.8, 0.06, 0.06, 0xd8b21c, nc);
    for (let x = 1.3; x <= 9; x += 1.5) b.box(s * x, UPPER_Y + 0.55, -5.45, 0.05, 1.1, 0.05, 0xd8b21c, nc);
    b.collider(s * 5.1, UPPER_Y + 0.55, -5.45, 7.8, 1.1, 0.08, RAIL);
    b.box(s * 8.95, UPPER_Y + 1.08, -13.8, 0.06, 0.06, 12.4, 0xd8b21c, nc);
    b.box(s * 8.95, UPPER_Y + 0.55, -13.8, 0.05, 0.05, 12.4, 0xd8b21c, nc);
    for (let z = -19.5; z <= -7.6; z += 1.5) b.box(s * 8.95, UPPER_Y + 0.55, z, 0.05, 1.1, 0.05, 0xd8b21c, nc);
    b.collider(s * 8.95, UPPER_Y + 0.55, -13.8, 0.08, 1.1, 12.4, RAIL);
  });
  // Catwalk along the north wall: grating, toe boards, rails.
  b.slab(-19.4, 19.4, 18, HALF_Z, UPPER_Y, 0.25, 0x4a4f54);
  for (let x = -19; x <= 19; x += 0.5) decal(b, x, 19, 0.03, 2, 0x2e3236, 0, UPPER_Y + 0.004);
  both((s) => {
    b.box(s * 10.3, UPPER_Y + 1.08, 18.05, 18.2, 0.06, 0.06, 0xd8b21c, nc);
    b.box(s * 10.3, UPPER_Y + 0.55, 18.05, 18.2, 0.05, 0.05, 0xd8b21c, nc);
    b.box(s * 10.3, UPPER_Y + 0.08, 18.05, 18.2, 0.15, 0.02, 0xd8b21c, nc);
    for (let x = 1.3; x <= 19.4; x += 1.5) b.box(s * x, UPPER_Y + 0.55, 18.05, 0.05, 1.1, 0.05, 0xd8b21c, nc);
    b.collider(s * 10.3, UPPER_Y + 0.55, 18.05, 18.2, 1.1, 0.06, RAIL);
  });
  // The bridge from the mezzanine to the catwalk over the divider.
  b.slab(-1.2, 1.2, -5.4, 18, UPPER_Y, 0.25, 0x4a4f54);
  for (const s of [-1, 1]) {
    b.box(s * 1.25, UPPER_Y + 1.08, 6.3, 0.06, 0.06, 23.4, 0xd8b21c, nc);
    b.box(s * 1.25, UPPER_Y + 0.55, 6.3, 0.05, 0.05, 23.4, 0xd8b21c, nc);
    for (let z = -5; z <= 18; z += 1.5) b.box(s * 1.25, UPPER_Y + 0.55, z, 0.05, 1.1, 0.05, 0xd8b21c, nc);
    b.collider(s * 1.25, UPPER_Y + 0.55, 6.3, 0.06, 1.1, 23.4, RAIL);
  }

  // ---- Stairs: four ways up ------------------------------------------------
  both((s) => {
    stairs(b, s * 26.85, s * 19.4, 18.9, 2.0, 0, UPPER_Y);
    stairs(b, s * 16, s * 9, -6.6, 2.0, 0, UPPER_Y);
    // Handrails on the open side.
    stairRail(b, s * 26.85, s * 19.4, 17.92, 0, UPPER_Y);
    stairRail(b, s * 16, s * 9, -5.62, 0, UPPER_Y);
  });

  // ---- Signs at the doors and spawns
  both((s) => {
    sign(out, b, s > 0 ? 'B' : 'A', s * 27.2, 3.4, 1.5, 0.9, 0.9, s > 0 ? '#b8352b' : '#2f6fb8', '#ffffff', s > 0 ? -90 : 90);
    sign(out, b, 'FIRE EXIT', s * 31.8, 2.4, 6.2, 1.2, 0.4, '#1f8a3c', '#ffffff', s > 0 ? -90 : 90);
  });
  sign(out, b, 'NO SMOKING', -8, 2.2, 19.83, 1.2, 0.4, '#e8e4d8', '#b8352b', 180);
  sign(out, b, 'HI-VIS MUST BE WORN', 8, 2.2, 19.83, 2.2, 0.4, '#1c3c66', '#ffffff', 180);

  // ---- Lighting ------------------------------------------------------------
  const lit = glow.build();
  lit.material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  lit.castShadow = false;
  lit.receiveShadow = false;
  out.add(lit);
  // Three real lights (no shadows: each light costs every pixel): two over the main floor, one over the south rooms.
  for (const [x, y, z, c, i] of [
    [-12, 6.5, 2, 0xfff0d8, 30], [12, 6.5, 2, 0xfff0d8, 30],
    [0, 4.0, -15, 0xf4ecdf, 22],
  ] as const) {
    const l = new PointLight(c, i, 22, 1.6);
    const [wx, wy, wz] = arenaWorld(x, z, y);
    l.position.set(wx, wy, wz);
    out.add(l);
    arenaLights.push(l);
  }
  // Pools of light on the floor under the lamps.
  const pool = new MeshBasicMaterial({ map: poolTexture(), transparent: true, depthWrite: false, blending: AdditiveBlending });
  const disc = new PlaneGeometry(6, 6).rotateX(-Math.PI / 2);
  for (const x of [-20, -12, -4, 4, 12, 20]) for (const z of [-3.5, 4.5]) {
    const m = new Mesh(disc, pool);
    const [wx, wy, wz] = arenaWorld(x, z, 0.02);
    m.position.set(wx, wy, wz);
    out.add(m);
    arenaLights.push(m);
  }
  arenaLights = [...arenaLights];
  showRifleArenaLights(false);
  return out;
}

/** A wall sign at local (x, y, z) facing `yawDeg` (0: faces +z... the sign plane's front). */
function sign(out: Group, b: StaticBuilder, text: string, x: number, y: number, z: number, w: number, h: number, bg: string, fg: string, yawDeg: number): void {
  const m = makeSign(text, w, h, bg, fg);
  const p = b.toWorld(x, y, z);
  m.position.copy(p);
  m.rotation.y = (yawDeg * Math.PI) / 180;
  out.add(m);
}

/** A flight of steps along x from (x0, y0) to (x1, y1) at z, `w` wide. Solid underneath, with a tread nosing. */
function stairs(b: StaticBuilder, x0: number, x1: number, z: number, w: number, y0: number, y1: number): void {
  const n = Math.ceil((y1 - y0) / 0.3);
  const run = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const top = y0 + ((i + 1) * (y1 - y0)) / n;
    b.box(x0 + run * (i + 0.5), top / 2, z, Math.abs(run), top, w, STEEL, { jitter: 0.03 });
    b.box(x0 + run * (i + 0.5) - run * 0.45, top + 0.005, z, 0.06, 0.012, w, 0xd8b21c, nc);
  }
}

/** A sloping handrail with posts beside a flight. */
function stairRail(b: StaticBuilder, x0: number, x1: number, z: number, y0: number, y1: number): void {
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    b.box(x, y + 0.5, z, 0.05, 1.0, 0.05, 0xd8b21c, nc);
  }
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ang = (Math.atan2(y1 - y0, Math.abs(x1 - x0)) * 180) / Math.PI;
  b.box((x0 + x1) / 2, (y0 + y1) / 2 + 1.0, z, len, 0.05, 0.05, 0xd8b21c, { collide: false, rollDeg: x1 > x0 ? ang : -ang });
  // Solid to walk into (you can't step off the side of the flight), open to bullets.
  b.collider((x0 + x1) / 2, (y0 + y1) / 2 + 0.55, z, len, 1.1, 0.08, { ...RAIL, rollDeg: x1 > x0 ? ang : -ang });
}
