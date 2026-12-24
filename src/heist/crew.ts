import { Vector3 } from 'three';

/** Where someone is, which way they look, and what they're up to. */
export interface You {
  at: Vector3;
  look: Vector3;
  eye: Vector3;
  walking: boolean;
  alive: boolean;
  aiming: boolean;
  crouched: boolean;
  speed: number;
  running: boolean;
}

/** Something somebody's bagged, and who was in on the job when they did: they split it. */
export interface Take {
  value: number;
  kg: number;
  /** How many armfuls it was. */
  n: number;
  owed: number[];
}

/** One of the people doing the job: you, or somebody else in the room. */
export class Crook {
  readonly you: You = { at: new Vector3(), look: new Vector3(0, 0, -1), eye: new Vector3(), walking: true, alive: true, aiming: false, crouched: false, speed: 0, running: false };
  /** Hands full with a lock, a safe or a keypad. */
  busy = false;
  /** What's in their bag. (Guests are only told what it comes to.) */
  takes: Take[] = [];
  kg = 0;
  value = 0;
  lots = 0;
  /** Carrying somebody else's bag as well. */
  second = false;
  /** Seconds left lying there, or −1 when they're up. */
  down = -1;
  dead = false;
  diedAt = -99;
  /** Arrested, and not back yet. */
  nicked = false;
  /** When they last finished doing something with their hands (heist time). */
  did = -99;

  constructor(readonly n: number) {}

  /** On their feet and able to do something about it. */
  get standing(): boolean {
    return !this.dead && !this.nicked && this.down < 0;
  }

  give(...t: Take[]): void {
    this.takes.push(...t);
    this.tally();
  }

  /** Empty their bag. */
  empty(): Take[] {
    const t = this.takes;
    this.takes = [];
    this.second = false;
    this.tally();
    return t;
  }

  private tally(): void {
    const s = total(this.takes);
    this.kg = s.kg;
    this.value = s.value;
    this.lots = s.n;
  }
}

export function total(takes: readonly Take[]): { value: number; kg: number; n: number } {
  const s = { value: 0, kg: 0, n: 0 };
  for (const t of takes) {
    s.value += t.value;
    s.kg += t.kg;
    s.n += t.n;
  }
  return s;
}

/**
 * Who gets what of `pay`: every armful is split evenly between whoever was in
 * on the job when it was bagged and is still here. (If none of them are, it's
 * split between everyone who is.)
 */
export function split(got: readonly Take[], pay: number, crew: readonly number[]): Map<number, number> {
  const out = new Map(crew.map((n) => [n, 0]));
  const all = total(got).value;
  if (!all || !crew.length) return out;
  for (const t of got) {
    const who = t.owed.filter((n) => out.has(n));
    const to = who.length ? who : crew;
    for (const n of to) out.set(n, out.get(n)! + t.value / to.length);
  }
  for (const [n, v] of out) out.set(n, Math.round((pay * v) / all));
  return out;
}
