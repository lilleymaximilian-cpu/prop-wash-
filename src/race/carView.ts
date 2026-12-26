import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Euler, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, type MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, type Scene, ShaderMaterial, SphereGeometry, Vector3, Vector4 } from 'three';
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
  readonly soot = new MeshBasicMaterial({ color: 0x0b0a0c });
  readonly flame = tongue();
  readonly shade = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vU; void main() { vec2 q = abs(vU); float a = smoothstep(1.0, 0.52, q.x) * smoothstep(1.0, 0.72, q.y); gl_FragColor = vec4(0.0, 0.0, 0.01, a * 0.78); }',
  });
  /** The tail lamps' panes: the hooked pair, the short one on the wing, the race lamp in the diffuser, and the haze round them all. */
  readonly rear = panes([[0, 0.72, 2.288, 1.02, 0.28, 0], [0, 1.508, 2.437, 0.24, 0.12, 1], [0, 0.345, 2.468, 0.24, 0.24, 3], [0, 0.72, 2.5, 1.9, 1.0, 2]]);
  /** What casts the car's shadow: its outline (the body itself has forty thousand corners). */
  readonly shadow = outline();
  users = 0;
  dispose(): void {
    for (const g of [this.under, this.spot, this.flame, this.shadow, this.rear]) g.dispose();
    this.tex.dispose();
    this.shade.dispose();
    this.soot.dispose();
  }
}
let shared: Shared | null = null;

function outline(): BufferGeometry {
  const k = new Sculpt();
  k.plate([[-2.3, 0.18], [1.95, 0.2], [2.32, 0.6], [2.3, 0.95], [1.4, 0.95], [-1.0, 0.82], [-2.3, 0.6]], 0, 1.9, 0xffffff);
  k.plate([[-0.7, 0.8], [1.8, 0.88], [0.9, 1.14], [0.4, 1.18], [0.1, 1.15]], 0, 1.2, 0xffffff);
  k.plate([[1.92, 1.35], [2.4, 1.46], [2.4, 1.5], [1.92, 1.4]], 0, 2.0, 0xffffff);
  for (const x of [-0.46, 0.46]) k.plate([[1.65, 0.85], [1.9, 0.85], [2.12, 1.38], [1.96, 1.38]], x, 0.05, 0xffffff);
  return k.build().rotateY(-Math.PI / 2);
}

/** A tongue of flame along +Z: bright at the pipe, tapering and fading to nothing. */
function tongue(): BufferGeometry {
  const g = new SphereGeometry(0.5, 10, 10).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const at = g.getAttribute('position');
  const c = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const z = Math.min(1, Math.max(0, at.getZ(i)));
    const k = (1 - z) ** 1.6;
    at.setXY(i, at.getX(i) * (1.1 - 0.8 * z), at.getY(i) * (1.1 - 0.8 * z));
    c.set([k, k * (0.75 - 0.4 * z), k * (0.55 - 0.5 * z)], i * 3);
  }
  g.setAttribute('color', new Float32BufferAttribute(c, 3));
  return g;
}

/** Flat panes facing backwards: middle, half size, and which kind each is. */
function panes(list: number[][]): BufferGeometry {
  const pos: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  list.forEach(([x, y, z, w, h, kind], i) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      pos.push(x! + a * w!, y! + b * h!, z!);
      at.push(a * w!, b * h!, kind!);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('at', new Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

/**
 * One car's tail lamps, drawn by sums so they're crisp close up and never
 * flicker far off. `uOn` 0…1 is the brakes: the hooked pair burn white-hot,
 * and the wing's short lamp and the diffuser's block of LEDs,
 * glowing faintly until then, burn with them.
 */
function lampMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uOn: { value: 0 } },
    vertexShader: `attribute vec3 at; varying vec3 vAt; varying float vFace;
      void main() {
        vAt = at;
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        vFace = clamp(dot(normalize(normalMatrix * vec3(0.0, 0.0, 1.0)), normalize(-eye.xyz)), 0.0, 1.0);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `uniform float uOn; varying vec3 vAt; varying float vFace;
      float box(vec2 p, vec2 c, vec2 h) { vec2 q = abs(p - c) - h; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
      float line(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
      void main() {
        vec2 p = vec2(abs(vAt.x), vAt.y);
        float px = max(fwidth(vAt.y), 0.0005);
        vec3 c = vec3(0.0);
        vec3 red = vec3(1.0, 0.035, 0.03);
        if (vAt.z < 0.5) {
          float bar = min(line(p, vec2(0.30, 0.055), vec2(0.86, 0.065)), min(line(p, vec2(0.86, 0.065), vec2(0.86, -0.02)), line(p, vec2(0.86, -0.02), vec2(0.74, -0.065)))) - 0.011 - 0.005 * uOn;
          float fins = line(p, vec2(0.36, -0.005), vec2(0.74, 0.0)) - 0.009;
          float a = 1.0 - smoothstep(-px, px, bar);
          float b = (1.0 - smoothstep(-px, px, fins)) * uOn;
          float hot = uOn * (a * smoothstep(0.004, -0.016, bar) + b * 0.75);
          float bleed = exp(-max(bar, 0.0) * 26.0) * (0.16 + 0.7 * uOn) + exp(-max(fins, 0.0) * 34.0) * 0.45 * uOn;
          bleed *= smoothstep(0.28, 0.18, abs(vAt.y)) * smoothstep(1.02, 0.9, p.x);
          c = red * (a * (0.45 + 0.55 * uOn) + b + bleed) + vec3(0.0, 0.72, 0.58) * hot;
        } else if (vAt.z < 1.5) {
          float s = box(p, vec2(0.0), vec2(0.105, max(0.0095, px * 0.9)));
          float on = 0.2 + 0.8 * uOn;
          float a = (1.0 - smoothstep(-px, px, s)) * on;
          c = red * (a + exp(-max(s, 0.0) * 24.0) * (0.1 + 0.7 * uOn) * smoothstep(0.12, 0.05, abs(vAt.y)) * smoothstep(0.24, 0.17, p.x)) + vec3(0.0, 0.66, 0.54) * a * uOn;
        } else if (vAt.z > 2.5) {
          // Fifteen LEDs; from far off they run together into one block.
          float all = box(p, vec2(0.0), vec2(0.0405, 0.0675));
          vec2 cell = abs(fract((vAt.xy + 0.0135) / 0.027) - 0.5) * 0.027;
          float one = 1.0 - smoothstep(-px, px, max(cell.x, cell.y) - 0.0105);
          float a = (1.0 - smoothstep(-px, px, all)) * mix(one, 0.8, smoothstep(0.004, 0.012, px)) * (0.2 + 0.8 * uOn);
          c = red * (a + exp(-max(all, 0.0) * 22.0) * (0.1 + 0.65 * uOn) * smoothstep(0.24, 0.12, length(vAt.xy))) + vec3(0.0, 0.7, 0.58) * a * uOn;
        } else {
          vec2 q = vec2(max(p.x - 0.5, 0.0) / 1.4, vAt.y / 0.95);
          float h = max(0.0, 1.0 - length(q));
          c = red * h * h * h * (0.07 + 0.8 * uOn);
        }
        gl_FragColor = vec4(c * smoothstep(0.0, 0.3, vFace), 1.0);
      }`,
  });
}

const char = new Color(0x55504c);
const white = new Color(0xffffff);

/** The road's headlight slots, and which are in use. */
const beams = live.uBeams.value;
const taken = new Set<Vector4>();
const stops = live.uStops.value;

/** A racer's car: just what's seen of it (its driving is worked out elsewhere). */
export class CarView {
  readonly group = new Group();
  readonly pos = new Vector3();
  private readonly wheels: { mesh: Object3D; x: number; y: number; z: number; front: boolean }[];
  private readonly body: Group;
  private readonly floor: Mesh;
  private readonly lights = new Group();
  private readonly flames: Mesh[] = [];
  /** This car's headlights on the road (the road works them out). */
  private readonly beam = beams.find((b) => !taken.has(b)) ?? new Vector4();
  private readonly own: MeshBasicMaterial[] = [];
  /** Its brake lights on the road, and on the car (0…1: up in a blink, down like a filament). */
  private readonly stop: Vector4;
  private readonly rearLamps: ShaderMaterial;
  private lit = 0;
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
    const built = vehicleWithWheels('supercar', colour, true);
    const front = Math.min(...built.wheels.map((w) => w.z));
    this.wheels = built.wheels.map((w) => ({ ...w, front: w.z === front }));
    this.body = built.body;
    this.group.add(built.body);
    for (const w of this.wheels) {
      // (On the road, not on the body: it moves on its springs between them.)
      w.mesh.position.set(w.x, w.y, w.z);
      this.group.add(w.mesh);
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
    for (const x of [-0.74, 0.74]) {
      const f = new Mesh(s.spot, lamp);
      f.scale.set(1.1, 0.5, 1);
      f.position.set(x, 0.63, -2.24);
      this.lights.add(f);
    }
    taken.add(this.beam);
    this.stop = stops[beams.indexOf(this.beam)] ?? new Vector4();
    this.rearLamps = lampMaterial();
    const rear = new Mesh(s.rear, this.rearLamps);
    rear.renderOrder = 6;
    built.body.add(rear);
    this.fire = glow(0xffa050, false);
    this.fire.vertexColors = true;
    // Out of the pipes, ahead of the back wheels and swept back.
    for (const x of [-1, 1]) {
      const f = new Mesh(s.flame, this.fire);
      f.position.set(x * 1.05, 0.225, 0.56);
      f.rotation.y = x * 0.9;
      f.visible = false;
      this.flames.push(f);
      this.group.add(f);
    }
    for (const o of [this.floor, this.lights]) this.group.add(o);
    for (const m of this.flames) m.renderOrder = 6;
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
    for (const w of this.wheels) w.mesh.rotation.set(-p.wheelTurn, w.front ? -p.steer : 0, 0);
    this.body.position.y = p.heave;
    this.body.rotation.set(p.leanP, 0, p.leanR);
    this.lit = braking ? Math.min(1, this.lit + dt * 28) : Math.max(0, this.lit - dt * 9);
    this.rearLamps.uniforms.uOn!.value = this.lit;
    const thrown = 0.1 + 0.9 * this.lit;
    this.stop.set(p.x, p.z, Math.sin(p.heading) * thrown, -Math.cos(p.heading) * thrown);
    this.lights.visible = this.lamps > 0.02;
    if (this.lights.visible) this.own[0]!.opacity = this.lamps;
    this.beam.set(p.x, p.z, Math.sin(p.heading) * this.lamps, -Math.cos(p.heading) * this.lamps);
    this.flare = Math.max(boost ? 0.75 : 0, this.flare - dt * 7);
    const f = this.flare;
    for (const m of this.flames) {
      m.visible = f > 0.05;
      const k = f * (0.75 + Math.random() * 0.5);
      m.scale.set(0.1 * f + 0.06, 0.1 * f + 0.06, 0.8 * k);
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
    this.stop.set(0, 0, 0, 0);
    this.rearLamps.dispose();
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
