import { LATE } from './drawOrder';
import {
  CatmullRomCurve3,
  Vector3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  RepeatWrapping,
  type WebGLRenderer,
} from 'three';
import type { CollisionWorld } from '../physics/collision';
import { FLAT_ZONES, FOREST, HOUSES, BANK_HOLE, PARADE, PARK, PETROL, PITCH, pavementWidth, ROADS, SAFE_HOUSES, SPOONS, TERRACES, TUNNEL, type FlatZone } from './layout';
import { dressGround, drawPlan, type Worn } from './meadow';
import { roadCurve } from './roadCurve';
import { droppedAt, inPatch, roadShape } from './roadShape';

/** Terrain spans ±SIZE/2 on X and Z. */
const SIZE = 1400;
/** The last answers from terrainHeight, by spot. */
const MEMO = 4096;
const memoX = new Float64Array(MEMO).fill(NaN);
const memoZ = new Float64Array(MEMO).fill(NaN);
const memoH = new Float64Array(MEMO);
/** Grid cells per side (5 m cells). */
const SEGMENTS = 280;
/** Width of the blend from a flat zone back to natural terrain (m). */
const ZONE_BLEND = 25;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Natural rolling hills, plus a ring of higher hills around the edge of the map. */
function naturalHeight(x: number, z: number): number {
  let h =
    5 * Math.sin(x / 95 + 1.3) * Math.cos(z / 80 + 0.4) +
    3 * Math.sin((x + z) / 55 + 2.1) +
    1.4 * Math.sin(x / 23 - z / 31) * Math.cos(z / 27);
  h += smoothstep(380, 620, Math.hypot(x, z)) * 65;
  return h;
}

/**
 * Each zone's level is the ground height at its centre after the zones before it
 * are applied, so a small zone inside a big one (a gate inside the spawn area or
 * the warehouse) sits at the big zone's level instead of making a bump.
 */
const zoneHeights = new Map<FlatZone, number>();
for (const zone of FLAT_ZONES) zoneHeights.set(zone, heightWithZones(zone.x, zone.z, zoneHeights));

function heightWithZones(x: number, z: number, levels: Map<FlatZone, number>): number {
  let h = naturalHeight(x, z);
  // (The levels were put in in the zones' own order, so the first `size` of them are the ones worked out.)
  for (let i = 0, n = levels.size; i < n; i++) {
    const zone = FLAT_ZONES[i]!;
    const dx = x - zone.x;
    const dz = z - zone.z;
    if (zone.box) {
      const { hx, hz, blend } = zone.box;
      const out = Math.hypot(Math.max(0, Math.abs(dx) - hx), Math.max(0, Math.abs(dz) - hz));
      if (out < blend) h += (levels.get(zone)! - h) * (1 - smoothstep(0, blend, out));
      continue;
    }
    const far = zone.radius + ZONE_BLEND;
    const d2 = dx * dx + dz * dz;
    if (d2 >= far * far) continue;
    const level = levels.get(zone)!;
    const w = 1 - smoothstep(zone.radius, zone.radius + ZONE_BLEND, Math.sqrt(d2));
    if (w > 0) h += (level - h) * w;
  }
  return h;
}

/**
 * The tunnel's strip: the ground between its portals is graded to a straight
 * line from the height at one portal to the height at the other, so the road
 * through it runs straight and even, blending back to the land around it.
 */
const STRIP_BLEND = 20;
const stripA = heightWithZones(TUNNEL.a[0], TUNNEL.a[1], zoneHeights);
const stripB = heightWithZones(TUNNEL.b[0], TUNNEL.b[1], zoneHeights);

/** Height of the graded tunnel line at fraction t (0 = west portal, 1 = east portal). */
export function tunnelLevel(t: number): number {
  return stripA + (stripB - stripA) * Math.min(1, Math.max(0, t));
}

/** Ground height before the roads are smoothed in. */
function baseHeight(x: number, z: number): number {
  const h = heightWithZones(x, z, zoneHeights);
  const [ax, az] = TUNNEL.a;
  const dx = TUNNEL.b[0] - ax;
  const dz = TUNNEL.b[1] - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  const d = Math.hypot(x - (ax + t * dx), z - (az + t * dz));
  const w = 1 - smoothstep(TUNNEL.halfWidth, TUNNEL.halfWidth + STRIP_BLEND, d);
  return w > 0 ? h + (tunnelLevel(t) - h) * w : h;
}

/*
 * Roads: the ground under every road follows a smoothed profile along it
 * (heights averaged over about 25 m either way, so no little dips and rises
 * from the rolling hills) and is level across it, blending back into the
 * land a few metres off each edge. That's what makes the roads smooth to
 * drive on.
 */
const ROAD_STEP = 2.5;
/** Half-width of the averaging window along a road (m). */
const ROAD_SMOOTH = 25;
/** How far past a road's edge the ground blends back to the natural land (m). */
const ROAD_SHOULDER = 20;
const ROAD_CELL = 16;

interface RoadSample {
  x: number;
  z: number;
  /** Unit vector across the road. */
  sx: number;
  sz: number;
  h: number;
  half: number;
  road: number;
  /** Profile heights at the previous and next samples (for interpolating between them). */
  ph: number;
  nh: number;
  /** Spacing to those samples (m). */
  gap: number;
}

/** Level ground kept beside a road, clear of any building's bank (m). */
const VERGE = 1;
/** How far the last spot asked about was from the nearest road's edge (m). */
let roadEdge = Infinity;

const roadGrid = new Map<number, RoadSample[]>();
/** For each grid cell, the samples of each road within reach of it (worked out the first time it's asked for). */
const nearCache = new Map<number, RoadSample[][]>();
const cellKey = (cx: number, cz: number) => (cx + 1000) * 4000 + (cz + 1000);

ROADS.forEach((road, ri) => {
  const curve = roadCurve(road);
  const n = Math.max(2, Math.ceil(curve.getLength() / ROAD_STEP));
  const pts = curve.getSpacedPoints(n);
  const raw = pts.map((p) => baseHeight(p.x, p.z));
  const k = Math.round(ROAD_SMOOTH / ROAD_STEP);
  const smooth: number[] = [];
  const made: RoadSample[] = [];
  pts.forEach((p, i) => {
    // Weighted (triangular) average of the heights along the road around this point.
    let sum = 0;
    let wsum = 0;
    for (let j = -k; j <= k; j++) {
      let idx = i + j;
      if (road.loop) idx = (idx + pts.length) % pts.length;
      else if (idx < 0 || idx >= pts.length) continue;
      const w = k + 1 - Math.abs(j);
      sum += raw[idx]! * w;
      wsum += w;
    }
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    smooth.push(sum / wsum);
    const sample: RoadSample = { x: p.x, z: p.z, sx: -dz / len, sz: dx / len, h: 0, half: road.width / 2 + (pavementWidth(road) > 0 ? pavementWidth(road) + 0.2 : 0.6), road: ri, ph: 0, nh: 0, gap: curve.getLength() / n };
    made.push(sample);
    const key = cellKey(Math.floor(p.x / ROAD_CELL), Math.floor(p.z / ROAD_CELL));
    const list = roadGrid.get(key) ?? [];
    list.push(sample);
    roadGrid.set(key, list);
  });
  made.forEach((m, i) => {
    const last = made.length - 1;
    m.h = smooth[i]!;
    m.ph = smooth[road.loop ? (i - 1 + last) % last : Math.max(0, i - 1)]!;
    m.nh = smooth[road.loop ? (i + 1) % last : Math.min(last, i + 1)]!;
  });
});

/**
 * Level pads under buildings. The road banks reach far out to each side, and on a slope they
 * tilted the ground under the houses beside them (a back wall buried, a front left hanging), so
 * each building's footprint is graded flat at the height the ground had at its middle, easing
 * back into the land around it over `blend` metres. Front gardens and forecourts are left out,
 * so they slope gently down or up to the pavement.
 */
export interface Pad {
  x: number;
  z: number;
  /** Unit vectors of the pad's local X and Z axes. */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  blend: number;
  level: number;
}

function pad(x: number, z: number, headingDeg: number, x0: number, x1: number, z0: number, z1: number, blend: number): Pad {
  const a = (-headingDeg * Math.PI) / 180;
  // Local X is (cos a, −sin a) and local Z is (sin a, cos a), matching StaticBuilder.setFrame.
  return { x, z, ax: Math.cos(a), az: -Math.sin(a), bx: Math.sin(a), bz: Math.cos(a), x0, x1, z0, z1, blend, level: roadedHeight(x, z) };
}

export const PADS: Pad[] = [
  // Terraces: the houses (8 m deep, front at local −4) and their back gardens.
  ...TERRACES.map((t) => pad(t.x, t.z, t.headingDeg, -t.houses * 2.6 - 0.4, t.houses * 2.6 + 0.4, -4.4, 10.5, 3)),
  ...HOUSES.map((h) => pad(h.x, h.z, h.headingDeg, -5.5, 5.5, -5.5, 5.5, 3)),
  // The shop parade and the Coach and Horses joined on at its +X end, with the beer garden behind.
  pad(PARADE.x, PARADE.z, PARADE.headingDeg, -12.4, 30.4, -5.8, 15.2, 2),
  // Safe houses (zombie mode boards them up).
  ...SAFE_HOUSES.map((h) => pad(h.x, h.z, h.headingDeg, -7.8, 7.8, -9, 5.8, 3)),
  // The park, the petrol station, and the cage pitch with its changing rooms.
  pad(PARK.x, PARK.z, 0, -27, 25, -25.6, 22.1, 4.8),
  pad(PETROL.x, PETROL.z, 0, -14.6, 15, -15.6, 15.6, 6),
  pad(PITCH.x, PITCH.z, 0, -22.4, 32, -17, 15.4, 6),
  // Spoons, with its entrance steps.
  pad(SPOONS.x, SPOONS.z, SPOONS.headingDeg, -11.4, 11.4, -12.2, 10.4, 2),
];
const PAD_REACH = 26;
const LAKE_BOWLS = [[PARK.x - 11, PARK.z - 2.7], [PARK.x + 10, PARK.z - 0.3]] as const;

/*
 * The ridge the tunnel goes through: a grassy spur running down off the northern hills and across
 * the road. The ground here rises to it everywhere except along the road itself, which stays at
 * road level in a cutting; over the tunnel the cutting is roofed with a lid of the same grass
 * (structures/tunnel.ts), so from outside it's one hill.
 */
const TUN_LEN = Math.hypot(TUNNEL.b[0] - TUNNEL.a[0], TUNNEL.b[1] - TUNNEL.a[1]);
const TUN_UX = (TUNNEL.b[0] - TUNNEL.a[0]) / TUN_LEN;
const TUN_UZ = (TUNNEL.b[1] - TUNNEL.a[1]) / TUN_LEN;
/** How high the ridge stands over the land it crosses (m). */
const RIDGE = 23;
/** The cutting: flat out to this far from the road's middle, up to the full slope by CUT_TOP. */
const CUT_FLOOR = 8.5;
export const CUT_TOP = 25;

/** Where (x, z) is along the tunnel (m from the west portal) and across it (m, + = south side). */
export function tunnelFrame(x: number, z: number): { s: number; d: number } {
  const dx = x - TUNNEL.a[0];
  const dz = z - TUNNEL.a[1];
  return { s: dx * TUN_UX + dz * TUN_UZ, d: dz * TUN_UX - dx * TUN_UZ };
}

/** How far the ridge lifts the land at a spot, before the cutting is taken out. */
function ridgeLift(s: number, d: number): number {
  if (s < -40 || s > TUN_LEN + 40 || d > 95 || d < -190) return 0;
  // Its flanks wander a little, so it isn't a loaf.
  const wob = 7 * Math.sin(d / 23 + 0.7) + 4 * Math.sin(d / 11);
  const w = Math.abs(d) < CUT_TOP ? 0 : Math.min(1, (Math.abs(d) - CUT_TOP) / 20);
  const along = smoothstep(-23 - wob * w, 28 + 8 * w, s) * smoothstep(-23 + wob * w, 28 + 8 * w, TUN_LEN - s);
  // Down to nothing on the town side; the other way it runs on into the hills behind.
  const across = d > 0 ? 1 - smoothstep(12, 78 + 8 * Math.sin(s / 31), d) : 1 - 0.9 * smoothstep(40, 185, -d);
  const knolls = 1 + 0.12 * Math.sin(s / 27 + 1) * Math.cos(d / 33) + 0.06 * Math.sin(s / 11 + d / 14);
  return RIDGE * along * across * knolls;
}

/** The hill's surface at (x, z) over the tunnel: the lid's own height, null when not over it. */
export function lidHeight(x: number, z: number): number | null {
  const { s, d } = tunnelFrame(x, z);
  return s < 0 || s > TUN_LEN || Math.abs(d) > CUT_TOP ? null : lidAt(s, d);
}

/** Height of the lid at `s` along and `d` across. */
export function lidAt(s: number, d: number): number {
  const x = TUNNEL.a[0] + TUN_UX * s - TUN_UZ * d;
  const z = TUNNEL.a[1] + TUN_UZ * s + TUN_UX * d;
  return workOutHeight(x, z, true);
}

/** The top of the ground at (x, z), counting the hill over the tunnel (trees, grass, poles stand on this). */
export function surfaceHeight(x: number, z: number): number {
  return lidHeight(x, z) ?? terrainHeight(x, z);
}

/**
 * The ground is drawn (and driven on) in 5 m triangles, so on a tight bend or beside a steep bank
 * a corner of one can stand up through a road. Wherever that happens its corners are let down until
 * the road's clear: how far, by grid corner.
 */
let trims: Map<number, number> | null = null;
function trimmed(): Map<number, number> {
  if (trims) return trims;
  trims = new Map();
  const clear = 0.03;
  for (let pass = 0; pass < 6; pass++) {
    let any = false;
    ROADS.forEach((road, ri) => {
      const curve = roadCurve(road);
      const pts = curve.getSpacedPoints(Math.max(2, Math.ceil(curve.getLength() / ROAD_STEP)));
      const edge = road.width / 2;
      const walk = pavementWidth(road);
      // The carriageway, and a pavement either side (a kerb higher).
      const strips = [[-edge, edge, 0.1 + ri * 0.01]];
      if (walk > 0) strips.push([-edge - walk, -edge, 0.25 + ri * 0.01], [edge, edge + walk, 0.25 + ri * 0.01]);
      for (const [from, to, lift] of strips as [number, number, number][]) for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i]!;
        const q = pts[i + 1]!;
        const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
        const sx = -(q.z - p.z) / len;
        const sz = (q.x - p.x) / len;
        const lp = terrainHeight(p.x + sx * from, p.z + sz * from);
        const rp = terrainHeight(p.x + sx * to, p.z + sz * to);
        const lq = terrainHeight(q.x + sx * from, q.z + sz * from);
        const rq = terrainHeight(q.x + sx * to, q.z + sz * to);
        for (const f of [0, 0.5]) {
          for (let k = 0; k <= 6; k++) {
            const g = k / 6;
            const x = p.x + (q.x - p.x) * f + sx * (from + (to - from) * g);
            const z = p.z + (q.z - p.z) * f + sz * (from + (to - from) * g);
            if (letDown(x, z, (lp * (1 - f) + lq * f) * (1 - g) + (rp * (1 - f) + rq * f) * g + lift - clear)) any = true;
          }
        }
      }
    });
    // And the junctions, corners and all.
    for (const [x, z, lift] of junctionSpots()) if (letDown(x, z, terrainHeight(x, z) + lift - clear)) any = true;
    if (!any) break;
  }
  return trims;
}
/** How far out you can go before you're turned back (m from the middle, each way). */
export const EDGE = SIZE / 2 - 25;

/** Let the ground down at (x, z) if it stands above `top`. */
function letDown(x: number, z: number, top: number): boolean {
  const over = drawnHeight(x, z) - top;
  if (over <= 0) return false;
  const c = SIZE / SEGMENTS;
  const ci = Math.floor((x + SIZE / 2) / c);
  const cj = Math.floor((z + SIZE / 2) / c);
  const near = (x + SIZE / 2) / c - ci + (z + SIZE / 2) / c - cj <= 1;
  for (const [a, b] of [near ? [0, 0] : [1, 1], [1, 0], [0, 1]] as const) {
    const key = (cj + b) * (SEGMENTS + 1) + ci + a;
    trims!.set(key, (trims!.get(key) ?? 0) + over);
  }
  return true;
}

/** Spots all over every junction, and how high its surface is there above the ground. */
let spots: [number, number, number][] | null = null;
function junctionSpots(): [number, number, number][] {
  if (spots) return spots;
  spots = [];
  for (const p of roadShape().patches) {
    for (let x = p.x0; x < p.x1; x += 1.25) for (let z = p.z0; z < p.z1; z += 1.25) {
      const at = inPatch(p, x, z);
      if (at.past < 0 && at.f < 0) spots.push([x, z, at.lift]);
    }
    for (const kerb of p.kerbs) for (const k of kerb) for (const f of [0, 0.5, 1]) {
      const { down, right } = droppedAt(k.x, k.z);
      spots.push([k.x + k.nx * k.walk * f, k.z + k.nz * k.walk * f, k.lift + 0.15 - 0.125 * down * (right ? 1 : 1 - f)]);
    }
  }
  return spots;
}
/** Height of the ground's grid corner (i along X, j along Z). */
function cornerHeight(i: number, j: number): number {
  return terrainHeight((i * SIZE) / SEGMENTS - SIZE / 2, (j * SIZE) / SEGMENTS - SIZE / 2) - (trimmed().get(j * (SEGMENTS + 1) + i) ?? 0);
}

/** Height of the ground as drawn: straight across each 5 m triangle, so anything laid on it hugs it. */
export function drawnHeight(x: number, z: number): number {
  const c = SIZE / SEGMENTS;
  const i = Math.floor((x + SIZE / 2) / c);
  const j = Math.floor((z + SIZE / 2) / c);
  const x0 = i * c - SIZE / 2;
  const z0 = j * c - SIZE / 2;
  const fx = (x - x0) / c;
  const fz = (z - z0) / c;
  const b = cornerHeight(i, j + 1);
  const d = cornerHeight(i + 1, j);
  if (fx + fz <= 1) {
    const a = cornerHeight(i, j);
    return a + (d - a) * fx + (b - a) * fz;
  }
  const e = cornerHeight(i + 1, j + 1);
  return e + (b - e) * (1 - fx) + (d - e) * (1 - fz);
}

/** Ground height at (x, z), including flattened zones, the smoothed roads and the building pads. Use this to place anything on the ground. */
export function terrainHeight(x: number, z: number): number {
  // Much of the town stands still and asks about the same spot every frame: the last answers are kept.
  const slot = ((Math.imul(Math.floor(x * 64), 73856093) ^ Math.imul(Math.floor(z * 64), 19349663)) >>> 0) % MEMO;
  if (memoX[slot] === x && memoZ[slot] === z) return memoH[slot]!;
  memoX[slot] = x;
  memoZ[slot] = z;
  return (memoH[slot] = workOutHeight(x, z));
}

function workOutHeight(x: number, z: number, whole = false): number {
  let h = roadedHeight(x, z);
  const verge = roadEdge;
  const { s, d } = tunnelFrame(x, z);
  const lift = ridgeLift(s, d);
  // Out past each portal the cutting opens out, so its banks lie back from the road.
  const open = Math.max(0, -s, s - TUN_LEN) * 0.35;
  if (lift > 0) h += whole ? lift : lift * smoothstep(CUT_FLOOR + open, CUT_TOP + open, Math.abs(d));
  let bestW = 0;
  let bestLevel = 0;
  for (const p of PADS) {
    const dx = x - p.x;
    const dz = z - p.z;
    if (Math.abs(dx) > PAD_REACH + p.x1 - p.x0 || Math.abs(dz) > PAD_REACH + p.x1 - p.x0) continue;
    const lx = dx * p.ax + dz * p.az;
    const lz = dx * p.bx + dz * p.bz;
    const ox = Math.max(p.x0 - lx, 0, lx - p.x1);
    const oz = Math.max(p.z0 - lz, 0, lz - p.z1);
    const out = Math.hypot(ox, oz);
    if (out >= p.blend) continue;
    // Where two pads' edges meet, the one we're further inside wins (so a neighbour's back garden can't tilt a house).
    // (With a road close by, the bank has to be done by the verge, or it would stand up through the tarmac.)
    // And a plot's corner that comes right up to a road gives way to it.
    const w = (1 - smoothstep(0, Math.min(p.blend, Math.max(0.01, out + verge - VERGE)), out)) * smoothstep(-1.5, 2.5, verge);
    if (w > bestW) {
      bestW = w;
      bestLevel = p.level;
    }
  }
  if (bestW > 0) h += (bestLevel - h) * bestW;
  // The bed of the park's lake: two shallow bowls, well inside the shore.
  for (const [cx, cz] of LAKE_BOWLS) {
    const r = Math.hypot(x - cx, z - cz);
    if (r < 6) h -= 0.85 * (1 - smoothstep(1.5, 6, r));
  }
  return h;
}

function samplesNear(cx: number, cz: number): RoadSample[][] {
  const key = cellKey(cx, cz);
  let near = nearCache.get(key);
  if (near) return near;
  const byRoad = new Map<number, RoadSample[]>();
  // Two cells either way: the shoulders reach up to ~27 m from a road's middle.
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      for (const s of roadGrid.get(cellKey(cx + i, cz + j)) ?? []) {
        const list = byRoad.get(s.road);
        if (list) list.push(s);
        else byRoad.set(s.road, [s]);
      }
    }
  }
  near = [...byRoad.values()];
  nearCache.set(key, near);
  return near;
}

/** Ground height with the flattened zones and the smoothed roads, before the building pads. */
function roadedHeight(x: number, z: number): number {
  const h = baseHeight(x, z);
  const cx = Math.floor(x / ROAD_CELL);
  const cz = Math.floor(z / ROAD_CELL);
  // Each road near here pulls the ground towards its profile (nearest sample per road).
  const near = samplesNear(cx, cz);
  roadEdge = Infinity;
  if (near.length === 0) return h;
  let pull = 0;
  let wsum = 0;
  for (const samples of near) {
    let s = samples[0]!;
    let sd = Infinity;
    for (const q of samples) {
      const d = (q.x - x) * (q.x - x) + (q.z - z) * (q.z - z);
      if (d < sd) {
        sd = d;
        s = q;
      }
    }
    const along = (x - s.x) * s.sz - (z - s.z) * s.sx;
    // Distance off the road: sideways, plus how far past a road's end we are.
    const across = Math.hypot((x - s.x) * s.sx + (z - s.z) * s.sz, Math.max(0, Math.abs(along) - s.gap));
    roadEdge = Math.min(roadEdge, across - s.half);
    // Half eased, half straight: a long even bank rather than a steep one in the middle.
    const lin = Math.min(1, Math.max(0, (across - s.half) / ROAD_SHOULDER));
    const w = 1 - (0.5 * lin + 0.5 * smoothstep(s.half, s.half + ROAD_SHOULDER, across));
    // Along the road, interpolate between this sample and the next one either side.
    const f = Math.min(1, Math.abs(along) / s.gap);
    const level = s.h + ((along > 0 ? s.nh : s.ph) - s.h) * f;
    pull += (level - h) * w;
    wsum += w;
  }
  return wsum > 1 ? h + pull / wsum : h + pull;
}

const GRASS = new Color(0x58702f);
const LUSH = new Color(0x4a6a26);
const LAWN = new Color(0x527a2c);
const DRY = new Color(0x948a5c);
const STRAW = new Color(0x8f8a4a);
const DARK = new Color(0x3a4f26);
/** The fields round the edge of the map: pasture, hay, barley, fresh plough, rough grazing. */
const CROPS = [0x5c7a30, 0x8d8a48, 0x46662a, 0x7a6a44, 0x6d7d3a, 0x9a9150].map((c) => new Color(c));
const HEATHER = new Color(0x5d5038);
/** The rings and spokes the fields are cut into (hedged by countryside.ts). */
export const FIELDS = { inner: 325, middle: 395, outer: 465, spokes: 22 };
/** Angle of spoke `i` where it crosses radius `r`: they bend, so the fields aren't slices of cake. */
export const spokeAngle = (i: number, r: number): number => ((i + 0.3 * Math.sin(i * 2.4)) / FIELDS.spokes) * Math.PI * 2 + 0.0011 * (r - 325) * Math.sin(i * 1.7);

function farmland(x: number, z: number, r: number, out: Color): void {
  if (r > FIELDS.outer) {
    // Open moor above the fields: heather in big loose drifts.
    const drift = 0.5 + 0.3 * Math.sin(x / 47 + Math.sin(z / 39) * 1.6) + 0.2 * Math.sin(z / 21 - x / 33);
    out.lerp(HEATHER, smoothstep(FIELDS.outer, FIELDS.outer + 60, r) * smoothstep(0.35, 0.85, drift) * 0.6);
    return;
  }
  if (r < FIELDS.inner) return;
  let i = 0;
  const a = (Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2);
  while (i < FIELDS.spokes && a > spokeAngle(i, r)) i++;
  i %= FIELDS.spokes;
  const crop = CROPS[(i * 7 + (r > FIELDS.middle ? 3 : 0)) % CROPS.length]!;
  // The hill the tunnel's in stays rough grass.
  const { s, d } = tunnelFrame(x, z);
  if (ridgeLift(s, d) > 1) return;
  // Faint rows across each field.
  out.lerp(crop, 0.6 + 0.08 * Math.sin((x * Math.cos(i) + z * Math.sin(i)) / 3.2));
}
const SOIL = new Color(0x6a5a3e);

/**
 * The ground's colour at (x, z), height y: green grass in big lush and
 * yellowing patches, drier and strawier on high ground, darker under the
 * forest, with the odd worn, earthy patch. (The grass tufts match it.)
 */
export function groundColour(x: number, z: number, y: number, out: Color): Color {
  const patch = 0.5 + 0.5 * Math.sin(x / 17 + Math.cos(z / 13)) * Math.cos(z / 19 - x / 29);
  const lush = 0.5 + 0.5 * Math.sin(x / 41 - z / 53) * Math.sin(z / 37 + x / 61);
  const fine = 0.5 + 0.5 * Math.sin(x / 5.3 + Math.sin(z / 4.1)) * Math.cos(z / 6.7 - x / 7.9);
  out.copy(GRASS).lerp(LUSH, lush * 0.7);
  out.lerp(STRAW, Math.max(0, patch - 0.55) * 0.9 + fine * 0.08);
  out.lerp(DRY, Math.min(1, Math.max(0, y / 40)) * 0.7);
  const r = Math.hypot(x, z);
  const worn = Math.max(0, Math.sin(x / 23 + 1.3) * Math.sin(z / 29 - 0.7) - 0.82) * 4 * (1 - smoothstep(200, 300, r));
  if (r > 300) farmland(x, z, r, out);
  out.lerp(SOIL, Math.min(0.6, worn));
  // The park's lawns are watered and mown.
  out.lerp(LAWN, 0.85 * (1 - smoothstep(24, 32, Math.max(Math.abs(x - PARK.x), Math.abs(z - PARK.z)))));
  const inForest = 1 - smoothstep(FOREST.radius * 0.6, FOREST.radius * 1.2, Math.hypot(x - FOREST.x, z - FOREST.z));
  return out.lerp(DARK, inForest * 0.7);
}

/** The ground's own grass material, for the hill over the tunnel (made by buildTerrain). */
export let groundMaterial: MeshLambertMaterial;

/** Short cuts people have trodden across the grass, corner to corner. */
const SHORT_CUTS: [number, number][][] = [
  // Over the field behind the south street, between the two rows on the base road; and a branch to the bando's lane.
  [[92, 77], [97, 92], [99, 104], [110, 114], [113, 124], [113.5, 138]],
  [[99, 104], [111, 99], [126, 96], [139, 97]],
  // From the start area through to the south street, and across to the forest track.
  [[6, 58], [18, 68], [32, 78], [44, 79.5], [55, 79.5]],
  [[-4, 74], [-18, 66], [-36, 58], [-60, 48]],
  // Round the front of the police station, from the town road to the warehouse road.
  [[-56, -46], [-38, -50], [-14, -51], [6, -53], [20, -56]],
  [[-54, -34], [-36, -22], [-14, -14], [6, -8], [19, -2]],
  // Between the houses on the cross street, down past the petrol station, and out over the big field.
  [[96.5, -43], [95.5, -27], [84, -22], [72, -4], [62, 16], [48, 38]],
  [[95.5, -27], [108, -18], [128, -14], [152, 0], [172, 28], [184, 66]],
  // Round the west side of the houses to the ring road.
  [[-206, 20], [-190, 30], [-168, 34], [-140, 34], [-112, 14]],
  // From gate to gate between the four detached houses.
  [[-154.5, -53], [-150, -61], [-151, -77], [-159.2, -88]],
  [[-151, -70], [-143, -80], [-132, -87], [-117, -88], [-103.5, -92]],
  [[-117, -88], [-111, -74], [-101.5, -53]],
];

/** Where the grass is trodden, and where it's kept short: read by meadow.ts. */
function wornPlaces(): Worn[] {
  const out: Worn[] = [];
  for (const road of ROADS) {
    const curve = roadCurve(road);
    const pts = curve.getSpacedPoints(Math.max(2, Math.ceil(curve.getLength() / 3))).map((p) => [p.x, p.z] as const);
    const walk = pavementWidth(road);
    // A scuffed strip along a pavement's back edge; a wider, rougher one beside a track.
    out.push({ pts, half: road.width / 2 + walk, soft: road.dirt ? 2.6 : 1.5, wear: road.dirt ? 0.8 : 0.62, kept: road.dirt ? 0 : 1 });
  }
  for (const p of PADS) {
    const at = (lx: number, lz: number) => [p.x + lx * p.ax + lz * p.bx, p.z + lx * p.az + lz * p.bz] as const;
    // Bare along the foot of the walls, and lawn round about.
    out.push({ pts: [at(p.x0, p.z0), at(p.x1, p.z0), at(p.x1, p.z1), at(p.x0, p.z1)], half: 0.3, soft: 1.5, wear: 0.6, kept: 1, loop: true });
    const mid = (p.z0 + p.z1) / 2;
    out.push({ pts: [at(p.x0 + 4, mid), at(p.x1 - 4, mid)], half: (p.z1 - p.z0) / 2, soft: 1, wear: 0, kept: 1 });
  }
  for (const line of SHORT_CUTS) {
    // They wander a little.
    const c = new CatmullRomCurve3(line.map(([x, z]) => new Vector3(x, 0, z)));
    const pts = c.getSpacedPoints(Math.ceil(c.getLength() / 2)).map((v, i) => [v.x + Math.sin(i * 0.9) * 0.35, v.z + Math.cos(i * 1.1) * 0.35] as const);
    out.push({ pts, half: 0.35, soft: 1.15, wear: 0.95, kept: 0.5 });
  }
  return out;
}

/** Ground tiles per side: each is drawn (or skipped when off screen) on its own. */
const TILES = 7;

/** Builds the ground (as TILES × TILES tiles) and its matching triangle-mesh collider. */
export function buildTerrain(renderer: WebGLRenderer, collision: CollisionWorld): Group {
  const geo = new PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position') as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = cornerHeight(i % (SEGMENTS + 1), Math.floor(i / (SEGMENTS + 1)));
    pos.setY(i, y);
    groundColour(x, z, y, c);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const tex = new CanvasTexture(grassCanvas());
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(SIZE / 5, SIZE / 5);
  tex.minFilter = LinearMipmapLinearFilter;
  // 8× is as sharp as 16× to the eye at these angles, for less texture work on the whole ground.
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const material = new MeshLambertMaterial({ map: tex, vertexColors: true });
  drawPlan(wornPlaces());
  dressGround(material);
  groundMaterial = material;
  const group = new Group();
  for (let ty = 0; ty < TILES; ty++) {
    for (let tx = 0; tx < TILES; tx++) {
      const mesh = new Mesh(terrainTile(geo, tx, ty), material);
      mesh.receiveShadow = true;
      mesh.renderOrder = LATE.ground;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  }
  group.add(...buildBeyond(material));
  group.matrixAutoUpdate = false;

  const index = geo.getIndex();
  if (!index) throw new Error('terrain geometry has no index');
  // (Six to a cell.)
  const solid = index.array.filter((_: number, k: number) => {
    const cell = Math.floor(k / 6);
    return !dugOut(cell % SEGMENTS, Math.floor(cell / SEGMENTS));
  });
  collision.addTrimesh(new Float32Array(pos.array), new Uint32Array(solid));
  return group;
}

/** How far the hills carry on past the edge, out into the haze (m): square rings, wider and wider apart. */
const BEYOND = [-3, 0, 12, 35, 80, 160, 300, 520, 800];

/** The land beyond the map: nothing but hills, coarser the further off, one piece a side. You can't get there (see EDGE). */
function buildBeyond(material: MeshLambertMaterial): Mesh[] {
  const n = 140;
  const half = SIZE / 2;
  const c = new Color();
  return [0, 1, 2, 3].map((side) => {
    const pos: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    BEYOND.forEach((out, r) => {
      const k = (half + out) / half;
      for (let i = 0; i <= n; i++) {
        const a = (-half + (i * SIZE) / n) * k;
        const e = half * k;
        const [x, z] = side === 0 ? [a, -e] : side === 1 ? [e, a] : side === 2 ? [-a, e] : [-e, -a];
        // Tucked just under the ground at the join.
        const y = out < 0 ? drawnHeight(x, z) - 0.6 : out === 0 ? drawnHeight(Math.max(-half + 0.01, Math.min(half - 0.01, x)), Math.max(-half + 0.01, Math.min(half - 0.01, z))) - 0.03 : terrainHeight(x, z);
        pos.push(x, y, z);
        groundColour(x, z, y, c).toArray(col, col.length);
        uv.push(x / SIZE + 0.5, 0.5 - z / SIZE);
        if (r && i) {
          const p = r * (n + 1) + i;
          idx.push(p - n - 2, p - 1, p - n - 1, p - n - 1, p - 1, p);
        }
      }
    });
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    geo.setIndex(idx.reverse());
    geo.computeVertexNormals();
    const mesh = new Mesh(geo, material);
    mesh.renderOrder = LATE.ground;
    mesh.matrixAutoUpdate = false;
    return mesh;
  });
}

/** Is this cell of the ground dug away, for a cellar? */
function dugOut(i: number, j: number): boolean {
  const x = -SIZE / 2 + (i + 0.5) * (SIZE / SEGMENTS);
  const z = -SIZE / 2 + (j + 0.5) * (SIZE / SEGMENTS);
  return x > BANK_HOLE.x0 && x < BANK_HOLE.x1 && z > BANK_HOLE.z0 && z < BANK_HOLE.z1;
}

/**
 * One tile of the whole ground grid: its vertices copied out (positions,
 * normals worked out across the whole ground so the tiles meet seamlessly,
 * texture coordinates and colours), with triangles made the same way as the
 * plane they came from.
 */
function terrainTile(full: BufferGeometry, tx: number, ty: number): BufferGeometry {
  const per = SEGMENTS / TILES;
  const row = SEGMENTS + 1;
  const side = per + 1;
  const geo = new BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const src = full.getAttribute(name) as BufferAttribute;
    const k = src.itemSize;
    const out = new Float32Array(side * side * k);
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const from = ((ty * per + j) * row + tx * per + i) * k;
        out.set((src.array as Float32Array).subarray(from, from + k), (j * side + i) * k);
      }
    }
    geo.setAttribute(name, new BufferAttribute(out, k));
  }
  const index: number[] = [];
  for (let j = 0; j < per; j++) {
    for (let i = 0; i < per; i++) {
      if (dugOut(tx * per + i, ty * per + j)) continue;
      const a = j * side + i;
      const b = (j + 1) * side + i;
      const c = (j + 1) * side + i + 1;
      const d = j * side + i + 1;
      index.push(a, b, d, b, c, d);
    }
  }
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * The ground texture tile: a mat of short grass blades (light strokes in a
 * few tints over a mid ground, with darker gaps and the odd clover leaf and
 * dry stalk), near white overall so the vertex colours supply the green.
 */
function grassCanvas(): HTMLCanvasElement {
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = '#bfc2b4';
  g.fillRect(0, 0, size, size);
  // Darker soil showing between the blades.
  for (let i = 0; i < 900; i++) {
    const v = 120 + Math.floor(Math.random() * 40);
    g.fillStyle = `rgba(${v},${v - 4},${v - 14},0.5)`;
    g.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  // Blades: short strokes leaning every which way, tips lighter, wrapped at the edges so it tiles.
  g.lineCap = 'round';
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 4 + Math.random() * 9;
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
    const v = 175 + Math.floor(Math.random() * 80);
    const tint = Math.random();
    // Mostly neutral, some a touch yellow, some a touch blue-green.
    const r = tint < 0.2 ? v + 8 : tint > 0.85 ? v - 14 : v;
    const b = tint < 0.2 ? v - 22 : tint > 0.85 ? v - 2 : v - 8;
    g.strokeStyle = `rgb(${Math.min(255, r)},${Math.min(255, v + 4)},${Math.max(0, b)})`;
    g.lineWidth = 0.8 + Math.random() * 1.1;
    for (const ox of [0, -size, size]) {
      for (const oy of [0, -size, size]) {
        if ((ox && x > 16 && x < size - 16) || (oy && y > 16 && y < size - 16)) continue;
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
        g.stroke();
      }
    }
  }
  // Clover and dry stalks.
  for (let i = 0; i < 140; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    g.fillStyle = 'rgba(150,175,140,0.8)';
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.arc(x + Math.cos(k * 2.1) * 2.2, y + Math.sin(k * 2.1) * 2.2, 2, 0, Math.PI * 2);
      g.fill();
    }
  }
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = 'rgba(245,232,190,0.7)';
    g.lineWidth = 1;
    const x = Math.random() * size;
    const y = Math.random() * size;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 10, y + (Math.random() - 0.5) * 10);
    g.stroke();
  }
  return cv;
}
