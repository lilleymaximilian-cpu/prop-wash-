import { Box3, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { SHADOW_LAYER } from './sky';

/**
 * Leaves out of the picture whatever is wholly behind a solid building.
 *
 * Every big solid block of the map (a terrace, a wall, a tower) hides all
 * that lies behind it as seen from where you are: the space bounded by the
 * faces turned towards you and the planes from your eye through its outline.
 * Anything entirely inside one block's space can't be seen, so it isn't
 * drawn. It's exact, worked out afresh for each frame, and errs on the side
 * of drawing. Hidden things still cast their shadows.
 */

/** A solid box: centre, half size and turn. */
export interface Solid {
  c: Vector3;
  h: Vector3;
  q: Quaternion;
}

/** Most blocks tried at once: the ones that fill most of the view. */
const TRIED = 14;
/** Slack (m), so rounding never hides what's right on an edge. */
const SLACK = 0.03;
/** How far down (m) a block standing on the ground hides: there's only earth under it. */
const EARTH = 25;

/** Big enough to be worth trying as something to hide behind. */
export function worthHidingBehind(sx: number, sy: number, sz: number): boolean {
  const [, b, c] = [sx, sy, sz].sort((p, q) => p - q) as [number, number, number];
  return b >= 3.5 && c >= 5 && sy >= 3;
}

interface Item {
  root: Object3D;
  /** Lowest and highest corner in the world, or (for something that moves) how big a ball holds it. */
  corners: Float32Array | null;
  radius: number;
  hidden: boolean;
}

const EDGES: readonly (readonly [number, number, number])[] = [
  // An axis the edge runs along, and which side of the box it's on in the other two.
  [0, -1, -1], [0, -1, 1], [0, 1, -1], [0, 1, 1],
  [1, -1, -1], [1, -1, 1], [1, 1, -1], [1, 1, 1],
  [2, -1, -1], [2, -1, 1], [2, 1, -1], [2, 1, 1],
];
const eye = new Vector3();
const local = new Vector3();
const inv = new Quaternion();
const a = new Vector3();
const b = new Vector3();
const n = new Vector3();
const at = new Vector3();
const box = new Box3();

export class Behind {
  private readonly items: Item[] = [];
  private readonly movers = new Map<Object3D, Item>();
  private readonly solids: Solid[] = [];
  private readonly nearest: { s: Solid; score: number }[] = [];
  /** Planes (x, y, z, w) of each block's space, block after block, and where each block's end. */
  private readonly planes = new Float32Array(TRIED * 12 * 4);
  private readonly ends: number[] = [];

  constructor(solids: readonly Solid[], ground: (x: number, z: number) => number) {
    for (const s of solids) {
      const upright = Math.abs(s.q.x) < 1e-4 && Math.abs(s.q.z) < 1e-4;
      if (!upright || s.c.y - s.h.y > ground(s.c.x, s.c.z) + 0.1) this.solids.push(s);
      else this.solids.push({ c: s.c.clone().setY(s.c.y - EARTH / 2), h: s.h.clone().setY(s.h.y + EARTH / 2), q: s.q });
    }
  }

  /** Everything under `root` stays where it is from now on: leave each piece out when it's hidden. */
  addStill(root: Object3D): void {
    root.updateWorldMatrix(true, true);
    root.traverse((o) => {
      if (!(o instanceof Mesh) || o.layers.mask !== 1) return;
      if (o instanceof InstancedMesh) {
        o.computeBoundingBox();
        box.copy(o.boundingBox!);
      } else {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box.copy(o.geometry.boundingBox!);
      }
      if (box.isEmpty()) return;
      box.applyMatrix4(o.matrixWorld as Matrix4);
      const corners = new Float32Array([box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z]);
      this.items.push({ root: o, corners, radius: 0, hidden: false });
    });
  }

  /** From indoors: the sides (four planes) of each gap you can see out through. */
  private openings: readonly number[] | null = null;

  /**
   * Work out what's hidden from `from`. `moving`: things that move, each with
   * the radius (m) of a ball round it. `openings`: see BankView.openings.
   */
  update(from: Vector3, moving: Iterable<{ group: Object3D; radius: number }>, openings: readonly number[] | null = null): void {
    this.openings = openings;
    eye.copy(from);
    this.choose();
    for (const item of this.items) this.set(item, this.covered(item));
    for (const m of moving) {
      let item = this.movers.get(m.group);
      if (!item) this.movers.set(m.group, (item = { root: m.group, corners: null, radius: m.radius, hidden: false }));
      this.set(item, m.group.visible && this.covered(item));
    }
  }

  /** Show everything again (for a picture taken from somewhere else). */
  clear(): void {
    for (const item of this.items) this.set(item, false);
    for (const item of this.movers.values()) this.set(item, false);
  }

  /** The blocks that fill most of the view, and the planes round what each one hides. */
  private choose(): void {
    const best = this.nearest;
    best.length = 0;
    for (const s of this.solids) {
      const d2 = Math.max(1, s.c.distanceToSquared(eye));
      const score = (Math.max(s.h.x, s.h.z) * s.h.y) / d2;
      if (score < 0.002 || (best.length === TRIED && score <= best[TRIED - 1]!.score)) continue;
      let i = best.length;
      while (i > 0 && best[i - 1]!.score < score) i--;
      best.splice(i, 0, { s, score });
      if (best.length > TRIED) best.pop();
    }
    this.ends.length = 0;
    let k = 0;
    const plane = () => {
      this.planes[k++] = n.x;
      this.planes[k++] = n.y;
      this.planes[k++] = n.z;
      this.planes[k++] = -n.dot(at) - SLACK;
    };
    for (const { s } of best) {
      local.subVectors(eye, s.c).applyQuaternion(inv.copy(s.q).conjugate());
      const e = [local.x, local.y, local.z];
      const h = [s.h.x, s.h.y, s.h.z];
      // Which faces are turned to you: -1 or 1 for the side you're on along each axis, 0 when level with the box.
      const side = e.map((v, i) => (v > h[i]! ? 1 : v < -h[i]! ? -1 : 0));
      if (!side[0] && !side[1] && !side[2]) continue; // inside it
      const start = k;
      for (let i = 0; i < 3; i++) {
        if (!side[i]) continue;
        // Behind this face: a plane facing away from you.
        n.set(0, 0, 0).setComponent(i, -side[i]!).applyQuaternion(s.q);
        at.set(0, 0, 0).setComponent(i, side[i]! * h[i]!).applyQuaternion(s.q).add(s.c);
        plane();
      }
      for (const [axis, u, v] of EDGES) {
        const j = (axis + 1) % 3;
        const l = (axis + 2) % 3;
        // On the outline when just one of the two faces it joins is turned to you.
        if ((side[j] === u) === (side[l] === v)) continue;
        a.set(0, 0, 0).setComponent(axis, -h[axis]!).setComponent(j, u * h[j]!).setComponent(l, v * h[l]!).applyQuaternion(s.q).add(s.c);
        b.set(0, 0, 0).setComponent(axis, h[axis]!).setComponent(j, u * h[j]!).setComponent(l, v * h[l]!).applyQuaternion(s.q).add(s.c);
        n.crossVectors(a.sub(eye), b.sub(eye));
        const len = n.length();
        if (len < 1e-6) continue;
        n.divideScalar(len);
        // Pointing inwards, towards the middle of the box.
        if (at.subVectors(s.c, eye).dot(n) < 0) n.negate();
        at.copy(eye);
        plane();
      }
      if (k > start) this.ends.push(k);
    }
  }

  private covered(item: Item): boolean {
    const p = this.planes;
    const c = item.corners;
    if (!c) at.copy(item.root.position);
    if (this.openings && !this.through(item)) return true;
    const px = at.x;
    const py = at.y;
    const pz = at.z;
    let i = 0;
    for (let e = 0; e < this.ends.length; e++) {
      const end = this.ends[e]!;
      let inside = true;
      for (let q = i; q < end && inside; q += 4) {
        const x = p[q]!;
        const y = p[q + 1]!;
        const z = p[q + 2]!;
        const w = p[q + 3]!;
        if (!c) inside = x * px + y * py + z * pz + w >= item.radius;
        // The corner furthest out past this plane decides it.
        else inside = x * c[x > 0 ? 0 : 3]! + y * c[y > 0 ? 1 : 4]! + z * c[z > 0 ? 2 : 5]! + w >= 0;
      }
      if (inside) return true;
      i = end;
    }
    return false;
  }

  /** Is any of it on show through a gap? */
  private through(item: Item): boolean {
    const s = this.openings!;
    const c = item.corners;
    for (let i = 0; i < s.length; i += 16) {
      let on = true;
      for (let k = i; k < i + 16 && on; k += 4) {
        const x = s[k]!;
        const y = s[k + 1]!;
        const z = s[k + 2]!;
        const w = s[k + 3]!;
        if (!c) on = x * at.x + y * at.y + z * at.z + w > -item.radius;
        else on = x * c[x > 0 ? 3 : 0]! + y * c[y > 0 ? 4 : 1]! + z * c[z > 0 ? 5 : 2]! + w > 0;
      }
      if (on) return true;
    }
    return false;
  }

  private set(item: Item, hidden: boolean): void {
    if (item.hidden === hidden) return;
    item.hidden = hidden;
    const flip = (o: Object3D) => {
      if (hidden && o.layers.mask === 1) {
        o.userData.behind = true;
        o.layers.set(SHADOW_LAYER);
      } else if (!hidden && o.userData.behind) {
        o.userData.behind = false;
        o.layers.set(0);
      }
    };
    if (item.corners) flip(item.root);
    else item.root.traverse((o) => { if (!(o as { isLight?: boolean }).isLight) flip(o); });
  }
}
