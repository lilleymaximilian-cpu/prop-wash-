import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Points, RingGeometry, ShaderMaterial, type MeshLambertMaterial, type Object3D } from 'three';
import { StaticBuilder } from '../world/builder';
import { ArmyVehicle, armyPaint, armyReady } from './army';

export function build(draw: (b: StaticBuilder) => void): Mesh {
  const b = new StaticBuilder(null, 17);
  b.setFrame(0, 0, 0);
  draw(b);
  const mesh = b.build();
  mesh.castShadow = true;
  return mesh;
}

/** How a helicopter's drawn when its detailed model isn't there (or it hasn't one: the police's). */
export interface PlainHeli {
  body: (b: StaticBuilder) => void;
  rotor: (b: StaticBuilder) => void;
  tail: (b: StaticBuilder) => void;
  mast: readonly [number, number, number];
  tailAt: readonly [number, number, number];
}

const CHARRED = new Color(0x2a2724);
const WHITE = new Color(0xffffff);
/** The smear a rotor makes at full speed: one faint disc each, shared. */
const discs = new Map<number, RingGeometry>();
const smear = new MeshBasicMaterial({ color: 0x15171a, transparent: true, opacity: 0.13, depthWrite: false, side: DoubleSide });

type At = readonly [number, number, number];
/** Where its lights are: the left (red) and right (green) ones, the white one on the tail, and the flashing red ones above and below. */
const LIGHTS: Record<string, readonly [port: At, starboard: At, tail: At, above: At, below: At]> = {
  gunship: [[-2.84, 1.82, -0.2], [2.84, 1.82, -0.2], [0, 4.35, 10.4], [0, 4.55, 9.9], [0, 0.55, 0.8]],
  lifter: [[-1.8, 1.05, -0.25], [1.8, 1.05, -0.25], [0, 4.9, 5.92], [0, 5.16, 5.3], [0, 0.42, 0]],
  police: [[-1.24, 2.55, 5.67], [1.24, 2.55, 5.67], [0, 3.47, 7.36], [0, 3.8, 6.7], [0, 0.6, 0.6]],
};
/** One material for every helicopter's lights: a hot point and the haze round it. */
const lamps = new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  uniforms: { time: { value: 0 } },
  vertexShader: `
    attribute vec4 tint; varying vec3 vC; uniform float time;
    void main() {
      vec4 e = modelViewMatrix * vec4(position, 1.0);
      e.xyz -= normalize(e.xyz) * 0.12;
      gl_Position = projectionMatrix * e;
      float beat = fract(time * 0.9 + modelMatrix[3].x * 0.01);
      float on = tint.a > 0.5 ? smoothstep(0.0, 0.03, beat) * (1.0 - smoothstep(0.07, 0.16, beat)) : 1.0;
      vC = tint.rgb * on;
      gl_PointSize = clamp((tint.a > 0.5 ? 900.0 : 560.0) / -e.z, 3.0, 90.0);
    }`,
  fragmentShader: `
    varying vec3 vC;
    void main() {
      float r = length(gl_PointCoord - 0.5) * 2.0;
      float k = max(0.0, 1.0 - r);
      float hot = smoothstep(0.22, 0.05, r);
      gl_FragColor = vec4(vC * (k * k * 0.55 + hot) + vec3(hot * 0.5) * step(0.01, dot(vC, vec3(1.0))), 1.0);
    }`,
});
const lampSets = new Map<string, BufferGeometry>();
function lampSet(id: string): BufferGeometry {
  let g = lampSets.get(id);
  if (!g) {
    const at = LIGHTS[id] ?? LIGHTS.police!;
    g = new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(at.flat(), 3))
      .setAttribute('tint', new Float32BufferAttribute([1, 0.05, 0.03, 0, 0.04, 1, 0.25, 0, 0.9, 0.95, 1, 0, 1, 0.08, 0.04, 1, 1, 0.08, 0.04, 1], 4));
    lampSets.set(id, g);
  }
  return g;
}

/**
 * A helicopter's body and everything on it that turns: the army's from their
 * detailed models (strike/army.ts), or plain boxes and rods. `rotor` goes round
 * its mast; `tail` is the tail rotor or, on the big one, the second main rotor
 * turning the other way.
 */
export class HeliModel {
  readonly group = new Group();
  readonly army: ArmyVehicle | null;
  readonly body: Object3D;
  readonly rotor: Object3D;
  readonly tail: Object3D;
  private readonly disc: Mesh[] = [];
  private readonly lights: Points;

  constructor(id: string | null, plain: PlainHeli, seed = 0, /** The rotor's radius (m), and the second main one's. */ radius = 7, private readonly twin = false) {
    this.army = id && armyReady(id) ? new ArmyVehicle(id, armyPaint(id, seed)) : null;
    const a = this.army;
    this.body = a?.body ?? build(plain.body);
    if (a) {
      this.rotor = a.pieces.get('rotor')!;
      this.tail = a.pieces.get('tail')!;
    } else {
      this.rotor = build(plain.rotor);
      this.rotor.position.set(...plain.mast);
      this.tail = build(plain.tail);
      this.tail.position.set(...plain.tailAt);
    }
    this.lights = new Points(lampSet(id ?? 'police'), lamps);
    this.lights.visible = false;
    this.lights.renderOrder = 4;
    this.group.add(this.body, this.rotor, this.tail, this.lights);
    for (const at of [this.rotor, ...(twin ? [this.tail] : [])]) {
      if (!discs.has(radius)) discs.set(radius, new RingGeometry(radius * 0.18, radius, 40).rotateX(-Math.PI / 2) as RingGeometry);
      const m = new Mesh(discs.get(radius)!, smear);
      m.position.copy(at.position);
      m.position.y += 0.02;
      m.visible = false;
      m.renderOrder = 3;
      this.disc.push(m);
      this.group.add(m);
    }
  }

  /** The rotors where they've turned to (rad); `spool` 0 stopped to 1 at speed. */
  spin(main: number, tail: number, spool: number): void {
    this.rotor.rotation.set(0, main, 0);
    if (this.twin) this.tail.rotation.set(0, -main + Math.PI / 3, 0);
    else this.tail.rotation.set(tail, 0, 0);
    this.lights.visible = spool > 0.05 && this.tail.visible;
    lamps.uniforms.time!.value = (performance.now() / 1000) % 1000;
    for (const d of this.disc) d.visible = spool > 0.55 && this.tail.visible;
  }

  /** Whole, or a burnt-out wreck with its tail rotor gone. */
  wreck(on: boolean): void {
    this.tail.visible = !on;
    if (on) this.lights.visible = false;
    if (this.army) this.army.hurt(on ? 2 : 0);
    else ((this.body as Mesh).material as MeshLambertMaterial).color.copy(on ? CHARRED : WHITE);
  }

  /** Hit but still flying: scorched, up to 1. */
  hurt(k: number): void {
    this.army?.hurt(k);
  }
}
