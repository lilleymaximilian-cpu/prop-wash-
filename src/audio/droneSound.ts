import { config } from '../config';

const cfg = config.audio;
/** Smoothing time constant for continuous sound parameters (s). */
const GLIDE = 0.02;

/**
 * Synthesized FPV quad sound, built from Web Audio nodes:
 *
 *   4 motor voices ─┐
 *                   ├─ lowpass (opens with throttle) ─┐
 *   prop-wash noise ┘                                  ├─ master volume → compressor → speakers
 *   wind noise (rises with airspeed) ──────────────────┘
 *
 * Each motor voice is a sawtooth at the blade-pass frequency (rotation × 3,
 * the buzzy whine) plus a quieter square wave at the rotation frequency (the
 * growl). Motors change speed independently as the quad rolls, flips and
 * yaws, which gives the characteristic warble.
 *
 * Browsers only allow sound after a click or key press on the page (a gamepad
 * button doesn't count), so audio starts on the first click or key.
 */
export class DroneSound {
  private readonly ctx = new AudioContext();
  private readonly master: GainNode;
  private readonly motorFilter: BiquadFilterNode;
  private readonly voices: { saw: OscillatorNode; sq: OscillatorNode; gain: GainNode }[] = [];
  private readonly washFilter: BiquadFilterNode;
  private readonly washGain: GainNode;
  private readonly windFilter: BiquadFilterNode;
  private readonly windGain: GainNode;
  private readonly noise: AudioBuffer;
  private started = false;

  constructor(volume: number) {
    const ctx = this.ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    this.master = gain(ctx, volume, comp);

    this.motorFilter = ctx.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.Q.value = 0.9;
    this.motorFilter.connect(this.master);
    for (let i = 0; i < 4; i++) {
      const g = gain(ctx, 0, this.motorFilter);
      const saw = ctx.createOscillator();
      saw.type = 'sawtooth';
      saw.connect(g);
      const sq = ctx.createOscillator();
      sq.type = 'square';
      gain(ctx, 0.22, g, sq);
      this.voices.push({ saw, sq, gain: g });
    }

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.washGain = gain(ctx, 0, this.master);
    this.washFilter = ctx.createBiquadFilter();
    this.washFilter.type = 'bandpass';
    this.washFilter.Q.value = 0.8;
    this.washFilter.connect(this.washGain);

    this.windGain = gain(ctx, 0, this.master);
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.connect(this.windGain);

    const unlock = () => this.start();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  /** True once the browser has let audio start. */
  get running(): boolean {
    return this.ctx.state === 'running';
  }

  setVolume(v: number): void {
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /**
   * Per-frame update.
   * @param motors per-motor speed 0..1 (all 0 when disarmed)
   * @param airspeed m/s
   */
  update(motors: readonly number[], airspeed: number): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    let avg = 0;
    this.voices.forEach((v, i) => {
      const m = motors[i] ?? 0;
      avg += m / 4;
      const rot = cfg.rotHzMin + (cfg.rotHzMax - cfg.rotHzMin) * m;
      v.saw.frequency.setTargetAtTime(rot * cfg.blades, t, GLIDE);
      v.sq.frequency.setTargetAtTime(rot, t, GLIDE);
      v.gain.gain.setTargetAtTime(m > 0 ? 0.035 + 0.11 * m : 0, t, GLIDE);
    });
    this.motorFilter.frequency.setTargetAtTime(900 + 5500 * avg, t, GLIDE);
    this.washFilter.frequency.setTargetAtTime(350 + 2200 * avg, t, GLIDE);
    this.washGain.gain.setTargetAtTime(avg > 0 ? 0.05 + 0.4 * avg ** 1.5 : 0, t, GLIDE);
    const w = Math.min(1, airspeed / cfg.windFullSpeed);
    this.windFilter.frequency.setTargetAtTime(300 + 1400 * w, t, GLIDE);
    this.windGain.gain.setTargetAtTime(0.35 * w * w, t, 0.1);
  }

  /** Impact: a burst of crunching noise and a low thump, scaled by `strength` 0..1. */
  impact(strength: number): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const s = Math.min(1, strength);
    const src = this.noiseSource();
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800 + 2500 * s;
    const g = gain(this.ctx, 0, this.master);
    src.connect(f).connect(g);
    g.gain.setValueAtTime(0.9 * s, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15 + 0.5 * s);
    src.start(t);
    src.stop(t + 0.8);

    const thump = this.ctx.createOscillator();
    thump.frequency.setValueAtTime(90, t);
    thump.frequency.exponentialRampToValueAtTime(30, t + 0.3);
    const tg = gain(this.ctx, 0, this.master, thump);
    tg.gain.setValueAtTime(0.8 * s, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    thump.start(t);
    thump.stop(t + 0.4);
  }

  /** Short flight-controller style beeps. */
  beep(kind: 'arm' | 'disarm' | 'gate' | 'lap' | 'error'): void {
    if (!this.started) return;
    const seq: Record<typeof kind, [number, number][]> = {
      arm: [[880, 0.09], [1320, 0.14]],
      disarm: [[1320, 0.09], [880, 0.14]],
      gate: [[1760, 0.07]],
      lap: [[1320, 0.08], [1760, 0.08], [2350, 0.16]],
      error: [[220, 0.18]],
    };
    let t = this.ctx.currentTime;
    for (const [freq, dur] of seq[kind]) {
      const o = this.ctx.createOscillator();
      o.type = kind === 'error' ? 'square' : 'sine';
      o.frequency.value = freq;
      const g = gain(this.ctx, 0, this.master, o);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t);
      o.stop(t + dur + 0.02);
      t += dur + 0.03;
    }
  }

  private start(): void {
    if (this.started) {
      void this.ctx.resume();
      return;
    }
    this.started = true;
    void this.ctx.resume();
    for (const v of this.voices) {
      v.saw.start();
      v.sq.start();
    }
    const wash = this.noiseSource();
    wash.connect(this.washFilter);
    wash.start();
    const wind = this.noiseSource();
    wind.connect(this.windFilter);
    wind.start(this.ctx.currentTime, 0.7); // offset so wind and wash aren't the same noise
  }

  private noiseSource(): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    return src;
  }
}

/** Create a gain node at `value` feeding `to`, optionally with `from` feeding it. */
function gain(ctx: AudioContext, value: number, to: AudioNode, from?: AudioNode): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  g.connect(to);
  from?.connect(g);
  return g;
}
