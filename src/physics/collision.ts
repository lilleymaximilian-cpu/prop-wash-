import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { config } from '../config';

/** Load Rapier's WebAssembly. Must finish before creating a CollisionWorld. */
export async function initCollision(): Promise<void> {
  await RAPIER.init();
}

export interface SweepHit {
  /** Fraction (0..1) of the motion completed before contact. */
  toi: number;
  /** World-space surface normal, pointing out of the obstacle toward the drone. */
  normal: Vector3;
}

/**
 * Static world geometry for collision queries only. Rapier never simulates
 * anything here: the drone's motion is ours, and we just ask Rapier
 * "if the drone moves from A to B this step, what does it hit first?"
 */
export class CollisionWorld {
  private readonly world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  private readonly droneShape: RAPIER.Cuboid;
  private readonly hit: SweepHit = { toi: 0, normal: new Vector3() };
  private dirty = true;

  constructor() {
    const h = config.crash.droneHalfExtents;
    this.droneShape = new RAPIER.Cuboid(h.x, h.y, h.z);
  }

  /** Axis-aligned or rotated box, given its centre and half-extents. */
  addBox(center: Vector3, half: Vector3, rotation?: Quaternion): void {
    const desc = RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(center.x, center.y, center.z);
    if (rotation) desc.setRotation(rotation);
    this.world.createCollider(desc);
    this.dirty = true;
  }

  /** Upright cylinder, given the centre of its base. */
  addCylinder(base: Vector3, height: number, radius: number): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(base.x, base.y + height / 2, base.z),
    );
    this.dirty = true;
  }

  /** Cylinder by centre and orientation (its axis is the rotated Y axis). */
  addCylinderAt(center: Vector3, rotation: Quaternion, height: number, radius: number): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(center.x, center.y, center.z).setRotation(rotation),
    );
    this.dirty = true;
  }

  /** Ball (sphere), given its centre. */
  addBall(center: Vector3, radius: number): void {
    this.world.createCollider(RAPIER.ColliderDesc.ball(radius).setTranslation(center.x, center.y, center.z));
    this.dirty = true;
  }

  /** Upright cone, given the centre of its base. */
  addCone(base: Vector3, height: number, radius: number): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.cone(height / 2, radius).setTranslation(base.x, base.y + height / 2, base.z),
    );
    this.dirty = true;
  }

  /** Capsule (rounded rod) from `a` to `b`: used for power-line cables. */
  addCapsule(a: Vector3, b: Vector3, radius: number): void {
    const dir = new Vector3().subVectors(b, a);
    const len = dir.length();
    const rot = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize());
    const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5);
    this.world.createCollider(
      RAPIER.ColliderDesc.capsule(len / 2, radius).setTranslation(mid.x, mid.y, mid.z).setRotation(rot),
    );
    this.dirty = true;
  }

  /** Convex hull of a point cloud (flat xyz array), e.g. a roof prism. */
  addConvexHull(points: Float32Array): void {
    const desc = RAPIER.ColliderDesc.convexHull(points);
    if (!desc) throw new Error('CollisionWorld: degenerate convex hull');
    this.world.createCollider(desc);
    this.dirty = true;
  }

  /** Arbitrary triangle mesh in world space, e.g. the terrain. */
  addTrimesh(vertices: Float32Array, indices: Uint32Array): void {
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices));
    this.dirty = true;
  }

  /**
   * Sweep the drone's box (at orientation `quat`) from `from` to `to`.
   * Because this checks the whole path, not just the end point, the drone
   * can't tunnel through thin objects no matter how fast it goes.
   */
  sweep(from: Vector3, to: Vector3, quat: Quaternion): SweepHit | null {
    if (this.dirty) {
      this.world.updateSceneQueries();
      this.dirty = false;
    }
    const motion = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const res = this.world.castShape(from, quat, motion, this.droneShape, config.crash.skin, 1, false);
    if (!res) return null;
    this.hit.toi = res.time_of_impact;
    this.hit.normal.set(res.normal1.x, res.normal1.y, res.normal1.z);
    return this.hit;
  }
}
