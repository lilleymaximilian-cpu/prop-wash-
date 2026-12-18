import { PadAxis, PadButton } from './gamepad';

/** tabPrev / tabNext: LB / RB (or Q / E) switch the title menu's tabs. */
export type NavKey = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'close' | 'tabPrev' | 'tabNext';
export const NAV_KEYS: readonly NavKey[] = ['up', 'down', 'left', 'right', 'confirm', 'back', 'close', 'tabPrev', 'tabNext'];

/** Directions repeat while held: first after REPEAT_DELAY, then every REPEAT_EVERY seconds. */
const REPEAT_DELAY = 0.35;
const REPEAT_EVERY = 0.07;
const DIRECTIONS: readonly NavKey[] = ['up', 'down', 'left', 'right'];
/** Left-stick deflection that counts as a direction press. */
const STICK_THRESHOLD = 0.55;

/**
 * Menu navigation from D-pad / left stick / A / B / Start, or arrows / Enter / Escape.
 * `fired[key]` is true on the frame a key goes down, and again on each auto-repeat.
 */
export class MenuNav {
  readonly fired: Record<NavKey, boolean> = blank();
  private readonly heldFor: Record<NavKey, number> = { up: -1, down: -1, left: -1, right: -1, confirm: -1, back: -1, close: -1, tabPrev: -1, tabNext: -1 };

  update(dt: number, pad: Gamepad | null, keyDown: (code: string) => boolean): void {
    const btn = (i: number) => pad?.buttons[i]?.pressed ?? false;
    const lx = pad?.axes[PadAxis.LX] ?? 0;
    const ly = pad?.axes[PadAxis.LY] ?? 0;
    const down: Record<NavKey, boolean> = {
      up: btn(PadButton.DUp) || ly < -STICK_THRESHOLD || keyDown('ArrowUp'),
      down: btn(PadButton.DDown) || ly > STICK_THRESHOLD || keyDown('ArrowDown'),
      left: btn(PadButton.DLeft) || lx < -STICK_THRESHOLD || keyDown('ArrowLeft'),
      right: btn(PadButton.DRight) || lx > STICK_THRESHOLD || keyDown('ArrowRight'),
      confirm: btn(PadButton.A) || keyDown('Enter'),
      back: btn(PadButton.B) || keyDown('Escape') || keyDown('Backspace'),
      close: btn(PadButton.Menu),
      tabPrev: btn(PadButton.LB) || keyDown('KeyQ'),
      tabNext: btn(PadButton.RB) || keyDown('KeyE'),
    };

    for (const k of NAV_KEYS) {
      const prev = this.heldFor[k];
      if (!down[k]) {
        this.heldFor[k] = -1;
        this.fired[k] = false;
        continue;
      }
      const now = prev < 0 ? 0 : prev + dt;
      this.heldFor[k] = now;
      let fire = prev < 0;
      if (!fire && DIRECTIONS.includes(k) && now >= REPEAT_DELAY) {
        // Fire once each time the held time crosses another repeat boundary.
        const before = Math.floor((prev - REPEAT_DELAY) / REPEAT_EVERY);
        const after = Math.floor((now - REPEAT_DELAY) / REPEAT_EVERY);
        fire = prev < REPEAT_DELAY || after > before;
      }
      this.fired[k] = fire;
    }
  }
}

function blank(): Record<NavKey, boolean> {
  return { up: false, down: false, left: false, right: false, confirm: false, back: false, close: false, tabPrev: false, tabNext: false };
}
