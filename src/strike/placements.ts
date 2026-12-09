import { BANDO, BANJOS_HOUSE, BASE, CHECKPOINT, HOUSES, OFF_LICENCE, WAREHOUSE, type GateSpot, type Spot } from '../world/layout';
import { BALCONY, BANJO_BALCONY, HOUSE_STYLES, OFF_LICENCE_SPOT, SMOKERS_CORNER } from '../world/structures/houses';
import { terrainHeight } from '../world/terrain';
import type { Post, Side } from './person';
import type { KindId, Route } from './vehicle';

/*
 * Strike-mode people and vehicles. Coordinates are world metres unless built
 * with `at` (an offset from a landmark) or `rel` (a point in a house's own
 * frame, turned with the house). Nobody stands within ~12 m of a spawn pad.
 */

/** Offset from a landmark; `floor` is a height above the landmark's ground. */
const at = (spot: Spot, lx: number, lz: number) => ({ x: spot.x + lx, z: spot.z + lz });
const floorAt = (spot: Spot, height: number) => terrainHeight(spot.x, spot.z) + height;

/** The checkpoint's local frame (as in buildCheckpoint): +lz runs west along the road, +lx to its south side. */
const cp = (lx: number, lz: number) => ({ x: CHECKPOINT.x - lz, z: CHECKPOINT.z + lx });

const DEG = Math.PI / 180;
/** A point in a house's frame (x across the front, −z out of the front door), in world coordinates. */
const rel = (house: GateSpot, lx: number, lz: number) => {
  const a = -house.headingDeg * DEG;
  return { x: house.x + lx * Math.cos(a) + lz * Math.sin(a), z: house.z - lx * Math.sin(a) + lz * Math.cos(a) };
};
/** Heading of someone in a house's frame facing local direction (dx, dz). */
const relHeading = (house: GateSpot, dx: number, dz: number) => house.headingDeg + Math.atan2(dx, -dz) / DEG;

type At = { x: number; z: number };
const guard = (p: At, heading: number, y?: number, side: Side = 'enemy'): Post =>
  y === undefined ? { kind: 'guard', side, ...p, heading } : { kind: 'guard', side, ...p, heading, y };
const patrol = (a: At, b: At, y?: number, side: Side = 'enemy'): Post =>
  y === undefined ? { kind: 'patrol', side, a: [a.x, a.z], b: [b.x, b.z] } : { kind: 'patrol', side, a: [a.x, a.z], b: [b.x, b.z], y };
/** Someone standing about, or strolling between two points, who isn't a soldier. */
const stand = (side: Side, p: At, heading: number, y?: number): Post => guard(p, heading, y, side);
const stroll = (side: Side, a: At, b: At): Post => patrol(a, b, undefined, side);
const smoker = (side: Side, p: At, heading: number): Post => ({ kind: 'guard', side, ...p, heading, act: 'smoke' });

const BANJO = BANJOS_HOUSE;
const ground = (s: Spot) => terrainHeight(s.x, s.z);

/** On a house's front balcony, `lx` along it, facing the street. */
function onBalcony(houseIndex: number, lx: number, side: Side): Post {
  const h = HOUSES[houseIndex]!;
  const d = HOUSE_STYLES[houseIndex]!.depth;
  return stand(side, rel(h, lx, -d / 2 - BALCONY.depth / 2), h.headingDeg + (lx > 0 ? -20 : 20), ground(h) + BALCONY.floorY);
}

/** Banjo's smokers stand in a loose ring round the ashtray, facing in, out in the open. */
function smokersRing(): Post[] {
  const sides: Side[] = ['civilian', 'vip', 'civilian', 'civilian', 'civilian'];
  return sides.map((side, i) => {
    const a = (i / sides.length) * Math.PI * 2 + 0.4;
    const lx = SMOKERS_CORNER.x + Math.cos(a) * 1.3;
    const lz = SMOKERS_CORNER.z + Math.sin(a) * 1.3;
    return smoker(side, rel(BANJO, lx, lz), relHeading(BANJO, SMOKERS_CORNER.x - lx, SMOKERS_CORNER.z - lz));
  });
}

const banjoBalconyZ = -BANJO_BALCONY.houseDepth / 2 - BANJO_BALCONY.depth / 2;

/** Civilians (no points, counted as civilian casualties), VIPs and the special target (bonus points), in and around the houses. */
const CIVILIANS: Post[] = [
  // Banjo's house: smokers out on the lawn, two on the balcony, one inside, two chatting out front.
  ...smokersRing(),
  stand('civilian', rel(BANJO, -1.6, banjoBalconyZ), BANJO.headingDeg + 15, ground(BANJO) + BANJO_BALCONY.floorY),
  stand('vip', rel(BANJO, 1.4, banjoBalconyZ), BANJO.headingDeg - 10, ground(BANJO) + BANJO_BALCONY.floorY),
  stand('civilian', rel(BANJO, -2, 0.5), relHeading(BANJO, -1, -1), ground(BANJO) + 0.15),
  stand('civilian', rel(BANJO, -6, -10), relHeading(BANJO, 1, -0.6)),
  stand('civilian', rel(BANJO, -4.9, -10.7), relHeading(BANJO, -1, 0.6)),
  // Balconies of the two-storey houses.
  onBalcony(0, -0.8, 'civilian'),
  onBalcony(0, 0.9, 'vip'),
  onBalcony(2, 0.6, 'civilian'),
  // Front gardens and back yards.
  stand('civilian', rel(HOUSES[1]!, 2.5, -7), relHeading(HOUSES[1]!, 0.3, -1)),
  stroll('civilian', rel(HOUSES[3]!, -3.5, 7), rel(HOUSES[3]!, 3.5, 7)),
  stroll('civilian', rel(HOUSES[0]!, -3, -8), rel(HOUSES[0]!, 3, -8)),
  // The off-licence: the special target smoking and drinking out front, a customer coming and going.
  { kind: 'guard', side: 'special', ...rel(OFF_LICENCE, OFF_LICENCE_SPOT.x, OFF_LICENCE_SPOT.z), heading: OFF_LICENCE.headingDeg + 25, act: 'smokeDrink' },
  stroll('civilian', rel(OFF_LICENCE, 0.4, -4.4), rel(OFF_LICENCE, 6, -10.5)),
  // The street in front of Banjo's.
  stroll('civilian', { x: -152, z: -24 }, { x: -110, z: -24 }),
  stroll('vip', { x: -112, z: -22.5 }, { x: -146, z: -22.5 }),
];

const SOLDIERS: Post[] = [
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

export const PEOPLE: Post[] = [...SOLDIERS, ...CIVILIANS];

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
