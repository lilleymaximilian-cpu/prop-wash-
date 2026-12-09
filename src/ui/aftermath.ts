import type { StrikeResult } from '../strike/strikeWorld';

/**
 * Overlay for the aftermath camera: letterbox bars, a strike report and the
 * skip prompt. The view itself is the 3D scene from a camera near the blast.
 */
export class AftermathOverlay {
  private readonly el: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'aftermath';
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  show(r: StrikeResult, bomb: string): void {
    const lines: string[] = [];
    if (r.kills) lines.push(`${r.kills} × HOSTILE KIA`);
    const counts = new Map<string, number>();
    for (const v of r.vehicles) counts.set(v, (counts.get(v) ?? 0) + 1);
    for (const [name, n] of counts) lines.push(`${n > 1 ? `${n} × ` : ''}${name} DESTROYED`);
    this.el.innerHTML = `
      <div class="am-bar am-top"></div>
      <div class="am-bar am-bottom"></div>
      <div class="am-tag"><span class="am-dot">●</span> AFTERMATH</div>
      <div class="am-report">
        <div class="am-title">STRIKE CONFIRMED</div>
        <div class="am-bomb">${bomb.toUpperCase()}</div>
        ${lines.map((l) => `<div>${l}</div>`).join('')}
      </div>
      <div class="am-skip">A / B — SKIP</div>`;
    this.el.hidden = false;
  }

  hide(): void {
    this.el.hidden = true;
  }
}
