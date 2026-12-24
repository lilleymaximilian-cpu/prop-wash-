import RAPIER from '@dimforge/rapier3d-compat';
import { Group, Quaternion, Vector3, type Mesh, type Scene } from 'three';
import { GROUP } from '../physics/collision';
import { build } from '../strike/helicopter';
import { P_LAMP, P_MAST, P_TAIL, policeHeli, policeRotor, policeSigns, policeTailRotor } from '../world/structures/policeHeli';
import { terrainHeight } from '../world/terrain';
import { POLICE } from './config';
import { SearchLight } from './searchLight';

const UP = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
const q = new Quaternion();
const d = new Vector3();

/** The police helicopter: comes in at four stars, circles whoever they're after, and lights them up at night. */
export class PoliceHeli {
  readonly group = new Group();
  readonly handle: number;
  private readonly rotor: Mesh;
  private readonly tail: Mesh;
  private readonly light: SearchLight;
  private night = false;
  private readonly rigid: RAPIER.RigidBody;
  private angle = 0;
  private yaw = 0;
  readonly pos = new Vector3(0, -200, 0);
  readonly net = new Vector3();
  netYaw = 0;
  on = false;
  hp = 1;
  down = false;
  private fall = 0;
  private round = 0;

  constructor(scene: Scene, world: RAPIER.World) {
    this.group.userData.tracked = true;
    const body = build(policeHeli);
    this.rotor = build(policeRotor);
    this.rotor.position.set(...P_MAST);
    this.tail = build(policeTailRotor);
    this.tail.position.set(...P_TAIL);
    this.light = new SearchLight(scene);
    this.group.add(...policeSigns(), body, this.rotor, this.tail);
    this.group.visible = false;
    scene.add(this.group);
    this.rigid = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -200, 0));
    this.handle = world.createCollider(RAPIER.ColliderDesc.cuboid(0.95, 1.05, 4.6).setTranslation(0, 1.6, 1.9).setCollisionGroups(GROUP.vehicle), this.rigid).handle;
  }

  call(x: number, z: number): void {
    this.on = true;
    this.down = false;
    this.hp = 1;
    this.fall = 0;
    this.pos.set(x, terrainHeight(x, z) + POLICE.heli.height + 25, z);
  }

  away(): void {
    this.on = false;
    this.pos.y = -200;
  }

  /** Host: fly round `target`, or off home (away from everyone) with null. True once it's gone. */
  fly(dt: number, target: Vector3 | null): boolean {
    if (this.down) {
      this.fall += 9.8 * dt;
      this.pos.y -= this.fall * dt;
      this.yaw += 260 * dt;
      return false;
    }
    this.round += (POLICE.heli.speed * 0.45 * dt) / POLICE.heli.radius;
    if (target) d.set(target.x + Math.sin(this.round) * POLICE.heli.radius, 0, target.z + Math.cos(this.round) * POLICE.heli.radius);
    else d.set(this.pos.x * 3 + 60, 0, this.pos.z * 3 + 60);
    d.x -= this.pos.x;
    d.z -= this.pos.z;
    const far = Math.hypot(d.x, d.z);
    const v = Math.min(POLICE.heli.speed, far * 0.8);
    if (far > 0.1) {
      this.pos.x += (d.x / far) * v * dt;
      this.pos.z += (d.z / far) * v * dt;
      const to = (Math.atan2(d.x, -d.z) * 180) / Math.PI;
      this.yaw += ((((to - this.yaw + 180) % 360) + 360) % 360 - 180) * Math.min(1, dt * 1.5);
    }
    const h = Math.max(terrainHeight(this.pos.x, this.pos.z), target ? target.y : 0) + POLICE.heli.height;
    this.pos.y += (h - this.pos.y) * Math.min(1, dt * 0.8);
    this.netYaw = this.yaw;
    return !target && Math.hypot(this.pos.x, this.pos.z) > 520;
  }

  /** Guest: ease to where the host has it. */
  follow(dt: number): void {
    if (this.pos.distanceTo(this.net) > 60) this.pos.copy(this.net);
    this.pos.lerp(this.net, Math.min(1, dt * 5));
    this.yaw += ((((this.netYaw - this.yaw + 180) % 360) + 360) % 360 - 180) * Math.min(1, dt * 5);
  }

  /** The searchlight's only for after dark. */
  setNight(on: boolean): void {
    this.night = on;
  }

  /** Every frame, for everyone: put it where it is, spin the blades, point the light. */
  show(dt: number, light: Vector3 | null): void {
    this.group.visible = this.on;
    this.rigid.setNextKinematicTranslation(this.pos);
    if (!this.on) {
      this.light.shine(dt, this.pos, null);
      return;
    }
    this.angle += dt * 32;
    this.rotor.rotation.y = this.angle;
    this.tail.rotation.x = this.angle * 2;
    this.group.position.copy(this.pos);
    this.group.quaternion.setFromAxisAngle(UP, (-this.yaw * Math.PI) / 180).multiply(q.setFromAxisAngle(X, -0.1));
    this.rigid.setNextKinematicRotation(this.group.quaternion);
    this.light.shine(dt, d.set(...P_LAMP).applyMatrix4(this.group.matrixWorld), this.night && !this.down ? light : null);
  }
}
