import type RAPIER from '@dimforge/rapier3d-compat';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, Vector3, type Object3D, type Scene } from 'three';
import type { CollisionWorld } from '../physics/collision';
import { HitBox } from '../strike/hitbox';
import { P } from '../strike/humanoid';
import { Pilot } from '../strike/pilot';
import { bakedRifle } from '../strike/rifle';
import type { StrikeWorld } from '../strike/strikeWorld';
import { UPPER_Y, rifleFloorY, rifleSpawn } from '../world/structures/rifleArena';
import { DIFFICULTY, ENEMIES, RIFLE, SOLO, WAVES, rifleDamage, type Difficulty, type EnemyKind } from './rifleConfig';
import { WarehouseNav } from './warehouseNav';

/*
 * Warehouse solo: five waves of the computer's soldiers in the warehouse.
 *
 * Each soldier runs a small state machine: patrol, investigate (a shot or
 * running feet it heard), engage (it can see you: stop, settle, fire in
 * bursts), take cover, flank, search (where it last saw you) and retreat
 * (badly hurt). They only see along clear lines (racks, walls and crates
 * block them, both ways) and only so many may shoot at once; while some keep
 * you pinned, one can be sent round the side. They reload behind cover, peek
 * over or round it, and their first rounds after finding you go wide, so
 * there's always a moment to react.
 */

export interface WarehouseHooks {
  scene: Scene;
  strike: StrikeWorld;
  world: RAPIER.World;
  collision: CollisionWorld;
  /** Put the player on foot here (world), facing `headingDeg`. */
  placeOnFoot: (x: number, y: number, z: number, headingDeg: number) => void;
  /** The player: feet position, crouched, still alive. */
  player: () => { pos: Vector3; crouched: boolean; prone: boolean; alive: boolean; sprinting: boolean };
  /** A round hit the player. */
  hurtPlayer: (damage: number, from: Vector3, head: boolean) => void;
  /** Muzzle flash and tracer from a muzzle to where the round ended. */
  shotFx: (muzzle: Vector3, end: Vector3) => void;
  /** A gunshot heard `distance` m away (heavy > 1 for the Heavy's gun). */
  shotSound: (distance: number, heavy: number) => void;
  /** A round sparking off something solid. */
  impact: (at: Vector3, normal: Vector3) => void;
  footstep: (metal: boolean, distance: number, level: number) => void;
  /** Big centre message, and a smaller line under it. */
  say: (text: string, secs?: number) => void;
  flash: (text: string, secs?: number) => void;
  /** Hit marker on the crosshair. */
  marker: (head: boolean, kill: boolean) => void;
  /** You killed a soldier: its type, whether in the head, and how far (m). */
  killed: (label: string, head: boolean, dist: number) => void;
  /** Refill the player: health, spare rounds (absolute). */
  heal: (hp: number) => void;
  addReserve: (rounds: number, cap: number) => void;
  /** The run is over (won or lost): show these results; `done` when dismissed. */
  results: (r: SoloResults) => void;
  /** Back to the town after the results. */
  finished: () => void;
}

export interface SoloResults {
  won: boolean;
  difficulty: string;
  waves: number;
  kills: number;
  shots: number;
  hits: number;
  headshots: number;
  seconds: number;
}

type State = 'patrol' | 'investigate' | 'engage' | 'cover' | 'flank' | 'search' | 'retreat';

interface Bot {
  kind: EnemyKind;
  pilot: Pilot;
  rifle: Object3D;
  hitbox: HitBox;
  hp: number;
  state: State;
  /** Route (node indices) and how far along it. */
  path: number[];
  step: number;
  running: boolean;
  /** Where it last saw / heard you, and seconds since it saw you. */
  last: Vector3;
  unseen: number;
  /** Seconds it has had you in sight (resets when it loses you). */
  seen: number;
  /** Seconds to its next round, rounds left in this burst, rounds in the mag, reloading for. */
  nextShot: number;
  burst: number;
  mag: number;
  reload: number;
  /** Seconds into the current state, and a timer for the next decision. */
  t: number;
  think: number;
  /** Hiding low behind cover (crouched), or up to shoot. */
  low: boolean;
  /** Cover node it's using, and a peek spot beside it. */
  coverNode: number;
  /** Footstep distance travelled. */
  stride: number;
  /** Shooting permission this frame (the squad's limit). */
  cleared: boolean;
  /** Which side a flanker goes round (±1). */
  side: number;
}

const turn = new Quaternion();
const eye = new Vector3();
const aim = new Vector3();
const tmp = new Vector3();
const tmp2 = new Vector3();
const low = new Vector3();

/** Uniforms, so the three are told apart at a glance: khaki riflemen, maroon rushers, black heavies. [shirt, vest, trousers, helmet] */
const UNIFORM: Record<EnemyKind, [number, number, number, number]> = {
  rifleman: [0x8c7c58, 0x5c5540, 0x6e6448, 0x6a6148],
  rusher: [0x7a2a24, 0x3e2622, 0x403a36, 0x6a2420],
  heavy: [0x2a2c30, 0x141518, 0x1e2024, 0x18191c],
};

export class WarehouseSolo {
  active = false;
  difficulty: Difficulty = 'normal';
  private nav: WarehouseNav | null = null;
  private bots: Bot[] = [];
  private pool: HitBox[] = [];
  private wave = 0;
  private queue: EnemyKind[] = [];
  private trickle = 0;
  /** Seconds left in the break between waves (−1 while a wave is on). */
  private rest = -1;
  private time = 0;
  private stats = { kills: 0, shots: 0, hits: 0, headshots: 0 };
  private over = -1;
  private won = false;
  private readonly pickups: { mesh: Group; kind: 'ammo' | 'med'; at: Vector3 }[] = [];
  /** Where a shot of yours was last heard, for the soldiers to come and look. */
  private noise: Vector3 | null = null;

  constructor(private readonly hooks: WarehouseHooks) {}

  /** Start a run. */
  start(difficulty: Difficulty): void {
    this.stop();
    this.difficulty = difficulty;
    this.nav ??= new WarehouseNav(this.hooks.collision, rifleFloorY());
    this.active = true;
    this.wave = 0;
    this.time = 0;
    this.over = -1;
    this.won = false;
    this.stats = { kills: 0, shots: 0, hits: 0, headshots: 0 };
    const s = rifleSpawn(0);
    this.hooks.placeOnFoot(s.x, s.y + 1.5, s.z, s.headingDeg);
    this.hooks.heal(RIFLE.health);
    this.rest = 4;
    this.hooks.say(`WAREHOUSE  ·  ${DIFFICULTY[difficulty].label.toUpperCase()}`, 3);
  }

  /** End the run straight away (no results). */
  stop(): void {
    for (const b of this.bots) this.remove(b);
    this.bots = [];
    this.clearPickups();
    this.queue = [];
    this.active = false;
    this.noise = null;
  }

  /** Is this collider one of the soldiers? */
  byHandle(handle: number): Bot | null {
    return this.bots.find((b) => b.hitbox.owns(handle)) ?? null;
  }

  isHead(bot: Bot, handle: number): boolean {
    return bot.hitbox.isHead(handle);
  }

  /** You fired a round (counted for accuracy; everyone in earshot hears it). */
  fired(from: Vector3): void {
    if (!this.active || this.over >= 0) return;
    this.stats.shots++;
    this.noise = from.clone();
  }

  /** One of your rounds hit a soldier. */
  shoot(bot: Bot, head: boolean, from: Vector3): void {
    if (bot.hp <= 0 || !this.bots.includes(bot)) return;
    const dist = from.distanceTo(bot.pilot.pos);
    bot.hp -= rifleDamage(head, dist);
    this.stats.hits++;
    if (head) this.stats.headshots++;
    // Hit: it knows exactly where you are now.
    bot.last.copy(from);
    bot.unseen = 0;
    if (bot.hp <= 0) {
      this.stats.kills++;
      this.hooks.marker(head, true);
      this.hooks.killed(ENEMIES[bot.kind].label, head, dist);
      this.hooks.flash(head ? `HEADSHOT  ·  ${ENEMIES[bot.kind].label.toUpperCase()} DOWN` : `${ENEMIES[bot.kind].label.toUpperCase()} DOWN`, 1.2);
      bot.pilot.solve();
      this.hooks.strike.bodyDown(bot.pilot.frames, bot.pilot.paint, bot.pilot.figure, from, 6, head);
      this.remove(bot);
      this.bots.splice(this.bots.indexOf(bot), 1);
      return;
    }
    this.hooks.marker(head, false);
    // Badly hurt and not a rusher: pull back.
    if (bot.hp < ENEMIES[bot.kind].health * 0.35 && bot.kind !== 'rusher' && bot.state !== 'retreat') this.toRetreat(bot);
    else if (bot.state === 'patrol' || bot.state === 'investigate' || bot.state === 'search') this.setState(bot, 'engage');
  }

  /** The player died: the run is lost. */
  playerDied(): void {
    if (!this.active || this.over >= 0) return;
    this.finish(false);
  }

  update(dt: number): void {
    if (!this.active || !this.nav) return;
    if (this.over >= 0) {
      this.over += dt;
      for (const b of this.bots) this.animate(b, dt, 0);
      return;
    }
    this.time += dt;
    const me = this.hooks.player();
    this.waves(dt);
    this.pickupsTick(me.pos);
    // Squad: who may shoot this frame (the ones that have you in sight longest first).
    const shooters = DIFFICULTY[this.difficulty].shooters;
    const seeing = this.bots.filter((b) => b.unseen === 0 && b.state !== 'retreat').sort((a, b) => b.seen - a.seen);
    for (const b of this.bots) b.cleared = false;
    seeing.slice(0, shooters).forEach((b) => (b.cleared = true));
    // Send someone round the side when two or more have you and nobody's flanking yet.
    if (DIFFICULTY[this.difficulty].flank && seeing.length >= 2 && !this.bots.some((b) => b.state === 'flank')) {
      const f = seeing.find((b) => b.kind !== 'heavy' && b.state !== 'retreat' && b.seen > 1.5);
      if (f) this.toFlank(f, me.pos);
    }
    // A rusher always pushes once it has you.
    for (const b of this.bots) {
      this.sense(b, me, dt);
      this.decide(b, me.pos, dt);
      this.move(b, dt);
      this.shootAt(b, me, dt);
    }
    this.noise = null;
  }

  // ---------------------------------------------------------------- waves

  private waves(dt: number): void {
    if (this.rest >= 0) {
      this.rest -= dt;
      if (this.rest < 0) {
        this.clearPickups();
        this.queue = [...WAVES[this.wave]!];
        this.trickle = 0;
        this.hooks.say(`WAVE ${this.wave + 1} / ${WAVES.length}`, 2.5);
      }
      return;
    }
    this.trickle -= dt;
    if (this.queue.length && this.trickle <= 0 && this.bots.length < SOLO.maxAlive) {
      if (this.spawn(this.queue[0]!)) {
        this.queue.shift();
        this.trickle = SOLO.trickle;
      } else this.trickle = 0.5;
    }
    if (!this.queue.length && !this.bots.length) {
      this.wave++;
      if (this.wave >= WAVES.length) {
        this.finish(true);
        return;
      }
      this.rest = SOLO.breakSecs;
      this.hooks.say(`WAVE ${this.wave} CLEARED`, 2.5);
      this.hooks.flash('AMMO AND A MED KIT ARE OUT  ·  NEXT WAVE SOON', 4);
      this.dropPickups();
    }
  }

  /** A soldier comes in at a spot you can't see, well away from you. */
  private spawn(kind: EnemyKind): boolean {
    const nav = this.nav!;
    const me = this.hooks.player().pos;
    const myEye = tmp.copy(me).setY(me.y + 1.6);
    const options: number[] = [];
    nav.nodes.forEach((n, i) => {
      if (n.upper) return;
      if (n.at.distanceTo(me) < SOLO.spawnMin) return;
      if (this.bots.some((b) => b.pilot.pos.distanceTo(n.at) < 3)) return;
      if (nav.clearLine(myEye, tmp2.copy(n.at).setY(n.at.y + 1.2))) return;
      if (nav.clearLine(myEye, tmp2.copy(n.at).setY(n.at.y + 0.3))) return;
      options.push(i);
    });
    if (!options.length) return false;
    // Prefer the far half from you.
    options.sort((a, b) => nav.nodes[b]!.at.distanceTo(me) - nav.nodes[a]!.at.distanceTo(me));
    const pick = options[Math.floor(Math.random() * Math.max(1, Math.floor(options.length * 0.4)))]!;
    const at = nav.nodes[pick]!.at;
    const spec = ENEMIES[kind];
    const pilot = new Pilot();
    pilot.armed = true;
    // The computer's soldiers keep the simple figure, whose colours tell the types apart.
    pilot.figure = { ...pilot.figure, body: undefined };
    const [shirt, vest, pants, helmet] = UNIFORM[kind];
    pilot.paint = pilot.paint.map((part, i) =>
      part.map((c, j) => {
        const out = c.clone();
        if (i === P.head) return out;
        if (i === P.torso) return out.setHex(vest);
        if (i === P.helmet) return out.setHex(helmet);
        if (i === P.pelvis || i === P.legUL || i === P.legUR) return out.setHex(pants);
        if (i === P.legLL || i === P.legLR) return j === 0 ? out : out.setHex(pants);
        if (i === P.armLL || i === P.armLR) return j === 0 ? out : out.setHex(shirt);
        return out.setHex(shirt);
      }),
    );
    if (spec.size !== 1) pilot.figure = { ...pilot.figure, build: pilot.figure.build.clone().multiplyScalar(spec.size) };
    pilot.pos.copy(at);
    pilot.heading = Math.atan2(me.x - at.x, -(me.z - at.z));
    const rifle = bakedRifle(RIFLE.loadout).group;
    this.hooks.scene.add(rifle);
    const hitbox = this.pool.pop() ?? new HitBox(this.hooks.world);
    hitbox.shape(spec.size, spec.size, spec.size);
    hitbox.setEnabled(true);
    this.hooks.strike.addTarget(hitbox.handle);
    this.hooks.strike.addTarget(hitbox.headHandle);
    this.hooks.strike.figures.add(pilot);
    const bot: Bot = {
      kind, pilot, rifle, hitbox, hp: spec.health, state: 'patrol', path: [], step: 0, running: false,
      last: me.clone(), unseen: 99, seen: 0, nextShot: 0, burst: 0, mag: RIFLE.magazine, reload: 0,
      t: 0, think: 0, low: false, coverNode: -1, stride: 0, cleared: false, side: Math.random() < 0.5 ? -1 : 1,
    };
    this.bots.push(bot);
    // They come in knowing roughly where you are (the fight is on): heading your way.
    tmp.copy(me).add(tmp2.set((Math.random() - 0.5) * 12, 0, (Math.random() - 0.5) * 8));
    bot.last.copy(tmp);
    // ...and move in quickly: rushers and half the rest at a run.
    this.setState(bot, 'investigate');
    bot.running = kind === 'rusher' || Math.random() < 0.5;
    return true;
  }

  private remove(b: Bot): void {
    this.hooks.strike.figures.delete(b.pilot);
    this.hooks.scene.remove(b.rifle);
    this.hooks.strike.removeTarget(b.hitbox.handle);
    this.hooks.strike.removeTarget(b.hitbox.headHandle);
    b.hitbox.setEnabled(false);
    b.hitbox.away();
    this.pool.push(b.hitbox);
  }

  private finish(won: boolean): void {
    this.over = 0;
    this.won = won;
    this.hooks.say(won ? 'WAREHOUSE CLEARED' : 'YOU WERE KILLED', 3);
    const r: SoloResults = {
      won,
      difficulty: DIFFICULTY[this.difficulty].label,
      waves: this.wave,
      kills: this.stats.kills,
      shots: this.stats.shots,
      hits: this.stats.hits,
      headshots: this.stats.headshots,
      seconds: this.time,
    };
    setTimeout(() => {
      if (!this.active) return;
      this.hooks.results(r);
    }, won ? 1800 : 2600);
  }

  /** Called when the results are dismissed. */
  leave(): void {
    this.stop();
    this.hooks.finished();
  }

  get finishedRun(): boolean {
    return this.over >= 0;
  }

  get status(): string {
    if (!this.active) return 'Off';
    if (this.over >= 0) return this.won ? 'Cleared' : 'Failed';
    return `Wave ${Math.min(this.wave + 1, WAVES.length)} of ${WAVES.length}  ·  ${this.bots.length + this.queue.length} left  ·  ${DIFFICULTY[this.difficulty].label}`;
  }

  /** HUD line: wave and soldiers left (or the break countdown). */
  get hud(): string {
    if (!this.active || this.over >= 0) return '';
    if (this.rest >= 0) return this.wave === 0 ? `WAVE 1 IN ${Math.ceil(this.rest)}` : `NEXT WAVE IN ${Math.ceil(this.rest)}`;
    return `WAVE ${this.wave + 1}/${WAVES.length}  ·  ${this.bots.length + this.queue.length} HOSTILES  ·  ${this.stats.kills} KILLS`;
  }

  // ---------------------------------------------------------------- pickups

  private dropPickups(): void {
    const nav = this.nav!;
    const me = this.hooks.player().pos;
    // An ammo box and a med kit, each 6–14 m from you on the floor, in different directions.
    const spots = nav.nodes
      .map((n, i) => ({ i, d: n.at.distanceTo(me) }))
      .filter((o) => !nav.nodes[o.i]!.upper && o.d > 6 && o.d < 14 && nav.nodes[o.i]!.cover.length > 0);
    spots.sort(() => Math.random() - 0.5);
    const a = spots[0];
    const b = spots.find((o) => a && nav.nodes[o.i]!.at.distanceTo(nav.nodes[a.i]!.at) > 6);
    if (a) this.addPickup('ammo', nav.nodes[a.i]!.at);
    if (b) this.addPickup('med', nav.nodes[b.i]!.at);
  }

  private addPickup(kind: 'ammo' | 'med', at: Vector3): void {
    const g = new Group();
    const body = new Mesh(new BoxGeometry(0.62, 0.32, 0.4), new MeshLambertMaterial({ color: kind === 'ammo' ? 0x4a5a32 : 0xe8e8e4 }));
    body.position.y = 0.16;
    g.add(body);
    const mark = new Mesh(
      kind === 'ammo' ? new BoxGeometry(0.5, 0.02, 0.1) : new BoxGeometry(0.3, 0.02, 0.1),
      new MeshBasicMaterial({ color: kind === 'ammo' ? 0xe0c040 : 0xd02020 }),
    );
    mark.position.y = 0.33;
    g.add(mark);
    if (kind === 'med') {
      const bar = mark.clone();
      bar.rotation.y = Math.PI / 2;
      g.add(bar);
    }
    const halo = new Mesh(new BoxGeometry(0.9, 0.02, 0.7), new MeshBasicMaterial({ color: kind === 'ammo' ? 0xe0c040 : 0x40e070, transparent: true, opacity: 0.35, depthWrite: false }));
    halo.position.y = 0.01;
    g.add(halo);
    g.position.copy(at);
    this.hooks.scene.add(g);
    this.pickups.push({ mesh: g, kind, at: at.clone() });
  }

  private pickupsTick(me: Vector3): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i]!;
      p.mesh.rotation.y += 0.02;
      if (Math.hypot(p.at.x - me.x, p.at.z - me.z) < 1.1 && Math.abs(p.at.y - me.y) < 1.2) {
        if (p.kind === 'ammo') {
          this.hooks.addReserve(SOLO.ammoBox, SOLO.reserveCap);
          this.hooks.flash(`+${SOLO.ammoBox} ROUNDS`, 1.5);
        } else {
          this.hooks.heal(SOLO.medKit);
          this.hooks.flash('HEALTH RESTORED', 1.5);
        }
        this.hooks.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
      }
    }
  }

  private clearPickups(): void {
    for (const p of this.pickups) this.hooks.scene.remove(p.mesh);
    this.pickups.length = 0;
  }

  // ---------------------------------------------------------------- senses

  /** Can this soldier see you? (In front of it, in range, nothing solid in between.) */
  private canSee(b: Bot, me: { pos: Vector3; crouched: boolean; prone: boolean }): boolean {
    const p = b.pilot.pos;
    const d = p.distanceTo(me.pos);
    if (d > 42) return false;
    const fx = Math.sin(b.pilot.heading);
    const fz = -Math.cos(b.pilot.heading);
    const dx = me.pos.x - p.x;
    const dz = me.pos.z - p.z;
    const ahead = (dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1);
    // Wide view while fighting; narrower (and needs you closer) when it doesn't know you're there.
    const alert = b.state !== 'patrol';
    if (ahead < (alert ? -0.2 : 0.35) && d > 3) return false;
    eye.copy(p).setY(p.y + (b.low ? 1.05 : 1.6));
    const nav = this.nav!;
    aim.copy(me.pos).setY(me.pos.y + (me.prone ? 0.42 : me.crouched ? 1.0 : 1.45));
    if (nav.clearLine(eye, aim)) return true;
    aim.y = me.pos.y + (me.prone ? 0.25 : me.crouched ? 0.6 : 0.9);
    return nav.clearLine(eye, aim);
  }

  private sense(b: Bot, me: { pos: Vector3; crouched: boolean; prone: boolean; alive: boolean; sprinting: boolean }, dt: number): void {
    const sees = me.alive && this.canSee(b, me);
    if (sees) {
      if (b.unseen > 0.5) {
        // Just found you: the reaction delay before the first round.
        b.nextShot = Math.max(b.nextShot, DIFFICULTY[this.difficulty].reaction * (0.8 + Math.random() * 0.4));
        b.seen = 0;
      }
      b.unseen = 0;
      b.seen += dt;
      b.last.copy(me.pos);
    } else {
      b.unseen += dt;
      if (b.unseen > 0.4) b.seen = 0;
    }
    // Hearing: your shots carry far; running feet only close by.
    if (!sees && b.state !== 'engage' && b.state !== 'flank') {
      const heardShot = this.noise && this.noise.distanceTo(b.pilot.pos) < SOLO.hearShot;
      const heardRun = me.sprinting && me.pos.distanceTo(b.pilot.pos) < SOLO.hearRun;
      if (heardShot || heardRun) {
        b.last.copy(heardShot ? this.noise! : me.pos);
        if (b.state === 'patrol' || b.state === 'search' || (b.state === 'investigate' && b.t > 2)) this.setState(b, 'investigate');
      }
    }
  }

  // ---------------------------------------------------------------- decisions

  private setState(b: Bot, s: State): void {
    b.state = s;
    b.t = 0;
    b.think = 0;
    const nav = this.nav!;
    switch (s) {
      case 'patrol': {
        // Hunting: a spot somewhere around where you are (they know you're in here), never right on you.
        const from = nav.nodeAt(b.pilot.pos);
        const me = this.hooks.player().pos;
        const options = nav.nodes.map((_, i) => i).filter((i) => {
          const d = nav.nodes[i]!.at.distanceTo(me);
          return d > 4 && d < 12 && nav.nodes[i]!.at.distanceTo(b.pilot.pos) > 4;
        });
        this.go(b, from, options[Math.floor(Math.random() * options.length)] ?? from, false);
        b.low = false;
        break;
      }
      case 'investigate':
        this.go(b, nav.nodeAt(b.pilot.pos), nav.nodeAt(b.last), b.kind === 'rusher');
        b.low = false;
        break;
      case 'search': {
        // Last known spot, then poke around near it.
        this.go(b, nav.nodeAt(b.pilot.pos), nav.nodeAt(b.last), false);
        b.low = false;
        break;
      }
      case 'engage':
        b.path = [];
        break;
      default:
        break;
    }
  }

  private go(b: Bot, from: number, to: number, run: boolean): void {
    const path = this.nav!.route(from, to);
    b.path = path;
    b.step = path.length > 1 ? 1 : 0;
    b.running = run;
  }

  private decide(b: Bot, me: Vector3, dt: number): void {
    b.t += dt;
    b.think -= dt;
    const spec = ENEMIES[b.kind];
    const dist = b.pilot.pos.distanceTo(me);
    const sees = b.unseen === 0;
    const diff = DIFFICULTY[this.difficulty];
    switch (b.state) {
      case 'patrol':
        if (sees) this.setState(b, 'engage');
        else if (!b.path.length || b.step >= b.path.length) {
          if (b.t > 1.5) this.setState(b, 'patrol');
        }
        break;
      case 'investigate':
        if (sees) this.setState(b, 'engage');
        else if (b.step >= b.path.length) this.setState(b, 'search');
        break;
      case 'search':
        if (sees) this.setState(b, 'engage');
        else if (b.step >= b.path.length && b.think <= 0) {
          // Look around: turn, then try a nearby spot.
          b.think = 1.5 + Math.random();
          const nav = this.nav!;
          const near = nav.nodes.map((_, i) => i).filter((i) => nav.nodes[i]!.at.distanceTo(b.last) < 7);
          this.go(b, nav.nodeAt(b.pilot.pos), near[Math.floor(Math.random() * near.length)] ?? nav.nodeAt(b.pilot.pos), false);
          b.pilot.heading += (Math.random() - 0.5) * 2;
        }
        if (b.t > diff.search) this.setState(b, 'patrol');
        break;
      case 'engage': {
        if (!sees) {
          // Lost you: a short hold, then go and look.
          if (b.unseen > 1.2) this.setState(b, b.kind === 'rusher' ? 'investigate' : 'search');
          break;
        }
        // Out of rounds, or exposed too long without cover: get behind something.
        if (b.reload > 0 || b.mag <= 0) {
          this.toCover(b, me);
          break;
        }
        if (b.kind === 'rusher' && dist > spec.range[1]) {
          // Push in.
          if (b.think <= 0) {
            b.think = 1.2;
            this.closeIn(b, me);
          }
          break;
        }
        // Too close for a rifleman or heavy: back off to cover; otherwise hold and shoot, and every few seconds reposition.
        if (b.t > 3 + Math.random() * 3 && b.kind !== 'heavy') {
          this.toCover(b, me);
          break;
        }
        // (Not before he's stood and fired: turning a corner into you, he shoots first.)
        if (dist < spec.range[0] && b.kind !== 'rusher' && b.think <= 0 && b.t > diff.reaction + 1.6) {
          b.think = 2;
          this.toCover(b, me);
        }
        break;
      }
      case 'cover': {
        const arrived = b.step >= b.path.length;
        // Running for cover right past you: turn and fight.
        if (!arrived && b.t > 1 && b.seen > 0.35 && dist < 7 && b.reload <= 0 && b.mag > 0) this.setState(b, 'engage');
        if (!arrived) break;
        // In cover: down while reloading, then up (or out) to shoot.
        if (b.reload > 0) {
          b.low = true;
          break;
        }
        if (b.t > 0.6 && b.think <= 0) {
          b.low = !b.low;
          b.think = b.low ? 0.7 + Math.random() * 1.0 : 1.4 + Math.random() * 1.8;
          if (!b.low && !sees) {
            // Standing doesn't show you: step out to the side to peek.
            const peek = this.peekSpot(b, me);
            if (peek >= 0) this.go(b, this.nav!.nodeAt(b.pilot.pos), peek, false);
          }
        }
        if (b.t > 9 || (b.unseen > 5 && b.t > 4)) this.setState(b, sees ? 'engage' : 'search');
        break;
      }
      case 'flank':
        if (b.step >= b.path.length) this.setState(b, sees ? 'engage' : 'search');
        else if (sees && b.t > 1.2 && dist < 16) this.setState(b, 'engage');
        break;
      case 'retreat':
        if (b.step >= b.path.length) {
          b.low = true;
          if (b.t > 5) {
            this.setState(b, 'cover');
            b.coverNode = this.nav!.nodeAt(b.pilot.pos);
          }
        }
        break;
    }
  }

  /** Cover against you: a node with something solid between it and you, at a decent range. */
  private toCover(b: Bot, me: Vector3): void {
    const nav = this.nav!;
    const from = nav.nodeAt(b.pilot.pos);
    const spec = ENEMIES[b.kind];
    let best = -1;
    let bestScore = Infinity;
    const myEye = tmp.copy(me).setY(me.y + 1.5);
    for (let i = 0; i < nav.nodes.length; i++) {
      const n = nav.nodes[i]!;
      if (!n.cover.length) continue;
      const run = n.at.distanceTo(b.pilot.pos);
      if (run > 14) continue;
      const range = n.at.distanceTo(me);
      if (range < 5) continue;
      if (this.bots.some((o) => o !== b && o.coverNode === i)) continue;
      // Hidden when crouched there.
      if (nav.clearLine(myEye, tmp2.copy(n.at).setY(n.at.y + 1.0))) continue;
      const want = (spec.range[0] + spec.range[1]) / 2;
      const score = run * 0.9 + Math.abs(range - want) * 0.5 + (n.low ? -2 : 0) + Math.random() * 2;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) {
      this.setState(b, 'engage');
      return;
    }
    b.state = 'cover';
    b.t = 0;
    b.think = 0;
    b.coverNode = best;
    b.low = false;
    this.go(b, from, best, true);
  }

  /** A spot beside its cover from which you can be seen. */
  private peekSpot(b: Bot, me: Vector3): number {
    const nav = this.nav!;
    const here = nav.nodeAt(b.pilot.pos);
    if (here < 0) return -1;
    const myEye = tmp.copy(me).setY(me.y + 1.4);
    for (const l of nav.nodes[here]!.links) {
      const n = nav.nodes[l.to]!;
      if (l.stair) continue;
      if (nav.clearLine(tmp2.copy(n.at).setY(n.at.y + 1.6), myEye)) return l.to;
    }
    return -1;
  }

  /** Flank: a spot with a view of you from off to the side of where the others are. */
  private toFlank(b: Bot, me: Vector3): void {
    const nav = this.nav!;
    const others = this.bots.filter((o) => o !== b && o.unseen === 0);
    const cx = others.reduce((s, o) => s + o.pilot.pos.x, 0) / Math.max(1, others.length);
    const cz = others.reduce((s, o) => s + o.pilot.pos.z, 0) / Math.max(1, others.length);
    const ax = Math.atan2(cx - me.x, cz - me.z);
    let best = -1;
    let bestScore = Infinity;
    const myEye = tmp.copy(me).setY(me.y + 1.4);
    for (let i = 0; i < nav.nodes.length; i++) {
      const n = nav.nodes[i]!;
      const d = n.at.distanceTo(me);
      if (d < 6 || d > 16) continue;
      const a = Math.atan2(n.at.x - me.x, n.at.z - me.z);
      let off = Math.abs(Math.atan2(Math.sin(a - ax), Math.cos(a - ax)));
      if (off < 1.0) continue;
      off = Math.min(off, 2.2);
      if (!nav.clearLine(tmp2.copy(n.at).setY(n.at.y + 1.5), myEye)) continue;
      const score = n.at.distanceTo(b.pilot.pos) * 0.6 - off * 4 + Math.random() * 3;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) return;
    const path = nav.route(nav.nodeAt(b.pilot.pos), best);
    if (path.length < 2 || path.length > 40) return;
    b.state = 'flank';
    b.t = 0;
    b.path = path;
    b.step = 1;
    b.running = true;
    b.low = false;
  }

  /** Rusher: run to a spot close to you. */
  private closeIn(b: Bot, me: Vector3): void {
    const nav = this.nav!;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < nav.nodes.length; i++) {
      const n = nav.nodes[i]!;
      const d = n.at.distanceTo(me);
      if (d < 3 || d > 8) continue;
      const run = n.at.distanceTo(b.pilot.pos);
      if (run + Math.random() * 3 < bestD) {
        bestD = run;
        best = i;
      }
    }
    if (best >= 0) this.go(b, nav.nodeAt(b.pilot.pos), best, true);
  }

  private toRetreat(b: Bot): void {
    const nav = this.nav!;
    const me = this.hooks.player().pos;
    const myEye = tmp.copy(me).setY(me.y + 1.5);
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < nav.nodes.length; i++) {
      const n = nav.nodes[i]!;
      const run = n.at.distanceTo(b.pilot.pos);
      if (run > 16 || n.at.distanceTo(me) < 12) continue;
      if (nav.clearLine(myEye, tmp2.copy(n.at).setY(n.at.y + 1.0))) continue;
      const score = run - n.at.distanceTo(me) * 0.8;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    b.state = 'retreat';
    b.t = 0;
    b.coverNode = best;
    if (best >= 0) this.go(b, nav.nodeAt(b.pilot.pos), best, true);
  }

  // ---------------------------------------------------------------- moving

  private move(b: Bot, dt: number): void {
    const nav = this.nav!;
    const p = b.pilot.pos;
    const spec = ENEMIES[b.kind];
    let speed = 0;
    // Stop and shoot while engaging (a rusher shoots on the move).
    const holding = b.state === 'engage' && b.kind !== 'rusher';
    if (!holding && b.step < b.path.length) {
      const prev = nav.nodes[b.path[b.step - 1] ?? b.path[b.step]!]!;
      const next = nav.nodes[b.path[b.step]!]!;
      const stair = prev.upper !== next.upper;
      const run = b.running && b.reload === 0;
      speed = (run ? spec.run : spec.walk) * (stair ? 0.75 : 1);
      tmp.copy(next.at).sub(p).setY(0);
      const d = tmp.length();
      const stepLen = speed * dt;
      if (d <= stepLen || d < 0.05) {
        p.x = next.at.x;
        p.z = next.at.z;
        p.y = next.at.y;
        b.step++;
      } else {
        tmp.divideScalar(d);
        p.x += tmp.x * stepLen;
        p.z += tmp.z * stepLen;
        if (stair) {
          // Height follows the flight: how far along from prev to next.
          const total = Math.hypot(next.at.x - prev.at.x, next.at.z - prev.at.z) || 1;
          const done = 1 - Math.hypot(next.at.x - p.x, next.at.z - p.z) / total;
          p.y = prev.at.y + (next.at.y - prev.at.y) * Math.min(1, Math.max(0, done));
        } else p.y = next.at.y;
        // Face where it's going unless it has you in sight.
        if (b.unseen > 0.3) b.pilot.heading = turnTo(b.pilot.heading, Math.atan2(tmp.x, -tmp.z), dt * 6);
      }
      b.stride += stepLen;
      if (b.stride > (run ? 1.05 : 0.8)) {
        b.stride = 0;
        const me = this.hooks.player().pos;
        const d2 = me.distanceTo(p);
        if (d2 < 24) this.hooks.footstep(p.y - nav.floorY > UPPER_Y * 0.5, d2, run ? 0.8 : 0.5);
      }
    }
    // Face you while it has you (or while it's looking your way in cover).
    if (b.unseen < 1 || b.state === 'cover') {
      const me = b.unseen < 1 ? this.hooks.player().pos : b.last;
      b.pilot.heading = turnTo(b.pilot.heading, Math.atan2(me.x - p.x, -(me.z - p.z)), dt * 7);
    }
    this.animate(b, dt, speed);
  }

  private animate(b: Bot, dt: number, speed: number): void {
    const pl = b.pilot;
    pl.gait = speed > 3.5 ? 2 : speed > 0.2 ? 1 : 0;
    pl.crouched = b.low && speed < 0.2;
    pl.aiming = (b.unseen < 1.5 || b.state === 'engage') && pl.gait !== 2 && !pl.crouched;
    if (pl.aiming) {
      const me = this.hooks.player().pos;
      const dx = me.x - pl.pos.x;
      const dz = me.z - pl.pos.z;
      pl.aimPitch = Math.atan2(me.y + 1.2 - (pl.pos.y + 1.45), Math.hypot(dx, dz) || 1);
    }
    pl.advance(dt, speed);
    pl.solve();
    pl.placeRifle(b.rifle);
    pl.stance(low, turn);
    b.hitbox.place(low, turn, pl.frames[P.head]!);
  }

  // ---------------------------------------------------------------- shooting

  private shootAt(b: Bot, me: { pos: Vector3; crouched: boolean; prone: boolean; alive: boolean }, dt: number): void {
    const spec = ENEMIES[b.kind];
    if (b.reload > 0) {
      b.reload -= dt;
      if (b.reload <= 0) b.mag = RIFLE.magazine;
      return;
    }
    b.nextShot -= dt;
    if (!me.alive || b.unseen > 0 || !b.cleared || b.pilot.crouched || b.nextShot > 0) return;
    if (b.mag <= 0) {
      b.reload = b.kind === 'heavy' ? 3.2 : 2.4;
      return;
    }
    if (b.burst <= 0) b.burst = spec.burst[0] + Math.floor(Math.random() * (spec.burst[1] - spec.burst[0] + 1));
    // Fire one round.
    b.burst--;
    b.mag--;
    b.nextShot = b.burst > 0 ? spec.rate : 0.45 + Math.random() * 0.7;
    const diff = DIFFICULTY[this.difficulty];
    // First rounds after finding you go wide; it settles in over about a second and a half.
    const settle = Math.min(1, b.seen / 1.6);
    let err = diff.error * spec.aim * (1 + (diff.firstShots - 1) * (1 - settle));
    if (b.pilot.gait > 0) err *= 1.6;
    if (me.crouched) err *= me.prone ? 1.25 : 0.85;
    const muzzle = b.pilot.chest(eye).add(tmp.set(Math.sin(b.pilot.heading) * 0.55, 0.12, -Math.cos(b.pilot.heading) * 0.55));
    // Aim at the chest, scattered by the error.
    aim.copy(me.pos).setY(me.pos.y + (me.prone ? 0.28 : me.crouched ? 0.85 : 1.25));
    const d = aim.distanceTo(muzzle);
    aim.x += gauss() * err * d;
    aim.y += gauss() * err * d * 0.8;
    aim.z += gauss() * err * d;
    const dir = tmp2.copy(aim).sub(muzzle).normalize();
    // Where it ends: the first solid thing, or 60 m.
    const wall = this.hooks.collision.rayStatic(muzzle, dir, 60, true);
    const end = muzzle.clone().addScaledVector(dir, wall ?? 60);
    // Did it pass through you? Distance from the line to your body (a 0.28 m capsule) and head.
    const hit = this.hitsPlayer(muzzle, dir, wall ?? 60, me);
    if (hit) end.copy(muzzle).addScaledVector(dir, hit.dist);
    this.hooks.shotFx(muzzle, end);
    this.hooks.shotSound(d, b.kind === 'heavy' ? 1.3 : 1);
    if (hit) this.hooks.hurtPlayer(rifleDamage(hit.head, hit.dist), b.pilot.pos.clone(), hit.head);
    else if (wall !== null) this.hooks.impact(end, tmp.copy(dir).negate());
  }

  private hitsPlayer(from: Vector3, dir: Vector3, max: number, me: { pos: Vector3; crouched: boolean; prone: boolean }): { dist: number; head: boolean } | null {
    const headY = me.pos.y + (me.prone ? 0.42 : me.crouched ? 1.15 : 1.62);
    const head = tmp.copy(me.pos).setY(headY);
    const th = head.clone().sub(from).dot(dir);
    if (th > 0 && th < max) {
      const closest = from.clone().addScaledVector(dir, th);
      if (closest.distanceTo(head) < 0.15) return { dist: th, head: true };
    }
    // Body: a vertical line from the feet to the shoulders.
    const top = headY - 0.22;
    for (let k = 0; k <= 6; k++) {
      const y = me.pos.y + 0.1 + ((top - me.pos.y - 0.1) * k) / 6;
      const c = tmp.copy(me.pos).setY(y);
      const t = c.clone().sub(from).dot(dir);
      if (t <= 0 || t >= max) continue;
      const q = from.clone().addScaledVector(dir, t);
      if (q.distanceTo(c) < 0.27) return { dist: t, head: false };
    }
    return null;
  }
}

function turnTo(from: number, to: number, max: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-max, Math.min(max, d));
}

/** A normally distributed random number (mean 0, spread 1), clipped at 2.5. */
function gauss(): number {
  const g = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  return Math.max(-2.5, Math.min(2.5, g));
}
