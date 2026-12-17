import { BANJOS_HOUSE, COMBAT_ZONE, DOWNTOWN, SPOONS, WAREHOUSE } from '../world/layout';

/**
 * The town's districts, as data: where each is and what it's called. The
 * outbreak starts in one at random each run (phase 1 only uses this to pick
 * where zombies come from); phase 2 adds an infection level to each.
 */
export interface District {
  name: string;
  x: number;
  z: number;
  radius: number;
}

export const DISTRICTS: readonly District[] = [
  { name: 'Downtown', x: DOWNTOWN.mid, z: (DOWNTOWN.north + DOWNTOWN.south) / 2, radius: 70 },
  { name: 'Spoons', x: SPOONS.x, z: SPOONS.z, radius: 45 },
  { name: "Banjo's estate", x: BANJOS_HOUSE.x, z: BANJOS_HOUSE.z, radius: 60 },
  { name: 'The woods', x: COMBAT_ZONE.x, z: COMBAT_ZONE.z, radius: 50 },
  { name: 'The warehouse', x: WAREHOUSE.x, z: WAREHOUSE.z, radius: 50 },
  { name: 'The new estates', x: 62, z: 140, radius: 70 },
];
