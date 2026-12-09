/**
 * One axis of the rate controller.
 *
 * Input:  target and measured rotation rate (rad/s).
 * Output: commanded angular acceleration (rad/s²).
 *
 * D acts on the measurement (not the error), so a sudden stick move doesn't
 * produce a derivative kick; only the drone's own acceleration is damped.
 */
export class RatePid {
  private integral = 0;
  private prevMeasured = 0;

  constructor(
    private readonly gains: { readonly kp: number; readonly ki: number; readonly kd: number },
    /** Clamp for the I term, in rad/s² of output. */
    private readonly iLimit: number,
  ) {}

  /** `scale` multiplies all three gains (the Physics menu's "rotation response"). */
  update(target: number, measured: number, dt: number, scale: number): number {
    const error = target - measured;
    this.integral = clamp(this.integral + scale * this.gains.ki * error * dt, -this.iLimit, this.iLimit);
    const dMeasured = (measured - this.prevMeasured) / dt;
    this.prevMeasured = measured;
    return scale * (this.gains.kp * error - this.gains.kd * dMeasured) + this.integral;
  }

  reset(measured = 0): void {
    this.integral = 0;
    this.prevMeasured = measured;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
