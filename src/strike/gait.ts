import { Euler, Quaternion, Vector3 } from 'three';
import { P, type Angles } from './humanoid';

/*
 * How people on foot move. The motion is a real person's: one stride of a walk
 * (subject 35, take 1) and one of a run (subject 9, take 1) from the Carnegie
 * Mellon motion capture database (mocap.cs.cmu.edu, free for any use), averaged
 * over both sides. A foot on the ground is put down where it lands and goes back
 * exactly as fast as the body goes forward, whatever the speed, so it never slides.
 *
 * A stride runs 0..1 from the left foot landing; the right is half a stride behind.
 * Heights are in leg lengths, turns in radians.
 */

interface Motion {
  /** Foot down: ankle height and how the sole is tipped (toe down is minus), landing to push-off. */
  stance: { up: readonly number[]; pitch: readonly number[] };
  /** Foot in the air: how far it's got from push-off (0) to landing (1), its height and tip. */
  swing: { fore: readonly number[]; up: readonly number[]; pitch: readonly number[] };
  /** Hips above the ankle's lowest. */
  hip: readonly number[];
  hipYaw: readonly number[];
  hipRoll: readonly number[];
  chestYaw: readonly number[];
  chestRoll: readonly number[];
  lean: readonly number[];
  /** The left arm (the right's is half a stride on, mirrored): shoulder, then elbow. */
  armX: readonly number[];
  armY: readonly number[];
  armZ: readonly number[];
  elbow: readonly number[];
}
const WALK: Motion = {
  stance: { up: [0.005, 0.002, 0.004, 0.007, 0.009, 0.011, 0.015, 0.036, 0.09], pitch: [0.306, 0.086, 0.023, -0.001, -0.018, -0.029, -0.057, -0.161, -0.493] },
  swing: {
    fore: [0, -0.003, 0.043, 0.111, 0.201, 0.313, 0.445, 0.586, 0.742, 0.899, 1.011, 1.039, 1.],
    up: [0.09, 0.131, 0.169, 0.195, 0.199, 0.176, 0.135, 0.089, 0.05, 0.025, 0.016, 0.011, 0.005],
    pitch: [-0.493, -0.86, -1.195, -1.215, -1.044, -0.787, -0.523, -0.313, -0.117, 0.11, 0.374, 0.423, 0.306],
  },
  hip: [0.945, 0.948, 0.959, 0.969, 0.974, 0.966, 0.96, 0.954, 0.945, 0.948, 0.959, 0.969, 0.974, 0.966, 0.96, 0.954],
  hipYaw: [-0.04, -0.032, -0.027, -0.016, -0.007, 0.008, 0.02, 0.034, 0.04, 0.032, 0.027, 0.016, 0.007, -0.008, -0.02, -0.034],
  hipRoll: [-0.084, -0.046, -0.002, 0.045, 0.051, 0.069, 0.078, 0.09, 0.084, 0.046, 0.002, -0.045, -0.051, -0.069, -0.078, -0.09],
  chestYaw: [0.068, 0.076, 0.069, 0.035, 0, -0.031, -0.051, -0.062, -0.068, -0.076, -0.069, -0.035, 0, 0.031, 0.051, 0.062],
  chestRoll: [-0.026, -0.027, -0.024, -0.014, -0.003, 0.012, 0.02, 0.024, 0.026, 0.027, 0.024, 0.014, 0.003, -0.012, -0.02, -0.024],
  lean: [0.094, 0.074, 0.065, 0.061, 0.06, 0.066, 0.08, 0.088, 0.094, 0.074, 0.065, 0.061, 0.06, 0.066, 0.08, 0.088],
  armX: [-0.061, -0.062, -0.049, -0.012, 0.03, 0.069, 0.117, 0.156, 0.179, 0.151, 0.107, 0.074, 0.027, -0.019, -0.043, -0.063],
  armY: [0.245, 0.303, 0.313, 0.258, 0.214, 0.141, 0.106, 0.109, 0.133, 0.199, 0.241, 0.233, 0.231, 0.215, 0.209, 0.213],
  armZ: [0.007, 0.01, 0.001, -0.03, -0.066, -0.109, -0.144, -0.159, -0.157, -0.133, -0.1, -0.072, -0.045, -0.026, -0.01, 0],
  elbow: [0.43, 0.383, 0.386, 0.391, 0.441, 0.497, 0.543, 0.561, 0.555, 0.529, 0.506, 0.476, 0.472, 0.484, 0.489, 0.471],
};
const RUN: Motion = {
  stance: { up: [0.036, 0.009, 0.001, 0.001, 0.007, 0.023, 0.05, 0.082, 0.115], pitch: [0.014, -0.006, 0.001, -0.024, -0.078, -0.171, -0.298, -0.488, -0.711] },
  swing: {
    fore: [0, -0.158, -0.289, -0.345, -0.28, -0.12, 0.105, 0.276, 0.453, 0.69, 0.941, 1.073, 1.],
    up: [0.115, 0.181, 0.27, 0.37, 0.456, 0.504, 0.475, 0.403, 0.3, 0.191, 0.116, 0.08, 0.036],
    pitch: [-0.711, -1.123, -1.337, -1.62, -1.919, -2.054, -1.955, -1.543, -1.065, -0.593, -0.201, 0.071, 0.014],
  },
  hip: [0.983, 0.946, 0.927, 0.939, 0.972, 1.002, 1.019, 1.012, 0.983, 0.946, 0.927, 0.939, 0.972, 1.002, 1.019, 1.012],
  hipYaw: [0.059, 0.069, 0.045, 0.038, 0.074, 0.022, -0.011, -0.04, -0.059, -0.069, -0.045, -0.038, -0.074, -0.022, 0.011, 0.04],
  hipRoll: [-0.059, -0.018, 0.061, 0.063, 0.075, 0.06, 0.076, 0.098, 0.059, 0.018, -0.061, -0.063, -0.075, -0.06, -0.076, -0.098],
  chestYaw: [0.153, 0.125, 0.094, 0.007, -0.086, -0.133, -0.161, -0.162, -0.153, -0.125, -0.094, -0.007, 0.086, 0.133, 0.161, 0.162],
  chestRoll: [-0.029, -0.036, -0.044, -0.05, -0.032, -0.013, 0.005, 0.015, 0.029, 0.036, 0.044, 0.05, 0.032, 0.013, -0.005, -0.015],
  lean: [0.178, 0.195, 0.232, 0.243, 0.229, 0.208, 0.199, 0.188, 0.178, 0.195, 0.232, 0.243, 0.229, 0.208, 0.199, 0.188],
  armX: [-0.498, -0.316, -0.059, 0.11, 0.155, 0.133, 0.063, -0.038, -0.148, -0.215, -0.28, -0.367, -0.457, -0.545, -0.598, -0.584],
  armY: [-0.055, -0.123, -0.2, -0.19, -0.196, -0.257, -0.315, -0.341, -0.296, -0.22, -0.108, -0.087, -0.088, -0.041, -0.011, -0.013],
  armZ: [-0.095, -0.114, -0.13, -0.12, -0.135, -0.176, -0.218, -0.238, -0.231, -0.21, -0.158, -0.152, -0.169, -0.141, -0.111, -0.084],
  elbow: [1.719, 1.76, 1.786, 1.86, 1.963, 2.037, 2.072, 2.024, 1.899, 1.734, 1.599, 1.575, 1.611, 1.646, 1.686, 1.709],
};

/**
 * Flat out, a foot in the air goes further than the captured (steady) run: the
 * heel whips up behind, the knee drives up level with the hip as the other foot
 * pushes off, then the shin swings through and claws back down to land.
 */
const SPRINT: Motion['swing'] = {
  fore: [0, -0.133, -0.133, 0.089, 0.406, 0.756, 1.073, 1.295, 1.359, 1.232, 1],
  up: [0.115, 0.284, 0.473, 0.592, 0.615, 0.544, 0.438, 0.331, 0.213, 0.1, 0.036],
  pitch: [-0.711, -1.2, -1.65, -1.85, -1.7, -1.2, -0.6, -0.15, 0.1, 0.12, 0.014],
};

/** Hip to knee, knee to ankle, and the ankle's height with the sole flat (m). */
const THIGH = 0.44;
const SHIN = 0.405;
const LEG = THIGH + SHIN;
export const ANKLE = 0.065;
/** The hips' joints: how far out, and their height standing. */
const HIP_OUT = 0.1;
const HIP_UP = 0.91;

/** At each speed (m/s): how long a stride takes (s), how much of it a foot is down for, and how far ahead of the hip it lands (share of its ground travel). */
const PACE: readonly (readonly [number, number, number, number])[] = [
  [0, 1.4, 0.64, 0.5],
  [0.7, 1.2, 0.58, 0.47],
  [1.4, 0.97, 0.53, 0.46],
  [2.4, 0.71, 0.41, 0.44],
  [3.6, 0.68, 0.3, 0.38],
  [5, 0.65, 0.23, 0.35],
  [6.8, 0.59, 0.185, 0.36],
  [9, 0.5, 0.165, 0.33],
];

function pace(v: number, k: 1 | 2 | 3): number {
  let i = 1;
  while (i < PACE.length - 1 && PACE[i]![0] < v) i++;
  const a = PACE[i - 1]!;
  const b = PACE[i]!;
  return a[k] + (b[k] - a[k]) * clamp((v - a[0]) / (b[0] - a[0]), 0, 1);
}

/** Going sideways the steps are shorter and quicker: this share of the time, at a full sidestep. */
const beat = (way: number): number => 1 - 0.3 * Math.sin(way) ** 2;
/** Strides a second at `v` m/s, going `way` (rad) from where he's facing. */
export const cadence = (v: number, way = 0): number => 1 / (pace(v, 1) * beat(way));

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** A closed loop of samples at `u` (0..1), curved between them. */
function loop(x: readonly number[], u: number): number {
  const n = x.length;
  const f = (u - Math.floor(u)) * n;
  const i = Math.floor(f);
  return curve(x[(i + n - 1) % n]!, x[i % n]!, x[(i + 1) % n]!, x[(i + 2) % n]!, f - i);
}
/** Samples end to end at `u` (0..1). */
function along(x: readonly number[], u: number): number {
  const f = clamp(u, 0, 1) * (x.length - 1);
  const i = Math.min(x.length - 2, Math.floor(f));
  return curve(x[Math.max(0, i - 1)]!, x[i]!, x[i + 1]!, x[Math.min(x.length - 1, i + 2)]!, f - i);
}
const curve = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

/** What a body's doing, for `gait`. */
export interface Moving {
  /** Where it is in its stride (rad: 2π a stride). */
  phase: number;
  /** Over the ground (m/s), and which way (rad from the way it faces, + = right). */
  speed: number;
  way: number;
  /** How much it's moving at all, 0 (stood still) .. 1. */
  moving: number;
  /** Hips lowered (m): crouched, or taking a landing. */
  low: number;
  /** Turning on the spot, 0..1: feet picked up and put down. */
  shuffle: number;
  /** Speeding up or slowing (m/s², eased) and banking into a turn (rad): the body leans with it. */
  push: number;
  bank: number;
  /** The ground's slope ahead and to the right (rise over run). */
  slopeF: number;
  slopeR: number;
  /** Both hands on a gun, 0..1: the shoulders turn less, as one with it. */
  carry?: number;
  /** Drawn this much bigger than its joints. */
  size: number;
}

/** What `gait` worked out besides the angles. */
export interface Footing {
  /** How far the hips are below standing (m, negative above). */
  drop: number;
  /** How each foot is tipped (rad, toe down is minus), left and right. */
  toes: [number, number];
}

const qp = new Quaternion();
const qi = new Quaternion();
const ql = new Quaternion();
const qs = new Quaternion();
const e = new Euler();
const hip = new Vector3();
const to = new Vector3();
const bent = new Vector3();
const knee = new Vector3();
const pole = new Vector3();
const cross = new Vector3();

/** Set leg `upper`/`lower` so its ankle is at `to` from the hip (body frame), the knee towards `pole`; the hips turned by `qp`. */
function leg(a: Angles, upper: number, lower: number): void {
  const d = clamp(to.length(), 0.25, LEG - 0.002);
  const bend = Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
  bent.set(0, -THIGH - SHIN * Math.cos(bend), SHIN * Math.sin(bend)).normalize();
  to.normalize();
  ql.setFromUnitVectors(bent, to);
  knee.set(0, -1, 0).applyQuaternion(ql);
  knee.addScaledVector(to, -knee.dot(to));
  pole.addScaledVector(to, -pole.dot(to));
  if (knee.lengthSq() > 1e-8 && pole.lengthSq() > 1e-8) ql.premultiply(qs.setFromAxisAngle(to, Math.atan2(cross.crossVectors(knee, pole).dot(to), knee.dot(pole))));
  e.setFromQuaternion(ql.premultiply(qi.copy(qp).invert()), 'XYZ');
  a[upper * 3] = e.x;
  a[upper * 3 + 1] = e.y;
  a[upper * 3 + 2] = e.z;
  a[lower * 3] = -bend;
  a[lower * 3 + 1] = 0;
  a[lower * 3 + 2] = 0;
}

/** Standing: each foot from under its hip (m): out, ahead. */
const STAND = [
  [-0.03, 0.05],
  [0.045, -0.05],
] as const;

/**
 * Fill `a` with the whole body on the move (or stood still, or anything
 * between): legs, hips, chest, arms swinging, head steady.
 */
export function gait(a: Angles, g: Moving, out: Footing): void {
  const u0 = g.phase / (Math.PI * 2);
  const v = g.speed;
  const m = g.moving;
  const run = smooth(1.7, 3.6, v);
  const sprint = smooth(4.2, 6.8, v);
  // Going backwards the same steps run the other way about.
  const back = Math.abs(g.way) > 1.75;
  const way = back ? g.way - Math.sign(g.way) * Math.PI : g.way;
  const u = back ? -u0 : u0;
  const mix = (k: 'hip' | 'hipYaw' | 'hipRoll' | 'chestYaw' | 'chestRoll' | 'lean' | 'armX' | 'armY' | 'armZ' | 'elbow', t: number) => {
    const w = run < 1 ? loop(WALK[k], t) : 0;
    return run > 0 ? w + (loop(RUN[k], t) - w) * run : w;
  };
  const cw = Math.cos(way);
  const sw = Math.sin(way);
  // Slow, everything's smaller.
  const big = m * (0.45 + 0.55 * smooth(0, 1.3, v));

  // Hips turn part of the way towards a sidestep.
  const side = clamp(way, -0.9, 0.9) * 0.5 * m;
  const bob = (mix('hip', u) - (0.957 + 0.013 * run)) * LEG * (1 - 0.25 * run + 0.1 * sprint);
  const sit = m * (0.018 + 0.022 * run) + g.low;
  const hy = HIP_UP + bob * big - sit;
  const py = mix('hipYaw', u) * big - side;
  const pr = -mix('hipRoll', u) * big * 0.8 - g.bank * 0.5;
  // Running, he leans into it from the hips down, not just with his chest.
  const px = -(0.03 + 0.07 * run + 0.1 * sprint) * m * (back ? -0.4 : cw) - clamp(g.push * 0.008, -0.07, 0.07);
  a[P.pelvis * 3] = px;
  a[P.pelvis * 3 + 1] = py;
  a[P.pelvis * 3 + 2] = pr;
  qp.setFromEuler(e.set(px, py, pr, 'XYZ'));
  out.drop = HIP_UP - hy;

  const T = pace(v, 1) * beat(way);
  const duty = pace(v, 2);
  const travel = (v * T * duty) / g.size;
  const ahead = pace(v, 3);
  const lead = travel * (ahead + (0.5 - ahead) * sw * sw);
  for (let i = 0; i < 2; i++) {
    const t = u + i * 0.5;
    const p = t - Math.floor(t);
    let fore: number;
    let up: number;
    let tip: number;
    if (p < duty) {
      // The heel stays down until he's over it, then he pushes off.
      const k = p / duty;
      const h = k ** (1 + 0.45 * run);
      fore = lead - travel * k;
      const w = along(WALK.stance.up, k);
      up = w + (along(RUN.stance.up, h) - w) * run;
      const wt = along(WALK.stance.pitch, k);
      tip = wt + (along(RUN.stance.pitch, h) + 0.1 * Math.max(0, 1 - k * 4) - wt) * run;
    } else {
      const k = (p - duty) / (1 - duty);
      const w = along(WALK.swing.fore, k);
      // (The heel comes up under him rather than trailing out behind.)
      const r = along(RUN.swing.fore, k);
      let f = w + ((r < 0 ? r * 0.45 : r) - w) * run;
      f += (along(SPRINT.fore, k) - f) * sprint;
      fore = lead - travel * (1 - f);
      const wu = along(WALK.swing.up, k);
      up = wu + (along(RUN.swing.up, k) * 0.86 - wu) * run;
      up += (along(SPRINT.up, k) - up) * sprint;
      const wt = along(WALK.swing.pitch, k);
      tip = wt + (along(RUN.swing.pitch, k) - wt) * run;
      tip += (along(SPRINT.pitch, k) - tip) * sprint;
    }
    // Low down there's less room to lift them.
    up *= big * LEG * (1 - 0.45 * smooth(0.1, 0.35, g.low));
    // Turning on the spot: one foot, then the other.
    const step = Math.max(0, Math.sin((p - 0.5) * Math.PI * 2)) * g.shuffle * (1 - m);
    up += step * 0.07;
    const sd = STAND[i]!;
    const outward = i ? 1 : -1;
    // Feet land closer to the middle the faster you go.
    const narrow = -outward * (0.02 + 0.025 * run) * m;
    const sx = sd[0] * (1 - m) + (g.low > 0.1 ? outward * 0.04 * m : 0);
    const x = outward * HIP_OUT + sx + narrow * Math.abs(cw) + sw * fore * m;
    const f = sd[1] * (1 - m) + cw * fore * m;
    // The foot's place on sloping ground, from under the middle of you.
    const ground = clamp(f * g.slopeF + x * g.slopeR, -0.22, 0.22);
    hip.set(outward * HIP_OUT, 0, 0).applyQuaternion(qp);
    to.set(x - hip.x, ANKLE + up + ground - (hy + hip.y), -f - hip.z);
    pole.set(outward * (0.12 + 0.25 * smooth(0.1, 0.4, g.low)) - Math.sin(side) * 0.6, 0.1, -1);
    leg(a, i ? P.legUR : P.legUL, i ? P.legLR : P.legLL);
    out.toes[i] = tip * m * (back ? 0.4 : 1) * (1 - 0.35 * Math.abs(sw)) + Math.atan(g.slopeF) - step * 0.3;
  }

  // The chest turns against the hips; the head stays level, looking where you're going.
  const lean = -(mix('lean', u) - 0.07 * (1 - run)) * m * (1 + 1.1 * sprint) * (back ? -0.3 : cw) - clamp(g.push * 0.018, -0.16, 0.16);
  const loose = 1 - 0.4 * (g.carry ?? 0);
  const ty = mix('chestYaw', u) * big * (1 + 0.35 * sprint) * loose - side * 0.15;
  const tr = -mix('chestRoll', u) * big * (1 + 0.6 * sprint) * loose - g.bank;
  a[P.torso * 3] = lean - px * 0.35;
  a[P.torso * 3 + 1] = ty - py;
  a[P.torso * 3 + 2] = tr - pr;
  a[P.head * 3] = -(lean + px * 0.65) * 0.85;
  a[P.head * 3 + 1] = -ty * 0.9;
  a[P.head * 3 + 2] = -tr * 0.8;

  // Arms swing against the legs, bigger and squarer at a sprint.
  for (let i = 0; i < 2; i++) {
    const t = u + i * 0.5;
    const s = i ? -1 : 1;
    const x = mix('armX', t);
    const mid = 0.055 - 0.275 * run;
    const ax = mid + 0.12 * run + (x - mid) * (0.8 + 0.2 * run + 0.65 * sprint);
    const el = mix('elbow', t);
    const upper = i ? P.armUR : P.armUL;
    const lower = i ? P.armLR : P.armLL;
    a[upper * 3] = 0.05 + (ax - 0.05) * big;
    a[upper * 3 + 1] = s * mix('armY', t) * big * 0.7;
    a[upper * 3 + 2] = s * (-0.1 + (mix('armZ', t) * 0.6 - 0.1 + 0.1) * big);
    // Opening out behind, closing in front.
    a[lower * 3] = 0.22 + (el - 0.35 * sprint + sprint * 0.55 * (x - mid) - 0.22) * big;
    a[lower * 3 + 1] = 0;
    a[lower * 3 + 2] = 0;
  }
}
