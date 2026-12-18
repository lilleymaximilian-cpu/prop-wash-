import { Euler, Quaternion, Vector3 } from 'three';
import type { StaticBuilder } from '../builder';

const UP = new Vector3(0, 1, 0);
const DEG = Math.PI / 180;

/**
 * Supercar bodies, sculpted with smooth lofted panels instead of boxes:
 * three designs to choose from (generic, no real make). Each keeps the same
 * footprint and wheel spots as before (wheels at z −1.45 / 1.4, x ±0.88,
 * radius 0.36), so the physics and seats are unchanged. Front is −Z.
 */

export type WheelPlacer = (b: StaticBuilder, x: number, y: number, z: number, draw: (b: StaticBuilder, x: number, y: number, z: number) => void) => void;

const CARBON = 0x121214;
const BLACK = 0x08080a;
const GLASS = 0x1b2a38;
const LED = 0xf2f8ff;
const AMBER = 0xff9a1a;
const RED = 0xff1a1a;
const TYRE = 0x161616;
const nc = { collide: false } as const;


type Section = { z: number; w: number; y0: number; y1: number; n?: number; top?: number };

/**
 * A lofted body that remembers its shape, so lights, vents and mirrors can be
 * stuck flush onto its surface instead of floating near it.
 */
class Body {
  private readonly s: Section[];
  constructor(private readonly b: StaticBuilder, sections: Section[], colour: number) {
    this.s = sections;
    b.loft(sections, colour);
  }

  /** Section shape at z (linear between the given sections). */
  private sec(z: number): Required<Section> {
    const s = this.s;
    let i = 0;
    while (i < s.length - 2 && z > s[i + 1]!.z) i++;
    const a = s[i]!;
    const c = s[i + 1]!;
    const t = Math.min(1, Math.max(0, (z - a.z) / (c.z - a.z)));
    const l = (p: number, q: number) => p + (q - p) * t;
    return { z, w: l(a.w, c.w), y0: l(a.y0, c.y0), y1: l(a.y1, c.y1), n: l(a.n ?? 3, c.n ?? 3), top: l(a.top ?? 0, c.top ?? 0) };
  }

  /** Surface point at z, height parameter v (−1 bottom .. 1 top) on `side` (±1). */
  point(z: number, v: number, side: number): [number, number, number] {
    const q = this.sec(z);
    const a = v * (Math.PI / 2);
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const ex = 2 / q.n;
    const u = Math.sign(sn) * Math.abs(sn) ** ex;
    const x = Math.abs(c) ** ex * q.w * (1 - q.top * Math.max(0, (u - 0.3) / 0.7) ** 2);
    return [side * x, (q.y0 + q.y1) / 2 + u * (q.y1 - q.y0) / 2, z];
  }

  /** Outward surface normal at the same spot. */
  normal(z: number, v: number, side: number): [number, number, number] {
    const e = 0.01;
    const p0 = this.point(z - e, v, side);
    const p1 = this.point(z + e, v, side);
    const q0 = this.point(z, v - e * 2, side);
    const q1 = this.point(z, v + e * 2, side);
    const dz = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const dv = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]];
    // dv × dz points outwards on the right side; flip on the left.
    let n = [dv[1]! * dz[2]! - dv[2]! * dz[1]!, dv[2]! * dz[0]! - dv[0]! * dz[2]!, dv[0]! * dz[1]! - dv[1]! * dz[0]!];
    const len = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    n = n.map((k) => (k / len) * side);
    return [n[0]!, n[1]!, n[2]!];
  }

  /**
   * A thin panel (lamp, vent, trim) lying flush on the surface at (z, v):
   * `w` across, `len` along the car, standing `t` proud of the paint.
   */
  stick(z: number, v: number, side: number, w: number, len: number, t: number, colour: number, spinDeg = 0): void {
    const p = this.point(z, v, side);
    const n = this.normal(z, v, side);
    // Turn the panel's thin (y) axis onto the normal, keeping its length along the car.
    const q = new Quaternion().setFromUnitVectors(UP, new Vector3(...n));
    if (spinDeg) q.multiply(new Quaternion().setFromAxisAngle(UP, spinDeg * DEG));
    const e = new Euler().setFromQuaternion(q, 'YXZ');
    const k = t / 2 - 0.004;
    this.b.box(p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k, w, t, len, colour, { collide: false, pitchDeg: e.x / DEG, yawDeg: e.y / DEG, rollDeg: e.z / DEG });
  }

  /** Half-width of the body at z and height y (for parts on the flat end caps). */
  halfWidth(z: number, y: number): number {
    const q = this.sec(z);
    const hh = (q.y1 - q.y0) / 2;
    const u = Math.max(-1, Math.min(1, (y - (q.y0 + q.y1) / 2) / hh));
    return q.w * (1 - q.top * Math.max(0, (u - 0.3) / 0.7) ** 2) * (1 - Math.abs(u) ** q.n) ** (1 / q.n);
  }
}

const WZ = [-1.45, 1.4];
const WX = 0.88;
const WY = 0.36;

/** A low-profile wheel: tyre, sidewall, dished rim with `spokes` twin spokes, a caliper and centre cap. */
function sportWheel(rim: number, caliper: number, spokes: number) {
  return (b: StaticBuilder, x: number, y: number, z: number): void => {
    const s = Math.sign(x) || 1;
    b.rod(x, y, z, 0.36, 0.3, TYRE, { rollDeg: 90, collide: false });
    b.rod(x + s * 0.03, y, z, 0.3, 0.28, 0x222224, { rollDeg: 90, collide: false }); // sidewall
    b.rod(x + s * 0.1, y, z, 0.27, 0.12, 0x1a1a1c, { rollDeg: 90, collide: false }); // barrel (dark inside)
    b.rod(x + s * 0.158, y, z, 0.275, 0.016, 0x0c0c0e, { rollDeg: 90, collide: false }); // dark face behind the spokes
    b.rod(x + s * 0.162, y, z, 0.285, 0.012, rim, { rollDeg: 90, collide: false }); // rim lip
    b.rod(x + s * 0.164, y, z, 0.255, 0.014, 0x0c0c0e, { rollDeg: 90, collide: false });
    for (let k = 0; k < spokes; k++) {
      const a = (k / spokes) * Math.PI * 2;
      for (const d of [-0.09, 0.09]) {
        const aa = a + d;
        b.box(x + s * 0.172, y + Math.cos(aa) * 0.14, z + Math.sin(aa) * 0.14, 0.02, 0.24, 0.04, rim, { collide: false, pitchDeg: (aa * 180) / Math.PI });
      }
    }
    b.rod(x + s * 0.175, y, z, 0.06, 0.02, rim, { rollDeg: 90, collide: false }); // hub
    b.rod(x + s * 0.188, y, z, 0.03, 0.012, BLACK, { rollDeg: 90, collide: false }); // centre lock
    b.box(x + s * 0.145, y + 0.12, z - 0.12, 0.03, 0.12, 0.16, caliper, { collide: false, pitchDeg: 40 }); // caliper behind the spokes
  };
}

/** A sculpted bulge over a wheel (front or rear fender), so the tyre sits inside the bodywork. */
function fender(b: StaticBuilder, paint: number, z: number, top: number, w = 0.2, len = 1.3): void {
  for (const s of [-1, 1]) {
    b.pushFrame(s * 0.8, 0, 0);
    b.loft([
      { z: z - len / 2, w: w * 0.5, y0: 0.3, y1: top - 0.18, n: 3 },
      { z: z - len * 0.28, w: w, y0: 0.28, y1: top - 0.03, n: 3, top: 0.3 },
      { z, w: w * 1.05, y0: 0.28, y1: top, n: 3, top: 0.35 },
      { z: z + len * 0.28, w: w, y0: 0.28, y1: top - 0.03, n: 3, top: 0.3 },
      { z: z + len / 2, w: w * 0.5, y0: 0.3, y1: top - 0.18, n: 3 },
    ], paint);
    b.popFrame();
  }
}

function wheels(b: StaticBuilder, place: WheelPlacer, rim: number, caliper: number, spokes: number): void {
  const draw = sportWheel(rim, caliper, spokes);
  for (const z of WZ) for (const s of [-1, 1]) place(b, s * WX, WY, z, draw);
}

function plates(b: StaticBuilder, zf: number, yf: number, zr: number, yr: number): void {
  b.box(0, yf, zf, 0.46, 0.1, 0.02, 0xe8e8e0, nc);
  b.box(0, yr, zr, 0.46, 0.1, 0.02, 0xe8c84a, nc);
}

/** Headlamp cluster flush on the nose: a black housing, an LED strip and a lens, an amber marker outboard. */
function headlamp(body: Body, z: number, v: number, s: number, w: number, len: number): void {
  body.stick(z, v, s, w, len, 0.012, BLACK); // housing
  body.stick(z - len * 0.25, v + 0.05, s, w * 0.92, len * 0.12, 0.016, LED); // daytime strip
  body.stick(z + len * 0.05, v - 0.02, s, w * 0.38, len * 0.32, 0.015, 0x8fa6bc); // projector lens
  body.stick(z + len * 0.05, v - 0.02, s, w * 0.38, len * 0.32, 0.015, 0x8fa6bc, 0);
}

/**
 * A — "Blade": an aggressive mid-engined wedge. Knife-edge nose, deep side
 * scallops into big intakes, a teardrop canopy, rear hips flared over the
 * wheels, a carbon wing on swan-neck struts, full-width light blade, diffuser.
 */
export function supercarBlade(b: StaticBuilder, paint: number, place: WheelPlacer): void {
  const body = new Body(b, [
    { z: -2.36, w: 0.74, y0: 0.24, y1: 0.34, n: 4 },
    { z: -2.2, w: 0.9, y0: 0.2, y1: 0.44, n: 4 },
    { z: -1.85, w: 0.98, y0: 0.2, y1: 0.56, n: 4, top: 0.08 },
    { z: -1.45, w: 1.0, y0: 0.22, y1: 0.63, n: 4, top: 0.1 },
    { z: -1.0, w: 0.97, y0: 0.24, y1: 0.66, n: 4, top: 0.12 },
    { z: -0.4, w: 0.9, y0: 0.27, y1: 0.68, n: 4, top: 0.1 },
    { z: 0.35, w: 0.92, y0: 0.27, y1: 0.72, n: 4, top: 0.12 },
    { z: 1.15, w: 1.02, y0: 0.25, y1: 0.8, n: 4, top: 0.14 },
    { z: 1.9, w: 1.0, y0: 0.25, y1: 0.82, n: 4.5, top: 0.12 },
    { z: 2.3, w: 0.94, y0: 0.3, y1: 0.78, n: 6, top: 0.1 },
  ], paint);
  fender(b, paint, -1.45, 0.8, 0.22, 1.25);
  fender(b, paint, 1.4, 0.86, 0.22, 1.3);
  b.loft([
    { z: -1.3, w: 0.56, y0: 0.6, y1: 0.63, n: 3 },
    { z: -0.75, w: 0.7, y0: 0.6, y1: 0.93, n: 3, top: 0.38 },
    { z: -0.05, w: 0.74, y0: 0.62, y1: 1.1, n: 3, top: 0.42 },
    { z: 0.55, w: 0.72, y0: 0.64, y1: 1.1, n: 3, top: 0.44 },
    { z: 1.15, w: 0.6, y0: 0.7, y1: 0.95, n: 3, top: 0.4 },
    { z: 1.65, w: 0.44, y0: 0.76, y1: 0.8, n: 3 },
  ], GLASS);
  b.loft([
    { z: -0.25, w: 0.28, y0: 1.06, y1: 1.1, n: 3 },
    { z: 0.2, w: 0.34, y0: 1.07, y1: 1.12, n: 3 },
    { z: 0.7, w: 0.3, y0: 1.04, y1: 1.1, n: 3 },
    { z: 1.5, w: 0.12, y0: 0.82, y1: 0.86, n: 3 },
  ], paint);
  for (let k = 0; k < 5; k++) b.box(0, 0.83 - k * 0.006, 1.68 + k * 0.11, 0.86, 0.02, 0.05, CARBON, { collide: false, pitchDeg: 8 });
  for (const s of [-1, 1]) {
    headlamp(body, -2.02, 0.55, s, 0.32, 0.36);
    body.stick(-1.86, 0.5, s, 0.08, 0.12, 0.025, AMBER);
    body.stick(-2.15, -0.2, s, 0.26, 0.18, 0.02, BLACK); // brake duct
    body.stick(-1.75, 0.85, s, 0.3, 0.32, 0.015, BLACK); // bonnet vent
    // Side scallop: a long black intake under the door, with a carbon blade over it.
    body.stick(0.6, 0.05, s, 0.26, 0.9, 0.02, BLACK);
    body.stick(0.6, 0.42, s, 0.05, 1.0, 0.025, CARBON);
    body.stick(-0.1, -0.55, s, 0.06, 2.4, 0.02, CARBON); // sill
    body.stick(-0.62, 0.5, s, 0.02, 0.02, 0.012, BLACK); // door shut lines
    body.stick(-0.3, 0.55, s, 0.04, 0.6, 0.008, 0x1a0606);
    body.stick(0.15, 0.62, s, 0.08, 0.04, 0.02, 0x2a2a2e); // door handle
    // Mirror: a stalk from the shoulder and a painted head.
    const m = body.point(-0.85, 0.92, s);
    b.box(m[0] + s * 0.06, m[1] + 0.05, m[2], 0.12, 0.025, 0.04, CARBON, { collide: false, rollDeg: s * -25 });
    b.box(m[0] + s * 0.15, m[1] + 0.1, m[2] + 0.02, 0.14, 0.08, 0.15, paint, { collide: false, yawDeg: s * 8 });
    // Wing struts from the deck to the wing.
    b.box(s * 0.48, 1.0, 2.07, 0.035, 0.32, 0.16, CARBON, { collide: false, pitchDeg: -20 });
    b.box(s * 0.96, 1.15, 2.12, 0.025, 0.2, 0.5, CARBON, nc);
    for (const x of [0.12, 0.25]) b.rod(s * x, 0.42, 2.32, 0.05, 0.08, 0xb8bcc0, { pitchDeg: 90, collide: false });
  }
  // Tail: a red blade across the full width of the end, just under the deck.
  const tz = 2.305;
  const ty = 0.7;
  const tw = body.halfWidth(2.3, ty);
  b.box(0, ty, tz, tw * 2 - 0.06, 0.045, 0.02, RED, nc);
  b.box(0, ty - 0.05, tz, tw * 2 - 0.1, 0.03, 0.015, BLACK, nc);
  b.box(0, 1.2, 2.1, 1.92, 0.04, 0.42, CARBON, { collide: false, pitchDeg: -6 }); // wing
  b.box(0, 1.24, 2.3, 1.92, 0.05, 0.05, paint, nc);
  b.box(0, 0.21, -2.26, 1.86, 0.03, 0.32, CARBON, nc); // splitter
  b.box(0, 0.3, -2.37, 0.7, 0.07, 0.02, BLACK, nc); // nose intake
  b.box(0, 0.28, 2.27, 1.7, 0.1, 0.12, CARBON, nc); // diffuser
  for (const x of [-0.6, -0.3, 0.3, 0.6]) b.box(x, 0.26, 2.3, 0.02, 0.12, 0.2, CARBON, nc);
  b.box(0, 0.68, -0.98, 0.7, 0.015, 0.03, BLACK, { collide: false, pitchDeg: -27 }); // wiper

  plates(b, -2.375, 0.29, 2.32, 0.5);
  wheels(b, place, 0x1d1e21, 0xe8b818, 5);
}

/**
 * B — "Grand Tourer": a long-bonnet front-engined coupé. Smooth flowing
 * shoulders, the cabin set well back, a fastback roof into a ducktail, bonnet
 * vents, slim swept headlights, quad round tail lights and bright rims.
 */
export function supercarGT(b: StaticBuilder, paint: number, place: WheelPlacer): void {
  const body = new Body(b, [
    { z: -2.36, w: 0.8, y0: 0.27, y1: 0.46, n: 3 },
    { z: -2.18, w: 0.93, y0: 0.22, y1: 0.6, n: 3 },
    { z: -1.5, w: 1.0, y0: 0.24, y1: 0.76, n: 3, top: 0.1 },
    { z: -0.8, w: 0.96, y0: 0.26, y1: 0.78, n: 3, top: 0.1 },
    { z: 0.0, w: 0.93, y0: 0.27, y1: 0.78, n: 3, top: 0.1 },
    { z: 0.8, w: 0.97, y0: 0.26, y1: 0.8, n: 3, top: 0.12 },
    { z: 1.45, w: 1.0, y0: 0.25, y1: 0.82, n: 3, top: 0.12 },
    { z: 2.05, w: 0.96, y0: 0.27, y1: 0.86, n: 3.5, top: 0.1 },
    { z: 2.32, w: 0.88, y0: 0.32, y1: 0.84, n: 4, top: 0.08 },
  ], paint);
  fender(b, paint, -1.45, 0.84, 0.22, 1.35);
  fender(b, paint, 1.4, 0.88, 0.22, 1.35);
  b.loft([
    { z: -0.55, w: 0.66, y0: 0.74, y1: 0.77, n: 3 },
    { z: -0.15, w: 0.74, y0: 0.74, y1: 1.08, n: 3, top: 0.34 },
    { z: 0.45, w: 0.74, y0: 0.76, y1: 1.16, n: 3, top: 0.38 },
    { z: 1.05, w: 0.7, y0: 0.78, y1: 1.06, n: 3, top: 0.38 },
    { z: 1.75, w: 0.62, y0: 0.82, y1: 0.9, n: 3, top: 0.3 },
    { z: 2.1, w: 0.5, y0: 0.84, y1: 0.87, n: 3 },
  ], GLASS);
  b.loft([
    { z: 0.0, w: 0.44, y0: 1.08, y1: 1.12, n: 3 },
    { z: 0.45, w: 0.5, y0: 1.13, y1: 1.18, n: 3 },
    { z: 1.0, w: 0.46, y0: 1.04, y1: 1.09, n: 3 },
    { z: 1.8, w: 0.34, y0: 0.88, y1: 0.92, n: 3 },
  ], paint);
  b.loft([
    { z: -1.95, w: 0.28, y0: 0.6, y1: 0.66, n: 3 },
    { z: -1.3, w: 0.34, y0: 0.73, y1: 0.8, n: 3 },
    { z: -0.6, w: 0.32, y0: 0.75, y1: 0.8, n: 3 },
  ], paint); // power bulge
  for (const s of [-1, 1]) {
    headlamp(body, -2.05, 0.45, s, 0.36, 0.42);
    body.stick(-1.82, 0.3, s, 0.07, 0.14, 0.024, AMBER);
    for (let k = 0; k < 4; k++) body.stick(-1.55 + k * 0.1, 0.92, s, 0.2, 0.035, 0.012, BLACK); // bonnet louvres
    body.stick(-0.95, 0.15, s, 0.1, 0.36, 0.02, BLACK); // fender vent
    body.stick(-0.95, 0.15, s, 0.03, 0.36, 0.024, 0xc8ccd2);
    body.stick(0.5, 0.97, s, 0.02, 2.2, 0.01, 0xc8ccd2); // chrome waist line
    body.stick(0.15, -0.6, s, 0.05, 2.0, 0.018, 0x2a2b2e); // sill
    body.stick(0.35, 0.55, s, 0.1, 0.04, 0.02, 0xc8ccd2); // handle
    const m = body.point(-0.45, 0.95, s);
    b.box(m[0] + s * 0.05, m[1] + 0.05, m[2], 0.1, 0.025, 0.04, BLACK, { collide: false, rollDeg: s * -25 });
    b.box(m[0] + s * 0.13, m[1] + 0.1, m[2], 0.14, 0.09, 0.17, paint, { collide: false, yawDeg: s * 8 });
    for (const x of [0.15, 0.3]) b.rod(s * x, 0.38, 2.34, 0.055, 0.06, 0xc8ccd2, { pitchDeg: 90, collide: false });
  }
  // Rear: four round lamps set in a black band across the end.
  const ty = 0.66;
  const tw = body.halfWidth(2.32, ty);
  b.box(0, ty, 2.322, tw * 2 - 0.04, 0.2, 0.01, BLACK, nc);
  for (const x of [-0.62, -0.38, 0.38, 0.62]) {
    b.rod(x, ty, 2.33, 0.08, 0.012, RED, { pitchDeg: 90, collide: false });
    b.rod(x, ty, 2.335, 0.04, 0.01, 0x5a0808, { pitchDeg: 90, collide: false });
  }
  const gy = 0.42;
  b.box(0, gy, -2.365, body.halfWidth(-2.36, gy) * 1.4, 0.14, 0.012, BLACK, nc); // grille
  for (let k = 0; k < 4; k++) b.box(0, gy - 0.05 + k * 0.033, -2.372, body.halfWidth(-2.36, gy) * 1.35, 0.008, 0.008, 0x60646a, nc);
  b.box(0, 0.9, 2.26, 1.3, 0.035, 0.14, paint, { collide: false, pitchDeg: 14 }); // ducktail
  b.box(0, 0.29, 2.27, 1.5, 0.08, 0.1, 0x1c1d20, nc);
  b.box(0, 0.8, -0.62, 0.8, 0.015, 0.03, BLACK, { collide: false, pitchDeg: -27 }); // wiper

  plates(b, -2.37, 0.29, 2.33, 0.48);
  wheels(b, place, 0xd2d6dc, 0xc01818, 10);
}

/**
 * C — "Prototype": an endurance-racer style hypercar. Separate fenders over
 * each wheel, a narrow central tub with a bubble canopy, a shark fin from the
 * roof to the tail, a huge floating wing, deep diffuser and light blades.
 */
export function supercarProto(b: StaticBuilder, paint: number, place: WheelPlacer): void {
  b.box(0, 0.2, 0, 1.96, 0.05, 4.5, CARBON, nc); // floor
  b.loft([
    { z: -2.38, w: 0.5, y0: 0.2, y1: 0.3, n: 4 },
    { z: -1.8, w: 0.6, y0: 0.2, y1: 0.5, n: 3.5 },
    { z: -0.6, w: 0.7, y0: 0.22, y1: 0.66, n: 3.5, top: 0.15 },
    { z: 0.8, w: 0.74, y0: 0.22, y1: 0.7, n: 3.5, top: 0.15 },
    { z: 1.9, w: 0.7, y0: 0.24, y1: 0.66, n: 4, top: 0.1 },
    { z: 2.38, w: 0.66, y0: 0.26, y1: 0.6, n: 5 },
  ], paint);
  for (const s of [-1, 1]) {
    for (const [z0, z1, front] of [[-2.3, -0.55, true], [0.45, 2.36, false]] as const) {
      const zc = (z0 + z1) / 2;
      b.pushFrame(s * 0.84, 0, 0);
      const pod = new Body(b, [
        { z: z0, w: 0.12, y0: 0.32, y1: 0.42, n: 3 },
        { z: z0 + 0.22, w: 0.17, y0: 0.26, y1: 0.66, n: 3 },
        { z: zc, w: 0.19, y0: 0.26, y1: 0.8, n: 3, top: 0.2 },
        { z: z1 - 0.25, w: 0.17, y0: 0.26, y1: 0.72, n: 3 },
        { z: z1, w: 0.12, y0: 0.3, y1: 0.58, n: 3 },
      ], paint);
      if (front) {
        // Vertical LED blades down the front of each fender, a vent on top.
        for (const side of [-1, 1]) pod.stick(z0 + 0.12, 0.25, side, 0.07, 0.05, 0.014, LED);
        pod.stick(z0 + 0.14, 0.7, 1, 0.07, 0.08, 0.014, LED);
        pod.stick(-1.1, 0.95, 1, 0.16, 0.4, 0.015, BLACK);
      } else {
        for (const side of [-1, 1]) pod.stick(z1 - 0.1, 0.3, side, 0.06, 0.06, 0.014, RED);
        pod.stick(1.0, 0.95, 1, 0.16, 0.5, 0.015, BLACK);
      }
      b.popFrame();
    }
    b.loft([
      { z: -0.6, w: 0.86, y0: 0.22, y1: 0.36, n: 4 },
      { z: -0.1, w: 0.92, y0: 0.22, y1: 0.52, n: 4 },
      { z: 0.5, w: 0.9, y0: 0.22, y1: 0.56, n: 4 },
    ], paint);
    b.box(s * 0.905, 0.4, 0.0, 0.02, 0.14, 0.42, BLACK, nc);
    b.box(s * 0.35, 0.95, 2.12, 0.025, 0.5, 0.14, CARBON, { collide: false, pitchDeg: -12 });
    b.box(s * 0.98, 1.2, 2.17, 0.02, 0.22, 0.5, CARBON, nc);
    b.box(s * 0.74, 0.72, -0.85, 0.12, 0.02, 0.04, CARBON, { collide: false, rollDeg: s * -20 });
    b.box(s * 0.82, 0.78, -0.85, 0.14, 0.07, 0.14, paint, { collide: false, yawDeg: s * 6 });
  }
  b.loft([
    { z: -1.35, w: 0.42, y0: 0.6, y1: 0.63, n: 2.5 },
    { z: -0.75, w: 0.6, y0: 0.6, y1: 0.98, n: 2.5, top: 0.25 },
    { z: 0.0, w: 0.66, y0: 0.62, y1: 1.1, n: 2.5, top: 0.3 },
    { z: 0.7, w: 0.6, y0: 0.64, y1: 1.04, n: 2.5, top: 0.3 },
    { z: 1.3, w: 0.4, y0: 0.66, y1: 0.8, n: 2.5 },
  ], GLASS);
  b.loft([
    { z: 0.2, w: 0.02, y0: 1.0, y1: 1.08, n: 2 },
    { z: 1.0, w: 0.025, y0: 0.7, y1: 1.12, n: 2 },
    { z: 2.0, w: 0.025, y0: 0.62, y1: 1.2, n: 2 },
    { z: 2.3, w: 0.02, y0: 0.62, y1: 1.2, n: 2 },
  ], paint);
  b.box(0, 0.62, 2.39, 1.0, 0.03, 0.012, RED, nc); // centre light blade
  b.box(0, 1.25, 2.18, 1.98, 0.05, 0.5, CARBON, { collide: false, pitchDeg: -8 });
  b.box(0, 1.2, 2.0, 1.98, 0.03, 0.22, CARBON, { collide: false, pitchDeg: -18 });
  b.box(0, 0.28, 2.3, 1.6, 0.14, 0.2, BLACK, nc);
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) b.box(x, 0.28, 2.34, 0.02, 0.16, 0.22, CARBON, nc);
  b.box(0, 0.21, -2.3, 1.94, 0.03, 0.26, CARBON, nc);
  b.box(0, 0.26, -2.385, 0.6, 0.06, 0.01, BLACK, nc);
  for (const s of [-1, 1]) b.rod(s * 0.12, 0.45, 2.39, 0.06, 0.04, 0x9a9ea4, { pitchDeg: 90, collide: false });
  plates(b, -2.39, 0.33, 2.4, 0.42);
  wheels(b, place, 0x26282c, 0x2a8cff, 6);
}
