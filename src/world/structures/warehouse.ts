import type { StaticBuilder, Hole } from '../builder';

// Footprint in the builder's frame. The long axis runs along local X; the
// central hall (z −5..5) stays open from floor to roof so the race gate in
// the middle and the drone line through the end doors are kept clear.
const X0 = -26;
const X1 = 26;
const Z0 = -13; // north wall
const Z1 = 23; // south wall
const FLOORS = [0, 5, 10]; // floor tops
const ROOF = 15;
const T = 0.3; // wall thickness
const SLAB = 0.3;
const HALL = 5; // half-width of the open central hall

const WALL = 0x7d8a8f;
const WALL_IN = 0x8f948f;
const RUST = 0x8a5a3c;
const BOARD = 0x6b5a45;
const STEEL = 0x4a4f55;
const YELLOW = 0xc9a227;
const CONCRETE = 0x9a978f;
const FLOOR_UP = 0x7c7a74;
const CRATE = 0xa07a4a;
const CONTAINER = [0x2f5d7c, 0x8c3b2e, 0x3f6b3a];

// Stairs: a flight per floor, in the south wing at opposite ends so a fight
// has to cross the building to climb. Each rises from its low end towards −z.
const STAIR_W = 3;
const STAIR_RUN = 7;
const STAIRS = [
  { x: 21.5, from: 0 }, // ground → first floor
  { x: -21.5, from: 5 }, // first → second floor
];
const STAIR_Z_TOP = 8; // where each flight arrives (its high end)

// Bridges across the hall on the upper floors.
const BRIDGES = [-14, 14];
const BRIDGE_W = 3;

/**
 * The warehouse: a 52 × 36 m, three-storey shell built for close-quarters
 * fights. A full-height hall runs down the middle between big end doors;
 * a gallery runs along the north wall and a deep wing along the south, both
 * on two upper floors, linked across the hall by bridges. Stairs sit at
 * opposite ends of the south wing. The upper wing floors are split into
 * rooms with doorways; the ground floor has shipping containers, crates and
 * concrete barriers for cover. Rusty roof with a few skylight holes.
 */
export function buildWarehouse(b: StaticBuilder): void {
  // ---- Ground slab ---------------------------------------------------------
  b.slab(X0, X1, Z0, Z1, 0.1, 0.4, CONCRETE, [], { jitter: 0.05 });

  // ---- Outer walls, a storey at a time so each floor gets its own windows --
  const longWindows = (y: number): Hole[] => {
    const w: Hole[] = [];
    for (let x = -22; x <= 22; x += 6) w.push({ a0: x - 1.4, a1: x + 1.4, b0: y + 2, b1: y + 3.6 });
    return w;
  };
  // North wall: windows on every floor (all broken), a blown-out hole on the first floor.
  const northHoles: Hole[] = [...longWindows(0), ...longWindows(5), ...longWindows(10), { a0: 6, a1: 10, b0: 5.6, b1: 8.6 }];
  b.wall('x', Z0, X0, X1, 0, ROOF, T, WALL, northHoles, { jitter: 0.15 });
  // South wall: windows, two ground-floor side doors, and a collapsed corner to climb through.
  const southHoles: Hole[] = [
    ...longWindows(5),
    ...longWindows(10),
    { a0: -17, a1: -14, b0: 0.1, b1: 3.2 },
    { a0: 9, a1: 12, b0: 0.1, b1: 3.2 },
    { a0: -6, a1: -2, b0: 1.2, b1: 3.4 },
    { a0: 2, a1: 6, b0: 1.2, b1: 3.4 },
  ];
  b.wall('x', Z1, X0, X1, 0, ROOF, T, WALL, southHoles, { jitter: 0.15 });
  for (const x of [-10, 16]) b.box(x, 7.8, Z1 + 0.05, 2.8, 1.6, 0.1, BOARD, { jitter: 0.2 }); // boarded-up windows

  // End walls: 8 m doors on the hall (the race line), plus upper windows on the wings.
  const endHoles: Hole[] = [{ a0: -4, a1: 4, b0: 0.1, b1: 7 }];
  for (const y of [5, 10]) {
    endHoles.push({ a0: -10.5, a1: -7.5, b0: y + 2, b1: y + 3.6 });
    endHoles.push({ a0: 9, a1: 12, b0: y + 2, b1: y + 3.6 });
    endHoles.push({ a0: 16, a1: 19, b0: y + 2, b1: y + 3.6 });
  }
  b.wall('z', X0, Z0, Z1, 0, ROOF, T, WALL, endHoles, { jitter: 0.15 });
  b.wall('z', X1, Z0, Z1, 0, ROOF, T, WALL, endHoles, { jitter: 0.15 });
  b.box(X1 - 0.05, 6.2, 0, 0.12, 1.6, 8, RUST, { jitter: 0.1 }); // half-down shutter on the east door

  // ---- Upper floors: north gallery, south wing, bridges --------------------
  for (const y of FLOORS.slice(1)) {
    // North gallery.
    b.slab(X0 + T / 2, X1 - T / 2, Z0 + T / 2, -HALL, y, SLAB, FLOOR_UP, [], { jitter: 0.1 });
    // South wing, with the hole for the flight arriving from below.
    const arriving = STAIRS.find((s) => s.from + 5 === y);
    const holes: Hole[] = arriving
      ? [{ a0: arriving.x - STAIR_W / 2 - 0.2, a1: arriving.x + STAIR_W / 2 + 0.2, b0: STAIR_Z_TOP, b1: STAIR_Z_TOP + STAIR_RUN + 0.2 }]
      : [];
    b.slab(X0 + T / 2, X1 - T / 2, HALL, Z1 - T / 2, y, SLAB, FLOOR_UP, holes, { jitter: 0.1 });
    // Bridges across the hall.
    for (const x of BRIDGES) {
      b.box(x, y - SLAB / 2, 0, BRIDGE_W, SLAB, HALL * 2, STEEL);
      for (const s of [-1, 1]) {
        b.box(x + (s * BRIDGE_W) / 2, y + 0.55, 0, 0.08, 1.1, HALL * 2, YELLOW, { collide: false });
        b.collider(x + (s * BRIDGE_W) / 2, y + 0.55, 0, 0.08, 1.1, HALL * 2);
      }
    }
    // Low concrete parapets along both hall edges: cover to shoot over, gaps at the bridges.
    for (const z of [-HALL, HALL]) {
      const gaps: Hole[] = BRIDGES.map((x) => ({ a0: x - BRIDGE_W / 2, a1: x + BRIDGE_W / 2, b0: y, b1: y + 2 }));
      b.wall('x', z + (z < 0 ? -0.15 : 0.15), X0 + T, X1 - T, y, y + 1.1, 0.3, CONCRETE, gaps, { jitter: 0.1 });
    }
    // Ceiling beams under the floor above (and the roof).
    for (let x = -24; x <= 24; x += 8) b.box(x, y - SLAB - 0.25, HALL + (Z1 - HALL) / 2, 0.3, 0.5, Z1 - HALL - T, STEEL, { collide: false });
  }

  // ---- Columns along the hall edges ---------------------------------------
  for (let x = -24; x <= 24; x += 8) {
    if (BRIDGES.some((bx) => Math.abs(bx - x) < 2.5)) continue;
    for (const z of [-HALL - 0.4, HALL + 0.4]) b.box(x, ROOF / 2, z, 0.5, ROOF, 0.5, STEEL);
  }

  // ---- Rooms in the south wing on the upper floors -------------------------
  // A corridor wall at z = 13 with doorways, and cross walls splitting it into rooms.
  for (const y of FLOORS.slice(1)) {
    const top = y + 4.7 - SLAB;
    const corridorDoors: Hole[] = [-17, -6, 4, 12].map((x) => ({ a0: x - 0.9, a1: x + 0.9, b0: y, b1: y + 2.3 }));
    // Keep the stair landings open.
    for (const s of STAIRS) corridorDoors.push({ a0: s.x - 2.2, a1: s.x + 2.2, b0: y, b1: top });
    b.wall('x', 13, X0 + T, X1 - T, y, top, 0.2, WALL_IN, corridorDoors, { jitter: 0.15 });
    for (const x of [-10, 0, 8]) {
      b.wall('z', x, 13, Z1 - T, y, top, 0.2, WALL_IN, [{ a0: 17, a1: 18.6, b0: y, b1: y + 2.3 }], { jitter: 0.15 });
    }
    // Furniture-ish cover in the rooms: desks, lockers, crates.
    const bits: [number, number, number, number, number][] = [
      [-15, 18, 2, 0.9, 1], [-5, 20, 1.2, 1.9, 0.6], [4, 17, 2.2, 0.9, 1], [12, 20.5, 1.3, 1.3, 1.3],
      [-14, 9, 1.3, 1.3, 1.3], [6, 9, 3, 1, 0.5], [-4, 8.5, 1.3, 1.3, 1.3],
    ];
    for (const [x, z, w, h, d] of bits) b.box(x, y + h / 2, z, w, h, d, CRATE, { jitter: 0.25, yawDeg: (x * 7 + y) % 20 });
    // North gallery cover.
    for (const x of [-20, -6, 8, 21]) b.box(x, y + 0.65, -9, 1.3, 1.3, 1.3, CRATE, { jitter: 0.25, yawDeg: (x * 5) % 25 });
  }

  // ---- Stairs --------------------------------------------------------------
  for (const s of STAIRS) {
    const rise = 5;
    const steps = 16;
    const tread = STAIR_RUN / steps;
    for (let i = 0; i < steps; i++) {
      const h = s.from + rise * ((steps - i) / steps);
      const z = STAIR_Z_TOP + i * tread + tread / 2;
      b.box(s.x, s.from + (h - s.from) / 2, z, STAIR_W, h - s.from, tread, STEEL, { collide: false });
    }
    // One smooth ramp to walk on, rising towards −z.
    const ang = Math.atan2(rise, STAIR_RUN);
    const thick = 0.12;
    b.collider(s.x, s.from + rise / 2 - thick / 2 / Math.cos(ang), STAIR_Z_TOP + STAIR_RUN / 2, STAIR_W, thick, Math.hypot(rise, STAIR_RUN), {
      pitchDeg: (ang * 180) / Math.PI,
    });
    // Handrails.
    for (const side of [-1, 1]) {
      b.box(s.x + (side * STAIR_W) / 2, s.from + rise / 2 + 1, STAIR_Z_TOP + STAIR_RUN / 2, 0.06, 0.06, Math.hypot(rise, STAIR_RUN), YELLOW, {
        collide: false,
        pitchDeg: (ang * 180) / Math.PI,
      });
    }
  }

  // ---- Ground floor cover --------------------------------------------------
  // Shipping containers in the south wing.
  const containers: [number, number, number, number][] = [
    [-14, 17, 0, 0], [2, 18.5, 90, 1], [13, 15, 0, 2], [-3, 9.5, 0, 0],
  ];
  for (const [x, z, yaw, c] of containers) {
    b.box(x, 1.3, z, 6, 2.6, 2.4, CONTAINER[c]!, { jitter: 0.15, yawDeg: yaw });
    b.box(x, 2.62, z, 6.05, 0.06, 2.45, STEEL, { collide: false, yawDeg: yaw });
  }
  // A stacked one to climb from.
  b.box(-14, 3.9, 17, 6, 2.6, 2.4, CONTAINER[1]!, { jitter: 0.15 });
  // Concrete barriers along the hall, staggered and kept off the centre line.
  for (const [x, z] of [[-20, -2.8], [-8, 3], [8, -3], [20, 2.8]] as const) {
    b.box(x, 0.55, z, 3, 1.1, 0.6, CONCRETE, { jitter: 0.1 });
  }
  // Crate stacks on the north side of the ground floor.
  const crates: [number, number, number][] = [
    [-22, 0, -10], [-20.6, 0, -10], [-21.3, 1.3, -10], [-2, 0, -9.5], [-0.6, 0, -9.5],
    [12, 0, -10.5], [13.4, 0, -10.5], [12.7, 1.3, -10.5], [22, 0, -9],
  ];
  for (const [x, y, z] of crates) b.box(x, 0.75 + y, z, 1.3, 1.3, 1.3, CRATE, { jitter: 0.25, yawDeg: (x * 7) % 15 });
  // Rubble at the collapsed south wall.
  b.box(-4, 0.5, Z1 + 1.3, 2.2, 0.8, 1.4, WALL, { yawDeg: 20, rollDeg: 8, jitter: 0.2 });
  b.box(4, 0.35, Z1 + 1.8, 1.6, 0.6, 1.1, WALL, { yawDeg: -35, jitter: 0.2 });

  // ---- Ramps up to the end doors ------------------------------------------
  // The roads at each end sit about a metre below the floor: a concrete ramp
  // out of each big door lets you drive straight in.
  {
    const run = 9;
    const drop = 1.3;
    const thick = 0.6;
    const ang = Math.atan2(drop, run);
    for (const side of [-1, 1]) {
      const cx = side * (X1 + run / 2);
      const cy = 0.1 - drop / 2 - thick / 2 / Math.cos(ang);
      b.box(cx, cy, 0, Math.hypot(run, drop), thick, 9, CONCRETE, { rollDeg: (-side * ang * 180) / Math.PI, jitter: 0.05 });
      // Yellow-and-black kerb stripes along the ramp edges.
      for (const z of [-4.6, 4.6]) {
        b.box(cx, cy + thick / 2 + 0.06, z, Math.hypot(run, drop), 0.12, 0.25, YELLOW, { rollDeg: (-side * ang * 180) / Math.PI, collide: false });
      }
    }
  }

  // ---- Extra detail ---------------------------------------------------------
  // Pallet racking along the north side of the ground floor (cover with gaps to shoot through).
  for (const x0 of [-17, 4]) {
    for (let i = 0; i < 3; i++) {
      const x = x0 + i * 2.8;
      for (const z of [-12.2, -10.2]) b.box(x - 1.35, 2, z, 0.12, 4, 0.12, 0x2d4f8a); // uprights
      for (const y of [1.3, 2.7, 4]) b.box(x, y, -11.2, 2.8, 0.1, 2.1, 0xd4691e, { collide: y > 1.4 }); // orange beams/shelves
      b.box(x, 1.85, -11.2, 2.2, 0.9, 1.6, CRATE, { jitter: 0.3 }); // boxed stock
      if (i !== 1) b.box(x, 3.25, -11.2, 2, 0.8, 1.5, 0xb8a07a, { jitter: 0.3 });
    }
  }
  // A forklift by the east door.
  {
    const fx = 18;
    const fz = -2.5;
    b.box(fx, 0.75, fz, 2.4, 1.1, 1.3, 0xd9a400);
    b.box(fx + 0.4, 1.9, fz, 1.2, 0.1, 1.2, STEEL); // roof guard
    for (const dz of [-0.55, 0.55]) for (const dx of [-0.1, 0.9]) b.box(fx + dx, 1.4, fz + dz, 0.08, 1.0, 0.08, STEEL, { collide: false });
    b.box(fx - 1.35, 1.6, fz, 0.15, 3, 1.1, STEEL); // mast
    for (const dz of [-0.35, 0.35]) b.box(fx - 2.0, 0.15, fz + dz, 1.2, 0.08, 0.15, STEEL, { collide: false }); // forks
    for (const dx of [-0.8, 0.8]) for (const dz of [-0.7, 0.7]) b.rod(fx + dx, 0.3, fz + dz, 0.3, 0.25, 0x1a1a1a, { pitchDeg: 90, collide: false });
  }
  // Oil drums in clusters.
  for (const [x, z] of [[-24, 6.5], [-23.2, 7.3], [-24.2, 7.9], [23.5, -11.5], [24.3, -10.7], [-6, 21.5], [-5.2, 21.8]] as const) {
    b.cylinder(x, 0.1, z, 0.3, 0.9, (x * 13) % 2 > 1 ? 0x3c6e3c : 0x7a2b22);
  }
  // Pallets scattered on the floor.
  for (const [x, z, yaw] of [[-10, -8.5, 10], [9, 3.5, 70], [-18, 20, 25], [16, 21, 0]] as const) {
    b.box(x, 0.18, z, 1.2, 0.15, 1, BOARD, { jitter: 0.3, yawDeg: yaw, collide: false });
  }
  // Pipes and ducting along the walls, and hanging work lights over the hall.
  for (const z of [Z0 + 0.4, Z1 - 0.4]) b.rod(0, 13.6, z, 0.25, X1 - X0 - 1, 0x6d7378, { rollDeg: 90, collide: false });
  b.box(0, 14.1, -8, X1 - X0 - 1, 0.9, 0.9, 0x8e959b, { collide: false }); // ductwork
  for (let x = -20; x <= 20; x += 10) {
    b.box(x, 13.3, 0, 0.03, 2.8, 0.03, 0x222222, { collide: false });
    b.box(x, 11.85, 0, 1.2, 0.12, 0.5, 0xfff3c4, { collide: false }); // lamp
  }
  // Hazard stripes along the edges of the upper floors over the hall.
  for (const y of [5, 10]) for (const z of [-HALL + 0.05, HALL - 0.05]) b.box(0, y + 0.02, z, X1 - X0 - 1, 0.03, 0.15, YELLOW, { collide: false });
  // Office windows into the upper rooms from the corridor side.
  for (const y of [5, 10]) for (const x of [-14, -4, 4]) b.box(x, y + 1.8, 13 - 0.12, 2, 1, 0.04, 0x6f8fa3, { collide: false });

  // ---- Roof ----------------------------------------------------------------
  const missing = new Set(['1,0', '5,1', '6,3']);
  const px = (X1 - X0) / 8;
  const pz = (Z1 - Z0) / 4;
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 4; j++) {
      if (missing.has(`${i},${j}`)) continue;
      b.box(X0 + px / 2 + i * px, ROOF + 0.1, Z0 + pz / 2 + j * pz, px, 0.2, pz, RUST, { jitter: 0.25 });
    }
  }
  for (let x = -24; x <= 24; x += 8) b.box(x, ROOF - 0.4, (Z0 + Z1) / 2, 0.3, 0.6, Z1 - Z0 - T, STEEL, { collide: false });
}
