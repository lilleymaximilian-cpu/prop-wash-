import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CollisionWorld } from '../physics/collision';

/** Pole height and radius (m), and where the lamp head hangs off the arm (lamp coordinates: the arm reaches out along −z). */
const HEIGHT = 7.5;
const RADIUS = 0.09;
export const LAMP_HEAD: [number, number, number] = [0, 7.2, -1.8];
const POLE_COLOUR = 0x4c5054;
const GLASS_COLOUR = 0xfff2c0;
/** A knocked-down lamp is put back up this long after (s), once nobody is close enough to see it pop up. */
const RESPAWN_SEC = 90;
const RESPAWN_CLEAR = 45;
/** A pole pivoting about its foot falls with angular acceleration (3g / 2L) sin θ. */
const FALL = (1.5 * 9.8) / HEIGHT;
/** Lying down: just short of flat, so it rests on its side rather than in the ground. */
const FLAT = Math.PI / 2 - 0.03;

interface Post {
  base: Vector3;
  turn: Quaternion;
  handle: number;
  state: 'up' | 'falling' | 'down';
  /** Falling: how far over (rad) and how fast it's going (rad/s), which way, and the shove along the ground. */
  angle: number;
  spin: number;
  dir: Vector3;
  slide: Vector3;
  slideSpeed: number;
  landed: boolean;
  downFor: number;
}

/**
 * The street lamps along the roads, which a car knocks flat or a blast
 * throws over. Each pole is an instance of one mesh (pole, arm and head) with
 * its glass as an instance of another, and its own collider, taken out of
 * the world when it goes over. A fallen lamp is dark (its glass shatters, see
 * StreetLighting.setOut) and comes back a while later.
 */
export class LampPosts {
  readonly group = new Group();
  private readonly poles: InstancedMesh;
  private readonly glass: InstancedMesh;
  private readonly posts: Post[] = [];
  private readonly byHandle = new Map<number, number>();
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly axis = new Vector3();
  private readonly p = new Vector3();
  private readonly zero = new Matrix4().makeScale(0, 0, 0);
  /** A lamp went over (`i`) or came back up: its light goes out or back on. */
  onOut: (i: number, out: boolean) => void = () => {};
  /** A falling lamp hit the ground: where its head came down. */
  onLanded: (head: Vector3) => void = () => {};

  constructor(
    spots: { x: number; y: number; z: number; headingDeg: number }[],
    private readonly collision: CollisionWorld,
    glassMaterial: Material,
  ) {
    const pole = coloured(
      mergeGeometries([
        new CylinderGeometry(RADIUS, RADIUS * 1.25, HEIGHT, 10).translate(0, HEIGHT / 2, 0),
        new BoxGeometry(0.1, 0.1, 1.8).translate(0, 7.4, -0.9),
        new BoxGeometry(0.35, 0.15, 0.6).translate(0, 7.3, -1.8),
      ])!,
      POLE_COLOUR,
    );
    this.poles = new InstancedMesh(pole, new MeshLambertMaterial({ vertexColors: true }), spots.length);
    this.poles.castShadow = true;
    this.poles.receiveShadow = true;
    const glass = coloured(new BoxGeometry(0.28, 0.05, 0.5).translate(LAMP_HEAD[0], LAMP_HEAD[1], LAMP_HEAD[2]), GLASS_COLOUR);
    this.glass = new InstancedMesh(glass, glassMaterial, spots.length);
    spots.forEach((s, i) => {
      const base = new Vector3(s.x, s.y, s.z);
      const handle = collision.addPost(base, HEIGHT, RADIUS);
      this.byHandle.set(handle, i);
      this.posts.push({
        base,
        turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (-s.headingDeg * Math.PI) / 180),
        handle,
        state: 'up',
        angle: 0,
        spin: 0,
        dir: new Vector3(),
        slide: new Vector3(),
        slideSpeed: 0,
        landed: false,
        downFor: 0,
      });
      this.place(i);
    });
    this.poles.computeBoundingSphere();
    this.glass.computeBoundingSphere();
    this.group.add(this.poles, this.glass);
  }

  get count(): number {
    return this.posts.length;
  }

  /** World position of lamp `i`'s head (where its light hangs). */
  head(i: number, out = new Vector3()): Vector3 {
    const s = this.posts[i]!;
    return out.set(...LAMP_HEAD).applyQuaternion(s.turn).add(s.base);
  }

  /** Which lamp has the collider `handle`, or −1. */
  byCollider(handle: number): number {
    return this.byHandle.get(handle) ?? -1;
  }

  /** Is lamp `i` standing? */
  standing(i: number): boolean {
    return this.posts[i]?.state === 'up';
  }

  /**
   * Knock lamp `i` over, falling away along (dx, dz), hit at `speed` m/s.
   * False if it was already down.
   */
  knock(i: number, dx: number, dz: number, speed: number): boolean {
    const s = this.posts[i];
    if (!s || s.state !== 'up') return false;
    s.dir.set(dx, 0, dz);
    if (s.dir.lengthSq() < 1e-6) s.dir.set(1, 0, 0);
    s.dir.normalize();
    s.state = 'falling';
    s.angle = 0.02;
    s.spin = Math.min(2.6, 0.35 + speed * 0.12);
    s.slide.set(0, 0, 0);
    s.slideSpeed = Math.min(6, speed * 0.3);
    s.landed = false;
    s.downFor = 0;
    this.collision.setColliderEnabled(s.handle, false);
    this.glass.setMatrixAt(i, this.zero);
    this.glass.instanceMatrix.needsUpdate = true;
    this.onOut(i, true);
    return true;
  }

  /** A blast at `at`: every standing lamp within `radius` m goes over, away from it. Returns how many. */
  blast(at: Vector3, radius: number): number {
    let n = 0;
    this.posts.forEach((s, i) => {
      const dx = s.base.x - at.x;
      const dz = s.base.z - at.z;
      const d = Math.hypot(dx, dz);
      if (s.state === 'up' && d < radius && Math.abs(s.base.y - at.y) < radius) {
        if (this.knock(i, dx, dz, 6 + 14 * (1 - d / radius))) n++;
      }
    });
    return n;
  }

  /** Fallen lamps fall; down ones come back up after a while, out of sight of `viewer`. */
  update(dt: number, viewer: Vector3): void {
    let moved = false;
    this.posts.forEach((s, i) => {
      if (s.state === 'falling') {
        moved = true;
        s.spin += FALL * Math.sin(s.angle) * dt;
        s.angle += s.spin * dt;
        s.slide.addScaledVector(s.dir, s.slideSpeed * dt);
        s.slideSpeed *= Math.exp(-4 * dt);
        if (s.angle >= FLAT) {
          s.angle = FLAT;
          if (!s.landed) {
            s.landed = true;
            this.onLanded(this.fallenHead(s, this.p));
          }
          // A little bounce, then it lies still.
          if (s.spin > 1.2) s.spin *= -0.22;
          else {
            s.state = 'down';
            s.spin = 0;
          }
        }
        this.place(i);
      } else if (s.state === 'down') {
        s.downFor += dt;
        if (s.downFor > RESPAWN_SEC && viewer.distanceTo(s.base) > RESPAWN_CLEAR) {
          s.state = 'up';
          s.angle = 0;
          s.slide.set(0, 0, 0);
          this.collision.setColliderEnabled(s.handle, true);
          this.place(i);
          this.onOut(i, false);
          moved = true;
        }
      }
    });
    if (moved) {
      this.poles.instanceMatrix.needsUpdate = true;
      this.glass.instanceMatrix.needsUpdate = true;
    }
  }

  /** Pole (and glass, when standing) of lamp `i` where it is now. */
  private place(i: number): void {
    const s = this.posts[i]!;
    if (s.angle > 0) {
      // Tipped about its foot towards dir (axis up × dir), lifted onto its side as it lies down.
      this.axis.set(s.dir.z, 0, -s.dir.x);
      this.q.setFromAxisAngle(this.axis, s.angle).multiply(s.turn);
      this.p.copy(s.base).add(s.slide);
      this.p.y += RADIUS * 1.25 * Math.sin(s.angle);
      this.m.compose(this.p, this.q, ONE);
    } else this.m.compose(s.base, s.turn, ONE);
    this.poles.setMatrixAt(i, this.m);
    if (s.state === 'up') this.glass.setMatrixAt(i, this.m);
  }

  private fallenHead(s: Post, out: Vector3): Vector3 {
    this.axis.set(s.dir.z, 0, -s.dir.x);
    this.q.setFromAxisAngle(this.axis, s.angle).multiply(s.turn);
    return out.set(...LAMP_HEAD).applyQuaternion(this.q).add(s.base).add(s.slide);
  }
}

const ONE = new Vector3(1, 1, 1);

/** Paint a geometry one colour (for a vertex-coloured material). */
function coloured(geo: BufferGeometry, hex: number): BufferGeometry {
  const c = new Color(hex);
  const n = geo.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) col.set([c.r, c.g, c.b], k * 3);
  geo.setAttribute('color', new BufferAttribute(col, 3));
  return geo;
}
