import { Vector3 } from 'three';
import type { Message } from '../net/room';
import { rifleSpawn } from '../world/structures/rifleArena';
import { DUEL, RIFLE, rifleDamage } from './rifleConfig';

/*
 * Rifle 1v1: two players in the warehouse with identical AR-15s. First to
 * five rounds; a round is one life each, 90 seconds, after a 3-second frozen
 * countdown. Sides swap every round. When time runs out the one with more
 * health takes the round; level health replays it.
 *
 * The room's host is the referee. Every hit (the host's own as well as the
 * guest's) is checked on the host before it counts: the shooter and target
 * must both be in the fight and alive, the round must be on, the shot must
 * come from where the host has the shooter and land where it has the target,
 * the line between must be clear of walls, it can't come quicker than the
 * rifle fires and there can't be more of them than rounds in the rifle. The
 * host then works out the damage itself from the range and whether it was a
 * headshot (a client never says how much damage it did), keeps both players'
 * health and the score, and tells everyone. The first kill the host accepts
 * ends the round, so two players killing each other in the same instant is
 * settled by whichever hit reached the host first.
 */

export interface DuelHooks {
  send: (msg: Message) => void;
  me: () => number;
  players: () => number[];
  /** Where a player is now (the host's view): this player's own walker, or another's as last received. */
  posOf: (player: number) => Vector3 | null;
  /** Nothing solid between two points. */
  clearLine: (a: Vector3, b: Vector3) => boolean;
  placeOnFoot: (x: number, y: number, z: number, headingDeg: number) => void;
  /** Full health, a full magazine and the 90 spare. */
  refill: () => void;
  /** This player's health is now `hp` (from the referee). */
  setHp: (hp: number, from?: Vector3) => void;
  /** This player has been killed (by player `by`). */
  killMe: (by: number, head: boolean, from: Vector3) => void;
  /** Someone else was killed in the match (for the kill feed): who by, who, and whether in the head. */
  downed: (by: number, to: number, head: boolean) => void;
  /** Stop or free this player's movement (the frozen countdown). */
  freeze: (on: boolean) => void;
  flash: (text: string, secs?: number) => void;
  say: (text: string) => void;
  beep: (kind: 'arm' | 'gate' | 'lap' | 'error') => void;
  /** The final result: show it with a rematch choice. */
  final: (text: string, won: boolean) => void;
  /** The match is over and left: back to normal play. */
  finished: () => void;
}

type Phase = 'off' | 'countdown' | 'fight' | 'between' | 'over';

export class RifleDuel {
  private phase: Phase = 'off';
  /** The two fighters, by player number; [0] is the host. */
  private fighters: [number, number] = [1, 2];
  readonly scores: [number, number] = [0, 0];
  /** Health of each fighter (index as `fighters`), as the referee has it. */
  readonly hp: [number, number] = [RIFLE.health, RIFLE.health];
  round = 0;
  private clock = 0;
  private lastCount = 0;
  /** Referee: time of each fighter's last accepted hit, and hits this round. */
  private lastHit: [number, number] = [-1, -1];
  /** Heartbeat: when we last heard from each fighter (match clock), and when we last sent ours. */
  private heard: [number, number] = [0, 0];
  private pinged = 0;
  private hitsThisRound: [number, number] = [0, 0];
  /** Rematch wanted, per fighter. */
  private rematch: [boolean, boolean] = [false, false];
  private now = 0;

  constructor(private readonly hooks: DuelHooks) {}

  get active(): boolean {
    return this.phase !== 'off';
  }

  /** This player is one of the two. */
  get fighting(): boolean {
    return this.active && this.mine >= 0;
  }

  /** No shooting: the countdown, between rounds, and after the match. */
  get holdFire(): boolean {
    return this.fighting && this.phase !== 'fight';
  }

  get isHost(): boolean {
    return this.fighters[0] === this.hooks.me();
  }

  /** This player's index in `fighters`, or −1. */
  private get mine(): number {
    return this.fighters.indexOf(this.hooks.me());
  }

  /** Which end of the warehouse fighter `i` starts at this round (they swap every round). */
  private sideOf(i: number): 0 | 1 {
    return ((i + this.round + 1) % 2) as 0 | 1;
  }

  /** HUD line: round, score and clock. */
  get hud(): string {
    if (!this.fighting) return '';
    const me = this.mine;
    const them = 1 - me;
    const score = `YOU ${this.scores[me]} – ${this.scores[them]} P${this.fighters[them]}`;
    if (this.phase === 'fight') {
      const left = Math.max(0, Math.ceil(DUEL.roundSecs - this.clock));
      return `ROUND ${this.round}  ·  ${score}  ·  ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    }
    return `ROUND ${this.round}  ·  ${score}`;
  }

  get status(): string {
    if (!this.active) return 'Off';
    if (this.phase === 'over') return 'Match over';
    return `Round ${this.round}  ·  P${this.fighters[0]} ${this.scores[0]} – ${this.scores[1]} P${this.fighters[1]}`;
  }

  /** Host: start a match against the next player in the room. */
  start(players: number[]): boolean {
    const me = this.hooks.me();
    const other = players.find((p) => p !== me);
    if (other === undefined) return false;
    const msg = { t: 'rv-start', a: me, b: other };
    this.hooks.send(msg);
    this.fromRoom(msg, me);
    this.nextRound();
    return true;
  }

  /** Leave the match (from the menu or the result screen). It ends for both. */
  leave(): void {
    if (!this.active) return;
    this.hooks.send({ t: 'rv-quit' });
    this.stop();
    this.hooks.flash('MATCH ENDED', 2);
    this.hooks.finished();
  }

  /** After the final result: ask for a rematch (it starts when both have asked). */
  askRematch(): void {
    if (this.phase !== 'over' || this.mine < 0) return;
    if (this.isHost) this.rematchFrom(this.hooks.me());
    else this.hooks.send({ t: 'rv-rematch' });
    this.hooks.flash('WAITING FOR YOUR OPPONENT', 3);
  }

  private stop(): void {
    this.phase = 'off';
    this.hooks.freeze(false);
  }

  /** You shot the other fighter: the referee checks it (on the host straight away, from a guest over the network). */
  reportHit(target: number, head: boolean, from: Vector3, end: Vector3): void {
    if (!this.fighting || this.phase !== 'fight') return;
    const msg = { t: 'rv-hit', to: target, h: head ? 1 : 0, f: [from.x, from.y, from.z], e: [end.x, end.y, end.z] };
    if (this.isHost) this.referee(msg, this.hooks.me());
    else this.hooks.send(msg);
  }

  /** Referee: check a reported hit, and if it stands, apply it and tell everyone. */
  private referee(msg: Message, shooter: number): void {
    if (this.phase !== 'fight') return;
    const s = this.fighters.indexOf(shooter);
    const target = Number(msg.to);
    const t = this.fighters.indexOf(target);
    if (s < 0 || t < 0 || s === t) return;
    if (this.hp[s]! <= 0 || this.hp[t]! <= 0) return;
    const f = vec(msg.f);
    const e = vec(msg.e);
    if (!f || !e) return;
    // No quicker than the rifle fires, and no more hits than rounds carried.
    if (this.now - this.lastHit[s]! < DUEL.minShotGap) return;
    if (this.hitsThisRound[s]! >= RIFLE.magazine + RIFLE.reserve) return;
    // From where the shooter is, to where the target is, through nothing solid.
    const sp = this.hooks.posOf(shooter);
    const tp = this.hooks.posOf(target);
    if (!sp || !tp) return;
    if (Math.hypot(f.x - sp.x, f.z - sp.z) > DUEL.slack || Math.abs(f.y - sp.y - 1.4) > 1.6) return;
    if (Math.hypot(e.x - tp.x, e.z - tp.z) > DUEL.slack || e.y < tp.y - 0.3 || e.y > tp.y + 2.2) return;
    const dist = f.distanceTo(e);
    if (dist > DUEL.maxRange) return;
    const back = e.clone().sub(f).setLength(Math.max(0, dist - 0.4)).add(f);
    if (!this.hooks.clearLine(f, back)) return;
    this.lastHit[s] = this.now;
    this.hitsThisRound[s]!++;
    const head = msg.h === 1;
    const damage = rifleDamage(head, dist);
    this.hp[t] = Math.max(0, this.hp[t]! - damage);
    const out = { t: 'rv-hp', hp: [...this.hp], to: target, by: shooter, h: head ? 1 : 0, d: damage, f: [f.x, f.y, f.z] };
    this.hooks.send(out);
    this.fromRoom(out, this.hooks.me());
    if (this.hp[t]! <= 0) this.endRound(s, 'kill');
  }

  /** Referee: round over, won by fighter index `w` (−1: replayed). */
  private endRound(w: number, why: 'kill' | 'time'): void {
    if (w >= 0) this.scores[w as 0 | 1]++;
    const done = w >= 0 && this.scores[w as 0 | 1] >= DUEL.firstTo;
    const msg = { t: 'rv-roundend', w, why, s: [...this.scores], done: done ? 1 : 0 };
    this.hooks.send(msg);
    this.fromRoom(msg, this.hooks.me());
  }

  /** Referee: the next round (sides swapped). */
  private nextRound(): void {
    const msg = { t: 'rv-round', r: this.round + 1, s: [...this.scores] };
    this.hooks.send(msg);
    this.fromRoom(msg, this.hooks.me());
  }

  private rematchFrom(player: number): void {
    const i = this.fighters.indexOf(player);
    if (i < 0 || this.phase !== 'over') return;
    this.rematch[i as 0 | 1] = true;
    if (this.rematch[0] && this.rematch[1]) {
      const msg = { t: 'rv-start', a: this.fighters[0], b: this.fighters[1] };
      this.hooks.send(msg);
      this.fromRoom(msg, this.hooks.me());
      this.nextRound();
    }
  }

  fromRoom(msg: Message, from: number): void {
    const who = this.fighters.indexOf(from);
    if (who >= 0) this.heard[who as 0 | 1] = this.now;
    switch (msg.t) {
      case 'rv-ping':
        return;
      case 'rv-start': {
        const a = Number(msg.a);
        const b = Number(msg.b);
        if (!a || !b) return;
        this.fighters = [a, b];
        this.heard = [this.now, this.now];
        this.scores[0] = this.scores[1] = 0;
        this.round = 0;
        this.rematch = [false, false];
        this.phase = 'between';
        this.clock = 0;
        if (this.mine >= 0) this.hooks.flash(`RIFLE 1V1  ·  FIRST TO ${DUEL.firstTo}`, 2);
        else this.hooks.flash(`P${a} V P${b}  ·  RIFLE 1V1 IN THE WAREHOUSE`, 3);
        break;
      }
      case 'rv-round': {
        if (this.phase === 'off') return;
        this.round = Number(msg.r) || 1;
        this.hp[0] = this.hp[1] = RIFLE.health;
        this.lastHit = [-1, -1];
        this.hitsThisRound = [0, 0];
        this.phase = 'countdown';
        this.clock = 0;
        this.lastCount = 0;
        const i = this.mine;
        if (i >= 0) {
          const sp = rifleSpawn(this.sideOf(i));
          this.hooks.placeOnFoot(sp.x, sp.y + 1.5, sp.z, sp.headingDeg);
          this.hooks.refill();
          this.hooks.setHp(RIFLE.health);
          this.hooks.freeze(true);
          this.hooks.flash(`ROUND ${this.round}  ·  ${this.sideOf(i) === 0 ? 'WEST END' : 'EAST END'}`, 1.4);
        }
        break;
      }
      case 'rv-hit':
        if (this.isHost) this.referee(msg, from);
        break;
      case 'rv-hp': {
        if (!Array.isArray(msg.hp) || from !== this.fighters[0]) return;
        this.hp[0] = clampHp(msg.hp[0]);
        this.hp[1] = clampHp(msg.hp[1]);
        const to = Number(msg.to);
        if (to !== this.hooks.me()) {
          const ti = this.fighters.indexOf(to);
          if (ti >= 0 && this.hp[ti as 0 | 1] <= 0) this.hooks.downed(Number(msg.by), to, msg.h === 1);
          break;
        }
        const i = this.mine;
        const hp = this.hp[i as 0 | 1];
        const f = vec(msg.f) ?? new Vector3();
        if (hp <= 0) this.hooks.killMe(Number(msg.by), msg.h === 1, f);
        else this.hooks.setHp(hp, vec(msg.f) ?? undefined);
        break;
      }
      case 'rv-roundend': {
        if (this.phase === 'off' || from !== this.fighters[0]) return;
        if (Array.isArray(msg.s)) {
          this.scores[0] = Number(msg.s[0]) || 0;
          this.scores[1] = Number(msg.s[1]) || 0;
        }
        const w = Number(msg.w);
        this.phase = msg.done === 1 ? 'over' : 'between';
        this.clock = 0;
        this.hooks.freeze(false);
        const me = this.mine;
        const score = `${this.scores[0]} – ${this.scores[1]}`;
        if (msg.done === 1) {
          const won = me === w;
          const text = me < 0 ? `P${this.fighters[w]} WINS  ${score}` : won ? `YOU WIN THE MATCH  ${this.scores[me]} – ${this.scores[1 - me]}` : `P${this.fighters[w]} WINS THE MATCH  ${this.scores[me]} – ${this.scores[1 - me]}`;
          this.hooks.beep(won ? 'lap' : 'error');
          if (me >= 0) this.hooks.final(text, won);
          else this.hooks.flash(text, 6);
          return;
        }
        const why = msg.why === 'time' ? 'TIME  ·  ' : '';
        const line = w < 0 ? 'TIME  ·  LEVEL HEALTH  ·  ROUND REPLAYED' : `${why}${me === w ? 'ROUND WON' : me < 0 ? `P${this.fighters[w]} TAKES IT` : 'ROUND LOST'}  ·  ${score}`;
        this.hooks.flash(line, DUEL.betweenSecs - 0.3);
        this.hooks.beep(me === w ? 'gate' : 'error');
        break;
      }
      case 'rv-rematch':
        if (this.isHost) this.rematchFrom(from);
        break;
      case 'rv-quit': {
        if (!this.active || !this.fighters.includes(from)) return;
        this.stop();
        this.hooks.flash('OPPONENT LEFT  ·  MATCH OVER', 3);
        this.hooks.finished();
        break;
      }
    }
  }

  update(dt: number): void {
    if (this.phase === 'off') return;
    this.now += dt;
    this.clock += dt;
    // A fighter dropped out of the room: the match is over.
    // Heartbeat each second; an opponent silent for 8 s has gone (closed tab, lost connection).
    if (this.now - this.pinged > 1) {
      this.pinged = this.now;
      this.hooks.send({ t: 'rv-ping' });
    }
    const me = this.hooks.me();
    const quiet = this.fighters.some((p, i) => p !== me && this.now - this.heard[i as 0 | 1] > 8);
    const room = this.hooks.players();
    if (quiet || !this.fighters.every((p) => room.includes(p))) {
      const wasFighting = this.fighting;
      this.stop();
      this.hooks.flash(wasFighting ? 'OPPONENT DISCONNECTED  ·  MATCH OVER' : 'RIFLE 1V1 OVER', 3);
      this.hooks.finished();
      return;
    }
    if (this.phase === 'countdown') {
      const left = Math.ceil(DUEL.countdownSecs - this.clock);
      if (left !== this.lastCount && left > 0) {
        this.lastCount = left;
        if (this.mine >= 0) {
          this.hooks.flash(String(left), 0.9);
          this.hooks.beep('arm');
        }
      }
      if (this.clock >= DUEL.countdownSecs) {
        this.phase = 'fight';
        this.clock = 0;
        this.hooks.freeze(false);
        if (this.mine >= 0) {
          this.hooks.flash('GO', 1.1);
          this.hooks.beep('lap');
        }
      }
      return;
    }
    if (!this.isHost) return;
    if (this.phase === 'fight' && this.clock >= DUEL.roundSecs) {
      // Time: more health takes it; level health replays the round.
      const w = this.hp[0] > this.hp[1] ? 0 : this.hp[1] > this.hp[0] ? 1 : -1;
      this.endRound(w, 'time');
    } else if (this.phase === 'between' && this.clock >= DUEL.betweenSecs) this.nextRound();
  }
}

function vec(v: unknown): Vector3 | null {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const [x, y, z] = v.map(Number);
  if (![x, y, z].every((n) => Number.isFinite(n))) return null;
  return new Vector3(x, y, z);
}

function clampHp(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(RIFLE.health, n)) : RIFLE.health;
}
