import { Color, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { face, type Extra, type Figure } from './figure';
import { HIP, KNEEL_DROP, P, PARTS, newAngles, partMatrix, pose, solve, type Angles, type PoseKind } from './humanoid';
import type { PartRenderer } from './partRenderer';

/**
 * The player on foot: a fighter pilot in a sage flight suit and G-suit, with
 * a harness over the chest, a light grey flying helmet with its dark visor
 * down, the oxygen mask unclipped and hanging at the side, gloves and black
 * boots. Built from the same jointed boxes as everyone else (humanoid.ts),
 * so it walks, runs, punches and falls as a ragdoll the same way.
 *
 * Used for your own pilot and for other players' pilots in co-op.
 */

/** What the legs are doing: standing, walking or running. */
export type Gait = 0 | 1 | 2;

/** How long a punch takes from wind-up to the arm back at the side (s). */
export const PUNCH_SEC = 0.42;
/** When in the punch the fist lands (s). */
export const PUNCH_HIT_SEC = 0.17;

const UP = new Vector3(0, 1, 0);
const SUIT = 0x6b7356;
const GSUIT = 0x58613f;
const BOOT = 0x1a1a1a;
const GLOVE = 0x8a8170;
const HELMET = 0xb9bcb8;

const col = (c: number) => new Color(c);

/** Paint for each part, as bands from the bottom of the box to the top (see PartRenderer.pushBands). */
function pilotPaint(): Color[][] {
  const paint: Color[][] = PARTS.map(() => [col(SUIT)]);
  paint[P.pelvis] = [col(GSUIT)];
  paint[P.head] = [col(0xc99a7c)];
  paint[P.helmet] = [col(HELMET)];
  paint[P.armLL] = [col(GLOVE), col(SUIT), col(SUIT)];
  paint[P.armLR] = [col(GLOVE), col(SUIT), col(SUIT)];
  paint[P.legUL] = [col(GSUIT)];
  paint[P.legUR] = [col(GSUIT)];
  paint[P.legLL] = [col(BOOT), col(GSUIT), col(GSUIT)];
  paint[P.legLR] = [col(BOOT), col(GSUIT), col(GSUIT)];
  return paint;
}

/** Body shape and kit: a slightly bulky suit, the helmet, harness, G-suit pockets, gloves and boots. */
function pilotFigure(): Figure {
  const one = new Vector3(1, 1, 1);
  const bulk = PARTS.map(() => one);
  bulk[P.torso] = new Vector3(1.04, 1, 1.08);
  bulk[P.pelvis] = new Vector3(1.06, 1, 1.1);
  for (const leg of [P.legUL, P.legUR]) bulk[leg] = new Vector3(1.12, 1, 1.12);
  bulk[P.helmet] = new Vector3(1.04, 1.1, 1.04);

  const extras: Extra[] = face({ skin: 0xc99a7c, hair: 0x3b2a1e, eyes: 0x4a6a8a, beard: 'stubble', glasses: false });
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: number) => extras.push({ part, at, size, colour: col(colour) });

  // Helmet: the shell comes down round the back and sides of the head; the dark visor is down over the eyes.
  add(P.head, [0, 0.17, 0.085], [0.28, 0.2, 0.13], HELMET);
  for (const s of [-1, 1]) add(P.head, [s * 0.128, 0.17, -0.005], [0.03, 0.2, 0.24], HELMET);
  add(P.head, [0, 0.183, -0.142], [0.25, 0.085, 0.03], 0x1d2430); // visor
  add(P.head, [0, 0.235, -0.142], [0.26, 0.03, 0.04], 0x9a9d99); // visor housing
  add(P.head, [0, 0.305, 0.02], [0.05, 0.03, 0.22], 0xa5a8a4); // ridge over the top
  // Oxygen mask unclipped, hanging from the right side of the helmet, with its hose down the chest.
  add(P.head, [0.13, 0.06, -0.09], [0.05, 0.085, 0.075], 0x5b5e63);
  add(P.torso, [0.13, 0.44, -0.15], [0.035, 0.16, 0.035], 0x3a3c3f);

  // Harness: two straps down the front and back, a chest strap and buckles; a zip, a leather name tape.
  for (const s of [-1, 1]) {
    add(P.torso, [s * 0.09, 0.28, -0.142], [0.045, 0.5, 0.014], 0x2a2c2e);
    add(P.torso, [s * 0.09, 0.28, 0.142], [0.045, 0.5, 0.014], 0x2a2c2e);
    add(P.torso, [s * 0.09, 0.36, -0.152], [0.055, 0.05, 0.012], 0x8f9399);
    // Leg loops of the harness round the tops of the thighs.
    add(s < 0 ? P.legUL : P.legUR, [0, -0.06, 0], [0.18, 0.04, 0.19], 0x2a2c2e);
    // G-suit pockets on the outside of each thigh, and its lacing down the calf.
    add(s < 0 ? P.legUL : P.legUR, [s * 0.087, -0.25, 0], [0.014, 0.15, 0.11], 0x4b5336);
    add(s < 0 ? P.legLL : P.legLR, [s * 0.068, -0.2, 0], [0.01, 0.2, 0.03], 0x3d4430);
    // Boot toes.
    add(s < 0 ? P.legLL : P.legLR, [0, -0.43, -0.06], [0.135, 0.06, 0.12], BOOT);
    // Fists, in gloves.
    add(s < 0 ? P.armLL : P.armLR, [0, -0.33, 0], [0.09, 0.075, 0.095], GLOVE);
    // A plain patch on each shoulder.
    add(s < 0 ? P.armUL : P.armUR, [s * 0.058, -0.08, 0], [0.008, 0.07, 0.065], 0x2f3a28);
  }
  add(P.torso, [0, 0.36, -0.148], [0.17, 0.03, 0.012], 0x2a2c2e); // chest strap
  add(P.torso, [0, 0.27, -0.138], [0.012, 0.5, 0.006], 0x3f4434); // zip
  add(P.torso, [-0.16, 0.47, -0.141], [0.065, 0.032, 0.01], 0x5a3e2b); // name tape
  add(P.torso, [0.16, 0.2, -0.141], [0.06, 0.09, 0.01], 0x5f6750); // sleeve-pen pocket
  add(P.pelvis, [0, 0.06, 0], [0.37, 0.04, 0.24], 0x2a2c2e); // belt
  add(P.pelvis, [-0.19, 0.0, -0.05], [0.03, 0.1, 0.03], 0x30332a); // G-suit hose at the hip
  return { build: one, bulk, extras };
}

/** Parts hidden in first person (you'd be looking out through them). */
const HEAD_PARTS: ReadonlySet<number> = new Set([P.head, P.helmet]);
/** Parts hidden in first person when the rifle viewmodel (with its own hands) is showing. */
const ARM_PARTS: ReadonlySet<number> = new Set([P.armUL, P.armLL, P.armUR, P.armLR]);
/** Arm and rifle joints copied over the gait pose when carrying or aiming the rifle. */
const GUN_JOINTS = [P.armUL, P.armLL, P.armUR, P.armLR, P.rifle];
/** The rifle model (trigger at its origin) in the humanoid's rifle-part frame: carried, and up at the shoulder. */
const RIFLE_CARRY = new Matrix4().makeTranslation(0, -0.04, 0.06);
const RIFLE_AIM = new Matrix4().makeTranslation(0, 0.16, 0.08);
const tmpAngles = newAngles();
/** How far the hips come down crouch-walking (m); kneeling (still) they come down by KNEEL_DROP. */
const SQUAT_DROP = 0.33;
const LEG_JOINTS = [P.legUL, P.legLL, P.legUR, P.legLR];
const lowered = new Vector3();

const m = new Matrix4();
const box = new Matrix4();
const q = new Quaternion();
const seatAt = new Matrix4();
const seatTurn = new Matrix4();
const seatFwd = new Vector3();
const sz = new Vector3();
const ONE = new Vector3(1, 1, 1);
const set = (a: Angles, part: number, x: number, y = 0, z = 0) => a.set([x, y, z], part * 3);
const ease = (t: number) => t * t * (3 - 2 * t);

export class Pilot {
  /** Feet position. */
  readonly pos = new Vector3();
  /** Which way the body faces (rad): 0 = −Z, π/2 = +X. */
  heading = 0;
  gait: Gait = 0;
  /** Walk / run cycle (rad). */
  phase = 0;
  /** Time into the current punch (s), or −1 when not punching. */
  punch = -1;
  /** Off the ground (jumping, falling or knocked flying): legs tucked, arms out. */
  air = false;
  /** Head tilt (rad, + = looking up). */
  look = 0;
  /** First person: don't draw the head (the camera is inside it). */
  hideHead = false;
  /** First person with the rifle up: don't draw the arms either (the viewmodel has its own). */
  hideArms = false;
  /** Carrying the AR-15: arms hold it across the chest at the ready. */
  armed = false;
  /** Rifle up at the shoulder, pointing where you're looking. */
  aiming = false;
  /** How far up the rifle points when aiming (rad, + = up). */
  aimPitch = 0;
  /** The Armoury set-up of the rifle carried (strike/loadout.ts loadoutKey), sent to other players. */
  rifleKey = '';
  /** Crouching (wanted): the pose eases down into it (see `crouch`). */
  crouched = false;
  /** How far down into the crouch (0 standing .. 1 right down), eased. */
  crouch = 0;
  /** Crouched and still: down on one knee (1); crouched and moving: a low squat walk (0). Eased. */
  private kneel = 1;
  readonly paint = pilotPaint();
  readonly figure = pilotFigure();
  readonly frames = PARTS.map(() => new Matrix4());
  private readonly angles = newAngles();
  private readonly root = new Matrix4();

  /** Move the walk cycle on for `speed` (m/s) and the punch for `dt`. Returns true on the frame the fist lands. */
  advance(dt: number, speed: number): boolean {
    // About one stride per 1.5 m walking, longer strides running (short quick ones crouched).
    this.phase += dt * speed * (this.gait === 2 ? 2.4 : 3.6 + 2 * this.crouch);
    this.crouch += ((this.crouched ? 1 : 0) - this.crouch) * Math.min(1, dt * 10);
    this.kneel += ((this.gait === 0 ? 1 : 0) - this.kneel) * Math.min(1, dt * 8);
    if (this.punch < 0) return false;
    const before = this.punch;
    this.punch += dt;
    if (this.punch >= PUNCH_SEC) this.punch = -1;
    return before < PUNCH_HIT_SEC && (this.punch >= PUNCH_HIT_SEC || this.punch < 0);
  }

  /** Start a punch (ignored while one is still going). */
  throwPunch(): boolean {
    if (this.punch >= 0) return false;
    this.punch = 0;
    return true;
  }

  /** Pose the body for its gait and punch, and work out where every part is. */
  solve(): void {
    const a = this.angles;
    const s = Math.sin(this.phase);
    if (this.gait === 2) {
      // Running: long strides, knees well up, forearms bent and pumping, leaning into it.
      a.fill(0);
      set(a, P.legUL, 0.85 * s);
      set(a, P.legUR, -0.85 * s);
      set(a, P.legLL, -0.25 - 1.2 * Math.max(0, -Math.cos(this.phase)));
      set(a, P.legLR, -0.25 - 1.2 * Math.max(0, Math.cos(this.phase)));
      set(a, P.armUL, -0.7 * s, 0, 0.12);
      set(a, P.armUR, 0.7 * s, 0, -0.12);
      set(a, P.armLL, 1.45);
      set(a, P.armLR, 1.45);
      set(a, P.torso, 0.22, 0.12 * s);
      set(a, P.head, -0.12);
    } else {
      pose(a, this.gait === 1 ? 'stroll' : 'idle', this.phase, 0);
    }
    const gun = this.armed && this.punch < 0;
    if (gun) {
      pose(tmpAngles, this.aiming ? 'aim' : 'stand', 0, 0, this.aimPitch);
      for (const j of GUN_JOINTS) for (let k = 0; k < 3; k++) a[j * 3 + k] = tmpAngles[j * 3 + k]!;
      if (this.aiming) {
        a[P.torso * 3] = (a[P.torso * 3] ?? 0) + tmpAngles[P.torso * 3]!;
        a[P.head * 3] = (a[P.head * 3] ?? 0) + tmpAngles[P.head * 3]!;
      }
    }
    if (this.air) {
      set(a, P.legUL, 0.75, 0, 0.06);
      set(a, P.legUR, 0.35, 0, -0.06);
      set(a, P.legLL, -1.2);
      set(a, P.legLR, -0.85);
      if (!gun) {
        set(a, P.armUL, 0.45, 0, 0.55);
        set(a, P.armUR, 0.45, 0, -0.55);
        set(a, P.armLL, 0.5);
        set(a, P.armLR, 0.5);
      }
    }
    if (this.punch >= 0) this.punchPose(a, this.punch);
    const c = this.air ? 0 : this.crouch;
    if (c > 0.001) this.crouchPose(a, c, gun && this.aiming);
    // Look up and down with the head (and a little with the chest).
    const look = Math.max(-0.7, Math.min(0.7, this.look));
    a[P.head * 3] = (a[P.head * 3] ?? 0) - look * 0.7;
    if (!(gun && this.aiming)) a[P.torso * 3] = (a[P.torso * 3] ?? 0) - look * 0.25;
    lowered.copy(this.pos).y -= this.drop;
    this.root.compose(lowered, q.setFromAxisAngle(UP, -this.heading), ONE);
    solve(this.root, a, this.frames);
  }

  /**
   * Sit (or stand) in a car instead: `vehicle` is the car's world matrix,
   * `hip` the seat's hip point in its coordinates, `kind` the pose (at the
   * wheel, sitting with the rifle, or standing in the back).
   */
  sit(vehicle: Matrix4, hip: readonly [number, number, number], kind: PoseKind, aim: { heading: number; pitch: number } | null = null): void {
    const a = this.angles;
    pose(a, kind, 0, 0);
    let turn = 0;
    if (aim) {
      // Aiming out of the car: swivel round in the seat to face `heading` (world, rad) and bring the
      // rifle up to the shoulder, pointing `pitch` up or down; legs as they were.
      pose(tmpAngles, 'aim', 0, 0, aim.pitch);
      for (const j of GUN_JOINTS) for (let k = 0; k < 3; k++) a[j * 3 + k] = tmpAngles[j * 3 + k]!;
      a[P.torso * 3] = tmpAngles[P.torso * 3]!;
      a[P.head * 3] = tmpAngles[P.head * 3]!;
      seatFwd.set(0, 0, -1).transformDirection(vehicle);
      turn = aim.heading - Math.atan2(seatFwd.x, -seatFwd.z);
    }
    this.root.multiplyMatrices(vehicle, seatAt.makeTranslation(hip[0], hip[1], hip[2]));
    this.root.multiply(seatTurn.makeRotationY(-turn)).multiply(seatAt.makeTranslation(0, -HIP, 0));
    this.pos.setFromMatrixPosition(this.root);
    solve(this.root, a, this.frames);
  }

  /** How far the hips are down from standing now (m): the body is drawn that much lower. */
  get drop(): number {
    const c = this.air ? 0 : this.crouch;
    return c * (SQUAT_DROP + (KNEEL_DROP - SQUAT_DROP) * this.kneel);
  }

  /**
   * Blend the legs (and a forward lean) towards crouching by `c`: still, down
   * on the right knee with the left foot planted; moving, a low squat walk
   * with short steps. Aimed, the chest stays square so the rifle still points
   * where you look.
   */
  private crouchPose(a: Angles, c: number, aimed: boolean): void {
    const s = Math.sin(this.phase);
    const k = this.kneel;
    const mix = (squat: number, kneel: number) => squat + (kneel - squat) * k;
    tmpAngles.fill(0);
    set(tmpAngles, P.legUL, mix(1.05 + 0.35 * s, 1.45), 0, mix(0.05, 0.12));
    set(tmpAngles, P.legUR, mix(1.05 - 0.35 * s, 0.2), 0, mix(-0.05, -0.08));
    set(tmpAngles, P.legLL, mix(-1.75 + 0.3 * Math.max(0, s), -1.45));
    set(tmpAngles, P.legLR, mix(-1.75 + 0.3 * Math.max(0, -s), -1.75));
    for (const j of LEG_JOINTS) for (let i = 0; i < 3; i++) a[j * 3 + i] = (a[j * 3 + i] ?? 0) * (1 - c) + tmpAngles[j * 3 + i]! * c;
    if (!aimed) a[P.torso * 3] = (a[P.torso * 3] ?? 0) + 0.3 * c;
  }

  /** Right cross: fist up to guard, twist the shoulders and drive the arm straight out, then back. */
  private punchPose(a: Angles, t: number): void {
    // 0 → 1 wind-up, 1 → 2 strike, 2 → 3 recover.
    const wind = ease(Math.min(1, t / 0.08));
    const strike = ease(Math.max(0, Math.min(1, (t - 0.08) / (PUNCH_HIT_SEC - 0.08))));
    const back = ease(Math.max(0, Math.min(1, (t - 0.24) / (PUNCH_SEC - 0.24))));
    const k = (x: number) => x * (1 - back);
    // Guard: both fists up by the chin.
    const guard = wind * (1 - back);
    set(a, P.armUL, 0.5 * guard + (a[P.armUL * 3] ?? 0) * (1 - guard), 0, 0.15 * guard);
    set(a, P.armLL, 2.0 * guard + (a[P.armLL * 3] ?? 0) * (1 - guard));
    const upper = 0.5 * wind + (1.5 - 0.5 * wind) * strike;
    const elbow = 2.0 * wind * (1 - strike) + 0.06 * strike;
    set(a, P.armUR, k(upper) + (a[P.armUR * 3] ?? 0) * back, 0, k(0.12 * strike));
    set(a, P.armLR, k(elbow) + (a[P.armLR * 3] ?? 0) * back);
    set(a, P.torso, a[P.torso * 3] ?? 0, k(-0.18 * wind * (1 - strike) + 0.38 * strike));
  }

  /** Where the right fist is (world). */
  fist(out: Vector3): Vector3 {
    return out.set(0, -0.34, 0).applyMatrix4(this.frames[P.armLR]!);
  }

  /** Middle of the chest (world): what bombs and soldiers aim at. */
  chest(out: Vector3): Vector3 {
    return out.set(0, 0.3, 0).applyMatrix4(this.frames[P.torso]!);
  }

  /** Eye point (world), for the first-person camera. */
  eye(out: Vector3): Vector3 {
    return out.set(0, 0.16, -0.08).applyMatrix4(this.frames[P.head]!);
  }

  /** Put the rifle model where the hands hold it (only meaningful when armed and solved). */
  placeRifle(o: Object3D): void {
    o.matrixAutoUpdate = false;
    o.matrix.multiplyMatrices(this.frames[P.rifle]!, this.aiming ? RIFLE_AIM : RIFLE_CARRY);
    o.matrixWorldNeedsUpdate = true;
  }

  private hidden(part: number): boolean {
    return (this.hideHead && HEAD_PARTS.has(part)) || (this.hideArms && ARM_PARTS.has(part));
  }

  draw(r: PartRenderer): void {
    this.frames.forEach((f, i) => {
      if (i === P.rifle || this.hidden(i)) return;
      r.pushBands(partMatrix(i, f, m, this.figure.bulk[i]), this.paint[i]!);
    });
    for (const e of this.figure.extras) {
      if (this.hidden(e.part)) continue;
      r.push(box.multiplyMatrices(this.frames[e.part]!, m.makeTranslation(...e.at).scale(sz.set(...e.size))), e.colour);
    }
  }
}
