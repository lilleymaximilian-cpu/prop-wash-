import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LOD,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { StaticBuilder } from './builder';
import type { CollisionWorld } from '../physics/collision';
import { mulberry32 } from './builder';
import { distanceToRoad } from './roads';
import { FLAT_ZONES, FOREST, GATES, PLANTED, PLOTS, POLICE_STATION, POWER_LINE, TUNNEL, type Spot, SAFE_HOUSES } from './layout';
import { onYard } from './countryside';
import { grassAt } from './meadow';
import { CUT_TOP, FIELDS, PADS, surfaceHeight, spokeAngle, tunnelFrame } from './terrain';
import { SHADOW_LAYER } from './sky';

const FOREST_TREES = 520;
const SCATTERED_TREES = 180;
/** No trees within this distance of the straight line between consecutive gates (m). */
const RACE_CORRIDOR = 7;
const MIN_SPACING = 4.2;

interface Tree {
  x: number;
  z: number;
  y: number;
  scale: number;
  pine: boolean;
}

/**
 * Trees as instanced meshes: one draw call each for trunks, pine canopies and
 * broadleaf canopies. Trunks and canopies all get colliders (cylinder + cone or ball).
 */
/** Size (m) of the squares the tree shadows are split into. */
const SHADOW_CELL = 84;
/** Beyond this distance (m) a square of trees switches to the simple models. */
const FAR_TREES = 110;

type Kind = 'pine' | 'tallPine' | 'oak' | 'round' | 'birch';

/** Paint a geometry with one colour, darkened towards its bottom (cheap ambient occlusion). */
function tint(g: BufferGeometry, top: Color, bottom: Color, y0: number, y1: number, rand: () => number, jitter = 0.06): BufferGeometry {
  const g2 = g.index ? g.toNonIndexed() : g;
  const pos = g2.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const c = new Color();
  // One shade per face, so the flat-shaded facets read.
  for (let i = 0; i < pos.count; i += 3) {
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
    c.copy(bottom).lerp(top, t);
    const j = 1 + (rand() - 0.5) * jitter * 2;
    for (let k = 0; k < 3; k++) {
      col[(i + k) * 3] = c.r * j;
      col[(i + k) * 3 + 1] = c.g * j;
      col[(i + k) * 3 + 2] = c.b * j;
    }
  }
  g2.setAttribute('color', new BufferAttribute(col, 3));
  g2.deleteAttribute('uv');
  return g2;
}

/** Push a shape's vertices in and out a little so it isn't a perfect solid. */
function lumpy(g: BufferGeometry, amount: number, rand: () => number): BufferGeometry {
  const pos = g.getAttribute('position');
  const seen = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let d = seen.get(key);
    if (!d) {
      d = [(rand() - 0.5) * amount, (rand() - 0.5) * amount, (rand() - 0.5) * amount];
      seen.set(key, d);
    }
    pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
  }
  return g;
}

const BARK = new Color(0x4a3526);
const BARK_DARK = new Color(0x2c2018);

/**
 * One tree model, about 1 m "scale": trunk, branches and canopy merged into one
 * vertex-coloured mesh, with its collider shape. Origin at the trunk's foot.
 */
function treeModel(kind: Kind, seed: number, low = false): BufferGeometry {
  const rand = mulberry32(seed);
  const parts: BufferGeometry[] = [];
  const leafTop = new Color();
  const leafBot = new Color();
  if (kind === 'pine' || kind === 'tallPine') {
    const tall = kind === 'tallPine';
    const H = tall ? 12 : 9.5;
    const R = tall ? 2.1 : 2.6;
    parts.push(tint(new CylinderGeometry(0.12, 0.3, H * 0.75, 7).translate(0, H * 0.375, 0), BARK, BARK_DARK, 0, H * 0.75, rand));
    leafTop.setHSL(0.33, 0.42, 0.27);
    leafBot.setHSL(0.36, 0.5, 0.1);
    const tiers = low ? 3 : tall ? 6 : 5;
    for (let i = 0; i < tiers; i++) {
      const f = i / (tiers - 1);
      const r = R * (1 - f * 0.78) * (0.92 + rand() * 0.16);
      const h = (H * 0.34) * (1 - f * 0.35);
      const y = H * 0.2 + f * H * 0.62;
      const cone = new ConeGeometry(r * (low ? 1.1 : 1), h * (low ? 1.4 : 1), low ? 6 : 9, 1, false).translate(0, y + h / 2, 0);
      // Droop the tier's rim a little.
      const pos = cone.getAttribute('position');
      for (let k = 0; k < pos.count; k++) if (pos.getY(k) < y + 0.01) pos.setY(k, pos.getY(k) - 0.25 - rand() * 0.25);
      lumpy(cone, 0.18, rand);
      cone.rotateY(rand() * Math.PI);
      parts.push(tint(cone, leafTop, leafBot, y - 0.4, y + h, rand));
    }
  } else if (kind === 'birch') {
    const H = 9;
    const trunk = tint(new CylinderGeometry(0.11, 0.18, H * 0.8, 7).translate(0, H * 0.4, 0), new Color(0xe9e6dc), new Color(0x9a958a), 0, H * 0.8, rand, 0.25);
    parts.push(trunk);
    leafTop.setHSL(0.2, 0.55, 0.45);
    leafBot.setHSL(0.24, 0.5, 0.2);
    for (let i = 0; i < (low ? 3 : 6); i++) {
      const a = rand() * Math.PI * 2;
      const y = H * 0.5 + rand() * H * 0.45;
      const r = 0.9 + rand() * 0.6;
      const off = (1 - (y - H * 0.5) / (H * 0.5)) * 1.1;
      const blob = lumpy(new IcosahedronGeometry(r * (low ? 1.2 : 1), low ? 0 : 1), 0.25, rand).scale(1, 1.35, 1).translate(Math.cos(a) * off, y, Math.sin(a) * off);
      parts.push(tint(blob, leafTop, leafBot, y - r * 1.3, y + r * 1.3, rand));
    }
  } else {
    const round = kind === 'round';
    const H = round ? 4 : 4.6;
    parts.push(tint(new CylinderGeometry(0.22, 0.4, H, low ? 5 : 7).translate(0, H / 2, 0), BARK, BARK_DARK, 0, H, rand));
    // Branches into the canopy.
    for (let i = 0; i < (low ? 0 : 3); i++) {
      const a = (i / 3) * Math.PI * 2 + rand();
      const br = new CylinderGeometry(0.07, 0.15, 2.4, 5).translate(0, 1.2, 0).rotateZ(0.7).rotateY(a).translate(0, H * 0.8, 0);
      parts.push(tint(br, BARK, BARK_DARK, H * 0.8, H + 1.5, rand));
    }
    if (round) {
      leafTop.setHSL(0.25, 0.5, 0.4);
      leafBot.setHSL(0.28, 0.5, 0.15);
    } else {
      leafTop.setHSL(0.27, 0.45, 0.34);
      leafBot.setHSL(0.31, 0.5, 0.12);
    }
    const clumps = low ? 3 : round ? 5 : 8;
    const C = round ? 2.4 : 3;
    for (let i = 0; i < clumps; i++) {
      const a = rand() * Math.PI * 2;
      const d = i === 0 ? 0 : C * (0.45 + rand() * 0.4);
      const y = H + C * 0.5 + (i === 0 ? C * 0.3 : (rand() - 0.3) * C * 0.6);
      const r = C * (i === 0 ? 0.85 : 0.5 + rand() * 0.3);
      const blob = lumpy(new IcosahedronGeometry(r * (low ? 1.25 : 1), low ? 0 : 1), r * 0.18, rand).scale(1, 0.85, 1).translate(Math.cos(a) * d, y, Math.sin(a) * d);
      parts.push(tint(blob, leafTop, leafBot, H, H + C * 2.2, rand));
    }
  }
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  if (!merged) throw new Error('tree merge failed');
  merged.computeVertexNormals();
  return merged;
}

const street = new Map<number, BufferGeometry>();
/** A street tree in its grille, `k` picking which: the same sort as grow in the fields, pruned to fit a pavement. */
export function streetTree(b: StaticBuilder, x: number, y: number, z: number, k: number): void {
  const kind = k % 6;
  let model = street.get(kind);
  if (!model) street.set(kind, (model = treeModel(kind % 3 === 2 ? 'birch' : 'round', 700 + kind * 13)));
  const g = model.clone();
  const s = 0.62 + ((k * 7) % 5) * 0.03;
  g.scale(s, s * (kind % 3 === 2 ? 1 : 1.12), s).rotateY(k * 1.7).translate(x, y, z);
  g.applyMatrix4(b.matrix);
  b.raw(g);
  b.box(x, y + 0.02, z, 1.4, 0.05, 1.4, 0x3a3a38, { collide: false });
  b.collider(x, y + 1.5, z, 0.32, 3, 0.32);
}

/** The tree kinds and how often each appears (pine-heavy in the forest). */
const KINDS: { kind: Kind; pine: boolean; weight: number }[] = [
  { kind: 'pine', pine: true, weight: 0.36 },
  { kind: 'tallPine', pine: true, weight: 0.24 },
  { kind: 'oak', pine: false, weight: 0.2 },
  { kind: 'round', pine: false, weight: 0.12 },
  { kind: 'birch', pine: false, weight: 0.08 },
];
const VARIANTS = 2;

/** A low bush about a metre high: gorse (in flower), bramble or hawthorn. Nothing to bump into, so it never blocks a way through or a shot. */
function bushModel(kind: number, seed: number, simple = false): BufferGeometry {
  const rand = mulberry32(seed);
  const top = new Color([0x5f7a34, 0x47632e, 0x6d8044][kind]!);
  const low = new Color([0x26361a, 0x1f2f18, 0x2c3a1c][kind]!);
  const parts: BufferGeometry[] = [];
  const n = simple ? 3 : 4 + Math.floor(rand() * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand();
    const d = i ? 0.35 + rand() * 0.45 : 0;
    const r0 = i ? 0.3 + rand() * 0.22 : 0.55;
    const g = lumpy(new IcosahedronGeometry(r0 * (simple ? 1.15 : 1), simple ? 0 : 1), r0 * (simple ? 0.2 : 0.42), rand).scale(1.15, kind === 1 ? 0.72 : 0.95, 1.15).translate(Math.cos(a) * d, r0 * 0.62, Math.sin(a) * d);
    parts.push(tint(g, top, low, 0, 0.95, rand, 0.16));
  }
  if (kind === 0 && !simple) {
    // Gorse: flecks of yellow all over it.
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * 0.62;
      const f = new ConeGeometry(0.035, 0.07, 3).translate(Math.cos(a) * d, 1.02 - d * d * 0.95 + (rand() - 0.5) * 0.12, Math.sin(a) * d);
      parts.push(tint(f, new Color(0xd9b62c), new Color(0xb08d1e), 0, 1, rand, 0.1));
    }
  }
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  if (!merged) throw new Error('bush merge failed');
  merged.computeVertexNormals();
  return merged;
}

/** Scrub in the big empty fields: clumps of bushes where the grass is long, well clear of roads, buildings and the drone race. */
function placeBushes(): { x: number; z: number; s: number; kind: number }[] {
  const rand = mulberry32(5150);
  const out: { x: number; z: number; s: number; kind: number }[] = [];
  const free = (x: number, z: number) => {
    if (!isClear(x, z) || distanceToRoad(x, z) < 7 || Math.hypot(x - FOREST.x, z - FOREST.z) < FOREST.radius * 0.8) return false;
    for (const p of PADS) {
      const lx = (x - p.x) * p.ax + (z - p.z) * p.az;
      const lz = (x - p.x) * p.bx + (z - p.z) * p.bz;
      if (lx > p.x0 - 5 && lx < p.x1 + 5 && lz > p.z0 - 8 && lz < p.z1 + 5) return false;
    }
    return true;
  };
  for (let i = 0; i < 900 && out.length < 230; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 330;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const g = grassAt(x, z);
    if (g.long < 0.72 || g.soil > 0.2) continue;
    const kind = Math.floor(rand() * 3);
    const n = 2 + Math.floor(rand() * 6);
    for (let k = 0; k < n; k++) {
      const b = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * (1.2 + n * 0.75);
      const bx = x + Math.cos(b) * d;
      const bz = z + Math.sin(b) * d;
      if (free(bx, bz) && grassAt(bx, bz).soil < 0.2) out.push({ x: bx, z: bz, s: 0.75 + rand() * 0.65, kind: rand() < 0.8 ? kind : (kind + 1) % 3 });
    }
  }
  return out;
}

export function buildTrees(collision: CollisionWorld): Group {
  const trees = placeTrees();
  const rand = mulberry32(99);
  const m = new Matrix4();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const c = new Color();
  const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });

  // Sort each tree into a model (kind × variant).
  const buckets = new Map<string, Tree[]>();
  for (const t of trees) {
    const pool = KINDS.filter((k) => k.pine === t.pine);
    const total = pool.reduce((a, k) => a + k.weight, 0);
    let r = rand() * total;
    let pick = pool[0]!;
    for (const k of pool) if ((r -= k.weight) <= 0) { pick = k; break; }
    const key = `${pick.kind}:${Math.floor(rand() * VARIANTS)}`;
    const list = buckets.get(key);
    if (list) list.push(t);
    else buckets.set(key, [t]);
  }

  const group = new Group();
  const cells = new Map<string, { near: Map<BufferGeometry, { m: Matrix4; shade: number }[]>; far: { geo: BufferGeometry; m: Matrix4; shade: number }[]; at: Tree[] }>();
  let seed = 7;
  for (const [key, list] of buckets) {
    const kind = key.split(':')[0] as Kind;
    const sd = seed++ * 977;
    const geo = treeModel(kind, sd);
    const far = treeModel(kind, sd, true);
    const mats: Matrix4[] = [];
    const shades: number[] = [];
    list.forEach((t) => {
      const s = t.scale;
      q.setFromAxisAngle(up, rand() * Math.PI * 2);
      mats.push(new Matrix4().compose(new Vector3(t.x, t.y - 0.15, t.z), q, new Vector3(s, s * (0.9 + rand() * 0.2), s)));
      shades.push(0.85 + rand() * 0.3);
      // Colliders: trunk, plus the canopy (cone for pines, ball for the rest).
      collision.addCylinder(new Vector3(t.x, t.y, t.z), 3 * s, 0.25 * s);
      if (kind === 'pine' || kind === 'tallPine') {
        const H = kind === 'tallPine' ? 12 : 9.5;
        collision.addCone(new Vector3(t.x, t.y + H * 0.2 * s, t.z), H * 0.8 * s, (kind === 'tallPine' ? 2.1 : 2.6) * 0.85 * s);
      } else {
        const top = kind === 'birch' ? 7 : kind === 'round' ? 6.2 : 7.2;
        collision.addBall(new Vector3(t.x, t.y + top * s, t.z), (kind === 'birch' ? 1.6 : kind === 'round' ? 2.4 : 3) * 0.85 * s);
      }
    });
    // Split into squares: off-screen squares are skipped, and far ones swap to
    // the simple models.
    list.forEach((t, i) => {
      const k = `${Math.floor(t.x / SHADOW_CELL)},${Math.floor(t.z / SHADOW_CELL)}`;
      let cell = cells.get(k);
      if (!cell) cells.set(k, (cell = { near: new Map(), far: [], at: [] }));
      const same = cell.near.get(geo) ?? [];
      same.push({ m: mats[i]!, shade: shades[i]! });
      cell.near.set(geo, same);
      cell.far.push({ geo: far, m: mats[i]!, shade: shades[i]! });
      cell.at.push(t);
    });
  }
  const bushes = [0, 1, 2].flatMap((kind) => [bushModel(kind, 31 + kind), bushModel(kind, 67 + kind)]);
  const simple = [0, 1, 2].flatMap((kind) => [bushModel(kind, 31 + kind, true), bushModel(kind, 67 + kind, true)]);
  const scrub = new Map<string, { far: BufferGeometry; geo: BufferGeometry; m: Matrix4; shade: number }[]>();
  placeBushes().forEach((b, i) => {
    const k = `${Math.floor(b.x / SHADOW_CELL)},${Math.floor(b.z / SHADOW_CELL)}`;
    if (!cells.has(k)) return; // only where trees are drawn already, so it adds next to nothing to draw
    const list = scrub.get(k) ?? [];
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    list.push({ far: simple[b.kind * 2 + (i % 2)]!, geo: bushes[b.kind * 2 + (i % 2)]!, m: new Matrix4().compose(new Vector3(b.x, surfaceHeight(b.x, b.z) - 0.08, b.z), q, new Vector3(b.s, b.s * (0.85 + rand() * 0.3), b.s)), shade: 0.85 + rand() * 0.3 });
    scrub.set(k, list);
  });
  for (const [key, { near, far, at }] of cells) {
    const centre = at.reduce((v, t) => v.add(new Vector3(t.x, t.y, t.z)), new Vector3()).divideScalar(at.length);
    const local = new Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z);
    const lod = new LOD();
    lod.position.copy(centre);
    const close = new Group();
    for (const [g, list] of near) {
      const mesh = new InstancedMesh(g, material, list.length);
      list.forEach((t, k) => {
        mesh.setMatrixAt(k, m.multiplyMatrices(local, t.m));
        mesh.setColorAt(k, c.setHSL(0, 0, t.shade));
      });
      mesh.computeBoundingSphere();
      close.add(mesh);
    }
    const low = scrub.get(key);
    if (low) {
      const bushy = new Mesh(joinTrees(low, local, c), material);
      close.add(bushy);
      far.push(...low.map((b) => ({ ...b, geo: b.far })));
    }
    // Far off (and for shadows), every tree in the square is one mesh: one draw instead of up to ten.
    const joined = joinTrees(far, local, c);
    lod.addLevel(close, 0);
    lod.addLevel(new Mesh(joined, material), FAR_TREES);
    group.add(lod);
    const caster = new Mesh(joined, material);
    caster.position.copy(centre);
    caster.castShadow = true;
    caster.layers.set(SHADOW_LAYER);
    group.add(caster);
  }
  // None of them move: placed once, then skipped when everything's position is worked out each frame.
  group.updateMatrixWorld(true);
  group.updateMatrixWorld = () => {};
  return group;
}

/** Trees placed and shaded into one geometry. */
function joinTrees(trees: { geo: BufferGeometry; m: Matrix4; shade: number }[], local: Matrix4, c: Color): BufferGeometry {
  const at = new Matrix4();
  const parts = trees.map((t) => {
    const g = t.geo.clone().applyMatrix4(at.multiplyMatrices(local, t.m));
    c.setHSL(0, 0, t.shade);
    const col = g.getAttribute('color');
    for (let i = 0; i < col.count; i++) col.setXYZ(i, col.getX(i) * c.r, col.getY(i) * c.g, col.getZ(i) * c.b);
    return g;
  });
  const joined = mergeGeometries(parts);
  if (!joined) throw new Error('tree merge failed');
  joined.computeBoundingSphere();
  return joined;
}

/** Deterministic placement: a dense forest disc plus scattered trees, with clearances. */
function placeTrees(): Tree[] {
  const rand = mulberry32(1234);
  const out: Tree[] = [];
  const tryPlace = (x: number, z: number) => {
    if (!isClear(x, z) || out.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < MIN_SPACING ** 2)) return;
    out.push({ x, z, y: surfaceHeight(x, z), scale: 0.8 + rand() * 0.6, pine: rand() < 0.6 });
  };
  for (let i = 0; i < FOREST_TREES * 3 && out.length < FOREST_TREES; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * FOREST.radius;
    tryPlace(FOREST.x + Math.cos(a) * r, FOREST.z + Math.sin(a) * r);
  }
  const target = out.length + SCATTERED_TREES;
  for (let i = 0; i < SCATTERED_TREES * 4 && out.length < target; i++) {
    const a = rand() * Math.PI * 2;
    const r = 60 + rand() * 380;
    tryPlace(Math.cos(a) * r, Math.sin(a) * r);
  }
  // Small woods: over the tunnel's hill, and tucked into the corners of the fields.
  const wood = (x: number, z: number, radius: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * radius;
      tryPlace(x + Math.cos(a) * r, z + Math.sin(a) * r);
    }
  };
  wood(205, -262, 30, 34);
  wood(165, -275, 24, 22);
  wood(140, -228, 15, 9);
  for (let i = 1; i < FIELDS.spokes; i += 3) {
    const r = i % 2 ? FIELDS.middle : FIELDS.outer;
    const a = spokeAngle(i, r);
    wood(Math.cos(a) * r, Math.sin(a) * r, 17, 15);
  }
  for (const [x, z, scale] of PLANTED) out.push({ x, z, y: surfaceHeight(x, z), scale, pine: false });
  // On the lawn behind the police station, and beside it.
  for (const [dx, dz, scale] of [[-20, 2, 0.78], [-19.6, 13, 0.9], [-20, 23.5, 0.72], [3.5, 25.6, 0.66]] as const) {
    const x = POLICE_STATION.x + dx;
    const z = POLICE_STATION.z + dz;
    out.push({ x, z, y: surfaceHeight(x, z), scale, pine: false });
  }
  return out;
}

const TUNNEL_LEN = Math.hypot(TUNNEL.b[0] - TUNNEL.a[0], TUNNEL.b[1] - TUNNEL.a[1]);

function isClear(x: number, z: number): boolean {
  for (const zone of FLAT_ZONES) if (Math.hypot(x - zone.x, z - zone.z) < zone.radius + 6) return false;
  for (const [x0, x1, z0, z1] of PLOTS) if (x > x0 && x < x1 && z > z0 && z < z1) return false;
  for (const h of SAFE_HOUSES) if (Math.hypot(x - h.x, z - h.z) < 12) return false; // the safe houses and their gardens
  if (Math.abs(x - POWER_LINE.x) < 9) return false;
  if (distanceToRoad(x, z) < 4) return false;
  if (onYard(x, z, 2.5)) return false;
  // Clear of the tunnel's portals and the cutting's edge, but the hill over it is wooded.
  const { s, d } = tunnelFrame(x, z);
  if (Math.abs(d) < CUT_TOP + 6 && (s < 18 || s > TUNNEL_LEN - 18) && s > -40 && s < TUNNEL_LEN + 40) return false;
  for (let i = 0; i < GATES.length; i++) {
    const a = GATES[i];
    const b = GATES[(i + 1) % GATES.length];
    if (a && b && distToSegment(x, z, a, b) < RACE_CORRIDOR) return false;
  }
  return true;
}

function distToSegment(x: number, z: number, a: Spot, b: Spot): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz));
}
