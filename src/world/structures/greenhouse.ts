import { DoubleSide, type Mesh, type MeshLambertMaterial } from 'three';
import { mulberry32, type StaticBuilder } from '../builder';

const ALU = 0xc9ccd0;
const BRICK = 0x9c5b45;
const TILE = 0x8f8a80;
const WOOD = 0x8a6a48;
const TERRACOTTA = 0xb5653a;
const WICKER = 0x9a7448;
const CUSHION = 0xd9d2c0;
const LEAF = [0x3f7a35, 0x4e8f3a, 0x2f6a2c, 0x5c9a44, 0x356b3f];
const FLOWER = [0xd8342c, 0xf2c230, 0xe86ab0, 0xf2f2f2, 0x8a5ad0];

/** Greenhouse size (m): length along local X, width along Z, eaves and ridge heights, and the dwarf wall. */
const L = 16;
const W = 10;
const EAVES = 3.4;
const RIDGE = 5.6;
const BASE = 0.6;
const BAY = 2;
/** Roof bays left open (index from −X, on the +Z and −Z slopes): the ways in from above. */
const OPEN_PLUS = new Set([2, 3]);
const OPEN_MINUS = new Set([5]);

/**
 * A large glass greenhouse (16 × 10 m, 5.6 m to the ridge) in the current
 * frame, centred on the origin with its ridge along X: a brick dwarf wall, an
 * aluminium frame, see-through glass (solid to the drone) and a door left open
 * at the +X end. Three roof bays have lost their glass, so you can drop in
 * from above. Inside: potting benches lined with plants, a lemon tree and a
 * palm in big pots, hanging baskets, a lounge corner (rug, wicker sofa and
 * armchairs, coffee table, floor lamp) and a bistro table with two chairs.
 *
 * Solid parts go into `b`; the glass goes into its own see-through mesh,
 * returned for the caller to add to the scene.
 */
export function buildGreenhouse(b: StaticBuilder): Mesh {
  const glass = b.sibling(41);
  const rand = mulberry32(77);
  const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]!;
  const half = { x: L / 2, z: W / 2 };
  const slopeRun = W / 2;
  const rise = RIDGE - EAVES;
  const pitch = (Math.atan2(rise, slopeRun) * 180) / Math.PI;
  const slopeLen = Math.hypot(rise, slopeRun);

  // ---- Floor, dwarf walls, frame ----
  b.box(0, 0.05, 0, L, 0.1, W, TILE, { jitter: 0.06 });
  const doorHalf = 1.2;
  for (const s of [-1, 1]) b.box(0, BASE / 2, s * half.z, L, BASE, 0.25, BRICK, { jitter: 0.1 }); // long sides
  b.box(-half.x, BASE / 2, 0, 0.25, BASE, W, BRICK, { jitter: 0.1 }); // closed end
  for (const s of [-1, 1]) b.box(half.x, BASE / 2, s * (half.z + doorHalf) / 2, 0.25, BASE, half.z - doorHalf, BRICK, { jitter: 0.1 }); // door end

  // Uprights at every bay along the long sides, corner posts, eaves rails and the ridge.
  for (let x = -half.x; x <= half.x + 0.01; x += BAY) {
    for (const s of [-1, 1]) b.box(x, (BASE + EAVES) / 2, s * half.z, 0.07, EAVES - BASE, 0.07, ALU, { collide: false });
  }
  for (const s of [-1, 1]) b.box(0, EAVES, s * half.z, L + 0.1, 0.1, 0.12, ALU, { collide: false });
  b.box(0, RIDGE, 0, L + 0.1, 0.14, 0.14, ALU);
  // Rafters up each slope at every bay line, and gable-end posts.
  for (let x = -half.x; x <= half.x + 0.01; x += BAY) {
    for (const s of [-1, 1]) {
      b.box(x, (EAVES + RIDGE) / 2, s * slopeRun / 2, 0.06, 0.08, slopeLen, ALU, { collide: false, pitchDeg: s * pitch });
    }
  }
  for (const x of [-half.x, half.x]) for (const z of [-2.5, 2.5]) b.box(x, (BASE + EAVES + 0.9) / 2, z, 0.07, EAVES + 0.9 - BASE, 0.07, ALU, { collide: false });

  // ---- Glass ----
  const glassH = EAVES - BASE;
  for (const s of [-1, 1]) {
    glass.box(0, BASE + glassH / 2, s * half.z, L, glassH, 0.03, 0xffffff);
    b.collider(0, BASE + glassH / 2, s * half.z, L, glassH, 0.08);
  }
  glass.box(-half.x, BASE + glassH / 2, 0, 0.03, glassH, W, 0xffffff);
  b.collider(-half.x, BASE + glassH / 2, 0, 0.08, glassH, W);
  // Door end: glass either side of the open doorway and above it.
  const doorTop = 2.5;
  for (const s of [-1, 1]) {
    const zc = s * (half.z + doorHalf) / 2;
    glass.box(half.x, BASE + glassH / 2, zc, 0.03, glassH, half.z - doorHalf, 0xffffff);
    b.collider(half.x, BASE + glassH / 2, zc, 0.08, glassH, half.z - doorHalf);
  }
  glass.box(half.x, (doorTop + EAVES) / 2, 0, 0.03, EAVES - doorTop, doorHalf * 2, 0xffffff);
  b.collider(half.x, (doorTop + EAVES) / 2, 0, 0.08, EAVES - doorTop, doorHalf * 2);
  b.box(half.x, doorTop, 0, 0.1, 0.08, doorHalf * 2, ALU, { collide: false }); // door head
  // The two door leaves, swung open outwards.
  for (const s of [-1, 1]) {
    const hinge = s * doorHalf;
    glass.box(half.x + 0.55, doorTop / 2, hinge + s * 0.1, 1.1, doorTop - 0.1, 0.03, 0xffffff, { yawDeg: s * 15 });
  }
  // Gable triangles above the eaves, at both ends (turned so the prism's triangle faces along X).
  for (const x of [-half.x, half.x]) {
    glass.pushFrame(x, 0, 0, 90);
    glass.prism(0, EAVES, 0, W, 0.03, rise, 0xffffff);
    glass.popFrame();
    b.collider(x, EAVES + rise * 0.3, 0, 0.08, rise * 0.6, W * 0.6);
    b.collider(x, EAVES + rise * 0.75, 0, 0.08, rise * 0.5, W * 0.25);
  }
  // Roof panes, one per bay per slope, except the open bays.
  for (let i = 0; i < L / BAY; i++) {
    const x = -half.x + BAY * (i + 0.5);
    for (const s of [-1, 1]) {
      if ((s > 0 ? OPEN_PLUS : OPEN_MINUS).has(i)) continue;
      const opts = { pitchDeg: s * pitch };
      glass.box(x, (EAVES + RIDGE) / 2, s * slopeRun / 2, BAY - 0.04, 0.03, slopeLen, 0xffffff, { ...opts, collide: false });
      b.collider(x, (EAVES + RIDGE) / 2, s * slopeRun / 2, BAY, 0.08, slopeLen, opts);
    }
  }

  // ---- Potting benches with pots and plants, along both long sides ----
  const benchTop = 0.85;
  for (const s of [-1, 1]) {
    const z = s * (half.z - 0.65);
    b.box(-3, benchTop, z, 8, 0.06, 0.9, WOOD, { jitter: 0.1 });
    b.box(-3, 0.3, z, 8, 0.04, 0.85, WOOD, { jitter: 0.1, collide: false }); // lower shelf
    for (const x of [-6.9, -3, 0.9]) for (const dz of [-0.38, 0.38]) b.box(x, benchTop / 2, z + dz, 0.06, benchTop, 0.06, WOOD, { collide: false });
    for (let x = -6.6; x <= 0.7; x += 0.62) {
      plant(b, x + (rand() - 0.5) * 0.1, benchTop + 0.03, z + (rand() - 0.5) * 0.3, 0.13 + rand() * 0.05, rand, pick);
      if (rand() < 0.6) b.cylinder(x + 0.2, 0.32, z + (rand() - 0.5) * 0.4, 0.09, 0.14, TERRACOTTA, { collide: false }); // empty pots below
    }
  }

  // ---- Big plants: a lemon tree and a palm in large pots, tomatoes on canes at the closed end ----
  b.cylinder(-7, 0.1, 0, 0.45, 0.7, TERRACOTTA);
  b.cylinder(-7, 0.8, 0, 0.08, 1.4, 0x5a4030);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    b.box(-7 + Math.cos(a) * 0.45, 2.3 + rand() * 0.5, Math.sin(a) * 0.45, 0.7, 0.55, 0.7, pick(LEAF), { collide: false, yawDeg: k * 25 });
  }
  for (let k = 0; k < 9; k++) b.box(-7 + (rand() - 0.5) * 1.1, 2.1 + rand() * 0.8, (rand() - 0.5) * 1.1, 0.09, 0.09, 0.09, 0xf5d21a, { collide: false }); // lemons
  b.cylinder(1.8, 0.1, 3.6, 0.4, 0.6, TERRACOTTA);
  b.cylinder(1.8, 0.7, 3.6, 0.1, 2.2, 0x7a6248);
  for (let k = 0; k < 8; k++) b.box(1.8, 2.9, 3.6, 0.25, 0.04, 1.9, pick(LEAF), { collide: false, yawDeg: k * 45, pitchDeg: 25 });
  for (const z of [-3.2, -2.2, 2.2]) {
    b.box(-7.6, 0.25, z, 0.6, 0.3, 0.7, 0x4a3524); // grow bag
    b.box(-7.6, 1.1, z, 0.03, 1.8, 0.03, 0xb89a6a, { collide: false }); // cane
    b.box(-7.6, 1.0, z, 0.35, 1.4, 0.35, pick(LEAF), { collide: false });
    for (let k = 0; k < 4; k++) b.box(-7.6 + (rand() - 0.5) * 0.3, 0.6 + rand() * 0.9, z + (rand() - 0.5) * 0.3, 0.08, 0.08, 0.08, 0xd8342c, { collide: false });
  }
  // Hanging baskets from the ridge.
  for (const x of [-5, -1, 3, 6]) {
    b.box(x, RIDGE - 0.6, 0, 0.02, 1.1, 0.02, 0x333333, { collide: false });
    b.cylinder(x, RIDGE - 1.35, 0, 0.25, 0.22, 0x4a3524, { collide: false });
    b.box(x, RIDGE - 1.15, 0, 0.6, 0.3, 0.6, pick(LEAF), { collide: false });
    for (let k = 0; k < 5; k++) b.box(x + (rand() - 0.5) * 0.6, RIDGE - 1.3 - rand() * 0.25, (rand() - 0.5) * 0.6, 0.08, 0.08, 0.08, pick(FLOWER), { collide: false });
  }

  // ---- Lounge corner by the door ----
  b.box(4.6, 0.11, -0.6, 4.2, 0.02, 3.2, 0x7a2f3a, { collide: false }); // rug
  b.box(4.6, 0.11, -0.6, 3.8, 0.021, 2.8, 0xb8874a, { collide: false }); // rug border inset
  // Wicker sofa against the −Z side, facing in.
  b.box(4.6, 0.3, -3.65, 2.6, 0.4, 0.85, WICKER, { jitter: 0.1 });
  b.box(4.6, 0.75, -4.0, 2.6, 0.55, 0.18, WICKER, { jitter: 0.1 });
  for (const dx of [-1.38, 1.38]) b.box(4.6 + dx, 0.55, -3.65, 0.16, 0.5, 0.85, WICKER);
  for (const dx of [-0.62, 0.62]) b.box(4.6 + dx, 0.56, -3.6, 1.15, 0.14, 0.7, CUSHION, { collide: false });
  // Two armchairs facing the sofa, angled in.
  for (const [x, yaw] of [[3.4, -20], [5.9, 20]] as const) {
    b.box(x, 0.3, 1.9, 0.9, 0.4, 0.85, WICKER, { yawDeg: yaw, jitter: 0.1 });
    b.box(x, 0.75, 2.3, 0.9, 0.55, 0.16, WICKER, { yawDeg: yaw, jitter: 0.1 });
    b.box(x, 0.56, 1.88, 0.75, 0.14, 0.7, CUSHION, { yawDeg: yaw, collide: false });
  }
  // Coffee table with a teapot and a book.
  b.box(4.6, 0.42, -1.0, 1.3, 0.06, 0.7, WOOD);
  for (const dx of [-0.55, 0.55]) for (const dz of [-0.28, 0.28]) b.box(4.6 + dx, 0.2, -1 + dz, 0.05, 0.4, 0.05, WOOD, { collide: false });
  b.cylinder(4.4, 0.45, -1.0, 0.09, 0.14, 0xf2f2f2, { collide: false });
  b.box(4.9, 0.47, -0.9, 0.22, 0.04, 0.3, 0x2f5aa0, { collide: false });
  // Floor lamp in the corner and a side table with a plant.
  b.cylinder(7.2, 0.1, -4.1, 0.18, 0.04, 0x222222);
  b.cylinder(7.2, 0.14, -4.1, 0.025, 1.5, 0x222222, { collide: false });
  b.cylinder(7.2, 1.6, -4.1, 0.25, 0.3, 0xf2e6c8);
  b.box(2.6, 0.5, -3.7, 0.5, 0.06, 0.5, WOOD);
  b.box(2.6, 0.25, -3.7, 0.06, 0.5, 0.06, WOOD, { collide: false });
  plant(b, 2.6, 0.53, -3.7, 0.15, rand, pick);

  // ---- Bistro table and two chairs in the middle aisle ----
  b.cylinder(-3.2, 0.1, 0, 0.05, 0.65, 0x2b2b2b, { collide: false });
  b.cylinder(-3.2, 0.75, 0, 0.4, 0.04, 0x2b2b2b);
  b.cylinder(-3.15, 0.79, 0.1, 0.05, 0.1, 0xf2f2f2, { collide: false }); // mug
  for (const [dx, yaw] of [[-0.75, 90], [0.75, -90]] as const) {
    b.box(-3.2 + dx, 0.45, 0, 0.42, 0.04, 0.42, 0x2b2b2b);
    b.box(-3.2 + dx * 1.25, 0.72, 0, 0.42, 0.5, 0.04, 0x2b2b2b, { yawDeg: yaw, collide: false });
  }
  // A watering can and a wheelbarrow of compost by the door.
  b.cylinder(6.9, 0.1, 3.9, 0.14, 0.26, 0x2f7d4a, { collide: false });
  b.box(6.4, 0.45, 3.6, 1.0, 0.3, 0.6, 0x5c6a73);
  b.box(6.4, 0.6, 3.6, 0.9, 0.05, 0.5, 0x3a2a1c, { collide: false });

  const mesh = glass.build();
  const mat = mesh.material as MeshLambertMaterial;
  mat.vertexColors = false;
  mat.color.set(0xcfeee0);
  mat.transparent = true;
  mat.opacity = 0.22;
  mat.depthWrite = false;
  mat.side = DoubleSide;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/** A potted plant: a terracotta pot and a leafy (sometimes flowering) top, `r` the pot radius. */
function plant(b: StaticBuilder, x: number, y: number, z: number, r: number, rand: () => number, pick: <T>(l: readonly T[]) => T): void {
  b.cylinder(x, y, z, r, r * 1.4, TERRACOTTA, { collide: false });
  const h = 0.2 + rand() * 0.35;
  b.box(x, y + r * 1.4 + h / 2, z, r * 2.4, h, r * 2.4, pick(LEAF), { collide: false, yawDeg: rand() * 90 });
  if (rand() < 0.45) {
    for (let k = 0; k < 3; k++) b.box(x + (rand() - 0.5) * r * 2, y + r * 1.4 + h, z + (rand() - 0.5) * r * 2, 0.06, 0.06, 0.06, pick(FLOWER), { collide: false });
  }
}
