import { Vector3 } from 'three';
import { terrainHeight } from '../world/terrain';
import { LAYOUT, SECTIONS, type SectionId } from './layout';

/** Where something is on the track: how far round (m), and how far right of the middle (m). */
export interface Place {
  s: number;
  d: number;
}

/** From the road's edge to the barrier (m): the kerb and a strip of run-off. */
const VERGE = 1.5;
/** The road rides at least this far over the land. */
const OVER = 0.35;
/** Clear height under the flyover (m). */
const BRIDGE = 7.4;
/** The steepest climb (rise per metre). */
const STEEP = 0.085;

/**
 * The circuit as numbers: the middle line every metre or so, how wide the
 * road is, where the barriers stand, how high it is and how it leans. The
 * barriers are two smooth unbroken curves the cars are kept between, so
 * there's no edge, seam or end for a car to catch on, and no way through.
 */
export class Track {
  readonly n: number;
  readonly step: number;
  readonly length: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** Road height at the middle, and its slope across (rise per metre to the right). */
  readonly y: Float64Array;
  readonly lean: Float64Array;
  /** Unit direction of travel. */
  readonly tx: Float64Array;
  readonly tz: Float64Array;
  /** Half the road's width. */
  readonly half: Float64Array;
  /** Barrier's distance to the left and right. */
  readonly left: Float64Array;
  readonly right: Float64Array;
  /** Bend (1/m), + = to the right. */
  readonly bend: Float64Array;
  /** Where the flyover crosses the start straight: round the lap below, and above. */
  readonly under: number;
  readonly above: number;
  private readonly starts: { id: SectionId; name: string; s: number }[];

  constructor() {
    const m = LAYOUT.length;
    const fine = 40;
    const px: number[] = [];
    const pz: number[] = [];
    const pw: number[] = [];
    const pb: number[] = [];
    for (let i = 0; i < m; i++) {
      const a = LAYOUT[(i + m - 1) % m]!;
      const b = LAYOUT[i]!;
      const c = LAYOUT[(i + 1) % m]!;
      const e = LAYOUT[(i + 2) % m]!;
      for (let k = 0; k < fine; k++) {
        const t = k / fine;
        const u = t * t * (3 - 2 * t);
        px.push(spline(a[0], b[0], c[0], e[0], t));
        pz.push(spline(a[1], b[1], c[1], e[1], t));
        pw.push(b[2] + (c[2] - b[2]) * u);
        pb.push(b[3] + (c[3] - b[3]) * u);
      }
    }
    // Even steps along it, the bends rounded off so the wheel turns smoothly in and out of them, then even steps again.
    let q = even(px, pz, [pw, pb]);
    for (const l of q.lists.concat([q.x, q.z])) blur(l, 11);
    q = even(q.x, q.z, q.lists);
    const n = (this.n = q.x.length);
    this.length = q.length;
    this.step = q.length / n;
    this.x = Float64Array.from(q.x);
    this.z = Float64Array.from(q.z);
    this.half = Float64Array.from(q.lists[0]!);
    this.lean = Float64Array.from(q.lists[1]!, (b) => -Math.tan(b));
    this.left = this.half.map((w) => w + VERGE);
    this.right = this.half.map((w) => w + VERGE);
    this.tx = new Float64Array(n);
    this.tz = new Float64Array(n);
    this.bend = new Float64Array(n);
    this.y = new Float64Array(n);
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
      const a = (i + n - 3) % n;
      const b = (i + 3) % n;
      this.bend[i] = Math.atan2(this.tx[a]! * this.tz[b]! - this.tz[a]! * this.tx[b]!, this.tx[a]! * this.tx[b]! + this.tz[a]! * this.tz[b]!) / (6 * this.step);
    }
    const near = (x: number, z: number, from: number, to: number) => {
      let best = from;
      let d = Infinity;
      for (let i = from; i < to; i++) {
        const e = (this.x[i % n]! - x) ** 2 + (this.z[i % n]! - z) ** 2;
        if (e < d) {
          d = e;
          best = i;
        }
      }
      return best % n;
    };
    // Starts of the parts (rows are roughly evenly met, so look near where each should be).
    let at = 0;
    this.starts = SECTIONS.map((sec) => {
      const row = LAYOUT[sec.row]!;
      at = sec.row === 0 ? near(row[0], row[1], 0, 60) : near(row[0], row[1], at, n);
      return { id: sec.id, name: sec.name, s: at * this.step };
    });
    this.starts[0]!.s = 0;
    // The crossing: the closest the way back (upper) comes to the start straight.
    let cross = [0, 0];
    let least = Infinity;
    const low = Math.round(this.start('pulse') / this.step);
    const lowEnd = Math.round(this.start('artery') / this.step);
    const high = Math.round((this.start('bypass') - 30) / this.step);
    const highEnd = Math.round((this.start('ward') + 40) / this.step);
    for (let i = high; i < highEnd; i++) {
      for (let j = low; j < lowEnd; j++) {
        const e = (this.x[i]! - this.x[j]!) ** 2 + (this.z[i]! - this.z[j]!) ** 2;
        if (e < least) {
          least = e;
          cross = [j, i];
        }
      }
    }
    this.under = cross[0]! * this.step;
    this.above = cross[1]! * this.step;
    this.grade();
  }

  /** The road's height: over the land everywhere, with long smooth climbs and drops, and over itself at the bridge. */
  private grade(): void {
    const n = this.n;
    const need = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      let top = -Infinity;
      for (let d = -this.left[i]! - 2.5; d <= this.right[i]! + 2.5; d += 2) {
        top = Math.max(top, terrainHeight(this.x[i]! - this.tz[i]! * d, this.z[i]! + this.tx[i]! * d) + OVER - this.lean[i]! * d);
      }
      need[i] = top;
    }
    const lay = (from: number[]) => {
      let y = [...from];
      // No climb or drop steeper than STEEP.
      for (let k = 0; k < 2 * n; k++) y[k % n] = Math.max(y[k % n]!, y[(k + n - 1) % n]! - STEEP * this.step);
      for (let k = 2 * n; k > 0; k--) y[k % n] = Math.max(y[k % n]!, y[(k + 1) % n]! - STEEP * this.step);
      from = [...y];
      for (let k = 0; k < 8; k++) {
        blur(y, 16);
        y = y.map((v, i) => Math.max(v, from[i]!));
      }
      // Whatever a last smoothing takes off is put back under the whole stretch, not just the peak.
      blur(y, 10);
      const short = y.map((v, i) => Math.max(0, from[i]! - v));
      const lift = short.map((_, i) => {
        let w = 0;
        for (let k = -14; k <= 14; k++) w = Math.max(w, short[(i + k + n) % n]!);
        return w;
      });
      blur(lift, 7);
      return y.map((v, i) => v + lift[i]!);
    };
    const first = lay(need);
    const j = Math.round(this.under / this.step) % n;
    const c = Math.round(this.above / this.step) % n;
    for (let k = -17; k <= 17; k++) need[(c + k + n) % n] = Math.max(need[(c + k + n) % n]!, first[j]! + BRIDGE);
    const y = lay(need);
    for (let i = 0; i < n; i++) this.y[i] = y[i]!;
  }

  /** Where a part of the lap starts (m). */
  start(id: SectionId): number {
    return this.starts.find((x) => x.id === id)!.s;
  }

  /** The part of the lap `s` is in. */
  section(s: number): { id: SectionId; name: string; s: number } {
    const at = this.wrap(s);
    for (let i = this.starts.length - 1; i >= 0; i--) if (at >= this.starts[i]!.s) return this.starts[i]!;
    return this.starts[0]!;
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
    const w = Math.floor(f);
    const i = w % this.n;
    const t = f - w;
    return list[i]! * (1 - t) + list[(i + 1) % this.n]! * t;
  }

  /** The point `d` m right of the middle at `s`, on the road. */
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

  /** Road height at `s`, `d`. */
  height(s: number, d: number): number {
    return this.at(this.y, s) + this.at(this.lean, s) * d;
  }

  /** Where (x, z) is on the track, starting from a nearby `s` it was at a moment ago. */
  locate(x: number, z: number, near: number, out: Place): Place {
    let s = near;
    let d = 0;
    for (let k = 0; k < 5; k++) {
      const f = this.wrap(s) / this.step;
      const w = Math.floor(f);
      const i = w % this.n;
      const j = (i + 1) % this.n;
      const t = f - w;
      let tx = this.tx[i]! * (1 - t) + this.tx[j]! * t;
      let tz = this.tz[i]! * (1 - t) + this.tz[j]! * t;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      const ex = x - (this.x[i]! * (1 - t) + this.x[j]! * t);
      const ez = z - (this.z[i]! * (1 - t) + this.z[j]! * t);
      d = -ex * tz + ez * tx;
      const along = ex * tx + ez * tz;
      // (Inside a bend the middle line goes by quicker than you do.)
      s += Math.max(-6, Math.min(6, along / Math.max(0.35, 1 - this.bend[i]! * d)));
      if (Math.abs(along) < 0.002) break;
    }
    out.s = this.wrap(s);
    out.d = d;
    return out;
  }
}

function spline(a: number, b: number, c: number, d: number, t: number): number {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/** A closed line and what goes with it, at even steps of about a metre. */
function even(x: number[], z: number[], lists: number[][]): { x: number[]; z: number[]; lists: number[][]; length: number } {
  const m = x.length;
  const run = [0];
  for (let i = 1; i <= m; i++) run.push(run[i - 1]! + Math.hypot(x[i % m]! - x[i - 1]!, z[i % m]! - z[i - 1]!));
  const length = run[m]!;
  const n = Math.round(length);
  const all = [x, z, ...lists];
  const out = all.map(() => new Array<number>(n));
  let j = 0;
  for (let i = 0; i < n; i++) {
    const at = (i * length) / n;
    while (run[j + 1]! < at) j++;
    const t = (at - run[j]!) / (run[j + 1]! - run[j]!);
    all.forEach((l, k) => (out[k]![i] = l[j]! + (l[(j + 1) % m]! - l[j]!) * t));
  }
  return { x: out[0]!, z: out[1]!, lists: out.slice(2), length };
}

/** Smooth a closed list in place, over about `r` either side. */
function blur(list: number[], r: number): void {
  const n = list.length;
  for (let pass = 0; pass < 3; pass++) {
    const was = [...list];
    const k = Math.max(1, Math.round(r / 1.7));
    let sum = 0;
    for (let i = -k; i <= k; i++) sum += was[(i + n) % n]!;
    for (let i = 0; i < n; i++) {
      list[i] = sum / (2 * k + 1);
      sum += was[(i + k + 1) % n]! - was[(i - k + n) % n]!;
    }
  }
}

/** An angle brought back to between −π and π. */
export function turn(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
