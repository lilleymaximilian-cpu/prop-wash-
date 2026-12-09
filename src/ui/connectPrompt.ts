/** Banner shown until a controller is detected, plus a warning for non-standard mappings. */
export class ConnectPrompt {
  private readonly el: HTMLDivElement;
  private shown = '';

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
    if (!pad) text = 'Press any button to connect controller';
    else if (pad.mapping !== 'standard')
      text = `Controller "${pad.id}" has no standard mapping; buttons may be wrong. Try another USB port or browser restart.`;
    else if (soundBlocked) text = 'Click anywhere on the page to turn on sound';
    if (text === this.shown) return;
    this.shown = text;
    this.el.textContent = text;
    this.el.hidden = text === '';
  }
}
