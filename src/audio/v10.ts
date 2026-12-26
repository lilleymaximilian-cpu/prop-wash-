/**
 * The supercars' engine: a recorded V10, cut into steady loops at five speeds
 * (public/sfx/car). Each loop is re-pitched to the revs you're doing and faded
 * into the next, so it climbs and falls like the one engine it was. Off the
 * throttle it goes dull and quiet; flat out it opens right up.
 */

/** The loops, slowest first, and the engine speed each was made at (whole firing cycles a second: rpm / 120). */
const LOOPS = [
  ['idle', 13.5],
  ['light', 21],
  ['cruise', 31.5],
  ['pull', 46],
  ['flat', 57],
] as const;
/** Engine speed at idle and at the red line, in the same measure (1,150 and 7,450 rpm). */
const IDLE = 9.6;
const RED = 62;
/** Getting in: when the engine catches, and when it has settled (s into the recording). */
const CATCH = 0.74;
const SETTLED = 1.75;

let loops: AudioBuffer[] | null = null;
let start: AudioBuffer | null = null;
let crank: AudioBuffer | null = null;
let loading = false;

/** Fetch the recordings in the background. Until they're in (or if they fail), cars keep the made-up engine. */
export function loadV10(ctx: AudioContext): void {
  if (loading) return;
  loading = true;
  const get = (name: string) =>
    fetch(`${import.meta.env.BASE_URL}sfx/car/${name}.wav`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
      .then((b) => ctx.decodeAudioData(b));
  Promise.all([...LOOPS.map(([n]) => get(n)), get('start'), get('crank')])
    .then((all) => {
      crank = all.pop()!;
      start = all.pop()!;
      loops = all;
    })
    .catch((e) => console.warn('car recordings failed to load; keeping the made-up engine', e));
}

export const v10Ready = (): boolean => loops !== null;

/** A starter motor turning over, for any other car. Seconds until its engine should be heard. */
export function playCrank(ctx: AudioContext, to: AudioNode, level: number, rate = 1): number {
  if (!crank) return 0;
  const s = ctx.createBufferSource();
  s.buffer = crank;
  s.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = level;
  s.connect(g).connect(to);
  s.onended = () => g.disconnect();
  s.start();
  return crank.duration / rate;
}

export class V10 {
  private readonly out: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly runs: { src: AudioBufferSourceNode; gain: GainNode; at: number }[];
  private starting: { src: AudioBufferSourceNode; gain: GainNode; from: number } | null = null;
  private was = 0;
  /** Engine speed as heard: it has a heavy flywheel, so it takes a moment to drop or be blipped up. */
  private note = IDLE;
  private last = 0;

  /** Only once `v10Ready()`. */
  constructor(
    private readonly ctx: AudioContext,
    private readonly to: AudioNode,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(to);
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.Q.value = 0.5;
    this.tone.connect(this.out);
    this.runs = LOOPS.map(([, at], i) => {
      const src = ctx.createBufferSource();
      src.buffer = loops![i]!;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.tone);
      src.start(0, Math.random() * src.buffer.duration);
      return { src, gain, at };
    });
  }

  /** Turn the key: the starter, then it catches and settles into its idle. */
  start(level: number): void {
    this.cutStart(0.03);
    const src = this.ctx.createBufferSource();
    src.buffer = start;
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    src.connect(gain).connect(this.to);
    src.onended = () => {
      gain.disconnect();
      if (this.starting?.src === src) this.starting = null;
    };
    src.start();
    this.starting = { src, gain, from: this.ctx.currentTime };
  }

  private cutStart(fade: number): void {
    if (!this.starting) return;
    const t = this.ctx.currentTime;
    this.starting.gain.gain.setTargetAtTime(0, t, fade);
    this.starting.src.stop(t + fade * 6);
    this.starting = null;
  }

  /**
   * `revs` 0 (idle) to 1 (red line), `load` 0–1 (the throttle), how loud, and
   * how much its note is bent by going past you. Null: switched off.
   */
  set(revs: number | null, load = 0, loud = 1, bend = 1): void {
    const t = this.ctx.currentTime;
    if (revs === null) {
      this.cutStart(0.06);
      this.out.gain.setTargetAtTime(0, t, 0.09);
      return;
    }
    // While it's starting, the recording of that is the engine. Put your foot down and it takes over as soon as it has caught.
    let up = 1;
    if (this.starting) {
      const s = t - this.starting.from;
      if (load > 0.3 && s > CATCH) this.cutStart(0.09);
      else up = Math.max(0, Math.min(1, (s - CATCH - 0.3) / (SETTLED - CATCH - 0.3)));
    }
    const goal = IDLE + (RED - IDLE) * Math.max(0, Math.min(1, revs));
    const dt = Math.min(0.1, Math.max(0, t - this.last));
    this.last = t;
    this.note += (goal - this.note) * (1 - Math.exp(-dt * 17));
    const f = this.note;
    // A sudden drop with the throttle still open (a car whose gearbox doesn't say it's changing): cut the drive for an instant.
    const dip = this.was - goal > 5 && load > 0.3;
    this.was = goal;
    // Coasting, the softer loops carry on further up.
    const lazy = 1 + 0.22 * (1 - load);
    let lo = 0;
    const at = (i: number) => this.runs[i]!.at * (i > 2 ? lazy : 1);
    while (lo < this.runs.length - 1 && f > at(lo + 1)) lo++;
    const hi = Math.min(lo + 1, this.runs.length - 1);
    const k = hi === lo || f <= at(lo) ? 0 : Math.log(f / at(lo)) / Math.log(at(hi) / at(lo));
    for (let i = 0; i < this.runs.length; i++) {
      const r = this.runs[i]!;
      r.src.playbackRate.setTargetAtTime((f * bend) / r.at, t, 0.028);
      const w = i === lo ? Math.cos((k * Math.PI) / 2) : i === hi ? Math.sin((k * Math.PI) / 2) : 0;
      r.gain.gain.setTargetAtTime(w, t, 0.04);
    }
    this.tone.frequency.setTargetAtTime(900 + 1500 * revs + 9000 * load * (0.35 + 0.65 * revs), t, 0.05);
    const level = loud * up * (0.42 + 0.16 * revs + 0.42 * load);
    if (dip) this.out.gain.setTargetAtTime(level * 0.3, t, 0.008);
    this.out.gain.setTargetAtTime(level, t + (dip ? 0.055 : 0), dip ? 0.02 : 0.045);
  }

  dispose(at = 0): void {
    this.cutStart(0.03);
    for (const r of this.runs) r.src.stop(this.ctx.currentTime + at);
    window.setTimeout(() => this.out.disconnect(), at * 1000 + 100);
  }
}
