import type { StaticBuilder } from '../builder';
import type { Draw } from './military';

/*
 * Military vehicle models, all generic and fictional (no insignia or real
 * designs). Each draws at the builder's frame on the ground: local −Z is the
 * front, +X the right-hand side, y up. A vehicle with a turret has it as a
 * separate Draw in hull coordinates, so it can be blown off.
 *
 * The details (hubs, lights, hatches, stowage, antennas) are small parts with
 * no colliders: the vehicle's one moving box does the colliding.
 */

const OLIVE = 0x4b5320;
const DARK_OLIVE = 0x3a4019;
const TAN = 0xa89566;
const DARK_TAN = 0x8a7a52;
const GREEN_GREY = 0x5a5e3a;
const CANVAS = 0x6b6a45;
const TYRE = 0x1c1c1c;
const HUB = 0x3a3d33;
const GLASS = 0x1f2a30;
const STEEL = 0x50555b;
const GUNMETAL = 0x2a2c2e;
const LAMP = 0xf2e6b0;
const TAIL = 0x8c1a1a;

const nc = { collide: false } as const;

/** Draws one wheel with its middle at (x, y, z); the sign of x says which side its hub faces. */
export type WheelDraw = (b: StaticBuilder, x: number, y: number, z: number) => void;
/** Where wheels go instead of into the body, while collectWheels() runs. */
let wheelSink: ((x: number, y: number, z: number, draw: WheelDraw) => void) | null = null;

/**
 * Run `build` (drawing a vehicle) with its wheels left out of the body and
 * handed to `take` instead, so they can be separate parts that turn, steer
 * and ride up and down on their suspension (the player's car).
 */
export function collectWheels<T>(build: () => T, take: (x: number, y: number, z: number, draw: WheelDraw) => void): T {
  wheelSink = take;
  try {
    return build();
  } finally {
    wheelSink = null;
  }
}

function placeWheel(b: StaticBuilder, x: number, y: number, z: number, draw: WheelDraw): void {
  if (wheelSink) wheelSink(x, y, z, draw);
  else draw(b, x, y, z);
}

/** A wheel on the left or right side: tyre, hub and a few wheel nuts. */
function wheel(b: StaticBuilder, x: number, y: number, z: number, r: number, w: number): void {
  placeWheel(b, x, y, z, (b, x, y, z) => {
    b.rod(x, y, z, r, w, TYRE, { rollDeg: 90, collide: false });
    const out = Math.sign(x) * (w / 2 + 0.01);
    b.rod(x + out * 0.5, y, z, r * 0.55, w * 0.55, HUB, { rollDeg: 90, collide: false });
    b.rod(x + out, y, z, r * 0.18, 0.04, STEEL, { rollDeg: 90, collide: false });
  });
}

/** A pair of headlights at the front face z, with a guard each side. */
function headlights(b: StaticBuilder, x: number, y: number, z: number): void {
  for (const s of [-1, 1]) {
    b.box(s * x, y, z, 0.24, 0.16, 0.06, LAMP, nc);
    b.box(s * x, y + 0.12, z - 0.04, 0.3, 0.04, 0.12, STEEL, nc);
  }
}

function tailLights(b: StaticBuilder, x: number, y: number, z: number): void {
  for (const s of [-1, 1]) b.box(s * x, y, z, 0.16, 0.1, 0.04, TAIL, nc);
}

/** A whip antenna from (x, y, z), slightly swept back. */
function antenna(b: StaticBuilder, x: number, y: number, z: number, len: number): void {
  b.box(x, y + 0.05, z, 0.12, 0.1, 0.12, GUNMETAL, nc);
  b.box(x, y + len / 2, z + len * 0.08, 0.025, len, 0.025, 0x1a1a1a, { collide: false, pitchDeg: 9 });
}

/** Jerrycans in a row along X, standing upright. */
function jerrycans(b: StaticBuilder, x0: number, y: number, z: number, n: number): void {
  for (let i = 0; i < n; i++) b.box(x0 + i * 0.2, y + 0.24, z, 0.17, 0.48, 0.34, i % 2 ? DARK_OLIVE : 0x4f5a2a, nc);
}

/** A light machine gun on a pintle at (x, y, z) pointing forwards, with an ammo box and a gun shield. */
function pintleGun(b: StaticBuilder, x: number, y: number, z: number, shield: boolean): void {
  b.rod(x, y + 0.35, z, 0.05, 0.7, GUNMETAL, nc);
  b.box(x, y + 0.75, z, 0.16, 0.18, 0.9, GUNMETAL, nc);
  b.rod(x, y + 0.78, z - 0.85, 0.035, 0.9, GUNMETAL, { pitchDeg: -90, collide: false });
  b.box(x + 0.16, y + 0.7, z + 0.05, 0.16, 0.14, 0.26, DARK_OLIVE, nc);
  if (shield) b.box(x, y + 0.85, z - 0.45, 0.9, 0.55, 0.05, DARK_OLIVE, nc);
}

const WOOD = 0x5a4630;
const STRAP = 0x1f1f1f;
const REFLECTOR = 0xc8661e;
const SHACKLE = 0x9a3a22;
const NET = 0x55603a;
const PACK = 0x4a4a33;

/** Shovel and axe strapped flat against the side at x (sign = which side), centred on (y, z). */
function pioneerTools(b: StaticBuilder, x: number, y: number, z: number): void {
  const s = Math.sign(x);
  b.box(x, y + 0.08, z - 0.15, 0.03, 0.05, 0.95, WOOD, nc); // shovel handle
  b.box(x, y + 0.08, z + 0.45, 0.03, 0.2, 0.26, STEEL, nc); // shovel blade
  b.box(x, y - 0.1, z, 0.03, 0.05, 0.85, WOOD, nc); // axe handle
  b.box(x, y - 0.1, z - 0.46, 0.03, 0.17, 0.1, STEEL, nc); // axe head
  for (const dz of [-0.35, 0.25]) b.box(x + s * 0.012, y, z + dz, 0.02, 0.32, 0.045, STRAP, nc);
}

/** A pair of tow shackles on a bumper face at z (facing out along z). */
function towShackles(b: StaticBuilder, x: number, y: number, z: number): void {
  const out = Math.sign(z) * 0.06;
  for (const s of [-1, 1]) {
    b.box(s * x, y, z + out, 0.05, 0.16, 0.1, SHACKLE, nc);
    b.box(s * x, y - 0.06, z + out * 1.6, 0.14, 0.04, 0.05, SHACKLE, nc);
  }
}

/** A rolled camouflage net or tarp lying across the vehicle (along X), tied with two straps. */
function rolledNet(b: StaticBuilder, y: number, z: number, len: number, r = 0.16): void {
  b.rod(0, y, z, r, len, NET, { rollDeg: 90, collide: false });
  for (const s of [-1, 1]) b.rod(s * len * 0.3, y, z, r + 0.015, 0.05, STRAP, { rollDeg: 90, collide: false });
}

/** Ammunition boxes stacked along Z on a deck or bed. */
function ammoBoxes(b: StaticBuilder, x: number, y: number, z0: number, n: number): void {
  for (let i = 0; i < n; i++) {
    b.box(x, y + 0.11, z0 + i * 0.36, 0.42, 0.22, 0.3, i % 2 ? DARK_OLIVE : 0x4f5a2a, nc);
    b.box(x, y + 0.235, z0 + i * 0.36, 0.12, 0.03, 0.04, GUNMETAL, nc); // handle
  }
}

/** A rucksack strapped on (a lump with a lid and side pouches). */
function rucksack(b: StaticBuilder, x: number, y: number, z: number): void {
  b.box(x, y + 0.22, z, 0.35, 0.45, 0.25, PACK, nc);
  b.box(x, y + 0.46, z, 0.36, 0.08, 0.27, 0x3d3d2a, nc);
  for (const s of [-1, 1]) b.box(x + s * 0.2, y + 0.16, z, 0.06, 0.22, 0.18, 0x3d3d2a, nc);
}

/** Orange reflectors down a side at x, at each z. */
function reflectors(b: StaticBuilder, x: number, y: number, zs: number[]): void {
  for (const z of zs) b.box(x, y, z, 0.02, 0.07, 0.12, REFLECTOR, nc);
}

/** A row of bolt heads along a side plate at x, from z0 to z1. */
function bolts(b: StaticBuilder, x: number, y: number, z0: number, z1: number, n: number): void {
  for (let i = 0; i < n; i++) b.box(x, y, z0 + ((z1 - z0) * i) / Math.max(1, n - 1), 0.025, 0.04, 0.04, GUNMETAL, nc);
}

/** A rung ladder up a face at z (rear), from y0 to y1. */
function ladder(b: StaticBuilder, x: number, y0: number, y1: number, z: number): void {
  for (const s of [-1, 1]) b.box(x + s * 0.18, (y0 + y1) / 2, z, 0.04, y1 - y0, 0.04, STEEL, nc);
  for (let y = y0 + 0.15; y < y1; y += 0.28) b.box(x, y, z, 0.36, 0.035, 0.04, STEEL, nc);
}

/** Small blackout convoy lights beside the headlights. */
function convoyLights(b: StaticBuilder, x: number, y: number, z: number): void {
  for (const s of [-1, 1]) b.box(s * x, y, z, 0.1, 0.07, 0.05, 0x8a8a70, nc);
}

/** Open-topped light utility vehicle with a roll bar. ~4.6 m long; seats are open, so its crew can be hit. */
export const jeep: Draw = (b) => {
  b.box(0, 0.55, 0, 1.5, 0.18, 4.3, GUNMETAL, nc); // chassis
  b.box(0, 0.85, 0.35, 1.9, 0.5, 3.3, OLIVE, { jitter: 0.08 }); // body tub
  b.box(0, 1.0, -1.55, 1.75, 0.42, 1.35, OLIVE, { jitter: 0.08 }); // bonnet
  for (let i = -3; i <= 3; i++) b.box(i * 0.2, 0.95, -2.24, 0.06, 0.36, 0.04, GUNMETAL, nc); // grille slats
  b.box(0, 0.6, -2.35, 1.95, 0.18, 0.15, STEEL, nc); // bumper
  headlights(b, 0.62, 1.0, -2.25);
  for (const s of [-1, 1]) {
    b.box(s * 0.92, 1.12, -1.55, 0.24, 0.08, 1.4, DARK_OLIVE, nc); // front wings
    b.box(s * 0.98, 0.95, 1.5, 0.12, 0.3, 1.1, DARK_OLIVE, nc); // rear wings
    b.box(s * 0.96, 1.42, -0.85, 0.12, 0.1, 0.06, GUNMETAL, nc); // mirrors
  }
  b.box(0, 1.5, -0.82, 1.7, 0.5, 0.05, GLASS, { collide: false, pitchDeg: -15 }); // windscreen
  b.box(0, 1.76, -0.88, 1.75, 0.06, 0.08, OLIVE, nc);
  b.box(0, 1.05, 0.2, 1.7, 0.15, 0.6, 0x2a2a22, nc); // seats
  b.box(0, 1.05, 1.4, 1.7, 0.15, 0.6, 0x2a2a22, nc);
  for (const x of [-0.85, 0.85]) b.box(x, 1.6, 0.8, 0.08, 1.1, 0.08, STEEL, nc);
  b.box(0, 2.15, 0.8, 1.78, 0.08, 0.08, STEEL, nc); // roll bar
  b.rod(0, 1.15, 2.2, 0.38, 0.25, TYRE, { pitchDeg: 90, collide: false }); // spare wheel
  jerrycans(b, -0.85, 0.85, 1.95, 2);
  tailLights(b, 0.8, 0.85, 2.02);
  antenna(b, 0.8, 1.1, 1.9, 2.4);
  for (const z of [-1.5, 1.5]) for (const x of [-0.95, 0.95]) wheel(b, x, 0.42, z, 0.42, 0.3);
  // Detail: tools on the side, tow shackles, a tarp rolled behind the roll bar, door
  // lines, bonnet catches, a fuel filler and reflectors.
  pioneerTools(b, -0.965, 0.85, 0.45);
  towShackles(b, 0.6, 0.52, -2.4);
  rolledNet(b, 1.42, 1.85, 1.5, 0.13);
  for (const s of [-1, 1]) {
    b.box(s * 0.955, 0.95, -0.25, 0.015, 0.42, 0.03, GUNMETAL, nc); // door shut lines
    b.box(s * 0.955, 1.05, -0.05, 0.02, 0.04, 0.14, GUNMETAL, nc); // door handles
    b.box(s * 0.875, 1.22, -1.95, 0.04, 0.1, 0.05, STRAP, nc); // bonnet catches
    reflectors(b, s * 0.98, 0.78, [-2.1, 2.0]);
  }
  b.rod(0.96, 1.0, 1.3, 0.06, 0.04, GUNMETAL, { rollDeg: 90, collide: false }); // fuel filler
  b.box(0, 1.215, -1.55, 0.06, 0.02, 1.2, DARK_OLIVE, nc); // bonnet ridge
  rucksack(b, 0.55, 1.12, 1.85);
};

/** Armed pickup: cab, open bed with a pintle machine gun and a standing gunner, bull bar. ~5.3 m long. */
export const technical: Draw = (b) => {
  const paint = 0xb3a27c;
  b.box(0, 0.55, 0, 1.5, 0.18, 5.0, GUNMETAL, nc);
  b.box(0, 0.95, -1.7, 1.85, 0.55, 1.6, paint, { jitter: 0.1 }); // bonnet
  b.box(0, 1.35, -0.35, 1.85, 1.1, 1.3, paint, { jitter: 0.1 }); // cab
  b.box(0, 1.6, -1.02, 1.6, 0.55, 0.05, GLASS, { collide: false, pitchDeg: -20 });
  for (const s of [-1, 1]) b.box(s * 0.93, 1.55, -0.35, 0.04, 0.45, 0.9, GLASS, nc);
  b.box(0, 0.9, 1.45, 1.85, 0.5, 2.2, paint, { jitter: 0.1 }); // bed
  b.box(0, 1.2, 2.55, 1.85, 0.3, 0.05, paint, nc); // tailgate
  for (let i = -2; i <= 2; i++) b.box(i * 0.3, 0.85, -2.56, 0.08, 0.5, 0.08, STEEL, nc); // bull bar
  b.box(0, 1.1, -2.56, 1.7, 0.08, 0.08, STEEL, nc);
  headlights(b, 0.65, 1.0, -2.52);
  tailLights(b, 0.8, 1.0, 2.58);
  pintleGun(b, 0, 1.15, 1.0, true);
  b.rod(0.6, 1.4, 2.1, 0.35, 0.22, TYRE, { rollDeg: 0, collide: false }); // spare wheel in the bed
  antenna(b, -0.8, 1.9, -0.1, 2);
  for (const z of [-1.7, 1.6]) for (const x of [-0.95, 0.95]) wheel(b, x, 0.42, z, 0.42, 0.3);
  // Detail: bed rails, ammunition and a jerrycan in the bed, a spare-fuel drum, rope,
  // door handles, rear bumper, mud flaps.
  for (const s of [-1, 1]) {
    b.box(s * 0.9, 1.42, 1.45, 0.05, 0.05, 2.1, STEEL, nc); // bed rails
    for (const z of [0.5, 1.45, 2.4]) b.box(s * 0.9, 1.3, z, 0.04, 0.25, 0.04, STEEL, nc);
    b.box(s * 0.935, 1.25, -0.2, 0.02, 0.04, 0.14, GUNMETAL, nc); // door handles
    b.box(s * 0.935, 1.3, -0.35, 0.015, 0.9, 0.02, 0x8f8062, nc); // door shut lines
    b.box(s * 0.85, 0.55, 2.4, 0.3, 0.35, 0.03, TYRE, nc); // mud flaps
    reflectors(b, s * 0.94, 0.9, [-2.3, 2.45]);
  }
  ammoBoxes(b, -0.55, 1.15, 0.55, 3);
  jerrycans(b, 0.45, 1.15, 0.5, 2);
  b.rod(-0.45, 1.5, 2.15, 0.25, 0.6, 0x3d4a2a, { collide: false }); // fuel drum
  b.rod(0.3, 1.18, 2.35, 0.18, 0.08, 0x7a6a48, { collide: false }); // coil of rope
  b.box(0, 0.55, 2.62, 1.8, 0.14, 0.12, STEEL, nc); // rear bumper
};

/** 6×6 cargo truck with a canvas-covered bed. ~8 m long. */
export const truck: Draw = (b) => {
  b.box(0, 0.95, 0, 1.3, 0.3, 7.6, GUNMETAL, nc); // chassis rails
  b.box(0, 1.95, -2.9, 2.4, 1.5, 2.0, OLIVE, { jitter: 0.1 }); // cab
  b.box(0, 1.45, -4.15, 2.3, 0.8, 0.6, OLIVE, { jitter: 0.1 }); // nose
  for (let i = -4; i <= 4; i++) b.box(i * 0.2, 1.45, -4.46, 0.06, 0.55, 0.04, GUNMETAL, nc); // grille
  b.box(0, 0.85, -4.55, 2.4, 0.25, 0.2, STEEL, nc); // bumper
  headlights(b, 0.85, 1.35, -4.47);
  b.box(0, 2.25, -3.91, 2.0, 0.6, 0.05, GLASS, nc); // windscreen
  for (const s of [-1, 1]) {
    b.box(s * 1.21, 2.25, -2.9, 0.04, 0.55, 1.1, GLASS, nc); // door windows
    b.box(s * 1.32, 2.3, -3.7, 0.08, 0.35, 0.22, GUNMETAL, nc); // mirrors
    b.box(s * 1.15, 1.05, -2.2, 0.35, 0.25, 0.6, GUNMETAL, nc); // steps
    b.rod(s * 1.0, 1.05, -1.0, 0.28, 1.0, STEEL, { pitchDeg: 90, collide: false }); // fuel tanks
  }
  b.box(0.6, 2.75, -2.9, 0.6, 0.12, 0.6, DARK_OLIVE, nc); // roof hatch
  b.rod(-1.1, 2.6, -1.95, 0.08, 1.8, GUNMETAL, nc); // exhaust stack
  b.rod(0, 2.2, -1.75, 0.5, 0.3, TYRE, { pitchDeg: 90, collide: false }); // spare wheel behind the cab
  b.box(0, 1.6, 1.3, 2.5, 0.8, 5, OLIVE, { jitter: 0.1 }); // bed
  b.box(0, 2.7, 1.3, 2.45, 1.4, 4.9, CANVAS, { jitter: 0.1 }); // canvas tilt
  for (const z of [-0.8, 0.4, 1.6, 2.8]) b.box(0, 3.42, z, 2.5, 0.06, 0.12, 0x5a593a, nc); // hoops showing through
  b.box(0, 1.6, 3.82, 2.45, 0.7, 0.06, DARK_OLIVE, nc); // tailgate
  tailLights(b, 1.0, 1.2, 3.85);
  for (const s of [-1, 1]) b.box(s * 1.0, 0.6, 3.6, 0.4, 0.5, 0.03, TYRE, nc); // mudflaps
  antenna(b, 1.0, 2.7, -2.4, 2.6);
  for (const z of [-3.1, 0.9, 2.5]) for (const x of [-1.1, 1.1]) wheel(b, x, 0.55, z, 0.55, 0.4);
  // Detail: tie-down ropes on the canvas, a roof rack with jerrycans, toolboxes under
  // the bed, a ladder at the back, tow shackles, reflectors and side guards.
  for (const s of [-1, 1]) {
    for (const z of [-0.9, 0.3, 1.5, 2.7, 3.6]) b.box(s * 1.235, 2.45, z, 0.02, 0.95, 0.03, 0x4a472e, nc); // tilt ropes
    b.box(s * 1.24, 2.0, 1.3, 0.02, 0.04, 4.8, 0x4a472e, nc); // rope along the bottom
    b.box(s * 1.05, 0.95, 2.0, 0.35, 0.45, 0.8, GUNMETAL, nc); // toolboxes
    b.box(s * 1.24, 0.95, 2.0, 0.02, 0.05, 0.2, STEEL, nc); // toolbox latches
    b.box(s * 1.15, 0.75, -0.2, 0.05, 0.08, 1.8, STEEL, nc); // side guards
    b.box(s * 1.21, 1.95, -2.45, 0.02, 0.05, 0.15, GUNMETAL, nc); // door handles
    reflectors(b, s * 1.26, 1.2, [-1.0, 0.6, 2.2, 3.6]);
    b.box(s * 1.25, 2.48, -3.7, 0.04, 0.04, 0.35, GUNMETAL, nc); // mirror arms
  }
  b.box(0, 2.76, -3.1, 1.9, 0.06, 1.3, GUNMETAL, nc); // roof rack
  for (const s of [-1, 1]) b.box(s * 0.94, 2.86, -3.1, 0.04, 0.16, 1.3, GUNMETAL, nc);
  jerrycans(b, -0.7, 2.79, -2.85, 4);
  ladder(b, 0.75, 0.6, 1.6, 3.9);
  towShackles(b, 0.7, 0.85, -4.65);
  convoyLights(b, 1.08, 1.6, -4.47);
};

/** 6×6 fuel tanker: truck cab and a big cylindrical tank with a walkway and hazard stripes. ~8.5 m long. */
export const tanker: Draw = (b) => {
  b.box(0, 0.95, 0, 1.3, 0.3, 8.2, GUNMETAL, nc);
  b.box(0, 1.95, -3.2, 2.4, 1.5, 2.0, DARK_OLIVE, { jitter: 0.1 });
  b.box(0, 1.45, -4.45, 2.3, 0.8, 0.6, DARK_OLIVE, { jitter: 0.1 });
  for (let i = -4; i <= 4; i++) b.box(i * 0.2, 1.45, -4.76, 0.06, 0.55, 0.04, GUNMETAL, nc);
  b.box(0, 0.85, -4.85, 2.4, 0.25, 0.2, STEEL, nc);
  headlights(b, 0.85, 1.35, -4.77);
  b.box(0, 2.25, -4.21, 2.0, 0.6, 0.05, GLASS, nc);
  for (const s of [-1, 1]) b.box(s * 1.21, 2.25, -3.2, 0.04, 0.55, 1.1, GLASS, nc);
  b.rod(-1.1, 2.6, -2.25, 0.08, 1.8, GUNMETAL, nc);
  // The tank: a long cylinder lying along Z with end caps, a top walkway and manholes.
  b.rod(0, 2.15, 1.0, 1.15, 5.6, 0x6d7046, { pitchDeg: 90, jitter: 0.05 });
  for (const z of [-1.85, 3.85]) b.rod(0, 2.15, z, 1.05, 0.15, 0x5d603c, { pitchDeg: 90, collide: false });
  b.box(0, 3.33, 1.0, 0.7, 0.06, 5.2, STEEL, nc);
  for (const z of [-0.6, 1.0, 2.6]) b.rod(0, 3.3, z, 0.3, 0.15, GUNMETAL, nc);
  for (const z of [-1.4, 3.4]) for (const s of [-1, 1]) b.box(s * 0.35, 3.6, z, 0.04, 0.6, 0.04, STEEL, nc);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) b.box(s * 1.16, 1.25, -1.4 + i * 0.95, 0.03, 0.18, 0.45, i % 2 ? 0x1a1a1a : 0xd8b020, nc); // hazard stripes
    b.box(s * 1.0, 1.0, 2.0, 0.3, 0.3, 2.4, STEEL, nc); // hose lockers
  }
  tailLights(b, 1.0, 1.2, 4.12);
  for (const z of [-3.4, 1.4, 3.0]) for (const x of [-1.1, 1.1]) wheel(b, x, 0.55, z, 0.55, 0.4);
  // Detail: hand rails along the walkway, a ladder up the back, fire extinguishers,
  // valves and a hose reel, a blank orange hazard plate, reflectors.
  for (const s of [-1, 1]) {
    b.box(s * 0.35, 3.85, 1.0, 0.04, 0.04, 5.0, STEEL, nc); // hand rails
    for (const z of [-1.4, 0.0, 1.0, 2.0, 3.4]) b.box(s * 0.35, 3.6, z, 0.04, 0.5, 0.04, STEEL, nc);
    b.rod(s * 1.18, 1.35, -1.75, 0.09, 0.45, 0xb02020, { collide: false }); // fire extinguishers
    b.box(s * 1.16, 1.65, -1.75, 0.05, 0.08, 0.05, GUNMETAL, nc);
    for (const z of [1.2, 2.2, 3.2]) b.rod(s * 1.17, 0.85, z, 0.09, 0.04, 0xb8a020, { rollDeg: 90, collide: false }); // valve wheels
    reflectors(b, s * 1.26, 1.0, [-1.6, 0.2, 2.0, 3.8]);
  }
  ladder(b, 0, 1.0, 3.35, 3.98);
  b.rod(0, 1.25, 3.9, 0.3, 0.6, GUNMETAL, { rollDeg: 90, collide: false }); // hose reel
  b.rod(0, 1.25, 3.9, 0.32, 0.4, 0x1a1a1a, { rollDeg: 90, collide: false });
  b.box(0, 2.15, -1.95, 0.6, 0.4, 0.03, 0xd87a20, nc); // hazard plate (blank)
  towShackles(b, 0.7, 0.85, -4.95);
};

/** Mine-resistant patrol vehicle: tall armoured 4×4 with small thick windows and a roof gun. ~6.5 m long. */
export const mrap: Draw = (b) => {
  const paint = DARK_TAN;
  b.box(0, 0.95, 0, 1.6, 0.4, 6.0, GUNMETAL, nc);
  b.box(0, 1.05, 0.2, 2.2, 0.5, 5.0, paint, { pitchDeg: 0, jitter: 0.08 }); // V-hull belly
  b.box(0, 2.05, 0.4, 2.5, 1.6, 4.6, paint, { jitter: 0.08 }); // armoured body
  b.box(0, 1.6, -2.5, 2.4, 0.9, 1.4, paint, { jitter: 0.08 }); // engine bay
  b.box(0, 2.3, -1.95, 2.3, 0.9, 0.5, paint, { pitchDeg: -25, jitter: 0.08 }); // sloped front of the cab
  b.box(0, 2.45, -2.13, 1.9, 0.45, 0.06, GLASS, { collide: false, pitchDeg: -25 });
  for (const s of [-1, 1]) {
    for (const z of [-1.2, 0.2, 1.5]) b.box(s * 1.26, 2.4, z, 0.05, 0.4, 0.55, GLASS, nc);
    b.box(s * 1.32, 1.35, -0.4, 0.25, 0.12, 1.2, GUNMETAL, nc); // steps
    b.box(s * 1.3, 2.1, 2.2, 0.15, 0.9, 0.9, DARK_OLIVE, nc); // stowage
  }
  b.box(0, 2.0, 2.73, 1.1, 1.4, 0.06, 0x6f6448, nc); // rear door
  for (let i = -4; i <= 4; i++) b.box(i * 0.22, 1.6, -3.22, 0.06, 0.55, 0.04, GUNMETAL, nc);
  b.box(0, 1.0, -3.3, 2.5, 0.3, 0.25, STEEL, nc);
  headlights(b, 0.9, 1.6, -3.22);
  tailLights(b, 1.05, 1.6, 2.72);
  // Roof turret ring with a shielded gun.
  b.rod(0, 2.92, 0.6, 0.7, 0.14, GUNMETAL, nc);
  pintleGun(b, 0, 2.95, 0.6, true);
  for (const s of [-1, 1]) b.box(s * 0.62, 3.25, 0.6, 0.05, 0.55, 0.9, paint, nc); // side shields
  antenna(b, -1.0, 2.85, 2.2, 2.6);
  antenna(b, 1.0, 2.85, 2.2, 2.2);
  for (const z of [-2.2, 1.9]) for (const x of [-1.12, 1.12]) wheel(b, x, 0.62, z, 0.62, 0.45);
  // Detail: bolted armour panels, grab handles, a spare wheel on the back door, roof
  // basket with kit, smoke launchers, camera pods, a ladder and tow shackles.
  for (const s of [-1, 1]) {
    bolts(b, s * 1.265, 2.78, -1.6, 2.4, 10);
    bolts(b, s * 1.265, 1.32, -1.6, 2.4, 10);
    for (const z of [-0.6, 0.9]) b.box(s * 1.28, 2.1, z, 0.04, 0.04, 0.35, STEEL, nc); // grab handles
    b.box(s * 1.27, 1.95, -0.5, 0.02, 1.0, 0.02, 0x6f6448, nc); // door shut lines
    for (let i = 0; i < 4; i++) b.rod(s * 1.0, 2.95, -1.4 + i * 0.13, 0.06, 0.28, DARK_OLIVE, { rollDeg: s * -60, collide: false }); // smoke launchers
    b.box(s * 1.18, 2.95, -2.05, 0.12, 0.1, 0.12, GUNMETAL, nc); // camera pods
    b.box(s * 1.2, 1.25, -3.1, 0.25, 0.3, 0.3, GUNMETAL, nc); // front wheel arch guards
    reflectors(b, s * 1.26, 1.5, [-2.8, 2.5]);
  }
  b.rod(0, 2.1, 2.95, 0.5, 0.35, TYRE, { pitchDeg: 90, collide: false }); // spare wheel on the door
  b.rod(0, 2.1, 3.1, 0.26, 0.05, HUB, { pitchDeg: 90, collide: false });
  b.box(0, 2.9, 1.9, 1.8, 0.05, 1.1, GUNMETAL, nc); // roof basket
  for (const s of [-1, 1]) b.box(s * 0.9, 3.0, 1.9, 0.04, 0.2, 1.1, GUNMETAL, nc);
  rucksack(b, -0.45, 2.92, 1.9);
  ammoBoxes(b, 0.45, 2.92, 1.6, 2);
  ladder(b, -0.95, 0.9, 2.7, 2.78);
  towShackles(b, 0.8, 1.0, -3.45);
  convoyLights(b, 1.12, 1.85, -3.22);
};

/** Eight-wheeled armoured personnel carrier hull. ~7.5 m long. Its turret is apcTurret. */
export const apcHull: Draw = (b) => {
  b.box(0, 1.1, 0.3, 2.5, 0.6, 6.6, DARK_TAN, { jitter: 0.06 }); // lower hull
  b.box(0, 1.85, 0.3, 2.9, 1.0, 6.6, TAN, { jitter: 0.08 }); // upper hull
  b.box(0, 1.45, -3.4, 2.9, 1.3, 1.2, TAN, { pitchDeg: 35, jitter: 0.08 }); // glacis
  b.box(0, 1.6, -3.6, 2.6, 0.12, 0.6, DARK_TAN, { pitchDeg: 35, collide: false }); // trim vane
  headlights(b, 1.0, 1.7, -3.15);
  for (const s of [-1, 1]) {
    for (const z of [-1.6, 0.4, 2.2]) b.box(s * 1.48, 1.95, z, 0.12, 0.5, 1.4, DARK_TAN, nc); // stowage bins
    b.box(s * 1.47, 2.35, 0.3, 0.06, 0.06, 6.2, STEEL, nc); // tow cable
  }
  b.box(0, 1.85, 3.62, 1.4, 1.0, 0.06, DARK_TAN, nc); // rear ramp
  b.box(-0.8, 2.38, -2.1, 0.7, 0.08, 0.7, DARK_TAN, nc); // driver's hatch
  for (const x of [-1.05, -0.8, -0.55]) b.box(x, 2.45, -2.5, 0.14, 0.1, 0.08, GLASS, nc); // periscopes
  b.box(0.7, 2.38, 2.4, 0.9, 0.08, 0.9, DARK_TAN, nc); // troop hatches
  b.box(-0.7, 2.38, 2.4, 0.9, 0.08, 0.9, DARK_TAN, nc);
  tailLights(b, 1.2, 1.9, 3.63);
  antenna(b, -1.2, 2.35, 3.2, 2.8);
  for (const z of [-2.6, -1.1, 1.0, 2.5]) for (const x of [-1.3, 1.3]) wheel(b, x, 0.6, z, 0.6, 0.45);
  // Detail: bolted add-on armour along the sides, mud flaps, pioneer tools, a net rolled
  // on the rear deck, jerrycans on the ramp, grab rails, tow shackles and wading lights.
  for (const s of [-1, 1]) {
    bolts(b, s * 1.465, 1.5, -2.8, 3.4, 14);
    bolts(b, s * 1.465, 2.25, -2.8, 3.4, 14);
    for (const z of [-3.15, -0.35, 3.15]) b.box(s * 1.3, 0.9, z, 0.45, 0.4, 0.03, TYRE, nc); // mud flaps
    b.box(s * 1.47, 1.6, -2.9, 0.04, 0.04, 0.6, STEEL, nc); // grab rails
    reflectors(b, s * 1.47, 1.35, [-2.95, 3.4]);
  }
  pioneerTools(b, -1.47, 1.7, 1.35);
  rolledNet(b, 2.52, 3.1, 2.4, 0.15);
  for (let i = 0; i < 3; i++) b.box(-0.45 + i * 0.3, 1.85, 3.72, 0.26, 0.48, 0.16, i % 2 ? DARK_OLIVE : 0x4f5a2a, nc); // jerrycans on the ramp
  for (const s of [-1, 1]) b.box(s * 0.68, 1.4, 3.68, 0.08, 0.5, 0.08, GUNMETAL, nc); // ramp hinges
  towShackles(b, 0.9, 1.05, -3.85);
  convoyLights(b, 1.25, 2.05, -3.2);
};

/** The APC's small turret and cannon, in hull coordinates. */
export const apcTurret: Draw = (b) => {
  b.box(0, 2.7, -0.3, 1.4, 0.6, 1.7, TAN, { jitter: 0.08 });
  b.box(0, 2.65, -1.25, 1.2, 0.45, 0.4, TAN, { pitchDeg: -25, collide: false });
  b.box(0, 2.75, -1.45, 0.4, 0.35, 0.3, DARK_TAN, nc); // mantlet
  b.rod(0, 2.75, -2.6, 0.07, 2.2, STEEL, { pitchDeg: -90, collide: false });
  b.rod(0, 2.75, -3.7, 0.11, 0.25, GUNMETAL, { pitchDeg: -90, collide: false }); // muzzle brake
  b.rod(0.25, 2.72, -1.9, 0.03, 0.8, GUNMETAL, { pitchDeg: -90, collide: false }); // coaxial gun
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.rod(s * 0.62, 2.85 + i * 0.12, -0.9, 0.05, 0.3, DARK_OLIVE, { pitchDeg: -60, collide: false }); // smoke launchers
  b.box(0.35, 3.12, 0.1, 0.3, 0.25, 0.3, GUNMETAL, nc); // sight
  antenna(b, -0.5, 3.0, 0.4, 2.2);
  // Detail: a stowage box on the turret's back, a sight cover, grab handles and a hatch.
  b.box(0, 2.72, 0.7, 1.3, 0.4, 0.3, DARK_TAN, nc);
  b.box(-0.35, 3.02, 0.05, 0.55, 0.05, 0.55, DARK_TAN, nc); // commander's hatch
  for (const s of [-1, 1]) b.box(s * 0.71, 2.85, -0.3, 0.03, 0.04, 0.5, STEEL, nc);
  b.box(0.35, 3.26, 0.1, 0.32, 0.03, 0.32, GUNMETAL, nc);
  rucksack(b, 0.4, 2.92, 0.7);
};

/** Main battle tank hull on tracks. ~7 m long. Its turret is tankTurret. */
export const tankHull: Draw = (b) => {
  for (const s of [-1, 1]) {
    const x = s * 1.55;
    b.box(x, 0.6, 0, 0.75, 1.1, 7.0, 0x2a2a24, { jitter: 0.05 }); // track
    for (let i = 0; i < 7; i++) b.rod(x + s * 0.02, 0.45, -2.7 + i * 0.9, 0.38, 0.72, 0x3a3c30, { rollDeg: 90, collide: false }); // road wheels
    b.rod(x + s * 0.02, 0.8, -3.35, 0.45, 0.72, 0x34362b, { rollDeg: 90, collide: false }); // idler
    b.rod(x + s * 0.02, 0.8, 3.35, 0.45, 0.72, 0x34362b, { rollDeg: 90, collide: false }); // drive sprocket
    b.box(s * 1.78, 1.05, 0, 0.08, 0.6, 6.8, 0x50543a, nc); // side skirts
    for (let i = 0; i < 5; i++) b.box(s * 1.83, 1.05, -2.8 + i * 1.4, 0.03, 0.56, 0.05, 0x3f4230, nc); // skirt panel joins
  }
  b.box(0, 1.2, 0.2, 3.4, 0.9, 6.4, GREEN_GREY, { jitter: 0.06 });
  b.box(0, 1.25, -3.4, 3.3, 0.8, 1.0, GREEN_GREY, { pitchDeg: 28, jitter: 0.06 }); // glacis
  headlights(b, 1.3, 1.5, -3.75);
  b.box(-0.9, 1.68, -2.6, 0.7, 0.06, 0.6, 0x4a4d30, nc); // driver's hatch
  // Engine deck: grilles and exhausts; fuel drums on the back.
  for (let i = 0; i < 6; i++) b.box(0, 1.66, 1.8 + i * 0.25, 2.4, 0.03, 0.1, 0x2a2c22, nc);
  for (const s of [-1, 1]) b.box(s * 1.1, 1.3, 3.42, 0.5, 0.25, 0.06, GUNMETAL, nc);
  for (const s of [-1, 1]) b.rod(s * 0.6, 1.55, 3.65, 0.3, 1.0, 0x3d4a2a, { rollDeg: 90, collide: false });
  b.box(0, 1.25, 3.42, 3.0, 0.08, 0.08, STEEL, nc); // tow bar
  // Detail: track shoes on the top run, reactive armour tiles on the glacis, spare
  // track links, tow cables along the skirts, tools and a stowage box at the back.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 24; i++) b.box(s * 1.55, 1.155, -3.3 + i * 0.285, 0.74, 0.02, 0.12, 0x1d1d19, nc); // track shoes
    b.rod(s * 1.84, 1.25, 0, 0.035, 6.2, 0x3a3a32, { pitchDeg: 90, collide: false }); // tow cables
    for (const z of [-3.2, 3.2]) b.box(s * 1.84, 1.25, z, 0.06, 0.1, 0.18, STEEL, nc); // cable eyes
    pioneerTools(b, s * 1.75, 1.82, 1.0);
  }
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
    b.box(-1.25 + i * 0.5, 1.45 + r * 0.33, -3.48 + r * 0.17, 0.46, 0.3, 0.14, 0x4f5333, { pitchDeg: 28, collide: false }); // reactive armour
  }
  for (let i = 0; i < 4; i++) b.box(-0.6 + i * 0.4, 1.0, -3.95, 0.36, 0.08, 0.2, 0x2a2a24, { pitchDeg: 60, collide: false }); // spare track links
  b.box(0, 1.85, 3.25, 1.4, 0.35, 0.3, DARK_OLIVE, nc); // rear stowage box
  for (const s of [-1, 1]) b.box(s * 1.6, 1.9, -3.1, 0.4, 0.04, 0.3, 0x3f4230, nc); // mud guards
  towShackles(b, 1.1, 0.95, -3.85);
};

/** The tank's turret, long gun and commander's hatch, in hull coordinates. */
export const tankTurret: Draw = (b) => {
  b.box(0, 2.05, 0.5, 2.6, 0.8, 3.2, GREEN_GREY, { jitter: 0.06 });
  b.box(0, 2.05, -1.35, 2.2, 0.7, 0.6, GREEN_GREY, { pitchDeg: -20 });
  // Armour blocks on the turret front.
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.box(s * (0.55 + i * 0.32), 2.15, -1.05, 0.28, 0.5, 0.25, 0x4f5333, { collide: false, yawDeg: s * 18 });
  b.box(0, 2.05, -1.55, 0.7, 0.55, 0.3, 0x4a4d30, nc); // mantlet
  b.rod(0, 2.1, -3.9, 0.1, 5, 0x4a4d30, { pitchDeg: -90, collide: false });
  b.rod(0, 2.1, -3.2, 0.16, 0.7, 0x4a4d30, { pitchDeg: -90, collide: false }); // fume extractor
  b.rod(0, 2.1, -6.3, 0.13, 0.2, GUNMETAL, { pitchDeg: -90, collide: false }); // muzzle
  // Commander's cupola with a machine gun, loader's hatch, sights.
  b.rod(0.6, 2.5, 1.0, 0.38, 0.3, 0x4a4d30, nc);
  pintleGun(b, 0.6, 2.6, 1.0, false);
  b.box(-0.6, 2.47, 0.9, 0.6, 0.06, 0.6, 0x4a4d30, nc);
  b.box(-0.9, 2.6, -0.4, 0.35, 0.35, 0.4, GUNMETAL, nc);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.rod(s * 1.3, 2.25 + i * 0.1, -0.3, 0.05, 0.3, DARK_OLIVE, { pitchDeg: -55, collide: false });
  // Bustle rack with stowed kit.
  b.box(0, 2.25, 2.3, 2.4, 0.06, 0.8, GUNMETAL, nc);
  b.box(-0.5, 2.5, 2.3, 0.9, 0.4, 0.6, CANVAS, nc);
  b.box(0.6, 2.45, 2.3, 0.6, 0.35, 0.6, DARK_OLIVE, nc);
  antenna(b, -1.0, 2.45, 1.8, 3);
  antenna(b, 1.0, 2.45, 1.8, 2.4);
  // Detail: stowage boxes on the turret sides, a wind sensor mast, laser warning
  // receivers, a rolled tarp on the bustle, grab rails and the gun's travel lock.
  for (const s of [-1, 1]) {
    b.box(s * 1.38, 2.05, 0.9, 0.2, 0.5, 1.6, 0x4f5333, nc); // side stowage boxes
    b.box(s * 1.49, 2.25, 0.9, 0.02, 0.04, 1.4, GUNMETAL, nc); // their lids
    b.box(s * 1.2, 2.5, -0.6, 0.12, 0.12, 0.12, GUNMETAL, nc); // laser warning receivers
    b.box(s * 1.31, 2.35, 0.1, 0.03, 0.04, 0.6, STEEL, nc); // grab rails
  }
  b.box(0.15, 2.75, 1.8, 0.03, 0.6, 0.03, 0x1a1a1a, nc); // wind sensor mast
  b.box(0.15, 3.07, 1.8, 0.08, 0.06, 0.08, GUNMETAL, nc);
  rolledNet(b, 2.78, 2.55, 2.0, 0.14);
  ammoBoxes(b, 0.65, 2.28, 2.0, 2);
};

/** Missile launcher truck hull: 6×6 chassis, cab and launcher base. Its launcher (four tubes) is samLauncher. */
export const samHull: Draw = (b) => {
  b.box(0, 0.95, 0, 1.3, 0.3, 8.0, GUNMETAL, nc);
  b.box(0, 1.95, -3.0, 2.4, 1.5, 2.0, OLIVE, { jitter: 0.1 });
  b.box(0, 1.45, -4.25, 2.3, 0.8, 0.6, OLIVE, { jitter: 0.1 });
  for (let i = -4; i <= 4; i++) b.box(i * 0.2, 1.45, -4.56, 0.06, 0.55, 0.04, GUNMETAL, nc);
  headlights(b, 0.85, 1.35, -4.57);
  b.box(0, 2.25, -4.01, 2.0, 0.6, 0.05, GLASS, nc);
  b.box(0, 1.55, 1.2, 2.5, 0.7, 5.4, OLIVE, { jitter: 0.1 }); // flatbed
  b.box(0, 2.1, 0.8, 1.2, 0.4, 1.2, DARK_OLIVE, nc); // turntable
  for (const s of [-1, 1]) {
    b.box(s * 1.3, 0.7, 3.3, 0.2, 0.9, 0.2, STEEL, nc); // stabiliser legs
    b.box(s * 1.3, 0.25, 3.3, 0.5, 0.1, 0.5, STEEL, nc);
  }
  b.box(0, 2.6, -1.6, 1.6, 0.8, 0.8, DARK_OLIVE, nc); // radar housing behind the cab
  b.box(0, 3.3, -1.6, 1.5, 0.9, 0.08, 0xb0b4a8, { collide: false, pitchDeg: -15 }); // radar face
  tailLights(b, 1.0, 1.3, 3.92);
  for (const z of [-3.2, 1.6, 3.0]) for (const x of [-1.1, 1.1]) wheel(b, x, 0.55, z, 0.55, 0.4);
  // Detail: a generator box, cable reels, the crew ladder, toolboxes, reflectors and
  // a roof rack on the cab.
  for (const s of [-1, 1]) {
    b.box(s * 1.05, 0.95, 2.4, 0.35, 0.45, 0.8, GUNMETAL, nc); // toolboxes
    b.box(s * 1.21, 1.95, -2.55, 0.02, 0.05, 0.15, GUNMETAL, nc); // door handles
    b.box(s * 1.21, 2.25, -3.0, 0.04, 0.55, 1.1, GLASS, nc); // door windows
    reflectors(b, s * 1.26, 1.3, [-1.0, 0.8, 2.6]);
  }
  b.box(0.75, 2.15, 2.9, 0.8, 0.7, 0.8, DARK_OLIVE, nc); // generator
  for (let i = 0; i < 4; i++) b.box(0.75, 2.0 + i * 0.12, 3.31, 0.6, 0.03, 0.02, GUNMETAL, nc); // its grille
  b.rod(-0.75, 2.25, 2.9, 0.4, 0.3, 0x2a2a22, { rollDeg: 90, collide: false }); // cable reel
  b.rod(-0.75, 2.25, 2.9, 0.15, 0.4, STEEL, { rollDeg: 90, collide: false });
  ladder(b, -0.9, 0.6, 1.8, 3.95);
  b.box(0, 2.76, -3.0, 1.9, 0.06, 1.3, GUNMETAL, nc); // cab roof rack
  jerrycans(b, -0.3, 2.79, -3.0, 3);
  antenna(b, 1.0, 2.7, -2.4, 2.4);
};

/** The four-tube missile launcher, raised at 55° over the cab, in hull coordinates. */
export const samLauncher: Draw = (b) => {
  const pitch = -35;
  const half = 1.8;
  const a = (pitch * Math.PI) / 180;
  for (const x of [-0.42, 0.42]) {
    for (const y of [3.35, 3.95]) {
      b.rod(x, y, 1.6, 0.27, half * 2, 0x5e6340, { pitchDeg: pitch, jitter: 0.05 });
      b.rod(x, y + Math.cos(a) * half, 1.6 + Math.sin(a) * half, 0.2, 0.05, 0xd84020, { pitchDeg: pitch, collide: false }); // red end caps
    }
  }
  b.box(0, 2.5, 2.2, 1.5, 0.5, 1.4, DARK_OLIVE, nc); // cradle
};

/*
 * Civilian vehicles take a paint colour, picked per vehicle.
 */

/** Family hatchback, ~4.2 m: body, glasshouse, roof, bumpers, lights and mirrors. Right-hand drive. */
export const car = (b: StaticBuilder, paint: number): void => {
  b.box(0, 0.6, 0, 1.75, 0.6, 4.1, paint, { jitter: 0.05 });
  b.box(0, 0.78, -1.6, 1.7, 0.25, 0.9, paint, { pitchDeg: 8, collide: false }); // bonnet slope
  b.box(0, 1.2, 0.35, 1.6, 0.62, 2.3, GLASS, nc); // windows all round
  b.box(0, 1.53, 0.45, 1.62, 0.06, 2.0, paint, nc); // roof
  for (const s of [-1, 1]) b.box(s * 0.78, 1.2, -0.75, 0.06, 0.62, 0.12, paint, nc); // A-pillars
  b.box(0, 1.2, 1.45, 1.62, 0.62, 0.12, paint, nc); // tailgate pillar
  for (const s of [-1, 1]) {
    b.box(s * 0.92, 1.0, -0.7, 0.12, 0.08, 0.06, 0x1a1a1a, nc); // mirrors
    b.box(s * 0.6, 0.72, -2.06, 0.32, 0.12, 0.04, LAMP, nc);
    b.box(s * 0.65, 0.78, 2.06, 0.28, 0.14, 0.04, TAIL, nc);
  }
  b.box(0, 0.42, -2.08, 1.78, 0.2, 0.08, 0x2a2a2a, nc); // bumpers
  b.box(0, 0.42, 2.08, 1.78, 0.2, 0.08, 0x2a2a2a, nc);
  b.box(0, 0.58, -2.07, 0.5, 0.1, 0.02, 0xe8e8e0, nc); // number plates
  b.box(0, 0.58, 2.07, 0.5, 0.1, 0.02, 0xe8c84a, nc);
  for (const z of [-1.3, 1.3]) for (const x of [-0.82, 0.82]) wheel(b, x, 0.33, z, 0.33, 0.22);
};

/**
 * Supercar, ~4.6 m: a low mid-engined wedge (generic, no real make). Sharp
 * nose and splitter, raked windscreen, side intakes, engine cover behind the
 * cabin, a rear wing on struts, diffuser and quad exhausts, big wheels with
 * bright rims and coloured brake calipers.
 */
export const supercar = (b: StaticBuilder, paint: number): void => {
  const CARBON = 0x141416;
  const RIM = 0xc9cdd2;
  // Body: a low tub, the nose sloping down to the front, the tail kicking up.
  b.box(0, 0.48, 0.15, 1.98, 0.42, 4.2, paint, { jitter: 0.03 });
  b.box(0, 0.6, -1.7, 1.94, 0.12, 1.25, paint, { pitchDeg: -9, collide: false }); // bonnet
  b.box(0, 0.38, -2.18, 1.9, 0.2, 0.3, paint, nc); // nose tip
  b.box(0, 0.24, -2.3, 1.95, 0.04, 0.22, CARBON, nc); // splitter
  b.box(0, 0.42, -2.34, 0.9, 0.12, 0.04, 0x0c0c0c, nc); // grille
  // Cabin: raked windscreen, glass sides, a short roof, then the engine cover.
  b.box(0, 0.88, -0.75, 1.44, 0.04, 0.95, GLASS, { pitchDeg: -27, collide: false });
  b.box(0, 0.89, 0.2, 1.46, 0.34, 1.2, GLASS, nc);
  b.box(0, 1.08, 0.15, 1.36, 0.05, 0.95, paint, nc); // roof
  b.box(0, 0.86, 1.3, 1.5, 0.05, 1.2, CARBON, { pitchDeg: 9, collide: false }); // engine cover louvres
  for (const z of [1.05, 1.3, 1.55]) b.box(0, 0.86 - (z - 1.3) * 0.16 + 0.03, z, 1.3, 0.02, 0.05, paint, nc);
  for (const s of [-1, 1]) {
    b.box(s * 0.99, 0.56, 0.75, 0.04, 0.24, 0.9, 0x0c0c0c, nc); // side intake
    b.box(s * 1.0, 0.36, 0.1, 0.03, 0.06, 2.6, CARBON, nc); // side skirt
    b.box(s * 1.04, 0.86, -0.4, 0.14, 0.07, 0.12, paint, nc); // mirror
    b.box(s * 0.94, 0.86, -0.4, 0.08, 0.03, 0.03, CARBON, nc); // mirror stalk
    b.box(s * 0.66, 0.6, -2.22, 0.44, 0.04, 0.06, 0xe8f4ff, { yawDeg: s * 12, collide: false }); // LED headlight
    b.box(s * 0.55, 0.85, 2.0, 0.06, 0.32, 0.12, CARBON, nc); // wing strut
  }
  // Tail: wing, light bar, diffuser, exhausts.
  b.box(0, 1.03, 2.05, 1.92, 0.05, 0.42, CARBON, nc);
  for (const s of [-1, 1]) b.box(s * 0.96, 0.98, 2.05, 0.03, 0.16, 0.46, CARBON, nc); // wing end plates
  b.box(0, 0.68, 2.26, 1.75, 0.05, 0.04, 0xe01818, nc);
  b.box(0, 0.3, 2.22, 1.8, 0.14, 0.16, CARBON, nc);
  for (const x of [-0.3, -0.16, 0.16, 0.3]) b.rod(x, 0.36, 2.28, 0.045, 0.1, 0xb8bcc0, { pitchDeg: 90, collide: false });
  b.box(0, 0.5, -2.36, 0.5, 0.1, 0.02, 0xe8e8e0, nc); // number plates
  b.box(0, 0.5, 2.27, 0.5, 0.1, 0.02, 0xe8c84a, nc);
  // Wheels: low-profile tyres, bright rims, a caliper peeking through.
  for (const z of [-1.45, 1.4]) {
    for (const s of [-1, 1]) {
      placeWheel(b, s * 0.88, 0.36, z, (b, x, y, z) => {
        const s = Math.sign(x);
        b.rod(x, y, z, 0.36, 0.3, TYRE, { rollDeg: 90, collide: false });
        b.rod(x + s * 0.08, y, z, 0.27, 0.16, RIM, { rollDeg: 90, collide: false });
        b.rod(x + s * 0.16, y, z, 0.06, 0.03, 0x2a2a2a, { rollDeg: 90, collide: false });
      });
      b.box(s * 0.88 + s * 0.12, 0.47, z - 0.08, 0.05, 0.12, 0.2, 0xd8b020, nc); // caliper (stays on the hub carrier)
    }
  }
};

/** Delivery van, ~5 m: tall load box, cab glass, sliding door line. */
export const van = (b: StaticBuilder, paint: number): void => {
  b.box(0, 1.25, 0.3, 1.95, 1.9, 4.2, paint, { jitter: 0.05 });
  b.box(0, 0.8, -2.15, 1.9, 0.9, 0.9, paint, { jitter: 0.05 }); // nose
  b.box(0, 1.6, -1.76, 1.8, 0.75, 0.08, GLASS, { collide: false, pitchDeg: -25 });
  for (const s of [-1, 1]) {
    b.box(s * 0.98, 1.55, -1.25, 0.03, 0.6, 0.8, GLASS, nc);
    b.box(s * 0.99, 1.2, 0.3, 0.02, 1.6, 0.04, 0x2a2a2a, nc); // door shut lines
    b.box(s * 1.05, 1.4, -1.65, 0.12, 0.2, 0.06, 0x1a1a1a, nc);
    b.box(s * 0.65, 0.95, -2.61, 0.3, 0.14, 0.04, LAMP, nc);
    b.box(s * 0.8, 0.9, 2.41, 0.2, 0.3, 0.04, TAIL, nc);
  }
  b.box(0, 0.45, -2.62, 1.95, 0.22, 0.1, 0x2a2a2a, nc);
  b.box(0, 0.45, 2.45, 1.95, 0.22, 0.1, 0x2a2a2a, nc);
  for (const z of [-1.75, 1.6]) for (const x of [-0.88, 0.88]) wheel(b, x, 0.36, z, 0.36, 0.24);
};

/** Bicycle, ~1.8 m: two thin wheels, a diamond frame, saddle and bars. */
export const bicycle = (b: StaticBuilder, paint: number): void => {
  for (const z of [-0.55, 0.55]) {
    b.rod(0, 0.35, z, 0.35, 0.04, 0x161616, { rollDeg: 90, collide: false });
    b.rod(0, 0.35, z, 0.05, 0.08, STEEL, { rollDeg: 90, collide: false });
  }
  b.box(0, 0.62, -0.05, 0.04, 0.04, 0.85, paint, { collide: false, pitchDeg: 8 }); // top tube
  b.box(0, 0.5, 0.12, 0.04, 0.55, 0.04, paint, { collide: false, pitchDeg: -15 }); // seat tube
  b.box(0, 0.48, -0.3, 0.04, 0.04, 0.65, paint, { collide: false, pitchDeg: -35 }); // down tube
  b.box(0, 0.35, 0.35, 0.04, 0.04, 0.45, paint, nc); // chain stay
  b.box(0, 0.6, -0.5, 0.04, 0.5, 0.04, STEEL, { collide: false, pitchDeg: 15 }); // fork
  b.box(0, 0.9, -0.5, 0.55, 0.04, 0.04, 0x1a1a1a, nc); // handlebars
  b.box(0, 0.92, 0.2, 0.12, 0.05, 0.24, 0x1a1a1a, nc); // saddle
};

/** A straight tube of the roll cage between two points that share an x (side bars) or a z (hoops). */
function tube(b: StaticBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: number): void {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const at = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] as const;
  const t = 0.075;
  if (Math.abs(y1 - y0) < 1e-6) {
    // Level: along x or along z.
    if (Math.abs(z1 - z0) < 1e-6) b.box(...at, len, t, t, colour, nc);
    else b.box(...at, t, t, len, colour, nc);
  } else if (Math.abs(x1 - x0) < 1e-6) {
    b.box(...at, t, len, t, colour, { collide: false, pitchDeg: (Math.atan2(z1 - z0, y1 - y0) * 180) / Math.PI });
  } else {
    b.box(...at, t, len, t, colour, { collide: false, rollDeg: (Math.atan2(-(x1 - x0), y1 - y0) * 180) / Math.PI });
  }
}

/**
 * Black off-roader, ~5 m: a high open tub on big lugged tyres, a tubular roll
 * cage over the top with an LED light bar across the front of it, a winch
 * bumper, rock sliders and a snorkel. Two seats up front (right-hand drive),
 * a bench in the back, and a raised seat on the rear deck behind the cage to
 * sit up on and shoot from. Always black: it ignores the paint.
 */
export const offroader = (b: StaticBuilder): void => {
  const BLACK = 0x17181b;
  const MATTE = 0x0b0b0c;
  const CAGE = 0x222326;
  const SEAT = 0x26262a;
  // Chassis, skid plate and the tub on top.
  b.box(0, 0.8, 0, 1.3, 0.2, 4.5, GUNMETAL, nc);
  b.box(0, 0.68, -1.85, 1.2, 0.06, 1.0, STEEL, nc); // skid plate
  b.box(0, 1.02, 0.45, 1.3, 0.25, 2.2, MATTE, nc); // tub floor, between the wheels
  b.box(0, 1.3, 0.45, 1.86, 0.5, 3.1, BLACK, { jitter: 0.03 }); // tub sides
  b.box(0, 1.37, -1.68, 1.8, 0.5, 1.3, BLACK, { jitter: 0.03 }); // bonnet
  b.box(0, 1.64, -1.6, 0.62, 0.06, 0.55, MATTE, nc); // bonnet vent
  b.box(0, 1.33, -2.34, 1.56, 0.42, 0.05, MATTE, nc); // grille
  for (let i = -3; i <= 3; i++) b.box(i * 0.17, 1.33, -2.37, 0.05, 0.36, 0.03, 0x3a3b3e, nc);
  for (const s of [-1, 1]) {
    b.rod(s * 0.6, 1.36, -2.38, 0.13, 0.05, LAMP, { pitchDeg: 90, collide: false }); // round headlights
    b.rod(s * 0.6, 1.36, -2.36, 0.16, 0.04, MATTE, { pitchDeg: 90, collide: false });
  }
  // Winch bumper with the winch and a hook, tow points.
  b.box(0, 0.92, -2.52, 2.06, 0.3, 0.26, MATTE, nc);
  b.rod(0, 0.98, -2.62, 0.1, 0.7, GUNMETAL, { rollDeg: 90, collide: false });
  b.box(0, 0.86, -2.7, 0.08, 0.12, 0.06, 0x8a1a1a, nc);
  for (const s of [-1, 1]) b.box(s * 0.75, 0.86, -2.66, 0.08, 0.14, 0.08, 0x8a1a1a, nc);
  // Fender flares over the big wheels, rock sliders, steps.
  for (const s of [-1, 1]) {
    for (const z of [-1.6, 1.55]) {
      b.box(s * 1.0, 1.2, z, 0.3, 0.08, 1.35, MATTE, nc);
      b.box(s * 1.08, 1.05, z - 0.65, 0.14, 0.3, 0.08, MATTE, { collide: false, pitchDeg: 25 });
      b.box(s * 1.08, 1.05, z + 0.65, 0.14, 0.3, 0.08, MATTE, { collide: false, pitchDeg: -25 });
    }
    b.box(s * 0.98, 0.92, -0.05, 0.14, 0.12, 1.7, STEEL, nc); // rock slider
    b.box(s * 0.96, 1.58, -1.0, 0.1, 0.08, 0.14, MATTE, nc); // mirror arm
    b.box(s * 1.03, 1.68, -1.0, 0.06, 0.16, 0.22, MATTE, nc); // mirror
    b.box(s * 0.94, 1.18, 2.02, 0.12, 0.14, 0.05, TAIL, nc); // tail lights
  }
  // Snorkel up the left side of the windscreen.
  b.box(-1.0, 1.95, -1.05, 0.11, 1.0, 0.11, MATTE, nc);
  b.box(-1.0, 2.48, -1.12, 0.14, 0.14, 0.22, MATTE, nc);
  // Windscreen in its frame, dashboard and steering wheel (right-hand drive).
  b.box(0, 1.86, -0.98, 1.7, 0.56, 0.04, GLASS, { collide: false, pitchDeg: -12 });
  b.box(0, 2.15, -0.92, 1.78, 0.07, 0.08, BLACK, nc);
  b.box(0, 1.6, -0.72, 1.7, 0.2, 0.32, MATTE, nc);
  b.rod(0.48, 1.78, -0.55, 0.17, 0.04, MATTE, { pitchDeg: 65, collide: false });
  // Seats: two up front, a bench behind, and the raised seat on the deck.
  for (const x of [-0.48, 0.48]) {
    b.box(x, 1.47, 0.2, 0.55, 0.14, 0.55, SEAT, nc);
    b.box(x, 1.82, 0.48, 0.55, 0.65, 0.12, SEAT, nc);
  }
  b.box(0, 1.47, 1.2, 1.5, 0.14, 0.55, SEAT, nc);
  b.box(0, 1.8, 1.47, 1.5, 0.55, 0.1, SEAT, nc);
  b.box(0, 1.58, 2.0, 1.7, 0.1, 0.5, STEEL, nc); // rear deck
  b.box(0, 1.84, 1.98, 0.7, 0.12, 0.5, SEAT, nc); // gunner's seat
  b.box(0, 1.7, 1.98, 0.12, 0.22, 0.12, GUNMETAL, nc);
  // Roll cage: a hoop behind the windscreen, one behind the front seats, one
  // behind the bench, joined along the top, braced down to the back corners.
  const top = 2.62;
  for (const s of [-1, 1]) {
    const x = s * 0.86;
    tube(b, x, 1.55, -0.85, x, top, -0.85, CAGE);
    tube(b, x, 1.55, 0.6, x, top, 0.6, CAGE);
    tube(b, x, 1.55, 1.55, x, top, 1.55, CAGE);
    tube(b, x, top, -0.85, x, top, 1.55, CAGE);
    tube(b, x, top, 1.55, x, 1.62, 2.2, CAGE); // back stays
    tube(b, x, 2.0, -0.85, x, 2.0, 1.55, CAGE); // door bar
  }
  for (const z of [-0.85, 0.6, 1.55]) tube(b, -0.86, top, z, 0.86, top, z, CAGE);
  tube(b, -0.86, 1.62, 2.2, 0.86, 1.62, 2.2, CAGE);
  tube(b, -0.8, 2.15, 0.6, 0.8, 2.15, 0.6, CAGE); // harness bar
  // The gunner's grab bar: a hoop to hold on the top of the rear hoop.
  tube(b, -0.4, top, 1.55, -0.4, top + 0.25, 1.55, CAGE);
  tube(b, 0.4, top, 1.55, 0.4, top + 0.25, 1.55, CAGE);
  tube(b, -0.4, top + 0.25, 1.55, 0.4, top + 0.25, 1.55, CAGE);
  // LED light bar across the front of the cage (its glow is added by the car at night), and two pods on the windscreen corners.
  b.box(0, top + 0.1, -0.88, 1.56, 0.16, 0.16, MATTE, nc);
  b.box(0, top + 0.1, -0.965, 1.46, 0.08, 0.02, 0xf4f8ff, nc);
  for (const s of [-1, 1]) {
    b.box(s * 0.82, 2.24, -0.98, 0.16, 0.14, 0.12, MATTE, nc);
    b.box(s * 0.82, 2.24, -1.045, 0.12, 0.09, 0.02, 0xf4f8ff, nc);
  }
  // Spare wheel on the tailgate, rear bumper, jerrycan, antenna.
  b.rod(0, 1.15, 2.3, 0.46, 0.3, TYRE, { pitchDeg: 90, collide: false });
  b.rod(0, 1.15, 2.46, 0.26, 0.04, MATTE, { pitchDeg: 90, collide: false });
  b.box(0, 0.9, 2.24, 2.0, 0.26, 0.2, MATTE, nc);
  b.box(0.7, 1.78, 2.0, 0.18, 0.36, 0.3, 0x1f2a1f, nc);
  antenna(b, -0.86, top, 1.55, 1.4);
  // Big lugged tyres on black beadlock rims.
  for (const z of [-1.6, 1.55]) {
    for (const s of [-1, 1]) {
      placeWheel(b, s * 0.93, 0.55, z, (b, x, y, z) => {
        const out = Math.sign(x);
        b.rod(x, y, z, 0.53, 0.42, TYRE, { rollDeg: 90, collide: false });
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          const off = (k % 2 ? 0.09 : -0.09);
          b.box(x + off, y + Math.cos(a) * 0.54, z + Math.sin(a) * 0.54, 0.22, 0.06, 0.14, TYRE, { collide: false, pitchDeg: (a * 180) / Math.PI });
        }
        b.rod(x + out * 0.13, y, z, 0.32, 0.18, MATTE, { rollDeg: 90, collide: false });
        b.rod(x + out * 0.23, y, z, 0.33, 0.02, 0x2c2d30, { rollDeg: 90, collide: false }); // beadlock ring
        b.rod(x + out * 0.24, y, z, 0.09, 0.04, 0x3a3b3e, { rollDeg: 90, collide: false });
      });
    }
  }
};
