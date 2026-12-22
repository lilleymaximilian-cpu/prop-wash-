import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  TorusGeometry,
  Vector3,
} from 'three';
import { fistGroup, lit, mergeByMaterial, sleeveMaterial } from './rifle';

/*
 * The katana: its model, how it's swung (the same motion drives the
 * first-person view, your body in third person and other players'), and the
 * faint streak behind the blade.
 *
 * Sword space: origin at the guard, the blade along −Z, its edge down (−Y),
 * the handle back along +Z.
 */

/** Blade length from the guard (m). */
const BLADE = 0.73;
/** Where each hand holds the handle (sword space, metres behind the guard). */
export const BLADE_GRIP_R = new Vector3(0, 0, 0.06);
export const BLADE_GRIP_L = new Vector3(0, 0, 0.2);

/**
 * One cut each, in the order they chain: every one starts where the last one
 * ended, as they do in sword drills. `way`: which way the blade travels as
 * you see it (x right, y up); `high`: how far the cut sits above (or below) chest height (m).
 */
export const SWINGS = [
  { name: 'right shoulder to left hip', way: new Vector3(-0.8, -0.6, 0), high: -0.02 },
  { name: 'rising, left hip to right shoulder', way: new Vector3(0.84, 0.54, 0), high: -0.06 },
  { name: 'level, right to left', way: new Vector3(-0.985, -0.17, 0), high: -0.08 },
  { name: 'left shoulder to right hip', way: new Vector3(0.8, -0.6, 0), high: -0.02 },
  { name: 'overhead', way: new Vector3(-0.1, -0.995, 0), high: 0 },
] as const;

/** Timing (s): blade drawn back, the cut itself, the blade carrying on through, then back to guard. */
const WIND = 0.15;
const CUT_END = 0.28;
const CARRY_END = 0.42;
export const SWING_SEC = 0.74;
/** When the blade reaches the target, and when the next cut can start. */
export const SWING_HIT_SEC = 0.215;
const NEXT_SEC = 0.4;
/** Time to bring it up when it's drawn (s). */
const DRAW_SEC = 0.4;

type Space = 'view' | 'body';
/** Middle of the swing, reach forward, sideways and up–down travel of the hands, and the guard position, in each space (m). */
const SPACES = {
  view: { mid: new Vector3(0.0, -0.075, -0.4), fwd: 0.18, side: 0.25, up: 0.17, rest: new Vector3(0.13, -0.15, -0.5), restDir: new Vector3(-0.3, 0.52, -0.8), run: new Vector3(0.2, -0.21, -0.42), runDir: new Vector3(-0.62, 0.62, -0.48) },
  body: { mid: new Vector3(0.0, 0.36, -0.16), fwd: 0.26, side: 0.24, up: 0.26, rest: new Vector3(0.05, 0.14, -0.34), restDir: new Vector3(-0.1, 0.6, -0.8), run: new Vector3(0.2, 0.04, -0.2), runDir: new Vector3(0.45, -0.3, 0.84) },
} as const;

const smooth = (t: number) => {
  const k = MathUtils.clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};
const F = new Vector3(0, 0, -1);
const blade = new Vector3();
const edge = new Vector3();
const bx = new Vector3();
const basis = new Matrix4();

/** The turn that points a sword's blade along `dir` with its edge towards `e`. */
function aimBlade(out: Quaternion, dir: Vector3, e: Vector3): void {
  blade.copy(dir).normalize().negate();
  edge.copy(e).negate();
  edge.addScaledVector(blade, -edge.dot(blade)).normalize();
  bx.crossVectors(edge, blade);
  out.setFromRotationMatrix(basis.makeBasis(bx, edge, blade));
}

const DOWN = new Vector3(0, -1, 0);
const armP = new Vector3();
const armQ = new Quaternion();
const dirT = new Vector3();
const edgeT = new Vector3();

/** How the sword is held and swung, in the view's or the body's space. */
export class KatanaMotion {
  /** Which cut (SWINGS), and how far into it (s; −1 at guard). */
  swing = SWINGS.length - 1;
  t = -1;
  /** Time since it was drawn (s). */
  drawn = 0;
  /** Sprinting: carried low, out of the way (0–1, eased). */
  private run = 0;
  private readonly fromP = new Vector3();
  private readonly fromQ = new Quaternion();
  readonly pos = new Vector3();
  readonly quat = new Quaternion();

  constructor(private readonly space: Space) {
    this.pose();
  }

  /** Drawn afresh. */
  draw(): void {
    this.drawn = 0;
    this.t = -1;
    this.swing = SWINGS.length - 1;
  }

  get canSwing(): boolean {
    return this.drawn > DRAW_SEC * 0.8 && (this.t < 0 || this.t >= NEXT_SEC);
  }

  get swinging(): boolean {
    return this.t >= 0;
  }

  /** Start cut `i` (`at` s in, for one seen a moment late), from wherever the blade is now. */
  start(i: number, at = 0): void {
    this.fromP.copy(this.pos);
    this.fromQ.copy(this.quat);
    this.swing = i;
    this.t = at;
  }

  /** Move on by `dt`. True on the frame the blade meets the target. */
  advance(dt: number, running = false): boolean {
    this.drawn += dt;
    this.run += ((running && this.t < 0 ? 1 : 0) - this.run) * Math.min(1, dt * 9);
    const before = this.t;
    if (this.t >= 0) this.t += dt;
    const hit = before >= 0 && before < SWING_HIT_SEC && this.t >= SWING_HIT_SEC;
    if (this.t >= SWING_SEC) this.t = -1;
    this.pose();
    return hit;
  }

  /** How far through the arc: −1 drawn right back .. 1 swung right through (0 at guard). */
  arc(t = this.t): number {
    if (t < 0) return 0;
    const back = 1 - smooth((t - CARRY_END) / (SWING_SEC - CARRY_END));
    return (t < WIND ? -smooth(t / WIND) : this.cut(t)) * back;
  }

  private cut(t: number): number {
    // Slow to start, whipping through the middle, then carried on a little by its own weight.
    const k = MathUtils.clamp((t - WIND) / (CUT_END - WIND), 0, 1);
    return -1 + 1.85 * (k * k * (2.2 - 1.2 * k)) + 0.15 * smooth((t - CUT_END) / (CARRY_END - CUT_END));
  }

  /** Where the sword is `t` s into its cut (now, unless given), into `pos` and `quat`. */
  pose(t = this.t, pos = this.pos, quat = this.quat): void {
    const S = SPACES[this.space];
    const up = 1 - smooth(this.drawn / DRAW_SEC);
    // At guard (or carried low at a run).
    const r = smooth(this.run);
    pos.copy(S.rest).lerp(S.run, r);
    pos.y -= up * 0.4;
    dirT.copy(S.restDir).normalize().lerp(edgeT.copy(S.runDir).normalize(), r);
    if (dirT.lengthSq() < 0.05) dirT.x += 0.4;
    aimBlade(quat, dirT, DOWN);
    if (t < 0) return;
    const w = SWINGS[this.swing]!.way;
    const c = this.cut(Math.max(t, WIND));
    const th = c * 1.35;
    // The wrists: the blade trails the hands going back and snaps past them at the end.
    const b = th + MathUtils.lerp(-0.95, 0.3, smooth((c + 1) / 1.7));
    armP.copy(S.mid);
    armP.x += w.x * Math.sin(th) * S.side;
    armP.y += w.y * Math.sin(th) * S.up + SWINGS[this.swing]!.high * (this.space === 'view' ? 0.2 : 0.6);
    armP.z -= S.fwd * (0.25 + 0.75 * Math.cos(th));
    dirT.copy(F).multiplyScalar(Math.cos(b)).addScaledVector(w, Math.sin(b));
    edgeT.copy(F).multiplyScalar(-Math.sin(b)).addScaledVector(w, Math.cos(b));
    aimBlade(armQ, dirT, edgeT);
    if (t < WIND) {
      const k = smooth(t / WIND);
      pos.lerpVectors(this.fromP, armP, k);
      quat.copy(this.fromQ).slerp(armQ, k);
    } else {
      const k = smooth((t - CARRY_END) / (SWING_SEC - CARRY_END));
      pos.lerpVectors(armP, pos, k);
      quat.slerpQuaternions(armQ, quat, k);
    }
  }
}

// ---- Model ---------------------------------------------------------------

const steel = new MeshStandardMaterial({ color: 0x9aa3ab, metalness: 0.95, roughness: 0.2, side: DoubleSide });
const temper = new MeshStandardMaterial({ color: 0xe4eaee, metalness: 0.75, roughness: 0.38, side: DoubleSide });
const iron = new MeshStandardMaterial({ color: 0x1c1b1c, metalness: 0.8, roughness: 0.5 });
const gold = new MeshStandardMaterial({ color: 0xb58a3c, metalness: 0.9, roughness: 0.32 });
const ray = new MeshStandardMaterial({ color: 0xc9bfa6, metalness: 0, roughness: 0.8 });
const wrap = new MeshStandardMaterial({ color: 0x17181c, metalness: 0, roughness: 0.85 });
for (const m of [steel, temper, iron, gold, ray, wrap]) lit(m);

/** The blade rises towards its back by this much at distance `z` (0–1) along it. */
const curve = (t: number) => 0.05 * t * t;

/** Blade from the guard to the point: ridge and back in polished steel, and the paler hardened edge with its wavy line. */
function bladeMeshes(): Mesh[] {
  const N = 56;
  const flat: number[] = [];
  const hard: number[] = [];
  const at = (i: number) => {
    const t = i / N;
    const tip = MathUtils.clamp((t - 0.945) / 0.055, 0, 1);
    const w = MathUtils.lerp(0.031, 0.023, t); // height, back to edge
    const top = curve(t) + 0.0145;
    const h = w * (1 - tip ** 2.2) + 0.0002;
    const thick = MathUtils.lerp(0.0036, 0.0025, t) * (1 - tip * 0.75);
    const ridge = top - Math.min(h * 0.34, 0.0105);
    const low = top - h;
    const line = MathUtils.lerp(low, ridge, 0.42 + 0.12 * Math.sin(t * 58) + 0.05 * Math.sin(t * 131));
    const lineX = thick * ((line - low) / Math.max(1e-5, ridge - low));
    return { z: -t * BLADE, top, ridge, line, low, thick, lineX };
  };
  const quad = (out: number[], a: number[], b: number[], c: number[], d: number[]) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < N; i++) {
    const a = at(i);
    const b = at(i + 1);
    for (const s of [1, -1]) {
      const p = (o: typeof a, x: number, y: number) => [x * s, y, o.z];
      quad(flat, p(a, a.thick * 0.6, a.top), p(b, b.thick * 0.6, b.top), p(b, b.thick, b.ridge), p(a, a.thick, a.ridge));
      quad(flat, p(a, a.thick, a.ridge), p(b, b.thick, b.ridge), p(b, b.lineX, b.line), p(a, a.lineX, a.line));
      quad(hard, p(a, a.lineX, a.line), p(b, b.lineX, b.line), p(b, 0, b.low), p(a, 0, a.low));
    }
    quad(flat, [a.thick * 0.6, a.top, a.z], [b.thick * 0.6, b.top, b.z], [-b.thick * 0.6, b.top, b.z], [-a.thick * 0.6, a.top, a.z]);
  }
  return [[flat, steel] as const, [hard, temper] as const].map(([v, m]) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
    g.computeVertexNormals();
    return new Mesh(g, m as Material);
  });
}

let sword: Group | null = null;
/** The katana (shared geometry; each caller gets their own copy to place). */
export function buildKatana(): Group {
  if (!sword) {
    const g = new Group();
    g.add(...bladeMeshes());
    const cyl = (m: Material, r0: number, r1: number, len: number, z: number, flatten: number, sides = 24) => {
      const c = new Mesh(new CylinderGeometry(r0, r1, len, sides), m);
      c.rotation.x = Math.PI / 2;
      c.scale.x = flatten;
      c.position.z = z;
      g.add(c);
      return c;
    };
    // Brass collar, the iron guard with its gilded rim, and spacers.
    cyl(gold, 0.017, 0.0175, 0.026, -0.012, 0.36, 12);
    cyl(iron, 0.039, 0.039, 0.005, 0.004, 0.94, 40);
    const rim = new Mesh(new TorusGeometry(0.039, 0.0032, 8, 40), gold);
    rim.position.z = 0.004;
    rim.scale.x = 0.94;
    g.add(rim);
    cyl(gold, 0.0215, 0.0215, 0.003, 0.0085, 0.72);
    // Handle: ray skin under a crossed silk wrap that leaves a row of diamonds.
    cyl(iron, 0.0185, 0.0185, 0.014, 0.017, 0.74);
    cyl(ray, 0.0162, 0.0162, 0.25, 0.148, 0.74);
    cyl(iron, 0.0175, 0.0185, 0.016, 0.277, 0.74);
    cyl(gold, 0.0115, 0.0115, 0.003, 0.286, 0.74);
    const up = new Vector3(0, 1, 0);
    const TURNS = 7;
    const a = new Vector3();
    const b = new Vector3();
    for (const way of [1, -1]) {
      for (let i = 0; i < TURNS * 10; i++) {
        const at = (k: number, o: Vector3) => {
          const u = k / (TURNS * 10);
          const ang = way * u * TURNS * Math.PI + Math.PI / 2;
          return o.set(Math.cos(ang) * 0.0132, Math.sin(ang) * 0.0176, 0.026 + u * 0.243);
        };
        at(i, a);
        at(i + 1, b);
        const seg = new Mesh(new CapsuleGeometry(0.0036, a.distanceTo(b), 2, 6), wrap);
        seg.position.addVectors(a, b).multiplyScalar(0.5);
        seg.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
        g.add(seg);
      }
    }
    mergeByMaterial(g);
    sword = g;
  }
  return sword.clone();
}

// ---- The streak behind the blade -------------------------------------------

const TRAIL = 26;
const trailMat = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
const tp = new Vector3();
const tq = new Quaternion();

/** A soft white arc where the blade has just been, in the space the motion is in. */
class Trail {
  readonly mesh: Mesh;
  private readonly pos = new BufferAttribute(new Float32Array(TRAIL * 6), 3);
  private readonly col = new BufferAttribute(new Float32Array(TRAIL * 8), 4);

  constructor() {
    const g = new BufferGeometry();
    this.pos.setUsage(DynamicDrawUsage);
    this.col.setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('color', this.col);
    const ix: number[] = [];
    for (let i = 0; i + 1 < TRAIL; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(ix);
    this.mesh = new Mesh(g, trailMat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(m: KatanaMotion): void {
    // Only the cut itself leaves one, fading as the blade slows.
    this.mesh.visible = m.t > WIND + 0.02 && m.t < CARRY_END;
    if (!this.mesh.visible) return;
    const LAST = 0.075;
    const fade = 1 - smooth((m.t - CUT_END) / (CARRY_END - CUT_END));
    for (let i = 0; i < TRAIL; i++) {
      const age = i / (TRAIL - 1);
      m.pose(Math.max(WIND, m.t - age * LAST), tp, tq);
      const near = dirT.set(0, 0.012, -BLADE * 0.4).applyQuaternion(tq).add(tp);
      this.pos.setXYZ(i * 2, near.x, near.y, near.z);
      const tip = dirT.set(0, curve(1), -BLADE).applyQuaternion(tq).add(tp);
      this.pos.setXYZ(i * 2 + 1, tip.x, tip.y, tip.z);
      const k = (1 - age) ** 1.6 * fade;
      this.col.setXYZW(i * 2, 0.8, 0.9, 1, 0);
      this.col.setXYZW(i * 2 + 1, 0.8, 0.9, 1, 0.3 * k);
    }
    this.pos.needsUpdate = true;
    this.col.needsUpdate = true;
  }
}

// ---- On a body, and in first person -----------------------------------------

/** The sword in a pilot's hands (yours in third person, or another player's). */
export class BodyKatana {
  readonly group = new Group();
  private readonly sword = buildKatana();
  private readonly trail = new Trail();

  constructor() {
    this.group.add(this.sword, this.trail.mesh);
    this.group.matrixAutoUpdate = false;
    this.sword.matrixAutoUpdate = false;
    this.group.visible = false;
  }

  /** Put it in the hands: `torso` is the body's torso frame, `held` where the hands were posed to hold it in that frame. */
  update(m: KatanaMotion, torso: Matrix4, held: Matrix4): void {
    this.group.matrix.copy(torso);
    this.sword.matrix.copy(held);
    this.group.matrixWorldNeedsUpdate = true;
    this.trail.update(m);
  }
}

const wrist = new Vector3();
const elbow = new Vector3();
const UP = new Vector3(0, 1, 0);

/** First person: the sword, two gloved hands and sleeves (hung off the view). */
export class ViewKatana {
  readonly group = new Group();
  readonly motion = new KatanaMotion('view');
  private readonly held = new Group();
  private readonly trail = new Trail();
  private readonly arms: { hand: Group; arm: Mesh; elbow: Vector3 }[] = [];
  private bob = 0;
  private swayX = 0;

  constructor() {
    this.held.add(buildKatana());
    this.group.add(this.held, this.trail.mesh);
    for (const s of [1, -1]) {
      // Fingers wrapped under the handle, thumbs towards the guard. The model is a left hand; the right is its mirror.
      const hand = new Group();
      const fist = fistGroup();
      mergeByMaterial(fist);
      fist.rotation.x = -Math.PI / 2;
      hand.add(fist);
      hand.scale.x = -s;
      hand.position.copy(s > 0 ? BLADE_GRIP_R : BLADE_GRIP_L);
      this.held.add(hand);
      const arm = new Mesh(new CylinderGeometry(0.036, 0.05, 1, 18).translate(0, -0.5, 0), sleeveMaterial);
      this.group.add(arm);
      this.arms.push({ hand, arm, elbow: new Vector3(s > 0 ? 0.3 : -0.3, -0.52, 0.02) });
    }
    this.group.traverse((o) => (o.frustumCulled = false));
    this.group.visible = false;
  }

  /** Pose for this frame: `speed` over the ground (m/s) bobs it, `lookX` lags it behind your turn. */
  update(dt: number, speed: number, lookX: number): void {
    this.bob += dt * Math.min(speed, 7) * 1.9;
    this.swayX += (MathUtils.clamp(-lookX * 0.03, -0.03, 0.03) - this.swayX) * Math.min(1, dt * 8);
    const m = this.motion;
    const calm = m.swinging ? 0.3 : 1;
    const amp = Math.min(1, speed / 5) * calm;
    this.held.position.copy(m.pos);
    this.held.position.x += Math.sin(this.bob) * 0.012 * amp + this.swayX;
    this.held.position.y += -Math.abs(Math.cos(this.bob)) * 0.014 * amp + Math.sin(performance.now() / 900) * 0.0025 * calm;
    this.held.quaternion.copy(m.quat);
    this.held.updateMatrix();
    for (const a of this.arms) {
      a.hand.updateMatrix();
      wrist.set(-0.036, 0.046, 0.05).applyMatrix4(a.hand.matrix).applyMatrix4(this.held.matrix);
      elbow.copy(a.elbow).sub(wrist);
      a.arm.position.copy(wrist);
      a.arm.scale.y = Math.max(0.3, elbow.length() + 0.12);
      a.arm.quaternion.setFromUnitVectors(UP, elbow.normalize().negate());
    }
    this.trail.update(m);
  }
}
