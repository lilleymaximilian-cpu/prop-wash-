import type { Vehicle } from './vehicle';

/** The flat-six, made from scratch: every firing is a short pulse, six to two turns, run through the exhaust's resonances. */
const WORKLET = `
class Flat6 extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'rpm', defaultValue: 900, automationRate: 'k-rate' }, { name: 'load', defaultValue: 0, automationRate: 'k-rate' }, { name: 'cut', defaultValue: 0, automationRate: 'k-rate' }]; }
  constructor() { super(); this.ph = 0; this.k = 0; this.r = 900; this.l = 0; this.env = 0; this.bank = [0, 0]; this.amp = [1, .93, 1.04, .96, 1.02, .9]; this.n = 0; this.pop = 0;
    this.f = [[92, .985, .9], [185, .982, .8], [410, .972, .75], [930, .955, .6], [2150, .92, .42], [3900, .86, .22]].map(([f, q, g]) => ({ f, q, g, a: 0, b: 0, c: 0, d: 0 })); this.hp = 0; this.lp = 0; this.in = 0; }
  process(_, out, p) {
    const L = out[0][0], R = out[0][1] || L, tr = p.rpm[0], tl = p.load[0], cut = p.cut[0];
    for (let i = 0; i < L.length; i++) {
      this.r += (tr - this.r) * .0018; this.l += (tl - this.l) * .0025; const r = this.r, l = this.l, hz = r / 20; this.ph += hz / sampleRate;
      if (this.ph >= 1) { this.ph -= 1; this.k = (this.k + 1) % 6; this.env = this.amp[this.k] * (.97 + Math.random() * .06) * (cut > .5 && Math.random() < .55 ? .1 : 1); if (l < .12 && r > 3600 && Math.random() < .035) this.pop = 1; }
      const t = this.ph, w = Math.max(.10, .34 - r / 40000), pulse = this.env * (t < w ? Math.sin(Math.PI * t / w) ** 2 : -.32 * Math.sin(Math.PI * (t - w) / (1 - w)));
      const noise = Math.random() * 2 - 1; this.n += (noise - this.n) * (.12 + r / 22000); this.pop *= .9985; const rough = Math.sin(this.ph * Math.PI * 2 + this.k * 2.1) * .12;
      const x = pulse * (.34 + .66 * l) + this.n * (.05 + .20 * l * r / 9000) * (.4 + Math.max(0, pulse)) + this.pop * noise * .5 + rough * .2;
      let y = x * .42; const bright = .35 + .75 * r / 9000;
      for (let k = 0; k < 6; k++) { const z = this.f[k], c = 2 * z.q * Math.cos(2 * Math.PI * z.f * (1 + r / 60000) / sampleRate), v = x * (1 - z.q) * 3.2 + c * z.a - z.q * z.q * z.b; z.b = z.a; z.a = v; y += v * z.g * (k > 2 ? bright * (k > 3 ? l * .8 + .25 : 1) : 1); }
      const wh = Math.sin(this.in += 2 * Math.PI * hz * 2.02 / sampleRate) * .035 * l * r / 9000; if (this.in > 6.2831853) this.in -= 6.2831853;     // intake howl
      y += wh; this.hp += (y - this.hp) * .004; y -= this.hp; y = Math.tanh(y * (1.1 + l * 1.5)) * (.30 + .34 * l + .22 * r / 9000); this.lp += (y - this.lp) * (.32 + .5 * bright); L[i] = this.lp; R[i] = this.lp;
    } return true;
  }
} registerProcessor('flat6', Flat6);`;

export class Sound {
  private ctx: AudioContext | null = null; private eng: AudioWorkletNode | null = null; private master!: GainNode; private road!: GainNode; private roadF!: BiquadFilterNode; private wind!: GainNode; private squeal!: GainNode; private squealF!: BiquadFilterNode; private rain!: GainNode; private horn!: GainNode; private cabin!: BiquadFilterNode; private noise!: AudioBuffer; volume = 0.7; private lastHit = 0;
  get ready(): boolean { return !!this.eng; }
  /** Browsers only allow sound after a key or click. */
  async start(): Promise<void> {
    if (this.ctx) { void this.ctx.resume(); return; } const c = this.ctx = new AudioContext(); void c.resume(); const m = this.master = c.createGain(); m.gain.value = this.volume; const comp = c.createDynamicsCompressor(); m.connect(comp).connect(c.destination); this.cabin = c.createBiquadFilter(); this.cabin.type = 'lowpass'; this.cabin.frequency.value = 18000; this.cabin.connect(m);
    const b = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type: BiquadFilterType, f: number, q: number): [GainNode, BiquadFilterNode] => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(this.cabin); s.start(Math.random()); return [g, fl]; };
    [this.road, this.roadF] = loop('lowpass', 260, 0.5); [this.wind] = loop('bandpass', 700, 0.4); [this.squeal, this.squealF] = loop('bandpass', 950, 14); [this.rain] = loop('highpass', 3500, 0.3);
    this.horn = c.createGain(); this.horn.gain.value = 0; this.horn.connect(this.cabin); for (const f of [415, 523]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const l = c.createBiquadFilter(); l.frequency.value = 2200; o.connect(l).connect(this.horn); o.start(); }
    const u = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })); await c.audioWorklet.addModule(u); this.eng = new AudioWorkletNode(c, 'flat6', { outputChannelCount: [2] }); this.eng.connect(this.cabin);
  }
  update(v: Vehicle, inside: boolean, wet: number, horn: boolean, paused: boolean): void {
    if (!this.ctx || !this.eng) return; const t = this.ctx.currentTime, set = (p: AudioParam, x: number, k = 0.05) => p.setTargetAtTime(x, t, k), sp = v.vel.length(), sl = Math.max(...v.wheels.map((w) => w.slide)), a = (n: string) => this.eng!.parameters.get(n)!;
    set(this.master.gain, paused ? 0 : this.volume); a('rpm').setValueAtTime(v.rpm, t); a('load').setValueAtTime(v.shifting > 0 ? 0 : v.load, t); a('cut').setValueAtTime(v.rpm > 8950 || v.tcOn > 0.5 ? 1 : 0, t);
    set(this.road.gain, Math.min(0.5, sp / 90) * (inside ? 0.8 : 0.5)); set(this.roadF.frequency, 160 + sp * 9); set(this.wind.gain, Math.min(0.35, (sp / 75) ** 2 * 0.4)); set(this.squeal.gain, Math.min(1.4, Math.max(0, sl - 1.2) * 0.28) * (1 - wet * 0.8)); set(this.squealF.frequency, 820 + Math.min(sl, 14) * 22); set(this.rain.gain, wet > 0.5 ? (inside ? 0.09 : 0.05) : 0, 0.5); set(this.horn.gain, horn ? 0.14 : 0, 0.01); set(this.cabin.frequency, inside ? 3800 : 18000);
    if (v.impact > 1.2 && t - this.lastHit > 0.12) { this.lastHit = t; this.thud(Math.min(1, v.impact / 9)); }
  }
  private thud(k: number): void { const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = 300 + k * 1800; g.gain.setValueAtTime(0.9 * k + 0.1, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.28); s.connect(f).connect(g).connect(this.master); s.start(0, Math.random()); s.stop(c.currentTime + 0.3); }
}
