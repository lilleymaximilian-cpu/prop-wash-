import { HANDLING, RACE } from './config';

/** One racer's race so far. */
export interface Row {
  id: number;
  name: string;
  /** Checkpoints passed since the start (the start line itself is the first). */
  passed: number;
  /** When it last passed one (race clock, s from GO). */
  at: number;
  lapStart: number;
  last: number | null;
  best: number | null;
  /** Finishing time (s from GO), or null. */
  finish: number | null;
  /** Gave up, or lost the connection. */
  out: boolean;
}

/**
 * Who has passed what, and when: the one record of the race that laps,
 * places and results are read from. On your own it's kept here; in a room
 * only the host's counts, and it sends it to everyone.
 */
export class Standings {
  readonly rows: Row[];
  private readonly placed: Row[];
  /** Goes up with every change (for sending it on, and redrawing). */
  version = 0;

  constructor(
    racers: { id: number; name: string }[],
    readonly laps: number,
    private readonly length: number,
  ) {
    this.rows = racers.map((r) => ({ ...r, passed: 0, at: 0, lapStart: 0, last: null, best: null, finish: null, out: false }));
    this.placed = [...this.rows];
  }

  row(id: number): Row | undefined {
    return this.rows.find((r) => r.id === id);
  }

  /** The checkpoint `row` has to pass next: they only count in order. */
  static next(row: Row): number {
    return row.passed;
  }

  /** Total checkpoints in the race, the finish included. */
  get total(): number {
    return this.laps * RACE.checkpoints + 1;
  }

  /**
   * `id` says it passed checkpoint number `k` (counted from the start) at `t`.
   * Counted only if it's the next one, and not sooner than a car could get there.
   */
  pass(id: number, k: number, t: number): 'no' | 'yes' | 'lap' | 'finish' {
    const r = this.row(id);
    if (!r || r.out || r.finish !== null || k !== r.passed || !(t >= 0)) return 'no';
    const least = k === 0 ? 0 : this.length / RACE.checkpoints / (HANDLING.top * 1.15);
    if (t - r.at < least * 0.98) return 'no';
    r.passed++;
    r.at = t;
    this.version++;
    if (k === 0 || k % RACE.checkpoints !== 0) return 'yes';
    // The clock for the first lap runs from GO.
    r.last = t - r.lapStart;
    r.best = r.best === null ? r.last : Math.min(r.best, r.last);
    r.lapStart = t;
    if (k < this.total - 1) return 'lap';
    r.finish = t;
    return 'finish';
  }

  drop(id: number): void {
    const r = this.row(id);
    if (!r || r.out || r.finish !== null) return;
    r.out = true;
    this.version++;
  }

  /** The lap `r` is on, 1 to `laps`. */
  lap(r: Row): number {
    return Math.max(1, Math.min(this.laps, Math.floor((r.passed - 1) / RACE.checkpoints) + 1));
  }

  /** Everyone, first place first (the same list each time, put in order again). `run` says how far round the race a car is (m), to split those between the same checkpoints. */
  order(run: (id: number) => number): Row[] {
    return this.placed.sort((a, b) => {
      if (a.finish !== null || b.finish !== null) return (a.finish ?? Infinity) - (b.finish ?? Infinity) || a.id - b.id;
      if (a.out !== b.out) return a.out ? 1 : -1;
      return b.passed - a.passed || run(b.id) - run(a.id) || a.id - b.id;
    });
  }

  /** Is everyone home (or out)? */
  get done(): boolean {
    return this.rows.every((r) => r.finish !== null || r.out);
  }

  pack(): unknown[] {
    const r3 = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 1000);
    return this.rows.map((r) => [r.id, r.passed, r3(r.at), r3(r.lapStart), r3(r.last), r3(r.best), r3(r.finish), r.out ? 1 : 0]);
  }

  /** The host's record, in place of this one. */
  unpack(list: unknown): void {
    if (!Array.isArray(list)) return;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    for (const e of list) {
      if (!Array.isArray(e)) continue;
      const r = this.row(Number(e[0]));
      if (!r) continue;
      r.passed = num(e[1]) ?? r.passed;
      r.at = num(e[2]) ?? r.at;
      r.lapStart = num(e[3]) ?? r.lapStart;
      r.last = num(e[4]);
      r.best = num(e[5]);
      r.finish = num(e[6]);
      r.out = e[7] === 1;
    }
    this.version++;
  }
}
