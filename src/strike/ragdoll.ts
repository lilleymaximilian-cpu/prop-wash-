import RAPIER from '@dimforge/rapier3d-compat';
import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { GROUP } from '../physics/collision';
import { P, PARTS } from './humanoid';
import { extraMatrix, type Figure } from './figure';
import type { PartRenderer } from './partRenderer';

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
   * Shot through the head, the round going this way (unit vector): instead of
   * being thrown, they drop where they stand. The head snaps along the
   * round's path, the knees buckle forward, the hips drop and the body folds
   * and topples the way the round was going, limp. `origin` and `speed` are
   * then ignored.
   */
  collapse?: Vector3;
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
const UP = new Vector3(0, 1, 0);
const right = new Vector3();
const ahead = new Vector3();
const level = new Vector3();
const snap = new Vector3();
const topple = new Vector3();

/** Starting motion of each part for a headshot collapse (see Throw.collapse). */
function collapseMotion(i: number, d: Vector3, lin: Vector3, ang: Vector3): void {
  lin.set(0, -0.5, 0);
  ang.set(0, 0, 0);
  switch (i) {
    case P.head:
      lin.set(d.x * 2.4, -0.2, d.z * 2.4);
      ang.copy(snap).multiplyScalar(7);
      break;
    case P.helmet:
      // Knocked off by the round.
      lin.set(d.x * 3.2, 1.6 + d.y, d.z * 3.2);
      ang.copy(snap).multiplyScalar(9);
      break;
    case P.torso:
      lin.set(level.x * 0.7, -0.9, level.z * 0.7);
      ang.copy(topple).multiplyScalar(1.6);
      break;
    case P.pelvis:
      // The hips drop and sit back a little over the heels.
      lin.set(-ahead.x * 0.35, -1.5, -ahead.z * 0.35);
      break;
    case P.legUL:
    case P.legUR:
      // Thighs swing forward: the knees buckle.
      lin.set(ahead.x * 0.3, -1.1, ahead.z * 0.3);
      ang.copy(right).multiplyScalar(5.5);
      break;
    case P.legLL:
    case P.legLR:
      lin.set(ahead.x * 0.7, -0.4, ahead.z * 0.7);
      ang.copy(right).multiplyScalar(-4);
      break;
    case P.armUL:
    case P.armUR:
    case P.armLL:
    case P.armLR:
      lin.set(level.x * 0.4, -0.7, level.z * 0.4);
      break;
    default:
      lin.set((Math.random() - 0.5) * 0.6, -0.3, (Math.random() - 0.5) * 0.6);
  }
}
const lin = new Vector3();
const ang = new Vector3();

/**
 * A dead person: one Rapier rigid body per body part, joined like a skeleton
 * (ball joints at hips, shoulders, neck and waist; limited hinges at knees and
 * elbows), starting exactly in the pose the soldier died in.
 */
export class Ragdoll {
  age = 0;
  /** One body per part; null for a part they don't have (an unarmed person's rifle). */
  private readonly bodies: (RAPIER.RigidBody | null)[] = [];

  constructor(
    private readonly world: RAPIER.World,
    frames: Matrix4[],
    private readonly paint: Color[][],
    armed: boolean,
    /** Body shape, as the living person had (build, per-part bulk, extras). */
    private readonly figure: Figure,
    t: Throw,
  ) {
    const build = figure.build;
    const fold = t.collapse;
    if (fold) {
      // The body's own right and forward (−Z) from the pelvis, and the round's way along the ground.
      right.setFromMatrixColumn(frames[P.pelvis]!, 0).setY(0).normalize();
      ahead.setFromMatrixColumn(frames[P.pelvis]!, 2).setY(0).normalize().negate();
      level.set(fold.x, 0, fold.z);
      if (level.lengthSq() < 1e-6) level.copy(ahead);
      level.normalize();
      // Spin that tips the top of the head (and the torso) over the way the round went.
      snap.crossVectors(UP, level);
      topple.copy(snap);
    }
    PARTS.forEach((p, i) => {
      const bulk = figure.bulk[i]!;
      if (i === P.rifle && !armed) {
        this.bodies.push(null);
        return;
      }
      // Body origin at the box centre, oriented like the part.
      m.copy(frames[i]!).multiply(centre.makeTranslation(...p.center));
      m.decompose(pos, rot, scl);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(pos.x, pos.y, pos.z)
          .setRotation(rot)
          .setLinearDamping(0.05)
          .setAngularDamping(fold ? 2.2 : 1.2)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.cuboid((p.size[0] * build.x * bulk.x) / 2, (p.size[1] * build.y * bulk.y) / 2, (p.size[2] * build.z * bulk.z) / 2)
          .setDensity(900)
          .setFriction(0.9)
          .setRestitution(0.05)
          .setCollisionGroups(GROUP.debris),
        body,
      );
      if (fold) {
        collapseMotion(i, fold, lin, ang);
        body.setLinvel({ x: lin.x, y: lin.y, z: lin.z }, true);
        body.setAngvel({ x: ang.x, y: ang.y, z: ang.z }, true);
        this.bodies.push(body);
        return;
      }
      // Thrown outward and up, harder the closer to the blast, with some spin.
      dir.copy(pos).sub(t.origin);
      const d = Math.max(0.3, dir.length());
      dir.normalize();
      const speed = t.speed * (0.75 + 0.5 * Math.random());
      const c = t.carry;
      body.setLinvel({ x: dir.x * speed + (c?.x ?? 0), y: dir.y * speed + speed * 0.45 + (c?.y ?? 0), z: dir.z * speed + (c?.z ?? 0) }, true);
      const spin = (speed / d) * 0.6;
      body.setAngvel({ x: (Math.random() - 0.5) * spin, y: (Math.random() - 0.5) * spin, z: (Math.random() - 0.5) * spin }, true);
      this.bodies.push(body);
    });

    PARTS.forEach((p, i) => {
      if (p.joint === 'root' || p.joint === 'loose') return;
      if (t.gib && !fold && p.limb && Math.random() < (t.gibChance ?? 0.5)) return;
      const child = this.bodies[i];
      if (!child) return;
      const parent = PARTS[p.parent]!;
      // Joint point in each body's own frame: the child's pivot, relative to each box centre.
      const a1 = { x: (p.pivot[0] - parent.center[0]) * build.x, y: (p.pivot[1] - parent.center[1]) * build.y, z: (p.pivot[2] - parent.center[2]) * build.z };
      const a2 = { x: -p.center[0] * build.x, y: -p.center[1] * build.y, z: -p.center[2] * build.z };
      const data = p.joint === 'hinge' ? RAPIER.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 }) : RAPIER.JointData.spherical(a1, a2);
      const joint = world.createImpulseJoint(data, this.bodies[p.parent]!, child, true);
      // Limits only take effect when set on the created joint (not on its JointData).
      if (p.limits && joint instanceof RAPIER.RevoluteImpulseJoint) joint.setLimits(p.limits[0], p.limits[1]);
      // Joined parts may overlap (a broad torso and its arms); they mustn't push each other apart.
      joint.setContactsEnabled(false);
    });
  }

  /** Centre of the torso, for blood pools and camera framing. */
  torso(out: Vector3): Vector3 {
    const b = this.bodies[1];
    if (!b) return out; // already cleared away (too many bodies at once): leave `out` as it was
    const t = b.translation();
    return out.set(t.x, t.y, t.z);
  }

  /** Still in the world (not yet cleared away)? */
  get alive(): boolean {
    return this.bodies.length > 0;
  }

  /** How fast the torso is moving (m/s): near 0 once the body has come to rest. */
  get speed(): number {
    const v = this.bodies[1]!.linvel();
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
    this.bodies.forEach((b, i) => {
      if (!b) return;
      const t = b.translation();
      const q = b.rotation();
      const p = PARTS[i]!;
      const { build, bulk, extras } = this.figure;
      m.compose(pos.set(t.x, t.y, t.z), rot.set(q.x, q.y, q.z, q.w), scl.set(...p.size).multiply(build).multiply(bulk[i]!));
      r.pushBands(m, this.paint[i]!, this.figure.shapes?.[i]);
      // Extras ride on their part: offset from the part's box centre, scaled with the build.
      for (const e of extras) {
        if (e.part !== i) continue;
        m.compose(pos.set(t.x, t.y, t.z), rot.set(q.x, q.y, q.z, q.w), ONE);
        m.multiply(extraMatrix(e, extra, off.set(...p.center), build));
        r.pushShape(e.shape, m, e.colour);
      }
    });
  }

  /** Remove from the physics world (joints go with their bodies). */
  dispose(): void {
    for (const b of this.bodies) if (b) this.world.removeRigidBody(b);
    this.bodies.length = 0;
  }
}
