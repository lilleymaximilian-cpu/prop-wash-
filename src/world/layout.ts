/**
 * Where everything on the map goes. Units are metres; the map is ~1.2 km across.
 *
 * Headings are compass-style in degrees: 0 = towards −Z (the direction you face
 * at spawn), 90 = towards +X, 180 = towards +Z, 270 = towards −X.
 */

export interface Spot {
  x: number;
  z: number;
}

export interface GateSpot extends Spot {
  /** Direction you must fly through the gate. */
  headingDeg: number;
}

/** Launch pad for the race: just south of the start/finish gate, facing it. */
export const SPAWN: GateSpot = { x: 0, z: 22, headingDeg: 0 };

export const WAREHOUSE: Spot = { x: 68, z: -110 };
export const BANDO: Spot = { x: 130, z: 60 };
/** Dropped kerbs: where a drive crosses the pavement (centre, and half its width along the kerb, m). */
export const CROSSINGS: { x: number; z: number; half: number }[] = [
  { x: -123.5, z: -20.6, half: 4 }, // Banjo's drive
  { x: 21.6, z: -96.2, half: 4 }, // the police station's car park
  { x: -68.8, z: -111, half: 3.6 }, // the lock-ups behind Banjo's
];

/** Banjo's house: the big house at the heart of the house cluster. Its back garden (smoking area) faces north. */
export const BANJOS_HOUSE: GateSpot = { x: -130, z: -38, headingDeg: 180 };
/** The middle of the lock-up garages, in the field between Banjo's, the pub and the town road. */
export const GARAGES: Spot = { x: -128, z: -124 };
/** The other houses around it: position and the way each front door faces. */
export const HOUSES: GateSpot[] = [
  { x: -164, z: -53, headingDeg: 90 },
  { x: -93, z: -53, headingDeg: 270 },
  { x: -168, z: -88, headingDeg: 90 },
  { x: -95, z: -92, headingDeg: 270 },
];
/** Off-licence on the house street, its shopfront facing the road (north). */
export const OFF_LICENCE: GateSpot = { x: -158, z: -5, headingDeg: 0 };
/**
 * Terraces of council houses either side of the off-licence, fronts in line
 * with the shop: four houses joined on to its west wall, and four more past the
 * alley with the bins on its east side. `x`, `z` are each row's centre.
 */
export const TERRACES: (GateSpot & { houses: number; seed: number; style?: TerraceStyle })[] = [
  { x: -172.9, z: -3.1, headingDeg: 0, houses: 4, seed: 41 },
  { x: -139.6, z: -2.8, headingDeg: 0, houses: 4, seed: 77 },
  // Across the house street from the off-licence.
  { x: -150.4, z: -32.2, headingDeg: 183, houses: 3, seed: 12 },
  // Further along the north side, either side of Banjo's.
  { x: -174.5, z: -34.3, headingDeg: 182, houses: 3, seed: 19 },
  { x: -105.4, z: -30.1, headingDeg: 166, houses: 3, seed: 85 },
  // Both sides of the town road up to downtown.
  { x: -53.1, z: -116.9, headingDeg: 260, houses: 5, seed: 23 },
  { x: -81.3, z: -130.3, headingDeg: 80, houses: 5, seed: 58 },
  { x: -85.9, z: -160.2, headingDeg: 82, houses: 4, seed: 91 },
  // Further down the town road towards Banjo's, both sides, and the east side opposite the upper rows.
  { x: -48.1, z: -72, headingDeg: 267.7, houses: 4, seed: 27 },
  { x: -73.7, z: -72, headingDeg: 87.7, houses: 4, seed: 46 },
  { x: -49.6, z: -94.6, headingDeg: 265, houses: 3, seed: 71 },
  { x: -76.1, z: -96.9, headingDeg: 85, houses: 3, seed: 53 },
  { x: -58.9, z: -151.9, headingDeg: 261.7, houses: 5, seed: 38 },
  // Along the west road, past the houses.
  { x: -219.7, z: -50.0, headingDeg: 74, houses: 4, seed: 33 },
  { x: -224.0, z: -84.7, headingDeg: 91, houses: 5, seed: 64 },
  // The west road's other side, and on past the shops towards downtown, both sides.
  { x: -185.6, z: -59.8, headingDeg: 253, houses: 4, seed: 101, style: 'bay' },
  { x: -221.5, z: -114.2, headingDeg: 96, houses: 4, seed: 103, style: 'render' },
  { x: -215.7, z: -132.9, headingDeg: 109, houses: 2, seed: 106 },
  { x: -207.4, z: -150.4, headingDeg: 122, houses: 4, seed: 104, style: 'bay' },
  { x: -170.9, z: -141.6, headingDeg: 302, houses: 4, seed: 105 },
  // The new streets east and south-east of town (seeds 200+), placed clear of every road and plot.
  { x: 97.7, z: -71.3, headingDeg: 183, houses: 3, seed: 201, style: 'plain' },
  { x: 119.8, z: -69.3, headingDeg: 186, houses: 3, seed: 202, style: 'render' },
  { x: 168.5, z: -62.8, headingDeg: 189, houses: 3, seed: 203, style: 'bay' },
  { x: 189.9, z: -59.1, headingDeg: 191, houses: 3, seed: 204, style: 'plain' },
  { x: 40.4, z: -34.7, headingDeg: 353, houses: 3, seed: 205, style: 'render' },
  { x: 62.7, z: -37.2, headingDeg: 355, houses: 3, seed: 206, style: 'plain' },
  { x: 85, z: -38.2, headingDeg: 1, houses: 3, seed: 207, style: 'render' },
  { x: 108, z: -36.8, headingDeg: 5, houses: 3, seed: 208, style: 'bay' },
  { x: 130.2, z: -34.3, headingDeg: 7, houses: 3, seed: 209, style: 'plain' },
  { x: 169.8, z: -28.6, headingDeg: 10, houses: 3, seed: 210, style: 'render' },
  { x: 221.7, z: -17.7, headingDeg: 14, houses: 3, seed: 211, style: 'plain' },
  { x: 122.6, z: -93.9, headingDeg: 79, houses: 3, seed: 212, style: 'render' },
  { x: 76.2, z: 86, headingDeg: 269, houses: 3, seed: 213, style: 'bay' },
  { x: 76.5, z: 104.6, headingDeg: 269, houses: 3, seed: 214, style: 'plain' },
  { x: 76.6, z: 126.1, headingDeg: 270, houses: 3, seed: 215, style: 'render' },
  { x: 76.2, z: 155.2, headingDeg: 271, houses: 3, seed: 216, style: 'plain' },
  { x: 75.7, z: 176.6, headingDeg: 271, houses: 3, seed: 217, style: 'render' },
  { x: 75.2, z: 197.9, headingDeg: 272, houses: 3, seed: 218, style: 'bay' },
  { x: 46.8, z: 67.4, headingDeg: 89, houses: 3, seed: 219, style: 'plain' },
  { x: 47.3, z: 90.1, headingDeg: 89, houses: 3, seed: 220, style: 'render' },
  { x: 47.6, z: 134.9, headingDeg: 91, houses: 3, seed: 221, style: 'plain' },
  { x: 47.2, z: 157.6, headingDeg: 91, houses: 3, seed: 222, style: 'render' },
  { x: 46.6, z: 180.3, headingDeg: 92, houses: 3, seed: 223, style: 'bay' },
  { x: 46, z: 203.1, headingDeg: 92, houses: 3, seed: 224, style: 'plain' },
  { x: 100.8, z: 126.8, headingDeg: 183, houses: 3, seed: 225, style: 'render' },
  { x: 123, z: 128.8, headingDeg: 187, houses: 3, seed: 226, style: 'plain' },
  { x: 100.6, z: 155.8, headingDeg: 4, houses: 3, seed: 227, style: 'render' },
  { x: 122.3, z: 158, headingDeg: 7, houses: 3, seed: 228, style: 'bay' },
];
/** Terrace looks: plain brick, rendered fronts in pale colours, or brick with bay windows downstairs. */
export type TerraceStyle = 'plain' | 'render' | 'bay';
/** The shopping parade on the west road (three units, Boss's shop at the north end), its fronts facing the road. */
export const PARADE: GateSpot = { x: -186.66, z: -93.87, headingDeg: 279.75 };
/** Pavement width each side of a road (m), 0 for none. */
export function pavementWidth(road: Road): number {
  return road.town ? 2.4 : (road.pavement ?? 0);
}
/** Middle of a terrace row's plot (house plus gardens), and a radius covering it. */
export function terracePlot(t: (typeof TERRACES)[number]): { x: number; z: number; radius: number } {
  const a = (-t.headingDeg * Math.PI) / 180;
  return { x: t.x + 1.5 * Math.sin(a), z: t.z + 1.5 * Math.cos(a), radius: Math.max(15, Math.hypot((t.houses * 5.2) / 2 + 1, 9.5)) };
}
/** Power line running north–south. */
export const POWER_LINE = { x: 150, zStart: -300, zEnd: 300, span: 40 };
export const FOREST = { x: -100, z: 125, radius: 85 };
/** Woodland combat zone: a clearing in the east of the forest with cover, and soldiers who shoot back. */
export const COMBAT_ZONE = { x: -62, z: 152, radius: 30 };
/** Forward operating base: fortified compound with vehicles and a helipad. */
export const BASE: Spot = { x: 250, z: 150 };
/** Where the helicopter anyone can fly is parked: on the base's second helipad, nose north. */
/** The transport helicopter stands out on the grass south of the base, nose to the west. */
export const LIFTER_PARK = { x: BASE.x - 14, z: BASE.z + 47, headingDeg: 270 };
export const HELI_PARK = { x: BASE.x + 18, z: BASE.z - 16, headingDeg: 0, raised: 0.15 };
/** Road checkpoint west of the start. */
export const CHECKPOINT: GateSpot = { x: -42, z: 34, headingDeg: 90 };
/** Lookout hill on the high ground at the edge of the map. */
export const HILLTOP: Spot = { x: -300, z: -350 };

/**
 * Downtown: a block of high-rises north of the start, inside a ring of town
 * streets (avenues along X at z −195 and −265, cross streets along Z at
 * x −110, −45 and 20). See world/structures/downtown.ts.
 */
export const DOWNTOWN = { x: -45, z: -230, north: -265, south: -195, west: -110, mid: -45, east: 20 };
/**
 * The tunnel: a straight, slightly climbing road tunnel under a long grassy
 * embankment, east of downtown. `a` is the west portal, `b` the east portal
 * (road-level centres); the ground is graded in a straight line between them.
 * See world/structures/tunnel.ts.
 */
export const TUNNEL = { a: [95, -250] as [number, number], b: [290, -210] as [number, number], halfWidth: 9 };
/** Spoons, the art deco former cinema pub on the south side of the south avenue, facing it. See world/structures/spoons.ts. */
export const SPOONS: GateSpot = { x: -45, z: -174.8, headingDeg: 0 };
/** The office tower with a helipad on its roof (a spawn point). */
export const OFFICE_TOWER = { x: -82, z: -238, width: 24, height: 108 };

/**
 * Roads as polylines (smoothed when built). Asphalt roads join everything up;
 * dirt tracks lead into the forest.
 */
export interface Road {
  points: [number, number][];
  width: number;
  dirt?: boolean;
  /** Town street: raised pavements both sides, white centre dashes, street lights. */
  town?: boolean;
  /** Residential street: raised pavements this wide (m) both sides, and street lights. Town roads always have them. */
  pavement?: number;
  /** The last point joins back to the first. */
  loop?: boolean;
  /** Just extra tarmac opening out a junction for the bus: no markings, lamps or traffic of its own. */
  apron?: boolean;
}

export const ROADS: Road[] = [
  // Main road: base → past the bando → start area → checkpoint → house street.
  { width: 7, pavement: 1.8, points: [[230, 150], [198, 150], [170, 128], [140, 92], [90, 70], [40, 46], [0, 42], [-42, 34], [-90, 10], [-120, -14]] },
  // House street, in front of Banjo's house.
  { width: 9, pavement: 1.8, points: [[-190, -18], [-150, -20], [-120, -14], [-80, -24], [-60, -40]] },
  // Warehouse road: from the main road north to the junction by the warehouse's west door.
  { width: 7, pavement: 1.8, points: [[20, 44], [22, 0], [26, -50], [28, -95]] },
  // East road: warehouse → under the power line → up to the base.
  { width: 7, pavement: 1.8, points: [[104, -111], [130, -125], [175, -115], [230, -60], [262, 20], [262, 105]] },
  // Dirt track into the forest clearing.
  { width: 4, dirt: true, points: [[-60, 22], [-72, 60], [-92, 95], [-100, 115]] },
  // 5: Downtown ring: avenues and the two outer cross streets, one loop.
  // Wide, with its corners rounded off, so the bus gets round.
  { width: 11, town: true, loop: true, points: [[-110.0, -208.0], [-109.0, -203.0], [-106.2, -198.8], [-102.0, -196.0], [-97.0, -195.0], [-45, -195], [7.0, -195.0], [12.0, -196.0], [16.2, -198.8], [19.0, -203.0], [20.0, -208.0], [20, -230], [20.0, -252.0], [19.0, -257.0], [16.2, -261.2], [12.0, -264.0], [7.0, -265.0], [-45, -265], [-97.0, -265.0], [-102.0, -264.0], [-106.2, -261.2], [-109.0, -257.0], [-110.0, -252.0], [-110, -230]] },
  // 6: Downtown middle cross street.
  { width: 7, town: true, points: [[-45, -195], [-45, -230], [-45, -265]] },
  // 7: Town road: end of the house street north to downtown.
  { width: 9, pavement: 1.8, points: [[-60, -40], [-62, -90], [-70, -140], [-78, -195]] },
  // 8: Downtown east to the warehouse road.
  { width: 7, pavement: 1.8, points: [[20, -230], [36, -205], [40, -165], [30, -128], [28, -95]] },
  // 9: South ring road: main road → south past the meadow → round the forest → west of the houses.
  { width: 7, pavement: 1.8, points: [[170, 128], [165, 185], [110, 215], [30, 228], [-55, 228], [-130, 205], [-200, 150], [-222, 70], [-212, 0], [-190, -18]] },
  // 10: Lane from the start area south to the ring road.
  { width: 6, pavement: 1.8, points: [[0, 42], [4, 90], [-6, 150], [-10, 226]] },
  // 11: Dirt track from downtown up to the hilltop lookout.
  { width: 4, dirt: true, points: [[-106.2, -261.2], [-150, -300], [-215, -320], [-270, -340], [-298, -350]] },
  // 12: Tunnel road: downtown's north-east corner, straight through the tunnel, round and down to the east road.
  {
    width: 7,
    pavement: 1.8,
    points: [[8, -265], [22, -264.2], [40, -262], [55.8, -258], [80.3, -253], TUNNEL.a, [160, -236.7], [225, -223.3], TUNNEL.b, [304.7, -207], [322, -185], [318, -130], [290, -75], [246, -20]],
  },
  // 13: West road: the far end of the house street north past the houses to downtown's west side.
  { width: 14, pavement: 3, points: [[-190, -18], [-206, -70], [-200, -125], [-172, -170], [-140, -200], [-110, -230]] },
  // 14: Dirt track on from the forest clearing south to the ring road.
  { width: 4, dirt: true, points: [[-100, 115], [-108, 150], [-118, 180], [-130, 205]] },
  // 15: Bando lane: from the main road by the bando east to the east road, short of the base.
  { width: 6, pavement: 1.8, points: [[140, 92], [175, 72], [215, 63], [262, 60]] },
  // 16: Dirt track from the lane into the woodland combat zone.
  { width: 4, dirt: true, points: [[-6, 150], [-20, 151], [-34, 152]] },
  // 17–20: New streets that cut the open land into blocks for building on.
  // 17: East cross street, from the warehouse road over to the east road.
  { width: 10, pavement: 2.6, points: [[26, -50], [80, -55], [140, -50], [200, -40], [242, -30]] },
  // 18: North–south link from the cross street up to the warehouse loop.
  { width: 7, pavement: 1.8, points: [[140, -50], [138, -90], [130, -124]] },
  // 19: South street, from the main road down to the south ring road.
  { width: 7, pavement: 1.8, points: [[61, 56], [62, 100], [62, 140], [60, 223]] },
  // 20: Cross street from the south street over to the base road.
  { width: 7, pavement: 1.8, points: [[62, 140], [110, 142], [168, 150]] },
  // 21, 22: Flares that open out the two junctions the bus turns at (town road and west road into the ring).
  { width: 8, apron: true, points: [[-56, -193.5], [-65, -191.5], [-71, -185], [-73, -174]] },
  { width: 8, apron: true, points: [[-122, -218], [-115.5, -226], [-111.5, -235], [-110.5, -246]] },
];

/**
 * The race: gate 1 is start/finish. The lap goes through the warehouse,
 * under the power line, over a hill, through the bando's ground floor,
 * into the forest, past the back of Banjo's house and home.
 */
export const GATES: GateSpot[] = [
  { x: 0, z: -8, headingDeg: 0 }, // 1  start / finish
  { x: 68, z: -110, headingDeg: 90 }, // 2  inside the warehouse
  { x: 150, z: -120, headingDeg: 90 }, // 3  under the power line
  { x: 200, z: -25, headingDeg: 180 }, // 4  hill east
  { x: 130, z: 60, headingDeg: 180 }, // 5  bando ground floor
  { x: 40, z: 112, headingDeg: 270 }, // 6  meadow
  { x: -100, z: 118, headingDeg: 270 }, // 7  forest clearing
  { x: -178, z: 10, headingDeg: 20 }, // 8  west hill
  { x: -130, z: -80, headingDeg: 90 }, // 9  behind Banjo's smoking area
  { x: -50, z: 20, headingDeg: 110 }, // 10 back towards the start
];

/** A named place the drone can start from (chosen in the pause menu). */
export interface SpawnSpot {
  name: string;
  /** Ground-level launch pad, or a pad on a structure at this height above the ground. */
  x: number;
  z: number;
  headingDeg: number;
  /** Height of the pad above the terrain (0 = on the ground). */
  raised: number;
}

export const SPAWNS: SpawnSpot[] = [
  { name: 'Race start', x: SPAWN.x, z: SPAWN.z, headingDeg: SPAWN.headingDeg, raised: 0 },
  { name: 'Base helipad', x: BASE.x - 14, z: BASE.z - 12, headingDeg: 270, raised: 0.15 },
  // Beside the greenhouse at the bottom of Banjo's garden, facing back towards the house.
  { name: "Banjo's garden", x: -138, z: -75, headingDeg: 180, raised: 0 },
  { name: 'Warehouse roof', x: 68 - 21, z: -110 + 9.75, headingDeg: 90, raised: 15.2 },
  { name: 'Bando roof', x: 130 + 7.5, z: 60 + 6, headingDeg: 270, raised: 12.4 },
  { name: 'Hilltop', x: HILLTOP.x, z: HILLTOP.z, headingDeg: 40, raised: 0 },
  { name: 'Tower roof', x: OFFICE_TOWER.x, z: OFFICE_TOWER.z, headingDeg: 135, raised: OFFICE_TOWER.height + 0.25 },
  // On the pavement outside Spoons, facing its front doors.
  { name: 'Spoons', x: -45, z: -187.6, headingDeg: 180, raised: 0 },
  // Just off the track into the woodland combat zone, facing in.
  { name: 'Woodland combat', x: -10, z: 156, headingDeg: 270, raised: 0 },
];

/**
 * The police station, on the west side of the warehouse road, facing it: the
 * building on the left of its plot (from the street), the car park on the right.
 */
export const POLICE_STATION: GateSpot = { x: 2.6, z: -83.6, headingDeg: 90 };

/** Jubilee Park: the block between downtown and the police station, round a boating lake (see structures/park.ts). */
export const PARK: Spot = { x: -4, z: -137 };
/** The lake's shore, relative to PARK: two pools with a narrow waist between them, which the bridge crosses. */
export const LAKE: [number, number][] = [
  [-19, -3], [-16.4, -9.4], [-9.5, -11.6], [-4, -8.8], [0, -5.2], [4.2, -6], [10, -8.8], [16, -6.6],
  [18, -0.4], [15.4, 6], [9, 8.4], [3.6, 4.6], [0, 1.4], [-4, 2.6], [-9.4, 6.2], [-15.4, 4.4],
];
/** The petrol station, on the corner opposite the start. */
export const PETROL: Spot = { x: 42, z: 1 };
/** Vale & Thorne, the bank: on the downtown avenue across from Spoons, its front (local −Z) towards the avenue at the south. */
export const BANK: Spot & { headingDeg: number } = { x: -13, z: -216.5, headingDeg: 180 };
/** The ground dug away under it for the vault: whole cells of the terrain's grid (5 m). */
export const BANK_HOLE = { x0: -25, x1: 0, z0: -225, z1: -210 };
/** The floodlit cage pitch on the south-east estate, long side along X. */
export const PITCH: Spot & { hx: number; hz: number } = { x: 107.5, z: 184, hx: 20, hz: 12.5 };
/** Trees planted on purpose in those places: x, z, size. */
export const PLANTED: [number, number, number][] = [
  // The park, round its edge and by the water.
  [-28, -158, 1], [-17, -160, 0.85], [-6, -161, 1.05], [16, -158, 0.9], [19, -149, 1.05], [-29, -146, 0.9], [-29.5, -131, 1.1], [-28, -119, 0.95],
  [-17, -114.5, 0.8], [18.5, -115.5, 0.95], [19.5, -126, 0.8], [2.5, -148.5, 0.62], [-21, -126.5, 0.7],
  // By the pitch.
  [84, 201, 0.8], [99, 203, 0.9],
];

/** Ground those places take up (x0, x1, z0, z1): no wild trees or hedges on it. */
export const PLOTS: [number, number, number, number][] = [
  [PARK.x - 30, PARK.x + 28, PARK.z - 28, PARK.z + 24],
  [PETROL.x - 18, PETROL.x + 18, PETROL.z - 19, PETROL.z + 19],
  [PITCH.x - 26, PITCH.x + 36, PITCH.z - 20, PITCH.z + 19],
  [GARAGES.x - 31, GARAGES.x + 30, GARAGES.z - 31, GARAGES.z + 30],
];

/** Areas the terrain is flattened for, so buildings and gates sit level. */
export interface FlatZone extends Spot {
  radius: number;
  /** Square to the map instead of round: half its width and depth, and how far (m) it takes to meet the land round it. */
  box?: { hx: number; hz: number; blend: number };
}

export const FLAT_ZONES: FlatZone[] = [
  { ...SPAWN, radius: 40 },
  { ...WAREHOUSE, radius: 40 },
  { ...BANDO, radius: 22 },
  { x: -130, z: -62, radius: 55 }, // house cluster
  { x: OFF_LICENCE.x, z: OFF_LICENCE.z, radius: 14 },
  ...TERRACES.map(terracePlot),
  { x: PARADE.x, z: PARADE.z, radius: 17 },
  // The pub joined on at the parade's +X end, chained so it sits at exactly the parade's level.
  { x: -182.7, z: -105.4, radius: 14 },
  { x: -179.2, z: -113.9, radius: 15 }, // the Coach and Horses and its beer garden
  { x: -187.8, z: -122.5, radius: 14 }, // levels the road out front of the pub to match it
  { ...BASE, radius: 50 },
  { x: CHECKPOINT.x, z: CHECKPOINT.z, radius: 14 },
  { ...HILLTOP, radius: 14 },
  { x: DOWNTOWN.x, z: DOWNTOWN.z, radius: 118 },
  ...GATES.map((g) => ({ x: g.x, z: g.z, radius: 6 })),
  { ...COMBAT_ZONE },
  { x: -10, z: 156, radius: 6 },
  { x: POLICE_STATION.x, z: POLICE_STATION.z, radius: 27 },
  { x: 20, z: -76, radius: 29 }, // and the road out front, level with it
  { x: GARAGES.x - 0.5, z: GARAGES.z - 0.1, radius: 41, box: { hx: 29, hz: 28.3, blend: 6 } }, // the lock-ups
];

/**
 * Safe houses: small detached bungalows you can walk into, one per district,
 * with a door and five windows that zombie mode lets you board up. Front
 * (the door) faces the nearest road.
 */
export const SAFE_HOUSES: (Spot & { headingDeg: number })[] = [
  { x: -61.1, z: -238, headingDeg: 90 }, // Downtown
  { x: -80.5, z: -210, headingDeg: 180 }, // Spoons
  { x: -231.6, z: -7.6, headingDeg: 120 }, // Banjo's estate
  { x: -56.6, z: 143.6, headingDeg: 110 }, // The woods
  { x: 53.2, z: -149.2, headingDeg: 290 }, // The warehouse
  { x: 24, z: 138.5, headingDeg: 280 }, // The new estates
];
