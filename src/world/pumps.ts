import { Euler, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3, type Mesh } from 'three';
import type { CollisionWorld } from '../physics/collision';

/*
 * The petrol pumps, which stand on their own rather than in the merged
 * scenery because they can go up: shoot one enough (or ram it, or set off a
 * bomb by it) and it catches light, burns for a moment and explodes, leaving
 * a burnt-out stump. What the blast does is up to main.ts (onBlow).
 */

/** Damage a pump takes before it catches (a rifle round is about 1). */
const TOUGH = 3;
/** A blown pump is put back after this long (s), once nobody's within CLEAR m. */
const BACK_SEC = 120;
const CLEAR = 80;
/** Somebody else's pump goes up when they say so; if word never comes, after this long (s) anyway. */
const NO_WORD = 5;

interface Pump {
  at: Vector3;
  handle: number;
  state: 'up' | 'lit' | 'gone';
  hurt: number;
  fuse: number;
  mine: boolean;
  goneFor: number;
}

export class LivePumps {
  readonly group = new Group();
  /** A lit pump's time is up. `mine`: this player started it, so works out who it gets. */
  onBlow: (i: number, mine: boolean) => void = () => {};
  private readonly pumps: Pump[] = [];
  private readonly meshes: { mesh: InstancedMesh; burnt: boolean }[] = [];
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler();
  private readonly one = new Vector3(1, 1, 1);
  private readonly none = new Matrix4().makeScale(0, 0, 0);

  constructor(
    spots: Vector3[],
    models: { body: Mesh; glow: Mesh; burnt: Mesh },
    private readonly collision: CollisionWorld,
  ) {
    const add = (model: Mesh, burnt: boolean, lit = false) => {
      const mesh = new InstancedMesh(model.geometry, lit ? new MeshBasicMaterial({ vertexColors: true, toneMapped: false }) : model.material, spots.length);
      mesh.castShadow = mesh.receiveShadow = !lit;
      this.meshes.push({ mesh, burnt });
      this.group.add(mesh);
    };
    add(models.body, false);
    add(models.glow, false, true);
    add(models.burnt, true);
    for (const at of spots) {
      const handle = collision.addBox(new Vector3(at.x, at.y + 1, at.z), new Vector3(0.34, 1, 0.55));
      this.pumps.push({ at, handle, state: 'up', hurt: 0, fuse: 0, mine: false, goneFor: 0 });
      this.draw(this.pumps.length - 1);
    }
    for (const { mesh } of this.meshes) mesh.computeBoundingSphere();
    this.show();
  }

  get count(): number {
    return this.pumps.length;
  }

  /** Which pump has the collider `handle`, or −1. */
  byCollider(handle: number): number {
    return this.pumps.findIndex((p) => p.handle === handle);
  }

  centre(i: number, out = new Vector3()): Vector3 {
    return out.copy(this.pumps[i]!.at).setY(this.pumps[i]!.at.y + 1);
  }

  /** Pumps still standing within `radius` m of `at`. */
  near(at: Vector3, radius: number): number[] {
    const out: number[] = [];
    this.pumps.forEach((p, i) => p.state === 'up' && p.at.distanceTo(at) < radius && out.push(i));
    return out;
  }

  /** A round into pump `i`: true if that's enough to set it off. */
  hurt(i: number, power: number): boolean {
    const p = this.pumps[i];
    return !!p && p.state === 'up' && (p.hurt += power) >= TOUGH;
  }

  /** Pump `i` catches light and goes up in `fuse` s; knocked over along (dx, dz) if a car did it. False if it already has. */
  light(i: number, fuse: number, mine: boolean, dx = 0, dz = 0): boolean {
    const p = this.pumps[i];
    if (!p || p.state !== 'up') return false;
    p.state = 'lit';
    p.fuse = mine ? fuse : NO_WORD;
    p.mine = mine;
    const len = Math.hypot(dx, dz);
    if (len > 0) {
      this.collision.setColliderEnabled(p.handle, false);
      this.draw(i, dx / len, dz / len);
    }
    return true;
  }

  /** Pump `i` has gone up: only the stump's left. False if it already had. */
  blow(i: number): boolean {
    const p = this.pumps[i];
    if (!p || p.state === 'gone') return false;
    p.state = 'gone';
    p.goneFor = 0;
    this.collision.setColliderEnabled(p.handle, false);
    this.draw(i);
    return true;
  }

  update(dt: number, viewer: Vector3): void {
    for (let i = 0; i < this.pumps.length; i++) {
      const p = this.pumps[i]!;
      if (p.state === 'lit' && (p.fuse -= dt) <= 0) this.onBlow(i, p.mine);
      else if (p.state === 'gone' && (p.goneFor += dt) > BACK_SEC && viewer.distanceTo(p.at) > CLEAR) {
        p.state = 'up';
        p.hurt = 0;
        this.collision.setColliderEnabled(p.handle, true);
        this.draw(i);
      }
    }
  }

  private draw(i: number, dx = 0, dz = 0): void {
    const p = this.pumps[i]!;
    // Knocked over: laid most of the way down the way it was hit.
    this.q.setFromEuler(this.e.set(dz * 1.15, 0, -dx * 1.15));
    this.m.compose(p.at, this.q, this.one);
    for (const { mesh, burnt } of this.meshes) {
      mesh.setMatrixAt(i, burnt === (p.state === 'gone') ? this.m : this.none);
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.show();
  }

  /** Nothing to draw for the stumps until there are some. */
  private show(): void {
    const gone = this.pumps.filter((p) => p.state === 'gone').length;
    for (const { mesh, burnt } of this.meshes) mesh.visible = burnt ? gone > 0 : gone < this.pumps.length;
  }
}
