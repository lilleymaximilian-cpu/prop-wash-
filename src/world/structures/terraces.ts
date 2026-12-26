import type { StaticBuilder } from '../builder';
import type { TerraceStyle } from '../layout';
import { addBin } from '../bins';
import { distanceToRoad } from '../roads';
import { SKIN } from '../skins';
import {
  ALL, boardedAt, boundary, chimney, chooser, doorAt, gablet, GLASS, ground, GUTTER, leanTo, mainRoof, Sheets, shed, STONE, WHITE, windowAt,
  type Boundary, type Joinery, type WindowKind,
} from './houseKit';

/*
 * A row of attached two-storey council houses. Each row is designed as one
 * thing: one brick, one roof with its ends gabled or hipped, one pattern of
 * windows, doors and trim, and one idea (Victorian gabled bays, a 1930s render
 * row with tiled porches, a plain post-war block...). Within it every house has
 * been lived in differently: its door, paint, porch, curtains, loft conversion,
 * kitchen extension, shed and garden are its own.
 *
 * Built in the builder's current frame: the fronts face local −Z, the row runs
 * along X, centred on the origin, floor at y = 0. Paths, walls, fences and
 * drives follow the real ground, and the front wall keeps off the pavement.
 */

/** One house's frontage (m). */
export const TERRACE_HOUSE_WIDTH = 5.2;
/** Front to back (m). */
export const TERRACE_DEPTH = 8;
const FRONT_GARDEN = 3;
const BACK_GARDEN = 6;

const BRICKS = [0x94553e, 0x80503f, 0xa8623f, 0xa9875a, 0x74443a, 0x9a6a4c];
const TILES = [0x59504c, 0x74463a, 0x4b5058, 0x6a4a3c, 0x54524f];
const RENDERS = [
  [0xddd3ba, 0xe4dccb, 0xd6c8a6],
  [0xcfd2cc, 0xdcdcd4, 0xbfc7c4],
  [0xe2ddd2, 0xd9c6b2, 0xe6e0d6],
  [0xd4cdbb, 0xc8c4b4, 0xdfd8c4],
];
const DOORS = [0x7a1f22, 0x1f3a63, 0x27512f, 0x1c1e20, 0xdadad4, 0x57304a, 0x2f5f66, 0x8a5a2c, 0xb08a2c, 0x5d6a4a];
const FENCES = [0x7a5f42, 0x6b4f36, 0x5c5248, 0x8a6c48];
const FLOWERS = [0xc8455a, 0xe0b23c, 0xb65fc0, 0xe7e2dc, 0xd8703a];
const LEAVES = [0x5b7a3c, 0x4c6e42, 0x6f8442, 0x45653b];
const BIN_LIDS = [0x1a1a1a, 0x2e6b3a, 0x2a4f8c, 0x6a4a2a];
const PAVING = 0xa8a296;
const nc = { collide: false } as const;

/** Rows with room at one end for a garage and a drive down to the road (by seed; −1 is the left end). */
const GARAGE: Record<number, -1 | 1> = { 77: -1, 206: 1, 207: -1, 211: 1, 212: -1, 213: 1, 217: -1, 219: 1, 221: 1, 222: 1, 225: 1, 227: 1 };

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

interface Row {
  brick: number;
  tile: number;
  /** The walls: brick all over, rendered all over, or brick below and render above. */
  wall: 'brick' | 'render' | 'half';
  render: readonly number[];
  joinery: Joinery;
  trim: number;
  h: number;
  rise: number;
  hips: boolean;
  bay: 'none' | 'low' | 'tall';
  porch: 'slab' | 'gable' | 'lean' | 'shared';
  /** End houses brought forward under a gable, to finish the row. */
  bookends: boolean;
}

function design(style: TerraceStyle, seed: number, n: number, rand: () => number): Row {
  const pick = chooser(rand);
  const k = seed % 6;
  const wood = rand() < 0.2;
  const kind: WindowKind = style === 'bay' ? (k % 2 ? 'sash' : 'casement') : pick(['casement', 'casement', 'cottage', 'modern'] as const);
  const wall = style === 'render' ? (k % 3 === 0 ? 'half' : 'render') : style === 'plain' && k % 3 === 1 ? 'half' : 'brick';
  const pale = pick([STONE, 0xc6bda9, 0xa39c8e]);
  return {
    brick: BRICKS[k]!,
    tile: TILES[seed % TILES.length]!,
    wall,
    render: RENDERS[seed % RENDERS.length]!,
    joinery: { kind, frame: kind === 'modern' ? 0x33383c : wood ? 0x6a4a34 : WHITE, head: style === 'bay' ? pale : wall === 'brick' ? 0x6f3a2c : pale, cill: pale },
    trim: wood ? 0x4f3a2c : kind === 'modern' ? 0x3a3f43 : 0xdcdcd6,
    h: 5.5 + (k % 3) * 0.12,
    rise: style === 'bay' ? 2.9 : 2.3 + (k % 4) * 0.2,
    hips: style !== 'bay' && (seed % 5 === 0 || seed % 7 === 2),
    bay: style !== 'bay' ? 'none' : k % 2 ? 'tall' : 'low',
    porch: style === 'bay' ? (k % 2 ? 'slab' : 'shared') : style === 'render' ? pick(['gable', 'lean'] as const) : pick(['slab', 'gable', 'lean', 'slab'] as const),
    bookends: style !== 'bay' && n >= 3 && (seed % 4 === 1 || seed % 9 === 3),
  };
}

/** A row of `n` attached houses. `seed` designs the row and then varies every house along it. */
export function buildTerrace(b: StaticBuilder, n: number, seed: number, style: TerraceStyle = 'plain'): void {
  const rand = stream(seed);
  const pick = chooser(rand);
  const W = TERRACE_HOUSE_WIDTH;
  const D = TERRACE_DEPTH;
  const L = n * W;
  const front = -D / 2;
  const back = D / 2;
  const r = design(style, seed, n, stream(seed * 7 + 3));
  const { h: H, joinery: j } = r;
  const top = H + r.rise;
  const s = new Sheets(b);
  const bodyRender = r.wall === 'render';
  const bodyColour = bodyRender ? r.render[0]! : r.brick;
  const bodySkin = bodyRender ? SKIN.render : SKIN.brick;

  // The block, its footings, and the one roof over all of it.
  b.skin = bodySkin;
  b.box(0, H / 2, 0, L, H, D, bodyColour);
  b.skin = SKIN.brick;
  b.box(0, 0.14, 0, L + 0.07, 0.5, D + 0.07, 0x5d3f36, nc);
  b.skin = 0;
  const gable = r.wall === 'brick' ? r.brick : r.render[0]!;
  const gableSkin = r.wall === 'brick' ? SKIN.brick : SKIN.render;
  mainRoof(s, L, D, H, r.rise, r.tile, gable, gableSkin, r.trim, { l: r.hips, r: r.hips });

  // Where the front wall can stand: at the end of the garden, or short of the pavement if that comes first.
  const middle = b.toWorld(0, 0, front - FRONT_GARDEN);
  const spare = distanceToRoad(middle.x, middle.z);
  const garden = FRONT_GARDEN + Math.min(0, spare - 0.12);
  const gFront = front - garden;
  // ...and how far the paths carry on beyond it to meet the pavement.
  const reach = Math.max(0, Math.min(3, spare));

  // Banding right along the row: a course at first-floor level, and render over it on the half-and-half rows.
  if (r.wall === 'half') {
    for (const [z, f] of [[front - 0.03, 'fdlr'], [back + 0.03, 'bdlr']] as const) s.block(0, (2.75 + H) / 2, z, L + 0.06, H - 2.75, 0.06, r.render[0]!, 'main', f, SKIN.render);
    for (const k of [-1, 1]) s.block((k * L) / 2 + k * 0.03, (2.75 + H) / 2, 0, 0.06, H - 2.75, D, r.render[0]!, 'main', 'lrd', SKIN.render);
  }
  if (r.wall !== 'render') for (const k of [-1, 1]) s.block(0, 2.72, k * (D / 2 + 0.035), L + 0.1, 0.13, 0.07, r.wall === 'half' ? j.cill : j.head, 'fine', k < 0 ? 'fud' : 'bud');
  // Corner stones or quoins at the ends.
  if (r.wall === 'render' && seed % 2) for (const k of [-1, 1]) for (let q = 0; q < 9; q++) s.block(k * (L / 2 - (q % 2 ? 0.14 : 0.2)), 0.65 + q * 0.54, front - 0.02, q % 2 ? 0.28 : 0.4, 0.5, 0.05, STONE, 'fine', 'flrud');

  const upper = r.wall === 'half' ? 0.06 : 0;
  for (let i = 0; i < n; i++) {
    const cx = (i - (n - 1) / 2) * W;
    const flip = i % 2 === 0 ? 1 : -1; // neighbours mirror: doors meet at the party wall
    const end = i === 0 ? -1 : i === n - 1 ? 1 : 0;
    const doorX = cx + flip * (W / 2 - 0.9);
    const winX = cx - flip * 0.7;
    const door = pick(DOORS);
    const newer = rand() < 0.22; // had its windows changed since
    const jj: Joinery = newer ? { ...j, kind: j.kind === 'modern' ? 'casement' : 'modern', frame: j.frame === WHITE ? 0x3a4044 : WHITE } : j;
    const shabby = rand() < 0.14;

    // The wall it shows the street: some painted, some re-rendered, in the row's own range.
    let f0 = front, b0 = back;
    const tint = pick(r.render);
    if (r.wall === 'render' ? tint !== bodyColour : r.wall === 'brick' && rand() < 0.2) {
      const skin = r.wall === 'render' ? SKIN.render : SKIN.brick; // (painted brick still shows its courses)
      s.block(cx, (0.4 + H) / 2, front - 0.02, W - 0.03, H - 0.4, 0.04, tint, 'main', 'flr', skin);
      s.block(cx, (0.4 + H) / 2, back + 0.02, W - 0.03, H - 0.4, 0.04, tint, 'main', 'blr', skin);
      f0 -= 0.04;
      b0 += 0.04;
    }
    const f1 = f0 - upper; // the wall upstairs
    const b1 = b0 + upper;

    // The bookends: the end houses' fronts come up into a gable.
    const book = r.bookends && end !== 0;
    if (book) {
      const gx = cx - flip * 0.35;
      gablet(s, gx, H - 0.12, 3.5, 1.7, f1 - 0.03, 0.1, r.tile, r.wall === 'brick' ? r.brick : r.render[0]!, r.wall === 'brick' ? SKIN.brick : SKIN.render, r.trim);
      s.block(gx, H + 0.55, f1 - 0.05, 0.5, 0.5, 0.05, j.frame, 'fine', 'flrud');
      s.block(gx, H + 0.55, f1 - 0.08, 0.36, 0.36, 0.02, GLASS, 'fine', 'f');
    }

    // Front windows, with whatever bay the row has.
    const boarded = shabby && rand() < 0.45;
    const low = (x: number, z: number, w: number, h: number, y = 1.45) => (boarded ? boardedAt(s, x, y, z, w, h) : windowAt(s, x, y, z, w, h, jj, rand));
    if (r.bay === 'none') {
      low(winX, f0, 2.05, 1.3);
      windowAt(s, winX, 4.15, f1, 1.75, 1.2, jj, rand);
    } else {
      const out = 0.75;
      const bw = 2.5;
      const bh = r.bay === 'tall' ? H - 0.12 : 2.62;
      b.skin = bodySkin;
      b.box(winX, bh / 2, front - out / 2, bw, bh, out, r.brick === bodyColour ? r.brick : bodyColour);
      b.skin = SKIN.brick;
      b.box(winX, 0.14, front - out / 2, bw + 0.07, 0.5, out + 0.07, 0x5d3f36, nc);
      b.skin = 0;
      low(winX, front - out, 1.95, 1.4, 1.5);
      for (const k of [-1, 1]) {
        b.pushFrame(winX + (k * bw) / 2, 0, front - out / 2, k * 90);
        windowAt(s, 0, 1.5, 0, 0.5, 1.4, { ...jj, kind: 'sash' }, rand, 0);
        if (r.bay === 'tall') windowAt(s, 0, 4.15, 0, 0.5, 1.25, { ...jj, kind: 'sash' }, rand, 0);
        b.popFrame();
      }
      if (r.bay === 'tall') {
        // A Victorian bay right up the front, under its own gable with a bit of render and timber in it.
        s.block(winX, 2.72, front - out - 0.02, bw + 0.12, 0.2, 0.05, j.cill, 'fine', 'fudlr');
        windowAt(s, winX, 4.15, front - out, 1.85, 1.25, jj, rand);
        gablet(s, winX, bh, bw, 1.45, front - out, front + 2.6, r.tile, i % 3 === 1 ? r.render[1]! : r.render[0]!, SKIN.render, r.trim);
        s.block(winX, bh + 0.5, front - out - 0.03, 0.1, 1.0, 0.05, r.trim, 'fine', 'flr');
        s.block(winX, bh + 0.3, front - out - 0.03, 1.7, 0.09, 0.05, r.trim, 'fine', 'fud');
        s.block(winX, bh + 0.03, front - out - 0.03, bw + 0.1, 0.12, 0.06, r.trim, 'fine', 'fud');
      } else {
        windowAt(s, winX, 4.15, f1, 1.8, 1.2, jj, rand);
        // One tiled roof carries across the bay and the door beside it.
        if (r.porch !== 'shared') leanTo(s, winX, bw + 0.3, front - out - 0.2, front, 2.62, 3.12, r.tile, r.trim);
      }
    }
    windowAt(s, doorX, r.bay === 'tall' ? 4.2 : 4.25, f1, 0.8, 1.0, { ...jj, kind: jj.kind === 'cottage' ? 'cottage' : 'sash' }, rand, 0.25); // over the door

    // The front door, its step and its porch.
    doorAt(s, doorX, f0, door, jj, flip, rand());
    s.block(doorX, 0.03, f0 - 0.42, 1.35, 0.14, 0.66, 0x9e998e, 'fine', 'fulr');
    if (rand() < 0.5) s.block(doorX, 0.106, f0 - 0.38, 0.62, 0.015, 0.36, pick([0x5a4632, 0x34383c, 0x6a5a3a]), 'fine', 'fulr');
    const porch = r.porch === 'shared' ? 'shared' : rand() < 0.2 ? 'gable' : r.porch;
    if (porch === 'shared') leanTo(s, cx + flip * 0.32, W - 0.8, front - 0.95, front, 2.62, 3.12, r.tile, r.trim);
    else if (porch === 'slab') {
      s.block(doorX, 2.5, f0 - 0.42, 1.55, 0.13, 0.84, 0xa9a396, 'small', 'flrud');
      s.block(doorX, 2.575, f0 - 0.42, 1.6, 0.03, 0.88, 0x54575a, 'fine', 'flru');
    } else if (porch === 'lean') leanTo(s, doorX, 1.7, f0 - 0.85, f0, 2.42, 2.86, r.tile, r.trim);
    else gablet(s, doorX, 2.42, 1.5, 0.62, f0 - 0.85, f0, r.tile, r.render[0]!, SKIN.render, r.trim, 'small');
    if (porch !== 'slab') {
      const posts = porch !== 'shared' && rand() < 0.45;
      for (const k of [-1, 1]) {
        if (posts) s.block(doorX + k * 0.72, 1.22, f0 - 0.78, 0.09, 2.4, 0.09, r.trim, 'small', 'fblr');
        else if (porch !== 'shared') {
          s.block(doorX + k * 0.7, 2.1, f0 - 0.05, 0.08, 0.7, 0.1, r.trim, 'fine', 'flr');
          s.face([[doorX + k * 0.7, 1.85, f0 - 0.08], [doorX + k * 0.7, 2.38, f0 - 0.7], [doorX + k * 0.7, 2.38, f0 - 0.6], [doorX + k * 0.7, 1.98, f0 - 0.08]], r.trim, 'fine');
          s.face([[doorX + k * 0.7, 1.98, f0 - 0.08], [doorX + k * 0.7, 2.38, f0 - 0.6], [doorX + k * 0.7, 2.38, f0 - 0.7], [doorX + k * 0.7, 1.85, f0 - 0.08]], r.trim, 'fine');
        }
      }
    }
    s.block(doorX + flip * 0.72, 1.95, f0 - 0.07, 0.12, 0.2, 0.14, 0x1d1f21, 'fine', ALL); // porch light
    s.block(doorX - flip * 0.75, 1.62, f0 - 0.015, 0.17, 0.12, 0.03, 0xe4e2da); // number
    s.block(cx - flip * (W / 2 - 0.42), 0.62, f0 - 0.09, 0.4, 0.55, 0.18, 0xd3d0c6, 'fine', 'fulr'); // meter box

    // Rainwater down the party wall, and the vent pipe at the back.
    const pipe = cx + (i % 2 === 0 ? W / 2 - 0.1 : -W / 2 + 0.1);
    if (i % 2 === 0) s.block(pipe, (H - 0.35) / 2, f1 - 0.07, 0.085, H - 0.3, 0.085, GUTTER, 'fine', 'flr');
    s.block(cx + flip * 0.72, (H + 0.6) / 2 + 0.1, b1 + 0.07, 0.1, H + 0.6, 0.1, GUTTER, 'fine', 'blru');

    // On the roof: loft conversions, roof lights, a re-tiled patch, dishes and aerials.
    const at = (z: number) => H + r.rise * (1 - Math.abs(z) / (D / 2)); // the tiles' height at z
    const safe = !(r.hips && end !== 0);
    const roof = rand();
    if (safe && roof < 0.16 && !book && r.bay !== 'tall') {
      const z0 = front + 1.1;
      const dw = 1.9;
      const y = at(z0) - 0.05;
      const dh = 1.15;
      for (const k of [-1, 1]) {
        const q: [number, number, number][] = [[winX + (k * dw) / 2, y, z0], [winX + (k * dw) / 2, y + dh, z0], [winX + (k * dw) / 2, y + dh, z0 + 2.3]];
        s.face(k > 0 ? q : [...q].reverse(), r.tile, 'main', SKIN.tile);
      }
      s.block(winX, y + dh / 2, z0, dw, dh, 0.02, gable, 'main', 'f', gableSkin);
      gablet(s, winX, y + dh, dw, 0.6, z0, 0, r.tile, gable, gableSkin, r.trim);
      windowAt(s, winX, y + dh * 0.52, z0 - 0.01, 1.15, 0.85, jj, rand);
    } else if (safe && roof < 0.42) for (let k = 0; k < (roof < 0.3 ? 2 : 1); k++) skylight(s, winX - flip * (k * 1.25 - 0.4), at, front + 1.75);
    if (safe && rand() < 0.2) {
      // A box dormer across the back, clad to match the tiles.
      const z0 = back - 0.75;
      const y = at(z0);
      const th = top - 0.08;
      s.block(cx, (y + th) / 2 - 0.1, (z0 + 0.2) / 2, W - 1.0, th - y + 0.2, z0 - 0.2, r.tile, 'main', 'blr', SKIN.tile);
      s.block(cx, th + 0.04, (z0 + 0.3) / 2, W - 0.8, 0.1, z0, 0x474b4f, 'main', 'fblru');
      b.pushFrame(cx, 0, z0, 180);
      windowAt(s, -0.9, (y + th) / 2 + 0.08, 0, 1.3, 0.95, jj, rand);
      windowAt(s, 0.95, (y + th) / 2 + 0.08, 0, 1.3, 0.95, jj, rand);
      b.popFrame();
    }
    if (rand() < 0.4) dish(b, s, winX + flip * 1.25, 5.05, f1);
    else if (rand() < 0.6) aerial(s, cx + flip * 1.2, top, rand() * 0.6 - 0.3);

    // Chimneys on the party walls, each pair of houses sharing one; some taken down since.
    if (i % 2 === 0 || i === n - 1) {
      const cxs = i % 2 === 0 ? cx - W / 2 + (i === 0 ? 0.55 : 0) : cx + W / 2 - 0.55;
      const hipped = r.hips && (i === 0 || i === n - 1);
      if (!hipped && (i === 0 || i === n - 1 || rand() < 0.8)) chimney(s, cxs, seed % 3 === 0 ? 0.9 : 0, H + r.rise * 0.55, top + 0.75 + (seed % 3) * 0.12, 0.62, 1.05, 2 + (seed % 2) * 2, r.wall === 'render' ? BRICKS[0]! : r.brick);
    }

    frontGarden(s, { cx, W, flip, doorX, winX, front, gFront, reach, brick: r.brick, shabby, bay: r.bay !== 'none', first: i === 0, rand });
    backOfHouse(s, { cx, W, flip, doorX, winX, back: b0, up: b1, H, row: r, j: jj, first: i === 0, shabby, rand });
  }

  // The gable ends: a landing window, a chimney breast or a flue, and a garage at one end where there's room.
  for (const k of [-1, 1] as const) {
    b.pushFrame((k * L) / 2 + (r.wall === 'half' ? k * 0.06 : 0), 0, 0, k * 90);
    const across = k * 0.6; // towards the back
    windowAt(s, across, 4.1, 0, 0.85, 1.15, { ...j, kind: 'sash' }, rand, 0.35);
    if (GARAGE[seed] !== k) {
      if (rand() < 0.6) windowAt(s, across - 1.9, 1.6, r.wall === 'half' ? 0.06 : 0, 0.6, 0.8, { ...j, kind: 'sash' }, rand, 0.2);
      s.block(across + 1.6, 1.9, -0.09, 0.22, 0.22, 0.18, 0xc4c6c4, 'fine', ALL);
    }
    if (!r.hips) s.block(0, H + r.rise * 0.42, -0.02, 0.34, 0.34, 0.05, GUTTER, 'fine', 'fudlr'); // loft vent
    b.popFrame();
  }
  if (GARAGE[seed]) garage(s, GARAGE[seed]!, L, front, reach, garden, r, rand);

  // The fences at the last house's far side.
  boundary(s, 'z', L / 2, back + 0.1, back + BACK_GARDEN, 1.8, 'boards', FENCES[seed % FENCES.length]!, rand);
  boundary(s, 'z', L / 2, gFront + 0.3, front - 0.1, 0.9, 'boards', FENCES[seed % FENCES.length]!, rand);
  s.done();
}

function skylight(s: Sheets, x: number, at: (z: number) => number, z: number): void {
  const d = 0.55, w = 0.75, up = 0.05;
  const q = (g: number, u: number): [number, number, number][] => [[x + w / 2 + g, at(z - d - g) + u, z - d - g], [x - w / 2 - g, at(z - d - g) + u, z - d - g], [x - w / 2 - g, at(z + d + g) + u, z + d + g], [x + w / 2 + g, at(z + d + g) + u, z + d + g]];
  s.face(q(0.07, up), 0x5b5f62, 'fine');
  s.face(q(0, up + 0.025), 0x4a6070, 'fine');
}

function dish(b: StaticBuilder, s: Sheets, x: number, y: number, z: number): void {
  s.block(x, y, z - 0.1, 0.05, 0.05, 0.2, 0x3a3a3a, 'fine', 'lrud');
  b.rod(x, y, z - 0.25, 0.3, 0.04, 0xb9bab6, { pitchDeg: 70, collide: false });
  b.box(x, y, z - 0.5, 0.035, 0.035, 0.42, 0x3a3a3a, { pitchDeg: -20, collide: false });
}

function aerial(s: Sheets, x: number, top: number, z: number): void {
  s.block(x, top + 0.55, z, 0.04, 1.3, 0.04, 0x4a4c4e, 'fine', 'fblr');
  s.block(x, top + 1.15, z, 0.03, 0.03, 1.0, 0x4a4c4e, 'fine', 'lrud');
  for (let k = 0; k < 5; k++) s.block(x, top + 1.15, z - 0.42 + k * 0.2, 0.62 - k * 0.07, 0.02, 0.02, 0x4a4c4e, 'close', 'fbu');
}

interface Plot { cx: number; W: number; flip: number; doorX: number; winX: number; shabby: boolean; first: boolean; rand: () => number }

/** Path, front wall or hedge, planting, bins and whatever's been left out. */
function frontGarden(s: Sheets, p: Plot & { front: number; gFront: number; reach: number; brick: number; bay: boolean }): void {
  const { b } = s;
  const { cx, W, flip, doorX, winX, front, gFront, rand } = p;
  const pick = chooser(rand);
  const look = rand();
  // The path, from the step right out to the pavement.
  s.strip(doorX, look < 0.5 ? 1.0 : 1.12, gFront - p.reach, front - 0.7, 0.045, look < 0.35 ? 0x9a5f48 : look < 0.7 ? PAVING : 0x8d8b86, look < 0.35 ? SKIN.brick : 0);
  if (look >= 0.35) for (let z = front - 1.3; z > gFront - p.reach + 0.3; z -= 0.75) s.block(doorX, ground(b, doorX, z) + 0.085, z, 1.0, 0.008, 0.035, 0x6d6a63, 'close', 'u');

  const kind: Boundary = rand() < 0.34 ? 'hedge' : rand() < 0.75 ? 'wall' : 'panels';
  const h = kind === 'hedge' ? 1.0 : kind === 'wall' ? 0.68 : 0.95;
  const wood = pick(FENCES);
  const z = gFront + (kind === 'hedge' ? 0.27 : 0.12);
  for (const [a, c] of [[cx - W / 2, doorX - 0.6], [doorX + 0.6, cx + W / 2]] as const) if (c - a > 0.15) boundary(s, 'x', z, a, c, h, kind, kind === 'wall' ? p.brick : wood, rand);
  // Gate posts, and a gate standing open.
  for (const k of [-1, 1]) {
    const g = ground(b, doorX + k * 0.6, gFront + 0.14);
    if (kind === 'wall') {
      b.skin = SKIN.brick;
      b.box(doorX + k * 0.66, g + 0.45, gFront + 0.14, 0.28, 1.0, 0.28, p.brick, nc);
      b.skin = 0;
      s.block(doorX + k * 0.66, g + 0.99, gFront + 0.14, 0.34, 0.08, 0.34, STONE, 'fine', ALL);
    } else s.block(doorX + k * 0.62, g + 0.5, gFront + 0.14, 0.12, 1.1, 0.12, 0x5a4632, 'fine', 'fblru');
  }
  if (rand() < 0.6) {
    const gx = doorX - flip * 0.52;
    const g = ground(b, gx, gFront + 0.6);
    const c = pick([0x1f2224, 0x5a4632, 0x2a4a3a]);
    for (const y of [0.18, 0.85]) s.block(gx, g + y, gFront + 0.66, 0.035, 0.05, 0.9, c, 'close', 'lru');
    for (let k = 0; k < 6; k++) s.block(gx, g + 0.52, gFront + 0.27 + k * 0.16, 0.025, 0.72, 0.025, c, 'close', 'lrfb');
  }
  if (!p.first) boundary(s, 'z', cx - W / 2, gFront + 0.3, front - 0.1, 0.9, 'boards', wood, rand);

  // Under the window and along the wall: a bed with shrubs in, paving, or gravel.
  const inner = cx - flip * (W / 2 - 0.2); // the side away from the door
  const planting = rand();
  const wallZ = front - (p.bay ? 0.85 : 0.05);
  const bedW = Math.abs(doorX - flip * 0.65 - inner);
  const bedX = (doorX - flip * 0.65 + inner) / 2;
  if (planting < 0.62) {
    s.strip(bedX, bedW - 0.3, wallZ - 0.55, wallZ, 0.05, 0x4a3a2b);
    const m = 3 + Math.floor(rand() * 3);
    for (let k = 0; k < m; k++) {
      const x = bedX + ((k + 0.5) / m - 0.5) * (bedW - 0.5);
      s.shrub(x, ground(b, x, wallZ - 0.3), wallZ - 0.3, 0.2 + rand() * 0.16, 0.3 + rand() * 0.4, pick(LEAVES), rand, rand() < 0.4 ? pick(FLOWERS) : 0);
    }
  } else if (planting < 0.85) s.strip(bedX, bedW - 0.25, gFront + 0.55, wallZ, 0.035, planting < 0.74 ? 0x9f998b : 0x8f8b84);
  // A bush or a small tree in the corner by the pavement.
  if (rand() < 0.55) s.shrub(inner + flip * 0.75, ground(b, inner, gFront + 0.95), gFront + 1.0, 0.42 + rand() * 0.2, 0.9 + rand() * 0.8, pick(LEAVES), rand);
  // Pots by the step.
  if (rand() < 0.5) for (const k of rand() < 0.5 ? [-1, 1] : [-flip]) {
    s.block(doorX + k * 0.82, 0.16, front - 0.45, 0.28, 0.32, 0.28, pick([0x9a5a3a, 0x3c4348, 0xb5ae9e]), 'fine', 'fblr');
    s.shrub(doorX + k * 0.82, 0.3, front - 0.45, 0.2, 0.42, pick(LEAVES), rand, rand() < 0.6 ? pick(FLOWERS) : 0);
  }

  // Wheelie bins, kept to the far side of the garden so they clear the bay and the path.
  const bins = 1 + Math.floor(rand() * 2.4);
  for (let k = 0; k < bins; k++) {
    const bx = inner + flip * (0.5 + k * 0.68);
    const bz = wallZ - 1.0;
    addBin(b, bx, ground(b, bx, bz), bz, 'wheelie', 0x2b2b2f, pick(BIN_LIDS), (rand() - 0.5) * 14);
  }
  const junk = rand();
  if (junk < 0.16) {
    // A kid's bike against the wall.
    const jx = winX + flip * 0.2, jz = wallZ - 0.35, g = ground(b, jx, jz);
    for (const dx of [-0.38, 0.38]) b.rod(jx + dx, g + 0.28, jz, 0.26, 0.04, 0x1a1a1a, { pitchDeg: 90, collide: false });
    b.box(jx, g + 0.5, jz, 0.75, 0.05, 0.04, pick([0xb83030, 0x2a6ab8, 0xc8a840]), { collide: false, rollDeg: 8 });
    b.box(jx + 0.3, g + 0.72, jz, 0.05, 0.3, 0.3, 0x2a2c2e, nc);
  } else if (p.shabby) for (const [dx, c] of [[0, 0x1c1c1e], [0.5, 0x24262a]] as const) sack(s, winX + dx, ground(b, winX, wallZ - 0.4), wallZ - 0.45, c);
}

/** A tied bin bag. */
function sack(s: Sheets, x: number, y: number, z: number, c: number): void {
  const n = 6;
  const ring = (yy: number, r: number) => Array.from({ length: n }, (_, i): [number, number, number] => [x + Math.cos((i / n) * 6.283) * r, y + yy, z + Math.sin((i / n) * 6.283) * r]);
  const rs = [ring(0, 0.24), ring(0.2, 0.3), ring(0.42, 0.1), ring(0.52, 0.06)];
  for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) s.face([rs[k]![(i + 1) % n]!, rs[k]![i]!, rs[k + 1]![i]!, rs[k + 1]![(i + 1) % n]!], c, 'fine');
}

/** The back: windows, the kitchen extension, and the garden with its fences, patio and shed. */
function backOfHouse(s: Sheets, p: Plot & { back: number; up: number; H: number; row: Row; j: Joinery }): void {
  const { b } = s;
  const { cx, W, flip, doorX, winX, back, row, j, rand } = p;
  const pick = chooser(rand);
  const kind = rand();
  const GX = -flip; // which way "away from the back door" is
  b.pushFrame(0, 0, p.up, 180);
  windowAt(s, -winX, 4.15, 0, 1.6, 1.15, j, rand, 0.3);
  windowAt(s, -doorX, 4.35, 0, 0.7, 0.8, { ...j, kind: 'sash' }, rand, 0.25);
  b.popFrame();
  const out = kind < 0.45 ? 2.2 : 0;
  if (out) {
    // A kitchen built out behind, in the row's brick or its render, under a lean-to or a flat roof.
    const w = 2.7;
    const x = cx + flip * (W / 2 - 0.12 - w / 2);
    const flat = kind < 0.2;
    const c = row.wall === 'render' ? row.render[0]! : row.brick;
    const hh = flat ? 2.7 : 2.45;
    b.skin = row.wall === 'render' ? SKIN.render : SKIN.brick;
    b.box(x, hh / 2, back + out / 2, w, hh, out, c);
    if (!flat) for (const k of [-1, 1]) {
      const g: [number, number, number][] = [[x + (k * w) / 2, hh, back + out], [x + (k * w) / 2, hh, back], [x + (k * w) / 2, hh + 0.8, back]];
      s.face(k > 0 ? g : [...g].reverse(), c, 'small', b.skin);
    }
    b.skin = 0;
    b.pushFrame(0, 0, back + out, 180);
    if (flat) {
      s.block(-x, hh + 0.03, out / 2 - 0.05, w + 0.24, 0.16, out + 0.12, 0xd2d2cc, 'small', 'flr');
      s.block(-x, hh + 0.1, out / 2 - 0.05, w + 0.2, 0.03, out + 0.1, 0x4d5053, 'small', 'u');
    } else leanTo(s, -x, w + 0.24, -0.22, out, hh - 0.03, hh + 0.82, row.tile, row.trim, 'main');
    windowAt(s, -x + flip * 0.55, 1.5, 0, 1.15, 1.0, j, rand, 0.35);
    doorAt(s, -x - flip * 0.75, 0, pick([0xdadad4, 0x6a4a2a, 0x3c4a52]), j, 1, 0.5);
    b.popFrame();
  }
  b.pushFrame(0, 0, back, 180);
  if (kind > 0.8) {
    // French windows out on to the patio.
    s.block(-winX, 1.08, -0.02, 1.9, 2.16, 0.04, j.frame, 'main', 'f');
    s.block(-winX, 1.1, -0.03, 1.74, 1.96, 0.06, GLASS, 'main', 'f');
    for (const k of [-0.87, 0, 0.87]) s.block(-winX + k, 1.1, -0.06, 0.09, 2.1, 0.1, j.frame, 'fine', 'flr');
  } else if (!out || Math.abs(winX - (cx + flip * (W / 2 - 1.47))) > 2.1) windowAt(s, -winX + (out ? flip * -0.35 : 0), 1.5, 0, out ? 0.9 : 1.55, 1.2, j, rand, 0.3);
  if (!out) doorAt(s, -doorX, 0, pick([0xdadad4, 0x6a4a2a, 0x3c4a52]), j, 1, 0.5);
  b.popFrame();

  // The garden: fences, a patio by the house, somewhere to keep the mower, a line for the washing.
  const z1 = back + BACK_GARDEN;
  const wood = pick(FENCES);
  const side: Boundary = rand() < 0.16 ? 'hedge' : rand() < 0.4 ? 'panels' : 'boards';
  boundary(s, 'z', cx - W / 2, back + 0.1, z1, 1.8, side, wood, rand);
  boundary(s, 'x', z1, cx - W / 2, cx + W / 2, 1.8, rand() < 0.2 ? 'hedge' : 'boards', wood, rand);
  if (rand() < 0.75) s.strip(cx, W - 0.5, back + out + 0.05, back + out + 1.7, 0.04, pick([PAVING, 0x9a8f7e, 0x8a8680]));
  const end = rand();
  const sx = cx + GX * -1.35; // (people stand on the other side of some gardens)
  const sz = z1 - 1.15;
  if (end < 0.42 && sx !== cx + 1) shed(s, cx - 1.45, sz, 1.75, 1.35, pick([0x7a5a3a, 0x5d6b52, 0x6a6258, 0x86684a, 0x4d6470]));
  else if (end < 0.52) {
    // A greenhouse, mostly frame.
    const g = ground(b, cx - 1.4, sz);
    s.block(cx - 1.4, g + 0.85, sz, 1.6, 1.7, 1.3, 0x9fb6b4, 'main', 'fblr');
    b.collider(cx - 1.4, g + 1, sz, 1.6, 2, 1.3);
    gablet(s, cx - 1.4, g + 1.7, 1.6, 0.45, sz - 0.65, sz + 0.65, 0x9fb6b4, 0x9fb6b4, 0, 0xd8dad8, 'small');
    for (const dx of [-0.8, -0.27, 0.27, 0.8]) for (const k of [-1, 1]) s.block(cx - 1.4 + dx, g + 0.85, sz + k * 0.66, 0.045, 1.7, 0.03, 0xd8dad8, 'close', 'fblr');
  }
  if (rand() < 0.6) {
    const m = 2 + Math.floor(rand() * 3);
    s.strip(cx + W / 2 - 0.5, 0.7, z1 - 3.2, z1 - 0.2, 0.05, 0x4a3a2b);
    for (let k = 0; k < m; k++) s.shrub(cx + W / 2 - 0.55, ground(b, cx + W / 2 - 0.55, z1 - 0.6 - k * 0.8), z1 - 0.6 - k * 0.8, 0.28 + rand() * 0.2, 0.4 + rand() * 0.8, pick(LEAVES), rand, rand() < 0.4 ? pick(FLOWERS) : 0);
  }
  if (rand() < 0.45) {
    const x = cx - 0.2, z = back + 4, g = ground(b, x, z);
    s.block(x, g + 1.0, z, 0.06, 2.0, 0.06, 0x8a8c8c, 'fine', 'fblr');
    b.box(x, g + 1.95, z, 2.4, 0.03, 0.03, 0xc4c6c4, { collide: false, yawDeg: 35 });
    b.box(x, g + 1.95, z, 2.4, 0.03, 0.03, 0xc4c6c4, { collide: false, yawDeg: -55 });
    for (let k = 0; k < 4; k++) {
      const t = -0.9 + k * 0.6;
      b.box(x + t * 0.82, g + 1.66, z - t * 0.57, 0.45, 0.52, 0.015, pick([0xd8d8d2, 0x2f4a78, 0xa83c3c, 0xc4a858, 0x3a3c3e]), { collide: false, yawDeg: 35 });
    }
  }
}

/** A single garage on the end of the row, in its brick and tiles, with a drive down to the road. */
function garage(s: Sheets, k: -1 | 1, L: number, front: number, reach: number, garden: number, r: Row, rand: () => number): void {
  const { b } = s;
  const w = 2.9, d = 5.4;
  const x = k * (L / 2 + w / 2);
  const z0 = front + 1.1;
  const h = 2.45;
  const c = r.wall === 'render' ? r.render[0]! : r.brick;
  b.skin = r.wall === 'render' ? SKIN.render : SKIN.brick;
  b.box(x, h / 2, z0 + d / 2, w, h, d, c);
  // Its roof leans against the gable end.
  const l = x - w / 2, e = x + w / 2;
  const hi = k > 0 ? l : e, lo = k > 0 ? e + 0.2 : l - 0.2;
  const y1 = h + 1.15, y0 = h - 0.06;
  for (const [z, f] of [[z0, 1], [z0 + d, -1]] as const) {
    const t: [number, number, number][] = [[hi, h, z], [k > 0 ? e : l, h, z], [hi, y1 - 0.04, z]];
    s.face(k * f > 0 ? [...t].reverse() : t, c, 'main', b.skin);
  }
  b.skin = 0;
  const top: [number, number, number][] = [[lo, y0, z0 - 0.2], [hi, y1, z0 - 0.2], [hi, y1, z0 + d + 0.2], [lo, y0, z0 + d + 0.2]];
  s.face(k > 0 ? top : [...top].reverse(), r.tile, 'main', SKIN.tile);
  const edge: [number, number, number][] = [[lo, y0 - 0.16, z0 - 0.2], [hi, y1 - 0.16, z0 - 0.2], [hi, y1 + 0.02, z0 - 0.2], [lo, y0 + 0.02, z0 - 0.2]];
  s.face(k > 0 ? edge : [...edge].reverse(), r.trim, 'small');
  s.block(lo, y0 - 0.05, z0 + d / 2, 0.1, 0.12, d + 0.4, GUTTER, 'fine', ALL);
  // The up-and-over door.
  const colour = chooser(rand)([0xdcdcd6, 0x3d4a52, 0x5a2f2a, 0x46543f]);
  s.block(x, 1.08, z0 - 0.02, 2.35, 2.12, 0.04, r.trim, 'main', 'f');
  s.block(x, 1.04, z0 - 0.03, 2.2, 2.0, 0.06, colour, 'main', 'f');
  for (let q = 0; q < 9; q++) s.block(x - 0.98 + q * 0.245, 1.04, z0 - 0.065, 0.03, 1.9, 0.02, 0x2c2e30, 'close', 'f');
  s.block(x, 0.95, z0 - 0.08, 0.16, 0.05, 0.05, 0xc9c9c4);
  s.strip(x, w - 0.2, front - garden - reach, z0, 0.04, chooser(rand)([0x7d7a74, 0x8f7a68, 0x6a6a6a]));
  s.strip(x, 0.3, front - garden - reach + 0.4, z0 - 0.4, 0.05, 0x5f6a3c, 0, 'fine'); // grass up the middle
}
