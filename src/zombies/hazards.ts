import { CircleGeometry, Mesh, MeshBasicMaterial, Scene, SphereGeometry, Vector3 } from 'three';

interface Glob {
  mesh: Mesh;
  from: Vector3;
  to: Vector3;
  t: number;
  time: number;
  /** Host only: the puddle it leaves, and the direct-hit damage. */
  puddle: { radius: number; time: number; dps: number };
  damage: number;
}

export interface Puddle {
  mesh: Mesh;
  at: Vector3;
  radius: number;
  left: number;
  dps: number;
}

const GLOB_GEO = new SphereGeometry(0.18, 8, 6);
const GLOB_MAT = new MeshBasicMaterial({ color: 0xb8ff3a });
const PUDDLE_GEO = new CircleGeometry(1, 20).rotateX(-Math.PI / 2);

/**
 * A Spitter's acid: globs that arc through the air and leave a glowing puddle
 * that burns anyone standing in it. Every machine draws them (the host tells
 * guests where each glob goes); only the host applies the damage.
 */
export class Hazards {
  private readonly globs: Glob[] = [];
  readonly puddles: Puddle[] = [];

  constructor(private readonly scene: Scene, private readonly floorAt: (at: Vector3) => number) {}

  /** A glob from `from` to `to`, landing after `time` seconds. */
  spit(from: Vector3, to: Vector3, time: number, puddle: Glob['puddle'], damage: number): void {
    const mesh = new Mesh(GLOB_GEO, GLOB_MAT);
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.globs.push({ mesh, from: from.clone(), to: to.clone(), t: 0, time, puddle, damage });
  }

  /**
   * Move the globs and age the puddles. `landed` is called where each glob
   * comes down (for the host's direct-hit damage).
   */
  update(dt: number, landed: (at: Vector3, damage: number) => void): void {
    for (let i = this.globs.length - 1; i >= 0; i--) {
      const g = this.globs[i]!;
      g.t += dt;
      const k = Math.min(1, g.t / g.time);
      g.mesh.position.lerpVectors(g.from, g.to, k);
      g.mesh.position.y += Math.sin(k * Math.PI) * Math.max(2, g.from.distanceTo(g.to) * 0.25);
      if (k < 1) continue;
      this.scene.remove(g.mesh);
      this.globs.splice(i, 1);
      landed(g.to, g.damage);
      const mat = new MeshBasicMaterial({ color: 0x9dff3a, transparent: true, opacity: 0.75, depthWrite: false });
      const mesh = new Mesh(PUDDLE_GEO, mat);
      const at = g.to.clone();
      at.y = this.floorAt(at) + 0.04;
      mesh.position.copy(at);
      mesh.scale.setScalar(g.puddle.radius);
      this.scene.add(mesh);
      this.puddles.push({ mesh, at, radius: g.puddle.radius, left: g.puddle.time, dps: g.puddle.dps });
    }
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const p = this.puddles[i]!;
      p.left -= dt;
      (p.mesh.material as MeshBasicMaterial).opacity = 0.75 * Math.min(1, p.left / 1.5) * (0.85 + 0.15 * Math.sin(p.left * 6));
      if (p.left > 0) continue;
      this.scene.remove(p.mesh);
      (p.mesh.material as MeshBasicMaterial).dispose();
      this.puddles.splice(i, 1);
    }
  }

  clear(): void {
    for (const g of this.globs) this.scene.remove(g.mesh);
    for (const p of this.puddles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as MeshBasicMaterial).dispose();
    }
    this.globs.length = 0;
    this.puddles.length = 0;
  }
}
