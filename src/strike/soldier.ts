import RAPIER from '@dimforge/rapier3d-compat';
import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { config } from '../config';
import { GROUP } from '../physics/collision';
import { terrainHeight } from '../world/terrain';
import { HIP, P, PARTS, newAngles, partMatrix, pose, solve, type PartColour, type PoseKind } from './humanoid';
import type { PartRenderer } from './partRenderer';

/**
 * Where a soldier stands. `y` is an absolute floor height (a watchtower
 * platform, an upper storey); without it the soldier stands on the terrain.
 *   guard   stands at a spot facing `heading`, looking around
 *   patrol  walks back and forth between a and b
 *   crew    rides in a vehicle (positioned by the vehicle each frame)
 */
export type Post =
  | { kind: 'guard'; x: number; z: number; y?: number; heading: number }
  | { kind: 'patrol'; a: [number, number]; b: [number, number]; y?: number }
  | { kind: 'crew' };

const SKIN = [0xe0b896, 0xc69a72, 0x9a6b4a, 0x6b4630];
const BASE_COLOURS: Record<PartColour, number> = {
  uniform: 0x59603a,
  vest: 0x464b2b,
  skin: 0,
  helmet: 0x3e4328,
  boot: 0x3a3e27,
  rifle: 0x1a1a1a,
};
/** Blast-soaked parts are tinted towards this. */
const BLOOD = new Color(0x5a0808);

const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const q = new Quaternion();
const m = new Matrix4();
const ONE = new Vector3(1, 1, 1);
const tmp = new Vector3();

export class Soldier {
  alive = true;
  /** Seconds since death (for respawning). */
  deadFor = 0;
  /** World frames of each part's pivot, updated by update() or seat(). */
  readonly frames = PARTS.map(() => new Matrix4());
  readonly colours: Color[];
  /** Collider handle of the soldier's hit capsule, or −1 for crew (the vehicle's collider covers them). */
  readonly handle: number;

  private readonly baseColours: Color[];
  private readonly angles = newAngles();
  private readonly root = new Matrix4();
  private readonly pos = new Vector3();
  private heading = 0;
  private phase = Math.random() * 6;
  private target = 1;
  private readonly lookSeed = Math.random() * 10;
  private readonly body: RAPIER.RigidBody | null = null;
  private readonly collider: RAPIER.Collider | null = null;

  constructor(
    world: RAPIER.World,
    readonly post: Post,
  ) {
    const skin = SKIN[Math.floor(Math.random() * SKIN.length)] ?? SKIN[0]!;
    // Small per-soldier variation so a squad doesn't look cloned.
    const shade = 0.9 + Math.random() * 0.2;
    this.baseColours = PARTS.map((p) => new Color(p.colour === 'skin' ? skin : BASE_COLOURS[p.colour]).multiplyScalar(p.colour === 'skin' ? 1 : shade));
    this.colours = this.baseColours.map((c) => c.clone());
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
    this.colours.forEach((c, i) => c.copy(this.baseColours[i]!));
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
    this.colours.forEach((c, i) => {
      if (Math.random() < soak) c.lerp(BLOOD, 0.5 + Math.random() * 0.4);
      if (i === P.head && soak > 0.5) c.lerp(BLOOD, 0.6);
    });
  }

  /** Walk, turn and look around (guards and patrols). Crew are moved by their vehicle via seat(). */
  update(dt: number, time: number): void {
    const p = this.post;
    if (!this.alive || p.kind === 'crew') return;
    let kind: PoseKind = 'stand';
    let look = 0.5 * Math.sin(time * 0.35 + this.lookSeed);
    if (p.kind === 'patrol') {
      const [tx, tz] = this.target ? p.b : p.a;
      tmp.set(tx - this.pos.x, 0, tz - this.pos.z);
      const dist = tmp.length();
      if (dist < 0.3) this.target = 1 - this.target;
      else {
        const step = Math.min(dist, config.strike.walkSpeed * dt);
        this.pos.addScaledVector(tmp.normalize(), step);
        this.heading = Math.atan2(tmp.x, -tmp.z) / DEG;
        this.phase += step * 3.2;
        kind = 'walk';
        look *= 0.3;
      }
      this.pos.y = p.y ?? terrainHeight(this.pos.x, this.pos.z);
    }
    pose(this.angles, kind, this.phase, look);
    this.root.compose(this.pos, q.setFromAxisAngle(UP, -this.heading * DEG), ONE);
    solve(this.root, this.angles, this.frames);
    this.body?.setNextKinematicTranslation(this.pos);
    this.body?.setNextKinematicRotation(q);
  }

  /** Sit in a vehicle: `vehicle` is its world matrix, `hip` the seat's hip point in vehicle coordinates. */
  seat(vehicle: Matrix4, hip: [number, number, number]): void {
    pose(this.angles, 'sit', 0, 0.3 * Math.sin(performance.now() / 2300 + this.lookSeed));
    this.root.multiplyMatrices(vehicle, m.makeTranslation(hip[0], hip[1] - HIP, hip[2]));
    solve(this.root, this.angles, this.frames);
  }

  /** Centre of the chest, for blast distance and line of sight. */
  chest(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.frames[P.torso]!).add(tmp.set(0, 0.25, 0).applyQuaternion(q.setFromRotationMatrix(this.frames[P.torso]!)));
  }

  draw(r: PartRenderer): void {
    this.frames.forEach((f, i) => r.push(partMatrix(i, f, m), this.colours[i]!));
  }
}
