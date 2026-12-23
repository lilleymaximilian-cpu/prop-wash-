import type { StaticBuilder } from '../builder';
import type { WheelPlacer } from './supercars';

/*
 * The police patrol car: a five-door saloon with smooth lofted bodywork, a
 * blue and yellow chequered side and a roof light bar. Same footprint as the
 * other cars (wheels at z ±1.4, x ±0.82), front is −Z. Generic, no real make
 * or force.
 */

const WHITE = 0xeef0f1;
const BLUE = 0x153f9a;
const YELLOW = 0xe6e23a;
const GLASS = 0x1c2a35;
const BLACK = 0x141517;
const RED = 0xc01818;
const LAMP = 0xf6f8ff;
const nc = { collide: false } as const;

/** Half-width of the bodywork's side at z (matches the loft below). */
const side = (z: number): number => {
  const pts: [number, number][] = [[-2.25, 0.74], [-1.9, 0.87], [-1.3, 0.92], [1.3, 0.92], [1.95, 0.88], [2.25, 0.78]];
  for (let i = 1; i < pts.length; i++) {
    const [z1, w1] = pts[i]!;
    const [z0, w0] = pts[i - 1]!;
    if (z <= z1) return w0 + ((w1 - w0) * Math.max(0, z - z0)) / (z1 - z0);
  }
  return 0.78;
};

function wheel(b: StaticBuilder, x: number, y: number, z: number): void {
  const s = Math.sign(x) || 1;
  b.rod(x, y, z, 0.34, 0.24, 0x151515, { rollDeg: 90, ...nc });
  b.rod(x + s * 0.02, y, z, 0.235, 0.23, 0x0d0e0f, { rollDeg: 90, ...nc });
  b.rod(x + s * 0.03, y, z, 0.225, 0.22, 0x8d9398, { rollDeg: 90, ...nc });
  b.rod(x + s * 0.034, y, z, 0.195, 0.222, 0x1b1c1e, { rollDeg: 90, ...nc });
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    b.box(x + s * 0.145, y + Math.cos(a) * 0.105, z + Math.sin(a) * 0.105, 0.02, 0.2, 0.055, 0xaab0b5, { ...nc, pitchDeg: (a * 180) / Math.PI });
  }
  b.rod(x + s * 0.15, y, z, 0.05, 0.02, 0xc8ccd0, { rollDeg: 90, ...nc });
}

export function policeCar(b: StaticBuilder, place: WheelPlacer): void {
  // Lower body: bumpers, wings and doors in one smooth shell.
  b.loft([
    { z: -2.25, w: 0.74, y0: 0.32, y1: 0.66, n: 4 },
    { z: -2.12, w: 0.82, y0: 0.24, y1: 0.76, n: 5, top: 0.06 },
    { z: -1.9, w: 0.87, y0: 0.22, y1: 0.82, n: 6, top: 0.08 },
    { z: -1.3, w: 0.92, y0: 0.22, y1: 0.9, n: 7, top: 0.08 },
    { z: -0.85, w: 0.92, y0: 0.22, y1: 0.95, n: 8, top: 0.08 },
    { z: 1.3, w: 0.92, y0: 0.22, y1: 0.97, n: 8, top: 0.08 },
    { z: 1.95, w: 0.88, y0: 0.26, y1: 0.95, n: 6, top: 0.08 },
    { z: 2.18, w: 0.82, y0: 0.3, y1: 0.9, n: 5, top: 0.05 },
    { z: 2.25, w: 0.78, y0: 0.36, y1: 0.84, n: 4 },
  ], WHITE, 48);
  // Glasshouse, then the roof as a skin over it.
  b.loft([
    { z: -0.98, w: 0.76, y0: 0.88, y1: 0.96, n: 5 },
    { z: -0.3, w: 0.74, y0: 0.88, y1: 1.42, n: 5, top: 0.16 },
    { z: 0.35, w: 0.74, y0: 0.88, y1: 1.47, n: 5, top: 0.17 },
    { z: 1.0, w: 0.73, y0: 0.88, y1: 1.41, n: 5, top: 0.17 },
    { z: 1.72, w: 0.7, y0: 0.88, y1: 0.98, n: 5 },
  ], GLASS, 40);
  b.loft([
    { z: -0.36, w: 0.62, y0: 1.36, y1: 1.4, n: 4 },
    { z: -0.2, w: 0.655, y0: 1.37, y1: 1.46, n: 4 },
    { z: 0.35, w: 0.66, y0: 1.38, y1: 1.5, n: 4 },
    { z: 0.95, w: 0.645, y0: 1.36, y1: 1.45, n: 4 },
    { z: 1.1, w: 0.61, y0: 1.32, y1: 1.38, n: 4 },
  ], WHITE, 32);
  for (const s of [-1, 1]) {
    // Pillars: front, middle, back.
    b.box(s * 0.685, 1.155, -0.65, 0.05, 0.04, 0.78, WHITE, { ...nc, pitchDeg: -35, rollDeg: s * 12 });
    b.box(s * 0.715, 1.16, 0.32, 0.03, 0.5, 0.09, BLACK, { ...nc, rollDeg: s * 11 });
    b.box(s * 0.68, 1.155, 1.39, 0.05, 0.05, 0.7, WHITE, { ...nc, pitchDeg: 33, rollDeg: s * 12 });
    // Chequers: two rows of blue and yellow from the front wing to the back one, laid on the curve of the side.
    const n = 9;
    const len = 3.7 / n;
    for (let i = 0; i < n; i++) for (let row = 0; row < 2; row++) {
      const z = -1.85 + len * (i + 0.5);
      if (row === 0 && Math.abs(Math.abs(z) - 1.4) < 0.3) continue; // the wheel arches
      const yaw = (Math.atan2(side(z + 0.1) - side(z - 0.1), 0.2) * 180) / Math.PI;
      b.box(s * (side(z) + 0.001), 0.52 + row * 0.17, z, 0.012, 0.17, len, (i + row) % 2 ? YELLOW : BLUE, { ...nc, yawDeg: s * yaw });
    }
    b.box(s * 0.925, 0.27, 0, 0.02, 0.09, 1.9, BLACK, nc); // sill
    for (const z of [-0.84, 0.32, 1.12]) b.box(s * 0.929, 0.64, z, 0.006, 0.56, 0.012, 0x3a3f44, nc); // door shuts
    for (const z of [0.1, 0.98]) b.box(s * 0.93, 0.85, z, 0.024, 0.03, 0.17, 0x2a2d30, nc); // handles
    b.box(s * 0.97, 1.0, -0.66, 0.16, 0.12, 0.09, BLACK, nc); // mirrors
    b.box(s * 0.97, 1.0, -0.612, 0.13, 0.09, 0.01, 0x9fb4c0, nc);
    // Wheel arches.
    for (const z of [-1.4, 1.4]) b.rod(s * 0.86, 0.34, z, 0.41, 0.15, BLACK, { ...nc, rollDeg: 90 });
    // Lamps, set into the corners.
    b.box(s * 0.62, 0.65, -2.17, 0.32, 0.13, 0.1, BLACK, { ...nc, yawDeg: -s * 22 });
    b.box(s * 0.61, 0.66, -2.225, 0.27, 0.085, 0.06, LAMP, { ...nc, yawDeg: -s * 22 });
    b.box(s * 0.64, 0.42, -2.225, 0.16, 0.06, 0.04, 0xffa62a, { ...nc, yawDeg: -s * 14 });
    b.box(s * 0.63, 0.73, 2.235, 0.32, 0.15, 0.08, RED, { ...nc, yawDeg: s * 14 });
    b.box(s * 0.5, 0.73, 2.265, 0.07, 0.13, 0.06, 0xf4f0e6, { ...nc, yawDeg: s * 8 });
  }
  // Nose and tail: grille, bumpers, plates, exhaust.
  b.box(0, 0.6, -2.245, 0.72, 0.15, 0.04, BLACK, nc);
  for (let i = -3; i <= 3; i++) b.box(i * 0.1, 0.6, -2.268, 0.012, 0.13, 0.01, 0x8d9398, nc);
  b.box(0, 0.36, -2.235, 1.1, 0.1, 0.05, BLACK, nc);
  b.box(0, 0.44, -2.275, 0.5, 0.1, 0.012, 0xf6f6f0, nc);
  b.box(0, 0.72, 2.262, 0.5, 0.1, 0.012, 0xf0d43a, nc);
  b.box(0, 0.4, 2.235, 1.25, 0.13, 0.05, BLACK, nc);
  b.rod(-0.55, 0.3, 2.25, 0.035, 0.12, 0x8d9398, { ...nc, pitchDeg: 90 });
  // Red and yellow chevrons across the boot.
  for (let i = -4; i <= 4; i++) b.box(i * 0.1, 0.575, 2.256, 0.07, 0.13, 0.01, i % 2 ? RED : YELLOW, { ...nc, rollDeg: i < 0 ? -28 : i > 0 ? 28 : 0 });
  // The roof light bar: a black base with blue lenses and a white middle.
  b.box(0, 1.52, 0.2, 1.16, 0.05, 0.27, BLACK, nc);
  for (const s of [-1, 1]) {
    b.box(s * 0.38, 1.595, 0.2, 0.38, 0.1, 0.25, 0x1f55ff, nc);
    b.box(s * 0.578, 1.595, 0.2, 0.02, 0.1, 0.24, 0x123a7c, nc);
  }
  b.box(0, 1.59, 0.2, 0.36, 0.09, 0.23, 0xdfe6ec, nc);
  b.rod(0.25, 1.62, 0.98, 0.006, 0.42, BLACK, { ...nc, pitchDeg: 18 }); // aerial
  // Inside: dash, seats, wheel (right-hand drive).
  for (const s of [-1, 1]) place(b, s * 0.82, 0.34, -1.4, wheel);
  for (const s of [-1, 1]) place(b, s * 0.82, 0.34, 1.4, wheel);
}

/** Where the two halves of the light bar are (car coordinates), for the flash. */
export const LIGHT_BAR = { x: 0.38, y: 1.6, z: 0.2 };
