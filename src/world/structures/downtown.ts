import type { StaticBuilder } from '../builder';
import { BANK, OFFICE_TOWER } from '../layout';
import { onTarmac } from '../roads';
import { terrainHeight } from '../terrain';
import { addBin } from '../bins';
import { beacon, chance, pane, type Room } from '../cityLights';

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
  /** What's behind the glass at night, and how wide its windows are (m). */
  room: Room;
  bay: number;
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
    // Offices light up a stretch of floor at a time; flats, a window here and there.
    const at = b.toWorld(0, y, 0);
    const busy = f.room === 'office' ? 0.05 + 0.85 * chance(at.x, y, at.z) ** 2 : 0.38;
    for (const [span, off, turn] of [[w - 0.3, (d - 0.3) / 2, 0], [d - 0.3, (w - 0.3) / 2, 1]] as const) {
      const n = Math.max(1, Math.round(span / f.bay));
      for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
        const p = ((k + 0.5) / n - 0.5) * span;
        const out = (off + 0.03) * s;
        pane(b, turn ? out : p, y + 0.9 + (FLOOR - 0.9) / 2, turn ? p : out, turn ? s : 0, turn ? 0 : s, span / n - 0.4, FLOOR - 1.05, f.room, busy);
      }
    }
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
  const top = bandedBlock(b, { w, d: w, floors, spandrel: 0xb9bcc0, glass: 0x34505e, lobby: 7.2, room: 'office', bay: 3.43 });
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
  beacon(b, 7.5, roof + 22.5, -7.5);
  for (const [x, z] of [[-1, -1], [-1, 1], [1, 1]] as const) beacon(b, (x * w) / 2, roof + 1.2, (z * w) / 2);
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
  const top = bandedBlock(b, { w, d, floors: 17, spandrel: 0xcbbfa8, glass: 0x3b4a52, room: 'home', bay: 3.2 });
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
  const t1 = bandedBlock(b, { w: 16, d: 16, floors: 16, spandrel, glass, lobby: 7.2, room: 'office', bay: 3.2 });
  parapet(b, 16, 16, t1, spandrel);
  const t2 = bandedBlock(b, { w: 12, d: 12, floors: 4, spandrel, glass, room: 'office', bay: 3 }, t1);
  parapet(b, 12, 12, t2, spandrel);
  const t3 = bandedBlock(b, { w: 8, d: 8, floors: 3, spandrel, glass, room: 'office', bay: 2.6 }, t2);
  b.box(0, t3 + 0.5, 0, 8.4, 1, 8.4, spandrel);
  b.cylinder(0, t3 + 1, 0, 0.35, 16, 0xb0b4b8);
  b.box(0, t3 + 17.2, 0, 0.4, 0.4, 0.4, 0xff3030, { collide: false });
  beacon(b, 0, t3 + 17.5, 0);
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
  for (const dx of [1, 24, 47]) beacon(b, x + dx, jibY + 1.1, z);
}

/** Shops with flats above along the avenues: brick or render, shopfront glass and a coloured awning. */
function shopRow(b: StaticBuilder, w: number, d: number, storeys: number, wall: number, awning: number): void {
  const h = storeys * 3.4;
  b.box(0, -1.5, 0, w + 0.4, 3, d + 0.4, DARK_CONCRETE, { collide: false });
  b.box(0, h / 2, 0, w, h, d, wall, { jitter: 0.06 });
  // Shopfronts on the front (−z) face and windows above.
  b.box(0, 1.6, -d / 2 - 0.02, w - 1, 2.6, 0.05, 0x2c3a40, { collide: false });
  for (let n = Math.round((w - 1) / 3.4), k = 0; k < n; k++) pane(b, ((k + 0.5) / n - 0.5) * (w - 1), 1.6, -d / 2 - 0.06, 0, -1, (w - 1) / n - 0.16, 2.5, 'shop', 0.6);
  b.box(0, 3.05, -d / 2 - 0.9, w - 0.6, 0.12, 1.8, awning, { collide: false, pitchDeg: -12 });
  for (let s = 1; s < storeys; s++) {
    for (let x = -w / 2 + 2; x <= w / 2 - 2; x += 3) {
      b.box(x, s * 3.4 + 1.7, -d / 2 - 0.02, 1.4, 1.6, 0.05, 0x3a4850, { collide: false });
      pane(b, x, s * 3.4 + 1.7, -d / 2 - 0.06, 0, -1, 1.36, 1.56, 'home', 0.42);
    }
  }
  // Windows on the back and both ends too, so no side is a blank wall.
  for (let s = 0; s < storeys; s++) {
    const y = s * 3.4 + 1.9;
    for (let x = -w / 2 + 2; x <= w / 2 - 2; x += 3) {
      b.box(x, y, d / 2 + 0.02, 1.4, 1.5, 0.05, 0x3a4850, { collide: false });
      pane(b, x, y, d / 2 + 0.06, 0, 1, 1.36, 1.46, 'home', s ? 0.34 : 0.12);
    }
    for (const e of [-1, 1]) for (let z = -d / 2 + 2; z <= d / 2 - 2; z += 3) {
      b.box(e * (w / 2 + 0.02), y, z, 0.05, 1.5, 1.4, 0x3a4850, { collide: false });
      pane(b, e * (w / 2 + 0.06), y, z, e, 0, 1.36, 1.46, 'home', s ? 0.34 : 0.12);
    }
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

/** Building footprints inside the plazas (world rectangles), so street furniture keeps clear of them. */
type Rect = [number, number, number, number];
const free = (x: number, z: number, keep: Rect[], pad: number): boolean =>
  keep.every(([x0, x1, z0, z1]) => x < x0 - pad || x > x1 + pad || z < z0 - pad || z > z1 + pad);

/** A street tree: trunk, a tree-pit grille, and a layered canopy (varied by `k`). */
function tree(b: StaticBuilder, x: number, y: number, z: number, k: number): void {
  const h = 3.2 + (k % 3) * 0.6;
  b.box(x, y + 0.03, z, 1.4, 0.06, 1.4, 0x3a3a38, { collide: false }); // grille
  b.cylinder(x, y, z, 0.16, h, 0x5a4532);
  const greens = [0x3f6e2c, 0x4a7a32, 0x376426];
  const g = greens[k % 3]!;
  b.box(x, y + h + 0.4, z, 2.8, 1.6, 2.8, g, { collide: false, jitter: 0.2 });
  b.box(x + 0.2, y + h + 1.5, z - 0.1, 2.0, 1.2, 2.0, g, { collide: false, jitter: 0.25 });
  b.box(x - 0.1, y + h + 2.3, z + 0.1, 1.2, 0.8, 1.2, g, { collide: false, jitter: 0.25 });
}

/** A lamp post with its head over the path. */
function lamp(b: StaticBuilder, x: number, y: number, z: number): void {
  b.cylinder(x, y, z, 0.08, 4.6, 0x2f3236);
  b.box(x, y + 4.7, z, 0.5, 0.18, 0.5, 0x2f3236, { collide: false });
  b.box(x, y + 4.58, z, 0.36, 0.06, 0.36, 0xfff1c8, { collide: false });
}

/**
 * A paved plaza (world-aligned rectangle) just above the ground: two-tone
 * paving, trees in grilles and lamps round the edge, then benches, planters,
 * bins and cycle stands in the open, and a fountain where there's room,
 * all kept clear of the buildings standing in it (`keep`).
 */
function plaza(b: StaticBuilder, x0: number, x1: number, z0: number, z1: number, seed: number, keep: Rect[]): void {
  const y = terrainHeight((x0 + x1) / 2, (z0 + z1) / 2) + 0.12;
  b.setFrame(0, 0, 0);
  // (Not under the bank: its vault is down there.)
  const under = { a0: BANK.x - 14.8, a1: BANK.x + 14.8, b0: BANK.z - 10.3, b1: BANK.z + 10.3 };
  const holes = under.a0 > x0 && under.a1 < x1 ? [under] : [];
  b.slab(x0, x1, z0, z1, y, 0.6, 0x8f8c85, holes, { collide: false, jitter: 0.03 });
  // Paving bands: a lighter strip every 6 m each way.
  for (let x = x0 + 6; x < x1 - 1; x += 6) b.slab(x - 0.175, x + 0.175, z0 + 0.2, z1 - 0.2, y + 0.01, 0.01, 0xa9a59c, holes, { collide: false });
  for (let z = z0 + 6; z < z1 - 1; z += 6) b.slab(x0 + 0.2, x1 - 0.2, z - 0.175, z + 0.175, y + 0.01, 0.01, 0xa9a59c, holes, { collide: false });
  let r = seed;
  const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  // Round the edge: trees every 9 m, a lamp between every other pair, bollards at the corners.
  let k = seed;
  const edge = (x: number, z: number) => {
    if (!free(x, z, keep, 2.2) || onTarmac(x, z, 0.9)) return;
    if (k++ % 2) tree(b, x, y, z, k);
    else lamp(b, x, y, z);
  };
  for (let x = x0 + 4; x <= x1 - 4; x += 9) {
    edge(x, z0 + 1.8);
    edge(x, z1 - 1.8);
  }
  for (let z = z0 + 8; z <= z1 - 8; z += 9) {
    edge(x0 + 1.8, z);
    edge(x1 - 1.8, z);
  }
  for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]] as const) {
    for (let i = 0; i < 3; i++) {
      const bx = cx + Math.sign((x0 + x1) / 2 - cx) * (0.8 + i * 1.3);
      const bz = cz + Math.sign((z0 + z1) / 2 - cz) * 0.8;
      if (free(bx, bz, keep, 1) && !onTarmac(bx, bz, 0.4)) b.cylinder(bx, y, bz, 0.12, 0.9, 0x2f3236);
    }
  }
  // A fountain in the biggest open spot.
  let best: [number, number, number] | null = null;
  for (let fx = x0 + 9; fx <= x1 - 9; fx += 2)
    for (let fz = z0 + 9; fz <= z1 - 9; fz += 2) {
      const room = keep.reduce((m, [a0, a1, c0, c1]) => Math.min(m, Math.max(a0 - fx, fx - a1, c0 - fz, fz - c1)), 99);
      if (!best || room > best[2]) best = [fx, fz, room];
    }
  const fountain = best && best[2] > 7 ? best : null;
  if (fountain) {
    const [fx, fz] = fountain;
    b.cylinder(fx, y, fz, 3.2, 0.55, 0x9a968e); // basin wall
    b.cylinder(fx, y + 0.5, fz, 2.9, 0.06, 0x3d6f86, { collide: false }); // water
    b.cylinder(fx, y, fz, 0.45, 1.6, 0x9a968e); // column
    b.cylinder(fx, y + 1.6, fz, 1.1, 0.18, 0x9a968e, { collide: false }); // top bowl
    b.cylinder(fx, y + 1.78, fz, 0.18, 0.5, 0xbfe6f2, { collide: false }); // jet
  }
  // Benches, planters, bins and cycle stands dotted about the open paving.
  let placed = 0;
  for (let tries = 0; placed < 14 && tries < 200; tries++) {
    const x = x0 + 5 + rand() * (x1 - x0 - 10);
    const z = z0 + 5 + rand() * (z1 - z0 - 10);
    if (!free(x, z, keep, 2.5)) continue;
    if (fountain && Math.hypot(x - fountain[0], z - fountain[1]) < 5.5) continue;
    const kind = placed % 4;
    if (kind === 0) {
      b.box(x, y + 0.42, z, 2.2, 0.08, 0.55, 0x6b4f3a); // bench seat
      b.box(x, y + 0.75, z + 0.26, 2.2, 0.5, 0.06, 0x6b4f3a, { collide: false }); // back
      for (const sx of [-0.9, 0.9]) b.box(x + sx, y + 0.2, z, 0.08, 0.4, 0.5, 0x2f3236, { collide: false });
    } else if (kind === 1) {
      b.box(x, y + 0.4, z, 2.2, 0.8, 2.2, 0x7d7a73); // planter
      b.box(x, y + 0.85, z, 1.9, 0.1, 1.9, 0x3f6b2a, { collide: false });
      b.box(x, y + 1.3, z, 1.3, 0.9, 1.3, 0x4e7a34, { collide: false, jitter: 0.2 });
    } else if (kind === 2) {
      addBin(b, x, y, z, 'litter', 0x2d4a36, 0x23382a);
    } else {
      for (let i = 0; i < 4; i++) {
        b.box(x - 1.5 + i, y + 0.42, z, 0.06, 0.84, 0.06, 0x8a8f95, { collide: false });
        b.box(x - 1.5 + i, y + 0.84, z + 0.3, 0.06, 0.06, 0.6, 0x8a8f95, { collide: false });
        b.box(x - 1.5 + i, y + 0.42, z + 0.6, 0.06, 0.84, 0.06, 0x8a8f95, { collide: false });
      }
    }
    placed++;
  }
}

/**
 * Hardstanding round a building outside the plazas: a paved apron `m` metres
 * wide all round (so it isn't standing in the grass), a darker kerb at its
 * edge, a couple of trees and a bin on it. Drawn in the building's own frame.
 */
function forecourt(b: StaticBuilder, w: number, d: number, m: number): void {
  b.box(0, -0.25, 0, w + 2 * m, 0.62, d + 2 * m, 0x8a877f, { collide: false, jitter: 0.03 });
  for (const s of [-1, 1]) {
    b.box(0, 0.08, s * (d / 2 + m - 0.15), w + 2 * m, 0.16, 0.3, 0x6a6862, { collide: false });
    b.box(s * (w / 2 + m - 0.15), 0.08, 0, 0.3, 0.16, d + 2 * m - 0.6, 0x6a6862, { collide: false });
  }
  if (m >= 2.5) {
    tree(b, -w / 2 - m / 2, 0.06, -d / 2 - m / 2, 1);
    tree(b, w / 2 + m / 2, 0.06, d / 2 + m / 2, 2);
    addBin(b, w / 2 + m / 2, 0.06, -d / 2 - m / 2, 'litter', 0x2d4a36, 0x23382a);
  }
}

/** All of downtown. Positions are world (x, z); `heading` turns a building's front (−z) to face its street. */
export function buildDowntown(b: StaticBuilder): void {
  // Paved plazas filling the two blocks inside the ring (inside the pavements), dressed round the buildings in them.
  const fp = (x: number, z: number, w: number, d: number): Rect => [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
  plaza(b, -103.4, -51.8, -258.4, -201.8, 7, [fp(OFFICE_TOWER.x, OFFICE_TOWER.z, OFFICE_TOWER.width + 1, OFFICE_TOWER.width + 1), fp(-62, -212, 16, 12)]);
  plaza(b, -38.4, 13.4, -258.4, -201.8, 13, [fp(-20, -246, 22, 22), [BANK.x - 16.5, BANK.x + 16.5, BANK.z - 19, BANK.z + 15.5]]);
  const put = (x: number, z: number, heading: number, fn: (b: StaticBuilder) => void, apron = 0, w = 0, d = 0) => {
    b.setFrame(x, terrainHeight(x, z), z, heading);
    if (apron > 0) forecourt(b, w, d, apron);
    fn(b);
  };
  put(OFFICE_TOWER.x, OFFICE_TOWER.z, 0, officeTower);
  put(-20, -246, 0, construction);
  put(-45, -300, 180, apartments, 4, 32, 16);
  // Moved off the west road's pavement (it stood 4 m into it).
  put(-145, -232, 90, slimTower, 3, 16, 16);
  // Low-rise shops facing the avenues.
  put(-62, -212, 180, (bb) => shopRow(bb, 16, 12, 3, 0x8c4a32, 0x2f6b4a));
  put(-100, -178, 0, (bb) => shopRow(bb, 22, 12, 4, 0xb8a88a, 0x9c2f2f), 2.5, 22, 12);
  put(-10, -178, 0, (bb) => shopRow(bb, 26, 12, 3, 0x7a6a5a, 0x3d5a80), 2.5, 26, 12);
  put(-80, -282, 180, (bb) => shopRow(bb, 24, 12, 5, 0x9a8f80, 0xc98b2b), 2.5, 24, 12);
  put(48, -285, 180, (bb) => shopRow(bb, 20, 16, 6, 0xa49a8a, 0x6b4f8a), 4, 20, 16);
  put(62, -208, 270, carPark, 4, 30, 18);
  // Beside the west road (not on it: it overlapped the pavement by 2 m), its shopfront facing the road.
  put(-139.5, -167, 317, (bb) => shopRow(bb, 20, 14, 5, 0x8a7a6a, 0x2f6b4a), 3, 20, 14);
  put(15, -298, 180, (bb) => shopRow(bb, 22, 14, 7, 0xb5ab98, 0x3d5a80), 4, 22, 14);
}
