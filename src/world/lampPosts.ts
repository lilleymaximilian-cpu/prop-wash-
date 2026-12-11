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
/** The military base's floodlight masts: taller and thicker, with two lamps on a cross bar. */
const FLOOD_HEIGHT = 9.5;
const FLOOD_RADIUS = 0.13;
export const FLOOD_HEAD: [number, number, number] = [0, 9.2, 0];
const FLOOD_STEEL = 0x6a6e70;

/** A kind of lamp post: its pole mesh, its glass, how tall and thick, and where its light is. */
interface Kind {
  height: number;
  radius: number;
  head: [number, number, number];
  pole: BufferGeometry;
  glass: BufferGeometry;
}

function kinds(): Record<LampKind, Kind> {
  return {
    street: {
      height: HEIGHT,
      radius: RADIUS,
      head: LAMP_HEAD,
      pole: coloured(
        mergeGeometries([
          new CylinderGeometry(RADIUS, RADIUS * 1.25, HEIGHT, 10).translate(0, HEIGHT / 2, 0),
          new BoxGeometry(0.1, 0.1, 1.8).translate(0, 7.4, -0.9),
          new BoxGeometry(0.35, 0.15, 0.6).translate(0, 7.3, -1.8),
        ])!,
        POLE_COLOUR,
      ),
      glass: coloured(new BoxGeometry(0.28, 0.05, 0.5).translate(LAMP_HEAD[0], LAMP_HEAD[1], LAMP_HEAD[2]), GLASS_COLOUR),
    },
    flood: {
      height: FLOOD_HEIGHT,
      radius: FLOOD_RADIUS,
      head: FLOOD_HEAD,
      pole: mergeGeometries([
        coloured(new CylinderGeometry(FLOOD_RADIUS * 0.8, FLOOD_RADIUS * 1.2, 9, 10).translate(0, 4.5, 0), FLOOD_STEEL),
        coloured(new BoxGeometry(1.4, 0.12, 0.2).translate(0, 9.1, 0), FLOOD_STEEL),
        coloured(new BoxGeometry(0.45, 0.4, 0.3).translate(-0.5, 9.35, 0), 0x2a2b2d),
        coloured(new BoxGeometry(0.45, 0.4, 0.3).translate(0.5, 9.35, 0), 0x2a2b2d),
        // A cable box at the foot.
        coloured(new BoxGeometry(0.3, 0.45, 0.2).translate(0, 1.2, 0.18), 0x3c4a3a),
      ])!,
      glass: mergeGeometries([
        coloured(new BoxGeometry(0.38, 0.3, 0.04).translate(-0.5, 9.3, -0.16), 0xfff3d8),
        coloured(new BoxGeometry(0.38, 0.3, 0.04).translate(0.5, 9.3, -0.16), 0xfff3d8),
      ])!,
    },
  };
}

export type LampKind = 'street' | 'flood';
/** A knocked-down lamp is put back up this long after (s), once nobody is close enough to see it pop up. */
const RESPAWN_SEC = 90;
const RESPAWN_CLEAR = 45;
/** A pole pivoting about its foot falls with angular acceleration (3g / 2L) sin θ. */
const FALL = (h: number) => (1.5 * 9.8) / h;
/** Lying down: just short of flat, so it rests on its side rather than in the ground. */
const FLAT = Math.PI / 2 - 0.03;

interface Post {
  kind: Kind;
  /** Which instance of its kind's meshes, and which light of StreetLighting is its. */
  slot: number;
  light: number;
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
  private readonly poles = new Map<Kind, InstancedMesh>();
  private readonly glass = new Map<Kind, InstancedMesh>();
  private readonly posts: Post[] = [];
  private readonly byHandle = new Map<number, number>();
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly axis = new Vector3();
  private readonly p = new Vector3();
  private readonly zero = new Matrix4().makeScale(0, 0, 0);
  /** A lamp went over or came back up: its light (index into StreetLighting) goes out or back on. */
  onOut: (light: number, out: boolean) => void = () => {};
  /** A falling lamp hit the ground: where its head came down. */
  onLanded: (head: Vector3) => void = () => {};

  constructor(
    spots: { x: number; y: number; z: number; headingDeg: number; kind?: LampKind; light?: number }[],
    private readonly collision: CollisionWorld,
    glassMaterial: Material,
  ) {
    const all = kinds();
    const material = new MeshLambertMaterial({ vertexColors: true });
    const counts = new Map<Kind, number>();
    for (const sp of spots) counts.set(all[sp.kind ?? 'street'], (counts.get(all[sp.kind ?? 'street']) ?? 0) + 1);
    for (const [kind, n] of counts) {
      const poles = new InstancedMesh(kind.pole, material, n);
      poles.castShadow = true;
      poles.receiveShadow = true;
      const glass = new InstancedMesh(kind.glass, glassMaterial, n);
      this.poles.set(kind, poles);
      this.glass.set(kind, glass);
      this.group.add(poles, glass);
    }
    const used = new Map<Kind, number>();
    spots.forEach((s, i) => {
      const kind = all[s.kind ?? 'street'];
      const slot = used.get(kind) ?? 0;
      used.set(kind, slot + 1);
      const base = new Vector3(s.x, s.y, s.z);
      const handle = collision.addPost(base, kind.height, kind.radius);
      this.byHandle.set(handle, i);
      this.posts.push({
        kind,
        slot,
        light: s.light ?? i,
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
    for (const m of [...this.poles.values(), ...this.glass.values()]) m.computeBoundingSphere();
  }

  get count(): number {
    return this.posts.length;
  }

  /** World position of lamp `i`'s head (where its light hangs). */
  head(i: number, out = new Vector3()): Vector3 {
    const s = this.posts[i]!;
    return out.set(...s.kind.head).applyQuaternion(s.turn).add(s.base);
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
    const glass = this.glass.get(s.kind)!;
    glass.setMatrixAt(s.slot, this.zero);
    glass.instanceMatrix.needsUpdate = true;
    this.onOut(s.light, true);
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
        s.spin += FALL(s.kind.height) * Math.sin(s.angle) * dt;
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
          this.onOut(s.light, false);
          moved = true;
        }
      }
    });
    if (moved) for (const m of [...this.poles.values(), ...this.glass.values()]) m.instanceMatrix.needsUpdate = true;
  }

  /** Pole (and glass, when standing) of lamp `i` where it is now. */
  private place(i: number): void {
    const s = this.posts[i]!;
    if (s.angle > 0) {
      // Tipped about its foot towards dir (axis up × dir), lifted onto its side as it lies down.
      this.axis.set(s.dir.z, 0, -s.dir.x);
      this.q.setFromAxisAngle(this.axis, s.angle).multiply(s.turn);
      this.p.copy(s.base).add(s.slide);
      this.p.y += s.kind.radius * 1.25 * Math.sin(s.angle);
      this.m.compose(this.p, this.q, ONE);
    } else this.m.compose(s.base, s.turn, ONE);
    this.poles.get(s.kind)!.setMatrixAt(s.slot, this.m);
    if (s.state === 'up') this.glass.get(s.kind)!.setMatrixAt(s.slot, this.m);
  }

  private fallenHead(s: Post, out: Vector3): Vector3 {
    this.axis.set(s.dir.z, 0, -s.dir.x);
    this.q.setFromAxisAngle(this.axis, s.angle).multiply(s.turn);
    return out.set(...s.kind.head).applyQuaternion(this.q).add(s.base).add(s.slide);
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
