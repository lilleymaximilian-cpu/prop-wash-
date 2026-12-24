import { Vector3, type Object3D, type Scene } from 'three';
import type { Doors } from '../world/doors';
import { BANK } from '../world/layout';
import { footHeight } from '../world/roads';
import { terrainHeight } from '../world/terrain';
import { BANK_BASEMENT, BANK_CARDS, BANK_FLOOR, BANK_SPOTS, bankPoint, inBank, type BankProps } from '../world/structures/bank';
import type { Person } from '../strike/person';
import type { StrikeWorld } from '../strike/strikeWorld';
import type { Police } from '../police/police';
import type { UnitKind } from '../police/officer';
import { BANK_WAYS_IN, type BankNav } from './bankNav';
import { HEIST, type HeistDifficulty, type LootKind } from './config';
import { glint, Quiet, type Notice, type Prowler } from './quiet';

/*
 * Robbing Vale & Thorne, one of two ways, and the first can turn into the
 * second at any moment. Quiet (see quiet.ts): in as a customer, by the back
 * door or over the roof, find the manager's keycard, get past the guards and
 * the cameras, crack the vault's keypad, and walk out. Loud: get a gun out,
 * keep the staff off the alarm, drill the vault and fight your way out. Then
 * lose the police and get the bag to the drop-off.
 *
 * All the numbers are in config.ts. Everything that matters (the alarm, the
 * drill, what's been taken, the waves, the payout) is decided here, in one
 * place, by whoever's running the world.
 */

export type HeistPhase =
  | 'off'
  /** Picked from the menu, about to begin. */
  | 'ready'
  /** Nobody knows yet. */
  | 'quiet'
  /** Guns out in the bank. */
  | 'inside'
  /** Out with a bag: lose them, then the drop-off. */
  | 'away';

interface Lot {
  kind: LootKind;
  value: number;
  kg: number;
  /** Where to stand for it, and where it is. */
  at: Vector3;
  show: Object3D;
  /** Shown once it's been emptied (a deposit box left hanging open). */
  after: Object3D | null;
  gone: boolean;
}

/** One of the bank's people while it's being robbed. */
interface Face {
  p: Person;
  home: { x: number; y: number; z: number; heading: number };
  /** Seconds they're still too scared to move, and seconds they've been plucking up the courage. */
  fear: number;
  nerve: number;
  /** Behind the counter, or anyone else who can get at the button. */
  staff: boolean;
  /** Running out: the way, and then down the street. */
  way: Vector3[] | null;
  gone: boolean;
  dead: boolean;
}

export interface HeistResult {
  won: boolean;
  why: string;
  difficulty: string;
  loot: number;
  lots: number;
  fast: number;
  unharmed: number;
  /** For never being noticed. */
  unseen: number;
  fines: number;
  pay: number;
  seconds: number;
}

export interface HeistHooks {
  scene: Scene;
  strike: StrikeWorld;
  police: Police;
  doors: Doors;
  nav: BankNav;
  props: BankProps;
  /** Your number in the room, and whether anyone else is in it. */
  me: () => number;
  inRoom: () => boolean;
  /** Where you are, which way you look, and what you're up to. */
  you: () => { at: Vector3; look: Vector3; eye: Vector3; walking: boolean; alive: boolean; aiming: boolean; crouched: boolean; speed: number; running: boolean };
  sight: (from: Vector3, dir: Vector3, max: number) => number | null;
  moveDoor: (i: number, open: boolean) => void;
  flash: (text: string, seconds?: number) => void;
  sound: (what: 'bag' | 'jam' | 'open' | 'wave' | 'alarm' | 'win' | 'lose' | 'click' | 'miss') => void;
  /** A guard shouting at `at`. */
  shout: (at: Vector3) => void;
  /** How much the bag slows you (1 = not at all). */
  load: (k: number) => void;
  goTo: (at: { x: number; z: number } | null) => void;
  results: (r: HeistResult) => void;
}

const eye = new Vector3();
const to = new Vector3();
const at = new Vector3();
const DEG = Math.PI / 180;
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const place = (x: number, y: number, z: number): Vector3 => {
  const p = bankPoint(x, z);
  return new Vector3(p.x, terrainHeight(BANK.x, BANK.z) + y, p.z);
};
export const money = (n: number): string => `£${Math.round(n).toLocaleString()}`;

/** How far (degrees) someone would have to turn to face that. */
const facing = (p: Person, q: Vector3): number => Math.abs(((((Math.atan2(q.x - p.at.x, -(q.z - p.at.z)) / DEG - p.facing + 180) % 360) + 360) % 360) - 180);

/** Where a bag can be handed over: all a drive away. */
const DROPS = [
  { name: 'THE FAR EAST ROAD', x: 230, z: -10 },
  { name: 'THE SOUTH ROAD', x: 40, z: 210 },
  { name: 'THE WEST HILL ROAD', x: -180, z: 140 },
] as const;

/** Cracking the keypad: a needle going round, a stretch of green to stop it in, one digit each time. */
export interface Hack {
  code: number[];
  done: number;
  /** Degrees, clockwise from the top. */
  needle: number;
  dir: number;
  speed: number;
  green: number;
  slips: number;
}

/** What's on the readout. */
export interface HeistBoard {
  goal: string;
  clock: string;
  note: string;
  /** Under the goal: a hint, or what you've spotted. */
  tip: string;
  hot: boolean;
  drill: number | null;
  jammed: boolean;
  kg: number;
  value: number;
}

export class Heist {
  phase: HeistPhase = 'off';
  difficulty: HeistDifficulty = 'normal';
  /** The alarm's gone off, and how long ago (s). */
  alarmed = false;
  private alarmFor = 0;
  private seconds = 0;
  /** Seconds until the next push into the bank (or that this one's been going on). */
  private waveIn = 0;
  private pushing = 0;
  private waveNo = 0;
  /** The drill: how far through (s), and at which points it'll jam. */
  drill: { t: number; jams: number[]; jammed: boolean; done: boolean } | null = null;
  private lots: Lot[] = [];
  bag: { kg: number; value: number; lots: number } = { kg: 0, value: 0, lots: 0 };
  private faces: Face[] = [];
  private readonly staffed: Person[];
  /** Civilians killed since it started. */
  harmed = 0;
  /** Holding the button on something: what, and for how long. */
  private holding: { what: string; t: number; need: number } | null = null;
  private pointing = 0;
  private drop: (typeof DROPS)[number] | null = null;
  private readonly dropAt = new Vector3();
  /** Seconds till it's worth robbing again. */
  cooldown = 0;
  private dirty = false;
  private told = 0;
  private readonly vault: number;
  /** The doors that are kept locked while they think all's well. */
  private readonly outer: number[];
  readonly quiet: Quiet;
  /** Never been noticed, so far. */
  clean = false;
  /** Seconds till somebody opens the vault, once you're out clean. */
  private foundIn = 0;
  /** Where the keycard is: one of BANK_CARDS, on the manager, or in your pocket. */
  private card: number | 'manager' | 'yours' = 'yours';
  private cardSeen = false;
  hack: Hack | null = null;
  /** The keypad did it, or it's locked itself up for good. */
  private cracked = false;
  private padDead = false;
  private wasUsing = false;
  private time = 0;

  constructor(private readonly h: HeistHooks) {
    this.quiet = new Quiet({ scene: h.scene, doors: h.doors, nav: h.nav, props: h.props, sight: h.sight, moveDoor: h.moveDoor, shout: h.shout, flash: h.flash });
    this.outer = [h.doors.named('BACK DOOR'), h.doors.named('ROOF DOOR')];
    this.vault = h.doors.named('VAULT DOOR');
    h.doors.lock(this.vault, true);
    this.staffed = h.strike.people.filter((p) => {
      const post = p.post;
      if (post.kind === 'patrol') return post.y !== undefined && inBank(post.a[0], post.a[1], 1);
      return post.kind === 'guard' && post.y !== undefined && inBank(post.x, post.z, 0);
    });
    h.props.drop.visible = false;
    this.clearProps();
  }

  get active(): boolean {
    return this.phase === 'quiet' || this.phase === 'inside' || this.phase === 'away';
  }

  get rules(): (typeof HEIST.difficulty)[HeistDifficulty] {
    return HEIST.difficulty[this.difficulty];
  }

  /** One line for the menu. */
  get status(): string {
    if (this.active) return 'On now';
    if (this.cooldown > 0) return `Cleaned out. Open again in ${clock(this.cooldown)}`;
    return this.h.inRoom() ? 'On your own only, for now' : 'Open for business';
  }

  /** From the menu: off you go. False if it can't be done now. */
  prepare(d: HeistDifficulty): boolean {
    if (this.active) this.stop();
    if (this.refuse()) return false;
    if (this.dirty) this.reopen();
    this.difficulty = d;
    this.phase = 'ready';
    return true;
  }

  private refuse(): boolean {
    if (this.h.inRoom()) this.h.flash('THE BANK JOB IS ONE PLAYER ONLY FOR NOW', 3);
    else if (this.cooldown > 0) this.h.flash(`THE BANK’S BEEN CLEANED OUT\nOPEN AGAIN IN ${clock(this.cooldown)}`, 3);
    else return false;
    return true;
  }

  // ------------------------------------------------------------ starting and stopping

  /** The bank as it is tonight: the takings, the keycard, and who's in. */
  private begin(): void {
    this.alarmed = false;
    this.alarmFor = this.seconds = this.pushing = this.waveNo = this.harmed = this.told = 0;
    this.waveIn = this.rules.policeSec;
    this.drill = this.hack = null;
    this.cracked = this.padDead = false;
    this.bag = { kg: 0, value: 0, lots: 0 };
    this.holding = null;
    this.drop = null;
    this.h.load(1);
    this.dirty = true;
    this.stockUp();
    this.hideCard();
    this.faces = [];
    for (const p of this.staffed) {
      const post = p.post;
      p.held = true;
      if (post.kind !== 'guard' || post.wear === 'security') continue;
      this.faces.push({
        p,
        home: { x: post.x, y: post.y ?? 0, z: post.z, heading: post.heading },
        fear: 0,
        nerve: 0,
        staff: post.wear === 'teller' || post.wear === 'manager',
        way: null,
        gone: false,
        dead: !p.alive,
      });
    }
  }

  /** From across the road: nobody has any idea. */
  private sneak(): void {
    this.phase = 'quiet';
    this.begin();
    this.clean = true;
    // Whatever goes on in there, nobody outside hears of it till the alarm goes.
    this.h.police.deaf = true;
    this.quiet.begin(this.staffed, this.rules);
    for (const i of this.outer) {
      this.h.moveDoor(i, false);
      this.h.doors.lock(i, true);
    }
  }

  /** Guns out, or they've caught you at it. With `why`, the alarm's going too. */
  private goLoud(why = ''): void {
    if (this.phase !== 'quiet') this.begin();
    this.phase = 'inside';
    this.clean = false;
    this.told = 0;
    this.quiet.end();
    this.unlock();
    const me = this.h.me();
    const { police } = this.h;
    police.deaf = police.robbing = true;
    police.capStars(me, HEIST.police.alarmStars);
    let guards = 0;
    for (const p of this.staffed) {
      const post = p.post;
      if (post.kind === 'guard' || post.kind === 'patrol') if (post.wear === 'security') {
        // Their guards are the real thing now: gun out, and in your way.
        const was = p.alive;
        const where = p.at.clone();
        const facing = p.facing;
        p.stow();
        if (was && guards++ < this.rules.guards) police.guard(where.x, where.y, where.z, facing, me);
      }
    }
    for (const f of this.faces) {
      f.fear = 2.5 + Math.random() * 3;
      if (f.p.alive) f.p.handsUp = 1 + Math.random() * 1.5;
    }
    if (why) this.alarm(why);
    else this.h.flash('THIS IS A ROBBERY\nKEEP THEM COVERED AND GET TO THE VAULT', 4);
  }

  private unlock(): void {
    for (const i of this.outer) this.h.doors.lock(i, false);
  }

  /** Leave the keycard somewhere. */
  private hideCard(): void {
    const n = Math.floor(Math.random() * (BANK_CARDS.length + 1));
    this.card = n < BANK_CARDS.length ? n : 'manager';
    this.cardSeen = false;
    const { card } = this.h.props;
    const c = BANK_CARDS[n];
    card.visible = !!c;
    if (!c) return;
    card.position.copy(place(...c.at));
    // Lying flat, or hung on a hook facing into the room.
    card.rotation.set(0, 0.5, c.hung ? Math.PI / 2 : 0);
    if (c.hung) card.rotation.set(0, 0, Math.PI / 2);
  }

  /** What's in the vault tonight. */
  private stockUp(): void {
    this.clearProps();
    const { props } = this.h;
    const add = (kind: LootKind, show: Object3D, stand: Vector3, after: Object3D | null = null) => {
      const l = HEIST.loot[kind];
      this.lots.push({ kind, value: Math.round(rand(l.value[0], l.value[1]) / 100) * 100, kg: l.kg, at: stand, show, after, gone: false });
    };
    this.lots = [];
    for (const c of props.counted) add('counted', c.show, place(...c.at));
    for (const c of props.cash) add('cash', c.show, place(...c.at));
    for (const c of props.gold) add('gold', c.show, place(...c.at));
    // Eight of the big boxes have something in them worth the trouble.
    const boxes = [...props.boxes].sort(() => Math.random() - 0.5).slice(0, 8);
    for (const c of boxes) {
      c.show.visible = true;
      add('box', c.show, place(...c.at), c.after);
    }
  }

  private clearProps(): void {
    const { props } = this.h;
    for (const c of [...props.counted, ...props.cash, ...props.gold]) c.show.visible = true;
    for (const c of props.boxes) c.show.visible = c.after.visible = false;
    props.card.visible = false;
    props.drill.visible = props.drillJam.visible = props.drillRun.visible = false;
  }

  /** Called off (another mode, or the menu): nothing won, nothing lost. */
  stop(): void {
    if (this.phase === 'off') return;
    const was = this.active;
    this.phase = 'off';
    this.h.goTo(null);
    this.h.load(1);
    this.h.props.drop.visible = false;
    this.holding = this.hack = null;
    this.unlock();
    const { police } = this.h;
    police.deaf = police.robbing = false;
    police.siege = null;
    police.capStars(this.h.me(), 5);
    if (was) {
      police.standDown();
      police.guardsStay();
    }
  }

  private end(won: boolean, why: string): void {
    const loot = won ? this.bag.value : 0;
    const p = HEIST.pay;
    const fast = won && this.seconds < p.fastSec ? Math.round(loot * p.fast * (1 - (this.seconds / p.fastSec) * 0.5)) : 0;
    const unharmed = won && !this.harmed ? Math.round(loot * p.unharmed) : 0;
    const unseen = won && this.clean ? Math.round(loot * p.unseen) : 0;
    const fines = won ? Math.min(loot, this.harmed * p.fine) : 0;
    const pay = Math.max(0, Math.round(((loot + fast + unharmed + unseen - fines) * this.rules.pay) / 50) * 50);
    const r: HeistResult = { won, why, difficulty: this.rules.label, loot, lots: won ? this.bag.lots : 0, fast, unharmed, unseen, fines, pay, seconds: this.seconds };
    this.cooldown = (won ? HEIST.cooldownMin : HEIST.failedMin) * 60;
    this.stop();
    this.h.sound(won ? 'win' : 'lose');
    this.h.results(r);
  }

  /** Killed or arrested: that's that. */
  caught(why: string): void {
    if (this.active) this.end(false, why);
    else if (this.phase === 'ready') this.stop();
  }

  /** Everyone back to work, the money back, the vault shut. */
  private reopen(): void {
    this.dirty = false;
    this.lots = [];
    this.clearProps();
    this.quiet.end();
    this.quiet.calm();
    if (this.vault >= 0) {
      this.h.moveDoor(this.vault, false);
      this.h.doors.lock(this.vault, true);
    }
    for (const f of this.faces) f.p.stage(f.home.x, f.home.y, f.home.z, f.home.heading, 0);
    for (const p of this.staffed) {
      p.held = p.cower = p.panicking = false;
      p.handsUp = 0;
      p.revive();
    }
    this.faces = [];
  }

  // ------------------------------------------------------------ what sets it off

  /** A shot was fired there (yours, or theirs); `quiet`: through a suppressor. */
  noise(from: Vector3, quiet: boolean): void {
    if (!inBank(from.x, from.z, this.phase === 'quiet' ? 3 : 1)) return;
    if (this.phase === 'quiet') {
      if (quiet) this.quiet.hear(from, HEIST.quiet.hear.shot);
      else this.goLoud('SHOTS FIRED: THE ALARM’S GONE OFF');
      return;
    }
    if (!this.active) {
      const you = this.h.you();
      if (from.distanceTo(you.at) > 4 || !you.walking || !you.alive) return;
      if (this.h.inRoom() || this.cooldown > 0) return;
      this.goLoud();
    }
    if (this.phase !== 'inside') return;
    for (const f of this.faces) if (Math.abs(f.p.at.y - from.y) < 3 && f.p.at.distanceTo(from) < 20) f.fear = Math.max(f.fear, quiet ? 4 : HEIST.crowd.fearSec);
    if (!quiet) this.alarm('SHOTS FIRED: THE ALARM’S GONE OFF');
  }

  /** Your round, on its way: it might have a camera in its path. Returns where, if so. */
  shot(from: Vector3, dir: Vector3, reach: number): Vector3 | null {
    return this.phase === 'off' ? null : this.quiet.shot(from, dir, reach);
  }

  /** Glass broken there. */
  broke(p: Vector3): void {
    if (this.phase === 'quiet' && inBank(p.x, p.z, 1)) this.quiet.broke(p);
  }

  private alarm(why: string): void {
    if (this.alarmed || this.phase !== 'inside') return;
    this.alarmed = true;
    this.alarmFor = 0;
    const { police } = this.h;
    police.deaf = false;
    police.siege = { crew: () => [this.h.me()], cordon: HEIST.police.cordon };
    police.setStars(this.h.me(), HEIST.police.alarmStars);
    this.h.sound('alarm');
    this.h.flash(`${why}\nPOLICE IN ${Math.round(this.waveIn)} SECONDS`, 4);
  }

  // ------------------------------------------------------------ every frame

  /** `using`: the use button's held down. */
  update(dt: number, using: boolean): void {
    if (dt <= 0) return;
    const you = this.h.you();
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    const far = Math.hypot(you.at.x - BANK.x, you.at.z - BANK.z);
    if (this.dirty && !this.active && this.cooldown <= 0 && far > 45) this.reopen();
    if (far < 90 || this.phase !== 'off') this.h.nav.update();
    const press = using && !this.wasUsing;
    this.wasUsing = using;
    glint(this.h.props.card, (this.time += dt));
    // (Out clean, or called off: they carry on none the wiser.)
    if (this.faces.length && this.phase !== 'quiet' && !this.clean) this.crowd(dt, you);
    if (this.quiet.on && this.phase !== 'quiet') this.quiet.update(dt, null);
    if (!this.active) {
      this.point(dt, you);
      if (this.phase === 'ready') {
        if (this.h.inRoom()) this.stop();
        else if (this.h.nav.ready) this.sneak();
      }
      return;
    }
    if (this.h.inRoom()) {
      this.stop();
      return;
    }
    if (!you.alive) {
      this.end(false, 'YOU WERE KILLED');
      return;
    }
    this.seconds += dt;
    if (this.phase === 'quiet' && !this.unnoticed(dt, you)) return;
    this.runDrill(dt, you.at);
    this.crack(dt, press, you.at);
    this.hold(dt, using, you);
    if (this.phase === 'inside') this.siege(dt, you);
    else if (this.phase === 'quiet') this.slip(you);
    else this.getaway(dt, you);
  }

  /** What anyone looking would make of you. */
  private prowler(you: ReturnType<HeistHooks['you']>): Prowler {
    return { ...you, aiming: you.aiming && you.walking, busy: !!this.hack || (!!this.holding && this.holding.what !== 'card') };
  }

  /** In a car, or a customer with the gun out of sight: true while your hands should look empty. */
  get concealed(): boolean {
    if (this.phase !== 'quiet') return false;
    const you = this.h.you();
    return !you.aiming && inBank(you.at.x, you.at.z, 14) && this.quiet.allowed(this.prowler(you));
  }

  /** Still quiet? False when it's just stopped being. */
  private unnoticed(dt: number, you: ReturnType<HeistHooks['you']>): boolean {
    for (const f of this.faces) {
      if (f.dead || f.p.alive) continue;
      f.dead = true;
      this.harmed++;
      if (!f.staff) this.quiet.hurt(f.p.at);
    }
    // Somebody it happened in front of.
    const why = this.quiet.update(dt, this.prowler(you));
    if (why || this.quiet.heldUp) {
      this.goLoud(why ?? '');
      return false;
    }
    this.point(dt, you);
    // The keycard, when you clap eyes on it.
    if (typeof this.card === 'number' && !this.cardSeen) {
      const { card } = this.h.props;
      to.copy(card.position).setY(card.position.y + 0.12).sub(you.eye);
      const d = to.length();
      if (d < 9 && to.dot(you.look) / d > 0.9 && this.h.sight(you.eye, to.divideScalar(d), Math.max(0, d - 0.3)) === null) {
        this.cardSeen = true;
        this.h.flash('THE KEYCARD\n' + BANK_CARDS[this.card]!.name.toUpperCase(), 2.5);
      }
    }
    return this.phase === 'quiet';
  }

  /** Quiet: out with something in the bag, or given up on it. */
  private slip(you: ReturnType<HeistHooks['you']>): void {
    if (inBank(you.at.x, you.at.z, 3)) return;
    if (this.bag.lots) this.leave();
    else if (Math.hypot(you.at.x - BANK.x, you.at.z - BANK.z) > 120) {
      this.h.flash('JOB’S OFF', 2.5);
      this.stop();
    }
  }

  /** The needle on the keypad. `press`: the button's just gone down. */
  private crack(dt: number, press: boolean, me: Vector3): void {
    const k = this.hack;
    if (!k) return;
    const c = HEIST.quiet.hack;
    if (me.distanceTo(place(...BANK_SPOTS.keypad)) > 1.6) {
      this.hack = null;
      this.h.flash('YOU LEFT THE KEYPAD', 1.5);
      return;
    }
    k.needle = (k.needle + k.dir * k.speed * dt + 720) % 360;
    if (!press) return;
    // (A few degrees' grace either side: a press takes a moment to arrive.)
    const off = Math.abs(((k.needle - k.green + 540) % 360) - 180);
    if (off <= c.green / 2 + 6) {
      k.done++;
      this.h.sound('click');
      if (k.done >= k.code.length) {
        this.hack = null;
        this.cracked = true;
        this.openVault(me);
        if (this.phase === 'quiet') this.quiet.hear(place(...BANK_SPOTS.keypad), HEIST.quiet.hear.vault);
        return;
      }
      k.dir = -k.dir;
      k.speed *= c.quicker;
      k.green = (k.green + 100 + Math.random() * 160) % 360;
      return;
    }
    this.h.sound('miss');
    k.done = Math.max(0, k.done - 1);
    if (this.phase === 'quiet') this.quiet.hear(place(...BANK_SPOTS.keypad), HEIST.quiet.hear.keypad);
    if (++k.slips < c.slips) return;
    this.hack = null;
    this.padDead = true;
    if (this.phase === 'quiet') this.goLoud('THE KEYPAD’S LOCKED UP AND CALLED IT IN');
    else {
      this.h.flash('THE KEYPAD’S LOCKED UP\nIT’LL HAVE TO BE THE DRILL', 3);
      this.alarm('THE KEYPAD’S CALLED IT IN');
    }
  }

  private get opened(): boolean {
    return this.cracked || !!this.drill?.done;
  }

  private openVault(me: Vector3): void {
    const { props } = this.h;
    props.drill.visible = props.drillJam.visible = props.drillRun.visible = false;
    this.h.doors.lock(this.vault, false);
    this.h.moveDoor(this.vault, true);
    this.h.sound('open');
    if (me.distanceTo(place(-2, BANK_BASEMENT, 1)) < 60) this.h.flash('THE VAULT’S OPEN\nFILL YOUR BAG', 3.5);
  }

  /** A gun held on somebody in the bank: that's how it starts. */
  private point(dt: number, you: ReturnType<HeistHooks['you']>): void {
    if (!you.walking || !you.alive || !you.aiming || !inBank(you.at.x, you.at.z)) {
      this.pointing = 0;
      return;
    }
    const hush = this.phase === 'quiet';
    // Quiet, a gun at a guard's back is your business: it's when the staff see it that it's a hold-up.
    const on = hush
      ? this.faces.some((f) => f.p.alive && this.covered(f.p, you, 0.965, 14) && facing(f.p, you.at) < 100)
      : this.staffed.some((p) => p.alive && !p.held && this.covered(p, you, 0.965, 14));
    this.pointing = on ? this.pointing + dt : Math.max(0, this.pointing - dt);
    if (this.pointing < HEIST.drawSec) return;
    this.pointing = 0;
    if (!hush && (this.h.inRoom() || this.cooldown > 0)) {
      this.pointing = -4; // don't go on about it
      this.refuse();
    } else this.goLoud();
  }

  /** Is that person in front of your gun, with nothing between? */
  private covered(p: Person, you: ReturnType<HeistHooks['you']>, dot: number, reach: number): boolean {
    p.chest(to);
    if (Math.abs(p.at.y - you.at.y) > 2) return false;
    to.sub(you.eye);
    const d = to.length();
    if (d > reach || to.dot(you.look) / d < dot) return false;
    const hit = this.h.sight(you.eye, to.divideScalar(d), d - 0.4);
    return hit === null;
  }

  private crowd(dt: number, you: ReturnType<HeistHooks['you']>): void {
    const c = HEIST.crowd;
    for (const f of this.faces) {
      const p = f.p;
      if (f.dead || f.gone) continue;
      if (!p.alive) {
        f.dead = true;
        p.cower = false;
        if (this.active) this.harmed++;
        continue;
      }
      if (f.way) {
        this.run(f, dt);
        continue;
      }
      if (!this.active) {
        // It's over: up they get, slowly.
        if ((f.fear -= dt) < 0) {
          p.cower = false;
          p.handsUp = 0;
        }
        continue;
      }
      if (you.aiming && this.covered(p, you, 0.8, c.reach)) f.fear = Math.max(f.fear, c.fearSec * (0.8 + Math.random() * 0.4));
      if (f.fear > 0) {
        f.fear -= dt;
        f.nerve = 0;
        // Hands up behind the counter; down on the floor in front of it.
        if (f.staff && !p.cower) p.handsUp = Math.max(p.handsUp, 0.4);
        else if (p.handsUp <= 0) p.cower = true;
        continue;
      }
      f.nerve += dt;
      if (f.staff) {
        p.cower = false;
        if (f.nerve > c.nerveSec && !this.alarmed) this.alarm('A TELLER’S HIT THE ALARM');
      } else if (f.nerve > 0.8 && this.h.nav.ready) {
        f.nerve = 0;
        // Out of the front, if they dare.
        if (Math.random() > c.runOdds) {
          f.fear = 3 + Math.random() * 4;
          continue;
        }
        const out = BANK_WAYS_IN.front;
        f.way = this.h.nav.route(p.at, to.set(out.x, footHeight(out.x, out.z), out.z));
        if (!f.way) {
          f.fear = 6;
          continue;
        }
        const along = f.home.x > BANK.x ? 1 : -1;
        f.way.push(at.set(out.x + along * 55, 0, out.z).clone());
        p.cower = false;
        p.handsUp = 0;
        p.panicking = true;
      }
    }
  }

  private run(f: Face, dt: number): void {
    const p = f.p;
    const way = f.way!;
    while (way.length && Math.hypot(way[0]!.x - p.at.x, way[0]!.z - p.at.z) < 0.25) way.shift();
    const next = way[0];
    if (!next) {
      p.panicking = false;
      p.stage(p.at.x, p.at.y, p.at.z, p.facing, 0);
      p.stow();
      f.gone = true;
      f.way = null;
      // Out in the street and on the phone.
      if (this.active && !this.alarmed) this.alarm('SOMEONE GOT OUT AND CALLED THE POLICE');
      return;
    }
    const dx = next.x - p.at.x;
    const dz = next.z - p.at.z;
    const gap = Math.hypot(dx, dz);
    const step = Math.min(gap, 4.4 * dt);
    const x = p.at.x + (dx / gap) * step;
    const z = p.at.z + (dz / gap) * step;
    const y = inBank(x, z, 4) ? p.at.y + (next.y ? ((next.y - p.at.y) * step) / gap : 0) : footHeight(x, z);
    this.h.police.openAt(p.at);
    p.stage(x, y, z, Math.atan2(dx, -dz) / DEG, step);
  }

  private runDrill(dt: number, me: Vector3): void {
    const d = this.drill;
    const { props } = this.h;
    if (!d || d.done || this.cracked) return;
    const total = this.rules.drillSec;
    if (!d.jammed) {
      d.t += dt;
      if (d.jams.length && d.t > d.jams[0]! * total) {
        d.jams.shift();
        d.jammed = true;
        this.h.sound('jam');
        this.h.flash('THE DRILL’S JAMMED', 2.5);
      }
    }
    props.drillJam.visible = d.jammed;
    props.drillRun.visible = !d.jammed;
    if (d.t < total) return;
    d.done = true;
    this.openVault(me);
  }

  /** What the use button would do here: a line for the prompt, or ''. */
  get prompt(): string {
    const w = this.reach();
    return w ? `D-PAD ↑ / F: ${w.text}` : '';
  }
  /** Is the button spoken for? */
  get canUse(): boolean {
    return !!this.reach();
  }
  /** How far through holding it (0–1), or null. */
  get held(): number | null {
    return this.holding ? Math.min(1, this.holding.t / this.holding.need) : null;
  }

  private reach(): { what: string; text: string; need: number; lot?: Lot } | null {
    if (!this.active) return null;
    const you = this.h.you();
    if (!you.walking || !you.alive) return null;
    const near = (p: Vector3, r: number) => Math.abs(p.y - you.at.y) < 1.4 && Math.hypot(p.x - you.at.x, p.z - you.at.z) < r;
    const d = this.drill;
    const no = Infinity;
    if (this.hack) return { what: 'hack', text: 'STOP IT IN THE GREEN', need: no };
    if (!this.opened && !this.padDead && !d && near(place(...BANK_SPOTS.keypad), 0.95))
      return this.card === 'yours' ? { what: 'swipe', text: 'HOLD TO USE THE KEYCARD', need: HEIST.quiet.swipeSec } : { what: 'none', text: 'THE KEYPAD WANTS THE MANAGER’S KEYCARD', need: no };
    const w = this.phase === 'quiet' ? this.sly(you.at, near) : null;
    if (w) return w;
    if (typeof this.card === 'number' && !d && near(place(...BANK_CARDS[this.card]!.stand), 1.25)) return { what: 'card', text: 'HOLD TO TAKE THE KEYCARD', need: HEIST.quiet.takeSec };
    if (!this.opened && near(place(...BANK_SPOTS.drill), 1.7)) {
      if (!d) return { what: 'drill', text: this.phase === 'quiet' ? 'HOLD TO SET UP THE DRILL (LOUD)' : 'HOLD TO SET UP THE DRILL', need: HEIST.drill.setupSec };
      if (d.jammed) return { what: 'unjam', text: 'HOLD TO RESTART THE DRILL', need: HEIST.drill.unjamSec };
      return null;
    }
    let best: Lot | null = null;
    let bestD = 1.35;
    for (const l of this.lots) {
      if (l.gone || Math.abs(l.at.y - you.at.y) > 1.4) continue;
      if (l.kind !== 'counted' && !this.opened) continue;
      const gap = Math.hypot(l.at.x - you.at.x, l.at.z - you.at.z);
      if (gap < bestD) {
        bestD = gap;
        best = l;
      }
    }
    if (!best) return null;
    const l = HEIST.loot[best.kind];
    if (this.bag.kg + best.kg > HEIST.bag.max) return { what: 'full', text: `NO ROOM FOR THE ${l.label}`, need: Infinity };
    return { what: `lot${this.lots.indexOf(best)}`, text: `HOLD TO ${best.kind === 'box' ? 'FORCE THE BOX' : `BAG THE ${l.label}`}  ${best.kg} KG`, need: l.sec, lot: best };
  }

  /** What there is to do while nobody's looking: locks, the camera desk, the manager's belt. */
  private sly(me: Vector3, near: (p: Vector3, r: number) => boolean): { what: string; text: string; need: number } | null {
    const c = HEIST.quiet;
    for (const i of this.outer) {
      const at = this.h.doors.centre(i);
      if (this.h.doors.isLocked(i) && Math.abs(at.y - me.y - 1.1) < 1.3 && this.h.doors.gap(i, me) < 1.1) return { what: `pick${i}`, text: 'HOLD TO PICK THE LOCK', need: c.pickSec };
    }
    if (!this.quiet.camerasOff && near(place(...BANK_SPOTS.console), 1.1)) return { what: 'switch', text: 'HOLD TO SWITCH THE CAMERAS OFF', need: c.switchSec };
    if (this.card === 'manager') {
      const m = this.faces.find((f) => f.p.post.kind === 'guard' && f.p.post.wear === 'manager');
      if (m && near(m.p.at, 1.35)) return { what: 'card', text: m.p.alive ? 'HOLD TO LIFT HIS KEYCARD' : 'HOLD TO TAKE HIS KEYCARD', need: c.liftSec };
    }
    return null;
  }

  private hold(dt: number, using: boolean, you: ReturnType<HeistHooks['you']>): void {
    const w = using ? this.reach() : null;
    if (!w || w.need === Infinity || you.aiming) {
      this.holding = null;
      return;
    }
    if (this.holding?.what !== w.what) this.holding = { what: w.what, t: 0, need: w.need };
    this.holding.t += dt;
    if (this.holding.t < w.need) return;
    this.holding = null;
    const total = this.rules.drillSec;
    if (w.what === 'card') {
      this.card = 'yours';
      this.h.props.card.visible = false;
      this.h.sound('bag');
      this.h.flash('YOU’VE GOT THE KEYCARD\nNOW THE KEYPAD BY THE VAULT', 3);
    } else if (w.what === 'switch') {
      this.quiet.camerasOff = true;
      this.h.sound('click');
      this.h.flash('CAMERAS OFF', 2);
    } else if (w.what.startsWith('pick')) {
      const i = Number(w.what.slice(4));
      this.h.doors.lock(i, false);
      this.h.moveDoor(i, true);
      this.h.sound('click');
    } else if (w.what === 'swipe') {
      const c = HEIST.quiet.hack;
      this.hack = { code: Array.from({ length: this.rules.digits }, () => Math.floor(Math.random() * 10)), done: 0, needle: 0, dir: 1, speed: c.speed * this.rules.sharp, green: rand(120, 260), slips: 0 };
      this.h.sound('click');
    } else if (w.what === 'drill') {
      if (this.phase === 'quiet') this.goLoud();
      const { clear } = HEIST.drill;
      const n = this.rules.jams;
      // One somewhere in each stretch of the job.
      const jams = Array.from({ length: n }, (_, i) => clear + ((i + rand(0.2, 0.9)) / n) * (1 - 2 * clear));
      this.drill = { t: 0, jams, jammed: false, done: false };
      this.h.props.drill.visible = true;
      this.h.flash(`DRILLING: ABOUT ${Math.round(total)} SECONDS\nIT’LL JAM. BE HERE WHEN IT DOES`, 3.5);
      // It makes a racket: nobody sleeps through that.
      if (!this.alarmed) this.alarm('THE DRILL’S SET OFF THE ALARM');
    } else if (w.what === 'unjam') {
      this.drill!.jammed = false;
      this.h.sound('bag');
    } else if (w.lot) {
      const l = w.lot;
      l.gone = true;
      l.show.visible = false;
      if (l.after) l.after.visible = true;
      this.bag.kg += l.kg;
      this.bag.value += l.value;
      this.bag.lots++;
      this.h.load(1 - (1 - HEIST.bag.slowest) * (this.bag.kg / HEIST.bag.max));
      this.h.sound('bag');
      this.h.flash(`+${money(l.value)}  ${HEIST.loot[l.kind].label}`, 1.4);
    }
  }

  private siege(dt: number, you: ReturnType<HeistHooks['you']>): void {
    const { police } = this.h;
    const cfg = HEIST.police;
    if (this.alarmed) {
      this.alarmFor += dt;
      if (this.pushing > 0) {
        this.pushing += dt;
        if ((this.pushing > 8 && police.stormers <= 1) || this.pushing > cfg.longestSec) {
          this.pushing = 0;
          this.waveIn = this.rules.lullSec;
          police.standDown();
          this.h.flash('THEY’RE PULLING BACK\nMAKE THE MOST OF IT', 2.5);
        }
      } else if (police.bank?.ready && (this.waveIn -= dt) <= 0) this.push();
    } else if ((this.told += dt) > 14 && police.guardsLeft > 0) {
      this.alarm('A GUARD’S RADIOED FOR HELP');
    }
    // Outside with something in the bag: you're away.
    if (inBank(you.at.x, you.at.z, 3)) return;
    if (Math.hypot(you.at.x - BANK.x, you.at.z - BANK.z) > 90 && !this.bag.lots) {
      this.end(false, 'YOU LEFT WITH NOTHING');
      return;
    }
    if (this.bag.lots) this.leave();
  }

  private push(): void {
    const { police } = this.h;
    const cfg = HEIST.police;
    const last = cfg.waves.length - 1;
    const w = cfg.waves[Math.min(this.waveNo, last)]!;
    const more = Math.max(0, this.waveNo - last) * cfg.more;
    const n = Math.min(cfg.atOnce, Math.round((w.n + more) * this.rules.waveScale)) - police.stormers;
    this.waveNo++;
    this.pushing = 0.01;
    this.waveIn = 0;
    // Each push brings the next lot of units, whatever's gone on in here.
    police.capStars(this.h.me(), w.stars);
    if (w.stars > police.starsOf(this.h.me())) police.setStars(this.h.me(), w.stars);
    police.storm(Array.from({ length: Math.max(0, n) }, (_, i): UnitKind => w.kinds[i % w.kinds.length]!));
    this.h.sound('wave');
    this.h.flash(`THEY’RE COMING IN\nWAVE ${this.waveNo}`, 2.5);
  }

  private leave(): void {
    this.phase = 'away';
    this.holding = this.hack = null;
    this.unlock();
    const { police } = this.h;
    police.deaf = false;
    police.siege = null;
    police.standDown();
    police.guardsStay();
    const me = this.h.me();
    police.capStars(me, HEIST.police.maxStars);
    if (this.clean) {
      const [a, b] = HEIST.quiet.foundSec;
      this.foundIn = rand(a, b);
    } else if (police.starsOf(me) < HEIST.police.escapeStars) police.setStars(me, this.alarmed ? HEIST.police.escapeStars : 1);
    this.drop = DROPS[Math.floor(Math.random() * DROPS.length)]!;
    this.dropAt.set(this.drop.x, footHeight(this.drop.x, this.drop.z), this.drop.z);
    this.h.props.drop.position.copy(this.dropAt);
    this.h.goTo(this.drop);
    this.h.flash(this.clean ? `OUT, AND NOBODY KNOWS\nGET THE BAG TO ${this.drop.name}` : `LOSE THE POLICE\nTHEN GET THE BAG TO ${this.drop.name}`, 5);
  }

  /** Where the bag's to go, once you're away. */
  get dropOff(): Vector3 | null {
    return this.phase === 'away' && this.drop ? this.dropAt : null;
  }

  private getaway(dt: number, you: ReturnType<HeistHooks['you']>): void {
    if (this.foundIn > 0 && (this.foundIn -= dt) <= 0) {
      this.h.police.setStars(this.h.me(), Math.max(this.h.police.starsOf(this.h.me()), HEIST.quiet.foundStars));
      this.h.sound('alarm');
      this.h.flash('THEY’VE FOUND THE VAULT\nSHAKE OFF THE POLICE', 4);
    }
    const hot = this.h.police.starsOf(this.h.me()) > 0;
    this.h.props.drop.visible = !hot;
    if (Math.hypot(you.at.x - this.dropAt.x, you.at.z - this.dropAt.z) > HEIST.dropReach || Math.abs(you.at.y - this.dropAt.y) > 5) return;
    if (!hot) this.end(true, 'CLEAN GETAWAY');
    else if (performance.now() - this.told > 4000) {
      this.told = performance.now();
      this.h.flash('NOT WITH THE POLICE ON YOU\nLOSE THEM FIRST', 2.5);
    }
  }

  // ------------------------------------------------------------ for the screen

  /** Who's noticing you, for the arrows. */
  get notices(): Notice[] {
    return this.phase === 'quiet' ? this.quiet.notices(this.h.you()) : [];
  }

  /** What to do now, the clock (seconds and what it's for), the drill, and the bag. */
  get board(): HeistBoard | null {
    if (this.phase === 'off') return null;
    const d = this.drill;
    const b: HeistBoard = { goal: '', clock: '', note: '', tip: '', hot: false, drill: d && !this.opened ? d.t / this.rules.drillSec : null, jammed: !!d?.jammed && !this.opened, kg: this.bag.kg, value: this.bag.value };
    if (this.phase === 'ready') b.goal = 'Get to the bank';
    else if (this.phase === 'quiet') this.hush(b);
    else if (this.phase === 'away') {
      const hot = this.h.police.starsOf(this.h.me()) > 0;
      b.goal = hot ? 'Lose the police' : `Take the bag to ${this.drop!.name.toLowerCase()}`;
      if (this.foundIn > 0) b.note = 'Before anyone opens the vault';
      b.hot = hot;
    } else {
      const down = this.h.you().at.y < terrainHeight(BANK.x, BANK.z) + BANK_FLOOR - 2.5;
      b.goal = this.cracked ? (this.bag.lots ? 'Fill your bag, or get out while you can' : 'Fill your bag')
        : this.hack ? 'Crack the keypad'
        : !d ? (down ? 'Set up the drill on the vault door' : 'Get down to the vault: staff door, corridor, stairs')
        : d.jammed ? 'Restart the drill'
        : !d.done ? 'Hold them off while it drills'
        : this.bag.lots ? 'Fill your bag, or get out while you can' : 'Fill your bag';
      if (this.alarmed) {
        b.hot = this.pushing > 0;
        b.clock = this.pushing > 0 ? '' : clock(Math.max(0, this.waveIn));
        b.note = this.pushing > 0 ? `Wave ${this.waveNo}: they’re inside` : this.waveNo ? 'Next push in' : 'Police in';
      } else b.note = 'No alarm yet';
    }
    return b;
  }

  private hush(b: HeistBoard): void {
    const you = this.h.you();
    const q = this.quiet;
    const inside = inBank(you.at.x, you.at.z, 0);
    const down = you.at.y < terrainHeight(BANK.x, BANK.z) + BANK_FLOOR - 2.5;
    b.goal = this.opened ? (this.bag.lots ? 'Fill your bag, or slip out while it’s quiet' : 'Fill your bag')
      : this.hack ? 'Crack the keypad'
      : this.card === 'yours' ? (down ? 'Use the keycard on the keypad by the vault' : 'Get down to the vault: corridor, stairs')
      : this.cardSeen ? `Take the keycard ${BANK_CARDS[this.card as number]!.name}`
      : inside ? 'Find the manager’s keycard' : 'Get in: the front, the back door or the roof';
    const call = q.calling;
    if (call) {
      b.hot = true;
      b.note = call.staff ? 'Going for the alarm' : 'He’s on the radio: stop him';
      b.clock = clock(Math.max(0, call.left));
      return;
    }
    const c = q.cased;
    b.note = q.tension > 0.35 ? 'Someone’s suspicious' : !inside ? '' : this.concealed ? 'Just a customer' : 'Not seen';
    if (q.behind(you)) b.tip = 'Behind him: right stick click / Space takes him down';
    else if (!this.opened && this.card !== 'yours' && !this.cardSeen && inside) b.tip = 'Try his office, his belt, the security room, the staff room';
    else b.tip = `Spotted: guards ${c.guards}/${c.of}, cameras ${c.cameras}/${c.eyes}${q.camerasOff ? ' (off)' : ''}`;
  }

  /** How far off the alarm bell is (m), or null when it isn't ringing; and the drill. */
  bell(from: Vector3): number | null {
    if (!this.alarmed || !this.active || this.alarmFor > 45) return null;
    return from.distanceTo(eye.set(BANK.x, terrainHeight(BANK.x, BANK.z) + 5, BANK.z)) + (this.alarmFor > 12 ? 25 : 0);
  }
  drilling(from: Vector3): number | null {
    return this.drill && !this.drill.done && !this.drill.jammed && this.active ? from.distanceTo(place(...BANK_SPOTS.drill)) : null;
  }
}

function clock(s: number): string {
  const n = Math.ceil(s);
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}
