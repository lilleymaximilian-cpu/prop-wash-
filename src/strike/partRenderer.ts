import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshLambertMaterial, Vector3 } from 'three';

const slice = new Matrix4();
const sliced = new Matrix4();
const sliceScale = new Vector3();

/** One batch of instanced unit cubes, refilled each frame. */
class Batch {
  readonly mesh: InstancedMesh;
  n = 0;

  constructor(
    private readonly capacity: number,
    geometry: BoxGeometry,
    material: MeshLambertMaterial,
    shadows: boolean,
  ) {
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = true;
    // Instances are spread over the whole map; the default bounding sphere would cull them wrongly.
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new Color());
    this.mesh.count = 0;
  }

  push(m: Matrix4, c: Color): void {
    if (this.n >= this.capacity) return;
    this.mesh.setMatrixAt(this.n, m);
    this.mesh.setColorAt(this.n, c);
    this.n++;
  }

  end(): void {
    const mesh = this.mesh;
    mesh.count = this.n;
    if (this.n === 0) return;
    // Send only the instances in use this frame, not the whole (mostly empty) buffer.
    const matrices = mesh.instanceMatrix;
    matrices.clearUpdateRanges();
    matrices.addUpdateRange(0, this.n * 16);
    matrices.needsUpdate = true;
    const colours = mesh.instanceColor;
    if (colours) {
      colours.clearUpdateRanges();
      colours.addUpdateRange(0, this.n * 3);
      colours.needsUpdate = true;
    }
  }
}

/**
 * Draws every soldier body part (living or ragdoll) and every loose box
 * (turret debris aside) as instances of one unit cube: a draw call or two
 * however many soldiers there are. Refilled from scratch each frame.
 *
 * Two batches: `mesh` for people near you, which cast shadows, and `farMesh`
 * for people beyond the shadow area (set `far` before drawing them), which
 * don't, so the shadow pass only draws the ones whose shadows you can see.
 */
export class PartRenderer {
  readonly mesh: InstancedMesh;
  readonly farMesh: InstancedMesh;
  /** Put what's pushed next in the far batch (no shadows). */
  far = false;
  private readonly near: Batch;
  private readonly distant: Batch;

  constructor(capacity: number, farCapacity = 0) {
    const geometry = new BoxGeometry(1, 1, 1);
    const material = new MeshLambertMaterial();
    this.near = new Batch(capacity, geometry, material, true);
    this.distant = new Batch(Math.max(1, farCapacity), geometry, material, false);
    this.mesh = this.near.mesh;
    this.farMesh = this.distant.mesh;
  }

  begin(): void {
    this.near.n = 0;
    this.distant.n = 0;
    this.far = false;
  }

  push(m: Matrix4, c: Color): void {
    (this.far ? this.distant : this.near).push(m, c);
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
    this.near.end();
    this.distant.end();
    this.far = false;
  }
}
