import { worthHidingBehind, type Solid } from './behind';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type ColorRepresentation,
  type Material,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CollisionWorld } from '../physics/collision';
import { weather } from './concrete';
import { terrainHeight } from './terrain';

const corner = new Vector3();

export interface PartOptions {
  /** Add a matching collider (default true). */
  collide?: boolean;
  /** Random brightness variation per part, 0..1, for grime and weathering. */
  jitter?: number;
  /** Extra local rotation in degrees. */
  yawDeg?: number;
  pitchDeg?: number;
  rollDeg?: number;
  /** Collider only: a railing, solid to walk into but shot and seen through. */
  seeThrough?: boolean;
}

/** A rectangular hole: `a` runs along the wall/slab, `b` across it (height for walls). */
export interface Hole {
  a0: number;
  a1: number;
  b0: number;
  b1: number;
}

const DEG = Math.PI / 180;
/** Parts this small in every direction (m) count as fine trim (see buildChunks). */
const FINE_MAX = 0.5;
/** ...and so do thin strips: no thicker than this across, up to FINE_THIN_MAX long. */
const FINE_THIN = 0.15;
const FINE_THIN_MAX = 3;
/** Beyond this distance (m) from the camera, a square's fine trim isn't drawn. */
export const FINE_RANGE = 180;
/** And the very smallest, thinner than a pixel beyond this: window bars, door handles, flower heads. */
export const CLOSE_RANGE = 70;
/** Parts under this size (m) that aren't trim (bins, benches, sheds, porches...) count as small... */
const SMALL_MAX = 2;
/** ...and aren't drawn beyond this distance (m), deep in the fog. */
export const SMALL_RANGE = 320;
const ONE = new Vector3(1, 1, 1);

/**
 * Collects many simple parts (boxes, cylinders, roof prisms) into ONE mesh
 * with per-vertex colours, so a whole building is a single draw call, and adds
 * a collider for each part as it goes. With no collision world it builds the
 * mesh only (used for vehicles, which have their own moving colliders).
 *
 * Parts are given in local coordinates of the current frame (see setFrame),
 * so a building can be described once and placed anywhere at any heading.
 */
export class StaticBuilder {
  private readonly parts: BufferGeometry[] = [];
  /** The big solid blocks among the parts (see behind.ts). */
  readonly solids: Solid[] = [];
  /** Set while building on a plot already levelled all over: nothing needs stretching down to the ground. */
  levelPlot = false;
  /** What each colour is made of (see bankSkin.ts). While it's set, every part carries its `kind`, for a material that tells them apart. */
  kinds: ReadonlyMap<number, number> | null = null;
  /** What the next parts are made of (see skins.ts); 0 is plain. */
  skin = 0;
  private readonly frame: Matrix4;
  private readonly frameRot: Quaternion;
  private readonly rand: () => number;
  private readonly saved: { frame: Matrix4; rot: Quaternion }[] = [];

  constructor(
    private readonly collision: CollisionWorld | null,
    seed = 1,
    shares?: StaticBuilder,
  ) {
    this.frame = shares?.frame ?? new Matrix4();
    this.frameRot = shares?.frameRot ?? new Quaternion();
    this.rand = mulberry32(seed);
  }

  /** Place the local origin at (x, y, z), facing `headingDeg` (local −Z points along the heading). */
  setFrame(x: number, y: number, z: number, headingDeg = 0): this {
    this.frameRot.setFromAxisAngle(new Vector3(0, 1, 0), -headingDeg * DEG);
    this.frame.compose(new Vector3(x, y, z), this.frameRot, ONE);
    return this;
  }

  /**
   * Move the frame to a point in the current frame, turned by `yawDeg`, so a
   * sub-structure can be described in its own coordinates. Undo with popFrame().
   */
  pushFrame(x: number, y: number, z: number, yawDeg = 0): this {
    this.saved.push({ frame: this.frame.clone(), rot: this.frameRot.clone() });
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -yawDeg * DEG);
    this.frame.multiply(new Matrix4().compose(new Vector3(x, y, z), turn, ONE));
    this.frameRot.multiply(turn);
    return this;
  }

  popFrame(): this {
    const s = this.saved.pop();
    if (s) {
      this.frame.copy(s.frame);
      this.frameRot.copy(s.rot);
    }
    return this;
  }

  /** Like sibling(), but always drawing wherever this one is: for lit parts put in alongside the rest. */
  twin(seed = 3): StaticBuilder {
    return new StaticBuilder(null, seed, this);
  }

  /** A separate builder, set down where this one is now, that adds nothing solid (for see-through or glowing parts). */
  sibling(seed = 2): StaticBuilder {
    const b = new StaticBuilder(null, seed);
    b.frame.copy(this.frame);
    b.frameRot.copy(this.frameRot);
    b.levelPlot = this.levelPlot;
    b.kinds = this.kinds;
    return b;
  }

  /** Where the frame is, as a matrix (don't change it). */
  get matrix(): Matrix4 {
    return this.frame;
  }

  /** World position of a point given in the current frame's local coordinates. */
  toWorld(x: number, y: number, z: number): Vector3 {
    return new Vector3(x, y, z).applyMatrix4(this.frame);
  }

  /** The current frame's orientation (for placing separate meshes such as signs). */
  get rotation(): Quaternion {
    return this.frameRot.clone();
  }

  /** Box by centre and full size. */
  box(
    cx: number, cy: number, cz: number,
    sx: number, sy: number, sz: number,
    color: ColorRepresentation,
    opts: PartOptions = {},
  ): this {
    const { center, rot } = this.place(cx, cy, cz, opts);
    if (!opts.pitchDeg && !opts.rollDeg && Math.max(sx, sz) >= 1.2) sy = this.reachGround(center, rot, sx, sy, sz);
    const geo = new BoxGeometry(sx, sy, sz).applyMatrix4(new Matrix4().compose(center, rot, ONE));
    this.add(geo, color, opts.jitter);
    if (worthHidingBehind(sx, sy, sz)) this.solids.push({ c: center.clone(), h: new Vector3(sx / 2, sy / 2, sz / 2), q: rot.clone() });
    if (opts.collide !== false) this.collision?.addBox(center, new Vector3(sx / 2, sy / 2, sz / 2), rot);
    return this;
  }

  /**
   * A wall, block, lawn or plinth standing on the ground: on a slope one end
   * of it would hang in the air, so stretch it down (moving `center`) to just
   * below the lowest ground under it. Returns the new height. Boxes that
   * aren't standing on the ground (upper floors, roofs) are left alone.
   */
  private reachGround(center: Vector3, rot: Quaternion, sx: number, sy: number, sz: number): number {
    if (this.levelPlot) return sy;
    const bottom = center.y - sy / 2;
    const here = terrainHeight(center.x, center.z);
    if (bottom - here > 0.8 || bottom - here < -0.6) return sy;
    let low = here;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      corner.set((a * sx) / 2, 0, (b * sz) / 2).applyQuaternion(rot);
      low = Math.min(low, terrainHeight(center.x + corner.x, center.z + corner.z));
    }
    const want = Math.max(low - 0.15, bottom - 8);
    if (want >= bottom - 0.02) return sy;
    const top = bottom + sy;
    center.y = (top + want) / 2;
    return top - want;
  }

  /** Upright cylinder by base centre. */
  cylinder(
    cx: number, baseY: number, cz: number,
    radius: number, height: number,
    color: ColorRepresentation,
    opts: PartOptions = {},
  ): this {
    const base = new Vector3(cx, baseY, cz).applyMatrix4(this.frame);
    const geo = new CylinderGeometry(radius, radius, height, 10).translate(base.x, base.y + height / 2, base.z);
    this.add(geo, color, opts.jitter);
    if (opts.collide !== false) this.collision?.addCylinder(base, height, radius);
    return this;
  }

  /**
   * Cylinder by its centre, rotated with opts (pitch/roll/yaw): wheels, gun
   * barrels, pipes. Axis is local Y before rotation, so rollDeg 90 lays it
   * along X and pitchDeg −90 points it along −Z.
   */
  rod(
    cx: number, cy: number, cz: number,
    radius: number, length: number,
    color: ColorRepresentation,
    opts: PartOptions = {},
  ): this {
    const { center, rot } = this.place(cx, cy, cz, opts);
    const geo = new CylinderGeometry(radius, radius, length, 12).applyMatrix4(new Matrix4().compose(center, rot, ONE));
    this.add(geo, color, opts.jitter);
    if (opts.collide !== false) this.collision?.addCylinderAt(center, rot, length, radius);
    return this;
  }

  /**
   * A smooth body lofted through cross-sections along local Z (car bodies,
   * canopies). Each section is a rounded box: half-width `w`, bottom `y0`,
   * top `y1`, squareness `n` (2 = ellipse, higher = boxier), and `top`, how
   * much narrower the top is than the bottom (0 = straight sides, 0.3 = the
   * roof 30% narrower: tumblehome). Ends are capped. No collider.
   */
  loft(
    sections: { z: number; w: number; y0: number; y1: number; n?: number; top?: number }[],
    color: ColorRepresentation,
    ring = 40,
  ): this {
    const pos: number[] = [];
    const rings: Vector3[][] = sections.map((sec) => {
      const n = sec.n ?? 3;
      const hh = (sec.y1 - sec.y0) / 2;
      const my = (sec.y0 + sec.y1) / 2;
      const pts: Vector3[] = [];
      for (let i = 0; i < ring; i++) {
        const a = (i / ring) * Math.PI * 2;
        const c = Math.cos(a);
        const sn = Math.sin(a);
        const ex = 2 / n;
        const u = Math.sign(sn) * Math.abs(sn) ** ex; // -1 bottom .. 1 top
        const narrow = 1 - (sec.top ?? 0) * Math.max(0, (u - 0.3) / 0.7) ** 2; // upright sides, curving in near the top
        const x = Math.sign(c) * Math.abs(c) ** ex * sec.w * narrow;
        pts.push(new Vector3(x, my + u * hh, sec.z).applyMatrix4(this.frame));
      }
      return pts;
    });
    const tri = (a: Vector3, b: Vector3, c: Vector3) => pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z); // (wound to face outwards)
    for (let k = 0; k < rings.length - 1; k++) {
      const r0 = rings[k]!;
      const r1 = rings[k + 1]!;
      const front = sections[k + 1]!.z < sections[k]!.z;
      for (let i = 0; i < ring; i++) {
        const j = (i + 1) % ring;
        if (front) {
          tri(r0[i]!, r0[j]!, r1[j]!);
          tri(r0[i]!, r1[j]!, r1[i]!);
        } else {
          tri(r0[i]!, r1[j]!, r0[j]!);
          tri(r0[i]!, r1[i]!, r1[j]!);
        }
      }
    }
    // Caps: fan from each end ring's middle.
    for (const [k, flip] of [[0, true], [rings.length - 1, false]] as const) {
      const r = rings[k]!;
      const mid = r.reduce((m, v) => m.add(v), new Vector3()).multiplyScalar(1 / r.length);
      const back = sections[rings.length - 1]!.z > sections[0]!.z;
      for (let i = 0; i < ring; i++) {
        const j = (i + 1) % ring;
        if (flip === back) tri(mid, r[i]!, r[j]!);
        else tri(mid, r[j]!, r[i]!);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    // Smooth normals across the body: merge shared vertices, compute, then unpack.
    const smooth = mergeVertices(geo, 1e-4);
    smooth.computeVertexNormals();
    this.add(smooth.toNonIndexed(), color);
    return this;
  }

  /** Invisible collision box (for runs of small parts that share one collider). */
  collider(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, opts: PartOptions = {}): this {
    const { center, rot } = this.place(cx, cy, cz, opts);
    this.collision?.addBox(center, new Vector3(sx / 2, sy / 2, sz / 2), rot, opts.seeThrough);
    return this;
  }

  /**
   * Gable roof: a triangular prism whose base is w (local X) by d (local Z),
   * with the ridge running along Z at height h above `baseY`.
   */
  prism(cx: number, baseY: number, cz: number, w: number, d: number, h: number, color: ColorRepresentation): this {
    const hw = w / 2;
    const hd = d / 2;
    const p = [
      [-hw, 0, -hd], [hw, 0, -hd], [0, h, -hd],
      [-hw, 0, hd], [hw, 0, hd], [0, h, hd],
    ].map(([x = 0, y = 0, z = 0]) => new Vector3(cx + x, baseY + y, cz + z).applyMatrix4(this.frame));
    const tris = [
      [0, 2, 1], [3, 4, 5], // gable ends
      [0, 3, 5], [0, 5, 2], // left slope
      [1, 2, 5], [1, 5, 4], // right slope
      [0, 1, 4], [0, 4, 3], // underside
    ];
    const pos = new Float32Array(tris.length * 9);
    tris.forEach((t, i) => t.forEach((vi, k) => pos.set(p[vi]?.toArray() ?? [], i * 9 + k * 3)));
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    this.add(geo, color);
    this.collision?.addConvexHull(new Float32Array(p.flatMap((v) => v.toArray())));
    return this;
  }

  /**
   * A convex profile (x, y pairs, either winding) extruded along local Z from
   * z0 to z1, with a collider. `slope` shears it up towards −Z (rise per metre)
   * so it can follow a gradient with its sides staying vertical.
   */
  extrude(profile: [number, number][], z0: number, z1: number, color: ColorRepresentation, slope = 0): this {
    let pts = profile;
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i]!;
      const [x1, y1] = pts[(i + 1) % pts.length]!;
      area += x0 * y1 - x1 * y0;
    }
    if (area < 0) pts = [...pts].reverse(); // make it anticlockwise seen from +Z
    const at = (i: number, z: number) => {
      const [x, y] = pts[i % pts.length]!;
      return new Vector3(x, y - z * slope, z).applyMatrix4(this.frame).toArray();
    };
    const tris: number[][] = [];
    for (let i = 1; i < pts.length - 1; i++) {
      tris.push([...at(0, z1), ...at(i, z1), ...at(i + 1, z1)]); // +Z cap
      tris.push([...at(0, z0), ...at(i + 1, z0), ...at(i, z0)]); // −Z cap
    }
    for (let i = 0; i < pts.length; i++) {
      tris.push([...at(i, z0), ...at(i + 1, z0), ...at(i + 1, z1)]);
      tris.push([...at(i, z0), ...at(i + 1, z1), ...at(i, z1)]);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(tris.flat()), 3));
    geo.computeVertexNormals();
    this.add(geo, color);
    const hull = pts.flatMap((_, i) => [...at(i, z0), ...at(i, z1)]);
    this.collision?.addConvexHull(new Float32Array(hull));
    return this;
  }

  /**
   * A wall with rectangular openings (windows, doors, holes).
   * axis 'x': the wall runs along local X at z = `at`; 'z': runs along local Z at x = `at`.
   * Openings use a = position along the wall, b = height.
   */
  wall(
    axis: 'x' | 'z', at: number,
    a0: number, a1: number, y0: number, y1: number,
    thickness: number, color: ColorRepresentation,
    openings: Hole[] = [], opts: PartOptions = {},
  ): this {
    for (const r of solidRects(a0, a1, y0, y1, openings)) {
      const along = (r.a0 + r.a1) / 2;
      const len = r.a1 - r.a0;
      const cy = (r.b0 + r.b1) / 2;
      const h = r.b1 - r.b0;
      if (axis === 'x') this.box(along, cy, at, len, h, thickness, color, opts);
      else this.box(at, cy, along, thickness, h, len, color, opts);
    }
    return this;
  }

  /** Horizontal slab from x0..x1, z0..z1 with its top at `topY`, minus holes (a = x, b = z). */
  slab(
    x0: number, x1: number, z0: number, z1: number,
    topY: number, thickness: number, color: ColorRepresentation,
    holes: Hole[] = [], opts: PartOptions = {},
  ): this {
    for (const r of solidRects(x0, x1, z0, z1, holes)) {
      this.box((r.a0 + r.a1) / 2, topY - thickness / 2, (r.b0 + r.b1) / 2, r.a1 - r.a0, thickness, r.b1 - r.b0, color, opts);
    }
    return this;
  }

  /**
   * Merge everything collected into shadow-casting meshes, one per `cell` m
   * square of the map (each part goes in the square its middle is in). The
   * renderer skips a mesh that's off screen, and the shadow pass skips one
   * outside the shadow area round you, so splitting a big map up like this
   * means far less is drawn each frame than one mesh of the whole lot.
   */
  buildChunks(cell: number): Group {
    const group = new Group();
    // Each square gets two meshes: the main shapes, and the fine trim (window
    // frames, sills, gutters, railings, fence posts, chimney pots...) that's
    // only a pixel or two across from far off. The trim is listed in
    // group.userData.fine so the map can stop drawing it beyond FINE_RANGE.
    const cells = new Map<string, { main: BufferGeometry[]; small: BufferGeometry[]; fine: BufferGeometry[]; close: BufferGeometry[] }>();
    const box = new Vector3();
    const size = new Vector3();
    for (const part of this.parts) {
      part.computeBoundingBox();
      part.boundingBox!.getCenter(box);
      part.boundingBox!.getSize(size);
      const [, b, c] = [size.x, size.y, size.z].sort((p, q) => p - q) as [number, number, number];
      // (Some parts say which they are.)
      const says = part.userData.draw as 'main' | 'small' | 'fine' | 'close' | undefined;
      const fine = says ? says === 'fine' : c < FINE_MAX || (b < FINE_THIN && c < FINE_THIN_MAX);
      const key = `${Math.floor(box.x / cell)},${Math.floor(box.z / cell)}`;
      let entry = cells.get(key);
      if (!entry) cells.set(key, (entry = { main: [], small: [], fine: [], close: [] }));
      (says === 'close' ? entry.close : fine ? entry.fine : (says ? says === 'small' : c < SMALL_MAX) ? entry.small : entry.main).push(part);
    }
    // The grey parts look like concrete (see concrete.ts); trim's too small for it to show.
    const plain = new MeshLambertMaterial({ vertexColors: true });
    const material = weather(new MeshLambertMaterial({ vertexColors: true }), 'built');
    const fineMeshes: Mesh[] = [];
    const smallMeshes: Mesh[] = [];
    const closeMeshes: Mesh[] = [];
    for (const { main, small, fine, close } of cells.values()) {
      for (const [parts, isFine, isSmall] of [[main, false, false], [small, false, true], [fine, true, false], [close, true, false]] as const) {
        if (!parts.length) continue;
        const skinned = evenKinds(parts, isFine ? -1 : 0);
        const merged = mergeGeometries(parts);
        if (!merged) continue;
        merged.computeBoundingSphere();
        const mesh = new Mesh(merged, isFine && !skinned ? plain : material);
        // Trim is too small to cast a shadow worth the shadow pass's time.
        mesh.castShadow = !isFine;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        if (isFine) (parts === close ? closeMeshes : fineMeshes).push(mesh);
        if (isSmall) smallMeshes.push(mesh);
      }
    }
    group.userData.fine = fineMeshes;
    group.userData.small = smallMeshes;
    group.userData.close = closeMeshes;
    group.matrixAutoUpdate = false;
    return group;
  }

  /** Merge everything collected into one shadow-casting mesh. */
  build(): Mesh {
    const merged = mergeGeometries(this.parts);
    if (!merged) throw new Error('StaticBuilder: nothing to merge');
    const mesh = new Mesh(merged, new MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private place(cx: number, cy: number, cz: number, opts: PartOptions): { center: Vector3; rot: Quaternion } {
    const center = new Vector3(cx, cy, cz).applyMatrix4(this.frame);
    const local = new Quaternion().setFromEuler(
      new Euler((opts.pitchDeg ?? 0) * DEG, (opts.yawDeg ?? 0) * DEG, (opts.rollDeg ?? 0) * DEG, 'YXZ'),
    );
    return { center, rot: this.frameRot.clone().multiply(local) };
  }

  /**
   * A solid with flat sides, by its corners and faces (each face's corners anticlockwise seen from
   * outside). Its collider is the hull round the corners.
   */
  solid(corners: [number, number, number][], faces: number[][], color: ColorRepresentation, opts: PartOptions = {}): this {
    const p = corners.map((c) => new Vector3(...c).applyMatrix4(this.frame));
    const pos: number[] = [];
    for (const f of faces) for (let i = 1; i < f.length - 1; i++) for (const k of [f[0]!, f[i]!, f[i + 1]!]) pos.push(...p[k]!.toArray());
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.computeVertexNormals();
    this.add(geo, color, opts.jitter);
    if (opts.collide !== false) this.collision?.addConvexHull(new Float32Array(p.flatMap((v) => v.toArray())));
    return this;
  }

  /** A ready-made shape in world coordinates that brings its own vertex colours (hedges, walls). No collider. */
  raw(geo: BufferGeometry, color?: number): this {
    const g = indexed(geo);
    g.deleteAttribute('uv');
    this.kindOf(g, color);
    this.parts.push(g);
    return this;
  }

  /** Normalise a part to indexed position+normal+colour so all parts can merge. */
  private add(geo: BufferGeometry, color: ColorRepresentation, jitter = 0): void {
    const g = indexed(geo);
    g.deleteAttribute('uv');
    const c = new Color(color).multiplyScalar(1 - jitter / 2 + this.rand() * jitter);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new BufferAttribute(colors, 3));
    this.kindOf(g, color);
    this.parts.push(g);
  }
  private kindOf(g: BufferGeometry, color?: ColorRepresentation): void {
    if (this.skin) g.userData.kind = this.skin;
    if (!this.kinds) return;
    const kind = typeof color === 'number' ? this.kinds.get(color) ?? 0 : 0;
    g.setAttribute('kind', new BufferAttribute(new Uint8Array(g.getAttribute('position').count).fill(kind), 1));
    g.userData.kind = kind;
  }

  /** How many parts there are so far; and, later, every part since then taken back out as two meshes: the main shapes, and the fine trim (null if there's none). */
  get mark(): number {
    return this.parts.length;
  }
  takeSince(mark: number, material: Material): { main: Mesh; fine: Mesh | null } {
    const sorted: [BufferGeometry[], BufferGeometry[]] = [[], []];
    for (const p of this.parts.splice(mark)) sorted[isFine(p) ? 1 : 0].push(p);
    const [main, fine] = sorted.map((list, i) => {
      if (!list.length) return null;
      const m = new Mesh(mergeGeometries(list), material);
      m.geometry.computeBoundingSphere();
      m.castShadow = i === 0;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      return m;
    });
    return { main: main!, fine: fine ?? null };
  }
}

/** Parts merged together must all say what they're made of, or none: fill in the ones that don't with `other` (−1 is trim, left plain). Returns whether any did. */
function evenKinds(parts: BufferGeometry[], other: number): boolean {
  const drop = !parts.some((p) => p.userData.kind);
  for (const p of parts) {
    p.deleteAttribute('kind');
    if (!drop) p.setAttribute('kind', new BufferAttribute(new Float32Array(p.getAttribute('position').count).fill((p.userData.kind as number | undefined) || other), 1));
  }
  return !drop;
}

const extent = new Vector3();
/** Trim: only a pixel or two across from far off. */
function isFine(part: BufferGeometry): boolean {
  part.computeBoundingBox();
  part.boundingBox!.getSize(extent);
  const [, b, c] = [extent.x, extent.y, extent.z].sort((p, q) => p - q) as [number, number, number];
  // (A hair under, so a part right on the limit falls the same side whatever the rounding: see bankSkin.ts.)
  return c < FINE_MAX - 1e-3 || (b < FINE_THIN - 1e-3 && c < FINE_THIN_MAX - 1e-3);
}

/** Every part shares corners through an index (a box is 24 points to work out rather than 36). */
function indexed(geo: BufferGeometry): BufferGeometry {
  if (!geo.index) geo.setIndex([...Array(geo.getAttribute('position').count).keys()]);
  return geo;
}

/**
 * Split a rectangle (a0..a1 × b0..b1) minus rectangular holes into solid rectangles:
 * cut into strips at every hole edge along `a`, then within each strip keep the
 * `b` ranges no hole covers.
 */
/** What's left of a rectangle once the holes are taken out, in as few rectangles as it takes. */
export function solidRects(a0: number, a1: number, b0: number, b1: number, holes: Hole[]): Hole[] {
  const cuts = [a0, a1, ...holes.flatMap((h) => [h.a0, h.a1])].filter((v) => v >= a0 && v <= a1).sort((p, q) => p - q);
  const out: Hole[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const s0 = cuts[i] ?? 0;
    const s1 = cuts[i + 1] ?? 0;
    if (s1 - s0 < 1e-4) continue;
    const mid = (s0 + s1) / 2;
    const blocking = holes.filter((h) => h.a0 < mid && h.a1 > mid).sort((p, q) => p.b0 - q.b0);
    let y = b0;
    for (const h of blocking) {
      if (h.b0 > y) out.push({ a0: s0, a1: s1, b0: y, b1: Math.min(h.b0, b1) });
      y = Math.max(y, h.b1);
    }
    if (y < b1) out.push({ a0: s0, a1: s1, b0: y, b1 });
  }
  return out;
}

/** Small seeded PRNG (mulberry32), so layouts are identical every run. */
export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
