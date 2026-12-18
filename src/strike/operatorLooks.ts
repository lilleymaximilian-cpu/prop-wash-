import { Color, Vector3 } from 'three';
import { face, type Extra, type Figure } from './figure';
import { P, PARTS } from './humanoid';
import type { Shape } from './partRenderer';

/**
 * More special-operations looks for the player, all on the same jointed
 * skeleton as the standard operator (pilot.ts), so every move, pose and
 * ragdoll works the same. Each has its own silhouette so you can tell them
 * apart at a distance:
 *   recon     ball cap with a headset, full beard, shades, shemagh, coyote kit
 *   ghillie   sniper buried in a shaggy ghillie suit and hood, painted face
 *   breacher  heavy armour: gas mask with twin filters, visor helmet, shoulder plates
 *   arctic    winter overwhites, white helmet, amber goggles, grey balaclava
 */

export type OperatorKit = 'recon' | 'ghillie' | 'breacher' | 'arctic';

interface Palette {
  shirt: number;
  sleeve: number;
  pants: number;
  vest: number;
  pouch: number;
  dark: number;
  boot: number;
  sole: number;
  glove: number;
  accent: number;
  skin: number;
}

const PAL: Record<OperatorKit, Palette> = {
  recon: { shirt: 0x4b4f3c, sleeve: 0x7c6c52, pants: 0x6a5f4b, vest: 0x77654a, pouch: 0x6c5b41, dark: 0x2a2620, boot: 0x8b7352, sole: 0x3a3127, glove: 0x5d5a50, accent: 0x3f4a35, skin: 0xc28f6e },
  ghillie: { shirt: 0x4a4b36, sleeve: 0x4a4b36, pants: 0x55523c, vest: 0x4d4b36, pouch: 0x47452f, dark: 0x262619, boot: 0x4a3e2c, sole: 0x221d16, glove: 0x3a3a2a, accent: 0x5a5a3a, skin: 0xb88a6a },
  breacher: { shirt: 0x2f353c, sleeve: 0x2f353c, pants: 0x363c43, vest: 0x1f2328, pouch: 0x2a2f35, dark: 0x121417, boot: 0x16181b, sole: 0x0c0d0e, glove: 0x16181a, accent: 0x5b636d, skin: 0xc99a7c },
  arctic: { shirt: 0xe9ebea, sleeve: 0xe4e7e6, pants: 0xdfe3e2, vest: 0x59626a, pouch: 0x4b535a, dark: 0x3c4246, boot: 0x3a3f44, sole: 0x1c1e20, glove: 0x2f3438, accent: 0x5c666c, skin: 0xd6a888 },
};

const col = (c: number) => new Color(c);

export function operatorPaint(kit: OperatorKit): Color[][] {
  const c = PAL[kit];
  // One colour per part, so nothing reads as a stack of rings.
  const paint: Color[][] = PARTS.map(() => [col(c.sleeve)]);
  paint[P.torso] = [col(c.shirt)];
  paint[P.pelvis] = [col(c.pants)];
  paint[P.head] = [col(kit === 'breacher' ? 0x141619 : kit === 'arctic' ? 0x4c5358 : c.skin)];
  paint[P.helmet] = [col(kit === 'recon' ? c.accent : kit === 'arctic' ? 0xeef0f0 : kit === 'ghillie' ? 0x4f4d36 : 0x23272c)];
  for (const leg of [P.legUL, P.legUR, P.legLL, P.legLR]) paint[leg] = [col(c.pants)];
  return paint;
}

/** A tiny deterministic random for the ghillie strands. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function operatorFigure(kit: OperatorKit): Figure {
  const c = PAL[kit];
  const one = new Vector3(1, 1, 1);
  const bulk = PARTS.map(() => one);
  const heavy = kit === 'breacher' ? 1.08 : kit === 'arctic' ? 1.05 : 1;
  bulk[P.torso] = new Vector3(1.0 * heavy, 1, 1.0 * heavy);
  bulk[P.pelvis] = new Vector3(1.04 * heavy, 1, 1.08 * heavy);
  for (const leg of [P.legUL, P.legUR]) bulk[leg] = new Vector3(1.22 * heavy, 1, 1.2 * heavy);
  for (const leg of [P.legLL, P.legLR]) bulk[leg] = new Vector3(1.1 * heavy, 1, 1.1 * heavy);
  for (const arm of [P.armUL, P.armUR]) bulk[arm] = new Vector3(1.15 * heavy, 1, 1.15 * heavy);
  for (const arm of [P.armLL, P.armLR]) bulk[arm] = new Vector3(1.05 * heavy, 1, 1.05 * heavy);
  bulk[P.helmet] = kit === 'recon' ? new Vector3(1.02, 1.2, 1.02) : new Vector3(1.04, 1.75, 1.04);

  const shapes: (Shape | undefined)[] = PARTS.map(() => 'cyl');
  shapes[P.pelvis] = 'round';
  shapes[P.torso] = 'round';
  shapes[P.head] = 'round';
  shapes[P.helmet] = 'ball';

  const extras: Extra[] = [];
  const add = (part: number, at: Extra['at'], size: Extra['size'], colour: number, shape: Shape = 'round', rot?: Extra['rot']) =>
    extras.push({ part, at, size, colour: col(colour), shape, rot });
  const H = Math.PI / 2;
  const coverFace = kit === 'breacher' || kit === 'arctic';
  if (!coverFace) {
    const f = face({ skin: c.skin, hair: kit === 'recon' ? 0x3a2618 : 0x2a2418, eyes: 0x4a5a3a, beard: kit === 'recon' ? 'full' : 'stubble', glasses: false });
    extras.push(...f);
  }

  // ======================= HEADS =======================
  if (kit === 'recon') {
    // Ball cap: crown panels, a curved brim, a loop patch, the headset worn over it.
    add(P.head, [0, 0.245, 0.0], [0.255, 0.1, 0.265], c.accent); // crown
    add(P.head, [0, 0.29, 0.005], [0.2, 0.05, 0.21], c.accent); // top of the crown
    add(P.head, [0, 0.315, 0.005], [0.03, 0.014, 0.03], 0x353d2d, 'cyl'); // button
    add(P.head, [0, 0.205, -0.19], [0.21, 0.014, 0.11], c.accent, 'round', [-0.12, 0, 0]); // brim
    add(P.head, [0, 0.198, -0.24], [0.17, 0.012, 0.03], 0x353d2d, 'round', [-0.12, 0, 0]); // curve at its edge
    add(P.head, [0, 0.26, -0.128], [0.07, 0.04, 0.008], 0x2a3022, 'box'); // patch on the front
    add(P.head, [0, 0.215, 0.132], [0.06, 0.03, 0.012], 0x2a3022, 'box'); // strap at the back
    add(P.head, [0, 0.205, 0.128], [0.1, 0.04, 0.03], 0x3a2618); // hair under the back of the cap
    // Headset: band over the cap, big cups with mics and cables.
    add(P.head, [0, 0.33, 0.0], [0.26, 0.026, 0.05], 0x2b2e27, 'round');
    for (const s of [-1, 1]) {
      add(P.head, [s * 0.128, 0.26, 0.0], [0.03, 0.12, 0.04], 0x2b2e27); // band down the side
      add(P.head, [s * 0.14, 0.14, 0.0], [0.11, 0.05, 0.11], 0x3a3f33, 'cyl', [0, 0, H]); // cup
      add(P.head, [s * 0.166, 0.14, 0.0], [0.08, 0.012, 0.08], 0x24271f, 'cyl', [0, 0, H]); // cup face
      add(P.head, [s * 0.172, 0.17, -0.02], [0.012, 0.02, 0.012], 0x111111, 'cyl', [0, 0, H]); // ambient mic
    }
    add(P.head, [-0.112, 0.1, -0.08], [0.009, 0.1, 0.009], 0x111111, 'cyl', [H, 0, 0.45]); // boom mic
    add(P.head, [-0.068, 0.082, -0.128], [0.022, 0.022, 0.022], 0x111111, 'ball');
    // Shades: wraparound with mirrored lenses.
    add(P.head, [0, 0.152, -0.138], [0.178, 0.042, 0.014], 0x1d2a2e);
    add(P.head, [-0.03, 0.16, -0.146], [0.05, 0.012, 0.004], 0x5f7f86, 'box'); // glint
    add(P.head, [0, 0.175, -0.139], [0.182, 0.009, 0.018], 0x15160f);
    for (const s of [-1, 1]) {
      add(P.head, [s * 0.088, 0.152, -0.122], [0.03, 0.04, 0.03], 0x1d2a2e);
      add(P.head, [s * 0.103, 0.162, -0.05], [0.008, 0.012, 0.15], 0x15160f);
    }
    // Shemagh: wrapped loosely round the neck in sand with dark check bands.
    add(P.torso, [0, 0.575, -0.01], [0.27, 0.085, 0.27], 0xc9b48a, 'cyl');
    add(P.torso, [0, 0.548, -0.02], [0.3, 0.04, 0.3], 0xbfa87c, 'cyl');
    add(P.torso, [0, 0.598, -0.01], [0.272, 0.012, 0.272], 0x5a4a32, 'cyl');
    add(P.torso, [0, 0.56, -0.01], [0.282, 0.01, 0.282], 0x5a4a32, 'cyl');
    add(P.torso, [0.05, 0.5, -0.16], [0.11, 0.11, 0.03], 0xc9b48a, 'round', [0, 0, 0.3]); // tail hanging at the front
    add(P.torso, [0.05, 0.5, -0.17], [0.112, 0.01, 0.03], 0x5a4a32, 'box', [0, 0, 0.3]);
  } else if (kit === 'ghillie') {
    // Hood of the ghillie suit over a boonie, painted face, veil of strands.
    add(P.head, [0, 0.255, 0.01], [0.3, 0.16, 0.3], 0x4f4d36); // boonie crown
    add(P.head, [0, 0.205, 0.0], [0.42, 0.016, 0.42], 0x4f4d36, 'cyl'); // brim
    add(P.head, [0, 0.215, 0.0], [0.31, 0.03, 0.31], 0x3c3a28, 'cyl'); // band
    // Face paint: dark green and loam stripes across the face.
    add(P.head, [0, 0.16, -0.128], [0.2, 0.06, 0.01], 0x3b4a2a);
    for (const [y, s] of [[0.125, -1], [0.095, 1], [0.065, -1]] as const) add(P.head, [s * 0.03, y, -0.13], [0.12, 0.018, 0.01], 0x2a2418, 'box', [0, 0, s * 0.35]);
  } else if (kit === 'breacher') {
    // Ballistic helmet with a raised visor, over a full gas mask with two filters.
    add(P.head, [0, 0.235, -0.005], [0.295, 0.05, 0.31], 0x23272c, 'cyl');
    for (const s of [-1, 1]) {
      add(P.head, [s * 0.142, 0.235, 0.015], [0.016, 0.03, 0.2], 0x3a3f45); // rails
      add(P.head, [s * 0.13, 0.16, 0.01], [0.045, 0.11, 0.17], 0x23272c); // sides down over the ears
      add(P.head, [s * 0.15, 0.255, -0.03], [0.03, 0.03, 0.03], 0x3a3f45, 'cyl', [0, 0, H]); // visor pivots
    }
    add(P.head, [0, 0.34, -0.12], [0.27, 0.14, 0.018], 0x1b2a33, 'round', [-0.9, 0, 0]); // visor raised up over the brow
    add(P.head, [0, 0.29, -0.155], [0.28, 0.02, 0.025], 0x3a3f45, 'box', [-0.9, 0, 0]); // visor rim
    add(P.head, [0, 0.36, 0.15], [0.15, 0.08, 0.05], 0x16181b); // counterweight
    // Gas mask.
    add(P.head, [0, 0.11, -0.04], [0.225, 0.2, 0.24], 0x26292d); // rubber hood
    add(P.head, [0, 0.13, -0.125], [0.2, 0.12, 0.04], 0x2e3237); // face seal
    for (const s of [-1, 1]) {
      add(P.head, [s * 0.048, 0.158, -0.153], [0.066, 0.066, 0.016], 0x3f7f86, 'ball'); // eye lens
      add(P.head, [s * 0.04, 0.172, -0.162], [0.02, 0.008, 0.006], 0xbfe6ea, 'box'); // glint
      add(P.head, [s * 0.048, 0.158, -0.147], [0.082, 0.082, 0.014], 0x55595f, 'ball'); // lens ring
      add(P.head, [s * 0.085, 0.07, -0.115], [0.065, 0.075, 0.065], 0x3d4433, 'cyl', [H, 0, s * 0.7]); // filter
      add(P.head, [s * 0.11, 0.055, -0.135], [0.05, 0.012, 0.05], 0x23271d, 'cyl', [H, 0, s * 0.7]); // filter face
    }
    add(P.head, [0, 0.075, -0.15], [0.06, 0.06, 0.05], 0x23262a, 'cyl', [H, 0, 0]); // voice emitter
    add(P.head, [0, 0.075, -0.177], [0.04, 0.008, 0.04], 0x55595f, 'cyl', [H, 0, 0]);
    for (const s of [-1, 1]) add(P.head, [s * 0.11, 0.2, 0.03], [0.012, 0.03, 0.16], 0x111214, 'box'); // harness straps
  } else {
    // Arctic: white helmet with a cover, amber goggles on the front, grey balaclava.
    add(P.head, [0, 0.235, -0.005], [0.29, 0.05, 0.305], 0xeef0f0, 'cyl');
    for (const s of [-1, 1]) {
      add(P.head, [s * 0.142, 0.235, 0.015], [0.016, 0.03, 0.19], 0xb9bfc2);
      add(P.head, [s * 0.128, 0.17, 0.01], [0.04, 0.09, 0.16], 0xeef0f0);
      add(P.head, [s * 0.14, 0.125, 0.0], [0.1, 0.045, 0.1], 0x9aa1a6, 'cyl', [0, 0, H]); // ear cups
    }
    add(P.head, [0, 0.36, 0.02], [0.13, 0.018, 0.14], 0xd4d8da);
    add(P.head, [0, 0.25, 0.165], [0.14, 0.085, 0.05], 0xc9cdcf);
    // Balaclava over everything, eye slot showing skin.
    add(P.head, [0, 0.11, -0.01], [0.222, 0.2, 0.25], 0x4c5358);
    add(P.head, [0, 0.152, -0.138], [0.16, 0.05, 0.01], c.skin);
    for (const s of [-1, 1]) {
      add(P.head, [s * 0.043, 0.152, -0.143], [0.017, 0.02, 0.008], 0x5a7a8a);
      add(P.head, [s * 0.043, 0.152, -0.146], [0.008, 0.01, 0.006], 0x080808);
      add(P.head, [s * 0.047, 0.172, -0.143], [0.05, 0.01, 0.01], 0x7a5a40);
    }
    // Goggles pushed up on the helmet front: big amber lens, white frame, strap round the shell.
    add(P.head, [0, 0.275, -0.15], [0.2, 0.075, 0.04], 0xf2f4f4);
    add(P.head, [0, 0.275, -0.172], [0.18, 0.058, 0.01], 0xd08a1e);
    add(P.head, [-0.05, 0.288, -0.178], [0.06, 0.012, 0.004], 0xffd38a, 'box');
    add(P.head, [0, 0.27, 0.0], [0.31, 0.022, 0.32], 0x2a2d30, 'cyl');
  }

  // ======================= TORSO =======================
  // Plate carrier on everyone; the breacher's is heavier and the ghillie's is a slim chest rig.
  const slim = kit === 'ghillie';
  const plateW = kit === 'breacher' ? 0.37 : 0.34;
  if (!slim) {
    add(P.torso, [0, 0.31, -0.148], [plateW, 0.33, kit === 'breacher' ? 0.075 : 0.06], c.vest);
    add(P.torso, [0, 0.31, 0.148], [plateW, 0.35, 0.06], c.vest);
    for (const s of [-1, 1]) {
      add(P.torso, [s * 0.205, 0.2, 0], [0.04, 0.17, 0.3], c.vest);
      add(P.torso, [s * 0.11, 0.525, 0], [0.09, 0.04, 0.32], c.vest);
      add(P.torso, [s * 0.23, 0.21, -0.03], [0.04, 0.1, 0.09], c.pouch);
      add(P.torso, [s * 0.11, 0.49, -0.17], [0.07, 0.03, 0.03], c.dark);
    }
  } else {
    add(P.torso, [0, 0.22, -0.155], [0.3, 0.16, 0.06], c.vest); // chest rig
    for (const s of [-1, 1]) add(P.torso, [s * 0.1, 0.4, -0.03], [0.05, 0.36, 0.3], c.dark, 'round', [0, 0, s * 0.35]); // X harness
  }
  for (let i = -1; i <= 1; i++) {
    add(P.torso, [i * 0.1, 0.18, slim ? -0.2 : -0.19], [0.085, 0.12, 0.045], c.pouch);
    add(P.torso, [i * 0.1, 0.255, slim ? -0.198 : -0.188], [0.07, 0.04, 0.03], c.dark);
    add(P.torso, [i * 0.1, 0.13, slim ? -0.224 : -0.214], [0.045, 0.012, 0.004], c.accent, 'box');
  }
  if (kit === 'recon') {
    add(P.torso, [0, 0.37, -0.185], [0.21, 0.09, 0.025], c.pouch); // admin
    add(P.torso, [0.085, 0.425, -0.193], [0.07, 0.04, 0.008], c.accent, 'box'); // flag patch
    add(P.torso, [-0.1, 0.39, -0.2], [0.06, 0.04, 0.03], 0x2b2e27); // GPS on the chest
    add(P.torso, [-0.1, 0.39, -0.217], [0.045, 0.028, 0.004], 0x3a6a5a, 'box'); // its screen
    add(P.torso, [0, 0.3, 0.22], [0.27, 0.36, 0.11], 0x6c5b41); // assault pack
    add(P.torso, [0, 0.42, 0.28], [0.22, 0.06, 0.03], 0x5a4b34); // its lid
    add(P.torso, [0.11, 0.64, 0.2], [0.01, 0.36, 0.01], 0x111111, 'cyl', [0.15, 0, 0]); // radio whip
  } else if (kit === 'breacher') {
    add(P.torso, [0, 0.37, -0.19], [0.24, 0.1, 0.03], c.pouch);
    add(P.torso, [0, 0.39, -0.207], [0.12, 0.05, 0.005], 0x8c949c, 'box'); // name tape
    add(P.torso, [0, 0.03, -0.17], [0.26, 0.16, 0.04], c.vest, 'round', [0.15, 0, 0]); // groin plate hanging below
    for (const s of [-1, 1]) {
      // Shoulder armour: layered plates over each deltoid.
      const arm = s < 0 ? P.armUL : P.armUR;
      add(arm, [s * 0.01, -0.03, 0], [0.17, 0.11, 0.17], c.vest, 'ball');
      add(arm, [s * 0.02, -0.11, 0], [0.155, 0.07, 0.155], 0x2a2f35, 'cyl');
      add(arm, [s * 0.075, -0.08, 0], [0.012, 0.05, 0.08], c.accent, 'box');
    }
    add(P.torso, [0.16, 0.36, -0.16], [0.05, 0.06, 0.05], 0x3d4433, 'cyl'); // flashbang
    add(P.torso, [0.16, 0.395, -0.16], [0.03, 0.02, 0.03], 0x9aa0a6, 'cyl');
    add(P.torso, [0, 0.3, 0.205], [0.3, 0.34, 0.07], 0x262a2f); // back panel
    add(P.torso, [0.04, 0.45, 0.24], [0.06, 0.5, 0.03], 0x55595f, 'box', [0, 0, 0.5]); // breaching bar on the back
  } else if (kit === 'arctic') {
    add(P.torso, [0, 0.37, -0.185], [0.21, 0.09, 0.025], c.pouch);
    add(P.torso, [0, 0.3, 0.24], [0.3, 0.42, 0.16], 0xdfe2e2); // big winter pack
    add(P.torso, [0, 0.52, 0.25], [0.28, 0.1, 0.12], 0xb9bfc2, 'cyl', [0, 0, H]); // sleeping mat rolled on top
    for (const s of [-1, 1]) add(P.torso, [s * 0.15, 0.3, 0.33], [0.03, 0.3, 0.03], 0x9aa1a6);
    add(P.torso, [0, 0.575, 0.0], [0.24, 0.07, 0.26], 0xd8dbdb, 'cyl'); // snood
    add(P.torso, [0, 0.0, 0], [0.44, 0.2, 0.32], c.shirt); // smock skirt over the hips
  }

  // ======================= ARMS =======================
  for (const s of [-1, 1]) {
    const upperArm = s < 0 ? P.armUL : P.armUR;
    const lowerArm = s < 0 ? P.armLL : P.armLR;
    if (kit !== 'breacher') add(upperArm, [s * -0.012, -0.045, 0], [0.135, 0.15, 0.13], c.sleeve);
    if (kit !== 'breacher') add(upperArm, [s * 0.068, -0.1, 0], [0.012, 0.075, 0.065], c.accent);
    add(upperArm, [0, -0.2, 0.005], [0.135, 0.075, 0.135], c.dark, 'cyl');
    add(lowerArm, [0, 0.0, 0], [0.115, 0.11, 0.115], c.sleeve, 'ball');
    add(lowerArm, [0, -0.03, 0.03], [0.09, 0.07, 0.04], c.dark);
    add(lowerArm, [0, -0.25, 0], [0.11, 0.035, 0.11], c.dark, 'cyl');
    add(lowerArm, [0, -0.33, -0.005], [0.085, 0.11, 0.1], c.glove);
    add(lowerArm, [0, -0.3, -0.05], [0.075, 0.03, 0.02], c.dark);
    add(lowerArm, [s * -0.045, -0.31, -0.03], [0.025, 0.06, 0.03], c.glove, 'ball');
    if (kit === 'recon') {
      add(lowerArm, [0, -0.18, -0.01], [0.105, 0.1, 0.105], c.skin, 'cyl'); // sleeves rolled up: bare forearms
      add(lowerArm, [0, -0.11, 0], [0.122, 0.04, 0.122], c.sleeve, 'cyl'); // the rolled cuff
      if (s < 0) add(lowerArm, [0, -0.215, -0.05], [0.04, 0.025, 0.012], 0x111111, 'box'); // watch
    }
  }

  // ======================= BELT, LEGS, BOOTS =======================
  add(P.pelvis, [0, 0.08, 0], [0.37, 0.06, 0.24], c.dark);
  add(P.pelvis, [0, 0.08, -0.123], [0.07, 0.04, 0.012], 0x55585c, 'box');
  for (const s of [-1, 1]) add(P.pelvis, [s * 0.15, 0.04, -0.12], [0.065, 0.08, 0.045], c.pouch);
  add(P.pelvis, [0, 0.04, 0.13], [0.13, 0.08, 0.05], c.pouch);
  for (const s of [-1, 1]) {
    const thigh = s < 0 ? P.legUL : P.legUR;
    const shin = s < 0 ? P.legLL : P.legLR;
    add(thigh, [s * 0.088, -0.24, 0], [0.025, 0.13, 0.1], c.pouch);
    add(shin, [0, -0.01, -0.065], [0.13, 0.12, 0.06], c.dark);
    add(shin, [0, -0.39, 0], [0.145, 0.14, 0.165], c.boot);
    add(shin, [0, -0.43, -0.075], [0.135, 0.075, 0.13], c.boot);
    add(shin, [0, -0.462, -0.03], [0.148, 0.03, 0.27], c.sole);
    add(shin, [0, -0.315, 0], [0.15, 0.03, 0.17], c.sole, 'cyl');
    add(shin, [0, -0.38, -0.085], [0.06, 0.08, 0.008], c.dark, 'box');
    if (kit === 'breacher') {
      add(thigh, [0, -0.14, -0.07], [0.16, 0.2, 0.05], c.vest, 'round'); // thigh armour
      add(shin, [0, -0.15, -0.07], [0.12, 0.22, 0.04], c.vest, 'round'); // shin guards
    }
    if (kit === 'arctic') add(shin, [0, -0.26, 0], [0.17, 0.12, 0.18], 0xdfe2e2, 'cyl'); // gaiters over the boots
  }
  add(P.legUR, [0.1, -0.13, -0.01], [0.045, 0.18, 0.09], c.dark);
  add(P.legUR, [0.1, -0.02, 0.02], [0.032, 0.06, 0.045], c.dark);

  // ======================= ARCTIC CAMO =======================
  // Disruptive grey blotches over the overwhites so the silhouette breaks up on snow and stands out on grass.
  if (kit === 'arctic') {
    const R = rng(11);
    const blot = [0x9aa2a7, 0x7d868c, 0xb3b9bc];
    const spots = (part: number, n: number, cy: number, ry: number, rx: number, rz: number) => {
      for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2;
        add(part, [Math.cos(a) * rx, cy + (R() - 0.5) * ry, Math.sin(a) * rz], [0.05 + R() * 0.06, 0.03 + R() * 0.06, 0.006], blot[Math.floor(R() * blot.length)]!, 'box', [0, Math.PI / 2 - a, (R() - 0.5) * 0.9]);
      }
    };
    spots(P.torso, 22, 0.22, 0.3, 0.205, 0.15);
    for (const arm of [P.armUL, P.armUR, P.armLL, P.armLR]) spots(arm, 6, -0.12, 0.2, 0.072, 0.072);
    for (const leg of [P.legUL, P.legUR]) spots(leg, 9, -0.15, 0.3, 0.092, 0.092);
    for (const leg of [P.legLL, P.legLR]) spots(leg, 5, -0.12, 0.16, 0.08, 0.08);
    // Charcoal shemagh knotted at the throat and a dark goggle strap for contrast.
    add(P.torso, [0, 0.555, -0.06], [0.2, 0.06, 0.12], 0x3a4045, 'round');
    add(P.torso, [0.03, 0.52, -0.13], [0.06, 0.07, 0.04], 0x3a4045, 'round', [0, 0, 0.4]);
  }

  // ======================= GHILLIE =======================
  if (kit === 'ghillie') {
    const R = rng(7);
    const leaf = [0x4d5a30, 0x667238, 0x7d7444, 0x4a4228, 0x8f8454, 0x39452a, 0x9a8a5a, 0x5b6a34];
    // Strands hang from the hood, shoulders, back, arms and thighs, each at its own angle.
    const tuft = (part: number, n: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, len: number) => {
      for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2;
        const at: Extra['at'] = [cx + Math.cos(a) * rx * (0.6 + R() * 0.5), cy + (R() - 0.5) * ry, cz + Math.sin(a) * rz * (0.6 + R() * 0.5)];
        add(part, at, [0.024 + R() * 0.026, len * (0.6 + R() * 0.8), 0.008], leaf[Math.floor(R() * leaf.length)]!, 'box', [(R() - 0.5) * 0.9, a, (R() - 0.5) * 0.9 + Math.cos(a) * 0.5]);
      }
    };
    tuft(P.head, 70, 0, 0.28, 0.02, 0.22, 0.14, 0.22, 0.15); // hood
    tuft(P.head, 30, 0, 0.2, 0.08, 0.21, 0.08, 0.17, 0.2); // veil hanging round the sides and back
    tuft(P.torso, 110, 0, 0.44, 0.0, 0.25, 0.3, 0.24, 0.2); // shoulders, chest and back
    tuft(P.torso, 40, 0, 0.18, 0.06, 0.24, 0.24, 0.2, 0.16); // waist
    for (const arm of [P.armUL, P.armUR]) tuft(arm, 26, 0, -0.12, 0, 0.09, 0.24, 0.09, 0.14);
    for (const leg of [P.legUL, P.legUR, P.legLL, P.legLR]) tuft(leg, 20, 0, -0.15, 0.0, 0.1, 0.28, 0.1, 0.13);
    // Rifle drag bag strap across the chest and a rangefinder.
    add(P.torso, [0.02, 0.35, -0.19], [0.04, 0.42, 0.015], 0x2a2a1c, 'box', [0, 0, 0.55]);
    add(P.torso, [-0.13, 0.36, -0.2], [0.07, 0.045, 0.04], 0x2a2b22);
    add(P.torso, [-0.13, 0.36, -0.224], [0.03, 0.03, 0.01], 0x0d1a20, 'cyl', [H, 0, 0]);
  }

  return { build: one, bulk, extras, shapes };
}
