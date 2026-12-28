/**
 * RACE FOR SLIPS: every number worth tuning, in one place.
 *
 * Speeds are in m/s (×3.6 = km/h), distances in m, times in s, angles in
 * degrees where the name says so. Nothing here touches how cars drive in the
 * rest of the game.
 */

// ---------------------------------------------------------------------------
// HANDLING: how the race car drives (yours and the computer's alike)
// ---------------------------------------------------------------------------
export const HANDLING = {
  // Engine
  /** Top speed on the flat. */
  top: 74,
  /**
   * A real gearbox: each gear pushes by the engine's power over its top speed (GEARS below), so it
   * shoves hard in second and has to work for it in fifth. `power` is watts per kilo of car;
   * `launch` the most the back tyres can put down from rest (m/s²).
   */
  power: 400,
  launch: 10.6,
  /** The foot's travel: how fast the throttle and brakes build and let go (full pedals a second). */
  gasOn: 6.5,
  gasOff: 11,
  biteOn: 8,
  biteOff: 13,
  /** Changing up: how long (s), and the share of the push that's left while it does. */
  shiftSec: 0.17,
  shiftPush: 0.15,
  /** Lifting off, the engine holds it back: this much at full revs (m/s²). */
  engineBrake: 2,
  reverseTop: 10,
  reversePush: 9,
  /** Slowing on its own: rolling, and air (× speed²). */
  rolling: 0.5,
  air: 0.0007,
  /** Hills: share of gravity you feel along the road. */
  hills: 0.7,

  // Brakes
  /** Full brakes (m/s²), and how much more they bite at speed (per m/s). */
  brake: 14.2,
  brakeAtSpeed: 0.075,

  // Steering: how fast the wheel follows your thumb or a key (full locks a second), at a crawl and flat out
  stickRate: 13,
  stickRateFast: 8,
  keyTurnIn: 6.5,
  keyTurnInFast: 3.6,
  keyReturn: 9,
  /** Stick feel: 1 = straight line, more = finer near the middle. */
  stickCurve: 1.3,

  // Grip: what CHASSIS' tyres come to, as one number for the computer's drivers
  /** Cornering (m/s²), and the extra from the air at speed (× speed²). */
  grip: 15.9,
  downforce: 0.0017,

  // Drifting
  /** Past this angle it counts as a drift, and it's over below the other (rad). */
  driftFrom: 0.2,
  driftEnds: 0.09,
  /** Coming out of one held on the throttle: seconds of extra push for each second held, and the most. */
  driftKick: 0.35,
  driftKickMost: 0.8,

  // Launch: revs when the lights go green (0 idle … 1 red line)
  revsUp: 0.95,
  revsDown: 1.25,
  perfectFrom: 0.62,
  perfectTo: 0.84,
  /** Extra push, for how long. Over the top: wheelspin, with this share of the push, for how long. */
  perfectPush: 1.25,
  perfectSec: 1.5,
  spinPush: 0.42,
  spinSec: 1.25,

  // Slipstream: tucked in behind another car
  towFrom: 26,
  towWide: 1.7,
  towPush: 0.16,

  /** A kerb's ridges (m). */
  kerbHeight: 0.014,
} as const;

/**
 * The chassis (how it works: chassis.ts). A GT race car: low, stiff, its
 * springs working at about 3 beats a second where a road car's do 1.5.
 * Angles in radians (0.1 is about 6 degrees), everything per kilogram of car.
 */
export const CHASSIS = {
  /** Smaller steps in each step of the game: 3 makes 360 a second. */
  sub: 3,

  // Shape: middle to each axle and to the wheels, height of the weight, and of the point it leans about (m)
  front: 1.46,
  back: 1.34,
  halfTrack: 0.85,
  height: 0.43,
  rollCentre: 0.07,
  /** How lazily it turns, pitches and leans (m²). */
  turnInertia: 1.9,
  pitchInertia: 1.55,
  rollInertia: 0.24,

  // Suspension
  springFront: 66,
  springRear: 72,
  /** Dampers, squashing and stretching. */
  bump: 5.4,
  rebound: 7,
  /** Anti-roll bars. More at the front: safer. More at the back: sharper. */
  barFront: 30,
  barRear: 16,
  /** Share of the dive and squat taken by the suspension's arms. */
  antiDive: 0.12,
  /** Room before the bump stops (m), and how hard they are. */
  travel: 0.04,
  stops: 420,
  /** How quickly a tyre feels a change in the road (1/s), and how light a wheel can get (share of its load at rest). */
  tyreFeel: 60,
  least: 0.06,
  /** Share of the lift over crests and squash in dips that reaches the car. */
  crest: 0.55,

  // Tyres: slicks
  /** Grip for each unit of load, what the back pair have over the front, and how much an overloaded tyre loses. */
  grip: 1.63,
  rearGrip: 1.08,
  loadLoss: 0.09,
  /** Slip angle where each end grips best. */
  peakFront: 0.105,
  peakRear: 0.095,
  /** Air pressing it on to the road (× speed²). */
  air: 0.0011,

  // Steering
  /** The most the front wheels turn, how fast the rack moves (rad/s), and the tightest circle (1/m). */
  lock: 0.62,
  rack: 5.5,
  tightest: 0.2,
  /** Share of all the grip that full stick asks for. */
  useAll: 0.97,
  /** The front tyres are never turned past this much of their best. */
  scrub: 1.2,
  /** How firmly the steering corrects a car that isn't turning as asked. */
  steerHelp: 0.09,

  // Brakes
  abs: 0.97,
  brakeRear: 0.82,
  /** Grip the brakes hand back at full steering. */
  brakeTurn: 0.86,
  /** Braking in a slide: from this angle, fully by this one (rad), the brakes work against the way it's really going, with this share of the grip, and the nose comes round to it this firmly (1/s²). */
  skidFrom: 0.13,
  skidFull: 0.38,
  skidGrip: 0.94,
  skidAlign: 26,

  // Driver aids
  traction: 0.95,
  /** Pulls it back into line: for turning too fast, and for an angle past `stabilityFrom`. */
  stability: 5,
  stabilityFrom: 0.07,
  stabilityPull: 12,
  calm: 1.1,

  // Handbrake, and the slide it starts
  handGrip: 0.26,
  handDrag: 0.32,
  /** The flick round (1/s²), the angle it takes you to (rad), and how hard the car is pulled into the corner with it (share of its grip). */
  handKick: 6,
  handSwing: 0.6,
  handPull: 0.95,
  handOn: 0.09,
  handOff: 0.4,
  slideGas: 0.4,
  slideCalm: 2.6,
  slideMost: 0.62,
  slideHelp: 11,
  slideEnds: 0.1,
} as const;

/** The top speed of each gear (m/s). Long ones: you hear every gear wind all the way out. */
export const GEARS = [19.5, 37, 53.5, 68, 80] as const;

// ---------------------------------------------------------------------------
// WALLS: what a barrier costs
// ---------------------------------------------------------------------------
export const WALLS = {
  /** Share of your speed lost, by the angle you hit at (degrees): straight lines between these. */
  loss: [
    [0, 0.05],
    [8, 0.12],
    [15, 0.17],
    [20, 0.35],
    [30, 0.43],
    [45, 0.54],
    [55, 0.72],
    [70, 0.76],
    [90, 0.81],
  ],
  /** Below this speed hits cost less, in proportion. */
  fullFrom: 12,
  /** The way off the wall, as a share of the way in (angle), and at least this (degrees). */
  bounce: 0.55,
  bounceLeast: 3,
  /** Engine cut after a medium hit, and a heavy one. */
  cutMedium: 0.45,
  cutHeavy: 0.9,
  /** Grinding along it (m/s²), and more with speed (per m/s): stronger than the engine, always. */
  scrape: 19,
  scrapeSpeed: 0.3,
  /** Each touch makes the next worse (share of the loss added), fading over this long. */
  addsUp: 0.35,
  forget: 5,
  /** A new hit counts as one this long after the last touch. */
  apart: 0.12,
} as const;

// ---------------------------------------------------------------------------
// CARS TOUCHING
// ---------------------------------------------------------------------------
export const CONTACT = {
  bounce: 0.22,
  /** The most one bump may change a car's speed (m/s) and turning (rad/s). */
  maxPush: 6,
  maxSpin: 0.55,
  /** Running into the back of someone: you lose this much more than they gain, and your engine cuts for this long. */
  rearLoss: 1.35,
  rearCut: 0.35,
  /** Overlapping cars ease apart no faster than this (m/s). */
  separate: 6,
} as const;

// ---------------------------------------------------------------------------
// CAMERA AND EFFECTS
// ---------------------------------------------------------------------------
export const VIEW = {
  back: 5.7,
  up: 2.05,
  /** How quickly it swings round after the car (1/s). */
  follow: 10.5,
  /** Widens with speed. */
  fov: 60,
  fovFast: 75,
  /** Shake at top speed (m). */
  shake: 0.009,
  /** Streaks of air start at this share of top speed. */
  streaks: 0.62,
} as const;

// ---------------------------------------------------------------------------
// THE RACE
// ---------------------------------------------------------------------------
export const RACE = {
  laps: 3,
  /** Checkpoints round the lap, the start line included. */
  checkpoints: 16,
  /** The film before the start, and the 3-2-1 (the near silence before GO is part of its last second). */
  introSec: 10.5,
  countdown: 3.6,
  /** Seconds between the numbers (three beats of the music). */
  beat: 180 / 172,
  /** A rematch goes straight to the grid: this long before the countdown. */
  quickSec: 1.1,
  /** Physics steps a second, whatever the frame rate. */
  hz: 120,
  /** Grid: how far the first car stands behind the line, between cars, and either side of the middle. */
  grid: { first: 7, row: 7, side: 3.1 },
  /** Two circles make a car's rounded body: how far from the middle, and how big. */
  body: { at: 1.3, r: 1.02 },
  reset: { ghostSec: 2.2, rollSpeed: 16, stuckSec: 2.6 },
  /** Going the wrong way for this long brings up the warning. */
  wrongWaySec: 0.9,
  /** The finish in slow motion: how slow, how long (real seconds; on your own only). */
  slow: 0.22,
  slowSec: 1.5,
  net: {
    hz: 25,
    /** Longest a rival's car is carried on past its last message. */
    predict: 0.35,
    /** No word for this long: it can't be bumped into; for this long: it's out. */
    quiet: 0.6,
    lost: 12,
    /** The start waits this long at most for everyone's track to load. */
    readySec: 12,
    /** After the first car's home, the others have this long. */
    finishSec: 60,
  },
} as const;

// ---------------------------------------------------------------------------
// THE COMPUTER'S DRIVERS
// ---------------------------------------------------------------------------
export type RaceDifficulty = 'easy' | 'medium' | 'hard' | 'expert';
export const RACE_LEVELS: RaceDifficulty[] = ['easy', 'medium', 'hard', 'expert'];

/** What sets one computer driver apart from another. They all drive the same car as you. */
export interface DriverSkill {
  label: string;
  /** What's on its driver card. */
  name: string;
  /** Share of the tyres' grip it dares use in a corner. */
  corner: number;
  /** Share of the brakes it counts on: lower brakes earlier. */
  brake: number;
  /** Share of full throttle it uses on the straights. */
  gas: number;
  /** Delay before it answers what's in front of it (s). */
  react: number;
  /** How far its pace wanders from lap to lap (share). */
  wander: number;
  /** Mistakes a minute: a corner taken too fast or too wide. */
  mistakes: number;
  /** The most its pace is nudged to keep the race close (share); 0 for none. */
  help: number;
  /** Moves over to cover its place. */
  defends: boolean;
}

export const SKILLS: Record<RaceDifficulty, DriverSkill> = {
  easy: { label: 'Easy', name: 'SICK NOTE', corner: 0.42, brake: 0.42, gas: 0.5, react: 0.42, wander: 0.05, mistakes: 1.4, help: 0.05, defends: false },
  medium: { label: 'Medium', name: 'BAD NEWS', corner: 0.59, brake: 0.55, gas: 0.68, react: 0.28, wander: 0.035, mistakes: 0.8, help: 0.035, defends: true },
  hard: { label: 'Hard', name: 'WIDOWMAKER', corner: 0.82, brake: 0.76, gas: 0.86, react: 0.16, wander: 0.018, mistakes: 0.4, help: 0.02, defends: true },
  expert: { label: 'Expert', name: 'LAST RITES', corner: 0.97, brake: 0.93, gas: 1, react: 0.08, wander: 0.007, mistakes: 0.1, help: 0, defends: true },
};
