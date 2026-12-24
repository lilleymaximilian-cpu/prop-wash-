import { money, type Heist, type HeistResult } from '../heist/heist';
import { HEIST } from '../heist/config';
import { connectedPads } from '../input/padStyle';

const SVG = 'http://www.w3.org/2000/svg';
/** A point on a circle round (0, 0), degrees clockwise from the top. */
const pt = (deg: number, r: number): string => `${(Math.sin((deg * Math.PI) / 180) * r).toFixed(2)} ${(-Math.cos((deg * Math.PI) / 180) * r).toFixed(2)}`;
const arc = (from: number, to: number, r: number): string => `M${pt(from, r)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${pt(to, r)}`;

/**
 * The heist's own readout, top middle: what to do, the clock, the drill and
 * your bag; the ring that fills as you hold the button; the arrows for who's
 * noticing you; and the vault's keypad while you're cracking it.
 */
export class HeistHud {
  private readonly el = document.createElement('div');
  private readonly ring = document.createElement('div');
  private shown = '';
  private readonly eyes: SVGSVGElement;
  private readonly arrows: SVGPathElement[] = [];
  private readonly pad = document.createElement('div');
  private padShown = '';

  constructor() {
    this.el.className = 'hs-hud';
    this.ring.className = 'hs-ring';
    this.el.hidden = this.ring.hidden = true;
    this.eyes = document.createElementNS(SVG, 'svg');
    this.eyes.setAttribute('class', 'hs-eyes');
    this.eyes.setAttribute('viewBox', '-200 -200 400 400');
    for (let i = 0; i < 5; i++) {
      const p = document.createElementNS(SVG, 'path');
      this.eyes.append(p);
      this.arrows.push(p);
    }
    this.pad.className = 'hs-pad';
    this.pad.hidden = true;
    document.body.append(this.el, this.ring, this.eyes, this.pad);
  }

  update(heist: Heist, hidden: boolean): void {
    const b = hidden ? null : heist.board;
    const key = b ? `${b.goal}|${b.tip}|${b.clock}|${b.note}|${b.hot}|${b.drill === null ? '' : Math.floor(b.drill * 100)}|${b.jammed}|${b.kg}|${b.value}|${b.team.map((t) => t.text).join()}` : '';
    if (key !== this.shown) {
      this.shown = key;
      this.el.hidden = !b;
      if (b) {
        const drill = b.drill === null ? '' : `<div class="hs-bar${b.jammed ? ' jam' : ''}"><span>${b.jammed ? 'DRILL JAMMED' : 'DRILL'}</span><i><u style="width:${Math.floor(b.drill * 100)}%"></u></i><b>${Math.floor(b.drill * 100)}%</b></div>`;
        const bag = b.kg ? `<div class="hs-bar bag"><span>BAG</span><i><u style="width:${Math.round((100 * b.kg) / HEIST.bag.max)}%"></u></i><b>${money(b.value)}</b></div>` : '';
        const team = b.team.length ? `<div class="hs-team">${b.team.map((t) => `<span class="${t.bad ? 'bad' : ''}"><b>${t.name}</b>${t.text}</span>`).join('')}</div>` : '';
        this.el.innerHTML = `${b.note ? `<div class="hs-note${b.hot ? ' hot' : ''}">${b.note}${b.clock ? `<b>${b.clock}</b>` : ''}</div>` : ''}<div class="hs-goal">${b.goal}</div>${b.tip ? `<div class="hs-tip">${b.tip}</div>` : ''}${drill}${bag}${team}`;
      }
    }
    const h = hidden ? null : heist.held;
    this.ring.hidden = h === null;
    if (h !== null) this.ring.style.background = `conic-gradient(var(--accent) ${h * 360}deg, rgba(255,255,255,0.16) 0)`;
    this.look(heist, hidden);
    this.keypad(heist, hidden);
  }

  /** A crescent on the side they're on: longer and redder the surer they are. */
  private look(heist: Heist, hidden: boolean): void {
    const n = hidden ? [] : heist.notices;
    this.arrows.forEach((p, i) => {
      const e = n[i];
      p.style.display = e ? '' : 'none';
      if (!e) return;
      const deg = (e.angle * 180) / Math.PI;
      const half = 7 + 17 * e.sure;
      p.setAttribute('d', arc(deg - half, deg + half, 172));
      p.style.stroke = e.sure >= 1 ? '#ff3b2e' : e.sure > 0.35 ? '#ffb02e' : '#ffffff';
      p.style.strokeWidth = String(4 + 7 * e.sure);
      p.style.opacity = String(0.4 + 0.6 * Math.min(1, e.sure * 1.4));
    });
  }

  private keypad(heist: Heist, hidden: boolean): void {
    const k = hidden ? null : heist.hack;
    this.pad.hidden = !k;
    if (!k) {
      this.padShown = '';
      return;
    }
    const key = `${k.done}|${k.slips}|${k.green}`;
    if (key !== this.padShown) {
      this.padShown = key;
      const { green, slips } = HEIST.quiet.hack;
      const digits = k.code.map((c, i) => `<b class="${i < k.done ? 'got' : i === k.done ? 'now' : ''}">${i < k.done ? c : i === k.done ? '?' : '·'}</b>`).join('');
      let ticks = '';
      for (let a = 0; a < 360; a += 10) ticks += `<path d="M${pt(a, a % 30 ? 83 : 79)}L${pt(a, 88)}"/>`;
      this.pad.innerHTML = `<svg viewBox="-110 -110 220 220">
        <circle r="96" class="rim"/><g class="ticks">${ticks}</g>
        <path class="green" d="${arc(k.green - green / 2, k.green + green / 2, 96)}"/>
        <path class="needle" d="M0 -52L0 -105"/></svg>
        <div class="hs-digits">${digits}</div>
        <div class="hs-slips">${Array.from({ length: slips }, (_, i) => `<i class="${i < k.slips ? 'bad' : ''}"></i>`).join('')}</div>`;
    }
    this.pad.querySelector('.needle')!.setAttribute('transform', `rotate(${k.needle.toFixed(1)})`);
  }
}

/** How it went, and what it paid. */
export function showHeistResults(r: HeistResult, balance: number): void {
  const el = document.createElement('div');
  el.className = 'wh-results';
  const row = (k: string, v: string) => `<div class="wh-row"><span>${k}</span><b>${v}</b></div>`;
  const time = `${Math.floor(r.seconds / 60)}:${String(Math.floor(r.seconds % 60)).padStart(2, '0')}`;
  const extra = r.pay && r.difficulty === HEIST.difficulty.hard.label ? row('Hard', `×${HEIST.difficulty.hard.pay}`) : '';
  el.innerHTML = `
    <div class="wh-card">
      <div class="wh-tag">VALE &amp; THORNE · ${r.difficulty.toUpperCase()}</div>
      <h1 class="${r.won ? 'won' : 'lost'}">${r.won ? r.why : 'HEIST FAILED'}</h1>
      ${r.won
        ? `${row('Loot', `${money(r.loot)} <small>(${r.lots} ${r.lots === 1 ? 'load' : 'loads'})</small>`)}
           ${r.fast ? row('Quick work', `+${money(r.fast)}`) : ''}
           ${r.unharmed ? row('Nobody hurt', `+${money(r.unharmed)}`) : ''}
           ${r.unseen ? row('Never noticed', `+${money(r.unseen)}`) : ''}
           ${r.fines ? row('Bystanders killed', `−${money(r.fines)}`) : ''}
           ${extra}
           ${r.crew.map(([n, v]) => row(`P${n}’s cut`, money(v))).join('')}
           ${row('Your cut', money(r.cut))}
           ${row('In your pocket', money(balance))}`
        : row('What went wrong', r.why.charAt(0) + r.why.slice(1).toLowerCase())}
      ${row('Time', time)}
      <div class="wh-go">PRESS ANY BUTTON TO CONTINUE</div>
    </div>`;
  document.body.appendChild(el);
  const opened = performance.now();
  let closed = false;
  const close = () => {
    if (closed || performance.now() - opened < 1200) return;
    closed = true;
    removeEventListener('keydown', close);
    removeEventListener('pointerdown', close);
    el.remove();
  };
  addEventListener('keydown', close);
  addEventListener('pointerdown', close);
  const poll = () => {
    if (closed) return;
    if (connectedPads().some((pad) => pad.buttons.some((b) => b.pressed))) close();
    requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
}
