/*
 * Automatic resolution: when the framerate drops, draw fewer pixels; when
 * there's room to spare again, go back up.
 *
 * Most of the cost of a frame on a big (especially Retina) screen is filling
 * pixels, so rendering at, say, 80% of the preset's resolution and letting the
 * browser scale it up buys a lot of framerate for a slightly softer picture.
 *
 * It's careful about it:
 *  - it only steps down after the framerate has been low for a while, and
 *    only steps up after a good long spell of smooth frames;
 *  - if stepping down didn't help (the slowdown is elsewhere, not pixels),
 *    it puts the resolution back and leaves it alone for a while;
 *  - if stepping up made it slow again, it steps back and stays put longer.
 */

import { config } from '../config';

const cfg = config.graphics.autoRes;

export class AutoResolution {
  /** Fraction of the preset's resolution currently drawn (cfg.minScale..1). */
  scale = 1;
  /** Smoothed frames per second. */
  private fps = 60;
  private slowFor = 0;
  private fastFor = 0;
  /** Seconds left before it may change again (settling, or giving up for a while). */
  private hold = 2;
  /** Last change, to judge whether it worked: direction and the fps before it. */
  private last: { dir: -1 | 1; fpsBefore: number } | null = null;
  /** Seconds before it may try stepping up again. */
  private noRaise = 0;

  /** Start again at full resolution (after a quality change or a resize). */
  reset(): void {
    this.scale = 1;
    this.slowFor = this.fastFor = 0;
    this.hold = 2;
    this.last = null;
    this.noRaise = 0;
  }

  /**
   * Call once per drawn frame with its length (s). Returns true when the
   * scale has changed and the renderer's pixel ratio needs setting again.
   */
  update(dt: number): boolean {
    if (dt <= 0 || dt > 0.5) return false; // a hitch or a background tab, not a framerate
    this.fps += (1 / dt - this.fps) * Math.min(1, dt * 2);
    this.noRaise = Math.max(0, this.noRaise - dt);
    if (this.hold > 0) {
      this.hold -= dt;
      return false;
    }
    // Judge the last change once things have settled.
    if (this.last) {
      const { dir, fpsBefore } = this.last;
      this.last = null;
      if (dir < 0 && this.fps < fpsBefore * 1.06) {
        // Fewer pixels didn't help: it isn't the pixels. Undo, and stop trying for a while.
        this.scale = Math.min(1, this.scale / cfg.stepDown);
        this.hold = cfg.giveUpSec;
        return true;
      }
      if (dir > 0 && this.fps < cfg.lowFps) {
        // Too much: step back, and don't try going up again for a good while.
        this.scale *= cfg.stepDown;
        this.noRaise = cfg.giveUpSec;
        this.hold = cfg.settleSec;
        return true;
      }
    }
    this.slowFor = this.fps < cfg.lowFps ? this.slowFor + dt : 0;
    this.fastFor = this.fps >= cfg.highFps ? this.fastFor + dt : 0;
    if (this.slowFor > cfg.slowSec && this.scale > cfg.minScale) {
      this.change(-1, Math.max(cfg.minScale, this.scale * cfg.stepDown));
      return true;
    }
    if (this.fastFor > cfg.fastSec && this.scale < 1 && this.noRaise <= 0) {
      this.change(1, Math.min(1, this.scale / cfg.stepDown));
      return true;
    }
    return false;
  }

  private change(dir: -1 | 1, scale: number): void {
    this.last = { dir, fpsBefore: this.fps };
    this.scale = scale;
    this.slowFor = this.fastFor = 0;
    this.hold = cfg.settleSec;
  }
}
