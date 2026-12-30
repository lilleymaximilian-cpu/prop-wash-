import { cadence, gait, type Footing, type Moving } from './gait';
import { Box3, Color, Euler, MathUtils, Matrix4, Quaternion, Vector3, type Mesh, type Object3D } from 'three';
import { extraMatrix, face, type Extra, type Figure } from './figure';
import { HIP, KNEEL_DROP, P, PARTS, newAngles, partMatrix, pose, solve, type Angles, type PoseKind } from './humanoid';
import { enlarge, OPERATOR_SIZE, WRIST, gunHand, handleHand, joinHand, operatorReady, restHand, wristFor } from './operatorModel';
import type { PartRenderer, Shape } from './partRenderer';
import { parseLoadoutKey } from './loadout';
import { leftGrip, RIGHT_GRIP } from './rifle';
import { BLADE_GRIP_L, BLADE_GRIP_R, KatanaMotion, SWINGS } from './katana';
import { scientistFigure, scientistPaint } from './scientistLook';
import { operatorFigure, operatorPaint, type OperatorKit } from './operatorLooks';

/**
 * The player on foot, kitted out as a special-operations soldier mostly in
 * black: a black combat shirt, charcoal trousers, a black plate carrier with
 * magazine pouches, an admin panel and a pack, a radio antenna up the back, a
 * domed high-cut helmet with rails, an IR strobe, a battery pack and the comms
 * ear cups built into its sides, dual-tube night vision flipped up above the
 * brim, wraparound combat glasses, a boom mic, a black mask over the
 * mouth and nose, gloves, a battle belt, a thigh holster, knee pads and boots. It uses the same
 * jointed skeleton as everyone else (humanoid.ts), so it walks, runs, punches
 * and falls as a ragdoll the same way, but its parts are drawn rounded
 * (cylinder limbs, ball joints, softened boxes) instead of as plain boxes.
 *
 * Used for your own pilot and for other players' pilots in co-op.
 */

/** The player's look: the special-ops soldier, or the mad scientist (unlocked by beating Zombies). */
export type PlayerLook = 'soldier' | 'scientist' | OperatorKit;

/** What the legs are doing: standing, walking or running. */
export type Gait = 0 | 1 | 2;
/** Lying down: how far the hips are below standing, and how far behind the point he's lying on (m). */
const PRONE_DROP = 0.825;
const PRONE_BACK = 0.34;
/** How long it takes to get down onto his front, and back up (s). */
const PRONE_DOWN = 0.5;
const PRONE_UP = 0.6;

/** How long a punch takes from wind-up to the arm back at the side (s). */
export const PUNCH_SEC = 0.42;
/** When in the punch the fist lands (s). */
export const PUNCH_HIT_SEC = 0.17;

const UP = new Vector3(0, 1, 0);
const SHIRT = 0x2c2f33;
const PANTS = 0x34373a;
const VEST = 0x1f2124;
const POUCH = 0x2a2c30;
const HELMET = 0x25272a;
const DARK = 0x141517;
const BLACK = 0x0b0c0d;
const BOOT = 0x1c1d1f;
const SOLE = 0x101112;
const GLOVE = 0x1a1b1d;
const ACCENT = 0x4a5240; // ranger-green patches and trim, so the black isn't one flat blob
const LENS = 0x101418;
const SKIN = 0xc99a7c;

const col = (c: number) => new Color(c);

/** Paint for each part, as bands from the bottom of the box to the top (see PartRenderer.pushBands). */
function pilotPaint(): Color[][] {
  const paint: Color[][] = PARTS.map(() => [col(SHIRT)]);
  paint[P.torso] = [col(VEST), col(VEST), col(VEST)];
  paint[P.pelvis] = [col(PANTS)];
  paint[P.head] = [col(SKIN)];
  paint[P.helmet] = [col(HELMET)];
  paint[P.armLL] = [col(GLOVE), col(SHIRT), col(SHIRT)];
  paint[P.armLR] = [col(GLOVE), col(SHIRT), col(SHIRT)];
  paint[P.legUL] = [col(PANTS)];
  paint[P.legUR] = [col(PANTS)];
  paint[P.legLL] = [col(BOOT), col(PANTS), col(PANTS)];
  paint[P.legLR] = [col(BOOT), col(PANTS), col(PANTS)];
  return paint;
}

/** Body shape and kit. */
function pilotFigure(): Figure {
  const one = new Vector3(1, 1, 1);
  const bulk = PARTS.map(() => one);
  bulk[P.torso] = new Vector3(1.0, 1, 1.0);
  bulk[P.pelvis] = new Vector3(1.04, 1, 1.08);
  for (const leg of [P.legUL, P.legUR]) bulk[leg] = new Vector3(1.22, 1, 1.2);
  for (const leg of [P.legLL, P.legLR]) bulk[leg] = new Vector3(1.1, 1, 1.1);
  for (const arm of [P.armUL, P.armUR]) bulk[arm] = new Vector3(1.15, 1, 1.15);
  for (const arm of [P.armLL, P.armLR]) bulk[arm] = new Vector3(1.05, 1, 1.05);
  // The helmet is a domed shell: taller than its box so it sits right down over the crown.
  bulk[P.helmet] = new Vector3(1.04, 1.75, 1.04);

  const shapes: (Shape | undefined)[] = PARTS.map(() => 'cyl');
  shapes[P.pelvis] = 'round';
  shapes[P.torso] = 'round';
  shapes[P.head] = 'round';
  shapes[P.helmet] = 'ball';

  const extras: Extra[] = face({ skin: SKIN, hair: 0x2e2118, eyes: 0x4a5a6a, beard: 'none', glasses: false });
  // The mask covers everything below the eyes: drop the nose, lips and chin so none of them poke through it.
  for (let k = extras.length - 1; k >= 0; k--) if (extras[k]!.at[1] < 0.135 && extras[k]!.at[2] < -0.1) extras.splice(k, 1);
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: number, shape: Shape = 'round', rot?: Extra['rot']) =>
    extras.push({ part, at, size, colour: col(colour), shape, rot });
  const H = Math.PI / 2;

  // ---- Head: high-cut helmet with built-in headset, flipped-up night vision, combat glasses, gaiter ----
  add(P.head, [0, 0.235, -0.005], [0.285, 0.05, 0.3], HELMET, 'cyl'); // helmet brim band
  for (const s of [-1, 1]) {
    add(P.head, [s * 0.142, 0.235, 0.015], [0.016, 0.03, 0.19], 0x3a3d41); // ARC rails
    add(P.head, [s * 0.128, 0.17, 0.01], [0.04, 0.09, 0.16], HELMET); // helmet sides coming down to the cups
    add(P.head, [s * 0.14, 0.125, 0.0], [0.1, 0.045, 0.1], DARK, 'cyl', [0, 0, Math.PI / 2]); // ear cups built into the shell
    add(P.head, [s * 0.164, 0.125, 0.0], [0.074, 0.01, 0.074], 0x3a3d41, 'cyl', [0, 0, Math.PI / 2]); // cup face rings
    add(P.head, [s * 0.13, 0.12, 0.085], [0.012, 0.06, 0.012], BLACK, 'cyl', [0.4, 0, 0]); // chin strap to the back
  }
  add(P.head, [0, 0.36, 0.02], [0.13, 0.018, 0.14], 0x33363a); // loop panel on the crown
  add(P.head, [0.03, 0.37, 0.09], [0.03, 0.03, 0.03], BLACK, 'cyl'); // IR strobe
  add(P.head, [0.03, 0.388, 0.09], [0.02, 0.008, 0.02], 0x3a4a3a, 'cyl'); // its lens
  add(P.head, [0, 0.25, 0.165], [0.14, 0.085, 0.05], DARK); // battery pack / counterweight
  add(P.head, [0, 0.25, 0.192], [0.006, 0.07, 0.006], 0x2a2d30, 'cyl', [Math.PI / 2, 0, 0]); // cable to the front
  add(P.head, [-0.112, 0.085, -0.08], [0.009, 0.1, 0.009], BLACK, 'cyl', [H, 0, 0.45]); // boom mic arm from the cup
  add(P.head, [-0.07, 0.072, -0.126], [0.022, 0.022, 0.022], BLACK, 'ball'); // mic
  // Night vision on its shroud, flipped up so the tubes point skywards above the brim.
  add(P.head, [0, 0.29, -0.148], [0.085, 0.06, 0.03], 0x2a2d30); // shroud
  add(P.head, [0, 0.31, -0.165], [0.05, 0.045, 0.04], BLACK); // mount, folded up
  add(P.head, [0, 0.33, -0.19], [0.125, 0.032, 0.04], 0x1c1d1f); // bridge
  for (const s of [-1, 1]) {
    add(P.head, [s * 0.036, 0.36, -0.18], [0.048, 0.075, 0.048], 0x1a1b1d, 'cyl', [0.3, 0, 0]); // tube, flipped up and leaning back
    add(P.head, [s * 0.036, 0.33, -0.189], [0.054, 0.02, 0.054], 0x2c2f33, 'cyl', [0.3, 0, 0]); // eyepiece ring
    add(P.head, [s * 0.036, 0.405, -0.166], [0.056, 0.022, 0.056], 0x26292c, 'cyl', [0.3, 0, 0]); // objective bell
    add(P.head, [s * 0.036, 0.417, -0.162], [0.04, 0.006, 0.04], 0x2f6a4a, 'cyl', [0.3, 0, 0]); // objective lens
  }
  // Wraparound combat glasses over the eyes.
  add(P.head, [0, 0.152, -0.138], [0.175, 0.044, 0.014], LENS); // lenses
  add(P.head, [0, 0.176, -0.138], [0.18, 0.01, 0.018], BLACK); // top frame
  for (const s of [-1, 1]) {
    add(P.head, [s * 0.088, 0.152, -0.122], [0.03, 0.04, 0.03], LENS); // wrap round the sides
    add(P.head, [s * 0.103, 0.162, -0.05], [0.008, 0.012, 0.15], BLACK); // arms back to the ears
  }
  add(P.head, [0, 0.06, -0.012], [0.215, 0.14, 0.255], 0x161719); // black face mask pulled up over the mouth and nose
  add(P.head, [0, 0.122, -0.124], [0.13, 0.026, 0.02], 0x1e1f22); // its folded top edge over the nose

  // ---- Plate carrier: plates, cummerbund, straps, pouches, admin panel, pack ----
  add(P.torso, [0, 0.31, -0.148], [0.34, 0.33, 0.06], VEST); // front plate bag
  add(P.torso, [0, 0.31, 0.148], [0.34, 0.35, 0.06], VEST); // back plate bag
  for (const s of [-1, 1]) {
    add(P.torso, [s * 0.205, 0.2, 0], [0.04, 0.17, 0.3], VEST); // cummerbund
    add(P.torso, [s * 0.11, 0.525, 0], [0.09, 0.04, 0.32], VEST); // shoulder straps
    add(P.torso, [s * 0.23, 0.21, -0.03], [0.04, 0.1, 0.09], POUCH); // side pouches
    add(P.torso, [s * 0.11, 0.49, -0.17], [0.07, 0.03, 0.03], DARK); // strap buckles
  }
  for (let i = -1; i <= 1; i++) {
    add(P.torso, [i * 0.1, 0.18, -0.19], [0.085, 0.12, 0.045], POUCH); // magazine pouches
    add(P.torso, [i * 0.1, 0.255, -0.188], [0.07, 0.04, 0.03], DARK); // mags showing in the shingles
    add(P.torso, [i * 0.1, 0.13, -0.214], [0.045, 0.012, 0.004], ACCENT, 'box'); // pull tabs
  }
  add(P.torso, [0, 0.37, -0.185], [0.21, 0.09, 0.025], POUCH); // admin panel
  add(P.torso, [0.085, 0.425, -0.193], [0.07, 0.04, 0.008], ACCENT, 'box'); // subdued flag patch
  add(P.torso, [-0.13, 0.43, -0.19], [0.04, 0.055, 0.04], BLACK, 'cyl'); // tourniquet
  add(P.torso, [0, 0.29, 0.2], [0.23, 0.3, 0.05], 0x26282b); // hydration carrier
  add(P.torso, [0.05, 0.3, 0.228], [0.12, 0.2, 0.012], 0x303236); // its molle panel
  add(P.torso, [-0.12, 0.6, 0.18], [0.01, 0.3, 0.01], BLACK, 'cyl', [0.12, 0, 0]); // radio antenna
  add(P.torso, [-0.12, 0.42, 0.2], [0.065, 0.1, 0.045], DARK); // radio
  add(P.torso, [0, 0.555, 0.0], [0.21, 0.05, 0.24], SHIRT); // collar

  // ---- Arms: shoulders, elbows, patches, gloved hands ----
  for (const s of [-1, 1]) {
    const upperArm = s < 0 ? P.armUL : P.armUR;
    const lowerArm = s < 0 ? P.armLL : P.armLR;
    add(upperArm, [s * -0.012, -0.045, 0], [0.135, 0.15, 0.13], SHIRT); // deltoid, blended into the chest
    add(upperArm, [s * 0.068, -0.1, 0], [0.012, 0.075, 0.065], ACCENT); // shoulder patch
    add(upperArm, [0, -0.2, 0.005], [0.135, 0.075, 0.135], 0x26282b, 'cyl'); // sleeve pocket
    add(lowerArm, [0, 0.0, 0], [0.115, 0.11, 0.115], SHIRT, 'ball'); // elbow
    add(lowerArm, [0, -0.03, 0.03], [0.09, 0.07, 0.04], DARK); // elbow pad
    add(lowerArm, [0, -0.25, 0], [0.11, 0.035, 0.11], DARK, 'cyl'); // glove cuff
    add(lowerArm, [0, -0.33, -0.005], [0.085, 0.11, 0.1], GLOVE); // hand in a glove
    add(lowerArm, [0, -0.3, -0.05], [0.075, 0.03, 0.02], DARK); // knuckle guard
    add(lowerArm, [s * -0.045, -0.31, -0.03], [0.025, 0.06, 0.03], GLOVE, 'ball'); // thumb
  }

  // ---- Belt, legs, boots ----
  add(P.pelvis, [0, 0.08, 0], [0.37, 0.06, 0.24], DARK); // battle belt
  add(P.pelvis, [0, 0.08, -0.123], [0.07, 0.04, 0.012], 0x55585c, 'box'); // buckle
  for (const s of [-1, 1]) add(P.pelvis, [s * 0.15, 0.04, -0.12], [0.065, 0.08, 0.045], POUCH); // belt pouches
  add(P.pelvis, [0, 0.04, 0.13], [0.13, 0.08, 0.05], POUCH); // dump pouch
  for (const s of [-1, 1]) {
    const thigh = s < 0 ? P.legUL : P.legUR;
    const shin = s < 0 ? P.legLL : P.legLR;
    add(thigh, [s * 0.088, -0.24, 0], [0.025, 0.13, 0.1], 0x2d3033); // cargo pocket
    add(shin, [0, -0.01, -0.065], [0.13, 0.12, 0.06], BLACK); // knee pad
    add(shin, [0, -0.01, -0.095], [0.07, 0.07, 0.012], 0x2c2d2a, 'box'); // its cap
    add(shin, [0, -0.39, 0], [0.145, 0.14, 0.165], BOOT); // boot upper
    add(shin, [0, -0.43, -0.075], [0.135, 0.075, 0.13], BOOT); // boot toe
    add(shin, [0, -0.462, -0.03], [0.148, 0.03, 0.27], SOLE); // sole
    add(shin, [0, -0.315, 0], [0.15, 0.03, 0.17], SOLE, 'cyl'); // boot collar
    add(shin, [0, -0.38, -0.085], [0.06, 0.08, 0.008], 0x2a2b2d, 'box'); // laces
  }
  add(P.legUR, [0.1, -0.13, -0.01], [0.045, 0.18, 0.09], BLACK); // thigh holster
  add(P.legUR, [0.1, -0.02, 0.02], [0.032, 0.06, 0.045], DARK); // pistol grip in it
  add(P.legUR, [0.075, -0.2, 0.0], [0.01, 0.025, 0.17], DARK, 'cyl', [0, 0, H]); // leg strap
  return { build: one, bulk, extras, shapes, body: 'operator' };
}

/** Parts hidden in first person when the rifle viewmodel (with its own hands) is showing. */
const ARM_PARTS: ReadonlySet<number> = new Set([P.armUL, P.armLL, P.armUR, P.armLR]);
/** Arm and rifle joints copied over the gait pose when carrying or aiming the rifle. */
const GUN_JOINTS = [P.armUL, P.armLL, P.armUR, P.armLR, P.rifle];
/** The rifle model (trigger at its origin) in the humanoid's rifle-part frame: carried, and up at the shoulder. */
const RIFLE_CARRY = new Matrix4().makeTranslation(-0.02, -0.12, 0.05);
const RIFLE_AIM = new Matrix4().makeTranslation(0, 0.16, 0.08);
/**
 * The special forces soldier carries it higher, across the front of his vest with the butt clear of his
 * ribs: how it's turned (rad), and where the gun sits from its usual joint on the chest (m).
 */
const OP_PITCH = -0.16;
const OP_YAW = 0.85;
const OP_CARRY = new Matrix4().makeTranslation(new Vector3(0.02, -0.06, -0.01).applyQuaternion(new Quaternion().setFromEuler(new Euler(OP_PITCH, OP_YAW, 0)).invert()));
/** Sprinting: up across the vest, muzzle over the left shoulder, the butt in front of his ribs so nothing sticks out past his elbow. */
const OP_RUN = [0.75, 0.7, 0.25] as const;
const OP_SPRINT = new Vector3(-0.15, 0.03, -0.09).applyQuaternion(new Quaternion().setFromEuler(new Euler(...OP_RUN)).invert());
/** Aiming: turned side-on by this much (rad), the butt against the front of his shoulder. */
const OP_BLADED = -0.55;
const OP_AIM = new Matrix4().makeTranslation(-0.05, 0.16, -0.1);
const tmpAngles = newAngles();
const carried = new Matrix4();
const laid = new Matrix4();
const wrapped = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** How far the hips come down crouch-walking (m); kneeling (still) they come down by KNEEL_DROP. */
const SQUAT_DROP = 0.26;
const wristL = new Vector3();
const wristR = new Vector3();
const gripH = new Vector3();
const LEG_JOINTS = [P.legUL, P.legLL, P.legUR, P.legLR];
const lowered = new Vector3();
/** Carrying (not aimed): the rifle at the low ready, muzzle down and across the body (rad). */
const CARRY_PITCH = -0.42;
const CARRY_YAW = 0.42;
/** Sprinting: the rifle held up across the chest, muzzle high to the left (rad). */
const LIGHT_RUN = [0.55, 0.95, 0.35] as const;
/** Arm lengths for reaching the rifle: shoulder to elbow, elbow to the middle of the fist (m). */
const UPPER = 0.31;
const FORE = 0.33;
/** Which way each elbow points (torso frame): down and out to the side. */
const POLE_R = new Vector3(0.25, -1, 0.5).normalize();
const POLE_L = new Vector3(-0.45, -1, 0.05).normalize();
/** Aimed: the trigger elbow comes up and out to the side, the support elbow under the handguard. */
const AIM_POLE_R = new Vector3(0.8, -0.55, 0.15).normalize();
const AIM_POLE_L = new Vector3(-0.25, -1, 0).normalize();
/** Lying down: both elbows out and on the ground. */
const LIE_POLE_R = new Vector3(0.7, 0.1, -1).normalize();
const LIE_POLE_L = new Vector3(-0.7, 0.1, -1).normalize();
const SHOULDER_R = new Vector3(...PARTS[P.armUR]!.pivot);
const SHOULDER_L = new Vector3(...PARTS[P.armUL]!.pivot);
const elbowTo = new Vector3();
const ikRifle = new Matrix4();
const ikInv = new Matrix4();
const ikT = new Vector3();
const ikH = new Vector3();
const ikE = new Vector3();
const ikP = new Vector3();
const ikQ = new Quaternion();
const ikS = new Quaternion();
const ikEuler = new Euler();
const gripL = new Vector3();
const grips = new Map<string, Vector3>();

/** Where the left hand holds the rifle set up as `key` (model space), cached. */
function leftGripFor(key: string): Vector3 {
  let g = grips.get(key);
  if (!g) {
    g = leftGrip(parseLoadoutKey(key));
    grips.set(key, g);
  }
  return g;
}

/**
 * Two-bone reach: set the shoulder (ball) and elbow (hinge) angles in `a`
 * so the fist of arm `upper`/`lower` lands on `target` (torso frame), the
 * elbow swung towards `pole`. `fore`: elbow to whatever is to land there (the fist).
 */
export function reach(a: Angles, upper: number, lower: number, shoulder: Vector3, target: Vector3, pole: Vector3, fore = FORE): void {
  ikT.copy(target).sub(shoulder);
  const d = MathUtils.clamp(ikT.length(), 0.08, UPPER + fore - 0.002);
  const cosIn = MathUtils.clamp((UPPER * UPPER + fore * fore - d * d) / (2 * UPPER * fore), -1, 1);
  const bend = Math.PI - Math.acos(cosIn);
  // The fist with the shoulder unturned: down the upper arm, then the forearm bent forward by `bend`.
  ikH.set(0, -UPPER - fore * Math.cos(bend), -fore * Math.sin(bend)).normalize();
  ikT.normalize();
  ikQ.setFromUnitVectors(ikH, ikT);
  // Swing round the shoulder-to-fist line so the elbow points towards the pole.
  ikE.set(0, -1, 0).applyQuaternion(ikQ);
  ikE.addScaledVector(ikT, -ikE.dot(ikT));
  ikP.copy(pole).addScaledVector(ikT, -pole.dot(ikT));
  if (ikE.lengthSq() > 1e-8 && ikP.lengthSq() > 1e-8) {
    const ang = Math.atan2(ikH.crossVectors(ikE, ikP).dot(ikT), ikE.dot(ikP));
    ikQ.premultiply(ikS.setFromAxisAngle(ikT, ang));
  }
  ikEuler.setFromQuaternion(ikQ, 'XYZ');
  a[upper * 3] = ikEuler.x;
  a[upper * 3 + 1] = ikEuler.y;
  a[upper * 3 + 2] = ikEuler.z;
  a[lower * 3] = bend;
  a[lower * 3 + 1] = 0;
  a[lower * 3 + 2] = 0;
}

const m = new Matrix4();
const box = new Matrix4();
const q = new Quaternion();
const seatAt = new Matrix4();
const seatTurn = new Matrix4();
const seatFwd = new Vector3();
const ONE = new Vector3(1, 1, 1);
/** How far back (+z, model space) the carbine's butt pad reaches; longer stocks are slid forward to match. */
const BUTT_REF = 0.3;
const shove = new Matrix4();
const buttBox = new Box3();
/** The furthest-back point of a gun model (cached until its parts change). */
function buttOf(o: Object3D): number {
  const key = o.children.length + ':' + (o.children[0]?.uuid ?? '');
  if (o.userData.buttKey !== key) {
    buttBox.makeEmpty();
    o.traverse((c) => {
      const g = (c as Mesh).geometry;
      if (!g || c === o) return;
      if (!g.boundingBox) g.computeBoundingBox();
      // Only the parts' own offsets from the gun root count, not where the gun is in the world.
      const local = new Matrix4();
      for (let n: Object3D | null = c; n && n !== o; n = n.parent) local.premultiply(n.matrix);
      buttBox.union(g.boundingBox!.clone().applyMatrix4(local));
    });
    o.userData.buttKey = key;
    o.userData.butt = buttBox.isEmpty() ? 0 : buttBox.max.z;
  }
  return o.userData.butt as number;
}
const set = (a: Angles, part: number, x: number, y = 0, z = 0) => a.set([x, y, z], part * 3);
const ease = (t: number) => t * t * (3 - 2 * t);
const OUT = new Vector3(0, 0, 1);
const moves: Moving = { phase: 0, speed: 0, way: 0, moving: 0, low: 0, shuffle: 0, push: 0, bank: 0, slopeF: 0, slopeR: 0, size: 1 };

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
  /** Under an open parachute (drawn by whoever draws this pilot: see strike/parachute.ts). */
  chute = false;
  /** Head tilt (rad, + = looking up). */
  look = 0;
  /** First person: don't draw the head (the camera is inside it). */
  hideHead = false;
  /** First person with the rifle up: don't draw the arms either (the viewmodel has its own). */
  hideArms = false;
  /** Carrying the AR-15: arms hold it across the chest at the ready. */
  armed = false;
  /** The katana's out (instead of the rifle), and how it's being swung. */
  bladeOut = false;
  readonly blade = new KatanaMotion('body');
  /** Where the hands hold the katana (torso frame), as last posed. */
  readonly bladeHeld = new Matrix4();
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
  /** Vaulting: how far through the climb (0..1), or −1 when not. */
  vault = -1;
  /** Sliding: the crouch is the one-knee slide pose rather than a squat. */
  sliding = false;
  /** Lying on his front (wanted): the pose goes down into it (see `prone`). */
  proned = false;
  /** How far down onto his front (0 up .. 1 flat). */
  prone = 0;
  /** Over the ground (m/s, eased), and which way: rad from the way he faces, + = right. */
  pace = 0;
  private way = 0;
  /** How the ground slopes ahead and to the right of him (rise over run). */
  slopeF = 0;
  slopeR = 0;
  /** How much he's moving at all, off the ground, leaning into a change of speed and a turn, stepping round on the spot: all eased. */
  private moving = 0;
  private aloft = 0;
  private push = 0;
  private bank = 0;
  private shuffle = 0;
  /** Running hard enough to carry the gun up across his chest (0..1). */
  private hard = 0;
  /** Knees giving as he lands (m), and what he was falling at. */
  private give = 0;
  private fell = 0;
  private lastY = 0;
  private faced = 0;
  private wasAir = false;
  private readonly footing: Footing = { drop: 0, toes: [0, 0] };
  /** How each foot is tipped, for the sculpted body (null: it works them out). */
  toes: readonly [number, number] | null = null;
  /** Weapon light switched on (shown to other players). */
  torch = false;
  /** Crouched and still: down on one knee (1); crouched and moving: a low squat walk (0). Eased. */
  private kneel = 1;
  paint = pilotPaint();
  figure = pilotFigure();
  /** Which look (Hangar → Player appearance): the soldier, recon, arctic, or the unlockable mad scientist. */
  outfit: PlayerLook = 'soldier';

  /** Change the look; drawn from the next frame. */
  setLook(look: PlayerLook): void {
    if (look === this.outfit) return;
    this.outfit = look;
    this.paint = look === 'scientist' ? scientistPaint() : look === 'soldier' ? pilotPaint() : operatorPaint(look);
    this.figure = look === 'scientist' ? scientistFigure() : look === 'soldier' ? pilotFigure() : { ...operatorFigure(look), ...(look === 'arctic' || look === 'recon' ? { body: look } : {}) };
  }
  readonly frames = PARTS.map(() => new Matrix4());
  /** Where the gloves are (world), for the sculpted body: left, right. */
  readonly hands: [Matrix4, Matrix4] = [new Matrix4(), new Matrix4()];
  /** The sculpted body is drawn a little bigger than its joints, about his feet (or his seat): what he's holding goes with it. */
  readonly grown = new Matrix4();
  private readonly held = new Matrix4();
  /** Finger on the trigger. */
  trigger = false;
  /** Sat (or stood) in a vehicle, from the last sit() rather than solve(). */
  seated = false;
  /** How far forward the gun was slid so its stock clears the chest (m), from the last placeRifle. */
  private shoved = 0;
  private readonly angles = newAngles();
  private readonly root = new Matrix4();
  private readonly lay = new Matrix4();

  /**
   * Move everything on by `dt`, going `speed` m/s over the ground, `way`
   * (rad) from the way he faces. Returns true on the frame a punch lands.
   */
  advance(dt: number, speed: number, way = 0): boolean {
    const k = (rate: number) => 1 - Math.exp(-dt * rate);
    const turned = dt > 0 ? wrapped(this.heading - this.faced) / dt : 0;
    this.faced = this.heading;
    const was = this.pace;
    this.pace += (speed - this.pace) * k(14);
    if (dt > 0) this.push += (MathUtils.clamp((this.pace - was) / dt, -14, 14) - this.push) * k(9);
    if (this.pace > 0.3) this.way += wrapped(way - this.way) * k(this.moving < 0.2 ? 60 : 11);
    this.moving += ((speed > 0.15 ? 1 : 0) - this.moving) * k(speed > 0.15 ? 13 : 9);
    this.bank += (MathUtils.clamp(turned * this.pace * 0.012, -0.17, 0.17) - this.bank) * k(8);
    const round = speed < 0.3 && !this.air && this.prone < 0.1 ? MathUtils.clamp((Math.abs(turned) - 0.5) / 2, 0, 1) : 0;
    this.shuffle += (round - this.shuffle) * k(round > this.shuffle ? 14 : 5);
    this.hard += ((this.gait === 2 && !this.aiming && !this.air && this.crouch < 0.5 ? 1 : 0) - this.hard) * k(9);
    // Coming down from a jump or a fall, the knees take it.
    if (dt > 0 && this.air) this.fell = Math.min(0, (this.pos.y - this.lastY) / dt);
    if (this.wasAir && !this.air) this.give = Math.min(0.26, -this.fell * 0.045);
    this.lastY = this.pos.y;
    this.wasAir = this.air;
    this.give *= Math.exp(-dt * 7.5);
    this.aloft += ((this.air ? 1 : 0) - this.aloft) * k(this.air ? 11 : 16);
    // The stride keeps time with the ground: see gait.ts. Turning on the spot he picks his feet up and puts them down.
    const stride = this.prone > 0.5 ? this.pace * 0.95 : this.pace > 0.15 ? cadence(this.pace, this.way) : this.shuffle * 1.5;
    this.phase += dt * stride * Math.PI * 2;
    this.crouch += ((this.crouched || this.proned ? 1 : 0) - this.crouch) * k(10);
    this.kneel += ((this.gait === 0 ? 1 : 0) - this.kneel) * k(8);
    this.prone = MathUtils.clamp(this.prone + (this.proned && !this.air ? dt / PRONE_DOWN : -dt / PRONE_UP), 0, 1);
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

  /** Drawn as the sculpted soldier (once its model has loaded). */
  get sculpted(): boolean {
    return operatorReady(this.figure.body);
  }

  /** The rifle model in the rifle joint's frame, as it's being held. */
  private get gunOffset(): Matrix4 {
    if (!this.sculpted) return this.aiming ? RIFLE_AIM : RIFLE_CARRY;
    if (this.seated) return this.aiming ? RIFLE_AIM : RIFLE_CARRY;
    if (this.aiming) return OP_AIM;
    const c = OP_CARRY.elements;
    const k = this.hard;
    const r = OP_SPRINT;
    return carried.makeTranslation(c[12]! + (r.x - c[12]!) * k, c[13]! + (r.y - c[13]!) * k, c[14]! + (r.z - c[14]!) * k);
  }

  /**
   * Close the sculpted soldier's hands round what he's holding (null: loose
   * fists), then bring his arms to where that puts the wrists.
   */
  private grip(on: 'gun' | 'blade' | null): void {
    if (!this.sculpted) return;
    const a = this.angles;
    const [left, right] = this.hands;
    const arms = [this.frames[P.armLL]!, this.frames[P.armLR]!] as const;
    this.trigger = on === 'gun';
    if (!on) {
      restHand(0, arms[0], left);
      restHand(1, arms[1], right);
      return;
    }
    const torso = this.frames[P.torso]!;
    ikInv.copy(torso).invert();
    if (on === 'gun') {
      ikRifle.multiplyMatrices(this.frames[P.rifle]!, this.gunOffset);
      if (this.shoved > 0) ikRifle.multiply(shove.makeTranslation(0, 0, -this.shoved));
      gunHand(ikRifle, false, right);
      wristFor(1, right, gripL.copy(RIGHT_GRIP).applyMatrix4(ikRifle), wristR).applyMatrix4(ikInv);
      const at = gripH.copy(leftGripFor(this.rifleKey));
      const { grip } = parseLoadoutKey(this.rifleKey);
      let under = grip !== 'vertical';
      const reachTo = () => wristFor(0, gunHand(ikRifle, under, left), gripL.copy(at).applyMatrix4(ikRifle), wristL).applyMatrix4(ikInv).distanceTo(SHOULDER_L);
      // Further than his arm goes: hold the handguard nearer to him instead.
      if (reachTo() > UPPER + WRIST - 0.004) {
        under = true;
        // (Up at the handguard itself, not hanging at the height of the grip he's let go of.)
        at.y += grip === 'vertical' ? 0.033 : grip === 'angled' ? 0.018 : 0;
        for (let i = 0; i < 12 && reachTo() > UPPER + WRIST - 0.004; i++) at.z += 0.025;
      }
    } else {
      const along = gripL.set(0, 0, 1).transformDirection(this.bladeHeld).transformDirection(torso);
      handleHand(0, arms[0], along, left);
      handleHand(1, arms[1], along, right);
      wristFor(0, left, gripL.copy(BLADE_GRIP_L).applyMatrix4(this.bladeHeld).applyMatrix4(torso), wristL).applyMatrix4(ikInv);
      wristFor(1, right, gripL.copy(BLADE_GRIP_R).applyMatrix4(this.bladeHeld).applyMatrix4(torso), wristR).applyMatrix4(ikInv);
    }
    const aimed = on === 'gun' && this.aiming;
    reach(a, P.armUR, P.armLR, SHOULDER_R, wristR, this.elbow(aimed ? AIM_POLE_R : POLE_R, LIE_POLE_R), WRIST);
    reach(a, P.armUL, P.armLL, SHOULDER_L, wristL, this.elbow(aimed ? AIM_POLE_L : POLE_L, LIE_POLE_L), WRIST);
    solve(this.root, a, this.frames);
    if (on === 'gun') this.layGun();
    joinHand(0, arms[0], left);
    joinHand(1, arms[1], right);
  }

  /** Pose the body for its gait and punch, and work out where every part is. */
  solve(): void {
    const a = this.angles;
    this.seated = false;
    const flat = ease(this.prone);
    const c = this.vault >= 0 ? 0 : this.crouch * (1 - this.aloft);
    // Down on one knee when still (or sliding); the rest of the way it's the same walk with the hips lower.
    const down = c * (this.sliding ? 1 : this.kneel);
    const m = moves;
    m.phase = this.phase;
    m.speed = this.pace;
    m.way = this.way;
    m.moving = this.moving * (1 - this.aloft);
    m.low = c * SQUAT_DROP + this.give;
    m.shuffle = this.shuffle;
    m.push = this.push * (1 - this.aloft);
    m.bank = this.bank;
    m.slopeF = this.air ? 0 : this.slopeF;
    m.slopeR = this.air ? 0 : this.slopeR;
    m.size = this.sculpted ? OPERATOR_SIZE : 1;
    const sword = this.bladeOut && this.vault < 0;
    const gun = this.armed && !sword && !this.bladeOut && this.punch < 0 && this.vault < 0;
    m.carry = gun ? 1 : 0;
    gait(a, m, this.footing);
    if (gun) {
      pose(tmpAngles, this.aiming ? 'aim' : 'stand', 0, 0, this.aimPitch);
      for (const j of GUN_JOINTS) for (let k = 0; k < 3; k++) a[j * 3 + k] = tmpAngles[j * 3 + k]!;
      if (this.aiming) {
        // Aimed, the legs do the work and the chest stays quiet over them.
        a[P.torso * 3] = (a[P.torso * 3] ?? 0) * 0.5 + tmpAngles[P.torso * 3]!;
        a[P.torso * 3 + 1] = -a[P.pelvis * 3 + 1]!;
        a[P.torso * 3 + 2] = -a[P.pelvis * 3 + 2]!;
        a[P.head * 3] = (a[P.head * 3] ?? 0) * 0.5 + tmpAngles[P.head * 3]!;
        a[P.head * 3 + 1] = a[P.head * 3 + 2] = 0;
      }
    }
    if (this.aloft > 0.01) {
      // Off the ground: the leading knee up, the other trailing, reaching for the floor on the way down.
      const w = this.aloft;
      const fall = MathUtils.clamp(-this.fell / 6, 0, 1);
      const to = (part: number, x: number, z: number) => {
        for (const [i, v] of [[0, x], [1, 0], [2, z]] as const) a[part * 3 + i] = (a[part * 3 + i] ?? 0) * (1 - w) + v * w;
      };
      to(P.legUL, 0.95 - 0.55 * fall, -0.05);
      to(P.legLL, -1.35 + 0.85 * fall, 0);
      to(P.legUR, 0.05 + 0.15 * fall, 0.05);
      to(P.legLR, -0.9 + 0.45 * fall, 0);
      if (!gun && !sword) {
        const out = this.sculpted ? -0.55 : -0.45;
        to(P.armUL, 0.35, out);
        to(P.armUR, 0.35, -out);
        to(P.armLL, 0.55, 0);
        to(P.armLR, 0.55, 0);
      }
    }
    if (this.sculpted) {
      if (!gun && !sword) {
        // Empty arms hang clear of the pouches on his sides.
        a[P.armUL * 3 + 2] = (a[P.armUL * 3 + 2] ?? 0) - 0.12;
        a[P.armUR * 3 + 2] = (a[P.armUR * 3 + 2] ?? 0) + 0.12;
      } else if (gun && this.aiming) {
        a[P.torso * 3 + 1] = (a[P.torso * 3 + 1] ?? 0) + OP_BLADED * (1 - flat);
        a[P.head * 3 + 1] = (a[P.head * 3 + 1] ?? 0) - OP_BLADED * (1 - flat);
      }
    }
    if (this.punch >= 0) this.punchPose(a, this.punch);
    if (this.vault >= 0) this.vaultPose(a, this.vault);
    if (c > 0.001) this.crouchPose(a, c, down, gun && this.aiming);
    if (sword) this.bladeBody(a);
    // Look up and down with the head (and a little with the chest).
    const look = Math.max(-0.7, Math.min(0.7, this.look)) * (1 - flat);
    a[P.head * 3] = (a[P.head * 3] ?? 0) - look * 0.7;
    if (!(gun && this.aiming)) a[P.torso * 3] = (a[P.torso * 3] ?? 0) - look * 0.25;
    if (gun) {
      // The rifle points exactly where you aim (whatever the chest is doing), or sits at the low ready.
      const torsoX = (a[P.pelvis * 3] ?? 0) + (a[P.torso * 3] ?? 0);
      const torsoY = (a[P.pelvis * 3 + 1] ?? 0) + (a[P.torso * 3 + 1] ?? 0);
      // Sprinting: the rifle comes up across the chest, muzzle high, and rides there with the shoulders.
      const run = this.hard;
      const sw = Math.sin(this.phase);
      // Twice a stride: it drops as each foot lands.
      const jolt = Math.cos(this.phase * 2);
      const pitch = this.sculpted ? OP_PITCH : CARRY_PITCH;
      const yaw = this.sculpted ? OP_YAW : CARRY_YAW;
      const [upTo, across, roll] = this.sculpted ? OP_RUN : LIGHT_RUN;
      a[P.rifle * 3] = (this.aiming ? MathUtils.clamp(this.aimPitch, -1.2, 1.2) : pitch + run * (upTo - pitch + 0.02 * sw - 0.035 * jolt)) - torsoX;
      a[P.rifle * 3 + 1] = (this.aiming ? 0 : yaw + run * (across - yaw)) - torsoY * (1 - 0.6 * run);
      a[P.rifle * 3 + 2] = run * (roll + 0.04 * sw);
    }
    if (flat > 0) this.pronePose(a, flat, gun);
    const rise = this.vault >= 0 ? 0 : this.footing.drop * (1 - down) * (1 - this.aloft) + down * KNEEL_DROP;
    lowered.copy(this.pos).y -= rise * (1 - flat);
    this.root.compose(lowered, q.setFromAxisAngle(UP, -this.heading), ONE);
    if (flat > 0) {
      // Lying along the ground, however it slopes, with his chest over the point he's at.
      const e = ikEuler.set(Math.atan(this.slopeF) * flat, 0, Math.atan(this.slopeR) * flat, 'XYZ');
      this.root.multiply(this.lay.makeRotationFromEuler(e)).multiply(this.lay.makeTranslation(0, -PRONE_DROP * flat, PRONE_BACK * flat));
    }
    this.toes = this.air || flat > 0.3 || this.vault >= 0 ? null : this.footing.toes;
    if (down > 0.5 && this.toes) this.toes = null;
    solve(this.root, a, this.frames);
    if (gun) {
      this.layGun();
      this.holdRifle(a);
      solve(this.root, a, this.frames);
      this.layGun();
    } else if (sword) {
      this.holdBlade(a);
      solve(this.root, a, this.frames);
    }
    if (down > 0.001 && flat < 0.01) {
      // On one knee: neither boot goes into the ground.
      const low = Math.min(...[P.legLL, P.legLR].map((l) => gripL.set(0, -0.405, 0).applyMatrix4(this.frames[l]!).y)) - 0.065;
      const up = Math.min(0.12, this.pos.y - low);
      if (up > 0) {
        lowered.y += up;
        this.root.setPosition(lowered);
        solve(this.root, a, this.frames);
      }
    }
    this.grip(gun ? 'gun' : sword ? 'blade' : null);
    if (this.sculpted) enlarge(gripL.copy(this.pos), this.grown);
  }

  /** Which way an elbow points, on his feet and lying down. */
  private elbow(up: Vector3, lying: Vector3): Vector3 {
    return elbowTo.copy(up).lerp(lying, this.prone);
  }

  /** Prone: the gun out in front of his face on the ground he's lying on, pointing where he aims (or across his forearms, crawling). */
  private layGun(): void {
    const w = ease(this.prone);
    if (w <= 0.001) return;
    const f = this.frames[P.rifle]!;
    this.eye(gripL);
    const crawl = this.moving * (this.aiming ? 0 : 1);
    const s = Math.sin(this.phase);
    const e = ikEuler.set(this.aiming ? MathUtils.clamp(this.aimPitch, -0.6, 0.8) : Math.atan(this.slopeF) + 0.05 + 0.12 * crawl, -this.heading + (this.aiming ? 0 : 0.12 + 0.75 * crawl + 0.12 * s * crawl), 0, 'YXZ');
    q.setFromEuler(e);
    // From his eye: ahead along the gun, and down to the sights.
    gripH.set(this.aiming ? 0.05 : 0.09, (this.aiming ? -0.1 : -0.17) - 0.02 * crawl, (this.aiming ? -0.1 : -0.12) + 0.06 * s * crawl).applyQuaternion(q);
    laid.compose(gripL.add(gripH), q, ONE).multiply(this.lay.copy(this.gunOffset).invert());
    // Going down or getting up: from where it was to there.
    if (w < 1) for (let i = 0; i < 16; i++) f.elements[i] = f.elements[i]! + (laid.elements[i]! - f.elements[i]!) * w;
    else f.copy(laid);
  }

  /**
   * Flat on his front, up on his elbows, legs spread; crawling, the knees
   * come up beside him in turn and the shoulders rock over the elbows.
   */
  private pronePose(a: Angles, w: number, gun: boolean): void {
    const t = tmpAngles;
    t.fill(0);
    const s = Math.sin(this.phase) * this.moving;
    const up = this.aiming ? MathUtils.clamp(this.aimPitch, -0.3, 0.6) * 0.4 : 0;
    set(t, P.pelvis, -Math.PI / 2, 0, 0.1 * s);
    set(t, P.torso, 0.3 + up, 0.07 * s, -0.16 * s);
    set(t, P.head, 1.2 + up * 0.8 + (this.look - up) * 0.3, 0, 0.06 * s - (this.aiming ? 0.2 : 0));
    for (let i = 0; i < 2; i++) {
      const o = i ? 1 : -1;
      // Drawn up out to the side, then pushed back.
      const k = this.moving * (0.5 + 0.5 * Math.sin(this.phase + (i ? Math.PI : 0)));
      q.setFromAxisAngle(OUT, o * (0.2 + 0.85 * k)).multiply(ikS.setFromAxisAngle(UP, -o * (0.6 + 0.9 * Math.min(1, k * 3))));
      ikEuler.setFromQuaternion(q, 'XYZ');
      set(t, i ? P.legUR : P.legUL, ikEuler.x, ikEuler.y, ikEuler.z);
      set(t, i ? P.legLR : P.legLL, -0.12 - 1.45 * k);
      if (!gun) {
        set(t, i ? P.armUR : P.armUL, 1.5 + 0.3 * s * o, 0, o * 0.2);
        set(t, i ? P.armLR : P.armLL, 1.45);
      }
    }
    for (let i = 0; i < a.length; i++) if (!gun || i < P.armUL * 3 || (i >= P.legUL * 3 && i < P.rifle * 3)) a[i] = a[i]! * (1 - w) + t[i]! * w;
  }

  /** Swinging the katana: the shoulders and hips wind up and turn through the cut, stepping into it. */
  private bladeBody(a: Angles): void {
    const m = this.blade;
    const way = SWINGS[m.swing]!.way;
    const c = m.arc();
    const add = (part: number, x: number, y = 0, z = 0) => {
      a[part * 3] = (a[part * 3] ?? 0) + x;
      a[part * 3 + 1] = (a[part * 3 + 1] ?? 0) + y;
      a[part * 3 + 2] = (a[part * 3 + 2] ?? 0) + z;
    };
    const through = Math.max(0, c);
    const turn = -way.x * c * 0.62;
    // Bent back a touch for a cut from above, then folding down after it (the other way for a rising one).
    add(P.torso, way.y * c * 0.26 - 0.05 - 0.1 * through, turn, -way.x * c * 0.07);
    add(P.head, -way.y * c * 0.16 + 0.05, -turn * 0.75);
    // Standing: one foot forward, the weight going onto it with the cut.
    if (this.gait === 0 && !this.air && this.crouch < 0.3) {
      add(P.legUL, 0.3 + 0.16 * through, 0, 0.09);
      add(P.legLL, -0.3 - 0.2 * through);
      add(P.legUR, -0.18 - 0.1 * through, 0, -0.09);
      add(P.legLR, -0.16);
    }
  }

  /** Both hands on the katana's handle: the right just behind the guard, the left at the end. */
  private holdBlade(a: Angles): void {
    const m = this.blade;
    this.bladeHeld.compose(m.pos, m.quat, ONE);
    reach(a, P.armUR, P.armLR, SHOULDER_R, gripL.copy(BLADE_GRIP_R).applyMatrix4(this.bladeHeld), POLE_R);
    reach(a, P.armUL, P.armLL, SHOULDER_L, gripL.copy(BLADE_GRIP_L).applyMatrix4(this.bladeHeld), POLE_L);
  }

  /** The torso's frame (world), which the katana is held in. */
  get torsoFrame(): Matrix4 {
    const t = this.frames[P.torso]!;
    return this.sculpted ? this.held.multiplyMatrices(this.grown, t) : t;
  }

  /** Both hands on the rifle: the right round the pistol grip, the left on the foregrip (or handguard). */
  private holdRifle(a: Angles): void {
    ikRifle.multiplyMatrices(this.frames[P.rifle]!, this.gunOffset);
    if (this.sculpted && this.shoved > 0) ikRifle.multiply(shove.makeTranslation(0, 0, -this.shoved));
    ikInv.copy(this.frames[P.torso]!).invert();
    gripL.copy(RIGHT_GRIP).applyMatrix4(ikRifle).applyMatrix4(ikInv);
    reach(a, P.armUR, P.armLR, SHOULDER_R, gripL, this.elbow(this.aiming ? AIM_POLE_R : POLE_R, LIE_POLE_R));
    gripL.copy(leftGripFor(this.rifleKey));
    gripL.applyMatrix4(ikRifle).applyMatrix4(ikInv);
    reach(a, P.armUL, P.armLL, SHOULDER_L, gripL, this.elbow(this.aiming ? AIM_POLE_L : POLE_L, LIE_POLE_L));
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
    this.seated = true;
    this.grip(aim || (kind !== 'drive' && kind !== 'ride') ? 'gun' : null);
    if (this.sculpted) enlarge(gripL.setFromMatrixPosition(this.frames[P.pelvis]!), this.grown);
  }

  /** How far the hips are down from standing now (m), without the bob of the stride. */
  get drop(): number {
    const c = this.crouch * (1 - this.aloft);
    const up = c * (SQUAT_DROP + (KNEEL_DROP - SQUAT_DROP) * (this.sliding ? 1 : this.kneel)) + this.give;
    return up + (PRONE_DROP - up) * ease(this.prone);
  }

  /**
   * Crouched by `c`: hunched forward over the knees with the head up. Still,
   * `down` puts him on his right knee with the left foot planted in front
   * (sliding, the left leg's out ahead). Aimed, the chest stays square so
   * the rifle still points where you look.
   */
  private crouchPose(a: Angles, c: number, down: number, aimed: boolean): void {
    if (down > 0.001) {
      const t = tmpAngles;
      t.fill(0);
      set(t, P.legUL, 1.45, 0, -0.06);
      set(t, P.legUR, 0.2, 0, 0.06);
      set(t, P.legLL, this.sliding ? -0.85 : -1.45);
      set(t, P.legLR, -1.75);
      for (const j of LEG_JOINTS) for (let i = 0; i < 3; i++) a[j * 3 + i] = (a[j * 3 + i] ?? 0) * (1 - down) + t[j * 3 + i]! * down;
      for (let i = 0; i < 3; i++) a[P.pelvis * 3 + i] = (a[P.pelvis * 3 + i] ?? 0) * (1 - down);
    }
    // Negative torso pitch tips the chest forward.
    const lean = -(this.sliding ? -0.12 : 0.5 - 0.2 * this.kneel);
    if (!aimed) {
      a[P.torso * 3] = (a[P.torso * 3] ?? 0) + lean * c;
      a[P.head * 3] = (a[P.head * 3] ?? 0) - lean * 0.6 * c;
    }
  }

  /**
   * Climbing over something: reach forward and plant both hands on the top,
   * bring a knee up onto it, then push down through the arms and swing both
   * legs over, tucked, the body leaning well forward.
   */
  private vaultPose(a: Angles, t: number): void {
    const k = Math.min(1, Math.max(0, (t - 0.35) / 0.35));
    const m = k * k * (3 - 2 * k);
    const mix = (reach: number, swing: number) => reach + (swing - reach) * m;
    set(a, P.armUL, mix(1.55, 0.75), 0, mix(0.12, 0.25));
    set(a, P.armUR, mix(1.55, 0.75), 0, mix(-0.12, -0.25));
    set(a, P.armLL, mix(0.35, 0.1));
    set(a, P.armLR, mix(0.35, 0.1));
    set(a, P.legUL, mix(1.45, 1.35), 0, mix(0.08, 0.3));
    set(a, P.legLL, mix(-1.9, -2.0));
    set(a, P.legUR, mix(0.25, 1.25), 0, mix(-0.05, 0.3));
    set(a, P.legLR, mix(-0.6, -2.0));
    set(a, P.torso, mix(-0.55, -0.75), 0, 0);
    set(a, P.head, mix(0.45, 0.55), 0, 0);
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

  /** Where a hit box from his feet up goes: stood where he is (lower, crouched), or laid along the ground. */
  stance(feet: Vector3, turn: Quaternion): void {
    const w = ease(this.prone);
    turn.setFromAxisAngle(UP, -this.heading);
    feet.copy(this.pos);
    if (w <= 0) {
      feet.y -= this.drop;
      return;
    }
    turn.multiply(ikQ.setFromEuler(ikEuler.set((Math.atan(this.slopeF) - Math.PI / 2) * w, 0, 0, 'XYZ')));
    gripL.set(0, 0, 1.25 * w).applyAxisAngle(UP, -this.heading);
    feet.add(gripL);
    feet.y += 0.2 * w - this.slopeF * 1.25 * w - this.crouch * SQUAT_DROP * (1 - w);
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
    o.matrix.multiplyMatrices(this.frames[P.rifle]!, this.gunOffset);
    // Long stocks would reach back through the face and chest: slide the gun forward so every butt ends where the carbine's does.
    // Bulkier outfits (the lab coat, winter kit) sit further forward, so the butt stops at their chest.
    const ref = this.outfit === 'scientist' ? BUTT_REF - 0.13 : this.sculpted ? BUTT_REF : BUTT_REF - 0.06;
    const over = buttOf(o) - ref;
    this.shoved = Math.max(0, over);
    if (over > 0) o.matrix.multiply(shove.makeTranslation(0, 0, -over));
    if (this.sculpted) o.matrix.premultiply(this.grown);
    o.matrixWorldNeedsUpdate = true;
  }

  private hidden(part: number): boolean {
    // In first person the whole body is left out: the bulky kit would otherwise fill the view when you look down.
    return this.hideHead || (this.hideArms && ARM_PARTS.has(part));
  }

  draw(r: PartRenderer): void {
    if (this.sculpted) {
      if (!this.hideHead && !this.hideArms) r.pushBody(this.figure.body!, this.frames, this.hands, this);
      return;
    }
    this.frames.forEach((f, i) => {
      if (i === P.rifle || this.hidden(i)) return;
      r.pushBands(partMatrix(i, f, m, this.figure.bulk[i]), this.paint[i]!, this.figure.shapes?.[i]);
    });
    for (const e of this.figure.extras) {
      if (this.hidden(e.part)) continue;
      r.pushShape(e.shape, box.multiplyMatrices(this.frames[e.part]!, extraMatrix(e, m)), e.colour);
    }
  }
}
