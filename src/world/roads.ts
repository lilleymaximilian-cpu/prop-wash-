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
import { BASE, CHECKPOINT, CROSSINGS, GATES, pavementWidth, ROADS, TUNNEL, type Road } from './layout';
import { roadCurve } from './roadCurve';
import { drawnHeight, terrainHeight } from './terrain';

/** Distance between cross-sections along a road (m). Half the terrain cell, so roads hug the ground. */
const STEP = 2.5;
/** Texture repeats every this many metres along the road. */
const TILE = 10;
/** Height above the terrain, so the road never flickers into the ground. */
const LIFT = 0.1;
/** Pavement kerb height (m); widths come from pavementWidth(). */
export const PAVEMENT = { kerb: 0.15 };
/** Width of the collider ramp from a road's edge down to the grass (m). */
const EDGE_RAMP = 3;
/** Junction patches sit above every road surface. */
const JUNCTION_LIFT = LIFT + 0.16;
/** Street lights along town roads, this far apart (m). */
const LIGHT_SPACING = 30;

export { roadCurve };

/** Evenly spaced centreline samples with their sideways unit vectors. */
interface Section {
  p: Vector3;
  side: Vector3;
  along: number;
}

function sections(road: Road): Section[] {
  const curve = roadCurve(road);
  const n = Math.max(2, Math.ceil(curve.getLength() / STEP));
  const pts = curve.getSpacedPoints(n);
  let along = 0;
  return pts.map((p, i) => {
    const prev = pts[road.loop && i === 0 ? n - 1 : Math.max(0, i - 1)] ?? p;
    const next = pts[road.loop && i === n ? 1 : Math.min(n, i + 1)] ?? p;
    const dir = new Vector3().subVectors(next, prev).setY(0).normalize();
    if (i > 0) along += p.distanceTo(pts[i - 1] ?? p);
    return { p, side: new Vector3(-dir.z, 0, dir.x), along };
  });
}

/** Where roads meet: the end of one road on (or at the end of) another. */
export interface Junction {
  x: number;
  z: number;
  radius: number;
}

let junctionCache: Junction[] | null = null;

/** Every junction on the map, found from road ends lying on other roads. */
export function junctions(): Junction[] {
  if (junctionCache) return junctionCache;
  const all = ROADS.map((r) => sections(r));
  const found: Junction[] = [];
  ROADS.forEach((road, i) => {
    if (road.loop || road.apron) return;
    const secs = all[i]!;
    for (const end of [secs[0]!, secs[secs.length - 1]!]) {
      ROADS.forEach((other, j) => {
        if (j === i || other.dirt) return;
        const near = all[j]!.reduce((best, s) => Math.min(best, Math.hypot(s.p.x - end.p.x, s.p.z - end.p.z)), Infinity);
        if (near > other.width / 2 + 1) return;
        const radius = Math.max(road.width, other.width) * 0.6;
        if (found.some((f) => Math.hypot(f.x - end.p.x, f.z - end.p.z) < 3)) return;
        found.push({ x: end.p.x, z: end.p.z, radius });
      });
    }
  });
  junctionCache = found;
  return found;
}

let carriageCache: { pts: Vector3[]; half: number }[] | null = null;
/** True when (x, z) lies on the carriageway of a road other than `own` (within `margin` m of its edge). Dirt tracks don't count. */
export function onOtherCarriageway(x: number, z: number, own: number, margin = 0.3): boolean {
  carriageCache ??= ROADS.map((road) => (road.dirt ? { pts: [], half: 0 } : { pts: sections(road).map((s) => s.p), half: road.width / 2 }));
  for (let j = 0; j < carriageCache.length; j++) {
    if (j === own) continue;
    const { pts, half } = carriageCache[j]!;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz)) < half + margin) return true;
    }
  }
  return false;
}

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

/** How far the kerb is let down at (x, z) (m): to a lip at a drive, easing back up either side. */
const DROP = PAVEMENT.kerb - 0.025;
function dropped(x: number, z: number): number {
  for (const c of CROSSINGS) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.half + 1.6) return DROP * Math.min(1, (c.half + 1.6 - d) / 1.6);
  }
  return 0;
}

/** The pavement carries on past a drive, even with a side road coming out opposite. */
const atCrossing = (x: number, z: number) => CROSSINGS.some((c) => Math.hypot(x - c.x, z - c.z) < c.half + 5);

/** Yards laid at their own height (metres above the bare ground at a spot, or 0 off it), such as Banjo's drive. */
const yards: ((x: number, z: number) => number)[] = [];
export function addYard(height: (x: number, z: number) => number): void {
  yards.push(height);
}
export const onLaidYard = (x: number, z: number) => yards.some((h) => h(x, z) !== 0);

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
    const top = e.lift + PAVEMENT.kerb;
    // A heel over the back edge still counts, easing down to the grass.
    if (d >= e.inner - 0.1 && d <= e.outer + 0.4) best = Math.max(best, d > e.outer + 0.1 ? (top * (e.outer + 0.4 - d)) / 0.3 : top - dropped(x, z) * Math.max(0, Math.min(1, (e.outer - d) / (e.outer - e.inner))));
  }
  if (best < JUNCTION_LIFT) for (const j of junctions()) if (Math.abs(x - j.x) < j.radius && Math.hypot(x - j.x, z - j.z) < j.radius) return JUNCTION_LIFT;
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

const nearJunction = (x: number, z: number, margin: number) =>
  junctions().some((j) => Math.hypot(x - j.x, z - j.z) < j.radius + margin);

/**
 * Roads as textured ribbons laid over the terrain; town roads get raised
 * pavements with a kerb, and every junction gets a plain asphalt patch so
 * the lane markings don't cross over each other. The road surfaces get
 * their own fine collider so cars drive on exactly what you see.
 */
export function buildRoads(renderer: WebGLRenderer, collision?: CollisionWorld): Group {
  const mats = {
    rural: roadMaterial(renderer, asphaltCanvas('rural')),
    town: roadMaterial(renderer, asphaltCanvas('town')),
    dirt: roadMaterial(renderer, dirtCanvas()),
    plain: roadMaterial(renderer, asphaltCanvas('plain')),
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
  ROADS.forEach((road, i) => {
    const secs = sections(road);
    const lift = LIFT + i * 0.01;
    const surface = new Mesh(strip(secs, -road.width / 2, road.width / 2, lift, lift, 0, 1), road.dirt ? mats.dirt : road.apron ? mats.plain : road.town ? mats.town : mats.rural);
    surface.receiveShadow = true;
    group.add(surface);
    surfaces.push(surface.geometry);
    // Collider only: a ramp from each edge down to the grass, so wheels roll on and off the road.
    if (collision) for (const [edge, out] of [[-road.width / 2, -road.width / 2 - EDGE_RAMP], [road.width / 2, road.width / 2 + EDGE_RAMP]] as const) {
      surfaces.push(strip(secs, edge < 0 ? out : edge, edge < 0 ? edge : out, edge < 0 ? -0.03 : lift, edge < 0 ? lift : -0.03, 0, 1));
    }
    secs.forEach((sec, k) => {
      if (secs[k + 1]) note(sec.p, secs[k + 1]!.p, road.width / 2, 0, lift, 0);
    });
    const pw = pavementWidth(road);
    if (pw > 0) {
      // Both pavements and their kerbs go down as one piece.
      const paving: BufferGeometry[] = [];
      for (const s of [-1, 1]) {
        const inner = (road.width / 2) * s;
        const outer = (road.width / 2 + pw) * s;
        const top = lift + PAVEMENT.kerb;
        // Pavement top, then the kerb face down to the road (both skip junctions).
        // Also left out wherever it would run across another road (shallow junctions, roads that merge).
        const at = (sec: Section, off: number) => [sec.p.x + sec.side.x * off, sec.p.z + sec.side.z * off] as const;
        const kept = secs.map(
          (sec) =>
            (!nearJunction(...at(sec, inner), 1.5) || atCrossing(...at(sec, inner))) &&
            ![inner, (inner + outer) / 2, outer].some((off) => onOtherCarriageway(...at(sec, off), i, 0.4)),
        );
        // Let down to a lip where a drive comes out.
        const lip = secs.map((sec) => top - dropped(...at(sec, inner)));
        const pave = strip(secs, s < 0 ? outer : inner, s < 0 ? inner : outer, s < 0 ? top : lip, s < 0 ? lip : top, s < 0 ? pw / TILE : 0, s < 0 ? 0 : pw / TILE, kept);
        const kerb = strip(secs, inner, inner, s < 0 ? lip : lift, s < 0 ? lift : lip, s < 0 ? 0 : -0.015, s < 0 ? -0.015 : 0, kept);
        paving.push(pave, kerb);
        // What you stand on is what you see: the kerb (sloped a little so wheels climb it), the paving, and off the back of it to the grass.
        if (collision) {
          surfaces.push(strip(secs, inner, inner + KERB_SLOPE * s, lift, lip, 0, 1, kept), pave);
          surfaces.push(strip(secs, outer, outer + PAVE_RAMP * s, top, -0.03, 0, 1, kept));
        }
        secs.forEach((sec, k) => {
          if (kept[k] && kept[k + 1]) note(sec.p, secs[k + 1]!.p, road.width / 2, road.width / 2 + pw, lift, s);
        });
      }
      add(paving, mats.pavement);
    }
  });
  // Junction patches, joined up by quarter of the map.
  const quarters: BufferGeometry[][] = [[], [], [], []];
  for (const j of junctions()) quarters[(j.x < 0 ? 0 : 1) + (j.z < 0 ? 0 : 2)]!.push(disc(j));
  for (const q of quarters) if (q.length > 0) add(q, mats.plain);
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
 * across, v along. Sections where `keep` is false are left out.
 */
function strip(secs: Section[], a: number, b: number, liftA: number | number[], liftB: number | number[], u0: number, u1: number, keep?: boolean[]): BufferGeometry {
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
    if (next && (!keep || (keep[i] && keep[i + 1]))) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A round asphalt patch draped over the terrain: rings of vertices round the centre. */
function disc(j: Junction): BufferGeometry {
  const rings = 4;
  const spokes = 24;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  pos.push(j.x, terrainHeight(j.x, j.z) + JUNCTION_LIFT, j.z);
  uv.push(0.5, 0.5);
  for (let r = 1; r <= rings; r++) {
    const rad = (j.radius * r) / rings;
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * Math.PI * 2;
      const x = j.x + Math.cos(a) * rad;
      const z = j.z + Math.sin(a) * rad;
      pos.push(x, terrainHeight(x, z) + JUNCTION_LIFT, z);
      uv.push(x / TILE, z / TILE);
    }
  }
  const at = (r: number, s: number) => (r === 0 ? 0 : 1 + (r - 1) * spokes + (s % spokes));
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < spokes; s++) {
      if (r === 0) idx.push(0, at(1, s + 1), at(1, s));
      else idx.push(at(r, s), at(r, s + 1), at(r + 1, s), at(r, s + 1), at(r + 1, s + 1), at(r + 1, s));
    }
  }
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

/** Street light spots along every road with pavements: on the pavement, facing the road, alternating sides, clear of junctions. */
export function streetLights(): { x: number; z: number; headingDeg: number }[] {
  const out: { x: number; z: number; headingDeg: number }[] = [];
  ROADS.forEach((road) => {
    const pw = pavementWidth(road);
    if (pw === 0) return;
    const secs = sections(road);
    let next = LIGHT_SPACING / 2;
    let flip = 1;
    for (const sec of secs) {
      if (sec.along < next) continue;
      next += LIGHT_SPACING;
      flip = -flip;
      const off = (road.width / 2 + pw - 0.5) * flip;
      const x = sec.p.x + sec.side.x * off;
      const z = sec.p.z + sec.side.z * off;
      if (nearJunction(x, z, 3) || noLamp(x, z) || onOtherCarriageway(x, z, ROADS.indexOf(road), 1.5)) continue;
      // Face the road: local −Z points back across to the centreline.
      out.push({ x, z, headingDeg: (Math.atan2(-sec.side.x * flip, sec.side.z * flip) * 180) / Math.PI });
    }
  });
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
 * with cracks, tar repairs and darker wheel tracks.
 *   rural  solid white edge lines and a dashed yellow centre line
 *   town   dashed white centre line (the kerbs mark the edges)
 *   plain  no markings (junction patches)
 */
function asphaltCanvas(kind: 'rural' | 'town' | 'plain'): HTMLCanvasElement {
  // Four times as fine across as the drawing's own units, so the grit is round, not stretched into streaks.
  const [cv, g] = canvas(512, 512);
  g.fillStyle = '#424242';
  g.fillRect(0, 0, 512, 512);
  speckle(g, 512, 512, 9000, 50, 84);
  g.scale(4, 1);
  if (kind !== 'plain') {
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
  if (kind === 'rural') {
    g.fillStyle = 'rgba(230,230,220,0.85)';
    g.fillRect(5, 0, 4, 512);
    g.fillRect(119, 0, 4, 512);
    g.fillStyle = 'rgba(230,195,70,0.85)';
    g.fillRect(62, 0, 4, 260);
  } else if (kind === 'town') {
    g.fillStyle = 'rgba(235,235,230,0.85)';
    g.fillRect(62, 0, 4, 200);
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
  return best;
}
