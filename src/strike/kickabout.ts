import { Color, Float32BufferAttribute, IcosahedronGeometry, Mesh, MeshLambertMaterial, Vector3, type Scene } from 'three';
import { PITCH } from '../world/layout';
import { drawnHeight } from '../world/terrain';
import type { Person } from './person';

/*
 * The game on the cage pitch: four a side and a referee, chasing one ball.
 * Whoever's nearest goes for it, dribbles, passes when he's closed down and
 * shoots when he's near enough; the fence keeps the ball in. It's for show
 * (each player in a co-op room sees their own), and only runs while
 * somebody's near enough to watch. You can kick the ball yourself.
 */

const R = 0.12;
const WATCH = 110;
const HX = PITCH.hx - 0.1;
const FENCE_X = PITCH.hx + 1.45;
const FENCE_Z = PITCH.hz + 1.45;
const GOAL_W = 2.45;
const GOAL_H = 2.05;
/** Where each man lines up, as if attacking +X; the first is the keeper. */
const SHAPE: [number, number][] = [[-18.6, 0], [-9, -4.5], [-7, 5], [-2.2, 0.5]];

interface Man {
  who: Person;
  /** Which way his side attacks: +1 or −1 along X. */
  side: number;
  keeper: boolean;
  home: [number, number];
}

export class Kickabout {
  private readonly men: Man[] = [];
  private readonly ref: Person | null;
  private readonly ball: Mesh;
  private readonly pos = new Vector3(0, R, 0);
  private readonly vel = new Vector3();
  private readonly floor: number;
  private holder: Man | null = null;
  private kicker: Man | null = null;
  /** Seconds before `kicker` can touch it again, before the holder does something with it, and left of a goal's celebrations. */
  private wait = 0;
  private think = 0;
  private party = 0;
  private on = false;
  private readonly feet = new Vector3();

  constructor(scene: Scene, people: Person[]) {
    for (const [wear, side] of [['red', 1], ['green', -1]] as const) {
      const team = people.filter((p) => p.post.kind === 'guard' && p.post.wear === wear);
      const keeper = people.find((p) => p.post.kind === 'guard' && p.post.wear === (side > 0 ? 'keeperA' : 'keeperB'));
      [keeper, ...team].forEach((who, i) => {
        const spot = SHAPE[i];
        if (who && spot) this.men.push({ who, side, keeper: i === 0, home: [spot[0] * side, spot[1] * side] });
      });
    }
    this.ref = people.find((p) => p.post.kind === 'guard' && p.post.wear === 'ref') ?? null;
    this.floor = drawnHeight(PITCH.x, PITCH.z) + 0.07;
    // White with a dozen dark panels.
    const geo = new IcosahedronGeometry(R, 2);
    const at = geo.getAttribute('position');
    const colour: number[] = [];
    const corners = new IcosahedronGeometry(1, 0).getAttribute('position');
    const [a, c, v] = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < at.count; i += 3) {
      a.set(0, 0, 0);
      for (let k = 0; k < 3; k++) a.add(v.fromBufferAttribute(at, i + k));
      a.normalize();
      let dark = false;
      for (let k = 0; k < corners.count; k++) dark ||= a.dot(c.fromBufferAttribute(corners, k).normalize()) > 0.93;
      for (let k = 0; k < 3; k++) colour.push(...(dark ? [0.03, 0.03, 0.035] : [0.92, 0.92, 0.9]));
    }
    geo.setAttribute('color', new Float32BufferAttribute(colour, 3));
    this.ball = new Mesh(geo, new MeshLambertMaterial({ vertexColors: true, color: new Color(1, 1, 1) }));
    this.ball.castShadow = true;
    this.ball.visible = false;
    scene.add(this.ball);
  }

  /** `viewer`: the camera. `feet`: a player on foot, who can kick the ball, or null. `play`: false while there's nobody to play (zombies). */
  update(dt: number, viewer: Vector3, feet: Vector3 | null, play: boolean): void {
    const near = play && Math.hypot(viewer.x - PITCH.x, viewer.z - PITCH.z) < WATCH;
    if (near !== this.on) {
      this.on = near;
      this.ball.visible = near;
      if (!near) for (const m of [...this.men.map((x) => x.who), this.ref]) if (m) m.play = null;
    }
    if (!near || dt <= 0) return;
    const step = Math.min(dt, 0.05);
    this.wait -= step;
    this.party -= step;
    if (this.party <= 0 && this.party + step > 0) this.kickOff();
    if (this.holder && !this.fit(this.holder)) this.holder = null;
    this.move(step);
    if (this.party <= 0) this.touch(step);
    this.kickedBy(feet, step);
    this.orders();
    const b = this.ball;
    b.position.set(PITCH.x + this.pos.x, this.floor + this.pos.y, PITCH.z + this.pos.z);
    b.rotation.z -= (this.vel.x * step) / R;
    b.rotation.x += (this.vel.z * step) / R;
  }

  /** Up, and not running from something. */
  private fit(m: Man): boolean {
    return m.who.alive && !m.who.fleeing && !m.who.order;
  }

  private gap(m: Man): number {
    return Math.hypot(m.who.at.x - PITCH.x - this.pos.x, m.who.at.z - PITCH.z - this.pos.z);
  }

  private kickOff(): void {
    this.pos.set(0, R, 0);
    this.vel.set(0, 0, 0);
    this.holder = this.kicker = null;
  }

  private move(dt: number): void {
    const { pos, vel } = this;
    const h = this.holder;
    if (h) {
      // At his feet, a touch ahead of him.
      const a = (h.who.facing * Math.PI) / 180;
      const reach = 0.5 + 0.16 * Math.sin(this.think * 9);
      const tx = h.who.at.x - PITCH.x + Math.sin(a) * reach;
      const tz = h.who.at.z - PITCH.z - Math.cos(a) * reach;
      const k = Math.min(1, dt * 12);
      vel.set((tx - pos.x) * k / dt, 0, (tz - pos.z) * k / dt);
      pos.x += (tx - pos.x) * k;
      pos.z += (tz - pos.z) * k;
      pos.y = R;
      return;
    }
    const before = pos.x;
    vel.y -= 9.8 * dt;
    pos.addScaledVector(vel, dt);
    if (pos.y < R) {
      pos.y = R;
      vel.y = vel.y < -1 ? -vel.y * 0.55 : 0;
    }
    const drag = Math.exp(-dt * (pos.y > R + 0.05 ? 0.1 : 0.75));
    vel.x *= drag;
    vel.z *= drag;
    // Over the line between the posts: a goal, and the net stops it.
    if (this.party <= 0 && Math.abs(before) < HX && Math.abs(pos.x) >= HX && Math.abs(pos.z) < GOAL_W && pos.y < GOAL_H) {
      const s = Math.sign(pos.x);
      this.party = 4;
      if (this.kicker?.side === s) this.kicker.who.handsUp = 3;
      for (const m of this.men) if (m.side === s && m !== this.kicker && Math.random() < 0.5) m.who.handsUp = 2;
      vel.multiplyScalar(0.12);
    }
    if (Math.abs(pos.x) > HX + 1 && Math.abs(pos.z) < GOAL_W) {
      pos.x = Math.sign(pos.x) * (HX + 1);
      vel.x *= -0.1;
    }
    for (const [axis, lim] of [['x', FENCE_X], ['z', FENCE_Z]] as const) {
      if (Math.abs(pos[axis]) < lim) continue;
      pos[axis] = Math.sign(pos[axis]) * lim;
      vel[axis] *= -0.55;
    }
  }

  /** Somebody gets to the ball, loses it, passes or shoots. */
  private touch(dt: number): void {
    const h = this.holder;
    if (!h) {
      if (this.pos.y > 1.1) return;
      let best: Man | null = null;
      let d = 0.75;
      for (const m of this.men) {
        const g = this.gap(m);
        // A keeper gets hands to more than a foot can reach, but not everything.
        const reach = m.keeper && this.vel.length() > 6 && Math.random() < 0.72 ? g * 0.6 : g;
        if (reach < d && this.fit(m) && !(m === this.kicker && this.wait > 0)) [best, d] = [m, reach];
      }
      if (best) {
        this.holder = best;
        this.think = best.keeper ? 1.4 : 0.5 + Math.random() * 1.6;
      }
      return;
    }
    this.think -= dt;
    let press = Infinity;
    let rival: Man | null = null;
    for (const m of this.men) if (m.side !== h.side && !m.keeper && this.fit(m)) {
      const g = this.gap(m);
      if (g < press) [press, rival] = [g, m];
    }
    // Tackled.
    if (rival && press < 0.9 && !h.keeper && Math.random() < dt * 1.8) {
      this.kicker = h;
      this.wait = 0.9;
      this.holder = rival;
      this.think = 0.6 + Math.random();
      return;
    }
    const togo = HX - this.pos.x * h.side;
    if (togo < 10 && Math.abs(this.pos.z) < 8 && this.think < 0.5) {
      const z = (Math.random() - 0.5) * GOAL_W * 2.5;
      this.kick(h, h.side * HX - this.pos.x, z - this.pos.z, 13 + Math.random() * 5, 1 + Math.random() * 3.2);
    } else if (this.think <= 0 || (press < 1.6 && this.think < 0.9)) {
      // To whoever's furthest on with some room round him.
      let to: Man | null = null;
      let top = -Infinity;
      for (const m of this.men) {
        if (m === h || m.side !== h.side || m.keeper || !this.fit(m)) continue;
        const mx = m.who.at.x - PITCH.x;
        const mz = m.who.at.z - PITCH.z;
        let room = 9;
        for (const o of this.men) if (o.side !== h.side) room = Math.min(room, Math.hypot(o.who.at.x - PITCH.x - mx, o.who.at.z - PITCH.z - mz));
        const score = mx * h.side * 0.5 + room + Math.random() * 4;
        if (score > top) [to, top] = [m, score];
      }
      if (!to) {
        this.think = 1;
        return;
      }
      const dx = to.who.at.x - PITCH.x + h.side * 1.5 - this.pos.x;
      const dz = to.who.at.z - PITCH.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      this.kick(h, dx, dz, Math.min(15, 4 + d * 0.75), h.keeper ? 4 : d > 12 ? 2.5 : 0);
    }
  }

  private kick(m: Man, dx: number, dz: number, speed: number, lift: number): void {
    const d = Math.hypot(dx, dz) || 1;
    this.vel.set((dx / d) * speed, lift, (dz / d) * speed);
    this.holder = null;
    this.kicker = m;
    this.wait = 0.8;
  }

  /** You, walking or running into the ball. */
  private kickedBy(feet: Vector3 | null, dt: number): void {
    if (!feet) return void this.feet.set(NaN, 0, 0);
    const vx = (feet.x - this.feet.x) / dt;
    const vz = (feet.z - this.feet.z) / dt;
    this.feet.copy(feet);
    const v = Math.hypot(vx, vz);
    if (!(v > 0.5 && v < 15) || this.pos.y > 0.8) return;
    if (Math.hypot(feet.x - PITCH.x - this.pos.x, feet.z - PITCH.z - this.pos.z) > 0.6) return;
    this.holder = this.kicker = null;
    this.vel.set((vx / v) * (3 + v * 1.7), v > 4 ? 1.8 : 0, (vz / v) * (3 + v * 1.7));
  }

  /** Where everybody should be going. */
  private orders(): void {
    const { pos, vel } = this;
    const party = this.party > 0;
    // One from each side goes for it: whoever's closest to where it'll be.
    const first = new Map<number, Man>();
    for (const m of this.men) {
      if (m.keeper || !this.fit(m)) continue;
      const best = first.get(m.side);
      if (!best || this.gap(m) < this.gap(best) - 0.4) first.set(m.side, m);
    }
    for (const m of this.men) {
      let [x, z] = m.home;
      let speed = 2.7;
      if (party) speed = 1.6;
      else if (m === this.holder) {
        [x, z] = m.keeper ? [m.home[0], pos.z * 0.5] : [m.side * HX, pos.z * 0.6];
        speed = m.keeper ? 1 : 3.5;
      } else if (m.keeper) {
        z = Math.max(-2, Math.min(2, pos.z * 0.35 + vel.z * 0.12));
        speed = 3.4;
      } else if (first.get(m.side) === m && this.holder?.side !== m.side) {
        x = pos.x + vel.x * 0.35;
        z = pos.z + vel.z * 0.35;
        speed = 4.3;
      } else {
        // Keep the shape, shifted with the ball: forward when his side has it.
        const push = this.holder?.side === m.side ? 7 : 1;
        x = Math.max(-17, Math.min(17, x + pos.x * 0.55 + m.side * push));
        z = Math.max(-11, Math.min(11, z * 1.25 + pos.z * 0.3));
      }
      x = Math.max(-FENCE_X + 0.4, Math.min(FENCE_X - 0.4, x));
      z = Math.max(-FENCE_Z + 0.4, Math.min(FENCE_Z - 0.4, z));
      this.send(m.who, x, z, speed);
    }
    if (this.ref) this.send(this.ref, Math.max(-14, Math.min(14, pos.x * 0.8)), pos.z > 0 ? pos.z - 6 : pos.z + 6, 2.6);
  }

  private send(who: Person, x: number, z: number, speed: number): void {
    const p = (who.play ??= { x: 0, z: 0, speed: 0, lookX: 0, lookZ: 0 });
    p.x = PITCH.x + x;
    p.z = PITCH.z + z;
    p.speed = speed;
    p.lookX = PITCH.x + this.pos.x;
    p.lookZ = PITCH.z + this.pos.z;
  }
}
