import { Color, Vector3 } from 'three';
import { face, type Extra, type Figure } from './figure';
import { P, PARTS } from './humanoid';
import type { Shape } from './partRenderer';

/**
 * The unlockable player look (Hangar → Player appearance, after beating
 * Zombies): the mad scientist from zombie mode.
 *
 * A long white lab coat that hangs to the knees and swings with the legs
 * (its skirt is split into panels on each thigh, open at the front over grey
 * trousers), with lapels, pockets, pens, a name badge, chemical stains and a
 * scorch mark; a blue shirt and a crooked red bow tie; a bald crown with wild
 * white hair bursting out round the sides and back in soft, uneven clumps
 * and flyaway wisps; bushy white brows and a walrus moustache, round brass
 * glasses, and brass goggles with green lenses pushed up on the forehead;
 * bare hands and scuffed brown shoes. Every part is one smooth piece (no
 * banded colours), so nothing looks stacked. Same skeleton as the soldier,
 * so every move, pose and ragdoll works the same.
 */

const COAT = 0xf3f3ee;
const COAT_SHADE = 0xdcdcd4;
const COAT_SEAM = 0xc9c9c0;
const SHIRT = 0x8fb0d4;
const TIE = 0xb5162a;
const TROUSERS = 0x5d564c;
const SHOE = 0x3e2716;
const SOLE = 0x1e140c;
const SKIN = 0xe2ad8c;
const HAIR = 0xf6f6f2;
const HAIR_SHADE = 0xdedfdc;
const BRASS = 0xb8913e;
const STRAP = 0x5a3a1a;
const STAIN = 0x86b23e;
const col = (c: number) => new Color(c);

export function scientistPaint(): Color[][] {
  // One colour per part: banding a rounded part draws it as a stack of rings.
  const paint: Color[][] = PARTS.map(() => [col(COAT)]);
  paint[P.pelvis] = [col(TROUSERS)];
  paint[P.head] = [col(SKIN)];
  paint[P.helmet] = [col(SKIN)]; // the bald crown
  for (const leg of [P.legUL, P.legUR, P.legLL, P.legLR]) paint[leg] = [col(TROUSERS)];
  return paint;
}

/** A small repeatable random, so his hair is wild but the same every time. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function scientistFigure(): Figure {
  const one = new Vector3(1, 1, 1);
  const bulk = PARTS.map(() => one);
  bulk[P.torso] = new Vector3(0.95, 1, 0.9);
  for (const arm of [P.armUL, P.armUR]) bulk[arm] = new Vector3(1.05, 1, 1.05);
  for (const arm of [P.armLL, P.armLR]) bulk[arm] = new Vector3(0.98, 0.9, 0.98);
  for (const leg of [P.legUL, P.legUR]) bulk[leg] = new Vector3(0.95, 1, 0.95);
  for (const leg of [P.legLL, P.legLR]) bulk[leg] = new Vector3(0.9, 0.92, 0.9);
  // The "helmet" is just the bald dome of his head, low and round.
  bulk[P.helmet] = new Vector3(0.74, 0.62, 0.78);

  const shapes: (Shape | undefined)[] = PARTS.map(() => 'cyl');
  shapes[P.pelvis] = 'round';
  shapes[P.torso] = 'round';
  shapes[P.head] = 'round';
  shapes[P.helmet] = 'ball';

  const F = -0.127; // the face's front surface
  const extras: Extra[] = face({ skin: SKIN, hair: HAIR, brow: HAIR, eyes: 0x4a6a8a, beard: 'none', glasses: false });
  // His own brows replace the plain ones.
  for (let k = extras.length - 1; k >= 0; k--) if (Math.abs(extras[k]!.at[1] - 0.176) < 0.002) extras.splice(k, 1);
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: number, shape: Shape = 'round', rot?: Extra['rot']) =>
    extras.push({ part, at, size, colour: col(colour), shape, rot });
  const H = Math.PI / 2;

  // ---- Hair: bald on top, a big wild white halo bursting out round the sides and back ----
  const r = rng(11);
  // Big soft clumps, layered: an inner ring close to the head, an outer one flaring out and up.
  for (let layer = 0; layer < 2; layer++) {
    const n = layer === 0 ? 9 : 11;
    for (let i = 0; i < n; i++) {
      const a = -1.75 + (3.5 * i) / (n - 1) + (r() - 0.5) * 0.15; // 0 = the back, ±1.75 = beside the temples
      const y = layer === 0 ? 0.13 + r() * 0.1 : 0.18 + r() * 0.12;
      const out = layer === 0 ? 0.115 : 0.15 + r() * 0.04;
      const sz = layer === 0 ? 0.085 + r() * 0.03 : 0.07 + r() * 0.04;
      add(P.head, [Math.sin(a) * out, y, 0.01 + Math.cos(a) * out], [sz, sz * (0.75 + r() * 0.3), sz * 1.1], r() < 0.35 ? HAIR_SHADE : HAIR, 'ball');
    }
  }
  // Flyaway wisps, sticking out and up at odd angles.
  for (let i = 0; i < 9; i++) {
    const a = -1.6 + (3.2 * i) / 8 + (r() - 0.5) * 0.35;
    const y = 0.22 + r() * 0.1;
    const tilt = 0.7 + r() * 0.6;
    add(P.head, [Math.sin(a) * 0.19, y, 0.01 + Math.cos(a) * 0.19], [0.028, 0.09 + r() * 0.05, 0.028], HAIR, 'round', [Math.cos(a) * tilt - 0.15, 0, -Math.sin(a) * tilt]);
  }

  // ---- Face: brows, moustache, glasses, goggles ----
  for (const s of [-1, 1]) {
    add(P.head, [s * 0.047, 0.181, F - 0.006], [0.052, 0.016, 0.016], HAIR, 'round', [0, 0, s * -0.22]); // bushy brows
    add(P.head, [s * 0.075, 0.19, F - 0.002], [0.02, 0.014, 0.014], HAIR, 'round', [0, 0, s * -0.7]); // flicking up at the ends
    add(P.head, [s * 0.062, 0.066, F - 0.012], [0.03, 0.036, 0.024], HAIR, 'round', [0, 0, s * 0.35]); // the moustache drooping at the ends
    // Round brass glasses: rims round each eye, and arms back to the ears.
    add(P.head, [s * 0.045, 0.167, F - 0.016], [0.046, 0.007, 0.007], BRASS);
    add(P.head, [s * 0.045, 0.137, F - 0.016], [0.046, 0.007, 0.007], BRASS);
    add(P.head, [s * 0.071, 0.152, F - 0.016], [0.007, 0.032, 0.007], BRASS);
    add(P.head, [s * 0.019, 0.152, F - 0.016], [0.007, 0.03, 0.007], BRASS);
    add(P.head, [s * 0.092, 0.16, -0.06], [0.006, 0.007, 0.13], BRASS);
    // Goggles pushed up on the forehead, lenses glinting green.
    add(P.head, [s * 0.047, 0.222, F - 0.012], [0.056, 0.034, 0.056], BRASS, 'cyl', [H - 0.35, 0, 0]);
    add(P.head, [s * 0.047, 0.228, F - 0.03], [0.042, 0.006, 0.042], 0x4dff6a, 'cyl', [H - 0.35, 0, 0]);
  }
  add(P.head, [0, 0.082, F - 0.018], [0.12, 0.03, 0.03], HAIR); // walrus moustache, one bushy piece under the nose
  add(P.head, [0, 0.158, F - 0.018], [0.03, 0.006, 0.006], BRASS); // glasses bridge
  add(P.head, [0, 0.222, F - 0.014], [0.03, 0.014, 0.014], STRAP); // goggles bridge
  add(P.head, [0, 0.215, 0.005], [0.225, 0.028, 0.25], STRAP, 'cyl'); // goggle strap round the head

  // ---- Coat body: open collar, shirt and bow tie, lapels, pockets, pens, badge, stains ----
  const Z = -0.128; // front of the coat
  add(P.torso, [0, 0.44, Z - 0.003], [0.1, 0.2, 0.012], SHIRT, 'box'); // shirt showing in the V
  add(P.torso, [0.004, 0.52, Z - 0.012], [0.085, 0.032, 0.022], TIE, 'round', [0, 0, 0.18]); // bow tie, crooked
  add(P.torso, [0.004, 0.52, Z - 0.022], [0.024, 0.026, 0.016], 0x8a1020);
  for (const s of [-1, 1]) {
    add(P.torso, [s * 0.075, 0.43, Z - 0.006], [0.055, 0.21, 0.014], COAT_SHADE, 'box', [0, 0, s * -0.32]); // lapels
    add(P.torso, [s * 0.04, 0.2, Z - 0.004], [0.006, 0.36, 0.01], COAT_SEAM, 'box'); // the front opening
    add(P.torso, [s * 0.12, 0.1, Z - 0.004], [0.1, 0.1, 0.012], COAT_SHADE, 'box'); // hip pockets
    add(P.torso, [s * 0.2, 0.3, 0.0], [0.012, 0.4, 0.2], COAT_SHADE, 'box'); // side seams
  }
  for (let i = 0; i < 3; i++) add(P.torso, [-0.008, 0.36 - i * 0.09, Z - 0.012], [0.016, 0.016, 0.01], 0xe8e8e0, 'cyl', [H, 0, 0]); // buttons
  add(P.torso, [-0.12, 0.35, Z - 0.004], [0.075, 0.075, 0.012], COAT_SHADE, 'box'); // breast pocket
  const pens = [0x1a3a8a, 0xb01818, 0x222222];
  for (let i = 0; i < 3; i++) add(P.torso, [-0.142 + i * 0.02, 0.4, Z - 0.008], [0.009, 0.06, 0.009], pens[i]!, 'cyl'); // pens
  add(P.torso, [0.115, 0.37, Z - 0.008], [0.06, 0.032, 0.008], 0xe8e0a8, 'box'); // name badge
  add(P.torso, [-0.1, 0.22, Z - 0.004], [0.06, 0.045, 0.008], STAIN); // chemical stains
  add(P.torso, [0.1, 0.04, Z - 0.004], [0.045, 0.06, 0.008], STAIN);
  add(P.torso, [0.15, -0.0, Z - 0.004], [0.05, 0.04, 0.008], 0x55493d); // scorch mark
  add(P.torso, [0, 0.55, 0.015], [0.24, 0.06, 0.22], COAT); // collar round the neck
  add(P.torso, [0, -0.02, 0.0], [0.4, 0.14, 0.255], COAT); // the coat carries on down over the waist (no gap at the hips)
  for (const s of [-1, 1]) add(P.torso, [s * 0.075, 0.555, -0.075], [0.07, 0.05, 0.03], COAT_SHADE, 'round', [0.3, 0, s * 0.3]); // collar points

  // ---- Coat skirt: a short piece over the hips, then panels on each thigh to the knee ----
  add(P.pelvis, [0, 0.02, 0.005], [0.41, 0.2, 0.28], COAT); // over the hips
  add(P.pelvis, [0.13, -0.03, -0.14], [0.06, 0.06, 0.008], STAIN);
  for (const s of [-1, 1]) {
    const thigh = s < 0 ? P.legUL : P.legUR;
    add(thigh, [s * 0.088, -0.21, 0.005], [0.035, 0.42, 0.2], COAT, 'round', [0, 0, s * 0.06]); // outside, flaring a little
    add(thigh, [0, -0.21, 0.092], [0.19, 0.42, 0.035], COAT, 'round', [-0.05, 0, 0]); // behind
    add(thigh, [s * 0.05, -0.21, -0.09], [0.08, 0.42, 0.03], COAT, 'round', [0.04, 0, 0]); // in front, open in the middle
    add(thigh, [s * 0.05, -0.415, -0.092], [0.08, 0.012, 0.032], COAT_SEAM); // hem
  }

  // ---- Arms: shoulders, sleeves, cuffs, bare hands ----
  for (const s of [-1, 1]) {
    const upperArm = s < 0 ? P.armUL : P.armUR;
    const lowerArm = s < 0 ? P.armLL : P.armLR;
    add(upperArm, [s * -0.005, -0.02, 0], [0.13, 0.13, 0.13], COAT, 'ball'); // shoulder, rounded into the coat
    add(lowerArm, [0, 0.0, 0], [0.105, 0.1, 0.105], COAT, 'ball'); // elbow
    add(lowerArm, [0, -0.245, 0], [0.115, 0.04, 0.115], COAT_SHADE, 'cyl'); // cuff
    add(lowerArm, [0, -0.31, -0.005], [0.075, 0.1, 0.085], SKIN); // hand
    add(lowerArm, [s * -0.042, -0.29, -0.03], [0.024, 0.055, 0.028], SKIN, 'ball'); // thumb
  }

  // ---- Feet: scuffed brown shoes, odd socks ----
  for (const s of [-1, 1]) {
    const shin = s < 0 ? P.legLL : P.legLR;
    add(shin, [0, -0.36, 0], [0.105, 0.03, 0.105], s < 0 ? 0xd8d0b8 : 0x8a3a6a, 'cyl'); // odd socks
    add(shin, [0, -0.41, -0.045], [0.12, 0.08, 0.22], SHOE); // shoe
    add(shin, [0, -0.455, -0.03], [0.125, 0.022, 0.24], SOLE); // sole
    add(shin, [0, -0.395, -0.13], [0.07, 0.02, 0.04], 0x2a1a0e); // laces
  }
  return { build: one, bulk, extras, shapes };
}
