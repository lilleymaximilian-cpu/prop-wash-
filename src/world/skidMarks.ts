import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial, type Scene } from 'three';
import { MARKS } from '../physics/tuning';

/**
 * The rubber cars leave on the road, free roam and race alike. One pool of
 * short lengths drawn in one go: when it's full the oldest are used again, and
 * each one slowly wears off. Only a wheel that's really sliding leaves any,
 * and the harder it slides the darker it is (MARKS in physics/tuning.ts).
 */
const now = { value: 0 };

export class SkidMarks {
  private readonly at: BufferAttribute;
  private readonly dark: BufferAttribute;
  readonly mesh: Mesh;
  private next = 0;
  private used = false;

  constructor(scene: Scene, private readonly most: number) {
    const g = new BufferGeometry();
    this.at = new BufferAttribute(new Float32Array(most * 12), 3).setUsage(DynamicDrawUsage);
    // How dark, and when it was laid.
    this.dark = new BufferAttribute(new Float32Array(most * 8), 2).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.at);
    g.setAttribute('dark', this.dark);
    const idx = new Uint16Array(most * 6);
    for (let i = 0; i < most; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    g.setIndex(new BufferAttribute(idx, 1));
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: 2,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        uniforms: { now },
        vertexShader: `attribute vec2 dark; uniform float now; varying float vD;
          void main() {
            vec4 e = modelViewMatrix * vec4(position, 1.0);
            vD = dark.x * exp(e.z / 160.0) * (1.0 - smoothstep(${(MARKS.lasts * 0.6).toFixed(1)}, ${MARKS.lasts.toFixed(1)}, now - dark.y));
            gl_Position = projectionMatrix * e;
          }`,
        fragmentShader: 'varying float vD; void main() { if (vD < 0.004) discard; gl_FragColor = vec4(0.012, 0.011, 0.014, vD); }',
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  static tick(dt: number): void {
    now.value += dt;
  }

  /** One length from one wheel's place to its next, `half` m to each side. */
  lay(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, dark0: number, dark1: number, half = 0.13): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const l = Math.hypot(dx, dz);
    if (l < 0.02 || l > 4) return;
    const nx = (-dz / l) * half;
    const nz = (dx / l) * half;
    const i = this.next;
    this.next = (i + 1) % this.most;
    const p = this.at.array as Float32Array;
    const o = i * 12;
    y0 += 0.012;
    y1 += 0.012;
    p[o] = x0 - nx;
    p[o + 1] = y0;
    p[o + 2] = z0 - nz;
    p[o + 3] = x0 + nx;
    p[o + 4] = y0;
    p[o + 5] = z0 + nz;
    p[o + 6] = x1 - nx;
    p[o + 7] = y1;
    p[o + 8] = z1 - nz;
    p[o + 9] = x1 + nx;
    p[o + 10] = y1;
    p[o + 11] = z1 + nz;
    const d = this.dark.array as Float32Array;
    const k = i * 8;
    d[k] = d[k + 2] = dark0;
    d[k + 4] = d[k + 6] = dark1;
    d[k + 1] = d[k + 3] = d[k + 5] = d[k + 7] = now.value;
    this.at.addUpdateRange(o, 12);
    this.dark.addUpdateRange(k, 8);
    this.at.needsUpdate = this.dark.needsUpdate = true;
    this.mesh.visible = this.used = true;
  }

  clear(): void {
    if (!this.used) return;
    this.used = false;
    (this.dark.array as Float32Array).fill(0);
    this.dark.clearUpdateRanges();
    this.dark.needsUpdate = true;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as ShaderMaterial).dispose();
  }
}

/** How dark a wheel sliding this hard (0…1) marks the road. */
export const darkness = (slide: number): number => {
  if (slide <= MARKS.from) return 0;
  return MARKS.faint + (MARKS.dark - MARKS.faint) * Math.min(1, (slide - MARKS.from) / (1 - MARKS.from));
};

/** Where one car's four wheels last were, and how hard they were marking. */
export class WheelTrail {
  private readonly was = new Float32Array(16);
  private fresh = true;

  /** Off the ground, or moved: start again from wherever it is next. */
  lift(): void {
    this.fresh = true;
  }

  /** Wheel `i` (0-3) is now here, sliding this hard. Call for all four, then done(). */
  wheel(i: number, x: number, y: number, z: number, slide: number, marks: SkidMarks, half?: number): void {
    const o = i * 4;
    const w = this.was;
    const dark = darkness(slide);
    if (!this.fresh && (dark > 0 || w[o + 3]! > 0)) {
      // Short lengths join up into a line; a car that has hardly moved waits until it has.
      if (Math.abs(x - w[o]!) + Math.abs(z - w[o + 2]!) < 0.12) return;
      marks.lay(w[o]!, w[o + 1]!, w[o + 2]!, x, y, z, w[o + 3]!, dark, half);
    }
    w[o] = x;
    w[o + 1] = y;
    w[o + 2] = z;
    w[o + 3] = dark;
  }

  done(): void {
    this.fresh = false;
  }
}
