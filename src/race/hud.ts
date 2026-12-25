import './race.css';
import { padText } from '../input/padStyle';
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
  /** The nearest rival in the race: its name, and the gap (s, + = you're ahead), or null on your own. */
  rival: { name: string; gap: number } | null;
}
export interface MapDot {
  x: number;
  z: number;
  colour: string;
  you: boolean;
}
export interface ResultRow {
  place: string;
  name: string;
  time: string;
  best: string;
  you: boolean;
  colour: string;
}

const PX = 190;

export function clock(sec: number | null, short = false): string {
  if (sec === null) return short ? '–' : '–:––.––';
  const m = Math.floor(sec / 60);
  return `${m}:${(Math.floor((sec - m * 60) * 100) / 100).toFixed(2).padStart(5, '0')}`;
}

const nth = (n: number) => (n === 1 ? 'ST' : n === 2 ? 'ND' : n === 3 ? 'RD' : 'TH');

/** The race's own display, over the picture in place of the usual one. */
export class RaceHud {
  private readonly el = document.createElement('div');
  private readonly parts = new Map<string, HTMLElement>();
  private readonly shown = new Map<string, string>();
  private readonly map: HTMLCanvasElement;
  private readonly road: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly dpr = Math.min(2, window.devicePixelRatio || 1);
  private readonly fit: { x: number; z: number; k: number };
  private bigFor = 0;
  private noteFor = 0;
  private results: HTMLDivElement | null = null;
  private onKey: ((e: KeyboardEvent) => void) | null = null;

  constructor(track: Track) {
    this.el.className = 'race';
    this.el.innerHTML = `
      <div class="rl-l"><div class="rl-place"><b data-k="place"></b><i data-k="nth"></i><span data-k="of"></span></div><div class="rl-lap"><span>LAP</span> <b data-k="lap"></b></div></div>
      <div class="rl-gap"><span data-k="who"></span><b data-k="gap"></b></div>
      <div class="rl-r"><div><span>LAP TIME</span><b data-k="time"></b></div><div><span>LAST</span><b data-k="last"></b></div><div class="rl-best"><span>BEST</span><b data-k="best"></b></div></div>
      <div class="rl-speed"><b data-k="kmh"></b><span>KM/H</span></div>
      <div class="rl-big" data-k="big"></div>
      <div class="rl-note" data-k="note"></div>
      <div class="rl-wrong" data-k="wrong"><b>WRONG WAY</b><span data-k="wrongsub"></span></div>
      <div class="rl-help" data-k="help"></div>`;
    for (const e of this.el.querySelectorAll<HTMLElement>('[data-k]')) this.parts.set(e.dataset.k!, e);
    // The circuit, drawn once; the cars go over it.
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < track.n; i++) {
      x0 = Math.min(x0, track.x[i]!);
      x1 = Math.max(x1, track.x[i]!);
      z0 = Math.min(z0, track.z[i]!);
      z1 = Math.max(z1, track.z[i]!);
    }
    const k = (PX - 26) / Math.max(x1 - x0, z1 - z0);
    this.fit = { k, x: PX / 2 - ((x0 + x1) / 2) * k, z: PX / 2 - ((z0 + z1) / 2) * k };
    const make = () => {
      const c = document.createElement('canvas');
      c.width = c.height = PX * this.dpr;
      return c;
    };
    this.road = make();
    const r = this.road.getContext('2d')!;
    r.scale(this.dpr, this.dpr);
    r.lineJoin = 'round';
    const line = (from: number, to: number, width: number, colour: string) => {
      r.beginPath();
      for (let i = from; i <= to; i += 4) r.lineTo(...this.xy(track.x[((i % track.n) + track.n) % track.n]!, track.z[((i % track.n) + track.n) % track.n]!));
      r.lineWidth = width;
      r.strokeStyle = colour;
      r.stroke();
    };
    line(0, track.n + 4, 9, 'rgba(0,0,0,0.55)');
    line(0, track.n + 4, 5, 'rgba(236,240,234,0.92)');
    line(-6, 6, 9, '#3ddc84');
    this.map = make();
    this.map.className = 'rl-map';
    this.g = this.map.getContext('2d')!;
    this.el.append(this.map);
    document.body.append(this.el);
    document.body.classList.add('racing');
  }

  private xy(x: number, z: number): [number, number] {
    return [this.fit.x + x * this.fit.k, this.fit.z + z * this.fit.k];
  }

  private set(k: string, text: string): void {
    if (this.shown.get(k) === text) return;
    this.shown.set(k, text);
    this.parts.get(k)!.textContent = text;
  }

  private show(k: string, on: boolean): void {
    if (this.shown.get(`:${k}`) === String(on)) return;
    this.shown.set(`:${k}`, String(on));
    this.parts.get(k)!.classList.toggle('on', on);
  }

  update(dt: number, i: HudInfo, dots: MapDot[]): void {
    this.set('place', String(i.place));
    this.set('nth', nth(i.place));
    this.set('of', `/ ${i.of}`);
    this.set('lap', `${i.lap} / ${i.laps}`);
    this.set('time', clock(i.time));
    this.set('last', clock(i.last));
    this.set('best', clock(i.best));
    this.set('kmh', String(Math.round(i.kmh)));
    this.set('who', i.rival ? i.rival.name : '');
    this.set('gap', i.rival ? `${i.rival.gap >= 0 ? '+' : '−'}${Math.abs(i.rival.gap).toFixed(1)}` : '');
    if (i.rival) this.parts.get('gap')!.classList.toggle('behind', i.rival.gap < 0);
    if (this.bigFor > 0 && (this.bigFor -= dt) <= 0) this.show('big', false);
    if (this.noteFor > 0 && (this.noteFor -= dt) <= 0) this.show('note', false);
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.map.width, this.map.height);
    g.drawImage(this.road, 0, 0);
    g.scale(this.dpr, this.dpr);
    for (const you of [false, true]) {
      for (const d of dots) {
        if (d.you !== you) continue;
        const [x, y] = this.xy(d.x, d.z);
        g.beginPath();
        g.arc(x, y, you ? 6 : 5, 0, 7);
        g.fillStyle = d.colour;
        g.fill();
        g.lineWidth = you ? 2.5 : 1.5;
        g.strokeStyle = you ? '#ffffff' : 'rgba(0,0,0,0.8)';
        g.stroke();
      }
    }
  }

  /** The countdown's numbers and GO, large in the middle. */
  big(text: string, sec: number): void {
    this.set('big', text);
    const e = this.parts.get('big')!;
    e.classList.remove('on');
    void e.offsetWidth; // (start its animation again)
    this.shown.set(':big', 'true');
    e.classList.add('on');
    this.bigFor = sec;
  }

  note(text: string, sec: number): void {
    this.set('note', text);
    this.show('note', true);
    this.noteFor = sec;
  }

  wrongWay(on: boolean): void {
    if (on) this.set('wrongsub', padText('A / R: BACK TO THE LAST CHECKPOINT'));
    this.show('wrong', on);
  }

  /** The controls, while you wait on the grid. */
  help(text: string | null): void {
    if (text) this.set('help', padText(text));
    this.show('help', !!text);
  }

  /** The finish: everyone's place and times (called again as more come home). */
  result(title: string, won: boolean, rows: ResultRow[], foot: string, key: (e: KeyboardEvent) => void): void {
    if (!this.results) {
      this.results = document.createElement('div');
      this.results.className = 'wh-results rl-results';
      this.onKey = key;
      addEventListener('keydown', key, true);
      document.body.append(this.results);
      this.el.classList.add('over');
    }
    const row = (r: ResultRow) => `<div class="rl-row${r.you ? ' you' : ''}"><b>${r.place}</b><i style="background:${r.colour}"></i><span>${r.name}</span><em>${r.best}</em><strong>${r.time}</strong></div>`;
    const html = `<div class="wh-card"><div class="wh-tag">RACE TO LIVE</div><h1 class="${won ? 'won' : 'lost'}">${title}</h1>
      <div class="rl-row head"><b></b><i></i><span>DRIVER</span><em>BEST LAP</em><strong>TIME</strong></div>${rows.map(row).join('')}
      <div class="wh-go">${padText(foot)}</div></div>`;
    if (this.shown.get('#') === html) return;
    this.shown.set('#', html);
    this.results.innerHTML = html;
  }

  clearResult(): void {
    if (this.onKey) removeEventListener('keydown', this.onKey, true);
    this.onKey = null;
    this.results?.remove();
    this.results = null;
    this.shown.delete('#');
    this.el.classList.remove('over');
  }

  dispose(): void {
    this.clearResult();
    this.el.remove();
    document.body.classList.remove('racing');
  }
}
