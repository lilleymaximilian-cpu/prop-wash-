import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { P, PARTS } from './humanoid';

/*
 * What a person's body parts look like close up: shaped limbs, a chest with
 * shoulders, a head with a jaw and neck, hands and shoes, in place of the
 * plain boxes seen from further off. Each fills the same unit cube as the box
 * it stands in for (give or take a toe or a neck), so poses, builds and
 * clothes all carry over. Soft folds and shadow are baked in as a shade.
 */

/** One cross-section, in metres from the part's middle. */
interface Ring {
  y: number;
  /** Half-width (x) and half-depth (z). */
  w: number;
  d: number;
  /** Middle, forward (−) or back. */
  z?: number;
  x?: number;
  /** Squareness (2 round, higher boxier); `front` for the front half where it differs. */
  n?: number;
  front?: number;
  /** Shade, and how creased the cloth is here. */
  s?: number;
  fold?: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Skin a stack of rings (top to bottom or bottom to top), closed at both ends. */
function skin(rings: Ring[], seg: number, sub: number, out: { pos: number[]; col: number[] }, seed = 0): void {
  const rows: { p: Vector3[]; s: number[] }[] = [];
  for (let i = 0; i < rings.length; i++) {
    const a = rings[i]!;
    const b = rings[i + 1];
    for (let k = 0; k < (b ? sub : 1); k++) {
      const t = k / sub;
      const e = t * t * (3 - 2 * t);
      const g = (f: (r: Ring) => number) => (b ? lerp(f(a), f(b), e) : f(a));
      const y = b ? lerp(a.y, b.y, t) : a.y;
      const n = g((r) => r.n ?? 2.4);
      const nf = g((r) => r.front ?? r.n ?? 2.4);
      const fold = g((r) => r.fold ?? 0);
      const p: Vector3[] = [];
      const s: number[] = [];
      for (let j = 0; j < seg; j++) {
        const ang = (j / seg) * Math.PI * 2;
        const c = Math.cos(ang);
        const q = Math.sin(ang);
        const ex = 2 / (q < 0 ? nf : n);
        const crease = Math.sin(ang * 3 + y * 55 + seed) * Math.sin(y * 34 + ang + seed * 2);
        const r = 1 + fold * 0.09 * crease;
        p.push(new Vector3(
          g((v) => v.x ?? 0) + Math.sign(c) * Math.abs(c) ** ex * g((v) => v.w) * r,
          y,
          g((v) => v.z ?? 0) + Math.sign(q) * Math.abs(q) ** ex * g((v) => v.d) * r,
        ));
        s.push(g((v) => v.s ?? 1) * (1 + fold * 0.16 * crease));
      }
      rows.push({ p, s });
    }
  }
  const up = rings[rings.length - 1]!.y > rings[0]!.y;
  const tri = (v: [Vector3, number][]) => {
    if (!up) v.reverse();
    for (const [p, s] of v) {
      out.pos.push(p.x, p.y, p.z);
      out.col.push(s, s, s);
    }
  };
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i]!;
    const b = rows[i + 1]!;
    for (let j = 0; j < seg; j++) {
      const k = (j + 1) % seg;
      tri([[a.p[j]!, a.s[j]!], [b.p[j]!, b.s[j]!], [b.p[k]!, b.s[k]!]]);
      tri([[a.p[j]!, a.s[j]!], [b.p[k]!, b.s[k]!], [a.p[k]!, a.s[k]!]]);
    }
  }
  for (const [row, flip] of [[rows[0]!, false], [rows[rows.length - 1]!, true]] as const) {
    const mid = row.p.reduce((m, v) => m.add(v), new Vector3()).divideScalar(seg);
    for (let j = 0; j < seg; j++) {
      const k = (j + 1) % seg;
      const [u, v] = flip ? [k, j] : [j, k];
      tri([[mid, row.s[0]!], [row.p[u]!, row.s[u]!], [row.p[v]!, row.s[v]!]]);
    }
  }
}

/** Scale from metres to the part's unit cube, with smooth normals worked out at real size. */
function fit(out: { pos: number[]; col: number[] }, size: readonly [number, number, number]): BufferGeometry {
  let geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(out.pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(out.col), 3));
  geo = mergeVertices(geo, 1e-4);
  geo.computeVertexNormals();
  // The instance's matrix scales by `size`; normals go through its inverse transpose, so give them the matching stretch.
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) / size[0], pos.getY(i) / size[1], pos.getZ(i) / size[2]);
    v.set(nor.getX(i) * size[0], nor.getY(i) * size[1], nor.getZ(i) * size[2]).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

const make = (part: number, seg: number, sub: number, ...stacks: Ring[][]): BufferGeometry => {
  const out = { pos: [] as number[], col: [] as number[] };
  stacks.forEach((r, i) => skin(r, i ? 10 : seg, i ? 1 : sub, out, part * 1.7));
  return fit(out, PARTS[part]!.size);
};

/** `s`: −1 for the left arm, 1 for the right; the shoulder leans in to meet the chest. */
const upperArm = (s: number) => make(P.armUL, 10, 1, [
  { y: 0.176, w: 0.03, d: 0.034, x: s * -0.062, s: 1.03 },
  { y: 0.16, w: 0.047, d: 0.052, x: s * -0.048, s: 1.03 },
  { y: 0.125, w: 0.057, d: 0.062, x: s * -0.028, s: 1.02 },
  { y: 0.07, w: 0.056, x: s * -0.013, d: 0.063, fold: 0.4 },
  { y: 0.0, w: 0.052, d: 0.058, fold: 0.7 },
  { y: -0.09, w: 0.048, d: 0.053, fold: 0.9, s: 0.97 },
  { y: -0.175, w: 0.044, d: 0.048, s: 0.9 },
]);
const foreArm = () => make(P.armLL, 10, 1, [
  { y: 0.17, w: 0.044, d: 0.046, s: 0.86 },
  { y: 0.12, w: 0.052, d: 0.054, fold: 1, s: 0.96 },
  { y: 0.02, w: 0.047, d: 0.05, fold: 0.7 },
  { y: -0.055, w: 0.041, d: 0.044, fold: 0.5 },
  { y: -0.074, w: 0.042, d: 0.046, s: 0.9 },
  { y: -0.078, w: 0.028, d: 0.034, s: 0.72 },
  { y: -0.1, w: 0.025, d: 0.042, n: 2.8 },
  { y: -0.135, w: 0.023, d: 0.045, n: 3 },
  { y: -0.165, w: 0.021, d: 0.041, z: -0.004, n: 3, s: 0.9 },
  { y: -0.196, w: 0.015, d: 0.03, z: -0.006, s: 0.86 },
], [
  // Thumb.
  { y: -0.1, w: 0.012, d: 0.013, z: -0.04 },
  { y: -0.135, w: 0.012, d: 0.013, z: -0.058 },
  { y: -0.158, w: 0.008, d: 0.009, z: -0.062 },
]);
const thigh = () => make(P.legUL, 10, 1, [
  { y: 0.262, w: 0.05, d: 0.06, s: 0.98 },
  { y: 0.225, w: 0.076, d: 0.094, z: 0.003 },
  { y: 0.14, w: 0.079, d: 0.095, z: 0.004, fold: 0.5 },
  { y: 0.04, w: 0.076, d: 0.087, fold: 0.5 },
  { y: -0.1, w: 0.067, d: 0.073, fold: 0.6 },
  { y: -0.21, w: 0.06, d: 0.066, s: 0.96, fold: 0.5 },
  { y: -0.25, w: 0.05, d: 0.056, s: 0.9 },
]);
const shin = () => make(P.legLL, 10, 1, [
  { y: 0.245, w: 0.052, d: 0.056, s: 0.88 },
  { y: 0.2, w: 0.061, d: 0.067, fold: 0.8, s: 0.95 },
  { y: 0.09, w: 0.06, d: 0.069, z: 0.008, fold: 0.6 },
  { y: -0.03, w: 0.055, d: 0.06, z: 0.004, fold: 0.7 },
  { y: -0.1, w: 0.058, d: 0.063, fold: 1.1, s: 0.96 },
  { y: -0.113, w: 0.056, d: 0.062, s: 0.8 },
  { y: -0.118, w: 0.042, d: 0.05, z: 0.005, s: 0.66 },
  { y: -0.15, w: 0.041, d: 0.066, z: -0.008 },
  { y: -0.18, w: 0.046, d: 0.115, z: -0.042, n: 2.6, s: 1.04 },
  { y: -0.206, w: 0.05, d: 0.13, z: -0.05, n: 2.8, s: 1 },
  { y: -0.212, w: 0.053, d: 0.134, z: -0.05, n: 2.8, s: 0.42 },
  { y: -0.232, w: 0.052, d: 0.133, z: -0.05, n: 2.8, s: 0.38 },
]);
const torso = () => make(P.torso, 14, 2, [
  { y: -0.29, w: 0.15, d: 0.108, n: 3, s: 0.7 },
  { y: -0.272, w: 0.178, d: 0.124, n: 3, s: 0.88 },
  { y: -0.2, w: 0.18, d: 0.127, n: 3, fold: 0.5 },
  { y: -0.08, w: 0.176, d: 0.125, n: 3, fold: 0.45 },
  { y: 0.06, w: 0.195, d: 0.13, n: 3.2, fold: 0.25 },
  { y: 0.15, w: 0.23, d: 0.126, n: 3, s: 1.01 },
  { y: 0.2, w: 0.25, d: 0.112, n: 2.7, s: 1.03 },
  { y: 0.232, w: 0.215, d: 0.094, n: 2.4, s: 1.04 },
  { y: 0.256, w: 0.125, d: 0.083, n: 2.3, s: 1.02 },
  { y: 0.278, w: 0.076, d: 0.074, s: 0.9 },
  { y: 0.292, w: 0.066, d: 0.068, s: 0.7 },
]);
const pelvis = () => make(P.pelvis, 12, 2, [
  { y: -0.125, w: 0.05, d: 0.05, s: 0.8 },
  { y: -0.09, w: 0.12, d: 0.085, n: 2.6, s: 0.92 },
  { y: -0.04, w: 0.164, d: 0.104, n: 2.8 },
  { y: 0.03, w: 0.17, d: 0.112, n: 3 },
  { y: 0.09, w: 0.164, d: 0.11, n: 3 },
  { y: 0.115, w: 0.15, d: 0.1, s: 0.8 },
]);
const head = () => make(P.head, 16, 2, [
  { y: -0.2, w: 0.062, d: 0.064, z: 0.022, s: 0.8 },
  { y: -0.15, w: 0.05, d: 0.054, z: 0.02, s: 0.8 },
  { y: -0.105, w: 0.05, d: 0.056, z: 0.014, s: 0.66 },
  { y: -0.098, w: 0.052, d: 0.076, z: -0.028, s: 0.84, front: 3, n: 2.4 },
  { y: -0.075, w: 0.07, d: 0.094, z: -0.018, front: 3.4, n: 2.4, s: 0.96 },
  { y: -0.035, w: 0.084, d: 0.106, z: -0.008, front: 4, n: 2.4 },
  { y: 0.025, w: 0.093, d: 0.113, z: 0.0, front: 4.4, n: 2.4, s: 1.02 },
  { y: 0.07, w: 0.097, d: 0.117, z: 0.004, front: 4, n: 2.4, s: 1.03 },
  { y: 0.11, w: 0.092, d: 0.11, z: 0.005, front: 3, n: 2.4 },
  { y: 0.145, w: 0.066, d: 0.08, z: 0.006 },
  { y: 0.16, w: 0.03, d: 0.04, z: 0.006 },
]);
/** Hair, or a helmet: close to the head, tucked in at the bottom edge, lower at the back than over the brow, with locks running through it. */
const cap = () => make(P.helmet, 20, 2, [
  { y: -0.05, w: 0.094, d: 0.09, z: 0.028, s: 0.66, n: 2.5 },
  { y: -0.036, w: 0.101, d: 0.112, z: 0.012, s: 0.82, n: 2.5, front: 2.8 },
  { y: -0.012, w: 0.104, d: 0.122, z: 0.006, n: 2.3, front: 2.6, fold: 0.6, s: 0.94 },
  { y: 0.022, w: 0.1, d: 0.118, z: 0.006, n: 2.2, fold: 0.8, s: 1.02 },
  { y: 0.05, w: 0.085, d: 0.101, z: 0.007, n: 2.1, fold: 0.8, s: 1.08 },
  { y: 0.072, w: 0.058, d: 0.07, z: 0.008, n: 2, fold: 0.6, s: 1.12 },
  { y: 0.083, w: 0.024, d: 0.03, z: 0.008, n: 2, s: 1.14 },
], [
  // Down over the ears and the back of the head to the nape.
  { y: -0.02, w: 0.101, d: 0.078, z: 0.046, s: 0.94 },
  { y: -0.07, w: 0.1, d: 0.066, z: 0.056, s: 0.9 },
  { y: -0.11, w: 0.092, d: 0.05, z: 0.062, s: 0.84 },
  { y: -0.15, w: 0.07, d: 0.036, z: 0.06, s: 0.74 },
  { y: -0.165, w: 0.055, d: 0.02, z: 0.055, s: 0.64 },
]);

/** The shapes, and which one each body part uses (none for the rifle). */
export function bodyShapes(): { geos: BufferGeometry[]; of: (number | undefined)[] } {
  const geos = [pelvis(), torso(), head(), cap(), upperArm(-1), foreArm(), thigh(), shin(), upperArm(1)];
  return { geos, of: [0, 1, 2, 3, 4, 5, 8, 5, 6, 7, 6, 7, undefined] };
}

/** A box with its edges taken off and rounded shading, for the small things: features, hair, bags. 44 triangles. */
export function softBox(): BufferGeometry {
  const c = 0.5;
  const k = 0.33;
  const pos: number[] = [];
  const s = [-1, 1] as const;
  const face = (...p: number[][]) => {
    const [a, b, d] = [0, 1, 2].map((i) => new Vector3(...(p[i] as [number, number, number])));
    const out = b!.clone().sub(a!).cross(d!.clone().sub(a!)).dot(a!) > 0;
    const q = out ? p : [...p].reverse();
    for (let i = 1; i < q.length - 1; i++) pos.push(...q[0]!, ...q[i]!, ...q[i + 1]!);
  };
  for (const a of s) {
    face([a * c, -k, -k], [a * c, k, -k], [a * c, k, k], [a * c, -k, k]);
    face([-k, a * c, -k], [k, a * c, -k], [k, a * c, k], [-k, a * c, k]);
    face([-k, -k, a * c], [k, -k, a * c], [k, k, a * c], [-k, k, a * c]);
    for (const b of s) {
      face([a * c, b * k, -k], [a * c, b * k, k], [a * k, b * c, k], [a * k, b * c, -k]);
      face([a * c, -k, b * k], [a * c, k, b * k], [a * k, k, b * c], [a * k, -k, b * c]);
      face([-k, a * c, b * k], [k, a * c, b * k], [k, a * k, b * c], [-k, a * k, b * c]);
      for (const d of s) face([a * c, b * k, d * k], [a * k, b * c, d * k], [a * k, b * k, d * c]);
    }
  }
  let geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo = mergeVertices(geo, 1e-4);
  geo.computeVertexNormals();
  return geo;
}
