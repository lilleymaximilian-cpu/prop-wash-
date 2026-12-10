import { Vector3 } from 'three';
import type { CollisionWorld } from '../physics/collision';
import { COMBAT_ZONE } from '../world/layout';
import type { Order, Person } from './person';

/*
 * The woodland combat zone's soldiers fight from cover. While a pilot on foot
 * is in or near the zone, each one (bar the man up the watchtower) picks a
 * piece of cover between himself and the pilot, runs to it, kneels behind
 * it, and keeps popping up to fire a burst and ducking back down. If the
 * pilot gets round the side of his cover, or every so often anyway, he dashes
 * to another one. With nobody about they walk back to their posts.
 *
 * In co-op the host decides (against whichever pilot is nearest) and the
 * guests' copies follow: see code() and follow().
 */

/** A place to fight from: stand at (x, z) (zone frame); the cover is towards `face` (unit vector), the side it protects. */
interface Cover {
  x: number;
  z: number;
  fx: number;
  fz: number;
}

const c = (x: number, z: number, fx: number, fz: number): Cover => {
  const l = Math.hypot(fx, fz);
  return { x: COMBAT_ZONE.x + x, z: COMBAT_ZONE.z + z, fx: fx / l, fz: fz / l };
};

/** Cover spots, matching the layout in world/structures/combatZone.ts. */
const COVERS: Cover[] = [
  // The bunker: behind its east wall, and its north and south walls.
  c(-17, -3, 1, 0), c(-17, 0, 1, 0), c(-17, 3, 1, 0), c(-19, -5, 0, -1), c(-19, 5, 0, 1),
  // Sandbag nests.
  c(7, -4, 1, 0), c(9, -4.8, 0, -1), c(-1, -14, 0, -1), c(-1, -16, 0, 1), c(4, 19, 0, -1),
  c(-17, 14, 1, 0), c(-15, 14, -1, 0),
  // The east sandbag line (pushing forward).
  c(18, -6, 1, 0), c(18, 6, 1, 0),
  // Log piles.
  c(-8, 10.6, 0, -1), c(-8, 7.4, 0, 1), c(11.3, -12, -1, 0), c(8.7, -12, 1, 0),
  // Either side of the burnt-out car.
  c(-3.9, -6, -1, 0), c(-8.1, -6, 1, 0),
  // Inside the cabin, by the east wall and the west wall.
  c(3.9, -3.8, 1, 0), c(3.9, 0, 1, 0), c(-1.9, -1, -1, 0),
  // The crates and the concrete barriers.
  c(5, 5.2, 1, 0), c(0.3, 5, 0, 1), c(0.3, 7.3, 0, -1),
  // The wrecked truck.
  c(-3, 17.6, 0, 1),
];

/** Pilots further than this from the zone's middle are ignored (m). */
const NOTICE = COMBAT_ZONE.radius + 28;
const STANCES: Order['stance'][] = ['run', 'walk', 'hide', 'peek'];

interface Fighter {
  person: Person;
  /** Cover index, or −1 (going home). */
  cover: number;
  /** Seconds left in this stance; seconds until he thinks about moving. */
  t: number;
  move: number;
  home: Vector3;
}

const tmp = new Vector3();

export class Fighters {
  private readonly list: Fighter[];

  constructor(
    people: Person[],
    private readonly collision: CollisionWorld,
  ) {
    this.list = people
      .filter((p) => p.post.kind !== 'crew' && p.post.lethal && !(p.post.kind === 'guard' && p.post.y !== undefined))
      .map((person) => {
        const post = person.post;
        const home = post.kind === 'guard' ? new Vector3(post.x, 0, post.z) : post.kind === 'patrol' ? new Vector3(post.a[0], 0, post.a[1]) : new Vector3();
        return { person, cover: -1, t: 0, move: 0, home };
      });
  }

  has(p: Person): boolean {
    return this.list.some((f) => f.person === p);
  }

  /** Decide everyone's next move against the nearest of `threats` (pilots on foot). Host only. */
  update(dt: number, threats: Vector3[]): void {
    for (const f of this.list) {
      const p = f.person;
      if (!p.alive) {
        f.cover = -1;
        continue;
      }
      const threat = this.nearest(p.at, threats);
      if (!threat) {
        this.goHome(f);
        continue;
      }
      f.t -= dt;
      f.move -= dt;
      const cover = COVERS[f.cover];
      const o = p.order;
      const flanked = cover && !this.protects(cover, threat);
      if (!cover || flanked || (f.move <= 0 && o?.stance !== 'run')) {
        const next = this.pick(f, threat);
        f.move = 8 + Math.random() * 9;
        if (next !== f.cover && next >= 0) {
          f.cover = next;
          const cv = COVERS[next]!;
          p.order = { x: cv.x, z: cv.z, face: faceOf(cv), stance: 'run' };
          continue;
        }
      }
      if (!o || f.cover < 0) continue;
      // Arrived: down behind it, then up to shoot, in turn.
      const there = Math.hypot(o.x - p.at.x, o.z - p.at.z) < 0.3;
      if (o.stance === 'run' && there) {
        o.stance = 'hide';
        f.t = 0.6 + Math.random() * 1.2;
      } else if (o.stance === 'hide' && f.t <= 0) {
        o.stance = 'peek';
        f.t = 1.6 + Math.random() * 2.2;
      } else if (o.stance === 'peek' && f.t <= 0) {
        o.stance = 'hide';
        f.t = 1.2 + Math.random() * 2;
      }
    }
  }

  /** Co-op: the fighter's state for the guests (cover and stance in one number), or null when he's at his post. */
  code(p: Person): number | null {
    const f = this.list.find((x) => x.person === p);
    if (!f || !p.order) return null;
    return 100 + (f.cover + 1) * 4 + STANCES.indexOf(p.order.stance);
  }

  /** Co-op guest: take the host's state for this fighter. */
  follow(p: Person, x: number, z: number, code: number): void {
    const f = this.list.find((y) => y.person === p);
    if (!f || !p.alive) return;
    const n = code - 100;
    const stance = STANCES[n % 4] ?? 'hide';
    f.cover = Math.floor(n / 4) - 1;
    const cv = COVERS[f.cover];
    const at = cv ? { x: cv.x, z: cv.z, face: faceOf(cv) } : { x: f.home.x, z: f.home.z, face: 0 };
    p.order = { ...at, stance };
    // Too far out: put him where the host has him.
    if (Math.hypot(x - p.at.x, z - p.at.z) > 2.5) p.at.set(x, p.at.y, z);
  }

  /** Back to the post (walking), then stand there as before. */
  private goHome(f: Fighter): void {
    const p = f.person;
    f.cover = -1;
    if (!p.order) return;
    if (Math.hypot(f.home.x - p.at.x, f.home.z - p.at.z) < 0.3) p.order = null;
    else p.order = { x: f.home.x, z: f.home.z, face: 0, stance: 'walk' };
  }

  private nearest(from: Vector3, threats: Vector3[]): Vector3 | null {
    let best: Vector3 | null = null;
    let bestD = Infinity;
    for (const t of threats) {
      if (Math.hypot(t.x - COMBAT_ZONE.x, t.z - COMBAT_ZONE.z) > NOTICE) continue;
      const d = t.distanceTo(from);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  /** The cover is between the spot and the threat (the threat is out in front of it). */
  private protects(cv: Cover, t: Vector3): boolean {
    const dx = t.x - cv.x;
    const dz = t.z - cv.z;
    const d = Math.hypot(dx, dz) || 1;
    return (dx * cv.fx + dz * cv.fz) / d > 0.5 && d > 4;
  }

  /** The best free cover against `threat` that he can run to in a straight line. */
  private pick(f: Fighter, threat: Vector3): number {
    const p = f.person;
    const taken = new Set(this.list.filter((x) => x !== f && x.person.alive).map((x) => x.cover));
    let best = -1;
    let bestScore = Infinity;
    COVERS.forEach((cv, i) => {
      if (taken.has(i) || !this.protects(cv, threat)) return;
      const run = Math.hypot(cv.x - p.at.x, cv.z - p.at.z);
      if (run > 30) return;
      const range = Math.hypot(threat.x - cv.x, threat.z - cv.z);
      if (range < 7) return;
      const score = run * 0.8 + Math.abs(range - 18) * 0.5 + Math.random() * 5 + (i === f.cover ? -3 : 0);
      if (score >= bestScore || (i !== f.cover && !this.clearRun(p.at, cv))) return;
      best = i;
      bestScore = score;
    });
    return best;
  }

  /** Nothing solid in the way at waist height between here and there. */
  private clearRun(from: Vector3, cv: Cover): boolean {
    tmp.set(cv.x - from.x, 0, cv.z - from.z);
    const d = tmp.length();
    if (d < 0.5) return true;
    tmp.divideScalar(d);
    const start = new Vector3(from.x, from.y + 0.7, from.z);
    return this.collision.rayStatic(start, tmp, d - 0.3) === null;
  }
}

/** Heading (degrees) to face the cover's protected side. */
function faceOf(cv: Cover): number {
  return Math.atan2(cv.fx, -cv.fz) / (Math.PI / 180);
}
