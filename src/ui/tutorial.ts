import { padText } from '../input/padStyle';
import type { Drone } from '../physics/drone';

/** What a lesson can see each frame. */
export interface TutorialInput {
  drone: Drone;
  /** Height above the launch pad (m). */
  altitude: number;
  /** Sitting on the ground, a roof or the pad. */
  grounded: boolean;
  /** Flew through a race gate this frame. */
  gate: boolean;
  dt: number;
}

/** A lesson's own counters, cleared whenever the lesson (re)starts. */
interface Memo {
  t: number;
  turned: number;
  best: number;
}

interface Lesson {
  title: string;
  text: string;
  /** Needs the drone armed (says "press B to arm" if it isn't). */
  armed?: boolean;
  /** Which flight mode it's taught in. */
  mode: 'angle' | 'acro';
  /** Counts in either mode (the lesson that teaches switching). */
  anyMode?: boolean;
  /** How far through the lesson the pilot is, 0–1 (1 = done). */
  progress(i: TutorialInput, m: Memo): number;
}

const TAU = Math.PI * 2;
const kmh = (i: TutorialInput) => i.drone.state.vel.length() * 3.6;

/**
 * Count time spent doing it right; doing it wrong drains the count twice as
 * fast, so a wobbly moment costs a little rather than everything.
 */
function hold(m: Memo, ok: boolean, dt: number, seconds: number): number {
  m.t = ok ? m.t + dt : Math.max(0, m.t - 2 * dt);
  return m.t / seconds;
}

/**
 * The lessons, in order: angle mode first (the drone levels itself), then
 * acro (it holds whatever angle you leave it at), the way most pilots learn.
 */
const LESSONS: Lesson[] = [
  {
    title: 'ARM THE MOTORS',
    text: 'Let go of the throttle (RT) completely, then press B to arm. The props start spinning.\nKeyboard: Space.',
    mode: 'angle',
    progress: (i) => (i.drone.armed ? 1 : 0),
  },
  {
    title: 'TAKE OFF',
    text: 'You’re in ANGLE mode: the drone levels itself whenever you let go of the right stick.\nSqueeze RT gently until it lifts off, and climb to 3 m (ALT, bottom right).\nKeyboard: W.',
    armed: true,
    mode: 'angle',
    progress: (i) => i.altitude / 3,
  },
  {
    title: 'HOVER',
    text: 'Hold a steady hover between 2 and 8 m for 4 seconds.\nHover is around 25–30% throttle (THR, bottom left). Make small, smooth changes.',
    armed: true,
    mode: 'angle',
    progress: (i, m) => hold(m, i.altitude >= 2 && i.altitude <= 8 && i.drone.state.vel.length() < 3, i.dt, 4),
  },
  {
    title: 'TURN (YAW)',
    text: 'Push the left stick left or right to turn on the spot.\nTurn all the way round, 360°, while staying in the air.\nKeyboard: A / D.',
    armed: true,
    mode: 'angle',
    progress: (i, m) => {
      if (!i.grounded) m.turned += i.drone.state.omega.y * i.dt;
      return Math.abs(m.turned) / TAU;
    },
  },
  {
    title: 'FLY FORWARD',
    text: 'Push the right stick forward: the drone tilts and flies forward.\nAdd a little throttle so you don’t sink. Reach 30 km/h (bottom right).\nKeyboard: arrow keys.',
    armed: true,
    mode: 'angle',
    progress: (i, m) => {
      m.best = Math.max(m.best, kmh(i));
      return m.best / 30;
    },
  },
  {
    title: 'FLY THROUGH A GATE',
    text: 'Find the glowing orange gate and fly through it.\nRight stick left/right slides you sideways; use the left stick to turn and line up.',
    armed: true,
    mode: 'angle',
    progress: (i) => (i.gate ? 1 : 0),
  },
  {
    title: 'LAND',
    text: 'Ease off the throttle and set the drone down gently, anywhere.\nOnce it’s sitting still, press B to disarm (keyboard: Space).',
    mode: 'angle',
    progress: (i) => (i.grounded && i.drone.state.vel.length() < 0.5 ? (i.drone.armed ? 0.5 : 1) : 0),
  },
  {
    title: 'SWITCH TO ACRO',
    text: 'Real FPV pilots fly ACRO: the drone holds whatever angle you leave it at and never levels itself.\nPress X (keyboard: E): top left changes to ACRO. Then arm and take off to 3 m.',
    mode: 'acro',
    anyMode: true,
    progress: (i) => (i.drone.angleMode ? 0 : 0.5 + (i.drone.armed && i.altitude >= 3 ? 0.5 : 0)),
  },
  {
    title: 'ACRO HOVER',
    text: 'In ACRO a tap on the right stick tilts you, and you level out yourself with a tap the other way.\nHold a hover between 2 and 10 m for 5 seconds.',
    armed: true,
    mode: 'acro',
    progress: (i, m) => hold(m, i.altitude >= 2 && i.altitude <= 10 && i.drone.state.vel.length() < 4, i.dt, 5),
  },
  {
    title: 'FLIP',
    text: 'Climb above 15 m. Flick the right stick fully back (or forward) and let go once you’ve gone all the way round.\nPunch the throttle as you come out so you don’t drop.',
    armed: true,
    mode: 'acro',
    progress: (i, m) => {
      if (i.altitude > 6) m.turned += i.drone.state.omega.x * i.dt;
      return Math.abs(m.turned) / (TAU * 0.92);
    },
  },
  {
    title: 'ROLL',
    text: 'Now the same sideways: from above 15 m, flick the right stick fully left (or right) for a full roll.\nThrottle up as you come out.',
    armed: true,
    mode: 'acro',
    progress: (i, m) => {
      if (i.altitude > 6) m.turned += i.drone.state.omega.z * i.dt;
      return Math.abs(m.turned) / (TAU * 0.92);
    },
  },
  {
    title: 'PUNCH-OUT',
    text: 'Level out, then squeeze RT all the way for a second: a punch-out.\nClimb to 40 m.',
    armed: true,
    mode: 'acro',
    progress: (i) => i.altitude / 40,
  },
];

/** How long "DONE" shows before the next lesson (s). */
const DONE_SEC = 1.4;
/** How long the final message stays up (s). */
const FINISH_SEC = 9;

/**
 * Flight school: a lesson at a time in a panel on the left, each with a goal
 * the game checks for itself (arm, take off, hover, turn, fly forward, a gate,
 * land, then acro: hover, flip, roll, punch-out). Crash and you go back to the
 * pad and that lesson starts again. Bombs are made safe while it runs.
 */
export class Tutorial {
  private readonly el: HTMLDivElement;
  private index = -1;
  private memo: Memo = { t: 0, turned: 0, best: 0 };
  /** Seconds since the current lesson was passed, or null while it's being worked on. */
  private doneFor: number | null = null;
  private finishedFor: number | null = null;
  private lastHtml = '';

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'tutorial';
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  get active(): boolean {
    return this.index >= 0;
  }

  start(): void {
    this.begin(0);
    this.finishedFor = null;
    this.el.hidden = false;
  }

  /** Go straight to the next lesson. */
  skip(): void {
    if (this.active) this.next();
  }

  end(): void {
    this.index = -1;
    this.finishedFor = null;
    this.el.hidden = true;
  }

  /** Back on the pad after a crash or reset: the current lesson starts again. */
  respawned(): void {
    if (this.active && this.doneFor === null) this.begin(this.index);
  }

  /** Advance one frame while flying. Returns true on the frame a lesson is passed. */
  update(i: TutorialInput): boolean {
    if (!this.active) return false;
    if (this.finishedFor !== null) {
      this.finishedFor += i.dt;
      if (this.finishedFor >= FINISH_SEC) this.end();
      return false;
    }
    if (this.doneFor !== null) {
      this.doneFor += i.dt;
      if (this.doneFor >= DONE_SEC) this.next();
      return false;
    }
    const lesson = LESSONS[this.index]!;
    const rightMode = lesson.anyMode || (lesson.mode === 'angle') === i.drone.angleMode;
    const p = rightMode ? Math.min(1, lesson.progress(i, this.memo)) : 0;
    let warn = '';
    if (!rightMode) warn = lesson.mode === 'angle' ? 'Press X (keyboard: E) to go back to ANGLE mode for this lesson.' : 'Press X (keyboard: E) to switch to ACRO.';
    else if (lesson.armed && !i.drone.armed) warn = 'Throttle off, then press B to arm.';
    this.render(lesson, p, warn);
    if (p < 1) return false;
    this.doneFor = 0;
    this.render(lesson, 1, '', true);
    return true;
  }

  private begin(index: number): void {
    this.index = index;
    this.memo = { t: 0, turned: 0, best: 0 };
    this.doneFor = null;
  }

  private next(): void {
    if (this.index + 1 < LESSONS.length) {
      this.begin(this.index + 1);
      return;
    }
    this.doneFor = null;
    this.finishedFor = 0;
    this.show(
      `<div class="tut-head">FLIGHT TUTORIAL · COMPLETE</div><div class="tut-title">YOU CAN FLY</div>` +
        `<div class="tut-text">That’s the basics. Try a race lap through the gates, tune your rates in the pause menu, or fit a bomb in the Hangar.</div>`,
    );
  }

  private render(lesson: Lesson, p: number, warn: string, done = false): void {
    const cells = 20;
    const filled = Math.round(p * cells);
    const bar = '█'.repeat(filled) + '·'.repeat(cells - filled);
    this.show(
      `<div class="tut-head">FLIGHT TUTORIAL · ${this.index + 1}/${LESSONS.length}</div>` +
        `<div class="tut-title">${lesson.title}${done ? ' <span class="tut-done">✓ DONE</span>' : ''}</div>` +
        `<div class="tut-text">${lesson.text}</div>` +
        `<div class="tut-bar">${bar}</div>` +
        (warn ? `<div class="tut-warn">${warn}</div>` : ''),
    );
  }

  private show(html: string): void {
    if (html === this.lastHtml) return;
    this.lastHtml = html;
    this.el.innerHTML = padText(html);
  }
}
