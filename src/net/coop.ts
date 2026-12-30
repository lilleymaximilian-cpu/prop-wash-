import type RAPIER from '@dimforge/rapier3d-compat';
import { Vector3, type Matrix4, type Quaternion, type Scene } from 'three';
import { config } from '../config';
import { ALL_BOMB_IDS, type BombId, type BombSpec } from '../loadout';
import { bladeReaches } from '../strike/strikeWorld';
import type { ShotHit, StrikePlan, StrikeResult, StrikeWorld, WorldSync } from '../strike/strikeWorld';
import { RemoteDrone, type NetLook } from './remoteDrone';
import { RemoteWalker, type SeatFrame, type WalkerMsg } from './remoteWalker';
import { carSeats } from '../physics/carSeats';
import { RemoteCar } from './remoteCar';
import type { CollisionWorld } from '../physics/collision';
import type { Pilot } from '../strike/pilot';
import { packShot, unpackShot, type Shot } from '../strike/ragdoll';
import { vehicleMass, type KindId, type Obstacle } from '../strike/vehicle';
import { Room, type Message } from './room';

/** Position updates per second for your own drone. */
const DRONE_HZ = 20;
const mid = new Vector3();
/** World snapshots per second from the host. */
const WORLD_HZ = 2;

export interface CoopHooks {
  strike: StrikeWorld;
  /** The physics world, for other players' pilots' hit capsules and cars. */
  world: RAPIER.World;
  collision: CollisionWorld;
  scene: Scene;
  /**
   * A strike has played out. `mine` is true for this player's own bomb (on a
   * guest that's when the host's answer arrives); `n` matches the number
   * detonate() returned.
   */
  strikeLanded(result: StrikeResult, at: Vector3, bomb: BombSpec, player: number, mine: boolean, n: number): void;
  /** The holed blimp came down (told by the host). */
  blimpDown(): void;
  /** Your own car's world matrix (into `out`), kind and whether its bodywork is drawn, while the others can see it, else null: for drawing who's sat in it. */
  localCar(out: Matrix4): { kind: string; body: boolean } | null;
  /** Something to tell the pilot, e.g. "P2 JOINED". */
  notice(text: string): void;
  /** A game-mode message ("rl-…" Race for Slips, "sb-…" Sniper Battle) from player `from`. */
  game(msg: Message, from: number): void;
  /** Someone on foot punched or shot someone down (`mine`: it was this player's). */
  punched(result: StrikeResult, player: number, mine: boolean, shot: boolean): void;
  /** Someone's car ran people down (`mine`: it was this player's car). */
  rammed(result: StrikeResult, player: number, mine: boolean): void;
  /** Another player on foot punched this player's pilot. */
  knockedOut(by: number, from: Vector3): void;
  /** Another player shot this player's pilot for `damage` (from `from`). */
  /** `vehicle`: the round hit the vehicle they're in, not them. */
  shot(by: number, damage: number, from: Vector3, head: boolean, vehicle: boolean, hit: Shot | null): void;
  /** Another player shot this player's drone out of the sky. */
  droneShot(by: number): void;
  /** Another player's car hit yours at `at`: your car's velocity changes by `dv` and it spins by `spin` (rad/s). */
  bumped(by: number, dv: Vector3, spin: number, at: Vector3, speed: number): void;
  /** Another player fired a round from `a` that landed at `b` (for the flash, tracer and sound). */
  gunfire(a: Vector3, b: Vector3, player: number, suppressed: boolean, heavy: number): void;
}

/** This player's pilot on foot, as the others should see it (null while flying or driving). */
export interface LocalWalker {
  pilot: Pilot;
  /** Just killed: tell the others once, with where the blow came from. */
  died: Vector3 | null;
  /** Who killed them (player number), 0 if nobody in particular. */
  by: number;
  /** Killed by a round through the head: their body crumples where they stood. */
  head?: boolean;
  /** How they were killed (ragdoll.packShot), so every screen drops the body the same way. */
  shot?: number[] | null;
  /** Thrown out of a moving car and tumbling: the velocity they were thrown at (null when on their feet). */
  tumble: Vector3 | null;
  /** In a car: whose (player number; your own when driving) and which seat (0 the driver's); null on foot. */
  seat: { car: number; index: number } | null;
  /** Health left (0–100), for the bar over their head on the others' screens. */
  hp?: number;
}

/** This player's car while they're driving it or out of it on foot. */
export interface LocalCar {
  pos: Vector3;
  quat: Quaternion;
  model: string;
  colour: number;
  /** Speed along the way it's facing (m/s, − = reversing). */
  speed: number;
  /** A tank's turret, turned from the front (rad). */
  turret?: number;
  /** How far up its gun is (rad), its moving part (0–1: a blade, a launcher, a radar switched on) and how knocked about it is (0–1). */
  up?: number;
  special?: number;
  damage?: number;
  /** Its lamps: 1 braking, 2 reversing, 4 lights on (added up). */
  lamps?: number;
}

/** This player's drone, as the others should see it. */
export interface LocalDrone {
  pos: Vector3;
  quat: Quaternion;
  /** False while crashed or in the aftermath (it's not there to see). */
  visible: boolean;
  look: NetLook;
}

/**
 * Co-op strike: up to four pilots in the same world, joined with a room code.
 *
 * The host runs the world for everyone. Guests run their own copy too (so it
 * moves smoothly), but the host decides:
 *   - Every bomb goes to the host, which works out who it hit (a StrikePlan)
 *     and sends that to everyone, so the same people die everywhere. A guest
 *     sees its own fireball at once and the kills a moment later.
 *   - Twice a second the host sends a snapshot of the world (who's alive,
 *     where the walkers and vehicles are, the team score), and guests correct
 *     anything that has drifted. Only the host brings the dead back.
 * Each pilot flies their own drone on their own machine, with no delay, and
 * sends where it is 20 times a second; the host passes that on to the others.
 */
export class Coop {
  /** One line on the state of the connection, for the Multiplayer menu. */
  status = 'Offline: flying solo.';
  private room: Room | null = null;
  private readonly remotes = new Map<number, RemoteDrone>();
  private readonly walkers = new Map<number, RemoteWalker>();
  /** Show or hide the other players' P tags and health bars. */
  showTags(on: boolean): void {
    for (const w of this.walkers.values()) w.showTag(on);
  }

  /** Where another player's pilot on foot is now (null when they aren't out on foot). */
  walkerAt(player: number): Vector3 | null {
    const w = this.walkers.get(player);
    return w && w.shown ? w.position : null;
  }

  /** Where the other players' pilots on foot are (only those out on foot now). */
  walkerPositions(out: Vector3[]): void {
    for (const w of this.walkers.values()) if (w.shown) out.push(w.position);
  }
  private readonly cars = new Map<number, RemoteCar>();
  /** Was this player's car being sent at the last update (so the others hear when it goes). */
  private wasCar = false;
  /** Where your pilot was at the last update, and whether you were out on foot (for how far a kill was). */
  private readonly mePos = new Vector3();
  private meOnFoot = false;
  /** Was this player on foot at the last update (so the others hear when they stop). */
  private wasWalking = false;
  /** Player numbers in the room (the host's list, sent to guests). */
  private roster: number[] = [];
  private droneTimer = 0;
  private worldTimer = 0;
  private bombs = 0;

  constructor(private readonly hooks: CoopHooks) {}

  /** In a room with at least the connection up (hosting or joined). */
  get active(): boolean {
    return this.room !== null && this.room.open && this.room.me > 0;
  }

  /** Bytes sent and received so far (for the performance overlay), null when not in a room. */
  async traffic(): Promise<{ in: number; out: number } | null> {
    return this.active && this.room ? this.room.traffic() : null;
  }

  get isHost(): boolean {
    return this.active && this.room?.role === 'host';
  }

  get isGuest(): boolean {
    return this.active && this.room?.role === 'guest';
  }

  get code(): string {
    return this.room?.code ?? '';
  }

  get me(): number {
    return this.room?.me ?? 0;
  }

  /** Pilots in the room, this one included. */
  get pilots(): number {
    return Math.max(1, this.roster.length);
  }

  /** Everyone's player numbers, this one included. */
  get players(): number[] {
    return this.roster.length ? [...this.roster] : [this.me];
  }

  /** Send a game-mode message to everyone else in the room. */
  sendGame(msg: Message): void {
    if (this.active) this.room?.send(msg);
  }

  /**
   * Where the other players are, for the mini map: each one's pilot on foot
   * (or in a seat), else their car, else their drone in the air.
   */
  teamBlips(out: { x: number; z: number; player: number }[]): void {
    out.length = 0;
    const seen = new Set<number>();
    const add = (player: number, at: Vector3) => {
      if (seen.has(player)) return;
      seen.add(player);
      out.push({ x: at.x, z: at.z, player });
    };
    for (const [n, w] of this.walkers) if (w.shown) add(n, w.position);
    for (const [n, c] of this.cars) if (c.present) add(n, c.pos);
    for (const [n, r] of this.remotes) if (r.shown) add(n, r.position);
  }

  /** Is player `n` aiming a gun (or anything else worth an armed response)? */
  aimingPlayer(n: number): boolean {
    return !!this.walkers.get(n)?.pilot.aiming;
  }

  /** Where player `n` is and whether they're on foot (else in a car), or null: dead, or in the air. */
  whereIs(n: number): { at: Vector3; onFoot: boolean } | null {
    const w = this.walkers.get(n);
    if (w?.shown) return { at: w.position, onFoot: !w.riding };
    const c = this.cars.get(n);
    return c?.present ? { at: c.pos, onFoot: false } : null;
  }
  /** Another player's body on foot, as it's posed now, to hang things on. */
  bodyOf(n: number): Pilot | null {
    const w = this.walkers.get(n);
    return w?.shown && !w.riding ? w.pilot : null;
  }

  /** The other players, for zombie mode: where each is, and whether on foot (else in a car). */
  zombiePlayers(out: { player: number; at: Vector3; onFoot: boolean }[]): void {
    const seen = new Set<number>();
    for (const [n, w] of this.walkers)
      if (w.shown && n !== this.me) {
        seen.add(n);
        out.push({ player: n, at: w.position, onFoot: !w.riding });
      }
    for (const [n, c] of this.cars)
      if (c.present && !seen.has(n) && n !== this.me) {
        seen.add(n);
        out.push({ player: n, at: c.pos, onFoot: false });
      }
  }

  /** Short line for the OSD, or null when not in a room. */
  get osdLine(): string | null {
    if (!this.active) return null;
    return `CO-OP ${this.code}  P${this.me}  ${this.pilots} PILOT${this.pilots === 1 ? '' : 'S'}`;
  }

  /** Open a room for others to join. */
  host(): void {
    this.leave();
    this.status = 'Opening a room…';
    const room = Room.host({
      open: () => {
        this.roster = [1];
        this.status = `Hosting room ${room.code}. Tell your friends the code.`;
      },
      message: (msg, from) => this.fromGuest(msg, from),
      join: (player) => {
        this.roster = room.players();
        room.send({ t: 'roster', players: this.roster });
        room.sendTo(player, { t: 'world', w: this.hooks.strike.syncState() });
        this.hooks.notice(`P${player} JOINED`);
        this.status = `Hosting room ${room.code}: ${this.pilots} pilots.`;
      },
      leave: (player) => this.playerLeft(player),
      failed: (reason) => this.closed(reason),
    });
    this.room = room;
  }

  /** Join a friend's room. */
  join(code: string): void {
    this.leave();
    this.status = `Joining room ${code}…`;
    const room = Room.join(code, {
      open: () => {
        // From now on the host decides who lives and dies.
        this.hooks.strike.authority = false;
        this.status = `In room ${room.code} as P${room.me}.`;
        this.hooks.notice(`JOINED ROOM ${room.code}`);
      },
      message: (msg, from) => this.fromHost(msg, from),
      join: () => undefined,
      leave: () => undefined,
      failed: (reason) => this.closed(reason),
    });
    this.room = room;
  }

  /** Leave the room (or close it, for the host). The world carries on as single player. */
  leave(): void {
    if (!this.room) return;
    this.room.close();
    this.closed('Offline: flying solo.');
  }

  /**
   * Your bomb went off at `at`. Single player and host: work it out and play
   * it out now, and return what it did. Guest: show the fireball, ask the
   * host, and return null; strikeLanded() reports the result with number `n`.
   */
  detonate(at: Vector3, bombId: BombId, hit?: ShotHit): { result: StrikeResult | null; n: number } {
    const strike = this.hooks.strike;
    const bomb = config.bombs[bombId];
    const n = ++this.bombs;
    if (this.isGuest && this.room) {
      if (bomb.fireball > 0) strike.blast(at, bomb);
      this.room.send({ t: 'bomb', at: vec(at), b: bombId, n, x: hit });
      return { result: null, n };
    }
    const plan = hit ? strike.shotPlan(hit) : strike.plan(at, bomb);
    const result = strike.apply(at, bomb, plan);
    if (this.isHost) this.room?.send({ t: 'strike', at: vec(at), b: bombId, plan, by: 1, n });
    return { result, n };
  }

  /** You got into road vehicle `i` (see StrikeWorld.takeVehicle): it leaves the road for everyone. */
  /** Bonus points (a long shot): single player and host add them to the score; a guest asks the host. */
  addPoints(n: number): void {
    if (this.isGuest && this.room) this.room.send({ t: 'pts', n: Math.round(n) });
    else this.hooks.strike.addPoints(n);
  }

  takeVehicle(i: number): void {
    this.hooks.strike.takeVehicle(i);
    if (this.isGuest && this.room) this.room.send({ t: 'take', v: i });
  }

  /**
   * Your punch hit person `i` (see StrikeWorld.punchTarget), thrown from `from`.
   * Single player and host: knock them down now and return what it got.
   * Guest: ask the host, and return null; punched() reports it when it's done.
   */
  punch(i: number, from: Vector3, shot = false, head = false, hit?: Shot): StrikeResult | null {
    const r = head ? 2 : shot ? 1 : 0;
    const x = hit ? packShot(hit) : undefined;
    if (this.isGuest && this.room) {
      this.room.send({ t: 'melee', i, f: vec(from), r, x });
      return null;
    }
    const result = this.hooks.strike.punch(i, from, true, shot ? SHOT_THROW : PUNCH_THROW, head, hit);
    if (this.isHost) this.room?.send({ t: 'punch', i, f: vec(from), by: 1, r, x });
    return result;
  }

  /**
   * Your car hit these people and bikes (indices), facing `heading` at
   * `speed`. Single player and host: they're knocked down now and you get
   * what it got. A guest asks the host, which checks your car is there,
   * knocks them down for everyone and tells you (hooks.rammed).
   */
  ram(people: number[], bikes: number[], heading: number, speed: number): StrikeResult | null {
    if (this.isGuest && this.room) {
      this.room.send({ t: 'ram', p: people, b: bikes, h: r3(heading), v: r3(speed) });
      return null;
    }
    const result = this.hooks.strike.ram(people, bikes, heading, speed, true);
    if (result && this.isHost) this.room?.send({ t: 'rammed', p: people, b: bikes, h: r3(heading), v: r3(speed), by: this.me });
    return result;
  }

  /** The other player on foot whose body is collider `handle`, or 0. */
  playerByHandle(handle: number): number {
    for (const w of this.walkers.values()) if (w.shown && w.hitbox.owns(handle)) return w.player;
    return 0;
  }

  /** Every other player's vehicle that's about. */
  *carsAbout(): Generator<RemoteCar> {
    for (const c of this.cars.values()) if (c.hasData && c.present) yield c;
  }

  /** Where each other player's drone is that's in the air (each in turn into `out`). */
  *dronesUp(out: Vector3): Generator<Vector3> {
    for (const r of this.remotes.values()) if (r.shown) yield out.copy(r.position);
  }

  /** Someone in the gunner's seat (seat 1) of your own vehicle: which way they're aiming (rad, world), else null. */
  gunnerAim(): { yaw: number; pitch: number } | null {
    for (const w of this.walkers.values()) if (w.player !== this.me && w.riding?.car === this.me && w.riding.index === 1) return { yaw: w.aimYaw, pitch: w.aimPitch };
    return null;
  }

  /** A round hit collider `handle`: if it's another player's car with someone in it, who takes it (the driver first). */
  occupantOfCar(handle: number): number {
    for (const [owner, c] of this.cars) {
      if (!c.hasData || c.colliderHandle !== handle) continue;
      if (this.hasDriver(owner)) return owner;
      for (const w of this.walkers.values()) if (w.riding?.car === owner && w.player !== this.me) return w.player;
    }
    return 0;
  }

  /** Did a round that hit collider `handle` on player `player` hit their head? */
  headshot(player: number, handle: number): boolean {
    return !!this.walkers.get(player)?.hitbox.isHead(handle);
  }

  /** The other player whose car is collider `handle`, or 0. */
  carByHandle(handle: number): number {
    for (const [player, c] of this.cars) if (c.colliderHandle === handle && c.hasData) return player;
    return 0;
  }

  /** How fast player `player`'s car is going (m/s, into `out`). */
  carVelocity(player: number, out: Vector3): Vector3 {
    const c = this.cars.get(player);
    return c ? out.copy(c.velocity) : out.set(0, 0, 0);
  }

  /** Rough mass (kg) of player `player`'s car. */
  carMass(player: number): number {
    const c = this.cars.get(player);
    return c ? vehicleMass(c.kind as KindId) : Infinity;
  }

  /** Where player `player`'s car is (its ground point), or null. */
  carCentre(player: number): Vector3 | null {
    return this.cars.get(player)?.pos ?? null;
  }

  /** The other players' cars, as things on the road for traffic to stop behind. */
  carObstacles(out: Obstacle[]): void {
    for (const c of this.cars.values()) if (c.hasData && c.present) {
      out.push({ x: c.pos.x, z: c.pos.z, r: c.halfWidth, player: true });
      if (c.kind === 'bus') for (const f of [-4.2, 4.2]) {
        const p = c.local(f, 0, new Vector3());
        out.push({ x: p.x, z: p.z, r: c.halfWidth, player: true });
      }
    }
  }

  /** Your car hit player `target`'s at `at` (at `speed` m/s): shove theirs by `dv`, spinning it by `spin` rad/s. */
  bumpCar(target: number, dv: Vector3, spin: number, at: Vector3, speed: number): void {
    this.room?.send({ t: 'bump', target, v: [r3(dv.x), r3(dv.z)], s: r3(spin), a: vec(at), sp: r3(speed) });
  }

  /** A car knocked road vehicle `i` (sliding at (vx, vz) m/s, spinning `spin` deg/s): everyone sees it go. */
  knockVehicle(i: number, vx: number, vz: number, spin: number): void {
    this.hooks.strike.knockVehicle(i, vx, vz, spin);
    this.room?.send({ t: 'vknock', i, v: [r3(vx), r3(vz)], s: r3(spin) });
  }

  private bumpFrom(msg: Message, from: number): void {
    const at = toVec(msg.a);
    const v = Array.isArray(msg.v) ? msg.v.map(Number) : [];
    if (!at || v.length !== 2 || !v.every(Number.isFinite)) return;
    const clamp = (n: number, m: number) => Math.max(-m, Math.min(m, n));
    this.hooks.bumped(from, new Vector3(clamp(v[0]!, 25), 0, clamp(v[1]!, 25)), clamp(Number(msg.s) || 0, 7), at, clamp(Number(msg.sp) || 0, 60));
  }

  private knockFrom(msg: Message): void {
    const v = Array.isArray(msg.v) ? msg.v.map(Number) : [];
    const i = Number(msg.i);
    if (!Number.isInteger(i) || v.length !== 2 || !v.every(Number.isFinite)) return;
    const clamp = (n: number, m: number) => Math.max(-m, Math.min(m, n));
    this.hooks.strike.knockVehicle(i, clamp(v[0]!, 25), clamp(v[1]!, 25), clamp(Number(msg.s) || 0, 720));
  }

  /** You shot player `target` on foot for `damage`, from `from`: tell them. */
  shootPlayer(target: number, damage: number, from: Vector3, head = false, vehicle = false, hit?: Shot): void {
    this.room?.send({ t: 'shotP', target, d: damage, f: vec(from), hd: head ? 1 : 0, v: vehicle ? 1 : 0, x: hit ? packShot(hit) : undefined });
  }

  /**
   * Another player's drone a round from `from` along `dir` passes through
   * before `max` m: who it belongs to and how far along, or null.
   */
  droneAlong(from: Vector3, dir: Vector3, max: number): { player: number; dist: number } | null {
    let best: { player: number; dist: number } | null = null;
    const to = new Vector3();
    for (const [player, r] of this.remotes) {
      if (!r.shown) continue;
      to.copy(r.position).sub(from);
      const along = to.dot(dir);
      if (along < 0 || along > max) continue;
      if (to.addScaledVector(dir, -along).lengthSq() > DRONE_HIT_R * DRONE_HIT_R) continue;
      if (!best || along < best.dist) best = { player, dist: along };
    }
    return best;
  }

  /** The other players on foot within a blade's reach (see bladeReaches): number and chest. */
  slashPlayers(from: Vector3, fwd: Vector3, reach: number): { player: number; chest: Vector3 }[] {
    const out: { player: number; chest: Vector3 }[] = [];
    for (const w of this.walkers.values()) {
      if (!w.shown) continue;
      const chest = w.chest(new Vector3());
      if (bladeReaches(from, fwd, reach, chest)) out.push({ player: w.player, chest });
    }
    return out;
  }

  /** Where other players have just swung a katana. */
  swingsHeard(cb: (at: Vector3) => void): void {
    for (const w of this.walkers.values()) if (w.takeSwing()) cb(w.position);
  }

  /** You shot player `target`'s drone down: tell them. */
  shootDrone(target: number): void {
    this.room?.send({ t: 'shotD', target });
  }

  /** A round you fired from `a` landing at `b`: the others see and hear it. */
  gunfire(a: Vector3, b: Vector3, suppressed: boolean, heavy = 1): void {
    this.room?.send({ t: 'shot', a: vec(a), b: vec(b), s: suppressed ? 1 : 0, h: Math.round(heavy * 100) / 100 });
  }

  /**
   * Your punch from `fist` along `dir`: the number of another player on foot
   * it knocks out (they're told), or 0 if it doesn't reach one.
   */
  punchPlayer(fist: Vector3, dir: Vector3, reach: number): number {
    const at = new Vector3();
    for (const w of this.walkers.values()) {
      if (!w.shown) continue;
      w.chest(at).sub(fist);
      const ahead = at.dot(dir);
      if (ahead < -0.35 || ahead > reach) continue;
      if (at.addScaledVector(dir, -ahead).length() > 0.6) continue;
      this.room?.send({ t: 'punchP', target: w.player, f: vec(fist) });
      return w.player;
    }
    return 0;
  }

  /**
   * Another player's car that has `at` inside it (grown by `margin`), with
   * who's driving and how fast it's going, or null.
   */
  carAt(at: Vector3, margin: number): { player: number; velocity: Vector3 } | null {
    for (const [player, c] of this.cars) if (c.contains(at, margin)) return { player, velocity: c.velocity };
    return null;
  }

  /** The nearest other player on foot to `at`, or null if none. */
  nearestWalker(at: Vector3): Vector3 | null {
    let best: Vector3 | null = null;
    for (const w of this.walkers.values()) {
      if (w.shown && (!best || w.position.distanceToSquared(at) < best.distanceToSquared(at))) best = w.position;
    }
    return best;
  }

  /** Where a player's car is drawn (yours from the hooks), for the pilots sat in it. */
  private readonly seatFrame: SeatFrame = (player, out) => {
    if (player === this.me) return this.hooks.localCar(out);
    const c = this.cars.get(player);
    if (!c?.hasData) return null;
    c.frame(out);
    return { kind: c.kind, body: c.bodyShown };
  };

  /** Another player's car, as drawn here (null if they haven't got one out). */
  /** Is anyone at the wheel of `player`'s car (them, as far as we've heard)? */
  hasDriver(player: number): boolean {
    for (const w of this.walkers.values()) if (w.player === player && w.riding?.car === player && w.riding.index === 0) return true;
    return false;
  }

  carOf(player: number): RemoteCar | null {
    const c = this.cars.get(player);
    return c?.hasData ? c : null;
  }

  /** The nearest other player's car to `at`, with how far its middle is (m); null if there are none. */
  /** Every other player's car. */
  eachCar(f: (c: RemoteCar) => void): void {
    this.cars.forEach(f);
  }

  nearestCar(at: Vector3): { player: number; car: RemoteCar; distance: number } | null {
    let best: { player: number; car: RemoteCar; distance: number } | null = null;
    for (const [player, c] of this.cars) {
      if (!c.hasData) continue;
      const distance = c.local(0, c.height / 2, mid).distanceTo(at);
      if (!best || distance < best.distance) best = { player, car: c, distance };
    }
    return best;
  }

  /**
   * The seat to sit in, in player `driver`'s car: `want` if no one else has it
   * (a clash goes to the lower player number), else the first free passenger
   * seat; −1 if the car's full.
   */
  seatIn(driver: number, want = -1): number {
    const c = this.cars.get(driver);
    if (!c) return -1;
    const seats = carSeats(c.kind).length;
    const taken = new Map<number, number>();
    for (const w of this.walkers.values()) {
      const r = w.riding;
      if (r && r.car === driver && w.player !== this.me) taken.set(r.index, Math.min(w.player, taken.get(r.index) ?? Infinity));
    }
    const free = (i: number) => i > 0 && i < seats && (!taken.has(i) || taken.get(i)! > this.me);
    if (free(want)) return want;
    for (let i = 1; i < seats; i++) if (!taken.has(i)) return i;
    return -1;
  }

  /** Host: the holed blimp has come down; tell the guests. */
  blimpDown(): void {
    if (this.isHost) this.room?.send({ t: 'blimpDown' });
  }

  /** Send your drone, send the world (host), and move the other drones. */
  /** Off somewhere else (a race): the others are told you're not about, once, and then nothing more until you're back. */
  rest(): void {
    this.room?.send({ t: 'drone', p: [0, -50, 0], q: [0, 0, 0, 1], s: 0 });
    this.room?.send(walkerMsg(null, 0, null, 0, null, false));
    this.room?.send({ t: 'car', s: 0 });
    this.wasWalking = this.wasCar = false;
  }

  update(dt: number, local: LocalDrone, walker: LocalWalker | null, car: LocalCar | null): void {
    const now = performance.now() / 1000;
    for (const r of this.remotes.values()) r.update(now);
    for (const w of this.walkers.values()) w.update(now, dt, this.seatFrame);
    for (const c of this.cars.values()) c.update(now);
    this.meOnFoot = !!walker;
    if (walker) this.mePos.copy(walker.pilot.pos);
    const room = this.room;
    if (!room || !this.active) return;
    // Your death goes at once, not on the next tick.
    if (walker?.died) {
      const m = walkerMsg(walker.pilot, 1, walker.died, walker.by, null, !!walker.head);
      if (walker.shot) m.x = walker.shot;
      room.send(m);
      walker.died = null;
    }
    this.droneTimer += dt;
    if (this.droneTimer >= 1 / DRONE_HZ) {
      this.droneTimer = 0;
      const q = local.quat;
      room.send({ t: 'drone', p: vec(local.pos), q: [r4(q.x), r4(q.y), r4(q.z), r4(q.w)], s: local.visible ? 1 : 0, l: local.look });
      if (walker || this.wasWalking) room.send(walkerMsg(walker?.pilot ?? null, walker?.tumble ? 2 : 0, walker?.tumble ?? null, 0, walker?.seat ?? null, false, walker?.hp));
      this.wasWalking = walker !== null;
      if (car) {
        const cq = car.quat;
        room.send({ t: 'car', s: 1, p: vec(car.pos), q: [r4(cq.x), r4(cq.y), r4(cq.z), r4(cq.w)], k: car.model, c: car.colour, v: r3(car.speed), ty: r3(car.turret ?? 0), la: car.lamps ?? 0, u: r3(car.up ?? 0), sp: r3(car.special ?? 0), dm: r3(car.damage ?? 0) });
      } else if (this.wasCar) room.send({ t: 'car', s: 0 });
      this.wasCar = car !== null;
    }
    if (room.role !== 'host') return;
    this.worldTimer += dt;
    if (this.worldTimer >= 1 / WORLD_HZ) {
      this.worldTimer = 0;
      room.send({ t: 'world', w: this.hooks.strike.syncState() });
    }
  }

  /** Host: a message from guest `from` (the connection says who; the message's own `from` isn't trusted). */
  private fromGuest(msg: Message, from: number): void {
    const room = this.room;
    if (!room) return;
    if (msg.t === 'drone') {
      this.droneUpdate(from, msg);
      room.send({ ...msg, from }, from);
    } else if (msg.t === 'bomb') {
      const at = toVec(msg.at);
      const bombId = toBombId(msg.b);
      if (!at || !bombId) return;
      const bomb = config.bombs[bombId];
      // Rounds from a gun say what they hit (see StrikeWorld.shotAt); everything else is planned here.
      const hit = toShotHit(msg.x);
      if (bombId === 'rounds' && !hit) return;
      const plan = hit ? this.hooks.strike.shotPlan(hit) : this.hooks.strike.plan(at, bomb);
      const result = this.hooks.strike.apply(at, bomb, plan);
      room.send({ t: 'strike', at: vec(at), b: bombId, plan, by: from, n: msg.n });
      this.hooks.strikeLanded(result, at, bomb, from, false, 0);
    } else if (msg.t === 'pts') {
      const n = Number(msg.n);
      if (Number.isFinite(n) && n > 0 && n <= 3000) this.hooks.strike.addPoints(Math.round(n));
    } else if (msg.t === 'take') {
      const v = Number(msg.v);
      if (Number.isInteger(v) && v >= 0) this.hooks.strike.takeVehicle(v);
    } else if (msg.t === 'walker') {
      this.walkerUpdate(from, msg);
      room.send({ ...msg, from }, from);
    } else if (msg.t === 'car') {
      this.carUpdate(from, msg);
      room.send({ ...msg, from }, from);
    } else if (msg.t === 'melee') {
      // A guest's punch: check they're on foot and near enough, then knock the person down for everyone.
      const at = toVec(msg.f);
      const i = Number(msg.i);
      const w = this.walkers.get(from);
      const head = msg.r === 2;
      const shot = msg.r === 1 || head;
      // On foot, or (shooting) riding in a car; a rifle reaches a long way.
      if (!at || !Number.isInteger(i) || !(w?.shown || (shot && w?.riding)) || w.position.distanceTo(at) > (shot ? 950 : 4)) return;
      const hit = unpackShot(msg.x) ?? undefined;
      const result = this.hooks.strike.punch(i, at, true, shot ? SHOT_THROW : PUNCH_THROW, head, hit);
      if (!result) return;
      room.send({ t: 'punch', i, f: vec(at), by: from, r: head ? 2 : shot ? 1 : 0, x: hit ? packShot(hit) : undefined });
      this.hooks.punched(result, from, false, shot);
    } else if (msg.t === 'ram') {
      // A guest's car hit people: only those near where their car is here (it's a moment behind) go down.
      const c = this.cars.get(from);
      const h = Number(msg.h);
      const v = Number(msg.v);
      if (!c?.hasData || !Number.isFinite(h) || !Number.isFinite(v) || Math.abs(v) > 80) return;
      const strike = this.hooks.strike;
      const near = (p: Vector3 | null) => !!p && p.distanceTo(c.pos) < 8;
      const people = indices(msg.p).filter((i) => near(strike.personAt(i)));
      const bikes = indices(msg.b).filter((i) => near(strike.vehicleAt(i)));
      const result = strike.ram(people, bikes, h, v, true);
      if (!result) return;
      room.send({ t: 'rammed', p: people, b: bikes, h: r3(h), v: r3(v), by: from });
      this.hooks.rammed(result, from, false);
    } else if (msg.t === 'punchP') {
      const at = toVec(msg.f);
      if (!at) return;
      if (msg.target === this.me) this.hooks.knockedOut(from, at);
      else room.send({ ...msg, from }, from);
    } else if (msg.t === 'shotP') {
      const at = toVec(msg.f);
      if (!at) return;
      if (msg.target === this.me) this.hooks.shot(from, clampDamage(msg.d), at, msg.hd === 1, msg.v === 1, unpackShot(msg.x));
      else room.send({ ...msg, from }, from);
    } else if (msg.t === 'shotD') {
      if (msg.target === this.me) this.hooks.droneShot(from);
      else room.send({ ...msg, from }, from);
    } else if (msg.t === 'bump') {
      if (msg.target === this.me) this.bumpFrom(msg, from);
      else room.send({ ...msg, from }, from);
    } else if (msg.t === 'vknock') {
      this.knockFrom(msg);
      room.send({ ...msg, from }, from);
    } else if (msg.t === 'shot') {
      const a = toVec(msg.a);
      const b = toVec(msg.b);
      if (!a || !b) return;
      this.hooks.gunfire(a, b, from, msg.s === 1, heaviness(msg.h));
      room.send({ ...msg, from }, from);
    } else if (msg.t === 'rl-s' || msg.t.startsWith('sb-') || msg.t.startsWith('wl-') || msg.t.startsWith('hx-') || msg.t.startsWith('mv-')) {
      room.send({ ...msg, from }, from);
      this.hooks.game(msg, from);
    } else if (msg.t.startsWith('zb-') || msg.t.startsWith('rv-') || msg.t.startsWith('po-') || msg.t.startsWith('bk-') || msg.t.startsWith('rl-')) {
      // Zombie mode, Rifle 1v1, the police, the bank job and races: guests only report hits, which are the host's to judge (not passed on).
      this.hooks.game(msg, from);
    }
  }

  /** Guest: a message from the host (or relayed by it from another guest). */
  private fromHost(msg: Message, from: number): void {
    const strike = this.hooks.strike;
    switch (msg.t) {
      case 'drone':
        if (from !== this.me) this.droneUpdate(from, msg);
        break;
      case 'world':
        strike.applySync(msg.w as WorldSync);
        break;
      case 'strike': {
        const at = toVec(msg.at);
        const bombId = toBombId(msg.b);
        if (!at || !bombId) return;
        const bomb = config.bombs[bombId];
        const mine = msg.by === this.me;
        const result = strike.apply(at, bomb, msg.plan as StrikePlan, mine);
        this.hooks.strikeLanded(result, at, bomb, Number(msg.by), mine, Number(msg.n));
        break;
      }
      case 'blimpDown':
        this.hooks.blimpDown();
        break;
      case 'walker':
        if (from !== this.me) this.walkerUpdate(from, msg);
        break;
      case 'car':
        if (from !== this.me) this.carUpdate(from, msg);
        break;
      case 'rammed': {
        const h = Number(msg.h);
        const v = Number(msg.v);
        if (!Number.isFinite(h) || !Number.isFinite(v)) return;
        const result = strike.ram(indices(msg.p), indices(msg.b), h, v, true);
        if (result) this.hooks.rammed(result, Number(msg.by), msg.by === this.me);
        break;
      }
      case 'punch': {
        const at = toVec(msg.f);
        const i = Number(msg.i);
        if (!at || !Number.isInteger(i)) return;
        const head = msg.r === 2;
        const shot = msg.r === 1 || head;
        const result = strike.punch(i, at, true, shot ? SHOT_THROW : PUNCH_THROW, head, unpackShot(msg.x) ?? undefined);
        if (result) this.hooks.punched(result, Number(msg.by), msg.by === this.me, shot);
        break;
      }
      case 'shotP': {
        const at = toVec(msg.f);
        if (at && msg.target === this.me && from !== this.me) this.hooks.shot(from, clampDamage(msg.d), at, msg.hd === 1, msg.v === 1, unpackShot(msg.x));
        break;
      }
      case 'shotD':
        if (msg.target === this.me && from !== this.me) this.hooks.droneShot(from);
        break;
      case 'bump':
        if (msg.target === this.me && from !== this.me) this.bumpFrom(msg, from);
        break;
      case 'vknock':
        if (from !== this.me) this.knockFrom(msg);
        break;
      case 'shot': {
        const a = toVec(msg.a);
        const b = toVec(msg.b);
        if (a && b && from !== this.me) this.hooks.gunfire(a, b, from, msg.s === 1, heaviness(msg.h));
        break;
      }
      case 'punchP': {
        const at = toVec(msg.f);
        if (at && msg.target === this.me && from !== this.me) this.hooks.knockedOut(from, at);
        break;
      }
      case 'roster': {
        const players = Array.isArray(msg.players) ? msg.players.map(Number) : [];
        for (const p of players) if (!this.roster.includes(p) && p !== this.me && this.roster.length) this.hooks.notice(`P${p} JOINED`);
        for (const p of this.roster) if (!players.includes(p)) this.playerLeft(p);
        this.roster = players;
        break;
      }
      default:
        if ((msg.t.startsWith('rl-') || msg.t.startsWith('sb-') || msg.t.startsWith('wl-') || msg.t.startsWith('hx-') || msg.t.startsWith('mv-') || msg.t.startsWith('zb-') || msg.t.startsWith('rv-') || msg.t.startsWith('po-') || msg.t.startsWith('bk-')) && from !== this.me) this.hooks.game(msg, from);
    }
  }

  private droneUpdate(player: number, msg: Message): void {
    if (!Array.isArray(msg.p) || !Array.isArray(msg.q) || !Array.isArray(msg.l)) return;
    let r = this.remotes.get(player);
    if (!r) {
      r = new RemoteDrone(this.hooks.scene, player);
      this.remotes.set(player, r);
    }
    r.receive(performance.now() / 1000, msg.p as number[], msg.q as number[], msg.s === 1, msg.l as NetLook);
  }

  private carUpdate(player: number, msg: Message): void {
    let c = this.cars.get(player);
    if (msg.s !== 1 || !Array.isArray(msg.p) || !Array.isArray(msg.q)) {
      c?.dispose();
      this.cars.delete(player);
      return;
    }
    if (!c) {
      c = new RemoteCar(this.hooks.scene, this.hooks.collision);
      this.cars.set(player, c);
    }
    c.receive(performance.now() / 1000, msg.p as number[], msg.q as number[], String(msg.k), Number(msg.c), Number(msg.v), Number(msg.ty ?? 0), Number(msg.la ?? 0));
    c.receiveMore(Number(msg.u ?? 0), Number(msg.sp ?? 0), Number(msg.dm ?? 0));
  }

  private walkerUpdate(player: number, msg: Message): void {
    // Told of a pilot's death that you caused: say so.
    const downed = this.walkers.get(player);
    if (msg.d === 1 && msg.b === this.me && downed?.shown) {
      const far = this.meOnFoot ? `  ${Math.round(downed.position.distanceTo(this.mePos))} M` : '';
      this.hooks.notice(`P${player} DOWN${far}`);
    }
    if (!Array.isArray(msg.p)) return;
    let w = this.walkers.get(player);
    if (!w) {
      w = new RemoteWalker(this.hooks.scene, this.hooks.strike, this.hooks.world, player);
      this.walkers.set(player, w);
    }
    const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    w.receive(performance.now() / 1000, {
      p: (msg.p as unknown[]).map((v) => num(v)),
      h: num(msg.h),
      k: num(msg.k),
      ph: num(msg.ph),
      pu: num(msg.pu, -1),
      s: num(msg.s),
      d: num(msg.d),
      f: Array.isArray(msg.f) ? (msg.f as unknown[]).map((v) => num(v)) : undefined,
      w: num(msg.w),
      e: num(msg.e),
      pn: num(msg.pn),
      l: typeof msg.l === 'string' ? msg.l : undefined,
      r: Number.isInteger(msg.r) && (msg.r as number) > 0 && (msg.r as number) < 100 ? (msg.r as number) : undefined,
      st: num(msg.st),
      hs: num(msg.hs),
      c: num(msg.c),
      pc: num(msg.pc),
      kt: Array.isArray(msg.kt) ? msg.kt.map((v) => num(v)) : undefined,
      v: typeof msg.v === 'number' && Number.isFinite(msg.v) ? msg.v : undefined,
      sl: num(msg.sl),
      na: num(msg.na),
      tl: num(msg.tl),
      lk: num(msg.lk),
      hp: typeof msg.hp === 'number' && Number.isFinite(msg.hp) ? msg.hp : undefined,
      x: Array.isArray(msg.x) ? msg.x : undefined,
    });
  }

  private playerLeft(player: number): void {
    this.remotes.get(player)?.dispose();
    this.remotes.delete(player);
    this.walkers.get(player)?.dispose();
    this.walkers.delete(player);
    this.cars.get(player)?.dispose();
    this.cars.delete(player);
    this.hooks.notice(`P${player} LEFT`);
    const room = this.room;
    if (room?.role === 'host') {
      this.roster = room.players();
      room.send({ t: 'roster', players: this.roster });
      this.status = `Hosting room ${room.code}: ${this.pilots} pilot${this.pilots === 1 ? '' : 's'}.`;
    } else this.roster = this.roster.filter((p) => p !== player);
  }

  /** The room is gone (left, or the connection failed): back to single player. */
  private closed(reason: string): void {
    this.room = null;
    this.roster = [];
    for (const r of this.remotes.values()) r.dispose();
    this.remotes.clear();
    for (const w of this.walkers.values()) w.dispose();
    this.walkers.clear();
    this.wasWalking = false;
    for (const c of this.cars.values()) c.dispose();
    this.cars.clear();
    this.wasCar = false;
    this.hooks.strike.authority = true;
    this.status = reason;
    if (reason !== 'Offline: flying solo.') this.hooks.notice('CO-OP DISCONNECTED');
  }
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r4 = (v: number) => Math.round(v * 10000) / 10000;
const vec = (v: Vector3): number[] => [r3(v.x), r3(v.y), r3(v.z)];

function toVec(a: unknown): Vector3 | null {
  if (!Array.isArray(a) || a.length !== 3 || !a.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  return new Vector3(a[0], a[1], a[2]);
}

function toBombId(b: unknown): BombId | null {
  return typeof b === 'string' && (ALL_BOMB_IDS as string[]).includes(b) ? (b as BombId) : null;
}

/** Your pilot on foot for the others: where, which way, what the legs and fists are doing; or that you've stopped walking. */
/** How hard someone's thrown down by a punch and by a rifle round (m/s). */
const PUNCH_THROW = 7;
const SHOT_THROW = 4.5;
/** How close a round has to pass to another player's drone to bring it down (m). */
const DRONE_HIT_R = 0.45;

/** A round's damage from another player, kept sane. */
/** A list of indices from a message (at most 40, whole numbers only). */
function indices(v: unknown): number[] {
  return Array.isArray(v) ? v.slice(0, 40).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 10000) : [];
}

function clampDamage(d: unknown): number {
  const n = Number(d);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

function walkerMsg(p: Pilot | null, dead: 0 | 1 | 2, from: Vector3 | null, by: number, seat: { car: number; index: number } | null = null, head = false, hp?: number): Message {
  if (!p) return { t: 'walker', p: [0, 0, 0], h: 0, k: 0, ph: 0, pu: -1, s: 0, d: 0 };
  const msg: WalkerMsg & { t: string } = {
    t: 'walker',
    p: vec(p.pos),
    h: r3(p.heading),
    k: p.air ? 3 : p.gait,
    ph: r3(p.phase % (Math.PI * 2)),
    pu: r3(p.punch),
    s: 1,
    d: dead,
  };
  if (from) msg.f = vec(from);
  if (by) msg.b = by;
  if (head) msg.hs = 1;
  if (p.aiming) msg.w = 1;
  if (p.aimPitch) msg.e = r3(p.aimPitch);
  if (p.rifleKey) msg.l = p.rifleKey;
  if (p.crouched) msg.c = 1;
  if (p.proned) msg.pn = 1;
  if (p.chute) msg.pc = 1;
  if (p.vault >= 0) msg.v = r3(p.vault);
  if (p.sliding) msg.sl = 1;
  if (!p.armed && !p.bladeOut) msg.na = 1;
  if (p.bladeOut) msg.kt = [p.blade.swing, r3(p.blade.t)];
  if (p.torch) msg.tl = 1;
  if (p.outfit === 'scientist') msg.lk = 1;
  else if (p.outfit === 'arctic') msg.lk = 2;
  else if (p.outfit === 'recon') msg.lk = 3;
  if (hp !== undefined) msg.hp = Math.round(Math.max(0, Math.min(100, hp)));
  if (seat) {
    msg.r = seat.car;
    msg.st = seat.index;
  }
  return msg as unknown as Message;
}

/** How heavy a gun another player fired (shot sound), kept to a sane range. */
function heaviness(h: unknown): number {
  return typeof h === 'number' && Number.isFinite(h) ? Math.min(2, Math.max(0.5, h)) : 1;
}

/** A round's hit on a vehicle or helicopter, from a message (or null if it doesn't make sense). */
function toShotHit(x: unknown): ShotHit | null {
  if (!x || typeof x !== 'object') return null;
  const h = x as Record<string, unknown>;
  const i = Number(h.i);
  const d = Number(h.d);
  if ((h.m !== 'v' && h.m !== 'h') || !Number.isInteger(i) || i < 0 || !(d > 0 && d <= 1)) return null;
  return { m: h.m, i, d };
}
