/**
 * RACE TO LIVE: every number worth tuning, in one place.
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
  brake: 13,
  brakeAtSpeed: 0.075,
  /** Share of the turn given up under full brakes, so the back never steps out. */
  brakeCalm: 0.06,

  // Steering
  /** Wheel speed on the keyboard, turning in and letting go (full locks a second). A stick is followed at `stickRate`. */
  keyTurnIn: 11,
  keyReturn: 16,
  stickRate: 34,
  /** Stick feel: 1 = straight line, more = finer near the middle. */
  stickCurve: 1.35,
  /** How fast the car takes up the turn asked for (1/s): higher = sharper. */
  turnIn: 17,
  /** Tightest circle at a crawl (m radius). */
  tightest: 5.2,
  /** Share of the tyres' grip full lock uses: at low speed, and at top speed (calmer). */
  lockSlow: 1.04,
  lockFast: 0.8,

  // Grip
  /** Cornering grip (m/s²), and the extra for speed (downforce, per m/s). */
  grip: 16,
  downforce: 0.09,
  /** How quickly a small slide is caught (1/s). */
  settle: 13,
  /** Speed scrubbed off while the tyres slide (m/s² at a full sideways slide). */
  scrub: 12,

  // Drifting: handbrake while turning
  driftFrom: 13,
  /** Slide angle it settles at with the wheel straight, and how much steering adds or takes away (rad). */
  driftAngle: 0.4,
  driftSteer: 0.22,
  /** Grip while drifting, as a share, and speed lost (m/s²). */
  driftGrip: 0.98,
  driftScrub: 2.2,
  /** Pulled back straight below this angle; a held drift gives a kick of speed on the way out (m/s, for each second held, and the most). */
  driftEnds: 0.13,
  driftKick: 1.1,
  driftKickMost: 2.2,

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

  // The body on its springs (looks only)
  roll: 0.0056,
  squat: 0.0042,
  dive: 0.0044,
  spring: 62,
  damp: 8.6,
  kerbShake: 0.018,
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
  fovFast: 80,
  /** Shake at top speed (m). */
  shake: 0.016,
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
  easy: { label: 'Easy', name: 'SICK NOTE', corner: 0.4, brake: 0.4, gas: 0.5, react: 0.42, wander: 0.05, mistakes: 1.4, help: 0.05, defends: false },
  medium: { label: 'Medium', name: 'BAD NEWS', corner: 0.55, brake: 0.52, gas: 0.68, react: 0.28, wander: 0.035, mistakes: 0.8, help: 0.035, defends: true },
  hard: { label: 'Hard', name: 'WIDOWMAKER', corner: 0.71, brake: 0.68, gas: 0.86, react: 0.16, wander: 0.018, mistakes: 0.4, help: 0.02, defends: true },
  expert: { label: 'Expert', name: 'LAST RITES', corner: 0.87, brake: 0.84, gas: 1, react: 0.08, wander: 0.007, mistakes: 0.1, help: 0, defends: true },
};
