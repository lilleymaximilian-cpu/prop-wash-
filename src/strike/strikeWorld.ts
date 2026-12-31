import { SPOONS } from '../world/layout';
import { Frustum, Matrix4, Sphere, Vector3, type Camera, type Color, type PerspectiveCamera, type Scene, type Object3D } from 'three';
import { config } from '../config';
import { settings } from '../settings';
import type { BombSpec } from '../loadout';
import type { CollisionWorld } from '../physics/collision';
import { terrainHeight } from '../world/terrain';
import { Dog } from './dog';
import { Effects, type Fire } from './effects';
import { Fighters } from './fighters';
import { Gunfire } from './gunfire';
import { Blimp, PUNCTURE, type BlimpState } from './blimp';
import { Helicopter, PATROLS } from './helicopter';
import { CLOSE_UP, PartRenderer } from './partRenderer';
import { P } from './humanoid';
import type { Figure } from './figure';
import { BusService } from './busService';
import { Person, setBlockedAhead, setFloorUnder } from './person';
import { Kickabout } from './kickabout';
import { CONVOYS, PARKED, PEOPLE, VEHICLE_PARK } from './placements';
import { Ragdoll, type Shot } from './ragdoll';
import { vehicleEye, Vehicle, vehicleMass, type Obstacle } from './vehicle';
import { withSeed } from './seeded';

/** Special targets: the people with their own kill screen and dossier file. */
export const SPECIAL_SIDES = ['special', 'gremlin', 'hoodie', 'scrangini', 'glutton'] as const;
export type SpecialSide = (typeof SPECIAL_SIDES)[number];

/** A special target's live state, for the dossier. */
export interface SpecialStatus {
  side: SpecialSide;
  alive: boolean;
  /** Where they are now (where they fell, if dead). */
  at: Vector3;
  /** Times eliminated this session. */
  eliminations: number;
}

/** What one detonation did. */
export interface StrikeResult {
  /** Enemy soldiers killed (on foot or in vehicles). */
  hostiles: number;
  vips: number;
  /** Of the VIPs, how many were Charvas. */
  charvas?: number;
  /** Kill-screen names of special targets killed (see config.strike.specialNames). */
  specials: string[];
  /** A dog died in the blast. */
  dogs: number;
  civilians: number;
  /** Names of vehicles destroyed, e.g. ['TRUCK']. */
  vehicles: string[];
  /** The blimp: holed and going down ('hit'), or burst in mid-air ('destroyed'). */
  blimp: '' | 'hit' | 'destroyed';
  points: number;
}

/** Vehicles the police system drives: patrol cars, armed response, armoured trucks, then the army's. */
const SERVICE = ['police', 'police', 'police', 'police', 'police', 'police', 'police', 'armedCar', 'armedCar', 'armedCar', 'policeTruck', 'policeTruck', 'mrap', 'mrap'] as const;

/**
 * Who a bomb hits, worked out by whoever runs the world (in co-op, the host)
 * and played out by everyone, so every player sees the same people die and
 * the same vehicles burn. Indices are into the world's lists, which are built
 * in the same order with the same random seed on every machine.
 */
/** A military vehicle and its crew, each with his self on foot for when they get out to fight. */
interface Squad {
  v: Vehicle;
  men: { crew: Person; foot: Person }[];
  out: boolean;
  /** Seconds with no one near since they got out. */
  quiet: number;
}
/** A pilot on foot this close (m) makes a military vehicle stop and its crew get out. */
const DISMOUNT_RANGE = 32;
/** They get back in after REMOUNT_SEC with no one within REMOUNT_RANGE. */
const REMOUNT_RANGE = 70;
const REMOUNT_SEC = 12;

/** A round hitting a vehicle (m 'v') or helicopter ('h') number `i`, taking `d` hit points off. */
export interface ShotHit {
  m: 'v' | 'h';
  i: number;
  d: number;
}

export interface StrikePlan {
  /** People killed: [index, falloff (1 at the blast, 0 at the edge), limbs off (1/0)]. */
  k: [number, number, number][];
  /** Vehicles damaged: [index, hit points left]. */
  v: [number, number][];
  /** Helicopters damaged: [index, hit points left]. */
  h: [number, number][];
  /** What it did to the blimp. */
  b: '' | 'hit' | 'destroyed';
}

/**
 * The state of the world, sent by the co-op host about twice a second.
 * Guests run the same world themselves and are only corrected where they
 * have drifted (see applySync).
 */
export interface WorldSync {
  /** Everyone alive ('1'), dead ('0') or out of their vehicle fighting ('2'), in list order. */
  a: string;
  /** Walkers: [index, x, z, heading for end b (1) or a (0)]. */
  m: [number, number, number, number][];
  /** Vehicles: [route position, direction, turning time, hit points, destroyed (1/0)]. */
  /**
   * Vehicles: [position along road, direction, turning-round time, hp, wrecked, road, junctions passed],
   * then, while a car has knocked it off its road, [x, z, heading (deg)].
   */
  v: [number, number, number, number, number, number?, number?, number?, number?, number?][];
  /** Helicopters: [circuit position, destroyed (1/0)]. */
  h: [number, number][];
  /** Blimp: [state, circuit position]. */
  b: [BlimpState, number];
  /** Team totals. */
  s: StrikeWorld['totals'];
  /** Crew out of their vehicles fighting on foot: [index, x, z] of each one standing. */
  d?: [number, number, number][];
  /** Vehicles players have taken (off the road for now). */
  t?: number[];
}

export interface StrikeSounds {
  /** An explosion at `at`; `size` is its fireball radius (m). */
  boom(at: Vector3, size: number): void;
  /** A rifle shot at `at`. */
  shot(at: Vector3): void;
  /** A man's whimper and a dog's yelp at `at`. */
  whimper(at: Vector3): void;
  /** A shouted "Oi!" at `at`. */
  oi(at: Vector3): void;
  /** The holed blimp has come down (not during a strike): say so. */
  blimpDown(): void;
}

const cfg = config.strike;
/** Bystanders this close to a killing always see it (m)... */
const WITNESS_NEAR = 18;
/** ...and up to this far, if they've a clear view of it. */
const WITNESS_FAR = 55;
const DOWN = new Vector3(0, -1, 0);
/** The bus is long: other traffic sees it as circles at its front and back as well as its middle (m behind the middle). */
const BUS_CIRCLES = [-4.2, 4.2];
const tmp = new Vector3();
const DEG = Math.PI / 180;
const viewProj = new Matrix4();
/** Round a person and the shadow they throw, for the on-screen test. */
const personSphere = new Sphere(new Vector3(), 3.5);

/** A car that can run people down: is a point inside it, and which way and how fast it's going. */
export interface RunOverCar {
  contains(p: Vector3, margin: number): boolean;
  heading: number;
  speed: number;
}
const dir = new Vector3();
const chest = new Vector3();
const probe = new Vector3();
const IDENTITY = new Matrix4();

/** The police helicopter's number, as something to lock onto. */
const OTHER_HELI = 99;

/**
 * Everyone on the map (soldiers, civilians, VIPs) and the enemy vehicles, and
 * what happens when a bomb goes off near them.
 *
 * Blast model (per target, distance d from the blast, bomb radius R):
 *   people:   damage = lethality × (1 − d/R), × cover if a wall is in the way.
 *             At or above killThreshold they die and become a ragdoll thrown
 *             away from the blast; very close, limbs can come off.
 *   vehicles: damage = armour × (1 − d/R) × vehicleDamageScale, with d measured
 *             to the vehicle's surface, taken off its hit points. At zero it
 *             burns, its turret is blown off, its crew die and its fuel goes
 *             up in a second explosion. Below half it smokes.
 * The dead and the wrecked come back after `respawnSec`.
 */
export class StrikeWorld {
  /** Running totals since the page loaded. */
  readonly totals = { hostiles: 0, vips: 0, specials: 0, civilians: 0, vehicles: 0, score: 0 };

  readonly people: Person[] = [];
  /** Charvas keep their knives to themselves (you've a bank to rob). */
  charvasMind = false;
  /** Counts frames, for taking turns. */
  private turn = 0;
  readonly vehicles: Vehicle[] = [];
  /** The players' cars, for road traffic to stop behind (filled in each frame by the game). */
  readonly playerCars: Obstacle[] = [];
  /** Places where people aren't drawn on this machine (the track, in a race). They carry on as ever. */
  keepOff: ((x: number, z: number) => boolean) | null = null;
  private readonly obstacles: Obstacle[] = [];
  private readonly busObstacles: Obstacle[] = [];
  private readonly obstaclePool: Obstacle[] = [];
  private readonly ragdolls: Ragdoll[] = [];
  /** Living players tumbling after jumping out of a moving car: kept until they get up (not culled with the dead). */
  private readonly tumbles = new Set<Ragdoll>();
  private readonly targets = new Set<number>();
  /** Times each special target has been eliminated this session. */
  private readonly eliminations = new Map<Person, number>();
  /** Dogs carried in someone's arms, by owner. */
  private readonly dogs = new Map<Person, Dog>();
  private readonly parts = new PartRenderer(14000, 14000, 2500, 60);
  /** What the camera can see, for leaving out people who are off screen or too far away to make out (see setView). */
  private readonly view = { pos: new Vector3(), frustum: new Frustum(), zoom: 1, far: Infinity, set: false, walls: null as { shows(p: Vector3): boolean } | null };
  readonly fx: Effects;
  private readonly fires = new Map<Vehicle, { stop(): void }>();
  private readonly timers: { t: number; run: () => void }[] = [];
  /** The patrol helicopters (public so the sound can follow them). */
  readonly helicopters: Helicopter[] = [];
  /** A falling or crashed helicopter's fire, and where it burns (it follows the wreck down). */
  private readonly heliFires = new Map<Helicopter, { at: Vector3; fire: { stop(): void } }>();
  /** The SHIFTER blimp, and the smoke from its hole (it follows the blimp down). */
  readonly blimp: Blimp;
  private blimpSmoke: { at: Vector3; fire: { stop(): void } } | null = null;
  private readonly gunfire: Gunfire;
  /** Military vehicles whose crew can get out and fight, each crewman with his on-foot self. */
  private readonly squads: Squad[] = [];
  /** The on-foot selves of the crews (they don't come back on their own when killed: the crew does). */
  private readonly footmen = new Set<Person>();
  private squadCheck = 0;
  /** The combat zone's soldiers fighting from cover. */
  private readonly fighters: Fighters;
  /** Pilots on foot the combat zone's soldiers fight (set each frame by the caller). */
  threats: Vector3[] = [];
  /** Where the drone is for the soldiers to shoot at, or null when it isn't flying. Set by the caller each frame. */
  target: Vector3 | null = null;
  /** The target is the pilot on foot (the combat zone's soldiers can hit them). */
  targetOnFoot = false;
  /** Whether the army may open fire on `target` (see src/police: not before five stars, unless it's on their ground). */
  targetFair = true;
  /** Where the police helicopter is while it's up: launchers can lock onto that too. */
  otherHeli: () => Vector3 | null = () => null;
  /** A soldier shot the pilot on foot. */
  onPlayerShot: (damage: number, from: Vector3) => void = () => {};
  /** Boss, the shopkeeper in the parade, if he's alive. */
  get boss(): Person | null {
    return this.people.find((p) => p.side === 'boss' && p.alive) ?? null;
  }
  /** A Charva has stabbed your pilot; `from` is where they stood. */
  onStabbed: (from: Vector3) => void = () => {};
  /**
   * Does this machine decide what happens? True in single player and for the
   * co-op host. A co-op guest (false) doesn't bring the dead back or score
   * the blimp coming down itself: the host's snapshots and messages do that.
   */
  authority = true;
  /** Zombie mode: no soldiers, military vehicles, helicopters or road traffic (see setCalm). */
  private calmOn = false;
  private readonly calmHeld = new Set<Person>();
  private kickabout!: Kickabout;
  private bus!: Vehicle;
  private busService!: BusService;

  constructor(
    scene: Scene,
    private readonly collision: CollisionWorld,
    private readonly sounds: StrikeSounds,
  ) {
    this.fx = new Effects(scene);
    this.fx.groundAt = (p) => this.floorBelow(p);
    // Everyone's looks and the vehicles' paint are random: seed it, so every
    // co-op player builds the same world.
    this.blimp = withSeed(0x5717, () => this.populate(scene, collision.world));
    this.targets.add(this.blimp.handle);
    this.fighters = new Fighters(this.people, collision);
    setBlockedAhead((from, d, dist) => collision.rayStatic(from, d, dist) !== null);
    setFloorUnder((at) => {
      const d = collision.rayStatic(at, DOWN, 1.5);
      return d === null ? NaN : at.y - d;
    });
    this.kickabout = new Kickabout(scene, this.people);
    this.gunfire = new Gunfire(scene, collision, this.people, (at) => sounds.shot(at), (damage, from) => this.onPlayerShot(damage, from));
    for (const s of this.people) if (s.side === 'gremlin') this.dogs.set(s, new Dog(scene, collision.world));
    for (const s of this.people) if (s.hitbox) this.targets.add(s.hitbox.handle).add(s.hitbox.headHandle);
    for (const v of this.vehicles) this.targets.add(v.handle);
  }

  /** Create the people, vehicles and helicopters, and return the blimp. */
  private populate(scene: Scene, world: CollisionWorld['world']): Blimp {
    scene.add(this.parts.mesh, this.parts.farMesh, ...this.parts.shapeMeshes, this.parts.bodies);

    for (const post of PEOPLE) {
      const p = new Person(world, post);
      if (post.side === 'charva') {
        p.onOi = () => this.sounds.oi(p.at);
        p.onStab = () => this.onStabbed(p.at);
      }
      this.people.push(p);
    }
    for (const p of PARKED) this.vehicles.push(new Vehicle(p.kind, scene, world, p, null));
    for (const c of CONVOYS) {
      if (c.paint !== undefined) Math.random(); // (as picking one would have, so everyone else's looks stay the same)
      const v = new Vehicle(c.kind, scene, world, { x: 0, z: 0, heading: 0, paint: c.paint }, c.route);
      const sides = c.crew ?? v.kind.seats.map(() => 'enemy' as const);
      const squad: Squad = { v, men: [], out: false, quiet: 0 };
      for (const side of sides.slice(0, v.kind.seats.length)) {
        const s = new Person(world, { kind: 'crew', side });
        v.crew.push(s);
        this.people.push(s);
        if (side === 'enemy' && !v.kind.civilian && v.kindId !== 'bike') {
          // His self on foot, put away until the crew gets out.
          const foot = new Person(world, { kind: 'guard', side: 'enemy', x: 0, z: 0, heading: 0 });
          foot.stow();
          this.people.push(foot);
          this.footmen.add(foot);
          squad.men.push({ crew: s, foot });
        }
      }
      if (squad.men.length) this.squads.push(squad);
      this.vehicles.push(v);
    }
    // The police's cars (and the army's, for when things get out of hand): off the map until they're called.
    for (const kind of SERVICE) {
      const v = new Vehicle(kind, scene, world, { x: 0, z: 0, heading: 0, paint: kind === 'mrap' ? 0x4b5320 : 0xeef0f1 }, null);
      v.service = true;
      v.take();
      this.vehicles.push(v);
    }
    this.bus = this.vehicles.find((v) => v.kindId === 'bus')!;
    this.busService = new BusService((post) => {
      const p = new Person(world, post);
      this.people.push(p);
      return p;
    });
    for (const patrol of PATROLS) {
      const heli = new Helicopter(scene, world, patrol);
      for (let i = 0; i < 2; i++) {
        const pilot = new Person(world, { kind: 'crew', side: 'enemy' });
        heli.crew.push(pilot);
        this.people.push(pilot);
      }
      this.helicopters.push(heli);
      this.targets.add(heli.handle);
    }
    // Last, so everything before them comes out just as it always has.
    for (const p of VEHICLE_PARK) this.vehicles.push(new Vehicle(p.kind, scene, world, p, null));
    return new Blimp(scene, world);
  }

  /** Every special target's live state, in file order. */
  specialTargets(): SpecialStatus[] {
    const out: SpecialStatus[] = [];
    for (const side of SPECIAL_SIDES) {
      const s = this.people.find((p) => p.side === side);
      if (s) out.push({ side, alive: s.alive, at: s.chest(new Vector3()), eliminations: this.eliminations.get(s) ?? 0 });
    }
    return out;
  }

  /** Other things drawn with the people each frame (the players' pilots on foot). */
  readonly figures = new Set<{ draw(r: PartRenderer): void }>();

  /** Make a collider set the bomb off when a drone touches it (another player's pilot on foot). */
  /** Bonus points onto the score (a long shot). */
  addPoints(n: number): void {
    this.totals.score += Math.round(n);
  }

  addTarget(handle: number): void {
    this.targets.add(handle);
  }

  /** The person whose body is collider `handle` (alive and not in a vehicle), or −1. */
  personByHandle(handle: number): number {
    return this.people.findIndex((s) => !!s.hitbox?.owns(handle) && s.alive && !this.vehicleOf(s));
  }

  /** Did a round that hit collider `handle` on person `i` hit the head? */
  headshot(i: number, handle: number): boolean {
    return !!this.people[i]?.hitbox?.isHead(handle);
  }

  /** A bullet hits something that isn't a person: grit and sparks off the surface. */
  /** A car crashing at `at` (sparks; glass and bodywork too if it's hard): see Effects.crash. */
  carCrash(at: Vector3, normal: Vector3, speed: number, paint: Color): void {
    this.fx.crash(at, normal, this.floorBelow(at), speed, paint);
  }

  /** The road vehicle (index) whose collider is `handle`, or −1. */
  vehicleByHandle(handle: number): number {
    return this.vehicles.findIndex((v) => v.handle === handle && !v.destroyed && !v.taken);
  }

  /** The helicopter (index) whose collider is `handle`, or −1. */
  heliByHandle(handle: number): number {
    return this.calmOn ? -1 : this.helicopters.findIndex((h) => h.handle === handle && !h.destroyed);
  }

  /**
   * A round from a gun hitting collider `handle`: which vehicle or helicopter
   * it is and how much it takes off (armour shrugs most of it off), or null
   * when it isn't one.
   */
  shotAt(handle: number, power: number): ShotHit | null {
    const v = this.vehicleByHandle(handle);
    if (v >= 0) {
      const kind = this.vehicles[v]!.kind;
      // Thin-skinned vehicles take the full hit; armour (an MRAP and up) only a little of it.
      return { m: 'v', i: v, d: round(cfg.roundDamage * power * (kind.hp >= 0.9 || kind.cookOff ? cfg.armourResist : 1), 4) };
    }
    const h = this.heliByHandle(handle);
    return h >= 0 ? { m: 'h', i: h, d: round(cfg.roundDamage * power * cfg.heliResist, 4) } : null;
  }

  /** What a round (see shotAt) does, as a strike plan. */
  shotPlan(hit: ShotHit): StrikePlan {
    const plan: StrikePlan = { k: [], v: [], h: [], b: '' };
    const target = hit.m === 'v' ? this.vehicles[hit.i] : this.helicopters[hit.i];
    if (!target || target.destroyed || !(hit.d > 0)) return plan;
    (hit.m === 'v' ? plan.v : plan.h).push([hit.i, round(target.hp - Math.min(hit.d, 1), 4)]);
    return plan;
  }

  /** Where a locked-on missile should fly: vehicle or helicopter `i`'s middle (into `out`), or null once it's gone. */
  machineCentre(m: 'v' | 'h', i: number, out: Vector3): Vector3 | null {
    if (m === 'h' && i === OTHER_HELI) {
      const at = this.otherHeli();
      return at ? out.copy(at).setY(at.y + 1.6) : null;
    }
    if (m === 'v') {
      const v = this.vehicles[i];
      return v && !v.destroyed ? v.toWorld([0, v.kind.half[1], 0], out) : null;
    }
    const h = this.helicopters[i];
    return h && !h.destroyed ? h.toWorld([0, 2, 0], out) : null;
  }

  /**
   * Zombie mode on (`on`): every soldier, crew member, vehicle and helicopter
   * leaves the map, so only townspeople and the horde are about. Off: they
   * all come back as they were.
   */
  setCalm(on: boolean): void {
    if (on === this.calmOn) return;
    this.calmOn = on;
    if (on) {
      for (const p of this.people) {
        if (p.held || (p.side !== 'enemy' && p.post.kind !== 'crew')) continue;
        if (p.alive) p.stow();
        p.held = true;
        this.calmHeld.add(p);
      }
      for (const v of this.vehicles) if (!v.taken) v.take();
      for (const h of this.helicopters) h.group.visible = false;
      return;
    }
    for (const p of this.calmHeld) {
      p.held = false;
      if (this.authority) p.revive();
    }
    this.calmHeld.clear();
    for (const v of this.vehicles) {
      if (!this.authority || !v.taken || v.service) continue;
      v.restore();
      this.squadHome(v);
    }
    for (const h of this.helicopters) h.group.visible = true;
  }

  get calm(): boolean {
    return this.calmOn;
  }

  /** Everything a launcher can lock on to (enemy and civilian vehicles, helicopters), alive. */
  /**
   * Blips for the mini map within `range` m of `at` (special targets
   * anywhere): x, z and what it is, three numbers each (0 a soldier on foot,
   * 1 a military vehicle, 2 a helicopter, 3 a special target, 4 a VIP).
   */
  radar(at: Vector3, range: number, out: number[]): number[] {
    out.length = 0;
    const r2 = range * range;
    const add = (x: number, z: number, kind: number) => {
      const dx = x - at.x;
      const dz = z - at.z;
      if (dx * dx + dz * dz < r2) out.push(x, z, kind);
    };
    for (const p of this.people) {
      if (!p.alive || p.reserve || p.post.kind === 'crew') continue;
      if (p.armed) add(p.at.x, p.at.z, 0);
      // Special targets wherever they are (the mini map pins them to its rim), VIPs when near.
      else if (isSpecial(p)) out.push(p.at.x, p.at.z, 3);
      else if (p.side === 'vip' || p.side === 'charva') add(p.at.x, p.at.z, 4);
    }
    for (const v of this.vehicles) {
      if (!v.destroyed && !v.taken && !v.kind.civilian) add(v.group.position.x, v.group.position.z, 1);
    }
    if (!this.calmOn) for (const h of this.helicopters) if (!h.destroyed) add(h.position.x, h.position.z, 2);
    return out;
  }

  lockables(out: { m: 'v' | 'h'; i: number }[]): { m: 'v' | 'h'; i: number }[] {
    out.length = 0;
    this.vehicles.forEach((v, i) => {
      if (!v.destroyed && !v.taken && v.kindId !== 'bike') out.push({ m: 'v', i });
    });
    this.helicopters.forEach((h, i) => {
      if (!h.destroyed && !this.calmOn) out.push({ m: 'h', i });
    });
    if (this.otherHeli()) out.push({ m: 'h', i: OTHER_HELI });
    return out;
  }

  /**
   * The nearest vehicle a player at `at` could get into (one of the kinds a
   * player can drive, on the road or parked, not wrecked), within `reach` m
   * of its side, or null: its index, kind, where it is and which way it faces (deg).
   */
  takeable(at: Vector3, reach: number, kinds: readonly string[]): { i: number; kind: string; x: number; z: number; heading: number; gap: number; paint: number } | null {
    let best: { i: number; kind: string; x: number; z: number; heading: number; gap: number; paint: number } | null = null;
    this.vehicles.forEach((v, i) => {
      if (v.destroyed || v.taken || v.locked || !kinds.includes(v.kindId)) return;
      const p = v.group.position;
      const gap = v === this.bus ? v.distanceTo(at) : Math.max(0, Math.hypot(at.x - p.x, at.z - p.z) - v.kind.half[0] - 0.4) + Math.abs(at.y - p.y) * 0.3;
      if (gap > reach || (best && gap >= best.gap)) return;
      const [x, z, h] = v.pose;
      best = { i, kind: v.kindId, x, z, heading: h, gap, paint: v.paint };
    });
    return best;
  }

  /** A player has got into vehicle `i`: it leaves the road (anyone in it gone too) and comes back later. */
  takeVehicle(i: number): void {
    const v = this.vehicles[i];
    if (!v || v.destroyed || v.taken) return;
    v.take();
    for (const c of v.crew) if (c.alive) c.reserve = true;
  }

  /** A service vehicle leaves the map (its fire put out, if it was a wreck). */
  dismiss(v: Vehicle): void {
    this.fires.get(v)?.stop();
    this.fires.delete(v);
    if (v.destroyed) v.restore();
    v.locked = false;
    v.setFlash(0);
    if (!v.taken) v.take();
  }

  /** How far off `at` looks (m, through any scope), or −1 if it's off screen or lost in the fog. */
  seenFrom(at: Vector3): number {
    const v = this.view;
    if (!v.set) return 0;
    const d = v.pos.distanceTo(at);
    if (d > v.far) return -1;
    personSphere.center.copy(at).y += 1.4;
    return v.frustum.intersectsSphere(personSphere) ? d / v.zoom : -1;
  }

  /** Rough mass (kg) of vehicle `i`. */
  vehicleMass(i: number): number {
    const v = this.vehicles[i];
    return v ? vehicleMass(v.kindId) : Infinity;
  }

  /** How fast vehicle `i` is moving (m/s, into `out`). */
  vehicleVelocity(i: number, out: Vector3): Vector3 {
    const v = this.vehicles[i];
    return v ? v.velocity(out) : out.set(0, 0, 0);
  }

  /** Where vehicle `i` is (its ground point). */
  vehicleCentre(i: number, out: Vector3): Vector3 {
    const v = this.vehicles[i];
    return v ? out.copy(v.group.position) : out.set(0, 0, 0);
  }

  /** How far vehicle `i` reaches from its middle (m) along `heading` (rad). */
  vehicleReach(i: number, heading: number): number {
    const v = this.vehicles[i];
    if (!v) return 0;
    const a = heading - (v.pose[2] * Math.PI) / 180;
    return Math.abs(Math.cos(a)) * v.kind.half[2] + Math.abs(Math.sin(a)) * v.kind.half[0];
  }

  /** A car has knocked vehicle `i`: sliding at (vx, vz) m/s, spinning at `spin` deg/s. */
  knockVehicle(i: number, vx: number, vz: number, spin: number): void {
    this.vehicles[i]?.knock(vx, vz, spin);
  }

  bulletHit(at: Vector3, normal: Vector3): void {
    this.fx.impact(at, normal, this.floorBelow(at));
  }

  removeTarget(handle: number): void {
    this.targets.delete(handle);
  }

  /**
   * Who a punch thrown from `fist` along `dir` would hit: the index of the
   * nearest living person within `reach` of the fist and roughly in front of
   * it, or −1. Anyone in or on a vehicle (crew, drivers, cyclists, helicopter
   * pilots) is out of reach.
   */
  punchTarget(fist: Vector3, dir: Vector3, reach: number): number {
    let best = -1;
    let bestD = reach;
    this.people.forEach((s, i) => {
      if (!s.alive || s.reserve || this.vehicleOf(s)) return;
      s.chest(chest);
      chest.y -= 0.15;
      tmp.copy(chest).sub(fist);
      const ahead = tmp.dot(dir);
      if (ahead < -0.35) return;
      // Distance from the fist to the body, measured across the line of the punch and along it.
      const across = tmp.addScaledVector(dir, -ahead).length();
      if (across > 0.75 || Math.abs(chest.y - fist.y) > 0.9) return;
      const d = Math.max(0, ahead) + across * 0.5;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /**
   * Person `i` punched from `from`: they're knocked down dead, sent sprawling
   * away from the punch, and counted like any other kill (unless `scores` is
   * false). Someone already dead here (a co-op guest out of step) still counts.
   */
  punch(i: number, from: Vector3, scores = true, speed = 7, headshot = false, shot?: Shot): StrikeResult | null {
    const s = this.people[i];
    if (!s || this.vehicleOf(s)) return null;
    const result: StrikeResult = { hostiles: 0, vips: 0, specials: [], dogs: 0, civilians: 0, vehicles: [], blimp: '', points: 0 };
    tally(result, s);
    if (scores && isSpecial(s)) this.eliminations.set(s, (this.eliminations.get(s) ?? 0) + 1);
    const dog = this.dogs.get(s);
    if (dog) result.dogs++;
    if (s.alive) {
      s.chest(chest);
      if (s.side === 'hoodie') this.sounds.oi(chest);
      // Thrown from just in front of the fist, a little low, so they go back and over.
      const at = probe.copy(from);
      at.y -= 0.3;
      // Shot or punched: they collapse where they stand (see Ragdoll / Shot).
      // A hit point sent from another screen must be on this person (else work it out here).
      const sent = shot && shot.point.distanceTo(s.at) < 3 ? shot : undefined;
      const hit = sent ?? this.shotFrom(s.frames, from, headshot, speed > 6 ? 'punch' : 'other');
      if (!hit.carry) hit.carry = s.velocity.clone();
      this.killPerson(s, at, speed, false, 0.35, hit);
      if (dog) this.killDog(dog, at, 0.3);
    }
    if (!scores) return result;
    const t = this.totals;
    t.hostiles += result.hostiles;
    t.vips += result.vips;
    t.specials += result.specials.length;
    t.civilians += result.civilians;
    t.score += result.points;
    return result;
  }

  /** Would a bomb at `at` kill someone whose chest is at `chestAt`? (Same rule as for everyone else.) */
  blastKills(at: Vector3, bomb: BombSpec, chestAt: Vector3): boolean {
    const d = at.distanceTo(chestAt);
    if (d >= bomb.radius) return false;
    const falloff = 1 - d / bomb.radius;
    return bomb.personnel * falloff * (this.lineOfSight(at, chestAt) ? 1 : bomb.cover) >= cfg.killThreshold;
  }

  /** A player's pilot killed: their body falls as a ragdoll, thrown from `from`, with blood. */
  bodyDown(frames: Matrix4[], paint: Color[][], figure: Figure, from: Vector3, speed: number, headshot = false, shot?: Shot | null): Ragdoll {
    const gore = settings.graphics.gore;
    // A round, a punch or a bite: they collapse where they stand. A blast (fast) still throws them.
    if (gore === 'low' && shot?.cut) shot = { ...shot, cut: undefined }; // bodies stay whole
    const hit = shot ?? (speed < 10 ? this.shotFrom(frames, from, headshot, 'other') : undefined);
    const ragdoll = new Ragdoll(this.collision.world, frames, paint, false, figure, { origin: from, speed, gib: false, gibChance: 0, shot: hit });
    this.ragdolls.push(ragdoll);
    if (ragdoll.pieces) this.parts.mesh.parent?.add(ragdoll.pieces);
    if (gore === 'low') return ragdoll;
    if (hit?.cut) this.cutBlood(hit);
    chest.setFromMatrixPosition(frames[1]!);
    dir.copy(chest).sub(from).normalize();
    this.fx.blood(chest, dir, this.floorBelow(chest), gore === 'extra' ? 150 : 50);
    this.timers.push({ t: 2.5, run: () => ragdoll.alive && this.fx.pool(ragdoll.torso(tmp), this.floorBelow(tmp), 0.8) });
    return ragdoll;
  }

  /**
   * A living player thrown out of a moving car: their body tumbles as a
   * ragdoll carried along at `carry` (m/s), until endTumble() stands them up.
   */
  tumble(frames: Matrix4[], paint: Color[][], figure: Figure, carry: Vector3): Ragdoll {
    chest.setFromMatrixPosition(frames[1]!);
    // A slight shove from below and behind the way they're going, so they go over rather than slide.
    dir.set(carry.x, 0, carry.z).normalize();
    tmp.copy(chest).addScaledVector(dir, -0.6);
    tmp.y -= 0.8;
    const r = new Ragdoll(this.collision.world, frames, paint, false, figure, { origin: tmp, speed: 1.5, gib: false, carry });
    this.tumbles.add(r);
    return r;
  }

  /** They're back on their feet: the tumbling body goes. */
  endTumble(r: Ragdoll): void {
    if (!this.tumbles.delete(r)) return;
    r.dispose();
  }

  /** Is this collider a person or an enemy vehicle? (Touching one sets the bomb off.) */
  isTarget(handle: number): boolean {
    return this.targets.has(handle);
  }

  /** Set off `bomb` at `at`. Returns what it killed and destroyed. */
  detonate(at: Vector3, bomb: BombSpec): StrikeResult {
    return this.apply(at, bomb, this.plan(at, bomb));
  }

  /** The fireball alone (a co-op guest shows it at once, while the host works out who it hit). */
  blast(at: Vector3, bomb: { fireball: number }): void {
    this.fx.explode(at, bomb.fireball, this.floorBelow(at));
  }

  /** A wreck burning at `at`, until it's stopped. */
  burn(at: Vector3, size: number): Fire {
    return this.fx.fire(at, size, false);
  }

  /** Work out who and what a bomb at `at` would hit, without changing anything. */
  plan(at: Vector3, bomb: BombSpec): StrikePlan {
    const plan: StrikePlan = { k: [], v: [], h: [], b: '' };
    const R = bomb.radius;
    if (R <= 0) return plan;
    this.people.forEach((s, i) => {
      if (!s.alive || s.reserve) return;
      const vehicle = this.vehicleOf(s);
      // Crew inside an armoured vehicle are only hurt if the vehicle goes.
      if (vehicle && !vehicle.seatExposed(s)) return;
      s.chest(chest);
      const d = chest.distanceTo(at);
      if (d >= R) return;
      const falloff = 1 - d / R;
      const damage = bomb.personnel * falloff * (this.lineOfSight(at, chest) ? 1 : bomb.cover);
      if (damage < cfg.killThreshold) return;
      plan.k.push([i, round(falloff, 3), d < R * cfg.gibFraction * bomb.personnel ? 1 : 0]);
    });
    this.vehicles.forEach((v, i) => {
      if (v.destroyed || v.taken) return;
      const d = v.distanceTo(at);
      if (d < R) plan.v.push([i, round(v.hp - bomb.armour * (1 - d / R) * cfg.vehicleDamageScale, 3)]);
    });
    this.helicopters.forEach((heli, i) => {
      if (heli.destroyed) return;
      const d = heli.distanceTo(at);
      if (d < R) plan.h.push([i, round(heli.hp - bomb.armour * (1 - d / R) * cfg.vehicleDamageScale, 3)]);
    });
    if (this.blimp.airborne && this.blimp.distanceTo(at) < R) plan.b = this.blimp.state === 'flying' ? 'hit' : 'destroyed';
    return plan;
  }

  /**
   * Play out a planned strike: kill, wreck and score. `blastShown` skips the
   * fireball when it has already been drawn (see blast). Anything the plan
   * names that is already dead here (a co-op guest slightly out of step) is
   * still counted, but not killed twice.
   */
  apply(at: Vector3, bomb: BombSpec, plan: StrikePlan, blastShown = false): StrikeResult {
    const result: StrikeResult = { hostiles: 0, vips: 0, specials: [], dogs: 0, civilians: 0, vehicles: [], blimp: '', points: 0 };
    if (!blastShown && bomb.fireball > 0) this.blast(at, bomb);
    const R = bomb.radius;

    for (const [i, falloff, gib] of plan.k) {
      const s = this.people[i];
      if (!s) continue;
      tally(result, s);
      if (isSpecial(s)) this.eliminations.set(s, (this.eliminations.get(s) ?? 0) + 1);
      const dog = this.dogs.get(s);
      if (dog) result.dogs++;
      if (!s.alive) continue;
      s.chest(chest);
      if (s.side === 'hoodie') this.sounds.oi(chest);
      this.killPerson(s, at, cfg.throwSpeed * falloff + 2, gib === 1, falloff);
      if (dog) this.killDog(dog, at, falloff);
    }

    for (const [i, hp] of plan.v) {
      const v = this.vehicles[i];
      if (!v) continue;
      v.hp = hp;
      v.showDamage();
      if (hp <= 0) {
        if (!v.destroyed) for (const c of this.destroyVehicle(v, at)) tally(result, c);
        if (v.kind.civilian) continue;
        result.vehicles.push(v.kind.name);
        result.points += cfg.points[v.kindId];
      } else if (hp < v.kind.hp / 2 && !this.fires.has(v)) {
        this.fires.set(v, this.fx.fire(v.toWorld(v.kind.fireAt, new Vector3()), 1.2, true));
      }
    }

    for (const [i, hp] of plan.h) {
      const heli = this.helicopters[i];
      if (!heli) continue;
      heli.hp = hp;
      if (hp > 0) continue;
      if (!heli.destroyed) for (const c of this.destroyHelicopter(heli, at)) tally(result, c);
      result.vehicles.push(heli.name);
      result.points += cfg.points.helicopter;
    }

    if (plan.b) this.hitBlimp(at, result, plan.b);

    // The dead get thrown about again.
    for (const r of this.ragdolls) {
      const d = r.torso(tmp).distanceTo(at);
      if (d < R) r.push(at, cfg.throwSpeed * 0.6 * (1 - d / R));
    }

    const t = this.totals;
    t.hostiles += result.hostiles;
    t.vips += result.vips;
    t.specials += result.specials.length;
    t.civilians += result.civilians;
    t.vehicles += result.vehicles.length;
    t.score += result.points;
    return result;
  }

  /**
   * The player's car running people down. Anyone whose hips or chest are
   * inside the car's body (plus a little) while it's moving faster than
   * walking pace is killed and thrown, ragdolling, the way the car was going,
   * harder the faster it was; a cyclist's bike goes to pieces. They count in
   * the tally like any other kill (unless `scores` is false: the computer's
   * getaway car). Returns what was hit, or null for nobody.
   */
  runOver(car: RunOverCar, scores = true): StrikeResult | null {
    const hits = this.runOverHits(car);
    return hits ? this.ram(hits.people, hits.bikes, car.heading, car.speed, scores) : null;
  }

  /** Where person `i` is (their feet), or null if there's no such person. */
  personAt(i: number): Vector3 | null {
    return this.people[i]?.at.clone() ?? null;
  }

  /** Where vehicle `i` is, or null if there's no such vehicle. */
  vehicleAt(i: number): Vector3 | null {
    const v = this.vehicles[i];
    return v ? v.toWorld([0, 0, 0], new Vector3()) : null;
  }

  /**
   * A moving vehicle (road traffic, a military truck, anything but a bike)
   * whose body `at` is inside, give or take `margin`: its velocity (into
   * `out`), or null if none is. For running over the player on foot.
   */
  vehicleHitting(at: Vector3, margin: number, out: Vector3): Vector3 | null {
    for (const v of this.vehicles) {
      if (v.kindId === 'bike' || v.destroyed || !v.group.visible) continue;
      v.velocity(out);
      if (out.x * out.x + out.z * out.z < 4) continue;
      const h = v.kind.half;
      v.group.updateMatrixWorld();
      probe.copy(at);
      v.group.worldToLocal(probe);
      if (Math.abs(probe.x) <= h[0] + margin && Math.abs(probe.z) <= h[2] + margin && probe.y >= -0.3 && probe.y <= h[1] * 2 + 0.3) return out;
    }
    return null;
  }

  /** Who the car is hitting right now (people's and bikes' indices), without hurting anyone; null for nobody. */
  runOverHits(car: RunOverCar): { people: number[]; bikes: number[] } | null {
    const speed = Math.abs(car.speed);
    if (speed < 1) return null;
    const bikes: number[] = [];
    const people: number[] = [];
    this.vehicles.forEach((v, i) => {
      if (v.kindId !== 'bike' || v.destroyed) return;
      const centre = v.toWorld([0, 0.7, 0], chest);
      if (car.contains(centre, 0.25) || car.contains(v.toWorld([0, 0.7, -0.8], tmp), 0.1) || car.contains(v.toWorld([0, 0.7, 0.8], tmp), 0.1)) bikes.push(i);
    });
    if (speed >= 2.5) {
      this.people.forEach((s, i) => {
        if (!s.alive || s.reserve) return;
        s.chest(chest);
        tmp.copy(chest).y -= 0.55;
        if (car.contains(tmp, 0.35) || car.contains(chest, 0.2)) people.push(i);
      });
    }
    return bikes.length || people.length ? { people, bikes } : null;
  }

  /**
   * People `people` and bikes `bikes` (indices) hit by a car facing `heading`
   * going at `speed` (m/s, − reversing): killed and thrown the way it was
   * going. Anyone already down is skipped. Returns what it got, or null.
   */
  ram(people: number[], bikes: number[], heading: number, speed: number, scores = true): StrikeResult | null {
    const v = Math.abs(speed);
    let result: StrikeResult | null = null;
    dir.set(Math.sin(heading), 0, -Math.cos(heading)).multiplyScalar(Math.sign(speed) || 1);
    const hit = Math.min(1, v / 25);
    for (const i of bikes) {
      const bike = this.vehicles[i];
      if (!bike || bike.kindId !== 'bike' || bike.destroyed) continue;
      result ??= { hostiles: 0, vips: 0, specials: [], dogs: 0, civilians: 0, vehicles: [], blimp: '', points: 0 };
      result.vehicles.push(bike.kind.name);
      // The rider's thrown off over the bonnet and the bike goes to pieces.
      const from = bike.toWorld([0, 0.7, 0], chest).clone().addScaledVector(dir, -1.2);
      from.y -= 0.6;
      for (const c of bike.crew) {
        if (!c.alive) continue;
        tally(result, c);
        this.killPerson(c, from, v * 0.8 + 3, false, 0.25 + 0.5 * hit);
      }
      bike.wreck(from);
    }
    for (const i of people) {
      const s = this.people[i];
      if (!s?.alive) continue;
      s.chest(chest);
      result ??= { hostiles: 0, vips: 0, specials: [], dogs: 0, civilians: 0, vehicles: [], blimp: '', points: 0 };
      tally(result, s);
      if (scores && isSpecial(s)) this.eliminations.set(s, (this.eliminations.get(s) ?? 0) + 1);
      if (s.side === 'hoodie') this.sounds.oi(chest);
      // Thrown from a point behind and below the body, so it goes forward and up over the bonnet.
      const from = chest.clone().addScaledVector(dir, -1.2);
      from.y -= 0.9;
      this.killPerson(s, from, v * 0.9 + 2, false, 0.3 + 0.5 * hit);
      const dog = this.dogs.get(s);
      if (dog) {
        result.dogs++;
        this.killDog(dog, from, hit);
      }
    }
    if (!result || !scores) return result;
    const t = this.totals;
    t.hostiles += result.hostiles;
    t.vips += result.vips;
    t.specials += result.specials.length;
    t.civilians += result.civilians;
    t.score += result.points;
    return result;
  }

  /** A carried dog dies with its owner: thrown, bloodied, and a pool where it lands. */
  private killDog(dog: Dog, at: Vector3, falloff: number): void {
    const gore = settings.graphics.gore;
    const where = dog.kill(at, cfg.throwSpeed * falloff + 2, new Vector3(), gore !== 'low');
    if (gore !== 'low') this.fx.blood(where, dir.copy(where).sub(at).normalize(), this.floorBelow(where), gore === 'extra' ? 70 : 25);
    this.sounds.whimper(where);
    if (gore !== 'low') this.timers.push({ t: 2.5, run: () => this.fx.pool(dog.position(tmp), this.floorBelow(tmp), gore === 'extra' ? 0.5 : 0.3) });
  }

  /** The world as the co-op host sees it, for the guests (see WorldSync). */
  syncState(): WorldSync {
    const m: WorldSync['m'] = [];
    this.people.forEach((s, i) => {
      const fight = this.fighters.code(s);
      const walk = s.walkState();
      if (fight !== null) m.push([i, round(s.at.x, 2), round(s.at.z, 2), fight]);
      else if (walk) m.push([i, round(walk[0], 2), round(walk[1], 2), walk[2]]);
    });
    return {
      a: this.people.map((s) => (s.reserve ? '2' : s.alive ? '1' : '0')).join(''),
      m,
      d: [...this.footmen].filter((s) => s.alive).map((s) => [this.people.indexOf(s), round(s.at.x, 2), round(s.at.z, 2)]),
      t: this.vehicles.flatMap((v, i) => (v.taken ? [i] : [])),
      v: this.vehicles.map((v) => {
        const [u, d, turning, road, legs] = v.driveState();
        const row: WorldSync['v'][number] = [round(u, 5), d, round(turning, 2), round(v.hp, 3), v.destroyed ? 1 : 0, road, legs];
        if (v.displaced && !v.destroyed) {
          const [x, z, h] = v.pose;
          row.push(round(x, 2), round(z, 2), round(h, 1));
        }
        return row;
      }),
      h: this.helicopters.map((h) => [round(h.progress, 5), h.destroyed ? 1 : 0]),
      b: [this.blimp.state, round(this.blimp.progress, 5)],
      s: { ...this.totals },
    };
  }

  /**
   * Bring a co-op guest's world into line with the host's snapshot. Things
   * that only drifted a little are left alone (both sides move them the same
   * way); anything that has died, been wrecked or come back on the host
   * follows, quietly, without the explosions (the strike itself already
   * showed those).
   */
  applySync(w: WorldSync): void {
    const taken = new Set(w.t ?? []);
    this.vehicles.forEach((v, i) => {
      const row = w.v[i];
      if (!row) return;
      if (taken.has(i) !== v.taken) {
        if (v.taken) v.restore();
        else this.takeVehicle(i);
      }
      if (v.taken) return;
      const [u, d, turning, hp, wrecked, road, legs, px, pz, ph] = row;
      if (wrecked && !v.destroyed) {
        v.wreck(v.toWorld([0, 0, 0], tmp));
        for (const c of v.crew) if (c.alive) c.kill(0);
        this.fires.set(v, this.fx.fire(v.toWorld(v.kind.fireAt, new Vector3()), 0.6, true));
      } else if (!wrecked && v.destroyed) {
        this.fires.get(v)?.stop();
        this.fires.delete(v);
        v.restore();
      }
      if (v.hp !== hp) {
        v.hp = hp;
        v.showDamage();
      }
      if (!wrecked) v.followSync(u, d, turning, road, legs);
      if (!wrecked && px !== undefined && pz !== undefined && ph !== undefined) {
        // (The police send where their own cars are far more often: this is only for one that's miles out.)
        if (!v.service) v.followPose(px, pz, ph, false);
        else if (Math.hypot(v.group.position.x - px, v.group.position.z - pz) > 12) v.serve(px, pz, ph, 0);
      }
    });
    this.helicopters.forEach((heli, i) => {
      const row = w.h[i];
      if (!row) return;
      const [u, wrecked] = row;
      if (wrecked && !heli.destroyed) {
        heli.wreck();
        for (const c of heli.crew) if (c.alive) c.kill(0);
      } else if (!wrecked && heli.destroyed) {
        this.heliFires.get(heli)?.fire.stop();
        this.heliFires.delete(heli);
        heli.restore();
      }
      if (!wrecked) heli.followSync(u);
    });
    this.syncBlimp(w.b[0], w.b[1]);
    this.people.forEach((s, i) => {
      if (this.footmen.has(s)) return;
      const alive = w.a[i] === '1' || w.a[i] === '2';
      if (alive && !s.alive && !s.held) s.revive();
      else if (!alive && s.alive) s.kill(0);
      s.reserve = w.a[i] === '2';
    });
    // Crew fighting on foot: out where the host has them, running there if it's more than a step.
    const out = new Set<Person>();
    for (const [i, x, z] of w.d ?? []) {
      const s = this.people[i];
      if (!s || !this.footmen.has(s)) continue;
      out.add(s);
      if (!s.alive) s.deploy(x, z, 0, x, z);
      else if (Math.hypot(x - s.at.x, z - s.at.z) > 0.6) s.order = { x, z, face: s.order?.face ?? 0, stance: 'run' };
    }
    for (const s of this.footmen) if (s.alive && !out.has(s)) s.stow();
    for (const q of this.squads) {
      q.out = q.men.some((m) => m.crew.reserve);
      q.v.halted = q.out && !q.v.destroyed;
    }
    const fighting = new Set<number>();
    for (const [i, x, z, toB] of w.m) {
      const s = this.people[i];
      if (!s) continue;
      if (toB >= 100 && this.fighters.has(s)) {
        this.fighters.follow(s, x, z, toB);
        fighting.add(i);
      } else s.followSync(x, z, toB);
    }
    // Fighters the host has back at their posts.
    this.people.forEach((s, i) => {
      if (!fighting.has(i) && s.order && this.fighters.has(s)) s.order = null;
    });
    Object.assign(this.totals, w.s);
  }

  /** The blimp part of applySync. */
  private syncBlimp(state: BlimpState, u: number): void {
    const b = this.blimp;
    if (state === 'flying') {
      if (b.state !== 'flying') {
        this.blimpSmoke?.fire.stop();
        this.blimpSmoke = null;
        b.restore();
      }
      b.followSync(u);
    } else if (state === 'sinking' && b.state === 'flying') {
      b.puncture();
      const hole = b.toWorld(PUNCTURE, new Vector3());
      this.blimpSmoke = { at: hole, fire: this.fx.fire(hole, 2.2, false) };
    } else if ((state === 'down' || state === 'gone') && b.airborne) {
      this.blimpSmoke?.fire.stop();
      this.blimpSmoke = null;
      b.burst();
    }
  }

  /**
   * Advance people, vehicles, ragdolls and effects by `dt` (scaled for slow
   * motion by the caller), then step the physics world.
   */
  update(dt: number, time: number): void {
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const timer = this.timers[i]!;
      timer.t -= dt;
      if (timer.t <= 0) {
        this.timers.splice(i, 1);
        timer.run();
      }
    }
    if (this.authority && dt > 0) this.fighters.update(dt, this.threats);
    if (this.authority && dt > 0) this.dismounts(dt);
    for (const s of this.footmen) {
      // Arrived where he was running to: stand and fight.
      const o = s.order;
      if (s.alive && o?.stance === 'run' && Math.hypot(o.x - s.at.x, o.z - s.at.z) < 0.3) o.stance = 'peek';
    }
    for (const s of this.people) {
      // Charvas leave you alone inside Spoons (they don't follow you in).
      if (s.side === 'charva') s.prey = dt > 0 && !this.charvasMind && this.targetOnFoot && this.target && !inSpoons(this.target) ? this.target : null;
      if (s.alive) {
        // Their speed as they go, for how they fall if they're killed.
        // Someone you can't see, and a way off, only moves every third frame (as far as they'd have gone);
        // a long way off, every sixth.
        s.owed += dt;
        if (!s.inView && dt > 0 && (this.turn + s.lot) % (s.distant && !s.armed ? 6 : 3)) continue;
        const step = s.owed;
        s.owed = 0;
        tmp.copy(s.at);
        s.update(step, time);
        if (step > 0) s.velocity.copy(s.at).sub(tmp).divideScalar(step);
      } else if (this.authority && !s.held && !this.vehicleOf(s) && !this.footmen.has(s) && (s.deadFor += dt) >= (s.side === 'charva' ? cfg.charvaRespawnSec : cfg.respawnSec)) s.revive();
    }
    for (const [owner, dog] of this.dogs) {
      if (owner.alive && dog.dead) dog.revive();
      if (owner.alive) dog.carry(owner.frames[P.torso] ?? IDENTITY);
      else dog.update();
    }
    // Road traffic waits behind the players' cars, and behind each other.
    if (dt > 0) {
      const obstacles = this.obstacles;
      obstacles.length = 0;
      this.vehicles.forEach((v, i) => {
        const o = (this.obstaclePool[i] ??= { x: 0, z: 0, r: 0, player: false });
        if (v.destroyed || v.taken) o.x = o.z = 1e9;
        else v.obstacle(o);
        obstacles.push(o);
      });
      const self = obstacles.length;
      for (const c of this.playerCars) obstacles.push(c);
      if (!this.bus.destroyed && !this.bus.taken) {
        const owner = this.vehicles.indexOf(this.bus);
        BUS_CIRCLES.forEach((z, k) => {
          const p = this.bus.toWorld([0, 0, z], tmp);
          const o = (this.busObstacles[k] ??= { x: 0, z: 0, r: this.bus.kind.half[0], player: false, owner });
          o.x = p.x;
          o.z = p.z;
          obstacles.push(o);
        });
      }
      this.vehicles.forEach((v, i) => v.queue(dt, obstacles, i < self ? i : -1));
    }
    for (const v of this.vehicles) {
      v.update(dt);
      if (v.service) continue;
      // A taken vehicle comes back (a new one, on its route) after a while.
      if (this.authority && v.taken && !this.calmOn && (v.deadFor += dt) >= cfg.respawnSec) {
        v.restore();
        this.squadHome(v);
        continue;
      }
      if (this.authority && v.destroyed && (v.deadFor += dt) >= cfg.respawnSec) {
        this.fires.get(v)?.stop();
        this.fires.delete(v);
        v.restore();
        this.squadHome(v);
      }
    }
    this.busService.update(this.bus, dt);
    for (const heli of this.helicopters) {
      if (this.calmOn) continue;
      heli.update(dt, (p) => this.floorBelow(p), (at) => {
        const floor = this.floorBelow(at);
        this.fx.explode(at, 6, floor);
        this.fx.sparks(at, floor, 50);
        this.sounds.boom(at, 6);
      });
      if (!heli.destroyed) continue;
      const fire = this.heliFires.get(heli);
      if (fire) heli.toWorld([0, 3.2, 0.5], fire.at);
      if (this.authority && (heli.deadFor += dt) >= cfg.respawnSec) {
        fire?.fire.stop();
        this.heliFires.delete(heli);
        heli.restore();
      }
    }
    this.updateBlimp(dt);
    // Crew killed in a vehicle that survived (an open jeep) return on the usual timer;
    // a wrecked vehicle brings its whole crew back when it respawns.
    for (const v of this.vehicles) {
      if (v.destroyed || !this.authority || this.calmOn) continue;
      for (const c of v.crew) if (!c.alive && (c.deadFor += dt) >= cfg.respawnSec) c.revive();
    }

    for (const r of this.ragdolls) r.age += dt;
    while (this.ragdolls.length > cfg.maxRagdolls || (this.ragdolls[0] && this.ragdolls[0].age > cfg.ragdollLifeSec)) {
      this.ragdolls.shift()?.dispose();
    }

    this.gunfire.update(dt, dt > 0 && this.targetFair ? this.target : null, this.targetOnFoot);
    // Bodies still falling hold their joints in range each physics step.
    const falling = this.ragdolls.filter((r) => r.active);
    this.collision.step(dt, falling.length ? (h) => falling.forEach((r) => r.update(h)) : undefined);
    this.fx.update(dt);

    this.turn++;
    this.parts.begin();
    for (const s of this.people) if (s.alive && !s.reserve) this.drawPerson(s);
    this.parts.far = false;
    this.parts.close = true;
    for (const r of this.ragdolls) r.draw(this.parts);
    for (const r of this.tumbles) r.draw(this.parts);
    for (const f of this.figures) f.draw(this.parts);
    this.parts.end();
  }

  /** Everything people are drawn with (for the performance test). */
  get peopleMeshes(): Object3D[] {
    return [this.parts.mesh, this.parts.farMesh, ...this.parts.shapeMeshes, this.parts.bodies];
  }

  /**
   * Where the camera is and what it sees this frame (call before update), so
   * people off screen, or beyond the fog, aren't drawn, and people far away
   * are drawn with less of their kit. `fogFar` is where the fog hides
   * everything, and `walls` knows who's shut out of sight by the bank's. Until
   * it's called everyone is drawn in full.
   */
  setView(camera: PerspectiveCamera | Camera, fogFar: number, walls: { shows(p: Vector3): boolean } | null = null): void {
    const v = this.view;
    v.walls = walls;
    camera.updateMatrixWorld();
    this.parts.eye.setFromMatrixPosition(camera.matrixWorld);
    v.pos.setFromMatrixPosition(camera.matrixWorld);
    vehicleEye.copy(v.pos);
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    v.frustum.setFromProjectionMatrix(viewProj);
    // How much bigger than normal things look through this lens (a scope zooms right in).
    const fov = 'fov' in camera ? camera.fov : 70;
    v.zoom = Math.tan(35 * DEG) / Math.tan((fov / 2) * DEG);
    this.parts.view.sees = v.frustum;
    this.parts.view.zoom = v.zoom;
    v.far = fogFar;
    v.set = true;
  }

  /**
   * Draw one person, unless they're off screen (with room round them for
   * their shadow) or lost in the fog; far ones go in the batch that casts no
   * shadow (they're outside the shadow area anyway) with less detail.
   */
  private drawPerson(s: Person): void {
    const v = this.view;
    if (!v.set) {
      s.draw(this.parts);
      return;
    }
    s.rootAt(personSphere.center);
    if (this.keepOff?.(personSphere.center.x, personSphere.center.z)) return;
    const d = v.pos.distanceTo(personSphere.center);
    // Behind you but close (heard, bumped into, about to turn up): still kept up to date every frame.
    s.inView = d < 45;
    s.distant = d > 90;
    if (d > v.far) return;
    personSphere.center.y += 0.5;
    if (!v.frustum.intersectsSphere(personSphere)) return;
    if (v.walls && !v.walls.shows(personSphere.center)) {
      s.inView = d < 15;
      return;
    }
    s.inView = true;
    this.parts.far = d > config.graphics.shadowRange + 15;
    // Distance as it looks on screen: through a scope, far people are drawn as if close.
    const seen = d / v.zoom;
    this.parts.close = seen < CLOSE_UP;
    s.draw(this.parts, seen < 30 ? 2 : seen < 90 ? 1 : 0);
  }

  /**
   * A bomb at the blimp. The first hit holes it: a burst of flame, then smoke
   * pouring from the hole as it sinks. A second hit on the way down bursts it:
   * a chain of fireballs along the envelope.
   */
  private hitBlimp(at: Vector3, result: StrikeResult, outcome: 'hit' | 'destroyed'): void {
    const b = this.blimp;
    if (outcome === 'hit') {
      result.blimp = 'hit';
      result.points += cfg.points.blimpHit;
      if (b.state !== 'flying') return;
      b.puncture();
      this.fx.explode(at, 3, this.floorBelow(at));
      const hole = b.toWorld(PUNCTURE, new Vector3());
      this.blimpSmoke = { at: hole, fire: this.fx.fire(hole, 2.2, false) };
      return;
    }
    result.blimp = 'destroyed';
    result.vehicles.push(b.name);
    result.points += cfg.points.blimp;
    if (!b.airborne) return;
    b.burst();
    this.blimpSmoke?.fire.stop();
    this.blimpSmoke = null;
    const along = [0, -14, 14, -7, 7];
    along.forEach((z, i) => {
      const p = b.toWorld([0, 0, z], new Vector3());
      const boom = () => {
        const floor = this.floorBelow(p);
        this.fx.explode(p, i === 0 ? 9 : 6, floor);
        this.fx.sparks(p, floor, 40);
        this.sounds.boom(p, i === 0 ? 9 : 6);
      };
      if (i === 0) boom();
      else this.timers.push({ t: i * 0.18, run: boom });
    });
  }

  /** Fly the blimp, keep its smoke on the hole, crash it where it lands, and bring it back after a while. */
  private updateBlimp(dt: number): void {
    const b = this.blimp;
    b.update(dt, (p) => this.floorBelow(p), (at) => {
      const floor = this.floorBelow(at);
      this.fx.explode(at, 5, floor);
      this.fx.sparks(at, floor, 40);
      this.sounds.boom(at, 5);
      // In co-op only the host scores it and calls it in (and tells the guests).
      if (this.authority) {
        this.totals.vehicles++;
        this.totals.score += cfg.points.blimp;
        this.sounds.blimpDown();
      }
      // The smoke settles into a fire on the wreck.
      this.blimpSmoke?.fire.stop();
      this.blimpSmoke = { at: at.clone(), fire: this.fx.fire(at, 2.6, false) };
    });
    if (b.state === 'sinking' && this.blimpSmoke) b.toWorld(PUNCTURE, this.blimpSmoke.at);
    if (this.authority && (b.state === 'down' || b.state === 'gone')) {
      if ((b.deadFor += dt) >= cfg.blimpRespawnSec) {
        this.blimpSmoke?.fire.stop();
        this.blimpSmoke = null;
        b.restore();
      }
    }
  }

  /**
   * Crews getting out to fight (host only). A military vehicle with a pilot
   * on foot within DISMOUNT_RANGE stops, and its crew jump out either side,
   * run a few metres clear and fight on foot like any other soldier. Once no
   * one has come near for REMOUNT_SEC, the ones still standing get back in
   * and it drives on; one who was killed comes back in the vehicle later, as
   * crew always do.
   */
  private dismounts(dt: number): void {
    if ((this.squadCheck -= dt) > 0) return;
    const step = 0.25;
    this.squadCheck = step;
    for (const q of this.squads) {
      const v = q.v;
      if ((v.destroyed || v.taken) && !q.out) continue;
      const near = this.threats.some((t) => t.distanceTo(v.group.position) < (q.out ? REMOUNT_RANGE : DISMOUNT_RANGE));
      if (!q.out) {
        if (!near || v.destroyed || v.taken || !q.men.some((m) => m.crew.alive)) continue;
        q.out = true;
        q.quiet = 0;
        v.halted = true;
        const threat = this.threats.reduce((a, b) => (a.distanceTo(v.group.position) < b.distanceTo(v.group.position) ? a : b));
        q.men.forEach((m, n) => {
          if (!m.crew.alive) return;
          m.crew.reserve = true;
          const side = n % 2 ? 1 : -1;
          const along = v.kind.half[2] * (0.35 - 0.3 * Math.floor(n / 2));
          const door = v.toWorld([side * (v.kind.half[0] + 0.7), 0, along], tmp);
          const dx = door.x;
          const dz = door.z;
          const out = v.toWorld([side * (v.kind.half[0] + 3.5 + Math.random() * 3), 0, along + (Math.random() - 0.5) * 6], tmp);
          const face = (Math.atan2(threat.x - out.x, -(threat.z - out.z)) * 180) / Math.PI;
          m.foot.deploy(dx, dz, face, out.x, out.z);
        });
        continue;
      }
      // Out and fighting: back in once it's been quiet for a while (or everyone out is dead).
      const standing = q.men.filter((m) => m.foot.alive);
      q.quiet = near ? 0 : q.quiet + step;
      if (standing.length && q.quiet < REMOUNT_SEC) continue;
      this.squadHome(v);
    }
  }

  /** Everyone left standing gets back in vehicle `v`, which drives on. */
  private squadHome(v: Vehicle): void {
    const q = this.squads.find((x) => x.v === v);
    if (!q) return;
    q.out = false;
    v.halted = false;
    for (const m of q.men) {
      // Killed out there: he's dead in the vehicle too, and comes back with the usual timer.
      if (!m.foot.alive && m.crew.reserve) m.crew.kill(0);
      m.crew.reserve = false;
      m.foot.stow();
    }
  }

  /** The vehicle (or helicopter) someone is riding in, if any. */
  private vehicleOf(s: Person): Vehicle | Helicopter | undefined {
    if (s.post.kind !== 'crew') return undefined;
    return this.helicopters.find((h) => h.crew.includes(s)) ?? this.vehicles.find((v) => v.crew.includes(s)) ?? (s.riding ? this.bus : undefined);
  }

  /**
   * Hit the helicopter: a burst of flame, the pilots die, and it goes down
   * spinning with fire and smoke trailing (the fire follows it down). It
   * explodes properly where it lands (see update).
   */
  private destroyHelicopter(heli: Helicopter, from: Vector3): Person[] {
    heli.wreck();
    const centre = heli.toWorld([0, 2, 0], new Vector3());
    const killed = heli.crew.filter((c) => c.alive);
    for (const c of killed) this.killPerson(c, from, cfg.throwSpeed * 0.5, false, 0.8);
    this.fx.explode(centre, 2.6, this.floorBelow(centre));
    this.sounds.boom(centre, 2.6);
    const at = heli.toWorld([0, 3.2, 0.5], new Vector3());
    this.heliFires.set(heli, { at, fire: this.fx.fire(at, 1.6, false) });
    return killed;
  }

  /**
   * Bystanders who see `victim` killed run away: anyone within WITNESS_NEAR m,
   * or within WITNESS_FAR m with nothing solid in between.
   */
  private panic(victim: Person): void {
    victim.chest(chest);
    for (const p of this.people) {
      if (p === victim || !p.skittish || p.fleeing) continue;
      const d = Math.hypot(p.at.x - chest.x, p.at.z - chest.z);
      if (d > WITNESS_FAR) continue;
      if (d > WITNESS_NEAR) {
        probe.copy(p.at).setY(p.at.y + 1.6);
        dir.copy(chest).sub(probe);
        const len = dir.length();
        if (this.collision.rayStatic(probe, dir.normalize(), len - 0.6) !== null) continue;
      }
      // A moment to take it in before they bolt; further off, a little longer.
      const x = chest.x;
      const z = chest.z;
      this.timers.push({ t: 0.15 + d / 60 + Math.random() * 0.3, run: () => p.flee(x, z) });
    }
  }

  /**
   * A killing hit worked out from where it came from, when there's no exact
   * hit point (a punch, a bite, an older message): it lands on the head or
   * the middle of the chest, coming from `from`.
   */
  shotFrom(frames: Matrix4[], from: Vector3, headshot: boolean, weapon: string): Shot {
    const point = new Vector3().setFromMatrixPosition(frames[headshot ? 2 : 1]!);
    point.y += headshot ? 0.12 : 0.25;
    return { point, dir: point.clone().sub(from), weapon };
  }

  /** A few sparks (steel on something hard). */
  sparksAt(at: Vector3): void {
    this.fx.sparks(at, this.floorBelow(at), 10);
  }

  /** The spray off a blade: a sheet along its path, and a little the other way. */
  private cutBlood(shot: Shot): void {
    const floor = this.floorBelow(shot.point);
    this.fx.blood(shot.point, dir.copy(shot.dir).setY(shot.dir.y * 0.4 + 0.15).normalize(), floor, 60);
    this.fx.blood(shot.point, dir.negate().setY(0.3).normalize(), floor, 15);
  }

  /**
   * Everyone within `reach` of a blade swung from `from` facing `fwd` (level,
   * unit): people on foot, in front, with nothing solid in between.
   */
  slashTargets(from: Vector3, fwd: Vector3, reach: number): { i: number; chest: Vector3 }[] {
    const out: { i: number; chest: Vector3 }[] = [];
    this.people.forEach((s, i) => {
      if (!s.alive || s.reserve || Math.abs(s.at.x - from.x) > reach + 1 || Math.abs(s.at.z - from.z) > reach + 1 || this.vehicleOf(s)) return;
      s.chest(chest);
      if (bladeReaches(from, fwd, reach, chest) && this.collision.rayStatic(from, tmp.copy(chest).sub(from).normalize(), Math.max(0.05, from.distanceTo(chest) - 0.25)) === null) out.push({ i, chest: chest.clone() });
    });
    return out;
  }

  /**
   * Kill someone: they become a ragdoll thrown from the blast (or, `shot`,
   * collapse where they stand). How much blood
   * and damage depends on the Gore setting (Graphics menu):
   *   low     bodies stay whole and clean
   *   normal  blood spray, a pool once the body settles; limbs off only for a blast right on them
   *   extra   limbs come off further out and more often, three times the spray,
   *           chunks and a red mist, splatter on the ground, a bigger pool,
   *           and the body keeps bleeding in pulses for a few seconds
   */
  private killPerson(s: Person, from: Vector3, speed: number, gib: boolean, falloff: number, shot?: Shot): void {
    const gore = settings.graphics.gore;
    const extra = gore === 'extra';
    if (gore === 'low') {
      gib = false;
      if (shot?.cut) shot = { ...shot, cut: undefined }; // bodies stay whole
    }
    else if (extra) gib ||= falloff > 0.45;
    s.kill(gore === 'low' ? 0 : extra ? Math.max(0.7, falloff) : gib ? 0.9 : falloff * 0.8);
    // Nobody misses a Charva: dropping one doesn't send the street running.
    if (s.side !== 'charva') this.panic(s);
    const ragdoll = new Ragdoll(this.collision.world, s.frames, s.paint, s.armed, s.figure, {
      origin: from,
      speed: extra ? speed * 1.2 : speed,
      gib: gib && !shot,
      gibChance: extra ? 0.85 : 0.5,
      shot,
    });
    this.ragdolls.push(ragdoll);
    if (ragdoll.pieces) this.parts.mesh.parent?.add(ragdoll.pieces);
    if (gore === 'low') return;
    if (shot?.cut) this.cutBlood(shot);
    s.chest(chest);
    dir.copy(chest).sub(from).normalize();
    const floor = this.floorBelow(chest);
    const amount = Math.round(20 + 50 * falloff + (gib ? 40 : 0));
    this.fx.blood(chest, dir, floor, extra ? amount * 3 : amount);
    if (extra) {
      this.fx.gibs(chest, dir, floor, gib ? 26 : 12);
      this.fx.mist(chest, floor, 70);
      this.fx.splatter(chest, floor, gib ? 9 : 5, 2.5 + 3 * falloff);
      // The body keeps bleeding in pulses as it tumbles.
      for (const t of [0.35, 0.8, 1.3, 1.9]) {
        this.timers.push({ t, run: () => ragdoll.alive && this.fx.blood(ragdoll.torso(tmp), dir.set(0, 1, 0), this.floorBelow(tmp), 22) });
      }
    }
    // Once the body has come to rest, a pool spreads under it.
    const pool = (extra ? 1.6 : 1) * (0.6 + Math.random() * 0.4);
    this.timers.push({ t: 2.5, run: () => ragdoll.alive && this.fx.pool(ragdoll.torso(tmp), this.floorBelow(tmp), pool) });
  }

  /**
   * Wreck a vehicle (see Vehicle.wreck for the jolt and flying debris), kill
   * its crew and set it burning. A moment later the fuel goes up (a fuel
   * tanker in a huge fireball), and armoured vehicles then keep cooking off:
   * a string of smaller bangs and sparks for a few seconds. Returns the crew killed.
   */
  private destroyVehicle(v: Vehicle, from: Vector3): Person[] {
    v.wreck(from);
    const centre = v.toWorld([0, v.kind.half[1], 0], new Vector3());
    const killed = v.crew.filter((c) => c.alive && !c.reserve);
    if (v === this.bus) killed.push(...this.busService.onBoard);
    for (const c of killed) this.killPerson(c, centre, cfg.throwSpeed * 0.7, false, 0.8);
    this.fires.get(v)?.stop();
    const big = v.kind.secondary > 5;
    this.fires.set(v, this.fx.fire(v.toWorld(v.kind.fireAt, new Vector3()), big ? 3.2 : v.kind.secondary > 0 ? 1.8 : 0.6, v.kind.secondary === 0));
    if (v.kind.secondary <= 0) return killed;
    const boomAt = centre.clone().setY(centre.y + v.kind.half[1] * 0.5);
    this.timers.push({
      t: 0.35 + Math.random() * 0.5,
      run: () => {
        const floor = this.floorBelow(boomAt);
        this.fx.explode(boomAt, v.kind.secondary, floor);
        if (big) this.fx.explode(boomAt.clone().setY(boomAt.y + 4), v.kind.secondary * 0.7, floor);
        this.fx.sparks(boomAt, floor, big ? 60 : 25);
        this.sounds.boom(boomAt, v.kind.secondary);
      },
    });
    if (v.kind.cookOff) {
      const pops = 5 + Math.floor(Math.random() * 5);
      for (let i = 0; i < pops; i++) {
        this.timers.push({
          t: 1.2 + Math.random() * 5,
          run: () => {
            if (!v.destroyed) return;
            const [hx, hy, hz] = v.kind.half;
            const at = v.toWorld([(Math.random() - 0.5) * hx, hy * (1.2 + Math.random() * 0.6), (Math.random() - 0.5) * hz], new Vector3());
            const size = 0.5 + Math.random() * 0.7;
            const floor = this.floorBelow(at);
            this.fx.explode(at, size, floor);
            this.fx.sparks(at, floor, 18);
            this.sounds.boom(at, size);
          },
        });
      }
    }
    return killed;
  }

  /** Is there clear air (no walls or terrain) between two points? */
  private lineOfSight(a: Vector3, b: Vector3): boolean {
    dir.copy(b).sub(a);
    const len = dir.length();
    if (len < 0.3) return true;
    const hit = this.collision.rayStatic(a, dir.normalize(), len - 0.3);
    return hit === null;
  }

  /** Something's about to go up at `at`: everyone on the ground within `range` m who isn't a soldier runs for it. */
  scatter(at: Vector3, range: number): void {
    for (const p of this.people) if (p.skittish && !p.fleeing && p.at.distanceTo(at) < range) this.timers.push({ t: 0.1 + Math.random() * 0.4, run: () => p.flee(at.x, at.z) });
  }

  /** The game on the cage pitch; `feet` if you're on foot (you can kick the ball). */
  playFootball(dt: number, viewer: Vector3, feet: Vector3 | null): void {
    this.kickabout.update(dt, viewer, feet, !this.calmOn);
  }

  /** A vehicle blowing up at `at` (fireball `size`, sparks and the boom), e.g. a stolen helicopter crashing. */
  wreckBlast(at: Vector3, size: number): void {
    const floor = this.floorBelow(at);
    this.fx.explode(at, size, floor);
    this.fx.sparks(at, floor, 50);
    this.sounds.boom(at, size);
  }

  /** Height of the first static surface below `p` (a floor, a roof, the ground). */
  floorBelow(p: Vector3): number {
    probe.set(p.x, p.y + 0.3, p.z);
    const d = this.collision.rayStatic(probe, DOWN, 60);
    return d === null ? terrainHeight(p.x, p.z) : probe.y - d;
  }
}

function isSpecial(s: Person): s is Person & { side: SpecialSide } {
  return (SPECIAL_SIDES as readonly string[]).includes(s.side);
}

/** A special target's kill-screen name, from config.strike.specialNames. */
export function specialName(side: SpecialSide): string {
  const names = cfg.specialNames;
  return { special: names.operative, gremlin: names.gremlin, hoodie: names.hoodie, scrangini: names.scrangini, glutton: names.glutton }[side];
}

/** Count a death in a strike result. */
function tally(r: StrikeResult, s: Person): void {
  if (s.side === 'enemy') r.hostiles++;
  else if (s.side === 'vip' || s.side === 'charva') {
    r.vips++;
    if (s.side === 'charva') r.charvas = (r.charvas ?? 0) + 1;
  }
  else if (isSpecial(s)) r.specials.push(specialName(s.side as SpecialSide));
  else r.civilians++;
  r.points += cfg.points[s.side === 'enemy' ? 'hostile' : s.side];
}

/** `v` to `places` decimal places (keeps network messages short). */
function round(v: number, places: number): number {
  const k = 10 ** places;
  return Math.round(v * k) / k;
}

/** Is this point inside Spoons (the cinema pub downtown), with a little margin round the walls? */
function inSpoons(p: { x: number; z: number }): boolean {
  return Math.abs(p.x - SPOONS.x) < 11.6 && Math.abs(p.z - SPOONS.z) < 10.6;
}

/** Is `at` (a chest) within a blade's arc: `reach` m from `from`, within about 60° either side of `fwd` (level, unit)? */
export function bladeReaches(from: Vector3, fwd: Vector3, reach: number, at: Vector3): boolean {
  const dx = at.x - from.x;
  const dz = at.z - from.z;
  const d = Math.hypot(dx, dz);
  return d < reach && Math.abs(at.y - from.y) < 1.5 && (d < 0.4 || (dx * fwd.x + dz * fwd.z) / d > 0.5);
}
