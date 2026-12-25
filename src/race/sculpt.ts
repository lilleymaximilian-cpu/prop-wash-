import { BufferAttribute, BufferGeometry, Color, Matrix4, Quaternion, Vector3 } from 'three';
import type { Track } from './track';

const UP = new Vector3(0, 1, 0);
const c = new Color();
const v = new Vector3();
const q = new Quaternion();
const p = new Vector3();
const e1 = new Vector3();
const e2 = new Vector3();
const n = new Vector3();
type P3 = readonly [number, number, number];

/** Colours are given as hex; made once into what the renderer adds up in. */
const lin = new Map<number, [number, number, number]>();
function rgb(hex: number): [number, number, number] {
  let l = lin.get(hex);
  if (!l) lin.set(hex, (l = c.setHex(hex).toArray() as [number, number, number]));
  return l;
}

/**
 * Builds shapes out of many small painted pieces into one mesh's worth of
 * points, so a whole stretch of trackside is a single thing to draw. Pieces
 * are placed in a frame: x to the right of the track, y up, z back along it.
 */
export class Sculpt {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  /** Goes with every point: for glowing pieces, how they glow (see kit.ts). */
  readonly tags: number[] = [];
  tag = 0;
  private readonly m = new Matrix4();
  private readonly base = new Matrix4();
  /** How dark the foot of upright pieces is (light doesn't get down there). */
  foot = 0.72;

  /** Place what follows at `s`, `d` off the middle, `up` over the road there, turned by `yaw`. */
  at(t: Track, s: number, d: number, up = 0, yaw = 0): this {
    t.point(s, d, p);
    p.y += up;
    this.base.compose(p, q.setFromAxisAngle(UP, -t.heading(s) + yaw), v.set(1, 1, 1));
    this.m.copy(this.base);
    return this;
  }
  /** …or anywhere. */
  put(x: number, y: number, z: number, yaw = 0): this {
    this.base.compose(p.set(x, y, z), q.setFromAxisAngle(UP, yaw), v.set(1, 1, 1));
    this.m.copy(this.base);
    return this;
  }
  /** Turn or shift the next pieces within the frame; no arguments: back to it. */
  local(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this {
    this.m.copy(this.base);
    if (x || y || z) this.m.multiply(M.makeTranslation(x, y, z));
    if (ry) this.m.multiply(M.makeRotationY(ry));
    if (rx) this.m.multiply(M.makeRotationX(rx));
    if (rz) this.m.multiply(M.makeRotationZ(rz));
    return this;
  }

  /** Where a point of the frame is in the world. */
  spot(x: number, y: number, z: number, out: Vector3): Vector3 {
    return out.set(x, y, z).applyMatrix4(this.m);
  }

  tri(a: P3, b: P3, d: P3, hex: number, ka = 1, kb = ka, kd = ka): void {
    const i = this.pos.length;
    for (const w of [a, b, d]) {
      v.set(w[0], w[1], w[2]).applyMatrix4(this.m);
      this.pos.push(v.x, v.y, v.z);
    }
    const P = this.pos;
    e1.set(P[i + 3]! - P[i]!, P[i + 4]! - P[i + 1]!, P[i + 5]! - P[i + 2]!);
    e2.set(P[i + 6]! - P[i]!, P[i + 7]! - P[i + 1]!, P[i + 8]! - P[i + 2]!);
    n.crossVectors(e1, e2).normalize();
    const [r, g, bl] = rgb(hex);
    for (const k of [ka, kb, kd]) {
      this.nor.push(n.x, n.y, n.z);
      this.col.push(r * k, g * k, bl * k);
      this.tags.push(this.tag);
    }
  }

  /** Four corners, counter-clockwise from outside; shades for the first two and last two. */
  quad(a: P3, b: P3, d: P3, e: P3, hex: number, k1 = 1, k2 = k1): void {
    this.tri(a, b, d, hex, k1, k1, k2);
    this.tri(a, d, e, hex, k1, k2, k2);
  }

  /** A box, middle at (x, y, z). `skip` leaves out faces nobody sees: b bottom, t top. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, hex: number, skip = 'b'): void {
    const [x0, x1, y0, y1, z0, z1] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2];
    const f = h > 0.5 ? this.foot : 0.92;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], hex, f, 1);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], hex, f, 1);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], hex, f, 1);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], hex, f, 1);
    if (!skip.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], hex);
    if (!skip.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], hex, 0.6);
  }

  /** A bar from one point to another, `r` thick, with `sides` sides (4 = square). */
  bar(a: P3, b: P3, r: number, hex: number, sides = 4, r2 = r): void {
    const ax = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const s = (Math.abs(ax.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).cross(ax).normalize();
    const w = new Vector3().crossVectors(ax, s);
    const ring = (c0: P3, k: number, i: number): P3 => {
      const g = ((i + 0.5) / sides) * Math.PI * 2;
      const x = Math.cos(g) * k;
      const y = Math.sin(g) * k;
      return [c0[0] + s.x * x + w.x * y, c0[1] + s.y * x + w.y * y, c0[2] + s.z * x + w.z * y];
    };
    for (let i = 0; i < sides; i++) this.quad(ring(a, r, i), ring(a, r, i + 1), ring(b, r2, i + 1), ring(b, r2, i), hex);
  }

  /** An open lattice girder from `a` to `b`, `w` square: four rails and its bracing. */
  truss(a: P3, b: P3, w: number, hex: number, bay = w * 1.6, r = 0.045): void {
    const ax = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = ax.length();
    ax.divideScalar(len);
    const s = (Math.abs(ax.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).cross(ax).normalize().multiplyScalar(w / 2);
    const u = new Vector3().crossVectors(ax, s).normalize().multiplyScalar(w / 2);
    const at = (t: number, i: number): P3 => {
      const k = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i % 4]!;
      return [a[0] + ax.x * t + s.x * k[0]! + u.x * k[1]!, a[1] + ax.y * t + s.y * k[0]! + u.y * k[1]!, a[2] + ax.z * t + s.z * k[0]! + u.z * k[1]!];
    };
    const bays = Math.max(1, Math.round(len / bay));
    for (let i = 0; i < 4; i++) {
      this.bar(at(0, i), at(len, i), r, hex);
      for (let k = 0; k < bays; k++) this.bar(at((k / bays) * len, i + (k % 2)), at(((k + 1) / bays) * len, i + 1 - (k % 2)), r * 0.6, hex, 3);
    }
  }

  /** A flat outline (counter-clockwise seen from +z) given depth `d`, faces and edges. */
  plate(shape: readonly (readonly [number, number])[], z: number, d: number, hex: number, edge = hex): void {
    const m = shape.length;
    const cx = shape.reduce((a, b) => a + b[0], 0) / m;
    const cy = shape.reduce((a, b) => a + b[1], 0) / m;
    for (let i = 0; i < m; i++) {
      const [ax, ay] = shape[i]!;
      const [bx, by] = shape[(i + 1) % m]!;
      this.tri([cx, cy, z + d / 2], [ax, ay, z + d / 2], [bx, by, z + d / 2], hex);
      this.tri([cx, cy, z - d / 2], [bx, by, z - d / 2], [ax, ay, z - d / 2], hex);
      this.quad([ax, ay, z - d / 2], [bx, by, z - d / 2], [bx, by, z + d / 2], [ax, ay, z + d / 2], edge, 0.8);
    }
  }

  get empty(): boolean {
    return this.pos.length === 0;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    if (this.tags.some((k) => k !== 0)) g.setAttribute('tag', new BufferAttribute(new Float32Array(this.tags), 1));
    g.computeBoundingSphere();
    return g;
  }
}
const M = new Matrix4();

/** Numbers that look random but are the same every time (so everyone in a room sees the same track). */
export function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
