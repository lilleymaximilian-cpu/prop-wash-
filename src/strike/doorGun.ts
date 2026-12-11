import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshLambertMaterial, type Object3D, TorusGeometry, Vector3 } from 'three';

/**
 * The helicopter's door gun: a six-barrelled rotary gun on a pintle mount on
 * the right-hand side, just ahead of the stub wing. The gunner (the second player in
 * co-op) sits behind it and sees down its top, with their gloved hands on the
 * spade grips; it swings out to the side and turns as they aim, and the
 * barrels spin up while it fires.
 *
 * Its own frame: the mount sits at MOUNT in the helicopter model; at rest the
 * gun points straight out to the right (+x). `yaw` swings it round (+ towards
 * the nose), `pitch` tips it (+ up).
 */

/** The pivot, in the helicopter model's coordinates (x right, y up, −z towards the nose). */
export const MOUNT = new Vector3(1.25, 1.95, -0.8);
/** How far the gun swings each way from straight out (rad), and how far down and up it tips. */
export const YAW_LIMIT = 1.35;
export const PITCH_MIN = -1.0;
export const PITCH_MAX = 0.4;
/** Where it rests with nobody on it: out to the side, nose down a little. */
const REST_YAW = 0.25;
const REST_PITCH = -0.35;
/** The gunner's eye, in the gun's tipping frame: behind the grips, a little above the barrels. */
const EYE = new Vector3(-0.62, 0.32, 0);
/** The muzzle, in the same frame. */
const MUZZLE = new Vector3(1.42, 0.02, 0);

const GUNMETAL = 0x2b2e31;
const DARK = 0x1a1b1d;
const OLIVE = 0x4a5236;
const GLOVE = 0x3a3428;

export class DoorGun {
  readonly group = new Group();
  private readonly swing = new Group();
  private readonly tip = new Group();
  private readonly barrels = new Group();
  private readonly hands = new Group();
  private yaw = REST_YAW;
  private pitch = REST_PITCH;
  private spin = 0;
  private spinRate = 0;

  constructor() {
    const metal = new MeshLambertMaterial({ color: GUNMETAL });
    const dark = new MeshLambertMaterial({ color: DARK });
    const olive = new MeshLambertMaterial({ color: OLIVE });
    const glove = new MeshLambertMaterial({ color: GLOVE });
    const part = (geo: BoxGeometry | CylinderGeometry | TorusGeometry, mat: MeshLambertMaterial, x: number, y: number, z: number, into: Object3D) => {
      const m = new Mesh(geo, mat);
      m.position.set(x, y, z);
      into.add(m);
      return m;
    };
    this.group.position.copy(MOUNT);
    // The arm out from the side of the fuselage and the post the gun turns on.
    part(new BoxGeometry(0.62, 0.08, 0.16), olive, -0.3, -0.32, 0, this.group);
    part(new CylinderGeometry(0.045, 0.055, 0.34, 10), metal, 0.1, -0.16, 0, this.group);
    this.group.add(this.swing);
    // The yoke the gun tips in.
    part(new BoxGeometry(0.1, 0.05, 0.3), metal, 0, 0, 0, this.swing);
    for (const z of [-0.14, 0.14]) part(new BoxGeometry(0.08, 0.16, 0.03), metal, 0, 0.06, z, this.swing);
    this.swing.add(this.tip);
    this.tip.position.y = 0.1;
    // Receiver: the long box behind the barrels, with the motor on top.
    part(new BoxGeometry(0.62, 0.18, 0.2), metal, 0.02, 0, 0, this.tip);
    part(new CylinderGeometry(0.06, 0.06, 0.2, 12).rotateZ(Math.PI / 2), dark, -0.06, 0.13, 0, this.tip);
    part(new BoxGeometry(0.2, 0.05, 0.12), dark, 0.18, 0.115, 0, this.tip);
    // The sight on top: a ring on a post, which the gunner looks through.
    part(new BoxGeometry(0.03, 0.12, 0.03), dark, 0.32, 0.16, 0, this.tip);
    part(new TorusGeometry(0.05, 0.007, 6, 18).rotateY(Math.PI / 2), dark, 0.32, 0.25, 0, this.tip);
    // Six barrels round a central rod, in a cluster that spins, with clamps along it.
    this.barrels.position.x = 0.33;
    this.tip.add(this.barrels);
    part(new CylinderGeometry(0.018, 0.018, 1.1, 8).rotateZ(Math.PI / 2), dark, 0.55, 0, 0, this.barrels);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      part(new CylinderGeometry(0.019, 0.019, 1.1, 8).rotateZ(Math.PI / 2), metal, 0.55, Math.cos(a) * 0.055, Math.sin(a) * 0.055, this.barrels);
    }
    for (const x of [0.12, 0.62, 1.04]) part(new CylinderGeometry(0.085, 0.085, 0.05, 14).rotateZ(Math.PI / 2), dark, x, 0, 0, this.barrels);
    // Spade grips at the back, and the thumb trigger plate between them.
    part(new BoxGeometry(0.1, 0.05, 0.36), metal, -0.36, 0, 0, this.tip);
    for (const z of [-0.16, 0.16]) part(new CylinderGeometry(0.022, 0.022, 0.2, 8), dark, -0.42, -0.02, z, this.tip);
    part(new BoxGeometry(0.03, 0.06, 0.12), dark, -0.43, 0.02, 0, this.tip);
    // The gunner's hands on the grips (seen from behind them).
    this.tip.add(this.hands);
    for (const z of [-0.16, 0.16]) {
      part(new BoxGeometry(0.1, 0.11, 0.09), glove, -0.45, 0, z, this.hands);
      part(new BoxGeometry(0.1, 0.08, 0.08), olive, -0.53, -0.04, z * 1.08, this.hands);
    }
    this.hands.visible = false;
    // Ammunition: the can on the right (the gunner's right, +z) and the chute feeding the gun.
    part(new BoxGeometry(0.32, 0.26, 0.18), olive, -0.02, -0.12, 0.27, this.swing);
    part(new BoxGeometry(0.08, 0.05, 0.18), dark, 0.05, 0.03, 0.17, this.tip);
    this.setAim(REST_YAW, REST_PITCH);
  }

  /** Swing and tip the gun (clamped to its arc). */
  setAim(yaw: number, pitch: number): void {
    this.yaw = Math.max(-YAW_LIMIT, Math.min(YAW_LIMIT, yaw));
    this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, pitch));
    this.swing.rotation.y = this.yaw;
    this.tip.rotation.z = this.pitch;
  }

  /** Back to rest, out to the side (nobody on it). */
  rest(dt: number): void {
    const k = Math.min(1, dt * 2);
    this.setAim(this.yaw + (REST_YAW - this.yaw) * k, this.pitch + (REST_PITCH - this.pitch) * k);
  }

  /** The gunner's gloves on the grips: shown only to the gunner, in their own view. */
  showHands(on: boolean): void {
    this.hands.visible = on;
  }

  /** Spin the barrels up while it fires, and let them run down after. */
  update(dt: number, firing: boolean): void {
    this.spinRate += ((firing ? 40 : 0) - this.spinRate) * Math.min(1, dt * (firing ? 8 : 1.5));
    this.spin += this.spinRate * dt;
    this.barrels.rotation.x = this.spin;
  }

  /** The gunner's eye, in world space (call after the helicopter's matrices are up to date). */
  eye(out: Vector3): Vector3 {
    this.tip.updateWorldMatrix(true, false);
    return this.tip.localToWorld(out.copy(EYE));
  }

  /** A point `ahead` metres along the line of sight from the eye. */
  ahead(ahead: number, out: Vector3): Vector3 {
    return this.tip.localToWorld(out.set(EYE.x + ahead, EYE.y, 0));
  }

  /** The muzzle, in world space. */
  muzzle(out: Vector3): Vector3 {
    this.tip.updateWorldMatrix(true, false);
    return this.tip.localToWorld(out.copy(MUZZLE));
  }
}
