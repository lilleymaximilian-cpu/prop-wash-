import { money, type Heist, type HeistResult } from '../heist/heist';
import { HEIST } from '../heist/config';
import { connectedPads } from '../input/padStyle';

/** The heist's own readout, top middle: what to do, the clock, the drill and your bag; and the ring that fills as you hold the button. */
export class HeistHud {
  private readonly el = document.createElement('div');
  private readonly ring = document.createElement('div');
  private shown = '';

  constructor() {
    this.el.className = 'hs-hud';
    this.ring.className = 'hs-ring';
    this.el.hidden = this.ring.hidden = true;
    document.body.append(this.el, this.ring);
  }

  update(heist: Heist, hidden: boolean): void {
    const b = hidden ? null : heist.board;
    const key = b ? `${b.goal}|${b.clock}|${b.note}|${b.hot}|${b.drill === null ? '' : Math.floor(b.drill * 100)}|${b.jammed}|${b.kg}|${b.value}` : '';
    if (key !== this.shown) {
      this.shown = key;
      this.el.hidden = !b;
      if (b) {
        const drill = b.drill === null ? '' : `<div class="hs-bar${b.jammed ? ' jam' : ''}"><span>${b.jammed ? 'DRILL JAMMED' : 'DRILL'}</span><i><u style="width:${Math.floor(b.drill * 100)}%"></u></i><b>${Math.floor(b.drill * 100)}%</b></div>`;
        const bag = b.kg ? `<div class="hs-bar bag"><span>BAG</span><i><u style="width:${Math.round((100 * b.kg) / HEIST.bag.max)}%"></u></i><b>${money(b.value)}</b></div>` : '';
        this.el.innerHTML = `${b.note ? `<div class="hs-note${b.hot ? ' hot' : ''}">${b.note}${b.clock ? `<b>${b.clock}</b>` : ''}</div>` : ''}<div class="hs-goal">${b.goal}</div>${drill}${bag}`;
      }
    }
    const h = hidden ? null : heist.held;
    this.ring.hidden = h === null;
    if (h !== null) this.ring.style.background = `conic-gradient(var(--accent) ${h * 360}deg, rgba(255,255,255,0.16) 0)`;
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
           ${r.fines ? row('Bystanders killed', `−${money(r.fines)}`) : ''}
           ${extra}
           ${row('Your cut', money(r.pay))}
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
