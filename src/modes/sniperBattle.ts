import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshLambertMaterial, Vector3, type Scene } from 'three';
import type { Message } from '../net/room';
import { SNIPER_ARENA, sniperDeckY, sniperStart } from '../world/structures/sniperArena';

type Phase = 'off' | 'countdown' | 'fight' | 'over';
export type SniperSide = 0 | 1;

export interface SniperHooks {
  scene: Scene;
  /** Put this player on foot at (x, y, z) facing `headingDeg`, holding the bolt rifle. */
  placeOnFoot(x: number, y: number, z: number, headingDeg: number): void;
  /** The round is over and its result has been shown: back to normal play. */
  finished(): void;
  flash(text: string, seconds?: number): void;
  say(text: string): void;
  beep(kind: 'arm' | 'disarm' | 'gate' | 'lap' | 'error'): void;
  /** Steel ringing at `at` (practice targets). */
  ding(at: Vector3): void;
  /** Send to everyone else in the room. */
  send(msg: Message): void;
  /** This player's number in the room. */
  me(): number;
  /** Everyone in the room now (this player included). */
  players(): number[];
}

/** First to this many kills wins. */
export const SNIPER_FIRST_TO = 5;
const COUNTDOWN_SEC = 4;
const OVER_SEC = 7;

/** A steel practice target: a person-shaped plate on a post, facing P1's pod (−x). */
interface Plate {
  x: number;
  z: number;
  /** Swing (radians) after a hit, springing back. */
  swing: number;
  spin: number;
  group: Group;
  /** The plate itself (swings about its top hinge). */
  plate: Group;
}

/** Torso plate and head disc of the steel targets, about the size of a person's. */
const TORSO_W = 0.46;
const TORSO_H = 0.62;
const TORSO_Y = 1.05;
const HEAD_R = 0.13;
const HEAD_Y = TORSO_Y + TORSO_H / 2 + 0.17;
/** Where the practice targets stand, along the deck from its middle (+x is P2's end). */
const PLATES: [x: number, z: number][] = [
  [-60, 2.5],
  [-42, -1],
  [-8, 3.5],
  [24, -2],
  [44, 3.5],
  [78, -1],
  [97, 0.5],
];

/**
 * Sniper Battle 1v1: two players, one on each end of the sniper platform,
 * bolt rifles only. Every kill is a point, first to five wins; you're put
 * back in your own pod a few seconds after you die.
 *
 * In a room the host starts the round: the host is P1 at the west pod, the
 * next player P2 at the east one (anyone else watches). Each fighter's own
 * machine reports its own deaths; the host keeps the score and tells
 * everyone. On your own it's practice: steel targets down the deck ring
 * when you hit them.
 */
export class SniperBattle {
  private phase: Phase = 'off';
  private net = false;
  /** Your end of the platform, or null when watching someone else's round. */
  side: SniperSide | null = null;
  /** Player numbers on each side. */
  private fighters: [number, number] = [1, 2];
  readonly scores: [number, number] = [0, 0];
  private clock = 0;
  private result = '';
  private lastCount = 0;
  private readonly plates: Plate[] = [];
  private readonly targets = new Group();
  private hits = 0;
  private heads = 0;
  private shots = 0;

  constructor(private readonly hooks: SniperHooks) {
    this.buildPlates();
    this.targets.visible = false;
    hooks.scene.add(this.targets);
  }

  /** Any round on (watching one included). */
  get active(): boolean {
    return this.phase !== 'off';
  }

  /** You're one of the two fighters in a round that's on. */
  get fighting(): boolean {
    return this.phase !== 'off' && this.side !== null;
  }

  /** No shooting yet (3, 2, 1) or any more (the result is up). */
  get holdFire(): boolean {
    return this.fighting && (this.phase === 'countdown' || this.phase === 'over');
  }

  /** On your own, with the steel targets out. */
  get practice(): boolean {
    return this.phase !== 'off' && !this.net;
  }

  /** Where you come back after dying (or pressing reset): your own pod. Null when not fighting. */
  respawnPoint(): [x: number, y: number, z: number, headingDeg: number] | null {
    if (!this.fighting || this.side === null) return null;
    const s = sniperStart(this.side);
    return [s.x, s.y, s.z, s.headingDeg];
  }

  /** On your own: the steel targets and you at P1's pod. */
  startSolo(): void {
    this.stop();
    this.net = false;
    this.side = 0;
    this.hits = this.heads = this.shots = 0;
    this.targets.visible = true;
    this.phase = 'fight';
    this.place();
    this.hooks.flash('SNIPER PRACTICE  HIT THE STEEL', 3);
    this.hooks.say('Practice range. Steel targets down the deck.');
  }

  /** Host: a 1v1 between the host and the next player in the room. */
  startRoom(players: number[]): void {
    const me = this.hooks.me();
    const other = players.find((p) => p !== me);
    if (other === undefined) {
      this.startSolo();
      return;
    }
    const msg = { t: 'sb-start', a: me, b: other, n: SNIPER_FIRST_TO };
    this.hooks.send(msg);
    this.fromRoom(msg, me);
  }

  /** End the round now (from the menu). In a room, it ends for everyone. */
  endRound(): void {
    if (!this.active) return;
    if (this.net) this.hooks.send({ t: 'sb-end', w: -1 });
    this.stop();
    this.hooks.flash('ROUND ENDED', 2);
    this.hooks.finished();
  }

  /** Put everything back as it was before the round. */
  stop(): void {
    this.phase = 'off';
    this.side = null;
    this.targets.visible = false;
  }

  /** You died in the round: `head` if it was a headshot. */
  died(head: boolean): void {
    if (!this.fighting || this.phase !== 'fight' || !this.net || this.side === null) return;
    const winner = (1 - this.side) as SniperSide;
    if (this.isHost) this.scored(winner, head);
    else this.hooks.send({ t: 'sb-died', h: head ? 1 : 0 });
  }

  private get isHost(): boolean {
    return this.fighters[0] === this.hooks.me();
  }

  /** Host: a point to `side`; the round's over at the target. */
  private scored(side: SniperSide, head: boolean): void {
    const s: [number, number] = [...this.scores];
    s[side]++;
    const msg: Message = { t: 'sb-score', s, k: side, h: head ? 1 : 0 };
    this.hooks.send(msg);
    this.fromRoom(msg, this.hooks.me());
    if (s[side] >= SNIPER_FIRST_TO) {
      const end = { t: 'sb-end', w: side, s };
      this.hooks.send(end);
      this.fromRoom(end, this.hooks.me());
    }
  }

  fromRoom(msg: Message, from: number): void {
    switch (msg.t) {
      case 'sb-start': {
        const a = Number(msg.a);
        const b = Number(msg.b);
        if (!a || !b) return;
        this.stop();
        this.net = true;
        this.fighters = [a, b];
        this.scores[0] = this.scores[1] = 0;
        const me = this.hooks.me();
        this.side = me === a ? 0 : me === b ? 1 : null;
        this.phase = 'countdown';
        this.clock = 0;
        this.lastCount = 0;
        if (this.side !== null) {
          this.place();
          this.hooks.flash(`SNIPER BATTLE  YOU ARE P${this.side + 1}`, 1.2);
          this.hooks.say(`Sniper battle. First to ${SNIPER_FIRST_TO}.`);
        } else this.hooks.flash(`P${a} V P${b}  SNIPER BATTLE ON THE PLATFORM`, 3);
        break;
      }
      case 'sb-died': {
        // Host: a guest fighter died. The other fighter scores.
        if (!this.net || this.phase !== 'fight' || !this.isHost) return;
        const side = this.fighters.indexOf(from);
        if (side < 0) return;
        this.scored((1 - side) as SniperSide, msg.h === 1);
        break;
      }
      case 'sb-score': {
        if (!this.net || !Array.isArray(msg.s)) return;
        this.scores[0] = Number(msg.s[0]) || 0;
        this.scores[1] = Number(msg.s[1]) || 0;
        const k = Number(msg.k) === 1 ? 1 : 0;
        const head = msg.h === 1;
        const who = this.side === k ? 'YOU' : `P${this.fighters[k]}`;
        const line = `${head ? 'HEADSHOT  ' : ''}${who} SCORES  ${this.scoreText()}`;
        this.hooks.flash(line, 2.5);
        if (this.side === k) this.hooks.beep('gate');
        if (head && this.side === k) this.hooks.say('Headshot.');
        break;
      }
      case 'sb-end': {
        if (!this.active) return;
        const w = Number(msg.w);
        if (w !== 0 && w !== 1) {
          this.stop();
          this.hooks.flash('ROUND ENDED', 2);
          this.hooks.finished();
          return;
        }
        if (Array.isArray(msg.s)) {
          this.scores[0] = Number(msg.s[0]) || 0;
          this.scores[1] = Number(msg.s[1]) || 0;
        }
        this.phase = 'over';
        this.clock = 0;
        const won = this.side === w;
        this.result = this.side === null ? `P${this.fighters[w]} WINS  ${this.scoreText()}` : won ? `YOU WIN  ${this.scoreText()}` : `P${this.fighters[w]} WINS  ${this.scoreText()}`;
        this.hooks.flash(this.result, OVER_SEC - 1);
        this.hooks.beep(won ? 'lap' : 'error');
        this.hooks.say(this.side === null ? `Player ${this.fighters[w]} wins.` : won ? 'You win the sniper battle.' : 'You lose.');
        break;
      }
    }
  }

  /** P1 2 – 1 P2 */
  private scoreText(): string {
    return `P${this.fighters[0]} ${this.scores[0]} – ${this.scores[1]} P${this.fighters[1]}`;
  }

  private place(): void {
    const at = this.respawnPoint();
    if (at) this.hooks.placeOnFoot(...at);
  }

  update(dt: number): void {
    for (const p of this.plates) {
      if (p.swing === 0 && p.spin === 0) continue;
      // A hinged plate: kicked back, swinging and settling.
      p.spin += (-p.swing * 60 - p.spin * 3.2) * dt;
      p.swing += p.spin * dt;
      if (Math.abs(p.swing) < 0.002 && Math.abs(p.spin) < 0.02) p.swing = p.spin = 0;
      p.plate.rotation.z = p.swing;
    }
    if (this.phase === 'off') return;
    this.clock += dt;
    const room = this.hooks.players();
    if (this.net && this.phase !== 'over' && !this.fighters.every((p) => room.includes(p))) {
      {
        this.stop();
        this.hooks.flash('OPPONENT LEFT  ROUND OVER', 3);
        this.hooks.finished();
        return;
      }
    }
    if (this.phase === 'countdown') {
      const left = Math.ceil(COUNTDOWN_SEC - this.clock);
      if (left !== this.lastCount && left > 0 && left <= 3) {
        this.lastCount = left;
        this.hooks.flash(String(left), 0.9);
        this.hooks.beep('arm');
      }
      if (this.clock >= COUNTDOWN_SEC) {
        this.phase = 'fight';
        this.clock = 0;
        this.hooks.flash('GO', 1.2);
        this.hooks.beep('lap');
        if (this.side !== null) this.hooks.say('Go.');
      }
    } else if (this.phase === 'over' && this.clock >= OVER_SEC) {
      this.stop();
      this.hooks.finished();
    }
  }

  /** Top-of-screen lines for the OSD, or null when no round is on. */
  osdLine(): string | null {
    if (this.phase === 'off') return null;
    if (this.practice) {
      const pct = this.shots ? Math.round((100 * this.hits) / this.shots) : 0;
      return `SNIPER PRACTICE\nHITS ${this.hits}/${this.shots} (${pct}%)  HEADS ${this.heads}`;
    }
    if (this.phase === 'over') return `SNIPER BATTLE 1V1\n${this.result}`;
    const head = this.phase === 'countdown' ? `GET READY  ${Math.max(1, Math.ceil(COUNTDOWN_SEC - this.clock))}` : `FIRST TO ${SNIPER_FIRST_TO}`;
    const you = this.side === null ? 'WATCHING' : `YOU ARE P${this.side + 1}`;
    return `SNIPER BATTLE 1V1  ${head}\n${this.scoreText()}  ${you}`;
  }

  /** A shot fired in practice, for the hit rate. */
  fired(): void {
    if (this.practice) this.shots++;
  }

  /**
   * Practice: does a round from `from` along `dir` hit a steel target before
   * `limit` m? Rings it and returns the distance, else null.
   */
  steelAlong(from: Vector3, dir: Vector3, limit: number): number | null {
    if (!this.practice || Math.abs(dir.x) < 1e-4) return null;
    const deck = sniperDeckY();
    let best: number | null = null;
    let bestPlate: Plate | null = null;
    let head = false;
    for (const p of this.plates) {
      const x = SNIPER_ARENA.x + p.x;
      const t = (x - from.x) / dir.x;
      if (t <= 0 || t > limit || (best !== null && t > best)) continue;
      const y = from.y + dir.y * t - deck;
      const z = from.z + dir.z * t - (SNIPER_ARENA.z + p.z);
      const inTorso = Math.abs(z) <= TORSO_W / 2 && Math.abs(y - TORSO_Y) <= TORSO_H / 2;
      const inHead = Math.hypot(z, y - HEAD_Y) <= HEAD_R;
      if (!inTorso && !inHead) continue;
      best = t;
      bestPlate = p;
      head = inHead;
    }
    if (best === null || !bestPlate) return null;
    this.hits++;
    if (head) this.heads++;
    bestPlate.spin += Math.sign(dir.x) * (head ? 7 : 5);
    this.hooks.ding(new Vector3(from.x + dir.x * best, from.y + dir.y * best, from.z + dir.z * best));
    this.hooks.flash(head ? `HEADSHOT  ${Math.round(best)} M` : `HIT  ${Math.round(best)} M`, 1.2);
    return best;
  }

  /** The steel targets: plates on posts, hinged at the top so a hit swings them. */
  private buildPlates(): void {
    const steel = new MeshLambertMaterial({ color: 0xd9d9d4 });
    const orange = new MeshLambertMaterial({ color: 0xff6a1a });
    const post = new MeshLambertMaterial({ color: 0x2b2f33 });
    const deck = sniperDeckY();
    for (const [x, z] of PLATES) {
      const group = new Group();
      group.position.set(SNIPER_ARENA.x + x, deck, SNIPER_ARENA.z + z);
      // Base and an arm reaching over the plate, which hangs from it.
      const base = new Mesh(new BoxGeometry(0.6, 0.08, 0.7), post);
      base.position.y = 0.04;
      const upright = new Mesh(new BoxGeometry(0.06, HEAD_Y + 0.3, 0.06), post);
      upright.position.set(0.12, (HEAD_Y + 0.3) / 2, -0.32);
      const arm = new Mesh(new BoxGeometry(0.06, 0.06, 0.4), post);
      arm.position.set(0.12, HEAD_Y + 0.3, -0.14);
      group.add(base, upright, arm);
      const plate = new Group();
      plate.position.set(0, HEAD_Y + 0.27, 0);
      const torso = new Mesh(new BoxGeometry(0.03, TORSO_H, TORSO_W), steel);
      torso.position.y = TORSO_Y - plate.position.y;
      const head = new Mesh(new CylinderGeometry(HEAD_R, HEAD_R, 0.03, 20), orange);
      head.rotation.z = Math.PI / 2;
      head.position.y = HEAD_Y - plate.position.y;
      const neck = new Mesh(new BoxGeometry(0.03, 0.12, 0.1), steel);
      neck.position.y = TORSO_Y + TORSO_H / 2 + 0.04 - plate.position.y;
      const chain = new Mesh(new BoxGeometry(0.02, plate.position.y - HEAD_Y - HEAD_R, 0.02), post);
      chain.position.y = -(plate.position.y - HEAD_Y - HEAD_R) / 2;
      plate.add(torso, head, neck, chain);
      group.add(plate);
      this.targets.add(group);
      this.plates.push({ x, z, swing: 0, spin: 0, group, plate });
    }
  }
}
