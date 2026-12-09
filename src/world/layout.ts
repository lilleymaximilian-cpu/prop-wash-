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

/** Launch pad: just south of the start/finish gate, facing it. */
export const SPAWN: GateSpot = { x: 0, z: 22, headingDeg: 0 };

export const WAREHOUSE: Spot = { x: 60, z: -110 };
export const BANDO: Spot = { x: 130, z: 60 };
/** Banjo's house: the big house at the heart of the house cluster. Its back garden (smoking area) faces north. */
export const BANJOS_HOUSE: GateSpot = { x: -130, z: -38, headingDeg: 180 };
/** The other houses around it: position and the way each front door faces. */
export const HOUSES: GateSpot[] = [
  { x: -165, z: -42, headingDeg: 90 },
  { x: -96, z: -44, headingDeg: 270 },
  { x: -168, z: -88, headingDeg: 90 },
  { x: -95, z: -92, headingDeg: 270 },
];
/** Power line running north–south. */
export const POWER_LINE = { x: 150, zStart: -300, zEnd: 300, span: 40 };
export const FOREST = { x: -100, z: 125, radius: 85 };

/**
 * The race: gate 1 is start/finish. The lap goes through the warehouse,
 * under the power line, over a hill, through the bando's ground floor,
 * into the forest, past the back of Banjo's house and home.
 */
export const GATES: GateSpot[] = [
  { x: 0, z: -8, headingDeg: 0 }, // 1  start / finish
  { x: 60, z: -110, headingDeg: 90 }, // 2  inside the warehouse
  { x: 150, z: -120, headingDeg: 90 }, // 3  under the power line
  { x: 200, z: -25, headingDeg: 180 }, // 4  hill east
  { x: 130, z: 60, headingDeg: 180 }, // 5  bando ground floor
  { x: 40, z: 112, headingDeg: 270 }, // 6  meadow
  { x: -100, z: 118, headingDeg: 270 }, // 7  forest clearing
  { x: -178, z: 10, headingDeg: 20 }, // 8  west hill
  { x: -130, z: -70, headingDeg: 90 }, // 9  behind Banjo's smoking area
  { x: -50, z: 20, headingDeg: 110 }, // 10 back towards the start
];

/** Areas the terrain is flattened for, so buildings and gates sit level. */
export interface FlatZone extends Spot {
  radius: number;
}

export const FLAT_ZONES: FlatZone[] = [
  { ...SPAWN, radius: 40 },
  { ...WAREHOUSE, radius: 36 },
  { ...BANDO, radius: 22 },
  { x: -130, z: -62, radius: 55 }, // house cluster
  ...GATES.map((g) => ({ x: g.x, z: g.z, radius: 6 })),
];
