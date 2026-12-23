import { settings } from '../settings';

/**
 * PlayStation controllers (PS5 DualSense, PS4 DualShock 4) next to Xbox ones:
 * recognising them, tidying up browsers that report their buttons in the raw
 * order, and writing their button names (✕ ○ □ △, L1, R2...) on screen.
 *
 * All on-screen text is written with Xbox names; padText() swaps them as it's shown.
 */
export type PadKind = 'xbox' | 'ps';
export const PAD_SYMBOLS = ['auto', 'xbox', 'ps'] as const;
export type PadSymbols = (typeof PAD_SYMBOLS)[number];

/** Remembered between visits, so the loading screen is right before a button's been pressed. */
const STORE = 'propwash.pad';
let seen: PadKind = 'xbox';
try {
  if (localStorage.getItem(STORE) === 'ps') seen = 'ps';
} catch {
  // Storage blocked: start with the Xbox names.
}
const listeners: ((kind: PadKind) => void)[] = [];

/** Sony's vendor number, however each browser writes it, or the pad's name (a DualShock 4 is just "Wireless Controller"). */
export const isSony = (id: string): boolean => /0?54c\b.*(ce6|df2|5c4|9cc|ba0)|vendor: 054c|dualsense|dualshock|playstation|\bps[45]\b|^wireless controller/i.test(id);

export const padKind = (): PadKind => (settings.input.padSymbols === 'auto' ? seen : settings.input.padSymbols);

let shown: PadKind | null = null;
/** Tell everything that shows button names if they've changed. */
export function padKindChanged(): void {
  const k = padKind();
  if (k === shown) return;
  shown = k;
  for (const f of listeners) f(k);
}

/** Run now, and again whenever the button names change (a different controller, or the setting). */
export function onPadKind(f: (kind: PadKind) => void): void {
  listeners.push(f);
  f(padKind());
}

let lastId = '';
/** The controller in use (called every frame; only does anything when it's a different one). */
export function notePad(id: string): void {
  if (id === lastId) return;
  lastId = id;
  seen = isSony(id) ? 'ps' : 'xbox';
  try {
    localStorage.setItem(STORE, seen);
  } catch {
    // Not remembered, that's all.
  }
  padKindChanged();
}

const OFF: GamepadButton = { pressed: false, touched: false, value: 0 };
/** Raw button order of a DualSense / DualShock 4 → the standard order. */
const RAW = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11];

/**
 * A PlayStation pad the browser hasn't put in the standard layout, put in it
 * here: face buttons in order, the right stick on axes 2 and 5, triggers on 3
 * and 4 (resting at -1), and the D-pad on a hat axis or as four last buttons.
 */
export function tidyPad(pad: Gamepad): Gamepad {
  if (pad.mapping === 'standard' || !isSony(pad.id) || pad.axes.length < 6) return pad;
  const raw = pad.buttons;
  const buttons = RAW.map((i) => raw[i] ?? OFF);
  // Until a trigger first moves its axis can read 0 (half pulled), so go by its button for whether it's down at all.
  for (const [i, axis] of [[6, 3], [7, 4]] as const) {
    const pressed = raw[i]?.pressed ?? false;
    buttons[i] = { pressed, touched: pressed, value: pressed ? Math.max(0, Math.min(1, ((pad.axes[axis] ?? 1) + 1) / 2)) : 0 };
  }
  // The hat runs clockwise from up (-1) in steps of 2/7; anything past 1 is centred.
  const hat = pad.axes[9];
  const at = hat !== undefined && hat <= 1.01 ? Math.round(((hat + 1) * 7) / 2) : -1;
  const n = raw.length;
  const dirs = hat !== undefined
    ? [[7, 0, 1], [3, 4, 5], [5, 6, 7], [1, 2, 3]].map((a) => a.includes(at))
    : [0, 1, 2, 3].map((k) => n >= 18 && (raw[n - 4 + k]?.pressed ?? false));
  for (const d of dirs) buttons.push({ pressed: d, touched: d, value: d ? 1 : 0 });
  buttons.push(raw[12] ?? OFF, raw[13] ?? OFF);
  const a = pad.axes;
  return {
    id: pad.id,
    index: pad.index,
    connected: pad.connected,
    timestamp: pad.timestamp,
    mapping: 'standard',
    axes: [a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[5] ?? 0],
    buttons,
    vibrationActuator: pad.vibrationActuator,
  } as unknown as Gamepad;
}

/** Every connected controller, in the standard layout. */
export function connectedPads(): Gamepad[] {
  const out: Gamepad[] = [];
  for (const p of navigator.getGamepads?.() ?? []) if (p && p.connected) out.push(tidyPad(p));
  return out;
}

const PS: Record<string, string> = { A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', START: 'OPTIONS', Start: 'Options', View: 'Create' };
/** One button's name on the controller in use, from its Xbox name. */
export const padKey = (xbox: string): string => (padKind() === 'ps' ? (PS[xbox] ?? xbox) : xbox);

/**
 * Text with Xbox button names → the names on the controller in use. A lone
 * A, B, X or Y only counts where it's plainly a button: "A / J: JUMP" (the
 * controller's comes first, then the key), "press B", "(Y)", "A select".
 */
export function padText(s: string): string {
  if (padKind() !== 'ps') return s;
  return s
    .replace(/\b(LB|RB|LT|RT)\b/g, (k) => PS[k]!)
    .replace(/\b([ABXY])(?= \/ (?!D\b))/g, (k) => PS[k]!)
    .replace(/\b((?:[Pp]ress|[Hh]old|HOLD|where) )([ABXY])\b/g, (_, w: string, k: string) => w + PS[k]!)
    .replace(/\(([ABXY])\)/g, (_, k: string) => `(${PS[k]!})`)
    .replace(/\b([AB])(?= (?:select|back)\b)/g, (k) => PS[k]!)
    .replace(/\bStart(?= close|\))/g, 'Options')
    .replace(/\bView(?= \/)/g, 'Create');
}
