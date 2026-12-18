import { Group, Vector3, type Scene } from 'three';
import { config } from '../config';
import type { Car } from '../physics/car';
import type { CollisionWorld } from '../physics/collision';
import { paint } from '../loadout';
import { createDroneModel } from '../world/droneModel';
import { terrainHeight } from '../world/terrain';

const DOWN = new Vector3(0, -1, 0);
const aim = new Vector3();
const want = new Vector3();
const dir = new Vector3();
const carVel = new Vector3();

/**
 * The computer's hunting drone, for when you drive the getaway car. It isn't
 * flown with the real flight model: it simply steers its velocity towards
 * where the car will be, with a top speed and a limit on how hard it can
 * change course. Far off, it stays up high and out of the buildings; close in,
 * it dives at the car. It looks ahead and climbs over anything in its way.
 */
export class ChaseDrone {
  readonly group = new Group();
  readonly pos = new Vector3();
  readonly vel = new Vector3();

  constructor(
    scene: Scene,
    private readonly collision: CollisionWorld,
  ) {
    const model = config.models.freestyle5;
    const look = createDroneModel({ model, frame: paint(6), accent: paint(2), prop: paint(6), bomb: 'frag', spin: true });
    // Bigger than life, so the driver can see it coming in the mirrors of their mind.
    look.scale.setScalar(2.2);
    this.group.add(look);
    this.group.rotation.order = 'YXZ';
    this.group.visible = false;
    scene.add(this.group);
  }

  /** Put it at (x, y, z), still. */
  place(x: number, y: number, z: number): void {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.draw();
  }

  set visible(on: boolean) {
    this.group.visible = on;
  }

  /** Chase `car` for `dt` seconds. Returns true if it has hit it. */
  update(dt: number, car: Car): boolean {
    const p = config.pursuit;
    car.velocity(carVel);
    const gap = this.pos.distanceTo(car.pos);
    // Lead the target: aim where the car will be by the time we get there (up to a second or so ahead).
    const lead = Math.min(1.2, gap / 50);
    aim.copy(car.pos).addScaledVector(carVel, lead);
    aim.y += car.height * 0.6;
    // Far away: cruise high, over the rooftops, and come down only for the attack.
    if (gap > 70) aim.y = Math.max(aim.y, terrainHeight(aim.x, aim.z) + 28 + Math.min(30, (gap - 70) * 0.2));
    want.copy(aim).sub(this.pos);
    const len = want.length();
    if (len > 1e-3) want.multiplyScalar(p.aiDroneSpeed / len);

    // Look ahead: anything solid within a second or so of flight, go up and over it.
    const speed = this.vel.length();
    if (speed > 2) {
      dir.copy(this.vel).divideScalar(speed);
      const look = speed * 0.9 + 6;
      const hit = this.collision.rayStatic(this.pos, dir, look);
      if (hit !== null && gap > 12) {
        want.y = Math.max(want.y, p.aiDroneSpeed * (1 - hit / look) * 1.4 + 4);
        want.x *= 0.5;
        want.z *= 0.5;
      }
    }
    // Keep off the ground (and roofs) except when diving onto the car.
    const below = this.collision.rayStatic(this.pos, DOWN, 40);
    const height = below ?? this.pos.y - terrainHeight(this.pos.x, this.pos.z);
    if (height < 3 && gap > 10) want.y = Math.max(want.y, 6);

    // Change velocity towards what we want, no faster than the drone can accelerate.
    dir.copy(want).sub(this.vel);
    const dv = dir.length();
    const max = p.aiDroneAccel * dt;
    if (dv > max) dir.multiplyScalar(max / dv);
    this.vel.add(dir);
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = Math.max(this.pos.y, terrainHeight(this.pos.x, this.pos.z) + 0.4);
    this.draw();
    return car.contains(this.pos, p.hitMargin + 0.4);
  }

  /** Face where it's going, tipped forward the faster it flies (like a real quad). */
  private draw(): void {
    this.group.position.copy(this.pos);
    const h = Math.hypot(this.vel.x, this.vel.z);
    if (h > 0.5) this.group.rotation.y = Math.atan2(-this.vel.x, -this.vel.z);
    this.group.rotation.x = -Math.min(0.7, h / 45);
  }
}
