/**
 * DRIVING: every number behind how the cars you drive grip, stop, turn and slide.
 *
 * How it works is in tyres.ts. Distances in m, speeds m/s, times s, angles in
 * radians (0.1 is about 6 degrees). `BASE` is a good road car; each kind of
 * vehicle changes only what makes it itself, and the race car has
 * its own (race/config.ts). Top speed, engine push and paint names are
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
  /** How fast the front wheels turn, how firmly they correct the car, and how far past their best they go. */
  rack: 6,
  steerHelp: 0.1,
  scrub: 1.2,
  /** Holds it to the turn you asked for, and pulls it out of a slide you didn't. */
  stability: 4,
  hold: 9,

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
  /** Braking in a slide: how much of the grip slows it, and how firmly the nose comes back into line. */
  skidGrip: 0.98,
  skidAlign: 18,

  // Engine
  driveFront: 0,
  /** 1: it can light up its tyres. Lower: traction control. */
  traction: 0.72,
  tractionFast: 0.6,
  launch: 1.55,

  // Handbrake
  /** Sideways grip left at the back with it full on. */
  handGrip: 0.3,
  handDrag: 0.4,
  /** Seconds for the back to let go, and to come back. */
  handOn: 0.07,
  handOff: 0.4,
  /** The flick round, and the angle it takes you to. */
  handKick: 9,
  handSwing: 0.62,
  /** How hard the car is pulled into the corner, not just pointed at it. 0: it slides on wide. */
  handPull: 1.25,

  // Drifting
  /** How much the throttle keeps the back loose. */
  slideGas: 0.34,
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
  /** Tall and front-heavy with nothing in the back: leans, and runs wide before it slides. */
  van: kind({ driveFront: 1, topSpeed: 42, turnInertia: 1.22, rearBias: 1.1, slideGas: 0.12, traction: 0.75, handGrip: 0.42, handPull: 0.9, peakFront: 0.12, peakRear: 0.13 }),
  supercar: kind({ topSpeed: 72, turnInertia: 0.95, traction: 0.9, transfer: 0.0075 }),
  /** Tuned for chasing: planted, quick on the brakes. */
  police: kind({ topSpeed: 58, rearBias: 1.08, traction: 0.78 }),
  armedCar: kind({ driveFront: 0.4, topSpeed: 54, turnInertia: 1.12, rearBias: 1.08, traction: 0.8, peakFront: 0.11, peakRear: 0.12 }),
  policeTruck: kind({ driveFront: 0.5, topSpeed: 36, turnInertia: 1.28, rearBias: 1.15, handGrip: 0.55, handPull: 0.6, peakFront: 0.13, peakRear: 0.14 }),
  jeep: kind({ driveFront: 0.5, topSpeed: 40, turnInertia: 1.15, peakFront: 0.12, peakRear: 0.13 }),
  offroader: kind({ driveFront: 0.4, topSpeed: 44, turnInertia: 1.15, peakFront: 0.12, peakRear: 0.13 }),
  technical: kind({ topSpeed: 38, turnInertia: 1.2, peakFront: 0.12, peakRear: 0.13 }),
  mrap: kind({ driveFront: 0.5, topSpeed: 30, turnInertia: 1.3, rearBias: 1.15, handGrip: 0.55, handPull: 0.6, peakFront: 0.13, peakRear: 0.14 }),
  bus: kind({ topSpeed: 21, turnInertia: 1.4, rearBias: 1.3, handGrip: 0.8, handKick: 0, handPull: 0.3, lock: 0.7 }),
  // The army's others. A roof gun and armour sit high, so the heavy ones roll and run wide; the buggy and the bike are all rear wheels.
  humvee: kind({ driveFront: 0.5, topSpeed: 36, turnInertia: 1.2, peakFront: 0.125, peakRear: 0.135 }),
  humveeBed: kind({ driveFront: 0.5, topSpeed: 38, turnInertia: 1.12, peakFront: 0.12, peakRear: 0.13 }),
  humveeArmour: kind({ driveFront: 0.5, topSpeed: 30, turnInertia: 1.35, rearBias: 1.1, handGrip: 0.6, peakFront: 0.13, peakRear: 0.14 }),
  apc: kind({ driveFront: 0.5, topSpeed: 27, turnInertia: 1.35, rearBias: 1.2, handGrip: 0.65, handPull: 0.5, handKick: 0.5, peakFront: 0.13, peakRear: 0.14 }),
  buggy: kind({ driveFront: 0, topSpeed: 47, turnInertia: 0.9, peakFront: 0.13, peakRear: 0.15 }),
  truck: kind({ topSpeed: 25, turnInertia: 1.4, rearBias: 1.3, handGrip: 0.75, handKick: 0, handPull: 0.35, lock: 0.8 }),
  mlrs: kind({ topSpeed: 24, turnInertia: 1.45, rearBias: 1.3, handGrip: 0.75, handKick: 0, handPull: 0.35, lock: 0.8 }),
  flak: kind({ driveFront: 0.5, topSpeed: 21, turnInertia: 0.95, rearBias: 1.2, handGrip: 0.6, handKick: 1, handPull: 0.3, lock: 0.8 }),
  moto: kind({ driveFront: 0, topSpeed: 52, turnInertia: 0.8, rearBias: 1.15, handGrip: 0.6, peakFront: 0.12, peakRear: 0.14 }),
  dozer: kind({ driveFront: 0.5, topSpeed: 10, turnInertia: 1.1, rearBias: 1.2, handGrip: 0.6, handKick: 1, handPull: 0.3, lock: 0.85 }),
  robot: kind({ driveFront: 0.5, topSpeed: 7, turnInertia: 0.8, rearBias: 1.2, handGrip: 0.7, handKick: 0, handPull: 0.3 }),
  tank: kind({ driveFront: 0.5, topSpeed: 19, turnInertia: 1, rearBias: 1.2, handGrip: 0.6, handKick: 1, handPull: 0.3, lock: 0.77 }),
};

/** Skid marks: how hard a wheel has to be sliding (0…1) before it leaves any, and how dark they get. */
/** How long (s) they last. */
export const MARKS = { from: 0.14, faint: 0.12, dark: 0.75, lasts: 75 } as const;
