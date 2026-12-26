import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, MeshStandardMaterial, Plane, SphereGeometry, Vector3 } from 'three';
import { Cops, copsReady, type CopLook, type Held } from '../police/bodies';
import { bodyShapes, softBox } from './bodyShapes';
import { BossBody } from '../zombies/bossBody';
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
/** People nearer than this (m, as it looks on screen) get shaped bodies rather than boxes. */
export const CLOSE_UP = 24;
const slice = new Matrix4();
const sliced = new Matrix4();
const sliceScale = new Vector3();

/** Room a batch starts with. */
const START = 1024;

/** The same shape under a name of its own, so batches sharing it don't undo each other's set-up at every draw. */
function own(geometry: BufferGeometry): BufferGeometry {
  const g = new BufferGeometry();
  g.index = geometry.index;
  for (const [name, a] of Object.entries(geometry.attributes)) g.setAttribute(name, a);
  return g;
}

/** One batch of instanced unit cubes, refilled each frame. */
class Batch {
  readonly mesh: InstancedMesh;
  n = 0;
  /** Room in it now. Kept near what's in use, as some browsers copy the whole list whenever part of it changes. */
  private room: number;
  private roomy = 0;

  constructor(
    private readonly capacity: number,
    geometry: BufferGeometry,
    material: MeshLambertMaterial,
    shadows: boolean,
    private readonly hideEmpty = false,
  ) {
    this.room = Math.min(START, capacity);
    this.mesh = new InstancedMesh(own(geometry), material, this.room);
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = true;
    // Instances are spread over the whole map; the default bounding sphere would cull them wrongly.
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new Color());
    this.mesh.count = 0;
  }

  push(m: Matrix4, c: Color): void {
    if (this.n >= this.room) {
      if (this.room >= this.capacity) return;
      this.resize(Math.min(this.capacity, this.room * 2));
    }
    this.mesh.setMatrixAt(this.n, m);
    this.mesh.setColorAt(this.n, c);
    this.n++;
  }

  private resize(room: number): void {
    this.room = room;
    const mesh = this.mesh;
    mesh.dispose(); // lets go of the old lists; the new ones are sent at the next draw
    const matrices = new InstancedBufferAttribute(new Float32Array(this.room * 16), 16);
    matrices.array.set(mesh.instanceMatrix.array.subarray(0, room * 16));
    mesh.instanceMatrix = matrices;
    const colours = new InstancedBufferAttribute(new Float32Array(this.room * 3), 3);
    colours.array.set(mesh.instanceColor!.array.subarray(0, room * 3));
    mesh.instanceColor = colours;
  }

  end(): void {
    // Mostly empty for a good few seconds (after a crowd): back to a smaller list.
    this.roomy = this.room > START && this.n < this.room / 4 ? this.roomy + 1 : 0;
    if (this.roomy > 240) {
      this.roomy = 0;
      this.resize(Math.max(START, this.n * 2));
    }
    const mesh = this.mesh;
    mesh.count = this.n;
    if (this.hideEmpty) mesh.visible = this.n > 0;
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

/** Most stripes a shaped body part can wear. */
const MAX_BANDS = 6;

/**
 * Clothes for the shaped body parts: each instance carries its own stripes of
 * colour (bottom to top, packed six to an instance), so a striped sleeve is
 * one instance however many colours it has.
 */
function clothing(): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 bandLow;\nattribute vec3 bandHigh;\nattribute float bandCount;\nflat varying vec3 vLow;\nflat varying vec3 vHigh;\nflat varying float vCount;\nvarying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLow = bandLow; vHigh = bandHigh; vCount = bandCount; vUp = position.y + 0.5;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nflat varying vec3 vLow;\nflat varying vec3 vHigh;\nflat varying float vCount;\nvarying float vUp;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float band = clamp(floor(vUp * vCount), 0.0, vCount - 1.0);
        vec3 three_ = band < 2.5 ? vLow : vHigh;
        float at = band < 2.5 ? band : band - 3.0;
        float packed_ = floor((at < 0.5 ? three_.x : at < 1.5 ? three_.y : three_.z) + 0.5);
        vec3 cloth = vec3(floor(packed_ / 65536.0), mod(floor(packed_ / 256.0), 256.0), mod(packed_, 256.0)) / 255.0;
        diffuseColor.rgb *= pow(cloth, vec3(2.2));`);
  };
  mat.customProgramCacheKey = () => 'clothing';
  return mat;
}

/** Everyone's left arms, say: one shaped body part, drawn for all the people close by. */
class PartBatch {
  readonly mesh: InstancedMesh;
  private readonly low: InstancedBufferAttribute;
  private readonly high: InstancedBufferAttribute;
  private readonly count: InstancedBufferAttribute;
  n = 0;

  constructor(private readonly capacity: number, geometry: BufferGeometry, material: MeshLambertMaterial) {
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.low = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.high = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.count = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    geometry.setAttribute('bandLow', this.low);
    geometry.setAttribute('bandHigh', this.high);
    geometry.setAttribute('bandCount', this.count);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  push(m: Matrix4, bands: readonly Color[]): boolean {
    if (this.n >= this.capacity) return false;
    const k = Math.min(MAX_BANDS, bands.length);
    this.mesh.setMatrixAt(this.n, m);
    for (let i = 0; i < k; i++) (i < 3 ? this.low : this.high).array[this.n * 3 + (i % 3)] = bands[i]!.getHex();
    this.count.array[this.n] = k;
    this.n++;
    return true;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const [a, w] of [[this.mesh.instanceMatrix, 16], [this.low, 3], [this.high, 3], [this.count, 1]] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * w);
      a.needsUpdate = true;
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
/** A view that takes in everything. */
const EVERYWHERE = new Frustum(...Array.from({ length: 6 }, () => new Plane(new Vector3(0, 1, 0), 1e6)));

/** Stands in until a body is dressed. */
const nothing = new MeshStandardMaterial();

export class PartRenderer {
  readonly mesh: InstancedMesh;
  readonly farMesh: InstancedMesh;
  /** Put what's pushed next in the far batch (no shadows). */
  far = false;
  /** What's pushed next is close enough to see: shaped limbs and softened edges, where this renderer has them. */
  close = false;
  /** Extra meshes for the rounded shapes (players' kit), to add to the scene alongside `mesh` and `farMesh`. */
  readonly shapeMeshes: InstancedMesh[] = [];
  /** Sculpted soldiers (see operatorModel.ts), also to add to the scene. */
  readonly bodies = new Group();
  private readonly pool: OperatorBody[] = [];
  private used = 0;
  private readonly bosses: BossBody[] = [];
  private bossUsed = 0;
  private cops: Cops | null = null;
  /** Where they're seen from: beyond NEAR_BODY m they're drawn from the light model. */
  readonly eye = new Vector3();
  /** What the camera takes in, and how far it's zoomed in (1: not at all). Set by whoever draws; everything, until then. */
  readonly view = { sees: EVERYWHERE, zoom: 1 };
  private readonly near: Batch;
  private readonly distant: Batch;
  private readonly shaped = new Map<Shape, [Batch, Batch]>();

  private readonly parts: PartBatch[] = [];
  private readonly partOf: (number | undefined)[] = [];
  private readonly soft: Batch | null = null;

  /** `closeUp`: how many people can be drawn with shaped bodies at once (0 for boxes only). */
  constructor(capacity: number, farCapacity = 0, shapeCapacity = 0, closeUp = 0) {
    const geometry = new BoxGeometry(1, 1, 1);
    const material = new MeshLambertMaterial();
    this.near = new Batch(capacity, geometry, material, true);
    this.distant = new Batch(Math.max(1, farCapacity), geometry, material, false);
    this.mesh = this.near.mesh;
    this.farMesh = this.distant.mesh;
    if (closeUp > 0) {
      const { geos, of } = bodyShapes();
      const cloth = clothing();
      this.partOf = of;
      this.parts = geos.map((g, i) => new PartBatch(closeUp * of.filter((o) => o === i).length, g, cloth));
      this.soft = new Batch(closeUp * 45, softBox(), material, true, true);
      this.shapeMeshes.push(...this.parts.map((p) => p.mesh), this.soft.mesh);
    }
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

  /** Draw body part `part` (see humanoid.ts): shaped when close, else as a box. */
  pushPart(part: number, m: Matrix4, bands: readonly Color[], shape?: Shape): void {
    const i = this.close && !shape && !this.far && bands.length <= MAX_BANDS ? this.partOf[part] : undefined;
    if (i === undefined || !this.parts[i]!.push(m, bands)) this.pushBands(m, bands, shape);
  }

  /** Draw a small thing fixed to someone: a box, with its edges softened when close. */
  pushSmall(m: Matrix4, c: Color): void {
    if (this.close && !this.far && this.soft) this.soft.push(m, c);
    else this.push(m, c);
  }

  /** Draw Patient Zero in this pose (see bossBody.ts); `shut`: how closed his jaw is. */
  pushBoss(frames: readonly Matrix4[], shut: number): void {
    let b = this.bosses[this.bossUsed++];
    if (!b) {
      b = new BossBody();
      this.bosses.push(b);
      this.bodies.add(b.mesh);
    }
    b.pose(frames, shut, this.close, !this.far);
  }

  begin(): void {
    for (const p of this.parts) p.n = 0;
    if (this.soft) this.soft.n = 0;
    this.close = false;
    this.near.n = 0;
    this.distant.n = 0;
    for (const [a, b] of this.shaped.values()) a.n = b.n = 0;
    this.far = false;
    this.used = this.bossUsed = 0;
  }

  /** Draw a sculpted police officer in this pose. False if the models aren't here (yet). */
  pushCop(look: CopLook, frames: readonly Matrix4[], hands: readonly [Matrix4, Matrix4], how: Manner, held?: Held, gun?: Matrix4): boolean {
    if (!copsReady()) return false;
    if (!this.cops) this.bodies.add((this.cops = new Cops()).group);
    this.cops.push(look, frames, hands, how, this.eye, this.view, this.far, held, gun);
    return true;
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
    b.shadow.visible = !this.far;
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
    for (let i = this.bossUsed; i < this.bosses.length; i++) this.bosses[i]!.mesh.visible = false;
    for (let i = this.used; i < this.pool.length; i++) this.pool[i]!.mesh.visible = false;
    this.cops?.end();
    for (const p of this.parts) p.end();
    this.soft?.end();
    this.near.end();
    this.distant.end();
    for (const [a, b] of this.shaped.values()) {
      a.end();
      b.end();
    }
    this.far = false;
  }
}
