import { Sprite, SpriteMaterial, Vector3, type Mesh, type Object3D, type Scene } from 'three';
import type { Doors } from '../world/doors';
import { BANK } from '../world/layout';
import { footHeight } from '../world/roads';
import { terrainHeight } from '../world/terrain';
import { BANK_CARDS, BANK_FLOOR, BANK_SPOTS, bankPoint, inBank, type BankProps } from '../world/structures/bank';
import type { Person } from '../strike/person';
import type { StrikeWorld } from '../strike/strikeWorld';
import type { Police } from '../police/police';
import type { UnitKind } from '../police/officer';
import type { Message } from '../net/room';
import { holdall } from './bagView';
import { BANK_WAYS_IN, type BankNav } from './bankNav';
import { Guide, type HeistMark } from './guide';
import { HEIST, type HeistDifficulty, type LootKind } from './config';
import type { Stage } from './show';
import { Crook, split, total, type Take, type You } from './crew';
import { glint, Quiet, type Notice, type Prowler } from './quiet';

/*
 * Robbing Vale & Thorne, one of two ways, and the first can turn into the
 * second at any moment. Quiet (see quiet.ts): in as a customer, by the back
 * door or over the roof, find the manager's keycard, get past the guards and
 * the cameras, crack the vault's keypad, and walk out. Loud: get a gun out,
 * keep the staff off the alarm, drill the vault and fight your way out. Then
 * lose the police and get the bag to the drop-off.
 *
 * On your own, or up to four of you in a room (see crew.ts). All the numbers
 * are in config.ts. Everything that matters (the alarm, the drill, what's been
 * taken and by whom, the waves, the payout) is decided in one place: the
 * host's game. A guest's says what they've done (bk-do, bk-pr and so on),
 * hears whether it counts, and draws the bank as the host has it (bk-st,
 * bk-pp).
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
  /** Which of its kind. */
  i: number;
  value: number;
  kg: number;
  /** Where to stand for it, and where it is. */
  at: Vector3;
  show: Object3D;
  /** Shown once it's been emptied (a deposit box left hanging open). */
  after: Object3D | null;
  gone: boolean;
}

/** Somebody's bag, on the ground. */
interface Dropped {
  id: number;
  at: Vector3;
  takes: Take[];
  value: number;
  kg: number;
  n: number;
  /** Seconds it's worth going back for, once you're all away. */
  left: number;
}

/** Something the use button would do. */
interface Reach {
  what: string;
  text: string;
  need: number;
}

export type HeistSound = 'bag' | 'jam' | 'open' | 'wave' | 'alarm' | 'win' | 'lose' | 'click' | 'miss' | 'down';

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
  /** Your share of `pay`, and (with more than one of you) everyone's: [player, £]. */
  cut: number;
  crew: [number, number][];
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
  /** You're in somebody else's room, so what they say goes. */
  guest: () => boolean;
  send: (msg: Message) => void;
  /** Everyone in the room, you included. */
  players: () => number[];
  /** Where another player is (null while they're dead or in the air), and whether they're on foot. */
  where: (player: number) => { at: Vector3; onFoot: boolean } | null;
  /** Stand you across the road from the bank, `i`th along, with your car. */
  muster: (i: number) => void;
  /** Something else is on, so a guest can't start a job in your room just now. */
  busy: () => boolean;
  /** A teammate's got you up (or, false, it's all over): on your feet. */
  up: (saved: boolean) => void;
  /** Nobody got to you in time. */
  bledOut: () => void;
  /** Where you are, which way you look, and what you're up to. */
  you: () => You;
  sight: (from: Vector3, dir: Vector3, max: number) => number | null;
  moveDoor: (i: number, open: boolean) => void;
  flash: (text: string, seconds?: number) => void;
  sound: (what: HeistSound) => void;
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
  /** Who's on it. */
  who: number;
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
  /** How far through the job you are: one of STEPS. */
  step: number;
  drill: number | null;
  jammed: boolean;
  kg: number;
  value: number;
  /** The rest of the crew. */
  team: { name: string; text: string; bad: boolean }[];
}

/** The job, start to finish. */
export const STEPS = ['Get in', 'Open vault', 'Fill bag', 'Get out', 'Drop-off'] as const;
/** Where the keycard might be, for the list of where you haven't tried. */
const HIDING = ['his desk', 'the security room', 'the staff room'];

export class Heist {
  /** How the job stands, whoever's on it (see `phase` for whether that's you). */
  job: HeistPhase = 'off';
  /** Everyone in on it, you included if you are. */
  crew: Crook[] = [];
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
  /** Bags lying where somebody fell. */
  private bags: Dropped[] = [];
  /** Handed over at the drop-off. */
  private got: Take[] = [];
  private gotValue = 0;
  private faces: Face[] = [];
  private readonly staffed: Person[];
  /** The guards who've been swapped for the ones with guns (or anyone who's run off). */
  private readonly stowed = new Set<Person>();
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
  /** Where the keycard is: one of BANK_CARDS, on the manager, or in somebody's pocket. */
  private card: number | 'manager' | 'yours' = 'yours';
  private cardSeen = false;
  private pad: Hack | null = null;
  /** The keypad did it, or it's locked itself up for good. */
  private cracked = false;
  private padDead = false;
  private wasUsing = false;
  private time = 0;
  private why = '';
  /** Picked from the menu, so everyone in the room's on it. */
  private everyone = false;
  /** Those who've dropped out: they're not dragged back in. */
  private readonly quit = new Set<number>();
  private cap = 5;
  private rollIn = 0;
  private loaded = 0;
  /** How long you've been dead (s). */
  private deadFor = 0;

  // In a room: following the host's copy, and what's been told.
  private guest = false;
  private id = 0;
  private bagId = 0;
  private tellIn = 0;
  private peopleIn = 0;
  private full = true;
  private meIn = 0;
  private outTill = 0;
  private readonly sent: string[] = [];
  private readonly goals: (number[] | undefined)[] = [];
  private readonly helps: Sprite[] = [];
  private readonly holdalls: Mesh[] = [];
  /** Which places you've looked for the keycard in (BANK_CARDS, and the manager himself), in job `lookedIn`; and whether you've seen it on his belt. */
  private readonly looked = new Set<number>();
  private lookedIn = 0;
  private onBelt = false;
  private readonly guide: Guide;

  constructor(private readonly h: HeistHooks) {
    this.guide = new Guide(h.scene, h.nav);
    this.quiet = new Quiet({
      scene: h.scene, doors: h.doors, nav: h.nav, props: h.props, sight: h.sight, moveDoor: h.moveDoor,
      shout: (p) => {
        h.shout(p);
        if (h.inRoom()) h.send({ t: 'bk-ev', x: 'shout', a: [r2(p.x), r2(p.y), r2(p.z)] });
      },
      flash: (text, seconds) => this.say(null, text, seconds),
    });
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
    for (let i = 0; i < 3; i++) {
      const s = new Sprite(new SpriteMaterial({ color: 0xff4a38, rotation: Math.PI / 4, sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }));
      s.scale.setScalar(0.022);
      s.renderOrder = 21;
      s.visible = false;
      h.scene.add(s);
      this.helps.push(s);
    }
  }

  /** You, if you're in on it. */
  get mine(): Crook | undefined {
    const n = this.h.me();
    return this.crew.find((c) => c.n === n);
  }
  /** How it stands for you: 'off' if you're nothing to do with it. */
  get phase(): HeistPhase {
    return this.job !== 'off' && this.mine ? this.job : 'off';
  }
  /** Is the bank being robbed, by anyone? */
  get on(): boolean {
    return this.job === 'quiet' || this.job === 'inside' || this.job === 'away';
  }
  get active(): boolean {
    return this.on && !!this.mine;
  }
  /** What you're carrying. */
  get bag(): { kg: number; value: number; lots: number } {
    return this.mine ?? NO_BAG;
  }
  /** The keypad, while it's you that's on it. */
  get hack(): Hack | null {
    return this.pad?.who === this.h.me() ? this.pad : null;
  }
  /** Is player `n` lying there waiting for help? */
  isDown(n: number): boolean {
    return this.on && this.crew.some((c) => c.n === n && c.down >= 0);
  }
  /** Are you and player `n` both in on it (so you can't shoot each other)? */
  mates(n: number): boolean {
    return this.on && !!this.mine && this.crew.some((c) => c.n === n);
  }
  /** Seconds you're out of it for once you've been killed, or null: the usual. */
  get backSec(): number | null {
    return this.crew.length > 1 && this.active && this.job !== 'away' ? HEIST.crew.backSec : null;
  }
  /** Your place in the line-up across the road. */
  get place(): number {
    return Math.max(0, this.crew.findIndex((c) => c.n === this.h.me()));
  }

  get rules(): (typeof HEIST.difficulty)[HeistDifficulty] {
    return HEIST.difficulty[this.difficulty];
  }

  /** One line for the menu. */
  /** It's being robbed, or it's shut after a job. */
  get busy(): boolean {
    return this.on || this.cooldown > 0;
  }

  get status(): string {
    if (this.on) return this.mine ? 'On now' : `Being robbed right now by ${this.crew.map((c) => `P${c.n}`).join(' and ')}. Get over there and you’re in on it`;
    if (this.cooldown > 0) return `Cleaned out. Open again in ${clock(this.cooldown)}`;
    return this.h.inRoom() ? 'Open for business. Everyone in your room is in on it' : 'Open for business';
  }

  /** Say something on the screen (and make a noise) for one of the crew, or (null) for all of them. */
  private say(who: Crook | null, text: string, seconds = 2, x = ''): void {
    const me = this.mine;
    if (me && (!who || who === me)) {
      if (text) this.h.flash(text, seconds);
      if (x) this.h.sound(x as HeistSound);
    }
    if (this.guest || !this.h.inRoom() || who === me) return;
    this.h.send({ t: 'bk-ev', to: who?.n ?? 0, m: text, s: seconds, x });
  }
  /** ...or for everyone but one. */
  private sayRest(but: Crook, text: string, seconds = 2.5, x = ''): void {
    for (const c of this.crew) if (c !== but) this.say(c, text, seconds, x);
  }

  /** From the menu: off you go. In a room, everyone's in on it. */
  prepare(d: HeistDifficulty): void {
    if (this.guest) {
      this.h.send({ t: 'bk-ask', d });
      return;
    }
    if (this.on || this.job === 'ready') this.stop();
    if (this.refuse(this.h.me())) return;
    if (this.dirty) this.reopen();
    // (Nobody still out looking for you from last time.)
    this.h.police.reset();
    this.difficulty = d;
    this.job = 'ready';
    this.everyone = true;
    this.quit.clear();
    this.crew = this.h.players().map((n) => new Crook(n));
    this.crew.forEach((c, i) => this.muster(c, i));
  }

  /** Across the avenue from the front steps with everyone else. */
  private muster(c: Crook, i: number): void {
    if (c === this.mine) this.h.muster(i);
    else this.h.send({ t: 'bk-go', to: c.n, i });
  }

  private refuse(n: number): boolean {
    if (this.cooldown <= 0) return false;
    const text = `THE BANK’S BEEN CLEANED OUT\nOPEN AGAIN IN ${clock(this.cooldown)}`;
    if (n === this.h.me()) this.h.flash(text, 3);
    else this.h.send({ t: 'bk-ev', to: n, m: text, s: 3, x: '', any: 1 });
    return true;
  }

  /** Somebody's started it without going through the menu: them, and whoever's about. */
  private enlist(n: number): void {
    this.everyone = false;
    this.quit.clear();
    this.crew = this.h
      .players()
      .filter((k) => {
        const at = k === this.h.me() ? this.h.you().at : this.h.where(k)?.at;
        return k === n || (at && Math.hypot(at.x - BANK.x, at.z - BANK.z) < HEIST.crew.near);
      })
      .map((k) => new Crook(k));
    this.look();
  }

  /** One more, partway through. */
  private join(n: number): Crook {
    const c = new Crook(n);
    this.crew.push(c);
    this.h.police.capStars(n, this.cap);
    if (this.alarmed && this.job === 'inside') this.h.police.setStars(n, HEIST.police.alarmStars);
    this.sayRest(c, `P${n}’S IN ON IT`, 2.5);
    this.say(c, this.job === 'quiet' ? 'YOU’RE IN ON THE JOB\nNOBODY KNOWS YET: KEEP IT QUIET' : 'YOU’RE IN ON THE JOB\nYOU SHARE WHAT’S BAGGED FROM NOW ON', 4);
    this.tellIn = 0;
    return c;
  }

  // ------------------------------------------------------------ starting and stopping

  /** The bank as it is tonight: the takings, the keycard, and who's in. */
  private begin(): void {
    this.alarmed = false;
    this.alarmFor = this.seconds = this.pushing = this.waveNo = this.harmed = this.told = 0;
    this.waveIn = this.rules.policeSec;
    this.drill = this.pad = null;
    this.cracked = this.padDead = false;
    this.bags = [];
    this.got = [];
    this.gotValue = 0;
    this.holding = null;
    this.drop = null;
    this.cap = 5;
    this.why = '';
    this.dirty = true;
    this.id = 1 + Math.floor(Math.random() * 1e9);
    this.full = true;
    this.tellIn = 0;
    this.stockUp();
    this.hideCard();
    this.gather();
  }

  /** Everyone who works here (or is in to pay a cheque in). */
  private gather(): void {
    this.faces = [];
    this.stowed.clear();
    this.sent.length = this.goals.length = 0;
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
    this.job = 'quiet';
    this.begin();
    this.clean = true;
    // Whatever they get up to in there, nobody outside hears of it till the alarm goes.
    this.h.police.gang = () => this.crew.map((c) => c.n);
    this.h.police.deaf = true;
    this.quiet.begin(this.staffed, this.rules);
    for (const i of this.outer) {
      this.h.moveDoor(i, false);
      this.h.doors.lock(i, true);
    }
  }

  /** Guns out, or they've caught you at it. With `why`, the alarm's going too. */
  private goLoud(why = ''): void {
    if (this.job !== 'quiet') this.begin();
    this.job = 'inside';
    this.clean = false;
    this.told = 0;
    this.tellIn = 0;
    this.quiet.end();
    this.unlock();
    const { police } = this.h;
    police.gang = () => this.crew.map((c) => c.n);
    police.deaf = police.robbing = true;
    this.capStars(HEIST.police.alarmStars);
    let guards = 0;
    for (const p of this.staffed) {
      const post = p.post;
      if (post.kind === 'guard' || post.kind === 'patrol') if (post.wear === 'security') {
        // Their guards are the real thing now: gun out, and in your way.
        const was = p.alive;
        const where = p.at.clone();
        const facing = p.facing;
        p.stow();
        this.stowed.add(p);
        if (was && guards++ < this.rules.guards) police.guard(where.x, where.y, where.z, facing, this.nearest(where).n, (guards - 1) * this.rules.guardGap);
      }
    }
    for (const f of this.faces) {
      f.fear = 2.5 + Math.random() * 3;
      if (f.p.alive) f.p.handsUp = 1 + Math.random() * 1.5;
    }
    if (why) this.alarm(why);
    else this.say(null, 'THIS IS A ROBBERY\nKEEP THEM COVERED AND GET TO THE VAULT', 4);
  }

  private nearest(p: Vector3): Crook {
    return [...this.crew].sort((a, b) => Number(b.standing) - Number(a.standing) || a.you.at.distanceToSquared(p) - b.you.at.distanceToSquared(p))[0]!;
  }

  private capStars(n: number): void {
    this.cap = n;
    for (const c of this.crew) this.h.police.capStars(c.n, n);
  }

  private unlock(): void {
    for (const i of this.outer) this.h.doors.lock(i, false);
  }

  /** Leave the keycard somewhere. */
  private hideCard(): void {
    const n = Math.floor(Math.random() * (BANK_CARDS.length + 1));
    this.card = n < BANK_CARDS.length ? n : 'manager';
    this.cardSeen = false;
    this.layCard();
  }
  private layCard(): void {
    const { card } = this.h.props;
    const c = typeof this.card === 'number' ? BANK_CARDS[this.card] : undefined;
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
    this.lots = [];
    const all = (kind: LootKind, n: number[]) => {
      const [a, b] = HEIST.loot[kind].value;
      for (const i of n) this.lots.push(...this.lot(kind, i, Math.round(rand(a, b) / 100) * 100));
    };
    all('counted', props.counted.map((_, i) => i));
    all('cash', props.cash.map((_, i) => i));
    all('gold', props.gold.map((_, i) => i));
    // Some of the big boxes have something in them worth the trouble.
    all('box', props.boxes.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, HEIST.boxes));
  }

  /** One thing to take: the `i`th of its kind. */
  private lot(kind: LootKind, i: number, value: number): Lot[] {
    const { props } = this.h;
    const c = (kind === 'box' ? props.boxes : props[kind])[i];
    if (!c) return [];
    c.show.visible = true;
    return [{ kind, i, value, kg: HEIST.loot[kind].kg, at: place(...c.at), show: c.show, after: 'after' in c ? (c.after as Object3D) : null, gone: false }];
  }

  private clearProps(): void {
    const { props } = this.h;
    for (const c of [...props.counted, ...props.cash, ...props.gold]) c.show.visible = true;
    for (const c of props.boxes) c.show.visible = c.after.visible = false;
    props.card.visible = false;
    props.drill.visible = props.drillJam.visible = props.drillRun.visible = false;
  }

  /** Called off (another mode, or the menu): nothing won, nothing lost. A guest just drops out of it. */
  stop(): void {
    if (this.guest) {
      if (!this.mine || this.time < this.outTill) return;
      this.h.send({ t: 'bk-out' });
      this.outTill = this.time + 2;
      this.settle();
      this.crew = this.crew.filter((c) => c !== this.mine);
      return;
    }
    if (this.job === 'off') return;
    this.sayRest(this.mine ?? NOBODY, 'THE JOB’S BEEN CALLED OFF', 3);
    this.finish();
  }

  private finish(): void {
    const was = this.on;
    this.settle();
    this.job = 'off';
    this.pad = null;
    this.unlock();
    const { police } = this.h;
    police.deaf = police.robbing = false;
    police.siege = police.gang = null;
    this.capStars(5);
    this.crew = [];
    this.bags = [];
    this.tellIn = 0;
    if (was) {
      police.standDown();
      police.guardsStay();
    }
  }

  /** It's over for you: hands free, on your feet, nowhere to be. */
  private settle(): void {
    if (this.mine) {
      this.h.goTo(null);
      this.h.load(1);
      if (this.mine.down >= 0) this.h.up(false);
    }
    this.loaded = 0;
    this.h.props.drop.visible = false;
    this.holding = null;
  }

  private end(won: boolean, why: string): void {
    const sum = total(this.got);
    const loot = won ? sum.value : 0;
    const p = HEIST.pay;
    const fast = won && this.seconds < p.fastSec ? Math.round(loot * p.fast * (1 - (this.seconds / p.fastSec) * 0.5)) : 0;
    const unharmed = won && !this.harmed ? Math.round(loot * p.unharmed) : 0;
    const unseen = won && this.clean ? Math.round(loot * p.unseen) : 0;
    const fines = won ? Math.min(loot, this.harmed * p.fine) : 0;
    const pay = Math.max(0, Math.round(((loot + fast + unharmed + unseen - fines) * this.rules.pay) / 50) * 50);
    const cuts = [...split(this.got, pay, this.crew.map((c) => c.n))];
    const r: HeistResult = { won, why, difficulty: this.rules.label, loot, lots: won ? sum.n : 0, fast, unharmed, unseen, fines, pay, seconds: this.seconds, cut: 0, crew: cuts.length > 1 ? cuts : [] };
    this.cooldown = (won ? HEIST.cooldownMin : HEIST.failedMin) * 60;
    const me = this.mine;
    if (this.h.inRoom()) this.h.send({ t: 'bk-end', id: this.id, r });
    this.finish();
    if (me) this.over(r);
  }

  /** How it went, and your cut of it. */
  private over(r: HeistResult): void {
    this.h.sound(r.won ? 'win' : 'lose');
    this.h.results({ ...r, cut: r.crew.length ? (r.crew.find(([n]) => n === this.h.me())?.[1] ?? 0) : r.pay });
  }

  /** Everyone back to work, the money back, the vault shut. */
  private reopen(): void {
    this.dirty = false;
    this.lots = [];
    this.bags = [];
    this.clearProps();
    this.quiet.end();
    this.quiet.calm();
    if (!this.guest) {
      this.h.moveDoor(this.vault, false);
      this.h.doors.lock(this.vault, true);
      this.h.police.guardsGone();
    }
    for (const f of this.faces) f.p.stage(f.home.x, f.home.y, f.home.z, f.home.heading, 0);
    for (const p of this.staffed) {
      p.held = p.cower = p.panicking = false;
      p.handsUp = 0;
      p.revive();
    }
    this.faces = [];
    this.stowed.clear();
    this.goals.length = 0;
    this.tellIn = 0;
  }

  // ------------------------------------------------------------ the crew

  /** Where everyone is and what they're doing. */
  private look(): void {
    for (const c of this.crew) {
      const y = c.you;
      if (c.n === this.h.me()) {
        const you = this.h.you();
        y.at.copy(you.at);
        y.look.copy(you.look);
        y.eye.copy(you.eye);
        y.walking = you.walking;
        y.alive = you.alive;
        y.aiming = you.aiming;
        y.crouched = you.crouched;
        y.speed = you.speed;
        y.running = you.running;
        c.busy = !!this.hack || (!!this.holding && this.holding.what !== 'card');
        continue;
      }
      const w = this.h.where(c.n);
      if (!w) continue;
      // (Where they look from comes a few times a second: carry it along with them.)
      y.eye.add(to.copy(w.at).sub(y.at));
      y.at.copy(w.at);
    }
  }

  /** Host: who's come, who's gone. */
  private roll(dt: number): void {
    const here = this.h.players();
    for (const c of [...this.crew]) {
      if (here.includes(c.n)) continue;
      this.crew.splice(this.crew.indexOf(c), 1);
      this.spill(c);
      this.say(null, `P${c.n}’S GONE\nTHEIR BAG’S WHERE THEY WERE`, 3);
    }
    if ((this.rollIn -= dt) > 0) return;
    this.rollIn = 0.5;
    for (const n of here) {
      if (this.quit.has(n) || this.job === 'away' || this.crew.some((c) => c.n === n)) continue;
      const at = n === this.h.me() ? this.h.you().at : this.h.where(n)?.at;
      if (at && inBank(at.x, at.z, 2)) this.join(n);
    }
  }

  /** Host: the hurt, the dead, and whether there's anyone left. True if that's the end of it. */
  private care(dt: number): boolean {
    for (const c of this.crew) {
      if (!c.you.alive && !c.dead) {
        c.dead = true;
        c.down = -1;
        c.diedAt = this.time;
        this.why = 'YOU WERE KILLED';
        this.spill(c);
        this.sayRest(c, `P${c.n}’S DEAD`, 2.5);
      } else if (c.dead && c.you.alive && this.time - c.diedAt > 3) {
        // Back on their feet.
        c.dead = c.nicked = false;
        if (this.alarmed && this.job === 'inside') this.h.police.setStars(c.n, HEIST.police.alarmStars);
      }
      if (c.nicked && !c.dead && this.time - c.diedAt > 3 && Math.hypot(c.you.at.x - BANK.x, c.you.at.z - BANK.z) < 45) c.nicked = false;
      if (c.down >= 0 && (c.down -= dt) < 0) {
        c.down = -1;
        c.dead = true;
        c.diedAt = this.time;
        this.why = 'YOU BLED OUT';
        this.spill(c);
        this.sayRest(c, `P${c.n}’S BLED OUT`, 2.5);
        if (c === this.mine) this.h.bledOut();
        else this.h.send({ t: 'bk-bo', to: c.n });
      }
    }
    if (this.crew.some((c) => c.standing)) return false;
    if (this.got.length) this.end(true, 'SOME OF IT GOT AWAY');
    else this.end(false, this.crew.length > 1 ? 'NOBODY LEFT STANDING' : this.why || 'YOU WERE KILLED');
    return true;
  }

  /** What they were carrying, on the ground where they were. */
  private spill(c: Crook): void {
    if (this.pad?.who === c.n) this.pad = null;
    if (!c.lots) return;
    const { at: p } = c.you;
    const y = inBank(p.x, p.z, 4) ? p.y : footHeight(p.x, p.z);
    const takes = c.empty();
    this.bags.push({ id: ++this.bagId, at: new Vector3(p.x, y, p.z), takes, ...total(takes), left: HEIST.crew.bagSec });
    this.tellIn = 0;
  }

  /** You've been hit too hard. True if you're only down, with somebody there who could get you up. */
  fall(): boolean {
    const me = this.mine;
    if (!me || !this.on || me.dead || !this.crew.some((c) => c !== me && c.standing)) return false;
    if (me.down >= 0) return true;
    this.holding = null;
    if (this.guest) {
      me.down = HEIST.crew.bleedSec;
      this.h.send({ t: 'bk-dn' });
    } else this.floor(me);
    this.h.flash('YOU’RE DOWN\nA TEAMMATE CAN GET YOU UP', 3);
    return true;
  }
  private floor(c: Crook): void {
    if (c.down >= 0 || c.dead) return;
    c.down = HEIST.crew.bleedSec;
    if (this.pad?.who === c.n) this.pad = null;
    this.sayRest(c, `P${c.n} IS DOWN\nGO AND GET THEM UP`, 3, 'down');
    this.tellIn = 0;
  }

  /** Killed or arrested: that's that, unless there's somebody still at it. */
  caught(why: string): void {
    const me = this.mine;
    if (!me) return;
    if (this.guest) this.h.send({ t: 'bk-nk' });
    else this.nick(me, why);
  }
  private nick(c: Crook, why: string): void {
    if (this.job === 'ready') {
      if (this.crew.length === 1) this.stop();
      return;
    }
    if (!this.on) return;
    c.nicked = true;
    c.diedAt = this.time;
    c.down = -1;
    c.empty();
    if (this.pad?.who === c.n) this.pad = null;
    this.why = why;
    this.sayRest(c, `P${c.n}’S BEEN ARRESTED\nTHE POLICE HAVE THEIR BAG`, 3);
    this.tellIn = 0;
    this.care(0);
  }

  /** Host: somebody's had enough. */
  private leaver(n: number): void {
    const c = this.crew.find((x) => x.n === n);
    if (!c) return;
    this.quit.add(n);
    this.crew.splice(this.crew.indexOf(c), 1);
    this.h.police.capStars(n, 5);
    this.spill(c);
    this.tellIn = 0;
    if (!this.crew.length) this.stop();
    else this.say(null, `P${n}’S DROPPED OUT`, 2.5);
  }

  // ------------------------------------------------------------ what sets it off

  /** You fired a shot there; `quiet`: through a suppressor. */
  noise(from: Vector3, quiet: boolean): void {
    if (!inBank(from.x, from.z, this.job === 'quiet' ? 3 : 1)) return;
    if (this.guest) this.h.send({ t: 'bk-ns', q: quiet ? 1 : 0, a: [r2(from.x), r2(from.y), r2(from.z)] });
    else if (this.on || (this.h.you().walking && this.h.you().alive && from.distanceTo(this.h.you().at) < 4)) this.heard(from, quiet, this.h.me());
  }

  private heard(from: Vector3, quiet: boolean, by: number): void {
    if (!inBank(from.x, from.z, this.job === 'quiet' ? 3 : 1)) return;
    if (this.job === 'quiet') {
      if (quiet) this.quiet.hear(from, HEIST.quiet.hear.shot, by);
      else this.goLoud('SHOTS FIRED: THE ALARM’S GONE OFF');
      return;
    }
    if (!this.on) {
      if (this.cooldown > 0) return;
      this.enlist(by);
      this.goLoud();
    }
    if (this.job !== 'inside') return;
    for (const f of this.faces) if (Math.abs(f.p.at.y - from.y) < 3 && f.p.at.distanceTo(from) < 20) f.fear = Math.max(f.fear, quiet ? 4 : HEIST.crowd.fearSec);
    if (!quiet) this.alarm('SHOTS FIRED: THE ALARM’S GONE OFF');
  }

  /** Your round, on its way: it might have a camera in its path. Returns where, if so. */
  shot(from: Vector3, dir: Vector3, reach: number): Vector3 | null {
    const i = this.job === 'off' ? -1 : this.quiet.shot(from, dir, reach);
    if (i < 0) return null;
    if (this.guest) this.h.send({ t: 'bk-cam', i });
    return this.quiet.eyes[i]!.at;
  }

  /** Glass broken there. */
  broke(p: Vector3): void {
    if (!this.guest && this.job === 'quiet' && inBank(p.x, p.z, 1)) this.quiet.broke(p);
  }

  private alarm(why: string): void {
    if (this.alarmed || this.job !== 'inside') return;
    this.alarmed = true;
    this.alarmFor = 0;
    this.tellIn = 0;
    const { police } = this.h;
    police.deaf = false;
    police.siege = { crew: () => this.crew.map((c) => c.n), cordon: HEIST.police.cordon };
    for (const c of this.crew) police.setStars(c.n, HEIST.police.alarmStars);
    this.say(null, `${why}\nPOLICE IN ${Math.round(this.waveIn)} SECONDS`, 4, 'alarm');
  }

  // ------------------------------------------------------------ every frame

  /** `using`: the use button's held down. */
  update(dt: number, using: boolean): void {
    if (this.h.guest() !== this.guest) this.swap();
    if (dt <= 0) return;
    this.time += dt;
    const you = this.h.you();
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    this.deadFor = you.alive ? 0 : this.deadFor + dt;
    const far = Math.hypot(you.at.x - BANK.x, you.at.z - BANK.z);
    // (A job's waiting on it: get on with it.)
    for (let i = this.job === 'ready' ? 3 : far < 90 || this.job !== 'off' ? 1 : 0; i > 0; i--) this.h.nav.update();
    const press = using && !this.wasUsing;
    this.wasUsing = using;
    glint(this.h.props.card, this.time);
    this.look();
    if (this.guest) this.along(dt, press, you);
    else this.lead(dt, press);
    const me = this.mine;
    if (this.active && me) {
      if (!me.standing) this.holding = null;
      else this.hold(dt, using, me);
      if (me.kg !== this.loaded) {
        this.loaded = me.kg;
        this.h.load(Math.max(0.35, 1 - (1 - HEIST.bag.slowest) * (me.kg / HEIST.bag.max)));
      }
    }
    this.show();
    if (this.phase === 'quiet') this.search(you);
    this.guide.update(dt, me?.standing && you.walking && this.phase !== 'off' ? you.at : null, this.wayTo());
    if (!this.guest && this.h.inRoom()) this.tell(dt);
  }

  /** Your own bank, or your room: you decide what happens. */
  private lead(dt: number, press: boolean): void {
    if (this.dirty && !this.on && this.cooldown <= 0 && this.job !== 'ready') {
      const near = (p: Vector3 | undefined) => !!p && Math.hypot(p.x - BANK.x, p.z - BANK.z) < 45;
      if (!this.h.players().some((n) => near(n === this.h.me() ? this.h.you().at : this.h.where(n)?.at))) this.reopen();
    }
    // (Out clean, or called off: they carry on none the wiser.)
    if (this.faces.length && this.job !== 'quiet' && !this.clean) this.crowd(dt);
    if (this.quiet.on && this.job !== 'quiet') this.quiet.update(dt, [], null);
    if (!this.on) {
      this.point(dt);
      if (this.job === 'ready' && this.h.nav.ready) this.sneak();
      return;
    }
    this.roll(dt);
    if (!this.crew.length) {
      this.stop();
      return;
    }
    if (this.care(dt)) return;
    this.seconds += dt;
    if (this.job === 'quiet' && !this.unnoticed(dt)) return;
    this.runDrill(dt);
    this.spin(dt);
    if (press && this.hack) this.stab(this.hack.needle);
    if (this.job === 'inside') this.siege(dt);
    else if (this.job === 'quiet') this.slip();
    else this.getaway(dt);
  }

  /** The rings of light, the holdalls on the floor, and the marks over anyone who needs help. */
  private show(): void {
    const me = this.mine;
    let k = 0;
    if (this.on && me) for (const c of this.crew) {
      if (c === me || c.down < 0) continue;
      const s = this.helps[k++];
      if (!s) break;
      s.position.copy(c.you.at).setY(c.you.at.y + 1.7);
      s.material.opacity = 0.65 + 0.35 * Math.sin(this.time * (c.down < 12 ? 11 : 5));
      s.visible = true;
    }
    for (; k < this.helps.length; k++) this.helps[k]!.visible = false;
    this.bags.forEach((b, i) => {
      const m = (this.holdalls[i] ??= this.spare());
      m.position.set(b.at.x, b.at.y + 0.17, b.at.z);
      m.rotation.y = b.id * 1.7;
      m.visible = true;
    });
    for (let i = this.bags.length; i < this.holdalls.length; i++) this.holdalls[i]!.visible = false;
    if (this.job === 'away' && me) this.h.props.drop.visible = !this.h.police.starsOf(me.n);
  }
  private spare(): Mesh {
    const m = holdall();
    this.h.scene.add(m);
    return m;
  }

  /** What anyone looking would make of them. */
  private prowler(c: Crook): Prowler {
    return { ...c.you, n: c.n, aiming: c.you.aiming && c.you.walking, busy: c.busy };
  }

  /** Inside as a customer, with the gun under your coat: true while your hands should look empty (`was`: they did a moment ago). */
  conceals(was: boolean): boolean {
    const me = this.mine;
    if (this.job !== 'quiet' || !me) return false;
    const { you } = me;
    return !you.aiming && inBank(you.at.x, you.at.z, was ? 1.5 : 0) && this.quiet.allowed(this.prowler(me));
  }

  /** Still quiet? False when it's just stopped being. */
  private unnoticed(dt: number): boolean {
    for (const f of this.faces) {
      if (f.dead || f.p.alive) continue;
      f.dead = true;
      this.harmed++;
      if (!f.staff) this.quiet.hurt(f.p.at);
    }
    // Somebody it happened in front of.
    const me = this.mine;
    const why = this.quiet.update(dt, this.crew.filter((c) => c.standing).map((c) => this.prowler(c)), me?.standing ? this.prowler(me) : null);
    if (why || this.quiet.heldUp) {
      this.goLoud(why ?? '');
      return false;
    }
    this.point(dt);
    this.spy();
    return this.job === 'quiet';
  }

  /** The keycard, when you clap eyes on it. */
  private spy(): void {
    const you = this.h.you();
    if (typeof this.card !== 'number' || this.cardSeen || !this.mine) return;
    const { card } = this.h.props;
    to.copy(card.position).setY(card.position.y + 0.12).sub(you.eye);
    const d = to.length();
    if (d > 9 || to.dot(you.look) / d < 0.9 || this.h.sight(you.eye, to.divideScalar(d), Math.max(0, d - 0.3)) !== null) return;
    if (this.guest) this.h.send({ t: 'bk-see' });
    else this.seen(this.mine);
    this.cardSeen = true;
  }
  private seen(by: Crook): void {
    if (typeof this.card !== 'number' || this.cardSeen) return;
    this.cardSeen = true;
    this.say(null, `${this.crew.length > 1 ? `P${by.n}’S FOUND THE KEYCARD` : 'THE KEYCARD'}\n${BANK_CARDS[this.card]!.name.toUpperCase()}`, 2.5);
  }

  /** Nobody on their feet still in there (and nobody lying in there who could yet be fetched)? */
  private out(): boolean {
    const up = this.crew.filter((c) => c.standing);
    if (up.some((c) => inBank(c.you.at.x, c.you.at.z, 3))) return false;
    return !this.crew.some((c) => c.down >= 0 && inBank(c.you.at.x, c.you.at.z, 3)) || up.every((c) => Math.hypot(c.you.at.x - BANK.x, c.you.at.z - BANK.z) > 40);
  }
  private get carried(): boolean {
    return this.crew.some((c) => c.standing && c.lots);
  }
  /** Has everyone given up on it: that far off, with nobody who might yet be back? */
  private gone(m: number): boolean {
    return this.crew.every((c) => c.nicked || (c.standing && Math.hypot(c.you.at.x - BANK.x, c.you.at.z - BANK.z) > m));
  }

  /** Quiet: out with something in the bag, or given up on it. */
  private slip(): void {
    if (!this.out()) return;
    if (this.carried) this.leave();
    else if (this.gone(120)) {
      this.say(null, 'JOB’S OFF', 2.5);
      this.finish();
    }
  }

  /** The needle on the keypad. */
  private spin(dt: number): void {
    const k = this.pad;
    if (!k) return;
    const c = this.crew.find((x) => x.n === k.who);
    if (!c || !c.standing || c.you.at.distanceTo(place(...BANK_SPOTS.keypad)) > (c === this.mine ? 1.6 : 2.4)) {
      if (!this.guest) this.pad = null;
      if (c && !this.guest) this.say(c, 'YOU LEFT THE KEYPAD', 1.5);
      this.tellIn = 0;
      return;
    }
    k.needle = (k.needle + k.dir * k.speed * dt + 720) % 360;
  }

  /** Host: the button's just gone down with the needle there. */
  private stab(needle: number): void {
    const k = this.pad!;
    const by = this.crew.find((x) => x.n === k.who)!;
    const c = HEIST.quiet.hack;
    this.tellIn = 0;
    k.needle = needle;
    // (A few degrees' grace either side: a press takes a moment to arrive.)
    const off = Math.abs(((k.needle - k.green + 540) % 360) - 180);
    if (off <= c.green / 2 + 6) {
      k.done++;
      this.say(by, '', 0, 'click');
      if (k.done >= k.code.length) {
        this.pad = null;
        this.cracked = true;
        this.openVault();
        if (this.job === 'quiet') this.quiet.hear(place(...BANK_SPOTS.keypad), HEIST.quiet.hear.vault, by.n);
        return;
      }
      k.dir = -k.dir;
      k.speed *= c.quicker;
      k.green = (k.green + 100 + Math.random() * 160) % 360;
      return;
    }
    this.say(by, '', 0, 'miss');
    k.done = Math.max(0, k.done - 1);
    if (this.job === 'quiet') this.quiet.hear(place(...BANK_SPOTS.keypad), HEIST.quiet.hear.keypad, by.n);
    if (++k.slips < c.slips) return;
    this.pad = null;
    this.padDead = true;
    if (this.job === 'quiet') this.goLoud('THE KEYPAD’S LOCKED UP AND CALLED IT IN');
    else {
      this.say(null, 'THE KEYPAD’S LOCKED UP\nIT’LL HAVE TO BE THE DRILL', 3);
      this.alarm('THE KEYPAD’S CALLED IT IN');
    }
  }

  private get opened(): boolean {
    return this.cracked || !!this.drill?.done;
  }

  private openVault(): void {
    this.h.doors.lock(this.vault, false);
    this.h.moveDoor(this.vault, true);
    this.tools();
    this.tellIn = 0;
    this.say(null, 'THE VAULT’S OPEN\nFILL YOUR BAG', 3.5, 'open');
  }

  /** The drill as it stands. */
  private tools(): void {
    const { props } = this.h;
    const d = this.opened ? null : this.drill;
    props.drill.visible = !!d;
    props.drillJam.visible = !!d?.jammed;
    props.drillRun.visible = !!d && !d.jammed;
  }

  /** A gun held on somebody in the bank: that's how it starts. */
  private point(dt: number): void {
    const you = this.h.you();
    if (!you.walking || !you.alive || !you.aiming || !inBank(you.at.x, you.at.z)) {
      this.pointing = 0;
      return;
    }
    const hush = this.job === 'quiet';
    // Quiet, a gun at a guard's back is your business: it's when the staff see it that it's a hold-up.
    const on = hush
      ? this.faces.some((f) => f.p.alive && this.covered(f.p, you, 0.965, 14) && facing(f.p, you.at) < 100)
      : this.staffed.some((p) => p.alive && !p.held && this.covered(p, you, 0.965, 14));
    this.pointing = on ? this.pointing + dt : Math.max(0, this.pointing - dt);
    if (this.pointing < HEIST.drawSec) return;
    this.pointing = -4; // don't go on about it
    if (this.guest) this.h.send({ t: 'bk-pt' });
    else this.stickUp(this.h.me());
  }
  private stickUp(n: number): void {
    if (this.job === 'quiet') {
      if (!this.crew.some((c) => c.n === n)) this.join(n);
    } else if (this.job === 'off') {
      if (this.refuse(n)) return;
      if (this.dirty) this.reopen();
      this.enlist(n);
    } else return;
    this.goLoud();
  }

  /** Is that person in front of your gun, with nothing between? */
  private covered(p: Person, you: You, dot: number, reach: number): boolean {
    p.chest(to);
    if (Math.abs(p.at.y - you.at.y) > 2) return false;
    to.sub(you.eye);
    const d = to.length();
    if (d > reach || to.dot(you.look) / d < dot) return false;
    const hit = this.h.sight(you.eye, to.divideScalar(d), d - 0.4);
    return hit === null;
  }

  private crowd(dt: number): void {
    const c = HEIST.crowd;
    const guns = this.crew.filter((x) => x.standing && x.you.aiming);
    for (const f of this.faces) {
      const p = f.p;
      if (f.dead || f.gone) continue;
      if (!p.alive) {
        f.dead = true;
        p.cower = false;
        if (this.on) this.harmed++;
        continue;
      }
      if (f.way) {
        this.run(f, dt);
        continue;
      }
      if (!this.on) {
        // It's over: up they get, slowly.
        if ((f.fear -= dt) < 0) {
          p.cower = false;
          p.handsUp = 0;
        }
        continue;
      }
      if (guns.some((x) => this.covered(p, x.you, 0.8, c.reach))) f.fear = Math.max(f.fear, c.fearSec * (0.8 + Math.random() * 0.4));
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
      if (this.on && !this.alarmed) this.alarm('SOMEONE GOT OUT AND CALLED THE POLICE');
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

  private runDrill(dt: number): void {
    const d = this.drill;
    if (!d || d.done || this.cracked) return;
    const total = this.rules.drillSec;
    if (!d.jammed) {
      d.t += dt;
      if (d.jams.length && d.t > d.jams[0]! * total) {
        d.jams.shift();
        d.jammed = true;
        this.tellIn = 0;
        this.say(null, 'THE DRILL’S JAMMED', 2.5, 'jam');
      }
    }
    this.tools();
    if (d.t < total) return;
    d.done = true;
    this.openVault();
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

  /** What `c` could put their hands on. `slack`: metres of grace for somebody who's a moment away down the wire. */
  private reach(c: Crook | undefined = this.mine, slack = 0): Reach | null {
    if (!this.on || !c || !c.standing) return null;
    const { you } = c;
    if (!you.walking || !you.alive) return null;
    const near = (p: Vector3, r: number) => Math.abs(p.y - you.at.y) < 1.4 && Math.hypot(p.x - you.at.x, p.z - you.at.z) < r + slack;
    const d = this.drill;
    const no = Infinity;
    if (this.pad?.who === c.n) return { what: 'hack', text: 'STOP IT IN THE GREEN', need: no };
    // Somebody on the floor comes before anything.
    for (const m of this.crew) if (m !== c && m.down >= 0 && near(m.you.at, HEIST.crew.reviveReach)) return { what: `up${m.n}`, text: `HOLD TO GET P${m.n} UP`, need: HEIST.crew.reviveSec };
    for (const b of this.bags) {
      if (!near(b.at, 1.4)) continue;
      if (c.second) return { what: 'full', text: 'TWO BAGS IS ALL YOU CAN CARRY', need: no };
      return { what: `bag${b.id}`, text: `HOLD TO PICK UP THE BAG  ${money(b.value)}`, need: 0.7 };
    }
    if (this.job === 'away') return null;
    if (!this.opened && !this.padDead && !d && near(place(...BANK_SPOTS.keypad), 0.95)) {
      if (this.pad) return { what: 'none', text: `P${this.pad.who}’S ON THE KEYPAD`, need: no };
      return this.card === 'yours' ? { what: 'swipe', text: 'HOLD TO USE THE KEYCARD', need: HEIST.quiet.swipeSec } : { what: 'none', text: 'THE KEYPAD WANTS THE MANAGER’S KEYCARD', need: no };
    }
    const w = this.job === 'quiet' ? this.sly(you.at, near, slack) : null;
    if (w) return w;
    if (typeof this.card === 'number' && !d && near(place(...BANK_CARDS[this.card]!.stand), 1.25)) return { what: 'card', text: 'HOLD TO TAKE THE KEYCARD', need: HEIST.quiet.takeSec };
    if (!this.opened && near(place(...BANK_SPOTS.drill), 1.7)) {
      if (!d) return { what: 'drill', text: this.job === 'quiet' ? 'HOLD TO SET UP THE DRILL (LOUD)' : 'HOLD TO SET UP THE DRILL', need: HEIST.drill.setupSec };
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
    if (c.kg + best.kg > HEIST.bag.max) return { what: 'full', text: `NO ROOM FOR THE ${l.label}`, need: Infinity };
    return { what: `lot${this.lots.indexOf(best)}`, text: `HOLD TO ${best.kind === 'box' ? 'FORCE THE BOX' : `BAG THE ${l.label}`}  ${best.kg} KG`, need: l.sec };
  }

  /** What there is to do while nobody's looking: locks, the camera desk, the manager's belt. */
  private sly(me: Vector3, near: (p: Vector3, r: number) => boolean, slack: number): Reach | null {
    const c = HEIST.quiet;
    for (const i of this.outer) {
      const at = this.h.doors.centre(i);
      if (this.h.doors.isLocked(i) && Math.abs(at.y - me.y - 1.1) < 1.3 && this.h.doors.gap(i, me) < 1.1 + slack) return { what: `pick${i}`, text: 'HOLD TO PICK THE LOCK', need: c.pickSec };
    }
    if (!this.quiet.camerasOff && near(place(...BANK_SPOTS.console), 1.1)) return { what: 'switch', text: 'HOLD TO SWITCH THE CAMERAS OFF', need: c.switchSec };
    if (this.card === 'manager') {
      const m = this.faces.find((f) => f.p.post.kind === 'guard' && f.p.post.wear === 'manager');
      if (m && near(m.p.at, 1.35)) return { what: 'card', text: m.p.alive ? 'HOLD TO LIFT HIS KEYCARD' : 'HOLD TO TAKE HIS KEYCARD', need: c.liftSec };
    }
    return null;
  }

  private hold(dt: number, using: boolean, me: Crook): void {
    const w = using ? this.reach(me) : null;
    if (!w || w.need === Infinity || me.you.aiming) {
      this.holding = null;
      return;
    }
    if (this.holding?.what !== w.what) this.holding = { what: w.what, t: 0, need: w.need };
    this.holding.t += dt;
    if (this.holding.t < w.need) return;
    this.holding = null;
    if (this.guest) {
      // For the host to say yes to. (Not asked again till it's had the chance.)
      if (this.time < me.did) return;
      me.did = this.time + 0.5;
      this.report();
      this.h.send({ t: 'bk-do', w: w.what });
    } else this.does(me, w.what);
  }

  /** Host: they've finished with their hands on that. */
  private does(c: Crook, what: string): void {
    this.tellIn = 0;
    const total = this.rules.drillSec;
    if (what === 'card') {
      this.card = 'yours';
      this.h.props.card.visible = false;
      this.say(null, `${this.crew.length > 1 ? `P${c.n}’S` : 'YOU’VE'} GOT THE KEYCARD\nNOW THE KEYPAD BY THE VAULT`, 3, 'bag');
    } else if (what === 'switch') {
      this.quiet.camerasOff = true;
      this.say(null, 'CAMERAS OFF', 2, 'click');
    } else if (what.startsWith('pick')) {
      const i = Number(what.slice(4));
      this.h.doors.lock(i, false);
      this.h.moveDoor(i, true);
      this.say(c, '', 0, 'click');
    } else if (what === 'swipe') {
      const k = HEIST.quiet.hack;
      this.pad = { who: c.n, code: Array.from({ length: this.rules.digits }, () => Math.floor(Math.random() * 10)), done: 0, needle: 0, dir: 1, speed: k.speed * this.rules.sharp, green: rand(120, 260), slips: 0 };
      this.say(c, '', 0, 'click');
    } else if (what === 'drill') {
      if (this.job === 'quiet') this.goLoud();
      const { clear } = HEIST.drill;
      const n = this.rules.jams;
      // One somewhere in each stretch of the job.
      const jams = Array.from({ length: n }, (_, i) => clear + ((i + rand(0.2, 0.9)) / n) * (1 - 2 * clear));
      this.drill = { t: 0, jams, jammed: false, done: false };
      this.tools();
      this.say(null, `DRILLING: ABOUT ${Math.round(total)} SECONDS\nIT’LL JAM. BE HERE WHEN IT DOES`, 3.5);
      // It makes a racket: nobody sleeps through that.
      if (!this.alarmed) this.alarm('THE DRILL’S SET OFF THE ALARM');
    } else if (what === 'unjam') {
      this.drill!.jammed = false;
      this.say(c, '', 0, 'bag');
    } else if (what.startsWith('up')) {
      const m = this.crew.find((x) => x.n === Number(what.slice(2)));
      if (!m || m.down < 0) return;
      m.down = -1;
      if (m === this.mine) this.h.up(true);
      else this.h.send({ t: 'bk-up', to: m.n });
      this.say(c, `P${m.n}’S BACK UP`, 2, 'bag');
    } else if (what.startsWith('bag')) {
      const i = this.bags.findIndex((b) => b.id === Number(what.slice(3)));
      const b = this.bags[i];
      if (!b) return;
      this.bags.splice(i, 1);
      if (c.lots) c.second = true;
      c.give(...b.takes);
      this.say(c, `+${money(b.value)}  BAG`, 1.4, 'bag');
    } else if (what.startsWith('lot')) {
      const l = this.lots[Number(what.slice(3))];
      if (!l || l.gone) return;
      this.clear(l);
      c.give({ value: l.value, kg: l.kg, n: 1, owed: this.crew.map((x) => x.n) });
      this.say(c, `+${money(l.value)}  ${HEIST.loot[l.kind].label}`, 1.4, 'bag');
    }
  }
  private clear(l: Lot): void {
    l.gone = true;
    l.show.visible = false;
    if (l.after) l.after.visible = true;
  }

  private siege(dt: number): void {
    const { police } = this.h;
    const cfg = HEIST.police;
    if (this.alarmed) {
      this.alarmFor += dt;
      if (this.pushing > 0) {
        this.pushing += dt;
        if ((this.pushing > 8 && police.stormers <= 1) || this.pushing > cfg.longestSec) {
          this.pushing = 0;
          this.waveIn = this.rules.lullSec;
          this.tellIn = 0;
          police.standDown();
          this.say(null, 'THEY’RE PULLING BACK\nMAKE THE MOST OF IT', 2.5);
        }
      } else if (police.bank?.ready && (this.waveIn -= dt) <= 0) this.push();
    } else if ((this.told += dt) > 14 && police.guardsLeft > 0) {
      this.alarm('A GUARD’S RADIOED FOR HELP');
    }
    // Everyone outside, with something in a bag: you're away.
    if (!this.out()) return;
    if (this.carried) this.leave();
    else if (this.gone(90) && !this.bags.length) this.end(false, 'YOU LEFT WITH NOTHING');
  }

  private push(): void {
    const { police } = this.h;
    const cfg = HEIST.police;
    const more = this.crew.length - 1;
    const last = cfg.waves.length - 1;
    const w = cfg.waves[Math.min(this.waveNo, last)]!;
    const n = Math.min(this.rules.atOnce + more * HEIST.crew.moreAtOnce, Math.round((w.n + Math.max(0, this.waveNo - last) * cfg.more) * this.rules.waveScale * (1 + more * HEIST.crew.morePolice))) - police.stormers;
    this.waveNo++;
    this.pushing = 0.01;
    this.waveIn = 0;
    this.tellIn = 0;
    // Each push brings the next lot of units, whatever's gone on in here.
    this.capStars(w.stars);
    for (const c of this.crew) if (w.stars > police.starsOf(c.n)) police.setStars(c.n, w.stars);
    police.storm(Array.from({ length: Math.max(0, n) }, (_, i): UnitKind => w.kinds[i % w.kinds.length]!), this.rules.gapSec);
    this.say(null, `THEY’RE COMING IN\nWAVE ${this.waveNo}`, 2.5, 'wave');
  }

  private leave(): void {
    this.job = 'away';
    this.holding = this.pad = null;
    this.tellIn = 0;
    this.unlock();
    const { police } = this.h;
    police.deaf = false;
    police.siege = null;
    police.standDown();
    police.guardsStay();
    this.capStars(HEIST.police.maxStars);
    if (this.clean) {
      const [a, b] = HEIST.quiet.foundSec;
      this.foundIn = rand(a, b);
    } else for (const c of this.crew) if (c.standing && police.starsOf(c.n) < HEIST.police.escapeStars) police.setStars(c.n, this.alarmed ? HEIST.police.escapeStars : 1);
    this.headFor(Math.floor(Math.random() * DROPS.length));
    const bag = this.crew.length > 1 ? 'BAGS' : 'BAG';
    this.say(null, this.clean ? `OUT, AND NOBODY KNOWS\nGET THE ${bag} TO ${this.drop!.name}` : `LOSE THE POLICE\nTHEN GET THE ${bag} TO ${this.drop!.name}`, 5);
  }

  private headFor(i: number): void {
    this.drop = DROPS[i] ?? DROPS[0];
    this.dropAt.set(this.drop.x, footHeight(this.drop.x, this.drop.z), this.drop.z);
    this.h.props.drop.position.copy(this.dropAt);
    if (this.mine) this.h.goTo(this.drop);
  }

  /** Where the bag's to go, once you're away. */
  get dropOff(): Vector3 | null {
    return this.phase === 'away' && this.drop ? this.dropAt : null;
  }

  private getaway(dt: number): void {
    const { police } = this.h;
    if (this.foundIn > 0 && (this.foundIn -= dt) <= 0) {
      for (const c of this.crew) police.setStars(c.n, Math.max(police.starsOf(c.n), HEIST.quiet.foundStars));
      this.tellIn = 0;
      this.say(null, 'THEY’VE FOUND THE VAULT\nSHAKE OFF THE POLICE', 4, 'alarm');
    }
    for (const b of this.bags) b.left -= dt;
    this.bags = this.bags.filter((b) => b.left > 0);
    for (const c of this.crew) {
      const p = c.you.at;
      if (!c.standing || !c.lots || Math.hypot(p.x - this.dropAt.x, p.z - this.dropAt.z) > HEIST.dropReach || Math.abs(p.y - this.dropAt.y) > 5) continue;
      if (!police.starsOf(c.n)) {
        const { value } = c;
        this.got.push(...c.empty());
        this.gotValue += value;
        this.tellIn = 0;
        if (this.crew.length > 1) this.say(null, `P${c.n} HANDED OVER ${money(value)}`, 3, 'bag');
      } else if (this.time - c.did > 4) {
        c.did = this.time;
        this.say(c, 'NOT WITH THE POLICE ON YOU\nLOSE THEM FIRST', 2.5);
      }
    }
    // That's everyone's in (or as much as there's ever going to be).
    if (this.crew.some((c) => c.lots && !c.dead) || this.bags.length) return;
    if (this.got.length) this.end(true, 'CLEAN GETAWAY');
    else this.end(false, 'THE MONEY’S GONE');
  }

  // ------------------------------------------------------------ the rest of the room

  /** You've joined somebody's room, or come back to your own world: this bank as it was. */
  private swap(): void {
    if (!this.guest) this.stop();
    else {
      this.settle();
      this.job = 'off';
      this.crew = [];
      this.pad = null;
      this.unlock();
    }
    this.guest = this.h.guest();
    if (this.dirty) this.reopen();
    if (!this.guest) this.h.doors.lock(this.vault, true);
    this.id = 0;
    if (this.guest) this.h.send({ t: 'bk-hi' });
  }

  /** Host: how it all stands, a few times a second; and where the bank's people are. */
  private tell(dt: number): void {
    const busy = this.on || this.job === 'ready';
    if ((this.tellIn -= dt) <= 0) {
      this.tellIn = busy ? 0.2 : 3;
      const d = this.drill;
      const k = this.pad;
      const msg: Message = {
        t: 'bk-st', id: this.dirty ? this.id : 0, j: PHASES.indexOf(this.job), d: this.difficulty, cd: Math.ceil(this.cooldown),
        k: [...this.outer, this.vault].map((i) => (this.h.doors.isLocked(i) ? 1 : 0)),
        m: this.crew.map((c) => [c.n, c.kg, c.value, c.lots, r2(c.down), (c.dead ? 1 : 0) + (c.nicked ? 2 : 0) + (c.second ? 4 : 0)]),
      };
      if (this.dirty) Object.assign(msg, {
        a: this.alarmed ? 1 : 0, af: r2(this.alarmFor), w: r2(this.waveIn), p: this.pushing > 0 ? 1 : 0, n: this.waveNo,
        dr: d ? [r2(d.t), d.jammed ? 1 : 0, d.done ? 1 : 0] : 0, cr: (this.cracked ? 1 : 0) + (this.padDead ? 2 : 0),
        c: this.card === 'yours' ? -1 : this.card === 'manager' ? -2 : this.card, cs: this.cardSeen ? 1 : 0,
        hk: k ? { ...k, needle: r2(k.needle), speed: r2(k.speed), green: r2(k.green) } : 0,
        g: this.lots.map((l) => (l.gone ? '1' : '0')).join(''),
        b: this.bags.map((b) => [b.id, r2(b.at.x), r2(b.at.y), r2(b.at.z), b.value]),
        o: this.drop ? DROPS.indexOf(this.drop) : -1, f: r2(this.foundIn), u: this.clean ? 1 : 0, v: this.gotValue,
      });
      if (this.dirty && this.quiet.on) Object.assign(msg, { q: this.quiet.pack(), qw: this.quiet.watch.map((x) => this.staffed.indexOf(x.p)) });
      if (this.dirty && this.full) {
        msg.L = this.lots.map((l) => [KINDS.indexOf(l.kind), l.i, l.value]);
        this.sent.length = 0;
        this.full = false;
      }
      this.h.send(msg);
    }
    if (!this.dirty || (this.peopleIn -= dt) > 0) return;
    this.peopleIn = 0.125;
    const out: number[][] = [];
    this.staffed.forEach((p, i) => {
      const how = POSES.indexOf(p.staged ?? '') + (p.cower ? 8 : 0) + (p.handsUp > 0 ? 16 : 0) + (p.panicking ? 32 : 0) + (this.stowed.has(p) || this.faces.some((f) => f.p === p && f.gone) ? 64 : 0);
      const row = [i, r2(p.at.x), r2(p.at.y), r2(p.at.z), Math.round(p.facing), how];
      const key = row.join();
      if (this.sent[i] === key) return;
      this.sent[i] = key;
      out.push(row);
    });
    if (out.length) this.h.send({ t: 'bk-pp', id: this.id, p: out });
  }

  /** Guest: whether you're upright, which way you're looking, and what your hands are up to. */
  private report(): void {
    const me = this.mine!;
    const y = me.you;
    this.meIn = 0.12;
    this.h.send({
      t: 'bk-me', e: [r2(y.eye.x), r2(y.eye.y), r2(y.eye.z)], l: [r2(y.look.x), r2(y.look.y), r2(y.look.z)], v: r2(y.speed),
      f: (y.walking ? 1 : 0) + (y.alive ? 2 : 0) + (y.aiming ? 4 : 0) + (y.crouched ? 8 : 0) + (y.running ? 16 : 0) + (me.busy ? 32 : 0),
    });
  }

  /** A message about the bank from somebody in the room. */
  fromRoom(msg: Message, from: number): void {
    if (this.h.guest() !== this.guest) this.swap();
    if (this.guest) this.fromHost(msg);
    else this.fromGuest(msg, from);
  }

  /** Host: what a guest says they've done. Whether it counts is decided here. */
  private fromGuest(msg: Message, n: number): void {
    const c = this.crew.find((x) => x.n === n);
    const where = this.h.where(n);
    const inside = !!where && inBank(where.at.x, where.at.z, 3);
    switch (msg.t) {
      case 'bk-hi':
        this.full = true;
        this.tellIn = 0;
        // A menu job's for the whole room, so somebody who's just turned up is in it: over the road, empty-handed.
        if (this.everyone && !c && !this.quit.has(n) && (this.job === 'quiet' || this.job === 'inside')) this.muster(this.join(n), this.crew.length - 1);
        return;
      case 'bk-ask':
        if (this.job !== 'off') {
          // Back in on it, if they'd dropped out.
          this.quit.delete(n);
          if (!c && (this.job === 'quiet' || this.job === 'inside')) this.muster(this.join(n), this.crew.length - 1);
          else this.h.send({ t: 'bk-ev', to: n, m: c ? 'YOU’RE ALREADY ON IT' : 'TOO LATE: THEY’RE AWAY', s: 2.5, x: '', any: 1 });
        } else if (this.h.busy()) this.h.send({ t: 'bk-ev', to: n, m: 'P1’S IN THE MIDDLE OF SOMETHING', s: 2.5, x: '', any: 1 });
        else if (!this.refuse(n)) this.prepare(msg.d === 'hard' ? 'hard' : 'normal');
        return;
      case 'bk-pt':
        if (inside && where.onFoot) this.stickUp(n);
        return;
      case 'bk-ns': {
        const p = vec(msg.a);
        if (p && inside && where.onFoot && p.distanceTo(where.at) < 6) this.heard(p, msg.q === 1, n);
        return;
      }
      case 'bk-cam':
        if (this.job === 'quiet' && inside) this.quiet.smash(Number(msg.i));
        return;
    }
    if (!c) return;
    switch (msg.t) {
      case 'bk-me': {
        const y = c.you;
        const e = vec(msg.e);
        const l = vec(msg.l);
        const f = Number(msg.f) || 0;
        if (e && e.distanceTo(y.at) < 12) y.eye.copy(e);
        if (l && l.lengthSq() > 0.5) y.look.copy(l).normalize();
        y.speed = Math.max(0, Math.min(12, Number(msg.v) || 0));
        y.walking = (f & 1) > 0;
        y.alive = (f & 2) > 0;
        y.aiming = (f & 4) > 0;
        y.crouched = (f & 8) > 0;
        y.running = (f & 16) > 0;
        c.busy = (f & 32) > 0;
        return;
      }
      case 'bk-do': {
        // Is that really in reach, and have they had the time?
        const w = String(msg.w);
        const can = w.startsWith('lot') ? this.lotFor(c, w) : this.reach(c, 0.8);
        if (!can || can.what !== w || can.need === Infinity || this.time - c.did < can.need * 0.75) return;
        c.did = this.time;
        this.does(c, w);
        return;
      }
      case 'bk-pr': {
        const k = this.pad;
        const a = Number(msg.a);
        // The needle's a moment behind on their screen: believe them, within reason.
        if (k?.who === n && Number.isFinite(a) && Math.abs(((a - k.needle + 540) % 360) - 180) < 100) this.stab(((a % 360) + 360) % 360);
        return;
      }
      case 'bk-see':
        if (this.job === 'quiet') this.seen(c);
        return;
      case 'bk-dn':
        if (this.on) this.floor(c);
        return;
      case 'bk-nk':
        this.nick(c, 'YOU WERE ARRESTED');
        return;
      case 'bk-out':
        this.leaver(n);
    }
  }
  /** Can they have that one? (They might be stood between two, so it's asked for by name.) */
  private lotFor(c: Crook, what: string): Reach | null {
    const l = this.lots[Number(what.slice(3))];
    if (!l || l.gone || !this.on || this.job === 'away' || !c.standing || !c.you.walking || (l.kind !== 'counted' && !this.opened)) return null;
    if (Math.abs(l.at.y - c.you.at.y) > 1.6 || Math.hypot(l.at.x - c.you.at.x, l.at.z - c.you.at.z) > 2.2 || c.kg + l.kg > HEIST.bag.max) return null;
    return { what, text: '', need: HEIST.loot[l.kind].sec };
  }

  /** Guest: how the host has it. */
  private fromHost(msg: Message): void {
    const me = this.h.me();
    const to = Number(msg.to) || 0;
    if (to && to !== me) return;
    switch (msg.t) {
      case 'bk-st':
        this.adopt(msg);
        return;
      case 'bk-pp':
        if (Number(msg.id) !== this.id || !Array.isArray(msg.p)) return;
        for (const row of msg.p as number[][]) if (Array.isArray(row) && row.length === 6 && row.every(Number.isFinite)) this.goals[row[0]!] = row;
        return;
      case 'bk-ev': {
        if (msg.x === 'shout') {
          const p = vec(msg.a);
          if (p) this.h.shout(p);
          return;
        }
        if (!this.mine && msg.any !== 1) return;
        if (msg.m) this.h.flash(String(msg.m).slice(0, 160), Math.min(6, Number(msg.s) || 2));
        if (msg.x) this.h.sound(String(msg.x) as HeistSound);
        return;
      }
      case 'bk-go':
        this.h.muster(Number(msg.i) || 0);
        return;
      case 'bk-up':
        if (this.mine) this.mine.down = -1;
        this.h.up(true);
        return;
      case 'bk-bo':
        if (this.mine) this.mine.down = -1;
        this.h.bledOut();
        return;
      case 'bk-end': {
        const r = msg.r as HeistResult | undefined;
        // (Once for each job: the same one twice pays nothing.)
        if (!r || !this.mine || Number(msg.id) !== this.id || this.job === 'off') return;
        this.settle();
        this.job = 'off';
        this.crew = [];
        this.over({ ...r, crew: Array.isArray(r.crew) ? r.crew : [] });
      }
    }
  }

  private adopt(s: Message): void {
    const id = Number(s.id) || 0;
    if (id !== this.id) {
      if (id && !Array.isArray(s.L)) {
        this.h.send({ t: 'bk-hi' });
        return;
      }
      if (this.dirty) this.reopen();
      this.id = id;
      if (id) {
        this.dirty = true;
        for (const p of this.staffed) p.revive();
        this.clearProps();
        this.gather();
        this.lots = (s.L as number[][]).flatMap(([k = 0, i = 0, value = 0]) => this.lot(KINDS[k] ?? 'cash', i, value));
      }
    }
    const was = this.job;
    const mine = this.mine;
    this.job = PHASES[Number(s.j)] ?? 'off';
    this.difficulty = s.d === 'hard' ? 'hard' : 'normal';
    this.cooldown = Number(s.cd) || 0;
    [...this.outer, this.vault].forEach((i, k) => this.h.doors.lock(i, (s.k as number[])[k] === 1));
    // Who's in on it.
    const rows = (s.m as number[][]).filter(([n]) => !(n === this.h.me() && this.time < this.outTill));
    this.crew = rows.map(([n = 0, kg = 0, value = 0, lots = 0, down = -1, f = 0]) => {
      const c = this.crew.find((x) => x.n === n) ?? new Crook(n);
      Object.assign(c, { kg, value, lots, dead: (f & 1) > 0, nicked: (f & 2) > 0, second: (f & 4) > 0 });
      // (You know you've gone down before they do.)
      if (c !== mine || down >= 0) c.down = down;
      return c;
    });
    if (mine && !this.mine) this.settle();
    if (!id) return;
    this.alarmed = s.a === 1;
    this.alarmFor = Number(s.af) || 0;
    this.waveIn = Number(s.w) || 0;
    this.pushing = s.p === 1 ? 1 : 0;
    this.waveNo = Number(s.n) || 0;
    const d = s.dr as number[] | 0;
    this.drill = d ? { t: d[0]!, jams: [], jammed: d[1] === 1, done: d[2] === 1 } : null;
    this.cracked = (Number(s.cr) & 1) > 0;
    this.padDead = (Number(s.cr) & 2) > 0;
    const card = Number(s.c);
    this.card = card === -1 ? 'yours' : card === -2 ? 'manager' : card;
    this.cardSeen = this.cardSeen && was === 'quiet' ? true : s.cs === 1;
    this.layCard();
    // The keypad: your own needle's the one you're watching, till something about it changes.
    const k = s.hk as Hack | 0;
    if (!k) this.pad = null;
    else if (this.pad?.who !== k.who || this.pad.done !== k.done || this.pad.slips !== k.slips || this.pad.green !== k.green) this.pad = k;
    const gone = String(s.g);
    this.lots.forEach((l, i) => gone[i] === '1' && !l.gone && this.clear(l));
    this.bags = (s.b as number[][]).map(([b = 0, x = 0, y = 0, z = 0, value = 0]) => ({ id: b, at: new Vector3(x, y, z), value, takes: [], kg: 0, n: 0, left: 1 }));
    this.foundIn = Number(s.f) || 0;
    this.clean = s.u === 1;
    this.gotValue = Number(s.v) || 0;
    this.tools();
    if (this.job === 'away' && (was !== 'away' || !this.drop)) this.headFor(Number(s.o));
    else if (this.job !== 'away') this.drop = null;
    const q = s.q as ReturnType<Quiet['pack']> | undefined;
    if (!q) {
      if (this.quiet.on) this.quiet.end();
    } else {
      if (!this.quiet.on) this.quiet.begin((s.qw as number[]).flatMap((i) => this.staffed[i] ?? []), this.rules, true);
      this.quiet.follow(q);
    }
  }

  /** Guest, every frame: carry it all on between one word from the host and the next. */
  private along(dt: number, press: boolean, you: You): void {
    for (const c of this.crew) if (c.down > 0) c.down = Math.max(0, c.down - dt);
    if (this.foundIn > 0) this.foundIn = Math.max(0.01, this.foundIn - dt);
    if (this.alarmed && this.job === 'inside') {
      this.alarmFor += dt;
      if (!this.pushing) this.waveIn = Math.max(0, this.waveIn - dt);
    }
    if (this.on && this.drill && !this.drill.jammed && !this.drill.done) this.drill.t = Math.min(this.rules.drillSec, this.drill.t + dt);
    this.people(dt);
    const me = this.mine;
    if (this.quiet.on) this.quiet.update(dt, [], this.job === 'quiet' && me?.standing ? this.prowler(me) : null);
    if (this.job === 'off' || this.job === 'quiet') this.point(dt);
    if (this.job === 'quiet') this.spy();
    this.spin(dt);
    const k = this.hack;
    if (press && k) this.h.send({ t: 'bk-pr', a: r2(k.needle) });
    if (!me || !this.on) return;
    // (Dead or alive goes straight away.)
    if ((this.meIn -= dt) <= 0 || you.alive === me.dead) if (this.meIn < 0.08) this.report();
  }

  /** Guest: the bank's people, walked to where the host has them. */
  private people(dt: number): void {
    if (!this.dirty) return;
    this.staffed.forEach((p, i) => {
      const g = this.goals[i];
      if (!g || !p.alive) return;
      const [, x = 0, y = 0, z = 0, heading = 0, how = 0] = g;
      if (how & 64) {
        p.panicking = false;
        p.stow();
        return;
      }
      p.staged = (POSES[how & 7] || null) as Person['staged'];
      p.cower = (how & 8) > 0;
      p.panicking = (how & 32) > 0;
      p.handsUp = how & 16 ? 0.5 : 0;
      const [dx, dz] = [x - p.at.x, z - p.at.z];
      const gap = Math.hypot(dx, dz);
      const turn = ((((heading - p.facing + 180) % 360) + 360) % 360) - 180;
      const face = p.facing + turn * Math.min(1, dt * 9);
      if (gap > 3 || gap < 0.03) {
        if (gap > 0.001 || Math.abs(turn) > 1 || Math.abs(y - p.at.y) > 0.01) p.stage(x, y, z, face, 0);
        else p.stage(x, y, z, heading, 0);
        return;
      }
      const step = Math.min(gap, Math.max(0.8, gap * 5) * dt);
      p.stage(p.at.x + (dx / gap) * step, p.at.y + ((y - p.at.y) * step) / gap, p.at.z + (dz / gap) * step, face, step);
    });
  }

  // ------------------------------------------------------------ for the screen

  /** Who's noticing you, for the arrows. */
  get notices(): Notice[] {
    return this.phase === 'quiet' ? this.quiet.notices(this.h.me(), this.h.you()) : [];
  }

  /** What to do now, the clock (seconds and what it's for), the drill, and the bag. */
  get board(): HeistBoard | null {
    const me = this.mine;
    if (this.job === 'off' || !me) return null;
    const d = this.drill;
    const b: HeistBoard = { goal: '', clock: '', note: '', tip: '', hot: false, step: this.step, drill: d && !this.opened ? d.t / this.rules.drillSec : null, jammed: !!d?.jammed && !this.opened, kg: me.kg, value: me.value, team: this.team };
    if (this.job === 'ready') this.choice(b);
    else if (!this.h.you().alive) {
      b.goal = 'Your bag’s where you fell';
      b.note = this.backSec === null ? '' : 'Back outside the bank in';
      b.clock = this.backSec === null ? '' : clock(Math.max(0, this.backSec - this.deadFor));
    } else if (me.down >= 0) {
      b.goal = 'Hang on for a teammate. You can still shoot';
      b.note = 'You’re down';
      b.clock = clock(me.down);
      b.hot = true;
    } else if (this.job === 'quiet') this.hush(b, me);
    else if (this.job === 'away') {
      const hot = this.h.police.starsOf(me.n) > 0;
      b.goal = hot ? 'Lose the police' : me.lots ? `Take the bag to ${this.drop!.name.toLowerCase()}` : this.bags.length ? 'Pick up the bag' : 'See the others get their bags there';
      if (this.foundIn > 0) {
        b.note = 'Before anyone opens the vault';
        b.clock = clock(this.foundIn);
      }
      if (hot) b.tip = 'Get out of their sight, then hide: indoors, or in the lock-ups';
      b.hot = hot;
    } else {
      const down = me.you.at.y < terrainHeight(BANK.x, BANK.z) + BANK_FLOOR - 2.5;
      const out = !inBank(me.you.at.x, me.you.at.z, 3);
      b.goal = out && this.crew.length > 1 && (me.lots || this.crew.some((c) => c !== me && c.lots)) ? 'Wait for the others to get out'
        : this.opened ? (this.room(me) ? (me.lots ? 'Fill your bag, or get out while you can' : 'Fill your bag') : 'Your bag’s full: get out')
        : this.hack ? 'Crack the keypad'
        : !d ? (down ? 'Set up the drill on the vault door' : 'Get down to the vault')
        : d.jammed ? 'Restart the drill'
        : 'Hold them off while it drills';
      if (!this.opened) b.tip = this.hack ? 'Press when the needle’s in the green' : !d ? (down ? '' : 'Follow the arrows: staff door, corridor, stairs') : d.jammed ? '' : down ? 'The stairs are their only way down to you' : 'It’ll jam: get back down there';
      else if (!this.room(me)) b.tip = 'Any door will do';
      if (this.alarmed) {
        b.hot = this.pushing > 0;
        b.clock = this.pushing > 0 ? '' : clock(Math.max(0, this.waveIn));
        b.note = this.pushing > 0 ? `Wave ${this.waveNo}: they’re inside` : this.waveNo ? 'Next push in' : 'Police in';
      } else b.note = 'No alarm yet';
    }
    return b;
  }

  /** The others, and how they're getting on. */
  private get team(): { name: string; text: string; bad: boolean }[] {
    const me = this.mine;
    return this.crew
      .filter((c) => c !== me)
      .map((c) => ({
        name: `P${c.n}`,
        text: c.down >= 0 ? `Down ${Math.ceil(c.down)}s` : c.dead ? 'Dead' : c.nicked ? 'Arrested' : c.lots ? money(c.value) : 'OK',
        bad: !c.standing,
      }));
  }

  private hush(b: HeistBoard, me: Crook): void {
    const { you } = me;
    const q = this.quiet;
    const inside = inBank(you.at.x, you.at.z, 0);
    const down = you.at.y < terrainHeight(BANK.x, BANK.z) + BANK_FLOOR - 2.5;
    if (!inside && !this.opened && this.card !== 'yours') {
      this.choice(b);
      if (!q.calling) return;
    }
    const seen = this.cardSeen && typeof this.card === 'number';
    b.goal = this.opened ? (!inside && me.lots ? 'Wait for the others to slip out' : !this.room(me) ? 'Your bag’s full: slip out' : me.lots ? 'Fill your bag, or slip out while it’s quiet' : 'Fill your bag')
      : this.hack ? 'Crack the keypad'
      : this.card === 'yours' ? (down ? 'Use the keycard on the keypad' : 'Get down to the vault')
      : seen ? `Take the keycard ${BANK_CARDS[this.card as number]!.name}`
      : this.onBelt ? 'Lift the keycard off the manager’s belt' : 'Find the manager’s keycard';
    const call = q.calling;
    if (call) {
      b.hot = true;
      b.note = call.staff ? 'Stop them reaching the alarm' : 'He’s on the radio: stop him';
      b.clock = clock(Math.max(0, call.left));
      return;
    }
    const c = q.cased;
    b.note = q.tension > 0.35 ? 'Someone’s suspicious' : !inside ? '' : this.conceals(true) ? 'Gun hidden: you’re just a customer' : 'Not seen';
    if (q.behind(you) && !this.conceals(true)) b.tip = 'Behind him: right stick click / Space takes him down';
    else if (this.hack) b.tip = 'Press when the needle’s in the green';
    else if (this.card === 'yours' && !this.opened) b.tip = 'The arrows show the way, not who’s watching it';
    else if (seen || this.opened) b.tip = `Spotted: guards ${c.guards}/${c.of}, cameras ${c.cameras}/${c.eyes}${q.camerasOff ? ' (off)' : ''}`;
    else if (this.onBelt) b.tip = 'Get right behind him and hold the button';
    else b.tip = `Still to try: ${[...HIDING.filter((_, i) => !this.looked.has(i)), ...(this.looked.has(HIDING.length) ? [] : ['his belt'])].join(', ')}`;
  }

  /** Outside, before anything's happened: how it can be done. */
  private choice(b: HeistBoard): void {
    b.note = 'Quiet or loud: your choice';
    b.goal = 'Get into the bank';
    b.tip = 'Walk in the front, or sneak in the back or the roof. Aim at someone to go loud';
  }

  /** Is there anything left you could still carry? */
  private room(me: Crook): boolean {
    return this.lots.some((l) => !l.gone && me.kg + l.kg <= HEIST.bag.max && (this.opened || l.kind === 'counted'));
  }

  private get step(): number {
    const me = this.mine;
    if (this.job === 'away') return 4;
    if (this.opened) return me && !this.room(me) ? 3 : 2;
    return me && (this.job === 'inside' || inBank(me.you.at.x, me.you.at.z, 0)) ? 1 : 0;
  }

  // ------------------------------------------------------------ showing the way

  private get manager(): Person | undefined {
    return this.faces.find((f) => f.p.post.kind === 'guard' && f.p.post.wear === 'manager')?.p;
  }

  /** Cross off the places you've had a look at for the keycard. */
  private search(you: You): void {
    if (this.lookedIn !== this.id) {
      this.lookedIn = this.id;
      this.looked.clear();
      this.onBelt = false;
    }
    if (this.card === 'yours' || !you.walking) return;
    const clear = (p: Vector3, within: number) => {
      to.copy(p).sub(you.eye);
      const d = to.length();
      return d < within && to.dot(you.look) / d > 0.8 && this.h.sight(you.eye, to.divideScalar(d), Math.max(0, d - 0.4)) === null;
    };
    BANK_CARDS.forEach((c, i) => {
      if (!this.looked.has(i) && clear(eye.copy(place(...c.at)).setY(eye.y + 0.12), 6.5)) this.looked.add(i);
    });
    const m = this.manager;
    if (m && !this.looked.has(HIDING.length) && clear(eye.copy(m.at).setY(m.at.y + 1), 4.5)) {
      this.looked.add(HIDING.length);
      this.onBelt = this.card === 'manager';
    }
  }

  /** Where the arrows on the floor lead: the nearest of these. (None while you're finding your own way in or looking for the keycard.) */
  private wayTo(): Vector3[] {
    const { phase } = this;
    const me = this.mine;
    if (!me || (phase !== 'quiet' && phase !== 'inside') || this.hack) return NOWHERE;
    if (this.opened) return this.room(me) ? (inVault(me.you.at) ? NOWHERE : SPOTS.vault) : inBank(me.you.at.x, me.you.at.z, 0) ? SPOTS.out : NOWHERE;
    if (phase === 'inside') return !this.drill || this.drill.jammed ? SPOTS.drill : NOWHERE;
    if (this.card === 'yours') return SPOTS.keypad;
    return this.cardSeen && typeof this.card === 'number' ? SPOTS.cards[this.card]! : NOWHERE;
  }

  /** Where you are. */
  get standing(): Vector3 {
    return this.mine?.you.at ?? MARK;
  }
  /** What to pick out on the screen. */
  marks(): readonly HeistMark[] {
    const out = this.pickOut();
    // While the arrows are leading somewhere, the tag goes ahead of you along them, not through the walls.
    const goal = out.find((m) => m.kind !== 'maybe' && !m.label.startsWith('Help') && m.label !== 'Stop him');
    if (goal && this.guide.left !== null && this.guide.left > 7) goal.at.copy(this.guide.ahead);
    if (goal && this.guide.left !== null) goal.far = this.guide.left;
    return out;
  }

  private pickOut(): HeistMark[] {
    const out = this.marked;
    out.length = 0;
    const me = this.mine;
    const { phase } = this;
    if (!me || !this.h.you().alive || me.down >= 0 || phase === 'off') return out;
    const add = (at: Vector3, label: string, kind: HeistMark['kind'] = 'goal') => out.push({ at: at.clone(), label, kind });
    for (const c of this.crew) if (c !== me && c.down >= 0) add(eye.copy(c.you.at).setY(c.you.at.y + 1.2), `Help P${c.n}`, 'alert');
    const { at } = me.you;
    if (phase === 'away') {
      if (me.lots) add(MARK.copy(this.dropAt).setY(this.dropAt.y + 1.5), 'Drop-off', this.h.police.starsOf(me.n) || at.distanceTo(this.dropAt) > 80 ? 'maybe' : 'goal');
      else for (const b of this.bags) add(b.at, 'Bag');
      return out;
    }
    const q = phase === 'quiet' ? this.quiet.caller : null;
    if (q) add(MARK.copy(q).setY(q.y + 1.9), 'Stop him', 'alert');
    const inside = inBank(at.x, at.z, 0);
    if (phase === 'ready' || (phase === 'quiet' && !inside && !this.opened && this.card !== 'yours')) {
      add(SPOTS.front, 'Front door');
      add(SPOTS.back, 'Back door (locked)', 'maybe');
      add(SPOTS.escape, 'Fire escape to the roof', 'maybe');
    } else if (this.opened) {
      if (!this.room(me)) {
        if (inside) add(near2(at, SPOTS.out), 'Way out');
      } else if (inVault(at)) {
        // The nearest thing worth having that'll still go in.
        let best: Lot | null = null;
        for (const l of this.lots) if (!l.gone && me.kg + l.kg <= HEIST.bag.max && l.at.y < at.y + 1.5 && (!best || l.at.distanceToSquared(at) < best.at.distanceToSquared(at))) best = l;
        if (best) add(MARK.copy(best.at).setY(best.at.y + 1.1), money(best.value));
      } else add(SPOTS.vault[0]!, 'Vault');
    } else if (phase === 'inside') {
      const d = this.drill;
      if (!d) add(DRILL, 'Vault door');
      else if (d.jammed) add(DRILL, 'Drill jammed', 'alert');
    } else if (this.card === 'yours') {
      if (!this.hack) add(PAD, 'Keypad');
    } else if (this.cardSeen && typeof this.card === 'number') add(CARDS[this.card]!, 'Keycard');
    else {
      const m = this.manager;
      const boss = m?.alive ? MARK.copy(m.at).setY(m.at.y + 2.05) : m ? MARK.copy(m.at).setY(m.at.y + 0.5) : null;
      if (this.onBelt) {
        if (boss) add(boss, 'Keycard on his belt');
      } else {
        CARDS.forEach((c, i) => {
          if (!this.looked.has(i)) add(c, `Search ${HIDING[i]!.replace(/^the /, '')}`, 'maybe');
        });
        if (boss && !this.looked.has(HIDING.length)) add(boss, 'Search the manager', 'maybe');
      }
    }
    return out;
  }
  private readonly marked: HeistMark[] = [];

  /** How it all stands, for the lights, the shutters and the money (see show.ts). */
  get stage(): Stage {
    const s = this.look2;
    s.id = this.dirty ? this.id : 0;
    s.lockdown = this.dirty && this.alarmed;
    s.live = this.on && this.job === 'inside';
    s.lots = this.dirty ? this.lots : [];
    s.bags = this.bags;
    s.carriers = this.on ? this.crew.filter((c) => c.lots).map((c) => ({ n: c.n, at: c.you.at, full: c.kg / HEIST.bag.max, up: c.standing })) : [];
    s.got = this.gotValue;
    s.drop = this.dropAt;
    s.drilling = this.on && !!this.drill && !this.drill.jammed && !this.drill.done;
    return s;
  }
  private readonly look2: Stage = { id: 0, lockdown: false, live: false, lots: [], bags: [], carriers: [], got: 0, drop: new Vector3(), drilling: false };

  /**
   * How dangerous it's getting, for the music: null (nothing on), 0 quiet, 1
   * somebody's suspicious (or you're away clean), 2 the alarm's gone, 3
   * they're in the building, 4 on the run. `near`: 0-1 over the last seconds before a push.
   */
  get danger(): { level: number; near: number } | null {
    const p = this.phase;
    if (p === 'off' || p === 'ready') return null;
    let level = 0;
    if (p === 'quiet') level = this.quiet.calling || this.quiet.watch.some((w) => w.sure > 0.45) ? 1 : 0;
    else if (p === 'inside') level = this.pushing > 0 ? 3 : 2;
    else level = this.h.police.starsOf(this.h.me()) ? 4 : 1;
    return { level, near: p === 'inside' && this.alarmed && !this.pushing ? Math.max(0, 1 - this.waveIn / HEIST.show.tightSec) : 0 };
  }

  /** For the performance test (Shift+B): the alarm's gone and they're coming in now, not in a minute. */
  rush(): void {
    if (!this.guest && this.job === 'inside' && this.alarmed && !this.pushing) this.waveIn = 0;
  }

  /** How far off the alarm bell is (m), or null when it isn't ringing; and the drill. */
  bell(from: Vector3): number | null {
    if (!this.alarmed || !this.on || this.alarmFor > HEIST.show.bellSec) return null;
    return from.distanceTo(eye.set(BANK.x, terrainHeight(BANK.x, BANK.z) + 5, BANK.z)) + (this.alarmFor > HEIST.show.bellLoud ? 25 : 0);
  }
  drilling(from: Vector3): number | null {
    return this.drill && !this.drill.done && !this.drill.jammed && this.on ? from.distanceTo(place(...BANK_SPOTS.drill)) : null;
  }
}

const NOWHERE: Vector3[] = [];
const MARK = new Vector3();
const PAD = place(BANK_SPOTS.keypad[0], BANK_SPOTS.keypad[1] + 1.4, BANK_SPOTS.keypad[2]);
const DRILL = place(BANK_SPOTS.drill[0], BANK_SPOTS.drill[1] + 1.5, BANK_SPOTS.drill[2]);
const CARDS = BANK_CARDS.map((c) => place(c.at[0], c.at[1] + 0.35, c.at[2]));
/** Where to send you: the ends of the arrows, and what to mark from outside. */
const SPOTS = {
  keypad: [place(...BANK_SPOTS.keypad)],
  drill: [place(...BANK_SPOTS.drill)],
  vault: [place(-4.6, BANK_SPOTS.drill[1], BANK_SPOTS.drill[2])],
  cards: BANK_CARDS.map((c) => [place(...c.stand)]),
  out: [place(0, 0.2, -13.5), place(-1.6, 0.2, 13)],
  front: place(0, BANK_FLOOR + 2.4, -10.5),
  back: place(-1.6, BANK_FLOOR + 1.8, 10.6),
  escape: place(10, 1.8, 12.4),
};
/** In the vault itself (past its door), or the counting room by it. */
function inVault(p: Vector3): boolean {
  const x = BANK.x - p.x;
  return x < -3 && p.y < terrainHeight(BANK.x, BANK.z) + BANK_SPOTS.drill[1] + 1.5 && inBank(p.x, p.z, 0);
}
const near2 = (p: Vector3, l: readonly Vector3[]): Vector3 => l.reduce((a, b) => (b.distanceToSquared(p) < a.distanceToSquared(p) ? b : a));

const NOBODY = new Crook(0);
const NO_BAG = { kg: 0, value: 0, lots: 0 };
const PHASES: readonly HeistPhase[] = ['off', 'ready', 'quiet', 'inside', 'away'];
const KINDS: readonly LootKind[] = ['counted', 'cash', 'gold', 'box'];
/** What the bank's people do while they're being moved about. */
const POSES = ['', 'idle', 'sit', 'call'];
const r2 = (v: number): number => Math.round(v * 100) / 100;
const vec = (v: unknown): Vector3 | null => (Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n)) ? new Vector3(v[0], v[1], v[2]) : null);

function clock(s: number): string {
  const n = Math.ceil(s);
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}
