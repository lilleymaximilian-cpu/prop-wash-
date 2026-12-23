import { onPadKind, padText } from '../input/padStyle';
import { WEAPONS, WEAPON_IDS, type WeaponId } from '../strike/loadout';

/** How long the list stays up after a switch (s). */
const SHOW_SEC = 2.2;

/**
 * The gun list that pops up on the right when you switch guns on foot: every
 * gun with the number key that picks it, the one now in your hands lit up.
 * It fades out a couple of seconds after the last switch.
 */
export class WeaponBar {
  private readonly el = document.createElement('div');
  private readonly rows = new Map<WeaponId | 'katana', HTMLDivElement>();
  private until = 0;

  constructor(parent: HTMLElement) {
    this.el.className = 'weapon-bar';
    ([...WEAPON_IDS, 'katana'] as const).forEach((id, i) => {
      const row = document.createElement('div');
      row.className = 'weapon-bar-row';
      const key = document.createElement('span');
      key.className = 'weapon-bar-key';
      key.textContent = String(i + 1);
      row.append(key, id === 'katana' ? 'KATANA' : WEAPONS[id].short);
      this.rows.set(id, row);
      this.el.appendChild(row);
    });
    const hint = document.createElement('div');
    hint.className = 'weapon-bar-hint';
    onPadKind(() => (hint.textContent = padText('RB · 1–8 · WHEEL')));
    this.el.appendChild(hint);
    parent.appendChild(this.el);
  }

  /** Show the list with `gun` lit up. */
  show(gun: WeaponId | 'katana'): void {
    for (const [id, row] of this.rows) row.classList.toggle('on', id === gun);
    this.until = performance.now() / 1000 + SHOW_SEC;
    this.el.classList.add('shown');
  }

  /** Per frame: fade out once its time is up, or straight away when `hidden`. */
  update(hidden: boolean): void {
    if (hidden) this.until = 0;
    if (performance.now() / 1000 >= this.until) this.el.classList.remove('shown');
  }
}
