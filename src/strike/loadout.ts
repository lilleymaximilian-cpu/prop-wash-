import { saveSettings, settings } from '../settings';

/*
 * The Armoury (its own page in the main menu): which gun you carry on foot
 * and how it's set up. Each choice changes how the gun looks
 * (strike/rifle.ts) and how it handles (strike/gun.ts): its rate of fire and
 * hitting power, the sight and its zoom, how loud and bright it is, how many
 * rounds a magazine holds and how long it takes to change, and how hard it
 * kicks. Saved with the other settings; other players see your set-up.
 */

/**
 * The guns. All generic patterns, no makers' names. `rate`: seconds between
 * rounds; `auto`: keeps firing while the trigger is held (otherwise one round
 * per pull); `pellets`: rounds per shot (the shotgun's buckshot); `cone`: the
 * least spread a shot leaves in (rad, the shotgun's pattern); `damage`: per
 * round (or pellet) against other players, ×34 body / ×100 head; `range` (m);
 * `hip` / `ads`: spread from the hip and aimed (× the carbine's); `kick`:
 * recoil; `mags`: rounds for the standard, extended and biggest magazine;
 * `reload` / `aim`: × the carbine's times; `bolt`: worked by hand after every
 * shot; `heavy`: how deep and loud it sounds; `optic`: the sight it comes with.
 */
export const WEAPONS = {
  carbine: { label: 'AR-15 carbine', short: 'AR-15', hint: 'The all-rounder: 5.56 mm, full auto at about 700 rounds a minute, light recoil.', rate: 0.086, auto: true, pellets: 1, cone: 0, damage: 1, range: 400, hip: 1, ads: 1, kick: 1, mags: [30, 40, 60], big: 'drum', reload: 1, aim: 1, bolt: false, heavy: 1, optic: 'holo' },
  smg: { label: 'Compact SMG', short: 'SMG', hint: 'Small 9 mm sub-machine gun with a folding wire stock: very fast fire, tiny recoil and quick to aim, but weaker and less accurate far off.', rate: 0.06, auto: true, pellets: 1, cone: 0, damage: 0.7, range: 250, hip: 0.7, ads: 2, kick: 0.55, mags: [30, 45, 60], big: 'drum', reload: 0.85, aim: 0.75, bolt: false, heavy: 0.7, optic: 'reddot' },
  shotgun: { label: 'Combat shotgun', short: 'SHOTGUN', hint: 'Magazine-fed semi-auto 12 gauge: nine pellets a shot, devastating up close, useless far away. One shot per trigger pull.', rate: 0.26, auto: false, pellets: 9, cone: 0.045, damage: 0.42, range: 70, hip: 1, ads: 1, kick: 2.6, mags: [8, 12, 20], big: 'drum', reload: 1.15, aim: 1, bolt: false, heavy: 1.55, optic: 'reddot' },
  battle: { label: 'Battle rifle', short: 'BATTLE RIFLE', hint: 'Full-size 7.62 mm rifle with a long barrel: hits much harder than the carbine, fires slower and kicks harder.', rate: 0.11, auto: true, pellets: 1, cone: 0, damage: 1.6, range: 450, hip: 1.25, ads: 0.8, kick: 1.7, mags: [20, 25, 50], big: 'drum', reload: 1.1, aim: 1.1, bolt: false, heavy: 1.3, optic: 'acog' },
  lmg: { label: 'Light machine gun', short: 'LMG', hint: 'Belt-fed support gun with a bipod and a box of 100 rounds: keeps firing for ages, but heavy, slow to aim and very slow to reload.', rate: 0.075, auto: true, pellets: 1, cone: 0, damage: 1.1, range: 450, hip: 1.45, ads: 1.3, kick: 0.95, mags: [100, 150, 200], big: 'box', reload: 2.1, aim: 1.45, bolt: false, heavy: 1.25, optic: 'holo' },
  launcher: { label: 'Homing launcher', short: 'LAUNCHER', hint: 'Shoulder-fired guided missile. Aim at a vehicle or helicopter and hold on it until the tone goes solid and the box locks, then fire: the missile chases it down. Fired without a lock it flies straight. One missile, slow to reload.', rate: 0.6, auto: false, pellets: 1, cone: 0, damage: 0, range: 600, hip: 1.6, ads: 0.5, kick: 2.4, mags: [1, 1, 1], big: 'box', reload: 2.1, aim: 1.25, bolt: false, heavy: 2, optic: 'reddot' },
  sniper: { label: 'Bolt-action rifle', short: 'BOLT RIFLE', hint: 'Long-range .338 bolt-action on a chassis stock: one round per pull, worked by hand after every shot, kills with one body hit. Wild from the hip.', rate: 1.2, auto: false, pellets: 1, cone: 0, damage: 3, range: 900, hip: 2.6, ads: 0.12, kick: 3.4, mags: [5, 10, 15], big: 'box', reload: 1.25, aim: 1.3, bolt: true, heavy: 1.75, optic: 'sniper' },
} as const;

export const OPTICS = {
  holo: { label: 'Holographic', hint: 'Big clear window with a red ring and dot. Quick to aim, 1.5× zoom.', fov: 48, y: 0.122, eye: 0.17, aimTime: 1, scope: false },
  reddot: { label: 'Micro red dot', hint: 'Tiny tube sight on a riser: an open view and the fastest to aim, 1.3× zoom.', fov: 56, y: 0.118, eye: 0.18, aimTime: 0.85, scope: false },
  acog: { label: '3× combat scope', hint: 'Prism scope with a glowing red chevron: 3× zoom for longer shots, slower to aim.', fov: 24, y: 0.118, eye: 0.21, aimTime: 1.25, scope: true },
  sniper: { label: '8× long scope', hint: 'Long tube scope with a fine crosshair: 8× zoom for picking people off far away. Slowest to aim.', fov: 9, y: 0.13, eye: 0.23, aimTime: 1.5, scope: true },
  irons: { label: 'Iron sights', hint: 'No optic: flip-up front and rear sights. Barely any zoom, but nothing in the way.', fov: 62, y: 0.094, eye: 0.2, aimTime: 0.8, scope: false },
} as const;

export const MUZZLES = {
  brake: { label: 'Muzzle brake', hint: 'Vents the gas sideways: less muzzle climb, a big flash and a loud crack.', recoil: 0.85, flash: 1.2, loud: 1, suppressed: false },
  suppressor: { label: 'Suppressor', hint: 'Long can on the barrel: much quieter, almost no flash, and others hear you from much less far away.', recoil: 0.92, flash: 0.15, loud: 0.35, suppressed: true },
  flash: { label: 'Flash hider', hint: 'Birdcage flash hider: a small flash, normal recoil.', recoil: 1, flash: 0.55, loud: 1, suppressed: false },
} as const;

/** Magazines; how many rounds each holds depends on the gun (WEAPONS[gun].mags). */
export const MAGS = {
  std: { label: 'Standard magazine', hint: 'Standard magazine: the quickest to change.', slot: 0, reload: 1.35, aim: 1 },
  extended: { label: 'Extended magazine', hint: 'Longer magazine: more rounds, a little slower to change.', slot: 1, reload: 1.55, aim: 1.05 },
  drum: { label: 'Drum', hint: 'The biggest it takes (a drum, or a bigger box): the most rounds, but heavy: slower to aim and to reload.', slot: 2, reload: 2.0, aim: 1.2 },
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

export type WeaponId = keyof typeof WEAPONS;
export type OpticId = keyof typeof OPTICS;
export type MuzzleId = keyof typeof MUZZLES;
export type MagId = keyof typeof MAGS;
export type GripId = keyof typeof GRIPS;
export type LaserId = keyof typeof LASERS;
export type FinishId = keyof typeof FINISHES;

export interface Loadout {
  gun: WeaponId;
  optic: OpticId;
  muzzle: MuzzleId;
  mag: MagId;
  grip: GripId;
  laser: LaserId;
  finish: FinishId;
}

export const DEFAULT_LOADOUT: Loadout = { gun: 'carbine', optic: 'holo', muzzle: 'brake', mag: 'std', grip: 'vertical', laser: 'on', finish: 'fde' };

const pick = <T extends string>(table: Record<T, unknown>, v: unknown, fallback: T): T =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(table, v) ? (v as T) : fallback;

/** Make any (saved or received) loadout safe: unknown values go back to the defaults. */
export function sanitise(l: Partial<Record<keyof Loadout, unknown>> | null | undefined): Loadout {
  const d = DEFAULT_LOADOUT;
  return {
    gun: pick(WEAPONS, l?.gun, d.gun),
    optic: pick(OPTICS, l?.optic, d.optic),
    muzzle: pick(MUZZLES, l?.muzzle, d.muzzle),
    mag: pick(MAGS, l?.mag, d.mag),
    grip: pick(GRIPS, l?.grip, d.grip),
    laser: pick(LASERS, l?.laser, d.laser),
    finish: pick(FINISHES, l?.finish, d.finish),
  };
}

/** The guns in the order the number keys pick them (1 = carbine ... 7 = bolt rifle). */
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];

/**
 * Change to gun `id`, keeping each gun's own set-up: the one you're
 * carrying is put away as it is, and `id` comes out as you last had it (the
 * first time, with the sight it comes with). Saved.
 */
export function selectGun(id: WeaponId): void {
  const now = myLoadout();
  if (now.gun === id) return;
  const { gun: _gun, ...setup } = now;
  settings.rifleSetups[now.gun] = setup;
  const kept = settings.rifleSetups[id];
  settings.rifle = sanitise({ ...(kept ?? { ...setup, optic: WEAPONS[id].optic, mag: 'std' }), gun: id });
  saveSettings();
}

/** Your own set-up, from the settings. */
export function myLoadout(): Loadout {
  return sanitise(settings.rifle);
}

/** A short string naming a loadout (cache key, and what's sent to other players). */
export function loadoutKey(l: Loadout): string {
  return `${l.optic}.${l.muzzle}.${l.mag}.${l.grip}.${l.laser}.${l.finish}.${l.gun}`;
}

export function parseLoadoutKey(key: unknown): Loadout {
  if (typeof key !== 'string') return DEFAULT_LOADOUT;
  const [optic, muzzle, mag, grip, laser, finish, gun] = key.split('.');
  return sanitise({ optic, muzzle, mag, grip, laser, finish, gun });
}

/** Rounds in a magazine for this gun and magazine. */
export function magRounds(l: Loadout): number {
  return WEAPONS[l.gun].mags[MAGS[l.mag].slot];
}

/** What a magazine is called on this gun, e.g. "45-round magazine" or "200-round box". */
export function magLabel(gun: WeaponId, mag: MagId): string {
  const w = WEAPONS[gun];
  const n = w.mags[MAGS[mag].slot];
  if (gun === 'launcher') return 'Single missile';
  const noun = gun === 'lmg' ? 'box' : mag === 'drum' ? (w.big === 'drum' ? 'drum' : 'magazine') : 'magazine';
  return `${n}-round ${noun}`;
}
