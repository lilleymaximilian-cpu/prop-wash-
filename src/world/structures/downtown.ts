import type { StaticBuilder } from '../builder';
import { OFFICE_TOWER } from '../layout';
import { terrainHeight } from '../terrain';

/*
 * Downtown: high-rises inside and around the town ring road (layout.ts
 * DOWNTOWN). Every building is drawn at its own frame on the ground, with a
 * plinth that runs a few metres down so it sits cleanly on any slope.
 *
 * Facades are stacks of floor bands (a pale spandrel strip, then a darker
 * glass strip set back slightly), which reads as rows of windows at speed
 * and merges into the one static mesh. Each tower has a single box collider
 * for its body; balconies, fins, cranes and scaffolding collide on their own.
 */

const FLOOR = 3.6;
const CONCRETE = 0x9e9b94;
const DARK_CONCRETE = 0x6f6c66;
const STEEL = 0x50555b;
const CRANE_YELLOW = 0xd9a520;

interface Facade {
  w: number;
  d: number;
  floors: number;
  spandrel: number;
  glass: number;
  /** Lobby height (m): the ground floor is taller and glazed. */
  lobby?: number;
}

/** A glass-banded block from the ground up, with its body collider. Returns the roof height. */
function bandedBlock(b: StaticBuilder, f: Facade, y0 = 0): number {
  const { w, d } = f;
  const lobby = f.lobby ?? FLOOR;
  b.box(0, y0 - 1.5, 0, w + 0.4, 3, d + 0.4, DARK_CONCRETE, { collide: false }); // plinth
  b.box(0, y0 + lobby / 2, 0, w - 1.2, lobby, d - 1.2, 0x2c3a40, { collide: false }); // recessed lobby glass
  for (const x of [-w / 2 + 0.4, w / 2 - 0.4]) for (const z of [-d / 2 + 0.4, d / 2 - 0.4]) b.box(x, y0 + lobby / 2, z, 0.8, lobby, 0.8, f.spandrel, { collide: false });
  let y = y0 + lobby;
  for (let i = 0; i < f.floors; i++) {
    b.box(0, y + 0.45, 0, w, 0.9, d, f.spandrel, { collide: false, jitter: 0.04 });
    b.box(0, y + 0.9 + (FLOOR - 0.9) / 2, 0, w - 0.3, FLOOR - 0.9, d - 0.3, f.glass, { collide: false, jitter: 0.06 });
    y += FLOOR;
  }
  b.box(0, y + 0.3, 0, w, 0.6, d, f.spandrel, { collide: false }); // roof slab edge
  b.collider(0, (y0 + y + 0.6) / 2, 0, w, y + 0.6 - y0, d);
  return y + 0.6;
}

/** A low parapet round a roof at height `top`. */
function parapet(b: StaticBuilder, w: number, d: number, top: number, colour: number): void {
  for (const s of [-1, 1]) {
    b.box(0, top + 0.5, (s * (d - 0.3)) / 2, w, 1, 0.3, colour);
    b.box((s * (w - 0.3)) / 2, top + 0.5, 0, 0.3, 1, d - 0.6, colour);
  }
}

/**
 * The office tower: a glass box with vertical fins, a parapet, a plant room in
 * one corner, a radio mast, and a helipad in the middle of the roof (the
 * "Tower roof" spawn point). Its roof slab tops out at exactly OFFICE_TOWER.height.
 */
function officeTower(b: StaticBuilder): void {
  const w = OFFICE_TOWER.width;
  const floors = Math.floor((OFFICE_TOWER.height - 7.2 - 0.6) / FLOOR);
  const top = bandedBlock(b, { w, d: w, floors, spandrel: 0xb9bcc0, glass: 0x34505e, lobby: 7.2 });
  // Top up to the exact roof height with a solid crown band.
  const crown = OFFICE_TOWER.height - top;
  if (crown > 0) b.box(0, top + crown / 2, 0, w, crown, w, 0xb9bcc0, { collide: false });
  b.collider(0, top + crown / 2, 0, w, Math.max(0.05, crown), w);
  const roof = OFFICE_TOWER.height;
  // Vertical fins up each face.
  for (let i = -3; i <= 3; i++) {
    const p = (i * w) / 7;
    for (const s of [-1, 1]) {
      b.box(p, roof / 2 + 3.6, (s * (w + 0.5)) / 2, 0.35, roof - 7.2, 0.5, 0xc8cacd, { collide: false });
      b.box((s * (w + 0.5)) / 2, roof / 2 + 3.6, p, 0.5, roof - 7.2, 0.35, 0xc8cacd, { collide: false });
    }
  }
  parapet(b, w, w, roof, 0xb9bcc0);
  // Plant room and mast in the north-east corner, clear of the helipad.
  b.box(7.5, roof + 2, -7.5, 6, 4, 6, 0x8a8d90);
  b.cylinder(7.5, roof + 4, -7.5, 0.25, 18, STEEL);
  for (const y of [8, 12, 16]) b.box(7.5, roof + 4 + y, -7.5, 1.6, 0.1, 0.1, STEEL, { collide: false });
  b.box(7.5, roof + 22.2, -7.5, 0.4, 0.4, 0.4, 0xff3030, { collide: false }); // aircraft warning light
  // Helipad: a dark disc of square slabs with a white H and edge markings.
  b.box(0, roof + 0.06, 0, 13, 0.12, 13, 0x3a3d42, { collide: false });
  b.box(-1.8, roof + 0.13, 0, 0.6, 0.02, 5, 0xf2f2f2, { collide: false });
  b.box(1.8, roof + 0.13, 0, 0.6, 0.02, 5, 0xf2f2f2, { collide: false });
  b.box(0, roof + 0.13, 0, 3.6, 0.02, 0.6, 0xf2f2f2, { collide: false });
  for (const s of [-1, 1]) {
    b.box(0, roof + 0.13, s * 6.2, 12.4, 0.02, 0.3, 0xf2d23a, { collide: false });
    b.box(s * 6.2, roof + 0.13, 0, 0.3, 0.02, 12.4, 0xf2d23a, { collide: false });
  }
}

/** Apartment slab: banded floors with balconies on both long faces every floor, water tanks on the roof. */
function apartments(b: StaticBuilder): void {
  const w = 32;
  const d = 16;
  const top = bandedBlock(b, { w, d, floors: 17, spandrel: 0xcbbfa8, glass: 0x3b4a52 });
  for (let i = 0; i < 17; i++) {
    const y = FLOOR + i * FLOOR;
    for (const s of [-1, 1]) {
      for (const x of [-11, -3.7, 3.7, 11]) {
        b.box(x, y + 0.1, s * (d / 2 + 0.75), 5.2, 0.2, 1.5, 0xb3a790); // balcony floor
        b.box(x, y + 0.65, s * (d / 2 + 1.45), 5.2, 0.9, 0.1, 0x8f8574, { collide: false }); // railing
      }
    }
  }
  parapet(b, w, d, top, 0xcbbfa8);
  for (const x of [-9, 9]) {
    b.cylinder(x, top, 2, 1.6, 3, 0x7a6f62);
    b.box(x, top + 3.1, 2, 3.4, 0.2, 3.4, 0x5a5048, { collide: false });
  }
  for (const x of [-4, 0, 4]) b.cylinder(x, top, -5, 0.05, 4, STEEL, { collide: false }); // aerials
}

/** A slim tower with two setbacks and a spire. */
function slimTower(b: StaticBuilder): void {
  const glass = 0x4a4136;
  const spandrel = 0x8c7f6c;
  const t1 = bandedBlock(b, { w: 16, d: 16, floors: 16, spandrel, glass, lobby: 7.2 });
  parapet(b, 16, 16, t1, spandrel);
  const t2 = bandedBlock(b, { w: 12, d: 12, floors: 4, spandrel, glass }, t1);
  parapet(b, 12, 12, t2, spandrel);
  const t3 = bandedBlock(b, { w: 8, d: 8, floors: 3, spandrel, glass }, t2);
  b.box(0, t3 + 0.5, 0, 8.4, 1, 8.4, spandrel);
  b.cylinder(0, t3 + 1, 0, 0.35, 16, 0xb0b4b8);
  b.box(0, t3 + 17.2, 0, 0.4, 0.4, 0.4, 0xff3030, { collide: false });
}

/**
 * A tower going up: floor slabs on a grid of columns with a stair void in
 * each slab, the top three floors still bare columns, scaffolding up the
 * south face, and a tower crane beside it. Open floors to fly through.
 */
function construction(b: StaticBuilder): void {
  const w = 22;
  const floors = 16;
  const grid = [-9.5, -3.2, 3.2, 9.5];
  const slabTop = (i: number) => i * FLOOR + 0.25;
  b.box(0, -1.5, 0, w + 0.4, 3, w + 0.4, DARK_CONCRETE, { collide: false });
  for (let i = 0; i <= floors; i++) {
    // Stair/lift void near the core; leave the last slab half-poured.
    const half = i === floors;
    b.slab(-w / 2, w / 2, half ? 0 : -w / 2, w / 2, slabTop(i), 0.3, i % 2 ? CONCRETE : 0xa6a39b, [{ a0: -2, a1: 2, b0: -1.5, b1: 2.5 }], { jitter: 0.05 });
  }
  const builtTop = slabTop(floors);
  for (const x of grid) {
    for (const z of grid) {
      b.box(x, builtTop / 2, z, 0.6, builtTop, 0.6, 0x8e8b84);
      // Bare columns above, some taller than others, rebar sticking out.
      const extra = FLOOR * (1 + ((x * 7 + z * 3) % 3 === 0 ? 2 : 1));
      if (Math.abs(x) > 5 || Math.abs(z) > 5) {
        b.box(x, builtTop + extra / 2, z, 0.6, extra, 0.6, 0x8e8b84);
        b.box(x, builtTop + extra + 0.5, z, 0.08, 1, 0.08, 0x6b3a22, { collide: false });
      }
    }
  }
  // Safety rails on the built floors' edges, every other floor.
  for (let i = 1; i <= floors; i += 2) {
    for (const s of [-1, 1]) b.box(0, slabTop(i) + 1, s * (w / 2 - 0.1), w, 0.08, 0.08, 0xd8d020, { collide: false });
  }
  // Scaffolding on the south face (+z): standards collide, ledgers and boards don't.
  for (let x = -10; x <= 10; x += 2.5) b.box(x, (builtTop + 2) / 2, w / 2 + 1.4, 0.1, builtTop + 2, 0.1, STEEL);
  for (let i = 0; i <= floors; i++) {
    b.box(0, slabTop(i) + 0.05, w / 2 + 1.1, w, 0.06, 0.9, 0x8a6a3a, { collide: false });
    b.box(0, slabTop(i) + 1, w / 2 + 1.9, w, 0.06, 0.06, STEEL, { collide: false });
  }
  crane(b, 17, 3, builtTop);
}

/** A tower crane at local (x, z): lattice mast, cab, a long jib over the street, counterweights, and a load hanging off the hook. */
function crane(b: StaticBuilder, x: number, z: number, buildingTop: number): void {
  const mastH = buildingTop + 22;
  b.box(x, -1, z, 4, 2, 4, DARK_CONCRETE); // base
  b.box(x, mastH / 2, z, 2, mastH, 2, CRANE_YELLOW, { collide: false });
  b.collider(x, mastH / 2, z, 2, mastH, 2);
  // Lattice look: dark cross-bracing bands up the mast.
  for (let y = 2; y < mastH; y += 3) {
    for (const s of [-1, 1]) {
      b.box(x, y, z + s * 1.02, 2.05, 0.12, 0.05, 0x3a3a30, { collide: false, rollDeg: 35 });
      b.box(x + s * 1.02, y, z, 0.05, 0.12, 2.05, 0x3a3a30, { collide: false, pitchDeg: 35 });
    }
  }
  const jibY = mastH + 1.5;
  b.box(x, mastH + 0.75, z, 3, 1.5, 3, CRANE_YELLOW); // slewing unit
  b.box(x + 1.8, mastH + 0.9, z - 1.8, 2.2, 2.2, 2.2, 0xd8d8d0); // cab
  b.box(x + 1.8, mastH + 1.1, z - 2.95, 1.9, 1.2, 0.05, 0x2c3a40, { collide: false });
  b.box(x + 24, jibY, z, 46, 1.2, 1.2, CRANE_YELLOW); // jib, out over the street
  b.box(x - 9, jibY, z, 16, 1.2, 1.6, CRANE_YELLOW); // counter-jib
  b.box(x - 14, jibY - 1.5, z, 4, 2.4, 2.4, 0x77756f); // counterweights
  b.box(x, jibY + 5, z, 1, 10, 1, CRANE_YELLOW); // apex
  b.box(x + 12, jibY + 2.7, z, 24, 0.08, 0.08, 0x222222, { collide: false, rollDeg: -22 }); // tie bars
  b.box(x - 5, jibY + 2.7, z, 11, 0.08, 0.08, 0x222222, { collide: false, rollDeg: 40 });
  // Trolley, cable, hook block and a pallet of blocks hanging over the street.
  const hx = x + 32;
  const cable = 26;
  b.box(hx, jibY - 0.8, z, 1.4, 0.5, 1.4, 0x404040);
  b.box(hx, jibY - 1 - cable / 2, z, 0.06, cable, 0.06, 0x111111);
  b.box(hx, jibY - 1.6 - cable, z, 0.7, 1, 0.5, 0xd84020);
  b.box(hx, jibY - 3.6 - cable, z, 2.2, 1.6, 1.4, 0x9a968e, { jitter: 0.1 });
  b.box(x + 24, jibY + 0.7, z, 46, 0.12, 0.12, 0xff3030, { collide: false });
}

/** Shops with flats above along the avenues: brick or render, shopfront glass and a coloured awning. */
function shopRow(b: StaticBuilder, w: number, d: number, storeys: number, wall: number, awning: number): void {
  const h = storeys * 3.4;
  b.box(0, -1.5, 0, w + 0.4, 3, d + 0.4, DARK_CONCRETE, { collide: false });
  b.box(0, h / 2, 0, w, h, d, wall, { jitter: 0.06 });
  // Shopfronts on the front (−z) face and windows above.
  b.box(0, 1.6, -d / 2 - 0.02, w - 1, 2.6, 0.05, 0x2c3a40, { collide: false });
  b.box(0, 3.05, -d / 2 - 0.9, w - 0.6, 0.12, 1.8, awning, { collide: false, pitchDeg: -12 });
  for (let s = 1; s < storeys; s++) {
    for (let x = -w / 2 + 2; x <= w / 2 - 2; x += 3) b.box(x, s * 3.4 + 1.7, -d / 2 - 0.02, 1.4, 1.6, 0.05, 0x3a4850, { collide: false });
  }
  // Windows on the back and both ends too, so no side is a blank wall.
  for (let s = 0; s < storeys; s++) {
    const y = s * 3.4 + 1.9;
    for (let x = -w / 2 + 2; x <= w / 2 - 2; x += 3) b.box(x, y, d / 2 + 0.02, 1.4, 1.5, 0.05, 0x3a4850, { collide: false });
    for (const e of [-1, 1]) for (let z = -d / 2 + 2; z <= d / 2 - 2; z += 3) b.box(e * (w / 2 + 0.02), y, z, 0.05, 1.5, 1.4, 0x3a4850, { collide: false });
  }
  // A back door and a downpipe.
  b.box(w / 3, 1.1, d / 2 + 0.03, 1.1, 2.2, 0.06, 0x4a3a2c, { collide: false });
  b.box(-w / 2 + 0.5, h / 2, d / 2 + 0.1, 0.14, h, 0.14, 0x3a3d40, { collide: false });
  b.box(0, h + 0.4, 0, w + 0.3, 0.8, d + 0.3, wall, { jitter: 0.04 }); // parapet cap
  b.box(w / 4, h + 1.6, d / 6, 3, 1.6, 2, 0x7d7f80); // rooftop plant
}

/**
 * Multi-storey car park: open decks on columns with ramps between them and
 * low walls round the edges, so you can fly in one side and out the other.
 */
function carPark(b: StaticBuilder): void {
  const w = 30;
  const d = 18;
  const deck = 3.2;
  const decks = 5;
  b.box(0, -1.5, 0, w + 0.4, 3, d + 0.4, DARK_CONCRETE, { collide: false });
  b.box(0, 0.08, 0, w, 0.16, d, 0x8c8981, { collide: false }); // ground-level deck
  for (let i = 1; i <= decks; i++) {
    const y = i * deck;
    // A ramp void at the east end of every deck below the roof.
    b.slab(-w / 2, w / 2, -d / 2, d / 2, y, 0.35, 0x9a978f, i < decks ? [{ a0: 8, a1: w / 2, b0: -1, b1: 5 }] : [], { jitter: 0.04 });
    for (const s of [-1, 1]) b.box(0, y + 0.55, s * (d / 2 - 0.1), w, 1.1, 0.2, 0xb4b1a9); // edge walls
    b.box(-w / 2 + 0.1, y + 0.55, 0, 0.2, 1.1, d, 0xb4b1a9);
  }
  for (let i = 0; i < decks; i++) {
    // Ramp up through the void.
    b.box(11.5, i * deck + deck / 2, 2, 7.6, 0.3, 5.6, 0x8c8981, { rollDeg: (Math.atan2(deck, 7) * 180) / Math.PI });
  }
  for (const x of [-14, -7, 0, 7, 14]) for (const z of [-8.5, 0, 8.5]) b.box(x, (decks * deck) / 2, z, 0.5, decks * deck, 0.5, 0x8e8b84);
  // Bay lines on the roof deck and a stair tower.
  for (let x = -13; x <= 5; x += 2.6) for (const z of [-5, 5]) b.box(x, decks * deck + 0.01, z, 0.1, 0.02, 4.6, 0xeeeeee, { collide: false });
  b.box(-12.5, decks * deck + 1.6, -6.5, 4, 3.2, 4, 0x77746d);
}

/** A paved plaza (world-aligned rectangle) just above the ground, with planters and benches dotted about. */
function plaza(b: StaticBuilder, x0: number, x1: number, z0: number, z1: number, seed: number): void {
  const y = terrainHeight((x0 + x1) / 2, (z0 + z1) / 2) + 0.12;
  b.setFrame(0, 0, 0);
  b.box((x0 + x1) / 2, y - 0.1, (z0 + z1) / 2, x1 - x0, 0.2, z1 - z0, 0x8f8c85, { collide: false, jitter: 0.03 });
  let r = seed;
  const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 6; i++) {
    const x = x0 + 4 + rand() * (x1 - x0 - 8);
    const z = z0 + 4 + rand() * (z1 - z0 - 8);
    if (i % 2) b.box(x, y + 0.25, z, 2.4, 0.5, 0.6, 0x6b4f3a); // bench
    else {
      b.box(x, y + 0.4, z, 2.2, 0.8, 2.2, 0x7d7a73); // planter
      b.box(x, y + 0.85, z, 1.9, 0.1, 1.9, 0x3f6b2a, { collide: false });
      b.box(x, y + 1.6, z, 1.2, 1.4, 1.2, 0x4e7a34, { collide: false, jitter: 0.2 });
    }
  }
}

/** All of downtown. Positions are world (x, z); `heading` turns a building's front (−z) to face its street. */
export function buildDowntown(b: StaticBuilder): void {
  // Paved plazas filling the two blocks inside the ring (inside the pavements).
  plaza(b, -103.4, -51.8, -258.4, -201.8, 7);
  plaza(b, -38.4, 13.4, -258.4, -201.8, 13);
  const put = (x: number, z: number, heading: number, fn: (b: StaticBuilder) => void) => {
    b.setFrame(x, terrainHeight(x, z), z, heading);
    fn(b);
  };
  put(OFFICE_TOWER.x, OFFICE_TOWER.z, 0, officeTower);
  put(-20, -240, 0, construction);
  put(-45, -300, 180, apartments);
  put(-138, -226, 90, slimTower);
  // Low-rise shops facing the avenues.
  put(-62, -212, 180, (bb) => shopRow(bb, 16, 12, 3, 0x8c4a32, 0x2f6b4a));
  put(-100, -178, 0, (bb) => shopRow(bb, 22, 12, 4, 0xb8a88a, 0x9c2f2f));
  put(-10, -178, 0, (bb) => shopRow(bb, 26, 12, 3, 0x7a6a5a, 0x3d5a80));
  put(-80, -282, 180, (bb) => shopRow(bb, 24, 12, 5, 0x9a8f80, 0xc98b2b));
  put(48, -285, 180, (bb) => shopRow(bb, 20, 16, 6, 0xa49a8a, 0x6b4f8a));
  put(-15, -210, 180, (bb) => shopRow(bb, 18, 10, 2, 0xc2b8a3, 0x9c2f2f));
  put(62, -208, 270, carPark);
  // Beside the west road (not on it), its shopfront facing the road.
  put(-143.5, -172, 317, (bb) => shopRow(bb, 20, 14, 5, 0x8a7a6a, 0x2f6b4a));
  put(15, -298, 180, (bb) => shopRow(bb, 22, 14, 7, 0xb5ab98, 0x3d5a80));
}
