import {
  AdditiveBlending,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  type Scene,
  SphereGeometry,
  Vector3,
} from 'three';
import { terrainHeight } from '../world/terrain';

/** How long each part of the rising takes (seconds). */
export const RISING = {
  /** Just the ground cracking open and glowing. */
  crack: 1.2,
  /** One hand claws its way out. */
  hand: 3.2,
  /** The second hand. */
  hands: 4.6,
  /** Hauled out up to standing. */
  out: 7.4,
  /** The roar; then the fight. */
  length: 9.4,
};

/**
 * Zombie mode: the cutscene when Patient Zero rises. The ground at its feet
 * splits into a glowing green pit; one clawed hand breaks the surface and
 * gropes at the dirt, then the other, and it drags itself out and roars.
 * The boss is the real one, posed by `emerge()` (see Zombie.animate).
 */
export class Rising {
  active = false;
  t = 0;
  private readonly at = new Vector3();
  private heading = 0;
  private startMs = 0;
  private readonly hole = (() => { const g = new Group(); g.scale.setScalar(1.3); return g; })();
  private readonly glowMat: MeshBasicMaterial;
  private readonly beamMat: MeshBasicMaterial;
  private readonly rimMat: MeshBasicMaterial;
  private readonly motes: Mesh[] = [];
  private readonly bars: HTMLDivElement;
  private readonly title: HTMLDivElement;
  private said = -1;
  /** Seconds the hole stays glowing after the cutscene (it fades). */
  private after = 0;

  constructor(scene: Scene) {
    const pit = new Mesh(new CircleGeometry(1.25, 28), new MeshBasicMaterial({ color: 0x050805 }));
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = 0.04;
    this.glowMat = new MeshBasicMaterial({ color: 0x6dff5a, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const glow = new Mesh(new CircleGeometry(1.0, 28), this.glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.05;
    this.rimMat = new MeshBasicMaterial({ color: 0xb4ff7a, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const rim = new Mesh(new RingGeometry(1.2, 2.3, 32), this.rimMat);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.06;
    // Broken earth heaped round the edge.
    const dirt = new MeshBasicMaterial({ color: 0x2a2116 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + i * 0.37;
      const clod = new Mesh(new SphereGeometry(0.22 + (i % 3) * 0.08, 6, 5), dirt);
      clod.scale.y = 0.5;
      clod.position.set(Math.cos(a) * 1.4, 0.08, Math.sin(a) * 1.4);
      this.hole.add(clod);
    }
    this.beamMat = new MeshBasicMaterial({ color: 0x7dff6a, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const beam = new Mesh(new CylinderGeometry(0.9, 1.2, 6, 24, 1, true), this.beamMat);
    beam.position.y = 3;
    const moteMat = new MeshBasicMaterial({ color: 0xc8ff9a, blending: AdditiveBlending, transparent: true, depthWrite: false });
    for (let i = 0; i < 14; i++) {
      const m = new Mesh(new SphereGeometry(0.04, 5, 4), moteMat);
      this.motes.push(m);
      this.hole.add(m);
    }
    this.hole.add(pit, glow, rim, beam);
    this.hole.visible = false;
    scene.add(this.hole);

    this.bars = document.createElement('div');
    this.bars.className = 'victory-bars';
    this.bars.innerHTML = '<div></div><div></div>';
    this.title = document.createElement('div');
    this.title.className = 'victory-title rising-title';
    document.body.append(this.bars, this.title);
  }

  /** Patient Zero rises at `at`, facing `headingDeg`. */
  start(at: Vector3, headingDeg: number): void {
    this.active = true;
    this.t = 0;
    this.said = -1;
    this.startMs = performance.now();
    this.at.copy(at);
    this.at.y = Math.max(at.y, terrainHeight(at.x, at.z));
    this.heading = headingDeg;
    this.hole.position.copy(this.at);
    this.hole.visible = true;
    this.after = 0;
    this.bars.classList.add('on');
  }

  stop(): void {
    this.active = false;
    this.hole.visible = false;
    this.bars.classList.remove('on');
    this.title.classList.remove('on');
  }

  /** How far out of the ground the boss is, 0–1, and whether it's roaring. Null when not rising. */
  emerge(): { k: number; roar: boolean; t: number } | null {
    if (!this.active) return null;
    return { k: this.t, roar: this.t >= RISING.out, t: this.t };
  }

  update(dt: number): void {
    if (!this.active) {
      // The pit stays a while after, fading.
      if (this.hole.visible) {
        this.after += dt;
        const f = Math.max(0, 1 - this.after / 6);
        this.glowMat.opacity = 0.8 * f;
        this.rimMat.opacity = 0.35 * f;
        this.beamMat.opacity = 0;
        if (f <= 0) this.hole.visible = false;
      }
      return;
    }
    this.t = Math.max(this.t + Math.min(dt, 0.001), (performance.now() - this.startMs) / 1000);
    const t = this.t;
    const open = Math.min(1, t / RISING.crack);
    const pulse = 0.85 + Math.sin(t * 9) * 0.15;
    this.glowMat.opacity = open * pulse;
    this.rimMat.opacity = open * 0.45 * pulse;
    this.beamMat.opacity = open * (t < RISING.out ? 0.16 : Math.max(0, 0.16 * (1 - (t - RISING.out) / 1.5)));
    this.hole.scale.setScalar(0.4 + open * 0.6);
    this.motes.forEach((m, i) => {
      const life = (t * 0.6 + i / this.motes.length) % 1;
      const a = i * 2.4 + t * 0.5;
      m.position.set(Math.cos(a) * (0.3 + life * 0.6), life * 4, Math.sin(a) * (0.3 + life * 0.6));
      m.scale.setScalar(open * (1 - life) * 2);
    });
    const line = t < RISING.hand - 1 ? 0 : t < RISING.out ? 1 : 2;
    if (line !== this.said && line > 0) {
      this.said = line;
      this.title.textContent = line === 1 ? 'SOMETHING IS COMING UP' : 'PATIENT ZERO HAS RISEN';
      this.title.classList.remove('on');
      void this.title.offsetWidth;
      this.title.classList.add('on');
    }
    if (t >= RISING.length) this.stop();
  }

  /** The camera: low on the hand, pulling back and up as it climbs out, then on its face as it roars. */
  camera(eye: Vector3, target: Vector3, height: number): number {
    const t = this.t;
    const h = (this.heading * Math.PI) / 180;
    // In front of the boss (it faces -z rotated by heading).
    const fx = Math.sin(h);
    const fz = -Math.cos(h);
    const sx = Math.cos(h);
    const sz = Math.sin(h);
    if (t < RISING.hands) {
      // Crouched close to the pit, a little to the side, looking down at the hand.
      const k = t / RISING.hands;
      eye.set(this.at.x + fx * (3.2 - k * 0.6) + sx * 1.4, this.at.y + 0.9 + k * 0.2, this.at.z + fz * (3.2 - k * 0.6) + sz * 1.4);
      target.set(this.at.x, this.at.y + 0.3 + k * 0.3, this.at.z);
      return 42;
    }
    if (t < RISING.out) {
      // Pulling back as it hauls itself out.
      const k = (t - RISING.hands) / (RISING.out - RISING.hands);
      const e = k * k * (3 - 2 * k);
      const d = 3 + e * 3.5;
      eye.set(this.at.x + fx * d + sx * (1.4 - e * 0.8), this.at.y + 0.9 + e * 0.6, this.at.z + fz * d + sz * (1.4 - e * 0.8));
      target.set(this.at.x, this.at.y + 0.6 + e * height * 0.55, this.at.z);
      return 46;
    }
    // Low and in front as it roars, a slow push in.
    const k = Math.min(1, (t - RISING.out) / (RISING.length - RISING.out));
    const d = 6.5 - k * 1.5;
    eye.set(this.at.x + fx * d + sx * 0.6, this.at.y + 0.7, this.at.z + fz * d + sz * 0.6);
    target.set(this.at.x, this.at.y + height * 0.8, this.at.z);
    return 44;
  }
}
