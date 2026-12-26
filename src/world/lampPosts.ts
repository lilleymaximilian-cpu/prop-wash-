import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  MeshDepthMaterial,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  RGBADepthPacking,
  Vector3,
  type WebGLProgramParametersWithUniforms,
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

/** A kind of post: its pole mesh, its glass, how tall and thick, and where its light (or a sign's face) is. */
export interface PostKind {
  height: number;
  radius: number;
  head: [number, number, number];
  pole: BufferGeometry;
  glass?: BufferGeometry;
  /** Signs: how big the head is (m; it can be hit too), how much shooting brings it down (a carbine round is 1), and its colour. */
  headR?: number;
  strength?: number;
  paint?: number;
  /** A flat sign faces along this axis: it comes down on its face, not its edge. */
  face?: 'x' | 'z';
  /** Its head is a glass globe that flashes (a crossing light). */
  globe?: boolean;
  /** Lamps: how near its head a round has to pass to shatter the glass (m), and how much shooting the pole takes. */
  glassR?: number;
  tough?: number;
}
type Kind = PostKind;

function kinds(): Record<string, Kind> {
  return {
    street: {
      height: HEIGHT,
      radius: RADIUS,
      glassR: 0.36,
      tough: 8,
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
      glassR: 0.75,
      tough: 14,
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
/** Signs further off than these (m) aren't drawn, or don't throw a shadow. */
const SIGN_FAR = 170;
const SIGN_SHADOW = 45;
/** How brightly a crossing light's globe glows, on and off, and how long each lasts (s). */
const FLASH_ON = 1.25;
const FLASH_OFF = 0.5;
const FLASH_SEC = 0.75;
/** A round this close to a pole (m) counts as hitting it. */
const GRAZE = 0.09;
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
  /** Signs: the head's own collider, what's left of its strength, a shot globe gone dark, and how it's wobbling (rad). */
  headHandle: number;
  left: number;
  dark: boolean;
  wobble: number;
}

/**
 * The street lamps and signs along the roads, which a car knocks flat or a blast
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
  /** Posts with something going on: falling, down, wobbling or without their globe. */
  private readonly active = new Set<number>();
  private readonly changed = new Set<Kind>();
  private readonly signAt: Vector3[] = [];
  private signs: InstancedMesh | null = null;
  /** Per sign: which kind it is, and whether its globe's in one piece. */
  private signIs: InstancedBufferAttribute | null = null;
  private readonly flash = { value: 1 };
  private tick = 0;
  private clock = 0;
  private readonly v = new Vector3();
  private readonly spinQ = new Quaternion();
  private readonly zero = new Matrix4().makeScale(0, 0, 0);
  /** A lamp went over or came back up: its light (index into StreetLighting) goes out or back on. */
  onOut: (light: number, out: boolean) => void = () => {};
  /** A falling lamp hit the ground: where its head came down. */
  onLanded: (head: Vector3) => void = () => {};

  constructor(
    spots: { x: number; y: number; z: number; headingDeg: number; kind?: string; light?: number }[],
    private readonly collision: CollisionWorld,
    glassMaterial: Material,
    extra: Record<string, PostKind> = {},
  ) {
    const all = { ...kinds(), ...extra };
    const material = new MeshLambertMaterial({ vertexColors: true });
    const counts = new Map<Kind, number>();
    for (const sp of spots) counts.set(all[sp.kind ?? 'street']!, (counts.get(all[sp.kind ?? 'street']!) ?? 0) + 1);
    this.buildSigns([...counts].filter(([k]) => k.strength));
    for (const [kind, n] of counts) {
      if (kind.strength) continue;
      const poles = new InstancedMesh(kind.pole, material, n);
      poles.castShadow = true;
      poles.receiveShadow = true;
      this.poles.set(kind, poles);
      this.group.add(poles);
      if (kind.glass) {
        const glass = new InstancedMesh(kind.glass, glassMaterial, n);
        this.glass.set(kind, glass);
        this.group.add(glass);
      }
    }
    const used = new Map<Kind, number>();
    const signKinds = [...counts.keys()].filter((k) => k.strength);
    let signs = 0;
    spots.forEach((s, i) => {
      const kind = all[s.kind ?? 'street']!;
      const slot = kind.strength ? signs++ : (used.get(kind) ?? 0);
      used.set(kind, slot + 1);
      if (kind.strength) this.signIs!.setXY(slot, signKinds.indexOf(kind), 1);
      const base = new Vector3(s.x, s.y, s.z);
      const handle = collision.addPost(base, kind.height, kind.radius);
      this.byHandle.set(handle, i);
      const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (-s.headingDeg * Math.PI) / 180);
      let headHandle = -1;
      if (kind.headR) {
        const h = new Vector3(...kind.head).applyQuaternion(turn).add(base);
        h.y -= kind.headR;
        headHandle = collision.addPost(h, kind.headR * 2, kind.headR);
        this.byHandle.set(headHandle, i);
        this.signAt.push(base);
      }
      this.posts.push({
        kind,
        slot,
        light: s.light ?? i,
        base,
        turn,
        handle,
        state: 'up',
        angle: 0,
        spin: 0,
        dir: new Vector3(),
        slide: new Vector3(),
        slideSpeed: 0,
        landed: false,
        downFor: 0,
        headHandle,
        left: kind.strength ?? kind.tough ?? 0,
        dark: false,
        wobble: 0,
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
    s.wobble = 0;
    this.collision.setColliderEnabled(s.handle, false);
    this.putOut(s);
    if (s.light >= 0) this.onOut(s.light, true);
    this.active.add(i);
    return true;
  }

  /** A post's glass is gone, and there's nothing up there to hit any more. */
  private putOut(s: Post): void {
    if (s.headHandle >= 0) this.collision.setColliderEnabled(s.headHandle, false);
    if (s.kind.strength) {
      this.signIs!.setY(s.slot, 0);
      this.signIs!.needsUpdate = true;
      return;
    }
    const glass = this.glass.get(s.kind);
    if (!glass) return;
    glass.setMatrixAt(s.slot, this.zero);
    glass.instanceMatrix.needsUpdate = true;
  }

  /** What colour bits come off post `i`, and whether it's a sign or crossing light (not a lamp). */
  paint(i: number): number {
    return this.posts[i]?.kind.paint ?? POLE_COLOUR;
  }

  isSign(i: number): boolean {
    return !!this.posts[i]?.kind.strength;
  }

  /** Shatter the glass of lamp or crossing light `i` and put it out, leaving the pole. False if it hasn't any. */
  smashGlobe(i: number): boolean {
    const s = this.posts[i];
    if (!s?.kind.glass || s.dark || s.state !== 'up') return false;
    s.dark = true;
    s.downFor = 0;
    this.putOut(s);
    if (s.light >= 0) this.onOut(s.light, true);
    this.active.add(i);
    return true;
  }

  /**
   * The first lamp whose glass a round from `from` along `dir` goes through
   * within `reach` m: which, and how far. (Reckoned here: the heads have no
   * colliders, so nothing flying past catches on them.)
   */
  glassAlong(from: Vector3, dir: Vector3, reach: number): { i: number; dist: number } | null {
    let best: { i: number; dist: number } | null = null;
    for (let i = 0; i < this.posts.length; i++) {
      const s = this.posts[i]!;
      const r = s.kind.glassR;
      if (!r || s.dark || s.state !== 'up') continue;
      this.head(i, this.v).sub(from);
      const t = this.v.dot(dir);
      if (t < 0 || t > (best?.dist ?? reach) || this.v.lengthSq() - t * t > r * r) continue;
      best = { i, dist: t };
    }
    return best;
  }

  /** The first standing pole a round from `from` along `dir` passes within a hand's width of, short of `reach` m (−1 if none): they're thin. */
  poleAlong(from: Vector3, dir: Vector3, reach: number): number {
    const flat = dir.x * dir.x + dir.z * dir.z;
    let best = -1;
    let near = reach;
    if (flat < 1e-4) return best;
    for (let i = 0; i < this.posts.length; i++) {
      const s = this.posts[i]!;
      if (s.state !== 'up') continue;
      const dx = s.base.x - from.x;
      const dz = s.base.z - from.z;
      const t = (dx * dir.x + dz * dir.z) / flat;
      if (t < 0 || t > near || Math.abs(dx * dir.z - dz * dir.x) > (s.kind.radius + GRAZE) * Math.sqrt(flat)) continue;
      const y = from.y + dir.y * t - s.base.y;
      if (y < 0 || y > s.kind.height) continue;
      best = i;
      near = t;
    }
    return best;
  }

  /** Where post `i` stands. */
  base(i: number, out: Vector3): Vector3 {
    return out.copy(this.posts[i]!.base);
  }

  /** The collider of post `i`'s pole. */
  pole(i: number): number {
    return this.posts[i]!.handle;
  }

  /**
   * A round of `power` into post `i` (collider `handle`): 'globe' if that's a
   * crossing light's globe to smash, 'down' if it's had enough to go over,
   * 'dent' if it only shook, or null if it's already down.
   */
  shot(i: number, handle: number, power: number): 'globe' | 'down' | 'dent' | null {
    const s = this.posts[i];
    if (!s || s.state !== 'up') return null;
    if (s.kind.glass && !s.dark && handle === s.headHandle) return 'globe';
    s.left -= power;
    if (s.left <= 0) return 'down';
    s.wobble = 0.17 / s.kind.height;
    this.active.add(i);
    return 'dent';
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

  /** Fallen posts fall; down ones come back up after a while, out of sight of `viewer`. */
  update(dt: number, viewer: Vector3): void {
    this.lookAfterSigns(dt, viewer);
    if (this.active.size === 0) return;
    this.changed.clear();
    for (const i of this.active) {
      const s = this.posts[i]!;
      if (s.state === 'falling') {
        this.changed.add(s.kind);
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
          this.mend(i, s);
        }
      } else if (s.dark && (s.downFor += dt) > RESPAWN_SEC && viewer.distanceTo(s.base) > RESPAWN_CLEAR) {
        this.mend(i, s);
      } else if (s.wobble > 0) {
        // Shaken by a round: it rings like a ruler, then stops.
        s.wobble = s.wobble < 0.002 ? 0 : s.wobble * Math.exp(-3.5 * dt);
        this.changed.add(s.kind);
        this.place(i);
      } else if (!s.dark) this.active.delete(i);
    }
    for (const k of this.changed) {
      this.poles.get(k)!.instanceMatrix.needsUpdate = true;
      const g = this.glass.get(k);
      if (g) g.instanceMatrix.needsUpdate = true;
    }
  }

  /** Standing and whole again. */
  private mend(i: number, s: Post): void {
    s.dark = false;
    s.wobble = 0;
    if (s.kind.strength) {
      this.signIs!.setY(s.slot, 1);
      this.signIs!.needsUpdate = true;
    }
    s.left = s.kind.strength ?? s.kind.tough ?? 0;
    if (s.light >= 0) this.onOut(s.light, false);
    if (s.headHandle >= 0) this.collision.setColliderEnabled(s.headHandle, true);
    this.changed.add(s.kind);
    this.place(i);
    this.active.delete(i);
  }

  /** Crossing lights flash, and signs aren't drawn when there are none near enough to make out. */
  private lookAfterSigns(dt: number, viewer: Vector3): void {
    if (!this.signs) return;
    this.clock = (this.clock + dt) % (FLASH_SEC * 2);
    this.flash.value = this.clock < FLASH_SEC ? FLASH_ON : FLASH_OFF;
    if (this.tick++ % 10) return;
    let near = Infinity;
    for (const p of this.signAt) near = Math.min(near, p.distanceToSquared(viewer));
    this.signs.visible = near < SIGN_FAR ** 2;
    this.signs.castShadow = near < SIGN_SHADOW ** 2;
  }

  /**
   * Every sign, whatever kind, is one draw: the mesh holds all the kinds on
   * top of each other, and each instance folds away the ones it isn't.
   */
  private buildSigns(counts: [Kind, number][]): void {
    if (!counts.length) return;
    const parts: BufferGeometry[] = [];
    counts.forEach(([kind], k) => {
      for (const [g, globe] of [[kind.pole, 0], [kind.glass, 1]] as const) {
        if (!g) continue;
        const n = g.getAttribute('position').count;
        const part = new Float32Array(n * 2);
        for (let v = 0; v < n; v++) part.set([k, globe && (kind.globe ? 1 : 0.8)], v * 2);
        g.setAttribute('aPart', new BufferAttribute(part, 2));
        parts.push(g);
      }
    });
    const geo = mergeGeometries(parts)!;
    const n = counts.reduce((a, [, c]) => a + c, 0);
    this.signIs = new InstancedBufferAttribute(new Float32Array(n * 2), 2);
    geo.setAttribute('aIs', this.signIs);
    const fold = (sh: WebGLProgramParametersWithUniforms) => {
      sh.vertexShader = `attribute vec2 aPart;\nattribute vec2 aIs;\nvarying float vGlobe;\n${sh.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vGlobe = aPart.y;\n  if (abs(aPart.x - aIs.x) > 0.5 || aPart.y > aIs.y + 0.5) transformed = vec3(0.0);',
      );
    };
    const mat = new MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (sh) => {
      fold(sh);
      sh.uniforms.uFlash = this.flash;
      sh.fragmentShader = `varying float vGlobe;\nuniform float uFlash;\n${sh.fragmentShader}`.replace(
        '#include <opaque_fragment>',
        'if (vGlobe > 0.5) outgoingLight = vColor * (vGlobe > 0.9 ? uFlash : 1.0);\n#include <opaque_fragment>',
      );
    };
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
    depth.onBeforeCompile = fold;
    const mesh = new InstancedMesh(geo, mat, n);
    mesh.customDepthMaterial = depth;
    mesh.receiveShadow = true;
    this.signs = mesh;
    for (const [kind] of counts) this.poles.set(kind, mesh);
    this.group.add(mesh);
  }

  /** Pole (and glass, when standing) of lamp `i` where it is now. */
  private place(i: number): void {
    const s = this.posts[i]!;
    if (s.angle > 0) {
      // Tipped about its foot towards dir (axis up × dir), lifted onto its side as it lies down.
      this.axis.set(s.dir.z, 0, -s.dir.x);
      this.q.setFromAxisAngle(this.axis, s.angle).multiply(this.facing(s));
      this.p.copy(s.base).add(s.slide);
      this.p.y += s.kind.radius * 1.25 * Math.sin(s.angle);
      this.m.compose(this.p, this.q, ONE);
    } else if (s.wobble > 0) {
      const w = s.wobble * Math.sin(s.wobble * 900);
      this.q.copy(s.turn).multiply(this.spinQ.set(Math.sin(w / 2), 0, 0, Math.cos(w / 2)));
      this.m.compose(s.base, this.q, ONE);
    } else this.m.compose(s.base, s.turn, ONE);
    this.poles.get(s.kind)!.setMatrixAt(s.slot, this.m);
    if (s.state === 'up' && !s.dark) this.glass.get(s.kind)?.setMatrixAt(s.slot, this.m);
  }

  /** Which way round a falling post is: a flat sign turns on to its face as it comes down. */
  private facing(s: Post): Quaternion {
    if (!s.kind.face) return s.turn;
    this.v.set(s.kind.face === 'x' ? 1 : 0, 0, s.kind.face === 'z' ? 1 : 0).applyQuaternion(s.turn);
    let a = Math.atan2(s.dir.x, s.dir.z) - Math.atan2(this.v.x, this.v.z);
    // Front or back, whichever is nearer.
    a -= Math.PI * Math.round(a / Math.PI);
    return this.spinQ.setFromAxisAngle(POLE_UP, a * Math.min(1, s.angle / 1.1)).multiply(s.turn);
  }

  private fallenHead(s: Post, out: Vector3): Vector3 {
    this.axis.set(s.dir.z, 0, -s.dir.x);
    this.q.setFromAxisAngle(this.axis, s.angle).multiply(this.facing(s));
    return out.set(...s.kind.head).applyQuaternion(this.q).add(s.base).add(s.slide);
  }
}

const ONE = new Vector3(1, 1, 1);
const POLE_UP = new Vector3(0, 1, 0);

/** Paint a geometry one colour (for a vertex-coloured material). */
export function coloured(geo: BufferGeometry, hex: number): BufferGeometry {
  const c = new Color(hex);
  const n = geo.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) col.set([c.r, c.g, c.b], k * 3);
  geo.setAttribute('color', new BufferAttribute(col, 3));
  return geo;
}
