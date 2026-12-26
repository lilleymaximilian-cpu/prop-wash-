import { Color, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { HIP, PARTS, P, solve, type Angles } from '../strike/humanoid';
import { cadence, gait, type Footing, type Moving } from '../strike/gait';
import { enlarge, gunHand, joinHand, OPERATOR_SIZE, restHand, WRIST, wristFor } from '../strike/operatorModel';
import { reach } from '../strike/pilot';
import { leftGrip, RIGHT_GRIP } from '../strike/rifle';
import { copsReady, POLICE_RIFLE, type Held } from './bodies';
import { HitBox } from '../strike/hitbox';
import type { PartRenderer } from '../strike/partRenderer';
import { drawOfficer, drawShield } from './draw';
import { officerLook, soldierLook, type OfficerLook } from './look';
import { policePose, type PolicePose } from './poses';
import { POLICE, type OfficerKind } from './config';
import type { Car } from './car';
import type { Leg } from './ways';

export type UnitKind = OfficerKind | 'soldier';
export const KIND_LIST: UnitKind[] = ['patrol', 'sergeant', 'armed', 'riot', 'soldier', 'security'];
/** Every pose an officer can be in, numbered for the network. */
export const POSES: PolicePose[] = ['idle', 'stroll', 'jog', 'flee', 'stand', 'walk', 'run', 'aim', 'kneel', 'type', 'drive', 'chat', 'lean', 'guard', 'pistol', 'pistolKneel', 'pistolWalk', 'order', 'cuff', 'hit', 'shield', 'shieldRun', 'strike', 'getIn'];
const SEATED = new Set<PolicePose>(['type', 'drive']);

export type Duty = 'post' | 'beat' | 'patrol' | 'investigate' | 'chase' | 'arrest' | 'combat' | 'search' | 'return' | 'ride' | 'in' | 'out';

export const specOf = (kind: UnitKind): (typeof POLICE.officers)[OfficerKind] => POLICE.officers[kind === 'soldier' ? 'armed' : kind];

/** On their feet: the legs, hips and swing of the arms come from the same recorded steps as the player's. */
const AFOOT = new Set<PolicePose>(['idle', 'stroll', 'jog', 'flee', 'stand', 'walk', 'run', 'aim', 'pistol', 'pistolWalk', 'order', 'shield', 'shieldRun', 'chat', 'strike', 'hit']);
/** Arms left to swing as they walk. */
const SWING = new Set<PolicePose>(['idle', 'stroll', 'jog', 'flee']);
const PISTOL = new Set<PolicePose>(['pistol', 'pistolKneel', 'pistolWalk']);
const AIMING = new Set<PolicePose>(['aim', 'kneel', ...PISTOL]);
const RIFLE_LEFT = leftGrip(POLICE_RIFLE);
const PISTOL_RIGHT = new Vector3(0.002, -0.006, 0.016);
const PISTOL_LEFT = new Vector3(-0.012, -0.018, 0.004);
const SHOULDERS = [new Vector3(...PARTS[P.armUL]!.pivot), new Vector3(...PARTS[P.armUR]!.pivot)] as const;
const POLES = { aim: [new Vector3(-0.3, -1, 0).normalize(), new Vector3(0.75, -0.6, 0.15).normalize()], low: [new Vector3(-0.5, -1, 0.05).normalize(), new Vector3(0.35, -1, 0.5).normalize()] } as const;
const steps: Moving = { phase: 0, speed: 0, way: 0, moving: 0, low: 0, shuffle: 0, push: 0, bank: 0, slopeF: 0, slopeR: 0, size: 1 };
const walking: Angles = new Float32Array(PARTS.length * 3);
const turn = new Euler();
const eye = new Vector3();
const off = new Vector3();
const inv = new Matrix4();
const gunNow = new Matrix4();
const grown = new Matrix4();
const ONE = new Vector3(1, 1, 1);
const wrists = [new Vector3(), new Vector3()] as const;
const q2 = new Quaternion();
const BATON = new Vector3(0.03, 0.56, 0.03);
const BLACK = new Color(0x111214);
const wrapped = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

const q = new Quaternion();
const UP = new Vector3(0, 1, 0);
const looks = new Map<string, OfficerLook>();
export const lookOf = (kind: UnitKind, seed: number): OfficerLook => {
  const key = `${kind}${seed}`;
  let l = looks.get(key);
  if (!l) looks.set(key, (l = kind === 'soldier' ? soldierLook(seed) : officerLook(kind, seed)));
  return l;
};

/** One officer (or a soldier called in): where they are, what they're doing and how they look doing it. */
export class Officer {
  readonly pos = new Vector3();
  /** Degrees, 0 = −Z, clockwise. */
  heading = 0;
  /** The way they're walking (they can be facing another: backing off with a shield up). */
  course = 0;
  speed = 0;
  hp = 100;
  alive = true;
  duty: Duty = 'patrol';
  /** The player they're after (0 nobody). */
  target = 0;
  look: OfficerLook;
  pose: PolicePose = 'idle';
  /** How far through a one-off pose (0–1). */
  amount = 0;
  /** Which way they aim up or down (rad), and turn their head. */
  elevation = 0;
  glance = 0;
  phase = Math.random() * 6;
  readonly frames: Matrix4[] = PARTS.map(() => new Matrix4());
  private readonly angles: Angles = new Float32Array(PARTS.length * 3);
  private readonly root = new Matrix4();
  readonly hitbox: HitBox;
  /** Moving, eased 0–1, and the feet. */
  private moving = 0;
  private readonly foot: Footing = { drop: 0, toes: [0, 0] };
  /** Changing from one pose to the next: where the last one left them, and how far across they are. */
  private readonly from: Angles = new Float32Array(PARTS.length * 3);
  private last: PolicePose = 'idle';
  private mix = 1;
  private fromDrop = 0;
  private sunk = 0;
  /** What's in their hands, where it is (their own frame, unscaled), and their hands on it. */
  private held: Held = 'none';
  private readonly gunAt = new Vector3();
  private readonly gunTurn = new Quaternion();
  private readonly gun = new Matrix4();
  private readonly hands: [Matrix4, Matrix4] = [new Matrix4(), new Matrix4()];

  // ---- The host's thinking.
  car: Car | null = null;
  sees = false;
  lookIn = Math.random() * 0.4;
  wait = 1;
  /** Slower than the rest to get his gun out, by this many seconds. */
  late = 0;
  burst = 0;
  shots = 0;
  /** A flinch or a baton swing under way (s left, and how long it takes). */
  act: { kind: 'hit' | 'strike'; t: number; len: number; done?: boolean } | null = null;
  t = 0;
  /** Where they're trying to get to. */
  readonly goal = new Vector3();
  goalFor = 0;
  covering = false;
  duck = 0;
  detour = 0;
  /** Where they were when last checked for being wedged, when next to check, and where they're climbing out to. */
  readonly wedge = new Vector3();
  wedgeIn = 3;
  /** Times running they've been found wedged about the same spot. */
  wedged = 0;
  out: { x: number; z: number }[] | null = null;
  /** The last few steps they took (a metre or so apart), to go back by if there's no other way out. */
  readonly steps: { x: number; z: number }[] = [];
  detourIn = 0;
  lastGap = Infinity;
  gapIn = 2;
  scramble = 0;
  /** Time (s) their pose hasn't caught up with yet. */
  owed = 0;
  /** The way round they're following (see ways.ts), where it was to, when they may next ask, and where they were a moment ago. */
  way: Leg[] | null = null;
  readonly wayTo = new Vector3();
  askIn = 0;
  readonly was = new Vector3();
  floor = 0;
  /** Going into the bank after somebody (the rest wait outside), and their way through it. */
  storm = false;
  bankWay: Vector3[] | null = null;
  floorIn = 0;
  shouted = 0;
  deadFor = 0;
  /** Which side they come at you from. */
  readonly flank: number;
  /** Station staff: where they belong. */
  post: { pos: Vector3; heading: number; pose: PolicePose; outside: boolean } | null = null;
  // ---- A guest's copy: where the host has them.
  readonly net = new Vector3();
  netHeading = 0;
  heard = 0;

  constructor(world: RAPIER.World, public id: number, public kind: UnitKind, public seed: number) {
    this.look = lookOf(kind, seed);
    this.hitbox = new HitBox(world);
    this.flank = ((id * 137) % 360) - 180;
  }

  /** Back on duty as someone else. */
  enlist(id: number, kind: UnitKind, seed: number, x: number, y: number, z: number, heading: number): void {
    this.id = id;
    this.kind = kind;
    this.seed = seed;
    this.look = lookOf(kind, seed);
    this.pos.set(x, y, z);
    this.net.copy(this.pos);
    this.floor = y;
    this.heading = this.netHeading = this.course = heading;
    this.hp = specOf(kind).health;
    this.alive = true;
    this.speed = 0;
    this.target = 0;
    this.duty = 'patrol';
    this.wedgeIn = 3;
    this.wedge.set(x, y, z);
    this.out = null;
    this.steps.length = 0;
    this.wedged = 0;
    this.car = null;
    this.act = null;
    this.t = this.shots = this.burst = this.scramble = this.duck = this.deadFor = this.heard = 0;
    this.goalFor = this.askIn = 0;
    this.way = this.bankWay = null;
    this.storm = false;
    this.was.copy(this.pos);
    this.shouted = 0;
    this.sees = this.covering = false;
    this.lastGap = Infinity;
    this.pose = 'idle';
    this.hitbox.setEnabled(true);
  }

  retire(): void {
    this.alive = false;
    this.car = null;
    this.hitbox.setEnabled(false);
  }

  /** In a car: not drawn, can't be hit. */
  get aboard(): boolean {
    return this.duty === 'ride';
  }

  chest(out: Vector3): Vector3 {
    return out.set(this.pos.x, this.pos.y + (this.pose === 'kneel' || this.pose === 'pistolKneel' ? 0.9 : 1.35), this.pos.z);
  }

  muzzle(out: Vector3): Vector3 {
    if (this.held === 'none') return out.set(0, 0.35, -0.3).applyMatrix4(this.frames[P.torso]!);
    return out.set(0, this.held === 'pistol' ? 0.063 : 0, this.held === 'pistol' ? -0.16 : -0.5).applyMatrix4(this.gun);
  }

  /** Work out the body for this frame. */
  animate(dt: number): void {
    const f = this.look.figure;
    const a = this.angles;
    const size = OPERATOR_SIZE * f.build.y;
    this.moving += (Math.min(1, this.speed / 0.8) - this.moving) * (1 - Math.exp(-dt * 9));
    const afoot = AFOOT.has(this.pose);
    if (dt > 0) this.phase += afoot && this.speed > 0.2 ? dt * cadence(this.speed) * Math.PI * 2 : dt;
    if (this.pose !== this.last) {
      this.from.set(a);
      this.fromDrop = this.sunk;
      this.mix = 0;
      this.last = this.pose;
    }
    policePose(a, this.pose, this.phase, this.glance, this.elevation, this.amount);
    let low = this.pose === 'kneel' || this.pose === 'pistolKneel' ? 0.47 : SEATED.has(this.pose) ? HIP - 0.56 : this.pose === 'getIn' ? (HIP - 0.5) * this.amount : 0;
    if (afoot) {
      const s = steps;
      s.phase = this.phase;
      s.speed = this.speed;
      s.moving = this.moving;
      s.way = this.moving > 0.05 ? wrapped(((this.course - this.heading) * Math.PI) / 180) : 0;
      s.low = this.pose === 'shield' || this.pose === 'shieldRun' ? 0.07 : 0;
      s.size = size;
      gait(walking, s, this.foot);
      for (const j of [P.pelvis, P.legUL, P.legLL, P.legUR, P.legLR]) for (let k = j * 3; k < j * 3 + 3; k++) a[k] = walking[k]!;
      const swing = SWING.has(this.pose);
      // The chest leans and turns with the stride on top of whatever else it's doing.
      const t = P.torso * 3;
      const share = swing ? 1 : 0.45;
      a[t] = (swing ? 0 : a[t]!) + walking[t]! * share;
      a[t + 1] = (swing ? 0 : a[t + 1]!) + walking[t + 1]! * share;
      a[t + 2] = (swing ? 0 : a[t + 2]!) + walking[t + 2]! * share;
      const h = P.head * 3;
      a[h] = (swing ? 0 : a[h]!) + walking[h]! * share;
      a[h + 1] = (swing ? this.glance * 0.6 : a[h + 1]!) + walking[h + 1]! * share;
      if (swing) for (const j of [P.armUL, P.armLL, P.armUR, P.armLR]) for (let k = j * 3; k < j * 3 + 3; k++) a[k] = walking[k]!;
      low = this.foot.drop;
    }
    // Shooting stance: side-on, left foot and shoulder leading, the head square to the target.
    if (AIMING.has(this.pose)) {
      const turned = PISTOL.has(this.pose) ? 0.12 : 0.42;
      a[P.torso * 3 + 1] = a[P.torso * 3 + 1]! - a[P.pelvis * 3 + 1]! - turned;
      a[P.torso * 3] = -0.1 + this.elevation * 0.35;
      a[P.head * 3 + 1] = turned;
      a[P.head * 3] = 0.06 + this.elevation * 0.5;
      a[P.head * 3 + 2] = PISTOL.has(this.pose) ? 0 : -0.14;
    }
    this.mix = dt > 0 ? Math.min(1, this.mix + dt / 0.24) : this.mix;
    if (this.mix < 1) {
      const k = smooth(this.mix);
      for (let i = 0; i < a.length; i++) a[i] = this.from[i]! + (a[i]! - this.from[i]!) * k;
      low = this.fromDrop + (low - this.fromDrop) * k;
    }
    this.sunk = low;
    q.setFromAxisAngle(UP, (-this.heading * Math.PI) / 180);
    this.root.makeRotationFromQuaternion(q).setPosition(this.pos.x, this.pos.y - low * f.build.y, this.pos.z);
    this.root.scale(f.build);
    solve(this.root, a, this.frames);
    this.hold(dt);
    this.hitbox.place(this.pos, q, this.frames[P.head]!);
  }

  /** Put whatever they're carrying where it goes, and both hands on it. */
  private hold(dt: number): void {
    const arms = [this.frames[P.armLL]!, this.frames[P.armLR]!] as const;
    const pistol = PISTOL.has(this.pose);
    const held: Held = this.kind === 'riot' ? 'baton' : this.look.rifle && this.pose !== 'drive' && this.pose !== 'getIn' && this.pose !== 'type' ? 'rifle' : pistol ? 'pistol' : 'none';
    const fresh = held !== this.held;
    this.held = held;
    if (!copsReady() || !this.look.figure.cop || held === 'none' || held === 'baton') {
      restHand(0, arms[0], this.hands[0]);
      restHand(1, arms[1], this.hands[1]);
      if (held === 'rifle') this.gun.copy(this.frames[P.rifle]!);
      else if (held === 'pistol') this.gun.copy(arms[1]).multiply(gunNow.makeRotationX(-Math.PI / 2).setPosition(0, -0.32, 0));
      return;
    }
    const aimed = AIMING.has(this.pose);
    inv.copy(this.root).invert();
    if (aimed) {
      q2.setFromEuler(turn.set(this.elevation, 0, 0));
      eye.set(0.03, 0.148, -0.09).applyMatrix4(this.frames[P.head]!).applyMatrix4(inv);
      off.set(0, held === 'pistol' ? -0.084 : -0.082, held === 'pistol' ? -0.42 : -0.24).applyQuaternion(q2).add(eye);
    } else {
      const quick = this.speed > 2.4;
      q2.setFromEuler(quick ? turn.set(0.5, 0.85, 0.2, 'YXZ') : turn.set(-0.52, 0.5, 0, 'YXZ'));
      turn.order = 'XYZ';
      off.set(quick ? 0.06 : 0.11, quick ? 0.27 : 0.26, quick ? -0.27 : -0.24).applyMatrix4(this.frames[P.torso]!).applyMatrix4(inv);
    }
    const k = fresh || dt <= 0 ? 1 : 1 - Math.exp(-dt * 14);
    this.gunAt.lerp(off, k);
    this.gunTurn.slerp(q2, k);
    this.gun.compose(this.gunAt, this.gunTurn, ONE).premultiply(this.root);
    // Bring each wrist to where the grip puts it.
    const torso = this.frames[P.torso]!;
    inv.copy(torso).invert();
    const [left, right] = this.hands;
    const poles = aimed ? POLES.aim : POLES.low;
    gunHand(this.gun, false, right);
    wristFor(1, right, eye.copy(held === 'pistol' ? PISTOL_RIGHT : RIGHT_GRIP).applyMatrix4(this.gun), wrists[1]).applyMatrix4(inv);
    off.copy(held === 'pistol' ? PISTOL_LEFT : RIFLE_LEFT);
    for (let i = 0; ; i++) {
      gunHand(this.gun, false, left);
      wristFor(0, left, eye.copy(off).applyMatrix4(this.gun), wrists[0]).applyMatrix4(inv);
      if (held === 'pistol' || i > 8 || wrists[0].distanceTo(SHOULDERS[0]) < 0.31 + WRIST - 0.004) break;
      off.z += 0.025;
    }
    reach(this.angles, P.armUR, P.armLR, SHOULDERS[1], wrists[1], poles[1], WRIST);
    reach(this.angles, P.armUL, P.armLL, SHOULDERS[0], wrists[0], poles[0], WRIST);
    solve(this.root, this.angles, this.frames);
    joinHand(0, arms[0], left);
    joinHand(1, arms[1], right);
  }

  draw(r: PartRenderer, detail: 0 | 1 | 2): void {
    const cop = this.look.figure.cop;
    enlarge(this.pos, grown);
    const drew = !!cop && r.pushCop(cop, this.frames, this.hands, { trigger: this.held === 'rifle' || this.held === 'pistol', toes: AFOOT.has(this.pose) ? this.foot.toes : null, seated: SEATED.has(this.pose), grown }, this.held, gunNow.multiplyMatrices(grown, this.gun));
    if (!drew) drawOfficer(r, this.frames, this.look, PISTOL.has(this.pose) ? this.look.drawn : this.look.figure, detail);
    if (this.kind === 'riot') {
      drawShield(r, this.root);
      if (drew) {
        // The baton, out of the top and bottom of the right fist.
        gunNow.multiplyMatrices(grown, this.hands[1]).multiply(inv.makeRotationX(0.2)).multiply(inv.makeTranslation(0, 0.13, 0)).scale(BATON);
        r.pushShape('cyl', gunNow, BLACK);
      }
    }
  }

  get rootMatrix(): Matrix4 {
    return this.root;
  }
}
