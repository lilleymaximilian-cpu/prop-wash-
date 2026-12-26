import { Vector3 } from 'three';
import type { Vehicle } from '../strike/vehicle';
import { terrainHeight } from '../world/terrain';
import type { Officer } from './officer';
import { nearestStop, plan, roadStops } from './routes';
import { POLICE } from './config';

const DEG = Math.PI / 180;
const wrap = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;

export type CarTask = 'patrol' | 'respond' | 'block' | 'wait' | 'leave';

/** What a car needs to know about the world to drive in it. */
export interface CarWorld {
  /** Everything else on the road: where it is and how wide (m). */
  traffic: { x: number; z: number; r: number }[];
  /** Nothing solid within `max` m from `from` along `dir`. */
  clear(from: Vector3, dir: Vector3, max: number): boolean;
}

const unit = (x: number, z: number): [number, number] => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};
const from = new Vector3();
const dir = new Vector3();

/** A police car (or an army truck) with somebody at the wheel. */
export class Car {
  x = 0;
  z = 0;
  heading = 0;
  speed = 0;
  task: CarTask = 'patrol';
  target = 0;
  siren = false;
  /** Can its crew see who they're after, and when they next look (s). */
  sees = false;
  lookIn = 0;
  /** After somebody in a car, rather than on foot. */
  hunting = false;
  readonly crew: Officer[] = [];
  /** Stops still to come, and where it's really headed. */
  private path: number[] = [];
  private at = 0;
  readonly goal = new Vector3();
  private planIn = 0;
  private stuck = 0;
  private backing = 0;
  /** Seconds stood still where it was going. */
  arrived = 0;
  idle = 0;
  /** Seconds it's been held up close to whoever it's after. */
  jam = 0;
  /** Seconds whoever's in the car it's after has been stopped, and how long it's been waiting for its own crew to get back in. */
  still = 0;
  held = 0;
  /** Heading it should end up at when blocking the road. */
  private blockTurn = 0;
  readonly born = { edge: false };

  /** How this kind drives (config.ts). */
  private readonly can: { speed: number; corner: number; brake: number; pick: number };

  constructor(readonly v: Vehicle, readonly index: number, readonly army: boolean) {
    this.can = POLICE.car.kinds[v.kindId] ?? POLICE.car.kinds.police!;
  }

  start(x: number, z: number, heading: number): void {
    this.v.summon(x, z, heading);
    this.v.locked = true;
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.speed = 0;
    this.path = [];
    this.hunting = this.sees = false;
    this.arrived = this.jam = this.still = this.held = this.idle = this.stuck = this.backing = 0;
    this.planIn = 0;
  }

  /** Drive to near (x, z). `going`: which way whoever's there is off, to carry on up the road after them. */
  goTo(x: number, z: number, again = false, going: Vector3 | null = null): void {
    if (!again && this.goal.x === x && this.goal.z === z && this.path.length) return;
    this.goal.set(x, 0, z);
    const here = nearestStop(this.x, this.z);
    this.path = plan(here, nearestStop(x, z));
    this.at = 0;
    if (going && going.lengthSq() > 9) {
      const all = roadStops();
      const seen = new Set(this.path.slice(-3));
      for (let k = 0; k < 14; k++) {
        const n = this.path[this.path.length - 1]!;
        let best = -1;
        let most = -0.2;
        const len = going.length();
        for (const m of all[n]!.next) {
          if (seen.has(m)) continue;
          // The way they were going to start with, then wherever the road leads.
          const p = this.path[this.path.length - 2];
          const [ux, uz] = k < 2 || p === undefined ? [going.x / len, going.z / len] : unit(all[n]!.x - all[p]!.x, all[n]!.z - all[p]!.z);
          const [vx, vz] = unit(all[m]!.x - all[n]!.x, all[m]!.z - all[n]!.z);
          const along = ux * vx + uz * vz;
          if (along > most) {
            most = along;
            best = m;
          }
        }
        if (best < 0) break;
        seen.add(best);
        this.path.push(best);
      }
    }
    // Don't double back to a stop already behind the car.
    const s = roadStops();
    if (this.path.length > 1) {
      const a = s[this.path[0]!]!;
      const b = s[this.path[1]!]!;
      if ((b.x - a.x) * (this.x - a.x) + (b.z - a.z) * (this.z - a.z) > 0) this.at = 1;
    }
    this.planIn = going ? 1.5 : 3;
    this.arrived = 0;
  }

  /** At the end of its road: nothing left to drive along. */
  get there(): boolean {
    return this.at >= this.path.length;
  }

  /** All but there: only a car's length or two of road to go. */
  get close(): boolean {
    return this.at >= this.path.length - 2;
  }

  /** `going`: how fast that point's moving. `chase`: drive straight at this point rather than along the road, stopping `gap` m short; or null. */
  update(dt: number, w: CarWorld, chase: Vector3 | null, gap: number, going: Vector3 | null = null): void {
    const v = this.v;
    if (v.destroyed || v.taken) return;
    if (v.sliding) {
      // Knocked about: get your bearings before driving on.
      [this.x, this.z, this.heading] = v.pose;
      this.speed = 0;
      this.stuck = 0;
      return;
    }
    this.planIn -= dt;
    const top = this.task === 'patrol' || this.task === 'leave' ? POLICE.car.patrolSpeed : this.can.speed;
    const s = roadStops();
    let tx = this.goal.x;
    let tz = this.goal.z;
    let want = top;
    let parked = false;
    if (chase) {
      tx = chase.x;
      tz = chase.z;
      const d = Math.hypot(tx - this.x, tz - this.z);
      // On their bumper: at their speed, not stopping and starting.
      const pace = going && d > 1 ? Math.max(0, (going.x * (tx - this.x) + going.z * (tz - this.z)) / d) : 0;
      want = Math.min(top, Math.max(0, (d - gap) * 1.1 + pace));
      parked = want === 0;
    } else {
      const ahead = 5 + this.speed * 0.45;
      while (this.at < this.path.length && Math.hypot(s[this.path[this.at]!]!.x - this.x, s[this.path[this.at]!]!.z - this.z) < ahead) this.at++;
      if (this.at < this.path.length) {
        const p = s[this.path[this.at]!]!;
        const b = s[this.path[Math.max(0, this.at - 1)]!]!;
        const len = Math.hypot(p.x - b.x, p.z - b.z) || 1;
        // Keep left, unless something's in that lane and the other one's clear.
        const lx = (p.z - b.z) / len;
        const lz = -(p.x - b.x) / len;
        const lane = this.ahead(w, 0.1) < 17 && this.siren ? -1.9 : 1.8;
        tx = p.x + lx * lane;
        tz = p.z + lz * lane;
        // Ease off for the end of the road and for tight corners.
        const left = (this.path.length - this.at) * 7;
        want = Math.min(want, 3 + left * 0.7);
        // Every bend it could need to be braking for by now: how tight, and how far off.
        let far = Math.hypot(p.x - this.x, p.z - this.z);
        for (let k = this.at; k < this.path.length - 1 && far < 60; k++) {
          const q = s[this.path[k]!]!;
          const o = s[this.path[Math.max(0, k - 1)]!]!;
          const n = s[this.path[k + 1]!]!;
          const bend = Math.abs(wrap((Math.atan2(n.x - q.x, -(n.z - q.z)) - Math.atan2(q.x - o.x, -(q.z - o.z))) / DEG)) * DEG;
          const on = Math.hypot(n.x - q.x, n.z - q.z);
          if (bend > 0.06) {
            const v = Math.max(5.5, Math.sqrt((this.can.corner * (on + 3)) / bend));
            want = Math.min(want, Math.sqrt(v * v + 2 * this.can.brake * Math.max(0, far - 5)));
          }
          far += on;
        }
      } else want = 0;
    }
    const to = Math.atan2(tx - this.x, -(tz - this.z)) / DEG;
    let turn = wrap(to - this.heading);
    if (this.backing > 0) {
      this.backing -= dt;
      this.speed += (-4 - this.speed) * Math.min(1, dt * 3);
      turn = -Math.sign(turn || 1) * 30;
    } else {
      const quick = this.task === 'respond' && !this.army;
      want *= Math.max(0.22, 1 - Math.abs(turn) / 85);
      // Swinging round after somebody: keep it moving, a car can't turn on the spot.
      if (quick && !parked && Math.abs(turn) > 45 && want > 0.3) want = Math.max(want, 6.5);
      const block = this.ahead(w, 0);
      if (block < 3.5 + this.speed * 0.75) want = Math.min(want, Math.max(0, (block - 3.5) * 0.9));
      this.speed += Math.max(-this.can.brake * dt, Math.min(this.can.pick * (quick ? 1 : 0.76) * dt, want - this.speed));
      // Wanting to move but not moving: back up and try again.
      this.stuck = want < 0.5 && (parked || !(block < 5)) ? 0 : Math.abs(this.speed) < 0.6 ? this.stuck + dt : 0;
      if (this.stuck > 2.6) {
        this.stuck = 0;
        this.backing = 1.3;
      }
    }
    if (Math.abs(this.speed) > 0.05) {
      // Quickly round at a crawl; faster, no more than the tyres will hold.
      const rate = Math.min(this.task === 'respond' ? 150 : 120, Math.abs(this.speed) * (this.task === 'respond' ? 21 : 17), this.can.corner / Math.max(1, Math.abs(this.speed)) / DEG) * Math.sign(this.speed);
      this.heading = wrap(this.heading + Math.max(-Math.abs(rate) * dt, Math.min(Math.abs(rate) * dt, turn * dt * 6)) * Math.sign(rate || 1));
    }
    const step = this.speed * dt;
    const h = this.heading * DEG;
    dir.set(Math.sin(h) * Math.sign(step || 1), 0, -Math.cos(h) * Math.sign(step || 1));
    const y = terrainHeight(this.x, this.z);
    from.set(this.x, y + 1, this.z);
    // Looking along the slope of the road, or every hill's a wall.
    const fx = dir.x;
    const fz = dir.z;
    const reach = 2.7 + Math.abs(step);
    dir.y = (Math.max(terrainHeight(this.x + fx * reach, this.z + fz * reach), terrainHeight(this.x + fx * 1.4, this.z + fz * 1.4) * 2 - y) - y) / reach;
    if (Math.abs(step) > 1e-4 && w.clear(from, dir.normalize(), reach)) {
      this.x += fx * Math.abs(step);
      this.z += fz * Math.abs(step);
    } else if (Math.abs(step) > 1e-4) {
      this.speed = 0;
      if (this.backing <= 0) this.stuck += dt * 2;
    }
    if (this.there && !chase && this.task === 'block' && this.speed < 2.5 && this.blockTurn < 80) {
      // Swing it across the road.
      const d = Math.min(80 - this.blockTurn, 70 * dt);
      this.blockTurn += d;
      this.heading = wrap(this.heading + d);
    }
    if (this.task !== 'block') this.blockTurn = 0;
    this.arrived = this.speed < 0.6 && (this.there || !!chase) ? this.arrived + dt : 0;
    v.serve(this.x, this.z, this.heading, this.speed);
  }

  replan(): boolean {
    if (this.planIn > 0) return false;
    this.planIn = 3;
    return true;
  }

  /** How far ahead (m) the next thing in its way is; `wide` lets it look a little to each side. */
  private ahead(w: CarWorld, wide: number): number {
    const h = this.heading * DEG;
    const fx = Math.sin(h);
    const fz = -Math.cos(h);
    let best = Infinity;
    for (const o of w.traffic) {
      const dx = o.x - this.x;
      const dz = o.z - this.z;
      const f = dx * fx + dz * fz;
      if (f < 1 || f > 24 || f >= best) continue;
      if (Math.abs(dx * fz - dz * fx) < o.r + 0.95 + wide) best = f;
    }
    return best;
  }
}
