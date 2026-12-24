import RAPIER from '@dimforge/rapier3d-compat';
import { CatmullRomCurve3, Color, Group, Matrix4, Mesh, Quaternion, Vector3, type MeshLambertMaterial, type Scene } from 'three';
import { GROUP } from '../physics/collision';
import { StaticBuilder } from '../world/builder';
import { MAST_TOP, TAIL_ROTOR, helicopterBody, mainRotor, tailRotor } from '../world/structures/helicopter';
import { terrainHeight } from '../world/terrain';
import type { Person } from './person';

/**
 * A patrol circuit: waypoints in world (x, z), flown at `altitude` above the
 * ground (smoothed so it doesn't follow every bump) at `speed` m/s.
 */
export interface Patrol {
  route: [number, number][];
  altitude: number;
  speed: number;
}

/**
 * The two patrols. The first circles wide: round the base, over the bando and
 * the warehouse, north of downtown, west of the houses, over the forest and
 * home. The second flies lower and slower round a tighter loop that skirts
 * the south edge of downtown (clear of the towers), over the houses, the
 * start and the warehouse.
 */
export const PATROLS: Patrol[] = [
  {
    route: [
      [270, 90], [200, -40], [110, -165], [20, -340], [-120, -335], [-215, -240], [-230, -110],
      [-180, 30], [-70, 150], [60, 180], [180, 230], [290, 190],
    ],
    altitude: 48,
    speed: 32,
  },
  {
    route: [
      [40, -160], [90, -80], [60, 20], [-30, 60], [-150, 30], [-215, -60], [-170, -150], [-60, -170],
    ],
    altitude: 40,
    speed: 26,
  },
];
/** Main and tail rotor speeds (rad/s) in flight. */
const ROTOR = 28;
const TAIL = 70;
const HP = 0.5;
/** Collision box (half-size) and its centre: the cabin and tail boom. */
export const HALF: [number, number, number] = [1.15, 1.3, 6.2];
export const CENTRE: [number, number, number] = [0, 2.1, 3.0];
const SEATS: [number, number, number][] = [[0, 1.85, -2.55], [0, 2.25, -1.3]];

const UP = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const CHARRED = new Color(0x2a2724);
const WHITE = new Color(0xffffff);
const tmp = new Vector3();
const prev = new Vector3();
const inverse = new Matrix4();
const qa = new Quaternion();
const qb = new Quaternion();

/**
 * The patrol helicopter. In flight it follows its circuit, banking into turns
 * and dipping its nose. Hit hard enough it loses the tail rotor: it spins,
 * trailing fire and smoke, and falls until it hits the ground or a roof,
 * where it explodes and burns. It comes back after the respawn time.
 */
export class Helicopter {
  readonly group = new Group();
  readonly handle: number;
  readonly crew: Person[] = [];
  readonly name = 'HELICOPTER';
  hp = HP;
  destroyed = false;
  /** On the ground and burning (after the crash). */
  crashed = false;
  deadFor = 0;

  private readonly body: Mesh;
  private readonly rotor: Mesh;
  private readonly tail: Mesh;
  private readonly rigid: RAPIER.RigidBody;
  private readonly path: CatmullRomCurve3;
  private readonly length: number;
  private u = 0;
  private rotorAngle = 0;
  private tailAngle = 0;
  private rotorSpeed = ROTOR;
  private bank = 0;
  private yaw = 0;
  private readonly vel = new Vector3();
  private spin = 0;

  private readonly speed: number;

  constructor(scene: Scene, world: RAPIER.World, patrol: Patrol) {
    this.group.userData.tracked = true;
    this.speed = patrol.speed;
    this.body = build(helicopterBody);
    this.rotor = build(mainRotor);
    this.rotor.position.set(...MAST_TOP);
    this.tail = build(tailRotor);
    this.tail.position.set(...TAIL_ROTOR);
    this.group.add(this.body, this.rotor, this.tail);
    scene.add(this.group);

    // The circuit at flying height: sample the ground under it, then smooth.
    const flat = new CatmullRomCurve3(patrol.route.map(([x, z]) => new Vector3(x, 0, z)), true);
    const n = 240;
    const pts = flat.getSpacedPoints(n).slice(0, n);
    const ground = pts.map((p) => terrainHeight(p.x, p.z));
    pts.forEach((p, i) => {
      let sum = 0;
      for (let k = -8; k <= 8; k++) sum += ground[(i + k + n) % n]!;
      p.y = sum / 17 + patrol.altitude;
    });
    this.path = new CatmullRomCurve3(pts, true);
    this.length = this.path.getLength();

    this.rigid = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(...HALF).setTranslation(...CENTRE).setCollisionGroups(GROUP.vehicle),
      this.rigid,
    );
    this.handle = collider.handle;
    this.restore();
  }

  /** Where it is now. */
  get position(): Vector3 {
    return this.group.position;
  }

  /** Distance from `p` to its collision box (0 inside it). */
  distanceTo(p: Vector3): number {
    tmp.copy(p).applyMatrix4(inverse.copy(this.group.matrixWorld).invert());
    const dx = Math.max(0, Math.abs(tmp.x - CENTRE[0]) - HALF[0]);
    const dy = Math.max(0, Math.abs(tmp.y - CENTRE[1]) - HALF[1]);
    const dz = Math.max(0, Math.abs(tmp.z - CENTRE[2]) - HALF[2]);
    return Math.hypot(dx, dy, dz);
  }

  /** World position of a point in helicopter coordinates. */
  toWorld(local: [number, number, number], out: Vector3): Vector3 {
    return out.set(...local).applyMatrix4(this.group.matrixWorld);
  }

  /** The pilots sit inside the cockpit: a blast only reaches them if the helicopter goes. */
  seatExposed(): boolean {
    return false;
  }

  /** How far round its circuit it is (0–1), for co-op sync. */
  get progress(): number {
    return this.u;
  }

  /** Co-op: jump to the host's position on the circuit if more than a few metres out. */
  followSync(u: number): void {
    let du = Math.abs(u - this.u);
    du = Math.min(du, 1 - du);
    if (du * this.length > 8) this.u = u;
  }

  /** Back on patrol, at the start of the circuit, with fresh crew. */
  restore(): void {
    this.hp = HP;
    this.destroyed = false;
    this.crashed = false;
    this.deadFor = 0;
    this.u = 0;
    this.rotorSpeed = ROTOR;
    this.spin = 0;
    this.tail.visible = true;
    (this.body.material as MeshLambertMaterial).color.copy(WHITE);
    this.fly(0);
    for (const c of this.crew) c.revive();
  }

  /** Hit: the tail rotor goes and it starts falling, spinning. */
  wreck(): void {
    this.destroyed = true;
    this.deadFor = 0;
    this.tail.visible = false;
    (this.body.material as MeshLambertMaterial).color.copy(CHARRED);
  }

  /**
   * Advance by `dt`. `floorAt` gives the height of the first surface below a
   * point; `onImpact` is called once when the falling wreck hits it.
   */
  update(dt: number, floorAt: (p: Vector3) => number, onImpact: (at: Vector3) => void): void {
    if (!this.destroyed) this.fly(dt);
    else if (!this.crashed) this.fall(dt, floorAt, onImpact);
    this.rotorAngle += this.rotorSpeed * dt;
    this.tailAngle += TAIL * dt;
    this.rotor.rotation.set(0, this.rotorAngle, 0);
    this.tail.rotation.set(this.tailAngle, 0, 0);
    for (let i = 0; i < this.crew.length; i++) {
      const c = this.crew[i]!;
      if (c.alive) c.seat(this.group.matrixWorld, SEATS[i] ?? SEATS[0]!);
    }
  }

  /** Follow the circuit, banking into turns (roll from the turn rate) with the nose slightly down. */
  private fly(dt: number): void {
    prev.copy(this.group.position);
    this.u = (((this.u + (this.speed * dt) / this.length) % 1) + 1) % 1;
    const p = this.path.getPointAt(this.u);
    const t = this.path.getTangentAt(this.u);
    const yaw = Math.atan2(-t.x, -t.z);
    let dYaw = yaw - this.yaw;
    dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));
    this.yaw = yaw;
    const turnRate = dt > 0 ? dYaw / dt : 0;
    // Coordinated turn: tan(bank) = speed × turn rate / g, smoothed.
    const target = Math.atan((this.speed * turnRate) / 9.81);
    this.bank += (target - this.bank) * Math.min(1, dt * 2);
    this.group.position.copy(p);
    this.group.quaternion.setFromAxisAngle(UP, yaw).multiply(qa.setFromAxisAngle(X, -0.12)).multiply(qb.setFromAxisAngle(Z, this.bank));
    this.place();
    if (dt > 0) this.vel.copy(p).sub(prev).divideScalar(dt);
  }

  /** Spin up (no tail rotor to stop it), drift on, sink faster and faster; explode on landing. */
  private fall(dt: number, floorAt: (p: Vector3) => number, onImpact: (at: Vector3) => void): void {
    this.spin = Math.min(5, this.spin + dt * 3);
    this.rotorSpeed = Math.max(10, this.rotorSpeed - dt * 6);
    this.vel.x *= 1 - dt * 0.3;
    this.vel.z *= 1 - dt * 0.3;
    this.vel.y -= 9.81 * 0.75 * dt;
    this.group.position.addScaledVector(this.vel, dt);
    this.group.quaternion.premultiply(qa.setFromAxisAngle(UP, this.spin * dt)).multiply(qb.setFromAxisAngle(Z, dt * 0.4));
    const floor = floorAt(this.group.position);
    if (this.group.position.y <= floor + 0.3) {
      this.group.position.y = floor;
      // Settle on its side-ish, nose down, rotor slowly winding down.
      this.group.quaternion.setFromAxisAngle(UP, Math.random() * Math.PI * 2).multiply(qa.setFromAxisAngle(Z, 0.5)).multiply(qb.setFromAxisAngle(X, 0.15));
      this.crashed = true;
      this.rotorSpeed = 0;
      onImpact(this.group.position.clone().setY(floor + 1.5));
    }
    this.place();
  }

  private place(): void {
    this.group.updateMatrixWorld();
    this.rigid.setNextKinematicTranslation(this.group.position);
    this.rigid.setNextKinematicRotation(this.group.quaternion);
  }
}

export function build(draw: (b: StaticBuilder) => void): Mesh {
  const b = new StaticBuilder(null, 17);
  b.setFrame(0, 0, 0);
  draw(b);
  const mesh = b.build();
  mesh.castShadow = true;
  return mesh;
}
