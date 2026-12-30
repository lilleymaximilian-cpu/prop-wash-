import type { Voice } from '../physics/traits';
import { drillSound } from './drill';
import { config } from '../config';
import { mixer } from './mixer';
import { loadV10, playCrank, V10, v10Ready } from './v10';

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
  /** Recorded AR-15 shots (five takes each), loaded in the background. */
  private arLoud: AudioBuffer[] = [];
  private arSupp: AudioBuffer[] = [];
  /** The helicopter's rotor: band-passed noise chopped by a square-wave LFO at the blade rate. */
  private readonly heliGain: GainNode;
  /** Car engine: see setEngine. */
  private readonly engine: {
    out: GainNode;
    filter: BiquadFilterNode;
    boom: BiquadFilterNode;
    rasp: BiquadFilterNode;
    tone: OscillatorNode;
    tone2: OscillatorNode;
    crank: OscillatorNode;
    pulse: OscillatorNode;
    whine: OscillatorNode;
    whineGain: GainNode;
    exhaust: GainNode;
    exhaustFilter: BiquadFilterNode;
    intake: GainNode;
    intakeFilter: BiquadFilterNode;
    tyres: GainNode;
    tyreFilter: BiquadFilterNode;
    screech: GainNode;
    screechFilter: BiquadFilterNode;
  };
  private readonly heliFilter: BiquadFilterNode;
  private readonly heliChop: GainNode;
  /** Takes the edge off the rotor: duller still from inside the cabin. */
  private readonly heliTone: BiquadFilterNode;
  /** The blade-slap beat (Hz), from the rotor speed. */
  private heliBeat: OscillatorNode | null = null;
  /** A low thrum under the slap, at the blade rate. */
  private readonly heliThrum: GainNode;
  private heliThrumOsc: OscillatorNode | null = null;
  private started = false;
  /** The launcher's lock tone, made on first use. */
  private lock: { g: GainNode; next: number } | null = null;
  /** How loud the car engine is right now (0 when not driving), for the mix. */
  private engineMix = 0;
  /** Smoothed motor speeds, and when they were last updated (ms). */
  private readonly smoothed: number[] = [];
  private lastUpdate = performance.now();

  constructor(volume: number, motorVolume: number) {
    const ctx = this.ctx;
    this.loadTakes();
    loadV10(ctx);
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
    this.heliTone = ctx.createBiquadFilter();
    this.heliTone.type = 'lowpass';
    this.heliTone.frequency.value = 2200;
    this.heliTone.Q.value = 0.5;
    this.heliTone.connect(this.heliGain);
    this.heliChop = gain(ctx, 0.5, this.heliTone);
    this.heliThrum = gain(ctx, 0, this.heliGain);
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
  /**
   * The nearest helicopter's rotor, `distance` m away (null: none about).
   * `rotor`: how fast its blades turn (0–1; the one you can fly spins up and
   * down), and `inside`: you're in it, so it's muffled by the cabin and not
   * as loud as standing right under it.
   */
  setHelicopter(distance: number | null, rotor = 1, inside = false): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const near = distance === null || !Number.isFinite(distance) ? 0 : 1 / (1 + (distance / 70) ** 2);
    // While driving, the rotor sits back a little and higher up, above the
    // engine's note, so the two don't blur into one drone.
    const e = this.engineMix;
    const level = (inside ? 0.42 : 0.7) * near * (1 - 0.35 * e);
    this.heliGain.gain.setTargetAtTime(level, t, 0.15);
    const pitch = distance === null ? 180 : 140 + 200 / (1 + distance / 60);
    this.heliFilter.frequency.setTargetAtTime(pitch * (1 + 0.6 * e) * (0.6 + 0.4 * rotor), t, 0.2);
    this.heliTone.frequency.setTargetAtTime(inside ? 900 : 1600 + 1400 * (1 - near), t, 0.2);
    // Four blades at full rotor speed: about 17 slaps a second, slower as it spins up or down.
    const beat = 4 + 13 * Math.max(0, Math.min(1, rotor));
    this.heliBeat?.frequency.setTargetAtTime(beat, t, 0.1);
    this.heliThrumOsc?.frequency.setTargetAtTime(beat * 4, t, 0.1);
    this.heliThrum.gain.setTargetAtTime((inside ? 0.1 : 0.07) * Math.min(1, rotor), t, 0.2);
    mixer.duck(e, near * (inside ? 0.7 : 1));
  }

  private bell: GainNode | null = null;
  /** The bank's alarm, `distance` m off (null: not ringing): a hammered electric bell. */
  setBell(distance: number | null): void {
    if (!this.started) return;
    const near = distance === null || distance > 160 ? 0 : 1 / (1 + (distance / 22) ** 1.5);
    if (!this.bell) {
      if (!near) return;
      const ctx = this.ctx;
      this.bell = gain(ctx, 0, this.master);
      const hammer = gain(ctx, 0.5, this.bell);
      // The clapper: about fourteen strokes a second.
      const beat = ctx.createOscillator();
      beat.type = 'triangle';
      beat.frequency.value = 14;
      const depth = ctx.createGain();
      depth.gain.value = 0.5;
      beat.connect(depth);
      // The hammer runs a little unevenly, and the high ring is kept down.
      const run = ctx.createOscillator();
      run.frequency.value = 0.9;
      const wander = ctx.createGain();
      wander.gain.value = 1.3;
      run.connect(wander).connect(beat.frequency);
      run.start();
      depth.connect(hammer.gain);
      for (const [f, a] of [[1240, 0.5], [2060, 0.3], [3370, 0.1], [4900, 0.03]] as const) {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        gain(ctx, a, hammer, o);
        o.start();
      }
      beat.start();
    }
    this.bell.gain.setTargetAtTime(near * 0.09, this.ctx.currentTime, 0.12);
  }

  private drillNodes: { out: GainNode; tone: BiquadFilterNode } | null = null;
  /** When the drill last started up (audio clock, s). */
  private drillFrom = 0;
  private drilling = false;
  /**
   * The vault drill, `distance` m off (null: stopped). Plain from beside it,
   * a dull rumble across the hall and gone outside; once it's been going a
   * few seconds it settles down under everything else.
   */
  setDrill(distance: number | null): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const near = distance === null || distance > 34 ? 0 : (1 / (1 + (distance / 5) ** 1.7)) * Math.min(1, (34 - distance) / 8);
    if (near && !this.drilling) this.drillFrom = t;
    this.drilling = near > 0;
    if (!this.drillNodes) {
      if (!near) return;
      const ctx = this.ctx;
      const out = gain(ctx, 0, this.master);
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.Q.value = 0.3;
      tone.connect(out);
      // Two takes of different lengths over each other: they don't line up again for over a minute.
      for (const [secs, seed, a] of [[11.3, 7, 0.75], [7.7, 23, 0.45]] as const) {
        const data = drillSound(24000, secs, seed);
        const buffer = ctx.createBuffer(1, data.length, 24000);
        buffer.copyToChannel(data, 0);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        gain(ctx, a, tone, src);
        src.start();
      }
      this.drillNodes = { out, tone };
    }
    const settled = 0.45 + 0.55 * Math.exp(-Math.max(0, t - this.drillFrom - 3) / 5);
    this.drillNodes.out.gain.setTargetAtTime(near * 0.2 * settled, t, near ? 0.25 : 0.12);
    this.drillNodes.tone.frequency.setTargetAtTime(380 + 3000 * near, t, 0.15);
  }

  private siren: { out: GainNode; tone: BiquadFilterNode } | null = null;
  /** The nearest police siren, `distance` m off (null for none): a two-stage wail, duller and quieter the further away. */
  setSiren(distance: number | null): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const near = distance === null || distance > 330 ? 0 : 1 / (1 + (distance / 32) ** 1.5);
    if (!this.siren) {
      if (!near) return;
      const ctx = this.ctx;
      const out = gain(ctx, 0, this.master);
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.connect(out);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 880;
      const edge = ctx.createOscillator();
      edge.type = 'square';
      edge.frequency.value = 880;
      // Up and down about once every three seconds.
      const wail = ctx.createOscillator();
      wail.type = 'triangle';
      wail.frequency.value = 0.32;
      const depth = ctx.createGain();
      depth.gain.value = 330;
      wail.connect(depth);
      depth.connect(osc.frequency);
      depth.connect(edge.frequency);
      // It's never quite the same twice: the sweep itself quickens and slows.
      const drift = ctx.createOscillator();
      drift.frequency.value = 0.043;
      const about = ctx.createGain();
      about.gain.value = 0.11;
      drift.connect(about).connect(wail.frequency);
      drift.start();
      osc.connect(tone);
      gain(ctx, 0.07, tone, edge);
      osc.start();
      edge.start();
      wail.start();
      this.siren = { out, tone };
    }
    this.siren.out.gain.setTargetAtTime(near * 0.075, t, near ? 0.25 : 0.7);
    this.siren.tone.frequency.setTargetAtTime(500 + 2400 * near, t, 0.2);
  }

  /**
   * The car's engine: `revs` 0 (idle) to 1 (redline), `load` 0–1 (how hard
   * it's being pushed: louder and brighter on the throttle). Null switches it off.
   */
  /** The engine of what you're in, when it isn't an ordinary car's (physics/traits.ts); null for that. Set it before setEngine. */
  voice: Voice | null = null;

  setEngine(revs: number | null, load = 0, speed = 0, skid = 0, heavy = false, diesel = false, v10 = false): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    // A supercar has the recorded V10; everything else the made-up V8 (which then keeps only its tyres and gearbox).
    const real = v10 && !heavy && revs !== null && v10Ready();
    if (real) this.v10 ??= new V10(this.ctx, this.motorBus);
    this.v10?.set(real ? Math.max(0, (revs - 0.15) / 0.85) : null, load, 0.95);
    const e = this.engine;
    this.engineMix = revs === null ? 0 : 0.6 + 0.25 * revs + 0.15 * load;
    // The tank has its own voice (a gas turbine and clanking tracks); the V8 rests.
    const vo = this.voice;
    this.tankVoice(revs !== null && (heavy || vo?.tracks) ? revs : null, load, speed, !heavy);
    if (revs !== null && heavy) {
      e.out.gain.setTargetAtTime(0, t, 0.08);
      e.tyres.gain.setTargetAtTime(0, t, 0.08);
      e.screech.gain.setTargetAtTime(0, t, 0.05);
      e.whineGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }
    if (revs === null) {
      e.out.gain.setTargetAtTime(0, t, 0.08);
      e.tyres.gain.setTargetAtTime(0, t, 0.08);
      e.screech.gain.setTargetAtTime(0, t, 0.05);
      e.whineGain.gain.setTargetAtTime(0, t, 0.08);
      this.lastLoad = 0;
      return;
    }
    // Tyre squeal while sliding: a narrow band of noise that rises in pitch as the slide gets worse.
    e.screech.gain.setTargetAtTime(0.16 * skid, t, 0.04);
    e.screechFilter.frequency.setTargetAtTime(1300 + 900 * skid, t, 0.05);
    // A V8: 800 rpm idle to a 7000 rpm redline. The voice's fundamental is one whole
    // firing cycle (two turns of the crank), so the uneven bangs come round at rpm / 120;
    // the eight firings a cycle are the main note. A little wander keeps it alive.
    // (The bus is a big slow diesel: a low clatter that never revs past 2300.)
    const rpm = vo ? vo.idle + revs * vo.span : diesel ? 620 + revs * 1700 : 800 + revs * 6200;
    // (Fewer cylinders than the V8 whose bangs these are: they come that much further apart.)
    const cycle = (rpm / 120) * (vo ? vo.cyl / 8 : 1) * (1 + (Math.random() - 0.5) * 0.006);
    const fire = cycle * 8;
    e.tone.frequency.setTargetAtTime(cycle, t, 0.035);
    e.tone2.frequency.setTargetAtTime(cycle * 1.0035, t, 0.035);
    e.crank.frequency.setTargetAtTime(cycle * 2, t, 0.035);
    e.pulse.frequency.setTargetAtTime(fire, t, 0.035);
    // Muffled at idle and coasting, opening up (and getting raspier) on the throttle.
    e.filter.frequency.setTargetAtTime((260 + revs * 1500 + load * 1300) * (vo?.bright ?? 1), t, 0.05);
    e.boom.frequency.setTargetAtTime(90 + revs * 60, t, 0.1);
    e.rasp.frequency.setTargetAtTime(Math.min(1800, fire * 2.2), t, 0.05);
    e.rasp.gain.setTargetAtTime(2 + 6 * load * revs, t, 0.06);
    // (Just started: nothing until the starter's done.)
    const running = !real && this.ctx.currentTime >= this.crankTill;
    e.out.gain.setTargetAtTime(running && !vo?.electric ? (0.13 + 0.06 * revs + 0.1 * load) * (vo?.level ?? 1) : 0, t, 0.05);
    e.exhaust.gain.setTargetAtTime(0.03 + 0.12 * load * (0.3 + revs), t, 0.05);
    e.exhaustFilter.frequency.setTargetAtTime(fire * 1.5, t, 0.04);
    // Induction roar: a breathy band that rises with revs, only really there on the throttle.
    e.intake.gain.setTargetAtTime(0.012 + 0.06 * load * revs, t, 0.06);
    e.intakeFilter.frequency.setTargetAtTime(500 + revs * 1600, t, 0.06);
    // Gearbox whine with road speed, faint.
    const v = Math.min(1, Math.abs(speed) / 60);
    e.whine.frequency.setTargetAtTime(180 + Math.abs(speed) * 22, t, 0.1);
    if (vo?.electric) {
      // Little electric motors: a thin whine that climbs with speed, and nothing at all standing still.
      const s = Math.min(1, Math.abs(speed) / 7);
      e.whine.frequency.setTargetAtTime(240 + 900 * s, t, 0.06);
      e.whineGain.gain.setTargetAtTime(0.035 * Math.min(1, s * 3) * (0.5 + 0.5 * load), t, 0.06);
    } else e.whineGain.gain.setTargetAtTime(0.012 * v * (0.3 + load), t, 0.1);
    // Tyre roar: low rumble that grows with road speed.
    e.tyres.gain.setTargetAtTime(0.12 * v * v, t, 0.1);
    e.tyreFilter.frequency.setTargetAtTime(250 + 500 * v, t, 0.1);
    // Lifting off hard at high revs: a few pops and crackles from the exhaust.
    if (this.lastLoad > 0.55 && load < 0.15 && revs > 0.45) this.overrun(revs);
    this.lastLoad = load;
  }

  private tank: {
    out: GainNode; whine: OscillatorNode; whine2: OscillatorNode; whineFilter: BiquadFilterNode; whineGain: GainNode;
    rush: BiquadFilterNode; rushGain: GainNode; rumble: OscillatorNode; rumbleGain: GainNode; growl: BiquadFilterNode; growlGain: GainNode;
    clank: OscillatorNode; clankDepth: GainNode; clankFilter: BiquadFilterNode;
  } | null = null;

  /**
   * A tank's engine: a gas turbine's rising whistle and rushing air over a deep
   * rumble, and the tracks clanking over the sprockets faster as it speeds up.
   * Built the first time it's needed. Null silences it.
   */
  private tankVoice(revs: number | null, load: number, speed: number, tracksOnly = false): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (revs === null) {
      if (this.tank) this.tank.out.gain.setTargetAtTime(0, t, 0.15);
      return;
    }
    if (!this.tank) {
      const out = gain(ctx, 0, this.motorBus);
      // Turbine whistle: two detuned tones through a resonant band.
      const whineFilter = ctx.createBiquadFilter();
      whineFilter.type = 'bandpass';
      whineFilter.Q.value = 3;
      const whineGain = gain(ctx, 0, out, whineFilter);
      const whine = ctx.createOscillator();
      whine.type = 'sawtooth';
      whine.connect(whineFilter);
      const whine2 = ctx.createOscillator();
      whine2.type = 'triangle';
      whine2.connect(whineFilter);
      // Rushing air through the intakes and exhaust.
      const rush = ctx.createBiquadFilter();
      rush.type = 'bandpass';
      rush.Q.value = 0.7;
      const rushGain = gain(ctx, 0, out, rush);
      const air = this.noiseSource();
      air.connect(rush);
      // Deep rumble: a low tone and low-passed noise you feel more than hear.
      const rumbleGain = gain(ctx, 0, out);
      const rumble = ctx.createOscillator();
      rumble.type = 'triangle';
      rumble.connect(rumbleGain);
      const growl = ctx.createBiquadFilter();
      growl.type = 'lowpass';
      growl.frequency.value = 140;
      const growlGain = gain(ctx, 0, out, growl);
      const deep = this.noiseSource();
      deep.connect(growl);
      // Tracks: a metallic band of noise switched on and off by a square wave at the link rate.
      const clankFilter = ctx.createBiquadFilter();
      clankFilter.type = 'bandpass';
      clankFilter.frequency.value = 1100;
      clankFilter.Q.value = 2.5;
      const clankAmp = gain(ctx, 0, out, clankFilter);
      const clankDepth = ctx.createGain();
      clankDepth.gain.value = 0;
      clankDepth.connect(clankAmp.gain);
      const clank = ctx.createOscillator();
      clank.type = 'square';
      clank.connect(clankDepth);
      const metal = this.noiseSource();
      metal.connect(clankFilter);
      for (const o of [whine, whine2, rumble, clank]) o.start();
      for (const n of [air, deep, metal]) n.start(0, Math.random() * 1.5);
      this.tank = { out, whine, whine2, whineFilter, whineGain, rush, rushGain, rumble, rumbleGain, growl, growlGain, clank, clankDepth, clankFilter };
    }
    const k = this.tank;
    const v = Math.min(1, Math.abs(speed) / 19);
    const spin = 0.35 + 0.65 * revs; // the turbine never stops spinning
    k.out.gain.setTargetAtTime(0.5, t, 0.2);
    k.whine.frequency.setTargetAtTime(620 + 1500 * spin, t, 0.25);
    k.whine2.frequency.setTargetAtTime((620 + 1500 * spin) * 1.502, t, 0.25);
    k.whineFilter.frequency.setTargetAtTime(900 + 2200 * spin, t, 0.25);
    k.whineGain.gain.setTargetAtTime(tracksOnly ? 0 : 0.018 + 0.03 * spin, t, 0.2);
    k.rush.frequency.setTargetAtTime(500 + 1400 * spin, t, 0.2);
    k.rushGain.gain.setTargetAtTime(tracksOnly ? 0 : 0.05 + 0.16 * load + 0.05 * spin, t, 0.15);
    k.rumble.frequency.setTargetAtTime(32 + 22 * spin, t, 0.2);
    k.rumbleGain.gain.setTargetAtTime(0.16 + 0.1 * load, t, 0.15);
    k.growlGain.gain.setTargetAtTime((0.5 + 0.6 * load + 0.4 * v) * (tracksOnly ? 0.5 : 1), t, 0.15);
    k.clank.frequency.setTargetAtTime(Math.max(0.5, Math.abs(speed) * 2.2), t, 0.1);
    k.clankDepth.gain.setTargetAtTime(0.07 * Math.min(1, Math.abs(speed) / 2), t, 0.1);
    k.clankFilter.frequency.setTargetAtTime(800 + 600 * v, t, 0.2);
  }

  /** How hard the throttle was last frame (for the overrun pops). */
  private lastLoad = 0;
  private v10: V10 | null = null;
  /** When a car being started has caught (audio clock, s). */
  private crankTill = 0;

  /** Turning the key, on getting into a parked car: `v10` for a supercar, `diesel` for something big and slow to turn over. */
  startCar(v10: boolean, diesel = false): void {
    if (!this.started || !v10Ready()) return;
    if (v10) {
      this.v10 ??= new V10(this.ctx, this.motorBus);
      this.v10.start(0.65);
    } else this.crankTill = this.ctx.currentTime + playCrank(this.ctx, this.motorBus, diesel ? 0.4 : 0.45, diesel ? 0.78 : 1.08) - 0.05;
  }

  /** Pops and crackles on the overrun: short bursts of noise with a thump, scattered over half a second. */
  private overrun(revs: number): void {
    const ctx = this.ctx;
    const n = 3 + Math.floor(Math.random() * 4 + revs * 3);
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + 0.05 + Math.random() * (0.25 + 0.4 * revs);
      const src = this.noiseSource();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 500 + Math.random() * 900;
      bp.Q.value = 1.2;
      src.connect(bp);
      const g = gain(ctx, 0, this.engine.out, bp);
      const level = (0.6 + Math.random() * 0.8) * (i === 0 ? 1.4 : 1);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03 + Math.random() * 0.04);
      src.start(t, Math.random() * 1.5);
      src.stop(t + 0.1);
    }
  }

  /**
   * The engine voice. Its core is one whole firing cycle of a cross-plane V8
   * as a single waveform: eight sharp pressure pulses, unevenly spaced and
   * unequal in strength (the two banks breathe differently), which is what
   * gives a V8 its burble rather than a buzz. Two copies a hair apart in pitch
   * beat slowly against each other. Then a deeper crank rumble, exhaust noise
   * throbbing with every firing, an induction roar, and two resonances (the
   * boom of the exhaust and a rasp higher up) before the low-pass.
   */
  private buildEngine(): DroneSound['engine'] {
    const ctx = this.ctx;
    const out = gain(ctx, 0, this.motorBus);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.8;
    filter.connect(out);
    const rasp = ctx.createBiquadFilter();
    rasp.type = 'peaking';
    rasp.Q.value = 1.4;
    rasp.connect(filter);
    const boom = ctx.createBiquadFilter();
    boom.type = 'peaking';
    boom.Q.value = 1.1;
    boom.gain.value = 7;
    boom.connect(rasp);
    const wave = v8Wave(ctx);
    const tone = ctx.createOscillator();
    tone.setPeriodicWave(wave);
    gain(ctx, 0.6, boom, tone);
    const tone2 = ctx.createOscillator();
    tone2.setPeriodicWave(wave);
    gain(ctx, 0.3, boom, tone2);
    const crank = ctx.createOscillator();
    crank.type = 'sine';
    gain(ctx, 0.25, boom, crank);
    // Exhaust: band-passed noise, its level throbbing with the firing pulse.
    const exhaustFilter = ctx.createBiquadFilter();
    exhaustFilter.type = 'bandpass';
    exhaustFilter.Q.value = 1.0;
    const exhaust = gain(ctx, 0, boom);
    const chop = gain(ctx, 0.5, exhaust, exhaustFilter);
    const pulse = ctx.createOscillator();
    pulse.type = 'sine';
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    pulse.connect(depth).connect(chop.gain);
    // Induction: a breathy band of noise.
    const intakeFilter = ctx.createBiquadFilter();
    intakeFilter.type = 'bandpass';
    intakeFilter.Q.value = 0.9;
    const intake = gain(ctx, 0, filter, intakeFilter);
    // Gearbox whine.
    const whine = ctx.createOscillator();
    whine.type = 'sine';
    const whineGain = gain(ctx, 0, this.motorBus, whine);
    const tyreFilter = ctx.createBiquadFilter();
    tyreFilter.type = 'lowpass';
    const tyres = gain(ctx, 0, this.motorBus, tyreFilter);
    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.Q.value = 9;
    const screech = gain(ctx, 0, this.motorBus, screechFilter);
    return { out, filter, boom, rasp, tone, tone2, crank, pulse, whine, whineGain, exhaust, exhaustFilter, intake, intakeFilter, tyres, tyreFilter, screech, screechFilter };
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

  /** When the last enemy gunshot is due to be heard (context time), to thin out overlapping pops. */
  private lastPop = -1;

  /** A distant rifle shot: a short, bright pop that arrives late and quiet the further away it is. */
  gunshot(distance: number): void {
    if (!this.started) return;
    // Far-off soldiers aren't heard at all, and shots landing on top of each other count as one.
    if (distance > 170) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + distance / 343;
    if (Math.abs(t - this.lastPop) < 0.05) return;
    this.lastPop = t;
    const level = 0.26 / (1 + distance / 18);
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
   * a pop with the echo trailing after. `level` scales the whole shot (a
   * rapid-fire gun's rounds overlap, so each is quieter). `heavy`: the calibre, from a snappy
   * SMG (0.7) through the carbine (1) to the deep boom of a shotgun or a
   * long-range rifle (1.5 and up): lower, longer and heard further off.
   */
  rifleShot(distance = 0, suppressed = false, heavy = 1, level = 1): void {
    if (!this.started) return;
    // The AR-15 (calibre 1) uses the real recordings once they've loaded.
    const takes = suppressed ? this.arSupp : this.arLoud;
    if (heavy === 1 && takes.length) {
      this.playTake(takes, distance, level, suppressed);
      return;
    }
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
    cg.gain.linearRampToValueAtTime(Math.min(0.85, 0.75 * near * deep) * level, t + 0.002);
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
    bg.gain.linearRampToValueAtTime((0.6 * near + 0.08) * level, t + 0.004);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16 * heavy + distance / 1500);
    body.start(t, Math.random() * 1.5);
    body.stop(t + 0.3 * heavy + distance / 1500);
    // Thump: a falling sine kick you feel more than hear.
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(150 / deep, t);
    thump.frequency.exponentialRampToValueAtTime(42 / deep, t + 0.1 * deep);
    const tg = gain(ctx, 0, this.master, thump);
    tg.gain.setValueAtTime(0, t);
    tg.gain.linearRampToValueAtTime(Math.min(1, 0.9 * near * near * deep) * level, t + 0.004);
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
    eg.gain.linearRampToValueAtTime((0.12 + 0.05 * near) * deep * level, te + 0.01);
    eg.gain.exponentialRampToValueAtTime(0.0001, te + 0.45 * heavy);
    echo.start(te, Math.random() * 1.5);
    echo.stop(te + 0.5 * heavy + 0.02);
    if (this.indoor) this.roomTail(t, (0.2 + 0.25 * near) * deep * level, heavy);
  }

  /** Indoors (the Warehouse): shots ring round the hall, a run of quick, dull reflections and a metallic tail. */
  indoor = false;
  private roomTail(t: number, level: number, heavy: number): void {
    const ctx = this.ctx;
    for (const [d, k, f] of [[0.035, 0.55, 2400], [0.071, 0.42, 1800], [0.118, 0.32, 1300], [0.19, 0.22, 1000], [0.29, 0.14, 800]] as const) {
      const src = this.noiseSource();
      const lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.value = f / Math.sqrt(heavy);
      lp.Q.value = 0.7;
      src.connect(lp);
      const g = gain(ctx, 0, this.master, lp);
      const ts = t + d + Math.random() * 0.01;
      g.gain.setValueAtTime(0.0001, ts);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * k), ts + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, ts + 0.22 * heavy + d);
      src.start(ts, Math.random() * 1.5);
      src.stop(ts + 0.3 * heavy + d + 0.02);
    }
    // The steel roof answering: a faint ringing tone that dies away.
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 180 + Math.random() * 40;
    const og = gain(ctx, 0, this.master, o);
    og.gain.setValueAtTime(0.0001, t + 0.02);
    og.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * 0.05), t + 0.04);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.start(t + 0.02);
    o.stop(t + 0.95);
  }

  /**
   * A footstep: boots on concrete (a soft scuff and heel) or on steel grating
   * and stairs (a hollow clank). `distance` m away, `pan` −1 (left) to 1
   * (right), `level` louder for running. Other people's steps carry ~25 m.
   */
  footstep(metal: boolean, distance = 0, pan = 0, level = 1): void {
    if (!this.started || distance > 26) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.005;
    const near = 1 / (1 + distance / 4);
    const out = ctx.createStereoPanner();
    out.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(this.master);
    const src = this.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = (metal ? 1900 : 1100) * (0.85 + Math.random() * 0.3);
    f.Q.value = metal ? 2.2 : 0.9;
    const g = gain(ctx, 0, out);
    const lvl = (metal ? 0.16 : 0.1) * near * level;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, lvl), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (metal ? 0.16 : 0.09));
    src.connect(f).connect(g);
    src.start(t, Math.random() * 1.5);
    src.stop(t + 0.2);
    if (metal) {
      // The grating rings for a moment.
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = 340 + Math.random() * 90;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      o.connect(bp);
      const og = gain(ctx, 0, out, bp);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.05 * near * level), t + 0.004);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.start(t);
      o.stop(t + 0.16);
    } else {
      // Heel thud.
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(55, t + 0.06);
      const og = gain(ctx, 0, out, o);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.12 * near * level), t + 0.005);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.start(t);
      o.stop(t + 0.1);
    }
  }

  /**
   * The Coach and Horses: a murmur of voices, glasses clinking and a jukebox,
   * `level` 0 (out of earshot) .. 1 (inside); `inside` opens the sound up, from
   * outside it's muffled through the walls.
   */
  private pub: { out: GainNode; lp: BiquadFilterNode; nextClink: number; nextBeat: number } | null = null;
  pubAmbience(level: number, inside: boolean): void {
    if (!this.started) return;
    const ctx = this.ctx;
    if (!this.pub) {
      if (level <= 0) return;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 700;
      const out = gain(ctx, 0, this.master, lp);
      // Voices: speech-band noise, several layers swelling and fading at their own slow rates.
      for (const [f, rate] of [[420, 0.37], [700, 0.53], [1100, 0.71], [560, 0.29]] as const) {
        const n = this.noiseSource();
        n.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = f;
        bp.Q.value = 1.6;
        n.connect(bp);
        const g = gain(ctx, 0.16, lp, bp);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = rate;
        const depth = ctx.createGain();
        depth.gain.value = 0.12;
        lfo.connect(depth).connect(g.gain);
        lfo.start();
        n.start(ctx.currentTime + Math.random());
      }
      this.pub = { out, lp, nextClink: 0, nextBeat: 0 };
    }
    const p = this.pub;
    const now = ctx.currentTime;
    p.out.gain.setTargetAtTime(0.09 * level, now, 0.5);
    p.lp.frequency.setTargetAtTime(inside ? 3200 : 650, now, 0.3);
    if (level <= 0.02) return;
    // A glass set down or clinked now and then.
    if (now >= p.nextClink) {
      p.nextClink = now + 0.6 + Math.random() * 2.8;
      const o = ctx.createOscillator();
      o.frequency.value = 2400 + Math.random() * 1800;
      const g = gain(ctx, 0, p.lp, o);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.05 + Math.random() * 0.05, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      o.start(now);
      o.stop(now + 0.27);
    }
    // The jukebox: a soft bass line and chord stabs, a bar at a time.
    if (now >= p.nextBeat - 0.1) {
      const bar = Math.max(now, p.nextBeat);
      const beat = 60 / 112;
      p.nextBeat = bar + beat * 4;
      const roots = [110, 87.31, 130.81, 98];
      const root = roots[Math.floor(bar / (beat * 4)) % 4]!;
      for (let i = 0; i < 4; i++) {
        const t = bar + i * beat;
        const b = ctx.createOscillator();
        b.type = 'triangle';
        b.frequency.value = i % 2 ? root * 1.5 : root;
        const bg = gain(ctx, 0, p.lp, b);
        bg.gain.setValueAtTime(0.0001, t);
        bg.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
        bg.gain.exponentialRampToValueAtTime(0.0001, t + beat * 0.9);
        b.start(t);
        b.stop(t + beat);
        if (i % 2 === 1) {
          for (const m of [2, 2.52, 3]) {
            const c = ctx.createOscillator();
            c.type = 'square';
            c.frequency.value = root * m;
            const cg = gain(ctx, 0, p.lp, c);
            cg.gain.setValueAtTime(0.0001, t);
            cg.gain.exponentialRampToValueAtTime(0.018, t + 0.01);
            cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
            c.start(t);
            c.stop(t + 0.25);
          }
        }
      }
    }
  }

  /** The Warehouse's ambient hum (lights, ventilation): 0 silent .. 1 full. */
  private hum: GainNode | null = null;
  arenaHum(level: number): void {
    if (!this.started) return;
    const ctx = this.ctx;
    if (!this.hum) {
      if (level <= 0) return;
      this.hum = gain(ctx, 0, this.master);
      for (const [f, a] of [[50, 0.5], [100, 0.35], [150, 0.12]] as const) {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        gain(ctx, a, this.hum, o);
        o.start();
      }
      const n = this.noiseSource();
      n.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      n.connect(lp);
      gain(ctx, 0.6, this.hum, lp);
      n.start();
    }
    this.hum.gain.setTargetAtTime(0.03 * level, ctx.currentTime, 0.6);
  }

  /**
   * Suppressed. A suppressor traps the muzzle blast, not the bullet: what's
   * left is a short, hard "clap" of gas leaving the can (like a nail gun:
   * quick attack, no boom, gone in ~30 ms), the supersonic bullet's whip-crack
   * (supersonic rounds only: everything but the .45 SMG), and, close by,
   * the bolt clacking back and slamming forward. The first shot after a
   * pause is louder: the "first-round pop" of air in the can burning.
   */
  private lastSuppressed = -10;
  private suppressedShot(distance: number, heavy = 1): void {
    const ctx = this.ctx;
    const t = ctx.currentTime + distance / 343;
    const near = 1 / (1 + distance / (14 * heavy));
    const first = ctx.currentTime - this.lastSuppressed > 2 ? 1.35 : 1;
    this.lastSuppressed = ctx.currentTime;
    const burst = (start: number, len: number, type: BiquadFilterType, freq: number, q: number, peak: number, attack: number) => {
      const src = this.noiseSource();
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      src.connect(f);
      const g = gain(ctx, 0, this.master, f);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, start + len);
      src.start(start, Math.random() * 1.5);
      src.stop(start + len + 0.02);
    };
    // Gas report: a tight mid-band clap, plus a little low punch under it.
    burst(t, 0.035 * Math.sqrt(heavy), 'bandpass', 1500 / Math.sqrt(heavy), 1.1, Math.min(0.7, 0.55 * near * first * Math.sqrt(heavy)), 0.0012);
    burst(t, 0.02, 'highpass', 2600, 0.7, 0.25 * near * first, 0.0008);
    const punch = ctx.createOscillator();
    punch.frequency.setValueAtTime(170 / Math.sqrt(heavy), t);
    punch.frequency.exponentialRampToValueAtTime(70, t + 0.04);
    const pg = gain(ctx, 0, this.master, punch);
    pg.gain.setValueAtTime(0.0001, t);
    pg.gain.exponentialRampToValueAtTime(0.28 * near * first, t + 0.002);
    pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    punch.start(t);
    punch.stop(t + 0.06);
    // Supersonic crack: very short and bright, and it carries much further than the gas.
    if (heavy >= 0.8) {
      const far = 1 / (1 + distance / 120);
      burst(t - distance / 343 * 0.3, 0.012, 'highpass', 3200, 0.7, 0.42 * far * Math.sqrt(heavy), 0.0006);
    }
    // The action cycling, heard close by: the bolt going back, then slamming home.
    if (distance < 15) {
      const c = 1 - distance / 15;
      burst(t + 0.008, 0.018, 'bandpass', 3000, 5, 0.2 * c, 0.001);
      burst(t + 0.038, 0.03, 'bandpass', 1700, 3.5, 0.26 * c, 0.001);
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
  /**
   * Hit confirmation: a short bright tick when your round lands; `heavy` (a
   * headshot) adds a metallic ping. `kill` plays a low thud with a rising
   * chirp on top so a kill is unmistakable even mid-fight.
   */
  /** Hit-sound level 0..1 (Audio → Hit sounds). */
  hitLevel = 1;

  hitConfirm(heavy: boolean, kill = false): void {
    if (!this.started || this.hitLevel <= 0.01) return;
    const L = this.hitLevel;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const tick = ctx.createOscillator();
    tick.type = 'square';
    tick.frequency.setValueAtTime(heavy ? 2400 : 1700, t);
    tick.frequency.exponentialRampToValueAtTime(heavy ? 1500 : 1100, t + 0.05);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    const tg = gain(ctx, 0, this.master);
    tick.connect(hp).connect(tg);
    tg.gain.setValueAtTime(0.0001, t);
    tg.gain.exponentialRampToValueAtTime((heavy ? 0.16 : 0.11) * L, t + 0.004);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    tick.start(t);
    tick.stop(t + 0.08);
    if (heavy) {
      const ping = ctx.createOscillator();
      ping.type = 'triangle';
      ping.frequency.value = 3300;
      const pg = gain(ctx, 0, this.master, ping);
      pg.gain.setValueAtTime(0.0001, t);
      pg.gain.exponentialRampToValueAtTime(0.09 * L, t + 0.006);
      pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      ping.start(t);
      ping.stop(t + 0.3);
    }
    if (kill) {
      // Kept subtle: one short, dull thud just after the hit tick, so a kill
      // reads as "heavier" without a jingle.
      const k0 = t + 0.02;
      const knock = this.noiseSource();
      const kf = ctx.createBiquadFilter();
      kf.type = 'lowpass';
      kf.frequency.value = 700;
      knock.connect(kf);
      const kg = gain(ctx, 0, this.master, kf);
      kg.gain.setValueAtTime(0.0001, k0);
      kg.gain.exponentialRampToValueAtTime(0.12 * L, k0 + 0.002);
      kg.gain.exponentialRampToValueAtTime(0.0001, k0 + 0.06);
      knock.start(k0, Math.random());
      knock.stop(k0 + 0.08);
    }
  }

  /** A blade through the air: a quick rush of air sweeping up and away, with a thin steel edge to it. `level` 0–1 for distance. */
  bladeSwing(level = 1): void {
    if (!this.started || level < 0.02) return;
    const t = this.ctx.currentTime;
    const peak = t + 0.085;
    for (const [f0, f1, q, v] of [[500, 2100, 1.1, 0.34], [2400, 6200, 2.2, 0.1]] as const) {
      const src = this.noiseSource();
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = q;
      const k = 0.94 + Math.random() * 0.12;
      f.frequency.setValueAtTime(f0 * k, t);
      f.frequency.exponentialRampToValueAtTime(f1 * k, peak);
      f.frequency.exponentialRampToValueAtTime(f0 * 1.2, t + 0.24);
      const g = gain(this.ctx, 0, this.master);
      src.connect(f).connect(g);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v * level, peak);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      src.start(t, Math.random());
      src.stop(t + 0.3);
    }
  }

  /** The blade going through someone: a short wet slice, low and dull, no ring. */
  bladeCut(): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    for (const [type, f0, f1, v, len] of [['bandpass', 3200, 700, 0.42, 0.09], ['lowpass', 520, 140, 0.75, 0.16]] as const) {
      const src = this.noiseSource();
      const f = this.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(f1, t + len);
      const g = gain(this.ctx, 0, this.master);
      src.connect(f).connect(g);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.05);
      src.start(t, Math.random());
      src.stop(t + len + 0.08);
    }
  }

  /** Steel on something hard, or (soft) the blade being drawn. */
  bladeRing(strength: number): void {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    for (const [f, v, len] of [[2350, 0.09, 0.32], [3870, 0.06, 0.24], [6120, 0.035, 0.16]] as const) {
      const o = this.ctx.createOscillator();
      o.frequency.value = f * (0.985 + Math.random() * 0.03);
      const g = gain(this.ctx, 0, this.master, o);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v * strength, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.start(t);
      o.stop(t + len + 0.02);
    }
  }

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
  /** Context time before which no other zombie voice starts (keeps a crowd from turning into a wall of noise). */
  private zombieNext = 0;
  private stepNext = 0;
  private readonly cueNext: Record<string, number> = {};
  private readonly burstNext = { death: 0, snarl: 0, gore: 0, zap: 0 };
  private grit: WaveShaperNode | null = null;

  /** A soft-clipping stage that gives voices a torn, wet throat. Shared. */
  private gritStage(): WaveShaperNode {
    if (this.grit) return this.grit;
    const ws = this.ctx.createWaveShaper();
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 3.2) * 0.8;
    }
    ws.curve = curve;
    ws.oversample = '2x';
    ws.connect(this.master);
    this.grit = ws;
    return ws;
  }

  /**
   * A zombie's voice, `distance` m away: kept low and short (a crowd should
   * murmur, not shriek). Every call is different: a random vowel, length,
   * pitch and shape (a long moan, two broken syllables, or a choked stutter),
   * with breath mixed through it.
   * groan: a Shambler; rasp: a Sprinter's panting; growl: a Brute; hiss: a
   * Crawler or a spit; howl: a Screamer (low, not shrill); gurgle: a Bloater;
   * roar: Patient Zero; snarl: an attack; death: the last choke as it drops;
   * breath: right up close, in your ear.
   */
  zombieVoice(kind: 'groan' | 'rasp' | 'growl' | 'hiss' | 'howl' | 'gurgle' | 'roar' | 'snarl' | 'death' | 'breath', distance: number): void {
    if (!this.started || distance > 60) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const urgent = kind === 'howl' || kind === 'roar' || kind === 'snarl' || kind === 'death';
    if (!urgent && now < this.zombieNext) return;
    if (!urgent) this.zombieNext = now + 0.3;
    // Many dying at once (Cleanse, the cure): only a few death cries, spaced out.
    if (kind === 'death' || kind === 'snarl') {
      if (now < this.burstNext[kind]) return;
      this.burstNext[kind] = now + (kind === 'snarl' ? 0.35 : 0.15);
    }
    const t = now + 0.02;
    const near = 0.8 / (1 + distance / 12); // headroom: a crowd stacks up
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    // Muffled with distance.
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    // Enveloped, then part of it through the gritty throat stage.
    const out = gain(ctx, 0, this.master, lp);
    gain(ctx, 0.35, this.gritStage(), out);
    const env = (len: number, lvl: number, attack = 0.08) => {
      out.gain.setValueAtTime(0.0001, t);
      out.gain.exponentialRampToValueAtTime(lvl, t + attack);
      out.gain.setValueAtTime(lvl, t + len * 0.55);
      out.gain.exponentialRampToValueAtTime(0.0001, t + len);
    };
    const breath = (len: number, centre: number, lvl: number, at = t, inhale = false) => {
      const src = this.noiseSource();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(centre * (inhale ? 1.3 : 1), at);
      bp.frequency.linearRampToValueAtTime(centre * (inhale ? 1.6 : 0.8), at + len);
      bp.Q.value = 1.4;
      const g = gain(ctx, 0, lp);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(lvl, at + len * (inhale ? 0.6 : 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      src.connect(bp).connect(g);
      src.start(at, Math.random() * 1.5);
      src.stop(at + len + 0.05);
    };
    if (kind === 'hiss') {
      lp.frequency.value = 6000 * near + 1500;
      breath(r(0.35, 0.6), r(2200, 3000), 0.5);
      env(0.6, 0.18 * near, 0.04);
      return;
    }
    if (kind === 'rasp' || kind === 'breath') {
      // Ragged panting: two or three in-out breaths, the last one voiced.
      lp.frequency.value = kind === 'breath' ? 4000 : 2600 * near + 900;
      const n = kind === 'breath' ? 2 : 2 + Math.floor(Math.random() * 2);
      const gap = r(0.22, 0.32);
      for (let i = 0; i < n; i++) breath(gap * 0.9, r(1000, 1500), 0.5, t + i * gap, i % 2 === 0);
      env(n * gap + 0.1, (kind === 'breath' ? 0.22 : 0.13) * near, 0.03);
      return;
    }
    // Voiced kinds: a throat (sawtooth) through two vowel formants.
    const spec = {
      groan: { f: 95, len: 1.1, lp: 700, lvl: 0.2 },
      growl: { f: 58, len: 0.9, lp: 450, lvl: 0.3 },
      howl: { f: 165, len: 1.1, lp: 1200, lvl: 0.24 },
      gurgle: { f: 80, len: 0.9, lp: 550, lvl: 0.22 },
      roar: { f: 52, len: 1.6, lp: 800, lvl: 0.36 },
      snarl: { f: 120, len: 0.45, lp: 1600, lvl: 0.2 },
      death: { f: 105, len: 0.8, lp: 800, lvl: 0.26 },
    }[kind];
    const len = spec.len * r(0.75, 1.3);
    const f = spec.f * r(0.82, 1.18);
    lp.frequency.value = spec.lp * (0.55 + 0.45 * near) * r(0.85, 1.15);
    const voice = ctx.createOscillator();
    voice.type = 'sawtooth';
    // Pitch shape: moan (rise then sag), broken (two syllables), stutter, or a falling choke.
    const shape = kind === 'death' ? 3 : kind === 'snarl' ? 2 : Math.floor(Math.random() * 3);
    voice.frequency.setValueAtTime(f, t);
    const amp = gain(ctx, 1, lp);
    if (shape === 0) {
      voice.frequency.linearRampToValueAtTime(f * r(1.05, 1.15), t + len * 0.3);
      voice.frequency.exponentialRampToValueAtTime(f * r(0.65, 0.8), t + len);
    } else if (shape === 1) {
      voice.frequency.linearRampToValueAtTime(f * 1.1, t + len * 0.2);
      voice.frequency.setValueAtTime(f * 0.92, t + len * 0.45);
      voice.frequency.exponentialRampToValueAtTime(f * 0.7, t + len);
      amp.gain.setValueAtTime(1, t + len * 0.36);
      amp.gain.linearRampToValueAtTime(0.15, t + len * 0.42);
      amp.gain.linearRampToValueAtTime(1, t + len * 0.5);
    } else if (shape === 2) {
      // Choppy: the throat catching, several times a second.
      const chop = ctx.createOscillator();
      chop.type = 'square';
      chop.frequency.value = r(9, 15);
      const depth = ctx.createGain();
      depth.gain.value = 0.45;
      chop.connect(depth).connect(amp.gain);
      amp.gain.value = 0.6;
      voice.frequency.linearRampToValueAtTime(f * 1.2, t + len * 0.5);
      voice.frequency.exponentialRampToValueAtTime(f * 0.85, t + len);
      chop.start(t);
      chop.stop(t + len + 0.05);
    } else {
      // A falling choke that cuts off with a wet click.
      voice.frequency.exponentialRampToValueAtTime(f * 0.45, t + len);
      breath(0.25, 900, 0.6, t + len * 0.7);
    }
    // Slow wobble (fast and wet for a Bloater or a death gurgle).
    const wob = ctx.createOscillator();
    wob.frequency.value = kind === 'gurgle' || kind === 'death' ? r(9, 14) : r(4, 7);
    const wobble = ctx.createGain();
    wobble.gain.value = f * (kind === 'gurgle' || kind === 'death' ? 0.12 : 0.05);
    wob.connect(wobble).connect(voice.frequency);
    // Two formants for a vowel: "uh", "oh", "aa" or "eh", each a little off.
    const vowels: [number, number][] = [[520, 1200], [430, 850], [700, 1150], [480, 1700]];
    const [f1, f2] = vowels[Math.floor(Math.random() * vowels.length)]!;
    const dark = kind === 'growl' || kind === 'roar' ? 0.7 : 1;
    for (const [fc, q, g] of [[f1 * dark, 3, 1], [f2 * dark, 4, 0.5]] as const) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(fc * r(0.9, 1.1), t);
      bp.frequency.linearRampToValueAtTime(fc * r(0.75, 0.95), t + len);
      bp.Q.value = q;
      voice.connect(bp);
      bp.connect(gain(ctx, g * 2.2, amp));
    }
    gain(ctx, 0.35, amp, voice); // some raw throat, for weight
    // Breath through it all.
    breath(len, 1100, kind === 'snarl' ? 0.6 : 0.3);
    env(len, spec.lvl * near * r(0.8, 1.1), kind === 'snarl' ? 0.02 : 0.1);
    voice.start(t);
    wob.start(t);
    voice.stop(t + len + 0.05);
    wob.stop(t + len + 0.05);
  }

  /** A zombie's footstep: drag (shuffle), pad (sprint), thud (Brute), scrape (crawl). */
  zombieStep(kind: 'drag' | 'pad' | 'thud' | 'scrape', distance: number): void {
    if (!this.started || distance > 18) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (now < this.stepNext) return;
    this.stepNext = now + 0.08;
    const t = now + 0.01;
    const near = 1 / (1 + distance / 5);
    const src = this.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = kind === 'thud' ? 'lowpass' : 'bandpass';
    f.frequency.value = { drag: 900, pad: 1400, thud: 180, scrape: 2600 }[kind] * (0.85 + Math.random() * 0.3);
    f.Q.value = 0.8;
    const len = { drag: 0.32, pad: 0.07, thud: 0.18, scrape: 0.45 }[kind];
    const lvl = { drag: 0.09, pad: 0.11, thud: 0.4, scrape: 0.07 }[kind] * near;
    const g = gain(ctx, 0, this.master);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(lvl, t + (kind === 'drag' || kind === 'scrape' ? len * 0.4 : 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f).connect(g);
    src.start(t, Math.random() * 1.5);
    src.stop(t + len + 0.05);
    if (kind === 'thud') {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(70, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
      const og = gain(ctx, 0, this.master, o);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(0.5 * near, t + 0.01);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.start(t);
      o.stop(t + 0.25);
    }
  }

  /** A wet hit and spatter: a zombie torn apart, `distance` m away. */
  zombieGore(distance: number, big = false): void {
    if (!this.started || distance > 40) return;
    const ctx = this.ctx;
    if (ctx.currentTime < this.burstNext.gore) return;
    this.burstNext.gore = ctx.currentTime + 0.07;
    const t = ctx.currentTime + 0.01;
    const near = 1 / (1 + distance / 10);
    // The hit: a low thump.
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(big ? 90 : 130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const og = gain(ctx, 0, this.master, o);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime((big ? 0.5 : 0.3) * near, t + 0.005);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.start(t);
    o.stop(t + 0.2);
    // The squelch and spatter: a few short wet bursts.
    const n = big ? 6 : 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const at = t + 0.02 + i * (0.035 + Math.random() * 0.05);
      const src = this.noiseSource();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(600 + Math.random() * 900, at);
      bp.frequency.exponentialRampToValueAtTime(250, at + 0.08);
      bp.Q.value = 3;
      const g = gain(ctx, 0, this.master);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime((0.25 - i * 0.03) * near, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
      src.connect(bp).connect(g);
      src.start(at, Math.random() * 1.5);
      src.stop(at + 0.12);
    }
  }

  /** An electric crackle and buzz: a zombie fried (Cleanse). */
  /**
   * The cure canister bursting in the victory cutscene: a deep thump and
   * rumble, a rushing whoosh sweeping up, and a bright, hopeful chord that
   * swells out and rings away.
   */
  cureBurst(): void {
    if (!this.started) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    // The thump: a low sine dropping away, with filtered rumble under it.
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(70, t);
    thump.frequency.exponentialRampToValueAtTime(32, t + 1.2);
    const tg = gain(ctx, 0, this.master);
    tg.gain.setValueAtTime(0.0001, t);
    tg.gain.exponentialRampToValueAtTime(0.42, t + 0.02);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    thump.connect(tg);
    thump.start(t);
    thump.stop(t + 1.7);
    const rumble = this.noiseSource();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260, t);
    lp.frequency.exponentialRampToValueAtTime(60, t + 2.2);
    const rg = gain(ctx, 0, this.master);
    rg.gain.setValueAtTime(0.0001, t);
    rg.gain.exponentialRampToValueAtTime(0.3, t + 0.03);
    rg.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    rumble.connect(lp).connect(rg);
    rumble.start(t, Math.random());
    rumble.stop(t + 2.5);
    // The whoosh: noise through a band that sweeps up as the wave goes out.
    const air = this.noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(3200, t + 1.6);
    const ag = gain(ctx, 0, this.master);
    ag.gain.setValueAtTime(0.0001, t);
    ag.gain.exponentialRampToValueAtTime(0.16, t + 0.25);
    ag.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    air.connect(bp).connect(ag);
    air.start(t, Math.random());
    air.stop(t + 2.3);
    // The chord: a bright major chord, swelling in and ringing out with a slow shimmer.
    [220, 277.2, 329.6, 440, 554.4, 659.3].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i < 3 ? 'triangle' : 'sine';
      o.frequency.value = f;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 4.5 + i * 0.4;
      const depth = ctx.createGain();
      depth.gain.value = f * 0.004;
      lfo.connect(depth).connect(o.frequency);
      const g = gain(ctx, 0, this.master);
      const at = t + 0.08 + i * 0.05;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.055, at + 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 4.2);
      o.connect(g);
      o.start(at);
      lfo.start(at);
      o.stop(at + 4.3);
      lfo.stop(at + 4.3);
    });
  }

  zombieZap(distance: number): void {
    if (!this.started || distance > 60) return;
    const ctx = this.ctx;
    if (ctx.currentTime < this.burstNext.zap) return;
    this.burstNext.zap = ctx.currentTime + 0.12;
    const t = ctx.currentTime + 0.01;
    const near = 1 / (1 + distance / 15);
    const buzz = ctx.createOscillator();
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(110, t);
    buzz.frequency.linearRampToValueAtTime(95, t + 0.6);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 400;
    const g = gain(ctx, 0, this.master);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14 * near, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    buzz.connect(hp).connect(g);
    buzz.start(t);
    buzz.stop(t + 0.65);
    for (let i = 0; i < 8; i++) {
      const at = t + Math.random() * 0.5;
      const src = this.noiseSource();
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 2500;
      const cg = gain(ctx, 0, this.master);
      cg.gain.setValueAtTime(0.0001, at);
      cg.gain.exponentialRampToValueAtTime(0.18 * near, at + 0.002);
      cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
      src.connect(f).connect(cg);
      src.start(at, Math.random() * 1.5);
      src.stop(at + 0.05);
    }
  }

  /**
   * Zombie-mode cues: round: a deep two-note toll as a round starts;
   * special: a low warning swell when a special zombie arrives; turn: a
   * sour drop when someone turns nearby; down: an urgent pulse when a
   * teammate goes down; powerup: a bright rising chime.
   */
  zombieCue(kind: 'round' | 'special' | 'turn' | 'down' | 'powerup'): void {
    if (!this.started) return;
    const ctx = this.ctx;
    // The same warning twice at once (several specials arriving together) plays once.
    if (ctx.currentTime < (this.cueNext[kind] ?? 0)) return;
    this.cueNext[kind] = ctx.currentTime + 1.5;
    const t = ctx.currentTime + 0.02;
    const tone = (freq: number, at: number, len: number, lvl: number, type: OscillatorType = 'triangle', to?: number) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, at);
      if (to) o.frequency.exponentialRampToValueAtTime(to, at + len);
      const g = gain(ctx, 0, this.master, o);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(lvl, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.start(at);
      o.stop(at + len + 0.05);
    };
    if (kind === 'round') {
      tone(73.4, t, 1.6, 0.45);
      tone(146.8, t, 1.2, 0.12, 'sine');
      tone(69.3, t + 0.7, 2.2, 0.45);
      tone(138.6, t + 0.7, 1.6, 0.12, 'sine');
    } else if (kind === 'special') {
      tone(55, t, 1.2, 0.4, 'sawtooth', 82);
      tone(110, t, 1.0, 0.08, 'square', 164);
    } else if (kind === 'turn') {
      tone(311, t, 0.5, 0.14, 'triangle', 233);
      tone(294, t + 0.12, 0.7, 0.12, 'triangle', 196);
    } else if (kind === 'down') {
      for (let i = 0; i < 3; i++) tone(440, t + i * 0.18, 0.12, 0.18, 'square');
    } else {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.07, 0.35, 0.12, 'sine'));
    }
  }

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

  /** A lorry's air horn (or a jeep's flat one), from `level` (0–1, by how far off it is). */
  horn(level: number, big: boolean): void {
    if (!this.started || level < 0.01) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const out = gain(ctx, 0, this.motorBus);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = big ? 1500 : 2300;
    tone.connect(out);
    for (const f of big ? [185, 233, 277] : [392, 494]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      // Air gets into the trumpets a moment late: it slides up to its note.
      o.frequency.setValueAtTime(f * 0.93, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
      o.connect(tone);
      o.start(t);
      o.stop(t + 1.1);
    }
    const len = big ? 0.95 : 0.45;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.11 * Math.min(1, level), t + 0.04);
    out.gain.setValueAtTime(0.11 * Math.min(1, level), t + len - 0.12);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);
  }

  /** A door's latch and thump, or (`big`) a motor winding a gate or garage door along. */
  door(level: number, open: boolean, big: boolean): void {
    if (!this.started || level < 0.01) return;
    const t = this.ctx.currentTime;
    const s = Math.min(1, level);
    const thud = (at: number, freq: number, amp: number, dur: number) => {
      const src = this.noiseSource();
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = 1.1;
      src.connect(f);
      const g = gain(this.ctx, 0, this.master, f);
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(amp * s, t + at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
      src.start(t + at, Math.random());
      src.stop(t + at + dur + 0.02);
    };
    if (!big) {
      thud(0, 1900, 0.16, 0.05);
      thud(open ? 0.09 : 0.38, open ? 520 : 210, open ? 0.08 : 0.4, open ? 0.2 : 0.14);
      return;
    }
    const long = 2.2;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(70, t);
    o.frequency.linearRampToValueAtTime(112, t + 0.25);
    o.frequency.setValueAtTime(112, t + long - 0.25);
    o.frequency.linearRampToValueAtTime(64, t + long);
    const g = gain(this.ctx, 0, this.master, o);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09 * s, t + 0.12);
    g.gain.setValueAtTime(0.09 * s, t + long - 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    o.start(t);
    o.stop(t + long + 0.02);
    for (let k = 0; k < 7; k++) thud(0.1 + k * 0.29, 760, 0.05, 0.06);
    thud(long, 190, 0.3, 0.16);
  }

  /** One soft burst of filtered noise: `at` seconds from now, `f` Hz. */
  private puff(at: number, f: number, amp: number, dur: number, q = 1.1, rise = 0.004): void {
    const t = this.ctx.currentTime + at;
    const src = this.noiseSource();
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = f;
    band.Q.value = q;
    src.connect(band);
    const g = gain(this.ctx, 0, this.master, band);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp), t + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, t + rise + dur);
    src.start(t, Math.random());
    src.stop(t + rise + dur + 0.03);
  }
  /** One tone that dies away, sliding from `f0` to `f1` Hz. */
  private knell(at: number, f0: number, f1: number, amp: number, dur: number, type: OscillatorType = 'sine', rise = 0.005): void {
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + rise + dur);
    const g = gain(this.ctx, 0, this.master, o);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp), t + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, t + rise + dur);
    o.start(t);
    o.stop(t + rise + dur + 0.03);
  }

  /** The vault opening: the wheel's ratchet running round, sixteen bolts drawing back, then tons of steel easing off its seat. */
  vaultDoor(level: number): void {
    if (!this.started || level < 0.02) return;
    const s = Math.min(1, level);
    // Slow to start, quick in the middle, slowing as the bolts come home.
    for (let i = 0; i < 26; i++) {
      const k = (i + 0.5) / 26;
      this.puff(2.1 * (0.5 - Math.sin(Math.asin(1 - 2 * k) / 3)), 2300 + (i % 2) * 500, 0.09 * s, 0.025, 4);
    }
    this.puff(1.35, 420, 0.4 * s, 0.12);
    this.knell(1.35, 190, 150, 0.13 * s, 0.5, 'triangle');
    this.puff(2.2, 300, 0.7 * s, 0.22);
    this.knell(2.2, 92, 48, 0.5 * s, 0.9);
    // Air let in, and the hinge taking the weight.
    this.puff(2.35, 900, 0.16 * s, 1.5, 0.6, 0.25);
    this.knell(2.5, 58, 74, 0.11 * s, 2.6, 'triangle', 0.5);
    this.knell(3.1, 233, 208, 0.018 * s, 1.5, 'sawtooth', 0.4);
    this.puff(5.5, 200, 0.45 * s, 0.25);
    this.knell(5.5, 70, 42, 0.32 * s, 0.7);
  }

  /** Steel shutters coming down all round: a rattle getting quicker, and a slam. */
  shutters(level: number): void {
    if (!this.started || level < 0.02) return;
    const s = Math.min(1, level);
    for (let i = 0; i < 22; i++) this.puff(1.35 * ((i + 1) / 22) ** 0.6, 1500 + Math.random() * 1300, (0.05 + 0.004 * i) * s, 0.035, 2);
    this.puff(1.4, 480, 0.42 * s, 0.16);
    this.puff(1.46, 340, 0.3 * s, 0.2);
    this.knell(1.4, 88, 46, 0.32 * s, 0.5);
  }

  /** A stack of notes swept into a bag. */
  notes(level: number): void {
    if (!this.started || level < 0.03) return;
    const s = Math.min(1, level);
    for (let i = 0; i < 7; i++) this.puff(i * 0.045 + Math.random() * 0.02, 3200 + Math.random() * 2600, (0.05 + Math.random() * 0.05) * s, 0.05, 0.8, 0.012);
    this.puff(0.34, 260, 0.16 * s, 0.09);
  }

  /** Bars going in on top of one another. */
  gold(level: number): void {
    if (!this.started || level < 0.03) return;
    const s = Math.min(1, level);
    for (const [at, f] of [[0, 1180], [0.11, 1320], [0.27, 1090]] as const) {
      this.knell(at, f, f * 0.995, 0.05 * s, 0.35);
      this.knell(at, f * 2.41, f * 2.4, 0.022 * s, 0.2);
      this.puff(at, 700, 0.12 * s, 0.05);
    }
  }

  /** Something's just gone badly wrong (or it's all over): one low hit that hangs in the air. */
  heistHit(level = 1): void {
    if (!this.started) return;
    this.puff(0, 180, 0.4 * level, 0.3);
    this.knell(0, 82, 36, 0.5 * level, 1.3);
    this.knell(0, 146.8, 146, 0.05 * level, 1.8, 'triangle', 0.03);
    this.knell(0, 155.6, 155, 0.04 * level, 1.6, 'triangle', 0.03);
  }

  /**
   * A street lamp going over: a hollow metal clang from the pole (lower and
   * with a thump when it hits the ground, `landing`), and glass tinkling as
   * its lamp breaks. `level` 0..1, already quieter for distance.
   */
  poleClang(level: number, landing = false): void {
    if (!this.started || level < 0.01) return;
    const t = this.ctx.currentTime;
    const s = Math.min(1, level);
    const pitch = landing ? 0.72 : 1;
    // A hollow tube rings at a few inharmonic partials, the low ones longest.
    for (const [freq, amp, dur] of [[310, 0.3, 1.1], [835, 0.18, 0.8], [1570, 0.1, 0.55], [2480, 0.05, 0.35]] as const) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * pitch * (0.97 + Math.random() * 0.06);
      const g = gain(this.ctx, 0, this.master, o);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp * s, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (landing ? 0.7 : 1));
      o.start(t);
      o.stop(t + dur + 0.02);
    }
    // The knock of the blow itself.
    const src = this.noiseSource();
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = landing ? 500 : 1100;
    band.Q.value = 1.2;
    const ng = gain(this.ctx, 0, this.master);
    src.connect(band).connect(ng);
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.7 * s, t + 0.005);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + (landing ? 0.35 : 0.18));
    src.start(t, Math.random());
    src.stop(t + 0.5);
    if (landing) {
      const thump = this.ctx.createOscillator();
      thump.frequency.setValueAtTime(80, t);
      thump.frequency.exponentialRampToValueAtTime(32, t + 0.3);
      const tg = gain(this.ctx, 0, this.master, thump);
      tg.gain.setValueAtTime(0.6 * s, t);
      tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      thump.start(t);
      thump.stop(t + 0.4);
      return;
    }
    // The lamp's glass breaking.
    for (let i = 0; i < 7; i++) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 3000 + Math.random() * 4500;
      const at = t + 0.02 + Math.random() * 0.3;
      const tg = gain(this.ctx, 0, this.master, o);
      tg.gain.setValueAtTime(0.0001, at);
      tg.gain.exponentialRampToValueAtTime(0.07 * s, at + 0.003);
      tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.07 + Math.random() * 0.1);
      o.start(at);
      o.stop(at + 0.22);
    }
  }

  /** A pane of plate glass shattering: a sharp crack, a hiss of breaking glass, then shards tinkling down. */
  glassSmash(level: number): void {
    if (!this.started || level < 0.02) return;
    const t = this.ctx.currentTime;
    const s = Math.min(1, level);
    // The crack and hiss: a burst of bright noise, quickly gone.
    const len = Math.floor(this.ctx.sampleRate * 0.5);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.18));
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2200;
    src.connect(hp);
    const ng = gain(this.ctx, 0.0001, this.master, hp);
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.32 * s, t + 0.004);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    src.start(t);
    // Shards landing: lots of short, high pings scattered over most of a second.
    for (let i = 0; i < 18; i++) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 2600 + Math.random() * 5200;
      const at = t + 0.05 + Math.random() * 0.8;
      const tg = gain(this.ctx, 0, this.master, o);
      tg.gain.setValueAtTime(0.0001, at);
      tg.gain.exponentialRampToValueAtTime(0.05 * s, at + 0.003);
      tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.05 + Math.random() * 0.12);
      o.start(at);
      o.stop(at + 0.2);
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

  /**
   * The launcher's seeker tone, per frame: 'seek' a slow beep while it's
   * tracking something, 'lock' a steady high tone once locked, 'off' quiet.
   */
  lockTone(state: 'off' | 'seek' | 'lock'): void {
    if (!this.started) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (!this.lock) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 1480;
      const g = gain(ctx, 0, this.master, o);
      o.start();
      this.lock = { g, next: 0 };
    }
    this.lock.g.gain.setTargetAtTime(state === 'lock' ? 0.04 : 0, t, 0.015);
    if (state !== 'seek') {
      this.lock.next = 0;
      return;
    }
    if (t < this.lock.next) return;
    this.lock.next = t + 0.24;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 980;
    const g = gain(ctx, 0, this.master, o);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.start(t);
    o.stop(t + 0.1);
  }

  /**
   * A missile leaving the tube (`distance` m away): a hard thump and the
   * backblast's roar, then the motor's hiss tailing off as it flies away.
   */
  missileLaunch(distance = 0): void {
    if (!this.started) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + distance / 343;
    const near = 1 / (1 + distance / 60);
    // Thump: a falling low sine.
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
    const og = gain(ctx, 0, this.master, o);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.9 * near, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.start(t);
    o.stop(t + 0.4);
    // Backblast: a burst of broad noise.
    const blast = this.noiseSource();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(5000, t);
    lp.frequency.exponentialRampToValueAtTime(400, t + 0.6);
    blast.connect(lp);
    const bg = gain(ctx, 0, this.master, lp);
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(0.7 * near, t + 0.01);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    blast.start(t, Math.random());
    blast.stop(t + 0.85);
    // The motor: a bright hiss that roars up and then fades as it goes.
    const motor = this.noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(1800, t + 0.18);
    bp.frequency.exponentialRampToValueAtTime(900, t + 2.6);
    motor.connect(bp);
    const mg = gain(ctx, 0, this.master, bp);
    mg.gain.setValueAtTime(0.0001, t + 0.16);
    mg.gain.exponentialRampToValueAtTime(0.32 * near, t + 0.24);
    mg.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    motor.start(t + 0.16, Math.random());
    motor.stop(t + 2.9);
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
    for (const o of [e.tone, e.tone2, e.crank, e.pulse, e.whine]) o.start();
    const exhaustNoise = this.noiseSource();
    exhaustNoise.connect(e.exhaustFilter);
    exhaustNoise.start(this.ctx.currentTime, 0.3);
    const intakeNoise = this.noiseSource();
    intakeNoise.connect(e.intakeFilter);
    intakeNoise.start(this.ctx.currentTime, 1.1);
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
    // Blade slap: about 17 Hz (four blades at ~260 rpm). A rounded pulse, not a
    // square wave: a square switches the level instantly, and those jumps click
    // and crackle like a broken speaker right under the rotor.
    const lfo = this.ctx.createOscillator();
    const n = 7;
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    // A soft pulse: harmonics falling away smoothly (a raised-cosine bump each beat).
    for (let k = 1; k < n; k++) re[k] = Math.exp(-0.35 * k * k) * 0.9;
    lfo.setPeriodicWave(this.ctx.createPeriodicWave(re, im, { disableNormalization: false }));
    lfo.frequency.value = 17;
    const depth = this.ctx.createGain();
    depth.gain.value = 0.4;
    lfo.connect(depth);
    depth.connect(this.heliChop.gain);
    lfo.start();
    this.heliBeat = lfo;
    // The thrum: a low sine at four times the blade rate (deeper would only make laptop speakers buzz), felt more than heard.
    const thrum = this.ctx.createOscillator();
    thrum.type = 'sine';
    thrum.frequency.value = 68;
    const thrumLow = this.ctx.createBiquadFilter();
    thrumLow.type = 'lowpass';
    thrumLow.frequency.value = 160;
    thrum.connect(thrumLow);
    thrumLow.connect(this.heliThrum);
    thrum.start();
    this.heliThrumOsc = thrum;
  }

  private loadTakes(): void {
    const get = (name: string) =>
      fetch(`${import.meta.env.BASE_URL}sfx/ar/${name}.wav`)
        .then((r) => r.arrayBuffer())
        .then((b) => this.ctx.decodeAudioData(b));
    const load = (kind: 'loud' | 'supp', into: AudioBuffer[]) =>
      Promise.all([1, 2, 3, 4, 5].map((n) => get(`${kind}${n}`))).then((bs) => into.push(...bs)).catch(() => undefined);
    void load('loud', this.arLoud);
    void load('supp', this.arSupp);
  }

  /** One recorded shot: a random take, slightly re-pitched; far off it arrives late, quieter and duller. */
  private playTake(takes: AudioBuffer[], distance: number, level: number, suppressed: boolean): void {
    const ctx = this.ctx;
    const t = ctx.currentTime + distance / 343;
    const src = ctx.createBufferSource();
    src.buffer = takes[Math.floor(Math.random() * takes.length)] ?? null;
    src.playbackRate.value = 0.96 + Math.random() * 0.08;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 18000 / (1 + distance / 40);
    src.connect(lp);
    const near = 1 / (1 + distance / (suppressed ? 25 : 45));
    const out = gain(ctx, (suppressed ? 0.55 : 0.7) * near * level, this.master, lp);
    // Slapback off nearby walls: two short, duller repeats (faint when suppressed).
    const fb = ctx.createBiquadFilter();
    fb.type = 'lowpass';
    fb.frequency.value = 2600;
    out.connect(fb);
    for (const [d, lv] of [[0.09, 0.3], [0.21, 0.16]] as const) {
      const dl = ctx.createDelay(0.5);
      dl.delayTime.value = d + Math.random() * 0.02;
      fb.connect(dl);
      gain(ctx, lv * (suppressed ? 0.35 : 1), this.master, dl);
    }
    src.start(t);
  }

  private noiseSource(): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    return src;
  }
}

/**
 * One firing cycle of a cross-plane V8 (two crank turns) as a periodic wave:
 * eight decaying pressure pulses, slightly unevenly spaced and of unequal
 * strength, turned into harmonics by a discrete Fourier transform.
 */
function v8Wave(ctx: AudioContext): PeriodicWave {
  const N = 1024;
  const sig = new Float32Array(N);
  // Firing strength by cylinder, in firing order: the banks alternate unevenly.
  const amp = [1, 0.72, 0.9, 0.66, 0.97, 0.78, 0.86, 0.7];
  const shift = [0, 0.012, -0.006, 0.01, 0.003, -0.01, 0.007, -0.004];
  for (let k = 0; k < 8; k++) {
    const start = ((k / 8 + shift[k]!) * N + N) % N;
    for (let i = 0; i < N / 3; i++) {
      const t = i / N;
      const v = amp[k]! * Math.exp(-t * 34) * Math.sin(2 * Math.PI * t * 13) + amp[k]! * 0.5 * Math.exp(-t * 90);
      const j = Math.floor(start + i) % N;
      sig[j] = (sig[j] ?? 0) + v;
    }
  }
  let mean = 0;
  for (const v of sig) mean += v / N;
  const H = 64;
  const real = new Float32Array(H + 1);
  const imag = new Float32Array(H + 1);
  for (let h = 1; h <= H; h++) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < N; i++) {
      const a = (2 * Math.PI * h * i) / N;
      re += (sig[i]! - mean) * Math.cos(a);
      im += (sig[i]! - mean) * Math.sin(a);
    }
    // Roll the very top off so it isn't fizzy.
    const roll = 1 / (1 + (h / 40) ** 2);
    real[h] = (re / N) * roll;
    imag[h] = (im / N) * roll;
  }
  return ctx.createPeriodicWave(real, imag);
}

/** Create a gain node at `value` feeding `to`, optionally with `from` feeding it. */
function gain(ctx: AudioContext, value: number, to: AudioNode, from?: AudioNode): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  g.connect(to);
  from?.connect(g);
  return g;
}
