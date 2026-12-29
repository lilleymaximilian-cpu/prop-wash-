import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Matrix4, Quaternion, ShapeUtils, SphereGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { part } from './props';

export type P2 = [number, number];
export type P3 = [number, number, number];     // x east, y north, z up: the map's axes
export const V = (p: P3) => new Vector3(p[0], p[2], -p[1]);
export type Tint = [number, number, number];
export const area = (r: P2[]) => { let a = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length]!; a += p[0] * q[1] - q[0] * p[1]; }); return a / 2; };
export const ccw = (r: P2[]) => (area(r) < 0 ? [...r].reverse() : r);
export const lerp2 = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const inRing = (r: P2[], x: number, y: number) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i]!, b = r[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
export const edgeDist = (r: P2[], x: number, y: number) => { let d = 1e9; r.forEach((a, i) => { const b = r[(i + 1) % r.length]!, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)); }); return d; };
/** A rectangle: middle, width along `rot`, depth across it. */
export const rect = (x: number, y: number, w: number, d: number, rot = 0): P2[] => { const c = Math.cos(rot), s = Math.sin(rot); return ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as P2[]).map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]); };
export const circle = (x: number, y: number, r: number, n = 24): P2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 6.28319) * r, y + Math.sin((i / n) * 6.28319) * r]);
/** Push a (counter-clockwise) outline outwards, or inwards if d is negative. */
export const grow = (r: P2[], d: number): P2[] => r.map((p, i) => { const a = r[(i + r.length - 1) % r.length]!, b = r[(i + 1) % r.length]!, u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(u[0]!, u[1]!) || 1, lv = Math.hypot(v[0]!, v[1]!) || 1, nx = u[1]! / lu + v[1]! / lv, ny = -u[0]! / lu - v[0]! / lv, k = Math.max(0.5, (nx * nx + ny * ny) / 2); return [p[0] + (nx / k) * d * 1, p[1] + (ny / k) * d * 1]; });

/** Collects masonry (drawn with the city's facade tiles) and plain painted parts, then hands each back as one mesh. */
export class Builder {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private mat: number[] = []; private tint: number[] = []; private readonly solids: BufferGeometry[] = []; private readonly loose: BufferGeometry[] = [];
  seed = 40; base: Tint = [1, 1, 1];
  constructor(private readonly tiles: { name: string; w: number; h: number }[]) {}
  private li(n: string): number { const i = this.tiles.findIndex((t) => t.name === n); if (i < 0) throw new Error(`no tile ${n}`); return i; }
  tile(n: string) { return this.tiles[this.li(n)]!; }
  tri(a: P3, b: P3, c: P3, ua: P2, ub: P2, uc: P2, layer: number, tint: Tint, face?: Vector3): void {
    const A = V(a), B = V(b), C = V(c), n = B.clone().sub(A).cross(C.clone().sub(A)); if (n.lengthSq() < 1e-9) return; n.normalize(); const flip = face && n.dot(face) < 0; if (flip) n.negate();
    for (const [p, u] of (flip ? [[A, ua], [C, uc], [B, ub]] : [[A, ua], [B, ub], [C, uc]]) as [Vector3, P2][]) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u[0] * 256, u[1] * 256); this.mat.push(layer, this.seed); this.tint.push(tint[0] * 200, tint[1] * 200, tint[2] * 200, 255); }
  }
  quad(a: P3, b: P3, c: P3, d: P3, layer: string, us: number, vs: number, tint = this.base, face?: Vector3, u0 = 0, v0 = 0): void { const l = this.li(layer); this.tri(a, b, c, [u0, v0], [u0 + us, v0], [u0 + us, v0 + vs], l, tint, face); this.tri(a, c, d, [u0, v0], [u0 + us, v0 + vs], [u0, v0 + vs], l, tint, face); }
  /** One stretch of wall, facing right of a→b. Bays and storeys default to whole tiles. */
  wall(a: P2, b: P2, z0: number, z1: number, layer: string, bays = 0, floors = 0, tint = this.base): void {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = this.tile(layer); if (L < 0.02 || z1 - z0 < 0.02) return; const whole = !/blank|slate|felt|metal|tile|rusticated|cladding/.test(layer); const u = bays || (whole ? Math.max(1, Math.round(L / t.w)) : L / t.w), v = floors || (whole ? Math.max(1, Math.round((z1 - z0) / t.h)) : (z1 - z0) / t.h);
    this.quad([...a, z0], [...b, z0], [...b, z1], [...a, z1], layer, u, v, tint, new Vector3(b[1] - a[1], 0, b[0] - a[0]), Math.floor(this.seed) % 7);
  }
  prism(ring: P2[], z0: number, z1: number, layer: string, floors = 0, tint = this.base, roof: string | null = 'felt', skip?: (i: number) => boolean): void { const r = ccw(ring); r.forEach((p, i) => { if (!skip?.(i)) this.wall(p, r[(i + 1) % r.length]!, z0, z1, layer, 0, floors, tint); }); if (roof) this.flat(r, z1, roof, /blank|felt/.test(roof) ? tint : [1, 1, 1]); }
  flat(ring: P2[], z: number, layer: string, tint = this.base, holes: P2[][] = [], up = true): void { const t = this.tile(layer), all = [ring, ...holes].flat(), f = ShapeUtils.triangulateShape(ring.map((p) => new Vector2(...p)), holes.map((h) => h.map((p) => new Vector2(...p)))); for (const q of f) { const [a, b, c] = q.map((i) => all[i]!) as [P2, P2, P2], u = (p: P2): P2 => [p[0] / t.w, p[1] / t.h]; this.tri([...a, z], [...b, z], [...c, z], u(a), u(b), u(c), this.li(layer), tint, new Vector3(0, up ? 1 : -1, 0)); } }
  /** A ledge running round a building. */
  cornice(ring: P2[], z: number, h = 0.5, out = 0.4, layer = 'blankStone', tint = this.base): void { const r = ccw(ring), o = grow(r, out); r.forEach((p, i) => { const j = (i + 1) % r.length; this.wall(o[i]!, o[j]!, z, z + h, layer, 0, 0, tint); this.quad([...p, z + h], [...r[j]!, z + h], [...o[j]!, z + h], [...o[i]!, z + h], layer, 1, 0.2, tint, new Vector3(0, 1, 0)); this.quad([...p, z], [...r[j]!, z], [...o[j]!, z], [...o[i]!, z], layer, 1, 0.2, tint, new Vector3(0, -1, 0)); }); }
  /** A pitched roof over a rectangle given as four corners; the ridge runs along the first side. */
  gable(r: P2[], z: number, h: number, layer = 'slate', wall = 'blankStone', over = 0.3, tint = this.base): void { const [a, b, c, d] = grow(ccw(r), over) as [P2, P2, P2, P2], m0 = lerp2(d, a, 0.5), m1 = lerp2(b, c, 0.5), t = this.tile(layer), L = Math.hypot(b[0] - a[0], b[1] - a[1]) / t.w, S = Math.hypot(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2, h) / t.h, one: Tint = [1, 1, 1], up = new Vector3(0, 1, 0); this.quad([...a, z], [...b, z], [...m1, z + h], [...m0, z + h], layer, L, S, one, up); this.quad([...c, z], [...d, z], [...m0, z + h], [...m1, z + h], layer, L, S, one, up); const w = this.tile(wall), k = this.li(wall); for (const [p, q, m] of [[b, c, m1], [d, a, m0]] as const) { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) / w.w; this.tri([...p, z], [...q, z], [...m, z + h], [0, 0], [l, 0], [l / 2, h / w.h], k, tint, new Vector3(q[1] - p[1], 0, q[0] - p[0])); } }
  /** Slopes up from every side to a point, or to a smaller outline. */
  cone(ring: P2[], z0: number, top: P2[] | P2, z1: number, layer: string, tint: Tint = [1, 1, 1]): void { const r = ccw(ring), t = this.tile(layer), pt = !Array.isArray(top[0]), tr = pt ? null : ccw(top as P2[]), cx = r.reduce((s, p) => s + p[0], 0) / r.length, cy = r.reduce((s, p) => s + p[1], 0) / r.length; r.forEach((a, i) => { const j = (i + 1) % r.length, b = r[j]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) / t.w, m = lerp2(a, b, 0.5), f = V([m[0] - cx, m[1] - cy, 0.6 * Math.hypot(m[0] - cx, m[1] - cy)]), ta = tr ? tr[i]! : (top as P2), tb = tr ? tr[j]! : (top as P2), s = Math.hypot(m[0] - (ta[0] + tb[0]) / 2, m[1] - (ta[1] + tb[1]) / 2, z1 - z0) / t.h; if (tr) this.quad([...a, z0], [...b, z0], [...tb, z1], [...ta, z1], layer, l, s, tint, f); else this.tri([...a, z0], [...b, z0], [...(top as P2), z1], [0, 0], [l, 0], [l / 2, s], this.li(layer), tint, f); }); }
  battlements(ring: P2[], z: number, h = 1.1, tint = this.base): void { const r = ccw(ring); r.forEach((a, i) => { const b = r[(i + 1) % r.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.9)), rot = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let k = 0; k < n; k++) { const m = lerp2(a, b, (k + 0.5) / n); this.prism(rect(m[0], m[1], (L / n) * 0.55, 0.45, rot), z, z + h, 'blankStone', 0, tint, 'blankStone'); } }); }

  // ---- painted parts
  add(g: BufferGeometry, col: number, glow = 0, solid = true): void { (solid ? this.solids : this.loose).push(part(g, col, glow)); }
  /** A square or flat bar between two points. */
  beam(a: P3, b: P3, w: number, h: number, col: number, solid = false, glow = 0): void { const A = V(a), B = V(b), L = A.distanceTo(B); if (L < 1e-3) return; const g = new BoxGeometry(L, h, w), d = B.clone().sub(A).divideScalar(L); let s = new Vector3().crossVectors(d, new Vector3(0, 1, 0)); if (s.lengthSq() < 1e-4) s.set(0, 0, 1); s.normalize(); const u = new Vector3().crossVectors(s, d).normalize(); g.applyMatrix4(new Matrix4().makeBasis(d, u, s).setPosition(A.add(B).multiplyScalar(0.5))); this.add(g, col, glow, solid); }
  rod(a: P3, b: P3, r: number, col: number, seg = 6, r2 = r, solid = false): void { const A = V(a), B = V(b), g = new CylinderGeometry(r2, r, A.distanceTo(B), seg); g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), B.clone().sub(A).normalize())); const m = A.add(B).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); this.add(g, col, 0, solid); }
  tube(p: P3[], r: number, col: number, n = 40, seg = 8, solid = false): void { this.add(new TubeGeometry(new CatmullRomCurve3(p.map(V)), n, r, seg), col, 0, solid); }
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, col: number, seg = 20, solid = true): void { const g = new CylinderGeometry(r1, r0, h, seg); g.translate(x, z + h / 2, -y); this.add(g, col, 0, solid); }
  ball(x: number, y: number, z: number, r: number, col: number, sx = 1, sy = 1, sz = 1): void { const g = new SphereGeometry(r, 14, 10); g.scale(sx, sz, sy); g.translate(x, z, -y); this.add(g, col, 0, false); }
  block(x: number, y: number, z: number, w: number, d: number, h: number, rot: number, col: number, solid = true, glow = 0): void { const g = new BoxGeometry(w, h, d); g.rotateY(rot); g.translate(x, z + h / 2, -y); this.add(g, col, glow, solid); }
  /** A classical column: base, tapering shaft with fluting suggested by its facets, leafy capital, square cap. */
  column(x: number, y: number, z: number, h: number, r: number, col: number, rich = true, rot = 0): void { this.block(x, y, z, r * 2.7, r * 2.7, r * 0.5, rot, col); this.cyl(x, y, z + r * 0.5, r * 1.28, r * 1.12, r * 0.45, col, 20); const c = rich ? r * 2.2 : r * 0.7; const g = new CylinderGeometry(r * 0.85, r, h - r * 1.35 - c, 40, 1), p = g.attributes.position!; for (let i = 0; i < p.count; i++) if (i % 2) { p.setX(i, p.getX(i) * 0.94); p.setZ(i, p.getZ(i) * 0.94); } const q = g.toNonIndexed(); q.computeVertexNormals(); q.translate(x, z + r * 0.95 + (h - r * 1.35 - c) / 2, -y); this.add(q, col); if (rich) { this.cyl(x, y, z + h - r * 0.4 - c, r * 0.86, r * 1.12, c * 0.45, col, 8); this.cyl(x, y, z + h - r * 0.4 - c * 0.55, r * 0.95, r * 1.38, c * 0.55, col, 8); } else this.cyl(x, y, z + h - r * 0.4 - c, r * 0.88, r * 1.25, c, col, 20); this.block(x, y, z + h - r * 0.4, r * 2.8, r * 2.8, r * 0.4, rot, col); }

  masonry(): BufferGeometry { const g = new BufferGeometry(), f = (k: string, a: number[], n: number) => g.setAttribute(k, new BufferAttribute(new Float32Array(a), n)); f('position', this.pos, 3); f('normal', this.nor, 3); f('uv', this.uv, 2); f('mat', this.mat, 2); f('tint', this.tint, 4); return g; }
  painted(): BufferGeometry | null { const l = [...this.solids, ...this.loose]; return l.length ? mergeGeometries(l, false) : null; }
  /** Triangles for the physics: masonry and the painted parts you could drive into. */
  collision(): [Float32Array, Uint32Array] { const s = this.solids.map((g) => g.attributes.position!.array as Float32Array), n = this.pos.length + s.reduce((a, b) => a + b.length, 0), p = new Float32Array(n); p.set(this.pos); let o = this.pos.length; for (const a of s) { p.set(a, o); o += a.length; } return [p, Uint32Array.from({ length: n / 3 }, (_, i) => i)]; }
}
