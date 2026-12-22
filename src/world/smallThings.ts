import { Mesh, Sphere, type Object3D, type Vector3 } from 'three';

/** Shown out to this many times its own size (about 4 pixels tall by then)... */
const TIMES = 250;
/** ...but always from this close (m). */
const NEAR = 40;

/**
 * Little fixed things that are each a mesh of their own (glasses on tables,
 * signs, pictures, screens). They're only drawn from near enough to make them
 * out. Done with their layer, so it never fights with whatever turns them on
 * and off for other reasons.
 */
export class SmallThings {
  private readonly list: { mesh: Mesh; ball: Sphere; reach2: number; on: boolean }[] = [];

  constructor(things: Object3D[]) {
    for (const thing of things) {
      thing.updateWorldMatrix(true, true);
      thing.traverse((o) => {
        if (!(o instanceof Mesh) || o.layers.mask !== 1) return;
        o.geometry.computeBoundingSphere();
        const ball = o.geometry.boundingSphere!.clone().applyMatrix4(o.matrixWorld);
        const reach = Math.max(NEAR, ball.radius * TIMES);
        if (reach < 600) this.list.push({ mesh: o, ball, reach2: reach * reach, on: true });
      });
    }
  }

  update(eye: Vector3): void {
    for (const t of this.list) {
      const on = t.ball.center.distanceToSquared(eye) < t.reach2;
      if (on === t.on) continue;
      t.on = on;
      if (on) t.mesh.layers.enable(0);
      else t.mesh.layers.disable(0);
    }
  }
}
