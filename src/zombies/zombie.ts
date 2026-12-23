import { Euler, Matrix4, Quaternion, Vector3, type Color } from 'three';
import { RISING as RISING_T } from './rising';
import type { HitBox } from '../strike/hitbox';
import { P, PARTS, newAngles, partMatrix, pose, solve } from '../strike/humanoid';
import type { PartRenderer } from '../strike/partRenderer';
import type { Figure } from '../strike/figure';
import { GLOWING, zombieLook, type Living } from './look';
import { bossReady } from './bossBody';
import type { ZombieType } from './types';

const DEG = Math.PI / 180;
const SIDE = new Vector3(1, 0, 0);
const qp = new Quaternion();
const UP = new Vector3(0, 1, 0);
const q = new Quaternion();
const m = new Matrix4();
const prop = new Matrix4();
const tmp = new Vector3();
const eul = new Euler();

/** What a zombie is doing (sent in snapshots as a number). */
export const enum ZState {
  Walk = 0,
  Lunge = 1,
}

/**
 * One zombie. The host moves it (see horde.ts); guests ease it towards the
 * host's snapshots. Either way it is posed here with the townspeople's
 * skeleton, arms reaching, head lolling, dragging its feet, and carries a hit
 * capsule so rounds find it.
 */
export class Zombie {
  readonly pos = new Vector3();
  heading = 0;
  hp: number;
  maxHp: number;
  readonly speed: number;
  state = ZState.Walk;
  /** Seconds until it can bite again, and how far through the lunge it is. */
  biteIn = 0;
  lunge = 0;
  /** Climbing out of the ground (Patient Zero's rising cutscene): seconds in, and roaring. */
  emerging: { t: number; roar: boolean } | null = null;
  /** Host: the player number it's after (0 = nobody), and seconds with nobody near. */
  prey = 0;
  /** Host: a townsperson it's going for instead (index), or −1. */
  victim = -1;
  /** Host: seconds until it tears the next board off a barricade. */
  tearIn = 0;
  /** Seconds left moving faster (a Screamer's scream). */
  boostFor = 0;
  /** Host: seconds until it can spit / scream again. */
  spitIn = 3;
  screamIn = 2;
  /** The boss: seconds to its next infection burst, and which phase of the fight it's in (0–2). */
  novaIn = 3;
  /** Seconds until it next makes a noise (every machine, its own). */
  groanIn = 1 + Math.random() * 8;
  /** Footfalls so far (one per half walk cycle), and whether it's moving: for footstep sounds. */
  steps = 0;
  moving = 0;
  stepped = false;
  /** Stuck check: distance to its target at the last check, seconds to the next, and seconds left scrambling over whatever's in the way. */
  lastGap = Infinity;
  checkIn = 2;
  scramble = 0;
  /** The way out it picked when it got stuck (degrees). */
  escape = 0;
  /** ...and the spot out past the fences it's making for. */
  readonly escapeTo = new Vector3();
  bossPhase = 0;
  /** Doing its special (spitting, screaming): 0–1 through it, −1 when not. */
  act = -1;
  /** Which side a flanker swings round to (±1), seeded. */
  readonly side: number;
  lonely = 0;
  /** Host: seconds until the next look ahead for walls, and the way round it found. */
  steerIn = Math.random() * 0.3;
  detour = 0;
  /** Seconds until the next check of the floor under it, and that floor. */
  floorIn = 0;
  floor = 0;
  /** Guest: where the host last said it was. */
  readonly netPos = new Vector3();
  netHeading = 0;

  readonly figure: Figure;
  readonly paint: Color[][];
  readonly frames = PARTS.map(() => new Matrix4());
  private readonly missing: Set<number>;
  private readonly angles = newAngles();
  private readonly root = new Matrix4();
  /** How far his jaw is flung open (the boss), 0..1. */
  private jaw = 0;
  private phase = Math.random() * 6;
  /** Its own sway, so a crowd doesn't move in step. */
  private readonly quirk = Math.random();

  constructor(
    /** Borrowed from the horde's pool; given back when it dies. */
    readonly hitbox: HitBox,
    readonly id: number,
    readonly seed: number,
    readonly type: ZombieType,
    round: number,
    healthGrowth: number,
    speedBonus: number,
    /** The townsperson it was (index into the strike world's people), or −1 for a stranger. */
    readonly person = -1,
    from?: Living,
  ) {
    const look = zombieLook(seed, type, from);
    this.figure = look.figure;
    this.paint = look.paint;
    this.missing = look.missing;
    this.maxHp = this.hp = Math.round(type.health * Math.pow(healthGrowth, round - 1));
    // Seeded too, so a guest's copy shuffles at the same pace.
    const r = ((seed * 2654435761) >>> 0) / 4294967296;
    this.speed = type.speed + (r * 2 - 1) * type.speedJitter + speedBonus;
    this.side = r > 0.5 ? 1 : -1;
    // A turned half-size townsperson stays half size, target and all.
    const small = from && from.figure.build.y < 0.7 ? from.figure.build.y : 1;
    hitbox.shape(type.box[0] * small, type.box[1] * small, small);
    hitbox.setEnabled(true);
  }

  get handle(): number {
    return this.hitbox.handle;
  }

  /** Pose it for this frame (after it has been moved) and put its hit capsule on it. */
  animate(dt: number, moving: number): void {
    const g = this.type.gait;
    const rate = g === 'sprint' ? 3.6 : g === 'brute' ? 1.3 : g === 'crawl' ? 2.2 : g === 'bloat' ? 1.4 : 1.9;
    this.phase += dt * (0.8 + moving * rate);
    this.moving = moving;
    const n = Math.floor(this.phase / Math.PI);
    if (n !== this.steps) this.stepped = true;
    this.steps = n;
    const a = this.angles;
    pose(a, moving > 0.15 ? (g === 'sprint' ? 'run' : 'walk') : 'stand', this.phase, 0);
    const t = this.phase;
    const sway = Math.sin(t * 0.5 + this.quirk * 6);
    const set = (part: number, x: number, z = 0) => {
      a[part * 3] = x;
      a[part * 3 + 2] = z;
    };
    let pitch = 0;
    let lift = 0;
    switch (g) {
      case 'sprint':
        // Bent low, arms pumping, head thrust forward.
        a[P.torso * 3] = -0.5 - this.lunge * 0.2;
        a[P.head * 3] = 0.45;
        a[P.armUL * 3] = (a[P.armUL * 3] ?? 0) * 1.4 + 0.3 + this.lunge;
        a[P.armUR * 3] = (a[P.armUR * 3] ?? 0) * 1.4 + 0.3 + this.lunge;
        a[P.armLL * 3] = 1.1;
        a[P.armLR * 3] = 1.1;
        break;
      case 'brute':
        // Hunched, huge arms hanging wide and swinging; a heavy stride.
        set(P.armUL, 0.25 + 0.3 * Math.sin(t) + this.lunge * 1.4, -0.45);
        set(P.armUR, 0.25 - 0.3 * Math.sin(t) + this.lunge * 1.4, 0.45);
        set(P.armLL, 0.5);
        set(P.armLR, 0.5);
        a[P.torso * 3] = -0.35 - this.lunge * 0.3;
        a[P.torso * 3 + 2] = 0.08 * Math.sin(t);
        a[P.head * 3] = 0.35;
        break;
      case 'crawl':
        // Flat on the ground, hauling itself along on its arms.
        pitch = -1.4;
        lift = 0.32;
        set(P.armUL, 2.4 + 0.6 * Math.sin(t * 1.2), -0.25);
        set(P.armUR, 2.4 - 0.6 * Math.sin(t * 1.2), 0.25);
        set(P.armLL, 0.4 + 0.3 * Math.cos(t * 1.2));
        set(P.armLR, 0.4 - 0.3 * Math.cos(t * 1.2));
        a[P.head * 3] = -1.1;
        a[P.legUL * 3] = 0.1;
        a[P.legUR * 3] = -0.1;
        break;
      case 'bloat':
        // A rolling waddle, short arms out to the sides.
        set(P.armUL, 0.7 + this.lunge, -0.7);
        set(P.armUR, 0.7 + this.lunge, 0.7);
        set(P.armLL, 0.4);
        set(P.armLR, 0.4);
        a[P.torso * 3] = 0.12;
        a[P.torso * 3 + 2] = 0.25 * Math.sin(t);
        a[P.head * 3] = 0.1;
        break;
      default: {
        // Shambler (and Spitter, Screamer): arms reaching out in front, out of step; hunched; a dragged leg.
        const reach = 1.25 + this.lunge * 0.4;
        a[P.armUL * 3] = reach + 0.15 * Math.sin(t + 1.3);
        a[P.armUL * 3 + 2] = -0.12;
        a[P.armUR * 3] = reach + 0.15 * Math.sin(t * 1.1 + this.quirk * 3);
        a[P.armUR * 3 + 2] = 0.12;
        a[P.armLL * 3] = 0.25 + 0.15 * Math.sin(t * 0.7);
        a[P.armLR * 3] = 0.3 + 0.15 * Math.sin(t * 0.8 + 2);
        a[P.torso * 3] = -0.22 - this.lunge * 0.25;
        a[P.torso * 3 + 2] = 0.12 * sway;
        a[P.head * 3] = 0.25 + 0.1 * Math.sin(t * 0.6);
        a[P.head * 3 + 2] = 0.3 * Math.sin(t * 0.35 + this.quirk * 5);
        a[P.legUR * 3] = a[P.legUR * 3]! * 0.55;
        a[P.legLR * 3] = a[P.legLR * 3]! * 0.4;
      }
    }
    // Specials: a Screamer throws its arms wide and its head back; a Spitter rears back, then lurches forward.
    if (this.act >= 0 && g === 'scream') {
      set(P.armUL, 0.6, -1.3);
      set(P.armUR, 0.6, 1.3);
      a[P.head * 3] = -0.7;
      a[P.torso * 3] = 0.2;
    } else if (this.act >= 0 && g === 'spit') {
      const k = this.act < 0.75 ? this.act / 0.75 : 1 - (this.act - 0.75) * 4;
      a[P.torso * 3] = 0.3 * k - 0.5 * (1 - k) * (this.act > 0.75 ? 1 : 0);
      a[P.head * 3] = -0.6 * k;
    }
    if (this.emerging) lift = this.emergePose(a);
    tmp.copy(this.pos);
    tmp.y += lift;
    q.setFromAxisAngle(UP, -this.heading * DEG);
    if (pitch) q.multiply(qp.setFromAxisAngle(SIDE, pitch));
    this.root.compose(tmp, q, this.figure.build);
    solve(this.root, a, this.frames);
    this.hitbox.place(tmp, q, this.frames[P.head]!);
  }

  /** Pose for climbing out of the ground; returns how far below the surface the feet are (negative). */
  private emergePose(a: Float32Array | number[]): number {
    const e = this.emerging!;
    const t = e.t;
    // Deep enough that the head stays under while only the hands are out.
    const top = 1.55 * this.figure.build.y + 0.6;
    const set = (part: number, x: number, z = 0) => {
      a[part * 3] = x;
      a[part * 3 + 1] = 0;
      a[part * 3 + 2] = z;
    };
    const ease = (k: number) => {
      const c = Math.min(1, Math.max(0, k));
      return c * c * (3 - 2 * c);
    };
    for (const part of [P.legUL, P.legUR, P.legLL, P.legLR]) set(part, 0);
    const grope = (ph: number) => 0.25 * Math.sin(t * 5 + ph);
    if (t < RISING_T.out) {
      // Reaching up out of the pit: first the right hand, then the left, clawing at the dirt.
      const right = ease((t - RISING_T.crack) / 0.8);
      const left = ease((t - RISING_T.hand) / 0.7);
      set(P.armUR, 0.2 + right * 2.75 + grope(0) * right, 0.15 + grope(1) * 0.4 * right);
      set(P.armLR, 0.1 + (0.15 + grope(2) * 0.6) * right);
      set(P.armUL, 0.2 + left * 2.75 + grope(3) * left, -0.15 - grope(4) * 0.4 * left);
      set(P.armLL, 0.1 + (0.15 + grope(5) * 0.6) * left);
      a[P.head * 3] = -0.3;
      a[P.torso * 3] = 0;
      if (t < RISING_T.hands) {
        // Bowed under the ground, head down, so the fungus crown stays hidden behind the hands.
        a[P.head * 3] = 1.0;
        a[P.torso * 3] = -0.55;
        // Only the hands and forearms break the surface.
        const show = t < RISING_T.crack ? -0.6 : ease((t - RISING_T.crack) / (RISING_T.hand - RISING_T.crack)) * 0.22 + ease((t - RISING_T.hand) / (RISING_T.hands - RISING_T.hand)) * 0.13;
        return -top - 0.1 + show;
      }
      // Hauling itself out: arms come down to push on the rim, body bent forward over them.
      const k = (t - RISING_T.hands) / (RISING_T.out - RISING_T.hands);
      const h = ease(k);
      const armX = 2.95 * (1 - h) + 0.35 * h;
      set(P.armUR, armX + grope(0) * (1 - h), 0.3 * h);
      set(P.armUL, armX + grope(3) * (1 - h), -0.3 * h);
      set(P.armLR, 0.8 * (1 - h) + 0.2);
      set(P.armLL, 0.8 * (1 - h) + 0.2);
      a[P.torso * 3] = -0.6 * Math.sin(Math.PI * h);
      a[P.head * 3] = -0.3 + 0.6 * Math.sin(Math.PI * h);
      const legs = Math.sin(Math.PI * h) * 0.9;
      set(P.legUL, legs);
      set(P.legLL, legs * 0.8);
      return (-top + 0.5) * (1 - h);
    }
    // Free: it throws its arms wide and roars at the sky.
    const k = ease((t - RISING_T.out) / 0.5);
    set(P.armUR, 0.6 * k + 0.35 * (1 - k), 1.25 * k);
    set(P.armUL, 0.6 * k + 0.35 * (1 - k), -1.25 * k);
    set(P.armLR, 0.5);
    set(P.armLL, 0.5);
    a[P.torso * 3] = 0.25 * k;
    a[P.head * 3] = -0.8 * k + 0.05 * Math.sin(t * 30);
    return 0;
  }

  /** Draw into `r`; the glowing fungus and eyes go to `glow` (unlit) when given. */
  draw(r: PartRenderer, glow?: (m: Matrix4, c: Color) => void): void {
    if (this.figure.boss && bossReady()) {
      // Jaw working as he breathes, and flung wide when he strikes, spits, screams or breaks free.
      const wide = Math.max(this.act >= 0 ? 1 : 0, Math.min(1, this.lunge * 2), this.emerging && this.emerging.t > RISING_T.hands ? 1 : 0);
      this.jaw += (wide - this.jaw) * 0.18;
      r.pushBoss(this.frames, (1 - this.jaw) * (0.72 + 0.2 * Math.sin(this.phase * 1.3)));
      return;
    }
    this.frames.forEach((f, i) => {
      if (i === P.rifle || this.missing.has(i)) return;
      partMatrix(i, f, m, this.figure.bulk[i]);
      r.pushPart(i, m, this.paint[i]!);
    });
    for (const e of this.figure.extras) {
      if (this.missing.has(e.part)) continue;
      m.makeTranslation(...e.at);
      if (e.rot) m.multiply(prop.makeRotationFromEuler(eul.set(...e.rot)));
      m.scale(tmp.set(...e.size));
      prop.multiplyMatrices(this.frames[e.part]!, m);
      if (glow && GLOWING.has(e.colour.getHex())) glow(prop, e.colour);
      else r.pushSmall(prop, e.colour);
    }
  }

  /** Centre of the chest (for blood and the bite). */
  chest(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.frames[P.torso]!).add(tmp.set(0, 0.3, 0));
  }

}
