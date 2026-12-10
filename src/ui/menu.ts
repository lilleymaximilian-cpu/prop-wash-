import type { NavKey } from '../input/menuNav';

/** Help text shown under the list while a row is selected; a function for text that changes. */
type Hint = string | (() => string);

/** One row of a menu page. */
export type MenuItem =
  | { kind: 'action'; label: string; hint?: Hint; run: () => void }
  | { kind: 'page'; label: string; hint?: Hint; page: () => MenuPage }
  | {
      kind: 'slider';
      label: string;
      hint?: Hint;
      get: () => number;
      set: (v: number) => void;
      min: number;
      max: number;
      step: number;
      format: (v: number) => string;
    }
  /** Pick one of several options with left/right. */
  | {
      kind: 'choice';
      label: string;
      hint?: Hint;
      options: readonly string[];
      get: () => number;
      set: (i: number) => void;
      /** Which part of a page it belongs to, e.g. the Hangar's 'car' rows (decides the preview). */
      group?: string;
    }
  /** Read-only line, skipped by the cursor. */
  | { kind: 'info'; label: string; text: () => string };

export interface MenuPage {
  title: string;
  items: MenuItem[];
  /**
   * 'hangar': menu on the left over the drone preview (see ui/hangar.ts).
   * 'dossier': menu on the left, the selected target's file on the right (see ui/dossier.ts).
   * 'briefing': menu on the left, a mission briefing on the right (see ui/briefing.ts).
   * 'title': the main menu after loading, over a fly-over of the map.
   */
  layout?: 'hangar' | 'dossier' | 'briefing' | 'title';
  /** Back and close don't shut the menu from this page (the title menu: choose Play). */
  locked?: boolean;
}

const SLIDER_CELLS = 16;

/**
 * Controller-navigable menu: a stack of pages. Up/down moves, left/right changes
 * sliders, confirm activates, back pops a page (or closes at the top), close shuts it.
 */
export class Menu {
  private readonly el: HTMLDivElement;
  private stack: { page: MenuPage; index: number }[] = [];
  /** What's on screen now (so an unchanged page isn't rebuilt). */
  private html = '';
  /** Goes up every time the page on screen changes. */
  version = 0;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'menu';
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  get isOpen(): boolean {
    return this.stack.length > 0;
  }

  /** Index of the highlighted item on the current page. */
  get selected(): number {
    return this.stack[this.stack.length - 1]?.index ?? 0;
  }

  /** The first page opened (the pause menu, or the title menu), or null when closed. */
  get root(): MenuPage | null {
    return this.stack[0]?.page ?? null;
  }

  /** The page currently shown, or null when closed. */
  get page(): MenuPage | null {
    return this.stack[this.stack.length - 1]?.page ?? null;
  }

  open(root: MenuPage): void {
    this.stack = [{ page: root, index: firstSelectable(root, 0, 1) }];
    this.el.hidden = false;
    this.render();
  }

  close(): void {
    this.stack = [];
    this.html = '';
    this.el.hidden = true;
  }

  /** Feed one frame of navigation input. */
  handle(nav: Record<NavKey, boolean>): void {
    const top = this.stack[this.stack.length - 1];
    if (!top) return;
    const locked = this.stack.length === 1 && top.page.locked === true;
    if (nav.close && !locked) return this.close();
    if (nav.back && !locked) {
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
    this.el.classList.toggle('hangar', top.page.layout === 'hangar');
    this.el.classList.toggle('dossier', top.page.layout === 'dossier' || top.page.layout === 'briefing');
    this.el.classList.toggle('title', top.page.layout === 'title');
    const current = top.page.items[top.index];
    const h = current && current.kind !== 'info' ? current.hint : undefined;
    const hint = typeof h === 'function' ? h() : (h ?? '');
    const html = `
      <div class="menu-panel">
        <div class="menu-title">${top.page.title}</div>
        ${rows.join('')}
        <div class="menu-hint">${hint}</div>
        <div class="menu-keys">${top.page.layout === 'title' ? 'D-pad / stick: move · A select' : 'D-pad / stick: move · ‹ › adjust · A select · B back · Start close'}</div>
      </div>`;
    // Only touch the page when something changed: rebuilding it every frame
    // makes the browser redo the layout 60 times a second for nothing.
    if (html !== this.html) {
      this.html = html;
      this.el.innerHTML = html;
      this.version++;
    }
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
