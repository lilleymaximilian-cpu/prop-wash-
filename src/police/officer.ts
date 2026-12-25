import { Matrix4, Quaternion, Vector3 } from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { HIP, PARTS, P, solve, type Angles } from '../strike/humanoid';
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
    const f = this.frames[this.look.rifle ? P.rifle : P.armLR]!;
    return this.look.rifle ? out.set(0, 0, -0.55).applyMatrix4(f) : out.set(0, -0.52, -0.062).applyMatrix4(f);
  }

  /** Work out the body for this frame. */
  animate(dt: number): void {
    if (dt > 0) this.phase += dt * (this.speed > 0.2 ? 2.2 + this.speed * 1.75 : 1);
    policePose(this.angles, this.pose, this.phase, this.glance, this.elevation, this.amount);
    const low = this.pose === 'kneel' || this.pose === 'pistolKneel' ? 0.47 : SEATED.has(this.pose) ? HIP - 0.56 : this.pose === 'getIn' ? (HIP - 0.5) * this.amount : 0;
    q.setFromAxisAngle(UP, (-this.heading * Math.PI) / 180);
    const f = this.look.figure;
    this.root.makeRotationFromQuaternion(q).setPosition(this.pos.x, this.pos.y - low * f.build.y, this.pos.z);
    this.root.scale(f.build);
    solve(this.root, this.angles, this.frames);
    this.hitbox.place(this.pos, q, this.frames[P.head]!);
  }

  draw(r: PartRenderer, detail: 0 | 1 | 2): void {
    const out = this.pose === 'pistol' || this.pose === 'pistolKneel' || this.pose === 'pistolWalk';
    drawOfficer(r, this.frames, this.look, out ? this.look.drawn : this.look.figure, detail);
    if (this.kind === 'riot') drawShield(r, this.root);
  }

  get rootMatrix(): Matrix4 {
    return this.root;
  }
}
