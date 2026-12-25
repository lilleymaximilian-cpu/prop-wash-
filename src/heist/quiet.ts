import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, Quaternion, Sprite, SpriteMaterial, Vector3, type Object3D, type Scene } from 'three';
import type { Doors } from '../world/doors';
import { BANK } from '../world/layout';
import { terrainHeight } from '../world/terrain';
import { BANK_BASEMENT, BANK_FLOOR, bankPoint, bankPublic, inBank, type BankCamera, type BankProps } from '../world/structures/bank';
import type { Person } from '../strike/person';
import type { BankNav } from './bankNav';
import { HEIST } from './config';

/*
 * The bank while nobody knows it's being robbed: guards walking their beats
 * (different ones each time), looking and listening; the staff; the cameras
 * and the man watching them. Everyone has a sense of how sure they are of
 * what they've seen. A little: they stop and look. More: they walk over. Sure:
 * they shout and reach for the radio, and you've a few seconds to stop them.
 */

const DEG = Math.PI / 180;
const cfg = HEIST.quiet;
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;

/** What one of the players is up to, as far as anyone looking can tell. */
export interface Prowler {
  /** Their number in the room. */
  n: number;
  at: Vector3;
  eye: Vector3;
  look: Vector3;
  crouched: boolean;
  /** m/s over the floor. */
  speed: number;
  running: boolean;
  aiming: boolean;
  /** Fiddling with a lock, a keypad or a safe. */
  busy: boolean;
}

interface Watch {
  p: Person;
  role: 'walks' | 'door' | 'screens' | 'staff';
  /** How sure he is there's something wrong (0–1), and where. */
  sure: number;
  where: Vector3;
  mode: 'beat' | 'stare' | 'go' | 'search' | 'back' | 'radio';
  /** His round, the leg he's on, and the way to the end of it. */
  beat: Vector3[];
  leg: number;
  way: Vector3[];
  /** Seconds left of standing about. */
  wait: number;
  /** Which way he faces when he's standing (degrees), and where he belongs. */
  face: number;
  home: { at: Vector3; heading: number };
  /** Seconds till he's told everyone. */
  radio: number;
  why: string;
  /** Which player he's got his eye on (0: nobody). */
  who: number;
  alive: boolean;
  mark: Mark;
}

interface Eye {
  cam: BankCamera;
  at: Vector3;
  heading: number;
  /** Where in its swing it is (s). */
  t: number;
  turn: number;
  sure: number;
  who: number;
  broken: boolean;
  /** Seconds since it was, until someone's sent. */
  missed: number;
  mark: Mark;
  /** Frames till that's drawn again. */
  lay: number;
  /** What it can see, drawn on the floor. */
  patch: Mesh<BufferGeometry, MeshBasicMaterial>;
}

/** A diamond over something you've picked out, seen through walls. */
interface Mark {
  on: boolean;
  t: number;
  dot: Sprite;
}

const CALM = new Color(0xffffff);
const WARY = new Color(0xffb02e);
const SURE = new Color(0xff3b2e);
/** Slices in a camera's patch of floor. */
const SLICES = 18;
const MODES = ['beat', 'stare', 'go', 'search', 'back', 'radio'] as const;
const LED = { on: 0xff3a2a, wary: 0xffb02e, off: 0x1c1f22 } as const;

const to = new Vector3();
const head = new Vector3();
const chest = new Vector3();
const spot = new Vector3();
const UP = new Vector3(0, 1, 0);
const q = new Quaternion();

const place = (x: number, y: number, z: number): Vector3 => {
  const p = bankPoint(x, z);
  return new Vector3(p.x, terrainHeight(BANK.x, BANK.z) + y, p.z);
};

/** The rounds they might be walking tonight (bank frame), by where they start. */
const BEATS: Record<'hall' | 'corridor' | 'below', [number, number][][]> = {
  hall: [
    [[-13, -6.2], [4.8, -6.2]],
    [[-13, -8.4], [4.8, -8.4], [4.3, 0.2]],
    [[-5.5, -8.6], [4.6, -5.4], [-12.8, -5.8]],
  ],
  corridor: [
    [[-13, 2.9], [13.2, 2.9]],
    [[13.2, 2.9], [0, 3], [-0.6, 7.4], [-2, 2.9]],
    [[13, 2.9], [-9.6, 2.9], [-8.6, 6.4], [-9.6, 2.9]],
    [[-12.8, 2.9], [9.9, 2.9], [9.9, 0.3], [12.6, 2.9]],
  ],
  below: [
    [[0.6, -5], [0.6, 6]],
    [[3.4, 5.4], [-0.6, 3.6], [-0.6, -3.6], [3.6, -1.6]],
    [[0.6, -5], [3.4, 4.6], [-1.4, 5.6]],
    [[-0.8, 1], [6.2, -1], [3, 4.8]],
  ],
};

export interface QuietHooks {
  scene: Scene;
  doors: Doors;
  nav: BankNav;
  props: BankProps;
  sight: (from: Vector3, dir: Vector3, max: number) => number | null;
  moveDoor: (i: number, open: boolean) => void;
  /** A guard speaks up. */
  shout: (at: Vector3) => void;
  flash: (text: string, seconds?: number) => void;
}

/** For the arrows round the middle of the screen: which way (rad, 0 = ahead, + = right), how sure (0–1). */
export interface Notice {
  angle: number;
  sure: number;
}

export class Quiet {
  /** Anyone about to move and look. */
  on = false;
  private sharp = 1;
  private radioSec = 3;
  readonly watch: Watch[] = [];
  readonly eyes: Eye[];
  /** The cameras have been switched off at the desk. */
  camerasOff = false;
  private readonly bodies: { at: Vector3; seen: boolean }[] = [];
  private readonly marks: Sprite[] = [];
  /** The bank's inside doors, and those the guards have opened and will shut again. */
  private readonly inner: number[] = [];
  private readonly ajar = new Set<number>();
  /** Seconds till each player's next footstep might be heard. */
  private readonly step = new Map<number, number>();
  /** You've pulled a gun in front of the customers, and it's been seen: no more pretending. */
  heldUp = false;
  /** Someone's come through the ceiling: nobody takes them for a customer for a bit (s). */
  private dropped = 0;
  /** Following somebody else's copy of all this (see follow()): only drawn here, not decided. */
  private copy = false;

  constructor(private readonly h: QuietHooks) {
    this.eyes = h.props.cameras.map((cam, i) => {
      const a = place(...cam.at);
      const b = place(cam.to[0], cam.at[1], cam.to[1]);
      return { cam, at: a, heading: Math.atan2(b.x - a.x, -(b.z - a.z)) / DEG, t: rand(0, cfg.camera.cycleSec), turn: 0, sure: 0, who: 0, broken: false, missed: 0, mark: this.mark(0.012), patch: this.patch(a), lay: i };
    });
    for (let i = 0; i < h.doors.count; i++) {
      const c = h.doors.centre(i);
      if (inBank(c.x, c.z, 1) && !/BANK DOORS|VAULT DOOR|ROOF DOOR|BACK DOOR/.test(h.doors.name(i))) this.inner.push(i);
    }
    this.calm();
  }

  private mark(size: number): Mark {
    const dot = new Sprite(new SpriteMaterial({ color: CALM, rotation: Math.PI / 4, sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true, opacity: 0.9, toneMapped: false }));
    dot.scale.setScalar(size);
    dot.renderOrder = 20;
    dot.visible = false;
    this.marks.push(dot);
    this.h.scene.add(dot);
    return { on: false, t: 0, dot };
  }

  private patch(at: Vector3): Mesh<BufferGeometry, MeshBasicMaterial> {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array((SLICES + 2) * 3), 3));
    const index: number[] = [];
    for (let i = 0; i < SLICES; i++) index.push(0, i + 1, i + 2);
    g.setIndex(index);
    const m = new Mesh(g, new MeshBasicMaterial({ color: LED.on, transparent: true, opacity: 0.2, depthWrite: false, side: DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.frustumCulled = false;
    m.visible = false;
    m.renderOrder = 2;
    m.position.copy(at);
    this.h.scene.add(m);
    return m;
  }

  /** Lay a camera's patch: out to the walls, or as far as it can make you out. */
  private lay(e: Eye): void {
    const p = e.patch.geometry.getAttribute('position') as BufferAttribute;
    const down = this.h.sight(chest.copy(e.at).addScaledVector(spot.set(Math.sin(e.heading * DEG), 0, -Math.cos(e.heading * DEG)), 0.5), to.set(0, -1, 0), 14) ?? 3;
    e.patch.position.set(e.at.x, e.at.y - down + 0.025, e.at.z);
    const reach = cfg.camera.sees * this.sharp;
    head.copy(e.at).setY(e.patch.position.y + 1.25);
    for (let i = 0; i <= SLICES; i++) {
      const a = (e.heading + e.turn + cfg.camera.angle * ((i / SLICES) * 2 - 1)) * DEG;
      to.set(Math.sin(a), 0, -Math.cos(a));
      const d = this.h.sight(head, to, reach) ?? reach;
      p.setXYZ(i + 1, to.x * d, 0, to.z * d);
    }
    p.needsUpdate = true;
  }

  /** The shift starts. `staffed`: everyone who works here; `faces`: those of them who aren't guards. */
  begin(staffed: Person[], level: { sharp: number; radioSec: number }, copy = false): void {
    this.end();
    this.on = true;
    this.copy = copy;
    this.sharp = level.sharp;
    this.radioSec = level.radioSec;
    this.camerasOff = false;
    this.bodies.length = 0;
    this.dropped = 0;
    this.heldUp = false;
    for (const p of staffed) {
      const post = p.post;
      if ((post.kind !== 'guard' && post.kind !== 'patrol') || (!p.alive && !copy)) continue;
      const staff = post.wear === 'teller' || post.wear === 'manager';
      if (post.wear !== 'security' && !staff) continue;
      const at = p.at.clone();
      const sits = post.kind === 'guard' && post.act === 'sit';
      const role = staff ? 'staff' : post.kind === 'patrol' ? 'walks' : sits ? 'screens' : 'door';
      const w: Watch = {
        p, role, sure: 0, where: at.clone(), mode: 'beat', beat: [], leg: 0, way: [], wait: rand(0, 3),
        face: p.facing, home: { at: at.clone(), heading: p.facing }, radio: 0, why: '', who: 0, alive: true, mark: this.mark(0.016),
      };
      if (role !== 'staff') p.staged = sits ? 'sit' : 'idle';
      if (role === 'walks') {
        const low = at.y < terrainHeight(BANK.x, BANK.z) - 1;
        const kind = low ? 'below' : BANK.z - at.z < 0 ? 'hall' : 'corridor';
        const all = BEATS[kind];
        w.beat = all[Math.floor(Math.random() * all.length)]!.map(([x, z]) => place(x, low ? BANK_BASEMENT : BANK_FLOOR, z));
        if (Math.random() < 0.5) w.beat.reverse();
        w.leg = Math.floor(Math.random() * w.beat.length);
      }
      this.watch.push(w);
    }
    for (const e of this.eyes) {
      e.t = rand(0, cfg.camera.cycleSec);
      e.sure = e.missed = 0;
      e.broken = false;
      e.cam.beam.visible = true;
      e.cam.led.color.setHex(LED.on);
    }
  }

  /** Over (the alarm's gone, or the bank's back to normal): nobody's led about any more. */
  end(): void {
    this.on = false;
    for (const w of this.watch) w.p.staged = null;
    this.watch.length = 0;
    for (const m of this.marks) m.visible = false;
    for (const e of this.eyes) {
      e.mark.on = false;
      e.mark.t = 0;
      e.patch.visible = false;
      e.cam.beam.visible = false;
    }
    // (The guards' marks go with them; the cameras keep theirs.)
    const keep = new Set(this.eyes.map((e) => e.mark.dot));
    for (const m of this.marks.splice(0)) {
      if (keep.has(m)) this.marks.push(m);
      else {
        this.h.scene.remove(m);
        m.material.dispose();
      }
    }
  }

  /** Every camera mended and looking about its business. */
  calm(): void {
    this.camerasOff = false;
    for (const e of this.eyes) {
      e.broken = false;
      e.sure = 0;
      e.cam.head.quaternion.identity();
      e.cam.led.color.setHex(LED.on);
      e.cam.beam.visible = false;
    }
  }

  /** The guard on the screens is at them, and there's something on them. */
  get watched(): boolean {
    return !this.camerasOff && this.watch.some((w) => w.role === 'screens' && w.alive && (w.mode === 'beat' || w.mode === 'stare'));
  }

  /** Someone's got you, and is telling the rest: how long till he has (s), or null. */
  get calling(): { left: number; staff: boolean } | null {
    let best: Watch | null = null;
    for (const w of this.watch) if (w.alive && w.mode === 'radio' && (!best || w.radio < best.radio)) best = w;
    return best ? { left: best.radio, staff: best.role === 'staff' } : null;
  }

  /** Where whoever's calling it in is. */
  get caller(): Vector3 | null {
    let best: Watch | null = null;
    for (const w of this.watch) if (w.alive && w.mode === 'radio' && (!best || w.radio < best.radio)) best = w;
    return best?.p.at ?? null;
  }

  /** The most anyone suspects (0–1). */
  get tension(): number {
    let k = 0;
    for (const w of this.watch) if (w.alive) k = Math.max(k, w.sure);
    if (this.watched) for (const e of this.eyes) k = Math.max(k, e.sure);
    return k;
  }

  /** What you've spotted so far. */
  get cased(): { guards: number; of: number; cameras: number; eyes: number } {
    const g = this.watch.filter((w) => w.role !== 'staff');
    return { guards: g.filter((w) => w.mark.on).length, of: g.length, cameras: this.eyes.filter((e) => e.mark.on).length, eyes: this.eyes.length };
  }

  /** Who's noticing, and which way from where you look. */
  notices(me: number, you: { at: Vector3; look: Vector3 }): Notice[] {
    const out: Notice[] = [];
    const yaw = Math.atan2(you.look.x, -you.look.z);
    const add = (at: Vector3, sure: number) => {
      const a = Math.atan2(at.x - you.at.x, -(at.z - you.at.z)) - yaw;
      out.push({ angle: Math.atan2(Math.sin(a), Math.cos(a)), sure });
    };
    for (const w of this.watch) if (w.alive && w.sure > 0.06 && (!w.who || w.who === me)) add(w.p.at, w.mode === 'radio' ? 1 : w.sure);
    if (this.watched) for (const e of this.eyes) if (!e.broken && e.sure > 0.06 && (!e.who || e.who === me)) add(e.at, e.sure);
    return out.sort((a, b) => b.sure - a.sure).slice(0, 5);
  }

  /** The guard whose back you're at, near enough to grab. */
  behind(you: { at: Vector3 }): boolean {
    return this.watch.some((w) => {
      if (!w.alive || w.role === 'staff' || w.mode === 'radio' || Math.abs(w.p.at.y - you.at.y) > 1) return false;
      const [dx, dz] = [you.at.x - w.p.at.x, you.at.z - w.p.at.z];
      const d = Math.hypot(dx, dz);
      return d < 1.7 && Math.abs(wrap(Math.atan2(dx, -dz) / DEG - w.p.facing)) > 85;
    });
  }

  // ------------------------------------------------------------ what gives you away

  /** A noise at `from` that carries `reach` metres: whoever hears it comes to look. */
  hear(from: Vector3, reach: number, by = 0): void {
    for (const w of this.watch) {
      if (!w.alive || w.role === 'staff' || w.mode === 'radio') continue;
      const dy = Math.abs(w.p.at.y - from.y);
      let d = Math.hypot(w.p.at.x - from.x, w.p.at.z - from.z) + (dy > 2 ? dy * 2.5 : 0);
      // Muffled by a wall or a shut door.
      if (d < reach && d > 1.5 && !this.clear(w.p.chest(head), chest.copy(from).setY(from.y + 1))) d *= 1.7;
      if (d > reach) continue;
      w.sure = Math.max(w.sure, 0.4);
      w.who = by;
      this.look(w, from);
    }
  }

  /** A pane's gone in. */
  broke(at: Vector3): void {
    this.hear(at, cfg.hear.glass);
    if (at.y > terrainHeight(BANK.x, BANK.z) + 7) this.dropped = 6;
  }

  /** Did a shot along there hit a camera? Which one (and see smash()), or −1. */
  shot(from: Vector3, dir: Vector3, reach: number): number {
    for (const [i, e] of this.eyes.entries()) {
      if (e.broken) continue;
      to.copy(e.at).sub(from);
      const along = to.dot(dir);
      if (along < 0 || along > reach + 0.6 || to.addScaledVector(dir, -along).lengthSq() > 0.24 ** 2) continue;
      this.smash(i);
      return i;
    }
    return -1;
  }

  /** That camera's had it. */
  smash(i: number): void {
    const e = this.eyes[i];
    if (!e || e.broken) return;
    e.broken = true;
    e.missed = 0;
    e.sure = 0;
    e.cam.led.color.setHex(LED.off);
    e.cam.beam.visible = e.patch.visible = false;
    // Nose down, round the way it was looking.
    const a = (e.heading + e.turn) * DEG;
    e.cam.head.quaternion.setFromAxisAngle(spot.set(Math.cos(a), 0, Math.sin(a)), -0.85).multiply(q.setFromAxisAngle(UP, -e.turn * DEG));
  }

  // ------------------------------------------------------------ every frame

  /** `crew`: whoever's there to be caught (nobody, once they've all gone); `me`: the one who's looking at the screen. Returns why the alarm's going off, if it is. */
  update(dt: number, crew: readonly Prowler[], me: Prowler | null): string | null {
    if (!this.on) return null;
    this.dropped = Math.max(0, this.dropped - dt);
    const bad = crew.map((you) => this.wrong(you));
    if (!this.copy) crew.forEach((you, i) => {
      const step = (this.step.get(you.n) ?? 0) - dt;
      this.step.set(you.n, step);
      if (!bad[i] || you.crouched || step > 0 || !inBank(you.at.x, you.at.z)) return;
      this.step.set(you.n, 0.3);
      if (you.running) this.hear(you.at, cfg.hear.run, you.n);
      else if (you.speed > 1) this.hear(you.at, cfg.hear.walk, you.n);
    });
    let alarm: string | null = null;
    for (const w of this.watch) {
      if (w.alive && !w.p.alive) this.fell(w);
      if (!w.alive) continue;
      if (this.copy) {
        if (w.mode === 'radio') w.radio = Math.max(0, w.radio - dt);
      } else {
        if (crew.length) this.sees(w, crew, bad, dt);
        if (w.mode === 'radio' && (w.radio -= dt) <= 0) alarm = w.why;
        if (w.role !== 'staff') this.act(w, dt, crew);
      }
      this.show(w.mark, w.p.chest(spot).setY(spot.y + 0.85), w.mode === 'radio' ? 1 : w.sure, me, dt, w.role !== 'staff');
    }
    this.cameras(dt, crew, bad, me);
    if (!this.copy) this.shutDoors(crew);
    return alarm;
  }

  /** For the others in the room: what everyone's thinking, and what the cameras are doing. */
  pack(): { w: number[][]; e: number[][]; o: number; h: number } {
    return {
      w: this.watch.map((w) => [Math.round(w.sure * 100), MODES.indexOf(w.mode), Math.round(w.radio * 10), w.who]),
      e: this.eyes.map((e) => [Math.round((e.t % cfg.camera.cycleSec) * 10), Math.round(e.sure * 100), e.who, e.broken ? 1 : 0]),
      o: this.camerasOff ? 1 : 0,
      h: this.dropped > 0 ? 1 : 0,
    };
  }

  /** Somebody else's running it: this is how it stands. */
  follow(s: ReturnType<Quiet['pack']>): void {
    if (!this.copy) return;
    this.camerasOff = s.o === 1;
    this.dropped = s.h === 1 ? 1 : 0;
    s.w.forEach(([sure = 0, mode = 0, radio = 0, who = 0], i) => {
      const w = this.watch[i];
      if (!w) return;
      w.sure = sure / 100;
      w.mode = MODES[mode] ?? 'beat';
      w.radio = radio / 10;
      w.who = who;
      if (w.mode === 'radio') w.mark.on = true;
    });
    s.e.forEach(([t = 0, sure = 0, who = 0, broken = 0], i) => {
      const e = this.eyes[i];
      if (!e) return;
      if (broken) return this.smash(i);
      const c = cfg.camera.cycleSec;
      const off = (((t / 10 - e.t) % c) + c * 1.5) % c - c / 2;
      if (Math.abs(off) > 0.35) e.t += off;
      e.sure = sure / 100;
      e.who = who;
    });
  }

  /** How bad you look: 0 a customer, 1 somewhere you shouldn't be, 2 with a gun out. */
  private wrong(you: Prowler): number {
    if (you.aiming) return 2;
    if (you.busy || this.dropped > 0) return 1;
    return this.open(you.at) ? 0 : 1;
  }
  /** Is that somewhere customers go? */
  private open(at: Vector3): boolean {
    return bankPublic(BANK.x - at.x, at.y - terrainHeight(BANK.x, BANK.z), BANK.z - at.z);
  }
  /** Would you be fine to stand here? */
  allowed(you: Prowler): boolean {
    return this.wrong(you) === 0;
  }

  private clear(a: Vector3, b: Vector3): boolean {
    to.copy(b).sub(a);
    const d = to.length();
    return d < 0.3 || this.h.sight(a, to.divideScalar(d), d - 0.25) === null;
  }

  private fell(w: Watch): void {
    w.alive = false;
    w.mark.dot.visible = false;
    this.bodies.push({ at: w.p.at.clone(), seen: false });
    this.hear(w.p.at, 3.5);
    if (w.role !== 'staff' && !this.copy) this.h.flash(w.mode === 'radio' ? 'GUARD DOWN\nNOBODY HEARD HIM' : 'GUARD DOWN', 1.8);
  }

  /** Someone else's been hurt here. */
  hurt(at: Vector3): void {
    this.bodies.push({ at: at.clone(), seen: false });
  }

  private sees(w: Watch, crew: readonly Prowler[], bad: readonly number[], dt: number): void {
    if (w.mode === 'radio') return;
    const g = cfg.guard;
    const range = g.sees * this.sharp;
    w.p.chest(head);
    head.y += 0.25;
    const facing = w.p.facing;
    const spots = (at: Vector3, angle: number, near: number): number => {
      const d = Math.hypot(at.x - head.x, at.z - head.z);
      if (d > range || Math.abs(at.y - w.p.at.y) > 3.2) return -1;
      if (d > near && Math.abs(wrap(Math.atan2(at.x - head.x, -(at.z - head.z)) / DEG - facing)) > angle) return -1;
      return d;
    };
    // A body on the floor.
    for (const b of this.bodies) {
      const d = spots(b.at, g.angle, w.role === 'staff' ? 0 : g.near);
      if (d < 0 || d > 10 || !this.clear(head, chest.copy(b.at).setY(b.at.y + 0.35))) continue;
      w.sure = 1;
      this.raise(w, b.at, w.role === 'staff' ? 'SOMEONE’S FOUND A BODY' : 'A GUARD’S FOUND A BODY');
      return;
    }
    // Whichever of them he'd be sure of soonest.
    let you: Prowler | null = null;
    let wrong = 0;
    let sec = Infinity;
    crew.forEach((c, i) => {
      if (!bad[i]) return;
      // Right behind them: a guard feels you there unless you're down low; the staff don't.
      const seen = spots(c.at, g.angle, w.role === 'staff' ? 0 : c.crouched ? 0.55 : g.near);
      if (seen < 0) return;
      let s = g.sureNear + (g.sureFar - g.sureNear) * Math.min(1, seen / range);
      if (c.crouched) s *= cfg.crouched;
      if (w.role === 'staff') s *= cfg.staff;
      if (bad[i]! > 1) s *= cfg.armed;
      if (s >= sec || !this.clear(head, chest.copy(c.at).setY(c.at.y + (c.crouched ? 0.7 : 1.3)))) return;
      you = c;
      sec = s;
      wrong = bad[i]!;
    });
    const got = you as Prowler | null;
    if (!got) {
      if (w.mode === 'beat') w.sure = Math.max(0, w.sure - dt * 0.14);
      return;
    }
    w.who = got.n;
    w.sure = Math.min(1, w.sure + (dt * this.sharp) / sec);
    w.where.copy(got.at);
    if (w.sure >= 1 && wrong > 1 && this.open(got.at)) this.heldUp = true;
    else if (w.sure >= 1) this.raise(w, got.at, w.role === 'staff' ? 'THE STAFF HAVE HIT THE ALARM' : 'A GUARD’S CALLED IT IN');
    else if (w.role !== 'staff' && w.sure > 0.3) this.look(w, got.at);
  }

  /** Stop, and look over there. */
  private look(w: Watch, at: Vector3): void {
    w.where.copy(at);
    if (w.mode === 'stare' || w.mode === 'radio') return;
    if (w.mode === 'go') {
      // Already on the way: go where it's got to.
      if (w.way.length && w.way[w.way.length - 1]!.distanceTo(at) > 2) w.way = this.h.nav.route(w.p.at, at) ?? w.way;
      return;
    }
    w.mode = 'stare';
    w.wait = 1.1;
  }

  private raise(w: Watch, at: Vector3, why: string): void {
    if (w.mode === 'radio') return;
    w.mode = 'radio';
    w.radio = this.radioSec;
    w.why = why;
    w.where.copy(at);
    w.mark.on = true;
    this.h.shout(w.p.at);
  }

  private act(w: Watch, dt: number, crew: readonly Prowler[]): void {
    const p = w.p;
    const g = cfg.guard;
    const toward = (at: Vector3): number => Math.atan2(at.x - p.at.x, -(at.z - p.at.z)) / DEG;
    p.staged = w.mode === 'radio' ? 'call' : w.role === 'screens' && w.mode === 'beat' && p.at.distanceTo(w.home.at) < 0.2 ? 'sit' : 'idle';
    switch (w.mode) {
      case 'radio':
        w.face = toward(crew.find((c) => c.n === w.who)?.at ?? w.where);
        break;
      case 'stare':
        w.face = toward(w.where);
        if ((w.wait -= dt) > 0) break;
        w.way = this.h.nav.route(p.at, w.where) ?? [];
        // The man on the screens and the one on the door only get up if they're sure enough.
        if (!w.way.length || (w.role !== 'walks' && w.sure < 0.55)) {
          w.mode = 'search';
          w.wait = 2.5;
        } else w.mode = 'go';
        break;
      case 'go':
        if (!this.walk(w, dt, g.hurry)) break;
        w.mode = 'search';
        w.wait = g.searchSec;
        break;
      case 'search':
        w.face += Math.sin(w.wait * 1.3) * 95 * dt;
        w.sure = Math.max(0, w.sure - dt * 0.09);
        if ((w.wait -= dt) > 0) break;
        w.way = this.h.nav.route(p.at, w.role === 'walks' ? w.beat[w.leg]! : w.home.at) ?? [];
        w.mode = 'back';
        break;
      case 'back':
        w.sure = Math.max(0, w.sure - dt * 0.12);
        if (!this.walk(w, dt, g.walk)) break;
        w.mode = 'beat';
        w.wait = 1.5;
        if (w.role !== 'walks') {
          // Back exactly where he belongs.
          p.stage(w.home.at.x, w.home.at.y, w.home.at.z, p.facing, 0);
          w.face = w.home.heading;
        }
        break;
      default:
        if (w.role !== 'walks') {
          w.face = w.home.heading + (w.role === 'door' ? Math.sin(performance.now() / 2600) * 38 : 0);
          break;
        }
        if (w.wait > 0) {
          w.wait -= dt;
          w.face += Math.sin(w.wait * 1.1) * 55 * dt;
          if (w.wait <= 0) {
            w.leg = (w.leg + 1) % w.beat.length;
            w.way = this.h.nav.route(p.at, w.beat[w.leg]!) ?? [];
          }
        } else if (this.walk(w, dt, g.walk)) w.wait = rand(g.stops[0], g.stops[1]);
    }
    if (w.mode !== 'go' && w.mode !== 'back' && !(w.mode === 'beat' && w.role === 'walks' && w.wait <= 0)) {
      const turn = wrap(w.face - p.facing);
      p.stage(p.at.x, p.at.y, p.at.z, p.facing + Math.sign(turn) * Math.min(Math.abs(turn), 260 * dt), 0);
    }
  }

  /** A step along his way. True when he's there. */
  private walk(w: Watch, dt: number, speed: number): boolean {
    const p = w.p;
    while (w.way.length && Math.hypot(w.way[0]!.x - p.at.x, w.way[0]!.z - p.at.z) < 0.2) w.way.shift();
    const next = w.way[0];
    if (!next) {
      w.face = p.facing;
      return true;
    }
    const dx = next.x - p.at.x;
    const dz = next.z - p.at.z;
    const gap = Math.hypot(dx, dz);
    const step = Math.min(gap, speed * dt);
    const want = Math.atan2(dx, -dz) / DEG;
    const turn = wrap(want - p.facing);
    // Doors in the way.
    for (const i of this.inner) {
      if (this.h.doors.isOpen(i) || this.h.doors.isLocked(i) || Math.abs(this.h.doors.centre(i).y - p.at.y - 1.1) > 1.5) continue;
      if (this.h.doors.gap(i, p.at) > 0.75) continue;
      this.h.moveDoor(i, true);
      this.ajar.add(i);
    }
    p.stage(
      p.at.x + (dx / gap) * step, p.at.y + ((next.y - p.at.y) * step) / gap, p.at.z + (dz / gap) * step,
      p.facing + Math.sign(turn) * Math.min(Math.abs(turn), 420 * dt), step,
    );
    return false;
  }

  /** The guards shut doors behind them. */
  private shutDoors(crew: readonly Prowler[]): void {
    for (const i of this.ajar) {
      if (!this.h.doors.isOpen(i)) {
        this.ajar.delete(i);
        continue;
      }
      const near = (at: Vector3) => Math.abs(at.y - this.h.doors.centre(i).y + 1.1) < 1.6 && this.h.doors.gap(i, at) < 1.5;
      if (this.watch.some((w) => w.alive && near(w.p.at)) || crew.some((c) => near(c.at))) continue;
      this.ajar.delete(i);
      this.h.moveDoor(i, false);
    }
  }

  private cameras(dt: number, crew: readonly Prowler[], wrong: readonly number[], you: Prowler | null): void {
    const c = cfg.camera;
    const watched = this.watched;
    for (const e of this.eyes) {
      if (e.broken) {
        if (!this.copy && watched && e.missed >= 0 && (e.missed += dt) > c.deadSec) {
          e.missed = -1;
          this.send(e.at);
        }
        this.show(e.mark, e.at, 0, null, dt, false);
        continue;
      }
      const live = !this.camerasOff;
      e.cam.beam.visible = live;
      let bad = false;
      let low = false;
      if (live) {
        if (e.sure < 0.15) e.t += dt;
        e.turn = Math.sin((e.t / c.cycleSec) * Math.PI * 2) * c.swing;
        e.cam.head.quaternion.setFromAxisAngle(UP, -e.turn * DEG);
        if (!this.copy) crew.forEach((c, i) => {
          if (bad || !wrong[i] || !this.framed(e, c.at, c.crouched ? 0.7 : 1.2)) return;
          bad = true;
          e.who = c.n;
          low = c.crouched && wrong[i]! < 2;
        });
        if (!bad && !this.copy) for (const b of this.bodies) if (this.framed(e, b.at, 0.35)) bad = true;
      }
      if (!this.copy) e.sure = bad && watched ? Math.min(1, e.sure + (dt * this.sharp * (low ? 0.75 : 1)) / c.sureSec) : Math.max(0, e.sure - dt * 0.35);
      e.cam.led.color.setHex(!live ? LED.off : e.sure > 0.05 ? LED.wary : LED.on);
      (e.cam.beam.material as SpriteMaterial).opacity = watched ? 0.4 : 0.12;
      // Its patch of floor, when you're near enough to care and there's someone watching.
      e.patch.visible = live && watched && !!you && Math.hypot(you.at.x - e.at.x, you.at.z - e.at.z) < 24 && you.at.y < e.at.y + 1 && you.at.y > e.at.y - 9;
      if (e.patch.visible) {
        e.patch.material.color.setHex(e.sure > 0.05 ? LED.wary : LED.on);
        e.patch.material.opacity = e.sure > 0.05 ? 0.34 : 0.2;
        if (--e.lay < 0) {
          e.lay = 2;
          this.lay(e);
        }
      }
      if (e.sure >= 1 && !this.copy) {
        const man = this.watch.find((w) => w.role === 'screens' && w.alive);
        if (man) {
          man.who = e.who;
          this.raise(man, crew.find((x) => x.n === e.who)?.at ?? e.at, 'THE CAMERAS HAVE GOT YOU');
        }
        e.sure = 0.99;
      }
      this.show(e.mark, spot.copy(e.at).setY(e.at.y - 0.28), e.sure, you, dt, true);
    }
  }

  /** Is that in the picture? */
  private framed(e: Eye, at: Vector3, up: number): boolean {
    const [dx, dz] = [at.x - e.at.x, at.z - e.at.z];
    const d = Math.hypot(dx, dz);
    if (d > cfg.camera.sees * this.sharp || Math.abs(at.y - e.at.y) > 6 || at.y > e.at.y) return false;
    if (d > 0.8 && Math.abs(wrap(Math.atan2(dx, -dz) / DEG - e.heading - e.turn)) > cfg.camera.angle) return false;
    // (From just in front of it, clear of its own wall.)
    head.copy(e.at).setY(e.at.y - 0.15);
    return this.clear(head, chest.copy(at).setY(at.y + up));
  }

  /** The nearest guard free to go and look at that. */
  private send(at: Vector3): void {
    const i = this.h.nav.nearest(spot.copy(at).setY(at.y - 4), 4);
    const floor = i >= 0 ? this.h.nav.nodes[i]!.at : null;
    if (!floor) return;
    let best: Watch | null = null;
    let bestD = Infinity;
    for (const w of this.watch) {
      if (!w.alive || w.role !== 'walks' || w.mode !== 'beat') continue;
      const d = w.p.at.distanceTo(floor);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    if (!best) return;
    best.sure = Math.max(best.sure, 0.35);
    best.where.copy(floor);
    best.mode = 'stare';
    best.wait = 0.8;
    this.h.flash('THEY’VE NOTICED A DEAD CAMERA', 2);
  }

  /** Look at something for a moment and it's marked: you can see where it is from then on. */
  private show(m: Mark, at: Vector3, sure: number, you: Prowler | null, dt: number, can: boolean): void {
    if (!m.on && you && can) {
      to.copy(at).sub(you.eye);
      const d = to.length();
      const on = d < 32 && to.dot(you.look) / d > 0.965 && this.h.sight(you.eye, to.divideScalar(d), Math.max(0, d - 0.45)) === null;
      m.t = on ? m.t + dt : 0;
      if (m.t > 0.35) m.on = true;
    }
    m.dot.visible = m.on && can;
    if (!m.dot.visible) return;
    m.dot.position.copy(at);
    m.dot.material.color.copy(sure >= 1 ? SURE : sure > 0.06 ? WARY : CALM);
  }
}

/** Keep the keycard's halo turning to you and breathing. */
export function glint(card: Object3D, t: number): void {
  const halo = card.children[card.children.length - 1];
  if (halo instanceof Mesh) halo.scale.setScalar(1 + Math.sin(t * 3.4) * 0.12);
}
