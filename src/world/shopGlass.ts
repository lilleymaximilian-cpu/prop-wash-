import { BoxGeometry, Mesh, MeshStandardMaterial, type Quaternion, type Scene, Vector3 } from 'three';
import type { CollisionWorld } from '../physics/collision';

/*
 * Plate glass that breaks: the shop windows on the parade. A round, a blast
 * or a car through one shatters it (the pane vanishes in a spray of shards
 * and a crash of glass, and you can walk or drive straight through the
 * hole); the glazier has it back in a couple of minutes.
 */

const BACK_SEC = 120;

const PANE = new MeshStandardMaterial({ color: 0x9ec4d8, metalness: 0.5, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false });

interface Pane {
  mesh: Mesh;
  handle: number;
  centre: Vector3;
  /** Seconds until it's glazed again (0 = whole). */
  out: number;
}

export class ShopGlass {
  private readonly panes: Pane[] = [];

  constructor(private readonly scene: Scene, private readonly collision: CollisionWorld) {}

  /** A pane `size` (full width, height, thickness) at `centre`, turned by `rot`. */
  add(centre: Vector3, size: Vector3, rot: Quaternion): void {
    const mesh = new Mesh(new BoxGeometry(size.x, size.y, size.z), PANE);
    mesh.position.copy(centre);
    mesh.quaternion.copy(rot);
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    const handle = this.collision.addBox(centre, size.clone().multiplyScalar(0.5), rot);
    this.panes.push({ mesh, handle, centre: centre.clone(), out: 0 });
  }

  /** Every pane, whole or not. */
  get meshes(): Mesh[] {
    return this.panes.map((p) => p.mesh);
  }

  /** The pane (index) whose collider is `handle`, or −1. */
  byCollider(handle: number): number {
    return this.panes.findIndex((p) => p.handle === handle && p.out === 0);
  }

  /** Panes still whole within `radius` of `at` (for blasts). */
  near(at: Vector3, radius: number): number[] {
    const out: number[] = [];
    this.panes.forEach((p, i) => { if (p.out === 0 && p.centre.distanceTo(at) < radius) out.push(i); });
    return out;
  }

  centre(i: number): Vector3 {
    return this.panes[i]!.centre;
  }

  /** Shatter pane `i`. False if it was already broken. */
  smash(i: number): boolean {
    const p = this.panes[i];
    if (!p || p.out > 0) return false;
    p.out = BACK_SEC;
    p.mesh.visible = false;
    this.collision.setColliderEnabled(p.handle, false);
    return true;
  }

  update(dt: number): void {
    for (const p of this.panes) {
      if (p.out <= 0) continue;
      p.out = Math.max(0, p.out - dt);
      if (p.out === 0) {
        p.mesh.visible = true;
        this.collision.setColliderEnabled(p.handle, true);
      }
    }
  }
}
