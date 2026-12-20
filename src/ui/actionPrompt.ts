import { boundKey, keyLabel } from '../input/keyBinds';

/**
 * The "PRESS [F] TO GET IN THE CAR" prompt in the lower middle of the screen
 * when you're close enough to use something. Shows the keyboard key (as
 * rebound) or the controller button, whichever you're using.
 */
export class ActionPrompt {
  private readonly el = document.createElement('div');
  private shown = '';

  constructor() {
    this.el.className = 'act-prompt';
    this.el.style.display = 'none';
    document.body.append(this.el);
  }

  /** `action` e.g. 'GET IN THE CAR' ('' hides it); `pad` true when playing on a controller. */
  set(action: string, pad: boolean, keyCode = 'KeyF', button = 'D-PAD ↑'): void {
    const key = pad ? button : keyLabel(boundKey(keyCode));
    const html = action ? `PRESS <kbd>${key}</kbd> TO ${action}` : '';
    if (html === this.shown) return;
    this.shown = html;
    this.el.innerHTML = html;
    this.el.style.display = html ? '' : 'none';
    if (html) {
      this.el.classList.remove('act-in');
      void this.el.offsetWidth;
      this.el.classList.add('act-in');
    }
  }
}
