import { RACE } from './config';

/** 172 beats a minute, like the heart on the big screens. */
export const BPM = 172;
const BEAT = 60 / BPM;
const S16 = BEAT / 4;
const BARS = 8;
export const LOOP_SEC = BEAT * 4 * BARS;
/** The film and the countdown, up to GO. */
export const INTRO_SEC = RACE.introSec + RACE.countdown;

export interface Clips {
  intro: AudioBuffer;
  /** The race's music: laps one, two and the last. */
  loops: AudioBuffer[];
  drop: AudioBuffer;
  won: AudioBuffer;
  lost: AudioBuffer;
  crunch: AudioBuffer;
  scrape: AudioBuffer;
  roar: AudioBuffer;
  crowd: AudioBuffer;
  shift: AudioBuffer;
  whoosh: AudioBuffer;
  tick: AudioBuffer;
  noise: AudioBuffer;
}

/** A band of players for one piece, working in any audio context. */
class Band {
  readonly out: GainNode;
  readonly noise: AudioBuffer;
  constructor(readonly c: BaseAudioContext, noise: AudioBuffer, level = 1) {
    this.noise = noise;
    this.out = c.createGain();
    this.out.gain.value = level;
    const squash = c.createDynamicsCompressor();
    squash.threshold.value = -10;
    squash.ratio.value = 5;
    squash.attack.value = 0.004;
    squash.release.value = 0.12;
    this.out.connect(squash).connect(c.destination);
  }
  /** A gain that jumps to `v` at `t` and dies away over `d`. */
  env(t: number, v: number, d: number, rise = 0.002, to: AudioNode = this.out): GainNode {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.setValueAtTime(0.0001, Math.max(0, t));
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, t + rise + d);
    g.connect(to);
    return g;
  }
  tone(type: OscillatorType, t: number, f0: number, f1: number, d: number, v: number, rise = 0.002, to?: AudioNode): OscillatorNode {
    const o = this.c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + d);
    o.connect(this.env(t, v, d, rise, to));
    o.start(t);
    o.stop(t + d + rise + 0.05);
    return o;
  }
  hiss(t: number, kind: BiquadFilterType, f0: number, f1: number, q: number, d: number, v: number, rise = 0.002, to?: AudioNode): void {
    const s = this.c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = this.c.createBiquadFilter();
    f.type = kind;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + rise + d);
    s.connect(f).connect(this.env(t, v, d, rise, to));
    s.start(t, (t * 7.31) % 1.5);
    s.stop(t + d + rise + 0.05);
  }
  kick(t: number, v = 1): void {
    this.tone('sine', t, 170, 46, 0.2, 0.95 * v);
    this.hiss(t, 'highpass', 2500, 2500, 0.7, 0.012, 0.3 * v, 0.001);
  }
  snare(t: number, v = 1): void {
    this.tone('triangle', t, 240, 165, 0.1, 0.42 * v);
    this.hiss(t, 'bandpass', 2300, 1700, 0.6, 0.15, 0.62 * v);
    this.hiss(t, 'highpass', 6000, 6000, 0.7, 0.07, 0.2 * v);
  }
  hat(t: number, v = 1, open = false): void {
    this.hiss(t, 'highpass', 8200, 8200, 0.9, open ? 0.13 : 0.028, 0.15 * v, 0.001);
  }
  /** The heart: two soft thuds. */
  heart(t: number, v = 1): void {
    this.tone('sine', t, 74, 38, 0.2, 0.95 * v, 0.006);
    this.hiss(t, 'lowpass', 240, 90, 0.7, 0.07, 0.5 * v, 0.004);
    this.tone('sine', t + 0.17, 60, 34, 0.24, 0.72 * v, 0.006);
  }
  /** Something enormous landing. */
  boom(t: number, v = 1, d = 1.6): void {
    this.tone('sine', t, 96, 27, d, 1.05 * v, 0.003);
    this.tone('triangle', t, 190, 48, 0.24, 0.5 * v);
    this.hiss(t, 'lowpass', 2600, 90, 0.5, d * 0.7, 0.7 * v);
    this.hiss(t, 'highpass', 3500, 1500, 0.4, 0.1, 0.3 * v);
  }
  /** Low growling bass: saws beating against each other. */
  reese(t: number, f: number, d: number, v: number, open = 620): void {
    const lp = this.c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3.5;
    lp.frequency.setValueAtTime(open * 0.45, t);
    lp.frequency.linearRampToValueAtTime(open, t + d * 0.35);
    lp.frequency.linearRampToValueAtTime(open * 0.4, t + d);
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.012);
    g.gain.setValueAtTime(v, t + d - 0.03);
    g.gain.linearRampToValueAtTime(0, t + d);
    lp.connect(g).connect(this.out);
    for (const k of [0.993, 1.007, 2.004]) {
      const o = this.c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * k;
      const og = this.c.createGain();
      og.gain.value = k > 1.5 ? 0.24 : 0.5;
      o.connect(og).connect(lp);
      o.start(t);
      o.stop(t + d);
    }
    this.tone('sine', t, f, f, d * 0.9, v * 0.9, 0.01);
  }
  pluck(t: number, f: number, v: number, d = 0.16, bright = 2400, pan = 0): void {
    const lp = this.c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 6;
    lp.frequency.setValueAtTime(bright, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + d);
    const p = this.c.createStereoPanner();
    p.pan.value = pan;
    lp.connect(p).connect(this.out);
    this.tone('sawtooth', t, f, f, d, v, 0.002, lp);
    this.tone('square', t, f * 1.004, f * 1.004, d, v * 0.5, 0.002, lp);
  }
  /** Held chord of soft saws. */
  pad(t: number, notes: number[], d: number, v: number, bright = 900): void {
    const lp = this.c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bright * 0.5, t);
    lp.frequency.linearRampToValueAtTime(bright, t + d);
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + Math.min(0.4, d * 0.4));
    g.gain.setValueAtTime(v, t + d * 0.8);
    g.gain.linearRampToValueAtTime(0, t + d + 0.1);
    lp.connect(g).connect(this.out);
    for (const f of notes) for (const k of [0.996, 1.004]) {
      const o = this.c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * k;
      o.connect(lp);
      o.start(t);
      o.stop(t + d + 0.12);
    }
  }
}

const N = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

async function render(rate: number, sec: number, noise: AudioBuffer, play: (b: Band) => void, level = 0.8): Promise<AudioBuffer> {
  const c = new OfflineAudioContext(2, Math.ceil(sec * rate), rate);
  play(new Band(c, noise, level));
  return c.startRendering();
}

/** The race's music, one lap's worth of nerve at a time (0 first lap … 2 last lap). */
function lapMusic(b: Band, level: number): void {
  const roots = [29, 29, 25, 25, 27, 27, 24, 24];
  const chords = [[53, 56, 60], [53, 56, 60], [49, 53, 56], [49, 53, 56], [51, 55, 58], [51, 55, 58], [48, 52, 55], [48, 52, 58]];
  const run = [0, 7, 12, 7, 15, 12, 7, 12, 0, 7, 12, 19, 15, 12, 10, 7];
  for (let bar = 0; bar < BARS; bar++) {
    const t0 = bar * BEAT * 4;
    const root = roots[bar]!;
    const turn = bar === 7;
    for (let i = 0; i < 16; i++) {
      const t = t0 + i * S16;
      if (i === 0 || i === 10 || (level > 0 && i === 7 && bar % 2) || (turn && i === 14)) b.kick(t);
      if (i === 4 || i === 12 || (turn && level > 0 && (i === 13 || i === 15))) b.snare(t, i % 4 ? 0.6 : 1);
      if ((i === 9 || i === 3) && bar % 2) b.snare(t, 0.16);
      if (i % 2 === 0) b.hat(t, i % 4 === 2 ? 1.1 : 0.55, level === 2 && i % 4 === 2);
      else if (level > 0) b.hat(t, 0.3);
      // The motif: a pulse, then its spike.
      const note = root + 24 + run[i]!;
      b.pluck(t, N(note), (i % 4 === 0 ? 0.13 : 0.085) * (level ? 1 : 0.8), 0.13 + level * 0.03, 1300 + level * 900 + bar * 90, i % 2 ? 0.35 : -0.35);
      if (level === 2 && i % 2 === 0) b.pluck(t, N(note + 12), 0.05, 0.1, 3600, i % 4 ? 0.6 : -0.6);
    }
    b.reese(t0, N(root), BEAT * 1.4, 0.34, 560 + level * 160);
    b.reese(t0 + BEAT * 1.5, N(root + (bar % 2 ? 3 : 0)), BEAT * 0.9, 0.32, 720 + level * 200);
    b.reese(t0 + BEAT * 2.5, N(root + (bar % 4 === 3 ? 7 : 0)), BEAT * 1.4, 0.34, 640 + level * 260);
    b.pad(t0, chords[bar]!.map(N), BEAT * 4, 0.028 + level * 0.008, 1000 + level * 500);
    if (level > 0) {
      const top = [72, 70, 68, 67, 70, 67, 64, 72][bar]!;
      b.pluck(t0, N(top), 0.13, 0.5, 3200, 0.1);
      b.pluck(t0 + BEAT * 1.5, N(top + (bar % 2 ? -2 : 3)), 0.11, 0.42, 3000, -0.1);
      if (level === 2) b.pluck(t0 + BEAT * 2.5, N(top + 7), 0.11, 0.6, 3600, 0.1);
    }
  }
  b.boom(0, 0.35, 0.8);
  // Into the next time round.
  b.hiss(LOOP_SEC - BEAT * 2, 'bandpass', 700, 6000, 1.2, 0.04, 0.12, BEAT * 2 - 0.05);
}

/** Under the film: a heart speeding up, strings climbing, a hit on every cut; then 3, 2, 1 and a held breath. */
function introMusic(b: Band): void {
  const film = RACE.introSec;
  b.boom(0.02, 0.6, 2.4);
  b.pad(0, [N(29), N(41), N(44)], 3.2, 0.09, 420);
  b.hiss(0.05, 'bandpass', 300, 2600, 1, 0.05, 0.3, 0.84);
  // The title lands.
  b.boom(0.9, 1.15, 2.2);
  b.pad(0.9, [N(41), N(48), N(53), N(56)], 1.6, 0.07, 2200);
  for (const t of [3.05, 5.25]) b.boom(t, 0.75, 1.2);
  let t = 0.9;
  while (t < film - 0.1) {
    const k = t / film;
    b.heart(t, 0.55 + 0.45 * k);
    t += 1.02 - 0.5 * k;
  }
  const line = [29, 29, 32, 29, 34, 32, 29, 27];
  for (let i = 0, u = 1.6; u < film; u += BEAT / 2, i++) {
    const k = u / film;
    const n = line[Math.floor(i / 8) % 8]!;
    b.pluck(u, N(n + 12), 0.07 + 0.13 * k, 0.12, 380 + 2000 * k * k, i % 2 ? 0.25 : -0.25);
    if (u > 5.2 && i % 2 === 0) b.pluck(u, N(n + 31), 0.05 * k, 0.1, 2600 * k, i % 4 ? 0.5 : -0.5);
    if (u > 5.2 && i % 8 === 0) b.kick(u, 0.55);
    if (u > 5.2) b.hat(u, 0.5 * k);
  }
  b.pad(3.1, [N(41), N(44), N(48)], 2.1, 0.05, 1100);
  b.pad(5.2, [N(37), N(44), N(53)], 1.8, 0.055, 1500);
  b.pad(7, [N(39), N(46), N(55)], 1.7, 0.06, 1900);
  // The dive down the grid.
  b.hiss(film - 1.8, 'bandpass', 260, 5200, 0.8, 0.12, 0.62, 1.68);
  b.tone('sawtooth', film - 1.8, 55, 220, 1.75, 0.09, 1.2);
  b.boom(film - 0.05, 0.85, 0.9);
  // 3, 2, 1: each deeper and tighter than the last.
  for (let i = 0; i < 3; i++) {
    const at = INTRO_SEC - RACE.beat * (3 - i);
    b.boom(at, 1.05 + i * 0.12, 0.85);
    b.tone('sawtooth', at, N(41 + i * 3), N(41 + i * 3), 0.5, 0.16);
    b.tone('square', at, N(65 + i * 3), N(65 + i * 3), 0.16, 0.13);
    b.heart(at + RACE.beat * 0.45, 0.8 + i * 0.1);
  }
  const roll = INTRO_SEC - RACE.beat * 2;
  const hush = INTRO_SEC - 0.36;
  for (let u = roll; u < hush; u += u > INTRO_SEC - RACE.beat ? S16 / 2 : S16) b.snare(u, 0.1 + 0.42 * ((u - roll) / (hush - roll)));
  b.hiss(roll, 'highpass', 500, 7000, 0.8, 0.02, 0.3, hush - roll - 0.03);
  b.tone('sawtooth', roll, 110, 640, hush - roll, 0.06, hush - roll - 0.05);
}

/** Everything the race sounds like, worked out beforehand: during it, sounds are only played back. */
export async function makeClips(rate: number): Promise<Clips> {
  const one = new OfflineAudioContext(1, 1, rate);
  const noise = one.createBuffer(1, rate * 3, rate);
  const n = noise.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  const make = (sec: number, play: (b: Band) => void, level?: number) => render(rate, sec, noise, play, level);
  const loop = async (level: number) => {
    const long = await make(LOOP_SEC + 1.2, (b) => lapMusic(b, level), 0.62);
    // What rings on past the end is laid over the start, so it goes round without a seam.
    const len = Math.round(LOOP_SEC * rate);
    const out = one.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const from = long.getChannelData(c);
      const to = out.getChannelData(c);
      to.set(from.subarray(0, len));
      for (let i = len; i < from.length; i++) to[i - len]! += from[i]!;
    }
    return out;
  };
  const seam = (from: AudioBuffer): AudioBuffer => {
    // A loop of noise: its end is faded into its start.
    const f = Math.round(rate * 0.25);
    const len = from.length - f;
    const out = one.createBuffer(from.numberOfChannels, len, rate);
    for (let c = 0; c < from.numberOfChannels; c++) {
      const a = from.getChannelData(c);
      const o = out.getChannelData(c);
      o.set(a.subarray(0, len));
      for (let i = 0; i < f; i++) o[i] = a[i]! * (i / f) + a[len + i]! * (1 - i / f);
    }
    return out;
  };
  const [intro, a, bb, last, drop, won, lost, crunch, scrape, roar, crowd, shift, whoosh, tick] = await Promise.all([
    make(INTRO_SEC + 0.4, introMusic, 0.62),
    loop(0),
    loop(1),
    loop(2),
    make(2.4, (b) => {
      b.boom(0, 1.5, 2);
      b.tone('sawtooth', 0, 220, 30, 0.9, 0.3);
      b.hiss(0, 'highpass', 9000, 1200, 0.5, 1.2, 0.4);
      b.pad(0, [N(41), N(53), N(56), N(60)], 0.9, 0.1, 3400);
    }),
    make(4, (b) => {
      b.boom(0, 1, 1.8);
      [53, 60, 65, 68, 72].forEach((m, i) => b.pluck(i * S16 * 2, N(m), 0.2, 0.5, 4200, (i - 2) * 0.2));
      b.pad(0.1, [N(41), N(53), N(56), N(60)], 1.6, 0.09, 2600);
      b.pad(1.7, [N(37), N(53), N(56), N(65)], 1.8, 0.09, 3400);
    }),
    make(3.6, (b) => {
      b.boom(0, 0.8, 1.4);
      b.heart(0.7, 0.8);
      b.heart(1.6, 0.5);
      b.tone('sine', 2.2, 880, 880, 1.2, 0.09, 0.02);
      b.pad(0, [N(29), N(41), N(44), N(47)], 2.6, 0.08, 700);
    }),
    make(0.9, (b) => {
      b.tone('sine', 0, 130, 36, 0.26, 0.9);
      b.hiss(0, 'lowpass', 5200, 300, 0.7, 0.24, 0.95);
      b.hiss(0.012, 'bandpass', 3400, 1900, 3, 0.1, 0.6);
      for (const f of [412, 688, 1130, 1790]) b.tone('square', 0.004, f, f * 0.94, 0.1 + 60 / f, 0.09);
      for (let i = 0; i < 9; i++) b.hiss(0.06 + i * i * 0.007 + Math.random() * 0.03, 'bandpass', 2400 + Math.random() * 3800, 2400, 9, 0.03, 0.35 * (1 - i / 11), 0.001);
    }),
    make(1.6, (b) => {
      for (const [f, q, v] of [[880, 5, 0.5], [2050, 9, 0.5], [3300, 12, 0.36], [240, 1, 0.5]] as const) b.hiss(0, 'bandpass', f, f, q, 9, v, 0.01);
      for (let u = 0; u < 1.6; u += 0.02 + Math.random() * 0.035) b.hiss(u, 'bandpass', 1500 + Math.random() * 3500, 1500, 14, 0.02, 0.35, 0.001);
    }).then(seam),
    make(3.4, (b) => {
      for (const [f, q, v] of [[520, 1.6, 0.5], [980, 2.2, 0.55], [1650, 2.5, 0.26], [2700, 2, 0.1]] as const) b.hiss(0, 'bandpass', f * 0.85, f * 1.08, q, 2.6, v, 0.35);
      for (let i = 0; i < 16; i++) b.tone('triangle', 0.1 + Math.random(), 380 + Math.random() * 420, 420 + Math.random() * 500, 0.9 + Math.random(), 0.018, 0.2);
    }),
    make(3.25, (b) => {
      for (const [f, q, v] of [[430, 1.4, 0.34], [820, 2, 0.34], [1500, 2.2, 0.14]] as const) b.hiss(0, 'bandpass', f, f, q, 40, v, 0.01);
    }).then(seam),
    make(0.3, (b) => {
      b.hiss(0, 'bandpass', 1500, 500, 1.2, 0.07, 0.7, 0.001);
      b.tone('triangle', 0, 170, 60, 0.09, 0.7);
      b.hiss(0.055, 'bandpass', 2300, 800, 2, 0.05, 0.4, 0.001);
    }),
    make(0.8, (b) => b.hiss(0, 'bandpass', 420, 1500, 0.9, 0.4, 0.7, 0.22)),
    make(0.3, (b) => {
      b.tone('square', 0, N(77), N(77), 0.07, 0.16);
      b.tone('sine', 0, N(89), N(89), 0.12, 0.2);
    }),
  ]);
  return { intro: intro!, loops: [a!, bb!, last!], drop: drop!, won: won!, lost: lost!, crunch: crunch!, scrape: scrape!, roar: roar!, crowd: crowd!, shift: shift!, whoosh: whoosh!, tick: tick!, noise };
}
