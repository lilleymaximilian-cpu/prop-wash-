import { Vector3 } from 'three';
import { config } from '../config';
import type { Car, DriveInput } from '../physics/car';
import { CHECKPOINT } from '../world/layout';
import { nearestNode, type RoadNode } from '../world/roadGraph';

/**
 * The way through the road checkpoint's chicane, heading west: past each
 * jersey barrier on the side it leaves open (see buildCheckpoint).
 */
const CHICANE: [number, number][] = [
  [-27, 36.8],
  [-35, 36.3],
  [-42, 32.2],
  [-49, 28.4],
  // Clear of the army truck parked on the north side, just west of the barriers.
  [-56, 28.0],
  [-62, 26.2],
];

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * The computer driving the getaway car. It follows the road network, junction
 * to junction, and at each one takes the way that leads further from the
 * hunter (with some randomness, and a strong dislike of U-turns).
 *
 * It steers for a point a little way ahead of it along the road's centre line
 * (further ahead the faster it goes), so it holds the road and turns in
 * smoothly; it slows for sharp corners and is flat out on the straights. If
 * it stops getting anywhere (nosed into something) it backs up and tries again.
 */
export class GetawayDriver {
  /** Node it's driving towards, the one after that, and where this stretch of road began. */
  private target = 0;
  private after = 0;
  private readonly start = new Vector3();
  private reversingFor = 0;
  /** Where it was a moment ago, and how long since then: for noticing it's stuck. */
  private readonly checkPos = new Vector3();
  private checkFor = 0;
  /** Steering round something in the road: how far to the side of the centre line (m), and for how long. */
  private dodge = 0;
  private dodgeFor = 0;
  /** Clear road ahead (m) at the last look, and time to the next look. */
  private clear = Infinity;
  private lookIn = 0;
  /** Where it last got stuck, how many times running, and time left passing through things. */
  private readonly stuckAt = new Vector3(1e9, 0, 0);
  private stuckCount = 0;
  private ghostFor = 0;
  /** Gaps still to drive through at the checkpoint, and whether it's already weaving through this time. */
  private weave: [number, number][] = [];
  private weaved = false;
  private readonly input: DriveInput = { gas: 0, brake: 0, steer: 0, handbrake: 0 };

  constructor(
    private readonly nodes: RoadNode[],
    private readonly car: Car,
  ) {}

  /** Start from the node nearest the car, heading for the neighbour it's facing. */
  reset(): void {
    const car = this.car;
    const here = nearestNode(this.nodes, car.pos.x, car.pos.z);
    const node = this.nodes[here]!;
    this.start.set(node.x, 0, node.z);
    const fx = Math.sin(car.heading);
    const fz = -Math.cos(car.heading);
    let best = node.next[0] ?? here;
    let bestDot = -Infinity;
    for (const n of node.next) {
      const o = this.nodes[n]!;
      const dot = ((o.x - node.x) * fx + (o.z - node.z) * fz) / (Math.hypot(o.x - node.x, o.z - node.z) || 1);
      if (dot > bestDot) {
        bestDot = dot;
        best = n;
      }
    }
    this.target = best;
    this.after = this.choose(best, here, null);
    this.reversingFor = 0;
    this.ghostFor = 0;
    this.stuckCount = 0;
    car.ghost = false;
    this.restartCheck(0);
  }

  /** What to do with the pedals and wheel this frame, running from `hunter` (if any). */
  drive(dt: number, hunter: Vector3 | null): DriveInput {
    const car = this.car;
    const p = config.pursuit;
    const i = this.input;

    // Where the car is along this stretch of road (start → target).
    let t = this.nodes[this.target]!;
    let dx = t.x - this.start.x;
    let dz = t.z - this.start.z;
    let len = Math.hypot(dx, dz) || 1;
    let along = ((car.pos.x - this.start.x) * dx + (car.pos.z - this.start.z) * dz) / len;
    // Reached (or gone past) the node: on to the next stretch.
    if (len - along < 5) {
      const from = this.target;
      this.start.set(t.x, 0, t.z);
      this.target = this.after;
      this.after = this.choose(this.target, from, hunter);
      t = this.nodes[this.target]!;
      dx = t.x - this.start.x;
      dz = t.z - this.start.z;
      len = Math.hypot(dx, dz) || 1;
      along = ((car.pos.x - this.start.x) * dx + (car.pos.z - this.start.z) * dz) / len;
    }
    along = clamp(along, 0, len);
    const remaining = len - along;
    const a = this.nodes[this.after]!;

    // Every so often, look down the road for anything in the way; if there is, pick a side to pass it.
    this.lookIn -= dt;
    this.dodgeFor -= dt;
    if (this.dodgeFor <= 0) this.dodge = 0;
    if (this.lookIn <= 0) {
      this.lookIn = 0.2;
      const look = 8 + Math.abs(car.speed) * 1.3;
      this.clear = car.clearAhead(look, 0);
      if (this.clear < look) {
        // Sideways offsets from the road's centre line; the car may already be off it.
        const lat = (car.pos.x - this.start.x) * (-dz / len) + (car.pos.z - this.start.z) * (dx / len);
        let best = this.clear;
        for (const side of [0, -2.5, 2.5, -4.5, 4.5]) {
          const free = car.clearAhead(look, side - lat);
          if (free > best + 1) {
            best = free;
            this.dodge = side;
            this.dodgeFor = 1.5;
          }
        }
        this.clear = best;
      } else this.clear = Infinity;
    }

    // Aim at a point ahead along the road, carrying on round the corner if it's past the node.
    const ahead = 5 + 0.45 * Math.abs(car.speed);
    let ax: number;
    let az: number;
    if (ahead <= remaining) {
      ax = this.start.x + (dx / len) * (along + ahead);
      az = this.start.z + (dz / len) * (along + ahead);
    } else {
      const nx = a.x - t.x;
      const nz = a.z - t.z;
      const nl = Math.hypot(nx, nz) || 1;
      const k = Math.min(nl, ahead - remaining);
      ax = t.x + (nx / nl) * k;
      az = t.z + (nz / nl) * k;
    }
    // The checkpoint: slow, and weave through the gaps between the barriers.
    const toCheckpoint = Math.hypot(car.pos.x - CHECKPOINT.x, car.pos.z - CHECKPOINT.z);
    if (toCheckpoint > 30) {
      this.weaved = false;
      this.weave.length = 0;
    } else if (!this.weaved && toCheckpoint < 24) {
      this.weaved = true;
      const west = Math.sin(car.heading) < 0;
      const route = west ? CHICANE : [...CHICANE].reverse();
      this.weave = route.filter(([x]) => (west ? x < car.pos.x - 1 : x > car.pos.x + 1));
    }
    const west = Math.sin(car.heading) < 0;
    while (this.weave.length) {
      const [wx, wz] = this.weave[0]!;
      const passed = west ? car.pos.x < wx - 0.5 : car.pos.x > wx + 0.5;
      if (passed || Math.hypot(wx - car.pos.x, wz - car.pos.z) < 1.5) this.weave.shift();
      else break;
    }
    const weaving = this.weave.length > 0;
    if (weaving) {
      [ax, az] = this.weave[0]!;
      this.dodge = 0;
      this.clear = Infinity;
    }
    // Passing something: aim to one side of the centre line.
    if (this.dodge !== 0) {
      ax += (-dz / len) * this.dodge;
      az += (dx / len) * this.dodge;
    }
    const err = wrap(Math.atan2(ax - car.pos.x, -(az - car.pos.z)) - car.heading);

    // Slipping through something it couldn't get round.
    if (this.ghostFor > 0) {
      this.ghostFor -= dt;
      car.ghost = this.ghostFor > 0;
    }

    // Stuck: back up for a moment with the wheel the other way, then try again.
    if (this.reversingFor > 0) {
      this.reversingFor -= dt;
      i.gas = 0;
      i.brake = 1;
      i.handbrake = 0;
      i.steer = -clamp(2 * err, -1, 1);
      // Then a moment's grace to get going forwards again before it can count as stuck.
      if (this.reversingFor <= 0) this.restartCheck(-2);
      return i;
    }

    i.steer = clamp(2.4 * err, -1, 1);
    // How fast it may take the next corner: the sharper, the slower.
    const turn = Math.abs(wrap(Math.atan2(a.x - t.x, -(a.z - t.z)) - Math.atan2(dx, -dz)));
    const corner = 11 + 30 * (1 - turn / Math.PI) ** 2;
    const close = hunter !== null && hunter.distanceTo(car.pos) < 50;
    const cruise = close ? p.aiFlee : p.aiCruise;
    // Braking at 8 m/s² from here to the corner still gets it down to corner speed.
    let allowed = Math.min(cruise, Math.sqrt(corner * corner + 2 * 8 * Math.max(0, remaining - 6)));
    // Pointing well off the road (a U-turn at a dead end): slow right down to swing round.
    if (Math.abs(err) > 1) allowed = Math.min(allowed, 6);
    if (weaving) allowed = Math.min(allowed, 8);
    // Something in the way and no way round it yet: slow to stop short of it.
    if (this.clear < Infinity) allowed = Math.min(allowed, Math.max(3, Math.sqrt(2 * 6 * Math.max(0, this.clear - 2))));
    const over = car.speed - allowed;
    i.gas = over < -1 ? 1 : over < 0 ? 0.4 : 0;
    i.brake = over > 2 ? Math.min(1, over / 6) : 0;
    // A big swing at speed: a tug of the handbrake to get the back round.
    i.handbrake = Math.abs(err) > 0.8 && car.speed > 14 ? 0.6 : 0;

    // Trying to go, but hardly moved in the last 1.5 s (whatever the speedo says): stuck.
    this.checkFor += dt;
    if (this.checkFor > 1.5) {
      const moved = this.checkPos.distanceTo(car.pos);
      this.restartCheck(0);
      if (moved < 2.5 && i.gas > 0) {
        // Third time stuck in the same place: give up on getting round it, and go through.
        if (this.stuckAt.distanceTo(car.pos) < 8) this.stuckCount++;
        else this.stuckCount = 1;
        this.stuckAt.copy(car.pos);
        if (this.stuckCount >= 3) {
          this.stuckCount = 0;
          this.ghostFor = 2.5;
          car.ghost = true;
        } else this.reversingFor = 1.4;
      }
    }
    return i;
  }

  /** Reversing right now (it was stuck). */
  get reversing(): boolean {
    return this.reversingFor > 0;
  }

  /** Start timing progress again from here (`from` below 0 adds a grace period). */
  private restartCheck(from: number): void {
    this.checkFor = from;
    this.checkPos.copy(this.car.pos);
  }

  /** Next node on from `at`, not back to `from` unless it's a dead end. */
  private choose(at: number, from: number, hunter: Vector3 | null): number {
    const node = this.nodes[at]!;
    const options = node.next.filter((n) => n !== from);
    if (!options.length) return from >= 0 ? from : at;
    const prev = from >= 0 ? this.nodes[from]! : null;
    let dx = prev ? node.x - prev.x : Math.sin(this.car.heading);
    let dz = prev ? node.z - prev.z : -Math.cos(this.car.heading);
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    let best = options[0]!;
    let bestScore = -Infinity;
    for (const o of options) {
      const n = this.nodes[o]!;
      const ox = n.x - node.x;
      const oz = n.z - node.z;
      const ol = Math.hypot(ox, oz) || 1;
      // Keep going roughly straight, get away from the hunter, and don't be too predictable.
      let score = 60 * ((ox * dx + oz * dz) / ol) + Math.random() * 40;
      if (hunter) score += 0.5 * Math.hypot(n.x - hunter.x, n.z - hunter.z);
      // A dead end (the base gate, the warehouse yard) is a trap.
      if (n.next.length < 2) score -= 150;
      if (score > bestScore) {
        bestScore = score;
        best = o;
      }
    }
    return best;
  }
}
