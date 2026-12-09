/**
 * Analogue video-link dropout shown on a crash: a burst of torn static,
 * then a near-black screen with faint snow, then static again as the
 * feed "reconnects" at respawn.
 *
 * Drawn at low resolution and scaled up, which is both cheap and looks like
 * a real analogue receiver.
 */
const W = 192;
const H = 108;

export class CrashFx {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly pixels: Uint32Array;

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'crash-fx';
    this.canvas.width = W;
    this.canvas.height = H;
    this.canvas.hidden = true;
    parent.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.image = ctx.createImageData(W, H);
    this.pixels = new Uint32Array(this.image.data.buffer);
  }

  hide(): void {
    this.canvas.hidden = true;
  }

  /** Draw the effect at progress `t` (0 = moment of impact, 1 = respawn). */
  draw(t: number): void {
    this.canvas.hidden = false;
    // Static strength over time: burst at impact, low snow in the middle, burst on reconnect.
    const noise = t < 0.2 ? 1 - t * 2.5 : t > 0.85 ? (t - 0.85) / 0.15 : 0.12;
    // Horizontal tearing only during the initial burst.
    const tear = t < 0.25 ? (0.25 - t) * 4 : 0;
    // A slow bright band rolling down the picture, like a losing vertical hold.
    const band = ((t * 2.3) % 1) * H;

    const px = this.pixels;
    for (let y = 0; y < H; y++) {
      const shift = tear > 0 && Math.random() < 0.15 * tear ? Math.floor((Math.random() - 0.5) * 60 * tear) : 0;
      const bandBoost = Math.max(0, 1 - Math.abs(y - band) / 6) * 0.35;
      const rowLevel = noise + bandBoost;
      for (let x = 0; x < W; x++) {
        // Shifted rows smear a single random value sideways, like a torn line.
        const v = Math.random() < rowLevel ? Math.floor(Math.random() * (shift ? 160 : 255)) : 0;
        px[y * W + ((x + shift + W) % W)] = 0xff000000 | (v << 16) | (v << 8) | v;
      }
    }
    this.ctx.putImageData(this.image, 0, 0);
  }
}
