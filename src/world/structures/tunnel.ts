import { MeshBasicMaterial, type Mesh } from 'three';
import type { StaticBuilder } from '../builder';
import { TUNNEL } from '../layout';
import { tunnelLevel } from '../terrain';

/*
 * The road tunnel east of downtown: a straight concrete tube under a long
 * grassy embankment, about 200 m portal to portal, wide and tall enough to
 * fly through at speed. The road (roads.ts) runs on the graded ground inside.
 *
 * Built in a frame at the tunnel's middle, heading from the west portal to the
 * east one: local −Z points east along the tube, X across it, y up from the
 * road. The ground climbs (or falls) in a straight line, so every long part
 * is sheared or pitched by the same gradient.
 */

/** Inside half-width (m): two lanes and a walkway each side. */
const W = 5.75;
/** Inside height (m) from the road to the ceiling. */
const H = 6.8;
/** Concrete thickness of walls and roof. */
const T = 0.7;
/** Embankment: height of its flat top, half-width of the top, and half-width at its foot. */
const TOP = H + T + 1.6;
const TOP_W = W + T + 2.2;
/** Bank slope (rise over run). */
const SLOPE = Math.tan((34 * Math.PI) / 180);
const FOOT_W = TOP_W + TOP / SLOPE;

const CONCRETE = 0x8d8b86;
const TILE = 0xd9d4c4;
const GRASS = 0x5f7038;
const KERB = 0xa8a49c;
const STRIPE = 0xe0b02a;
const LAMP = 0xfff1c8;
const EXIT_SIGN = 0x2fd06a;

const nc = { collide: false } as const;

/** Builds the tunnel; returns its lights (unlit, so they glow in the dark). */
export function buildTunnel(b: StaticBuilder): Mesh {
  const [ax, az] = TUNNEL.a;
  const [bx, bz] = TUNNEL.b;
  const length = Math.hypot(bx - ax, bz - az);
  const half = length / 2;
  const ya = tunnelLevel(0);
  const yb = tunnelLevel(1);
  const grade = (yb - ya) / length; // rise per metre towards −Z (east)
  const pitch = (Math.atan(grade) * 180) / Math.PI;
  const headingDeg = (Math.atan2(bx - ax, -(bz - az)) * 180) / Math.PI;
  b.setFrame((ax + bx) / 2, (ya + yb) / 2, (az + bz) / 2, headingDeg);
  /** Road height at local z (the frame origin is the road at the middle). */
  const yAt = (z: number) => -z * grade;
  const long = { pitchDeg: pitch } as const;

  // ---- The tube: walls, roof, walkways ----
  for (const s of [-1, 1]) {
    b.extrude([[s * W, 0], [s * (W + T), 0], [s * (W + T), H + T], [s * W, H + T]], -half, half, CONCRETE, grade);
    b.box(s * (W - 0.02), 1.4, 0, 0.04, 2.6, length, TILE, { ...long, collide: false }); // tiled lower wall
    b.box(s * (W - 0.03), 2.75, 0, 0.04, 0.12, length, STRIPE, { ...long, collide: false }); // painted band
    b.extrude([[s * (W - 1.1), 0], [s * W, 0], [s * W, 0.25], [s * (W - 1.1), 0.25]], -half, half, KERB, grade); // walkway
  }
  b.extrude([[-W - T, H], [W + T, H], [W + T, H + T], [-W - T, H + T]], -half, half, CONCRETE, grade);
  b.extrude([[-W + 1.1, -0.3], [W - 1.1, -0.3], [W - 1.1, 0.05], [-W + 1.1, 0.05]], -half, half, 0x3b3b3d, grade); // roadway floor

  // ---- The embankment over it: a fill above the roof, and a grassy bank down each side ----
  b.extrude([[-W - T, H + T], [W + T, H + T], [TOP_W, TOP], [-TOP_W, TOP]], -half, half, GRASS, grade);
  for (const s of [-1, 1]) {
    // Carried on below road level so the foot never shows a gap where the land dips.
    const deep = 3;
    b.extrude([[s * (W + T), -deep], [s * (FOOT_W + deep / SLOPE), -deep], [s * TOP_W, TOP], [s * (W + T), TOP]], -half, half, GRASS, grade);
  }

  // ---- Portals: a concrete headwall shaped like the embankment's end, chevrons round the opening ----
  for (const end of [-1, 1]) {
    const z = end * half;
    const y0 = yAt(z);
    const face = z + end * 0.4;
    const up = TOP + 0.8;
    const slab = (profile: [number, number][]) =>
      b.extrude(profile.map(([x, y]) => [x, y0 + y] as [number, number]), face - 0.4, face + 0.4, CONCRETE);
    slab([[-W, H], [W, H], [W, up], [-W, up]]); // over the opening
    for (const s of [-1, 1]) {
      // Each side: from the opening out to beyond the bank's foot, following the bank's slope down.
      slab([[s * W, -3], [s * (FOOT_W + 1.2 + 3 / SLOPE), -3], [s * (TOP_W + 1.2), up], [s * W, up]]);
    }
    b.box(0, y0 + up + 0.1, face, 2 * TOP_W + 2.6, 0.2, 1.0, 0x6f6d68, nc); // coping
    for (let i = 0; i < 9; i++) {
      const x = -W + 0.65 + i * 1.3;
      b.box(x, y0 + H + 0.35, face + end * 0.42, 0.65, 0.5, 0.04, i % 2 ? 0x1a1a1a : STRIPE, nc);
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        b.box(s * (W + 0.35), y0 + 0.6 + i * 1.25, face + end * 0.42, 0.5, 0.62, 0.04, i % 2 ? 0x1a1a1a : STRIPE, nc);
      }
    }
  }

  // ---- Lights: two rows of ceiling strips, green exit signs on the walls ----
  const glow = b.sibling(31);
  for (let z = -half + 4; z <= half - 4; z += 7) {
    for (const s of [-1, 1]) glow.box(s * 2.2, yAt(z) + H - 0.06, z, 0.28, 0.08, 2.2, LAMP, { ...long, collide: false });
  }
  for (let z = -half + 25; z <= half - 25; z += 50) {
    for (const s of [-1, 1]) glow.box(s * (W - 0.04), yAt(z) + 3.4, z, 0.04, 0.35, 0.9, EXIT_SIGN, nc);
  }
  const lights = glow.build();
  lights.material = new MeshBasicMaterial({ vertexColors: true });
  lights.castShadow = false;
  lights.receiveShadow = false;
  return lights;
}
