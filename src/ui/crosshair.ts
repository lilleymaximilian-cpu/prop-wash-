/*
 * On-foot rifle crosshair: four ticks that open up with the spread (moving,
 * firing from the hip) and close in as you steady, a dot in the middle, and a
 * hit marker that flashes white on a hit and red on a kill. Hidden when you're
 * looking down the holographic sight in first person (the sight has its own
 * reticle) and while sprinting.
 */

const css = `
.xh { position: fixed; left: 50%; top: 50%; width: 0; height: 0; pointer-events: none; z-index: 6; display: none; }
.xh i { position: absolute; background: rgba(235,255,235,0.92); box-shadow: 0 0 2px rgba(0,0,0,0.9); }
.xh .d { width: 2px; height: 2px; left: -1px; top: -1px; }
.xh .h { width: 9px; height: 2px; top: -1px; }
.xh .v { width: 2px; height: 9px; left: -1px; }
.xh .m { width: 12px; height: 2px; left: -6px; top: -1px; opacity: 0; background: #fff; }
.xh.kill .m { background: #ff3030; }
`;

export class Crosshair {
  private readonly el = document.createElement('div');
  private readonly ticks: HTMLElement[] = [];
  private readonly marks: HTMLElement[] = [];
  private hitFor = 0;

  constructor() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    this.el.className = 'xh';
    const dot = document.createElement('i');
    dot.className = 'd';
    this.el.appendChild(dot);
    for (const c of ['h', 'h', 'v', 'v']) {
      const t = document.createElement('i');
      t.className = c;
      this.ticks.push(t);
      this.el.appendChild(t);
    }
    for (const a of [45, -45, 135, -135]) {
      const m = document.createElement('i');
      m.className = 'm';
      m.style.transform = `rotate(${a}deg) translateX(11px)`;
      this.marks.push(m);
      this.el.appendChild(m);
    }
    document.body.appendChild(this.el);
  }

  /** A round of yours hit someone (`kill`: and it killed them). */
  hit(kill: boolean): void {
    this.hitFor = kill ? 0.45 : 0.2;
    this.el.classList.toggle('kill', kill);
  }

  /**
   * `show`: drawn at all; `gap`: half the spread across the screen (px),
   * `dot`: the centre dot only (aimed in third person).
   */
  update(dt: number, show: boolean, gap: number, dotOnly: boolean): void {
    this.el.style.display = show || this.hitFor > 0 ? 'block' : 'none';
    this.hitFor = Math.max(0, this.hitFor - dt);
    for (const m of this.marks) m.style.opacity = this.hitFor > 0 ? String(Math.min(1, this.hitFor * 8)) : '0';
    const g = Math.max(4, gap) + 2;
    const [l, r, u, d] = this.ticks as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    l.style.left = `${-g - 9}px`;
    r.style.left = `${g}px`;
    u.style.top = `${-g - 9}px`;
    d.style.top = `${g}px`;
    for (const t of this.ticks) t.style.display = show && !dotOnly ? 'block' : 'none';
  }
}

const scopeCss = `
.scope { position: fixed; inset: 0; pointer-events: none; z-index: 5; display: none;
  background: radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 0, rgba(0,0,0,0) 40vmin, rgba(0,0,0,0.55) 41.5vmin, #000 43vmin); }
.scope svg { position: absolute; left: 50%; top: 50%; width: 86vmin; height: 86vmin; transform: translate(-50%, -50%); }
`;

/**
 * Looking through a magnifying scope (3× or 8×), fully aimed in first
 * person: the round eyepiece with black all round it and the scope's
 * reticle. (The holographic, red-dot and iron sights are seen on the rifle.)
 */
export class ScopeView {
  private readonly el = document.createElement('div');
  private shown: string | null = null;

  constructor() {
    const style = document.createElement('style');
    style.textContent = scopeCss;
    document.head.appendChild(style);
    this.el.className = 'scope';
    document.body.appendChild(this.el);
  }

  /** `optic`: which scope (null: none); `ads`: how far it's up to the eye. */
  update(optic: string | null, ads: number, colour = '#ff2a2a', _glow = 'rgba(255,60,60,0.35)'): void {
    const on = optic !== null && ads > 0.92;
    this.el.style.display = on ? 'block' : 'none';
    if (!on || `${optic}|${colour}` === this.shown) return;
    this.shown = `${optic}|${colour}`;
    // Drawn in a 200 × 200 box centred on 100, 100.
    // Strokes are set in screen pixels (non-scaling), so every line is drawn crisp at
    // whole-pixel widths whatever the window size, instead of a soft scaled smear.
    const ns = 'vector-effect="non-scaling-stroke"';
    this.el.innerHTML =
      optic === 'sniper'
        ? `<svg viewBox="0 0 200 200" shape-rendering="crispEdges">
            <g stroke="#000" fill="none" ${ns}>
              <line x1="0" y1="100" x2="74" y2="100" stroke-width="5" ${ns}/><line x1="126" y1="100" x2="200" y2="100" stroke-width="5" ${ns}/>
              <line x1="100" y1="126" x2="100" y2="200" stroke-width="5" ${ns}/><line x1="100" y1="0" x2="100" y2="74" stroke-width="3" ${ns}/>
              <line x1="74" y1="100" x2="126" y2="100" stroke-width="1" ${ns}/><line x1="100" y1="74" x2="100" y2="126" stroke-width="1" ${ns}/>
            </g>
            <g stroke="#000" stroke-width="1" ${ns}>${[-24, -18, -12, -6, 6, 12, 18, 24].map((d) => `<line x1="${100 + d}" y1="98.6" x2="${100 + d}" y2="101.4" ${ns}/><line x1="98.6" y1="${100 + d}" x2="101.4" y2="${100 + d}" ${ns}/>`).join('')}</g>
            <g shape-rendering="geometricPrecision"><circle cx="100" cy="100" r="0.75" fill="${colour}" stroke="#000" stroke-width="1" ${ns}/></g>
          </svg>`
        : `<svg viewBox="0 0 200 200" shape-rendering="crispEdges">
            <g stroke="#000" stroke-width="1.5" ${ns}><line x1="20" y1="100" x2="88" y2="100" ${ns}/><line x1="112" y1="100" x2="180" y2="100" ${ns}/><line x1="100" y1="104" x2="100" y2="180" ${ns}/></g>
            <g stroke="#000" stroke-width="1" ${ns}>${[8, 16, 24, 32].map((d) => `<line x1="${100 - 4 + d / 12}" y1="${104 + d}" x2="${100 + 4 - d / 12}" y2="${104 + d}" ${ns}/>`).join('')}</g>
            <g shape-rendering="geometricPrecision">
              <path d="M 92.5 110 L 100 100 L 107.5 110" fill="none" stroke="#000" stroke-width="5" stroke-linejoin="miter" ${ns}/>
              <path d="M 92.5 110 L 100 100 L 107.5 110" fill="none" stroke="${colour}" stroke-width="3" stroke-linejoin="miter" ${ns}/>
            </g>
          </svg>`;
  }
}

const lockCss = `
.lockbox { position: fixed; left: 0; top: 0; pointer-events: none; z-index: 6; display: none; border: 2px solid rgba(255,200,60,0.9); box-shadow: 0 0 3px rgba(0,0,0,0.8); transform: translate(-50%, -50%); }
.lockbox span { position: absolute; left: 50%; top: 100%; transform: translateX(-50%); margin-top: 4px; font: 700 11px/1 monospace; letter-spacing: 2px; color: rgba(255,200,60,0.95); text-shadow: 0 0 3px #000; white-space: nowrap; }
.lockbox.locked { border-color: #ff3b30; border-width: 3px; }
.lockbox.locked span { color: #ff3b30; }
.lockring { position: fixed; left: 50%; top: 50%; width: 120px; height: 120px; margin: -60px 0 0 -60px; border: 1px dashed rgba(255,200,60,0.5); border-radius: 50%; pointer-events: none; z-index: 6; display: none; }
`;

/**
 * The homing launcher's seeker: a ring showing how far off the middle it
 * looks for targets, and a box over what it's tracking that shrinks onto it
 * as the lock builds, then turns red once it's locked.
 */
export class LockBox {
  private readonly box = document.createElement('div');
  private readonly ring = document.createElement('div');
  private readonly label = document.createElement('span');

  constructor() {
    const style = document.createElement('style');
    style.textContent = lockCss;
    document.head.appendChild(style);
    this.box.className = 'lockbox';
    this.box.appendChild(this.label);
    this.ring.className = 'lockring';
    document.body.append(this.box, this.ring);
  }

  /** Hide it all (`ring`: still show the search ring). */
  hide(ring = false): void {
    this.box.style.display = 'none';
    this.ring.style.display = ring ? 'block' : 'none';
  }

  /** Tracking something at screen point (x, y) px; `k` 0..1 is how far the lock has built. */
  show(x: number, y: number, k: number, ringPx: number): void {
    const locked = k >= 1;
    const size = locked ? 46 : 110 - 60 * k;
    this.ring.style.display = 'block';
    this.ring.style.width = this.ring.style.height = `${ringPx * 2}px`;
    this.ring.style.margin = `${-ringPx}px 0 0 ${-ringPx}px`;
    const b = this.box.style;
    b.display = 'block';
    b.left = `${x}px`;
    b.top = `${y}px`;
    b.width = b.height = `${size}px`;
    this.box.classList.toggle('locked', locked);
    this.label.textContent = locked ? 'LOCKED' : 'LOCKING';
  }

  /** A plain marker at (x, y) px with `text` under it; `on`: the sights are on it. */
  mark(x: number, y: number, on: boolean, text: string): void {
    this.ring.style.display = 'none';
    const b = this.box.style;
    b.display = 'block';
    b.left = `${x}px`;
    b.top = `${y}px`;
    b.width = b.height = '40px';
    this.box.classList.toggle('locked', on);
    this.label.textContent = text;
  }

  /** Size the search ring with nothing in it. */
  searching(ringPx: number): void {
    this.box.style.display = 'none';
    this.ring.style.display = 'block';
    this.ring.style.width = this.ring.style.height = `${ringPx * 2}px`;
    this.ring.style.margin = `${-ringPx}px 0 0 ${-ringPx}px`;
  }
}
