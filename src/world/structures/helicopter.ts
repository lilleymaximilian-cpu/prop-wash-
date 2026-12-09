import type { StaticBuilder } from '../builder';

/*
 * A generic military utility helicopter (fictional, no markings): fuselage
 * with a glazed cockpit, engine housing, tail boom and fin, skids, and stub
 * wings with rocket pods. ~14 m long. Local −Z is the nose, y up from the
 * bottom of the skids. The rotors are separate so they can spin.
 */

const BODY = 0x3f4a2e;
const DARK = 0x2f3822;
const GLASS = 0x1c2a33;
const STEEL = 0x50555b;
const GUNMETAL = 0x2a2c2e;
const nc = { collide: false } as const;

/** Top of the rotor mast, where the main rotor's hub sits. */
export const MAST_TOP: [number, number, number] = [0, 4.15, -0.3];
/** Centre of the tail rotor (it spins about local X). */
export const TAIL_ROTOR: [number, number, number] = [0.38, 3.5, 10.4];

export function helicopterBody(b: StaticBuilder): void {
  b.box(0, 1.95, 0.2, 2.1, 2.0, 5.6, BODY, { jitter: 0.06 }); // cabin
  b.box(0, 1.65, -3.1, 1.9, 1.5, 1.6, BODY, { jitter: 0.06 }); // cockpit lower
  b.box(0, 1.5, -4.1, 1.4, 1.0, 0.8, BODY, { pitchDeg: 12, jitter: 0.06 }); // nose
  b.box(0, 2.55, -2.95, 1.8, 0.95, 1.9, GLASS, { pitchDeg: -18, collide: false }); // canopy
  for (const s of [-1, 1]) {
    b.box(s * 1.06, 2.25, -0.2, 0.04, 0.8, 1.6, GLASS, nc); // cabin windows
    b.box(s * 1.07, 1.9, 1.2, 0.03, 1.6, 0.04, DARK, nc); // door line
  }
  b.box(0, 3.25, 0.4, 1.5, 0.8, 3.2, DARK, { jitter: 0.05 }); // engine housing
  for (const s of [-1, 1]) b.rod(s * 0.62, 3.35, 2.2, 0.2, 0.7, GUNMETAL, { pitchDeg: 70, collide: false }); // exhausts
  b.rod(MAST_TOP[0], 3.7, MAST_TOP[2], 0.16, 0.9, STEEL, nc); // rotor mast
  // Tail boom, tapering, with the fin and tailplane.
  b.box(0, 2.45, 4.6, 0.8, 0.85, 3.6, BODY, { jitter: 0.05 });
  b.box(0, 2.6, 7.9, 0.5, 0.55, 3.4, BODY, { jitter: 0.05 });
  b.box(0, 3.4, 10.0, 0.14, 2.0, 1.3, BODY, { pitchDeg: -15 }); // fin
  b.box(0, 2.6, 9.2, 2.6, 0.08, 0.8, BODY, nc); // tailplane
  // Skids.
  for (const s of [-1, 1]) {
    b.rod(s * 1.25, 0.1, 0, 0.07, 4.6, GUNMETAL, { pitchDeg: 90, collide: false });
    for (const z of [-1.4, 1.4]) b.box(s * 1.05, 0.55, z, 0.08, 0.9, 0.12, GUNMETAL, { collide: false, rollDeg: s * -25 });
  }
  // Stub wings with a rocket pod and two missiles each side.
  b.box(0, 1.9, 0.8, 4.4, 0.12, 0.9, DARK, nc);
  for (const s of [-1, 1]) {
    b.rod(s * 1.9, 1.62, 0.7, 0.24, 1.5, GUNMETAL, { pitchDeg: 90, collide: false });
    b.rod(s * 1.9, 1.62, -0.06, 0.18, 0.04, 0x15161a, { pitchDeg: 90, collide: false });
    for (const o of [-0.25, 0.25]) b.rod(s * (1.45 + o * 0.3), 1.62, 0.6, 0.08, 1.6, 0x6b6d62, { pitchDeg: 90, collide: false });
  }
  // Nose sensor turret and a chin gun.
  b.rod(0, 0.95, -4.2, 0.28, 0.4, GUNMETAL, nc);
  b.rod(0, 0.9, -4.9, 0.05, 1.2, GUNMETAL, { pitchDeg: 90, collide: false });
  b.box(0, 3.65, 1.6, 0.06, 0.6, 0.06, GUNMETAL, nc); // antenna
  b.box(0, 1.0, 1.0, 0.25, 0.08, 0.25, 0xff3030, nc); // belly beacon
}

/** Four main rotor blades round a hub, centred on the hub (spins about Y). */
export function mainRotor(b: StaticBuilder): void {
  b.rod(0, -0.1, 0, 0.3, 0.3, STEEL, nc);
  for (const yaw of [0, 90]) b.box(0, 0.05, 0, 12.4, 0.05, 0.42, 0x1e1f1c, { collide: false, yawDeg: yaw });
}

/** Two tail rotor blades, centred on the hub (spins about X). */
export function tailRotor(b: StaticBuilder): void {
  b.rod(0, 0, 0, 0.12, 0.2, STEEL, { rollDeg: 90, collide: false });
  b.box(0.05, 0, 0, 0.04, 2.2, 0.2, 0x1e1f1c, nc);
}
