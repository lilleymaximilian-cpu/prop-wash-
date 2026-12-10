import { settings } from '../settings';

/*
 * The Armoury (Hangar → Armoury): how your AR-15 is set up. Each choice
 * changes how the rifle looks (strike/rifle.ts) and how it handles
 * (strike/gun.ts): the sight and its zoom, how loud and bright it is, how many
 * rounds a magazine holds and how long it takes to change, and how hard it
 * kicks. Saved with the other settings; other players see your set-up.
 */

export const OPTICS = {
  holo: { label: 'Holographic', hint: 'Big clear window with a red ring and dot. Quick to aim, 1.5× zoom.', fov: 48, y: 0.122, eye: 0.17, aimTime: 1, scope: false },
  reddot: { label: 'Micro red dot', hint: 'Tiny tube sight on a riser: an open view and the fastest to aim, 1.3× zoom.', fov: 56, y: 0.118, eye: 0.18, aimTime: 0.85, scope: false },
  acog: { label: '3× combat scope', hint: 'Prism scope with a glowing red chevron: 3× zoom for longer shots, slower to aim.', fov: 24, y: 0.118, eye: 0.21, aimTime: 1.25, scope: true },
  sniper: { label: '6× long scope', hint: 'Long tube scope with a fine crosshair: 6× zoom for picking people off far away. Slowest to aim.', fov: 12, y: 0.13, eye: 0.23, aimTime: 1.5, scope: true },
  irons: { label: 'Iron sights', hint: 'No optic: flip-up front and rear sights. Barely any zoom, but nothing in the way.', fov: 62, y: 0.094, eye: 0.2, aimTime: 0.8, scope: false },
} as const;

export const MUZZLES = {
  brake: { label: 'Muzzle brake', hint: 'Vents the gas sideways: less muzzle climb, a big flash and a loud crack.', recoil: 0.85, flash: 1.2, loud: 1, suppressed: false },
  suppressor: { label: 'Suppressor', hint: 'Long can on the barrel: much quieter, almost no flash, and others hear you from much less far away.', recoil: 0.92, flash: 0.15, loud: 0.35, suppressed: true },
  flash: { label: 'Flash hider', hint: 'Birdcage flash hider: a small flash, normal recoil.', recoil: 1, flash: 0.55, loud: 1, suppressed: false },
} as const;

export const MAGS = {
  std: { label: '30-round magazine', hint: 'Standard magazine: the quickest to change.', rounds: 30, reload: 1.35, aim: 1 },
  extended: { label: '40-round magazine', hint: 'Longer magazine: ten more rounds, a little slower to change.', rounds: 40, reload: 1.55, aim: 1.05 },
  drum: { label: '60-round drum', hint: 'Big drum magazine: sixty rounds, but heavy: slower to aim and to reload.', rounds: 60, reload: 2.0, aim: 1.2 },
} as const;

export const GRIPS = {
  vertical: { label: 'Vertical grip', hint: 'Steadies the rifle: less recoil and spread.', recoil: 0.85, spread: 0.9, aim: 1 },
  angled: { label: 'Angled grip', hint: 'Swept-back grip: faster to bring up to aim.', recoil: 0.95, spread: 1, aim: 0.85 },
  none: { label: 'No grip', hint: 'Clean handguard: lightest, but more recoil.', recoil: 1.1, spread: 1.05, aim: 0.95 },
} as const;

export const LASERS = {
  on: { label: 'Laser on', hint: 'Green aiming laser from the rail: shows where the middle of the screen is.' },
  off: { label: 'Laser off', hint: 'No laser beam (the unit stays on the rail).' },
} as const;

export const FINISHES = {
  fde: { label: 'Flat dark earth', hint: 'Sand-coloured furniture on black.', colour: 0x9a8461, dark: 0x7d6a4c, metal: 0x1d1e21, guard: 0x444a50 },
  black: { label: 'All black', hint: 'Black furniture, black metal.', colour: 0x26272a, dark: 0x18191b, metal: 0x1d1e21, guard: 0x2a2c30 },
  od: { label: 'Olive drab', hint: 'Olive green furniture.', colour: 0x5d6342, dark: 0x494e33, metal: 0x1d1e21, guard: 0x3d4238 },
  grey: { label: 'Wolf grey', hint: 'Cool grey furniture with a grey handguard.', colour: 0x6f7377, dark: 0x55585c, metal: 0x232528, guard: 0x5a5f66 },
  tan: { label: 'Desert tan', hint: 'Pale tan furniture and a tan handguard.', colour: 0xc2a77a, dark: 0xa48c63, metal: 0x2a2620, guard: 0xb29a70 },
} as const;

export type OpticId = keyof typeof OPTICS;
export type MuzzleId = keyof typeof MUZZLES;
export type MagId = keyof typeof MAGS;
export type GripId = keyof typeof GRIPS;
export type LaserId = keyof typeof LASERS;
export type FinishId = keyof typeof FINISHES;

export interface Loadout {
  optic: OpticId;
  muzzle: MuzzleId;
  mag: MagId;
  grip: GripId;
  laser: LaserId;
  finish: FinishId;
}

export const DEFAULT_LOADOUT: Loadout = { optic: 'holo', muzzle: 'brake', mag: 'std', grip: 'vertical', laser: 'on', finish: 'fde' };

const pick = <T extends string>(table: Record<T, unknown>, v: unknown, fallback: T): T =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(table, v) ? (v as T) : fallback;

/** Make any (saved or received) loadout safe: unknown values go back to the defaults. */
export function sanitise(l: Partial<Record<keyof Loadout, unknown>> | null | undefined): Loadout {
  const d = DEFAULT_LOADOUT;
  return {
    optic: pick(OPTICS, l?.optic, d.optic),
    muzzle: pick(MUZZLES, l?.muzzle, d.muzzle),
    mag: pick(MAGS, l?.mag, d.mag),
    grip: pick(GRIPS, l?.grip, d.grip),
    laser: pick(LASERS, l?.laser, d.laser),
    finish: pick(FINISHES, l?.finish, d.finish),
  };
}

/** Your own set-up, from the settings. */
export function myLoadout(): Loadout {
  return sanitise(settings.rifle);
}

/** A short string naming a loadout (cache key, and what's sent to other players). */
export function loadoutKey(l: Loadout): string {
  return `${l.optic}.${l.muzzle}.${l.mag}.${l.grip}.${l.laser}.${l.finish}`;
}

export function parseLoadoutKey(key: unknown): Loadout {
  if (typeof key !== 'string') return DEFAULT_LOADOUT;
  const [optic, muzzle, mag, grip, laser, finish] = key.split('.');
  return sanitise({ optic, muzzle, mag, grip, laser, finish });
}
