/*
 * The soundtrack: an original electronic track (140 BPM, F minor) built from
 * Web Audio oscillators and noise as it plays. Nothing is sampled.
 *
 * Arrangement, in bars, looping back to the first build after the second drop:
 *   intro   8  filtered arpeggio opening up, pads, hats, then a four-to-the-floor kick
 *   build   4  snare roll speeding up, a noise riser, the kick dropping out
 *   drop    8  half-time drums, wobble bass (filter swept by a tempo-synced LFO), sub
 *   break   4  pads and arpeggio, no kick
 *   build   4
 *   drop2   8  heavier: faster wobbles, offbeat chord stabs, busier kick
 *
 * Notes are scheduled a little ahead of time from a timer (the usual Web Audio
 * lookahead scheduler), so timing stays tight even if a frame runs long.
 */

type Section = 'intro' | 'build' | 'drop' | 'break' | 'drop2';

const BPM = 140;
const STEP = 60 / BPM / 4; // one sixteenth note (s)
const LOOKAHEAD = 0.15;
const TICK_MS = 25;
const SONG: { name: Section; bars: number }[] = [
  { name: 'intro', bars: 8 },
  { name: 'build', bars: 4 },
  { name: 'drop', bars: 8 },
  { name: 'break', bars: 4 },
  { name: 'build', bars: 4 },
  { name: 'drop2', bars: 8 },
];
/** Where the song loops back to (in bars): the first build. */
const LOOP_TO = 8;
const TOTAL_BARS = SONG.reduce((n, s) => n + s.bars, 0);

/** Chords, one per bar in a 4-bar cycle: Fm, D♭, A♭, E♭ (MIDI notes). */
const CHORDS = [
  [53, 56, 60],
  [49, 53, 56],
  [56, 60, 63],
  [51, 55, 58],
];
/** Bass roots for the same bars, an octave or two down. */
const ROOTS = [29, 25, 32, 27];

/**
 * Wobble bass, one bar per pattern: [step, length in steps, semitones above
 * the root, LFO rate in wobbles per beat]. Rates of 2, 4 and 3 give eighths,
 * sixteenths and triplets.
 */
const WOBBLE: [number, number, number, number][][] = [
  [[0, 6, 0, 2], [6, 2, 12, 4], [8, 4, 0, 1], [12, 4, 7, 3]],
  [[0, 4, 0, 4], [4, 4, 0, 2], [8, 8, 3, 3]],
  [[0, 3, 0, 4], [3, 3, 12, 4], [6, 2, 0, 2], [8, 6, 5, 3], [14, 2, 12, 8]],
  [[0, 8, 0, 1], [8, 4, 10, 4], [12, 4, 12, 6]],
];

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

class Music {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private bus!: GainNode;
  private reverb!: ConvolverNode;
  private echo!: DelayNode;
  private noise!: AudioBuffer;
  private shaper!: WaveShaperNode;
  private bass!: { oscs: OscillatorNode[]; filter: BiquadFilterNode; lfo: OscillatorNode; depth: GainNode; amp: GainNode };
  private timer: number | null = null;
  private nextTime = 0;
  private step = 0;
  private volume = 0.5;
  private wanted = false;

  /** True while the music is meant to be on and the browser is letting it play. */
  get audible(): boolean {
    return this.wanted && this.ctx?.state === 'running';
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.ctx && this.wanted) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  /**
   * Start (or keep) playing from the top. The browser only allows sound after
   * a click or key press, so call this from one; until then it waits silently.
   */
  start(): void {
    const ctx = this.ensure();
    void ctx.resume();
    this.wanted = true;
    this.out.gain.cancelScheduledValues(ctx.currentTime);
    this.out.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.05);
    if (this.timer !== null) return;
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
  }

  /** Fade out over `fadeSec`, then stop scheduling notes. */
  stop(fadeSec = 1.2): void {
    if (!this.ctx || !this.wanted) return;
    this.wanted = false;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + fadeSec);
    window.setTimeout(() => {
      if (this.wanted || this.timer === null) return;
      window.clearInterval(this.timer);
      this.timer = null;
      this.bass.amp.gain.cancelScheduledValues(0);
      this.bass.amp.gain.value = 0;
    }, fadeSec * 1000 + 50);
  }

  /** Build the shared graph on first use: master, reverb and echo sends, and the always-on bass voice. */
  private ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(comp);
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.55;
    this.bus.connect(this.out);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // A plate-ish reverb from decaying noise, and a dotted-eighth echo.
    this.reverb = ctx.createConvolver();
    const ir = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length) ** 3;
    }
    this.reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    this.reverb.connect(wet).connect(this.bus);
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = STEP * 3;
    const fb = ctx.createGain();
    fb.gain.value = 0.35;
    const echoLow = ctx.createBiquadFilter();
    echoLow.frequency.value = 2500;
    this.echo.connect(echoLow).connect(fb).connect(this.echo);
    echoLow.connect(this.bus);

    // Distortion for the bass.
    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 3.5);
    }
    this.shaper.curve = curve;

    // The wobble bass: two detuned saws and a square an octave down, through a resonant
    // low-pass whose cutoff an LFO sweeps; then distortion. It's gated note by note.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 9;
    filter.frequency.value = 220;
    const mix = ctx.createGain();
    mix.gain.value = 0.32;
    mix.connect(filter);
    const oscs = (['sawtooth', 'sawtooth', 'square'] as const).map((type, i) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = i === 1 ? 9 : 0;
      o.connect(mix);
      o.start();
      return o;
    });
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    const depth = ctx.createGain();
    depth.gain.value = 1600;
    lfo.connect(depth).connect(filter.frequency);
    lfo.start();
    const amp = ctx.createGain();
    amp.gain.value = 0;
    filter.connect(this.shaper).connect(amp).connect(this.bus);
    this.bass = { oscs, filter, lfo, depth, amp };
    return ctx;
  }

  /** Schedule every sixteenth that falls inside the lookahead window. */
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    // If the tab was hidden and timers stalled, skip ahead rather than play a burst of catch-up notes.
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + LOOKAHEAD) {
      this.playStep(this.step, this.nextTime);
      this.step++;
      if (this.step >= TOTAL_BARS * 16) this.step = LOOP_TO * 16;
      this.nextTime += STEP;
    }
  }

  private playStep(step: number, t: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    let start = 0;
    let section: Section = 'intro';
    let length = 4;
    for (const sec of SONG) {
      if (bar < start + sec.bars) {
        section = sec.name;
        length = sec.bars;
        break;
      }
      start += sec.bars;
    }
    const inSection = bar - start;
    const chord = CHORDS[bar % 4]!;
    const root = ROOTS[bar % 4]!;

    switch (section) {
      case 'intro': {
        const open = (inSection + s / 16) / length;
        if (s === 0) this.pad(chord, t, 16 * STEP, 0.06 + open * 0.04);
        this.arp(chord, s, t, 500 + open * 3500, 0.05);
        if (inSection >= 2 && s % 4 === 2) this.hat(t, 0.05, false);
        if (inSection >= 4 && s % 4 === 0) this.kick(t, 0.8);
        if (inSection === length - 1 && s >= 12) this.snare(t, 0.2 + (s - 12) * 0.08, 0);
        break;
      }
      case 'build': {
        const k = (inSection * 16 + s) / (length * 16);
        if (s === 0) this.pad(chord, t, 16 * STEP, 0.07);
        this.arp(chord, s, t, 1500 + k * 5000, 0.04 + k * 0.03);
        if (inSection < 2 && s % 4 === 0) this.kick(t, 0.8);
        // Snare roll: quarters, eighths, sixteenths, then thirty-seconds, rising.
        const every = [4, 2, 1, 0.5][inSection] ?? 1;
        if (every >= 1 ? s % every === 0 : true) {
          this.snare(t, 0.15 + k * 0.45, k * 700);
          if (every < 1) this.snare(t + STEP / 2, 0.15 + k * 0.45, k * 700);
        }
        if (s === 0 && inSection === 0) this.riser(t, length * 16 * STEP);
        // A beat of silence before the drop.
        if (inSection === length - 1 && s === 15) this.bassOff(t);
        break;
      }
      case 'drop':
      case 'drop2': {
        const heavy = section === 'drop2';
        if (inSection === 0 && s === 0) this.impact(t);
        // Half-time: kick on 1 (and a pickup), snare on 3.
        if (s === 0 || s === 10 || (heavy && (s === 3 || s === 14))) this.kick(t, 1);
        if (s === 8) this.snare(t, 0.9, 0);
        if (heavy && s === 15 && bar % 2 === 1) this.snare(t, 0.4, 200);
        if (s % 2 === 0) this.hat(t, s % 4 === 2 ? 0.09 : 0.05, false);
        else if (Math.random() < 0.35) this.hat(t, 0.03, false);
        if (s === 14 && bar % 4 === 3) this.hat(t, 0.08, true);
        // Wobble bass, pattern by bar; drop2 doubles the wobble rate on the second half.
        for (const [at, len, semis, rate] of WOBBLE[bar % 4]!) {
          if (at !== s) continue;
          const r = heavy && s >= 8 ? rate * 2 : rate;
          this.wobble(root + 12 + semis, t, len * STEP, r);
        }
        if (s === 0 || s === 8) this.sub(root, t, 8 * STEP);
        if (heavy && (s === 6 || s === 14)) this.stab(chord, t);
        break;
      }
      case 'break': {
        if (s === 0) this.pad(chord, t, 16 * STEP, 0.1);
        this.arp(chord, s, t, 2500, 0.05);
        if (s % 4 === 2) this.hat(t, 0.04, false);
        if (s === 0 && inSection === 0) this.bassOff(t);
        break;
      }
    }
  }

  // ---- Instruments -------------------------------------------------------

  private env(g: GainNode, t: number, level: number, attack: number, decay: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private kick(t: number, level: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    this.env(g, t, level, 0.002, 0.35);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.4);
    this.noiseHit(t, 0.004, 0.02, 4000, 'highpass', level * 0.25, false);
  }

  private snare(t: number, level: number, lift: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(220 + lift * 0.3, t);
    o.frequency.exponentialRampToValueAtTime(140 + lift * 0.2, t + 0.08);
    const g = ctx.createGain();
    this.env(g, t, level * 0.5, 0.002, 0.12);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.2);
    this.noiseHit(t, 0.002, 0.18, 1800 + lift, 'bandpass', level, true);
  }

  private hat(t: number, level: number, open: boolean): void {
    this.noiseHit(t, 0.001, open ? 0.25 : 0.04, 8000, 'highpass', level, false);
  }

  private noiseHit(t: number, attack: number, decay: number, freq: number, type: BiquadFilterType, level: number, verb: boolean): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    this.env(g, t, Math.max(0.0002, level), attack, decay);
    src.connect(f).connect(g).connect(this.bus);
    if (verb) g.connect(this.reverb);
    src.start(t, Math.random() * 0.5);
    src.stop(t + attack + decay + 0.05);
  }

  /** Sixteenth-note arpeggio up and down the chord over two octaves: a bright pluck through a low-pass at `cutoff`. */
  private arp(chord: number[], s: number, t: number, cutoff: number, level: number): void {
    const ctx = this.ctx!;
    const order = [0, 1, 2, 3, 4, 5, 4, 3, 1, 2, 0, 3, 5, 4, 2, 1];
    const i = order[s]!;
    const note = chord[i % 3]! + 12 * Math.floor(i / 3) + 12;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = midi(note);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 4;
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.25), t + STEP * 1.5);
    const g = ctx.createGain();
    this.env(g, t, level, 0.003, STEP * 1.6);
    o.connect(f).connect(g).connect(this.bus);
    g.connect(this.echo);
    o.start(t);
    o.stop(t + STEP * 2);
  }

  /** Soft detuned-saw chord for a bar, swelling in and out. */
  private pad(chord: number[], t: number, dur: number, level: number): void {
    const ctx = this.ctx!;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.bus);
    g.connect(this.reverb);
    for (const n of chord) {
      for (const det of [-12, 12]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midi(n);
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }
  }

  /** Short supersaw chord stab, on the offbeat in the second drop. */
  private stab(chord: number[], t: number): void {
    const ctx = this.ctx!;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(5000, t);
    f.frequency.exponentialRampToValueAtTime(600, t + 0.2);
    const g = ctx.createGain();
    this.env(g, t, 0.09, 0.003, 0.22);
    f.connect(g).connect(this.bus);
    g.connect(this.reverb);
    for (const n of chord) {
      for (const det of [-18, 0, 18]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midi(n + 12);
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + 0.3);
      }
    }
  }

  /** One wobble-bass note: set the pitch and LFO rate (wobbles per beat), open the gate for `dur`. */
  private wobble(note: number, t: number, dur: number, perBeat: number): void {
    const b = this.bass;
    const f = midi(note);
    b.oscs[0]!.frequency.setValueAtTime(f, t);
    b.oscs[1]!.frequency.setValueAtTime(f, t);
    b.oscs[2]!.frequency.setValueAtTime(f / 2, t);
    b.lfo.frequency.setValueAtTime((perBeat * BPM) / 60, t);
    b.depth.gain.setValueAtTime(perBeat >= 4 ? 2200 : 1600, t);
    b.amp.gain.cancelScheduledValues(t);
    b.amp.gain.setValueAtTime(0.0001, t);
    b.amp.gain.exponentialRampToValueAtTime(0.5, t + 0.006);
    b.amp.gain.setValueAtTime(0.5, t + dur - 0.02);
    b.amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  private bassOff(t: number): void {
    this.bass.amp.gain.cancelScheduledValues(t);
    this.bass.amp.gain.setValueAtTime(0.0001, t);
  }

  /** Clean sine sub-bass under the wobble. */
  private sub(note: number, t: number, dur: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.value = midi(note);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
    g.gain.setValueAtTime(0.35, t + dur - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** White-noise riser and a rising saw over `dur`, into the drop. */
  private riser(t: number, dur: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(9000, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + dur * 0.97);
    g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(f).connect(g).connect(this.bus);
    g.connect(this.reverb);
    src.start(t);
    src.stop(t + dur);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(880, t + dur);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.05, t + dur * 0.97);
    og.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(og).connect(this.bus);
    o.start(t);
    o.stop(t + dur);
  }

  /** The hit at the top of a drop: a deep boom and a burst of noise into the reverb. */
  private impact(t: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 1.2);
    const g = ctx.createGain();
    this.env(g, t, 0.9, 0.005, 1.4);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 1.5);
    this.noiseHit(t, 0.002, 1.2, 3000, 'lowpass', 0.4, true);
  }
}

/** The one music player, shared by the boot screen and the game. */
export const music = new Music();
