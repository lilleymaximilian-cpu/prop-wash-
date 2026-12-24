import { MeshBasicMaterial, MeshLambertMaterial, Quaternion, Vector3, type Mesh, type Object3D } from 'three';
import { mulberry32, type Hole, type StaticBuilder } from '../builder';
import type { Doors } from '../doors';
import { POLICE_STATION } from '../layout';
import { makeSign } from '../sign';
import { flight, rail } from './bank';

/*
 * The town's police station, on the warehouse road: a two-storey brick front
 * with stone bands and a blue lamp by the doors, steps and a ramp up to them, a
 * flagpole on the forecourt, and a fenced car park alongside for the patrol
 * cars. Everything downstairs can be walked into: reception, the open-plan
 * office, the briefing room, the custody suite with its three cells, the
 * locker room and the armoury, all off one corridor that runs out to the car
 * park.
 *
 * Built in the plot's frame (see layout.ts): the street is towards −Z, and the
 * building's own frame is BX, BZ along from the plot's centre.
 */

const nc = { collide: false } as const;
/** The building's centre on the plot, its half-size, floor and storeys (m). */
const BX = 9;
const BZ = 3.2;
const HW = 12;
const HD = 10;
const F = 0.45;
const C = 3.45;
const TOP = 7.1;
const T = 0.3;
/** The corridor's walls, and the walls between the rooms. */
const K0 = -1.7;
const K1 = 0.7;
const CELL_Z = 6.1;
const CELLS_X: [number, number][] = [[2.2, 5.4], [5.4, 8.6], [8.6, 11.8]];

const BRICK = 0x8d5a42;
const BRICK_DARK = 0x6d4433;
const STONE = 0xcfc6b2;
const SLATE = 0x3d4248;
const FRAME = 0x20262e;
const BLUE = 0x123a7c;
const LAMP_BLUE = 0x2f74ff;
const GLASS = 0x27404f;
const STEEL = 0x9aa0a6;
const PLASTER = 0xdfe2df;
const DADO = 0x5f7f9c;
const LINO = 0x8b9196;
const CARPET = 0x3f4c5c;
const DESK = 0xb59a74;
const DARK = 0x1c1e21;

/** A point in the building's frame, in the world (y is above the plot's ground). */
export function stationPoint(x: number, z: number): { x: number; z: number } {
  return plotPoint(x + BX, z + BZ);
}
function plotPoint(x: number, z: number): { x: number; z: number } {
  const a = (-POLICE_STATION.headingDeg * Math.PI) / 180;
  return { x: POLICE_STATION.x + x * Math.cos(a) + z * Math.sin(a), z: POLICE_STATION.z - x * Math.sin(a) + z * Math.cos(a) };
}
/** Is (x, z) in the building (or, with `margin`, near it)? */
export function inStation(x: number, z: number, margin = 0): boolean {
  const c = stationPoint(0, 0);
  // (Square to the map: the front faces +X.)
  return Math.abs(x - c.x) < HD + margin && Math.abs(z - c.z) < HW + margin;
}
export function inArmoury(x: number, z: number): boolean {
  const c = stationPoint(-8, (K1 + HD) / 2);
  return Math.abs(x - c.x) < (HD - K1) / 2 && Math.abs(z - c.z) < 4;
}
export const STATION_FLOOR = F;
/** The helipad on the roof: a raised steel deck (building's frame), and how high its top is above the ground. */
const PAD = { x: 2.8, z: -2, hx: 5.4, hz: 5.2 };
export const PAD_TOP = TOP + 0.85;
export const ROOF_PAD = { ...stationPoint(PAD.x, PAD.z - 0.4), headingDeg: POLICE_STATION.headingDeg };
/** Where the stairs come up through the back parapet (x). */
const ROOF_GAP: [number, number] = [-1.15, -0.1];

/** Where someone let out of the cells finds themselves: on the forecourt, facing the street. */
export const RELEASE_SPOT = { ...stationPoint(3.4, -13.2), headingDeg: POLICE_STATION.headingDeg };
/** Where officers on foot come out, and where cars pull out onto the road. */
export const STATION_EXIT = stationPoint(0, -12.6);
export const CAR_GATE = plotPoint(-12.6, -17);

/** The marked bays in the car park (nose to the fence), filled with parked patrol cars but for the last two. */
export const POLICE_BAYS = [-19.4, -16, -9.4, -6].flatMap((x, i) => [{ ...plotPoint(x, 12.2), headingDeg: POLICE_STATION.headingDeg + 180, parked: i !== 2 }]);

export type StationAct = 'type' | 'sit' | 'stand' | 'chat' | 'lean' | 'guard';
/** Who works here: at desks, behind the counter, on guard. Facing is in degrees from the street. */
export const STATION_STAFF: { x: number; z: number; face: number; act: StationAct; kind: 'patrol' | 'sergeant' | 'armed'; outside?: boolean }[] = [
  { x: 0.6, z: -4.1, face: 0, act: 'stand', kind: 'sergeant' }, // the front desk
  { x: 6.4, z: -6.65, face: 0, act: 'type', kind: 'patrol' },
  { x: 9.9, z: -6.65, face: 0, act: 'type', kind: 'patrol' },
  { x: 6.4, z: -3.25, face: 0, act: 'type', kind: 'patrol' },
  { x: -8.1, z: -8.4, face: 180, act: 'stand', kind: 'sergeant' }, // giving the briefing
  { x: -9.4, z: -4.9, face: 0, act: 'sit', kind: 'patrol' },
  { x: -6.9, z: -3.6, face: 0, act: 'sit', kind: 'patrol' },
  { x: 4.0, z: 2.0, face: 180, act: 'stand', kind: 'patrol' }, // custody
  { x: -5.0, z: 0.2, face: 0, act: 'guard', kind: 'armed' }, // the armoury door
  { x: -2.6, z: -11.2, face: 0, act: 'guard', kind: 'patrol', outside: true }, // either side of the front steps
  { x: 6.2, z: -12.2, face: 20, act: 'chat', kind: 'patrol', outside: true },
  { x: 7.2, z: -12.8, face: 200, act: 'chat', kind: 'patrol', outside: true },
];
/** The beat up and down the corridor. */
export const CORRIDOR_BEAT = { a: stationPoint(-10.8, -0.5), b: stationPoint(10.8, -0.5) };

type SolidFn = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, col: number, opts?: { yawDeg?: number; jitter?: number }) => void;

/** Everything drawn on its own: the first two are the interior (hidden from far off), the rest signs. */
export function buildPoliceStation(b: StaticBuilder, addGlass: (c: Vector3, size: Vector3, rot: Quaternion) => void, doors: Doors): Object3D[] {
  carPark(b);
  forecourt(b);
  b.pushFrame(BX, 0, BZ);
  const v = b.sibling(911);
  const glow = b.sibling(912);
  const signs: Object3D[] = [];
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  const sign = (text: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, faceDeg = 0, neon = false) => {
    const s = makeSign(text, w, h, bg, fg, neon, 'Arial, Helvetica, sans-serif');
    s.position.copy(b.toWorld(x, y, z));
    s.quaternion.copy(b.rotation).multiply(turn).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (-faceDeg * Math.PI) / 180));
    signs.push(s);
  };
  const solid: SolidFn = (cx, cy, cz, sx, sy, sz, col, opts = {}) => {
    v.box(cx, cy, cz, sx, sy, sz, col, { ...nc, ...opts });
    b.collider(cx, cy, cz, sx, sy, sz, opts);
  };
  outside(b, glow, sign, addGlass);
  roundTheBack(b, glow, sign);
  rooms(b, v, glow);
  allDoors(b, v, doors);
  reception(v, glow, solid, sign);
  office(v, glow, solid);
  briefing(v, solid, sign);
  custody(b, v, glow, solid, sign);
  lockers(v, solid);
  armoury(v, solid, sign);

  // Lit like the other interiors: every surface glows a little in its own colour, brightest facing up.
  const inside = v.build();
  const lit = new MeshLambertMaterial({ vertexColors: true, color: 0x8a8a8a, emissive: 0xf2f6ff, emissiveIntensity: 0.62 });
  lit.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb;');
  };
  inside.material = lit;
  inside.castShadow = inside.receiveShadow = false;
  const lamps: Mesh = glow.build();
  lamps.material = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false });
  lamps.castShadow = lamps.receiveShadow = false;
  b.popFrame();
  return [inside, lamps, ...signs];
}

// ---------------------------------------------------------------------------
// The car park and the forecourt (plot frame)
// ---------------------------------------------------------------------------
/** The car park's fence: along X from x0 to x1, front (with the gateway) at z0, back at z1. */
const PARK = { x0: -22, x1: -4.2, z0: -15.4, z1: 15.6, gate0: -15.8, gate1: -9.4 };

function fence(b: StaticBuilder, x0: number, z0: number, x1: number, z1: number): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 2.6));
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const run = (y: number, h: number, d: number) => (alongX ? b.box(cx, y, cz, len, h, d, FRAME, nc) : b.box(cx, y, cz, d, h, len, FRAME, nc));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const z = z0 + ((z1 - z0) * i) / n;
    b.box(x, 1.15, z, 0.08, 2.3, 0.08, FRAME, nc);
    b.box(x, 2.34, z, 0.12, 0.06, 0.12, FRAME, nc);
  }
  // Palisade rails and uprights.
  run(0.35, 0.05, 0.04);
  run(2.0, 0.05, 0.04);
  const m = Math.round(len / 0.3);
  for (let i = 0; i < m; i++) {
    const k = (i + 0.5) / m;
    b.box(x0 + (x1 - x0) * k, 1.12, z0 + (z1 - z0) * k, 0.03, 2.1, 0.03, 0x2c333c, nc);
  }
  b.collider(cx, 1.15, cz, alongX ? len : 0.12, 2.3, alongX ? 0.12 : len, { seeThrough: true });
}

function carPark(b: StaticBuilder): void {
  const { x0, x1, z0, z1, gate0, gate1 } = PARK;
  fence(b, x0, z1, x1, z1);
  fence(b, x0, z0, x0, z1);
  fence(b, x0, z0, gate0, z0);
  fence(b, gate1, z0, x1, z0);
  fence(b, x1, z0, x1, -7.2);
  // The gateway: brick piers with blue bands, and the sliding gate run back along the fence.
  for (const x of [gate0, gate1]) {
    b.box(x, 1.3, z0, 0.6, 2.6, 0.6, BRICK, { jitter: 0.05 });
    b.box(x, 2.66, z0, 0.76, 0.14, 0.76, STONE, nc);
    b.box(x, 1.9, z0 - 0.31, 0.44, 0.3, 0.02, BLUE, nc);
  }
  for (let i = 0; i < 16; i++) b.box(gate1 + 0.4 + i * 0.3, 1.2, z0 + 0.25, 0.05, 2.0, 0.05, STEEL, nc);
  for (const y of [0.3, 2.1]) b.box(gate1 + 2.7, y, z0 + 0.25, 5, 0.08, 0.07, STEEL, nc);
  // Marked bays along the back, with wheel stops, and a hatched keep-clear by the side door.
  for (const x of [-21.1, -17.7, -14.3, -11.1, -7.7, -4.6]) b.box(x, 0.085, 12.0, 0.12, 0.02, 5.2, 0xe8e8e2, nc);
  for (const x of [-19.4, -16, -12.7, -9.4, -6.1]) {
    b.box(x, 0.16, 14.75, 1.9, 0.14, 0.2, 0xd8c23a, nc);
  }
  for (let i = 0; i < 6; i++) b.box(-5.4, 0.085, 1.2 + i * 0.7, 1.9, 0.02, 0.14, 0xe0c23a, { ...nc, yawDeg: 35 });
  // Cones stacked by the wall, a pair of floodlights on a pole, and the bins.
  for (const [x, z] of [[-4.9, -5.4], [-4.9, -4.8], [-5.4, -5.1]] as const) {
    b.box(x, 0.1, z, 0.34, 0.05, 0.34, 0xd8511c, nc);
    b.box(x, 0.36, z, 0.16, 0.5, 0.16, 0xd8511c, nc);
    b.box(x, 0.42, z, 0.17, 0.12, 0.17, 0xf2f2ee, nc);
  }
  for (const z of [-2, 10]) {
    b.cylinder(-21.4, 0, z, 0.08, 6.2, FRAME);
    b.box(-21.1, 6.15, z, 0.8, 0.12, 0.4, FRAME, nc);
  }
}

function forecourt(b: StaticBuilder): void {
  const front = BZ - HD;
  // The steps up to the doors, between low walls, and a ramp along the front.
  for (let i = 0; i < 3; i++) b.box(BX, F * ((3 - i) / 3) * 0.5, front - 1.45 - i * 0.36, 4.6, F * ((3 - i) / 3), 0.36, STONE, nc);
  b.box(BX, F / 2, front - 0.65, 5.4, F, 1.3, 0xb9b2a2);
  b.extrude([[-2.3, 0], [-2.3, F], [2.3, F], [2.3, 0]], 0, 0.02, STONE);
  // (An invisible slope over the steps, so nobody has to hop up them.)
  b.pushFrame(BX, 0, front - 1.85);
  b.collider(0, F / 2 - 0.09, 0, 4.6, 0.16, 1.45, { pitchDeg: 20 });
  b.popFrame();
  for (const s of [-1, 1]) {
    b.box(BX + s * 2.55, 0.42, front - 1.3, 0.36, 0.84, 2.6, BRICK, { jitter: 0.05 });
    b.box(BX + s * 2.55, 0.88, front - 1.3, 0.48, 0.09, 2.72, STONE, nc);
    // Railings down the middle of the steps' sides.
    b.box(BX + s * 2.1, 1.3, front - 0.7, 0.05, 0.05, 1.3, STEEL, nc);
    for (const z of [-0.1, -1.3]) b.box(BX + s * 2.1, 0.88, front + z, 0.04, 0.88, 0.04, STEEL, nc);
  }
  // Planters with clipped box, bollards along the pavement, benches.
  const rand = mulberry32(17);
  for (const x of [BX - 8.6, BX - 5, BX + 5, BX + 8.6]) {
    b.box(x, 0.36, front - 0.8, 2.6, 0.72, 0.9, STONE, { jitter: 0.04 });
    for (let i = 0; i < 7; i++) b.box(x - 1.05 + i * 0.35, 0.92 + rand() * 0.06, front - 0.8, 0.42, 0.45, 0.66, [0x3c5a2a, 0x48682f, 0x345024][i % 3]!, nc);
  }
  for (let i = 0; i < 8; i++) {
    const x = BX - 11 + i * 3.1;
    b.cylinder(x, 0, front - 9.2, 0.09, 0.95, FRAME);
    b.cylinder(x, 0.78, front - 9.2, 0.1, 0.09, 0xe8e8e2, nc);
  }
  // The flagpole, on its stepped base, with a plain blue and white flag.
  const fx = BX - 6.4;
  const fz = front - 5.2;
  b.box(fx, 0.15, fz, 1.5, 0.3, 1.5, STONE);
  b.box(fx, 0.38, fz, 0.9, 0.18, 0.9, STONE);
  b.cylinder(fx, 0.45, fz, 0.06, 8.6, 0xe6e8ea);
  b.rod(fx, 9.1, fz, 0.1, 0.12, 0xd8b04a, nc);
  for (let i = 0; i < 9; i++) {
    const wave = Math.sin(i * 0.8) * 0.09;
    b.box(fx + 0.17 + i * 0.22, 8.2 - i * 0.012, fz + wave, 0.225, 1.25, 0.025, BLUE, nc);
    b.box(fx + 0.17 + i * 0.22, 8.2 - i * 0.012, fz + wave, 0.226, 0.26, 0.03, 0xf0f2f4, nc);
  }
  // The notice board.
  const nx = BX + 6.6;
  for (const s of [-1, 1]) b.box(nx + s * 0.95, 0.95, front - 4.2, 0.08, 1.9, 0.08, FRAME);
  b.box(nx, 1.45, front - 4.2, 1.9, 1.05, 0.1, BLUE, nc);
  b.box(nx, 1.45, front - 4.26, 1.74, 0.9, 0.02, 0xe9e6da, nc);
  for (let i = 0; i < 6; i++) b.box(nx - 0.6 + (i % 3) * 0.6, 1.66 - Math.floor(i / 3) * 0.42, front - 4.28, 0.44, 0.34, 0.01, [0xf6f4ee, 0xd8e4f0, 0xf4e6b0][i % 3]!, nc);
}

// ---------------------------------------------------------------------------
// The building's outside (building frame from here on)
// ---------------------------------------------------------------------------
const DOORWAY: Hole = { a0: -1.3, a1: 1.3, b0: F, b1: 2.95 };
const SIDE_DOOR: Hole = { a0: -1.05, a1: 0.05, b0: F, b1: 2.65 };
const win = (c: number, w: number, y0: number, h: number): Hole => ({ a0: c - w / 2, a1: c + w / 2, b0: y0, b1: y0 + h });
const FRONT_WINDOWS = [win(-9.9, 1.7, 1.35, 1.6), win(-6.6, 1.7, 1.35, 1.6), win(6.6, 1.7, 1.35, 1.6), win(9.9, 1.7, 1.35, 1.6)];
const BACK_WINDOWS = [win(-1, 1.6, 2.3, 0.7), win(-7.8, 1.2, 2.5, 0.5)];
const SIDE_WINDOWS = [win(-5.8, 2.0, 1.35, 1.6)];

function outside(
  b: StaticBuilder, glow: StaticBuilder,
  sign: (text: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, faceDeg?: number, neon?: boolean) => void,
  addGlass: (c: Vector3, size: Vector3, rot: Quaternion) => void,
): void {
  const j = { jitter: 0.05 };
  // Walls: brick, the ground floor's openings real, upstairs' windows set into the face.
  b.wall('x', -HD, -HW, HW, 0, TOP, T, BRICK, [DOORWAY, ...FRONT_WINDOWS], j);
  b.wall('x', HD, -HW, HW, 0, TOP, T, BRICK, BACK_WINDOWS, j);
  b.wall('z', HW, -HD, HD, 0, TOP, T, BRICK, SIDE_WINDOWS, j);
  b.wall('z', -HW, -HD, HD, 0, TOP, T, BRICK, [SIDE_DOOR, ...SIDE_WINDOWS], j);
  // Stone plinth, band between the storeys, cornice and parapet.
  const ring = (y: number, h: number, out: number, col: number) => {
    for (const s of [-1, 1]) {
      if (y > F || s > 0) b.box(0, y, s * (HD + out / 2), HW * 2 + out * 2, h, T + out, col, nc);
      else for (const q of [-1, 1]) b.box(q * (HW + 1.3) / 2 + q * out, y, s * (HD + out / 2), HW - 1.3, h, T + out, col, nc);
      b.box(s * (HW + out / 2), y, 0, T + out, h, HD * 2, col, nc);
    }
  };
  ring(F / 2, F, 0.08, BRICK_DARK);
  ring(3.62, 0.24, 0.1, STONE);
  ring(TOP + 0.02, 0.26, 0.26, STONE);
  for (const s of [-1, 1]) {
    // (The back one has a gap in it where the roof stairs come up.)
    for (const [x0, x1] of s < 0 ? [[-HW, HW]] as const : [[-HW, ROOF_GAP[0]], [ROOF_GAP[1], HW]] as const) {
      const end = (x: number) => (Math.abs(x) === HW ? Math.sign(x) : 0);
      const [a0, a1] = [x0 + (end(x0) * T) / 2, x1 + (end(x1) * T) / 2];
      b.box((a0 + a1) / 2, TOP + 0.45, s * HD, a1 - a0, 0.6, T, BRICK, { jitter: 0.05 });
      const [c0, c1] = [x0 + end(x0) * 0.25, x1 + end(x1) * 0.25];
      b.box((c0 + c1) / 2, TOP + 0.78, s * HD, c1 - c0, 0.09, 0.5, STONE, nc);
    }
    b.box(s * HW, TOP + 0.45, 0, T, 0.6, HD * 2, BRICK, { jitter: 0.05 });
    b.box(s * HW, TOP + 0.78, 0, 0.5, 0.09, HD * 2 + 0.5, STONE, nc);
  }
  b.slab(-HW, HW, -HD, HD, TOP, 0.25, SLATE);
  // Up on the roof: plant, a vent, the radio mast and its dish.
  b.box(-8.8, TOP + 0.55, 6, 2.6, 1.1, 1.8, 0x8d9296);
  for (let i = 0; i < 5; i++) b.box(-8.8, TOP + 0.25 + i * 0.16, 5.08, 2.2, 0.05, 0.03, 0x5a5f64, nc);
  b.box(-9.4, TOP + 0.4, -6.6, 1.2, 0.8, 1.2, 0x9aa0a4);
  const [mx, mz] = [-10.4, 1.4];
  b.cylinder(mx, TOP, mz, 0.07, 6.5, STEEL);
  for (const y of [2, 3.6, 5.2]) {
    b.box(mx, TOP + y, mz, 1.4 - y * 0.15, 0.04, 0.04, STEEL, nc);
    b.box(mx, TOP + y, mz, 0.04, 0.04, 1.4 - y * 0.15, STEEL, nc);
  }
  glow.box(mx, TOP + 6.55, mz, 0.14, 0.14, 0.14, 0xff3020, nc);
  helipad(b, glow);
  // Corner quoins and pilasters either side of the entrance bay, which stands proud.
  for (const sx of [-1, 1]) for (let i = 0; i < 9; i++) b.box(sx * (HW - 0.05), F + 0.3 + i * 0.74, -HD - 0.02, 0.6 - (i % 2) * 0.2, 0.34, T + 0.08, STONE, nc);
  for (const s of [-1, 1]) {
    b.box(s * 2.5, (TOP + F) / 2, -HD - 0.18, 0.5, TOP - F, 0.36, BRICK_DARK, { ...nc, jitter: 0.04 });
    b.box(s * 2.5, 3.4, -HD - 0.22, 0.62, 0.2, 0.44, STONE, nc);
  }
  // The gable over the entrance, with a plain shield in stone.
  b.box(0, TOP + 0.95, -HD - 0.1, 5.6, 1.1, 0.5, BRICK, { ...nc, jitter: 0.04 });
  b.box(0, TOP + 1.55, -HD - 0.1, 5.9, 0.14, 0.7, STONE, nc);
  b.box(0, TOP + 1.05, -HD - 0.37, 0.62, 0.5, 0.06, STONE, nc);
  b.box(0, TOP + 0.75, -HD - 0.37, 0.44, 0.2, 0.06, STONE, nc);
  b.box(0, TOP + 1.05, -HD - 0.41, 0.42, 0.34, 0.03, BLUE, nc);
  // The canopy over the doors, and the big blue sign across it.
  b.box(0, 3.35, -HD - 1.0, 5.2, 0.26, 2.0, FRAME);
  b.box(0, 3.2, -HD - 1.0, 4.9, 0.05, 1.8, 0xe6e8ea, nc);
  for (const s of [-1, 1]) b.cylinder(s * 2.3, F, -HD - 1.75, 0.08, 2.8, FRAME);
  b.box(0, 3.98, -HD - 0.24, 4.4, 0.8, 0.12, BLUE, nc);
  sign('POLICE', 4.3, 0.72, '#123a7c', '#ffffff', 0, 3.98, -HD - 0.32);
  signs1(sign);

  // Upstairs' windows along the front, back and sides; sills and heads for all of them.
  const upstairs = (x: number, z: number, axis: 'x' | 'z', face: 1 | -1, lit: boolean) => {
    const w = 1.5;
    const h = 1.6;
    const y = 5.35;
    const put = (B: StaticBuilder, da: number, yy: number, out: number, sa: number, sy: number, sd: number, col: number) =>
      axis === 'x' ? B.box(x + da, yy, z + face * out, sa, sy, sd, col, nc) : B.box(x + face * out, yy, z + da, sd, sy, sa, col, nc);
    put(b, 0, y, T / 2 + 0.01, w, h, 0.04, FRAME);
    for (const s of [-1, 1]) put(lit ? glow : b, s * w * 0.24, y, T / 2 + 0.035, w * 0.42, h - 0.16, 0.02, lit ? 0xd9e2e6 : GLASS);
    put(b, 0, y - h / 2 - 0.06, T / 2 + 0.08, w + 0.24, 0.12, 0.22, STONE);
    put(b, 0, y + h / 2 + 0.1, T / 2 + 0.04, w + 0.24, 0.2, 0.1, STONE);
  };
  [-9.9, -6.6, 6.6, 9.9].forEach((x, i) => upstairs(x, -HD, 'x', -1, i === 1));
  for (const x of [-1.0, 1.0]) upstairs(x * 0.95, -HD, 'x', -1, false);
  [-9, -4.5, 0, 4.5, 9].forEach((x, i) => upstairs(x, HD, 'x', 1, i === 3));
  [-6, -2, 2, 6].forEach((z, i) => { upstairs(HW, z, 'z', 1, i === 0); upstairs(-HW, z, 'z', -1, i === 2); });

  // Downstairs' windows: real glass in frames, with sills.
  const pane = (axis: 'x' | 'z', at: number, h: Hole, face: 1 | -1) => {
    const a = (h.a0 + h.a1) / 2;
    const y = (h.b0 + h.b1) / 2;
    const w = h.a1 - h.a0;
    const t = h.b1 - h.b0;
    const put = (da: number, yy: number, o: number, sa: number, sy: number, sd: number, col: number) =>
      axis === 'x' ? b.box(a + da, yy, at + face * o, sa, sy, sd, col, nc) : b.box(at + face * o, yy, a + da, sd, sy, sa, col, nc);
    for (const s of [-1, 1]) {
      put((s * (w - 0.07)) / 2, y, 0, 0.07, t, 0.12, FRAME);
      put(0, y + (s * (t - 0.07)) / 2, 0, w, 0.07, 0.12, FRAME);
    }
    put(0, y, 0, 0.05, t, 0.08, FRAME);
    put(0, h.b0 - 0.06, T / 2 + 0.06, w + 0.24, 0.12, 0.2, STONE);
    put(0, h.b1 + 0.1, T / 2 + 0.03, w + 0.24, 0.2, 0.08, STONE);
    addGlass(axis === 'x' ? b.toWorld(a, y, at) : b.toWorld(at, y, a), axis === 'x' ? new Vector3(w - 0.12, t - 0.12, 0.05) : new Vector3(0.05, t - 0.12, w - 0.12), b.rotation);
  };
  for (const h of FRONT_WINDOWS) pane('x', -HD, h, -1);
  for (const h of BACK_WINDOWS) pane('x', HD, h, 1);
  for (const h of SIDE_WINDOWS) { pane('z', HW, h, 1); pane('z', -HW, h, -1); }

  // Blue lamps: the big old-fashioned one on its bracket by the doors, one at each corner, one by the side door.
  const lantern = (x: number, y: number, z: number, k: number) => {
    b.box(x, y + 0.34 * k, z, 0.3 * k, 0.08 * k, 0.3 * k, FRAME, nc);
    b.box(x, y + 0.44 * k, z, 0.14 * k, 0.14 * k, 0.14 * k, FRAME, nc);
    b.box(x, y - 0.32 * k, z, 0.26 * k, 0.06 * k, 0.26 * k, FRAME, nc);
    glow.box(x, y, z, 0.32 * k, 0.6 * k, 0.32 * k, LAMP_BLUE, nc);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) b.box(x + dx * 0.165 * k, y, z + dz * 0.165 * k, 0.035 * k, 0.62 * k, 0.035 * k, FRAME, nc);
  };
  for (const s of [-1, 1]) {
    b.box(s * 2.95, 3.0, -HD - 0.4, 0.06, 0.06, 0.55, FRAME, nc);
    lantern(s * 2.95, 2.62, -HD - 0.62, 1.05);
    lantern(s * (HW - 0.4), 3.1, -HD - 0.4, 0.7);
  }
  lantern(-HW - 0.35, 3.05, -0.5, 0.7);
  // A step up to the side door from the car park, a downpipe at each corner, CCTV, an air brick or two.
  b.box(-HW - 0.75, F / 4, -0.5, 1.3, F / 2, 1.9, STONE);
  b.box(-HW - 0.45, F / 2, -0.5, 0.7, F, 1.9, STONE);
  for (const [x, z] of [[-HW - 0.2, -HD + 0.5], [HW + 0.2, -HD + 0.5], [-HW - 0.2, HD - 0.5], [HW + 0.2, HD - 0.5]] as const) b.box(x, TOP / 2, z, 0.1, TOP, 0.1, FRAME, nc);
  for (const [x, z, yaw] of [[-4, -HD - 0.4, -20], [4, -HD - 0.4, 20], [-HW - 0.4, -6, 90], [-HW - 0.4, 6, 90]] as const) {
    b.box(x, 3.98, z, 0.13, 0.13, 0.4, 0xe8eaec, { ...nc, yawDeg: yaw });
    b.box(x, 4.1, z + 0.14, 0.05, 0.16, 0.05, FRAME, nc);
  }
}
/** The back and far side: a fire escape down from upstairs, air conditioning, climbers on the brick, benches on the path. */
/** The helipad: a dark deck on steel legs, a white ring and H, a yellow edge, green lights round it, safety netting and a windsock. */
function helipad(b: StaticBuilder, glow: StaticBuilder): void {
  const { x, z, hx, hz } = PAD;
  const top = PAD_TOP;
  const deck = 0x33383d;
  b.box(x, top - 0.1, z, hx * 2, 0.2, hz * 2, deck);
  // The beams and legs it stands on, all the way down to the roof.
  for (const s of [-1, 1]) {
    b.box(x, top - 0.3, z + s * (hz - 0.5), hx * 2 - 0.3, 0.2, 0.18, STEEL, nc);
    b.box(x + s * (hx - 0.5), top - 0.3, z, 0.18, 0.2, hz * 2 - 0.3, STEEL, nc);
    for (const k of [-1, 0, 1]) {
      b.box(x + k * (hx - 0.5), (TOP + top) / 2 - 0.1, z + s * (hz - 0.5), 0.2, top - TOP - 0.1, 0.2, STEEL, nc);
      b.box(x + k * (hx - 0.5), TOP + 0.03, z + s * (hz - 0.5), 0.42, 0.06, 0.42, 0x6d7278, nc);
    }
  }
  b.collider(x, (TOP + top) / 2 - 0.1, z, hx * 2 - 0.4, top - TOP - 0.05, hz * 2 - 0.4);
  // Markings, just clear of the deck.
  const y = top + 0.006;
  const yellow = 0xe2b52a;
  for (const s of [-1, 1]) {
    b.box(x, y, z + s * (hz - 0.16), hx * 2 - 0.1, 0.012, 0.16, yellow, nc);
    b.box(x + s * (hx - 0.16), y, z, 0.16, 0.012, hz * 2 - 0.4, yellow, nc);
    b.box(x + s * 0.95, y, z, 0.42, 0.012, 3.1, 0xf0f2f2, nc);
  }
  b.box(x, y, z, 1.6, 0.012, 0.42, 0xf0f2f2, nc);
  const n = 40;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    b.box(x + Math.sin(a) * 3.55, y, z + Math.cos(a) * 3.55, (Math.PI * 7.1) / n + 0.04, 0.012, 0.26, 0xf0f2f2, { ...nc, yawDeg: (a * 180) / Math.PI });
  }
  // Green lights let into the edge, and the net hung out round it.
  const strand = 0x7d838a;
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 4; i++) {
      const k = -1 + i / 2;
      b.box(x + k * (hx - 0.4), top + 0.03, z + s * (hz - 0.4), 0.16, 0.06, 0.16, DARK, nc);
      glow.box(x + k * (hx - 0.4), top + 0.075, z + s * (hz - 0.4), 0.1, 0.04, 0.1, 0x58ff9a, nc);
      if (i > 0 && i < 4) {
        b.box(x + s * (hx - 0.4), top + 0.03, z + k * (hz - 0.4), 0.16, 0.06, 0.16, DARK, nc);
        glow.box(x + s * (hx - 0.4), top + 0.075, z + k * (hz - 0.4), 0.1, 0.04, 0.1, 0x58ff9a, nc);
      }
    }
    // (None on the side the steps come up.)

    for (let j = 0; j < 4; j++) {
      const out = 0.12 + j * 0.24;
      b.box(x, top - 0.12 + out * 0.12, z + s * (hz + out), hx * 2, 0.025, 0.03, j === 3 ? STEEL : strand, nc);
      if (s > 0) b.box(x + hx + out, top - 0.12 + out * 0.12, z, 0.03, 0.025, hz * 2, j === 3 ? STEEL : strand, nc);
    }
    for (let i = 0; i <= 22; i++) b.box(x - hx + (i * hx) / 11, top - 0.075, z + s * (hz + 0.43), 0.02, 0.02, 0.9, strand, nc);
  }
  for (let i = 0; i <= 21; i++) b.box(x + hx + 0.43, top - 0.075, z - hz + (i * hz * 2) / 21, 0.9, 0.02, 0.02, strand, nc);
  // Up onto it from the side, by a short flight with a rail each side.
  flight(b, b, x - hx - 1.5, TOP, x - hx, top, 0.2, 1.7, [0.2, 1.7], FRAME);
  // A windsock on the corner of the roof, and a fire point by the steps.
  b.cylinder(10.9, TOP, 8.6, 0.05, 3.1, 0xd9dcdd);
  for (let i = 0; i < 5; i++) b.box(10.9 - 0.25 - i * 0.3, TOP + 2.95 - i * i * 0.022, 8.6, 0.3, 0.34 - i * 0.045, 0.34 - i * 0.045, i % 2 ? 0xf2f2ee : 0xe8622a, { ...nc, rollDeg: i * 4 });
  b.box(-4.9, TOP + 0.5, -1.2, 0.5, 1.0, 0.7, 0xc4252b);
  b.box(-4.64, TOP + 0.55, -1.2, 0.02, 0.6, 0.5, 0xf2f2ee, nc);
}

/** The outside stairs on from the first-floor landing up to the roof. */
function roofStairs(b: StaticBuilder, L: number): void {
  const [z0, z1] = [HD + 1.62, HD + 2.62];
  const [xa, xb] = [5.8, ROOF_GAP[1]];
  const y = TOP + 0.02;
  // The landing carried out to the second flight's foot.
  b.box(6.9, L - 0.05, HD + 2.06, 2.2, 0.1, 1.14, STEEL);
  flight(b, b, xa, L, xb, y, z0, z1, [z0, z1], FRAME);
  const [d0, d1] = [ROOF_GAP[0], ROOF_GAP[1]];
  b.box((d0 + d1) / 2, y - 0.05, (HD - 0.1 + z1) / 2, d1 - d0, 0.1, z1 - HD + 0.1, STEEL);
  rail(b, b, d0, z1, d1, z1, y, FRAME);
  rail(b, b, d0, HD + 0.15, d0, z1, y, FRAME);
  rail(b, b, d1, HD + 0.15, d1, z0, y, FRAME);
  rail(b, b, 5.8, z1, 8.0, z1, L, FRAME);
  rail(b, b, 8.0, HD + 1.5, 8.0, z1, L, FRAME);
  for (const [x, top] of [[d0, y], [d1, y], [2.8, L + (y - L) * 0.51], [6.0, L], [7.9, L]] as const) b.box(x, top / 2, z1 - 0.04, 0.1, top, 0.1, FRAME);
}

function roundTheBack(b: StaticBuilder, glow: StaticBuilder, sign: (text: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, faceDeg?: number) => void): void {
  const rand = mulberry32(77);
  // The fire door upstairs, its landing, and the flight down along the wall.
  const L = 3.7;
  const z = HD + 0.85;
  b.box(6.75, L + 1.12, HD + T / 2 + 0.02, 1.15, 2.2, 0.06, FRAME, nc);
  b.box(6.75, L + 1.08, HD + T / 2 + 0.06, 0.98, 2.08, 0.04, 0x1f4f86, nc);
  b.box(6.75, L + 1.05, HD + T / 2 + 0.1, 0.8, 0.06, 0.05, STEEL, nc);
  glow.box(6.75, L + 2.42, HD + T / 2 + 0.1, 0.5, 0.16, 0.06, 0x49d07a, nc);
  b.box(6.9, L - 0.05, z, 2.2, 0.1, 1.3, STEEL);
  const x0 = 5.8;
  const run = 6.2;
  const n = 18;
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    b.box(x0 - run * k, L * (1 - k) - 0.02, z, run / n + 0.03, 0.05, 1.15, i % 2 ? 0x868c92 : STEEL, nc);
  }
  const deg = (Math.atan2(L, run) * 180) / Math.PI;
  const slope = Math.hypot(L, run);
  b.collider(x0 - run / 2, L / 2 - 0.08, z, slope, 0.12, 1.2, { rollDeg: deg });
  for (const s of [-1, 1]) {
    b.box(x0 - run / 2, L / 2 - 0.12, z + s * 0.6, slope, 0.2, 0.05, FRAME, { ...nc, rollDeg: deg });
    b.box(x0 - run / 2, L / 2 + 0.95, z + s * 0.6, slope, 0.05, 0.05, FRAME, { ...nc, rollDeg: deg });
    for (let i = 0; i <= 6; i++) b.box(x0 - (run * i) / 6, L * (1 - i / 6) + 0.45, z + s * 0.6, 0.04, 1.0, 0.04, FRAME, nc);
  }
  b.box(8.0, L + 1.0, z, 0.05, 0.05, 1.3, FRAME, nc);
  for (const dz of [-0.4, 0, 0.4]) b.box(8.0, L + 0.5, z + dz, 0.035, 1.0, 0.035, FRAME, nc);
  b.collider(8.02, L + 0.5, z, 0.06, 1, 1.3, { seeThrough: true });
  roofStairs(b, L);
  // Air conditioning on the ground by the wall, with its pipes going up.
  for (const x of [-4.6, -3.2]) {
    b.box(x, 0.55, HD + 0.75, 1.1, 0.95, 0.6, 0xc9cdcf);
    b.box(x, 0.56, HD + 1.06, 0.78, 0.74, 0.02, 0x3a4046, nc);
    for (let i = 0; i < 6; i++) b.box(x, 0.26 + i * 0.12, HD + 1.075, 0.78, 0.025, 0.02, 0xaab0b4, nc);
    b.box(x + 0.35, 1.7, HD + T / 2 + 0.06, 0.07, 1.9, 0.07, 0xd9dcdd, nc);
  }
  // Meter cupboard, and a lamp over the path at each end.
  b.box(-10.2, 1.0, HD + 0.28, 1.0, 1.5, 0.3, 0x5c6a62, nc);
  for (const [x, zz] of [[-6, HD + 0.25], [3.4, HD + 0.25], [HW + 0.25, 3]] as const) {
    b.box(x, 3.3, zz, 0.26, 0.16, 0.26, FRAME, nc);
    glow.box(x, 3.2, zz, 0.2, 0.05, 0.2, 0xfff1d0, nc);
  }
  // Climbers up the brick, thickest at the foot.
  const climber = (axis: 'x' | 'z', c: number, at: number, w: number, h: number) => {
    for (let i = 0; i < 260; i++) {
      const v = rand() ** 1.35;
      const u = (rand() - 0.5) * w * (1 - v * 0.6) + Math.sin(v * 7 + c) * 0.18;
      const s = 0.13 + rand() * 0.17;
      const y = 0.1 + v * h;
      const col = [0x35521f, 0x44682a, 0x2c471c, 0x54782f, 0x3d5e24][Math.floor(rand() * 5)]!;
      const d = 0.05 + rand() * 0.09;
      if (axis === 'x') b.box(c + u, y, at + d / 2, s, s, d, col, { ...nc, rollDeg: rand() * 90, yawDeg: rand() * 30 - 15 });
      else b.box(at + d / 2, y, c + u, d, s, s, col, { ...nc, pitchDeg: rand() * 90, yawDeg: rand() * 30 - 15 });
    }
  };
  climber('x', -11, HD + T / 2, 1.6, 4.4);
  climber('x', 10.6, HD + T / 2, 2.2, 5.2);
  climber('z', 0.4, HW + T / 2, 2.6, 4.6);
  climber('z', 9.2, HW + T / 2, 1.5, 5.6);
  sign('POLICE', 2.6, 0.55, '#123a7c', '#ffffff', HW + 0.19, 4.05, -5.8, 90);
  // Low planting against the side, and benches looking out over the lawn.
  for (let i = 0; i < 9; i++) {
    const s = 0.55 + rand() * 0.35;
    b.box(HW + 0.5, s * 0.42, -2.6 + i * 0.62, 0.7, s, 0.66, [0x3c5a2a, 0x48682f, 0x345024][i % 3]!, { ...nc, yawDeg: rand() * 30 });
  }
  const bench = (x: number, zz: number, yaw: number) => {
    b.pushFrame(x, 0, zz, yaw);
    for (const s of [-1, 1]) b.box(s * 0.7, 0.24, 0, 0.08, 0.48, 0.44, FRAME, nc);
    for (let i = 0; i < 3; i++) b.box(0, 0.5, -0.16 + i * 0.16, 1.7, 0.05, 0.13, 0x8a5a34, nc);
    for (let i = 0; i < 2; i++) b.box(0, 0.7 + i * 0.18, 0.24, 1.7, 0.13, 0.05, 0x8a5a34, nc);
    b.collider(0, 0.45, 0.05, 1.7, 0.9, 0.5);
    b.popFrame();
  };
  bench(-7.6, HD + 2.7, 180);
  bench(1.8, HD + 2.7, 180);
}
/** The smaller signs outside. */
function signs1(sign: (text: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, faceDeg?: number) => void): void {
  sign('POLICE', 2.6, 0.55, '#123a7c', '#ffffff', -HW - 0.19, 4.05, -5.8, -90);
  sign('POLICE VEHICLES ONLY', 1.9, 0.4, '#f2f2ee', '#123a7c', PARK.gate0 - BX - 2.2, 1.5, PARK.z0 - BZ - 0.12);
}

// ---------------------------------------------------------------------------
// Inside
// ---------------------------------------------------------------------------
const door = (a: number, w = 1.1): Hole => ({ a0: a - w / 2, a1: a + w / 2, b0: F, b1: F + 2.15 });
const TO = {
  office: door(6.0), reception: door(-2.6), briefing: door(-6.2),
  custody: door(6.0), lockers: door(-1.0), armoury: door(-6.6),
};
const CELL_DOORS = CELLS_X.map(([a, c]) => door((a + c) / 2 - 0.6, 1.0));
/** The hatch in the wall over the reception counter, looking through into the office. */
const HATCH: Hole = { a0: -5.6, a1: -3.6, b0: F + 1.0, b1: F + 2.2 };

function rooms(b: StaticBuilder, v: StaticBuilder, glow: StaticBuilder): void {
  // One solid floor and ceiling; each room's own surface on top.
  b.box(0, F / 2 - 0.02, 0, HW * 2 - T, F - 0.04, HD * 2 - T, 0x77736a);
  const floor = (x0: number, x1: number, z0: number, z1: number, col: number, tile = 0) => {
    v.slab(x0, x1, z0, z1, F, 0.03, col, [], nc);
    if (!tile) return;
    for (let x = x0 + tile; x < x1 - 0.05; x += tile) v.box(x, F + 0.002, (z0 + z1) / 2, 0.012, 0.004, z1 - z0, 0x6f757a, nc);
    for (let z = z0 + tile; z < z1 - 0.05; z += tile) v.box((x0 + x1) / 2, F + 0.002, z, x1 - x0, 0.004, 0.012, 0x6f757a, nc);
  };
  const W = HW - T / 2;
  const D = HD - T / 2;
  floor(-4.5, 4.5, -D, K0, 0x9aa1a5, 0.9);
  floor(4.5, W, -D, K0, CARPET);
  floor(-W, -4.5, -D, K0, 0x465240);
  floor(-W, W, K0, K1, LINO, 1.2);
  floor(2.1, W, K1, D, 0x7f858a, 0.9);
  floor(-4, 2.1, K1, D, 0x8f959a, 0.6);
  floor(-W, -4, K1, D, 0x5b6066, 0.9);
  b.slab(-HW + T / 2, HW - T / 2, -HD + T / 2, HD - T / 2, C + 0.14, 0.14, 0xe8eaea);
  v.slab(-W, W, -D, D, C, 0.02, 0xeceeed, [], nc);

  // Inner walls: solid, with plaster and a blue dado on both faces; skirting along the foot.
  const wall = (axis: 'x' | 'z', at: number, a0: number, a1: number, holes: Hole[] = []) => {
    b.wall(axis, at, a0, a1, F, C, 0.14, PLASTER, holes);
    for (const s of [-1, 1]) face(axis, at + s * 0.075, a0, a1, holes);
  };
  const face = (axis: 'x' | 'z', at: number, a0: number, a1: number, holes: Hole[]) => {
    v.wall(axis, at, a0, a1, F, F + 1.0, 0.016, DADO, holes, nc);
    v.wall(axis, at, a0, a1, F + 1.0, F + 1.06, 0.022, 0x2f4d68, holes, nc);
    v.wall(axis, at, a0, a1, F + 1.06, C, 0.016, PLASTER, holes, nc);
    v.wall(axis, at, a0, a1, F, F + 0.11, 0.03, 0x2b3138, holes, nc);
  };
  wall('x', K0, -W, W, [TO.office, TO.reception, TO.briefing]);
  wall('x', K1, -W, W, [TO.custody, TO.lockers, TO.armoury]);
  wall('z', 4.5, -D, K0, []);
  wall('z', -4.5, -D, K0, [{ a0: HATCH.a0, a1: HATCH.a1, b0: HATCH.b0, b1: HATCH.b1 }]);
  wall('z', 2.1, K1, D);
  wall('z', -4.0, K1, D);
  // The outside walls' inner faces.
  face('x', -D - 0.001, -W, W, [DOORWAY, ...FRONT_WINDOWS]);
  face('x', D, -W, W, BACK_WINDOWS);
  face('z', W, -D, D, SIDE_WINDOWS);
  face('z', -W, -D, D, [SIDE_DOOR, ...SIDE_WINDOWS]);

  // Ceiling grid and light panels.
  const panel = (x: number, z: number, w = 1.2, d = 0.6) => {
    v.box(x, C - 0.02, z, w + 0.1, 0.03, d + 0.1, 0xc6cacb, nc);
    glow.box(x, C - 0.035, z, w, 0.02, d, 0xf4f8ff, nc);
  };
  for (const x of [-2.4, 2.4]) for (const z of [-8, -4]) panel(x, z);
  for (const x of [6.4, 9.9]) for (const z of [-7.8, -4]) panel(x, z);
  for (const x of [-6.6, -9.8]) for (const z of [-7.8, -4]) panel(x, z);
  for (const x of [-9, -4.5, 0, 4.5, 9]) panel(x, (K0 + K1) / 2, 1.6, 0.35);
  for (const x of [4, 7, 10]) panel(x, 3.4);
  for (const [a, c] of CELLS_X) panel((a + c) / 2, 8, 0.7, 0.35);
  for (const z of [3, 7]) panel(-1, z);
  for (const z of [3, 7]) panel(-8, z);
}

function allDoors(b: StaticBuilder, v: StaticBuilder, doors: Doors): void {
  // The front doors: a pair, glass in dark frames with steel pulls.
  const y0 = DOORWAY.b0;
  const y1 = DOORWAY.b1;
  const w = (DOORWAY.a1 - DOORWAY.a0) / 2;
  const y = (y0 + y1) / 2;
  const h = y1 - y0 - 0.04;
  doors.add(b, 'STATION DOORS', [0, y, -HD], [w * 2, y1 - y0, 0.14], ([-1, 1] as const).map((s) => ({
    at: [s * w, y, -HD] as [number, number, number],
    motion: { swing: s * 95 },
    draw: (l: StaticBuilder) => {
      const cx = (s * w) / 2;
      for (const q of [-1, 1]) {
        l.box(cx + (q * (w - 0.1)) / 2, y, -HD, 0.1, h, 0.06, FRAME, nc);
        l.box(cx, y + (q * (h - 0.1)) / 2, -HD, w, 0.1, 0.06, FRAME, nc);
      }
      l.box(cx, y0 + 0.95, -HD, w, 0.12, 0.05, BLUE, nc);
      l.box(s * 0.16, y0 + 1.2, -HD - 0.07, 0.04, 0.9, 0.04, STEEL, nc);
    },
    glass: [{ c: [(s * w) / 2, y, -HD] as [number, number, number], s: [w - 0.2, h - 0.2, 0.03] as [number, number, number] }],
  })));

  const inner = (name: string, axis: 'x' | 'z', at: number, o: Hole, col: number, swing: number, view: boolean) => {
    const a = (o.a0 + o.a1) / 2;
    const dw = o.a1 - o.a0;
    const dy = (o.b0 + o.b1) / 2;
    const dh = o.b1 - o.b0 - 0.03;
    const box = (l: StaticBuilder, da: number, yy: number, off: number, sa: number, sy: number, sd: number, c: number) =>
      axis === 'x' ? l.box(a + da, yy, at + off, sa, sy, sd, c, nc) : l.box(at + off, yy, a + da, sd, sy, sa, c, nc);
    // Frame.
    for (const s of [-1, 1]) box(v, (s * (dw + 0.02)) / 2, dy, 0, 0.06, dh + 0.06, 0.24, 0x39424c);
    box(v, 0, o.b1, 0, dw + 0.1, 0.06, 0.24, 0x39424c);
    doors.add(b, name, axis === 'x' ? [a, dy, at] : [at, dy, a], axis === 'x' ? [dw, o.b1 - o.b0, 0.12] : [0.12, o.b1 - o.b0, dw], [{
      at: axis === 'x' ? [o.a0 + 0.03, dy, at] : [at, dy, o.a0 + 0.03],
      motion: { swing },
      draw: (l) => {
        box(l, 0, dy, 0, dw - 0.05, dh, 0.05, col);
        for (const s of [-1, 1]) {
          box(l, 0, o.b0 + 0.18, s * 0.028, dw - 0.12, 0.24, 0.008, STEEL);
          box(l, dw / 2 - 0.16, o.b0 + 1.02, s * 0.06, 0.13, 0.03, 0.03, STEEL);
          if (view) {
            box(l, dw / 2 - 0.3, o.b0 + 1.55, s * 0.027, 0.2, 0.7, 0.01, 0x20262c);
            box(l, dw / 2 - 0.3, o.b0 + 1.55, s * 0.032, 0.15, 0.64, 0.01, 0x7f9aa8);
          }
        }
      },
    }]);
  };
  // (The order matters: it's how the room says which door it means.)
  inner('SIDE DOOR', 'z', -HW, SIDE_DOOR, BLUE, 95, true);
  inner('OFFICE DOOR', 'x', K0, TO.office, 0x8a6a48, -95, true);
  inner('RECEPTION DOOR', 'x', K0, TO.reception, 0x8a6a48, -95, true);
  inner('BRIEFING ROOM DOOR', 'x', K0, TO.briefing, 0x8a6a48, -95, true);
  inner('CUSTODY DOOR', 'x', K1, TO.custody, 0x5b6570, 95, true);
  inner('LOCKER ROOM DOOR', 'x', K1, TO.lockers, 0x8a6a48, 95, false);
  inner('ARMOURY DOOR', 'x', K1, TO.armoury, 0x3c434b, 95, false);
  // The cells: sliding barred doors.
  CELL_DOORS.forEach((o, i) => {
    const a = (o.a0 + o.a1) / 2;
    const dw = o.a1 - o.a0;
    const dy = (o.b0 + o.b1) / 2;
    const dh = o.b1 - o.b0;
    doors.add(b, `CELL ${i + 1}`, [a, dy, CELL_Z], [dw, dh, 0.1], [{
      at: [a, dy, CELL_Z],
      motion: { slide: [dw + 0.04, 0] },
      draw: (l) => {
        for (let k = 0; k <= 7; k++) l.box(a - dw / 2 + 0.03 + (k * (dw - 0.06)) / 7, dy, CELL_Z - 0.07, 0.03, dh - 0.02, 0.03, 0x59616a, nc);
        for (const q of [0.04, 0.95, 1.2, 2.1]) l.box(a, F + q, CELL_Z - 0.07, dw, 0.06, 0.045, 0x59616a, nc);
        l.box(a - dw / 2 + 0.12, F + 1.07, CELL_Z - 0.09, 0.18, 0.24, 0.09, 0x3a4149, nc);
      },
    }], { seconds: 0.8 });
  });
}

/** An office chair facing local −Z, its seat at the usual height. */
function chair(v: StaticBuilder, x: number, z: number, yaw: number, col = 0x23272d): void {
  v.pushFrame(x, F, z, yaw);
  v.box(0, 0.46, 0, 0.46, 0.08, 0.46, col, nc);
  v.box(0, 0.82, 0.22, 0.42, 0.55, 0.07, col, { ...nc, pitchDeg: 8 });
  v.box(0, 0.25, 0, 0.06, 0.4, 0.06, STEEL, nc);
  for (const a of [0, 60, 120]) v.box(0, 0.06, 0, 0.5, 0.04, 0.05, DARK, { ...nc, yawDeg: a });
  v.popFrame();
}
/** A plain stacking chair. */
function stacker(v: StaticBuilder, x: number, z: number, yaw: number): void {
  v.pushFrame(x, F, z, yaw);
  v.box(0, 0.45, 0, 0.44, 0.04, 0.42, 0x2a4a72, nc);
  v.box(0, 0.74, 0.21, 0.42, 0.34, 0.035, 0x2a4a72, { ...nc, pitchDeg: 8 });
  for (const sx of [-0.19, 0.19]) for (const sz of [-0.18, 0.19]) v.box(sx, sz > 0 ? 0.42 : 0.22, sz, 0.025, sz > 0 ? 0.84 : 0.44, 0.025, STEEL, nc);
  v.popFrame();
}
/** A desk facing local −Z (whoever sits at it is on its +Z side), with a screen, keyboard, papers and drawers. */
function desk(v: StaticBuilder, glow: StaticBuilder, solid: SolidFn, x: number, z: number, seed: number): void {
  solid(x, F + 0.73, z, 1.7, 0.05, 0.8, DESK);
  solid(x + 0.6, F + 0.35, z, 0.42, 0.7, 0.72, 0xaeb4b8);
  for (let i = 0; i < 3; i++) v.box(x + 0.6, F + 0.15 + i * 0.22, z + 0.37, 0.36, 0.18, 0.02, 0x9aa0a4, nc);
  v.box(x - 0.8, F + 0.35, z, 0.05, 0.7, 0.7, 0xaeb4b8, nc);
  v.box(x - 0.05, F + 0.45, z - 0.36, 1.6, 0.5, 0.03, 0xaeb4b8, nc);
  v.box(x, F + 1.12, z - 0.18, 0.62, 0.4, 0.04, DARK, nc);
  glow.box(x, F + 1.12, z - 0.157, 0.56, 0.34, 0.006, [0x2d5f94, 0x3a6d5a, 0x5a6b86][seed % 3]!, nc);
  for (let i = 0; i < 4; i++) glow.box(x - 0.12 + (i % 2) * 0.05, F + 1.22 - i * 0.065, z - 0.152, 0.26 - (i % 3) * 0.05, 0.02, 0.004, 0xcfe2f2, nc);
  v.box(x, F + 0.85, z - 0.2, 0.06, 0.2, 0.05, DARK, nc);
  v.box(x, F + 0.765, z + 0.08, 0.46, 0.025, 0.16, 0x2a2d31, nc);
  v.box(x + 0.34, F + 0.765, z + 0.08, 0.07, 0.03, 0.11, 0x2a2d31, nc);
  v.box(x - 0.55, F + 0.77, z + 0.05, 0.24, 0.03, 0.32, 0xf2f0e8, { ...nc, yawDeg: 9 });
  v.box(x - 0.58, F + 0.79, z - 0.2, 0.3, 0.07, 0.24, [0x7a2f2a, 0x2c5a3c, 0x2d4470][seed % 3]!, nc);
  v.cylinder(x + 0.62, F + 0.755, z + 0.12, 0.04, 0.1, [0xe8e4da, 0x3a6ea0, 0xa04a3a][seed % 3]!, nc);
  v.box(x + 0.6, F + 0.79, z - 0.2, 0.22, 0.07, 0.2, DARK, nc); // telephone
}

function reception(v: StaticBuilder, glow: StaticBuilder, solid: SolidFn, sign: (t: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, f?: number) => void): void {
  // The counter across the room, with a flap at the end, a glass screen and a lower desk behind.
  solid(0.75, F + 0.55, -5.2, 6.9, 1.1, 0.55, 0x365f8e);
  v.box(0.75, F + 1.13, -5.22, 7.05, 0.06, 0.75, 0xd9d2c0, nc);
  for (let i = 0; i < 9; i++) v.box(-2.4 + i * 0.79, F + 0.55, -5.49, 0.03, 0.9, 0.02, 0x274a72, nc);
  v.box(0.6, F + 0.76, -4.72, 5.4, 0.04, 0.5, DESK, nc);
  for (const [x, k] of [[1.6, 0], [3.3, 1]] as const) {
    v.box(x, F + 1.02, -4.75, 0.52, 0.36, 0.04, DARK, nc);
    glow.box(x, F + 1.02, -4.727, 0.46, 0.3, 0.006, k ? 0x3a6d5a : 0x2d5f94, nc);
  }
  sign('ENQUIRIES', 2.2, 0.36, '#123a7c', '#ffffff', 0.75, 2.75, -5.3);
  for (const s of [-1, 1]) v.box(0.75 + s * 0.9, 3.18, -5.28, 0.03, 0.54, 0.03, STEEL, nc);
  v.box(0.75, 2.75, -5.27, 2.26, 0.42, 0.04, 0x20262e, nc);
  // Waiting: two rows of seats, a drinks machine, a plant, leaflets, a clock and a mat.
  for (const z of [-8.6, -7.8]) {
    solid(3.95, F + 0.22, z, 0.5, 0.44, 0.62, 0x2a4a72);
    v.box(4.2, F + 0.72, z, 0.06, 0.56, 0.6, 0x2a4a72, nc);
  }
  solid(-3.9, F + 0.95, -8.8, 0.8, 1.9, 0.75, 0x8c1f24);
  glow.box(-3.49, F + 1.2, -8.8, 0.01, 0.9, 0.5, 0xf0e8d8, nc);
  for (let i = 0; i < 9; i++) v.box(-3.48, F + 0.92 + Math.floor(i / 3) * 0.28, -8.96 + (i % 3) * 0.16, 0.02, 0.16, 0.08, [0xc8402c, 0x2f8a4a, 0xe0a82c][i % 3]!, nc);
  v.cylinder(3.9, F, -6.6, 0.2, 0.42, 0xb7b0a2, nc);
  for (let i = 0; i < 9; i++) v.box(3.9 + Math.sin(i * 2.4) * 0.16, F + 0.75 + (i % 3) * 0.16, -6.6 + Math.cos(i * 2.4) * 0.16, 0.07, 0.6, 0.22, 0x3f7a3a, { ...nc, yawDeg: i * 40, pitchDeg: 20 });
  v.box(0, F + 0.012, -8.9, 2.6, 0.02, 1.3, 0x2b2f36, nc);
  v.box(-4.36, F + 1.5, -6.6, 0.04, 0.9, 1.3, 0x7a5a3c, nc);
  for (let i = 0; i < 8; i++) v.box(-4.33, F + 1.72 - Math.floor(i / 4) * 0.42, -7.05 + (i % 4) * 0.3, 0.02, 0.34, 0.23, [0xf4e6b0, 0xd8e4f0, 0xf0c8c0, 0xf6f4ee][i % 4]!, nc);
  v.rod(-1.6, 3.0, K0 - 0.12, 0.22, 0.05, 0xf4f4f0, { ...nc, pitchDeg: 90 });
  v.box(-1.6, 3.06, K0 - 0.15, 0.02, 0.14, 0.01, DARK, nc);
  v.box(-1.54, 3.0, K0 - 0.15, 0.12, 0.02, 0.01, DARK, nc);
  // Behind the counter: cabinets and a printer.
  for (let i = 0; i < 3; i++) {
    solid(1.6 + i * 0.62, F + 0.65, K0 - 0.36, 0.56, 1.3, 0.5, 0x8a9298);
    for (let k = 0; k < 4; k++) v.box(1.6 + i * 0.62, F + 0.2 + k * 0.31, K0 - 0.62, 0.48, 0.26, 0.02, 0x9aa2a8, nc);
  }
  v.box(1.6, F + 1.45, K0 - 0.36, 0.5, 0.3, 0.42, 0xe4e4e0, nc);
}

function office(v: StaticBuilder, glow: StaticBuilder, solid: SolidFn): void {
  let n = 0;
  for (const x of [6.4, 9.9]) for (const z of [-7.35, -3.95]) {
    desk(v, glow, solid, x, z, n++);
    chair(v, x, z + 0.75, 0);
    // Low screens between the desks.
    v.box(x, F + 0.75, z - 0.44, 1.8, 1.4, 0.04, 0x51657c, nc);
  }
  // The case board: photos joined with red string, on the far wall (no names, no faces).
  v.box(4.6, F + 1.65, -6.3, 0.03, 1.3, 2.6, 0xb58d5e, nc);
  for (let i = 0; i < 9; i++) {
    const z = -7.3 + (i % 5) * 0.5;
    const y = F + 1.35 + Math.floor(i / 5) * 0.55 + (i % 2) * 0.08;
    v.box(4.625, y, z, 0.01, 0.26, 0.2, 0xf4f2ea, nc);
    v.box(4.632, y + 0.02, z, 0.01, 0.17, 0.15, [0x5a6672, 0x7a6a58, 0x46525e][i % 3]!, nc);
    if (i) v.box(4.636, y + 0.14, z - 0.22, 0.006, 0.01, 0.45, 0xc02020, { ...nc, pitchDeg: (i % 2 ? 12 : -14) });
  }
  // Filing along the back wall, a water cooler, bins, and the kettle.
  for (let i = 0; i < 4; i++) {
    solid(8.0 + i * 0.6, F + 0.66, K0 - 0.36, 0.54, 1.32, 0.5, 0x6d7780);
    for (let k = 0; k < 4; k++) {
      v.box(8.0 + i * 0.6, F + 0.2 + k * 0.31, K0 - 0.62, 0.46, 0.27, 0.02, 0x7e8891, nc);
      v.box(8.0 + i * 0.6, F + 0.26 + k * 0.31, K0 - 0.64, 0.14, 0.02, 0.02, 0xd0d4d8, nc);
    }
  }
  v.box(8.3, F + 1.42, K0 - 0.36, 0.5, 0.2, 0.34, 0x9a5a34, nc);
  v.box(9.6, F + 1.38, K0 - 0.36, 0.34, 0.12, 0.3, 0xe8e4da, nc);
  solid(11.4, F + 0.5, -2.2, 0.36, 1.0, 0.36, 0xe8ecee);
  v.cylinder(11.4, F + 1.0, -2.2, 0.14, 0.36, 0x7fb6d8, nc);
  v.cylinder(5.1, F, -8.9, 0.15, 0.34, 0x33383e, nc);
  // Blinds at the windows.
  for (const h of FRONT_WINDOWS.slice(2)) for (let i = 0; i < 5; i++) v.box((h.a0 + h.a1) / 2, h.b1 - 0.08 - i * 0.07, -HD + 0.24, h.a1 - h.a0, 0.05, 0.03, 0xd8dcd8, nc);
}

function briefing(v: StaticBuilder, solid: SolidFn, sign: (t: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, f?: number) => void): void {
  // Whiteboard and a map of the town on the front wall between the windows; rows of chairs facing them.
  v.box(-8.25, F + 1.5, -HD + 0.2, 1.3, 1.1, 0.04, 0xf6f8f8, nc);
  v.box(-8.25, F + 0.92, -HD + 0.24, 1.3, 0.04, 0.1, STEEL, nc);
  for (let i = 0; i < 5; i++) v.box(-8.45 + (i % 2) * 0.2, F + 1.85 - i * 0.16, -HD + 0.225, 0.7 - (i % 3) * 0.16, 0.025, 0.004, i === 3 ? 0xb03028 : 0x22406e, nc);
  v.box(-HW + 0.19, F + 1.55, -7.9, 0.03, 1.3, 1.5, 0xe4e0cc, nc);
  for (let i = 0; i < 7; i++) v.box(-HW + 0.21, F + 1.1 + i * 0.15, -7.9 + Math.sin(i * 1.7) * 0.2, 0.01, 0.03, 1.1 - (i % 3) * 0.25, i % 2 ? 0x8a8f94 : 0x86a878, nc);
  for (const [y, z] of [[1.4, -8.1], [1.8, -7.6]] as const) v.box(-HW + 0.22, F + y, z, 0.01, 0.06, 0.06, 0xd02a20, nc);
  solid(-6.4, F + 0.55, -8.5, 0.6, 1.1, 0.45, 0x6b4a2e);
  v.box(-6.4, F + 1.13, -8.47, 0.66, 0.04, 0.5, 0x7d5836, { ...nc, pitchDeg: 12 });
  for (const z of [-5.6, -4.3, -3.0]) for (const x of [-10.6, -9.4, -8.2, -6.9]) stacker(v, x, z, 0);
  sign('BRIEFING', 1.3, 0.24, '#123a7c', '#ffffff', -4.7, 3.0, K0 + 0.1, 180);
}

function custody(
  b: StaticBuilder, v: StaticBuilder, glow: StaticBuilder, solid: SolidFn,
  sign: (t: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, f?: number) => void,
): void {
  const BAR = 0x59616a;
  CELLS_X.forEach(([a0, a1], i) => {
    const o = CELL_DOORS[i]!;
    // Bars across the front, all but the door; solid walls between.
    for (let x = a0 + 0.07; x < a1; x += 0.14) if (x < o.a0 - 0.02 || x > o.a1 + 0.02) v.box(x, (F + C) / 2, CELL_Z, 0.035, C - F, 0.035, BAR, nc);
    for (let x = o.a0; x <= o.a1; x += 0.14) v.box(x, (o.b1 + C) / 2, CELL_Z, 0.035, C - o.b1, 0.035, BAR, nc);
    for (const y of [F + 0.04, F + 1.1, o.b1 + 0.04, C - 0.05]) {
      if (y < o.b1) {
        v.box((a0 + o.a0) / 2, y, CELL_Z, o.a0 - a0, 0.07, 0.05, BAR, nc);
        v.box((o.a1 + a1) / 2, y, CELL_Z, a1 - o.a1, 0.07, 0.05, BAR, nc);
      } else v.box((a0 + a1) / 2, y, CELL_Z, a1 - a0, 0.07, 0.05, BAR, nc);
    }
    b.collider((a0 + o.a0) / 2, (F + C) / 2, CELL_Z, o.a0 - a0, C - F, 0.08, { seeThrough: true });
    b.collider((o.a1 + a1) / 2, (F + C) / 2, CELL_Z, a1 - o.a1, C - F, 0.08, { seeThrough: true });
    b.collider((a0 + a1) / 2, (o.b1 + C) / 2, CELL_Z, a1 - a0, C - o.b1, 0.08);
    if (i) {
      b.box(a0, (F + C) / 2, (CELL_Z + HD) / 2, 0.14, C - F, HD - CELL_Z, 0xb9bfc0);
      for (const s of [-1, 1]) v.box(a0 + s * 0.076, (F + C) / 2, (CELL_Z + HD - T / 2) / 2, 0.01, C - F, HD - T / 2 - CELL_Z, 0xc4cac8, nc);
    }
    // A bunk with a blue mattress, a steel toilet and basin, scratches on the wall, the number over the door.
    solid(a1 - 0.55, F + 0.24, 8.5, 0.8, 0.46, 2.0, 0x9aa0a2);
    v.box(a1 - 0.55, F + 0.52, 8.5, 0.74, 0.1, 1.94, 0x2f558a, nc);
    v.box(a1 - 0.55, F + 0.6, 9.25, 0.6, 0.09, 0.36, 0xdfe2e0, nc);
    solid(a0 + 0.45, F + 0.21, 9.4, 0.4, 0.42, 0.5, STEEL);
    v.box(a0 + 0.45, F + 0.75, 9.7, 0.46, 0.7, 0.14, STEEL, nc);
    for (let k = 0; k < 6; k++) v.box(a0 + 1.35 + k * 0.05, F + 1.35, HD - T / 2 - 0.02, 0.01, 0.16, 0.01, 0x7c8280, { ...nc, rollDeg: k === 5 ? 60 : 0 });
    glow.box(o.a0 - 0.25, F + 2.35, CELL_Z - 0.06, 0.1, 0.1, 0.06, i === 1 ? 0xff4030 : 0x35d060, nc);
    sign(String(i + 1), 0.34, 0.34, '#123a7c', '#ffffff', (o.a0 + o.a1) / 2, F + 2.45, CELL_Z - 0.07);
  });
  // The custody desk, property lockers and the height chart.
  solid(2.75, F + 0.55, 3.0, 0.7, 1.1, 2.0, 0x365f8e);
  v.box(2.78, F + 1.13, 3.0, 0.86, 0.06, 2.16, 0xd9d2c0, nc);
  v.box(2.7, F + 1.36, 2.7, 0.04, 0.36, 0.5, DARK, nc);
  for (let k = 0; k < 12; k++) {
    v.box(HW - 0.32, F + 0.25 + Math.floor(k / 3) * 0.48, 2.0 + (k % 3) * 0.5, 0.3, 0.45, 0.47, 0x7d8892, nc);
    v.box(HW - 0.48, F + 0.25 + Math.floor(k / 3) * 0.48, 2.15 + (k % 3) * 0.5, 0.02, 0.05, 0.05, 0xd8c23a, nc);
  }
  b.collider(HW - 0.32, F + 0.97, 2.5, 0.32, 1.95, 1.5);
  v.box(9.2, F + 1.35, K1 + 0.09, 1.0, 1.7, 0.01, 0xeceee8, nc);
  for (let k = 0; k < 9; k++) v.box(9.2, F + 0.6 + k * 0.18, K1 + 0.1, k % 2 ? 0.5 : 1.0, 0.012, 0.01, DARK, nc);
}

function lockers(v: StaticBuilder, solid: SolidFn): void {
  const COL = [0x4a6888, 0x44617f, 0x507092];
  for (const [x, s] of [[-3.68, 1], [1.78, -1]] as const) {
    solid(x, F + 1.0, 5.6, 0.5, 2.0, 7.2, 0x3b5570);
    for (let i = 0; i < 12; i++) {
      const z = 2.3 + i * 0.6;
      const f = x + s * 0.26;
      v.box(f, F + 1.0, z, 0.02, 1.92, 0.56, COL[i % 3]!, nc);
      for (let k = 0; k < 3; k++) v.box(f + s * 0.015, F + 1.65 + k * 0.06, z, 0.01, 0.02, 0.26, 0x24384c, nc);
      v.box(f + s * 0.02, F + 1.0, z + 0.2, 0.02, 0.12, 0.03, STEEL, nc);
      v.box(f + s * 0.015, F + 1.85, z, 0.01, 0.07, 0.14, 0xe8e6da, nc);
    }
  }
  // A bench down the middle, boots under it, vests and hats on it, towels and a mirror at the end.
  solid(-1, F + 0.44, 5.6, 0.42, 0.06, 5.4, 0xa88456);
  for (const z of [3.2, 5.6, 8.0]) solid(-1, F + 0.2, z, 0.3, 0.4, 0.08, 0x3a3f45);
  for (const z of [3.8, 6.3, 7.4]) for (const s of [-0.09, 0.09]) v.box(-1 + s, F + 0.1, z, 0.1, 0.2, 0.28, 0x17181a, nc);
  v.box(-1, F + 0.55, 4.5, 0.36, 0.14, 0.44, 0x1d2128, { ...nc, yawDeg: 14 });
  v.box(-1, F + 0.63, 4.5, 0.2, 0.02, 0.1, 0xe8ecee, { ...nc, yawDeg: 14 });
  v.box(-1, F + 0.52, 6.9, 0.27, 0.1, 0.27, 0x14161a, nc);
  v.box(-1, F + 0.5, 6.76, 0.24, 0.02, 0.1, 0x0c0d0f, nc);
  v.box(-1, F + 1.55, HD - T / 2 - 0.03, 1.4, 0.7, 0.02, 0x9fb8c4, nc);
  for (const s of [-0.55, 0.05, 0.6]) v.box(-1 + s, F + 0.86, HD - 0.36, 0.44, 0.14, 0.36, 0xf0f2f2, nc);
}

function armoury(v: StaticBuilder, solid: SolidFn, sign: (t: string, w: number, h: number, bg: string, fg: string, x: number, y: number, z: number, f?: number) => void): void {
  sign('ARMOURY · AUTHORISED OFFICERS ONLY', 2.6, 0.26, '#8c1c1c', '#ffffff', -8.7, 2.5, K1 - 0.1);
  // Rifle racks along the back and left walls: carbines standing in rows.
  const rifle = (x: number, y: number, z: number, yaw: number, smg: boolean) => {
    v.pushFrame(x, y, z, yaw);
    v.box(0, 0.2, 0, 0.05, 0.3, 0.07, 0x15171a, { ...nc, pitchDeg: 6 }); // stock
    v.box(0, 0.5, 0, 0.05, 0.34, 0.075, 0x1d2024, nc);
    v.box(0, 0.48, -0.1, 0.035, 0.08, 0.2, 0x101214, { ...nc, pitchDeg: 14 }); // magazine
    v.box(0, smg ? 0.72 : 0.8, 0, 0.045, smg ? 0.14 : 0.28, 0.05, 0x24282d, nc);
    v.box(0, smg ? 0.85 : 1.05, 0, 0.018, smg ? 0.14 : 0.24, 0.018, 0x0c0d0f, nc);
    v.box(0, 0.62, 0.06, 0.03, 0.12, 0.04, 0x0c0d0f, nc); // sight
    v.popFrame();
  };
  solid(-8, F + 0.09, HD - 0.4, 7.0, 0.18, 0.5, 0x3a4047);
  v.box(-8, F + 1.0, HD - T / 2 - 0.05, 7.0, 1.5, 0.05, 0x4a525a, nc);
  for (const y of [0.55, 0.95]) v.box(-8, F + y, HD - 0.26, 7.0, 0.05, 0.12, 0x2a2f35, nc);
  for (let i = 0; i < 20; i++) rifle(-11.2 + i * 0.336, F + 0.18, HD - 0.36, 0, i % 5 > 2);
  // Riot shields and helmets on the left wall.
  solid(-HW + 0.42, F + 0.9, 5.0, 0.45, 0.06, 4.6, 0x3a4047);
  solid(-HW + 0.42, F + 1.7, 5.0, 0.45, 0.05, 4.6, 0x3a4047);
  for (let i = 0; i < 7; i++) {
    v.box(-HW + 0.42, F + 1.84, 3.0 + i * 0.66, 0.26, 0.24, 0.3, 0x15181c, nc);
    v.box(-HW + 0.56, F + 1.82, 3.0 + i * 0.66, 0.02, 0.15, 0.26, 0x7f9aa8, nc);
    v.box(-HW + 0.4, F + 1.05, 3.0 + i * 0.66, 0.32, 0.24, 0.42, i % 2 ? 0x20252b : 0x3b4b3a, nc);
  }
  for (let i = 0; i < 5; i++) {
    v.box(-HW + 0.38 + i * 0.05, F + 0.45, 3.1 + i * 0.1, 0.03, 0.84, 0.5, 0x8fa9b6, { ...nc, rollDeg: -8 });
    v.box(-HW + 0.4 + i * 0.05, F + 0.45, 3.1 + i * 0.1, 0.03, 0.12, 0.4, BLUE, { ...nc, rollDeg: -8 });
  }
  // The issue bench in the middle: a stripped rifle, pistols on a mat, magazines, a lamp; ammunition stacked underneath.
  solid(-7.6, F + 0.86, 4.6, 2.8, 0.08, 1.0, 0x5a626a);
  for (const x of [-8.85, -6.35]) solid(x, F + 0.42, 4.6, 0.1, 0.84, 0.9, 0x3a4047);
  v.box(-7.8, F + 0.905, 4.6, 1.7, 0.01, 0.75, 0x2c4a34, nc);
  for (let i = 0; i < 4; i++) {
    v.box(-8.4 + i * 0.34, F + 0.93, 4.45, 0.045, 0.035, 0.2, DARK, { ...nc, yawDeg: 12 });
    v.box(-8.38 + i * 0.34, F + 0.93, 4.56, 0.045, 0.035, 0.1, 0x24272b, { ...nc, yawDeg: 80 });
  }
  for (let i = 0; i < 6; i++) v.box(-7.1 + (i % 3) * 0.1, F + 0.93, 4.75 + Math.floor(i / 3) * 0.24, 0.05, 0.03, 0.18, 0x17191c, nc);
  for (let i = 0; i < 8; i++) v.box(-8.4 + (i % 4) * 0.5, F + 0.14 + Math.floor(i / 4) * 0.26, 4.6, 0.44, 0.24, 0.34, 0x56613c, nc);
  // Body armour on stands.
  for (const z of [2.2, 3.2]) {
    v.cylinder(-4.6, F, z, 0.03, 1.4, STEEL, nc);
    v.box(-4.6, F + 1.2, z, 0.26, 0.56, 0.46, 0x15181c, nc);
    v.box(-4.74, F + 1.32, z, 0.02, 0.1, 0.3, 0xe8ecee, nc);
    v.box(-4.6, F + 1.62, z, 0.27, 0.22, 0.24, 0x121417, nc);
  }
}

/** The lights round the outside, for the street lighting to glow, pool and (the nearest) shine at night. */
export function stationLights(b: StaticBuilder): { head: Vector3; floor: number; pool: number }[] {
  const at = (x: number, y: number, z: number, floorY: number, pool: number) => ({ head: b.toWorld(x, y, z), floor: b.toWorld(x, floorY, z).y, pool });
  return [
    at(BX, 3.1, BZ - HD - 1, F, 5),
    at(-20.8, 6.05, -2, 0.09, 13),
    at(-20.8, 6.05, 10, 0.09, 13),
    at(BX - HW - 0.6, 2.9, BZ - 0.5, 0.09, 5),
  ];
}
