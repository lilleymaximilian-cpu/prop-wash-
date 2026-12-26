/**
 * Every number behind the police, in one place: what each crime is worth, when
 * the stars go up and down, who turns up and how fast, and how tough they are.
 */
export const POLICE = {
  /*
   * How it builds: every reported crime adds heat, and each star needs so much
   * of it. Nobody goes up more than one star at a time, and each star has to
   * be lived with for a while before the next can come (`hold`), so the top
   * takes a long, serious fight however much is thrown at it. An officer is
   * worth three civilians. Lesser crimes have a ceiling: they can only take
   * it so far by themselves.
   */
  /** Heat needed for each star (1 to 5). */
  stars: [1, 38, 90, 190, 330],
  /** The least time (s) at each star before the next can come: over four and a half minutes from the first to the fifth. */
  hold: [8, 24, 95, 150],
  /** The most heat anyone can build up. */
  maxHeat: 400,

  /** Heat for each crime, once somebody has reported it. */
  crimes: {
    shotsFired: 3,
    aimAtOfficer: 6,
    carTheft: 10,
    /** One of theirs: it's on the radio whether anybody sees or not. */
    policeCarTheft: 28,
    robbery: 24,
    assault: 10,
    hitAndRun: 14,
    murder: 15,
    armoury: 40,
    attackStation: 30,
    hurtOfficer: 6,
    killOfficer: 45,
    wreckPoliceCar: 30,
  },
  /** The most stars a crime can lead to by itself, for the ones that aren't an attack on the police. */
  ceiling: { shotsFired: 2, carTheft: 2, assault: 2, robbery: 3, hitAndRun: 3, murder: 3, aimAtOfficer: 3 },
  /** The stars a crime is worth at the least (one step at a time, as ever). */
  atLeast: { hurtOfficer: 2, attackStation: 2, wreckPoliceCar: 2, killOfficer: 3 },
  /** The least time (s) between two reports of the same crime, for the ones that would pile up. */
  crimeGap: { shotsFired: 4, aimAtOfficer: 6, hurtOfficer: 5, attackStation: 12, armoury: 20 },

  witness: {
    /** A civilian this close (m) who can see it rings it in after `callSec`. */
    civilian: 38,
    /** Gunfire is heard round corners this far off (m). */
    hearing: 55,
    /** An officer this close who can see it reports it at once. */
    officer: 60,
    /** How long (s) it takes them to get to a phone and through: from, to. */
    callSec: [3, 6],
    /** Nobody saw it, or whoever did is dead too: how long (s) before somebody comes across the body. */
    foundSec: [16, 28],
  },

  /** Out of sight this long (s) at each star before one drops. */
  coolSec: [8, 9, 10, 12, 14],
  /** ...but not until somebody's got to where they were last seen, or this long (s) has gone by. */
  waitSec: 38,
  /** In the lock-ups behind Banjo's it blows over this many times quicker, once they've turned up: anywhere among them, and inside one. */
  lieLow: [1, 1.6, 3],
  /** How far (m) an officer can see a wanted player. */
  sight: 65,

  /** Officers on foot and cars after one player, at each star. */
  response: {
    officers: [2, 4, 6, 8, 10],
    cars: [1, 2, 3, 4, 4],
    roadblocks: [0, 0, 1, 2, 2],
    /** The first units set off this long (s) after the report (from, to); they've then got the drive. */
    delaySec: [[17, 27], [14, 20], [10, 15], [10, 15], [10, 15]],
    /** Seconds between units after the first: it builds up in waves. */
    everySec: [14, 12, 9, 8, 7],
    /** Anyone on patrol this close (m) goes straight away. */
    nearby: 60,
  },
  caps: { officers: 18, cars: 7, footPatrols: 3, carPatrols: 2 },
  /** Units never appear closer than this (m) to a player, nor anywhere one can see. */
  spawn: { minDist: 110, maxDist: 230, despawn: 260 },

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
  /** `corner`, `brake`: the most their tyres hold (m/s²), a little under what the same car does with you driving. `sight`: how far (m) a crew can see a car they're after; `keepSec`: how long they still know which way it went. */
  car: {
    health: 100, patrolSpeed: 9, sight: 95, keepSec: 3.5,
    /** How each one drives: flat out (m/s), and picking up speed (m/s²). */
    kinds: {
      police: { speed: 27, corner: 8.5, brake: 9.5, pick: 8.5 },
      armedCar: { speed: 26, corner: 7.6, brake: 9, pick: 7.6 },
      policeTruck: { speed: 20, corner: 5.8, brake: 7.5, pick: 5 },
      mrap: { speed: 21, corner: 6, brake: 7.5, pick: 6 },
    } as Record<string, { speed: number; corner: number; brake: number; pick: number }>,
  },
  heli: { height: 38, radius: 30, speed: 24 },

  /** Officers further than this (m) are drawn plainly. */
  detail: 45,
  /** Snapshots a second to the other players. */
  syncHz: 8,
} as const;

export type Crime = keyof typeof POLICE.crimes;
export type OfficerKind = keyof typeof POLICE.officers;
