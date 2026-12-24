import { BufferAttribute, BufferGeometry, CylinderGeometry, Mesh, MeshBasicMaterial, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import type { StaticBuilder } from '../builder';
import {
  B, BC, BRASS, BRONZE, C, COUNTER_END, COUNTER_Z, DARK, F, GOLD, HALL, HD, HW, LIME_LIGHT, MARBLE, MARBLE_GREEN, NOTE, PAPER,
  SIDE_WINDOWS, STEEL, TELLER_X, TO, WALNUT, WALNUT_LIGHT, WINDOWS, WIN_Y,
} from './bankPlan';
import { put } from './park';

/*
 * The bank's finishing touches: mouldings and casings, what's on the desks,
 * wires and vents, the ledges outside. Nothing in here is solid or ever moves,
 * so it all goes into the few big meshes the building's drawn as, and costs
 * no more to draw than the triangles in it.
 */

const nc = { collide: false } as const;
const WHITE = 0xf6f1e4;
type Sign = (text: string, w: number, hh: number, bg: string, fg: string, x: number, y: number, z: number, faceDeg?: number) => unknown;
export interface TrimParts {
  /** The outside; upstairs and downstairs indoors; then what glows: outside after dark, upstairs, downstairs. */
  b: StaticBuilder;
  v: StaticBuilder;
  low: StaticBuilder;
  lit: StaticBuilder;
  glow: StaticBuilder;
  lowGlow: StaticBuilder;
  sign: Sign;
}

type P3 = [number, number, number];
/** Flat faces, each its own four corners (laid out like BoxGeometry's, which is how the light's picture finds them) or three. */
class Faces {
  private readonly at: number[] = [];
  private readonly out: number[] = [];
  private readonly ix: number[] = [];
  add(...p: P3[]): this {
    const v = p.map((q) => new Vector3(...q));
    const n = v[2]!.clone().sub(v[0]!).cross(v[1]!.clone().sub(v[0]!)).normalize();
    const k = this.at.length / 3;
    for (const q of v) {
      this.at.push(q.x, q.y, q.z);
      this.out.push(n.x, n.y, n.z);
    }
    this.ix.push(k, k + 2, k + 1);
    if (v.length > 3) this.ix.push(k + 2, k + 3, k + 1);
    return this;
  }
  /** Four corners in rows of two, whichever way round makes it face `n`. */
  quad(a: P3, b: P3, c: P3, d: P3, n: P3): this {
    const [e, f] = [new Vector3(...b).sub(new Vector3(...a)), new Vector3(...c).sub(new Vector3(...a))];
    return f.cross(e).dot(new Vector3(...n)) > 0 ? this.add(a, b, c, d) : this.add(b, a, d, c);
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.out), 3));
    g.setIndex(this.ix);
    return g;
  }
}

/** A box with its edges taken off. */
export function bevelled(sx: number, sy: number, sz: number, c = 0.012): BufferGeometry {
  const f = new Faces();
  const s = [sx / 2, sy / 2, sz / 2] as const;
  const p = (axis: number, sign: number, u: number, w: number): P3 => {
    // On the face of `axis`, at its (u, w) corner, in from the edge.
    const q: P3 = [0, 0, 0];
    q[axis] = sign * s[axis]!;
    q[(axis + 1) % 3] = u * (s[(axis + 1) % 3]! - c);
    q[(axis + 2) % 3] = w * (s[(axis + 2) % 3]! - c);
    return q;
  };
  for (let a = 0; a < 3; a++) for (const k of [-1, 1]) {
    const n: P3 = [0, 0, 0];
    n[a] = k;
    f.quad(p(a, k, -1, -1), p(a, k, 1, -1), p(a, k, -1, 1), p(a, k, 1, 1), n);
    // The edge between this face and the next one round.
    for (const j of [-1, 1]) {
      const m: P3 = [...n];
      m[(a + 1) % 3] = j;
      f.quad(p(a, k, j, -1), p(a, k, j, 1), p((a + 1) % 3, j, -1, k), p((a + 1) % 3, j, 1, k), m);
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const [a, b, d] = [p(0, x, y, z), p(1, y, z, x), p(2, z, x, y)];
    if (x * y * z > 0) f.add(a, d, b);
    else f.add(a, b, d);
  }
  return f.geometry();
}

/** The front of something let into a wall, facing +Z: raised, with sloping edges and no back. */
export function raised(w: number, hh: number, d: number, c: number): BufferGeometry {
  const f = new Faces();
  const [x, y] = [w / 2, hh / 2];
  const o = (i: number, j: number): P3 => [i * x, j * y, 0];
  const t = (i: number, j: number): P3 => [i * (x - c), j * (y - c), d];
  f.quad(t(-1, 1), t(1, 1), t(-1, -1), t(1, -1), [0, 0, 1]);
  for (const s of [-1, 1]) f.quad(o(s, -1), o(s, 1), t(s, -1), t(s, 1), [s, 0, 1]).quad(o(-1, s), o(1, s), t(-1, s), t(1, s), [0, s, 1]);
  return f.geometry();
}
/** A little flat label, facing +Z. */
export function plate(w: number, hh: number): BufferGeometry {
  const [x, y] = [w / 2, hh / 2];
  return new Faces().quad([-x, y, 0], [x, y, 0], [-x, -y, 0], [x, -y, 0], [0, 0, 1]).geometry();
}
/** An ingot: wider at the foot. `l` long, along X. */
export function ingot(l: number, hh: number, w: number): BufferGeometry {
  const f = new Faces();
  const k = 0.014;
  const o = (i: number, j: number): P3 => [(i * l) / 2, 0, (j * w) / 2];
  const t = (i: number, j: number): P3 => [i * (l / 2 - k), hh, j * (w / 2 - k)];
  f.quad(t(-1, -1), t(1, -1), t(-1, 1), t(1, 1), [0, 1, 0]);
  for (const s of [-1, 1]) f.quad(o(s, -1), o(s, 1), t(s, -1), t(s, 1), [s, 0.2, 0]).quad(o(-1, s), o(1, s), t(-1, s), t(1, s), [0, 0.2, s]);
  return f.geometry();
}
/** Long leaves arching out of a pot, seen from both sides. */
export function leaves(n: number, seed: number): BufferGeometry {
  const f = new Faces();
  for (let i = 0; i < n; i++) {
    const a = i * 2.399 + seed;
    const lean = 0.12 + Math.abs((i * 7 + Math.round(seed * 3)) % 5) * 0.085;
    const tall = 1.15 - lean * 0.45;
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    const at = (t: number, side: number): P3 => {
      const r = 0.05 + lean * t + lean * t * t * 0.55;
      const w = 0.062 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)) ** 0.7 * side;
      return [cx * r - cz * w, tall * (t * 1.35 - t * t * (0.35 + lean * 0.5)) + Math.abs(side) * 0.02 * (1 - t), cz * r + cx * w];
    };
    const N = 5;
    for (let k = 0; k < N; k++) {
      const [t0, t1] = [k / N, (k + 1) / N];
      for (const s of [-1, 1]) {
        const [p, q, r, z] = [at(t0, 0), at(t0, s), at(t1, 0), at(t1, s)];
        f.add(p, q, r, z).add(q, p, z, r);
      }
    }
  }
  return f.geometry();
}

/** A tube from point to point. */
function wire(v: StaticBuilder, pts: P3[], r: number, col: number, seg = 5): void {
  for (let i = 1; i < pts.length; i++) {
    const [a, c] = [new Vector3(...pts[i - 1]!), new Vector3(...pts[i]!)];
    const d = c.clone().sub(a);
    const l = d.length();
    const g = new CylinderGeometry(r, r, l + r, seg, 1, true).toNonIndexed();
    g.rotateX(Math.acos(Math.max(-1, Math.min(1, d.y / l)))).rotateY(Math.atan2(d.x, d.z));
    put(v, g, (a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, col);
  }
}
const drum = (v: StaticBuilder, x: number, y: number, z: number, r: number, hh: number, col: number, r2 = r, seg = 14) => put(v, new CylinderGeometry(r2, r, hh, seg), x, y + hh / 2, z, col);

/** Mouldings all round a room: each step is [how far out, height, its bottom]. */
function around(v: StaticBuilder, x: readonly [number, number], z: readonly [number, number], steps: readonly (readonly [number, number, number])[], col: number): void {
  for (const [out, hh, y] of steps) {
    for (const [at, s] of [[z[0], 1], [z[1], -1]] as const) v.box((x[0] + x[1]) / 2, y + hh / 2, at + (s * out) / 2, x[1] - x[0], hh, out, col, nc);
    for (const [at, s] of [[x[0], 1], [x[1], -1]] as const) v.box(at + (s * out) / 2, y + hh / 2, (z[0] + z[1]) / 2, out, hh, z[1] - z[0], col, nc);
  }
}
/** A picture-frame of moulding on a wall. `axis`: the way the wall runs; `s`: which way it faces. */
function panel(v: StaticBuilder, axis: 'x' | 'z', at: number, s: number, a0: number, a1: number, y0: number, y1: number, col: number, w = 0.05, d = 0.03): void {
  const bit = (a: number, y: number, sa: number, sy: number) => (axis === 'x' ? v.box(a, y, at + (s * d) / 2, sa, sy, d, col, nc) : v.box(at + (s * d) / 2, y, a, d, sy, sa, col, nc));
  for (const y of [y0, y1]) bit((a0 + a1) / 2, y, a1 - a0 + w, w);
  for (const a of [a0, a1]) bit(a, (y0 + y1) / 2, w, y1 - y0 - w);
}
/** A slatted vent on a wall. */
function louvre(v: StaticBuilder, axis: 'x' | 'z', at: number, s: number, a: number, y: number, w: number, hh: number, col: number): void {
  const bit = (da: number, dy: number, off: number, sa: number, sy: number, sd: number, c: number) =>
    axis === 'x' ? v.box(a + da, y + dy, at + s * off, sa, sy, sd, c, nc) : v.box(at + s * off, y + dy, a + da, sd, sy, sa, c, nc);
  bit(0, 0, 0.012, w, hh, 0.02, DARK);
  panel(v, axis, at, s, a - w / 2, a + w / 2, y - hh / 2, y + hh / 2, col, 0.05, 0.06);
  const n = Math.max(3, Math.round(hh / 0.085));
  for (let i = 0; i < n; i++) bit(0, ((i + 0.5) / n - 0.5) * hh, 0.035, w - 0.04, 0.03, 0.03, col);
}
/** Thin strips making a suspended ceiling. */
function ceilingGrid(v: StaticBuilder, x: readonly [number, number], z: readonly [number, number], y: number, col: number): void {
  const [nx, nz] = [Math.round((x[1] - x[0]) / 0.9), Math.round((z[1] - z[0]) / 0.6)];
  for (let i = 1; i < nx; i++) v.box(x[0] + ((x[1] - x[0]) * i) / nx, y - 0.006, (z[0] + z[1]) / 2, 0.026, 0.014, z[1] - z[0], col, nc);
  for (let i = 1; i < nz; i++) v.box((x[0] + x[1]) / 2, y - 0.005, z[0] + ((z[1] - z[0]) * i) / nz, x[1] - x[0], 0.012, 0.026, col, nc);
}
/** A keypad on a wall, its wire going up it. */
function keypad(v: StaticBuilder, glow: StaticBuilder, axis: 'x' | 'z', at: number, s: number, a: number, y: number, top: number): void {
  const bit = (g: StaticBuilder, da: number, yy: number, off: number, sa: number, sy: number, sd: number, c: number) =>
    axis === 'x' ? g.box(a + da, yy, at + s * off, sa, sy, sd, c, nc) : g.box(at + s * off, yy, a + da, sd, sy, sa, c, nc);
  bit(v, 0, y, 0.02, 0.14, 0.22, 0.04, 0x2a2f34);
  bit(glow, 0, y + 0.07, 0.042, 0.1, 0.035, 0.004, 0x49d17a);
  for (let i = 0; i < 9; i++) bit(v, ((i % 3) - 1) * 0.034, y + 0.02 - Math.floor(i / 3) * 0.036, 0.044, 0.024, 0.024, 0.008, 0xc6ccd0);
  bit(v, 0, (y + 0.11 + top) / 2, 0.012, 0.022, top - y - 0.11, 0.022, 0xb8bbb8);
}
function clock(v: StaticBuilder, x: number, y: number, z: number, r: number, hour: number, minute: number): void {
  const face = (rr: number, d: number, col: number, zz: number) => put(v, new CylinderGeometry(rr, rr, d, 28).rotateX(Math.PI / 2), x, y, zz, col);
  face(r, 0.06, BRASS, z - 0.03);
  face(r * 0.86, 0.02, PAPER, z - 0.066);
  const hand = (turn: number, l: number, w: number) => {
    const a = -turn * Math.PI * 2;
    v.box(x + Math.sin(a) * l * 0.5, y + Math.cos(a) * l * 0.5, z - 0.082, w, l, 0.008, DARK, { collide: false, rollDeg: (-a * 180) / Math.PI });
  };
  hand((hour + minute / 60) / 12, r * 0.5, 0.026);
  hand(minute / 60, r * 0.74, 0.018);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    v.box(x + Math.sin(a) * r * 0.74, y + Math.cos(a) * r * 0.74, z - 0.078, 0.016, i % 3 ? 0.03 : 0.055, 0.004, DARK, { collide: false, rollDeg: (-a * 180) / Math.PI });
  }
}
/** Sheets in a heap, none quite square to the next. */
function papers(v: StaticBuilder, x: number, y: number, z: number, n: number, turn = 0): void {
  for (let i = 0; i < n; i++) v.box(x + Math.sin(i * 5 + x) * 0.02, y + 0.006 + i * 0.012, z + Math.cos(i * 7 + z) * 0.02, 0.21, 0.01, 0.297, i % 4 === 2 ? 0xf2e3b4 : PAPER, { collide: false, yawDeg: turn + Math.sin(i * 3.1 + x * 4) * 11 });
}
function telephone(v: StaticBuilder, x: number, y: number, z: number, faceDeg: number): void {
  v.pushFrame(x, y, z, faceDeg);
  put(v, bevelled(0.2, 0.06, 0.22, 0.012), 0, 0.03, 0, DARK);
  v.box(0.03, 0.064, 0.02, 0.1, 0.008, 0.12, 0x9aa1a8, nc);
  put(v, bevelled(0.05, 0.045, 0.23, 0.015), -0.065, 0.085, 0, 0x2a2f34);
  v.popFrame();
}
function mug(v: StaticBuilder, x: number, y: number, z: number, col: number): void {
  drum(v, x, y, z, 0.038, 0.095, col, 0.04, 12);
  drum(v, x, y + 0.09, z, 0.034, 0.007, 0x3a2416, 0.034, 10);
  put(v, new TorusGeometry(0.026, 0.007, 5, 10), x + 0.045, y + 0.05, z, col);
}
/** A banker's lamp: brass stem, green glass shade. */
function deskLamp(v: StaticBuilder, glow: StaticBuilder, x: number, y: number, z: number): void {
  drum(v, x, y, z, 0.07, 0.02, BRASS, 0.055);
  drum(v, x, y + 0.02, z, 0.01, 0.26, BRASS, 0.01, 8);
  put(v, new CylinderGeometry(0.055, 0.055, 0.26, 14, 1, false, Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI), x, y + 0.28, z, 0x1f6b48);
  glow.box(x, y + 0.274, z, 0.2, 0.012, 0.03, 0xfff0c8, nc);
}

// ---------------------------------------------------------------------------
export function trim(t: TrimParts): void {
  outside(t);
  windowsInside(t);
  bankingHall(t);
  managers(t);
  security(t);
  backRooms(t);
  below(t);
}

function outside({ b, lit }: TrimParts): void {
  const face = -HD;
  // Each tall window: an outer moulding, a hood on two brackets, a panel under the sill.
  const dress = (axis: 'x' | 'z', at: number, s: number, m: number, w: number) => {
    const bit = (a: number, y: number, off: number, sa: number, sy: number, sd: number, col = LIME_LIGHT) =>
      axis === 'x' ? put(b, bevelled(sa, sy, sd, 0.02), m + a, y, at + s * off, col) : put(b, bevelled(sd, sy, sa, 0.02), at + s * off, y, m + a, col);
    const [y0, y1] = WIN_Y;
    for (const q of [-1, 1]) {
      bit(q * (w / 2 + 0.27), (y0 + y1) / 2 + 0.1, 0.06, 0.12, y1 - y0 + 0.24, 0.22);
      bit(q * (w / 2 + 0.24), y1 + 0.27, 0.16, 0.16, 0.36, 0.3);
      bit(q * (w / 2 + 0.05), y0 - 0.28, 0.1, 0.16, 0.18, 0.2);
    }
    bit(0, y1 + 0.5, 0.2, w + 1.0, 0.1, 0.46);
    bit(0, y1 + 0.42, 0.15, w + 0.84, 0.07, 0.34);
    panel(b, axis, at, s, m - w / 2 + 0.08, m + w / 2 - 0.08, 1.16, 1.62, LIME_LIGHT, 0.06, 0.05);
  };
  for (const o of WINDOWS) dress('x', face, -1, (o.a0 + o.a1) / 2, o.a1 - o.a0);
  for (const o of SIDE_WINDOWS) dress('z', -HW, -1, (o.a0 + o.a1) / 2, o.a1 - o.a0);
  dress('z', HW, 1, (SIDE_WINDOWS[0]!.a0 + SIDE_WINDOWS[0]!.a1) / 2, 1.6);
  // Under the portico: a coffered ceiling, and a lantern on a chain.
  for (const x of [-7.6, -6.5, -4.15, -2.4, 0, 2.4, 4.15, 6.5, 7.6]) b.box(x, 6.92, -11.72, 0.26, 0.1, 2.3, LIME_LIGHT, nc);
  for (const z of [-12.72, -11.6, -10.66]) b.box(0, 6.9, z, 15.6, 0.12, 0.24, LIME_LIGHT, nc);
  wire(b, [[0, 6.9, -11.9], [0, 6.3, -11.9]], 0.014, BRONZE);
  for (const y of [6.26, 5.62]) put(b, bevelled(0.42, 0.07, 0.42, 0.02), 0, y, -11.9, BRONZE);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * 0.17, 5.94, -11.9 + z * 0.17, 0.03, 0.6, 0.03, BRONZE, nc);
  lit.box(0, 5.94, -11.9, 0.28, 0.54, 0.28, 0xffe2a6, nc);
  // The wall behind the columns: panels either side of the doors, a mat, studs on the door frame.
  for (const s of [-1, 1]) {
    for (const [a0, a1] of [[2.95, 3.25], [5.75, 7.15]] as const) panel(b, 'x', face, -1, s * a0, s * a1, F + 2.35, 6.3, LIME_LIGHT, 0.07, 0.05);
    for (let y = F + 0.25; y < F + 3.1; y += 0.41) put(b, new SphereGeometry(0.035, 8, 5), s * 1.68, y, face - 0.18, BRASS);
  }
  b.box(0, F + 0.008, -11.25, 2.7, 0.016, 1.1, 0x2a2622, nc);
  // Fine lines on the long slabs across the front.
  for (const y of [7.1, 7.86]) b.box(0, y, -13.03, 16.1, 0.05, 0.06, LIME_LIGHT, nc);
  for (let x = -7.8; x <= 7.8; x += 0.44) b.box(x, 7.9, -13.12, 0.2, 0.12, 0.2, LIME_LIGHT, nc);
  // Low vents through the granite, higher ones at the back.
  for (const s of [-1, 1]) for (const z of [-5.4, 2, 6]) louvre(b, 'z', s * (HW + 0.12), s, z + 0.02, 0.45, 0.6, 0.34, BRONZE);
  for (const x of [-11.2, -5.6, 5.6]) louvre(b, 'x', HD + 0.12, 1, x, 0.45, 0.6, 0.34, BRONZE);
  for (const x of [-12, -7, 7]) louvre(b, 'x', HD, 1, x, 5.5, 1.1, 0.7, 0x6f777d);
  // Rain pipes, with a hopper at the top and straps down them.
  const pipe = (x: number, z: number) => {
    drum(b, x, 0.12, z, 0.06, 7.0, 0x33383c, 0.06, 10);
    put(b, new CylinderGeometry(0.17, 0.08, 0.32, 4).rotateY(Math.PI / 4), x, 7.2, z, 0x33383c);
    for (const y of [1.6, 3.5, 5.4]) drum(b, x, y, z, 0.078, 0.07, 0x33383c, 0.078, 10);
  };
  for (const s of [-1, 1]) pipe(s * (HW + 0.13), 2.0);
  for (const x of [-13.7, 8.35, -3.2]) pipe(x, HD + 0.13);
  // Cameras looking down the walls, and the alarm's box up out of reach.
  const eye = (x: number, y: number, z: number, faceDeg: number) => {
    b.pushFrame(x, y, z, faceDeg);
    b.box(0, 0.12, 0.14, 0.09, 0.14, 0.06, STEEL, nc);
    b.box(0, 0.1, 0.0, 0.035, 0.035, 0.26, STEEL, nc);
    put(b, bevelled(0.12, 0.12, 0.34, 0.02).rotateX(-0.32), 0, 0, -0.14, 0xe6e8e8);
    b.box(0, 0.08, -0.17, 0.15, 0.016, 0.4, 0xc9cdcf, { collide: false, pitchDeg: -18 });
    b.box(0, -0.065, -0.31, 0.08, 0.08, 0.03, DARK, { collide: false, pitchDeg: -18 });
    b.popFrame();
  };
  eye(3.55, 5.0, face - 0.16, -30);
  eye(-3.55, 5.0, face - 0.16, 30);
  eye(13.9, 6.1, face - 0.26, 40);
  eye(-13.9, 6.1, face - 0.26, -40);
  eye(-3.7, 4.6, HD + 0.16, 160);
  eye(1.6, 4.9, HD + 0.16, 200);
  put(b, bevelled(0.42, 0.5, 0.16, 0.03), 13.9, 5.2, face - 0.18, 0xd8b13c);
  b.box(13.9, 5.02, face - 0.27, 0.12, 0.06, 0.03, 0x8a2a20, nc);
  // Wires along the back wall, from box to box.
  put(b, bevelled(0.4, 0.55, 0.18, 0.02), 1.3, 2.5, HD + 0.09, 0x7d858b);
  wire(b, [[1.3, 2.78, HD + 0.04], [1.3, 4.7, HD + 0.04], [8.1, 4.7, HD + 0.04]], 0.022, 0x4b5258);
  wire(b, [[1.2, 2.78, HD + 0.04], [1.2, 4.62, HD + 0.04], [-3.0, 4.62, HD + 0.04]], 0.016, DARK);
}

function windowsInside({ v }: TrimParts): void {
  const one = (axis: 'x' | 'z', at: number, s: number, m: number, w: number, y0: number, drapes: boolean) => {
    const bit = (a: number, y: number, off: number, sa: number, sy: number, sd: number, col: number, c = 0) => {
      const [g, x, z] = axis === 'x' ? [bevelled(sa, sy, sd, c || 0.008), m + a, at + s * off] as const : [bevelled(sd, sy, sa, c || 0.008), at + s * off, m + a] as const;
      put(v, g, x, y, z, col);
    };
    const [w0, w1] = WIN_Y;
    // The sides of the opening, a casing round it, a sill.
    for (const q of [-1, 1]) {
      bit(q * (w / 2 - 0.01), (w0 + w1) / 2, -0.09, 0.03, w1 - w0, 0.18, WHITE);
      bit(q * (w / 2 + 0.09), (w0 + w1) / 2, 0.035, 0.2, w1 - w0 + 0.02, 0.07, WHITE, 0.02);
      bit(q * (w / 2 + 0.17), (w0 + w1) / 2 + 0.05, 0.05, 0.05, w1 - w0 + 0.12, 0.1, WHITE, 0.015);
    }
    bit(0, w1 - 0.01, -0.09, w, 0.03, 0.18, WHITE);
    bit(0, w1 + 0.12, 0.05, w + 0.42, 0.22, 0.1, WHITE, 0.02);
    bit(0, w1 + 0.26, 0.09, w + 0.56, 0.07, 0.18, WHITE, 0.02);
    bit(0, w0 - 0.02, 0.03, w + 0.44, 0.06, 0.34, MARBLE, 0.015);
    if (drapes) {
      // Long curtains tied back, on a pole.
      for (const q of [-1, 1]) for (let i = 0; i < 6; i++) bit(q * (w / 2 + 0.42 - i * 0.095), (y0 + 0.05 + w1 + 0.1) / 2, 0.13 + (i % 2) * 0.05, 0.11, w1 - y0 + 0.05, 0.07, 0x6d2a32, 0.025);
      bit(0, w1 + 0.16, 0.16, w + 1.15, 0.05, 0.05, BRASS, 0.015);
      for (const q of [-1, 1]) bit(q * (w / 2 + 0.6), w1 + 0.16, 0.16, 0.1, 0.1, 0.1, BRASS, 0.03);
      return;
    }
    // A radiator under it.
    for (let i = -6; i <= 6; i++) bit(i * 0.1, y0 + 0.56, 0.12, 0.075, 0.66, 0.1, 0xe9e4d6, 0.02);
    for (const y of [y0 + 0.28, y0 + 0.84]) bit(0, y, 0.12, 1.36, 0.05, 0.05, 0xe9e4d6);
  };
  for (const o of WINDOWS) one('x', -HD + 0.53, 1, (o.a0 + o.a1) / 2, o.a1 - o.a0, F, o.a0 > 6);
  for (const o of SIDE_WINDOWS) one('z', -HW + 0.53, 1, (o.a0 + o.a1) / 2, o.a1 - o.a0, F, false);
  one('z', HW - 0.53, -1, (SIDE_WINDOWS[0]!.a0 + SIDE_WINDOWS[0]!.a1) / 2, 1.6, F, true);
  // The back door's opening, seen from inside.
  const o = TO.back;
  const m = (o.a0 + o.a1) / 2;
  for (const q of [-1, 1]) v.box(m + q * ((o.a1 - o.a0) / 2 - 0.03), (o.b0 + o.b1) / 2, 10.09, 0.03, o.b1 - o.b0, 0.23, 0x4b545b, nc);
  v.box(m, o.b1 - 0.02, 10.09, o.a1 - o.a0, 0.03, 0.23, 0x4b545b, nc);
  v.box(m, o.b0 - 0.012, 10.09, o.a1 - o.a0, 0.044, 0.23, 0x6f7274, nc);
}

function bankingHall({ v, glow, sign }: TrimParts): void {
  const [x, z] = [[-14.47, 5.97], [-9.97, 1.47]] as const;
  // A deep cornice, hollow at the top where the hidden lamps are, with blocks under it.
  around(v, x, z, [[0.3, 0.06, HALL - 0.78], [0.24, 0.06, HALL - 0.84], [0.1, 0.12, HALL - 0.98], [0.06, 0.05, HALL - 1.2], [0.14, 0.1, HALL - 0.13]], WHITE);
  for (let a = x[0] + 0.3; a < x[1] - 0.1; a += 0.42) for (const [at, s] of [[z[0], 1], [z[1], -1]] as const) v.box(a, HALL - 0.9, at + s * 0.13, 0.17, 0.12, 0.13, WHITE, nc);
  for (let a = z[0] + 0.3; a < z[1] - 0.1; a += 0.42) for (const [at, s] of [[x[0], 1], [x[1], -1]] as const) v.box(at + s * 0.13, HALL - 0.9, a, 0.13, 0.12, 0.17, WHITE, nc);
  // Panels on the walls.
  for (const [a0, a1] of [[-14.1, -11.3], [-10.95, -8.15], [-1.0, 2.1], [2.5, 5.6]] as const) panel(v, 'x', z[1], -1, a0, a1, 4.25, 6.45, WHITE, 0.08, 0.04);
  for (const [a0, a1] of [[-9.6, -7.0], [-4.7, -1.9], [-1.5, 1.1]] as const) panel(v, 'z', x[1], -1, a0, a1, 4.25, 6.45, WHITE, 0.08, 0.04);
  for (const [a0, a1] of [[-2.2, 0.95]] as const) panel(v, 'z', x[0], 1, a0, a1, 4.6, 6.45, WHITE, 0.08, 0.04);
  // What time it is.
  [[-13.6, 9, 12], [-12.7, 4, 12], [-11.8, 6, 12]].forEach(([a, hh, mm]) => clock(v, a!, 5.5, z[1] - 0.01, 0.36, hh!, mm!));
  sign('LONDON        NEW YORK        TOKYO', 2.55, 0.14, '#efe8d8', '#3a2a18', -12.7, 4.98, 1.44);
  // Plaster roses over the chandeliers, cups under their candles, chains.
  for (const [cx, cz] of [[-1.9, -6.3], [-1.9, -1.2], [-9.6, -1.2]] as const) {
    drum(v, cx, HALL - 0.06, cz, 0.42, 0.06, WHITE, 0.55, 28);
    put(v, new TorusGeometry(0.34, 0.035, 6, 28).rotateX(Math.PI / 2), cx, HALL - 0.07, cz, WHITE);
    put(v, new SphereGeometry(0.1, 12, 8), cx, HALL - 0.1, cz, BRASS);
    put(v, new TorusGeometry(0.4, 0.025, 6, 24).rotateX(Math.PI / 2), cx, HALL - 1.32, cz, BRASS);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const [px, pz] = [Math.cos(a), Math.sin(a)];
      drum(v, cx + px * 0.75, HALL - 1.73, cz + pz * 0.75, 0.03, 0.045, BRASS, 0.075, 10);
      wire(v, [[cx + px * 0.4, HALL - 1.32, cz + pz * 0.4], [cx + px * 0.72, HALL - 1.7, cz + pz * 0.72]], 0.008, BRASS, 4);
      wire(v, [[cx + px * 0.4, HALL - 1.32, cz + pz * 0.4], [cx, HALL - 0.75, cz]], 0.006, BRASS, 4);
    }
  }
  // Flared tops to the pillars, a rounded foot.
  for (const px of [-11.8, -6.4, 2.6]) for (const pz of [-8.6, -4.0]) {
    drum(v, px, HALL - 0.86, pz, 0.31, 0.34, WHITE, 0.44, 22);
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      put(v, bevelled(0.13, 0.26, 0.05, 0.02).rotateX(0.32), px + Math.sin(a) * 0.38, HALL - 0.74, pz + Math.cos(a) * 0.38, BRASS, [1, 1, 1], a);
    }
    put(v, new TorusGeometry(0.39, 0.05, 8, 24).rotateX(Math.PI / 2), px, F + 0.36, pz, MARBLE_GREEN);
  }
  // At each till: a lamp, a name, a pen on a chain, a bell, coins, slips, and the wires down the back.
  const top = F + 1.147;
  for (const tx of TELLER_X) {
    deskLamp(v, glow, tx - 0.86, top, COUNTER_Z + 0.16);
    v.box(tx, top + 0.045, COUNTER_Z - 0.28, 0.34, 0.075, 0.025, BRASS, { collide: false, pitchDeg: -14 });
    v.box(tx, top + 0.047, COUNTER_Z - 0.295, 0.27, 0.04, 0.012, 0x3a2a18, { collide: false, pitchDeg: -14 });
    drum(v, tx + 0.62, top, COUNTER_Z - 0.3, 0.035, 0.03, BRASS, 0.03, 10);
    wire(v, [[tx + 0.62, top + 0.02, COUNTER_Z - 0.32], [tx + 0.72, top + 0.006, COUNTER_Z - 0.37], [tx + 0.82, top + 0.01, COUNTER_Z - 0.32]], 0.004, BRASS, 4);
    wire(v, [[tx + 0.82, top + 0.012, COUNTER_Z - 0.32], [tx + 0.94, top + 0.014, COUNTER_Z - 0.27]], 0.007, DARK, 5);
    put(v, new SphereGeometry(0.04, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), tx - 0.42, top + 0.012, COUNTER_Z - 0.3, BRASS);
    drum(v, tx - 0.42, top, COUNTER_Z - 0.3, 0.05, 0.012, DARK, 0.05, 12);
    for (let i = 0; i < 4; i++) drum(v, tx + 0.12 + i * 0.055, top, COUNTER_Z + 0.1, 0.022, 0.03 + ((i * 3) % 4) * 0.014, i % 2 ? GOLD : STEEL, 0.022, 10);
    papers(v, tx - 0.26, top, COUNTER_Z + 0.1, 3, 90);
    wire(v, [[tx + 0.6, top + 0.1, COUNTER_Z + 0.3], [tx + 0.62, top + 0.02, COUNTER_Z + 0.42], [tx + 0.62, F + 0.7, COUNTER_Z + 0.44], [tx + 0.5, F + 0.02, COUNTER_Z + 0.36]], 0.009, DARK);
    v.box(tx + 0.5, F + 0.3, COUNTER_Z + 0.33, 0.26, 0.42, 0.05, 0x2a2f34, nc);
  }
  // Mouldings along the counter.
  const [c0, c1] = [-14.47, COUNTER_END];
  v.box((c0 + c1) / 2, F + 1.045, COUNTER_Z - 0.35, c1 - c0, 0.05, 0.08, WALNUT_LIGHT, nc);
  v.box((c0 + c1) / 2, F + 0.985, COUNTER_Z - 0.335, c1 - c0, 0.04, 0.05, WALNUT, nc);
  for (let a = c0 + 0.105; a < c1; a += 1.03) put(v, bevelled(0.13, 0.78, 0.05, 0.015), a, F + 0.6, COUNTER_Z - 0.335, WALNUT);
  // Brass grilles in the floor by the windows; a rail for your foot.
  for (const gx of [-12.3, -8.9, -4.4, 4.4]) {
    v.box(gx, F + 0.006, -9.45, 1.2, 0.012, 0.26, DARK, nc);
    for (let i = 0; i < 15; i++) v.box(gx - 0.56 + i * 0.08, F + 0.011, -9.45, 0.03, 0.012, 0.24, BRASS, nc);
    for (const s of [-1, 1]) v.box(gx, F + 0.012, -9.45 + s * 0.13, 1.24, 0.014, 0.03, BRASS, nc);
  }
  // On the enquiries desk: a lamp, a telephone, flowers, forms in a rack.
  deskLamp(v, glow, 4.85, F + 0.815, -2.2);
  telephone(v, 3.3, F + 0.815, -2.35, 180);
  papers(v, 4.2, F + 0.815, -2.35, 5, 10);
  drum(v, 3.45, F + 0.815, -2.65, 0.05, 0.16, 0x8fb4c0, 0.04, 12);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = 0.03 + (i % 3) * 0.035;
    wire(v, [[3.45, F + 0.93, -2.65], [3.45 + Math.cos(a) * r, F + 1.12 + (i % 4) * 0.03, -2.65 + Math.sin(a) * r]], 0.004, 0x3f7040, 4);
    put(v, new SphereGeometry(0.032, 8, 6), 3.45 + Math.cos(a) * r, F + 1.14 + (i % 4) * 0.03, -2.65 + Math.sin(a) * r, [0xf3f0e6, 0xd9738a, 0xf0c95a][i % 3]!);
  }
  // Leaflets in a rack on the wall, a bin.
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
    v.box(5.92, F + 1.0 + r * 0.32, -0.9 + i * 0.16, 0.012, 0.22, 0.12, [0x7a2f2a, 0x2f4a6b, 0x3f5f45, 0xb08a4a][(i + r) % 4]!, nc);
    v.box(5.905, F + 1.05 + r * 0.32, -0.9 + i * 0.16, 0.004, 0.04, 0.09, PAPER, nc);
  }
  for (let r = 0; r < 3; r++) v.box(5.9, F + 0.91 + r * 0.32, -0.66, 0.06, 0.05, 0.68, WALNUT, nc);
}

/** Glass at the tills: one see-through mesh for all of it, with a couple of streaks of light on each pane. */
export function tillGlass(b: StaticBuilder): Mesh {
  const at: number[] = [];
  const col: number[] = [];
  const quad = (p: P3[], a: [number, number]) => {
    for (const i of [0, 1, 2, 2, 1, 3]) {
      const w = b.toWorld(...p[i]!);
      at.push(w.x, w.y, w.z);
      col.push(0.82, 0.92, 0.95, a[i > 1 ? 1 : 0]!);
    }
  };
  const [y0, y1] = [F + 1.44, F + 2.32];
  const z = COUNTER_Z - 0.03;
  for (const x of TELLER_X) {
    quad([[x - 1.0, y0, z], [x + 1.0, y0, z], [x - 1.0, y1, z], [x + 1.0, y1, z]], [0.07, 0.13]);
    for (const [a, w] of [[-0.75, 0.34], [-0.3, 0.1], [0.5, 0.2]] as const) quad([[x + a - 0.3, y0, z - 0.002], [x + a + w - 0.3, y0, z - 0.002], [x + a, y1, z - 0.002], [x + a + w, y1, z - 0.002]], [0.03, 0.2]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
  const m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: 2 }));
  m.matrixAutoUpdate = false;
  return m;
}

function managers({ v }: TrimParts): void {
  const [x, z] = [[6.33, 14.47], [-9.97, -3.53]] as const;
  around(v, x, z, [[0.2, 0.08, HALL - 0.1], [0.12, 0.08, HALL - 0.18], [0.05, 0.05, 6.75]], WHITE);
  // Raised panels in the walnut round the walls.
  const y = [F + 0.3, F + 1.72] as const;
  for (let a = x[0] + 0.25; a < x[1] - 0.9; a += 1.02) if (!WINDOWS.some((o) => a + 0.95 > o.a0 - 0.6 && a < o.a1 + 0.6)) panel(v, 'x', z[0], 1, a, a + 0.8, ...y, WALNUT_LIGHT, 0.05, 0.045);
  for (const a of [-9.7, -8.75, -7.8, -4.9]) panel(v, 'z', x[0], 1, a, a + 0.75, ...y, WALNUT_LIGHT, 0.05, 0.045);
  for (const a of [-5.6, -4.6]) panel(v, 'z', x[1], -1, a, a + 0.8, ...y, WALNUT_LIGHT, 0.05, 0.045);
  // On the desk: trays, a telephone, pens, a cigar box; certificates on the wall.
  const top = F + 0.815;
  papers(v, 10.45, top, -6.95, 2, 80);
  telephone(v, 10.75, top, -6.95, 90);
  for (const k of [0, 1]) {
    v.box(10.35, top + 0.02 + k * 0.09, -7.55, 0.32, 0.012, 0.24, WALNUT, nc);
    for (const s of [-1, 1]) v.box(10.35, top + 0.045 + k * 0.09, -7.55 + s * 0.12, 0.32, 0.06, 0.012, WALNUT, nc);
    papers(v, 10.35, top + 0.028 + k * 0.09, -7.55, 3, 90);
  }
  drum(v, 10.35, top, -6.2, 0.035, 0.1, 0x1f3a32, 0.035, 10);
  for (let i = 0; i < 4; i++) wire(v, [[10.35, top + 0.05, -6.2], [10.35 + Math.cos(i * 1.7) * 0.03, top + 0.18, -6.2 + Math.sin(i * 1.7) * 0.03]], 0.005, i % 2 ? BRASS : DARK, 4);
  put(v, bevelled(0.18, 0.07, 0.26, 0.01), 10.95, top + 0.035, -6.45, 0x6b4529);
  for (const [a, w] of [[-9.15, 0.5], [-8.45, 0.42], [-7.75, 0.5]] as const) {
    v.box(x[0] + 0.02, 3.85, a, 0.04, w * 1.25, w, 0x3a2416, nc);
    v.box(x[0] + 0.042, 3.85, a, 0.01, w * 1.25 - 0.08, w - 0.08, PAPER, nc);
    for (let i = 0; i < 4; i++) v.box(x[0] + 0.049, 3.98 - i * 0.07, a, 0.004, i ? 0.012 : 0.03, w * (i ? 0.55 : 0.4), 0x4a4640, nc);
    drum(v, x[0] + 0.05, 3.63, a, 0.03, 0.006, 0x9a2a2a, 0.03, 10);
  }
  // A map of the town between the windows.
  panel(v, 'x', z[0], 1, 9.95, 11.25, 3.45, 4.5, GOLD, 0.08, 0.07);
  v.box(10.6, 3.975, z[0] + 0.012, 1.26, 1.0, 0.02, 0xd9cda4, nc);
  for (const [dx, dy, w, hh, c] of [[-0.3, 0.2, 0.5, 0.3, 0x9bb07a], [0.32, -0.2, 0.42, 0.36, 0x9bb07a], [0.2, 0.28, 0.22, 0.2, 0x7fa9bd], [0, 0, 1.2, 0.03, 0xb06a4a], [0.05, 0, 0.03, 0.95, 0xb06a4a], [-0.35, -0.24, 0.3, 0.2, 0xc9a98a]] as const) v.box(10.6 + dx, 3.975 + dy, z[0] + 0.026, w, hh, 0.008, c, nc);
}

function security({ v, glow }: TrimParts): void {
  ceilingGrid(v, [6.33, 14.47], [-3.17, 1.47], C, 0xbfc3c6);
  const top = F + 0.8;
  // Logs, mugs, a telephone, radios charging.
  papers(v, 8.35, top, -2.35, 4, 15);
  papers(v, 10.25, top, -2.3, 2, -20);
  papers(v, 12.5, top, -2.45, 6, 5);
  mug(v, 9.75, top, -2.35, 0x2b4d72);
  mug(v, 12.1, top, -2.3, 0xf0f0ea);
  telephone(v, 10.75, top, -2.5, 180);
  v.box(12.9, top + 0.03, -2.6, 0.5, 0.06, 0.16, DARK, nc);
  for (let i = 0; i < 4; i++) {
    put(v, bevelled(0.06, 0.17, 0.04, 0.008), 12.72 + i * 0.12, top + 0.13, -2.6, 0x20242a);
    v.box(12.705 + i * 0.12, top + 0.26, -2.6, 0.012, 0.1, 0.012, DARK, nc);
    glow.box(12.72 + i * 0.12, top + 0.05, -2.517, 0.012, 0.012, 0.004, i === 2 ? 0xffb03a : 0x49d17a, nc);
  }
  // Tray under the screens, and what comes out of it.
  v.box(10.4, F + 1.0, -3.06, 5.2, 0.09, 0.12, 0x59616a, nc);
  for (let i = 0; i < 9; i++) {
    const a = 8.0 + i * 0.6;
    wire(v, [[a, F + 1.04, -3.0], [a + 0.05, F + 0.9, -2.98], [a + Math.sin(i * 2) * 0.12, F + 0.79, -2.94]], 0.01, [DARK, 0x2f4a6b, 0x8a2a20][i % 3]!);
  }
  for (const a of [9.2, 11.4]) wire(v, [[a, top + 0.12, -2.6], [a + 0.1, top + 0.012, -2.8], [a + 0.3, top + 0.012, -2.95]], 0.009, DARK);
  // The box where all the wires end up, on the wall, blinking.
  put(v, bevelled(0.26, 0.86, 0.62, 0.015), 14.34, F + 1.9, 1.05, 0x2d3339);
  for (let i = 0; i < 7; i++) {
    v.box(14.205, F + 1.58 + i * 0.105, 1.05, 0.012, 0.08, 0.54, i % 3 === 2 ? 0x4b545b : 0x1c2024, nc);
    for (let k = 0; k < 6; k++) glow.box(14.197, F + 1.58 + i * 0.105, 0.86 + k * 0.05, 0.004, 0.014, 0.018, (i * 5 + k * 3) % 7 < 4 ? 0x49d17a : (i + k) % 5 ? 0x2a4038 : 0xffa63a, nc);
  }
  for (let k = 0; k < 4; k++) wire(v, [[14.38, F + 2.33, 0.9 + k * 0.07], [14.42, C - 0.04, 0.92 + k * 0.05]], 0.013, k % 2 ? 0x2f4a6b : DARK);
  keypad(v, glow, 'x', 1.47, -1, 10.85, F + 1.3, C);
  // A clipboard, a first-aid box, a torch on its hook.
  v.box(11.7, F + 1.55, 1.455, 0.24, 0.34, 0.012, 0x9a7a4c, nc);
  v.box(11.7, F + 1.53, 1.445, 0.2, 0.28, 0.006, PAPER, nc);
  put(v, bevelled(0.34, 0.26, 0.1, 0.012), 12.4, F + 1.6, 1.42, 0xf0f0ea);
  v.box(12.4, F + 1.6, 1.366, 0.13, 0.04, 0.006, 0x2f8a4a, nc);
  v.box(12.4, F + 1.6, 1.366, 0.04, 0.13, 0.006, 0x2f8a4a, nc);
}

function backRooms({ v, glow }: TrimParts): void {
  // The passage: ceiling tiles, a run of pipe, sprinklers, keypads, plates on the corners.
  ceilingGrid(v, [-14.47, 14.47], [1.83, 3.97], 3.9, 0xcfd1cd);
  ceilingGrid(v, [-14.47, -5.03], [4.33, 9.97], C, 0xd2d1ca);
  for (const [y, r, c] of [[3.72, 0.03, 0xb03a2a], [3.63, 0.018, 0xb8bbb8]] as const) wire(v, [[-14.4, y, 1.88], [14.4, y, 1.88]], r, c, 8);
  for (let a = -13; a < 14; a += 3.4) v.box(a, 3.68, 1.87, 0.05, 0.2, 0.08, 0x8b9399, nc);
  for (const a of [-9.5, -4.5, 0.5, 5.5, 10.5]) {
    drum(v, a, 3.85, 2.9, 0.045, 0.045, BRASS, 0.03, 10);
    drum(v, a, 3.83, 2.9, 0.05, 0.008, STEEL, 0.05, 10);
  }
  keypad(v, glow, 'x', 1.83, 1, 10.85, F + 1.3, 3.6);
  keypad(v, glow, 'x', 1.83, 1, 5.15, F + 1.3, 3.6);
  keypad(v, glow, 'x', 3.97, -1, 12.05, F + 1.3, 3.88);
  keypad(v, glow, 'x', 3.97, -1, 1.05, F + 1.3, 3.88);
  // The loading bay: a conduit, a roller of tape and forms on the bench, a hazard edge, a clock.
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) v.box(TO.back.a0 + 0.8 + s * 0.86, F + 0.2 + i * 0.3, 9.955, 0.07, 0.15, 0.012, i % 2 ? DARK : 0xd6b13a, nc);
  papers(v, -4.25, F + 0.9, 8.8, 5, 0);
  drum(v, -4.05, F + 0.9, 8.55, 0.055, 0.045, 0xa87f4f, 0.055, 14);
  clock(v, 2.6, 3.3, 9.96, 0.2, 9, 12);
  wire(v, [[1.7, C - 0.05, 9.94], [1.7, F + 1.3, 9.94]], 0.018, 0x8b9399, 6);
  put(v, bevelled(0.16, 0.24, 0.08, 0.01), 1.7, F + 1.2, 9.93, 0x4b545b);
  glow.box(1.7, F + 1.25, 9.886, 0.03, 0.03, 0.006, 0x49d17a, nc);
  glow.box(1.7, F + 1.16, 9.886, 0.03, 0.03, 0.006, 0xb03a2a, nc);
  // The staff room: tiles over the worktop, a tap, a radio, post on the board.
  for (let i = 0; i < 14; i++) for (let k = 0; k < 2; k++) v.box(-13.95 + i * 0.3, F + 1.12 + k * 0.3, 9.965, 0.285, 0.285, 0.012, (i + k) % 5 ? 0xe9ece6 : 0xbfd2cc, nc);
  v.box(-7.2, F + 1.9, 9.95, 1.5, 0.9, 0.03, 0x9a7a4c, nc);
  for (let i = 0; i < 9; i++) v.box(-7.75 + (i % 5) * 0.28, F + 2.08 - Math.floor(i / 5) * 0.38, 9.93, 0.2, 0.26, 0.006, [PAPER, 0xf2d98a, 0xbfe0ea, 0xf0c4c0][i % 4]!, { collide: false, rollDeg: Math.sin(i * 4) * 6 });
  mug(v, -11.3, F + 0.785, 6.6, 0xc9382c);
}

function below({ low, lowGlow }: TrimParts): void {
  // The lobby: conduit from the keypad to the tray overhead, a rail, a hazard line where the door swings.
  wire(low, [[-2.6, B + 1.58, -1.35], [-2.6, BC - 0.1, -1.35], [-0.6, BC - 0.1, -1.35]], 0.02, 0x8b9399, 6);
  wire(low, [[-2.6, B + 1.58, -1.42], [-2.6, BC - 0.05, -1.42], [4.4, BC - 0.05, -1.42]], 0.012, 0x2f4a6b, 6);
  for (let i = 0; i < 22; i++) {
    const a = (i / 21) * Math.PI * 0.55;
    low.box(-2.4 + Math.sin(a) * 2.95, B + 0.004, 2.62 - Math.cos(a) * 2.95 + 0.1, 0.27, 0.006, 0.06, 0xd6b13a, { collide: false, yawDeg: (a * 180) / Math.PI });
  }
  const hatch = (x: number, z: number, w: number, d: number) => {
    low.box(x, BC - 0.012, z, w, 0.02, d, 0x59616a, nc);
    for (let i = 0; i < 8; i++) low.box(x, BC - 0.03, z - d / 2 + ((i + 0.5) * d) / 8, w - 0.06, 0.02, 0.025, 0xa9b0b5, nc);
  };
  hatch(3.2, -1.5, 0.6, 0.6);
  hatch(3.2, 3.6, 0.6, 0.6);
  hatch(8.3, -5.3, 0.6, 0.6);
  papers(low, 1.5, B + 0.815, -3.25, 4, 20);
  telephone(low, 1.1, B + 0.815, -3.5, 0);
  mug(low, 2.75, B + 0.815, -3.2, 0xf0f0ea);
  wire(low, [[2.3, B + 0.95, -3.35], [2.35, B + 0.83, -3.1], [2.4, B + 0.3, -3.02]], 0.009, DARK);
  // A door frame of steel ribs into the wall, and hinges as thick as your arm.
  for (const s of [-1, 1]) {
    low.box(-2.63, B + 1.45, 1 + s * 1.76, 0.1, 2.9, 0.12, STEEL, nc);
    for (let i = 0; i < 7; i++) put(low, new SphereGeometry(0.035, 8, 5), -2.575, B + 0.25 + i * 0.42, 1 + s * 1.76, 0xb9c1c7);
  }
  low.box(-2.63, B + 2.93, 1, 0.1, 0.12, 3.64, STEEL, nc);
  // The counting room: trays, bands, lists; a chute; a caged lamp.
  for (const z of [-4.2, -1.4, 1.4]) {
    for (let i = 0; i < 3; i++) {
      put(low, bevelled(0.26, 0.05, 0.36, 0.01), 9.72, B + 0.87 + i * 0.045, z + 0.1, 0x2b4d72);
      for (let k = 0; k < 4; k++) drum(low, 8.62 + i * 0.09, B + 0.84, z - 0.36 + k * 0.05, 0.02, 0.05 + ((i + k) % 3) * 0.02, k % 2 ? GOLD : STEEL, 0.02, 9);
    }
    papers(low, 8.75, B + 0.84, z + 0.2, 3, 90);
    wire(low, [[9.3, B + 0.95, z + 0.18], [9.35, B + 0.85, z + 0.4], [9.4, B + 0.4, z + 0.52]], 0.009, DARK);
  }
  // The vault: ribs across the ceiling, a duct, riveted plates over the boxes.
  for (const z of [-5.1, -1.05, 3, 7.0]) {
    low.box(-7.9, BC - 0.07, z, 9.2, 0.14, 0.24, 0x6f777d, nc);
    for (let i = 0; i < 18; i++) for (const s of [-1, 1]) put(low, new SphereGeometry(0.022, 6, 4), -12.2 + i * 0.5, BC - 0.142, z + s * 0.08, 0xb9c1c7);
  }
  const over = (axis: 'x' | 'z', at: number, s: number, a0: number, a1: number) => {
    const n = Math.round((a1 - a0) / 1.45);
    const w = (a1 - a0) / n;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + 0.5) * w;
      const g = raised(w - 0.02, 0.62, 0.035, 0.015);
      if (axis === 'z') g.rotateY((s * Math.PI) / 2);
      else if (s < 0) g.rotateY(Math.PI);
      if (axis === 'x') put(low, g, a, B + 3.42, at, 0x8d959b);
      else put(low, g, at, B + 3.42, a, 0x8d959b);
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        const [q, y] = [a + dx * (w / 2 - 0.09), B + 3.42 + dy * 0.23];
        put(low, new SphereGeometry(0.02, 6, 4), axis === 'x' ? q : at + s * 0.035, y, axis === 'x' ? at + s * 0.035 : q, 0xc2c9ce);
      }
    }
  };
  over('x', -5.97, 1, -12.4, -3.4);
  over('x', 7.97, -1, -12.4, -3.4);
  over('z', -12.47, 1, -5.9, 7.9);
  // The wall with the door in it: bare steel plates.
  for (const [a0, a1] of [[-5.9, -0.45], [2.45, 7.9]] as const) {
    const n = Math.round((a1 - a0) / 1.1);
    const w = (a1 - a0) / n;
    for (let i = 0; i < n; i++) for (const [y, hh] of [[0.75, 1.36], [2.17, 1.36], [3.3, 0.8]] as const) put(low, raised(w - 0.02, hh, 0.03, 0.015).rotateY(-Math.PI / 2), -3.33, B + y, a0 + (i + 0.5) * w, 0x8d959b);
  }
  // On the steel table: a stack of straps, a loupe, a ledger, gloves, a lamp clamped to the edge.
  put(low, bevelled(0.34, 0.05, 0.26, 0.01), -7.15, B + 0.945, 0.72, 0x5a2a22);
  low.box(-7.15, B + 0.95, 0.72, 0.32, 0.03, 0.27, PAPER, nc);
  for (let i = 0; i < 7; i++) put(low, bevelled(0.16, 0.022, 0.075, 0.004), -6.55 + (i % 2) * 0.01, B + 0.931 + i * 0.023, 0.72, i % 3 ? NOTE : 0x9bb793);
  wire(low, [[-5.72, B + 0.92, 1.35], [-5.72, B + 1.35, 1.35], [-6.0, B + 1.6, 1.2]], 0.012, STEEL, 6);
  put(low, new CylinderGeometry(0.03, 0.075, 0.12, 14).rotateZ(-0.7), -6.04, B + 1.58, 1.18, 0x2a2f34);
  lowGlow.box(-6.075, B + 1.535, 1.165, 0.07, 0.02, 0.07, 0xfff0d0, { collide: false, rollDeg: -40 });
}
