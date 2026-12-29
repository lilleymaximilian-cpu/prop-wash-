import type { Controls } from './vehicle';

export type Action = 'up' | 'down' | 'reset' | 'camera' | 'menu' | 'lights' | 'auto' | 'tc' | 'free' | 'horn' | 'confirm' | 'back' | 'navUp' | 'navDown' | 'navLeft' | 'navRight' | 'map' | 'look';
const KEYS: Record<string, Action> = { KeyE: 'up', KeyQ: 'down', KeyR: 'reset', KeyC: 'camera', Escape: 'menu', KeyL: 'lights', KeyT: 'tc', KeyG: 'auto', KeyF: 'free', KeyM: 'map' };
// Standard mapping, as Chrome, Edge and Firefox report an Xbox pad.
const PAD: Record<number, Action> = { 0: 'confirm', 1: 'back', 2: 'auto', 3: 'camera', 4: 'down', 5: 'up', 8: 'map', 9: 'menu', 10: 'horn', 11: 'lights', 12: 'navUp', 13: 'navDown', 14: 'navLeft', 15: 'navRight' };

/** Keyboard and Xbox controller, whichever was touched last. */
export class Input {
  readonly keys = new Set<string>(); readonly look = { x: 0, y: 0 }; using: 'keys' | 'pad' = 'keys'; pad: Gamepad | null = null; horn = false; private was: boolean[] = []; private throttle = 0; private brake = 0; private stickNav = 0;
  onAction: (a: Action) => void = () => {}; onPad: (name: string | null) => void = () => {};
  constructor() {
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement)?.tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'range') return; if (/^Arrow|Space/.test(e.code)) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); this.using = 'keys'; const a = KEYS[e.code]; if (a) this.onAction(a); if (e.code === 'Enter') this.onAction('confirm'); if (e.code === 'ArrowUp') this.onAction('navUp'); if (e.code === 'ArrowDown') this.onAction('navDown'); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
    addEventListener('gamepadconnected', (e) => this.onPad(e.gamepad.id)); addEventListener('gamepaddisconnected', () => { this.pad = null; this.using = 'keys'; this.onPad(null); });
  }
  read(dt: number, menu: boolean): Controls {
    const k = this.keys, dz = (v: number, d = 0.10) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
    // Some browsers list a non-gamepad first, so take the one with the standard layout.
    const pads = navigator.getGamepads?.() ?? [], p = this.pad = pads.find((g) => g?.connected && g.mapping === 'standard') ?? pads.find((g) => g?.connected && g.axes.length >= 2 && g.buttons.length >= 8) ?? null;
    const c: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: 0, analog: false }; this.look.x = this.look.y = 0; this.horn = k.has('KeyH');
    if (p) {
      const b = p.buttons.map((q) => q.pressed || q.value > 0.5), any = b.some(Boolean) || p.axes.slice(0, 4).some((a) => Math.abs(a) > 0.25) || (p.buttons[7]?.value ?? 0) > 0.1 || (p.buttons[6]?.value ?? 0) > 0.1; if (any) this.using = 'pad';
      b.forEach((on, i) => { if (on && !this.was[i]) { if (i === 1 && !menu) { /* B is the handbrake while driving */ } else if (i === 0 && !menu) { /* A: nothing while driving */ } else { const a = PAD[i]; if (a) this.onAction(!menu && a === 'navUp' ? 'tc' : !menu && a === 'navDown' ? 'reset' : !menu && a === 'navLeft' ? 'free' : !menu && a === 'navRight' ? 'lights' : !menu && a === 'lights' ? 'look' : a); } } }); this.was = b;
      const sy = dz(p.axes[1] ?? 0, 0.5); if (menu) { this.stickNav -= dt; if (sy && this.stickNav <= 0) { this.onAction(sy < 0 ? 'navUp' : 'navDown'); this.stickNav = 0.2; } if (!sy) this.stickNav = 0; }
      if (this.using === 'pad') { const s = dz(p.axes[0] ?? 0); c.steer = Math.sign(s) * Math.abs(s) ** 1.45; c.throttle = dz(p.buttons[7]?.value ?? 0, 0.03); c.brake = dz(p.buttons[6]?.value ?? 0, 0.03); c.handbrake = b[1] ? 1 : 0; c.analog = true; this.look.x = dz(p.axes[2] ?? 0, 0.15); this.look.y = dz(p.axes[3] ?? 0, 0.15); this.horn ||= !!b[10]; this.throttle = c.throttle; this.brake = c.brake; return c; }
    } else this.was = [];
    // Keys are all or nothing, so the pedals are pressed over a moment.
    const g = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0, br = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0; this.throttle += Math.max(-dt * 8, Math.min(dt * 3.4, g - this.throttle)); this.brake += Math.max(-dt * 9, Math.min(dt * 5, br - this.brake));
    c.throttle = this.throttle; c.brake = this.brake; c.steer = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0); c.handbrake = k.has('Space') ? 1 : 0; return c;
  }
  rumble(strong: number, weak: number, ms = 60): void { if (this.using !== 'pad' || (strong < 0.02 && weak < 0.02)) return; const a = (this.pad as unknown as { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } })?.vibrationActuator; void a?.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch(() => {}); }
}
