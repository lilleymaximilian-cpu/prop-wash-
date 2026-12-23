import { connectedPads, notePad } from './padStyle';

/**
 * Finds and tracks one gamepad through the Gamepad API.
 *
 * Chrome only exposes a controller after a button is pressed on it, and the
 * Gamepad objects are snapshots, so we must call navigator.getGamepads()
 * every frame rather than keeping a reference.
 */
export class GamepadReader {
  private index: number | null = null;

  constructor() {
    window.addEventListener('gamepadconnected', (e) => {
      if (this.index === null) this.index = e.gamepad.index;
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad.index === this.index) this.index = null;
    });
  }

  /** Fresh snapshot of the tracked pad, or null if none is connected. Call once per frame. */
  poll(): Gamepad | null {
    const pads = connectedPads();
    let pad = pads.find((p) => p.index === this.index);
    // Nothing tracked (or it vanished): the first connected pad, preferring the standard mapping.
    pad ??= pads.find((p) => p.mapping === 'standard') ?? pads[0];
    // Two plugged in: whichever you pick up and press.
    if (pads.length > 1 && !pad?.buttons.some((b) => b.pressed)) pad = pads.find((p) => p.mapping === 'standard' && p.buttons.some((b) => b.pressed)) ?? pad;
    this.index = pad?.index ?? null;
    if (pad) notePad(pad.id);
    return pad ?? null;
  }
}

/** Indices of the W3C "standard" gamepad mapping, as used by Xbox and PlayStation controllers (A is ✕, B ○, X □, Y △; see padStyle.ts). */
export const PadButton = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  View: 8,
  Menu: 9,
  LS: 10,
  RS: 11,
  DUp: 12,
  DDown: 13,
  DLeft: 14,
  DRight: 15,
  Guide: 16,
  /** Pressing the touchpad (PlayStation only). */
  Touchpad: 17,
} as const;

export const PadAxis = { LX: 0, LY: 1, RX: 2, RY: 3 } as const;
