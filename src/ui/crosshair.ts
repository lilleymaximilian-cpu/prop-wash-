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
