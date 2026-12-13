import './loadScreen.css';
import { music } from '../audio/music';
import { TRACKS } from '../audio/tracks';
import { settings } from '../settings';

/*
 * Boot screen: a fighter-jet style heads-up display around the title while the
 * game loads. The HUD (pitch ladder, heading, speed and altitude tapes) drifts
 * as if flying, a systems log ticks through the real loading steps, and once
 * everything is ready it waits for A, Start, a click or Enter to launch.
 * The soundtrack plays underneath; browsers only allow sound after a click or
 * key press, so until then a hint asks for one.
 *
 * It's its own entry script in index.html, so it shows before the (much
 * larger) game bundle has finished loading; main.ts drives it through
 * `loadScreen`.
 */

const NS = 'http://www.w3.org/2000/svg';
/** HUD scale: pixels per degree of pitch, per degree of heading, per unit on the tapes. */
const PITCH_PX = 9;
const HEADING_PX = 5;
const TAPE_PX = 2.4;
/** Shortest time the boot sequence shows before the launch prompt (ms). */
const MIN_BOOT_MS = 2600;
/** Flavour lines logged while waiting out the minimum boot time. */
const EXTRA_CHECKS = ['IMU CALIBRATION', 'VIDEO LINK 5.8 GHZ', 'PAYLOAD BUS', 'FAILSAFE'];
/** Stills of the special-ops pilot that slowly pan and cross-fade behind the HUD. */
const SLIDES = ['pilot-1.jpg', 'pilot-2.jpg', 'pilot-3.jpg', 'pilot-4.jpg'];
/** How long each still stays up before the next fades in (ms). */
const SLIDE_MS = 7000;

class LoadScreen {
  private readonly root: HTMLDivElement;
  private readonly log: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly status: HTMLDivElement;
  private readonly clock: HTMLDivElement;
  private readonly arm: HTMLDivElement;
  private readonly musicHint: HTMLDivElement;
  private readonly hud: Record<'ladder' | 'heading' | 'speed' | 'alt' | 'fpm', SVGGElement>;
  private readonly readouts: Record<'heading' | 'speed' | 'alt' | 'g', SVGTextElement>;
  private readonly started = performance.now();
  private total = 1;
  private done = 0;
  private current: HTMLDivElement | null = null;
  private running = true;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'boot';
    this.root.innerHTML = `
      <div class="boot-slides"></div>
      <svg class="boot-hud" viewBox="-480 -300 960 600" preserveAspectRatio="xMidYMid meet"></svg>
      <div class="boot-corner boot-tl">SYS ONLINE<br>NAV GPS 14 SAT<br>LINK 5.8G CH R4</div>
      <div class="boot-corner boot-tr"><span class="boot-clock"></span><br>MODE ACRO<br>RATE 500 HZ</div>
      <div class="boot-title">
        <div class="boot-name">SHIFTERS</div>
        <div class="boot-sub"><span></span>FPV SIMULATOR<span></span></div>
        <div class="boot-tag">TACTICAL DRONE FLIGHT TRAINER</div>
      </div>
      <div class="boot-log"></div>
      <div class="boot-bottom">
        <div class="boot-bar"></div>
        <div class="boot-status">INITIALISING</div>
      </div>
      <div class="boot-corner boot-br">MASTER ARM <span class="boot-arm">SAFE</span></div>
      <div class="boot-music">&#9834; CLICK FOR SOUNDTRACK</div>
      <div class="boot-flash"></div>`;
    document.body.appendChild(this.root);
    const q = <T extends Element>(sel: string) => this.root.querySelector(sel) as T;
    this.log = q('.boot-log');
    this.bar = q('.boot-bar');
    this.status = q('.boot-status');
    this.clock = q('.boot-clock');
    this.arm = q('.boot-arm');
    this.musicHint = q('.boot-music');
    this.bar.innerHTML = '<i></i>'.repeat(32);

    const svg = q<SVGSVGElement>('.boot-hud');
    const { hud, readouts } = buildHud(svg);
    this.hud = hud;
    this.readouts = readouts;
    this.startSlides(q<HTMLDivElement>('.boot-slides'));
    requestAnimationFrame(this.animate);

    // Queue the soundtrack now; it becomes audible on the first click or key press.
    music.choose(settings.musicTrack < 0 || settings.musicTrack >= TRACKS.length ? null : settings.musicTrack);
    if (settings.musicVolume > 0) {
      music.setVolume(settings.musicVolume);
      music.start();
      const unlock = () => {
        music.start();
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock);
      window.addEventListener('keydown', unlock);
    }
  }

  /**
   * Cinematic stills behind the HUD: each one drifts with a slow pan and zoom
   * (a different move each time), then cross-fades into the next.
   */
  private startSlides(box: HTMLDivElement): void {
    const base = import.meta.env.BASE_URL + 'boot/';
    const order = [...SLIDES].sort(() => Math.random() - 0.5);
    const slides = order.map((file) => {
      const el = document.createElement('div');
      el.className = 'boot-slide';
      el.style.backgroundImage = `url("${base}${file}")`;
      box.appendChild(el);
      return el;
    });
    let i = -1;
    let move = Math.floor(Math.random() * 4);
    const next = () => {
      if (!this.running || !this.root.isConnected) return;
      const prev = slides[i];
      i = (i + 1) % slides.length;
      const el = slides[i]!;
      move = (move + 1 + Math.floor(Math.random() * 3)) % 4;
      el.className = 'boot-slide';
      void el.offsetWidth; // restart the pan
      el.className = `boot-slide boot-kb${move} boot-on`;
      if (prev && prev !== el) prev.classList.remove('boot-on');
      window.setTimeout(next, SLIDE_MS);
    };
    // Wait for the first still so the screen never fades in on a blank frame.
    const first = new Image();
    first.onload = first.onerror = () => next();
    first.src = `${base}${order[0]}`;
  }

  /** The "click for soundtrack" hint shows while the browser is still holding the music back. */
  private get musicBlocked(): boolean {
    return settings.musicVolume > 0 && !music.audible;
  }

  /** How many step() calls the loader will make (for the progress bar). */
  begin(steps: number): void {
    this.total = Math.max(1, steps);
  }

  /** Start a loading step: the previous one is marked OK. Resolves once it has been drawn. */
  async step(label: string): Promise<void> {
    this.finishLine();
    this.addLine(label);
    this.setProgress(this.done / this.total);
    this.done++;
    await nextPaint();
  }

  /**
   * Loading finished: run out the boot sequence, show the launch prompt and
   * resolve when the player launches (A or Start on a controller, a click,
   * Enter or Space). The screen then fades out.
   */
  async ready(): Promise<void> {
    this.finishLine();
    for (const check of EXTRA_CHECKS) {
      if (performance.now() - this.started > MIN_BOOT_MS) break;
      this.addLine(check);
      await wait(260);
      this.finishLine();
    }
    this.setProgress(1);
    await wait(Math.max(0, MIN_BOOT_MS - (performance.now() - this.started)));
    this.addLine('ALL SYSTEMS NOMINAL', 'boot-ok');
    this.current = null;
    this.status.textContent = 'PRESS [A] OR CLICK TO LAUNCH';
    this.status.classList.add('boot-prompt');
    this.arm.textContent = 'READY';
    this.arm.classList.add('boot-ok');
    // If the music is still blocked, the first click only starts it; the next one launches.
    await waitForLaunch(() => this.musicBlocked);
    if (!settings.musicInFlight) music.stop(1.5);
    this.root.classList.add('boot-launch');
    await wait(750);
    this.running = false;
    this.root.remove();
  }

  private addLine(label: string, cls = ''): void {
    const line = document.createElement('div');
    line.className = `boot-line ${cls}`;
    line.innerHTML = `<span>&gt; ${label}</span><b></b><em>${cls ? '' : '···'}</em>`;
    this.log.appendChild(line);
    while (this.log.children.length > 6) this.log.firstElementChild?.remove();
    this.current = cls ? null : line;
  }

  private finishLine(): void {
    const em = this.current?.querySelector('em');
    if (em) em.textContent = 'OK';
    this.current?.classList.add('boot-ok');
    this.current = null;
  }

  private setProgress(f: number): void {
    const cells = this.bar.children;
    const lit = Math.round(f * cells.length);
    for (let i = 0; i < cells.length; i++) cells[i]!.classList.toggle('on', i < lit);
    this.status.textContent = `LOADING ${Math.round(f * 100)}%`;
  }

  /** Drift the HUD as if flying a gentle weave, and keep the clock running. */
  private readonly animate = (now: number): void => {
    if (!this.running) return;
    this.musicHint.classList.toggle('boot-hidden', !this.musicBlocked);
    const t = now / 1000;
    const roll = 7 * Math.sin(t * 0.37);
    const pitch = 3 + 5 * Math.sin(t * 0.23 + 1);
    const heading = (((250 + 40 * Math.sin(t * 0.09)) % 360) + 360) % 360;
    const speed = 142 + 26 * Math.sin(t * 0.21);
    const alt = 120 + 34 * Math.sin(t * 0.13 + 2);
    const g = 1 + 0.35 * Math.sin(t * 0.37 + 1.2);
    this.hud.ladder.setAttribute('transform', `rotate(${-roll.toFixed(2)}) translate(0 ${(pitch * PITCH_PX).toFixed(1)})`);
    this.hud.heading.setAttribute('transform', `translate(${(-heading * HEADING_PX).toFixed(1)} 0)`);
    this.hud.speed.setAttribute('transform', `translate(0 ${(speed * TAPE_PX).toFixed(1)})`);
    this.hud.alt.setAttribute('transform', `translate(0 ${(alt * TAPE_PX).toFixed(1)})`);
    this.hud.fpm.setAttribute('transform', `translate(${(9 * Math.sin(t * 0.5)).toFixed(1)} ${(6 * Math.sin(t * 0.31)).toFixed(1)})`);
    this.readouts.heading.textContent = String(Math.round(heading) % 360).padStart(3, '0');
    this.readouts.speed.textContent = String(Math.round(speed));
    this.readouts.alt.textContent = String(Math.round(alt));
    this.readouts.g.textContent = `G ${g.toFixed(1)}`;
    this.clock.textContent = new Date().toISOString().slice(11, 19) + 'Z';
    requestAnimationFrame(this.animate);
  };
}

/** Build the HUD symbology into `svg`. Returns the moving groups and the live readouts. */
function buildHud(svg: SVGSVGElement) {
  const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: Element, text?: string) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text !== undefined) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  const defs = el('defs', {}, svg);
  const clip = (id: string, x: number, y: number, w: number, h: number) => el('rect', { x, y, width: w, height: h }, el('clipPath', { id }, defs));
  clip('boot-clip-ladder', -260, -200, 520, 400);
  clip('boot-clip-heading', -200, -290, 400, 50);
  clip('boot-clip-speed', -440, -170, 90, 340);
  clip('boot-clip-alt', 350, -170, 90, 340);

  // Pitch ladder: solid rungs above the horizon, dashed below, ends turned towards the horizon.
  const ladder = el('g', {}, el('g', { 'clip-path': 'url(#boot-clip-ladder)' }, svg));
  el('line', { x1: -420, y1: 0, x2: -60, y2: 0, class: 'hud-line' }, ladder);
  el('line', { x1: 60, y1: 0, x2: 420, y2: 0, class: 'hud-line' }, ladder);
  for (let p = -40; p <= 40; p += 5) {
    if (p === 0) continue;
    const y = -p * PITCH_PX;
    const cls = p > 0 ? 'hud-line' : 'hud-line hud-dash';
    const tick = p > 0 ? 9 : -9;
    for (const s of [-1, 1]) {
      el('polyline', { points: `${s * 55},${y} ${s * 140},${y} ${s * 140},${y + tick}`, class: cls }, ladder);
      el('text', { x: s * 162, y: y + 5, class: 'hud-text hud-small', 'text-anchor': 'middle' }, ladder, String(Math.abs(p)));
    }
  }

  // Fixed aircraft reference (the "W"), and the flight path marker that drifts around it.
  el('polyline', { points: '-46,0 -24,0 -12,14 0,0 12,14 24,0 46,0', class: 'hud-line hud-bold' }, svg);
  const fpm = el('g', {}, svg);
  el('circle', { cx: 0, cy: -40, r: 9, class: 'hud-line' }, fpm);
  for (const s of [-1, 1]) el('line', { x1: s * 9, y1: -40, x2: s * 26, y2: -40, class: 'hud-line' }, fpm);
  el('line', { x1: 0, y1: -49, x2: 0, y2: -60, class: 'hud-line' }, fpm);

  // Heading tape across the top, with a caret and readout box.
  const heading = el('g', {}, el('g', { 'clip-path': 'url(#boot-clip-heading)' }, svg));
  const CARD: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  for (let d = -60; d <= 420; d += 5) {
    const x = d * HEADING_PX;
    const deg = ((d % 360) + 360) % 360;
    const major = deg % 10 === 0;
    el('line', { x1: x, y1: -252, x2: x, y2: major ? -264 : -258, class: 'hud-line' }, heading);
    if (deg % 30 === 0) el('text', { x, y: -270, class: 'hud-text hud-small', 'text-anchor': 'middle' }, heading, CARD[deg] ?? String(deg / 10).padStart(2, '0'));
  }
  el('polyline', { points: '-7,-240 0,-249 7,-240', class: 'hud-line' }, svg);
  el('rect', { x: -26, y: -238, width: 52, height: 22, class: 'hud-box' }, svg);
  const headingText = el('text', { x: 0, y: -221, class: 'hud-text', 'text-anchor': 'middle' }, svg, '000');

  // Speed (left) and altitude (right) tapes with boxed readouts.
  const tape = (x: number, clipId: string, label: string, side: -1 | 1) => {
    const g = el('g', {}, el('g', { 'clip-path': `url(#${clipId})` }, svg));
    const edge = x + (side === -1 ? 40 : -40);
    for (let v = 0; v <= 400; v += 10) {
      const y = -v * TAPE_PX;
      const major = v % 50 === 0;
      el('line', { x1: edge, y1: y, x2: edge - side * (major ? -14 : -7), y2: y, class: 'hud-line' }, g);
      if (major) el('text', { x: x - side * 4, y: y + 5, class: 'hud-text hud-small', 'text-anchor': 'middle' }, g, String(v));
    }
    el('line', { x1: edge, y1: -170, x2: edge, y2: 170, class: 'hud-line' }, svg);
    el('rect', { x: x - 34, y: -13, width: 68, height: 26, class: 'hud-box' }, svg);
    el('text', { x, y: -184, class: 'hud-text hud-small', 'text-anchor': 'middle' }, svg, label);
    const text = el('text', { x, y: 7, class: 'hud-text', 'text-anchor': 'middle' }, svg, '0');
    return { g, text };
  };
  const speed = tape(-395, 'boot-clip-speed', 'KM/H', -1);
  const alt = tape(395, 'boot-clip-alt', 'ALT M', 1);
  const gText = el('text', { x: -395, y: -204, class: 'hud-text hud-small', 'text-anchor': 'middle' }, svg, 'G 1.0');

  // Corner brackets framing the display.
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    el('polyline', { points: `${sx * 470},${sy * 250} ${sx * 470},${sy * 290} ${sx * 430},${sy * 290}`, class: 'hud-line hud-bold' }, svg);
  }

  return {
    hud: { ladder, heading, speed: speed.g, alt: alt.g, fpm },
    readouts: { heading: headingText, speed: speed.text, alt: alt.text, g: gText },
  };
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Resolves after the browser has drawn the current state (two animation frames). */
const nextPaint = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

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
      for (const pad of navigator.getGamepads?.() ?? []) {
        if (pad && (pad.buttons[0]?.pressed || pad.buttons[9]?.pressed)) return go();
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  });
}

export const loadScreen = new LoadScreen();
