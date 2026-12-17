import {
  AdditiveBlending,
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  SphereGeometry,
  Vector3,
  type Scene,
} from 'three';
import type { Message } from '../net/room';
import { SAFE_HOUSES } from '../world/layout';
import { distanceToRoad } from '../world/roads';
import { terrainHeight } from '../world/terrain';
import { OBJECTIVE } from './config';
import { animateScientist, buildScientist } from './scientist';
import { DISTRICTS } from './districts';
import type { ZPlayer } from './horde';
import { CARRIER, CRAWLER, PATIENT_ZERO, SHAMBLER, type ZombieType } from './types';
import type { Zombie } from './zombie';

/** What the objective needs from the horde. */
export interface ObjectiveHooks {
  scene: Scene;
  players(): ZPlayer[];
  floorBelow(at: Vector3): number;
  /** Host or solo. */
  authority(): boolean;
  inRoom(): boolean;
  send(msg: Message): void;
  flash(text: string, seconds?: number): void;
  beep(kind: 'arm' | 'disarm' | 'gate' | 'lap' | 'error'): void;
  /** Host: put a zombie of this type right here (no spawn rules). */
  spawnAt(type: ZombieType, at: Vector3): Zombie | null;
  /** Host: send this many more zombies at `near`, whatever the round is doing. */
  extra(n: number, near: Vector3): void;
  /** Host: points to every player. */
  reward(n: number): void;
  /** The district the outbreak started in. */
  source(): number;
  /** Host: the cure is out: the run is won. */
  win(): void;
  /** Patient Zero fell here: the victory cutscene (which releases the cure and ends the run). */
  victory(at: Vector3): void;
}

/** The stages, in order. */
export const enum Stage {
  Investigate = 0,
  Gather = 1,
  Synthesise = 2,
  Resolve = 3,
}

type Kind = 'scientist' | 'generator' | 'carrier';
const KINDS: Kind[] = ['scientist', 'generator', 'carrier'];

interface Component {
  kind: Kind;
  district: number;
  at: Vector3;
  done: boolean;
  /** 0–1 (scientist and generator). */
  prog: number;
}

const CLUE_TEXT = ['A TORN HOSPITAL WRISTBAND', 'A COURIER LOG, STAMPED URGENT', 'A CRACKED SAMPLE VIAL'];
const STAGE_NAME = ['INVESTIGATE', 'GATHER THE CURE', 'MAKE THE CURE', 'END IT'];
/** Marker colours: clue, scientist, generator, carrier / sample, lab, source, canister. */
const COLOURS = { clue: 0xffb030, scientist: 0x6fe3ff, generator: 0xffe14a, carrier: 0xff4d4d, sample: 0x9dff3a, lab: 0x4dff88, source: 0xff3dff, canister: 0xffffff };

/**
 * The way to end the outbreak (zombie mode, phase 6), shared by the team.
 *
 * 1. Investigate: three clues lie in three random safe houses (each with a
 *    small nest that wakes as you come near). Find all three and the trail
 *    leads to the district the outbreak started in.
 * 2. Gather three cure components, each in a different random district:
 *    rescue a scientist (stay with them), restore power to a clinic
 *    generator (stay with it), and kill the Carrier for a live sample.
 * 3. Make the cure: hold the lab (a random safe house) while it's made, with
 *    waves coming at it.
 * 4. End it: Patient Zero rises in the source district. Kill it, pick up the
 *    cure canister it drops, and the cure is released: the run is won.
 *
 * The host decides everything and sends it in the horde's snapshot; guests
 * only draw the markers. Every step is reached by walking up to it (no button).
 */
export class Objective {
  stage = Stage.Investigate;
  /** The clues (positions) and which are found (bits). */
  readonly clues: Vector3[] = [];
  private clueHouse: number[] = [];
  clueGot = 0;
  private nests = 0;
  readonly comps: Component[] = [];
  private carrierId = -1;
  private sample: Vector3 | null = null;
  private lab = 0;
  readonly labAt = new Vector3();
  labProg = 0;
  private labIn = 0;
  private bossUp = false;
  bossId = -1;
  private canister: Vector3 | null = null;
  private spin = 0;

  // Markers (built once, shown as needed).
  private readonly root = new Group();
  private readonly beams: Mesh[] = [];
  private readonly items: Mesh[] = [];
  private readonly scientist = new Group();
  private readonly generator = new Group();
  private readonly genLight: Mesh;

  constructor(private readonly hooks: ObjectiveHooks) {
    const beamGeo = new CylinderGeometry(0.35, 0.35, 70, 12, 1, true);
    beamGeo.translate(0, 35, 0);
    const itemGeo = new OctahedronGeometry(0.28);
    for (let i = 0; i < 9; i++) {
      const b = new Mesh(beamGeo, new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, blending: AdditiveBlending, depthWrite: false }));
      b.renderOrder = 5;
      this.beams.push(b);
      const it = new Mesh(itemGeo, new MeshBasicMaterial({ color: 0xffffff }));
      this.items.push(it);
      this.root.add(b, it);
    }
    const dark = new MeshStandardMaterial({ color: 0x23252b, roughness: 0.8 });
    // The stranded mad scientist (see scientist.ts).
    this.scientist.add(buildScientist());
    // A clinic's backup generator: a grey box with a hazard stripe and a lamp that lights when it runs.
    const grey = new MeshStandardMaterial({ color: 0x5d646b, roughness: 0.6, metalness: 0.4 });
    const stripe = new MeshStandardMaterial({ color: 0xe8c21a, roughness: 0.6 });
    const box = new Mesh(new BoxGeometry(1.6, 1.1, 0.9), grey);
    box.position.y = 0.55;
    const band = new Mesh(new BoxGeometry(1.62, 0.12, 0.92), stripe);
    band.position.y = 0.85;
    const pipe = new Mesh(new CylinderGeometry(0.06, 0.06, 0.5, 8), dark);
    pipe.position.set(0.55, 1.3, 0.2);
    this.genLight = new Mesh(new SphereGeometry(0.09, 10, 8), new MeshBasicMaterial({ color: 0x441111 }));
    this.genLight.position.set(-0.5, 1.15, 0.3);
    this.generator.add(box, band, pipe, this.genLight);
    this.root.add(this.scientist, this.generator);
    this.root.visible = false;
    hooks.scene.add(this.root);
  }

  // ---- Setting up (host) -----------------------------------------------------

  /** Host or solo: a fresh objective with random places. */
  start(): void {
    this.reset();
    const houses = shuffle(SAFE_HOUSES.map((_, i) => i));
    this.lab = houses[0]!;
    this.clueHouse = houses.slice(1, 4);
    for (const h of this.clueHouse) {
      const s = SAFE_HOUSES[h]!;
      // Just inside, in the living room.
      const at = new Vector3(s.x, 0, s.z);
      at.y = this.hooks.floorBelow(new Vector3(at.x, terrainHeight(at.x, at.z) + 2.2, at.z));
      this.clues.push(at);
    }
    const lab = SAFE_HOUSES[this.lab]!;
    this.labAt.set(lab.x, this.hooks.floorBelow(new Vector3(lab.x, terrainHeight(lab.x, lab.z) + 2.2, lab.z)), lab.z);
    const districts = shuffle(DISTRICTS.map((_, i) => i)).slice(0, 3);
    shuffle([...KINDS]).forEach((kind, k) => {
      const d = districts[k]!;
      this.comps.push({ kind, district: d, at: this.openSpot(d), done: false, prog: 0 });
    });
    this.root.visible = true;
  }

  /** Clear back to nothing (the run ended). */
  reset(): void {
    this.stage = Stage.Investigate;
    this.clues.length = 0;
    this.clueHouse = [];
    this.clueGot = 0;
    this.nests = 0;
    this.comps.length = 0;
    this.carrierId = -1;
    this.sample = null;
    this.labProg = 0;
    this.labIn = OBJECTIVE.labGap;
    this.bossUp = false;
    this.bossId = -1;
    this.canister = null;
    this.root.visible = false;
  }

  /** Somewhere on open ground (not on a roof or in a building) near district `d`'s middle. */
  private openSpot(d: number): Vector3 {
    const c = DISTRICTS[d]!;
    for (let k = 0; k < 80; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = c.radius * (0.15 + Math.random() * 0.45);
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      // Most tries: just off a road (easy to reach, not behind a garden fence).
      const road = distanceToRoad(x, z);
      if (k < 60 && (road < 0.5 || road > 4)) continue;
      const g = terrainHeight(x, z);
      const f = this.hooks.floorBelow(new Vector3(x, g + 40, z));
      if (f - g < 0.5) return new Vector3(x, Math.max(f, g), z);
    }
    return new Vector3(c.x, terrainHeight(c.x, c.z), c.z);
  }

  // ---- Every frame -------------------------------------------------------------

  /** Host: check who's where and move the objective on. */
  hostTick(dt: number, players: ZPlayer[]): void {
    const near = (at: Vector3, r: number) => players.some((p) => p.onFoot && Math.hypot(p.at.x - at.x, p.at.z - at.z) < r && Math.abs(p.at.y - at.y) < 2.5);
    const nearAny = (at: Vector3, r: number) => players.some((p) => Math.hypot(p.at.x - at.x, p.at.z - at.z) < r);
    const O = OBJECTIVE;
    switch (this.stage) {
      case Stage.Investigate:
        this.clues.forEach((c, i) => {
          if (this.clueGot & (1 << i)) return;
          // The nest in that house wakes as someone comes near.
          if (!(this.nests & (1 << i)) && nearAny(c, O.nestDist)) {
            this.nests |= 1 << i;
            for (let k = 0; k < O.nestZombies; k++) this.hooks.spawnAt(nextNest(k), c.clone().add(new Vector3((k - 0.5) * 1.6, 0, 1.2)));
          }
          if (near(c, O.clueDist)) {
            this.clueGot |= 1 << i;
            const n = countBits(this.clueGot);
            this.hooks.reward(O.points.clue);
            this.tell(`CLUE ${n}/3: ${CLUE_TEXT[i]}`, 3);
            if (n === 3) {
              this.stage = Stage.Gather;
              this.tell(`THE TRAIL LEADS TO ${DISTRICTS[this.hooks.source()]!.name.toUpperCase()} · NOW GATHER THE CURE`, 4);
            }
          }
        });
        break;
      case Stage.Gather:
        for (const c of this.comps) {
          if (c.done) continue;
          if (c.kind === 'scientist' || c.kind === 'generator') {
            if (near(c.at, O.holdDist)) {
              const was = c.prog;
              c.prog = Math.min(1, c.prog + dt / (c.kind === 'scientist' ? O.scientistTime : O.generatorTime));
              if (was === 0) this.tell(c.kind === 'scientist' ? 'STAY WITH THE SCIENTIST' : 'RESTARTING THE GENERATOR · STAY CLOSE', 2);
              if (c.prog >= 1) this.finishComp(c, c.kind === 'scientist' ? 'SCIENTIST RESCUED: RESEARCH NOTES' : 'POWER RESTORED: CLINIC DATA');
            }
          } else if (this.carrierId < 0 && !this.sample && nearAny(c.at, O.carrierWake)) {
            const z = this.hooks.spawnAt(CARRIER, c.at.clone());
            if (z) this.carrierId = z.id;
          } else if (this.sample && near(this.sample, O.pickDist)) {
            this.sample = null;
            this.finishComp(c, 'LIVE SAMPLE TAKEN');
          }
        }
        break;
      case Stage.Synthesise:
        if (near(this.labAt, O.labDist)) {
          const was = this.labProg;
          this.labProg = Math.min(1, this.labProg + dt / O.labTime);
          for (const q of [0.25, 0.5, 0.75]) if (was < q && this.labProg >= q) this.tell(`CURE ${q * 100}% MADE · HOLD THE LAB`, 2);
          this.labIn -= dt;
          if (this.labIn <= 0) {
            this.labIn = O.labGap;
            this.hooks.extra(O.labWave, this.labAt);
          }
          if (this.labProg >= 1) {
            this.stage = Stage.Resolve;
            this.hooks.reward(O.points.lab);
            this.tell(`THE CURE IS READY · END IT AT THE SOURCE IN ${DISTRICTS[this.hooks.source()]!.name.toUpperCase()}`, 4);
          }
        }
        break;
      case Stage.Resolve: {
        const src = this.sourceAt();
        if (!this.bossUp && nearAny(src, O.bossWake)) {
          const z = this.hooks.spawnAt(PATIENT_ZERO, this.openSpot(this.hooks.source()));
          if (z) {
            this.bossUp = true;
            this.bossId = z.id;
            z.maxHp = z.hp = Math.round(PATIENT_ZERO.health * (1 + O.bossPerExtraPlayer * (players.length - 1)));
          }
        }
        if (this.canister && near(this.canister, O.releaseDist)) {
          this.canister = null;
          this.hooks.reward(O.points.cure);
          this.hooks.win();
        }
        break;
      }
    }
  }

  private finishComp(c: Component, text: string): void {
    c.done = true;
    c.prog = 1;
    this.hooks.reward(OBJECTIVE.points.component);
    const n = this.comps.filter((q) => q.done).length;
    this.tell(`${text} (${n}/3)`, 3);
    if (n === 3) {
      this.stage = Stage.Synthesise;
      this.labIn = 4;
      this.tell(`ALL THREE · TAKE THEM TO THE LAB IN ${DISTRICTS[this.lab]!.name.toUpperCase()} AND HOLD IT`, 4);
    }
  }

  /** Host: a zombie died here (the Carrier drops its sample; Patient Zero, the cure canister). */
  died(z: Zombie): void {
    if (!this.hooks.authority()) return;
    if (z.id === this.carrierId) {
      this.carrierId = -1;
      this.sample = z.pos.clone();
      this.tell('THE CARRIER IS DOWN · GRAB THE SAMPLE', 3);
    }
    if (z.id === this.bossId) {
      this.bossId = -1;
      this.hooks.reward(OBJECTIVE.points.cure);
      this.hooks.victory(z.pos.clone());
    }
  }

  private tell(text: string, s: number): void {
    this.hooks.flash(text, s);
    this.hooks.beep('lap');
    if (this.hooks.inRoom()) this.hooks.send({ t: 'zb-fl', m: text, s });
  }

  private sourceAt(): Vector3 {
    const d = DISTRICTS[this.hooks.source()]!;
    return new Vector3(d.x, terrainHeight(d.x, d.z), d.z);
  }

  // ---- Network ---------------------------------------------------------------------

  /** Host: the objective for the snapshot. */
  snapshot(): unknown {
    const v = (p: Vector3 | null) => (p ? [r1(p.x), r1(p.y), r1(p.z)] : 0);
    return {
      s: this.stage,
      cg: this.clueGot,
      c: this.clues.flatMap((c) => [r1(c.x), r1(c.y), r1(c.z)]),
      k: this.comps.flatMap((c) => [KINDS.indexOf(c.kind), c.district, r1(c.at.x), r1(c.at.y), r1(c.at.z), c.done ? 1 : 0, Math.round(c.prog * 100)]),
      cr: this.carrierId >= 0 ? 1 : 0,
      sm: v(this.sample),
      lab: this.lab,
      la: [r1(this.labAt.x), r1(this.labAt.y), r1(this.labAt.z), Math.round(this.labProg * 1000)],
      b: this.bossUp ? 1 : 0,
      bi: this.bossId,
      cn: v(this.canister),
    };
  }

  /** Guest: the host's word on the objective. */
  apply(o: unknown): void {
    if (!o || typeof o !== 'object') return;
    const m = o as Record<string, unknown>;
    const nums = (a: unknown) => (Array.isArray(a) ? a.map(Number) : []);
    const vec = (a: unknown) => (Array.isArray(a) && a.length === 3 ? new Vector3(Number(a[0]), Number(a[1]), Number(a[2])) : null);
    this.stage = Math.max(0, Math.min(3, Number(m.s) || 0)) as Stage;
    this.clueGot = Number(m.cg) || 0;
    const c = nums(m.c);
    this.clues.length = 0;
    for (let i = 0; i + 2 < c.length; i += 3) this.clues.push(new Vector3(c[i], c[i + 1], c[i + 2]));
    const k = nums(m.k);
    this.comps.length = 0;
    for (let i = 0; i + 6 < k.length; i += 7)
      this.comps.push({ kind: KINDS[k[i]!] ?? 'scientist', district: k[i + 1]!, at: new Vector3(k[i + 2], k[i + 3], k[i + 4]), done: k[i + 5] === 1, prog: k[i + 6]! / 100 });
    this.carrierId = m.cr === 1 ? 0 : -1;
    this.sample = vec(m.sm);
    this.lab = Number(m.lab) || 0;
    const la = nums(m.la);
    if (la.length === 4) {
      this.labAt.set(la[0]!, la[1]!, la[2]!);
      this.labProg = la[3]! / 1000;
    }
    this.bossUp = m.b === 1;
    this.bossId = Number(m.bi);
    if (!Number.isFinite(this.bossId)) this.bossId = -1;
    this.canister = vec(m.cn);
    this.root.visible = true;
  }

  // ---- Screen -----------------------------------------------------------------------

  /** Where to go next (the nearest open step), for markers, the map and the OSD. */
  targets(): { at: Vector3; colour: number; label: string; item: 'gem' | 'scientist' | 'generator' | 'none' }[] {
    const out: { at: Vector3; colour: number; label: string; item: 'gem' | 'scientist' | 'generator' | 'none' }[] = [];
    switch (this.stage) {
      case Stage.Investigate:
        this.clues.forEach((c, i) => {
          if (!(this.clueGot & (1 << i))) out.push({ at: c, colour: COLOURS.clue, label: `FIND CLUES IN INFECTED HOUSES (${countBits(this.clueGot)}/3)`, item: 'gem' });
        });
        break;
      case Stage.Gather:
        for (const c of this.comps) {
          if (c.done) continue;
          const where = DISTRICTS[c.district]!.name.toUpperCase();
          if (c.kind === 'scientist') out.push({ at: c.at, colour: COLOURS.scientist, label: c.prog > 0 ? `RESCUING THE SCIENTIST ${Math.round(c.prog * 100)}%` : `RESCUE THE SCIENTIST IN ${where}`, item: 'scientist' });
          else if (c.kind === 'generator') out.push({ at: c.at, colour: COLOURS.generator, label: c.prog > 0 ? `RESTARTING THE GENERATOR ${Math.round(c.prog * 100)}%` : `RESTORE POWER TO THE CLINIC IN ${where}`, item: 'generator' });
          else if (this.sample) out.push({ at: this.sample, colour: COLOURS.sample, label: 'GRAB THE LIVE SAMPLE', item: 'gem' });
          else if (this.carrierId < 0) out.push({ at: c.at, colour: COLOURS.carrier, label: `HUNT THE CARRIER IN ${where}`, item: 'none' });
        }
        break;
      case Stage.Synthesise:
        out.push({ at: this.labAt, colour: COLOURS.lab, label: this.labProg > 0 ? `HOLD THE LAB · CURE ${Math.round(this.labProg * 100)}%` : `TAKE THE PARTS TO THE LAB IN ${DISTRICTS[this.lab]!.name.toUpperCase()}`, item: 'none' });
        break;
      case Stage.Resolve:
        if (this.canister) out.push({ at: this.canister, colour: COLOURS.canister, label: 'RELEASE THE CURE', item: 'gem' });
        else if (!this.bossUp) out.push({ at: this.sourceAt(), colour: COLOURS.source, label: `FIND PATIENT ZERO IN ${DISTRICTS[this.hooks.source()]!.name.toUpperCase()}`, item: 'none' });
        break;
    }
    return out;
  }

  /** The objective line for the OSD (nearest target and how far), or ''. */
  line(from: Vector3): string {
    const t = this.targets();
    if (t.length === 0) return this.stage === Stage.Resolve && this.bossUp ? 'KILL PATIENT ZERO' : '';
    let best = t[0]!;
    let bd = Infinity;
    for (const q of t) {
      const d = Math.hypot(q.at.x - from.x, q.at.z - from.z);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return `${STAGE_NAME[this.stage]}: ${best.label} · ${Math.round(bd)} M`;
  }

  /** Draw the markers (every machine). */
  draw(dt: number): void {
    if (!this.root.visible) return;
    this.spin += dt;
    const t = this.targets();
    let gen = false;
    let sci = false;
    this.beams.forEach((b, i) => {
      const q = t[i];
      const it = this.items[i]!;
      b.visible = !!q;
      it.visible = !!q && q.item === 'gem';
      if (!q) return;
      b.position.copy(q.at);
      (b.material as MeshBasicMaterial).color.setHex(q.colour);
      it.position.set(q.at.x, q.at.y + 1 + Math.sin(this.spin * 2 + i) * 0.12, q.at.z);
      it.rotation.y = this.spin * 1.5;
      (it.material as MeshBasicMaterial).color.setHex(q.colour);
      if (q.item === 'scientist') {
        sci = true;
        this.scientist.position.copy(q.at);
        const man = this.scientist.children[0];
        if (man) animateScientist(man as Group, this.spin);
        // He turns (shuffling round, not snapping) to face whoever's nearest.
        let best = Infinity;
        let want = this.scientist.rotation.y;
        for (const pl of this.hooks.players()) {
          const dx = pl.at.x - q.at.x;
          const dz = pl.at.z - q.at.z;
          const d = dx * dx + dz * dz;
          if (d < best && d > 0.01) {
            best = d;
            want = Math.atan2(dx, dz);
          }
        }
        let turn = want - this.scientist.rotation.y;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        this.scientist.rotation.y += turn * Math.min(1, dt * 3);
      }
      if (q.item === 'generator') {
        gen = true;
        this.generator.position.copy(q.at);
      }
    });
    // The generator stays (running) once it's fixed, and the scientist goes.
    const g = this.comps.find((c) => c.kind === 'generator');
    if (g && g.done) {
      gen = true;
      this.generator.position.copy(g.at);
    }
    this.scientist.visible = sci;
    this.generator.visible = gen && this.stage >= Stage.Gather;
    (this.genLight.material as MeshBasicMaterial).color.setHex(g?.done ? (Math.sin(this.spin * 8) > 0 ? 0x66ff66 : 0x228822) : g && g.prog > 0 ? 0xffaa22 : 0x441111);
  }

  /** Jump straight to a stage (debug): everything before it is counted done. */
  debugStage(n: number, near: Vector3): void {
    if (n > Stage.Investigate) {
      this.clueGot = 7;
      this.stage = Stage.Gather;
    }
    if (n > Stage.Gather) {
      for (const c of this.comps) c.done = true, (c.prog = 1);
      this.sample = null;
      this.stage = Stage.Synthesise;
    }
    if (n > Stage.Synthesise) {
      this.labProg = 1;
      this.stage = Stage.Resolve;
    }
    if (n > Stage.Resolve) {
      // Patient Zero beaten: the canister lands just ahead.
      this.bossUp = true;
      this.canister = near.clone();
    }
    this.tell(`DEBUG: OBJECTIVE STAGE ${Math.min(n, 4) + 1} · ${STAGE_NAME[Math.min(n, 3)]}`, 2);
  }
}

/** What wakes in a clue house: a Shambler, then a Crawler. */
function nextNest(k: number): ZombieType {
  return k === 0 ? SHAMBLER : CRAWLER;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function countBits(n: number): number {
  let c = 0;
  for (let i = 0; i < 3; i++) if (n & (1 << i)) c++;
  return c;
}

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
