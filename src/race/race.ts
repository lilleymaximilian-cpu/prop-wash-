import { WheelTrail } from '../world/skidMarks';
import { type Texture, Vector3, type WebGLRenderer } from 'three';
import { connectedPads } from '../input/padStyle';
import { translateKey } from '../input/keyBinds';
import { rumble } from '../input/rumble';
import type { ControlState } from '../input/controls';
import type { Message } from '../net/room';
import { setTownCarLight } from '../strike/townCar';
import { RaceDriver } from './ai';
import type { LoadingCard } from './card';
import { CarView } from './carView';
import { HANDLING, RACE, type RaceDifficulty, SKILLS, VIEW } from './config';
import { clock, footButtons, type HudInfo, RaceHud, type ResultRow } from './hud';
import { type Body, type CarPose, collide, newPose, type Pedals, Racer } from './racer';
import { NetRival } from './rival';
import { RaceSound } from './sound';
import { type Row, Standings } from './standings';
import { type Track, turn } from './track';
import { SHOTS, View } from './view';
import { RaceWorld } from './world';

/** What the race needs from the rest of the game. */
export interface RaceDeps {
  renderer: WebGLRenderer;
  /** Your car's colour (hex). */
  colour(): number;
  /** Size of the sun's shadow picture (0: none), from your graphics settings. */
  shadows(): number;
  /** Fewer flashes, less shake. */
  calm(): boolean;
  /** Looking out from the driver's seat. */
  inside(): boolean;
  /** Your volumes: everything, and the music. */
  volumes(): { sfx: number; music: number };
  /** The game's own engine note (null: off). */
  engine(revs: number | null, load?: number, speed?: number): void;
  bestLap(): number | null;
  saveBestLap(t: number): void;
  me(): number;
  isHost(): boolean;
  online(): boolean;
  players(): number[];
  send(msg: Message): void;
  /** Leave the race; run it again (the host, or on your own). */
  leave(): void;
  again(): void;
}

export interface RaceSetup {
  /** In a room, against its players; else against the computer at `level`. */
  net: boolean;
  /** This race's number (messages from any other are ignored). */
  no: number;
  players: number[];
  level: RaceDifficulty;
  /** A rematch: straight to the grid, no film. */
  quick?: boolean;
}

/** Another car in the race. */
interface Rival {
  id: number;
  name: string;
  colour: number;
  css: string;
  view: CarView;
  pose: CarPose;
  /** Driven by the computer, or over the network. */
  ai: { racer: Racer; driver: RaceDriver } | null;
  net: NetRival | null;
  trail: Trail;
}

/** Where a car's back wheels last touched the road, for its tyre marks. */
interface Trail {
  wheels: WheelTrail;
  puff: number;
}
const newTrail = (): Trail => ({ wheels: new WheelTrail(), puff: 0 });

const STEP = 1 / RACE.hz;
const AI_ID = 99;
const COLOURS = [0xc81d16, 0x1c62d6, 0xe8b418, 0x12a86b];
const COAST: Pedals = { gas: 0, brake: 0, steer: 0, handbrake: 0 };
const HELP = 'RT / W: GO  ·  LT / S: BRAKE  ·  B / SPACE: DRIFT  ·  A / R: BACK ON THE TRACK';
const LOUD: Record<string, number> = { pulse: 1, breath: 0.35, heart: 0.9, flat: 0.8, ward: 0.25 };

const spot = new Vector3();
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/**
 * The wheel, straight from the keys and the stick: the rest of the game eases
 * its keys over a few frames, which in a race is felt as a car that won't turn.
 */
class Wheel {
  readonly pedals: Pedals = { gas: 0, brake: 0, steer: 0, handbrake: 0, stick: false };
  private readonly held = new Set<string>();
  /** Enter or Space, freshly pressed since it was last asked about. */
  private fresh = false;
  private readonly down = (e: KeyboardEvent): void => {
    this.held.add(translateKey(e.code));
    if (!e.repeat && (e.code === 'Enter' || e.code === 'Space')) this.fresh = true;
  };
  private readonly up = (e: KeyboardEvent): void => void this.held.delete(translateKey(e.code));
  private readonly none = (): void => this.held.clear();
  constructor() {
    addEventListener('keydown', this.down, true);
    addEventListener('keyup', this.up, true);
    addEventListener('blur', this.none);
  }
  go(): boolean {
    const f = this.fresh;
    this.fresh = false;
    return f;
  }
  read(input: ControlState): Pedals {
    const p = this.pedals;
    const k = (this.held.has('KeyD') || this.held.has('ArrowRight') ? 1 : 0) - (this.held.has('KeyA') || this.held.has('ArrowLeft') ? 1 : 0);
    const x = input.pad ? input.left.x : 0;
    p.stick = k === 0 && Math.abs(x) > 0.001;
    p.steer = p.stick ? Math.sign(x) * Math.pow(Math.min(1, Math.abs(x)), HANDLING.stickCurve) : k;
    p.gas = input.drive.gas;
    p.brake = input.drive.brake;
    p.handbrake = input.drive.handbrake;
    return p;
  }
  dispose(): void {
    removeEventListener('keydown', this.down, true);
    removeEventListener('keyup', this.up, true);
    removeEventListener('blur', this.none);
  }
}

/** A race from the film to the results: on your own against the computer, or against the players in your room. */
export class Race {
  readonly track: Track;
  readonly you: Racer;
  readonly rivals: Rival[] = [];
  standings: Standings;
  /** Race clock: seconds from GO (below 0 before it). */
  t = 0;
  private setup: RaceSetup;
  private readonly view: View;
  private readonly hud: RaceHud;
  private readonly wheel = new Wheel();
  private readonly pose = newPose();
  private car: CarView;
  private colour: number;
  private trail = newTrail();
  private left = 0; // time not yet stepped
  private started = false;
  private auto: RaceDriver | null = null;
  // The film and the countdown.
  private skipped = false;
  private shot = -1;
  private told = 0;
  private carded = -1;
  private cast: CarPose[] = [];
  // Your race.
  private wrongFor = 0;
  private stuckFor = 0;
  private overFor = -1;
  private noteAt = -1;
  private place = 0;
  private placeFor = 0;
  private record = false;
  private launch: 'perfect' | 'spin' | 'fair' | null = null;
  private gearWas = 0;
  private slide = 0;
  private ran = 0;
  private hitWait = 0;
  private sparkWait = 0;
  private buzzWait = 0;
  private cheer = 0.4;
  private readonly info: HudInfo = { place: 1, of: 1, lap: 1, laps: RACE.laps, time: 0, last: null, best: null, kmh: 0, revs: 0, gear: 0, section: '', rival: null, gap: 0 };
  // Room.
  private goAt: number | null = null;
  private made = 0;
  private readonly ready = new Set<number>();
  private offset = 0;
  private bestTrip = Infinity;
  private pingWait = 0;
  private pings = 0;
  private sendWait = 0;
  private sentVersion = 0;
  private claim: { k: number; t: number; sent: number } | null = null;
  private rosterWait = 0;
  private padsWere: boolean[] = [true, true];
  private asked = false;
  /** A menu's up: the keys are its. */
  private menu = false;

  /** Everything's built, and every shader and sound made, behind the loading card: nothing's left to load once it's gone. */
  static async load(deps: RaceDeps, setup: RaceSetup, wanted: () => boolean, card: LoadingCard): Promise<Race | null> {
    let world: RaceWorld | null = null;
    let sound: RaceSound | null = null;
    let race: Race | null = null;
    try {
      await new Promise((r) => setTimeout(r, 60));
      const sounds = RaceSound.make();
      sounds.catch(() => undefined);
      world = await RaceWorld.build(deps.renderer, deps.shadows(), (k) => card.tell(k));
      sound = await sounds;
      card.tell(0.85);
      if (wanted()) {
        race = new Race(deps, setup, world, sound);
        await world.warm();
        card.tell(1);
        await new Promise((r) => setTimeout(r, 120));
      }
    } catch (e) {
      if (race) race.dispose();
      else {
        world?.dispose();
        sound?.dispose();
      }
      throw e;
    }
    if (race && wanted()) {
      race.begin(setup);
      return race;
    }
    if (race) race.dispose();
    else {
      world.dispose();
      sound.dispose();
    }
    return null;
  }

  private constructor(
    private readonly deps: RaceDeps,
    setup: RaceSetup,
    readonly world: RaceWorld,
    readonly sound: RaceSound,
  ) {
    this.setup = setup;
    this.track = world.track;
    this.view = new View(world.camera, this.track);
    this.you = new Racer(this.track);
    this.colour = deps.colour();
    this.car = new CarView(world.dusk.scene, this.colour);
    this.hud = new RaceHud(this.track);
    this.standings = new Standings([], RACE.laps, this.track.length);
    this.light();
    this.line(setup);
  }

  /** The cars' paint shines with this sky (the game puts its own back afterwards). */
  light(): void {
    setTownCarLight(this.world.dusk.reflections as Texture, false, 2.6, 0.5);
  }

  get net(): boolean {
    return this.setup.net;
  }
  /** Who's racing (player numbers), you included. */
  get racing(): number[] {
    return this.setup.net ? this.setup.players : [];
  }
  /** Is everyone in the room in it? */
  get everyone(): boolean {
    return !this.setup.net || this.deps.players().every((p) => this.setup.players.includes(p));
  }
  get finished(): boolean {
    return this.overFor >= 0;
  }
  private get filmStart(): number {
    return -(RACE.countdown + (this.setup.quick ? RACE.quickSec : RACE.introSec));
  }
  private get myRow(): Row {
    return this.standings.row(this.setup.net ? this.deps.me() : 1) ?? this.standings.rows[0]!;
  }
  private hostNow(): number {
    return performance.now() / 1000 + this.offset;
  }
  private runOf = (id: number): number => {
    for (const r of this.rivals) if (r.id === id) return r.ai ? r.ai.racer.run : r.net!.racer.run;
    return this.you.run;
  };

  /** Line everyone up. */
  private line(setup: RaceSetup): void {
    this.setup = setup;
    const me = setup.net ? this.deps.me() : 1;
    for (const r of this.rivals) r.view.dispose();
    this.rivals.length = 0;
    if (this.deps.colour() !== this.colour) {
      this.colour = this.deps.colour();
      this.car.dispose();
      this.car = new CarView(this.world.dusk.scene, this.colour);
    }
    // Grid order: in a room it turns round each race; on your own, a quick rival starts ahead of you.
    const order = setup.net ? setup.players.map((_, i) => setup.players[(i + setup.no) % setup.players.length]!) : setup.level === 'hard' || setup.level === 'expert' ? [AI_ID, 1] : [1, AI_ID];
    this.cast = [];
    order.forEach((id, i) => {
      const run = -(RACE.grid.first + i * RACE.grid.row);
      const d = i % 2 ? RACE.grid.side : -RACE.grid.side;
      if (id === me) {
        this.you.place(run, d);
        this.you.pose(1, this.pose);
        this.cast.push(this.pose);
        return;
      }
      const colour = setup.net ? COLOURS[i % COLOURS.length]! : COLOURS.find((c) => far(c, this.colour))!;
      const racer = new Racer(this.track);
      const net = setup.net ? new NetRival(this.track) : null;
      (net?.racer ?? racer).place(run, d);
      const pose = newPose();
      (net?.racer ?? racer).pose(1, pose);
      this.cast.push(pose);
      this.rivals.push({
        id,
        name: setup.net ? `P${id}` : SKILLS[setup.level].name,
        colour,
        css: css(colour),
        view: new CarView(this.world.dusk.scene, colour),
        pose,
        ai: net ? null : { racer, driver: new RaceDriver(this.world.line, racer, setup.level) },
        net,
        trail: newTrail(),
      });
    });
    // (You're shown last, then the camera goes to you.)
    const you = this.cast.indexOf(this.pose);
    this.cast.push(...this.cast.splice(you, 1));
    this.standings = new Standings(order.map((id) => ({ id, name: id === me ? 'YOU' : id === AI_ID ? SKILLS[setup.level].name : `P${id}` })), RACE.laps, this.track.length);
    this.draw(0);
  }

  /** To the grid, for the first race or another one: the circuit stays up. */
  begin(setup: RaceSetup): void {
    this.hud.clearResult();
    this.hud.wrongWay(false);
    this.sound.slow(false);
    this.world.fx.clear();
    this.line(setup);
    this.you.ghost = this.you.scuffs = this.you.run = 0;
    this.you.place(-(RACE.grid.first + this.gridRow() * RACE.grid.row), this.gridRow() % 2 ? RACE.grid.side : -RACE.grid.side);
    this.auto = null;
    this.t = this.filmStart;
    this.left = 0;
    this.started = false;
    this.skipped = !!setup.quick;
    this.shot = -1;
    this.told = 0;
    this.carded = -1;
    this.overFor = -1;
    this.wrongFor = this.stuckFor = this.placeFor = this.slide = 0;
    this.noteAt = -1;
    this.place = 0;
    this.record = false;
    this.launch = null;
    this.trail = newTrail();
    this.goAt = null;
    this.ready.clear();
    this.made = performance.now() / 1000;
    this.claim = null;
    this.sentVersion = 0;
    this.asked = false;
    this.cheer = 0.4;
    this.you.pose(1, this.pose);
    this.view.snap(this.pose);
    this.view.calm = this.world.fx.calm = this.deps.calm();
    this.world.kit.lights(0, false);
    this.car.lamps = this.skipped ? 1 : 0;
    for (const r of this.rivals) r.view.lamps = this.skipped ? 1 : 0;
    this.hud.mode(!this.skipped, this.deps.calm());
    this.hud.help(null);
    this.hud.rev(null);
    if (!setup.net) this.sound.intro(this.t);
    if (setup.net) {
      if (this.deps.isHost()) this.ready.add(this.deps.me());
      else this.deps.send({ t: 'rl-ready', n: setup.no });
    }
  }

  private gridRow(): number {
    const me = this.setup.net ? this.deps.me() : 1;
    return this.standings.rows.findIndex((r) => r.id === me);
  }

  /** One frame. `open`: a menu's up, so your hands are off the wheel (on your own, `dt` is 0 and nothing moves). */
  update(dt: number, input: ControlState, open: boolean): void {
    const vol = this.deps.volumes();
    this.sound.volume(vol.sfx, vol.music);
    this.menu = open;
    const paused = dt === 0 && open;
    this.sound.hold(paused, this.t);
    if (!paused && this.t < 0) this.sound.keepTime(this.t);
    if (paused) {
      this.deps.engine(null);
      return;
    }
    const real = dt;
    // The finish, in slow motion (on your own: a room's clock is everyone's).
    const slow = this.finished && !this.setup.net && this.overFor < RACE.slowSec;
    if (slow) dt *= RACE.slow;
    if (this.setup.net) this.room(real);
    else this.t += dt;
    const hands = open || this.finished ? COAST : this.wheel.read(input);
    if (this.wheel.go() && !open && !this.skipped && this.t < -RACE.countdown) this.skip();
    this.before(real);
    const run = this.you.run;
    this.left = Math.min(0.1, this.left + dt);
    this.you.hit = 0;
    let bump = 0;
    while (this.left >= STEP) {
      this.left -= STEP;
      bump = Math.max(bump, this.step(this.t - this.left, hands));
    }
    this.crossings();
    if (dt > 0) this.watch(dt, hands, run);
    this.effects(dt, bump, input.pad);
    this.draw(dt);
    this.camera(real, input, open);
    this.display(real);
    this.noises(real);
    if (this.finished) this.over(real, open);
  }

  /** The film, the revs and the countdown. */
  private before(dt: number): void {
    const t = this.t;
    const film = !this.skipped && t < -RACE.countdown;
    this.hud.mode(film, this.deps.calm());
    if (t < 0) {
      if (film) {
        const u = t - this.filmStart;
        const shot = u < SHOTS.heart ? 0 : u < SHOTS.cars ? 1 : u < SHOTS.dive ? 2 : 3;
        if (shot !== this.shot) {
          if (this.shot >= 0 && shot < 3) this.hud.cut();
          if (shot === 3) this.sound.whoosh(0.7);
          this.shot = shot;
          this.world.dusk.clear(shot === 0);
        }
        if (this.told === 0 && u > 0.88) {
          this.told = 1;
          this.hud.title();
          this.cheer = 0.8;
        }
        if (this.told === 1 && u > 1.6) {
          this.told = 2;
          this.hud.help(this.setup.net ? 'A / ENTER: SKIP TO THE GRID' : 'A / ENTER: SKIP');
        }
      } else if (this.shot !== 9) {
        // On the grid.
        this.shot = 9;
        this.world.dusk.clear(false);
        this.lamps();
        this.hud.help(HELP);
      }
      this.hud.rev(film ? null : this.you.revs);
    }
    // 3, 2, 1.
    const n = t >= 0 ? 4 : t < -RACE.beat * 3 ? 0 : 4 - Math.ceil(-t / RACE.beat);
    if (n !== this.counted) {
      const was = this.counted;
      this.counted = n;
      this.world.kit.lights(Math.min(3, n), n === 4);
      if (n > 0 && n < 4 && n > was) {
        this.hud.count(String(4 - n));
        this.view.shake = Math.max(this.view.shake, 0.035 + n * 0.015);
        this.view.kick = -4 - n * 1.5;
        this.cheer = 0.45 + n * 0.12;
      }
    }
    this.pulse = n > 0 && n < 4 ? Math.exp(-(RACE.beat - (-t % RACE.beat)) * 4) : t > 0 ? Math.exp(-((t * (172 / 120)) % 1) * 4) * 0.8 : Math.exp(-((t + 20) % 0.8) * 5) * 0.7;
    void dt;
  }
  private counted = 0;
  private pulse = 0;

  private lamps(): void {
    this.car.lamps = 1;
    for (const r of this.rivals) r.view.lamps = 1;
  }

  /** Straight to the grid. On your own the clock jumps too; in a room only your picture does. */
  skip(): void {
    if (this.skipped || this.t >= -RACE.countdown) return;
    this.skipped = true;
    this.view.snap(this.pose);
    this.hud.cut();
    this.lamps();
    if (this.setup.net) {
      this.hud.note('WAITING FOR THE COUNTDOWN', 3);
      return;
    }
    this.t = -(RACE.countdown + 0.5);
    this.sound.intro(this.t);
  }

  /** GO: what each car's revs were worth. */
  private green(): void {
    this.started = true;
    this.launch = this.you.go();
    for (const r of this.rivals) if (r.ai) {
      const s = SKILLS[this.setup.level];
      // The better the driver, the likelier a good start.
      r.ai.racer.revs = Math.random() < s.corner ? (HANDLING.perfectFrom + HANDLING.perfectTo) / 2 : Math.random() < 0.3 ? 0.95 : 0.45;
      r.ai.racer.go();
      r.view.pop(1);
    }
    this.hud.rev(null);
    this.hud.help(null);
    this.hud.count('GO');
    this.hud.flash();
    this.sound.go();
    this.view.kick = this.launch === 'perfect' ? 19 : 13;
    this.view.shake = 0.11;
    this.cheer = 1;
    this.car.pop(1.4);
    if (this.launch === 'perfect') this.hud.note('PERFECT START', 1.6);
    else if (this.launch === 'spin') this.hud.note('WHEELSPIN! TOO MANY REVS', 1.6);
  }

  /** One step of the physics, at race time `t`. How hard cars met. */
  private step(t: number, hands: Pedals): number {
    if (t < 0) {
      this.you.rev(STEP, hands.gas);
      for (const r of this.rivals) r.ai?.racer.rev(STEP, 0.35 + 0.3 * Math.max(0, Math.sin(t * 2.6 + 1)));
      return 0;
    }
    if (!this.started) this.green();
    let bump = 0;
    const y = this.you;
    if (this.auto) {
      this.auto.update(STEP, null, 0);
      if (this.auto.wantsReset) {
        this.putBack(this.you, this.myRow);
        this.auto.cleared();
      }
    }
    y.tow = 0;
    for (const r of this.rivals) {
      const o = r.ai?.racer ?? r.net!.racer;
      const gap = this.track.gap(y.s, o.s);
      y.tow = Math.max(y.tow, tow(gap, y, o));
      if (r.ai) o.tow = tow(-gap, o, y);
    }
    y.step(STEP, this.auto ? this.auto.pedals : hands);
    for (const r of this.rivals) {
      if (r.ai) {
        const { racer, driver } = r.ai;
        driver.update(STEP, y, y.run - racer.run);
        if (driver.wantsReset) {
          this.putBack(racer, this.standings.row(r.id)!);
          driver.cleared();
        }
        racer.step(STEP, driver.pedals);
      }
      const body: Body = r.ai ? r.ai.racer : r.net!;
      bump = Math.max(bump, collide(y, body, r.ai ? r.ai.racer : null, STEP));
      // Put back on the track right on top of someone: untouchable until they're clear of each other.
      const near = Math.hypot(body.x - y.x, body.z - y.z) < 5.2;
      if (near && y.ghost > 0) y.ghost = Math.max(y.ghost, 0.2);
      if (near && r.ai && r.ai.racer.ghost > 0) r.ai.racer.ghost = Math.max(r.ai.racer.ghost, 0.2);
    }
    return bump;
  }

  /** Checkpoints gone past this frame: reckoned to the moment the line was crossed. */
  private crossings(): void {
    const now = this.t - this.left;
    if (now < 0) return;
    if (!this.setup.net || this.deps.isHost()) {
      this.check(this.myRow, this.you, now);
      for (const r of this.rivals) if (r.ai) this.check(this.standings.row(r.id)!, r.ai.racer, now);
      return;
    }
    // A guest tells the host, whose word counts, and says so again if there's no answer.
    const gap = this.track.length / RACE.checkpoints;
    const row = this.myRow;
    if (row.finish !== null || row.out || this.you.run < row.passed * gap) return;
    if (this.claim?.k !== row.passed) {
      const late = (this.you.run - row.passed * gap) / Math.max(5, this.you.speed);
      this.claim = { k: row.passed, t: Math.max(row.at, now - Math.min(0.1, late)), sent: -9 };
    }
    if (now - this.claim.sent > 0.6) {
      this.claim.sent = now;
      this.deps.send({ t: 'rl-cp', n: this.setup.no, k: this.claim.k, s: r3(this.claim.t) });
    }
  }

  private check(row: Row, racer: Racer, now: number): void {
    const gap = this.track.length / RACE.checkpoints;
    while (row.finish === null && !row.out && racer.run >= row.passed * gap) {
      const late = (racer.run - row.passed * gap) / Math.max(5, racer.speed);
      const got = this.standings.pass(row.id, row.passed, Math.max(row.at, now - Math.min(0.1, late)));
      if (got === 'no') return;
      if (racer === this.you) this.passed(got);
    }
  }

  /** You've passed a checkpoint (and it's been counted). */
  private passed(got: 'yes' | 'lap' | 'finish'): void {
    if (got === 'yes') return;
    const row = this.myRow;
    const lap = row.last!;
    const old = this.deps.bestLap();
    const record = old === null || lap < old;
    if (record) {
      this.deps.saveBestLap(lap);
      this.record = true;
    }
    if (got === 'finish') {
      this.finish();
      return;
    }
    const n = this.standings.lap(row);
    this.sound.lap(n);
    this.sound.tick(record);
    if (n === this.standings.laps) {
      this.hud.call('FINAL LAP', record ? `NEW BEST LAP  ${clock(lap)}` : clock(lap), 'good', 2.6);
      this.sound.roar(1);
      this.cheer = 1;
    } else if (record) this.hud.call('BEST LAP', clock(lap), 'good', 2.4);
    else this.hud.call(`LAP ${n}`, clock(lap), 'plain', 1.8);
  }

  private finish(): void {
    if (this.finished) return;
    this.overFor = 0;
    this.padsWere = [true, true];
    this.hud.wrongWay(false);
    this.hud.help(null);
    // The computer brings your car round while you read the results.
    this.auto = new RaceDriver(this.world.line, this.you, 'easy', () => 0.99);
    const place = this.standings.order(this.runOf).indexOf(this.myRow) + 1;
    const home = this.myRow.finish !== null;
    const won = place === 1 && home;
    this.hud.call(!home ? 'OUT OF TIME' : ['FIRST', 'SECOND', 'THIRD', 'FOURTH'][place - 1]!, home ? clock(this.myRow.finish) : '', won ? 'good' : 'bad', RACE.slowSec + 0.2);
    this.hud.done();
    if (!this.setup.net) this.sound.slow(true);
    this.sound.end(won);
    this.cheer = 1;
    this.hud.flash();
  }

  /** Back on the track at the last checkpoint passed, rolling, and untouchable for a moment. */
  private putBack(racer: Racer, row: Row): void {
    const run = row.passed > 0 ? ((row.passed - 1) * this.track.length) / RACE.checkpoints + 1 : racer.run;
    // The lane with nobody in it.
    let best = 0;
    let room = -1;
    for (const d of [0, -2.6, 2.6]) {
      this.track.point(run, d, spot);
      let free = 12;
      for (const r of this.rivals) {
        const o = r.ai?.racer ?? r.net!.racer;
        if (o !== racer) free = Math.min(free, Math.hypot(o.x - spot.x, o.z - spot.z));
      }
      if (racer !== this.you) free = Math.min(free, Math.hypot(this.you.x - spot.x, this.you.z - spot.z));
      if (free > room + 0.5) {
        room = free;
        best = d;
      }
    }
    racer.place(run, best, RACE.reset.rollSpeed);
    racer.ghost = RACE.reset.ghostSec;
  }

  /** Asked for (A / R): only once you're slow, or facing the wrong way, so a slip of the thumb doesn't cost you the race. In the film it skips. */
  reset(): void {
    if (this.t < 0) this.skip();
    if (this.t < 0 || this.finished) return;
    if (this.you.speed > 14 && this.wrongFor === 0) {
      this.hud.note('SLOW DOWN TO BE PUT BACK ON THE TRACK', 1.4);
      return;
    }
    this.backOn();
  }

  private backOn(): void {
    this.putBack(this.you, this.myRow);
    this.you.pose(1, this.pose);
    this.view.snap(this.pose);
    this.trail.wheels.lift();
    this.wrongFor = this.stuckFor = 0;
    this.hud.wrongWay(false);
    this.hud.cut();
    this.hud.note('BACK ON THE TRACK', 1.2);
  }

  /** Going the wrong way, stuck, or somehow off the track. */
  private watch(dt: number, hands: Pedals, before: number): void {
    const y = this.you;
    if (this.t < 0 || this.finished) return;
    const back = y.speed > 3 && y.run < before && Math.cos(turn(y.heading - this.track.heading(y.s))) < -0.2;
    this.wrongFor = back ? this.wrongFor + dt : Math.max(0, this.wrongFor - dt * 2);
    this.hud.wrongWay(this.wrongFor > RACE.wrongWaySec);
    this.stuckFor = y.speed < 1 && (hands.gas > 0.4 || hands.brake > 0.4) ? this.stuckFor + dt : 0;
    const lost = !Number.isFinite(y.x + y.z + y.heading) || y.d > this.track.at(this.track.right, y.s) + 1 || y.d < -this.track.at(this.track.left, y.s) - 1;
    if (this.stuckFor > RACE.reset.stuckSec || lost) this.backOn();
  }

  /** Knocks, sparks, smoke, tyre marks. */
  private effects(dt: number, bump: number, pad: Gamepad | null): void {
    const y = this.you;
    const fx = this.world.fx;
    this.hitWait -= dt;
    this.buzzWait -= dt;
    const hard = Math.max(y.hit, bump * 0.7);
    const edge = this.t >= 0 && y.speed > 10 ? clamp((y.tyres.bite - 0.72) / 0.5) : 0;
    if (hard > 1.6 && this.hitWait <= 0) {
      this.hitWait = 0.18;
      const k = clamp(hard / 20);
      const side = Math.sign(y.d) || 1;
      const wall = y.hit > bump * 0.7;
      spot.set(y.x + Math.cos(y.heading) * side * 0.95 + Math.sin(y.heading) * 1.6, y.y + 0.5, y.z + Math.sin(y.heading) * side * 0.95 - Math.cos(y.heading) * 1.6);
      this.sound.hit(k);
      this.view.shake = Math.max(this.view.shake, 0.05 + 0.3 * k);
      this.view.kick = -9 * k;
      fx.sparkle(spot.x, spot.y, spot.z, y.vx * 0.7, y.vz * 0.7, Math.round(8 + 50 * k));
      if (wall && k > 0.22) fx.debris(spot.x, spot.y, spot.z, y.vx * 0.6, y.vz * 0.6, Math.round(2 + 9 * k), this.colour);
      if (wall && y.hitLoss > 0.3) {
        this.hud.hurt();
        for (let i = 0; i < 6; i++) fx.smoke(spot.x, spot.y - 0.2, spot.z, y.vx * 0.4, 1, y.vz * 0.4, 3.4, 0.35, 0.9, 0.7);
      }
      rumble(pad, 0.3 + 0.7 * k, 0.5 + 0.5 * k, 110 + 260 * k);
      if (this.t > 0) this.cheer = Math.max(this.cheer, 0.3 + 0.5 * k);
    } else if (y.scraping && y.speed > 5 && this.buzzWait <= 0) {
      this.buzzWait = 0.08;
      rumble(pad, 0.25, 0.6, 100);
    } else if (y.kerb && y.speed > 12 && this.buzzWait <= 0) {
      this.buzzWait = 0.09;
      rumble(pad, 0.08, 0.28, 90);
    } else if (edge > 0.05 && this.buzzWait <= 0) {
      // The front tyres at their limit, felt in your hands before it runs wide.
      this.buzzWait = 0.07;
      rumble(pad, 0, 0.05 + 0.2 * edge, 80);
    }
    this.sparkWait -= dt;
    const spark = this.sparkWait <= 0;
    if (spark) this.sparkWait = 0.025;
    // (And heard: they sing as they near it.)
    this.slide = Math.max(this.trailOf(y, this.trail, dt, spark), edge * 0.4);
    for (const r of this.rivals) this.trailOf(r.ai?.racer ?? r.net!.racer, r.trail, dt, spark);
    const run = this.finished ? 0 : y.run - this.ran;
    this.ran = y.run;
    fx.update(dt, clamp((this.view.speed - VIEW.streaks) / (1.05 - VIEW.streaks)) * (this.t > 0 && !this.deps.inside() ? 1 : 0), clamp(run, 0, 4));
  }

  /** What one car leaves behind it; how hard its tyres are sliding, 0–1. */
  private trailOf(r: Racer, trail: Trail, dt: number, spark: boolean): number {
    const fx = this.world.fx;
    const go = this.t >= 0;
    const v = r.speed;
    const t = r.tyres;
    let back = go ? t.slideRear : 0;
    const front = go ? t.slideFront : 0;
    if (go && r.spin > 0 && r.gas > 0.3) back = Math.max(back, 0.9);
    else if (go && r.gas > 0.6 && r.gear === 0 && v < 11) back = Math.max(back, 0.55);
    const k = Math.max(back, front * 0.8);
    const sin = Math.sin(r.heading);
    const cos = Math.cos(r.heading);
    for (let w = 0; w < 4; w++) {
      const o = w & 1 ? 0.86 : -0.86;
      const f = w < 2 ? -1.4 : 1.4;
      trail.wheels.wheel(w, r.x + sin * f + cos * o, r.y, r.z - cos * f + sin * o, w < 2 ? back : front, fx.marks);
    }
    trail.wheels.done();
    trail.puff -= dt * (12 + 46 * k);
    if (k > 0.3 && trail.puff <= 0) {
      trail.puff = 1;
      const w = Math.random() < 0.5 ? 0 : 1;
      fx.smoke(r.x - sin * 1.4 + cos * (w ? 0.86 : -0.86), r.y + 0.2, r.z + cos * 1.4 + sin * (w ? 0.86 : -0.86), r.vx * 0.32 + (Math.random() - 0.5) * 2, 0.7 + Math.random(), r.vz * 0.32 + (Math.random() - 0.5) * 2, 2 + 2.6 * k, 0.12 + 0.26 * k, 0.7 + 0.6 * k);
    } else if (trail.puff < 0) trail.puff = 0;
    if (!go && r.gas > 0.3 && Math.random() < dt * 16) {
      // Exhaust, shimmering on the grid.
      const side = Math.random() < 0.5 ? -1 : 1; // the pipes come out either side, ahead of the back wheels
      fx.smoke(r.x + cos * side * 1.15 - sin * 0.56, r.y + 0.25, r.z + sin * side * 1.15 + cos * 0.56, cos * side * 1.8 - sin, 0.4, sin * side * 1.8 + cos, 0.8, 0.07 + 0.08 * r.revs, 0.8, 0.8);
    }
    if (spark && r.scraping && v > 6) fx.sparkle(r.x + cos * r.scraping + sin * (Math.random() * 3 - 1.5), r.y + 0.4, r.z + sin * r.scraping - cos * (Math.random() * 3 - 1.5), r.vx * 0.6, r.vz * 0.6, v > 25 ? 3 : 2);
    return k;
  }

  /** Put the cars where they are between the last two steps. */
  private draw(dt: number): void {
    const k = this.left / STEP;
    const y = this.you;
    y.pose(k, this.pose);
    if (y.gear > this.gearWas && y.gas > 0.5) this.car.pop(0.8);
    this.car.group.visible = true;
    this.car.show(this.pose, y.ghost > 0, dt, this.pose.braking && this.t >= 0, y.boost > 0);
    if (this.deps.inside() && this.t >= -RACE.countdown && !this.finished) this.car.group.visible = false;
    for (const r of this.rivals) {
      const o = r.ai?.racer ?? r.net!.racer;
      o.pose(r.ai ? k : 1, r.pose);
      const ghost = r.ai ? r.ai.racer.ghost : r.net!.ghost;
      r.view.show(r.pose, ghost > 0 && ghost < 90, dt, r.pose.braking && this.t >= 0, o.boost > 0);
    }
    this.world.tick(dt, this.pulse, this.cheer);
    this.cheer += (0.35 - this.cheer) * Math.min(1, dt * 0.4);
  }

  private camera(dt: number, input: ControlState, open: boolean): void {
    if (this.finished) {
      this.view.finish(this.overFor, dt, this.pose, this.you.s);
      return;
    }
    if (!this.skipped && this.t < -RACE.countdown) {
      const u = this.t - this.filmStart;
      const who = this.view.film(u, this.cast, this.pose, this.you.s);
      if (who >= 0 && who !== this.carded) {
        if (this.carded >= 0) this.hud.cut();
        this.carded = who;
        const pose = this.cast[who]!;
        const r = this.rivals.find((x) => x.pose === pose);
        const each = (SHOTS.dive - SHOTS.cars) / this.cast.length;
        if (r) this.hud.card(this.setup.net ? 'IN THE RACE' : `${SKILLS[this.setup.level].label.toUpperCase()}  ·  THE CAR TO BEAT`, r.name, each - 0.08);
        else this.hud.card(`${RACE.laps} LAPS TO SURVIVE`, 'YOU', each - 0.08);
        this.lampAt = this.t + each * 0.16;
        this.lampFor = r ? r.view : this.car;
      }
      if (this.lampFor && this.t > this.lampAt) {
        this.lampFor.lamps = 1;
        this.lampFor.pop(1);
        this.lampFor = null;
        this.sound.shift(true);
      }
      return;
    }
    const lookX = open ? 0 : input.drive.lookX;
    this.view.chase(dt, this.pose, this.you.s, lookX, !open && input.drive.lookBack, this.deps.inside());
  }
  private lampAt = 0;
  private lampFor: CarView | null = null;

  private noises(dt: number): void {
    const y = this.you;
    if (this.t >= 0 && y.gear !== this.gearWas) this.sound.shift(y.gear > this.gearWas);
    this.gearWas = y.gear;
    const film = !this.skipped && this.t < -RACE.countdown;
    const load = y.shifted > 0 ? (y.shiftUp ? 0 : 0.55) : y.gas;
    const show = film && this.shot === 2 ? 0.45 + 0.4 * Math.sin(this.t * 5) ** 2 : 0;
    const revs = film ? show : y.revs;
    if ((film && !show) || this.sound.real) this.deps.engine(null);
    else this.deps.engine(revs, film ? show : load, y.speed);
    const id = this.track.section(y.s).id;
    this.sound.drive(revs, film ? show * 0.5 : load, y.speed, this.finished ? 0 : this.slide, y.scraping && y.speed > 3 ? clamp(y.speed / 30, 0.3) : 0, LOUD[id] ?? 0.12, dt);
    for (let i = 0; i < 3; i++) {
      const r = this.rivals[i];
      if (!r) {
        this.sound.other(i, 0, 0, 999, 0, 0);
        continue;
      }
      const o = r.ai?.racer ?? r.net!.racer;
      const dx = o.x - y.x;
      const dz = o.z - y.z;
      const far = Math.hypot(dx, dz);
      const side = far > 0.5 ? (dx * Math.cos(y.heading) + dz * Math.sin(y.heading)) / far : 0;
      const closing = far > 0.5 ? -((o.vx - y.vx) * dx + (o.vz - y.vz) * dz) / far : 0;
      this.sound.other(i, o.revs, o.shifted > 0 ? (o.shiftUp ? 0 : 0.5) : o.gas, far, side, closing);
    }
  }

  private display(dt: number): void {
    const order = this.standings.order(this.runOf);
    const me = this.myRow;
    const place = Math.max(1, order.indexOf(me) + 1);
    const i = this.info;
    // The gap to whoever's next to you in the race: the one ahead, or if you're leading the one behind.
    const other = order[place === 1 ? 1 : place - 2];
    i.rival = null;
    if (other && !other.out && this.t > 0) {
      const m = this.you.run - this.runOf(other.id);
      const them = this.rivals.find((r) => r.id === other.id);
      const v = m > 0 ? (them?.ai?.racer.speed ?? them?.net?.racer.speed ?? 0) : this.you.speed;
      i.rival = other.name;
      i.gap = m / Math.max(16, v);
    }
    // A place won or lost, once it's stuck for a moment.
    if (this.t > 3 && !this.finished) {
      if (!this.place) this.place = place;
      this.placeFor = place === this.place ? 0 : this.placeFor + dt;
      if (this.placeFor > 0.35) {
        const up = place < this.place;
        this.place = place;
        this.placeFor = 0;
        this.hud.placed(up);
        this.hud.call(up ? (place === 1 ? 'YOU LEAD' : `UP TO P${place}`) : `DOWN TO P${place}`, up ? 'PLACE TAKEN' : 'PLACE LOST', up ? 'good' : 'bad', 1.3);
        if (up) {
          this.sound.roar(0.7);
          this.cheer = 1;
        }
      }
    } else if (!this.finished) this.place = 0;
    i.place = this.place || place;
    i.of = order.length;
    i.lap = this.standings.lap(me);
    i.laps = this.standings.laps;
    i.time = me.finish !== null ? me.last! : Math.max(0, this.t - me.lapStart);
    i.last = me.last;
    i.best = this.deps.bestLap();
    i.kmh = Math.abs(this.you.speed) * 3.6;
    i.revs = this.you.revs;
    i.gear = this.you.gear;
    i.section = this.track.section(this.you.s).name;
    this.hud.update(dt, i);
    let n = 0;
    for (const r of this.rivals) this.hud.dot(n++, r.pose.x, r.pose.z, r.css, false);
    this.hud.dot(n++, this.pose.x, this.pose.z, css(this.colour), true);
    this.hud.dotsUsed(n);
    // In a room, the last ones home have a time limit.
    if (this.setup.net && !this.finished) {
      let first = Infinity;
      for (const r of this.standings.rows) first = Math.min(first, r.finish ?? Infinity);
      const s = Math.ceil(first + RACE.net.finishSec - this.t);
      if (Number.isFinite(s) && s !== this.noteAt && s >= 0) {
        this.noteAt = s;
        this.hud.note(`FINISH WITHIN ${s} S`, 1.2);
      }
    }
    if (me.out && !this.finished) this.finish();
  }

  /** The results: kept up to date as the rest come home. A / Enter to race again, B / Esc to leave. */
  private over(dt: number, open: boolean): void {
    const was = this.overFor;
    this.overFor += dt;
    if (was < RACE.slowSec && this.overFor >= RACE.slowSec) {
      this.sound.slow(false);
      this.hud.cut();
    }
    if (this.overFor < RACE.slowSec + 0.35) return;
    const order = this.standings.order(this.runOf);
    const me = this.myRow;
    const place = order.indexOf(me) + 1;
    const rows: ResultRow[] = order.map((r, i) => ({
      place: r.finish !== null ? String(i + 1) : '–',
      name: r.name,
      time: r.finish !== null ? clock(r.finish) : r.out ? 'OUT' : `LAP ${this.standings.lap(r)}`,
      best: clock(r.best, true),
      you: r === me,
      colour: r === me ? css(this.colour) : (this.rivals.find((x) => x.id === r.id)?.css ?? '#777777'),
    }));
    const won = place === 1 && me.finish !== null;
    const title = me.finish === null ? 'OUT OF TIME' : won ? 'SLIPS WON' : 'SLIPS LOST';
    const boss = !this.setup.net || this.deps.isHost();
    const all = this.standings.done;
    const wait = !boss ? 'THE HOST STARTS THE NEXT RACE' : this.setup.net && !all ? 'WAITING FOR THE OTHERS TO FINISH' : null;
    const sub = `${place}${place === 1 ? 'ST' : place === 2 ? 'ND' : place === 3 ? 'RD' : 'TH'} PLACE${this.setup.net ? '' : `  ·  ${SKILLS[this.setup.level].label.toUpperCase()}`}${this.record ? '  ·  NEW BEST LAP' : ''}`;
    this.hud.result(title, sub, won, rows, footButtons(wait ? null : 'RACE AGAIN', wait), this.key, this.choose);
    if (open) {
      this.padsWere = [true, true];
      return;
    }
    const now = [false, false];
    for (const p of connectedPads()) for (const b of [0, 1]) if (p.buttons[b]?.pressed) now[b] = true;
    if (now[0] && !this.padsWere[0]) this.choose(true);
    else if (now[1] && !this.padsWere[1]) this.choose(false);
    this.padsWere = now;
  }

  private key = (e: KeyboardEvent): void => {
    if (e.repeat || this.menu) return;
    if (e.code === 'Enter') this.choose(true);
    else if (e.code === 'Escape' || e.code === 'Backspace') {
      e.stopImmediatePropagation();
      this.choose(false);
    }
  };

  private choose = (again: boolean): void => {
    if (this.overFor < RACE.slowSec + 0.6 || this.asked) return;
    if (again && this.setup.net && !(this.deps.isHost() && this.standings.done)) return;
    this.asked = true;
    // (Not from inside this frame's update: the race may be about to be taken down.)
    queueMicrotask(() => (again ? this.deps.again() : this.deps.leave()));
  };

  /** The tab's hidden: quiet till the next frame. */
  hush(): void {
    this.sound.hold(true, this.t);
    this.deps.engine(null);
  }

  /** Draw it. */
  render(): void {
    const film = this.t < -RACE.countdown && !this.skipped;
    // (The sun's shadows go where the camera's looking.)
    if (film && this.shot < 2) {
      this.world.camera.getWorldDirection(spot).multiplyScalar(30).add(this.world.camera.position);
      this.world.draw(spot.x, this.track.y[0]!, spot.z);
    } else this.world.draw(this.pose.x + Math.sin(this.pose.heading) * 12, this.pose.y, this.pose.z - Math.cos(this.pose.heading) * 12);
  }

  // ---- In a room ----

  private room(dt: number): void {
    const d = this.deps;
    const host = d.isHost();
    const real = performance.now() / 1000;
    if (host && this.goAt === null) {
      // Everyone's track is up (or we've waited long enough for it): the start, by the host's clock.
      const waiting = this.setup.players.some((p) => !this.ready.has(p) && d.players().includes(p));
      if (!waiting || real - this.made > RACE.net.readySec) {
        this.goAt = this.hostNow() + 0.25 - this.filmStart;
        d.send({ t: 'rl-go', n: this.setup.no, at: r3(this.goAt) });
      }
    }
    const was = this.t;
    this.t = this.goAt === null ? this.filmStart : this.hostNow() - this.goAt;
    if (this.goAt !== null && this.t < 0 && (!this.scored || Math.abs(this.t - was) > 0.25)) {
      this.scored = true;
      this.sound.intro(this.t);
    }
    if (this.goAt === null) this.scored = false;
    if (!host && (this.pingWait -= dt) <= 0) {
      // Often at first (one answer held up while the track loads would put the clock out), then now and then.
      this.pingWait = this.pings++ < 24 ? 0.2 : 2;
      d.send({ t: 'rl-ping', c: real });
    }
    if ((this.sendWait -= dt) <= 0) {
      this.sendWait = Math.max(0, this.sendWait + 1 / RACE.net.hz);
      const y = this.you;
      d.send({ t: 'rl-s', n: this.setup.no, p: [r3(this.t - this.left), r3(y.x), r3(y.z), r3(y.heading), r3(y.vx), r3(y.vz), r3(y.yawRate)], w: r3(y.steer), r: r3(y.run), g: r3(y.ghost), a: y.braking ? -1 : r3(y.gas), c: this.colour });
    }
    for (const r of this.rivals) r.net!.update(this.t, dt);
    if ((this.rosterWait -= dt) <= 0) {
      this.rosterWait = 0.5;
      const here = d.players();
      for (let i = this.rivals.length - 1; i >= 0; i--) {
        const r = this.rivals[i]!;
        if (here.includes(r.id) && r.net!.silent <= RACE.net.lost) continue;
        this.gone(r, 'IS OUT OF THE RACE');
        if (host) this.standings.drop(r.id);
      }
      // Not everyone gets to finish.
      const first = Math.min(...this.standings.rows.map((r) => r.finish ?? Infinity));
      if (host && this.t > first + RACE.net.finishSec) for (const r of this.standings.rows) this.standings.drop(r.id);
    }
    if (host && this.standings.version !== this.sentVersion) this.tell();
  }
  private scored = false;

  private gone(r: Rival, why: string): void {
    r.view.dispose();
    this.rivals.splice(this.rivals.indexOf(r), 1);
    if (this.t < 0) this.cast = this.cast.filter((p) => p !== r.pose);
    const row = this.standings.row(r.id);
    if (row && !row.out && row.finish === null) this.hud.note(`${r.name} ${why}`, 2);
  }

  private tell(): void {
    this.sentVersion = this.standings.version;
    this.deps.send({ t: 'rl-st', n: this.setup.no, r: this.standings.pack() });
  }

  /** A message about this race from player `from`. */
  receive(msg: Message, from: number): void {
    const d = this.deps;
    if (msg.t === 'rl-ping') {
      if (d.isHost()) d.send({ t: 'rl-pong', to: from, c: msg.c, h: performance.now() / 1000 });
      return;
    }
    if (msg.t === 'rl-pong') {
      if (msg.to !== d.me() || typeof msg.c !== 'number' || typeof msg.h !== 'number') return;
      const now = performance.now() / 1000;
      const trip = now - msg.c;
      // The quickest round trip gives the best idea of the host's clock.
      if (trip >= 0 && trip < this.bestTrip * 1.05) {
        const want = msg.h + trip / 2 - now;
        this.offset = this.bestTrip === Infinity || this.t < -0.5 ? want : this.offset + (want - this.offset) * 0.3;
        this.bestTrip = Math.min(this.bestTrip, trip);
      }
      return;
    }
    if (msg.n !== this.setup.no) return;
    const host = d.isHost();
    switch (msg.t) {
      case 'rl-ready':
        if (host) {
          this.ready.add(from);
          if (this.goAt !== null) d.send({ t: 'rl-go', n: this.setup.no, at: r3(this.goAt) });
        }
        break;
      case 'rl-go':
        if (!host && typeof msg.at === 'number') this.goAt = msg.at;
        break;
      case 'rl-s': {
        const r = this.rivals.find((x) => x.id === from);
        const p = msg.p;
        if (!r || !Array.isArray(p) || p.length !== 7 || !p.every((v) => typeof v === 'number' && Number.isFinite(v))) return;
        const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
        r.net!.receive(this.t, p as number[], num(msg.w), num(msg.r), num(msg.g), num(msg.a));
        const c = num(msg.c) & 0xffffff;
        // (Its paint is only ever changed before the start: nothing's made during a race.)
        if (c !== r.colour && this.t < -1) {
          const lamps = r.view.lamps;
          r.colour = c;
          r.css = css(c);
          r.view.dispose();
          r.view = new CarView(this.world.dusk.scene, c);
          r.view.lamps = lamps;
        }
        break;
      }
      case 'rl-cp':
        // The host keeps the record: only the next checkpoint counts, and not before it could have been reached.
        if (host && typeof msg.k === 'number' && typeof msg.s === 'number' && msg.s <= this.t + 0.5) this.standings.pass(from, msg.k, msg.s);
        break;
      case 'rl-st':
        if (!host) {
          const was = this.myRow.passed;
          this.standings.unpack(msg.r);
          const row = this.myRow;
          if (row.passed > was) this.passed(row.finish !== null ? 'finish' : row.passed > 1 && (row.passed - 1) % RACE.checkpoints === 0 ? 'lap' : 'yes');
        }
        break;
      case 'rl-quit': {
        const r = this.rivals.find((x) => x.id === from);
        if (r) this.gone(r, 'LEFT THE RACE');
        if (host) this.standings.drop(from);
        break;
      }
    }
  }

  dispose(): void {
    this.deps.engine(null);
    this.car.dispose();
    for (const r of this.rivals) r.view.dispose();
    this.rivals.length = 0;
    this.wheel.dispose();
    this.sound.dispose();
    this.hud.dispose();
    this.world.dispose();
  }
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** How much of `front`'s slipstream `car` gets, `gap` metres behind it. */
function tow(gap: number, car: Racer, front: Racer): number {
  if (gap < 3 || gap > HANDLING.towFrom || car.speed < 25 || front.speed < 20) return 0;
  const off = Math.abs(front.d - car.d);
  return off > HANDLING.towWide ? 0 : (1 - gap / HANDLING.towFrom) * (1 - off / HANDLING.towWide) * 1.6 > 1 ? 1 : (1 - gap / HANDLING.towFrom) * (1 - off / HANDLING.towWide) * 1.6;
}

/** Are two colours easy to tell apart? */
function far(a: number, b: number): boolean {
  const d = (s: number) => ((a >> s) & 255) - ((b >> s) & 255);
  return Math.hypot(d(16), d(8), d(0)) > 140;
}
