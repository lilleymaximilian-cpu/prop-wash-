import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, OctahedronGeometry, TorusGeometry, Vector3, type Scene } from 'three';
import { POWERUPS, type PowerKind } from './config';

/** One power-up lying on the ground. */
export interface Drop {
  id: number;
  kind: PowerKind;
  at: Vector3;
  /** Seconds left before it fades. */
  left: number;
}

const KINDS = Object.keys(POWERUPS.kinds) as PowerKind[];

/**
 * Power-ups: now and then a zombie drops one; walk over it and the whole team
 * gets its effect. The host decides drops and pick-ups (horde.ts); every
 * machine draws them from the host's list: a glowing gem spinning inside a
 * ring, in the power-up's colour, blinking as it's about to fade.
 */
export class PowerUps {
  readonly drops: Drop[] = [];
  private nextId = 1;
  private since = 0;
  private spin = 0;
  private readonly root = new Group();
  private readonly marks: Group[] = [];

  constructor(scene: Scene) {
    const gem = new OctahedronGeometry(0.32);
    const ring = new TorusGeometry(0.55, 0.05, 8, 32);
    for (let i = 0; i < POWERUPS.maxOnGround + 1; i++) {
      const g = new Group();
      const a = new Mesh(gem, new MeshBasicMaterial({ color: 0xffffff }));
      const b = new Mesh(ring, new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, blending: AdditiveBlending, depthWrite: false }));
      b.rotation.x = Math.PI / 2;
      g.add(a, b);
      g.visible = false;
      this.marks.push(g);
      this.root.add(g);
    }
    scene.add(this.root);
  }

  /** Host: a kill at `at` might drop one. */
  maybeDrop(at: Vector3, floor: number): Drop | null {
    if (this.since < POWERUPS.gap || this.drops.length >= POWERUPS.maxOnGround || Math.random() > POWERUPS.chance) return null;
    this.since = 0;
    const d: Drop = { id: this.nextId++, kind: KINDS[Math.floor(Math.random() * KINDS.length)]!, at: new Vector3(at.x, floor, at.z), left: POWERUPS.life };
    this.drops.push(d);
    return d;
  }

  /** Host: a drop of this kind right here (debug). */
  dropAt(kind: PowerKind, at: Vector3): void {
    this.drops.push({ id: this.nextId++, kind, at: at.clone(), left: POWERUPS.life });
  }

  /** Host: time passes; returns the drop a player at one of `players` walked over (taken off the list), or null. */
  tick(dt: number, players: readonly { player: number; at: Vector3; onFoot: boolean }[]): { drop: Drop; by: number } | null {
    this.since += dt;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      d.left -= dt;
      if (d.left <= 0) {
        this.drops.splice(i, 1);
        continue;
      }
      const p = players.find((q) => q.onFoot && Math.hypot(q.at.x - d.at.x, q.at.z - d.at.z) < POWERUPS.pickDist && Math.abs(q.at.y - d.at.y) < 2);
      if (p) {
        this.drops.splice(i, 1);
        return { drop: d, by: p.player };
      }
    }
    return null;
  }

  snapshot(): number[] {
    return this.drops.flatMap((d) => [d.id, KINDS.indexOf(d.kind), Math.round(d.at.x * 10), Math.round(d.at.y * 10), Math.round(d.at.z * 10), Math.round(d.left)]);
  }

  /** Guest: the host's list. */
  apply(a: unknown): void {
    if (!Array.isArray(a)) return;
    this.drops.length = 0;
    for (let i = 0; i + 5 < a.length; i += 6) {
      const kind = KINDS[Number(a[i + 1])];
      if (kind) this.drops.push({ id: Number(a[i]), kind, at: new Vector3(Number(a[i + 2]) / 10, Number(a[i + 3]) / 10, Number(a[i + 4]) / 10), left: Number(a[i + 5]) });
    }
  }

  clear(): void {
    this.drops.length = 0;
    this.since = 0;
    for (const m of this.marks) m.visible = false;
  }

  draw(dt: number): void {
    this.spin += dt;
    this.marks.forEach((m, i) => {
      const d = this.drops[i];
      // Blinking as it's about to go.
      m.visible = !!d && (d.left > 5 || Math.sin(this.spin * 14) > 0);
      if (!d) return;
      m.position.set(d.at.x, d.at.y + 0.9 + Math.sin(this.spin * 2.5 + i) * 0.15, d.at.z);
      m.rotation.y = this.spin * 2;
      const c = POWERUPS.kinds[d.kind].colour;
      for (const k of m.children) ((k as Mesh).material as MeshBasicMaterial).color.setHex(c);
    });
  }
}
