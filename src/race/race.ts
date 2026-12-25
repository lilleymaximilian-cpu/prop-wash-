import { Quaternion, Vector3, type Scene } from 'three';
import { rumble } from '../input/rumble';
import { connectedPads } from '../input/padStyle';
import type { ControlState } from '../input/controls';
import type { Message } from '../net/room';
import type { Car } from '../physics/car';
import type { CollisionWorld } from '../physics/collision';
import type { StrikeWorld } from '../strike/strikeWorld';
import type { GameMap } from '../world/map';
import { RaceDriver, RacingLine } from './ai';
import { CarShapes, CarView, poseQuat } from './carView';
import { RoadClear } from './clear';
import { RACE, type RaceDifficulty, SKILLS } from './config';
import { clock, RaceHud, type MapDot, type ResultRow } from './hud';
import { type Body, type CarPose, collide, newPose, type Pedals, Racer } from './racer';
import { NetRival } from './rival';
import { gridSpot, Scenery } from './scenery';
import { TyreSmoke } from './smoke';
import { type Row, Standings } from './standings';
import { Track, turn } from './track';

/** What the race needs from the rest of the game. */
export interface RaceDeps {
  scene: Scene;
  map: GameMap;
  strike: StrikeWorld;
  collision: CollisionWorld;
  car: Car;
  /** Your car's colour (hex). */
  colour(): number;
  night(): boolean;
  look(from: Vector3, at: Vector3, fov?: number, roll?: number): void;
  beep(kind: 'gate' | 'lap' | 'error'): void;
  impact(hard: number): void;
  say(text: string): void;
  /** The picture's height in pixels. */
  tall(): number;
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
}

/** Another car in the race. */
interface Rival {
  id: number;
  name: string;
  colour: number;
  view: CarView;
  pose: CarPose;
  /** Driven by the computer, or over the network. */
  ai: { racer: Racer; driver: RaceDriver } | null;
  net: NetRival | null;
}

const STEP = 1 / RACE.hz;
const AI_ID = 99;
const AI_COLOURS = [0xc81d16, 0x1c62d6, 0xe8b418];
const COAST: Pedals = { gas: 0, brake: 0, steer: 0, handbrake: 0 };
const HELP = 'RT / W: GO  ·  LT / S: BRAKE  ·  B / SPACE: HANDBRAKE  ·  A / R: BACK ON THE TRACK';

const eye = new Vector3();
const aim = new Vector3();
const spot = new Vector3();
const ray = new Vector3();
const quat = new Quaternion();

/** A race from the grid to the results: on your own against the computer, or against the players in your room. */
export class Race {
  readonly track: Track;
  readonly you: Racer;
  readonly clear: RoadClear;
  private readonly line: RacingLine;
  private readonly scenery: Scenery;
  private readonly smoke: TyreSmoke;
  private readonly shapes = new CarShapes();
  private readonly hud: RaceHud;
  readonly rivals: Rival[] = [];
  standings: Standings;
  /** Race clock: seconds from GO (below 0 before it). */
  t = 0;
  private setup: RaceSetup;
  private left = 0; // time not yet stepped
  private readonly pose = newPose();
  private auto: RaceDriver | null = null;
  private lit = -1;
  private wrongFor = 0;
  private stuckFor = 0;
  private overFor = -1;
  private noteAt = -1;
  private shownPlace = 0;
  // Camera.
  private camYaw = 0;
  private lookYaw = 0;
  private shake = 0;
  private fast = 0;
  // Effects.
  private sparkWait = 0;
  private smokeWait = 0;
  private hitWait = 0;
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

  constructor(
    private readonly deps: RaceDeps,
    setup: RaceSetup,
  ) {
    this.setup = setup;
    this.track = new Track(deps.collision);
    this.line = new RacingLine(this.track);
    this.scenery = new Scenery(this.track);
    this.scenery.setNight(deps.night());
    deps.scene.add(this.scenery.group);
    this.smoke = new TyreSmoke(deps.scene);
    this.smoke.setNight(deps.night());
    this.clear = new RoadClear(deps.map, deps.strike, deps.collision, this.track);
    this.hud = new RaceHud(this.track);
    this.you = new Racer(this.track);
    this.standings = new Standings([], RACE.laps, this.track.length);
    this.begin(setup);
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

  /** To the grid, for the first race or another one: the track stays up. */
  begin(setup: RaceSetup): void {
    this.setup = setup;
    const me = setup.net ? this.deps.me() : 1;
    this.hud.clearResult();
    this.hud.wrongWay(false);
    for (const r of this.rivals) r.view.dispose();
    this.rivals.length = 0;
    // Grid order: in a room it turns round each race; on your own, a quick rival starts ahead of you.
    const order = setup.net ? setup.players.map((_, i) => setup.players[(i + setup.no) % setup.players.length]!) : setup.level === 'hard' || setup.level === 'expert' ? [AI_ID, 1] : [1, AI_ID];
    order.forEach((id, i) => {
      const g = gridSpot(i);
      if (id === me) {
        this.you.place(g.run, g.d);
        return;
      }
      if (!setup.net) {
        const racer = new Racer(this.track);
        racer.place(g.run, g.d);
        const colour = AI_COLOURS.find((c) => far(c, this.deps.colour()))!;
        this.rivals.push({ id, name: 'RIVAL', colour, view: new CarView(this.deps.scene, colour, this.shapes), pose: newPose(), ai: { racer, driver: new RaceDriver(this.line, racer, setup.level) }, net: null });
      } else {
        const net = new NetRival(this.track);
        net.racer.place(g.run, g.d);
        const colour = AI_COLOURS[i % AI_COLOURS.length]!;
        this.rivals.push({ id, name: `P${id}`, colour, view: new CarView(this.deps.scene, colour, this.shapes), pose: newPose(), ai: null, net });
      }
    });
    this.standings = new Standings(order.map((id) => ({ id, name: id === me ? 'YOU' : id === AI_ID ? 'RIVAL' : `P${id}` })), RACE.laps, this.track.length);
    this.you.ghost = 0;
    this.auto = null;
    this.t = -(RACE.gridSec + RACE.countdown);
    this.left = 0;
    this.lit = -1;
    this.overFor = -1;
    this.wrongFor = this.stuckFor = 0;
    this.noteAt = -1;
    this.shownPlace = 0;
    this.goAt = null;
    this.ready.clear();
    this.made = performance.now() / 1000;
    this.claim = null;
    this.sentVersion = 0;
    this.asked = false;
    this.camYaw = this.you.heading;
    this.lookYaw = this.shake = this.fast = 0;
    this.scenery.next(0);
    this.scenery.lights(0, false);
    this.hud.help(HELP);
    this.hud.note(setup.net ? 'GET READY' : `1V1  ·  ${SKILLS[setup.level].label.toUpperCase()}  ·  ${RACE.laps} LAPS`, 2.4);
    if (setup.net) {
      if (this.deps.isHost()) this.ready.add(me);
      else this.deps.send({ t: 'rl-ready', n: setup.no });
    }
  }

  private get myRow(): Row {
    return this.standings.row(this.setup.net ? this.deps.me() : 1) ?? this.standings.rows[0]!;
  }

  private hostNow(): number {
    return performance.now() / 1000 + this.offset;
  }

  private runOf = (id: number): number => {
    const r = this.rivals.find((x) => x.id === id);
    return r ? (r.ai ? r.ai.racer.run : r.net!.racer.run) : this.you.run;
  };

  /** One frame. `open`: a menu's up, so your hands are off the wheel (on your own, `dt` is 0 and nothing moves). */
  update(dt: number, input: ControlState, open: boolean): void {
    if (this.setup.net) this.room(dt);
    else this.t += dt;
    this.lights();
    const before = this.you.run;
    const hands = open || this.finished ? COAST : input.drive;
    this.left = Math.min(0.12, this.left + dt);
    this.you.hit = 0;
    let bump = 0;
    while (this.left >= STEP) {
      this.left -= STEP;
      bump = Math.max(bump, this.step(this.t - this.left, hands));
    }
    this.crossings();
    if (dt > 0) {
      this.watch(dt, hands, before);
      this.effects(dt, bump, input.pad);
    }
    this.draw(dt);
    this.display(dt);
    if (this.finished) this.over(dt, open);
    this.clear.traffic();
  }

  /** One step of the physics, at race time `t`. How hard cars met. */
  private step(t: number, hands: Pedals): number {
    const go = t >= 0;
    let bump = 0;
    if (this.auto) this.auto.update(STEP, null, 0);
    this.you.step(STEP, go ? (this.auto ? this.auto.pedals : hands) : null);
    for (const r of this.rivals) {
      if (r.ai) {
        const { racer, driver } = r.ai;
        if (go) driver.update(STEP, this.you, this.you.run - racer.run);
        if (driver.wantsReset) {
          this.putBack(racer, this.standings.row(r.id)!);
          driver.cleared();
        }
        racer.step(STEP, go ? driver.pedals : null);
      }
      const body: Body = r.ai ? r.ai.racer : r.net!;
      if (go) bump = Math.max(bump, collide(this.you, body, r.ai ? r.ai.racer : null, STEP));
      // Put back on the track right on top of someone: untouchable until they're clear of each other.
      const near = Math.hypot(body.x - this.you.x, body.z - this.you.z) < 5.2;
      if (near && this.you.ghost > 0) this.you.ghost = Math.max(this.you.ghost, 0.2);
      if (near && r.ai && r.ai.racer.ghost > 0) r.ai.racer.ghost = Math.max(r.ai.racer.ghost, 0.2);
    }
    return bump;
  }

  /** Checkpoints gone past this frame: reckoned to the moment the line was crossed. */
  private crossings(): void {
    const gap = this.track.length / RACE.checkpoints;
    const now = this.t - this.left;
    const check = (row: Row, racer: Racer) => {
      while (row.finish === null && !row.out && now >= 0 && racer.run >= row.passed * gap) {
        const late = (racer.run - row.passed * gap) / Math.max(5, racer.speed);
        const got = this.standings.pass(row.id, row.passed, Math.max(row.at, now - Math.min(0.1, late)));
        if (got === 'no') break;
        if (racer === this.you) this.passed(got);
      }
    };
    if (!this.setup.net) {
      check(this.myRow, this.you);
      for (const r of this.rivals) check(this.standings.row(r.id)!, r.ai!.racer);
      return;
    }
    if (this.deps.isHost()) {
      check(this.myRow, this.you);
      return;
    }
    // A guest tells the host, whose word counts, and says so again if there's no answer.
    const row = this.myRow;
    if (row.finish !== null || row.out || now < 0 || this.you.run < row.passed * gap) return;
    if (this.claim?.k !== row.passed) {
      const late = (this.you.run - row.passed * gap) / Math.max(5, this.you.speed);
      this.claim = { k: row.passed, t: Math.max(row.at, now - Math.min(0.1, late)), sent: -9 };
    }
    if (now - this.claim.sent > 0.6) {
      this.claim.sent = now;
      this.deps.send({ t: 'rl-cp', n: this.setup.no, k: this.claim.k, s: r3(this.claim.t) });
    }
  }

  /** You've passed a checkpoint (and it's been counted). */
  private passed(got: 'yes' | 'lap' | 'finish'): void {
    const row = this.myRow;
    this.scenery.next(row.passed);
    if (got === 'yes') {
      if (row.passed > 1) this.deps.beep('gate');
      return;
    }
    this.deps.beep('lap');
    const lap = row.last!;
    const old = this.deps.bestLap();
    const record = old === null || lap < old;
    if (record) this.deps.saveBestLap(lap);
    if (got === 'finish') {
      this.finish();
      return;
    }
    const left = this.standings.laps - this.standings.lap(row) + 1;
    this.hud.note(`${clock(lap)}${record ? '  ·  NEW BEST LAP' : ''}${left === 1 ? '  ·  FINAL LAP' : ''}`, 2.8);
  }

  private finish(): void {
    if (this.finished) return;
    this.overFor = 0;
    this.padsWere = [true, true];
    this.hud.wrongWay(false);
    // The computer brings your car round while you read the results.
    this.auto = new RaceDriver(this.line, this.you, 'easy', () => 0.99);
    const place = this.standings.order(this.runOf).findIndex((r) => r === this.myRow) + 1;
    this.deps.say(place === 1 ? 'You made it. First across the line.' : 'Across the line.');
  }

  /** Back on the track at the last checkpoint passed, rolling, and untouchable for a moment. */
  private putBack(racer: Racer, row: Row): void {
    const run = row.passed > 0 ? ((row.passed - 1) * this.track.length) / RACE.checkpoints + 1 : racer.run;
    const others = [...this.rivals.map((r) => r.ai?.racer ?? r.net!.racer), this.you].filter((r) => r !== racer);
    // The lane with nobody in it.
    let best = 0;
    let room = -1;
    for (const d of [0, -2.4, 2.4]) {
      this.track.point(run, d, spot);
      const free = Math.min(12, ...others.map((o) => Math.hypot(o.x - spot.x, o.z - spot.z)));
      if (free > room + 0.5) {
        room = free;
        best = d;
      }
    }
    racer.place(run, best, RACE.reset.rollSpeed);
    racer.ghost = RACE.reset.ghostSec;
  }

  /** Asked for (A / R): only once you're slow, or facing the wrong way, so a slip of the thumb doesn't cost you the race. */
  reset(): void {
    if (this.t < 0 || this.finished) return;
    if (this.you.speed > 14 && this.wrongFor === 0) {
      this.hud.note('SLOW DOWN TO BE PUT BACK ON THE TRACK', 1.4);
      return;
    }
    this.backOn();
  }

  private backOn(): void {
    this.putBack(this.you, this.myRow);
    this.camYaw = this.you.heading;
    this.wrongFor = this.stuckFor = 0;
    this.hud.wrongWay(false);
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

  private lights(): void {
    const c = RACE.countdown;
    const k = this.t >= 0 ? c + 1 : this.t < -c ? 0 : Math.floor(this.t + c) + 1;
    if (k === this.lit) return;
    const jumped = this.lit < 0 || k < this.lit;
    this.lit = k;
    this.scenery.lights(Math.min(3, k), k > c);
    if (jumped && k === 0) return;
    if (k > c) {
      this.hud.big('GO', 1);
      this.hud.help(null);
      this.deps.beep('lap');
    } else if (k > 0) {
      this.hud.big(String(c + 1 - k), 1);
      this.deps.beep('gate');
    }
  }

  /** Sparks, smoke, thumps. */
  private effects(dt: number, bump: number, pad: Gamepad | null): void {
    const y = this.you;
    this.hitWait -= dt;
    const hard = Math.max(y.hit, bump);
    if (hard > 2.2 && this.hitWait <= 0) {
      this.hitWait = 0.22;
      const k = Math.min(1, hard / 16);
      this.deps.impact(0.15 + 0.6 * k);
      this.shake = Math.max(this.shake, 0.06 + 0.22 * k);
      rumble(pad, 0.25 + 0.7 * k, 0.4 + 0.6 * k, 90 + 160 * k);
    }
    this.sparkWait -= dt;
    if (y.scraping && y.speed > 8 && this.sparkWait <= 0) {
      this.sparkWait = 0.09;
      spot.set(y.x + Math.cos(y.heading) * y.scraping, y.y + 0.45, y.z + Math.sin(y.heading) * y.scraping);
      this.deps.strike.fx.sparks(spot, y.y, y.hit > 3 ? 9 : 2);
      rumble(pad, 0.1, 0.3, 70);
    }
    this.smokeWait -= dt;
    if (this.smokeWait <= 0) {
      this.smokeWait = 0.03;
      this.slide(y);
      for (const r of this.rivals) this.slide(r.ai ? r.ai.racer : r.net!.racer);
    }
    this.smoke.update(dt, this.deps.tall());
  }

  private slide(r: Racer): void {
    const off = r.gas > 0.7 && this.t >= 0 && r.speed < 9;
    if (Math.abs(r.side) < 3 && !off) return;
    const s = Math.sin(r.heading);
    const c = Math.cos(r.heading);
    const w = Math.random() < 0.5 ? -0.85 : 0.85;
    this.smoke.puff(r.x - s * 1.35 + c * w, r.y, r.z + c * 1.35 + s * w, r.vx, r.vz);
  }

  /** Put the cars where they are between the last two steps. */
  private draw(dt: number): void {
    const k = this.left / STEP;
    this.you.pose(k, this.pose);
    this.deps.car.follow(this.pose, poseQuat(this.pose, quat), dt);
    const seen = this.you.ghost <= 0 || this.you.ghost % 0.24 < 0.16;
    if (this.deps.car.group.visible !== seen) this.deps.car.group.visible = seen;
    for (const r of this.rivals) {
      if (r.ai) r.ai.racer.pose(k, r.pose);
      else r.net!.racer.pose(1, r.pose);
      const ghost = r.ai ? r.ai.racer.ghost : r.net!.ghost;
      r.view.show(r.pose, ghost > 0 && ghost < 90, dt);
    }
  }

  private display(dt: number): void {
    const order = this.standings.order(this.runOf);
    const me = this.myRow;
    const place = Math.max(1, order.indexOf(me) + 1);
    // The gap to whoever's next to you in the race: the one ahead, or if you're leading the one behind.
    const other = order[place === 1 ? 1 : place - 2];
    let rival: { name: string; gap: number } | null = null;
    if (other && !other.out && this.t > 0) {
      const m = this.you.run - this.runOf(other.id);
      const chasing = m > 0 ? this.rivals.find((r) => r.id === other.id) : null;
      const v = m > 0 ? (chasing?.ai?.racer.speed ?? chasing?.net?.racer.speed ?? 0) : this.you.speed;
      rival = { name: other.name, gap: m / Math.max(16, v) };
    }
    if (this.t > 4 && !this.finished && place !== this.shownPlace) {
      if (this.shownPlace && place < this.shownPlace) this.hud.note(place === 1 ? 'YOU TAKE THE LEAD' : `UP TO ${place}`, 1.4);
      this.shownPlace = place;
    }
    const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
    const dots: MapDot[] = this.rivals.map((r) => ({ x: r.pose.x, z: r.pose.z, colour: css(r.colour), you: false }));
    dots.push({ x: this.pose.x, z: this.pose.z, colour: css(this.deps.colour()), you: true });
    this.hud.update(
      dt,
      {
        place,
        of: order.length,
        lap: this.standings.lap(me),
        laps: this.standings.laps,
        time: me.finish !== null ? me.last! : Math.max(0, this.t - me.lapStart),
        last: me.last,
        best: this.deps.bestLap(),
        kmh: this.pose.speed < 0 ? -this.pose.speed * 3.6 : this.you.speed * 3.6,
        rival,
      },
      dots,
    );
    // In a room, the last ones home have a time limit.
    const first = Math.min(...this.standings.rows.map((r) => r.finish ?? Infinity));
    if (this.setup.net && !this.finished && Number.isFinite(first)) {
      const s = Math.ceil(first + RACE.net.finishSec - this.t);
      if (s !== this.noteAt && s >= 0) {
        this.noteAt = s;
        this.hud.note(`FINISH WITHIN ${s} S`, 1.2);
      }
    }
    if (me.out && !this.finished) this.finish();
  }

  /** The results: kept up to date as the rest come home. A / Enter to race again, B / Esc to leave. */
  private over(dt: number, open: boolean): void {
    this.overFor += dt;
    if (this.overFor < 1.1) return;
    const order = this.standings.order(this.runOf);
    const me = this.myRow;
    const place = order.indexOf(me) + 1;
    const rows: ResultRow[] = order.map((r, i) => ({
      place: r.finish !== null ? String(i + 1) : '–',
      name: r.name,
      time: r.finish !== null ? clock(r.finish) : r.out ? 'OUT' : `LAP ${this.standings.lap(r)}`,
      best: clock(r.best, true),
      you: r === me,
      colour: `#${(r === me ? this.deps.colour() : (this.rivals.find((x) => x.id === r.id)?.colour ?? 0x777777)).toString(16).padStart(6, '0')}`,
    }));
    const title = me.finish === null ? 'OUT OF TIME' : place === 1 ? 'YOU WIN' : `${place}${place === 2 ? 'ND' : place === 3 ? 'RD' : 'TH'} PLACE`;
    const boss = !this.setup.net || this.deps.isHost();
    const all = this.standings.done;
    const foot = boss ? (this.setup.net && !all ? 'WAITING FOR THE OTHERS TO FINISH  ·  B / ESC: LEAVE' : 'A / ENTER: RACE AGAIN  ·  B / ESC: LEAVE') : 'THE HOST STARTS THE NEXT RACE  ·  B / ESC: LEAVE';
    this.hud.result(title, place === 1 && me.finish !== null, rows, foot, this.key);
    if (open) {
      this.padsWere = [true, true];
      return;
    }
    const now = [false, false];
    for (const p of connectedPads()) for (const b of [0, 1]) if (p.buttons[b]?.pressed) now[b] = true;
    if (now[0] && !this.padsWere[0]) this.pick(true);
    else if (now[1] && !this.padsWere[1]) this.pick(false);
    this.padsWere = now;
  }

  private key = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    if (e.code === 'Enter') this.pick(true);
    else if (e.code === 'Escape' || e.code === 'Backspace') {
      e.stopImmediatePropagation();
      this.pick(false);
    }
  };

  private pick(again: boolean): void {
    if (this.overFor < 1.6 || this.asked) return;
    if (again && this.setup.net && !(this.deps.isHost() && this.standings.done)) return;
    this.asked = true;
    // (Not from inside this frame's update: the race may be about to be taken down.)
    queueMicrotask(() => (again ? this.deps.again() : this.deps.leave()));
  }

  /** The view: behind your car, wider the faster you go, never through a wall. */
  camera(dt: number, view: 'chase' | 'bonnet', input: ControlState, open: boolean): void {
    const C = RACE.camera;
    const p = this.pose;
    const s = Math.min(1, Math.max(0, p.speed) / RACE.car.top);
    this.fast += (s - this.fast) * Math.min(1, dt * 3);
    const fov = C.fov + (C.fovFast - C.fov) * this.fast * this.fast;
    const lookX = open ? 0 : input.drive.lookX;
    const behind = !open && input.drive.lookBack;
    this.lookYaw += (lookX * 2.4 - this.lookYaw) * Math.min(1, dt * 8);
    this.shake *= Math.exp(-dt * 7);
    const jolt = () => (Math.random() - 0.5) * this.shake;
    this.deps.car.showBody(view === 'chase');
    if (view === 'bonnet') {
      const h = p.heading + this.lookYaw + (behind ? Math.PI : 0);
      eye.set(p.x + Math.sin(p.heading) * 0.35, p.y + 1.12 + jolt(), p.z - Math.cos(p.heading) * 0.35);
      aim.set(eye.x + Math.sin(h) * 20, eye.y + Math.sin(p.pitch) * (behind ? -20 : 20) - 0.5, eye.z - Math.cos(h) * 20);
      this.deps.look(eye, aim, fov + 6, -p.roll * 0.6);
      return;
    }
    // It swings round after the car, a little late, and part-way towards where the car's really heading.
    const drift = p.speed > 6 ? Math.max(-0.5, Math.min(0.5, Math.atan2(p.side, p.speed))) * 0.55 : 0;
    this.camYaw = turn(this.camYaw + turn(p.heading + drift - this.camYaw) * (1 - Math.exp(-C.follow * dt)));
    const h = this.camYaw + this.lookYaw + (behind ? Math.PI : 0);
    const far = C.back + this.fast * 0.9;
    aim.set(p.x, p.y + 1.15, p.z);
    eye.set(p.x - Math.sin(h) * far, p.y + C.up, p.z + Math.cos(h) * far);
    // Up with the ground behind, so a crest doesn't come between you.
    const back = this.track.height(this.you.s - far * Math.cos(turn(h - this.track.heading(this.you.s))), this.you.d);
    eye.y = Math.max(eye.y, back + 1.7);
    ray.copy(eye).sub(aim);
    const reach = ray.length();
    const wall = this.deps.collision.rayStatic(aim, ray.divideScalar(reach), reach + 0.4);
    if (wall !== null) eye.copy(aim).addScaledVector(ray, Math.max(1.6, wall - 0.4));
    aim.set(p.x + Math.sin(h) * 5, p.y + 0.95 + jolt(), p.z - Math.cos(h) * 5);
    eye.x += jolt();
    eye.y += jolt();
    this.deps.look(eye, aim, fov);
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
        this.goAt = this.hostNow() + RACE.gridSec + RACE.countdown;
        d.send({ t: 'rl-go', n: this.setup.no, at: r3(this.goAt) });
      }
    }
    this.t = this.goAt === null ? -(RACE.gridSec + RACE.countdown) : this.hostNow() - this.goAt;
    if (!host && (this.pingWait -= dt) <= 0) {
      // Often at first (one answer held up while the track loads would put the clock out), then now and then.
      this.pingWait = this.pings++ < 24 ? 0.2 : 2;
      d.send({ t: 'rl-ping', c: real });
    }
    if ((this.sendWait -= dt) <= 0) {
      this.sendWait = Math.max(0, this.sendWait + 1 / RACE.net.hz);
      const y = this.you;
      d.send({ t: 'rl-s', n: this.setup.no, p: [r3(this.t - this.left), r3(y.x), r3(y.z), r3(y.heading), r3(y.vx), r3(y.vz), r3(y.yawRate)], w: r3(y.steer), r: r3(y.run), g: r3(y.ghost), a: y.braking ? -1 : r3(y.gas), c: d.colour() });
    }
    for (const r of this.rivals) r.net!.update(this.t, dt);
    if ((this.rosterWait -= dt) <= 0) {
      this.rosterWait = 0.5;
      const here = d.players();
      for (const r of [...this.rivals]) {
        const gone = !here.includes(r.id) || r.net!.silent > RACE.net.lost;
        const row = this.standings.row(r.id);
        if (gone) {
          r.view.dispose();
          this.rivals.splice(this.rivals.indexOf(r), 1);
          if (row && !row.out && row.finish === null) this.hud.note(`${r.name} IS OUT OF THE RACE`, 2);
        }
        if (gone && host) this.standings.drop(r.id);
      }
      // Not everyone gets to finish.
      const first = Math.min(...this.standings.rows.map((r) => r.finish ?? Infinity));
      if (host && this.t > first + RACE.net.finishSec) for (const r of this.standings.rows) this.standings.drop(r.id);
    }
    if (host && this.standings.version !== this.sentVersion) this.tell();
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
        if (c !== r.colour) {
          r.colour = c;
          r.view.dispose();
          r.view = new CarView(d.scene, c, this.shapes);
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
        if (r) {
          r.view.dispose();
          this.rivals.splice(this.rivals.indexOf(r), 1);
          this.hud.note(`${r.name} LEFT THE RACE`, 2);
        }
        if (host) this.standings.drop(from);
        break;
      }
    }
  }

  setNight(on: boolean): void {
    this.scenery.setNight(on);
    this.smoke.setNight(on);
  }

  dispose(): void {
    this.clear.restore();
    for (const r of this.rivals) r.view.dispose();
    this.rivals.length = 0;
    this.scenery.dispose();
    this.shapes.dispose();
    this.smoke.dispose();
    this.hud.dispose();
    this.deps.car.group.visible = true;
    this.deps.car.showBody(true);
  }
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** Are two colours easy to tell apart? */
function far(a: number, b: number): boolean {
  const d = (s: number) => ((a >> s) & 255) - ((b >> s) & 255);
  return Math.hypot(d(16), d(8), d(0)) > 140;
}
