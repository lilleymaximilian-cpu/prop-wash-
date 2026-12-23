import { onPadKind, padKey, padText } from '../input/padStyle';
import type { NavKey } from '../input/menuNav';
import { MenuScene } from './menuScene';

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
  | { kind: 'info'; label: string; text: () => string }
  /** A heading between groups of rows (pause menu). */
  | { kind: 'section'; label: string };

export interface MenuPage {
  title: string;
  items: MenuItem[];
  /**
   * 'hangar': menu on the left over the drone preview (see ui/hangar.ts).
   * 'dossier': menu on the left, the selected target's file on the right (see ui/dossier.ts).
   * 'briefing': menu on the left, a mission briefing on the right (see ui/briefing.ts).
   * 'title': the main menu after loading, over a fly-over of the map.
   */
  layout?: 'hangar' | 'dossier' | 'briefing' | 'title' | 'pause';
  /** Back and close don't shut the menu from this page (the title menu: choose Play). */
  locked?: boolean;
  /** Title menu: the tab names along the top, which one this page is, and how to build another. */
  tabs?: readonly string[];
  tab?: number;
  toTab?: (i: number) => MenuPage;
  /** Title menu, Play tab: the items are shown as picture cards down the left, over the rain scene (ui/menuScene.ts). */
  cards?: MenuCard[];
  /** Title tabs without cards: pictures that slowly drift and cross-fade behind the list. */
  backdrop?: readonly string[];
  /** Title menu, Play tab: the loadout bar, the squad box and the intel strip. */
  panels?: TitlePanels;
}

/** A mode card on the title menu. */
export interface MenuCard {
  /** Picture at the end of the card. */
  image: string;
  blurb: string;
  /** Small badges over the name: [text, 'green' | 'purple' | undefined]. */
  badges: [string, string?][];
  /** A record shown on the selected card, e.g. BEST LAP 0:41.2 ('' for none). */
  best?: () => string;
  /** The button on the selected card, e.g. DEPLOY. */
  go: string;
  /** Purple instead of green when selected (Zombies). */
  purple?: boolean;
}

export interface TitlePanels {
  /** The loadout bar: [label, value] pairs. */
  kit: () => [string, string][];
  /** The squad box and the chip in the top corner. */
  squad: () => string;
  /** The intel strip. */
  ticker: () => string;
}

const SLIDER_CELLS = 16;

/**
 * Controller-navigable menu: a stack of pages. Up/down moves, left/right changes
 * sliders, confirm activates, back pops a page (or closes at the top), close shuts it.
 */
export class Menu {
  private readonly scene: MenuScene;
  private readonly el: HTMLDivElement;
  private stack: { page: MenuPage; index: number }[] = [];
  /** What's on screen now (so an unchanged page isn't rebuilt). */
  private html = '';
  /** Goes up every time the page on screen changes. */
  version = 0;

  constructor(parent: HTMLElement) {
    this.scene = new MenuScene(parent);
    this.el = document.createElement('div');
    this.el.className = 'menu';
    this.el.hidden = true;
    parent.appendChild(this.el);
    onPadKind(() => {
      this.html = '';
      if (this.isOpen) this.render();
    });
    this.el.addEventListener('mousemove', (e) => this.pointer(e, false));
    this.el.addEventListener('click', (e) => this.pointer(e, true));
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

  /** The Play tab's own picture fills the screen: the world behind it needn't be drawn. */
  get covers(): boolean {
    return this.scene.shown;
  }

  close(): void {
    this.stack = [];
    this.scene.show(false);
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

    // The title menu's tabs: LB / RB (Q / E) from its top level.
    const root = this.stack.length === 1 ? top.page : null;
    if (root?.tabs && root.toTab && (nav.tabPrev || nav.tabNext)) {
      const n = root.tabs.length;
      const t = ((root.tab ?? 0) + (nav.tabNext ? 1 : -1) + n) % n;
      const page = root.toTab(t);
      this.stack[0] = { page, index: firstSelectable(page, 0, 1) };
      return this.render();
    }

    const items = top.page.items;
    const cards = top.page.cards !== undefined;
    if (cards) {
      // The modes, one above the other (left / right work too).
      const n = items.length;
      if (nav.up || nav.left) top.index = (top.index - 1 + n) % n;
      if (nav.down || nav.right) top.index = (top.index + 1) % n;
    } else {
      if (nav.up) top.index = firstSelectable(top.page, top.index - 1, -1);
      if (nav.down) top.index = firstSelectable(top.page, top.index + 1, 1);
    }

    const item = items[top.index];
    if (!cards && item?.kind === 'slider' && (nav.left || nav.right)) {
      const v = item.get() + (nav.right ? item.step : -item.step);
      item.set(roundTo(Math.min(item.max, Math.max(item.min, v)), item.step));
    }
    if (!cards && item?.kind === 'choice' && (nav.left || nav.right)) {
      const n = item.options.length;
      item.set((item.get() + (nav.right ? 1 : -1) + n) % n);
    }
    if (nav.confirm && item) this.activate(item);
    if (this.isOpen) this.render();
  }

  private activate(item: MenuItem): void {
    if (item.kind === 'action') item.run();
    else if (item.kind === 'page') {
      const page = item.page();
      this.stack.push({ page, index: firstSelectable(page, 0, 1) });
    } else if (item.kind === 'choice') {
      item.set((item.get() + 1) % item.options.length);
    }
  }

  /** The mouse: pointing at a row, card or tab highlights it; clicking chooses it. */
  private pointer(e: MouseEvent, click: boolean): void {
    const top = this.stack[this.stack.length - 1];
    if (!top) return;
    const target = e.target as HTMLElement | null;
    const tab = target?.closest<HTMLElement>('[data-tab]');
    if (tab && click && this.stack.length === 1 && top.page.toTab) {
      const page = top.page.toTab(Number(tab.dataset.tab));
      this.stack[0] = { page, index: firstSelectable(page, 0, 1) };
      return this.render();
    }
    const hit = target?.closest<HTMLElement>('[data-i]');
    if (!hit) return;
    const i = Number(hit.dataset.i);
    const item = top.page.items[i];
    if (!item || item.kind === 'info' || item.kind === 'section') return;
    top.index = i;
    if (click) this.activate(item);
    if (this.isOpen) this.render();
  }

  private render(): void {
    const top = this.stack[this.stack.length - 1];
    if (!top) return;
    const rows = top.page.items.map((item, i) => {
      const sel = i === top.index ? ' sel' : '';
      switch (item.kind) {
        case 'section':
          return `<div class="pm-sect">${item.label}</div>`;
        case 'info':
          return `<div class="row info"><span>${item.label}</span><span>${item.text()}</span></div>`;
        case 'slider': {
          const frac = (item.get() - item.min) / (item.max - item.min);
          const filled = Math.round(frac * SLIDER_CELLS);
          const bar = '█'.repeat(filled) + '·'.repeat(SLIDER_CELLS - filled);
          return `<div class="row${sel}" data-i="${i}"><span>${item.label}</span><span>‹ ${bar} › ${item.format(item.get())}</span></div>`;
        }
        case 'choice':
          return `<div class="row${sel}" data-i="${i}"><span>${item.label}</span><span>‹ ${item.options[item.get()] ?? ''} ›</span></div>`;
        case 'page':
          return `<div class="row${sel}" data-i="${i}"><span>${item.label}</span><span>›</span></div>`;
        case 'action':
          return `<div class="row${sel}" data-i="${i}"><span>${item.label}</span><span></span></div>`;
      }
    });
    this.el.classList.toggle('hangar', top.page.layout === 'hangar');
    this.el.classList.toggle('dossier', top.page.layout === 'dossier' || top.page.layout === 'briefing');
    this.el.classList.toggle('title', top.page.layout === 'title');
    const current = top.page.items[top.index];
    const h = current && current.kind !== 'info' && current.kind !== 'section' ? current.hint : undefined;
    const hint = typeof h === 'function' ? h() : (h ?? '');
    if (top.page.layout === 'title' && top.page.tabs) {
      this.show(titleHtml(top.page, top.index, rows, hint));
      return;
    }
    const own = top.page.layout === 'hangar' || top.page.layout === 'dossier' || top.page.layout === 'briefing';
    this.el.classList.toggle('pause', !own && (top.page.layout === 'pause' || this.stack[0]?.page.layout === 'pause'));
    if (top.page.layout === 'pause' && top.page.tabs) {
      const tabs = top.page.tabs.map((t, i) => `<span class="pm-tab${i === (top.page.tab ?? 0) ? ' on' : ''}" data-tab="${i}">${t}</span>`).join('');
      const cur = top.page.items[top.index];
      this.show(`<div class="pm-head"><div class="pm-title">${top.page.title}<small>SHIFTERS</small></div>
          <div class="pm-tabs"><kbd>Q</kbd>${tabs}<kbd>E</kbd></div></div>
        <div class="pm-body"><div class="pm-list">${rows.join('')}</div>
          <div class="pm-info"><div class="pm-info-t">${cur && cur.kind !== 'section' ? cur.label : ''}</div><div class="pm-info-x">${hint}</div></div></div>
        <div class="pm-keys">Q / E or LB / RB: tab · ↑ ↓ move · ‹ › adjust · Enter / A select · Esc / B back</div>`);
      return;
    }
    const html = `
      <div class="menu-panel">
        <div class="menu-title">${top.page.title}</div>
        ${rows.join('')}
        <div class="menu-hint">${hint}</div>
        <div class="menu-keys">${top.page.layout === 'title' ? 'D-pad / stick: move · A select' : 'D-pad / stick: move · ‹ › adjust · A select · B back · Start close'}</div>
      </div>`;
    this.show(html);
  }

  /** Only touch the page when something changed: rebuilding it every frame makes the browser redo the layout 60 times a second for nothing. */
  private show(html: string): void {
    this.scene.show(this.page?.cards !== undefined);
    if (html !== this.html) {
      this.html = html;
      this.el.innerHTML = padText(html);
      this.version++;
    }
  }
}

/** Index of the nearest selectable (non-info) item from `from` in direction `dir`, wrapping. */
function firstSelectable(page: MenuPage, from: number, dir: 1 | -1): number {
  const n = page.items.length;
  for (let k = 0; k < n; k++) {
    const i = (((from + k * dir) % n) + n) % n;
    const kind = page.items[i]?.kind;
    if (kind !== 'info' && kind !== 'section') return i;
  }
  return 0;
}

/** Snap to the step grid so repeated ± presses don't accumulate float error. */
function roundTo(v: number, step: number): number {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  return Number((Math.round(v / step) * step).toFixed(decimals));
}

/**
 * The title menu: logo and tabs along the top; on Play, the modes down the
 * left with the loadout bar, squad box and intel strip under them; on the other tabs, a list.
 */
function titleHtml(page: MenuPage, index: number, rows: string[], hint: string): string {
  const tabs = page.tabs ?? [];
  const p = page.panels;
  const tabBar = `<div class="tt-bar">
      <div class="tt-logo"><b>SHIFTERS</b><i>FPV SIMULATOR</i></div>
      <span class="tt-kb">LB</span>
      ${tabs.map((t, i) => `<span class="tt-tab${i === (page.tab ?? 0) ? ' on' : ''}" data-tab="${i}">${t}</span>`).join('')}
      <span class="tt-kb">RB</span>
      ${p ? `<div class="tt-chip"><span class="tt-dot"></span>${p.squad()}</div>` : ''}
    </div>`;
  const foot = (keys: string) => `<div class="tt-foot">${keys}<span class="tt-ready">SYSTEM READY ▮ LINK SECURE ▮ 34N</span></div>`;
  const key = (k: string, what: string) => `<span><span class="tt-kb">${k}</span>${what}</span>`;
  const cards = page.cards;
  if (!cards) {
    const shots = page.backdrop ?? [];
    const show = shots.length
      ? `<div class="tt-show" style="--n:${shots.length}">${shots
          .map((src, i) => `<div class="tt-slide" style="background-image:url('${src}');--i:${i}"></div>`)
          .join('')}</div>`
      : '';
    return `${show}${tabBar}
      <div class="tt-list">
        <div class="tt-list-title">${tabs[page.tab ?? 0] ?? ''}</div>
        ${rows.join('')}
        <div class="menu-hint">${hint}</div>
      </div>
      ${foot(key(padKey('A'), 'Select') + key('▲ ▼', 'Move') + key('‹ ›', 'Adjust') + key('LB RB', 'Tabs'))}`;
  }
  const cardHtml = cards.map((c, i) => {
    const item = page.items[i];
    const best = c.best?.() ?? '';
    return `<div class="tt-card${i === index ? ' sel' : ''}${c.purple ? ' purple' : ''}" data-i="${i}">
      <div class="tt-img" style="background-image:url('${c.image}')"></div>
      <div class="tt-txt">
        <div class="tt-badges">${c.badges.map(([t, k]) => `<span class="${k ?? ''}">${t}</span>`).join('')}</div>
        <div class="tt-name">${item?.label ?? ''}</div>
        <div class="tt-blurb">${c.blurb}</div>
        ${best ? `<div class="tt-best">${best}</div>` : ''}
        <div class="tt-go">${padKey('A')} · ${c.go}</div>
      </div>
    </div>`;
  });
  const kit = p ? p.kit().map(([k, v]) => `<div><em>${k}</em><span>${v}</span></div>`).join('') : '';
  return `<div class="tt-shade"></div>
    ${tabBar}
    <div class="tt-head"><b>SELECT MODE</b><span>${cards.length} MODES · SOLO OR CO-OP</span></div>
    <div class="tt-cards">${cardHtml.join('')}</div>
    ${p ? `<div class="tt-ops">
      <div class="tt-panel tt-kit">${kit}<div class="tt-edit">RB · LOADOUT</div></div>
      <div class="tt-panel tt-squad"><div><em>SQUAD</em><span>${p.squad()}</span></div><div class="tt-edit">MULTIPLAYER TAB</div></div>
    </div>
    <div class="tt-ticker"><b>INTEL</b><div class="tt-scroll"><span>${p.ticker()}</span></div></div>` : ''}
    ${foot(key(padKey('A'), 'Select') + key('▲ ▼', 'Mode') + key('LB RB', 'Tabs'))}`;
}
