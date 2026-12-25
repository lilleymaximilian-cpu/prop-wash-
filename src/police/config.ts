/**
 * Every number behind the police, in one place: what each crime is worth, when
 * the stars go up and down, who turns up and how fast, and how tough they are.
 */
export const POLICE = {
  /** Heat needed for each star (1 to 5). */
  stars: [1, 25, 60, 110, 180],
  /** The most heat anyone can build up. */
  maxHeat: 220,

  /** Heat for each crime, once somebody has reported it. */
  crimes: {
    shotsFired: 4,
    aimAtOfficer: 6,
    carTheft: 14,
    /** One of theirs: it's on the radio whether anybody sees or not. */
    policeCarTheft: 28,
    robbery: 26,
    assault: 16,
    hitAndRun: 24,
    murder: 30,
    armoury: 45,
    attackStation: 45,
    hurtOfficer: 28,
    killOfficer: 48,
    wreckPoliceCar: 40,
  },
  /** The least time (s) between two reports of the same crime, for the ones that would pile up. */
  crimeGap: { shotsFired: 4, aimAtOfficer: 6, attackStation: 12, armoury: 20 },

  witness: {
    /** A civilian this close (m) who can see it rings it in after `callSec`. */
    civilian: 38,
    /** Gunfire is heard round corners this far off (m). */
    hearing: 55,
    /** An officer this close who can see it reports it at once. */
    officer: 60,
    callSec: 2.5,
  },

  /** Out of sight this long (s) at each star before one drops. */
  coolSec: [12, 16, 20, 26, 34],
  /** ...but not until somebody's got to where they were last seen, or this long (s) has gone by. */
  waitSec: 40,
  /** In the lock-ups behind Banjo's it blows over this many times quicker, once they've turned up: anywhere among them, and inside one. */
  lieLow: [1, 1.5, 2.2],
  /** How far (m) an officer can see a wanted player. */
  sight: 65,

  /** Officers on foot and cars after one player, at each star. */
  response: {
    officers: [2, 4, 7, 10, 10],
    cars: [0, 2, 3, 4, 4],
    roadblocks: [0, 0, 1, 2, 2],
    /** The first units set off this long (s) after the star went up. */
    delaySec: [2, 3, 3, 4, 4],
    /** Seconds between units after the first. */
    everySec: 4,
  },
  caps: { officers: 22, cars: 8, footPatrols: 3, carPatrols: 2 },
  /** Units never appear closer than this (m) to a player, nor anywhere one can see. */
  spawn: { minDist: 75, maxDist: 210, despawn: 260 },

  military: {
    /** Seconds at five stars before the army comes. */
    delaySec: 45,
    /** Players this close (m) to the middle of the base are fair game for its guards. */
    baseRadius: 62,
    /** The army's camp in the woods is a site of theirs too: its own guards still defend it. False: they leave you alone below five stars. */
    campDefends: true,
    campMargin: 25,
    /** How far (m) the police pull back to when the army takes over. */
    perimeter: 45,
  },

  /** The siren (s): how long it sounds as a chase starts, each burst after that, about how long between them, and how long without one before a chase counts as new. */
  siren: { first: 5, burst: 2.6, gap: 24, fresh: 40 },

  arrest: { reach: 1.7, seconds: 3 },
  search: { seconds: 25, radius: 22 },

  officers: {
    patrol: { health: 70, damage: 7, speed: 4.3, gap: 0.55, range: 32 },
    sergeant: { health: 90, damage: 8, speed: 4.2, gap: 0.5, range: 34 },
    armed: { health: 120, damage: 9, speed: 4.4, gap: 0.16, range: 55 },
    riot: { health: 150, damage: 14, speed: 3.7, gap: 1.1, range: 2 },
    /** The bank's own guards. */
    security: { health: 60, damage: 6, speed: 4, gap: 0.6, range: 26 },
  },
  /** What a round to the head does, whatever the gun (not to a riot officer, whose helmet takes one). */
  headshot: 400,
  /** A car going this fast (m/s) kills anybody it hits, shield or not. */
  runOver: 4,
  /** How much of a shot from the front a riot shield lets through. */
  shieldLeak: 0.1,
  /** `sight`: how far (m) a crew can see a car they're after; `keepSec`: how long they still know which way it went. */
  car: { health: 100, speed: 27, patrolSpeed: 9, sight: 95, keepSec: 3.5 },
  heli: { height: 38, radius: 30, speed: 24 },

  /** Officers further than this (m) are drawn plainly. */
  detail: 45,
  /** Snapshots a second to the other players. */
  syncHz: 8,
} as const;

export type Crime = keyof typeof POLICE.crimes;
export type OfficerKind = keyof typeof POLICE.officers;
