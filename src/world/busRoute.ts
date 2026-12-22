import { ROADS } from './layout';
import { roadCurve } from './roadCurve';

/**
 * The number 13, Town Circular: one loop from the Coach and Horses down into
 * the city, round the ring past Spoons, back along the town road and past
 * Banjo's. The line is built from the roads themselves (keeping left, easing
 * round the junctions and pulling in to the kerb at each stop), and the bus's
 * back wheels are trailed along behind the front ones, so it swings through
 * corners the way a long bus does.
 */
const STEP = 0.5;
/** Front to back axle (m), and how far the front axle is ahead of the bus's middle. */
const WHEELBASE = 5.6;
const AHEAD = 2.75;
/** Roads it uses: the west road, the downtown ring, the town road and the house street; and how far left of the middle it keeps (m). */
const WEST = 13;
const RING = 5;
const TOWN = 7;
const HOUSE = 1;
/** Metres cut off either side of each junction for the turn. */
const TRIMS = [10, 14, 17, 17];

export interface BusStop {
  name: string;
  /** Where along the route the bus stands (m), and how far it pulls in to the kerb (m). */
  s: number;
  pull: number;
  road: number;
}

export const BUS_STOPS: BusStop[] = [
  { name: 'Coach and Horses', s: 97, pull: 1.9, road: WEST },
  { name: 'City', s: 361, pull: 1.25, road: RING },
  { name: 'Spoons', s: 512, pull: 1.25, road: RING },
  { name: 'Town Road', s: 655, pull: 0.6, road: TOWN },
  { name: "Banjo's", s: 799, pull: 0.5, road: HOUSE },
];

export interface BusPose {
  x: number;
  z: number;
  /** Facing (rad, clockwise from north) and the front wheels' lock (rad). */
  h: number;
  steer: number;
  /** Fastest it takes this bit (m/s), slowing in time for bends and stops. */
  limit: number;
  /** Height of the road's surface above the ground (m). */
  lift: number;
}

interface P {
  x: number;
  z: number;
  lift: number;
}

/** Comfortable cornering, and braking for a bend or a stop (m/s²). */
const CORNER_G = 1.5;
const BRAKE = 1.3;
const TOP = 10;

export class BusRoute {
  readonly length: number;
  private readonly poses: BusPose[];

  constructor() {
    const curves = ROADS.map((r) => roadCurve(r));
    const len = curves.map((c) => c.getLength());
    const lane = (road: number, s0: number, s1: number, off: number): P[] => {
      const c = curves[road]!;
      const L = len[road]!;
      const d = Math.sign(s1 - s0);
      const n = Math.ceil(Math.abs(s1 - s0));
      return Array.from({ length: n + 1 }, (_, k) => {
        let u = (s0 + ((s1 - s0) * k) / n) / L;
        if (ROADS[road]!.loop) u = ((u % 1) + 1) % 1;
        const p = c.getPointAt(Math.min(1, Math.max(0, u)));
        const t = c.getTangentAt(Math.min(1, Math.max(0, u)));
        return { x: p.x + t.z * d * off, z: p.z - t.x * d * off, lift: 0.1 + road * 0.01 };
      });
    };
    const near = (road: number, x: number, z: number): number => {
      const L = len[road]!;
      let best = 0;
      let bd = Infinity;
      for (let s = 0; s <= L; s += 0.25) {
        const p = curves[road]!.getPointAt(s / L);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      return best;
    };
    const on = near(RING, -110, -230);
    let off = near(RING, -78, -195);
    if (off - len[RING]! > on - len[RING]! * 1.01) off -= len[RING]!;
    const pieces = [lane(WEST, 0, len[WEST]!, 3.4), lane(RING, on, off, 2.9), lane(TOWN, len[TOWN]!, 0, 2.3), lane(HOUSE, len[HOUSE]!, 0, 2.4)];

    // Join them up, easing round each junction.
    const path: P[] = [];
    pieces.forEach((a, i) => {
      const b = pieces[(i + 1) % pieces.length]!;
      const trim = TRIMS[i]!;
      const kept = a.slice(TRIMS[(i + 3) % 4]!, a.length - trim);
      path.push(...kept);
      const p0 = kept[kept.length - 1]!;
      const p0b = kept[kept.length - 2]!;
      const p3 = b[trim]!;
      const p3b = b[trim + 1]!;
      const d0 = Math.atan2(p0.z - p0b.z, p0.x - p0b.x);
      const d1 = Math.atan2(p3b.z - p3.z, p3b.x - p3.x);
      const turn = Math.abs(Math.atan2(Math.sin(d1 - d0), Math.cos(d1 - d0)));
      const D = Math.hypot(p3.x - p0.x, p3.z - p0.z);
      const h = turn < 0.05 ? D / 3 : ((4 / 3) * Math.tan(turn / 4) * D) / (2 * Math.sin(turn / 2));
      for (let k = 1; k < 24; k++) {
        const t = k / 24;
        const m = 1 - t;
        const [w0, w1, w2, w3] = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t];
        path.push({
          x: w0 * p0.x + w1 * (p0.x + Math.cos(d0) * h) + w2 * (p3.x - Math.cos(d1) * h) + w3 * p3.x,
          z: w0 * p0.z + w1 * (p0.z + Math.sin(d0) * h) + w2 * (p3.z - Math.sin(d1) * h) + w3 * p3.z,
          lift: Math.max(p0.lift, p3.lift, 0.26),
        });
      }
    });
    // Evenly spaced, then smoothed.
    const cum = [0];
    for (let i = 1; i <= path.length; i++) {
      const a = path[i - 1]!;
      const b = path[i % path.length]!;
      cum.push(cum[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
    }
    this.length = cum[path.length]!;
    const N = Math.round(this.length / STEP);
    let line: P[] = [];
    for (let k = 0, j = 0; k < N; k++) {
      const s = (k * this.length) / N;
      while (cum[j + 1]! < s) j++;
      const t = (s - cum[j]!) / Math.max(1e-6, cum[j + 1]! - cum[j]!);
      const a = path[j]!;
      const b = path[(j + 1) % path.length]!;
      line.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, lift: a.lift + (b.lift - a.lift) * t });
    }
    // Pulling in to each stop and out again.
    const wrap = (i: number) => ((i % N) + N) % N;
    line = line.map((p, i) => {
      let pull = 0;
      for (const stop of BUS_STOPS) {
        const d = i * STEP - stop.s;
        const out = d < -10 ? -10 - d : d > 4 ? d - 4 : 0;
        if (out < 18) pull += stop.pull * 0.5 * (1 + Math.cos((Math.PI * out) / 18));
      }
      if (pull === 0) return p;
      const a = line[wrap(i - 1)]!;
      const b = line[wrap(i + 1)]!;
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      return { x: p.x + ((b.z - a.z) / l) * pull, z: p.z - ((b.x - a.x) / l) * pull, lift: p.lift };
    });
    for (let r = 0; r < 12; r++)
      line = line.map((p, i) => {
        const a = line[wrap(i - 1)]!;
        const b = line[wrap(i + 1)]!;
        return { x: (a.x + 2 * p.x + b.x) / 4, z: (a.z + 2 * p.z + b.z) / 4, lift: (a.lift + 2 * p.lift + b.lift) / 4 };
      });

    // The back wheels follow the front ones (a lap to settle, then the real one).
    let rx = line[0]!.x;
    let rz = line[0]!.z + WHEELBASE;
    const poses: BusPose[] = [];
    for (let i = 0; i < N * 2; i++) {
      const f = line[i % N]!;
      const d = Math.hypot(f.x - rx, f.z - rz);
      const dx = (f.x - rx) / d;
      const dz = (f.z - rz) / d;
      rx = f.x - dx * WHEELBASE;
      rz = f.z - dz * WHEELBASE;
      if (i < N) continue;
      const n = line[(i + 1) % N]!;
      const steer = Math.atan2((n.z - f.z) * dx - (n.x - f.x) * dz, (n.x - f.x) * dx + (n.z - f.z) * dz);
      poses.push({ x: f.x - dx * AHEAD, z: f.z - dz * AHEAD, h: Math.atan2(dx, -dz), steer, limit: Math.min(TOP, Math.sqrt((CORNER_G * WHEELBASE) / Math.max(1e-3, Math.abs(Math.tan(steer))))), lift: f.lift });
    }
    for (const stop of BUS_STOPS) poses[Math.round(stop.s / STEP) % N]!.limit = 0.5;
    // Braking in good time: worked back from each slow bit.
    for (let i = N * 2; i > 0; i--) {
      const p = poses[(i - 1) % N]!;
      p.limit = Math.min(p.limit, Math.sqrt(poses[i % N]!.limit ** 2 + 2 * BRAKE * STEP));
    }
    this.poses = poses;
  }

  /** Where it is `s` metres round (into `out`). */
  at(s: number, out: BusPose): BusPose {
    const N = this.poses.length;
    const k = ((((s / this.length) % 1) + 1) % 1) * N;
    const i = Math.floor(k) % N;
    const t = k - Math.floor(k);
    const a = this.poses[i]!;
    const b = this.poses[(i + 1) % N]!;
    const mix = (x: number, y: number) => x + (y - x) * t;
    out.x = mix(a.x, b.x);
    out.z = mix(a.z, b.z);
    out.h = a.h + Math.atan2(Math.sin(b.h - a.h), Math.cos(b.h - a.h)) * t;
    out.steer = mix(a.steer, b.steer);
    out.limit = mix(a.limit, b.limit);
    out.lift = mix(a.lift, b.lift);
    return out;
  }
}

export const newPose = (): BusPose => ({ x: 0, z: 0, h: 0, steer: 0, limit: 0, lift: 0 });

let route: BusRoute | null = null;
export function busRoute(): BusRoute {
  return (route ??= new BusRoute());
}

/** Point (x to its right, z behind its middle) of the bus standing at stop `i`, in the world. */
export function atStop(i: number, x: number, z: number): { x: number; z: number; heading: number; pave: number } {
  const stop = BUS_STOPS[i]!;
  const p = busRoute().at(stop.s, newPose());
  const c = Math.cos(p.h);
  const s = Math.sin(p.h);
  return { x: p.x + x * c - z * s, z: p.z + x * s + z * c, heading: (p.h * 180) / Math.PI, pave: 0.1 + stop.road * 0.01 + 0.15 };
}
