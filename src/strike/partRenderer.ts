import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, MeshLambertMaterial, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { OperatorBody, type Manner, type Sculpt } from './operatorModel';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * The unit shape an instance is drawn with (all fill a 1 m cube before scaling):
 *   box    sharp cube (everyone's default)
 *   round  cube with softened edges
 *   cyl    cylinder along Y
 *   ball   sphere
 */
export type Shape = 'box' | 'round' | 'cyl' | 'ball';

const NEAR_BODY = 14;
const slice = new Matrix4();
const sliced = new Matrix4();
const sliceScale = new Vector3();

/** One batch of instanced unit cubes, refilled each frame. */
class Batch {
  readonly mesh: InstancedMesh;
  n = 0;

  constructor(
    private readonly capacity: number,
    geometry: BufferGeometry,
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
/** Stands in until a body is dressed. */
const nothing = new MeshStandardMaterial();

export class PartRenderer {
  readonly mesh: InstancedMesh;
  readonly farMesh: InstancedMesh;
  /** Put what's pushed next in the far batch (no shadows). */
  far = false;
  /** Extra meshes for the rounded shapes (players' kit), to add to the scene alongside `mesh` and `farMesh`. */
  readonly shapeMeshes: InstancedMesh[] = [];
  /** Sculpted soldiers (see operatorModel.ts), also to add to the scene. */
  readonly bodies = new Group();
  private readonly pool: OperatorBody[] = [];
  private used = 0;
  /** Where they're seen from: beyond NEAR_BODY m they're drawn from the light model. */
  readonly eye = new Vector3();
  private readonly near: Batch;
  private readonly distant: Batch;
  private readonly shaped = new Map<Shape, [Batch, Batch]>();

  constructor(capacity: number, farCapacity = 0, shapeCapacity = 0) {
    const geometry = new BoxGeometry(1, 1, 1);
    const material = new MeshLambertMaterial();
    this.near = new Batch(capacity, geometry, material, true);
    this.distant = new Batch(Math.max(1, farCapacity), geometry, material, false);
    this.mesh = this.near.mesh;
    this.farMesh = this.distant.mesh;
    if (shapeCapacity > 0) {
      const geos: [Shape, BufferGeometry][] = [
        ['round', new RoundedBoxGeometry(1, 1, 1, 2, 0.22)],
        ['cyl', new CylinderGeometry(0.5, 0.5, 1, 14)],
        ['ball', new SphereGeometry(0.5, 16, 10)],
      ];
      for (const [shape, geo] of geos) {
        const pair: [Batch, Batch] = [new Batch(shapeCapacity, geo, material, true), new Batch(shapeCapacity, geo, material, false)];
        this.shaped.set(shape, pair);
        this.shapeMeshes.push(pair[0].mesh, pair[1].mesh);
      }
    }
  }

  /** Draw in a rounded shape when this renderer has one, else as a plain box. */
  pushShape(shape: Shape | undefined, m: Matrix4, c: Color): void {
    const pair = shape && shape !== 'box' ? this.shaped.get(shape) : undefined;
    if (!pair) return this.push(m, c);
    (this.far ? pair[1] : pair[0]).push(m, c);
  }

  begin(): void {
    this.near.n = 0;
    this.distant.n = 0;
    for (const [a, b] of this.shaped.values()) a.n = b.n = 0;
    this.far = false;
    this.used = 0;
  }

  /** Draw a sculpted soldier in this pose. */
  pushBody(kind: Sculpt, frames: readonly Matrix4[], hands: readonly [Matrix4, Matrix4], how?: Manner): void {
    let b = this.pool[this.used++];
    if (!b) {
      b = new OperatorBody(new BufferGeometry(), nothing);
      this.pool.push(b);
      this.bodies.add(b.mesh);
    }
    b.pose(frames, hands, how);
    b.wear(kind, b.mesh.boundingSphere!.center.distanceTo(this.eye) < NEAR_BODY);
    b.mesh.castShadow = !this.far;
    b.mesh.visible = true;
  }

  push(m: Matrix4, c: Color): void {
    (this.far ? this.distant : this.near).push(m, c);
  }

  /** A box (`m` includes its size) in one colour, or in horizontal stripes (bottom to top) when given several. */
  pushBands(m: Matrix4, colours: readonly Color[], shape?: Shape): void {
    const n = colours.length;
    if (n === 1) {
      this.pushShape(shape, m, colours[0]!);
      return;
    }
    colours.forEach((c, i) => {
      slice.makeTranslation(0, -0.5 + (i + 0.5) / n, 0).scale(sliceScale.set(1, 1 / n, 1));
      this.pushShape(shape, sliced.multiplyMatrices(m, slice), c);
    });
  }

  end(): void {
    for (let i = this.used; i < this.pool.length; i++) this.pool[i]!.mesh.visible = false;
    this.near.end();
    this.distant.end();
    for (const [a, b] of this.shaped.values()) {
      a.end();
      b.end();
    }
    this.far = false;
  }
}
