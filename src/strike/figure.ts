import type { CopLook } from '../police/bodies';
import { Color, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Shape } from './partRenderer';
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
  /** Drawn as this shape where the renderer has it (players' kit); a box otherwise. */
  shape?: Shape;
  /** Turned (rad, XYZ) about its own centre. */
  rot?: [number, number, number];
}

/**
 * Body shape on top of the standard figure in humanoid.ts:
 *   build   whole-body proportions (width, height, depth)
 *   bulk    per-part box size multipliers (a broad torso, thick legs)
 *   extras  boxes stuck onto parts (face details, coat, hair)
 */
const exQ = new Quaternion();
const exE = new Euler();
const exP = new Vector3();
const exS = new Vector3();

/** An extra's own matrix on its part: moved to `at` (offset by `shift`), turned by `rot`, sized `size` × `scale`. */
export function extraMatrix(e: Extra, out: Matrix4, shift?: Vector3, scale?: Vector3): Matrix4 {
  exP.set(...e.at);
  if (shift) exP.sub(shift);
  if (scale) exP.multiply(scale);
  exS.set(...e.size);
  if (scale) exS.multiply(scale);
  if (e.rot) exQ.setFromEuler(exE.set(...e.rot));
  else exQ.identity();
  return out.compose(exP, exQ, exS);
}

export interface Figure {
  /** Drawn as this sculpted model (once loaded) instead of boxes. */
  body?: 'operator' | 'recon' | 'arctic';
  /** Drawn as this sculpted police officer (once loaded) instead of boxes. */
  cop?: CopLook;
  /** Drawn as Patient Zero's sculpted body (once loaded) instead of boxes. */
  boss?: boolean;
  build: Vector3;
  bulk: Vector3[];
  extras: Extra[];
  /** Shape of each part's own body, where not a box. */
  shapes?: (Shape | undefined)[];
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

/**
 * What an ordinary civilian is wearing and carrying on top of their clothes'
 * colours (chosen in person.ts): something on their head, longer hair, a bag,
 * a scarf, hi-vis stripes or a shirt collar and tie, and their build.
 */
/** Civilian hair: 'short' is the plain cap of hair every head has; the rest add to it. */
export type HairStyle = 'short' | 'long' | 'ponytail' | 'bun' | 'afro' | 'curly' | 'spiky' | 'quiff' | 'fringe' | 'bob' | 'braids' | 'mohawk' | 'topknot';
/** Styles that stand up off the head: no hat on top of them. */
export const TALL_HAIR: readonly HairStyle[] = ['bun', 'afro', 'spiky', 'quiff', 'mohawk', 'topknot'];

export interface Outfit {
  hat: 'none' | 'cap' | 'beanie' | 'bobble';
  hatColour: number;
  hair: HairStyle;
  hairColour: number;
  bag: 'none' | 'backpack' | 'shoulder' | 'carrier';
  bagColour: number;
  scarf: number | null;
  hiVis: boolean;
  tie: number | null;
  /** Whole-body width and height relative to standard. */
  wide: number;
  tall: number;
}

/** An ordinary civilian: the standard figure with a face, their build and whatever they've got on. */
export function civilianFigure(style: FaceStyle, o: Outfit): Figure {
  const extras: Extra[] = [];
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: number | Color) =>
    extras.push({ part, at, size, colour: colour instanceof Color ? colour : new Color(colour) });
  const hair = new Color(o.hairColour);
  if (o.hair === 'long' && o.hat !== 'beanie' && o.hat !== 'bobble') {
    add(P.head, [0, 0.12, 0.112], [0.25, 0.3, 0.06], hair); // down the back
    for (const sx of [-1, 1]) add(P.head, [sx * 0.113, 0.17, 0.035], [0.035, 0.2, 0.15], hair); // over the ears
  } else if (o.hair === 'ponytail') {
    add(P.head, [0, 0.21, 0.165], [0.07, 0.07, 0.07], hair);
    add(P.head, [0, 0.11, 0.18], [0.055, 0.17, 0.05], hair);
  } else if (o.hair === 'bun') {
    add(P.head, [0, 0.33, 0.1], [0.12, 0.1, 0.11], hair); // up at the back of the crown
  } else if (o.hair === 'topknot') {
    add(P.head, [0, 0.37, 0.02], [0.1, 0.09, 0.1], hair);
    add(P.head, [0, 0.31, 0.02], [0.26, 0.04, 0.27], hair);
  } else if (o.hair === 'afro') {
    add(P.head, [0, 0.31, 0.02], [0.36, 0.2, 0.36], hair);
    add(P.head, [0, 0.2, 0.05], [0.37, 0.14, 0.3], hair); // round the sides and back
  } else if (o.hair === 'curly') {
    for (const [x, z] of [[-0.08, -0.07], [0.08, -0.07], [-0.09, 0.06], [0.09, 0.06], [0, 0]] as const)
      add(P.head, [x, 0.3, z], [0.12, 0.08, 0.12], hair);
    for (const sx of [-1, 1]) add(P.head, [sx * 0.125, 0.22, 0.03], [0.05, 0.1, 0.2], hair);
  } else if (o.hair === 'spiky') {
    for (const [x, z, h] of [[-0.07, -0.08, 0.1], [0.06, -0.06, 0.12], [0, 0.02, 0.13], [-0.06, 0.08, 0.1], [0.07, 0.07, 0.09]] as const)
      add(P.head, [x, 0.29 + h / 2, z], [0.06, h, 0.06], hair);
  } else if (o.hair === 'quiff') {
    add(P.head, [0, 0.33, -0.07], [0.2, 0.09, 0.16], hair);
    add(P.head, [0, 0.36, -0.11], [0.17, 0.06, 0.08], hair);
  } else if (o.hair === 'fringe') {
    add(P.head, [0, 0.235, -0.128], [0.25, 0.07, 0.03], hair); // straight across the forehead
  } else if (o.hair === 'bob') {
    add(P.head, [0, 0.16, 0.11], [0.27, 0.2, 0.06], hair);
    for (const sx of [-1, 1]) add(P.head, [sx * 0.125, 0.16, -0.01], [0.04, 0.19, 0.22], hair);
    add(P.head, [0, 0.235, -0.128], [0.25, 0.06, 0.03], hair);
  } else if (o.hair === 'braids') {
    for (const sx of [-1, 1]) {
      add(P.head, [sx * 0.07, 0.06, 0.13], [0.05, 0.3, 0.05], hair);
      add(P.head, [sx * 0.07, -0.1, 0.13], [0.035, 0.05, 0.035], new Color(0xd83a5a)); // bobbles on the ends
    }
  } else if (o.hair === 'mohawk') {
    add(P.head, [0, 0.35, 0.0], [0.05, 0.12, 0.28], hair);
  }
  if (o.hat === 'cap') {
    add(P.head, [0, 0.3, 0.01], [0.29, 0.08, 0.31], o.hatColour);
    add(P.head, [0, 0.268, -0.19], [0.24, 0.02, 0.13], o.hatColour);
    add(P.head, [0, 0.345, 0.01], [0.04, 0.015, 0.04], new Color(o.hatColour).multiplyScalar(0.7)); // button
  } else if (o.hat === 'beanie' || o.hat === 'bobble') {
    add(P.head, [0, 0.31, 0.01], [0.29, 0.13, 0.31], o.hatColour);
    add(P.head, [0, 0.245, 0.01], [0.3, 0.045, 0.32], new Color(o.hatColour).multiplyScalar(0.8)); // turned-up edge
    if (o.hat === 'bobble') add(P.head, [0, 0.4, 0.01], [0.08, 0.08, 0.08], 0xeeeeea);
  }
  if (o.scarf !== null) {
    add(P.torso, [0, 0.54, 0], [0.33, 0.08, 0.3], o.scarf);
    add(P.torso, [0.08, 0.4, -0.145], [0.07, 0.22, 0.02], o.scarf); // loose end down the front
  }
  if (o.hiVis) {
    const silver = 0xd8dde0;
    for (const y of [0.13, 0.3]) for (const z of [-0.141, 0.141]) add(P.torso, [0, y, z], [0.43, 0.04, 0.012], silver);
    for (const sx of [-1, 1]) add(P.torso, [sx * 0.12, 0.42, -0.141], [0.05, 0.2, 0.012], silver); // braces up to the shoulders
  }
  if (o.tie !== null) {
    add(P.torso, [0, 0.5, -0.139], [0.13, 0.07, 0.012], 0xf2f2ee); // shirt collar
    add(P.torso, [0, 0.36, -0.145], [0.045, 0.24, 0.012], o.tie);
  }
  const bag = new Color(o.bagColour);
  const strap = bag.clone().multiplyScalar(0.7);
  if (o.bag === 'backpack') {
    add(P.torso, [0, 0.3, 0.22], [0.32, 0.38, 0.16], bag);
    add(P.torso, [0, 0.2, 0.31], [0.22, 0.14, 0.04], strap);
    for (const sx of [-1, 1]) add(P.torso, [sx * 0.12, 0.38, -0.142], [0.045, 0.28, 0.014], strap);
  } else if (o.bag === 'shoulder') {
    add(P.pelvis, [0.21, 0.02, 0], [0.07, 0.22, 0.26], bag);
    for (const z of [-0.142, 0.142]) add(P.torso, [0.11, 0.28, z], [0.04, 0.52, 0.012], strap);
  } else if (o.bag === 'carrier') {
    add(P.armLR, [0, -0.46, 0], [0.2, 0.24, 0.09], bag); // shopping bag in the right hand
  }
  return { build: new Vector3(o.wide, o.tall, o.wide), bulk: PARTS.map(() => ONE), extras: [...face(style), ...extras] };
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

export const CHARVA_BLACK = 0x111113;

/**
 * Boss, the shopkeeper: a big man. A broad chest and a belly pushing out the
 * front of his navy body warmer, thick arms and legs, and a double chin.
 */
export function bossFigure(style: FaceStyle): Figure {
  const gilet = new Color(0x24304a);
  const skin = new Color(style.skin);
  const bulk = PARTS.map(() => ONE);
  bulk[P.torso] = new Vector3(1.28, 1, 1.5);
  bulk[P.pelvis] = new Vector3(1.3, 1, 1.4);
  bulk[P.legUL] = bulk[P.legUR] = new Vector3(1.25, 1, 1.25);
  bulk[P.armUL] = bulk[P.armUR] = new Vector3(1.2, 1, 1.2);
  bulk[P.armLL] = bulk[P.armLR] = new Vector3(1.12, 1, 1.12);
  const extras: Extra[] = [
    // The belly, rounded out over the belt, and a zip down the gilet.
    { part: P.torso, at: [0, 0.14, -0.24], size: [0.46, 0.3, 0.14], colour: gilet },
    { part: P.torso, at: [0, 0.1, -0.3], size: [0.36, 0.2, 0.06], colour: gilet },
    { part: P.torso, at: [0, 0.3, -0.215], size: [0.015, 0.4, 0.01], colour: new Color(0x8a8a8e) },
    // Double chin.
    { part: P.head, at: [0, 0.035, -0.1], size: [0.18, 0.06, 0.1], colour: skin },
  ];
  return { build: new Vector3(1.1, 1.02, 1.1), bulk, extras: [...face(style), ...extras] };
}

/**
 * A Charva: black hoodie with the hood up, full black tracksuit with white
 * stripes down the arms and legs, black gloves and white trainers.
 */
export function charvaFigure(style: FaceStyle): Figure {
  const black = new Color(CHARVA_BLACK);
  const white = new Color(0xf2f2ee);
  const extras: Extra[] = [
    // Hood up: round the back and sides of the head, with a rim over the forehead.
    { part: P.head, at: [0, 0.13, 0.09], size: [0.27, 0.3, 0.1], colour: black },
    { part: P.head, at: [-0.12, 0.14, -0.01], size: [0.04, 0.3, 0.25], colour: black },
    { part: P.head, at: [0.12, 0.14, -0.01], size: [0.04, 0.3, 0.25], colour: black },
    { part: P.head, at: [0, 0.255, -0.125], size: [0.27, 0.05, 0.04], colour: black },
    // A cap under the hood: its front peeking out below the hood's rim, the peak sticking out over the eyes.
    { part: P.head, at: [0, 0.222, -0.138], size: [0.22, 0.06, 0.02], colour: new Color(0x2a2b30) },
    { part: P.head, at: [0, 0.196, -0.2], size: [0.21, 0.02, 0.13], colour: new Color(0x2a2b30) },
    { part: P.head, at: [0, 0.226, -0.149], size: [0.04, 0.025, 0.004], colour: white },
    // Drawstrings and a white logo patch on the chest; kangaroo pocket.
    { part: P.torso, at: [-0.04, 0.42, -0.142], size: [0.01, 0.12, 0.01], colour: white },
    { part: P.torso, at: [0.04, 0.42, -0.142], size: [0.01, 0.12, 0.01], colour: white },
    { part: P.torso, at: [0.08, 0.36, -0.142], size: [0.05, 0.03, 0.008], colour: white },
    { part: P.torso, at: [0, 0.12, -0.145], size: [0.22, 0.1, 0.012], colour: new Color(0x1c1c20) },
  ];
  // White tracksuit stripes down the outside of each sleeve and leg.
  for (const [part, s, x, len] of [
    [P.armUL, -1, 0.058, 0.28], [P.armUR, 1, 0.058, 0.28], [P.armLL, -1, 0.053, 0.2], [P.armLR, 1, 0.053, 0.2],
    [P.legUL, -1, 0.078, 0.42], [P.legUR, 1, 0.078, 0.42], [P.legLL, -1, 0.068, 0.34], [P.legLR, 1, 0.068, 0.34],
  ] as const)
    extras.push({ part, at: [s * x, part === P.legLL || part === P.legLR ? -0.19 : -0.15 - (part === P.legUL || part === P.legUR ? 0.07 : 0), 0], size: [0.012, len, 0.035], colour: white });
  return { ...STANDARD, extras: [...face(style), ...extras] };
}

export const GLUTTON_BLUE = 0x1f5fb8;
export const GLUTTON_BLACK = 0x121417;
export const GLUTTON_HAIR = 0xffc45a; // warm, so the cool sky light on top of his head still reads as blond

/**
 * The Glutton: a big man, broader and rounder than Boss, with short blond
 * hair, ruddy cheeks and a double chin, in a blue and black puffer jacket
 * (quilted blue body and sleeves, black shoulders, collar and side panels)
 * over jeans.
 */
export function gluttonFigure(style: FaceStyle): Figure {
  const blue = new Color(GLUTTON_BLUE);
  const black = new Color(GLUTTON_BLACK);
  const seam = new Color(0x163f7a);
  const skin = new Color(style.skin);
  const cheek = skin.clone().lerp(new Color(0xd05a50), 0.35);
  const hair = new Color(GLUTTON_HAIR);
  const bulk = PARTS.map(() => ONE);
  bulk[P.torso] = new Vector3(1.4, 1, 1.65);
  bulk[P.pelvis] = new Vector3(1.42, 1, 1.5);
  bulk[P.legUL] = bulk[P.legUR] = new Vector3(1.32, 1, 1.32);
  bulk[P.legLL] = bulk[P.legLR] = new Vector3(1.15, 1, 1.15);
  bulk[P.armUL] = bulk[P.armUR] = new Vector3(1.35, 1, 1.35);
  bulk[P.armLL] = bulk[P.armLR] = new Vector3(1.22, 1, 1.22);
  const extras: Extra[] = [];
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: Color) => extras.push({ part, at, size, colour });
  // The belly pushing the puffer out, in rounded tiers.
  add(P.torso, [0, 0.15, -0.27], [0.52, 0.32, 0.16], blue);
  add(P.torso, [0, 0.11, -0.335], [0.42, 0.22, 0.06], blue);
  add(P.torso, [0, 0.13, 0.2], [0.44, 0.3, 0.06], blue); // padded back
  // Quilting: dark stitch lines across the front, belly and back.
  for (const [y, z, w] of [[0.06, -0.367, 0.38], [0.17, -0.367, 0.4], [0.27, -0.352, 0.5], [0.38, -0.24, 0.42], [0.48, -0.24, 0.4]] as const) add(P.torso, [0, y, z], [w, 0.012, 0.01], seam);
  for (const y of [0.06, 0.18, 0.3, 0.42]) add(P.torso, [0, y, 0.232], [0.42, 0.012, 0.01], seam);
  // Black shoulder yoke, side panels, a big black collar zipped up, and a silver zip down the front.
  add(P.torso, [0, 0.53, 0], [0.48, 0.07, 0.36], black);
  for (const s of [-1, 1]) add(P.torso, [s * 0.235, 0.24, -0.02], [0.03, 0.42, 0.34], black);
  add(P.torso, [0, 0.575, 0.01], [0.22, 0.05, 0.18], black);
  add(P.torso, [0, 0.3, -0.37], [0.016, 0.4, 0.01], new Color(0xb8bcc0));
  add(P.torso, [0.13, 0.4, -0.245], [0.06, 0.04, 0.01], new Color(0xeeeeea)); // a small white logo
  // Puffy quilted sleeves: dark rings round the upper and lower arms, black cuffs.
  for (const part of [P.armUL, P.armUR]) for (const y of [-0.08, -0.18]) add(part, [0, y, 0], [0.135, 0.012, 0.135], seam);
  for (const part of [P.armLL, P.armLR]) {
    add(part, [0, -0.08, 0], [0.12, 0.012, 0.12], seam);
    add(part, [0, -0.2, 0], [0.11, 0.04, 0.11], black);
  }
  // Short blond hair, a ruddy face, a double chin and a thick neck.
  add(P.head, [0, 0.29, 0.01], [0.23, 0.04, 0.25], hair);
  add(P.head, [0, 0.27, -0.115], [0.21, 0.035, 0.03], hair); // a short fringe
  for (const s of [-1, 1]) add(P.head, [s * 0.07, 0.115, FACE_Z - 0.004], [0.04, 0.03, 0.006], cheek);
  add(P.head, [0, 0.03, -0.1], [0.2, 0.07, 0.11], skin);
  add(P.head, [0, -0.01, -0.02], [0.22, 0.06, 0.2], skin);
  return { build: new Vector3(1.14, 1.0, 1.14), bulk, extras: [...face(style), ...extras] };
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

/** Soldiers' camouflage: a mid base with darker and lighter blotches (as stripes on each part). */
export const CAMO = [0x6a6748, 0x4c5034, 0x857a56, 0x3b3a2b, 0x5d6a40] as const;
const COYOTE = 0x7a6a4c;
const COYOTE_DARK = 0x5f5139;
const RANGER = 0x4d5538;

/**
 * An enemy soldier kitted out properly, one of a few looks (`kit`, 0–5, picked
 * per soldier): a plate carrier over the camouflage with a row of magazine
 * pouches, an admin pouch, a radio with its whip antenna and an assault pack
 * on the back; a belt with pouches, a holster strapped to the right thigh,
 * knee pads, gloves and tan boots. On the head, by kit: a helmet with night
 * vision flipped up, a headset and a strobe; the same with goggles; a
 * balaclava under the helmet; a wrap round the face; or a soft cap and
 * shooting glasses. Coyote or ranger green kit, with dark or tan accents.
 */
export function soldierFigure(style: FaceStyle, kit: number): Figure {
  const kitColour = new Color(kit % 2 ? RANGER : COYOTE);
  const kitDark = kitColour.clone().multiplyScalar(0.75);
  const pouch = new Color(kit % 2 ? 0x434a30 : COYOTE_DARK);
  const black = new Color(0x17181a);
  const metal = new Color(0x2a2c2e);
  const tan = new Color(0x9a8560);
  const glow = new Color(0x7aff7a);
  const red = new Color(0x8c1f1f);
  const F = FACE_Z;
  const extras: Extra[] = [];
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: Color) => extras.push({ part, at, size, colour });

  // Plate carrier: front and back plates, cummerbund down each side, shoulder straps.
  add(P.torso, [0, 0.3, -0.152], [0.35, 0.34, 0.04], kitColour);
  add(P.torso, [0, 0.31, 0.152], [0.35, 0.36, 0.04], kitColour);
  for (const s of [-1, 1]) {
    add(P.torso, [s * 0.205, 0.2, 0], [0.03, 0.17, 0.27], kitDark);
    add(P.torso, [s * 0.12, 0.5, 0], [0.08, 0.035, 0.32], kitColour);
  }
  // Magazine pouches across the front, each with a flap and the magazine's base showing.
  for (const x of [-0.11, 0, 0.11]) {
    add(P.torso, [x, 0.2, -0.19], [0.085, 0.13, 0.05], pouch);
    add(P.torso, [x, 0.27, -0.195], [0.09, 0.025, 0.058], kitDark);
    add(P.torso, [x, 0.27, -0.226], [0.03, 0.02, 0.006], black); // pull tab
  }
  add(P.torso, [0, 0.38, -0.18], [0.17, 0.08, 0.03], pouch); // admin pouch
  add(P.torso, [0.04, 0.38, -0.196], [0.06, 0.035, 0.004], kit % 3 === 0 ? red : black); // patch on it
  add(P.torso, [-0.12, 0.42, -0.178], [0.05, 0.1, 0.03], black); // tourniquet
  // Radio high on the left of the back, its whip antenna up past the head; an assault pack below.
  add(P.torso, [-0.12, 0.42, 0.19], [0.07, 0.15, 0.05], black);
  add(P.torso, [-0.12, 0.67, 0.19], [0.012, 0.36, 0.012], black);
  add(P.torso, [0.03, 0.24, 0.2], [0.27, 0.3, 0.09], pouch);
  add(P.torso, [0.03, 0.4, 0.2], [0.28, 0.04, 0.095], kitDark); // its top flap
  add(P.torso, [0.12, 0.22, 0.25], [0.04, 0.16, 0.012], black); // compression strap
  // A strap from the radio to the headset.
  add(P.torso, [-0.08, 0.53, 0.06], [0.015, 0.05, 0.2], black);

  // Belt and its pouches; a holster on a drop-leg platform on the right thigh.
  add(P.pelvis, [0, 0.09, 0], [0.37, 0.045, 0.24], kitDark);
  add(P.pelvis, [0, 0.09, -0.123], [0.06, 0.04, 0.01], metal); // buckle
  for (const s of [-1, 1]) add(P.pelvis, [s * 0.15, 0.04, -0.07], [0.06, 0.09, 0.07], pouch);
  add(P.pelvis, [-0.04, 0.04, 0.13], [0.12, 0.08, 0.06], pouch); // dump pouch
  add(P.legUR, [0.095, -0.12, 0.0], [0.04, 0.17, 0.11], black);
  add(P.legUR, [0, -0.15, 0], [0.17, 0.025, 0.18], black); // thigh strap
  add(P.legUL, [-0.085, -0.24, 0], [0.03, 0.13, 0.11], kitDark); // cargo pocket

  // Knee pads (on the lower legs, at the knee), tan boots with a dark sole.
  for (const part of [P.legLL, P.legLR]) {
    add(part, [0, -0.04, -0.08], [0.14, 0.11, 0.035], black);
    add(part, [0, -0.375, -0.005], [0.145, 0.17, 0.165], tan);
    add(part, [0, -0.435, -0.085], [0.135, 0.07, 0.1], tan);
    add(part, [0, -0.465, -0.03], [0.15, 0.022, 0.24], black);
  }
  // Gloves, and a unit patch on each upper arm.
  for (const part of [P.armLL, P.armLR]) add(part, [0, -0.315, 0], [0.1, 0.09, 0.105], black);
  add(P.armUL, [-0.058, -0.08, 0], [0.008, 0.06, 0.07], kit % 3 === 0 ? red : kitDark);
  add(P.armUR, [0.058, -0.08, 0], [0.008, 0.06, 0.07], black);

  // Head: a headset under any helmet, then the kit's look.
  const helmet = kit !== 5;
  if (helmet) {
    for (const s of [-1, 1]) {
      add(P.head, [s * 0.112, 0.14, 0.0], [0.045, 0.095, 0.085], black);
      add(P.helmet, [s * 0.142, 0.24, 0.0], [0.018, 0.03, 0.2], metal); // side rails
    }
    add(P.helmet, [0, 0.33, 0.07], [0.04, 0.03, 0.05], black); // strobe
    add(P.helmet, [0, 0.34, 0.07], [0.016, 0.01, 0.016], glow);
    add(P.helmet, [0, 0.25, 0.165], [0.13, 0.07, 0.04], pouch); // counterweight pouch
    add(P.helmet, [0, 0.265, -0.155], [0.06, 0.05, 0.03], metal); // night-vision mount
  }
  if (kit === 0 || kit === 3) {
    // Four-tube night vision flipped up on the mount.
    add(P.helmet, [0, 0.3, -0.175], [0.13, 0.035, 0.05], black);
    for (const x of [-0.05, -0.017, 0.017, 0.05]) add(P.helmet, [x, 0.33, -0.18], [0.03, 0.06, 0.03], black);
  } else if (kit === 1) {
    // Goggles pushed up on the helmet's brow.
    add(P.helmet, [0, 0.215, -0.152], [0.22, 0.055, 0.03], black);
    add(P.helmet, [0, 0.215, -0.168], [0.17, 0.035, 0.006], new Color(0xd88a2a));
  }
  if (kit === 2 || kit === 3) {
    // Balaclava: only the eyes show.
    add(P.head, [0, 0.07, F - 0.015], [0.2, 0.13, 0.02], black);
    add(P.head, [0, 0.215, F - 0.012], [0.2, 0.05, 0.016], black);
    for (const s of [-1, 1]) add(P.head, [s * 0.1, 0.12, -0.03], [0.012, 0.24, 0.2], black);
  } else if (kit === 4) {
    // A wrap over the mouth and nose, and ballistic glasses.
    add(P.head, [0, 0.085, F - 0.02], [0.215, 0.11, 0.03], new Color(0x8a7d62));
    add(P.head, [0, 0.06, -0.02], [0.23, 0.07, 0.22], new Color(0x7a6d52));
    add(P.head, [0, 0.152, F - 0.018], [0.18, 0.035, 0.008], black);
  }
  if (kit === 5) {
    // Soft cap with its peak, headset over it, and shooting glasses.
    add(P.head, [0, 0.2, -0.155], [0.2, 0.012, 0.09], kitDark);
    for (const s of [-1, 1]) add(P.head, [s * 0.112, 0.14, 0], [0.045, 0.095, 0.085], black);
    add(P.head, [0, 0.27, 0], [0.04, 0.012, 0.28], black); // headset band
    add(P.head, [0, 0.152, F - 0.018], [0.18, 0.035, 0.008], new Color(0x3a2a18));
  }
  // The rifle: a slimmer receiver with a stock, pistol grip, curved magazine, handguard, barrel and an optic.
  const gun = new Color(0x1c1d1f);
  const gunDark = new Color(0x101112);
  add(P.rifle, [0, -0.005, 0.2], [0.045, 0.09, 0.17], kit % 2 ? gun : new Color(0x6e6048)); // stock
  add(P.rifle, [0, 0.0, 0.11], [0.022, 0.022, 0.06], gunDark); // buffer tube
  add(P.rifle, [0, -0.07, 0.04], [0.032, 0.08, 0.04], gunDark); // pistol grip
  add(P.rifle, [0, -0.085, -0.08], [0.032, 0.1, 0.055], gunDark); // magazine
  add(P.rifle, [0, -0.13, -0.095], [0.032, 0.05, 0.05], gunDark);
  add(P.rifle, [0, 0.01, -0.33], [0.055, 0.055, 0.2], kit % 2 ? new Color(0x3d4230) : gun); // handguard
  add(P.rifle, [0, 0.015, -0.5], [0.02, 0.02, 0.16], gunDark); // barrel
  add(P.rifle, [0, 0.02, -0.585], [0.03, 0.03, 0.04], gunDark); // muzzle device
  add(P.rifle, [0, 0.075, -0.06], [0.04, 0.045, 0.1], gunDark); // optic
  add(P.rifle, [0, 0.075, -0.112], [0.03, 0.03, 0.004], new Color(0x6a3a2a)); // its lens
  add(P.rifle, [-0.035, 0.01, -0.36], [0.02, 0.03, 0.06], black); // light
  const bulk = PARTS.map((_, i) => {
    if (i === P.rifle) return new Vector3(0.75, 0.65, 0.55);
    if (i === P.torso) return new Vector3(1.04, 1, 1.05);
    if (i === P.helmet && kit === 5) return new Vector3(0.82, 0.55, 0.85); // a cap, not a helmet
    return ONE;
  });
  return { ...STANDARD, bulk, extras: [...face(style), ...extras] };
}
