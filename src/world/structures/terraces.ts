import type { StaticBuilder } from '../builder';
import type { TerraceStyle } from '../layout';
import { addBin } from '../bins';
import { pane } from '../cityLights';

/*
 * A row of attached two-storey council houses: one long brick block under a
 * single pitched roof with chimney stacks along the ridge. Each house has a
 * front door under a little concrete porch canopy, a wide window downstairs,
 * two up, white plastic frames and net curtains; some have pebble-dashed
 * upstairs, a satellite dish or a boarded window. Small front gardens behind a
 * low brick wall with a gap for the path, wheelie bins, and fenced back
 * gardens with a washing line.
 *
 * Built in the builder's current frame: the fronts face local −Z, the row runs
 * along X, centred on the origin, ground at y = 0.
 */

/** One house's frontage (m). */
export const TERRACE_HOUSE_WIDTH = 5.2;
/** Front to back (m). */
export const TERRACE_DEPTH = 8;
const H = 5.6;
const ROOF_H = 2.3;
const FRONT_GARDEN = 3;
const BACK_GARDEN = 6;

const BRICKS = [0x8c4f3a, 0x7e4634, 0x96573f, 0x85503c];
const RENDER = [0xbab3a3, 0xc9c1ae, 0xa9a596];
const PASTEL = [0xe6dcc0, 0xd8e0d0, 0xe8d0c0, 0xd0d8e4, 0xeee8d8, 0xd8c8a8];
const DOORS = [0xe8e8e2, 0x8a1e1e, 0x1f3f7a, 0x2a5a32, 0x1a1a1a, 0xe8e8e2, 0x5a2a4a];
const BIN_LIDS = [0x1a1a1a, 0x2e6b3a, 0x2a4f8c, 0x6a4a2a];
const UPVC = 0xeeeeea;
const GLASS = 0x2a3a44;
const NETS = 0xd8d8d0;
const ROOF = 0x4d4a4a;
const RIDGE = 0x3d3a3a;
const CONCRETE = 0x9e9a90;
const PAVING = 0xa39e94;
const GRASS = 0x5f7a3a;
const FENCE = 0x6a5236;
const nc = { collide: false } as const;

/** A little deterministic random stream, so every player sees the same street. */
function stream(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A window in a front or back wall (z = wall face, `out` = which way is outside). */
function window(b: StaticBuilder, x: number, y: number, z: number, w: number, h: number, out: number, boarded = false): void {
  const zf = z + out * 0.04;
  if (boarded) {
    b.box(x, y, zf, w, h, 0.05, 0x9a8a68, nc);
    for (const dy of [-h / 3, 0, h / 3]) b.box(x, y + dy, zf + out * 0.03, w + 0.1, 0.04, 0.02, 0x7a6a48, nc);
    return;
  }
  b.box(x, y, zf, w + 0.12, h + 0.12, 0.05, UPVC, nc); // frame
  b.box(x, y, zf + out * 0.02, w - 0.08, h - 0.08, 0.04, GLASS, nc);
  pane(b, x, y, zf + out * 0.05, 0, out, w - 0.08, h - 0.08, 'home', out < 0 ? 0.4 : 0.3);
  b.box(x, y, zf + out * 0.03, 0.06, h - 0.08, 0.03, UPVC, nc); // mullion
  b.box(x, y + h * 0.18, zf + out * 0.03, w - 0.08, 0.05, 0.03, UPVC, nc); // transom
  b.box(x, y - h * 0.15, zf + out * 0.005, w - 0.2, h * 0.55, 0.02, NETS, nc); // net curtains behind
  b.box(x, y - h / 2 - 0.08, zf + out * 0.06, w + 0.25, 0.07, 0.16, CONCRETE, nc); // sill
}

/** A row of `n` attached houses. `seed` varies doors, finishes, bins and gardens. */
export function buildTerrace(b: StaticBuilder, n: number, seed: number, style: TerraceStyle = 'plain'): void {
  const rand = stream(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
  const W = TERRACE_HOUSE_WIDTH;
  const D = TERRACE_DEPTH;
  const L = n * W;
  const front = -D / 2;
  const back = D / 2;

  // The block, roof and gable ends.
  const brick = pick(BRICKS);
  b.box(0, H / 2, 0, L, H, D, brick, { jitter: 0.04 });
  b.box(0, 0.2, 0, L + 0.04, 0.4, D + 0.04, 0x5a3a30, nc); // engineering-brick plinth
  b.pushFrame(0, 0, 0, 90);
  b.prism(0, H, 0, D + 0.6, L, ROOF_H, ROOF);
  for (const z of [-L / 2 - 0.12, L / 2]) b.extrude([[-D / 2 - 0.3, H], [D / 2 + 0.3, H], [0, H + ROOF_H]], z, z + 0.12, brick);
  b.popFrame();
  b.box(0, H + ROOF_H + 0.04, 0, L, 0.14, 0.3, RIDGE, nc); // ridge tiles
  for (const z of [front - 0.25, back + 0.25]) {
    b.box(0, H - 0.05, z, L + 0.1, 0.14, 0.16, 0x2a2a2a, nc); // gutters
    b.box(0, H - 0.2, z + Math.sign(z) * -0.18, L, 0.2, 0.03, UPVC, nc); // fascia boards
  }

  for (let i = 0; i < n; i++) {
    const cx = (i - (n - 1) / 2) * W;
    const flip = i % 2 === 0 ? 1 : -1; // neighbours mirror: doors meet at the party wall
    const doorX = cx + flip * (W / 2 - 0.9);
    const winX = cx - flip * 0.7;
    const door = pick(DOORS);

    // Rendered rows: the whole front and back in one pale colour per house.
    if (style === 'render') {
      const tint = pick(PASTEL);
      for (const z of [front - 0.02, back + 0.02]) b.box(cx, H / 2 + 0.2, z, W - 0.02, H - 0.4, 0.04, tint, { collide: false, jitter: 0.04 });
    } else if (rand() < 0.4) {
    // Upstairs finish: brick, or pebble-dash render.
      const render = pick(RENDER);
      for (const z of [front - 0.02, back + 0.02]) b.box(cx, 4.15, z, W - 0.02, 2.9, 0.04, render, { collide: false, jitter: 0.06 });
    }
    // Party wall line on the front.
    if (i > 0) b.box(cx - W / 2, H / 2, front - 0.03, 0.04, H, 0.02, 0x5e3527, nc);

    // Front door, frame, letterbox, number plate, step and porch canopy.
    b.box(doorX, 1.08, front - 0.04, 1.05, 2.16, 0.06, UPVC, nc);
    b.box(doorX, 1.05, front - 0.07, 0.9, 2.02, 0.04, door, nc);
    b.box(doorX, 1.7, front - 0.09, 0.5, 0.35, 0.02, door === UPVC ? 0x8aa0aa : GLASS, nc); // glazed panel
    b.box(doorX, 0.95, front - 0.09, 0.28, 0.05, 0.02, 0xc0a040, nc); // letterbox
    b.box(doorX + 0.62, 1.7, front - 0.03, 0.18, 0.12, 0.02, 0xe8e8e0, nc); // number plate (blank)
    b.box(doorX, 0.08, front - 0.35, 1.3, 0.16, 0.6, CONCRETE, nc);
    b.box(doorX, 2.5, front - 0.45, 1.6, 0.1, 0.9, CONCRETE, nc); // canopy
    for (const s of [-1, 1]) b.box(doorX + s * 0.7, 2.38, front - 0.2, 0.06, 0.18, 0.35, CONCRETE, nc); // brackets
    b.box(doorX + flip * 0.75, 2.0, front - 0.05, 0.1, 0.12, 0.08, 0x1a1a1a, nc); // outside light

    // Windows: wide one downstairs, two upstairs; the back gets the same, and a back door.
    const boarded = rand() < 0.12;
    if (style === 'bay') {
      // A square bay window downstairs with a little tiled roof over it.
      b.box(winX, 1.3, front - 0.4, 2.5, 2.6, 0.8, brick, { jitter: 0.03 });
      b.box(winX, 2.7, front - 0.45, 2.7, 0.18, 0.95, ROOF, nc);
      window(b, winX, 1.5, front - 0.8, 2.0, 1.3, -1, boarded);
      for (const s of [-1, 1]) b.box(winX + s * 1.26, 1.5, front - 0.4, 0.04, 1.2, 0.5, GLASS, nc);
    } else window(b, winX, 1.45, front, 2.0, 1.3, -1, boarded);
    window(b, winX, 4.2, front, 1.5, 1.15, -1);
    window(b, doorX, 4.2, front, 0.8, 1.0, -1); // bathroom window over the door
    window(b, winX, 1.45, back, 1.6, 1.2, 1);
    window(b, winX, 4.2, back, 1.5, 1.15, 1);
    b.box(doorX, 1.05, back + 0.05, 0.9, 2.05, 0.05, rand() < 0.5 ? UPVC : 0x6a4a2a, nc); // back door

    // Satellite dish or a TV aerial; a downpipe on the party wall.
    if (rand() < 0.45) {
      const dx = winX + flip * 1.05;
      b.box(dx, 4.9, front - 0.1, 0.06, 0.06, 0.2, 0x3a3a3a, nc);
      b.rod(dx, 4.9, front - 0.25, 0.32, 0.05, 0xd8d8d4, { pitchDeg: 70, collide: false });
      b.box(dx, 4.9, front - 0.55, 0.04, 0.04, 0.45, 0x3a3a3a, { pitchDeg: -20, collide: false });
    } else {
      b.box(cx, H + ROOF_H + 0.7, 0.4, 0.04, 1.4, 0.04, 0x3a3a3a, nc);
      b.box(cx, H + ROOF_H + 1.3, 0.4, 0.04, 0.04, 1.0, 0x3a3a3a, nc);
      for (let k = 0; k < 5; k++) b.box(cx, H + ROOF_H + 1.3, 0.05 + k * 0.18, 0.6 - k * 0.07, 0.02, 0.02, 0x3a3a3a, nc);
    }
    b.box(cx + (i % 2 === 0 ? W / 2 - 0.12 : -W / 2 + 0.12), H / 2, front - 0.1, 0.1, H, 0.1, 0x2a2a2a, nc);

    // Chimney stack on the ridge at every other party wall (and the ends), with pots.
    if (i % 2 === 0) {
      const sx = cx - W / 2 + (i === 0 ? 0.6 : 0);
      b.box(sx, H + ROOF_H + 0.5, 0, 0.7, 1.6, 1.0, brick, { jitter: 0.05 });
      b.box(sx, H + ROOF_H + 1.33, 0, 0.8, 0.08, 1.1, CONCRETE, nc);
      for (const dz of [-0.25, 0.25]) b.rod(sx, H + ROOF_H + 1.55, dz, 0.1, 0.4, 0x9a5a3a, nc);
    }
    if (i === n - 1) {
      const sx = cx + W / 2 - 0.6;
      b.box(sx, H + ROOF_H + 0.5, 0, 0.7, 1.6, 1.0, brick, { jitter: 0.05 });
      b.box(sx, H + ROOF_H + 1.33, 0, 0.8, 0.08, 1.1, CONCRETE, nc);
      for (const dz of [-0.25, 0.25]) b.rod(sx, H + ROOF_H + 1.55, dz, 0.1, 0.4, 0x9a5a3a, nc);
    }

    // Front garden: grass, a path to the door, a low wall (or a hedge) with a gap, and bins.
    const gz = front - FRONT_GARDEN / 2;
    const gFront = front - FRONT_GARDEN;
    b.box(cx, 0.02, gz, W - 0.1, 0.04, FRONT_GARDEN, GRASS, nc);
    b.box(doorX, 0.05, gz - 0.2, 1.0, 0.06, FRONT_GARDEN - 0.4, PAVING, nc);
    const hedge = rand() < 0.3;
    const gapL = doorX - 0.6 - (cx - W / 2);
    const gapR = cx + W / 2 - (doorX + 0.6);
    for (const [x0, len] of [[cx - W / 2, gapL], [doorX + 0.6, gapR]] as const) {
      if (len < 0.1) continue;
      if (hedge) b.box(x0 + len / 2, 0.5, gFront + 0.25, len, 1.0, 0.5, 0x3d5a2a, { jitter: 0.15 });
      else {
        b.box(x0 + len / 2, 0.35, gFront + 0.12, len, 0.7, 0.24, brick, { jitter: 0.05 });
        b.box(x0 + len / 2, 0.73, gFront + 0.12, len + 0.04, 0.06, 0.3, CONCRETE, nc); // coping
      }
    }
    // Gate posts, and a little fence between gardens.
    for (const s of [-1, 1]) b.box(doorX + s * 0.6, 0.45, gFront + 0.12, 0.25, 0.9, 0.25, brick, nc);
    if (i > 0) b.box(cx - W / 2, 0.45, gz, 0.05, 0.9, FRONT_GARDEN - 0.3, FENCE, { jitter: 0.1 });
    // Wheelie bins by the window.
    const bins = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < bins; k++) {
      const bx = winX - flip * 0.4 + flip * k * 0.68 - flip * 0.4;
      const bz = front - 0.55;
      addBin(b, bx, 0, bz, 'wheelie', 0x2b2b2f, pick(BIN_LIDS), (rand() - 0.5) * 12);
    }
    // Odds and ends: a kid's bike against the wall, a plastic chair, a dumped mattress.
    const junk = rand();
    if (junk < 0.25) {
      const jx = cx - flip * 1.9;
      for (const dx of [-0.38, 0.38]) b.rod(jx + dx, 0.28, front - 0.3, 0.26, 0.04, 0x1a1a1a, { pitchDeg: 90, collide: false });
      b.box(jx, 0.5, front - 0.3, 0.75, 0.05, 0.04, pick([0xd83030, 0x2a7ad8, 0xe8c040]), { collide: false, rollDeg: 8 });
    } else if (junk < 0.4) {
      b.box(cx - flip * 1.6, 0.25, front - 1.6, 0.45, 0.04, 0.45, 0xe8e8e2, nc);
      b.box(cx - flip * 1.6, 0.6, front - 1.4, 0.45, 0.5, 0.04, 0xe8e8e2, { collide: false, pitchDeg: -10 });
      for (const s of [-1, 1]) for (const t of [-1, 1]) b.box(cx - flip * 1.6 + s * 0.2, 0.12, front - 1.6 + t * 0.2, 0.03, 0.24, 0.03, 0xe8e8e2, nc);
    } else if (junk < 0.5) {
      b.box(cx - flip * 1.4, 0.95, front - 0.25, 1.4, 1.9, 0.22, 0xd8d0b8, { collide: false, rollDeg: 4, pitchDeg: -12 });
    }

    // Back garden: fences either side and at the end, a washing line.
    const bz = back + BACK_GARDEN / 2;
    b.box(cx, 0.02, bz, W - 0.1, 0.04, BACK_GARDEN, GRASS, nc);
    b.box(cx - W / 2, 0.9, bz, 0.05, 1.8, BACK_GARDEN, FENCE, { jitter: 0.08 });
    b.box(cx, 0.9, back + BACK_GARDEN, W, 1.8, 0.05, FENCE, { jitter: 0.08 });
    for (let k = 0; k < 4; k++) b.box(cx - W / 2 + 0.6 + k * 1.3, 0.95, back + BACK_GARDEN - 0.05, 0.1, 1.9, 0.08, 0x4a3a26, nc); // posts
    if (rand() < 0.6) {
      b.box(cx, 1.9, bz + 1, 0.06, 1.8, 0.06, 0x8a8a8a, { collide: false, rollDeg: 0 });
      b.box(cx, 2.75, bz + 1, 2.6, 0.02, 0.02, 0xd8d8d8, { collide: false, yawDeg: 35 });
      for (let k = 0; k < 4; k++) b.box(cx - 0.9 + k * 0.6, 2.45, bz + 1 + (-0.9 + k * 0.6) * 0.7, 0.45, 0.55, 0.02, pick([0xe8e8e2, 0x2a4f8c, 0xc23a3a, 0xe0c060, 0x3a3a3a]), { collide: false, yawDeg: 35 });
    }
  }
  // The fence at the last house's far side.
  b.box(L / 2, 0.9, back + BACK_GARDEN / 2, 0.05, 1.8, BACK_GARDEN, FENCE, { jitter: 0.08 });
  b.box(L / 2, 0.45, front - FRONT_GARDEN / 2, 0.05, 0.9, FRONT_GARDEN - 0.3, FENCE, { jitter: 0.1 });
}
