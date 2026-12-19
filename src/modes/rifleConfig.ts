import type { Loadout } from '../strike/loadout';

/**
 * Every balance number for the warehouse rifle fights, in one place.
 * Both players (and the solo player) get exactly this rifle; nobody brings
 * their own Armoury setup or a sniper rifle into the warehouse.
 */
export const RIFLE = {
  /** The one loadout used in the warehouse: an AR-15 with a holographic sight. */
  loadout: {
    gun: 'carbine', optic: 'holo', muzzle: 'brake', mag: 'std', grip: 'vertical', laser: 'off',
    finish: 'black', barrel: 'std', stock: 'std', reticle: 'red', ammo: 'ball', torch: 'std',
  } satisfies Loadout as Loadout,
  /** Damage of one body hit (100 health): 4 body hits kill. */
  bodyDamage: 26,
  /** Head hits do this many times body damage: 2 head hits kill. */
  headMultiplier: 2.2,
  /** Damage starts dropping beyond this range (metres)... */
  falloffStart: 30,
  /** ...and reaches its floor here... */
  falloffEnd: 45,
  /** ...at this fraction of full damage. */
  falloffMin: 0.8,
  /** Rounds in a magazine (the standard 30-round mag). */
  magazine: 30,
  /** Spare rounds carried on top of the loaded magazine. */
  reserve: 90,
  /** Player health in the warehouse. */
  health: 100,
};

/** Damage of one rifle hit at `distance` metres. */
export function rifleDamage(head: boolean, distance: number): number {
  const base = RIFLE.bodyDamage * (head ? RIFLE.headMultiplier : 1);
  const t = Math.min(1, Math.max(0, (distance - RIFLE.falloffStart) / (RIFLE.falloffEnd - RIFLE.falloffStart)));
  return Math.round(base * (1 - (1 - RIFLE.falloffMin) * t));
}

/** The computer's soldiers in Warehouse solo. */
export type EnemyKind = 'rifleman' | 'rusher' | 'heavy';
export type Difficulty = 'easy' | 'normal' | 'hard';

export const ENEMIES: Record<EnemyKind, {
  label: string;
  health: number;
  walk: number;
  run: number;
  /** Rounds per burst (min, max) and seconds between rounds. */
  burst: [number, number];
  rate: number;
  /** Multiplies the difficulty's aim error (bigger is worse). */
  aim: number;
  /** The range it likes to fight at (m). */
  range: [number, number];
  /** Bigger or smaller than a normal soldier. */
  size: number;
}> = {
  rifleman: { label: 'Rifleman', health: 100, walk: 2.0, run: 4.6, burst: [3, 5], rate: 0.11, aim: 1, range: [10, 22], size: 1 },
  rusher: { label: 'Rusher', health: 75, walk: 2.4, run: 5.8, burst: [4, 7], rate: 0.09, aim: 1.25, range: [3, 9], size: 0.96 },
  heavy: { label: 'Heavy', health: 170, walk: 1.6, run: 3.2, burst: [8, 13], rate: 0.1, aim: 1.5, range: [12, 26], size: 1.12 },
};

export const DIFFICULTY: Record<Difficulty, {
  label: string;
  /** Seconds from first seeing you to the first round. */
  reaction: number;
  /** Aim error (radians) once settled on you; the first rounds of a burst start this many times wider. */
  error: number;
  firstShots: number;
  /** How many of them may be shooting at you at once. */
  shooters: number;
  /** Whether they send someone round the side while the others pin you down. */
  flank: boolean;
  /** Seconds they keep searching where they last saw you. */
  search: number;
}> = {
  easy: { label: 'Easy', reaction: 1.0, error: 0.06, firstShots: 3, shooters: 1, flank: false, search: 6 },
  normal: { label: 'Normal', reaction: 0.7, error: 0.055, firstShots: 3, shooters: 2, flank: true, search: 10 },
  hard: { label: 'Hard', reaction: 0.45, error: 0.036, firstShots: 2.5, shooters: 3, flank: true, search: 15 },
};

/** The five waves: who comes in each. At most `maxAlive` are in the warehouse at once; the rest follow as they fall. */
export const WAVES: EnemyKind[][] = [
  ['rifleman', 'rifleman', 'rifleman'],
  ['rifleman', 'rifleman', 'rusher', 'rusher'],
  ['rifleman', 'rifleman', 'rusher', 'heavy', 'rifleman'],
  ['rusher', 'rusher', 'rifleman', 'heavy', 'rifleman', 'rusher'],
  ['heavy', 'rifleman', 'rusher', 'rifleman', 'heavy', 'rusher', 'rifleman', 'rusher'],
];

export const SOLO = {
  maxAlive: 5,
  /** Seconds between waves (pickups lie out then), and between soldiers arriving within a wave. */
  breakSecs: 14,
  trickle: 2.5,
  /** They never come in closer than this, or anywhere you can see. */
  spawnMin: 16,
  /** Pickups: spare rounds an ammo box gives (up to `reserveCap`), and health a med kit gives back. */
  ammoBox: 60,
  reserveCap: 180,
  medKit: 100,
  /** How far they hear a shot, and running feet. */
  hearShot: 45,
  hearRun: 11,
};

/** Rifle 1v1 in the warehouse. */
export const DUEL = {
  /** First to this many rounds wins the match. */
  firstTo: 5,
  roundSecs: 90,
  /** Frozen countdown before each round, and the pause after one. */
  countdownSecs: 3,
  betweenSecs: 4,
  /** Referee checks on a reported hit: fastest the rifle fires (s), how far the shot's ends may be from where the host has the players (m), longest shot (m). */
  minShotGap: 0.07,
  slack: 2.2,
  maxRange: 75,
};
