/*
 * What the bank looks and sounds like while it's being robbed: the lights go
 * red, beacons turn, steel shutters come down over the windows, the vault
 * blows a gust of notes when it opens, and money gets everywhere.
 *
 * It only watches how the job stands (heist.stage), which everyone in a room
 * has the same, so nobody needs telling anything: each player's game puts on
 * the same show.
 */
import {
  AdditiveBlending, BufferAttribute, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4,
  MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, Vector3, type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CollisionWorld } from '../physics/collision';
import type { Effects } from '../strike/effects';
import type { BankProps } from '../world/structures/bank';
import type { Doors } from '../world/doors';
import { BANK_BASEMENT, bankPoint, BEACON_STEP } from '../world/structures/bank';
import { terrainHeight } from '../world/terrain';
import { BANK } from '../world/layout';
import { HEIST, type LootKind } from './config';

/** How the job stands, as far as it shows. */
export interface Stage {
  /** Which job it is (a new one starts from scratch). */
  id: number;
  /** The alarm's gone off, and the place hasn't been put straight since. */
  lockdown: boolean;
  /** Still in there: the beacons turn. */
  live: boolean;
  lots: readonly { kind: LootKind; at: Vector3; gone: boolean }[];
  bags: readonly { id: number; at: Vector3 }[];
  /** Whoever's carrying something: how full it is (0-1), where, and whether they're on their feet. */
  carriers: readonly { n: number; at: Vector3; full: number; up: boolean }[];
  /** Handed over at the drop-off, and where that is. */
  got: number;
  drop: Vector3;
  drilling: boolean;
}

export interface ShowHooks {
  scene: Scene;
  props: BankProps;
  doors: Doors;
  collision: CollisionWorld;
  effects: Effects;
  /** `level` 0-1, quieter with distance already. */
  sound: (what: 'vault' | 'shutters' | 'notes' | 'gold', level: number) => void;
}

const MOOD = HEIST.show;
const NOTES = MOOD.notes.max;
// (Nothing here flashes on and off: the beacons swing round.)
const ROUND = MOOD.beaconSec;
const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);
const DOWN = new Vector3(0, -1, 0);
const m4 = new Matrix4();
const q = new Quaternion();
const q2 = new Quaternion();
const v = new Vector3();
const s3 = new Vector3();

interface Note {
  p: Vector3;
  v: Vector3;
  floor: number;
  /** Seconds left; under a second and a half it shrinks away. */
  left: number;
  yaw: number;
  spin: number;
  /** Where it is in its flutter. */
  sway: number;
  down: boolean;
}

export class BankShow {
  private readonly notes: InstancedMesh;
  private readonly flying: Note[] = [];
  private readonly beams: InstancedMesh;
  private readonly domes: InstancedMesh;
  private readonly beaconBits = new Group();
  private readonly shutter = { value: 0 };
  private readonly glare = { value: 0 };
  private readonly handles: number[];
  private shut = 0;
  private solid = false;
  private red = 0;
  private time = 0;
  /** Seconds since the lights went red. */
  private since = 0;

  private id = 0;
  private gone = 0;
  private bagId = 0;
  private got = 0;
  private vaultOpen = false;
  private gust = 0;
  private spark = 0;
  private readonly drips = new Map<number, { t: number; was: Vector3 }>();
  private readonly plain: { light: Color; glow: Color };
  private readonly at = new Vector3(BANK.x, terrainHeight(BANK.x, BANK.z) + 2, BANK.z);
  private readonly mouth: Vector3;
  private readonly bit: Vector3;

  constructor(private readonly h: ShowHooks) {
    const { props, scene, collision } = h;
    const ground = terrainHeight(BANK.x, BANK.z);
    const spot = (x: number, y: number, z: number) => {
      const p = bankPoint(x, z);
      return new Vector3(p.x, ground + y, p.z);
    };
    this.mouth = spot(-2.9, BANK_BASEMENT + 1.1, 1);
    this.bit = spot(-2.5, BANK_BASEMENT + 1.25, 1);
    this.plain = { light: props.light.color.clone(), glow: props.light.emissive.clone() };

    // The shutters: one mesh, let down out of the box above each window (whatever's still in the box isn't drawn).
    const { shutters } = props;
    const mat = new MeshLambertMaterial({ vertexColors: true, color: 0x9a9a9a, emissive: 0xfff3e0, emissiveIntensity: 0.42 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uUp = this.shutter;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uUp;\nvarying float vHigh;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += uUp;\nvHigh = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vHigh;')
        .replace('vec3 totalEmissiveRadiance = emissive;', `if (vHigh > ${shutters.top.toFixed(3)}) discard;\n\tvec3 totalEmissiveRadiance = emissive * vColor.rgb;`);
    };
    shutters.mesh.material = mat;
    this.steel = mat;
    scene.add(shutters.mesh);
    this.handles = shutters.boxes.map((b) => collision.addBox(b.c, b.half));
    for (const i of this.handles) collision.setColliderEnabled(i, false);

    // The beacons: a black base, a red dome, and two beams out of it that swing round.
    const n = props.beacons.length;
    const base = new CylinderGeometry(0.1, 0.12, 0.07, 18).translate(0, 0.035, 0);
    const bases = new InstancedMesh(base, props.light, n);
    this.domes = new InstancedMesh(new SphereGeometry(0.085, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.5, 1).translate(0, 0.07, 0), new MeshBasicMaterial({ color: 0x4a0d08, toneMapped: false }), n);
    const cone = new ConeGeometry(0.62, 2.6, 16, 1, true).translate(0, -1.3, 0).rotateZ(Math.PI / 2);
    const fade = cone.getAttribute('position');
    // Bright at the lamp, gone by the far end, and soft at the sides.
    const along = new Float32Array(fade.count);
    for (let i = 0; i < fade.count; i++) along[i] = Math.abs(fade.getX(i)) < 0.2 ? 1 : 0;
    cone.setAttribute('along', new BufferAttribute(along, 1));
    const other = cone.clone().rotateY(Math.PI);
    this.beams = new InstancedMesh(mergeGeometries([cone, other]), new ShaderMaterial({
      uniforms: { uOn: this.glare },
      vertexShader: `attribute float along; varying float vA; varying vec3 vN; varying vec3 vE;
void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vA = along; vN = normalMatrix * mat3(instanceMatrix) * normal; vE = -p.xyz; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform float uOn; varying float vA; varying vec3 vN; varying vec3 vE;
void main() { float e = abs(dot(normalize(vN), normalize(vE))); gl_FragColor = vec4(vec3(1.0, 0.07, 0.03) * vA * vA * e * e * 0.55 * uOn, 1.0); }`,
      transparent: true, blending: AdditiveBlending, side: DoubleSide, depthWrite: false, toneMapped: false,
    }), n);
    this.beams.renderOrder = 4;
    props.beacons.forEach((b, i) => {
      q.setFromUnitVectors(UP, b.out);
      m4.compose(b.at, q, ONE);
      bases.setMatrixAt(i, m4);
      this.domes.setMatrixAt(i, m4);
    });
    for (const m of [bases, this.domes, this.beams]) {
      m.frustumCulled = false;
      this.beaconBits.add(m);
    }
    scene.add(this.beaconBits);

    this.notes = new InstancedMesh(new PlaneGeometry(0.19, 0.1).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map: note(), side: DoubleSide, emissive: 0x33402f }), NOTES);
    this.notes.instanceMatrix.setUsage(DynamicDrawUsage);
    this.notes.frustumCulled = false;
    this.notes.count = 0;
    this.notes.visible = false;
    scene.add(this.notes);
  }
  private readonly steel: MeshLambertMaterial;

  update(dt: number, s: Stage, eye: Vector3): void {
    this.time += dt;
    const far = eye.distanceTo(this.at);
    this.beaconBits.visible = far < 60;
    this.watch(dt, s, eye);
    this.lights(dt, s, far);
    this.shutters(dt, s, far);
    this.flutter(dt);
  }

  /** Has something just happened? */
  private watch(dt: number, s: Stage, eye: Vector3): void {
    const { doors } = this.h;
    const gone = s.lots.filter((l) => l.gone).length;
    const newest = s.bags.reduce((a, b) => Math.max(a, b.id), 0);
    if (s.id !== this.id) {
      // Just joined (or a new job): what's already gone went without us.
      this.id = s.id;
      this.lastGone = s.lots.map((l) => l.gone);
      this.gone = gone;
      this.bagId = newest;
      this.got = s.got;
    }
    if (gone !== this.gone) {
      s.lots.forEach((l, i) => {
        if (!l.gone || this.lastGone[i]) return;
        const near = level(l.at, eye, 6);
        if (l.kind === 'gold') this.h.sound('gold', near);
        else {
          this.h.sound('notes', near);
          this.throw(v.copy(l.at).setY(l.at.y + 1), l.kind === 'box' ? 5 : MOOD.notes.stack, 0.9, 1.3);
        }
      });
      this.gone = gone;
      this.lastGone = s.lots.map((l) => l.gone);
    }
    if (newest > this.bagId) for (const b of s.bags) if (b.id > this.bagId) this.throw(v.copy(b.at).setY(b.at.y + 0.9), MOOD.notes.dropped, 1.6, 2);
    this.bagId = Math.max(this.bagId, newest);
    if (s.got > this.got) this.throw(v.copy(s.drop).setY(s.drop.y + 1.2), MOOD.notes.handed, 1.8, 3);
    this.got = s.got;

    // The vault: a gust out of it as the door comes off its seat.
    const open = doors.isOpen(doors.named('VAULT DOOR'));
    if (open && !this.vaultOpen && s.lots.length) {
      this.h.sound('vault', level(this.mouth, eye, 14));
      this.gust = 3.3;
    }
    this.vaultOpen = open;
    if (this.gust > 0 && (this.gust -= dt) <= 0) {
      for (let i = 0; i < MOOD.notes.vault; i++) this.add(v.copy(this.mouth).add(s3.set(0.6 * Math.random(), (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6)), s3.set(-2 - Math.random() * 4.5, 0.4 + Math.random() * 1.8, (Math.random() - 0.5) * 2.4), this.mouth.y - 1.1);
    }

    // Out of the top of the bag as you run.
    for (const c of s.carriers) {
      let d = this.drips.get(c.n);
      if (!d) this.drips.set(c.n, (d = { t: 0.5, was: c.at.clone() }));
      const speed = d.was.distanceTo(c.at) / Math.max(dt, 1e-3);
      d.was.copy(c.at);
      if (!c.up || speed < 2.4 || speed > 12 || c.full < 0.12) continue;
      if ((d.t -= dt * (0.5 + 1.6 * c.full)) > 0) continue;
      d.t = 0.6 + Math.random() * 0.8;
      this.throw(v.copy(c.at).setY(c.at.y + 1.25), 1, 0.4, 0.7);
    }
    if (s.drilling && eye.distanceTo(this.bit) < 30 && (this.spark -= dt) <= 0) {
      this.spark = 0.09 + Math.random() * 0.16;
      this.h.effects.grind(this.bit, s3.set(-1, 0, 0), this.mouth.y - 1.1);
    }
  }
  private lastGone: boolean[] = [];

  private lights(dt: number, s: Stage, far: number): void {
    const goal = s.lockdown ? 1 : 0;
    this.since = s.lockdown ? this.since + dt : 0;
    if (this.red === goal && !goal) return;
    this.red += Math.sign(goal - this.red) * Math.min(Math.abs(goal - this.red), dt / MOOD.dimSec);
    const { light, bulbs, alarm } = this.h.props;
    // The mains drop out: just enough to see by, and the beacons sweeping red round the walls (see bank.ts).
    const turning = s.live ? 1 : 0;
    const swell = turning * (0.5 + 0.5 * Math.cos((this.time / ROUND) * Math.PI * 2));
    const k = this.red;
    light.emissive.copy(this.plain.glow).lerp(tint.setRGB(0.19, 0.18, 0.2), k);
    light.color.copy(this.plain.light).multiplyScalar(1 - 0.7 * k);
    alarm.uTurn.value = (this.time / ROUND) * Math.PI * 2;
    alarm.uRed.value += (k * turning - alarm.uRed.value) * Math.min(1, dt * 5);
    for (const b of bulbs) b.color.setRGB(1 - 0.62 * k, 1 - 0.74 * k, 1 - 0.78 * k);
    this.steel.emissive.setRGB(0.22, 0.2, 0.21);
    if (far > 60) return;
    (this.domes.material as MeshBasicMaterial).color.setHex(0x4a0d08).lerp(tint.setHex(0xff3a24), k * (turning ? 0.55 + 0.45 * swell : 0.3));
    this.beams.visible = turning > 0 && k > 0.1;
    if (!this.beams.visible) return;
    this.glare.value = k;
    this.h.props.beacons.forEach((b, i) => {
      // Turning about the way it points out of the wall.
      q.setFromUnitVectors(UP, b.out).multiply(q2.setFromAxisAngle(UP, (this.time / ROUND) * Math.PI * 2 + i * BEACON_STEP));
      m4.compose(v.copy(b.at).addScaledVector(b.out, 0.12), q, ONE);
      this.beams.setMatrixAt(i, m4);
    });
    this.beams.instanceMatrix.needsUpdate = true;
  }

  private shutters(dt: number, s: Stage, far: number): void {
    const { mesh, drop } = this.h.props.shutters;
    // A moment after the bell, down they come.
    const goal = s.lockdown && this.since > MOOD.shutterWait ? 1 : 0;
    if (goal && this.shut === 0) this.h.sound('shutters', 1 / (1 + (far / 16) ** 2));
    this.shut = goal ? Math.min(1, this.shut + dt / MOOD.shutterSec) : Math.max(0, this.shut - dt / 4);
    mesh.visible = this.shut > 0 && far < 120;
    this.h.props.shutters.shut = this.shut === 1;
    // Falling: quicker and quicker, with a knock at the bottom.
    this.shutter.value = drop * (1 - this.shut ** 1.7);
    const solid = this.shut > 0.75;
    if (solid !== this.solid) {
      this.solid = solid;
      for (const i of this.handles) this.h.collision.setColliderEnabled(i, solid);
    }
  }

  // ------------------------------------------------------------ money

  /** Up in the air with `n` of them. */
  private throw(from: Vector3, n: number, out: number, up: number): void {
    const at = from.clone();
    const down = this.h.collision.rayStatic(at, DOWN, 6, true);
    const floor = at.y - (down ?? 1);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = out * (0.3 + Math.random());
      this.add(v.copy(at).add(s3.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.4)), s3.set(Math.cos(a) * r, up * (0.4 + Math.random() * 0.8), Math.sin(a) * r), floor);
    }
  }
  private add(p: Vector3, speed: Vector3, floor: number): void {
    if (this.flying.length >= NOTES) this.flying.shift();
    this.flying.push({ p: p.clone(), v: speed.clone(), floor, left: MOOD.notes.lieSec * (0.6 + Math.random() * 0.5), yaw: Math.random() * 7, spin: (Math.random() - 0.5) * 7, sway: Math.random() * 7, down: false });
  }

  private flutter(dt: number): void {
    const f = this.flying;
    this.notes.visible = f.length > 0;
    if (!f.length || dt <= 0) return;
    let k = 0;
    for (let i = 0; i < f.length; i++) {
      const n = f[i]!;
      if ((n.left -= dt) <= 0) continue;
      f[k] = n;
      if (!n.down) {
        // Light as it is, the air stops it almost at once; then it slips from side to side on the way down.
        const drag = Math.exp(-2.1 * dt);
        n.v.x *= drag;
        n.v.z *= drag;
        n.v.y = Math.max(-0.85, n.v.y - 4.2 * dt);
        n.sway += dt * 4.4;
        n.yaw += n.spin * dt;
        n.p.addScaledVector(n.v, dt);
        n.p.x += Math.cos(n.yaw) * Math.cos(n.sway) * 0.7 * dt;
        n.p.z += Math.sin(n.yaw) * Math.cos(n.sway) * 0.7 * dt;
        if (n.p.y < n.floor + 0.02 && n.v.y < 0) {
          n.p.y = n.floor + 0.012 + (i % 9) * 0.0015;
          n.down = true;
        }
      }
      q.setFromAxisAngle(UP, -n.yaw);
      if (!n.down) q.multiply(q2.setFromAxisAngle(s3.set(0, 0, 1), Math.sin(n.sway) * 0.95)).multiply(q2.setFromAxisAngle(s3.set(1, 0, 0), Math.cos(n.sway * 0.7) * 0.5));
      this.notes.setMatrixAt(k++, m4.compose(n.p, q, s3.setScalar(Math.min(1, n.left / 1.5))));
    }
    f.length = k;
    this.notes.count = k;
    this.notes.instanceMatrix.needsUpdate = true;
  }
}

const tint = new Color();
const level = (at: Vector3, eye: Vector3, reach: number): number => 1 / (1 + (at.distanceTo(eye) / reach) ** 1.6);

/** Nobody's real money: a green slip with a border, a roundel and a £. */
function note(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#a9c79f';
  g.fillRect(0, 0, 128, 64);
  g.strokeStyle = '#4c7a4e';
  g.lineWidth = 4;
  g.strokeRect(5, 5, 118, 54);
  g.fillStyle = '#6f9b6c';
  g.beginPath();
  g.arc(64, 32, 19, 0, 7);
  g.fill();
  g.fillStyle = '#e9f2e0';
  g.font = '700 28px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('£', 64, 33);
  g.fillStyle = '#4c7a4e';
  for (const x of [12, 100]) for (const y of [13, 45]) g.fillRect(x, y, 16, 6);
  const t = new CanvasTexture(c);
  t.colorSpace = 'srgb';
  return t;
}
