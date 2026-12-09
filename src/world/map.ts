import type { Scene, Vector3, WebGLRenderer } from 'three';
import type { CollisionWorld } from '../physics/collision';
import { StaticBuilder } from './builder';
import { buildGates } from './gates';
import { BANDO, BANJOS_HOUSE, GATES, HOUSES, SPAWN, WAREHOUSE } from './layout';
import { Race } from './race';
import { Sky } from './sky';
import { buildBando } from './structures/bando';
import { buildBanjosHouse, buildHouse, type HouseStyle } from './structures/houses';
import { buildPowerLines } from './structures/powerLines';
import { buildWarehouse } from './structures/warehouse';
import { buildTerrain, terrainHeight } from './terrain';
import { buildTrees } from './trees';

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  headingDeg: number;
}

export interface GameMap {
  spawn: SpawnPoint;
  race: Race;
  /** Per-frame updates: sky/shadows follow the camera and drone, gates pulse, smoke drifts. */
  update(time: number, dt: number, cameraPos: Vector3, dronePos: Vector3): void;
}

const HOUSE_STYLES: HouseStyle[] = [
  { width: 8, depth: 10, height: 5.2, wall: 0xd9c9a8, roof: 0x6e3b2e },
  { width: 9, depth: 8, height: 3.4, wall: 0xb9c4c9, roof: 0x3f4448 },
  { width: 7, depth: 9, height: 5.4, wall: 0xcfa98a, roof: 0x4b2f26 },
  { width: 10, depth: 8, height: 3.6, wall: 0xe3e0d6, roof: 0x5c3a2c },
];

/** Builds the whole outdoor map into `scene` and `collision`. */
export function buildMap(scene: Scene, renderer: WebGLRenderer, collision: CollisionWorld): GameMap {
  scene.add(buildTerrain(renderer, collision));

  // All static structures go through one builder, so they merge into a single mesh.
  const b = new StaticBuilder(collision, 7);
  const ground = (x: number, z: number) => terrainHeight(x, z);

  b.setFrame(WAREHOUSE.x, ground(WAREHOUSE.x, WAREHOUSE.z), WAREHOUSE.z);
  buildWarehouse(b);

  b.setFrame(BANDO.x, ground(BANDO.x, BANDO.z), BANDO.z);
  buildBando(b);

  b.setFrame(BANJOS_HOUSE.x, ground(BANJOS_HOUSE.x, BANJOS_HOUSE.z), BANJOS_HOUSE.z, BANJOS_HOUSE.headingDeg);
  const banjo = buildBanjosHouse(b);
  scene.add(...banjo.decor);

  HOUSES.forEach((h, i) => {
    b.setFrame(h.x, ground(h.x, h.z), h.z, h.headingDeg);
    buildHouse(b, HOUSE_STYLES[i % HOUSE_STYLES.length] ?? HOUSE_STYLES[0]!);
  });

  const cables = buildPowerLines(b, collision);
  scene.add(cables);

  // Launch pad.
  const padY = ground(SPAWN.x, SPAWN.z);
  b.setFrame(SPAWN.x, padY, SPAWN.z, SPAWN.headingDeg);
  b.box(0, 0.02, 0, 1, 0.06, 1, 0x2b2f36);

  scene.add(b.build());
  scene.add(buildTrees(collision));

  const { gates, group } = buildGates(GATES, collision);
  scene.add(group);
  const race = new Race(gates);
  const sky = new Sky(scene);

  return {
    // Rest on the pad: pad top (0.05) + half the drone's collision box height + a little air.
    spawn: { x: SPAWN.x, y: padY + 0.09, z: SPAWN.z, headingDeg: SPAWN.headingDeg },
    race,
    update(time, dt, cameraPos, dronePos) {
      sky.update(cameraPos, dronePos);
      race.updateLooks(time);
      banjo.smoke.update(dt);
    },
  };
}
