import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix4, Mesh, ShaderMaterial, Vector3, type Quaternion, type Scene } from 'three';

/**
 * Every car's lamps, lit: traffic, police, the car you drive and other
 * players' cars. The lenses themselves are part of each car's body, red
 * whether they're on or not (rearLamp in world/structures/vehicles.ts); this is
 * the light that comes out of them, laid over the top.
 *
 *   off      nothing here at all, just the red lens
 *   running  a soft glow from the tail lamps (and the headlamps) at night
 *   braking  the tail lamps and the high one in the middle burn bright
 *   reverse  the small white ones
 *
 * All of them are one mesh drawn once, filled each frame with only the lamps
 * that are lit and near: no lights, no draw call per car.
 */

const TAIL = 0;
const BRAKE = 1;
const REVERSE = 2;
const HEAD = 3;
/** A tail lamp whose lens lights up itself (police cars, hatchbacks, the army's): only the haze round it. */
const GLOW = 4;

/** One lamp: middle (car coordinates, −Z forwards), size, and which. */
type Lamp = readonly [x: number, y: number, z: number, w: number, h: number, kind: number];

const pair = (x: number, y: number, z: number, w: number, h: number, kind: number): Lamp[] => [[x, y, z, w, h, kind], [-x, y, z, w, h, kind]];
const front = (x: number, y: number, z: number, w = 0.24, h = 0.16): Lamp[] => pair(x, y, z, w, h, HEAD);

/** By kind of vehicle (strike/vehicle.ts KINDS). */
const LAMPS: Record<string, readonly Lamp[]> = {
  car: [...pair(0.72, 0.87, 2.0, 0.26, 0.17, GLOW), ...pair(0.7, 0.803, 2.03, 0.16, 0.04, REVERSE), [0, 1.383, 1.737, 0.33, 0.014, BRAKE], ...front(0.69, 0.735, -1.98, 0.24, 0.07)],
  van: [...pair(0.89, 1.26, 2.58, 0.11, 0.3, GLOW), ...pair(0.89, 1.03, 2.59, 0.09, 0.11, REVERSE), [0, 2.155, 2.535, 0.4, 0.03, BRAKE], ...front(0.69, 0.95, -2.5, 0.28, 0.12)],
  supercar: [[0, 0.735, 2.316, 1.35, 0.03, TAIL], ...pair(0.3, 0.5, 2.42, 0.12, 0.03, REVERSE), ...front(0.7, 0.62, -2.12, 0.3, 0.06)],
  police: [...pair(0.68, 0.82, 2.225, 0.3, 0.08, GLOW), ...pair(0.5, 0.85, 2.25, 0.1, 0.09, REVERSE), [0, 1.415, 1.73, 0.38, 0.02, BRAKE], ...front(0.7, 0.71, -2.2, 0.26, 0.08)],
  armedCar: [...pair(0.8, 0.98, 2.37, 0.16, 0.22, GLOW), ...pair(0.82, 0.86, 2.42, 0.2, 0.07, REVERSE), [0, 1.735, 2.13, 0.42, 0.02, BRAKE], ...front(0.72, 0.9, -2.38, 0.28, 0.1)],
  policeTruck: [...pair(1.02, 1.17, 3.065, 0.11, 0.11, GLOW), ...pair(1.02, 1.035, 3.065, 0.11, 0.07, REVERSE), [0, 2.53, 2.965, 0.4, 0.025, BRAKE], ...front(0.75, 1.16, -3.06, 0.17, 0.17)],
  jeep: [...pair(0.93, 0.83, 2.21, 0.13, 0.09, GLOW), ...pair(0.83, 0.83, 2.21, 0.05, 0.09, REVERSE), ...front(0.585, 0.92, -2.23, 0.17, 0.17)],
  technical: [...pair(0.72, 0.84, 2.62, 0.11, 0.2, GLOW), ...pair(0.62, 0.84, 2.62, 0.05, 0.2, REVERSE), ...front(0.59, 0.84, -2.61, 0.25, 0.15)],
  offroader: [...pair(0.86, 1.35, 2.125, 0.12, 0.2, TAIL), ...pair(0.86, 1.2, 2.125, 0.1, 0.06, REVERSE), [0, 2.05, 2.21, 0.5, 0.04, BRAKE]],
  bus: [...pair(1.07, 1.7, 5.475, 0.15, 0.15, TAIL), ...pair(1.07, 1.26, 5.475, 0.15, 0.15, TAIL), ...pair(1.07, 1.04, 5.475, 0.13, 0.13, REVERSE), ...front(0.98, 0.91, -5.45, 0.24, 0.14)],
  truck: [...pair(0.95, 0.96, 4.03, 0.26, 0.12, GLOW), ...pair(0.77, 0.96, 4.02, 0.05, 0.12, REVERSE), ...front(0.98, 1.19, -4.04, 0.19, 0.19)],
  tanker: [...pair(0.98, 0.8, 4.41, 0.28, 0.1, GLOW), ...pair(0.79, 0.8, 4.4, 0.05, 0.1, REVERSE), ...front(0.99, 0.82, -4.52, 0.17, 0.17)],
  mrap: [...pair(1.06, 1.5, 3.18, 0.22, 0.12, GLOW), ...pair(0.9, 1.5, 3.17, 0.05, 0.12, REVERSE), ...front(0.86, 1.24, -3.28, 0.23, 0.23)],
  apc: [...pair(1.16, 1.5, 3.85, 0.2, 0.11, GLOW), ...pair(1.01, 1.5, 3.84, 0.05, 0.11, REVERSE), ...front(0.98, 1.74, -3.67, 0.17, 0.17)],
  tank: [...pair(1.4, 1.36, 3.65, 0.22, 0.1, GLOW), ...pair(1.24, 1.36, 3.64, 0.05, 0.1, REVERSE), ...front(1.42, 1.3, -3.24, 0.15, 0.15)],
  humvee: [...pair(0.9, 0.9, 2.39, 0.16, 0.1, GLOW), ...pair(0.76, 0.9, 2.38, 0.05, 0.1, REVERSE), ...front(0.76, 0.87, -2.33, 0.18, 0.18)],
  humveeBed: [...pair(0.9, 0.7, 2.39, 0.16, 0.1, GLOW), ...pair(0.76, 0.7, 2.38, 0.05, 0.1, REVERSE), ...front(0.76, 0.87, -2.33, 0.18, 0.18)],
  humveeArmour: [...pair(0.9, 0.9, 2.39, 0.16, 0.1, GLOW), ...pair(0.76, 0.9, 2.38, 0.05, 0.1, REVERSE), ...front(0.76, 0.87, -2.33, 0.18, 0.18)],
  buggy: [...pair(0.36, 0.98, 1.9, 0.1, 0.07, GLOW), ...front(0.22, 0.95, -1.97, 0.16, 0.16), ...front(0.36, 1.74, -0.4, 0.14, 0.14)],
  mlrs: [...pair(0.78, 0.88, 4.07, 0.24, 0.12, GLOW), ...pair(0.6, 0.88, 4.06, 0.05, 0.12, REVERSE), ...front(1.06, 0.87, -4.5, 0.18, 0.18)],
  flak: [...pair(1.2, 1.32, 3.15, 0.22, 0.1, GLOW), ...pair(1.04, 1.32, 3.14, 0.05, 0.1, REVERSE), ...front(1.22, 1.24, -3.04, 0.17, 0.17)],
  dozer: [...pair(0.62, 1.6, 2.33, 0.18, 0.1, GLOW), ...pair(0.46, 1.6, 2.32, 0.05, 0.1, REVERSE), ...front(0.5, 2.2, -2.4, 0.16, 0.16)],
  moto: [[0, 0.84, 1.2, 0.1, 0.06, GLOW], [0, 0.99, -0.65, 0.15, 0.15, HEAD]],
  robot: [...front(0.1, 0.15, -0.43, 0.06, 0.06)],
  sam: [...pair(0.98, 1.02, 4.18, 0.26, 0.11, GLOW), ...pair(0.8, 1.02, 4.17, 0.05, 0.11, REVERSE), ...front(1.0, 0.88, -4.55, 0.17, 0.17)],
};

/** Most lamps lit at once, and how far off (m) they're still worth drawing. */
const MOST = 320;
const FAR = 190;
/** How far the glow spreads round a lamp (m), by kind. */
const SPREAD = [0.42, 0.3, 0.26, 0.6, 0.3];

const p = new Vector3();
const m = new Matrix4();
const ONE = new Vector3(1, 1, 1);

export class CarLamps {
  private readonly at = new BufferAttribute(new Float32Array(MOST * 12), 3).setUsage(DynamicDrawUsage);
  /** Across and up from the lamp's middle (m), and its half size. */
  private readonly from = new BufferAttribute(new Float32Array(MOST * 16), 4).setUsage(DynamicDrawUsage);
  /** Which kind, how bright. */
  private readonly how = new BufferAttribute(new Float32Array(MOST * 8), 2).setUsage(DynamicDrawUsage);
  private readonly mesh: Mesh;
  private n = 0;
  private readonly eye = new Vector3();

  constructor(scene: Scene) {
    const g = new BufferGeometry();
    g.setAttribute('position', this.at);
    g.setAttribute('from', this.from);
    g.setAttribute('how', this.how);
    const idx = new Uint16Array(MOST * 6);
    for (let i = 0; i < MOST; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    g.setIndex(new BufferAttribute(idx, 1));
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        vertexShader: `attribute vec4 from; attribute vec2 how; varying vec4 vF; varying vec2 vH;
          void main() {
            vF = from; vH = how;
            vec4 e = modelViewMatrix * vec4(position, 1.0);
            vH.y *= 1.0 - smoothstep(${(FAR * 0.7).toFixed(1)}, ${FAR.toFixed(1)}, -e.z);
            gl_Position = projectionMatrix * e;
          }`,
        fragmentShader: `varying vec4 vF; varying vec2 vH;
          void main() {
            vec2 q = abs(vF.xy) - vF.zw;
            float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
            float px = max(fwidth(d), 0.0005);
            float a = 1.0 - smoothstep(-px, px, d);
            // (A lens that lights up by itself only wants the haze.)
            bool own = vH.x > 3.5;
            float spread = own ? 13.0 : vH.x > 2.5 ? 7.0 : 10.0;
            // The haze has gone by the edge of its pane.
            float edge = own ? 0.3 : vH.x > 2.5 ? 0.6 : vH.x > 1.5 ? 0.26 : vH.x > 0.5 ? 0.3 : 0.42;
            float haze = exp(-max(d, 0.0) * spread) * smoothstep(edge, edge * 0.35, max(d, 0.0)) * (own ? 1.0 : 1.0 - a);
            if (own) a = 0.0;
            vec3 col = vH.x > 1.5 && !own ? vec3(0.95, 0.97, 1.0) : vec3(1.0, 0.04, 0.03);
            // Bright enough and the middle of a red lamp goes hot.
            vec3 c = col * vH.y * (a * 0.75 + haze * 0.42);
            if (vH.x < 1.5) c += vec3(0.0, 0.34, 0.24) * a * smoothstep(0.75, 1.0, vH.y) * smoothstep(0.0, -0.03, d);
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Start a frame, seen from here. */
  begin(eye: Vector3): void {
    this.n = 0;
    this.eye.copy(eye);
  }

  /** One car's lamps: `lights` on, `brake` 0…1, `reverse`. */
  car(kind: string, pos: Vector3, quat: Quaternion, lights: boolean, brake: number, reverse: boolean): void {
    if (!lights && brake < 0.02 && !reverse) return;
    const list = LAMPS[kind];
    if (!list || pos.distanceToSquared(this.eye) > FAR * FAR) return;
    m.compose(pos, quat, ONE);
    // Which end is towards you: the other one's lamps can't be seen.
    const e = m.elements;
    const behind = (this.eye.x - pos.x) * e[8]! + (this.eye.y - pos.y) * e[9]! + (this.eye.z - pos.z) * e[10]!;
    for (const [x, y, z, w, h, k] of list) {
      const level = k === TAIL || k === GLOW ? Math.max(lights ? 0.42 : 0, brake) : k === BRAKE ? brake : k === REVERSE ? (reverse ? 0.9 : 0) : lights ? 0.8 : 0;
      if (level < 0.02 || (k === HEAD ? behind > z : behind < z) || this.n >= MOST) continue;
      const s = SPREAD[k]!;
      const a = w / 2 + s;
      const b = h / 2 + s;
      // Facing forwards, its right is the car's left.
      const side = k === HEAD ? -1 : 1;
      const i = this.n++;
      for (let c = 0; c < 4; c++) {
        const u = (c === 1 || c === 2 ? 1 : -1) * a;
        const v = (c > 1 ? 1 : -1) * b;
        p.set(x + u * side, y + v, z + side * 0.012).applyMatrix4(m);
        this.at.setXYZ(i * 4 + c, p.x, p.y, p.z);
        this.from.setXYZW(i * 4 + c, u, v, w / 2, h / 2);
        this.how.setXY(i * 4 + c, k, level);
      }
    }
  }

  end(): void {
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.geometry.setDrawRange(0, this.n * 6);
    for (const a of [this.at, this.from, this.how]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4 * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
