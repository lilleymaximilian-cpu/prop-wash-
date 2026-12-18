/** How long the "connect controller" hint stays up (ms). */
const PAD_HINT_MS = 8000;

/** Banner shown until a controller is detected, plus a warning for non-standard mappings. */
export class ConnectPrompt {
  private readonly el: HTMLDivElement;
  private shown = '';
  /** When the "connect controller" hint first showed (ms); it steps aside after a few seconds so it never covers the round and score banners. */
  private padHintAt = 0;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'connect-prompt';
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  /**
   * `soundBlocked`: the browser hasn't let sound start yet. It needs a click or
   * key press on the page; controller buttons don't count.
   */
  update(pad: Gamepad | null, soundBlocked: boolean): void {
    let text = '';
    // No sound beats everything else: it's easy to miss and easy to fix.
    if (soundBlocked) text = 'Sound is off: click anywhere on the page (or press a key) to turn it on. Controller buttons don’t count.';
    else if (!pad) {
      const now = performance.now();
      if (!this.padHintAt) this.padHintAt = now;
      if (now - this.padHintAt < PAD_HINT_MS) text = 'Press any button to connect controller';
    }
    else if (pad.mapping !== 'standard')
      text = `Controller "${pad.id}" has no standard mapping; buttons may be wrong. Try another USB port or browser restart.`;
    if (text === this.shown) return;
    this.shown = text;
    this.el.textContent = text;
    this.el.hidden = text === '';
  }
}
