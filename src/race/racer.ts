import { RACE } from './config';
import { type Place, type Track, turn } from './track';

const C = RACE.car;
const W = RACE.wall;
const K = RACE.contact;

/** What a driver (you or the computer) is asking of the car. */
export interface Pedals {
  gas: number;
  brake: number;
  /** −1 left … 1 right: a share of the hardest turn the car can hold at this speed. */
  steer: number;
  handbrake: number;
}

/** Anything on the track that can be bumped into: your car, the computer's or another player's. */
export interface Body {
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  /** Passes through the others (just put back on the track). */
  ghost: number;
}

const loc: Place = { s: 0, d: 0 };

/** The fastest the car can be turned at `v` m/s (rad/s) with the wheel hard over: a touch more than the tyres hold. */
export function turnRate(v: number): number {
  const a = Math.abs(v);
  return Math.min(a / C.turnRadius, (C.grip * 1.06) / Math.max(4, a));
}

/**
 * A racing car, stepped at a fixed rate (RACE.hz) and drawn between steps. It
 * lives on the track: the ground comes from the track's height map and the
 * barriers are the track's edges, so nothing in the town can snag it.
 */
export class Racer implements Body {
  x = 0;
  z = 0;
  heading = 0;
  vx = 0;
  vz = 0;
  yawRate = 0;
  steer = 0;
  ghost = 0;
  /** Where on the track, and the distance covered since the start line (m; below 0 on the grid). */
  s = 0;
  d = 0;
  run = 0;
  gas = 0;
  braking = false;
  /** Speed along the way it's facing, and sideways (+ = right). */
  forward = 0;
  side = 0;
  /** The last frame's hardest knock (m/s), and what's rubbing: −1 its left side, 1 its right, 0 nothing. */
  hit = 0;
  scraping = 0;
  /** Drawing: the body's lean and bounce. */
  y = 0;
  pitch = 0;
  roll = 0;
  wheelTurn = 0;
  private leanP = 0;
  private leanR = 0;
  /** The step before, to draw in between. */
  private px = 0;
  private pz = 0;
  private ph = 0;
  private py = 0;
  private pp = 0;
  private pr = 0;

  constructor(readonly track: Track) {}

  /** Stand at `run` m from the start line, `d` m right of the middle, facing round the track. */
  place(run: number, d: number, speed = 0): void {
    const t = this.track;
    this.run = run;
    this.s = t.wrap(run);
    this.d = d;
    const tx = t.at(t.tx, this.s);
    const tz = t.at(t.tz, this.s);
    this.x = t.at(t.x, this.s) - tz * d;
    this.z = t.at(t.z, this.s) + tx * d;
    this.heading = t.heading(this.s);
    this.vx = Math.sin(this.heading) * speed;
    this.vz = -Math.cos(this.heading) * speed;
    this.forward = speed;
    this.side = this.yawRate = this.steer = this.leanP = this.leanR = this.gas = 0;
    this.hit = this.scraping = 0;
    this.settle(1);
    this.keep();
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** One fixed step. `p` null: held on the brakes (the grid). */
  step(dt: number, p: Pedals | null): void {
    this.keep();
    if (this.ghost > 0) this.ghost = Math.max(0, this.ghost - dt);
    const want = p ? Math.max(-1, Math.min(1, p.steer)) : 0;
    const rate = Math.abs(want) > Math.abs(this.steer) || want * this.steer < 0 ? C.steerRate : C.steerReturn;
    this.steer += Math.max(-rate * dt, Math.min(rate * dt, want - this.steer));

    let sin = Math.sin(this.heading);
    let cos = Math.cos(this.heading);
    let u = this.vx * sin - this.vz * cos;
    let v = this.vx * cos + this.vz * sin;
    const hb = p ? p.handbrake : 0;

    // Turning: the wheel asks for a share of what the tyres hold; sliding, the car straightens itself.
    let yaw = this.steer * turnRate(u) * Math.sign(u || 1) * (1 + 0.45 * hb);
    if (u > 4) yaw += Math.atan2(v, u) * C.selfStraighten * (1 - 0.75 * hb);
    this.yawRate += (yaw - this.yawRate) * Math.min(1, C.turnIn * dt);
    this.heading = turn(this.heading + this.yawRate * dt);
    sin = Math.sin(this.heading);
    cos = Math.cos(this.heading);
    u = this.vx * sin - this.vz * cos;
    v = this.vx * cos + this.vz * sin;

    // Along: engine, brakes, air, and the hill.
    let a = 0;
    this.gas = p ? p.gas : 0;
    this.braking = !!p && p.brake > 0.1 && u > 0.5;
    if (!p) a = -u * 12;
    else {
      if (u > -0.3) a += p.gas * C.accel * (1 - 0.6 * hb) * Math.max(0, 1 - (u / C.top) ** 2);
      else a += p.gas * C.brake;
      if (u > 0.4) a -= p.brake * C.brake;
      else if (u > -C.reverseTop) a -= p.brake * C.reverseAccel;
      a -= Math.sign(u) * (hb * 4.5 + C.rolling + C.drag * u * u);
      const slope = (this.track.height(this.s + 1.5, this.d) - this.track.height(this.s - 1.5, this.d)) / 3;
      a -= 5 * slope * Math.cos(turn(this.heading - this.track.heading(this.s)));
    }
    const before = u;
    u += a * dt;
    if (p && p.gas < 0.05 && p.brake < 0.05 && before * u < 0) u = 0;
    // Across: the tyres pull the slide out, as hard as their grip allows.
    const grip = (C.grip + (C.driftGrip - C.grip) * hb) * dt;
    v -= Math.max(-grip, Math.min(grip, v * Math.min(1, 14 * dt)));
    this.vx = sin * u + cos * v;
    this.vz = -cos * u + sin * v;
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    this.walls(dt, p);
    this.follow();
    sin = Math.sin(this.heading);
    cos = Math.cos(this.heading);
    this.forward = this.vx * sin - this.vz * cos;
    this.side = this.vx * cos + this.vz * sin;
    this.wheelTurn += (this.forward / 0.34) * dt;
    this.leanP += ((this.gas > 0.1 && !this.braking ? 0.012 * this.gas : this.braking ? -0.03 : 0) - this.leanP) * Math.min(1, 6 * dt);
    this.leanR += (Math.max(-0.05, Math.min(0.05, this.yawRate * this.forward * 0.0032)) - this.leanR) * Math.min(1, 6 * dt);
    this.settle(Math.min(1, 22 * dt));
  }

  /** Kept between the barriers: what goes into the wall is lost, what runs along it is kept. */
  private walls(dt: number, p: Pedals | null): void {
    const t = this.track;
    this.scraping = 0;
    for (const f of [C.circleAt, -C.circleAt]) {
      const cx = this.x + Math.sin(this.heading) * f;
      const cz = this.z - Math.cos(this.heading) * f;
      t.locate(cx, cz, this.s + f, loc);
      const l = t.at(t.left, loc.s) - C.circleR;
      const r = t.at(t.right, loc.s) - C.circleR;
      const over = loc.d > r ? loc.d - r : loc.d < -l ? -l - loc.d : 0;
      if (over <= 0) continue;
      const side = loc.d > r ? 1 : -1;
      const edge = side > 0 ? t.right : t.left;
      const grow = (t.at(edge, loc.s + 1) - t.at(edge, loc.s - 1)) / 2;
      let tx = t.at(t.tx, loc.s);
      let tz = t.at(t.tz, loc.s);
      // The barrier's own direction, and the way off it.
      const bx = tx - tz * grow * side;
      const bz = tz + tx * grow * side;
      const bl = Math.hypot(bx, bz);
      tx = bx / bl;
      tz = bz / bl;
      const nx = tz * side;
      const nz = -tx * side;
      this.x += nx * over;
      this.z += nz * over;
      this.scraping = side;
      const into = -(this.vx * nx + this.vz * nz);
      let along = this.vx * tx + this.vz * tz;
      if (into > 0) {
        this.hit = Math.max(this.hit, into);
        along *= 1 - Math.min(W.maxBite, into * W.bite);
        along -= Math.sign(along) * Math.min(Math.abs(along), W.scrape * dt);
        this.vx = tx * along + nx * into * W.bounce;
        this.vz = tz * along + nz * into * W.bounce;
      }
      // Turned to run along the wall: the way it's going, or on round the track if it's nose-first into it.
      const way = Math.atan2(tx, -tz);
      let err = turn(way - this.heading);
      if (Math.abs(err) > 1.75 && along < 0) err = turn(err + Math.PI);
      const eager = p && p.gas > 0.2 ? 1 : Math.min(1, this.speed / 6);
      if (f > 0 || Math.abs(err) < 0.5) {
        const most = (f > 0 ? 2 : 0.5) * dt * eager;
        this.heading = turn(this.heading + Math.max(-most, Math.min(most, err * W.align * dt * eager)));
        this.yawRate *= Math.max(0, 1 - 8 * dt);
      }
    }
  }

  /** Take on where someone else's car is (it's driven on their machine): put on the ground, ready to draw. */
  mirror(x: number, z: number, heading: number, vx: number, vz: number, yawRate: number, dt: number): void {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = vx;
    this.vz = vz;
    this.yawRate = yawRate;
    this.follow();
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    this.forward = vx * sin - vz * cos;
    this.side = vx * cos + vz * sin;
    this.wheelTurn += (this.forward / 0.34) * dt;
    this.settle(Math.min(1, 14 * dt));
    this.keep();
  }

  private follow(): void {
    const t = this.track;
    const was = this.s;
    t.locate(this.x, this.z, this.s, loc);
    this.s = loc.s;
    this.d = loc.d;
    this.run += t.gap(was, loc.s);
  }

  /** The body rides on its four wheels' ground, softly. */
  private settle(k: number): void {
    const t = this.track;
    const a = turn(this.heading - t.heading(this.s));
    const c = Math.cos(a);
    const n = Math.sin(a);
    const h = (f: number, r: number) => t.height(this.s + f * c - r * n, this.d + f * n + r * c);
    const fl = h(1.4, -0.85);
    const fr = h(1.4, 0.85);
    const bl = h(-1.4, -0.85);
    const br = h(-1.4, 0.85);
    // (Where the ground twists under it, a touch higher, so no wheel sinks in.)
    const twist = Math.abs(fl - fr - bl + br) / 4;
    this.y += ((fl + fr + bl + br) / 4 + 0.7 * twist + 0.015 - this.y) * k;
    this.pitch += (Math.atan2(fl + fr - bl - br, 5.6) + this.leanP - this.pitch) * k;
    this.roll += (Math.atan2(fr + br - fl - bl, 3.4) + this.leanR - this.roll) * k;
  }

  /** Remember this step, to draw between it and the next. */
  private keep(): void {
    this.px = this.x;
    this.pz = this.z;
    this.ph = this.heading;
    this.py = this.y;
    this.pp = this.pitch;
    this.pr = this.roll;
  }

  /** How it's drawn `k` (0–1) of the way from the last step to this one. */
  pose(k: number, out: CarPose): CarPose {
    out.x = this.px + (this.x - this.px) * k;
    out.z = this.pz + (this.z - this.pz) * k;
    out.y = this.py + (this.y - this.py) * k;
    out.heading = this.ph + turn(this.heading - this.ph) * k;
    out.pitch = this.pp + (this.pitch - this.pp) * k;
    out.roll = this.pr + (this.roll - this.pr) * k;
    out.speed = this.forward;
    out.side = this.side;
    out.steer = this.steer * Math.max(0.12, 0.5 - Math.abs(this.forward) * 0.012);
    out.wheelTurn = this.wheelTurn;
    out.gas = this.gas;
    out.braking = this.braking;
    return out;
  }
}

/** Everything needed to draw a car (and hear it). */
export interface CarPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Nose up (rad), and leaning to the left (rad). */
  pitch: number;
  roll: number;
  /** Along the way it's facing and sideways (m/s). */
  speed: number;
  side: number;
  /** Front wheels turned to the right (rad), and how far all the wheels have rolled (rad). */
  steer: number;
  wheelTurn: number;
  gas: number;
  braking: boolean;
}

export function newPose(): CarPose {
  return { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, side: 0, steer: 0, wheelTurn: 0, gas: 0, braking: false };
}

const AT = [1.45, 0, -1.45];
const R2 = 1.92;

/**
 * Two cars touching: eased apart, and pushed by no more than the most one
 * bump may do. `a` is moved; `b` too unless it's someone else's car (theirs
 * to move, on their machine), when `a` takes its own half of it and no more.
 * How hard they met (m/s), 0 if they aren't touching.
 */
export function collide(a: Racer, b: Body, bMoves: Racer | null, dt: number): number {
  if (a.ghost > 0 || b.ghost > 0) return 0;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (dx * dx + dz * dz > 25) return 0;
  const as = Math.sin(a.heading);
  const ac = -Math.cos(a.heading);
  const bs = Math.sin(b.heading);
  const bc = -Math.cos(b.heading);
  let deep = 0;
  let nx = 0;
  let nz = 0;
  let arm = 0;
  let armB = 0;
  for (const i of AT) {
    for (const j of AT) {
      const ex = dx + bs * j - as * i;
      const ez = dz + bc * j - ac * i;
      const l = Math.hypot(ex, ez);
      if (R2 - l <= deep) continue;
      deep = R2 - l;
      nx = l > 1e-4 ? ex / l : 1;
      nz = l > 1e-4 ? ez / l : 0;
      arm = i;
      armB = j;
    }
  }
  if (deep <= 0) return 0;
  const ease = Math.min(deep * 0.5, K.separate * dt);
  a.x -= nx * ease;
  a.z -= nz * ease;
  if (bMoves) {
    bMoves.x += nx * ease;
    bMoves.z += nz * ease;
  }
  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (closing <= 0) return 0;
  const push = Math.min(K.maxPush, closing * 0.5 * (1 + K.bounce));
  a.vx -= nx * push;
  a.vz -= nz * push;
  // A shove on the nose or the tail turns it a little; never enough to spin it.
  const spin = (r: Racer, s: number, c: number, at: number, dir: number) => {
    const across = (-c * nx + s * nz) * dir;
    r.yawRate += Math.max(-K.maxSpin, Math.min(K.maxSpin, across * at * push * 0.09));
  };
  spin(a, as, ac, arm, -1);
  if (bMoves) {
    bMoves.vx += nx * push;
    bMoves.vz += nz * push;
    spin(bMoves, bs, bc, armB, 1);
  }
  return closing;
}
