/** Rate profile for one axis, in Betaflight terms. */
export interface AxisRates {
  rcRate: number;
  superRate: number;
  expo: number;
}

/** Betaflight caps every axis at this rate (deg/s). */
const MAX_RATE_DEG = 1998;

/**
 * Stick position (−1..1) → target rotation rate (deg/s), using Betaflight's formula:
 *
 *   expo:       x' = x·|x|³·expo + x·(1 − expo)        softens the centre, full stick unchanged
 *   centre:     rate = 200 · rcRate · x'               rcRate sets the overall slope
 *   super rate: rate /= (1 − |x|·superRate)            steepens the ends of the stick
 *
 * Note super rate uses the raw |x|, not the expo'd one, exactly as Betaflight does.
 */
export function stickToRate(x: number, r: AxisRates): number {
  const ax = Math.abs(x);
  const shaped = r.expo > 0 ? x * ax * ax * ax * r.expo + x * (1 - r.expo) : x;
  let rate = 200 * r.rcRate * shaped;
  if (r.superRate > 0) rate /= Math.min(1, Math.max(0.01, 1 - ax * r.superRate));
  return Math.max(-MAX_RATE_DEG, Math.min(MAX_RATE_DEG, rate));
}
