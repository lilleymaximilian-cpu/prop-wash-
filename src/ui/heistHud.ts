import { Vector3, type PerspectiveCamera } from 'three';
import { money, STEPS, type Heist, type HeistResult } from '../heist/heist';
import { HEIST } from '../heist/config';
import { connectedPads } from '../input/padStyle';

const SVG = 'http://www.w3.org/2000/svg';
const v = new Vector3();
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
  private readonly edges: SVGPathElement[] = [];
  private readonly pad = document.createElement('div');
  private padShown = '';
  /** How far down the screen the panel reaches (px). */
  private below = 0;
  private readonly marks: { el: HTMLElement; name: HTMLElement; far: HTMLElement; text: string; off: boolean | null }[] = [];

  constructor() {
    this.el.className = 'hs-hud';
    this.ring.className = 'hs-ring';
    this.el.hidden = this.ring.hidden = true;
    this.eyes = document.createElementNS(SVG, 'svg');
    this.eyes.setAttribute('class', 'hs-eyes');
    this.eyes.setAttribute('viewBox', '-200 -200 400 400');
    for (let i = 0; i < 5; i++) {
      // Each with a dark edge, so it shows against marble.
      const under = document.createElementNS(SVG, 'path');
      under.setAttribute('class', 'under');
      const p = document.createElementNS(SVG, 'path');
      this.eyes.append(under, p);
      this.arrows.push(p);
      this.edges.push(under);
    }
    this.pad.className = 'hs-pad';
    this.pad.hidden = true;
    document.body.append(this.el, this.ring, this.eyes, this.pad);
    for (let i = 0; i < 6; i++) {
      const el = document.createElement('div');
      el.className = 'hs-mark';
      el.hidden = true;
      el.innerHTML = '<i></i><b></b><span></span>';
      document.body.append(el);
      this.marks.push({ el, name: el.children[1] as HTMLElement, far: el.children[2] as HTMLElement, text: '', off: null });
    }
  }

  update(heist: Heist, hidden: boolean, camera: PerspectiveCamera): void {
    const b = hidden ? null : heist.board;
    const key = b ? `${b.step}|${b.goal}|${b.tip}|${b.clock}|${b.note}|${b.hot}|${b.drill === null ? '' : Math.floor(b.drill * 100)}|${b.jammed}|${b.kg}|${b.value}|${b.team.map((t) => t.text).join()}` : '';
    if (key !== this.shown) {
      this.shown = key;
      this.el.hidden = !b;
      if (b) {
        const drill = b.drill === null ? '' : `<div class="hs-bar${b.jammed ? ' jam' : ''}"><span>${b.jammed ? 'DRILL JAMMED' : 'DRILL'}</span><i><u style="width:${Math.floor(b.drill * 100)}%"></u></i><b>${Math.floor(b.drill * 100)}%</b></div>`;
        const bag = b.kg ? `<div class="hs-bar bag"><span>BAG</span><i><u style="width:${Math.round((100 * b.kg) / HEIST.bag.max)}%"></u></i><b>${b.kg}/${HEIST.bag.max} KG</b><b>${money(b.value)}</b></div>` : '';
        const team = b.team.length ? `<div class="hs-team">${b.team.map((t) => `<span class="${t.bad ? 'bad' : ''}"><b>${t.name}</b>${t.text}</span>`).join('')}</div>` : '';
        const steps = `<div class="hs-steps">${STEPS.map((s, i) => `<span class="${i < b.step ? 'done' : i === b.step ? 'now' : ''}">${s}</span>`).join('')}</div>`;
        this.el.innerHTML = `${steps}${b.note ? `<div class="hs-note${b.hot ? ' hot' : ''}">${b.note}${b.clock ? `<b>${b.clock}</b>` : ''}</div>` : ''}<div class="hs-goal">${b.goal}</div>${b.tip ? `<div class="hs-tip">${b.tip}</div>` : ''}${drill}${bag}${team}`;
        this.below = this.el.offsetTop + this.el.offsetHeight;
      }
    }
    const h = hidden ? null : heist.held;
    this.ring.hidden = h === null;
    if (h !== null) this.ring.style.background = `conic-gradient(var(--accent) ${h * 360}deg, rgba(255,255,255,0.16) 0)`;
    this.look(heist, hidden);
    this.keypad(heist, hidden);
    this.point(heist, hidden, camera);
  }

  /** Where to go: a tag over it, or at the edge of the screen (with an arrow) if it's out of view. */
  private point(heist: Heist, hidden: boolean, camera: PerspectiveCamera): void {
    const list = hidden ? [] : heist.marks();
    const w = innerWidth;
    const h = innerHeight;
    const you = heist.standing;
    const taken: [number, number][] = [];
    this.marks.forEach((m, i) => {
      const k = list[i];
      // (Within arm's reach, the prompt for the button takes over.)
      const d = k ? you.distanceTo(k.at) : 0;
      if (!k || (k.kind !== 'alert' && d < 2.3)) {
        m.el.hidden = true;
        return;
      }
      v.copy(k.at).applyMatrix4(camera.matrixWorldInverse);
      const behind = v.z > 0;
      v.applyMatrix4(camera.projectionMatrix);
      let [x, y] = behind ? [-v.x, -v.y] : [v.x, v.y];
      const off = behind || Math.abs(x) > 0.94 || y > 1 || y < -0.8;
      // The places it only might be don't nag from the edges.
      if (off && (k.kind === 'maybe' || (behind && Math.abs(x) < 1e-3))) {
        m.el.hidden = true;
        return;
      }
      // Nor do they pile up on top of anything already marked.
      if (!off) {
        // (Clear of the panel at the top.)
        y = Math.min(y, 1 - (2 * (this.below + 40)) / h);
        const px = x * w * 0.5;
        const py = y * h * 0.5;
        if (k.kind === 'maybe' && taken.some(([a, b]) => Math.abs(a - px) < 125 && Math.abs(b - py) < 48)) {
          m.el.hidden = true;
          return;
        }
        taken.push([px, py]);
      }
      if (off) {
        const angle = Math.atan2(x * w, y * h);
        x = Math.sin(angle) * 0.5;
        y = Math.cos(angle) * 0.42;
        (m.el.children[0] as HTMLElement).style.transform = `rotate(${(angle - Math.PI / 4).toFixed(2)}rad)`;
      } else if (m.off !== off) (m.el.children[0] as HTMLElement).style.transform = '';
      m.off = off;
      const far = k.far ?? d;
      const text = `${k.kind}|${off}|${k.label}|${Math.round(far)}`;
      if (text !== m.text) {
        m.text = text;
        m.el.className = `hs-mark ${k.kind}${off ? ' off' : ''}`;
        m.name.textContent = k.label;
        m.far.textContent = `${Math.round(far)} m`;
      }
      m.el.hidden = false;
      m.el.style.transform = `translate(${((x * 0.5 + 0.5) * w).toFixed(1)}px, ${((0.5 - y * 0.5) * h).toFixed(1)}px)`;
    });
  }

  /** A crescent on the side they're on: longer and redder the surer they are. */
  private look(heist: Heist, hidden: boolean): void {
    const n = hidden ? [] : heist.notices;
    this.arrows.forEach((p, i) => {
      const e = n[i];
      const u = this.edges[i]!;
      p.style.display = u.style.display = e ? '' : 'none';
      if (!e) return;
      const deg = (e.angle * 180) / Math.PI;
      const half = 7 + 17 * e.sure;
      const d = arc(deg - half, deg + half, 172);
      p.setAttribute('d', d);
      u.setAttribute('d', d);
      u.style.strokeWidth = String(8 + 7 * e.sure);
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
