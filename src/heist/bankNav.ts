import { Vector3 } from 'three';
import type { CollisionWorld } from '../physics/collision';
import { BANK } from '../world/layout';
import { terrainHeight } from '../world/terrain';
import { BANK_BASEMENT, bankPoint, inBank } from '../world/structures/bank';

/*
 * Ways round the bank on foot, all four levels of it: the street and the alley
 * outside, the ground floor, the vault below, and the roof. A grid of spots is
 * felt out with rays a few at a time (so nobody notices), then kept. Doors
 * don't count as in the way: whoever's coming opens them.
 */

/** Grid step (m) inside; outside it's twice that. */
const STEP = 0.5;
/** Half the area covered, round the bank's middle (m). */
const REACH_X = 23;
const REACH_Z = 20;
/** Heights above the ground to feel down from: the roof, the upper stairs, the ground floor, the vault. (Just under the tops of their doorways.) */
const FROM = [10.2, 7.4, 6.6, 3.05, 0.3, -1.12];
/** Rays a frame while it's being laid out. */
const RAYS = 900;
const BODY = 0.27;

interface Node {
  at: Vector3;
  i: number;
  k: number;
  inside: boolean;
  links: { to: number; cost: number }[];
}

const AROUND: [number, number][] = [[1, 0], [0, 1], [1, 1], [1, -1]];
const DOWN = new Vector3(0, -1, 0);
const UP = new Vector3(0, 1, 0);
const from = new Vector3();
const dir = new Vector3();
const side = new Vector3();

export class BankNav {
  readonly nodes: Node[] = [];
  ready = false;
  private readonly cells = new Map<number, number[]>();
  private readonly ground = terrainHeight(BANK.x, BANK.z);
  private at = 0;
  private linking = 0;
  private rays = 0;
  private readonly nx = Math.ceil(REACH_X / STEP);
  private readonly nz = Math.ceil(REACH_Z / STEP);

  /** `ignore`: colliders that aren't in the way (the bank's doors). */
  constructor(private readonly collision: CollisionWorld, private readonly ignore: (handle: number) => boolean) {}

  /** Is this spot on the map? */
  covers(x: number, z: number, margin = 0): boolean {
    return Math.abs(x - BANK.x) < REACH_X - margin && Math.abs(z - BANK.z) < REACH_Z - margin;
  }

  /** A little more of the laying out. */
  update(all = false): void {
    if (this.ready) return;
    this.rays = all ? Infinity : RAYS;
    const w = this.nx * 2 + 1;
    const total = w * (this.nz * 2 + 1);
    while (this.at < total && this.rays > 0) {
      const i = (this.at % w) - this.nx;
      const k = Math.floor(this.at / w) - this.nz;
      this.at++;
      this.feel(i, k);
    }
    if (this.at < total) return;
    while (this.linking < this.nodes.length && this.rays > 0) this.join(this.linking++);
    if (this.linking >= this.nodes.length) this.ready = true;
  }

  private cast(d: Vector3, max: number): number | null {
    this.rays--;
    return this.collision.rayPast(from, d, max, this.ignore);
  }

  private key(i: number, k: number): number {
    return (i + 200) * 1000 + k + 200;
  }

  private feel(i: number, k: number): void {
    const x = BANK.x + i * STEP;
    const z = BANK.z + k * STEP;
    const inside = inBank(x, z, 0.6);
    if (!inside && (i % 2 || k % 2)) return;
    const seen: number[] = [];
    for (const h of FROM) {
      if (!inside && h !== 3.05) continue;
      from.set(x, this.ground + h, z);
      const d = this.cast(DOWN, h === 3.05 && !inside ? 6 : 5.2);
      if (d === null || d < 1.6) continue;
      const y = this.ground + h - d;
      if (y < this.ground + BANK_BASEMENT - 0.2 || seen.some((s) => Math.abs(s - y) < 0.3)) continue;
      seen.push(y);
      from.set(x, y + 0.1, z);
      if (this.cast(UP, 1.65) !== null) continue;
      let room = true;
      for (let a = 0; a < 4 && room; a++) {
        dir.set(a === 0 ? 1 : a === 1 ? -1 : 0, 0, a === 2 ? 1 : a === 3 ? -1 : 0);
        from.set(x, y + 0.95, z);
        if (this.cast(dir, BODY) !== null) room = false;
      }
      if (!room) continue;
      const n = this.nodes.length;
      this.nodes.push({ at: new Vector3(x, y, z), i, k, inside, links: [] });
      const c = this.cells.get(this.key(i, k));
      if (c) c.push(n);
      else this.cells.set(this.key(i, k), [n]);
    }
  }

  private join(n: number): void {
    const a = this.nodes[n]!;
    for (const [di, dk] of AROUND) for (const s of [1, 2]) {
      for (const m of this.cells.get(this.key(a.i + di * s, a.k + dk * s)) ?? []) {
        const b = this.nodes[m]!;
        if (s === 2 && a.inside && b.inside) continue;
        if (s === 1 && !a.inside && !b.inside) continue;
        const flat = Math.hypot(b.at.x - a.at.x, b.at.z - a.at.z);
        if (Math.abs(b.at.y - a.at.y) > flat * 0.95 + 0.12) continue;
        if (!this.walkable(a.at, b.at)) continue;
        const cost = a.at.distanceTo(b.at);
        a.links.push({ to: m, cost });
        b.links.push({ to: n, cost });
      }
    }
  }

  /** Room for a body to walk straight from a to b. */
  walkable(a: Vector3, b: Vector3): boolean {
    const d = a.distanceTo(b);
    if (d < 0.05) return true;
    dir.copy(b).sub(a).divideScalar(d);
    side.set(-dir.z, 0, dir.x).normalize().multiplyScalar(BODY - 0.02);
    for (const [s, h] of [[1, 0.6], [-1, 0.6], [1, 1.25], [-1, 1.25]] as const) {
      from.copy(a).addScaledVector(side, s);
      from.y += h;
      if (this.cast(dir, d) !== null) return false;
    }
    return true;
  }

  /** The nearest spot anyone can stand to (x, y, z), or −1. */
  nearest(p: Vector3, max = 3): number {
    let best = -1;
    let score = max;
    const i0 = Math.round((p.x - BANK.x) / STEP);
    const k0 = Math.round((p.z - BANK.z) / STEP);
    const r = Math.ceil(max / STEP);
    for (let i = i0 - r; i <= i0 + r; i++) for (let k = k0 - r; k <= k0 + r; k++) {
      for (const n of this.cells.get(this.key(i, k)) ?? []) {
        const a = this.nodes[n]!;
        if (!a.links.length) continue;
        const d = Math.hypot(a.at.x - p.x, a.at.z - p.z) + Math.abs(a.at.y - p.y) * 1.6;
        if (d < score) {
          score = d;
          best = n;
        }
      }
    }
    return best;
  }

  /** The way from a to b, corner by corner (without a itself); null if there isn't one. */
  route(a: Vector3, b: Vector3): Vector3[] | null {
    if (!this.ready) return null;
    const s = this.nearest(a, 2.5);
    const g = this.nearest(b, 4);
    if (s < 0 || g < 0) return null;
    const N = this.nodes;
    const goal = N[g]!.at;
    const cost = new Map<number, number>([[s, 0]]);
    const via = new Map<number, number>();
    const done = new Set<number>();
    const heap: [number, number][] = [[0, s]];
    while (heap.length) {
      const n = pop(heap);
      if (n === g) break;
      if (done.has(n)) continue;
      done.add(n);
      const c = cost.get(n)!;
      for (const l of N[n]!.links) {
        const t = c + l.cost;
        if (t >= (cost.get(l.to) ?? Infinity)) continue;
        cost.set(l.to, t);
        via.set(l.to, n);
        push(heap, [t + N[l.to]!.at.distanceTo(goal), l.to]);
      }
    }
    if (g !== s && !via.has(g)) return null;
    const all: Vector3[] = [];
    for (let n = g; n !== s; n = via.get(n)!) all.unshift(N[n]!.at);
    // Leave out what can be cut straight past.
    this.rays = Infinity;
    const out: Vector3[] = [];
    let here = a;
    for (let i = 0; i < all.length; ) {
      let k = i;
      while (k + 1 < all.length && k - i < 16 && Math.abs(all[k + 1]!.y - here.y) < 0.12 && this.walkable(here, all[k + 1]!)) k++;
      out.push(all[k]!);
      here = all[k]!;
      i = k + 1;
    }
    return out;
  }
}

function push(h: [number, number][], e: [number, number]): void {
  let i = h.push(e) - 1;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (h[up]![0] <= e[0]) break;
    h[i] = h[up]!;
    i = up;
  }
  h[i] = e;
}

function pop(h: [number, number][]): number {
  const top = h[0]![1];
  const last = h.pop()!;
  if (!h.length) return top;
  let i = 0;
  for (;;) {
    let c = i * 2 + 1;
    if (c >= h.length) break;
    if (c + 1 < h.length && h[c + 1]![0] < h[c]![0]) c++;
    if (h[c]![0] >= last[0]) break;
    h[i] = h[c]!;
    i = c;
  }
  h[i] = last;
  return top;
}

/** Where police wait, and come from, round the bank (its own frame: x, z). */
export const BANK_WAYS_IN = { front: bankPoint(0, -17.5), back: bankPoint(-1.6, 13.5) };
