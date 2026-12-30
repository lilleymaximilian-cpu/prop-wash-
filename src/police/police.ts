import { smokeBetween } from '../strike/gadgets';
import { BoxGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Vector3, type Color, type Scene } from 'three';
import type { CollisionWorld } from '../physics/collision';
import type { Message } from '../net/room';
import type { Figure } from '../strike/figure';
import type { PartRenderer } from '../strike/partRenderer';
import type { Shot } from '../strike/ragdoll';
import type { StrikeWorld } from '../strike/strikeWorld';
import { BASE, COMBAT_ZONE } from '../world/layout';
import { footHeight } from '../world/roads';
import { BANK } from '../world/layout';
import { inBank } from '../world/structures/bank';
import { BANK_WAYS_IN, type BankNav } from '../heist/bankNav';
import { lyingLow } from '../world/structures/garages';
import { terrainHeight } from '../world/terrain';
import { CORRIDOR_BEAT, inArmoury, inStation, POLICE_BAYS, STATION_EXIT, STATION_FLOOR, STATION_STAFF, stationPoint } from '../world/structures/policeStation';
import { POLICE_STATION } from '../world/layout';
import { Car, type CarWorld } from './car';
import { POLICE, type Crime } from './config';
import { SHIELD } from './draw';
import { PoliceHeli } from './heli';
import { KIND_LIST, Officer, POSES, specOf, type UnitKind } from './officer';
import type { PolicePose } from './poses';
import { gateStop, nearestStop, roadStops } from './routes';
import { Wanted } from './wanted';
import { Ways } from './ways';

/*
 * The police: station staff, patrols, and the answer to anyone who breaks the
 * law. In a room the host runs all of it (who's wanted, who's sent, what they
 * do) and tells the others, who show it and report their own crimes and hits.
 */

/** A player as the police see them. */
export interface Suspect {
  player: number;
  /** Their feet (or what they're in). */
  at: Vector3;
  mode: 'foot' | 'car' | 'heli' | 'away';
  vel: Vector3;
  /** Aiming, or a blade out. */
  armed: boolean;
}

export interface PoliceHooks {
  scene: Scene;
  strike: StrikeWorld;
  collision: CollisionWorld;
  isHost(): boolean;
  inRoom(): boolean;
  me(): number;
  suspects(): Suspect[];
  send(msg: Message): void;
  /** This player has been hit by an officer (or a soldier): `melee` with a baton. */
  hurt(damage: number, from: Vector3, by: UnitKind | 'heli'): void;
  arrested(): void;
  /** An officer (or the radio) says something this player can hear. */
  say(text: string, at: Vector3 | null, big?: boolean): void;
  shot(from: Vector3, to: Vector3, rifle: boolean): void;
  /** Open any shut door by here (not the cells). */
  openDoor(at: Vector3): void;
  starsChanged(stars: number, up: boolean): void;
}

const SHOUTS = ['STOP! POLICE!', 'POLICE! STAY WHERE YOU ARE!', 'HANDS WHERE I CAN SEE THEM!', 'DON’T MAKE THIS WORSE!'];
const ARMED_SHOUTS = ['ARMED POLICE! DROP IT!', 'SHOTS FIRED! NEED BACKUP!', 'DROP THE WEAPON!'];
const GUARD_SHOUTS = ['SECURITY! DROP IT!', 'GET THAT GUN DOWN!', 'SOMEBODY CALL IT IN!'];
const DEG = Math.PI / 180;
const wrap = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;
const turnTo = (a: number, b: number, step: number): number => a + Math.max(-step, Math.min(step, wrap(b - a)));
const bearing = (dx: number, dz: number): number => Math.atan2(dx, -dz) / DEG;
const r2 = (v: number): number => Math.round(v * 100) / 100;

const tmp = new Vector3();
const eye = new Vector3();
const chest = new Vector3();
const ring = new Vector3();
const dir = new Vector3();
const end = new Vector3();
const muzzle = new Vector3();
const m4 = new Matrix4();
const glass = new Matrix4();

const STAFF = STATION_STAFF.length + 1;
const BANK_GROUND = terrainHeight(BANK.x, BANK.z);

const between = ([a, b]: readonly [number, number]): number => a + (b - a) * Math.random();

export class Police {
  /** The ways round the inside of the bank, for anyone who has to go in. */
  bank: BankNav | null = null;
  /** A heist's on: who's in on it, and how far (m) the ones not going in keep back. */
  siege: { crew: () => number[]; cordon: number } | null = null;
  /** Whoever's on the bank job, from the moment it starts: anyone after one of them will take another if that one's out of it. */
  gang: (() => number[]) | null = null;
  /** The bank's guards have somebody to deal with, whether or not anyone's called it in. */
  robbing = false;
  /** Nobody's heard about anything yet: what the gang get up to goes unreported. */
  deaf = false;
  /** Those still to go in: tried one at a time till there's somewhere unseen to start from. */
  private readonly storming: UnitKind[] = [];
  /** Seconds between one of them coming in and the next. */
  private stormGap = 1;
  private stormIn = 0;
  /** How high up (m) whoever's thinking wants to get to, for the ways round the bank. */
  private destY = 0;
  private routed = 0;
  /** Off in the separate modes. */
  active = true;
  readonly officers: Officer[] = [];
  readonly cars: Car[] = [];
  readonly heli: PoliceHeli;
  private readonly ways: Ways;
  private frame = 0;
  private readonly spare: Officer[] = [];
  private readonly byBody = new Map<number, Officer>();
  private readonly wanted = new Map<number, Wanted>();
  private readonly shields: InstancedMesh;
  /** Which way each car was pointing last frame. */
  private readonly faced = new Map<number, number>();
  private readonly garage: number[];
  private readonly trucks: number[];
  /** Armed response cars (from three stars) and armoured trucks (from four). */
  private readonly armedCars: number[];
  private readonly armoured: number[];
  private nextId = 100;
  private now = 0;
  private people: Suspect[] = [];
  /** Being rung in: by `who`, or (−1) by whoever comes across the body. */
  private calls: { t: number; player: number; kind: Crime; at: Vector3; who: number; n: number }[] = [];
  private sendIn = 0;
  private patrolIn = 3;
  private sayIn = 0;
  private flash = 0;
  private heliFor = 0;
  private heliShot = 0;
  private staffIn = 0;
  /** What the host last said about each player: [stars, being looked for, seconds till the army or −1, held 0–1]. */
  private told = new Map<number, [number, number, number, number]>();
  private lastStars = 0;
  private readonly carWorld: CarWorld;
  /** Nearest siren (m), for the sound. */
  sirenAt = Infinity;

  constructor(private readonly h: PoliceHooks) {
    this.heli = new PoliceHeli(h.scene, h.collision.world);
    const service = h.strike.vehicles.flatMap((v, i) => (v.service ? [i] : []));
    this.garage = service.filter((i) => h.strike.vehicles[i]!.kindId === 'police');
    this.armedCars = service.filter((i) => h.strike.vehicles[i]!.kindId === 'armedCar');
    this.armoured = service.filter((i) => h.strike.vehicles[i]!.kindId === 'policeTruck');
    this.trucks = service.filter((i) => h.strike.vehicles[i]!.kindId === 'mrap');
    this.shields = new InstancedMesh(new BoxGeometry(SHIELD.w, SHIELD.h, 0.012), new MeshLambertMaterial({ color: 0xbfd8e6, transparent: true, opacity: 0.22, depthWrite: false }), 16);
    this.shields.frustumCulled = false;
    this.shields.count = 0;
    h.scene.add(this.shields);
    this.staff();
    h.strike.figures.add({ draw: (r) => this.draw(r) });
    this.ways = new Ways(h.collision);
    this.carWorld = {
      traffic: [],
      clear: (from, d, max) => h.collision.rayStatic(from, d, max) === null,
    };
  }

  // ------------------------------------------------------------ what the rest of the game asks

  byHandle(handle: number): Officer | null {
    const o = this.byBody.get(handle);
    return o?.alive && !o.aboard && this.active ? o : null;
  }

  /** This player's stars, whether they're out of sight, seconds till the army comes (−1 not coming, 0 here), and how far an arrest has got. */
  get mine(): { stars: number; hidden: boolean; /** Lying low in the lock-ups: 1 among them, 2 inside one. */ low: number; army: number; held: number } {
    const t = this.told.get(this.h.me());
    return t && this.active ? { stars: t[0], hidden: t[1] > 0, low: Math.max(0, t[1] - 1), army: t[2], held: t[3] } : { stars: 0, hidden: false, low: 0, army: -1, held: 0 };
  }

  starsOf(player: number): number {
    return this.told.get(player)?.[0] ?? 0;
  }

  /** May the army have a go at this player: five stars and they've arrived, or trespassing on a site of theirs. */
  armyMay(player: number, at: Vector3): boolean {
    if (!this.active) return true;
    if (Math.hypot(at.x - BASE.x, at.z - BASE.z) < POLICE.military.baseRadius) return true;
    if (POLICE.military.campDefends && Math.hypot(at.x - COMBAT_ZONE.x, at.z - COMBAT_ZONE.z) < COMBAT_ZONE.radius + POLICE.military.campMargin) return true;
    const t = this.told.get(player);
    return !!t && t[0] >= 5 && t[2] === 0;
  }

  /** This player has done something. */
  crime(kind: Crime, at: Vector3): void {
    if (!this.active) return;
    if (this.h.isHost()) this.reported(this.h.me(), kind, at);
    else this.h.send({ t: 'po-crime', k: kind, a: [r2(at.x), r2(at.y), r2(at.z)] });
  }

  /** This player's round (or blade, fist or car) hit an officer. Returns whether that looked like the end of them. */
  hit(o: Officer, damage: number, head: boolean, from: Vector3, shot: Shot | null = null, car = false): 'blocked' | 'hit' | 'down' {
    const blocked = !car && this.shielded(o, from) && !head;
    // A round to the head finishes anybody but a riot officer, whose helmet takes one.
    const d = blocked ? damage * POLICE.shieldLeak : head && o.kind !== 'riot' ? Math.max(damage, POLICE.headshot) : damage;
    if (blocked) this.h.strike.fx.sparks(o.chest(tmp), o.pos.y, 6);
    if (this.h.isHost()) this.wound(o, d, head, from, this.h.me(), shot);
    else this.h.send({ t: 'po-hit', i: o.id, d: r2(d), h: head ? 1 : 0, f: [r2(from.x), r2(from.y), r2(from.z)], p: shot ? [r2(shot.point.x), r2(shot.point.y), r2(shot.point.z)] : null, w: shot?.weapon ?? '' });
    return blocked ? 'blocked' : o.hp - (this.h.isHost() ? 0 : d) <= 0 ? 'down' : 'hit';
  }

  /** Host: a blast at `at`. `by` 0 for one nobody can pin on anybody (a drone's bomb). */
  blast(at: Vector3, radius: number, by: number): void {
    if (!this.active || !this.h.isHost()) return;
    for (const o of [...this.officers]) {
      if (!o.alive || o.aboard) continue;
      const d = o.chest(chest).distanceTo(at);
      if (d < radius) this.wound(o, 260 * (1 - d / radius) + 20, false, at.clone(), by, null, 14);
    }
    if (this.heli.on && !this.heli.down && this.heli.pos.distanceTo(at) < radius + 5) this.heliHit(1);
  }

  /** This player's car has run into somebody in uniform. */
  ram(inside: (p: Vector3, margin: number) => boolean, speed: number, from: Vector3): boolean {
    if (!this.active || speed < 3) return false;
    let any = false;
    for (const o of this.officers) {
      if (!o.alive || o.aboard || o.pos.distanceToSquared(from) > 60 || this.now - (this.rammed.get(o.id) ?? -9) < 1) continue;
      o.chest(tmp).y -= 0.5;
      if (!inside(tmp, 0.35)) continue;
      this.rammed.set(o.id, this.now);
      // A shield's no use against a car, nor's the armour behind it.
      this.hit(o, speed >= POLICE.runOver ? 1000 : speed * 14, false, from.clone(), null, true);
      any = true;
    }
    return any;
  }
  private readonly rammed = new Map<number, number>();

  /** Who a fist or a blade in front of `at` would reach. */
  within(at: Vector3, fwd: Vector3, reach: number): Officer | null {
    let best: Officer | null = null;
    let bd = reach;
    for (const o of this.officers) {
      if (!o.alive || o.aboard || !this.active) continue;
      const dx = o.pos.x - at.x;
      const dz = o.pos.z - at.z;
      const d = Math.hypot(dx, dz);
      if (d < bd && Math.abs(o.pos.y + 1.2 - at.y) < 1.4 && (d < 0.5 || (dx * fwd.x + dz * fwd.z) / d > 0.5)) {
        best = o;
        bd = d;
      }
    }
    return best;
  }

  /** This player's shot hit the helicopter. */
  shootHeli(power: number): boolean {
    if (!this.heli.on || this.heli.down) return false;
    if (this.h.isHost()) this.heliHit(power);
    else this.h.send({ t: 'po-heli', d: power });
    return true;
  }

  /** Mini-map blips. */
  blips(at: Vector3, range: number, out: (x: number, z: number, big: boolean) => void): void {
    if (!this.active) return;
    const mine = this.mine.stars > 0;
    for (const o of this.officers) if (o.alive && !o.aboard && (mine ? !o.post : false) && o.pos.distanceTo(at) < range) out(o.pos.x, o.pos.z, false);
    for (const c of this.cars) if (mine && c.siren && Math.hypot(c.x - at.x, c.z - at.z) < range) out(c.x, c.z, true);
    if (mine && this.heli.on) out(this.heli.pos.x, this.heli.pos.z, true);
  }

  /** Host: this player is dead, or has left: the police lose interest. */
  forget(player: number): void {
    const w = this.wanted.get(player);
    if (w?.stars) {
      w.clear();
      this.sendIn = 0;
    }
    if (!this.h.isHost() && player === this.h.me()) this.h.send({ t: 'po-dead' });
  }

  /** For testing. */
  setStars(player: number, n: number): void {
    const s = this.people.find((x) => x.player === player) ?? this.h.suspects().find((x) => x.player === player);
    if (s) this.of(player).set(n, s.at);
    this.sendIn = 0;
  }
  skipToArmy(player: number): void {
    this.of(player).army = POLICE.military.delaySec - 3;
  }

  /** Off (or back on) for one of the separate modes. */
  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    this.reset();
  }

  /** Everyone but the station's own goes home, and nobody's wanted. */
  reset(): void {
    this.ways.clear();
    for (const o of [...this.officers]) if (!o.post) this.remove(o);
    for (const c of [...this.cars]) this.dismissCar(c);
    this.heli.away();
    this.wanted.clear();
    this.told.clear();
    this.calls = [];
    this.storming.length = 0;
    this.siege = this.gang = null;
    this.deaf = this.robbing = false;
    this.lastStars = 0;
    for (const o of this.officers) this.backToPost(o);
  }

  // ------------------------------------------------------------ every frame

  update(dt: number, camera: Vector3): void {
    this.now += dt;
    this.sirenAt = Infinity;
    if (!this.active) {
      for (const o of this.officers) o.hitbox.setEnabled(false);
      this.shields.count = 0;
      return;
    }
    const host = this.h.isHost();
    if (dt > 0) {
      if (host) this.run(dt);
      else this.follow(dt);
    }
    this.frame++;
    // What everyone sees and hears.
    this.flash += dt;
    const beat = Math.floor(this.flash * 9) % 6;
    const lit = beat < 2 ? 1 : beat === 2 ? 0 : beat < 5 ? 2 : 0;
    for (const c of this.cars) {
      c.v.turnWheels(c.speed * dt, dt > 0 ? wrap(c.heading - (this.faced.get(c.index) ?? c.heading)) / dt : 0, dt);
      this.faced.set(c.index, c.heading);
      c.v.setFlash(c.siren && !c.army ? lit : 0);
      if (c.siren && !c.v.destroyed && !c.army && Math.abs(c.speed) > 3) this.sirenAt = Math.min(this.sirenAt, Math.hypot(c.x - camera.x, c.z - camera.z));
    }
    this.wail(dt);
    for (const o of this.officers) {
      if (!o.alive || o.aboard) continue;
      const near = o.pos.distanceToSquared(camera) < 90 * 90;
      // Nobody about to see the station's staff: leave them be.
      if (o.post && !near && !o.target) continue;
      // Behind you, or a speck: their pose is only worked out every few frames.
      const seen = this.h.strike.seenFrom(o.pos);
      const every = seen < 0 ? (o.pos.distanceToSquared(camera) < 20 * 20 ? 1 : 4) : seen > 95 ? 2 : 1;
      o.owed += dt;
      if (every > 1 && (this.frame + o.id) % every) continue;
      o.animate(o.owed);
      o.owed = 0;
    }
    const chased = [...this.told].find(([, t]) => t[0] >= 4)?.[0];
    const who = chased === undefined ? undefined : (host ? this.people : this.h.suspects()).find((s) => s.player === chased);
    this.heli.show(dt, who && this.heli.pos.distanceTo(who.at) < 90 ? tmp.copy(who.at) : null);
    const s = this.mine.stars;
    if (s !== this.lastStars) {
      this.h.starsChanged(s, s > this.lastStars);
      this.lastStars = s;
    }
  }

  private draw(r: PartRenderer): void {
    let panes = 0;
    if (this.active) for (const o of this.officers) {
      if (!o.alive || o.aboard) continue;
      const d = this.h.strike.seenFrom(o.pos);
      if (d < 0 || (o.post && d > 130)) continue;
      r.far = d > POLICE.detail;
      r.close = d < 24;
      o.draw(r, d < 28 ? 2 : d < 75 ? 1 : 0);
      if (o.kind === 'riot' && panes < 16) this.shields.setMatrixAt(panes++, glass.multiplyMatrices(o.rootMatrix, m4.makeTranslation(SHIELD.x, SHIELD.y, SHIELD.z)));
    }
    r.far = false;
    r.close = true;
    this.shields.count = panes;
    this.shields.visible = panes > 0;
    if (panes) this.shields.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ the host's side

  // ------------------------------------------------------------ the bank

  /** Send these into the bank, one every `gap` seconds. */
  storm(kinds: readonly UnitKind[], gap: number): void {
    this.stormGap = gap;
    this.storming.push(...kinds);
  }

  /** How many are in there (or on their way in). */
  get stormers(): number {
    return this.storming.length + this.officers.filter((o) => o.alive && o.storm && o.kind !== 'security').length;
  }

  /** Nobody else goes in; those inside finish what they started. */
  standDown(): void {
    this.storming.length = 0;
  }

  /** The bank's own guards don't follow anyone down the street. */
  guardsStay(): void {
    for (const o of this.officers) {
      if (o.kind !== 'security' || !o.alive || !o.target) continue;
      o.target = 0;
      o.storm = false;
      o.duty = 'return';
      o.t = 0;
      o.speed = 0;
    }
  }

  /** The bank's opening up again: that lot go home (the usual ones are back on the door). */
  guardsGone(): void {
    for (const o of [...this.officers]) if (o.kind === 'security' && o.alive) this.remove(o);
  }

  /** One of the bank's guards, gun out, after `player`. */
  guard(x: number, y: number, z: number, heading: number, player: number, after = 0): void {
    const o = this.hire('security', x, y, z, heading);
    this.assign(o, player, 'chase');
    o.storm = true;
    o.wait = 0.8 + Math.random() * 0.8;
    o.late = after;
  }

  /** The bank's own guards still standing. */
  get guardsLeft(): number {
    return this.officers.filter((o) => o.alive && o.kind === 'security').length;
  }
  /** Someone running through: open whatever's shut in front of them. */
  openAt(at: Vector3): void {
    this.h.openDoor(at);
  }

  /** At most this many stars for `player` for now. */
  capStars(player: number, n: number): void {
    this.of(player).cap = n;
  }

  private sendStorm(dt: number): void {
    if ((this.stormIn -= dt) > 0 || !this.storming.length || !this.siege || !this.bank?.ready) return;
    this.stormIn = this.stormGap;
    // After whichever of them is inside, a different one each time.
    const crew = this.siege.crew();
    const about = this.people.filter((p) => crew.includes(p.player) && p.mode !== 'away');
    const within = about.filter((p) => inBank(p.at.x, p.at.z, 3));
    const from = within.length ? within : about;
    const s = from[Math.floor(Math.random() * from.length)];
    if (!s || this.officers.filter((o) => o.alive && !o.post).length >= POLICE.caps.officers) return;
    // Round the corners of the block: whichever nobody can see, a different one each time.
    const spots = [[-20, -17], [20, -17], [20, 14], [-20, 14], [21, -4], [-21, -4]] as const;
    const turn = Math.floor(Math.random() * spots.length);
    for (let i = 0; i < spots.length; i++) {
      const [lx, lz] = spots[(turn + i) % spots.length]!;
      const n = this.bank.nearest(tmp.set(BANK.x - lx, terrainHeight(BANK.x - lx, BANK.z - lz), BANK.z - lz), 4);
      if (n < 0) continue;
      const p = this.bank.nodes[n]!.at;
      if (!this.unseen(p.x, p.z, 14)) continue;
      const o = this.hire(this.storming.shift()!, p.x, p.y, p.z, 0);
      this.assign(o, s.player, 'chase');
      o.storm = true;
      return;
    }
  }

  /** Somewhere in the bank to shoot from: in sight of them, best of all from behind something. */
  private pickBankSpot(o: Officer, s: Suspect): void {
    const nav = this.bank!;
    o.covering = false;
    o.goal.copy(o.pos);
    o.goalFor = 2.5 + Math.random() * 2.5;
    let best = o.sees ? 1.5 : -Infinity;
    const want = o.kind === 'armed' ? 9 : 6;
    for (let k = 0; k < 16; k++) {
      const n = nav.nodes[Math.floor(Math.random() * nav.nodes.length)]!;
      const d = n.at.distanceTo(s.at);
      if (d < 3 || d > 17 || Math.abs(n.at.y - s.at.y) > 1.5 || n.at.distanceTo(o.pos) > 14 || !n.links.length) continue;
      if (this.officers.some((x) => x !== o && x.alive && x.goal.distanceToSquared(n.at) < 1.4)) continue;
      chest.copy(s.at).setY(s.at.y + 1.3);
      const high = this.open(eye.set(n.at.x, n.at.y + 1.55, n.at.z), chest);
      if (!high) continue;
      const low = this.open(eye.set(n.at.x, n.at.y + 0.75, n.at.z), chest);
      const score = (low ? 4 : 10) - n.at.distanceTo(o.pos) * 0.3 - Math.abs(d - want) * 0.3 + Math.random() * 2;
      if (score <= best) continue;
      best = score;
      o.goal.copy(n.at);
      o.covering = !low;
    }
  }

  /** Through the bank (or into or out of it), from corner to corner of the way found. */
  private walkBank(o: Officer, x: number, z: number, speed: number, dt: number): void {
    const nav = this.bank!;
    if (!nav.covers(x, z, 3)) {
      // Leaving: by whichever way out is nearer where they're off to.
      const f = BANK_WAYS_IN.front;
      const b = BANK_WAYS_IN.back;
      const out = Math.hypot(f.x - x, f.z - z) < Math.hypot(b.x - x, b.z - z) ? f : b;
      x = out.x;
      z = out.z;
      this.destY = terrainHeight(x, z);
    }
    end.set(x, this.destY, z);
    o.askIn -= dt;
    if (this.routed < 2 && o.askIn <= 0 && (!o.bankWay || !o.bankWay.length || o.wayTo.distanceToSquared(end) > 1.2)) {
      this.routed++;
      o.askIn = 0.7 + Math.random() * 0.5;
      o.wayTo.copy(end);
      o.bankWay = nav.route(o.pos, end);
    }
    const way = o.bankWay;
    while (way?.length && Math.hypot(way[0]!.x - o.pos.x, way[0]!.z - o.pos.z) < 0.22) way.shift();
    if ((o.detourIn -= dt) <= 0) {
      o.detourIn = 0.2;
      this.h.openDoor(o.pos);
    }
    const next = way?.[0];
    if (!next) {
      o.speed = 0;
      this.settle(o, dt);
      return;
    }
    const gap = Math.hypot(next.x - o.pos.x, next.z - o.pos.z);
    o.heading = o.course = turnTo(o.heading, bearing(next.x - o.pos.x, next.z - o.pos.z), 540 * dt);
    o.speed += (speed - o.speed) * Math.min(1, dt * 6);
    const step = Math.min(gap, o.speed * dt);
    o.pos.x += ((next.x - o.pos.x) / gap) * step;
    o.pos.z += ((next.z - o.pos.z) / gap) * step;
    this.settle(o, dt);
  }

  private of(player: number): Wanted {
    let w = this.wanted.get(player);
    if (!w) this.wanted.set(player, (w = new Wanted(player)));
    return w;
  }

  private suspect(player: number): Suspect | undefined {
    return this.people.find((s) => s.player === player);
  }

  /** Is it all right for this player to be shot at: they're armed or have been violent, or things have gone too far. */
  private lethal(w: Wanted, s: Suspect): boolean {
    return !!this.siege || this.robbing || w.stars >= 3 || (w.stars === 2 && (s.armed || w.calm < 10));
  }

  private run(dt: number): void {
    this.people = this.h.suspects();
    // Calls from the public.
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const c = this.calls[i]!;
      if ((c.t -= dt) > 0) continue;
      this.calls.splice(i, 1);
      if (c.who < 0 || this.h.strike.people[c.who]?.alive) this.book(c.player, c.kind, c.at, c.n);
      else if (c.kind === 'murder') this.found(c.player, c.at, c.n);
    }
    // In the station's armoury: nobody has to see that, there's an alarm.
    for (const s of this.people) if (s.mode === 'foot' && inArmoury(s.at.x, s.at.z) && s.at.y < terrainHeight(POLICE_STATION.x, POLICE_STATION.z) + 2.5) this.book(s.player, 'armoury', s.at);
    const seen = new Set<number>();
    for (const o of this.officers) if (o.alive && o.sees && o.target) seen.add(o.target);
    for (const [n, w] of this.wanted) {
      const s = this.suspect(n);
      if (!s) {
        // Dead or gone.
        if (w.stars && (w.unseen += dt) > 3) w.clear();
        continue;
      }
      if (this.siege && w.stars && inBank(s.at.x, s.at.z, 1.5) && this.siege.crew().includes(n)) seen.add(n); // they know where you are
      if (w.stars >= 4 && this.heli.on && !this.heli.down && this.heli.pos.distanceTo(s.at) < 75 && this.open(this.heli.pos, tmp.copy(s.at).setY(s.at.y + 1.2))) seen.add(n);
      if (seen.has(n)) {
        w.last.copy(s.at);
        w.going.copy(s.vel);
      }
      const was = w.stars;
      const there = this.officers.some((o) => o.alive && o.target === n && Math.hypot(o.pos.x - w.last.x, o.pos.z - w.last.z) < 32) || this.cars.some((c) => c.target === n && c.hunting && Math.hypot(c.x - w.last.x, c.z - w.last.z) < 32);
      w.low = seen.has(n) ? 0 : lyingLow(s.at.x, s.at.z, s.at.y - terrainHeight(s.at.x, s.at.z));
      if (w.update(dt, seen.has(n), there, POLICE.lieLow[w.low])) this.sendIn = 0;
      if (was === 5 && w.stars < 5) this.recallArmy(n);
      if (w.stars >= 5 && !w.armyHere && w.army >= POLICE.military.delaySec) this.bringArmy(w);
      if (w.held > 0) w.held = Math.max(0, w.held - dt * 0.6);
      if (w.stars) this.dispatch(w, s);
    }
    this.traffic();
    for (const c of [...this.cars]) this.driveCar(c, dt);
    this.ways.update(dt);
    this.routed = 0;
    this.sendStorm(dt);
    for (const o of [...this.officers]) if (o.alive) this.think(o, dt);
    this.patrols(dt);
    this.fly(dt);
    this.separate();
    this.staffBack(dt);
    this.sayIn -= dt;
    this.sendIn -= dt;
    if (this.sendIn <= 0) {
      this.sendIn = 1 / POLICE.syncHz;
      this.tell();
    }
  }

  /** The lights stay on, but the siren only comes in bursts: as they set off after somebody, then a short one every so often while a car's still moving. */
  private wail(dt: number): void {
    const S = POLICE.siren;
    const going = Number.isFinite(this.sirenAt);
    this.quietFor = going ? 0 : this.quietFor + dt;
    this.wailFor -= dt;
    this.wailIn -= dt;
    if (going && this.wailIn <= 0 && this.wailFor <= 0) {
      this.wailFor = this.wailFresh ? S.first : S.burst;
      this.wailFresh = false;
      this.wailIn = this.wailFor + S.gap * (0.8 + Math.random() * 0.5);
    }
    // All over (or they've stopped for good): the next chase starts with its own.
    if (this.quietFor > S.fresh) {
      this.wailFresh = true;
      this.wailIn = 0;
    }
    if (this.wailFor <= 0) this.sirenAt = Infinity;
  }
  private wailFor = 0;
  private wailIn = 0;
  private quietFor = 0;
  private wailFresh = true;

  /** Something a player did: does anybody see (or hear) it, and do they tell the police? */
  private reported(player: number, kind: Crime, at: Vector3): void {
    if (this.deaf && (!this.gang || this.gang().includes(player))) return;
    const w = this.of(player);
    if (kind !== 'carTheft' && kind !== 'robbery' && kind !== 'armoury') w.calm = 0;
    if (kind === 'hurtOfficer' || kind === 'killOfficer' || kind === 'attackStation' || kind === 'armoury' || kind === 'wreckPoliceCar' || kind === 'policeCarTheft') {
      this.book(player, kind, at);
      return;
    }
    const s = this.people.find((x) => x.player === player);
    chest.copy(s?.at ?? at).y += 1.3;
    for (const o of this.officers) {
      if (!o.alive || o.pos.distanceTo(chest) > POLICE.witness.officer) continue;
      if (o.aboard || this.open(eye.set(o.pos.x, o.pos.y + 1.6, o.pos.z), chest)) {
        this.book(player, kind, at);
        return;
      }
    }
    const loud = kind === 'shotsFired';
    if (loud && inStation(at.x, at.z, 20)) {
      this.book(player, 'attackStation', at);
      return;
    }
    const same = this.calls.find((c) => c.player === player && c.kind === kind && c.who >= 0);
    if (same) {
      if (kind === 'murder') same.n++;
      return;
    }
    let who = -1;
    let best: number = loud ? POLICE.witness.hearing : POLICE.witness.civilian;
    this.h.strike.people.forEach((p, i) => {
      if (!p.alive || p.reserve || p.armed || p.side === 'charva' || p.post.kind === 'crew') return;
      const d = p.at.distanceTo(chest);
      if (d >= best) return;
      if (!loud && !this.open(eye.set(p.at.x, p.at.y + 1.6, p.at.z), chest)) return;
      best = d;
      who = i;
    });
    if (who >= 0) this.calls.push({ t: between(POLICE.witness.callSec), player, kind, at: at.clone(), who, n: 1 });
    else if (kind === 'murder') this.found(player, at, 1);
  }

  /** Nobody left to ring it in: somebody will come across what's been done before long. */
  private found(player: number, at: Vector3, n: number): void {
    const c = this.calls.find((x) => x.player === player && x.who < 0);
    if (c) c.n += n;
    else this.calls.push({ t: between(POLICE.witness.foundSec), player, kind: 'murder', at: at.clone(), who: -1, n });
  }

  private book(player: number, kind: Crime, at: Vector3, times = 1): void {
    const w = this.of(player);
    if (w.report(kind, at, this.now, times)) this.sendIn = 0;
  }

  /** Nothing solid between two points. */
  private open(a: Vector3, b: Vector3): boolean {
    dir.copy(b).sub(a);
    const d = dir.length();
    if (d < 0.2) return true;
    return this.h.collision.rayStatic(a, dir.divideScalar(d), d - 0.3, true) === null && !smokeBetween(a, b);
  }

  /** Can no player see this spot (and is it at least `min` m from them all)? */
  private unseen(x: number, z: number, min: number): boolean {
    const y = terrainHeight(x, z) + 1.4;
    return this.people.every((s) => {
      const d = Math.hypot(s.at.x - x, s.at.z - z);
      if (d < min) return false;
      if (d > 230) return true;
      return !this.open(eye.set(s.at.x, s.at.y + (s.mode === 'heli' ? 1 : 1.7), s.at.z), end.set(x, y, z)) && !this.open(eye.set(s.at.x, s.at.y + 3.4, s.at.z), end.set(x, y, z));
    });
  }

  private hire(kind: UnitKind, x: number, y: number, z: number, heading: number, id = this.nextId++, seed = Math.floor(Math.random() * 60)): Officer {
    let o = this.spare.pop();
    if (!o) {
      o = new Officer(this.h.collision.world, id, kind, seed);
      this.h.strike.addTarget(o.hitbox.handle);
      this.h.strike.addTarget(o.hitbox.headHandle);
      this.byBody.set(o.hitbox.handle, o);
      this.byBody.set(o.hitbox.headHandle, o);
    }
    o.enlist(id, kind, seed, x, y, z, heading);
    this.officers.push(o);
    return o;
  }

  private remove(o: Officer): void {
    const i = this.officers.indexOf(o);
    if (i >= 0) this.officers.splice(i, 1);
    if (o.car) o.car.crew.splice(o.car.crew.indexOf(o), 1);
    this.ways.forget(o.id);
    o.retire();
    o.post = null;
    this.spare.push(o);
  }

  private staff(): void {
    STATION_STAFF.forEach((p, i) => {
      const at = stationPoint(p.x, p.z);
      const pos = new Vector3(at.x, p.outside ? terrainHeight(at.x, at.z) + 0.06 : STATION_FLOOR + terrainHeight(POLICE_STATION.x, POLICE_STATION.z), at.z);
      const o = this.hire(p.kind, pos.x, pos.y, pos.z, POLICE_STATION.headingDeg + p.face, i, 200 + i * 3);
      o.post = { pos, heading: POLICE_STATION.headingDeg + p.face, outside: !!p.outside, pose: p.act === 'type' ? 'type' : p.act === 'sit' ? 'drive' : p.act === 'chat' ? 'chat' : p.act === 'guard' ? (p.kind === 'armed' ? 'stand' : 'guard') : 'idle' };
      this.backToPost(o);
    });
    // And one who walks the corridor.
    const y = STATION_FLOOR + terrainHeight(POLICE_STATION.x, POLICE_STATION.z);
    const o = this.hire('patrol', CORRIDOR_BEAT.a.x, y, CORRIDOR_BEAT.a.z, 0, STAFF - 1, 263);
    o.post = { pos: new Vector3(CORRIDOR_BEAT.a.x, y, CORRIDOR_BEAT.a.z), heading: 0, outside: false, pose: 'stroll' };
    this.backToPost(o);
  }

  private backToPost(o: Officer): void {
    if (!o.post) return;
    o.enlist(o.id, o.kind, o.seed, o.post.pos.x, o.post.pos.y, o.post.pos.z, o.post.heading);
    o.duty = o.id === STAFF - 1 ? 'beat' : 'post';
    o.pose = o.post.pose;
    o.goal.set(CORRIDOR_BEAT.b.x, 0, CORRIDOR_BEAT.b.z);
  }

  /** Anyone from the station who was killed is replaced once there's nobody about. */
  private staffBack(dt: number): void {
    if ((this.staffIn -= dt) > 0) return;
    this.staffIn = 1;
    const c = stationPoint(0, 0);
    const near = this.people.some((s) => Math.hypot(s.at.x - c.x, s.at.z - c.z) < 55);
    for (const o of this.officers) if (!o.alive && o.post && (o.deadFor += 1) > 90 && !near) this.backToPost(o);
  }

  // ------------------------------------------------------------ who gets sent

  private squad(stars: number, n: number, have: number): UnitKind[] {
    const mix: UnitKind[] = stars >= 4 ? (have % 6 < 3 ? ['riot', 'riot', 'riot'] : ['armed', 'armed', 'sergeant']) : stars === 3 ? (have % 5 < 3 ? ['armed', 'armed', 'armed'] : ['patrol', 'sergeant', 'patrol']) : ['patrol', have ? 'sergeant' : 'patrol', 'patrol'];
    return mix.slice(0, n);
  }

  private dispatch(w: Wanted, s: Suspect): void {
    if (s.mode === 'away') return;
    const mine = this.officers.filter((o) => o.alive && o.target === w.player && !o.post && !o.storm && o.kind !== 'soldier');
    const cars = this.cars.filter((c) => c.target === w.player && !c.army && !c.v.destroyed && c.task !== 'leave');
    const need = POLICE.response.officers[w.stars - 1]! - mine.length;
    if (need <= 0) return;
    // Whoever's already about goes at once.
    const near = this.officers
      .filter((o) => o.alive && !o.post && !o.target && !o.aboard && o.duty === 'patrol' && o.pos.distanceTo(w.last) < POLICE.response.nearby)
      .sort((a, b) => a.pos.distanceTo(w.last) - b.pos.distanceTo(w.last))[0];
    if (near) {
      this.assign(near, w.player, 'investigate');
      return;
    }
    const cruising = this.cars.filter((c) => c.task === 'patrol' && !c.v.destroyed).map((c) => ({ c, d: Math.hypot(c.x - w.last.x, c.z - w.last.z) })).sort((a, b) => a.d - b.d)[0];
    if (w.dispatchIn > 0 && !(cruising && cruising.d < POLICE.response.nearby && !cars.length)) return;
    w.dispatchIn = Math.max(w.dispatchIn, POLICE.response.everySec[w.stars - 1]!);
    const most = Math.max(1, POLICE.response.cars[w.stars - 1]!);
    if (cruising && cars.length < most) {
      this.answer(cruising.c, w);
      return;
    }
    if (cars.length >= most) {
      // All the cars it's allowed are there, but their crews aren't: no more until some are.
      return;
    }
    const out = this.officers.filter((o) => o.alive && !o.post).length;
    // Armed officers come in their own cars from three stars; from four, shields and rifles together in an armoured truck as well.
    const coming = (kind: string): number => cars.filter((c) => c.v.kindId === kind).length;
    const special = w.stars >= 4 && !coming('policeTruck') ? this.armoured : w.stars >= 3 && !coming('armedCar') ? this.armedCars : w.stars >= 5 && coming('policeTruck') < 2 ? this.armoured : null;
    const team = special === this.armedCars ? (['armed', 'armed', 'armed'] as UnitKind[]) : this.squad(w.stars, 3, mine.length);
    const n = Math.min(Math.max(need, 1), special === this.armoured ? 4 : w.stars < 3 ? 2 : 3, POLICE.caps.officers - out);
    if (n <= 0 || this.cars.filter((c) => !c.army).length >= POLICE.caps.cars) return;
    const crew = special === this.armoured ? (['riot', 'riot', 'armed', 'armed'] as UnitKind[]).slice(0, n) : team.slice(0, n);
    const c = (special && this.sendCar(special, crew, w.last, false)) || this.sendCar(this.garage, crew, w.last, false);
    if (!c) return;
    this.answer(c, w);
    const blocks = this.cars.filter((x) => x.task === 'block' && x.target === w.player).length;
    if (s.mode === 'car' && s.vel.length() > 6 && blocks < POLICE.response.roadblocks[w.stars - 1]!) this.block(c, s);
  }

  private answer(c: Car, w: Wanted): void {
    c.task = 'respond';
    c.target = w.player;
    c.siren = w.stars >= 2;
    for (const o of c.crew) o.target = w.player;
    c.goTo(w.last.x, w.last.z, true);
  }

  /** Off ahead of a car on the move, to shut the road. */
  private block(c: Car, s: Suspect): void {
    const v = s.vel;
    const len = v.length();
    const stops = roadStops();
    let best = -1;
    let score = -Infinity;
    stops.forEach((p, i) => {
      if (!p.next.length) return;
      const dx = p.x - s.at.x;
      const dz = p.z - s.at.z;
      const d = Math.hypot(dx, dz);
      if (d < 90 || d > 190) return;
      const along = (dx * v.x + dz * v.z) / (d * len);
      const k = along * 60 - Math.hypot(p.x - c.x, p.z - c.z) * 0.2;
      if (k > score) {
        score = k;
        best = i;
      }
    });
    if (best < 0) return;
    c.task = 'block';
    c.goTo(stops[best]!.x, stops[best]!.z, true);
  }

  /** A car sets off from the station's gate or the edge of the map, wherever nobody can see it start. */
  private sendCar(pool: number[], crew: UnitKind[], to: Vector3, army: boolean): Car | null {
    const free = pool.find((i) => this.h.strike.vehicles[i]!.taken && !this.cars.some((c) => c.index === i));
    if (free === undefined) return null;
    const stops = roadStops();
    const starts = stops.flatMap((p, i) => ((army ? p.base : p.edge) ? [i] : []));
    const gate = army ? -1 : gateStop();
    if (!army) starts.push(gate);
    let best = -1;
    let score = Infinity;
    for (const i of starts) {
      const p = stops[i]!;
      if (this.cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 9)) continue;
      const d = Math.hypot(p.x - to.x, p.z - to.z);
      if (d < score && this.unseen(p.x, p.z, i === gate ? 60 : POLICE.spawn.minDist)) {
        score = d;
        best = i;
      }
    }
    if (best < 0) return null;
    const p = stops[best]!;
    const n = stops[p.next[0]!]!;
    const c = new Car(this.h.strike.vehicles[free]!, free, army);
    c.start(p.x, p.z, bearing(n.x - p.x, n.z - p.z));
    this.cars.push(c);
    for (const k of crew) this.board(this.hire(k, p.x, 0, p.z, 0), c);
    return c;
  }

  private board(o: Officer, c: Car): void {
    o.car = c;
    if (!c.crew.includes(o)) c.crew.push(o);
    o.duty = 'ride';
    o.speed = 0;
    o.hitbox.setEnabled(false);
  }

  private assign(o: Officer, player: number, duty: Officer['duty']): void {
    o.target = player;
    o.duty = duty;
    o.t = 0;
    o.goalFor = 0;
    o.way = null;
  }

  // ------------------------------------------------------------ the army

  private bringArmy(w: Wanted): void {
    w.armyHere = true;
    for (const o of this.officers) if (o.target === w.player) o.t = o.goalFor = 0;
    this.sendIn = 0;
    this.sayAll('ARMY: WE HAVE IT FROM HERE. POLICE, FALL BACK AND HOLD A CORDON.', w.player);
    for (let k = 0; k < this.trucks.length; k++) {
      const c = this.sendCar(this.trucks, ['soldier', 'soldier', 'soldier', 'soldier'], w.last, true);
      if (!c) break;
      c.task = 'respond';
      c.target = w.player;
      for (const o of c.crew) o.target = w.player;
      c.goTo(w.last.x, w.last.z, true);
    }
  }

  private recallArmy(player: number): void {
    for (const o of this.officers) if (o.kind === 'soldier' && o.target === player) this.assign(o, 0, 'return');
    for (const c of this.cars) if (c.army && c.target === player) this.sendHome(c);
  }

  // ------------------------------------------------------------ cars

  private traffic(): void {
    const t = this.carWorld.traffic;
    t.length = 0;
    for (const v of this.h.strike.vehicles) if (!v.taken && !v.service) t.push({ x: v.group.position.x, z: v.group.position.z, r: v.kind.half[0] });
    for (const c of this.cars) t.push({ x: c.x, z: c.z, r: 0.9 });
    for (const s of this.people) if (s.mode === 'foot' && s.at.y < terrainHeight(s.at.x, s.at.z) + 2) t.push({ x: s.at.x, z: s.at.z, r: 0.4 });
    for (const o of this.officers) if (o.alive && !o.aboard && !o.post) t.push({ x: o.pos.x, z: o.pos.z, r: 0.3 });
  }

  private driveCar(c: Car, dt: number): void {
    const v = c.v;
    if (v.destroyed) {
      if (c.crew.length) {
        for (const o of [...c.crew]) if (o.aboard) this.remove(o); else o.car = null;
        c.crew.length = 0;
        c.siren = false;
        v.locked = false;
      }
      if ((c.idle += dt) > 40 && this.unseen(c.x, c.z, 30)) this.dismissCar(c);
      return;
    }
    if (v.taken) {
      // Somebody's had it away.
      for (const o of [...c.crew]) o.car = null;
      this.cars.splice(this.cars.indexOf(c), 1);
      return;
    }
    // Whoever it was after isn't wanted any more: that's that, whether anyone's in it or not.
    if (c.target && (!this.wanted.get(c.target)?.stars || !this.suspect(c.target))) this.sendHome(c);
    const aboard = c.crew.filter((o) => o.aboard).length;
    v.locked = aboard > 0;
    if (!aboard) {
      // Empty: sat where it was left, till its crew come back or it's quietly fetched.
      c.siren = c.siren && c.crew.length > 0 && c.target > 0;
      c.update(dt, this.carWorld, tmp.set(c.x, 0, c.z), 5);
      if (!c.crew.length && (c.idle += dt) > 25 && this.unseen(c.x, c.z, 45)) this.dismissCar(c);
      return;
    }
    c.idle = 0;
    // One in, and another on their way back to it: it waits for them.
    const late = c.crew.some((o) => !o.aboard && o.alive && (o.duty === 'in' || (o.duty === 'return' && Math.hypot(o.pos.x - c.x, o.pos.z - c.z) < 16)));
    if (late && (c.held += dt) < 7) {
      c.update(dt, this.carWorld, tmp.set(c.x, 0, c.z), 5);
      return;
    }
    if (!late) c.held = 0;
    const w = c.target ? this.wanted.get(c.target) : undefined;
    const s = c.target ? this.suspect(c.target) : undefined;
    if (c.task === 'leave' || c.task === 'patrol') {
      c.update(dt, this.carWorld, null, 0);
      if (!c.there) return;
      if (c.task === 'leave') {
        if (this.unseen(c.x, c.z, 60) || c.arrived > 25) this.dismissCar(c);
      } else {
        const all = roadStops();
        for (let k = 0; k < 20; k++) {
          const p = all[Math.floor(Math.random() * all.length)]!;
          if (p.next.length && Math.hypot(p.x - c.x, p.z - c.z) > 80) {
            c.goTo(p.x, p.z, true);
            break;
          }
        }
      }
      return;
    }
    if (!w || !s) return;
    c.siren = w.stars >= 2;
    const d = Math.hypot(s.at.x - c.x, s.at.z - c.z);
    const driving = s.mode === 'car' && s.vel.length() > 3;
    if ((c.lookIn -= dt) <= 0) {
      c.lookIn = 0.15;
      c.sees = s.mode !== 'away' && d < (driving ? POLICE.car.sight : 34) && this.open(eye.set(c.x, terrainHeight(c.x, c.z) + 1.3, c.z), chest.copy(s.at).setY(s.at.y + 1));
    }
    const spotted = c.sees;
    const near = spotted && d < 34;
    // Round a corner: they still know which way it went for a moment.
    if (spotted || (driving && w.unseen < POLICE.car.keepSec && d < 130)) {
      w.last.copy(s.at);
      w.going.copy(s.vel);
      if (spotted) w.unseen = 0;
      if (driving) c.hunting = true;
    } else if (!driving && spotted) c.hunting = false;
    if (c.task === 'block') {
      if (c.there && c.arrived > 0.8) this.pileOut(c);
      else if (near && s.vel.length() < 3) c.task = 'respond';
      c.update(dt, this.carWorld, null, 0);
      return;
    }
    const moving = driving;
    // Pulling up one behind another, not all on the same spot.
    const place = this.cars.filter((x) => x.target === c.target && !x.v.destroyed && x.task !== 'leave').indexOf(c);
    const gap = (moving ? 7 : 11) + Math.min(4, Math.max(0, place)) * (moving ? 5 : 3.5);
    if (c.hunting && !spotted && w.unseen > POLICE.car.keepSec) {
      // Lost it: round the streets it could have gone down, still in the car.
      if (c.there) {
        const near = roadStops().filter((p) => p.next.length && Math.abs(Math.hypot(p.x - w.last.x, p.z - w.last.z) - 60) < 35);
        const p = near[Math.floor(Math.random() * near.length)];
        if (p) c.goTo(p.x, p.z, true);
      }
      c.update(dt, this.carWorld, null, 0);
      return;
    }
    if (!near && c.replan()) c.goTo(w.last.x, w.last.z, true, driving ? w.going : null);
    c.update(dt, this.carWorld, near ? s.at : null, gap, moving ? s.vel : null);
    const close = near ? d < gap + 5 && !moving : c.there && c.arrived > 0.4;
    // Boxed in behind the others: on foot from here.
    c.jam = (d < 48 || c.close) && !moving && Math.abs(c.speed) < 4.5 ? c.jam + dt : 0;
    // (Somebody in a car might only have slowed down: not till they've really stopped, or it's in and out all the way up the road.)
    c.still = s.mode === 'car' && s.vel.length() > 1.5 ? 0 : c.still + dt;
    if (((close && c.speed < 3) || c.jam > 1.8) && (s.mode !== 'car' || c.still > 1.5)) this.pileOut(c);
  }

  private pileOut(c: Car): void {
    const h = c.heading * DEG;
    const out: { x: number; z: number }[] = [];
    c.crew.forEach((o, i) => {
      if (!o.aboard) return;
      const own = i % 2 ? 1 : -1;
      let to: { x: number; z: number; side: number } | null = null;
      // Their own door, or the other side if that one's against a wall; the third and fourth out of the back.
      for (const [side, along] of [[own, i < 2 ? 0.4 : -0.9], [own, i < 2 ? -0.9 : 0.4], [-own, 0.4], [-own, -0.9], [own, -2.2], [-own, -2.2], [own * 0.4, -3]] as const) {
        const wide = side * (c.v.kind.half[0] + 0.62);
        const x = c.x + Math.cos(h) * wide + Math.sin(h) * along;
        const z = c.z + Math.sin(h) * wide - Math.cos(h) * along;
        if (out.some((p) => Math.hypot(p.x - x, p.z - z) < 0.7)) continue;
        eye.set(c.x, terrainHeight(c.x, c.z) + 1.1, c.z);
        dir.set(x, footHeight(x, z) + 1.1, z).sub(eye);
        const far = dir.length();
        if (this.h.collision.rayStatic(eye, dir.divideScalar(far), far + 0.35) !== null) continue;
        to = { x, z, side: Math.sign(side) };
        break;
      }
      // Hemmed in on every side: they stay put (and try again once it's moved).
      if (!to) return;
      out.push(to);
      o.pos.set(to.x, footHeight(to.x, to.z), to.z);
      o.was.copy(o.pos);
      o.way = null;
      o.scramble = 0;
      o.floor = o.pos.y;
      o.heading = c.heading + to.side * 90;
      o.target = c.target;
      o.duty = 'out';
      o.t = 0;
      o.hitbox.setEnabled(true);
    });
  }

  private sendHome(c: Car): void {
    c.task = 'leave';
    c.target = 0;
    c.siren = false;
    const g = roadStops()[gateStop()]!;
    let x = g.x;
    let z = g.z;
    if (c.army) {
      const e = roadStops().filter((p) => p.base).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0];
      if (e) {
        x = e.x;
        z = e.z;
      }
    }
    c.goTo(x, z, true);
    for (const o of c.crew) o.target = 0;
  }

  private dismissCar(c: Car): void {
    for (const o of [...c.crew]) if (o.aboard) this.remove(o); else o.car = null;
    this.cars.splice(this.cars.indexOf(c), 1);
    this.h.strike.dismiss(c.v);
  }

  /** When all's quiet: a few officers on foot, and a car or two going round. */
  private patrols(dt: number): void {
    if ((this.patrolIn -= dt) > 0) return;
    this.patrolIn = 5;
    const s = this.people[Math.floor(Math.random() * this.people.length)];
    if (!s) return;
    const walkers = this.officers.filter((o) => o.alive && o.duty === 'patrol' && !o.post);
    for (const o of walkers) if (this.people.every((p) => p.at.distanceTo(o.pos) > POLICE.spawn.despawn)) this.remove(o);
    if ([...this.wanted.values()].some((w) => w.stars)) return;
    const stops = roadStops();
    if (walkers.length < POLICE.caps.footPatrols) for (let k = 0; k < 12; k++) {
      const p = stops[Math.floor(Math.random() * stops.length)]!;
      const d = Math.hypot(p.x - s.at.x, p.z - s.at.z);
      if (!p.next.length || d < POLICE.spawn.minDist || d > 170 || !this.unseen(p.x, p.z, POLICE.spawn.minDist)) continue;
      const side = this.kerb(nearestStop(p.x, p.z), 1);
      const o = this.hire(Math.random() < 0.25 ? 'sergeant' : 'patrol', side.x, footHeight(side.x, side.z), side.z, 0);
      this.assign(o, 0, 'patrol');
      break;
    }
    if (this.cars.filter((c) => c.task === 'patrol').length < POLICE.caps.carPatrols) {
      const c = this.sendCar(this.garage, ['patrol', 'patrol'], s.at, false);
      if (c) c.task = 'patrol';
    }
  }

  /** The pavement beside road stop `i`. */
  private kerb(i: number, side: number): { x: number; z: number } {
    const s = roadStops();
    const a = s[i]!;
    const b = s[a.next[0] ?? i]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const flip = a.next[0] !== undefined && a.next[0] < i ? -1 : 1;
    return { x: a.x + ((b.z - a.z) / len) * side * flip * 5.2, z: a.z - ((b.x - a.x) / len) * side * flip * 5.2 };
  }

  // ------------------------------------------------------------ officers on foot

  private think(o: Officer, dt: number): void {
    if (o.aboard) {
      const c = o.car;
      if (c) o.pos.set(c.x, terrainHeight(c.x, c.z), c.z);
      o.sees = false;
      return;
    }
    if (o.act) {
      o.act.t -= dt;
      o.amount = 1 - Math.max(0, o.act.t) / o.act.len;
      if (o.act.kind === 'strike' && !o.act.done && o.amount > 0.45) {
        o.act.done = true;
        const s = this.suspect(o.target);
        if (s && s.at.distanceTo(o.pos) < 2.3) this.strikeAt(s, specOf(o.kind).damage, o);
      }
      if (o.act.t <= 0) o.act = null;
      else {
        o.pose = o.act.kind;
        o.speed = 0;
        this.settle(o, dt);
        return;
      }
    }
    o.t += dt;
    o.glance = 0;
    o.elevation = 0;
    this.destY = BANK_GROUND;
    if (o.duty === 'out') {
      o.pose = 'getIn';
      o.amount = Math.max(0, 1 - o.t / 0.7);
      if (o.t > 0.7) this.assign(o, o.target, o.target ? 'investigate' : 'return');
      return;
    }
    if (o.duty === 'in') {
      o.pose = 'getIn';
      o.amount = Math.min(1, o.t / 0.6);
      if (o.t > 0.6) {
        if (o.car && !o.car.v.destroyed && !o.car.v.taken) this.board(o, o.car);
        else this.assign(o, o.target, o.target ? 'chase' : 'return');
      }
      return;
    }
    if (o.post && !o.target) {
      this.atPost(o, dt);
      return;
    }
    let w = o.target ? this.of(o.target) : null;
    let s = this.suspect(o.target);
    if (o.target && this.gang && (!s || s.mode === 'away')) {
      // That one's down (or dead): on to the next of them.
      const next = this.accomplice(o);
      if (next) {
        this.assign(o, next.player, 'chase');
        w = this.of(next.player);
        s = next;
      }
    }
    if (o.target && w?.stars && s?.mode === 'away' && !this.gang) {
      // Gone (up with the drone, say) but still wanted: they look round where they last had them.
      o.sees = false;
      this.lookFor(o, w, dt, false);
      return;
    }
    if (o.target && ((!w?.stars && !(o.kind === 'security' && this.robbing)) || !s || s.mode === 'away')) {
      this.assign(o, 0, 'return');
    }
    if (!o.target) {
      if (o.duty === 'return') this.goHome(o, dt);
      else this.beat(o, dt);
      return;
    }
    this.pursue(o, w!, s!, dt);
  }

  /** The nearest of the bank's robbers still on their feet. */
  private accomplice(o: Officer): Suspect | null {
    const gang = this.gang?.() ?? [];
    let best: Suspect | null = null;
    for (const s of this.people) {
      if (s.mode === 'away' || !gang.includes(s.player) || (!this.of(s.player).stars && !(o.kind === 'security' && this.robbing))) continue;
      if (!best || s.at.distanceToSquared(o.pos) < best.at.distanceToSquared(o.pos)) best = s;
    }
    return best;
  }

  /** At the station: at their desk, on the door, up and down the corridor. */
  private atPost(o: Officer, dt: number): void {
    // Trouble here? Everyone who can see it joins in.
    if ((o.lookIn -= dt) <= 0) {
      o.lookIn = 0.5;
      for (const [n, w] of this.wanted) {
        const s = this.suspect(n);
        if (!s || w.stars < 1 || s.mode === 'heli' || s.at.distanceTo(o.pos) > 45) continue;
        if (this.open(eye.set(o.pos.x, o.pos.y + 1.6, o.pos.z), chest.copy(s.at).setY(s.at.y + 1.2))) {
          this.assign(o, n, 'chase');
          return;
        }
      }
    }
    if (o.duty === 'beat') {
      if (Math.hypot(o.goal.x - o.pos.x, o.goal.z - o.pos.z) < 0.6) {
        const next = o.goal.x === CORRIDOR_BEAT.b.x && o.goal.z === CORRIDOR_BEAT.b.z ? CORRIDOR_BEAT.a : CORRIDOR_BEAT.b;
        o.goal.set(next.x, 0, next.z);
        o.t = 0;
      }
      if (o.t < 2.5) {
        o.pose = 'idle';
        o.speed = 0;
        o.glance = Math.sin(o.t * 2) * 0.5;
        return;
      }
      this.walk(o, o.goal.x, o.goal.z, 1.2, dt);
      o.pose = 'stroll';
      return;
    }
    const home = o.post!;
    const d = Math.hypot(home.pos.x - o.pos.x, home.pos.z - o.pos.z);
    if (d > 0.4) {
      this.walk(o, home.pos.x, home.pos.z, 1.6, dt);
      o.pose = 'stroll';
      // Can't find the way back: turn up there when nobody's looking.
      if (o.t > 14 && this.unseen(o.pos.x, o.pos.z, 12)) this.backToPost(o);
      return;
    }
    o.speed = 0;
    o.pos.copy(home.pos);
    o.heading = home.heading;
    o.pose = home.pose;
    o.glance = Math.sin(this.now * 0.4 + o.id * 2) * 0.45;
  }

  /** Walking the beat: along the pavement, stopping now and then for a look round. */
  private beat(o: Officer, dt: number): void {
    if (o.goalFor <= 0 || Math.hypot(o.goal.x - o.pos.x, o.goal.z - o.pos.z) < 1) {
      const s = roadStops();
      const here = nearestStop(o.pos.x, o.pos.z);
      let i = here;
      let prev = -1;
      for (let k = 0; k < 4; k++) {
        const ways = s[i]!.next.filter((n) => n !== prev);
        if (!ways.length) break;
        // Carry on the way they're facing.
        ways.sort((a, b) => Math.abs(wrap(bearing(s[a]!.x - s[i]!.x, s[a]!.z - s[i]!.z) - o.heading)) - Math.abs(wrap(bearing(s[b]!.x - s[i]!.x, s[b]!.z - s[i]!.z) - o.heading)));
        prev = i;
        i = ways[Math.random() < 0.85 ? 0 : Math.floor(Math.random() * ways.length)]!;
      }
      const k = this.kerb(i, o.id % 2 ? 1 : -1);
      o.goal.set(k.x, 0, k.z);
      o.goalFor = 40;
      o.wait = Math.random() < 0.4 ? 3 + Math.random() * 4 : 0;
    }
    o.goalFor -= dt;
    if ((o.wait -= dt) > 0) {
      o.speed = 0;
      o.pose = o.id % 3 ? 'guard' : 'idle';
      o.glance = Math.sin(o.wait * 1.4) * 0.7;
      return;
    }
    this.walk(o, o.goal.x, o.goal.z, 1.35, dt);
    o.pose = 'stroll';
  }

  /** Nothing doing: back to the car, or off round the corner. */
  private goHome(o: Officer, dt: number): void {
    if (o.post) {
      o.duty = o.id === STAFF - 1 ? 'beat' : 'post';
      o.t = 0;
      return;
    }
    const c = o.car;
    if (c && !c.v.destroyed && !c.v.taken && Math.hypot(c.x - o.pos.x, c.z - o.pos.z) < 110) {
      this.toCar(o, c, 1.9, dt);
      // Everyone in: away.
      return;
    }
    if (c) {
      c.crew.splice(c.crew.indexOf(o), 1);
      o.car = null;
    }
    if (o.t > 12 && this.unseen(o.pos.x, o.pos.z, 35)) return this.remove(o);
    if (this.officers.filter((x) => x.duty === 'patrol' && !x.post).length < POLICE.caps.footPatrols && o.kind !== 'soldier' && o.kind !== 'riot' && o.kind !== 'security') {
      o.duty = 'patrol';
      return;
    }
    const e = o.kind === 'soldier' ? BASE : STATION_EXIT;
    this.walk(o, e.x, e.z, 1.9, dt);
    o.pose = o.kind === 'riot' ? 'shieldRun' : o.look.rifle ? 'walk' : 'stroll';
  }

  private toCar(o: Officer, c: Car, speed: number, dt: number): void {
    const h = c.heading * DEG;
    const side = c.crew.indexOf(o) % 2 ? 1 : -1;
    const x = c.x + Math.cos(h) * side * 1.5;
    const z = c.z + Math.sin(h) * side * 1.5;
    if (Math.hypot(x - o.pos.x, z - o.pos.z) < 1 || (o.t > 20 && Math.hypot(c.x - o.pos.x, c.z - o.pos.z) < 5)) {
      o.duty = 'in';
      o.t = 0;
      o.speed = 0;
      o.heading = c.heading - side * 90;
      return;
    }
    this.walk(o, x, z, speed, dt);
    this.gait(o, false);
  }

  /** Walking, jogging or running, with whatever's in their hands. */
  private gait(o: Officer, ready: boolean): void {
    const v = o.speed;
    if (o.kind === 'riot') o.pose = v > 0.3 ? 'shieldRun' : 'shield';
    else if (o.look.rifle) o.pose = v > 2.4 ? 'run' : v > 0.3 ? 'walk' : 'stand';
    else o.pose = v > 2.6 ? 'flee' : v > 1.7 && !ready ? 'jog' : v > 0.3 ? (ready ? 'pistolWalk' : 'stroll') : ready ? 'pistol' : 'idle';
  }

  private pursue(o: Officer, w: Wanted, s: Suspect, dt: number): void {
    this.destY = s.at.y;
    const spec = specOf(o.kind);
    const d = Math.hypot(s.at.x - o.pos.x, s.at.z - o.pos.z);
    if ((o.lookIn -= dt) <= 0) {
      o.lookIn = 0.3 + Math.random() * 0.15;
      o.sees = s.at.distanceTo(o.pos) < POLICE.sight && this.open(eye.set(o.pos.x, o.pos.y + 1.62, o.pos.z), chest.copy(s.at).setY(s.at.y + (s.mode === 'foot' ? 1.25 : 1)));
      if (o.sees && !o.shouted) {
        o.shouted = 1;
        const l = o.kind === 'security' ? GUARD_SHOUTS : this.lethal(w, s) ? ARMED_SHOUTS : SHOUTS;
        if (o.kind !== 'soldier') this.shout(o, l[Math.floor(Math.random() * l.length)]!);
      }
    }
    // They've driven off: back to the car and after them.
    // (If anyone's seen them go: not because they're driving about on the far side of town.)
    const c = o.car;
    const known = w.unseen < 5 || Math.hypot(w.last.x - o.pos.x, w.last.z - o.pos.z) > 60;
    if (c && known && s.mode === 'car' && s.vel.length() > 5 && d > 26 && !c.v.destroyed && !c.v.taken && Math.hypot(c.x - o.pos.x, c.z - o.pos.z) < 40) {
      c.task = 'respond';
      if (o.duty !== 'return') {
        o.duty = 'return';
        o.t = 0;
      }
      this.toCar(o, c, spec.speed, dt);
      return;
    }
    if (c && o.duty === 'return') o.duty = 'chase';
    // The station's own see them off the premises, then go back to work.
    if (o.post && !o.sees && d > 50) return this.assign(o, 0, 'return');
    const tether = o.post ? Math.hypot(o.post.pos.x - o.pos.x, o.post.pos.z - o.pos.z) > (o.post.outside ? 45 : 16) : false;
    const lethal = o.kind === 'soldier' || this.lethal(w, s);
    // The army's here, or the bank's being robbed: the police hold a cordon.
    const siege = this.siege && !o.storm && inBank(s.at.x, s.at.z, 1.5) ? this.siege : null;
    // (Not the shields: they stay in front of whoever it is.)
    if ((siege || (w.armyHere && o.kind !== 'riot')) && o.kind !== 'soldier' && !o.post) {
      // (At the bank: out on the avenue in front, two in every seven round the back.)
      const a = siege ? (o.id % 7 < 5 ? 180 + ((o.id * 47) % 120) - 60 : ((o.id * 31) % 50) - 25) * DEG : o.flank * DEG;
      const R = siege ? siege.cordon : POLICE.military.perimeter;
      const x = (siege ? BANK.x : w.last.x) + Math.sin(a) * R;
      const z = (siege ? BANK.z : w.last.z) - Math.cos(a) * R;
      o.duty = 'combat';
      if (Math.hypot(x - o.pos.x, z - o.pos.z) > 5 && o.goalFor <= 0) {
        // Pulling back with an eye (and a gun) on them, not strolling off with their backs turned.
        const watch = o.sees && d < 40 ? s : null;
        this.walk(o, x, z, spec.speed * (watch ? 0.6 : 0.8), dt, watch);
        this.gait(o, !!watch);
        if (o.t > 25) {
          o.goalFor = 1; // near enough: something's in the way
        }
        return;
      }
      o.speed = 0;
      this.face(o, s, dt);
      this.gait(o, true);
      if (o.kind === 'armed') o.pose = 'kneel';
      if (o.sees && d < 30) this.fire(o, w, s, d, dt);
      return;
    }
    if (o.storm && !o.sees && this.bank && inBank(s.at.x, s.at.z, 1)) {
      // In after them, wherever they've gone.
      o.duty = 'chase';
      this.walk(o, s.at.x, s.at.z, spec.speed * 0.85, dt);
      this.gait(o, true);
      return;
    }
    if (!o.sees && w.unseen > 0.8) {
      this.lookFor(o, w, dt, tether);
      return;
    }
    if (o.kind === 'riot') {
      o.duty = 'combat';
      const crowded = this.ringSpot(o, s, d);
      if (d < 1.9 && o.sees && s.mode === 'foot') {
        // Shuffling round them until each has room.
        if (crowded) this.walk(o, ring.x, ring.z, 1.3, dt, s);
        else o.speed = 0;
        this.face(o, s, dt);
        o.pose = 'shield';
        if ((o.wait -= dt) <= 0) {
          o.wait = spec.gap;
          o.act = { kind: 'strike', t: 0.62, len: 0.62 };
        }
        return;
      }
      // Straight at them, side by side; within sight the shield stays between the two of them.
      this.walk(o, ring.x, ring.z, spec.speed * (d > 14 ? 1 : 0.8), dt, o.sees && d < 40 ? s : null);
      this.gait(o, false);
      return;
    }
    if (!lethal) {
      this.collar(o, w, s, d, dt, tether);
      return;
    }
    this.fight(o, w, s, d, dt, tether);
  }

  /** Run them down and get hold of them. */
  private collar(o: Officer, w: Wanted, s: Suspect, d: number, dt: number, tether: boolean): void {
    const reach = s.mode === 'car' ? 2.9 : POLICE.arrest.reach;
    if (d < reach + (o.duty === 'arrest' ? 0.7 : 0) && s.vel.length() < 3.4 && Math.abs(s.at.y - o.pos.y) < 1.6) {
      o.duty = 'arrest';
      this.face(o, s, dt);
      o.speed = 0;
      o.pose = 'cuff';
      w.held += dt * 1.6 + dt * 0.6;
      if (w.held >= POLICE.arrest.seconds) this.arrest(w);
      return;
    }
    o.duty = 'chase';
    if (d < 7 && s.vel.length() < 0.6 && o.t % 7 < 1.6 && d > 3) {
      this.face(o, s, dt);
      o.speed = 0;
      o.pose = 'order';
      return;
    }
    if (tether) {
      this.face(o, s, dt);
      o.speed = 0;
      o.pose = 'order';
      return;
    }
    // Fan out a little so they don't all come from the same side.
    const spread = d > 6 ? Math.min(3, d * 0.15) : 0;
    const a = o.flank * DEG;
    this.walk(o, s.at.x + Math.sin(a) * spread, s.at.z - Math.cos(a) * spread, specOf(o.kind).speed * (d < 12 ? 1.12 : 1), dt);
    this.gait(o, false);
  }

  /** Shoot it out: from cover where there is some, working round the sides. */
  private fight(o: Officer, w: Wanted, s: Suspect, d: number, dt: number, tether: boolean): void {
    if (o.duty !== 'combat') {
      o.duty = 'combat';
      o.goalFor = 0;
      o.wait = 0.5 + Math.random() * 0.6 + o.late;
      o.late = 0;
    }
    const spec = specOf(o.kind);
    const bank = !!this.bank?.ready && (inBank(o.pos.x, o.pos.z, 0.6) || inBank(s.at.x, s.at.z, 0.6)) && this.bank.covers(o.pos.x, o.pos.z);
    // Indoors, with the trouble outside: they hold where they are and shoot if they can see.
    if (o.post && !o.post.outside && !inStation(s.at.x, s.at.z)) tether = true;
    o.goalFor -= dt;
    if (o.goalFor <= 0 && !tether) bank ? this.pickBankSpot(o, s) : this.pickSpot(o, s, spec.range);
    if (bank) this.destY = o.goal.y;
    const gx = o.goal.x - o.pos.x;
    const gz = o.goal.z - o.pos.z;
    const left = Math.hypot(gx, gz);
    if (left > 0.8 && !tether) {
      const run = d > 24 || o.covering;
      // Moving up with their gun on them.
      const watch = !run && o.sees ? s : null;
      this.walk(o, o.goal.x, o.goal.z, run ? spec.speed : 1.9, dt, watch);
      this.gait(o, !!watch);
      if (watch && !o.look.rifle) this.fire(o, w, s, d, dt);
      return;
    }
    o.speed = 0;
    this.face(o, s, dt);
    o.duck -= dt;
    if (o.covering && o.duck > 0) {
      o.pose = 'kneel';
      return;
    }
    o.pose = o.look.rifle ? 'aim' : o.covering ? 'pistolKneel' : 'pistol';
    if (o.sees && d < spec.range) this.fire(o, w, s, d, dt);
    else if (d >= spec.range) o.goalFor = Math.min(o.goalFor, 0.3);
    if (o.shots >= 8) {
      // Reload, head down.
      o.shots = 0;
      o.duck = 1.8 + Math.random();
      o.wait = 0.4;
      if (!o.covering) o.goalFor = Math.min(o.goalFor, 0.5);
    }
  }

  /** Somewhere to fight from: behind something chest-high or round a corner if there is, off to their own side if not. */
  private pickSpot(o: Officer, s: Suspect, range: number): void {
    const back = bearing(o.pos.x - s.at.x, o.pos.z - s.at.z);
    const side = o.id % 3 === 0 ? 0 : o.id % 3 === 1 ? 1 : -1;
    const R = Math.min(range * 0.6, 9 + (o.id % 4) * 3);
    let best = -Infinity;
    o.covering = false;
    for (let k = 0; k < 9; k++) {
      const a = (back + side * 38 + (Math.random() - 0.5) * 70) * DEG;
      const r = R * (0.75 + Math.random() * 0.6);
      const x = s.at.x + Math.sin(a) * r;
      const z = s.at.z - Math.cos(a) * r;
      const y = footHeight(x, z);
      if (Math.abs(y - o.pos.y) > 3) continue;
      chest.copy(s.at).setY(s.at.y + 1.4);
      const high = this.open(eye.set(x, y + 1.5, z), chest);
      const low = this.open(eye.set(x, y + 0.7, z), chest);
      if (this.h.collision.rayStatic(eye.set(x, y + 1.7, z), dir.set(0, -1, 0), 1.2) !== null) continue; // inside something
      const score = (high && !low ? 9 : high ? 3 : 0) - Math.hypot(x - o.pos.x, z - o.pos.z) * 0.22 + Math.random();
      if (score <= best) continue;
      best = score;
      o.goal.set(x, 0, z);
      o.covering = high && !low;
    }
    o.goalFor = 5 + Math.random() * 4;
  }

  /** Lost them: to where they were last seen, then all round it. */
  private lookFor(o: Officer, w: Wanted, dt: number, tether: boolean): void {
    if (o.duty !== 'search') {
      o.duty = 'search';
      o.t = 0;
      o.goalFor = 9;
      o.goal.copy(w.last).addScaledVector(w.going, 1.5);
      o.shouted = 0;
    }
    if (tether || (o.post && !o.post.outside)) {
      // The station's own don't go wandering.
      if (o.t > 8) this.assign(o, 0, 'return');
      o.speed = 0;
      this.gait(o, true);
      return;
    }
    o.goalFor -= dt;
    if (Math.hypot(o.goal.x - o.pos.x, o.goal.z - o.pos.z) < 1.5 || o.goalFor <= 0) {
      if ((o.wait -= dt) > 0) {
        o.speed = 0;
        this.gait(o, true);
        o.heading += Math.sin(o.wait * 2.2) * 70 * dt;
        return;
      }
      const a = Math.random() * Math.PI * 2;
      const r = POLICE.search.radius * (0.3 + Math.random() * 0.8);
      o.goal.set(w.last.x + Math.sin(a) * r, 0, w.last.z - Math.cos(a) * r);
      o.goalFor = 9;
      o.wait = 1.2 + Math.random() * 1.6;
    }
    this.walk(o, o.goal.x, o.goal.z, o.t < 9 ? specOf(o.kind).speed * 0.9 : 1.8, dt);
    this.gait(o, w.stars >= 2);
  }

  private face(o: Officer, s: Suspect, dt: number): void {
    o.heading = turnTo(o.heading, bearing(s.at.x - o.pos.x, s.at.z - o.pos.z), 420 * dt);
    o.elevation = Math.atan2(s.at.y - o.pos.y, Math.max(1, Math.hypot(s.at.x - o.pos.x, s.at.z - o.pos.z)));
  }

  private fire(o: Officer, w: Wanted, s: Suspect, d: number, dt: number): void {
    if ((o.wait -= dt) > 0 || !o.sees) return;
    if (Math.abs(wrap(bearing(s.at.x - o.pos.x, s.at.z - o.pos.z) - o.heading)) > 12) return;
    const spec = specOf(o.kind);
    if (o.burst <= 0) o.burst = o.look.rifle ? 3 + Math.floor(Math.random() * 2) : 1 + Math.floor(Math.random() * 3);
    o.burst--;
    o.shots++;
    o.wait = o.burst > 0 ? spec.gap * (0.85 + Math.random() * 0.3) : 0.9 + Math.random() * 1.1;
    // Harder the further off, the faster they're going, and the fresher the star.
    const chance = (0.34 - 0.24 * Math.min(1, d / spec.range)) / (1 + s.vel.length() * 0.14) * (s.mode === 'foot' ? 1 : 1.3);
    const hit = Math.random() < chance;
    o.muzzle(muzzle);
    chest.copy(s.at).setY(s.at.y + (s.mode === 'foot' ? 1.2 : 0.9));
    if (!hit) chest.x += (Math.random() - 0.5) * 2.2, chest.y += (Math.random() - 0.2) * 1.4, chest.z += (Math.random() - 0.5) * 2.2;
    this.bang(muzzle, chest, o.look.rifle);
    if (hit) this.strikeAt(s, spec.damage, o);
    void w;
  }

  private bang(a: Vector3, b: Vector3, rifle: boolean): void {
    this.h.shot(a, b, rifle);
    if (this.h.inRoom()) this.h.send({ t: 'po-bang', a: [r2(a.x), r2(a.y), r2(a.z)], b: [r2(b.x), r2(b.y), r2(b.z)], r: rifle ? 1 : 0 });
  }

  private strikeAt(s: Suspect, damage: number, o: Officer | null): void {
    const from = o ? o.chest(new Vector3()) : this.heli.pos.clone();
    const by = o ? o.kind : 'heli';
    if (s.player === this.h.me()) this.h.hurt(damage, from, by);
    else this.h.send({ t: 'po-hurt', p: s.player, d: damage, f: [r2(from.x), r2(from.y), r2(from.z)], b: by });
  }

  private arrest(w: Wanted): void {
    w.clear();
    this.sendIn = 0;
    if (w.player === this.h.me()) this.h.arrested();
    else this.h.send({ t: 'po-nick', p: w.player });
  }

  private wound(o: Officer, damage: number, head: boolean, from: Vector3, by: number, shot: Shot | null, thrown = 4): void {
    if (!o.alive || o.aboard) return;
    o.hp -= damage;
    const at = o.pos.clone();
    if (o.hp > 0) {
      if (damage > 5) {
        o.chest(tmp);
        this.h.strike.fx.blood(tmp, dir.copy(tmp).sub(from).normalize(), o.pos.y, 14);
        if (!o.act && damage > 15) o.act = { kind: 'hit', t: 0.45, len: 0.45 };
      }
      if (by) {
        this.reported(by, 'hurtOfficer', at);
        if (!o.target) this.assign(o, by, 'chase');
      }
      return;
    }
    if (this.h.inRoom()) this.h.send({ t: 'po-down', i: o.id, f: [r2(from.x), r2(from.y), r2(from.z)], h: head ? 1 : 0, s: thrown, p: shot ? [r2(shot.point.x), r2(shot.point.y), r2(shot.point.z)] : null, w: shot?.weapon ?? '' });
    this.fell(o, from, thrown, head, shot);
    if (by) this.reported(by, o.kind === 'soldier' ? 'hurtOfficer' : 'killOfficer', at);
  }

  /** Down they go: the body takes over. */
  private fell(o: Officer, from: Vector3, speed: number, head: boolean, shot: Shot | null): void {
    o.animate(0);
    this.h.strike.bodyDown(o.frames.map((f) => f.clone()), o.look.paint as Color[][], o.look.figure as Figure, from, speed, head, shot);
    if (o.post) {
      o.alive = false;
      o.deadFor = 0;
      o.target = 0;
      o.hitbox.setEnabled(false);
    } else this.remove(o);
  }

  private shielded(o: Officer, from: Vector3): boolean {
    if (o.kind !== 'riot' || o.pose === 'strike' || o.pose === 'hit') return false;
    return Math.abs(wrap(bearing(from.x - o.pos.x, from.z - o.pos.z) - o.heading)) < 62;
  }

  private shout(o: Officer, text: string): void {
    if (this.sayIn > 0) return;
    this.sayIn = 3.5;
    this.h.say(text, o.pos);
    if (this.h.inRoom()) this.h.send({ t: 'po-say', x: text, a: [r2(o.pos.x), r2(o.pos.y), r2(o.pos.z)] });
  }

  /** Something for one player's radio. */
  private sayAll(text: string, player: number): void {
    if (player === this.h.me()) this.h.say(text, null, true);
    else this.h.send({ t: 'po-say', x: text, p: player });
  }

  // ------------------------------------------------------------ getting about

  /** One step towards (x, z) at `speed`, round whatever's in the way. */
  /** Where a riot officer's making for: right in front of whoever it is on their own side of them, edged round from any others (true: one's too close). */
  private ringSpot(o: Officer, s: Suspect, d: number): boolean {
    let a = Math.atan2(o.pos.x - s.at.x, o.pos.z - s.at.z);
    let crowded = false;
    for (const other of this.officers) {
      if (other === o || !other.alive || other.aboard || other.kind !== 'riot' || other.target !== o.target) continue;
      const [ox, oz] = [other.pos.x - s.at.x, other.pos.z - s.at.z];
      if (Math.hypot(ox, oz) > d + 3 || Math.hypot(other.pos.x - o.pos.x, other.pos.z - o.pos.z) > 1.15) continue;
      const off = ((Math.atan2(ox, oz) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      a -= (Math.abs(off) < 0.02 ? (o.id > other.id ? 1 : -1) : Math.sign(off)) * 0.6;
      crowded = true;
    }
    ring.set(s.at.x + Math.sin(a) * 1.55, 0, s.at.z + Math.cos(a) * 1.55);
    return crowded;
  }

  /** Nobody walks through (or stands inside) anybody else on the same side. */
  private elbowRoom(o: Officer, dt: number): void {
    for (const other of this.officers) {
      if (other === o || !other.alive || other.aboard) continue;
      const dx = o.pos.x - other.pos.x;
      const dz = o.pos.z - other.pos.z;
      const gap = Math.hypot(dx, dz);
      if (gap > 0.75 || Math.abs(o.pos.y - other.pos.y) > 1.5) continue;
      if (gap > 0.01) dir.set(dx / gap, 0, dz / gap);
      else dir.set(Math.sin(o.id), 0, Math.cos(o.id));
      const push = Math.min(0.75 - gap, 1.6 * dt);
      eye.set(o.pos.x, o.pos.y + 0.9, o.pos.z);
      if (this.h.collision.rayStatic(eye, dir, 0.36 + push) === null) o.pos.addScaledVector(dir, push);
    }
  }

  /** Walk to (x, z), facing the way they go, or (with `watch`) facing somebody all the while. */
  private walk(o: Officer, x: number, z: number, speed: number, dt: number, watch: Suspect | null = null): void {
    if (this.bank?.ready) {
      const inside = inBank(o.pos.x, o.pos.z, 0.6);
      if ((inside || inBank(x, z, 0.6)) && this.bank.covers(o.pos.x, o.pos.z, 0.5)) {
        this.walkBank(o, x, z, speed, dt);
        return;
      }
      if (inBank(x, z, 0.6)) {
        // Going in: round to the front steps or the alley first.
        const to = o.id % 3 ? BANK_WAYS_IN.front : BANK_WAYS_IN.back;
        x = to.x;
        z = to.z;
      }
      o.bankWay = null;
    }
    const gap = Math.hypot(x - o.pos.x, z - o.pos.z);
    o.scramble = Math.max(0, o.scramble - dt);
    o.askIn -= dt;
    // Following a way round: from corner to corner of it, while it still leads where they're going.
    let tx = x;
    let tz = z;
    if (o.way) {
      for (let l = o.way[0]; l; l = o.way[0]) {
        const near = Math.hypot(l.x - o.pos.x, l.z - o.pos.z);
        if (near > 0.9) break;
        // Right up to it if the next bit can't be walked straight to from here (a gap between buildings).
        const tight = o.way.length > 1 && !this.ways.straight(o.pos, o.way[1]!);
        if (tight) speed = Math.min(speed, 2.2);
        if (near > (tight ? 0.2 : 0.55)) break;
        o.way.shift();
      }
      const strayed = Math.hypot(o.wayTo.x - x, o.wayTo.z - z);
      if (!o.way.length || (gap < 9 && strayed > 2.5 && this.straight(o, x, z))) o.way = null;
      else {
        if (strayed > 4 + gap * 0.15) this.askWay(o, x, z); // they've moved on: a fresh one, following this meanwhile
        tx = o.way[0]!.x;
        tz = o.way[0]!.z;
        if (o.way[0]!.climb) o.scramble = Math.max(o.scramble, 0.3);
      }
    }
    if (o.out) {
      // Climbing out of wherever they'd got wedged.
      const to = o.out[0]!;
      const ox = to.x - o.pos.x;
      const oz = to.z - o.pos.z;
      const d = Math.hypot(ox, oz);
      const step = Math.min(d, 2.4 * dt);
      if (d > 1e-3) {
        o.pos.x += (ox / d) * step;
        o.pos.z += (oz / d) * step;
        o.heading = turnTo(o.heading, bearing(ox, oz), 540 * dt);
      }
      o.course = o.heading;
      o.speed = 2.4;
      if (d < 0.1) o.out.shift();
      if (!o.out.length) {
        o.out = null;
        o.askIn = 0;
        this.askWay(o, x, z);
      }
      this.settle(o, dt);
      return;
    }
    const s = o.steps.at(-1);
    if (!o.wedged && (!s || Math.hypot(s.x - o.pos.x, s.z - o.pos.z) > 1)) {
      o.steps.push({ x: o.pos.x, z: o.pos.z });
      if (o.steps.length > 40) o.steps.shift();
    }
    const want = bearing(tx - o.pos.x, tz - o.pos.z);
    // Three seconds and still on the same spot: they're wedged.
    if ((o.wedgeIn -= dt) <= 0) {
      o.wedgeIn = 3;
      const been = Math.hypot(o.pos.x - o.wedge.x, o.pos.z - o.wedge.z);
      if (gap < 2.5 || been > 6) o.wedged = 0;
      else if (been < (o.wedged ? 4 : 2.2)) {
        // A step aside may do it. If they're there again (shut in a back room, say), out the way they came in.
        o.wedged++;
        o.out = o.wedged % 2 ? (this.wayOut(o, want) ?? this.wayBack(o)) : (this.wayBack(o) ?? this.wayOut(o, want));
      }
      o.wedge.copy(o.pos);
    }
    // Not getting anywhere: find the way round, or if there isn't one, over the fence.
    if ((o.gapIn -= dt) <= 0) {
      o.gapIn = 1.1;
      const moved = Math.hypot(o.pos.x - o.was.x, o.pos.z - o.was.z);
      o.was.copy(o.pos);
      if (moved < Math.min(0.7, speed * 0.4) && gap > 1.6) {
        if (o.way) {
          o.way = null;
          o.scramble = inStation(o.pos.x, o.pos.z) ? 0 : 1.6;
          o.detourIn = 0;
        } else this.askWay(o, x, z);
      } else if (!o.way && gap > o.lastGap - 0.5 && gap > 3) this.askWay(o, x, z);
      o.lastGap = gap;
    }
    if ((o.detourIn -= dt) <= 0) {
      o.detourIn = 0.14 + Math.random() * 0.08;
      // Cut the corner as soon as there's room to (but line up for anything that has to be climbed).
      const l = o.way;
      if (l && l.length > 1 && !l[0]!.climb && !l[1]!.climb && this.ways.straight(o.pos, l[1]!)) l.shift();
      o.detour = this.wayRound(o, want, o.scramble > 0 ? 2.1 : 0.9, Math.min(1.5, Math.hypot(tx - o.pos.x, tz - o.pos.z)));
      // (The way's been looked over already: through a narrow gap they don't shy off its sides.)
      if (o.way && Math.abs(o.detour) === 14) o.detour = 0;
      if (!o.way && gap > 3 && Math.abs(o.detour) > 40) this.askWay(o, x, z);
      this.h.openDoor(o.pos);
    }
    if (o.speed < 0.2) o.course = watch ? want : o.heading;
    o.course = turnTo(o.course, want + o.detour, 540 * dt);
    // Slowing for a sharp turn, or they'd run rings round the corner they're making for.
    if (Math.abs(wrap(want + o.detour - o.course)) > 50) speed = Math.min(speed, 1.6);
    if (watch) this.face(o, watch, dt);
    else o.heading = turnTo(o.heading, o.course, 600 * dt);
    o.speed += (speed - o.speed) * Math.min(1, dt * (speed < o.speed ? 12 : 6));
    const h = o.course * DEG;
    const step = Math.min(gap, o.speed * dt);
    dir.set(Math.sin(h), 0, -Math.cos(h));
    eye.set(o.pos.x, o.pos.y + (o.scramble > 0 ? 2.1 : 0.9), o.pos.z);
    if (this.h.collision.rayStatic(eye, dir, 0.36 + step) === null) o.pos.addScaledVector(dir, step);
    else {
      // Up against something: no running on the spot.
      o.detourIn = 0;
      o.speed = Math.min(o.speed, 0.25);
    }
    this.elbowRoom(o, dt);
    this.settle(o, dt);
  }

  private askWay(o: Officer, x: number, z: number): void {
    if (o.askIn > 0 || this.ways.waiting(o.id)) return;
    o.askIn = 1.4 + Math.random() * 0.6;
    const id = o.id;
    this.ways.ask(id, o.pos, x, z, (legs) => {
      if (o.id !== id || !o.alive || o.aboard) return;
      o.way = legs?.length ? legs : null;
      // They've gone on a bit while it was worked out: pick it up from here, not back where they asked.
      if (o.way) {
        let far = o.way.findIndex((l) => l.climb);
        far = Math.min(12, (far < 0 ? o.way.length : far) - 1);
        for (let i = far; i > 0; i--) {
          if (!this.ways.straight(o.pos, o.way[i]!)) continue;
          o.way.splice(0, i);
          break;
        }
      }
      o.wayTo.set(x, 0, z);
      if (!legs && !inStation(o.pos.x, o.pos.z)) o.scramble = 1.8;
    });
  }

  /** The nearest open ground to somebody wedged in (or up on) something, with nothing taller than a fence between. */
  private wayOut(o: Officer, want: number): { x: number; z: number }[] | null {
    const c = this.h.collision;
    for (const r of [1.2, 1.9, 2.7])
      for (const off of [0, 45, -45, 90, -90, 135, -135, 180]) {
        const a = (want + off) * DEG;
        const x = o.pos.x + Math.sin(a) * r;
        const z = o.pos.z - Math.cos(a) * r;
        const y = footHeight(x, z);
        if (Math.abs(y - o.pos.y) > 2) continue;
        let open = true;
        for (let k = 0; k < 6 && open; k++) {
          dir.set(Math.sin(k * 1.047), 0, Math.cos(k * 1.047));
          open = c.rayStatic(eye.set(x, y + 0.6, z), dir, 0.5) === null && c.rayStatic(eye.setY(y + 1.5), dir, 0.5) === null;
        }
        // (Looked at from out there: a look from inside something sees nothing but it.)
        const up = Math.max(y, o.pos.y) + 2.2;
        if (!open || c.rayStatic(eye.set(x, up, z), dir.set(-Math.sin(a), 0, Math.cos(a)), r) !== null) continue;
        return [{ x, z }];
      }
    return null;
  }

  /** Back the way they came, till they're well clear of wherever they've got themselves. */
  private wayBack(o: Officer): { x: number; z: number }[] | null {
    const l = o.steps;
    let i = l.length - 1;
    while (i >= 0 && Math.hypot(l[i]!.x - o.pos.x, l[i]!.z - o.pos.z) < 6) i--;
    if (i < 0) return null;
    return l.splice(i).reverse();
  }

  /** Could they walk straight there? */
  private straight(o: Officer, x: number, z: number): boolean {
    eye.set(o.pos.x, o.pos.y + 0.8, o.pos.z);
    dir.set(x - o.pos.x, footHeight(x, z) - o.pos.y, z - o.pos.z);
    const d = dir.length();
    return d < 0.5 || this.h.collision.rayStatic(eye, dir.divideScalar(d), d - 0.3) === null;
  }

  private wayRound(o: Officer, want: number, height: number, reach: number): number {
    const s = o.id % 2 ? 1 : -1;
    for (const off of [0, 30 * s, -30 * s, 62 * s, -62 * s, 98 * s, -98 * s, 140 * s]) {
      const a = (want + off) * DEG;
      eye.set(o.pos.x, o.pos.y + height, o.pos.z);
      dir.set(Math.sin(a), 0, -Math.cos(a));
      if (this.h.collision.rayStatic(eye, dir, Math.max(0.5, reach)) !== null) continue;
      if (off || reach < 1) return off;
      // Room for the shoulders too.
      eye.x += Math.cos(a) * 0.25;
      eye.z += Math.sin(a) * 0.25;
      if (this.h.collision.rayStatic(eye, dir, 0.9) !== null) return -14;
      eye.x -= Math.cos(a) * 0.5;
      eye.z -= Math.sin(a) * 0.5;
      return this.h.collision.rayStatic(eye, dir, 0.9) !== null ? 14 : 0;
    }
    return 180;
  }

  private settle(o: Officer, dt: number): void {
    if ((o.floorIn -= dt) <= 0) {
      o.floorIn = 0.12;
      const reach = o.scramble > 0 ? 2 : 0.7;
      const f = this.h.strike.floorBelow(tmp.set(o.pos.x, o.pos.y + reach, o.pos.z));
      if (f <= o.pos.y + reach + 0.05) o.floor = f;
    }
    const ground = inBank(o.pos.x, o.pos.z, 0.6) ? o.floor : Math.max(o.floor, footHeight(o.pos.x, o.pos.z));
    o.pos.y += (ground - o.pos.y) * Math.min(1, dt * 12);
  }

  private separate(): void {
    const l = this.officers;
    for (let i = 0; i < l.length; i++) {
      const a = l[i]!;
      if (!a.alive || a.aboard || a.speed < 0.1) continue;
      for (const b of l) {
        if (a === b || !b.alive || b.aboard) continue;
        const dx = a.pos.x - b.pos.x;
        const dz = a.pos.z - b.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.7 || d < 1e-3) continue;
        const k = ((0.7 - d) * 0.3) / d;
        a.pos.x += dx * k;
        a.pos.z += dz * k;
      }
    }
  }

  // ------------------------------------------------------------ the helicopter

  private fly(dt: number): void {
    const w = [...this.wanted.values()].filter((x) => x.stars >= 4).sort((a, b) => b.heat - a.heat)[0];
    const h = this.heli;
    if (!h.on) {
      this.heliFor = Math.max(0, this.heliFor - dt);
      if (!w || this.heliFor > 0) return;
      const e = roadStops().filter((p) => p.edge).sort((a, b) => Math.hypot(b.x - w.last.x, b.z - w.last.z) - Math.hypot(a.x - w.last.x, a.z - w.last.z))[0];
      h.call((e?.x ?? 250) * 1.3, (e?.z ?? 250) * 1.3);
      return;
    }
    if (h.fly(dt, w ? w.last : null)) {
      h.away();
      this.heliFor = 10;
      return;
    }
    if (h.down) {
      if (h.pos.y <= terrainHeight(h.pos.x, h.pos.z) + 0.6) {
        h.pos.y = terrainHeight(h.pos.x, h.pos.z);
        this.crash(h.pos.clone());
        if (this.h.inRoom()) this.h.send({ t: 'po-crash', a: [r2(h.pos.x), r2(h.pos.y), r2(h.pos.z)] });
        h.away();
        this.heliFor = 90;
      }
      return;
    }
    // Its marksman only has a go when they're shooting.
    const s = w && this.suspect(w.player);
    if (!w || !s || (this.heliShot -= dt) > 0) return;
    this.heliShot = 2.2 + Math.random();
    const d = h.pos.distanceTo(s.at);
    if (d > 70 || w.calm > 10 || !this.open(h.pos, chest.copy(s.at).setY(s.at.y + 1.2))) return;
    const hit = Math.random() < 0.3 / (1 + s.vel.length() * 0.1);
    if (!hit) chest.x += (Math.random() - 0.5) * 3, chest.z += (Math.random() - 0.5) * 3;
    this.bang(muzzle.copy(h.pos), chest, true);
    if (hit) this.strikeAt(s, POLICE.officers.armed.damage, null);
  }

  private crash(at: Vector3): void {
    this.h.strike.wreckBlast(at.setY(at.y + 1.5), 5);
  }

  private heliHit(power: number): void {
    this.heli.hp -= power;
    if (this.heli.hp <= 0) this.heli.down = true;
  }

  // ------------------------------------------------------------ the room

  private tell(): void {
    this.told.clear();
    for (const [n, w] of this.wanted) {
      if (w.stars || w.held) this.told.set(n, [w.stars, w.unseen > 1.2 ? 1 + w.low : 0, w.stars < 5 ? -1 : w.armyHere ? 0 : Math.max(1, Math.ceil(POLICE.military.delaySec - w.army)), Math.min(1, w.held / POLICE.arrest.seconds)]);
    }
    if (!this.h.inRoom()) return;
    const o = this.officers.flatMap((x) => {
      if (!x.alive) return x.post ? [[x.id]] : [];
      // Staff going about their day are the same for everyone.
      if (x.post && !x.target && (x.duty === 'beat' || x.pos.distanceToSquared(x.post.pos) < 0.2)) return [];
      return [[x.id, KIND_LIST.indexOf(x.kind), x.seed, r2(x.pos.x), r2(x.pos.y), r2(x.pos.z), Math.round(wrap(x.heading)), x.aboard ? -1 : POSES.indexOf(x.pose), r2(x.amount), r2(x.speed), r2(x.elevation), Math.round(x.hp)]];
    });
    const c = this.cars.map((x) => [x.index, r2(x.x), r2(x.z), Math.round(x.heading * 10) / 10, r2(x.speed), x.siren ? 1 : 0, x.army ? 1 : 0, x.v.locked ? 1 : 0]);
    const h = this.heli;
    this.h.send({ t: 'po-s', o, c, w: [...this.told].map(([n, t]) => [n, ...t]), h: h.on ? [r2(h.pos.x), r2(h.pos.y), r2(h.pos.z), Math.round(h.netYaw), h.down ? 1 : 0] : null });
  }

  /** A guest's copy: ease everything to where the host last had it. */
  private follow(dt: number): void {
    for (const o of this.officers) {
      if (!o.alive) continue;
      if (o.post && this.now - o.heard > 1) {
        // Nothing said about them: at their desks.
        if (o.duty !== 'beat' && o.duty !== 'post') o.duty = o.id === STAFF - 1 ? 'beat' : 'post';
        o.target = 0;
        o.t += dt;
        this.atPost(o, dt);
        continue;
      }
      if (o.pos.distanceTo(o.net) > 6) o.pos.copy(o.net);
      o.pos.lerp(o.net, Math.min(1, dt * 9));
      o.heading = turnTo(o.heading, o.netHeading, 500 * dt);
    }
    for (const c of this.cars) {
      if (c.v.destroyed || c.v.taken) continue;
      const k = Math.min(1, dt * 9);
      if (Math.hypot(c.goal.x - c.x, c.goal.z - c.z) > 12) {
        c.x = c.goal.x;
        c.z = c.goal.z;
      }
      c.x += (c.goal.x - c.x) * k;
      c.z += (c.goal.z - c.z) * k;
      c.heading += wrap(c.goal.y - c.heading) * k;
      c.v.serve(c.x, c.z, c.heading, c.speed);
    }
    if (this.heli.on) this.heli.follow(dt);
  }

  /** A police message from the room. */
  fromRoom(msg: Message, from: number): void {
    const vec = (a: unknown): Vector3 => (Array.isArray(a) && a.length === 3 && a.every((n) => Number.isFinite(n)) ? new Vector3(a[0], a[1], a[2]) : new Vector3());
    const shotOf = (): Shot | null => {
      if (!Array.isArray(msg.p) || msg.p.length !== 3) return null;
      const point = vec(msg.p);
      return { point, dir: point.clone().sub(vec(msg.f)).normalize(), weapon: String(msg.w) } as Shot;
    };
    if (this.h.isHost()) {
      if (msg.t === 'po-crime') {
        if (typeof msg.k === 'string' && msg.k in POLICE.crimes && this.active) this.reported(from, msg.k as Crime, vec(msg.a));
      } else if (msg.t === 'po-hit') {
        const o = this.officers.find((x) => x.id === msg.i);
        if (o && this.active) this.wound(o, Math.max(0, Math.min(400, Number(msg.d) || 0)), msg.h === 1, vec(msg.f), from, shotOf());
      } else if (msg.t === 'po-heli') this.heliHit(Math.max(0, Math.min(1, Number(msg.d) || 0)));
      else if (msg.t === 'po-dead') this.wanted.get(from)?.clear();
      return;
    }
    if (msg.t === 'po-s') this.snapshot(msg);
    else if (msg.t === 'po-bang') this.h.shot(vec(msg.a), vec(msg.b), msg.r === 1);
    else if (msg.t === 'po-say') {
      if (msg.p === undefined) this.h.say(String(msg.x), vec(msg.a));
      else if (msg.p === this.h.me()) this.h.say(String(msg.x), null, true);
    } else if (msg.t === 'po-hurt') {
      if (msg.p === this.h.me()) this.h.hurt(Number(msg.d) || 0, vec(msg.f), msg.b as UnitKind);
    } else if (msg.t === 'po-nick') {
      if (msg.p === this.h.me()) this.h.arrested();
    } else if (msg.t === 'po-down') {
      const o = this.officers.find((x) => x.id === msg.i);
      if (o?.alive) this.fell(o, vec(msg.f), Number(msg.s) || 4, msg.h === 1, shotOf());
    } else if (msg.t === 'po-crash') this.crash(vec(msg.a));
  }

  private snapshot(msg: Message): void {
    if (!this.active) return;
    const rows = (msg.o ?? []) as number[][];
    const here = new Set<number>();
    for (const r of rows) {
      const id = r[0]!;
      here.add(id);
      let o = this.officers.find((x) => x.id === id);
      if (r.length === 1) {
        if (o?.alive) {
          o.alive = false;
          o.hitbox.setEnabled(false);
        }
        continue;
      }
      if (!o) o = this.hire(KIND_LIST[r[1]!] ?? 'patrol', r[3]!, r[4]!, r[5]!, r[6]!, id, r[2]!);
      else if (!o.alive) this.backToPost(o);
      o.heard = this.now;
      o.net.set(r[3]!, r[4]!, r[5]!);
      o.netHeading = r[6]!;
      const wasIn = o.aboard;
      o.duty = r[7] === -1 ? 'ride' : 'chase';
      if (wasIn !== o.aboard) {
        o.hitbox.setEnabled(!o.aboard);
        o.pos.copy(o.net);
      }
      o.pose = (POSES[Math.max(0, r[7]!)] ?? 'idle') as PolicePose;
      o.amount = r[8]!;
      o.speed = r[9]!;
      o.elevation = r[10]!;
      o.hp = r[11]!;
    }
    for (const o of [...this.officers]) {
      if (o.post) {
        if (!here.has(o.id) && !o.alive) this.backToPost(o);
      } else if (!here.has(o.id)) this.remove(o);
    }
    const cars = (msg.c ?? []) as number[][];
    const kept = new Set<number>();
    for (const r of cars) {
      const i = r[0]!;
      const v = this.h.strike.vehicles[i];
      if (!v?.service) continue;
      kept.add(i);
      let c = this.cars.find((x) => x.index === i);
      if (!c) {
        c = new Car(v, i, r[6] === 1);
        c.start(r[1]!, r[2]!, r[3]!);
        this.cars.push(c);
      }
      // (A guest's car keeps where it's going in `goal`: x, z and the heading in y.)
      c.goal.set(r[1]!, r[3]!, r[2]!);
      c.speed = r[4]!;
      c.siren = r[5] === 1;
      v.locked = r[7] === 1;
    }
    for (const c of [...this.cars]) if (!kept.has(c.index)) this.dismissCar(c);
    this.told.clear();
    for (const w of (msg.w ?? []) as number[][]) this.told.set(w[0]!, [w[1]!, w[2]!, w[3]!, w[4]!]);
    const h = msg.h as number[] | null;
    if (!h) {
      if (this.heli.on) this.heli.away();
    } else {
      if (!this.heli.on) {
        this.heli.call(h[0]!, h[2]!);
        this.heli.pos.set(h[0]!, h[1]!, h[2]!);
      }
      this.heli.net.set(h[0]!, h[1]!, h[2]!);
      this.heli.netYaw = h[3]!;
      this.heli.down = h[4] === 1;
    }
  }
}

/** Where the station's cars are left. */
export { POLICE_BAYS };
