/**
 * DRIVING: every number behind how the cars you drive grip, stop, turn and slide.
 *
 * How it works is in tyres.ts. Distances in m, speeds m/s, times s, angles in
 * radians (0.1 is about 6 degrees). `BASE` is a good road car; each kind of
 * vehicle changes only what makes it itself, and the race car is laid on top
 * of the supercar at the bottom. Top speed, engine push and paint names are
 * in config.ts (`cars`), the race's engine and gearbox in race/config.ts.
 */
import type { TyreSpec } from './tyres';

const BASE: TyreSpec = {
  // The body
  wheelbase: 2.7,
  /** Higher: lazier to turn and slower to stop turning. */
  turnInertia: 1.05,
  /** Weight thrown on to the front for each m/s² of braking. Higher: turns in harder on the brakes. */
  transfer: 0.0085,

  // Steering
  lock: 0.66,
  /** How much of the grip full lock uses, slow and flat out. Lower at speed: calmer. */
  lockSlow: 1,
  lockFast: 0.85,
  topSpeed: 60,

  // Tyres
  /** Where they grip best: about 6 degrees. */
  peakFront: 0.1,
  peakRear: 0.11,
  /** Over 1: the front lets go before the back. */
  rearBias: 1.05,

  // Brakes
  /** Anti-lock: the share of the tyres' best they're held at. (A locked wheel would do about 0.75, and not steer.) */
  abs: 0.96,
  absRear: 0.9,
  along: 1.2,
  /** Grip kept back for turning when you steer on the brakes. */
  brakeSteer: 0.84,
  /** Holds the back end in line on the brakes. */
  stability: 9,

  // Engine
  driveFront: 0,
  /** 1: it can light up its tyres. Lower: traction control. */
  traction: 0.72,
  tractionFast: 0.6,
  launch: 1.55,

  // Handbrake
  /** Sideways grip left at the back with it full on. */
  handGrip: 0.3,
  handDrag: 0.34,
  /** Seconds for the back to let go, and to come back. */
  handOn: 0.14,
  handOff: 0.45,

  // Drifting
  /** How much the throttle keeps the back loose. */
  slideGas: 0.34,
  /** Share of the counter-steering done for you. */
  counterSteer: 1.06,
  /** Higher: swings more slowly, easier to catch. */
  calm: 2.6,
  /** Angle past which you get help back (0.7 is 40 degrees). */
  softLimit: 0.66,
  softHelp: 11,
};

const kind = (over: Partial<TyreSpec>): TyreSpec => ({ ...BASE, ...over });

/** Each kind of vehicle (its `kind` in config.ts `cars`). */
export const TYRES: Record<string, TyreSpec> = {
  car: kind({ driveFront: 1, topSpeed: 50, slideGas: 0.12, traction: 0.8 }),
  supercar: kind({ topSpeed: 72, turnInertia: 0.95, traction: 0.9, transfer: 0.0075 }),
  /** Tuned for chasing: planted, quick on the brakes. */
  police: kind({ topSpeed: 58, rearBias: 1.08, traction: 0.78 }),
  armedCar: kind({ driveFront: 0.4, topSpeed: 54, turnInertia: 1.12, rearBias: 1.08, traction: 0.8, peakFront: 0.11, peakRear: 0.12 }),
  policeTruck: kind({ driveFront: 0.5, topSpeed: 36, turnInertia: 1.28, rearBias: 1.15, handGrip: 0.55, peakFront: 0.13, peakRear: 0.14 }),
  jeep: kind({ driveFront: 0.5, topSpeed: 40, turnInertia: 1.15, peakFront: 0.12, peakRear: 0.13 }),
  offroader: kind({ driveFront: 0.4, topSpeed: 44, turnInertia: 1.15, peakFront: 0.12, peakRear: 0.13 }),
  technical: kind({ topSpeed: 38, turnInertia: 1.2, peakFront: 0.12, peakRear: 0.13 }),
  mrap: kind({ driveFront: 0.5, topSpeed: 30, turnInertia: 1.3, rearBias: 1.15, handGrip: 0.55, peakFront: 0.13, peakRear: 0.14 }),
  bus: kind({ topSpeed: 21, turnInertia: 1.4, rearBias: 1.3, handGrip: 0.8, lock: 0.7 }),
  tank: kind({ driveFront: 0.5, topSpeed: 19, turnInertia: 1, rearBias: 1.2, handGrip: 0.6, lock: 0.77 }),
};

/** The race car: the supercar, sharper, on slicks. */
export const RACE_TYRES: TyreSpec = {
  ...TYRES.supercar!,
  wheelbase: 2.8,
  topSpeed: 74,
  turnInertia: 0.8,
  lock: 0.72,
  lockSlow: 1.04,
  lockFast: 0.86,
  peakFront: 0.085,
  peakRear: 0.1,
  abs: 0.98,
  along: 1.03,
  launch: 1.45,
  traction: 0.96,
  tractionFast: 0.66,
  handGrip: 0.26,
  handDrag: 0.26,
  slideGas: 0.38,
};

/** Skid marks: how hard a wheel has to be sliding (0…1) before it leaves any, and how dark they get. */
/** How long (s) they last. */
export const MARKS = { from: 0.14, faint: 0.12, dark: 0.75, lasts: 75 } as const;
