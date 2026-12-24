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

  /**
   * `guardGap`: seconds between one of the bank's guards going for his gun and
   * the next. `atOnce` and `gapSec`: the most police inside at once, and the
   * seconds between one coming in and the next.
   */
  difficulty: {
    normal: { label: 'Normal', drillSec: 70, jams: 2, policeSec: 50, lullSec: 24, waveScale: 1, atOnce: 7, gapSec: 1, guardGap: 1.6, pay: 1, guards: 5, sharp: 1, radioSec: 3.2, digits: 4 },
    hard: { label: 'Hard', drillSec: 95, jams: 3, policeSec: 35, lullSec: 15, waveScale: 1.6, atOnce: 10, gapSec: 0.6, guardGap: 0.5, pay: 1.6, guards: 5, sharp: 1.35, radioSec: 2.2, digits: 5 },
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

  /**
   * The quiet way in. (`sharp` above makes guards and cameras notice that much
   * quicker and see further; `radioSec` is how long you've got to stop one
   * who's seen you; `digits` is how many the vault's keypad wants.)
   */
  quiet: {
    guard: {
      /** How far (m) a guard sees, half the angle he sees over (degrees), and how near he'll notice you whichever way he's facing. */
      sees: 13,
      angle: 58,
      near: 1.1,
      /** Seconds for him to be sure of you: right in front of him, and at the edge of his sight. */
      sureNear: 0.55,
      sureFar: 2.6,
      /** Walking his beat, and going to see what that was (m/s). */
      walk: 1.35,
      hurry: 2.1,
      /** Seconds stood at each end of his beat, and looking round where he thought he saw something. */
      stops: [2, 6],
      searchSec: 6,
    },
    /** Crouched, it takes them this many times as long to notice you; with a gun up, this much. */
    crouched: 1.7,
    armed: 0.35,
    /** Tellers and the manager aren't paid to look: this many times as long. */
    staff: 1.8,
    /** How far off (m) they hear you: running, walking, a suppressed shot, breaking glass, the vault door, a slip on the keypad. (Crouched, you make no noise.) */
    hear: { run: 8, walk: 2.6, shot: 10, glass: 15, vault: 7, keypad: 5 },
    camera: {
      sees: 12,
      angle: 27,
      sureSec: 1.7,
      /** How far it swings each way (degrees), and how long there and back takes (s). */
      swing: 38,
      cycleSec: 11,
      /** Seconds before the man on the screens sends someone to look at a dead one. */
      deadSec: 5,
    },
    /** Seconds holding the button: a lock, the switch for the cameras, the card off a desk, the card off the manager's belt, and the card through the reader. */
    pickSec: 4.5,
    switchSec: 2.5,
    takeSec: 0.8,
    liftSec: 2,
    swipeSec: 0.8,
    /** The keypad: how fast the needle goes (degrees/s) and how much quicker each time, how wide the green is (degrees), and slips before it locks up. */
    hack: { speed: 165, quicker: 1.09, green: 52, slips: 3 },
    /** Seconds after you've got out clean before somebody opens the vault, and the stars that brings. */
    foundSec: [45, 70],
    foundStars: 2,
  },

  drill: { setupSec: 2.5, unjamSec: 3, /** Never jams in the first or last this much of the job (0-1). */ clear: 0.12 },

  /** Robbing it with friends. */
  crew: {
    /** Knocked down, how long (s) you last, how long it takes to get you up, how near (m) they have to be, and your health when you are. */
    bleedSec: 40,
    reviveSec: 3,
    reviveReach: 2.2,
    reviveHp: 60,
    /** Killed while the others are still in there: this long (s) before you're back, across the road and empty-handed. */
    backSec: 20,
    /** Each extra pair of hands brings this much more police in every push, and this many more allowed inside at once. */
    morePolice: 0.35,
    moreAtOnce: 1,
    /** A walk-in job (nobody picked it from the menu): anyone in the room this near (m) is in on it. */
    near: 40,
    /** Seconds a dropped bag's worth going back for, once you're all away. */
    bagSec: 45,
  },

  /** One bag each: how much it holds (kg), and your speed with it full (1 = no slower). */
  bag: { max: 40, slowest: 0.55 },
  /** `value` is a range (£); `kg` for one lot; `sec` to bag it. */
  loot: {
    counted: { label: 'CASH', value: [5000, 9000], kg: 5, sec: 1.6 },
    cash: { label: 'CASH', value: [14000, 20000], kg: 9, sec: 2.2 },
    gold: { label: 'GOLD', value: [32000, 40000], kg: 15, sec: 3 },
    box: { label: 'DEPOSIT BOX', value: [3000, 34000], kg: 3, sec: 5.5 },
  },
  /** How many of the big deposit boxes have something in them. */
  boxes: 8,
  /** Lots of gold on each pallet. */
  goldLots: 2,

  police: {
    /** Officers in each push into the bank, and how many stars (so which units) it comes with. The last repeats, bigger each time. */
    waves: [
      { n: 4, stars: 2, kinds: ['patrol', 'patrol', 'sergeant'] },
      { n: 5, stars: 3, kinds: ['armed', 'armed', 'patrol'] },
      { n: 6, stars: 4, kinds: ['armed', 'riot', 'armed'] },
    ],
    more: 1,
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
    /** In and out without the alarm going. */
    unseen: 0.4,
    /** Taken off for each civilian killed (£). */
    fine: 4000,
  },
  /** How near (m) the drop-off you have to get. */
  dropReach: 5,

  /** What it looks and sounds like (see show.ts). */
  show: {
    /** Seconds round for a beacon, for the lights to go, before the shutters start down, and how long those take. */
    beaconSec: 1.7,
    dimSec: 0.5,
    shutterWait: 0.7,
    shutterSec: 1.5,
    /** Notes in the air: how many at most, how long (s) they lie about, and how many go up when you bag a stack, open the vault, drop a bag and hand it over. */
    notes: { max: 260, lieSec: 14, stack: 12, vault: 46, dropped: 22, handed: 30 },
    /** The bell rings this long (s), the first part of it loud. */
    bellSec: 30,
    bellLoud: 8,
    /** The music starts pulling tight this long (s) before a push. */
    tightSec: 12,
  },
} as const;

export type HeistDifficulty = keyof typeof HEIST.difficulty;
export type LootKind = keyof typeof HEIST.loot;
