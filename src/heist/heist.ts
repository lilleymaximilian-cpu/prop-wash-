import { Vector3, type Object3D, type Scene } from 'three';
import type { Doors } from '../world/doors';
import { BANK } from '../world/layout';
import { footHeight } from '../world/roads';
import { terrainHeight } from '../world/terrain';
import { BANK_BASEMENT, BANK_FLOOR, BANK_SPOTS, bankPoint, inBank, type BankProps } from '../world/structures/bank';
import type { Person } from '../strike/person';
import type { StrikeWorld } from '../strike/strikeWorld';
import type { Police } from '../police/police';
import type { UnitKind } from '../police/officer';
import { BANK_WAYS_IN, type BankNav } from './bankNav';
import { HEIST, type HeistDifficulty, type LootKind } from './config';

/*
 * Robbing Vale & Thorne. Walk in, get a gun out, keep the staff off the alarm,
 * drill the vault, fill a bag, fight your way out, lose the police and get
 * the bag to the drop-off.
 *
 * All the numbers are in config.ts. Everything that matters (the alarm, the
 * drill, what's been taken, the waves, the payout) is decided here, in one
 * place, by whoever's running the world.
 */

export type HeistPhase =
  | 'off'
  /** Picked from the menu: walking up to it. */
  | 'ready'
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
  you: () => { at: Vector3; look: Vector3; eye: Vector3; walking: boolean; alive: boolean; aiming: boolean };
  sight: (from: Vector3, dir: Vector3, max: number) => number | null;
  moveDoor: (i: number, open: boolean) => void;
  flash: (text: string, seconds?: number) => void;
  sound: (what: 'bag' | 'jam' | 'open' | 'wave' | 'alarm' | 'win' | 'lose') => void;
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

/** Where a bag can be handed over: all a drive away. */
const DROPS = [
  { name: 'THE FAR EAST ROAD', x: 230, z: -10 },
  { name: 'THE SOUTH ROAD', x: 40, z: 210 },
  { name: 'THE WEST HILL ROAD', x: -180, z: 140 },
] as const;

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

  constructor(private readonly h: HeistHooks) {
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
    return this.phase === 'inside' || this.phase === 'away';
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

  /** Guns out: it's on. */
  private start(): void {
    this.phase = 'inside';
    this.alarmed = false;
    this.alarmFor = this.seconds = this.pushing = this.waveNo = this.harmed = 0;
    this.waveIn = this.rules.policeSec;
    this.drill = null;
    this.bag = { kg: 0, value: 0, lots: 0 };
    this.holding = null;
    this.drop = null;
    this.h.load(1);
    this.dirty = true;
    this.stockUp();
    const me = this.h.me();
    const { police } = this.h;
    police.deaf = police.robbing = true;
    police.capStars(me, HEIST.police.alarmStars);
    this.faces = [];
    let guards = 0;
    for (const p of this.staffed) {
      const post = p.post;
      const wear = post.kind === 'guard' || post.kind === 'patrol' ? post.wear : undefined;
      if (wear === 'security') {
        // Their guards are the real thing now: gun out, and in your way.
        const was = p.alive;
        const where = p.at.clone();
        const facing = p.facing;
        p.held = true;
        p.stow();
        if (was && guards++ < this.rules.guards) police.guard(where.x, where.y, where.z, facing, me);
        continue;
      }
      if (post.kind !== 'guard') continue;
      p.held = true;
      this.faces.push({
        p,
        home: { x: post.x, y: post.y ?? 0, z: post.z, heading: post.heading },
        fear: 2.5 + Math.random() * 3,
        nerve: 0,
        staff: wear === 'teller' || wear === 'manager',
        way: null,
        gone: false,
        dead: !p.alive,
      });
      p.handsUp = 1 + Math.random() * 1.5;
    }
    this.h.flash('THIS IS A ROBBERY\nKEEP THEM COVERED AND GET TO THE VAULT', 4);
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
    this.holding = null;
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
    const fines = won ? Math.min(loot, this.harmed * p.fine) : 0;
    const pay = Math.max(0, Math.round(((loot + fast + unharmed - fines) * this.rules.pay) / 50) * 50);
    const r: HeistResult = { won, why, difficulty: this.rules.label, loot, lots: won ? this.bag.lots : 0, fast, unharmed, fines, pay, seconds: this.seconds };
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
    if (!inBank(from.x, from.z, 1)) return;
    if (!this.active) {
      const you = this.h.you();
      if (from.distanceTo(you.at) > 4 || !you.walking || !you.alive) return;
      if (this.h.inRoom() || this.cooldown > 0) return;
      this.start();
    }
    if (this.phase !== 'inside') return;
    for (const f of this.faces) if (Math.abs(f.p.at.y - from.y) < 3 && f.p.at.distanceTo(from) < 20) f.fear = Math.max(f.fear, quiet ? 4 : HEIST.crowd.fearSec);
    if (!quiet) this.alarm('SHOTS FIRED: THE ALARM’S GONE OFF');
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
    if (this.faces.length) this.crowd(dt, you);
    if (!this.active) {
      this.point(dt, you);
      if (this.phase === 'ready' && this.h.inRoom()) this.stop();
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
    this.runDrill(dt, you.at);
    this.hold(dt, using, you);
    if (this.phase === 'inside') this.siege(dt, you);
    else this.getaway(dt, you);
  }

  /** A gun held on somebody in the bank: that's how it starts. */
  private point(dt: number, you: ReturnType<HeistHooks['you']>): void {
    if (!you.walking || !you.alive || !you.aiming || !inBank(you.at.x, you.at.z)) {
      this.pointing = 0;
      return;
    }
    const on = this.staffed.some((p) => p.alive && !p.held && this.covered(p, you, 0.965, 14));
    this.pointing = on ? this.pointing + dt : Math.max(0, this.pointing - dt);
    if (this.pointing < HEIST.drawSec) return;
    this.pointing = 0;
    if (this.h.inRoom() || this.cooldown > 0) {
      this.pointing = -4; // don't go on about it
      this.refuse();
    } else this.start();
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
    if (!d || d.done) return;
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
    props.drill.visible = props.drillJam.visible = props.drillRun.visible = false;
    this.h.doors.lock(this.vault, false);
    this.h.moveDoor(this.vault, true);
    this.h.sound('open');
    if (me.distanceTo(place(-2, BANK_BASEMENT, 1)) < 60) this.h.flash('THE VAULT’S OPEN\nFILL YOUR BAG', 3.5);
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
    if (!d?.done && near(place(...BANK_SPOTS.drill), 1.7)) {
      if (!d) return { what: 'drill', text: 'HOLD TO SET UP THE DRILL', need: HEIST.drill.setupSec };
      if (d.jammed) return { what: 'unjam', text: 'HOLD TO RESTART THE DRILL', need: HEIST.drill.unjamSec };
      return null;
    }
    let best: Lot | null = null;
    let bestD = 1.35;
    for (const l of this.lots) {
      if (l.gone || Math.abs(l.at.y - you.at.y) > 1.4) continue;
      if (l.kind !== 'counted' && !d?.done) continue;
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

  private hold(dt: number, using: boolean, you: ReturnType<HeistHooks['you']>): void {
    const w = using ? this.reach() : null;
    if (!w || w.what === 'full' || you.aiming) {
      this.holding = null;
      return;
    }
    if (this.holding?.what !== w.what) this.holding = { what: w.what, t: 0, need: w.need };
    this.holding.t += dt;
    if (this.holding.t < w.need) return;
    this.holding = null;
    const total = this.rules.drillSec;
    if (w.what === 'drill') {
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
    const { police } = this.h;
    police.deaf = false;
    police.siege = null;
    police.standDown();
    police.guardsStay();
    const me = this.h.me();
    police.capStars(me, HEIST.police.maxStars);
    if (police.starsOf(me) < HEIST.police.escapeStars) police.setStars(me, this.alarmed ? HEIST.police.escapeStars : 1);
    this.drop = DROPS[Math.floor(Math.random() * DROPS.length)]!;
    this.dropAt.set(this.drop.x, footHeight(this.drop.x, this.drop.z), this.drop.z);
    this.h.props.drop.position.copy(this.dropAt);
    this.h.goTo(this.drop);
    this.h.flash(`LOSE THE POLICE\nTHEN GET THE BAG TO ${this.drop.name}`, 5);
  }

  /** Where the bag's to go, once you're away. */
  get dropOff(): Vector3 | null {
    return this.phase === 'away' && this.drop ? this.dropAt : null;
  }

  private getaway(_dt: number, you: ReturnType<HeistHooks['you']>): void {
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

  /** What to do now, the clock (seconds and what it's for), the drill, and the bag. */
  get board(): { goal: string; clock: string; note: string; hot: boolean; drill: number | null; jammed: boolean; kg: number; value: number } | null {
    if (this.phase === 'off') return null;
    const d = this.drill;
    const b = { goal: '', clock: '', note: '', hot: false, drill: d && !d.done ? d.t / this.rules.drillSec : null, jammed: !!d?.jammed, kg: this.bag.kg, value: this.bag.value };
    if (this.phase === 'ready') b.goal = 'Walk into the bank and point a gun at someone';
    else if (this.phase === 'away') {
      const hot = this.h.police.starsOf(this.h.me()) > 0;
      b.goal = hot ? 'Lose the police' : `Take the bag to ${this.drop!.name.toLowerCase()}`;
      b.hot = hot;
    } else {
      const down = this.h.you().at.y < terrainHeight(BANK.x, BANK.z) + BANK_FLOOR - 2.5;
      b.goal = !d ? (down ? 'Set up the drill on the vault door' : 'Get down to the vault: staff door, corridor, stairs')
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
