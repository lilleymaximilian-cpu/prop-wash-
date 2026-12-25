/** Race to Live: every number worth tuning, in one place. Speeds in m/s, distances in m, times in s. */
export const RACE = {
  laps: 3,
  /** Checkpoints round the lap, the start line included. */
  checkpoints: 16,
  /** Seconds of 3-2-1 before GO. */
  countdown: 3,
  /** How long the grid is shown before the countdown starts. */
  gridSec: 2.2,
  /** Physics steps a second, whatever the frame rate. */
  hz: 120,
  /** Grid: how far the first car stands behind the line, between rows, and either side of the middle. */
  grid: { first: 9, row: 11, side: 2.7 },
  car: {
    top: 58,
    accel: 10.8,
    brake: 14,
    reverseTop: 9,
    reverseAccel: 6,
    /** Sideways grip (m/s²) with the tyres rolling, and with the handbrake on. */
    grip: 11,
    driftGrip: 4.8,
    /** Tightest turn at walking pace (m radius). */
    turnRadius: 6.5,
    /** How fast the car takes up the turn it's asked for (1/s). */
    turnIn: 9,
    /** How strongly it straightens towards the way it's really going when it slides (1/s). */
    selfStraighten: 1.7,
    /** Steering wheel speed: turning in, and letting go (full locks a second). */
    steerRate: 4.6,
    steerReturn: 7,
    rolling: 0.35,
    drag: 0.00055,
    /** Two circles make its rounded body: how far from the middle, and how big. */
    circleAt: 1.3,
    circleR: 1.02,
  },
  wall: {
    /** Bounce off, as a share of the speed going in. */
    bounce: 0.06,
    /** Speed lost along the wall for each m/s going into it, and the most one hit may take. */
    bite: 0.005,
    maxBite: 0.2,
    /** Slowing while scraping (m/s²). */
    scrape: 1.6,
    /** How quickly the car is turned to run along the wall (1/s). */
    align: 5.5,
  },
  contact: {
    bounce: 0.18,
    /** The most one bump may change a car's speed (m/s) and its turning (rad/s). */
    maxPush: 4.5,
    maxSpin: 0.5,
    /** Two cars that overlap ease apart no faster than this (m/s). */
    separate: 5,
  },
  reset: { ghostSec: 2.6, rollSpeed: 9, stuckSec: 3.2 },
  /** Going the wrong way for this long brings up the warning. */
  wrongWaySec: 0.9,
  camera: { back: 6.9, up: 2.55, follow: 9, fov: 58, fovFast: 70 },
  net: {
    hz: 20,
    /** Longest a rival's car is carried on past its last message. */
    predict: 0.3,
    /** No word for this long: it can't be bumped into; for this long: it's out. */
    quiet: 0.6,
    lost: 12,
    /** The countdown waits this long at most for everyone's track to load. */
    readySec: 12,
    /** After the first car's home, the others have this long. */
    finishSec: 60,
  },
} as const;

export type RaceDifficulty = 'easy' | 'medium' | 'hard' | 'expert';
export const RACE_LEVELS: RaceDifficulty[] = ['easy', 'medium', 'hard', 'expert'];

/** What sets one computer driver apart from another. They all drive the same car as you. */
export interface DriverSkill {
  label: string;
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
  easy: { label: 'Easy', corner: 0.5, brake: 0.4, gas: 0.58, react: 0.42, wander: 0.06, mistakes: 1.6, help: 0.04, defends: false },
  medium: { label: 'Medium', corner: 0.62, brake: 0.52, gas: 0.72, react: 0.28, wander: 0.04, mistakes: 0.9, help: 0.03, defends: true },
  hard: { label: 'Hard', corner: 0.76, brake: 0.66, gas: 0.88, react: 0.16, wander: 0.02, mistakes: 0.45, help: 0.02, defends: true },
  expert: { label: 'Expert', corner: 0.9, brake: 0.82, gas: 1, react: 0.08, wander: 0.008, mistakes: 0.12, help: 0, defends: true },
};
