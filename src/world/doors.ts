import { MeshStandardMaterial, type Material, type Mesh, Quaternion, Vector3, type Object3D } from 'three';
import type { CollisionWorld } from '../physics/collision';
import type { StaticBuilder } from './builder';

/*
 * Doors that open and close: hinged ones, sliding glass ones and gates, and a
 * sectional garage door that runs up under the ceiling. Each is solid while
 * it's shut and out of the way while it's open. The map's structures add them
 * (all in the same order for everyone), and who opens what is shared by the
 * room (see main.ts: 'wl-door').
 */

/** How a leaf moves: round its hinge (degrees), along (local metres), or up its track like a garage door. */
export type Motion =
  | { swing: number }
  | { slide: [number, number] }
  /** `y`: the section's centre above the floor; `top`: where the track bends back; `back`: which way (local Z sign). */
  | { roll: { y: number; top: number; back: number } };

export interface Leaf {
  /** Hinge (or middle) in the builder's frame. */
  at: [number, number, number];
  motion: Motion;
  /** Draws the leaf where it is when shut. */
  draw: (v: StaticBuilder) => void;
  /** Panes of glass in it (centre and size, frame coordinates), if any. */
  glass?: { c: [number, number, number]; s: [number, number, number] }[];
  /** A vault's: a wheel that spins and bolts that draw in, before the door itself moves. (Both turn about, or shrink towards, `at`, along the frame's X.) */
  works?: { at: [number, number, number]; wheel: (v: StaticBuilder) => void; bolts: (v: StaticBuilder) => void };
}

interface Part {
  mesh: Object3D;
  home: Vector3;
  turn: Quaternion;
  motion: Motion;
  /** The slide in world metres. */
  slide: Vector3;
  /** The way back along the ceiling, in the world. */
  back: Vector3;
  wheel?: Object3D;
  bolts?: Object3D;
}

interface Door {
  name: string;
  centre: Vector3;
  /** Half the opening, for the collider and for who's standing in it. */
  half: Vector3;
  rot: Quaternion;
  inv: Quaternion;
  handle: number;
  solid: boolean;
  open: boolean;
  /** 0 shut … 1 open. */
  t: number;
  seconds: number;
  parts: Part[];
  /** How much of `t` goes on the wheel and the bolts first. */
  hold: number;
  /** Opens by itself for a car. */
  forCars: boolean;
}

const GLASS = new MeshStandardMaterial({ color: 0x9ec4d8, metalness: 0.5, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false });
const UP = new Vector3(0, 1, 0);
const q = new Quaternion();
const local = new Vector3();
/** Doors further off than this (m) aren't drawn. */
const SEEN = 190;

export class Doors {
  private readonly doors: Door[] = [];
  /** Set to hear a door start to move. */
  onMove: ((at: Vector3, open: boolean, big: boolean) => void) | null = null;

  constructor(private readonly add3d: (o: Object3D) => void, private readonly collision: CollisionWorld) {}

  /** A door filling the opening centred at `c` (size `s`), in `b`'s current frame. */
  add(b: StaticBuilder, name: string, c: [number, number, number], s: [number, number, number], leaves: Leaf[], opts: { open?: boolean; seconds?: number; forCars?: boolean; material?: Material; dress?: (m: Mesh) => void } = {}): number {
    const centre = b.toWorld(...c);
    const rot = b.rotation;
    const half = new Vector3(s[0] / 2, s[1] / 2, s[2] / 2);
    const origin = b.toWorld(0, 0, 0);
    const parts = leaves.map((l, i): Part => {
      const v = b.sibling(300 + this.doors.length * 7 + i);
      l.draw(v);
      const mesh = v.build();
      if (opts.material) {
        mesh.material = opts.material;
        mesh.castShadow = mesh.receiveShadow = false;
      }
      opts.dress?.(mesh);
      const home = b.toWorld(...l.at);
      mesh.geometry.translate(-home.x, -home.y, -home.z);
      mesh.geometry.computeBoundingSphere();
      mesh.position.copy(home);
      if (l.glass?.length) {
        const g = b.sibling(5);
        for (const p of l.glass) g.box(...p.c, ...p.s, 0xffffff, { collide: false });
        const pane = g.build();
        pane.geometry.translate(-home.x, -home.y, -home.z);
        pane.geometry.deleteAttribute('color');
        pane.material = GLASS;
        pane.castShadow = pane.receiveShadow = false;
        pane.renderOrder = 2;
        mesh.add(pane);
      }
      const extra = (draw: (v: StaticBuilder) => void, at: [number, number, number], k: number): Object3D => {
        const w = b.sibling(900 + this.doors.length * 7 + k);
        draw(w);
        const g = w.build();
        if (opts.material) g.material = opts.material;
        opts.dress?.(g);
        g.castShadow = g.receiveShadow = false;
        const c = b.toWorld(...at);
        g.geometry.translate(-c.x, -c.y, -c.z);
        g.position.copy(c).sub(home);
        mesh.add(g);
        return g;
      };
      const wheel = l.works && extra(l.works.wheel, l.works.at, 0);
      const bolts = l.works && extra(l.works.bolts, l.works.at, 1);
      this.add3d(mesh);
      const m = l.motion;
      return {
        mesh,
        wheel,
        bolts,
        home,
        turn: new Quaternion(),
        motion: m,
        slide: 'slide' in m ? b.toWorld(m.slide[0], 0, m.slide[1]).sub(origin) : new Vector3(),
        back: 'roll' in m ? b.toWorld(0, 0, m.roll.back).sub(origin) : new Vector3(),
      };
    });
    const handle = this.collision.addBox(centre, half, rot);
    const open = !!opts.open;
    const d: Door = { name, centre, half, rot, inv: rot.clone().invert(), handle, solid: true, open, t: open ? 1 : 0, seconds: opts.seconds ?? 0.55, parts, hold: leaves.some((l) => l.works) ? 0.42 : 0, forCars: !!opts.forCars };
    this.doors.push(d);
    if (open) this.setSolid(d, false);
    this.pose(d);
    return this.doors.length - 1;
  }

  get count(): number {
    return this.doors.length;
  }

  name(i: number): string {
    return this.doors[i]!.name;
  }

  /** Is this collider one of the doors? */
  owns(handle: number): boolean {
    return this.doors.some((d) => d.handle === handle);
  }

  /** The door by this name, or −1. */
  named(name: string): number {
    return this.doors.findIndex((d) => d.name === name);
  }

  private readonly locked = new Set<number>();
  /** Locked: it won't open by hand till it's unlocked. */
  lock(i: number, on: boolean): void {
    if (on) this.locked.add(i);
    else this.locked.delete(i);
  }
  isLocked(i: number): boolean {
    return this.locked.has(i);
  }

  isOpen(i: number): boolean {
    return this.doors[i]?.open ?? false;
  }

  /** Right shut (not just on its way): nothing to be seen through it. */
  shut(i: number): boolean {
    const d = this.doors[i]!;
    return !d.open && d.t === 0;
  }

  centre(i: number): Vector3 {
    return this.doors[i]!.centre;
  }

  /** How far `p` is from door `i`'s opening (m), across the floor. */
  gap(i: number, p: Vector3): number {
    const d = this.doors[i]!;
    const l = local.copy(p).sub(d.centre).applyQuaternion(d.inv);
    return Math.hypot(Math.max(0, Math.abs(l.x) - d.half.x), Math.max(0, Math.abs(l.z) - d.half.z));
  }

  forCars(i: number): boolean {
    return this.doors[i]!.forCars;
  }

  /** The door within reach of someone at `p` (chest height) looking along `yaw`, or −1. */
  near(p: Vector3, yaw: number): number {
    let best = -1;
    let bestD = Infinity;
    this.doors.forEach((d, i) => {
      if (Math.abs(p.y - d.centre.y) > d.half.y + 0.9 || p.distanceToSquared(d.centre) > 64) return;
      const l = local.copy(p).sub(d.centre).applyQuaternion(d.inv);
      // How far from the opening itself, not from its middle.
      const dx = Math.max(0, Math.abs(l.x) - d.half.x);
      const dz = Math.max(0, Math.abs(l.z) - d.half.z);
      const dist = Math.hypot(dx, dz);
      if (dist > (d.forCars ? 2.4 : 1.5)) return;
      // Facing it, more or less, unless you're right in the way of it.
      const to = local.copy(d.centre).sub(p);
      const facing = to.x * Math.sin(yaw) - to.z * Math.cos(yaw);
      if (dist > 0.5 && facing < 0) return;
      if (dist < bestD) {
        bestD = dist;
        best = i;
      }
    });
    return best;
  }

  /** Shut doors a car at `p` would like open. */
  forCar(p: Vector3): number[] {
    const out: number[] = [];
    this.doors.forEach((d, i) => {
      if (d.forCars && !d.open && Math.abs(p.y - d.centre.y) < 4 && Math.hypot(p.x - d.centre.x, p.z - d.centre.z) < 8) out.push(i);
    });
    return out;
  }

  /** Open or shut door `i`; false if it already is. */
  set(i: number, open: boolean, force = false): boolean {
    const d = this.doors[i];
    if (!d || d.open === open || (open && !force && this.locked.has(i))) return false;
    d.open = open;
    if (open && !d.hold) this.setSolid(d, false);
    this.onMove?.(d.centre, open, d.forCars);
    return true;
  }

  /** Which are open, one bit each (for someone who's just joined). */
  get mask(): number {
    // (Sums of powers of two, not bit shifts: those run out at 32 doors, these at 53.)
    return this.doors.reduce((m, d, i) => (d.open ? m + 2 ** i : m), 0);
  }

  setMask(mask: number): void {
    this.doors.forEach((_, i) => this.set(i, Math.floor(mask / 2 ** i) % 2 === 1, true));
  }

  /** `bodies`: whoever might be standing in a doorway (you, your car): a door waits for them before it's solid. */
  update(dt: number, eye: Vector3, bodies: { at: Vector3; r: number }[]): void {
    for (const d of this.doors) {
      const shown = d.centre.distanceToSquared(eye) < SEEN * SEEN;
      for (const p of d.parts) p.mesh.visible = shown;
      const goal = d.open ? 1 : 0;
      if (d.t !== goal) {
        const step = dt / d.seconds;
        d.t = d.t < goal ? Math.min(goal, d.t + step) : Math.max(goal, d.t - step);
        this.pose(d);
        // (Nobody walks through a vault door while its wheel's still turning.)
        if (d.open && d.solid && d.t > d.hold + 0.3) this.setSolid(d, false);
      }
      if (!d.open && d.t === 0 && !d.solid && !bodies.some((o) => this.inWay(d, o.at, o.r))) this.setSolid(d, true);
    }
  }

  private inWay(d: Door, p: Vector3, r: number): boolean {
    const l = local.copy(p).sub(d.centre).applyQuaternion(d.inv);
    return Math.abs(l.x) < d.half.x + r && Math.abs(l.z) < d.half.z + r && Math.abs(l.y) < d.half.y + 1;
  }

  private setSolid(d: Door, on: boolean): void {
    d.solid = on;
    this.collision.setColliderEnabled(d.handle, on);
  }

  private pose(d: Door): void {
    const ease = (v: number) => v * v * (3 - 2 * v);
    const k = ease(Math.max(0, d.t - d.hold) / (1 - d.hold));
    const pre = d.hold ? Math.min(1, d.t / d.hold) : 0;
    for (const p of d.parts) {
      p.wheel?.quaternion.setFromAxisAngle(local.set(1, 0, 0).applyQuaternion(d.rot), ease(pre) * Math.PI * 5);
      // The bolts wait for the wheel to get going.
      if (p.bolts) p.bolts.scale.y = p.bolts.scale.z = 1 - 0.13 * ease(Math.max(0, pre - 0.45) / 0.55);
      const m = p.motion;
      if ('swing' in m) {
        p.mesh.quaternion.setFromAxisAngle(UP, (m.swing * k * Math.PI) / 180);
      } else if ('slide' in m) {
        p.mesh.position.copy(p.home).addScaledVector(p.slide, k);
      } else {
        // Up the track to the bend, round it, and back flat under the ceiling.
        const { y, top } = m.roll;
        const R = 0.35;
        const bend = top - R;
        const s = y + (top + 0.35) * k;
        p.mesh.position.copy(p.home);
        const arc = (R * Math.PI) / 2;
        let turn = 0;
        if (s <= bend) p.mesh.position.y += s - y;
        else {
          const a = Math.min(1, (s - bend) / arc) * (Math.PI / 2);
          const flat = Math.max(0, s - bend - arc);
          p.mesh.position.y += bend + Math.sin(a) * R - y;
          p.mesh.position.addScaledVector(p.back, (1 - Math.cos(a)) * R + flat);
          turn = a;
        }
        // Lean it back about the door's own width.
        const axis = local.set(1, 0, 0).applyQuaternion(d.rot);
        p.mesh.quaternion.copy(q.setFromAxisAngle(axis, turn * Math.sign(m.roll.back)));
      }
    }
  }
}
