/**
 * Keyboard rebinding. The game reads keys by their default codes ('KeyJ' for
 * jump and so on); this maps each physical key press back to the default code
 * it stands for, so nothing else in the game needs to know about rebinding.
 * Saved in its own storage slot.
 */
const STORAGE_KEY = 'propwash.keys.v1';

/** The keys you can rebind, with their default codes. */
export const BINDABLE: readonly { label: string; code: string }[] = [
  { label: 'Forward', code: 'KeyW' },
  { label: 'Back', code: 'KeyS' },
  { label: 'Left', code: 'KeyA' },
  { label: 'Right', code: 'KeyD' },
  { label: 'Jump / vault', code: 'KeyJ' },
  { label: 'Sprint', code: 'ShiftLeft' },
  { label: 'Crouch / slide (hold: lie down)', code: 'KeyX' },
  { label: 'Punch (on foot) / handbrake', code: 'Space' },
  { label: 'Fire (as well as left click)', code: 'KeyK' },
  { label: 'Aim (as well as right click)', code: 'KeyV' },
  { label: 'Reload', code: 'KeyQ' },
  { label: 'Lean left', code: 'KeyZ' },
  { label: 'Lean right', code: 'KeyE' },
  { label: 'Weapon light', code: 'KeyH' },
  { label: 'Inspect weapon', code: 'KeyI' },
  { label: 'Look back (car)', code: 'KeyB' },
  { label: 'Get in / out of vehicle', code: 'KeyF' },
  { label: 'Drone / on foot', code: 'KeyG' },
  { label: 'Camera view', code: 'KeyC' },
  { label: 'Map', code: 'KeyM' },
  { label: 'Night vision', code: 'KeyN' },
  { label: 'Day / night', code: 'KeyL' },
  { label: 'Reset drone', code: 'KeyR' },
];

/** Keys that can't be bound: the menu needs them. */
const RESERVED = new Set(['Escape', 'Enter', 'Tab', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'MetaLeft', 'MetaRight']);

/** default code → physical code, only for keys that have been changed. */
let binds: Record<string, string> = {};
/** physical code → default code it now stands for. */
let reverse: Record<string, string> = {};

function rebuild(): void {
  reverse = {};
  for (const [def, phys] of Object.entries(binds)) reverse[phys] = def;
}

try {
  const raw = localStorage.getItem(STORAGE_KEY);
  const saved: unknown = raw ? JSON.parse(raw) : null;
  if (saved && typeof saved === 'object') {
    for (const [k, v] of Object.entries(saved as Record<string, unknown>)) if (typeof v === 'string' && BINDABLE.some((b) => b.code === k)) binds[k] = v;
  }
} catch {
  binds = {};
}
rebuild();

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(binds));
  } catch {
    // Storage unavailable: the change lasts until reload.
  }
}

/** The physical key currently doing the job of `def`. */
export function boundKey(def: string): string {
  return binds[def] ?? def;
}

/** A physical key press → the default code the game listens for ('' if that key now does nothing). */
export function translateKey(phys: string): string {
  const r = reverse[phys];
  if (r) return r;
  // A default key that was moved elsewhere no longer does its old job.
  if (binds[phys] !== undefined && binds[phys] !== phys) return '';
  return phys;
}

/** Bind `def`'s job to physical key `phys`; whatever used `phys` takes `def`'s old key. Returns false for reserved keys. */
export function bind(def: string, phys: string): boolean {
  if (RESERVED.has(phys)) return false;
  const old = boundKey(def);
  const other = BINDABLE.find((b) => b.code !== def && boundKey(b.code) === phys);
  binds[def] = phys;
  if (other) binds[other.code] = old;
  for (const k of Object.keys(binds)) if (binds[k] === k) delete binds[k];
  rebuild();
  save();
  return true;
}

export function resetBinds(): void {
  binds = {};
  rebuild();
  save();
}

/** A readable name for a key code. */
export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const names: Record<string, string> = { Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt', CapsLock: 'Caps Lock' };
  return names[code] ?? code;
}
