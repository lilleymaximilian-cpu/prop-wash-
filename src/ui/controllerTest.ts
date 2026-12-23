import { onPadKind, padKey, padText } from '../input/padStyle';
import { PadAxis, PadButton } from '../input/gamepad';
import { ACTIONS, ACTION_KEY, type Action, type ControlState } from '../input/controls';
import { saveSettings, settings, THROTTLE_SOURCE_LABELS, THROTTLE_SOURCES, type ThrottleSource } from '../settings';

const BUTTON_LABELS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D↑', 'D↓', 'D←', 'D→', 'Guide'];
const PS_LABELS = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D↑', 'D↓', 'D←', 'D→', 'PS', 'Touchpad'];

const ACTION_LABELS: Record<Action, string> = {
  arm: 'Arm (B)',
  reset: 'Reset (A)',
  camera: 'Camera (Y)',
  angleMode: 'Angle mode (X)',
  menu: 'Menu (Start)',
  tester: 'This screen (T)',
  map: 'Map (View / M)',
  vehicle: 'Car in/out (D↑)',
  onFoot: 'On foot (D→)',
  nightVision: 'Night vision (D↓)',
  dayNight: 'Day / night (D←)',
};

const STICK_SIZE = 150;

/** Live view of every stick, trigger and button, plus the input settings. */
export class ControllerTest {
  readonly root: HTMLDivElement;
  private readonly q: <T extends HTMLElement>(sel: string) => T;
  private readonly buttonEls: HTMLDivElement[] = [];

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'ct';
    this.root.hidden = true;
    this.root.innerHTML = `
      <h1>Controller test <span class="ct-close">T to close</span></h1>
      <div class="ct-status"></div>
      <div class="ct-row">
        ${stickHtml('left', 'Left stick')}
        <div class="ct-triggers">
          ${triggerHtml('lt', 'LT')}
          ${triggerHtml('rt', 'RT')}
        </div>
        ${stickHtml('right', 'Right stick')}
      </div>
      <div class="ct-buttons"></div>
      <h2>Flight inputs <span class="ct-device"></span></h2>
      <div class="ct-flight">
        ${barHtml('throttle', 'Throttle', false)}
        ${barHtml('yaw', 'Yaw', true)}
        ${barHtml('pitch', 'Pitch', true)}
        ${barHtml('roll', 'Roll', true)}
      </div>
      <div class="ct-actions">
        ${ACTIONS.map((a) => `<div class="chip" data-action="${a}"><span></span> <kbd>${keyName(ACTION_KEY[a])}</kbd></div>`).join('')}
      </div>
      <h2>Settings</h2>
      <div class="ct-settings">
        <label>Left deadzone <input type="range" min="0" max="0.3" step="0.01" data-set="deadzoneLeft"><span data-val="deadzoneLeft"></span></label>
        <label>Right deadzone <input type="range" min="0" max="0.3" step="0.01" data-set="deadzoneRight"><span data-val="deadzoneRight"></span></label>
        <div class="ct-inverts">Invert
          <label><input type="checkbox" data-invert="lx"> LX</label>
          <label><input type="checkbox" data-invert="ly"> LY</label>
          <label><input type="checkbox" data-invert="rx"> RX</label>
          <label><input type="checkbox" data-invert="ry"> RY</label>
        </div>
        <label>Throttle source
          <select data-set="throttleSource">
            ${THROTTLE_SOURCES.map((t) => `<option value="${t}">${THROTTLE_SOURCE_LABELS[t]}</option>`).join('')}
          </select>
        </label>
      </div>
      <p class="ct-help">Keyboard: W/S throttle · A/D yaw · arrows pitch/roll · Space arm · R reset · C camera · E angle · T this screen · Esc menu</p>
    `;
    parent.appendChild(this.root);
    this.q = <T extends HTMLElement>(sel: string) => {
      const el = this.root.querySelector<T>(sel);
      if (!el) throw new Error(`ControllerTest: missing ${sel}`);
      return el;
    };

    const btnWrap = this.q<HTMLDivElement>('.ct-buttons');
    for (const label of PS_LABELS) {
      const b = document.createElement('div');
      b.className = 'btn';
      b.textContent = label;
      btnWrap.appendChild(b);
      this.buttonEls.push(b);
    }
    this.bindSettings();
    onPadKind((kind) => {
      const names = kind === 'ps' ? PS_LABELS : BUTTON_LABELS;
      this.buttonEls.forEach((el, i) => {
        el.textContent = names[i] ?? '';
        el.style.display = names[i] ? '' : 'none';
      });
      for (const a of ACTIONS) this.q(`.chip[data-action="${a}"] span`).textContent = padText(ACTION_LABELS[a]);
      for (const id of ['lt', 'rt']) this.q(`[data-trigger="${id}"] .label`).textContent = padKey(id.toUpperCase());
    });
  }

  private bindSettings(): void {
    const inp = settings.input;
    for (const key of ['deadzoneLeft', 'deadzoneRight'] as const) {
      const range = this.q<HTMLInputElement>(`input[data-set="${key}"]`);
      const label = this.q<HTMLSpanElement>(`span[data-val="${key}"]`);
      const show = () => (label.textContent = inp[key].toFixed(2));
      range.value = String(inp[key]);
      show();
      range.addEventListener('input', () => {
        inp[key] = Number(range.value);
        show();
        saveSettings();
      });
    }
    for (const axis of ['lx', 'ly', 'rx', 'ry'] as const) {
      const box = this.q<HTMLInputElement>(`input[data-invert="${axis}"]`);
      box.checked = inp.invert[axis];
      box.addEventListener('change', () => {
        inp.invert[axis] = box.checked;
        saveSettings();
      });
    }
    const sel = this.q<HTMLSelectElement>('select[data-set="throttleSource"]');
    sel.value = inp.throttleSource;
    this.syncThrottleSelect = () => (sel.value = inp.throttleSource);
    sel.addEventListener('change', () => {
      inp.throttleSource = sel.value as ThrottleSource;
      saveSettings();
    });
  }

  /** Refresh the dropdown when the setting is changed from the pause menu. */
  private syncThrottleSelect: () => void = () => undefined;

  get visible(): boolean {
    return !this.root.hidden;
  }

  toggle(): void {
    this.root.hidden = !this.root.hidden;
    if (!this.root.hidden) this.syncThrottleSelect();
  }

  update(s: ControlState): void {
    if (this.root.hidden) return;
    const pad = s.pad;
    const axis = (i: number) => pad?.axes[i] ?? 0;

    this.q('.ct-status').textContent = pad
      ? `${pad.id} · mapping: ${pad.mapping || 'none'} · ${pad.axes.length} axes · ${pad.buttons.length} buttons`
      : 'No controller connected (keyboard active)';
    this.q('.ct-device').textContent = `· driven by ${s.device}`;

    // Raw dot: exactly what the browser reports (screen-space, +y down).
    // Processed dot: after deadzone + invert (+y up, so flip back for the screen).
    this.updateStick('left', axis(PadAxis.LX), axis(PadAxis.LY), s.left.x, s.left.y, settings.input.deadzoneLeft);
    this.updateStick('right', axis(PadAxis.RX), axis(PadAxis.RY), s.right.x, s.right.y, settings.input.deadzoneRight);

    this.updateTrigger('lt', pad?.buttons[PadButton.LT]?.value ?? 0);
    this.updateTrigger('rt', pad?.buttons[PadButton.RT]?.value ?? 0);

    this.buttonEls.forEach((el, i) => {
      const b = pad?.buttons[i];
      el.classList.toggle('missing', !b);
      el.classList.toggle('on', b?.pressed ?? false);
      el.style.setProperty('--v', String(b?.value ?? 0));
    });

    this.updateBar('throttle', s.throttle, false);
    this.updateBar('yaw', s.yaw, true);
    this.updateBar('pitch', s.pitch, true);
    this.updateBar('roll', s.roll, true);

    for (const a of ACTIONS) {
      this.q(`.chip[data-action="${a}"]`).classList.toggle('on', s.held[a]);
    }
  }

  private updateStick(id: string, rawX: number, rawY: number, x: number, y: number, dz: number): void {
    const half = STICK_SIZE / 2;
    this.q(`[data-stick="${id}"] .raw`).style.transform = `translate(${rawX * half}px, ${rawY * half}px)`;
    this.q(`[data-stick="${id}"] .out`).style.transform = `translate(${x * half}px, ${-y * half}px)`;
    const ring = this.q(`[data-stick="${id}"] .dz`);
    ring.style.width = ring.style.height = `${dz * STICK_SIZE}px`;
    this.q(`[data-stick="${id}"] .vals`).textContent =
      `raw ${fmt(rawX)} ${fmt(-rawY)}  out ${fmt(x)} ${fmt(y)}`;
  }

  private updateTrigger(id: string, v: number): void {
    this.q(`[data-trigger="${id}"] .fill`).style.height = `${v * 100}%`;
    this.q(`[data-trigger="${id}"] .vals`).textContent = v.toFixed(2);
  }

  private updateBar(id: string, v: number, centred: boolean): void {
    const fill = this.q(`[data-bar="${id}"] .fill`);
    if (centred) {
      fill.style.left = `${50 + Math.min(0, v) * 50}%`;
      fill.style.width = `${Math.abs(v) * 50}%`;
    } else {
      fill.style.left = '0';
      fill.style.width = `${v * 100}%`;
    }
    this.q(`[data-bar="${id}"] .vals`).textContent = centred ? fmt(v) : `${Math.round(v * 100)}%`;
  }
}

const fmt = (v: number) => (v >= 0 ? '+' : '') + v.toFixed(2);
const keyName = (code: string) => code.replace(/^Key/, '');

const stickHtml = (id: string, label: string) => `
  <div class="stick" data-stick="${id}">
    <div class="pad" style="width:${STICK_SIZE}px;height:${STICK_SIZE}px">
      <div class="dz"></div><div class="raw"></div><div class="out"></div>
    </div>
    <div class="label">${label}</div>
    <div class="vals"></div>
  </div>`;

const triggerHtml = (id: string, label: string) => `
  <div class="trigger" data-trigger="${id}">
    <div class="track"><div class="fill"></div></div>
    <div class="label">${label}</div>
    <div class="vals"></div>
  </div>`;

const barHtml = (id: string, label: string, centred: boolean) => `
  <div class="bar ${centred ? 'centred' : ''}" data-bar="${id}">
    <span class="label">${label}</span>
    <div class="track"><div class="fill"></div></div>
    <span class="vals"></span>
  </div>`;
