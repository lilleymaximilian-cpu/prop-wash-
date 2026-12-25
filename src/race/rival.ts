import { RACE } from './config';
import { type Body, Racer } from './racer';
import { type Place, type Track, turn } from './track';

/** One message about a car: when (race clock), where, how fast. */
interface Sample {
  t: number;
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  w: number;
}

const place: Place = { s: 0, d: 0 };

/**
 * Another player's car. It's driven on their machine; here it's carried on
 * from their last message for as long as that took to arrive (and no more
 * than a moment), and eased over to each new one, so it neither jumps nor
 * lags behind where they really are.
 */
export class NetRival implements Body {
  readonly racer: Racer;
  ghost = 0;
  /** Seconds since the last message arrived. */
  silent = 0;
  heard = false;
  private last: Sample | null = null;
  /** How far what's shown is from what the messages say, fading out. */
  private ex = 0;
  private ez = 0;
  private eh = 0;

  constructor(private readonly track: Track) {
    this.racer = new Racer(track);
  }

  get x(): number {
    return this.racer.x;
  }
  get z(): number {
    return this.racer.z;
  }
  get heading(): number {
    return this.racer.heading;
  }
  get s(): number {
    return this.racer.s;
  }
  get vx(): number {
    return this.racer.vx;
  }
  get vz(): number {
    return this.racer.vz;
  }

  receive(now: number, p: number[], steer: number, run: number, ghost: number, gas: number): void {
    const [t, x, z, h, vx, vz, w] = p as [number, number, number, number, number, number, number];
    if (this.last && t <= this.last.t) return; // an old one, arrived late
    const r = this.racer;
    this.last = { t, x, z, h, vx, vz, w };
    this.silent = 0;
    this.ghost = ghost;
    r.steer = steer;
    r.gas = Math.max(0, gas);
    r.braking = gas < 0;
    this.carry(now);
    // Put back on the track, or a long gap: straight there. Otherwise ease over.
    this.ex = r.x - out.x;
    this.ez = r.z - out.z;
    this.eh = turn(r.heading - out.h);
    if (!this.heard || Math.hypot(this.ex, this.ez) > 9) {
      this.ex = this.ez = this.eh = 0;
      r.s = this.track.wrap(run);
      r.run = run;
      r.x = out.x;
      r.z = out.z;
    }
    this.heard = true;
  }

  /** Where the last message puts it at race time `now`. */
  private carry(now: number): void {
    const l = this.last!;
    const age = Math.max(0, Math.min(RACE.net.predict, now - l.t));
    out.x = l.x + l.vx * age;
    out.z = l.z + l.vz * age;
    out.h = l.h + l.w * age;
    // (A car going round a bend: its speed turns with it.)
    const a = (l.w * age) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    out.x = l.x + (l.vx * c - l.vz * s) * age;
    out.z = l.z + (l.vx * s + l.vz * c) * age;
    out.vx = l.vx * Math.cos(2 * a) - l.vz * Math.sin(2 * a);
    out.vz = l.vx * Math.sin(2 * a) + l.vz * Math.cos(2 * a);
  }

  update(now: number, dt: number): void {
    if (!this.last) return;
    this.silent += dt;
    if (this.ghost > 0 && this.ghost < 90) this.ghost = Math.max(0, this.ghost - dt);
    if (this.silent > RACE.net.quiet) this.ghost = 99; // no telling where it really is: it can't be bumped
    this.carry(now);
    const k = Math.exp(-dt * 7);
    this.ex *= k;
    this.ez *= k;
    this.eh *= k;
    let x = out.x + this.ex;
    let z = out.z + this.ez;
    // Never carried on through a barrier.
    const t = this.track;
    t.locate(x, z, this.racer.s, place);
    const lo = -t.at(t.left, place.s) + 1;
    const hi = t.at(t.right, place.s) - 1;
    if (place.d < lo || place.d > hi) {
      const d = Math.max(lo, Math.min(hi, place.d));
      x = t.at(t.x, place.s) - t.at(t.tz, place.s) * d;
      z = t.at(t.z, place.s) + t.at(t.tx, place.s) * d;
    }
    this.racer.mirror(x, z, turn(out.h + this.eh), out.vx, out.vz, this.last.w, dt);
  }
}

const out = { x: 0, z: 0, h: 0, vx: 0, vz: 0 };
