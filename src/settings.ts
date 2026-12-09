import { config } from './config';

/**
 * Player-adjustable settings: defaults come from config.ts,
 * saved changes are layered on top from localStorage.
 */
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
  bomb: string;
}

export interface Settings {
  input: InputSettings;
  physics: PhysicsSettings;
  drone: DroneSettings;
  /** Index into the map's spawn points (world/layout.ts SPAWNS). */
  spawnIndex: number;
  /** Volumes 0..1: master, motors (relative to master) and radio callouts. */
  volume: number;
  motorVolume: number;
  voiceVolume: number;
}

const STORAGE_KEY = 'propwash.settings.v1';

function defaults(): Settings {
  return {
    input: {
      deadzoneLeft: config.input.deadzoneLeft,
      deadzoneRight: config.input.deadzoneRight,
      invert: { lx: false, ly: false, rx: false, ry: false },
      throttleSource: config.input.throttleSource,
    },
    physics: defaultPhysics(),
    drone: { model: 'freestyle5', frameColour: 0, accentColour: 1, bomb: 'frag' },
    spawnIndex: 0,
    volume: config.audio.volume,
    motorVolume: config.audio.motorVolume,
    voiceVolume: config.audio.voiceVolume,
  };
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

function load(): Settings {
  const result = defaults();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isPlain(saved)) mergeKnown(result as unknown as Plain, saved);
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

/** Put every Physics-page value back to its config.ts default. */
export function resetPhysics(): void {
  Object.assign(settings.physics, defaultPhysics());
  saveSettings();
}
