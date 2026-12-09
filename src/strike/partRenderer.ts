import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshLambertMaterial, Vector3 } from 'three';

const slice = new Matrix4();
const sliced = new Matrix4();
const sliceScale = new Vector3();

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

  /** A box (`m` includes its size) in one colour, or in horizontal stripes (bottom to top) when given several. */
  pushBands(m: Matrix4, colours: readonly Color[]): void {
    const n = colours.length;
    if (n === 1) {
      this.push(m, colours[0]!);
      return;
    }
    colours.forEach((c, i) => {
      slice.makeTranslation(0, -0.5 + (i + 0.5) / n, 0).scale(sliceScale.set(1, 1 / n, 1));
      this.push(sliced.multiplyMatrices(m, slice), c);
    });
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
