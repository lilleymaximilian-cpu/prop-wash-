import type { StaticBuilder } from '../builder';

/*
 * A twin-engine attack helicopter in the style of an Apache (fictional, no
 * markings): a narrow, flat-sided fuselage with two cockpits one behind the
 * other (the gunner low in front, the pilot higher behind), a sensor turret
 * on the nose, a chain gun under the chin, engine pods either side of the
 * rotor mast, a radar dome on top of the mast, stub wings carrying rocket
 * pods and missile racks, wheeled landing gear with a tail wheel, and a tail
 * rotor mounted high on the left of the fin with a tailplane at its foot.
 * About 15 m long. Local −Z is the nose, y up from the bottom of the wheels.
 * The rotors are separate so they can spin.
 */

const BODY = 0x3a4030;
const PANEL = 0x343a2b;
const DARK = 0x262b20;
const GLASS = 0x1a252d;
const STEEL = 0x4f545a;
const GUNMETAL = 0x2a2c2e;
const BLACK = 0x141517;
const MISSILE = 0x5d6152;
const nc = { collide: false } as const;
const along = { pitchDeg: 90, collide: false } as const;

/** Top of the rotor mast, where the main rotor's hub sits. */
export const MAST_TOP: [number, number, number] = [0, 3.95, -0.35];
/** Centre of the tail rotor (it spins about local X), high on the left of the fin. */
export const TAIL_ROTOR: [number, number, number] = [-0.42, 3.75, 9.85];

export function helicopterBody(b: StaticBuilder): void {
  // Fuselage: a slim, slab-sided body, deeper under the cockpits, tapering into the boom.
  b.box(0, 1.75, -0.6, 1.35, 1.55, 4.6, BODY, { jitter: 0.04 });
  b.box(0, 2.25, 1.8, 1.25, 1.0, 1.8, BODY, { jitter: 0.04 });
  b.box(0, 1.5, -3.35, 1.05, 1.1, 1.4, BODY, { jitter: 0.04 }); // nose bay
  b.box(0, 1.15, -0.8, 1.2, 0.3, 3.6, PANEL, nc); // belly fairing
  // Tandem cockpits: the gunner's canopy low and forward, the pilot's raised behind it.
  b.box(0, 2.62, -2.55, 1.05, 0.7, 1.35, GLASS, { pitchDeg: -14, collide: false });
  b.box(0, 3.0, -1.3, 1.08, 0.72, 1.3, GLASS, { pitchDeg: -10, collide: false });
  b.box(0, 2.98, -1.95, 1.12, 0.06, 0.08, DARK, nc); // frame between the canopies
  for (const s of [-1, 1]) b.box(s * 0.55, 2.7, -1.9, 0.04, 0.5, 2.4, DARK, nc); // canopy rails
  b.box(0, 2.85, -0.35, 1.2, 0.75, 1.2, BODY, { jitter: 0.03 }); // fairing behind the pilot, under the mast
  // Sensor turret on the nose: a drum with two sighting windows.
  b.rod(0, 1.45, -4.2, 0.42, 0.75, DARK, nc);
  for (const s of [-1, 1]) b.box(s * 0.22, 1.5, -4.62, 0.26, 0.26, 0.06, 0x2c3a44, nc);
  b.rod(0, 2.05, -4.1, 0.16, 0.3, DARK, nc); // night-vision sensor above it
  // Chain gun under the chin: turret and a long barrel pointing ahead.
  b.rod(0, 0.95, -2.45, 0.26, 0.35, GUNMETAL, nc);
  b.rod(0, 0.82, -3.5, 0.06, 2.0, GUNMETAL, along);
  b.box(0, 0.82, -2.7, 0.22, 0.2, 0.6, GUNMETAL, nc);
  // Engine pods either side of the mast, each with an exhaust deflector at the back.
  for (const s of [-1, 1]) {
    b.rod(s * 0.95, 2.7, 0.6, 0.38, 2.8, PANEL, along);
    b.box(s * 0.95, 2.7, -0.85, 0.5, 0.5, 0.1, DARK, nc); // intake
    b.box(s * 1.08, 2.75, 2.15, 0.5, 0.42, 0.55, DARK, { yawDeg: s * 25, collide: false }); // exhaust
    b.box(s * 1.3, 2.75, 2.3, 0.04, 0.32, 0.3, BLACK, { yawDeg: s * 25, collide: false });
    b.box(s * 0.62, 2.55, 0.6, 0.3, 0.25, 2.2, BODY, nc); // pylon joining pod to body
  }
  // Rotor mast with the radar dome on top (the hub sits under it).
  b.rod(MAST_TOP[0], 3.55, MAST_TOP[2], 0.17, 0.85, STEEL, nc);
  b.rod(MAST_TOP[0], MAST_TOP[1] + 0.55, MAST_TOP[2], 0.55, 0.45, PANEL, nc);
  b.rod(MAST_TOP[0], MAST_TOP[1] + 0.82, MAST_TOP[2], 0.4, 0.12, PANEL, nc);
  // Stub wings, each with a rocket pod inboard and a rack of four missiles outboard.
  b.box(0, 1.85, 0.15, 5.4, 0.12, 1.05, PANEL, { jitter: 0.02 });
  for (const s of [-1, 1]) {
    b.box(s * 2.7, 1.85, 0.15, 0.18, 0.4, 1.1, DARK, nc); // wingtip
    for (const x of [1.35, 2.25]) b.box(s * x, 1.62, 0.15, 0.12, 0.35, 0.6, DARK, nc); // pylons
    b.rod(s * 1.35, 1.2, 0.15, 0.3, 1.7, 0x4a4f3e, along); // rocket pod
    b.rod(s * 1.35, 1.2, -0.72, 0.24, 0.04, BLACK, along); // its open front
    for (const dx of [-0.17, 0.17]) {
      for (const dy of [-0.15, 0.17]) {
        b.rod(s * 2.25 + dx, 1.3 + dy, 0.1, 0.08, 1.6, MISSILE, along);
        b.box(s * 2.25 + dx, 1.3 + dy, -0.72, 0.1, 0.1, 0.08, 0x8b2a22, nc); // seeker tip
      }
    }
  }
  // Landing gear: two main wheels on swept legs below the cockpit, and a tail wheel.
  for (const s of [-1, 1]) {
    b.box(s * 0.95, 0.75, -1.5, 0.12, 1.0, 0.12, GUNMETAL, { rollDeg: s * -28, collide: false });
    b.box(s * 0.8, 0.95, -1.15, 0.1, 0.1, 0.9, GUNMETAL, nc);
    b.rod(s * 1.2, 0.35, -1.55, 0.35, 0.22, BLACK, { rollDeg: 90, collide: false });
  }
  b.box(0, 1.1, 8.55, 0.12, 1.85, 0.12, GUNMETAL, { pitchDeg: 12, collide: false });
  b.rod(0, 0.22, 8.4, 0.22, 0.14, BLACK, { rollDeg: 90, collide: false });
  // Tail boom, tapering, to a swept fin with the tailplane at its foot.
  b.box(0, 2.3, 4.4, 0.75, 0.8, 3.6, BODY, { jitter: 0.04 });
  b.box(0, 2.35, 7.6, 0.5, 0.55, 3.0, BODY, { jitter: 0.04 });
  b.box(0, 3.15, 9.55, 0.16, 2.2, 1.2, BODY, { pitchDeg: -22 }); // fin
  b.box(0, 2.15, 9.3, 3.2, 0.08, 0.9, PANEL, nc); // tailplane
  b.box(-0.3, 3.75, 9.85, 0.3, 0.3, 0.3, DARK, nc); // tail rotor gearbox
  // Odds and ends: antennas, a beacon, a step under the pilot's door.
  b.box(0, 3.05, 3.0, 0.05, 0.5, 0.05, GUNMETAL, nc);
  b.box(0, 1.0, 1.5, 0.22, 0.08, 0.22, 0xff3030, nc);
  for (const s of [-1, 1]) b.box(s * 0.72, 1.3, -1.2, 0.08, 0.04, 0.3, GUNMETAL, nc);
}

/** Four main rotor blades round a hub, centred on the hub (spins about Y). */
export function mainRotor(b: StaticBuilder): void {
  b.rod(0, -0.1, 0, 0.32, 0.3, STEEL, nc);
  for (const yaw of [0, 90]) b.box(0, 0.05, 0, 14.0, 0.05, 0.5, 0x1e1f1c, { collide: false, yawDeg: yaw });
}

/** The tail rotor: two pairs of blades crossed at a narrow X (a scissor rotor), centred on the hub (spins about X). */
export function tailRotor(b: StaticBuilder): void {
  b.rod(0, 0, 0, 0.13, 0.22, STEEL, { rollDeg: 90, collide: false });
  for (const a of [-28, 28]) b.box(-0.06, 0, 0, 0.04, 2.8, 0.22, 0x1e1f1c, { collide: false, rollDeg: 0, pitchDeg: a });
}
