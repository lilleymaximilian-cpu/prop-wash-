/*
 * The soundtrack: original electronic tracks built from Web Audio oscillators
 * and noise as they play (plus a recorded track, played from its audio file). The tracks themselves (tempo,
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
import { heistScore, OPENING, TRACKS, type Track } from './tracks';

/** How far ahead notes are scheduled (s): enough to ride out a long frame or a slow timer. */
const LOOKAHEAD = 0.3;
const TICK_MS = 25;
const PLAYLIST_SEC = 150;

export const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

export class Music {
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
  /** Which track is playing, and whether to move on to the next one (playlist). */
  private track: Track = OPENING;
  private playlist = true;
  /** Seconds the current track has been playing. */
  private played = 0;
  /** Length of a sixteenth note at the current track's tempo (s). */
  stepSec = 60 / OPENING.bpm / 4;
  /** Recordings, fetched and decoded once each; the one playing now and its file. */
  private readonly files = new Map<string, Promise<AudioBuffer | null>>();
  private fileSrc: AudioBufferSourceNode | null = null;
  private fileUrl = '';
  /** Changing track without saying so. */
  private quietly = false;
  /** On the loading screen or in the main menu: the theme's on. */
  private atHome = false;
  /** What to play once out of the main menu: the track chosen, or null for all of them in turn. */
  private chosen: Track | null = null;
  /** Fading out (or stopped): what comes on next time, instead of what was playing. */
  private pending: Track | null = null;
  /** What was on before the heist's own score took over. */
  private before: Track | null = null;
  /** How dangerous it is (0-4) and how close the next push is (0-1): what the heist's score plays from bar to bar. */
  danger = { level: 0, near: 0 };
  /** Called when a new track starts (for a "now playing" line). */
  onTrack: ((name: string) => void) | null = null;

  /** True while the music is meant to be on and the browser is letting it play. */
  get audible(): boolean {
    return this.wanted && this.ctx?.state === 'running';
  }

  /** On the loading screen or in the main menu, where the theme plays whatever the settings for in flight. */
  get inMenu(): boolean {
    return this.atHome;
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
    this.chosen = index === null ? null : TRACKS[index] ?? null;
    const next = this.chosen ?? (this.atHome ? OPENING : TRACKS[0]!);
    if (this.before) {
      // (Kept for when the job's over.)
      this.before = index === null ? this.before : next;
      return;
    }
    if (this.pending) {
      // (Off, or fading out: it's what comes on next.)
      this.pending = next;
      return;
    }
    if (next === this.track && !this.playlist) return;
    if (this.timer !== null && this.ctx) this.begin(index === null ? this.track : next);
    else this.track = next;
  }

  /**
   * Loading, or in the main menu (say so every frame): the game's theme plays, looping, whatever's chosen for
   * later. On the way out it gives way to the soundtrack if that's wanted in flight (`carryOn`), or fades.
   */
  home(on: boolean, carryOn = false): void {
    if (on !== this.atHome) {
      this.atHome = on;
      if (on) {
        this.score(null);
        this.pending = null;
        this.quietly = true;
        if (this.track !== OPENING) {
          if (this.timer !== null) this.begin(OPENING);
          else this.track = OPENING;
        }
        this.quietly = false;
      } else {
        const next = this.chosen ?? TRACKS[0]!;
        if (carryOn && this.timer !== null) {
          if (this.track !== next) this.begin(next);
        } else {
          this.stop(1.5);
          this.pending = next;
        }
      }
    }
    if (on && !this.wanted && this.volume > 0) this.start();
  }

  /** The heist's score, which builds with the danger; null: back to whatever was on. */
  score(danger: { level: number; near: number } | null): void {
    if (this.atHome) danger = null;
    if (danger) this.danger = danger;
    if (!!danger === !!this.before) return;
    const to = danger ? heistScore : this.before!;
    this.before = danger ? this.pending ?? this.track : null;
    this.pending = null;
    this.quietly = true;
    if (this.timer !== null && this.ctx) this.begin(to);
    else this.track = to;
    this.quietly = false;
  }

  /** Skip to the next track. */
  next(): void {
    if (this.before) return;
    this.pending = null;
    const i = TRACKS.indexOf(this.track);
    this.begin(TRACKS[(i + 1) % TRACKS.length]!);
  }

  /** The playing track's name. */
  get nowPlaying(): string {
    return this.track.name;
  }

  /** Start `track` from its top on the next beat. */
  private begin(track: Track): void {
    if (this.ctx) this.stopFile(Math.max(this.nextTime, this.ctx.currentTime));
    this.track = track;
    this.stepSec = 60 / track.bpm / 4;
    this.step = 0;
    this.played = 0;
    if (!this.ctx) return;
    this.bassOff(Math.max(this.nextTime, this.ctx.currentTime));
    this.echo.delayTime.setValueAtTime(this.stepSec * 3, this.ctx.currentTime);
    if (track !== heistScore && !this.quietly) this.onTrack?.(track.name);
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
    const next = this.pending;
    this.pending = null;
    if (this.timer !== null) {
      if (next && next !== this.track) this.begin(next);
      return;
    }
    if (next) this.track = next;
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
      this.stopFile(0);
      this.bass.amp.gain.cancelScheduledValues(0);
      this.bass.amp.gain.value = 0;
    }, fadeSec * 1000 + 50);
  }

  /** Build the shared graph on first use: master, reverb and echo sends, and the always-on bass voice. */
  private ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    // The soundtrack's own context, with a big buffer (see mixer.ts).
    const ctx = mixer.musicCtx;
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    // Strip the rumble below hearing that eats speaker headroom, then a hard
    // limiter so heavy drops can't push the music past full scale and crackle.
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 32;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -4;
    lim.knee.value = 2;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.15;
    comp.connect(hp);
    hp.connect(lim);
    lim.connect(mixer.music);
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(comp);
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.45;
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
        if (tr.once) this.step = 0; // a play-once recording moves on when it ends, not on the clock
        else if (this.playlist && !this.before && !this.atHome && this.played >= PLAYLIST_SEC) this.next();
        else this.step = tr.loopTo * 16;
      }
    }
  }

  /** Play the recording at `url` from `t`, looping, unless it's already playing (or on its way). */
  playFile(url: string, t: number): void {
    const ctx = this.ctx;
    if (!ctx || this.fileUrl === url) return;
    this.fileUrl = url;
    let buf = this.files.get(url);
    if (!buf) {
      buf = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((a) => ctx.decodeAudioData(a))
        .catch(() => null);
      this.files.set(url, buf);
    }
    void buf.then((b) => {
      // Still wanted? (The track may have changed while it loaded.)
      if (!b || this.fileUrl !== url || this.fileSrc || this.track.file !== url) return;
      const src = ctx.createBufferSource();
      src.buffer = b;
      const once = !!this.track.once;
      src.loop = !once;
      // Loop only the sound itself, not the encoder's silent padding at either end.
      const d = b.getChannelData(0);
      let a = 0;
      let z = d.length - 1;
      while (a < z && Math.abs(d[a]!) < 1e-4) a++;
      while (z > a && Math.abs(d[z]!) < 1e-4) z--;
      src.loopStart = a / b.sampleRate;
      src.loopEnd = (z + 1) / b.sampleRate;
      const g = ctx.createGain();
      g.gain.value = 0.9;
      src.connect(g).connect(this.out);
      src.start(Math.max(t, ctx.currentTime + 0.02), src.loopStart);
      this.fileSrc = src;
      if (once) {
        src.onended = () => {
          if (this.fileSrc !== src) return;
          this.fileSrc = null;
          // Played through: on to the next track in "All tracks", otherwise it stays quiet.
          if (this.playlist) this.next();
        };
      }
    });
  }

  /** Stop the recording playing (at `t`). */
  private stopFile(t: number): void {
    if (this.fileSrc) {
      try {
        this.fileSrc.stop(t);
      } catch {
        // already stopped
      }
    }
    this.fileSrc = null;
    this.fileUrl = '';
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
    b.amp.gain.exponentialRampToValueAtTime(0.32, t + 0.006);
    b.amp.gain.setValueAtTime(0.32, t + dur - 0.02);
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
    g.gain.exponentialRampToValueAtTime(0.24, t + 0.01);
    g.gain.setValueAtTime(0.24, t + dur - 0.05);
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

  // ---- Instruments for the faster techno tracks --------------------------

  /** Hard-techno kick: a fast pitch drop driven into the distortion, so it punches and growls. */
  hardKick(t: number, level: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    const g = ctx.createGain();
    this.env(g, t, 1.6 * level, 0.002, 0.28);
    const drive = ctx.createWaveShaper();
    drive.curve = this.shaper.curve;
    const out = ctx.createGain();
    out.gain.value = 0.75;
    o.connect(g).connect(drive).connect(out).connect(this.bus);
    o.start(t);
    o.stop(t + 0.35);
    this.noiseHit(t, 0.001, 0.015, 5000, 'highpass', level * 0.3, false);
  }

  /** A zap: a square tone diving (or rising) in pitch, like data or a laser, with a little echo. */
  zap(t: number, from: number, to: number, dur: number, level: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 4000;
    const g = ctx.createGain();
    this.env(g, t, level, 0.002, dur);
    o.connect(f).connect(g).connect(this.bus);
    g.connect(this.echo);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** One short, punchy bass sixteenth, for a rolling kick-bass-bass-bass line. `cutoff` opens it up. */
  roll(note: number, t: number, cutoff: number, level: number): void {
    const ctx = this.ctx!;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(90, cutoff * 0.2), t + this.stepSec * 0.8);
    const g = ctx.createGain();
    this.env(g, t, level, 0.003, this.stepSec * 0.85);
    f.connect(g).connect(this.bus);
    for (const [type, det] of [['sawtooth', -6], ['square', 6]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = midi(note);
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + this.stepSec + 0.02);
    }
  }
}


/** The one music player, shared by the boot screen and the game. */
export const music = new Music();
