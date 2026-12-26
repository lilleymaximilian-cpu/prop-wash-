import { type PerspectiveCamera, Vector3 } from 'three';
import { HANDLING, RACE, VIEW } from './config';
import type { CarPose } from './racer';
import { type Place, type Track, turn } from './track';

const eye = new Vector3();
const aim = new Vector3();
const eye2 = new Vector3();
const aim2 = new Vector3();
const p1 = new Vector3();
const spot: Place = { s: 0, d: 0 };

const ease = (u: number) => u * u * (3 - 2 * u);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** When each part of the film before the race starts (s in). */
export const SHOTS = { heart: 3.05, cars: 5.25, dive: RACE.introSec - 1.8, end: RACE.introSec } as const;

/** The race's camera: the film, the chase, and the finish. */
export class View {
  /** Swung round behind the car (rad), looked round by the right stick. */
  private yaw = 0;
  private look = 0;
  private fast = 0;
  private lift = 0;
  /** Jolts (m) and a kick of the lens (degrees), dying away. */
  shake = 0;
  kick = 0;
  private roll = 0;
  private clock = 0;
  private readonly mid = new Vector3();
  private readonly heart = new Vector3();
  calm = false;

  constructor(
    private readonly cam: PerspectiveCamera,
    private readonly track: Track,
  ) {
    const mean = (from: number, to: number, out: Vector3) => {
      out.set(0, 0, 0);
      const n = 24;
      for (let i = 0; i < n; i++) out.add(track.point(from + ((to - from) * i) / n, 0, p1));
      out.multiplyScalar(1 / n);
    };
    mean(0, track.length, this.mid);
    mean(track.start('heart') + 14, track.start('ribs') - 14, this.heart);
  }

  /** Straight in behind the car. */
  snap(p: CarPose): void {
    this.yaw = p.heading;
    this.look = this.fast = this.lift = this.shake = this.kick = this.roll = 0;
  }

  get speed(): number {
    return this.fast;
  }

  private set(fov: number, roll = 0): void {
    const c = this.cam;
    c.position.copy(eye);
    c.up.set(0, 1, 0);
    c.lookAt(aim);
    if (roll) c.rotateZ(roll);
    if (Math.abs(c.fov - fov) > 0.01) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
  }

  private place(s: number, d: number, up: number, out: Vector3): Vector3 {
    this.track.point(s, d, out);
    out.y += up;
    return out;
  }

  /** Where the chase camera is and looks for this pose (into eye and aim). */
  private behind(p: CarPose, h: number, s: number): void {
    const far = VIEW.back + this.fast * 0.8 - this.lift;
    const sin = Math.sin(h);
    const cos = Math.cos(h);
    eye.set(p.x - sin * far, p.y + VIEW.up, p.z + cos * far);
    // Inside the barriers and over the ground, whatever the road does.
    const t = this.track;
    t.locate(eye.x, eye.z, s - far * Math.cos(turn(h - t.heading(s))), spot);
    const lo = -t.at(t.left, spot.s) + 0.5;
    const hi = t.at(t.right, spot.s) - 0.5;
    if (spot.d < lo || spot.d > hi) {
      const by = clamp(spot.d, lo, hi) - spot.d;
      eye.x -= t.at(t.tz, spot.s) * by;
      eye.z += t.at(t.tx, spot.s) * by;
    }
    eye.y = Math.max(eye.y, t.height(spot.s, spot.d) + 1.3);
    aim.set(p.x + sin * 9, p.y + 0.95 + Math.sin(p.pitch) * 3, p.z - cos * 9);
  }

  chase(dt: number, p: CarPose, s: number, lookX: number, back: boolean, inside: boolean): void {
    this.clock += dt;
    const v = clamp(p.speed / HANDLING.top, 0, 1.1);
    const was = this.fast;
    this.fast += (v - this.fast) * Math.min(1, dt * 7);
    // It falls back a touch as you surge, and closes up under braking.
    const push = dt > 0 ? (this.fast - was) / dt : 0;
    this.lift += (clamp(-push * 1.1, -0.4, 0.55) - this.lift) * Math.min(1, dt * 7);
    this.look += (lookX * 2.4 - this.look) * Math.min(1, dt * 10);
    this.shake *= Math.exp(-dt * 7);
    this.kick *= Math.exp(-dt * 3.4);
    const k = this.calm ? 0.25 : 1;
    const buzz = VIEW.shake * this.fast * this.fast;
    const jx = (Math.sin(this.clock * 61) * buzz + Math.sin(this.clock * 83 + 1) * this.shake) * k;
    const jy = (Math.sin(this.clock * 73 + 2) * buzz + Math.sin(this.clock * 97) * this.shake) * k;
    const fov = VIEW.fov + (VIEW.fovFast - VIEW.fov) * Math.pow(this.fast, 1.6) + this.kick * k;
    if (inside) {
      const h = p.heading + this.look + (back ? Math.PI : 0);
      eye.set(p.x + Math.sin(p.heading) * 0.55, p.y + 1.16 + jy, p.z - Math.cos(p.heading) * 0.55);
      aim.set(eye.x + Math.sin(h) * 20 + jx, eye.y + Math.sin(p.pitch + p.leanP * 0.5) * (back ? -20 : 20) - 0.6, eye.z - Math.cos(h) * 20);
      this.yaw = p.heading;
      this.set(fov + 5, p.roll * 0.6 + p.leanR * 0.5);
      return;
    }
    // Round after the car: towards where it's going when it slides, so you see the drift and the way out.
    const slide = p.speed > 6 ? clamp(Math.atan2(p.side, p.speed), -0.5, 0.5) * 0.6 : 0;
    this.yaw = turn(this.yaw + turn(p.heading + slide - this.yaw) * (1 - Math.exp(-VIEW.follow * dt)));
    this.behind(p, this.yaw + this.look + (back ? Math.PI : 0), s);
    eye.x += jx;
    eye.y += jy;
    this.roll += (clamp(turn(p.heading - this.yaw) * 0.16, -0.04, 0.04) - this.roll) * Math.min(1, dt * 8);
    this.set(fov, -this.roll * k);
  }

  /**
   * The film, `u` seconds in. `cars`: everyone, in the order they're shown;
   * `you` the one it ends behind. Which car's being shown, or −1.
   */
  film(u: number, cars: readonly CarPose[], you: CarPose, s: number): number {
    const t = this.track;
    if (u < SHOTS.heart) {
      // The whole circuit, swinging round into the sunset.
      const k = u / SHOTS.heart;
      const e = 1 - (1 - k) * (1 - k);
      const a = mix(0.62, 0.05, e);
      const r = mix(300, 190, e);
      eye.set(this.mid.x + Math.cos(a) * r, this.mid.y + mix(105, 50, e), this.mid.z + Math.sin(a) * r * 0.8);
      aim.set(this.mid.x + mix(20, -40, e), this.mid.y + 4, this.mid.z);
      this.set(mix(50, 42, e), mix(-0.09, 0, e));
      return -1;
    }
    if (u < SHOTS.cars) {
      // Low and fast round Heartbreak, over the barrier and past the stands.
      const k = (u - SHOTS.heart) / (SHOTS.cars - SHOTS.heart);
      const at = mix(t.start('heart') - 62, t.start('heart') + 74, k * 0.75 + k * k * 0.25);
      this.place(at, mix(-3, 2.5, k), mix(2.6, 8.5, ease(k)), eye);
      this.place(at + 46, 0, 5, aim);
      aim2.copy(this.heart);
      aim2.y += 15;
      aim.lerp(aim2, 0.25 + 0.6 * ease(clamp(k * 1.5, 0, 1)));
      this.set(mix(74, 62, k), mix(0.12, 0.03, k));
      return -1;
    }
    if (u < SHOTS.dive) {
      const each = (SHOTS.dive - SHOTS.cars) / cars.length;
      const w = u - SHOTS.cars;
      const i = Math.min(cars.length - 1, Math.floor(w / each));
      const k = w / each - i;
      const c = cars[i]!;
      const sin = Math.sin(c.heading);
      const cos = Math.cos(c.heading);
      // (Along the car, and to its right.)
      const from = (f: number, r: number, up: number, out: Vector3) => out.set(c.x + sin * f + cos * r, c.y + up, c.z - cos * f + sin * r);
      const side = i % 2 ? -1 : 1;
      if (k < 0.52) {
        // Down by the front wheel as the lights come on.
        const q = k / 0.52;
        from(mix(3.5, 4.5, q), side * mix(2.5, 1.7, q), mix(0.34, 0.62, q), eye);
        from(mix(1.5, 1.2, q), side * mix(0.85, 0.2, q), 0.58, aim);
        this.set(mix(44, 38, q), side * 0.05);
      } else {
        // Round to the exhausts.
        const q = (k - 0.52) / 0.48;
        from(mix(-4.3, -4.9, q), side * mix(-2.2, -1.1, q), mix(0.4, 0.62, q), eye);
        from(-1.7, side * mix(-0.3, 0, q), 0.68, aim);
        this.set(mix(46, 40, q), side * -0.05);
      }
      return i;
    }
    // Down the straight at the grid, and in behind you.
    const k = clamp((u - SHOTS.dive) / (SHOTS.end - SHOTS.dive), 0, 1);
    this.fast = this.lift = 0;
    this.yaw = you.heading;
    this.behind(you, you.heading, s);
    eye2.copy(eye);
    aim2.copy(aim);
    const e = k < 1 ? 1 - Math.pow(2, -9 * k) * (1 - k) : 1;
    const back = mix(150, VIEW.back, e);
    this.place(s - back, mix(-5, 0, e), mix(34, VIEW.up, Math.pow(e, 1.4)), eye);
    this.place(s + 14, 0, 2, aim);
    const near = ease(clamp((k - 0.35) / 0.6, 0, 1));
    eye.lerp(eye2, near);
    aim.lerp(aim2, near);
    this.set(mix(34, VIEW.fov, ease(clamp(k * 1.1, 0, 1))) + 22 * Math.sin(Math.PI * clamp((k - 0.12) / 0.7, 0, 1)), 0.1 * (1 - e));
    return -1;
  }

  /** The finish, from beside the line; then round your car as it rolls on. `u`: real seconds since. */
  finish(u: number, dt: number, p: CarPose, s: number): void {
    this.clock += dt;
    if (u < RACE.slowSec) {
      const side = 1;
      this.place(9, side * (this.track.at(this.track.half, 9) - 1.4), 0.75, eye);
      aim.set(p.x, p.y + 0.6, p.z);
      this.set(mix(50, 40, u / RACE.slowSec), -0.05);
      return;
    }
    const a = p.heading + Math.PI + 0.55 + Math.sin(this.clock * 0.13) * 0.5;
    this.track.locate(p.x - Math.sin(a) * 7.4, p.z + Math.cos(a) * 7.4, s, spot);
    const t = this.track;
    const d = clamp(spot.d, -t.at(t.left, spot.s) + 0.6, t.at(t.right, spot.s) - 0.6);
    // (It rides with the car: any lag at this speed and the car drives through it.)
    this.place(spot.s, d, 1.4, eye);
    // The car sits to the right, clear of the results.
    const [x, z] = [p.x - eye.x, p.z - eye.z];
    const l = Math.max(1, Math.hypot(x, z));
    aim.set(p.x + (z / l) * 2.3, p.y + 0.55, p.z - (x / l) * 2.3);
    this.set(50);
  }
}
