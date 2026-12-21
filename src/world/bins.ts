import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from 'three';
import type { CollisionWorld } from '../physics/collision';
import type { StaticBuilder } from './builder';

/**
 * Bins you can knock flying: street litter bins and household wheelie bins.
 * The map's structures register them here (addBin) instead of baking them
 * into the merged scenery; LiveBins then draws each kind as one instanced
 * body and one instanced lid, with a collider each. A car, a round or a blast
 * sends a bin tumbling and its lid spinning off; it lies where it lands and
 * is quietly stood back up a while later, out of sight.
 */
export type BinKind = 'litter' | 'wheelie';

export interface BinSpot {
  x: number;
  y: number;
  z: number;
  /** Turn about the vertical (radians). */
  yaw: number;
  kind: BinKind;
  body: number;
  lid: number;
}

/** Every bin on the map, filled in while the map is built. */
export const BIN_SPOTS: BinSpot[] = [];

const UP = new Vector3(0, 1, 0);
const yawOf = new Euler();

/** Register a bin standing at (x, y, z) in the builder's current frame, turned `yawDeg` within it. */
export function addBin(b: StaticBuilder, x: number, y: number, z: number, kind: BinKind, body: number, lid: number, yawDeg = 0): void {
  const at = b.toWorld(x, y, z);
  yawOf.setFromQuaternion(b.rotation, 'YXZ');
  BIN_SPOTS.push({ x: at.x, y: at.y, z: at.z, yaw: yawOf.y - (yawDeg * Math.PI) / 180, kind, body, lid });
}

interface Shape {
  body: BufferGeometry;
  lid: BufferGeometry;
  /** Lid's centre above the base when standing. */
  lidY: number;
  height: number;
  radius: number;
}

function shapes(): Record<BinKind, Shape> {
  const litterBody = new CylinderGeometry(0.26, 0.24, 0.92, 12).translate(0, 0.46, 0);
  const litterLid = new CylinderGeometry(0.3, 0.3, 0.1, 12);
  const wheelieBody = new BoxGeometry(0.6, 1.04, 0.72).translate(0, 0.52, 0);
  const wheelieLid = new BoxGeometry(0.64, 0.06, 0.77);
  return {
    litter: { body: litterBody, lid: litterLid, lidY: 0.97, height: 1.0, radius: 0.3 },
    wheelie: { body: wheelieBody, lid: wheelieLid, lidY: 1.07, height: 1.1, radius: 0.38 },
  };
}

interface Piece {
  p: Vector3;
  v: Vector3;
  q: Quaternion;
  /** Spin axis × rate (rad/s). */
  w: Vector3;
  resting: boolean;
}

interface Bin {
  spot: BinSpot;
  slot: number;
  handle: number;
  state: 'up' | 'loose';
  body: Piece;
  lid: Piece;
  downFor: number;
}

const GRAVITY = 9.8;
/** A knocked bin stands back up after this long (s), once nobody's within RESPAWN_CLEAR m. */
const RESPAWN_SEC = 90;
const RESPAWN_CLEAR = 45;
const ONE = new Vector3(1, 1, 1);

export class LiveBins {
  readonly group = new Group();
  private readonly bodies = new Map<BinKind, InstancedMesh>();
  private readonly lids = new Map<BinKind, InstancedMesh>();
  private readonly shape = shapes();
  private readonly bins: Bin[] = [];
  private readonly byHandle = new Map<number, number>();
  private readonly loose = new Set<number>();
  private readonly m = new Matrix4();
  private readonly dq = new Quaternion();
  private readonly t = new Vector3();
  private readonly mv = new Vector3();
  private readonly c = new Color();

  constructor(
    spots: BinSpot[],
    private readonly collision: CollisionWorld,
  ) {
    const material = new MeshLambertMaterial();
    for (const kind of ['litter', 'wheelie'] as const) {
      const n = spots.filter((s) => s.kind === kind).length;
      if (n === 0) continue;
      const body = new InstancedMesh(this.shape[kind].body, material, n);
      const lid = new InstancedMesh(this.shape[kind].lid, material, n);
      body.castShadow = true;
      body.receiveShadow = true;
      lid.receiveShadow = true;
      this.bodies.set(kind, body);
      this.lids.set(kind, lid);
      this.group.add(body, lid);
    }
    const used = new Map<BinKind, number>();
    for (const s of spots) {
      const slot = used.get(s.kind) ?? 0;
      used.set(s.kind, slot + 1);
      const sh = this.shape[s.kind];
      const handle = collision.addPost(new Vector3(s.x, s.y, s.z), sh.height, sh.radius);
      this.byHandle.set(handle, this.bins.length);
      const piece = (): Piece => ({ p: new Vector3(), v: new Vector3(), q: new Quaternion(), w: new Vector3(), resting: true });
      const bin: Bin = { spot: s, slot, handle, state: 'up', body: piece(), lid: piece(), downFor: 0 };
      this.bodies.get(s.kind)!.setColorAt(slot, this.c.set(s.body));
      this.lids.get(s.kind)!.setColorAt(slot, this.c.set(s.lid));
      this.bins.push(bin);
      this.standUp(bin);
    }
    for (const m of [...this.bodies.values(), ...this.lids.values()]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }

  /** Which bin has the collider `handle`, or −1. */
  byCollider(handle: number): number {
    return this.byHandle.get(handle) ?? -1;
  }

  /** Where bin `i` stands (its middle). */
  centre(i: number, out = new Vector3()): Vector3 {
    const b = this.bins[i]!;
    return out.set(b.spot.x, b.spot.y + this.shape[b.spot.kind].height * 0.5, b.spot.z);
  }

  /**
   * Send bin `i` flying along (dx, dz) at about `speed` m/s; its lid pops
   * off. False if it's already been knocked over.
   */
  knock(i: number, dx: number, dz: number, speed: number): boolean {
    const b = this.bins[i];
    if (!b || b.state !== 'up') return false;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;
    const s = Math.min(14, speed);
    b.state = 'loose';
    b.downFor = 0;
    this.collision.setColliderEnabled(b.handle, false);
    const body = b.body;
    body.p.y += this.shape[b.spot.kind].height * 0.5;
    body.v.set(ux * s * 0.7, 1.2 + s * 0.22, uz * s * 0.7);
    // Tumble about the axis across the direction it's thrown, with a little wobble.
    body.w.set(uz, 0, -ux).multiplyScalar(3 + s * 0.6).add(this.t.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2));
    body.resting = false;
    const lid = b.lid;
    lid.v.set(ux * s * 0.5 + (Math.random() - 0.5) * 2, 2.5 + s * 0.3, uz * s * 0.5 + (Math.random() - 0.5) * 2);
    lid.w.set(Math.random() - 0.5, 1, Math.random() - 0.5).normalize().multiplyScalar(6 + s);
    lid.resting = false;
    this.loose.add(i);
    return true;
  }

  /** A blast at `at`: bins within `radius` m go flying away from it. Returns those knocked (indices). */
  blast(at: Vector3, radius: number): number[] {
    const out: number[] = [];
    this.bins.forEach((b, i) => {
      const dx = b.spot.x - at.x;
      const dz = b.spot.z - at.z;
      const d = Math.hypot(dx, dz);
      if (b.state === 'up' && d < radius && Math.abs(b.spot.y - at.y) < radius && this.knock(i, dx, dz, 6 + 10 * (1 - d / radius))) out.push(i);
    });
    return out;
  }

  /** Loose bins and lids fly, bounce and settle; knocked bins stand back up after a while, out of sight of `viewer`. */
  update(dt: number, viewer: Vector3): void {
    if (this.loose.size === 0) return;
    const step = Math.min(dt, 1 / 30);
    for (const i of this.loose) {
      const b = this.bins[i]!;
      const sh = this.shape[b.spot.kind];
      this.fly(b.body, b.spot.y + sh.radius * 0.85, step);
      this.fly(b.lid, b.spot.y + 0.04, step);
      this.draw(b);
      if (b.body.resting && b.lid.resting) {
        b.downFor += dt;
        if (b.downFor > RESPAWN_SEC && viewer.distanceTo(b.body.p) > RESPAWN_CLEAR && viewer.distanceTo(this.t.set(b.spot.x, b.spot.y, b.spot.z)) > RESPAWN_CLEAR) {
          this.standUp(b);
          this.loose.delete(i);
        }
      }
    }
    for (const m of [...this.bodies.values(), ...this.lids.values()]) m.instanceMatrix.needsUpdate = true;
  }

  private fly(p: Piece, floor: number, dt: number): void {
    if (p.resting) return;
    p.v.y -= GRAVITY * dt;
    // Walls, fences and parked things stop it: bounce back off what's in the way.
    this.mv.copy(p.v).multiplyScalar(dt);
    const len = this.mv.length();
    if (len > 1e-4) {
      this.mv.divideScalar(len);
      const hit = this.collision.rayStatic(p.p, this.mv, len + 0.3);
      if (hit !== null && this.mv.y > -0.7) {
        p.p.addScaledVector(this.mv, Math.max(0, hit - 0.3));
        p.v.x *= -0.25;
        p.v.z *= -0.25;
        p.w.multiplyScalar(0.5);
      } else p.p.addScaledVector(this.mv, len);
    }
    const rate = p.w.length();
    if (rate > 1e-4) {
      this.dq.setFromAxisAngle(this.t.copy(p.w).divideScalar(rate), rate * dt);
      p.q.premultiply(this.dq);
    }
    if (p.p.y < floor) {
      p.p.y = floor;
      if (p.v.y < -1.2) {
        // A bounce, losing most of it to the ground.
        p.v.y *= -0.3;
        p.v.x *= 0.6;
        p.v.z *= 0.6;
        p.w.multiplyScalar(0.6);
      } else {
        // Rolling and scraping to a stop.
        p.v.y = 0;
        const k = Math.exp(-5 * dt);
        p.v.x *= k;
        p.v.z *= k;
        p.w.multiplyScalar(Math.exp(-3 * dt));
        if (p.v.lengthSq() < 0.01 && p.w.lengthSq() < 0.05) p.resting = true;
      }
    }
  }

  private standUp(b: Bin): void {
    const s = b.spot;
    const sh = this.shape[s.kind];
    this.collision.setColliderEnabled(b.handle, true);
    b.state = 'up';
    b.downFor = 0;
    b.body.q.setFromAxisAngle(UP, s.yaw);
    b.body.p.set(s.x, s.y, s.z);
    b.body.v.set(0, 0, 0);
    b.body.w.set(0, 0, 0);
    b.body.resting = true;
    b.lid.q.copy(b.body.q);
    b.lid.p.set(s.x, s.y + sh.lidY, s.z);
    b.lid.v.set(0, 0, 0);
    b.lid.w.set(0, 0, 0);
    b.lid.resting = true;
    this.draw(b);
  }

  private draw(b: Bin): void {
    const kind = b.spot.kind;
    if (b.state === 'up') {
      this.m.compose(b.body.p, b.body.q, ONE);
    } else {
      // Loose, the body turns about its middle (its geometry stands on its base).
      const half = this.shape[kind].height * 0.5;
      this.t.set(0, -half, 0).applyQuaternion(b.body.q).add(b.body.p);
      this.m.compose(this.t, b.body.q, ONE);
    }
    this.bodies.get(kind)!.setMatrixAt(b.slot, this.m);
    this.m.compose(b.lid.p, b.lid.q, ONE);
    this.lids.get(kind)!.setMatrixAt(b.slot, this.m);
  }
}
