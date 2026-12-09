import { config } from './config';

/**
 * Player-adjustable settings: defaults come from config.ts,
 * saved changes are layered on top from localStorage.
 */
export type ThrottleSource = 'rightTrigger' | 'leftStickY';

export interface InputSettings {
  deadzoneLeft: number;
  deadzoneRight: number;
  /** Invert flags per raw stick axis (LX, LY, RX, RY). */
  invert: { lx: boolean; ly: boolean; rx: boolean; ry: boolean };
  throttleSource: ThrottleSource;
}

export interface Settings {
  input: InputSettings;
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
