import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CollisionWorld } from '../../physics/collision';
import { addBin } from '../bins';
import { mulberry32, type Hole, type StaticBuilder } from '../builder';
import type { Doors, Leaf } from '../doors';
import { LATE } from '../drawOrder';
import { addYard, distanceToRoad, pavedHeight } from '../roads';
import { makeSign } from '../sign';
import { Smoke } from '../smoke';
import { terrainHeight } from '../terrain';
import { ball, cone, hedge, nc, Pictures, put, ring, room, shrub, soft, tree, tuft } from './banjoKit';
import { furnishBanjos } from './banjoRooms';
import { buildGreenhouse } from './greenhouse';

/*
 * Banjo's house. A modern two-storey place made of overlapping blocks: a
 * white ground floor, a charcoal box for the bedroom pushed out over the bays
 * to make a balcony, a tall timber stair hall, a white music room at the back
 * and a roof terrace on top of the garage.
 *
 * Plot frame: the front faces −Z (the street), ground at y = 0. The house's
 * own parts are drawn HOUSE_Z further back.
 */

/** How far back in the plot the house stands (m). */
export const HOUSE_Z = 3;
/** Ground floor, upper floor, ceilings and garage floor above the ground (m). */
export const G0 = 0.4;
export const F1 = 3.8;
export const C0 = 3.4;
const GARAGE = 0.26;
const YARD = 0.22;
const PATIO = 0.3;
/** Banjo's smokers' corner, on open grass beside the patio (plot frame). */
export const SMOKERS_CORNER = { x: 13.5, z: 12 };
/** The bedroom balcony over the front (plot frame): floor height, middle, and how far out and along it runs. */
export const BANJO_BALCONY = { floorY: F1, x: 5.7, z: -2.7, depth: 1.5, width: 9 };
/** The three parking bays: middles, along X, and the middle of them along Z (plot frame). */
export const BANJO_BAYS = { x: [3.55, 6.25, 8.95], z: -5.2 };
const GREENHOUSE = { x: -3, z: 27 };

const RENDER = 0xeceae4;
const CHARCOAL = 0x2c2e32;
const CHAR_RIB = 0x36393e;
const FRAME = 0x17181a;
const TIMBER = [0xa8703f, 0x9c6637, 0xb27a48, 0x935e33];
const STONE = [0x8d8a83, 0x7b7871, 0x9b978e, 0x6e6b66, 0x86817a];
const COPING = 0xb9b6ae;
const DECK = 0x8f6a47;
/** Banjo's pink. */
export const PINK = 0xff3df2;
/** The colour of his light strips and neon: a clean white. */
const GLOW = 0xf6f8ff;
const STEEL = 0x8d9298;

type AddGlass = (centre: Vector3, size: Vector3, rot: Quaternion) => void;

// ---- Things that light up after dark ----

const whiteGlow = new MeshBasicMaterial({ color: GLOW, toneMapped: false });
const poolWater = new MeshBasicMaterial({ transparent: true, opacity: 0.72, depthWrite: false });
const poolHalo = new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
poolHalo.visible = false;
export function setBanjoNight(on: boolean): void {
  whiteGlow.color.set(GLOW).multiplyScalar(on ? 1 : 0.92);
  poolWater.color.setHex(on ? 0x59f2ff : 0x9ad8e6);
  poolHalo.visible = on;
}

export interface BanjosHouse {
  decor: Object3D[];
  /** Drawn only from nearby. */
  interiors: Mesh[];
  update: (time: number, dt: number, eye?: Vector3) => void;
}

export function buildBanjosHouse(b: StaticBuilder, addGlass: AddGlass, doors: Doors, collision: CollisionWorld): BanjosHouse {
  const decor: Object3D[] = [];
  const glow = b.sibling(61);
  const v = b.sibling(62);
  const lamps = b.sibling(63);
  const pics = new Pictures();
  const groundY = b.toWorld(0, 0, 0).y;

  drive(b, decor, collision, groundY);
  frontGarden(b, glow, doors);
  for (const s of [b, glow, v, lamps]) s.pushFrame(0, 0, HOUSE_Z);
  shell(b, v, glow, addGlass, doors, pics);
  furnishBanjos(b, v, lamps, pics);
  for (const s of [b, glow, v, lamps]) s.popFrame();
  backGarden(b, glow, decor);

  b.pushFrame(GREENHOUSE.x, 0, GREENHOUSE.z);
  decor.push(buildGreenhouse(b));
  b.popFrame();

  // The name up on the roof, seen from the street and from the garden.
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  const neon: MeshBasicMaterial[] = [];
  for (const side of [-1, 1]) {
    const s = makeSign("BANJO'S HOUSE", 7.4, 1.35, '#0c0c14', '#ffffff', true);
    s.position.copy(b.toWorld(5.8, 8.05, HOUSE_Z - 5.6 + side * 0.11));
    s.quaternion.copy(b.rotation);
    if (side < 0) s.quaternion.multiply(turn);
    decor.push(s);
    neon.push(s.material as MeshBasicMaterial);
  }

  const glowing = glow.build();
  glowing.geometry.deleteAttribute('color');
  glowing.material = whiteGlow;
  glowing.castShadow = glowing.receiveShadow = false;
  decor.push(glowing);

  const inside = v.build();
  inside.material = lit;
  inside.castShadow = inside.receiveShadow = false;
  const bulbs = lamps.build();
  bulbs.material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  bulbs.castShadow = bulbs.receiveShadow = false;
  const hung = pics.build();

  const smokes = [new Smoke(b.toWorld(SMOKERS_CORNER.x, 1.6, SMOKERS_CORNER.z)), new Smoke(b.toWorld(8.9, 1.5, 15.2))];
  decor.push(...smokes.map((s) => s.group));
  const tex = poolWater.map!;
  setBanjoNight(false);
  return {
    decor: [...decor, ...hung],
    interiors: [inside, bulbs],
    update(time, dt, eye) {
      for (const s of smokes) s.update(dt, eye);
      tex.offset.set(time * 0.012, Math.sin(time * 0.4) * 0.03);
      // Mostly steady, with the odd stutter.
      const stutter = Math.sin(time * 23) > 0.97 && Math.sin(time * 1.3) > 0.6;
      for (const m of neon) m.color.setScalar(stutter ? 0.5 : 1);
    },
  };
}

/** Rooms glow softly in their own colours, brightest where they face the lights, so they look lit day and night. */
const lit = ((): MeshLambertMaterial => {
  const lit = new MeshLambertMaterial({ vertexColors: true, color: 0x868686, emissive: 0xffeedb, emissiveIntensity: 0.74 });
  lit.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vUpW;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  vUpW = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = 'varying vec3 vUpW;\n' + sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb * (0.66 + 0.2 * vUpW.y + 0.2 * step(vUpW.y, -0.9) + 0.09 * vUpW.x - 0.06 * vUpW.z);');
  };
  return lit;
})();

// ---- The drive ----

/** Where the garden wall runs along the front (plot z at x). */
const wallZ = (x: number) => (x < 2.4 ? -15.6 : -15.3 + ((x - 2.4) * 2.6) / 8.8);
const GATE = { x: -6.5, half: 3.5 };
const FOOTGATE = { x: 1.5, half: 0.6 };
const LEFT = -14.3;
const RIGHT = 11.2;

function drive(b: StaticBuilder, decor: Object3D[], collision: CollisionWorld, y0: number): void {
  const at = new Vector3();
  const inv = new Matrix4().compose(b.toWorld(0, 0, 0), b.rotation, new Vector3(1, 1, 1)).invert();
  /** The back edge of the pavement at x. */
  const edges = new Map<number, number>();
  const edge = (x: number): number => {
    const k = Math.round(x * 4);
    let z = edges.get(k);
    if (z === undefined) {
      z = -11;
      while (z > -19 && distanceToRoad(b.toWorld(k / 4, 0, z).x, b.toWorld(k / 4, 0, z).z) > 0) z -= 0.05;
      edges.set(k, z);
    }
    return z;
  };
  const open = (x: number) => Math.abs(x - GATE.x) < GATE.half + 0.15 || Math.abs(x - FOOTGATE.x) < FOOTGATE.half + 0.15;
  /** Height of the paving (above the plot's ground): the pavement's at the street, level by the house. */
  const kerbTop = new Map<number, number>();
  const height = (x: number, z: number): number => {
    const e = edge(x);
    const k = Math.round(x * 4);
    let top = kerbTop.get(k);
    if (top === undefined) {
      const p = b.toWorld(x, 0, e - 0.3);
      top = terrainHeight(p.x, p.z) + pavedHeight(p.x, p.z) - y0;
      kerbTop.set(k, top);
    }
    const t = Math.min(1, Math.max(0, (z - e) / 4.5));
    // ...and up to the garage floor, flush, so there's no lip at the door.
    const g = x > -11.6 && x < -6 ? Math.min(1, Math.max(0, (z + 2.9) / 1.45)) : 0;
    return top + (YARD - top) * t * t * (3 - 2 * t) + (GARAGE - YARD) * g;
  };
  addYard((wx, wz) => {
    if (Math.abs(wx - b.toWorld(0, 0, 0).x) > 16) return 0;
    at.set(wx, y0, wz).applyMatrix4(inv);
    const { x, z } = at;
    if (z > -20 && z < -1.4 && x > LEFT && x < RIGHT && (z > wallZ(x) || (open(x) && z > edge(x)))) return y0 + height(x, z) - terrainHeight(wx, wz);
    if (x > -12.1 && x < -5.3 && z > -1.5 && z < 6) return y0 + GARAGE - terrainHeight(wx, wz);
    return 0;
  });

  // One sheet, from the wall (or the pavement, at the gates) back to the house.
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new Color();
  const columns: number[] = [];
  for (let x = LEFT; x < RIGHT; x += 0.6) columns.push(x);
  columns.push(RIGHT, GATE.x - GATE.half - 0.15, GATE.x + GATE.half + 0.15, FOOTGATE.x - FOOTGATE.half - 0.15, FOOTGATE.x + FOOTGATE.half + 0.15);
  columns.sort((p, q) => p - q);
  const N = 22;
  let last = -1;
  for (let i = 0; i < columns.length - 1; i++) {
    const x0 = columns[i]!;
    const x1 = columns[i + 1]!;
    if (x1 - x0 < 0.02) continue;
    const out = open((x0 + x1) / 2);
    const start = pos.length / 3;
    for (const x of [x0, x1]) {
      const a = out ? edge(x) - 0.02 : wallZ(x);
      const z1 = x1 > -11.7 && x0 < -5.9 ? -1.42 : x0 < 0.9 ? -0.9 : -1.9;
      for (let k = 0; k <= N; k++) {
        const z = a + ((z1 - a) * k) / N;
        const p = b.toWorld(x, height(x, z), z);
        pos.push(p.x, p.y, p.z);
        uv.push(x / 2.4, z / 2.4);
        const n = Math.sin(x * 0.8 + Math.sin(z * 0.6) * 2) * 0.04;
        c.setScalar(0.95 + n);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let k = 0; k < N; k++) {
      const p = start + k;
      const r = p + N + 1;
      idx.push(p, p + 1, r, r, p + 1, r + 1);
    }
    last = start;
  }
  if (last < 0) return;
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new Mesh(geo, new MeshLambertMaterial({ map: setts(), vertexColors: true }));
  mesh.receiveShadow = true;
  mesh.renderOrder = LATE.roads;
  decor.push(mesh);
  collision.addTrimesh(new Float32Array(pos), new Uint32Array(idx));

  // Bays in pale setts, with a pink number at the head of each, and a pale path from the foot gate to the porch.
  const line = 0xdedad0;
  const strip = (x: number, z: number, sx: number, sz: number, colour: number) => b.box(x, YARD + 0.004, z, sx, 0.016, sz, colour, nc);
  for (const x of [2.2, 4.9, 7.6, 10.3]) strip(x, BANJO_BAYS.z, 0.12, 5.2, line);
  BANJO_BAYS.x.forEach((x, i) => {
    strip(x, -2.66, 2.58, 0.12, line);
    b.box(x, 0.29, -2.95, 1.7, 0.12, 0.14, 0x3a3c40, { collide: false }); // wheel stop
    for (const s of [-1, 1]) b.box(x + s * 0.55, 0.29, -2.95, 0.22, 0.125, 0.145, 0xf2c230, nc);
    for (let k = 0; k <= i; k++) strip(x + (k - i / 2) * 0.22, -7.45, 0.09, 0.45, PINK);
  });
  for (let z = -14.4; z < -2.3; z += 0.62) {
    const y = Math.max(height(1.0, z), height(2, z));
    b.box(1.45, y, z, 1.15, 0.018, 0.56, 0xcbc6ba, { collide: false, jitter: 0.06 });
  }
  // A drain across the garage mouth, and the paving's edging along the sides.
  b.box(-8.8, YARD + 0.03, -1.95, 5.2, 0.016, 0.16, 0x2a2c2f, nc);
  for (let x = -11.3; x < -6.3; x += 0.12) b.box(x, YARD + 0.036, -1.95, 0.05, 0.016, 0.14, 0x7a7e84, nc);
}

/** Block paving: small charcoal-grey setts in a basket weave. */
function setts(): CanvasTexture {
  const n = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#4d4b48';
  g.fillRect(0, 0, n, n);
  const rand = mulberry32(99);
  const tones = ['#8a867f', '#7f7b75', '#938f87', '#77736e', '#89827a', '#9a958c'];
  const s = n / 12;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) for (let k = 0; k < 2; k++) {
    g.fillStyle = tones[Math.floor(rand() * tones.length)]!;
    const flat = (i + j) % 2 === 0;
    const [x, y, w, h] = flat ? [i * 2 * s, (j * 2 + k) * s, 2 * s, s] : [(i * 2 + k) * s, j * 2 * s, s, 2 * s];
    g.fillRect(x + 2, y + 2, w - 3, h - 3);
    g.fillStyle = 'rgba(255,255,255,0.10)';
    g.fillRect(x + 2, y + 2, w - 3, 3);
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rand() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.06)';
    g.fillRect(rand() * n, rand() * n, 3, 3);
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

/** Stones of all sizes laid over the face of a block of wall (its −Z or ±X side). */
function stoneFace(b: StaticBuilder, axis: 'x' | 'z', at: number, a0: number, a1: number, y0: number, y1: number, seed: number): void {
  const r = mulberry32(seed);
  for (let y = y0; y < y1 - 0.02; ) {
    const h = Math.min(y1 - y, 0.16 + r() * 0.14);
    for (let a = a0; a < a1 - 0.02; ) {
      let w = 0.3 + r() * 0.5;
      if (a1 - a - w < 0.18) w = a1 - a;
      const col = STONE[Math.floor(r() * STONE.length)]!;
      const deep = 0.05 + r() * 0.05;
      const opt = { collide: false, jitter: 0.1 };
      if (axis === 'x') b.box(a + w / 2, y + h / 2, at, w - 0.012, h - 0.012, deep, col, opt);
      else b.box(at, y + h / 2, a + w / 2, deep, h - 0.012, w - 0.012, col, opt);
      a += w;
    }
    y += h;
  }
}

function frontGarden(b: StaticBuilder, glow: StaticBuilder, doors: Doors): void {
  // Low rendered wall with stone piers and a pale coping, slatted timber above it.
  const run = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = (-Math.atan2(z1 - z0, x1 - x0) * 180) / Math.PI;
    b.pushFrame((x0 + x1) / 2, 0, (z0 + z1) / 2, -yaw);
    b.box(0, 0.45, 0, len, 0.9, 0.24, RENDER, { jitter: 0.03 });
    b.box(0, 0.93, 0, len, 0.07, 0.32, COPING, nc);
    for (let k = 0; k < 3; k++) b.box(0, 1.06 + k * 0.12, 0, len, 0.075, 0.04, TIMBER[k]!, nc);
    b.collider(0, 1.15, 0, len, 0.4, 0.08, { seeThrough: true });
    b.popFrame();
  };
  const pier = (x: number, z: number, h = 1.65) => {
    b.box(x, h / 2, z, 0.42, h, 0.42, STONE[1]!);
    stoneFace(b, 'x', z - 0.22, x - 0.23, x + 0.23, 0.25, h, Math.round(x * 31 + 700));
    stoneFace(b, 'x', z + 0.22, x - 0.23, x + 0.23, 0.2, h, Math.round(x * 17 + 300));
    stoneFace(b, 'z', x - 0.22, z - 0.23, z + 0.23, 0.2, h, Math.round(x * 13 + 90));
    stoneFace(b, 'z', x + 0.22, z - 0.23, z + 0.23, 0.2, h, Math.round(x * 11 + 40));
    b.box(x, h + 0.05, z, 0.58, 0.1, 0.58, COPING, nc);
  };
  const [g0, g1] = [GATE.x - GATE.half, GATE.x + GATE.half];
  const [f0, f1] = [FOOTGATE.x - FOOTGATE.half, FOOTGATE.x + FOOTGATE.half];
  run(LEFT, -15.6, g0 - 0.42, -15.6);
  run(g1 + 0.42, -15.6, f0 - 0.42, -15.6);
  run(f1 + 0.42, wallZ(2.52), RIGHT, wallZ(RIGHT));
  for (const x of [LEFT, g0 - 0.21, g1 + 0.21, f0 - 0.21]) pier(x, -15.6);
  pier(f1 + 0.21, -15.5);
  pier(RIGHT, wallZ(RIGHT));
  // Down both sides to the house.
  const side = (x: number, z0: number, z1: number) => {
    b.box(x, 0.55, (z0 + z1) / 2, 0.2, 1.1, z1 - z0, RENDER, { jitter: 0.03 });
    b.box(x, 1.13, (z0 + z1) / 2, 0.28, 0.07, z1 - z0, COPING, nc);
  };
  side(LEFT, -15.4, 1.4);
  side(RIGHT, wallZ(RIGHT) + 0.2, 1.2);

  // The drive gates: two leaves of dark steel and timber slats that slide apart behind the wall.
  const gateLeaf = (s: number): Leaf => {
    const x = GATE.x + s * GATE.half * 0.5;
    return {
      at: [x, 0.9, -15.28],
      motion: { slide: [s * (GATE.half - 0.05), 0] },
      draw: (v) => {
        for (const y of [0.52, 1.6]) v.box(x, y, -15.28, GATE.half - 0.02, 0.08, 0.07, FRAME, nc);
        for (const dx of [-GATE.half / 2 + 0.05, 0, GATE.half / 2 - 0.05]) v.box(x + dx, 1.06, -15.28, 0.07, 1.1, 0.07, FRAME, nc);
        for (let k = 0; k < 8; k++) v.box(x, 0.64 + k * 0.122, -15.28, GATE.half - 0.16, 0.085, 0.03, TIMBER[k % 4]!, { collide: false, jitter: 0.05 });
        if (s > 0) ring(v, x, 1.06, -15.32, 0.3, 0.025, PINK);
      },
    };
  };
  doors.add(b, 'GATES', [GATE.x, 0.95, -15.28], [GATE.half * 2, 1.4, 0.1], [gateLeaf(-1), gateLeaf(1)], { open: true, seconds: 2.2, forCars: true });
  doors.add(b, 'GATE', [FOOTGATE.x, 0.95, -15.6], [FOOTGATE.half * 2, 1.4, 0.08], [{
    at: [f0, 0.9, -15.6],
    motion: { swing: 95 },
    draw: (v) => {
      for (const y of [0.52, 1.5]) v.box(FOOTGATE.x, y, -15.6, 1.14, 0.06, 0.05, FRAME, nc);
      for (const dx of [-0.54, 0.54]) v.box(FOOTGATE.x + dx, 1.01, -15.6, 0.06, 1.04, 0.05, FRAME, nc);
      for (let k = 0; k < 7; k++) v.box(FOOTGATE.x, 0.64 + k * 0.122, -15.6, 1.04, 0.085, 0.03, TIMBER[k % 4]!, { collide: false, jitter: 0.05 });
      v.box(FOOTGATE.x + 0.45, 1.05, -15.66, 0.12, 0.03, 0.06, STEEL, nc);
    },
  }], { open: true });

  // Letterbox and intercom on the foot gate's pier.
  b.box(f1 + 0.21, 1.1, -15.79, 0.3, 0.36, 0.1, FRAME, nc);
  b.box(f1 + 0.21, 1.17, -15.85, 0.22, 0.035, 0.02, STEEL, nc);
  b.box(f0 - 0.21, 1.2, -15.77, 0.14, 0.24, 0.05, STEEL, nc);
  b.box(f0 - 0.21, 1.26, -15.8, 0.09, 0.07, 0.02, 0x0c1420, nc);

  // Planting: a clipped hedge outside, grasses and shrubs in beds inside the wall.
  hedge(b, -12.2, -0.1, -16.25, 3.4, 0.95, 0.6, 0x3f6a2c);
  for (let x = -2.2; x < 0.2; x += 0.55) shrub(b, x, 0.35, -16.1, 0.34, 0x5f7d46);
  const bed = (x0: number, x1: number, z0: number, z1: number, h: number) => {
    b.box((x0 + x1) / 2, h / 2, (z0 + z1) / 2, x1 - x0, h, z1 - z0, CHARCOAL);
    b.box((x0 + x1) / 2, h + 0.004, (z0 + z1) / 2, x1 - x0 - 0.12, 0.02, z1 - z0 - 0.12, 0x3b2c20, nc);
  };
  bed(LEFT + 0.12, LEFT + 1.0, -7, 0.9, 0.62);
  for (let z = -6.6; z < 0.7; z += 0.62) (Math.round(z * 10) % 2 ? shrub(b, LEFT + 0.55, 0.85, z, 0.32, 0x6a8a4a) : tuft(b, LEFT + 0.55, 0.62, z, 0.9, 0xa8b070, Math.round(z * 100)));
  bed(RIGHT - 0.75, RIGHT - 0.12, -11.8, -2.4, 0.55);
  for (let z = -11.4; z < -2.6; z += 0.62) (Math.round(z * 7) % 3 ? shrub(b, RIGHT - 0.44, 0.78, z, 0.3, 0x5a7d3f) : tuft(b, RIGHT - 0.44, 0.55, z, 0.95, 0xb5b57a, Math.round(z * 90)));
  // A corner bed with a Japanese maple and boulders, under uplights.
  b.pushFrame(9.4, 0, -12.2, 16);
  b.box(0, 0.24, 0, 2.6, 0.48, 1.4, COPING);
  b.box(0, 0.485, 0, 2.4, 0.02, 1.2, 0x3b2c20, nc);
  tree(b, 0.2, 0.45, 0, 3.4, 0xa03a22, 5);
  for (const [x, z, s] of [[-0.8, 0.2, 0.26], [0.95, -0.25, 0.2], [-0.45, -0.3, 0.15]] as const) ball(b, x, 0.55, z, s, 0x8f8b84, 0.7);
  for (const x of [-1.05, 0.7]) tuft(b, x, 0.48, -0.1, 0.7, 0xc2b680, Math.round(x * 50));
  b.popFrame();
  // Two box balls in tall charcoal pots by the porch.
  for (const x of [-3.5, 0.55]) {
    cone(b, x, YARD, -2.75, 0.22, 0.32, 0.72, CHARCOAL, 4, { yaw: 45 });
    b.collider(x, 0.6, -2.75, 0.46, 0.8, 0.46);
    shrub(b, x, 1.22, -2.75, 0.38, 0x3f6a2c, 1);
  }
  addBin(b, -13.55, 0.18, 1.7, 'wheelie', 0x2b2b2f, 0x1a1a1a, 90);
  addBin(b, -13.55, 0.18, 2.5, 'wheelie', 0x2b2b2f, 0x2a4f8c, 90);
  // Light under the coping of the front wall.
  glow.box(-1.6, 0.875, -15.735, 2.5, 0.03, 0.02, GLOW, nc);
  glow.box(-12.3, 0.875, -15.735, 3.3, 0.03, 0.02, GLOW, nc);
}

// ---- The house ----

const T = 0.25;
const I = 0.2;
const O = {
  garage: { a0: -11.2, a1: -6.4, b0: GARAGE, b1: 2.75 },
  gamesSide: { a0: 5, a1: 8, b0: 1.7, b1: 2.7 },
  front: { a0: -1.25, a1: -0.15, b0: G0, b1: 2.6 },
  sidelight: { a0: -0.05, a1: 0.5, b0: G0, b1: 2.6 },
  hallTop: { a0: -3.3, a1: 0.5, b0: 3.35, b1: 6.9 },
  garageHall: { a0: -3.45, a1: -2.5, b0: G0, b1: 2.5 },
  living: { a0: 1.9, a1: 9.4, b0: 0.75, b1: 3.0 },
  livingSide: { a0: -3, a1: 0.5, b0: 1.9, b1: 2.8 },
  kitchenSide: { a0: 4.4, a1: 7.6, b0: 1.5, b1: 2.6 },
  gamesBack: { a0: -10.6, a1: -6.2, b0: G0, b1: 2.85 },
  kitchenBack: { a0: -2.2, a1: 3.4, b0: G0, b1: 2.95 },
  sink: { a0: 5.2, a1: 8.8, b0: 1.5, b1: 2.7 },
  hallLiving: { a0: -1.7, a1: 0.7, b0: G0, b1: 2.95 },
  garageGames: { a0: -8, a1: -7.05, b0: G0, b1: 2.5 },
  hallKitchen: { a0: -3.0, a1: 0.4, b0: G0, b1: 2.95 },
  livingKitchen: { a0: 3.2, a1: 8, b0: G0, b1: 2.95 },
  gamesKitchen: { a0: 5.2, a1: 6.2, b0: G0, b1: 2.5 },
  bedDoor: { a0: 0.3, a1: 1.25, b0: F1, b1: 5.9 },
  bedFront: { a0: 1.6, a1: 10, b0: F1, b1: 6.3 },
  bedSide: { a0: -2.6, a1: 1.6, b0: 4.9, b1: 5.9 },
  bedBack: { a0: 2, a1: 4.6, b0: 4.8, b1: 6.1 },
  landingSide: { a0: 3.35, a1: 4.35, b0: 4.6, b1: 6.6 },
  terraceSlot: { a0: -3, a1: 1.8, b0: 5.4, b1: 7 },
  musicDoor: { a0: 3.35, a1: 4.3, b0: F1, b1: 5.9 },
  terraceDoor: { a0: -10.8, a1: -6.8, b0: F1, b1: 6.2 },
  musicBack: { a0: -10.6, a1: -6.6, b0: 4.5, b1: 6.2 },
  bathDoor: { a0: -2, a1: -1.05, b0: F1, b1: 5.9 },
  bathBack: { a0: -3.6, a1: -0.6, b0: 5.2, b1: 6.1 },
} satisfies Record<string, Hole>;
/** The stairwell and the open space over the front hall. */
const STAIRS = { x0: -5.05, x1: -3.85, z0: -1.9, z1: 2.86 };
const VOIDS: Hole[] = [
  { a0: -5.1, a1: 0.9, b0: -3.78, b1: -1.6 },
  { a0: -5.1, a1: -3.8, b0: -1.6, b1: 2.88 },
];

function shell(b: StaticBuilder, v: StaticBuilder, glow: StaticBuilder, addGlass: AddGlass, doors: Doors, pics: Pictures): void {
  const j = { jitter: 0.02 };
  // Floors.
  b.slab(-12.2, 10.2, 3, 9.5, G0, 0.4, 0xb8b2a6);
  b.slab(-5.2, 10.2, -4.95, 3, G0, 0.4, 0xb8b2a6, [{ a0: -5.2, a1: 1, b0: -4.95, b1: -3.95 }]);
  b.slab(-12.2, -5.2, -4.4, 3, GARAGE, 0.3, 0x8a8c8e);

  // Ground-floor walls.
  b.wall('x', -4.4, -12.2, -5.2, 0, C0, T, RENDER, [O.garage], j);
  b.wall('z', -12.1, -4.4, 9.5, 0, C0, T, RENDER, [O.gamesSide], j);
  b.wall('z', -5.2, -4.4, 3, 0, C0, I, RENDER, [O.garageHall], j);
  b.wall('x', -4.9, 1, 10.2, 0, C0, T, RENDER, [O.living], j);
  b.wall('z', 10.1, -4.8, 9.5, 0, C0, T, RENDER, [O.livingSide, O.kitchenSide], j);
  b.wall('x', 9.4, -12.2, 10.2, 0, C0, T, RENDER, [O.gamesBack, O.kitchenBack, O.sink], j);
  b.wall('z', 1, -4.9, 3, 0, C0, I, RENDER, [O.hallLiving], j);
  b.wall('x', 3, -12, 10, 0, C0, I, RENDER, [O.garageGames, O.hallKitchen, O.livingKitchen], j);
  b.wall('z', -3.4, 3.1, 9.3, 0, C0, I, RENDER, [O.gamesKitchen], j);
  // The tall stair hall: timber outside, right up past the roofs either side.
  b.wall('x', -3.9, -5.2, 1, 0, 7.7, T, 0x8a5a31, [O.front, O.sidelight, O.hallTop]);
  b.wall('z', -5.2, -4.0, 4.6, C0, 7.7, I, 0x8a5a31, [O.terraceSlot, O.musicDoor]);
  b.wall('z', 1, -4.0, 4.7, C0, 7.7, I, 0x8a5a31, [O.bedDoor, O.landingSide]);
  b.wall('x', 4.6, -5.2, 1, C0, 7.7, I, 0x8a5a31, [O.bathDoor]);
  b.slab(-5.45, 1.25, -4.2, 4.85, 7.95, 0.3, FRAME);

  // The floor between, with the roof terrace, kitchen roof and balcony as part of it.
  b.slab(-12.2, 10.6, -4.4, 9.5, F1, 0.4, RENDER, [...VOIDS, { a0: -5.2, a1: 1, b0: -4.4, b1: -3.78 }]);
  b.slab(1, 10.6, -6.6, -4.4, F1, 0.4, CHARCOAL);

  // Upstairs: the bedroom's charcoal box, open at the front.
  b.wall('z', 10.5, -6.6, 3.05, F1, 7, T, CHARCOAL, [O.bedSide]);
  b.wall('z', 1.0, -6.6, -4.0, F1, 7, I, CHARCOAL);
  b.wall('x', -4.9, 1.1, 10.4, F1, 7, T, CHARCOAL, [O.bedFront]);
  b.wall('x', 2.9, 1.1, 10.4, F1, 7, T, CHARCOAL, [O.bedBack]);
  b.slab(1.0, 10.62, -6.6, 3.05, 7.02, 0.36, CHARCOAL);
  // The music room and the bathroom.
  b.wall('x', 3, -12.2, -5.2, F1, 6.9, T, RENDER, [O.terraceDoor], j);
  b.wall('z', -12.1, 3, 9.5, F1, 6.9, T, RENDER, [], j);
  b.wall('x', 9.4, -12.2, 1, F1, 6.9, T, RENDER, [O.musicBack, O.bathBack], j);
  b.wall('z', -5.2, 4.6, 9.4, F1, 6.9, I, RENDER, [], j);
  b.wall('z', 0.95, 4.7, 9.5, F1, 6.9, T, RENDER, [], j);
  b.slab(-12.35, 1.2, 4.72, 9.65, 7.05, 0.4, 0xdad7d0);
  b.slab(-12.35, -5.32, 2.85, 4.72, 7.05, 0.4, 0xdad7d0);
  // Roof trims, all round each roof.
  const trim = (x0: number, x1: number, z0: number, z1: number, y: number, col: number) => {
    for (const z of [z0, z1]) b.box((x0 + x1) / 2, y, z, x1 - x0 + 0.06, 0.16, 0.06, col, nc);
    for (const x of [x0, x1]) b.box(x, y, (z0 + z1) / 2, 0.06, 0.16, z1 - z0 + 0.06, col, nc);
  };
  for (const [x0, x1, z] of [[-12.37, 1.22, 9.67], [-12.37, -5.35, 2.83]] as const) b.box((x0 + x1) / 2, 7.03, z, x1 - x0, 0.16, 0.06, FRAME, nc);
  for (const [x, z0, z1] of [[-12.37, 2.83, 9.67], [1.22, 4.8, 9.67]] as const) b.box(x, 7.03, (z0 + z1) / 2, 0.06, 0.16, z1 - z0, FRAME, nc);
  trim(1.13, 10.64, -6.62, 3.07, 7.0, 0x1b1c1f);
  trim(-5.47, 1.27, -4.22, 4.87, 7.93, 0x0f1011);

  cladding(b);
  windows(b, v, addGlass, doors);
  stairs(b, v);
  linings(v);
  outside(b, glow, doors, pics);
}

function cladding(b: StaticBuilder): void {
  // Timber battens up the stair tower, front and sides (clear of the glass).
  const inHole = (a: number, y: number, hs: Hole[]) => hs.some((h) => a > h.a0 - 0.1 && a < h.a1 + 0.1 && y > h.b0 - 0.08 && y < h.b1 + 0.08);
  const battens = (axis: 'x' | 'z', at: number, a0: number, a1: number, y0: number, y1: number, hs: Hole[], step: number, wide: number, cols: number[], deep: number) => {
    let n = 0;
    for (let a = a0 + step / 2; a < a1; a += step, n++) {
      // Split round each opening.
      const cuts = hs.filter((h) => a > h.a0 - 0.1 && a < h.a1 + 0.1).map((h) => [Math.max(y0, h.b0 - 0.08), Math.min(y1, h.b1 + 0.08)] as const).sort((p, q) => p[0] - q[0]);
      let y = y0;
      const piece = (p: number, q2: number) => {
        if (q2 - p < 0.05 || inHole(a, (p + q2) / 2, hs)) return;
        const col = cols[(n * 7) % cols.length]!;
        if (axis === 'x') b.box(a, (p + q2) / 2, at, wide, q2 - p, deep, col, { collide: false, jitter: 0.08 });
        else b.box(at, (p + q2) / 2, a, deep, q2 - p, wide, col, { collide: false, jitter: 0.08 });
      };
      for (const [p, q2] of cuts) {
        piece(y, p);
        y = q2;
      }
      piece(y, y1);
    }
  };
  battens('x', -4.045, -5.28, 1.08, G0, 7.66, [O.front, O.sidelight, O.hallTop], 0.17, 0.12, TIMBER, 0.05);
  battens('z', -5.32, -4.0, 2.85, F1 + 0.04, 7.66, [O.terraceSlot], 0.17, 0.12, TIMBER, 0.05);
  battens('x', 4.73, -5.28, 1.08, 7.08, 7.66, [], 0.17, 0.12, TIMBER, 0.05);
  battens('z', 1.12, -4.0, 3.0, 7.05, 7.66, [], 0.17, 0.12, TIMBER, 0.05);
  battens('z', 1.12, 3.1, 4.7, F1 + 0.3, 7.66, [O.landingSide], 0.17, 0.12, TIMBER, 0.05);
  // Standing seams on the charcoal box, and its timber-lined mouth.
  battens('z', 10.64, -6.5, 3.0, C0 + 0.02, 6.9, [O.bedSide], 0.42, 0.045, [CHAR_RIB], 0.05);
  battens('x', 3.04, 1.2, 10.6, F1 + 0.3, 6.9, [O.bedBack], 0.42, 0.045, [CHAR_RIB], 0.05);
  for (let x = 1.25; x < 10.35; x += 0.2) b.box(x, 6.645, -5.8, 0.15, 0.03, 1.55, TIMBER[Math.round(x * 5) % 4]!, { collide: false, jitter: 0.08 }); // soffit
  for (let y = F1 + 0.1; y < 6.6; y += 0.2) for (const x of [1.115, 10.36]) b.box(x, y, -5.8, 0.03, 0.15, 1.55, TIMBER[Math.round(y * 5) % 4]!, { collide: false, jitter: 0.08 });
  // Under the overhang.
  for (let z = -6.45; z < -5.1; z += 0.2) b.box(5.8, C0 - 0.015, z, 9.5, 0.03, 0.15, TIMBER[Math.round(-z * 5) % 4]!, { collide: false, jitter: 0.08 });
  // A stone blade beside the front door, and a stone band along the foot of the living room.
  b.box(-2.45, 1.55, -4.55, 0.42, 3.1, 1.2, STONE[1]!);
  stoneFace(b, 'x', -5.16, -2.67, -2.23, 0.2, 3.1, 71);
  stoneFace(b, 'z', -2.67, -5.16, -3.98, 0.2, 3.1, 72);
  stoneFace(b, 'z', -2.23, -5.16, -3.98, 0.4, 3.1, 73);
  stoneFace(b, 'x', -5.04, 1.05, 10.2, 0.1, 0.72, 74);
  stoneFace(b, 'z', 10.24, -4.95, 3, 0.05, 0.72, 75);
}

/** A window or a glass wall: dark frames, bars, a sill outside, and panes that break. `out`: which way is outside. */
function glazed(b: StaticBuilder, addGlass: AddGlass, axis: 'x' | 'z', at: number, h: Hole, bars: number[], out: 1 | -1, opts: { sill?: boolean; skip?: number } = {}): void {
  const F = 0.07;
  const part = (a: number, y: number, sa: number, sy: number, deep = 0.12) => (axis === 'x' ? b.box(a, y, at, sa, sy, deep, FRAME, nc) : b.box(at, y, a, deep, sy, sa, FRAME, nc));
  const mid = (h.a0 + h.a1) / 2;
  const my = (h.b0 + h.b1) / 2;
  part(mid, h.b1 - F / 2, h.a1 - h.a0, F);
  part(mid, h.b0 + F / 2, h.a1 - h.a0, F);
  part(h.a0 + F / 2, my, F, h.b1 - h.b0);
  part(h.a1 - F / 2, my, F, h.b1 - h.b0);
  for (const a of bars) part(a, my, F, h.b1 - h.b0);
  if (opts.sill !== false) {
    const zs = at + out * 0.2;
    if (axis === 'x') b.box(mid, h.b0 - 0.03, zs, h.a1 - h.a0 + 0.16, 0.06, 0.22, COPING, nc);
    else b.box(zs, h.b0 - 0.03, mid, 0.22, 0.06, h.a1 - h.a0 + 0.16, COPING, nc);
  }
  const cuts = [h.a0, ...bars, h.a1];
  for (let i = 0; i < cuts.length - 1; i++) {
    if (opts.skip === i) continue;
    const p = cuts[i]!;
    const q = cuts[i + 1]!;
    const c = axis === 'x' ? b.toWorld((p + q) / 2, my, at) : b.toWorld(at, my, (p + q) / 2);
    addGlass(c, axis === 'x' ? new Vector3(q - p - 0.06, h.b1 - h.b0 - 0.1, 0.03) : new Vector3(0.03, h.b1 - h.b0 - 0.1, q - p - 0.06), b.rotation);
  }
}

function windows(b: StaticBuilder, v: StaticBuilder, addGlass: AddGlass, doors: Doors): void {
  glazed(b, addGlass, 'x', -4.9, O.living, [4.4, 6.9], -1);
  glazed(b, addGlass, 'z', 10.1, O.livingSide, [], 1);
  glazed(b, addGlass, 'z', 10.1, O.kitchenSide, [6], 1);
  glazed(b, addGlass, 'z', -12.1, O.gamesSide, [6.5], -1);
  glazed(b, addGlass, 'x', 9.4, O.sink, [7], 1);
  glazed(b, addGlass, 'x', -3.9, O.sidelight, [], -1, { sill: false });
  glazed(b, addGlass, 'x', -3.9, O.hallTop, [-1.4], -1, { sill: false });
  glazed(b, addGlass, 'z', 10.5, O.bedSide, [], 1);
  glazed(b, addGlass, 'x', 2.9, O.bedBack, [], 1);
  glazed(b, addGlass, 'z', 1, O.landingSide, [], 1);
  glazed(b, addGlass, 'z', -5.2, O.terraceSlot, [], -1);
  glazed(b, addGlass, 'x', 9.4, O.musicBack, [-8.6], 1);
  glazed(b, addGlass, 'x', 9.4, O.bathBack, [], 1);

  // Glass walls with one leaf that slides across its neighbour. `leaf`: which pane; `way`: where it goes.
  const slider = (name: string, h: Hole, at: number, bars: number[], leaf: number, way: 1 | -1, inward: number, open = false) => {
    glazed(b, addGlass, 'x', at, h, bars, 1, { sill: false, skip: leaf });
    const cuts = [h.a0, ...bars, h.a1];
    const p = cuts[leaf]!;
    const q = cuts[leaf + 1]!;
    const x = (p + q) / 2;
    const w = q - p;
    const y = (h.b0 + h.b1) / 2;
    const hh = h.b1 - h.b0 - 0.12;
    const z = at + inward * 0.1;
    doors.add(b, name, [x, y, at], [w, h.b1 - h.b0, 0.14], [{
      at: [x, y, z],
      motion: { slide: [way * (w - 0.06), 0] },
      draw: (l) => {
        for (const s of [-1, 1]) {
          l.box(x + (s * (w - 0.08)) / 2, y, z, 0.08, hh, 0.05, FRAME, nc);
          l.box(x, y + (s * (hh - 0.08)) / 2, z, w - 0.08, 0.08, 0.05, FRAME, nc);
        }
        for (const s of [-1, 1]) l.box(x - way * (w / 2 - 0.05), h.b0 + 1.05, z + s * 0.05, 0.03, 0.4, 0.04, STEEL, nc);
      },
      glass: [{ c: [x, y, z], s: [w - 0.16, hh - 0.16, 0.02] }],
    }], { open, seconds: 0.8 });
    b.box((h.a0 + h.a1) / 2, h.b0 + 0.006, at, h.a1 - h.a0, 0.012, 0.3, 0x55585c, nc); // track
  };

  // Hinged ones. `hinge`: which end; `swing`: degrees.
  const inner = (name: string, axis: 'x' | 'z', at: number, h: Hole, colour: number, hinge: 0 | 1, swing: number, style: 'oak' | 'front' | 'pink' = 'oak') => {
    const w = h.a1 - h.a0;
    const a = (h.a0 + h.a1) / 2;
    const y = (h.b0 + h.b1) / 2;
    const hh = h.b1 - h.b0 - 0.05;
    const P = (al: number, off: number): [number, number] => (axis === 'x' ? [al, at + off] : [at + off, al]);
    const box = (s: StaticBuilder, al: number, yy: number, off: number, sa: number, sy: number, d: number, col: number, o: object = nc) => {
      const [x, z] = P(al, off);
      s.box(x, yy, z, axis === 'x' ? sa : d, sy, axis === 'x' ? d : sa, col, o);
    };
    // Lining and architrave.
    const lin = style === 'front' ? FRAME : 0xf2efe8;
    for (const s of [0, 1]) box(v, s ? h.a1 - 0.015 : h.a0 + 0.015, y, 0, 0.03, h.b1 - h.b0, 0.3, lin);
    box(v, a, h.b1 - 0.015, 0, w, 0.03, 0.3, lin);
    if (style !== 'front') for (const o of [-0.135, 0.135]) {
      for (const s of [0, 1]) box(v, s ? h.a1 + 0.035 : h.a0 - 0.035, y + 0.035, o, 0.07, h.b1 - h.b0 + 0.07, 0.025, lin);
      box(v, a, h.b1 + 0.035, o, w + 0.14, 0.07, 0.025, lin);
    }
    const lw = w - 0.07;
    const free = hinge ? h.a0 + 0.12 : h.a1 - 0.12;
    const [px, pz] = P(hinge ? h.a1 - 0.035 : h.a0 + 0.035, 0);
    const [cx, cz] = P(a, 0);
    doors.add(b, name, [cx, y, cz], axis === 'x' ? [w, h.b1 - h.b0, 0.12] : [0.12, h.b1 - h.b0, w], [{
      at: [px, y, pz],
      motion: { swing },
      draw: (l) => {
        box(l, a, y, 0, lw, hh, 0.045, colour);
        if (style === 'front') {
          // Vertical grooves, a long steel pull, a slot of a letterbox and the number.
          for (let k = -4; k <= 4; k++) box(l, a + k * 0.115, y, -0.026, 0.012, hh - 0.1, 0.012, 0x0e0f10);
          box(l, free, y, -0.075, 0.035, 1.5, 0.035, STEEL);
          for (const s of [-0.6, 0.6]) box(l, free, y + s, -0.045, 0.03, 0.03, 0.06, STEEL);
          box(l, a + 0.05, y - 0.15, -0.035, 0.34, 0.07, 0.02, STEEL);
          box(l, free, y, 0.05, 0.03, 0.3, 0.04, STEEL);
          const [rx, rz] = P(a + 0.05, -0.04);
          ring(l, rx, y + 0.62, rz, 0.13, 0.022, GLOW, {}, 24); // a banjo for a knocker
          box(l, a + 0.05, y + 0.86, -0.035, 0.035, 0.28, 0.02, GLOW);
        } else {
          for (const o of [-0.026, 0.026]) for (const dy of [-hh * 0.27, hh * 0.24]) box(l, a, y + dy, o, lw - 0.28, hh * 0.4, 0.01, new Color(colour).multiplyScalar(0.9).getHex());
          for (const o of [-1, 1]) {
            box(l, free, h.b0 + 1.0, o * 0.045, 0.05, 0.05, 0.04, STEEL);
            box(l, free + (hinge ? 0.05 : -0.05), h.b0 + 1.0, o * 0.07, 0.13, 0.022, 0.02, STEEL);
          }
        }
      },
    }], style === 'front' ? {} : { material: lit });
  };

  // (The order matters: it's how the room says which door it means.)
  inner('FRONT DOOR', 'x', -3.9, O.front, 0x1d1f22, 0, -95, 'front');
  garageDoor(b, doors);
  inner('DOOR', 'z', -5.2, O.garageHall, 0xe9e5dc, 0, 95);
  inner('DOOR', 'x', 3, O.garageGames, 0xe9e5dc, 0, -95);
  inner('DOOR', 'z', -3.4, O.gamesKitchen, 0xa8794a, 1, -95);
  slider('PATIO DOOR', O.kitchenBack, 9.4, [-0.35, 1.5], 1, 1, -1, true);
  slider('PATIO DOOR', O.gamesBack, 9.4, [-8.4], 1, -1, -1);
  inner('BEDROOM DOOR', 'z', 1, O.bedDoor, 0x2b2d31, 0, 95);
  inner('BATHROOM DOOR', 'x', 4.6, O.bathDoor, 0xe9e5dc, 0, -95);
  inner('MUSIC ROOM DOOR', 'z', -5.2, O.musicDoor, 0x2b2d31, 0, -95);
  slider('TERRACE DOOR', O.terraceDoor, 3, [-8.8], 1, -1, 1);
  slider('BALCONY DOOR', O.bedFront, -4.9, [4.4, 7.2], 1, -1, 1);
}

function garageDoor(b: StaticBuilder, doors: Doors): void {
  const h = O.garage;
  const w = h.a1 - h.a0;
  const x = (h.a0 + h.a1) / 2;
  const n = 5;
  const tall = (h.b1 - h.b0) / n;
  const z = -4.36;
  const leaves: Leaf[] = [];
  for (let i = 0; i < n; i++) {
    const y = h.b0 + tall * (i + 0.5);
    leaves.push({
      at: [x, y, z],
      motion: { roll: { y: y - h.b0, top: h.b1 - h.b0 + 0.28, back: 1 } },
      draw: (l) => {
        l.box(x, y, z, w - 0.03, tall - 0.012, 0.05, 0x34373c, nc);
        l.box(x, y, z - 0.03, w - 0.2, tall - 0.14, 0.02, 0x3e4248, nc);
        if (i === 3) for (let k = 0; k < 4; k++) {
          l.box(x + (k - 1.5) * 1.1, y, z - 0.035, 0.86, tall - 0.2, 0.03, 0x0d1115, nc);
          l.box(x + (k - 1.5) * 1.1, y, z - 0.045, 0.78, tall - 0.27, 0.02, 0x9fb6c4, nc);
        }
        if (i === 1) l.box(x, y, z - 0.05, 0.5, 0.03, 0.04, STEEL, nc);
      },
    });
  }
  doors.add(b, 'GARAGE', [x, (h.b0 + h.b1) / 2, z], [w, h.b1 - h.b0, 0.12], leaves, { seconds: 2.4, forCars: true });
  // Frame, tracks and the motor.
  for (const s of [-1, 1]) {
    b.box(x + s * (w / 2 + 0.05), 1.5, -4.5, 0.1, 2.6, 0.08, FRAME, nc);
    b.box(x + s * (w / 2 + 0.03), 1.5, -4.2, 0.04, 2.5, 0.06, STEEL, nc);
    b.box(x + s * (w / 2 + 0.03), 3.03, -2.6, 0.04, 0.06, 2.8, STEEL, nc);
  }
  b.box(x, 2.8, -4.5, w + 0.2, 0.1, 0.08, FRAME, nc);
  b.box(x, 3.2, -1.2, 0.35, 0.2, 0.5, 0xc7cace, nc);
  b.box(x, 3.18, -2.8, 0.06, 0.05, 3, STEEL, nc);
}

function stairs(b: StaticBuilder, v: StaticBuilder): void {
  const { x0, x1, z0, z1 } = STAIRS;
  const n = 17;
  const rise = (F1 - G0) / n;
  const run = (z1 - z0) / (n - 1);
  const x = (x0 + x1) / 2;
  const w = x1 - x0;
  for (let i = 0; i < n - 1; i++) {
    const y = G0 + rise * (i + 1);
    const z = z0 + run * (i + 0.5);
    v.box(x, y - 0.03, z - 0.01, w, 0.06, run + 0.04, i % 2 ? 0xb98652 : 0xb27f4c, { collide: false, jitter: 0.05 });
    v.box(x, y - rise / 2 - 0.03, z - run / 2 + 0.02, w - 0.04, rise - 0.06, 0.03, 0xf0ede6, nc);
  }
  // What you walk on is one smooth slope through the front of the treads: no step to catch on.
  const len = Math.hypot(run * n, F1 - G0);
  const deg = (Math.atan2(F1 - G0, run * n) * 180) / Math.PI;
  const thick = 0.3;
  const my = (G0 + F1) / 2;
  const mz = z0 - run / 2 + (run * n) / 2;
  const a = (deg * Math.PI) / 180;
  b.collider(x, my - (thick / 2) * Math.cos(a), mz + (thick / 2) * Math.sin(a), w, thick, len, { pitchDeg: -deg });
  // Closed in underneath, with a cupboard door.
  const sill = (z: number) => G0 + ((z - z0) / (z1 - z0)) * (F1 - G0) - 0.12;
  for (let z = z0 + 0.35; z < z1; z += 0.3) {
    const top = sill(z);
    v.box(x1 - 0.02, (G0 + top) / 2, z, 0.04, Math.max(0.02, top - G0), 0.3, 0xf0ede6, nc);
  }
  b.collider(x, (G0 + 1.6) / 2, (z0 + 1.7 + z1) / 2, w, 1.6 - G0, z1 - z0 - 1.7);
  b.collider(x, 1.6, (z0 + 3 + z1) / 2, w, 2.0, z1 - z0 - 3);
  v.box(x1 + 0.005, 1.35, 1.9, 0.012, 1.8, 0.75, 0xe0dcd2, nc);
  v.box(x1 + 0.02, 1.35, 1.62, 0.03, 0.12, 0.03, STEEL, nc);
  // String, and a glass balustrade with an oak rail up the open side and round the landing.
  v.box(x1 + 0.005, my - 0.05, mz, 0.05, 0.24, len, 0xf0ede6, { collide: false, pitchDeg: -deg });
  v.box(x1 + 0.0, my + 0.98, mz, 0.07, 0.05, len, 0x9c6637, { collide: false, pitchDeg: -deg });
  for (let i = 0; i < n; i += 2) {
    const z = z0 + run * (i + 0.5);
    const y = G0 + rise * (i + 1);
    v.box(x1, y + 0.45, z, 0.03, 0.95, 0.03, FRAME, nc);
    if (i < n - 1) v.box(x1, y + 0.45, z + run * 0.7, 0.014, 0.95, 0.014, STEEL, nc);
  }
  b.collider(x1 + 0.01, my + 0.5, mz + 0.1, 0.05, 1, len - 0.4, { pitchDeg: -deg, seeThrough: true });
  const rail = (ax: number, az: number, bx: number, bz: number) => {
    const L = Math.hypot(bx - ax, bz - az);
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    const [cx, cz] = [(ax + bx) / 2, (az + bz) / 2];
    v.box(cx, F1 + 1.02, cz, alongX ? L : 0.07, 0.05, alongX ? 0.07 : L, 0x9c6637, nc);
    v.box(cx, F1 + 0.08, cz, alongX ? L : 0.03, 0.03, alongX ? 0.03 : L, FRAME, nc);
    const k = Math.round(L / 0.14);
    for (let i = 0; i <= k; i++) v.box(ax + ((bx - ax) * i) / k, F1 + 0.52, az + ((bz - az) * i) / k, i % 7 ? 0.014 : 0.035, 1, i % 7 ? 0.014 : 0.035, i % 7 ? STEEL : FRAME, nc);
    b.collider(cx, F1 + 0.52, cz, alongX ? L : 0.06, 1.04, alongX ? 0.06 : L, { seeThrough: true });
  };
  rail(-3.76, -1.55, 0.88, -1.55);
  rail(-3.76, -1.55, -3.76, 2.8);
}

function linings(v: StaticBuilder): void {
  const W = 0xf1ece2;
  const cei = 0xfbf9f4;
  // Hall, right up the stair tower.
  room(v, { x: [-5.1, 0.9], y: [G0, C0], z: [-3.775, 2.9], floor: 0x5d6066, tiles: 0.75, tileB: 0x666a70, ceiling: cei, walls: [W, W, W, 0x2f3238], holes: [[O.front, O.sidelight, O.hallTop], [O.hallKitchen], [O.garageHall], [O.hallLiving]], ceilingHoles: VOIDS });
  room(v, { x: [-5.1, 0.9], y: [F1, 7.65], z: [-3.775, 4.5], floor: 0xb58350, boards: 0.2, ceiling: cei, walls: [W, 0x2f3238, W, W], holes: [[O.hallTop], [O.bathDoor], [O.terraceSlot, O.musicDoor], [O.bedDoor, O.landingSide]], floorHoles: VOIDS });
  // The edge of the upstairs floor.
  v.box(-1.4, 3.6, -1.61, 4.7, 0.4, 0.02, 0xf2efe8, nc);
  v.box(-3.81, 3.6, 0.64, 0.02, 0.4, 4.5, 0xf2efe8, nc);
  for (const [x, z, sx, sz] of [[-2.1, -3.77, 6, 0.02], [-5.09, -1.5, 0.02, 4.6], [0.89, -2.7, 0.02, 2.2]] as const) v.box(x, 3.6, z, sx, 0.42, sz, W, nc);
  // The open archways between rooms, lined in oak.
  const arch = (axis: 'x' | 'z', at: number, h: Hole) => {
    const bar = (a: number, y: number, sa: number, sy: number) => (axis === 'x' ? v.box(a, y, at, sa, sy, 0.27, 0x9c6637, nc) : v.box(at, y, a, 0.27, sy, sa, 0x9c6637, nc));
    bar(h.a0 + 0.02, (h.b0 + h.b1) / 2, 0.04, h.b1 - h.b0);
    bar(h.a1 - 0.02, (h.b0 + h.b1) / 2, 0.04, h.b1 - h.b0);
    bar((h.a0 + h.a1) / 2, h.b1 - 0.02, h.a1 - h.a0, 0.04);
    bar((h.a0 + h.a1) / 2, h.b0 + 0.004, h.a1 - h.a0, 0.02);
  };
  arch('z', 1, O.hallLiving);
  arch('x', 3, O.hallKitchen);
  arch('x', 3, O.livingKitchen);
  // Living room: warm greys with one dark wall behind the telly.
  room(v, { x: [1.1, 9.975], y: [G0, C0], z: [-4.775, 2.9], floor: 0xa9784a, boards: 0.2, ceiling: cei, walls: [0xe2dcd0, 0xe2dcd0, 0xe2dcd0, 0x34383f], holes: [[O.living], [O.livingKitchen], [O.hallLiving], [O.livingSide]] });
  // Kitchen: white and sage, pale stone tiles.
  room(v, { x: [-3.3, 9.975], y: [G0, C0], z: [3.1, 9.275], floor: 0xc9c4b8, tiles: 0.8, ceiling: cei, walls: [0xf3f1ea, 0xf3f1ea, 0xf3f1ea, 0x8fa088], holes: [[O.hallKitchen, O.livingKitchen], [O.kitchenBack, O.sink], [O.gamesKitchen], [O.kitchenSide]] });
  // Games room: deep teal, dark boards.
  room(v, { x: [-11.975, -3.5], y: [G0, C0], z: [3.1, 9.275], floor: 0x4a3a2e, boards: 0.18, ceiling: 0x23262b, walls: [0x1d4a52, 0x1d4a52, 0x173c43, 0x1d4a52], holes: [[O.garageGames], [O.gamesBack], [O.gamesSide], [O.gamesKitchen]], skirting: 0x15181b });
  // Garage: clean white with a pink stripe, glossy grey floor.
  room(v, { x: [-11.975, -5.3], y: [GARAGE, C0], z: [-4.275, 2.9], floor: 0x7e8388, tiles: 0.84, tileB: 0x6c7176, ceiling: 0xf4f4f2, walls: [0xeeeeea, 0xeeeeea, 0xeeeeea, 0xeeeeea], holes: [[O.garage], [O.garageGames], [], [O.garageHall]], skirting: 0x2a2c30 });
  v.box(-8.1, 0.33, 2.6, 0.95, 0.14, 0.55, 0x3a3c40, nc); // step up into the house
  // Bedroom: midnight blue behind the bed.
  room(v, { x: [1.1, 10.375], y: [F1, 6.65], z: [-4.775, 2.775], floor: 0x8a6a4c, boards: 0.2, ceiling: cei, walls: [0xe6e0d8, 0xe6e0d8, 0xe6e0d8, 0x232a45], holes: [[O.bedFront], [O.bedBack], [O.bedDoor], [O.bedSide]] });
  // Music room: plum walls, dark ceiling.
  room(v, { x: [-11.975, -5.3], y: [F1, 6.65], z: [3.125, 9.275], floor: 0x6b4a34, boards: 0.18, ceiling: 0x201a24, walls: [0x4a2850, 0x4a2850, 0x3a2040, 0x4a2850], holes: [[O.terraceDoor], [O.musicBack], [], [O.musicDoor]], skirting: 0x1a141c });
  // Bathroom: big pale tiles, one wall of green ones.
  room(v, { x: [-5.1, 0.825], y: [F1, 6.65], z: [4.7, 9.275], floor: 0x3d4146, tiles: 0.6, ceiling: cei, walls: [0xe9e7e1, 0xe9e7e1, 0x2f5d50, 0xe9e7e1], holes: [[O.bathDoor], [O.bathBack], [], []] });
  for (let y = F1 + 0.3; y < 6.6; y += 0.3) v.box(-5.075, y, 6.99, 0.01, 0.012, 4.55, 0x9cc0b0, nc);
  for (let z = 4.85; z < 9.2; z += 0.3) v.box(-5.075, 5.2, z, 0.01, 2.85, 0.012, 0x9cc0b0, nc);
}

function outside(b: StaticBuilder, glow: StaticBuilder, doors: Doors, pics: Pictures): void {
  void doors;
  // Porch: two wide steps, a floating timber canopy with a line of light round it.
  b.box(-1.0, 0.2, -4.9, 3.0, 0.4, 1.9, 0x9b978e);
  b.box(-1.0, 0.16, -6.02, 3.4, 0.32, 0.42, 0x9b978e);
  for (const x of [-1.75, -1.0, -0.25]) b.box(x, 0.405, -4.9, 0.72, 0.012, 1.84, 0xb5b0a5, { collide: false, jitter: 0.05 });
  b.box(-0.75, 0.415, -4.35, 0.9, 0.02, 0.5, 0x2a2622, nc); // mat
  b.box(-0.85, 3.12, -5.0, 3.6, 0.16, 2.0, FRAME, nc);
  for (let x = -2.55; x < 0.95; x += 0.2) b.box(x, 3.03, -5.0, 0.15, 0.02, 1.9, TIMBER[Math.round((x + 9) * 5) % 4]!, { collide: false, jitter: 0.08 });
  glow.box(-0.85, 3.12, -6.015, 3.6, 0.04, 0.02, GLOW, nc);
  // The number.
  const num = pics.draw(128, 128, (g, w, h) => {
    g.fillStyle = '#17181a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2efe8';
    g.font = 'bold 84px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('13', w / 2, h / 2 + 6);
  });
  pics.hang(b, num, 0.78, 1.95, -4.09, 0.3, 0.3, 180);

  // A big neon banjo on the timber, left of the tall window.
  const bx = -4.25;
  const z = -4.14;
  for (const r of [0.42, 0.33]) ring(glow, bx, 4.5, z, r, 0.022, GLOW, {}, 36);
  for (const dx of [-0.055, 0.055]) glow.box(bx + dx, 5.72, z, 0.03, 1.62, 0.03, GLOW, nc);
  for (let k = 0; k < 6; k++) glow.box(bx, 5.1 + k * 0.24, z, 0.1, 0.02, 0.025, GLOW, nc);
  for (const s of [-1, 1]) glow.box(bx + s * 0.1, 6.62, z, 0.03, 0.26, 0.03, GLOW, { collide: false, rollDeg: -s * 12 });
  glow.box(bx, 6.76, z, 0.28, 0.03, 0.03, GLOW, nc);
  for (const s of [-1, 0, 1]) glow.box(bx + s * 0.05, 4.5, z, 0.012, 0.5, 0.02, GLOW, nc);
  b.box(bx, 5.5, -4.09, 0.06, 2.9, 0.03, FRAME, nc);

  // The roof sign's frame.
  for (const x of [2.6, 5.8, 9]) {
    b.box(x, 7.3, -5.6, 0.1, 0.6, 0.1, FRAME);
    b.box(x, 7.4, -4.9, 0.06, 0.06, 1.5, FRAME, { collide: false, pitchDeg: 22 });
  }
  b.box(5.8, 8.05, -5.6, 7.6, 1.5, 0.18, 0x17181c);

  // Balcony: glass front between slim posts, and a light under the lip.
  const glassRail = (x0: number, z0: number, x1: number, z1: number) => {
    const L = Math.hypot(x1 - x0, z1 - z0);
    const ax = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    b.box(cx, F1 + 1.06, cz, ax ? L : 0.06, 0.05, ax ? 0.06 : L, FRAME, nc);
    b.box(cx, F1 + 0.06, cz, ax ? L : 0.05, 0.05, ax ? 0.05 : L, FRAME, nc);
    const n = Math.max(1, Math.round(L / 1.35));
    for (let i = 0; i <= n; i++) b.box(x0 + ((x1 - x0) * i) / n, F1 + 0.53, z0 + ((z1 - z0) * i) / n, 0.05, 1.06, 0.05, FRAME, nc);
    const steps = Math.round(L / 0.13);
    for (let i = 0; i < steps; i++) b.box(x0 + ((x1 - x0) * (i + 0.5)) / steps, F1 + 0.56, z0 + ((z1 - z0) * (i + 0.5)) / steps, 0.014, 0.96, 0.014, 0x3a3d42, nc);
    b.collider(cx, F1 + 0.54, cz, ax ? L : 0.07, 1.08, ax ? 0.07 : L, { seeThrough: true });
  };
  glassRail(1.12, -6.5, 10.36, -6.5);
  glow.box(5.8, C0 + 0.05, -6.615, 9.5, 0.035, 0.02, GLOW, nc);
  for (let x = 1.25; x < 10.3; x += 0.2) b.box(x, F1 + 0.012, -5.75, 0.17, 0.024, 1.55, DECK, { collide: false, jitter: 0.12 });
  // Two chairs and a table out there.
  for (const [x, yaw] of [[8.3, -18], [9.6, 18]] as const) lounger(b, x, F1 + 0.024, -5.65, yaw);
  cone(b, 8.95, F1 + 0.02, -5.95, 0.16, 0.2, 0.42, FRAME, 14);
  cone(b, 2.0, F1 + 0.02, -5.4, 0.16, 0.23, 0.42, 0xe9e5dc, 14);
  shrub(b, 2.0, F1 + 0.75, -5.4, 0.36, 0x5d8a48, 1.1);

  // Roof terrace over the garage: decking, rails, a corner sofa, a fire bowl and planters.
  for (let x = -12.05; x < -5.35; x += 0.2) b.box(x, F1 + 0.012, -0.72, 0.17, 0.024, 7.15, DECK, { collide: false, jitter: 0.12 });
  glassRail(-12.12, -4.42, -5.3, -4.42);
  glassRail(-12.12, -4.42, -12.12, 2.85);
  const cush = 0x5b6068;
  b.box(-10.9, F1 + 0.18, -3.6, 2.3, 0.3, 0.85, 0x4a3626);
  b.box(-11.55, F1 + 0.18, -2.1, 0.95, 0.3, 2.2, 0x4a3626);
  for (const x of [-11.5, -10.75, -10.0]) soft(b, x, F1 + 0.42, -3.55, 0.72, 0.2, 0.78, cush);
  for (const z2 of [-2.7, -1.95, -1.3]) soft(b, -11.5, F1 + 0.42, z2, 0.8, 0.2, 0.66, cush);
  soft(b, -10.8, F1 + 0.66, -3.98, 2.3, 0.45, 0.2, cush);
  soft(b, -11.97, F1 + 0.66, -2.35, 0.2, 0.45, 2.7, cush);
  for (const [x, z2, c2] of [[-10.2, -3.8, PINK], [-11.8, -1.5, 0xf2c230], [-11.4, -3.75, 0xe9e5dc]] as const) soft(b, x, F1 + 0.65, z2, 0.4, 0.38, 0.14, c2, 0.06, { yaw: 12, pitch: 14 });
  cone(b, -9.9, F1 + 0.02, -2.0, 0.28, 0.5, 0.34, 0x3a3c40, 20);
  b.collider(-9.9, F1 + 0.18, -2.0, 0.8, 0.36, 0.8);
  for (let k = 0; k < 9; k++) ball(b, -9.9 + Math.cos(k * 2.4) * 0.05 * k, F1 + 0.37, -2.0 + Math.sin(k * 2.4) * 0.05 * k, 0.08, 0x2a2624, 0.8);
  for (const [x, z2] of [[-5.75, -4.0], [-5.75, 2.3], [-11.7, 2.35]] as const) {
    b.box(x, F1 + 0.26, z2, 0.55, 0.52, 0.55, CHARCOAL);
    shrub(b, x, F1 + 0.82, z2, 0.4, 0x5d8a48);
  }
  // An outside light, vents, gutters, downpipes, a satellite dish, solar panels, roof lights.
  for (const [x, z2, y1, y0] of [[-12.28, 9.2, 6.9, 0.1], [10.28, 9.2, 3.6, 0.1], [1.15, 9.56, 6.8, 3.85], [10.28, 2.7, 3.5, 0.1]] as const) {
    b.cylinder(x, y0, z2, 0.045, y1 - y0, FRAME, nc);
    for (let y = y0 + 0.8; y < y1; y += 1.6) b.box(x, y, z2, 0.12, 0.04, 0.12, FRAME, nc);
  }
  for (const [x, y, z2] of [[10.24, 2.95, 8.4], [10.24, 0.9, 3.4], [-12.24, 0.75, 3.9], [-12.24, 2.9, 0.4]] as const) {
    b.box(x, y, z2, 0.04, 0.24, 0.24, 0xc7cace, nc);
    for (let k = -2; k <= 2; k++) b.box(x + Math.sign(x) * 0.02, y + k * 0.04, z2, 0.02, 0.018, 0.2, 0x7d8288, nc);
  }
  b.box(-2.1, 8.02, 2.6, 0.7, 0.18, 0.7, 0xb8bcc0, nc);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) {
    const [x, z2] = [-10.8 + i * 1.25, 5.6 + k * 1.95];
    b.box(x, 7.32, z2, 1.12, 0.05, 1.75, 0x10203c, { collide: false, pitchDeg: 12 });
    for (const dx of [-0.28, 0, 0.28]) b.box(x + dx, 7.347, z2, 0.01, 0.004, 1.7, 0x8ea2b8, { collide: false, pitchDeg: 12 });
    b.box(x, 7.12, z2, 0.9, 0.1, 0.05, STEEL, nc);
    b.box(x, 7.28, z2 - 0.7, 0.9, 0.4, 0.04, STEEL, nc);
  }
  // The kitchen's green roof with two roof lights.
  b.box(5.7, F1 + 0.12, 9.42, 9.4, 0.24, 0.2, RENDER);
  b.box(10.12, F1 + 0.12, 6.3, 0.2, 0.24, 6.5, RENDER);
  trimLow(b);
  const r = mulberry32(5);
  b.box(5.55, F1 + 0.05, 6.2, 8.8, 0.1, 6.1, 0x5e7a3e, nc);
  for (let i = 0; i < 90; i++) {
    const [x, z2] = [1.6 + r() * 8, 3.6 + r() * 5.4];
    if (Math.abs(z2 - 6.2) < 1 && (Math.abs(x - 3.6) < 1.2 || Math.abs(x - 7.4) < 1.2)) continue;
    ballish(b, x, F1 + 0.12, z2, 0.1 + r() * 0.12, [0x7a9a4a, 0x90a850, 0xb0644a, 0x6a8a44][i % 4]!);
  }
  for (const x of [3.6, 7.4]) {
    b.box(x, F1 + 0.18, 6.2, 1.8, 0.34, 1.2, FRAME, nc);
    b.box(x, F1 + 0.36, 6.2, 1.66, 0.02, 1.06, 0xa8c4d4, nc);
  }
  b.box(-9.4, F1 + 2.62, 2.8, 5.6, 0.1, 0.9, FRAME); // canopy over the terrace door
}

const trimLow = (b: StaticBuilder) => {
  b.box(5.7, F1 + 0.26, 9.42, 9.5, 0.05, 0.28, FRAME, nc);
  b.box(10.12, F1 + 0.26, 6.3, 0.28, 0.05, 6.6, FRAME, nc);
};
const ballish = (b: StaticBuilder, x: number, y: number, z: number, r: number, c: number) => shrub(b, x, y, z, r, c, 0.5);

/** A low outdoor chair. */
function lounger(b: StaticBuilder, x: number, y: number, z: number, yaw: number): void {
  b.pushFrame(x, y, z, yaw);
  for (const s of [-1, 1]) {
    b.box(s * 0.33, 0.24, 0, 0.05, 0.48, 0.66, 0x4a3626, nc);
    b.box(s * 0.33, 0.5, 0, 0.09, 0.03, 0.7, 0x9c6637, nc);
  }
  soft(b, 0, 0.32, -0.02, 0.6, 0.16, 0.62, 0xd8d3c6);
  soft(b, 0, 0.58, 0.28, 0.6, 0.5, 0.14, 0xd8d3c6, 0.06, { pitch: -14 });
  b.collider(0, 0.3, 0.05, 0.7, 0.6, 0.7);
  b.popFrame();
}

// ---- The garden ----

function backGarden(b: StaticBuilder, glow: StaticBuilder, decor: Object3D[]): void {
  // Patio: big pale slabs over the full width, with steps down to the lawn.
  const [x0, x1, z0, z1] = [-12.6, 10.4, 12.5, 21.2];
  b.slab(x0, x1, z0, z1, PATIO, 0.35, 0x77736b);
  const [nx, nz] = [19, 7];
  const [w, d] = [(x1 - x0) / nx, (z1 - z0) / nz];
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) b.box(x0 + (i + 0.5) * w, PATIO + 0.005, z0 + (k + 0.5) * d, w - 0.02, 0.012, d - 0.02, 0xbdb8ac, { collide: false, jitter: 0.07 });

  // The pool: a banjo from the air. A round body and a long neck to swim down, raised, with a pale coping.
  const cx = -8.9;
  const cz = 17;
  const R = 2.75;
  const neck = { x1: 1.4, half: 0.85 };
  const top = PATIO + 0.62;
  const tile = 0x2b8a9c;
  const segs = 28;
  const wide = Math.asin(neck.half / R);
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < wide + 0.06) continue; // where the neck joins
    const len = 2 * Math.PI * (R + 0.15) / segs + 0.05;
    const x = cx + Math.cos(a) * (R + 0.15);
    const z = cz + Math.sin(a) * (R + 0.15);
    const yaw = 90 - (a * 180) / Math.PI;
    b.box(x, (PATIO + top) / 2, z, len, top - PATIO, 0.3, 0x3a3d42, { yawDeg: yaw });
    b.box(x, top + 0.03, z, len + 0.04, 0.06, 0.42, 0xd6d1c5, { yawDeg: yaw, collide: false });
    b.box(cx + Math.cos(a) * (R - 0.01), (PATIO + top) / 2, cz + Math.sin(a) * (R - 0.01), len, top - PATIO, 0.03, tile, { yawDeg: yaw, collide: false, jitter: 0.1 });
    glow.box(cx + Math.cos(a) * (R + 0.37), top - 0.03, cz + Math.sin(a) * (R + 0.37), len + 0.09, 0.03, 0.02, GLOW, { yawDeg: yaw, collide: false });
  }
  const nx0 = cx + R * Math.cos(wide) - 0.05;
  const nl = neck.x1 - nx0;
  const nm = (neck.x1 + nx0) / 2;
  for (const s of [-1, 1]) {
    const z = cz + s * (neck.half + 0.15);
    b.box(nm, (PATIO + top) / 2, z, nl, top - PATIO, 0.3, 0x3a3d42);
    b.box(nm + 0.05, top + 0.03, z, nl + 0.1, 0.06, 0.42, 0xd6d1c5, nc);
    b.box(nm, (PATIO + top) / 2, cz + s * (neck.half - 0.01), nl, top - PATIO, 0.03, tile, nc);
    glow.box(nm + 0.1, top - 0.03, z + s * 0.17, nl, 0.03, 0.02, GLOW, nc);
  }
  // The head of the banjo: a wider end with tuning pegs (they're the lights), and steps in.
  b.box(neck.x1 + 0.3, (PATIO + top) / 2, cz, 0.6, top - PATIO, 2.5, 0x3a3d42);
  b.box(neck.x1 + 0.3, top + 0.03, cz, 0.72, 0.06, 2.62, 0xd6d1c5, nc);
  for (const s of [-1, 1]) for (const dx of [0.12, 0.48]) {
    cone(b, neck.x1 + dx, top + 0.06, cz + s * 1.0, 0.05, 0.05, 0.2, STEEL, 10);
    ball(glow, neck.x1 + dx, top + 0.34, cz + s * 1.0, 0.1, GLOW);
  }
  b.box(neck.x1 + 0.8, PATIO + 0.16, cz, 0.42, 0.32, 1.6, 0xa8a398);
  b.box(neck.x1 - 0.2, PATIO + 0.17, cz, 0.42, 0.34, 1.68, tile);
  // The floor, tiled, with frets across the neck.
  put(b, new CircleGeometry(R, 28).rotateX(-Math.PI / 2), cx, PATIO + 0.02, cz, 0x3aa0b2);
  b.box(nm, PATIO + 0.014, cz, nl, 0.02, neck.half * 2, 0x3aa0b2, nc);
  for (let k = 0; k < 8; k++) b.box(nx0 + 0.6 + k * 0.8 * (1 - k * 0.025), PATIO + 0.026, cz, 0.06, 0.012, neck.half * 2, 0xe6f4f4, nc);
  put(b, new CircleGeometry(0.55, 20).rotateX(-Math.PI / 2), cx, PATIO + 0.026, cz, 0xe6f4f4);
  // Water: one surface.
  const water = mergeGeometries([
    new CircleGeometry(R - 0.02, 36).rotateX(-Math.PI / 2).translate(cx, 0, cz),
    new PlaneGeometry(nl, neck.half * 2 - 0.04).rotateX(-Math.PI / 2).translate(nm, 0.001, cz),
    new CircleGeometry(0.86, 24).rotateX(-Math.PI / 2).translate(-11.2, 0.27, 13.8),
  ])!;
  const wp = water.getAttribute('position');
  const wu = water.getAttribute('uv');
  for (let i = 0; i < wp.count; i++) wu.setXY(i, wp.getX(i) / 2.6, wp.getZ(i) / 2.6);
  poolWater.map = ripples();
  const surface = new Mesh(water, poolWater);
  surface.position.copy(b.toWorld(0, top - 0.12, 0));
  surface.quaternion.copy(b.rotation);
  surface.renderOrder = 1;
  decor.push(surface);
  // At night the lit water throws a glow up round it.
  const halo = new Mesh(new PlaneGeometry(13.5, 9).rotateX(-Math.PI / 2), poolHalo);
  poolHalo.map = glowSpot();
  poolHalo.color.set(0x1c7f90);
  halo.position.copy(b.toWorld(-5.6, top + 0.09, cz));
  halo.quaternion.copy(b.rotation);
  halo.renderOrder = 3;
  decor.push(halo);
  // An inflatable ring and a ladder.
  ring(b, cx - 0.9, top - 0.06, cz + 1.1, 0.42, 0.14, PINK, { pitch: 90 });
  for (const s of [-1, 1]) {
    b.cylinder(cx + s * 0.25, PATIO, cz - R + 0.1, 0.022, 1.25, 0xd0d4d8, nc);
    ring(b, cx + s * 0.25, PATIO + 1.22, cz - R - 0.08, 0.18, 0.022, 0xd0d4d8, { yaw: 90 }, 16);
  }

  // Hot tub in a cedar barrel, with steps up.
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    b.box(-11.2 + Math.cos(a) * 0.98, PATIO + 0.44, 13.8 + Math.sin(a) * 0.98, 0.27, 0.88, 0.1, TIMBER[i % 4]!, { yawDeg: 90 - (a * 180) / Math.PI, collide: false, jitter: 0.08 });
  }
  b.collider(-11.2, PATIO + 0.35, 13.8, 1.7, 0.7, 1.7);
  ring(b, -11.2, PATIO + 0.88, 13.8, 0.98, 0.07, 0x5b4030, { pitch: 90 }, 30);
  for (const y of [0.3, 0.65]) ring(b, -11.2, PATIO + y, 13.8, 1.03, 0.015, STEEL, { pitch: 90 }, 30);
  b.box(-9.95, PATIO + 0.12, 13.8, 0.4, 0.24, 0.9, 0x7a5636);
  b.box(-10.2, PATIO + 0.28, 13.8, 0.35, 0.56, 0.9, 0x7a5636);

  // Sun loungers beside the neck.
  for (const x of [-3.4, -1.9, -0.4]) {
    b.pushFrame(x, PATIO, 19.7, 0);
    b.box(0, 0.3, 0, 0.66, 0.05, 1.9, 0x4a3626);
    for (const lx of [-0.28, 0.28]) for (const lz of [-0.8, 0.8]) b.box(lx, 0.14, lz, 0.05, 0.28, 0.05, 0x4a3626, nc);
    soft(b, 0, 0.38, -0.28, 0.6, 0.11, 1.3, 0xf1eee6, 0.05);
    soft(b, 0, 0.6, 0.62, 0.6, 0.11, 0.72, 0xf1eee6, 0.05, { pitch: -38 });
    soft(b, 0, 0.47, -0.55, 0.5, 0.04, 0.6, x === -1.9 ? PINK : 0x2b8a9c, 0.02);
    b.popFrame();
  }

  // Outdoor kitchen and dining under a timber pergola at the kitchen doors.
  const [px0, px1, pz0, pz1] = [3.4, 10.1, 13.1, 17.3];
  for (const x of [px0, px1]) for (const z of [pz0, pz1]) b.box(x, 1.55, z, 0.14, 2.5, 0.14, FRAME);
  for (const z of [pz0, pz1]) b.box((px0 + px1) / 2, 2.85, z, px1 - px0 + 0.4, 0.18, 0.12, FRAME, nc);
  for (let x = px0 - 0.1; x <= px1 + 0.2; x += 0.42) b.box(x, 2.99, (pz0 + pz1) / 2, 0.07, 0.14, pz1 - pz0 + 0.7, TIMBER[Math.round(x * 3 + 90) % 4]!, { collide: false, jitter: 0.08 });
  b.box(6.2, PATIO + 0.72, 15.1, 2.6, 0.07, 1.0, 0x9c6637);
  b.collider(6.2, PATIO + 0.36, 15.1, 2.4, 0.7, 0.8);
  for (const lx of [-1.15, 1.15]) for (const lz of [-0.4, 0.4]) b.box(6.2 + lx, PATIO + 0.35, 15.1 + lz, 0.07, 0.7, 0.07, FRAME, nc);
  for (const [x, z, yaw] of [[5.4, 14.3, 180], [6.2, 14.3, 176], [7.0, 14.3, 184], [5.4, 15.9, 0], [6.2, 15.95, 6], [7.0, 15.9, -4]] as const) {
    b.pushFrame(x, PATIO, z, yaw);
    soft(b, 0, 0.45, 0, 0.46, 0.07, 0.46, 0x3c4046, 0.03);
    soft(b, 0, 0.75, 0.21, 0.44, 0.5, 0.05, 0x3c4046, 0.03, { pitch: -8 });
    for (const lx of [-0.19, 0.19]) for (const lz of [-0.19, 0.19]) b.box(lx, 0.21, lz, 0.03, 0.42, 0.03, FRAME, nc);
    b.popFrame();
  }
  for (const [x, z] of [[5.6, 14.85], [6.8, 15.35], [6.2, 14.9]] as const) cone(b, x, PATIO + 0.755, z, 0.035, 0.04, 0.12, 0xdfe8ec, 10);
  cone(b, 6.2, PATIO + 0.755, 15.15, 0.09, 0.12, 0.16, 0xe9e5dc, 14);
  shrub(b, 6.2, PATIO + 1.02, 15.15, 0.16, 0xd86aa8, 0.8);
  // BBQ: stone counter, a steel six-burner with its lid up, a sink, a fridge below.
  b.box(9.45, PATIO + 0.44, 15.2, 0.75, 0.88, 3.4, 0x3a3d42);
  b.box(9.45, PATIO + 0.91, 15.2, 0.85, 0.06, 3.5, 0xd6d1c5, nc);
  soft(b, 9.42, PATIO + 1.02, 15.3, 0.66, 0.18, 1.2, 0xb8bcc2, 0.03);
  soft(b, 9.72, PATIO + 1.34, 15.3, 0.12, 0.6, 1.2, 0xc7cbd0, 0.04, { roll: -14 });
  b.box(9.38, PATIO + 1.115, 15.3, 0.5, 0.012, 1.05, 0x1c1d1f, nc);
  for (let k = 0; k < 9; k++) b.box(9.38, PATIO + 1.125, 14.83 + k * 0.118, 0.48, 0.01, 0.02, 0x6a6e74, nc);
  for (const [x, z, c2] of [[9.3, 15.0, 0x6a3420], [9.45, 15.2, 0x7a4026], [9.3, 15.5, 0x9a4a2a], [9.5, 15.6, 0x9a4a2a]] as const) soft(b, x, PATIO + 1.15, z, 0.13, 0.04, 0.12, c2, 0.02);
  for (let k = 0; k < 5; k++) cone(b, 9.08, PATIO + 1.0, 14.86 + k * 0.22, 0.03, 0.03, 0.03, 0x17181a, 8, { roll: 90 });
  b.box(9.06, PATIO + 0.44, 16.4, 0.03, 0.74, 0.7, 0x9aa0a8, nc);
  b.box(9.03, PATIO + 0.7, 16.14, 0.03, 0.4, 0.03, STEEL, nc);
  b.box(9.45, PATIO + 0.946, 14.0, 0.4, 0.012, 0.45, 0x6a6e74, nc);
  cone(b, 9.7, PATIO + 0.94, 14.0, 0.015, 0.015, 0.28, 0xd0d4d8, 8);
  // Patio heater and speakers.
  b.cylinder(4.2, PATIO, 13.6, 0.24, 0.5, 0x3a3d42);
  b.cylinder(4.2, PATIO + 0.5, 13.6, 0.03, 1.5, STEEL, nc);
  cone(b, 4.2, PATIO + 2.0, 13.6, 0.42, 0.08, 0.16, 0xb8bcc2, 18);

  // Lawn beside the patio, ringed by hedges, borders and trees; a fire pit where the smokers stand.
  hedge(b, -14.0, -0.1, 12.6, 0.7, 1.5, 21.5, 0x35602a);
  hedge(b, 17.6, -0.1, 14.8, 0.7, 1.5, 17.4, 0x35602a);
  hedge(b, 14.6, -0.1, 6.2, 5.6, 1.3, 0.6, 0x35602a);
  b.box(SMOKERS_CORNER.x, 0.06, SMOKERS_CORNER.z, 3.6, 0.12, 3.6, 0xa9a397, { jitter: 0.04, yawDeg: 45 });
  b.cylinder(SMOKERS_CORNER.x, 0, SMOKERS_CORNER.z, 0.12, 1.0, 0x5b6168);
  cone(b, SMOKERS_CORNER.x, 1, SMOKERS_CORNER.z, 0.16, 0.16, 0.05, 0x3a3d42, 14);
  const border = (x: number, z: number, sx: number, sz: number, seed: number) => {
    const r = mulberry32(seed);
    b.box(x, 0.1, z, sx, 0.2, sz, 0x3b2c20, nc);
    const n = Math.round(Math.max(sx, sz) * 2.2);
    for (let i = 0; i < n; i++) {
      const [px, pz] = [x + (r() - 0.5) * (sx - 0.3), z + (r() - 0.5) * (sz - 0.3)];
      const k = i % 4;
      if (k === 0) tuft(b, px, 0.18, pz, 0.7 + r() * 0.4, 0xb8b47c, seed * 50 + i);
      else {
        const s = 0.18 + r() * 0.16;
        shrub(b, px, 0.2 + s * 0.6, pz, s, 0x5a8a48);
        if (k > 1) for (let f = 0; f < 4; f++) ball(b, px + (r() - 0.5) * s * 1.5, 0.2 + s * 1.25, pz + (r() - 0.5) * s * 1.5, 0.05, [0xe86ab0, 0xf2f2f2, 0xf2c230][k - 1] ?? 0xe86ab0);
      }
    }
  };
  border(16.6, 14.5, 1.0, 12, 21);
  border(14.6, 7.0, 4.6, 0.9, 22);
  border(-13.2, 17, 0.9, 11, 23);
  tree(b, 15.6, 0, 9.0, 4.4, 0x6f9448, 31);
  tree(b, 14.8, 0, 19.6, 5.0, 0x5d8a3e, 32);
  tree(b, 11.9, 0, 22.4, 3.8, 0xd890a8, 33);
  // Stepping stones across the lawn to the greenhouse and the smokers.
  for (let i = 0; i < 5; i++) b.box(6.2 + i * 0.12, 0.05, 21.9 + i * 0.95, 0.85, 0.1, 0.55, 0xb5b0a5, { collide: false, yawDeg: (i % 2) * 14 - 7 });
  b.box(5.6, 0.12, 21.45, 1.9, 0.2, 0.5, 0x9b978e);
  b.box(10.68, 0.12, 14.6, 0.5, 0.2, 1.8, 0x9b978e);
  // A chrome flamingo pair would be too much. One is just right.
  b.pushFrame(12.4, 0, 16.8, 35);
  for (const x of [-0.05, 0.05]) b.cylinder(x, 0, 0, 0.012, 0.75, 0x2a2c30, nc);
  put(b, new CylinderGeometry(0.03, 0.2, 0.55, 12).rotateX(-1.25), 0, 0.9, 0.08, PINK);
  ball(b, 0, 0.92, -0.14, 0.19, PINK, 0.9);
  for (let k = 0; k < 10; k++) {
    const t = k / 9;
    ball(b, 0, 1.0 + t * 0.55, -0.26 - Math.sin(t * Math.PI) * 0.16, 0.05 - t * 0.012, PINK);
  }
  ball(b, 0, 1.58, -0.29, 0.07, PINK);
  cone(b, 0, 1.53, -0.4, 0.03, 0.012, 0.13, 0x17181a, 8, { pitch: 120 });
  b.popFrame();
}

/** Light wobbling on water. */
function ripples(): CanvasTexture {
  const n = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(n, n);
  const T2 = (Math.PI * 2) / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = Math.sin(x * T2 * 3 + Math.sin(y * T2 * 2) * 1.6) + Math.sin(y * T2 * 4 + Math.sin(x * T2 * 3) * 1.4) + Math.sin((x + y) * T2 * 2 + Math.sin((x - y) * T2 * 3));
    const s = Math.pow(1 - Math.min(1, Math.abs(a) / 1.1), 3);
    const i = (y * n + x) * 4;
    img.data[i] = 120 + s * 135;
    img.data[i + 1] = 200 + s * 55;
    img.data[i + 2] = 215 + s * 40;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

function glowSpot(): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,0.9)');
  r.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(cv);
}

// ---- Lights that come on after dark ----

/** A lamp around Banjo's house: where its light comes from, the floor its pool lands on, and the pool's size (m). */
export interface HouseLamp {
  head: Vector3;
  floor: number;
  pool: number;
}

/** Fittings go on `b`, the parts that glow on `glass` (plot frame). */
export function banjoLights(b: StaticBuilder, glass: StaticBuilder): HouseLamp[] {
  const out: HouseLamp[] = [];
  const WARM = 0xfff1c8;
  const add = (x: number, y: number, z: number, floorY: number, pool: number) => out.push({ head: b.toWorld(x, y, z), floor: b.toWorld(x, floorY, z).y, pool });
  // Up-and-down lights on the walls. (ox, oz): away from the wall.
  const updown = (x: number, y: number, z: number, ox: number, oz: number, floorY: number, pool = 6) => {
    const [lx, lz] = [x + ox * 0.08, z + oz * 0.08];
    b.box(lx, y, lz, 0.11, 0.34, 0.11, FRAME, nc);
    for (const s of [-1, 1]) glass.box(lx, y + s * 0.175, lz, 0.085, 0.012, 0.085, WARM, nc);
    add(lx + ox * 0.35, y, lz + oz * 0.35, floorY, pool);
  };
  const H = HOUSE_Z;
  for (const x of [-11.75, -5.85]) updown(x, 2.3, -4.53 + H, 0, -1, YARD, 7);
  updown(10.24, 2.3, 1.6 + H, 1, 0, 0);
  updown(-12.24, 2.3, -1 + H, -1, 0, 0.1);
  for (const x of [-11.2, -4.6, 4.4, 9.4]) updown(x, 2.35, 9.54 + H, 0, 1, PATIO, 7);
  updown(-11.4, 5.6, 2.86 + H, 0, -1, F1 + 0.03, 5);
  updown(-6.2, 5.6, 2.86 + H, 0, -1, F1 + 0.03, 5);
  // Spots in the porch canopy, under the overhang and in the balcony's soffit.
  const spot = (x: number, y: number, z: number, floorY: number, pool: number) => {
    glass.box(x, y, z, 0.12, 0.015, 0.12, WARM, nc);
    add(x, y, z, floorY, pool);
  };
  spot(-0.8, 3.01, -5.0 + H, G0 + 0.02, 4);
  for (const x of BANJO_BAYS.x) spot(x, C0 - 0.035, -5.8 + H, YARD + 0.01, 5);
  spot(3.2, 6.62, -5.8 + H, F1 + 0.03, 3.5);
  spot(8.2, 6.62, -5.8 + H, F1 + 0.03, 3.5);
  // Bollards up the drive and the path.
  const bollard = (x: number, z: number, y: number) => {
    b.box(x, y + 0.32, z, 0.1, 0.64, 0.1, FRAME, nc);
    glass.box(x, y + 0.56, z, 0.106, 0.07, 0.106, WARM, nc);
    add(x, y + 0.6, z, y, 4);
  };
  for (const z of [-14.2, -11, -7.8]) bollard(LEFT + 0.35, z, 0.24);
  for (const [x, z] of [[0.55, -14.6], [2.4, -14.4]] as const) bollard(x, z, 0.3);
  for (const [x, z] of [[11.2, 14.0], [11.2, 18.2], [7.4, 23.4]] as const) bollard(x, z, 0);
  // Festoon bulbs under the pergola.
  for (const z of [14.2, 16.2]) for (let x = 3.8; x < 10; x += 1.2) {
    b.box(x, 2.8, z, 0.012, 0.18, 0.012, FRAME, nc);
    glass.box(x, 2.68, z, 0.08, 0.1, 0.08, WARM, nc);
  }
  add(5.4, 2.6, 15.2, PATIO, 7);
  add(8.2, 2.6, 15.2, PATIO, 7);
  return out;
}
