import {
  BufferAttribute,
  CanvasTexture,
  Color,
  LinearMipmapLinearFilter,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  RepeatWrapping,
  type WebGLRenderer,
} from 'three';
import type { CollisionWorld } from '../physics/collision';
import { FLAT_ZONES, FOREST, pavementWidth, ROADS, TUNNEL, type FlatZone } from './layout';
import { roadCurve } from './roadCurve';

/** Terrain spans ±SIZE/2 on X and Z. */
const SIZE = 1400;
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
  for (const [zone, level] of levels) {
    const w = 1 - smoothstep(zone.radius, zone.radius + ZONE_BLEND, Math.hypot(x - zone.x, z - zone.z));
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
const ROAD_SHOULDER = 7;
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

const roadGrid = new Map<number, RoadSample[]>();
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

/** Ground height at (x, z), including flattened zones and the smoothed roads. Use this to place anything on the ground. */
export function terrainHeight(x: number, z: number): number {
  const h = baseHeight(x, z);
  const cx = Math.floor(x / ROAD_CELL);
  const cz = Math.floor(z / ROAD_CELL);
  // Each road near here pulls the ground towards its profile (nearest sample per road).
  const best = new Map<number, { s: RoadSample; d: number }>();
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const list = roadGrid.get(cellKey(cx + i, cz + j));
      if (!list) continue;
      for (const s of list) {
        const d = (s.x - x) ** 2 + (s.z - z) ** 2;
        const cur = best.get(s.road);
        if (!cur || d < cur.d) best.set(s.road, { s, d });
      }
    }
  }
  if (best.size === 0) return h;
  let pull = 0;
  let wsum = 0;
  for (const { s } of best.values()) {
    const along = (x - s.x) * s.sz - (z - s.z) * s.sx;
    // Distance off the road: sideways, plus how far past a road's end we are.
    const across = Math.hypot((x - s.x) * s.sx + (z - s.z) * s.sz, Math.max(0, Math.abs(along) - s.gap));
    const w = 1 - smoothstep(s.half, s.half + ROAD_SHOULDER, across);
    // Along the road, interpolate between this sample and the next one either side.
    const f = Math.min(1, Math.abs(along) / s.gap);
    const level = s.h + ((along > 0 ? s.nh : s.ph) - s.h) * f;
    pull += (level - h) * w;
    wsum += w;
  }
  return wsum > 1 ? h + pull / wsum : h + pull;
}

/** Builds the ground mesh and its matching triangle-mesh collider. */
export function buildTerrain(renderer: WebGLRenderer, collision: CollisionWorld): Mesh {
  const geo = new PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position') as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  // Muted, dry olive tones for a military-training-ground look.
  const grass = new Color(0x5f7038);
  const dry = new Color(0x948a5c);
  const dark = new Color(0x3d5129);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = terrainHeight(x, z);
    pos.setY(i, y);
    // Patchy colour: drier on high ground, darker under the forest.
    const patch = 0.5 + 0.5 * Math.sin(x / 17 + Math.cos(z / 13)) * Math.cos(z / 19 - x / 29);
    c.copy(grass).lerp(dry, Math.min(1, Math.max(0, y / 40)) * 0.8 + patch * 0.2);
    const inForest = 1 - smoothstep(FOREST.radius * 0.6, FOREST.radius * 1.2, Math.hypot(x - FOREST.x, z - FOREST.z));
    c.lerp(dark, inForest * 0.7);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const tex = new CanvasTexture(grassCanvas());
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(SIZE / 6, SIZE / 6);
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const mesh = new Mesh(geo, new MeshLambertMaterial({ map: tex, vertexColors: true }));
  mesh.receiveShadow = true;

  const index = geo.getIndex();
  if (!index) throw new Error('terrain geometry has no index');
  collision.addTrimesh(new Float32Array(pos.array), new Uint32Array(index.array));
  return mesh;
}

/** Light speckled texture tile; the vertex colours supply the actual green. */
function grassCanvas(): HTMLCanvasElement {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 2500; i++) {
    const v = 150 + Math.floor(Math.random() * 105);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * size, Math.random() * size, 2, 3);
  }
  return cv;
}
