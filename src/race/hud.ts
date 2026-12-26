import './race.css';
import { padText } from '../input/padStyle';
import { HANDLING, RACE } from './config';
import type { Track } from './track';

/** What the race display shows. */
export interface HudInfo {
  place: number;
  of: number;
  lap: number;
  laps: number;
  time: number;
  last: number | null;
  best: number | null;
  kmh: number;
  revs: number;
  gear: number;
  section: string;
  /** The nearest rival in the race: its name, and the gap (s, + = you're ahead), or null on your own. */
  rival: string | null;
  gap: number;
}
export interface ResultRow {
  place: string;
  name: string;
  time: string;
  best: string;
  you: boolean;
  colour: string;
}

const MAP = 200;

export function clock(sec: number | null, short = false): string {
  if (sec === null) return short ? '–' : '–:––.––';
  const m = Math.floor(sec / 60);
  return `${m}:${(Math.floor((sec - m * 60) * 100) / 100).toFixed(2).padStart(5, '0')}`;
}

const nth = (n: number) => (n === 1 ? 'ST' : n === 2 ? 'ND' : n === 3 ? 'RD' : 'TH');

/** A heartbeat, `beats` of them across a strip 1000 wide and 100 tall. */
function pulse(beats: number, flat = false): string {
  let d = 'M0 60';
  const w = 1000 / beats;
  for (let i = 0; i < beats; i++) {
    const x = (k: number) => Math.round((i + k) * w * 10) / 10;
    if (flat) continue;
    d += `L${x(0.3)} 60L${x(0.35)} 52L${x(0.4)} 60L${x(0.44)} 70L${x(0.5)} 4L${x(0.56)} 96L${x(0.6)} 60L${x(0.67)} 48L${x(0.73)} 60`;
  }
  return `${d}L1000 60`;
}
const svg = (cls: string, beats: number, flat = false) => `<svg class="${cls}" viewBox="0 0 1000 100" preserveAspectRatio="none"><path d="${pulse(beats, flat)}" pathLength="1"/></svg>`;

/** The race's own display, over the picture in place of the usual one. */
export class RaceHud {
  private readonly el = document.createElement('div');
  private readonly parts = new Map<string, HTMLElement>();
  private readonly shown = new Map<string, string | number>();
  private readonly dots: HTMLElement[] = [];
  private readonly fit: { x: number; z: number; k: number };
  private readonly fades = new Map<string, number>();
  private slowIn = 0;
  private results: HTMLDivElement | null = null;
  private onKey: ((e: KeyboardEvent) => void) | null = null;
  private onPick: ((again: boolean) => void) | null = null;

  constructor(track: Track) {
    this.el.className = 'race film';
    const zone = `left:${HANDLING.perfectFrom * 100}%;width:${(HANDLING.perfectTo - HANDLING.perfectFrom) * 100}%`;
    this.el.innerHTML = `
      <div class="rl-drive">
        <div class="rl-l"><div class="rl-place" data-k="placebox"><b data-k="place"></b><i data-k="nth"></i><span data-k="of"></span></div>${svg('rl-line', 3)}<div class="rl-lap"><span>LAP</span><b data-k="lap"></b><em data-k="section"></em></div></div>
        <div class="rl-gap" data-k="gapbox"><span data-k="who"></span><b data-k="gap"></b></div>
        <div class="rl-r"><b data-k="time"></b><p><span>LAST</span><i data-k="last"></i></p><p class="rl-best"><span>BEST</span><i data-k="best"></i></p></div>
        <div class="rl-speed"><b data-k="kmh"></b><p><span>KM/H</span><i data-k="gear"></i></p><div class="rl-revs"><u data-k="revs"></u></div></div>
        <div class="rl-map" data-k="map"></div>
      </div>
      <div class="rl-rev" data-k="rev"><p data-k="revsay"></p><div><s style="${zone}"></s><u data-k="revbar"></u></div></div>
      <div class="rl-note" data-k="note"></div>
      <div class="rl-call" data-k="call"><small data-k="callsub"></small><b data-k="calltext"></b></div>
      <div class="rl-wrong" data-k="wrong"><b>WRONG WAY</b><span data-k="wrongsub"></span></div>
      <div class="rl-help" data-k="help"></div>
      <div class="rl-bars"></div>
      <div class="rl-title" data-k="title"><div><span>RACE TO</span><b>LIVE</b></div>${svg('rl-beat', 5)}</div>
      <div class="rl-card" data-k="card"><small data-k="cardsub"></small><b data-k="cardname"></b>${svg('rl-line', 6)}</div>
      <div class="rl-count" data-k="count">${svg('rl-spike', 1)}<b data-k="num"></b></div>
      <div class="rl-flash" data-k="flash"></div><div class="rl-cut" data-k="cut"></div><div class="rl-hurt" data-k="hurt"></div>`;
    for (const e of this.el.querySelectorAll<HTMLElement>('[data-k]')) this.parts.set(e.dataset.k!, e);
    // The circuit, drawn once; the cars are dots that slide over it.
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < track.n; i++) {
      x0 = Math.min(x0, track.x[i]!);
      x1 = Math.max(x1, track.x[i]!);
      z0 = Math.min(z0, track.z[i]!);
      z1 = Math.max(z1, track.z[i]!);
    }
    const k = (MAP - 24) / Math.max(x1 - x0, z1 - z0);
    this.fit = { k, x: MAP / 2 - ((x0 + x1) / 2) * k, z: MAP / 2 - ((z0 + z1) / 2) * k };
    let d = '';
    for (let i = 0; i <= track.n; i += 5) {
      const j = i % track.n;
      d += `${i ? 'L' : 'M'}${(this.fit.x + track.x[j]! * k).toFixed(1)} ${(this.fit.z + track.z[j]! * k).toFixed(1)}`;
    }
    d += 'Z';
    const sx = this.fit.x + track.x[0]! * k;
    const sz = this.fit.z + track.z[0]! * k;
    const map = this.parts.get('map')!;
    map.innerHTML = `<svg viewBox="0 0 ${MAP} ${MAP}"><path d="${d}" class="a"/><path d="${d}" class="b"/><path d="M${sx - track.tz[0]! * 7} ${sz + track.tx[0]! * 7}L${sx + track.tz[0]! * 7} ${sz - track.tx[0]! * 7}" class="c"/></svg>`;
    for (let i = 0; i < 4; i++) {
      const dot = document.createElement('i');
      map.append(dot);
      this.dots.push(dot);
    }
    document.body.append(this.el);
    document.body.classList.add('racing');
  }

  private set(k: string, text: string): void {
    if (this.shown.get(k) === text) return;
    this.shown.set(k, text);
    this.parts.get(k)!.textContent = text;
  }

  private on(k: string, on: boolean): void {
    const key = `:${k}`;
    if (this.shown.get(key) === (on ? 1 : 0)) return;
    this.shown.set(key, on ? 1 : 0);
    this.parts.get(k)!.classList.toggle('on', on);
  }

  /** Start `k`'s animation from the top, and take it away after `sec`. */
  private play(k: string, sec: number): void {
    const e = this.parts.get(k)!;
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
    this.shown.set(`:${k}`, 1);
    this.fades.set(k, sec);
  }

  private bar(k: string, v: number): void {
    const n = Math.round(v * 60);
    if (this.shown.get(k) === n) return;
    this.shown.set(k, n);
    this.parts.get(k)!.style.transform = `scaleX(${n / 60})`;
  }

  /** `film`: the race's own dials away. `calm`: fewer flashes. */
  mode(film: boolean, calm: boolean): void {
    const m = `${film}${calm}`;
    if (this.shown.get('mode') === m) return;
    this.shown.set('mode', m);
    this.el.classList.toggle('film', film);
    this.el.classList.toggle('calm', calm);
  }

  update(dt: number, i: HudInfo): void {
    this.set('place', String(i.place));
    this.set('nth', nth(i.place));
    this.set('of', `/${i.of}`);
    this.set('lap', `${i.lap}/${i.laps}`);
    this.set('section', i.section);
    this.set('kmh', String(Math.round(i.kmh)));
    this.set('gear', i.kmh < 1 ? 'N' : String(i.gear + 1));
    this.bar('revs', i.revs);
    // (What changes with every frame is written ten times a second: writing it is what costs.)
    if ((this.slowIn -= dt) <= 0) {
      this.slowIn = 0.1;
      this.set('time', clock(i.time));
      this.set('last', clock(i.last));
      this.set('best', clock(i.best));
      this.on('gapbox', i.rival !== null);
      if (i.rival !== null) {
        this.set('who', i.rival);
        this.set('gap', `${i.gap >= 0 ? '+' : '−'}${Math.abs(i.gap).toFixed(1)}`);
        if (this.shown.get('behind') !== (i.gap < 0 ? 1 : 0)) {
          this.shown.set('behind', i.gap < 0 ? 1 : 0);
          this.parts.get('gap')!.classList.toggle('behind', i.gap < 0);
        }
      }
    }
    for (const [k, left] of this.fades) {
      if (left <= 0) continue;
      this.fades.set(k, left - dt);
      if (left - dt <= 0) this.on(k, false);
    }
  }

  /** Where car `i` is on the little map. */
  dot(i: number, x: number, z: number, colour: string, you: boolean): void {
    const d = this.dots[i];
    if (!d) return;
    const key = `dot${i}`;
    const css = `${colour}${you}`;
    if (this.shown.get(key) !== css) {
      this.shown.set(key, css);
      d.style.background = colour;
      d.className = you ? 'you' : 'other';
    }
    d.style.transform = `translate(${(((this.fit.x + x * this.fit.k) / MAP) * 100).toFixed(2)}cqw, ${(((this.fit.z + z * this.fit.k) / MAP) * 100).toFixed(2)}cqw)`;
  }
  dotsUsed(n: number): void {
    for (let i = n; i < this.dots.length; i++) if (this.shown.get(`dot${i}`) !== '') {
      this.shown.set(`dot${i}`, '');
      this.dots[i]!.className = '';
    }
  }

  /** 3, 2, 1, GO. */
  count(text: string): void {
    this.set('num', text);
    this.parts.get('count')!.classList.toggle('go', text === 'GO');
    this.play('count', text === 'GO' ? 1.1 : 1);
  }
  flash(): void {
    this.play('flash', 0.7);
  }
  cut(): void {
    this.play('cut', 0.45);
  }
  hurt(): void {
    this.play('hurt', 0.45);
  }
  title(): void {
    this.play('title', 2.3);
  }
  card(sub: string, name: string, sec: number): void {
    this.set('cardsub', sub);
    this.set('cardname', name);
    this.play('card', sec);
  }

  /** Something worth shouting: a place taken, the last lap, a best lap. */
  call(text: string, sub: string, how: 'good' | 'bad' | 'plain', sec = 2): void {
    this.set('calltext', text);
    this.set('callsub', sub);
    const e = this.parts.get('call')!;
    e.classList.toggle('bad', how === 'bad');
    e.classList.toggle('plain', how === 'plain');
    this.play('call', sec);
  }

  /** The place changes with a flip. */
  placed(up: boolean): void {
    const e = this.parts.get('placebox')!;
    e.classList.remove('up', 'down');
    void e.offsetWidth;
    e.classList.add(up ? 'up' : 'down');
  }

  note(text: string, sec: number): void {
    this.set('note', text);
    this.on('note', true);
    this.fades.set('note', sec);
  }

  wrongWay(on: boolean): void {
    if (on) this.set('wrongsub', padText('A / R: BACK ON THE TRACK'));
    this.on('wrong', on);
  }

  help(text: string | null): void {
    if (text) this.set('help', padText(text));
    this.on('help', !!text);
  }

  /** The revs on the grid, 0–1 (null: away). */
  rev(v: number | null): void {
    this.on('rev', v !== null);
    if (v === null) return;
    this.bar('revbar', v);
    const now = v > HANDLING.perfectTo ? 'over' : v >= HANDLING.perfectFrom ? 'good' : 'under';
    this.set('revsay', now === 'over' ? 'TOO MUCH' : now === 'good' ? 'HOLD IT THERE' : 'REVS INTO THE GREEN');
    if (this.shown.get('revnow') === now) return;
    this.shown.set('revnow', now);
    const e = this.parts.get('rev')!;
    e.classList.toggle('good', now === 'good');
    e.classList.toggle('overdone', now === 'over');
  }

  /** Over the line: the dials go. */
  done(): void {
    this.el.classList.add('over');
  }

  /** The finish: everyone's place and times (called again as more come home). */
  result(title: string, sub: string, won: boolean, rows: ResultRow[], foot: string, key: (e: KeyboardEvent) => void, pick: (again: boolean) => void): void {
    this.onPick = pick;
    if (!this.results) {
      this.results = document.createElement('div');
      this.onKey = key;
      addEventListener('keydown', key, true);
      this.results.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
        if (b) this.onPick?.(b.dataset.go === '1');
      });
      document.body.append(this.results);
      this.el.classList.add('over');
    }
    const row = (r: ResultRow, i: number) => `<div class="rl-row${r.you ? ' you' : ''}" style="--i:${i}"><b>${r.place}</b><i style="background:${r.colour}"></i><span>${r.name}</span><em>${r.best}</em><strong>${r.time}</strong></div>`;
    const html = `<div class="rl-slab"><small>${sub}</small><h1>${title}</h1>${svg('rl-beat', 5, !won)}
      <div class="rl-row head"><b></b><i></i><span>DRIVER</span><em>BEST LAP</em><strong>TIME</strong></div>${rows.map(row).join('')}
      <div class="rl-foot">${foot}</div></div>`;
    if (this.shown.get('#') === html) return;
    const again = this.shown.has('#');
    this.shown.set('#', html);
    this.results.className = `rl-results ${won ? 'won' : 'lost'}${again ? ' settled' : ''}`;
    this.results.innerHTML = html;
  }

  clearResult(): void {
    if (this.onKey) removeEventListener('keydown', this.onKey, true);
    this.onKey = null;
    this.results?.remove();
    this.results = null;
    this.shown.delete('#');
    this.el.classList.remove('over');
    for (const [k] of this.fades) this.on(k, false);
  }

  dispose(): void {
    this.clearResult();
    this.el.remove();
    document.body.classList.remove('racing');
  }
}

/** The card over everything while the circuit's being built. */
export class LoadingCard {
  private readonly el = document.createElement('div');
  constructor() {
    this.el.className = 'race rl-loading';
    this.el.innerHTML = `<div class="rl-title on still"><div><span>RACE TO</span><b>LIVE</b></div>${svg('rl-beat', 5)}</div><p>${RACE.laps} LAPS. DON’T LIFT.</p>`;
    document.body.append(this.el);
  }
  tell(k: number): void {
    this.el.style.setProperty('--k', String(k));
  }
  gone(): void {
    this.el.classList.add('bye');
    setTimeout(() => this.el.remove(), 350);
  }
}

/** The buttons at the foot of the results. */
export function footButtons(again: string | null, wait: string | null): string {
  return `${again ? `<button data-go="1">${padText(`A / ENTER: ${again}`)}</button>` : ''}${wait ? `<span>${wait}</span>` : ''}<button data-go="0" class="quiet">${padText('B / ESC: LEAVE')}</button>`;
}
