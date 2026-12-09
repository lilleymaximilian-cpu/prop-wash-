import { BANDO, BASE, CHECKPOINT, HOUSES, WAREHOUSE, type Spot } from '../world/layout';
import { terrainHeight } from '../world/terrain';
import type { Post } from './soldier';
import type { KindId, Route } from './vehicle';

/*
 * Strike-mode targets. Coordinates are world metres unless built with `at`,
 * which offsets from a landmark (and its floor height for upper storeys).
 * Nobody is placed at Banjo's house or within ~12 m of a spawn pad.
 */

/** Offset from a landmark; `floor` is a height above the landmark's ground. */
const at = (spot: Spot, lx: number, lz: number) => ({ x: spot.x + lx, z: spot.z + lz });
const floorAt = (spot: Spot, height: number) => terrainHeight(spot.x, spot.z) + height;

/** The checkpoint's local frame (as in buildCheckpoint): +lz runs west along the road, +lx to its south side. */
const cp = (lx: number, lz: number) => ({ x: CHECKPOINT.x - lz, z: CHECKPOINT.z + lx });

const guard = (p: { x: number; z: number }, heading: number, y?: number): Post =>
  y === undefined ? { kind: 'guard', ...p, heading } : { kind: 'guard', ...p, heading, y };
const patrol = (a: { x: number; z: number }, b: { x: number; z: number }, y?: number): Post =>
  y === undefined ? { kind: 'patrol', a: [a.x, a.z], b: [b.x, b.z] } : { kind: 'patrol', a: [a.x, a.z], b: [b.x, b.z], y };

export const SOLDIERS: Post[] = [
  // ---- Base: gate guards behind the sandbags, watchtowers, patrols, vehicle crews standing about.
  guard(at(BASE, -43, -9), 270),
  guard(at(BASE, -43, 9), 270),
  guard(at(BASE, -37, -29), 315, floorAt(BASE, 6.15)),
  guard(at(BASE, 37, 29), 135, floorAt(BASE, 6.15)),
  patrol(at(BASE, -20, -2), at(BASE, 10, -2)),
  patrol(at(BASE, -30, 13), at(BASE, -6, 13)),
  patrol(at(BASE, 34, -26), at(BASE, 34, 20)),
  guard(at(BASE, 20, 3), 200),
  guard(at(BASE, 21.5, 3.6), 120),
  guard(at(BASE, 8, 18), 90),
  guard(at(BASE, 12, -24), 0),
  // ---- Checkpoint: two in the road, two in the sandbag post, one by the truck.
  guard(cp(0, -4), 90),
  guard(cp(-1, 4), 270),
  guard(cp(6.5, -0.6), 180),
  guard(cp(7.3, 0.8), 90),
  guard(cp(-7, 13), 220),
  // ---- Warehouse: ground floor and the catwalk.
  guard(at(WAREHOUSE, -15, -3), 90),
  guard(at(WAREHOUSE, 15, 6), 300),
  patrol(at(WAREHOUSE, -12, -11.4), at(WAREHOUSE, 10, -11.4), floorAt(WAREHOUSE, 4.5)),
  guard(at(WAREHOUSE, 18, -11.4), 180, floorAt(WAREHOUSE, 4.5)),
  // ---- Bando: one on each storey.
  guard(at(BANDO, 2, -2), 180, floorAt(BANDO, 5.2)),
  guard(at(BANDO, -6, 2), 90, floorAt(BANDO, 8.8)),
  guard(at(BANDO, 7, 5), 0, floorAt(BANDO, 12.4)),
  guard(at(BANDO, -5, -6), 200),
  // ---- Around the outlying houses (not Banjo's).
  patrol(at(HOUSES[2]!, 8, 6), at(HOUSES[2]!, 8, -8)),
  guard(at(HOUSES[3]!, -7, -8), 180),
];

/** Parked vehicles. Crew stand nearby (above); these sit empty. */
export const PARKED: { kind: KindId; x: number; z: number; heading: number }[] = [
  { kind: 'tank', ...at(BASE, 16, 10), heading: 0 },
  { kind: 'apc', ...at(BASE, 24.5, 10), heading: 0 },
  { kind: 'truck', ...at(BASE, -30, 6), heading: 90 },
  { kind: 'truck', ...at(BASE, -30, 0), heading: 90 },
  { kind: 'truck', ...at(BASE, 30, -22), heading: 180 },
  { kind: 'truck', ...cp(-9, 10), heading: 90 },
  { kind: 'jeep', ...cp(5, -8), heading: 90 },
];

/** Vehicles driving the roads, with a full crew aboard. */
export const CONVOYS: { kind: KindId; route: Route }[] = [
  // Main road between the base gate and the start area.
  { kind: 'jeep', route: { road: 0, from: 0.03, to: 0.62 } },
  // East road: warehouse to the base's north gate.
  { kind: 'truck', route: { road: 3, from: 0.04, to: 0.97 } },
  // Warehouse road.
  { kind: 'apc', route: { road: 2, from: 0.06, to: 0.82 } },
];
