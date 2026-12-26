import { MathUtils } from 'three';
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
const CANVAS = 0x6b6a45;
const TYRE = 0x1c1c1c;
const HUB = 0x3a3d33;
const GLASS = 0x1f2a30;
const STEEL = 0x50555b;
const GUNMETAL = 0x2a2c2e;
const LAMP = 0xf2e6b0;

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

export function placeWheel(b: StaticBuilder, x: number, y: number, z: number, draw: WheelDraw): void {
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

/**
 * One rear lamp cluster, set in a black housing: a deep red lens ribbed across
 * with a brighter row in it, a reflector below and a clear reversing lens on
 * the inside. Red whether it's lit or not (what comes out of it is in
 * strike/carLamps.ts). `z` is the panel it's on; faces backwards.
 */
export function rearLamp(b: StaticBuilder, x: number, y: number, z: number, w: number, h: number, reverse = true): void {
  const s = Math.sign(x) || 1;
  b.box(x, y, z, w + 0.045, h + 0.045, 0.05, 0x0c0c0d, nc); // housing
  b.box(x, y, z + 0.018, w, h, 0.03, 0xa51016, nc); // lens
  const rows = Math.max(2, Math.round(h / 0.045));
  for (let i = 0; i < rows; i++) {
    const at = y - h / 2 + ((i + 0.5) * h) / rows;
    b.box(x, at, z + 0.034, w * 0.94, (h / rows) * 0.52, 0.008, i % 2 ? 0xd0202a : 0xf03a40, nc);
  }
  for (const k of [-0.25, 0.25]) b.box(x + k * w, y, z + 0.037, 0.006, h * 0.94, 0.006, 0x6d0a0e, nc);
  b.box(x + s * w * 0.12, y - h / 2 - 0.045, z + 0.012, w * 0.6, 0.03, 0.02, 0xc4181e, nc); // reflector
  if (reverse) {
    const r = x - s * (w * 0.5 + 0.045);
    b.box(r, y, z, 0.09, h + 0.045, 0.05, 0x0c0c0d, nc);
    b.box(r, y, z + 0.018, 0.07, h * 0.86, 0.03, 0xe9edf0, nc);
    b.box(r, y, z + 0.035, 0.055, h * 0.2, 0.006, 0xb9c0c6, nc);
  }
}

function tailLights(b: StaticBuilder, x: number, y: number, z: number): void {
  for (const s of [-1, 1]) rearLamp(b, s * x, y, z, 0.16, 0.1);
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

// The main battle tank's colours: a disruptive three-tone camouflage over olive drab,
// near-black running gear and dark glass in the sights.
const MBT = 0x454c37;
const MBT_DARK = 0x2c3126;
const MBT_LIGHT = 0x646a4b;
const MBT_SAND = 0x7a7354;
const MBT_TRACK = 0x1c1c19;
const MBT_RUBBER = 0x141414;
const MBT_WHEEL = 0x353a2c;
const SIGHT_GLASS = 0x16302f;
const CAMO = [MBT, MBT_DARK, MBT_LIGHT, MBT, MBT_SAND, MBT_DARK, MBT_LIGHT];

/** A few flat camouflage patches lying on a surface at height `y` (decals, not solid). */
function camoPatches(b: StaticBuilder, y: number, patches: [number, number, number, number, number][]): void {
  patches.forEach(([x, z, w, d, yaw], i) => b.box(x, y, z, w, 0.012, d, i % 3 === 0 ? MBT_SAND : i % 3 === 1 ? MBT_DARK : MBT_LIGHT, { yawDeg: yaw, collide: false }));
}

/** Main battle tank hull on tracks. ~7.3 m long. Its turret is tankTurret. */
export const tankHull: Draw = (b) => {
  for (const s of [-1, 1]) {
    const x = s * 1.42;
    // Tracks: the run on the ground, the top run with its grousers, and the links wrapping
    // round the drive sprocket (back) and the idler (front).
    b.box(x, 0.07, 0, 0.66, 0.14, 5.8, MBT_TRACK, nc);
    b.box(x, 1.0, 0, 0.66, 0.08, 6.3, MBT_TRACK, nc);
    for (let i = 0; i < 29; i++) b.box(x, 1.05, -3.1 + i * 0.22, 0.68, 0.035, 0.08, 0x2a2a25, nc);
    for (const [z, r] of [[3.2, 0.5], [-3.25, 0.5]] as const) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        if ((z > 0 ? Math.cos(a) : -Math.cos(a)) < -0.2) continue; // only the outer half wraps
        b.box(x, 0.55 + Math.sin(a) * r, z + Math.cos(a) * r, 0.66, 0.08, 0.3, MBT_TRACK, { pitchDeg: (-a * 180) / Math.PI + 90, collide: false });
      }
    }
    // Drive sprocket with teeth, and the idler.
    b.rod(x, 0.55, 3.2, 0.4, 0.6, MBT_WHEEL, { rollDeg: 90, collide: false });
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      b.box(x + s * 0.31, 0.55 + Math.sin(a) * 0.36, 3.2 + Math.cos(a) * 0.36, 0.05, 0.1, 0.1, GUNMETAL, { pitchDeg: (-a * 180) / Math.PI, collide: false });
    }
    b.rod(x, 0.55, -3.25, 0.4, 0.6, MBT_WHEEL, { rollDeg: 90, collide: false });
    b.rod(x + s * 0.32, 0.55, -3.25, 0.16, 0.04, GUNMETAL, { rollDeg: 90, collide: false });
    // Seven big road wheels with rubber rims and hubs, and three return rollers.
    for (let i = 0; i < 7; i++) {
      const z = -2.55 + i * 0.85;
      b.rod(x, 0.42, z, 0.38, 0.6, MBT_RUBBER, { rollDeg: 90, collide: false });
      b.rod(x + s * 0.31, 0.42, z, 0.29, 0.03, MBT_WHEEL, { rollDeg: 90, collide: false });
      b.rod(x + s * 0.33, 0.42, z, 0.09, 0.05, GUNMETAL, { rollDeg: 90, collide: false });
    }
    for (const z of [-1.7, 0, 1.7]) b.rod(x, 0.88, z, 0.1, 0.5, MBT_WHEEL, { rollDeg: 90, collide: false });
    // Armoured side skirts in camouflage panels, a rubber flap under them, and a front
    // section of reactive armour blocks.
    for (let i = 0; i < 7; i++) {
      const z = -2.75 + i * 0.86;
      b.box(s * 1.8, 1.02, z, 0.1, 0.62, 0.84, CAMO[(i + (s > 0 ? 3 : 0)) % 7]!, nc);
      b.box(s * 1.86, 1.3, z, 0.02, 0.04, 0.8, MBT_DARK, nc);
    }
    b.box(s * 1.8, 0.62, 0.25, 0.05, 0.2, 6.0, MBT_RUBBER, nc);
    for (let i = 0; i < 4; i++) for (let r = 0; r < 2; r++) b.box(s * 1.89, 0.84 + r * 0.34, -3.15 + i * 0.36, 0.1, 0.3, 0.33, r ? MBT_LIGHT : MBT, nc);
    // Mud guards front and back, and a tow cable along the top of the skirt.
    b.box(s * 1.45, 1.12, -3.55, 0.8, 0.05, 0.55, MBT_DARK, { pitchDeg: -14, collide: false });
    b.box(s * 1.45, 1.18, 3.5, 0.8, 0.05, 0.4, MBT_DARK, nc);
    b.rod(s * 1.62, 1.66, 0.4, 0.035, 5, 0x34352e, { pitchDeg: 90, collide: false });
    pioneerTools(b, s * 1.62, 1.68, 1.9);
  }
  // The hull: low between the tracks, wide over them.
  b.box(0, 0.75, 0.2, 2.2, 0.7, 6.0, MBT_DARK, nc);
  b.box(0, 1.37, 0.45, 3.5, 0.5, 5.5, MBT, { jitter: 0.03 });
  // Long, shallow upper glacis and a steep lower nose plate.
  b.box(0, 1.45, -2.85, 3.44, 0.14, 1.4, MBT, { pitchDeg: -11 });
  b.box(0, 0.95, -3.55, 2.3, 0.12, 0.85, MBT_DARK, { pitchDeg: 52, collide: false });
  // Reactive armour along the glacis edge and spare track links across the nose.
  for (let i = 0; i < 7; i++) b.box(-1.35 + i * 0.45, 1.46, -3.4, 0.4, 0.12, 0.3, i % 2 ? MBT_LIGHT : MBT, { pitchDeg: -11, collide: false });
  for (let i = 0; i < 5; i++) b.box(-0.8 + i * 0.4, 1.08, -3.78, 0.36, 0.06, 0.18, MBT_TRACK, { pitchDeg: 52, collide: false });
  // Driver's hatch and periscopes, headlights in guards, tow hooks.
  b.box(0, 1.66, -2.25, 0.62, 0.06, 0.62, MBT_DARK, nc);
  for (const px of [-0.22, 0, 0.22]) b.box(px, 1.7, -2.6, 0.16, 0.08, 0.06, SIGHT_GLASS, nc);
  headlights(b, 1.25, 1.45, -3.5);
  for (const sx of [-1.25, 1.25]) b.box(sx, 1.58, -3.5, 0.34, 0.03, 0.2, GUNMETAL, nc); // light guards
  towShackles(b, 1.0, 0.85, -3.92);
  // Engine deck: louvred grilles, exhaust vents on the back plate, stowage basket and lights.
  for (let i = 0; i < 8; i++) b.box(0, 1.63, 1.15 + i * 0.24, 2.6, 0.03, 0.12, i % 2 ? 0x22251d : 0x2c3026, nc);
  for (const sx of [-0.75, 0.75]) b.box(sx, 1.64, 0.6, 0.9, 0.04, 0.5, MBT_DARK, nc); // access panels
  b.box(0, 1.2, 3.2, 3.3, 0.5, 0.08, MBT_DARK, nc);
  for (const sx of [-1, 1]) {
    b.box(sx, 1.25, 3.25, 0.9, 0.3, 0.04, 0x1d1d1a, nc);
    for (let i = 0; i < 4; i++) b.box(sx, 1.14 + i * 0.07, 3.28, 0.9, 0.02, 0.02, GUNMETAL, nc);
  }
  tailLights(b, 1.45, 1.42, 3.24);
  b.box(0, 1.8, 3.05, 1.6, 0.3, 0.32, MBT_DARK, nc); // rear stowage box
  for (let i = 0; i < 3; i++) b.box(-0.4 + i * 0.4, 1.95, 3.0, 0.3, 0.28, 0.18, i % 2 ? 0x4f5a2a : MBT_DARK, nc);
  camoPatches(b, 1.625, [[-1.1, 0.0, 0.9, 1.6, 20], [1.0, -0.9, 0.8, 1.3, -30], [0.2, 2.4, 1.2, 0.6, 10], [-0.4, -1.6, 0.7, 0.9, 40]]);
};

/** The tank's turret: an angled wedge front, spaced armour, a long smoothbore gun, sights and a remote gun, in hull coordinates. */
export const tankTurret: Draw = (b) => {
  // Turret ring and the main body.
  b.rod(0, 1.7, 0.4, 1.25, 0.18, MBT_DARK, nc);
  b.box(0, 2.05, 0.75, 2.6, 0.7, 2.6, MBT, { jitter: 0.04 });
  // The wedge front: two big plates swept back either side of the gun, faced with armour tiles.
  for (const s of [-1, 1]) {
    b.box(s * 0.78, 2.05, -0.95, 1.45, 0.68, 0.9, MBT, { yawDeg: -s * 26 });
    for (let i = 0; i < 3; i++) for (let r = 0; r < 2; r++) {
      b.box(s * (0.45 + i * 0.36), 1.9 + r * 0.32, -1.38 + i * 0.17, 0.32, 0.28, 0.08, (i + r) % 2 ? MBT_LIGHT : MBT, { yawDeg: -s * 26, collide: false });
    }
    // Spaced armour down each side, in camouflage, with stowage boxes behind.
    b.box(s * 1.42, 2.02, 0.25, 0.08, 0.6, 2.0, CAMO[s > 0 ? 2 : 4]!, nc);
    b.box(s * 1.46, 2.02, 1.55, 0.18, 0.5, 0.6, MBT_DARK, nc);
    b.box(s * 1.35, 2.38, 0.0, 0.03, 0.04, 1.6, STEEL, nc); // grab rails
    // Smoke grenade launchers, four a side.
    for (let i = 0; i < 4; i++) b.rod(s * 1.22, 2.42 + (i % 2) * 0.12, -0.5 + Math.floor(i / 2) * 0.16, 0.055, 0.3, MBT_DARK, { pitchDeg: -60, collide: false });
    b.box(s * 1.05, 2.48, -0.05, 0.12, 0.12, 0.12, GUNMETAL, nc); // laser warning receivers
  }
  b.box(0, 2.42, 0.6, 2.4, 0.04, 2.6, MBT_LIGHT, nc); // roof
  // Bustle at the back with a stowage basket and a rolled tarp.
  b.box(0, 2.08, 2.3, 2.3, 0.56, 0.9, MBT_DARK, nc);
  b.box(0, 2.5, 2.55, 2.4, 0.04, 0.9, GUNMETAL, nc);
  for (const sx of [-1.2, 1.2]) b.box(sx, 2.62, 2.55, 0.03, 0.24, 0.9, GUNMETAL, nc);
  b.box(0, 2.62, 3.0, 2.4, 0.24, 0.03, GUNMETAL, nc);
  b.box(-0.5, 2.66, 2.5, 0.9, 0.3, 0.6, CANVAS, nc);
  rolledNet(b, 2.68, 2.85, 1.6, 0.12);
  // The gun: a heavy mantlet, then a long 120 mm barrel in a thermal sleeve with a
  // bore evacuator half-way and a muzzle reference sensor at the end.
  b.box(0, 2.08, -1.5, 0.95, 0.62, 0.55, MBT_DARK, nc);
  b.rod(0, 2.1, -4.2, 0.1, 4.8, MBT_DARK, { pitchDeg: -90, collide: false });
  for (const [z, len] of [[-2.25, 0.9], [-3.3, 0.9], [-5.4, 1.4]] as const) b.rod(0, 2.1, z, 0.135, len, MBT, { pitchDeg: -90, collide: false });
  b.rod(0, 2.1, -4.3, 0.175, 0.7, MBT_LIGHT, { pitchDeg: -90, collide: false }); // bore evacuator
  b.rod(0, 2.1, -6.5, 0.125, 0.2, GUNMETAL, { pitchDeg: -90, collide: false }); // muzzle
  b.box(0, 2.26, -6.3, 0.1, 0.08, 0.14, GUNMETAL, nc); // muzzle reference sensor
  b.rod(0.42, 2.05, -1.9, 0.04, 0.45, GUNMETAL, { pitchDeg: -90, collide: false }); // coaxial machine gun
  // Gunner's sight on the left: an armoured box with a big dark window.
  b.box(-0.85, 2.6, -0.75, 0.5, 0.34, 0.5, MBT_DARK, nc);
  b.box(-0.85, 2.6, -1.01, 0.38, 0.22, 0.02, SIGHT_GLASS, nc);
  b.box(-0.85, 2.79, -0.75, 0.56, 0.04, 0.56, MBT, nc); // its doors, open
  // Commander's panoramic sight on its mast, and the commander's hatch.
  b.rod(0.55, 2.5, -0.25, 0.14, 0.3, MBT_DARK, nc);
  b.box(0.55, 2.82, -0.25, 0.42, 0.3, 0.38, MBT_DARK, nc);
  b.box(0.55, 2.82, -0.45, 0.3, 0.18, 0.02, SIGHT_GLASS, nc);
  b.rod(0.55, 2.46, 0.8, 0.36, 0.1, MBT_DARK, nc);
  b.box(0.55, 2.53, 0.8, 0.6, 0.05, 0.6, MBT, nc);
  // Remote weapon station on the right rear: a heavy machine gun with its ammo box and optics.
  b.box(-0.6, 2.58, 1.1, 0.55, 0.26, 0.55, MBT_DARK, nc);
  b.box(-0.6, 2.82, 1.0, 0.36, 0.22, 0.5, MBT, nc);
  b.rod(-0.6, 2.84, 0.25, 0.05, 1.2, GUNMETAL, { pitchDeg: -90, collide: false });
  b.rod(-0.6, 2.84, -0.32, 0.07, 0.12, GUNMETAL, { pitchDeg: -90, collide: false });
  b.box(-0.82, 2.82, 1.05, 0.12, 0.22, 0.32, 0x4f5a2a, nc); // ammo box
  b.box(-0.4, 2.9, 0.82, 0.14, 0.14, 0.16, MBT_DARK, nc);
  b.box(-0.4, 2.9, 0.73, 0.1, 0.08, 0.02, SIGHT_GLASS, nc);
  // Aerials and a wind sensor.
  antenna(b, -1.05, 2.45, 2.0, 3);
  antenna(b, 1.05, 2.45, 2.0, 2.4);
  b.box(0.1, 2.75, 1.9, 0.03, 0.6, 0.03, 0x1a1a1a, nc);
  b.box(0.1, 3.07, 1.9, 0.08, 0.06, 0.08, GUNMETAL, nc);
  camoPatches(b, 2.445, [[-0.7, 0.3, 0.9, 1.1, 25], [0.7, 1.4, 0.8, 0.9, -15], [0.2, -0.2, 0.6, 0.7, 50], [-0.3, 1.9, 1.0, 0.5, 0]]);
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
    rearLamp(b, s * 0.65, 0.78, 2.055, 0.3, 0.16);
  }
  b.box(0, 1.49, 1.515, 0.5, 0.03, 0.02, 0xa51016, nc); // high brake light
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
    rearLamp(b, s * 0.82, 0.92, 2.405, 0.2, 0.34, false);
    b.box(s * 0.82, 0.68, 2.42, 0.18, 0.07, 0.03, 0xe9edf0, nc); // reversing
  }
  b.box(0, 2.13, 2.405, 0.4, 0.035, 0.02, 0xa51016, nc); // high brake light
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

/**
 * A straight tube (roll cage, bars, rails) from one point to another, any
 * direction, `t` thick.
 */
function tube(b: StaticBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: number, t = 0.075): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dy, dz);
  // Turn the box's long (y) axis onto the tube: tip it over by `pitch`, then swing it round by `yaw`.
  const pitch = Math.acos(MathUtils.clamp(dy / len, -1, 1));
  const yaw = Math.abs(Math.sin(pitch)) < 1e-6 ? 0 : Math.atan2(dx, dz);
  b.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, t, len, t, colour, { collide: false, pitchDeg: MathUtils.radToDeg(pitch), yawDeg: MathUtils.radToDeg(yaw) });
}

/** Ring of `n` small parts round an axle along x at (x, y, z), radius r: `part` draws one at angle a (deg), at (y, z). */
function roundX(n: number, offset: number, part: (a: number, y: number, z: number) => void, r: number, y: number, z: number): void {
  for (let k = 0; k < n; k++) {
    const a = ((k + offset) / n) * Math.PI * 2;
    part(MathUtils.radToDeg(a), y + Math.cos(a) * r, z + Math.sin(a) * r);
  }
}

const OFF_BLACK = 0x17181b;
const OFF_GLOSS = 0x0e0f11;
const OFF_MATTE = 0x0b0b0c;
const OFF_CAGE = 0x1c1d20;
const OFF_SEAT = 0x232327;
const OFF_RED = 0xc41e1e;
const OFF_ALU = 0x8a8f96;
const OFF_AMBER = 0xe08a1a;
const OFF_LED = 0xf4f8ff;

/** A big lugged mud tyre on a black beadlock rim: staggered tread, shoulder lugs, spokes, ring bolts, a red centre cap. */
function mudWheel(b: StaticBuilder, x: number, y: number, z: number): void {
  const out = Math.sign(x) || 1;
  b.rod(x, y, z, 0.53, 0.42, TYRE, { rollDeg: 90, collide: false });
  b.rod(x, y, z, 0.5, 0.46, 0x161616, { rollDeg: 90, collide: false }); // bulging sidewalls
  for (const [row, offset] of [[-0.1, 0], [0.1, 0.5]] as const) {
    roundX(16, offset, (a, py, pz) => b.box(x + row, py, pz, 0.19, 0.07, 0.13, TYRE, { collide: false, pitchDeg: a }), 0.54, y, z);
  }
  roundX(12, 0.25, (a, py, pz) => b.box(x + out * 0.235, py, pz, 0.03, 0.09, 0.1, TYRE, { collide: false, pitchDeg: a }), 0.45, y, z);
  b.rod(x + out * 0.1, y, z, 0.32, 0.24, OFF_MATTE, { rollDeg: 90, collide: false }); // dished rim
  b.rod(x + out * 0.225, y, z, 0.335, 0.025, 0x2c2d30, { rollDeg: 90, collide: false }); // beadlock ring
  roundX(14, 0, (_a, py, pz) => b.box(x + out * 0.24, py, pz, 0.02, 0.028, 0.028, OFF_ALU, nc), 0.3, y, z);
  roundX(6, 0, (a, py, pz) => b.box(x + out * 0.225, py, pz, 0.03, 0.22, 0.07, OFF_GLOSS, { collide: false, pitchDeg: a }), 0.16, y, z);
  b.rod(x + out * 0.235, y, z, 0.085, 0.03, OFF_RED, { rollDeg: 90, collide: false });
  b.rod(x + out * 0.25, y, z, 0.05, 0.02, OFF_MATTE, { rollDeg: 90, collide: false });
}

/**
 * Black off-roader, ~5 m: a high open tub on big lugged tyres and long-travel
 * coilovers, a tubular roll cage over the top with an LED light bar across
 * the front of it, a roof rack with recovery boards and a jack, tube doors, a
 * winch bumper with a stinger, rock sliders and a snorkel, red accents. Two
 * bucket seats up front (right-hand drive), a bench behind, and a raised seat
 * on the rear deck behind the cage to sit up on and shoot from. Always black:
 * it ignores the paint. Its lamps glow at night (see `lamps` in strike/vehicle.ts).
 */
export const offroader = (b: StaticBuilder): void => {
  const top = 2.62;

  // ---- Running gear: chassis rails, axles, diffs, driveshaft, coilovers, skid plate ----
  for (const s of [-1, 1]) b.box(s * 0.5, 0.8, 0, 0.12, 0.2, 4.5, GUNMETAL, nc);
  for (const z of [-2.0, -0.8, 0.6, 1.9]) b.box(0, 0.8, z, 1.0, 0.12, 0.1, GUNMETAL, nc);
  for (const z of [-1.6, 1.55]) {
    b.rod(0, 0.55, z, 0.065, 1.42, GUNMETAL, { rollDeg: 90, collide: false });
    b.rod(0.15, 0.55, z, 0.17, 0.24, GUNMETAL, { pitchDeg: 90, collide: false }); // diff
    b.rod(0.15, 0.55, z + (z < 0 ? -0.13 : 0.13), 0.12, 0.03, OFF_ALU, { pitchDeg: 90, collide: false }); // diff cover
    for (const s of [-1, 1]) {
      const sx = s * 0.6;
      b.rod(sx, 0.95, z + 0.2, 0.045, 0.62, OFF_ALU, { rollDeg: s * 12, collide: false }); // shock body
      b.rod(sx + s * 0.02, 0.86, z + 0.2, 0.08, 0.3, OFF_RED, { rollDeg: s * 12, collide: false }); // spring
      b.rod(sx - s * 0.05, 1.2, z + 0.2, 0.06, 0.1, OFF_MATTE, { rollDeg: s * 12, collide: false }); // reservoir cap
    }
  }
  b.rod(0.15, 0.6, 0, 0.045, 3.0, GUNMETAL, { pitchDeg: 90, collide: false }); // driveshaft
  b.box(0, 0.68, -1.85, 1.2, 0.05, 1.0, OFF_ALU, nc); // skid plate
  for (const x of [-0.4, 0, 0.4]) b.box(x, 0.65, -1.85, 0.05, 0.02, 0.9, 0x6a6f76, nc);
  b.rod(0.62, 0.8, 1.55, 0.05, 1.5, GUNMETAL, { pitchDeg: 90, collide: false }); // exhaust
  b.rod(0.62, 0.8, 2.34, 0.065, 0.14, OFF_ALU, { pitchDeg: 90, collide: false });
  b.rod(0.62, 0.8, 2.415, 0.045, 0.02, OFF_MATTE, { pitchDeg: 90, collide: false });

  // ---- Bonnet: chamfered, a power dome, louvres, hold-down catches, hinges ----
  b.extrude([[-0.9, 1.12], [0.9, 1.12], [0.9, 1.52], [0.8, 1.62], [-0.8, 1.62], [-0.9, 1.52]], -2.33, -1.0, OFF_BLACK);
  b.extrude([[-0.42, 1.61], [0.42, 1.61], [0.34, 1.69], [-0.34, 1.69]], -2.15, -1.05, OFF_BLACK);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) b.box(s * 0.6, 1.626, -1.85 + i * 0.1, 0.28, 0.012, 0.035, OFF_MATTE, nc); // louvres
    b.box(s * 0.75, 1.6, -2.27, 0.07, 0.07, 0.05, OFF_RED, nc); // bonnet catches
    b.box(s * 0.75, 1.63, -2.22, 0.03, 0.02, 0.1, OFF_ALU, nc);
    b.box(s * 0.55, 1.63, -1.04, 0.16, 0.025, 0.05, OFF_ALU, nc); // hinges
    b.box(s * 0.905, 1.48, -1.66, 0.005, 0.025, 1.3, OFF_RED, nc); // pinstripe
  }

  // ---- Front: grille, round headlights, indicators, winch bumper with a stinger, fog lights ----
  b.box(0, 1.34, -2.345, 1.62, 0.48, 0.04, OFF_GLOSS, nc); // grille surround
  for (let i = -3; i <= 3; i++) b.box(i * 0.16, 1.36, -2.37, 0.075, 0.3, 0.02, 0x050505, nc); // slots
  for (const s of [-1, 1]) {
    b.rod(s * 0.62, 1.36, -2.37, 0.15, 0.04, OFF_ALU, { pitchDeg: 90, collide: false }); // chrome ring
    b.rod(s * 0.62, 1.36, -2.385, 0.12, 0.03, LAMP, { pitchDeg: 90, collide: false });
    b.box(s * 0.86, 1.18, -2.36, 0.1, 0.06, 0.03, OFF_AMBER, nc); // indicators
    b.box(s * 1.15, 1.16, -2.15, 0.02, 0.05, 0.12, OFF_AMBER, nc); // side markers
  }
  b.box(0, 0.92, -2.52, 1.7, 0.3, 0.26, OFF_MATTE, nc); // bumper
  for (const s of [-1, 1]) {
    b.box(s * 0.97, 0.94, -2.44, 0.32, 0.26, 0.2, OFF_MATTE, { collide: false, yawDeg: s * 28 }); // angled ends
    b.rod(s * 0.62, 0.92, -2.66, 0.075, 0.04, OFF_ALU, { pitchDeg: 90, collide: false }); // fog lights
    b.rod(s * 0.62, 0.92, -2.672, 0.06, 0.02, LAMP, { pitchDeg: 90, collide: false });
    // Red recovery shackles.
    b.box(s * 0.82, 0.86, -2.69, 0.035, 0.13, 0.035, OFF_RED, nc);
    b.box(s * 0.9, 0.86, -2.69, 0.035, 0.13, 0.035, OFF_RED, nc);
    b.box(s * 0.86, 0.79, -2.69, 0.11, 0.03, 0.035, OFF_RED, nc);
    // Stinger hoop up over the winch.
    tube(b, s * 0.32, 1.07, -2.6, s * 0.26, 1.42, -2.47, OFF_MATTE, 0.06);
  }
  tube(b, -0.26, 1.42, -2.47, 0.26, 1.42, -2.47, OFF_MATTE, 0.06);
  b.rod(0, 1.0, -2.63, 0.1, 0.5, GUNMETAL, { rollDeg: 90, collide: false }); // winch drum
  b.rod(0, 1.0, -2.63, 0.104, 0.36, 0x3a3b3e, { rollDeg: 90, collide: false }); // rope wound on
  for (const s of [-1, 1]) b.box(s * 0.3, 1.0, -2.63, 0.1, 0.22, 0.22, OFF_GLOSS, nc); // motor / gearbox
  b.box(0, 0.98, -2.68, 0.26, 0.1, 0.03, OFF_ALU, nc); // fairlead
  b.box(0, 0.88, -2.7, 0.06, 0.1, 0.04, OFF_RED, nc); // hook

  // ---- Fenders: flat-topped flares with bolts, over the big tyres ----
  for (const s of [-1, 1]) {
    for (const z of [-1.6, 1.55]) {
      b.box(s * 1.0, 1.2, z, 0.3, 0.06, 1.25, OFF_MATTE, nc);
      b.box(s * 1.08, 1.05, z - 0.65, 0.14, 0.3, 0.08, OFF_MATTE, { collide: false, pitchDeg: 25 });
      b.box(s * 1.08, 1.05, z + 0.65, 0.14, 0.3, 0.08, OFF_MATTE, { collide: false, pitchDeg: -25 });
      for (let i = -2; i <= 2; i++) b.box(s * 1.152, 1.2, z + i * 0.26, 0.01, 0.025, 0.025, OFF_ALU, nc);
    }
  }

  // ---- The open tub: floor, side walls with a top rail, firewall, tailgate ----
  b.box(0, 1.15, 0.52, 1.8, 0.2, 3.06, OFF_MATTE, nc); // floor
  for (const s of [-1, 1]) {
    b.box(s * 0.9, 1.33, 0.52, 0.07, 0.56, 3.06, OFF_BLACK, { jitter: 0.03 }); // sides
    b.box(s * 0.9, 1.625, 0.52, 0.11, 0.04, 3.06, OFF_GLOSS, nc); // top rail
    b.box(s * 0.94, 1.48, 0.52, 0.005, 0.025, 3.0, OFF_RED, nc); // pinstripe
    b.box(s * 0.98, 0.92, -0.05, 0.14, 0.12, 1.7, GUNMETAL, nc); // rock slider
    for (const z of [-0.6, -0.05, 0.5]) b.box(s * 1.0, 0.985, z, 0.12, 0.01, 0.2, OFF_ALU, nc); // step pads
    b.box(s * 0.9, 0.84, -0.4, 0.04, 0.02, 0.04, OFF_LED, nc); // rock lights
    b.box(s * 0.9, 0.84, 0.9, 0.04, 0.02, 0.04, OFF_LED, nc);
    b.box(s * 0.96, 1.58, -1.0, 0.1, 0.08, 0.14, OFF_MATTE, nc); // mirror arm
    b.box(s * 1.03, 1.68, -1.0, 0.06, 0.18, 0.24, OFF_MATTE, nc); // mirror
    b.box(s * 1.0, 1.68, -1.0, 0.005, 0.15, 0.2, 0x3a4a55, nc);
  }
  b.box(0, 1.35, -0.98, 1.8, 0.6, 0.06, OFF_BLACK, nc); // firewall
  b.box(0, 1.33, 2.04, 1.86, 0.56, 0.07, OFF_BLACK, nc); // tailgate
  for (const s of [-1, 1]) b.box(s * 0.75, 1.33, 2.08, 0.04, 0.16, 0.03, OFF_ALU, nc); // tailgate hinges
  b.rod(-0.95, 1.45, 1.65, 0.06, 0.03, OFF_ALU, { rollDeg: 90, collide: false }); // fuel filler

  // ---- Tube doors, front and back each side ----
  for (const s of [-1, 1]) {
    const x = s * 0.97;
    for (const [z0, z1] of [[-0.78, 0.5], [0.68, 1.45]] as const) {
      tube(b, x, 1.98, z0, x, 1.98, z1, OFF_CAGE, 0.05);
      tube(b, x, 1.63, z0, x, 1.98, z0, OFF_CAGE, 0.05);
      tube(b, x, 1.63, z1, x, 1.98, z1, OFF_CAGE, 0.05);
      tube(b, x, 1.8, z0, x, 1.8, z1, OFF_CAGE, 0.04);
      b.box(x, 1.8, z0 + 0.06, 0.05, 0.1, 0.05, OFF_ALU, nc); // hinge
      b.box(x + s * 0.03, 1.9, z1 - 0.12, 0.03, 0.03, 0.12, OFF_RED, nc); // latch
    }
  }

  // ---- Snorkel up the left side of the windscreen ----
  tube(b, -0.97, 1.5, -1.3, -1.0, 1.62, -1.08, OFF_MATTE, 0.11);
  b.box(-1.0, 2.04, -1.05, 0.11, 0.86, 0.11, OFF_MATTE, nc);
  b.box(-1.0, 2.52, -1.12, 0.15, 0.15, 0.24, OFF_MATTE, nc);
  for (let i = 0; i < 4; i++) b.box(-1.0, 2.47 + i * 0.03, -1.245, 0.12, 0.012, 0.01, 0x2a2b2e, nc);
  for (const y of [1.8, 2.25]) b.box(-0.95, y, -1.05, 0.04, 0.04, 0.14, OFF_ALU, nc); // brackets

  // ---- Windscreen: frame, glass, wipers ----
  b.box(0, 1.86, -0.98, 1.7, 0.56, 0.04, GLASS, { collide: false, pitchDeg: -12 });
  b.box(0, 2.15, -0.92, 1.78, 0.07, 0.08, OFF_GLOSS, nc);
  for (const s of [-1, 1]) {
    b.box(s * 0.87, 1.86, -0.98, 0.06, 0.58, 0.06, OFF_GLOSS, { collide: false, pitchDeg: -12 });
    b.box(s * 0.35, 1.72, -1.03, 0.5, 0.02, 0.02, OFF_MATTE, { collide: false, rollDeg: s * 12 }); // wipers
  }

  // ---- Inside: dash with gauges, console, levers, steering wheel, seats with harnesses ----
  b.box(0, 1.6, -0.78, 1.76, 0.22, 0.36, OFF_MATTE, nc);
  b.box(0, 1.72, -0.8, 1.76, 0.04, 0.4, OFF_GLOSS, nc);
  for (const gx of [0.36, 0.48, 0.6]) {
    b.rod(gx, 1.64, -0.595, 0.05, 0.02, OFF_ALU, { pitchDeg: 90, collide: false });
    b.rod(gx, 1.64, -0.59, 0.042, 0.015, 0x101418, { pitchDeg: 90, collide: false });
  }
  b.box(-0.05, 1.62, -0.6, 0.3, 0.12, 0.02, 0x16303a, nc); // screen
  b.box(0, 1.4, -0.3, 0.26, 0.3, 0.6, OFF_MATTE, nc); // console
  b.rod(0.05, 1.62, -0.28, 0.015, 0.25, OFF_ALU, { collide: false, pitchDeg: -10 });
  b.box(0.05, 1.75, -0.3, 0.05, 0.05, 0.05, OFF_MATTE, nc);
  b.rod(-0.05, 1.6, -0.2, 0.015, 0.2, OFF_ALU, { collide: false, pitchDeg: -10 });
  b.box(-0.05, 1.71, -0.22, 0.045, 0.045, 0.045, OFF_RED, nc);
  b.rod(0.48, 1.7, -0.66, 0.03, 0.3, OFF_MATTE, { pitchDeg: 65, collide: false }); // column
  b.rod(0.48, 1.78, -0.55, 0.17, 0.035, OFF_MATTE, { pitchDeg: 65, collide: false }); // wheel
  b.rod(0.48, 1.785, -0.545, 0.05, 0.04, OFF_RED, { pitchDeg: 65, collide: false });
  for (const x of [-0.48, 0.48]) {
    b.box(x, 1.33, 0.2, 0.46, 0.16, 0.46, OFF_MATTE, nc); // seat base
    b.box(x, 1.47, 0.2, 0.5, 0.14, 0.52, OFF_SEAT, nc);
    b.box(x, 1.9, 0.47, 0.5, 0.74, 0.12, OFF_SEAT, { collide: false, pitchDeg: 8 });
    for (const s of [-1, 1]) {
      b.box(x + s * 0.24, 1.58, 0.2, 0.06, 0.1, 0.5, OFF_SEAT, nc); // cushion bolsters
      b.box(x + s * 0.24, 1.88, 0.42, 0.06, 0.55, 0.16, OFF_SEAT, { collide: false, pitchDeg: 8 }); // back bolsters
      b.box(x + s * 0.1, 1.95, 0.405, 0.05, 0.6, 0.012, OFF_RED, { collide: false, pitchDeg: 8 }); // harness
    }
    b.box(x, 1.57, 0.0, 0.44, 0.04, 0.02, OFF_RED, nc); // lap belt
    b.box(x, 1.75, 0.37, 0.12, 0.08, 0.02, OFF_ALU, nc); // buckle
  }
  b.box(0, 1.33, 1.2, 1.5, 0.16, 0.48, OFF_MATTE, nc); // bench
  b.box(0, 1.47, 1.2, 1.5, 0.14, 0.52, OFF_SEAT, nc);
  b.box(0, 1.82, 1.45, 1.5, 0.6, 0.1, OFF_SEAT, { collide: false, pitchDeg: 6 });
  for (const x of [-0.42, 0.42]) b.box(x, 2.2, 1.49, 0.3, 0.18, 0.1, OFF_SEAT, nc); // headrests
  // The gunner's seat up on the rear deck.
  b.box(0, 1.58, 2.0, 1.7, 0.1, 0.5, GUNMETAL, nc); // deck
  for (let i = -3; i <= 3; i++) b.box(i * 0.24, 1.635, 2.0, 0.03, 0.01, 0.46, OFF_ALU, nc); // tread plate
  b.box(0, 1.7, 1.98, 0.14, 0.22, 0.14, GUNMETAL, nc);
  b.box(0, 1.84, 1.98, 0.7, 0.12, 0.5, OFF_SEAT, nc);
  b.box(0, 1.905, 1.98, 0.08, 0.006, 0.5, OFF_RED, nc);
  for (const s of [-1, 1]) b.box(s * 0.36, 1.93, 1.98, 0.06, 0.12, 0.5, OFF_SEAT, nc);
  b.box(0, 2.1, 2.24, 0.7, 0.4, 0.08, OFF_SEAT, nc);

  // ---- Roll cage: front, main and rear hoops, top rails, padding, gussets, harness bar ----
  for (const s of [-1, 1]) {
    const x = s * 0.86;
    tube(b, x, 1.6, -0.85, x, top, -0.85, OFF_CAGE);
    tube(b, x, 1.6, 0.6, x, top, 0.6, OFF_CAGE);
    tube(b, x, 1.6, 1.55, x, top, 1.55, OFF_CAGE);
    tube(b, x, top, -0.85, x, top, 1.55, OFF_CAGE);
    tube(b, x, top, 1.55, x, 1.62, 2.2, OFF_CAGE); // back stays
    tube(b, x, 1.95, -0.85, x, 2.3, -0.85, OFF_MATTE, 0.11); // padding on the front posts
    tube(b, x, top - 0.2, -0.85, x, top, -0.65, OFF_CAGE, 0.05); // gussets
    tube(b, x, top - 0.2, 0.6, x, top, 0.4, OFF_CAGE, 0.05);
  }
  for (const z of [-0.85, 0.6, 1.55]) tube(b, -0.86, top, z, 0.86, top, z, OFF_CAGE);
  tube(b, -0.86, 1.62, 2.2, 0.86, 1.62, 2.2, OFF_CAGE);
  tube(b, -0.8, 2.15, 0.6, 0.8, 2.15, 0.6, OFF_CAGE); // harness bar
  tube(b, -0.86, top, -0.85, 0.86, top, 0.6, OFF_CAGE, 0.06); // roof X
  tube(b, 0.86, top, -0.85, -0.86, top, 0.6, OFF_CAGE, 0.06);
  // The gunner's grab bar on top of the rear hoop, wrapped in red.
  tube(b, -0.4, top, 1.55, -0.4, top + 0.25, 1.55, OFF_CAGE);
  tube(b, 0.4, top, 1.55, 0.4, top + 0.25, 1.55, OFF_CAGE);
  tube(b, -0.4, top + 0.25, 1.55, 0.4, top + 0.25, 1.55, OFF_CAGE);
  tube(b, -0.25, top + 0.25, 1.55, 0.25, top + 0.25, 1.55, OFF_RED, 0.09);

  // ---- Roof rack over the back half: slats, recovery boards, a high-lift jack, a jerrycan ----
  for (let i = 0; i < 6; i++) b.box(0, top + 0.055, 0.7 + i * 0.16, 1.66, 0.03, 0.05, OFF_MATTE, nc);
  for (const s of [-1, 1]) {
    b.box(s * 0.42, top + 0.1, 1.08, 0.34, 0.05, 0.9, OFF_RED, nc); // recovery boards
    for (let i = 0; i < 6; i++) b.box(s * 0.42, top + 0.13, 0.72 + i * 0.14, 0.26, 0.012, 0.03, 0x8a1414, nc);
    b.box(s * 0.42, top + 0.14, 1.08, 0.38, 0.02, 0.03, OFF_MATTE, nc); // strap
  }
  b.box(0, top + 0.12, 0.66, 1.3, 0.1, 0.05, OFF_RED, nc); // jack
  b.box(0.2, top + 0.12, 0.66, 0.14, 0.16, 0.08, OFF_MATTE, nc);
  b.box(-0.2, top + 0.18, 0.66, 0.5, 0.02, 0.02, OFF_ALU, nc);
  b.box(0, top + 0.26, 1.08, 0.18, 0.36, 0.3, 0x1f2a1f, nc); // jerrycan between the boards
  // A shovel down the left side.
  b.box(-0.96, 1.5, 0.55, 0.03, 0.04, 0.85, 0x3a2a1a, nc);
  b.box(-0.96, 1.5, 1.07, 0.02, 0.18, 0.22, OFF_ALU, nc);

  // ---- Lights up top: the LED bar, ditch lights on the windscreen corners, rear work lights ----
  b.box(0, top + 0.1, -0.88, 1.56, 0.16, 0.16, OFF_MATTE, nc);
  b.box(0, top + 0.1, -0.965, 1.46, 0.08, 0.02, OFF_LED, nc);
  for (let i = 1; i < 12; i++) b.box(-0.73 + i * (1.46 / 12), top + 0.1, -0.999, 0.012, 0.1, 0.006, OFF_MATTE, nc); // LED cells
  for (const s of [-1, 1]) {
    b.box(s * 0.8, top + 0.04, -0.86, 0.04, 0.12, 0.1, OFF_ALU, nc); // bar brackets
    b.box(s * 0.82, 2.24, -0.98, 0.16, 0.14, 0.12, OFF_MATTE, nc); // ditch lights
    b.box(s * 0.82, 2.24, -1.045, 0.12, 0.09, 0.02, OFF_LED, nc);
    b.box(s * 0.82, 2.16, -0.96, 0.04, 0.06, 0.04, OFF_ALU, nc);
    b.box(s * 0.6, top - 0.06, 1.6, 0.18, 0.12, 0.1, OFF_MATTE, nc); // work lights
    b.box(s * 0.6, top - 0.06, 1.655, 0.14, 0.08, 0.01, OFF_LED, nc);
  }

  // ---- Back: tail light clusters, swing-out carrier with a third brake light, spare, bumper, hitch, plate ----
  for (const s of [-1, 1]) {
    b.box(s * 0.86, 1.25, 2.085, 0.15, 0.4, 0.03, OFF_MATTE, nc);
    rearLamp(b, s * 0.86, 1.35, 2.09, 0.12, 0.2, false);
    b.box(s * 0.86, 1.2, 2.1, 0.1, 0.06, 0.03, 0xe9edf0, nc); // reversing
    b.box(s * 0.86, 1.19, 2.1, 0.12, 0.05, 0.02, OFF_AMBER, nc);
    b.box(s * 0.86, 1.12, 2.1, 0.12, 0.05, 0.02, 0xe8e8e8, nc);
    tube(b, s * 0.36, 0.95, 2.14, s * 0.36, 1.98, 2.14, OFF_MATTE, 0.06); // carrier posts
  }
  tube(b, -0.36, 1.98, 2.14, 0.36, 1.98, 2.14, OFF_MATTE, 0.06);
  b.box(0, 2.05, 2.16, 0.56, 0.08, 0.06, OFF_MATTE, nc);
  b.box(0, 2.05, 2.19, 0.5, 0.04, 0.02, 0xa51016, nc); // third brake light
  b.rod(0, 1.3, 2.4, 0.46, 0.3, TYRE, { pitchDeg: 90, collide: false }); // spare
  b.rod(0, 1.3, 2.43, 0.28, 0.28, OFF_MATTE, { pitchDeg: 90, collide: false });
  b.rod(0, 1.3, 2.555, 0.29, 0.02, 0x2c2d30, { pitchDeg: 90, collide: false });
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    b.box(Math.cos(a) * 0.26, 1.3 + Math.sin(a) * 0.26, 2.57, 0.025, 0.025, 0.02, OFF_ALU, nc);
  }
  b.rod(0, 1.3, 2.57, 0.08, 0.03, OFF_RED, { pitchDeg: 90, collide: false });
  b.box(0, 0.9, 2.2, 2.0, 0.26, 0.2, OFF_MATTE, nc); // bumper
  b.box(0, 1.035, 2.2, 1.9, 0.02, 0.18, GUNMETAL, nc); // step
  b.box(0, 0.86, 2.36, 0.09, 0.09, 0.2, OFF_MATTE, nc); // hitch receiver
  b.rod(0, 0.86, 2.38, 0.012, 0.16, OFF_ALU, { rollDeg: 90, collide: false });
  b.box(0.6, 0.9, 2.305, 0.4, 0.09, 0.01, 0xe8c84a, nc); // number plate
  for (const s of [-1, 1]) b.box(s * 0.86, 0.9, 2.31, 0.12, 0.05, 0.02, OFF_RED, nc); // recovery points
  b.box(0.7, 1.78, 2.0, 0.18, 0.36, 0.3, 0x1f2a1f, nc); // jerrycan
  b.box(0.7, 1.97, 1.93, 0.05, 0.04, 0.12, OFF_MATTE, nc);
  antenna(b, -0.86, top, 1.55, 1.4);
  b.box(-0.86, top + 1.39, 1.77, 0.04, 0.06, 0.04, OFF_RED, nc); // whip tip

  // ---- Wheels ----
  for (const z of [-1.6, 1.55]) for (const s of [-1, 1]) placeWheel(b, s * 0.93, 0.55, z, mudWheel);
};
