import { config } from '../config';
import { mixer } from './mixer';

const cfg = config.audio;
/** Smoothing time constant for continuous sound parameters (s). */
const GLIDE = 0.04;
/** Time constant (s) for smoothing the motor commands before they set the pitch. */
const MOTOR_SMOOTH = 0.06;

/**
 * Synthesized FPV quad sound, built from Web Audio nodes:
 *
 *   4 motor voices → lowpass (opens gently with throttle) ─┐
 *                                                          ├─ motor volume ─┐
 *   prop-wash noise ───────────────────────────────────────┘                ├─ master volume → compressor → speakers
 *   wind noise (rises with airspeed) ───────────────────────────────────────┘
 *
 * Each motor voice is a triangle wave at the blade-pass frequency (rotation
 * × 3, the whine) plus a sine at the rotation frequency (the hum). Triangles
 * and sines have few harsh overtones, and the lowpass stays fairly closed, so
 * the sound is a smooth hum rather than a buzz. Motors change speed
 * independently as the quad rolls, flips and yaws, which gives the warble.
 *
 * Browsers only allow sound after a click or key press on the page (a gamepad
 * button doesn't count), so audio starts on the first click or key.
 */
export class DroneSound {
  private readonly ctx = mixer.ctx;
  private readonly master: GainNode;
  private readonly motorFilter: BiquadFilterNode;
  private readonly motorBus: GainNode;
  private readonly voices: { whine: OscillatorNode; hum: OscillatorNode; gain: GainNode }[] = [];
  private readonly washFilter: BiquadFilterNode;
  private readonly washGain: GainNode;
  private readonly windFilter: BiquadFilterNode;
  private readonly windGain: GainNode;
  private readonly noise: AudioBuffer;
  /** The helicopter's rotor: band-passed noise chopped by a square-wave LFO at the blade rate. */
  private readonly heliGain: GainNode;
  /** Car engine: see setEngine. */
  private readonly engine: {
    out: GainNode;
    filter: BiquadFilterNode;
    tone: OscillatorNode;
    crank: OscillatorNode;
    pulse: OscillatorNode;
    exhaust: GainNode;
    exhaustFilter: BiquadFilterNode;
    tyres: GainNode;
    tyreFilter: BiquadFilterNode;
    screech: GainNode;
    screechFilter: BiquadFilterNode;
  };
  private readonly heliFilter: BiquadFilterNode;
  private readonly heliChop: GainNode;
  private started = false;
  /** How loud the car engine is right now (0 when not driving), for the mix. */
  private engineMix = 0;
  /** Smoothed motor speeds, and when they were last updated (ms). */
  private readonly smoothed: number[] = [];
  private lastUpdate = performance.now();

  constructor(volume: number, motorVolume: number) {
    const ctx = this.ctx;
    // Gentle glue compression on the effects; the mixer's limiter catches the peaks.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    comp.connect(mixer.sfx);
    this.master = gain(ctx, volume, comp);
    this.motorBus = gain(ctx, motorVolume, this.master);

    this.motorFilter = ctx.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.Q.value = 0.5;
    this.motorFilter.connect(this.motorBus);
    for (let i = 0; i < 4; i++) {
      const g = gain(ctx, 0, this.motorFilter);
      const whine = ctx.createOscillator();
      whine.type = 'triangle';
      whine.connect(g);
      const hum = ctx.createOscillator();
      hum.type = 'sine';
      gain(ctx, 0.6, g, hum);
      this.voices.push({ whine, hum, gain: g });
    }

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.washGain = gain(ctx, 0, this.motorBus);
    this.washFilter = ctx.createBiquadFilter();
    this.washFilter.type = 'bandpass';
    this.washFilter.Q.value = 0.8;
    this.washFilter.connect(this.washGain);

    this.windGain = gain(ctx, 0, this.master);
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.connect(this.windGain);

    this.heliGain = gain(ctx, 0, this.master);
    this.heliChop = gain(ctx, 0.55, this.heliGain);
    this.heliFilter = ctx.createBiquadFilter();
    this.heliFilter.type = 'bandpass';
    this.heliFilter.frequency.value = 180;
    this.heliFilter.Q.value = 1.1;
    this.heliFilter.connect(this.heliChop);

    this.engine = this.buildEngine();

    const unlock = () => this.start();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    // A click on the boot screen (before this existed) already counts: start now if there was one.
    if (navigator.userActivation?.hasBeenActive) this.start();
  }

  /** True once the browser has let audio start. */
  get running(): boolean {
    return this.ctx.state === 'running';
  }

  setVolume(v: number): void {
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** Motor and prop-wash level, relative to the master volume. */
  setMotorVolume(v: number): void {
    this.motorBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /**
   * Per-frame update.
   * @param motors per-motor speed 0..1 (all 0 when disarmed)
   * @param airspeed m/s
   */
  update(motors: readonly number[], airspeed: number): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    // The flight controller's motor commands twitch from one physics step to
    // the next; heard raw, frame by frame, that's a jittery buzz. Smooth them
    // first (about 60 ms), as a real motor's inertia does.
    const now = performance.now();
    const k = Math.min(1, (now - this.lastUpdate) / 1000 / MOTOR_SMOOTH);
    this.lastUpdate = now;
    let avg = 0;
    this.voices.forEach((v, i) => {
      const m = (this.smoothed[i] = (this.smoothed[i] ?? 0) + ((motors[i] ?? 0) - (this.smoothed[i] ?? 0)) * k);
      avg += m / 4;
      const rot = cfg.rotHzMin + (cfg.rotHzMax - cfg.rotHzMin) * m;
      v.whine.frequency.setTargetAtTime(rot * cfg.blades, t, GLIDE);
      v.hum.frequency.setTargetAtTime(rot, t, GLIDE);
      v.gain.gain.setTargetAtTime(m > 0 ? 0.03 + 0.08 * m : 0, t, GLIDE);
    });
    this.motorFilter.frequency.setTargetAtTime(500 + 1800 * avg, t, GLIDE);
    this.washFilter.frequency.setTargetAtTime(250 + 1200 * avg, t, GLIDE);
    this.washGain.gain.setTargetAtTime(avg > 0 ? 0.03 + 0.22 * avg ** 1.5 : 0, t, GLIDE);
    const w = Math.min(1, airspeed / cfg.windFullSpeed);
    this.windFilter.frequency.setTargetAtTime(300 + 1400 * w, t, GLIDE);
    this.windGain.gain.setTargetAtTime(0.35 * w * w, t, 0.1);
  }

  /**
   * Helicopter rotor loudness from its distance (m), or null when there is
   * none flying (it gets quieter, and duller, with distance).
   */
  setHelicopter(distance: number | null): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const near = distance === null || !Number.isFinite(distance) ? 0 : 1 / (1 + (distance / 70) ** 2);
    // While driving, the rotor sits back a little and higher up, above the
    // engine's note, so the two don't blur into one drone.
    const e = this.engineMix;
    this.heliGain.gain.setTargetAtTime(0.9 * near * (1 - 0.35 * e), t, 0.15);
    const pitch = distance === null ? 180 : 140 + 200 / (1 + distance / 60);
    this.heliFilter.frequency.setTargetAtTime(pitch * (1 + 0.6 * e), t, 0.2);
    mixer.duck(e, near);
  }

  /**
   * The car's engine: `revs` 0 (idle) to 1 (redline), `load` 0–1 (how hard
   * it's being pushed: louder and brighter on the throttle). Null switches it off.
   */
  setEngine(revs: number | null, load = 0, speed = 0, skid = 0): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const e = this.engine;
    this.engineMix = revs === null ? 0 : 0.6 + 0.25 * revs + 0.15 * load;
    if (revs === null) {
      e.out.gain.setTargetAtTime(0, t, 0.08);
      e.tyres.gain.setTargetAtTime(0, t, 0.08);
      e.screech.gain.setTargetAtTime(0, t, 0.05);
      return;
    }
    // Tyre squeal while sliding: a narrow band of noise that rises in pitch as the slide gets worse.
    e.screech.gain.setTargetAtTime(0.16 * skid, t, 0.04);
    e.screechFilter.frequency.setTargetAtTime(1300 + 900 * skid, t, 0.05);
    // A six-cylinder fires three times per crank turn: 900 rpm idle → 45 Hz,
    // 7200 rpm redline → 360 Hz.
    const rpm = 900 + revs * 6300;
    const fire = (rpm / 60) * 3;
    e.tone.frequency.setTargetAtTime(fire, t, 0.04);
    e.crank.frequency.setTargetAtTime(fire / 3, t, 0.04);
    e.pulse.frequency.setTargetAtTime(fire, t, 0.04);
    // Muffled at idle and off the throttle, opening up as it's pushed.
    e.filter.frequency.setTargetAtTime(180 + revs * 900 + load * 700, t, 0.06);
    e.out.gain.setTargetAtTime(0.1 + 0.06 * revs + 0.08 * load, t, 0.06);
    e.exhaust.gain.setTargetAtTime(0.02 + 0.1 * load * (0.4 + revs), t, 0.06);
    e.exhaustFilter.frequency.setTargetAtTime(fire * 2, t, 0.04);
    // Tyre roar: low rumble that grows with road speed.
    const v = Math.min(1, Math.abs(speed) / 60);
    e.tyres.gain.setTargetAtTime(0.12 * v * v, t, 0.1);
    e.tyreFilter.frequency.setTargetAtTime(250 + 500 * v, t, 0.1);
  }

  /**
   * The engine voice. A real engine's note is its firing rate plus a few
   * harmonics that fall away quickly, a deeper "burble" at crank speed, and a
   * breathy exhaust whose noise is chopped by each firing pulse. All of it is
   * low-passed, which is most of what stops it sounding like a buzzer.
   */
  private buildEngine(): DroneSound['engine'] {
    const ctx = this.ctx;
    const out = gain(ctx, 0, this.motorBus);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    filter.connect(out);
    // Body of the note: harmonics 1–8, falling off steeply, odd ones a touch stronger.
    const real = new Float32Array(9);
    const imag = new Float32Array(9);
    for (let n = 1; n < 9; n++) imag[n] = (n % 2 ? 1 : 0.6) / n ** 1.6;
    const tone = ctx.createOscillator();
    tone.setPeriodicWave(ctx.createPeriodicWave(real, imag));
    gain(ctx, 0.55, filter, tone);
    const crank = ctx.createOscillator();
    crank.type = 'sine';
    gain(ctx, 0.35, filter, crank);
    // Exhaust: band-passed noise, its level throbbing with the firing pulse.
    const exhaustFilter = ctx.createBiquadFilter();
    exhaustFilter.type = 'bandpass';
    exhaustFilter.Q.value = 1.2;
    const exhaust = gain(ctx, 0, filter);
    const chop = gain(ctx, 0.5, exhaust, exhaustFilter);
    const pulse = ctx.createOscillator();
    pulse.type = 'sine';
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    pulse.connect(depth).connect(chop.gain);
    const tyreFilter = ctx.createBiquadFilter();
    tyreFilter.type = 'lowpass';
    const tyres = gain(ctx, 0, this.motorBus, tyreFilter);
    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.Q.value = 9;
    const screech = gain(ctx, 0, this.motorBus, screechFilter);
    return { out, filter, tone, crank, pulse, exhaust, exhaustFilter, tyres, tyreFilter, screech, screechFilter };
  }

  /**
   * A man's whimper (three shaky falling cries, "uh-uh-uhhh") with a small
   * dog's two sharp yelps over the top, quieter the further away.
   */
  whimper(distance: number): void {
    if (!this.started) return;
    const ctx = this.ctx;
    const level = 0.5 / (1 + distance / 30);
    const cry = (start: number, len: number, from: number, to: number, type: OscillatorType, formant: number, peak: number) => {
      const t = ctx.currentTime + start;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + len);
      // Wobble: a quick vibrato makes it sound shaky rather than synthetic.
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 7 + Math.random() * 2;
      const depth = ctx.createGain();
      depth.gain.value = from * 0.035;
      lfo.connect(depth).connect(osc.frequency);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = formant;
      bp.Q.value = 1.4;
      osc.connect(bp);
      const g = gain(ctx, 0, this.master, bp);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level * peak, t + 0.03);
      g.gain.setValueAtTime(level * peak, t + len * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + len + 0.05);
      lfo.stop(t + len + 0.05);
    };
    // The man: three falling cries, the last longest.
    cry(0.1, 0.22, 560, 430, 'sawtooth', 950, 1);
    cry(0.38, 0.22, 540, 410, 'sawtooth', 900, 1);
    cry(0.68, 0.6, 520, 330, 'sawtooth', 850, 1.1);
    // The dog: two high yelps.
    cry(0, 0.12, 1500, 800, 'triangle', 1300, 0.9);
    cry(0.2, 0.16, 1400, 650, 'triangle', 1200, 0.8);
  }

  /**
   * A man shouting "Oi!": a buzzy voice (sawtooth at a raised pitch) through
   * two vowel formants that glide from "o" (F1 ≈ 570, F2 ≈ 840 Hz) to "i"
   * (F1 ≈ 300, F2 ≈ 2200 Hz), with the pitch rising then falling like a shout.
   */
  oi(distance: number): void {
    if (!this.started) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.05;
    const len = 0.42;
    const level = 0.7 / (1 + distance / 30);
    const voice = ctx.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(165, t);
    voice.frequency.linearRampToValueAtTime(205, t + 0.12);
    voice.frequency.exponentialRampToValueAtTime(140, t + len);
    const out = gain(ctx, 0, this.master);
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(level, t + 0.03);
    out.gain.setValueAtTime(level, t + len * 0.55);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const formant = (from: number, to: number, q: number, amount: number) => {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = q;
      bp.frequency.setValueAtTime(from, t);
      bp.frequency.setValueAtTime(from, t + 0.14);
      bp.frequency.exponentialRampToValueAtTime(to, t + 0.3);
      voice.connect(bp);
      gain(ctx, amount, out, bp);
    };
    formant(570, 300, 6, 1.6);
    formant(840, 2200, 8, 1.1);
    formant(2500, 3000, 8, 0.4);
    voice.start(t);
    voice.stop(t + len + 0.05);
  }

  /** A distant rifle shot: a short, bright pop that arrives late and quiet the further away it is. */
  gunshot(distance: number): void {
    if (!this.started) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + distance / 343;
    const level = 0.35 / (1 + distance / 25);
    const src = this.noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900 + 1500 / (1 + distance / 50);
    bp.Q.value = 0.7;
    src.connect(bp);
    const g = gain(ctx, 0, this.master, bp);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09 + distance / 2000);
    src.start(t, Math.random() * 1.5);
    src.stop(t + 0.2 + distance / 2000);
  }

  /**
   * Your own rifle (or another player's, `distance` m away): a sharp supersonic
   * crack, a punchy low thump from the muzzle, a mid-range body and a slapback
   * echo off the buildings. Close up it's loud and chesty; far off it thins to
   * a pop with the echo trailing after. `heavy`: the calibre, from a snappy
   * SMG (0.7) through the carbine (1) to the deep boom of a shotgun or a
   * long-range rifle (1.5 and up): lower, longer and heard further off.
   */
  rifleShot(distance = 0, suppressed = false, heavy = 1): void {
    if (!this.started) return;
    if (suppressed) {
      this.suppressedShot(distance, heavy);
      return;
    }
    const ctx = this.ctx;
    const t = ctx.currentTime + distance / 343;
    const near = 1 / (1 + distance / (30 * heavy));
    const deep = Math.sqrt(heavy);
    // Crack: bright noise, very short.
    const crack = this.noiseSource();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = (2200 - 1400 * (1 - near)) / deep;
    crack.connect(hp);
    const cg = gain(ctx, 0, this.master, hp);
    cg.gain.setValueAtTime(0, t);
    cg.gain.linearRampToValueAtTime(Math.min(0.85, 0.75 * near * deep), t + 0.002);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05 * deep);
    crack.start(t, Math.random() * 1.5);
    crack.stop(t + 0.08);
    // Body: mid noise with a quick decay.
    const body = this.noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (700 + 500 * near) / heavy;
    bp.Q.value = 0.9;
    body.connect(bp);
    const bg = gain(ctx, 0, this.master, bp);
    bg.gain.setValueAtTime(0, t);
    bg.gain.linearRampToValueAtTime(0.6 * near + 0.08, t + 0.004);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16 * heavy + distance / 1500);
    body.start(t, Math.random() * 1.5);
    body.stop(t + 0.3 * heavy + distance / 1500);
    // Thump: a falling sine kick you feel more than hear.
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(150 / deep, t);
    thump.frequency.exponentialRampToValueAtTime(42 / deep, t + 0.1 * deep);
    const tg = gain(ctx, 0, this.master, thump);
    tg.gain.setValueAtTime(0, t);
    tg.gain.linearRampToValueAtTime(Math.min(1, 0.9 * near * near * deep), t + 0.004);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.14 * heavy);
    thump.start(t);
    thump.stop(t + 0.16 * heavy + 0.02);
    // Echo off the street: a softer, duller repeat.
    const echo = this.noiseSource();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    echo.connect(lp);
    const eg = gain(ctx, 0, this.master, lp);
    const te = t + 0.09 + Math.random() * 0.05;
    eg.gain.setValueAtTime(0, te);
    eg.gain.linearRampToValueAtTime((0.12 + 0.05 * near) * deep, te + 0.01);
    eg.gain.exponentialRampToValueAtTime(0.0001, te + 0.45 * heavy);
    echo.start(te, Math.random() * 1.5);
    echo.stop(te + 0.5 * heavy + 0.02);
  }

  /**
   * Suppressed: no crack at the muzzle, a dull "thwap" and the mechanical
   * clatter of the bolt; far off, just a faint snap of the round going by.
   */
  private suppressedShot(distance: number, heavy = 1): void {
    const ctx = this.ctx;
    const t = ctx.currentTime + distance / 343;
    const near = 1 / (1 + distance / (12 * heavy));
    const src = this.noiseSource();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1500 / Math.sqrt(heavy);
    src.connect(lp);
    const g = gain(ctx, 0, this.master, lp);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(Math.min(0.6, 0.45 * near * Math.sqrt(heavy)), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src.start(t, Math.random() * 1.5);
    src.stop(t + 0.12);
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(110, t);
    thump.frequency.exponentialRampToValueAtTime(45, t + 0.08);
    const tg = gain(ctx, 0, this.master, thump);
    tg.gain.setValueAtTime(0, t);
    tg.gain.linearRampToValueAtTime(0.45 * near * near, t + 0.004);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    thump.start(t);
    thump.stop(t + 0.12);
    // The bolt cycling (only heard close by).
    if (distance < 8) {
      const bolt = this.noiseSource();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200;
      bp.Q.value = 4;
      bolt.connect(bp);
      const bg = gain(ctx, 0, this.master, bp);
      bg.gain.setValueAtTime(0.22 * near, t + 0.012);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      bolt.start(t + 0.012, Math.random() * 1.5);
      bolt.stop(t + 0.06);
    }
  }

  /**
   * Changing magazines: the release click and the magazine sliding out, the
   * old one hitting the ground (a heavier thud for a drum), the new one
   * scraping into the well, the click as it seats, and the bolt slamming
   * home (from empty).
   */
  reload(stage: 'release' | 'drop' | 'dropHeavy' | 'insert' | 'seat' | 'bolt' | 'boltOpen' | 'boltClose'): void {
    if (!this.started) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const noise = (start: number, len: number, type: BiquadFilterType, freq: number, q: number, level: number, attack = 0.002) => {
      const src = this.noiseSource();
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      src.connect(f);
      const g = gain(ctx, 0, this.master, f);
      g.gain.setValueAtTime(0, t + start);
      g.gain.linearRampToValueAtTime(level, t + start + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + start + len);
      src.start(t + start, Math.random() * 1.5);
      src.stop(t + start + len + 0.02);
    };
    const tone = (start: number, freq: number, len: number, level: number, type: OscillatorType = 'triangle') => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, t + start);
      o.frequency.exponentialRampToValueAtTime(freq * 0.7, t + start + len);
      const g = gain(ctx, 0, this.master, o);
      g.gain.setValueAtTime(level, t + start);
      g.gain.exponentialRampToValueAtTime(0.0001, t + start + len);
      o.start(t + start);
      o.stop(t + start + len + 0.02);
    };
    switch (stage) {
      case 'release':
        this.gunClick(1.1, 0.4);
        noise(0.02, 0.12, 'bandpass', 1800, 2, 0.12, 0.03); // sliding out of the well
        break;
      case 'drop':
        noise(0, 0.08, 'lowpass', 900, 0.7, 0.18);
        tone(0, 380, 0.09, 0.06);
        noise(0.09, 0.05, 'lowpass', 1200, 0.7, 0.07); // bounce
        break;
      case 'dropHeavy':
        noise(0, 0.14, 'lowpass', 600, 0.7, 0.26);
        tone(0, 160, 0.16, 0.12, 'sine');
        break;
      case 'insert':
        noise(0, 0.11, 'bandpass', 2400, 1.5, 0.14, 0.04);
        break;
      case 'seat':
        this.gunClick(0.95, 0.55);
        noise(0.005, 0.05, 'lowpass', 700, 0.7, 0.2); // palm slap
        break;
      case 'boltOpen':
        // Bolt-action: lifted and drawn back, the empty case tinkling away.
        this.gunClick(0.8, 0.4);
        noise(0.03, 0.1, 'bandpass', 1600, 1.5, 0.18, 0.03);
        tone(0.14, 3100, 0.12, 0.035);
        tone(0.2, 2600, 0.1, 0.025);
        break;
      case 'boltClose':
        noise(0, 0.08, 'bandpass', 1900, 1.5, 0.16, 0.02);
        this.gunClick(1.2, 0.55);
        break;
      case 'bolt':
        this.gunClick(1.35, 0.6);
        noise(0, 0.06, 'bandpass', 1400, 1.2, 0.35);
        tone(0.004, 900, 0.08, 0.08);
        break;
    }
  }

  /** A metallic click (reload stages and the dry trigger): `pitch` sets how high and bright it is. */
  gunClick(pitch = 1, level = 0.35): void {
    if (!this.started) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = this.noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600 * pitch;
    bp.Q.value = 6;
    src.connect(bp);
    const g = gain(ctx, 0, this.master, bp);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    src.start(t, Math.random() * 1.5);
    src.stop(t + 0.06);
    const ping = ctx.createOscillator();
    ping.type = 'triangle';
    ping.frequency.value = 1900 * pitch;
    const pg = gain(ctx, 0, this.master, ping);
    pg.gain.setValueAtTime(level * 0.25, t);
    pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    ping.start(t);
    ping.stop(t + 0.08);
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

  /**
   * An explosion: a roar of noise whose brightness falls away (lowpass sweeping
   * down), a deep sub-bass boom, and a sharp crack at the start. `size` is the
   * fireball radius (m): bigger booms are lower and longer. `level` 0..1 for
   * distance.
   */
  explosion(size: number, level = 1): void {
    if (!this.started || level <= 0.01) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const s = Math.min(1, Math.max(0.1, size / 6));
    const tail = 0.5 + 2.2 * s;

    const roar = this.noiseSource();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(5000 - 2500 * s, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + tail);
    const rg = gain(ctx, 0, this.master);
    roar.connect(lp).connect(rg);
    rg.gain.setValueAtTime(0.0001, t);
    rg.gain.exponentialRampToValueAtTime(1.1 * level, t + 0.008);
    rg.gain.exponentialRampToValueAtTime(0.0001, t + tail);
    roar.start(t, Math.random());
    roar.stop(t + tail + 0.1);

    const boom = ctx.createOscillator();
    boom.frequency.setValueAtTime(70 - 25 * s, t);
    boom.frequency.exponentialRampToValueAtTime(22, t + 0.4 + s);
    const bg = gain(ctx, 0, this.master, boom);
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(1.0 * level, t + 0.01);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.5 + 1.2 * s);
    boom.start(t);
    boom.stop(t + 0.6 + 1.2 * s);

    const crack = this.noiseSource();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2200;
    const cg = gain(ctx, 0, this.master);
    crack.connect(hp).connect(cg);
    cg.gain.setValueAtTime(0.7 * level, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    crack.start(t, Math.random());
    crack.stop(t + 0.15);
  }

  /**
   * Metal crumpling in a car crash: a harsh mid-range crunch, a low boom from
   * the body panels and a few broken-glass tinkles on the hardest hits.
   */
  crunch(level: number): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const s = Math.min(1, level);
    const src = this.noiseSource();
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(900 + 600 * s, t);
    band.frequency.exponentialRampToValueAtTime(380, t + 0.35);
    band.Q.value = 1.6;
    const g = gain(this.ctx, 0, this.master);
    src.connect(band).connect(g);
    // Two or three quick crumples, then it dies away.
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9 * s, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.25 * s, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.6 * s, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3 + 0.35 * s);
    src.start(t, Math.random());
    src.stop(t + 0.8);
    const boom = this.ctx.createOscillator();
    boom.type = 'triangle';
    boom.frequency.setValueAtTime(70, t);
    boom.frequency.exponentialRampToValueAtTime(38, t + 0.4);
    const bg = gain(this.ctx, 0, this.master, boom);
    bg.gain.setValueAtTime(0.7 * s, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    boom.start(t);
    boom.stop(t + 0.5);
    if (s < 0.5) return;
    for (let i = 0; i < 6; i++) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 3200 + Math.random() * 4200;
      const at = t + 0.04 + Math.random() * 0.35;
      const tg = gain(this.ctx, 0, this.master, o);
      tg.gain.setValueAtTime(0.0001, at);
      tg.gain.exponentialRampToValueAtTime(0.06 * s, at + 0.003);
      tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.08 + Math.random() * 0.1);
      o.start(at);
      o.stop(at + 0.25);
    }
  }

  /** A steel target ringing from a hit: a bright, inharmonic ping that rings out (quieter far off). */
  ding(level: number): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    for (const [freq, amp, dur] of [[1240, 0.22, 0.9], [2930, 0.1, 0.5], [4410, 0.05, 0.3]] as const) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * (0.98 + Math.random() * 0.04);
      const g = gain(this.ctx, 0, this.master, o);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp * level, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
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
      v.whine.start();
      v.hum.start();
    }
    const e = this.engine;
    for (const o of [e.tone, e.crank, e.pulse]) o.start();
    const exhaustNoise = this.noiseSource();
    exhaustNoise.connect(e.exhaustFilter);
    exhaustNoise.start(this.ctx.currentTime, 0.3);
    const road = this.noiseSource();
    road.connect(e.tyreFilter);
    road.start(this.ctx.currentTime, 1.7);
    const squeal = this.noiseSource();
    squeal.connect(e.screechFilter);
    squeal.start(this.ctx.currentTime, 0.9);
    const wash = this.noiseSource();
    wash.connect(this.washFilter);
    wash.start();
    const wind = this.noiseSource();
    wind.connect(this.windFilter);
    wind.start(this.ctx.currentTime, 0.7); // offset so wind and wash aren't the same noise
    const rotor = this.noiseSource();
    rotor.connect(this.heliFilter);
    rotor.start(this.ctx.currentTime, 1.3);
    // Blade slap: about 17 Hz (four blades at ~260 rpm), as a square wave so it chops hard.
    const lfo = this.ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 17;
    const depth = this.ctx.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth);
    depth.connect(this.heliChop.gain);
    lfo.start();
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
