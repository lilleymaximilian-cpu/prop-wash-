import { SmallThings } from './smallThings';
import { Mesh, MeshBasicMaterial, type Object3D, PlaneGeometry, type Scene, Vector3, type WebGLRenderer } from 'three';
import { MAX_HALF_HEIGHT } from '../loadout';
import type { CollisionWorld } from '../physics/collision';
import { CLOSE_RANGE, FINE_RANGE, SMALL_RANGE, StaticBuilder } from './builder';
import { buildGates } from './gates';
import { BANDO, BANJOS_HOUSE, BANK, BASE, CHECKPOINT, COMBAT_ZONE, GATES, HOUSES, OFF_LICENCE, PARADE, PARK, PETROL, PITCH, POLICE_STATION, SAFE_HOUSES, SPAWNS, SPOONS, TERRACES, WAREHOUSE, GARAGES } from './layout';
import { GARAGE_LAMPS, buildGarages } from './structures/garages';
import { PARK_LAMPS, buildPark, waterTime } from './structures/park';
import { LivePumps } from './pumps';
import { PETROL_LIGHTS, PUMP_SPOTS, buildPetrolStation, pumpModels } from './structures/petrolStation';
import { BankView } from './bankView';
import type { Skinned } from './structures/bankSkin';
import { BANK_INTERIOR_ROOMS, BANK_LIGHTS, buildBank, type BankProps } from './structures/bank';
import { PITCH_FLOODS, buildCagePitch } from './structures/cagePitch';
import { buildForumStreet } from './structures/forumStreet';
import { buildSpoons, setSpoonsNight } from './structures/spoons';
import { buildParade } from './structures/parade';
import { buildBusStops } from './structures/busStops';
import { buildPubStreet } from './structures/pubStreet';
import { buildPub, PUB_AT, pubTv } from './structures/pub';
import { buildCombatZone } from './structures/combatZone';
import { buildTerrace } from './structures/terraces';
import { Race } from './race';
import { Behind } from './behind';
import { buildRoads, streetLights } from './roads';
import { buildRoadSigns } from './roadPaint';
import { SIGN_SPOTS, signKinds } from './roadSigns';
import { buildCityLights } from './cityLights';
import { Sky } from './sky';
import { buildBando } from './structures/bando';
import { HOUSE_STYLES, buildHouse, buildOffLicence } from './structures/houses';
import { banjoLights, buildBanjosHouse, setBanjoNight } from './structures/banjosHouse';
import { buildPoliceStation, stationLights } from './structures/policeStation';
import { Doors } from './doors';
import { buildDowntown } from './structures/downtown';
import { ShopGlass } from './shopGlass';
import { DiveRings } from './diveRings';
import { BIN_SPOTS, LiveBins } from './bins';
import { FLOOD_HEAD, LAMP_HEAD, LampPosts } from './lampPosts';
import { StreetLighting } from './streetLighting';
import { baseLights, buildBase, buildCheckpoint } from './structures/military';
import { buildPowerLines } from './structures/powerLines';
import { buildTunnel } from './structures/tunnel';
import { buildWarehouse } from './structures/warehouse';
import { makeCreditFrame } from './creditFrame';
import { buildSafeHouse } from './structures/safeHouse';
import { ECONOMY, HOUSE_PERKS } from '../zombies/config';
import { buildSniperArena, SNIPER_ARENA, sniperStart } from './structures/sniperArena';
import { buildRifleArena } from './structures/rifleArena';
import { buildCountryside } from './countryside';
import { RIFLE_ARENA } from './structures/rifleArena';
import { buildTerrain, terrainHeight } from './terrain';
import { buildTrees } from './trees';
import { Grass } from './grass';
import { TOP_DOWN, bakeTopDown } from './topDown';

export interface SpawnPoint {
  name: string;
  x: number;
  y: number;
  z: number;
  headingDeg: number;
}

export interface GameMap {
  /** Launch pads, in the order of layout.ts SPAWNS. */
  spawns: SpawnPoint[];
  race: Race;
  /** Day or night: sky, moon, fog and the street lamps. */
  setNight(on: boolean): void;
  /** Zombie mode: a darker green sky. */
  setInfected(on: boolean): void;
  /** Sun shadows on or off, and their resolution (Graphics quality). */
  setShadows(on: boolean, mapSize: number): void;
  /** The street lamps a car can knock down. */
  lampPosts: LampPosts;
  /** Bins that can be knocked flying (see bins.ts). */
  bins: LiveBins;
  /** The petrol pumps, which can blow up (see pumps.ts). */
  pumps: LivePumps;
  /** The parade's shop windows, which break. */
  shopGlass: ShopGlass;
  /** The bank's takings and the drill (see src/heist/). */
  bank: BankProps;
  /** What the bank's light goes on (see bankSkin.ts). */
  bankSkins: Skinned[];
  /** Leaves out what can't be seen from inside it, and what can't be seen of it. */
  bankView: BankView;
  /** Doors, gates and the garage at Banjo's. */
  doors: Doors;
  /** The dive tower's rings over the forest. */
  diveRings: DiveRings;
  /** Leaves out what's behind solid buildings (see behind.ts): update it with the camera just before drawing. */
  behind: Behind;
  /** The big parts of the picture (for the performance test). */
  pieces: Record<'sky' | 'grass' | 'buildings' | 'land' | 'roads', Object3D>;
  /** A daytime picture of the whole map from straight above, north up (see topDown.ts), for the mini map. */
  topDown(): HTMLCanvasElement;
  /** Per-frame updates: sky/shadows follow the camera and drone, gates pulse, smoke drifts. */
  update(time: number, dt: number, cameraPos: Vector3, dronePos: Vector3): void;
}

/** How near (m) a patch of map has to be for its small things to cast shadows. */
const SMALL_SHADOW = 25;

/** Builds the whole outdoor map into `scene` and `collision`. */
export function buildMap(scene: Scene, renderer: WebGLRenderer, collision: CollisionWorld): GameMap {
  const land = buildTerrain(renderer, collision);
  const roads = buildRoads(renderer, collision);
  scene.add(land, roads);

  // All static structures go through one builder, so they merge into a few big meshes (one per patch of map).
  const b = new StaticBuilder(collision, 7);
  const ground = (x: number, z: number) => terrainHeight(x, z);

  b.setFrame(WAREHOUSE.x, ground(WAREHOUSE.x, WAREHOUSE.z), WAREHOUSE.z);
  buildWarehouse(b);
  {
    // The supercar model's credit, framed on the inside of the warehouse's east wall.
    const f = makeCreditFrame();
    f.position.set(WAREHOUSE.x + 25.8, ground(WAREHOUSE.x, WAREHOUSE.z) + 1.9, WAREHOUSE.z - 9);
    f.rotation.y = -Math.PI / 2;
    scene.add(f);
  }

  SAFE_HOUSES.forEach((h, i) => {
    b.setFrame(h.x, ground(h.x, h.z), h.z, h.headingDeg);
    buildSafeHouse(b, ECONOMY.perks[HOUSE_PERKS[i]!].colour);
  });

  b.setFrame(BANDO.x, ground(BANDO.x, BANDO.z), BANDO.z);
  buildBando(b);

  b.setFrame(BANJOS_HOUSE.x, ground(BANJOS_HOUSE.x, BANJOS_HOUSE.z), BANJOS_HOUSE.z, BANJOS_HOUSE.headingDeg);
  const shopGlass = new ShopGlass(scene, collision);
  const doors = new Doors((o) => scene.add(o), collision);
  const banjo = buildBanjosHouse(b, (c, size, rot) => shopGlass.add(c, size, rot), doors, collision);
  scene.add(...banjo.decor, ...banjo.interiors);

  b.setFrame(OFF_LICENCE.x, ground(OFF_LICENCE.x, OFF_LICENCE.z), OFF_LICENCE.z, OFF_LICENCE.headingDeg);
  const offLicence = buildOffLicence(b);
  scene.add(...offLicence.decor);

  for (const t of TERRACES) {
    b.setFrame(t.x, ground(t.x, t.z), t.z, t.headingDeg);
    buildTerrace(b, t.houses, t.seed, t.style);
  }
  b.setFrame(PARADE.x, ground(PARADE.x, PARADE.z), PARADE.z, PARADE.headingDeg);
  // Interiors (shop, pubs) are only drawn when you're near enough to see in.
  const interiors: Mesh[] = [...banjo.interiors];
  const parade = buildParade(b, (c, size, rot) => shopGlass.add(c, size, rot));
  // (The shopfront signs are on the outside: always drawn.)
  interiors.push(...(parade.filter((o) => !o.userData.outside) as Mesh[]));
  scene.add(...parade);
  // The Coach and Horses, joined on to Family Shopper's end of the parade.
  b.pushFrame(PUB_AT, 0, 0);
  const pub = buildPub(b, (c, size, rot) => shopGlass.add(c, size, rot));
  interiors.push(...(pub.slice(-2) as Mesh[]));
  scene.add(...pub);
  b.popFrame();
  buildPubStreet(b);
  buildRoadSigns(b);
  buildBusStops(b);

  // Spoons, the art deco picture-house pub downtown.
  b.setFrame(SPOONS.x, ground(SPOONS.x, SPOONS.z), SPOONS.z, SPOONS.headingDeg);
  const spoons = buildSpoons(b);
  interiors.push(...(spoons.slice(0, 2) as Mesh[]));
  scene.add(...spoons);
  scene.add(...buildForumStreet(b)); // the buildings either side, the pavement, signs and lines out front
  // The police station, on the warehouse road.
  b.setFrame(POLICE_STATION.x, ground(POLICE_STATION.x, POLICE_STATION.z), POLICE_STATION.z, POLICE_STATION.headingDeg);
  const police = buildPoliceStation(b, (c, size, rot) => shopGlass.add(c, size, rot), doors);
  interiors.push(...(police.slice(0, 2) as Mesh[]));
  scene.add(...police);
  // The bank, downtown. (Its frame is shared with the lamps that glow outside at night.)
  const lit = b.twin(77);
  b.levelPlot = lit.levelPlot = true;
  b.setFrame(BANK.x, ground(BANK.x, BANK.z), BANK.z, BANK.headingDeg);
  const bank = buildBank(b, lit, (c, size, rot) => shopGlass.add(c, size, rot), doors);
  b.levelPlot = false;
  interiors.push(...bank.interiors);
  interiors.push(...bank.loose.flatMap((g) => g.children.filter((m) => !(m as Mesh).geometry.type.match(/Torus|Cylinder/)) as Mesh[]));
  scene.add(...bank.interiors, ...bank.loose, ...bank.rigs, ...bank.signs);
  const bankOut = [bank.outside.main, ...(bank.outside.fine ? [bank.outside.fine] : [])];
  scene.add(...bankOut);
  const INSIDE_VIEW = 110; // m past the edge of an interior beyond which it isn't drawn
  const interiorSpots: { mesh: Object3D; c: Vector3; r2: number }[] = interiors.map((m) => {
    m.geometry.computeBoundingSphere();
    const sph = m.geometry.boundingSphere!;
    m.updateWorldMatrix(true, false); // some are built in place, others moved there
    return { mesh: m, c: sph.center.clone().applyMatrix4(m.matrixWorld), r2: (sph.radius + ((m.userData.view as number | undefined) ?? INSIDE_VIEW)) ** 2 };
  });
  for (const cam of bank.props.cameras) interiorSpots.push({ mesh: cam.head, c: cam.head.position, r2: (cam.head.userData.view as number) ** 2 });

  // The places between the streets: the park, the petrol station and the cage pitch.
  b.levelPlot = lit.levelPlot = true;
  const places: Object3D[] = [];
  b.setFrame(PARK.x, ground(PARK.x + 24, PARK.z - 22), PARK.z);
  places.push(...buildPark(b, lit));
  b.setFrame(PETROL.x, ground(PETROL.x, PETROL.z), PETROL.z);
  places.push(...buildPetrolStation(b, lit, (x, y, z, sx, sy, sz) => shopGlass.add(b.toWorld(x, y, z), new Vector3(sx, sy, sz), b.rotation)));
  b.setFrame(PITCH.x, ground(PITCH.x, PITCH.z), PITCH.z);
  places.push(...buildCagePitch(b, lit));
  b.setFrame(GARAGES.x, ground(GARAGES.x, GARAGES.z), GARAGES.z);
  const lockUps = buildGarages(b, lit, doors);
  for (const m of lockUps) m.position.add(b.toWorld(0, 0, 0));
  places.push(...lockUps);
  b.levelPlot = false;
  const placeGlow = lit.build();
  placeGlow.material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  placeGlow.castShadow = placeGlow.receiveShadow = false;
  scene.add(...places, placeGlow);

  b.setFrame(COMBAT_ZONE.x, ground(COMBAT_ZONE.x, COMBAT_ZONE.z), COMBAT_ZONE.z, 0);
  scene.add(buildCombatZone(b));

  HOUSES.forEach((h, i) => {
    b.setFrame(h.x, ground(h.x, h.z), h.z, h.headingDeg);
    buildHouse(b, HOUSE_STYLES[i % HOUSE_STYLES.length] ?? HOUSE_STYLES[0]!);
  });

  buildBase(b, BASE.x, ground(BASE.x, BASE.z), BASE.z);
  buildCheckpoint(b, CHECKPOINT.x, ground(CHECKPOINT.x, CHECKPOINT.z), CHECKPOINT.z, CHECKPOINT.headingDeg);

  buildDowntown(b);
  const glass = b.sibling(41);
  // The street lamps stand on their own (a car can knock them down, see lampPosts.ts), not in the merged scenery.
  const spots = [...streetLights(), ...[...PARK_LAMPS, ...GARAGE_LAMPS].map(([x, z, headingDeg]) => ({ x, z, headingDeg }))].map((l) => ({ ...l, y: ground(l.x, l.z) }));
  const heads: Vector3[] = spots.map((l) => {
    b.setFrame(l.x, l.y, l.z, l.headingDeg);
    return b.toWorld(...LAMP_HEAD);
  });
  // Lights round Banjo's house share the street lamps' glow, pools and real lights.
  b.setFrame(BANJOS_HOUSE.x, ground(BANJOS_HOUSE.x, BANJOS_HOUSE.z), BANJOS_HOUSE.z, BANJOS_HOUSE.headingDeg);
  glass.setFrame(BANJOS_HOUSE.x, ground(BANJOS_HOUSE.x, BANJOS_HOUSE.z), BANJOS_HOUSE.z, BANJOS_HOUSE.headingDeg);
  const floors: (number | undefined)[] = heads.map(() => undefined);
  const pools: (number | undefined)[] = heads.map(() => undefined);
  for (const l of banjoLights(b, glass)) {
    heads.push(l.head);
    floors.push(l.floor);
    pools.push(l.pool);
  }
  b.setFrame(POLICE_STATION.x, ground(POLICE_STATION.x, POLICE_STATION.z), POLICE_STATION.z, POLICE_STATION.headingDeg);
  // (The second and third light the yard: they go out with their poles.)
  SIGN_SPOTS.filter((p) => p.kind === 'yardLamp').forEach((p, k) => (p.light = heads.length + 1 + k));
  for (const l of stationLights(b)) {
    heads.push(l.head);
    floors.push(l.floor);
    pools.push(l.pool);
  }
  for (const [p, list, pool] of [[PETROL, PETROL_LIGHTS, 9]] as const) {
    for (const [x, y, z] of list) {
      const g = ground(p.x, p.z);
      heads.push(new Vector3(p.x + x, g + y, p.z + z));
      floors.push(g + 0.09);
      pools.push(pool);
    }
  }
  for (const [x, y, z, pool] of BANK_LIGHTS) {
    const g = ground(BANK.x, BANK.z);
    heads.push(new Vector3(BANK.x + x, g + y, BANK.z + z));
    floors.push(g + 0.19 + (z > 0 && z < 13.5 ? 0.75 : 0));
    pools.push(pool);
  }
  // And the floodlight masts round the military base, which go over like the street lamps.
  const postSpots: { x: number; y: number; z: number; headingDeg: number; kind?: string; light?: number }[] = [...spots];
  for (const l of baseLights(BASE.x, ground(BASE.x, BASE.z), BASE.z)) {
    postSpots.push({ x: l.x, y: l.y, z: l.z, headingDeg: 0, kind: 'flood', light: heads.length });
    heads.push(new Vector3(l.x + FLOOD_HEAD[0], l.y + FLOOD_HEAD[1], l.z + FLOOD_HEAD[2]));
    floors.push(l.floor);
    pools.push(l.pool);
  }
  for (const [x, z] of PITCH_FLOODS) {
    const at = { x: PITCH.x + x, y: ground(PITCH.x + x, PITCH.z + z), z: PITCH.z + z };
    postSpots.push({ ...at, headingDeg: 0, kind: 'flood', light: heads.length });
    heads.push(new Vector3(at.x + FLOOD_HEAD[0], at.y + FLOOD_HEAD[1], at.z + FLOOD_HEAD[2]));
    floors.push(at.y + 0.08);
    pools.push(13);
  }
  const lamps = new StreetLighting(heads, glass.build(), floors, pools);
  scene.add(lamps.group);
  // Road signs and crossing lights come down the same way.
  postSpots.push(...SIGN_SPOTS.splice(0));
  const posts = new LampPosts(postSpots, collision, lamps.glassMaterial, signKinds());
  const bins = new LiveBins(BIN_SPOTS.splice(0), collision);
  scene.add(bins.group);
  const pumps = new LivePumps(PUMP_SPOTS.splice(0), pumpModels(), collision);
  scene.add(pumps.group);
  posts.onOut = (i, out) => lamps.setOut(i, out);
  scene.add(posts.group);

  scene.add(...buildTunnel(b, collision));
  scene.add(buildCountryside(b)); // yards, drives, hedges and field walls

  const cables = buildPowerLines(b, collision);
  scene.add(cables);

  // A launch pad at every spawn point (on the ground, a roof or the helipad).
  const spawns: SpawnPoint[] = SPAWNS.map((sp) => {
    const top = ground(sp.x, sp.z) + sp.raised;
    b.setFrame(sp.x, top, sp.z, sp.headingDeg);
    b.box(0, 0.03, 0, 1, 0.06, 1, 0x2b2f36);
    // Rest on the pad: pad top (0.06) + half the tallest drone's collision box + a little air.
    const y = top + 0.06 + MAX_HALF_HEIGHT + 0.01;
    return { name: sp.name, x: sp.x, y, z: sp.z, headingDeg: sp.headingDeg };
  });

  // The sniper platform, out in the south-east corner, with a pad at P1's end.
  const sniperExtras = buildSniperArena(b);
  scene.add(...sniperExtras);
  const arena = sniperStart(0);
  spawns.push({ name: 'Sniper platform', x: arena.x, y: arena.y + MAX_HALF_HEIGHT + 0.05, z: arena.z, headingDeg: arena.headingDeg });
  // (The arena's own walls aren't always there: nothing hides behind them.)
  const solids = b.solids.slice();
  const rifleExtras = buildRifleArena(b);
  scene.add(rifleExtras);
  // (After the sniper platform, so saved launch-pad choices keep pointing at the same pads.)
  const diveRings = new DiveRings(collision);
  scene.add(diveRings.group);
  spawns.push({ name: 'Dive tower', x: diveRings.pad.x, y: diveRings.pad.y + MAX_HALF_HEIGHT + 0.05, z: diveRings.pad.z, headingDeg: 270 });

  // 90 m squares: few enough to draw quickly, small enough that the sun's shadow pass (which only reaches
  // 70 m round you) redraws little beyond what can actually cast a shadow you see.
  const chunks = b.buildChunks(90);
  const cityLights = buildCityLights();
  scene.add(cityLights.group);
  scene.add(chunks);
  // The two arenas hang high over the corners of the map: only there once you're near them, not slabs in the sky.
  const inArena = (at: { x: number; z: number }, hx: number, hz: number) => (o: Object3D) => {
    const g = (o as Mesh).geometry;
    if (!g) return false;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const c = g.boundingSphere!.center;
    return Math.abs(c.x - at.x) < hx && Math.abs(c.z - at.z) < hz;
  };
  const arenas = [
    { at: RIFLE_ARENA, near: 170, meshes: [...chunks.children.filter(inArena(RIFLE_ARENA, 60, 45)), rifleExtras] },
    { at: SNIPER_ARENA, near: 260, meshes: [...chunks.children.filter(inArena(SNIPER_ARENA, 100, 50)), ...sniperExtras] },
  ];
  // Fine trim per square, with the centre and reach of each, for hiding it when far off.
  const lod = (list: Mesh[], range: number, small = false) => list.map((mesh) => {
    const s = mesh.geometry.boundingSphere!;
    return { mesh, c: s.center.clone(), r: s.radius, small, reach2: (range + s.radius) ** 2 };
  });
  const fine = [...lod(chunks.userData.fine as Mesh[], FINE_RANGE), ...lod(chunks.userData.small as Mesh[], SMALL_RANGE, true), ...lod(chunks.userData.close as Mesh[], CLOSE_RANGE), ...lod(bankOut.slice(1), FINE_RANGE)];
  const fineMeshes = new Set<Object3D>(fine.map((f) => f.mesh));
  const trees = buildTrees(collision);
  scene.add(trees);
  const behind = new Behind(solids, ground);
  for (const o of [land, roads, chunks, trees, ...bankOut]) behind.addStill(o);

  // Placed once, for good: hundreds of pieces that never move again.
  for (const o of [land, roads, chunks, trees]) {
    o.updateMatrixWorld(true);
    o.updateMatrixWorld = () => {};
  }

  // Pints, plaques, posters, screens: each a draw of its own, and invisible specks from across town.
  // (So is every other sign on the map, and every pane of shop window.)
  const signs = scene.children.filter((o) => o instanceof Mesh && o.geometry instanceof PlaneGeometry && !sniperExtras.includes(o));
  const small = new SmallThings(new Set([...pub, ...spoons, ...parade, ...banjo.decor, ...offLicence.decor, ...signs]), shopGlass.meshes);

  const { gates, group } = buildGates(GATES, collision);
  scene.add(group);
  const race = new Race(gates);
  const sky = new Sky(scene);

  const bankView = new BankView(scene, doors, [
    ...bank.interiors.map((o, i) => ({ o, rooms: BANK_INTERIOR_ROOMS[i] })),
    ...[...bank.loose, ...bank.rigs, ...bank.signs].filter((o) => o !== bank.props.drop && o !== bank.props.card && !o.userData.outside).map((o) => ({ o })),
  ], bankOut, [bank.props.drop, bank.props.card], () => bank.props.shutters.shut);

  // Blades of grass round the camera (built lazily, once everything that stands on the ground is in).
  const grass = new Grass(scene, collision);
  return {
    spawns,
    race,
    lampPosts: posts,
    bins,
    pumps,
    shopGlass,
    bank: bank.props,
    bankSkins: bank.skins,
    bankView,
    doors,
    diveRings,
    setShadows: (on, mapSize) => sky.setShadows(on, mapSize),
    setInfected: (on) => sky.setInfected(on),
    setNight(on) {
      sky.setNight(on);
      lamps.setNight(on);
      setSpoonsNight(on);
      setBanjoNight(on);
      cityLights.setNight(on);
      for (const o of places) (o.userData.night as ((on: boolean) => void) | undefined)?.(on);
      (placeGlow.material as MeshBasicMaterial).color.setScalar(on ? 1.15 : 0.7);
    },
    behind,
    pieces: { sky: sky.dome, grass: grass.group, buildings: chunks, land, roads },
    topDown: () =>
      bakeTopDown(renderer, scene, () => {
        behind.clear();
        sky.setNight(false);
        lamps.setNight(false);
        return sky.wholeMap(TOP_DOWN.half);
      }),
    update(time, dt, cameraPos, dronePos) {
      waterTime.value = time;
      grass.update(time, cameraPos);
      sky.update(cameraPos, dronePos);
      // (A little less when there's a window in view, or the street would light up too.)
      sky.indoors(bankView.seen.size ? bank.props.light.emissive.r * (bankView.sealed ? 1 : 0.7) : 0, dt);
      lamps.update(cameraPos);
      posts.update(dt, cameraPos);
      bins.update(dt, cameraPos);
      pumps.update(dt, cameraPos);
      shopGlass.update(dt);
      for (const it of interiorSpots) it.mesh.visible = it.c.distanceToSquared(cameraPos) < it.r2;
      race.updateLooks(time);
      cityLights.update(time);
      banjo.update(time, dt, cameraPos);
      offLicence.update(dt, cameraPos);
      small.update(cameraPos);
      pubTv.update(dt, cameraPos);
      for (const f of fine) {
        const d2 = f.c.distanceToSquared(cameraPos);
        f.mesh.visible = d2 < f.reach2;
        // Benches, bins and porches only throw a shadow you could make out from nearby.
        if (f.small) f.mesh.castShadow = d2 < (f.r + SMALL_SHADOW) ** 2;
      }
      for (const a of arenas) {
        const near = Math.hypot(cameraPos.x - a.at.x, cameraPos.z - a.at.z) < a.near;
        for (const m of a.meshes) if (!near) m.visible = false;
        else if (!fineMeshes.has(m)) m.visible = true;
      }
    },
  };
}
