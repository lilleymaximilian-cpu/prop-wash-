import RAPIER from '@dimforge/rapier3d-compat';
import {
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type Object3D,
  type Scene,
  Texture,
} from 'three';
import { GROUP } from '../physics/collision';
import { DOWNTOWN } from '../world/layout';
import { terrainHeight } from '../world/terrain';

/**
 * The SHIFTER blimp: a big advertising airship that drifts slowly round
 * downtown, well above the towers' shoulders.
 *
 *   flying   follows its circuit, nose into the turn, a gentle bob
 *   sinking  hit once: the envelope is holed and loses gas. It slows, noses
 *            down and sinks faster and faster, trailing smoke, sagging as it
 *            empties, until it comes down on whatever is below
 *   down     on the ground (or a roof), flattened and burning
 *   gone     hit a second time on the way down: it bursts in mid-air
 *
 * It comes back on its circuit after the respawn time (config.strike.blimpRespawnSec).
 */
export type BlimpState = 'flying' | 'sinking' | 'down' | 'gone';

/** Envelope semi-axes (m): radius across, half-length. */
const RADIUS = 6;
const HALF_LENGTH = 23;
/** Circuit: a ring round downtown, flown at ALTITUDE above the (smoothed) ground at SPEED m/s. */
const RING = 150;
const ALTITUDE = 78;
const SPEED = 7;
/** Seconds from the first hit until the envelope is as empty as it gets. */
const DEFLATE_SEC = 26;
/** Where the hole is, in blimp coordinates (smoke comes out of it). */
export const PUNCTURE: [number, number, number] = [4.6, 2.6, -3];

const UP = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const qa = new Quaternion();
const qb = new Quaternion();
const tmp = new Vector3();
const prev = new Vector3();
const inverse = new Matrix4();
const WHITE = new Color(0xffffff);
const SCORCHED = new Color(0x6a625a);

export class Blimp {
  readonly group = new Group();
  readonly handle: number;
  readonly name = 'BLIMP';
  state: BlimpState = 'flying';
  /** Time since it came down or burst (for the respawn). */
  deadFor = 0;

  private readonly hull: Mesh;
  private readonly hullMaterial: MeshLambertMaterial;
  /** Fins, gondola, engines and lamps, with where they sit on a full envelope. */
  private readonly fittings: { obj: Object3D; base: Vector3 }[] = [];
  private readonly props: Mesh[] = [];
  private readonly beacons: Mesh[] = [];
  private readonly rigid: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly path: CatmullRomCurve3;
  private readonly length: number;
  private u = 0;
  private yaw = 0;
  private time = 0;
  /** 0 full of gas … 1 as empty as it gets. */
  private deflate = 0;
  private readonly vel = new Vector3();
  private nose = 0;
  private turn = 0;

  constructor(scene: Scene, world: RAPIER.World) {
    this.group.userData.tracked = true;
    this.hullMaterial = new MeshLambertMaterial({ map: envelopeTexture() });
    this.hull = new Mesh(new SphereGeometry(1, 48, 24), this.hullMaterial);
    this.hull.scale.set(RADIUS, RADIUS, HALF_LENGTH);
    this.hull.castShadow = true;
    this.group.add(this.hull);
    this.buildFittings();
    scene.add(this.group);

    // The circuit at flying height: a ring round downtown, the ground under it smoothed.
    const ring: Vector3[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ring.push(new Vector3(DOWNTOWN.x + Math.cos(a) * RING, 0, DOWNTOWN.z + Math.sin(a) * RING * 0.85));
    }
    const flat = new CatmullRomCurve3(ring, true);
    const n = 200;
    const pts = flat.getSpacedPoints(n).slice(0, n);
    const ground = pts.map((p) => terrainHeight(p.x, p.z));
    pts.forEach((p, i) => {
      let sum = 0;
      for (let k = -10; k <= 10; k++) sum += ground[(i + k + n) % n]!;
      p.y = sum / 21 + ALTITUDE;
    });
    this.path = new CatmullRomCurve3(pts, true);
    this.length = this.path.getLength();

    // A capsule along the envelope's length (Rapier's capsules run along Y: turn it onto Z).
    this.rigid = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(HALF_LENGTH - RADIUS, RADIUS)
        .setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 })
        .setCollisionGroups(GROUP.vehicle),
      this.rigid,
    );
    this.handle = this.collider.handle;
    this.restore();
  }

  /** Still in the air and able to be hit. */
  get airborne(): boolean {
    return this.state === 'flying' || this.state === 'sinking';
  }

  get position(): Vector3 {
    return this.group.position;
  }

  /** Distance from `p` to the envelope's surface (0 inside it), allowing for it sagging as it empties. */
  distanceTo(p: Vector3): number {
    tmp.copy(p).applyMatrix4(inverse.copy(this.group.matrixWorld).invert());
    const r = RADIUS * (1 - 0.25 * this.deflate);
    const along = Math.max(-(HALF_LENGTH - r), Math.min(HALF_LENGTH - r, tmp.z));
    return Math.max(0, Math.hypot(tmp.x, tmp.y, tmp.z - along) - r);
  }

  /** World position of a point in blimp coordinates. */
  toWorld(local: [number, number, number], out: Vector3): Vector3 {
    return out.set(...local).applyMatrix4(this.group.matrixWorld);
  }

  /** How far round its circuit it is (0–1), for co-op sync. */
  get progress(): number {
    return this.u;
  }

  /** Co-op: jump to the host's position on the circuit if more than a few metres out. */
  followSync(u: number): void {
    let du = Math.abs(u - this.u);
    du = Math.min(du, 1 - du);
    if (du * this.length > 4) this.u = u;
  }

  /** Grounded during a zombie run: not drawn and can't be hit; back as it was afterwards. */
  setAway(away: boolean): void {
    const here = !away && this.state !== 'gone';
    this.group.visible = here;
    this.collider.setEnabled(here);
  }

  /** First hit: holed, it starts losing gas and sinking. */
  puncture(): void {
    this.state = 'sinking';
    this.deflate = 0;
  }

  /** Second hit on the way down: it bursts. */
  burst(): void {
    this.state = 'gone';
    this.deadFor = 0;
    this.group.visible = false;
    this.collider.setEnabled(false);
  }

  /** Back on its circuit, full of gas. */
  restore(): void {
    this.state = 'flying';
    this.deadFor = 0;
    this.deflate = 0;
    this.nose = 0;
    this.turn = 0;
    this.u = 0;
    this.group.visible = true;
    this.hullMaterial.color.copy(WHITE);
    this.collider.setEnabled(true);
    this.shape(0);
    this.fly(0);
  }

  /**
   * Advance by `dt`. `floorAt` gives the height of the first surface below a
   * point; `onLand` is called once when a sinking blimp comes down on it.
   */
  update(dt: number, floorAt: (p: Vector3) => number, onLand: (at: Vector3) => void): void {
    this.time += dt;
    if (this.state === 'flying') this.fly(dt);
    else if (this.state === 'sinking') this.sink(dt, floorAt, onLand);
    const spin = this.state === 'flying' ? 22 : this.state === 'sinking' ? 22 * (1 - this.deflate) : 0;
    for (const p of this.props) p.rotation.z += spin * dt;
    const blink = this.time % 1.4 < 0.12 && this.airborne;
    for (const b of this.beacons) b.visible = blink;
  }

  /** Follow the circuit, turned into the direction of travel, with a slow bob and a slight lean into the turn. */
  private fly(dt: number): void {
    prev.copy(this.group.position);
    this.u = (((this.u + (SPEED * dt) / this.length) % 1) + 1) % 1;
    const p = this.path.getPointAt(this.u);
    const t = this.path.getTangentAt(this.u);
    const yaw = Math.atan2(-t.x, -t.z);
    let dYaw = yaw - this.yaw;
    dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));
    this.yaw = yaw;
    const target = dt > 0 ? Math.max(-0.08, Math.min(0.08, (dYaw / dt) * 2)) : 0;
    this.turn += (target - this.turn) * Math.min(1, dt);
    this.group.position.copy(p).addScaledVector(UP, Math.sin(this.time * 0.4) * 1.2);
    this.orient();
    if (dt > 0) this.vel.copy(this.group.position).sub(prev).divideScalar(dt);
  }

  /**
   * Losing gas: drifts on but slows, sinks faster as it empties (up to about
   * 4 m/s), noses down and slowly swings round, sagging as it goes. Comes down
   * on the first surface below it.
   */
  private sink(dt: number, floorAt: (p: Vector3) => number, onLand: (at: Vector3) => void): void {
    this.deflate = Math.min(1, this.deflate + dt / DEFLATE_SEC);
    this.vel.x *= 1 - dt * 0.15;
    this.vel.z *= 1 - dt * 0.15;
    const fall = 0.6 + 3.6 * this.deflate;
    this.vel.y += (-fall - this.vel.y) * Math.min(1, dt * 0.8);
    this.group.position.addScaledVector(this.vel, dt);
    this.yaw += dt * 0.12;
    this.nose += (-0.22 * this.deflate - this.nose) * Math.min(1, dt * 0.5);
    this.turn += (0.1 * this.deflate - this.turn) * Math.min(1, dt * 0.3);
    this.shape(this.deflate);
    this.orient();
    const sag = RADIUS * (1 - 0.3 * this.deflate);
    const floor = floorAt(this.group.position);
    if (this.group.position.y - sag - 1.2 <= floor) {
      this.state = 'down';
      this.deadFor = 0;
      this.collider.setEnabled(false);
      this.hullMaterial.color.copy(SCORCHED);
      // Flattened out where it fell, gondola crushed underneath.
      this.shape(1, 0.3);
      this.nose = -0.05;
      this.turn = 0.06;
      this.group.position.y = floor + RADIUS * 0.3;
      this.orient();
      onLand(this.group.position.clone());
    }
  }

  private orient(): void {
    this.group.quaternion.setFromAxisAngle(UP, this.yaw).multiply(qa.setFromAxisAngle(X, this.nose)).multiply(qb.setFromAxisAngle(Z, this.turn));
    this.group.updateMatrixWorld();
    this.rigid.setNextKinematicTranslation(this.group.position);
    this.rigid.setNextKinematicRotation(this.group.quaternion);
  }

  /** Squash the envelope as it empties (thinner, flatter, a little shorter); fittings follow its surface. */
  private shape(d: number, flatten = 1 - 0.3 * d): void {
    const sx = 1 - 0.18 * d;
    const sz = 1 - 0.06 * d;
    this.hull.scale.set(RADIUS * sx, RADIUS * flatten, HALF_LENGTH * sz);
    for (const f of this.fittings) f.obj.position.set(f.base.x * sx, f.base.y * flatten, f.base.z * sz);
    this.collider.setRadius(RADIUS * (1 - 0.25 * d));
  }

  /** Tail fins, the gondola with its windows, two engines with propellers, and blinking lamps. */
  private buildFittings(): void {
    const lambert = (c: number) => new MeshLambertMaterial({ color: c });
    const skin = lambert(0xe2e0da);
    const orange = lambert(0xff6a00);
    const dark = lambert(0x34373c);
    const glass = lambert(0x1d2832);
    const add = (geo: BoxGeometry | CylinderGeometry | SphereGeometry, mat: MeshLambertMaterial | MeshBasicMaterial, at: [number, number, number]) => {
      const m = new Mesh(geo, mat);
      m.position.set(...at);
      m.castShadow = true;
      this.group.add(m);
      this.fittings.push({ obj: m, base: new Vector3(...at) });
      return m;
    };
    // Four tail fins in a cross near the stern (+Z), each with an orange tip.
    const finZ = 18.2;
    const finR = RADIUS * Math.sqrt(1 - (finZ / HALF_LENGTH) ** 2);
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
      const vertical = dx === 0;
      const size = vertical ? new BoxGeometry(0.35, 4.6, 6.5) : new BoxGeometry(4.6, 0.35, 6.5);
      add(size, skin, [dx * (finR + 1.9), dy * (finR + 1.9), finZ + 0.8]);
      const tip = vertical ? new BoxGeometry(0.4, 0.6, 6.6) : new BoxGeometry(0.6, 0.4, 6.6);
      add(tip, orange, [dx * (finR + 4.0), dy * (finR + 4.0), finZ + 0.8]);
    }
    // Gondola under the middle: cabin, a band of windows, a rounded nose.
    add(new BoxGeometry(2.6, 2.0, 8.5), dark, [0, -RADIUS - 0.7, -1.5]);
    add(new BoxGeometry(2.66, 0.6, 7.2), glass, [0, -RADIUS - 0.45, -1.7]);
    add(new CylinderGeometry(1.3, 1.3, 2.0, 12), dark, [0, -RADIUS - 0.7, -5.75]).rotation.x = Math.PI / 2;
    // Engines either side of the gondola, pushing from behind, with spinning two-blade props.
    for (const s of [-1, 1]) {
      const pod = add(new CylinderGeometry(0.5, 0.45, 2.2, 10), dark, [s * 2.3, -RADIUS - 0.5, 1.2]);
      pod.rotation.x = Math.PI / 2;
      add(new BoxGeometry(1.0, 0.18, 0.2), dark, [s * 1.6, -RADIUS - 0.5, 1.2]); // pylon
      const prop = add(new BoxGeometry(0.16, 2.2, 0.08), lambert(0x1a1a1a), [s * 2.3, -RADIUS - 0.5, 2.4]);
      this.props.push(prop);
    }
    // Red lamps on top and under the gondola, blinking.
    const lamp = new MeshBasicMaterial({ color: 0xff2020 });
    this.beacons.push(add(new SphereGeometry(0.35, 8, 6), lamp, [0, RADIUS + 0.2, 0]));
    this.beacons.push(add(new SphereGeometry(0.3, 8, 6), lamp, [0, -RADIUS - 1.8, -1.5]));
  }
}

/**
 * The envelope's paint, wrapped round the sphere: off-white, an orange band
 * along each flank and "SHIFTER" in big letters on both sides. The sphere's
 * texture runs round its waist (u) and from top to bottom (v); stretched into
 * the envelope, the waist runs nose to tail, so lettering along it reads along
 * the blimp. u = 0.5 is the right-hand side (+X), u = 0 (and 1) the left.
 */
function envelopeTexture(): Texture {
  const W = 4096;
  const H = 1024;
  // Drawn at half resolution (plenty at blimp distances) and handed to WebGL as
  // plain pixels rather than as a canvas: Safari could show the envelope black
  // or with the wrong picture on it when given the big canvas itself.
  const cv = document.createElement('canvas');
  cv.width = W / 2;
  cv.height = H / 2;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.scale(0.5, 0.5);
  g.fillStyle = '#e9e7e1';
  g.fillRect(0, 0, W, H);
  // Panel seams running nose to tail, and a darker belly.
  g.fillStyle = 'rgba(0,0,0,0.05)';
  for (let y = 64; y < H; y += 96) g.fillRect(0, y, W, 4);
  g.fillStyle = '#c9c6be';
  g.fillRect(0, H * 0.82, W, H * 0.18);
  // Orange band along each flank, below the lettering.
  g.fillStyle = '#ff6a00';
  g.fillRect(0, H * 0.6, W, H * 0.035);
  g.fillStyle = '#1b1c1f';
  g.fillRect(0, H * 0.64, W, H * 0.012);

  const word = 'SHIFTER';
  g.font = '900 230px "Arial Black", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const fit = Math.min(1, 700 / g.measureText(word).width);
  for (const cx of [0, W / 2, W]) {
    g.save();
    g.translate(cx, H * 0.47);
    g.scale(fit, 1);
    g.lineWidth = 18;
    g.strokeStyle = '#ff6a00';
    g.strokeText(word, 0, 0);
    g.fillStyle = '#16171a';
    g.fillText(word, 0, 0);
    g.restore();
  }
  const tex = new Texture(g.getImageData(0, 0, W / 2, H / 2) as unknown as HTMLImageElement);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cv.width = cv.height = 0; // let the browser have the canvas's memory back
  return tex;
}
