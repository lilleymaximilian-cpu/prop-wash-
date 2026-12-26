import { Color, Vector3 } from 'three';
import { PARTS, P } from '../strike/humanoid';
import { face, soldierFigure, type Extra, type FaceStyle, type Figure } from '../strike/figure';
import type { CopLook, CopPart } from './bodies';
import type { OfficerKind } from './config';

/*
 * What the police look like: a patrol officer, a sergeant, armed response and
 * a riot officer. Generic uniforms, no real force's badge or name.
 */

const NAVY = 0x18202f;
const SHIRT = 0xdfe5ea;
const BLACK = 0x15171a;
const HIVIS = 0xd6e34a;
const SILVER = 0xc4cad0;
const STEEL = 0x2c3034;
const GREY_KIT = 0x3b4148;

const SKIN = [0xe6bf9d, 0xd9ab84, 0xc69a72, 0x9a6b4a, 0x6b4630, 0x4d3222];
const HAIR = [0x2a1d14, 0x4a3020, 0x111111, 0x8a6a3a, 0x9a9a9a, 0x7a3a1c];
const EYES = [0x4a2f1c, 0x2e1d12, 0x3f6a8a, 0x5a7040, 0x6b5a3a];

/** An officer's outfit: the paint for each part (bottom to top) and the figure, with and without a weapon out. */
export interface OfficerLook {
  paint: Color[][];
  /** Pistol holstered (or rifle slung in both hands for armed response). */
  figure: Figure;
  /** Pistol drawn; the same as `figure` for the others. */
  drawn: Figure;
  /** Carries a rifle (the skeleton's own rifle part is drawn). */
  rifle: boolean;
}

/** A small repeatable random, so everyone in a room sees the same officer for the same number. */
function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

export function officerLook(kind: OfficerKind, seed: number): OfficerLook {
  const r = rng(seed + 11);
  for (let i = 0; i < 4; i++) r();
  const pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)] ?? l[0]!;
  const skin = pick(SKIN);
  // Darker skin comes with dark hair and brown eyes; greying's for anyone.
  const deep = SKIN.indexOf(skin) > 2;
  const hair = pick(deep ? [0x17110d, 0x111111, 0x1d1611, 0x8c8c8c] : HAIR);
  const b = r();
  const style: FaceStyle = {
    skin,
    hair,
    eyes: pick(deep ? EYES.slice(0, 2) : EYES),
    beard: b < 0.22 ? 'stubble' : b < 0.34 ? 'full' : b < 0.42 ? 'moustache' : 'none',
    glasses: kind === 'patrol' && r() < 0.18,
  };
  const heavy = kind === 'armed' || kind === 'riot';
  const shirtSleeves = !heavy && (r() < 0.4 || kind === 'security');
  const paint = PARTS.map((_, i) => {
    switch (i) {
      case P.torso: return [heavy ? BLACK : shirtSleeves ? SHIRT : NAVY];
      case P.head: return [skin];
      case P.helmet: return [kind === 'riot' ? NAVY : kind === 'armed' ? STEEL : BLACK];
      case P.armUL: case P.armUR: return [heavy ? GREY_KIT : shirtSleeves ? SHIRT : NAVY];
      // Bottom to top: the hand, then the forearm (bare in short sleeves).
      case P.armLL: case P.armLR: return heavy ? [BLACK, GREY_KIT, GREY_KIT, GREY_KIT] : [skin, shirtSleeves ? skin : NAVY, shirtSleeves ? skin : NAVY, shirtSleeves ? skin : NAVY];
      case P.legLL: case P.legLR: return [BLACK, heavy ? GREY_KIT : NAVY, heavy ? GREY_KIT : NAVY, heavy ? GREY_KIT : NAVY];
      case P.rifle: return [0x1a1b1d];
      default: return [heavy ? GREY_KIT : NAVY];
    }
  }).map((l) => l.map((c) => new Color(c)));

  const extras: Extra[] = [...face(style)];
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: number, rot?: Extra['rot'], shape?: Extra['shape']) => extras.push({ part, at, size, colour: new Color(colour), rot, shape });
  belt(add);
  boots(add);
  if (kind === 'security') guardKit(add, hair);
  else if (kind === 'patrol' || kind === 'sergeant') beatKit(add, kind === 'sergeant', hair, shirtSleeves);
  else if (kind === 'armed') armedKit(add, r() < 0.5);
  else riotKit(add);

  const girth = 0.95 + r() * 0.12;
  const tall = 0.94 + r() * 0.08;
  const bulk = PARTS.map(() => new Vector3(1, 1, 1));
  bulk[P.torso] = new Vector3(heavy ? 1.04 : 0.96, 1, heavy ? 1.02 : 0.94);
  bulk[P.rifle] = new Vector3(0.75, 0.65, 0.55);
  if (!heavy) bulk[P.helmet] = new Vector3(0.84, 0.62, 0.86);
  const build = new Vector3(girth, tall, girth);
  const holstered = [...extras];
  if (!heavy) {
    const g = (at: Extra['at'], size: Extra['size']) => holstered.push({ part: P.legUR, at, size, colour: new Color(0x26282b) });
    g([0.105, -0.03, -0.012], [0.03, 0.06, 0.05]); // the pistol's grip, above the holster
  }
  const out = [...extras];
  if (!heavy) {
    // Held out from the right hand. With the arm up and forward, −Y runs along the barrel, −Z is up and +Z down.
    const g = (at: Extra['at'], size: Extra['size'], c = 0x1b1c1e, rot?: Extra['rot']) => out.push({ part: P.armLR, at, size, colour: new Color(c), rot });
    g([0, -0.325, 0.012], [0.03, 0.048, 0.11], 0x232528, [-0.22, 0, 0]); // grip, raked back into the palm
    g([0, -0.4, -0.036], [0.028, 0.17, 0.026], 0x232528); // frame
    g([0, -0.402, -0.062], [0.03, 0.2, 0.032]); // slide
    g([0, -0.372, 0.0], [0.008, 0.05, 0.008]); // trigger guard
    g([0, -0.396, -0.018], [0.008, 0.008, 0.034]);
    g([0, -0.49, -0.082], [0.005, 0.01, 0.01], 0xd8dcdf); // sights
    g([0, -0.312, -0.082], [0.018, 0.01, 0.01], 0x050505);
    g([0, -0.504, -0.062], [0.013, 0.008, 0.013], 0x050505); // muzzle
  }
  const cop = copLook(kind, style, r);
  const figure: Figure = { build, bulk, extras: holstered, cop };
  return { paint, figure, drawn: heavy ? figure : { build, bulk, extras: out, cop }, rifle: kind === 'armed' };
}

/** The same officer as the sculpted model wears it: what each material is, and what they haven't got. */
function copLook(kind: OfficerKind, face: FaceStyle, r: () => number): CopLook {
  const beat = kind === 'patrol' || kind === 'sergeant' || kind === 'security';
  const woman = beat && r() < 0.35;
  const hiVis = kind === 'patrol' && r() < 0.6;
  const white = kind === 'security' || (beat && r() < 0.6);
  const kit = kind === 'armed' ? 0x2b333e : 0x1c2638;
  const vest = hiVis ? 0xa9bd1e : kind === 'security' ? 0x1a2230 : beat ? 0x12161f : kind === 'armed' ? 0x16191e : 0x171c26;
  const lip = new Color(face.skin).multiply(new Color(0xd88f86));
  const dark: Partial<CopLook['wear']> = {};
  for (const p of ['strap', 'boot', 'sole', 'plastic', 'pouch', 'glove', 'guard', 'pistol'] as CopPart[]) dark[p] = [{ strap: 0x15171b, boot: 0x101114, sole: 0x0a0a0b, plastic: 0x1b1d21, pouch: 0x1b1f26, glove: 0x15161a, guard: 0x1a1e25, pistol: 0x26282c }[p as 'strap'], p === 'boot' ? 0.42 : p === 'plastic' || p === 'pistol' ? 0.5 : 0.85];
  const bearded = !woman && kind !== 'riot' && (face.beard === 'full' || (face.beard === 'moustache' && r() < 0.5));
  return {
    body: beat ? 'patrol' : kind === 'armed' ? 'armed' : 'riot',
    wear: {
      ...(dark as CopLook['wear']),
      shirt: [beat ? (white ? 0xe4e9ee : 0x1b2536) : kit, 0.85],
      pants: [beat ? 0x141b29 : kit, 0.88],
      vest: [vest, 0.8],
      cap: [kind === 'security' ? 0x141b27 : 0x0f1319, 0.8],
      helmet: [kind === 'riot' ? 0x18233f : 0x20242a, kind === 'riot' ? 0.32 : 0.7],
      metal: [0xc9ced4, 0.3],
      hair: [face.hair, 0.72],
      hand: [face.skin, 0.62],
      tape: beat && kind !== 'security' ? [hiVis ? 0xd4dade : 0x8f979f, 0.4] : null,
      skin: [face.skin, 0.58],
      white: [kind === 'security' ? 0x141b27 : 0xf1f3f5, 0.7],
      eye: [0xe6e4df, 0.2],
      iris: [face.eyes, 0.15],
      lens: [0x24343f, 0.08],
      lip: [lip.getHex(), 0.5],
      bun: woman ? [face.hair, 0.72] : null,
      beard: bearded ? [new Color(face.hair).multiplyScalar(0.8).getHex(), 0.85] : null,
      panel: [0x123a7c, 0.7],
      poltext: kind === 'security' ? null : [0xf6f8fa, 0.45],
      sectext: kind === 'security' ? [0xf6f8fa, 0.45] : null,
      stripe: kind === 'sergeant' ? [0xeef0f2, 0.6] : null,
      epau: [0x10151f, 0.8],
      collar: [white ? 0xf0f3f6 : 0x1b2536, 0.8],
      visor: [0x7f97a6, 0.08],
    },
  };
}

type Add = (part: number, at: Extra['at'], size: Extra['size'], colour: number, rot?: Extra['rot'], shape?: Extra['shape']) => void;

/** Duty belt: buckle, cuffs, spray, baton and a holster on the right hip. */
function belt(add: Add): void {
  add(P.pelvis, [0, 0.09, 0], [0.375, 0.05, 0.245], BLACK);
  add(P.pelvis, [0, 0.09, -0.125], [0.055, 0.042, 0.01], SILVER);
  add(P.pelvis, [-0.13, 0.075, -0.12], [0.05, 0.07, 0.035], BLACK); // cuff pouch
  add(P.pelvis, [-0.13, 0.1, -0.14], [0.03, 0.02, 0.008], SILVER); // a cuff showing
  add(P.pelvis, [0.12, 0.075, -0.12], [0.035, 0.085, 0.035], 0x222529); // spray
  add(P.pelvis, [-0.2, 0.0, 0.02], [0.03, 0.24, 0.03], 0x1b1d20); // baton
  add(P.legUR, [0.095, -0.09, 0], [0.04, 0.15, 0.09], BLACK); // holster
}

function boots(add: Add): void {
  for (const p of [P.legLL, P.legLR]) {
    add(p, [0, -0.39, -0.005], [0.14, 0.14, 0.16], BLACK);
    add(p, [0, -0.435, -0.08], [0.13, 0.065, 0.1], BLACK);
    add(p, [0, -0.466, -0.03], [0.145, 0.02, 0.23], 0x0b0c0d);
  }
}

/** The bank's guards: a light shirt, stab vest with SECURITY blocks, tie, radio and a plain peaked cap. */
function guardKit(add: Add, hair: number): void {
  const vest = 0x1a2230;
  add(P.torso, [0, 0.27, -0.148], [0.36, 0.42, 0.035], vest);
  add(P.torso, [0, 0.27, 0.148], [0.36, 0.42, 0.035], vest);
  for (const s of [-1, 1]) {
    add(P.torso, [s * 0.206, 0.23, 0], [0.026, 0.3, 0.26], vest);
    add(P.torso, [s * 0.12, 0.505, 0], [0.09, 0.028, 0.31], vest);
    add(P.torso, [s * 0.09, 0.16, -0.18], [0.09, 0.08, 0.03], 0x11161f);
  }
  for (let i = 0; i < 8; i++) add(P.torso, [-0.105 + i * 0.03, 0.36, 0.1675], [0.019, 0.04, 0.003], 0xf4f6f8);
  for (let i = 0; i < 8; i++) add(P.torso, [-0.052 + i * 0.015, 0.36, -0.1675], [0.01, 0.022, 0.003], 0xf4f6f8);
  add(P.torso, [0, 0.505, -0.12], [0.12, 0.05, 0.05], 0xf2f5f7);
  add(P.torso, [0, 0.46, -0.165], [0.03, 0.08, 0.008], 0x14181f);
  add(P.torso, [-0.125, 0.4, -0.18], [0.05, 0.09, 0.03], BLACK);
  add(P.torso, [-0.14, 0.48, -0.18], [0.009, 0.08, 0.009], BLACK);
  add(P.head, [0, 0.17, 0.095], [0.205, 0.11, 0.05], hair);
  for (const s of [-1, 1]) add(P.head, [s * 0.1, 0.195, 0.01], [0.016, 0.06, 0.13], hair);
  add(P.head, [0, 0.315, 0.0], [0.29, 0.045, 0.3], 0x141b27);
  add(P.head, [0, 0.3, -0.155], [0.045, 0.045, 0.012], 0xc79a3f);
  add(P.head, [0, 0.238, -0.165], [0.21, 0.012, 0.09], 0x0a0b0d, [-0.25, 0, 0]);
}

/** Beat uniform: a hi-vis or navy vest, collar and tie, radio, badge, and a peaked cap with a chequered band. */
function beatKit(add: Add, sergeant: boolean, hair: number, shirt: boolean): void {
  const vest = sergeant ? BLACK : HIVIS;
  add(P.torso, [0, 0.27, -0.148], [0.36, 0.42, 0.035], vest);
  add(P.torso, [0, 0.27, 0.148], [0.36, 0.42, 0.035], vest);
  for (const s of [-1, 1]) {
    add(P.torso, [s * 0.206, 0.23, 0], [0.026, 0.3, 0.26], vest);
    add(P.torso, [s * 0.12, 0.505, 0], [0.09, 0.028, 0.31], vest);
    // Silver tape round the body and down the straps.
    add(P.torso, [s * 0.221, 0.14, 0], [0.004, 0.045, 0.265], SILVER);
    add(P.torso, [s * 0.12, 0.38, -0.1675], [0.04, 0.2, 0.004], SILVER);
  }
  for (const z of [-0.1675, 0.1675]) add(P.torso, [0, 0.14, z], [0.365, 0.045, 0.004], SILVER);
  // POLICE across the back: a dark blue panel with white lettering blocks.
  add(P.torso, [0, 0.36, 0.168], [0.27, 0.085, 0.005], 0x123a7c);
  for (let i = 0; i < 6; i++) add(P.torso, [-0.1 + i * 0.04, 0.36, 0.1715], [0.024, 0.045, 0.003], 0xf4f6f8);
  add(P.torso, [0, 0.505, -0.12], [0.12, 0.05, 0.05], shirt ? 0xf2f5f7 : SHIRT); // collar
  add(P.torso, [0, 0.45, -0.168], [0.032, 0.09, 0.006], BLACK); // tie
  add(P.torso, [0.1, 0.3, -0.18], [0.045, 0.055, 0.012], 0xd9b64a); // badge
  add(P.torso, [0.1, 0.3, -0.187], [0.022, 0.028, 0.005], SILVER);
  // Radio on the left of the chest with its aerial, and a body camera.
  add(P.torso, [-0.125, 0.36, -0.185], [0.06, 0.11, 0.035], BLACK);
  add(P.torso, [-0.145, 0.46, -0.185], [0.01, 0.1, 0.01], BLACK);
  add(P.torso, [-0.11, 0.395, -0.204], [0.012, 0.012, 0.005], 0x5dff7a);
  add(P.torso, [0.02, 0.33, -0.18], [0.045, 0.06, 0.022], 0x202327);
  add(P.torso, [0.02, 0.345, -0.193], [0.018, 0.018, 0.006], 0x4a6d86);
  // Shoulder marks: a sergeant's stripes, a number for the rest.
  for (const p of [P.armUL, P.armUR]) {
    const s = p === P.armUL ? -1 : 1;
    if (sergeant) for (let i = 0; i < 3; i++) add(p, [s * 0.058, -0.07 - i * 0.026, 0], [0.006, 0.012, 0.07], 0xf0f2f4);
    else add(p, [s * 0.058, -0.06, 0], [0.006, 0.03, 0.06], SILVER);
  }
  // The cap: a wide crown, chequered band, badge and a shiny peak. Hair shows below it.
  add(P.head, [0, 0.17, 0.095], [0.205, 0.11, 0.05], hair);
  for (const s of [-1, 1]) add(P.head, [s * 0.1, 0.195, 0.01], [0.016, 0.06, 0.13], hair);
  add(P.head, [0, 0.315, 0.0], [0.29, 0.045, 0.3], BLACK);
  add(P.head, [0, 0.3, -0.155], [0.05, 0.05, 0.012], SILVER);
  for (let i = 0; i < 8; i++) {
    const x = -0.107 + i * 0.0305;
    add(P.head, [x, 0.258 + (i % 2) * 0.014, -0.131], [0.029, 0.014, 0.006], 0xf4f6f8);
    add(P.head, [x, 0.258 + (i % 2) * 0.014, 0.121], [0.029, 0.014, 0.006], 0xf4f6f8);
  }
  add(P.head, [0, 0.238, -0.165], [0.21, 0.012, 0.09], 0x0a0b0d, [-0.25, 0, 0]);
}

/** Armed response: black plate carrier with magazines, ballistic helmet, goggles and headset. */
function armedKit(add: Add, masked: boolean): void {
  add(P.torso, [0, 0.3, -0.155], [0.36, 0.36, 0.05], 0x1d2024);
  add(P.torso, [0, 0.3, 0.155], [0.36, 0.38, 0.05], 0x1d2024);
  for (const s of [-1, 1]) {
    add(P.torso, [s * 0.215, 0.2, 0], [0.03, 0.18, 0.27], 0x24282d);
    add(P.torso, [s * 0.12, 0.505, 0], [0.085, 0.035, 0.32], 0x1d2024);
    add(P.head, [s * 0.112, 0.14, 0], [0.045, 0.095, 0.085], BLACK);
    add(P.helmet, [s * 0.142, 0.24, 0], [0.018, 0.03, 0.2], 0x191b1e);
  }
  for (const x of [-0.11, 0, 0.11]) {
    add(P.torso, [x, 0.19, -0.2], [0.08, 0.13, 0.05], 0x2b3036);
    add(P.torso, [x, 0.265, -0.2], [0.05, 0.03, 0.028], BLACK);
  }
  // POLICE front and back.
  add(P.torso, [0, 0.4, -0.183], [0.2, 0.06, 0.006], 0x123a7c);
  for (let i = 0; i < 6; i++) add(P.torso, [-0.075 + i * 0.03, 0.4, -0.1875], [0.018, 0.034, 0.003], 0xf4f6f8);
  add(P.torso, [0, 0.38, 0.183], [0.28, 0.085, 0.006], 0x123a7c);
  for (let i = 0; i < 6; i++) add(P.torso, [-0.1 + i * 0.04, 0.38, 0.1875], [0.024, 0.045, 0.003], 0xf4f6f8);
  add(P.torso, [-0.13, 0.42, 0.2], [0.065, 0.14, 0.045], BLACK); // radio
  add(P.torso, [-0.13, 0.62, 0.2], [0.011, 0.28, 0.011], BLACK);
  add(P.torso, [0.14, 0.42, -0.186], [0.04, 0.045, 0.01], 0xd9b64a); // badge
  add(P.helmet, [0, 0.225, -0.152], [0.22, 0.06, 0.03], BLACK); // goggles up on the helmet
  add(P.helmet, [0, 0.225, -0.169], [0.17, 0.038, 0.006], 0x47687c);
  for (const z of [-0.1465]) add(P.helmet, [0, 0.29, z], [0.12, 0.025, 0.006], 0xf4f6f8);
  if (masked) {
    add(P.head, [0, 0.07, -0.142], [0.2, 0.13, 0.02], BLACK);
    for (const s of [-1, 1]) add(P.head, [s * 0.1, 0.1, -0.03], [0.012, 0.18, 0.2], BLACK);
  } else add(P.head, [0, 0.02, -0.09], [0.13, 0.012, 0.1], BLACK); // chin strap
  pads(add);
  for (const p of [P.armLL, P.armLR]) add(p, [0, -0.315, 0], [0.1, 0.09, 0.105], BLACK);
}

/** Riot officer: a big visored helmet, shoulder, arm and leg guards, and a long clear shield on the left arm. */
function riotKit(add: Add): void {
  add(P.torso, [0, 0.28, -0.155], [0.4, 0.42, 0.05], 0x20242a);
  add(P.torso, [0, 0.28, 0.155], [0.4, 0.42, 0.05], 0x20242a);
  add(P.torso, [0, 0.36, 0.183], [0.28, 0.085, 0.006], 0x123a7c);
  for (let i = 0; i < 6; i++) add(P.torso, [-0.1 + i * 0.04, 0.36, 0.1875], [0.024, 0.045, 0.003], 0xf4f6f8);
  add(P.torso, [0.12, 0.38, -0.186], [0.045, 0.05, 0.01], 0xd9b64a);
  add(P.torso, [-0.12, 0.36, -0.19], [0.06, 0.11, 0.035], BLACK); // radio
  add(P.torso, [-0.14, 0.46, -0.19], [0.01, 0.1, 0.01], BLACK);
  // A smooth domed shell over a rounded rim, down over the ears and the back of the neck.
  const flat: [number, number, number] = [0, 0, 0];
  add(P.helmet, [0, 0.225, 0.012], [0.318, 0.35, 0.352], NAVY, flat, 'ball');
  add(P.helmet, [0, 0.196, 0.012], [0.324, 0.05, 0.36], 0x141d33, flat, 'round');
  add(P.helmet, [0, 0.388, 0.016], [0.045, 0.03, 0.17], 0x2b3a5c, flat, 'round');
  for (const s of [-1, 1]) add(P.helmet, [s * 0.142, 0.13, 0.03], [0.034, 0.15, 0.18], NAVY, flat, 'round');
  add(P.helmet, [0, 0.14, 0.158], [0.27, 0.14, 0.045], NAVY, flat, 'round');
  add(P.head, [0, 0.075, 0.12], [0.24, 0.13, 0.03], BLACK); // neck guard
  // Visor: a frame round a pale strip above the eyes, so the face still shows.
  add(P.helmet, [0, 0.235, -0.168], [0.27, 0.055, 0.03], BLACK, flat, 'round');
  for (const s of [-1, 1]) add(P.head, [s * 0.128, 0.12, -0.13], [0.014, 0.18, 0.06], 0x6f8b99);
  add(P.head, [0, 0.035, -0.172], [0.25, 0.012, 0.012], 0x9db4c0);
  for (const p of [P.armUL, P.armUR]) add(p, [0, -0.05, 0], [0.16, 0.13, 0.17], 0x23272d);
  for (const p of [P.armLL, P.armLR]) {
    add(p, [0, -0.14, 0.01], [0.13, 0.19, 0.12], 0x23272d);
    add(p, [0, -0.315, 0], [0.105, 0.09, 0.11], BLACK);
  }
  pads(add);
  for (const p of [P.legLL, P.legLR]) add(p, [0, -0.2, -0.085], [0.13, 0.26, 0.03], 0x23272d);
  // Baton in the right hand.
  add(P.armLR, [0, -0.36, -0.2], [0.032, 0.032, 0.55], 0x101113);
}

function pads(add: Add): void {
  for (const p of [P.legLL, P.legLR]) add(p, [0, -0.04, -0.085], [0.145, 0.12, 0.04], BLACK);
}

/** The army, for when the police have had enough: the same kit the base's soldiers wear. */
export function soldierLook(seed: number): OfficerLook {
  const r = rng(seed + 77);
  for (let i = 0; i < 4; i++) r();
  const pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)] ?? l[0]!;
  const skin = pick(SKIN);
  const style: FaceStyle = { skin, hair: pick(HAIR), eyes: pick(EYES), beard: r() < 0.4 ? 'stubble' : 'none', glasses: false };
  const cloth = 0x59603a;
  const paint = PARTS.map((_, i) => {
    switch (i) {
      case P.torso: return [0x464b2b];
      case P.head: return [skin];
      case P.helmet: return [0x3e4328];
      case P.armLL: case P.armLR: return [skin, cloth, cloth, cloth];
      case P.legLL: case P.legLR: return [0x3a3e27, cloth, cloth, cloth];
      case P.rifle: return [0x1a1a1a];
      default: return [cloth];
    }
  }).map((l) => l.map((c) => new Color(c)));
  const figure = soldierFigure(style, Math.floor(r() * 5));
  return { paint, figure, drawn: figure, rifle: true };
}
