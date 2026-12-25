import { Euler, Group, type Material, type Mesh, type Object3D, Quaternion, type Scene, Vector3 } from 'three';
import { dropTownCar } from '../strike/townCar';
import { vehicleWithWheels } from '../strike/vehicle';
import type { CarPose } from './racer';

const euler = new Euler(0, 0, 0, 'YXZ');

/** Which way up a car in this pose is. */
export function poseQuat(p: CarPose, out: Quaternion): Quaternion {
  return out.setFromEuler(euler.set(p.pitch, -p.heading, p.roll));
}

/** Another racer's car: just what's seen of it (its driving is worked out elsewhere). */
export class CarView {
  readonly group = new Group();
  readonly pos = new Vector3();
  private readonly wheels: { mesh: Object3D; x: number; y: number; z: number; front: boolean }[];
  private readonly body: Group;
  private blink = 0;

  constructor(
    private readonly scene: Scene,
    colour: number,
  ) {
    const built = vehicleWithWheels('supercar', colour);
    const front = Math.min(...built.wheels.map((w) => w.z));
    this.wheels = built.wheels.map((w) => ({ ...w, front: w.z === front }));
    this.body = built.body;
    this.group.add(built.body);
    for (const w of this.wheels) {
      w.mesh.position.set(w.x, w.y, w.z);
      built.body.add(w.mesh);
    }
    scene.add(this.group);
  }

  show(p: CarPose, ghost: boolean, dt: number): void {
    this.pos.set(p.x, p.y, p.z);
    this.group.position.set(p.x, p.y + 0.05, p.z);
    poseQuat(p, this.group.quaternion);
    for (const w of this.wheels) w.mesh.rotation.set(-p.wheelTurn, w.front ? -p.steer : 0, 0);
    // Just put back on the track: it flickers while it can't be touched.
    this.blink = ghost ? this.blink + dt : 0;
    this.group.visible = this.blink % 0.24 < 0.16;
  }

  dispose(): void {
    this.scene.remove(this.group);
    // (The shapes are shared with every other supercar; only its own paint is its own.)
    const paint = new Set<Material>();
    this.group.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m && !Array.isArray(m) && m.name === 'Paint 1 Carmine') paint.add(m);
    });
    for (const m of paint) m.dispose();
    dropTownCar(this.body);
  }
}
