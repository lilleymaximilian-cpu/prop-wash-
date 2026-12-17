/**
 * Zombie mode balance. Every number the mode plays by lives here (zombie
 * types themselves are in types.ts), so it can be tuned without touching the AI.
 */
export const ZOMBIES = {
  /**
   * Most zombies alive at once. Each one is posed, drawn (about 30 boxes, in
   * the same instanced draw calls as everyone else), steered and given a hit
   * capsule every frame; 40 keeps a mid-range laptop hosting a room at a
   * playable frame rate on top of the town. Waves bigger than this queue up
   * and come in as others die.
   */
  maxActive: 40,
  /** Seconds of calm before round 1, and between rounds. */
  firstBreak: 12,
  roundBreak: 14,
  /** Zombies in round n: base + perRound × (n − 1), times the player factor below, capped. */
  count: { base: 6, perRound: 4, cap: 160 },
  /** Extra zombies per player beyond the first (0.6 = +60% each). */
  perExtraPlayer: 0.6,
  /** Health grows this much per round (multiplied), and speed this much (added, m/s), up to a ceiling. */
  healthGrowth: 1.12,
  speedGrowth: 0.06,
  speedMaxBonus: 1.6,
  /** Seconds between spawns, shrinking each round to a floor. */
  spawnGap: { start: 1.6, perRound: 0.1, min: 0.35 },
  /** Spawning: never nearer than `minDist` to any player, and only beyond `openDist` unless walls hide the spot. */
  spawn: { minDist: 32, openDist: 75, ring: [40, 95] as [number, number], tries: 24 },
  /** A zombie with no player within this distance for `leashTime` s is recycled closer in. */
  leash: { dist: 160, time: 12 },
  /** Points (shown only for now; spent from phase 4). */
  points: { hit: 10, kill: 60, headshot: 40 },
  /** Hits a player can land per second, at most (the host drops the rest). */
  maxHitsPerSecond: 22,
  /** Largest damage one hit can claim (a bolt rifle headshot with hollow points). */
  maxHitDamage: 600,
  /** Snapshots of the horde per second from the host. */
  snapshotHz: 10,
} as const;
