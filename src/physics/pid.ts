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
    private readonly kp: number,
    private readonly ki: number,
    private readonly kd: number,
    /** Clamp for the I term, in rad/s² of output. */
    private readonly iLimit: number,
  ) {}

  update(target: number, measured: number, dt: number): number {
    const error = target - measured;
    this.integral = clamp(this.integral + this.ki * error * dt, -this.iLimit, this.iLimit);
    const dMeasured = (measured - this.prevMeasured) / dt;
    this.prevMeasured = measured;
    return this.kp * error + this.integral - this.kd * dMeasured;
  }

  reset(measured = 0): void {
    this.integral = 0;
    this.prevMeasured = measured;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
