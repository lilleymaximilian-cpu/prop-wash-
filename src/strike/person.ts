import { HitBox } from './hitbox';
import RAPIER from '@dimforge/rapier3d-compat';
import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { config } from '../config';
import { footHeight, pavedHeight } from '../world/roads';
import { drawnHeight, terrainHeight } from '../world/terrain';
import { HIP, JUMPER_PARTS, KNEEL_DROP, P, PARTS, newAngles, partMatrix, placeBox, pose, smokeDrinkLift, solve, type PartColour, type PoseKind } from './humanoid';
import {
  CAMO, COAT_BLUE, COAT_GREY, HOODIE_GREY, SCRANGINI_CARGO, SCRANGINI_HOODIE, SCRANGINI_SKIN, SCRANGINI_WELLY, SPECIAL_COAT, SPECIAL_SKIN,
  bossFigure, charvaFigure, gluttonFigure, GLUTTON_BLACK, GLUTTON_BLUE, GLUTTON_HAIR, CHARVA_BLACK, civilianFigure, TALL_HAIR, hoodieFigure, scranginiFigure, soldierFigure, specialFigure, withFace, type FaceStyle, type Figure, type Outfit,
} from './figure';
import type { PartRenderer } from './partRenderer';

/** How far the hips come down from standing height to sit on a chair (the post's y is the floor). */
const SIT_DROP = 0.45;

/**
 * Who someone is:
 *   enemy     armed soldier, worth points
 *   civilian  unarmed bystander, counted as a civilian casualty (no points)
 *   vip       unarmed high-value target in a rainbow jumper, worth extra points
 *   special   the special target outside the off-licence: short and stocky,
 *             long black coat, smoking and drinking; worth the most
 *   gremlin   a second special target: blond, green jumper, walking about
 *             downtown with a small white dog in his arms (see dog.ts)
 *   hoodie    a third: blue and grey rain jacket over a grey hoodie with the
 *             hood up, headphones and a rucksack, eyes on his phone
 *   scrangini a fourth: light blue skin, red mohawk, black aviators, black
 *             hoodie with a car on it, cargo trousers and wellies; hangs
 *             about by the supercars outside Banjo's house
 */
export type Side = 'enemy' | 'civilian' | 'vip' | 'special' | 'gremlin' | 'hoodie' | 'scrangini' | 'charva' | 'boss' | 'glutton';

/**
 * Where a person is. `y` is an absolute floor height (a watchtower platform,
 * a balcony); without it they stand on the terrain.
 *   guard   stands at a spot facing `heading`, looking around (`act` to smoke, or smoke and drink)
 *   patrol  walks back and forth between a and b
 *   crew    rides in a vehicle (positioned by the vehicle each frame)
 */
export type Post =
  | { kind: 'guard'; side: Side; x: number; z: number; y?: number; heading: number; act?: 'smoke' | 'smokeDrink' | 'chat' | 'lean' | 'call' | 'sit'; lethal?: boolean; wear?: Wear }
  | { kind: 'patrol'; side: Side; a: [number, number]; b: [number, number]; y?: number; lethal?: boolean; jog?: boolean; wear?: Wear }
  | { kind: 'crew'; side: Side };

/** Clothes for a job (civilians only): the two sides on the cage pitch, their keepers and referee, the garage's cashier, the bank's staff, the workshop's mechanics. */
export type Wear = 'red' | 'green' | 'keeperA' | 'keeperB' | 'ref' | 'cashier' | 'teller' | 'manager' | 'security' | 'mechanic';

/** Half-size townspeople: how often, and how big. */
const SMALL_CHANCE = 0.14;
const SMALL_SCALE = 0.62;

const SKIN = [0xe0b896, 0xc69a72, 0x9a6b4a, 0x6b4630];
const UNIFORM: Record<PartColour, number> = {
  uniform: 0x59603a,
  vest: 0x464b2b,
  skin: 0,
  helmet: 0x3e4328,
  boot: 0x3a3e27,
  rifle: 0x1a1a1a,
};
const SHIRTS = [0x3d5a80, 0x9c2f2f, 0xd8d4c8, 0x2f6b4a, 0x6b4f8a, 0xc98b2b, 0x333338, 0x7a8a99];
const TROUSERS = [0x2b3445, 0x4a3d2e, 0x5c5c5c, 0x1f2328, 0x6d6450];
const HAIR = [0x2a1d14, 0x4a3020, 0x111111, 0x8a6a3a, 0x9a9a9a];
const DYED_HAIR = [0xff4fb3, 0x3fa9ff, 0x46e06a, 0xa04fff, 0xff8a2a];
const EYES = [0x4a2f1c, 0x2e1d12, 0x3f6a8a, 0x5a7040, 0x6b5a3a];
const LIPSTICK = [0xb0283c, 0x8c2a4a, 0xc2506a];
const GREMLIN_SKIN = 0xe8c4a8;
const HOODIE_SKIN = 0xd8b090;
const GREMLIN_HAIR = 0xe3c46a;
const RAINBOW = [0xe0302c, 0xf28a1e, 0xf4d63a, 0x3fae4a, 0x2f6fd0, 0x7a3fb0];
/** Zombie mode: an infected person's skin goes towards this. */
const SICK_SKIN = new Color(0x8fa070);
/** Blast-soaked parts are tinted towards this. */
const BLOOD = new Color(0x5a0808);

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] ?? list[0]!;

/** A person's look: colour bands per part, and their face (and a soldier's kit, see soldierFigure). */
interface Look {
  bands: number[][];
  face: FaceStyle | null;
  kit?: number;
  /** An ordinary civilian's extras and build (see civilianFigure). */
  outfit?: Outfit;
  /** An older person: walks more slowly. */
  old?: boolean;
}

const TOPS = [...SHIRTS, 0x8a1c2b, 0x1d4e5c, 0xe0d9b8, 0x5a7a3a, 0xb05a8a, 0x4f5f7a, 0xd06a3a, 0x8fb0c8, 0x2a2a2e, 0xe8e4dc];
const JACKETS = [0x23262b, 0x3a4250, 0x5a4632, 0x2f3f2a, 0x6a1f24, 0x1f2f4a, 0x7a7266, 0x9a8a6a];
const SHOES = [0xf0f0ec, 0x1a1a1c, 0x5a3a24, 0x2c4a7a, 0x8a2a2a, 0x9a9a9a];
const HATS = [0x1a1a1c, 0x2f4a7a, 0x8a1c1c, 0x3a5a2a, 0xc98b2b, 0x7a7a7a, 0xe8e4dc, 0x5a2a6a];
const BAGS = [0x1a1a1c, 0x2a3a5a, 0x6a4a2a, 0x8a2a3a, 0x3a5a3a, 0xc8c2b0];
const HI_VIS = [0xf2e125, 0xff7a1a];
const chance = (p: number) => Math.random() < p;

/**
 * An ordinary civilian's clothes: one of several styles (T-shirt and jeans,
 * hoodie and joggers, a striped top, a dress, shorts, a suit, a long coat or
 * work gear in hi-vis), with shoes, and an Outfit of extras and build.
 */
function civilianLook(skin: number): Look {
  let hairColour = pick(HAIR);
  let bald = chance(0.08);
  const shoe = pick(SHOES);
  let top = pick(TOPS);
  let sleeves = top;
  let lower = pick(TROUSERS);
  let shins: number[] = [shoe, lower, lower, lower];
  let pelvis = lower;
  let torso = [top];
  let forearm = chance(0.4) ? [skin] : [skin, top, top, top];
  let hiVis = false;
  let tie: number | null = null;
  let old = false;
  const style = pick(['tee', 'tee', 'hoodie', 'stripes', 'dress', 'shorts', 'suit', 'coat', 'work', 'sport', 'gilet', 'elderly', 'elderly'] as const);
  switch (style) {
    case 'hoodie':
      lower = chance(0.5) ? 0x2a2a2e : 0x6a6a6e;
      pelvis = lower;
      shins = [shoe, lower, lower, lower];
      forearm = [skin, top, top, top];
      break;
    case 'stripes': {
      const b = chance(0.5) ? 0xf0eee6 : pick(TOPS);
      torso = [top, b, top, b, top, b];
      sleeves = top;
      break;
    }
    case 'dress':
      pelvis = top;
      shins = [shoe, skin, skin, skin];
      lower = top; // the skirt comes down over the thighs
      break;
    case 'shorts':
      shins = [shoe, chance(0.6) ? 0xf0f0ec : skin, skin, skin];
      forearm = [skin];
      break;
    case 'suit': {
      const suit = pick([0x1f2328, 0x2b3445, 0x3a3a3e, 0x4a4036]);
      top = sleeves = lower = pelvis = suit;
      torso = [suit];
      forearm = [skin, suit, suit, suit];
      shins = [0x141414, suit, suit, suit];
      tie = pick([0x8a1c2b, 0x1d4e5c, 0x2f3f6a, 0x6a5a2a]);
      break;
    }
    case 'coat': {
      const coat = pick(JACKETS);
      top = sleeves = coat;
      torso = [coat];
      forearm = [skin, coat, coat, coat];
      pelvis = coat;
      break;
    }
    case 'work': {
      const vis = pick(HI_VIS);
      torso = [vis];
      sleeves = chance(0.5) ? vis : 0x2a2a2e;
      forearm = [sleeves];
      lower = pick([0x2b3445, 0x3a3a3e, 0x4a3d2e]);
      pelvis = lower;
      shins = [0x2a2018, lower, lower, lower];
      hiVis = true;
      break;
    }
    case 'sport': {
      // A matching tracksuit with white trainers.
      const c = pick([0x1a2a5a, 0x2a2a2e, 0x6a1a2a, 0x2a5a3a, 0x8a8a8e, 0x5a2a6a]);
      top = sleeves = lower = pelvis = c;
      torso = [c, c, 0xf0f0ec, c];
      forearm = [skin, c, c, c];
      shins = [0xf0f0ec, c, c, c];
      break;
    }
    case 'gilet': {
      // A puffer body warmer over a long-sleeved top.
      const g = pick([0x1a1a1e, 0x2a3a5a, 0xc84a1a, 0x3a4a2a, 0x8a1c2b]);
      torso = [g, g, g, g, g];
      break;
    }
    case 'elderly': {
      // Grey hair, a cardigan, slacks and sensible shoes; walks more slowly.
      old = true;
      hairColour = pick([0xc8c8c4, 0xdedcd8, 0x9a9a98, 0xb0aca4]);
      bald = chance(0.25);
      const cardi = pick([0x8a6a4a, 0x6a5a4a, 0x5a6a5a, 0xb8a888, 0x7a3a3a]);
      top = sleeves = cardi;
      torso = [cardi];
      forearm = [skin, cardi, cardi, cardi];
      lower = pelvis = pick([0x4a4a50, 0x5a4a3a, 0x6a6458]);
      shins = [0x2a2018, lower, lower, lower];
      break;
    }
  }
  const face = randomFace('civilian', skin, hairColour);
  const upper = style === 'coat' ? [lower, lower, top] : [lower];
  const bands = PARTS.map((_, i) => {
    switch (i) {
      case P.head: return [skin];
      case P.helmet: return [bald ? new Color(skin).multiplyScalar(0.95).getHex() : hairColour];
      case P.torso: return torso;
      case P.armUL: case P.armUR: return [sleeves];
      case P.armLL: case P.armLR: return forearm;
      case P.pelvis: return [pelvis];
      case P.legUL: case P.legUR: return upper;
      case P.legLL: case P.legLR: return shins;
      default: return [lower];
    }
  });
  const hat = style === 'work' ? (chance(0.5) ? 'beanie' : 'cap') : chance(0.3) ? pick(['cap', 'beanie', 'bobble'] as const) : 'none';
  const outfit: Outfit = {
    hat,
    hatColour: style === 'work' && hat === 'beanie' ? 0xff7a1a : pick(HATS),
    hair: bald
      ? 'short'
      : style === 'dress' || chance(0.3)
        ? pick(['long', 'long', 'ponytail', 'bun', 'bob', 'braids', 'curly', 'afro', 'topknot'] as const)
        : pick(['short', 'short', 'short', 'fringe', 'quiff', 'spiky', 'curly', 'afro', 'mohawk', 'bun'] as const),
    hairColour,
    bag: style === 'suit' ? (chance(0.5) ? 'shoulder' : 'none') : chance(0.45) ? pick(['backpack', 'shoulder', 'carrier'] as const) : 'none',
    bagColour: pick(BAGS),
    scarf: style === 'coat' || chance(0.1) ? pick(HATS) : null,
    hiVis,
    tie,
    wide: 0.9 + Math.random() * 0.25,
    tall: old ? 0.9 + Math.random() * 0.06 : 0.93 + Math.random() * 0.14,
  };
  // About one townsperson in seven is half the size of everyone else.
  if (!old && chance(SMALL_CHANCE)) {
    outfit.tall *= SMALL_SCALE;
    outfit.wide *= SMALL_SCALE;
  }
  if (TALL_HAIR.includes(outfit.hair)) outfit.hat = 'none';
  if (old) {
    outfit.hat = chance(0.5) ? 'cap' : 'none';
    outfit.hatColour = pick([0x4a4036, 0x3a3a3e, 0x5a5048]);
    outfit.hair = 'short';
    outfit.bag = chance(0.4) ? 'carrier' : 'none';
  }
  return { bands, face, outfit, old };
}

/** Someone dressed for what they do (see Wear), of ordinary build. */
function workLook(skin: number, wear: Wear): Look {
  const look = civilianLook(skin);
  const hair = pick(HAIR);
  const kit = (shirt: number, shorts: number, sock: number, sleeve = [skin]) =>
    ({ torso: [shirt], arm: [shirt], fore: sleeve, hips: [shorts], thigh: [skin, shorts, shorts], shin: [0x16171a, sock, sock, skin] });
  const suit = (top: number[], arm: number, trousers: number) =>
    ({ torso: top, arm: [arm], fore: [skin, arm, arm, arm], hips: [trousers], thigh: [trousers], shin: [0x141414, trousers, trousers, trousers] });
  const c = {
    red: () => kit(0xc4252b, 0xf0f0ec, 0xc4252b),
    green: () => kit(0x1f7a48, 0x16201b, 0x1f7a48),
    keeperA: () => kit(0xf0b429, 0x1a1a1c, 0xf0b429, [0xf0f0ec, 0xf0b429, 0xf0b429, 0xf0b429]),
    keeperB: () => kit(0x3f7fd0, 0x1a1a1c, 0x3f7fd0, [0xf0f0ec, 0x3f7fd0, 0x3f7fd0, 0x3f7fd0]),
    ref: () => kit(0x17181b, 0x17181b, 0x17181b),
    teller: () => suit([0x1f3a32, 0x1f3a32, 0x1f3a32, 0xeceae4, 0xeceae4], 0xeceae4, 0x23262a),
    manager: () => suit([0x2a2f3c], 0x2a2f3c, 0x2a2f3c),
    security: () => suit([0x1d2a3a, 0x1d2a3a, 0xdfe5ea, 0xdfe5ea], 0xdfe5ea, 0x1a2230),
    mechanic: () => suit([0x2b3b57, 0x2b3b57, 0x2b3b57, 0x2b3b57, 0x2b3b57], 0x2b3b57, 0x27344c),
    cashier: () => suit([0xc4252b, 0xc4252b, 0xc4252b, 0xc4252b, 0xeceae4], 0xc4252b, 0x23262a),
  }[wear]();
  const bands = PARTS.map((_, i) => {
    switch (i) {
      case P.head: return [skin];
      case P.helmet: return [hair];
      case P.torso: return c.torso;
      case P.armUL: case P.armUR: return c.arm;
      case P.armLL: case P.armLR: return c.fore;
      case P.pelvis: return c.hips;
      case P.legUL: case P.legUR: return c.thigh;
      default: return c.shin;
    }
  });
  const face = { ...randomFace('civilian', skin, hair), lips: undefined };
  const office = wear === 'cashier' || wear === 'teller' || wear === 'manager' || wear === 'security' || wear === 'mechanic';
  if (!office) face.glasses = false;
  const outfit: Outfit = {
    ...look.outfit!, hat: wear === 'security' ? 'cap' : 'none', hatColour: 0x1a2230, bag: 'none', scarf: null, hiVis: false,
    tie: wear === 'teller' ? 0xc79a3f : wear === 'manager' ? 0x7a2430 : wear === 'security' ? 0x1a2230 : null, hairColour: hair,
    hair: office ? pick(['short', 'short', 'fringe'] as const) : pick(['short', 'short', 'quiff', 'curly', 'spiky', 'fringe'] as const),
    wide: 0.94 + Math.random() * 0.12, tall: 0.95 + Math.random() * 0.1,
  };
  return { bands, face, outfit };
}

/** A random face for this skin and hair. Soldiers get more stubble and beards, never lipstick. */
function randomFace(side: Side, skin: number, hair: number, brow?: number): FaceStyle {
  const r = Math.random();
  const beard: FaceStyle['beard'] =
    side === 'enemy'
      ? r < 0.35 ? 'stubble' : r < 0.55 ? 'full' : r < 0.7 ? 'moustache' : 'none'
      : r < 0.15 ? 'stubble' : r < 0.25 ? 'full' : r < 0.32 ? 'moustache' : 'none';
  const lipstick = side !== 'enemy' && beard === 'none' && Math.random() < 0.3;
  return {
    skin,
    hair,
    brow,
    eyes: pick(EYES),
    beard,
    glasses: side !== 'enemy' && Math.random() < 0.25,
    lips: lipstick ? pick(LIPSTICK) : undefined,
  };
}

/** Colour bands for every part (one colour for a plain part, several for stripes, bottom to top) and a face. */
function dress(side: Side, wear?: Wear): Look {
  if (side === 'special') {
    // Long black coat (see figure.ts for its shape), black hair, dark trousers and shoes.
    const bands = PARTS.map((_, i) => {
      switch (i) {
        case P.head: return [SPECIAL_SKIN];
        case P.helmet: return [0x0d0d0d];
        case P.legLL: case P.legLR: return [0x26262a];
        default: return [SPECIAL_COAT];
      }
    });
    return { bands, face: null }; // her face is part of specialFigure()
  }
  const skin = pick(SKIN);
  if (side === 'hoodie') {
    // Jacket: blue body, grey shoulder panels and upper sleeves; black joggers, white trainers.
    const bands = PARTS.map((_, i) => {
      switch (i) {
        case P.head: return [HOODIE_SKIN];
        case P.helmet: return [HOODIE_GREY];
        case P.torso: return [COAT_BLUE, COAT_BLUE, COAT_BLUE, COAT_GREY];
        case P.armUL: case P.armUR: return [COAT_BLUE, COAT_GREY];
        case P.armLL: case P.armLR: return [HOODIE_SKIN, COAT_BLUE, COAT_BLUE, COAT_BLUE];
        case P.pelvis: return [COAT_BLUE];
        case P.legLL: case P.legLR: return [0xeeeeea, 0x1d1d20, 0x1d1d20, 0x1d1d20];
        default: return [0x1d1d20];
      }
    });
    return { bands, face: { skin: HOODIE_SKIN, hair: 0x2a1d14, eyes: 0x4a2f1c, beard: 'stubble', glasses: false } };
  }
  if (side === 'glutton') {
    // Blue and black puffer, jeans, white trainers; blond.
    const jeans = 0x34507a;
    const bands = PARTS.map((_, i) => {
      switch (i) {
        case P.head: return [GREMLIN_SKIN];
        case P.helmet: return [GLUTTON_HAIR];
        case P.torso: return [GLUTTON_BLACK, GLUTTON_BLUE, GLUTTON_BLUE, GLUTTON_BLACK];
        case P.armUL: case P.armUR: return [GLUTTON_BLUE, GLUTTON_BLACK];
        case P.armLL: case P.armLR: return [GREMLIN_SKIN, GLUTTON_BLACK, GLUTTON_BLUE, GLUTTON_BLUE];
        case P.legLL: case P.legLR: return [0xeeeeea, jeans, jeans, jeans];
        default: return [jeans];
      }
    });
    return { bands, face: { skin: GREMLIN_SKIN, hair: GLUTTON_HAIR, eyes: 0x3f6a8a, beard: 'none', glasses: false } };
  }
  if (side === 'boss') {
    // The shopkeeper: white shirt, navy body warmer, grey trousers, black shoes.
    const bands = PARTS.map((_, i) => {
      switch (i) {
        case P.head: return [skin];
        case P.helmet: return [0x1a120c];
        case P.torso: return [0x24304a, 0x24304a, 0x24304a, 0xeeeeea];
        case P.armUL: case P.armUR: return [0xeeeeea];
        case P.armLL: case P.armLR: return [skin, 0xeeeeea, 0xeeeeea, 0xeeeeea];
        case P.legLL: case P.legLR: return [0x141414, 0x4a4a50, 0x4a4a50, 0x4a4a50];
        default: return [0x4a4a50];
      }
    });
    return { bands, face: { skin, hair: 0x1a120c, eyes: 0x3a2a1c, beard: 'full', glasses: true } };
  }
  if (side === 'charva') {
    // Black hoodie, black gloves, full black tracksuit, white trainers.
    const bands = PARTS.map((_, i) => {
      switch (i) {
        case P.head: return [skin];
        case P.armLL: case P.armLR: return [CHARVA_BLACK];
        case P.legLL: case P.legLR: return [0xf2f2ee, CHARVA_BLACK, CHARVA_BLACK, CHARVA_BLACK];
        default: return [CHARVA_BLACK];
      }
    });
    return { bands, face: { skin, hair: 0x1a120c, eyes: 0x3a2a1c, beard: Math.random() < 0.5 ? 'stubble' : 'none', glasses: false } };
  }
  if (side === 'scrangini') {
    // Black hoodie, charcoal cargos, green wellies; the shaved head is a shade darker than the skin.
    const bands = PARTS.map((_, i) => {
      switch (i) {
        case P.head: return [SCRANGINI_SKIN];
        case P.helmet: return [0x7ab0d2];
        case P.torso: case P.armUL: case P.armUR: return [SCRANGINI_HOODIE];
        case P.armLL: case P.armLR: return [SCRANGINI_SKIN, SCRANGINI_HOODIE, SCRANGINI_HOODIE, SCRANGINI_HOODIE];
        case P.legLL: case P.legLR: return [SCRANGINI_WELLY, SCRANGINI_WELLY, SCRANGINI_WELLY, SCRANGINI_CARGO];
        default: return [SCRANGINI_CARGO];
      }
    });
    return { bands, face: { skin: SCRANGINI_SKIN, hair: 0xd81c1c, eyes: 0x2a2a2a, beard: 'none', glasses: false } };
  }
  if (side === 'gremlin') {
    // Blond, green jumper, blue jeans, white trainers.
    const jumper = 0x3d7a3a;
    const bands = PARTS.map((_, i) => {
      switch (i) {
        case P.head: return [GREMLIN_SKIN];
        case P.helmet: return [GREMLIN_HAIR];
        case P.torso: case P.armUL: case P.armUR: case P.armLL: case P.armLR: return [jumper];
        case P.legLL: case P.legLR: return [0xe8e6e0, 0x2f4a6e, 0x2f4a6e, 0x2f4a6e];
        default: return [0x2f4a6e];
      }
    });
    return { bands, face: { skin: GREMLIN_SKIN, hair: GREMLIN_HAIR, brow: 0xb89a50, eyes: 0x3f6a8a, beard: 'none', glasses: false } };
  }
  if (side === 'enemy') {
    // Camouflage in blotches (stripes of the pattern's colours, a different run on each part), with a
    // small per-soldier shade so a squad doesn't look cloned; the helmet in a cover of the same.
    const shade = 0.9 + Math.random() * 0.2;
    const camo = (n: number) => Array.from({ length: n }, () => new Color(pick(CAMO)).multiplyScalar(shade).getHex());
    const bands = PARTS.map((p, i) => {
      if (p.colour === 'skin') return [skin];
      if (p.colour === 'rifle') return [UNIFORM.rifle];
      if (i === P.helmet) return camo(2);
      if (i === P.legLL || i === P.legLR) return [0x9a8560, ...camo(3)];
      return camo(i === P.torso ? 5 : 3);
    });
    return { bands, face: randomFace(side, skin, pick(HAIR.slice(0, 4))), kit: Math.floor(Math.random() * 6) };
  }
  if (side === 'civilian') return wear ? workLook(skin, wear) : civilianLook(skin);
  const shirt = pick(SHIRTS);
  const trousers = pick(TROUSERS);
  const hair = side === 'vip' ? pick(DYED_HAIR) : pick(HAIR);
  const shortSleeves = Math.random() < 0.4;
  // VIPs' brows stay a natural colour under the dyed hair.
  const face = randomFace(side, skin, hair, side === 'vip' ? pick(HAIR.slice(0, 4)) : undefined);
  const bands = PARTS.map((_, i) => {
    // The jumper's stripes run on from the shoulder to the cuff; the hands are bare.
    if (side === 'vip' && (i === P.armLL || i === P.armLR)) return [skin, skin, RAINBOW[0]!, RAINBOW[0]!, RAINBOW[1]!, RAINBOW[2]!];
    if (side === 'vip' && (i === P.armUL || i === P.armUR)) return [RAINBOW[3]!, RAINBOW[4]!, RAINBOW[5]!];
    if (side === 'vip' && JUMPER_PARTS.has(i)) return RAINBOW;
    switch (i) {
      case P.head: return [skin];
      case P.helmet: return [hair];
      case P.torso: case P.armUL: case P.armUR: return [shirt];
      case P.armLL: case P.armLR: return [shortSleeves ? skin : shirt];
      case P.legLL: case P.legLR: return [Math.random() < 0.5 ? trousers : 0x2a2a2a];
      default: return [trousers];
    }
  });
  return { bands, face };
}

/** Where feet go: on top of the road or pavement, or the bare ground. */
const footing = (x: number, z: number) => footHeight(x, z);

const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const q = new Quaternion();
const m = new Matrix4();
const tmp = new Vector3();
const hand = new Vector3();
const propQ = new Quaternion();
const tilt = new Quaternion();
const X = new Vector3(1, 0, 0);
const propScale = new Vector3();
const prop = new Matrix4();

/** Props for the smoke-and-drink pose: a can of beer (green, gold band, silver top) and a cigarette. */
const CAN = { size: [0.068, 0.122, 0.068] as const, colour: new Color(0x2f6b3a) };
const CAN_BAND = { size: [0.07, 0.03, 0.07] as const, colour: new Color(0xd4a634) };
const CAN_TOP = { size: [0.062, 0.008, 0.062] as const, colour: new Color(0xc9ced2) };
const CIGARETTE = { size: [0.012, 0.012, 0.085] as const, colour: new Color(0xf2efe6) };
const PHONE = { size: [0.075, 0.15, 0.012] as const, colour: new Color(0x111114) };
const SCREEN = { size: [0.064, 0.13, 0.004] as const, colour: new Color(0xbfe4ff) };
const EMBER = { size: [0.014, 0.014, 0.014] as const, colour: new Color(0xff6a1a) };
/** Scrangini's sword, in his left hand: pommel, grip, a red crossguard and a long steel blade, as boxes on the forearm (y down the arm). */
const KNIFE: { at: [number, number, number]; size: [number, number, number]; colour: Color }[] = [
  { at: [0, -0.33, -0.04], size: [0.03, 0.03, 0.1], colour: new Color(0x111111) }, // handle
  { at: [0, -0.33, -0.15], size: [0.008, 0.035, 0.13], colour: new Color(0xd8dce2) }, // blade
];
/** Charva: how close you have to be for them to come for you, how fast they run, and when they stab. */
const CHARVA_SPOT = 12;
const CHARVA_GIVE_UP = 22;
const CHARVA_SPEED = 4.8;
const CHARVA_REACH = 1.2;
const CHARVA_REST = 6;
const SWORD: { at: [number, number, number]; size: [number, number, number]; colour: Color }[] = [
  { at: [0, -0.255, -0.02], size: [0.045, 0.04, 0.045], colour: new Color(0xd81c1c) }, // pommel
  { at: [0, -0.34, -0.02], size: [0.032, 0.14, 0.032], colour: new Color(0x161618) }, // grip
  { at: [0, -0.425, -0.02], size: [0.17, 0.026, 0.045], colour: new Color(0xd81c1c) }, // crossguard
  { at: [0, -0.8, -0.02], size: [0.045, 0.72, 0.012], colour: new Color(0xc9ced4) }, // blade
  { at: [0, -0.8, -0.02], size: [0.008, 0.7, 0.016], colour: new Color(0x8a9098) }, // fuller down the middle
  { at: [0, -1.175, -0.02], size: [0.026, 0.04, 0.012], colour: new Color(0xe2e6ea) }, // tip
];

/**
 * Where a soldier in a fight has been told to be (see fighters.ts): run to
 * (x, z), then kneel behind the cover there facing `face` (degrees), or stand
 * up out of it to shoot ('peek'), or just walk back to his post ('walk').
 */
export interface Order {
  x: number;
  z: number;
  face: number;
  stance: 'run' | 'walk' | 'hide' | 'peek';
}

/** Running speed of a soldier dashing between cover (m/s). */
const RUN_SPEED = 3.8;
/** A bystander running from a killing: quick, but well short of a sprinting pilot (6.8). */
const FLEE_SPEED = 3.6;
/** How long they keep running (s), give or take a bit each time. */
const FLEE_TIME = 7;
/**
 * Asks whether something solid stands in the way `dist` m ahead of `from`
 * along `dir` (set by StrikeWorld), so bystanders run round buildings, not through them.
 */
let blockedAhead: (from: Vector3, dir: Vector3, dist: number) => boolean = () => false;
export function setBlockedAhead(fn: typeof blockedAhead): void {
  blockedAhead = fn;
}
/** Finds the solid floor just under a point (set by StrikeWorld), for yards, paths and steps laid over the ground. */
let floorUnder: (at: Vector3) => number = () => NaN;
export function setFloorUnder(fn: typeof floorUnder): void {
  floorUnder = fn;
}
/** The highest step up from the bare ground that people take (m). */
const STEP_UP = 0.35;
const fleeDir = new Vector3();
const eye = new Vector3();

/** A soldier, civilian or VIP: posed with forward kinematics while alive (see humanoid.ts). */
export class Person {
  alive = true;
  /** Seconds since death (for respawning). */
  deadFor = 0;
  readonly side: Side;
  /** Carries a rifle (soldiers only). */
  readonly armed: boolean;
  /** Body shape relative to the standard figure (see figure.ts). */
  readonly figure: Figure;
  /** World frames of each part's pivot, updated by update() or seat(). */
  readonly frames = PARTS.map(() => new Matrix4());
  /** How fast they're moving (m/s), kept up to date by StrikeWorld: carried into the fall if they're killed. */
  readonly velocity = new Vector3();
  /** Current colour bands per part (bloodied on death). */
  readonly paint: Color[][];
  /** Collider handle of the hit capsule, or −1 for crew (the vehicle's collider covers them). */
  readonly handle: number;

  private readonly basePaint: Color[][];
  private readonly angles = newAngles();
  private readonly root = new Matrix4();
  private readonly pos = new Vector3();
  private heading = 0;
  private phase = Math.random() * 6;
  private target = 1;
  private readonly lookSeed = Math.random() * 10;
  /** Scrangini's smoking rhythm (rad), separate from his walk. */
  private smoke = Math.random() * 6;
  /** Some civilians walk along with their eyes on their phone. */
  private readonly onPhone = Math.random() < 0.15;
  private kind: PoseKind = 'stand';
  /** Something to shoot at (the drone), or null. Set by Gunfire. */
  private aimAt: Vector3 | null = null;
  private elevation = 0;
  /**
   * Crew who have got out to fight on foot (see StrikeWorld's dismounts):
   * still alive, but not in their seat, drawn or hittable until they get back in.
   */
  reserve = false;
  /** Orders from fighters.ts (combat zone soldiers only), or null to keep to his post. */
  order: Order | null = null;
  /** In the game on the cage pitch (kickabout.ts): where to run, how fast, and what to watch when he's there. */
  play: { x: number; z: number; speed: number; lookX: number; lookZ: number } | null = null;
  /** Seconds left running away from a killing they saw (bystanders only), 0 when calm. */
  private fleeFor = 0;
  /** Which way they're running (world heading, degrees). */
  private fleeHeading = 0;
  /** Seconds until the next look ahead for walls. */
  private fleeLook = 0;
  /** On screen or close by last frame; time (s) not yet acted on; and whose turn it is (see StrikeWorld). */
  inView = true;
  /** A long way off, so even less so. */
  distant = false;
  owed = 0;
  readonly lot = Math.floor(Math.random() * 3);
  /** Boss only: seconds left with his hands up after being robbed. */
  handsUp = 0;
  private playing = false;
  /** Older people walk more slowly. */
  private startPause(): void {
    const acts: PoseKind[] = ['idle', 'idle', 'call', 'chat', 'smoke'];
    this.pauseAct = acts[Math.floor(Math.random() * acts.length)]!;
    this.pauseFor = this.pauseAct === 'idle' ? 2 + Math.random() * 3 : 4 + Math.random() * 6;
    this.pauseT = 0;
    this.walkLeft = 8 + Math.random() * 22;
  }
  private pace = 0.8 + Math.random() * 0.45;
  /** Ordinary walkers stop now and then: seconds of walking left before the next stop, and of the stop itself. */
  private walkLeft = 6 + Math.random() * 18;
  private pauseFor = 0;
  private pauseAct: PoseKind = 'idle';
  private pauseT = 0;
  /** Charva only: who they're after (your pilot's feet), set each frame by StrikeWorld, or null. */
  prey: Vector3 | null = null;
  /** Charva only: has shouted at you and is coming for you. */
  private chasing = false;
  /** Charva only: seconds before they'll go for you again after a stab. */
  private rest = 0;
  /** Charva only: they shout "Oi" as they set off, and this is called when they stab. */
  onOi: () => void = () => {};
  onStab: () => void = () => {};
  /**
   * Zombie mode: kept out of the world (turned, or taken off as a zombie):
   * not brought back by the respawn timer until the mode lets go.
   */
  held = false;
  /** Zombie mode: how sick they are, 0 healthy to 1 about to turn (slows them, greys their skin). */
  sick = 0;
  /** How far down he is (0 standing, 1 kneeling), eased. */
  private down = 0;
  /** What bullets hit (body capsule and head ball), or null for crew. */
  readonly hitbox: HitBox | null = null;

  constructor(
    world: RAPIER.World,
    readonly post: Post,
  ) {
    this.side = post.side;
    this.armed = post.side === 'enemy';
    const look = dress(post.side, post.kind === 'crew' ? undefined : post.wear);
    this.figure = !look.face
      ? specialFigure()
      : look.kit !== undefined ? soldierFigure(look.face, look.kit)
      : look.outfit ? civilianFigure(look.face, look.outfit)
      : post.side === 'hoodie' ? hoodieFigure(look.face) : post.side === 'scrangini' ? scranginiFigure(look.face) : post.side === 'charva' ? charvaFigure(look.face) : post.side === 'boss' ? bossFigure(look.face) : post.side === 'glutton' ? gluttonFigure(look.face) : withFace(look.face);
    if (look.old) this.pace = 0.55 + Math.random() * 0.1;
    this.basePaint = look.bands.map((bands) => bands.map((c) => new Color(c)));
    this.paint = this.basePaint.map((bands) => bands.map((c) => c.clone()));
    if (post.kind !== 'crew') {
      this.hitbox = new HitBox(world);
      this.handle = this.hitbox.handle;
      // A half-size person gets a half-size target.
      const k = this.figure.build.y;
      if (k < 0.7) this.hitbox.shape(k, this.figure.build.x, k);
    } else this.handle = -1;
    this.revive();
  }

  /** One of the bus's passengers: stood on a pavement, but free to run. */
  busUser = false;
  /** Sat on the bus (busService.ts places them each frame). */
  riding = false;
  /** Down on the floor with their hands on their head, or running for their life as they're marched along (the bank heist). */
  cower = false;
  /** Someone else is moving them about (with stage()): what they do when they're stood still. */
  staged: PoseKind | null = null;
  panicking = false;
  /** Being walked along by the bus's timetable this frame. */
  private marching = false;

  /** Stand (or walk, having come `moved` m since last frame) at a spot: the bus's passengers, on and off. */
  stage(x: number, y: number, z: number, heading: number, moved: number): void {
    const p = this.post;
    if (p.kind === 'guard') {
      p.x = x;
      p.y = y;
      p.z = z;
      p.heading = heading;
    } else if (!this.staged) return;
    this.pos.set(x, y, z);
    this.heading = heading;
    this.marching = moved > 0;
    this.phase += moved * 3.2;
    if (this.riding) this.hitbox?.setEnabled(true);
    this.riding = false;
  }

  /** Sat on the bus at `hip` (bus coordinates). */
  ride(bus: Matrix4, hip: [number, number, number]): void {
    if (!this.riding) this.hitbox?.setEnabled(false);
    this.riding = true;
    this.marching = false;
    this.order = null;
    this.fleeFor = 0;
    this.seat(bus, hip, 'sit');
    this.pos.setFromMatrixPosition(this.root);
  }

  /** Back to the post, alive and unhurt. */
  revive(): void {
    this.alive = true;
    this.reserve = false;
    this.staged = null;
    this.marching = false;
    this.order = null;
    this.fleeFor = 0;
    this.chasing = false;
    this.rest = 0;
    this.down = 0;
    this.deadFor = 0;
    this.paint.forEach((bands, i) => bands.forEach((c, j) => c.copy(this.basePaint[i]![j]!)));
    this.sick = 0;
    this.hitbox?.setEnabled(true);
    const p = this.post;
    if (p.kind === 'guard') {
      this.pos.set(p.x, p.y ?? footing(p.x, p.z), p.z);
      this.felt.x = NaN;
      this.heading = p.heading;
    } else if (p.kind === 'patrol') {
      this.pos.set(p.a[0], p.y ?? 0, p.a[1]);
      this.target = 1;
    }
  }

  /** A walker's position and which end it's heading for (1 = b), for co-op sync; null for everyone else. */
  walkState(): [number, number, number] | null {
    return this.post.kind === 'patrol' && this.alive ? [this.pos.x, this.pos.z, this.target] : null;
  }

  /** Co-op: follow the host's copy of this walker if it has drifted more than a step or turned round. */
  followSync(x: number, z: number, toB: number): void {
    if (this.post.kind !== 'patrol' || !this.alive || this.fleeFor > 0 || this.chasing) return;
    if (toB !== this.target || Math.hypot(x - this.pos.x, z - this.pos.z) > 1.5) {
      this.pos.x = x;
      this.pos.z = z;
      this.target = toB;
    }
  }

  /**
   * A soldier who's just got out of a vehicle: standing at (x, z) facing
   * `heading` (deg), alive, then running to (tx, tz) to fight from.
   */
  deploy(x: number, z: number, heading: number, tx: number, tz: number): void {
    const p = this.post;
    if (p.kind !== 'guard') return;
    p.x = x;
    p.z = z;
    p.heading = heading;
    this.revive();
    this.order = { x: tx, z: tz, face: heading, stance: 'run' };
  }

  /** Ordinary bystanders (civilians and VIPs) on the ground run from a killing they see. Soldiers and the special targets don't. */
  get skittish(): boolean {
    const p = this.post;
    return this.alive && (this.side === 'civilian' || this.side === 'vip') && p.kind !== 'crew' && !this.riding && (p.y === undefined || this.busUser);
  }

  /** Zombie mode: show how sick they are (0–1): skin going grey-green, then blotched. */
  sicken(level: number): void {
    this.sick = level;
    const skin = this.basePaint[P.head]![0]!.getHex();
    const ill = SICK_SKIN;
    this.paint.forEach((bands, i) =>
      bands.forEach((c, j) => {
        const base = this.basePaint[i]![j]!;
        c.copy(base);
        if (base.getHex() === skin) c.lerp(ill, Math.min(1, level * 0.85));
      }),
    );
  }

  /** Zombie mode: run to (x, z), a front door to shelter behind. */
  runTo(x: number, z: number): void {
    this.fleeFor = 0;
    this.order = { x, z, face: this.heading, stance: 'run' };
  }

  /** Saw someone killed at (x, z): run the other way for a few seconds, then walk back. */
  flee(x: number, z: number): void {
    if (!this.skittish) return;
    const away = Math.atan2(this.pos.x - x, -(this.pos.z - z)) / DEG;
    this.fleeHeading = away + (Math.random() - 0.5) * 40;
    this.fleeFor = FLEE_TIME * (0.8 + Math.random() * 0.5);
    this.fleeLook = 0;
    this.order = null;
  }

  get fleeing(): boolean {
    return this.fleeFor > 0;
  }

  /** Back in the vehicle (or not yet out): gone from the world without a body. */
  stow(): void {
    this.alive = false;
    this.aimAt = null;
    this.order = null;
    this.hitbox?.setEnabled(false);
  }

  /** Dead: stop being hittable, and stain the parts nearest the blast. */
  kill(soak: number): void {
    this.alive = false;
    this.aimAt = null;
    this.deadFor = 0;
    this.hitbox?.setEnabled(false);
    this.paint.forEach((bands, i) => {
      const amount = Math.random() < soak || (i === P.head && soak > 0.5) ? 0.5 + Math.random() * 0.4 : 0;
      if (amount) for (const c of bands) c.lerp(BLOOD, amount);
    });
  }

  /** Walk, turn and look around. Crew are moved by their vehicle via seat(). */
  update(dt: number, time: number): void {
    const p = this.post;
    if (!this.alive || p.kind === 'crew' || this.riding) return;
    let kind: PoseKind = this.armed ? 'stand' : this.side === 'gremlin' ? 'carry' : this.side === 'hoodie' ? 'phone' : p.kind === 'guard' && p.act ? p.act : 'idle';
    if (this.staged) kind = this.staged;
    if (this.marching) kind = this.panicking ? 'flee' : 'stroll';
    let look = 0.5 * Math.sin(time * 0.35 + this.lookSeed);
    if (kind === 'smoke' || kind === 'smokeDrink' || kind === 'chat' || kind === 'call') this.phase += dt * 0.9;
    const o = this.order;
    let crouch = 0;
    if (this.side === 'charva') {
      this.rest = Math.max(0, this.rest - dt);
      const prey = this.rest > 0 ? null : this.prey;
      const d = prey ? Math.hypot(prey.x - this.pos.x, prey.z - this.pos.z) : Infinity;
      if (!this.chasing && d < CHARVA_SPOT) {
        this.chasing = true;
        this.onOi();
      } else if (this.chasing && d > CHARVA_GIVE_UP) this.chasing = false;
      if (!this.chasing && p.kind === 'guard' && !this.order && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > 0.5)
        this.order = { x: p.x, z: p.z, face: p.heading, stance: 'walk' };
    }
    if (this.chasing && this.prey) {
      // Running at you with the knife out.
      const prey = this.prey;
      tmp.set(prey.x - this.pos.x, 0, prey.z - this.pos.z);
      const dist = tmp.length();
      if (dist < CHARVA_REACH) {
        this.chasing = false;
        this.rest = CHARVA_REST;
        this.onStab();
      } else {
        this.pos.addScaledVector(tmp.normalize(), CHARVA_SPEED * dt);
        this.heading = Math.atan2(tmp.x, -tmp.z) / DEG;
        this.phase += CHARVA_SPEED * dt * 2.3;
      }
      this.pos.y = this.feel();
      kind = 'run';
      look = 0;
    } else if (this.fleeFor > 0) {
      // Running away: check now and then for a wall ahead and veer round it.
      this.fleeFor -= dt;
      fleeDir.set(Math.sin(this.fleeHeading * DEG), 0, -Math.cos(this.fleeHeading * DEG));
      if ((this.fleeLook -= dt) <= 0) {
        this.fleeLook = 0.4;
        eye.copy(this.pos).setY(this.pos.y + 1);
        if (blockedAhead(eye, fleeDir, 4)) {
          const turn = Math.random() < 0.5 ? 1 : -1;
          for (const t of [60, 120, 180]) {
            fleeDir.set(Math.sin((this.fleeHeading + turn * t) * DEG), 0, -Math.cos((this.fleeHeading + turn * t) * DEG));
            if (!blockedAhead(eye, fleeDir, 4)) {
              this.fleeHeading += turn * t;
              break;
            }
          }
        }
      }
      // Slow to a jog as they run out of breath.
      const speed = FLEE_SPEED * Math.min(1, 0.55 + this.fleeFor / 3);
      this.pos.addScaledVector(fleeDir, speed * dt);
      const diff = ((this.fleeHeading - this.heading + 540) % 360) - 180;
      this.heading += Math.sign(diff) * Math.min(Math.abs(diff), 400 * dt);
      this.phase += speed * dt * 2.3;
      this.pos.y = this.feel();
      kind = 'flee';
      look = 0.6 * Math.sin(time * 2.1 + this.lookSeed); // glancing back over their shoulder
      if (this.fleeFor <= 0 && p.kind === 'guard') this.order = { x: p.x, z: p.z, face: p.heading, stance: 'walk' };
    } else if (o && (o.stance === 'run' || o.stance === 'walk' || Math.hypot(o.x - this.pos.x, o.z - this.pos.z) > 0.25)) {
      // On the move to a new position (or back to his post).
      tmp.set(o.x - this.pos.x, 0, o.z - this.pos.z);
      const dist = tmp.length();
      const run = o.stance !== 'walk';
      if (dist > 0.05) {
        const step = Math.min(dist, (run ? RUN_SPEED : config.strike.walkSpeed) * dt);
        this.pos.addScaledVector(tmp.normalize(), step);
        this.heading = Math.atan2(tmp.x, -tmp.z) / DEG;
        this.phase += step * (run ? 2.4 : 3.2);
        kind = run ? 'run' : this.armed ? 'walk' : 'stroll';
      } else if (!this.armed && p.kind === 'guard') {
        // A bystander back at their spot after running off: settle down as before.
        this.order = null;
        this.heading = p.heading;
      }
      look = 0;
      this.pos.y = this.feel();
    } else if (o && (o.stance === 'hide' || (o.stance === 'peek' && !this.aimAt))) {
      // Behind cover facing the threat: down on one knee to hide, up to look over it.
      const diff = ((o.face - this.heading + 540) % 360) - 180;
      this.heading += Math.sign(diff) * Math.min(Math.abs(diff), 300 * dt);
      crouch = o.stance === 'hide' ? 1 : 0;
      kind = o.stance === 'hide' ? 'kneel' : 'stand';
      this.pos.y = this.feel();
    } else if (this.aimAt) {
      // Stop, turn to face the target (quickly but not instantly) and aim up at it.
      tmp.copy(this.aimAt).sub(this.pos);
      const want = Math.atan2(tmp.x, -tmp.z) / DEG;
      const diff = ((want - this.heading + 540) % 360) - 180;
      this.heading += Math.sign(diff) * Math.min(Math.abs(diff), 240 * dt);
      this.elevation = Math.atan2(tmp.y - 1.4, Math.hypot(tmp.x, tmp.z));
      kind = 'aim';
      look = 0;
    } else if (this.play) {
      const g = this.play;
      tmp.set(g.x - this.pos.x, 0, g.z - this.pos.z);
      const dist = tmp.length();
      const going = dist > (this.playing ? 0.15 : 0.8);
      this.playing = going;
      const want = going ? Math.atan2(tmp.x, -tmp.z) / DEG : Math.atan2(g.lookX - this.pos.x, -(g.lookZ - this.pos.z)) / DEG;
      const diff = ((want - this.heading + 540) % 360) - 180;
      this.heading += Math.sign(diff) * Math.min(Math.abs(diff), 420 * dt);
      look = 0;
      if (going) {
        const step = Math.min(dist, g.speed * dt);
        this.pos.addScaledVector(tmp.normalize(), step);
        this.phase += step * 2.3;
        kind = g.speed > 2 ? 'jog' : 'stroll';
        this.pos.y = this.feel();
      }
    } else if (p.kind === 'patrol' && !this.staged) {
      const [tx, tz] = this.target ? p.b : p.a;
      tmp.set(tx - this.pos.x, 0, tz - this.pos.z);
      const dist = tmp.length();
      const casual = this.side === 'civilian' && !this.armed && !p.jog;
      if (casual && this.pauseFor > 0) {
        // Stopped for a moment: looking around, a quick call, a smoke or talking to themselves.
        this.pauseFor -= dt;
        this.pauseT += dt;
        kind = this.pauseAct;
        look = this.pauseAct === 'idle' ? Math.sin(this.pauseT * 0.9) * 0.7 : 0;
        if (this.pauseAct === 'idle' && this.pauseT > 1.2) this.heading += Math.sin(this.pauseT * 0.45) * 12 * dt;
      } else if (dist < 0.3) {
        this.target = 1 - this.target;
        if (casual && Math.random() < 0.6) this.startPause();
      } else {
        if (casual) {
          this.walkLeft -= dt;
          if (this.walkLeft <= 0) this.startPause();
        }
        const speed = (this.armed ? config.strike.walkSpeed : p.jog ? 3.0 : config.strike.civilianWalkSpeed * this.pace) * (1 - 0.5 * this.sick);
        // Sick: stopping now and then, doubled over.
        if (casual && this.sick > 0.25 && Math.random() < dt * this.sick * 0.25) this.startPause();
        const step = Math.min(dist, speed * dt);
        this.pos.addScaledVector(tmp.normalize(), step);
        this.heading = Math.atan2(tmp.x, -tmp.z) / DEG;
        this.phase += step * (p.jog ? 2.3 : 3.2 / this.pace);
        kind = p.jog ? 'jog' : this.armed ? 'walk' : this.side === 'gremlin' ? 'carry' : this.side === 'hoodie' || (this.side === 'civilian' && this.onPhone) ? 'phone' : this.side === 'scrangini' ? 'swagger' : 'stroll';
        look *= 0.3;
      }
      this.pos.y = p.y ?? this.feel();
    }
    // Someone who stands in one place finds his feet once.
    if (p.kind === 'guard' && p.y === undefined && !this.order && Number.isNaN(this.felt.x)) this.pos.y = this.feel();
    if (this.handsUp > 0) {
      this.handsUp -= dt;
      kind = 'surrender';
    }
    if (this.side === 'scrangini') {
      this.smoke += dt * 0.9;
      if (kind === 'idle' || kind === 'stroll') kind = 'swagger';
    }
    if (this.cower) crouch = 1;
    this.kind = kind;
    // Kneeling and getting up take a moment.
    this.down += (crouch - this.down) * Math.min(1, dt * 9);
    pose(this.angles, this.down > 0.5 ? (this.cower ? 'cower' : 'kneel') : kind === 'kneel' ? 'stand' : kind, this.phase, look, kind === 'swagger' ? this.smoke : this.elevation);
    tmp.copy(this.pos);
    tmp.y -= KNEEL_DROP * this.figure.build.y * (this.down > 0.5 ? this.down : 0);
    // Sat on a chair, stool or bench: the hips come down onto the seat.
    if (kind === 'sit') tmp.y -= Math.max(0, SIT_DROP - HIP * (1 - this.figure.build.y)); // a small person sits up on the seat, legs dangling
    this.root.compose(tmp, q.setFromAxisAngle(UP, -this.heading * DEG), this.figure.build);
    solve(this.root, this.angles, this.frames);
    // The hit capsule comes down with him when he kneels; the head ball follows his head.
    this.hitbox?.place(tmp, q, this.frames[P.head]!);
  }

  /** Where the floor was last felt for, and how far above the bare ground it was. */
  private readonly felt = { x: NaN, z: NaN, up: 0, paved: false };

  /** The height his feet belong at: road, pavement, a paved yard or the grass. Only looks again once he's moved a little. */
  private feel(): number {
    const { x, z } = this.pos;
    const f = this.felt;
    if (!(Math.abs(x - f.x) + Math.abs(z - f.z) < 0.25)) {
      f.x = x;
      f.z = z;
      f.up = pavedHeight(x, z);
      f.paved = f.up > 0;
      if (!f.paved) {
        const ground = drawnHeight(x, z);
        const up = floorUnder(eye.set(x, ground + 1, z)) - ground;
        f.up = up > 0 && up < STEP_UP ? up : 0;
      }
    }
    return (f.paved ? terrainHeight(x, z) : drawnHeight(x, z)) + f.up;
  }

  /** Down behind cover or on the move between it: can't see out or shoot. */
  get covering(): boolean {
    const o = this.order;
    return !!o && (o.stance === 'run' || o.stance === 'walk' || o.stance === 'hide' || Math.hypot(o.x - this.pos.x, o.z - this.pos.z) > 0.25);
  }

  /** Where he is, seated in a vehicle or not (his root point, at the hips' height above his feet). */
  rootAt(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.root);
  }

  /** Which way he's facing (degrees). */
  get facing(): number {
    return this.heading;
  }

  /** Where he is on the ground (for fighters.ts). */
  get at(): Vector3 {
    return this.pos;
  }

  /**
   * Ride in or on a vehicle: `vehicle` is its world matrix, `hip` the seat's
   * hip point in vehicle coordinates, `kind` the pose (sitting, driving,
   * cycling, or standing at a gun) and `phase` the pedalling cycle.
   */
  seat(vehicle: Matrix4, hip: [number, number, number], kind: PoseKind = 'sit', phase = 0): void {
    pose(this.angles, kind, phase, 0.3 * Math.sin(performance.now() / 2300 + this.lookSeed));
    // A standing gunner's hip point is where his feet go plus the hip height, like everyone else's.
    this.root.multiplyMatrices(vehicle, m.makeTranslation(hip[0], hip[1] - HIP, hip[2]));
    this.kind = kind;
    solve(this.root, this.angles, this.frames);
  }

  /** Aim at `target` (world point), or stop aiming with null. Only soldiers on foot aim. */
  engage(target: Vector3 | null): void {
    this.aimAt = this.armed && this.post.kind !== 'crew' ? target : null;
  }

  /** Facing the target closely enough to fire. */
  get onTarget(): boolean {
    if (!this.aimAt) return false;
    tmp.copy(this.aimAt).sub(this.pos);
    const want = Math.atan2(tmp.x, -tmp.z) / DEG;
    return Math.abs(((want - this.heading + 540) % 360) - 180) < 12;
  }

  /** World position of the rifle's muzzle. */
  muzzle(out: Vector3): Vector3 {
    return out.set(0, 0, -0.55).applyMatrix4(this.frames[P.rifle]!);
  }

  /** Centre of the chest, for blast distance and line of sight. */
  chest(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.frames[P.torso]!).add(tmp.set(0, 0.25, 0).applyQuaternion(q.setFromRotationMatrix(this.frames[P.torso]!)));
  }

  /**
   * Draw him into `r`. `detail` is how much of him is worth drawing at the
   * size he is on screen: 2 everything; 1 (a way off) leaves out the little
   * bits of kit you couldn't make out; 0 (far off) also the smaller pieces
   * and the camo bands, each part in its main colour.
   */
  draw(r: PartRenderer, detail: 0 | 1 | 2 = 2): void {
    for (let i = 0; i < this.frames.length; i++) {
      if (i === P.rifle && !this.armed) continue;
      const paint = this.paint[i]!;
      partMatrix(i, this.frames[i]!, m, this.figure.bulk[i]);
      if (detail > 0 || paint.length === 1) r.pushPart(i, m, paint);
      else r.push(m, paint[paint.length >> 1]!);
    }
    const smallest = detail === 2 ? 0 : detail === 1 ? 0.09 : 0.2;
    for (const e of this.figure.extras) {
      if (smallest > 0 && Math.max(e.size[0], e.size[1], e.size[2]) < smallest) continue;
      r.pushSmall(placeBox(this.frames[e.part]!, e.at, e.size[0], e.size[1], e.size[2], prop), e.colour);
    }
    if (this.side === 'scrangini') {
      // The sword is big enough to see from a way off.
      const left = this.frames[P.armLL]!;
      for (const b of SWORD) r.push(prop.multiplyMatrices(left, m.makeTranslation(...b.at).scale(propScale.set(...b.size))), b.colour);
    }
    if (detail === 0) return;
    if (this.side === 'charva') {
      const right = this.frames[P.armLR]!;
      for (const b of KNIFE) r.push(prop.multiplyMatrices(right, m.makeTranslation(...b.at).scale(propScale.set(...b.size))), b.colour);
    }
    if (this.kind === 'smokeDrink') this.drawProps(r);
    if (this.side === 'scrangini') {
      const right = this.frames[P.armLR]!;
      r.push(prop.multiplyMatrices(right, m.makeTranslation(0, -0.33, -0.06).scale(propScale.set(...CIGARETTE.size))), CIGARETTE.colour);
      r.push(prop.multiplyMatrices(right, m.makeTranslation(0, -0.33, -0.105).scale(propScale.set(...EMBER.size))), EMBER.colour);
    }
    if (this.kind === 'phone') {
      // A phone in the right hand, its lit screen turned up towards his face.
      const f = this.frames[P.armLR]!;
      r.push(prop.multiplyMatrices(f, m.makeTranslation(0, -0.33, -0.03).scale(propScale.set(...PHONE.size))), PHONE.colour);
      r.push(prop.multiplyMatrices(f, m.makeTranslation(0, -0.33, -0.038).scale(propScale.set(...SCREEN.size))), SCREEN.colour);
    }
  }

  /**
   * Beer can in the left hand, kept upright except when tipped towards the
   * mouth for a sip; cigarette in the right hand, pointing out from the fingers.
   */
  private drawProps(r: PartRenderer): void {
    const { sip } = smokeDrinkLift(this.phase);
    propQ.setFromAxisAngle(UP, -this.heading * DEG).multiply(tilt.setFromAxisAngle(X, 1.1 * sip));
    hand.set(0, -0.33, -0.06).applyMatrix4(this.frames[P.armLL]!);
    r.push(prop.compose(hand, propQ, propScale.set(...CAN.size)), CAN.colour);
    r.push(prop.compose(hand, propQ, propScale.set(...CAN_BAND.size)), CAN_BAND.colour);
    hand.add(tmp.set(0, CAN.size[1] / 2, 0).applyQuaternion(propQ));
    r.push(prop.compose(hand, propQ, propScale.set(...CAN_TOP.size)), CAN_TOP.colour);

    const f = this.frames[P.armLR]!;
    r.push(prop.multiplyMatrices(f, m.makeTranslation(0, -0.33, -0.06).scale(propScale.set(...CIGARETTE.size))), CIGARETTE.colour);
    r.push(prop.multiplyMatrices(f, m.makeTranslation(0, -0.33, -0.105).scale(propScale.set(...EMBER.size))), EMBER.colour);
  }
}


/**
 * An ordinary townsperson's clothes and body with the given skin colour, for
 * other modes to build on (zombies/look.ts turns them). Random: wrap the call
 * in withSeed() to get the same person on every machine.
 */
export function civilianAppearance(skin: number): { bands: number[][]; figure: Figure } {
  const look = civilianLook(skin);
  const face = look.face!;
  return { bands: look.bands, figure: look.outfit ? civilianFigure(face, look.outfit) : withFace(face) };
}
