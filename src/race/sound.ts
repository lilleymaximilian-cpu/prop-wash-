import { mixer } from '../audio/mixer';
import { V10, v10Ready } from '../audio/v10';
import { type Clips, INTRO_SEC, LOOP_SEC, makeClips } from './score';

const BAR = LOOP_SEC / 8;

/** One car's engine. */
interface Voice {
  a: OscillatorNode;
  b: OscillatorNode;
  band: BiquadFilterNode;
  low: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode;
  /** The recorded engine, in place of the made-up one above (if it's loaded). */
  real: V10 | null;
}

/** The race's sound: its music, the crowd, engines, wind, tyres and knocks. Everything's made before the start. */
export class RaceSound {
  private readonly ctx = mixer.ctx;
  private readonly out: GainNode;
  private readonly music: GainNode;
  private readonly low: BiquadFilterNode;
  private readonly crowd: GainNode;
  private readonly wind: GainNode;
  private readonly windTone: BiquadFilterNode;
  private readonly tyres: GainNode;
  private readonly tyreTone: BiquadFilterNode;
  private readonly scrape: GainNode;
  private readonly always: AudioBufferSourceNode[] = [];
  private readonly you: Voice;
  private readonly rivals: Voice[] = [];
  private song: { src: AudioBufferSourceNode; gain: GainNode; from: number; loop: boolean } | null = null;
  private vol = -1;
  private mvol = -1;
  private held = false;
  private cheer = 0;

  static async make(): Promise<RaceSound> {
    return new RaceSound(await makeClips(mixer.ctx.sampleRate));
  }

  private constructor(private readonly clips: Clips) {
    const c = this.ctx;
    this.out = this.g(0, mixer.sfx);
    this.low = c.createBiquadFilter();
    this.low.type = 'lowpass';
    this.low.frequency.value = 18000;
    this.low.connect(mixer.sfx);
    this.music = this.g(0, this.low);
    this.crowd = this.g(0, this.out);
    this.loop(clips.crowd, this.crowd);
    this.windTone = this.f('bandpass', 500, 0.6);
    this.wind = this.g(0, this.out);
    this.windTone.connect(this.wind);
    this.loop(clips.noise, this.windTone);
    this.tyreTone = this.f('bandpass', 1300, 5);
    this.tyres = this.g(0, this.out);
    this.tyreTone.connect(this.tyres);
    this.loop(clips.noise, this.tyreTone);
    this.scrape = this.g(0, this.out);
    this.loop(clips.scrape, this.scrape);
    this.you = this.voice(0);
    for (let i = 0; i < 3; i++) this.rivals.push(this.voice(i + 1));
  }

  private g(v: number, to: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = v;
    g.connect(to);
    return g;
  }
  private f(type: BiquadFilterType, hz: number, q: number): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  }
  private loop(b: AudioBuffer, to: AudioNode): void {
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.connect(to);
    s.start();
    this.always.push(s);
  }
  private voice(i: number): Voice {
    const c = this.ctx;
    const pan = c.createStereoPanner();
    pan.connect(this.out);
    const gain = this.g(0, pan);
    const low = this.f('lowpass', 900, 0.8);
    low.connect(gain);
    const band = this.f('peaking', 700, 1.4);
    band.gain.value = 9;
    band.connect(low);
    const drive = c.createWaveShaper();
    const curve = new Float32Array(513);
    for (let k = 0; k < 513; k++) curve[k] = Math.tanh(((k - 256) / 256) * 3.2);
    drive.curve = curve;
    drive.connect(band);
    const mix = this.g(0.5, drive);
    const osc = (type: OscillatorType) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = 60 + i;
      o.connect(mix);
      o.start();
      return o;
    };
    return { a: osc('sawtooth'), b: osc('square'), band, low, gain, pan, real: v10Ready() ? new V10(c, pan) : null };
  }

  private once(b: AudioBuffer, v: number, rate = 1, to: AudioNode = this.out): void {
    if (v < 0.01) return;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    const g = this.g(v, to);
    s.connect(g);
    s.onended = () => g.disconnect();
    s.start();
  }

  volume(sfx: number, music: number): void {
    if (sfx !== this.vol) this.out.gain.setTargetAtTime((this.vol = sfx), this.ctx.currentTime, 0.05);
    if (music !== this.mvol) this.music.gain.setTargetAtTime((this.mvol = music), this.ctx.currentTime, 0.05);
  }

  private play(b: AudioBuffer, at: number, offset: number, loop: boolean, v = 1, fade = 0.012): void {
    const t = Math.max(this.ctx.currentTime, at);
    if (this.song) {
      this.song.gain.gain.setTargetAtTime(0, t, fade);
      this.song.src.stop(t + fade * 8 + 0.05);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.loop = loop;
    const gain = this.g(v, this.music);
    src.connect(gain);
    src.onended = () => gain.disconnect();
    src.start(t, Math.max(0, offset));
    this.song = { src, gain, from: t - offset, loop };
  }

  /** The music under the film and countdown, from `t` (seconds from GO, below 0). */
  intro(t: number): void {
    this.play(this.clips.intro, 0, INTRO_SEC + t, false, 1.1);
  }

  /** The film's music and the countdown's hits are one recording: if slow frames have put the picture behind it, line it up again. */
  keepTime(t: number): void {
    const s = this.song;
    if (!s || s.loop || this.ctx.state !== 'running') return;
    if (Math.abs(this.ctx.currentTime - s.from - (INTRO_SEC + t)) > 0.12) this.intro(t);
  }

  /** GO. */
  go(): void {
    this.once(this.clips.drop, 0.9, 1, this.music);
    this.play(this.clips.loops[0]!, 0, 0, true, 0.75);
    this.roar(1);
  }

  /** The next lap's music, on the next bar. */
  lap(n: number): void {
    const b = this.clips.loops[Math.min(2, n - 1)];
    const s = this.song;
    if (!b || !s?.loop || s.src.buffer === b) return;
    const gone = this.ctx.currentTime + 0.03 - s.from;
    const at = Math.ceil(gone / BAR) * BAR;
    this.play(b, s.from + at, at % LOOP_SEC, true, n >= 3 ? 0.85 : 0.78);
  }

  end(won: boolean): void {
    this.play(won ? this.clips.won : this.clips.lost, 0, 0, false, 1, 0.1);
    if (won) this.roar(1);
  }

  roar(k: number): void {
    this.once(this.clips.roar, 0.55 * k, 0.95 + Math.random() * 0.1);
    this.cheer = Math.max(this.cheer, k);
  }
  hit(k: number): void {
    this.once(this.clips.crunch, 0.35 + 0.75 * k, 1.15 - 0.35 * k);
  }
  shift(up: boolean): void {
    this.once(this.clips.shift, (up ? 0.34 : 0.2) * (this.real ? 0.55 : 1), up ? 1 : 0.86);
  }
  whoosh(k = 0.5): void {
    this.once(this.clips.whoosh, k);
  }
  tick(high = false): void {
    this.once(this.clips.tick, 0.4, high ? 1.33 : 1);
  }

  /** Slowed-down time: everything goes underwater. */
  slow(on: boolean): void {
    this.low.frequency.setTargetAtTime(on ? 420 : 18000, this.ctx.currentTime, on ? 0.05 : 0.2);
  }

  /** Paused: hush, and the film's music waits where it was (`t`: where it comes back in). */
  hold(on: boolean, t: number): void {
    if (on === this.held) return;
    this.held = on;
    const now = this.ctx.currentTime;
    if (this.song && !this.song.loop && t < 0) {
      if (on) {
        this.song.src.stop(now + 0.05);
        this.song = null;
      }
    } else if (!on && t < 0) this.intro(t);
    if (!on && !this.song && t < 0) this.intro(t);
    this.music.gain.setTargetAtTime(on ? this.mvol * 0.3 : this.mvol, now, 0.08);
    if (on) for (const v of [this.you, ...this.rivals]) v.real?.set(null);
    if (on) for (const g of [this.wind, this.tyres, this.scrape, this.crowd, this.you.gain, ...this.rivals.map((r) => r.gain)]) g.gain.setTargetAtTime(0, now, 0.04);
  }

  /** Your car: revs 0–1, how hard it's pushed 0–1, m/s, sliding 0–1, grinding on a wall 0–1; and how near the crowd is 0–1. */
  drive(revs: number, load: number, speed: number, slide: number, grind: number, near: number, dt: number): void {
    const t = this.ctx.currentTime;
    this.engine(this.you, revs, load, this.real ? (revs > 0 ? 0.62 : 0) : (0.05 + 0.05 * revs + 0.075 * load) * 0.9, 0, 1);
    const v = Math.min(1, speed / 74);
    this.wind.gain.setTargetAtTime(0.32 * v * v, t, 0.08);
    this.windTone.frequency.setTargetAtTime(280 + 900 * v, t, 0.1);
    this.tyres.gain.setTargetAtTime(0.42 * slide, t, 0.035);
    this.tyreTone.frequency.setTargetAtTime(1000 + 520 * slide + 6 * speed, t, 0.05);
    this.scrape.gain.setTargetAtTime(0.75 * grind, t, 0.02);
    this.cheer = Math.max(0, this.cheer - dt * 0.35);
    this.crowd.gain.setTargetAtTime(0.03 + 0.3 * near + 0.25 * this.cheer, t, 0.25);
  }

  /** Another car: how far off (m), which side (−1 … 1), and how fast it's coming at you (m/s). */
  other(i: number, revs: number, load: number, far: number, side: number, closing: number): void {
    const v = this.rivals[i];
    if (!v) return;
    const k = Math.min(1, 7 / Math.max(4, far));
    this.engine(v, revs, load, (this.real ? 0.5 : 0.13 * (0.5 + 0.5 * load)) * k * k, side * 0.8, 1 + Math.max(-0.2, Math.min(0.2, closing / 340)));
  }

  /** The cars have their recorded engine. */
  get real(): boolean {
    return this.you.real !== null;
  }

  private engine(v: Voice, revs: number, load: number, loud: number, side: number, bend: number): void {
    const t = this.ctx.currentTime;
    if (v.real) {
      v.real.set(loud > 0.0005 ? Math.max(0, (revs - 0.12) / 0.88) : null, load, loud, bend);
      v.pan.pan.setTargetAtTime(side, t, 0.05);
      return;
    }
    const f = (52 + 268 * revs) * bend;
    v.a.frequency.setTargetAtTime(f, t, 0.02);
    v.b.frequency.setTargetAtTime(f * 1.502, t, 0.02);
    v.band.frequency.setTargetAtTime(420 + 1500 * revs, t, 0.03);
    v.low.frequency.setTargetAtTime(420 + 1900 * revs + 2600 * load * revs, t, 0.03);
    v.gain.gain.setTargetAtTime(loud, t, 0.03);
    v.pan.pan.setTargetAtTime(side, t, 0.05);
  }

  dispose(): void {
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.05);
    this.music.gain.setTargetAtTime(0, t, 0.15);
    const stop = [...this.always, this.you.a, this.you.b, ...this.rivals.flatMap((r) => [r.a, r.b])];
    if (this.song) stop.push(this.song.src);
    for (const s of stop) s.stop(t + 1);
    for (const v of [this.you, ...this.rivals]) v.real?.dispose(1);
    window.setTimeout(() => {
      this.out.disconnect();
      this.music.disconnect();
      this.low.disconnect();
    }, 1300);
  }
}
