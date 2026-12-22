import { Matrix4, Vector3 } from 'three';
import { atStop, BUS_STOPS } from '../world/busRoute';
import { terrainHeight } from '../world/terrain';
import { DOORS, DWELL } from './busTimes';
import { Person } from './person';
import type { Vehicle } from './vehicle';

/** Passengers: the two stops each goes back and forth between. */
const TRIPS: [number, number][] = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 4], [2, 4], [2, 0], [3, 1], [4, 2], [3, 0]];
const SEATS: [number, number, number][] = [
  [-0.46, 2.95, -4.1], [0.9, 2.95, -4.1], [0.9, 2.95, -2.5], [-0.9, 2.95, 0.7], [0.46, 2.95, 1.5],
  [0.9, 1.0, -0.9], [0.46, 1.0, 0.8], [-0.9, 1.0, 0.8], [0.9, 1.32, 3.7], [-0.46, 1.32, 3.7],
];
const WALK = 1.25;

interface Rider {
  who: Person;
  trip: [number, number];
  /** Their place in the queue at each end of the trip. */
  slot: [number, number];
  seat: [number, number, number];
}

/**
 * The people who use the bus. Everything they do follows from how many stops
 * the bus has served and how long it has been standing at this one, so every
 * co-op player sees the same people get on and off without anything extra
 * being sent.
 */
export class BusService {
  private readonly riders: Rider[];
  private wasRunning = true;

  constructor(make: (post: ConstructorParameters<typeof Person>[1]) => Person) {
    const slots = BUS_STOPS.map(() => 0);
    this.riders = TRIPS.map((trip, i) => {
      const slot: [number, number] = [slots[trip[0]]!++, slots[trip[1]]!++];
      const p = queueSpot(trip[0], slot[0]);
      const who = make({ kind: 'guard', side: 'civilian', x: p.x, z: p.z, y: p.y, heading: p.heading });
      who.busUser = true;
      return { who, trip, slot, seat: SEATS[i]! };
    });
  }

  /** Everyone sat on the bus. */
  get onBoard(): Person[] {
    return this.riders.filter((r) => r.who.riding && r.who.alive).map((r) => r.who);
  }

  update(bus: Vehicle, dt: number): void {
    const running = !bus.taken && !bus.destroyed;
    if (!running && this.wasRunning && bus.taken) this.turnOut(bus.matrix);
    this.wasRunning = running;
    const [, , left, , legs] = bus.driveState();
    const now = legs % BUS_STOPS.length;
    const e = DWELL - left;
    let off = 0;
    let on = 0;
    if (left > 0) for (const r of this.riders) if (this.gettingOff(r, legs)) off++;
    let offTurn = 0;
    for (const r of this.riders) {
      const p = r.who;
      if (!p.alive || p.held) {
        p.riding = false;
        continue;
      }
      if (!running) continue;
      const was = status(r.trip, legs);
      const busy = p.fleeing || p.order !== null;
      if (left > 0 && was.riding && r.trip[was.end] === now) {
        // Getting off: down the step and over to the pavement, one after another.
        const start = 1.8 + offTurn++ * 1.1;
        if (e < start) p.ride(bus.matrix, r.seat);
        else if (!busy || p.riding) this.walk(p, now, r.slot[was.end], (e - start) * WALK, dt);
      } else if (left > 0 && !was.riding && r.trip[was.end] === now) {
        const start = 1.8 + off * 1.1 + 0.8 + on++ * 1.1;
        if (busy) continue;
        const route = way(now, r.slot[was.end]);
        const gone = (e - start) * WALK;
        if (gone >= route.length || left < DOORS) p.ride(bus.matrix, r.seat);
        else if (gone > 0) this.walk(p, now, r.slot[was.end], route.length - gone, dt, true);
        else this.wait(p, now, r.slot[was.end]);
      } else if (was.riding) p.ride(bus.matrix, r.seat);
      else if (!busy) this.wait(p, r.trip[was.end], r.slot[was.end]);
    }
  }

  private gettingOff(r: Rider, legs: number): boolean {
    const was = status(r.trip, legs);
    return r.who.alive && was.riding && r.trip[was.end] === legs % BUS_STOPS.length;
  }

  private wait(p: Person, stop: number, slot: number): void {
    const q = queueSpot(stop, slot);
    p.stage(q.x, q.y, q.z, q.heading, 0);
  }

  /** `along` metres of the way from the doors to a place in the queue (backwards when boarding). */
  private walk(p: Person, stop: number, slot: number, along: number, dt: number, boarding = false): void {
    const { pts, length } = way(stop, slot);
    if (along >= length) return this.wait(p, stop, slot);
    let i = 0;
    let left = Math.max(0, along);
    while (i < pts.length - 2 && left > pts[i]!.distanceTo(pts[i + 1]!)) left -= pts[i]!.distanceTo(pts[++i]!);
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const t = Math.min(1, left / Math.max(0.01, a.distanceTo(b)));
    const heading = (Math.atan2(b.x - a.x, a.z - b.z) * 180) / Math.PI + (boarding ? 180 : 0);
    p.stage(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, heading, WALK * dt);
  }

  /** The driver's lost the bus: everyone aboard is stood on the pavement side of it, and runs. */
  private turnOut(m: Matrix4): void {
    this.riders.forEach((r, i) => {
      if (!r.who.riding) return;
      const at = new Vector3(-2.6, 0, -4 + i * 0.9).applyMatrix4(m);
      r.who.stage(at.x, terrainHeight(at.x, at.z) + 0.25, at.z, 0, 0);
      const c = new Vector3().setFromMatrixPosition(m);
      r.who.flee(c.x, c.z);
    });
  }
}

/** Which end of the trip they're waiting at or riding to, after the bus has served `legs` stops. */
function status(trip: [number, number], legs: number): { riding: boolean; end: 0 | 1 } {
  let riding = false;
  let end: 0 | 1 = 0;
  // Back where they started every three laps.
  for (let j = 0; j < legs % (BUS_STOPS.length * 3); j++) {
    if (trip[end] !== j % BUS_STOPS.length) continue;
    if (!riding) end = end ? 0 : 1;
    riding = !riding;
  }
  return { riding, end };
}

function queueSpot(stop: number, slot: number): { x: number; y: number; z: number; heading: number } {
  const p = atStop(stop, stop < 3 ? -2.75 : -2.3, -2.2 + slot * 1.0);
  return { x: p.x, y: terrainHeight(p.x, p.z) + p.pave, z: p.z, heading: p.heading + 90 + (slot % 3) * 14 - 14 };
}

const ways = new Map<number, { pts: Vector3[]; length: number }>();
/** From inside the doors, down to the pavement and along to a place in the queue. */
function way(stop: number, slot: number): { pts: Vector3[]; length: number } {
  const key = stop * 100 + slot;
  let w = ways.get(key);
  if (!w) {
    const q = queueSpot(stop, slot);
    const inside = atStop(stop, -0.75, -4.14);
    const step = atStop(stop, stop < 3 ? -2.1 : -1.95, -4.14);
    const pave = terrainHeight(step.x, step.z) + step.pave;
    const pts = [
      new Vector3(inside.x, pave + 0.2, inside.z),
      new Vector3(step.x, pave, step.z),
      new Vector3(q.x, q.y, q.z),
    ];
    w = { pts, length: pts[0]!.distanceTo(pts[1]!) + pts[1]!.distanceTo(pts[2]!) };
    ways.set(key, w);
  }
  return w;
}
