import RAPIER from '@dimforge/rapier3d-compat';
import { dropPoliceCar } from '../strike/policeCars';
import { dropEveryday } from '../strike/everydayCars';
import { dropTownCar } from '../strike/townCar';
import { Group, Matrix4, Quaternion, Vector3, type Object3D, type Scene } from 'three';
import { config } from '../config';
import { paint } from '../loadout';
import { CAR_IDS, type CarId } from '../physics/car';
import { GROUP, type CollisionWorld } from '../physics/collision';
import { traits } from '../physics/traits';
import { buildInterior } from '../world/structures/carInterior';
import { armyOf } from '../strike/army';
import { KINDS, kickTurret, rigTurret, vehicleModel, type KindId } from '../strike/vehicle';

/** Drawn this far behind the newest update (s), so there are two to blend between. */
const DELAY = 0.12;
const HISTORY = 24;
const local = new Vector3();
const inverse = new Quaternion();
const ONE = new Vector3(1, 1, 1);

interface Sample {
  t: number;
  pos: Vector3;
  quat: Quaternion;
}

/**
 * Another player's car (anyone driving or out on foot in co-op), drawn a moment in the past
 * and blended between updates like a remote drone. It's solid, so a hunter's
 * drone hits it.
 */
export class RemoteCar {
  readonly group = new Group();
  private model: Group | null = null;
  private lookKey = '';
  private readonly half = new Vector3(1, 0.6, 2.3);
  private readonly samples: Sample[] = [];
  private readonly body: RAPIER.RigidBody;
  private collider: RAPIER.Collider | null = null;
  /** When the last update arrived (s). */
  lastHeard = 0;
  /** How fast it's going (m/s, world): its driver's speedo along the way it's facing. */
  readonly velocity = new Vector3();
  private speed = 0;
  /** Kind of car (strike/vehicle.ts kind id), for its seats. */
  kind = 'car';

  constructor(
    private readonly scene: Scene,
    private readonly collision: CollisionWorld,
  ) {
    scene.add(this.group);
    this.body = collision.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  }

  /** Where it's drawn now (its ground point). */
  get pos(): Vector3 {
    return this.group.position;
  }

  /** Is it in the world (drawn and solid)? */
  get present(): boolean {
    return this.group.visible;
  }

  /** Has any update arrived yet? */
  get hasData(): boolean {
    return this.samples.length > 0;
  }

  get colliderHandle(): number {
    return this.collider?.handle ?? -1;
  }

  /** Speed along the way it's facing (m/s), as its driver last sent it. */
  get forwardSpeed(): number {
    return this.speed;
  }

  get height(): number {
    return this.half.y * 2;
  }

  /** Half its width (m). */
  get halfWidth(): number {
    return this.half.x;
  }

  get quat(): Quaternion {
    return this.group.quaternion;
  }

  /** A point `forward` m ahead of its ground point and `up` m above it, in the world. */
  local(forward: number, up: number, out: Vector3): Vector3 {
    return out.set(0, up, -forward).applyQuaternion(this.group.quaternion).add(this.group.position);
  }

  /** Its world matrix as drawn now (seats are in these coordinates). */
  frame(out: Matrix4): Matrix4 {
    return out.compose(this.group.position, this.group.quaternion, ONE);
  }

  get insideModelled(): boolean {
    return armyOf(this.model)?.inside ?? false;
  }

  /** Is the bodywork drawn (not while you're riding in it in seat view)? */
  get bodyShown(): boolean {
    return this.model?.visible ?? true;
  }

  private interior: Group | null = null;
  private interiorKind = '';
  /** The inside of the car (dash, wheel, doors, seats, roof and pillars), for the seat view, without seat `seat` (yours). Built the first time it's wanted. */
  showInterior(on: boolean, seat = -1): void {
    if (on && this.interiorKind !== this.kind) {
      if (this.interior) this.group.remove(this.interior);
      this.interior = buildInterior(this.kind);
      this.interiorKind = this.kind;
      this.group.add(this.interior);
    }
    if (!this.interior) return;
    this.interior.visible = on;
    for (const c of this.interior.children) if (c.name.startsWith('seat-')) c.visible = c.name !== `seat-${seat}`;
  }

  /** Show or hide the bodywork (hidden for a passenger's seat view). */
  showBody(on: boolean): void {
    if (this.model) this.model.visible = on;
  }

  /** Which car it is and its paint, as last heard. */
  get look(): { car: string; colour: number } {
    const [car = '', colour = '0'] = (this.lookKey ?? '').split('|');
    return { car, colour: Number(colour) };
  }

  /** A tank's turret pivot (null otherwise); where its driver says it points (rad from the front), and an override while you're its gunner. */
  private turret: Group | null = null;
  private turretSent = 0;
  turretAim: number | null = null;
  /** Recoil on the gun (m back), set when you fire it as the gunner. */
  turretKick = 0;

  /** Does it have a turret (a tank)? */
  get isTank(): boolean {
    return this.turret !== null;
  }

  /** 1 braking, 2 reversing, 4 lights on (added up), as last heard. */
  lamps = 0;

  /** On tracks? */
  get tracked(): boolean {
    return !!traits(this.kind).tracked;
  }

  /** The gun's elevation as its driver sent it, and while you're its gunner; its moving part (0–1); how knocked about it is (0–1). */
  private upSent = 0;
  private up = 0;
  gunUp: number | null = null;
  special = 0;
  private specialAt = 0;
  damage = 0;
  private bars: Object3D | null = null;

  /** The rest of what an army vehicle's doing: gun elevation, moving part, damage. */
  receiveMore(up: number, special: number, damage: number): void {
    const n = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
    this.upSent = n(up, -1, 1.5);
    this.special = n(special, 0, 1);
    this.damage = n(damage, 0, 2);
    armyOf(this.model)?.hurt(this.damage);
  }

  receive(now: number, pos: number[], quat: number[], car: string, colour: number, speed = 0, turret = 0, lamps = 0): void {
    this.lamps = Number.isFinite(lamps) ? lamps : 0;
    this.setLook(car, colour);
    this.turretSent = Number.isFinite(turret) ? turret : 0;
    this.speed = Number.isFinite(speed) ? speed : 0;
    const [x = 0, y = 0, z = 0] = pos;
    const [qx = 0, qy = 0, qz = 0, qw = 1] = quat;
    this.samples.push({ t: now, pos: new Vector3(x, y, z), quat: new Quaternion(qx, qy, qz, qw).normalize() });
    if (this.samples.length > HISTORY) this.samples.shift();
    this.lastHeard = now;
  }

  /** Not drawn this frame. */
  hide(): void {
    this.group.visible = false;
  }

  update(now: number): void {
    const s = this.samples;
    this.group.visible = s.length > 0;
    if (!s.length) return;
    const t = now - DELAY;
    let i = s.length - 1;
    while (i > 0 && s[i - 1]!.t > t) i--;
    const b = s[i]!;
    const a = s[i - 1];
    if (!a || t >= b.t) {
      this.group.position.copy(b.pos);
      this.group.quaternion.copy(b.quat);
    } else {
      const k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
      this.group.position.lerpVectors(a.pos, b.pos, k);
      this.group.quaternion.slerpQuaternions(a.quat, b.quat, k);
    }
    this.turnWheels(now);
    this.velocity.set(0, 0, -1).applyQuaternion(this.group.quaternion).multiplyScalar(this.speed);
    if (this.turret) {
      // The gunner aboard sees their own aim at once; everyone else the driver's word for it, eased.
      const want = this.turretAim ?? this.turretSent;
      const cur = this.turret.rotation.y;
      const d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
      this.turret.rotation.y = this.turretAim !== null ? want : cur + d * 0.25;
      this.up = this.gunUp ?? this.up + (this.upSent - this.up) * 0.2;
      kickTurret(this.turret, this.turretKick, this.up);
    }
    if (this.specialAt !== this.special) {
      this.specialAt += Math.max(-0.03, Math.min(0.03, this.special - this.specialAt));
      armyOf(this.model)?.raise(this.specialAt);
    }
    this.body.setNextKinematicTranslation(this.group.position);
    this.body.setNextKinematicRotation(this.group.quaternion);
  }

  private rolledAt = 0;
  private lastYaw = 0;
  /** An army vehicle's wheels and tracks go round with it (worked out from how it moves). */
  private turnWheels(now: number): void {
    const army = armyOf(this.model);
    const dt = Math.min(0.1, now - this.rolledAt);
    this.rolledAt = now;
    if (!army || dt <= 0) return;
    const q = this.group.quaternion;
    const yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    const turn = Math.atan2(Math.sin(this.lastYaw - yaw), Math.cos(this.lastYaw - yaw));
    this.lastYaw = yaw;
    const ahead = this.speed * dt;
    const steer = Math.max(-0.55, Math.min(0.55, Math.atan((-turn * 2.8) / (Math.abs(ahead) + 0.02))));
    if (this.bars) this.bars.rotation.y = army.live.move.value.y;
    army.drive(ahead, KINDS[this.kind as KindId].wheels.r, army.live.move.value.y + (steer - army.live.move.value.y) * Math.min(1, dt * 8), turn, this.half.x * 0.85);
  }

  /** Is world point `p` inside the car, grown by `margin` m all round? */
  contains(p: Vector3, margin: number): boolean {
    if (!this.samples.length) return false;
    const l = local.copy(p).sub(this.group.position).applyQuaternion(inverse.copy(this.group.quaternion).invert());
    return Math.abs(l.x) < this.half.x + margin && Math.abs(l.z) < this.half.z + margin && l.y > -margin && l.y < this.height + margin;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.collision.world.removeRigidBody(this.body);
  }

  private setLook(car: string, colour: number): void {
    const key = `${car}|${colour}`;
    if (key === this.lookKey) return;
    this.lookKey = key;
    const id: CarId = (CAR_IDS as string[]).includes(car) ? (car as CarId) : CAR_IDS[0]!;
    const kind = config.cars[id].kind;
    this.kind = kind;
    if (this.model) this.group.remove(this.model);
    dropTownCar(this.model);
    dropEveryday(this.model);
    dropPoliceCar(this.model);
    armyOf(this.model)?.dispose();
    this.model = vehicleModel(kind, paint(colour));
    this.turret = rigTurret(this.model, kind as KindId);
    this.bars = armyOf(this.model)?.pieces.get('bars') ?? null;
    this.specialAt = 0;
    this.up = 0;
    this.group.add(this.model);
    this.half.set(...KINDS[kind].half);
    if (this.collider) this.collision.world.removeCollider(this.collider, false);
    this.collider = this.collision.world.createCollider(
      RAPIER.ColliderDesc.cuboid(this.half.x, this.half.y, this.half.z).setTranslation(0, this.half.y, 0).setCollisionGroups(GROUP.vehicle),
      this.body,
    );
  }
}
