import { AdditiveBlending, type BufferGeometry, CircleGeometry, Color, DoubleSide, Euler, Group, Mesh, MeshBasicMaterial, type MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, type Scene, ShaderMaterial, SphereGeometry, Vector3, Vector4 } from 'three';
import { SHADOW_LAYER } from '../world/sky';
import { live } from './dusk';
import { Sculpt } from './sculpt';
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
  readonly bore = new CircleGeometry(0.06, 16);
  readonly soot = new MeshBasicMaterial({ color: 0x0b0a0c });
  readonly flame = new SphereGeometry(0.5, 8, 6).translate(0, 0, 0.5);
  readonly shade = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vU; void main() { vec2 q = abs(vU); float a = smoothstep(1.0, 0.52, q.x) * smoothstep(1.0, 0.72, q.y); gl_FragColor = vec4(0.0, 0.0, 0.01, a * 0.78); }',
  });
  /** What casts the car's shadow: its outline (the body itself has forty thousand corners). */
  readonly shadow = outline();
  users = 0;
  dispose(): void {
    for (const g of [this.under, this.spot, this.bore, this.flame, this.shadow]) g.dispose();
    this.tex.dispose();
    this.shade.dispose();
    this.soot.dispose();
  }
}
let shared: Shared | null = null;

function outline(): BufferGeometry {
  const k = new Sculpt();
  k.plate([[-2.12, 0.2], [2.12, 0.2], [2.14, 0.84], [1.2, 0.92], [-0.9, 0.8], [-2.14, 0.5]], 0, 1.76, 0xffffff);
  k.plate([[-0.8, 0.8], [1.6, 0.88], [0.75, 1.13], [0.1, 1.13]], 0, 1.14, 0xffffff);
  k.plate([[1.86, 1.2], [2.22, 1.24], [2.22, 1.28], [1.86, 1.25]], 0, 1.72, 0xffffff);
  for (const x of [-0.5, 0.5]) k.plate([[1.8, 0.8], [1.95, 0.8], [2.08, 1.2], [1.96, 1.2]], x, 0.05, 0xffffff);
  return k.build().rotateY(-Math.PI / 2);
}

const char = new Color(0x55504c);
const white = new Color(0xffffff);

/** The road's headlight slots, and which are in use. */
const beams = live.uBeams.value;
const taken = new Set<Vector4>();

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
  /** This car's headlights on the road (the road works them out). */
  private readonly beam = beams.find((b) => !taken.has(b)) ?? new Vector4();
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
    built.body.traverse((o) => (o.castShadow = false));
    const cast = new Mesh(s.shadow, s.soot);
    cast.castShadow = true;
    cast.layers.set(SHADOW_LAYER);
    built.body.add(cast);
    this.floor = new Mesh(s.under, s.shade);
    this.floor.renderOrder = 2;
    // Headlamps: a flare on each.
    const lamp = glow(0xdfeaff);
    for (const x of [-0.68, 0.68]) {
      const f = new Mesh(s.spot, lamp);
      f.scale.set(1.1, 0.5, 1);
      f.position.set(x, 0.63, -2.14);
      this.lights.add(f);
    }
    taken.add(this.beam);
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
      f.position.set(x, 0.55, 2.3);
      f.visible = false;
      this.flames.push(f);
      const hole = new Mesh(s.bore, s.soot);
      hole.position.set(x, 0.55, 2.376);
      this.group.add(hole);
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
    if (this.lights.visible) this.own[0]!.opacity = this.lamps;
    this.beam.set(p.x, p.z, Math.sin(p.heading) * this.lamps, -Math.cos(p.heading) * this.lamps);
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
    this.beam.set(0, 0, 0, 0);
    taken.delete(this.beam);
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
