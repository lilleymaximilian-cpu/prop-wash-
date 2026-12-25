import { Vector3 } from 'three';
import type { CollisionWorld } from '../physics/collision';
import { pavedHeight } from '../world/roads';
import { terrainHeight } from '../world/terrain';

/*
 * Ways round on foot: round the end of a terrace, through a garden gate, out
 * of a door, or over a fence when that's much the shortest. Searched over a
 * grid of the ground laid out as it's needed, a few squares a frame, so however
 * many officers want to know the way it never holds a frame up. The buildings
 * don't move, so what's found out about a square is kept.
 */

/** Size of a square (m), the most squares one search looks at, and how many looks (rays) are allowed each frame. */
const CELL = 1.1;
const MOST = 1500;
const LOOKS = 170;
/** Going over something chest-high to head-high counts as this much extra walking (m). */
const CLIMB = 9;
/** How keenly a search heads straight for where it's going: higher finds a way sooner, if not always quite the shortest. */
const KEEN = 1.4;
/** The furthest ahead (m) a way is worked out: for anywhere beyond, it's that far in the right direction. */
const REACH = 48;

export interface Leg { x: number; z: number; /** Over something to get here. */ climb: boolean }
interface Job {
  id: number;
  gx: number;
  gz: number;
  goal: number;
  open: number[];
  cost: Map<number, number>;
  score: Map<number, number>;
  via: Map<number, number>;
  over: Set<number>;
  done: Set<number>;
  start: number;
  /** The squares it set off from. */
  seeds: Set<number>;
  from: Vector3;
  near: number;
  nearGap: number;
  finish: (legs: Leg[] | null) => void;
}

const SPAN = 4096;
const key = (i: number, j: number): number => (i + SPAN / 2) * SPAN + j + SPAN / 2;
const ix = (k: number): number => Math.floor(k / SPAN) - SPAN / 2;
const iz = (k: number): number => (k % SPAN) - SPAN / 2;
const from = new Vector3();
const dir = new Vector3();
const AROUND: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];

export class Ways {
  private readonly jobs: Job[] = [];
  /** 0 shut, 1 walk, 2 climb, for each step between squares looked at so far. */
  private readonly steps = new Map<number, number>();
  private readonly floors = new Map<number, number>();
  private looks = 0;

  constructor(private readonly collision: CollisionWorld) {}

  /** Look for a way from `a` to (x, z) for officer `id` (in place of any they'd asked for): `finish` gets it, or null if there's none. */
  ask(id: number, a: Vector3, x: number, z: number, finish: (legs: Leg[] | null) => void): void {
    this.forget(id);
    const d = Math.hypot(x - a.x, z - a.z);
    if (d > REACH) {
      x = a.x + ((x - a.x) * REACH) / d;
      z = a.z + ((z - a.z) * REACH) / d;
    }
    // From the squares round them they can step straight to: the nearest may be in the wall they're beside.
    const i0 = Math.round(a.x / CELL);
    const k0 = Math.round(a.z / CELL);
    const start = key(i0, k0);
    const cost = new Map<number, number>();
    const score = new Map<number, number>();
    const open: number[] = [];
    for (let i = i0 - 1; i <= i0 + 1; i++)
      for (let k = k0 - 1; k <= k0 + 1; k++) {
        const far = Math.hypot(i * CELL - a.x, k * CELL - a.z);
        if (far > CELL * 1.3 || !this.see(a.x, a.z, i * CELL, k * CELL, 0.75) || !this.see(i * CELL, k * CELL, a.x, a.z, 0.75)) continue;
        open.push(key(i, k));
        cost.set(key(i, k), far);
        score.set(key(i, k), far + Math.hypot(i * CELL - x, k * CELL - z) * KEEN);
      }
    if (!open.length) {
      open.push(start);
      cost.set(start, 0);
      score.set(start, 0);
    }
    open.sort((p, q) => score.get(p)! - score.get(q)!);
    const seeds = new Set(open);
    const goal = key(Math.round(x / CELL), Math.round(z / CELL));
    this.jobs.push({
      id, gx: x, gz: z, goal, start, seeds, open, cost, score, via: new Map(), over: new Set(), done: new Set(),
      from: a.clone(), near: start, nearGap: d, finish,
    });
  }

  forget(id: number): void {
    const i = this.jobs.findIndex((j) => j.id === id);
    if (i >= 0) this.jobs.splice(i, 1);
  }

  waiting(id: number): boolean {
    return this.jobs.some((j) => j.id === id);
  }

  clear(): void {
    this.jobs.length = 0;
  }

  /** A little more of whoever's first in the queue. */
  update(dt: number): void {
    // The same number a second whatever the frame rate, or at 30 a second they'd wait twice as long to be told.
    const much = Math.max(1, Math.min(3, dt * 60));
    this.looks = LOOKS * much;
    let squares = 260 * much;
    while (this.jobs.length && this.looks > 0 && squares-- > 0) {
      const j = this.jobs[0]!;
      const found = this.search(j);
      if (found === undefined) continue;
      this.jobs.shift();
      j.finish(found);
    }
  }

  /** One more square; the way once it's found, null if there isn't one, undefined to carry on. */
  private search(j: Job): Leg[] | null | undefined {
    if (!j.open.length || j.done.size > MOST) {
      // As near as can be got to it, if that's any nearer.
      return j.near !== j.start && j.nearGap < Math.hypot(j.gx - j.from.x, j.gz - j.from.z) - 3 ? this.trace(j, j.near) : null;
    }
    const n = this.pop(j);
    if (j.done.has(n)) return undefined;
    j.done.add(n);
    if (n === j.goal) return this.trace(j, n);
    const i = ix(n);
    const k = iz(n);
    const gap = Math.hypot(i * CELL - j.gx, k * CELL - j.gz);
    // (Whoever it's to may be up against a wall, with the square they're in inside it.)
    if (gap < CELL * 1.3 && this.see(i * CELL, k * CELL, j.gx, j.gz, 0.75)) return this.trace(j, n);
    if (gap < j.nearGap) {
      j.nearGap = gap;
      j.near = n;
    }
    const walk = [false, false, false, false];
    for (let a = 0; a < 8; a++) {
      const [di, dk] = AROUND[a]!;
      // Corner to corner only where both ways round are open too.
      if (a > 3 && !(walk[a - 4] && walk[(a - 3) % 4])) continue;
      const how = this.step(i, k, di, dk);
      if (a < 4) walk[a] = how === 1;
      if (!how || (a > 3 && how === 2)) continue;
      const m = key(i + di, k + dk);
      if (j.done.has(m)) continue;
      const c = j.cost.get(n)! + CELL * (a > 3 ? 1.414 : 1) + (how === 2 ? CLIMB : 0);
      if (c >= (j.cost.get(m) ?? Infinity)) continue;
      j.cost.set(m, c);
      j.via.set(m, n);
      if (how === 2) j.over.add(m);
      else j.over.delete(m);
      this.push(j, m, c + Math.hypot((i + di) * CELL - j.gx, (k + dk) * CELL - j.gz) * KEEN);
    }
    return undefined;
  }

  /** The corners of the way found, leaving out squares that can be cut straight past. */
  private trace(j: Job, end: number): Leg[] {
    const all: Leg[] = [];
    for (let n: number | undefined = end; n !== undefined; n = j.seeds.has(n) ? undefined : j.via.get(n)) all.unshift({ x: ix(n) * CELL, z: iz(n) * CELL, climb: j.over.has(n) });
    const out: Leg[] = [];
    let at = { x: j.from.x, z: j.from.z };
    for (let i = 0; i < all.length; ) {
      let k = i;
      if (!all[i]!.climb) while (k + 1 < all.length && k - i < 14 && !all[k + 1]!.climb && this.straight(at, all[k + 1]!)) k++;
      out.push(all[k]!);
      at = all[k]!;
      i = k + 1;
    }
    return out;
  }

  /** Room to walk straight from one spot to another, shoulders and all. */
  straight(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz) || 1;
    for (const s of [-0.34, 0.34]) {
      const x = a.x - (dz / d) * s;
      const z = a.z + (dx / d) * s;
      if (!this.see(x, z, x + dx, z + dz, 0.75)) return false;
    }
    return true;
  }

  private step(i: number, k: number, di: number, dk: number): number {
    // Each step is kept once, whichever way it's taken.
    const flip = di < 0 || (di === 0 && dk < 0);
    const a = flip ? i + di : i;
    const c = flip ? k + dk : k;
    const way = (flip ? -di : di) * 3 + (flip ? -dk : dk) + 1; // 1..5
    const id = key(a, c) * 6 + way;
    const known = this.steps.get(id);
    if (known !== undefined) return known;
    const x0 = i * CELL;
    const z0 = k * CELL;
    const x1 = (i + di) * CELL;
    const z1 = (k + dk) * CELL;
    let how = 0;
    if (this.see(x0, z0, x1, z1, 0.75) && this.see(x1, z1, x0, z0, 0.75) && this.see(x0, z0, x1, z1, 1.5)) how = 1;
    else if (this.see(x0, z0, x1, z1, 2.15) && this.see(x1, z1, x0, z0, 2.15)) how = 2;
    if (this.steps.size > 60000) this.steps.clear();
    this.steps.set(id, how);
    return how;
  }

  private floor(x: number, z: number): number {
    const id = key(Math.round(x * 2), Math.round(z * 2));
    let y = this.floors.get(id);
    if (y === undefined) {
      if (this.floors.size > 60000) this.floors.clear();
      this.floors.set(id, (y = terrainHeight(x, z) + pavedHeight(x, z)));
    }
    return y;
  }

  /** Nothing solid between two spots, `up` m off the ground. */
  private see(x0: number, z0: number, x1: number, z1: number, up: number): boolean {
    this.looks--;
    from.set(x0, this.floor(x0, z0) + up, z0);
    dir.set(x1 - x0, this.floor(x1, z1) + up - from.y, z1 - z0);
    const d = dir.length();
    return d < 1e-3 || this.collision.rayStatic(from, dir.divideScalar(d), d) === null;
  }

  // A heap, cheapest first.
  private push(j: Job, n: number, score: number): void {
    const h = j.open;
    j.score.set(n, score);
    let i = h.push(n) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (j.score.get(h[up]!)! <= score) break;
      h[i] = h[up]!;
      i = up;
    }
    h[i] = n;
  }

  private pop(j: Job): number {
    const h = j.open;
    const top = h[0]!;
    const last = h.pop()!;
    if (!h.length) return top;
    const v = j.score.get(last)!;
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= h.length) break;
      if (c + 1 < h.length && j.score.get(h[c + 1]!)! < j.score.get(h[c]!)!) c++;
      if (j.score.get(h[c]!)! >= v) break;
      h[i] = h[c]!;
      i = c;
    }
    h[i] = last;
    return top;
  }
}
