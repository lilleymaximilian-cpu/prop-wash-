import type { Mesh } from 'three';
import type { StaticBuilder } from '../builder';
import { makeSign } from '../sign';

/*
 * The police helicopter: a light twin with a rounded, glazed cabin, a slim
 * tail boom with a shrouded tail rotor, skids, a camera ball under the nose
 * and a searchlight. Front is −Z, standing on its skids at y 0. Generic.
 */

const NAVY = 0x14264d;
const YELLOW = 0xf0d02a;
const WHITE = 0xe9ecef;
const GLASS = 0x182631;
const DARK = 0x17191c;
const STEEL = 0x6f767c;
const nc = { collide: false } as const;

/** Where the main rotor and the tail rotor turn, and the searchlight hangs. */
export const P_MAST: [number, number, number] = [0, 3.32, 0.2];
export const P_TAIL: [number, number, number] = [0, 2.35, 6.55];
export const P_LAMP: [number, number, number] = [0.62, 0.62, -0.9];

export function policeHeli(b: StaticBuilder): void {
  // Cabin, engine deck and boom in one skin.
  b.loft([
    { z: -2.75, w: 0.12, y0: 1.12, y1: 1.3, n: 2 },
    { z: -2.55, w: 0.45, y0: 0.88, y1: 1.6, n: 2.2 },
    { z: -2.1, w: 0.74, y0: 0.7, y1: 2.0, n: 2.5 },
    { z: -1.4, w: 0.9, y0: 0.62, y1: 2.42, n: 2.9 },
    { z: -0.5, w: 0.95, y0: 0.6, y1: 2.6, n: 3.2 },
    { z: 0.7, w: 0.95, y0: 0.62, y1: 2.6, n: 3.2 },
    { z: 1.7, w: 0.82, y0: 0.82, y1: 2.5, n: 3 },
    { z: 2.5, w: 0.5, y0: 1.32, y1: 2.32, n: 2.6 },
    { z: 3.1, w: 0.27, y0: 1.72, y1: 2.24, n: 2.3 },
    { z: 5.9, w: 0.15, y0: 2.0, y1: 2.34, n: 2.2 },
  ], NAVY, 48);
  // Nose and windscreen glass, a skin just proud of the shell.
  b.loft([
    { z: -2.62, w: 0.34, y0: 1.16, y1: 1.5, n: 2.1 },
    { z: -2.4, w: 0.6, y0: 1.18, y1: 1.79, n: 2.3 },
    { z: -2.0, w: 0.79, y0: 1.24, y1: 2.08, n: 2.5 },
    { z: -1.4, w: 0.92, y0: 1.3, y1: 2.43, n: 2.9 },
    { z: -1.05, w: 0.945, y0: 1.32, y1: 2.5, n: 3 },
  ], GLASS, 44);
  b.box(0, 1.92, -2.03, 0.05, 0.92, 0.05, NAVY, { ...nc, pitchDeg: -54 });
  for (const s of [-1, 1]) {
    // Door windows, frames and handles.
    b.box(s * 0.93, 1.78, -0.62, 0.05, 0.66, 0.66, GLASS, nc);
    b.box(s * 0.94, 1.78, 0.42, 0.05, 0.62, 0.9, GLASS, nc);
    b.box(s * 0.955, 1.62, -0.2, 0.02, 1.5, 0.03, DARK, nc);
    b.box(s * 0.955, 1.62, 0.98, 0.02, 1.4, 0.03, DARK, nc);
    b.box(s * 0.965, 1.32, -0.34, 0.03, 0.04, 0.16, STEEL, nc);
    // The yellow flash and white band.
    b.box(s * 0.952, 1.16, 0.05, 0.02, 0.3, 2.3, YELLOW, nc);
    b.box(s * 0.956, 0.97, 0.05, 0.02, 0.06, 2.3, WHITE, nc);
    b.box(s * 0.235, 2.05, 4.0, 0.02, 0.2, 1.5, YELLOW, { ...nc, yawDeg: s * 2.5 });
    // Skids.
    b.rod(s * 1.02, 0.06, -0.2, 0.055, 3.5, DARK, { ...nc, pitchDeg: 90 });
    b.rod(s * 1.02, 0.19, -2.08, 0.05, 0.42, DARK, { ...nc, pitchDeg: -48 });
    for (const z of [-1.0, 0.85]) b.rod(s * 0.8, 0.38, z, 0.045, 0.82, DARK, { ...nc, rollDeg: s * 36 });
    // Engine intakes and exhausts.
    b.box(s * 0.4, 2.72, 0.05, 0.34, 0.26, 0.5, DARK, nc);
    b.rod(s * 0.32, 2.7, 1.72, 0.13, 0.5, STEEL, { ...nc, pitchDeg: 78 });
    b.rod(s * 0.32, 2.72, 1.98, 0.1, 0.04, 0x090909, { ...nc, pitchDeg: 78 });
    // Tailplane with end fins.
    b.box(s * 0.62, 2.18, 5.35, 1.1, 0.05, 0.42, NAVY, nc);
    b.box(s * 1.17, 2.24, 5.42, 0.05, 0.62, 0.5, YELLOW, nc);
  }
  // Engine cowling and mast.
  b.loft([
    { z: -0.75, w: 0.3, y0: 2.5, y1: 2.62, n: 2.4 },
    { z: -0.3, w: 0.52, y0: 2.45, y1: 2.88, n: 2.8 },
    { z: 0.9, w: 0.52, y0: 2.45, y1: 2.92, n: 2.8 },
    { z: 1.9, w: 0.34, y0: 2.3, y1: 2.66, n: 2.4 },
    { z: 2.5, w: 0.14, y0: 2.2, y1: 2.38, n: 2 },
  ], NAVY, 32);
  b.rod(0, 3.05, 0.2, 0.09, 0.55, STEEL, nc);
  // The shrouded tail rotor: a ring with the fin over it.
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    b.box(0, P_TAIL[1] + Math.cos(a) * 0.55, P_TAIL[2] + Math.sin(a) * 0.55, 0.26, 0.16, 0.2, NAVY, { ...nc, pitchDeg: (a * 180) / Math.PI });
  }
  b.box(0, 3.18, 6.85, 0.1, 0.85, 0.62, NAVY, { ...nc, pitchDeg: 20 });
  b.box(0, 3.42, 6.95, 0.11, 0.2, 0.62, YELLOW, { ...nc, pitchDeg: 20 });
  b.box(0, 1.62, 6.75, 0.08, 0.35, 0.4, NAVY, { ...nc, pitchDeg: -25 });
  // Camera ball under the nose, searchlight, aerials and the belly strobe.
  b.rod(0, 0.66, -1.75, 0.1, 0.16, STEEL, nc);
  b.loft([{ z: -1.99, w: 0.05, y0: 0.4, y1: 0.5, n: 2 }, { z: -1.93, w: 0.16, y0: 0.29, y1: 0.61, n: 2 }, { z: -1.75, w: 0.22, y0: 0.23, y1: 0.67, n: 2 }, { z: -1.57, w: 0.16, y0: 0.29, y1: 0.61, n: 2 }, { z: -1.51, w: 0.05, y0: 0.4, y1: 0.5, n: 2 }], WHITE, 20);
  b.rod(0, 0.45, -1.97, 0.08, 0.06, DARK, { ...nc, pitchDeg: 90 });
  b.rod(P_LAMP[0], P_LAMP[1], P_LAMP[2], 0.16, 0.34, DARK, { ...nc, pitchDeg: 60 });
  b.box(0, 0.56, 0.3, 0.16, 0.08, 0.16, 0x3f7dff, nc);
  b.box(0, 2.62, 3.4, 0.02, 0.34, 0.2, WHITE, { ...nc, pitchDeg: 25 });
}

/** POLICE down both sides. */
export function policeSigns(): Mesh[] {
  return [-1, 1].map((s) => {
    const sign = makeSign('POLICE', 1.3, 0.27, '#f0d02a', '#14264d', false, 'Arial, Helvetica, sans-serif');
    sign.position.set(s * 0.972, 1.16, 0.2);
    sign.rotation.y = (s * Math.PI) / 2;
    return sign;
  });
}

/** Four slim blades with yellow tips, centred on the hub. */
export function policeRotor(b: StaticBuilder): void {
  b.rod(0, 0, 0, 0.2, 0.18, STEEL, nc);
  for (const yaw of [0, 90]) {
    b.box(0, 0.05, 0, 10.4, 0.035, 0.27, DARK, { ...nc, yawDeg: yaw });
    b.box(0, 0.05, 0, 0.9, 0.07, 0.18, STEEL, { ...nc, yawDeg: yaw });
  }
}

export function policeTailRotor(b: StaticBuilder): void {
  b.rod(0, 0, 0, 0.09, 0.2, STEEL, { ...nc, rollDeg: 90 });
  for (let i = 0; i < 4; i++) b.box(0, 0, 0, 0.03, 0.94, 0.1, 0x3a3e42, { ...nc, pitchDeg: i * 45 });
}
