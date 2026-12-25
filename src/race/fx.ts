import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  Points,
  Quaternion,
  type Scene,
  ShaderMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { live, matt } from './dusk';
import { glowTall } from './kit';
import { Sculpt } from './sculpt';
import { glowTexture } from './textures';
import type { Track } from './track';

const PUFFS = 420;
const SPARKS = 220;
const BITS = 48;
const MARKS = 1400;
const LINES = 70;

/**
 * Everything that flies off a car, made once before the race and used over
 * and over: smoke, sparks, bits of bodywork, tyre marks and the streaks of
 * air at speed. Nothing's created while you race.
 */
export class Fx {
  /** Fewer flashes and streaks. */
  calm = false;
  // Smoke: place, velocity, age, life, size, darkness.
  private readonly puff = new Float32Array(PUFFS * 10);
  private readonly puffAt = new Float32Array(PUFFS * 3);
  private readonly puffHow = new Float32Array(PUFFS * 3);
  private readonly puffs: Points;
  private puffN = 0;
  private readonly spark = new Float32Array(SPARKS * 8);
  private readonly sparkAt = new Float32Array(SPARKS * 6);
  private readonly sparkCol = new Float32Array(SPARKS * 6);
  private readonly sparks: LineSegments;
  private sparkN = 0;
  private readonly bit = new Float32Array(BITS * 11);
  private readonly bits: InstancedMesh;
  private bitN = 0;
  private bitsLive = false;
  private readonly markAt: BufferAttribute;
  private readonly markDark: BufferAttribute;
  private readonly marks: Mesh;
  private markN = 0;
  private readonly lines: LineSegments;
  private readonly lineU = { uCam: { value: new Matrix4() }, uFast: { value: 0 }, uRun: { value: 0 } };
  private readonly tex = glowTexture();
  private smokeLive = 0;
  private sparkLive = 0;

  constructor(
    private readonly scene: Scene,
    private readonly track: Track,
  ) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.puffAt, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('how', new BufferAttribute(this.puffHow, 3).setUsage(DynamicDrawUsage));
    this.puffs = new Points(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: NormalBlending,
        uniforms: { ...live, tex: { value: this.tex }, tall: glowTall },
        vertexShader: `attribute vec3 how; varying vec2 vHow; uniform float tall;
          void main() { vec4 e = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * e; gl_PointSize = how.x <= 0.0 ? 0.0 : min(tall * 0.8, tall * projectionMatrix[1][1] * 0.5 * how.x / max(-e.z, 0.6)); vHow = how.yz * vec2(smoothstep(1.2, 4.0, -e.z), 1.0); }`,
        fragmentShader: `uniform sampler2D tex; varying vec2 vHow;
          void main() { float a = texture2D(tex, gl_PointCoord).a; a = smoothstep(0.02, 0.75, a) * vHow.x; if (a < 0.004) discard; vec3 c = mix(vec3(0.70, 0.60, 0.66), vec3(0.96, 0.80, 0.72), 1.0 - gl_PointCoord.y); gl_FragColor = vec4(c * vHow.y, a); 
          #include <colorspace_fragment>
          }`,
      }),
    );
    this.puffs.frustumCulled = false;
    this.puffs.renderOrder = 6;

    const s = new BufferGeometry();
    s.setAttribute('position', new BufferAttribute(this.sparkAt, 3).setUsage(DynamicDrawUsage));
    s.setAttribute('color', new BufferAttribute(this.sparkCol, 3).setUsage(DynamicDrawUsage));
    this.sparks = new LineSegments(s, new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }));
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 7;

    const k = new Sculpt();
    k.box(0, 0, 0, 0.26, 0.03, 0.17, 0xffffff, '');
    k.box(0.09, 0.03, 0.03, 0.05, 0.05, 0.1, 0x777777, '');
    this.bits = new InstancedMesh(k.build(), matt('bits', { vertexColors: true }), BITS);
    this.bits.frustumCulled = false;
    this.bits.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < BITS; i++) {
      this.bits.setMatrixAt(i, none);
      this.bits.setColorAt(i, tint.setHex(0x111111));
    }

    const m = new BufferGeometry();
    this.markAt = new BufferAttribute(new Float32Array(MARKS * 12), 3).setUsage(DynamicDrawUsage);
    this.markDark = new BufferAttribute(new Float32Array(MARKS * 4), 1).setUsage(DynamicDrawUsage);
    m.setAttribute('position', this.markAt);
    m.setAttribute('dark', this.markDark);
    const idx = new Uint16Array(MARKS * 6);
    for (let i = 0; i < MARKS; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    m.setIndex(new BufferAttribute(idx, 1));
    this.marks = new Mesh(
      m,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: 2,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        vertexShader: 'attribute float dark; varying float vD; void main() { vec4 e = modelViewMatrix * vec4(position, 1.0); vD = dark * exp(e.z / 160.0); gl_Position = projectionMatrix * e; }',
        fragmentShader: 'varying float vD; void main() { gl_FragColor = vec4(0.012, 0.011, 0.014, vD); }',
      }),
    );
    this.marks.frustumCulled = false;
    this.marks.renderOrder = 1;

    // Streaks of air past the camera, only seen when you're really moving.
    const at = new Float32Array(LINES * 6);
    for (let i = 0; i < LINES; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 3.4 + Math.random() * 5;
      const x = Math.cos(a) * r * 1.5;
      const y = Math.max(-0.9, Math.sin(a) * r);
      const z = Math.random();
      at.set([x, y, z, x, y, z + 2], i * 6);
    }
    const l = new BufferGeometry();
    l.setAttribute('position', new BufferAttribute(at, 3));
    this.lines = new LineSegments(
      l,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: this.lineU,
        vertexShader: `uniform float uFast; uniform float uRun; varying float vA;
          void main() { float end = step(1.5, position.z); float z = position.z - end * 2.0; float w = fract(z + uRun);
            vec4 e = vec4(position.xy, -46.0 * (1.0 - w) - end * (2.0 + 5.0 * uFast), 1.0);
            vA = uFast * (1.0 - end) * smoothstep(0.0, 0.3, w) * smoothstep(1.0, 0.85, w); gl_Position = projectionMatrix * e; }`,
        fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(vec3(0.80, 0.80, 1.0) * vA * 0.2, 1.0); }',
      }),
    );
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 8;
    this.lines.visible = false;
    scene.add(this.marks, this.puffs, this.sparks, this.bits, this.lines);
  }

  /** Tyre smoke (or dust): where, how it's moving, how big it gets, how thick, how long, and how light. */
  smoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, thick: number, life: number, light = 1): void {
    const i = this.puffN;
    this.puffN = (i + 1) % PUFFS;
    this.puff.set([x, y, z, vx, vy, vz, 0, life, size, thick], i * 10);
    this.puffHow[i * 3 + 2] = light;
    this.smokeLive = Math.max(this.smokeLive, life + 0.1);
  }

  sparkle(x: number, y: number, z: number, vx: number, vz: number, n: number): void {
    if (this.calm) n = Math.ceil(n / 3);
    for (; n > 0; n--) {
      const i = this.sparkN;
      this.sparkN = (i + 1) % SPARKS;
      this.spark.set([x, y, z, vx * (0.4 + Math.random() * 0.6) + rnd(3.4), 0.6 + Math.random() * 4.4, vz * (0.4 + Math.random() * 0.6) + rnd(3.4), 0.2 + Math.random() * 0.5, y - 0.4], i * 8);
    }
    this.sparkLive = 0.8;
  }

  /** Bits knocked off, in the car's colour. */
  debris(x: number, y: number, z: number, vx: number, vz: number, n: number, colour: number): void {
    for (; n > 0; n--) {
      const i = this.bitN;
      this.bitN = (i + 1) % BITS;
      this.bit.set([x + rnd(0.5), y + rnd(0.3), z + rnd(0.5), vx + rnd(5), 2 + Math.random() * 4.5, vz + rnd(5), Math.random() * 6, rnd(16), 2.4, y - 0.45, 0.5 + Math.random()], i * 11);
      this.bits.setColorAt(i, tint.setHex(Math.random() < 0.6 ? colour : 0x17181b));
    }
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true;
    this.bitsLive = true;
  }

  /** One length of tyre mark from one wheel's place to its next. */
  mark(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, dark0: number, dark1: number): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const l = Math.hypot(dx, dz);
    if (l < 0.02 || l > 4) return;
    const nx = (-dz / l) * 0.13;
    const nz = (dx / l) * 0.13;
    const i = this.markN;
    this.markN = (i + 1) % MARKS;
    const p = this.markAt.array as Float32Array;
    const d = this.markDark.array as Float32Array;
    const o = i * 12;
    p[o] = x0 - nx;
    p[o + 1] = y0 + 0.012;
    p[o + 2] = z0 - nz;
    p[o + 3] = x0 + nx;
    p[o + 4] = y0 + 0.012;
    p[o + 5] = z0 + nz;
    p[o + 6] = x1 - nx;
    p[o + 7] = y1 + 0.012;
    p[o + 8] = z1 - nz;
    p[o + 9] = x1 + nx;
    p[o + 10] = y1 + 0.012;
    p[o + 11] = z1 + nz;
    d[i * 4] = d[i * 4 + 1] = dark0;
    d[i * 4 + 2] = d[i * 4 + 3] = dark1;
    this.markAt.addUpdateRange(o, 12);
    this.markDark.addUpdateRange(i * 4, 4);
    this.markAt.needsUpdate = this.markDark.needsUpdate = true;
  }

  /** `fast`: how strongly the air streaks show, 0…1; `run`: metres gone this frame. */
  update(dt: number, cam: PerspectiveCamera, fast: number, run: number): void {
    // (Their upload lists are used up when drawn.)
    const p = this.puff;
    if (this.smokeLive > 0) {
      this.smokeLive -= dt;
      const slow = Math.exp(-dt * 1.7);
      for (let i = 0, o = 0; i < PUFFS; i++, o += 10) {
        const life = p[o + 7]!;
        if (life <= 0) continue;
        const age = (p[o + 6] = p[o + 6]! + dt);
        if (age > life) {
          p[o + 7] = 0;
          this.puffHow[i * 3] = 0;
          continue;
        }
        p[o + 3]! *= slow;
        p[o + 5]! *= slow;
        p[o]! += p[o + 3]! * dt;
        p[o + 1]! += p[o + 4]! * dt;
        p[o + 2]! += p[o + 5]! * dt;
        this.puffAt[i * 3] = p[o]!;
        this.puffAt[i * 3 + 1] = p[o + 1]!;
        this.puffAt[i * 3 + 2] = p[o + 2]!;
        const u = age / life;
        this.puffHow[i * 3] = p[o + 8]! * (0.3 + 0.7 * Math.sqrt(u));
        this.puffHow[i * 3 + 1] = p[o + 9]! * Math.min(1, u * 9) * (1 - u) * (1 - u);
      }
      this.puffs.geometry.getAttribute('position').needsUpdate = true;
      this.puffs.geometry.getAttribute('how').needsUpdate = true;
    }
    this.puffs.visible = this.smokeLive > 0;
    if (this.sparkLive > 0) {
      this.sparkLive -= dt;
      const q = this.spark;
      for (let i = 0, o = 0; i < SPARKS; i++, o += 8) {
        const k = i * 6;
        if (q[o + 6]! <= 0) {
          this.sparkAt.fill(0, k, k + 6);
          continue;
        }
        q[o + 6]! -= dt;
        q[o + 4]! -= 13 * dt;
        for (let j = 0; j < 3; j++) q[o + j]! += q[o + 3 + j]! * dt;
        if (q[o + 1]! < q[o + 7]!) {
          q[o + 1] = q[o + 7]!;
          q[o + 4]! *= -0.45;
        }
        const h = Math.min(1, q[o + 6]! * 3);
        for (let j = 0; j < 3; j++) {
          this.sparkAt[k + j] = q[o + j]!;
          this.sparkAt[k + 3 + j] = q[o + j]! - q[o + 3 + j]! * 0.028;
        }
        this.sparkCol[k] = 1.6 * h;
        this.sparkCol[k + 1] = 1.0 * h * h;
        this.sparkCol[k + 2] = 0.42 * h * h * h;
      }
      this.sparks.geometry.getAttribute('position').needsUpdate = true;
      this.sparks.geometry.getAttribute('color').needsUpdate = true;
    }
    this.sparks.visible = this.sparkLive > 0;
    if (this.bitsLive) {
      this.bitsLive = false;
      const b = this.bit;
      for (let i = 0, o = 0; i < BITS; i++, o += 11) {
        if (b[o + 8]! <= 0) continue;
        b[o + 8]! -= dt;
        if (b[o + 8]! <= 0) {
          this.bits.setMatrixAt(i, none);
          continue;
        }
        this.bitsLive = true;
        b[o + 4]! -= 16 * dt;
        for (let j = 0; j < 3; j++) b[o + j]! += b[o + 3 + j]! * dt;
        b[o + 6]! += b[o + 7]! * dt;
        if (b[o + 1]! < b[o + 9]!) {
          b[o + 1] = b[o + 9]!;
          b[o + 4]! *= -0.35;
          for (const j of [3, 5, 7]) b[o + j]! *= 0.6;
        }
        const size = b[o + 10]! * Math.min(1, b[o + 8]! * 3);
        spin.setFromAxisAngle(axis.set(Math.sin(i), Math.cos(i * 1.7), Math.sin(i * 2.3)).normalize(), b[o + 6]!);
        this.bits.setMatrixAt(i, mat.compose(at.set(b[o]!, b[o + 1]!, b[o + 2]!), spin, big.set(size, size, size)));
      }
      this.bits.instanceMatrix.needsUpdate = true;
    }
    const f = this.calm ? 0 : fast;
    this.lines.visible = f > 0.01;
    this.lineU.uFast.value = f;
    this.lineU.uRun.value = (this.lineU.uRun.value + run / 46) % 1;
    // (Fixed to the camera: drawn in its own space.)
    void cam;
  }

  /** A clean track for the next race. */
  clear(): void {
    this.puff.fill(0);
    this.puffHow.fill(0);
    this.spark.fill(0);
    this.bit.fill(0);
    this.smokeLive = this.sparkLive = 0;
    this.bitsLive = false;
    for (let i = 0; i < BITS; i++) this.bits.setMatrixAt(i, none);
    this.bits.instanceMatrix.needsUpdate = true;
    (this.markDark.array as Float32Array).fill(0);
    this.markDark.clearUpdateRanges();
    this.markDark.needsUpdate = true;
  }

  dispose(): void {
    for (const o of [this.puffs, this.sparks, this.bits, this.marks, this.lines]) {
      this.scene.remove(o);
      o.geometry.dispose();
      (o.material as ShaderMaterial).dispose();
    }
    this.bits.dispose();
    this.tex.dispose();
    void this.track;
  }
}

const none = new Matrix4().makeScale(0, 0, 0);
const mat = new Matrix4();
const spin = new Quaternion();
const axis = new Vector3();
const at = new Vector3();
const big = new Vector3();
const tint = new Color();
const rnd = (k: number) => (Math.random() * 2 - 1) * k;
