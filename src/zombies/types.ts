/**
 * Zombie types as data. The AI in zombie.ts reads only these numbers, so a new
 * type is a new entry here (plus its look in look.ts), not new AI code.
 * Phase 1 has the Shambler; the others come in phase 5.
 */
export interface ZombieType {
  id: number;
  name: string;
  /** Health on round 1 (a carbine body shot does 34, a headshot 100). */
  health: number;
  /** Damage taken on a head hit, times normal (headshots matter more on some types). */
  headMultiplier: number;
  /** Walking speed (m/s) and how much each one varies (±). */
  speed: number;
  speedJitter: number;
  /** Bite: reach (m), damage to a player, and seconds between bites. */
  reach: number;
  damage: number;
  biteGap: number;
  /** How far (m) it notices players, and how long its lunge wind-up is (s). */
  sight: number;
  windup: number;
  /** Body shape on top of the townsperson it was (width, height, depth). */
  build: [number, number, number];
  /** How strong the glowing fungal growths are on it, 0–1. */
  growth: number;
  /** Shown on screen when one arrives (special types only). */
  callout?: string;
}

export const SHAMBLER: ZombieType = {
  id: 0,
  name: 'Shambler',
  health: 100,
  headMultiplier: 1.6,
  speed: 1.35,
  speedJitter: 0.35,
  reach: 1.45,
  damage: 22,
  biteGap: 1.25,
  sight: 120,
  windup: 0.35,
  build: [1, 1, 1],
  growth: 0.4,
};

/** Every type, by id. */
export const ZOMBIE_TYPES: readonly ZombieType[] = [SHAMBLER];
