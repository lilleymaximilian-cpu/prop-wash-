/**
 * Every number behind the bank heist, in one place: timers, what the loot is
 * worth and weighs, how many police come, and what it pays.
 */
export const HEIST = {
  /** Holding a gun on somebody in the bank this long (s) starts it. */
  drawSec: 0.9,
  /** Minutes before the vault's full again after a job (won or lost). */
  cooldownMin: 5,
  failedMin: 1,

  difficulty: {
    normal: { label: 'Normal', drillSec: 70, jams: 2, policeSec: 50, lullSec: 26, waveScale: 1, pay: 1, guards: 5 },
    hard: { label: 'Hard', drillSec: 95, jams: 3, policeSec: 35, lullSec: 18, waveScale: 1.5, pay: 1.6, guards: 5 },
  },

  crowd: {
    /** Pointing a gun around keeps people within this far (m), that you can see, too scared to move... */
    reach: 16,
    /** ...for this long (s) after you look away. */
    fearSec: 9,
    /** Then it takes them this long (s) to pluck up the courage and press the silent alarm. */
    nerveSec: 5,
    /** The odds that a customer by the doors runs for it at the start. */
    runOdds: 0.55,
  },

  drill: { setupSec: 2.5, unjamSec: 3, /** Never jams in the first or last this much of the job (0-1). */ clear: 0.12 },

  /** One bag each: how much it holds (kg), and your speed with it full (1 = no slower). */
  bag: { max: 40, slowest: 0.55 },
  /** `value` is a range (£); `kg` for one lot; `sec` to bag it. */
  loot: {
    counted: { label: 'CASH', value: [5000, 9000], kg: 5, sec: 1.6 },
    cash: { label: 'CASH', value: [14000, 20000], kg: 9, sec: 2.2 },
    gold: { label: 'GOLD', value: [32000, 40000], kg: 15, sec: 3 },
    box: { label: 'DEPOSIT BOX', value: [3000, 34000], kg: 3, sec: 5.5 },
  },
  /** Lots of gold on each pallet. */
  goldLots: 2,

  police: {
    /** Officers in each push into the bank, and how many stars (so which units) it comes with. The last repeats, bigger each time. */
    waves: [
      { n: 3, stars: 2, kinds: ['patrol', 'patrol', 'sergeant'] },
      { n: 5, stars: 3, kinds: ['armed', 'armed', 'patrol'] },
      { n: 6, stars: 4, kinds: ['armed', 'riot', 'armed'] },
    ],
    more: 1,
    /** The most inside at once, and seconds between one and the next. */
    atOnce: 7,
    gapSec: 1.1,
    /** A push that's dragged on this long (s) is over anyway. */
    longestSec: 75,
    /** How far (m) from the building the rest hold the cordon. */
    cordon: 27,
    /** Stars when the alarm goes (each push then brings its own), and never more than this many: the police keep hold of it, no army. */
    alarmStars: 2,
    maxStars: 4,
    /** Stars you're left with to shake off when you get out, at least. */
    escapeStars: 3,
  },

  pay: {
    /** Under this many seconds, start to finish: a bonus of up to this share of the loot. */
    fastSec: 420,
    fast: 0.15,
    /** Nobody in the bank hurt. */
    unharmed: 0.2,
    /** Taken off for each civilian killed (£). */
    fine: 4000,
  },
  /** How near (m) the drop-off you have to get. */
  dropReach: 5,
} as const;

export type HeistDifficulty = keyof typeof HEIST.difficulty;
export type LootKind = keyof typeof HEIST.loot;
