import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshLambertMaterial } from 'three';

/**
 * Draws every soldier body part (living or ragdoll) and every loose box
 * (turret debris aside) as instances of one unit cube: a single draw call
 * however many soldiers there are. Refilled from scratch each frame.
 */
export class PartRenderer {
  readonly mesh: InstancedMesh;
  private n = 0;

  constructor(private readonly capacity: number) {
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), capacity);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    // Instances are spread over the whole map; the default bounding sphere would cull them wrongly.
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new Color());
  }

  begin(): void {
    this.n = 0;
  }

  push(m: Matrix4, c: Color): void {
    if (this.n >= this.capacity) return;
    this.mesh.setMatrixAt(this.n, m);
    this.mesh.setColorAt(this.n, c);
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
