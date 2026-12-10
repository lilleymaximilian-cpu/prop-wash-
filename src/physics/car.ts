import RAPIER from '@dimforge/rapier3d-compat';
import { Group, Object3D, Quaternion, SpotLight, Vector3, type Scene } from 'three';
import { config } from '../config';
import { paint } from '../loadout';
import { settings } from '../settings';
import { KINDS, vehicleModel } from '../strike/vehicle';
import { terrainHeight } from '../world/terrain';
import { GROUP, type CollisionWorld } from './collision';

export type CarId = keyof typeof config.cars;
export const CAR_IDS = Object.keys(config.cars) as CarId[];

/** The car chosen in the Hangar (the first one if the saved choice is unknown). */
export function carId(): CarId {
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
const GEARS = 5;
/** Extra deceleration with the handbrake full on, as a fraction of the car's footbrake. */
const HANDBRAKE_STOP = 1.15;

const UP = new Vector3(0, 1, 0);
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

/**
 * The car you can drive. Like the drone, its handling is our own code, with
 * Rapier only asked what it would hit:
 *   - Throttle pushes it along at `accel`, tapering to nothing at `topSpeed`;
 *     the brake slows it and, once stopped, reverses. Rolling resistance and
 *     drag slow it when coasting, and gravity pulls it down hills.
 *   - Steering is a bicycle model: turn rate = speed × tan(steer angle) /
 *     wheelbase, with less lock at speed, and never more sideways
 *     acceleration than the tyres' `grip` (past that it just runs wide).
 *   - It sits on whatever is under it (ground, road, roof, car-park deck),
 *     pitched and rolled to the slope from four wheel probes. Off a crest it
 *     flies, under gravity, until it lands.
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
  private spec: (typeof config.cars)[CarId] = config.cars.supercar;
  private readonly half = new Vector3(1, 0.6, 2.3);
  private readonly boxHalf = new Vector3();
  private wheelbase = 2.8;
  private steer = 0;
  private pitch = 0;
  private roll = 0;
  private vy = 0;
  private airborne = false;
  private gas = 0;
  private readonly body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  /** One wide beam from the front of the car, on at night while you drive (at zero otherwise, so the light count never changes). */
  private readonly headlight: SpotLight;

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
    const kind = KINDS[this.spec.kind];
    const shown = this.model?.visible ?? true;
    if (this.model) this.group.remove(this.model);
    this.model = vehicleModel(this.spec.kind, paint(colour));
    this.model.visible = shown;
    this.group.add(this.model);
    this.half.set(...kind.half);
    this.wheelbase = this.half.z * 1.25;
    this.headlight.position.set(0, this.half.y * 0.9, -this.half.z);
    this.headlight.target.position.set(0, -1, -this.half.z - 18);
    this.boxHalf.set(this.half.x, (this.half.y * 2 - CLEARANCE) / 2, this.half.z);
    const enabled = this.collider.isEnabled();
    this.collision.world.removeCollider(this.collider, false);
    this.collider = this.makeCollider();
    this.collider.setEnabled(enabled);
    this.place();
  }

  /** Park it at (x, z) facing `headingDeg`, standing still, on whatever is there. */
  park(x: number, z: number, headingDeg: number): void {
    this.pos.set(x, 0, z);
    this.heading = (headingDeg * Math.PI) / 180;
    this.pos.y = this.floorAt(x, z, 400);
    this.speed = 0;
    this.side = 0;
    this.vy = 0;
    this.steer = 0;
    this.airborne = false;
    this.settle(1);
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
    return this.airborne ? 0 : Math.min(1, Math.max(0, Math.abs(this.side) - 1.5) / 8);
  }

  /** Engine revs 0–1 for the sound: rising through each of five gears. */
  get revs(): number {
    const r = Math.min(0.999, Math.abs(this.speed) / this.spec.topSpeed);
    const inGear = (r * GEARS) % 1;
    return 0.15 + 0.85 * (r < 1 / GEARS ? r * GEARS : 0.35 + 0.65 * inGear);
  }

  /** How hard the engine is working, 0–1. */
  get load(): number {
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

  /** Draw the bodywork or not (hidden from the driver's seat). */
  showBody(on: boolean): void {
    if (this.model) this.model.visible = on;
  }

  setHeadlights(on: boolean, night: boolean): void {
    this.headlight.intensity = on ? config.graphics.night.headlightIntensity : 0;
    // By day the light is left out altogether, so every surface isn't working
    // out a spotlight that adds nothing (it only changes with the time of day).
    this.headlight.visible = night;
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
    const steps = Math.max(1, Math.ceil(dt / MAX_STEP));
    for (let i = 0; i < steps; i++) hardest = Math.max(hardest, this.step(dt / steps, input));
    this.place();
    return hardest;
  }

  private step(dt: number, input: DriveInput | null): number {
    const s = this.spec;
    const gas = input?.gas ?? 0;
    const brake = input?.brake ?? 0;
    const hb = input?.handbrake ?? 0;
    this.gas = gas;
    fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    right.set(Math.cos(this.heading), 0, Math.sin(this.heading));

    // Along the car: engine, brakes, resistance, and the slope.
    let a = 0;
    if (!this.airborne) {
      if (!input) a -= Math.sign(this.speed) * s.brake * 0.8;
      else {
        // With the rear wheels locked, the engine can't push much.
        const drive = 1 - 0.7 * hb;
        if (this.speed > -0.5) a += gas * drive * s.accel * Math.max(0, 1 - this.speed / s.topSpeed);
        else a += gas * s.brake;
        if (this.speed > 0.5) a -= brake * s.brake;
        else if (this.speed > -REVERSE_TOP) a -= brake * REVERSE_ACCEL;
        a -= Math.sign(this.speed) * hb * s.brake * HANDBRAKE_STOP;
      }
      a -= Math.sign(this.speed) * (ROLLING + DRAG * this.speed * this.speed);
      a -= G * Math.sin(this.pitch);
    }
    const before = this.speed;
    this.speed += a * dt;
    // Braking and drag stop it; they don't send it backwards.
    const coasting = !input || (gas < 0.02 && brake < 0.02);
    if ((coasting || brake > 0.02 || hb > 0.02) && before !== 0 && Math.sign(this.speed) !== Math.sign(before) && Math.abs(Math.sin(this.pitch)) < 0.1) this.speed = 0;
    if (coasting && Math.abs(this.speed) < 0.15 && Math.abs(Math.sin(this.pitch)) < 0.1) this.speed = 0;

    // Steering: less lock at speed, and no more turn than the tyres can hold.
    const lock = ((s.maxSteerDeg * Math.PI) / 180) / (1 + Math.abs(this.speed) / 18);
    this.steer += ((input?.steer ?? 0) * lock - this.steer) * Math.min(1, dt * 14);
    // The car's actual motion, which may not be the way it's pointing.
    vel.copy(fwd).multiplyScalar(this.speed).addScaledVector(right, this.side);
    if (!this.airborne) {
      // Handbrake: the back steps out, so the car can turn much harder than the tyres would allow.
      let w = ((this.speed * Math.tan(this.steer)) / this.wheelbase) * (1 + 0.8 * hb);
      const maxW = (s.grip / Math.max(1, Math.abs(this.speed))) * (1 + 1.6 * hb);
      w = Math.max(-maxW, Math.min(maxW, w));
      this.heading += w * dt;
    }
    fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    right.set(Math.cos(this.heading), 0, Math.sin(this.heading));
    // Same motion, seen from the car's new heading; then the tyres scrub off the sideways part.
    this.speed = vel.dot(fwd);
    this.side = vel.dot(right);
    if (!this.airborne) {
      // Locked rear wheels grip sideways much less, but the slide still costs speed.
      const scrub = (s.grip * (1 - 0.6 * hb) + hb * s.brake * HANDBRAKE_STOP * 0.6) * dt;
      this.side = Math.abs(this.side) <= scrub ? 0 : this.side - Math.sign(this.side) * scrub;
    }

    // Move, stopping at (and sliding along) anything in the way.
    move.copy(fwd).multiplyScalar(this.speed * dt).addScaledVector(right, this.side * dt);
    let hit = 0;
    if (this.ghost) this.pos.add(move);
    else if (move.lengthSq() > 1e-10) hit = this.sweep(move);

    // Up and down: stick to the ground, or fly off a crest and fall.
    const ground = this.floorAt(this.pos.x, this.pos.z, this.pos.y + 1.5);
    const ballistic = this.pos.y + this.vy * dt - 0.5 * G * dt * dt;
    if (ballistic > ground + 0.03) {
      this.airborne = true;
      this.pos.y = ballistic;
      this.vy -= G * dt;
    } else {
      // On the ground it moves up and down with the slope under its wheels,
      // not with every little rise under it: stepping up onto a road
      // or a kerb mustn't fling it into the air.
      this.vy = this.airborne ? 0 : this.speed * Math.sin(this.slope);
      this.airborne = false;
      this.pos.y = ground;
    }
    this.settle(dt);
    return hit;
  }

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
    // Something we're driving up onto (a ramp edge): carry on.
    if (n.y > 0.6) {
      this.pos.add(m);
      return 0;
    }
    n.y = 0;
    if (n.lengthSq() < 1e-6) return 0;
    n.normalize();
    this.pos.addScaledVector(m, Math.max(0, hit.toi - 0.02));
    vel.copy(fwd).multiplyScalar(this.speed).addScaledVector(right, this.side);
    const into = -vel.dot(n);
    if (into <= 0) return 0;
    // Lose the part of the motion into the wall (and bounce back a little); keep what runs along it.
    vel.addScaledVector(n, into * 1.25);
    this.speed = vel.dot(fwd);
    this.side = vel.dot(right);
    return into;
  }

  /** Pitch and roll to the ground under the four wheels (eased; held while airborne). */
  private settle(dt: number): void {
    fwd.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    right.set(Math.cos(this.heading), 0, Math.sin(this.heading));
    if (!this.airborne) {
      const lb = this.wheelbase / 2;
      const tw = this.half.x * 0.85;
      const top = this.pos.y + 1.5;
      const front = this.floorAt(this.pos.x + fwd.x * lb, this.pos.z + fwd.z * lb, top);
      const back = this.floorAt(this.pos.x - fwd.x * lb, this.pos.z - fwd.z * lb, top);
      const r = this.floorAt(this.pos.x + right.x * tw, this.pos.z + right.z * tw, top);
      const l = this.floorAt(this.pos.x - right.x * tw, this.pos.z - right.z * tw, top);
      const k = Math.min(1, dt * 14);
      this.slope = Math.atan2(front - back, lb * 2);
      this.pitch += (Math.atan2(front - back, lb * 2) - this.pitch) * k;
      this.roll += (Math.atan2(r - l, tw * 2) - this.roll) * k;
    }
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

  /** Move the model and the solid body to where the car is. */
  private place(): void {
    this.group.position.copy(this.pos).addScaledVector(UP, 0.05);
    this.group.quaternion.copy(this.quat);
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
