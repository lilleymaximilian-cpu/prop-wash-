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
