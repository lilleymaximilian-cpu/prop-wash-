/*
 * The mix: sound effects and the soundtrack, and how they share the speakers.
 *
 * They run in two audio contexts on purpose. Effects (motors, engine,
 * explosions) need to answer the sticks straight away, so theirs runs with a
 * small, low-latency buffer. Music doesn't, so it runs with a big buffer
 * ("playback" latency): that keeps it from stuttering when the game is busy
 * (a heavy frame, a burst of explosions), which it did when the two shared one
 * small-buffer context. Each ends in a limiter set low enough that the two
 * added together can't clip.
 *
 * The music makes room for what matters in the moment:
 * - Driving: it drops a little and loses some low end, where the engine note
 *   lives (45-360 Hz).
 * - A helicopter close by: it drops further as it gets nearer.
 */

export class Mixer {
  /**
   * Effects. A 'balanced' buffer (a few hundredths of a second): the smallest
   * 'interactive' one ran dry whenever a frame ran long, and each gap came out
   * as a crackle of static. The extra delay is too small to hear.
   */
  readonly ctx = new AudioContext({ latencyHint: 'balanced' });
  /** The soundtrack: a big buffer, so it never stutters when a frame runs long. */
  readonly musicCtx = new AudioContext({ latencyHint: 'playback' });
  /** Sound effects feed this. */
  readonly sfx: GainNode;
  /** The soundtrack feeds this (in musicCtx). */
  readonly music: GainNode;
  private readonly musicShelf: BiquadFilterNode;
  private readonly musicDuck: GainNode;

  constructor() {
    this.sfx = this.ctx.createGain();
    this.sfx.connect(limiter(this.ctx));
    const m = this.musicCtx;
    this.musicDuck = m.createGain();
    this.musicDuck.connect(limiter(m));
    this.musicShelf = m.createBiquadFilter();
    this.musicShelf.type = 'lowshelf';
    this.musicShelf.frequency.value = 240;
    this.musicShelf.gain.value = 0;
    this.musicShelf.connect(this.musicDuck);
    this.music = m.createGain();
    this.music.connect(this.musicShelf);
  }

  /**
   * How much the music should get out of the way, from 0 (not at all) to 1:
   * `engine` while driving (0–1, louder engine = more), `heli` for how close
   * the nearest helicopter is (0–1).
   */
  duck(engine: number, heli: number): void {
    const t = this.musicCtx.currentTime;
    const level = Math.max(0.35, (1 - 0.32 * engine) * (1 - 0.45 * heli));
    // Get out of the way quickly; come back gently.
    this.musicDuck.gain.setTargetAtTime(level, t, level < this.musicDuck.gain.value ? 0.12 : 0.6);
    this.musicShelf.gain.setTargetAtTime(-10 * engine, t, 0.2);
  }
}

/** A limiter into the speakers: it only touches peaks, so quiet passages aren't pumped up and down. */
function limiter(ctx: AudioContext): DynamicsCompressorNode {
  // A little headroom first, so the limiter isn't working all the time.
  const trim = ctx.createGain();
  trim.gain.value = 0.85;
  trim.connect(ctx.destination);
  const l = ctx.createDynamicsCompressor();
  l.threshold.value = -6;
  l.knee.value = 6;
  l.ratio.value = 12;
  // Not too fast: a limiter that grabs within a couple of milliseconds bends
  // the shape of deep sounds (engines, explosions) and makes them buzz.
  l.attack.value = 0.006;
  l.release.value = 0.25;
  l.connect(trim);
  return l;
}

export const mixer = new Mixer();

/**
 * Keep the sound on. Browsers only let a page make sound after a click or key
 * press on it (controller buttons don't count), and Safari sometimes only
 * counts some kinds of click, or pauses a page's sound ("interrupted") after
 * the Mac sleeps or another app takes over the speakers. So: try to start or
 * restart both contexts on every kind of click, tap or key press, whenever the
 * page comes back into view, and every second once the page has been clicked.
 */
function wake(): void {
  for (const c of [mixer.ctx, mixer.musicCtx]) if (c.state !== 'running' && c.state !== 'closed') void c.resume().catch(() => undefined);
}
for (const type of ['pointerdown', 'pointerup', 'mousedown', 'click', 'touchend', 'keydown']) window.addEventListener(type, wake, { capture: true });
for (const type of ['focus', 'pageshow']) window.addEventListener(type, wake);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) wake();
});
window.setInterval(() => {
  if (navigator.userActivation?.hasBeenActive !== false) wake();
}, 1000);
