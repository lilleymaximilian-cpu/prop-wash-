/*
 * The soundtrack: original electronic tracks built from Web Audio oscillators
 * and noise as they play. Nothing is sampled. The tracks themselves (tempo,
 * arrangement and what plays on each sixteenth) are in tracks.ts; this file is
 * the player and the instruments they play.
 *
 * Notes are scheduled a little ahead of time from a timer (the usual Web Audio
 * lookahead scheduler), so timing stays tight even if a frame runs long.
 *
 * Playlist: with "All tracks" chosen, each track plays for at least
 * PLAYLIST_SEC (finishing its current pass), then the next one starts.
 */

import { mixer } from './mixer';
import { TRACKS, type Track } from './tracks';

const LOOKAHEAD = 0.15;
const TICK_MS = 25;
const PLAYLIST_SEC = 150;

export const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

/** A power chord: root, fifth and octave (semitones). */
export const POWER = [0, 7, 12] as const;

export class Music {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private bus!: GainNode;
  private reverb!: ConvolverNode;
  private echo!: DelayNode;
  private noise!: AudioBuffer;
  private shaper!: WaveShaperNode;
  /** Guitar amps (built on first use; see amp()). */
  private amps: Partial<Record<'rhythm' | 'lead', GainNode>> = {};
  private bass!: { oscs: OscillatorNode[]; filter: BiquadFilterNode; lfo: OscillatorNode; depth: GainNode; amp: GainNode };
  private timer: number | null = null;
  private nextTime = 0;
  private step = 0;
  private volume = 0.5;
  private wanted = false;
  /** Which track is playing, and whether to move on to the next one (playlist). */
  private track: Track = TRACKS[0]!;
  private playlist = true;
  /** Seconds the current track has been playing. */
  private played = 0;
  /** Length of a sixteenth note at the current track's tempo (s). */
  stepSec = 60 / TRACKS[0]!.bpm / 4;
  /** Called when a new track starts (for a "now playing" line). */
  onTrack: ((name: string) => void) | null = null;

  /** True while the music is meant to be on and the browser is letting it play. */
  get audible(): boolean {
    return this.wanted && this.ctx?.state === 'running';
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.ctx && this.wanted) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  /**
   * Choose what plays: a track index, or null for all of them in turn.
   * If music is playing it switches straight away.
   */
  choose(index: number | null): void {
    this.playlist = index === null;
    const next = TRACKS[index ?? 0] ?? TRACKS[0]!;
    if (next === this.track && !this.playlist) return;
    if (this.timer !== null && this.ctx) this.begin(index === null ? this.track : next);
    else this.track = next;
  }

  /** Skip to the next track. */
  next(): void {
    const i = TRACKS.indexOf(this.track);
    this.begin(TRACKS[(i + 1) % TRACKS.length]!);
  }

  /** The playing track's name. */
  get nowPlaying(): string {
    return this.track.name;
  }

  /** Start `track` from its top on the next beat. */
  private begin(track: Track): void {
    this.track = track;
    this.stepSec = 60 / track.bpm / 4;
    this.step = 0;
    this.played = 0;
    if (!this.ctx) return;
    this.bassOff(Math.max(this.nextTime, this.ctx.currentTime));
    this.echo.delayTime.setValueAtTime(this.stepSec * 3, this.ctx.currentTime);
    this.onTrack?.(track.name);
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
    this.nextTime = ctx.currentTime + 0.1;
    this.begin(this.track);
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
    // Shares the effects' audio context, so the mixer can balance the two.
    const ctx = mixer.ctx;
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(mixer.music);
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
    this.echo.delayTime.value = this.stepSec * 3;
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
      const tr = this.track;
      tr.play(this, this.step, this.nextTime);
      this.step++;
      this.played += this.stepSec;
      this.nextTime += this.stepSec;
      if (this.step >= tr.bars * 16) {
        if (this.playlist && this.played >= PLAYLIST_SEC) this.next();
        else this.step = tr.loopTo * 16;
      }
    }
  }

  // ---- Instruments -------------------------------------------------------

  env(g: GainNode, t: number, level: number, attack: number, decay: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  /** Kick drum: a sine swooping from `from` down to `to` Hz, with a click on top. */
  kick(t: number, level: number, from = 160, to = 42, decay = 0.35): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + 0.12);
    const g = ctx.createGain();
    this.env(g, t, level, 0.002, decay);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + decay + 0.05);
    this.noiseHit(t, 0.004, 0.02, 4000, 'highpass', level * 0.25, false);
  }

  snare(t: number, level: number, lift: number): void {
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

  hat(t: number, level: number, open: boolean): void {
    this.noiseHit(t, 0.001, open ? 0.25 : 0.04, 8000, 'highpass', level, false);
  }

  noiseHit(t: number, attack: number, decay: number, freq: number, type: BiquadFilterType, level: number, verb: boolean): void {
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
  arp(chord: number[], s: number, t: number, cutoff: number, level: number): void {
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
    f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.25), t + this.stepSec * 1.5);
    const g = ctx.createGain();
    this.env(g, t, level, 0.003, this.stepSec * 1.6);
    o.connect(f).connect(g).connect(this.bus);
    g.connect(this.echo);
    o.start(t);
    o.stop(t + this.stepSec * 2);
  }

  /** Soft detuned-saw chord for a bar, swelling in and out. */
  pad(chord: number[], t: number, dur: number, level: number): void {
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
  stab(chord: number[], t: number): void {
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
  wobble(note: number, t: number, dur: number, perBeat: number): void {
    const b = this.bass;
    const f = midi(note);
    b.oscs[0]!.frequency.setValueAtTime(f, t);
    b.oscs[1]!.frequency.setValueAtTime(f, t);
    b.oscs[2]!.frequency.setValueAtTime(f / 2, t);
    b.lfo.frequency.setValueAtTime((perBeat * this.track.bpm) / 60, t);
    b.depth.gain.setValueAtTime(perBeat >= 4 ? 2200 : 1600, t);
    b.amp.gain.cancelScheduledValues(t);
    b.amp.gain.setValueAtTime(0.0001, t);
    b.amp.gain.exponentialRampToValueAtTime(0.5, t + 0.006);
    b.amp.gain.setValueAtTime(0.5, t + dur - 0.02);
    b.amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  bassOff(t: number): void {
    this.bass.amp.gain.cancelScheduledValues(t);
    this.bass.amp.gain.setValueAtTime(0.0001, t);
  }

  /** Clean sine sub-bass under the wobble. */
  sub(note: number, t: number, dur: number): void {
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
  riser(t: number, dur: number): void {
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
  impact(t: number): void {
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
  // ---- Instruments for the darker tracks ---------------------------------

  /**
   * "Rumble": the low, distorted, reverb-smeared thud that fills the gaps
   * between kicks in rumble techno. A low saw through a tight low-pass and the
   * distortion, half of it sent into the reverb.
   */
  rumble(note: number, t: number, level: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = midi(note);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(220, t);
    f.frequency.exponentialRampToValueAtTime(70, t + this.stepSec * 1.5);
    const g = ctx.createGain();
    this.env(g, t, level, 0.004, this.stepSec * 1.6);
    const drive = ctx.createWaveShaper();
    drive.curve = this.shaper.curve;
    const shaped = ctx.createGain();
    shaped.gain.value = 0.6;
    o.connect(f).connect(g).connect(drive).connect(shaped).connect(this.bus);
    g.connect(this.reverb);
    o.start(t);
    o.stop(t + this.stepSec * 2);
  }

  /** A deep war-drum tom: a pitched thump falling from `freq`, with a dull skin hit. */
  tom(t: number, freq: number, level: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + 0.35);
    const g = ctx.createGain();
    this.env(g, t, level, 0.003, 0.5);
    o.connect(g).connect(this.bus);
    g.connect(this.reverb);
    o.start(t);
    o.stop(t + 0.6);
    this.noiseHit(t, 0.002, 0.08, 900, 'lowpass', level * 0.4, false);
  }

  /** Hand clap: three quick noise bursts and a short room tail. */
  clap(t: number, level: number): void {
    for (const d of [0, 0.011, 0.023]) this.noiseHit(t + d, 0.001, d === 0.023 ? 0.16 : 0.012, 1400, 'bandpass', level, d === 0.023);
  }

  /**
   * Squelchy low synth line: a saw through a very resonant low-pass whose
   * cutoff snaps open and closes over the note. `accent` (0–1) opens it further.
   */
  acid(note: number, t: number, steps: number, cutoff: number, accent: number, level: number): void {
    const ctx = this.ctx!;
    const dur = steps * this.stepSec;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = midi(note);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 14;
    const top = cutoff * (1 + 2.5 * accent);
    f.frequency.setValueAtTime(top, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.25), t + Math.max(dur, this.stepSec) * 0.9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level * (1 + 0.5 * accent), t + 0.004);
    g.gain.setValueAtTime(level * (1 + 0.5 * accent), t + dur * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.bus);
    if (accent > 0.5) g.connect(this.echo);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** A radio beep (Morse-style): a pure tone with a little echo. */
  blip(t: number, freq: number, dur: number, level: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.004);
    g.gain.setValueAtTime(level, t + dur - 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.bus);
    g.connect(this.echo);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** A long, dark drone: detuned saws through a low-pass, swelling in and out over `dur`. */
  drone(note: number, t: number, dur: number, level: number): void {
    const ctx = this.ctx!;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(180, t);
    f.frequency.linearRampToValueAtTime(520, t + dur * 0.5);
    f.frequency.linearRampToValueAtTime(180, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.bus);
    g.connect(this.reverb);
    for (const [n, det] of [[note, -8], [note, 8], [note + 7, 0], [note - 12, 0]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midi(n);
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  /** A metallic clang, like a hammer on steel: two clashing square tones, high-passed, into the reverb. */
  metal(t: number, level: number): void {
    const ctx = this.ctx!;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 600;
    const g = ctx.createGain();
    this.env(g, t, level, 0.001, 0.45);
    f.connect(g).connect(this.bus);
    g.connect(this.reverb);
    for (const hz of [317, 461, 742]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = hz;
      o.connect(f);
      o.start(t);
      o.stop(t + 0.5);
    }
  }

  /** A marching-snare drag: two soft grace notes leading into a hit. */
  drag(t: number, level: number): void {
    const g = this.stepSec / 3;
    this.snare(t - 2 * g, level * 0.35, 300);
    this.snare(t - g, level * 0.45, 300);
    this.snare(t, level, 300);
  }

  // ---- Guitars and a rock kit --------------------------------------------
  //
  // An electric guitar here is a few slightly detuned saws per string (a
  // power chord is root, fifth and octave) fed into an "amp": a lot of gain
  // into a soft clipper, then a speaker cabinet's shape: low end trimmed,
  // the mids a little scooped, the fizz above ~5 kHz cut off. Everything
  // played on one amp is distorted together, as on a real one. Palm mutes are
  // the same notes muffled before the amp, short and chunky.

  /** The rhythm amp (crunchy, tight) or the lead amp (more gain, echo and reverb). Built on first use. */
  private amp(kind: 'rhythm' | 'lead'): GainNode {
    const built = this.amps[kind];
    if (built) return built;
    const ctx = this.ctx!;
    const lead = kind === 'lead';
    const input = ctx.createGain();
    input.gain.value = lead ? 26 : 14;
    // Tighten the lows before the clipping so chords don't turn to mud.
    const tight = ctx.createBiquadFilter();
    tight.type = 'highpass';
    tight.frequency.value = lead ? 220 : 110;
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      // Slightly asymmetric soft clip: a touch of even harmonics, like valves.
      curve[i] = Math.tanh(2.2 * x + 0.25 * x * x) * 0.9;
    }
    clip.curve = curve;
    clip.oversample = '4x';
    const low = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 85;
    const scoop = ctx.createBiquadFilter();
    scoop.type = 'peaking';
    scoop.frequency.value = lead ? 900 : 550;
    scoop.Q.value = 0.9;
    scoop.gain.value = lead ? 2 : -5;
    const bite = ctx.createBiquadFilter();
    bite.type = 'peaking';
    bite.frequency.value = 2400;
    bite.Q.value = 1.2;
    bite.gain.value = 4;
    const cab = ctx.createBiquadFilter();
    cab.type = 'lowpass';
    cab.frequency.value = lead ? 5200 : 4600;
    cab.Q.value = 0.8;
    const cab2 = ctx.createBiquadFilter();
    cab2.type = 'lowpass';
    cab2.frequency.value = 7000;
    const out = ctx.createGain();
    out.gain.value = lead ? 0.15 : 0.24;
    input.connect(tight).connect(clip).connect(low).connect(scoop).connect(bite).connect(cab).connect(cab2).connect(out).connect(this.bus);
    const room = ctx.createGain();
    room.gain.value = lead ? 0.5 : 0.18;
    out.connect(room).connect(this.reverb);
    if (lead) {
      const send = ctx.createGain();
      send.gain.value = 0.35;
      out.connect(send).connect(this.echo);
    }
    this.amps[kind] = input;
    return input;
  }

  /**
   * A distorted chord on the rhythm guitar, rooted on MIDI `root`, lasting
   * `steps` sixteenths. `shape` is the intervals (default a power chord:
   * root, fifth, octave). Muted: palm-muted, short and chunky.
   */
  gtr(root: number, t: number, steps: number, mute = false, level = 1, shape: readonly number[] = POWER): void {
    const ctx = this.ctx!;
    const dur = steps * this.stepSec;
    const pre = ctx.createBiquadFilter();
    pre.type = 'lowpass';
    pre.frequency.setValueAtTime(mute ? 900 : 4200, t);
    if (mute) pre.frequency.exponentialRampToValueAtTime(380, t + 0.09);
    const g = ctx.createGain();
    const peak = 0.05 * level * (mute ? 0.8 : 1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    if (mute) g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(dur, 0.16));
    else {
      // A held chord fades a little (the amp's compression keeps it singing), then stops at the next hit.
      g.gain.exponentialRampToValueAtTime(peak * 0.55, t + Math.max(0.05, dur * 0.85));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
    }
    pre.connect(g).connect(this.amp('rhythm'));
    const end = t + (mute ? Math.min(dur, 0.16) : dur + 0.04) + 0.02;
    shape.forEach((iv, i) => {
      // Strummed: each string a few milliseconds after the last. Two detuned voices per string.
      const at = t + i * 0.005;
      for (const det of [-7, 6]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midi(root + iv);
        o.detune.value = det + (Math.random() - 0.5) * 4;
        o.connect(pre);
        o.start(at);
        o.stop(end);
      }
    });
  }

  /**
   * A lead guitar note: `note` (MIDI) for `steps` sixteenths. `bend` starts it
   * that many semitones flat and bends up into it; long notes get vibrato.
   */
  lead(note: number, t: number, steps: number, bend = 0, level = 1): void {
    const ctx = this.ctx!;
    const dur = steps * this.stepSec;
    const g = ctx.createGain();
    const peak = 0.05 * level;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(peak * 0.7, t + dur * 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    g.connect(this.amp('lead'));
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.6;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    if (dur > 0.3) {
      depth.gain.setValueAtTime(0, t + dur * 0.35);
      depth.gain.linearRampToValueAtTime(22, t + dur * 0.7);
    }
    vib.connect(depth);
    for (const [type, det] of [['sawtooth', -4], ['square', 5]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = det;
      if (bend) {
        o.frequency.setValueAtTime(midi(note - bend), t);
        o.frequency.setValueAtTime(midi(note - bend), t + 0.03);
        o.frequency.exponentialRampToValueAtTime(midi(note), t + Math.min(0.16, dur * 0.6));
      } else o.frequency.value = midi(note);
      depth.connect(o.detune);
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.08);
    }
    vib.start(t);
    vib.stop(t + dur + 0.08);
  }

  /** A clean electric guitar note: a bright pluck that rings and darkens, with a little chorus and echo. */
  clean(note: number, t: number, steps: number, level = 1): void {
    const ctx = this.ctx!;
    const dur = Math.max(steps * this.stepSec, 0.25);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 1.5;
    f.frequency.setValueAtTime(3200, t);
    f.frequency.exponentialRampToValueAtTime(900, t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.09 * level, 0.003, dur * 1.3);
    f.connect(g).connect(this.bus);
    g.connect(this.echo);
    g.connect(this.reverb);
    for (const [type, det] of [['triangle', 0], ['sawtooth', 9]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = midi(note);
      o.detune.value = det;
      const v = ctx.createGain();
      v.gain.value = type === 'sawtooth' ? 0.35 : 1;
      o.connect(v).connect(f);
      o.start(t);
      o.stop(t + dur * 1.3 + 0.05);
    }
  }

  /** Picked bass guitar: a round, slightly gritty low note. */
  bassGtr(note: number, t: number, steps: number, level = 1): void {
    const ctx = this.ctx!;
    const dur = steps * this.stepSec;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 1;
    f.frequency.setValueAtTime(1100, t);
    f.frequency.exponentialRampToValueAtTime(380, t + 0.12);
    const g = ctx.createGain();
    const peak = 0.2 * level;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(peak * 0.6, t + dur * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.03);
    f.connect(g).connect(this.bus);
    for (const [type, n, v] of [['sawtooth', note, 0.6], ['sine', note, 1]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = midi(n);
      const vg = ctx.createGain();
      vg.gain.value = v;
      o.connect(vg).connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  /** A rock kick: shorter and punchier than the electronic one. */
  rockKick(t: number, level: number): void {
    this.kick(t, level * 0.85, 125, 52, 0.2);
    this.noiseHit(t, 0.001, 0.03, 2500, 'bandpass', level * 0.12, false);
  }

  /** A crash cymbal: a long, bright wash. */
  crash(t: number, level: number): void {
    this.noiseHit(t, 0.002, 1.6, 5500, 'highpass', level, true);
    this.noiseHit(t, 0.001, 0.5, 9500, 'bandpass', level * 0.6, false);
  }

  /** A ride cymbal "ping". */
  ride(t: number, level: number): void {
    this.noiseHit(t, 0.001, 0.35, 7000, 'bandpass', level, false);
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = 3100;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2500;
    const g = ctx.createGain();
    this.env(g, t, level * 0.08, 0.001, 0.4);
    o.connect(f).connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.45);
  }
}


/** The one music player, shared by the boot screen and the game. */
export const music = new Music();
