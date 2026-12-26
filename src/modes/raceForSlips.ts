import { loadTownCar } from '../strike/townCar';
import type { ControlState } from '../input/controls';
import type { Message } from '../net/room';
import { LoadingCard } from '../race/card';
import type { Race, RaceDeps, RaceSetup } from '../race/race';
import { settings } from '../settings';

export interface RaceHooks extends Omit<RaceDeps, 'leave' | 'again'> {
  /** Put the player at the wheel, ready to race (and back to normal afterwards). */
  enter(): void;
  finished(): void;
  /** Put the lighting shared with the race's cars back how the game has it. */
  relight(): void;
  flash(text: string, seconds?: number): void;
}

/**
 * Race for Slips, as the rest of the game sees it: a switch. Everything the
 * race is made of (its own scene, circuit, cars, sound, display) is in src/race, which
 * isn't even loaded until a race starts, and is all thrown away at the end.
 */
export class RaceForSlips {
  private race: Race | null = null;
  private loading = 0;
  /** Messages for a race that's still loading. */
  private readonly early: [Message, number][] = [];
  private no = 0;

  constructor(private readonly hooks: RaceHooks) {}

  /** A race is on, or being got ready. */
  get active(): boolean {
    return this.race !== null || this.loading > 0;
  }

  /** The race that's on, once its track is up. */
  get on(): Race | null {
    return this.race;
  }

  startSolo(): void {
    void this.start({ net: false, no: ++this.no, players: [], level: settings.raceLevel, quick: !!this.race });
  }

  /** Host: a race for everyone in the room. */
  startRoom(players: number[]): void {
    this.no = Math.floor(Math.random() * 1e6) * 4 + (this.no % 4);
    const setup: RaceSetup = { net: true, no: ++this.no, players: [...players].sort((a, b) => a - b), level: 'medium' };
    setup.quick = !!this.race;
    this.hooks.send({ t: 'rl-start', n: setup.no, ps: setup.players, q: setup.quick ? 1 : 0 });
    void this.start(setup);
  }

  private async start(setup: RaceSetup): Promise<void> {
    if (this.race) {
      this.race.begin(setup);
      return;
    }
    const turn = ++this.loading;
    // Up on the very next frame: there's never a black screen between the menu and the race.
    const card = new LoadingCard();
    try {
      const [{ Race }] = await Promise.all([import('../race/race'), loadTownCar('race')]);
      if (this.loading !== turn) return; // called off meanwhile
      this.hooks.enter();
      const race = await Race.load({ ...this.hooks, leave: () => this.end(), again: () => this.again() }, setup, () => this.loading === turn, card);
      if (!race) {
        this.hooks.relight();
        return;
      }
      this.race = race;
      for (const [msg, from] of this.early.splice(0)) this.race.receive(msg, from);
    } catch (e) {
      console.error(e);
      this.putBack();
      this.hooks.flash('THE RACE COULDN’T LOAD', 3);
      this.hooks.finished();
    } finally {
      card.gone();
      if (this.loading === turn) this.loading = 0;
    }
  }

  private again(): void {
    if (!this.race?.net) this.startSolo();
    else if (this.hooks.isHost() && this.hooks.players().length > 1) this.startRoom(this.hooks.players());
    else this.end('NOBODY LEFT TO RACE');
  }

  /** Out of the race. The host leaving ends it for everyone (the race's record is on their machine). */
  end(why = 'RACE OVER'): void {
    if (!this.active) return;
    if (this.race?.net && this.hooks.online()) this.hooks.send({ t: this.hooks.isHost() ? 'rl-end' : 'rl-quit', n: this.no });
    this.stop(why);
  }

  private stop(why: string): void {
    this.loading = 0;
    this.early.length = 0;
    this.putBack();
    this.hooks.flash(why, 2);
    this.hooks.finished();
  }

  private putBack(): void {
    this.race?.dispose();
    this.race = null;
    this.hooks.relight();
  }

  fromRoom(msg: Message, from: number): void {
    if (msg.t === 'rl-start') {
      const players = Array.isArray(msg.ps) ? msg.ps.map(Number).filter((n) => Number.isInteger(n)) : [];
      if (this.hooks.isHost() || !players.includes(this.hooks.me()) || typeof msg.n !== 'number') return;
      this.no = msg.n;
      void this.start({ net: true, no: msg.n, players, level: 'medium', quick: msg.q === 1 });
    } else if (msg.t === 'rl-end') {
      if (this.active && msg.n === this.no) this.stop('THE HOST ENDED THE RACE');
    } else if (this.race) this.race.receive(msg, from);
    else if (this.loading) this.early.push([msg, from]);
  }

  /** Once a frame while a race is on. */
  update(dt: number, input: ControlState, open: boolean): void {
    if (!this.race) return;
    if (this.race.net && !this.hooks.online()) {
      this.stop('CONNECTION LOST: RACE OVER');
      return;
    }
    this.race.update(dt, input, open);
  }
}
