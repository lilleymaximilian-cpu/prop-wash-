import { Vector3 } from 'three';
import type { Person } from '../strike/person';
import { TERRACES } from '../world/layout';
import { TERRACE_DEPTH, TERRACE_HOUSE_WIDTH } from '../world/structures/terraces';
import { INFECTION } from './config';
import { DISTRICTS } from './districts';

/** Where a townsperson is in the outbreak (sent as a number). */
export const enum NState {
  Healthy = 0,
  Exposed = 1,
  Infected = 2,
  Turned = 3,
  Dead = 4,
  Cured = 5,
}

export interface OutbreakHooks {
  people(): readonly Person[];
  /** Host or solo. */
  authority(): boolean;
  /** Where the players are. */
  players(): readonly { at: Vector3 }[];
  /** Person `i` has turned: the horde makes them a zombie where they stand (true), or can't yet (false: at the cap). */
  turn(i: number): boolean;
  /** Zombies' positions now. */
  zombies(): Iterable<{ pos: Vector3 }>;
  /** Someone near a player is calling for help at `at`. */
  help(at: Vector3): void;
  /** A person turned within sight of a player. */
  turnedNearby(at: Vector3): void;
}

const tmp = new Vector3();

/**
 * The outbreak among the townspeople, run by the host.
 *
 * Each ordinary townsperson (not soldiers, crews or the special targets) is
 * Healthy, Exposed (bitten: coughing, slowing, skin greying), Infected (worse,
 * stumbling) or Turned (a zombie, in horde.ts). Bites near players are
 * simulated; far from every player the spread is data: each district has an
 * infection level, and healthy people there get exposed at a rate that
 * follows it, with no zombie walking about. Levels rise with zombies and
 * turnings in a district and fall as zombies die there and rounds are
 * survived, and the share of the town infected at once is capped by round so
 * it can't run away before players can do anything.
 *
 * Healthy people near a zombie flee, or run for the nearest front door and
 * shelter inside; some near a player call for help.
 */
export class Outbreak {
  /** Infection level per district, 0–100. */
  readonly levels = DISTRICTS.map(() => 0);
  private stage = new Uint8Array(0);
  private timer = new Float32Array(0);
  private sheltered = new Uint8Array(0);
  /** Turned far from everyone, waiting to come in as a round's zombies (person indices). */
  readonly pending: number[] = [];
  private tick = 0;
  private reactIn = 0;
  private helpIn = 0;
  round = 1;
  /** Front doors to shelter behind. */
  private readonly doors: { x: number; z: number }[] = [];

  constructor(private readonly hooks: OutbreakHooks) {
    const W = TERRACE_HOUSE_WIDTH;
    const front = -TERRACE_DEPTH / 2 - 0.6;
    for (const t of TERRACES) {
      const h = (t.headingDeg * Math.PI) / 180;
      const fx = Math.sin(h);
      const fz = -Math.cos(h);
      for (let i = 0; i < t.houses; i++) {
        const cx = (i - (t.houses - 1) / 2) * W + (i % 2 === 0 ? 1 : -1) * (W / 2 - 0.9);
        // Local x runs along the row (right of the front), local −z out of the front.
        this.doors.push({ x: t.x + Math.cos(h) * cx - fx * front, z: t.z + Math.sin(h) * cx - fz * front });
      }
    }
  }

  /** Can this person catch it? Ordinary townspeople on the ground. */
  eligible(p: Person): boolean {
    return (p.side === 'civilian' || p.side === 'vip') && p.post.kind !== 'crew' && p.post.y === undefined;
  }

  start(district: number): void {
    const n = this.hooks.people().length;
    this.stage = new Uint8Array(n);
    this.timer = new Float32Array(n);
    this.sheltered = new Uint8Array(n);
    this.pending.length = 0;
    this.levels.fill(0);
    this.levels[district] = INFECTION.startLevel;
    this.round = 1;
  }

  /** Back to normal: everyone held, sick or sheltering comes back as they were. */
  reset(): void {
    const people = this.hooks.people();
    people.forEach((p, i) => {
      if (this.stage[i] === undefined) return;
      if (p.held || this.stage[i] !== NState.Healthy || this.sheltered[i]) {
        p.held = false;
        p.revive();
      }
    });
    this.stage = new Uint8Array(0);
    this.pending.length = 0;
    this.levels.fill(0);
  }

  stateOf(i: number): NState {
    return (this.stage[i] ?? 0) as NState;
  }

  districtOf(x: number, z: number): number {
    let best = 0;
    let bestD = Infinity;
    DISTRICTS.forEach((d, i) => {
      const dd = Math.hypot(d.x - x, d.z - z) / d.radius;
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    });
    return best;
  }

  private raise(district: number, amount: number): void {
    this.levels[district] = Math.max(0, Math.min(100, this.levels[district]! + amount));
  }

  /** How many may be sick or waiting to turn at once this round. */
  private get infectedCap(): number {
    const c = INFECTION.cap;
    return Math.round(this.stage.length * Math.min(c.max, c.base + c.perRound * (this.round - 1)));
  }

  private get infectedNow(): number {
    let n = this.pending.length;
    for (const s of this.stage) if (s === NState.Exposed || s === NState.Infected) n++;
    return n;
  }

  /** Bitten (host): exposed, and running. */
  expose(i: number, from?: Vector3): void {
    const p = this.hooks.people()[i];
    if (!p || !p.alive || p.reserve || this.stage[i] !== NState.Healthy) return;
    this.stage[i] = NState.Exposed;
    const t = INFECTION.exposedTime;
    this.timer[i] = t[0] + Math.random() * (t[1] - t[0]);
    p.sicken(0.2);
    if (from) p.flee(from.x, from.z);
  }

  /** Make person `i` turn right now (debug). */
  turnNow(i: number): void {
    if (this.stage[i] === NState.Healthy) this.expose(i);
    if (this.stage[i] === NState.Exposed || this.stage[i] === NState.Infected) {
      this.stage[i] = NState.Infected;
      this.timer[i] = 0.01;
    }
  }

  /** The nearest healthy townsperson a zombie at `at` could go for, within `range`, or −1. */
  victim(at: Vector3, range: number): number {
    const people = this.hooks.people();
    let best = -1;
    let bestD = range;
    for (let i = 0; i < people.length; i++) {
      const p = people[i]!;
      if (this.stage[i] !== NState.Healthy || !p.alive || p.reserve || !this.eligible(p)) continue;
      const d = p.at.distanceTo(at);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /** A zombie died at `at`: pushes the infection back there. */
  onKill(at: Vector3): void {
    this.raise(this.districtOf(at.x, at.z), -INFECTION.killPushBack);
  }

  /** A round was survived: pushes it back everywhere. */
  onRoundSurvived(): void {
    for (let d = 0; d < this.levels.length; d++) this.raise(d, -INFECTION.roundPushBack);
    this.round++;
  }

  /** A person who turned far away comes in now (removed from the waiting list), if `unseen` agrees; or −1. */
  takePending(unseen: (at: Vector3) => boolean): number {
    const people = this.hooks.people();
    for (let k = 0; k < this.pending.length; k++) {
      const i = this.pending[k]!;
      if (unseen(people[i]!.at)) {
        this.pending.splice(k, 1);
        return i;
      }
    }
    return -1;
  }

  /** Every frame (host). */
  update(dt: number): void {
    if (!this.hooks.authority() || this.stage.length === 0) return;
    const people = this.hooks.people();
    const players = this.hooks.players();
    const nearestPlayer = (at: Vector3) => {
      let d = Infinity;
      for (const p of players) d = Math.min(d, Math.hypot(p.at.x - at.x, p.at.z - at.z));
      return d;
    };

    // Sickness running its course.
    for (let i = 0; i < people.length; i++) {
      const s = this.stage[i];
      if (s !== NState.Exposed && s !== NState.Infected) continue;
      const p = people[i]!;
      if (!p.alive && !p.reserve) {
        this.stage[i] = NState.Dead;
        continue;
      }
      this.timer[i] = this.timer[i]! - dt;
      if (s === NState.Exposed) {
        p.sicken(Math.min(0.55, p.sick + dt * 0.01));
        if (this.timer[i]! <= 0) {
          this.stage[i] = NState.Infected;
          const t = INFECTION.infectedTime;
          this.timer[i] = t[0] + Math.random() * (t[1] - t[0]);
          p.sicken(0.6);
        }
      } else {
        p.sicken(Math.min(1, p.sick + dt * 0.02));
        if (this.timer[i]! <= 0) this.turn(i, nearestPlayer(p.at));
      }
    }

    // Once a second: the levels, and the spread out of sight.
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 1;
      this.spreadTick(people, nearestPlayer);
    }

    // Reactions to zombies close by, a few times a second.
    this.reactIn -= dt;
    this.helpIn -= dt;
    if (this.reactIn <= 0) {
      this.reactIn = 0.3;
      this.react(people, nearestPlayer);
    }
  }

  private turn(i: number, playerDist: number): void {
    const p = this.hooks.people()[i]!;
    const district = this.districtOf(p.at.x, p.at.z);
    if (playerDist < INFECTION.turnInPlaceDist) {
      // Turning near a player: right there, in front of them.
      if (!this.hooks.turn(i)) {
        this.timer[i] = 2; // the horde is full: hold on a little longer
        return;
      }
      this.hooks.turnedNearby(p.at);
    } else {
      // Out of sight: gone indoors, to come out later as one of a round's zombies.
      p.stow();
      p.held = true;
      this.pending.push(i);
    }
    this.stage[i] = NState.Turned;
    this.raise(district, INFECTION.turnRaise);
  }

  /** The person at index `i` has become a zombie (on a guest, told by the host). */
  markTurned(i: number): void {
    if (this.stage.length > i) this.stage[i] = NState.Turned;
  }

  private spreadTick(people: readonly Person[], nearestPlayer: (at: Vector3) => number): void {
    const I = INFECTION;
    // Zombies in each district raise it.
    const count = this.levels.map(() => 0);
    for (const z of this.hooks.zombies()) count[this.districtOf(z.pos.x, z.pos.z)]!++;
    const pendingBy = this.levels.map(() => 0);
    for (const i of this.pending) pendingBy[this.districtOf(people[i]!.at.x, people[i]!.at.z)]!++;
    const before = this.levels.slice();
    for (let d = 0; d < this.levels.length; d++) {
      let rise = count[d]! * I.perZombie + pendingBy[d]! * I.perPending - (count[d] === 0 ? I.calmDecay : 0);
      // Bad districts spill into their neighbours.
      for (let e = 0; e < this.levels.length; e++) {
        if (e === d || before[e]! < I.spillFrom) continue;
        const a = DISTRICTS[d]!;
        const b = DISTRICTS[e]!;
        if (Math.hypot(a.x - b.x, a.z - b.z) < I.neighbourDist) rise += (before[e]! - I.spillFrom) * I.spillRate;
      }
      this.raise(d, Math.min(I.maxRisePerSecond, rise));
    }
    // Out of sight of everyone, healthy people catch it at a rate set by their district's level.
    let room = this.infectedCap - this.infectedNow;
    if (room <= 0) return;
    for (let i = 0; i < people.length && room > 0; i++) {
      const p = people[i]!;
      if (this.stage[i] !== NState.Healthy || !p.alive || p.reserve || !this.eligible(p)) continue;
      if (nearestPlayer(p.at) < I.farDist) continue;
      const level = this.levels[this.districtOf(p.at.x, p.at.z)]!;
      if (Math.random() < (level / 100) * I.farExposePerSecond) {
        this.expose(i);
        room--;
      }
    }
  }

  private react(people: readonly Person[], nearestPlayer: (at: Vector3) => number): void {
    const zs = [...this.hooks.zombies()];
    if (zs.length === 0) return;
    for (let i = 0; i < people.length; i++) {
      const p = people[i]!;
      const s = this.stage[i];
      if ((s !== NState.Healthy && s !== NState.Exposed) || !p.alive || p.reserve || !this.eligible(p)) continue;
      // Running for a door: in when they get there.
      if (this.sheltered[i] === 1) {
        const door = this.nearestDoor(p.at, 2);
        if (door) {
          p.reserve = true;
          p.hitbox?.setEnabled(false);
          this.sheltered[i] = 2;
        }
        continue;
      }
      if (this.sheltered[i] === 2 || p.fleeing) continue;
      let near: Vector3 | null = null;
      let nd: number = INFECTION.scareDist;
      for (const z of zs) {
        const d = z.pos.distanceTo(p.at);
        if (d < nd) {
          nd = d;
          near = z.pos;
        }
      }
      if (!near) continue;
      const door = Math.random() < INFECTION.shelterChance ? this.nearestDoor(p.at, INFECTION.shelterRange) : null;
      if (door) {
        p.runTo(door.x, door.z);
        this.sheltered[i] = 1;
      } else p.flee(near.x, near.z);
      if (this.helpIn <= 0 && nearestPlayer(p.at) < INFECTION.helpDist && Math.random() < INFECTION.helpChance) {
        this.helpIn = INFECTION.helpGap;
        this.hooks.help(tmp.copy(p.at));
      }
    }
  }

  private nearestDoor(at: Vector3, range: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bd = range;
    for (const d of this.doors) {
      const dd = Math.hypot(d.x - at.x, d.z - at.z);
      if (dd < bd) {
        bd = dd;
        best = d;
      }
    }
    return best;
  }

  /** Host: who's sick (for guests' looks and late joiners) and the levels. */
  snapshot(): { sick: number[]; lv: number[] } {
    const sick: number[] = [];
    const people = this.hooks.people();
    for (let i = 0; i < this.stage.length; i++) {
      const s = this.stage[i]!;
      if (s === NState.Exposed || s === NState.Infected || s === NState.Turned) sick.push(i, s, Math.round(people[i]!.sick * 100));
    }
    return { sick, lv: this.levels.map((l) => Math.round(l)) };
  }

  /** Guest: apply the host's snapshot. */
  apply(sick: number[], lv: number[]): void {
    const people = this.hooks.people();
    if (this.stage.length !== people.length) {
      this.stage = new Uint8Array(people.length);
      this.timer = new Float32Array(people.length);
      this.sheltered = new Uint8Array(people.length);
    }
    lv.forEach((l, d) => {
      this.levels[d] = l;
    });
    const seen = new Set<number>();
    for (let k = 0; k + 2 < sick.length; k += 3) {
      const i = sick[k]!;
      const p = people[i];
      if (!p) continue;
      seen.add(i);
      this.stage[i] = sick[k + 1]!;
      if (this.stage[i] !== NState.Turned) p.sicken(sick[k + 2]! / 100);
    }
    for (let i = 0; i < this.stage.length; i++)
      if (!seen.has(i) && (this.stage[i] === NState.Exposed || this.stage[i] === NState.Infected)) {
        this.stage[i] = NState.Healthy;
        people[i]!.sicken(0);
      }
  }

  /** The cure: everyone sick gets better, and every district clears. */
  cureAll(): void {
    const people = this.hooks.people();
    for (let i = 0; i < this.stage.length; i++)
      if (this.stage[i] === NState.Exposed || this.stage[i] === NState.Infected) {
        this.stage[i] = NState.Cured;
        people[i]?.sicken(0);
      }
    this.pending.length = 0;
    this.levels.fill(0);
  }

  /** The town's average infection level. */
  average(): number {
    return this.levels.reduce((a, b) => a + b, 0) / Math.max(1, this.levels.length);
  }

  /** The level where `at` is, and that district's name. */
  here(at: Vector3): { name: string; level: number } {
    const d = this.districtOf(at.x, at.z);
    return { name: DISTRICTS[d]!.name, level: this.levels[d]! };
  }

  /** How many townspeople are sick, turned, and still healthy. */
  counts(): { healthy: number; sick: number; turned: number } {
    let healthy = 0;
    let sick = 0;
    let turned = 0;
    const people = this.hooks.people();
    for (let i = 0; i < this.stage.length; i++) {
      if (!this.eligible(people[i]!)) continue;
      const s = this.stage[i];
      if (s === NState.Healthy) healthy++;
      else if (s === NState.Exposed || s === NState.Infected) sick++;
      else if (s === NState.Turned) turned++;
    }
    return { healthy, sick, turned };
  }
}
