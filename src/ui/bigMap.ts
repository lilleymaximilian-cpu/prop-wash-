import { connectedPads, onPadKind, padText } from '../input/padStyle';
import { TOP_DOWN } from '../world/topDown';

/** The patch of the overhead picture the full map shows: everything that's built on. */
const CX = -20;
const CZ = -55;
const HALF = 330;

export interface BigMapMark {
  x: number;
  z: number;
  kind: 'car' | 'heli' | 'place' | 'zombie' | 'special' | 'objective' | 'team' | 'drop';
  label?: string;
}

/** Closest zoom: this many metres from the middle of the view to its edge. */
const MIN_HALF = 60;

/**
 * Full-screen map (M on the keyboard, the View button on a controller). Click,
 * or move the cursor with the left stick and press A, to drop a waypoint;
 * right-click / X clears it; M, View, B or Escape closes. The waypoint then
 * shows on the mini map, as a beam in the world and as a distance readout.
 */
export class BigMap {
  private readonly el: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly readout: HTMLDivElement;
  private open = false;
  private cursor = { x: 0, z: 0 };
  private you = { x: 0, z: 0, heading: 0 };
  private marks: BigMapMark[] = [];
  private prevPad: boolean[] = [];
  /** The part of the map in view: its middle and half its width, in metres. */
  private view = { x: CX, z: CZ, half: HALF };
  /** The waypoint, or null. */
  waypoint: { x: number; z: number } | null = null;

  constructor(
    parent: HTMLElement,
    private readonly image: HTMLCanvasElement,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'bigmap';
    this.el.hidden = true;
    this.canvas = document.createElement('canvas');
    this.g = this.canvas.getContext('2d')!;
    const help = document.createElement('div');
    help.className = 'bigmap-help';
    onPadKind(() => (help.textContent = padText('LT RT / SCROLL: ZOOM · DRAG: MOVE · A / CLICK: WAYPOINT · X / RIGHT-CLICK: CLEAR · B / M: CLOSE')));
    this.el.append(this.canvas, help);
    parent.append(this.el);
    this.readout = document.createElement('div');
    this.readout.className = 'waypoint-readout';
    this.readout.hidden = true;
    parent.append(this.readout);

    // Drag to move the map; a click without a drag sets the waypoint.
    let drag: { x: number; y: number; moved: boolean } | null = null;
    this.canvas.addEventListener('mousemove', (e) => {
      this.cursor = this.toWorld(e.offsetX, e.offsetY);
      if (drag && (e.buttons & 1)) {
        const dx = e.offsetX - drag.x;
        const dy = e.offsetY - drag.y;
        if (drag.moved || Math.hypot(dx, dy) > 5) {
          drag.moved = true;
          const s = (2 * this.view.half) / this.px;
          this.pan(-dx * s, -dy * s);
          drag.x = e.offsetX;
          drag.y = e.offsetY;
        }
      }
      this.draw();
    });
    this.canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (e.button === 2) {
        this.waypoint = null;
        this.draw();
      } else if (e.button === 0) drag = { x: e.offsetX, y: e.offsetY, moved: false };
    });
    this.canvas.addEventListener('mouseup', (e) => {
      if (e.button === 0 && drag && !drag.moved) this.waypoint = this.toWorld(e.offsetX, e.offsetY);
      drag = null;
      this.draw();
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomAt(this.toWorld(e.offsetX, e.offsetY), Math.exp(e.deltaY * 0.0015));
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      const step = this.view.half * 0.25;
      if (e.key === '+' || e.key === '=') this.zoomAt(null, 0.75);
      else if (e.key === '-' || e.key === '_') this.zoomAt(null, 1 / 0.75);
      else if (e.key === 'ArrowLeft') this.pan(-step, 0);
      else if (e.key === 'ArrowRight') this.pan(step, 0);
      else if (e.key === 'ArrowUp') this.pan(0, -step);
      else if (e.key === 'ArrowDown') this.pan(0, step);
      else return;
      e.preventDefault();
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** While open: new positions for you and everything marked (it's a live map). */
  refresh(you: { x: number; z: number; heading: number }, marks: BigMapMark[]): void {
    if (!this.open) return;
    this.you = you;
    this.marks = marks;
    this.draw();
  }

  /** Zoom by `factor` (under 1: closer), keeping `at` (or the middle) where it is on screen. */
  private zoomAt(at: { x: number; z: number } | null, factor: number): void {
    const v = this.view;
    const half = Math.max(MIN_HALF, Math.min(HALF, v.half * factor));
    const k = half / v.half;
    if (at) {
      v.x = at.x + (v.x - at.x) * k;
      v.z = at.z + (v.z - at.z) * k;
    }
    v.half = half;
    this.pan(0, 0);
    this.draw();
  }

  /** Move the view, kept inside the map. */
  private pan(dx: number, dz: number): void {
    const v = this.view;
    const room = HALF - v.half;
    v.x = Math.max(CX - room, Math.min(CX + room, v.x + dx));
    v.z = Math.max(CZ - room, Math.min(CZ + room, v.z + dz));
  }

  toggle(you: { x: number; z: number; heading: number }, marks: BigMapMark[]): void {
    this.open = !this.open;
    this.el.hidden = !this.open;
    if (this.open) {
      this.you = you;
      this.marks = marks;
      this.cursor = this.waypoint ? { ...this.waypoint } : { x: you.x, z: you.z };
      this.prevPad = [];
      if (document.pointerLockElement) document.exitPointerLock();
      this.size();
      this.draw();
    }
  }

  /** While open: the left stick moves the cursor, A sets, X clears, B / View closes. Returns true to close. */
  handle(stick: { x: number; y: number }, dt: number): boolean {
    const pad = connectedPads()[0] ?? null;
    const down = (i: number) => pad?.buttons[i]?.pressed ?? false;
    const edge = (i: number) => down(i) && !this.prevPad[i];
    let close = false;
    if (pad) {
      const v = this.view;
      const speed = v.half * 0.8 * dt;
      this.cursor.x = Math.max(CX - HALF, Math.min(CX + HALF, this.cursor.x + stick.x * speed));
      this.cursor.z = Math.max(CZ - HALF, Math.min(CZ + HALF, this.cursor.z - stick.y * speed));
      // Triggers zoom (on the cursor); the view follows the cursor to its edges.
      const lt = pad.buttons[6]?.value ?? 0;
      const rt = pad.buttons[7]?.value ?? 0;
      if (rt > 0.1 || lt > 0.1) this.zoomAt(this.cursor, Math.exp((lt - rt) * 1.6 * dt));
      const rim = v.half * 0.8;
      if (Math.abs(this.cursor.x - v.x) > rim) this.pan(this.cursor.x - v.x - Math.sign(this.cursor.x - v.x) * rim, 0);
      if (Math.abs(this.cursor.z - v.z) > rim) this.pan(0, this.cursor.z - v.z - Math.sign(this.cursor.z - v.z) * rim);
      if (edge(0)) this.waypoint = { ...this.cursor };
      if (edge(2)) this.waypoint = null;
      if (edge(1)) close = true;
      for (let i = 0; i < pad.buttons.length; i++) this.prevPad[i] = down(i);
      this.draw();
    }
    return close;
  }

  /** The distance readout under the mini map; hidden with no waypoint. */
  showReadout(x: number, z: number, visible: boolean): void {
    if (!this.waypoint || !visible) {
      this.readout.hidden = true;
      return;
    }
    this.readout.hidden = false;
    this.readout.textContent = `◆ WAYPOINT ${Math.round(Math.hypot(this.waypoint.x - x, this.waypoint.z - z))} M`;
  }

  private size(): void {
    const px = Math.floor(Math.min(window.innerWidth, window.innerHeight - 40) * 0.9);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = this.canvas.height = Math.round(px * dpr);
    this.canvas.style.width = this.canvas.style.height = `${px}px`;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private get px(): number {
    return parseFloat(this.canvas.style.width) || 600;
  }

  private toWorld(sx: number, sy: number): { x: number; z: number } {
    const v = this.view;
    const s = (2 * v.half) / this.px;
    return { x: v.x - v.half + sx * s, z: v.z - v.half + sy * s };
  }

  private toScreen(x: number, z: number): [number, number] {
    const v = this.view;
    const s = this.px / (2 * v.half);
    return [(x - (v.x - v.half)) * s, (z - (v.z - v.half)) * s];
  }

  private draw(): void {
    const g = this.g;
    const P = this.px;
    const { half, px } = TOP_DOWN;
    const perM = px / (2 * half);
    g.clearRect(0, 0, P, P);
    g.imageSmoothingEnabled = true;
    const v = this.view;
    g.drawImage(this.image, (v.x - v.half + half) * perM, (v.z - v.half + half) * perM, 2 * v.half * perM, 2 * v.half * perM, 0, 0, P, P);
    g.fillStyle = 'rgba(8, 14, 8, 0.18)';
    g.fillRect(0, 0, P, P);
    // A faint grid: 100 m, or 25 m zoomed right in.
    g.strokeStyle = 'rgba(200, 240, 190, 0.12)';
    g.lineWidth = 1;
    const step = v.half < 120 ? 25 : 100;
    for (let gx = Math.ceil((v.x - v.half) / step) * step; gx <= v.x + v.half; gx += step) {
      const [sx] = this.toScreen(gx, 0);
      g.beginPath();
      g.moveTo(sx, 0);
      g.lineTo(sx, P);
      g.stroke();
    }
    for (let gz = Math.ceil((v.z - v.half) / step) * step; gz <= v.z + v.half; gz += step) {
      const [, sy] = this.toScreen(0, gz);
      g.beginPath();
      g.moveTo(0, sy);
      g.lineTo(P, sy);
      g.stroke();
    }
    // Places and vehicles.
    g.font = 'bold 11px monospace';
    g.textAlign = 'center';
    const near = v.half < 150; // labels on small things only when zoomed in
    for (const m of this.marks) {
      const [x, y] = this.toScreen(m.x, m.z);
      if (x < -20 || y < -20 || x > P + 20 || y > P + 20) continue;
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.lineWidth = 1;
      if (m.kind === 'zombie' || m.kind === 'special') {
        // Zombies: red dots; specials bigger, with a ring and (zoomed in) their name.
        const r = m.kind === 'special' ? 5 : 3;
        g.fillStyle = m.kind === 'special' ? '#ff9a2a' : '#ff3b3b';
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        if (m.kind === 'special' && m.label && near) {
          g.fillStyle = '#ffc78a';
          g.fillText(m.label, x, y - 8);
        }
        continue;
      }
      if (m.kind === 'objective') {
        // Objectives: a glowing green diamond with what it is.
        g.fillStyle = '#7dff5a';
        g.shadowColor = 'rgba(110, 255, 80, 0.9)';
        g.shadowBlur = 8;
        g.beginPath();
        g.moveTo(x, y - 8);
        g.lineTo(x + 7, y);
        g.lineTo(x, y + 8);
        g.lineTo(x - 7, y);
        g.closePath();
        g.fill();
        g.shadowBlur = 0;
        g.stroke();
        if (m.label) {
          g.fillStyle = '#c8ffb8';
          g.fillText(m.label, x, y - 12);
        }
        continue;
      }
      if (m.kind === 'drop') {
        g.fillStyle = '#ffe34a';
        g.beginPath();
        g.arc(x, y, 5, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        if (m.label && near) {
          g.fillStyle = '#fff3a8';
          g.fillText(m.label, x, y - 9);
        }
        continue;
      }
      g.fillStyle = m.kind === 'place' ? '#d9b45a' : m.kind === 'team' ? '#4fe0ff' : '#5ab8ff';
      g.fillRect(x - 4, y - 4, 8, 8);
      g.strokeRect(x - 4, y - 4, 8, 8);
      if (m.label) {
        g.fillStyle = '#fff';
        g.fillText(m.label, x, y - 8);
      }
    }
    // The waypoint, and a line to it from you.
    const [yx, yy] = this.toScreen(this.you.x, this.you.z);
    if (this.waypoint) {
      const [wx, wy] = this.toScreen(this.waypoint.x, this.waypoint.z);
      g.strokeStyle = 'rgba(255, 79, 216, 0.7)';
      g.setLineDash([6, 6]);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(yx, yy);
      g.lineTo(wx, wy);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#ff4fd8';
      g.strokeStyle = '#000';
      g.beginPath();
      g.moveTo(wx, wy - 10);
      g.lineTo(wx + 8, wy);
      g.lineTo(wx, wy + 10);
      g.lineTo(wx - 8, wy);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = '#fff';
      g.fillText(`${Math.round(Math.hypot(this.waypoint.x - this.you.x, this.waypoint.z - this.you.z))} M`, wx, wy - 14);
    }
    // You: an arrow the way you face.
    g.save();
    g.translate(yx, yy);
    g.rotate(this.you.heading);
    g.fillStyle = '#fff';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -10);
    g.lineTo(7, 8);
    g.lineTo(0, 4);
    g.lineTo(-7, 8);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    // The cursor (for the controller).
    const [cx, cy] = this.toScreen(this.cursor.x, this.cursor.z);
    g.strokeStyle = '#e8ffe0';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(cx, cy, 9, 0, Math.PI * 2);
    g.moveTo(cx - 14, cy);
    g.lineTo(cx - 5, cy);
    g.moveTo(cx + 5, cy);
    g.lineTo(cx + 14, cy);
    g.moveTo(cx, cy - 14);
    g.lineTo(cx, cy - 5);
    g.moveTo(cx, cy + 5);
    g.lineTo(cx, cy + 14);
    g.stroke();
    // North.
    g.fillStyle = '#e8ffe0';
    g.font = 'bold 14px monospace';
    g.fillText('N ▲', P - 30, 22);
    // Zoom and scale.
    g.font = 'bold 12px monospace';
    g.textAlign = 'left';
    g.fillText(`${(HALF / v.half).toFixed(1)}×  ·  ${step} M GRID`, 10, P - 10);
    g.textAlign = 'center';
  }
}
