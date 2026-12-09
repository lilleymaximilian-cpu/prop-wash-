import { Quaternion, Vector3, type Object3D } from 'three';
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
}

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
 * Banjo's house: a big two-storey house with its name over the front door
 * and a smoking area out the back: paved patio under a shelter, bench,
 * picnic table, plastic chairs, an ashtray bin, a sign and a wisp of smoke.
 *
 * Returns the extra meshes (signs, smoke) to add to the scene, and the
 * smoke so it can be animated.
 */
export function buildBanjosHouse(b: StaticBuilder): { decor: Object3D[]; smoke: Smoke } {
  const w = 12;
  const d = 9;
  buildHouse(b, { width: w, depth: d, height: 6.2, wall: 0xe6dcc3, roof: 0x5b3b33 });
  b.box(0, 1.1, d / 2 + 0.03, 1.1, 2.2, 0.08, DOOR, { collide: false }); // back door to the patio

  // ---- Smoking area, behind the house (local +Z) ----
  const z0 = d / 2; // back wall
  const z1 = z0 + 8; // far edge of the patio
  b.slab(-6, 6, z0, z1, 0.12, 0.24, PAVING, [], { jitter: 0.08 });

  // Low brick wall around the patio, with a gap at the back.
  b.wall('z', -6, z0, z1, 0.12, 1.0, 0.25, BRICK, [], { jitter: 0.1 });
  b.wall('z', 6, z0, z1, 0.12, 1.0, 0.25, BRICK, [], { jitter: 0.1 });
  b.wall('x', z1, -6, 6, 0.12, 1.0, 0.25, BRICK, [{ a0: -1.2, a1: 1.2, b0: 0, b1: 2 }], { jitter: 0.1 });

  // Shelter: four posts and a gently sloping roof.
  for (const x of [-4.5, 4.5]) for (const z of [z0 + 0.8, z1 - 1.4]) b.box(x, 1.4, z, 0.14, 2.6, 0.14, WOOD);
  b.box(0, 2.78, (z0 + z1 - 0.6) / 2, 10, 0.12, 6.8, 0x3e4a52, { pitchDeg: 4 });

  // Picnic table with bench seats.
  const tz = z0 + 3.6;
  b.box(0, 0.76, tz, 2, 0.06, 0.8, WOOD);
  b.box(0, 0.45, tz - 0.7, 2, 0.05, 0.3, WOOD);
  b.box(0, 0.45, tz + 0.7, 2, 0.05, 0.3, WOOD);
  for (const x of [-0.8, 0.8]) b.box(x, 0.38, tz, 0.08, 0.74, 1.6, WOOD, { collide: false });

  // Bench along the back wall.
  b.box(0, 0.45, z1 - 0.6, 3.5, 0.08, 0.45, WOOD);
  b.box(0, 0.8, z1 - 0.38, 3.5, 0.5, 0.06, WOOD);

  // Two plastic chairs, slightly askew.
  for (const [x, z, yaw] of [[-3.2, z0 + 2.5, 25], [3.1, z0 + 4.6, -40]] as const) {
    b.box(x, 0.45, z, 0.5, 0.06, 0.5, WHITE_PLASTIC, { yawDeg: yaw });
    b.box(x, 0.75, z, 0.5, 0.6, 0.06, WHITE_PLASTIC, { yawDeg: yaw, collide: false });
  }

  // Ashtray bin by the back door, and a stack of crates in the corner.
  b.cylinder(1.6, 0.12, z0 + 0.7, 0.18, 0.9, STEEL);
  b.box(4.8, 0.32, z1 - 0.8, 0.6, 0.38, 0.42, 0xd9a12b);
  b.box(4.8, 0.7, z1 - 0.8, 0.6, 0.38, 0.42, 0x2f7d4a);

  // ---- Signs ----
  const front = makeSign("BANJO'S HOUSE", 3.6, 0.7, '#1f3b2c', '#f2e6c4');
  front.position.copy(b.toWorld(0, 2.75, -d / 2 - 0.06));
  // Planes face local +Z; turn it around so the lettering faces out of the front of the house.
  front.quaternion.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI));

  const smokingPost = b.toWorld(-5.2, 0, z0 + 0.7);
  b.box(-5.2, 0.9, z0 + 0.7, 0.08, 1.8, 0.08, STEEL);
  const smoking = makeSign('SMOKING AREA', 1.4, 0.45, '#b3261e', '#ffffff');
  smoking.position.copy(smokingPost).setY(smokingPost.y + 1.95);
  smoking.quaternion.copy(b.rotation);

  const smoke = new Smoke(b.toWorld(0.3, 1.0, tz));
  return { decor: [front, smoking, smoke.group], smoke };
}
