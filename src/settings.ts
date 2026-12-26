import { config } from './config';
import type { AxisRates } from './physics/rates';
import type { RaceDifficulty } from './race/config';

/**
 * Player-adjustable settings: defaults come from config.ts,
 * saved changes are layered on top from localStorage.
 */
/**
 * How gory kills are:
 *   low     no blood, no pools, bodies stay whole
 *   normal  a spray of blood, a pool under the body, limbs off only right under the blast
 *   extra   heavy spray and mist, gibs and splatter, more limbs off further out, pulsing bleed
 */
export type GoreLevel = 'low' | 'normal' | 'extra';
export const GORE_LEVELS: readonly GoreLevel[] = ['low', 'normal', 'extra'];

/**
 * Where gamepad throttle comes from:
 *   rightTrigger    RT, 0–100%
 *   leftStickY      left stick full travel: bottom 0%, centre 50%, top 100%
 *   leftStickUpper  left stick: centre (and below) 0%, top 100%
 */
export type ThrottleSource = 'rightTrigger' | 'leftStickY' | 'leftStickUpper';
export const THROTTLE_SOURCES: readonly ThrottleSource[] = ['rightTrigger', 'leftStickY', 'leftStickUpper'];
export const THROTTLE_SOURCE_LABELS: Record<ThrottleSource, string> = {
  rightTrigger: 'Right trigger',
  leftStickY: 'Left stick, centre = 50%',
  leftStickUpper: 'Left stick, centre = 0%',
};

export interface InputSettings {
  deadzoneLeft: number;
  deadzoneRight: number;
  /** Invert flags per raw stick axis (LX, LY, RX, RY). */
  invert: { lx: boolean; ly: boolean; rx: boolean; ry: boolean };
  throttleSource: ThrottleSource;
  /** Which button names to show: by the controller in use, or always Xbox / PlayStation ones (input/padStyle.ts). */
  padSymbols: 'auto' | 'xbox' | 'ps';
  /** Look speed through a sight or scope, times the automatic zoom-matched speed (1 = matched). */
  scopeSpeed: number;
  /** How fast the right stick turns your view with a gun (on foot, in a car, on the chain gun), 1 = default. */
  lookSpeed: number;
}

/**
 * Flight-feel values tunable from the Physics menu page. Multipliers are
 * relative to the defaults in config.ts (1 = default).
 */
export interface PhysicsSettings {
  massKg: number;
  thrustToWeight: number;
  /** Gravity as a multiple of Earth's. */
  gravityScale: number;
  /** Multiplier on all air drag. */
  dragScale: number;
  /** Motor spool-up time constant (ms). */
  spoolMs: number;
  /** Multiplier on the rate-controller gains: higher = rotation locks in harder. */
  rotationResponse: number;
  /** Torque lag (ms): how long the motors take to change rotation. Higher feels heavier. */
  rotationLagMs: number;
}

/** Hangar choices. Ids are keys of config.models / config.bombs; colours index config.colours. */
export interface DroneSettings {
  model: string;
  frameColour: number;
  accentColour: number;
  /** Prop colour, indexes config.colours. */
  propColour: number;
  bomb: string;
}

/** Hangar → Car. `model` is a key of config.cars; `colour` indexes config.colours. */
export interface CarSettings {
  model: string;
  colour: number;
  /** Start each life in the car rather than the drone. */
  startInCar: boolean;
  /** Start each life on foot, standing by the parked car (wins over startInCar). */
  startOnFoot: boolean;
}

/** Acro rates per axis (Rates menu page). */
export interface RateSettings {
  roll: AxisRates;
  pitch: AxisRates;
  yaw: AxisRates;
}

/** Camera menu page. */
export interface CameraSettings {
  /** FPV camera tilt above the drone's horizontal plane (deg). */
  uptiltDeg: number;
  /** FPV horizontal field of view (deg). */
  fovDeg: number;
  /** Chase camera distance behind the drone (m). */
  chaseDistance: number;
}

export type GraphicsQuality = keyof typeof config.graphics.quality;
export const GRAPHICS_QUALITIES: readonly GraphicsQuality[] = ['potato', 'low', 'medium', 'high'];

export interface Settings {
  input: InputSettings;
  physics: PhysicsSettings;
  drone: DroneSettings;
  car: CarSettings;
  /** Hangar → Armoury: the rifle's set-up (see strike/loadout.ts; checked when used). */
  rifle: { gun: string; optic: string; muzzle: string; mag: string; grip: string; laser: string; finish: string; barrel: string; stock: string; reticle: string; ammo: string; torch: string };
  /** Each gun's own set-up, kept for when you switch back to it (the current gun's is `rifle`). */
  rifleSetups: Record<string, RifleSetup>;
  rates: RateSettings;
  camera: CameraSettings;
  /** Gore: blood, dismemberment and body damage (see strike/strikeWorld.ts killPerson). */
  /** Quality preset, gore level, night instead of day, and automatic resolution (world/autoResolution.ts). */
  graphics: { quality: GraphicsQuality; gore: GoreLevel; night: boolean; autoRes: boolean; bloom: boolean; prompts: boolean; minimap: boolean; view: number; killFeed: boolean; sky: string };
  /** Index into the map's spawn points (world/layout.ts SPAWNS). */
  spawnIndex: number;
  /** Volumes 0..1: master, motors (relative to master) and radio callouts. */
  volume: number;
  motorVolume: number;
  voiceVolume: number;
  /** Hit-marker ticks and kill sounds, relative to master. */
  hitVolume: number;
  /** Soundtrack volume 0..1, and whether it carries on playing in flight. */
  musicVolume: number;
  musicInFlight: boolean;
  /** Which soundtrack track plays (index into audio/tracks.ts TRACKS), or -1 for all of them in turn. */
  musicTrack: number;
  /** Race for Slips: how good the computer's driver is. */
  raceLevel: RaceDifficulty;
  /** Race for Slips with fewer flashes and less shake. */
  raceCalm: boolean;
  /** Hangar → Player appearance: 'soldier', 'recon', 'arctic' or 'scientist' (only once unlocked). */
  look: string;
  /** Things earned: the mad scientist look, unlocked by beating Zombies. */
  unlocked: { scientist: boolean };
}

const STORAGE_KEY = 'propwash.settings.v1';

function defaults(): Settings {
  return {
    input: {
      deadzoneLeft: config.input.deadzoneLeft,
      deadzoneRight: config.input.deadzoneRight,
      invert: { lx: false, ly: false, rx: false, ry: false },
      throttleSource: config.input.throttleSource,
      padSymbols: 'auto',
      scopeSpeed: 1,
      lookSpeed: 1,
    },
    physics: defaultPhysics(),
    drone: { model: 'freestyle5', frameColour: 0, accentColour: 1, propColour: 2, bomb: 'frag' },
    car: { model: 'supercar', colour: 6, startInCar: false, startOnFoot: true },
    rifle: { gun: 'carbine', optic: 'holo', muzzle: 'brake', mag: 'std', grip: 'vertical', laser: 'on', finish: 'fde', barrel: 'std', stock: 'std', reticle: 'red', ammo: 'ball', torch: 'std' },
    rifleSetups: defaultSetups(),
    rates: defaultRates(),
    camera: { uptiltDeg: config.camera.fpvUptiltDeg, fovDeg: config.camera.fpvFovDeg, chaseDistance: config.camera.chase.distance },
    graphics: { quality: config.graphics.defaultQuality, gore: 'normal', night: false, autoRes: true, bloom: true, prompts: true, minimap: true, view: 1, killFeed: true, sky: 'random' },
    spawnIndex: 0,
    volume: config.audio.volume,
    motorVolume: config.audio.motorVolume,
    voiceVolume: config.audio.voiceVolume,
    hitVolume: 1,
    musicVolume: config.audio.musicVolume,
    musicInFlight: config.audio.musicInFlight,
    musicTrack: -1,
    raceLevel: 'medium',
    raceCalm: false,
    look: 'soldier',
    unlocked: { scientist: false },
  };
}

/** A gun's set-up apart from which gun it is. */
export interface RifleSetup {
  optic: string;
  muzzle: string;
  mag: string;
  grip: string;
  laser: string;
  finish: string;
  barrel: string;
  stock: string;
  reticle: string;
  ammo: string;
  torch: string;
}

/** Every gun with the sight it comes with (as strike/loadout.ts WEAPONS) and the standard fittings. */
function defaultSetups(): Record<string, RifleSetup> {
  const optics: Record<string, string> = { carbine: 'holo', smg: 'holo', shotgun: 'reddot', battle: 'acog', lmg: 'holo', launcher: 'reddot', sniper: 'sniper' };
  const out: Record<string, RifleSetup> = {};
  for (const [gun, optic] of Object.entries(optics)) out[gun] = { optic, muzzle: gun === 'smg' ? 'suppressor' : 'brake', mag: 'std', grip: 'vertical', laser: 'on', finish: gun === 'smg' ? 'black' : 'fde', barrel: 'std', stock: 'std', reticle: 'red', ammo: 'ball', torch: 'std' };
  return out;
}

function defaultRates(): RateSettings {
  const r = config.rates;
  return { roll: { ...r.roll }, pitch: { ...r.pitch }, yaw: { ...r.yaw } };
}

function defaultPhysics(): PhysicsSettings {
  const d = config.drone;
  return {
    massKg: d.massKg,
    thrustToWeight: d.thrustToWeight,
    gravityScale: 1,
    dragScale: 1,
    spoolMs: d.spoolUpTau * 1000,
    rotationResponse: 1,
    rotationLagMs: d.torqueTau * 1000,
  };
}

type Plain = Record<string, unknown>;
const isPlain = (v: unknown): v is Plain => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Copy saved values onto the defaults, keeping only keys and types the defaults know about. */
function mergeKnown(target: Plain, saved: Plain): void {
  for (const key of Object.keys(target)) {
    const t = target[key];
    const s = saved[key];
    if (isPlain(t) && isPlain(s)) mergeKnown(t, s);
    else if (s !== undefined && typeof s === typeof t) target[key] = s;
  }
}

/** Saves from before the .45 SMG: a set-up never touched since gets the new gun's own fittings; a customised one is left alone. */
function newSmg(s: Settings): void {
  const old: RifleSetup = { optic: 'reddot', muzzle: 'brake', mag: 'std', grip: 'vertical', laser: 'on', finish: 'fde', barrel: 'std', stock: 'std', reticle: 'red', ammo: 'ball', torch: 'std' };
  const untouched = (r: RifleSetup | undefined): r is RifleSetup => !!r && (Object.keys(old) as (keyof RifleSetup)[]).every((k) => r[k] === old[k]);
  const fresh = defaultSetups().smg!;
  if (untouched(s.rifleSetups.smg)) s.rifleSetups.smg = { ...fresh };
  if (s.rifle.gun === 'smg' && untouched(s.rifle)) Object.assign(s.rifle, fresh);
}

function load(): Settings {
  const result = defaults();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isPlain(saved)) mergeKnown(result as unknown as Plain, saved);
      newSmg(result);
    }
  } catch {
    // Corrupt or unavailable storage: fall back to defaults.
  }
  return result;
}

/** The live settings object. Mutate it, then call saveSettings(). */
export const settings: Settings = load();

export function saveSettings(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage full or blocked (private mode): settings still apply this session.
  }
}

/** Put every Rates-page value back to its config.ts default. */
export function resetRates(): void {
  Object.assign(settings.rates, defaultRates());
  saveSettings();
}

/** The chosen graphics preset (falls back to the default if storage held something unknown). */
export function graphicsPreset(): (typeof config.graphics.quality)[GraphicsQuality] {
  const q = config.graphics.quality;
  return q[settings.graphics.quality] ?? q[config.graphics.defaultQuality];
}

const RECORDS_KEY = 'propwash.records.v1';

/** Best race lap (s) kept between sessions, or null if none yet. */
export function loadBestLap(): number | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(RECORDS_KEY) ?? 'null');
    const lap = isPlain(saved) ? saved['bestLap'] : null;
    return typeof lap === 'number' && lap > 0 ? lap : null;
  } catch {
    return null;
  }
}

/** Fastest lap in Race for Slips (s), or null. */
export function loadBestRaceLap(): number | null {
  try {
    const t = Number(localStorage.getItem(RACE_KEY));
    return t > 0 ? t : null;
  } catch {
    return null;
  }
}

export function saveBestRaceLap(t: number): void {
  try {
    localStorage.setItem(RACE_KEY, String(t));
  } catch {
    // Storage blocked: the record lasts for this session only.
  }
}

// (The circuit was rebuilt: laps of the old one don't count.)
// (New name when the car's pace changes: a lap from a quicker car could never be beaten.)
const RACE_KEY = 'propwash.race.best2.v10';

export function saveBestLap(lap: number | null): void {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify({ bestLap: lap }));
  } catch {
    // Storage full or blocked: the record lasts for this session only.
  }
}

/** Put every Physics-page value back to its config.ts default. */
export function resetPhysics(): void {
  Object.assign(settings.physics, defaultPhysics());
  saveSettings();
}
