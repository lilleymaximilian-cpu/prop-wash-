/** How long the bus stands at a stop (s), and how long the doors take. */
export const DWELL = 14;
export const DOORS = 1.2;
/** How far open the doors are (0–1) with `left` seconds of the stop to go. */
export function doorsOpen(left: number): number {
  if (left <= 0) return 0;
  const e = DWELL - left;
  const k = Math.max(0, Math.min(1, Math.min((e - 0.5) / DOORS, (left - 0.4) / DOORS)));
  return k * k * (3 - 2 * k);
}
