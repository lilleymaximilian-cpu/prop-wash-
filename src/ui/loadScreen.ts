import { connectedPads, notePad, onPadKind, padKey, padText } from '../input/padStyle';
import './loadScreen.css';
import { music } from '../audio/music';
import { TRACKS } from '../audio/tracks';
import { settings } from '../settings';

/*
 * Boot screen, styled as a live feed from the drone's camera: letterbox bars,
 * a REC timecode, grain and scan lines over stills of the four game modes
 * that hard-cut every few seconds (flash, glitch, slow push in). On each cut a
 * targeting reticle swings onto the subject and its label types out. The
 * title slams in letter by letter; a segmented dial fills with the real
 * loading progress and ticks off each step; when everything is ready a
 * pulsing DEPLOY button waits for A, Start, a click or Enter.
 * The soundtrack plays underneath; browsers only allow sound after a click or
 * key press, so until then a hint asks for one.
 *
 * It's its own entry script in index.html, so it shows before the (much
 * larger) game bundle has finished loading; main.ts drives it through
 * `loadScreen`.
 */

/** Shortest time the boot sequence shows before the launch prompt (ms). */
const MIN_BOOT_MS = 3200;
/** How long each mode slide stays up before the next cut (ms). */
const SLIDE_MS = 4500;
/** Segments in the loading dial. */
const DIAL = 48;

interface Slide {
  img: string;
  key: string;
  title: string;
  blurb: string;
  /** Where the reticle locks on, as a fraction of the screen [x, y]. */
  at: [number, number];
  lock: string;
  detail: string;
  zombie?: boolean;
}

const BASE = import.meta.env.BASE_URL;
const SLIDES: Slide[] = [
  { img: 'menu/freeroam.jpg', key: 'OPEN WORLD', title: 'FREE ROAM', blurb: 'Fly the drone, steal anything with wheels or rotors, and hunt targets across town.', at: [0.54, 0.16], lock: 'RECON', detail: 'IDENT CONFIRMED' },
  { img: 'menu/zombies.jpg', key: 'OPERATION OUTBREAK', title: 'ZOMBIES', blurb: 'Survive the rounds, cure the town and bring down Patient Zero.', at: [0.67, 0.29], lock: 'PATIENT ZERO', detail: 'THREAT LEVEL: EXTREME', zombie: true },
  { img: 'menu/sniper.jpg', key: 'DECK IN THE SKY', title: 'SNIPER 1V1', blurb: 'Two pods, one long deck. One hit kills, first to five wins.', at: [0.6, 0.28], lock: 'SNIPER', detail: 'RANGE 246 M' },
  { img: 'menu/race.jpg', key: 'FLOODLIT CIRCUIT', title: 'RACE FOR SLIPS', blurb: 'Supercars, three laps, walls that bite. Winner takes the slips.', at: [0.65, 0.68], lock: 'YOU', detail: 'SPEED 214 KM/H' },
];
const TIPS = [
  'Hold X to switch on your weapon flashlight',
  'Press jump near a fence to vault it',
  'Headshots on the Brute only count from behind',
  'Pull the right stick down while driving for a top-down view',
  'Crouch while sprinting to slide',
  'Hold crouch to lie down: a smaller target and a steadier aim',
  'Aim and click a stick to lean round cover',
];

class LoadScreen {
  private readonly root: HTMLDivElement;
  private readonly q: <T extends Element>(sel: string) => T;
  private readonly started = performance.now();
  private total = 1;
  private done = 0;
  private steps: string[] = [];
  private shown = 0;
  private target = 0;
  private running = true;
  private slide = 0;
  private first = true;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'boot';
    this.root.innerHTML = `
      <div class="bl-bg"></div><div class="bl-tint"></div><div class="bl-grain"></div><div class="bl-scan"></div>
      <div class="bl-ret"><i></i></div><div class="bl-lab"></div>
      <div class="bl-rail"><div class="bl-num"></div><div class="bl-op"></div></div>
      <div class="bl-title"><div class="bl-kick">TACTICAL DRONE OPERATIONS</div>
        <h1><span class="bl-word">${[...'SHIFTERS'].map((c) => `<span>${c}</span>`).join('')}</span></h1>
        <div class="bl-sub"><span>FPV SIMULATOR</span><b>CO-OP READY</b></div></div>
      <div class="bl-load"><div class="bl-steps"></div><div class="bl-ring"><svg viewBox="0 0 170 170"></svg><div class="bl-pct"><span>0</span><small>LOADING</small></div></div></div>
      <div class="bl-deploy"><div class="bl-hint">ALL SYSTEMS READY<br>ENTER · CLICK · <span></span></div><div class="bl-btn"><b></b>DEPLOY</div></div>
      <div class="bl-bars"></div><div class="bl-flash"></div>
      <div class="bl-tc"><div><span class="bl-rec"></span>LIVE FEED · CAM 04 · <b>OPERATOR P1</b></div><div>TC <span class="bl-clock"></span> · 5.8 GHZ · <b>SIGNAL 98%</b></div></div>
      <div class="bl-btm"><em>INTEL</em><span class="bl-roll"></span></div>
      <div class="bl-music">&#9834; CLICK FOR SOUNDTRACK</div>`;
    onPadKind(() => {
      this.root.querySelector('.bl-hint span')!.textContent = padKey('START');
      this.root.querySelector('.bl-btn b')!.textContent = padKey('A');
      this.root.querySelector('.bl-roll')!.innerHTML = [...TIPS, ...TIPS].map((t) => padText(t).toUpperCase()).join(' <i>///</i> ');
    });
    document.body.appendChild(this.root);
    this.q = <T extends Element>(sel: string) => this.root.querySelector(sel) as T;

    // Load every still up front so a cut never lands on a blank frame.
    let left = SLIDES.length;
    const go = () => {
      if (--left > 0) return;
      this.cut();
      setTimeout(() => this.root.classList.add('bl-in'), 60);
      this.root.querySelectorAll<HTMLElement>('.bl-word span').forEach((e, i) => setTimeout(() => e.classList.add('on'), 350 + i * 70));
    };
    for (const s of SLIDES) {
      const im = new Image();
      im.onload = im.onerror = go;
      im.src = BASE + s.img;
    }
    requestAnimationFrame(this.animate);

    // Queue the soundtrack now; it becomes audible on the first click or key press.
    music.choose(settings.musicTrack < 0 || settings.musicTrack >= TRACKS.length ? null : settings.musicTrack);
    music.setVolume(settings.musicVolume);
    if (settings.musicVolume > 0) {
      music.home(true);
      const unlock = () => {
        music.start();
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock);
      window.addEventListener('keydown', unlock);
    }
  }

  /** Smooth cross-fade to the next mode still; the reticle glides over and locks on. */
  private cut(): void {
    if (!this.running) return;
    const s = SLIDES[this.slide]!;
    const n = this.slide;
    this.slide = (this.slide + 1) % SLIDES.length;
    const restart = (el: Element, cls: string) => {
      el.classList.remove(cls);
      void (el as HTMLElement).offsetWidth;
      el.classList.add(cls);
    };
    // Cross-fade: the new still fades in over the old one, which is then removed.
    const olds = this.root.querySelectorAll<HTMLDivElement>('.bl-bg');
    const bg = document.createElement('div');
    bg.className = 'bl-bg';
    bg.style.backgroundImage = `url("${BASE}${s.img}")`;
    olds[olds.length - 1]!.after(bg);
    void bg.offsetWidth;
    bg.classList.add('push', 'on');
    setTimeout(() => olds.forEach((o) => o.remove()), 1600);
    const next = SLIDES[this.slide];
    if (next) new Image().src = `${BASE}${next.img}`;
    // The words change over with it: the old ones fade out, then the new ones in. All by CSS, as
    // timers stop while the game is loading and the picture's fade doesn't.
    this.root.querySelector('.bl-out')?.remove();
    const rail = this.q('.bl-rail');
    if (!this.first) {
      const old = rail.cloneNode(true) as HTMLElement;
      old.classList.remove('bl-new');
      old.classList.add('bl-out');
      rail.after(old);
      restart(rail, 'bl-new');
    }
    this.q('.bl-num').innerHTML = `0${n + 1}<small>/0${SLIDES.length}</small>`;
    this.q('.bl-op').innerHTML = `<div class="k">${s.key}</div><div class="t">${s.title}</div><div class="d">${s.blurb}</div>
      <div class="dots">${SLIDES.map((_, i) => `<i class="${i === n ? 'on' : ''}"></i>`).join('')}</div>`;
    this.root.classList.toggle('bl-z', !!s.zombie);
    this.first = false;
    const ret = this.q<HTMLDivElement>('.bl-ret');
    const lab = this.q<HTMLDivElement>('.bl-lab');
    ret.style.left = `calc(${s.at[0] * 100}vw - 125px)`;
    ret.style.top = `calc(${s.at[1] * 100}vh - 125px)`;
    lab.style.left = `calc(${s.at[0] * 100}vw + 150px)`;
    lab.style.top = `calc(${s.at[1] * 100}vh - 20px)`;
    lab.innerHTML = '';
    setTimeout(() => {
      if (!this.running) return;
      restart(ret, 'lock');
      lab.innerHTML = `<b>${s.lock}</b><span></span>`;
      const span = lab.querySelector('span')!;
      let k = 0;
      const type = setInterval(() => {
        span.textContent = s.detail.slice(0, ++k);
        if (k >= s.detail.length) clearInterval(type);
      }, 35);
    }, 900);
    setTimeout(() => this.cut(), SLIDE_MS);
  }

  /** The "click for soundtrack" hint shows while the browser is still holding the music back. */
  private get musicBlocked(): boolean {
    return settings.musicVolume > 0 && !music.audible;
  }

  /** How many step() calls the loader will make (for the progress dial). */
  begin(steps: number): void {
    this.total = Math.max(1, steps);
  }

  /** Start a loading step: the previous one is ticked off. Resolves once it has been drawn. */
  async step(label: string): Promise<void> {
    if (this.steps.length) this.done++;
    this.steps.push(label);
    this.target = this.done / this.total;
    this.drawSteps();
    await nextPaint();
  }

  private drawSteps(final = false): void {
    this.q('.bl-steps').innerHTML = this.steps
      .slice(-6)
      .map((l, i, a) => `<div class="${final || i < a.length - 1 ? 'ok' : 'now'}">${l}</div>`)
      .join('');
  }

  /** All loaded: fill the dial, then wait for the player to deploy. */
  async ready(): Promise<void> {
    this.done = this.total;
    this.target = 1;
    this.drawSteps(true);
    await wait(Math.max(700, MIN_BOOT_MS - (performance.now() - this.started)));
    this.root.classList.add('bl-ready');
    this.q('.bl-deploy').classList.add('boot-prompt');
    // If the music is still blocked, the first click only starts it; the next one launches.
    await waitForLaunch(() => this.musicBlocked);
    this.root.classList.add('boot-launch');
    await wait(750);
    this.running = false;
    this.root.remove();
  }

  private ringSvg(f: number): string {
    const p = (a: number, r: number) => `${(85 + Math.cos(a) * r).toFixed(1)} ${(85 + Math.sin(a) * r).toFixed(1)}`;
    let svg = '<circle cx="85" cy="85" r="76" fill="none" stroke="#ffffff14" stroke-width="6"/>';
    for (let i = 0; i < DIAL; i++) {
      const a0 = (i / DIAL) * Math.PI * 2;
      const a1 = ((i + 0.7) / DIAL) * Math.PI * 2;
      svg += `<path d="M${p(a0, 68)} A68 68 0 0 1 ${p(a1, 68)}" class="${i / DIAL < f ? 'on' : ''}"/>`;
    }
    return svg + `<circle cx="85" cy="85" r="76" class="arc" stroke-dasharray="${(f * 477).toFixed(1)} 477"/>`;
  }

  /** Ease the dial towards the real progress (it creeps on a little within a step), and run the clock. */
  private readonly animate = (now: number): void => {
    if (!this.running) return;
    this.q('.bl-music').classList.toggle('boot-hidden', !this.musicBlocked);
    const creep = this.target < 1 ? Math.min(0.9 / this.total, 0.06) : 0;
    const goal = Math.min(1, this.target + creep);
    this.shown += (goal - this.shown) * 0.06;
    if (this.target >= 1 && this.shown > 0.995) this.shown = 1;
    const f = this.shown;
    this.q('.bl-ring svg').innerHTML = this.ringSvg(f);
    this.q('.bl-pct span').textContent = String(Math.floor(f * 100));
    const t = (now - this.started) / 1000;
    const fr = Math.floor((t % 1) * 24);
    const tc = new Date(t * 1000).toISOString().slice(11, 19);
    this.q('.bl-clock').textContent = `${tc}:${String(fr).padStart(2, '0')}`;
    requestAnimationFrame(this.animate);
  };
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Resolves after the browser has drawn the current state (two animation frames). */
export const nextPaint = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/**
 * Resolves on a click, Enter or Space, or A / Start on any controller. While
 * `swallow()` is true the first click or key press is ignored (it unlocks sound instead).
 */
function waitForLaunch(swallow: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    let finished = false;
    let swallowed = false;
    const gesture = () => {
      if (!swallowed && swallow()) {
        swallowed = true;
        return;
      }
      go();
    };
    const go = () => {
      if (finished) return;
      finished = true;
      window.removeEventListener('pointerdown', gesture);
      window.removeEventListener('keydown', onKey);
      resolve();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') gesture();
    };
    // Registered after the constructor's unlock listener, so by the time these run
    // the music has had its chance to start from this same click.
    window.addEventListener('pointerdown', gesture);
    window.addEventListener('keydown', onKey);
    // Poll controllers for A (0) or Start (9). Chrome only reveals a controller once a
    // button has been pressed, so the press that connects it launches too.
    const poll = () => {
      if (finished) return;
      for (const pad of connectedPads()) {
        notePad(pad.id);
        if (pad.buttons[0]?.pressed || pad.buttons[9]?.pressed) return go();
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  });
}

export const loadScreen = new LoadScreen();
