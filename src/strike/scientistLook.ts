import { Color, Vector3 } from 'three';
import { face, type Extra, type Figure } from './figure';
import { P, PARTS } from './humanoid';
import type { Shape } from './partRenderer';

/**
 * The unlockable player look (Hangar → Player appearance, after beating
 * Zombies): the mad scientist from zombie mode. A long white lab coat open
 * over a blue shirt and red bow tie, with stains, a scorch mark and pens in
 * the pocket; grey trousers and scuffed brown shoes; wild white hair sticking
 * out in tufts round the head, a bushy moustache and brows, round brass
 * glasses and green-lensed goggles pushed up on the forehead. Same skeleton
 * as the soldier, so every move, pose and ragdoll works the same.
 */

const COAT = 0xf0f0ea;
const COAT_SHADE = 0xd6d6ce;
const SHIRT = 0x9fb8d4;
const TIE = 0xb5162a;
const TROUSERS = 0x5a5248;
const SHOE = 0x3a2418;
const SKIN = 0xe0ab8a;
const HAIR = 0xf4f4f0;
const BRASS = 0xb08a3a;
const STAIN = 0x7fb03a;
const col = (c: number) => new Color(c);

export function scientistPaint(): Color[][] {
  const paint: Color[][] = PARTS.map(() => [col(COAT)]);
  paint[P.torso] = [col(COAT), col(COAT), col(COAT)];
  paint[P.pelvis] = [col(TROUSERS)];
  paint[P.head] = [col(SKIN)];
  paint[P.helmet] = [col(HAIR)];
  paint[P.armLL] = [col(SKIN), col(COAT), col(COAT)];
  paint[P.armLR] = [col(SKIN), col(COAT), col(COAT)];
  paint[P.legUL] = [col(TROUSERS)];
  paint[P.legUR] = [col(TROUSERS)];
  paint[P.legLL] = [col(SHOE), col(TROUSERS), col(TROUSERS)];
  paint[P.legLR] = [col(SHOE), col(TROUSERS), col(TROUSERS)];
  return paint;
}

export function scientistFigure(): Figure {
  const one = new Vector3(1, 1, 1);
  const bulk = PARTS.map(() => one);
  bulk[P.torso] = new Vector3(0.96, 1, 0.92);
  for (const arm of [P.armUL, P.armUR, P.armLL, P.armLR]) bulk[arm] = new Vector3(0.95, 1, 0.95);
  // A big puff of wild white hair where the helmet goes.
  bulk[P.helmet] = new Vector3(1.22, 1.35, 1.25);

  const shapes: (Shape | undefined)[] = PARTS.map(() => 'cyl');
  shapes[P.pelvis] = 'round';
  shapes[P.torso] = 'round';
  shapes[P.head] = 'round';
  shapes[P.helmet] = 'ball';

  const extras: Extra[] = face({ skin: SKIN, hair: HAIR, eyes: 0x4a6a8a, beard: 'none', glasses: false, brow: HAIR });
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: number, shape: Shape = 'round', rot?: Extra['rot']) =>
    extras.push({ part, at, size, colour: col(colour), shape, rot });
  const H = Math.PI / 2;

  // ---- Head: wild hair, moustache, brows, glasses, goggles ----
  // Tufts sticking out every which way round the sides and back.
  const tufts: [number, number, number, number, number][] = [
    [-0.15, 0.2, 0.04, 0, 0.9], [0.15, 0.2, 0.04, 0, -0.9], [-0.16, 0.27, -0.02, 0.2, 1.2], [0.16, 0.27, -0.02, 0.2, -1.2],
    [-0.12, 0.33, 0.08, -0.5, 0.7], [0.12, 0.33, 0.08, -0.5, -0.7], [0, 0.34, 0.14, -1.0, 0], [-0.07, 0.24, 0.16, -1.2, 0.4],
    [0.07, 0.24, 0.16, -1.2, -0.4], [-0.17, 0.14, 0.06, 0.3, 1.4], [0.17, 0.14, 0.06, 0.3, -1.4], [0, 0.39, 0.02, 0, 0.15],
  ];
  for (const [x, y, z, rx, rz] of tufts) add(P.head, [x, y, z], [0.05, 0.13, 0.05], HAIR, 'round', [rx, 0, rz]);
  add(P.head, [0, 0.1, -0.135], [0.12, 0.035, 0.035], HAIR); // bushy moustache
  for (const s of [-1, 1]) {
    add(P.head, [s * 0.065, 0.085, -0.13], [0.045, 0.03, 0.03], HAIR, 'round', [0, 0, s * 0.5]); // its curled ends
    add(P.head, [s * 0.045, 0.19, -0.135], [0.06, 0.02, 0.025], HAIR, 'round', [0, 0, s * -0.25]); // wild brows
    add(P.head, [s * 0.042, 0.155, -0.143], [0.052, 0.052, 0.008], BRASS, 'cyl', [H, 0, 0]); // round glasses rims
    add(P.head, [s * 0.042, 0.155, -0.146], [0.04, 0.04, 0.004], 0xcfe4ea, 'cyl', [H, 0, 0]); // lenses
    add(P.head, [s * 0.09, 0.16, -0.08], [0.006, 0.008, 0.11], BRASS); // arms back to the ears
    // Goggles pushed up on the forehead, green lenses glinting.
    add(P.head, [s * 0.045, 0.245, -0.13], [0.06, 0.06, 0.03], BRASS, 'cyl', [H - 0.4, 0, 0]);
    add(P.head, [s * 0.045, 0.25, -0.147], [0.046, 0.046, 0.01], 0x4dff6a, 'cyl', [H - 0.4, 0, 0]);
  }
  add(P.head, [0, 0.155, -0.145], [0.03, 0.008, 0.008], BRASS); // glasses bridge
  add(P.head, [0, 0.25, 0.0], [0.27, 0.03, 0.27], 0x5a3a1a, 'cyl'); // goggle strap round the head
  add(P.head, [0, 0.05, -0.135], [0.05, 0.022, 0.015], 0x6a2a2a); // mouth open mid-rant

  // ---- Coat: lapels, shirt and bow tie, pockets, pens, stains ----
  add(P.torso, [0, 0.4, -0.152], [0.12, 0.3, 0.02], SHIRT); // shirt showing down the front
  add(P.torso, [0, 0.52, -0.16], [0.09, 0.035, 0.03], TIE); // bow tie, a little crooked
  add(P.torso, [0, 0.52, -0.172], [0.025, 0.03, 0.02], 0x8a1020);
  for (const s of [-1, 1]) {
    add(P.torso, [s * 0.085, 0.42, -0.158], [0.06, 0.22, 0.02], COAT_SHADE, 'box', [0, 0, s * -0.25]); // lapels
    add(P.torso, [s * 0.11, 0.12, -0.16], [0.1, 0.1, 0.02], COAT_SHADE, 'box'); // hip pockets
  }
  add(P.torso, [-0.11, 0.36, -0.158], [0.08, 0.08, 0.02], COAT_SHADE, 'box'); // breast pocket
  for (let i = 0; i < 3; i++) add(P.torso, [-0.135 + i * 0.022, 0.41, -0.165], [0.01, 0.07, 0.01], [0x1a3a8a, 0xb01818, 0x222222][i]!, 'cyl'); // pens
  add(P.torso, [0.11, 0.38, -0.162], [0.06, 0.035, 0.01], 0xe8e0a8, 'box'); // name badge
  add(P.torso, [-0.12, 0.22, -0.16], [0.07, 0.05, 0.01], STAIN); // chemical stains
  add(P.torso, [0.09, 0.05, -0.16], [0.05, 0.07, 0.01], STAIN);
  add(P.torso, [0.14, -0.02, -0.16], [0.06, 0.05, 0.01], 0x4a4036); // scorch mark
  add(P.torso, [0, 0.555, 0.02], [0.24, 0.06, 0.25], COAT); // collar

  // Coat tails, open at the front, hanging to the knees.
  add(P.pelvis, [0, -0.14, 0.115], [0.38, 0.42, 0.04], COAT, 'box'); // back
  for (const s of [-1, 1]) {
    add(P.pelvis, [s * 0.19, -0.14, 0.0], [0.035, 0.42, 0.25], COAT, 'box'); // sides
    add(P.pelvis, [s * 0.15, -0.14, -0.115], [0.08, 0.42, 0.03], COAT, 'box'); // front edges, open over the trousers
  }
  add(P.pelvis, [0.15, -0.26, -0.13], [0.06, 0.06, 0.01], STAIN);

  // ---- Arms: coat sleeves, cuffs, bare hands ----
  for (const s of [-1, 1]) {
    const lowerArm = s < 0 ? P.armLL : P.armLR;
    add(lowerArm, [0, 0.0, 0], [0.11, 0.1, 0.11], COAT, 'ball'); // elbow
    add(lowerArm, [0, -0.25, 0], [0.12, 0.04, 0.12], COAT_SHADE, 'cyl'); // cuff
    add(lowerArm, [0, -0.33, -0.005], [0.08, 0.1, 0.09], SKIN); // hand
    add(lowerArm, [s * -0.045, -0.31, -0.03], [0.025, 0.06, 0.03], SKIN, 'ball'); // thumb
  }

  // ---- Shoes ----
  for (const s of [-1, 1]) {
    const shin = s < 0 ? P.legLL : P.legLR;
    add(shin, [0, -0.41, -0.06], [0.12, 0.07, 0.22], SHOE); // scuffed brown shoe
    add(shin, [0, -0.455, -0.03], [0.125, 0.02, 0.25], 0x1e140c); // sole
    add(shin, [0, -0.36, 0], [0.11, 0.02, 0.11], 0xddd8cc, 'cyl'); // odd socks peeking out
  }
  return { build: one, bulk, extras, shapes };
}
