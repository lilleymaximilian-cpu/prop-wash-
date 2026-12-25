import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3, type Scene } from 'three';
import type { BankNav } from './bankNav';

/** Something to point out on the screen: where the next thing to do is ('goal'), somewhere it might be ('maybe'), or trouble ('alert'). */
export interface HeistMark {
  at: Vector3;
  label: string;
  kind: 'goal' | 'maybe' | 'alert';
  /** How far it is to walk (m), if that's known. */
  far?: number;
}

/** Arrows on the floor: how many, how far apart (m), how far off the nearest one is, and how fast they drift along (m/s). */
const ARROWS = 11;
const GAP = 0.85;
const START = 1.5;
const DRIFT = 0.55;
/** Strayed this far (m) from the way: work out another, but no more often than this (s). */
const STRAY = 1.7;
const AGAIN = 0.5;
/** How far along (m) `ahead` is. */
const AHEAD = 6;

const at = new Vector3();
const dir = new Vector3();
const right = new Vector3();
const up = new Vector3();
const m = new Matrix4();
const q = new Quaternion();
const size = new Vector3();

/** A trail of arrows along the floor, to wherever you've got to get to next in the bank. */
export class Guide {
  private readonly arrows: InstancedMesh;
  /** The way, starting from where it was worked out. */
  private way: Vector3[] = [];
  private to = '';
  private wait = 0;
  private time = 0;
  /** How far it is on foot (m), or null when there's no way being shown. */
  left: number | null = null;
  /** Somewhere a little further along the way (at chest height), while there's a fair way left. */
  readonly ahead = new Vector3();

  constructor(scene: Scene, private readonly nav: BankNav) {
    // A chevron lying flat, pointing towards −Z.
    const g = new BufferGeometry();
    const p = [[0, -0.17], [0.2, 0.05], [0.2, 0.15], [0, -0.07], [-0.2, 0.15], [-0.2, 0.05]];
    g.setAttribute('position', new BufferAttribute(new Float32Array(p.flatMap(([x, z]) => [x!, 0, z!])), 3));
    g.setIndex([0, 3, 1, 1, 3, 2, 0, 5, 3, 5, 4, 3]);
    const look = new MeshBasicMaterial({ color: new Color(0x3ddc84), transparent: true, opacity: 0.85, side: DoubleSide, depthWrite: false, toneMapped: false });
    this.arrows = new InstancedMesh(g, look, ARROWS);
    this.arrows.frustumCulled = false;
    this.arrows.visible = false;
    this.arrows.renderOrder = 3;
    scene.add(this.arrows);
  }

  /** Show the way from `you` (your feet) to the nearest of `goals`; none, or null for you, and it goes. */
  update(dt: number, you: Vector3 | null, goals: readonly Vector3[]): void {
    this.time += dt;
    this.wait -= dt;
    this.left = null;
    this.arrows.visible = false;
    if (!you || !goals.length || !this.nav.ready || !this.nav.covers(you.x, you.z, 1)) {
      this.to = '';
      return;
    }
    const to = goals.map((g) => `${g.x.toFixed(1)},${g.y.toFixed(1)},${g.z.toFixed(1)}`).join('|');
    let near = this.join(you);
    if (to !== this.to || (this.wait <= 0 && (!near || near.off > STRAY))) {
      this.to = to;
      this.wait = AGAIN;
      this.way = [];
      let best = Infinity;
      for (const g of goals) {
        const r = this.nav.route(you, g);
        if (!r) continue;
        const all = [you.clone(), ...r];
        const d = length(all, 0);
        if (d < best) {
          best = d;
          this.way = all;
        }
      }
      near = this.join(you);
    }
    if (!near || near.off > STRAY * 1.5) return;
    this.left = length(this.way, near.leg + 1) + near.at.distanceTo(this.way[near.leg + 1]!);
    // Walk that far along it, and glide there rather than jump round the corners.
    let more = AHEAD;
    at.copy(near.at);
    for (let i = near.leg + 1; i < this.way.length && more > 0; i++) {
      const b = this.way[i]!;
      const d = at.distanceTo(b);
      if (d > 1e-3) at.lerp(b, Math.min(1, more / d));
      more -= d;
    }
    at.y += 1.3;
    if (this.ahead.distanceToSquared(at) > 100) this.ahead.copy(at);
    else this.ahead.lerp(at, 1 - Math.exp(-dt * 6));
    this.lay(near);
  }

  /** Where along the way you are: which leg of it, the spot on that, and how far off it you are. */
  private join(you: Vector3): { leg: number; at: Vector3; off: number } | null {
    let best: { leg: number; at: Vector3; off: number } | null = null;
    for (let i = 0; i + 1 < this.way.length; i++) {
      const a = this.way[i]!;
      dir.copy(this.way[i + 1]!).sub(a);
      const t = Math.max(0, Math.min(1, at.copy(you).sub(a).dot(dir) / Math.max(1e-6, dir.lengthSq())));
      at.copy(a).addScaledVector(dir, t);
      const off = Math.hypot(at.x - you.x, at.z - you.z) + Math.max(0, Math.abs(at.y - you.y) - 0.5);
      if (!best || off < best.off - 0.05) best = { leg: i, at: at.clone(), off };
    }
    return best;
  }

  private lay(from: { leg: number; at: Vector3 }): void {
    let n = 0;
    let next = START + GAP - ((this.time * DRIFT) % GAP);
    let gone = 0;
    let a = from.at;
    for (let i = from.leg + 1; i < this.way.length && n < ARROWS; i++) {
      const b = this.way[i]!;
      const d = a.distanceTo(b);
      if (d > 1e-3) {
        dir.copy(b).sub(a).divideScalar(d);
        right.set(-dir.z, 0, dir.x).normalize();
        up.crossVectors(right, dir);
        q.setFromRotationMatrix(m.makeBasis(right, up, at.copy(dir).negate()));
        while (next <= gone + d && n < ARROWS) {
          at.copy(a).addScaledVector(dir, next - gone).addScaledVector(up, Math.abs(dir.y) > 0.2 ? 0.14 : 0.03);
          // Growing in at your feet, and dwindling away up ahead.
          const k = (next - START) / GAP;
          const s = Math.min(1, k, (ARROWS - k) / 4);
          this.arrows.setMatrixAt(n++, m.compose(at, q, size.setScalar(Math.max(0.01, s))));
          next += GAP;
        }
      }
      gone += d;
      a = b;
    }
    this.arrows.count = n;
    this.arrows.visible = n > 0;
    this.arrows.instanceMatrix.needsUpdate = true;
  }
}

function length(way: readonly Vector3[], from: number): number {
  let d = 0;
  for (let i = from; i + 1 < way.length; i++) d += way[i]!.distanceTo(way[i + 1]!);
  return d;
}
