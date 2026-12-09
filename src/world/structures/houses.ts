import { Quaternion, Vector3, type MeshBasicMaterial, type Object3D } from 'three';
import type { StaticBuilder } from '../builder';
import { makeSign } from '../sign';
import { Smoke } from '../smoke';

const GLASS = 0x26384a;
const DOOR = 0x5a3a26;
const BRICK = 0x9c5b45;
const PAVING = 0xa39e94;
const WOOD = 0x8a6a48;
const STEEL = 0x5b6168;
const WHITE_PLASTIC = 0xe8e8e2;

export interface HouseStyle {
  width: number;
  depth: number;
  height: number;
  wall: number;
  roof: number;
  /** Two-storey houses can have a balcony over the front door. */
  balcony?: boolean;
}

/** Looks of the outlying houses, in the order of HOUSES (layout.ts). */
export const HOUSE_STYLES: HouseStyle[] = [
  { width: 8, depth: 10, height: 5.2, wall: 0xd9c9a8, roof: 0x6e3b2e, balcony: true },
  { width: 9, depth: 8, height: 3.4, wall: 0xb9c4c9, roof: 0x3f4448 },
  { width: 7, depth: 9, height: 5.4, wall: 0xcfa98a, roof: 0x4b2f26, balcony: true },
  { width: 10, depth: 8, height: 3.6, wall: 0xe3e0d6, roof: 0x5c3a2c },
];

/**
 * Balcony over the front door of a two-storey house, in the house's frame:
 * floor top `floorY` above the ground, from the front wall out `depth` metres,
 * `width` wide and centred on the door. People stand on it in strike mode.
 */
export const BALCONY = { floorY: 3, depth: 1.6, width: 3.6 };
/** Banjo's smokers' corner, on open grass beside the patio (house frame). */
export const SMOKERS_CORNER = { x: 13.5, z: 12 };
/** Banjo's balcony: over the open frontage, reached through an open upstairs doorway. */
export const BANJO_BALCONY = { floorY: 4.3, depth: 2, width: 6, houseDepth: 13 };

/**
 * A simple house centred on the builder's frame, front door facing the
 * frame's heading (local −Z). Solid body, gable roof, chimney, door and
 * windows (windows/door are decoration only; the body is the collider).
 */
export function buildHouse(b: StaticBuilder, s: HouseStyle): void {
  const { width: w, depth: d, height: h } = s;
  b.box(0, h / 2, 0, w, h, d, s.wall, { jitter: 0.05 });
  b.prism(0, h, 0, w + 0.8, d + 0.8, Math.min(3.5, w * 0.3), s.roof);
  b.box(w * 0.28, h + 2, d * 0.2, 0.8, 3, 0.8, BRICK, { jitter: 0.1 });

  // Front door and step.
  b.box(0, 1.1, -d / 2 - 0.03, 1.1, 2.2, 0.08, DOOR, { collide: false });
  b.box(0, 0.08, -d / 2 - 0.5, 1.8, 0.16, 0.9, PAVING, { collide: false });

  if (s.balcony) {
    const { floorY, depth, width } = BALCONY;
    balcony(b, -d / 2, floorY, depth, width);
    b.box(0, floorY + 1.05, -d / 2 - 0.03, 1.1, 2.1, 0.06, GLASS, { collide: false }); // balcony door
  }

  // Windows on every face: ground floor and, for taller houses, upstairs too.
  const rows = h > 5 ? [1.6, 4.4] : [1.6];
  for (const y of rows) {
    for (const x of [-w * 0.3, w * 0.3]) {
      b.box(x, y, -d / 2 - 0.03, 1.4, 1.2, 0.06, GLASS, { collide: false });
      b.box(x, y, d / 2 + 0.03, 1.4, 1.2, 0.06, GLASS, { collide: false });
    }
    for (const z of [-d * 0.25, d * 0.25]) {
      b.box(-w / 2 - 0.03, y, z, 0.06, 1.2, 1.4, GLASS, { collide: false });
      b.box(w / 2 + 0.03, y, z, 0.06, 1.2, 1.4, GLASS, { collide: false });
    }
  }
}

/**
 * A balcony on the wall at local z = `wallZ` (sticking out towards −Z): a
 * floor slab with its top at `floorY`, corner posts and a thin top rail, so
 * people standing on it are in the open.
 */
function balcony(b: StaticBuilder, wallZ: number, floorY: number, depth: number, width: number): void {
  const z = wallZ - depth / 2;
  b.box(0, floorY - 0.1, z, width, 0.2, depth, PAVING);
  for (const x of [-width / 2 + 0.05, width / 2 - 0.05]) {
    b.box(x, floorY + 0.5, wallZ - depth + 0.05, 0.08, 1, 0.08, STEEL);
    b.box(x, floorY + 1, z, 0.06, 0.06, depth, STEEL, { collide: false });
  }
  b.box(0, floorY + 1, wallZ - depth + 0.05, width, 0.06, 0.06, STEEL);
  for (let x = -width / 2 + 0.4; x < width / 2 - 0.2; x += 0.4) b.box(x, floorY + 0.5, wallZ - depth + 0.05, 0.03, 1, 0.03, STEEL, { collide: false });
}

/**
 * Banjo's house: a big two-storey house (18 × 13 m) you can fly through:
 * in the wide front door, across the open-plan ground floor and out through
 * the open back doors onto the smoking area.
 *
 * Upstairs, a wide open doorway leads onto a balcony over the entrance.
 *
 * Smoking area: a 12 m deep paved patio under a tall open-sided shelter (4 m
 * clearance, so you can fly under it), picnic tables, chairs, ashtray bins,
 * a patio heater, a sign, and drifting smoke.
 *
 * On the roof, a glowing neon billboard reads BANJO'S HOUSE (both sides).
 * Returns the extra meshes to add to the scene and a per-frame update.
 */
export function buildBanjosHouse(b: StaticBuilder): { decor: Object3D[]; update: (time: number, dt: number) => void } {
  const w = 18;
  const d = 13;
  const h = 8.5;
  const floor1 = 4.3;
  const WALL = 0xe6dcc3;
  const T = 0.3;

  // ---- House shell ----
  b.slab(-w / 2, w / 2, -d / 2, d / 2, 0.15, 0.3, 0x8c7a66);
  const frontWin = (x: number, y: number) => ({ a0: x - 0.9, a1: x + 0.9, b0: y - 0.7, b1: y + 0.7 });
  // Front: a 7 m wide open frontage (fly straight in and out the back) and windows.
  b.wall('x', -d / 2, -w / 2, w / 2, 0, h, T, WALL,
    [{ a0: -3.5, a1: 3.5, b0: 0.15, b1: 3.6 }, frontWin(-5.5, 1.7), frontWin(5.5, 1.7), frontWin(-5.5, 6.3), { a0: -1.4, a1: 1.4, b0: floor1 + 0.15, b1: 7.1 }, frontWin(5.5, 6.3)],
    { jitter: 0.04 });
  // Back: three big open bifold doorways onto the patio.
  b.wall('x', d / 2, -w / 2, w / 2, 0, h, T, WALL,
    [{ a0: -7.5, a1: -3, b0: 0.15, b1: 3.2 }, { a0: -2.25, a1: 2.25, b0: 0.15, b1: 3.2 }, { a0: 3, a1: 7.5, b0: 0.15, b1: 3.2 }, frontWin(-5.5, 6.3), frontWin(5.5, 6.3)],
    { jitter: 0.04 });
  // Sides with windows.
  const sideWin = [frontWin(-3, 1.7), frontWin(3, 1.7), frontWin(-3, 6.3), frontWin(3, 6.3)];
  b.wall('z', -w / 2, -d / 2, d / 2, 0, h, T, WALL, sideWin, { jitter: 0.04 });
  b.wall('z', w / 2, -d / 2, d / 2, 0, h, T, WALL, sideWin, { jitter: 0.04 });
  // Glass in the windows (solid: you can't fly through glass).
  for (const x of [-5.5, 5.5]) b.box(x, 1.7, -d / 2, 1.8, 1.4, 0.05, GLASS);
  for (const x of [-5.5, 5.5]) b.box(x, 6.3, -d / 2, 1.8, 1.4, 0.05, GLASS);
  // Front balcony over the entrance, through the open upstairs doorway.
  balcony(b, -d / 2, BANJO_BALCONY.floorY, BANJO_BALCONY.depth, BANJO_BALCONY.width);
  for (const x of [-5.5, 5.5]) b.box(x, 6.3, d / 2, 1.8, 1.4, 0.05, GLASS);
  for (const sx of [-w / 2, w / 2]) for (const z of [-3, 3]) for (const y of [1.7, 6.3]) b.box(sx, y, z, 0.05, 1.4, 1.8, GLASS);
  // Upstairs floor (with a stairwell gap) and the roof.
  b.slab(-w / 2 + T / 2, w / 2 - T / 2, -d / 2 + T / 2, d / 2 - T / 2, floor1, 0.25, 0xb8a58c, [{ a0: 5, a1: 8.5, b0: -6, b1: -2 }]);
  b.slab(-w / 2, w / 2, -d / 2, d / 2, h + 0.15, 0.3, WALL);
  b.prism(0, h + 0.15, 0, w + 1, d + 1, 4, 0x5b3b33);
  b.box(5, h + 3.5, 2.5, 1, 3.5, 1, BRICK, { jitter: 0.1 });

  // Ground-floor furniture: sofa, coffee table, TV, kitchen counter and fridge.
  b.box(-4.5, 0.55, -1.5, 3.2, 0.8, 1, 0x4a5a6a);
  b.box(-4.5, 0.95, -1.05, 3.2, 0.7, 0.2, 0x4a5a6a);
  b.box(-4.5, 0.45, 0.5, 1.4, 0.1, 0.8, WOOD);
  b.box(-4.5, 1.1, 3.2, 2.2, 1.2, 0.1, 0x111111);
  b.box(-4.5, 0.4, 3.4, 2.4, 0.5, 0.5, WOOD);
  b.box(7.8, 0.6, 1, 1, 0.9, 5, 0xcfc8bb);
  b.box(7.8, 1.1, -3, 0.9, 1.9, 0.9, 0xe8e8e8);
  b.box(6.75, 2.3, -4, 3.3, 0.2, 1.2, WOOD, { pitchDeg: -35, collide: false }); // stairs (visual)

  // ---- Smoking area, behind the house (local +Z) ----
  const z0 = d / 2;
  const z1 = z0 + 12;
  b.slab(-w / 2, w / 2, z0, z1, 0.12, 0.24, PAVING, [], { jitter: 0.08 });
  // Tall open-sided shelter: posts at the corners and middle of the long sides.
  const roofY = 4.2;
  for (const x of [-8, 0, 8]) for (const z of [z0 + 1, z1 - 1]) b.box(x, roofY / 2, z, 0.2, roofY, 0.2, WOOD);
  b.box(0, roofY + 0.1, (z0 + z1) / 2, 17.5, 0.15, 11, 0x3e4a52);
  // Two picnic tables with bench seats.
  for (const tx of [-4, 4]) {
    const tz = z0 + 5;
    b.box(tx, 0.76, tz, 2.2, 0.06, 0.9, WOOD);
    b.box(tx, 0.45, tz - 0.75, 2.2, 0.05, 0.32, WOOD);
    b.box(tx, 0.45, tz + 0.75, 2.2, 0.05, 0.32, WOOD);
    for (const lx of [-0.85, 0.85]) b.box(tx + lx, 0.38, tz, 0.08, 0.74, 1.7, WOOD, { collide: false });
  }
  // Bench along the back edge and plastic chairs, slightly askew.
  b.box(0, 0.45, z1 - 0.8, 5, 0.08, 0.45, WOOD);
  b.box(0, 0.8, z1 - 0.58, 5, 0.5, 0.06, WOOD);
  for (const [x, z, yaw] of [[-7, z0 + 3, 25], [6.8, z0 + 8.5, -40], [-1.2, z0 + 9, 70]] as const) {
    b.box(x, 0.45, z, 0.5, 0.06, 0.5, WHITE_PLASTIC, { yawDeg: yaw });
    b.box(x, 0.75, z, 0.5, 0.6, 0.06, WHITE_PLASTIC, { yawDeg: yaw, collide: false });
  }
  // Ashtray bins, a patio heater and a crate stack.
  b.cylinder(2.6, 0.12, z0 + 0.8, 0.18, 0.9, STEEL);
  b.cylinder(-8.4, 0.12, z1 - 1.6, 0.18, 0.9, STEEL);
  b.cylinder(0, 0.12, z0 + 7.5, 0.06, 2.2, STEEL);
  b.cylinder(0, 2.3, z0 + 7.5, 0.45, 0.2, STEEL);
  b.box(8.2, 0.32, z1 - 1, 0.6, 0.38, 0.42, 0xd9a12b);
  b.box(8.2, 0.7, z1 - 1, 0.6, 0.38, 0.42, 0x2f7d4a);
  // Smokers' corner: a standing ashtray out on the open lawn beside the patio.
  b.cylinder(SMOKERS_CORNER.x, 0, SMOKERS_CORNER.z, 0.12, 1.0, STEEL);
  // Low planter along one side (the rest of the area is open).
  b.box(-w / 2 + 0.4, 0.4, (z0 + z1) / 2, 0.6, 0.6, 8, BRICK, { jitter: 0.1 });

  // ---- Signs ----
  const decor: Object3D[] = [];
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);

  // Rooftop billboard: two steel legs from the roof, a dark frame, neon faces on both sides.
  const boardY = h + 6.2;
  for (const x of [-3.5, 3.5]) b.box(x, h + 3.2, 0, 0.25, 6.2, 0.25, STEEL);
  b.box(0, boardY, 0, 10.4, 3, 0.3, 0x1b1b1f);
  const front = makeSign("BANJO'S HOUSE", 10, 2.6, '#0c0c14', '#ff3df2', true);
  front.position.copy(b.toWorld(0, boardY, -0.17));
  front.quaternion.copy(b.rotation).multiply(turn); // planes face local +Z; this one faces the street
  const back = makeSign("BANJO'S HOUSE", 10, 2.6, '#0c0c14', '#ff3df2', true);
  back.position.copy(b.toWorld(0, boardY, 0.17));
  back.quaternion.copy(b.rotation);
  decor.push(front, back);

  b.box(-7.2, 1.0, z0 + 0.5, 0.08, 2, 0.08, STEEL);
  const smoking = makeSign('SMOKING AREA', 2.4, 0.7, '#b3261e', '#ffffff');
  smoking.position.copy(b.toWorld(-7.2, 2.3, z0 + 0.5));
  smoking.quaternion.copy(b.rotation);
  decor.push(smoking);

  const smokes = [new Smoke(b.toWorld(-3.6, 1.0, z0 + 5)), new Smoke(b.toWorld(4.3, 1.0, z0 + 5.2)), new Smoke(b.toWorld(SMOKERS_CORNER.x, 1.6, SMOKERS_CORNER.z))];
  decor.push(...smokes.map((s) => s.group));

  // Neon flicker: mostly steady, with the odd stutter.
  const neon = [front, back].map((m) => m.material as MeshBasicMaterial);
  const update = (time: number, dt: number) => {
    for (const s of smokes) s.update(dt);
    const stutter = Math.sin(time * 23) > 0.97 || Math.sin(time * 1.3) > 0.995;
    for (const m of neon) m.color.setScalar(stutter ? 0.45 : 1);
  };
  return { decor, update };
}

/**
 * A small single-storey off-licence (9 × 7 m) with a flat roof, a glowing
 * fascia sign, a glass shopfront with bottles on the shelves inside and a
 * strip of pavement out front. The shopfront faces the frame's heading.
 * Returns the sign meshes and a smoke wisp for whoever smokes out front.
 */
export function buildOffLicence(b: StaticBuilder): { decor: Object3D[]; update: (dt: number) => void } {
  const w = 9;
  const d = 7;
  const h = 3.8;
  b.box(0, h / 2, 0, w, h, d, 0x7d8a8f, { jitter: 0.05 });
  b.box(0, h + 0.3, 0, w + 0.2, 0.6, d + 0.2, 0x4b5257); // parapet
  // Shopfront: dark frame, two big windows either side of a glass door.
  b.box(0, 1.5, -d / 2 - 0.04, w - 0.6, 2.9, 0.08, 0x1d2226, { collide: false });
  for (const x of [-2.6, 2.6]) b.box(x, 1.6, -d / 2 - 0.08, 3, 2, 0.04, 0x3a5566, { collide: false });
  b.box(0, 1.1, -d / 2 - 0.08, 1.1, 2.1, 0.04, 0x2c4250, { collide: false });
  // Bottles on two shelves in each window, and a security shutter box above.
  const bottleColours = [0x2f6b3a, 0x7a2a1e, 0xd8b04a, 0x3b5f8a, 0xe2e2e2];
  let n = 0;
  for (const side of [-1, 1]) {
    for (const y of [1.05, 1.75]) {
      for (let x = 1.4; x <= 3.85; x += 0.35) {
        b.box(side * x, y, -d / 2 - 0.1, 0.12, 0.32, 0.02, bottleColours[n++ % bottleColours.length]!, { collide: false });
      }
    }
  }
  b.box(0, 3.2, -d / 2 - 0.2, w - 0.6, 0.35, 0.35, 0x8d9396, { collide: false });
  // Pavement and a step.
  b.box(0, 0.06, -d / 2 - 2, w + 4, 0.12, 4, 0xa39e94, { collide: false });

  const sign = makeSign('OFF LICENCE', 7.6, 0.9, '#101820', '#4dd8ff', true);
  sign.position.copy(b.toWorld(0, 3.65, -d / 2 - 0.39));
  sign.quaternion.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI));
  b.box(0, 3.65, -d / 2 - 0.3, 7.9, 1.1, 0.12, 0x101820);

  const smoke = new Smoke(b.toWorld(OFF_LICENCE_SPOT.x - 0.35, 1.55, OFF_LICENCE_SPOT.z - 0.15));
  return { decor: [sign, smoke.group], update: (dt) => smoke.update(dt) };
}

/** Where the special target stands outside the off-licence (shop frame): on the pavement left of the door. */
export const OFF_LICENCE_SPOT = { x: -2.2, z: -5.2 };
