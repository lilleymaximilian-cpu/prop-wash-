import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Matrix3, Matrix4, MeshLambertMaterial, SphereGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Shape } from './partRenderer';

/**
 * Cutting a body part in two along a flat plane (the katana): the part and
 * everything stuck to it (clothing, kit, hair) becomes two closed meshes that
 * fit exactly back together, with the cut faces filled in.
 */

/** One convex solid of a body part: a unit shape placed by `local` (in the part's box-centre frame). */
export interface Solid {
  shape: Shape | undefined;
  local: Matrix4;
  colour: Color;
  /** What's inside: flesh and bone, the solid's own material, or nothing (its cut face is drawn by another solid). */
  inside: 'flesh' | 'stuff' | 'none';
  /** Only the cut face, not the outside. */
  faceOnly?: boolean;
}

/** Shared by every cut piece: colours are in the vertices. */
export const SLICE_MATERIAL = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });

const units = new Map<Shape, BufferGeometry>();
function unit(shape: Shape): BufferGeometry {
  let g = units.get(shape);
  if (!g) {
    g = shape === 'round' ? new RoundedBoxGeometry(1, 1, 1, 1, 0.22) : shape === 'cyl' ? new CylinderGeometry(0.5, 0.5, 1, 14) : shape === 'ball' ? new SphereGeometry(0.5, 14, 9) : new BoxGeometry(1, 1, 1);
    if (g.index) g = g.toNonIndexed();
    units.set(shape, g);
  }
  return g;
}

const FLESH = new Color(0x6d0d12);
const MUSCLE = new Color(0x9c2226);
const BONE = new Color(0xe3d6ba);

class Buffers {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  push(p: Vector3, n: Vector3, c: Color): void {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(c.r, c.g, c.b);
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.computeBoundingSphere();
    return g;
  }
}

const nm = new Matrix3();
const u = new Vector3();
const v = new Vector3();
const mid = new Vector3();
const face = new Vector3();

/** Cut `solids` by the plane n·x = d: [the side n points to, the other side]. */
export function sliceSolids(solids: Solid[], n: Vector3, d: number): [BufferGeometry, BufferGeometry] {
  const out: [Buffers, Buffers] = [new Buffers(), new Buffers()];
  for (const s of solids) {
    const g = unit(s.shape ?? 'box');
    const P = g.getAttribute('position');
    const N = g.getAttribute('normal');
    nm.getNormalMatrix(s.local);
    const rim: Vector3[] = [];
    for (let t = 0; t < P.count; t += 3) {
      const tri = [0, 1, 2].map((k) => {
        const p = new Vector3().fromBufferAttribute(P, t + k).applyMatrix4(s.local);
        return { p, q: new Vector3().fromBufferAttribute(N, t + k).applyMatrix3(nm).normalize(), h: n.dot(p) - d };
      });
      for (const side of [0, 1] as const) {
        const sg = side === 0 ? 1 : -1;
        const poly: { p: Vector3; q: Vector3 }[] = [];
        for (let k = 0; k < 3; k++) {
          const a = tri[k]!;
          const b = tri[(k + 1) % 3]!;
          if (a.h * sg >= 0) poly.push(a);
          if (a.h * b.h < 0) {
            const f = a.h / (a.h - b.h);
            const x = { p: a.p.clone().lerp(b.p, f), q: a.q.clone().lerp(b.q, f).normalize() };
            poly.push(x);
            if (side === 0) rim.push(x.p);
          }
        }
        if (s.faceOnly) continue;
        for (let k = 1; k + 1 < poly.length; k++) for (const w of [poly[0]!, poly[k]!, poly[k + 1]!]) out[side].push(w.p, w.q, s.colour);
      }
    }
    if (s.inside === 'none' || rim.length < 3) continue;
    // The solid is convex, so its cut face is too: its rim points in order round the middle.
    mid.set(0, 0, 0);
    for (const p of rim) mid.add(p);
    mid.divideScalar(rim.length);
    u.set(Math.abs(n.x) < 0.8 ? 1 : 0, Math.abs(n.x) < 0.8 ? 0 : 1, 0).cross(n).normalize();
    v.crossVectors(n, u);
    const ring = rim.map((p) => ({ p, a: Math.atan2(face.copy(p).sub(mid).dot(v), face.dot(u)) })).sort((a, b) => a.a - b.a);
    const layers: [number, Color][] = s.inside === 'flesh' ? [[1, FLESH], [0.8, MUSCLE], [0.24, BONE]] : [[1, s.colour.clone().multiplyScalar(0.45)]];
    layers.forEach(([k, c], li) => {
      for (const side of [0, 1] as const) {
        const sg = side === 0 ? -1 : 1; // each half's cut face looks at the other half
        const lift = (s.inside === 'flesh' ? 0.002 : 0) + li * 0.0015;
        const nn = n.clone().multiplyScalar(sg);
        const at = (p: Vector3) => mid.clone().lerp(p, k).addScaledVector(nn, lift);
        const c0 = mid.clone().addScaledVector(nn, lift);
        for (let i = 0; i < ring.length; i++) {
          const a = at(ring[i]!.p);
          const b = at(ring[(i + 1) % ring.length]!.p);
          // Wound to face the way its normal points.
          for (const w of side === 0 ? [c0, b, a] : [c0, a, b]) out[side].push(w, nn, c);
        }
      }
    });
  }
  return [out[0].build(), out[1].build()];
}

/** A box (half sizes `h`) cut by n·x = d: each side's corner points, for a solid shape, and how much of the box the first side has (0–1). */
export function sliceBox(h: Vector3, n: Vector3, d: number): { points: [Float32Array, Float32Array]; share: number } {
  const c: Vector3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) c.push(new Vector3(x * h.x, y * h.y, z * h.z));
  const sides: [number[], number[]] = [[], []];
  for (const p of c) (n.dot(p) >= d ? sides[0] : sides[1]).push(p.x, p.y, p.z);
  for (let i = 0; i < 8; i++) {
    for (const bit of [1, 2, 4]) {
      const j = i | bit;
      if (j === i) continue;
      const a = n.dot(c[i]!) - d;
      const b = n.dot(c[j]!) - d;
      if (a * b >= 0) continue;
      const p = c[i]!.clone().lerp(c[j]!, a / (a - b));
      sides[0].push(p.x, p.y, p.z);
      sides[1].push(p.x, p.y, p.z);
    }
  }
  let inside = 0;
  const K = 6;
  for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) for (let k = 0; k < K; k++) {
    if (n.x * h.x * ((2 * i + 1) / K - 1) + n.y * h.y * ((2 * j + 1) / K - 1) + n.z * h.z * ((2 * k + 1) / K - 1) >= d) inside++;
  }
  return { points: [new Float32Array(sides[0]), new Float32Array(sides[1])], share: inside / K ** 3 };
}
