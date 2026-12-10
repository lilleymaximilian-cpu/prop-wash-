/*
 * The one audio context everything plays through, and the mix.
 *
 * Sound effects (drone, car, helicopter, explosions) and the soundtrack used
 * to have an audio context each, so each was squashed by its own compressor
 * and the two were simply added together at the speakers: with a helicopter
 * overhead, the engine revving and the bass line all going at once they piled
 * up into a mush and could clip. Now both feed one limiter, and the music
 * makes room for what matters in the moment:
 *
 *   effects ──────────────────────────────┐
 *   music ── low shelf ── duck ───────────┴── limiter ── speakers
 *
 * - Driving: the music drops a little and loses some of its low end, which is
 *   where the engine note lives (45–360 Hz).
 * - A helicopter close by: the music drops further as it gets nearer.
 */

export class Mixer {
  readonly ctx = new AudioContext();
  /** Sound effects feed this. */
  readonly sfx: GainNode;
  /** The soundtrack feeds this. */
  readonly music: GainNode;
  private readonly musicShelf: BiquadFilterNode;
  private readonly musicDuck: GainNode;

  constructor() {
    const ctx = this.ctx;
    // A limiter: only touches peaks, so quiet passages aren't pumped up and down.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 2;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    limiter.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(limiter);
    this.musicDuck = ctx.createGain();
    this.musicDuck.connect(limiter);
    this.musicShelf = ctx.createBiquadFilter();
    this.musicShelf.type = 'lowshelf';
    this.musicShelf.frequency.value = 240;
    this.musicShelf.gain.value = 0;
    this.musicShelf.connect(this.musicDuck);
    this.music = ctx.createGain();
    this.music.connect(this.musicShelf);
  }

  /**
   * How much the music should get out of the way, from 0 (not at all) to 1:
   * `engine` while driving (0–1, louder engine = more), `heli` for how close
   * the nearest helicopter is (0–1).
   */
  duck(engine: number, heli: number): void {
    const t = this.ctx.currentTime;
    const level = Math.max(0.35, (1 - 0.32 * engine) * (1 - 0.45 * heli));
    // Get out of the way quickly; come back gently.
    this.musicDuck.gain.setTargetAtTime(level, t, level < this.musicDuck.gain.value ? 0.12 : 0.6);
    this.musicShelf.gain.setTargetAtTime(-10 * engine, t, 0.2);
  }
}

export const mixer = new Mixer();
