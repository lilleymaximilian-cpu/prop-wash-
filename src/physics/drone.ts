import { Quaternion, Vector3 } from 'three';
import { config } from '../config';
import { currentModel, massAndThrust } from '../loadout';
import { settings, type PhysicsSettings } from '../settings';
import { RatePid } from './pid';
import { stickToRate } from './rates';

/** Stick inputs the flight model needs (see input/controls.ts for sign conventions). */
export interface StickInput {
  throttle: number;
  yaw: number;
  pitch: number;
  roll: number;
}

const DEG = Math.PI / 180;
const cfg = config.drone;

/*
 * Coordinate frames
 * -----------------
 * World: three.js convention, +Y up.
 * Body:  +X right, +Y up (thrust direction), −Z forward (where the camera looks).
 *
 * Body angular velocity `omega` (rad/s), right-hand rule about each body axis:
 *   omega.x > 0  nose up         (so stick forward → negative x)
 *   omega.y > 0  yaw left        (so yaw right    → negative y)
 *   omega.z > 0  roll left       (so roll right   → negative z)
 */

/** Full dynamic state of the quad. Copied each physics step for render interpolation. */
export class DroneState {
  readonly pos = new Vector3();
  /** World-frame velocity (m/s). */
  readonly vel = new Vector3();
  /** Orientation, body → world. */
  readonly quat = new Quaternion();
  /** Body-frame angular velocity (rad/s). */
  readonly omega = new Vector3();

  copy(o: DroneState): void {
    this.pos.copy(o.pos);
    this.vel.copy(o.vel);
    this.quat.copy(o.quat);
    this.omega.copy(o.omega);
  }
}

export class Drone {
  readonly state = new DroneState();
  armed = false;
  angleMode = false;
  /** Spooled motor output 0..1 (after idle mapping and spool lag, before the thrust curve). */
  motor = 0;
  /** Current thrust (N), for the OSD and debugging. */
  thrust = 0;
  /**
   * Approximate speed of each motor, 0..1 (front-right, front-left, rear-right,
   * rear-left), for sound. Collective output plus each motor's share of the
   * torque the controller is asking for, as a real quad's mixer would do.
   */
  readonly motorOutputs: [number, number, number, number] = [0, 0, 0, 0];

  /** Angular acceleration the motors are currently producing (body, rad/s²), lagging the PID command. */
  private readonly angAccel = new Vector3();
  private readonly pids = {
    x: makePid('pitch'),
    y: makePid('yaw'),
    z: makePid('roll'),
  };

  /** Max angular acceleration per axis for the current model (rad/s²), set each step. */
  private readonly maxAccel = new Vector3();

  // Scratch objects so the 500 Hz loop allocates nothing.
  private readonly target = new Vector3();
  private readonly qInv = new Quaternion();
  private readonly vBody = new Vector3();
  private readonly force = new Vector3();
  private readonly tmp = new Vector3();
  private readonly dq = new Quaternion();

  /** Put the drone at `spawn`, facing `headingDeg` (0 = −Z), disarmed and at rest. */
  reset(spawn: { x: number; y: number; z: number; headingDeg: number }): void {
    const s = this.state;
    s.pos.set(spawn.x, spawn.y, spawn.z);
    s.vel.set(0, 0, 0);
    s.omega.set(0, 0, 0);
    s.quat.setFromAxisAngle(this.tmp.set(0, 1, 0), -spawn.headingDeg * DEG);
    this.angAccel.set(0, 0, 0);
    this.motor = 0;
    this.thrust = 0;
    this.armed = false;
    this.resetPids();
  }

  /** Arm only with throttle at zero, like a real flight controller. Returns whether it armed. */
  tryArm(throttle: number): boolean {
    if (this.armed) return true;
    if (throttle > cfg.armThrottleMax) return false;
    this.armed = true;
    this.resetPids();
    return true;
  }

  disarm(): void {
    this.armed = false;
  }

  /** Advance the simulation by `dt` seconds (one fixed physics step). */
  step(dt: number, input: StickInput): void {
    const s = this.state;
    // Live-tunable values from the Physics menu (see settings.ts), scaled for the
    // chosen frame and loaded with the chosen bomb (see loadout.ts).
    const p = settings.physics;
    const model = currentModel();
    const { total: mass, maxThrust } = massAndThrust(p, model);
    // Bigger frames have more rotational inertia for their motor power: they rotate up to speed more slowly.
    this.maxAccel.set(cfg.maxAngularAccel.pitch, cfg.maxAngularAccel.yaw, cfg.maxAngularAccel.roll).multiplyScalar(DEG * model.agility);

    // ---- 1. Target rotation rates (body frame, rad/s) ---------------------------------
    this.computeTargetRates(input);

    // ---- 2. Rate controller → angular acceleration ------------------------------------
    // Each axis: PID produces the acceleration it wants, clamped to what the motors
    // can deliver. The delivered acceleration then lags the command by `torqueTau`
    // (motors take time to change speed), which is what keeps the response from
    // feeling robotic. Disarmed: motors stopped, no control.
    const torqueBlend = 1 - Math.exp(-dt / (p.rotationLagMs / 1000));
    for (const axis of ['x', 'y', 'z'] as const) {
      let cmd = 0;
      if (this.armed) {
        const limit = this.maxAccel[axis];
        cmd = clamp(this.pids[axis].update(this.target[axis], s.omega[axis], dt, p.rotationResponse), -limit, limit);
      }
      this.angAccel[axis] += (cmd - this.angAccel[axis]) * torqueBlend;
    }

    // ---- 3. Angular dynamics -----------------------------------------------------------
    // dω/dt = motor acceleration − aerodynamic damping·ω
    // (Gyroscopic coupling between axes is small on a quad and is ignored.)
    s.omega.addScaledVector(this.angAccel, dt).addScaledVector(s.omega, -cfg.angularDamping * dt);

    // Integrate orientation: rotate by ω·dt about the body axis (exact for constant ω over the step).
    const angle = s.omega.length() * dt;
    if (angle > 0) {
      this.dq.setFromAxisAngle(this.tmp.copy(s.omega).normalize(), angle);
      s.quat.multiply(this.dq).normalize();
    }

    // ---- 4. Motors and thrust ----------------------------------------------------------
    // Throttle maps to idle..100% while armed (motors keep spinning at zero throttle,
    // like Betaflight airmode). Motor output then follows with a first-order lag:
    // faster spooling up than down.
    const motorTarget = this.armed ? cfg.motorIdle + (1 - cfg.motorIdle) * input.throttle : 0;
    const spoolUp = p.spoolMs / 1000;
    const tau = motorTarget > this.motor ? spoolUp : spoolUp * cfg.spoolDownFactor;
    this.motor += (motorTarget - this.motor) * (1 - Math.exp(-dt / tau));

    // Air moving into the props along the thrust axis (i.e. the drone climbing,
    // or flying fast tilted forward) reduces the prop's effective angle of attack,
    // so thrust drops linearly toward zero at `propPitchSpeed`. Descending into
    // the props doesn't add thrust here, to keep it simple.
    this.qInv.copy(s.quat).invert();
    this.vBody.copy(s.vel).applyQuaternion(this.qInv);
    const inflow = Math.max(0, this.vBody.y);
    const inflowFactor = Math.max(0, 1 - inflow / cfg.propPitchSpeed);
    // Max thrust is defined against Earth weight, so raising gravity also lowers the effective thrust-to-weight.
    this.thrust = maxThrust * Math.pow(this.motor, cfg.thrustExponent) * inflowFactor;

    // Motor mix (sound only): roll, pitch and yaw demand as a fraction of full authority.
    const r = this.angAccel.z / this.maxAccel.z;
    const pt = this.angAccel.x / this.maxAccel.x;
    const y = this.angAccel.y / this.maxAccel.y;
    const k = cfg.mixShare;
    const mix = (sr: number, sp: number, sy: number) =>
      this.armed ? clamp(this.motor + k * (sr * r + sp * pt + sy * y), 0, 1) : 0;
    this.motorOutputs[0] = mix(-1, -1, 1);
    this.motorOutputs[1] = mix(1, -1, -1);
    this.motorOutputs[2] = mix(-1, 1, -1);
    this.motorOutputs[3] = mix(1, 1, 1);

    // ---- 5. Forces (world frame) -------------------------------------------------------
    // Thrust along body +Y.
    this.force.set(0, this.thrust, 0).applyQuaternion(s.quat);

    // Quadratic drag, computed per body axis so it can differ forward/side/vertical,
    // then rotated back to world. F_axis = −k_axis · v_axis · |v|.
    const dragK = this.vBody.length() * p.dragScale * model.dragScale;
    this.tmp
      .set(
        -cfg.drag.side * this.vBody.x * dragK,
        -cfg.drag.vertical * this.vBody.y * dragK,
        -cfg.drag.forward * this.vBody.z * dragK,
      )
      .applyQuaternion(s.quat);
    this.force.add(this.tmp);

    // Gravity.
    this.force.y -= mass * cfg.gravity * p.gravityScale;

    // ---- 6. Integrate (semi-implicit Euler: velocity first, then position) ------------
    s.vel.addScaledVector(this.force, dt / mass);
    s.pos.addScaledVector(s.vel, dt);
  }

  /**
   * Fill `this.target` with desired body rates.
   * Acro: sticks → rates directly. Angle: pitch/roll sticks → a tilt angle,
   * and the rate target is whatever rotates the drone toward that tilt.
   */
  private computeTargetRates(input: StickInput): void {
    const r = settings.rates;
    const yawRate = -stickToRate(input.yaw, r.yaw) * DEG;

    if (!this.angleMode) {
      this.target.set(-stickToRate(input.pitch, r.pitch) * DEG, yawRate, -stickToRate(input.roll, r.roll) * DEG);
      return;
    }

    // World up seen from the body. Level: (0, 1, 0). Nose down: +z. Right side down: −x.
    const up = this.tmp.set(0, 1, 0).applyQuaternion(this.qInv.copy(this.state.quat).invert());
    // Where we want world-up to appear for the commanded pitch θ and roll φ.
    const maxTilt = config.angleMode.maxTiltDeg * DEG;
    const theta = input.pitch * maxTilt;
    const phi = input.roll * maxTilt;
    const desired = this.vBody.set(-Math.sin(phi), Math.cos(phi) * Math.cos(theta), Math.cos(phi) * Math.sin(theta));
    // Rotating the body by ω moves a fixed world vector (in body coords) by −ω×up,
    // so ω ∝ desired × up turns `up` toward `desired`.
    desired.cross(up).multiplyScalar(config.angleMode.levelGain);
    this.target.set(desired.x, yawRate, desired.z);
  }

  private resetPids(): void {
    this.pids.x.reset(this.state.omega.x);
    this.pids.y.reset(this.state.omega.y);
    this.pids.z.reset(this.state.omega.z);
  }
}

function makePid(axis: 'roll' | 'pitch' | 'yaw'): RatePid {
  return new RatePid(config.pid[axis], config.pid.iLimit * cfg.maxAngularAccel[axis] * DEG);
}

/**
 * Throttle (0..1) at which thrust equals weight for the current loadout, for menu readouts.
 * Inverts: weight = maxThrust · (idle + (1 − idle)·throttle)^exponent.
 */
export function hoverThrottle(p: PhysicsSettings): number {
  const { total, maxThrust } = massAndThrust(p);
  const motor = Math.pow((total * cfg.gravity * p.gravityScale) / maxThrust, 1 / cfg.thrustExponent);
  return Math.min(1, Math.max(0, (motor - cfg.motorIdle) / (1 - cfg.motorIdle)));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
