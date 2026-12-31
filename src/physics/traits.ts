/**
 * What makes each of the army's vehicles its own thing, over and above how it
 * drives (config.cars, tuning.ts) and where people sit (carSeats.ts): what it
 * can take, the gun on it, the noise its engine makes, and the one trick it
 * has (X / E at the wheel). Keyed by strike/vehicle.ts kind id; anything not
 * here is an ordinary car.
 */

/** The gun's sort: how it fires, and what it's called. */
export interface MainGun {
  /**
   * cannon: one big shell, then a wait. auto: a burst of small ones out of a
   * belt, then a wait. mg: for as long as you hold it. flak: two barrels in
   * turn, till they overheat. rockets: a ripple onto the spot you're looking
   * at, only with the launcher up and the truck stopped. none: just a camera.
   */
  kind: 'cannon' | 'auto' | 'mg' | 'flak' | 'rockets' | 'none';
  name: string;
  /** Seconds between rounds. */
  gap: number;
  /** Rounds before it has to stop, and for how long. */
  belt: number;
  reload: number;
  /** How hard a round is on a vehicle (a machine-gun round is 1), and how much more on something flying. */
  power: number;
  air?: number;
  /** Kick (m). */
  kick: number;
}

export interface Arms {
  /** What the seat's called when you get into it. */
  title: string;
  /** The ring it turns on: up and back from the vehicle's ground point (m). */
  ring: readonly [y: number, z: number];
  /** Where the barrels hinge (m, vehicle coordinates), the muzzles' sides, and how far ahead of the hinge they are. */
  hinge: readonly [y: number, z: number];
  sides: readonly number[];
  long: number;
  /** Turning (rad/s), and as far down and up as it goes (rad). */
  turn: number;
  lift: readonly [down: number, up: number];
  main: MainGun;
  /** A second gun, on LB. */
  coax?: string;
  /** The camera: back and up (m). */
  camera: readonly [back: number, up: number];
}

/** An engine: its revs at idle and how many more to the red line, cylinders, how bright (1: a V8 car) and how loud. */
export interface Voice {
  idle: number;
  span: number;
  cyl: number;
  bright: number;
  level: number;
  /** Clanking tracks as well. */
  tracks?: boolean;
  /** An electric motor's whine instead. */
  electric?: boolean;
}

export type Trick = 'horn' | 'winch' | 'smoke' | 'boost' | 'launcher' | 'radar' | 'wheelie' | 'blade' | 'nightEye';

export interface Traits {
  /** What it can take before it's destroyed (a car: 600). */
  hp: number;
  /** Runs on tracks: turns on the spot, no skid marks. */
  tracked?: boolean;
  /** Yours only until you respawn: taken where it stands, never picked in the Hangar. */
  borrowed?: boolean;
  arms?: Arms;
  voice?: Voice;
  trick?: Trick;
  /** Where its exhaust comes out (m, vehicle coordinates), for the smoke. */
  exhaust?: readonly [number, number, number];
}

const DIESEL: Voice = { idle: 650, span: 1900, cyl: 6, bright: 0.75, level: 1.05 };

const MG = (over: Partial<MainGun> = {}): MainGun => ({ kind: 'mg', name: 'MACHINE GUN', gap: 0.1, belt: Infinity, reload: 0, power: 1, kick: 0.05, ...over });

const TRAITS: Record<string, Traits> = {
  bus: { hp: 1700, borrowed: true },
  police: { hp: 600, borrowed: true },
  armedCar: { hp: 600, borrowed: true },
  policeTruck: { hp: 600, borrowed: true },
  tank: {
    hp: 30000,
    tracked: true,
    borrowed: true,
    exhaust: [0.9, 1.35, 3.7],
    arms: {
      title: 'TANK GUNNER', ring: [2.1, 0.4], hinge: [2.1, 0.4], sides: [0], long: 6.8, turn: 1.5, lift: [-0.12, 0.3],
      main: { kind: 'cannon', name: 'CANNON', gap: 3, belt: 1, reload: 3, power: 1, kick: 0.45 }, coax: 'TANK MG', camera: [11, 2.2],
    },
  },
  // Quick to get about in, a gun that points anywhere, and doors that stop very little.
  humvee: {
    hp: 1000,
    borrowed: true,
    trick: 'horn',
    voice: { idle: 750, span: 2900, cyl: 8, bright: 0.8, level: 1 },
    exhaust: [1.05, 0.55, 1.2],
    arms: { title: 'HUMVEE GUNNER', ring: [1.88, 0.3], hinge: [2.26, -0.04], sides: [0], long: 1.35, turn: 3.4, lift: [-0.35, 0.75], main: MG({ name: 'ROOF GUN', gap: 0.115, power: 1.25 }), camera: [8.5, 1.9] },
  },
  van: { hp: 700, voice: { idle: 820, span: 3500, cyl: 4, bright: 0.8, level: 1 } },
  // Room for six and a winch on the front; no gun and no armour.
  humveeBed: { hp: 850, borrowed: true, trick: 'winch', voice: { idle: 750, span: 3000, cyl: 8, bright: 0.85, level: 1 }, exhaust: [1.05, 0.55, 1.2] },
  // Shrugs off rounds and hides itself in smoke, but heavy, slow to get going and unarmed.
  humveeArmour: { hp: 2600, borrowed: true, trick: 'smoke', voice: { idle: 680, span: 2500, cyl: 8, bright: 0.65, level: 1.1 }, exhaust: [1.05, 0.55, 1.2] },
  apc: {
    hp: 5200,
    borrowed: true,
    trick: 'smoke',
    voice: { ...DIESEL, cyl: 8, level: 1.2 },
    exhaust: [1.35, 1.9, -1.2],
    arms: { title: 'APC GUNNER', ring: [2.75, -0.4], hinge: [2.86, -0.75], sides: [0], long: 2.1, turn: 1.9, lift: [-0.15, 0.6], main: { kind: 'auto', name: 'AUTOCANNON', gap: 0.24, belt: 24, reload: 3.6, power: 4, kick: 0.12 }, coax: 'APC MG', camera: [10.5, 2.3] },
  },
  // The quickest thing the army's got off the road, and there's nothing between you and what's shooting at you.
  buggy: {
    hp: 420,
    borrowed: true,
    trick: 'boost',
    voice: { idle: 950, span: 6300, cyl: 4, bright: 1.35, level: 0.95 },
    exhaust: [0.3, 0.75, 1.95],
    arms: { title: 'BUGGY GUNNER', ring: [1.72, 0.72], hinge: [2.0, 0.36], sides: [0], long: 1.2, turn: 4.2, lift: [-0.3, 0.8], main: MG({ name: 'ROLL-CAGE GUN', gap: 0.085, power: 0.8 }), camera: [7.2, 1.7] },
  },
  truck: { hp: 950, borrowed: true, trick: 'horn', voice: DIESEL, exhaust: [1.2, 1.0, -1.4] },
  // Flattens a whole yard from the next hill; helpless on the move and close in.
  mlrs: {
    hp: 1000,
    borrowed: true,
    trick: 'launcher',
    voice: DIESEL,
    exhaust: [1.2, 2.9, -1.5],
    arms: {
      title: 'ROCKET GUNNER', ring: [1.7, 2.35], hinge: [1.78, 3.05], sides: [-0.95, -0.6, -0.25, 0.25, 0.6, 0.95], long: 4.4, turn: 0.75, lift: [0, 0.95],
      main: { kind: 'rockets', name: 'ROCKETS', gap: 0.38, belt: 12, reload: 16, power: 1, kick: 0 }, camera: [13, 4],
    },
  },
  // Murder on anything that flies; its own armour won't stop a tank.
  flak: {
    hp: 4200,
    tracked: true,
    borrowed: true,
    trick: 'radar',
    voice: { ...DIESEL, idle: 700, span: 2200, tracks: true, level: 1.1 },
    exhaust: [1.4, 1.35, 1.2],
    arms: { title: 'ANTI-AIRCRAFT GUNNER', ring: [1.55, 0.35], hinge: [2.08, 0.1], sides: [-1.32, 1.32], long: 3.4, turn: 3, lift: [-0.08, 1.3], main: { kind: 'flak', name: 'TWIN GUNS', gap: 0.065, belt: 70, reload: 2.6, power: 1.1, air: 4, kick: 0.1 }, camera: [11, 2.6] },
  },
  moto: { hp: 180, borrowed: true, trick: 'wheelie', voice: { idle: 1500, span: 7400, cyl: 1.6, bright: 1.7, level: 0.85 }, exhaust: [0.2, 0.75, 0.9] },
  // Nothing stops it and nothing hurries it.
  dozer: { hp: 9000, tracked: true, borrowed: true, trick: 'blade', voice: { ...DIESEL, idle: 560, span: 1500, tracks: true, level: 1.25 }, exhaust: [0.45, 3.1, -1.2] },
  robot: {
    hp: 160,
    tracked: true,
    borrowed: true,
    trick: 'nightEye',
    voice: { idle: 0, span: 0, cyl: 1, bright: 1, level: 0.5, electric: true },
    arms: { title: 'SCOUT ROBOT', ring: [0.34, 0.02], hinge: [0.7, 0.02], sides: [0], long: 0.12, turn: 7, lift: [-0.7, 0.9], main: { kind: 'none', name: 'CAMERA', gap: 1, belt: 1, reload: 0, power: 0, kick: 0 }, camera: [0, 0] },
  },
};

const PLAIN: Traits = { hp: 600 };

export function traits(kind: string): Traits {
  return TRAITS[kind] ?? PLAIN;
}

/** What each trick is called on the button (X / E): switched off, and on. */
export const TRICK_LABEL: Record<Trick, readonly [string, string]> = {
  horn: ['SOUND THE HORN', 'SOUND THE HORN'],
  winch: ['HOOK UP THE WINCH', 'LET THE WINCH GO'],
  smoke: ['LAUNCH SMOKE', 'SMOKE RELOADING'],
  boost: ['BOOST', 'BOOST RECHARGING'],
  launcher: ['RAISE THE LAUNCHER', 'LOWER THE LAUNCHER'],
  radar: ['RADAR: TRACK AIRCRAFT', 'RADAR OFF'],
  wheelie: ['WHEELIE', 'WHEELIE'],
  blade: ['RAISE THE BLADE', 'LOWER THE BLADE'],
  nightEye: ['NIGHT CAMERA', 'DAY CAMERA'],
};
