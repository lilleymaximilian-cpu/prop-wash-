import RAPIER from '@dimforge/rapier3d-compat';
import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { config } from '../config';
import { GROUP } from '../physics/collision';
import { terrainHeight } from '../world/terrain';
import { HIP, JUMPER_PARTS, P, PARTS, newAngles, partMatrix, pose, smokeDrinkLift, solve, type PartColour, type PoseKind } from './humanoid';
import type { PartRenderer } from './partRenderer';

/**
 * Who someone is:
 *   enemy     armed soldier, worth points
 *   civilian  unarmed bystander, counted as a civilian casualty (no points)
 *   vip       unarmed high-value target in a rainbow jumper, worth extra points
 *   special   the special target outside the off-licence: short and stocky,
 *             long black coat, smoking and drinking; worth the most
 */
export type Side = 'enemy' | 'civilian' | 'vip' | 'special';

/**
 * Where a person is. `y` is an absolute floor height (a watchtower platform,
 * a balcony); without it they stand on the terrain.
 *   guard   stands at a spot facing `heading`, looking around (`act` to smoke, or smoke and drink)
 *   patrol  walks back and forth between a and b
 *   crew    rides in a vehicle (positioned by the vehicle each frame)
 */
export type Post =
  | { kind: 'guard'; side: Side; x: number; z: number; y?: number; heading: number; act?: 'smoke' | 'smokeDrink' }
  | { kind: 'patrol'; side: Side; a: [number, number]; b: [number, number]; y?: number }
  | { kind: 'crew'; side: 'enemy' };

const SKIN = [0xe0b896, 0xc69a72, 0x9a6b4a, 0x6b4630];
const UNIFORM: Record<PartColour, number> = {
  uniform: 0x59603a,
  vest: 0x464b2b,
  skin: 0,
  helmet: 0x3e4328,
  boot: 0x3a3e27,
  rifle: 0x1a1a1a,
};
const SHIRTS = [0x3d5a80, 0x9c2f2f, 0xd8d4c8, 0x2f6b4a, 0x6b4f8a, 0xc98b2b, 0x333338, 0x7a8a99];
const TROUSERS = [0x2b3445, 0x4a3d2e, 0x5c5c5c, 0x1f2328, 0x6d6450];
const HAIR = [0x2a1d14, 0x4a3020, 0x111111, 0x8a6a3a, 0x9a9a9a];
const DYED_HAIR = [0xff4fb3, 0x3fa9ff, 0x46e06a, 0xa04fff, 0xff8a2a];
const RAINBOW = [0xe0302c, 0xf28a1e, 0xf4d63a, 0x3fae4a, 0x2f6fd0, 0x7a3fb0];
const COAT = 0x1e1e22;
/** Body proportions (x = width, y = height, z = depth) per side: the special target is short and stocky. */
const BUILD: Record<Side, [number, number, number]> = { enemy: [1, 1, 1], civilian: [1, 1, 1], vip: [1, 1, 1], special: [1.18, 0.86, 1.2] };
/** Blast-soaked parts are tinted towards this. */
const BLOOD = new Color(0x5a0808);

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] ?? list[0]!;

/** Colour bands for every part: one colour for a plain part, several for stripes (bottom to top). */
function dress(side: Side): number[][] {
  const skin = pick(SKIN);
  if (side === 'enemy') {
    // Small per-soldier shade variation so a squad doesn't look cloned.
    const shade = 0.9 + Math.random() * 0.2;
    return PARTS.map((p) => [p.colour === 'skin' ? skin : new Color(UNIFORM[p.colour]).multiplyScalar(shade).getHex()]);
  }
  if (side === 'special') {
    // Long black coat down to the knees, black hair, dark trousers and shoes.
    return PARTS.map((_, i) => {
      switch (i) {
        case P.head: return [skin];
        case P.helmet: return [0x0b0b0b];
        case P.legLL: case P.legLR: return [0x26262a];
        default: return [COAT];
      }
    });
  }
  const shirt = pick(SHIRTS);
  const trousers = pick(TROUSERS);
  const hair = side === 'vip' ? pick(DYED_HAIR) : pick(HAIR);
  const shortSleeves = Math.random() < 0.4;
  return PARTS.map((_, i) => {
    if (side === 'vip' && JUMPER_PARTS.has(i)) return RAINBOW;
    switch (i) {
      case P.head: return [skin];
      case P.helmet: return [hair];
      case P.torso: case P.armUL: case P.armUR: return [shirt];
      case P.armLL: case P.armLR: return [shortSleeves ? skin : shirt];
      case P.legLL: case P.legLR: return [Math.random() < 0.5 ? trousers : 0x2a2a2a];
      default: return [trousers];
    }
  });
}

const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const q = new Quaternion();
const m = new Matrix4();
const tmp = new Vector3();
const hand = new Vector3();
const propQ = new Quaternion();
const tilt = new Quaternion();
const X = new Vector3(1, 0, 0);
const propScale = new Vector3();
const prop = new Matrix4();

/** Props for the smoke-and-drink pose: a plastic cup of something brown, and a cigarette. */
const CUP = { size: [0.085, 0.11, 0.085] as const, colour: new Color(0xe9eef0) };
const DRINK = { size: [0.072, 0.012, 0.072] as const, colour: new Color(0x5a3515) };
const CIGARETTE = { size: [0.012, 0.012, 0.085] as const, colour: new Color(0xf2efe6) };
const EMBER = { size: [0.014, 0.014, 0.014] as const, colour: new Color(0xff6a1a) };

/** A soldier, civilian or VIP: posed with forward kinematics while alive (see humanoid.ts). */
export class Person {
  alive = true;
  /** Seconds since death (for respawning). */
  deadFor = 0;
  readonly side: Side;
  /** Carries a rifle (soldiers only). */
  readonly armed: boolean;
  /** Body proportions (width, height, depth) relative to a standard figure. */
  readonly build: Vector3;
  /** World frames of each part's pivot, updated by update() or seat(). */
  readonly frames = PARTS.map(() => new Matrix4());
  /** Current colour bands per part (bloodied on death). */
  readonly paint: Color[][];
  /** Collider handle of the hit capsule, or −1 for crew (the vehicle's collider covers them). */
  readonly handle: number;

  private readonly basePaint: Color[][];
  private readonly angles = newAngles();
  private readonly root = new Matrix4();
  private readonly pos = new Vector3();
  private heading = 0;
  private phase = Math.random() * 6;
  private target = 1;
  private readonly lookSeed = Math.random() * 10;
  private kind: PoseKind = 'stand';
  private readonly body: RAPIER.RigidBody | null = null;
  private readonly collider: RAPIER.Collider | null = null;

  constructor(
    world: RAPIER.World,
    readonly post: Post,
  ) {
    this.side = post.side;
    this.armed = post.side === 'enemy';
    this.build = new Vector3(...BUILD[post.side]);
    this.basePaint = dress(post.side).map((bands) => bands.map((c) => new Color(c)));
    this.paint = this.basePaint.map((bands) => bands.map((c) => c.clone()));
    if (post.kind !== 'crew') {
      this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
      this.collider = world.createCollider(
        RAPIER.ColliderDesc.capsule(0.55, 0.3).setTranslation(0, 0.9, 0).setCollisionGroups(GROUP.soldier),
        this.body,
      );
      this.handle = this.collider.handle;
    } else this.handle = -1;
    this.revive();
  }

  /** Back to the post, alive and unhurt. */
  revive(): void {
    this.alive = true;
    this.deadFor = 0;
    this.paint.forEach((bands, i) => bands.forEach((c, j) => c.copy(this.basePaint[i]![j]!)));
    this.collider?.setEnabled(true);
    const p = this.post;
    if (p.kind === 'guard') {
      this.pos.set(p.x, p.y ?? terrainHeight(p.x, p.z), p.z);
      this.heading = p.heading;
    } else if (p.kind === 'patrol') {
      this.pos.set(p.a[0], 0, p.a[1]);
      this.target = 1;
    }
  }

  /** Dead: stop being hittable, and stain the parts nearest the blast. */
  kill(soak: number): void {
    this.alive = false;
    this.deadFor = 0;
    this.collider?.setEnabled(false);
    this.paint.forEach((bands, i) => {
      const amount = Math.random() < soak || (i === P.head && soak > 0.5) ? 0.5 + Math.random() * 0.4 : 0;
      if (amount) for (const c of bands) c.lerp(BLOOD, amount);
    });
  }

  /** Walk, turn and look around. Crew are moved by their vehicle via seat(). */
  update(dt: number, time: number): void {
    const p = this.post;
    if (!this.alive || p.kind === 'crew') return;
    let kind: PoseKind = this.armed ? 'stand' : p.kind === 'guard' && p.act ? p.act : 'idle';
    let look = 0.5 * Math.sin(time * 0.35 + this.lookSeed);
    if (kind === 'smoke' || kind === 'smokeDrink') this.phase += dt * 0.9;
    if (p.kind === 'patrol') {
      const [tx, tz] = this.target ? p.b : p.a;
      tmp.set(tx - this.pos.x, 0, tz - this.pos.z);
      const dist = tmp.length();
      if (dist < 0.3) this.target = 1 - this.target;
      else {
        const speed = this.armed ? config.strike.walkSpeed : config.strike.civilianWalkSpeed;
        const step = Math.min(dist, speed * dt);
        this.pos.addScaledVector(tmp.normalize(), step);
        this.heading = Math.atan2(tmp.x, -tmp.z) / DEG;
        this.phase += step * 3.2;
        kind = this.armed ? 'walk' : 'stroll';
        look *= 0.3;
      }
      this.pos.y = p.y ?? terrainHeight(this.pos.x, this.pos.z);
    }
    this.kind = kind;
    pose(this.angles, kind, this.phase, look);
    this.root.compose(this.pos, q.setFromAxisAngle(UP, -this.heading * DEG), this.build);
    solve(this.root, this.angles, this.frames);
    this.body?.setNextKinematicTranslation(this.pos);
    this.body?.setNextKinematicRotation(q);
  }

  /** Sit in a vehicle: `vehicle` is its world matrix, `hip` the seat's hip point in vehicle coordinates. */
  seat(vehicle: Matrix4, hip: [number, number, number]): void {
    pose(this.angles, 'sit', 0, 0.3 * Math.sin(performance.now() / 2300 + this.lookSeed));
    this.root.multiplyMatrices(vehicle, m.makeTranslation(hip[0], hip[1] - HIP, hip[2]));
    this.kind = 'sit';
    solve(this.root, this.angles, this.frames);
  }

  /** Centre of the chest, for blast distance and line of sight. */
  chest(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.frames[P.torso]!).add(tmp.set(0, 0.25, 0).applyQuaternion(q.setFromRotationMatrix(this.frames[P.torso]!)));
  }

  draw(r: PartRenderer): void {
    this.frames.forEach((f, i) => {
      if (i === P.rifle && !this.armed) return;
      r.pushBands(partMatrix(i, f, m), this.paint[i]!);
    });
    if (this.kind === 'smokeDrink') this.drawProps(r);
  }

  /**
   * Cup in the left hand, kept upright except when tipped towards the mouth for
   * a sip; cigarette in the right hand, pointing out from the fingers.
   */
  private drawProps(r: PartRenderer): void {
    const { sip } = smokeDrinkLift(this.phase);
    propQ.setFromAxisAngle(UP, -this.heading * DEG).multiply(tilt.setFromAxisAngle(X, 1.1 * sip));
    hand.set(0, -0.33, -0.06).applyMatrix4(this.frames[P.armLL]!);
    r.push(prop.compose(hand, propQ, propScale.set(...CUP.size)), CUP.colour);
    hand.add(tmp.set(0, CUP.size[1] / 2 - 0.012, 0).applyQuaternion(propQ));
    r.push(prop.compose(hand, propQ, propScale.set(...DRINK.size)), DRINK.colour);

    const f = this.frames[P.armLR]!;
    r.push(prop.multiplyMatrices(f, m.makeTranslation(0, -0.33, -0.06).scale(propScale.set(...CIGARETTE.size))), CIGARETTE.colour);
    r.push(prop.multiplyMatrices(f, m.makeTranslation(0, -0.33, -0.105).scale(propScale.set(...EMBER.size))), EMBER.colour);
  }
}

