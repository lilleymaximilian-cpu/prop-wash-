import { Vector3 } from 'three';
import type { CollisionWorld } from '../physics/collision';
import { HALF_X, HALF_Z, UPPER_Y, arenaWorld } from '../world/structures/rifleArena';

/*
 * The warehouse's route map for the computer's soldiers. A 1.5 m grid of
 * points is laid over the floor and the upper level, and a point is kept only
 * where a soldier could stand: nothing solid there and a floor under it. Two
 * neighbouring points are joined when a body can walk straight between them
 * (three rays at knee and chest height, offset either side, so routes never
 * shave a corner). The four flights of stairs join the two levels. A point
 * with something solid close beside it at chest height is a cover point, and
 * remembers which way that cover faces.
 */

const STEP = 1.5;
/** A body's half-width for the walk-between test (a little over the real 0.24 m). */
const BODY = 0.3;
/** Two points on stairs: bottom and top (local x, z), for each flight. */
const STAIRS: [number, number, number, number][] = [
  [26.85, 18.9, 19.4, 18.9],
  [-26.85, 18.9, -19.4, 18.9],
  [16, -6.6, 9, -6.6],
  [-16, -6.6, -9, -6.6],
];

export interface NavNode {
  /** World position of the floor there. */
  readonly at: Vector3;
  readonly upper: boolean;
  readonly links: { to: number; cost: number; stair: boolean }[];
  /** Directions (unit x, z) in which something solid stands close at chest height: cover that way. */
  readonly cover: { x: number; z: number }[];
  /** Is the cover only chest high (a soldier can stand and shoot over it)? */
  low: boolean;
}

const tmp = new Vector3();
const dir = new Vector3();
const DOWN = new Vector3(0, -1, 0);

export class WarehouseNav {
  readonly nodes: NavNode[] = [];
  readonly floorY: number;
  private readonly index = new Map<string, number>();

  constructor(
    private readonly collision: CollisionWorld,
    floorY: number,
  ) {
    this.floorY = floorY;
    this.layLevel(false);
    this.layLevel(true);
    this.joinLevels();
    this.findCover();
  }

  /** Grid points on one level that a soldier can stand on. */
  private layLevel(upper: boolean): void {
    const y = this.floorY + (upper ? UPPER_Y : 0);
    // The catwalk is only 2 m deep: a finer grid up there so a row runs down its middle.
    const step = upper ? 1.0 : STEP;
    const edge = upper ? 0.5 : 0.9;
    for (let lx = -HALF_X + edge; lx <= HALF_X - edge; lx += step) {
      for (let lz = -HALF_Z + edge; lz <= HALF_Z - edge; lz += step) {
        const [wx, , wz] = arenaWorld(lx, lz, 0);
        const w = { x: wx, z: wz };
        // Look down from head height: the first thing hit must be this level's floor.
        tmp.set(w.x, y + 2.0, w.z);
        const d = this.collision.rayStatic(tmp, DOWN, 3.5);
        if (d === null || Math.abs(y + 2.0 - d - y) > 0.12) continue;
        // ...and nothing solid within a body's width of the spot (wall faces, crate sides).
        if (!this.roomy(w.x, y, w.z)) continue;
        const n = this.nodes.length;
        this.nodes.push({ at: new Vector3(w.x, y, w.z), upper, links: [], cover: [], low: false });
        this.index.set(key(lx, lz, upper), n);
      }
    }
    // Join neighbours (8 ways) that can be walked between in a straight line.
    for (let i = 0; i < this.nodes.length; i++) {
      const a = this.nodes[i]!;
      if (a.upper !== upper) continue;
      for (let j = i + 1; j < this.nodes.length; j++) {
        const b = this.nodes[j]!;
        if (b.upper !== upper) continue;
        const dd = a.at.distanceTo(b.at);
        if (dd > step * 1.5) continue;
        if (!this.walkable(a.at, b.at)) continue;
        a.links.push({ to: j, cost: dd, stair: false });
        b.links.push({ to: i, cost: dd, stair: false });
      }
    }
  }

  /** The stairs: the nearest floor point below each flight to the nearest upper point at its top. */
  private joinLevels(): void {
    for (const [bx, bz, tx, tz] of STAIRS) {
      // A little out from the foot of the flight, and in from its top.
      const sx = Math.sign(bx - tx);
      const [bwx, , bwz] = arenaWorld(bx + sx * 1.0, bz, 0);
      const [twx, , twz] = arenaWorld(tx - sx * 1.0, tz, 0);
      const lo = this.nearest(bwx, this.floorY, bwz, false);
      const hi = this.nearest(twx, this.floorY + UPPER_Y, twz, true);
      if (lo < 0 || hi < 0) continue;
      const cost = this.nodes[lo]!.at.distanceTo(this.nodes[hi]!.at) * 1.3;
      this.nodes[lo]!.links.push({ to: hi, cost, stair: true });
      this.nodes[hi]!.links.push({ to: lo, cost, stair: true });
    }
  }

  /** Cover: something solid within 1.3 m at chest height (and whether it's low enough to shoot over). */
  private findCover(): void {
    for (const n of this.nodes) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        dir.set(Math.sin(a), 0, -Math.cos(a));
        tmp.set(n.at.x, n.at.y + 0.9, n.at.z);
        const hit = this.collision.rayStatic(tmp, dir, 1.3);
        if (hit === null) continue;
        n.cover.push({ x: dir.x, z: dir.z });
        tmp.y = n.at.y + 1.55;
        if (this.collision.rayStatic(tmp, dir, 1.6) === null) n.low = true;
      }
    }
  }

  private roomy(x: number, y: number, z: number): boolean {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      dir.set(Math.sin(a), 0, -Math.cos(a));
      for (const h of [0.35, 1.2]) {
        tmp.set(x, y + h, z);
        if (this.collision.rayStatic(tmp, dir, BODY + 0.05) !== null) return false;
      }
    }
    return true;
  }

  /** Can a body walk straight from a to b (same level)? */
  walkable(a: Vector3, b: Vector3): boolean {
    dir.subVectors(b, a).setY(0);
    const d = dir.length();
    if (d < 0.01) return true;
    dir.divideScalar(d);
    const sx = -dir.z * BODY;
    const sz = dir.x * BODY;
    for (const [ox, oz, h] of [
      [0, 0, 0.4],
      [sx, sz, 1.0],
      [-sx, -sz, 1.0],
      [sx, sz, 0.35],
      [-sx, -sz, 0.35],
    ] as const) {
      tmp.set(a.x + ox, a.y + h, a.z + oz);
      if (this.collision.rayStatic(tmp, dir, d) !== null) return false;
    }
    return true;
  }

  /** The nearest node to a world point on the given level (−1 if none within 6 m). Either level if `upper` is undefined. */
  nearest(x: number, y: number, z: number, upper?: boolean): number {
    let best = -1;
    let bestD = 36;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i]!;
      if (upper !== undefined && n.upper !== upper) continue;
      const d = (n.at.x - x) ** 2 + (n.at.z - z) ** 2 + ((n.at.y - y) * 3) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /** The node a soldier standing at `p` is on (its own level). */
  nodeAt(p: Vector3): number {
    return this.nearest(p.x, p.y, p.z, p.y > this.floorY + UPPER_Y * 0.5);
  }

  /** Cheapest route from node a to node b (A*): node indices including both ends, or [] when there's none. */
  route(a: number, b: number): number[] {
    if (a < 0 || b < 0) return [];
    if (a === b) return [a];
    const n = this.nodes.length;
    const g = new Float32Array(n).fill(Infinity);
    const from = new Int32Array(n).fill(-1);
    const done = new Uint8Array(n);
    const goal = this.nodes[b]!.at;
    const open: number[] = [a];
    g[a] = 0;
    const f = (i: number) => g[i]! + this.nodes[i]!.at.distanceTo(goal);
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (f(open[k]!) < f(open[bi]!)) bi = k;
      const cur = open[bi]!;
      open.splice(bi, 1);
      if (cur === b) break;
      if (done[cur]) continue;
      done[cur] = 1;
      for (const l of this.nodes[cur]!.links) {
        const ng = g[cur]! + l.cost;
        if (ng < g[l.to]!) {
          g[l.to] = ng;
          from[l.to] = cur;
          open.push(l.to);
        }
      }
    }
    if (from[b] === -1) return [];
    const path = [b];
    let c = b;
    while (c !== a) {
      c = from[c]!;
      path.push(c);
    }
    return path.reverse();
  }

  /** Is the line between two points clear of anything solid (walls, racks, crates)? */
  clearLine(a: Vector3, b: Vector3): boolean {
    dir.subVectors(b, a);
    const d = dir.length();
    if (d < 0.01) return true;
    dir.divideScalar(d);
    return this.collision.rayStatic(a, dir, d - 0.05, true) === null;
  }
}

function key(lx: number, lz: number, upper: boolean): string {
  return `${Math.round(lx * 10)}:${Math.round(lz * 10)}:${upper ? 1 : 0}`;
}
