import { bladeReaches } from '../strike/strikeWorld';
import { bossReady, loadBossModel } from './bossBody';
import { PARTS } from '../strike/humanoid';
import { packShot, unpackShot, type Shot } from '../strike/ragdoll';
import { BoxGeometry, Color as Colour, InstancedMesh, MeshBasicMaterial, Vector3, type Color, Matrix4, type Scene } from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Message } from '../net/room';
import { HitBox } from '../strike/hitbox';
import { CLOSE_UP, PartRenderer } from '../strike/partRenderer';
import type { Figure } from '../strike/figure';
import { pavedHeight } from '../world/roads';
import { terrainHeight } from '../world/terrain';
import type { Person } from '../strike/person';
import { BARRICADES, ECONOMY, OBJECTIVE, POWERUPS, ZOMBIES, type PerkId, type PowerKind } from './config';
import { Victory } from './victory';
import { Rising } from './rising';
import { PowerUps } from './powerups';
import { Objective } from './objective';
import { ResultsScreen, type RunResults } from './results';
import { Barricades } from './barricades';
import { NState, Outbreak } from './infection';
import { DISTRICTS } from './districts';
import { ZOMBIE_TYPES, SHAMBLER, SPRINTER, pickType, type ZombieType } from './types';
import { Hazards } from './hazards';
import { Zombie, ZState } from './zombie';

/** One player as the horde sees them. */
const glowTint = new Colour();
export interface ZPlayer {
  player: number;
  at: Vector3;
  /** On foot (zombies bite people on foot; they still chase cars). */
  onFoot: boolean;
}

export interface HordeHooks {
  scene: Scene;
  /** Where the results screen goes. */
  ui: HTMLElement;
  world: RAPIER.World;
  /** Distance to the first wall or floor along a ray, or null. */
  rayStatic(from: Vector3, dir: Vector3, max: number): number | null;
  /** Height of the floor under a point (roofs and upper floors included). */
  floorBelow(at: Vector3): number;
  isHost(): boolean;
  inRoom(): boolean;
  me(): number;
  /** Everyone in the game now, this player included. */
  players(): ZPlayer[];
  send(msg: Message): void;
  /** A zombie bit this player. */
  bitten(damage: number, from: Vector3, kind?: 'bite' | 'acid' | 'burst'): void;
  /** A Bloater bursting (or another big splash of gore) at `at`. */
  burst(at: Vector3): void;
  /** A body falls (ragdoll, with blood). */
  bodyDown(frames: Matrix4[], paint: Color[][], figure: Figure, from: Vector3, speed: number, head: boolean, shot?: Shot): void;
  blood(at: Vector3, dir: Vector3, amount: number): void;
  flash(text: string, seconds?: number): void;
  beep(kind: 'arm' | 'disarm' | 'gate' | 'lap' | 'error'): void;
  /** A zombie-mode cue (round start, a special, someone turning, a teammate down, a power-up, boards breaking). */
  cue(kind: Cue): void;
  /** A zombie's voice at `at` (the listener's distance decides how loud). */
  voice(kind: Voice, at: Vector3): void;
  /** Zombie footstep, gore (a kill) and an electric zap (Cleanse). */
  step(kind: Step, at: Vector3): void;
  gore(at: Vector3, big: boolean): void;
  zap(at: Vector3): void;
  /** The cure canister bursting in the victory cutscene. */
  cureBurst(): void;
  /** A run was won (unlocks the mad scientist). */
  wonRun(): void;
  /** The strike world's people (the same list, in the same order, on every machine). */
  people(): readonly Person[];
  /** Someone near a player is calling for help. */
  help(at: Vector3): void;
  /** You bought something (ammo or a perk): apply it. */
  got(kind: 'ammo' | PerkId): void;
  /** The host says you bled out. */
  bledOut(): void;
  /** A teammate revived you. */
  revived(): void;
  /** Ended (by the host, or the menu): back to normal play. */
  finished(): void;
}

type Phase = 'off' | 'break' | 'wave';
export type Cue = 'round' | 'special' | 'turn' | 'down' | 'powerup' | 'board';
export type Voice = 'groan' | 'rasp' | 'growl' | 'hiss' | 'howl' | 'gurgle' | 'roar' | 'snarl' | 'death' | 'breath';
export type Step = 'drag' | 'pad' | 'thud' | 'scrape';
const GAIT_STEP: Record<ZombieType['gait'], Step> = { shamble: 'drag', sprint: 'pad', brute: 'thud', crawl: 'scrape', bloat: 'drag', spit: 'drag', scream: 'drag' };
const CUES = new Set<string>(['round', 'special', 'turn', 'down', 'powerup', 'board']);
/** What each gait sounds like (a type can name its own voice in types.ts). */
const GAIT_VOICE: Record<ZombieType['gait'], Voice> = { shamble: 'groan', sprint: 'rasp', brute: 'growl', crawl: 'hiss', bloat: 'gurgle', spit: 'groan', scream: 'howl' };

const tmp = new Vector3();
const dir = new Vector3();
const head = new Vector3();
const DOWN = new Vector3(0, -1, 0);

/**
 * Zombie mode, phase 1: rounds of Shamblers that come for the players.
 *
 * The host decides everything: the round, where and when zombies appear, who
 * they chase, every bite, and every zombie's health. It sends a snapshot of
 * the horde ten times a second (each zombie's id, seed, type, position,
 * heading and health, about 20 bytes each). Guests build each zombie from its
 * seed, so it looks the same everywhere, and ease it towards the snapshots.
 * Guests report what they hit; the host caps the damage and rate before it
 * counts, and only the host's word kills a zombie or scores a point.
 * A player joining mid-run gets the whole state from the next snapshot.
 */
export class Horde {
  phase: Phase = 'off';
  round = 0;
  /** Seconds left in the break. */
  breakLeft = 0;
  /** Zombies still to come this round (not yet spawned), and alive now. */
  private toSpawn = 0;
  private spawnIn = 0;
  /** Where the outbreak started this run (index into DISTRICTS). */
  district = 0;
  /** Points per player. */
  readonly points = new Map<number, number>();
  readonly zombies = new Map<number, Zombie>();
  private nextId = 1;
  private sendIn = 0;
  private readonly pool: HitBox[] = [];
  private readonly renderer = new PartRenderer(7000, 7000, 0, 40);
  /** The fungus and eyes, unlit so they glow at night (one draw call). */
  private readonly glowMesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ toneMapped: false }), 4000);
  private glowN = 0;
  private bossWarm = false;
  private readonly glowPush = (m: Matrix4, c: Color): void => {
    if (this.glowN >= 4000) return;
    this.glowMesh.setMatrixAt(this.glowN, m);
    this.glowMesh.setColorAt(this.glowN, glowTint.copy(c).multiplyScalar(1.15));
    this.glowN++;
  };
  /** Host: hits counted per player in the last second (rate limit). */
  private readonly hitBudget = new Map<number, number>();
  /** Guest: the round as last announced, to call out a new one. */
  private shownRound = 0;

  /** The townspeople's infection (see infection.ts). */
  readonly outbreak: Outbreak;
  /** Boards over the safe houses' doors and windows. */
  readonly bars: Barricades;
  private repairIn = 0;
  /** Host: downed players and the seconds each has left. Guests: who's down (from the host). */
  readonly downed = new Map<number, number>();
  private readonly perksOwned = new Map<number, Set<string>>();
  /** Shown on screen: how far through a revive the local player is (0–1), or −1. */
  reviving = -1;
  private overIn = -1;
  /** Spitters' acid. */
  private readonly hazards: Hazards;
  private puddleTick = 0;
  /** Debug: the type F7 spawns. */
  debugType = 0;
  private readonly paidRepairs = new Map<number, number>();
  private readonly lastRepair = new Map<number, number>();
  private infIn = 0;
  /** The way to end it: clues, cure parts, the lab, Patient Zero (see objective.ts). */
  readonly objective: Objective;
  private readonly results: ResultsScreen;
  /** Host: kills per player and seconds into the run. */
  private readonly kills = new Map<number, number>();
  private runTime = 0;
  /** Host: zombies sent at a place by the objective (the lab), outside the round's count. */
  private extraN = 0;
  private extraIn = 0;
  private readonly extraNear = new Vector3();
  /** Power-ups on the ground, and how long each team effect has left (s). */
  /** The cutscene when Patient Zero dies. */
  readonly victory: Victory;
  /** The cutscene when Patient Zero climbs out of the ground. */
  readonly rising: Rising;
  private risingId = -1;
  private roared = false;
  private victoryCounts: ReturnType<Outbreak['counts']> | null = null;
  readonly powerups: PowerUps;
  private doubleFor = 0;
  private ironFor = 0;

  constructor(private readonly hooks: HordeHooks) {
    this.bars = new Barricades(hooks.scene);
    this.hazards = new Hazards(hooks.scene, (at) => hooks.floorBelow(at));
    this.bars.onBreak = (o) => {
      const me = hooks.players().find((q) => q.player === hooks.me());
      if (me && me.at.distanceTo(o.at) < BARRICADES.warnDist) {
        hooks.flash(o.door ? 'THE DOOR IS DOWN!' : 'BARRICADE BROKEN!', 2);
        hooks.cue('board');
      }
    };
    this.outbreak = new Outbreak({
      people: () => hooks.people(),
      authority: () => !hooks.inRoom() || hooks.isHost(),
      players: () => hooks.players(),
      turn: (i) => this.turnPerson(i),
      zombies: () => this.zombies.values(),
      help: (at) => hooks.help(at),
      turnedNearby: () => {
        hooks.flash('SOMEONE HAS TURNED!', 2.5);
        hooks.cue('turn');
      },
    });
    this.glowMesh.frustumCulled = false;
    this.glowMesh.setColorAt(0, new Colour());
    this.glowMesh.count = 0;
    hooks.scene.add(this.renderer.mesh, this.renderer.farMesh, ...this.renderer.shapeMeshes, this.renderer.bodies, this.glowMesh);
    this.renderer.mesh.visible = this.renderer.farMesh.visible = this.glowMesh.visible = false;
    this.results = new ResultsScreen(hooks.ui);
    // Closing the results early ends the run there and then (solo or host; a guest just closes them).
    this.results.onClose = () => {
      if (this.overIn >= 0 && (!this.hooks.inRoom() || this.hooks.isHost())) {
        this.overIn = -1;
        this.end(true);
      }
    };
    this.powerups = new PowerUps(hooks.scene);
    this.victory = new Victory(hooks.scene, () => this.victoryBurst());
    this.rising = new Rising(hooks.scene);
    this.objective = new Objective({
      scene: hooks.scene,
      players: () => hooks.players(),
      floorBelow: (at) => hooks.floorBelow(at),
      authority: () => !hooks.inRoom() || hooks.isHost(),
      inRoom: () => hooks.inRoom(),
      send: (m) => hooks.send(m),
      flash: (t, sec) => hooks.flash(t, sec),
      beep: (k) => hooks.beep(k),
      spawnAt: (type, at) => {
        const z = this.spawnAt(type, at);
        if (z && type.boss) this.startRising(z);
        return z;
      },
      extra: (n, near) => {
        this.extraN += n;
        this.extraNear.copy(near);
      },
      reward: (n) => {
        for (const p of hooks.players()) this.addPoints(p.player, n);
      },
      source: () => this.district,
      win: () => this.win(),
      victory: (at) => this.startVictory(at),
    });
  }

  get active(): boolean {
    return this.phase !== 'off';
  }

  // ---- Starting and stopping -------------------------------------------

  /** Host or solo: start a run from round 1 in a random district. */
  start(): void {
    this.clear();
    this.district = Math.floor(Math.random() * DISTRICTS.length);
    this.round = 0;
    this.points.clear();
    for (const p of this.hooks.players()) this.points.set(p.player, 0);
    this.phase = 'break';
    this.breakLeft = ZOMBIES.firstBreak;
    this.outbreak.start(this.district);
    this.bars.reset();
    this.bars.show(true);
    this.downed.clear();
    this.perksOwned.clear();
    this.overIn = -1;
    this.kills.clear();
    this.runTime = 0;
    this.extraN = 0;
    this.objective.start();
    this.results.hide();
    this.showRenderer(true);
    this.hooks.flash(`OUTBREAK IN ${DISTRICTS[this.district]!.name.toUpperCase()}`, 4);
    this.broadcast();
  }

  /** Stop the run here (and, from the host, for everyone). */
  end(tell = true): void {
    if (!this.active) return;
    if (tell && this.hooks.inRoom() && this.hooks.isHost()) this.hooks.send({ t: 'zb-end' });
    this.clear();
    this.victory.stop();
    this.rising.stop();
    this.risingId = -1;
    this.outbreak.reset();
    this.objective.reset();
    // The results stay up a few seconds more after the run, unless you close them first.
    this.results.closable(2);
    this.bars.show(false);
    this.phase = 'off';
    this.round = this.shownRound = 0;
    this.showRenderer(false);
    this.hooks.finished();
  }

  private clear(): void {
    this.powerups.clear();
    this.doubleFor = this.ironFor = 0;
    for (const z of this.zombies.values()) this.release(z);
    this.zombies.clear();
    this.toSpawn = 0;
    this.hazards.clear();
  }

  private showRenderer(on: boolean): void {
    if (on) void loadBossModel();
    this.renderer.bodies.visible = on;
    this.renderer.mesh.visible = this.renderer.farMesh.visible = this.glowMesh.visible = on;
    if (!on) for (const mesh of this.renderer.shapeMeshes) mesh.visible = false;
  }

  // ---- The round loop (host) ---------------------------------------------

  private get playerCount(): number {
    return Math.max(1, this.hooks.players().length);
  }

  private roundSize(round: number): number {
    const c = ZOMBIES.count;
    const base = c.base + c.perRound * (round - 1);
    return Math.min(c.cap, Math.round(base * (1 + ZOMBIES.perExtraPlayer * (this.playerCount - 1))));
  }

  private startRound(): void {
    this.round++;
    this.phase = 'wave';
    this.toSpawn = this.roundSize(this.round);
    this.spawnIn = 1;
    this.announceRound();
  }

  private announceRound(): void {
    this.shownRound = this.round;
    this.hooks.flash(`ROUND ${this.round}`, 3);
    this.hooks.cue('round');
  }

  private get speedBonus(): number {
    return Math.min(ZOMBIES.speedMaxBonus, ZOMBIES.speedGrowth * (this.round - 1));
  }

  private hostTick(dt: number, players: ZPlayer[]): void {
    if (this.overIn >= 0) return; // the results are up: nothing more comes
    this.runTime += dt;
    // The objective's own zombies (at the lab), whatever the round is doing.
    this.extraIn -= dt;
    if (this.extraN > 0 && this.extraIn <= 0 && this.zombies.size < ZOMBIES.maxActive) {
      this.extraIn = 1.2;
      const spot = this.spotNear(this.extraNear, players);
      if (spot && this.spawn(this.nextType(), players, spot)) this.extraN--;
    }
    if (this.phase === 'break') {
      this.breakLeft -= dt;
      if (this.breakLeft <= 0) this.startRound();
      return;
    }
    // Wave: bring them in, one every so often, never over the cap.
    this.spawnIn -= dt;
    if (this.toSpawn > 0 && this.spawnIn <= 0 && this.zombies.size < ZOMBIES.maxActive) {
      const g = ZOMBIES.spawnGap;
      this.spawnIn = Math.max(g.min, g.start - g.perRound * (this.round - 1));
      // Townspeople who turned out of sight come first, then strangers from the edges.
      const pi = this.outbreak.takePending((at) => !this.spotSeen(at, players));
      if (pi >= 0 && this.turnPerson(pi)) this.toSpawn--;
      else if (this.spawn(this.nextType(), players)) this.toSpawn--;
      else this.spawnIn = 0.3; // nowhere safe this time: try again shortly
    }
    if (this.toSpawn === 0 && this.zombies.size === 0) {
      this.phase = 'break';
      this.breakLeft = ZOMBIES.roundBreak;
      this.hooks.flash(`ROUND ${this.round} SURVIVED`, 3);
      this.outbreak.onRoundSurvived();
      this.paidRepairs.clear();
      this.hooks.beep('gate');
    }
  }

  /** Somewhere a zombie can appear unseen, or null. */
  private spawnSpot(players: ZPlayer[], out: Vector3): Vector3 | null {
    if (players.length === 0) return null;
    const s = ZOMBIES.spawn;
    const d = DISTRICTS[this.district]!;
    for (let k = 0; k < s.tries; k++) {
      const p = players[Math.floor(Math.random() * players.length)]!.at;
      // Half the time from the outbreak's side of the player.
      let ang = Math.random() * Math.PI * 2;
      if (Math.random() < 0.5) ang = Math.atan2(d.x - p.x, d.z - p.z) + (Math.random() - 0.5) * 1.6;
      const r = s.ring[0] + Math.random() * (s.ring[1] - s.ring[0]);
      out.set(p.x + Math.sin(ang) * r, 0, p.z + Math.cos(ang) * r);
      if (Math.abs(out.x) > 640 || Math.abs(out.z) > 640) continue;
      // Open ground, not a roof or inside a building.
      const ground = terrainHeight(out.x, out.z);
      tmp.set(out.x, ground + 40, out.z);
      const hit = this.hooks.rayStatic(tmp, DOWN, 60);
      const floor = hit === null ? ground : tmp.y - hit;
      if (floor > ground + 1.2) continue;
      out.y = floor;
      if (this.spotSeen(out, players)) continue;
      return out;
    }
    return null;
  }

  /** Would a player see a zombie appear here (too close, or in the open nearby)? */
  private spotSeen(at: Vector3, players: ZPlayer[]): boolean {
    const s = ZOMBIES.spawn;
    for (const p of players) {
      const dist = Math.hypot(at.x - p.at.x, at.z - p.at.z);
      if (dist < s.minDist) return true;
      if (dist < s.openDist) {
        head.set(p.at.x, p.at.y + 1.6, p.at.z);
        dir.set(at.x, at.y + 1.2, at.z).sub(head);
        const len = dir.length();
        if (this.hooks.rayStatic(head, dir.divideScalar(len), len) === null) return true;
      }
    }
    return false;
  }

  private spawn(type: ZombieType, players: ZPlayer[], at?: Vector3): Zombie | null {
    const spot = at ?? this.spawnSpot(players, new Vector3());
    if (!spot) return null;
    const id = this.nextId++;
    const seed = (Math.random() * 0x7fffffff) | 0;
    const z = this.make(id, seed, type, spot);
    z.heading = Math.random() * 360;
    this.announce(type);
    return z;
  }

  /** Host: a zombie of `type` right at `at` (the objective's: nests, the Carrier, Patient Zero). */
  spawnAt(type: ZombieType, at: Vector3): Zombie | null {
    if (this.hooks.inRoom() && !this.hooks.isHost()) return null;
    const z = this.spawn(type, this.hooks.players(), at.clone());
    if (z) z.floor = at.y;
    return z;
  }

  /** Host: somewhere 20–40 m from `at`, on open ground, out of sight of every player. */
  private spotNear(at: Vector3, players: ZPlayer[]): Vector3 | null {
    const out = new Vector3();
    for (let k = 0; k < 16; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = 20 + Math.random() * 20;
      out.set(at.x + Math.sin(a) * r, 0, at.z + Math.cos(a) * r);
      const ground = terrainHeight(out.x, out.z);
      tmp.set(out.x, ground + 40, out.z);
      const hit = this.hooks.rayStatic(tmp, DOWN, 60);
      const floor = hit === null ? ground : tmp.y - hit;
      if (floor > ground + 1.2) continue;
      out.y = floor;
      if (!this.spotSeen(out, players)) return out;
    }
    // Nowhere hidden: the usual spawn rules instead.
    return this.spawnSpot(players, out);
  }

  /** Host: what the next zombie should be, given the round and who's about. */
  private nextType(): ZombieType {
    const alive = (t: ZombieType) => {
      let n = 0;
      for (const z of this.zombies.values()) if (z.type === t) n++;
      return n;
    };
    return pickType(Math.max(1, this.round), alive);
  }

  /** Host: tell everyone a special one has arrived. */
  private announce(type: ZombieType): void {
    if (!type.callout) return;
    this.hooks.flash(type.callout, 3);
    this.hooks.cue('special');
    if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-fl', m: type.callout, s: 3, c: 'special' });
  }

  private make(id: number, seed: number, type: ZombieType, at: Vector3): Zombie {
    const box = this.pool.pop() ?? new HitBox(this.hooks.world);
    const z = new Zombie(box, id, seed, type, Math.max(1, this.round), ZOMBIES.healthGrowth, this.speedBonus);
    z.pos.copy(at);
    z.netPos.copy(at);
    z.floor = at.y;
    this.zombies.set(id, z);
    return z;
  }

  /**
   * Host: townsperson `i` becomes a zombie where they stand, in their own
   * clothes. False if the horde is full (they hold on a moment longer).
   */
  turnPerson(i: number): boolean {
    if (this.zombies.size >= ZOMBIES.maxActive) return false;
    const p = this.hooks.people()[i];
    if (!p) return false;
    const id = this.nextId++;
    const seed = (Math.random() * 0x7fffffff) | 0;
    const type = this.nextType();
    const z = this.fromPerson(id, seed, i, p, type);
    z.heading = Math.random() * 360;
    this.outbreak.markTurned(i);
    this.announce(type);
    if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-t', i: id, s: seed, pi: i, x: z.pos.x, z: z.pos.z, ty: type.id });
    return true;
  }

  private fromPerson(id: number, seed: number, i: number, p: Person, type: ZombieType = SHAMBLER): Zombie {
    const at = p.at.clone();
    const box = this.pool.pop() ?? new HitBox(this.hooks.world);
    const z = new Zombie(box, id, seed, type, Math.max(1, this.round), ZOMBIES.healthGrowth, this.speedBonus, i, { figure: p.figure, paint: p.paint });
    p.stow();
    p.held = true;
    z.pos.copy(at);
    z.netPos.copy(at);
    z.floor = at.y;
    this.zombies.set(id, z);
    return z;
  }

  private release(z: Zombie): void {
    z.hitbox.setEnabled(false);
    this.pool.push(z.hitbox);
  }

  // ---- Every frame -------------------------------------------------------

  update(dt: number, viewer: Vector3): void {
    // The victory cutscene runs on; at its end the host brings up the results.
    if (this.victory.active && dt > 0) {
      this.victory.update(dt);
      if (!this.victory.active && (!this.hooks.inRoom() || this.hooks.isHost()) && this.active)
        this.finish(true, 'THE CURE HAS SPREAD THROUGH THE TOWN', this.victoryCounts ?? this.outbreak.counts());
    }
    if (!this.active || dt <= 0) {
      if (this.active) this.draw(viewer);
      return;
    }
    this.riseTick(dt);
    this.repairIn = Math.max(0, this.repairIn - dt);
    const host = !this.hooks.inRoom() || this.hooks.isHost();
    const players = this.hooks.players();
    this.hazards.update(dt, (at, damage) => {
      if (host) for (const p of players) if (p.onFoot && Math.hypot(p.at.x - at.x, p.at.z - at.z) < 1.2) this.bite(p.player, damage, at, 'acid');
    });
    if (host) {
      this.puddleTick -= dt;
      if (this.puddleTick <= 0) {
        this.puddleTick = 0.5;
        for (const pd of this.hazards.puddles)
          for (const p of players)
            if (p.onFoot && Math.hypot(p.at.x - pd.at.x, p.at.z - pd.at.z) < pd.radius && Math.abs(p.at.y - pd.at.y) < 1.5)
              this.bite(p.player, Math.round(pd.dps * 0.5), pd.at, 'acid');
      }
      // No new waves while the victory cutscene plays.
      if (!this.victory.active && !this.rising.active) this.hostTick(dt, players);
      if (this.overIn < 0 && !this.victory.active && !this.rising.active) this.objective.hostTick(dt, players);
      this.doubleFor = Math.max(0, this.doubleFor - dt);
      this.ironFor = Math.max(0, this.ironFor - dt);
      const got = this.powerups.tick(dt, players);
      if (got) this.power(got.drop.kind, got.by, got.drop.at);
      this.downTick(dt, players);
      this.outbreak.update(dt);
      // Staggered AI: zombies far from every player think every other frame,
      // with twice the time step, so a full horde costs less.
      this.frameNo++;
      // Frozen while the victory cutscene plays (nobody gets bitten as the canister rises).
      if (!this.victory.active && !this.rising.active) for (const z of this.zombies.values()) {
        if (z.type.boss || this.nearAny(z, players, ZOMBIES.farThink)) this.think(z, dt, players);
        else if ((z.id + this.frameNo) % 2 === 0) this.think(z, dt * 2, players);
      }
      this.separate();
      for (const [p, n] of this.hitBudget) this.hitBudget.set(p, Math.max(0, n - ZOMBIES.maxHitsPerSecond * dt));
      this.sendIn -= dt;
      if (this.hooks.inRoom() && this.sendIn <= 0) {
        this.sendIn = 1 / ZOMBIES.snapshotHz;
        this.broadcast();
      }
    } else {
      if (this.phase === 'break') this.breakLeft = Math.max(0, this.breakLeft - dt);
      for (const z of this.zombies.values()) this.follow(z, dt);
    }
    this.objective.draw(dt);
    this.powerups.draw(dt);
    if (!host) {
      this.doubleFor = Math.max(0, this.doubleFor - dt);
      this.ironFor = Math.max(0, this.ironFor - dt);
    }
    this.voices(dt, viewer);
    this.draw(viewer);
  }

  /** Every machine: zombies near the listener groan, rasp or growl now and then (louder ones more often). */
  private voices(dt: number, viewer: Vector3): void {
    for (const z of this.zombies.values()) {
      z.groanIn -= dt;
      if (z.groanIn > 0) continue;
      const fast = z.type.gait === 'sprint' || z.type.boss;
      z.groanIn = fast ? 2.5 + Math.random() * 3 : 5 + Math.random() * 7;
      const d = z.pos.distanceTo(viewer);
      if (d < 50) this.hooks.voice(this.voiceOf(z.type), z.pos);
    }
    // Footsteps (close by only) and a breath in your ear when one's on you.
    this.breathIn -= dt;
    for (const z of this.zombies.values()) {
      const d = z.pos.distanceTo(viewer);
      if (z.stepped) {
        z.stepped = false;
        if (z.moving > 0.15 && d < 16) this.hooks.step(GAIT_STEP[z.type.gait], z.pos);
      }
      if (d < 2.8 && this.breathIn <= 0) {
        this.breathIn = 3 + Math.random() * 2;
        this.hooks.voice('breath', z.pos);
      }
    }
  }

  private breathIn = 0;

  private voiceOf(t: ZombieType): Voice {
    return t.voice ?? GAIT_VOICE[t.gait];
  }

  /** Host: chase the nearest player, bite when close, find a way round walls. */
  private frameNo = 0;

  private nearAny(z: Zombie, players: ZPlayer[], dist: number): boolean {
    for (const p of players) if (Math.abs(p.at.x - z.pos.x) < dist && Math.abs(p.at.z - z.pos.z) < dist) return true;
    return false;
  }

  private think(z: Zombie, dt: number, players: ZPlayer[]): void {
    const t = z.type;
    this.bossTick(z, dt);
    // Nearest player, preferring people on foot (cars are only followed).
    let best: ZPlayer | null = null;
    let bestD = Infinity;
    for (const p of players) {
      const d = Math.hypot(p.at.x - z.pos.x, p.at.z - z.pos.z) + (p.onFoot ? 0 : 25);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    z.prey = best?.player ?? 0;
    // A townsperson close by (and nearer than any player) gets bitten instead.
    z.victim = -1;
    const vi = this.outbreak.victim(z.pos, 14);
    const vp = vi >= 0 ? this.hooks.people()[vi]! : null;
    if (vp && vp.at.distanceTo(z.pos) + 6 < bestD) {
      z.victim = vi;
      best = { player: -1, at: vp.at, onFoot: true };
      bestD = vp.at.distanceTo(z.pos);
    }
    // Left far behind: brought back in somewhere closer, unseen.
    z.lonely = bestD > ZOMBIES.leash.dist ? z.lonely + dt : 0;
    if (z.lonely > ZOMBIES.leash.time) {
      z.lonely = 0;
      const spot = this.spawnSpot(players, tmp);
      if (spot) z.pos.copy(spot);
    }
    let moving = 0;
    z.biteIn = Math.max(0, z.biteIn - dt);
    z.boostFor = Math.max(0, z.boostFor - dt);
    if (best && z.victim < 0 && this.special(z, best, bestD, dt)) {
      this.settle(z, dt);
      z.animate(dt, 0);
      return;
    }
    // Into or out of a safe house: by a door or window, tearing the boards off first.
    const route = best && z.victim < 0 ? this.route(z, best.at, dt) : null;
    if (route === 'hold') {
      // At the boards: clawing at them, facing in.
      z.scramble = 0;
      z.lunge = 0.5 + 0.5 * Math.sin(performance.now() / 160 + z.id);
      if (best) {
        const bd = Math.hypot(best.at.x - z.pos.x, best.at.z - z.pos.z);
        if (best.onFoot && bd < z.type.reach && z.biteIn <= 0 && Math.abs(best.at.y - z.pos.y) < 2) {
          this.bite(best.player, z.type.damage, z);
          z.biteIn = z.type.biteGap;
        }
      }
      this.settle(z, dt);
      z.animate(dt, 0);
      return;
    }
    if (best) {
      const dx = best.at.x - z.pos.x;
      const dz = best.at.z - z.pos.z;
      const d = Math.hypot(dx, dz);
      const want = (Math.atan2(dx, -dz) * 180) / Math.PI;
      if (route) {
        // Heading for (or through) an opening.
        const gx = route.p.x - z.pos.x;
        const gz = route.p.z - z.pos.z;
        const go0 = (Math.atan2(gx, -gz) * 180) / Math.PI;
        this.stuckCheck(z, Math.hypot(gx, gz), go0, dt);
        if (!route.direct) {
          z.steerIn -= dt;
          if (z.steerIn <= 0) {
            z.steerIn = 0.25;
            z.detour = this.wayRound(z, go0, z.scramble > 0 ? ZOMBIES.stuck.climb + 0.2 : 1.15);
          }
        } else z.detour = 0;
        z.heading = turnTowards(z.heading, z.scramble > 0 ? z.escape : go0 + z.detour, 200 * dt);
        const step = z.speed * (z.boostFor > 0 ? 1.6 : 1) * dt * (route.direct ? 0.7 : 1);
        z.pos.x += Math.sin((z.heading * Math.PI) / 180) * step;
        z.pos.z -= Math.cos((z.heading * Math.PI) / 180) * step;
        this.settle(z, dt);
        z.animate(dt, 1);
        return;
      }
      // The lunge: a short wind-up, then the bite lands if they're still in reach.
      if (z.state === ZState.Lunge) {
        z.lunge = Math.min(1, z.lunge + dt / t.windup);
        if (z.lunge >= 1) {
          if (best.onFoot && d < t.reach * 1.25 && Math.abs(best.at.y - z.pos.y) < 2) {
            if (z.victim >= 0) this.outbreak.expose(z.victim, z.pos);
            else this.bite(best.player, t.damage, z);
          }
          z.state = ZState.Walk;
          z.biteIn = t.biteGap;
        }
      } else {
        z.lunge = Math.max(0, z.lunge - dt * 3);
        if (best.onFoot && d < t.reach && z.biteIn <= 0 && Math.abs(best.at.y - z.pos.y) < 2) z.state = ZState.Lunge;
      }
      // Walk at it (not into it), steering round anything in the way.
      if (d > t.reach * 0.75 && bestD < t.sight + 25) {
        this.stuckCheck(z, d, want, dt);
        z.steerIn -= dt;
        if (z.steerIn <= 0) {
          z.steerIn = 0.25;
          z.detour = this.wayRound(z, want, z.scramble > 0 ? ZOMBIES.stuck.climb + 0.2 : 1.15);
        }
        // Flankers swing wide and come in from the side.
        const flank = t.flank && d > 7 && z.scramble <= 0 ? z.side * Math.min(55, (d - 7) * 4) : 0;
        const go = z.scramble > 0 ? z.escape : want + z.detour + flank;
        z.heading = turnTowards(z.heading, go, (t.flank ? 260 : 160) * dt);
        const step = z.speed * (z.boostFor > 0 ? 1.6 : 1) * dt * (z.state === ZState.Lunge ? 0.4 : 1);
        z.pos.x += Math.sin((z.heading * Math.PI) / 180) * step;
        z.pos.z -= Math.cos((z.heading * Math.PI) / 180) * step;
        moving = 1;
      } else z.heading = turnTowards(z.heading, want, 200 * dt);
    }
    this.settle(z, dt);
    z.animate(dt, moving);
  }

  /**
   * Host: a Spitter spitting or a Screamer screaming. True while it's busy
   * doing that (it stands still).
   */
  private special(z: Zombie, best: ZPlayer, bestD: number, dt: number): boolean {
    const sp = z.type.ranged;
    const sc = z.type.scream;
    const boss = z.type.boss;
    z.spitIn -= dt;
    z.screamIn -= dt;
    if (z.act >= 0) {
      // Part way through: face the target and see it through.
      const want = (Math.atan2(best.at.x - z.pos.x, -(best.at.z - z.pos.z)) * 180) / Math.PI;
      z.heading = turnTowards(z.heading, want, 240 * dt);
      const len = sp ? sp.windup : 1.3;
      const was = z.act;
      z.act += dt / len;
      if (sp && was < 0.75 && z.act >= 0.75) {
        // The glob leaves its mouth, aimed where the player is (a little off), landing in under a second.
        const from = z.chest(new Vector3()).add(dir.set(0, 0.5, 0));
        const to = best.at.clone();
        to.x += (Math.random() - 0.5) * 1.6;
        to.z += (Math.random() - 0.5) * 1.6;
        to.y = this.hooks.floorBelow(to);
        this.hooks.voice('hiss', z.pos);
        // Patient Zero spits a volley of three, fanned out.
        const n = boss ? 3 : 1;
        for (let k = 0; k < n; k++) {
          const t = k === 0 ? to : to.clone().add(dir.set((Math.random() - 0.5) * 7, 0, (Math.random() - 0.5) * 7));
          t.y = this.hooks.floorBelow(t);
          const flight = 0.5 + from.distanceTo(t) / 30;
          this.hazards.spit(from, t, flight, sp.puddle, sp.damage);
          if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-sp', x: from.x, y: from.y, z: from.z, tx: t.x, ty: t.y, tz: t.z, f: flight });
        }
      }
      if (z.act >= 1) z.act = -1;
      return true;
    }
    if (sp && best.onFoot && z.spitIn <= 0 && bestD > sp.min && bestD < sp.range && this.canSee(z, best.at)) {
      z.spitIn = sp.gap * (0.8 + Math.random() * 0.4);
      z.act = 0;
      return true;
    }
    if (sc && (!boss || z.bossPhase >= 1) && z.screamIn <= 0 && bestD < sc.sight && this.canSee(z, best.at)) {
      z.screamIn = sc.gap;
      z.act = 0;
      this.hooks.voice(this.voiceOf(z.type) === 'roar' ? 'roar' : 'howl', z.pos);
      if (boss) {
        // It calls Sprinters out of the ground around it.
        for (let k = 0; k < boss.calls && this.zombies.size < ZOMBIES.maxActive; k++) {
          const a = Math.random() * Math.PI * 2;
          const at = new Vector3(z.pos.x + Math.sin(a) * 5, 0, z.pos.z + Math.cos(a) * 5);
          at.y = this.hooks.floorBelow(tmp.set(at.x, z.pos.y + 1.5, at.z));
          this.spawnAt(SPRINTER, at);
        }
        const msg = 'PATIENT ZERO SCREAMS · SPRINTERS INCOMING';
        this.hooks.flash(msg, 2);
        if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-sc', i: z.id }), this.hooks.send({ t: 'zb-fl', m: msg, s: 2 });
        return true;
      }
      // Every zombie near it speeds up, and the horde sends more.
      for (const o of this.zombies.values()) if (o.pos.distanceTo(z.pos) < sc.radius) o.boostFor = sc.time;
      if (this.phase === 'wave') this.toSpawn = Math.min(this.toSpawn + sc.calls, ZOMBIES.count.cap);
      const msg = 'THE SCREAMER IS CALLING THE HORDE!';
      this.hooks.flash(msg, 2);
      if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-sc', i: z.id }), this.hooks.send({ t: 'zb-fl', m: msg, s: 2 });
      return true;
    }
    return false;
  }

  /** Host: Patient Zero's phases (every frame, whatever it's chasing). */
  private bossTick(z: Zombie, dt: number): void {
    const boss = z.type.boss;
    if (!boss) return;
    // Patient Zero fights in phases as its health drops.
    const f = z.hp / z.maxHp;
    const phase = f < 0.25 ? 2 : f < 0.6 ? 1 : 0;
    if (phase > z.bossPhase) {
      z.bossPhase = phase;
      const msg = phase === 1 ? 'PATIENT ZERO IS CALLING ITS CHILDREN' : 'PATIENT ZERO IS FRANTIC · GET BACK FROM IT';
      this.hooks.flash(msg, 3);
      this.hooks.voice('roar', z.pos);
      if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-fl', m: msg, s: 3, c: 'special' });
    }
    if (phase === 2) {
      z.boostFor = Math.max(z.boostFor, 0.5);
      z.novaIn -= dt;
      if (z.novaIn <= 0) {
        // An infection burst all round it: hurts players close by, exposes townspeople further out.
        z.novaIn = boss.nova.gap;
        const at = z.chest(new Vector3());
        this.hooks.burst(at);
        if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-nv', x: at.x, y: at.y, z: at.z });
        for (const p of this.hooks.players()) {
          const d = Math.hypot(p.at.x - z.pos.x, p.at.z - z.pos.z);
          if (p.onFoot && d < boss.nova.radius) this.bite(p.player, Math.round(boss.nova.damage * (1 - d / boss.nova.radius) + 10), at, 'burst');
        }
        this.hooks.people().forEach((q, i) => {
          if (q.alive && q.at.distanceTo(z.pos) < boss.nova.expose) this.outbreak.expose(i, z.pos);
        });
      }
    }
  }

  /** A clear line from its head to `at` (chest height)? */
  private canSee(z: Zombie, at: Vector3): boolean {
    const from = tmp.set(z.pos.x, z.pos.y + 1.6, z.pos.z);
    dir.set(at.x - from.x, at.y + 1.3 - from.y, at.z - from.z);
    const d = dir.length();
    dir.divideScalar(d);
    const hit = this.hooks.rayStatic(from, dir, d);
    return hit === null || hit > d - 0.5;
  }

  /**
   * Where to walk when zombie and target are on different sides of a safe
   * house's walls: to the nearest opening, then through it ('hold' while
   * tearing boards off). Null when they're on the same side.
   */
  private route(z: Zombie, target: Vector3, dt: number): { p: Vector3; direct: boolean } | 'hold' | null {
    const hz = this.bars.inside(z.pos);
    const ht = this.bars.inside(target);
    if (hz === ht) return null;
    const house = ht >= 0 ? ht : hz;
    const i = this.bars.nearest(house, hz >= 0 ? target : z.pos);
    const o = this.bars.openings[i];
    if (!o) return null;
    const flat = (p: Vector3) => Math.hypot(p.x - z.pos.x, p.z - z.pos.z);
    if (hz < 0) {
      // Outside: get to the opening, break in, climb through.
      const atBoards = flat(o.out) < 0.8 || flat(o.at) < 0.9;
      if (!atBoards && flat(o.at) > 1.15) return { p: o.out, direct: flat(o.out) < 3 };
      const slips = z.type.crawl && this.bars.boards[i]! <= z.type.crawl.gap;
      if (this.bars.boards[i]! > 0 && !slips) {
        z.heading = turnTowards(z.heading, (Math.atan2(-o.nx, o.nz) * 180) / Math.PI, 300 * dt);
        z.tearIn -= dt;
        if (z.tearIn <= 0) {
          const sm = z.type.smash;
          z.tearIn = BARRICADES.tearGap * (sm?.gap ?? 1);
          for (let k = 0; k < (sm?.boards ?? 1); k++) this.bars.tear(i);
        }
        return 'hold';
      }
      return { p: o.in, direct: true };
    }
    // Inside, target outside: out the nearest opening (boards or not: they push through from inside).
    return flat(o.in) > 0.7 && flat(o.at) > 0.5 ? { p: o.in, direct: true } : { p: o.out, direct: true };
  }

  /** Degrees to bear off the direct line to get past a wall, 0 when the way is clear. */
  private wayRound(z: Zombie, want: number, height = 1.15): number {
    for (const off of [0, 35, -35, 70, -70, 110, -110, 160]) {
      const a = ((want + off) * Math.PI) / 180;
      // Looked for at chest height: garden walls, fences and kerbs below it they clamber over.
      // (Scrambling, only higher: just what's too tall to climb, like a house.)
      tmp.set(z.pos.x, z.pos.y + height, z.pos.z);
      dir.set(Math.sin(a), 0, -Math.cos(a));
      if (this.hooks.rayStatic(tmp, dir, 1.6) === null) return off;
    }
    return 180;
  }

  /**
   * Hemmed in (a back garden, a yard): no closer to its target in the last
   * couple of seconds, so it stops picking its way round and scrambles
   * straight over the wall or fence for a while.
   */
  private stuckCheck(z: Zombie, gap: number, want: number, dt: number): void {
    z.scramble = Math.max(0, z.scramble - dt);
    if (z.scramble > 0) {
      // Heading for the way out: straight at it; done once it's there.
      const ex = z.escapeTo.x - z.pos.x;
      const ez = z.escapeTo.z - z.pos.z;
      z.escape = (Math.atan2(ex, -ez) * 180) / Math.PI;
      if (ex * ex + ez * ez < 1.5 * 1.5) z.scramble = 0;
      if (z.scramble <= 0) {
        z.checkIn = ZOMBIES.stuck.every;
        z.lastGap = Infinity;
      }
      return;
    }
    z.checkIn -= dt;
    if (z.checkIn > 0) return;
    z.checkIn = ZOMBIES.stuck.every;
    if (z.scramble <= 0 && gap > z.lastGap - ZOMBIES.stuck.progress) {
      z.scramble = ZOMBIES.stuck.scramble;
      // The way out: the most open direction above fence height (over the
      // garden fences, not through the house), leaning toward the target.
      let best = want;
      let bestScore = -Infinity;
      let bestClear = 0;
      for (let k = 0; k < 12; k++) {
        const deg = want + k * 30;
        const a = (deg * Math.PI) / 180;
        tmp.set(z.pos.x, z.pos.y + ZOMBIES.stuck.climb + 0.2, z.pos.z);
        dir.set(Math.sin(a), 0, -Math.cos(a));
        const clear = this.hooks.rayStatic(tmp, dir, 25) ?? 25;
        const score = clear + 6 * Math.cos((k * 30 * Math.PI) / 180) + Math.random();
        if (score > bestScore) {
          bestScore = score;
          best = deg;
          bestClear = clear;
        }
      }
      z.escape = best;
      // Out to a spot well clear (it keeps scrambling until it gets there).
      const go = Math.max(4, Math.min(bestClear - 1.5, 14));
      const a = (best * Math.PI) / 180;
      z.escapeTo.set(z.pos.x + Math.sin(a) * go, z.pos.y, z.pos.z - Math.cos(a) * go);
    }
    z.lastGap = gap;
  }

  /** Keep it on the ground (checking the floor now and then; terrain between). */
  private settle(z: Zombie, dt: number): void {
    z.floorIn -= dt;
    if (z.floorIn <= 0 || z.scramble > 0) {
      z.floorIn = 0.2 + Math.random() * 0.1;
      // Floors it can step or clamber onto (a kerb, a low wall); anything higher it stays below.
      // Scrambling, it climbs up onto (and over) a garden wall or fence too.
      // (Never more than a fence's height off the ground: no climbing on up onto a roof.)
      const reach = z.scramble > 0 ? ZOMBIES.stuck.climb : 0.95;
      const f = this.hooks.floorBelow(tmp.set(z.pos.x, z.pos.y + reach + 0.05, z.pos.z));
      const cap = z.scramble > 0 ? terrainHeight(z.pos.x, z.pos.z) + ZOMBIES.stuck.climb : Infinity;
      if (f <= z.pos.y + reach && f <= cap) z.floor = f;
      else z.floor = Math.min(z.pos.y, cap);
    }
    let ground = Math.max(z.floor, terrainHeight(z.pos.x, z.pos.z) + pavedHeight(z.pos.x, z.pos.z));
    // Scrambling over a fence: up as it reaches it, down the other side.
    if (z.scramble > 0) {
      const a = (z.heading * Math.PI) / 180;
      tmp.set(z.pos.x, ground + 1.0, z.pos.z);
      dir.set(Math.sin(a), 0, -Math.cos(a));
      if (this.hooks.rayStatic(tmp, dir, 0.6) !== null) ground += 1.7;
    }
    z.pos.y += (ground - z.pos.y) * Math.min(1, dt * (z.scramble > 0 ? 7 : 12));
  }

  /** Zombies don't stand inside each other. */
  private separate(): void {
    const list = [...this.zombies.values()];
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]!;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 0.49 || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const push = (0.7 - d) * 0.5;
        a.pos.x -= (dx / d) * push;
        a.pos.z -= (dz / d) * push;
        b.pos.x += (dx / d) * push;
        b.pos.z += (dz / d) * push;
      }
    }
  }

  /** Guest: ease towards where the host says it is. */
  private follow(z: Zombie, dt: number): void {
    if (z.act >= 0) z.act = z.act + dt / 1.3 >= 1 ? -1 : z.act + dt / 1.3;
    const before = tmp.copy(z.pos);
    const k = Math.min(1, dt * 8);
    const bx = before.x;
    const bz = before.z;
    z.pos.x += (z.netPos.x - z.pos.x) * k;
    z.pos.z += (z.netPos.z - z.pos.z) * k;
    // A big jump (recycled closer in): snap.
    if (Math.hypot(z.netPos.x - z.pos.x, z.netPos.z - z.pos.z) > 8) z.pos.copy(z.netPos);
    z.heading = turnTowards(z.heading, z.netHeading, 300 * dt);
    const speed = Math.hypot(z.pos.x - bx, z.pos.z - bz) / dt;
    z.lunge = z.state === ZState.Lunge ? Math.min(1, z.lunge + dt / z.type.windup) : Math.max(0, z.lunge - dt * 3);
    this.settle(z, dt);
    z.animate(dt, Math.min(1, speed / Math.max(0.5, z.speed)));
  }

  private bite(player: number, damage: number, from: Zombie | Vector3, kind: 'bite' | 'acid' | 'burst' = 'bite'): void {
    if (this.ironFor > 0) return; // Iron Nerve: nothing gets through
    const at = from instanceof Vector3 ? from : from.pos;
    if (kind === 'bite') this.hooks.voice('snarl', at);
    if (player === this.hooks.me()) this.hooks.bitten(damage, at, kind);
    else this.hooks.send({ t: 'zb-b', p: player, d: damage, x: at.x, y: at.y, z: at.z, k: kind });
  }

  private draw(viewer: Vector3): void {
    const r = this.renderer;
    r.begin();
    this.glowN = 0;
    for (const z of this.zombies.values()) {
      const d = z.pos.distanceTo(viewer);
      r.far = d > 70;
      r.close = d < CLOSE_UP;
      z.draw(r, this.glowPush);
    }
    r.far = false;
    if (!this.bossWarm && bossReady()) {
      // Drawn once at no size, right in view, so the graphics card has him ready before he climbs out.
      this.bossWarm = true;
      r.pushBoss(PARTS.map(() => new Matrix4().makeScale(0, 0, 0).setPosition(viewer)), 0);
    }
    r.end();
    const g = this.glowMesh;
    g.count = this.glowN;
    if (this.glowN) {
      g.instanceMatrix.needsUpdate = true;
      if (g.instanceColor) g.instanceColor.needsUpdate = true;
    }
  }

  // ---- Shooting ------------------------------------------------------------

  /** The zombie whose hit capsule this is, or null. */
  byHandle(handle: number): Zombie | null {
    for (const z of this.zombies.values()) if (z.hitbox.owns(handle)) return z;
    return null;
  }

  /**
   * This player's round hit zombie `z` for `damage` (head: a headshot), fired
   * from `from`. Blood at once; the host decides the rest. Returns true if it's
   * (as far as this machine knows) a kill.
   */
  shoot(z: Zombie, damage: number, isHead: boolean, from: Vector3, at: Vector3, cut?: Shot): boolean {
    dir.copy(at).sub(from).normalize();
    this.hooks.blood(at, dir, isHead ? 40 : 16);
    if (this.hooks.inRoom() && !this.hooks.isHost()) {
      this.hooks.send({ t: 'zb-h', i: z.id, d: Math.round(damage), h: isHead ? 1 : 0, x: from.x, y: from.y, z: from.z, c: cut ? packShot(cut) : undefined });
      return z.hp - damage * (isHead ? z.type.headMultiplier : 1) <= 0;
    }
    return this.hit(this.hooks.me(), z, damage, isHead, from, cut);
  }

  /** Host: a hit counts, within limits. */
  private hit(player: number, z: Zombie, damage: number, isHead: boolean, from: Vector3, cut?: Shot): boolean {
    const used = this.hitBudget.get(player) ?? 0;
    if (used > ZOMBIES.maxHitsPerSecond) return false;
    this.hitBudget.set(player, used + 1);
    let dmg = Math.min(ZOMBIES.maxHitDamage, Math.max(0, damage)) * (isHead ? z.type.headMultiplier : 1);
    const arm = z.type.armour;
    if (arm) {
      // Shot from behind (the glowing sac on its back) or into the armour on its front?
      const fx = Math.sin((z.heading * Math.PI) / 180);
      const fz = -Math.cos((z.heading * Math.PI) / 180);
      const behind = (z.pos.x - from.x) * fx + (z.pos.z - from.z) * fz > 0;
      dmg *= behind ? arm.back : arm.front;
    }
    z.hp -= dmg;
    const pts = ZOMBIES.points;
    if (z.hp > 0) {
      this.addPoints(player, pts.hit);
      return false;
    }
    this.addPoints(player, pts.kill + (isHead ? pts.headshot : 0) + z.type.bounty);
    this.kills.set(player, (this.kills.get(player) ?? 0) + 1);
    if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-d', i: z.id, h: isHead ? 1 : 0, x: from.x, y: from.y, z: from.z, p: player, c: cut ? packShot(cut) : undefined });
    this.die(z, isHead, from, cut);
    return true;
  }

  private addPoints(player: number, n: number): void {
    if (this.doubleFor > 0) n *= 2; // Blood Money
    this.points.set(player, (this.points.get(player) ?? 0) + n);
  }

  private die(z: Zombie, isHead: boolean, from: Vector3, cut?: Shot): void {
    this.zombies.delete(z.id);
    // Its last sound, and the wet hit (bigger for a headshot or a big one).
    if (!z.type.explode) this.hooks.voice(z.type.boss ? 'roar' : 'death', z.pos);
    this.hooks.gore(z.pos, isHead || (z.type.box?.[0] ?? 1) > 1.2);
    this.outbreak.onKill(z.pos);
    this.objective.died(z);
    if ((!this.hooks.inRoom() || this.hooks.isHost()) && this.overIn < 0 && !z.type.skin) {
      const d = this.powerups.maybeDrop(z.pos, z.floor);
      if (d) {
        const msg = `${POWERUPS.kinds[d.kind].name} DROPPED`;
        this.hooks.flash(msg, 2);
        if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-fl', m: msg, s: 2 });
      }
    }
    const ex = z.type.explode;
    if (ex) {
      const at = z.chest(new Vector3());
      this.hooks.burst(at);
      if (!this.hooks.inRoom() || this.hooks.isHost()) {
        for (const p of this.hooks.players()) {
          const d = p.at.distanceTo(z.pos);
          if (p.onFoot && d < ex.radius) this.bite(p.player, Math.round(ex.damage * (1 - d / ex.radius) + 8), at, 'burst');
        }
        this.hooks.people().forEach((q, i) => {
          if (q.alive && q.at.distanceTo(z.pos) < ex.expose) this.outbreak.expose(i, z.pos);
        });
      }
      this.release(z);
      return;
    }
    this.release(z);
    this.hooks.bodyDown(z.frames, z.paint, z.figure, from, isHead ? 3 : 6, isHead, cut && !z.type.boss && cut.point.distanceTo(z.pos) < 4 ? cut : undefined);
    if (isHead) this.hooks.blood(z.chest(tmp).add(dir.set(0, 0.45, 0)), dir.set(0, 1, 0), 80);
  }

  // ---- Network -------------------------------------------------------------

  /** Host: the whole state of the run, for everyone (late joiners included). */
  private broadcast(): void {
    if (!this.hooks.inRoom() || !this.hooks.isHost()) return;
    const zs: number[] = [];
    for (const z of this.zombies.values())
      zs.push(z.id, z.seed, z.type.id, Math.round(z.pos.x * 10), Math.round(z.pos.z * 10), Math.round(z.heading), z.state, Math.round((z.hp / z.maxHp) * 100), z.person);
    // Who's sick and the district levels: once a second is plenty.
    this.infIn--;
    const inf = this.infIn <= 0 ? this.outbreak.snapshot() : undefined;
    if (this.infIn <= 0) this.infIn = ZOMBIES.snapshotHz;
    this.hooks.send({
      t: 'zb-s',
      r: this.round,
      ph: this.phase === 'wave' ? 1 : 0,
      bl: Math.round(this.breakLeft * 10) / 10,
      left: this.toSpawn + this.zombies.size,
      dist: this.district,
      pts: [...this.points],
      z: zs,
      inf,
      bb: this.bars.snapshot(),
      dn: [...this.downed].flatMap(([p, left]) => [p, Math.round(left)]),
      ob: this.objective.snapshot(),
      pu: this.powerups.snapshot(),
      pe: [Math.round(this.doubleFor * 10) / 10, Math.round(this.ironFor * 10) / 10],
    });
  }

  private leftCount = 0;

  /** A zombie-mode message from the room. */
  fromRoom(msg: Message, from: number): void {
    const host = this.hooks.isHost();
    switch (msg.t) {
      case 'zb-s': {
        if (host) return;
        if (!this.active) {
          this.showRenderer(true);
          this.hooks.flash('ZOMBIES: JOINED THE RUN', 3);
        }
        this.phase = msg.ph === 1 ? 'wave' : 'break';
        this.round = Number(msg.r) || 0;
        this.breakLeft = Number(msg.bl) || 0;
        this.leftCount = Number(msg.left) || 0;
        this.district = Number(msg.dist) || 0;
        if (this.phase === 'wave' && this.round !== this.shownRound) this.announceRound();
        this.points.clear();
        if (Array.isArray(msg.pts)) for (const e of msg.pts as [number, number][]) this.points.set(Number(e[0]), Number(e[1]));
        const zs = Array.isArray(msg.z) ? (msg.z as number[]) : [];
        const seen = new Set<number>();
        if (Array.isArray(msg.bb)) this.bars.apply(msg.bb as number[]);
        if (Array.isArray(msg.dn)) {
          this.downed.clear();
          const dn = msg.dn as number[];
          for (let k = 0; k + 1 < dn.length; k += 2) this.downed.set(Number(dn[k]), Number(dn[k + 1]) || 1);
        }
        this.powerups.apply(msg.pu);
        if (Array.isArray(msg.pe)) {
          this.doubleFor = Number(msg.pe[0]) || 0;
          this.ironFor = Number(msg.pe[1]) || 0;
        }
        const inf = msg.inf as { sick?: number[]; lv?: number[] } | undefined;
        if (inf && Array.isArray(inf.sick) && Array.isArray(inf.lv)) this.outbreak.apply(inf.sick, inf.lv);
        this.objective.apply(msg.ob);
        for (let i = 0; i + 8 < zs.length; i += 9) {
          const id = zs[i]!;
          seen.add(id);
          let z = this.zombies.get(id);
          const x = zs[i + 3]! / 10;
          const zz = zs[i + 4]! / 10;
          if (!z) {
            const pi = zs[i + 8]!;
            const person = pi >= 0 ? this.hooks.people()[pi] : undefined;
            if (person) z = this.fromPerson(id, zs[i + 1]!, pi, person, ZOMBIE_TYPES[zs[i + 2]!] ?? SHAMBLER);
            else {
              const type = ZOMBIE_TYPES[zs[i + 2]!] ?? SHAMBLER;
              z = this.make(id, zs[i + 1]!, type, tmp.set(x, terrainHeight(x, zz), zz));
            }
            z.heading = zs[i + 5]!;
          }
          z.netPos.set(x, 0, zz);
          z.netHeading = zs[i + 5]!;
          z.state = zs[i + 6]! as ZState;
          z.hp = (zs[i + 7]! / 100) * z.maxHp;
        }
        for (const [id, z] of this.zombies)
          if (!seen.has(id)) {
            this.zombies.delete(id);
            this.release(z);
          }
        return;
      }
      case 'zb-t': {
        // Someone turned (told by the host): the zombie stands up in their clothes, right away.
        if (host) return;
        const pi = Number(msg.pi);
        const person = this.hooks.people()[pi];
        const id = Number(msg.i);
        if (!person || this.zombies.has(id)) return;
        const z = this.fromPerson(id, Number(msg.s) | 0, pi, person, ZOMBIE_TYPES[Number(msg.ty)] ?? SHAMBLER);
        z.netPos.set(Number(msg.x) || z.pos.x, 0, Number(msg.z) || z.pos.z);
        const me = this.hooks.players().find((q) => q.player === this.hooks.me());
        if (me && me.at.distanceTo(z.pos) < 30) {
          this.hooks.flash('SOMEONE HAS TURNED!', 2.5);
          this.hooks.cue('turn');
        }
        this.outbreak.markTurned(pi);
        return;
      }
      case 'zb-r': {
        // A guest nailing a board back: only if they're really standing at it.
        if (!host) return;
        const i = Number(msg.o);
        const o = this.bars.openings[i];
        const p = this.hooks.players().find((q) => q.player === from);
        if (!o || !p || !p.onFoot || p.at.distanceTo(o.at) > BARRICADES.repairDist + 1) return;
        this.repairBy(from, i);
        return;
      }
      case 'zb-dn':
        if (host) this.down(from);
        return;
      case 'zb-rv':
        if (host) this.reviveBy(from, Number(msg.p));
        return;
      case 'zb-buy':
        if (host) this.buyBy(from, Number(msg.s));
        return;
      case 'zb-got': {
        const k = String(msg.k) as 'ammo' | PerkId;
        if (!host && Number(msg.p) === this.hooks.me() && (k === 'ammo' || k in ECONOMY.perks)) this.gotItem(k);
        return;
      }
      case 'zb-up':
        if (!host && Number(msg.p) === this.hooks.me()) this.hooks.revived();
        return;
      case 'zb-bo':
        if (!host && Number(msg.p) === this.hooks.me()) this.hooks.bledOut();
        return;
      case 'zb-fl':
        if (!host && Number(msg.not) !== this.hooks.me()) {
          this.hooks.flash(String(msg.m).slice(0, 80), Math.min(6, Number(msg.s) || 2));
          if (typeof msg.c === 'string' && CUES.has(msg.c)) this.hooks.cue(msg.c as Cue);
          // Cleanse: everything near the player who grabbed it fries.
          const by = this.hooks.players().find((q) => q.player === Number(String(msg.m).match(/^P(\d+)/)?.[1]));
          if (by && String(msg.m).includes('CLEANSE'))
            for (const z of this.zombies.values()) if (!z.type.skin && z.pos.distanceTo(by.at) < POWERUPS.kinds.cleanse.radius) this.hooks.zap(z.pos);
        }
        return;
      case 'zb-sp':
        // A Spitter's glob (drawn here; the host does the damage).
        if (!host) {
          const t = ZOMBIE_TYPES[3]!.ranged!;
          this.hooks.voice('hiss', new Vector3(Number(msg.x), Number(msg.y), Number(msg.z)));
          this.hazards.spit(new Vector3(Number(msg.x), Number(msg.y), Number(msg.z)), new Vector3(Number(msg.tx), Number(msg.ty), Number(msg.tz)), Number(msg.f) || 1, t.puddle, 0);
        }
        return;
      case 'zb-sc': {
        // A Screamer screaming: it rears up on everyone's screen.
        const z = this.zombies.get(Number(msg.i));
        if (z && !host) {
          z.act = 0;
          this.hooks.voice(this.voiceOf(z.type) === 'roar' ? 'roar' : 'howl', z.pos);
        }
        return;
      }
      case 'zb-end':
        if (!host) this.end(false);
        return;
      case 'zb-ro': {
        // A guest's car going through zombies: where the host has them, at the speed they say (capped).
        if (!host) return;
        const p = this.hooks.players().find((q) => q.player === from);
        if (p && !p.onFoot) this.rammed(from, p.at, Math.min(40, Number(msg.v) || 0));
        return;
      }
      case 'zb-res':
        if (!host) {
          this.results.show(msg.r as RunResults, this.hooks.me());
          if ((msg.r as RunResults).won) this.hooks.wonRun();
        }
        return;
      case 'zb-cure':
        if (!host) this.cureWave();
        return;
      case 'zb-rise': {
        const a = Array.isArray(msg.a) ? (msg.a as unknown[]).map(Number) : [];
        if (!host && a.length === 3 && a.every(Number.isFinite)) {
          this.risingId = Number(msg.id);
          this.roared = false;
          this.rising.start(new Vector3(a[0], a[1], a[2]), Number(msg.h) || 0);
          this.hooks.cue('special');
        }
        return;
      }
      case 'zb-vic': {
        const a = Array.isArray(msg.a) ? (msg.a as unknown[]).map(Number) : [];
        if (!host && a.length === 3 && a.every(Number.isFinite)) this.victory.start(new Vector3(a[0], a[1], a[2]));
        return;
      }
      case 'zb-nv':
        if (!host) this.hooks.burst(new Vector3(Number(msg.x) || 0, Number(msg.y) || 0, Number(msg.z) || 0));
        return;
      case 'zb-h': {
        // A guest's hit: the host checks it and decides.
        if (!host) return;
        const z = this.zombies.get(Number(msg.i));
        if (!z) return;
        this.hit(from, z, Number(msg.d) || 0, msg.h === 1, tmp.set(Number(msg.x) || 0, Number(msg.y) || 0, Number(msg.z) || 0));
        return;
      }
      case 'zb-d': {
        if (host) return;
        const z = this.zombies.get(Number(msg.i));
        if (z) this.die(z, msg.h === 1, tmp.set(Number(msg.x) || 0, Number(msg.y) || 0, Number(msg.z) || 0).clone(), unpackShot(msg.c) ?? undefined);
        return;
      }
      case 'zb-b':
        if (Number(msg.p) === this.hooks.me()) {
          const k = msg.k === 'acid' || msg.k === 'burst' ? msg.k : 'bite';
          if (k === 'bite') this.hooks.voice('snarl', tmp.set(Number(msg.x) || 0, Number(msg.y) || 0, Number(msg.z) || 0));
          this.hooks.bitten(Number(msg.d) || 0, tmp.set(Number(msg.x) || 0, Number(msg.y) || 0, Number(msg.z) || 0), k);
        }
        return;
    }
  }

  // ---- Screen ----------------------------------------------------------------

  /** The round line for the OSD, or null when off. */
  osdLine(): string | null {
    if (!this.active) return null;
    const left = this.hooks.inRoom() && !this.hooks.isHost() ? this.leftCount : this.toSpawn + this.zombies.size;
    const pts = this.points.get(this.hooks.me()) ?? 0;
    const head = this.phase === 'break' ? `ROUND ${this.round + 1} IN ${Math.ceil(this.breakLeft)}` : `ROUND ${this.round} · ${left} LEFT`;
    const d = this.outbreak.here(this.hooks.players().find((q) => q.player === this.hooks.me())?.at ?? new Vector3());
    const me = this.hooks.players().find((q) => q.player === this.hooks.me());
    const fix = me ? this.repairSpot(me.at) : -1;
    let tip = fix >= 0 ? `\nF / D-PAD ↑: REPAIR BARRICADE (${this.bars.boards[fix]}/${BARRICADES.boards})` : '';
    const st = me ? this.stationAt(me.at) : -1;
    const s = this.bars.stations[st];
    if (s && !tip) tip = `\nF / D-PAD ↑: BUY ${this.label(s.kind)} (${this.price(s.kind)} PTS)`;
    if (this.downed.has(this.hooks.me())) tip = `\nYOU'RE DOWN${this.hooks.inRoom() ? ' · WAIT FOR A TEAMMATE' : ''}`;
    else if (this.reviving >= 0) tip = `\nREVIVING ${Math.round(this.reviving * 100)}%`;
    else if (me && this.reviveTarget(me.at) >= 0) tip = `\nF / D-PAD ↑: REVIVE P${this.reviveTarget(me.at)}`;
    const fx: string[] = [];
    if (this.doubleFor > 0) fx.push(`BLOOD MONEY ${Math.ceil(this.doubleFor)}S`);
    if (this.ironFor > 0) fx.push(`IRON NERVE ${Math.ceil(this.ironFor)}S`);
    if (fx.length) tip = `\n${fx.join(' · ')}${tip}`;
    if (this.hooks.inRoom()) {
      const team = this.hooks
        .players()
        .filter((q) => q.player !== this.hooks.me())
        .map((q) => `P${q.player} ${this.downed.has(q.player) ? `DOWN ${Math.ceil(this.downed.get(q.player)!)}S` : 'OK'}`);
      if (team.length) tip = `\nTEAM ${team.join(' · ')}${tip}`;
    }
    const obj = this.objective.line(me?.at ?? new Vector3());
    const boss = this.zombies.get(this.objective.bossId);
    const bossLine = boss && boss.type.boss ? `\nPATIENT ZERO ${Math.max(1, Math.round((boss.hp / boss.maxHp) * 100))}%` : '';
    return `${head} · ${pts} PTS\n${d.name.toUpperCase()} INFECTION ${Math.round(d.level)}%${obj ? `\n${obj}` : ''}${bossLine}${tip}`;
  }

  /** Every zombie within a blade's reach, with its chest. */
  slashTargets(from: Vector3, fwd: Vector3, reach: number): { z: Zombie; chest: Vector3 }[] {
    const out: { z: Zombie; chest: Vector3 }[] = [];
    for (const z of this.zombies.values()) {
      const chest = z.chest(new Vector3());
      if (bladeReaches(from, fwd, reach + (z.type.box?.[0] ?? 1) * 0.3, chest)) out.push({ z, chest });
    }
    return out;
  }

  /** For the mini map: every zombie's position. */
  positions(out: { x: number; z: number }[]): void {
    out.length = 0;
    for (const z of this.zombies.values()) out.push({ x: z.pos.x, z: z.pos.z });
  }

  /** For the big map: every zombie (specials named), each objective with what it is, and power-ups. */
  mapMarks(out: { push(m: { x: number; z: number; kind: 'zombie' | 'special' | 'objective' | 'drop'; label?: string }): unknown }): void {
    if (!this.active) return;
    for (const z of this.zombies.values()) {
      const special = z.type.id !== SHAMBLER.id;
      out.push({ x: z.pos.x, z: z.pos.z, kind: special ? 'special' : 'zombie', label: special ? z.type.name.toUpperCase() : undefined });
    }
    for (const t of this.objective.targets()) out.push({ x: t.at.x, z: t.at.z, kind: 'objective', label: mapLabel(t.label) });
    for (const d of this.powerups.drops) out.push({ x: d.at.x, z: d.at.z, kind: 'drop', label: POWERUPS.kinds[d.kind].name });
  }

  /** For the maps: where the objective wants you. */
  objectiveSpots(out: { x: number; z: number }[]): void {
    out.length = 0;
    if (!this.active) return;
    for (const t of this.objective.targets()) out.push({ x: t.at.x, z: t.at.z });
    const boss = this.zombies.get(this.objective.bossId);
    if (boss) out.push({ x: boss.pos.x, z: boss.pos.z });
  }

  // ---- Power-ups, explosions and cars ---------------------------------------------

  /** Host: player `by` took a power-up: the whole team gets it. */
  private power(kind: PowerKind, by: number, at: Vector3): void {
    const k = POWERUPS.kinds[kind];
    if (kind === 'bloodMoney') this.doubleFor = POWERUPS.kinds.bloodMoney.time;
    else if (kind === 'ironNerve') this.ironFor = POWERUPS.kinds.ironNerve.time;
    else if (kind === 'fullMags') {
      for (const p of this.hooks.players()) {
        if (p.player === this.hooks.me()) this.hooks.got('ammo');
        else this.hooks.send({ t: 'zb-got', p: p.player, k: 'ammo' });
      }
    } else {
      // Cleanse: every ordinary zombie near it drops (the objective's big ones shrug it off).
      for (const z of [...this.zombies.values()])
        if (!z.type.skin && z.pos.distanceTo(at) < POWERUPS.kinds.cleanse.radius) {
          this.hooks.zap(z.pos);
          this.kill(by, z, z.pos.clone().add(tmp.set(0, 4, 0)));
        }
    }
    const msg = `P${by}: ${k.name}! ${k.about.toUpperCase()}`;
    this.hooks.flash(msg, 3);
    this.hooks.cue('powerup');
    if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-fl', m: msg, s: 3, c: 'powerup' });
  }

  /** Host: hit `z` until it's dead (explosions, Cleanse, debug). */
  private kill(player: number, z: Zombie, from: Vector3, cap = 60): void {
    for (let k = 0; k < cap && this.zombies.has(z.id); k++) {
      this.hitBudget.set(player, 0);
      this.hit(player, z, ZOMBIES.maxHitDamage, false, from);
    }
  }

  /**
   * A blast at `at` (a missile, a bomb) by `player`: zombies within `radius`
   * take damage, full at the middle, none at the edge. Host only (a guest's
   * blast reaches the host as their strike).
   */
  blast(at: Vector3, radius: number, player: number): void {
    if (!this.active || radius <= 0 || (this.hooks.inRoom() && !this.hooks.isHost())) return;
    for (const z of [...this.zombies.values()]) {
      const d = z.pos.distanceTo(at);
      if (d >= radius) continue;
      const dmg = 900 * (1 - d / radius) + 60;
      for (let left = dmg; left > 0 && this.zombies.has(z.id); left -= ZOMBIES.maxHitDamage) {
        this.hitBudget.set(player, 0);
        this.hit(player, z, Math.min(left, ZOMBIES.maxHitDamage), false, at);
      }
    }
  }

  /** The local player's car at `at`, going `speed` m/s: zombies in the way go down. */
  ram(at: Vector3, speed: number): void {
    if (!this.active || speed < 4) return;
    if (this.hooks.inRoom() && !this.hooks.isHost()) {
      // Only worth telling the host when there's a zombie in the way here.
      for (const z of this.zombies.values())
        if (Math.hypot(z.pos.x - at.x, z.pos.z - at.z) < 3) return void this.hooks.send({ t: 'zb-ro', v: Math.round(speed) });
      return;
    }
    this.rammed(this.hooks.me(), at, speed);
  }

  private rammed(player: number, at: Vector3, speed: number): void {
    for (const z of [...this.zombies.values()]) {
      if (Math.hypot(z.pos.x - at.x, z.pos.z - at.z) > 2.6 || Math.abs(z.pos.y - at.y) > 2.5) continue;
      this.hitBudget.set(player, 0);
      this.hit(player, z, Math.min(ZOMBIES.maxHitDamage, speed * 22), false, at);
    }
  }

  // ---- Debug (host or solo) --------------------------------------------------

  /** Drop a power-up (random, or `kind`) 3 m ahead. */
  debugPower(at: Vector3, facing: number, kind?: PowerKind): void {
    if (!this.active || (this.hooks.inRoom() && !this.hooks.isHost())) return;
    const kinds = Object.keys(POWERUPS.kinds) as PowerKind[];
    const k = kind && kinds.includes(kind) ? kind : kinds[Math.floor(Math.random() * kinds.length)]!;
    const a = (facing * Math.PI) / 180;
    const spot = new Vector3(at.x + Math.sin(a) * 3, 0, at.z - Math.cos(a) * 3);
    spot.y = this.hooks.floorBelow(tmp.set(spot.x, at.y + 1.5, spot.z));
    this.powerups.dropAt(k, spot);
    this.hooks.flash(`DEBUG: ${POWERUPS.kinds[k].name}`, 1.5);
  }


  /** Jump the objective to stage `n` (0 investigate … 3 end it, 4 the cure canister at your feet). */
  debugStage(n: number, at: Vector3, facing: number): void {
    if (!this.active || (this.hooks.inRoom() && !this.hooks.isHost())) return;
    const a = (facing * Math.PI) / 180;
    const near = new Vector3(at.x + Math.sin(a) * 4, 0, at.z - Math.cos(a) * 4);
    near.y = this.hooks.floorBelow(tmp.set(near.x, at.y + 1.5, near.z));
    this.objective.debugStage(n, near);
    this.broadcast();
  }

  /** End this round now: clear the horde and go to the break. */
  debugSkipRound(): void {
    if (!this.active || (this.hooks.inRoom() && !this.hooks.isHost())) return;
    this.clear();
    if (this.phase === 'break') this.breakLeft = 0.01;
    else this.toSpawn = 0;
    this.broadcast();
  }

  /** Spawn a zombie of type `id` this far in front of `at` along `facing` (degrees). */
  debugSpawn(id: number, at: Vector3, facing: number, dist = 12): void {
    if (!this.active || (this.hooks.inRoom() && !this.hooks.isHost())) return;
    const type = ZOMBIE_TYPES[id] ?? SHAMBLER;
    const a = (facing * Math.PI) / 180;
    const spot = new Vector3(at.x + Math.sin(a) * dist, 0, at.z - Math.cos(a) * dist);
    spot.y = this.hooks.floorBelow(tmp.set(spot.x, at.y + 1.5, spot.z));
    const z = this.spawn(type, this.hooks.players(), spot);
    if (z) z.heading = facing + 180;
    if (z && type.boss) this.startRising(z);
  }

  // ---- Going down, reviving, buying ---------------------------------------

  /** Host: bleed-out timers, and the run is lost when nobody is left standing. */
  private downTick(dt: number, players: ZPlayer[]): void {
    if (this.overIn >= 0) {
      this.overIn -= dt;
      if (this.overIn < 0) this.end(true);
      return;
    }
    for (const [p, left] of this.downed) {
      const t = left - dt;
      if (t > 0) {
        this.downed.set(p, t);
        continue;
      }
      this.downed.delete(p);
      if (p === this.hooks.me()) this.hooks.bledOut();
      else this.hooks.send({ t: 'zb-bo', p });
    }
    const standing = players.filter((p) => !this.downed.has(p.player)).length;
    const survived = `YOU SURVIVED ${Math.max(0, this.round - 1)} ROUND${this.round - 1 === 1 ? '' : 'S'}`;
    if (this.phase !== 'break' && this.round > 0 && players.length > 0 && standing === 0) this.finish(false, `EVERYONE WENT DOWN · ${survived}`);
    else if (players.length === 0 && this.round > 0) this.finish(false, survived);
    // The town falling to the infection doesn't end the run: only the
    // players going down does. The cure takes the town back.
  }

  /** Patient Zero has just spawned (host): everyone watches it climb out of the ground. */
  private startRising(z: Zombie): void {
    this.risingId = z.id;
    this.roared = false;
    if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-rise', id: z.id, a: [z.pos.x, z.pos.y, z.pos.z], h: z.heading });
    this.rising.start(z.pos, z.heading);
    this.hooks.cue('special');
  }

  /** The rising cutscene: pose the boss climbing out (it can't act until it's out). */
  private riseTick(dt: number): void {
    this.rising.update(dt);
    const boss = this.zombies.get(this.risingId);
    if (!boss) return;
    const e = this.rising.emerge();
    boss.emerging = e ? { t: e.t, roar: e.roar } : null;
    if (e) {
      if (e.roar && !this.roared) {
        this.roared = true;
        this.hooks.voice('roar', boss.pos);
      }
      // The host's AI is paused while it rises, so pose it here.
      if (!this.hooks.inRoom() || this.hooks.isHost()) boss.animate(dt, 0);
    }
  }

  /** Patient Zero fell at `at` (host): everyone plays the victory cutscene. */
  private startVictory(at: Vector3): void {
    if (this.victory.active || this.overIn >= 0) return;
    if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-vic', a: [at.x, at.y, at.z] });
    this.victoryCounts = null;
    this.victory.start(at);
  }

  /** The cutscene's canister bursts: the wave of cure (every machine); the host notes who was saved. */
  private victoryBurst(): void {
    this.hooks.cureBurst();
    if (!this.hooks.inRoom() || this.hooks.isHost()) this.victoryCounts = this.outbreak.counts();
    this.cureWave(false);
    this.hooks.beep('lap');
  }

  /** Host: the cure is out. Every zombie drops, the sick recover, and the results come up. */
  private win(): void {
    if (this.overIn >= 0) return;
    if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-cure' });
    const c = this.outbreak.counts();
    this.cureWave();
    this.finish(true, 'THE CURE HAS SPREAD THROUGH THE TOWN', c);
  }

  /** The cure washing over the town (every machine): zombies collapse where they stand, the sick get better. */
  private cureWave(tell = true): void {
    for (const z of [...this.zombies.values()]) this.die(z, false, z.pos.clone().add(tmp.set(0, 3, 0)));
    this.toSpawn = this.extraN = 0;
    this.hazards.clear();
    if (!this.hooks.inRoom() || this.hooks.isHost()) this.outbreak.cureAll();
    if (!tell) return;
    this.hooks.flash('THE CURE IS RELEASED', 4);
    this.hooks.beep('lap');
  }

  /** Host: the run is over (won or lost): the results for everyone, then back to normal play. */
  private finish(won: boolean, reason: string, counts = this.outbreak.counts()): void {
    if (this.overIn >= 0) return;
    const r: RunResults = {
      won,
      reason,
      rounds: this.round,
      seconds: Math.round(this.runTime),
      players: [...this.points.keys()].sort((a, b) => a - b).map((p) => [p, this.kills.get(p) ?? 0, this.points.get(p) ?? 0]),
      // Won: the sick were cured too. Lost: they're gone with everyone who turned.
      saved: won ? counts.healthy + counts.sick : counts.healthy,
      lost: won ? counts.turned : counts.turned + counts.sick,
    };
    this.results.show(r, this.hooks.me());
    if (won) this.hooks.wonRun();
    if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-res', r });
    this.hooks.beep(won ? 'lap' : 'error');
    this.overIn = OBJECTIVE.resultsTime;
  }

  /** The local player went down (health ran out in zombie mode). */
  goDown(): void {
    if (!this.active) return;
    if (this.hooks.inRoom() && !this.hooks.isHost()) this.hooks.send({ t: 'zb-dn' });
    else this.down(this.hooks.me());
  }

  private down(p: number): void {
    if (this.downed.has(p)) return;
    this.downed.set(p, ECONOMY.bleedOut);
    this.perksOwned.delete(p);
    const msg = p === this.hooks.me() ? 'YOU ARE DOWN! A TEAMMATE CAN REVIVE YOU' : `P${p} IS DOWN! GO REVIVE THEM`;
    this.hooks.flash(msg, 3);
    this.hooks.cue('down');
    if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-fl', m: `P${p} IS DOWN! GO REVIVE THEM`, s: 3, not: p, c: 'down' });
  }

  /** A downed teammate within reach of `at`, or −1. */
  reviveTarget(at: Vector3): number {
    if (!this.active) return -1;
    for (const p of this.hooks.players()) {
      if (p.player === this.hooks.me() || !this.downed.has(p.player)) continue;
      if (Math.hypot(p.at.x - at.x, p.at.z - at.z) < ECONOMY.reviveDist && Math.abs(p.at.y - at.y) < 2) return p.player;
    }
    return -1;
  }

  /** The local player finished reviving `p`. */
  revive(p: number): void {
    if (this.hooks.inRoom() && !this.hooks.isHost()) this.hooks.send({ t: 'zb-rv', p });
    else this.reviveBy(this.hooks.me(), p);
  }

  private reviveBy(by: number, p: number): void {
    if (!this.downed.has(p)) return;
    const a = this.hooks.players().find((q) => q.player === by);
    const b = this.hooks.players().find((q) => q.player === p);
    if (!a || !b || a.at.distanceTo(b.at) > ECONOMY.reviveDist + 1.5) return;
    this.downed.delete(p);
    this.addPoints(by, ECONOMY.revivePoints);
    if (p === this.hooks.me()) this.hooks.revived();
    else this.hooks.send({ t: 'zb-up', p });
    this.hooks.flash(`P${p} IS BACK UP`, 2);
  }

  /** The station (ammo crate or perk cabinet) next to `at`, or −1. */
  stationAt(at: Vector3): number {
    if (!this.active) return -1;
    return this.bars.stations.findIndex((s) => Math.hypot(s.at.x - at.x, s.at.z - at.z) < ECONOMY.buyDist && Math.abs(s.at.y - at.y) < 2);
  }

  private price(kind: 'ammo' | PerkId): number {
    return kind === 'ammo' ? ECONOMY.ammo.cost : ECONOMY.perks[kind].cost;
  }

  private label(kind: 'ammo' | PerkId): string {
    return kind === 'ammo' ? 'AMMO' : `${ECONOMY.perks[kind].name} PERK`;
  }

  /** The local player pressed the use button at `at`: buy from a station there. True if there was one. */
  tryBuy(at: Vector3): boolean {
    const i = this.stationAt(at);
    if (i < 0) return false;
    const s = this.bars.stations[i]!;
    const pts = this.points.get(this.hooks.me()) ?? 0;
    if (pts < this.price(s.kind)) {
      this.hooks.flash(`NOT ENOUGH POINTS (${this.price(s.kind)})`, 1.5);
      this.hooks.beep('error');
      return true;
    }
    if (s.kind !== 'ammo' && this.mine.has(s.kind)) {
      this.hooks.flash('YOU ALREADY HAVE THAT PERK', 1.5);
      return true;
    }
    if (this.hooks.inRoom() && !this.hooks.isHost()) this.hooks.send({ t: 'zb-buy', s: i });
    else this.buyBy(this.hooks.me(), i);
    return true;
  }

  /** Perks the local player holds (kept in step with the host's word). */
  private readonly mine = new Set<string>();

  /** Host: player `player` buys from station `i`, if they're there and can pay. */
  private buyBy(player: number, i: number): void {
    const s = this.bars.stations[i];
    const p = this.hooks.players().find((q) => q.player === player);
    if (!s || !p || !p.onFoot || p.at.distanceTo(s.at) > ECONOMY.buyDist + 1.5) return;
    const cost = this.price(s.kind);
    const have = this.points.get(player) ?? 0;
    const owned = this.perksOwned.get(player) ?? new Set<string>();
    if (have < cost || (s.kind !== 'ammo' && owned.has(s.kind))) return;
    this.points.set(player, have - cost);
    if (s.kind !== 'ammo') this.perksOwned.set(player, owned.add(s.kind));
    if (player === this.hooks.me()) this.gotItem(s.kind);
    else this.hooks.send({ t: 'zb-got', p: player, k: s.kind });
  }

  private gotItem(kind: 'ammo' | PerkId): void {
    if (kind !== 'ammo') this.mine.add(kind);
    this.hooks.got(kind);
    this.hooks.flash(kind === 'ammo' ? 'AMMO FILLED UP' : `${this.label(kind)}!`, 2);
    this.hooks.beep('lap');
  }

  /** The local player lost their perks (went down). */
  lostPerks(): void {
    this.mine.clear();
  }

  /** The opening next to the local player that could take a board, or −1 (for the prompt). */
  repairSpot(at: Vector3): number {
    return this.active ? this.bars.repairable(at) : -1;
  }

  /**
   * The local player pressed repair at `at`. Returns true if there was a
   * barricade to repair (so the button does nothing else).
   */
  tryRepair(at: Vector3): boolean {
    const i = this.repairSpot(at);
    if (i < 0) return false;
    if (this.repairIn > 0) return true;
    this.repairIn = BARRICADES.repairGap;
    this.hooks.beep('gate');
    if (this.hooks.inRoom() && !this.hooks.isHost()) this.hooks.send({ t: 'zb-r', o: i });
    else this.repairBy(this.hooks.me(), i);
    return true;
  }

  /** Host: player `player` nails a board onto opening `i`. */
  private repairBy(player: number, i: number): void {
    const now = performance.now();
    if (now - (this.lastRepair.get(player) ?? 0) < BARRICADES.repairGap * 900) return;
    this.lastRepair.set(player, now);
    if (!this.bars.repair(i)) return;
    const paid = this.paidRepairs.get(player) ?? 0;
    if (paid < BARRICADES.paidRepairsPerRound) {
      this.paidRepairs.set(player, paid + 1);
      this.addPoints(player, ZOMBIES.points.repair);
    }
  }

  /** Expose the townsperson nearest `at` (debug); with `turn`, make them turn now. */
  debugInfect(at: Vector3, turn = false): void {
    if (!this.active || (this.hooks.inRoom() && !this.hooks.isHost())) return;
    let best = -1;
    let bd = 60;
    this.hooks.people().forEach((p, i) => {
      if (!this.outbreak.eligible(p) || !p.alive || p.reserve) return;
      const d = p.at.distanceTo(at);
      if (d < bd && this.outbreak.stateOf(i) !== NState.Turned) {
        bd = d;
        best = i;
      }
    });
    if (best < 0) {
      this.hooks.flash('NOBODY NEAR TO INFECT', 1.5);
      return;
    }
    if (turn) this.outbreak.turnNow(best);
    else this.outbreak.expose(best);
    this.hooks.flash(turn ? 'DEBUG: TURNING NOW' : 'DEBUG: EXPOSED', 1.5);
  }

  /** Kill every zombie now. */
  debugKillAll(): void {
    if (!this.active || (this.hooks.inRoom() && !this.hooks.isHost())) return;
    for (const z of [...this.zombies.values()]) this.kill(this.hooks.me(), z, z.pos.clone().add(tmp.set(0, 1, 2)));
    this.hitBudget.clear();
  }
}

function turnTowards(from: number, to: number, maxStep: number): number {
  const diff = ((to - from + 540) % 360) - 180;
  return from + Math.max(-maxStep, Math.min(maxStep, diff));
}

/** A short name for an objective on the big map (the full sentence is on screen). */
function mapLabel(label: string): string {
  const pick: [string, string][] = [
    ['FIND CLUES', 'CLUE'],
    ['RESCU', 'SCIENTIST'],
    ['RESTOR', 'GENERATOR'],
    ['RESTART', 'GENERATOR'],
    ['GRAB THE LIVE', 'SAMPLE'],
    ['HUNT THE CARRIER', 'CARRIER'],
    ['HOLD THE LAB', 'LAB'],
    ['TAKE THE PARTS', 'LAB'],
    ['RELEASE', 'CURE'],
    ['FIND PATIENT', 'PATIENT ZERO?'],
  ];
  return pick.find(([k]) => label.startsWith(k))?.[1] ?? label;
}
