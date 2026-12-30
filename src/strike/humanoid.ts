import { Euler, Matrix4, Vector3 } from 'three';

/*
 * A low-poly soldier as a chain of boxes. Each part has a pivot (its joint)
 * given in its parent's frame, and a box centred `center` from that pivot.
 * Living soldiers are posed by setting joint angles (forward kinematics);
 * on death the same parts become a Rapier ragdoll (ragdoll.ts).
 *
 * Soldier frame: origin between the feet, +Y up, facing −Z.
 */

export type PartColour = 'uniform' | 'vest' | 'skin' | 'helmet' | 'boot' | 'rifle';
/**
 * How a part attaches when it becomes a ragdoll:
 *   ball   free rotation (hips, shoulders, neck, waist)
 *   hinge  one axis with limits (knees, elbows)
 *   loose  no joint: falls free (helmet, rifle)
 */
export type JointKind = 'root' | 'ball' | 'hinge' | 'loose';

export interface PartDef {
  parent: number;
  pivot: [number, number, number];
  center: [number, number, number];
  size: [number, number, number];
  colour: PartColour;
  joint: JointKind;
  /** Hinge limits (rad) about the part's X axis. */
  limits?: [number, number];
  /** May detach in a very close blast. */
  limb?: boolean;
}

/** Hip height above the feet (m). */
export const HIP = 0.95;
/** How far the hips come down when kneeling (the caller lowers the root by this). */
export const KNEEL_DROP = 0.47;

export const P = {
  pelvis: 0, torso: 1, head: 2, helmet: 3,
  armUL: 4, armLL: 5, armUR: 6, armLR: 7,
  legUL: 8, legLL: 9, legUR: 10, legLR: 11, rifle: 12,
} as const;

/**
 * Positive X rotation swings a hanging limb forward (towards −Z).
 * Knees only bend backwards (negative), elbows only forwards (positive).
 */
export const PARTS: PartDef[] = [
  { parent: -1, pivot: [0, HIP, 0], center: [0, 0.02, 0], size: [0.34, 0.2, 0.21], colour: 'uniform', joint: 'root' },
  { parent: P.pelvis, pivot: [0, 0.1, 0], center: [0, 0.27, 0], size: [0.42, 0.52, 0.27], colour: 'vest', joint: 'ball' },
  { parent: P.torso, pivot: [0, 0.56, 0], center: [0, 0.13, -0.01], size: [0.2, 0.25, 0.23], colour: 'skin', joint: 'ball' },
  { parent: P.head, pivot: [0, 0, 0], center: [0, 0.26, 0.01], size: [0.27, 0.13, 0.29], colour: 'helmet', joint: 'loose' },
  { parent: P.torso, pivot: [-0.27, 0.5, 0], center: [0, -0.15, 0], size: [0.11, 0.31, 0.11], colour: 'uniform', joint: 'ball', limb: true },
  { parent: P.armUL, pivot: [0, -0.31, 0], center: [0, -0.15, 0], size: [0.1, 0.3, 0.1], colour: 'uniform', joint: 'hinge', limits: [0, 2.4] },
  { parent: P.torso, pivot: [0.27, 0.5, 0], center: [0, -0.15, 0], size: [0.11, 0.31, 0.11], colour: 'uniform', joint: 'ball', limb: true },
  { parent: P.armUR, pivot: [0, -0.31, 0], center: [0, -0.15, 0], size: [0.1, 0.3, 0.1], colour: 'uniform', joint: 'hinge', limits: [0, 2.4] },
  { parent: P.pelvis, pivot: [-0.1, -0.04, 0], center: [0, -0.22, 0], size: [0.15, 0.44, 0.16], colour: 'uniform', joint: 'ball', limb: true },
  { parent: P.legUL, pivot: [0, -0.44, 0], center: [0, -0.23, 0], size: [0.13, 0.46, 0.14], colour: 'boot', joint: 'hinge', limits: [-2.4, 0] },
  { parent: P.pelvis, pivot: [0.1, -0.04, 0], center: [0, -0.22, 0], size: [0.15, 0.44, 0.16], colour: 'uniform', joint: 'ball', limb: true },
  { parent: P.legUR, pivot: [0, -0.44, 0], center: [0, -0.23, 0], size: [0.13, 0.46, 0.14], colour: 'boot', joint: 'hinge', limits: [-2.4, 0] },
  { parent: P.torso, pivot: [0.1, 0.28, -0.24], center: [0, 0, -0.12], size: [0.06, 0.1, 0.8], colour: 'rifle', joint: 'loose' },
];

/**
 * stand, walk  soldier with rifle at the ready
 * run          the same at a run, leaning into it
 * kneel        down on the right knee behind cover, hunched over the rifle
 *              (the caller lowers the root by KNEEL_DROP)
 * aim          rifle up at the shoulder, pointed `elevation` above level
 * sit          riding in a vehicle, armed
 * drive        sitting at a wheel, unarmed (civilian drivers)
 * cycle        on a bicycle: leaning forward, hands on the bars, pedalling
 * idle, stroll unarmed, arms at the sides (swinging when walking)
 * smoke        unarmed, cigarette hand coming up to the mouth now and then
 * smokeDrink   cigarette in the right hand, cup in the left, taking turns
 */
export type PoseKind = 'stand' | 'walk' | 'run' | 'flee' | 'swagger' | 'kneel' | 'aim' | 'sit' | 'drive' | 'ride' | 'pillion' | 'cycle' | 'idle' | 'stroll' | 'carry' | 'phone' | 'smoke' | 'smokeDrink' | 'chat' | 'lean' | 'call' | 'surrender' | 'cower' | 'jog';

/**
 * How far each hand is raised to the mouth (0 = resting, 1 = at the mouth)
 * in the smokeDrink pose: a drag on the cigarette, then a sip, in turn.
 */
export function smokeDrinkLift(phase: number): { drag: number; sip: number } {
  return { drag: Math.max(0, Math.sin(phase)) ** 2, sip: Math.max(0, Math.sin(phase + Math.PI)) ** 2 };
}

/** Parts drawn in horizontal stripes when a person wears a striped jumper. */
export const JUMPER_PARTS: ReadonlySet<number> = new Set([P.torso, P.armUL, P.armLL, P.armUR, P.armLR]);

/** Joint angles (rad, XYZ Euler) for every part, three numbers per part. */
export type Angles = Float32Array;
export const newAngles = (): Angles => new Float32Array(PARTS.length * 3);

const set = (a: Angles, part: number, x: number, y = 0, z = 0) => a.set([x, y, z], part * 3);

/**
 * Fill `a` with a pose. `phase` drives the walk cycle or the smoking rhythm
 * (rad); `look` turns the head (rad) so people glance around; `elevation`
 * is how far up an aimed rifle points (rad).
 */
export function pose(a: Angles, kind: PoseKind, phase: number, look: number, elevation = 0): void {
  a.fill(0);
  set(a, P.head, 0, look);
  if (kind === 'aim') {
    // Lean back for high targets; rifle into the shoulder, both arms up to it, head down on the sights.
    const up = Math.max(-0.3, Math.min(1.3, elevation));
    set(a, P.torso, -0.35 * Math.max(0, up));
    set(a, P.armUL, 1.25 + up * 0.6, 0, 0.35);
    set(a, P.armLL, 0.5);
    set(a, P.armUR, 0.95 + up * 0.6, 0, -0.15);
    set(a, P.armLR, 1.25);
    set(a, P.rifle, up * 0.65 + 0.05, 0.1);
    set(a, P.head, -0.15 - up * 0.3, 0);
    return;
  }
  const armed = kind === 'stand' || kind === 'walk' || kind === 'run' || kind === 'kneel' || kind === 'sit';
  if (armed) {
    // Rifle held across the chest at the ready: both arms forward and bent.
    set(a, P.armUL, 0.55, 0, 0.25);
    set(a, P.armLL, 1.1);
    set(a, P.armUR, 0.35, 0, -0.1);
    set(a, P.armLR, 1.3);
    set(a, P.rifle, 0.25, 0.35);
  } else {
    // Arms hanging relaxed, slightly away from the body (positive Z swings the left arm out, negative the right).
    set(a, P.armUL, 0.05, 0, 0.1);
    set(a, P.armUR, 0.05, 0, -0.1);
    set(a, P.armLL, 0.2);
    set(a, P.armLR, 0.2);
  }
  if (kind === 'kneel') {
    // Left foot planted forward, right knee on the ground, shin back along it.
    set(a, P.legUL, 1.45, 0, 0.12);
    set(a, P.legLL, -1.45);
    set(a, P.legUR, 0.2, 0, -0.08);
    set(a, P.legLR, -1.75);
    set(a, P.torso, -0.45);
    set(a, P.head, 0.25, look * 0.5);
    return;
  }
  if (kind === 'run') {
    const s = Math.sin(phase);
    set(a, P.legUL, 0.8 * s);
    set(a, P.legUR, -0.8 * s);
    set(a, P.legLL, -1.2 * Math.max(0, -Math.cos(phase)));
    set(a, P.legLR, -1.2 * Math.max(0, Math.cos(phase)));
    set(a, P.torso, -0.28);
    set(a, P.head, 0.2, 0);
    return;
  }
  if (kind === 'flee') {
    // Unarmed and running away: long strides, leaning forward, arms bent and pumping against the legs.
    const s = Math.sin(phase);
    set(a, P.legUL, 0.75 * s);
    set(a, P.legUR, -0.75 * s);
    set(a, P.legLL, -1.3 * Math.max(0, -Math.cos(phase)));
    set(a, P.legLR, -1.3 * Math.max(0, Math.cos(phase)));
    set(a, P.armUL, -0.7 * s, 0, 0.12);
    set(a, P.armUR, 0.7 * s, 0, -0.12);
    set(a, P.armLL, 1.35);
    set(a, P.armLR, 1.35);
    set(a, P.torso, -0.22, 0.12 * s);
    set(a, P.head, 0.05, look * 0.4);
    return;
  }
  if (kind === 'swagger') {
    // Strolling with a sword in the left hand, blade down and a little ahead, and a cigarette in the
    // right that comes up to the mouth now and then (`elevation` carries the smoking rhythm here).
    const s = Math.sin(phase);
    set(a, P.legUL, 0.42 * s);
    set(a, P.legUR, -0.42 * s);
    set(a, P.legLL, -0.65 * Math.max(0, -Math.cos(phase)));
    set(a, P.legLR, -0.65 * Math.max(0, Math.cos(phase)));
    set(a, P.torso, -0.04, 0.06 * s);
    set(a, P.armUL, 0.2 - 0.12 * s, 0, 0.14);
    set(a, P.armLL, 0.35);
    const drag = Math.max(0, Math.sin(elevation)) ** 2;
    set(a, P.armUR, 0.2 + 0.5 * drag + 0.1 * s * (1 - drag), 0, 0.25 * drag);
    set(a, P.armLR, 0.5 + 1.8 * drag);
    set(a, P.head, -0.1 * drag, look * 0.4);
    return;
  }
  if (kind === 'walk' || kind === 'stroll') {
    const s = Math.sin(phase);
    set(a, P.legUL, 0.45 * s);
    set(a, P.legUR, -0.45 * s);
    set(a, P.legLL, -0.7 * Math.max(0, -Math.cos(phase)));
    set(a, P.legLR, -0.7 * Math.max(0, Math.cos(phase)));
    set(a, P.torso, -0.06);
    if (kind === 'stroll') {
      set(a, P.armUL, -0.4 * s, 0, 0.08);
      set(a, P.armUR, 0.4 * s, 0, -0.08);
    }
  }
  if (kind === 'phone') {
    // Walking while looking at a phone: right forearm up in front, head down, left arm swinging.
    const s = Math.sin(phase);
    set(a, P.legUL, 0.4 * s);
    set(a, P.legUR, -0.4 * s);
    set(a, P.legLL, -0.6 * Math.max(0, -Math.cos(phase)));
    set(a, P.legLR, -0.6 * Math.max(0, Math.cos(phase)));
    set(a, P.armUL, -0.3 * s, 0, 0.08);
    set(a, P.armLL, 0.25);
    set(a, P.armUR, 0.35, 0.8, 0.12);
    set(a, P.armLR, 1.55);
    set(a, P.head, -0.5, look * 0.15);
    return;
  }
  if (kind === 'jog') {
    // Out for a run: an easy stride, forearms up, a slight lean.
    const s = Math.sin(phase);
    set(a, P.legUL, 0.55 * s);
    set(a, P.legUR, -0.55 * s);
    set(a, P.legLL, -1.0 * Math.max(0, -Math.cos(phase)));
    set(a, P.legLR, -1.0 * Math.max(0, Math.cos(phase)));
    set(a, P.armUL, -0.5 * s, 0, 0.1);
    set(a, P.armUR, 0.5 * s, 0, -0.1);
    set(a, P.armLL, 1.4);
    set(a, P.armLR, 1.4);
    set(a, P.torso, -0.1, 0.06 * s);
    set(a, P.head, 0.05, look * 0.2);
    return;
  }
  if (kind === 'cower') {
    // Down on both knees, bent over, hands on the back of their head.
    const s = Math.sin(phase * 3 + look * 9) * 0.03;
    set(a, P.legUL, 0.3, 0, 0.1);
    set(a, P.legLL, -1.85);
    set(a, P.legUR, 0.3, 0, -0.1);
    set(a, P.legLR, -1.85);
    set(a, P.torso, -0.75 + s);
    set(a, P.armUL, 2.7, 0, 0.5);
    set(a, P.armLL, 2.1);
    set(a, P.armUR, 2.7, 0, -0.5);
    set(a, P.armLR, 2.1);
    set(a, P.head, -0.45 + s, look * 0.2);
    return;
  }
  if (kind === 'surrender') {
    // Hands up: both arms raised high, palms out, head back a little.
    set(a, P.armUL, 2.75, 0, 0.35);
    set(a, P.armLL, 0.5);
    set(a, P.armUR, 2.75, 0, -0.35);
    set(a, P.armLR, 0.5);
    set(a, P.head, 0.12, 0);
    return;
  }
  if (kind === 'chat') {
    // Talking with their hands: forearms come up and wave about, head nodding along.
    const g = Math.max(0, Math.sin(phase * 1.3));
    set(a, P.armUR, 0.3 + 0.35 * g, 0, -0.15);
    set(a, P.armLR, 1.1 + 0.45 * Math.sin(phase * 2.1));
    set(a, P.armUL, 0.2, 0, 0.12);
    set(a, P.armLL, 0.9 + 0.35 * Math.sin(phase * 0.9 + 1));
    set(a, P.head, -0.08 * Math.sin(phase * 2), look * 0.4);
    return;
  }
  if (kind === 'lean') {
    // Arms folded across the chest, weight on one leg.
    set(a, P.armUL, 0.5, 0, -0.45);
    set(a, P.armLL, 1.8);
    set(a, P.armUR, 0.5, 0, 0.45);
    set(a, P.armLR, 1.8);
    set(a, P.legUR, 0.08, 0, 0.12);
    set(a, P.torso, -0.06);
    return;
  }
  if (kind === 'call') {
    // On a phone call: right hand up at the ear, left hand in a pocket, pacing the head about.
    set(a, P.armUR, 0.5, 0, -0.6);
    set(a, P.armLR, 2.4);
    set(a, P.armUL, 0.1, 0, 0.05);
    set(a, P.armLL, 0.4);
    set(a, P.head, 0.05, look * 0.6, -0.15);
    return;
  }
  if (kind === 'carry') {
    // Walking with a small dog held against the chest: both forearms up and across in front.
    const s = Math.sin(phase);
    set(a, P.legUL, 0.4 * s);
    set(a, P.legUR, -0.4 * s);
    set(a, P.legLL, -0.6 * Math.max(0, -Math.cos(phase)));
    set(a, P.legLR, -0.6 * Math.max(0, Math.cos(phase)));
    set(a, P.armUL, 0.45, 0, -0.15);
    set(a, P.armLL, 1.45, 0.45);
    set(a, P.armUR, 0.45, 0, 0.15);
    set(a, P.armLR, 1.45, -0.45);
    set(a, P.head, -0.2, look * 0.5);
  } else if (kind === 'smokeDrink') {
    // Both forearms forward, cup held at the waist; each hand comes up to the mouth in turn.
    const { drag, sip } = smokeDrinkLift(phase);
    set(a, P.armUL, 0.35 + 0.35 * sip, 0, -0.25 * sip);
    set(a, P.armLL, 1.2 + 1.1 * sip);
    set(a, P.armUR, 0.35 + 0.35 * drag, 0, 0.25 * drag);
    set(a, P.armLR, 1.2 + 1.1 * drag);
    set(a, P.head, -0.1 * drag - 0.18 * sip, look * 0.3);
  } else if (kind === 'smoke') {
    // Left arm folded across the waist; right hand drifts up to the mouth for a drag, then back down.
    const drag = Math.max(0, Math.sin(phase)) ** 2;
    set(a, P.armUL, 0.35, 0, -0.35);
    set(a, P.armLL, 1.5);
    set(a, P.armUR, 0.35 + 0.35 * drag, 0, 0.25 * drag);
    set(a, P.armLR, 1.2 + 1.1 * drag);
    set(a, P.head, -0.1 * drag, look);
  } else if (kind === 'cycle') {
    // Pedalling: thighs rise and fall in turn, knees bend most at the top of the stroke.
    const s = Math.sin(phase);
    set(a, P.torso, -0.4);
    set(a, P.legUL, 1.0 + 0.4 * s, 0, -0.05);
    set(a, P.legUR, 1.0 - 0.4 * s, 0, 0.05);
    set(a, P.legLL, -1.1 - 0.5 * s);
    set(a, P.legLR, -1.1 + 0.5 * s);
    set(a, P.armUL, 0.75, 0, 0.12);
    set(a, P.armUR, 0.75, 0, -0.12);
    set(a, P.armLL, 0.25);
    set(a, P.armLR, 0.25);
    set(a, P.head, -0.3, look * 0.4);
  } else if (kind === 'ride' || kind === 'pillion') {
    // Astride a motorbike: knees out round the tank, feet back on the pegs; the rider's arms out to the bars.
    const rider = kind === 'ride';
    set(a, P.torso, rider ? -0.3 : -0.12);
    set(a, P.head, rider ? 0.24 : 0.08, look * 0.5);
    set(a, P.legUL, rider ? 1.02 : 1.2, 0, -0.27);
    set(a, P.legUR, rider ? 1.02 : 1.2, 0, 0.27);
    set(a, P.legLL, rider ? -1.5 : -1.72);
    set(a, P.legLR, rider ? -1.5 : -1.72);
    set(a, P.armUL, rider ? 0.92 : 0.75, 0, rider ? -0.22 : 0.15);
    set(a, P.armUR, rider ? 0.92 : 0.75, 0, rider ? 0.22 : -0.15);
    set(a, P.armLL, rider ? 0.42 : 0.6);
    set(a, P.armLR, rider ? 0.42 : 0.6);
  } else if (kind === 'sit' || kind === 'drive') {
    set(a, P.legUL, 1.5, 0, -0.08);
    set(a, P.legUR, 1.5, 0, 0.08);
    // At a wheel the legs reach forward to the pedals (a car's floor is close under the seat).
    set(a, P.legLL, kind === 'drive' ? -0.35 : -1.45);
    set(a, P.legLR, kind === 'drive' ? -0.35 : -1.45);
    // Hands forward on a wheel or weapon.
    set(a, P.armUL, 0.9, 0, 0.15);
    set(a, P.armUR, 0.9, 0, -0.15);
    set(a, P.armLL, 0.6);
    set(a, P.armLR, 0.6);
  }
}

const euler = new Euler();
const local = new Matrix4();

/**
 * Forward kinematics: world frame of every part's pivot, given the soldier's
 * root matrix (feet position and heading) and joint angles.
 */
export function solve(root: Matrix4, a: Angles, out: Matrix4[]): void {
  for (let i = 0; i < PARTS.length; i++) {
    const p = PARTS[i]!;
    euler.set(a[i * 3] ?? 0, a[i * 3 + 1] ?? 0, a[i * 3 + 2] ?? 0, 'XYZ');
    local.makeRotationFromEuler(euler).setPosition(p.pivot[0], p.pivot[1], p.pivot[2]);
    out[i]!.multiplyMatrices(p.parent < 0 ? root : out[p.parent]!, local);
  }
}

/** `out` = `frame` moved to `at` and scaled by `sx`, `sy`, `sz`: how every box on a body is placed, so done the short way. */
export function placeBox(frame: Matrix4, at: readonly [number, number, number], sx: number, sy: number, sz: number, out: Matrix4): Matrix4 {
  const f = frame.elements;
  const o = out.elements;
  const x = at[0];
  const y = at[1];
  const z = at[2];
  for (let r = 0; r < 3; r++) {
    const a = f[r]!;
    const b = f[r + 4]!;
    const c = f[r + 8]!;
    o[r + 12] = a * x + b * y + c * z + f[r + 12]!;
    o[r] = a * sx;
    o[r + 4] = b * sy;
    o[r + 8] = c * sz;
  }
  o[3] = o[7] = o[11] = 0;
  o[15] = 1;
  return out;
}

/** The drawn box of part `i`: its pivot frame, moved to the box centre and scaled to its size (× `bulk`). */
export function partMatrix(i: number, frame: Matrix4, out: Matrix4, bulk?: Vector3): Matrix4 {
  const { size, center } = PARTS[i]!;
  return bulk ? placeBox(frame, center, size[0] * bulk.x, size[1] * bulk.y, size[2] * bulk.z, out) : placeBox(frame, center, size[0], size[1], size[2], out);
}
