import { TOP_DOWN } from '../world/topDown';

/** The patch of the overhead picture the full map shows: everything that's built on. */
const CX = -20;
const CZ = -55;
const HALF = 330;

export interface BigMapMark {
  x: number;
  z: number;
  kind: 'car' | 'heli' | 'place';
  label?: string;
}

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
    help.textContent = 'CLICK / A: SET WAYPOINT  ·  RIGHT-CLICK / X: CLEAR  ·  M / VIEW / B: CLOSE';
    this.el.append(this.canvas, help);
    parent.append(this.el);
    this.readout = document.createElement('div');
    this.readout.className = 'waypoint-readout';
    this.readout.hidden = true;
    parent.append(this.readout);

    this.canvas.addEventListener('mousemove', (e) => {
      this.cursor = this.toWorld(e.offsetX, e.offsetY);
      this.draw();
    });
    this.canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (e.button === 2) this.waypoint = null;
      else this.waypoint = this.toWorld(e.offsetX, e.offsetY);
      this.draw();
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  get isOpen(): boolean {
    return this.open;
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
    const pad = navigator.getGamepads?.().find((p) => p && p.connected) ?? null;
    const down = (i: number) => pad?.buttons[i]?.pressed ?? false;
    const edge = (i: number) => down(i) && !this.prevPad[i];
    let close = false;
    if (pad) {
      const speed = 260 * dt;
      this.cursor.x = Math.max(CX - HALF, Math.min(CX + HALF, this.cursor.x + stick.x * speed));
      this.cursor.z = Math.max(CZ - HALF, Math.min(CZ + HALF, this.cursor.z - stick.y * speed));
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
    const s = (2 * HALF) / this.px;
    return { x: CX - HALF + sx * s, z: CZ - HALF + sy * s };
  }

  private toScreen(x: number, z: number): [number, number] {
    const s = this.px / (2 * HALF);
    return [(x - (CX - HALF)) * s, (z - (CZ - HALF)) * s];
  }

  private draw(): void {
    const g = this.g;
    const P = this.px;
    const { half, px } = TOP_DOWN;
    const perM = px / (2 * half);
    g.clearRect(0, 0, P, P);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.image, (CX - HALF + half) * perM, (CZ - HALF + half) * perM, 2 * HALF * perM, 2 * HALF * perM, 0, 0, P, P);
    g.fillStyle = 'rgba(8, 14, 8, 0.18)';
    g.fillRect(0, 0, P, P);
    // A faint 100 m grid.
    g.strokeStyle = 'rgba(200, 240, 190, 0.12)';
    g.lineWidth = 1;
    for (let v = Math.ceil((CX - HALF) / 100) * 100; v <= CX + HALF; v += 100) {
      const [sx] = this.toScreen(v, 0);
      g.beginPath();
      g.moveTo(sx, 0);
      g.lineTo(sx, P);
      g.stroke();
    }
    for (let v = Math.ceil((CZ - HALF) / 100) * 100; v <= CZ + HALF; v += 100) {
      const [, sy] = this.toScreen(0, v);
      g.beginPath();
      g.moveTo(0, sy);
      g.lineTo(P, sy);
      g.stroke();
    }
    // Places and vehicles.
    g.font = 'bold 11px monospace';
    g.textAlign = 'center';
    for (const m of this.marks) {
      const [x, y] = this.toScreen(m.x, m.z);
      g.fillStyle = m.kind === 'place' ? '#d9b45a' : '#5ab8ff';
      g.strokeStyle = 'rgba(0,0,0,0.85)';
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
  }
}
