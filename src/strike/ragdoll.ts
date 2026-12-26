import RAPIER from '@dimforge/rapier3d-compat';
import { Color, Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { GROUP } from '../physics/collision';
import { P, PARTS } from './humanoid';
import { extraMatrix, type Figure } from './figure';
import { copSolo, copsReady } from '../police/bodies';
import { cutOperator, operatorReady, restHand, type OperatorBody } from './operatorModel';
import { bossReady } from '../zombies/bossBody';
import type { PartRenderer } from './partRenderer';
import { SLICE_MATERIAL, sliceBox, sliceSolids, type Solid } from './slice';
import { config } from '../config';

/** How a body is thrown: away from `origin` at up to `speed` m/s. */
export interface Throw {
  origin: Vector3;
  speed: number;
  /** Detach some limbs (a blast right on top of them). */
  gib: boolean;
  /** Chance each limb comes off when `gib` (default 0.5). */
  gibChance?: number;
  /** Velocity every part starts with on top of the throw (jumping out of a moving car). */
  carry?: Vector3;
  /**
   * Killed by a round (or a punch or bite): no throw. They collapse under
   * their own weight from where they stood; see Shot. `origin` and `speed`
   * are then ignored.
   */
  shot?: Shot;
}

/**
 * What killed them, for the collapse: where the round hit, which way it was
 * going, and with what. Sent once over the network, so every screen builds
 * the same fall.
 */
export interface Shot {
  point: Vector3;
  /** The round's path (any length; only its direction is used). Zero: no push at all. */
  dir: Vector3;
  /** Gun id (strike/loadout WEAPONS), or 'rifle' (soldiers), 'punch', 'bite', 'other'. */
  weapon: string;
  /** The living body's velocity at death (m/s): running, they crumple forward; mid-air, they keep falling. */
  carry?: Vector3;
  /** The katana: the plane the blade went through (its unit normal), through `point`. The body comes apart along it. */
  cut?: Vector3;
}

/** Where on the body a round landed: decides how they go down. */
export type Zone = 'head' | 'neck' | 'chest' | 'stomach' | 'arm' | 'leg';

const WEAPON_IDS = ['other', 'smg', 'carbine', 'battle', 'lmg', 'shotgun', 'sniper', 'launcher', 'rifle', 'punch', 'bite', 'katana'];

/** A Shot as ten numbers for the network: point, direction, carry, gun (and three more for a blade's cut). */
export function packShot(s: Shot): number[] {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const c = s.carry;
  return [r(s.point.x), r(s.point.y), r(s.point.z), r(s.dir.x), r(s.dir.y), r(s.dir.z), r(c?.x ?? 0), r(c?.y ?? 0), r(c?.z ?? 0), Math.max(0, WEAPON_IDS.indexOf(s.weapon)), ...(s.cut ? [r(s.cut.x), r(s.cut.y), r(s.cut.z)] : [])];
}

/** Back from packShot; null if it isn't one. */
export function unpackShot(a: unknown): Shot | null {
  if (!Array.isArray(a) || (a.length !== 10 && a.length !== 13) || !a.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const n = a as number[];
  const cut = n.length === 13 ? new Vector3(n[10], n[11], n[12]) : undefined;
  return { cut: cut && cut.lengthSq() > 0.5 ? cut.normalize() : undefined, point: new Vector3(n[0], n[1], n[2]), dir: new Vector3(n[3], n[4], n[5]), carry: new Vector3(n[6], n[7], n[8]), weapon: WEAPON_IDS[n[9]!] ?? 'other' };
}

const pos = new Vector3();
const rot = new Quaternion();
const scl = new Vector3();
const centre = new Matrix4();
const m = new Matrix4();
const dir = new Vector3();
const off = new Vector3();
const extra = new Matrix4();
const ONE = new Vector3(1, 1, 1);
const right = new Vector3();
const inv = new Matrix4();
const qp = new Quaternion();
const qc = new Quaternion();
const qr = new Quaternion();
const qt = new Quaternion();
const qs = new Quaternion();
const err = new Vector3();
const wrel = new Vector3();
const n = new Vector3();

/**
 * How far each ball joint may turn from standing (rad), in the parent part's
 * frame: pitch about its X axis [min, max], roll about Z (±) and twist about
 * the bone (±). For legs and arms, +pitch swings them forward; for the
 * torso and head, −pitch bends forward. Knees and elbows are hinges, limited
 * in humanoid.ts.
 */
interface Limit {
  pitch: [number, number];
  roll: number;
  twist: number;
}
const LIMITS: Partial<Record<number, Limit>> = {
  [P.torso]: { pitch: [-1.25, 0.35], roll: 0.45, twist: 0.5 },
  [P.head]: { pitch: [-0.8, 0.6], roll: 0.55, twist: 1.0 },
  [P.armUL]: { pitch: [-0.9, 2.7], roll: 2.4, twist: 1.3 },
  [P.armUR]: { pitch: [-0.9, 2.7], roll: 2.4, twist: 1.3 },
  [P.legUL]: { pitch: [-0.45, 2.0], roll: 0.7, twist: 0.5 },
  [P.legUR]: { pitch: [-0.45, 2.0], roll: 0.7, twist: 0.5 },
};

/** Mass (kg) of each part, from config. */
function massOf(i: number): number {
  const k = config.strike.ragdoll.mass;
  switch (i) {
    case P.pelvis: return k.pelvis;
    case P.torso: return k.torso;
    case P.head: return k.head;
    case P.helmet: return k.helmet;
    case P.armUL: case P.armUR: return k.upperArm;
    case P.armLL: case P.armLR: return k.lowerArm;
    case P.legUL: case P.legUR: return k.upperLeg;
    case P.legLL: case P.legLR: return k.lowerLeg;
    default: return k.rifle;
  }
}

/** A repeatable 0..1 from a number, so every screen varies a death the same way. */
function hash(x: number): number {
  const s = Math.sin(x * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Parts per body: a part cut in two has its second half this far on in the body list. */
const N = PARTS.length;
/** The two halves of a cut part slide off each other (and rest on the world like any debris). */
const HALF_GROUPS = [(0x0040 << 16) | 0x0085, (0x0080 << 16) | 0x0045] as const;
const half3 = new Vector3();
const cutN = new Vector3();
const LIMP = { limp: true };

const inBody = new Vector3();
const pi = new Vector3();
const pq = new Quaternion();
/** A part's moment of inertia (kg·m²) about world axis `axis` (unit). */
function inertia(b: RAPIER.RigidBody, axis: Vector3): number {
  const r = b.rotation();
  const f = b.principalInertiaLocalFrame();
  pq.set(r.x, r.y, r.z, r.w).multiply(qc.set(f.x, f.y, f.z, f.w)).invert();
  inBody.copy(axis).applyQuaternion(pq);
  const k = b.principalInertia();
  pi.set(k.x, k.y, k.z);
  return Math.max(1e-4, inBody.x * inBody.x * pi.x + inBody.y * inBody.y * pi.y + inBody.z * inBody.z * pi.z);
}

/** Child part's rotation in its parent part's frame. */
function relative(parent: RAPIER.RigidBody, child: RAPIER.RigidBody, out: Quaternion): Quaternion {
  const a = parent.rotation();
  const b = child.rotation();
  qc.set(b.x, b.y, b.z, b.w);
  return out.set(a.x, a.y, a.z, a.w).invert().multiply(qc);
}

/**
 * A dead person: one Rapier rigid body per body part, joined like a skeleton
 * (ball joints at hips, shoulders, neck and waist; limited hinges at knees and
 * elbows), starting exactly in the pose the soldier died in.
 */
export class Ragdoll {
  age = 0;
  /** Where the killing round landed (null: thrown by a blast). For the dev test panel. */
  readonly zone: Zone | null = null;
  /** One body per part (null for a part they don't have, an unarmed person's rifle), then the second halves of parts cut in two. */
  private bodies: (RAPIER.RigidBody | null)[] = [];
  /** Cut by a blade: the pieces of every part it went through (add to the scene), or null. */
  readonly pieces: Group | null = null;
  private readonly pieceOf: (Mesh | null)[] = [];
  /** A sculpted soldier cut in two: each half, and which physics body each of its parts follows. */
  private halves: { body: OperatorBody; follow: [number, Matrix4][] }[] | null = null;
  private readonly shown = PARTS.map(() => new Matrix4());
  private readonly fists: [Matrix4, Matrix4] = [new Matrix4(), new Matrix4()];
  /** Ball joints held inside their limits each step: child part, parent part. */
  private readonly limited: [number, number][] = [];
  /** Joints the legs' last strength holds to their starting pose (child, parent, start rotation child-in-parent). */
  private readonly held: [number, number, Quaternion][] = [];
  /** How long that strength lasts (s). */
  private holdFor = 0;
  /** Starting distance between each joined pair of parts (for stats()). */
  private readonly gaps: [number, number, Vector3, Vector3][] = [];
  private settled = false;
  private still = 0;
  private asleep = false;

  constructor(
    private readonly world: RAPIER.World,
    frames: Matrix4[],
    private readonly paint: Color[][],
    armed: boolean,
    /** Body shape, as the living person had (build, per-part bulk, extras). */
    private readonly figure: Figure,
    t: Throw,
  ) {
    const cfg = config.strike.ragdoll;
    const build = figure.build;
    const shot = t.shot;
    // A shot body starts exactly where it stood: if a foot is a little into
    // the ground (posed feet aren't exact), lift the whole body clear first so
    // the physics doesn't pop it up out of the floor.
    let lift = 0;
    if (shot) {
      const hip = pos.setFromMatrixPosition(frames[P.pelvis]!);
      const hitFloor = world.castRay(new RAPIER.Ray({ x: hip.x, y: hip.y + 0.2, z: hip.z }, { x: 0, y: -1, z: 0 }), 3, true, undefined, GROUP.debris);
      if (hitFloor) {
        const floor = hip.y + 0.2 - hitFloor.timeOfImpact;
        let low = Infinity;
        PARTS.forEach((p, i) => {
          if (p.joint === 'loose') return;
          m.copy(frames[i]!).multiply(centre.makeTranslation(...p.center));
          const e = m.elements;
          const b = figure.bulk[i]!;
          const half = [(p.size[0] * build.x * b.x) / 2, (p.size[1] * build.y * b.y) / 2, (p.size[2] * build.z * b.z) / 2];
          // Lowest corner: centre minus each axis' reach downwards.
          const reach = Math.abs(e[1]!) * half[0]! + Math.abs(e[5]!) * half[1]! + Math.abs(e[9]!) * half[2]!;
          low = Math.min(low, e[13]! - reach);
        });
        lift = Math.max(0, Math.min(0.2, floor + 0.004 - low));
      }
    }

    const cut = shot?.cut;
    const sculpted = operatorReady(figure.body) || (!!figure.cop && copsReady());
    if (cut && shot) {
      // The blade goes through them wherever they are (a crawling zombie's chest is well below a standing cut).
      const mid = new Vector3(...PARTS[P.torso]!.center).applyMatrix4(frames[P.torso]!);
      const miss = cut.dot(off.copy(mid).sub(shot.point));
      if (Math.abs(miss) > 0.2) shot.point.addScaledVector(cut, miss - Math.sign(miss) * 0.08);
    }
    this.bodies = new Array<RAPIER.RigidBody | null>(cut ? N * 2 : N).fill(null);
    if (cut) this.pieces = new Group();
    /** Which side of the blade each part (or, cut in two, its first half) is on: 0 the side the normal points to. */
    const side: (0 | 1)[] = PARTS.map(() => 0);
    const split: boolean[] = PARTS.map(() => false);

    PARTS.forEach((p, i) => {
      const bulk = figure.bulk[i]!;
      if (i === P.rifle && !armed) return;
      // Body origin at the box centre, oriented like the part.
      m.copy(frames[i]!).multiply(centre.makeTranslation(...p.center));
      m.decompose(pos, rot, scl);
      const hx = (p.size[0] * build.x * bulk.x) / 2;
      const hy = (p.size[1] * build.y * bulk.y) / 2;
      const hz = (p.size[2] * build.z * bulk.z) / 2;
      let halves: { points: Float32Array | null; mass: number; group: number }[] = [{ points: null, mass: 1, group: GROUP.debris }];
      if (cut && shot) {
        // The plane in this part's own frame.
        cutN.copy(cut).applyQuaternion(qc.copy(rot).invert());
        const d = cut.dot(off.copy(shot.point).sub(pos));
        const r = sliceBox(half3.set(hx, hy, hz), cutN, d);
        side[i] = r.share >= 0.5 ? 0 : 1;
        // Only a sliver off: leave it whole. The rifle never cuts.
        if (r.share > 0.07 && r.share < 0.93 && i !== P.rifle) {
          split[i] = true;
          side[i] = 0;
          halves = [0, 1].map((k) => ({ points: r.points[k]!, mass: k ? 1 - r.share : r.share, group: HALF_GROUPS[k]! }));
          if (!sculpted) sliceSolids(this.solids(i), cutN, d).forEach((g, k) => {
            const mesh = new Mesh(g, SLICE_MATERIAL);
            mesh.castShadow = mesh.receiveShadow = true;
            mesh.matrixAutoUpdate = false;
            this.pieceOf[i + k * N] = mesh;
            this.pieces!.add(mesh);
          });
        }
      }
      halves.forEach((half, k) => {
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(pos.x, pos.y + lift, pos.z)
          .setRotation(rot)
          .setLinearDamping(shot ? cfg.linearDamping : 0.05)
          .setAngularDamping(shot ? cfg.angularDamping : 1.2)
          .setCcdEnabled(true),
      );
      const desc = ((half.points && RAPIER.ColliderDesc.convexHull(half.points)) ?? RAPIER.ColliderDesc.cuboid(hx, hy, hz))
        .setFriction(half.points ? 0.35 : shot ? cfg.friction : 0.9)
        .setRestitution(shot ? cfg.restitution : 0.05)
        .setCollisionGroups(half.group);
      // Real weights (about 80 kg in all), whatever the box sizes.
      desc.setMass(massOf(i) * half.mass);
      world.createCollider(desc, body);
      this.bodies[i + k * N] = body;
      if (shot) {
        // Only the speed the living body already had: no throw, no spin.
        const c = shot.carry;
        if (c) body.setLinvel({ x: c.x, y: c.y, z: c.z }, true);
        return;
      }
      // A blast: thrown outward and up, harder the closer to it, with a little spin.
      dir.copy(pos).sub(t.origin);
      const d = Math.max(0.3, dir.length());
      dir.normalize();
      const speed = t.speed * (0.75 + 0.5 * Math.random());
      const c = t.carry;
      body.setLinvel({ x: dir.x * speed + (c?.x ?? 0), y: dir.y * speed + speed * 0.45 + (c?.y ?? 0), z: dir.z * speed + (c?.z ?? 0) }, true);
      const spin = (speed / d) * 0.25;
      body.setAngvel({ x: (Math.random() - 0.5) * spin, y: (Math.random() - 0.5) * spin, z: (Math.random() - 0.5) * spin }, true);
      });
    });

    PARTS.forEach((p, i) => {
      if (p.joint === 'root' || p.joint === 'loose') return;
      if (t.gib && !shot && p.limb && Math.random() < (t.gibChance ?? 0.5)) return;
      // Cut through: the joint stays with the halves on its own side, and parts on opposite sides come apart.
      let ci: number = i;
      let pi_: number = p.parent;
      if (cut && shot) {
        const at = cut.dot(off.setFromMatrixPosition(frames[i]!).sub(shot.point)) >= 0 ? 0 : 1;
        const k = split[i] && split[p.parent] ? at : split[i] ? side[p.parent]! : side[i]!;
        if (!split[i] && !split[p.parent] && side[i] !== side[p.parent]) return;
        if (split[i]) ci += k * N;
        if (split[p.parent]) pi_ += k * N;
      }
      const child = this.bodies[ci];
      if (!child) return;
      const parent = PARTS[p.parent]!;
      // Joint point in each body's own frame: the child's pivot, relative to each box centre.
      const a1 = { x: (p.pivot[0] - parent.center[0]) * build.x, y: (p.pivot[1] - parent.center[1]) * build.y, z: (p.pivot[2] - parent.center[2]) * build.z };
      const a2 = { x: -p.center[0] * build.x, y: -p.center[1] * build.y, z: -p.center[2] * build.z };
      const data = p.joint === 'hinge' ? RAPIER.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 }) : RAPIER.JointData.spherical(a1, a2);
      const joint = world.createImpulseJoint(data, this.bodies[pi_]!, child, true);
      // Limits only take effect when set on the created joint (not on its JointData).
      if (p.limits && joint instanceof RAPIER.RevoluteImpulseJoint) joint.setLimits(p.limits[0], p.limits[1]);
      // Joined parts may overlap (a broad torso and its arms); they mustn't push each other apart.
      joint.setContactsEnabled(false);
      if (LIMITS[i]) this.limited.push([ci, pi_]);
      this.gaps.push([ci, pi_, new Vector3(a2.x, a2.y, a2.z), new Vector3(a1.x, a1.y, a1.z)]);
    });

    if (shot && cut) {
      if (sculpted) this.halve(frames, shot.point, cut, side, split);
      this.zone = 'stomach';
      this.fallApart(frames, shot, cut, side, split);
    } else if (shot) this.zone = this.hit(frames, shot);
  }

  /**
   * Cut a sculpted soldier: each half is his whole body trimmed at the blade.
   * Where a half has no body for a part (it's all on the other side), that
   * part's skin follows the nearest one it does have, as it was joined.
   */
  private halve(frames: Matrix4[], point: Vector3, cut: Vector3, side: (0 | 1)[], split: boolean[]): void {
    const bodies = cutOperator(this.figure.body ?? copSolo(this.figure.cop!)!, frames, point, cut);
    if (!bodies) return;
    this.halves = bodies.map((body, k) => {
      const has = PARTS.map((_, i) => i !== P.rifle && (split[i]! || side[i] === k));
      const follow = PARTS.map((_, i): [number, Matrix4] => {
        let near = i;
        if (!has[i]) {
          let best = Infinity;
          has.forEach((ok, j) => {
            const d = ok ? off.setFromMatrixPosition(frames[j]!).distanceTo(pos.setFromMatrixPosition(frames[i]!)) : Infinity;
            if (d < best) {
              best = d;
              near = j;
            }
          });
        }
        return [split[near]! ? near + k * N : near, new Matrix4().copy(frames[near]!).invert().multiply(frames[i]!)];
      });
      this.pieces!.add(body.mesh);
      return { body, follow };
    });
  }

  /** Where part `i`'s joint frame is now, from physics body `at` (its own, or a stand-in's). */
  private frameOf(at: number, out: Matrix4): Matrix4 {
    const b = this.bodies[at];
    if (!b) return out;
    const t = b.translation();
    const q = b.rotation();
    out.compose(pos.set(t.x, t.y, t.z), rot.set(q.x, q.y, q.z, q.w), ONE);
    return out.multiply(centre.makeTranslation(off.set(...PARTS[at % N]!.center).negate()));
  }

  /** Everything part `i` is drawn from, in its box-centre frame, for cutting. */
  private solids(i: number): Solid[] {
    const p = PARTS[i]!;
    const { build, bulk, extras, shapes } = this.figure;
    const whole = new Matrix4().makeScale(p.size[0] * build.x * bulk[i]!.x, p.size[1] * build.y * bulk[i]!.y, p.size[2] * build.z * bulk[i]!.z);
    const bands = this.paint[i]!;
    const out: Solid[] = [];
    const k = bands.length;
    bands.forEach((colour, b) => {
      const local = whole.clone().multiply(new Matrix4().makeTranslation(0, -0.5 + (b + 0.5) / k, 0)).multiply(new Matrix4().makeScale(1, 1 / k, 1));
      out.push({ shape: shapes?.[i], local, colour, inside: 'none' });
    });
    out.push({ shape: shapes?.[i], local: whole, colour: bands[0]!, inside: i === P.helmet ? 'stuff' : 'flesh', faceOnly: true });
    for (const e of extras) if (e.part === i) out.push({ shape: e.shape, local: extraMatrix(e, new Matrix4(), off.set(...p.center), build), colour: e.colour, inside: 'stuff' });
    return out;
  }

  /**
   * Cut in two: no throw. What's above the blade slides off the way it was
   * going and tips over; what's below stands a moment longer on its last
   * strength, then the knees go. Cut from the top down, the halves peel apart.
   */
  private fallApart(frames: Matrix4[], shot: Shot, cut: Vector3, side: (0 | 1)[], split: boolean[]): void {
    const flat = Math.abs(cut.y);
    const upper = cut.y >= 0 ? 0 : 1;
    dir.copy(shot.dir).setY(0);
    if (dir.lengthSq() > 1e-6) dir.normalize();
    const axis = right.set(dir.z, 0, -dir.x); // tipping over towards `dir`
    // Flat across the ground between the halves, for a cut from the top down.
    const away = n.copy(cut).setY(0);
    if (away.lengthSq() > 1e-6) away.normalize();
    const fwd = off.set(-away.z, 0, away.x);
    this.bodies.forEach((b, j) => {
      if (!b) return;
      const i = j % N;
      const s = split[i] ? (j >= N ? 1 : 0) : side[i]!;
      const v = b.linvel();
      const out = (s === 0 ? 1 : -1) * (1 - flat);
      const top = s === upper ? flat : 0;
      b.setLinvel({ x: v.x + away.x * out * 0.75 + dir.x * top * 1.15, y: v.y, z: v.z + away.z * out * 0.75 + dir.z * top * 1.15 }, true);
      b.setAngvel({ x: axis.x * top * 1.6 - fwd.x * out * 0.9, y: 0, z: axis.z * top * 1.6 - fwd.z * out * 0.9 }, true);
    });
    // The legs hold for a moment, then buckle.
    right.setFromMatrixColumn(frames[P.pelvis]!, 0).normalize();
    this.holdFor = 0.4 * flat;
    for (const [c, p] of this.gaps) {
      const i = c % N;
      if (i < P.legUL || i > P.legLR) continue;
      const bc = this.bodies[c];
      const bp = this.bodies[p];
      if (!bc || !bp) continue;
      if (this.holdFor > 0.1) this.held.push([c, p, relative(bp, bc, new Quaternion())]);
      this.spin(c, right, (i === P.legUL || i === P.legUR ? 1 : -0.8) * 0.5);
    }
  }

  /**
   * The round lands: one push on the part it hit, at the hit point, along its
   * path (never upwards). Then, by where it hit, how the body lets go.
   */
  private hit(frames: Matrix4[], shot: Shot): Zone {
    const cfg = config.strike.ragdoll;
    const { part, zone } = this.locate(frames, shot.point);
    const seed = shot.point.x * 7.1 + shot.point.y * 3.3 + shot.point.z * 5.7;
    const vary = (k: number) => 1 + cfg.vary * (hash(seed + k) * 2 - 1);
    // The body's own right (from the pelvis), for knees and the waist.
    right.setFromMatrixColumn(frames[P.pelvis]!, 0).normalize();

    dir.copy(shot.dir);
    if (dir.y > 0) dir.y = 0;
    if (dir.lengthSq() > 1e-8) {
      dir.normalize().multiplyScalar((cfg.impulse[shot.weapon] ?? cfg.impulse.other!) * cfg.zone[zone] * vary(1));
      const b = this.bodies[part];
      b?.applyImpulseAtPoint({ x: dir.x, y: dir.y, z: dir.z }, { x: shot.point.x, y: shot.point.y, z: shot.point.z }, true);
      // A round through the head knocks the helmet askew too.
      if (zone === 'head') this.bodies[P.helmet]?.applyImpulse({ x: dir.x * 0.12, y: 0, z: dir.z * 0.12 }, true);
    }

    // The knees give: thighs swing forward, shins back, so the hips sink straight down.
    const buckle = cfg.buckle * vary(2);
    const legHit = zone === 'leg' ? (part === P.legUL || part === P.legLL ? 'L' : 'R') : '';
    for (const [thigh, shin, side] of [[P.legUL, P.legLL, 'L'], [P.legUR, P.legLR, 'R']] as const) {
      const k = legHit === side ? 2.2 : legHit ? 0.5 : 1;
      this.spin(thigh, right, buckle * k);
      this.spin(shin, right, -buckle * k * 0.8);
    }
    // Hit low: the waist folds over.
    if (zone === 'stomach') this.spin(P.torso, right, -cfg.fold * vary(3));

    // A moment of strength left in the legs (and waist) before they go; none for the head or neck.
    const [lo, hi] = cfg.hold[zone] ?? [0, 0];
    this.holdFor = lo + (hi - lo) * hash(seed + 4);
    if (this.holdFor > 0) {
      const joints: [number, number][] = [[P.torso, P.pelvis]];
      if (legHit !== 'L') joints.push([P.legUL, P.pelvis], [P.legLL, P.legUL]);
      if (legHit !== 'R') joints.push([P.legUR, P.pelvis], [P.legLR, P.legUR]);
      for (const [c, p] of joints) {
        const bc = this.bodies[c];
        const bp = this.bodies[p];
        if (!bc || !bp) continue;
        this.held.push([c, p, relative(bp, bc, new Quaternion())]);
      }
    }
    return zone;
  }

  /** Which part the round hit, and where on the body that counts as. */
  private locate(frames: Matrix4[], point: Vector3): { part: number; zone: Zone } {
    const { build, bulk } = this.figure;
    let best: number = P.torso;
    let bestD = Infinity;
    let local = new Vector3();
    PARTS.forEach((p, i) => {
      if (p.joint === 'loose' || !this.bodies[i]) return;
      m.copy(frames[i]!).multiply(centre.makeTranslation(...p.center));
      inv.copy(m).invert();
      const l = off.copy(point).applyMatrix4(inv);
      const b = bulk[i]!;
      // Distance outside the box (0 inside).
      const dx = Math.max(0, Math.abs(l.x) - (p.size[0] * build.x * b.x) / 2);
      const dy = Math.max(0, Math.abs(l.y) - (p.size[1] * build.y * b.y) / 2);
      const dz = Math.max(0, Math.abs(l.z) - (p.size[2] * build.z * b.z) / 2);
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
        local = l.clone();
      }
    });
    const h = (PARTS[best]!.size[1] * build.y) / 2;
    let zone: Zone;
    if (best === P.head) zone = local.y < -h * 0.55 ? 'neck' : 'head';
    else if (best === P.torso) zone = local.y > h * 0.75 ? 'neck' : local.y < -h * 0.15 ? 'stomach' : 'chest';
    else if (best === P.pelvis) zone = 'stomach';
    else if (best >= P.legUL && best <= P.legLR) zone = 'leg';
    else zone = 'arm';
    return { part: best, zone };
  }

  /** Add a spin (rad/s) about `axis` to one part. */
  private spin(i: number, axis: Vector3, rate: number): void {
    const b = this.bodies[i];
    if (!b) return;
    const w = b.angvel();
    b.setAngvel({ x: w.x + axis.x * rate, y: w.y + axis.y * rate, z: w.z + axis.z * rate }, true);
  }

  /**
   * Before each physics step: keep the neck, waist, shoulders and hips inside
   * their range, hold the legs for their last moment of strength, then let
   * the body settle and sleep once it's still.
   */
  update(dt: number): void {
    if (dt <= 0 || this.asleep || !this.bodies.length) return;
    const cfg = config.strike.ragdoll;
    for (const [c, p] of this.limited) this.limit(c, p, dt);
    if (this.holdFor > 0 && this.held.length) {
      const tone = Math.max(0, 1 - this.age / this.holdFor);
      if (tone > 0) for (const [c, p, start] of this.held) this.hold(c, p, start, tone, dt);
    }
    // Slowing to a stop: thicker drag, so it settles without sliding; then sleep.
    if (!this.zone) return;
    let fastest = 0;
    for (const b of this.bodies) {
      if (!b) continue;
      const v = b.linvel();
      fastest = Math.max(fastest, Math.hypot(v.x, v.y, v.z));
    }
    if (!this.settled && this.age > 0.4 && fastest < cfg.settleSpeed) {
      this.settled = true;
      for (const b of this.bodies) {
        b?.setLinearDamping(cfg.settleLinearDamping);
        b?.setAngularDamping(cfg.settleAngularDamping);
      }
    }
    this.still = fastest < cfg.sleepSpeed ? this.still + dt : 0;
    // Settled and only small rolls left for a while: done.
    if (this.settled && (this.still > cfg.sleepAfter || (this.age > 4.5 && fastest < cfg.sleepSpeed * 4))) {
      this.asleep = true;
      for (const b of this.bodies) b?.sleep();
    }
  }

  /** Push a ball joint back inside its range: change the two parts' spins, shared by weight. */
  private limit(c: number, p: number, dt: number): void {
    const bc = this.bodies[c];
    const bp = this.bodies[p];
    const L = LIMITS[c % N];
    if (!bc || !bp || !L || (bc.isSleeping() && bp.isSleeping())) return;
    relative(bp, bc, qr);
    // Twist about the bone (Y), and the swing that's left.
    qt.set(0, qr.y, 0, qr.w).normalize();
    const twist = 2 * Math.atan2(qt.y, qt.w);
    qs.copy(qr).multiply(qt.clone().invert());
    if (qs.w < 0) qs.set(-qs.x, -qs.y, -qs.z, -qs.w);
    const ang = 2 * Math.acos(Math.min(1, qs.w));
    const sn = Math.sqrt(Math.max(1e-9, 1 - qs.w * qs.w));
    const pitch = (qs.x / sn) * ang;
    const roll = (qs.z / sn) * ang;
    // How far past the limit on each axis (parent's frame).
    const ex = pitch > L.pitch[1] ? pitch - L.pitch[1] : pitch < L.pitch[0] ? pitch - L.pitch[0] : 0;
    const ez = Math.abs(roll) > L.roll ? roll - Math.sign(roll) * L.roll : 0;
    const ey = Math.abs(twist) > L.twist ? twist - Math.sign(twist) * L.twist : 0;
    if (!ex && !ey && !ez) return;
    const r = bp.rotation();
    qp.set(r.x, r.y, r.z, r.w);
    // Swing back about the parent's axes; twist back about the bone itself.
    err.set(ex, 0, ez).applyQuaternion(qp);
    if (ey) {
      const cr = bc.rotation();
      err.add(off.set(0, ey, 0).applyQuaternion(qc.set(cr.x, cr.y, cr.z, cr.w)));
    }
    void dt;
    this.correct(bc, bp, err, 4, true);
  }

  /** The legs' last strength: pull the joint back toward where it started, fading out. */
  private hold(c: number, p: number, start: Quaternion, tone: number, dt: number): void {
    const bc = this.bodies[c];
    const bp = this.bodies[p];
    if (!bc || !bp) return;
    relative(bp, bc, qr);
    // Rotation from the start pose to now, as an axis × angle in the parent's frame.
    qs.copy(start).invert().premultiply(qr);
    if (qs.w < 0) qs.set(-qs.x, -qs.y, -qs.z, -qs.w);
    const ang = 2 * Math.acos(Math.min(1, qs.w));
    const sn = Math.sqrt(Math.max(1e-9, 1 - qs.w * qs.w));
    const r = bp.rotation();
    qp.set(r.x, r.y, r.z, r.w);
    err.set((qs.x / sn) * ang, (qs.y / sn) * ang, (qs.z / sn) * ang).applyQuaternion(qp);
    void dt;
    this.correct(bc, bp, err, config.strike.ragdoll.holdStrength * tone, false);
  }

  /**
   * Turn child and parent toward closing `e` (rad, world axis × angle) at
   * `gain` per second, with an equal and opposite twist on each (so no spin
   * is made from nothing; the joint itself keeps them together). As a limit
   * (`stop`), only spin that makes it worse is taken away, and they're eased
   * back no faster than `gain`; as a hold, it's a soft spring.
   */
  private correct(bc: RAPIER.RigidBody, bp: RAPIER.RigidBody, e: Vector3, gain: number, stop: boolean): void {
    const size = e.length();
    if (size < 1e-6) return;
    n.copy(e).divideScalar(size);
    const vc = bc.angvel();
    const vp = bp.angvel();
    wrel.set(vc.x - vp.x, vc.y - vp.y, vc.z - vp.z);
    const along = wrel.dot(n);
    const want = -Math.min(gain * size, stop ? 3 : 6);
    if (stop && along <= want) return;
    const dv = stop ? want - along : (want - along) * 0.4;
    // Effective inertia about n of the two parts turning against each other.
    const ic = inertia(bc, n);
    const ip = inertia(bp, n);
    const j = (dv * ic * ip) / (ic + ip);
    bc.applyTorqueImpulse({ x: n.x * j, y: n.y * j, z: n.z * j }, true);
    bp.applyTorqueImpulse({ x: -n.x * j, y: -n.y * j, z: -n.z * j }, true);
  }

  /** Centre of the torso, for blood pools and camera framing. */
  torso(out: Vector3): Vector3 {
    const b = this.bodies[1];
    if (!b) return out; // already cleared away (too many bodies at once): leave `out` as it was
    const t = b.translation();
    return out.set(t.x, t.y, t.z);
  }

  /**
   * For tests: hip height, fastest part (m/s), fastest spin (rad/s), lowest
   * part centre (m), and the worst joint stretch (m: how far any joint's two
   * parts have pulled apart from where they started).
   */
  stats(): { hip: number; speed: number; spin: number; low: number; stretch: number; asleep: boolean } {
    let speed = 0;
    let spin = 0;
    let low = Infinity;
    for (const b of this.bodies) {
      if (!b) continue;
      const v = b.linvel();
      const w = b.angvel();
      speed = Math.max(speed, Math.hypot(v.x, v.y, v.z));
      spin = Math.max(spin, Math.hypot(w.x, w.y, w.z));
      low = Math.min(low, b.translation().y);
    }
    let stretch = 0;
    // Each joint's point as seen from both its parts: how far apart they've pulled.
    const world = (b: RAPIER.RigidBody, local: Vector3, out: Vector3) => {
      const r = b.rotation();
      const t = b.translation();
      return out.copy(local).applyQuaternion(qp.set(r.x, r.y, r.z, r.w)).add(pos.set(t.x, t.y, t.z));
    };
    for (const [c, p, ac, ap] of this.gaps) {
      const bc = this.bodies[c];
      const bp = this.bodies[p];
      if (bc && bp) stretch = Math.max(stretch, world(bc, ac, err).distanceTo(world(bp, ap, wrel)));
    }
    return { hip: this.hip, speed, spin, low, stretch, asleep: this.asleep };
  }

  /** Still falling or settling (a shot body not yet asleep)? */
  get active(): boolean {
    return this.zone !== null && !this.asleep && this.bodies.length > 0;
  }

  /** Height of the hips (m). */
  get hip(): number {
    return this.bodies[P.pelvis]?.translation().y ?? 0;
  }

  /** Still in the world (not yet cleared away)? */
  get alive(): boolean {
    return this.bodies.length > 0;
  }

  /** How fast the torso is moving (m/s): near 0 once the body has come to rest. */
  get speed(): number {
    const v = (this.bodies[1] ?? this.bodies[0])!.linvel();
    return Math.hypot(v.x, v.y, v.z);
  }

  /** Give the whole body an extra shove (a later blast nearby). */
  push(origin: Vector3, speed: number): void {
    for (const b of this.bodies) {
      if (!b) continue;
      const t = b.translation();
      dir.set(t.x - origin.x, t.y - origin.y, t.z - origin.z).normalize();
      const v = b.linvel();
      b.setLinvel({ x: v.x + dir.x * speed, y: v.y + dir.y * speed + speed * 0.4, z: v.z + dir.z * speed }, true);
    }
  }

  draw(r: PartRenderer): void {
    const kind = this.figure.body;
    const cop = this.figure.cop && copsReady() ? this.figure.cop : null;
    if ((cop || operatorReady(kind)) && (this.halves || !this.pieces)) {
      const pose = (follow: ((i: number) => [number, Matrix4 | null])) => {
        PARTS.forEach((_, i) => {
          const [at, rel] = follow(i);
          this.frameOf(at, this.shown[i]!);
          if (rel) this.shown[i]!.multiply(rel);
        });
        restHand(0, this.shown[P.armLL]!, this.fists[0]);
        restHand(1, this.shown[P.armLR]!, this.fists[1]);
      };
      if (!this.halves) {
        pose((i) => [i, null]);
        if (cop) r.pushCop(cop, this.shown, this.fists, LIMP);
        else r.pushBody(kind!, this.shown, this.fists, LIMP);
      } else {
        for (const { body, follow } of this.halves) {
          pose((i) => follow[i]!);
          body.pose(this.shown, this.fists, LIMP);
        }
      }
      return;
    }
    if (this.figure.boss && bossReady()) {
      const { build } = this.figure;
      PARTS.forEach((p, i) => {
        const b = this.bodies[i];
        if (!b) return;
        const t = b.translation();
        const q = b.rotation();
        this.shown[i]!.compose(pos.set(t.x, t.y, t.z), rot.set(q.x, q.y, q.z, q.w), build).multiply(m.makeTranslation(-p.center[0], -p.center[1], -p.center[2]));
      });
      r.pushBoss(this.shown, 0.1);
      return;
    }
    this.bodies.forEach((b, i) => {
      if (!b) return;
      const t = b.translation();
      const q = b.rotation();
      const piece = this.pieceOf[i];
      if (piece) {
        piece.matrix.compose(pos.set(t.x, t.y, t.z), rot.set(q.x, q.y, q.z, q.w), ONE);
        piece.matrixWorldNeedsUpdate = true;
        return;
      }
      const p = PARTS[i]!;
      const { build, bulk, extras } = this.figure;
      m.compose(pos.set(t.x, t.y, t.z), rot.set(q.x, q.y, q.z, q.w), scl.set(...p.size).multiply(build).multiply(bulk[i]!));
      r.pushPart(i, m, this.paint[i]!, this.figure.shapes?.[i]);
      // Extras ride on their part: offset from the part's box centre, scaled with the build.
      for (const e of extras) {
        if (e.part !== i) continue;
        m.compose(pos.set(t.x, t.y, t.z), rot.set(q.x, q.y, q.z, q.w), ONE);
        m.multiply(extraMatrix(e, extra, off.set(...p.center), build));
        if (e.shape) r.pushShape(e.shape, m, e.colour);
        else r.pushSmall(m, e.colour);
      }
    });
  }

  /** Remove from the physics world (joints go with their bodies). */
  dispose(): void {
    for (const b of this.bodies) if (b) this.world.removeRigidBody(b);
    this.bodies.length = 0;
    this.pieces?.removeFromParent();
    for (const h of this.halves ?? []) {
      h.body.mesh.geometry.dispose();
      h.body.mesh.skeleton.dispose();
    }
    for (const mesh of this.pieceOf) mesh?.geometry.dispose();
    this.pieceOf.length = 0;
  }
}
