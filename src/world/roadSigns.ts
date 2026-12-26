import { BoxGeometry, type BufferGeometry, CylinderGeometry, Euler, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StaticBuilder } from './builder';
import { coloured, type PostKind } from './lampPosts';

/**
 * Road signs and the orange lights at zebra crossings. The streets register
 * them here (addSign) instead of baking them into the merged scenery, and they
 * stand among the street lamps (lampPosts.ts), so a car knocks them flat, a
 * blast throws them over and enough rounds bring them down. Shoot a crossing
 * light's globe and that alone shatters.
 *
 * In a sign's own coordinates it faces −Z.
 */
export type SignKind = 'giveWay' | 'noEntry' | 'busFlag' | 'beacon';

export interface SignSpot {
  x: number;
  y: number;
  z: number;
  headingDeg: number;
  kind: SignKind;
  light: number;
}

/** Every sign on the map, filled in while it's built. */
export const SIGN_SPOTS: SignSpot[] = [];

const turn = new Euler();

/** Stand a sign at (x, y, z) in the builder's current frame, facing its −Z. */
export function addSign(b: StaticBuilder, kind: SignKind, x = 0, y = 0, z = 0): void {
  const at = b.toWorld(x, y, z);
  turn.setFromQuaternion(b.rotation, 'YXZ');
  SIGN_SPOTS.push({ x: at.x, y: at.y, z: at.z, headingDeg: (-turn.y * 180) / Math.PI, kind, light: -1 });
}

const STEEL = 0x8d9296;
const BLACK = 0x1c1d1f;

/** The kinds. (Globes flash, day and night: see LampPosts.) */
export function signKinds(): Record<SignKind, PostKind> {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number) => coloured(new BoxGeometry(w, h, d).translate(x, y, z), hex);
  const pole = (r: number, h: number, hex: number) => coloured(new CylinderGeometry(r, r, h, 8).translate(0, h / 2, 0), hex);
  // (With three sides it's a triangle, point down.)
  const disc = (r: number, d: number, sides: number, y: number, z: number, hex: number) => {
    return coloured(new CylinderGeometry(r, r, d, sides).rotateX(Math.PI / 2).translate(0, y, z), hex);
  };
  const all = (...g: BufferGeometry[]) => mergeGeometries(g)!;
  const stripes: BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) stripes.push(box(0.1, 0.42, 0.1, 0, 0.22 + i * 0.42, 0, i % 2 ? 0xf2f2ee : BLACK));
  return {
    giveWay: {
      height: 2.75,
      radius: 0.06,
      head: [0, 2.52, -0.06],
      headR: 0.32,
      strength: 3,
      face: 'z',
      paint: 0xc4161c,
      pole: all(
        pole(0.045, 2.75, STEEL),
        disc(0.45, 0.03, 3, 2.5, -0.062, 0xc4161c),
        disc(0.29, 0.03, 3, 2.5, -0.072, 0xf4f4f0),
        disc(0.44, 0.01, 3, 2.5, -0.044, 0x7d8286), // plain back
        box(0.26, 0.05, 0.004, 0, 2.56, -0.089, 0x18191b),
        box(0.15, 0.04, 0.004, 0, 2.49, -0.089, 0x18191b),
      ),
    },
    noEntry: {
      height: 2.5,
      radius: 0.06,
      head: [0, 2.25, -0.04],
      headR: 0.3,
      strength: 3,
      face: 'z',
      paint: 0xd01a1a,
      pole: all(
        pole(0.035, 2.5, STEEL),
        disc(0.32, 0.03, 16, 2.25, -0.045, 0xe2e2e0),
        disc(0.3, 0.03, 16, 2.25, -0.06, 0xd01a1a),
        disc(0.31, 0.01, 16, 2.25, -0.027, 0x8a8e92),
        box(0.42, 0.09, 0.02, 0, 2.25, -0.07, 0xffffff),
      ),
    },
    busFlag: {
      height: 2.9,
      radius: 0.06,
      head: [0, 2.72, -0.28],
      headR: 0.22,
      strength: 3,
      face: 'x',
      paint: 0xf6bd00,
      pole: all(
        pole(0.045, 2.9, 0x8a8f95),
        box(0.05, 0.46, 0.46, 0, 2.72, -0.26, 0xf6bd00),
        box(0.055, 0.12, 0.36, 0, 2.62, -0.26, 0x202830),
      ),
    },
    beacon: {
      height: 2.68,
      radius: 0.06,
      head: [0, 2.86, 0],
      headR: 0.2,
      strength: 4,
      globe: true,
      paint: 0xff9a1c,
      pole: all(...stripes, pole(0.06, 2.6, BLACK), box(0.16, 0.12, 0.16, 0, 2.62, 0, BLACK)),
      glass: coloured(new SphereGeometry(0.19, 10, 7).translate(0, 2.86, 0), 0xff9a1c),
    },
  };
}
