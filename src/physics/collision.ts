import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { config } from '../config';

/** Load Rapier's WebAssembly. Must finish before creating a CollisionWorld. */
export async function initCollision(): Promise<void> {
  await RAPIER.init();
}

const IDENTITY_Q = { x: 0, y: 0, z: 0, w: 1 };

export interface SweepHit {
  /** Fraction (0..1) of the motion completed before contact. */
  toi: number;
  /** World-space surface normal, pointing out of the obstacle toward the drone. */
  normal: Vector3;
  /** Handle of the collider hit (see StrikeWorld.isTarget). */
  collider: number;
  /** Where on the swept shape it touched, in the shape's own frame (sweepBox only). */
  local: Vector3;
}

/**
 * Collision groups (Rapier packs membership in the high 16 bits, filter in the low 16).
 * Ragdoll parts and debris hit the world and vehicles but not each other, so
 * jointed limbs don't fight; soldiers' capsules exist only for the drone's sweep.
 */
export const GROUP = {
  debris: (0x0002 << 16) | 0x0005,
  vehicle: (0x0004 << 16) | 0xffff,
  soldier: (0x0008 << 16) | 0x0000,
  /** Bicycles: solid to the drone, but a car knocks them over instead of stopping at them. */
  bike: (0x0010 << 16) | 0xffff,
  /** The player's car sweeping along: hits everything solid except people and bikes, which it runs down instead. */
  carSweep: (0x0004 << 16) | (0xffff & ~0x0008 & ~0x0010),
  /** The player walking: stopped by walls, vehicles and bikes, but walks through people's hit capsules. */
  walker: (0x0020 << 16) | (0xffff & ~0x0008),
};

/**
 * All collision geometry. The world itself is static colliders, used for
 * queries only: the drone's motion is ours, and we just ask Rapier "if the
 * drone moves from A to B this step, what does it hit first?"
 *
 * Strike mode also keeps kinematic bodies here (vehicles and soldiers, moved
 * by their own code) and dynamic ones (ragdolls and debris), which Rapier
 * does simulate, under gravity, in step().
 */
export class CollisionWorld {
  readonly world = new RAPIER.World({ x: 0, y: -config.drone.gravity, z: 0 });
  private droneShape = new RAPIER.Cuboid(0.12, 0.075, 0.12);
  private readonly hit: SweepHit = { toi: 0, normal: new Vector3(), collider: -1, local: new Vector3() };
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private dirty = true;
  constructor() {
    // After every step Rapier goes through each body and collider looking for ones a soft body
    // made or broke. With thousands of walls that cost as much as the simulation, and there are
    // no soft bodies here: everything is added and removed through the world's own calls, which
    // keep its lists right themselves.
    (this.world as unknown as { mapNewSoftBodies: () => void }).mapNewSoftBodies = () => {};
  }

  /**
   * Every static collider hangs off this one fixed body. Rapier never pairs up
   * colliders on the same body, so the thousands of overlapping building,
   * terrain and prop shapes don't each become a contact pair it has to
   * check every step (they did, and that cost more than anything else in it).
   */
  private readonly ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  /** Shape for sweepBox, rebuilt only when the size changes. */
  private box = new RAPIER.Cuboid(1, 1, 1);
  private boxKey = '';
  private walkerBox = new RAPIER.Cuboid(1, 1, 1);
  private walkerKey = '';

  /** Size of the drone's collision box (half-extents, m). Changes with the chosen frame. */
  setDroneSize(h: { x: number; y: number; z: number }): void {
    this.droneShape = new RAPIER.Cuboid(h.x, h.y, h.z);
  }

  /** Advance ragdolls and debris by `dt` and move kinematic bodies to their new targets. */
  step(dt: number, each?: (h: number) => void): void {
    if (dt <= 0) return;
    const h = Math.min(dt, 1 / 30);
    // A body still falling (`each` given) on a slow frame: two half steps, so its joints don't stretch.
    const n = each && h > 1 / 50 ? 2 : 1;
    this.world.timestep = h / n;
    for (let i = 0; i < n; i++) {
      each?.(h / n);
      this.world.step();
    }
    this.dirty = false;
  }

  /**
   * Distance along a ray through static geometry only (terrain, buildings), or
   * null if nothing within `max`. `dir` must be normalised.
   */
  /** Is collider `handle` part of the fixed world (not a vehicle or anything else that moves)? */
  isFixed(handle: number): boolean {
    const c = this.world.getCollider(handle);
    if (!c) return false;
    const body = c.parent();
    return !body || body.isFixed();
  }

  /**
   * Like rayStatic, but vehicles count too (what you can stand on or climb on
   * foot): the world, cars, trucks and the rest; not people or loose debris.
   */
  raySolid(from: Vector3, dir: Vector3, max: number): number | null {
    this.updateQueries();
    this.ray.origin = from;
    this.ray.dir = dir;
    const hit = this.world.castRay(this.ray, max, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, GROUP.walker);
    return hit ? hit.timeOfImpact : null;
  }

  /** Railings and other open barriers: solid to walk into, but bullets and sight lines pass between the bars. */
  private readonly seeThrough = new Set<number>();
  private readonly notSeeThrough = (c: RAPIER.Collider): boolean => !this.seeThrough.has(c.handle);

  /** `sight`: a bullet or line of sight, which passes through railings. */
  rayStatic(from: Vector3, dir: Vector3, max: number, sight = false): number | null {
    this.updateQueries();
    this.ray.origin = from;
    this.ray.dir = dir;
    const hit = this.world.castRay(this.ray, max, true, RAPIER.QueryFilterFlags.ONLY_FIXED, undefined, undefined, undefined, sight && this.seeThrough.size ? this.notSeeThrough : undefined);
    return hit ? hit.timeOfImpact : null;
  }

  /** Like rayStatic, but looking past any collider `ignore` says to. */
  rayPast(from: Vector3, dir: Vector3, max: number, ignore: (handle: number) => boolean): number | null {
    this.updateQueries();
    this.ray.origin = from;
    this.ray.dir = dir;
    const hit = this.world.castRay(this.ray, max, true, RAPIER.QueryFilterFlags.ONLY_FIXED, undefined, undefined, undefined, (c) => !ignore(c.handle));
    return hit ? hit.timeOfImpact : null;
  }

  /**
   * First thing a bullet would hit along a ray: buildings, ground, vehicles
   * and people (anything that isn't loose debris or a sensor). `dir` must be
   * normalised. Returns the distance, the surface normal and the collider's
   * handle, or null if nothing within `max`.
   */
  rayHit(from: Vector3, dir: Vector3, max: number, ignore = -1): { toi: number; normal: Vector3; handle: number } | null {
    this.updateQueries();
    this.ray.origin = from;
    this.ray.dir = dir;
    // `ignore`: a collider the ray passes through (the car a passenger is shooting from).
    const skip = ignore >= 0 ? this.world.getCollider(ignore) : undefined;
    const hit = this.world.castRayAndGetNormal(
      this.ray,
      max,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      skip,
      undefined,
      this.seeThrough.size ? this.notSeeThrough : undefined,
    );
    if (!hit) return null;
    return { toi: hit.timeOfImpact, normal: new Vector3(hit.normal.x, hit.normal.y, hit.normal.z), handle: hit.collider.handle };
  }

  /** Axis-aligned or rotated box, given its centre and half-extents. */
  addBox(center: Vector3, half: Vector3, rotation?: Quaternion, seeThrough = false): number {
    const desc = RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(center.x, center.y, center.z);
    if (rotation) desc.setRotation(rotation);
    const c = this.world.createCollider(desc, this.ground);
    if (seeThrough) this.seeThrough.add(c.handle);
    this.dirty = true;
    return c.handle;
  }

  /** Upright cylinder, given the centre of its base. */
  addCylinder(base: Vector3, height: number, radius: number): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(base.x, base.y + height / 2, base.z),
      this.ground,
    );
    this.dirty = true;
  }

  /** Upright cylinder that can be taken out and put back (a street lamp): returns its collider handle. */
  addPost(base: Vector3, height: number, radius: number): number {
    const c = this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(base.x, base.y + height / 2, base.z),
      this.ground,
    );
    this.dirty = true;
    return c.handle;
  }

  /** Take a collider out of the world, or put it back (a knocked-down lamp). */
  setColliderEnabled(handle: number, on: boolean): void {
    const c = this.world.getCollider(handle);
    if (!c || c.isEnabled() === on) return;
    c.setEnabled(on);
    this.dirty = true;
  }

  /** Cylinder by centre and orientation (its axis is the rotated Y axis). */
  addCylinderAt(center: Vector3, rotation: Quaternion, height: number, radius: number): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(center.x, center.y, center.z).setRotation(rotation),
      this.ground,
    );
    this.dirty = true;
  }

  /** Ball (sphere), given its centre. */
  addBall(center: Vector3, radius: number): void {
    this.world.createCollider(RAPIER.ColliderDesc.ball(radius).setTranslation(center.x, center.y, center.z), this.ground);
    this.dirty = true;
  }

  /** Upright cone, given the centre of its base. */
  addCone(base: Vector3, height: number, radius: number): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.cone(height / 2, radius).setTranslation(base.x, base.y + height / 2, base.z),
      this.ground,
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
      this.ground,
    );
    this.dirty = true;
  }

  /** Convex hull of a point cloud (flat xyz array), e.g. a roof prism. */
  addConvexHull(points: Float32Array): void {
    const desc = RAPIER.ColliderDesc.convexHull(points);
    if (!desc) throw new Error('CollisionWorld: degenerate convex hull');
    this.world.createCollider(desc, this.ground);
    this.dirty = true;
  }

  /** Arbitrary triangle mesh in world space, e.g. the terrain. */
  addTrimesh(vertices: Float32Array, indices: Uint32Array): void {
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices), this.ground);
    this.dirty = true;
  }

  /**
   * Sweep the drone's box (at orientation `quat`) from `from` to `to`.
   * Because this checks the whole path, not just the end point, the drone
   * can't tunnel through thin objects no matter how fast it goes.
   */
  sweep(from: Vector3, to: Vector3, quat: Quaternion): SweepHit | null {
    this.updateQueries();
    const motion = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    // Flying debris and ragdolls don't stop the drone; everything else (world, vehicles, soldiers) does.
    const res = this.world.castShape(from, quat, motion, this.droneShape, config.crash.skin, 1, false, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
    if (!res) return null;
    this.hit.toi = res.time_of_impact;
    this.hit.normal.set(res.normal1.x, res.normal1.y, res.normal1.z);
    this.hit.collider = res.collider.handle;
    return this.hit;
  }

  /**
   * Sweep any box (half-extents `half`, orientation `quat`) from `from` to
   * `to`, ignoring the collider `ignore` (the car's own body). Ragdolls and
   * debris don't stop it.
   */
  sweepBox(half: Vector3, from: Vector3, to: Vector3, quat: Quaternion, ignore: RAPIER.Collider, /** The whole body it belongs to, when that has more colliders. */ body?: RAPIER.RigidBody): SweepHit | null {
    this.updateQueries();
    const key = `${half.x}|${half.y}|${half.z}`;
    if (key !== this.boxKey) {
      this.boxKey = key;
      this.box = new RAPIER.Cuboid(half.x, half.y, half.z);
    }
    const motion = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const res = this.world.castShape(from, quat, motion, this.box, 0.02, 1, false, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, GROUP.carSweep, ignore, body);
    if (!res) return null;
    this.hit.toi = res.time_of_impact;
    this.hit.normal.set(res.normal1.x, res.normal1.y, res.normal1.z);
    this.hit.collider = res.collider.handle;
    this.hit.local.set(res.witness2.x, res.witness2.y, res.witness2.z);
    return this.hit;
  }

  /**
   * Sweep the walking player's body (an upright box, half-extents `half`)
   * from `from` to `to`. People, ragdolls and debris don't stop it.
   */
  sweepWalker(half: Vector3, from: Vector3, to: Vector3): SweepHit | null {
    this.updateQueries();
    const key = `${half.x}|${half.y}|${half.z}`;
    if (key !== this.walkerKey) {
      this.walkerKey = key;
      this.walkerBox = new RAPIER.Cuboid(half.x, half.y, half.z);
    }
    const motion = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const res = this.world.castShape(from, IDENTITY_Q, motion, this.walkerBox, 0.02, 1, false, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, GROUP.walker);
    if (!res) return null;
    this.hit.toi = res.time_of_impact;
    this.hit.normal.set(res.normal1.x, res.normal1.y, res.normal1.z);
    this.hit.collider = res.collider.handle;
    return this.hit;
  }

  /** Is a box (centre, half-extents, orientation) clear of everything solid apart from `ignore`? */
  boxFree(centre: Vector3, half: Vector3, quat: Quaternion, ignore: RAPIER.Collider): boolean {
    this.updateQueries();
    let free = true;
    this.world.intersectionsWithShape(centre, quat, new RAPIER.Cuboid(half.x, half.y, half.z), () => {
      free = false;
      return false;
    }, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, ignore);
    return free;
  }

  /**
   * Queries search the broad phase, which Rapier only brings up to date in a
   * step. Colliders are only added while the map is being built (before the
   * first step), so then take a tiny step to bring them in.
   */
  private updateQueries(): void {
    if (!this.dirty) return;
    const dt = this.world.timestep;
    this.world.timestep = 1e-4;
    this.world.step();
    this.world.timestep = dt;
    this.dirty = false;
  }
}
