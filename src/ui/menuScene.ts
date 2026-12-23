/**
 * The Play tab's backdrop: the recon soldier in the rain. A short looping clip
 * (he breathes, and slowly turns his head) with soft, out-of-focus rain drawn live over it.
 * It lives outside the menu's own page, which is rebuilt every time you move.
 */
const BASE = `${import.meta.env.BASE_URL}menu/`;

/** Rain in three depths: the nearer it is, the faster, wider and softer. */
const LAYERS = [
  { n: 90, len: 34, width: 5, speed: 620, alpha: 0.34 },
  { n: 44, len: 85, width: 13, speed: 900, alpha: 0.32 },
  { n: 12, len: 190, width: 40, speed: 1250, alpha: 0.24 },
];
/** How far it leans over as it falls (sideways per unit down). */
const SLANT = -0.1;
/** The rain is soft, so it's drawn small and scaled up. */
const SCALE = 0.5;

interface Drop {
  x: number;
  y: number;
  size: number;
  layer: (typeof LAYERS)[number];
}

export class MenuScene {
  private readonly el = document.createElement('div');
  private readonly video = document.createElement('video');
  private readonly canvas = document.createElement('canvas');
  private readonly streak = document.createElement('canvas');
  private readonly drops: Drop[] = [];
  private last = 0;

  constructor(parent: HTMLElement) {
    this.el.className = 'menu-scene';
    this.el.hidden = true;
    this.el.style.backgroundImage = `url('${BASE}recon.jpg')`;
    const v = this.video;
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.disablePictureInPicture = true;
    for (const [ext, type] of [['mp4', 'video/mp4'], ['webm', 'video/webm']] as const) {
      const s = document.createElement('source');
      s.src = `${BASE}recon.${ext}`;
      s.type = type;
      v.append(s);
    }
    // Until it plays (or if it can't), the still picture behind shows.
    v.addEventListener('playing', () => v.classList.add('on'));
    this.el.append(v, this.canvas);
    parent.append(this.el);
    for (const layer of LAYERS) for (let i = 0; i < layer.n; i++) this.drops.push({ x: Math.random(), y: Math.random(), size: 0.7 + Math.random() * 0.6, layer });
    this.drawStreak();
  }

  get shown(): boolean {
    return !this.el.hidden;
  }

  show(on: boolean): void {
    if (on === this.shown) return;
    this.el.hidden = !on;
    if (on) {
      this.last = 0;
      this.play();
      requestAnimationFrame(this.fall);
    } else this.video.pause();
  }

  private play(): void {
    this.video.play().catch(() => {}); // refused (e.g. low power mode): the still picture stays
  }

  /** One soft streak, drawn once and stamped for every drop. */
  private drawStreak(): void {
    const c = this.streak;
    c.width = 32;
    c.height = 128;
    const g = c.getContext('2d')!;
    const img = g.createImageData(c.width, c.height);
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const across = (x + 0.5) / 16 - 1;
        const along = (y + 0.5) / c.height;
        const a = Math.exp(-across * across * 5) * (1 - across * across) * Math.sin(Math.PI * along) ** 1.5;
        img.data.set([190, 215, 245, a * 255], (y * c.width + x) * 4);
      }
    }
    g.putImageData(img, 0, 0);
  }

  private readonly fall = (now: number): void => {
    if (!this.shown) return;
    requestAnimationFrame(this.fall);
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    const c = this.canvas;
    const cw = Math.round(w * SCALE);
    const ch = Math.round(h * SCALE);
    if (c.width !== cw || c.height !== ch) {
      c.width = cw;
      c.height = ch;
    }
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cw, ch);
    const k = SCALE * (h / 900);
    g.setTransform(k, 0, SLANT * k, k, 0, 0);
    // In units where the screen is 900 high.
    const wide = (w / h) * 900;
    for (const d of this.drops) {
      const { len, width, speed, alpha } = d.layer;
      d.y += (dt * speed * d.size) / (900 + len * 3);
      if (d.y > 1) {
        d.y -= 1;
        d.x = Math.random();
      }
      const y = d.y * (900 + len * 3) - len * 1.5;
      g.globalAlpha = alpha * d.size;
      g.drawImage(this.streak, d.x * (wide + 200) - 50, y, width * d.size, len * d.size);
    }
    g.globalAlpha = 1;
  };
}
