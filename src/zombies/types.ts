/**
 * Zombie types as data. The AI in zombie.ts reads only these numbers, so a new
 * type is a new entry here (plus its look in look.ts), not new AI code.
 * A type's special ability is switched on by its optional fields (ranged,
 * scream, explode, armour, crawl, flank), which the horde reads generically.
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
  /** How it moves (the animation in zombie.ts). */
  gait: 'shamble' | 'sprint' | 'brute' | 'crawl' | 'bloat' | 'spit' | 'scream';
  /** Spawning: the first round it can appear, its share of spawns, and how many can be alive at once. */
  firstRound: number;
  weight: number;
  maxAlive: number;
  /** Points for killing one (on top of the usual). */
  bounty: number;
  /** Runs at players from the side rather than straight at them. */
  flank?: boolean;
  /** Armoured front: hits from the front do `front` times damage, hits on the glowing sac on its back `back` times. */
  armour?: { front: number; back: number };
  /** Tears barricades faster: boards per pull, and seconds per pull (times the normal gap). */
  smash?: { boards: number; gap: number };
  /** Low to the ground: lower hit box, and slips through a barricade with this many boards or fewer left. */
  crawl?: { gap: number };
  /** Spits acid: range (m), seconds between spits, damage of a direct hit, and the puddle it leaves. */
  ranged?: { min: number; range: number; gap: number; windup: number; damage: number; puddle: { radius: number; time: number; dps: number } };
  /** Screams: zombies within `radius` m move `boost` times faster for `time` s, and `calls` more are brought in. */
  scream?: { sight: number; radius: number; boost: number; time: number; gap: number; calls: number };
  /** Bursts when it dies: hurts players within `radius` (up to `damage`) and exposes townspeople within `expose` m. */
  explode?: { radius: number; damage: number; expose: number };
  /** Hit-box size (height, width) times normal. */
  box: [number, number];
  /** Its voice, if not its gait's usual one (see horde.ts GAIT_VOICE). */
  voice?: 'groan' | 'rasp' | 'growl' | 'hiss' | 'howl' | 'gurgle' | 'roar';
  /** Extra look on top of its gait's (the objective's special zombies). */
  skin?: 'carrier' | 'boss';
  /** The boss: fights in phases as its health drops (see horde.ts). */
  boss?: { calls: number; nova: { gap: number; radius: number; damage: number; expose: number } };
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
  gait: 'shamble',
  firstRound: 1,
  weight: 10,
  maxAlive: 99,
  bounty: 0,
  box: [1, 1],
};

/** Lean and fast, fragile: comes at you from the side. Counter: keep moving, headshots. */
export const SPRINTER: ZombieType = {
  id: 1, name: 'Sprinter', health: 55, headMultiplier: 2, speed: 4.3, speedJitter: 0.4, reach: 1.4, damage: 14, biteGap: 0.8,
  sight: 140, windup: 0.22, build: [0.86, 1.03, 0.86], growth: 0.3, gait: 'sprint', firstRound: 2, weight: 3, maxAlive: 8, bounty: 20,
  flank: true, box: [1, 0.85],
};

/** Huge and armoured in front; a glowing sac on its back is the weak spot. Smashes barricades. Counter: flank it, shoot the back. */
export const BRUTE: ZombieType = {
  id: 2, name: 'Brute', health: 1100, headMultiplier: 1, speed: 1.15, speedJitter: 0.1, reach: 1.9, damage: 45, biteGap: 1.6,
  sight: 160, windup: 0.55, build: [1.45, 1.32, 1.45], growth: 1, gait: 'brute', firstRound: 5, weight: 0.6, maxAlive: 1, bounty: 400,
  callout: 'A BRUTE IS COMING · SHOOT THE GLOWING SAC ON ITS BACK', armour: { front: 0.3, back: 2.5 }, smash: { boards: 2, gap: 0.6 }, box: [1.32, 1.45],
};

/** Swollen glowing throat; spits acid that leaves a burning puddle. Counter: cover, keep moving, kill it first at range. */
export const SPITTER: ZombieType = {
  id: 3, name: 'Spitter', health: 140, headMultiplier: 1.8, speed: 1.2, speedJitter: 0.2, reach: 1.4, damage: 18, biteGap: 1.3,
  sight: 140, windup: 0.6, build: [1.05, 1, 1.05], growth: 0.7, gait: 'spit', firstRound: 3, weight: 1.2, maxAlive: 3, bounty: 80,
  callout: 'SPITTER · WATCH FOR ACID',
  ranged: { min: 6, range: 24, gap: 5, windup: 0.7, damage: 12, puddle: { radius: 1.7, time: 6, dps: 10 } }, box: [1, 1.05],
};

/** Tall and thin with a gaping jaw: its scream speeds up and calls in the horde. Counter: kill it first. */
export const SCREAMER: ZombieType = {
  id: 4, name: 'Screamer', health: 120, headMultiplier: 2, speed: 1.5, speedJitter: 0.2, reach: 1.4, damage: 15, biteGap: 1.2,
  sight: 150, windup: 0.4, build: [0.9, 1.12, 0.9], growth: 0.8, gait: 'scream', firstRound: 4, weight: 0.8, maxAlive: 2, bounty: 150,
  callout: 'A SCREAMER · KILL IT BEFORE IT CALLS THE HORDE',
  scream: { sight: 45, radius: 32, boost: 1.6, time: 6, gap: 9, calls: 2 }, box: [1.12, 0.9],
};

/** Low and quiet: drags itself along and slips through half-broken barricades. Counter: look down, keep boards up. */
export const CRAWLER: ZombieType = {
  id: 5, name: 'Crawler', health: 70, headMultiplier: 1.6, speed: 1.6, speedJitter: 0.3, reach: 1.3, damage: 16, biteGap: 1,
  sight: 110, windup: 0.3, build: [1, 1, 1], growth: 0.5, gait: 'crawl', firstRound: 3, weight: 2, maxAlive: 6, bounty: 30,
  crawl: { gap: 3 }, box: [1, 1],
};

/** Bloated and covered in glowing pustules: bursts when killed, hurting anyone close and infecting townspeople. Counter: shoot it from range. */
export const BLOATER: ZombieType = {
  id: 6, name: 'Bloater', health: 160, headMultiplier: 1.4, speed: 0.95, speedJitter: 0.15, reach: 1.5, damage: 20, biteGap: 1.4,
  sight: 120, windup: 0.5, build: [1.5, 1.02, 1.45], growth: 0.9, gait: 'bloat', firstRound: 3, weight: 1.5, maxAlive: 4, bounty: 60,
  callout: 'BLOATER · DON\'T LET IT BURST NEXT TO YOU',
  explode: { radius: 4.5, damage: 45, expose: 7 }, box: [1, 1.5],
};

/** The objective's Carrier: a big infected one with a sample sac worth cutting out. Never spawns at random. */
export const CARRIER: ZombieType = {
  id: 7, name: 'Carrier', health: 700, headMultiplier: 1.5, speed: 1.4, speedJitter: 0, reach: 1.7, damage: 35, biteGap: 1.4,
  sight: 150, windup: 0.5, build: [1.22, 1.15, 1.22], growth: 0.9, gait: 'brute', firstRound: 999, weight: 0, maxAlive: 1, bounty: 300,
  callout: 'THE CARRIER · KILL IT FOR A LIVE SAMPLE', skin: 'carrier', box: [1.15, 1.25],
};

/**
 * Patient Zero, the boss. Phase 1: walks you down and spits acid volleys.
 * Phase 2 (under 60%): screams, calling Sprinters to it. Phase 3 (under 25%):
 * fast and frantic, with an infection burst all round it every few seconds.
 */
export const PATIENT_ZERO: ZombieType = {
  id: 8, name: 'Patient Zero', health: 6000, headMultiplier: 1.3, speed: 1.6, speedJitter: 0, reach: 2.6, damage: 40, biteGap: 1.2,
  sight: 200, windup: 0.5, build: [1.65, 1.72, 1.65], growth: 1, gait: 'brute', firstRound: 999, weight: 0, maxAlive: 1, bounty: 2000,
  callout: 'PATIENT ZERO HAS RISEN', skin: 'boss', voice: 'roar', box: [1.72, 1.75],
  ranged: { min: 5, range: 30, gap: 4, windup: 0.8, damage: 18, puddle: { radius: 2, time: 7, dps: 12 } },
  scream: { sight: 60, radius: 40, boost: 1.6, time: 6, gap: 10, calls: 3 },
  boss: { calls: 3, nova: { gap: 6, radius: 6, damage: 30, expose: 16 } },
};

/** Every type, by id. */
export const ZOMBIE_TYPES: readonly ZombieType[] = [SHAMBLER, SPRINTER, BRUTE, SPITTER, SCREAMER, CRAWLER, BLOATER, CARRIER, PATIENT_ZERO];

/** Pick a type for a new zombie in `round`, given how many of each are alive. */
export function pickType(round: number, alive: (t: ZombieType) => number, rand = Math.random): ZombieType {
  const ok = ZOMBIE_TYPES.filter((t) => t.weight > 0 && t.firstRound <= round && alive(t) < t.maxAlive + Math.floor((round - t.firstRound) / 5));
  // Specials grow more common as the rounds go on.
  const w = (t: ZombieType) => (t === SHAMBLER ? t.weight : t.weight * (1 + (round - t.firstRound) * 0.15));
  let r = rand() * ok.reduce((a, t) => a + w(t), 0);
  for (const t of ok) if ((r -= w(t)) <= 0) return t;
  return SHAMBLER;
}
