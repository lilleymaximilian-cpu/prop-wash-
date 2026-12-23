import { TOP_DOWN } from '../world/topDown';

/** Something to mark on the mini map. */
export interface Blip {
  x: number;
  z: number;
  /** foe: a soldier; armour: a military vehicle; heli: a helicopter; special: a special target; vip: a VIP; team: another player; car: your car; drone: your drone; place: a landmark (a pub). */
  kind: 'foe' | 'armour' | 'heli' | 'special' | 'vip' | 'team' | 'car' | 'drone' | 'place' | 'waypoint' | 'police' | 'policeCar';
  /** Short text by the mark (a teammate's player number). */
  label?: string;
}

export interface MinimapView {
  /** Where you are (the middle of the map). */
  x: number;
  z: number;
  /** Which way you're looking along the ground (x, z), for turning the map so that's up. */
  fx: number;
  fz: number;
  /** Metres from the middle to the rim. */
  range: number;
  night: boolean;
  blips: readonly Blip[];
}

/** CSS size of the map, px. */
const SIZE = 172;
/** Kinds that sit on the rim when they're out of range, so you can tell which way they are. */
const PINNED = new Set<Blip['kind']>(['waypoint', 'team', 'special', 'car']);

/**
 * The round mini map at the top right. It's the top-down picture of the
 * map taken at load (world/topDown.ts), turned so the way you're looking is
 * always up, with you as the arrow in the middle and marks for what's near.
 */
export class Minimap {
  private readonly el: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly dpr: number;
  private angle = 0;
  private range = 0;
  /** What the picture up now was drawn for. */
  private drawn = { at: 0, x: 0, z: 0, angle: 0, range: 0 };

  constructor(
    parent: HTMLElement,
    private readonly image: HTMLCanvasElement,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'minimap';
    this.el.hidden = true;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = Math.round(SIZE * this.dpr);
    this.canvas.style.width = this.canvas.style.height = `${SIZE}px`;
    this.g = this.canvas.getContext('2d')!;
    this.el.append(this.canvas);
    parent.append(this.el);
  }

  hide(): void {
    this.el.hidden = true;
  }

  show(v: MinimapView, dt: number): void {
    this.el.hidden = false;
    // Ease the zoom (on foot, in a car, in the air) and the turn, so it doesn't jump.
    this.range = this.range === 0 ? v.range : this.range + (v.range - this.range) * Math.min(1, dt * 3);
    if (v.fx * v.fx + v.fz * v.fz > 0.01) {
      const want = -Math.PI / 2 - Math.atan2(v.fz, v.fx);
      let d = want - this.angle;
      d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
      this.angle += d * Math.min(1, dt * 14);
    }
    // Drawn again only once it would look different: a slight turn, half a pixel's
    // movement, or a tenth of a second for the marks. Never more than 30 times a second.
    const d = this.drawn;
    const now = performance.now();
    const age = now - d.at;
    const moved = Math.abs(this.angle - d.angle) > 0.004 || Math.hypot(v.x - d.x, v.z - d.z) > this.range / SIZE || Math.abs(this.range - d.range) > 0.3;
    if (age < 30 || (!moved && age < 100)) return;
    this.drawn = { at: now, x: v.x, z: v.z, angle: this.angle, range: this.range };
    this.draw(v);
  }

  private draw(v: MinimapView): void {
    const g = this.g;
    const c = SIZE / 2;
    const rim = c - 2;
    const scale = rim / this.range;
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    g.save();
    g.beginPath();
    g.arc(c, c, rim, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#1b2016';
    g.fillRect(0, 0, SIZE, SIZE);

    // The map, turned about you. Only the patch round you is copied from the big picture.
    const { half, px } = TOP_DOWN;
    const perM = px / (2 * half);
    const reach = this.range * 1.45;
    // Kept inside the picture (some browsers draw nothing for a patch hanging off its edge).
    const x0 = Math.max(-half, v.x - reach);
    const x1 = Math.min(half, v.x + reach);
    const z0 = Math.max(-half, v.z - reach);
    const z1 = Math.min(half, v.z + reach);
    if (x1 > x0 && z1 > z0) {
      g.save();
      g.translate(c, c);
      g.rotate(this.angle);
      g.scale(scale, scale);
      g.imageSmoothingEnabled = true;
      g.drawImage(this.image, (x0 + half) * perM, (z0 + half) * perM, (x1 - x0) * perM, (z1 - z0) * perM, x0 - v.x, z0 - v.z, x1 - x0, z1 - z0);
      g.restore();
    }
    g.fillStyle = v.night ? 'rgba(6, 12, 34, 0.5)' : 'rgba(10, 16, 8, 0.18)';
    g.fillRect(0, 0, SIZE, SIZE);

    // Range ring at half way, and the way you're looking.
    g.strokeStyle = 'rgba(190, 240, 180, 0.18)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(c, c, rim / 2, 0, Math.PI * 2);
    g.stroke();
    const cone = g.createRadialGradient(c, c, 0, c, c, rim * 0.8);
    cone.addColorStop(0, 'rgba(220, 255, 210, 0.22)');
    cone.addColorStop(1, 'rgba(220, 255, 210, 0)');
    g.fillStyle = cone;
    g.beginPath();
    g.moveTo(c, c);
    g.arc(c, c, rim * 0.8, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    g.closePath();
    g.fill();

    // The marks: things in range where they are, teammates / targets / your car pinned to the rim when further.
    for (const b of v.blips) {
      const dx = (b.x - v.x) * scale;
      const dz = (b.z - v.z) * scale;
      let x = dx * cos - dz * sin;
      let y = dx * sin + dz * cos;
      const r = Math.hypot(x, y);
      const edge = rim - 7;
      let pinned = false;
      if (r > edge) {
        if (!PINNED.has(b.kind)) continue;
        x *= edge / r;
        y *= edge / r;
        pinned = true;
      }
      this.mark(b, c + x, c + y, pinned);
    }

    // You.
    g.translate(c, c);
    g.fillStyle = '#ffffff';
    g.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(6, 6);
    g.lineTo(0, 3);
    g.lineTo(-6, 6);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();

    // North on the rim.
    const nx = c + sin * (rim - 9);
    const ny = c - cos * (rim - 9);
    g.fillStyle = 'rgba(10, 14, 10, 0.75)';
    g.beginPath();
    g.arc(nx, ny, 7, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e8ffe0';
    g.font = 'bold 10px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N', nx, ny + 0.5);
  }

  private mark(b: Blip, x: number, y: number, pinned: boolean): void {
    const g = this.g;
    g.lineWidth = 1.2;
    g.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    switch (b.kind) {
      case 'foe':
        g.fillStyle = '#ff3b30';
        g.beginPath();
        g.arc(x, y, 2.6, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        break;
      case 'police':
      case 'policeCar':
        g.fillStyle = Math.floor(performance.now() / 260) % 2 ? '#3f7dff' : '#ff4a4a';
        g.beginPath();
        g.arc(x, y, b.kind === 'police' ? 2.6 : 4, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        break;
      case 'armour':
        g.fillStyle = '#ff5a3c';
        g.fillRect(x - 4, y - 3, 8, 6);
        g.strokeRect(x - 4, y - 3, 8, 6);
        break;
      case 'heli':
        g.strokeStyle = '#ff5a3c';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x - 5, y - 5);
        g.lineTo(x + 5, y + 5);
        g.moveTo(x + 5, y - 5);
        g.lineTo(x - 5, y + 5);
        g.stroke();
        g.fillStyle = '#ff5a3c';
        g.beginPath();
        g.arc(x, y, 2.5, 0, Math.PI * 2);
        g.fill();
        break;
      case 'vip':
        g.fillStyle = '#ffc531';
        g.beginPath();
        g.arc(x, y, 2.4, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        break;
      case 'special':
        g.fillStyle = '#ffc531';
        g.beginPath();
        g.moveTo(x, y - 5);
        g.lineTo(x + 5, y);
        g.lineTo(x, y + 5);
        g.lineTo(x - 5, y);
        g.closePath();
        g.fill();
        g.stroke();
        break;
      case 'team':
        g.fillStyle = '#4cff7a';
        g.beginPath();
        g.arc(x, y, pinned ? 3.5 : 4, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        break;
      case 'car':
        g.fillStyle = '#5ab8ff';
        g.fillRect(x - 3, y - 4.5, 6, 9);
        g.strokeRect(x - 3, y - 4.5, 6, 9);
        break;
      case 'waypoint':
        g.fillStyle = '#ff4fd8';
        g.beginPath();
        g.moveTo(x, y - 6);
        g.lineTo(x + 5, y);
        g.lineTo(x, y + 6);
        g.lineTo(x - 5, y);
        g.closePath();
        g.fill();
        g.stroke();
        break;
      case 'place':
        g.fillStyle = '#d9b45a';
        g.fillRect(x - 3.5, y - 3.5, 7, 7);
        g.strokeRect(x - 3.5, y - 3.5, 7, 7);
        break;
      case 'drone':
        g.strokeStyle = '#7ff3ff';
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(x, y, 3.5, 0, Math.PI * 2);
        g.stroke();
        break;
    }
    if (b.label) {
      g.font = 'bold 9px monospace';
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      g.fillStyle = '#000';
      g.fillText(b.label, x + 0.6, y - 5.4);
      g.fillStyle = b.kind === 'team' ? '#b9ffcb' : '#fff';
      g.fillText(b.label, x, y - 6);
    }
  }
}
