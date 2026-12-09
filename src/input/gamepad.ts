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
    const pads = navigator.getGamepads();
    if (this.index !== null) {
      const pad = pads[this.index];
      if (pad && pad.connected) return pad;
      this.index = null;
    }
    // Nothing tracked (or it vanished): adopt the first connected pad, preferring the standard mapping.
    let fallback: Gamepad | null = null;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      if (pad.mapping === 'standard') {
        this.index = pad.index;
        return pad;
      }
      fallback ??= pad;
    }
    if (fallback) this.index = fallback.index;
    return fallback;
  }
}

/** Indices of the W3C "standard" gamepad mapping, as used by Xbox controllers in Chrome. */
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
} as const;

export const PadAxis = { LX: 0, LY: 1, RX: 2, RY: 3 } as const;
