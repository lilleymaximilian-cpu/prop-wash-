import { CONTACT, GEARS, HANDLING as H, RACE, WALLS } from './config';
import { type Place, type Track, turn } from './track';

/** What a driver does with the pedals and the wheel: gas/brake/handbrake 0…1, steer −1 (left) … 1. */
export interface Pedals {
  gas: number;
  brake: number;
  steer: number;
  handbrake: number;
  /** The wheel is followed as a stick (at once, near enough), not a key. */
  stick?: boolean;
}

/** Anything a car can bump into. */
export interface Body {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly vx: number;
  readonly vz: number;
  /** Untouchable for now (just put back on the track, or no word from it). */
  readonly ghost: number;
  readonly s: number;
}

const loc: Place = { s: 0, d: 0 };
const WHEEL_AT = 1.4;
const HALF_TRACK = 0.85;

/** Cornering grip at speed `v` (m/s²). */
export function gripAt(v: number): number {
  return H.grip + H.downforce * v;
}

/** The turn full lock asks for at speed `v` (rad/s). */
export function turnRate(v: number): number {
  const a = Math.abs(v);
  const share = H.lockSlow + (H.lockFast - H.lockSlow) * Math.min(1, a / H.top);
  return Math.min(a / H.tightest, (gripAt(a) * share) / Math.max(4, a), 2.6);
}

/**
 * One car: a body on four tyres, worked out in fixed steps, all numbers and
 * no objects. The wheel answers on the very next step. Your car and the
 * computer's are the same.
 */
export class Racer {
  x = 0;
  y = 0;
  z = 0;
  /** 0 = north, clockwise. */
  heading = 0;
  vx = 0;
  vz = 0;
  yawRate = 0;
  /** The wheel as it is now, −1…1. */
  steer = 0;
  gas = 0;
  braking = false;
  brakeAt = 0;
  forward = 0;
  side = 0;
  /** Along the track and across it, and metres raced (goes up past each lap). */
  s = 0;
  d = 0;
  run = 0;
  /** Seconds it can't be touched for. */
  ghost = 0;
  /** Engine: revs 0…1, gear 0…, and seconds of power cut left. */
  revs = 0.12;
  gear = 0;
  cut = 0;
  /** Sideways and loving it: which way (−1, 0, 1), and for how long. */
  drift = 0;
  driftFor = 0;
  /** Boost from a perfect start or a held drift, wheelspin from a bad start (seconds left). */
  boost = 0;
  spin = 0;
  /** In someone's slipstream 0…1. */
  tow = 0;
  /** Since last looked at: how hard it hit a wall (m/s in), the share of speed that cost, and the angle (degrees). */
  hit = 0;
  hitLoss = 0;
  hitAngle = 0;
  /** Which side is on the wall right now (−1, 0, 1). */
  scraping = 0;
  /** Knocks taken, 0…1 (looks). */
  scuffs = 0;
  /** On a kerb: −1, 0, 1. */
  kerb = 0;
  private off = 9;
  private sore = 0;
  private steady = 0;
  private steadyTo = 0;
  // The body on its springs.
  pitch = 0;
  roll = 0;
  private leanP = 0;
  private leanR = 0;
  private leanPv = 0;
  private leanRv = 0;
  private groundP = 0;
  private groundR = 0;
  wheelTurn = 0;
  // The step before, to draw between.
  private px = 0;
  private py = 0;
  private pz = 0;
  private ph = 0;
  private pp = 0;
  private pr = 0;

  constructor(readonly track: Track) {}

  /** Put on the track at race distance `run`, `d` off the middle, facing along it. */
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
    this.side = this.yawRate = this.steer = this.gas = this.bite = this.brakeAt = this.shifted = 0;
    this.leanP = this.leanR = this.leanPv = this.leanRv = 0;
    this.hit = this.hitLoss = this.scraping = this.cut = this.drift = this.driftFor = this.boost = this.spin = this.tow = this.sore = this.steady = 0;
    this.off = 9;
    this.gear = 0;
    while (this.gear < GEARS.length - 1 && speed > GEARS[this.gear]! * 0.97) this.gear++;
    this.braking = false;
    this.settle(1);
    this.keep();
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** On the grid, engine only: hold the revs in the sweet spot for the start. */
  rev(dt: number, gas: number): void {
    this.keep();
    const to = Math.max(0.12, gas);
    this.revs += Math.max(-H.revsDown * dt, Math.min(H.revsUp * dt, to - this.revs));
    this.gas = gas;
    this.braking = true;
    this.springs(dt, gas * 0.35 * Math.sin(this.revs * 40), 0);
    this.settle(Math.min(1, 22 * dt));
  }

  /** The lights are green. How the start went. */
  go(): 'perfect' | 'spin' | 'fair' {
    const r = this.revs;
    this.braking = false;
    if (r >= H.perfectFrom && r <= H.perfectTo) {
      this.boost = H.perfectSec;
      return 'perfect';
    }
    if (r > H.perfectTo) {
      this.spin = H.spinSec;
      return 'spin';
    }
    return 'fair';
  }

  /** One fixed step. */
  step(dt: number, p: Pedals): void {
    this.keep();
    if (this.ghost > 0) this.ghost = Math.max(0, this.ghost - dt);
    if (this.cut > 0) this.cut -= dt;
    if (this.boost > 0) this.boost -= dt;
    if (this.spin > 0) this.spin -= dt;
    this.sore = Math.max(0, this.sore - dt / WALLS.forget);
    this.off += dt;

    // The wheel: a stick is where it is; a key swings it over in under a tenth of a second.
    const want = Math.max(-1, Math.min(1, p.steer));
    const rate = (p.stick ? H.stickRate : Math.abs(want) > Math.abs(this.steer) || want * this.steer < 0 ? H.keyTurnIn : H.keyReturn) * dt;
    this.steer += Math.max(-rate, Math.min(rate, want - this.steer));

    let sin = Math.sin(this.heading);
    let cos = Math.cos(this.heading);
    let u = this.vx * sin - this.vz * cos;
    let v = this.vx * cos + this.vz * sin;
    const lean = this.track.at(this.track.lean, this.s);
    const along = Math.cos(turn(this.heading - this.track.heading(this.s)));

    // Along the car: engine, brakes, air, hills.
    // (The pedals have travel: the push and the bite build up, they don't just appear.)
    this.gas = towards(this.gas, p.gas, H.gasOn * dt, H.gasOff * dt);
    this.bite = towards(this.bite, p.brake, H.biteOn * dt, H.biteOff * dt);
    this.brakeAt = u > 0.5 ? this.bite : 0;
    this.braking = this.brakeAt > 0.1;
    let a = 0;
    if (u > -0.3) {
      // The engine through the gear it's in, or what the tyres can put down if that's less.
      const wound = Math.min(1, Math.max(0, u) / GEARS[this.gear]!);
      const pull = (H.power / GEARS[this.gear]!) * (0.8 + 0.2 * Math.min(1, wound / 0.75));
      let push = this.gas * Math.min(H.launch + 0.05 * u, pull) * Math.max(0, 1 - Math.pow(Math.max(0, u) / (H.top * (1 + 0.05 * this.tow)), 10));
      if (this.shifted > 0 && this.shiftUp) push *= H.shiftPush;
      if (this.boost > 0) push *= H.perfectPush;
      if (this.spin > 0) push *= H.spinPush;
      push *= 1 + H.towPush * this.tow;
      if (this.cut > 0) push *= 0.12;
      a += push * (1 - 0.7 * p.handbrake);
    } else a += this.gas * H.brake;
    if (u > 0.4) a -= this.bite * (H.brake + H.brakeAtSpeed * u);
    else if (u > -H.reverseTop) a -= p.brake * H.reversePush;
    a -= Math.sign(u) * (p.handbrake * 6 + H.rolling + H.air * u * u + (Math.abs(u) > 3 ? H.engineBrake * (1 - this.gas) * this.revs : 0));
    const i = Math.floor(this.track.wrap(this.s) / this.track.step) % this.track.n;
    const slope = (this.track.y[(i + 2) % this.track.n]! - this.track.y[(i + this.track.n - 2) % this.track.n]!) / (4 * this.track.step);
    a -= 9.81 * H.hills * slope * along;
    const before = u;
    u += a * dt;
    if (p.gas < 0.05 && before * u < 0) u = 0;
    if (p.gas < 0.05 && p.brake < 0.05 && Math.abs(u) < 0.02) u = 0;
    this.vx = sin * u + cos * v;
    this.vz = -cos * u + sin * v;

    const speed = Math.hypot(this.vx, this.vz);
    const grip = gripAt(speed);
    // Leaning into the bend, gravity helps (and leaning out, it doesn't).
    const bank = -lean * 9.81 * along;
    if (u > 5) {
      const course = Math.atan2(this.vx, -this.vz);
      const slip = turn(this.heading - course);
      // A drift starts because you ask for one, with the handbrake. (The brakes never start one: they're for slowing down in a bend.)
      const asked = p.handbrake > 0.4;
      if (!this.drift && asked && speed > H.driftFrom && Math.abs(this.steer) > 0.3 && this.cut <= 0) {
        this.drift = Math.sign(this.steer);
        this.driftFor = 0;
      }
      let follow: number;
      if (this.drift) {
        this.driftFor += dt;
        const dir = this.drift;
        // How far round it hangs: more with the wheel in, less on opposite lock; the nose goes there quickly.
        // Let go of the wheel, or brake, and it comes straight again by itself.
        const into = Math.max(p.handbrake, Math.min(1, Math.max(0, this.steer * dir * 2.5)));
        const goal = dir * Math.max(0, H.driftAngle * into + H.driftSteer * this.steer * dir * (0.55 + 0.45 * p.gas) + 0.06 * p.handbrake) * (1 - 0.85 * p.brake);
        // The way it's going comes round with the angle, so you steer the drift by the slide.
        follow = Math.sign(slip) * Math.min(1, Math.abs(slip) / 0.35) * ((grip * H.driftGrip + bank * Math.sign(slip)) / speed);
        const yaw = follow + (goal - slip) * 7;
        this.yawRate += (yaw - this.yawRate) * Math.min(1, 15 * dt);
        const scrub = H.driftScrub * Math.min(1.4, Math.abs(slip) / 0.4) * (1.5 - p.gas) * dt;
        const k = Math.max(0, 1 - scrub / speed);
        this.vx *= k;
        this.vz *= k;
        const out = this.driftFor > 0.25 && Math.abs(slip) < H.driftEnds;
        if (out || speed < 8 || slip * dir < -0.05 && this.driftFor > 0.25) {
          if (this.driftFor > 0.6 && p.gas > 0.5) {
            const kick = Math.min(H.driftKickMost, this.driftFor * H.driftKick);
            this.vx += Math.sin(this.heading) * kick;
            this.vz -= Math.cos(this.heading) * kick;
            this.boost = Math.max(this.boost, 0.35);
          }
          this.drift = 0;
        }
      } else {
        // Turned in further than the tyres will follow: the nose washes wide instead of spinning round.
        const wash = slip * this.steer > 0 ? Math.max(0, 1 - Math.max(0, Math.abs(slip) - 0.05) / 0.16) : 1;
        const yaw = this.steer * turnRate(speed) * wash * (1 + (this.steer * bank > 0 ? Math.min(0.35, Math.abs(bank) / grip) : 0)) * (1 - H.brakeCalm * this.brakeAt);
        this.yawRate += (yaw - this.yawRate) * Math.min(1, H.turnIn * dt);
        // The tyres bring the way it's going round to the way it's pointing, as hard as they can grip.
        const most = Math.max(4, grip + bank * Math.sign(slip)) / speed;
        follow = Math.max(-most, Math.min(most, slip * H.settle + this.yawRate));
        if (Math.abs(slip) > 0.05) {
          const k = Math.max(0, 1 - (H.scrub * Math.min(1, Math.sin(Math.abs(slip)) * 1.2) * dt) / speed);
          this.vx *= k;
          this.vz *= k;
        }
      }
      // After a knock the car helps you get it pointing the right way.
      if (this.steady > 0) {
        this.steady -= dt;
        const err = turn(this.steadyTo - this.heading);
        this.yawRate += Math.max(-9 * dt, Math.min(9 * dt, err * 3 - this.yawRate));
      }
      const turned = follow * dt;
      const c = Math.cos(turned);
      const n = Math.sin(turned);
      const vx = this.vx * c - this.vz * n;
      this.vz = this.vx * n + this.vz * c;
      this.vx = vx;
    } else {
      // At a crawl (and backwards): rolls where the front wheels point.
      this.drift = 0;
      const yaw = this.steer * turnRate(u) * Math.sign(u || 1);
      this.yawRate += (yaw - this.yawRate) * Math.min(1, H.turnIn * dt);
      if (this.steady > 0) {
        this.steady -= dt;
        const err = turn(this.steadyTo - this.heading);
        this.yawRate += (Math.max(-1.7, Math.min(1.7, err * 3)) - this.yawRate) * Math.min(1, 8 * dt);
      }
      v = this.vx * cos + this.vz * sin;
      const k = grip * dt;
      const less = Math.max(-k, Math.min(k, v * Math.min(1, 14 * dt)));
      this.vx -= cos * less;
      this.vz -= sin * less;
    }
    this.heading = turn(this.heading + this.yawRate * dt);
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    const wasU = this.forward;
    this.walls(dt);
    this.follow();
    sin = Math.sin(this.heading);
    cos = Math.cos(this.heading);
    this.forward = this.vx * sin - this.vz * cos;
    this.side = this.vx * cos + this.vz * sin;
    this.wheelTurn += ((this.forward + (this.spin > 0 && p.gas > 0.3 ? 22 : 0)) / 0.34) * dt;
    this.engine(dt);
    const half = this.track.at(this.track.half, this.s);
    this.kerb = Math.abs(this.d) + HALF_TRACK > half - 0.1 ? Math.sign(this.d) : 0;
    this.springs(dt, Math.max(-34, Math.min(20, (this.forward - wasU) / dt)), this.yawRate * this.forward);
    this.settle(Math.min(1, 26 * dt));
  }

  /** Gear and revs, from the speed. */
  private engine(dt: number): void {
    const u = Math.abs(this.forward);
    if (this.shifted > 0) this.shifted -= dt;
    else if (this.gear < GEARS.length - 1 && u > GEARS[this.gear]! * 0.985) {
      this.gear++;
      this.shifted = H.shiftSec;
      this.shiftUp = true;
    } else if (this.gear > 0 && u < GEARS[this.gear - 1]! * 0.8) {
      // Down a gear, with a blip of the throttle.
      this.gear--;
      this.shifted = H.shiftSec;
      this.shiftUp = false;
    }
    // The engine turns with the wheels: a change up drops it by the gap between the gears.
    const at = 0.12 + 0.86 * Math.min(1, u / GEARS[this.gear]!);
    const to = this.spin > 0 && this.gas > 0.3 ? 1 : this.gear === 0 ? Math.max(at, 0.12 + 0.54 * this.gas) : at;
    this.revs += (to - this.revs) * Math.min(1, 16 * dt);
  }
  /** Seconds left of the change of gear, and whether it's going up one. */
  shifted = 0;
  shiftUp = true;
  /** How hard the brakes are on by now, 0–1. */
  private bite = 0;

  /**
   * Kept between the barriers. A hit costs speed by its angle and throws the
   * car back off; staying on the wall grinds it down harder than the engine
   * can push, so a corner taken on the wall is always the slow way round.
   */
  private walls(dt: number): void {
    const t = this.track;
    this.scraping = 0;
    const at = RACE.body.at;
    for (let e = 0; e < 2; e++) {
      const f = e ? -at : at;
      const cx = this.x + Math.sin(this.heading) * f;
      const cz = this.z - Math.cos(this.heading) * f;
      t.locate(cx, cz, this.s + f, loc);
      const l = t.at(t.left, loc.s) - RACE.body.r;
      const r = t.at(t.right, loc.s) - RACE.body.r;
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
      const along = this.vx * tx + this.vz * tz;
      const speed = Math.hypot(into, along);
      if (into > 0) {
        const angle = Math.atan2(into, Math.abs(along));
        const deg = (angle * 180) / Math.PI;
        const dir = along < 0 ? -1 : 1;
        if (this.off > WALLS.apart && into > 0.7) {
          // A hit: what it costs goes by the angle, and by how lately you did it before.
          const loss = Math.min(0.94, lossAt(deg) * Math.min(1, speed / WALLS.fullFrom) * (1 + WALLS.addsUp * this.sore));
          const left = Math.max(speed * (1 - loss), deg > 45 ? Math.min(5, speed * 0.4) : 0);
          const back = Math.min(1.4, angle * WALLS.bounce + (WALLS.bounceLeast * Math.PI) / 180);
          const a = Math.cos(back) * left * dir;
          const b = Math.sin(back) * left;
          this.vx = tx * a + nx * b;
          this.vz = tz * a + nz * b;
          if (into > this.hit) {
            this.hit = into;
            this.hitLoss = loss;
            this.hitAngle = deg;
          }
          this.sore = Math.min(3, this.sore + 1);
          this.scuffs = Math.min(1, this.scuffs + loss * 0.3);
          this.drift = 0;
          this.boost = 0;
          if (deg > 45) this.cut = Math.max(this.cut, WALLS.cutHeavy * Math.min(1, speed / 20));
          else if (deg > 15) this.cut = Math.max(this.cut, WALLS.cutMedium);
          // The nose is turned off the wall, not snapped: a shove round, then a hand getting straight.
          const way = Math.atan2(tx * dir, -tz * dir);
          const off = turn(way - this.heading);
          const nose = Math.sign(off || 1);
          this.yawRate = nose * Math.min(2.4, Math.abs(off) * 2.2 + 0.25);
          this.steady = deg > 45 ? 1.3 : deg > 15 ? 0.8 : 0.3;
          this.steadyTo = deg > 45 ? Math.atan2(t.at(t.tx, loc.s), -t.at(t.tz, loc.s)) : way - side * dir * 0.05;
        } else {
          this.vx += nx * into;
          this.vz += nz * into;
        }
        this.off = 0;
      }
      // Every moment on it grinds speed off, more the more you've done it.
      const a = this.vx * tx + this.vz * tz;
      const grind = Math.min(Math.abs(a), (WALLS.scrape + WALLS.scrapeSpeed * Math.abs(a)) * (1 + 0.15 * this.sore) * dt * 0.5 * Math.min(1, Math.abs(a) / 14));
      this.vx -= tx * Math.sign(a) * grind;
      this.vz -= tz * Math.sign(a) * grind;
      this.off = 0;
      this.scuffs = Math.min(1, this.scuffs + dt * 0.02);
      // Leaning on it: the car's turned to lie along it, so a corner never digs in.
      const way = Math.atan2(tx, -tz);
      let err = turn(way - this.heading);
      if (Math.abs(err) > 1.75) err = turn(err + Math.PI);
      if (Math.abs(err) < 0.6 && this.steady <= 0) {
        const m = 1.6 * dt;
        this.heading = turn(this.heading + Math.max(-m, Math.min(m, err * 6 * dt)));
        if (this.yawRate * err < 0) this.yawRate *= Math.max(0, 1 - 12 * dt);
      }
    }
  }

  /** Take on where someone else's car is (it's driven on their machine): put on the ground, ready to draw. */
  mirror(x: number, z: number, heading: number, vx: number, vz: number, yawRate: number, dt: number): void {
    const was = this.forward;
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
    this.engine(dt);
    const h = Math.min(dt, 1 / 60);
    this.springs(h, dt > 0 ? Math.max(-30, Math.min(20, (this.forward - was) / dt)) : 0, yawRate * this.forward);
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

  /** The body's own movement on its springs: squat, dive and roll. */
  private springs(dt: number, accel: number, across: number): void {
    const p = accel > 0 ? accel * H.squat : accel * H.dive;
    const r = -across * H.roll;
    this.leanPv += ((p - this.leanP) * H.spring - this.leanPv * H.damp) * dt;
    this.leanP += this.leanPv * dt;
    this.leanRv += ((r - this.leanR) * H.spring - this.leanRv * H.damp) * dt;
    this.leanR += this.leanRv * dt;
    if (this.kerb && Math.abs(this.forward) > 6) this.leanRv += Math.sin(this.wheelTurn * 1.3) * H.kerbShake * 60 * dt;
  }

  /** The car rides on its four wheels' ground. */
  private settle(k: number): void {
    const t = this.track;
    const a = turn(this.heading - t.heading(this.s));
    const c = Math.cos(a);
    const n = Math.sin(a);
    const fl = t.height(this.s + WHEEL_AT * c + HALF_TRACK * n, this.d + WHEEL_AT * n - HALF_TRACK * c);
    const fr = t.height(this.s + WHEEL_AT * c - HALF_TRACK * n, this.d + WHEEL_AT * n + HALF_TRACK * c);
    const bl = t.height(this.s - WHEEL_AT * c + HALF_TRACK * n, this.d - WHEEL_AT * n - HALF_TRACK * c);
    const br = t.height(this.s - WHEEL_AT * c - HALF_TRACK * n, this.d - WHEEL_AT * n + HALF_TRACK * c);
    this.y += ((fl + fr + bl + br) / 4 + 0.015 - this.y) * k;
    this.groundP += (Math.atan2(fl + fr - bl - br, 4 * WHEEL_AT) - this.groundP) * k;
    this.groundR += (Math.atan2(fr + br - fl - bl, 4 * HALF_TRACK) - this.groundR) * k;
    this.pitch = this.groundP + this.leanP;
    this.roll = this.groundR - this.leanR;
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
    out.steer = this.steer * Math.max(0.14, 0.52 - Math.abs(this.forward) * 0.008) - (this.drift ? Math.max(-0.4, Math.min(0.4, Math.atan2(-this.side, Math.max(4, this.forward)) * 0.7)) : 0);
    out.wheelTurn = this.wheelTurn;
    out.gas = this.gas;
    out.braking = this.braking;
    out.scuffs = this.scuffs;
    return out;
  }
}

/** From `a` towards `b`, by at most `up` rising or `down` falling. */
function towards(a: number, b: number, up: number, down: number): number {
  return a < b ? Math.min(b, a + up) : Math.max(b, a - down);
}

/** Share of speed a hit at `deg` degrees takes. */
export function lossAt(deg: number): number {
  const l = WALLS.loss;
  for (let i = 1; i < l.length; i++) {
    const [b, y] = l[i]!;
    if (deg > b) continue;
    const [a, x] = l[i - 1]!;
    return x + ((y - x) * (deg - a)) / (b - a);
  }
  return l[l.length - 1]![1];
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
  scuffs: number;
}

export function newPose(): CarPose {
  return { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, side: 0, steer: 0, wheelTurn: 0, gas: 0, braking: false, scuffs: 0 };
}

const AT = [1.45, 0, -1.45];
const R2 = 1.92;

/**
 * Two cars touching: eased apart, and pushed by no more than the most one
 * bump may do. `a` is moved; `b` too unless it's someone else's car (theirs
 * to move, on their machine), when `a` takes its own half of it and no more.
 * Running into someone's back costs you more than it gives them, and your
 * engine for a moment: nobody's a brake. How hard they met (m/s), 0 if they
 * aren't touching.
 */
export function collide(a: Racer, b: Body, bMoves: Racer | null, dt: number): number {
  if (a.ghost > 0 || b.ghost > 0) return 0;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (dx * dx + dz * dz > 25) return 0;
  // One on the bridge and one under it.
  if (Math.abs(a.track.gap(a.s, b.s)) > 40) return 0;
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
  const ease = Math.min(deep * 0.5, CONTACT.separate * dt);
  a.x -= nx * ease;
  a.z -= nz * ease;
  if (bMoves) {
    bMoves.x += nx * ease;
    bMoves.z += nz * ease;
  }
  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (closing <= 0) return 0;
  const push = Math.min(CONTACT.maxPush, closing * 0.5 * (1 + CONTACT.bounce));
  // Which of them ran into the other's back?
  const aRear = as * nx + ac * nz > 0.8 && a.vx * nx + a.vz * nz > 4;
  const bRear = -(bs * nx + bc * nz) > 0.8 && -(b.vx * nx + b.vz * nz) > 4;
  const pa = push * (aRear ? CONTACT.rearLoss : bRear ? 0.7 : 1);
  const pb = push * (bRear ? CONTACT.rearLoss : aRear ? 0.7 : 1);
  a.vx -= nx * pa;
  a.vz -= nz * pa;
  if (aRear && closing > 2) a.cut = Math.max(a.cut, CONTACT.rearCut);
  // A shove on the nose or the tail turns it a little; never enough to spin it.
  shove(a, as, ac, nx, nz, arm, -push);
  if (bMoves) {
    bMoves.vx += nx * pb;
    bMoves.vz += nz * pb;
    if (bRear && closing > 2) bMoves.cut = Math.max(bMoves.cut, CONTACT.rearCut);
    shove(bMoves, bs, bc, nx, nz, armB, push);
  }
  return closing;
}

function shove(r: Racer, s: number, c: number, nx: number, nz: number, at: number, push: number): void {
  const across = -c * nx + s * nz;
  r.yawRate += Math.max(-CONTACT.maxSpin, Math.min(CONTACT.maxSpin, across * at * push * 0.09));
}
