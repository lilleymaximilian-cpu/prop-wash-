import { Vector3, type PerspectiveCamera } from 'three';

const v = new Vector3();

/**
 * A small arrow near the edge of the screen pointing at something you can't
 * see (the drone hunting you, or the car you're hunting), with how far away
 * it is. It hides while the thing is on screen.
 */
export class Pointer {
  private readonly el: HTMLDivElement;
  private readonly arrow: HTMLDivElement;
  private readonly label: HTMLDivElement;
  private lastText = '';

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'pointer';
    this.arrow = document.createElement('div');
    this.arrow.className = 'pointer-arrow';
    this.label = document.createElement('div');
    this.label.className = 'pointer-label';
    this.el.append(this.arrow, this.label);
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  /** Point at `target` (or hide, for null) as seen from `camera`; `name` labels it, e.g. "DRONE". */
  update(camera: PerspectiveCamera, target: Vector3 | null, name: string): void {
    if (!target) {
      this.el.hidden = true;
      return;
    }
    v.copy(target).applyMatrix4(camera.matrixWorldInverse);
    const behind = v.z > 0;
    v.copy(target).project(camera);
    let x = v.x;
    let y = v.y;
    if (!behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.88) {
      this.el.hidden = true;
      return;
    }
    // Behind you: the projection comes out mirrored, so flip it (and push it to the edge).
    if (behind) {
      x = -x;
      y = -y;
      if (Math.abs(x) < 1e-3 && Math.abs(y) < 1e-3) y = -1;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const angle = Math.atan2(x * w, y * h);
    // On an ellipse round the middle of the screen, inside the OSD corners.
    const px = w / 2 + Math.sin(angle) * w * 0.36;
    const py = h / 2 - Math.cos(angle) * h * 0.34;
    this.el.hidden = false;
    this.el.style.transform = `translate(${px.toFixed(0)}px, ${py.toFixed(0)}px)`;
    this.arrow.style.transform = `translate(-50%, -50%) rotate(${angle.toFixed(3)}rad)`;
    const text = `${name} ${Math.round(camera.position.distanceTo(target))} M`;
    if (text !== this.lastText) {
      this.lastText = text;
      this.label.textContent = text;
    }
  }

  hide(): void {
    this.el.hidden = true;
  }
}
