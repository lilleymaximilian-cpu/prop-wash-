import { config } from '../config';
import { translateKey } from './keyBinds';

/**
 * Keyboard fallback for testing without a controller.
 *   W / S        throttle up / down (stays where you leave it)
 *   A / D        yaw left / right
 *   Arrow keys   pitch (up/down) and roll (left/right)
 * Sticks ramp smoothly instead of snapping to full deflection.
 */
const FLIGHT_KEYS = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export class Keyboard {
  private readonly down = new Set<string>();
  /** Pressed since the last frame: a tap that's already over by the time a frame looks still counts, once. */
  private readonly tapped = new Set<string>();
  /** Time (s) of the last flight-key event, used to pick the active device. */
  lastActivity = -Infinity;

  throttle = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      const code = translateKey(e.code);
      if (!code) return;
      this.down.add(code);
      this.tapped.add(code);
      if (FLIGHT_KEYS.includes(code)) this.lastActivity = performance.now() / 1000;
    });
    window.addEventListener('keyup', (e) => {
      const code = translateKey(e.code);
      this.down.delete(code);
      if (FLIGHT_KEYS.includes(code)) this.lastActivity = performance.now() / 1000;
    });
    // Releasing keys while the window is unfocused never fires keyup.
    window.addEventListener('blur', () => {
      this.down.clear();
      this.tapped.clear();
    });
  }

  isDown(code: string): boolean {
    return this.down.has(code) || this.tapped.has(code);
  }

  /** True while any flight key is held. */
  get anyFlightKey(): boolean {
    return FLIGHT_KEYS.some((k) => this.down.has(k));
  }

  /** This frame's keys have been read: taps are used up. */
  endFrame(): void {
    this.tapped.clear();
  }

  update(dt: number): void {
    const k = config.input.keyboard;
    const axis = (neg: string, pos: string) => (this.isDown(pos) ? 1 : 0) - (this.isDown(neg) ? 1 : 0);

    this.throttle = clamp01(this.throttle + axis('KeyS', 'KeyW') * k.throttleRatePerSec * dt);
    const step = k.stickRampPerSec * dt;
    this.yaw = approach(this.yaw, axis('KeyA', 'KeyD'), step);
    this.pitch = approach(this.pitch, axis('ArrowDown', 'ArrowUp'), step);
    this.roll = approach(this.roll, axis('ArrowLeft', 'ArrowRight'), step);
  }
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function approach(current: number, target: number, maxStep: number): number {
  const d = target - current;
  return Math.abs(d) <= maxStep ? target : current + Math.sign(d) * maxStep;
}
