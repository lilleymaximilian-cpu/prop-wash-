import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { config } from '../config';
import type { DroneState } from '../physics/drone';
import { settings } from '../settings';

const cam = config.camera;

/** Camera mount position on the drone, in body coordinates (slightly up and forward of centre). */
const FPV_OFFSET = new Vector3(0, 0.02, -0.05);

const X_AXIS = new Vector3(1, 0, 0);

/**
 * FPV camera rigidly fixed to the drone (tilted up by the Camera page's
 * uptilt), or a chase camera that follows from behind.
 */
export class CameraRig {
  readonly camera = new PerspectiveCamera(cam.chase.fovDeg, 1, cam.near, cam.far);
  mode: 'fpv' | 'chase' = 'fpv';

  private readonly uptilt = new Quaternion();
  private readonly chasePos = new Vector3();
  private readonly heading = new Vector3(0, 0, -1);
  private readonly tmp = new Vector3();
  private snapChase = true;

  toggle(): void {
    this.mode = this.mode === 'fpv' ? 'chase' : 'fpv';
    this.snapChase = true;
  }

  /** Jump the chase camera straight to its target (e.g. after a reset) instead of gliding there. */
  snap(): void {
    this.snapChase = true;
  }

  /** Free camera at `from` looking at `at` (the aftermath view). */
  look(from: Vector3, at: Vector3, fovDeg: number = cam.chase.fovDeg, roll = 0): void {
    setLens(this.camera, fovDeg, window.innerWidth / window.innerHeight);
    this.camera.position.copy(from);
    this.camera.lookAt(at);
    if (roll) this.camera.rotateZ(roll);
  }

  update(drone: DroneState, dt: number): void {
    const c = this.camera;
    const aspect = window.innerWidth / window.innerHeight;

    if (this.mode === 'fpv') {
      // three.js wants vertical FOV; FPV cameras are specified by horizontal FOV.
      const hfov = settings.camera.fovDeg * MathUtils.DEG2RAD;
      setLens(c, 2 * Math.atan(Math.tan(hfov / 2) / aspect) * MathUtils.RAD2DEG, aspect);
      c.position.copy(FPV_OFFSET).applyQuaternion(drone.quat).add(drone.pos);
      // Rotating the camera about its +X axis by a positive angle tilts the view up.
      this.uptilt.setFromAxisAngle(X_AXIS, settings.camera.uptiltDeg * MathUtils.DEG2RAD);
      c.quaternion.copy(drone.quat).multiply(this.uptilt);
      return;
    }

    setLens(c, cam.chase.fovDeg, aspect);
    // Follow the drone's heading flattened onto the ground plane, so flips don't
    // swing the camera around. Keep the last heading when pointing straight up/down.
    this.tmp.set(0, 0, -1).applyQuaternion(drone.quat).setY(0);
    if (this.tmp.lengthSq() > 0.01) this.heading.copy(this.tmp.normalize());
    const target = this.tmp
      .copy(drone.pos)
      .addScaledVector(this.heading, -settings.camera.chaseDistance)
      .setY(drone.pos.y + cam.chase.height * (settings.camera.chaseDistance / cam.chase.distance));
    if (this.snapChase) this.chasePos.copy(target);
    else this.chasePos.lerp(target, 1 - Math.exp(-cam.chase.followRate * dt));
    this.snapChase = false;
    c.position.copy(this.chasePos);
    c.lookAt(drone.pos);
  }
}

function setLens(c: PerspectiveCamera, fovDeg: number, aspect: number): void {
  if (c.fov === fovDeg && c.aspect === aspect) return;
  c.fov = fovDeg;
  c.aspect = aspect;
  c.updateProjectionMatrix();
}
