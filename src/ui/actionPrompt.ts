import { boundKey, keyLabel } from '../input/keyBinds';

/**
 * The "[F] Enter car" prompt in the lower middle of the screen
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
    const key = pad ? (button === 'D-PAD ↑' ? '↑' : button) : keyLabel(boundKey(keyCode));
    const html = action ? `<kbd>${key}</kbd>${short(action)}` : '';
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

/** 'GET IN THE CAR' → 'Enter car', 'TAKE THE TANK' → 'Take tank': short, in sentence case. */
function short(action: string): string {
  const a = action.toUpperCase();
  const t =
    a === 'GET IN THE CAR' ? 'Enter car'
    : a === 'FLY THE HELICOPTER' ? 'Fly helicopter'
    : a.includes('DOOR GUN') ? 'Door gun'
    : a.includes('GUNNER SEAT') ? 'Gunner seat'
    : a === 'DRIVE THE BUS' ? 'Drive bus'
    : a.startsWith('TAKE THE ') ? `Take ${a.slice(9).toLowerCase()}`
    : a.charAt(0) + a.slice(1).toLowerCase();
  return t.replace(/\bp(\d)/g, 'P$1');
}
