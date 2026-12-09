import type { NavKey } from '../input/menuNav';

/** One row of a menu page. `hint` is shown under the list while the row is selected. */
export type MenuItem =
  | { kind: 'action'; label: string; hint?: string; run: () => void }
  | { kind: 'page'; label: string; hint?: string; page: () => MenuPage }
  | {
      kind: 'slider';
      label: string;
      hint?: string;
      get: () => number;
      set: (v: number) => void;
      min: number;
      max: number;
      step: number;
      format: (v: number) => string;
    }
  /** Pick one of several options with left/right. */
  | { kind: 'choice'; label: string; hint?: string; options: readonly string[]; get: () => number; set: (i: number) => void }
  /** Read-only line, skipped by the cursor. */
  | { kind: 'info'; label: string; text: () => string };

export interface MenuPage {
  title: string;
  items: MenuItem[];
}

const SLIDER_CELLS = 16;

/**
 * Controller-navigable menu: a stack of pages. Up/down moves, left/right changes
 * sliders, confirm activates, back pops a page (or closes at the top), close shuts it.
 */
export class Menu {
  private readonly el: HTMLDivElement;
  private stack: { page: MenuPage; index: number }[] = [];

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'menu';
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  get isOpen(): boolean {
    return this.stack.length > 0;
  }

  open(root: MenuPage): void {
    this.stack = [{ page: root, index: firstSelectable(root, 0, 1) }];
    this.el.hidden = false;
    this.render();
  }

  close(): void {
    this.stack = [];
    this.el.hidden = true;
  }

  /** Feed one frame of navigation input. */
  handle(nav: Record<NavKey, boolean>): void {
    const top = this.stack[this.stack.length - 1];
    if (!top) return;
    if (nav.close) return this.close();
    if (nav.back) {
      this.stack.pop();
      if (!this.isOpen) return this.close();
      return this.render();
    }

    const items = top.page.items;
    if (nav.up) top.index = firstSelectable(top.page, top.index - 1, -1);
    if (nav.down) top.index = firstSelectable(top.page, top.index + 1, 1);

    const item = items[top.index];
    if (item?.kind === 'slider' && (nav.left || nav.right)) {
      const v = item.get() + (nav.right ? item.step : -item.step);
      item.set(roundTo(Math.min(item.max, Math.max(item.min, v)), item.step));
    }
    if (item?.kind === 'choice' && (nav.left || nav.right)) {
      const n = item.options.length;
      item.set((item.get() + (nav.right ? 1 : -1) + n) % n);
    }
    if (nav.confirm && item) {
      if (item.kind === 'action') item.run();
      else if (item.kind === 'page') {
        const page = item.page();
        this.stack.push({ page, index: firstSelectable(page, 0, 1) });
      }
    }
    if (this.isOpen) this.render();
  }

  private render(): void {
    const top = this.stack[this.stack.length - 1];
    if (!top) return;
    const rows = top.page.items.map((item, i) => {
      const sel = i === top.index ? ' sel' : '';
      switch (item.kind) {
        case 'info':
          return `<div class="row info"><span>${item.label}</span><span>${item.text()}</span></div>`;
        case 'slider': {
          const frac = (item.get() - item.min) / (item.max - item.min);
          const filled = Math.round(frac * SLIDER_CELLS);
          const bar = '█'.repeat(filled) + '·'.repeat(SLIDER_CELLS - filled);
          return `<div class="row${sel}"><span>${item.label}</span><span>‹ ${bar} › ${item.format(item.get())}</span></div>`;
        }
        case 'choice':
          return `<div class="row${sel}"><span>${item.label}</span><span>‹ ${item.options[item.get()] ?? ''} ›</span></div>`;
        case 'page':
          return `<div class="row${sel}"><span>${item.label}</span><span>›</span></div>`;
        case 'action':
          return `<div class="row${sel}"><span>${item.label}</span><span></span></div>`;
      }
    });
    const current = top.page.items[top.index];
    const hint = current && current.kind !== 'info' ? (current.hint ?? '') : '';
    this.el.innerHTML = `
      <div class="menu-panel">
        <div class="menu-title">${top.page.title}</div>
        ${rows.join('')}
        <div class="menu-hint">${hint}</div>
        <div class="menu-keys">D-pad / stick: move · ‹ › adjust · A select · B back · Start close</div>
      </div>`;
  }
}

/** Index of the nearest selectable (non-info) item from `from` in direction `dir`, wrapping. */
function firstSelectable(page: MenuPage, from: number, dir: 1 | -1): number {
  const n = page.items.length;
  for (let k = 0; k < n; k++) {
    const i = (((from + k * dir) % n) + n) % n;
    if (page.items[i]?.kind !== 'info') return i;
  }
  return 0;
}

/** Snap to the step grid so repeated ± presses don't accumulate float error. */
function roundTo(v: number, step: number): number {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  return Number((Math.round(v / step) * step).toFixed(decimals));
}
