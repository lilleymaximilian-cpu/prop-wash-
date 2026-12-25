import { Vector3 } from 'three';
import type { CollisionWorld } from '../physics/collision';
import { terrainHeight } from '../world/terrain';
import { ROUTE } from './route';

/** Rows of the height map run across the track every metre along it, sampled this many times (1 m apart). */
const COLS = 15;
const MID = 7;
/** The town fits in ±HALF m; people and traffic are kept KEEP m clear of the barriers. */
const HALF = 360;
const KEEP = 1.6;

/** Where something is on the track: how far round (m), and how far right of the middle (m). */
export interface Place {
  s: number;
  d: number;
}

const from = new Vector3();
const down = new Vector3(0, -1, 0);

/**
 * The circuit as numbers: the middle line every metre, how far off each
 * barrier stands, and how high the ground is. Nothing here is in the physics
 * world: the barriers are two smooth curves the cars are kept between, so
 * there's no edge, seam or end for a car to catch on, and no way through.
 */
export class Track {
  /** Points round the lap, 1 m apart (near enough: `step` m). */
  readonly n: number;
  readonly step: number;
  readonly length: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** Unit direction of travel. */
  readonly tx: Float64Array;
  readonly tz: Float64Array;
  /** Barrier's distance to the left and right. */
  readonly left: Float64Array;
  readonly right: Float64Array;
  /** Bend (1/m), + = to the right. */
  readonly bend: Float64Array;
  private readonly heights: Float32Array;
  /** Which square metres of the town are on the track or just outside its barriers. */
  private readonly taken = new Uint8Array(HALF * 2 * HALF * 2);

  constructor(collision: CollisionWorld) {
    const m = ROUTE.length;
    // A smooth closed curve through the route's points, then even 1 m steps along it.
    const fine = 12;
    const px: number[] = [];
    const pz: number[] = [];
    const pl: number[] = [];
    const pr: number[] = [];
    const run: number[] = [0];
    for (let i = 0; i < m; i++) {
      const a = ROUTE[(i + m - 1) % m]!;
      const b = ROUTE[i]!;
      const c = ROUTE[(i + 1) % m]!;
      const e = ROUTE[(i + 2) % m]!;
      for (let k = 0; k < fine; k++) {
        const t = k / fine;
        px.push(spline(a[0], b[0], c[0], e[0], t));
        pz.push(spline(a[1], b[1], c[1], e[1], t));
        pl.push(b[2] + (c[2] - b[2]) * t);
        pr.push(b[3] + (c[3] - b[3]) * t);
      }
    }
    for (let i = 1; i <= px.length; i++) run.push(run[i - 1]! + Math.hypot(px[i % px.length]! - px[i - 1]!, pz[i % px.length]! - pz[i - 1]!));
    this.length = run[px.length]!;
    this.n = Math.round(this.length);
    this.step = this.length / this.n;
    const n = this.n;
    this.x = new Float64Array(n);
    this.z = new Float64Array(n);
    this.tx = new Float64Array(n);
    this.tz = new Float64Array(n);
    this.left = new Float64Array(n);
    this.right = new Float64Array(n);
    this.bend = new Float64Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const at = i * this.step;
      while (run[j + 1]! < at) j++;
      const t = (at - run[j]!) / (run[j + 1]! - run[j]!);
      const k = (j + 1) % px.length;
      this.x[i] = px[j]! + (px[k]! - px[j]!) * t;
      this.z[i] = pz[j]! + (pz[k]! - pz[j]!) * t;
      this.left[i] = pl[j]! + (pl[k]! - pl[j]!) * t;
      this.right[i] = pr[j]! + (pr[k]! - pr[j]!) * t;
    }
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n;
      const b = (i + 1) % n;
      const dx = this.x[b]! - this.x[a]!;
      const dz = this.z[b]! - this.z[a]!;
      const l = Math.hypot(dx, dz);
      this.tx[i] = dx / l;
      this.tz[i] = dz / l;
    }
    for (let i = 0; i < n; i++) {
      const a = (i + n - 2) % n;
      const b = (i + 2) % n;
      this.bend[i] = Math.atan2(this.tx[a]! * this.tz[b]! - this.tz[a]! * this.tx[b]!, this.tx[a]! * this.tx[b]! + this.tz[a]! * this.tz[b]!) / (4 * this.step);
    }
    this.heights = this.survey(collision);
    this.stake();
  }

  /** The ground's height across the whole track, kerbs eased into short ramps. */
  private survey(collision: CollisionWorld): Float32Array {
    const n = this.n;
    let h = new Float32Array(n * COLS);
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < COLS; c++) {
        // (Past the barrier the ground is as it is at the barrier's foot.)
        const d = Math.max(-this.left[i]! + 0.15, Math.min(this.right[i]! - 0.15, c - MID));
        const x = this.x[i]! - this.tz[i]! * d;
        const z = this.z[i]! + this.tx[i]! * d;
        const t = terrainHeight(x, z);
        const hit = collision.rayStatic(from.set(x, t + 2.2, z), down, 4.2);
        // A hit right at the top is the inside of a post, not the ground.
        h[i * COLS + c] = hit === null || hit < 1 ? (c > 0 ? h[i * COLS + c - 1]! : t) : t + 2.2 - hit;
      }
    }
    for (let pass = 0; pass < 4; pass++) {
      const next = new Float32Array(h.length);
      for (let i = 0; i < n; i++) {
        const a = ((i + n - 1) % n) * COLS;
        const b = ((i + 1) % n) * COLS;
        for (let c = 0; c < COLS; c++) {
          const o = i * COLS;
          const side = pass > 0 ? h[o + c]! : (h[o + Math.max(0, c - 1)]! + h[o + Math.min(COLS - 1, c + 1)]!) / 2;
          next[o + c] = h[o + c]! * 0.4 + (h[a + c]! + h[b + c]!) * 0.2 + side * 0.2;
        }
      }
      h = next;
    }
    return h;
  }

  wrap(s: number): number {
    const l = this.length;
    return ((s % l) + l) % l;
  }

  /** From `a` on to `b` the short way round (m, − = back). */
  gap(a: number, b: number): number {
    let d = this.wrap(b - a);
    if (d > this.length / 2) d -= this.length;
    return d;
  }

  /** `list`'s value at `s`, blended between its points. */
  at(list: Float64Array, s: number): number {
    const f = this.wrap(s) / this.step;
    const i = Math.floor(f) % this.n;
    const t = f - Math.floor(f);
    return list[i]! * (1 - t) + list[(i + 1) % this.n]! * t;
  }

  /** The point `d` m right of the middle at `s` (y on the ground). */
  point(s: number, d: number, out: Vector3): Vector3 {
    const tx = this.at(this.tx, s);
    const tz = this.at(this.tz, s);
    const l = Math.hypot(tx, tz) || 1;
    return out.set(this.at(this.x, s) - (tz / l) * d, this.height(s, d), this.at(this.z, s) + (tx / l) * d);
  }

  /** Direction of travel at `s` as a heading (0 = north, clockwise). */
  heading(s: number): number {
    return Math.atan2(this.at(this.tx, s), -this.at(this.tz, s));
  }

  /** Ground height at `s`, `d`. */
  height(s: number, d: number): number {
    const f = this.wrap(s) / this.step;
    const i = Math.floor(f) % this.n;
    const t = f - Math.floor(f);
    const e = Math.max(0, Math.min(COLS - 1.001, d + MID));
    const c = Math.floor(e);
    const u = e - c;
    const a = i * COLS + c;
    const b = ((i + 1) % this.n) * COLS + c;
    const h = this.heights;
    return (h[a]! * (1 - u) + h[a + 1]! * u) * (1 - t) + (h[b]! * (1 - u) + h[b + 1]! * u) * t;
  }

  /** Where (x, z) is on the track, starting from a nearby `s` it was at a moment ago. */
  locate(x: number, z: number, near: number, out: Place): Place {
    let s = near;
    let d = 0;
    for (let k = 0; k < 5; k++) {
      const cx = this.at(this.x, s);
      const cz = this.at(this.z, s);
      let tx = this.at(this.tx, s);
      let tz = this.at(this.tz, s);
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      const ex = x - cx;
      const ez = z - cz;
      d = -ex * tz + ez * tx;
      const along = ex * tx + ez * tz;
      // (Inside a bend the middle line goes by quicker than you do.)
      s += Math.max(-6, Math.min(6, along / Math.max(0.35, 1 - this.at(this.bend, s) * d)));
      if (Math.abs(along) < 0.002) break;
    }
    out.s = this.wrap(s);
    out.d = d;
    return out;
  }

  /** The nearest place on the whole track (slow: only for finding something from scratch). */
  find(x: number, z: number, out: Place): Place {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.n; i += 3) {
      const q = (this.x[i]! - x) ** 2 + (this.z[i]! - z) ** 2;
      if (q < bestD) {
        bestD = q;
        best = i;
      }
    }
    return this.locate(x, z, best * this.step, out);
  }

  private stake(): void {
    for (let i = 0; i < this.n; i++) {
      for (let d = -this.left[i]! - KEEP; d <= this.right[i]! + KEEP; d += 0.5) {
        const x = Math.floor(this.x[i]! - this.tz[i]! * d) + HALF;
        const z = Math.floor(this.z[i]! + this.tx[i]! * d) + HALF;
        if (x >= 0 && z >= 0 && x < HALF * 2 && z < HALF * 2) this.taken[z * HALF * 2 + x] = 1;
      }
    }
  }

  /** Is (x, z) on the track, or hard up against its barriers? */
  covers(x: number, z: number): boolean {
    const a = Math.floor(x) + HALF;
    const b = Math.floor(z) + HALF;
    return a >= 0 && b >= 0 && a < HALF * 2 && b < HALF * 2 && this.taken[b * HALF * 2 + a] === 1;
  }

  /** Is (x, z) between the barriers, grown by `margin` m? (Slow: once, at the start.) */
  inside(x: number, z: number, margin: number): boolean {
    const p = this.find(x, z, { s: 0, d: 0 });
    const near = Math.hypot(this.at(this.x, p.s) - x, this.at(this.z, p.s) - z);
    return near < 9 + margin && p.d > -this.at(this.left, p.s) - margin && p.d < this.at(this.right, p.s) + margin;
  }
}

function spline(a: number, b: number, c: number, d: number, t: number): number {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/** An angle brought back to between −π and π. */
export function turn(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
