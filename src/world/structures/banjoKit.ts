import { BoxGeometry, BufferAttribute, CanvasTexture, Color, CylinderGeometry, Euler, IcosahedronGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mulberry32, type Hole, type StaticBuilder } from '../builder';

/*
 * Shapes the flat boxes of the builder can't do, for Banjo's house: rounded
 * cushions, balls, rings, cones, clipped hedges and shrubs, room linings, and
 * a sheet of pictures (screens, posters, number plates) drawn on one texture.
 */

export const nc = { collide: false } as const;
const DEG = Math.PI / 180;
const m = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const ONE = new Vector3(1, 1, 1);
const c = new Color();

/** Paint a shape one colour and put it in the scenery at a spot in the builder's frame. */
export function put(b: StaticBuilder, geo: BufferGeometry, x: number, y: number, z: number, colour: number, rot: { yaw?: number; pitch?: number; roll?: number } = {}): void {
  q.copy(b.rotation).multiply(new Quaternion().setFromEuler(e.set((rot.pitch ?? 0) * DEG, (rot.yaw ?? 0) * DEG, (rot.roll ?? 0) * DEG, 'YXZ')));
  geo.applyMatrix4(m.compose(b.toWorld(x, y, z), q, ONE));
  const n = geo.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  c.set(colour);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  geo.setAttribute('color', new BufferAttribute(col, 3));
  b.raw(geo);
}

/** A box with rounded edges: cushions, mattresses, worktops, appliances. */
export function soft(b: StaticBuilder, x: number, y: number, z: number, sx: number, sy: number, sz: number, colour: number, r = 0.06, rot: { yaw?: number; pitch?: number; roll?: number } = {}): void {
  put(b, new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(r, sx / 2.01, sy / 2.01, sz / 2.01)), x, y, z, colour, rot);
}

export function ball(b: StaticBuilder, x: number, y: number, z: number, r: number, colour: number, squash = 1): void {
  put(b, new SphereGeometry(r, 14, 10).scale(1, squash, 1), x, y, z, colour);
}

export function ring(b: StaticBuilder, x: number, y: number, z: number, r: number, tube: number, colour: number, rot: { yaw?: number; pitch?: number; roll?: number } = {}, seg = 28): void {
  put(b, new TorusGeometry(r, tube, 6, seg), x, y, z, colour, rot);
}

/** A cylinder or cone standing on (x, y, z). */
export function cone(b: StaticBuilder, x: number, y: number, z: number, r0: number, r1: number, h: number, colour: number, seg = 16, rot: { yaw?: number; pitch?: number; roll?: number } = {}): void {
  put(b, new CylinderGeometry(r1, r0, h, seg), x, y + h / 2, z, colour, rot);
}

const LEAVES = [0x3f6a2c, 0x4d7a35, 0x355c27, 0x5a8640, 0x446f30];

function leafy(geo: BufferGeometry, rough: number, seed: number, tint: number): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.getAttribute('position');
  // The same corner moves the same way in every triangle that shares it.
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const h = (k: number) => {
      const s = Math.sin(Math.round(x * 50) * 12.9898 + Math.round(y * 50) * 78.233 + Math.round(z * 50) * 37.719 + k * 9.1 + seed) * 43758.5453;
      return (s - Math.floor(s) - 0.5) * rough;
    };
    p.setXYZ(i, x + h(1), y + h(2), z + h(3));
  }
  g.computeVertexNormals();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const s = Math.sin(i * 12.9 + seed * 4.1) * 43758.5453;
    c.set(LEAVES[Math.floor((s - Math.floor(s)) * LEAVES.length)]!).lerp(new Color(tint), 0.35);
    for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

function plant(b: StaticBuilder, g: BufferGeometry, x: number, y: number, z: number, yaw = 0): void {
  q.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw * DEG));
  g.applyMatrix4(m.compose(b.toWorld(x, y, z), q, ONE));
  b.raw(g);
}

let plantSeed = 1;
/** A rounded shrub (or a ball of topiary) centred at (x, y, z). */
export function shrub(b: StaticBuilder, x: number, y: number, z: number, r: number, tint = 0x4d7a35, squash = 0.85): void {
  plant(b, leafy(new IcosahedronGeometry(r, r > 0.5 ? 2 : 1).scale(1, squash, 1), r * 0.22, plantSeed++, tint), x, y, z);
}

/** A clipped hedge (its base at y). Solid. */
export function hedge(b: StaticBuilder, x: number, y: number, z: number, sx: number, h: number, sz: number, tint = 0x3f6a2c, yaw = 0): void {
  const seg = (s: number) => Math.max(1, Math.round(s / 0.32));
  plant(b, leafy(new BoxGeometry(sx, h, sz, seg(sx), seg(h), seg(sz)), 0.1, plantSeed++, tint), x, y + h / 2, z, yaw);
  b.collider(x, y + h / 2, z, sx, h, sz, { yawDeg: yaw });
}

/** A small garden tree: a forked trunk and a few clouds of leaves. */
export function tree(b: StaticBuilder, x: number, y: number, z: number, h: number, tint: number, seed: number): void {
  const r = mulberry32(seed);
  cone(b, x, y, z, 0.13, 0.08, h * 0.5, 0x6b543c, 8);
  b.collider(x, y + h * 0.3, z, 0.26, h * 0.6, 0.26);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r();
    const out = i === 0 ? 0 : 0.3 + r() * 0.5;
    const [cx, cz] = [x + Math.cos(a) * out * h * 0.24, z + Math.sin(a) * out * h * 0.24];
    const cy = y + h * (0.58 + r() * 0.3);
    shrub(b, cx, cy, cz, h * (0.17 + r() * 0.06), tint, 0.8);
    if (i) {
      const from = new Vector3(x, y + h * 0.42, z);
      const to = new Vector3(cx, cy, cz);
      const mid = from.clone().add(to).multiplyScalar(0.5);
      const d = to.clone().sub(from);
      const g = new CylinderGeometry(0.025, 0.05, d.length(), 6).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
      put(b, g, mid.x, mid.y, mid.z, 0x6b543c);
    }
  }
}

/** A tuft of tall ornamental grass. */
export function tuft(b: StaticBuilder, x: number, y: number, z: number, h: number, colour: number, seed: number): void {
  const r = mulberry32(seed);
  for (let i = 0; i < 9; i++) put(b, new CylinderGeometry(0.002, 0.016, h * (0.7 + r() * 0.4), 3), x + (r() - 0.5) * 0.16, y + h * 0.42, z + (r() - 0.5) * 0.16, colour, { yaw: r() * 360, pitch: 6 + r() * 22 });
}

export interface RoomSpec {
  x: [number, number];
  y: [number, number];
  z: [number, number];
  floor: number;
  /** Width of the floorboards (m); 0 for a plain floor. */
  boards?: number;
  /** Square tiles this big instead. */
  tiles?: number;
  tileB?: number;
  ceiling: number;
  /** Wall colours: front (−Z), back (+Z), left (−X), right (+X). null: nothing there. */
  walls: [number | null, number | null, number | null, number | null];
  /** Openings in those walls, in the same order. */
  holes?: [Hole[], Hole[], Hole[], Hole[]];
  floorHoles?: Hole[];
  ceilingHoles?: Hole[];
  skirting?: number;
}

const SKIN = 0.02;

/** Line a room: plaster, floor, ceiling and skirting, just proud of the solid shell round it. */
export function room(v: StaticBuilder, r: RoomSpec): void {
  const [x0, x1] = r.x;
  const [y0, y1] = r.y;
  const [z0, z1] = r.z;
  const holes = r.holes ?? [[], [], [], []];
  const [front, back, left, right] = r.walls;
  if (front !== null) v.wall('x', z0 + SKIN / 2, x0, x1, y0, y1, SKIN, front, holes[0], nc);
  if (back !== null) v.wall('x', z1 - SKIN / 2, x0, x1, y0, y1, SKIN, back, holes[1], nc);
  if (left !== null) v.wall('z', x0 + SKIN / 2, z0, z1, y0, y1, SKIN, left, holes[2], nc);
  if (right !== null) v.wall('z', x1 - SKIN / 2, z0, z1, y0, y1, SKIN, right, holes[3], nc);
  // Boards run front to back, each its own shade.
  const step = r.boards || r.tiles;
  if (step) {
    const nx = Math.max(1, Math.round((x1 - x0) / step));
    const w = (x1 - x0) / nx;
    for (let i = 0; i < nx; i++) {
      const len = r.tiles ?? 2.2;
      const off = r.tiles ? 0 : ((i * 0.83) % 1) * len;
      for (let s = z0 - off, k = 0; s < z1 - 0.001; s += len, k++) {
        const a = Math.max(z0, s);
        const e2 = Math.min(z1, s + len);
        const gap = 0.006;
        const xm = x0 + (i + 0.5) * w;
        // Stop at any opening in the floor.
        let from = a;
        let to = e2;
        for (const o of r.floorHoles ?? []) if (xm > o.a0 && xm < o.a1) {
          if (from >= o.b0 - 0.01 && from < o.b1) from = o.b1;
          if (to > o.b0 && to <= o.b1 + 0.01) to = o.b0;
          if (from < o.b0 && to > o.b1) from = o.b1;
        }
        if (to - from < 0.03) continue;
        v.box(xm, y0 + 0.012, (from + to) / 2, w - gap, 0.012, to - from - gap, r.tileB !== undefined && (i + k) % 2 ? r.tileB : r.floor, { collide: false, jitter: r.tiles ? 0.03 : 0.12 });
      }
    }
    v.slab(x0, x1, z0, z1, y0 + 0.008, 0.008, 0x4a3f34, r.floorHoles ?? [], nc);
  } else {
    v.slab(x0, x1, z0, z1, y0 + 0.018, 0.016, r.floor, r.floorHoles ?? [], nc);
  }
  v.slab(x0, x1, z0, z1, y1 - 0.002, 0.016, r.ceiling, r.ceilingHoles ?? [], nc);
  const sk = r.skirting ?? 0xf2efe8;
  const run = (axis: 'x' | 'z', at: number, a0: number, a1: number, h: Hole[]) => {
    const cut = h.filter((o) => o.b0 < y0 + 0.12).map((o) => ({ ...o, b0: y0, b1: y0 + 1, a0: o.a0 - 0.07, a1: o.a1 + 0.07 }));
    v.wall(axis, at, a0, a1, y0 + 0.018, y0 + 0.13, 0.022, sk, cut, nc);
  };
  if (front !== null) run('x', z0 + 0.03, x0, x1, holes[0]);
  if (back !== null) run('x', z1 - 0.03, x0, x1, holes[1]);
  if (left !== null) run('z', x0 + 0.03, z0, z1, holes[2]);
  if (right !== null) run('z', x1 - 0.03, z0, z1, holes[3]);
}

// ---- Pictures ----

interface Pic { u0: number; v0: number; u1: number; v1: number }

/** One big sheet of drawn pictures, and a mesh for all the panels cut from it. */
export class Pictures {
  private readonly cv = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private x = 0;
  private y = 0;
  private row = 0;
  private readonly lit: BufferGeometry[] = [];
  private readonly plain: BufferGeometry[] = [];

  constructor(private readonly size = 1024) {
    this.cv.width = this.cv.height = size;
    const g = this.cv.getContext('2d');
    if (!g) throw new Error('2D canvas unavailable');
    this.g = g;
  }

  draw(w: number, h: number, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void): Pic {
    if (this.x + w > this.size) {
      this.x = 0;
      this.y += this.row + 4;
      this.row = 0;
    }
    const g = this.g;
    g.save();
    g.translate(this.x, this.y);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    paint(g, w, h);
    g.restore();
    const s = this.size;
    const pic = { u0: (this.x + 1) / s, u1: (this.x + w - 1) / s, v1: 1 - (this.y + 1) / s, v0: 1 - (this.y + h - 1) / s };
    this.x += w + 4;
    this.row = Math.max(this.row, h);
    if (this.y + h > s) throw new Error('picture sheet full');
    return pic;
  }

  /** Hang a picture: its middle, size and the way it faces (yaw 0 = towards +Z; pitch −90 = flat on its back). */
  hang(b: StaticBuilder, pic: Pic, x: number, y: number, z: number, w: number, h: number, yaw: number, opts: { lit?: boolean; pitch?: number } = {}): void {
    const geo = new PlaneGeometry(w, h);
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? pic.u1 : pic.u0, uv.getY(i) ? pic.v1 : pic.v0);
    q.copy(b.rotation).multiply(new Quaternion().setFromEuler(e.set((opts.pitch ?? 0) * DEG, yaw * DEG, 0, 'YXZ')));
    geo.applyMatrix4(m.compose(b.toWorld(x, y, z), q, ONE));
    (opts.lit ? this.lit : this.plain).push(geo);
  }

  /** [glowing pictures, painted ones]. */
  build(): Mesh[] {
    const tex = new CanvasTexture(this.cv);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 4;
    const out: Mesh[] = [];
    if (this.lit.length) out.push(new Mesh(mergeGeometries(this.lit)!, new MeshBasicMaterial({ map: tex, toneMapped: false })));
    if (this.plain.length) out.push(new Mesh(mergeGeometries(this.plain)!, new MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 })));
    return out;
  }
}
