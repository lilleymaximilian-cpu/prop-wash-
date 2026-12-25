import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, Group, Mesh, MeshBasicMaterial, type MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, type Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { dropTownCar } from '../strike/townCar';
import { vehicleWithWheels } from '../strike/vehicle';
import type { CarPose } from './racer';
import { glowTexture } from './textures';

const euler = new Euler(0, 0, 0, 'YXZ');

/** Which way up a car in this pose is. */
export function poseQuat(p: CarPose, out: Quaternion): Quaternion {
  return out.setFromEuler(euler.set(p.pitch, -p.heading, p.roll));
}

/** What every race car shares: made once for the race. */
class Shared {
  readonly tex = glowTexture();
  readonly under = new PlaneGeometry(2.9, 5.5).rotateX(-Math.PI / 2);
  readonly spot = new PlaneGeometry(1, 1);
  readonly beam = beamShape();
  readonly flame = new SphereGeometry(0.5, 8, 6).translate(0, 0, 0.5);
  readonly pool = new PlaneGeometry(7.5, 17).rotateX(-Math.PI / 2);
  readonly shade = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vU; void main() { vec2 q = abs(vU); float a = smoothstep(1.0, 0.52, q.x) * smoothstep(1.0, 0.72, q.y); gl_FragColor = vec4(0.0, 0.0, 0.01, a * 0.78); }',
  });
  users = 0;
  dispose(): void {
    for (const g of [this.under, this.spot, this.beam, this.flame, this.pool]) g.dispose();
    this.tex.dispose();
    this.shade.dispose();
  }
}
let shared: Shared | null = null;

/** A headlamp's beam in the haze: a flat fan, brightest at the lamp. */
function beamShape(): BufferGeometry {
  const g = new BufferGeometry();
  const pos: number[] = [];
  const col: number[] = [];
  for (const [a, b] of [[1, 0.12], [0.12, 1]] as const) {
    const p = [[-0.08 * a, -0.05 * b, 0], [0.08 * a, 0.05 * b, 0], [1.5 * a, 0.45 * b, -9], [-1.5 * a, -0.75 * b, -9]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[i]!);
      const k = i < 2 ? 0.16 : 0;
      col.push(k, k, k * 1.1);
    }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}

const char = new Color(0x55504c);
const white = new Color(0xffffff);

/** A racer's car: just what's seen of it (its driving is worked out elsewhere). */
export class CarView {
  readonly group = new Group();
  readonly pos = new Vector3();
  private readonly wheels: { mesh: Object3D; x: number; y: number; z: number; front: boolean }[];
  private readonly body: Group;
  private readonly floor: Mesh;
  private readonly lights = new Group();
  private readonly tail: Mesh[] = [];
  private readonly flames: Mesh[] = [];
  private readonly pool: Mesh;
  private readonly own: MeshBasicMaterial[] = [];
  private readonly brake: MeshBasicMaterial;
  private readonly fire: MeshBasicMaterial;
  private blink = 0;
  private flare = 0;
  /** Headlights on, 0…1. */
  lamps = 1;

  constructor(
    private readonly scene: Scene,
    readonly colour: number,
  ) {
    const s = (shared ??= new Shared());
    s.users++;
    const built = vehicleWithWheels('supercar', colour);
    const front = Math.min(...built.wheels.map((w) => w.z));
    this.wheels = built.wheels.map((w) => ({ ...w, front: w.z === front }));
    this.body = built.body;
    this.group.add(built.body);
    for (const w of this.wheels) {
      w.mesh.position.set(w.x, w.y, w.z);
      built.body.add(w.mesh);
    }
    const glow = (hex: number, map = true) => {
      const m = new MeshBasicMaterial({ color: hex, map: map ? s.tex : null, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });
      this.own.push(m);
      return m;
    };
    this.floor = new Mesh(s.under, s.shade);
    this.floor.renderOrder = 2;
    // Headlamps: a flare on each, their beams, and the light they throw down on the road.
    const lamp = glow(0xdfeaff);
    const ray = glow(0xc8d8ff, false);
    ray.vertexColors = true;
    for (const x of [-0.68, 0.68]) {
      const f = new Mesh(s.spot, lamp);
      f.scale.set(1.1, 0.5, 1);
      f.position.set(x, 0.63, -2.14);
      const b = new Mesh(s.beam, ray);
      b.position.set(x, 0.6, -2.15);
      this.lights.add(f, b);
    }
    this.pool = new Mesh(s.pool, glow(0x6c7a98));
    this.pool.position.set(0, 0.03, -10.4);
    this.lights.add(this.pool);
    this.brake = glow(0xff1420);
    for (const x of [-0.62, 0.62]) {
      const f = new Mesh(s.spot, this.brake);
      f.scale.set(1.25, 0.55, 1);
      f.position.set(x, 0.8, 2.2);
      this.tail.push(f);
      this.group.add(f);
    }
    this.fire = glow(0xffa860, false);
    for (const x of [-0.13, 0.13]) {
      const f = new Mesh(s.flame, this.fire);
      f.position.set(x, 0.42, 2.14);
      f.visible = false;
      this.flames.push(f);
      this.group.add(f);
    }
    for (const o of [this.floor, this.lights]) this.group.add(o);
    for (const m of [...this.tail, ...this.flames]) m.renderOrder = 6;
    this.lights.traverse((o) => (o.renderOrder = 4));
    scene.add(this.group);
  }

  /** A bang from the exhaust: a gear change, a launch. */
  pop(k = 1): void {
    this.flare = Math.max(this.flare, k);
  }

  show(p: CarPose, ghost: boolean, dt: number, braking = false, boost = false): void {
    this.pos.set(p.x, p.y, p.z);
    this.group.position.set(p.x, p.y + 0.03, p.z);
    poseQuat(p, this.group.quaternion);
    for (const w of this.wheels) w.mesh.rotation.set(-p.wheelTurn, w.front ? -p.steer * 0.42 : 0, 0);
    this.brake.opacity = braking ? 1 : 0.34;
    this.lights.visible = this.lamps > 0.02;
    if (this.lights.visible) for (const i of [0, 1, 2]) this.own[i]!.opacity = this.lamps;
    this.flare = Math.max(boost ? 0.75 : 0, this.flare - dt * 7);
    const f = this.flare;
    for (const m of this.flames) {
      m.visible = f > 0.05;
      const k = f * (0.75 + Math.random() * 0.5);
      m.scale.set(0.2 * f + 0.05, 0.2 * f + 0.05, 0.95 * k);
    }
    // Knocks show: the paint dulls and darkens.
    const paint = this.body.userData.townCar as MeshStandardMaterial | undefined;
    if (paint) paint.color.lerpColors(white, char, Math.min(0.7, p.scuffs * 0.7));
    // Just put back on the track: it flickers while it can't be touched.
    this.blink = ghost ? this.blink + dt : 0;
    this.group.visible = this.blink % 0.24 < 0.16;
  }

  dispose(): void {
    this.scene.remove(this.group);
    // (The shapes are shared with every other supercar.)
    dropTownCar(this.body);
    for (const m of this.own) m.dispose();
    if (shared && --shared.users === 0) {
      shared.dispose();
      shared = null;
    }
  }
}
