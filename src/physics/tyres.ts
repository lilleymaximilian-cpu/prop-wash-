/**
 * The tyres every car you drive runs on: free roam and the race alike.
 *
 * A car is an axle at each end of a body that can turn. Each axle has a budget
 * of grip, its share of the weight, to spend on slowing, pushing and turning
 * together (the friction circle). Braking moves weight onto the front, pulling
 * away moves it back. A tyre grips best a few degrees off the way it's rolling,
 * or turning 10-15% slower than the road; past that, or locked, it grips less.
 * Braked while it's already sliding, a tyre scrubs against the way it's really
 * going, whichever way the car points, so the brakes always end a slide.
 * Everything else (trail braking, power slides, handbrake turns, spins) comes
 * out of that rather than being switched on.
 *
 * No drawing and no allocation: one call moves one car one fixed step. The
 * numbers that shape it are in tuning.ts.
 */

export interface TyreSpec {
  /** Wheelbase (m), and how easily it turns: the radius of gyration squared, as a share of a quarter of the wheelbase squared. */
  wheelbase: number;
  turnInertia: number;
  /** Most the front wheels turn (rad). */
  lock: number;
  /** Share of the grip full lock asks for: at a crawl, and at `topSpeed`. */
  lockSlow: number;
  lockFast: number;
  topSpeed: number;
  /** Slip angle where each end grips best (rad). */
  peakFront: number;
  peakRear: number;
  /** Extra grip at the back over the front, so it runs a little wide rather than round. */
  rearBias: number;
  /** Weight moved between the axles for each m/s² of slowing or pushing (share of the car). */
  transfer: number;
  /** Anti-lock brakes hold the tyres at this share of their peak, and the back at this share of the front's. */
  abs: number;
  absRear: number;
  /** Grip along the car as a share of its sideways grip: a road tyre stops a bit harder than it turns. */
  along: number;
  /** While you steer, the brakes ease to leave this share of the grip for turning. */
  brakeSteer: number;
  /** Which wheels the engine turns: 0 = back only, 0.5 = all four. */
  driveFront: number;
  /** The most of the driven tyres' grip the engine may use (1 = it can spin them, less = traction control). */
  traction: number;
  /** The same at speed (from about 110 km/h): lower, so it only power slides out of slower bends. */
  tractionFast: number;
  /** How much harder than it corners it can pull away in a straight line (weight squats onto fat tyres). */
  launch: number;
  /** Handbrake: sideways grip left at the back, how much a locked back wheel slows the car (share of its grip), and how long it takes to go and come back (s). */
  handGrip: number;
  handDrag: number;
  handOn: number;
  handOff: number;
  /** The flick a pull of it gives the back, the way you're steering (1/s²). */
  handKick: number;
  /** Handbrake turn: how hard the whole car is pulled round into the corner with it (share of its grip), so it goes where the nose does. */
  handPull: number;
  /** The angle (rad) the flick stops at. */
  handSwing: number;
  /** How fast the front wheels turn (rad/s), how firmly they correct a car that isn't turning as asked, and the most they're turned past their best. */
  rack: number;
  steerHelp: number;
  scrub: number;
  /** In a slide: how much the throttle loosens the back, and how the swing is calmed (1/s). */
  slideGas: number;
  calm: number;
  /** Past this angle (rad) it's helped back, this hard (1/s²). Push on regardless and it still spins. */
  softLimit: number;
  softHelp: number;
  /** Held in line when you haven't asked for a slide: for turning more than the wheel asks (1/s), and for sliding (1/s²). */
  stability: number;
  hold: number;
  /** Braking in a slide: the share of the grip that slows it, and how firmly the nose comes round to the way it's going (1/s²). */
  skidGrip: number;
  skidAlign: number;
}

export interface TyreInput {
  /** The wheel, −1 (left) … 1. */
  steer: number;
  /** Slowing asked for by the footbrake, and the push from the engine (m/s² of the whole car, both ≥ 0). */
  brake: number;
  drive: number;
  /** 0…1. */
  gas: number;
  handbrake: number;
  /** Grip now (m/s²), and what the road's lean adds towards the right. */
  grip: number;
  bank: number;
}

/** How a car is moving, and what its tyres are doing. */
export class TyreState {
  /** Along the car, and to its right (m/s); turning (rad/s, + clockwise). */
  u = 0;
  v = 0;
  r = 0;
  /** Angle of the front wheels (rad, + right). */
  angle = 0;
  /** How far the back wheels are held by the handbrake, 0…1 (smooth on, smooth off). */
  held = 0;
  /** Slip angles (rad), and slip along the road: 0 rolling … 1 locked (+ spinning). */
  slipFront = 0;
  slipRear = 0;
  lockFront = 0;
  lockRear = 0;
  spinRear = 0;
  /** How hard each end is sliding, for marks, smoke and noise: 0 gripping … 1. */
  slideFront = 0;
  slideRear = 0;
  /** The car's angle to the way it's going (rad, + = nose to the right of it). */
  slide = 0;
  /** You're sliding it on purpose: the handbrake, or your foot hard down in a tight turn. */
  sideways = false;

  still(): void {
    this.sideways = false;
    this.zero();
  }

  private zero(): void {
    this.u = this.v = this.r = this.angle = this.held = this.slipFront = this.slipRear = 0;
    this.lockFront = this.lockRear = this.spinRear = this.slideFront = this.slideRear = this.slide = 0;
  }
}

const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

/** Sideways grip for a slip of `x` peaks: 1 at the peak, easing to about 0.8 when fully sideways. */
const curve = (x: number): number => Math.sin(1.4 * Math.atan(2.08 * x));

/** Slip along the road for a share `f` of peak grip used: a tenth or so at the peak. */
const alongSlip = (f: number): number => 0.12 * (1 - Math.sqrt(Math.max(0, 1 - f * f)));

/** The slip (in peaks) that gives a share `f` of the most: the curve, backwards. */
const slipFor = (f: number): number => Math.tan(Math.asin(f) / 1.4) / 2.08;
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** One fixed step. `more` (m/s²) is everything else along the car: air, rolling, hills. */
export function tyreStep(c: TyreSpec, s: TyreState, p: TyreInput, dt: number, more = 0): void {
  const half = c.wheelbase / 2;
  const speed = Math.hypot(s.u, s.v);
  const way = Math.max(3, Math.abs(s.u));

  // The handbrake takes the back wheels' grip away, and gives it back, over a moment.
  const pulled = clamp(p.handbrake, 0, 1);
  s.held += clamp(pulled - s.held, -dt / c.handOff, dt / c.handOn);

  // Where the front wheels point. The wheel asks for a share of the grip, so it
  // means the same at any speed; they're turned to what that needs, corrected by
  // how the car's really turning, and never past where they'd only scrub (which,
  // in a slide, is opposite lock).
  s.slide = speed > 2 && s.u > 0 ? -Math.atan2(s.v, s.u) : 0;
  const angled = Math.abs(s.slide);
  const share = c.lockSlow + (c.lockFast - c.lockSlow) * Math.min(1, Math.abs(s.u) / c.topSpeed);
  const tight = Math.tan(c.lock) / c.wheelbase;
  const sharp = clamp((p.steer * share * p.grip) / Math.max(9, s.u * s.u), -tight, tight);
  const goal = sharp * s.u;
  let wanted = Math.atan(c.wheelbase * sharp);
  if (s.u > 5) {
    const flow = Math.atan2(s.v + half * s.r, way);
    wanted += slipFor(clamp((sharp * s.u * s.u) / p.grip, -0.985, 0.985)) * (c.peakFront - c.peakRear) + (goal - s.r) * c.steerHelp;
    wanted = clamp(wanted, flow - c.peakFront * c.scrub, flow + c.peakFront * c.scrub);
  }
  s.angle += clamp(clamp(wanted, -c.lock, c.lock) - s.angle, -c.rack * dt, c.rack * dt);
  const into = s.slide === 0 ? Math.abs(p.steer) : clamp(p.steer * Math.sign(s.slide), 0, 1);
  if (speed > 6 && (s.held > 0.2 || (angled > 0.2 && p.gas > 0.6 && into > 0.5))) s.sideways = true;
  else if (s.held < 0.05) {
    // It's over when it's straight again; sooner if you've stopped steering into it.
    const done = into < 0.2 && p.gas < 0.9;
    if ((angled < (done ? 0.2 : 0.07) && Math.abs(s.r - goal) < (done ? 0.9 : 0.25)) || speed < 5) s.sideways = false;
  }
  const loose = s.sideways ? clamp((angled - 0.09) / 0.12, 0, 1) : 0;

  if (s.u < 0 ? Math.abs(s.v) < 3 : s.u < 5 && Math.abs(s.v) < 1.6) {
    crawl(c, s, p, dt, more);
    return;
  }

  // Weight on each end: thrown forward by the brakes, back by the engine.
  const slow = p.brake > 0 ? Math.min(p.brake, p.grip * c.along * c.abs) : 0;
  const shift = clamp((slow - p.drive * 0.8) * c.transfer, -0.14, 0.2);
  const front = p.grip * (0.5 + shift);
  const back = p.grip * (0.5 - shift) * c.rearBias;

  // Brakes: as hard as asked, never past the peak, and eased to leave grip for the turn.
  const turning = Math.min(1, Math.abs(p.steer)) * c.brakeSteer;
  const most = c.abs * Math.sqrt(1 - turning * turning);
  let useF = 0;
  let useR = 0;
  if (slow > 0) {
    const use = Math.min(most, slow / (p.grip * c.along));
    useF = use;
    useR = use * c.absRear;
  }
  // The engine, at the wheels it turns.
  const pushF = p.drive * c.driveFront;
  const pushR = p.drive * (1 - c.driveFront) * (1 - 0.8 * s.held);
  // (Traction control lets go only when you're hard into the turn, so a power slide is something you ask for.)
  const grown = c.traction + (c.tractionFast - c.traction) * clamp((speed - 16) / 15, 0, 1);
  const calmed = Math.min(grown, 0.68);
  const spare = s.sideways ? grown + (1 - grown) * loose * into : calmed + (grown - calmed) * smooth(0.6, 0.95, into) * p.gas;
  const front1 = front * c.launch;
  const back1 = back * c.launch;
  const gotF = Math.min(pushF, front1 * 0.85);
  const gotR = Math.min(pushR, back1 * spare);
  s.spinRear = clamp((pushR - gotR) / Math.max(1, back1), 0, 1);

  // Slip angles, and sideways force from what's left of each end's budget.
  s.slipFront = s.angle - Math.atan2(s.v + half * s.r, way);
  s.slipRear = -Math.atan2(s.v - half * s.r, way);
  const fF = Math.max(useF, gotF / front1);
  const fR = Math.max(useR, gotR / back1);
  const leftF = Math.sqrt(Math.max(0.12, 1 - fF * fF));
  let leftR = Math.sqrt(Math.max(0.12, 1 - fR * fR));
  // Sliding on the throttle: the back stays loose for as long as you keep pushing.
  leftR *= 1 - c.slideGas * p.gas * loose * Math.min(1, into * 2);
  leftR *= 1 - (1 - c.handGrip) * s.held;
  const sideF = leftF * front * curve(s.slipFront / c.peakFront);
  const sideR = leftR * back * curve(s.slipRear / c.peakRear);
  const lean = 1 + clamp((p.bank * Math.sign(sideF + sideR)) / p.grip, -0.3, 0.35);

  const cos = Math.cos(s.angle);
  const sin = Math.sin(s.angle);
  // A locked back wheel drags against the way it's sliding, not just backwards.
  const drag = s.held * c.handDrag * back;
  const vr = s.v - half * s.r;
  const vm = Math.max(1, Math.hypot(s.u, vr));
  let along = gotF * cos + gotR - (useF * front * cos + useR * back) * c.along - (drag * s.u) / vm - sideF * lean * sin;
  let acrossF = sideF * lean * cos + (gotF - useF * front) * sin;
  let acrossR = sideR * lean - (drag * vr * 0.35) / vm;

  // Braking while it's sliding: every tyre scrubs against the way it's really
  // moving, so the whole slide slows down, sideways as much as forwards.
  const off = speed > 2 ? Math.atan2(Math.abs(s.v), Math.abs(s.u)) : 0;
  const skid = slow > 0 ? smooth(0.1, 0.36, off) * Math.min(1, slow / (p.grip * 0.6)) : 0;
  if (skid > 0) {
    const vf = s.v + half * s.r;
    const f = (p.grip * 0.5 * c.skidGrip) / Math.max(1, Math.hypot(s.u, vf));
    const r = (p.grip * 0.5 * c.skidGrip) / vm;
    along += (-(f + r) * s.u - along) * skid;
    acrossF += (-f * vf - acrossF) * skid;
    acrossR += (-r * vr - acrossR) * skid;
  }
  along += more;
  // A handbrake turn bends the way it's going, not just the way it's pointing.
  // (Square to its travel, so it turns the car without speeding it up.)
  const pull = s.sideways && s.slide * p.steer >= 0 ? (p.steer * s.held * c.handPull * p.grip * clamp((speed - 4) / 6, 0, 1) * smooth(0, 0.3, angled) * (1 - skid)) / Math.max(1, speed) : 0;
  along -= pull * s.v;
  const across = acrossF + acrossR + pull * s.u;

  // Turning: the front pulls the nose round, the back pulls it straight.
  const inertia = half * half * c.turnInertia;
  let twist = (half * (acrossF - acrossR)) / inertia;
  const path = across / Math.max(6, speed);
  if (s.sideways) {
    twist += p.steer * s.held * c.handKick * clamp((speed - 5) / 6, 0, 1) * clamp((c.handSwing - s.slide * Math.sign(p.steer)) / 0.3, 0, 1);
    twist -= (s.r - path) * c.calm * (0.25 + 0.75 * loose) * (1 - skid);
    // Helped back, a little, from too big an angle: as big as the wheel and the throttle ask for.
    const enough = c.softLimit * (0.3 + 0.7 * into) * (0.55 + 0.45 * Math.max(p.gas, s.held));
    const over = angled - enough;
    if (over > 0) twist -= Math.sign(s.slide) * Math.min(1, over * 3) * c.softHelp * (1 - 0.2 * s.held) * (1 - skid);
  } else {
    // Not asked for: held to the turn the wheel asks for, and pulled back into line.
    const extra = s.r - clamp(s.r, Math.min(0, goal) - 0.06, Math.max(0, goal) + 0.06);
    if (angled < 0.05 || s.r * s.slide > 0) twist -= (extra * c.stability + (s.r - path) * c.calm * 0.4) * (1 - skid);
    const out = angled - 0.09;
    if (out > 0) twist -= Math.sign(s.slide) * Math.min(1, out * 8) * c.hold * (1 - skid);
  }
  // On the brakes the nose comes round to the way it's going, steadily: it never swings past.
  if (skid > 0) twist -= (s.slide * c.skidAlign * (1 - 0.25 * into) + (s.r - path) * 2.2 * Math.sqrt(c.skidAlign)) * skid;

  // The same motion seen from a car that has turned a little.
  const u = s.u + (along + s.r * s.v) * dt;
  const v = s.v + (across - s.r * s.u) * dt;
  s.u = slow > 0 && s.u > 0 && u < 0 ? 0 : u;
  s.v = v;
  s.r = clamp(s.r + twist * dt, -4.2, 4.2);

  s.lockFront = Math.max(alongSlip(fF), skid);
  s.lockRear = Math.max(alongSlip(fR), s.held, skid);
  const moving = clamp((speed - 3) / 6, 0, 1);
  s.slideFront = moving * Math.max(clamp((Math.abs(s.slipFront) - c.peakFront * 1.9) / 0.3, 0, 1), skid * 0.8);
  s.slideRear = Math.max(moving * clamp((Math.abs(s.slipRear) - c.peakRear * 1.7) / 0.32, 0, 1), moving * s.held * 0.85, moving * skid * 0.8, s.spinRear * p.gas);
}

/** At walking pace, and backwards: it goes where the front wheels point. */
function crawl(c: TyreSpec, s: TyreState, p: TyreInput, dt: number, more: number): void {
  const had = s.u;
  const slow = Math.min(p.brake, p.grip * c.along * c.abs) + s.held * c.handDrag * p.grip;
  let u = s.u + (Math.min(p.drive, p.grip * 0.62 * c.launch) + more) * dt;
  if (slow > 0) u = Math.abs(u) <= slow * dt ? 0 : u - Math.sign(u) * slow * dt;
  s.u = u;
  const r = (u * Math.tan(s.angle)) / c.wheelbase;
  s.r += (r - s.r) * Math.min(1, 14 * dt);
  // Settles to rolling: the middle of the car swings wide of the back wheels.
  const v = (s.r * c.wheelbase) / 2;
  const off = v - s.v;
  s.v += clamp(off, -p.grip * dt, p.grip * dt);
  s.slipFront = s.slipRear = s.lockFront = 0;
  s.lockRear = s.held;
  s.slideFront = 0;
  s.spinRear = clamp(p.drive / Math.max(1, p.grip) - 0.55, 0, 1);
  s.slideRear = Math.max(s.spinRear * p.gas, Math.abs(had) > 2 ? s.held * 0.4 : 0);
}
