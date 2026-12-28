import { CHASSIS as C } from './config';

/**
 * The race car's chassis: four tyres, each pressed on to the road by its own
 * spring, damper and share of an anti-roll bar, 360 times a second.
 *
 * Everything the car does comes out of the load on each tyre. Brake and the
 * nose goes down because the front springs are holding more of the car, and
 * for the same reason the front tyres bite; turn and the outside pair do the
 * work. The driver aids sit on top, the way they do in a real GT car: steering
 * that never asks the front tyres for more than they have, traction control,
 * anti-lock brakes and stability control, which all stand aside for a slide
 * you started yourself with the handbrake.
 *
 * Per kilogram of car throughout (a force is an acceleration), so there's no
 * mass to tune. No drawing and no allocation.
 */

const G = 9.81;
const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

/** Sideways grip for a slip of `x` peaks: 1 at the peak, then easing off slowly enough to catch. */
const curve = (x: number): number => Math.sin(1.4 * Math.atan(2.08 * x));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** The slip (in peaks) that gives a share `f` of the most: the curve, backwards. */
const slipFor = (f: number): number => Math.tan(Math.asin(clamp(f, -0.995, 0.995)) / 1.4) / 2.08;

/** Front left, front right, back left, back right: ahead of the middle, and to its right (m). */
const AHEAD = [C.front, C.front, -C.back, -C.back] as const;
const RIGHT = [-C.halfTrack, C.halfTrack, -C.halfTrack, C.halfTrack] as const;
const BASE = C.front + C.back;
/** What each corner carries standing still. */
const REST = [(G * C.back) / BASE / 2, (G * C.back) / BASE / 2, (G * C.front) / BASE / 2, (G * C.front) / BASE / 2] as const;
const SPRING = [C.springFront, C.springFront, C.springRear, C.springRear] as const;

export interface ChassisInput {
  /** The wheel, −1 (left) … 1: the share of the car's grip you're asking for. */
  steer: number;
  /** Slowing and push asked for (m/s², both ≥ 0). */
  brake: number;
  drive: number;
  gas: number;
  handbrake: number;
  /** Sideways pull of a leaning road, to the right (m/s²). */
  bank: number;
  /** Everything else along the car: air, rolling, hills (m/s²). */
  more: number;
}

export class Chassis {
  /** Along the car, and to its right (m/s); turning (rad/s, clockwise). */
  u = 0;
  v = 0;
  r = 0;
  /** Angle of the front wheels (rad, to the right). */
  angle = 0;
  /** The handbrake's hold on the back wheels, 0…1. */
  held = 0;
  /** The nose's angle to the way it's going (rad), and whether you're sliding it on purpose. */
  slide = 0;
  sideways = false;
  /** How hard each end is past its grip, for marks, smoke and noise: 0…1. */
  slideFront = 0;
  slideRear = 0;
  /** How close the front tyres are to their best, 1 = there (felt through the pad). */
  bite = 0;
  /** The body on its springs: up (m), nose up and leaning left (rad), against the road under it. */
  heave = 0;
  pitch = 0;
  roll = 0;
  private hv = 0;
  private pv = 0;
  private rv = 0;
  /** Load on each tyre (m/s²: they add up to the car's weight, and the air pressing on it). */
  readonly load = new Float64Array(REST);
  /** Each wheel's bit of road against the road the car stands on (m): this step's, and as the tyre has felt it. */
  readonly road = new Float64Array(4);
  private readonly felt = new Float64Array(4);
  /** The road under the whole car, rising and falling faster than it can follow (m/s²). */
  crest = 0;

  still(): void {
    this.u = this.v = this.r = this.angle = this.held = this.slide = this.slideFront = this.slideRear = this.bite = 0;
    this.heave = this.pitch = this.roll = this.hv = this.pv = this.rv = this.crest = 0;
    this.sideways = false;
    this.load.set(REST);
    this.felt.fill(0);
  }

  /** One step of the game, in `C.sub` smaller ones. */
  step(p: ChassisInput, dt: number): void {
    const h = dt / C.sub;
    for (let k = 0; k < C.sub; k++) this.small(p, h);
  }

  /** A knock on the body (a wall, another car): speed lost along it and gained across it (m/s). */
  jolt(along: number, across: number): void {
    this.pv += clamp(along, -8, 8) * 0.035;
    this.rv += clamp(across, -8, 8) * 0.05;
  }

  private small(p: ChassisInput, dt: number): void {
    const load = this.load;
    const speed = Math.hypot(this.u, this.v);
    const w = Math.max(4, Math.abs(this.u));
    this.held += clamp(clamp(p.handbrake, 0, 1) - this.held, -dt / C.handOff, dt / C.handOn);
    this.slide = speed > 2 && this.u > 0 ? -Math.atan2(this.v, this.u) : 0;
    const angled = Math.abs(this.slide);
    if (this.held > 0.3 && speed > 8) this.sideways = true;
    else if (this.sideways && this.held < 0.05 && (angled < C.slideEnds || speed < 5)) this.sideways = false;

    if (this.u < 0 ? Math.abs(this.v) < 3 : this.u < 5 && Math.abs(this.v) < 1.6) {
      this.crawl(p, dt);
      return;
    }

    // What each end could hold right now, from the load on its tyres.
    // (The harder a tyre's pressed, the less each extra bit of load is worth.)
    let capF = 0;
    let capR = 0;
    for (let i = 0; i < 4; i++) {
      const l = load[i]!;
      const c = C.grip * l * (1 - C.loadLoss * (l / REST[i]! - 1));
      if (i < 2) capF += c;
      else capR += c * C.rearGrip;
    }
    const grip = capF + capR;

    // Steering: the wheel asks for a share of the grip there is, so the same
    // push of the stick means the same thing at any speed. It's turned to what
    // that needs, corrected by how the car's really turning, and held short of
    // where the front tyres would only scrub (which, in a slide, is opposite lock).
    const ask = p.steer * C.useAll;
    const sharp = clamp((ask * grip) / Math.max(9, this.u * this.u), -C.tightest, C.tightest);
    const goal = sharp * this.u;
    const flowF = Math.atan2(this.v + C.front * this.r, w);
    const flowR = Math.atan2(this.v - C.back * this.r, w);
    const used = clamp((sharp * this.u * this.u) / grip, -0.985, 0.985);
    let want = Math.atan(BASE * sharp) + slipFor(used) * (C.peakFront - C.peakRear) + (goal - this.r) * C.steerHelp;
    want = clamp(want, flowF - C.peakFront * C.scrub, flowF + C.peakFront * C.scrub);
    const turn = C.rack * dt;
    this.angle += clamp(clamp(want, -C.lock, C.lock) - this.angle, -turn, turn);
    const slipF = this.angle - flowF;
    const slipR = -flowR;

    // Brakes: anti-lock keeps every tyre at its best, not past it, and hands
    // back grip as you turn in (trail braking).
    let useF = 0;
    let useR = 0;
    if (p.brake > 0) {
      const s = Math.abs(p.steer) * C.brakeTurn;
      const use = Math.min(C.abs * Math.sqrt(1 - s * s), p.brake / grip);
      useF = use;
      useR = use * C.brakeRear;
    }

    // Traction control: the engine gets what the back tyres aren't using to turn.
    const into = this.slide === 0 ? Math.abs(p.steer) : clamp(p.steer * Math.sign(this.slide), 0, 1);
    const latR = curve(Math.min(1, Math.abs(slipR) / C.peakRear));
    const spare = this.sideways ? 0.9 : C.traction * Math.sqrt(Math.max(0.09, 1 - latR * latR * 0.96));
    const push = Math.min(p.drive * (1 - 0.8 * this.held), capR * spare);
    const over = clamp((p.drive - push) / Math.max(1, capR), 0, 1);
    useR = Math.max(useR, push / Math.max(1, capR));

    // Each end's sideways pull, from what's left.
    const leftF = Math.sqrt(Math.max(0.1, 1 - useF * useF));
    let leftR = Math.sqrt(Math.max(0.1, 1 - useR * useR));
    if (this.sideways) leftR = Math.min(leftR, 1 - C.slideGas * p.gas * Math.min(1, into * 2)) * (1 - (1 - C.handGrip) * this.held);
    const sideF = leftF * capF * curve(slipF / C.peakFront);
    const sideR = leftR * capR * curve(slipR / C.peakRear);

    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const drag = this.held * C.handDrag * capR;
    const vr = this.v - C.back * this.r;
    const vm = Math.max(1, Math.hypot(this.u, vr));
    const stop = p.brake > 0 ? useF * capF * cos + useR * capR : 0;
    let along = (p.brake > 0 ? 0 : push) - stop - (drag * this.u) / vm - sideF * sin;
    let acrossF = sideF * cos - (p.brake > 0 ? useF * capF * sin : 0);
    let acrossR = sideR - (drag * vr * 0.35) / vm;
    // Braking while it's sliding: every tyre scrubs against the way it's really
    // moving, so the whole slide slows down, sideways as much as forwards.
    const off = speed > 2 ? Math.atan2(Math.abs(this.v), Math.abs(this.u)) : 0;
    const skid = p.brake > 0 ? smooth(C.skidFrom, C.skidFull, off) * Math.min(1, p.brake / (grip * 0.6)) : 0;
    if (skid > 0) {
      const vf = this.v + C.front * this.r;
      const f = (capF * C.skidGrip) / Math.max(1, Math.hypot(this.u, vf));
      const r = (capR * C.skidGrip) / vm;
      along += (-(f + r) * this.u - along) * skid;
      acrossF += (-f * vf - acrossF) * skid;
      acrossR += (-r * vr - acrossR) * skid;
    }
    // A handbrake turn bends the way it's going, not just the way it's pointing.
    // (Square to its travel, so it turns the car without speeding it up.)
    const pull = this.sideways && this.slide * p.steer >= 0 ? (p.steer * this.held * C.handPull * grip * clamp((speed - 4) / 6, 0, 1) * smooth(0, 0.3, angled) * (1 - skid)) / Math.max(1, speed) : 0;
    along -= pull * this.v;
    const across = acrossF + acrossR + pull * this.u;

    // (Mid-skid the pull's shared evenly; which end is heavier doesn't swing it.)
    let twist = ((C.front * acrossF - C.back * acrossR) / C.turnInertia) * (1 - 0.8 * skid);
    const aids = 1 - skid;
    const path = across / Math.max(6, speed);
    if (this.sideways) {
      // Your slide: calmed enough to hold, and helped back from too big an angle.
      twist += p.steer * this.held * C.handKick * clamp((speed - 5) / 6, 0, 1) * clamp((C.handSwing - this.slide * Math.sign(p.steer)) / 0.3, 0, 1) * aids;
      twist -= (this.r - path) * C.slideCalm * aids;
      const enough = C.slideMost * (0.3 + 0.7 * into) * (0.55 + 0.45 * Math.max(p.gas, this.held));
      const past = angled - enough;
      if (past > 0) twist -= Math.sign(this.slide) * Math.min(1, past * 3) * C.slideHelp * (1 - 0.2 * this.held) * aids;
    } else {
      // Stability control: brakes a wheel to pull it back into line if it turns more than you asked.
      const extra = this.r - clamp(this.r, Math.min(0, goal) - 0.06, Math.max(0, goal) + 0.06);
      // (Not when that turn is what's straightening it out.)
      const mending = angled > 0.05 && this.r * this.slide < 0;
      if (!mending) twist -= extra * C.stability * aids;
      const out = angled - C.stabilityFrom;
      if (out > 0) twist -= Math.sign(this.slide) * Math.min(1, out * 8) * C.stabilityPull * aids;
      if (!mending) twist -= (this.r - path) * C.calm * aids;
    }
    // On the brakes the nose comes round to the way it's going, steadily: it never swings past.
    if (skid > 0) twist -= (this.slide * C.skidAlign * (1 - 0.25 * into) + (this.r - path) * 2.2 * Math.sqrt(C.skidAlign)) * skid;

    const u = this.u + (along + p.more + this.r * this.v) * dt;
    this.v += (across + p.bank - this.r * this.u) * dt;
    this.u = p.brake > 0 && this.u > 0 && u < 0 ? 0 : u;
    this.r = clamp(this.r + twist * dt, -4, 4);

    const moving = clamp((speed - 3) / 6, 0, 1);
    this.bite = moving * Math.abs(slipF / C.peakFront);
    this.slideFront = moving * Math.max(clamp((Math.abs(slipF) - C.peakFront * 1.7) / 0.3, 0, 1), skid * 0.8);
    this.slideRear = Math.max(moving * clamp((Math.abs(slipR) - C.peakRear * 1.6) / 0.3, 0, 1), moving * this.held * 0.85, moving * skid * 0.8, this.sideways ? over * p.gas : 0);
    this.ride(dt, along, across);
  }

  /** The body on its four springs, and the load that puts on each tyre. */
  ride(dt: number, along: number, across: number): void {
    const air = C.air * this.u * this.u;
    let lift = -G - air - this.crest;
    // Some of the car's lean goes straight through the suspension arms; the springs hold the rest.
    let nose = along * C.height * (1 - C.antiDive);
    let left = across * (C.height - C.rollCentre);
    const barF = C.barFront * this.roll;
    const barR = C.barRear * this.roll;
    const soft = Math.min(1, C.tyreFeel * dt);
    for (let i = 0; i < 4; i++) {
      const x = AHEAD[i]!;
      const y = RIGHT[i]!;
      const was = this.felt[i]!;
      const now = was + (this.road[i]! - was) * soft;
      this.felt[i] = now;
      // How far this corner's squashed past where it sits at rest, and how fast.
      // (Leaning left lifts the right side; nose up lifts the front.)
      const squash = now - (this.heave + this.pitch * x + this.roll * y);
      const rate = (now - was) / dt - (this.hv + this.pv * x + this.rv * y);
      let f = REST[i]! + SPRING[i]! * squash + (rate > 0 ? C.bump : C.rebound) * rate;
      if (squash > C.travel) f += C.stops * (squash - C.travel);
      // The anti-roll bar takes from the inside wheel and gives to the outside one.
      f -= ((x > 0 ? barF : barR) * y) / C.halfTrack;
      if (f < 0) f = 0;
      lift += f;
      nose += f * x;
      left += f * y;
      const geometry = (along * C.height * C.antiDive * (x > 0 ? -1 : 1)) / BASE / 2 - (across * C.rollCentre * Math.sign(y)) / (4 * C.halfTrack);
      this.load[i] = clamp(f + geometry, REST[i]! * C.least, REST[i]! * 4);
    }
    this.hv += lift * dt;
    this.pv += (nose / C.pitchInertia) * dt;
    this.rv += (left / C.rollInertia) * dt;
    this.heave += this.hv * dt;
    this.pitch += this.pv * dt;
    this.roll += this.rv * dt;
  }

  /** At walking pace, and backwards: it goes where the front wheels point. */
  private crawl(p: ChassisInput, dt: number): void {
    const had = this.u;
    const turn = C.rack * dt;
    this.angle += clamp(p.steer * C.lock - this.angle, -turn, turn);
    const slow = Math.min(p.brake, C.grip * G) + this.held * C.handDrag * C.grip * G;
    const push = Math.min(p.drive, C.grip * (this.load[2]! + this.load[3]!) * C.traction);
    let u = this.u + (push + p.more) * dt;
    if (slow > 0) u = Math.abs(u) <= slow * dt ? 0 : u - Math.sign(u) * slow * dt;
    const along = (u - this.u) / dt;
    this.u = u;
    const r = (u * Math.tan(this.angle)) / BASE;
    this.r += (r - this.r) * Math.min(1, 14 * dt);
    const off = this.r * C.back - this.v;
    const most = C.grip * G * dt;
    this.v += clamp(off, -most, most);
    this.bite = this.slideFront = 0;
    this.slideRear = Math.abs(had) > 2 ? this.held * 0.4 : 0;
    this.ride(dt, along, this.r * u);
  }
}
