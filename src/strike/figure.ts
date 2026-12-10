import { Color, Vector3 } from 'three';
import { P, PARTS } from './humanoid';

/**
 * A box fixed to one body part (a nose, a coat skirt, a strand of hair):
 * `at` is its centre in the part's pivot frame, `size` its full size.
 * Drawn on the living person and carried on with the part as a ragdoll.
 */
export interface Extra {
  part: number;
  at: [number, number, number];
  size: [number, number, number];
  colour: Color;
}

/**
 * Body shape on top of the standard figure in humanoid.ts:
 *   build   whole-body proportions (width, height, depth)
 *   bulk    per-part box size multipliers (a broad torso, thick legs)
 *   extras  boxes stuck onto parts (face details, coat, hair)
 */
export interface Figure {
  build: Vector3;
  bulk: Vector3[];
  extras: Extra[];
}

const ONE = new Vector3(1, 1, 1);

/** The standard figure: nothing added. */
export const STANDARD: Figure = { build: ONE, bulk: PARTS.map(() => ONE), extras: [] };

/**
 * What a face can look like. Chosen per person in person.ts.
 *   skin, hair  base colours (brows and facial hair follow the hair, or `brow` when set)
 *   eyes        iris colour
 *   beard       none, stubble, moustache or a full beard
 *   glasses     thin dark frames
 *   lips        lip colour (defaults to a darker shade of the skin)
 */
export interface FaceStyle {
  skin: number;
  hair: number;
  brow?: number;
  eyes: number;
  beard: 'none' | 'stubble' | 'moustache' | 'full';
  glasses: boolean;
  lips?: number;
}

/** Front of the standard head (part centre z −0.01, depth 0.23), nudged out so details sit on its surface. */
const FACE_Z = -0.127;

/**
 * A face on the standard head, in the head's pivot frame (y up from the neck,
 * −z forward): ears, eye whites with irises, brows, a nose, lips, and any
 * facial hair or glasses. Sized to read at drone distance, so slightly bold.
 */
export function face(style: FaceStyle): Extra[] {
  const skin = new Color(style.skin);
  const shade = (k: number) => skin.clone().multiplyScalar(k);
  // Brows and facial hair share one colour: the natural hair colour, even under dyed hair.
  const natural = new Color(style.brow ?? style.hair);
  const brow = natural.clone().multiplyScalar(0.8);
  const lips = style.lips !== undefined ? new Color(style.lips) : shade(0.72).lerp(new Color(0x8a3a3a), 0.35);
  const F = FACE_Z;
  const out: Extra[] = [];
  const add = (at: Extra['at'], size: Extra['size'], colour: Color) => out.push({ part: P.head, at, size, colour });

  for (const s of [-1, 1]) {
    add([s * 0.104, 0.135, 0.0], [0.022, 0.06, 0.045], shade(0.9)); // ears
    add([s * 0.045, 0.152, F], [0.042, 0.022, 0.01], new Color(0xf2efe8)); // eye whites
    add([s * 0.043, 0.152, F - 0.004], [0.017, 0.02, 0.008], new Color(style.eyes)); // irises
    add([s * 0.043, 0.152, F - 0.007], [0.008, 0.01, 0.006], new Color(0x080808)); // pupils
    add([s * 0.047, 0.176, F - 0.003], [0.05, 0.012, 0.014], brow); // brows
  }
  add([0, 0.118, F - 0.018], [0.032, 0.056, 0.036], shade(0.94)); // nose
  add([0, 0.093, F - 0.01], [0.04, 0.012, 0.02], shade(0.82)); // underside of the nose
  add([0, 0.066, F], [0.058, 0.011, 0.01], lips); // upper lip
  add([0, 0.056, F], [0.05, 0.01, 0.01], lips.clone().multiplyScalar(1.12)); // lower lip

  const facial = natural.clone().multiplyScalar(0.85);
  if (style.beard === 'stubble') {
    add([0, 0.045, F + 0.004], [0.17, 0.07, 0.01], shade(0.78).lerp(facial, 0.35));
  }
  if (style.beard === 'moustache' || style.beard === 'full') {
    add([0, 0.078, F - 0.006], [0.07, 0.016, 0.014], facial);
  }
  if (style.beard === 'full') {
    add([0, 0.03, F - 0.006], [0.19, 0.06, 0.02], facial); // chin
    for (const s of [-1, 1]) add([s * 0.092, 0.075, -0.07], [0.02, 0.1, 0.09], facial); // along the jaw
  }
  if (style.glasses) {
    const frame = new Color(0x15151a);
    for (const s of [-1, 1]) {
      add([s * 0.045, 0.165, F - 0.016], [0.058, 0.008, 0.006], frame); // top rim
      add([s * 0.045, 0.138, F - 0.016], [0.058, 0.006, 0.006], frame); // bottom rim
      add([s * 0.075, 0.152, F - 0.016], [0.006, 0.032, 0.006], frame); // outer rim
      add([s * 0.088, 0.162, -0.06], [0.006, 0.008, 0.13], frame); // arm to the ear
    }
    add([0, 0.158, F - 0.018], [0.03, 0.006, 0.006], frame); // bridge
  }
  return out;
}

/** The standard figure with a face. */
export function withFace(style: FaceStyle): Figure {
  return { ...STANDARD, extras: face(style) };
}

export const SPECIAL_COAT = 0x2a2a30;
export const SPECIAL_SKIN = 0xd9a48c;
const HAIR = new Color(0x0d0d0d);
const GREY = new Color(0x9a9a9a);

/**
 * The special target outside the off-licence: short, heavy-set and older.
 * A big black coat with a broad belly and a wide skirt down past the knees;
 * an older face (bushy grey brows, bags under the eyes, lined forehead,
 * jowls, a downturned mouth) and black hair going grey.
 */
export function specialFigure(): Figure {
  const skin = new Color(SPECIAL_SKIN);
  const shade = (k: number) => skin.clone().multiplyScalar(k);
  const coat = new Color(SPECIAL_COAT);
  const bulk = PARTS.map(() => ONE);
  const set = (part: number, x: number, y: number, z: number) => (bulk[part] = new Vector3(x, y, z));
  set(P.torso, 1.5, 1.04, 1.75);
  set(P.pelvis, 1.6, 1.1, 1.7);
  set(P.armUL, 1.3, 1, 1.3);
  set(P.armUR, 1.3, 1, 1.3);
  set(P.armLL, 1.2, 1, 1.2);
  set(P.armLR, 1.2, 1, 1.2);
  set(P.legUL, 1.2, 1, 1.3);
  set(P.legUR, 1.2, 1, 1.3);
  set(P.head, 1.14, 1, 1.08);
  set(P.helmet, 0.9, 0.9, 0.85); // hair, not a helmet: hugs the head

  // Face, on the head's pivot frame. The face is at z ≈ −0.135.
  const F = -0.137;
  const face: Extra[] = [];
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: Color) => face.push({ part, at, size, colour });
  for (const s of [-1, 1]) {
    add(P.head, [s * 0.046, 0.162, F], [0.04, 0.018, 0.01], new Color(0xe8e2d8)); // eye whites
    add(P.head, [s * 0.045, 0.162, F - 0.004], [0.016, 0.016, 0.008], new Color(0x3a2a1e)); // eyes
    add(P.head, [s * 0.118, 0.14, 0.0], [0.022, 0.065, 0.05], shade(0.9)); // ears
    add(P.head, [s * 0.046, 0.141, F], [0.042, 0.014, 0.012], shade(0.72)); // bags under the eyes
    add(P.head, [s * 0.048, 0.19, F - 0.004], [0.055, 0.017, 0.02], GREY); // bushy grey brows
    add(P.head, [s * 0.036, 0.095, F], [0.007, 0.042, 0.01], shade(0.7)); // lines nose to mouth
    add(P.head, [s * 0.034, 0.062, F], [0.014, 0.012, 0.01], new Color(0x6b3b3b)); // mouth corners, turned down
    add(P.head, [s * 0.078, 0.055, -0.09], [0.06, 0.075, 0.09], shade(0.95)); // jowls
  }
  add(P.head, [0, 0.118, F - 0.02], [0.042, 0.062, 0.045], shade(0.93)); // nose
  add(P.head, [0, 0.069, F], [0.056, 0.012, 0.01], new Color(0x6b3b3b)); // mouth
  add(P.head, [0, 0.214, F], [0.12, 0.006, 0.008], shade(0.7)); // forehead lines
  add(P.head, [0, 0.229, F], [0.1, 0.006, 0.008], shade(0.7));
  add(P.head, [0, 0.07, 0.11], [0.25, 0.24, 0.07], HAIR); // hair down the back
  add(P.head, [0.065, 0.268, -0.02], [0.035, 0.025, 0.22], GREY); // grey streaks
  add(P.head, [-0.04, 0.27, 0.0], [0.03, 0.022, 0.2], GREY);

  // The coat: a belly, a turned-up collar and a wide skirt hanging from the hips past the knees.
  const coatParts: Extra[] = [
    { part: P.torso, at: [0, 0.17, -0.22], size: [0.5, 0.34, 0.14], colour: coat },
    { part: P.torso, at: [0, 0.54, 0.01], size: [0.5, 0.1, 0.44], colour: coat.clone().multiplyScalar(1.4) },
    { part: P.pelvis, at: [0, -0.3, 0], size: [0.66, 0.66, 0.56], colour: coat },
    // Big buttons down the front, over the belly.
    ...[0.08, 0.2, 0.32, 0.44].map((y): Extra => ({ part: P.torso, at: [0.04, y, y < 0.34 ? -0.295 : -0.24], size: [0.04, 0.04, 0.02], colour: new Color(0x6e6a62) })),
  ];
  return { build: new Vector3(1.14, 0.84, 1.14), bulk, extras: [...face, ...coatParts] };
}

export const HOODIE_GREY = 0x8e9096;
export const COAT_BLUE = 0x2f5aa0;
export const COAT_GREY = 0x9aa0a8;

/**
 * The man in the waterproof: the standard figure and face, a grey hoodie with
 * the hood up under a blue and grey rain jacket (zip, grey shoulder panels),
 * black over-ear headphones over the hood, and a black rucksack on his back.
 */
export function hoodieFigure(style: FaceStyle): Figure {
  const hood = new Color(HOODIE_GREY);
  const black = new Color(0x18191c);
  const strap = new Color(0x26272b);
  const extras: Extra[] = [
    // Hood: round the back and sides of the head, with a rim over the forehead.
    { part: P.head, at: [0, 0.13, 0.09], size: [0.27, 0.3, 0.1], colour: hood },
    { part: P.head, at: [-0.12, 0.14, -0.01], size: [0.04, 0.3, 0.25], colour: hood },
    { part: P.head, at: [0.12, 0.14, -0.01], size: [0.04, 0.3, 0.25], colour: hood },
    { part: P.head, at: [0, 0.255, -0.125], size: [0.27, 0.05, 0.04], colour: hood },
    // Headphones: band over the top of the hood, a cup on each side.
    { part: P.head, at: [0, 0.335, 0], size: [0.3, 0.03, 0.045], colour: black },
    { part: P.head, at: [-0.155, 0.14, 0], size: [0.05, 0.11, 0.095], colour: black },
    { part: P.head, at: [0.155, 0.14, 0], size: [0.05, 0.11, 0.095], colour: black },
    // Hoodie bunched at the back of the neck, above the rucksack.
    { part: P.torso, at: [0, 0.52, 0.1], size: [0.3, 0.08, 0.12], colour: hood },
    // Jacket zip down the front.
    { part: P.torso, at: [0, 0.27, -0.142], size: [0.016, 0.5, 0.01], colour: new Color(0x3a3d44) },
    // Rucksack: the pack, a top flap, a front pocket, and shoulder straps.
    { part: P.torso, at: [0, 0.3, 0.23], size: [0.34, 0.42, 0.18], colour: black },
    { part: P.torso, at: [0, 0.5, 0.22], size: [0.35, 0.05, 0.19], colour: strap },
    { part: P.torso, at: [0, 0.2, 0.33], size: [0.24, 0.16, 0.04], colour: strap },
    { part: P.torso, at: [-0.12, 0.38, -0.142], size: [0.05, 0.28, 0.015], colour: strap },
    { part: P.torso, at: [0.12, 0.38, -0.142], size: [0.05, 0.28, 0.015], colour: strap },
  ];
  return { ...STANDARD, extras: [...face(style), ...extras] };
}

export const SCRANGINI_SKIN = 0x8fc6e8;
export const SCRANGINI_HOODIE = 0x161618;
export const SCRANGINI_CARGO = 0x3b3f42;
export const SCRANGINI_WELLY = 0x2f4d2b;

/**
 * Scrangini Banjo: light blue skin, a tall red mohawk with glowing cyan tips
 * and circuit lines shaved into the sides, black aviators, a black hoodie with
 * the hood down and a car printed on the chest, techy cargo trousers with
 * strapped side pockets, and green wellington boots.
 */
export function scranginiFigure(style: FaceStyle): Figure {
  const red = new Color(0xd81c1c);
  const darkRed = new Color(0x9a1010);
  const glow = new Color(0x3ff4ff);
  const black = new Color(SCRANGINI_HOODIE);
  const lens = new Color(0x08080a);
  const gold = new Color(0xc8a040);
  const white = new Color(0xeeeeea);
  const cargo = new Color(SCRANGINI_CARGO);
  const pocket = cargo.clone().multiplyScalar(0.78);
  const strap = new Color(0x111214);
  const welly = new Color(SCRANGINI_WELLY);
  const F = FACE_Z;
  const extras: Extra[] = [];
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: Color) => extras.push({ part, at, size, colour });

  // Mohawk: a crest of spikes front to back, tallest in the middle, each with a glowing tip.
  const crest = [-0.12, -0.07, -0.02, 0.03, 0.08, 0.13];
  crest.forEach((z, i) => {
    const h = 0.12 + 0.07 * Math.sin((Math.PI * (i + 0.5)) / crest.length);
    add(P.head, [0, 0.29 + h / 2, z], [0.034, h, 0.045], i % 2 ? darkRed : red);
    add(P.head, [0, 0.295 + h, z], [0.024, 0.025, 0.03], glow);
  });
  add(P.head, [0, 0.297, 0.005], [0.05, 0.02, 0.27], red); // roots along the top
  // Circuit lines shaved into each side of the head.
  for (const s of [-1, 1]) {
    add(P.head, [s * 0.106, 0.235, 0.02], [0.006, 0.01, 0.14], glow);
    add(P.head, [s * 0.106, 0.21, 0.085], [0.006, 0.05, 0.01], glow);
    add(P.head, [s * 0.106, 0.19, 0.11], [0.006, 0.01, 0.05], glow);
    add(P.head, [s * 0.106, 0.26, -0.06], [0.006, 0.04, 0.01], glow);
  }
  // Black aviators over the eyes: teardrop lenses, thin gold frame, arms to the ears.
  for (const s of [-1, 1]) {
    add(P.head, [s * 0.047, 0.152, F - 0.018], [0.066, 0.036, 0.008], lens);
    add(P.head, [s * 0.05, 0.129, F - 0.018], [0.05, 0.014, 0.008], lens);
    add(P.head, [s * 0.088, 0.164, -0.06], [0.006, 0.008, 0.13], gold);
  }
  add(P.head, [0, 0.171, F - 0.02], [0.17, 0.007, 0.008], gold); // top bar
  add(P.head, [0, 0.158, F - 0.022], [0.03, 0.006, 0.006], gold); // bridge

  // Hoodie, hood down: bunched behind the neck and lying flat down the upper back.
  add(P.torso, [0, 0.53, 0.09], [0.34, 0.1, 0.14], black);
  add(P.torso, [0, 0.4, 0.15], [0.28, 0.2, 0.04], black);
  for (const s of [-1, 1]) add(P.torso, [s * 0.05, 0.43, -0.142], [0.012, 0.14, 0.008], white); // drawstrings
  add(P.torso, [0, 0.12, -0.142], [0.27, 0.12, 0.01], new Color(0x222226)); // front pocket
  // A sports car printed on the chest, with speed lines behind it.
  const paint = new Color(0xff6a00);
  add(P.torso, [0.01, 0.3, -0.143], [0.17, 0.035, 0.006], paint); // body
  add(P.torso, [0.0, 0.327, -0.143], [0.08, 0.025, 0.006], paint); // cabin
  add(P.torso, [0.0, 0.327, -0.144], [0.06, 0.016, 0.006], new Color(0x9fd8ff)); // window
  for (const x of [-0.045, 0.06]) add(P.torso, [x, 0.278, -0.144], [0.032, 0.032, 0.006], white); // wheels
  for (const [y, w] of [[0.31, 0.06], [0.295, 0.08], [0.28, 0.05]] as const) add(P.torso, [-0.12 - w / 2, y, -0.143], [w, 0.006, 0.006], white);

  // Cargo trousers: belt with a buckle, strapped side pockets, a cyan reflective tab.
  add(P.pelvis, [0, 0.09, 0], [0.35, 0.035, 0.22], strap);
  add(P.pelvis, [0, 0.09, -0.112], [0.05, 0.035, 0.01], new Color(0x9aa0a6));
  for (const [part, s] of [[P.legUL, -1], [P.legUR, 1]] as const) {
    add(part, [s * 0.082, -0.26, 0], [0.03, 0.14, 0.11], pocket);
    add(part, [s * 0.098, -0.2, 0], [0.008, 0.012, 0.11], strap); // pocket flap strap
    add(part, [s * 0.084, -0.1, 0.03], [0.012, 0.05, 0.02], glow); // reflective tab
    add(part, [0, -0.38, 0], [0.16, 0.02, 0.17], strap); // knee strap
  }
  // Wellington boots: wide shafts up the shin, a darker rim, a toe and a heel.
  for (const part of [P.legLL, P.legLR]) {
    add(part, [0, -0.29, -0.005], [0.155, 0.34, 0.165], welly);
    add(part, [0, -0.115, -0.005], [0.165, 0.03, 0.175], welly.clone().multiplyScalar(0.7));
    add(part, [0, -0.43, -0.085], [0.145, 0.07, 0.12], welly);
    add(part, [0, -0.455, 0.0], [0.15, 0.02, 0.3], new Color(0x141414)); // sole
  }
  // The hair cap shrunk to a close-shaved scalp, so the mohawk stands up on its own.
  const bulk = PARTS.map((_, i) => (i === P.helmet ? new Vector3(0.78, 0.6, 0.86) : ONE));
  return { ...STANDARD, bulk, extras: [...face(style), ...extras] };
}
