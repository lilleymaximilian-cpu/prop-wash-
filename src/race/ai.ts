import { HANDLING, SKILLS, type RaceDifficulty } from './config';
import { type Body, gripAt, type Pedals, type Racer, turnRate } from './racer';
import { RACE_TYRES } from '../physics/tuning';
import { type Place, type Track, turn } from './track';

const NODE = 8; // m between the points the line is worked out on
const DS = 2; // m between the points of the speed plan
const HOLD = 1 / 60; // s between decisions

/** The quickest way round: how far right of the middle to be at every `DS` metres, and how fast that can be taken. */
export class RacingLine {
  readonly offset: Float64Array;
  readonly bend: Float64Array;

  constructor(readonly track: Track) {
    // Bend the line as little as possible between the barriers, on widely spaced points, then smooth between them.
    const m = Math.round(track.length / NODE);
    const gap = track.length / m;
    const x = new Float64Array(m);
    const z = new Float64Array(m);
    const nx = new Float64Array(m);
    const nz = new Float64Array(m);
    const lo = new Float64Array(m);
    const hi = new Float64Array(m);
    const e = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      const s = i * gap;
      x[i] = track.at(track.x, s);
      z[i] = track.at(track.z, s);
      nx[i] = -track.at(track.tz, s);
      nz[i] = track.at(track.tx, s);
      lo[i] = -track.at(track.left, s) + 1.85;
      hi[i] = track.at(track.right, s) - 1.85;
    }
    const px = (i: number) => x[i]! + nx[i]! * e[i]!;
    const pz = (i: number) => z[i]! + nz[i]! * e[i]!;
    for (let pass = 0; pass < 700; pass++) {
      for (let i = 0; i < m; i++) {
        const a = (i + m - 2) % m;
        const b = (i + m - 1) % m;
        const c = (i + 1) % m;
        const d = (i + 2) % m;
        // Where this point would sit if the bend changed evenly past it.
        const wx = (-px(a) + 4 * px(b) + 4 * px(c) - px(d)) / 6;
        const wz = (-pz(a) + 4 * pz(b) + 4 * pz(c) - pz(d)) / 6;
        const want = (wx - x[i]!) * nx[i]! + (wz - z[i]!) * nz[i]!;
        e[i] = Math.max(lo[i]!, Math.min(hi[i]!, e[i]! + (want - e[i]!) * 1.4));
      }
    }
    const n = Math.round(track.length / DS);
    this.offset = new Float64Array(n);
    this.bend = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const f = ((i / n) * m) % m;
      const j = Math.floor(f);
      const t = f - j;
      const p = [e[(j + m - 1) % m]!, e[j]!, e[(j + 1) % m]!, e[(j + 2) % m]!] as const;
      this.offset[i] = p[1] + 0.5 * t * (p[2] - p[0] + t * (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3] + t * (3 * (p[1] - p[2]) + p[3] - p[0])));
    }
    const at = (i: number) => {
      const k = ((i % n) + n) % n;
      const s = (k / n) * track.length;
      return [track.at(track.x, s) - track.at(track.tz, s) * this.offset[k]!, track.at(track.z, s) + track.at(track.tx, s) * this.offset[k]!] as const;
    };
    for (let i = 0; i < n; i++) {
      const a = at(i - 3);
      const b = at(i);
      const c = at(i + 3);
      const ux = b[0] - a[0];
      const uz = b[1] - a[1];
      const vx = c[0] - b[0];
      const vz = c[1] - b[1];
      this.bend[i] = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz) / ((Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2);
    }
  }

  offsetAt(s: number): number {
    return blend(this.offset, this.track.wrap(s) / this.track.length);
  }

  /** The speed that can be carried at every point by a driver using `corner` of the grip and `brake` of the brakes. */
  plan(corner: number, brake: number): Float64Array {
    const n = this.bend.length;
    const v = new Float64Array(n);
    const t = this.track;
    for (let i = 0; i < n; i++) {
      const k = this.bend[i]!;
      const bend = Math.max(1e-4, Math.abs(k));
      const bank = -t.at(t.lean, (i / n) * t.length) * 9.81 * Math.sign(k);
      let w: number = HANDLING.top;
      for (let q = 0; q < 6; q++) w = Math.min(HANDLING.top, Math.sqrt(((gripAt(w) * RACE_TYRES.lockFast) / 0.87 * corner + bank * corner) / bend));
      v[i] = w;
    }
    // Braking for each point, with only the grip the bend leaves over.
    for (let round = 0; round < 2; round++) {
      for (let i = n - 1; i >= 0; i--) {
        const next = v[(i + 1) % n]!;
        const used = Math.min(0.94, (next * next * Math.abs(this.bend[i]!)) / gripAt(next));
        const most = (HANDLING.brake + HANDLING.brakeAtSpeed * next) * brake * Math.sqrt(1 - used * used);
        v[i] = Math.min(v[i]!, Math.sqrt(next * next + 2 * most * DS));
      }
    }
    return v;
  }
}

function blend(list: Float64Array, share: number): number {
  const f = share * list.length;
  const i = Math.floor(f) % list.length;
  const t = f - Math.floor(f);
  return list[i]! * (1 - t) + list[(i + 1) % list.length]! * t;
}

const there: Place = { s: 0, d: 0 };

/**
 * The computer's driver. It works the same pedals and wheel as you, on the
 * same car: follows the racing line, slows for what's coming, goes round
 * slower cars where there's room, holds its lane when you're alongside, and
 * backs out of trouble by itself.
 */
export class RaceDriver {
  readonly pedals: Pedals = { gas: 0, brake: 0, steer: 0, handbrake: 0, stick: true };
  /** Asks to be put back on the track (stuck for good). */
  wantsReset = false;
  private readonly skill;
  private readonly speeds: Float64Array;
  private wait = 0;
  /** How far off the racing line it's driving (m), and where it's heading for. */
  private shift = 0;
  private lane = 0;
  private laneFor = 0;
  /** What it saw a moment ago (its reactions lag behind). */
  private readonly seen = Array.from({ length: 48 }, () => ({ t: 0, gap: 0, d: 0, v: 0 }));
  private seenAt = 0;
  private seenN = 0;
  private clock = 0;
  private mood = 0;
  private moodGoal = 0;
  private moodFor = 0;
  /** A mistake under way: how long is left, how much too fast, and how wide. */
  private slip = 0;
  private slipFast = 0;
  private slipWide = 0;
  private still = 0;
  private backing = 0;
  private tries = 0;

  constructor(
    private readonly line: RacingLine,
    readonly car: Racer,
    level: RaceDifficulty,
    private readonly random: () => number = Math.random,
  ) {
    this.skill = SKILLS[level];
    this.speeds = line.plan(this.skill.corner, this.skill.brake);
    // Its reaction to GO.
    this.wait = 0.12 + this.skill.react * (0.6 + this.random() * 0.8);
  }

  /** Put back on the track: forget what it was doing. */
  cleared(): void {
    this.still = this.backing = this.slip = this.tries = 0;
    this.wantsReset = false;
    this.lane = this.shift = 0;
    this.seenN = 0;
  }

  private hold = 0;

  /** Decide what to do. `rival`: the car it's racing (null: alone). `lead`: how far that car is ahead round the race (m, − behind). */
  update(dt: number, rival: Body | null, lead: number): void {
    this.clock += dt;
    if (this.wait > 0) {
      this.wait -= dt;
      return;
    }
    if ((this.hold -= dt) > 0) return;
    const step = HOLD - this.hold;
    this.hold = HOLD;
    this.think(step, rival, lead);
  }

  private think(dt: number, rival: Body | null, lead: number): void {
    const car = this.car;
    const track = car.track;
    const p = this.pedals;
    const v = car.forward;
    const rnd = this.random;

    // Stopped with the throttle down: back up a little, turning, and have another go.
    if (this.backing > 0) {
      this.backing -= dt;
      const off = turn(track.heading(car.s) - car.heading);
      p.gas = 0;
      p.brake = 1;
      p.handbrake = 0;
      p.steer = -Math.sign(off || 1);
      return;
    }
    this.still = Math.abs(v) < 1.5 ? this.still + dt : 0;
    if (this.still > 1.4) {
      this.still = 0;
      this.backing = 1.1;
      if (++this.tries > 2) this.wantsReset = true;
      return;
    }
    if (v > 12) this.tries = 0;

    // Its pace comes and goes a little, and now and then it gets something wrong.
    if ((this.moodFor -= dt) <= 0) {
      this.moodFor = 3 + rnd() * 5;
      this.moodGoal = (rnd() * 2 - 1) * this.skill.wander;
    }
    this.mood += (this.moodGoal - this.mood) * Math.min(1, dt * 0.8);
    if (this.slip > 0) this.slip -= dt;
    else if (rnd() < (this.skill.mistakes / 60) * dt) {
      this.slip = 1.2 + rnd() * 1.2;
      this.slipFast = 0.06 + rnd() * 0.09;
      this.slipWide = (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 1.1);
    }
    const help = this.skill.help ? Math.max(-1, Math.min(1, lead / 90)) * this.skill.help : 0;
    const pace = 1 + this.mood + help + (this.slip > 0 ? this.slipFast : 0);

    // The car it's racing, as it saw it a moment ago.
    let cap = Infinity;
    let free = true;
    if (rival && rival.ghost <= 0 && car.ghost <= 0) {
      track.locate(rival.x, rival.z, track.wrap(car.s + Math.max(-60, Math.min(60, lead))), there);
      const tx = track.at(track.tx, there.s);
      const tz = track.at(track.tz, there.s);
      const now = this.seen[this.seenAt]!;
      now.t = this.clock;
      now.gap = track.gap(car.s, there.s);
      now.d = there.d;
      now.v = rival.vx * tx + rival.vz * tz;
      this.seenAt = (this.seenAt + 1) % 48;
      this.seenN = Math.min(48, this.seenN + 1);
      let r = now;
      for (let k = 2; k <= this.seenN; k++) {
        const o = this.seen[(this.seenAt - k + 96) % 48]!;
        r = o;
        if (o.t < this.clock - this.skill.react) break;
      }
      const base = this.line.offsetAt(car.s);
      const room = (side: number, s: number) => (side > 0 ? track.at(track.right, s) - 1.5 - r.d : r.d + track.at(track.left, s) - 1.5);
      this.laneFor -= dt;
      if (Math.abs(r.gap) < 6.5) {
        // Alongside: keep to its own side and leave you yours.
        const side = car.d >= r.d ? 1 : -1;
        this.lane = r.d + side * 3 - base;
        this.laneFor = 0.6;
        free = false;
        // No room left on that side: give way rather than lean on you.
        if (room(side, car.s + 8) < 2.4 && r.gap > -2) cap = Math.max(4, r.v - 3);
      } else if (r.gap > 0 && r.gap < 12 + v * 0.75 && v > r.v - 1.5) {
        // Catching you: round the side with more room, if there's enough for both.
        const s = car.s + r.gap;
        const inside = Math.sign(this.bendAhead(s, 40)) || 1;
        const a = room(1, s) + (inside > 0 ? 1.2 : 0);
        const b = room(-1, s) + (inside < 0 ? 1.2 : 0);
        const side = this.laneFor > 0 && this.lane ? Math.sign(this.lane + this.line.offsetAt(s) - r.d) || 1 : a > b ? 1 : -1;
        const wide = side > 0 ? a : b;
        if (wide > 2.7) {
          this.lane = r.d + side * 3.1 - this.line.offsetAt(s);
          this.laneFor = 1.2;
          free = false;
          if (Math.abs(car.d - r.d) < 2.2 && r.gap < 8 + Math.max(0, v - r.v) * 0.9) cap = r.v + 1;
        } else if (r.gap < 9 + Math.max(0, v - r.v) * 1.1) cap = r.v;
      } else if (this.skill.defends && r.gap < 0 && r.gap > -16 && r.v > v - 1 && Math.abs(this.bendAhead(car.s, 70)) < 0.006) {
        // You're right behind on a straight: cover your side a little, always leaving a car's width.
        if (this.laneFor <= 0) {
          this.lane = Math.max(-2.2, Math.min(2.2, r.d - base));
          this.laneFor = 2.2;
        }
        free = false;
      }
    }
    if (free && this.laneFor <= 0) this.lane = 0;
    this.shift += Math.max(-3.4 * dt, Math.min(3.4 * dt, this.lane - this.shift));

    // Steer for a point on the line ahead.
    const far = 5 + Math.max(0, v) * 0.32;
    const s = car.s + far;
    let d = this.line.offsetAt(s) + this.shift + (this.slip > 0 ? this.slipWide : 0);
    d = Math.max(-track.at(track.left, s) + 1.5, Math.min(track.at(track.right, s) - 1.5, d));
    const aimX = track.at(track.x, s) - track.at(track.tz, s) * d;
    const aimZ = track.at(track.z, s) + track.at(track.tx, s) * d;
    const off = turn(Math.atan2(aimX - car.x, -(aimZ - car.z)) - car.heading);
    const reach = Math.max(3, Math.hypot(aimX - car.x, aimZ - car.z));
    const rate = (2 * Math.max(3, v) * Math.sin(off)) / reach;
    // (Feels how much it's actually turning, and turns the wheel more or less to match.)
    const full = Math.max(0.2, turnRate(Math.max(3, v)));
    p.steer = Math.abs(off) > 1.6 ? Math.sign(off) : Math.max(-1, Math.min(1, (rate + (rate - car.yawRate) * 0.9) / full));

    // As fast as the road just ahead allows, off the line a little slower.
    const look = v * (0.12 + this.skill.react * 0.35);
    const target = Math.min(cap, blend(this.speeds, track.wrap(car.s + look) / track.length) * pace * (1 - Math.min(0.06, Math.abs(this.shift) * 0.015)));
    const more = target - v;
    p.gas = more > 0 ? Math.min(this.skill.gas * Math.min(1.05, pace), more * 0.6 + 0.12) * (v > 14 ? Math.sqrt(1 - 0.55 * p.steer * p.steer) : 1) : 0;
    p.brake = more < -0.8 ? Math.min(1, -more * 0.3) : 0;
    p.handbrake = 0;
  }

  /** The sharpest bend in the next `m` metres past `s` (1/m, + right). */
  private bendAhead(s: number, m: number): number {
    let worst = 0;
    for (let k = 0; k < m; k += 8) {
      const b = blend(this.line.bend, this.car.track.wrap(s + k) / this.car.track.length);
      if (Math.abs(b) > Math.abs(worst)) worst = b;
    }
    return worst;
  }
}
