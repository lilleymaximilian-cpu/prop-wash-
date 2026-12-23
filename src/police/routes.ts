import { BASE, ROADS } from '../world/layout';
import { roadCurve } from '../world/roadCurve';
import { CAR_GATE } from '../world/structures/policeStation';

/*
 * The roads as a net of points every few metres, for police cars to plan a way
 * through: unlike ordinary traffic, which just roams, they're going somewhere.
 */

export interface Stop {
  x: number;
  z: number;
  next: number[];
  /** Out at the edge of the map (somewhere units can come from). */
  edge: boolean;
  /** Just outside the army's base. */
  base: boolean;
}

const STEP = 7;
let net: Stop[] | null = null;
let gate = 0;

export function roadStops(): Stop[] {
  if (net) return net;
  const out: Stop[] = [];
  const from: number[] = [];
  ROADS.forEach((r, ri) => {
    if (r.dirt || r.apron) return;
    const c = roadCurve(r);
    const pts = c.getSpacedPoints(Math.max(2, Math.round(c.getLength() / STEP)));
    if (r.loop) pts.pop();
    const base = out.length;
    pts.forEach((p, i) => {
      out.push({ x: p.x, z: p.z, next: [], edge: false, base: false });
      from.push(ri);
      if (i > 0) link(out, base + i - 1, base + i);
    });
    if (r.loop) link(out, base, base + pts.length - 1);
  });
  // Where roads meet or cross: join their nearest points.
  for (let i = 0; i < out.length; i++) for (let k = i + 1; k < out.length; k++) {
    if (from[i] === from[k]) continue;
    const reach = (ROADS[from[i]!]!.width + ROADS[from[k]!]!.width) / 2 + 1;
    if (Math.hypot(out[i]!.x - out[k]!.x, out[i]!.z - out[k]!.z) < Math.min(9, reach)) link(out, i, k);
  }
  // Only the part of the net the station is on: anywhere else can't be driven to.
  gate = closest(out, CAR_GATE.x, CAR_GATE.z);
  const joined = new Set([gate]);
  const todo = [gate];
  while (todo.length) for (const n of out[todo.pop()!]!.next) if (!joined.has(n)) {
    joined.add(n);
    todo.push(n);
  }
  out.forEach((s, i) => {
    if (!joined.has(i)) s.next.length = 0;
    else {
      const d = Math.hypot(s.x - BASE.x, s.z - BASE.z);
      s.base = d > 52 && d < 85;
      s.edge = !s.base && Math.max(Math.abs(s.x), Math.abs(s.z)) > 180;
    }
  });
  net = out;
  return net;
}

function link(s: Stop[], a: number, b: number): void {
  if (!s[a]!.next.includes(b)) s[a]!.next.push(b);
  if (!s[b]!.next.includes(a)) s[b]!.next.push(a);
}

function closest(s: Stop[], x: number, z: number): number {
  let best = 0;
  let d = Infinity;
  for (let i = 0; i < s.length; i++) {
    if (!s[i]!.next.length) continue;
    const e = (s[i]!.x - x) ** 2 + (s[i]!.z - z) ** 2;
    if (e < d) {
      d = e;
      best = i;
    }
  }
  return best;
}

export const nearestStop = (x: number, z: number): number => closest(roadStops(), x, z);
/** The bit of road outside the station's car park. */
export function gateStop(): number {
  roadStops();
  return gate;
}

/** The quickest way from stop `a` to stop `b` (both included), or just [a] if there's none. */
export function plan(a: number, b: number): number[] {
  const s = roadStops();
  const cost = new Float32Array(s.length).fill(Infinity);
  const via = new Int32Array(s.length).fill(-1);
  const done = new Uint8Array(s.length);
  const goal = s[b]!;
  const guess = (i: number) => Math.hypot(s[i]!.x - goal.x, s[i]!.z - goal.z);
  cost[a] = 0;
  const open = [a];
  while (open.length) {
    let k = 0;
    let bestF = Infinity;
    open.forEach((n, i) => {
      const f = cost[n]! + guess(n);
      if (f < bestF) {
        bestF = f;
        k = i;
      }
    });
    const n = open.splice(k, 1)[0]!;
    if (n === b) break;
    if (done[n]) continue;
    done[n] = 1;
    for (const m of s[n]!.next) {
      const c = cost[n]! + Math.hypot(s[n]!.x - s[m]!.x, s[n]!.z - s[m]!.z);
      if (c < cost[m]!) {
        cost[m] = c;
        via[m] = n;
        open.push(m);
      }
    }
  }
  if (a !== b && via[b] === -1) return [a];
  const out = [b];
  while (out[0] !== a) out.unshift(via[out[0]!]!);
  return out;
}
