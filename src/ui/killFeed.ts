/**
 * The kill feed: a short list at the top right under the mini map, newest at
 * the top. Each line reads killer ▸ victim with the weapon, distance and a
 * headshot mark; your own kills are highlighted, and ones against you are red.
 */
export type FeedTone = 'mine' | 'against' | 'other';

const MAX_LINES = 5;
const LIFE_MS = 6000;

export class KillFeed {
  private readonly root = document.createElement('div');

  constructor() {
    this.root.className = 'kill-feed';
    document.body.append(this.root);
  }

  /** e.g. push('YOU', 'RIFLEMAN', 'AR-15 · 34 M', true, 'mine'). */
  push(killer: string, victim: string, detail = '', head = false, tone: FeedTone = 'other'): void {
    const line = document.createElement('div');
    line.className = `kf-line kf-${tone}`;
    const k = document.createElement('b');
    k.textContent = killer;
    const arrow = document.createElement('span');
    arrow.className = 'kf-arrow';
    arrow.textContent = head ? '◎' : '▸';
    if (head) arrow.title = 'Headshot';
    const v = document.createElement('b');
    v.textContent = victim;
    line.append(k, arrow, v);
    if (detail) {
      const d = document.createElement('small');
      d.textContent = detail;
      line.append(d);
    }
    this.root.prepend(line);
    while (this.root.childElementCount > MAX_LINES) this.root.lastElementChild?.remove();
    setTimeout(() => line.classList.add('kf-out'), LIFE_MS);
    setTimeout(() => line.remove(), LIFE_MS + 600);
  }

  clear(): void {
    this.root.replaceChildren();
  }

  set visible(on: boolean) {
    this.root.style.display = on ? '' : 'none';
  }
}
