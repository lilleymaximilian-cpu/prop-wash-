import { CanvasTexture, DoubleSide, Group, Mesh, MeshLambertMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import type { StaticBuilder } from '../builder';

/*
 * The woodland combat zone: a clearing in the forest laid out for gun
 * fights. Local frame: +x east, +z south, centred on the clearing.
 *
 *   west:   the enemy strongpoint, a sandbagged bunker under camo netting
 *   middle: a roofless log cabin, log piles, a burnt-out car, crates, drums
 *   north:  a wooden watchtower
 *   east:   a low sandbag line and crates by the track in, where you start
 */

const SAND = 0x9a8a62;
const SAND_DARK = 0x7f7150;
const LOG = 0x5a4430;
const PLANK = 0x6e573c;
const CRATE = 0x6b5a36;
const NET = 0x3e4a2c;
const DRUM = [0x3d4a2a, 0x7a3a22, 0x2e3a4a];
const CHAR = 0x262422;
const RUST = 0x5a3a28;

/** A wall of sandbags from (x0, z0) to (x1, z1), `rows` high, staggered, with one collider. */
function sandbags(b: StaticBuilder, x0: number, z0: number, x1: number, z1: number, rows: number): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const yaw = (Math.atan2(x1 - x0, z1 - z0) * 180) / Math.PI;
  const n = Math.max(1, Math.round(len / 0.62));
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? 0.31 : 0;
    for (let i = 0; i < n - (r % 2); i++) {
      const t = (i * 0.62 + 0.31 + off) / len;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      b.box(x, 0.16 + r * 0.29, z, 0.42, 0.3, 0.6, r % 3 === 2 ? SAND_DARK : SAND, { collide: false, jitter: 0.18, yawDeg: yaw + (i % 3) - 1 });
    }
  }
  b.collider((x0 + x1) / 2, (rows * 0.29) / 2 + 0.02, (z0 + z1) / 2, 0.5, rows * 0.29 + 0.04, len, { yawDeg: yaw });
}

/** A log wall from (x0, z0) to (x1, z1) with gaps (door, windows) given as [from, to, bottom, top] along it. */
function logWall(b: StaticBuilder, x0: number, z0: number, x1: number, z1: number, height: number, gaps: [number, number, number, number][] = []): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const yaw = (Math.atan2(x1 - x0, z1 - z0) * 180) / Math.PI;
  const at = (t: number) => [x0 + ((x1 - x0) * t) / len, z0 + ((z1 - z0) * t) / len] as const;
  const logs = Math.round(height / 0.3);
  for (let k = 0; k < logs; k++) {
    const y = 0.15 + k * 0.3;
    // The pieces of this course between the gaps.
    let pieces: [number, number][] = [[0, len]];
    for (const [g0, g1, gb, gt] of gaps) {
      if (y < gb || y > gt) continue;
      pieces = pieces.flatMap(([a, c]): [number, number][] => (g1 <= a || g0 >= c ? [[a, c]] : [[a, Math.max(a, g0)], [Math.min(c, g1), c]]));
    }
    for (const [a, c] of pieces) {
      if (c - a < 0.3) continue;
      const [mx, mz] = at((a + c) / 2);
      b.rod(mx, y, mz, 0.15, c - a + 0.3, k % 2 ? LOG : 0x634b34, { collide: false, pitchDeg: 90, yawDeg: yaw, jitter: 0.12 });
    }
  }
  // Colliders: the wall in pieces round the gaps (full height where there's no gap).
  const cuts = [0, ...gaps.flatMap(([g0, g1]) => [g0, g1]), len].sort((p, q) => p - q);
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i]!;
    const c = cuts[i + 1]!;
    if (c - a < 0.05) continue;
    const gap = gaps.find(([g0, g1]) => g0 <= a + 0.01 && g1 >= c - 0.01);
    const [mx, mz] = at((a + c) / 2);
    if (!gap) b.collider(mx, height / 2, mz, 0.3, height, c - a, { yawDeg: yaw });
    else {
      const [, , gb, gt] = gap;
      if (gb > 0.05) b.collider(mx, gb / 2, mz, 0.3, gb, c - a, { yawDeg: yaw });
      if (gt < height) b.collider(mx, (gt + height) / 2, mz, 0.3, height - gt, c - a, { yawDeg: yaw });
    }
  }
}

/** A pile of logs lying side by side along `yaw`, stacked in a pyramid. */
function logPile(b: StaticBuilder, x: number, z: number, yaw: number, base: number, length: number): void {
  const r = 0.22;
  for (let row = 0; row < base; row++) {
    for (let i = 0; i < base - row; i++) {
      const across = (i - (base - row - 1) / 2) * r * 2.05;
      const a = (yaw * Math.PI) / 180;
      b.rod(x + Math.cos(a) * across, r + row * r * 1.75, z - Math.sin(a) * across, r, length, LOG, { collide: false, pitchDeg: 90, yawDeg: yaw, jitter: 0.15 });
    }
  }
  b.collider(x, (base * r * 1.75) / 2 + 0.05, z, base * r * 2.05, base * r * 1.75 + 0.1, length, { yawDeg: yaw });
}

/** A fallen tree: trunk on the ground at an angle, a root plate at one end. */
function fallenTree(b: StaticBuilder, x: number, z: number, yaw: number, length: number): void {
  b.rod(x, 0.4, z, 0.38, length, 0x4e3b2a, { pitchDeg: 90, yawDeg: yaw, rollDeg: 3, jitter: 0.1 });
  const a = (yaw * Math.PI) / 180;
  const ex = x - Math.sin(a) * (length / 2);
  const ez = z - Math.cos(a) * (length / 2);
  b.box(ex, 0.75, ez, 1.9, 1.5, 0.45, 0x4a3a2a, { yawDeg: yaw, rollDeg: 12, jitter: 0.2 });
  b.box(ex, 0.55, ez, 1.3, 1.1, 0.6, 0x5a4632, { collide: false, yawDeg: yaw + 8, rollDeg: -20, jitter: 0.2 });
  for (let i = 0; i < 3; i++) b.rod(x + Math.sin(a) * (i * 2 - 1), 0.75, z + Math.cos(a) * (i * 2 - 1), 0.06, 1.6, 0x4e3b2a, { collide: false, yawDeg: yaw + 60 + i * 50, pitchDeg: 50 });
}

function crate(b: StaticBuilder, x: number, y: number, z: number, size: number, yaw: number): void {
  b.box(x, y + size / 2, z, size, size, size, CRATE, { yawDeg: yaw, jitter: 0.15 });
  // Darker battens round the edges.
  for (const s of [-1, 1]) b.box(x, y + size / 2 + (s * size) / 2.6, z, size + 0.02, 0.08, size + 0.02, 0x4f4228, { collide: false, yawDeg: yaw });
}

function drum(b: StaticBuilder, x: number, z: number, colour: number, onSide = false): void {
  if (onSide) b.rod(x, 0.3, z, 0.3, 0.9, colour, { pitchDeg: 90, yawDeg: x * 37, jitter: 0.2 });
  else {
    b.cylinder(x, 0, z, 0.3, 0.9, colour, { jitter: 0.2 });
    for (const y of [0.28, 0.62]) b.cylinder(x, y, z, 0.31, 0.03, 0x1e1e1e, { collide: false });
  }
}

/** A stack of old tyres. */
function tyres(b: StaticBuilder, x: number, z: number, n: number): void {
  for (let i = 0; i < n; i++) b.cylinder(x + (i % 2) * 0.05, i * 0.26, z, 0.38, 0.25, 0x1b1b1b, { collide: false, jitter: 0.2 });
  b.collider(x, (n * 0.26) / 2, z, 0.76, n * 0.26, 0.76);
}

/** Bare, trodden earth: flat patches just above the grass. */
function mud(b: StaticBuilder, x: number, z: number, w: number, d: number, yaw: number): void {
  b.box(x, 0.025, z, w, 0.03, d, 0x4f4630, { collide: false, yawDeg: yaw, jitter: 0.2 });
  b.box(x, 0.03, z, w * 0.72, 0.03, d * 0.72, 0x4f4630, { collide: false, yawDeg: yaw + 45, jitter: 0.2 });
}

/** Builds the zone into `b` (whose frame is set on the clearing's centre); returns the entrance sign (a separate textured mesh). */
export function buildCombatZone(b: StaticBuilder): Group {
  // Worn ground between the positions.
  for (const [x, z, w, d, yaw] of [
    [0, 0, 9, 7, 10], [-12, 0, 8, 10, -5], [10, 2, 7, 5, 30], [-4, -12, 6, 8, 60],
    [4, 12, 8, 5, -20], [16, -6, 5, 4, 0], [-8, 16, 5, 6, 40], [20, 0, 9, 4, 0],
  ] as const) mud(b, x, z, w, d, yaw);

  // ---- West: the enemy bunker. Sandbag U opening west, two rows of firing step inside, camo net over.
  sandbags(b, -16, -6, -16, 6, 4);
  sandbags(b, -16, -6, -22, -6, 4);
  sandbags(b, -16, 6, -22, 6, 4);
  for (const [x, z] of [[-15.5, -6.5], [-15.5, 6.5], [-22.5, -6.5], [-22.5, 6.5]] as const) b.rod(x, 1.6, z, 0.07, 3.2, PLANK, { collide: false });
  b.box(-19, 3.2, 0, 7.6, 0.06, 13.6, NET, { collide: false, jitter: 0.25 });
  for (let i = 0; i < 9; i++) b.box(-19 + ((i * 1.7) % 7) - 3.4, 3.1, -6 + i * 1.5, 1.2, 0.25, 0.9, i % 2 ? 0x4c5a34 : 0x343f24, { collide: false, rollDeg: 20 - i * 5 });
  crate(b, -19.5, 0, -3.5, 0.9, 10);
  crate(b, -19.5, 0.9, -3.4, 0.8, 30);
  drum(b, -20.5, 3.5, DRUM[0]!);
  drum(b, -19.8, 4.2, DRUM[0]!);

  // ---- North: the watchtower (platform at 4.5 m), facing the clearing.
  const TX = -6;
  const TZ = -20;
  for (const [dx, dz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]] as const) {
    b.rod(TX + dx, 2.45, TZ + dz, 0.12, 4.9, LOG, { rollDeg: dx * 2, pitchDeg: -dz * 2 });
  }
  for (const y of [1.6, 3.2]) {
    b.box(TX, y, TZ - 1.4, 2.8, 0.12, 0.12, PLANK, { collide: false, rollDeg: y === 1.6 ? 35 : -35 });
    b.box(TX, y, TZ + 1.4, 2.8, 0.12, 0.12, PLANK, { collide: false, rollDeg: y === 1.6 ? -35 : 35 });
  }
  b.box(TX, 4.5, TZ, 3.4, 0.16, 3.4, PLANK, { jitter: 0.1 });
  for (const s of [-1, 1]) {
    b.box(TX + s * 1.65, 5.05, TZ, 0.08, 1.0, 3.4, PLANK, { jitter: 0.1 });
    b.box(TX, 5.05, TZ + s * 1.65, 3.4, 1.0, 0.08, PLANK, { jitter: 0.1 });
  }
  for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]] as const) b.rod(TX + dx, 5.9, TZ + dz, 0.06, 2.8, LOG, { collide: false });
  b.pushFrame(TX, 0, TZ, 0);
  b.prism(0, 7.3, 0, 4, 4, 1.0, 0x3c3a32);
  b.popFrame();
  // A ladder up the south side.
  for (const s of [-1, 1]) b.box(TX + s * 0.3, 2.3, TZ + 1.75, 0.07, 4.6, 0.07, PLANK, { collide: false, pitchDeg: -8 });
  for (let i = 0; i < 13; i++) b.box(TX, 0.3 + i * 0.33, TZ + 1.85 - i * 0.033, 0.6, 0.05, 0.06, PLANK, { collide: false });
  sandbags(b, TX - 2.5, TZ + 2.2, TX + 2.5, TZ + 2.2, 2);

  // ---- Middle: a roofless log cabin with a doorway each side and windows.
  const CX = 1;
  const CZ = -2;
  const W = 7;
  const D = 5.4;
  const H = 2.4;
  logWall(b, CX - W / 2, CZ - D / 2, CX + W / 2, CZ - D / 2, H, [[2.5, 4.5, 0.9, 1.8]]);
  logWall(b, CX - W / 2, CZ + D / 2, CX + W / 2, CZ + D / 2, H, [[1.2, 2.6, 0.9, 1.8], [4.4, 5.6, 0, 2.05]]);
  logWall(b, CX - W / 2, CZ - D / 2, CX - W / 2, CZ + D / 2, H, [[1.9, 3.2, 0, 2.05]]);
  logWall(b, CX + W / 2, CZ - D / 2, CX + W / 2, CZ + D / 2, H, [[1.9, 3.2, 0, 2.05]]);
  // What's left of the roof: a few charred rafters and one corner of planks.
  for (let i = 0; i < 4; i++) b.box(CX - W / 2 + 0.8 + i * 1.9, H + 0.2, CZ, 0.16, 0.16, D + 0.6, i === 2 ? CHAR : LOG, { collide: false, rollDeg: i === 1 ? 6 : 0 });
  b.box(CX + W / 2 - 1.3, H + 0.3, CZ - D / 2 + 1.2, 2.6, 0.08, 2.4, PLANK, { jitter: 0.2, pitchDeg: 4 });
  crate(b, CX - 2.2, 0, CZ - 1.4, 1.0, 5);
  crate(b, CX + 1.8, 0, CZ + 1.3, 0.8, -15);
  b.box(CX, 0.4, CZ + 0.6, 1.8, 0.08, 0.9, PLANK, { jitter: 0.2 }); // a table
  for (const [dx, dz] of [[-0.8, 0.25], [0.8, 0.25], [-0.8, 0.95], [0.8, 0.95]] as const) b.box(CX + dx, 0.2, CZ + dz, 0.06, 0.4, 0.06, PLANK, { collide: false });

  // ---- Cover scattered across the clearing.
  logPile(b, -8, 9, 75, 4, 4.5);
  logPile(b, 10, -12, 10, 3, 3.8);
  fallenTree(b, 7, 14, 110, 11);
  fallenTree(b, -12, -15, 20, 9);
  // A burnt-out car on its rims.
  b.box(-6, 0.75, -6, 1.8, 0.7, 4.2, CHAR, { yawDeg: 25, jitter: 0.2 });
  b.box(-6.2, 1.35, -5.6, 1.6, 0.55, 2.0, 0x1d1c1a, { yawDeg: 25, jitter: 0.2 });
  for (const [dx, dz] of [[-0.85, -1.4], [0.85, -1.4], [-0.85, 1.4], [0.85, 1.4]] as const) {
    const a = (25 * Math.PI) / 180;
    b.rod(-6 + dx * Math.cos(a) + dz * Math.sin(a), 0.32, -6 - dx * Math.sin(a) + dz * Math.cos(a), 0.3, 0.2, RUST, { collide: false, rollDeg: 90, yawDeg: 25 });
  }
  // Crates and drums.
  crate(b, 6, 0, 5, 1.0, 20);
  crate(b, 7.1, 0, 5.3, 1.0, 35);
  crate(b, 6.5, 1.0, 5.1, 0.9, 10);
  crate(b, -2, 0, 12, 1.1, -10);
  crate(b, 14, 0, -4, 1.0, 45);
  drum(b, 13, -2.6, DRUM[1]!);
  drum(b, 13.8, -2.1, DRUM[2]!);
  drum(b, -3.2, 12.9, DRUM[1]!, true);
  drum(b, 3, 8, DRUM[0]!);
  // Concrete barriers in a dog-leg south of the cabin.
  for (const [x, z, yaw] of [[-1, 6, 0], [1.6, 6.4, 20], [12, 9, 70], [12.6, 11.4, 80]] as const) {
    b.box(x, 0.45, z, 2.4, 0.9, 0.55, 0x9a9890, { yawDeg: yaw + 90, jitter: 0.1 });
    b.box(x, 0.95, z, 2.4, 0.2, 0.3, 0x9a9890, { collide: false, yawDeg: yaw + 90, jitter: 0.1 });
  }

  // More cover: little sandbag nests, tyre stacks, a wrecked truck.
  sandbags(b, 8, -5.5, 8, -2.5, 3);
  sandbags(b, 8, -5.5, 10, -6.5, 3);
  sandbags(b, -3, -15, 1, -15, 3);
  sandbags(b, 2, 17, 6, 18, 3);
  sandbags(b, -16, 12, -16, 16, 3);
  tyres(b, 4, -9, 4);
  tyres(b, 4.8, -9.4, 3);
  tyres(b, -10, 5, 4);
  tyres(b, 15, 6, 3);
  b.box(-3, 1.1, 20, 2.3, 1.6, 5.6, 0x3b3a2c, { yawDeg: -70, jitter: 0.25 }); // truck bed
  b.box(-0.2, 1.35, 21.1, 2.2, 1.9, 1.8, CHAR, { yawDeg: -70, jitter: 0.2 }); // burnt cab
  b.box(-3, 2.0, 20, 2.3, 0.06, 5.6, NET, { collide: false, yawDeg: -70, rollDeg: 8 });

  // ---- East: your side. A low sandbag line with gaps, crates, by the track in.
  sandbags(b, 19, -9, 19, -3, 3);
  sandbags(b, 19, 3, 19, 9, 3);
  sandbags(b, 16, 13, 21, 13, 3);
  crate(b, 21, 0, -1.2, 0.9, 0);
  crate(b, 21, 0, 1.2, 0.9, 15);

  // ---- The sign by the track in.
  const SX = 26;
  const SZ = -2.5;
  for (const s of [-1, 1]) b.rod(SX, 1.2, SZ + s * 1.3, 0.07, 2.4, PLANK);
  b.box(SX, 1.75, SZ, 0.08, 0.95, 2.9, PLANK, { collide: false });
  return signBoard(b, SX - 0.05, 1.75, SZ);
}

/** The painted sign: a textured plane facing east, out towards the track. */
function signBoard(b: StaticBuilder, x: number, y: number, z: number): Group {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 160;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#d8c69a';
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#3a2a18';
  g.lineWidth = 8;
  g.strokeRect(8, 8, 496, 144);
  g.fillStyle = '#8a1a12';
  g.textAlign = 'center';
  g.font = 'bold 56px Impact, "Arial Black", sans-serif';
  g.fillText('COMBAT ZONE', 256, 78);
  g.fillStyle = '#2a2014';
  g.font = 'bold 30px "Arial Black", sans-serif';
  g.fillText('LIVE FIRE · KEEP OUT', 256, 126);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  const sign = new Mesh(new PlaneGeometry(2.8, 0.88), new MeshLambertMaterial({ map: tex, side: DoubleSide }));
  const p = b.toWorld(x + 0.1, y, z);
  sign.position.copy(p);
  sign.quaternion.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2));
  const group = new Group();
  group.add(sign);
  return group;
}
