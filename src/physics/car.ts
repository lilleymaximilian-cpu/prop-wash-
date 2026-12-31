import RAPIER from '@dimforge/rapier3d-compat';
import { BoxGeometry, CylinderGeometry, Group, MathUtils, Matrix4, Mesh, MeshBasicMaterial, Object3D, Quaternion, SpotLight, Vector3, type Scene } from 'three';
import { config } from '../config';
import { paint } from '../loadout';
import { settings } from '../settings';
import { buildInterior } from '../world/structures/carInterior';
import { armyOf } from '../strike/army';
import { KINDS, kickTurret, rigTurret, vehicleMass, vehicleWithWheels, type KindId, type LooseWheel, type VehicleKind } from '../strike/vehicle';
import { dropPoliceCar } from '../strike/policeCars';
import { dropEveryday } from '../strike/everydayCars';
import { dropTownCar } from '../strike/townCar';
import { terrainHeight } from '../world/terrain';
import { type SkidMarks, WheelTrail } from '../world/skidMarks';
import { onTarmac } from '../world/roads';
import { TYRES } from './tuning';
import { traits } from './traits';
import { type TyreInput, type TyreSpec, TyreState, tyreStep } from './tyres';
import { GROUP, type CollisionWorld, type SweepHit } from './collision';

export type CarId = keyof typeof config.cars;
export const CAR_IDS = Object.keys(config.cars) as CarId[];
/** The cars you can pick in the Hangar: the tank has to be stolen. */
export const HANGAR_IDS: CarId[] = CAR_IDS.filter((id) => !traits(config.cars[id].kind).borrowed);

/** The car chosen in the Hangar (the first one if the saved choice is unknown). */
/** A car every player must use for now (Race for Slips's supercar), whatever the Hangar says; null for the Hangar's. */
let forced: CarId | null = null;
export function forceCar(id: CarId | null): boolean {
  const changed = forced !== id;
  forced = id;
  return changed;
}

export function carId(): CarId {
  if (forced) return forced;
  return (CAR_IDS as string[]).includes(settings.car.model) ? (settings.car.model as CarId) : CAR_IDS[0]!;
}

export interface DriveInput {
  gas: number;
  brake: number;
  steer: number;
  /** Rear wheels locked: stops hard and lets the back end slide out. */
  handbrake: number;
}

const G = 9.81;
/** Physics steps at least this often (s), whatever the frame rate. */
const MAX_STEP = 1 / 120;
/** Reversing: acceleration (m/s²) and top speed (m/s). */
const REVERSE_ACCEL = 4;
const REVERSE_TOP = 9;
/** Rolling resistance (m/s²) and aerodynamic drag coefficient (per m). */
const ROLLING = 0.25;
const DRAG = 0.0006;
/** Gap (m) between the bottom of the collision box and the road, so kerbs and bumps don't stop the car. */
const CLEARANCE = 0.4;
/** A hit this close to the bottom of the body's box (m) is the ground under it, not a wall. */
const GROUND_BAND = 0.3;
/** How far above a low hit to look for more of the obstacle (m): a step the wheels can climb is lower than this. */
const STEP_PROBE = 0.4;
/**
 * The most a wheel can step up onto at once (m), or its radius if that's more:
 * anything taller beside it (a garden wall, a sign, a railing) is for the body
 * to run into, not for the wheel to climb.
 */
const CLIMB = 0.45;
/**
 * A tyre squashes over an edge instead of jumping up it: by up to this much
 * (m, and never more than a third of the wheel), giving it back at this speed
 * (m/s) on top of however fast the ground itself is climbing.
 */
const TYRE_GIVE = 0.13;
const TYRE_RATE = 1.3;
/**
 * The hardest the weight is thrown forwards or back (m/s²): about what tyres can do. A crash
 * stops the car far quicker than that, but the crumple takes it; it doesn't stand the car on its nose.
 */
const MAX_DIVE = 14;
/** Share of the weight thrown forwards and outwards that reaches the springs. */
const DIVE = 0.7;
const LEAN = 0.62;
const ahead = new Vector3();
const GEARS = 5;
/**
 * The supercar's gearbox: the top of each gear, as a share of its top speed. Long ones, so each is
 * heard winding out; between them the push goes for a moment (s).
 */
const LONG_GEARS = [0.27, 0.5, 0.72, 0.9, 1.05];
const SHIFT_SEC = 0.17;
/** How quickly the pedal builds up the brakes, and lets them off (full pedals a second): fast, not instant. */
const BITE_ON = 9;
const BITE_OFF = 14;
/** How fast the wheel comes round with a key, and lets go (full locks a second), and following a stick. */
const KEY_TURN = 7;
const KEY_BACK = 10;
const STICK_TURN = 26;
const STICK_CURVE = 1.3;
/** The light bar's face, off and lit. */
const BAR_OFF = 0x5a6068;
const BAR_ON = 0xffffff;

/**
 * Suspension for each kind of car: `freq`, how fast the body bobs on its
 * springs (Hz: low is soft and floaty, high is stiff); `damping`, how quickly
 * the bobbing dies away (a fraction of critical); `bump`, how far a wheel can
 * rise into the arch before it hits the bump stop (m). The sag under the
 * car's own weight follows from the stiffness, and a wheel can drop that far
 * below its resting place before it leaves the ground. `aero`: downforce
 * from the bodywork (m/s² per (m/s)²): the supercar's wings press it onto the
 * road harder the faster it goes.
 */
const SUSPENSION: Record<string, { freq: number; damping: number; bump: number; aero?: number }> = {
  supercar: { freq: 1.8, damping: 0.5, bump: 0.14, aero: 0.006 },
  car: { freq: 1.4, damping: 0.42, bump: 0.17 },
  van: { freq: 1.25, damping: 0.42, bump: 0.2 },
  jeep: { freq: 1.15, damping: 0.38, bump: 0.25 },
  tank: { freq: 1.0, damping: 0.75, bump: 0.35 },
  offroader: { freq: 1.1, damping: 0.4, bump: 0.32 },
  technical: { freq: 1.2, damping: 0.38, bump: 0.23 },
  police: { freq: 1.5, damping: 0.46, bump: 0.17 },
  armedCar: { freq: 1.25, damping: 0.44, bump: 0.24 },
  policeTruck: { freq: 1.1, damping: 0.5, bump: 0.24 },
  mrap: { freq: 1.05, damping: 0.45, bump: 0.24 },
  humvee: { freq: 1.15, damping: 0.42, bump: 0.27 },
  humveeBed: { freq: 1.2, damping: 0.4, bump: 0.27 },
  humveeArmour: { freq: 1.05, damping: 0.48, bump: 0.24 },
  apc: { freq: 0.95, damping: 0.55, bump: 0.28 },
  buggy: { freq: 1.05, damping: 0.34, bump: 0.36 },
  truck: { freq: 1.1, damping: 0.48, bump: 0.24 },
  mlrs: { freq: 1.05, damping: 0.55, bump: 0.22 },
  flak: { freq: 1.05, damping: 0.7, bump: 0.32 },
  moto: { freq: 1.55, damping: 0.45, bump: 0.2 },
  dozer: { freq: 1.6, damping: 0.8, bump: 0.2 },
  robot: { freq: 2.6, damping: 0.7, bump: 0.12 },
  bus: { freq: 1.15, damping: 0.6, bump: 0.2 },
};
/** Bounce off what it hits: this much of the speed into it comes back, gently at a nudge, hardly at all flat out. */
const BOUNCE_SLOW = 0.35;
const BOUNCE_FAST = 0.1;
/**
 * Something that gives way (a street lamp) goes over when hit faster than
 * this (m/s); the car carries on, having lost this much of its speed (less
 * for a heavier vehicle).
 */
const BREAK_SPEED = 2.5;
/** Or leaning on it with your foot down for this long (s), however slowly. */
const LEAN_SEC = 0.3;
const BREAK_LOSS = 0.12;
/** Friction scraping along whatever it's hit (of the push into it). */
const SCRAPE_GRIP = 0.35;
/** A spin from a hit dies away this fast on its tyres (1/s), and no faster than this in the air. */
const SPIN_GRIP = 2.2;
const SPIN_AIR = 0.3;
const MAX_SPIN = 5;
/**
 * The crumple zone spreads a corner hit over the front or side of the car,
 * as if it landed this much nearer the middle: less spin than a rigid box gets.
 */
const CRUMPLE_ARM = 0.6;

/**
 * A crash, for sparks, sounds and the shove it gives the other thing: the
 * hardest one in the last update.
 */
export interface CarImpact {
  /** Where it touched (world) and the surface's normal, pointing back at the car. */
  readonly at: Vector3;
  readonly normal: Vector3;
  /** Speed into the surface (m/s) at the point of contact. */
  speed: number;
  /** Speed scraping along it (m/s). */
  scrape: number;
  /** What it hit. */
  collider: number;
  /** Change in the other thing's velocity (m/s) and spin (rad/s, + clockwise), if it can move. */
  readonly push: Vector3;
  pushSpin: number;
}

/** Most the body can pitch or roll (rad): cars here don't flip over. */
const MAX_TILT = 0.75;

/** One wheel: where it sits on the car, and how its spring is doing. */
interface Wheel {
  part: LooseWheel;
  /** Right of the middle, and ahead of the middle (m). */
  x: number;
  f: number;
  r: number;
  front: boolean;
  /** How far the ground under it is above its resting place (m): + squashes the spring. */
  comp: number;
  /** Ground height under it last step, to see how fast the ground is rising. */
  ground: number;
  contact: boolean;
  /** Where the wheel is drawn, up from its resting place (m), and how far it has turned (rad). */
  shown: number;
  spin: number;
}

const UP = new Vector3(0, 1, 0);
const ONE3 = new Vector3(1, 1, 1);
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const DOWN = new Vector3(0, -1, 0);
const local = new Vector3();
const inverse = new Quaternion();
const fwd = new Vector3();
const right = new Vector3();
const move = new Vector3();
const from = new Vector3();
const to = new Vector3();
const probe = new Vector3();
const vel = new Vector3();
const n = new Vector3();
const qa = new Quaternion();
const qb = new Quaternion();
const contact = new Vector3();
const otherVel = new Vector3();
const tangent = new Vector3();
const rest = new Vector3();
const breakAt = new Vector3();

/**
 * The car you can drive. Like the drone, its handling is our own code, with
 * Rapier only asked what it would hit:
 *   - Throttle pushes it along at `accel`, tapering to nothing at `topSpeed`;
 *     the brake slows it and, once stopped, reverses. Rolling resistance and
 *     drag slow it when coasting, and gravity pulls it down hills.
 *   - Steering is a bicycle model: turn rate = speed × tan(steer angle) /
 *     wheelbase, with less lock at speed, and never more sideways
 *     acceleration than the tyres' `grip` (past that it just runs wide).
 *   - It rides on four sprung, damped wheels, each rolling over whatever is
 *     under it (ground, road, kerb, roof, car-park deck). The body heaves,
 *     pitches and rolls on them: it squats as you pull away, dives under
 *     braking and leans out in corners; a wheel can drop into a dip or come
 *     off the ground altogether, and off a crest the car flies, under
 *     gravity, and lands on its springs.
 *   - Each step its box is swept along the move; walls, buildings and
 *     vehicles stop it, and it slides along anything it hits at an angle.
 * It's also a solid body in the world, so the drone can land on its roof.
 */
export class Car {
  readonly group = new Group();
  /** Ground point under the middle of the car. */
  readonly pos = new Vector3();
  /** Facing, radians: 0 = −Z (north), increasing clockwise seen from above. */
  heading = 0;
  /** Slope of the ground between the front and back wheels (rad), unsmoothed. */
  private slope = 0;
  /** Speed along its facing (m/s); negative when reversing. */
  speed = 0;
  /**
   * Sideways speed (m/s, + = to the car's right): the slide. The tyres kill it
   * almost at once in normal driving; with the handbrake on they barely grip,
   * so the car keeps going one way while it points another.
   */
  side = 0;
  /**
   * Passes through things instead of stopping at them (the computer's car,
   * for a moment, when it's hopelessly stuck). It still follows the ground.
   */
  ghost = false;
  readonly quat = new Quaternion();
  private model: Group | null = null;
  /** A tank's turret pivot (null for anything else), and how far it's turned from the front (rad, + = to the left). */
  private turret: Group | null = null;
  turretYaw = 0;
  private spec: (typeof config.cars)[CarId] = config.cars.supercar;
  private readonly half = new Vector3(1, 0.6, 2.3);
  private readonly boxHalf = new Vector3();
  private wheelbase = 2.8;
  /** The wheel, −1…1, and the brakes as they've built up, 0…1. */
  private steer = 0;
  private bite = 0;
  /** What its tyres are doing (tyres.ts), and how this kind of car's are set up (tuning.ts). */
  readonly tyres = new TyreState();
  private grips: TyreSpec = TYRES.car!;
  private readonly ask: TyreInput = { steer: 0, brake: 0, drive: 0, gas: 0, handbrake: 0, grip: 0, bank: 0 };
  private pitch = 0;
  private roll = 0;
  private vy = 0;
  private pitchRate = 0;
  private rollRate = 0;
  /** Turn rate (rad/s), for the lean in corners. */
  private yawRate = 0;
  private wheels: Wheel[] = [];
  private susp = SUSPENSION.car!;
  /** Heave stiffness and damping (per unit mass), and the sag under the car's weight. */
  private stiff = 80;
  private damp = 6;
  private sag = 0.12;
  /** Squared radii of gyration for pitch and roll (m²), and the height of the centre of mass (m). */
  private pitchR2 = 2;
  private rollR2 = 0.6;
  private cgHeight = 0.5;
  private airborne = false;
  private gas = 0;
  /** Spin (rad/s, + clockwise) knocked into it by a hit, on top of the steering; the tyres kill it off. */
  private spin = 0;
  /** Mass (kg), from the size of the car. */
  private mass = 1400;
  /** The hardest crash since the last update began, or null (see CarImpact). */
  impact: CarImpact | null = null;
  private readonly impactStore: CarImpact = { at: new Vector3(), normal: new Vector3(), speed: 0, scrape: 0, collider: -1, push: new Vector3(), pushSpin: 0 };
  /**
   * Mass (kg) of what collider `handle` belongs to, if it can be shoved (another
   * car, road traffic); Infinity for anything that can't (the default: walls).
   */
  massOf: (handle: number) => number = () => Infinity;
  /**
   * Hit collider `handle` at `speed` m/s, moving along (dx, dz), touching at
   * `at`: true if it gives way (a street lamp knocked over), and the car
   * drives on through, a little slower.
   */
  breakable: (handle: number, speed: number, dx: number, dz: number, at: Vector3) => boolean = () => false;
  /** Velocity (m/s, into `out`) of what collider `handle` belongs to, if it's moving; false for something still. */
  velocityOf: (handle: number, out: Vector3) => boolean = () => false;
  private readonly body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  /** One wide beam from the front of the car, on at night while you drive (at zero otherwise, so the light count never changes). */
  private readonly headlight: SpotLight;
  /** The off-roader's LED light bar: lit with the headlights. */
  private readonly barGlow = new MeshBasicMaterial({ color: BAR_OFF });
  /** How brightly its brake lamps are burning, 0…1 (see lampState). */
  private lightsOn = false;
  private stopLit = 0;
  private readonly lampStore = { brake: 0, reverse: false, lights: false };

  constructor(
    scene: Scene,
    private readonly collision: CollisionWorld,
  ) {
    scene.add(this.group);
    const n = config.graphics.night;
    this.headlight = new SpotLight(0xfff2dc, 0, n.headlightRange, 0.6, 0.55, 1.6);
    this.headlight.visible = settings.graphics.night;
    this.headlight.target = new Object3D();
    this.group.add(this.headlight, this.headlight.target);
    this.body = collision.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = this.makeCollider();
    this.setLook();
  }

  /** Rebuild for the Hangar's car and colour. */
  setLook(id: CarId = carId(), colour = settings.car.colour): void {
    this.spec = config.cars[id];
    const kind: VehicleKind = KINDS[this.spec.kind];
    const shown = this.model?.visible ?? true;
    if (this.model) this.group.remove(this.model);
    dropTownCar(this.model);
    dropEveryday(this.model);
    dropPoliceCar(this.model);
    armyOf(this.model)?.dispose();
    const built = vehicleWithWheels(this.spec.kind, paint(colour));
    // Tracked: no wheels of its own to draw, so ride on hidden road wheels under the tracks.
    if (!built.wheels.length) {
      const [hx, , hz] = kind.half;
      const [x0, z0, r0] = this.spec.kind === 'tank' ? [1.3, 2.6, 0.5] : [hx * 0.74, hz * 0.72, Math.min(0.5, hz * 0.17)];
      for (const z of [-z0, z0]) for (const x of [-x0, x0]) built.wheels.push({ mesh: new Mesh(), x, y: r0, z });
    }
    this.model = built.body;
    this.turret = rigTurret(this.model, this.spec.kind as KindId);
    if (this.turret) this.turret.rotation.y = this.turretYaw;
    this.model.visible = shown;
    this.group.add(this.model);
    this.half.set(...kind.half);
    this.mass = vehicleMass(this.spec.kind as KindId);
    // The wheels: their own parts, on the front and back axles.
    const zs = built.wheels.map((w) => w.z);
    const frontZ = Math.min(...zs);
    const backZ = Math.max(...zs);
    this.wheels = built.wheels
      .filter((w) => w.z === frontZ || w.z === backZ)
      .map((w) => ({ part: w, x: w.x, f: -w.z, r: w.y, front: w.z === frontZ, comp: 0, ground: 0, contact: true, shown: 0, spin: 0 }));
    this.between = built.wheels.filter((w) => w.z !== frontZ && w.z !== backZ);
    // Two wheels in line: each rides as a pair a little apart, or it'd fall over; it's drawn leaning instead (see place).
    this.leans = this.wheels.length > 0 && this.wheels.every((w) => Math.abs(w.x) < 0.05);
    this.tilt = 0;
    if (this.leans) this.wheels = this.wheels.flatMap((w) => [w, { ...w, part: { mesh: new Mesh(), x: 0, y: w.part.y, z: w.part.z } }].map((o, i) => ({ ...o, x: i ? 0.3 : -0.3 })));
    this.bars = armyOf(this.model)?.pieces.get('bars') ?? null;
    this.boost = 1;
    this.trackAt = 0;
    for (const w of built.wheels) this.model.add(w.mesh);
    this.wheelbase = backZ - frontZ;
    this.susp = SUSPENSION[this.spec.kind] ?? SUSPENSION.car!;
    this.grips = { ...(TYRES[this.spec.kind] ?? TYRES.car!), wheelbase: this.wheelbase };
    const omega = 2 * Math.PI * this.susp.freq;
    this.stiff = omega * omega;
    this.damp = 2 * this.susp.damping * omega;
    this.sag = G / this.stiff;
    const halfTrack = Math.max(...this.wheels.map((w) => Math.abs(w.x)));
    this.pitchR2 = (this.wheelbase * 0.45) ** 2;
    this.rollR2 = (halfTrack * 0.85) ** 2;
    this.cgHeight = this.half.y * 0.7;
    this.headlight.position.set(0, this.half.y * 0.9, -this.half.z);
    this.headlight.target.position.set(0, -1, -this.half.z - 18);
    if (kind.lightBar) {
      // The bar's face, lit with the headlights; the beam comes from up there and spreads wider.
      const { at, w, h } = kind.lightBar;
      const bar = new Mesh(new BoxGeometry(w, h, 0.012), this.barGlow);
      bar.position.set(at[0], at[1], at[2] - 0.008);
      this.model.add(bar);
      this.headlight.position.set(at[0], at[1], at[2]);
      this.headlight.target.position.set(0, -1.5, at[2] - 18);
    }
    for (const l of kind.lamps ?? []) {
      const geo = l.round ? new CylinderGeometry(l.w / 2, l.w / 2, 0.012, 16).rotateX(Math.PI / 2) : new BoxGeometry(l.w, l.h, 0.012);
      const lamp = new Mesh(geo, this.barGlow);
      lamp.position.set(l.at[0], l.at[1], l.at[2] - 0.008);
      this.model.add(lamp);
    }
    this.headlight.angle = kind.lightBar ? 0.85 : 0.6;
    this.boxHalf.set(this.half.x, (this.half.y * 2 - CLEARANCE) / 2, this.half.z);
    const enabled = this.collider.isEnabled();
    this.collision.world.removeCollider(this.collider, false);
    this.collider = this.makeCollider();
    this.collider.setEnabled(enabled);
    this.place();
  }

  /** Park it at (x, z) facing `headingDeg`, standing still, on whatever is there. */
  park(x: number, z: number, headingDeg: number, top = 400): void {
    this.gear = 0;
    this.shifting = 0;
    this.pos.set(x, 0, z);
    this.heading = (headingDeg * Math.PI) / 180;
    this.pos.y = this.floorAt(x, z, top);
    this.speed = 0;
    this.side = 0;
    this.spin = 0;
    this.steer = 0;
    this.bite = 0;
    this.tyres.still();
    this.yawRate = 0;
    this.rest();
    this.place();
  }

  /**
   * Park near (x, z), facing `headingDeg`: on the first of a ring of spots
   * round it where the car fits (clear of walls, trees and vehicles).
   */
  parkNear(x: number, z: number, headingDeg: number): void {
    const h = (headingDeg * Math.PI) / 180;
    const rx = Math.cos(h);
    const rz = Math.sin(h);
    const fx = Math.sin(h);
    const fz = -Math.cos(h);
    const spots: [number, number][] = [[6, 0], [-6, 0], [0, -8], [0, 8], [10, 0], [-10, 0], [6, -8], [-6, -8], [14, 0], [-14, 0], [0, -14]];
    for (const [side, ahead] of spots) {
      this.park(x + rx * side + fx * ahead, z + rz * side + fz * ahead, headingDeg);
      this.boxCentre(from);
      if (this.collision.boxFree(from, this.boxHalf, this.quat, this.collider)) return;
    }
    this.park(x + rx * 6, z + rz * 6, headingDeg);
  }

  /** Speed (km/h) for the OSD. */
  get kmh(): number {
    return Math.hypot(this.speed, this.side) * 3.6;
  }

  /** How hard the tyres are sliding, 0 (gripping) to 1 (sideways at speed): for the screech. */
  get skid(): number {
    return this.airborne ? 0 : Math.max(this.tyres.slideRear, this.tyres.slideFront * 0.8);
  }

  /** The supercar's gear, seconds left of changing it, and which way. */
  private gear = 0;
  private shifting = 0;
  private shiftUp = true;

  /** Which gear the supercar should be in, and the change into it. */
  private gearbox(dt: number): void {
    if (this.shifting > 0) {
      this.shifting -= dt;
      return;
    }
    const r = Math.abs(this.speed) / this.spec.topSpeed;
    const up = this.gear < LONG_GEARS.length - 1 && r > LONG_GEARS[this.gear]! * 0.985;
    const down = this.gear > 0 && r < LONG_GEARS[this.gear - 1]! * 0.8;
    if (!up && !down) return;
    this.gear += up ? 1 : -1;
    this.shifting = SHIFT_SEC;
    this.shiftUp = up;
  }

  /** Engine revs 0–1 for the sound: rising through each of its gears. */
  get revs(): number {
    const r = Math.min(0.999, Math.abs(this.speed) / this.spec.topSpeed);
    if (this.spec.kind === 'supercar') {
      const turning = Math.min(1, r / LONG_GEARS[this.gear]!);
      return 0.15 + 0.85 * (this.gear ? turning : Math.max(turning, 0.3 * this.gas));
    }
    const inGear = (r * GEARS) % 1;
    return 0.15 + 0.85 * (r < 1 / GEARS ? r * GEARS : 0.35 + 0.65 * inGear);
  }

  /** How hard the engine is working, 0–1. */
  get load(): number {
    // Changing up, the throttle's cut; changing down, it's blipped.
    if (this.shifting > 0) return this.shiftUp ? 0 : 0.55;
    return this.gas;
  }

  /** Height of the car's roof above its ground point (m). */
  get width(): number {
    return this.half.x * 2;
  }

  get height(): number {
    return this.half.y * 2;
  }

  /** Point `forward` m ahead of the car's middle, `up` m above its ground point. */
  local(forward: number, up: number, out: Vector3): Vector3 {
    return out.set(0, up, -forward).applyQuaternion(this.quat).add(this.pos);
  }

  /** Kind of car (strike/vehicle.ts kind id), for its seats. */
  get kind(): string {
    return this.spec.kind;
  }

  /** Speed along its facing (m/s), as a remote car reports it. */
  get forwardSpeed(): number {
    return this.speed;
  }

  /** Its world matrix as drawn (seats are in these coordinates). */
  frame(out: Matrix4): Matrix4 {
    return out.compose(this.group.position, this.group.quaternion, ONE3);
  }

  /** Half its width (m). */
  get halfWidth(): number {
    return this.half.x;
  }

  /** The solid body's collider, so a drone hitting it can be recognised. */
  get colliderHandle(): number {
    return this.collider.handle;
  }

  /** Velocity over the ground (m/s), into `out`. */
  velocity(out: Vector3): Vector3 {
    return out.set(Math.sin(this.heading), 0, -Math.cos(this.heading)).multiplyScalar(this.speed).add(
      local.set(Math.cos(this.heading), 0, Math.sin(this.heading)).multiplyScalar(this.side),
    );
  }

  /**
   * How far (m) the car could go straight ahead, after first shifting
   * `sideways` m to its right, before it hits something (up to `max`). For
   * the computer's driving, to see a stopped car or a wall coming.
   */
  clearAhead(max: number, sideways: number): number {
    right.set(Math.cos(this.heading), 0, Math.sin(this.heading));
    fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    this.boxCentre(from).addScaledVector(right, sideways);
    to.copy(from).addScaledVector(fwd, max);
    const hit = this.collision.sweepBox(this.boxHalf, from, to, this.quat, this.collider);
    if (!hit || hit.normal.y > 0.6) return max;
    return hit.toi * max;
  }

  /**
   * Shoved by something else hitting it (another player's car): its
   * velocity changes by `dv` (m/s, flat) and it's set spinning by `dspin` (rad/s).
   */
  shove(dv: Vector3, dspin: number): void {
    fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    right.set(Math.cos(this.heading), 0, Math.sin(this.heading));
    this.speed += dv.x * fwd.x + dv.z * fwd.z;
    this.side += dv.x * right.x + dv.z * right.z;
    this.spin = MathUtils.clamp(this.spin + dspin, -MAX_SPIN, MAX_SPIN);
  }

  /** In the world (drawn and solid)? */
  get present(): boolean {
    return this.collider.isEnabled();
  }

  /** Mass of this car (kg). */
  get kg(): number {
    return this.mass;
  }

  /** Hit something light (a bike): a jolt that takes some speed off, keeping fraction `keep` of it. */
  knock(keep: number): void {
    this.speed *= keep;
    this.side *= keep;
  }

  /**
   * Show or hide the car, and take its solid body out of the world while
   * hidden. Only the body is hidden: the headlight stays in the scene (dark),
   * so the number of lights never changes and no shaders need rebuilding.
   */
  setPresent(on: boolean): void {
    this.showBody(on);
    this.collider.setEnabled(on);
  }

  /** A motorbike: it leans into corners. */
  leans = false;
  private tilt = 0;
  private wheelieBy = 0;
  private frameDt = 0;
  private bars: Object3D | null = null;
  /** The engine giving this many times what it does (a buggy's boost). */
  boost = 1;
  /** Front wheel up in the air (0–1). */
  wheelie = 0;

  /** On tracks? */
  get tracked(): boolean {
    return !!traits(this.spec.kind).tracked;
  }

  /** How knocked about it looks: 0 fine, 1 nearly gone. */
  showDamage(k: number): void {
    armyOf(this.model)?.hurt(k);
  }

  /** Its moving part up (0–1): a bulldozer's blade. */
  raise(k: number): void {
    armyOf(this.model)?.raise(k);
  }

  /** Which way up it's drawn, leaning and all. */
  get drawnQuat(): Quaternion {
    return this.group.quaternion;
  }

  /** Is the bodywork drawn (not in bonnet view)? */
  get bodyShown(): boolean {
    return this.model?.visible ?? true;
  }

  private interior: Group | null = null;
  private interiorKind = '';
  /** The inside of the car (dash, wheel, doors, seats, roof and pillars), for the seat view, without seat `seat` (yours). Built the first time it's wanted. */
  showInterior(on: boolean, seat = -1): void {
    if (on && this.interiorKind !== this.kind) {
      if (this.interior) this.group.remove(this.interior);
      this.interior = buildInterior(this.kind);
      this.interiorKind = this.kind;
      this.group.add(this.interior);
    }
    if (!this.interior) return;
    this.interior.visible = on;
    for (const c of this.interior.children) if (c.name.startsWith('seat-')) c.visible = c.name !== `seat-${seat}`;
  }

  /** Draw the bodywork or not (hidden from the driver's seat). */
  /** A tank: it has a turret to turn. */
  get isTank(): boolean {
    return this.turret !== null;
  }

  /** Turn the turret to `yaw` rad from the front (+ = to the left). */
  setTurret(yaw: number, kick = 0, up?: number): void {
    this.turretYaw = yaw;
    if (this.turret) {
      this.turret.rotation.y = yaw;
      kickTurret(this.turret, kick, up);
    }
  }

  showBody(on: boolean): void {
    if (this.model) this.model.visible = on;
  }

  setHeadlights(on: boolean, night: boolean): void {
    this.headlight.intensity = on ? config.graphics.night.headlightIntensity : 0;
    if (on !== this.lightsOn) {
      this.lightsOn = on;
      this.barGlow.color.setHex(on ? BAR_ON : BAR_OFF);
      }
    // By day the light is left out altogether, so every surface isn't working
    // out a spotlight that adds nothing (it only changes with the time of day).
    this.headlight.visible = night;
  }

  private lightBrakes(dt: number, on: boolean): void {
    this.stopLit = on ? Math.min(1, this.stopLit + dt * 26) : Math.max(0, this.stopLit - dt * 8);
  }

  /** Can you look round the model itself from the driver's seat (it's got an inside)? */
  get insideModelled(): boolean {
    return armyOf(this.model)?.inside ?? false;
  }

  /** What its lamps are doing: the brakes, up in a blink and down like a filament, and reversing. */
  get lampState(): { brake: number; reverse: boolean; lights: boolean } {
    this.lampStore.brake = this.stopLit;
    this.lampStore.reverse = this.speed < -0.4;
    this.lampStore.lights = this.lightsOn;
    return this.lampStore;
  }

  private readonly trail = new WheelTrail();
  /** Leave rubber on the road where its wheels are sliding. */
  leaveMarks(marks: SkidMarks): void {
    if (this.airborne || this.tracked || Math.abs(this.speed) + Math.abs(this.side) < 1) {
      this.trail.lift();
      return;
    }
    for (let i = 0; i < 4 && i < this.wheels.length; i++) {
      const w = this.wheels[i]!;
      const x = this.pos.x + Math.sin(this.heading) * w.f + Math.cos(this.heading) * w.x;
      const z = this.pos.z - Math.cos(this.heading) * w.f + Math.sin(this.heading) * w.x;
      // Rubber marks tarmac, concrete and paving; grass and earth don't take it.
      const slide = w.contact && (onTarmac(x, z) || w.ground > terrainHeight(x, z) + 0.03) ? (w.front ? this.tyres.slideFront : this.tyres.slideRear) : 0;
      this.trail.wheel(i, x, w.ground, z, slide, marks, 0.11);
    }
    this.trail.done();
  }

  /** Is world point `p` inside the car's body, grown by `margin` metres all round? */
  contains(p: Vector3, margin: number): boolean {
    const l = local.copy(p).sub(this.pos).applyQuaternion(inverse.copy(this.quat).invert());
    return Math.abs(l.x) < this.half.x + margin && Math.abs(l.z) < this.half.z + margin && l.y > -margin && l.y < this.height + margin;
  }

  /**
   * Drive for `dt` seconds. With no driver (`input` null) the handbrake is
   * on. Returns the hardest impact speed into anything this frame (m/s).
   */
  update(dt: number, input: DriveInput | null): number {
    let hardest = 0;
    this.frameDt = dt;
    this.impact = null;
    // Paused (no time passing): nothing moves, and nothing may divide by the zero step.
    if (!(dt > 0)) {
      this.place();
      return 0;
    }
    const steps = Math.max(1, Math.ceil(dt / MAX_STEP));
    for (let i = 0; i < steps; i++) hardest = Math.max(hardest, this.step(dt / steps, input));
    this.place();
    this.lightBrakes(dt, !!input && input.brake > 0.08 && this.speed > -0.4);
    return hardest;
  }

  private step(dt: number, input: DriveInput | null): number {
    const s = this.spec;
    const gas = input?.gas ?? 0;
    const brake = input?.brake ?? 0;
    const hb = input?.handbrake ?? 0;
    this.gas = gas;
    // How long it's been held up against something with a foot down (see sweep).
    this.lean = this.leaning && Math.max(gas, brake) > 0.4 ? this.lean + dt : 0;
    this.leaning = false;
    if (s.kind === 'supercar') this.gearbox(dt);
    else this.shifting = 0;
    fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    right.set(Math.cos(this.heading), 0, Math.sin(this.heading));

    // The pedals and the wheel: quick, but they have some travel.
    this.bite += MathUtils.clamp((input ? brake : 1) - this.bite, -BITE_OFF * dt, BITE_ON * dt);
    const push = MathUtils.clamp(input?.steer ?? 0, -1, 1);
    const key = Math.abs(push) > 0.98 || push === 0;
    // (Gentler near the middle, for small corrections.)
    const want = Math.sign(push) * Math.abs(push) ** STICK_CURVE;
    const rate = (!key ? STICK_TURN : Math.abs(want) > Math.abs(this.steer) || want * this.steer < 0 ? KEY_TURN : KEY_BACK) * dt;
    this.steer += MathUtils.clamp(want - this.steer, -rate, rate);

    const before = this.speed;
    const slope = Math.sin(this.slope);
    const coasting = !input || (gas < 0.02 && brake < 0.02);
    if (!this.airborne) {
      // Everything along the car that isn't the tyres': rolling, air, hills, reversing.
      let more = -Math.sign(this.speed) * (ROLLING + DRAG * this.speed * this.speed) - G * slope;
      const q = this.ask;
      q.steer = this.steer;
      q.gas = gas;
      q.handbrake = input ? hb : 0;
      q.grip = s.grip;
      q.bank = 0;
      q.drive = 0;
      q.brake = 0;
      if (!input) q.brake = s.grip * 0.7;
      else {
        if (this.speed > -0.5) q.drive = gas * (this.shifting > 0 && this.shiftUp ? 0.15 : 1) * s.accel * this.boost * Math.max(0, 1 - this.speed / (s.topSpeed * (1 + (this.boost - 1) * 0.35)));
        else more += gas * s.brake;
        // Pressed hard, the footbrake can use all the grip there is: the anti-lock keeps it there.
        if (this.speed > 0.5) q.brake = this.bite * Math.max(s.brake, s.grip * 1.2);
        else if (this.speed > -REVERSE_TOP) more -= brake * REVERSE_ACCEL;
      }
      const t = this.tyres;
      t.u = this.speed;
      t.v = this.side;
      t.r = this.yawRate;
      tyreStep(this.grips, t, q, dt, more);
      this.speed = t.u;
      this.side = t.v;
      this.yawRate = t.r;
      // Braking and drag stop it; they don't send it backwards.
      if ((coasting || brake > 0.02 || hb > 0.02) && before !== 0 && Math.sign(this.speed) !== Math.sign(before) && Math.abs(slope) < 0.1) this.speed = 0;
      if (coasting && Math.abs(this.speed) < 0.15 && Math.abs(slope) < 0.1) this.speed = 0;
      this.heading += this.yawRate * dt;
    } else this.yawRate = 0;
    if (this.spin) {
      // Knocked round by a crash: it turns under its own motion, and the tyres scrub that off.
      vel.set(Math.sin(this.heading), 0, -Math.cos(this.heading)).multiplyScalar(this.speed).addScaledVector(right.set(Math.cos(this.heading), 0, Math.sin(this.heading)), this.side);
      this.heading += this.spin * dt;
      this.spin *= Math.exp(-(this.airborne ? SPIN_AIR : SPIN_GRIP * (1 - 0.5 * hb)) * dt);
      if (Math.abs(this.spin) < 0.02) this.spin = 0;
      this.speed = vel.dot(fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading)));
      this.side = vel.dot(right.set(Math.cos(this.heading), 0, Math.sin(this.heading)));
    }
    fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    right.set(Math.cos(this.heading), 0, Math.sin(this.heading));

    // Move, stopping at (and sliding along) anything in the way.
    move.copy(fwd).multiplyScalar(this.speed * dt).addScaledVector(right, this.side * dt);
    let hit = 0;
    if (this.ghost) this.pos.add(move);
    else if (move.lengthSq() > 1e-10) hit = this.sweep(move);

    // Up and down: the body on its four springs.
    // Leaning out of a corner: never more than the tyres can hold, and less once they're sliding.
    const lean = s.grip * (1 - 0.35 * this.skid);
    const landing = this.suspend(dt, MathUtils.clamp((this.speed - before) / dt, -MAX_DIVE, MAX_DIVE), MathUtils.clamp(this.speed * this.yawRate, -lean, lean));
    return Math.max(hit, landing);
  }

  /**
   * The ground under a wheel of radius `r` at (x, z): the highest point it
   * touches, rolling over a kerb or a step. Looks down from `top`; `last` is
   * the answer where it's inside something solid (against a wall).
   */
  private wheelGround(x: number, z: number, r: number, top: number, last: number): number {
    let best = -Infinity;
    for (const d of [-0.5 * r, 0, 0.5 * r]) {
      const f = this.floorAt(x + fwd.x * d, z + fwd.z * d, top);
      if (f > top - 1e-3) continue;
      const g = f - (r - Math.sqrt(r * r - d * d));
      if (g > best) best = g;
    }
    return best === -Infinity ? last : best;
  }

  /**
   * One step of the suspension. Each wheel's spring pushes up in proportion to
   * how far it's squashed, and its damper against how fast it's squashing;
   * a wheel whose spring is fully stretched has left the ground. Together
   * they lift and tilt the body; gravity pulls it down; accelerating and
   * braking pitch it, and cornering rolls it outwards. Returns how hard it
   * landed if it hit the bump stops (m/s), for the bang.
   */
  private suspend(dt: number, along: number, across: number): number {
    const sp = this.susp;
    const k = this.stiff / 4;
    const c = this.damp / 4;
    const sag = this.sag;
    fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    right.set(Math.cos(this.heading), 0, Math.sin(this.heading));
    const sp_ = Math.sin(this.pitch);
    const sr = Math.sin(this.roll);
    const cp = Math.cos(this.pitch);
    const cr = Math.cos(this.roll);
    let lift = -G - (sp.aero ?? 0) * this.speed * this.speed;
    let pitchT = 0;
    let rollT = 0;
    let contacts = 0;
    let landing = 0;
    let front = 0;
    let back = 0;
    let nf = 0;
    let nb = 0;
    let frontF = 0;
    let backF = 0;
    for (const w of this.wheels) {
      const corner = this.pos.y + w.f * sp_ + w.x * sr;
      const top = Math.max(corner, w.ground) + Math.max(CLIMB, w.r);
      const floor = this.wheelGround(this.pos.x + right.x * w.x + fwd.x * w.f, this.pos.z + right.z * w.x + fwd.z * w.f, w.r, top, w.ground);
      // Up an edge, the tyre gives first and the rest follows; down one, it just drops.
      const climb = (TYRE_RATE + Math.abs(this.speed * Math.tan(this.slope)) * 1.3) * dt;
      const g = floor > w.ground + climb ? Math.max(w.ground + climb, floor - Math.min(TYRE_GIVE, w.r / 3)) : floor;
      const rising = MathUtils.clamp((g - w.ground) / dt, -6, 6);
      w.ground = g;
      if (w.front) {
        front += g;
        nf++;
        frontF += w.f;
      } else {
        back += g;
        nb++;
        backF -= w.f;
      }
      w.comp = g - corner;
      w.contact = w.comp + sag > 0;
      if (!w.contact) continue;
      contacts++;
      const mountV = this.vy + w.f * cp * this.pitchRate + w.x * cr * this.rollRate;
      // How fast the spring is being squashed (+) or stretching out (−). Like a
      // real damper, it resists stretching (rebound) much more than squashing,
      // so a bump is soaked up instead of throwing the car into the air.
      const squash = MathUtils.clamp(rising - mountV, -4, 4);
      let push = k * (w.comp + sag) + c * squash * (squash > 0 ? 0.7 : 1.8);
      if (w.comp > sp.bump) {
        // Bump stop: a stiff rubber block for the last bit of travel, which soaks up the blow.
        // Only the body coming down on it counts as a landing: a kerb coming up at a wheel
        // isn't one, nor is following the ground down a hill.
        const down = MathUtils.clamp(Math.min(rising, 0) - mountV, 0, 6);
        push += k * 8 * (w.comp - sp.bump) + c * 3 * down;
        landing = Math.max(landing, down);
      }
      push = Math.max(0, push);
      lift += push;
      pitchT += push * w.f;
      rollT += push * w.x;
    }
    if (contacts > 0) {
      // Weight shifts back as it pulls away and forwards under braking; outwards in a corner.
      // (The suspension's arms and the anti-roll bars take the rest.)
      pitchT += along * this.cgHeight * DIVE * Math.min(1, contacts / 2);
      rollT += across * this.cgHeight * LEAN * Math.min(1, contacts / 2);
    }
    this.vy += lift * dt;
    this.pitchRate += (pitchT / this.pitchR2) * dt;
    this.rollRate += (rollT / this.rollR2) * dt;
    if (contacts === 0) {
      // In the air: it keeps turning as it left the ground, slowly.
      const keep = Math.exp(-dt * 0.4);
      this.pitchRate *= keep;
      this.rollRate *= keep;
    }
    // The springs can lift it no faster than it could be climbing: running into a wall or a bank bumps it, never launches it.
    this.vy = Math.min(this.vy, 3 + Math.abs(this.speed) * 0.55);
    this.pos.y += this.vy * dt;
    this.pitch += this.pitchRate * dt;
    this.roll += this.rollRate * dt;
    if (Math.abs(this.pitch) > MAX_TILT) {
      this.pitch = Math.sign(this.pitch) * MAX_TILT;
      this.pitchRate = 0;
    }
    if (Math.abs(this.roll) > MAX_TILT) {
      this.roll = Math.sign(this.roll) * MAX_TILT;
      this.rollRate = 0;
    }
    // Never through the ground: past the bump stops, the body is simply held up.
    let under = 0;
    for (const w of this.wheels) under = Math.max(under, w.ground - (this.pos.y + w.f * Math.sin(this.pitch) + w.x * Math.sin(this.roll)) - (sp.bump + 0.08));
    if (under > 0) {
      this.pos.y += under;
      // Stopped by the ground, but still going down with it on a slope.
      const down = Math.min(0, this.speed * Math.tan(this.slope));
      if (this.vy < down) {
        landing = Math.max(landing, down - this.vy);
        this.vy = down;
      }
    }
    this.airborne = contacts === 0;
    if (nf && nb) this.slope = Math.atan2(front / nf - back / nb, frontF / nf + backF / nb);
    // The wheels as drawn: pressed up into the arches, or hanging down off the ground; turning as it rolls.
    for (const w of this.wheels) {
      const want = w.contact ? MathUtils.clamp(w.comp, -sag, sp.bump + 0.08) : -sag;
      w.shown += (want - w.shown) * Math.min(1, dt * (w.contact ? 40 : 10));
      if (!this.airborne || this.gas > 0.1) w.spin -= (this.speed * dt) / w.r;
    }
    this.orient();
    // A hard landing makes a bang; driving over a bump doesn't.
    return landing > 3.5 ? landing * 0.8 : 0;
  }

  /** Stand still on the ground where it is: the body level with the wheels' ground, springs at rest. */
  private rest(): void {
    fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    right.set(Math.cos(this.heading), 0, Math.sin(this.heading));
    const top = this.pos.y + 2;
    let front = 0;
    let back = 0;
    let left = 0;
    let rightG = 0;
    for (const w of this.wheels) {
      w.ground = this.wheelGround(this.pos.x + right.x * w.x + fwd.x * w.f, this.pos.z + right.z * w.x + fwd.z * w.f, w.r, top, this.pos.y);
      if (w.front) front += w.ground;
      else back += w.ground;
      if (w.x < 0) left += w.ground;
      else rightG += w.ground;
    }
    const half = this.wheels.length / 2 || 1;
    const track = Math.max(0.5, ...this.wheels.map((w) => Math.abs(w.x) * 2));
    this.pitch = Math.atan2((front - back) / half, this.wheelbase);
    this.roll = Math.atan2((rightG - left) / half, track);
    this.slope = this.pitch;
    let y = 0;
    for (const w of this.wheels) y += w.ground - w.f * Math.sin(this.pitch) - w.x * Math.sin(this.roll);
    this.pos.y = this.wheels.length ? y / this.wheels.length : this.pos.y;
    this.vy = 0;
    this.pitchRate = 0;
    this.rollRate = 0;
    this.airborne = false;
    for (const w of this.wheels) {
      w.comp = 0;
      w.contact = true;
      w.shown = 0;
    }
    this.orient();
  }

  private lean = 0;
  private leaning = false;

  /** Sweep the body along `move`; returns the impact speed if it hit something. */
  private sweep(m: Vector3): number {
    this.boxCentre(from);
    to.copy(from).add(m);
    const hit = this.collision.sweepBox(this.boxHalf, from, to, this.quat, this.collider);
    if (!hit) {
      this.pos.add(m);
      return 0;
    }
    n.copy(hit.normal);
    // Something we're driving up onto (a ramp edge), or the ground catching the bottom edge of
    // the body (a crest, a dip, a kerb: the wheels ride over it and the springs lift the body):
    // carry on. Only what the body itself runs into stops it.
    const low = hit.local.y + this.boxHalf.y;
    if (n.y > 0.6 || ((low < GROUND_BAND || (n.y > 0.4 && low < GROUND_BAND + 0.25)) && this.stepOnly(hit, from, m))) {
      this.pos.add(m);
      return 0;
    }
    n.y = 0;
    if (n.lengthSq() < 1e-6) return 0;
    n.normalize();
    this.pos.addScaledVector(m, Math.max(0, hit.toi - 0.02));
    // Where it touched, from the middle of the car (flat): a hit off to one side of the middle turns it.
    contact.copy(hit.local).applyQuaternion(this.quat);
    const rx = contact.x;
    const rz = contact.z;
    // Turning at w, a point (rx, rz) from the middle moves at w × (−rz, rx).
    const w = this.yawRate + this.spin;
    vel.copy(fwd).multiplyScalar(this.speed).addScaledVector(right, this.side);
    // Against something moving (traffic, another car), what counts is how fast they close.
    const moving = this.velocityOf(hit.collider, otherVel);
    const px = vel.x - w * rz - (moving ? otherVel.x : 0);
    const pz = vel.z + w * rx - (moving ? otherVel.z : 0);
    const into = -(px * n.x + pz * n.z);
    if (into <= 0) return 0;
    this.leaning = true;
    if ((into > BREAK_SPEED || this.lean > LEAN_SEC) && this.breakable(hit.collider, Math.max(into, BREAK_SPEED), px, pz, this.boxCentre(breakAt).add(contact))) {
      const keep = 1 - BREAK_LOSS * Math.min(1, 1500 / this.mass);
      this.speed *= keep;
      this.side *= keep;
      // On through the rest of this move, with it out of the way.
      rest.copy(m).multiplyScalar(1 - Math.max(0, hit.toi - 0.02));
      return this.sweep(rest);
    }
    // A box's turning inertia per unit mass: (length² + width²) / 12.
    const k = 3 / (this.half.x * this.half.x + this.half.z * this.half.z);
    const arm = (-n.x * rz + n.z * rx) * CRUMPLE_ARM;
    // Something that can move takes its share of the blow; a wall takes it all.
    const other = this.massOf(hit.collider);
    const share = Number.isFinite(other) ? other / (other + this.mass) : 1;
    const bounce = MathUtils.lerp(BOUNCE_SLOW, BOUNCE_FAST, Math.min(1, into / 15));
    const j = (((1 + bounce) * into) / (1 + arm * arm * k)) * share;
    vel.addScaledVector(n, j);
    let spinKick = j * arm * k;
    // Scraping along it: friction slows the slide and twists the car a little more.
    tangent.set(px + n.x * into, 0, pz + n.z * into);
    const scrape = tangent.length();
    if (scrape > 0.01) {
      const f = Math.min(scrape, SCRAPE_GRIP * j);
      tangent.multiplyScalar(-f / scrape);
      vel.add(tangent);
      spinKick += (tangent.z * rx - tangent.x * rz) * k * CRUMPLE_ARM;
    }
    this.spin = MathUtils.clamp(this.spin + spinKick, -MAX_SPIN, MAX_SPIN);
    this.speed = vel.dot(fwd);
    this.side = vel.dot(right);
    // Its own turning is stopped short by whatever it ran into.
    this.yawRate *= Math.max(0.2, 1 - into * 0.12);
    // Remember the hardest one for the sparks and the bang, and the shove it gave.
    if (!this.impact || into > this.impact.speed) {
      const c = this.impactStore;
      this.boxCentre(c.at).add(contact);
      c.normal.copy(n);
      c.speed = into;
      c.scrape = scrape;
      c.collider = hit.collider;
      c.push.set(0, 0, 0);
      c.pushSpin = 0;
      if (Number.isFinite(other)) {
        // Equal and opposite: what this car lost, the other gains, by the ratio of the masses.
        const give = (j * this.mass) / other;
        c.push.copy(n).multiplyScalar(-give);
        c.pushSpin = 0;
      }
      this.impact = c;
    }
    return into;
  }

  /**
   * A hit low on the body: is it just the ground (a kerb, a crest, the lip of
   * a dip) that the wheels will ride over? Only on the fixed world (another
   * vehicle is never ground), and only if there's nothing a little higher up
   * just beyond it: a garden wall or a house is a wall, however low it hits.
   */
  private stepOnly(hit: SweepHit, from: Vector3, m: Vector3): boolean {
    if (!this.collision.isFixed(hit.collider)) return false;
    ahead.set(m.x, 0, m.z);
    if (ahead.lengthSq() < 1e-8) return true;
    ahead.normalize();
    // The touching point, then a little above it and a little back.
    probe.copy(hit.local).applyQuaternion(this.quat).add(from).addScaledVector(m, hit.toi);
    probe.y += STEP_PROBE;
    probe.addScaledVector(ahead, -0.25);
    return this.collision.rayStatic(probe, ahead, 0.7) === null;
  }

  /** The body's turn, from its heading, pitch and roll. */
  private orient(): void {
    this.quat.setFromAxisAngle(UP, -this.heading).multiply(qa.setFromAxisAngle(X, this.pitch)).multiply(qb.setFromAxisAngle(Z, this.roll));
  }

  /** Height of the first surface below (x, top, z): a roof, a deck, the road, else the terrain. */
  private floorAt(x: number, z: number, top: number): number {
    probe.set(x, top, z);
    const d = this.collision.rayStatic(probe, DOWN, Math.max(8, top - terrainHeight(x, z) + 1));
    return d === null ? terrainHeight(x, z) : top - d;
  }

  private boxCentre(out: Vector3): Vector3 {
    return this.local(0, CLEARANCE + this.boxHalf.y, out);
  }

  /**
   * Be shown where another driving model says (a race, see src/race): nothing
   * here is worked out, only drawn and heard. `quat` is which way up it is.
   */
  follow(p: { x: number; y: number; z: number; heading: number; speed: number; side: number; steer: number; wheelTurn: number; gas: number; braking: boolean }, quat: Quaternion, dt: number): void {
    this.pos.set(p.x, p.y, p.z);
    this.heading = p.heading;
    this.quat.copy(quat);
    this.speed = p.speed;
    this.side = p.side;
    this.steer = p.steer;
    this.tyres.angle = p.steer;
    // The engine note follows the pedal, without snapping.
    this.gas += (p.gas - this.gas) * Math.min(1, dt * 10);
    this.lightBrakes(dt, p.braking);
    this.airborne = false;
    this.impact = null;
    for (const w of this.wheels) {
      w.spin = -p.wheelTurn;
      w.shown = 0;
    }
    this.place();
  }

  /** Wheels between the front and back axles (a six-wheeler): drawn following the others. */
  private between: LooseWheel[] = [];
  /** Tracks: how far they'd run, and which way it was facing, last time they were drawn. */
  private trackAt = 0;
  private trackHeading = 0;

  /** Move the model and the solid body to where the car is. */
  private place(): void {
    const lead = this.wheels[0];
    if (this.between.length && lead) {
      for (const w of this.between) {
        let shown = 0;
        let near = 0;
        for (const o of this.wheels) {
          if (o.x < 0 !== w.x < 0) continue;
          const k = 1 / (0.1 + Math.abs(-o.f - w.z));
          shown += o.shown * k;
          near += k;
        }
        w.mesh.position.set(w.x, w.y + (near ? shown / near : 0), w.z);
        w.mesh.rotation.set(lead.spin, w.steers ? -this.tyres.angle * 0.65 : 0, 0);
      }
    }
    const army = armyOf(this.model);
    if (army?.tracked && lead) {
      const run = -lead.spin * lead.r;
      const turn = Math.atan2(Math.sin(this.heading - this.trackHeading), Math.cos(this.heading - this.trackHeading));
      if (run !== this.trackAt || turn) army.drive(run - this.trackAt, lead.r, 0, turn, this.half.x * 0.85);
      this.trackAt = run;
      this.trackHeading = this.heading;
    }
    for (const w of this.wheels) {
      w.part.mesh.position.set(w.part.x, w.part.y + w.shown, w.part.z);
      w.part.mesh.rotation.set(w.spin, w.front ? -this.tyres.angle : 0, 0);
    }
    this.group.position.copy(this.pos).addScaledVector(UP, 0.05);
    this.group.quaternion.copy(this.quat);
    if (this.leans) {
      // Over into the corner as far as it's being pulled round (and the front up for a wheelie, about the back wheel).
      const want = MathUtils.clamp(Math.atan((this.speed * this.yawRate) / G), -0.82, 0.82);
      this.tilt += (want - this.tilt) * (1 - Math.exp(-9 * this.frameDt));
      this.wheelieBy += (this.wheelie * 0.62 - this.wheelieBy) * (1 - Math.exp(-6 * this.frameDt));
      this.group.quaternion.multiply(qb.setFromAxisAngle(Z, -this.tilt - this.roll));
      if (this.wheelieBy > 0.002) {
        const back = this.wheelbase / 2;
        this.group.quaternion.multiply(qa.setFromAxisAngle(X, this.wheelieBy));
        this.group.position.y += Math.sin(this.wheelieBy) * back;
        this.group.position.addScaledVector(local.set(Math.sin(this.heading), 0, -Math.cos(this.heading)), -(1 - Math.cos(this.wheelieBy)) * back);
      }
    }
    if (this.bars) this.bars.rotation.y = -this.tyres.angle;
    this.body.setNextKinematicTranslation(this.group.position);
    this.body.setNextKinematicRotation(this.quat);
  }

  private makeCollider(): RAPIER.Collider {
    return this.collision.world.createCollider(
      RAPIER.ColliderDesc.cuboid(this.half.x, this.half.y, this.half.z).setTranslation(0, this.half.y, 0).setCollisionGroups(GROUP.vehicle),
      this.body,
    );
  }
}
