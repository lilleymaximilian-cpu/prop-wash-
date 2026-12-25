import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Vector3, Color, LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, RepeatWrapping,
} from 'three';
import { mulberry32, type StaticBuilder } from './builder';
import { weather } from './concrete';
import { LATE } from './drawOrder';
import { BANDO, BASE, CHECKPOINT, LAKE, PARK, PETROL, PITCH, PLOTS, FLAT_ZONES, GATES, HILLTOP, POLICE_STATION, SAFE_HOUSES, WAREHOUSE, GARAGES } from './layout';
import { distanceToRoad } from './roads';
import { drawnHeight, FIELDS, groundColour, spokeAngle, terrainHeight, tunnelFrame } from './terrain';

/*
 * What joins the buildings to the land: tarmac yards, drives and car parks,
 * trodden earth and gravel, garden paths, and out past the roads the hedges
 * and dry-stone walls round the fields. The surfaces are one mesh laid on the
 * ground; the hedges and walls go in with the rest of the scenery.
 */

const TARMAC = new Color(0x4b4c4e);
const CONCRETE = new Color(0x918e86);
const GRAVEL = new Color(0x8b8272);
const EARTH = new Color(0x6f5b41);
const FLAGS = new Color(0xa19c91);
/** Soft rubber under the swings. */
const PLAY = new Color(0x7a4638);
const LIFT = 0.07;


/** A straight-edged yard: centre, heading, half-sizes. */
interface Yard { x: number; z: number; headingDeg: number; hx: number; hz: number; c: Color }
/** A track or path along points, its edges worn into the grass (`soft` m) or cut clean (0). */
interface Track { pts: [number, number][]; half: number; soft: number; c: Color }
/** A trodden patch, ragged at the edge. */
interface Patch { x: number; z: number; r: number; c: Color }

const W = WAREHOUSE;
const PS = POLICE_STATION;
const YARDS: Yard[] = [
  // Round the warehouse, out to its two ramps.
  { x: W.x, z: W.z + 4.5, headingDeg: 0, hx: 33, hz: 22, c: CONCRETE },
  // The multi-storey's own ground, and its way in off the road.
  { x: 60.5, z: -208, headingDeg: 0, hx: 13.5, hz: 20.5, c: TARMAC },
  { x: 43, z: -207, headingDeg: 0, hx: 5.5, hz: 4, c: TARMAC },
  // Car parks out in front of the blocks north of the avenue.
  { x: 15, z: -280, headingDeg: 0, hx: 14, hz: 8, c: TARMAC },
  { x: -45, z: -280.5, headingDeg: 0, hx: 18, hz: 8, c: TARMAC },
  { x: -80, z: -274, headingDeg: 0, hx: 14.5, hz: 1.7, c: FLAGS },
  { x: 48, z: -270.5, headingDeg: 0, hx: 12, hz: 3.4, c: TARMAC },
  // The police station: its car park (out to the road) and the paved forecourt.
  { x: PS.x + 1.2, z: PS.z - 13.1, headingDeg: 0, hx: 17.4, hz: 9, c: TARMAC },
  { x: PS.x + 22.4, z: PS.z - 12.6, headingDeg: 0, hx: 5, hz: 4.2, c: TARMAC },
  { x: PS.x + 13.9, z: PS.z + 9, headingDeg: 0, hx: 7.7, hz: 13, c: FLAGS },
  // ...and a path round the back and far side of it, out through the hedge.
  { x: PS.x - 14.7, z: PS.z + 10, headingDeg: 0, hx: 1.5, hz: 14, c: FLAGS },
  { x: PS.x - 3.5, z: PS.z + 22.4, headingDeg: 0, hx: 9.8, hz: 1.4, c: FLAGS },
  { x: PS.x - 5.8, z: PS.z + 25.6, headingDeg: 0, hx: 1.1, hz: 2.4, c: FLAGS },
  // The petrol station's forecourt, the hard standing by the cage pitch, and the park's play area.
  { x: PETROL.x, z: PETROL.z, headingDeg: 0, hx: 14.4, hz: 15.5, c: TARMAC },
  { x: PITCH.x + 26.5, z: PITCH.z - 2, headingDeg: 0, hx: 5, hz: 9, c: TARMAC },
  { x: PARK.x - 9, z: PARK.z + 14.2, headingDeg: 0, hx: 9.2, hz: 4.3, c: PLAY },
  // The lock-up garages.
  { x: GARAGES.x - 0.5, z: GARAGES.z + 5.5, headingDeg: 0, hx: 27.7, hz: 21.65, c: TARMAC },
  // Inside the base's walls.
  { x: BASE.x, z: BASE.z, headingDeg: 0, hx: 39.5, hz: 31.5, c: GRAVEL },
];

const TRACKS: Track[] = [
  // Site track to the bando off the main road.
  { pts: [[113, 81], [118, 77], [123, 72], [127, 66]], half: 2.6, soft: 1.6, c: EARTH },
  // The tall block west of downtown, down to the west road.
  { pts: [[-134, -232], [-127, -227], [-121, -222]], half: 2.4, soft: 0, c: FLAGS },
];

// Jubilee Park's paths: round the lake, up to the bridge both ends, and out to its gates.
{
  const P = (x: number, z: number): [number, number] => [PARK.x + x, PARK.z + z];
  const ring = shoreRing(2.3, 72);
  TRACKS.push(
    { pts: [...ring, ring[0]!, ring[1]!], half: 1.05, soft: 0, c: FLAGS },
    { pts: [P(0, 5), P(0.6, 8), P(1.2, 11.5)], half: 1.4, soft: 0, c: FLAGS },
    { pts: [P(19.5, -1), P(24.5, -1), P(29.5, 0)], half: 1.5, soft: 0, c: FLAGS },
    {
      pts: new CatmullRomCurve3([P(0, -8.6), P(-0.4, -13), P(-2.4, -17.4), P(-5, -21.4), P(-6, -25), P(-6, -27)].map(([x, z]) => new Vector3(x, 0, z))).getPoints(26).map((p): [number, number] => [p.x, p.z]),
      half: 1.2, soft: 0, c: FLAGS,
    },
  );
}
// The path out to the road from the cage pitch.
TRACKS.push(
  { pts: [[PITCH.x + 26.5, PITCH.z + 6.5], [PITCH.x + 27.5, PITCH.z + 15]], half: 2.2, soft: 0, c: TARMAC },
);

// The lock-ups: the drive in off the town road, and the alley through to the pub.
TRACKS.push(
  { pts: [[-68.9, -111], [-78, -111.4], [-92, -112], [-101.2, -111.8]], half: 2.7, soft: 0, c: TARMAC },
  { pts: [[-191.4, -129.4], [-184, -128.6], [-176, -127.3], [-168.4, -125.6], [-160, -125.4], [-155.8, -125.5]], half: 0.95, soft: 0, c: FLAGS },
);

const PATCHES: Patch[] = [
  { x: BANDO.x, z: BANDO.z, r: 17, c: EARTH },
  { x: HILLTOP.x, z: HILLTOP.z, r: 12, c: GRAVEL },
  { x: HILLTOP.x + 20, z: HILLTOP.z + 8, r: 9, c: EARTH },
  // Pull-ins where the checkpoint's vehicles stand.
  { x: CHECKPOINT.x - 10, z: CHECKPOINT.z - 9, r: 6.5, c: EARTH },
  { x: CHECKPOINT.x - 10, z: CHECKPOINT.z + 9, r: 6.5, c: EARTH },
  // Worn ground outside the base's gates.
  { x: BASE.x - 45, z: BASE.z + 9, r: 6, c: EARTH },
  { x: BASE.x + 12, z: BASE.z - 37, r: 7, c: EARTH },
];

// A flagged path from each bungalow's door down to its road.
for (const h of SAFE_HOUSES) {
  const a = (h.headingDeg * Math.PI) / 180;
  const at = (d: number): [number, number] => [h.x + Math.sin(a) * d, h.z - Math.cos(a) * d];
  for (let d = 8; d < 32; d += 0.5) {
    if (distanceToRoad(...at(d)) > 0.1) continue;
    if (d > 9.5) TRACKS.push({ pts: [at(7.6), at((7.6 + d) / 2), at(d)], half: 0.9, soft: 0, c: FLAGS });
    break;
  }
}

/** Points round the lake, `out` metres back from its shore. */
export function shoreRing(out: number, n: number): [number, number][] {
  const pts = new CatmullRomCurve3(LAKE.map(([x, z]) => new Vector3(PARK.x + x, 0, PARK.z + z)), true, 'centripetal').getSpacedPoints(n).slice(0, n);
  return pts.map((p, i) => {
    const a = pts[(i + n - 1) % n]!;
    const b = pts[(i + 1) % n]!;
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return [p.x + ((b.z - a.z) / l) * out, p.z - ((b.x - a.x) / l) * out];
  });
}

/** Is (x, z) in the lake? */
export function inLake(x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = LAKE.length - 1; i < LAKE.length; j = i++) {
    const [ax, az] = LAKE[i]!;
    const [bx, bz] = LAKE[j]!;
    const px = x - PARK.x;
    const pz = z - PARK.z;
    if (az > pz !== bz > pz && px < ((bx - ax) * (pz - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

/** Is (x, z) on one of these surfaces (or within `margin` m)? Nothing grows there. */
export function onYard(x: number, z: number, margin = 0): boolean {
  if (Math.abs(x - PARK.x) < 21 && Math.abs(z - PARK.z) < 14 && inLake(x, z)) return true;
  if (Math.abs(x - PITCH.x) < PITCH.hx + 1.8 + margin && Math.abs(z - PITCH.z) < PITCH.hz + 1.8 + margin) return true;
  for (const y of YARDS) {
    if (Math.abs(x - y.x) < y.hx + margin && Math.abs(z - y.z) < y.hz + margin) return true; // (all square to the map)
  }
  for (const p of PATCHES) if ((x - p.x) ** 2 + (z - p.z) ** 2 < (p.r * 0.8 + margin) ** 2) return true;
  for (const t of TRACKS) {
    for (let i = 0; i < t.pts.length - 1; i++) if (toSegment(x, z, t.pts[i]!, t.pts[i + 1]!) < t.half + margin) return true;
  }
  return false;
}

function toSegment(x: number, z: number, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

/** Hedges, field walls and what stands in the yards; returns the yards' surfaces as one mesh. */
export function buildCountryside(b: StaticBuilder): Mesh {
  hedgerows(b);
  dressing(b);
  return surfaces();
}

// ---- Surfaces ----

function surfaces(): Mesh {
  const rand = mulberry32(515);
  const pos: number[] = [];
  const col: number[] = [];
  const slab: number[] = [];
  const idx: number[] = [];
  const c = new Color();
  const grass = new Color();
  /** One corner: `fade` 0 the surface's own colour, 1 the grass round it. */
  const vert = (x: number, z: number, base: Color, fade: number, lift = LIFT): number => {
    const y = drawnHeight(x, z);
    // Big soft stains and wear, so a yard isn't one flat colour.
    const wear = 0.9 + 0.09 * Math.sin(x / 3.7 + Math.sin(z / 5.1) * 2) + 0.05 * Math.sin(z / 2.3 - x / 4.9) + rand() * 0.05;
    c.copy(base).multiplyScalar(wear);
    if (fade > 0) c.lerp(groundColour(x, z, y, grass).multiplyScalar(0.92), fade);
    pos.push(x, y + lift * (1 - fade * 0.6), z);
    col.push(c.r, c.g, c.b);
    slab.push(base === CONCRETE ? 1 : base === FLAGS ? 2 : 0);
    return pos.length / 3 - 1;
  };
  for (const yd of YARDS) {
    const nx = Math.ceil(yd.hx / 0.85);
    const nz = Math.ceil(yd.hz / 0.85);
    const at: number[] = [];
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) at.push(vert(yd.x + ((i / nx) * 2 - 1) * yd.hx, yd.z + ((j / nz) * 2 - 1) * yd.hz, yd.c, 0));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const p = i * (nz + 1) + j;
      idx.push(at[p]!, at[p + 1]!, at[p + nz + 1]!, at[p + nz + 1]!, at[p + 1]!, at[p + nz + 2]!);
    }
  }
  for (const p of PATCHES) {
    const rings = Math.ceil(p.r / 1.6);
    const spokes = 30;
    const k = p.x * 0.3 + p.z;
    const mid = vert(p.x, p.z, p.c, 0);
    const at: number[][] = [];
    for (let r = 1; r <= rings; r++) {
      const row: number[] = [];
      for (let s = 0; s < spokes; s++) {
        const a = (s / spokes) * Math.PI * 2;
        const rag = 1 + 0.13 * Math.sin(a * 3 + k) + 0.08 * Math.sin(a * 7 + k * 2);
        const rad = p.r * rag * (r / rings);
        row.push(vert(p.x + Math.cos(a) * rad, p.z + Math.sin(a) * rad, p.c, r === rings ? 1 : r === rings - 1 ? 0.45 : r === rings - 2 ? 0.12 : 0));
      }
      at.push(row);
    }
    for (let s = 0; s < spokes; s++) {
      const n = (s + 1) % spokes;
      idx.push(mid, at[0]![n]!, at[0]![s]!);
      for (let r = 0; r < rings - 1; r++) idx.push(at[r]![s]!, at[r]![n]!, at[r + 1]![s]!, at[r]![n]!, at[r + 1]![n]!, at[r + 1]![s]!);
    }
  }
  for (const t of TRACKS) {
    // Points every metre or so along it.
    const line: [number, number][] = [];
    for (let i = 0; i < t.pts.length - 1; i++) {
      const [ax, az] = t.pts[i]!;
      const [bx, bz] = t.pts[i + 1]!;
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az)));
      for (let k = i ? 1 : 0; k <= n; k++) line.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
    }
    const offs = t.soft > 0 ? [-t.half - t.soft, -t.half, 0, t.half, t.half + t.soft] : [-t.half, 0, t.half];
    let last: number[] | null = null;
    line.forEach(([x, z], i) => {
      const p = line[Math.max(0, i - 1)]!;
      const q = line[Math.min(line.length - 1, i + 1)]!;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const sx = -(q[1] - p[1]) / l;
      const sz = (q[0] - p[0]) / l;
      const row = offs.map((o) => vert(x + sx * o, z + sz * o, t.c, t.soft > 0 && Math.abs(o) > t.half ? 1 : 0, LIFT + 0.02));
      if (last) for (let k = 0; k < offs.length - 1; k++) idx.push(last[k]!, last[k + 1]!, row[k]!, last[k + 1]!, row[k + 1]!, row[k]!);
      last = row;
    });
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.setAttribute('slab', new BufferAttribute(new Float32Array(slab), 1));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2).map((_, i) => pos[(i >> 1) * 3 + (i % 2) * 2]! / 3), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new Mesh(geo, weather(new MeshLambertMaterial({ map: grit(), vertexColors: true }), 'yard'));
  mesh.receiveShadow = true;
  mesh.renderOrder = LATE.roads;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** Fine grit, near white: the colours come from the corners. */
function grit(): CanvasTexture {
  const n = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = '#e4e2de';
  g.fillRect(0, 0, n, n);
  const rand = mulberry32(9);
  for (let i = 0; i < 5200; i++) {
    const v = 150 + Math.floor(rand() * 105);
    g.fillStyle = `rgba(${v},${v - 2},${v - 6},0.55)`;
    g.fillRect(rand() * n, rand() * n, 1 + rand() * 2, 1 + rand() * 2);
  }
  const tex = new CanvasTexture(cv);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}

// ---- Hedges and walls ----

const LEAF = [new Color(0x33501f), new Color(0x3d5a26), new Color(0x2c471d), new Color(0x4a6030)];
const DRYSTONE = [new Color(0x7d786c), new Color(0x8c8678), new Color(0x6d685d)];

/** Clear enough of everything for a hedge? */
function hedgeRoom(x: number, z: number): boolean {
  if (distanceToRoad(x, z) < 2.2 || onYard(x, z, 1.5)) return false;
  for (const zone of FLAT_ZONES) if (Math.hypot(x - zone.x, z - zone.z) < zone.radius + 2) return false;
  for (const [x0, x1, z0, z1] of PLOTS) if (x > x0 && x < x1 && z > z0 && z < z1) return false;
  for (const h of SAFE_HOUSES) if (Math.hypot(x - h.x, z - h.z) < 13) return false;
  const { s, d } = tunnelFrame(x, z);
  if (s > -45 && s < 245 && Math.abs(d) < 30) return false;
  // The race line.
  for (let i = 0; i < GATES.length; i++) {
    const a = GATES[i]!;
    const c = GATES[(i + 1) % GATES.length]!;
    if (toSegment(x, z, [a.x, a.z], [c.x, c.z]) < 7) return false;
  }
  return true;
}

function hedgerows(b: StaticBuilder): void {
  const rand = mulberry32(8080);
  // Round the fields: spokes out from the roads, and three rings joining them.
  for (let i = 0; i < FIELDS.spokes; i++) {
    const pts: [number, number][] = [];
    for (let r = FIELDS.inner; r <= FIELDS.outer; r += 3) {
      const a = spokeAngle(i, r);
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    run(b, pts, i % 4 === 3 ? 'wall' : 'hedge', rand);
  }
  for (const [r, kind] of [[FIELDS.inner, 'hedge'], [FIELDS.middle, 'hedge'], [FIELDS.outer, 'wall']] as const) {
    const pts: [number, number][] = [];
    const n = Math.round((r * Math.PI * 2) / 3);
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    run(b, pts, kind, rand);
  }
  // Clipped hedges behind the car parks and round the multi-storey.
  const clipped: [number, number][][] = [
    [[30.5, -289], [30.5, -271]], [[-0.5, -289], [-0.5, -273]],
    [[-64, -289], [-64, -273]], [[-26, -289], [-26, -273]],
    [[47.5, -186.5], [61, -186.2], [75.5, -186.5]], [[75.6, -187], [75.6, -208], [75.6, -229]], [[75, -229.8], [60, -230], [47.5, -229.5]],
    // Round the police station's lawn, with a way through on the path.
    [[PS.x - 16.2, PS.z - 4.6], [PS.x - 23, PS.z - 4.6], [PS.x - 23, PS.z + 27.6], [PS.x - 7.6, PS.z + 27.6]], [[PS.x - 4, PS.z + 27.6], [PS.x + 7, PS.z + 27.6]],
  ];
  for (const line of clipped) {
    const pts: [number, number][] = [];
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i]!;
      const [cx, cz] = line[i + 1]!;
      const n = Math.max(2, Math.round(Math.hypot(cx - ax, cz - az) / 2));
      for (let k = i ? 1 : 0; k <= n; k++) pts.push([ax + ((cx - ax) * k) / n, az + ((cz - az) * k) / n]);
    }
    strip(b, pts, 'clipped', rand);
  }
}

/** A hedge or wall along `pts`, broken wherever something's in the way and by a gateway now and then. */
function run(b: StaticBuilder, pts: [number, number][], kind: 'hedge' | 'wall', rand: () => number): void {
  let line: [number, number][] = [];
  let gate = 10 + Math.floor(rand() * 14);
  const flush = () => {
    if (line.length > 3) strip(b, line, kind, rand);
    line = [];
  };
  for (const p of pts) {
    if (!hedgeRoom(...p)) {
      flush();
      continue;
    }
    line.push(p);
    if (--gate > 0) continue;
    gate = 16 + Math.floor(rand() * 16);
    if (line.length > 4) gateway(b, p, line[line.length - 2]!);
    flush();
  }
  flush();
}

/** Two posts and a five-bar gate standing open. */
function gateway(b: StaticBuilder, p: [number, number], before: [number, number]): void {
  const heading = (Math.atan2(p[0] - before[0], -(p[1] - before[1])) * 180) / Math.PI;
  b.setFrame(p[0], terrainHeight(p[0], p[1]), p[1], heading);
  const nc = { collide: false } as const;
  b.box(0, 0.6, -0.4, 0.2, 1.4, 0.2, 0x6a5a46, nc);
  for (let i = 0; i < 5; i++) b.box(-1.4, 0.3 + i * 0.22, -0.5, 2.7, 0.08, 0.05, 0x8d8474, nc);
  b.box(-1.4, 0.74, -0.52, 2.8, 0.07, 0.04, 0x8d8474, { collide: false, rollDeg: 18 });
}

/** The body of a hedge (a lumpy rounded bank of leaves) or a dry-stone wall, following the ground. */
function strip(b: StaticBuilder, line: [number, number][], kind: 'hedge' | 'wall' | 'clipped', rand: () => number): void {
  const wall = kind === 'wall';
  const palette = wall ? DRYSTONE : LEAF;
  const height = wall ? 1.15 : kind === 'clipped' ? 1.25 : 1.9;
  const half = wall ? 0.3 : kind === 'clipped' ? 0.45 : 0.75;
  const rough = wall ? 0.05 : kind === 'clipped' ? 0.05 : 0.3;
  // Across the section, foot to foot over the top.
  const section: [number, number][] = wall ? [[-1, 0], [-0.75, 1], [0.75, 1], [1, 0]] : [[-1, 0], [-1.08, 0.6], [-0.55, 1], [0.55, 1], [1.08, 0.6], [1, 0]];
  const rows = line.map(([x, z], i) => {
    const p = line[Math.max(0, i - 1)]!;
    const q = line[Math.min(line.length - 1, i + 1)]!;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const end = !wall && (i === 0 || i === line.length - 1) ? 0.55 : 1;
    const tall = height * end * (1 + (rand() - 0.5) * rough * 1.6);
    return section.map(([u, v]) => {
      const o = u * half * end + (rand() - 0.5) * rough;
      const px = x - ((q[1] - p[1]) / l) * o;
      const pz = z + ((q[0] - p[0]) / l) * o;
      return [px, drawnHeight(px, pz) + (v === 0 ? -0.25 : v * tall + (rand() - 0.5) * rough * 0.7), pz] as const;
    });
  });
  // Split up, so each part is filed (and hidden) with its own square of the map.
  const PART = 10;
  for (let from = 0; from < rows.length - 1; from += PART) {
    const to = Math.min(rows.length - 1, from + PART);
    const pos: number[] = [];
    const col: number[] = [];
    const c = new Color();
    const tri = (p: readonly number[], q: readonly number[], r: readonly number[], shade: number) => {
      pos.push(...p, ...q, ...r);
      c.copy(palette[Math.floor(rand() * palette.length)]!).multiplyScalar(shade * (0.92 + rand() * 0.16));
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    };
    const n = section.length;
    for (let i = from; i < to; i++) {
      const a = rows[i]!;
      const d = rows[i + 1]!;
      for (let k = 0; k < n - 1; k++) {
        const shade = section[k]![1] === 0 || section[k + 1]![1] === 0 ? 0.72 : section[k]![1] === 1 && section[k + 1]![1] === 1 ? 1.12 : 0.95;
        tri(a[k]!, a[k + 1]!, d[k]!, shade);
        tri(a[k + 1]!, d[k + 1]!, d[k]!, shade);
      }
      if (wall) {
        // Solid, but low enough to hop.
        const [p, q] = [line[i]!, line[i + 1]!];
        const mx = (p[0] + q[0]) / 2;
        const mz = (p[1] + q[1]) / 2;
        b.setFrame(mx, drawnHeight(mx, mz), mz, (Math.atan2(q[0] - p[0], -(q[1] - p[1])) * 180) / Math.PI);
        b.collider(0, 0.4, 0, half * 1.8, 1.4, Math.hypot(q[0] - p[0], q[1] - p[1]));
      }
    }
    for (const [i, flip] of [[0, false], [rows.length - 1, true]] as const) {
      if (i < from || i > to) continue;
      const r = rows[i]!;
      for (let k = 1; k < n - 1; k++) if (flip) tri(r[0]!, r[k]!, r[k + 1]!, 0.8);
      else tri(r[0]!, r[k + 1]!, r[k]!, 0.8);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    geo.computeVertexNormals();
    b.raw(geo);
  }
}

// ---- What stands in the yards ----

function dressing(b: StaticBuilder): void {
  const nc = { collide: false } as const;
  const at = (x: number, z: number, heading = 0) => b.setFrame(x, terrainHeight(x, z), z, heading);
  const bays = (x: number, z: number, n: number, dir: 1 | -1, len = 4.8) => {
    for (let i = 0; i <= n; i++) {
      const px = x + i * 2.7;
      at(px, z + (dir * len) / 2);
      b.box(0, LIFT + 0.02, 0, 0.1, 0.03, len, 0xd9d8d2, nc);
    }
  };
  // Car parks north of the avenue: bays against the buildings, wheel stops, a lamp and a ticket machine.
  bays(3, -287.6, 9, 1);
  bays(-61, -287.8, 5, 1);
  bays(-41, -287.8, 5, 1);
  for (const [x, z] of [[2, -273.6], [-60, -273.8]] as const) {
    at(x, z);
    b.box(0, 0.75, 0, 0.5, 1.5, 0.4, 0x2d4a6a);
    b.box(0, 1.62, 0, 0.62, 0.24, 0.5, 0xe8e4d8, nc);
  }
  // The multi-storey: kiosk, barriers and a height bar at the way in.
  at(47.5, -211.6);
  b.box(0, 1.2, 0, 1.8, 2.4, 1.6, 0xc9c4b6);
  b.box(0, 1.5, 0.82, 1.3, 0.9, 0.04, 0x243644, nc);
  b.box(0, 2.48, 0, 2.2, 0.16, 2, 0x3b4046, nc);
  for (const [dz, heading] of [[2.6, 0], [6.4, 0]] as const) {
    at(47.8, -211.6 + dz, heading);
    b.box(0, 0.55, 0, 0.35, 1.1, 0.35, 0xe0b02a);
    for (let i = 0; i < 5; i++) b.box(0, 1.0 + i * 0.52, 0.12 + i * 0.12, 0.08, 0.52, 0.08, i % 2 ? 0xc22a22 : 0xf0efe9, { collide: false, pitchDeg: 13 });
  }
  // The warehouse yard: containers, pallets, a skip, bollards by the ramps, bays along the front.
  const box = (x: number, z: number, heading: number, c: number, y = 0) => {
    at(x, z, heading);
    b.box(0, y + 1.3, 0, 2.44, 2.6, 6.06, c);
    for (let i = -5; i <= 5; i++) for (const s of [-1, 1]) b.box(s * 1.235, y + 1.3, i * 0.52, 0.04, 2.3, 0.2, c, { collide: false, jitter: 0.25 });
    for (const s of [-1, 1]) b.box(s * 0.35, y + 1.3, -3.05, 0.06, 2.3, 0.06, 0xb7b7b2, nc);
  };
  box(W.x - 20, W.z - 15.2, 90, 0x2f5d7c);
  box(W.x - 20, W.z - 15.2, 90, 0x8c3b2e, 2.6);
  box(W.x - 12, W.z - 15.2, 90, 0x3f6b3a);
  at(W.x + 6, W.z - 15.2, 90);
  b.box(0, 0.75, 0, 1.9, 1.3, 3.6, 0xc9a227);
  b.box(0, 1.36, 0, 1.6, 0.1, 3.3, 0x4f463a, nc);
  for (let i = 0; i < 4; i++) {
    at(W.x + 13 + i * 1.7, W.z - 15.4, i * 7);
    const n = 3 + ((i * 5) % 6);
    for (let k = 0; k < n; k++) b.box(0, 0.09 + k * 0.15, 0, 1.2, 0.12, 1, 0x9a7a4e, { collide: false, jitter: 0.2 });
    b.collider(0, n * 0.075, 0, 1.2, n * 0.15, 1);
  }
  for (const s of [-1, 1]) for (const z of [-5.8, 5.8]) {
    at(W.x + s * 31.5, W.z + z);
    b.cylinder(0, -0.2, 0, 0.11, 1.2, 0xe0b02a);
    b.box(0, 0.8, 0, 0.24, 0.12, 0.24, 0x1c1c1c, nc);
  }
  // The bando as a stalled building site: hoarding along two sides (the race flies through the others),
  // a cabin, sand, blocks and pipes.
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
    if (s < 0 && i > 5) continue; // the way in
    at(BANDO.x + s * 15.5, BANDO.z - 10.5 + i * 2.5);
    b.box(0, 1.05, 0, 0.06, 2.1, 2.44, i % 3 ? 0x2f5f86 : 0x3a6a90, { jitter: 0.12, rollDeg: i % 4 === 2 ? 4 * s : 0 });
    b.box(-s * 0.1, 0.9, 1.2, 0.1, 2, 0.1, 0x7c6746, nc);
  }
  at(BANDO.x + 11.5, BANDO.z - 13.5, 90);
  b.box(0, 1.35, 0, 2.4, 2.4, 5.6, 0xb9bfae);
  b.box(-1.22, 1.6, -1.4, 0.04, 0.8, 1.2, 0x27333c, nc);
  b.box(-1.22, 1.15, 1.4, 0.05, 1.9, 0.85, 0x4c5b50, nc);
  for (let i = 0; i < 5; i++) {
    at(BANDO.x - 12.6 + (i % 3) * 1.1, BANDO.z - 12 + Math.floor(i / 3) * 1.3);
    b.box(0, 0.45, 0, 0.95, 0.9, 1.1, 0x9b978d, { jitter: 0.12 });
  }
  at(BANDO.x + 12.6, BANDO.z + 6.5);
  for (const [x, y] of [[-0.45, 0.25], [0, 0.25], [0.45, 0.25], [-0.22, 0.64], [0.22, 0.64]] as const) b.rod(x, y, 0, 0.21, 4.6, 0xb5683a, { pitchDeg: 90, collide: false });
  b.collider(0, 0.4, 0, 1.3, 0.8, 4.6);
}
