import { Euler, Matrix4, Quaternion, Vector3, type Color } from 'three';
import type { HitBox } from '../strike/hitbox';
import { P, PARTS, newAngles, partMatrix, pose, solve } from '../strike/humanoid';
import type { PartRenderer } from '../strike/partRenderer';
import type { Figure } from '../strike/figure';
import { zombieLook, type Living } from './look';
import type { ZombieType } from './types';

const DEG = Math.PI / 180;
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
  readonly maxHp: number;
  readonly speed: number;
  state = ZState.Walk;
  /** Seconds until it can bite again, and how far through the lunge it is. */
  biteIn = 0;
  lunge = 0;
  /** Host: the player number it's after (0 = nobody), and seconds with nobody near. */
  prey = 0;
  /** Host: a townsperson it's going for instead (index), or −1. */
  victim = -1;
  /** Host: seconds until it tears the next board off a barricade. */
  tearIn = 0;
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
    hitbox.setEnabled(true);
  }

  get handle(): number {
    return this.hitbox.handle;
  }

  /** Pose it for this frame (after it has been moved) and put its hit capsule on it. */
  animate(dt: number, moving: number): void {
    this.phase += dt * (0.8 + moving * 1.9);
    const a = this.angles;
    pose(a, moving > 0.15 ? 'walk' : 'stand', this.phase, 0);
    const t = this.phase;
    const sway = Math.sin(t * 0.5 + this.quirk * 6);
    // Arms reaching out in front, out of step with each other; higher in a lunge.
    const reach = 1.25 + this.lunge * 0.4;
    a[P.armUL * 3] = reach + 0.15 * Math.sin(t + 1.3);
    a[P.armUL * 3 + 2] = -0.12;
    a[P.armUR * 3] = reach + 0.15 * Math.sin(t * 1.1 + this.quirk * 3);
    a[P.armUR * 3 + 2] = 0.12;
    a[P.armLL * 3] = 0.25 + 0.15 * Math.sin(t * 0.7);
    a[P.armLR * 3] = 0.3 + 0.15 * Math.sin(t * 0.8 + 2);
    // Hunched forward, lurching side to side, head lolling.
    a[P.torso * 3] = -0.22 - this.lunge * 0.25;
    a[P.torso * 3 + 2] = 0.12 * sway;
    a[P.head * 3] = 0.25 + 0.1 * Math.sin(t * 0.6);
    a[P.head * 3 + 2] = 0.3 * Math.sin(t * 0.35 + this.quirk * 5);
    // A dragged leg: one stride shorter and stiffer.
    a[P.legUR * 3] = a[P.legUR * 3]! * 0.55;
    a[P.legLR * 3] = a[P.legLR * 3]! * 0.4;
    tmp.copy(this.pos);
    this.root.compose(tmp, q.setFromAxisAngle(UP, -this.heading * DEG), this.figure.build);
    solve(this.root, a, this.frames);
    this.hitbox.place(tmp, q, this.frames[P.head]!);
  }

  draw(r: PartRenderer): void {
    this.frames.forEach((f, i) => {
      if (i === P.rifle || this.missing.has(i)) return;
      partMatrix(i, f, m, this.figure.bulk[i]);
      r.pushBands(m, this.paint[i]!);
    });
    for (const e of this.figure.extras) {
      if (this.missing.has(e.part)) continue;
      m.makeTranslation(...e.at);
      if (e.rot) m.multiply(prop.makeRotationFromEuler(eul.set(...e.rot)));
      m.scale(tmp.set(...e.size));
      r.push(prop.multiplyMatrices(this.frames[e.part]!, m), e.colour);
    }
  }

  /** Centre of the chest (for blood and the bite). */
  chest(out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.frames[P.torso]!).add(tmp.set(0, 0.3, 0));
  }

}
