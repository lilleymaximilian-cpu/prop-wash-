import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import type { StaticBuilder } from '../builder';
import { pane } from '../cityLights';
import { SKIN } from '../skins';
import { terrainHeight } from '../terrain';

/*
 * The parts British houses are put together from: windows, doors, porches,
 * roofs, dormers, extensions, fences, hedges and sheds. The terraces and the
 * detached houses all use these, so a street looks like one place while no two
 * houses in it are the same.
 *
 * Shapes go into a Sheets, which only makes the faces you can see and sorts
 * them by how far off they're worth drawing: `main` always, `small` to a few
 * hundred metres, `fine` closer, `close` only where a window bar is wider than a pixel.
 */

export type Draw = 'main' | 'small' | 'fine' | 'close';
type P = readonly [number, number, number];
const v = new Vector3();
const e1 = new Vector3();
const e2 = new Vector3();
const tint = new Color();

interface Pile { pos: number[]; nor: number[]; col: number[]; skin: number; draw: Draw }

/** Which faces of a block to make: front (−z), back, left (−x), right, up, down. */
export const NO_BACK = 'flrud';
export const ALL = 'fblrud';

export class Sheets {
  private readonly piles = new Map<string, Pile>();

  constructor(readonly b: StaticBuilder) {}

  private pile(draw: Draw, skin: number): Pile {
    const key = draw + skin;
    let p = this.piles.get(key);
    if (!p) this.piles.set(key, (p = { pos: [], nor: [], col: [], skin, draw }));
    return p;
  }

  /** A flat face by its corners, anticlockwise seen from outside, in the builder's current frame. */
  face(corners: readonly P[], color: number, draw: Draw = 'fine', skin = 0): void {
    const m = this.b.matrix;
    const at = corners.map((c) => v.set(c[0], c[1], c[2]).applyMatrix4(m).toArray());
    e1.fromArray(at[1]!).sub(v.fromArray(at[0]!));
    e2.fromArray(at[2]!).sub(v);
    e1.cross(e2).normalize();
    const p = this.pile(draw, skin);
    tint.set(color);
    for (let i = 1; i < at.length - 1; i++) {
      for (const c of [at[0]!, at[i]!, at[i + 1]!]) {
        p.pos.push(c[0], c[1], c[2]);
        p.nor.push(e1.x, e1.y, e1.z);
        p.col.push(tint.r, tint.g, tint.b);
      }
    }
  }

  /** A block by its middle and full size, with only the faces asked for. */
  block(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: number, draw: Draw = 'fine', faces = NO_BACK, skin = 0): void {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    for (const f of faces) {
      if (f === 'f') this.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], color, draw, skin);
      else if (f === 'b') this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color, draw, skin);
      else if (f === 'l') this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], color, draw, skin);
      else if (f === 'r') this.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], color, draw, skin);
      else if (f === 'u') this.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], color, draw, skin);
      else this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], color, draw, skin);
    }
  }

  /** A curved face: like face(), with a direction to be lit from at each corner. */
  private leafy(corners: readonly P[], from: P | readonly P[], shades: readonly number[], color: number, draw: Draw): void {
    const m = this.b.matrix;
    const p = this.pile(draw, SKIN.leaf);
    const each = typeof from[0] === 'number' ? null : (from as readonly P[]).map((c) => new Vector3(...c).applyMatrix4(m));
    const one = each ? null : new Vector3(...(from as P)).applyMatrix4(m);
    const at = corners.map((c) => new Vector3(...c).applyMatrix4(m));
    for (let i = 1; i < at.length - 1; i++) for (const k of [0, i, i + 1]) {
      const q = at[k]!;
      e1.subVectors(q, each ? each[k]! : one!);
      e1.y += 0.12;
      e1.normalize();
      tint.set(color).multiplyScalar(shades[k]!);
      p.pos.push(q.x, q.y, q.z);
      p.nor.push(e1.x, e1.y, e1.z);
      p.col.push(tint.r, tint.g, tint.b);
    }
  }

  /** A rounded shrub `r` across its middle, `h` tall, sitting on y; with a `bloom` colour it's in flower. */
  shrub(x: number, y: number, z: number, r: number, h: number, color: number, rand: () => number, bloom = 0): void {
    const n = 7;
    const turn = rand();
    const ring = (up: number, wide: number): P[] => Array.from({ length: n }, (_, i) => {
      const a = ((i + turn) / n) * Math.PI * 2;
      const k = r * wide * (0.86 + rand() * 0.28);
      return [x + Math.cos(a) * k, y + h * (up + (up > 0.1 ? (rand() - 0.5) * 0.1 : 0)), z + Math.sin(a) * k] as P;
    });
    const rings = [ring(0, 0.72), ring(0.36, 1), ring(0.74, 0.8)];
    const light = [0.62, 0.95, 1.12];
    const top: P = [x, y + h, z];
    const mid: P = [x, y + h * 0.35, z];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      for (let k = 0; k < 2; k++) this.leafy([rings[k]![j]!, rings[k]![i]!, rings[k + 1]![i]!, rings[k + 1]![j]!], mid, [light[k]!, light[k]!, light[k + 1]!, light[k + 1]!], color, 'fine');
      this.leafy([rings[2]![j]!, rings[2]![i]!, top], mid, [light[2]!, light[2]!, 1.2], color, 'fine');
    }
    if (!bloom) return;
    const many = Math.round(9 + r * 22);
    for (let i = 0; i < many; i++) {
      const a = rand() * Math.PI * 2, up = 0.25 + rand() * 0.72;
      const k = r * Math.sqrt(Math.max(0.03, 1 - ((up - 0.36) / 0.66) ** 2)) * 1.02;
      const px = x + Math.cos(a) * k, pz = z + Math.sin(a) * k, py = y + h * up;
      const d = 0.028 + rand() * 0.022;
      const ux = -Math.sin(a) * d, uz = Math.cos(a) * d;
      this.face([[px - ux, py - d, pz - uz], [px + Math.cos(a) * d * 0.5, py + d * 0.4, pz + Math.sin(a) * d * 0.5], [px + ux, py - d, pz + uz]].reverse() as unknown as P[], bloom, 'close');
      this.face([[px - ux * 0.9, py + d, pz - uz * 0.9], [px + Math.cos(a) * d * 0.5, py - d * 0.4, pz + Math.sin(a) * d * 0.5], [px + ux * 0.9, py + d, pz + uz * 0.9]], bloom, 'close');
    }
  }

  /** A clipped hedge from (x0, z0) to (x1, z1), slightly uneven, standing on the ground. */
  hedge(x0: number, z0: number, x1: number, z1: number, w: number, h: number, color: number, rand: () => number): void {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / 0.8));
    const ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    const rows: P[][] = [];
    const mids: P[] = [];
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
      const g = ground(this.b, x, z);
      const wob = () => (rand() - 0.5) * 0.1;
      const at = (s: number, y: number): P => [x - uz * s, y, z + ux * s];
      rows.push([at(-w / 2 + wob(), g - 0.15), at(-w / 2 + wob(), g + h * 0.84 + wob()), at(-w * 0.3, g + h + wob()), at(w * 0.3, g + h + wob()), at(w / 2 + wob(), g + h * 0.84 + wob()), at(w / 2 + wob(), g - 0.15)]);
      mids.push([x, g + h * 0.6, z]);
    }
    const light = [0.62, 1, 1.16, 1.16, 1, 0.62];
    for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) {
      this.leafy([rows[i]![k]!, rows[i + 1]![k]!, rows[i + 1]![k + 1]!, rows[i]![k + 1]!], [mids[i]!, mids[i + 1]!, mids[i + 1]!, mids[i]!], [light[k]!, light[k]!, light[k + 1]!, light[k + 1]!], color, 'small');
    }
    this.leafy([...rows[0]!], [x0 + ux * w, mids[0]![1], z0 + uz * w], light, color, 'small');
    this.leafy([...rows[n]!].reverse(), [x1 - ux * w, mids[n]![1], z1 - uz * w], light, color, 'small');
  }

  /** Something flat lying on the ground, following it: a path, a drive, a flower bed. Runs along z. */
  strip(x: number, w: number, z0: number, z1: number, up: number, color: number, skin = 0, draw: Draw = 'fine'): void {
    const n = Math.max(1, Math.ceil(Math.abs(z1 - z0) / 1.1));
    const a = Math.min(z0, z1), d = Math.abs(z1 - z0) / n;
    const l = x - w / 2, r = x + w / 2;
    // Clear of the grass at both edges, and in the middle where the ground humps.
    const y = (px: number, pz: number) => {
      const a = ground(this.b, l, pz), c = ground(this.b, r, pz);
      return (px < x ? a : c) + Math.max(0, ground(this.b, x, pz) - (a + c) / 2) + up + 0.025;
    };
    for (let i = 0; i < n; i++) {
      const p = a + d * i, q = p + d;
      this.face([[l, y(l, q), q], [r, y(r, q), q], [r, y(r, p), p], [l, y(l, p), p]], color, draw, skin);
      this.face([[l, y(l, p) - 0.25, p], [l, y(l, q) - 0.25, q], [l, y(l, q), q], [l, y(l, p), p]], color, 'close');
      this.face([[r, y(r, q) - 0.25, q], [r, y(r, p) - 0.25, p], [r, y(r, p), p], [r, y(r, q), q]], color, 'close');
    }
    this.face([[r, y(r, a) - 0.12, a], [l, y(l, a) - 0.12, a], [l, y(l, a), a], [r, y(r, a), a]], color, draw, skin);
  }

  /** Hand everything over to the builder. */
  done(): void {
    for (const p of this.piles.values()) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(p.pos), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(p.nor), 3));
      g.setAttribute('color', new BufferAttribute(new Float32Array(p.col), 3));
      g.userData.draw = p.draw;
      g.userData.kind = p.skin;
      this.b.raw(g);
    }
    this.piles.clear();
  }
}

/** How high the ground is at a point in the builder's frame, measured from the frame's own floor. */
export function ground(b: StaticBuilder, x: number, z: number): number {
  const p = b.toWorld(x, 0, z);
  return terrainHeight(p.x, p.z) - p.y;
}

/** The same few choices, by a random stream. */
export const chooser = (rand: () => number) => <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;

export const GLASS = 0x26333c;
export const WHITE = 0xe9e9e4;
export const STONE = 0xb3ab9a;
export const GUTTER = 0x26282a;

export type WindowKind = 'casement' | 'sash' | 'cottage' | 'modern';
export interface Joinery { kind: WindowKind; frame: number; head: number; cill: number }

/**
 * A window in the wall at z = 0 facing −z, by its middle: the frame, its bars,
 * a cill below and a lintel above, curtains inside, and the room lit at night.
 */
export function windowAt(s: Sheets, x: number, y: number, z: number, w: number, h: number, j: Joinery, rand: () => number, lit = 0.4): void {
  const { b } = s;
  // Always there: a pale surround and the dark of the glass.
  s.block(x, y, z - 0.012, w, h, 0.024, j.frame, 'main', 'f');
  s.block(x, y, z - 0.02, w - 0.14, h - 0.14, 0.04, GLASS, 'main', 'f');
  pane(b, x, y, z - 0.052, 0, -1, w - 0.14, h - 0.14, 'home', lit);
  // Close to: curtains, blinds or nets, then the frame standing proud of them.
  const inside = rand();
  const gz = z - 0.046;
  if (inside < 0.45) {
    const c = [0x8d8478, 0x6d5148, 0x55606c, 0xa39a86, 0x4f5a4c][Math.floor(rand() * 5)]!;
    const cw = (w - 0.14) * (0.13 + rand() * 0.12);
    for (const k of [-1, 1]) s.block(x + k * ((w - 0.14) / 2 - cw / 2), y, gz, cw, h - 0.14, 0.004, c, 'fine', 'f');
  } else if (inside < 0.7) {
    const drop = (h - 0.14) * (0.25 + rand() * 0.4);
    s.block(x, y + (h - 0.14) / 2 - drop / 2, gz, w - 0.14, drop, 0.004, 0xb9b4a6, 'fine', 'f');
  } else if (inside < 0.85) s.block(x, y - h * 0.17, gz, w - 0.14, (h - 0.14) * 0.62, 0.004, 0x8d9698, 'fine', 'f');
  const T = 0.075;
  for (const k of [-1, 1]) {
    s.block(x + k * (w / 2 - T / 2), y, z - 0.045, T, h, 0.09, j.frame, 'close', 'flr');
    s.block(x, y + k * (h / 2 - T / 2), z - 0.045, w, T, 0.09, j.frame, 'close', k > 0 ? 'fd' : 'fu');
  }
  const bar = (bx: number, by: number, bw: number, bh: number) => s.block(bx, by, z - 0.04, bw, bh, 0.08, j.frame, 'close', bw > bh ? 'fu' : 'flr');
  if (j.kind === 'sash') {
    bar(x, y, w, 0.07);
    if (w > 1.5) for (const k of [-1, 1]) bar(x + (k * w) / 6, y, 0.09, h);
    else bar(x, y + h / 4, 0.035, h / 2);
  } else if (j.kind === 'cottage') {
    const n = Math.max(2, Math.round(w / 0.55));
    for (let i = 1; i < n; i++) bar(x - w / 2 + (w * i) / n, y, i % 2 ? 0.035 : 0.06, h);
    for (const k of [-1, 1]) bar(x, y + (k * h) / 6, w, 0.03);
  } else if (j.kind === 'modern') {
    bar(x + (w > 1.3 ? w * 0.17 : 0), y, 0.06, h);
  } else {
    // Casements: an opener each side of a fixed light, with little top lights.
    if (w > 1.7) for (const k of [-1, 1]) bar(x + k * w * 0.2, y, 0.065, h);
    else bar(x, y, 0.065, h);
    bar(x, y + h * 0.2, w, 0.055);
  }
  s.block(x, y - h / 2 - 0.045, z - 0.085, w + 0.2, 0.09, 0.17, j.cill, 'fine', 'fu');
  s.block(x, y - h / 2 - 0.045, z - 0.085, w + 0.2, 0.09, 0.17, j.cill, 'close', 'lrd');
  s.block(x, y + h / 2 + 0.11, z - 0.018, w + 0.3, 0.22, 0.036, j.head, 'fine', 'f');
  s.block(x, y + h / 2 + 0.11, z - 0.018, w + 0.3, 0.22, 0.036, j.head, 'close', 'lrd');
}

/** Boards screwed over a window. */
export function boardedAt(s: Sheets, x: number, y: number, z: number, w: number, h: number): void {
  s.block(x, y, z - 0.03, w, h, 0.06, 0x9a8a68, 'main', 'flru', SKIN.board);
  for (const k of [-1, 0, 1]) s.block(x, y + (k * h) / 3, z - 0.07, w + 0.1, 0.07, 0.03, 0x74643f);
}

/** A front door at the wall z, with its frame, glass and furniture. `side` is which way the handle is. */
export function doorAt(s: Sheets, x: number, z: number, color: number, j: Joinery, side: number, look: number): void {
  s.block(x, 1.12, z - 0.02, 1.12, 2.2, 0.04, j.frame, 'main', 'f');
  s.block(x, 1.06, z - 0.03, 0.9, 2.0, 0.06, color, 'main', 'f');
  for (const k of [-1, 1]) s.block(x + k * 0.505, 1.12, z - 0.06, 0.11, 2.2, 0.12, j.frame, 'close', 'flr');
  s.block(x, 2.15, z - 0.06, 1.12, 0.14, 0.12, j.frame, 'close', 'fd');
  const dark = tint.set(color).multiplyScalar(0.62).getHex();
  const zz = z - 0.066;
  if (look < 0.34) {
    // Four panels with a fanlight's worth of glass in the top two.
    for (const k of [-1, 1]) {
      s.block(x + k * 0.21, 1.6, zz, 0.27, 0.62, 0.008, GLASS, 'close', 'f');
      s.block(x + k * 0.21, 0.55, zz, 0.27, 0.6, 0.008, dark, 'close', 'f');
    }
  } else if (look < 0.67) {
    s.block(x, 1.62, zz, 0.52, 0.5, 0.008, 0x8d9ba0, 'close', 'f');
    for (const y of [0.4, 0.85]) s.block(x, y, zz, 0.62, 0.32, 0.008, dark, 'close', 'f');
  } else {
    // A long slot of glass down the handle side.
    s.block(x - side * 0.22, 1.12, zz, 0.16, 1.5, 0.008, 0x9aa8ac, 'close', 'f');
    for (const y of [0.45, 0.85, 1.25, 1.65]) s.block(x + side * 0.12, y, zz, 0.42, 0.02, 0.008, dark, 'close', 'f');
  }
  s.block(x, 1.05, zz - 0.012, 0.27, 0.055, 0.02, 0xb59a4a, 'close');
  s.block(x + side * 0.36, 1.06, zz - 0.03, 0.035, 0.17, 0.06, 0xc9c9c4, 'close');
  s.block(x, 0.03, z - 0.09, 1.16, 0.06, 0.2, 0x8d8a82, 'close');
}

/** Where a sloping roof is: eaves line, how far up and in it goes. */
export interface Slope { eaveY: number; eaveZ: number; rise: number }

/**
 * The main roof of a block `len` long (x) and `depth` deep (z), its ridge along
 * x: gabled, or hipped at either end. Solid, tiled, with fascias, soffits,
 * bargeboards, gutters and ridge tiles. Returns the front slope.
 */
export function mainRoof(s: Sheets, len: number, depth: number, y: number, rise: number, color: number, wall: number, wallSkin: number, trim: number, hips: { l: boolean; r: boolean }): Slope {
  const { b } = s;
  const o = 0.32; // eaves out past the wall
  const g = 0.16; // verge out past the gable
  const hz = depth / 2 + o;
  const drop = (o * rise) / (depth / 2);
  const y0 = y - drop;
  const top = y + rise;
  const lx = -len / 2 - (hips.l ? o : g), rx = len / 2 + (hips.r ? o : g);
  const inset = depth * 0.42;
  const rl = hips.l ? -len / 2 + inset : lx, rr = hips.r ? len / 2 - inset : rx;
  const c: P[] = [[lx, y0, -hz], [rx, y0, -hz], [rx, y0, hz], [lx, y0, hz], [rl, top, 0], [rr, top, 0]];
  b.skin = SKIN.tile;
  const faces = [[1, 0, 4, 5], [3, 2, 5, 4]];
  if (hips.l) faces.push([0, 3, 4]);
  if (hips.r) faces.push([2, 1, 5]);
  b.solid(c as [number, number, number][], faces, color);
  b.skin = 0;
  // Gable walls up to the tiles, the underside of the overhang, and boards along its edge.
  for (const [hip, k] of [[hips.l, -1], [hips.r, 1]] as const) {
    if (hip) continue;
    const gx = (k * len) / 2;
    const tri: P[] = [[gx, y, -depth / 2], [gx, y, depth / 2], [gx, top - 0.02, 0]];
    s.face(k > 0 ? [tri[1]!, tri[0]!, tri[2]!] : tri, wall, 'main', wallSkin);
    const ex = (k > 0 ? rx : lx);
    for (const side of [-1, 1]) {
      const p: P[] = [[ex, y0 - 0.16, side * hz], [ex, y0 + 0.03, side * hz], [ex, top + 0.04, 0], [ex, top - 0.18, 0]];
      s.face(side * k > 0 ? [...p].reverse() : p, trim, 'small');
      const u: P[] = [[gx, y0 - 0.02, side * hz], [ex, y0 - 0.02, side * hz], [ex, top - 0.02, 0], [gx, top - 0.02, 0]];
      s.face(side * k > 0 ? [...u].reverse() : u, trim, 'close');
    }
  }
  const mid = (lx + rx) / 2, L = rx - lx;
  for (const k of [-1, 1]) {
    s.block(mid, y0 - 0.06, k * (hz - 0.02), L, 0.2, 0.05, trim, 'fine', k < 0 ? 'fd' : 'bd'); // fascia
    s.block(mid, y0 - 0.15, k * (hz - o / 2 - 0.02), L, 0.02, o, trim, 'close', 'd'); // soffit
    s.block(mid, y0 - 0.0, k * (hz + 0.055), L, 0.1, 0.11, GUTTER, 'fine', k < 0 ? 'fud' : 'bud'); // gutter
  }
  if (hips.l || hips.r) for (const [on, ex, ix] of [[hips.l, lx, rl], [hips.r, rx, rr]] as const) {
    if (!on) continue;
    s.block(ex, y0 - 0.06, 0, 0.05, 0.2, 2 * hz, trim, 'fine', 'lrd');
    s.block(ex + Math.sign(ex) * 0.055, y0, 0, 0.11, 0.1, 2 * hz, GUTTER, 'fine', 'lrud');
    for (const k of [-1, 1]) hipTiles(s, [ex, y0, k * hz], [ix, top, 0], color);
  }
  s.block((rl + rr) / 2, top + 0.02, 0, rr - rl + 0.04, 0.13, 0.26, tint.set(color).multiplyScalar(0.72).getHex(), 'small', 'fbulr');
  return { eaveY: y0, eaveZ: -hz, rise: (top - y0) / hz };
}

/** Capping tiles down a hip. */
function hipTiles(s: Sheets, a: P, c: P, color: number): void {
  const w = 0.13;
  const dark = tint.set(color).multiplyScalar(0.74).getHex();
  const sx = Math.sign(c[0] - a[0]), sz = Math.sign(c[2] - a[2]);
  const l: P[] = [[a[0] + sx * w, a[1] + 0.02, a[2]], [a[0], a[1] + 0.1, a[2]], [c[0], c[1] + 0.09, c[2]], [c[0] + sx * w, c[1] + 0.02, c[2]]];
  const m: P[] = [[a[0], a[1] + 0.02, a[2] + sz * w], [a[0], a[1] + 0.1, a[2]], [c[0], c[1] + 0.09, c[2]], [c[0], c[1] + 0.02, c[2] + sz * w]];
  s.face(sx * sz > 0 ? l : [...l].reverse(), dark, 'fine');
  s.face(sx * sz > 0 ? [...m].reverse() : m, dark, 'fine');
}

/** A gable sticking out over a bay or a dormer: front face at `z0`, running back to `z1` into the roof. */
export function gablet(s: Sheets, x: number, y: number, w: number, rise: number, z0: number, z1: number, tile: number, wall: number, wallSkin: number, trim: number, draw: Draw = 'main'): void {
  const o = 0.16;
  const hw = w / 2 + o;
  const y0 = y - (o * rise) / (w / 2);
  const zf = z0 - 0.16;
  const top = y + rise;
  for (const k of [-1, 1]) {
    const f: P[] = [[x + k * hw, y0, zf], [x, top, zf], [x, top, z1], [x + k * hw, y0, z1]];
    s.face(k < 0 ? [...f].reverse() : f, tile, draw, SKIN.tile);
    const e: P[] = [[x + k * hw, y0 - 0.14, zf], [x + k * hw, y0 + 0.02, zf], [x, top + 0.03, zf], [x, top - 0.17, zf]];
    s.face(k > 0 ? e : [...e].reverse(), trim, 'small');
  }
  s.face([[x + w / 2, y, z0], [x - w / 2, y, z0], [x, top - 0.02, z0]], wall, draw, wallSkin);
}

/** A brick stack with a corbelled top and clay pots. */
export function chimney(s: Sheets, x: number, z: number, base: number, top: number, w: number, d: number, pots: number, color: number): void {
  const { b } = s;
  b.skin = SKIN.brick;
  b.box(x, (base + top) / 2, z, w, top - base, d, color);
  b.skin = 0;
  s.block(x, top - 0.22, z, w + 0.1, 0.1, d + 0.1, color, 'fine', ALL);
  s.block(x, top + 0.03, z, w + 0.16, 0.1, d + 0.16, STONE, 'fine', ALL);
  s.block(x, base + 0.62, z, w + 0.06, 0.08, d + 0.06, 0x6d6f72, 'fine', 'fblru'); // lead round its foot
  for (let i = 0; i < pots; i++) {
    const pz = z + (i - (pots - 1) / 2) * (d / pots);
    s.block(x, top + 0.26, pz, 0.2, 0.38, 0.2, i % 2 ? 0xa86a44 : 0x9a5a3a, 'fine', 'fblr');
    s.block(x, top + 0.47, pz, 0.25, 0.06, 0.25, 0x8a4f34, 'fine', ALL);
  }
}

/** A lean-to roof against a wall at z1, down to z0 (towards −z). */
export function leanTo(s: Sheets, x: number, w: number, z0: number, z1: number, y0: number, y1: number, tile: number, trim: number, draw: Draw = 'small', cheek = trim): void {
  const l = x - w / 2, r = x + w / 2;
  s.face([[r, y0, z0], [l, y0, z0], [l, y1, z1], [r, y1, z1]], tile, draw, SKIN.tile);
  s.face([[l, y0, z0], [r, y0, z0], [r, y0 - 0.01, z1], [l, y0 - 0.01, z1]], trim, 'fine');
  s.face([[l, y0, z0], [l, y0, z1], [l, y1, z1]], cheek, draw);
  s.face([[r, y0, z1], [r, y0, z0], [r, y1, z1]], cheek, draw);
  s.block(x, y0 - 0.05, z0 - 0.02, w + 0.04, 0.14, 0.05, trim, 'fine', 'fdlr');
}

/** A shed with a felt roof, its door facing −z. */
export function shed(s: Sheets, x: number, z: number, w: number, d: number, color: number): void {
  const { b } = s;
  const g = ground(b, x, z);
  b.skin = SKIN.board;
  b.box(x, g + 0.95, z, w, 1.9, d, color);
  b.skin = 0;
  for (const k of [-1, 1]) {
    const e: P[] = [[x + k * (w / 2 + 0.1), g + 1.84, z - d / 2 - 0.12], [x, g + 2.35, z - d / 2 - 0.12], [x, g + 2.35, z + d / 2 + 0.12], [x + k * (w / 2 + 0.1), g + 1.84, z + d / 2 + 0.12]];
    s.face(k < 0 ? [...e].reverse() : e, 0x3c3f41, 'main');
  }
  s.face([[x + w / 2, g + 1.88, z - d / 2], [x - w / 2, g + 1.88, z - d / 2], [x, g + 2.32, z - d / 2]], color, 'small', SKIN.board);
  s.face([[x - w / 2, g + 1.88, z + d / 2], [x + w / 2, g + 1.88, z + d / 2], [x, g + 2.32, z + d / 2]], color, 'small', SKIN.board);
  s.block(x - w * 0.12, g + 0.9, z - d / 2 - 0.02, 0.72, 1.72, 0.04, tint.set(color).multiplyScalar(0.8).getHex());
  s.block(x + w * 0.32, g + 1.25, z - d / 2 - 0.02, 0.4, 0.45, 0.04, GLASS);
}

/** What stands between two gardens. */
export type Boundary = 'boards' | 'panels' | 'wall' | 'hedge';

/**
 * A garden boundary along z or x at `at`, from `a` to `c`, `h` high, stepping
 * with the ground. Solid the same whichever it is.
 */
export function boundary(s: Sheets, along: 'x' | 'z', at: number, a: number, c: number, h: number, kind: Boundary, color: number, rand: () => number): void {
  const { b } = s;
  const len = c - a;
  const n = Math.max(1, Math.round(len / 1.9));
  const d = len / n;
  if (kind === 'hedge') {
    if (along === 'x') s.hedge(a, at, c, at, 0.5, h, 0x5f7d40, rand);
    else s.hedge(at, a, at, c, 0.5, h, 0x5f7d40, rand);
  }
  for (let i = 0; i < n; i++) {
    const m = a + d * (i + 0.5);
    const [x, z] = along === 'x' ? [m, at] : [at, m];
    const g = ground(b, x, z);
    const [sx, sz] = along === 'x' ? [d, 0.05] : [0.05, d];
    if (kind === 'hedge') {
      b.collider(x, g + h / 2, z, sx, h, sz);
      continue;
    }
    if (kind === 'wall') {
      b.skin = SKIN.brick;
      b.box(x, g + h / 2, z, along === 'x' ? d : 0.2, h, along === 'x' ? 0.2 : d, color);
      b.skin = 0;
      s.block(x, g + h + 0.035, z, along === 'x' ? d : 0.28, 0.07, along === 'x' ? 0.28 : d, STONE, 'small', 'fblru');
      continue;
    }
    const lean = (rand() - 0.5) * 0.05;
    b.skin = SKIN.board;
    b.box(x, g + 0.12 + (h - 0.12) / 2 + lean, z, sx, h - 0.12, sz, color);
    b.skin = 0;
    // A concrete gravel board at the foot, a post at the end, and a capping rail.
    s.block(x, g + 0.03, z, along === 'x' ? d : 0.06, 0.22, along === 'x' ? 0.06 : d, 0x9b978d, 'close', along === 'x' ? 'fb' : 'lr');
    const [px, pz] = along === 'x' ? [a + d * i, at] : [at, a + d * i];
    const post = kind === 'panels' ? 0xa5a197 : tint.set(color).multiplyScalar(0.75).getHex();
    s.block(px, ground(b, px, pz) + h / 2, pz, 0.11, h + 0.14, 0.11, post, 'fine', 'fblru');
    if (kind === 'panels') s.block(x, g + h + lean + 0.02, z, along === 'x' ? d : 0.09, 0.04, along === 'x' ? 0.09 : d, post, 'close', 'fblru');
    else for (const k of [0.45, 1.4]) if (h > 1.2) s.block(x + (along === 'z' ? 0.045 : 0), g + k, z + (along === 'x' ? 0.045 : 0), along === 'x' ? d : 0.05, 0.09, along === 'x' ? 0.05 : d, post, 'close', 'fblr');
  }
}
