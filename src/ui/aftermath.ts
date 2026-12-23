import { padKey } from '../input/padStyle';
import type { StrikeResult } from '../strike/strikeWorld';

/** DOUBLE KILL, TRIPLE KILL...: targets (soldiers, VIPs, the special target) killed by one bomb, or '' for fewer than two. */
export function multiKillName(r: StrikeResult): string {
  const n = r.hostiles + r.vips + r.specials.length;
  if (n < 2) return '';
  return n === 2 ? 'DOUBLE KILL' : n === 3 ? 'TRIPLE KILL' : n === 4 ? 'QUAD KILL' : `MULTI KILL ×${n}`;
}

/**
 * Overlay for the aftermath camera: letterbox bars, a multi-kill banner, the
 * strike report and the skip prompt. The view itself is the 3D scene from a
 * camera near the blast.
 */
export class AftermathOverlay {
  private readonly el: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'aftermath';
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  /**
   * `onFoot`: the card's title for a special target taken down on foot (knocked out or shot). The same kill card and
   * report, but no letterbox or skip prompt: you're still walking about.
   */
  show(r: StrikeResult, bomb: string, onFoot = ''): void {
    const punch = onFoot !== '';
    const lines: string[] = [];
    if (r.hostiles) lines.push(`${r.hostiles} × HOSTILE KIA`);
    const charvas = r.charvas ?? 0;
    if (charvas) lines.push(`<span class="am-vip">${charvas} × CHARVA ELIMINATED</span>`);
    if (r.vips - charvas) lines.push(`<span class="am-vip">${r.vips - charvas} × VIP ELIMINATED</span>`);
    for (const name of r.specials) lines.push(`<span class="am-vip">${name} ELIMINATED</span>`);
    if (r.dogs) lines.push(`<span class="am-civ">${r.dogs > 1 ? `${r.dogs} × ` : ''}DOG KIA</span>`);
    const counts = new Map<string, number>();
    for (const v of r.vehicles) counts.set(v, (counts.get(v) ?? 0) + 1);
    for (const [name, n] of counts) lines.push(`${n > 1 ? `${n} × ` : ''}${name} DESTROYED`);
    if (r.blimp === 'hit') lines.push('BLIMP HIT — LOSING GAS');
    if (r.civilians) lines.push(`<span class="am-civ">${r.civilians} × CIVILIAN ${r.civilians > 1 ? 'CASUALTIES' : 'CASUALTY'}</span>`);
    if (r.points) lines.push(`<span class="am-points">+${r.points} PTS</span>`);
    const multi = multiKillName(r);
    this.el.innerHTML = `
      ${punch ? '' : '<div class="am-bar am-top"></div><div class="am-bar am-bottom"></div>'}
      ${punch ? '' : '<div class="am-tag"><span class="am-dot">●</span> AFTERMATH</div>'}
      ${r.specials.length ? `<div class="am-special">${r.specials.join('<br>')}<br>ELIMINATED XD</div>` : ''}
      ${r.blimp === 'destroyed' && !r.specials.length ? '<div class="am-special am-blimp">BLIMP DESTROYED</div>' : ''}
      ${multi ? `<div class="am-multi${r.specials.length ? ' am-multi-low' : ''}">${multi}</div>` : ''}
      <div class="am-report">
        <div class="am-title">${punch ? onFoot : 'STRIKE CONFIRMED'}</div>
        <div class="am-bomb">${bomb.toUpperCase()}</div>
        ${lines.map((l) => `<div>${l}</div>`).join('')}
      </div>
      ${punch ? '' : `<div class="am-skip">${padKey('A')} / ${padKey('B')} — SKIP</div>`}`;
    this.el.hidden = false;
  }

  hide(): void {
    this.el.hidden = true;
  }
}
