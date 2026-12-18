import { CanvasTexture, Sprite, SpriteMaterial, Vector3, type Scene } from 'three';
import { conceptOn, setConceptOn } from '../strike/supercarModel';
import { config } from '../config';
import type { Message } from '../net/room';
import { RemoteCar } from '../net/remoteCar';
import { Car, carId, forceCar, type CarId } from '../physics/car';
import type { CollisionWorld } from '../physics/collision';
import { loadBestCatch, saveBestCatch, settings } from '../settings';
import type { Fire } from '../strike/effects';
import type { StrikeWorld } from '../strike/strikeWorld';
import { buildRoadGraph, type RoadNode } from '../world/roadGraph';
import { terrainHeight } from '../world/terrain';
import { BASE } from '../world/layout';
import { ChaseDrone } from './chaseDrone';
import { GetawayDriver } from './getawayDriver';

export type PursuitRole = 'hunter' | 'runner';
type Phase = 'off' | 'countdown' | 'headStart' | 'chase' | 'over';

/** Where something starts: on the road at (x, z), facing `h` degrees. */
type Start = [x: number, z: number, h: number];

export interface PursuitHooks {
  scene: Scene;
  collision: CollisionWorld;
  strike: StrikeWorld;
  /** Your own car (the one from the Hangar). */
  car: Car;
  /** Put the player in their car, parked at (x, z) facing `headingDeg`. */
  enterCar(x: number, z: number, headingDeg: number): void;
  /** Put the player's drone on the ground at (x, z) facing `headingDeg`, disarmed. */
  placeDrone(x: number, z: number, headingDeg: number): void;
  /** The round is over and its result has been shown: back to normal play. */
  finished(): void;
  flash(text: string, seconds?: number): void;
  say(text: string): void;
  beep(kind: 'arm' | 'disarm' | 'gate' | 'lap' | 'error'): void;
  /** An explosion's bang at `at`. */
  boom(at: Vector3, size: number): void;
  /** Send to everyone else in the room. */
  send(msg: Message): void;
  /** This player's number in the room. */
  me(): number;
  /** The nearest other player's drone to `at` (null if none is flying). */
  nearestDrone(at: Vector3): Vector3 | null;
}

/** What hunters are after: the getaway car, wherever it's driven from. */
interface Target {
  readonly pos: Vector3;
  readonly height: number;
  readonly colliderHandle: number;
  contains(p: Vector3, margin: number): boolean;
}

/** Runner's car updates per second, in a room. */
const CAR_HZ = 20;
const P = config.pursuit;
const above = new Vector3();

/**
 * Hot Pursuit: a car on the run, and drones hunting it. The hunters win by
 * flying into the car before the clock runs out; the runner wins by
 * surviving.
 *
 *   countdown → everyone is held still: "3, 2, 1, GO"
 *   head start → the car goes; hunters can't take off yet
 *   chase → hunters launch; the clock runs
 *   over → the result, then everyone is put back
 *
 * Single player: you're the hunter (the computer drives the car) or the
 * runner (the computer flies a drone after you). In a room, the host starts
 * the round: one player drives and everyone else hunts. The runner's machine
 * sends where the car is 20 times a second; a hunter's machine decides when
 * its own drone has hit the car and tells everyone.
 */
export class Pursuit {
  role: PursuitRole = 'hunter';
  private phase: Phase = 'off';
  /** Played over the network (else against the computer). */
  private net = false;
  /** Time in the current phase (s). */
  private clock = 0;
  /** Chase time so far (s). */
  private chaseTime = 0;
  private result = '';
  /** Last whole second shown in a countdown, so each is shown once. */
  private shownSecond = -1;
  private readonly nodes: RoadNode[];
  /** Road nodes a round can start from: not inside the base, not in the tunnel, not a dead end. */
  private readonly starts: RoadNode[];
  private readonly aiCar: Car;
  private readonly driver: GetawayDriver;
  private readonly aiDrone: ChaseDrone;
  private remoteCar: RemoteCar | null = null;
  private readonly marker: Sprite;
  private fire: Fire | null = null;
  /** The runner's own car has been blown up (it's drawn burnt until the round is over). */
  private ownCarBurnt = false;
  private carTimer = 0;

  constructor(private readonly hooks: PursuitHooks) {
    this.nodes = buildRoadGraph();
    this.starts = this.nodes.filter((n) => {
      if (n.next.length < 2 || Math.hypot(n.x - BASE.x, n.z - BASE.z) < 45) return false;
      // Under the hill: the first floor down from the sky is well below the grass.
      return terrainY(hooks, n.x, n.z) > terrainHeight(n.x, n.z) - 2;
    });
    this.aiCar = new Car(hooks.scene, hooks.collision);
    this.aiCar.setLook(P.aiCar as CarId, P.aiCarColour);
    // It knocks street lamps over like your own car does.
    this.aiCar.breakable = (h, speed, dx, dz, at) => hooks.car.breakable(h, speed, dx, dz, at);
    const n = this.nodes[0]!;
    this.aiCar.park(n.x, n.z, 0);
    this.aiCar.setPresent(false);
    this.driver = new GetawayDriver(this.nodes, this.aiCar);
    this.aiDrone = new ChaseDrone(hooks.scene, hooks.collision);
    this.marker = marker();
    this.marker.visible = false;
    hooks.scene.add(this.marker);
  }

  get active(): boolean {
    return this.phase !== 'off';
  }

  /** In a round, as a hunter. */
  get hunting(): boolean {
    return this.active && this.role === 'hunter';
  }

  /** In a round, driving the getaway car. */
  get running(): boolean {
    return this.active && this.role === 'runner';
  }

  /** Can a hunter take off yet? (Not during the countdown or the car's head start.) */
  get canLaunch(): boolean {
    return !(this.hunting && (this.phase === 'countdown' || this.phase === 'headStart'));
  }

  /** Seconds until hunters may take off. */
  get launchIn(): number {
    if (this.phase === 'countdown') return P.countdownSec - this.clock + P.headStartSec;
    if (this.phase === 'headStart') return P.headStartSec - this.clock;
    return 0;
  }

  /** The runner's car can't move: before "GO", and once it's been caught. */
  get carHeld(): boolean {
    return this.running && (this.phase === 'countdown' || this.ownCarBurnt);
  }

  /** The car being hunted, if you're a hunter. */
  private get target(): Target | null {
    if (!this.hunting) return null;
    return this.net ? this.remoteCar : this.aiCar;
  }

  /** Has the hunter's drone, at `pos` and touching collider `collider` (or −1), got the car? */
  hits(pos: Vector3, collider: number): boolean {
    const t = this.target;
    if (!t || this.phase !== 'chase') return false;
    return (collider >= 0 && collider === t.colliderHandle) || t.contains(pos, P.hitMargin);
  }

  /** Where a hunter's drone goes after a crash: on the road, a way back from the car. */
  respawnPoint(): Start | null {
    const t = this.target;
    if (!t || this.phase === 'over') return null;
    return this.startNear(t.pos.x, t.pos.z, 110);
  }

  /** Single player: start a round against the computer, as `role`. */
  startSolo(role: PursuitRole): void {
    this.stop();
    setConceptOn(true);
    this.net = false;
    this.role = role;
    const [car, hunter] = this.pickStarts();
    if (role === 'runner') {
      this.hooks.enterCar(...car);
      const [x, z] = hunter;
      this.aiDrone.place(x, terrainY(this.hooks, x, z) + 3, z);
      this.aiDrone.visible = true;
    } else {
      this.aiCar.setLook(P.aiCar as CarId, P.aiCarColour);
      this.aiCar.setPresent(true);
      this.aiCar.park(...car);
      this.driver.reset();
      this.hooks.placeDrone(...hunter);
    }
    this.begin();
  }

  /** Host: start a round for the whole room. `players` are everyone's numbers, the host's included. */
  startRoom(players: number[]): void {
    const me = this.hooks.me();
    const others = players.filter((p) => p !== me);
    const runner = settings.pursuitRole === 'runner' || !others.length ? me : others[0]!;
    const [car, hunter] = this.pickStarts();
    const msg = { t: 'hp-start', r: runner, c: car, d: hunter, ps: players };
    this.hooks.send(msg);
    this.fromRoom(msg, me);
  }

  /** End the round now (from the menu). In a room, it ends for everyone. */
  endRound(): void {
    if (!this.active) return;
    if (this.net) this.hooks.send({ t: 'hp-end', w: 'stopped' });
    this.stop();
    this.hooks.flash('ROUND ENDED', 2);
    this.hooks.finished();
  }

  /** Put everything back as it was before the round. */
  stop(): void {
    this.phase = 'off';
    this.aiCar.setPresent(false);
    this.aiDrone.visible = false;
    this.remoteCar?.dispose();
    this.remoteCar = null;
    this.fire?.stop();
    this.fire = null;
    this.marker.visible = false;
    const wasConcept = conceptOn();
    setConceptOn(false);
    if (forceCar(null) || this.ownCarBurnt || wasConcept) this.hooks.car.setLook();
    this.ownCarBurnt = false;
  }

  /**
   * Run the round for `dt` seconds. `hunter` is your drone (single player:
   * the computer's car runs from it).
   */
  update(dt: number, hunter: Vector3 | null): void {
    // The computer's car's headlight is off unless it's driving (below), and
    // only in the scene at all at night (see Car.setHeadlights).
    this.aiCar.setHeadlights(false, settings.graphics.night);
    if (this.phase === 'off') return;
    this.clock += dt;
    const now = performance.now() / 1000;
    switch (this.phase) {
      case 'countdown': {
        const left = Math.ceil(P.countdownSec - this.clock);
        if (left !== this.shownSecond && left > 0) {
          this.shownSecond = left;
          this.hooks.flash(String(left), 0.9);
          this.hooks.beep('gate');
        }
        if (this.clock >= P.countdownSec) {
          this.next('headStart');
          this.hooks.flash(this.role === 'runner' ? 'GO GO GO!' : 'TARGET IS MOVING', 1.6);
          this.hooks.beep('lap');
        }
        break;
      }
      case 'headStart': {
        const left = Math.ceil(P.headStartSec - this.clock);
        if (left !== this.shownSecond && left > 0 && left <= 3 && this.role === 'hunter') {
          this.shownSecond = left;
          this.hooks.flash(`LAUNCH IN ${left}`, 0.9);
        }
        if (this.clock >= P.headStartSec) {
          this.next('chase');
          this.hooks.flash(this.role === 'hunter' ? 'LAUNCH! HUNT IT DOWN' : 'DRONES INBOUND', 2);
          this.hooks.beep('arm');
          if (this.role === 'hunter') this.hooks.say('Weapons free. Hunt it down.');
        }
        break;
      }
      case 'chase':
        this.chaseTime += dt;
        if (this.chaseTime >= P.roundSec) {
          // In a room the runner's clock decides (hunters wait a little for its word).
          if (!this.net || this.role === 'runner') this.escaped();
          else if (this.chaseTime >= P.roundSec + 3) this.over('TARGET ESCAPED');
        }
        break;
      case 'over':
        if (this.clock >= P.resultSec) {
          this.stop();
          this.hooks.finished();
          return;
        }
        break;
    }

    // The computer's car runs (from the GO); the computer's drone hunts (once the head start is over).
    if (!this.net && this.role === 'hunter') {
      const go = this.phase === 'headStart' || this.phase === 'chase';
      this.aiCar.update(dt, go ? this.driver.drive(dt, hunter) : null);
      this.aiCar.setHeadlights(settings.graphics.night && this.phase !== 'over', settings.graphics.night);
      // Anyone in its way is knocked flying (it's not your score).
      if (go && this.hooks.strike.runOver(this.aiCar, false)?.vehicles.length) this.aiCar.knock(0.72);
    }
    if (!this.net && this.role === 'runner' && this.phase === 'chase') {
      if (this.aiDrone.update(dt, this.hooks.car)) this.runnerCaught('THE DRONE GOT YOU');
    }

    // In a room: the runner sends the car; hunters show it.
    if (this.net && this.role === 'runner') {
      this.carTimer += dt;
      if (this.carTimer >= 1 / CAR_HZ) {
        this.carTimer = 0;
        const c = this.hooks.car;
        const q = c.quat;
        this.hooks.send({ t: 'hp-car', p: [r3(c.pos.x), r3(c.pos.y), r3(c.pos.z)], q: [r4(q.x), r4(q.y), r4(q.z), r4(q.w)], k: carId(), c: settings.car.colour });
      }
    }
    if (this.remoteCar) {
      this.remoteCar.update(now);
      if (this.phase !== 'over' && now - this.remoteCar.lastHeard > 6) this.over('RUNNER LOST');
    }

    // A marker over whatever you're after (or whatever's after you).
    const t = this.target;
    if (t && this.phase !== 'over') {
      this.marker.visible = true;
      this.marker.position.copy(t.pos).y += t.height + 2.2;
    } else if (!this.net && this.role === 'runner' && this.phase !== 'over') {
      this.marker.visible = true;
      this.marker.position.copy(this.aiDrone.pos).y += 1.6;
    } else this.marker.visible = false;
  }

  /** Your drone has hit the car. */
  hunterHit(): void {
    const t = this.target;
    if (!t || this.phase !== 'chase') return;
    const time = this.chaseTime;
    this.blowUp(t.pos, t.height);
    if (!this.net) this.aiCar.setLook(P.aiCar as CarId, 2);
    else this.hooks.send({ t: 'hp-caught', s: r3(time) });
    const best = loadBestCatch();
    const record = best === null || time < best;
    if (record) saveBestCatch(time);
    this.over(`TARGET ELIMINATED  ${clockText(time)}${record ? '  NEW BEST' : ''}`);
    this.hooks.say('Target destroyed. Good kill.');
  }

  /** A message about the round from another player (`from`), or from yourself when starting a room. */
  fromRoom(msg: Message, from: number): void {
    switch (msg.t) {
      case 'hp-start': {
        setConceptOn(true);
        const car = toStart(msg.c);
        const hunter = toStart(msg.d);
        if (!car || !hunter) return;
        this.stop();
        this.net = true;
        const me = this.hooks.me();
        this.role = Number(msg.r) === me ? 'runner' : 'hunter';
        if (this.role === 'runner') this.hooks.enterCar(...car);
        else {
          // Hunters side by side, so they don't start inside each other.
          const players = Array.isArray(msg.ps) ? msg.ps.map(Number).filter((p) => p !== Number(msg.r)) : [];
          const slot = Math.max(0, players.indexOf(me));
          const h = (hunter[2] * Math.PI) / 180;
          const side = (slot - (players.length - 1) / 2) * 3;
          this.hooks.placeDrone(hunter[0] + Math.cos(h) * side, hunter[1] + Math.sin(h) * side, hunter[2]);
          this.remoteCar = new RemoteCar(this.hooks.scene, this.hooks.collision);
          this.remoteCar.lastHeard = performance.now() / 1000;
        }
        this.begin();
        this.hooks.flash(this.role === 'runner' ? 'YOU ARE THE RUNNER' : `P${Number(msg.r)} IS THE RUNNER`, 1);
        break;
      }
      case 'hp-car':
        if (this.remoteCar && Array.isArray(msg.p) && Array.isArray(msg.q)) {
          this.remoteCar.receive(performance.now() / 1000, msg.p as number[], msg.q as number[], String(msg.k), Number(msg.c));
        }
        break;
      case 'hp-caught':
        if (!this.net || this.phase === 'off' || this.phase === 'over') return;
        if (this.role === 'runner') this.runnerCaught(`CAUGHT BY P${from}`);
        else {
          const t = this.remoteCar;
          if (t) this.blowUp(t.pos, t.height);
          this.over(`P${from} GOT THE TARGET  ${clockText(Number(msg.s) || this.chaseTime)}`);
        }
        break;
      case 'hp-end':
        if (!this.active) return;
        if (msg.w === 'escaped') this.over('TARGET ESCAPED');
        else {
          this.stop();
          this.hooks.flash('ROUND ENDED', 2);
          this.hooks.finished();
        }
        break;
    }
  }

  /** Top-of-screen lines for the OSD, or null when no round is on. */
  osdLine(you: Vector3): string | null {
    if (!this.active) return null;
    const left = clockText(Math.max(0, P.roundSec - this.chaseTime));
    const best = loadBestCatch();
    const bestText = `BEST CATCH ${best === null ? '-:--' : clockText(best)}`;
    if (this.phase === 'over') return `HOT PURSUIT\n${this.result}`;
    if (this.role === 'hunter') {
      const t = this.target;
      const d = t && (!this.net || this.remoteCar?.hasData) ? `TARGET ${Math.round(t.pos.distanceTo(you))} M` : 'TARGET —';
      if (this.phase !== 'chase') return `HOT PURSUIT  LAUNCH IN ${Math.ceil(this.launchIn)}\n${d}  ${bestText}`;
      return `HOT PURSUIT  ${left} LEFT\n${d}  ${bestText}`;
    }
    const threat = this.pointAt(you);
    const d = threat ? threat.distanceTo(you) : Infinity;
    const dText = Number.isFinite(d) ? `DRONE ${Math.round(d)} M` : 'DRONE —';
    if (this.phase === 'countdown') return `HOT PURSUIT  GET READY\n${dText}`;
    if (this.phase === 'headStart') return `HOT PURSUIT  HEAD START ${Math.ceil(P.headStartSec - this.clock)}\n${dText}`;
    return `HOT PURSUIT  SURVIVE ${left}\n${dText}`;
  }

  /**
   * What the on-screen arrow should point at: the car you're hunting, or the
   * nearest drone hunting you. Null when there's nothing to point at.
   */
  pointAt(you: Vector3): Vector3 | null {
    if (this.phase === 'off' || this.phase === 'over') return null;
    if (this.role === 'hunter') {
      const t = this.target;
      return t && (!this.net || this.remoteCar?.hasData) ? t.pos : null;
    }
    return this.net ? this.hooks.nearestDrone(you) : this.aiDrone.pos;
  }

  private begin(): void {
    this.chaseTime = 0;
    this.shownSecond = -1;
    this.carTimer = 0;
    this.next('countdown');
  }

  private next(phase: Phase): void {
    this.phase = phase;
    this.clock = 0;
    this.shownSecond = -1;
  }

  /** The car held out: the runner wins. */
  private escaped(): void {
    if (this.net) this.hooks.send({ t: 'hp-end', w: 'escaped' });
    this.over(this.role === 'runner' ? 'YOU ESCAPED' : 'TARGET ESCAPED');
    if (this.role === 'runner') this.hooks.say('They lost you. Clean getaway.');
  }

  /** Your car has been hit (the runner's side). */
  private runnerCaught(text: string): void {
    const c = this.hooks.car;
    this.blowUp(c.pos, c.height);
    c.setLook(carId(), 2);
    this.ownCarBurnt = true;
    this.aiDrone.visible = false;
    this.over(`YOU WERE CAUGHT  ${clockText(this.chaseTime)}\n${text}`);
  }

  private over(text: string): void {
    this.result = text;
    this.next('over');
    this.marker.visible = false;
    this.hooks.flash(text.split('\n')[0]!, P.resultSec - 0.5);
  }

  /** The car goes up: fireball, bang, and a fire that burns until the round is over. */
  private blowUp(at: Vector3, height: number): void {
    above.copy(at).y += height * 0.6;
    this.hooks.strike.blast(above, { fireball: 4 });
    this.hooks.boom(above, 4);
    this.fire?.stop();
    this.fire = this.hooks.strike.burn(above, 1.3);
  }

  /** A random place on the road for the car, and one about `startGap` away for the hunters (facing it). */
  private pickStarts(): [Start, Start] {
    const c = this.starts[Math.floor(Math.random() * this.starts.length)]!;
    const towards = this.nodes[c.next[Math.floor(Math.random() * c.next.length)]!]!;
    const car: Start = [c.x, c.z, deg(Math.atan2(towards.x - c.x, -(towards.z - c.z)))];
    return [car, this.startNear(c.x, c.z, P.startGap)];
  }

  /** The road node about `gap` m from (x, z), facing it. */
  private startNear(x: number, z: number, gap: number): Start {
    let best = this.starts[0]!;
    let bestErr = Infinity;
    for (const n of this.starts) {
      const err = Math.abs(Math.hypot(n.x - x, n.z - z) - gap);
      if (err < bestErr) {
        bestErr = err;
        best = n;
      }
    }
    return [best.x, best.z, deg(Math.atan2(x - best.x, -(z - best.z)))];
  }
}

const deg = (r: number) => (r * 180) / Math.PI;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

/** m:ss */
function clockText(sec: number): string {
  const m = Math.floor(sec / 60);
  return `${m}:${String(Math.floor(sec - m * 60)).padStart(2, '0')}`;
}

function toStart(a: unknown): Start | null {
  if (!Array.isArray(a) || a.length !== 3 || !a.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  return [a[0], a[1], a[2]];
}

const DOWN = new Vector3(0, -1, 0);
const probe = new Vector3();

/** Height of the first surface under (x, z). */
function terrainY(hooks: PursuitHooks, x: number, z: number): number {
  const d = hooks.collision.rayStatic(probe.set(x, 400, z), DOWN, 500);
  return d === null ? terrainHeight(x, z) : 400 - d;
}

/** A red arrow pointing down at the target, the same size on screen at any distance, seen through walls. */
function marker(): Sprite {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = '#ff2a2a';
  g.strokeStyle = '#000';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(8, 10);
  g.lineTo(56, 10);
  g.lineTo(32, 54);
  g.closePath();
  g.fill();
  g.stroke();
  const s = new Sprite(new SpriteMaterial({ map: new CanvasTexture(cv), sizeAttenuation: false, depthTest: false, transparent: true }));
  s.scale.set(0.05, 0.05, 1);
  s.renderOrder = 11;
  return s;
}
