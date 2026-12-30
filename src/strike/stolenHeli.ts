import RAPIER from '@dimforge/rapier3d-compat';
import { Group, Quaternion, Vector3, type Scene } from 'three';
import { GROUP, type CollisionWorld } from '../physics/collision';
import { SearchLight } from '../police/searchLight';
import { P_LAMP, P_MAST, P_TAIL, policeHeli, policeRotor, policeSigns, policeTailRotor } from '../world/structures/policeHeli';
import { MAST_TOP, TAIL_ROTOR, helicopterBody, mainRotor, tailRotor } from '../world/structures/helicopter';
import { DoorGun } from './doorGun';
import { HeliModel } from './heliModel';
import { terrainHeight } from '../world/terrain';

/**
 * A helicopter anyone can climb into and fly: the army's, parked on the
 * second pad at the base, and the police one on the roof of their station. Arcade handling, like a game helicopter rather than a
 * simulator: it spools its rotor up for a few seconds, then the left stick
 * tilts it (and it flies the way it leans), the right stick turns it, and
 * the triggers take it up and down. Let go of the sticks and it slows to a
 * hover by itself. Touch down gently and it lands; hit something hard (or
 * the ground too fast) and it blows up. A wreck, or one left away from the
 * pad for a few minutes, comes back to the pad.
 *
 * In co-op it's one helicopter for everyone: whoever flew it last sends where
 * it is, and everyone else's copy follows.
 */

/** What the pilot asks for, each -1..1. */
export interface HeliInput {
  /** Left / right (+ = right): roll and slide that way. */
  moveX: number;
  /** Forward / back (+ = forward): nose down and fly forward. */
  moveY: number;
  /** Turn (+ = right). */
  yaw: number;
  /** Up / down (+ = up). */
  climb: number;
}

/** Its state for co-op: position, yaw, pitch, roll, rotor (0–1), wrecked. */
export interface HeliSync {
  p: [number, number, number];
  y: number;
  a: number;
  r: number;
  s: number;
  w: number;
  /** Someone's at the controls. */
  o: number;
  /** Velocity (m/s), to carry it on smoothly between updates. */
  v?: [number, number, number];
  /** Player in the gunner's seat (0: empty). */
  g?: number;
  /** Its searchlight's on (the police one), or its ramp's up (the transport). */
  l?: number;
  /** Players sat in the back (the transport), 0 for an empty seat. */
  b?: number[];
}

type Box = readonly [half: readonly [number, number, number], centre: readonly [number, number, number]];
/** The three sorts: their models, collision box (half-size, and its centre in the model), and where the door gun's mounted. */
const KINDS = {
  army: {
    id: 'gunship', radius: 7, twin: false,
    label: 'HELICOPTER', body: helicopterBody, rotor: mainRotor, tail: tailRotor, mast: MAST_TOP, tailAt: TAIL_ROTOR,
    half: new Vector3(1.15, 1.3, 6.2), centre: new Vector3(0, 2.1, 3.0), mount: null, hollow: null, agile: 1,
  },
  police: {
    id: null, radius: 5.2, twin: false,
    label: 'POLICE HELICOPTER', body: policeHeli, rotor: policeRotor, tail: policeTailRotor, mast: P_MAST, tailAt: P_TAIL,
    half: new Vector3(1.05, 1.25, 4.6), centre: new Vector3(0, 1.27, 1.9), mount: new Vector3(0.98, 1.5, 0.35), hollow: null, agile: 1,
  },
  /** The big transport: slow and heavy, no guns but the one in the door, and you can walk (or drive something small) up its ramp. */
  lifter: {
    id: 'lifter', radius: 6.6, twin: true,
    label: 'TRANSPORT HELICOPTER', body: helicopterBody, rotor: mainRotor, tail: tailRotor, mast: MAST_TOP, tailAt: TAIL_ROTOR,
    half: new Vector3(1.5, 1.75, 5.6), centre: new Vector3(0, 1.8, -0.6), mount: new Vector3(1.42, 1.62, -1.9), agile: 0.72,
    // Solid in the nose, then a floor, two sides and a roof with the rear pylon on it.
    hollow: [
      [[1.25, 1.3, 1.85], [0, 1.85, -4.35]], [[1.2, 0.1, 2.7], [0, 0.75, 0.15]], [[0.2, 1.2, 3.75], [1.3, 1.8, 1.25]], [[0.2, 1.2, 3.75], [-1.3, 1.8, 1.25]],
      [[1.3, 0.12, 3.75], [0, 3.08, 1.25]], [[0.55, 1.0, 1.4], [0, 4.1, 4.3]],
    ] as readonly Box[],
  },
} as const;
export type HeliKind = keyof typeof KINDS;
/** The transport's ramp: where it's hinged, its length, and how far it swings, down and up (rad). */
const RAMP = { y: 0.84, z: 2.86, long: 2.6, down: 0.33, up: -1.3 };
/** Places in the back of the transport (hip points): on the benches down both sides. */
export const CABIN: readonly (readonly [number, number, number])[] = [[-1.0, 1.36, 0.6], [1.0, 1.36, 0.9]];
/** Seconds to spool the rotor up from stopped. */
const SPOOL_UP = 3.2;
const SPOOL_DOWN = 7;
/** Most the stick tilts it (rad), and how hard a tilt pushes (× g). */
const MAX_PITCH = 0.38;
const MAX_ROLL = 0.32;
const PUSH = 2.3;
/** Air drag on the way it's moving (1/s): with the stick held it settles at about 55 m/s; let go and it brakes to a hover. */
const DRAG = 0.15;
const BRAKE = 0.55;
/** Climb / sink rate at full trigger (m/s), and turn rate at full stick (rad/s). */
const CLIMB = 11;
const TURN = 1.5;
/** Hitting anything faster than this (m/s, into the surface) wrecks it. */
const CRASH_SPEED = 11;
/** Seconds a wreck burns before a new one is on the pad, and how long one sits empty away from the pad before it's brought back. */
const WRECK_SEC = 12;
const ABANDON_SEC = 150;
const G = 9.81;

const cabinQ = new Quaternion();
const cabinP = new Vector3();
const cabinD = new Vector3();
const UP = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const tmp = new Vector3();
const from = new Vector3();
const to = new Vector3();
const yawQ = new Quaternion();
const qa = new Quaternion();
const qb = new Quaternion();

export class StolenHeli {
  readonly group = new Group();
  /** Its collider (so you can't walk or drive through it), and any more it has. */
  readonly handle: number;
  readonly extra = new Set<number>();
  readonly vel = new Vector3();
  /** Heading (rad): 0 faces −Z (north), + turns left. */
  yaw: number;
  /** Rotor speed, 0 (stopped) to 1 (flying speed). */
  spool = 0;
  /** Sat on the ground (or a roof). */
  landed = true;
  wrecked = false;
  /** Player flying it now (0: nobody, or not known); in co-op, whose copy everyone follows. */
  holder = 0;
  /** Seconds since the holder's last update (co-op). */
  heardFor = 0;
  /** Another player is sat at the controls (co-op). */
  occupied = false;
  /** Player in the front (gunner's) seat, 0 for nobody (co-op). */
  gunner = 0;
  /** Players sat in the back, 0 for an empty seat (co-op, the transport). */
  readonly cabin = [0, 0];
  /** Its searchlight (the police one): switched on, for after dark. On the transport the same switch works the ramp: true is up. */
  lit = false;
  night = false;
  private readonly light: SearchLight | null;
  /** Seconds until this copy's next update goes out (co-op). */
  sendIn = 0;
  /** How another player last aimed the door gun, and whether they're firing it (co-op). */
  readonly aimed: { yaw: number; pitch: number; firing: boolean; heard: number } = { yaw: 0.25, pitch: -0.35, firing: false, heard: 0 };
  /** The gun on the right-hand side, which the gunner works. */
  readonly doorGun = new DoorGun();
  /** Where the holder's copy is, carried on by its velocity between their updates (co-op). */
  private readonly target = new Vector3();
  private readonly targetVel = new Vector3();
  private targetYaw = 0;

  private readonly model: HeliModel;
  private readonly rigid: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly ramp: RAPIER.Collider | null = null;
  private rampAt = RAMP.down;
  private pitch = 0;
  private roll = 0;
  private turn = 0;
  private rotorAngle = 0;
  private tailAngle = 0;
  private wreckFor = 0;
  private emptyFor = 0;
  private fire: { stop(): void } | null = null;
  private readonly fireAt = new Vector3();

  constructor(
    scene: Scene,
    private readonly collision: CollisionWorld,
    private readonly home: Vector3,
    private readonly homeYaw: number,
    private readonly fx: { blast(at: Vector3, size: number): void; burn(at: Vector3, size: number): { stop(): void } },
    readonly kind: HeliKind = 'army',
  ) {
    const k = KINDS[kind];
    this.group.userData.tracked = true;
    this.yaw = homeYaw;
    this.model = new HeliModel(k.id, k, 0, k.radius, k.twin);
    this.group.add(this.model.group, this.doorGun.group);
    if (kind === 'police') this.group.add(...policeSigns());
    if (k.mount) this.doorGun.group.position.copy(k.mount);
    this.light = kind === 'police' ? new SearchLight(scene) : null;
    scene.add(this.group);
    const world = collision.world;
    this.rigid = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    const solid = ([h, c]: Box) => world.createCollider(RAPIER.ColliderDesc.cuboid(...h).setTranslation(...c).setCollisionGroups(GROUP.vehicle), this.rigid);
    const boxes: readonly Box[] = k.hollow ?? [[k.half.toArray(), k.centre.toArray()]];
    this.collider = solid(boxes[0]!);
    for (const b of boxes.slice(1)) this.extra.add(solid(b).handle);
    if (k.hollow) {
      this.ramp = solid([[1.05, 0.05, RAMP.long / 2], [0, RAMP.y, RAMP.z + RAMP.long / 2]]);
      this.extra.add(this.ramp.handle);
    }
    this.handle = this.collider.handle;
    this.toPad();
  }

  get label(): string {
    return KINDS[this.kind].label;
  }

  /** Only the army's carries a chain gun and rockets. */
  get armed(): boolean {
    return this.kind === 'army';
  }

  get pos(): Vector3 {
    return this.group.position;
  }

  /** Ground speed (m/s). */
  get speed(): number {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  /** Is it sat on its pad, as left? */
  get atHome(): boolean {
    return !this.wrecked && this.landed && this.pos.distanceTo(this.home) < 3;
  }

  /** Point `local` (model space) in the world. */
  local(x: number, y: number, z: number, out: Vector3): Vector3 {
    return out.set(x, y, z).applyMatrix4(this.group.matrixWorld);
  }

  /** How far `p` is from its door (the side of the cockpit). */
  doorGap(p: Vector3): number {
    if (this.wrecked) return Infinity;
    const l = tmp.copy(p).applyMatrix4(this.inverse());
    // (The transport: anywhere along its side, or inside it.)
    const big = this.kind === 'lifter';
    const dx = Math.max(0, Math.abs(l.x) - (big ? 1.5 : 1.2));
    const dz = Math.max(0, Math.abs(l.z + (big ? 1.2 : 1.5)) - (big ? 4.2 : 2.5));
    const dy = Math.max(0, Math.abs(l.y - 1.6) - 1.6);
    return Math.hypot(dx, dy, dz);
  }

  /** Back on its pad, whole, rotor stopped. */
  toPad(): void {
    this.fire?.stop();
    this.fire = null;
    this.wrecked = false;
    this.landed = true;
    this.spool = 0;
    this.vel.set(0, 0, 0);
    this.pitch = this.roll = this.turn = 0;
    this.yaw = this.homeYaw;
    this.wreckFor = 0;
    this.emptyFor = 0;
    this.pos.copy(this.home);
    this.lit = false;
    this.model.wreck(false);
    this.place();
  }

  /**
   * Fly it for `dt` with `input` (null: nobody at the controls; the rotor
   * winds down, and in the air it falls). Returns the speed it hit something
   * at this frame (0 if nothing).
   */
  update(dt: number, input: HeliInput | null): number {
    if (dt <= 0) return 0;
    this.heardFor += dt;
    if (this.wrecked) {
      this.spool = Math.max(0, this.spool - dt / 2);
      this.spinRotors(dt);
      if (this.landed) {
        this.wreckFor += dt;
        if (this.wreckFor >= WRECK_SEC) this.toPad();
        return 0;
      }
      // Falling: no lift at all.
      this.vel.y -= G * dt;
      this.move(dt);
      return 0;
    }
    // Spool the rotor up with someone at the controls; down without.
    this.spool = input ? Math.min(1, this.spool + dt / SPOOL_UP) : Math.max(0, this.spool - dt / SPOOL_DOWN);
    // Lift comes in over the top of the spool-up.
    const power = Math.max(0, Math.min(1, (this.spool - 0.6) / 0.4));
    const i = input ?? { moveX: 0, moveY: 0, yaw: 0, climb: 0 };
    const flying = !this.landed;
    // Tilt towards the stick (only in the air: on the ground it sits level).
    const agile = KINDS[this.kind].agile;
    const k = Math.min(1, dt * 3 * agile);
    const pitchT = flying ? i.moveY * MAX_PITCH * power : 0;
    const rollT = flying ? i.moveX * MAX_ROLL * power : 0;
    this.pitch += (pitchT - this.pitch) * k;
    this.roll += (rollT - this.roll) * k;
    // Turn (also on the ground once the rotor's turning).
    this.turn += ((this.spool > 0.5 ? -i.yaw * TURN * agile : 0) - this.turn) * Math.min(1, dt * 4 * agile);
    this.yaw += this.turn * dt;
    if (flying) {
      // It flies the way it leans.
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      const af = Math.tan(this.pitch) * G * PUSH * agile;
      const ar = Math.tan(this.roll) * G * PUSH * agile;
      this.vel.x += (fx * af + rx * ar) * dt;
      this.vel.z += (fz * af + rz * ar) * dt;
      const idle = Math.abs(i.moveX) < 0.1 && Math.abs(i.moveY) < 0.1;
      const drag = Math.exp(-(idle ? BRAKE : DRAG) * dt);
      this.vel.x *= drag;
      this.vel.z *= drag;
      // Up and down: with full power it holds the climb rate asked for; without, it sinks under gravity.
      this.vel.y += ((i.climb * CLIMB * (0.35 + 0.65 * agile) - this.vel.y) * 2.2 * power - G * (1 - power)) * dt;
      this.emptyFor = 0;
    } else {
      this.vel.set(0, 0, 0);
      // Lifting off: trigger up with the rotor at speed.
      if (power > 0.95 && i.climb > 0.1) {
        this.landed = false;
        this.vel.y = i.climb * 3;
      }
      // Left somewhere (not on its pad), with nobody in it: brought back after a while.
      if (!input && !this.atHome && (this.emptyFor += dt) > ABANDON_SEC) this.toPad();
    }
    const hit = flying || !this.landed ? this.move(dt) : 0;
    this.spinRotors(dt);
    this.place();
    return hit;
  }

  /** Follow another player's copy (co-op): jumps there, smoothed a little. */
  follow(s: HeliSync, player: number): void {
    this.holder = player;
    this.heardFor = 0;
    this.occupied = s.o === 1;
    this.gunner = Number.isInteger(s.g) ? (s.g as number) : 0;
    this.lit = s.l === 1;
    for (let c = 0; c < 2; c++) this.cabin[c] = Number.isInteger(s.b?.[c]) ? s.b![c]! : 0;
    const wasWrecked = this.wrecked;
    this.target.set(...s.p);
    if (Array.isArray(s.v)) this.targetVel.set(...s.v);
    else this.targetVel.set(0, 0, 0);
    this.targetYaw = s.y;
    if (this.target.distanceTo(this.pos) > 30) {
      this.pos.copy(this.target);
      this.yaw = s.y;
    }
    this.pitch = s.a;
    this.roll = s.r;
    this.spool = s.s;
    this.landed = true;
    this.emptyFor = 0;
    if (s.w && !wasWrecked) this.wreck(false);
    else if (!s.w && wasWrecked) this.toPad();
    this.place();
  }

  /** Another player has it (co-op): only the rotors turn here, and its place comes from their updates. */
  coast(dt: number): void {
    this.heardFor += dt;
    // Carry the last known position on at its speed (for half a second at most), and ease towards it.
    if (this.heardFor < 0.5) this.target.addScaledVector(this.targetVel, dt);
    const k = Math.min(1, dt * 10);
    this.pos.lerp(this.target, k);
    let dy = this.targetYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * k;
    this.vel.copy(this.targetVel);
    this.spinRotors(dt);
    this.place();
  }

  /** Nobody's heard from whoever had it: this copy carries on by itself (falling, if it was in the air). */
  release(): void {
    this.holder = 0;
    this.occupied = false;
    this.gunner = 0;
    this.cabin.fill(0);
    if (!this.atHome) this.landed = false;
  }

  /** Its state, for the others in co-op. */
  sync(occupied: boolean): HeliSync {
    const r = (v: number) => Math.round(v * 100) / 100;
    return { p: [r(this.pos.x), r(this.pos.y), r(this.pos.z)], y: r(this.yaw), a: r(this.pitch), r: r(this.roll), s: r(this.spool), w: this.wrecked ? 1 : 0, o: occupied ? 1 : 0, v: [r(this.vel.x), r(this.vel.y), r(this.vel.z)], g: this.gunner, l: this.lit ? 1 : 0, ...(this.kind === 'lifter' ? { b: [...this.cabin] } : {}) };
  }

  /** Blow it up where it is (`boom`: with the explosion; a co-op copy that's told it's gone has already had one). */
  wreck(boom = true): void {
    if (this.wrecked) return;
    this.wrecked = true;
    this.wreckFor = 0;
    this.lit = false;
    this.model.wreck(true);
    this.local(0, 2.5, 0.5, this.fireAt);
    if (boom) this.fx.blast(this.fireAt.clone(), 7);
    this.fire = this.fx.burn(this.fireAt, 3.5);
  }

  /** Move by its velocity, sweeping its body so it can't pass through anything: land on what's below, crash into what's hard. */
  private move(dt: number): number {
    yawQ.setFromAxisAngle(UP, this.yaw);
    from.copy(KINDS[this.kind].centre).applyQuaternion(yawQ).add(this.pos);
    to.copy(from).addScaledVector(this.vel, dt);
    const hit = this.collision.sweepBox(KINDS[this.kind].half, from, to, yawQ, this.collider, this.rigid);
    if (!hit) {
      this.pos.addScaledVector(this.vel, dt);
      // Nothing below for a moment after take-off is fine; check we're not sat on something already.
      return 0;
    }
    // toi is the fraction of this step's motion before contact.
    const len = to.distanceTo(from);
    const t = Math.max(0, Math.min(1, hit.toi - 0.02 / Math.max(len, 1e-6)));
    this.pos.addScaledVector(this.vel, dt * t);
    const into = -this.vel.dot(hit.normal);
    if (into > CRASH_SPEED && !this.wrecked) {
      this.wreck();
      if (hit.normal.y > 0.6) this.landed = true;
      this.vel.set(0, 0, 0);
      return into;
    }
    if (hit.normal.y > 0.6 && this.vel.y <= 0.5) {
      // Touched down on something flat enough.
      this.landed = true;
      this.vel.set(0, 0, 0);
      this.pitch = this.roll = 0;
      return into > 3 ? into : 0;
    }
    // Glanced off a wall: lose the speed going into it, keep the rest.
    this.vel.addScaledVector(hit.normal, Math.max(0, into) * 1.3);
    return into > 3 ? into : 0;
  }

  /** What it shows every frame, wherever it is: the door gun (on the police one, only with somebody on it) and the searchlight, out ahead of it. */
  show(dt: number, manned: boolean): void {
    this.doorGun.group.visible = !this.wrecked && (this.kind !== 'police' || manned);
    this.moveRamp(dt);
    if (!this.light) return;
    const on = this.lit && this.night && !this.wrecked && this.spool > 0.5;
    this.local(...P_LAMP, from);
    let aim: Vector3 | null = null;
    if (on) {
      const ahead = 9 + Math.min(26, Math.max(0, this.pos.y - terrainHeight(this.pos.x, this.pos.z)) * 0.7);
      aim = to.set(this.pos.x - Math.sin(this.yaw) * ahead, 0, this.pos.z - Math.cos(this.yaw) * ahead);
      aim.y = terrainHeight(aim.x, aim.z);
      // A roof in the way takes the light instead.
      tmp.copy(aim).sub(from);
      const len = tmp.length();
      const hit = this.collision.rayStatic(from, tmp.divideScalar(len), len - 1);
      if (hit !== null) aim.copy(from).addScaledVector(tmp, hit);
    }
    this.light.shine(dt, from, aim);
  }

  /** From a point stood in the cabin, how far along `dir` (up to `max`) its walls, floor or roof are; null if it isn't in there. */
  cabinWall(from: Vector3, dir: Vector3, max: number): number | null {
    if (this.kind !== 'lifter' || from.distanceToSquared(this.pos) > 64) return null;
    const q = cabinQ.copy(this.group.quaternion).invert();
    const p = cabinP.copy(from).sub(this.group.position).applyQuaternion(q);
    const d = cabinD.copy(dir).applyQuaternion(q);
    const [x, lo, hi, front] = [1.02, 0.95, 2.72, -2.4];
    // (The back's open with the ramp down.)
    const back = this.lit ? 2.7 : 9;
    if (Math.abs(p.x) > x || p.y < lo || p.y > hi || p.z < front || p.z > 2.9) return null;
    let t = max;
    if (Math.abs(d.x) > 1e-4) t = Math.min(t, (Math.sign(d.x) * x - p.x) / d.x);
    if (Math.abs(d.y) > 1e-4) t = Math.min(t, ((d.y > 0 ? hi : lo) - p.y) / d.y);
    if (Math.abs(d.z) > 1e-4) t = Math.min(t, ((d.z > 0 ? back : front) - p.z) / d.z);
    return Math.max(0, t);
  }

  /** The transport's ramp, on its way up or down. */
  private moveRamp(dt: number): void {
    if (!this.ramp) return;
    const want = this.lit && !this.wrecked ? RAMP.up : RAMP.down;
    if (want === this.rampAt && this.rampSet) return;
    this.rampSet = true;
    const d = want - this.rampAt;
    this.rampAt += Math.sign(d) * Math.min(Math.abs(d), dt * 0.9);
    const piece = this.model.army?.pieces.get('ramp');
    if (piece) piece.rotation.x = this.rampAt;
    qa.setFromAxisAngle(X, this.rampAt);
    tmp.set(0, 0, RAMP.long / 2).applyQuaternion(qa);
    this.ramp.setTranslationWrtParent({ x: 0, y: RAMP.y + tmp.y, z: RAMP.z + tmp.z });
    this.ramp.setRotationWrtParent(qa);
  }
  private rampSet = false;

  private spinRotors(dt: number): void {
    this.rotorAngle += this.spool * (this.kind === 'lifter' ? 20 : 28) * dt;
    this.tailAngle += this.spool * 70 * dt;
    this.model.spin(this.rotorAngle, this.tailAngle, this.spool);
  }

  private place(): void {
    this.group.quaternion.setFromAxisAngle(UP, this.yaw).multiply(qa.setFromAxisAngle(X, -this.pitch)).multiply(qb.setFromAxisAngle(Z, -this.roll));
    this.group.updateMatrixWorld();
    this.rigid.setNextKinematicTranslation(this.pos);
    this.rigid.setNextKinematicRotation(this.group.quaternion);
  }

  private inverse() {
    return this.group.matrixWorld.clone().invert();
  }
}
