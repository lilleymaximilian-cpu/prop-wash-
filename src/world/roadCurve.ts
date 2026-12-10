import { CatmullRomCurve3, Vector3 } from 'three';
import type { Road } from './layout';

/**
 * A road's smoothed centreline. Town roads are pulled tight (low tension) so
 * their corners stay square-ish; country roads curve freely. Vehicles drive
 * along this same curve, and the ground under it is smoothed to it (terrain.ts).
 */
export function roadCurve(road: Road): CatmullRomCurve3 {
  const pts = road.points.map(([x, z]) => new Vector3(x, 0, z));
  return road.town ? new CatmullRomCurve3(pts, !!road.loop, 'catmullrom', 0.2) : new CatmullRomCurve3(pts, !!road.loop);
}
