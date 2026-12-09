import RAPIER from '@dimforge/rapier3d-compat';
import { CatmullRomCurve3, Color, Group, Matrix4, Mesh, Quaternion, Vector3, type MeshLambertMaterial, type Scene } from 'three';
import { GROUP } from '../physics/collision';
import { StaticBuilder } from '../world/builder';
import { ROADS } from '../world/layout';
import { apcHull, apcTurret, jeep, tankHull, tankTurret, truck, type Draw } from '../world/structures/military';
import { terrainHeight } from '../world/terrain';
import type { Person } from './person';

type Vec3 = [number, number, number];

/** A seat: hip point in vehicle coordinates; `exposed` crew (open-topped jeep) can be hit by a blast directly. */
export interface Seat {
  hip: Vec3;
  exposed: boolean;
}

export interface VehicleKind {
  name: string;
  /** Hit points: 1 is roughly what an APC can take. */
  hp: number;
  /** Collision box half-size; the box sits on the ground. */
  half: Vec3;
  hull: Draw;
  turret?: { draw: Draw; centre: Vec3; half: Vec3 };
  seats: Seat[];
  /** Driving speed on roads (m/s). */
  speed: number;
  /** Where flames come from when it burns (vehicle coordinates). */
  fireAt: Vec3;
}

export const KINDS = {
  jeep: {
    name: 'JEEP', hp: 0.4, half: [0.95, 0.65, 2.3], hull: jeep, speed: 13, fireAt: [0, 1.2, -1.4],
    seats: [{ hip: [-0.45, 1.22, 0.25], exposed: true }, { hip: [0.45, 1.22, 0.25], exposed: true }, { hip: [0, 1.22, 1.45], exposed: true }],
  },
  truck: {
    name: 'TRUCK', hp: 0.6, half: [1.25, 1.7, 4.2], hull: truck, speed: 9, fireAt: [0, 2.6, -2.9],
    seats: [{ hip: [-0.55, 1.85, -2.8], exposed: false }, { hip: [0.55, 1.85, -2.8], exposed: false }],
  },
  apc: {
    name: 'APC', hp: 1.0, half: [1.45, 1.5, 3.9], hull: apcHull, speed: 8, fireAt: [0, 2.6, 0.5],
    turret: { draw: apcTurret, centre: [0, 2.75, -0.4], half: [0.7, 0.3, 0.9] },
    seats: [{ hip: [-0.6, 1.35, -1.6], exposed: false }, { hip: [0.6, 1.35, 1.2], exposed: false }],
  },
  tank: {
    name: 'TANK', hp: 1.4, half: [1.75, 1.35, 3.6], hull: tankHull, speed: 6, fireAt: [0, 2.0, 1.5],
    turret: { draw: tankTurret, centre: [0, 2.1, 0.4], half: [1.3, 0.45, 1.8] },
    seats: [{ hip: [-0.6, 1.3, -1.8], exposed: false }, { hip: [0.5, 1.4, 0.8], exposed: false }],
  },
} satisfies Record<string, VehicleKind>;
export type KindId = keyof typeof KINDS;

/** Back and forth along a stretch of road: fractions `from`..`to` of ROADS[road]'s length. */
export interface Route {
  road: number;
  from: number;
  to: number;
}

const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const CHARRED = new Color(0x2a2724);
const WHITE = new Color(0xffffff);
const TURN_SEC = 3;
const tmp = new Vector3();
const inverse = new Matrix4();
const qa = new Quaternion();
const qb = new Quaternion();

export class Vehicle {
  readonly group = new Group();
  readonly kind: VehicleKind;
  readonly handle: number;
  readonly crew: Person[] = [];
  hp: number;
  destroyed = false;
  deadFor = 0;

  private readonly hull: Mesh;
  private readonly turret: Mesh | null = null;
  private readonly body: RAPIER.RigidBody;
  private turretBody: RAPIER.RigidBody | null = null;
  private heading: number;
  private readonly curve: CatmullRomCurve3 | null = null;
  private length = 1;
  private u = 0;
  private dir = 1;
  private turning = 0;

  constructor(
    readonly kindId: KindId,
    private readonly scene: Scene,
    private readonly world: RAPIER.World,
    private readonly home: { x: number; z: number; heading: number },
    readonly route: Route | null,
  ) {
    const kind: VehicleKind = KINDS[kindId];
    this.kind = kind;
    this.hp = kind.hp;
    this.heading = home.heading;
    this.hull = build(kind.hull);
    this.group.add(this.hull);
    if (kind.turret) {
      const t = build(kind.turret.draw);
      // Re-centre the turret on its own middle so it can tumble when blown off.
      t.geometry.translate(-kind.turret.centre[0], -kind.turret.centre[1], -kind.turret.centre[2]);
      t.position.set(...kind.turret.centre);
      this.turret = t;
      this.group.add(t);
    }
    scene.add(this.group);

    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(...kind.half).setTranslation(0, kind.half[1], 0).setCollisionGroups(GROUP.vehicle),
      this.body,
    );
    this.handle = collider.handle;

    if (route) {
      const road = ROADS[route.road];
      if (!road) throw new Error(`Vehicle route: no road ${route.road}`);
      this.curve = new CatmullRomCurve3(road.points.map(([x, z]) => new Vector3(x, 0, z)));
      this.length = this.curve.getLength();
    }
    this.restore();
  }

  get matrix(): Matrix4 {
    return this.group.matrixWorld;
  }

  /** Distance from `p` to the vehicle's box (0 inside it). */
  distanceTo(p: Vector3): number {
    tmp.copy(p).applyMatrix4(inverse.copy(this.group.matrixWorld).invert());
    const [hx, hy, hz] = this.kind.half;
    const dx = Math.max(0, Math.abs(tmp.x) - hx);
    const dy = Math.max(0, Math.abs(tmp.y - hy) - hy);
    const dz = Math.max(0, Math.abs(tmp.z) - hz);
    return Math.hypot(dx, dy, dz);
  }

  /** World position of a point in vehicle coordinates. */
  toWorld(local: Vec3, out: Vector3): Vector3 {
    return out.set(...local).applyMatrix4(this.group.matrixWorld);
  }

  /** Fresh from the depot: full health, back at its start, turret on, paint restored. */
  restore(): void {
    this.hp = this.kind.hp;
    this.destroyed = false;
    this.deadFor = 0;
    this.setTint(WHITE);
    if (this.turretBody) {
      this.world.removeRigidBody(this.turretBody);
      this.turretBody = null;
    }
    if (this.turret) {
      this.group.add(this.turret);
      this.turret.position.set(...(this.kind.turret?.centre ?? [0, 0, 0]));
      this.turret.quaternion.identity();
    }
    this.u = this.route?.from ?? 0;
    this.dir = 1;
    this.turning = 0;
    this.heading = this.home.heading;
    if (this.curve) this.followRoad(0);
    else this.placeAt(this.home.x, this.home.z, this.heading);
    for (const c of this.crew) c.revive();
  }

  /** Burnt out: blacken, sag, and throw the turret (with a spin) off the hull. */
  wreck(): void {
    this.destroyed = true;
    this.deadFor = 0;
    this.setTint(CHARRED);
    // Settle at a slight angle, as if a wheel or track has gone.
    this.group.quaternion.multiply(qa.setFromAxisAngle(RIGHT, (Math.random() - 0.5) * 0.08)).multiply(qb.setFromAxisAngle(new Vector3(0, 0, 1), (Math.random() - 0.5) * 0.1));
    this.group.updateMatrixWorld();
    this.body.setNextKinematicRotation(this.group.quaternion);
    if (this.turret && this.kind.turret) {
      const t = this.turret;
      t.getWorldPosition(tmp);
      t.getWorldQuaternion(qa);
      this.scene.attach(t);
      const [hx, hy, hz] = this.kind.turret.half;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(tmp.x, tmp.y, tmp.z).setRotation(qa).setCcdEnabled(true).setAngularDamping(0.4),
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setDensity(400).setCollisionGroups(GROUP.debris), body);
      body.setLinvel({ x: (Math.random() - 0.5) * 6, y: 9 + Math.random() * 5, z: (Math.random() - 0.5) * 6 }, true);
      body.setAngvel({ x: (Math.random() - 0.5) * 5, y: (Math.random() - 0.5) * 3, z: (Math.random() - 0.5) * 5 }, true);
      this.turretBody = body;
    }
  }

  update(dt: number): void {
    if (this.turretBody && this.turret) {
      const t = this.turretBody.translation();
      const r = this.turretBody.rotation();
      this.turret.position.set(t.x, t.y, t.z);
      this.turret.quaternion.set(r.x, r.y, r.z, r.w);
    }
    if (!this.destroyed && this.curve) this.followRoad(dt);
    for (const c of this.crew) if (c.alive) c.seat(this.group.matrixWorld, this.seatOf(c));
  }

  seatOf(c: Person): Vec3 {
    return this.kind.seats[this.crew.indexOf(c)]?.hip ?? [0, 1.2, 0];
  }

  seatExposed(c: Person): boolean {
    return this.kind.seats[this.crew.indexOf(c)]?.exposed ?? false;
  }

  /** Drive along the route; at either end stop and turn round. */
  private followRoad(dt: number): void {
    const curve = this.curve;
    const r = this.route;
    if (!curve || !r) return;
    if (this.turning > 0) {
      this.turning -= dt;
      if (this.turning <= 0) this.dir = -this.dir;
    } else {
      this.u += (this.dir * this.kind.speed * dt) / this.length;
      if (this.u >= r.to || this.u <= r.from) {
        this.u = Math.min(r.to, Math.max(r.from, this.u));
        this.turning = TURN_SEC;
      }
    }
    const p = curve.getPointAt(this.u);
    const t = curve.getTangentAt(this.u).multiplyScalar(this.dir);
    let heading = Math.atan2(t.x, -t.z) / DEG;
    // Turning round: swing through 180° while stopped.
    if (this.turning > 0) heading += 180 * (1 - this.turning / TURN_SEC);
    this.placeAt(p.x, p.z, heading);
  }

  /** Put the vehicle on the ground at (x, z), nose pitched to the slope. */
  private placeAt(x: number, z: number, heading: number): void {
    this.heading = heading;
    const h = heading * DEG;
    const fx = Math.sin(h) * 2;
    const fz = -Math.cos(h) * 2;
    const pitch = Math.atan2(terrainHeight(x + fx, z + fz) - terrainHeight(x - fx, z - fz), 4);
    this.group.position.set(x, terrainHeight(x, z), z);
    this.group.quaternion.setFromAxisAngle(UP, -h).multiply(qa.setFromAxisAngle(RIGHT, pitch));
    this.group.updateMatrixWorld();
    this.body.setNextKinematicTranslation(this.group.position);
    this.body.setNextKinematicRotation(this.group.quaternion);
  }

  private setTint(c: Color): void {
    for (const mesh of [this.hull, this.turret]) if (mesh) (mesh.material as MeshLambertMaterial).color.copy(c);
  }
}

/** One vehicle part as a single merged, vertex-coloured mesh with its own material (so it can be charred). */
function build(draw: Draw): Mesh {
  const b = new StaticBuilder(null, 11);
  b.setFrame(0, 0, 0);
  draw(b);
  return b.build();
}
