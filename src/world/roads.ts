import { LATE } from './drawOrder';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshLambertMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type WebGLRenderer,
} from 'three';
import type { CollisionWorld } from '../physics/collision';
import { weather } from './concrete';
import { BASE, CHECKPOINT, GATES, pavementWidth, ROADS, TUNNEL } from './layout';
import { roadCurve } from './roadCurve';
import { droppedAt, drops, inPatch, patchesAt, roadLift, roadShape, sections, stretch, type KerbPoint, type Patch, type Section } from './roadShape';
import { paintJunctions } from './roadPaint';
import { drawnHeight, terrainHeight } from './terrain';

/** Texture repeats every this many metres along the road. */
const TILE = 10;
/** Pavement kerb height (m); widths come from pavementWidth(). */
export const PAVEMENT = { kerb: 0.15 };
/** Width of the collider ramp from a road's edge down to the grass (m). */
const EDGE_RAMP = 3;
/** Tarmac runs on this far under a junction's kerbs, so there's never a gap (m). */
const TUCK = 0.35;
/** And this far under the end of the plain road it hands over to, dipping out of sight. */
const LAP = 0.7;
/** Street lights along town roads, this far apart (m). */
const LIGHT_SPACING = 30;

export { roadCurve };

/** Collider shapes at a pavement's edges (m): the kerb's slope, and the bank down to the grass behind. */
const KERB_SLOPE = 0.12;
const PAVE_RAMP = 0.5;

/** A stretch of road, or of the pavement on one side of it (`side` ±1), for pavedHeight. */
interface Paved {
  x: number;
  z: number;
  ux: number;
  uz: number;
  len: number;
  inner: number;
  outer: number;
  lift: number;
  side: number;
}
/** Every stretch, by the 8 m squares it touches. */
const paved = new Map<number, Paved[]>();
const CELL = 8;
const cellOf = (i: number, j: number) => (i + 500) * 1000 + j + 500;

function note(a: Vector3, b: Vector3, half: number, outer: number, lift: number, side: number): void {
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const e: Paved = { x: a.x, z: a.z, ux: (b.x - a.x) / len, uz: (b.z - a.z) / len, len, inner: half, outer, lift, side };
  const r = Math.max(half, outer) + 0.5;
  for (let i = Math.floor((Math.min(a.x, b.x) - r) / CELL); i <= Math.floor((Math.max(a.x, b.x) + r) / CELL); i++) {
    for (let j = Math.floor((Math.min(a.z, b.z) - r) / CELL); j <= Math.floor((Math.max(a.z, b.z) + r) / CELL); j++) {
      const k = cellOf(i, j);
      const list = paved.get(k);
      if (list) list.push(e);
      else paved.set(k, [e]);
    }
  }
}

/** The top of the pavement at (x, z), above the ground: `lift` is the road's, and `back` how near the back of the pavement it is (0 the kerb, 1 the back). */
const DROP = PAVEMENT.kerb - 0.025;
function paveTop(x: number, z: number, lift: number, back: number): number {
  const { down, right } = droppedAt(x, z);
  return lift + PAVEMENT.kerb - DROP * down * (right ? 1 : 1 - back);
}

/** Yards laid at their own height (metres above the bare ground at a spot, or 0 off it), such as Banjo's drive. */
const yards: ((x: number, z: number) => number)[] = [];
export function addYard(height: (x: number, z: number) => number): void {
  yards.push(height);
}
export const onLaidYard = (x: number, z: number) => yards.some((h) => h(x, z) !== 0);

/** Height of a pavement `wide` across, `d` in from its kerb. A heel over the back edge still counts, easing down to the grass. */
function onPavement(x: number, z: number, lift: number, d: number, wide: number): number {
  const top = paveTop(x, z, lift, Math.max(0, Math.min(1, d / wide)));
  return d > wide + 0.1 ? (top * (wide + 0.4 - d)) / 0.3 : top;
}

/** Whether (x, z) is out on the tarmac, or within `near` of it. For keeping street furniture off the road. */
export function onTarmac(x: number, z: number, near = 0): boolean {
  for (const e of paved.get(cellOf(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
    if (e.side) continue;
    const along = (x - e.x) * e.ux + (z - e.z) * e.uz;
    if (along >= -0.2 && along <= e.len + 0.2 && Math.abs((z - e.z) * e.ux - (x - e.x) * e.uz) <= e.inner + near) return true;
  }
  for (const p of patchesAt(x, z)) {
    if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
    const at = inPatch(p, x, z);
    if (at.past < 0.1 && at.f <= near) return true;
  }
  return false;
}

/** How far the road or pavement at (x, z) stands above the bare ground (m), 0 on the grass: where people's feet go. */
export function pavedHeight(x: number, z: number): number {
  let best = 0;
  for (const y of yards) best = Math.max(best, y(x, z));
  for (const e of paved.get(cellOf(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
    const dx = x - e.x;
    const dz = z - e.z;
    const along = dx * e.ux + dz * e.uz;
    if (along < -0.2 || along > e.len + 0.2) continue;
    const off = dz * e.ux - dx * e.uz;
    if (!e.side) {
      if (Math.abs(off) <= e.inner) best = Math.max(best, e.lift);
      continue;
    }
    const d = off * e.side;
    if (d >= e.inner - 0.1 && d <= e.outer + 0.4) best = Math.max(best, onPavement(x, z, e.lift, d - e.inner, e.outer - e.inner));
  }
  for (const p of patchesAt(x, z)) {
    if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
    const at = inPatch(p, x, z);
    if (at.past > 0.1 || at.f > at.walk + 0.4) continue;
    best = Math.max(best, at.f < -0.05 ? at.lift : onPavement(x, z, at.lift, at.f, at.walk));
  }
  return best;
}

/**
 * Where feet go at (x, z): the top of the road, pavement or yard, or the grass
 * as it's drawn. (On a steep bank the drawn ground cuts straight across the
 * curve of the land, up to a metre or two off terrainHeight.)
 */
export function footHeight(x: number, z: number): number {
  const up = pavedHeight(x, z);
  return up ? terrainHeight(x, z) + up : drawnHeight(x, z);
}

/** Extra cross-sections wherever the kerb is let down, so it dips neatly. */
function finer(road: number, from: number, to: number): Section[] {
  const secs = stretch(ROADS[road]!, from, to);
  const out: Section[] = [];
  secs.forEach((a, i) => {
    out.push(a);
    const b = secs[i + 1];
    if (!b || !drops.some((d) => Math.hypot(a.p.x - d.x, a.p.z - d.z) < d.half + d.ease + 12)) return;
    for (let k = 1; k < 5; k++) out.push({ p: a.p.clone().lerp(b.p, k / 5), side: a.side.clone().lerp(b.side, k / 5).normalize(), along: a.along + ((b.along - a.along) * k) / 5 });
  });
  return out;
}

/**
 * Roads as textured ribbons laid over the terrain, with raised pavements and a
 * kerb. Where they meet, each junction is one piece of tarmac the shape of the
 * roads joined up (see roadShape.ts), kerbed all the way round, with its lines
 * painted on (roadPaint.ts). It all gets its own fine collider, so cars drive
 * on exactly what you see.
 */
export function buildRoads(renderer: WebGLRenderer, collision?: CollisionWorld): Group {
  const mats = {
    marked: roadMaterial(renderer, asphaltCanvas(true)),
    dirt: roadMaterial(renderer, dirtCanvas()),
    plain: roadMaterial(renderer, asphaltCanvas(false)),
    pavement: weather(new MeshLambertMaterial({ color: 0xa7a49c, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'pavement'),
  };
  const group = new Group();
  const surfaces: BufferGeometry[] = [];
  paved.clear();
  const add = (parts: BufferGeometry[], mat: MeshLambertMaterial) => {
    const mesh = new Mesh(mergeGeometries(parts)!, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  const { patches, runs } = roadShape();
  ROADS.forEach((road, i) => {
    const lift = roadLift(i);
    const half = road.width / 2;
    const pw = pavementWidth(road);
    const tarmac: BufferGeometry[] = [];
    // Both pavements and their kerbs go down as one piece.
    const paving: BufferGeometry[] = [];
    for (const [from, to] of runs[i]!) {
      const secs = pw > 0 ? finer(i, from, to) : stretch(road, from, to);
      const surface = strip(secs, -half, half, lift, lift, 0, 1);
      tarmac.push(surface);
      surfaces.push(surface);
      // Collider only: a ramp from each edge down to the grass, so wheels roll on and off the road.
      if (collision) for (const [edge, out] of [[-half, -half - EDGE_RAMP], [half, half + EDGE_RAMP]] as const) {
        surfaces.push(strip(secs, edge < 0 ? out : edge, edge < 0 ? edge : out, edge < 0 ? -0.03 : lift, edge < 0 ? lift : -0.03, 0, 1));
      }
      secs.forEach((sec, k) => {
        if (secs[k + 1]) note(sec.p, secs[k + 1]!.p, half, 0, lift, 0);
      });
      if (pw === 0) continue;
      for (const s of [-1, 1]) {
        const inner = half * s;
        const outer = (half + pw) * s;
        // Let down to a lip where a drive or a track comes out.
        const lip = secs.map((sec) => paveTop(sec.p.x + sec.side.x * inner, sec.p.z + sec.side.z * inner, lift, 0));
        const top = secs.map((sec) => paveTop(sec.p.x + sec.side.x * outer, sec.p.z + sec.side.z * outer, lift, 1));
        const pave = strip(secs, s < 0 ? outer : inner, s < 0 ? inner : outer, s < 0 ? top : lip, s < 0 ? lip : top, s < 0 ? pw / TILE : 0, s < 0 ? 0 : pw / TILE);
        const kerb = strip(secs, inner, inner, s < 0 ? lip : lift, s < 0 ? lift : lip, s < 0 ? 0 : -0.015, s < 0 ? -0.015 : 0);
        paving.push(pave, kerb);
        // What you stand on is what you see: the kerb (sloped a little so wheels climb it), the paving, and off the back of it to the grass.
        if (collision) {
          surfaces.push(strip(secs, inner, inner + KERB_SLOPE * s, lift, lip, 0, 1), pave);
          surfaces.push(strip(secs, outer, outer + PAVE_RAMP * s, top, -0.03, 0, 1));
        }
        secs.forEach((sec, k) => {
          if (secs[k + 1]) note(sec.p, secs[k + 1]!.p, half, half + pw, lift, s);
        });
      }
    }
    if (tarmac.length) add(tarmac, road.dirt ? mats.dirt : mats.marked);
    if (paving.length) add(paving, mats.pavement);
  });
  // The junctions, joined up by quarter of the map.
  const quarters: { tarmac: BufferGeometry[]; paving: BufferGeometry[] }[] = [0, 1, 2, 3].map(() => ({ tarmac: [], paving: [] }));
  for (const p of patches) {
    const q = quarters[(p.x0 + p.x1 < 0 ? 0 : 1) + (p.z0 + p.z1 < 0 ? 0 : 2)]!;
    const top = tarmacOf(p);
    q.tarmac.push(top);
    surfaces.push(top);
    for (const kerb of p.kerbs) {
      const lip = (k: KerbPoint) => paveTop(k.x, k.z, k.lift, 0);
      const back = (k: KerbPoint) => paveTop(k.x + k.nx * k.walk, k.z + k.nz * k.walk, k.lift, 1);
      const pave = band(kerb, () => 0, (k) => k.walk, lip, back, 0, null);
      q.paving.push(pave, band(kerb, () => 0, () => 0, (k) => k.lift, lip, -0.015, 0));
      if (!collision) continue;
      surfaces.push(pave, band(kerb, () => 0, () => KERB_SLOPE, (k) => k.lift, lip, 0, 0));
      surfaces.push(band(kerb, (k) => k.walk, (k) => k.walk + PAVE_RAMP, back, () => -0.03, 0, 0));
    }
  }
  for (const q of quarters) {
    if (q.tarmac.length) add(q.tarmac, mats.plain);
    if (q.paving.length) add(q.paving, mats.pavement);
  }
  group.add(paintJunctions());
  // None of it moves: placed once, then skipped when everything's position is worked out each frame.
  // Drawn late (see LATE), so road behind a building or a car is skipped, not painted over.
  for (const m of group.children) m.renderOrder = LATE.roads;
  group.updateMatrixWorld(true);
  group.updateMatrixWorld = () => {};
  if (collision) {
    // The road surfaces collide too (finer than the 5 m terrain grid), so
    // cars drive on exactly the smooth road you see.
    let count = 0;
    for (const g of surfaces) count += g.getAttribute('position').count;
    const verts = new Float32Array(count * 3);
    const tris: number[] = [];
    let base = 0;
    for (const g of surfaces) {
      const pos = g.getAttribute('position');
      verts.set(pos.array as Float32Array, base * 3);
      const index = g.getIndex()!;
      for (let k = 0; k < index.count; k++) tris.push(index.getX(k) + base);
      base += pos.count;
    }
    collision.addTrimesh(verts, new Uint32Array(tris));
  }
  return group;
}

/**
 * A strip along the road: one vertex at offset `a` and one at `b` (sideways,
 * m) per cross-section, at `liftA`/`liftB` above the terrain. u runs u0..u1
 * across, v along.
 */
function strip(secs: Section[], a: number, b: number, liftA: number | number[], liftB: number | number[], u0: number, u1: number): BufferGeometry {
  const pos = new Float32Array(secs.length * 6);
  const uv = new Float32Array(secs.length * 4);
  const idx: number[] = [];
  secs.forEach(({ p, side, along }, i) => {
    for (const [k, off, lift, u] of [[0, a, liftA, u0], [1, b, liftB, u1]] as const) {
      const x = p.x + side.x * off;
      const z = p.z + side.z * off;
      pos.set([x, terrainHeight(x, z) + (typeof lift === 'number' ? lift : lift[i]!), z], (i * 2 + k) * 3);
      uv.set([u, along / TILE], (i * 2 + k) * 2);
    }
    const next = i + 1 < secs.length;
    // Counter-clockwise seen from above (or from the road side for a kerb face).
    if (next) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A strip round a junction's kerb, from `a` to `b` out from it, at heights `ha` and `hb`. `u1` null: as wide as it is. */
function band(kerb: KerbPoint[], a: (k: KerbPoint) => number, b: (k: KerbPoint) => number, ha: (k: KerbPoint) => number, hb: (k: KerbPoint) => number, u0: number, u1: number | null): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // Wound to face up whichever way round the kerb runs.
  const p = kerb[0]!;
  const q = kerb[1]!;
  const flip = (q.x - p.x) * p.nz - (q.z - p.z) * p.nx > 0;
  kerb.forEach((k, i) => {
    for (const [off, h, u] of [[a(k), ha(k), u0], [b(k), hb(k), u1 ?? k.walk / TILE]] as const) {
      const x = k.x + k.nx * off;
      const z = k.z + k.nz * off;
      pos.push(x, terrainHeight(x, z) + h, z);
      uv.push(u, k.along / TILE);
    }
    if (i + 1 < kerb.length) for (const t of flip ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3]) idx.push(i * 2 + t);
  });
  return finish(pos, uv, idx);
}

/** A junction's tarmac, laid over the ground in metre squares trimmed to its shape. */
function tarmacOf(p: Patch): BufferGeometry {
  const nx = Math.ceil(p.x1 - p.x0);
  const nz = Math.ceil(p.z1 - p.z0);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const edge = new Float64Array((nx + 1) * (nz + 1));
  // Outside its own edge, or past where the plain road takes over (on under the end of it, or on a bend there's a wedge between them).
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const at = inPatch(p, p.x0 + i, p.z0 + j);
    edge[j * (nx + 1) + i] = Math.max(at.f - TUCK, Math.min(at.past, 5) - LAP) || 1e-9;
  }
  const verts = new Map<number, number>();
  const vert = (id: number, x: number, z: number): number => {
    let v = verts.get(id);
    if (v === undefined) {
      v = pos.length / 3;
      verts.set(id, v);
      const at = inPatch(p, x, z);
      pos.push(x, terrainHeight(x, z) + at.lift - Math.max(0, Math.min(LAP, at.past)) * 0.05, z);
      uv.push(x / TILE, z / TILE);
    }
    return v;
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const ring: number[] = [];
    const at = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]] as const;
    for (let k = 0; k < 4; k++) {
      const [ai, aj] = at[k]!;
      const [bi, bj] = at[(k + 1) % 4]!;
      const na = aj * (nx + 1) + ai;
      const nb = bj * (nx + 1) + bi;
      const a = edge[na]!;
      const b = edge[nb]!;
      if (a < 0) ring.push(vert(na * 3, p.x0 + ai, p.z0 + aj));
      if (a < 0 !== b < 0) {
        const t = a / (a - b);
        ring.push(vert(Math.min(na, nb) * 3 + (ai === bi ? 1 : 2), p.x0 + ai + (bi - ai) * t, p.z0 + aj + (bj - aj) * t));
      }
    }
    for (let k = 1; k + 1 < ring.length; k++) idx.push(ring[0]!, ring[k]!, ring[k + 1]!);
  }
  return finish(pos, uv, idx);
}

function finish(pos: number[], uv: number[], idx: number[]): BufferGeometry {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** No street lamps inside the tunnel (it has its own lights), the base, the checkpoint or by a race gate. */
function noLamp(x: number, z: number): boolean {
  if (Math.hypot(x - BASE.x, z - BASE.z) < 52 || Math.hypot(x - CHECKPOINT.x, z - CHECKPOINT.z) < 16) return true;
  if (GATES.some((g) => Math.hypot(x - g.x, z - g.z) < 12)) return true;
  const [ax, az] = TUNNEL.a;
  const [bx, bz] = TUNNEL.b;
  const dx = bx - ax;
  const dz = bz - az;
  const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
  return t > -0.03 && t < 1.03 && Math.abs(((x - ax) * dz - (z - az) * dx) / Math.hypot(dx, dz)) < TUNNEL.halfWidth + 3;
}

/** Street light spots along every road with pavements (on the pavement, facing the road, alternating sides), and one at each junction. */
export function streetLights(): { x: number; z: number; headingDeg: number }[] {
  const out: { x: number; z: number; headingDeg: number }[] = [];
  const { patches, runs } = roadShape();
  ROADS.forEach((road, i) => {
    const pw = pavementWidth(road);
    if (pw === 0) return;
    let next = LIGHT_SPACING / 2;
    let flip = 1;
    for (const sec of sections(road)) {
      if (sec.along < next) continue;
      next += LIGHT_SPACING;
      flip = -flip;
      const off = (road.width / 2 + pw - 0.5) * flip;
      const x = sec.p.x + sec.side.x * off;
      const z = sec.p.z + sec.side.z * off;
      if (noLamp(x, z) || !runs[i]!.some(([a, b]) => sec.along > a && sec.along < b)) continue;
      // Face the road: local −Z points back across to the centreline.
      out.push({ x, z, headingDeg: (Math.atan2(-sec.side.x * flip, sec.side.z * flip) * 180) / Math.PI });
    }
  });
  for (const p of patches) {
    let best: KerbPoint | null = null;
    let most = 12;
    for (const kerb of p.kerbs) for (const k of kerb) {
      const x = k.x + k.nx * (k.walk - 0.5);
      const z = k.z + k.nz * (k.walk - 0.5);
      if (droppedAt(k.x, k.z).down > 0 || noLamp(x, z)) continue;
      // As far as can be from the others, up to a point: nearest the middle after that.
      const gap = out.reduce((d, l) => Math.min(d, Math.hypot(l.x - x, l.z - z)), 24) - Math.hypot(x - (p.x0 + p.x1) / 2, z - (p.z0 + p.z1) / 2) * 0.3;
      if (gap > most) [most, best] = [gap, k];
    }
    if (best) out.push({ x: best.x + best.nx * (best.walk - 0.5), z: best.z + best.nz * (best.walk - 0.5), headingDeg: (Math.atan2(-best.nx, best.nz) * 180) / Math.PI });
  }
  return out;
}

function roadMaterial(renderer: WebGLRenderer, cv: HTMLCanvasElement): MeshLambertMaterial {
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // polygonOffset pulls the road towards the camera in the depth test, as a second guard against z-fighting.
  // Double-sided so kerb faces show whichever way they wind.
  return weather(new MeshLambertMaterial({ map: tex, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'road');
}

/**
 * One road tile (128 px across the road, 512 along = 10 m): worn asphalt
 * with cracks, tar repairs and darker wheel tracks; `marked` has a dashed
 * white line down the middle (2 m on, 3 off, starting at 0: see roadPaint.ts).
 */
function asphaltCanvas(marked: boolean): HTMLCanvasElement {
  // Four times as fine across as the drawing's own units, so the grit is round, not stretched into streaks.
  const [cv, g] = canvas(512, 512);
  g.fillStyle = '#424242';
  g.fillRect(0, 0, 512, 512);
  speckle(g, 512, 512, 9000, 50, 84);
  g.scale(4, 1);
  if (marked) {
    // Wheel tracks: slightly darker, polished bands.
    g.fillStyle = 'rgba(20,20,22,0.18)';
    for (const x of [22, 42, 80, 100]) g.fillRect(x, 0, 10, 512);
  }
  // Tar repairs and cracks.
  g.fillStyle = 'rgba(25,25,27,0.55)';
  g.fillRect(70, 120, 34, 60);
  g.fillRect(14, 380, 28, 22);
  g.strokeStyle = 'rgba(20,20,20,0.6)';
  g.lineWidth = 1.2;
  for (const [x, y] of [[30, 40], [95, 260], [50, 430]] as const) {
    g.beginPath();
    g.moveTo(x, y);
    for (let i = 0; i < 6; i++) g.lineTo(x + (Math.random() - 0.5) * 30, y + i * 9 + Math.random() * 6);
    g.stroke();
  }
  if (marked) {
    for (const from of [0, 5]) {
      const y = 512 - ((from + 2) * 512) / 10;
      g.fillStyle = 'rgba(236,236,230,0.88)';
      g.fillRect(62.9, y, 2.2, 102.4);
      // Worn through here and there.
      g.fillStyle = 'rgba(66,66,66,0.55)';
      for (let i = 0; i < 40; i++) g.fillRect(62.9 + Math.random() * 2, y + Math.random() * 100, 0.3, 1 + Math.random() * 3);
    }
  }
  return cv;
}

/** One dirt-track tile: packed earth with two tyre ruts and a grassy crown. */
function dirtCanvas(): HTMLCanvasElement {
  const [cv, g] = canvas(128, 512);
  g.fillStyle = '#7a6347';
  g.fillRect(0, 0, 128, 512);
  speckle(g, 128, 512, 2500, 80, 140);
  g.fillStyle = 'rgba(70,55,38,0.55)';
  g.fillRect(24, 0, 18, 512);
  g.fillRect(86, 0, 18, 512);
  g.fillStyle = 'rgba(90,110,55,0.5)';
  g.fillRect(52, 0, 24, 512);
  return cv;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  return [cv, g];
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, count: number, lo: number, hi: number): void {
  for (let i = 0; i < count; i++) {
    const v = lo + Math.floor(Math.random() * (hi - lo));
    g.fillStyle = `rgb(${v},${v},${v - 6})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}

/** Centrelines sampled every 5 m, with each road's half-width plus pavements (for distanceToRoad). */
/** Every road's centre line as plain numbers (x, z, ...), and circles round each run of segments: from, to, x, z, radius. */
let lines: { pts: Float64Array; half: number; runs: Float64Array }[] | null = null;
/** Segments per run: whole runs further off than the best so far are skipped. */
const RUN = 8;

/** Distance from (x, z) to the nearest road edge (≤ 0 = on the road or its pavement). */
export function distanceToRoad(x: number, z: number): number {
  lines ??= ROADS.map((road) => {
    const curve = roadCurve(road);
    const pts = curve.getSpacedPoints(Math.max(2, Math.ceil(curve.getLength() / 5)));
    const runs: number[] = [];
    for (let i = 0; i < pts.length - 1; i += RUN) {
      const to = Math.min(pts.length - 1, i + RUN);
      const mid = pts[(i + to) >> 1]!;
      let r = 0;
      for (let k = i; k <= to; k++) r = Math.max(r, Math.hypot(pts[k]!.x - mid.x, pts[k]!.z - mid.z));
      runs.push(i, to, mid.x, mid.z, r);
    }
    return { pts: new Float64Array(pts.flatMap((p) => [p.x, p.z])), half: road.width / 2 + pavementWidth(road), runs: new Float64Array(runs) };
  });
  let best = Infinity;
  for (let l = 0; l < lines.length; l++) {
    const { pts, half, runs } = lines[l]!;
    for (let k = 0; k < runs.length; k += 5) {
      const reach = best + half + runs[k + 4]!;
      const ox = x - runs[k + 2]!;
      const oz = z - runs[k + 3]!;
      if (reach <= 0 || ox * ox + oz * oz >= reach * reach) continue;
      for (let i = runs[k]! * 2, to = runs[k + 1]! * 2; i < to; i += 2) {
        const ax = pts[i]!;
        const az = pts[i + 1]!;
        const dx = pts[i + 2]! - ax;
        const dz = pts[i + 3]! - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const ex = x - (ax + t * dx);
        const ez = z - (az + t * dz);
        best = Math.min(best, Math.sqrt(ex * ex + ez * ez) - half);
      }
    }
  }
  // The rounded corners of a junction.
  if (best < 6) for (const p of patchesAt(x, z)) {
    if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
    const at = inPatch(p, x, z);
    if (at.past < 0.5) best = Math.min(best, at.f - at.walk);
  }
  return best;
}
