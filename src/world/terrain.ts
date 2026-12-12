import {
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
  // Two cells either way: the shoulders reach up to ~27 m from a road's middle.
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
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
const DRY = new Color(0x948a5c);
const STRAW = new Color(0x8f8a4a);
const DARK = new Color(0x3a4f26);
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
  const worn = Math.max(0, Math.sin(x / 23 + 1.3) * Math.sin(z / 29 - 0.7) - 0.82) * 4;
  out.lerp(SOIL, Math.min(0.6, worn));
  const inForest = 1 - smoothstep(FOREST.radius * 0.6, FOREST.radius * 1.2, Math.hypot(x - FOREST.x, z - FOREST.z));
  return out.lerp(DARK, inForest * 0.7);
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
    const y = terrainHeight(x, z);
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
  const group = new Group();
  for (let ty = 0; ty < TILES; ty++) {
    for (let tx = 0; tx < TILES; tx++) {
      const mesh = new Mesh(terrainTile(geo, tx, ty), material);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  }
  group.matrixAutoUpdate = false;

  const index = geo.getIndex();
  if (!index) throw new Error('terrain geometry has no index');
  collision.addTrimesh(new Float32Array(pos.array), new Uint32Array(index.array));
  return group;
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
