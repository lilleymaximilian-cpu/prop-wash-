import { Color, Vector3 } from 'three';
import { P, PARTS } from '../strike/humanoid';
import { civilianAppearance } from '../strike/person';
import { withSeed } from '../strike/seeded';
import type { Extra, Figure } from '../strike/figure';
import type { ZombieType } from './types';

/**
 * What a zombie looks like, built from its seed so every player sees the same
 * one: an ordinary townsperson (clothes, hair, build kept, so you can tell who
 * they were) with dead skin, glowing eyes, wounds, blood, sometimes a missing
 * forearm, and the infection's theme: glowing green-white fungal growths that
 * get bigger and more numerous on stronger types.
 */
export interface ZombieLook {
  figure: Figure;
  /** Colour bands per part. */
  paint: Color[][];
  /** Parts not drawn (a lost forearm). */
  missing: Set<number>;
}

/** Dead skin: grey-green to bruised purple-grey, by how they looked alive. */
const DEAD_SKIN = [0x9aa58a, 0x8d9a7a, 0x7c8768, 0x6a7258, 0xa3a08e, 0x857a7e];
export const BLOOD = 0x5a0a0a;
const BLOOD_DARK = 0x2e0505;
const BONE = 0xd8cdb0;
const WOUND = 0x7a1616;
const SOCKET = 0x0d0907;
const VEIN = 0x3a2446;
const TOOTH = 0xc9b98a;
const ROT_TOOTH = 0x6b5a32;
/** The fungus: pale caps and a bright glowing core. */
export const GLOW = 0x9dff5c;
const CAP = 0xd8f2b8;
/** The fungus at its worst: brighter, yellower. */
export const HOT = 0xc8ff3a;
/** Patient Zero's head growth: the whole thing glows. */
const BOSS_CAP = 0x86ff4a;
/** Colours drawn unlit, so they glow in the dark. */
export const GLOWING = new Set([GLOW, HOT, BOSS_CAP]);

const pick = <T>(l: readonly T[]): T => l[Math.floor(Math.random() * l.length)]!;
const chance = (p: number) => Math.random() < p;

/** A townsperson as they looked alive (their figure and colour bands), to turn. */
export interface Living {
  figure: Figure;
  paint: Color[][];
}

/**
 * Build a zombie's look from `seed`: a new random townsperson, or (with
 * `from`) the actual person who turned, keeping their clothes, hair and build.
 */
export function zombieLook(seed: number, type: ZombieType, from?: Living): ZombieLook {
  return withSeed(seed, () => {
    const skin = pick(DEAD_SKIN);
    let bands: number[][];
    let base: Figure;
    if (from) {
      // Their own skin, wherever it shows (face, hands, ears), goes dead.
      const alive = from.paint[P.head]![0]!.getHex();
      bands = from.paint.map((list) => list.map((c) => (c.getHex() === alive ? skin : c.getHex())));
      base = {
        build: from.figure.build,
        bulk: from.figure.bulk,
        shapes: from.figure.shapes,
        extras: from.figure.extras.map((e) => (e.colour.getHex() === alive ? { ...e, colour: new Color(skin) } : e)),
      };
    } else ({ bands, figure: base } = civilianAppearance(skin));
    const extras: Extra[] = base.extras.slice();
    const add = (part: number, at: Extra['at'], size: Extra['size'], colour: number, rot?: Extra['rot']) =>
      extras.push({ part, at, size, colour: new Color(colour), rot });

    // Clothes: grimy and darkened, torn and soaked with blood in places.
    const dirt = new Color(0x2a2418);
    const paint = bands.map((list, i) =>
      list.map((c, j) => {
        const col = new Color(c);
        if (c === skin) return col;
        col.lerp(dirt, 0.25 + Math.random() * 0.2);
        // Blood soaks down from the neck and up from wounds.
        const soaked = (i === P.torso && j === list.length - 1 && chance(0.6)) || (i !== P.head && chance(0.18));
        if (soaked) col.lerp(new Color(BLOOD), 0.55 + Math.random() * 0.3);
        return col;
      }),
    );
    // Some torsos get a band of fresh blood down the front.
    if (chance(0.5)) paint[P.torso] = [...paint[P.torso]!, new Color(BLOOD_DARK)];

    // Face: sunken black sockets with small glowing pupils under a heavy brow,
    // hollow cheeks, and a slack jaw full of rotten teeth with blood running off the chin.
    const shade = new Color(skin).multiplyScalar(0.6).getHex();
    const look = (Math.random() - 0.5) * 0.012;
    for (const sx of [-1, 1]) {
      add(P.head, [sx * 0.05, 0.145, -0.131], [0.066, 0.05, 0.012], SOCKET);
      add(P.head, [sx * 0.05 + look, 0.142, -0.138], [0.02, 0.018, 0.008], GLOW);
      add(P.head, [sx * 0.07, 0.085, -0.129], [0.05, 0.05, 0.012], shade, [0, 0, sx * 0.3]);
    }
    add(P.head, [0, 0.18, -0.134], [0.2, 0.026, 0.03], shade, [0.15, 0, (Math.random() - 0.5) * 0.2]);
    add(P.head, [0, 0.11, -0.14], [0.03, 0.035, 0.02], SOCKET); // rotted-in nose
    const gape = 0.05 + Math.random() * 0.03;
    add(P.head, [0, 0.07 - gape / 2, -0.131], [0.11, gape + 0.02, 0.014], SOCKET);
    for (let k = 0; k < 5; k++) {
      if (chance(0.2)) continue; // gaps where teeth are gone
      const tx = -0.04 + k * 0.02;
      add(P.head, [tx, 0.072, -0.137], [0.014, 0.022 + Math.random() * 0.01, 0.01], chance(0.4) ? ROT_TOOTH : TOOTH);
      add(P.head, [tx + 0.006, 0.07 - gape, -0.137], [0.013, 0.02, 0.01], chance(0.4) ? ROT_TOOTH : TOOTH);
    }
    add(P.head, [0, 0.06 - gape, -0.1], [0.13, 0.04, 0.08], skin); // hanging jaw
    for (const sx of [-1, 1]) if (chance(0.7)) add(P.head, [sx * 0.035, 0.01 - gape, -0.142], [0.012, 0.07 + Math.random() * 0.06, 0.008], BLOOD);
    add(P.torso, [0, 0.58, -0.148], [0.1, 0.06, 0.01], BLOOD_DARK);
    // Veins and bruising on the temples and forearms.
    for (const sx of [-1, 1]) add(P.head, [sx * 0.125, 0.15, -0.06], [0.01, 0.09, 0.012], VEIN, [0.4, 0, sx * 0.3]);
    for (const a of [P.armLL, P.armLR]) add(a, [0, -0.12, -0.055], [0.014, 0.2, 0.01], VEIN, [0, 0, 0.15]);
    // Claws: long cracked nails on each hand.
    for (const a of [P.armLL, P.armLR])
      for (let k = 0; k < 4; k++) add(a, [-0.03 + k * 0.02, -0.34, -0.02], [0.011, 0.05 + Math.random() * 0.03, 0.011], k % 2 ? TOOTH : ROT_TOOTH, [0.3, 0, (k - 1.5) * 0.12]);
    // Shredded shirt hem and trouser cuffs hanging in strips.
    const cloth = paint[P.torso]![paint[P.torso]!.length - 1] ?? new Color(0x333333);
    for (let k = 0; k < 5; k++) {
      const z = chance(0.5) ? -0.135 : 0.135;
      add(P.torso, [-0.16 + k * 0.08, -0.02, z], [0.06, 0.08 + Math.random() * 0.08, 0.012], cloth.getHex(), [0, 0, (Math.random() - 0.5) * 0.5]);
    }
    const leg = paint[P.legLL]?.[0] ?? new Color(0x333333);
    for (const l of [P.legLL, P.legLR]) add(l, [0, -0.36, 0], [0.13, 0.06, 0.13], leg.getHex(), [0.2, 0, (Math.random() - 0.5) * 0.4]);

    // Wounds: torn flesh on the neck or face, bites on the arms, exposed ribs.
    if (chance(0.6)) add(P.head, [pick([-0.08, 0.08]), 0.02, -0.06], [0.06, 0.07, 0.1], WOUND);
    if (chance(0.45)) add(P.head, [pick([-0.07, 0.07]), 0.19, -0.128], [0.06, 0.05, 0.012], WOUND); // gouged cheek
    if (chance(0.5)) add(pick([P.armUL, P.armUR]), [0, -0.12, -0.056], [0.09, 0.08, 0.02], WOUND);
    if (chance(0.4)) {
      // Torn open chest: ribs showing through the wound.
      const sx = pick([-0.1, 0.1]);
      add(P.torso, [sx, 0.3, -0.14], [0.13, 0.2, 0.02], BLOOD_DARK);
      for (let r = 0; r < 4; r++) add(P.torso, [sx, 0.22 + r * 0.05, -0.152], [0.11, 0.014, 0.014], BONE);
    }

    // A missing forearm: a bloody stump with a bit of bone at the elbow.
    const missing = new Set<number>();
    if (chance(0.16)) {
      const [upper, lower] = chance(0.5) ? [P.armUL, P.armLL] : [P.armUR, P.armLR];
      missing.add(lower);
      add(upper, [0, -0.31, 0], [0.1, 0.05, 0.1], BLOOD);
      add(upper, [0, -0.35, 0], [0.035, 0.05, 0.035], BONE);
    }

    // The fungus: clusters of caps with glowing centres, more and bigger with `growth`.
    const clusters = Math.round(1 + type.growth * 6 + Math.random() * 2);
    const spots: [number, Extra['at']][] = [
      [P.torso, [0.17, 0.48, 0.05]],
      [P.torso, [-0.15, 0.5, 0.06]],
      [P.torso, [0.05, 0.12, 0.14]],
      [P.head, [0.09, 0.24, 0.06]],
      [P.head, [-0.1, 0.12, 0.05]],
      [P.armUL, [-0.05, -0.08, 0.02]],
      [P.armUR, [0.05, -0.1, 0.02]],
      [P.legUL, [-0.07, -0.15, -0.03]],
      [P.torso, [0, 0.4, 0.14]],
    ];
    for (let k = 0; k < clusters; k++) {
      const [part, at] = spots[Math.floor(Math.random() * spots.length)]!;
      const s = (0.07 + Math.random() * 0.06) * (0.8 + type.growth);
      const rot: Extra['rot'] = [Math.random() - 0.5, Math.random(), Math.random() - 0.5];
      add(part, at, [s, s * 0.6, s], CAP, rot);
      add(part, [at[0] * 1.08, at[1] + s * 0.25, at[2] * 1.08], [s * 0.55, s * 0.5, s * 0.55], GLOW, rot);
      if (chance(0.6)) add(part, [at[0] + s * 0.6, at[1] - s * 0.3, at[2]], [s * 0.6, s * 0.4, s * 0.6], CAP, rot);
    }

    // ---- Each type's own silhouette, built from extra parts -------------------
    const missingLegs = () => {
      for (const l of [P.legLL, P.legLR]) missing.add(l);
      for (const u of [P.legUL, P.legUR]) {
        add(u, [0, -0.36, 0], [0.13, 0.06, 0.13], BLOOD);
        add(u, [0, -0.4, 0], [0.05, 0.05, 0.05], BONE);
      }
    };
    switch (type.gait) {
      case 'sprint':
        // Stripped to the ribs, glowing veins down the arms.
        add(P.torso, [0, 0.32, -0.146], [0.26, 0.34, 0.012], SOCKET);
        for (let r = 0; r < 6; r++) add(P.torso, [0, 0.18 + r * 0.055, -0.155], [0.26 - r * 0.012, 0.018, 0.016], BONE, [0, 0, (r % 2 - 0.5) * 0.08]);
        add(P.torso, [0, 0.32, -0.158], [0.025, 0.3, 0.014], BONE); // sternum
        for (let r = 0; r < 7; r++) add(P.torso, [0, 0.08 + r * 0.075, 0.15], [0.04, 0.04, 0.04], BONE); // spine through the back
        for (const a of [P.armUL, P.armUR, P.armLL, P.armLR]) add(a, [0, -0.14, -0.05], [0.025, 0.22, 0.02], GLOW);
        for (const a of [P.armLL, P.armLR]) for (let k = 0; k < 3; k++) add(a, [-0.025 + k * 0.025, -0.38, -0.02], [0.012, 0.1, 0.012], TOOTH, [0.5, 0, (k - 1) * 0.15]);
        break;
      case 'brute': {
        // Fungal armour plates over the shoulders and chest; a big glowing sac on the back (the weak spot).
        const PLATE = 0x6d7a52;
        for (const sx of [-1, 1]) add(P.torso, [sx * 0.2, 0.56, 0], [0.2, 0.12, 0.3], PLATE, [0, 0, sx * 0.3]);
        add(P.torso, [0, 0.38, -0.15], [0.36, 0.3, 0.06], PLATE);
        add(P.torso, [0, 0.15, -0.14], [0.3, 0.14, 0.06], PLATE);
        add(P.head, [0, 0.27, 0], [0.24, 0.08, 0.26], PLATE);
        add(P.torso, [0, 0.42, 0.18], [0.32, 0.34, 0.16], CAP);
        add(P.torso, [0, 0.44, 0.24], [0.24, 0.26, 0.12], HOT);
        for (const a of [P.armLL, P.armLR]) add(a, [0, -0.3, 0], [0.16, 0.16, 0.16], PLATE);
        // Bone spikes breaking through the plates, and tusks from the jaw.
        for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) add(P.torso, [sx * (0.16 + k * 0.05), 0.64 + (k % 2) * 0.03, 0.02], [0.035, 0.14, 0.035], BONE, [0, 0, sx * (0.5 + k * 0.25)]);
        for (let k = 0; k < 4; k++) add(P.torso, [0, 0.2 + k * 0.1, 0.12], [0.04, 0.12, 0.04], BONE, [-0.7, 0, 0]);
        for (const sx of [-1, 1]) add(P.head, [sx * 0.045, 0.06, -0.14], [0.018, 0.07, 0.018], TOOTH, [0, 0, -sx * 0.25]);
        for (const a of [P.armLL, P.armLR]) for (let k = 0; k < 3; k++) add(a, [-0.05 + k * 0.05, -0.39, -0.07], [0.03, 0.03, 0.05], BONE);
        break;
      }
      case 'spit':
        // A swollen, glowing throat and a dripping chin.
        add(P.head, [0, -0.04, -0.1], [0.2, 0.15, 0.13], CAP);
        add(P.head, [0, -0.04, -0.15], [0.14, 0.1, 0.06], HOT);
        add(P.head, [0, 0.02, -0.135], [0.05, 0.08, 0.02], GLOW);
        for (let k = 0; k < 4; k++) add(P.head, [-0.07 + k * 0.045, -0.04, -0.17], [0.01, 0.13, 0.01], VEIN, [0, 0, (k - 1.5) * 0.2]);
        for (let k = 0; k < 3; k++) add(P.torso, [-0.04 + k * 0.04, 0.45 - k * 0.04, -0.15], [0.02, 0.16 + k * 0.05, 0.01], HOT); // acid drool
        for (let k = 0; k < 4; k++) add(P.torso, [(Math.random() - 0.5) * 0.25, 0.2 + Math.random() * 0.3, -0.148], [0.05, 0.05, 0.01], 0x3f5a10); // burns
        break;
      case 'scream':
        // A huge gaping jaw and a crown of glowing growths.
        // The jaw split and hanging down to the chest, tongue lolling.
        add(P.head, [0, -0.02, -0.125], [0.13, 0.24, 0.05], SOCKET);
        add(P.head, [0, -0.15, -0.11], [0.12, 0.05, 0.08], skin);
        for (let k = 0; k < 6; k++) {
          add(P.head, [-0.05 + k * 0.02, 0.085, -0.152], [0.012, 0.04, 0.01], TOOTH);
          add(P.head, [-0.05 + k * 0.02, -0.12, -0.152], [0.012, 0.04, 0.01], ROT_TOOTH);
        }
        add(P.head, [0, -0.1, -0.15], [0.05, 0.14, 0.02], 0x8a2a3a, [0.3, 0, 0]);
        for (const sx of [-1, 1]) add(P.head, [sx * 0.07, -0.02, -0.13], [0.02, 0.2, 0.02], BLOOD, [0, 0, sx * 0.1]);
        for (let k = 0; k < 5; k++) add(P.head, [-0.1 + k * 0.05, 0.3 + (k % 2) * 0.04, 0.02], [0.04, 0.12, 0.04], HOT, [0.2, 0, (k - 2) * 0.2]);
        break;
      case 'crawl':
        missingLegs();
        add(P.torso, [0, 0.1, 0.14], [0.2, 0.12, 0.08], CAP);
        for (let r = 0; r < 8; r++) add(P.torso, [0, 0.05 + r * 0.07, 0.15], [0.045, 0.04, 0.045], BONE);
        // Guts dragging from the torn waist.
        for (let k = 0; k < 4; k++) add(P.torso, [-0.08 + k * 0.05, -0.08 - (k % 2) * 0.06, -0.02], [0.05, 0.16, 0.05], k % 2 ? 0x7a2a30 : 0x5e1b20, [0.6 + k * 0.2, 0, (k - 1.5) * 0.3]);
        break;
      case 'bloat': {
        // A swollen gut covered in glowing pustules.
        add(P.torso, [0, 0.25, -0.12], [0.46, 0.42, 0.28], skin);
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * Math.PI * 2;
          add(P.torso, [Math.cos(a) * 0.2, 0.25 + Math.sin(a * 2) * 0.12, -0.24 + Math.abs(Math.sin(a)) * 0.06], [0.07, 0.07, 0.05], k % 3 ? GLOW : HOT);
        }
        // Stretched skin: veins across the gut and splits leaking glow.
        for (let k = 0; k < 6; k++) add(P.torso, [-0.2 + k * 0.08, 0.25, -0.265], [0.012, 0.36, 0.01], VEIN, [0, 0, (k - 2.5) * 0.25]);
        for (let k = 0; k < 3; k++) add(P.torso, [-0.12 + k * 0.12, 0.12 + k * 0.08, -0.27], [0.09, 0.015, 0.01], HOT, [0, 0, (k - 1) * 0.4]);
        for (const sx of [-1, 1]) add(P.head, [sx * 0.1, 0.05, -0.05], [0.09, 0.09, 0.1], skin); // swollen neck
        break;
      }
    }

    if (type.skin === 'carrier') {
      // A bulging golden sample sac on its back and more on its arms.
      add(P.torso, [0, 0.4, 0.19], [0.3, 0.34, 0.18], 0xd4ac0d);
      add(P.torso, [0, 0.42, 0.26], [0.2, 0.24, 0.1], 0xfff27a);
      for (const a of [P.armUL, P.armUR]) add(a, [0, -0.1, 0.06], [0.12, 0.12, 0.1], 0xd4ac0d);
    } else if (type.skin === 'boss') {
      // Patient Zero: a hospital gown and wristband, half eaten by the fungus; a huge glowing growth splitting its head.
      for (let i = 0; i < paint.length; i++) if (i !== P.head) paint[i] = (paint[i] ?? []).map((_c, k) => (k % 2 ? new Color(0x9fb8c8) : new Color(0x7d96a6)));
      add(P.armLL, [0, -0.22, 0], [0.11, 0.04, 0.11], 0xffffff);
      add(P.head, [0, 0.28, 0.02], [0.3, 0.2, 0.3], BOSS_CAP);
      add(P.head, [0.02, 0.34, 0.02], [0.2, 0.16, 0.2], HOT);
      for (let k = 0; k < 16; k++) {
        const part = pick([P.torso, P.torso, P.armUL, P.armUR, P.legUL, P.legUR]);
        const at: Extra['at'] = [(Math.random() - 0.5) * 0.3, 0.1 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3];
        const sz = 0.08 + Math.random() * 0.1;
        add(part, at, [sz, sz, sz], k % 2 ? HOT : GLOW);
      }
    }

    // Each one a little different in size, even within a type.
    const j = 0.94 + Math.random() * 0.12;
    const [bx, by, bz] = type.build.map((v) => v * j) as [number, number, number];
    const figure: Figure = {
      // The boss is always his full size, whoever he'd have been (some townspeople are half size).
      build: type.skin === 'boss' ? new Vector3(bx, by, bz) : base.build.clone().multiply(new Vector3(bx, by, bz)),
      bulk: base.bulk.map((v) => v.clone()),
      extras,
      shapes: base.shapes,
      boss: type.skin === 'boss',
    };
    // Make sure every part has paint (some looks leave the rifle out).
    while (paint.length < PARTS.length) paint.push([new Color(skin)]);
    return { figure, paint, missing };
  });
}
