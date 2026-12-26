import { config } from '../config';
import { settings } from '../settings';
import { GamepadReader, PadAxis, PadButton } from './gamepad';
import { Keyboard } from './keyboard';
import { MenuNav, type NavKey } from './menuNav';

/** Discrete actions. Each has a gamepad button and a keyboard key. */
export type Action = 'arm' | 'reset' | 'camera' | 'angleMode' | 'menu' | 'tester' | 'map' | 'vehicle' | 'onFoot' | 'nightVision' | 'dayNight';
export const ACTIONS: readonly Action[] = ['arm', 'reset', 'camera', 'angleMode', 'menu', 'tester', 'map', 'vehicle', 'onFoot', 'nightVision', 'dayNight'];

const ACTION_BUTTON: Record<Action, number> = {
  arm: PadButton.B,
  reset: PadButton.A,
  camera: PadButton.Y,
  angleMode: PadButton.X,
  menu: PadButton.Menu,
  tester: -1, // keyboard only (T); View opens the map
  map: PadButton.View,
  vehicle: PadButton.DUp,
  onFoot: PadButton.DRight,
  nightVision: PadButton.DDown,
  dayNight: PadButton.DLeft,
};
export const ACTION_KEY: Record<Action, string> = {
  arm: 'Space',
  reset: 'KeyR',
  camera: 'KeyC',
  angleMode: 'KeyE',
  menu: 'Escape',
  tester: 'KeyT',
  map: 'KeyM',
  vehicle: 'KeyF',
  onFoot: 'KeyG',
  nightVision: 'KeyN',
  dayNight: 'KeyL',
};

export interface Stick {
  x: number;
  y: number;
}

/**
 * Everything the rest of the game needs from input, in one snapshot per frame.
 * Sign conventions (Mode 2):
 *   throttle 0..1
 *   yaw   -1..1  (+ = right)          left stick X
 *   pitch -1..1  (+ = stick forward)  right stick Y
 *   roll  -1..1  (+ = right)          right stick X
 */
export interface ControlState {
  device: 'gamepad' | 'keyboard';
  /** Raw snapshot of the connected pad, or null. */
  pad: Gamepad | null;
  /** Sticks after deadzone + invert, with +y = up. Zero when no pad. */
  left: Stick;
  right: Stick;
  throttle: number;
  yaw: number;
  pitch: number;
  roll: number;
  /**
   * Driving (standard pad layout): gas on RT, brake/reverse on LT, steer on
   * the left stick. Keyboard: W, S, A / D.
   */
  /**
   * Driving: throttle, brake/reverse and handbrake 0..1, steering -1..1 (+ =
   * right), and where to look (right stick, -1..1, + = right / up). The
   * driver's gun: aim (LB / right mouse / V) and fire (RB / left mouse / K).
   */
  drive: { gas: number; brake: number; steer: number; handbrake: number; lookX: number; lookY: number; lookBack: boolean; aim: boolean; fire: boolean };
  /**
   * On foot: move (left stick / WASD, + = right / forward), look (right stick /
   * arrow keys, + = right / up), sprint (click the left stick, hold LB, or
   * Shift), punch (B / Space), jump (A / J), fire the rifle (right trigger /
   * left mouse / K, held), aim down the sights (left trigger / right mouse / V,
   * held), reload (X / Q) and crouch (B / X key: a tap; held, prone); punch, jump, reload and crouch are true only on the frame
   * they're pressed. Switching guns: `gunStep` +1 for the next gun (RB, or the
   * mouse wheel down) or -1 for the one before (wheel up), and `gunPick` the
   * gun the number keys 1–7 picked (0-based, -1 for none), both for one frame.
   */
  /**
   * Flying the helicopter: its chain gun (RB / left mouse / K, held) and
   * rockets (LB / right mouse / V, held), and tilting the aim up or down
   * (right stick up / down, keyboard Q / E; + = up).
   */
  heli: { gun: boolean; rockets: boolean; aim: number };
  foot: {
    moveX: number;
    moveY: number;
    lookX: number;
    lookY: number;
    sprint: boolean;
    punch: boolean;
    jump: boolean;
    fire: boolean;
    aim: boolean;
    reload: boolean;
    /** Inspect the gun (keyboard I; on a controller, reload with a full magazine). */
    inspect?: boolean;
    /** Switch the weapon light on or off (keyboard H; on a controller, hold X). */
    light?: boolean;
    /** Lean while aiming: -1 left, 1 right, 0 upright. */
    lean?: number;
    crouch: boolean;
    /** Crouch let go again quickly (one frame), and held long enough to go prone (one frame). */
    crouchTap?: boolean;
    prone?: boolean;
    gunStep: number;
    gunPick: number;
  };
  /** Action button currently held. */
  held: Record<Action, boolean>;
  /** Action button went down this frame (edge). */
  pressed: Record<Action, boolean>;
  /** Menu navigation presses this frame, including auto-repeat. */
  nav: Record<NavKey, boolean>;
}

const actionRecord = (): Record<Action, boolean> => ({
  arm: false,
  reset: false,
  camera: false,
  angleMode: false,
  menu: false,
  tester: false,
  map: false,
  vehicle: false,
  onFoot: false,
  nightVision: false,
  dayNight: false,
});

/**
 * Radial deadzone: zero inside the circle of radius `dz`, then rescale so
 * output still starts at 0 at the edge of the deadzone and reaches 1 at full
 * deflection. Radial (rather than per-axis) keeps diagonal moves smooth.
 */
export function radialDeadzone(x: number, y: number, dz: number): Stick {
  const mag = Math.hypot(x, y);
  if (mag <= dz) return { x: 0, y: 0 };
  const k = (mag - dz) / (1 - dz) / mag;
  return { x: clampUnit(x * k), y: clampUnit(y * k) };
}

const clampUnit = (v: number) => Math.min(1, Math.max(-1, v));

/** How long crouch is held to go prone (ms). */
const PRONE_HOLD_MS = 350;

export class Controls {
  private readonly gamepads = new GamepadReader();
  private readonly keyboard = new Keyboard();
  private lastPadActivity = -Infinity;
  private readonly prevHeld = actionRecord();
  private readonly menuNav = new MenuNav();
  /** Back to the drone from the car or on foot: the keyboard's W/S throttle (moved while driving or walking) goes back to zero. */
  zeroThrottle(): void {
    this.keyboard.throttle = 0;
  }

  /** On foot: a click of the left stick sprints until the stick is let go. */
  private sprintLatch = false;
  private prevLS = false;
  private prevPunch = false;
  private prevJump = false;
  private prevLight = false;
  private xDownAt = 0;
  private xLit = false;
  private prevReload = false;
  private prevCrouch = false;
  private prevInspect = false;
  private prevNextGun = false;
  private readonly prevDigit: boolean[] = [];
  /** Mouse wheel notches since the last frame (+ = towards you / down). */
  private wheel = 0;
  /** Mouse buttons held (left = fire, right = aim on foot). */
  private readonly mouse = { left: false, right: false };
  /** Left clicked since the last frame, even if it's already been let go. */
  private clicked = false;

  constructor() {
    window.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouse.left = this.clicked = true;
      if (e.button === 2) this.mouse.right = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    window.addEventListener('blur', () => {
      this.mouse.left = this.mouse.right = this.clicked = false;
    });
    // The mouse wheel over the game switches guns on foot.
    window.addEventListener(
      'wheel',
      (e) => {
        if (e.target instanceof HTMLCanvasElement && e.deltaY !== 0) this.wheel += Math.sign(e.deltaY);
      },
      { passive: true },
    );
    // Right mouse aims on foot: no browser menu popping up over the game.
    window.addEventListener('contextmenu', (e) => {
      if (e.target instanceof HTMLCanvasElement) e.preventDefault();
    });
  }

  readonly state: ControlState = {
    device: 'keyboard',
    pad: null,
    left: { x: 0, y: 0 },
    right: { x: 0, y: 0 },
    throttle: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    drive: { gas: 0, brake: 0, steer: 0, handbrake: 0, lookX: 0, lookY: 0, lookBack: false, aim: false, fire: false },
    heli: { gun: false, rockets: false, aim: 0 },
    foot: { moveX: 0, moveY: 0, lookX: 0, lookY: 0, sprint: false, punch: false, jump: false, fire: false, aim: false, reload: false, crouch: false, gunStep: 0, gunPick: -1 },
    held: actionRecord(),
    pressed: actionRecord(),
    nav: this.menuNav.fired,
  };

  /** When crouch went down (ms), and whether holding it has already done its job. */
  private crouchAt = 0;
  private lain = false;
  private crouching(f: ControlState['foot'], down: boolean): void {
    const now = performance.now();
    f.crouch = down && !this.prevCrouch;
    if (f.crouch) {
      this.crouchAt = now;
      this.lain = false;
    }
    f.prone = down && !this.lain && now - this.crouchAt > PRONE_HOLD_MS;
    if (f.prone) this.lain = true;
    f.crouchTap = !down && this.prevCrouch && !this.lain;
    this.prevCrouch = down;
  }

  /** Call exactly once per rendered frame. */
  update(dt: number): ControlState {
    const s = this.state;
    const now = performance.now() / 1000;
    const pad = this.gamepads.poll();
    s.pad = pad;
    this.keyboard.update(dt);

    if (pad) {
      const inp = settings.input;
      const axis = (i: number) => pad.axes[i] ?? 0;
      const inv = (v: number, flag: boolean) => (flag ? -v : v);
      // The Gamepad API reports Y as +down; flip so +y = stick pushed up.
      s.left = radialDeadzone(inv(axis(PadAxis.LX), inp.invert.lx), inv(-axis(PadAxis.LY), inp.invert.ly), inp.deadzoneLeft);
      s.right = radialDeadzone(inv(axis(PadAxis.RX), inp.invert.rx), inv(-axis(PadAxis.RY), inp.invert.ry), inp.deadzoneRight);
      const rt = pad.buttons[PadButton.RT]?.value ?? 0;
      if (s.left.x || s.left.y || s.right.x || s.right.y || rt > 0.02 || pad.buttons.some((b) => b.pressed)) {
        this.lastPadActivity = now;
      }
    } else {
      s.left = { x: 0, y: 0 };
      s.right = { x: 0, y: 0 };
    }

    // The most recently used device drives the drone; with no pad, always the keyboard.
    const kbActive = this.keyboard.anyFlightKey || now - this.keyboard.lastActivity < config.input.deviceSwitchHoldSec;
    s.device = pad && !(kbActive && this.keyboard.lastActivity > this.lastPadActivity) ? 'gamepad' : 'keyboard';

    if (s.device === 'gamepad' && pad) {
      const src = settings.input.throttleSource;
      s.throttle =
        src === 'rightTrigger'
          ? (pad.buttons[PadButton.RT]?.value ?? 0)
          : src === 'leftStickY'
            ? (s.left.y + 1) / 2
            : Math.max(0, s.left.y);
      s.yaw = s.left.x;
      s.pitch = s.right.y;
      s.roll = s.right.x;
      s.drive.gas = pad.buttons[PadButton.RT]?.value ?? 0;
      s.drive.brake = pad.buttons[PadButton.LT]?.value ?? 0;
      s.drive.steer = s.left.x;
      s.drive.handbrake = pad.buttons[PadButton.B]?.value ?? 0;
      s.drive.aim = pad.buttons[PadButton.LB]?.pressed ?? false;
      s.drive.fire = pad.buttons[PadButton.RB]?.pressed ?? false;
      s.drive.lookX = s.right.x;
      s.drive.lookY = s.right.y;
      s.drive.lookBack = pad.buttons[PadButton.RS]?.pressed ?? false;
      const f = s.foot;
      f.moveX = s.left.x;
      f.moveY = s.left.y;
      f.lookX = s.right.x;
      f.lookY = s.right.y;
      const ls = pad.buttons[PadButton.LS]?.pressed ?? false;
      const rs = pad.buttons[PadButton.RS]?.pressed ?? false;
      // Aiming, the stick clicks lean you out: left stick left, right stick right.
      const aimingNow = (pad.buttons[PadButton.LT]?.value ?? 0) > 0.3;
      f.lean = aimingNow ? (rs ? 1 : 0) - (ls ? 1 : 0) : 0;
      if (ls && !this.prevLS && !aimingNow) this.sprintLatch = !this.sprintLatch;
      this.prevLS = ls;
      if (Math.hypot(s.left.x, s.left.y) < 0.2) this.sprintLatch = false;
      f.sprint = this.sprintLatch || (pad.buttons[PadButton.LB]?.pressed ?? false);
      // Punch moves to a right-stick click (when not aiming); B crouches.
      const punch = rs && !aimingNow;
      f.punch = punch && !this.prevPunch;
      this.prevPunch = punch;
      const jump = pad.buttons[PadButton.A]?.pressed ?? false;
      f.jump = jump && !this.prevJump;
      this.prevJump = jump;
      f.fire = (pad.buttons[PadButton.RT]?.value ?? 0) > 0.3;
      f.aim = (pad.buttons[PadButton.LT]?.value ?? 0) > 0.3;
      // X: tap to reload (on release), hold to switch the weapon light.
      const reload = pad.buttons[PadButton.X]?.pressed ?? false;
      const nowMs = performance.now();
      if (reload && !this.prevReload) this.xDownAt = nowMs;
      f.light = reload && !this.xLit && nowMs - this.xDownAt > 380;
      if (f.light) this.xLit = true;
      f.reload = !reload && this.prevReload && !this.xLit;
      if (!reload) this.xLit = false;
      this.prevReload = reload;
      const crouch = pad.buttons[PadButton.B]?.pressed ?? false;
      this.crouching(f, crouch);
      s.heli.gun = pad.buttons[PadButton.RB]?.pressed ?? false;
      s.heli.rockets = pad.buttons[PadButton.LB]?.pressed ?? false;
      s.heli.aim = s.right.y;
      const nextGun = pad.buttons[PadButton.RB]?.pressed ?? false;
      f.gunStep = nextGun && !this.prevNextGun ? 1 : 0;
      this.prevNextGun = nextGun;
    } else {
      s.throttle = this.keyboard.throttle;
      s.yaw = this.keyboard.yaw;
      s.pitch = this.keyboard.pitch;
      s.roll = this.keyboard.roll;
      const key = (code: string) => (this.keyboard.isDown(code) ? 1 : 0);
      s.drive.gas = Math.max(key('KeyW'), key('ArrowUp'));
      s.drive.brake = Math.max(key('KeyS'), key('ArrowDown'));
      s.drive.steer = this.keyboard.yaw || this.keyboard.roll;
      s.drive.handbrake = key('Space');
      s.drive.lookX = 0;
      s.drive.lookY = 0;
      s.drive.lookBack = key('KeyB') > 0;
      s.drive.aim = this.mouse.right || key('KeyV') > 0;
      s.drive.fire = this.mouse.left || this.clicked || key('KeyK') > 0;
      const f = s.foot;
      f.moveX = key('KeyD') - key('KeyA');
      f.moveY = key('KeyW') - key('KeyS');
      f.lookX = key('ArrowRight') - key('ArrowLeft');
      f.lookY = key('ArrowUp') - key('ArrowDown');
      f.sprint = key('ShiftLeft') + key('ShiftRight') > 0;
      const punch = key('Space') > 0;
      f.punch = punch && !this.prevPunch;
      this.prevPunch = punch;
      const jump = key('KeyJ') > 0;
      f.jump = jump && !this.prevJump;
      this.prevJump = jump;
      f.fire = this.mouse.left || this.clicked || key('KeyK') > 0;
      f.aim = this.mouse.right || key('KeyV') > 0;
      const reload = key('KeyQ') > 0;
      f.reload = reload && !this.prevReload;
      this.prevReload = reload;
      f.lean = key('KeyE') - key('KeyZ');
      const light = key('KeyH') > 0;
      f.light = light && !this.prevLight;
      this.prevLight = light;
      const inspect = key('KeyI') > 0;
      f.inspect = inspect && !this.prevInspect;
      this.prevInspect = inspect;
      const crouch = key('KeyX') > 0;
      this.crouching(f, crouch);
      f.gunStep = 0;
      s.heli.gun = f.fire;
      s.heli.rockets = f.aim;
      s.heli.aim = key('KeyQ') - key('KeyE');
    }
    // Keyboard and mouse switch guns whichever device is driving.
    const f = s.foot;
    if (this.wheel !== 0) f.gunStep = Math.sign(this.wheel);
    this.wheel = 0;
    f.gunPick = -1;
    for (let i = 0; i < 9; i++) {
      const held = this.keyboard.isDown(`Digit${i + 1}`);
      if (held && !this.prevDigit[i]) f.gunPick = i;
      this.prevDigit[i] = held;
    }

    for (const a of ACTIONS) {
      const held = (pad?.buttons[ACTION_BUTTON[a]]?.pressed ?? false) || (a === 'map' && (pad?.buttons[PadButton.Touchpad]?.pressed ?? false)) || this.keyboard.isDown(ACTION_KEY[a]);
      s.pressed[a] = held && !this.prevHeld[a];
      s.held[a] = held;
      this.prevHeld[a] = held;
    }
    this.menuNav.update(dt, pad, (code) => this.keyboard.isDown(code));
    this.keyboard.endFrame();
    this.clicked = false;
    return s;
  }
}
