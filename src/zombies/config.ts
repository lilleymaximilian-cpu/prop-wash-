/**
 * Zombie mode balance. Every number the mode plays by lives here (zombie
 * types themselves are in types.ts), so it can be tuned without touching the AI.
 */
export const ZOMBIES = {
  /** Hemmed in: checked every `every` s; under `progress` m closer means stuck, so it scrambles straight over walls and fences (up to `climb` m) for `scramble` s. */
  stuck: { every: 1.5, progress: 1, scramble: 10, climb: 2.4 },
  /** Beyond this many metres from every player, a zombie's AI runs every other frame. */
  farThink: 60,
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
  points: { hit: 10, kill: 60, headshot: 40, repair: 10 },
  /** Hits a player can land per second, at most (the host drops the rest). */
  maxHitsPerSecond: 22,
  /** Largest damage one hit can claim (a bolt rifle headshot with hollow points). */
  maxHitDamage: 600,
  /** Snapshots of the horde per second from the host. */
  snapshotHz: 10,
} as const;

/** The outbreak among the townspeople (infection.ts). Times in seconds, levels 0–100. */
export const INFECTION = {
  /** Seconds from a bite until worse (Exposed → Infected), and until turning (Infected → Turned), as [min, max]. */
  exposedTime: [30, 45] as [number, number],
  infectedTime: [15, 25] as [number, number],
  /** The outbreak's own district starts here. */
  startLevel: 35,
  /** Each second, a district's level rises this much per zombie in it, and per turned person waiting there. */
  perZombie: 0.08,
  perPending: 0.04,
  /** …and falls this much with no zombies in it. */
  calmDecay: 0.05,
  /** Above `spillFrom`, a district spreads to others within `neighbourDist` m at `spillRate` × the excess per second. */
  spillFrom: 50,
  spillRate: 0.01,
  neighbourDist: 280,
  /** No district rises faster than this per second. */
  maxRisePerSecond: 1,
  /** Each turning raises its district; each kill there and each round survived pushes it back. */
  turnRaise: 3,
  killPushBack: 0.6,
  roundPushBack: 4,
  /** Out of sight (beyond `farDist` m of every player), healthy people catch it at level/100 × this per second. */
  farDist: 150,
  farExposePerSecond: 0.004,
  /** The share of townspeople sick or waiting to turn at once: base + perRound × (round − 1), up to max. */
  cap: { base: 0.1, perRound: 0.04, max: 0.5 },
  /** Someone who turns this close to a player does it right there; further off, they come in later as a round's zombie. */
  turnInPlaceDist: 90,
  /** Healthy people this close to a zombie react: flee, or (shelterChance) run for a front door within shelterRange. */
  scareDist: 16,
  shelterChance: 0.45,
  shelterRange: 45,
  /** A frightened person within helpDist of a player calls for help, at most every helpGap s. */
  helpDist: 70,
  helpChance: 0.3,
  helpGap: 20,
} as const;

/** Safe-house barricades (see barricades.ts). */
export const BARRICADES = {
  /** Boards on a full barricade (every opening starts the run fully boarded). */
  boards: 6,
  /** Seconds a zombie needs to tear off one board. */
  tearGap: 1.1,
  /** Seconds between boards when a player repairs (holding the button). */
  repairGap: 0.7,
  /** How close a player must stand to an opening to repair it (m). */
  repairDist: 2.4,
  /** Repairs that pay points, per round per player (stops board-farming). */
  paidRepairsPerRound: 30,
  /** Warn players this close when a barricade is broken (m). */
  warnDist: 30,
};

/** Spending points, perks, going down and reviving (zombie mode). */
export const ECONOMY = {
  /** Spare rounds you start a run (and every respawn) with. */
  startReserve: 150,
  /** Ammo crate: price, and the spare rounds it fills you up to. */
  ammo: { cost: 250, reserve: 300 },
  /** How close to a crate or cabinet you must be to buy (m). */
  buyDist: 1.8,
  /** Perks (lost when you go down). Original names. */
  perks: {
    thickSkin: { name: 'THICK SKIN', cost: 1500, maxHp: 175, colour: 0xc0392b },
    fastHands: { name: 'FAST HANDS', cost: 1200, reload: 0.55, colour: 0x2e86c1 },
    deadeye: { name: 'DEADEYE ROUNDS', cost: 2000, damage: 1.5, colour: 0xd4ac0d },
  },
  /** Seconds a downed player lasts before bleeding out. */
  bleedOut: 30,
  /** Seconds to revive a downed teammate (stay close). */
  reviveTime: 3,
  reviveDist: 2.2,
  /** Health you get back up with. */
  reviveHp: 50,
  /** Points for a revive. */
  revivePoints: 150,
};
export type PerkId = keyof typeof ECONOMY.perks;
/** Which perk each safe house's cabinet sells (by house index). */
export const HOUSE_PERKS: PerkId[] = ['thickSkin', 'fastHands', 'deadeye', 'thickSkin', 'fastHands', 'deadeye'];

/** Ending the outbreak: the four-stage objective, the boss and the endings. */
export const OBJECTIVE = {
  /** Clues: how close you must get to pick one up, and when its house's nest wakes (m). */
  clueDist: 1.6,
  nestDist: 25,
  nestZombies: 2,
  /** Cure components: stand this close to a scientist / generator, for this long (s). */
  holdDist: 3,
  scientistTime: 8,
  generatorTime: 12,
  /** The Carrier appears when a player is this close to its spot; its sample is picked up this close. */
  carrierWake: 70,
  pickDist: 1.6,
  /** The lab: stay within `labDist` for `labTime` s; zombies come in `labWave` at a time every `labGap` s. */
  labDist: 12,
  labTime: 90,
  labGap: 20,
  labWave: 3,
  /** Patient Zero rises when a player is this close to the source district's centre. */
  bossWake: 45,
  /** Its health per extra player, times its base. */
  bossPerExtraPlayer: 0.6,
  /** The cure canister it drops: walk this close to release the cure. */
  releaseDist: 2,
  /** Points to every player for each objective step. */
  points: { clue: 100, component: 300, lab: 500, cure: 1000 },
  /** Seconds the results screen shows before the run ends. */
  resultsTime: 12,
};

/** Power-ups dropped by zombies (zombie mode). Original names. */
export const POWERUPS = {
  /** Chance a kill drops one, the least time between drops (s), and how many can lie about at once. */
  chance: 0.045,
  gap: 20,
  maxOnGround: 2,
  /** Seconds one lies there before it fades (it blinks for the last 5), and how close you must walk to take it. */
  life: 25,
  pickDist: 1.6,
  kinds: {
    fullMags: { name: 'FULL MAGS', colour: 0x3fa9ff, about: 'everyone topped up with spare ammo' },
    bloodMoney: { name: 'BLOOD MONEY', colour: 0xffd23f, about: 'double points for everyone', time: 20 },
    cleanse: { name: 'CLEANSE', colour: 0xffffff, about: 'every zombie close by drops', radius: 40 },
    ironNerve: { name: 'IRON NERVE', colour: 0x9dff3a, about: 'no zombie can hurt the team', time: 10 },
  },
};
export type PowerKind = keyof typeof POWERUPS.kinds;

/** Zombie mode: banks of light fog scattered round the town. */
export const MIST = {
  banks: 46,
  /** Where they're scattered: a square this far either side of the middle of town. */
  centre: { x: -20, z: -55 },
  spread: 300,
  /** Width of a bank (m); each is about a quarter as tall. */
  width: [28, 60] as [number, number],
  colour: 0xc4dcb8,
  opacity: 0.65,
};

/** Rifts torn across the sky during a zombie run (zombies/rifts.ts). */
export const RIFTS = {
  count: 11,
  /** How far out they sit (m; inside the sky dome and the camera's far plane). */
  distance: 1000,
  width: [260, 520] as [number, number],
  opacity: 0.85,
};

/** The victory cutscene when Patient Zero dies (zombies/victory.ts), in seconds. */
export const VICTORY = {
  /** The cure canister bursts this long in, and the wave of cure goes out. */
  burst: 3.2,
  /** How fast the wave of cure spreads (m/s). */
  waveSpeed: 110,
  /** Cut to the scientist with a pint outside the Coach and Horses. */
  pub: 10,
  /** The whole cutscene; then the results. */
  length: 14.5,
};
