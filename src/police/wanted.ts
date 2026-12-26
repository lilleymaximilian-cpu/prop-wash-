import { Vector3 } from 'three';
import { POLICE, type Crime } from './config';

/** One player's trouble with the law. The host keeps these; everyone else is told the stars. */
export class Wanted {
  heat = 0;
  stars = 0;
  /** As many stars as they can get just now. */
  cap = 5;
  /** Where they were last seen, and which way they were going (m/s). */
  readonly last = new Vector3();
  readonly going = new Vector3();
  /** Seconds since any officer saw them. */
  unseen = 0;
  /** Hiding in the lock-ups: 1 among them, 2 inside one. */
  low: 0 | 1 | 2 = 0;
  /** Seconds since they last used a weapon. */
  calm = Infinity;
  /** How long an officer has had hold of them (s). */
  held = 0;
  /** Seconds at five stars. */
  army = 0;
  armyHere = false;
  /** Seconds till the next unit sets off. */
  dispatchIn = 0;
  private readonly gaps = new Map<Crime, number>();

  constructor(readonly player: number) {}

  /** Seconds since the last star came (or went). */
  private since = 0;

  /** A crime has been reported. True if the stars went up. */
  report(kind: Crime, at: Vector3, now: number, times = 1): boolean {
    const gap = (POLICE.crimeGap as Partial<Record<Crime, number>>)[kind] ?? 0;
    if (gap && now - (this.gaps.get(kind) ?? -1e9) < gap) return false;
    this.gaps.set(kind, now);
    const S = POLICE.stars;
    const least = (POLICE.atLeast as Partial<Record<Crime, number>>)[kind] ?? 1;
    const most = (POLICE.ceiling as Partial<Record<Crime, number>>)[kind] ?? 5;
    // No further than the ceiling for this sort of thing, nor so far ahead that the next star but one is waiting behind the next.
    const lid = Math.max(this.heat, most < 5 ? S[most]! - 1 : POLICE.maxHeat);
    this.heat = Math.min(Math.max(this.heat + POLICE.crimes[kind] * times, S[least - 1]!), lid, S[this.stars + 2] ?? POLICE.maxHeat);
    this.last.copy(at);
    this.unseen = 0;
    return this.settle();
  }

  /** For testing, and for a job where the whole town knows: straight to this many stars. */
  set(stars: number, at: Vector3): void {
    this.heat = stars > 0 ? POLICE.stars[stars - 1]! + 1 : 0;
    this.last.copy(at);
    this.unseen = 0;
    this.stars = Math.min(stars, this.cap);
    this.since = 0;
    this.dispatchIn = Math.min(Math.max(this.dispatchIn, 3), 4);
    if (!stars) this.clear();
  }

  /** The next star, if there's the heat for it and this one's been lived with. */
  private settle(): boolean {
    if (this.stars >= this.cap || this.heat < POLICE.stars[this.stars]!) return false;
    if (this.stars && this.since < POLICE.hold[this.stars - 1]!) return false;
    this.stars++;
    this.since = 0;
    const [a, b] = POLICE.response.delaySec[this.stars - 1]!;
    const wait = a + (b - a) * Math.random();
    // Already on the way when it got worse: that doesn't hold them up.
    this.dispatchIn = this.stars === 1 ? wait : Math.min(Math.max(this.dispatchIn, 0), wait);
    return true;
  }

  /** Seconds the first units have been on their way without anyone getting there. */
  private coming = 0;

  /** `seen`: an officer has them in sight; `there`: somebody's got to where they were last seen; `low`: how much quicker it blows over where they're hiding. Returns true when a star has just gone. */
  update(dt: number, seen: boolean, there: boolean, low = 1): boolean {
    this.calm += dt;
    this.dispatchIn -= dt;
    if (!this.stars) return false;
    this.since += dt;
    // What's been done already can bring the next star, but not long after it's all gone quiet.
    if (this.unseen < 4 || this.calm < 45) this.settle();
    if (this.stars >= 5) this.army += dt;
    else {
      this.army = 0;
      this.armyHere = false;
    }
    // It doesn't start to blow over until they've turned up and not found you.
    this.coming = there || seen ? 0 : this.coming + dt;
    if (seen) this.unseen = 0;
    else if (there || this.unseen < 2 || this.coming > POLICE.waitSec) this.unseen += dt * low;
    if (this.unseen < POLICE.coolSec[this.stars - 1]!) return false;
    this.stars--;
    this.unseen = this.since = 0;
    this.heat = this.stars ? POLICE.stars[this.stars - 1]! + 1 : 0;
    if (!this.stars) this.clear();
    return true;
  }

  clear(): void {
    this.heat = this.stars = this.army = this.held = 0;
    this.armyHere = false;
    this.unseen = this.since = 0;
    this.dispatchIn = 0;
    this.calm = Infinity;
  }
}
