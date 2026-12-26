import { pane } from '../cityLights';
import { Quaternion, Vector3, type Object3D } from 'three';
import { mulberry32, type StaticBuilder } from '../builder';
import { makeSign } from '../sign';
import { SKIN } from '../skins';
import { chimney, chooser, doorAt, gablet, GLASS, ground, GUTTER, leanTo, mainRoof, Sheets, STONE, WHITE, windowAt, boundary, type Boundary, type Joinery } from './houseKit';
import { Smoke } from '../smoke';

const PAVING = 0xa39e94;
const STEEL = 0x5b6168;

export interface HouseStyle {
  width: number;
  depth: number;
  height: number;
  wall: number;
  roof: number;
  /** Two-storey houses can have a balcony over the front door. */
  balcony?: boolean;
}

/** Looks of the outlying houses, in the order of HOUSES (layout.ts). */
export const HOUSE_STYLES: HouseStyle[] = [
  { width: 8, depth: 10, height: 5.2, wall: 0xd9c9a8, roof: 0x6e3b2e, balcony: true },
  { width: 9, depth: 8, height: 3.4, wall: 0xb9c4c9, roof: 0x3f4448 },
  { width: 7, depth: 9, height: 5.4, wall: 0xcfa98a, roof: 0x4b2f26, balcony: true },
  { width: 10, depth: 8, height: 3.6, wall: 0xe3e0d6, roof: 0x5c3a2c },
];

/**
 * Balcony over the front door of a two-storey house, in the house's frame:
 * floor top `floorY` above the ground, from the front wall out `depth` metres,
 * `width` wide and centred on the door. People stand on it in strike mode.
 */
export const BALCONY = { floorY: 3, depth: 1.6, width: 3.6 };

/** How each of the outlying houses is finished: the same kit as the terraces, but every one its own design. */
interface Finish {
  skin: number;
  brick: number;
  joinery: Joinery;
  trim: number;
  door: number;
  hips: boolean;
  timber?: boolean;
  /** A single-storey wing on the right-hand side: a garage, or a sunroom. */
  wing?: 'garage' | 'garden';
}
const FINISH: Finish[] = [
  { skin: SKIN.render, brick: 0x94553e, joinery: { kind: 'cottage', frame: 0x5e4432, head: 0xc6bda9, cill: 0xc6bda9 }, trim: 0x4f3a2c, door: 0x27512f, hips: false, timber: true },
  { skin: SKIN.render, brick: 0x80503f, joinery: { kind: 'casement', frame: WHITE, head: STONE, cill: STONE }, trim: 0xdcdcd6, door: 0x1f3a63, hips: true, wing: 'garage' },
  { skin: SKIN.brick, brick: 0xa8623f, joinery: { kind: 'sash', frame: WHITE, head: 0xcfc6b2, cill: 0xcfc6b2 }, trim: 0xdcdcd6, door: 0x7a1f22, hips: false },
  { skin: SKIN.render, brick: 0x74443a, joinery: { kind: 'modern', frame: 0x33383c, head: 0xb9b3a4, cill: 0xb9b3a4 }, trim: 0x3a3f43, door: 0xb08a2c, hips: true, wing: 'garden' },
];
const FLOWERS = [0xc8455a, 0xe0b23c, 0xb65fc0, 0xe7e2dc];
const LEAVES = [0x5b7a3c, 0x4c6e42, 0x6f8442];

/**
 * A detached house centred on the builder's frame, front door facing the
 * frame's heading (local −Z), with its path, planting and boundary. The body
 * is solid; the doors and windows are on the outside of it.
 */
export function buildHouse(b: StaticBuilder, s: HouseStyle): void {
  const { width: w, depth: d, height: h } = s;
  const which = Math.max(0, HOUSE_STYLES.indexOf(s));
  const f = FINISH[which]!;
  const rand = mulberry32(4001 + which * 17);
  const pick = chooser(rand);
  const k = new Sheets(b);
  const wall = f.skin === SKIN.brick ? f.brick : s.wall;
  const two = h > 5;
  b.skin = f.skin;
  b.box(0, h / 2, 0, w, h, d, wall);
  b.skin = SKIN.brick;
  b.box(0, 0.22, 0, w + 0.08, 0.7, d + 0.08, f.brick, { collide: false });
  b.skin = 0;

  // The ridge runs the long way: along x on the wide houses, front to back on the deep ones.
  const deep = d > w;
  const L = deep ? d : w, D = deep ? w : d;
  const rise = Math.min(3.2, D * 0.36);
  b.pushFrame(0, 0, 0, deep ? 90 : 0);
  mainRoof(k, L, D, h, rise, s.roof, wall, f.skin, f.trim, { l: f.hips, r: f.hips });
  b.popFrame();
  const stackX = deep ? 0 : w * 0.24;
  chimney(k, stackX, d * 0.24, h + rise * 0.4, h + rise + 0.95, 0.7, 0.95, 2 + (which % 2), f.brick);

  // The front: a door under a porch, or under the balcony, and windows either side.
  const front = -d / 2;
  doorAt(k, 0, front, f.door, f.joinery, 1, 0.2 + which * 0.24);
  k.block(0, 0.06, front - 0.5, 1.7, 0.18, 0.9, 0xa8a296, 'fine', 'fulr');
  if (s.balcony) {
    const { floorY, depth, width } = BALCONY;
    balcony(b, front, floorY, depth, width);
    k.block(0, floorY + 1.05, front - 0.02, 1.5, 2.1, 0.04, f.joinery.frame, 'main', 'f');
    k.block(0, floorY + 1.05, front - 0.03, 1.34, 1.94, 0.06, GLASS, 'main', 'f');
    pane(b, 0, floorY + 1.05, front - 0.062, 0, -1, 1.34, 1.94, 'home', 0.4);
    for (const x of [-0.71, 0, 0.71]) k.block(x, floorY + 1.05, front - 0.05, 0.08, 2.1, 0.1, f.joinery.frame, 'fine', 'flr');
    for (const x of [-1.55, 1.55]) k.block(x, (floorY - 0.2) / 2, front - depth + 0.2, 0.13, floorY - 0.2, 0.13, f.trim, 'small', 'fblr'); // posts under it
  } else {
    gablet(k, 0, 2.5, 1.9, 0.75, front - 1.15, front + 0.05, s.roof, s.wall, SKIN.render, f.trim, 'small');
    for (const x of [-0.85, 0.85]) k.block(x, 1.25, front - 1.05, 0.12, 2.5, 0.12, f.trim, 'small', 'fblr');
  }
  const rows = two ? [1.6, 4.35] : [1.6];
  for (const y of rows) {
    const up = y > 3;
    // The right-hand room downstairs has a bay on the brick house and the first bungalow.
    const bay = !up && (which === 1 || which === 2);
    for (const x of [-w * 0.3, w * 0.3]) {
      const ww = Math.min(1.9, w * 0.4 - 1.25 + (up ? -0.1 : 0.05));
      if (bay && x > 0) {
        const bw = ww + 0.35;
        b.skin = f.skin;
        b.box(x, 1.3, front - 0.35, bw, 2.6, 0.7, wall);
        b.skin = 0;
        windowAt(k, x, 1.55, front - 0.7, ww - 0.05, 1.35, f.joinery, rand);
        leanTo(k, x, bw + 0.26, front - 0.9, front, 2.58, 3.02, s.roof, f.trim);
      } else windowAt(k, x, y, front, ww, 1.25, f.joinery, rand);
    }
    b.pushFrame(0, 0, d / 2, 180);
    for (const x of [-w * 0.3, w * 0.3]) windowAt(k, x, y, 0, 1.45, 1.2, f.joinery, rand);
    if (!up) doorAt(k, 0, 0, 0xdadad4, f.joinery, 1, 0.5);
    b.popFrame();
    for (const side of [-1, 1]) {
      b.pushFrame((side * w) / 2, 0, 0, side * 90);
      for (const z of [-d * 0.25, d * 0.25]) if (!(f.wing && side > 0)) windowAt(k, z, y, 0, 1.25, 1.15, f.joinery, rand);
      b.popFrame();
    }
  }
  if (two) {
    // A band at first-floor level, and on the first house some timber framing above it.
    k.block(0, 2.86, front - 0.03, w + 0.1, 0.13, 0.06, f.timber ? f.trim : f.joinery.head, 'small', 'fud');
    k.block(0, 2.86, d / 2 + 0.03, w + 0.1, 0.13, 0.06, f.timber ? f.trim : f.joinery.head, 'small', 'bud');
    if (f.timber) for (const z of [front - 0.025, d / 2 + 0.025]) {
      for (let i = 0; i <= 8; i++) {
        const x = -w / 2 + 0.08 + (i * (w - 0.16)) / 8;
        if (Math.abs(Math.abs(x) - w * 0.3) > 0.85 && Math.abs(x) > 0.9) k.block(x, (2.9 + h) / 2, z, 0.14, h - 2.9, 0.05, f.trim, 'small', 'fblr');
      }
      k.block(0, h - 0.1, z, w + 0.06, 0.18, 0.05, f.trim, 'small', 'fbd');
    }
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) if ((x > 0) === (z > 0)) k.block(x * (w / 2 - 0.12), h / 2, z * (d / 2 + 0.06), 0.09, h, 0.09, GUTTER, 'fine', 'fblr');

  if (f.wing) {
    // The wing leans on the right-hand wall, in the house's own render, footings and tiles.
    const ww = 2.8, wd = f.wing === 'garage' ? 5.4 : 4.4;
    const z = f.wing === 'garage' ? front + 1 + wd / 2 : d / 2 - wd / 2 - 0.3;
    b.skin = f.skin;
    b.box(w / 2 + ww / 2, 1.2, z, ww, 2.4, wd, wall);
    b.skin = SKIN.brick;
    b.box(w / 2 + ww / 2, 0.22, z, ww + 0.08, 0.7, wd + 0.08, f.brick, { collide: false });
    b.skin = 0;
    b.pushFrame(w / 2, 0, z, 90);
    leanTo(k, 0, wd + 0.3, -ww - 0.22, 0, 2.36, 3.1, s.roof, f.trim, 'main', wall);
    b.popFrame();
    if (f.wing === 'garage') {
      const x = w / 2 + ww / 2;
      k.block(x, 1.08, z - wd / 2 - 0.02, 2.35, 2.1, 0.04, f.trim, 'main', 'f');
      k.block(x, 1.04, z - wd / 2 - 0.03, 2.2, 2.0, 0.06, 0x3d4a52, 'main', 'f');
      for (let i = 0; i < 4; i++) k.block(x, 0.4 + i * 0.5, z - wd / 2 - 0.065, 2.1, 0.03, 0.02, 0x22292e, 'fine', 'f');
      k.strip(x, 2.6, front - 4.4, z - wd / 2, 0.04, 0x8b867c);
    } else {
      b.pushFrame(w / 2 + ww, 0, z, 90);
      windowAt(k, 0, 1.35, 0, 3.4, 1.6, f.joinery, rand, 0.8);
      b.popFrame();
      b.pushFrame(w / 2 + ww / 2, 0, z - wd / 2, 0);
      windowAt(k, 0, 1.35, 0, 1.9, 1.6, f.joinery, rand, 0.8);
      b.popFrame();
    }
  }

  // A low boundary round the front garden, open at the path (and the drive).
  const gz = front - 4.1, gw = w / 2 + 0.6;
  const kind: Boundary = which === 0 ? 'hedge' : which === 1 ? 'wall' : which === 2 ? 'panels' : 'hedge';
  const gh = kind === 'wall' ? 0.7 : 0.9;
  const gc = kind === 'wall' ? f.brick : 0x7a5f42;
  boundary(k, 'x', gz, -gw, -0.75, gh, kind, gc, rand);
  boundary(k, 'x', gz, 0.75, gw, gh, kind, gc, rand);
  for (const x of [-gw, gw]) boundary(k, 'z', x, gz, front, gh, kind, gc, rand);
  for (const x of [-0.72, 0.72]) k.block(x, ground(b, x, gz) + 0.5, gz, 0.16, 1.15, 0.16, kind === 'wall' ? STONE : 0x5a4632, 'fine', 'fblru');

  // Outside: the path, beds round the walls, a hedge at the sides, a shed behind.
  k.strip(0, 1.25, front - 4.4, front - 0.9, 0.04, which % 2 ? 0x9a5f48 : 0xa8a296, which % 2 ? SKIN.brick : 0);
  for (const side of [-1, 1]) {
    const bedW = w / 2 - 1.3, x = side * (1.15 + bedW / 2);
    const z = front - (side > 0 && (which === 1 || which === 2) ? 1.05 : 0.4);
    k.strip(x, bedW, z - 0.35, z + 0.35, 0.03, 0x4a3a2b);
    for (let i = 0; i < 5; i++) {
      const px = x + ((i + 0.5) / 5 - 0.5) * bedW;
      k.shrub(px, ground(b, px, z), z, 0.24 + rand() * 0.16, 0.35 + rand() * 0.4, pick(LEAVES), rand, rand() < 0.5 ? pick(FLOWERS) : 0);
    }
  }
  for (const x of [-w / 2 + 0.6, 0.2, w / 2 - 0.7]) if (rand() < 0.7) k.shrub(x, ground(b, x, d / 2 + 0.6), d / 2 + 0.6, 0.4, 0.7 + rand() * 0.6, pick(LEAVES), rand);
  k.done();
}

/**
 * A balcony on the wall at local z = `wallZ` (sticking out towards −Z): a
 * floor slab with its top at `floorY`, corner posts and a thin top rail, so
 * people standing on it are in the open.
 */
function balcony(b: StaticBuilder, wallZ: number, floorY: number, depth: number, width: number): void {
  const z = wallZ - depth / 2;
  b.box(0, floorY - 0.1, z, width, 0.2, depth, PAVING);
  for (const x of [-width / 2 + 0.05, width / 2 - 0.05]) {
    b.box(x, floorY + 0.5, wallZ - depth + 0.05, 0.08, 1, 0.08, STEEL);
    b.box(x, floorY + 1, z, 0.06, 0.06, depth, STEEL, { collide: false });
  }
  b.box(0, floorY + 1, wallZ - depth + 0.05, width, 0.06, 0.06, STEEL);
  for (let x = -width / 2 + 0.4; x < width / 2 - 0.2; x += 0.4) b.box(x, floorY + 0.5, wallZ - depth + 0.05, 0.03, 1, 0.03, STEEL, { collide: false });
}

/**
 * A small single-storey off-licence (9 × 7 m) with a flat roof, a glowing
 * fascia sign, a glass shopfront with bottles on the shelves inside and a
 * strip of pavement out front. The shopfront faces the frame's heading.
 * Returns the sign meshes and a smoke wisp for whoever smokes out front.
 */
/** Off-licence footprint depth (m), front to back. */
const OFF_LICENCE_DEPTH = 7;

export function buildOffLicence(b: StaticBuilder): { decor: Object3D[]; update: (dt: number, eye?: Vector3) => void } {
  const w = 9;
  const d = OFF_LICENCE_DEPTH;
  const h = 3.8;
  b.box(0, h / 2, 0, w, h, d, 0x7d8a8f, { jitter: 0.05 });
  b.box(0, h + 0.3, 0, w + 0.2, 0.6, d + 0.2, 0x4b5257); // parapet
  // Shopfront: dark frame, two big windows either side of a glass door.
  b.box(0, 1.5, -d / 2 - 0.04, w - 0.6, 2.9, 0.08, 0x1d2226, { collide: false });
  for (const x of [-2.6, 2.6]) b.box(x, 1.6, -d / 2 - 0.08, 3, 2, 0.04, 0x3a5566, { collide: false });
  b.box(0, 1.1, -d / 2 - 0.08, 1.1, 2.1, 0.04, 0x2c4250, { collide: false });
  // Bottles on two shelves in each window, and a security shutter box above.
  const bottleColours = [0x2f6b3a, 0x7a2a1e, 0xd8b04a, 0x3b5f8a, 0xe2e2e2];
  let n = 0;
  for (const side of [-1, 1]) {
    for (const y of [1.05, 1.75]) {
      for (let x = 1.4; x <= 3.85; x += 0.35) {
        b.box(side * x, y, -d / 2 - 0.1, 0.12, 0.32, 0.02, bottleColours[n++ % bottleColours.length]!, { collide: false });
      }
    }
  }
  b.box(0, 3.2, -d / 2 - 0.2, w - 0.6, 0.35, 0.35, 0x8d9396, { collide: false });
  // Pavement and a step.
  b.box(0, 0.06, -d / 2 - 2, w + 4, 0.12, 4, 0xa39e94, { collide: false });
  buildShopRubbish(b, w);

  const sign = makeSign('OFF LICENCE', 7.6, 0.9, '#101820', '#4dd8ff', true);
  sign.position.copy(b.toWorld(0, 3.65, -d / 2 - 0.39));
  sign.quaternion.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI));
  b.box(0, 3.65, -d / 2 - 0.3, 7.9, 1.1, 0.12, 0x101820);

  const smoke = new Smoke(b.toWorld(OFF_LICENCE_SPOT.x - 0.35, 1.55, OFF_LICENCE_SPOT.z - 0.15));
  return { decor: [sign, smoke.group], update: (dt, eye) => smoke.update(dt, eye) };
}

/**
 * Bins along the off-licence's east wall (two big commercial wheelie bins,
 * two household ones, bin bags and flattened boxes) and litter blown along
 * the kerb on that side of the shopfront: cans, bottles, crisp packets, cups
 * and fag ends. Shop frame: front at −Z, east wall at x = w / 2.
 */
function buildShopRubbish(b: StaticBuilder, w: number): void {
  const wallX = w / 2;
  // Commercial bins (lids slightly bigger than the body), on little wheels.
  for (const [z, body, lid] of [[-1.7, 0x2f4a3a, 0x24382c], [-0.2, 0x3a3f45, 0x2b2f34]] as const) {
    b.box(wallX + 0.7, 0.7, z, 1.0, 1.2, 1.3, body, { jitter: 0.05 });
    b.box(wallX + 0.7, 1.34, z, 1.08, 0.08, 1.38, lid);
    for (const dz of [-0.5, 0.5]) for (const dx of [-0.38, 0.38]) b.box(wallX + 0.7 + dx, 0.05, z + dz, 0.08, 0.1, 0.1, 0x111111, { collide: false });
  }
  // Household wheelie bins, one with its lid propped open on a bag.
  b.box(wallX + 0.5, 0.52, 1.2, 0.6, 1.04, 0.72, 0x2e6b3a, { yawDeg: 8 });
  b.box(wallX + 0.5, 1.07, 1.2, 0.62, 0.06, 0.75, 0x245a30, { yawDeg: 8 });
  b.box(wallX + 0.5, 0.52, 2.05, 0.6, 1.04, 0.72, 0x2b2b2f, { yawDeg: -5 });
  b.box(wallX + 0.5, 1.2, 1.78, 0.62, 0.06, 0.75, 0x202024, { yawDeg: -5, pitchDeg: 55, collide: false });
  b.box(wallX + 0.5, 1.12, 2.05, 0.42, 0.2, 0.5, 0x151515, { collide: false });
  // Bin bags slumped beside them, and flattened boxes leaning on the wall.
  b.box(wallX + 1.6, 0.22, -2.75, 0.6, 0.44, 0.55, 0x151515, { yawDeg: 25, rollDeg: 6, jitter: 0.1 });
  b.box(wallX + 1.15, 0.17, -2.95, 0.45, 0.34, 0.45, 0x1c1c1c, { yawDeg: -15, collide: false });
  b.box(wallX + 1.9, 0.14, -2.25, 0.4, 0.28, 0.42, 0x3c6ea8, { yawDeg: 40, collide: false });
  b.box(wallX + 0.1, 0.5, 2.95, 0.04, 0.95, 0.75, 0xb08a5a, { rollDeg: -14, collide: false });
  b.box(wallX + 0.12, 0.42, 3.4, 0.04, 0.8, 0.6, 0xa37f52, { rollDeg: -18, yawDeg: 6, collide: false });

  // Litter: scattered along the kerb east of the door and round the bins. Seeded, so it's the same every run.
  const rand = mulberry32(731);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!;
  const PAVEMENT_TOP = 0.12;
  const kinds = [
    { size: [0.066, 0.066, 0.12], colours: [0xc22a2a, 0x2a62c2, 0xd8d8d8, 0x2f8a3a, 0xe0b030] }, // crushed cans, lying down
    { size: [0.075, 0.075, 0.28], colours: [0x2f5d2a, 0x6a3a14, 0xb8c8c0] }, // bottles
    { size: [0.16, 0.012, 0.22], colours: [0xe03a8a, 0x3a9ae0, 0xf0c020, 0x29a34a, 0xd04020] }, // crisp packets and wrappers
    { size: [0.08, 0.1, 0.08], colours: [0xf0f0ea, 0xc9a07a] }, // cups
    { size: [0.2, 0.004, 0.28], colours: [0xe8e4d8, 0xd8cfa8] }, // paper and receipts
    { size: [0.012, 0.012, 0.03], colours: [0xe8d9b0, 0xd9c08a] }, // fag ends
  ] as const;
  const front = -OFF_LICENCE_DEPTH / 2; // shopfront wall: the pavement runs from here to the kerb
  const d0 = OFF_LICENCE_DEPTH / 2 + 4; // the kerb: front edge of the pavement
  const scatter = (count: number, x0: number, x1: number, z0: number, z1: number) => {
    for (let i = 0; i < count; i++) {
      const k = pick(kinds);
      const x = x0 + rand() * (x1 - x0);
      const z = z0 + rand() * (z1 - z0);
      // On the pavement (x within its width, z behind the kerb) or on the grass beyond it.
      const onPavement = Math.abs(x) < w / 2 + 2 && z > -d0 && z < front;
      const y = (onPavement ? PAVEMENT_TOP : 0) + k.size[1] / 2;
      b.box(x, y, z, k.size[0], k.size[1], k.size[2], pick(k.colours), { yawDeg: rand() * 360, collide: false });
    }
  };
  scatter(26, 0.9, w / 2 + 2, -d0 - 0.4, -d0 + 0.9); // along the kerb, east of the door
  scatter(14, 0.9, w / 2 + 2.5, -d0 - 2.2, -d0 - 0.4); // blown onto the grass verge
  scatter(18, wallX + 0.2, wallX + 2.4, -3.4, 3.6); // round the bins
}

/** Where the special target stands outside the off-licence (shop frame): on the pavement left of the door. */
export const OFF_LICENCE_SPOT = { x: -2.2, z: -5.2 };
