import { Vector2, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three';
import { mulberry32 } from './builder';

/*
 * What houses are made of, close to: brickwork, roof tiles, pebble-dash and
 * timber boards, and the leaves of their hedges. Five small pictures in one stack, each repeating every
 * SKIN_M metres, worked out at the start. The buildings' shader (concrete.ts)
 * lays the right one over a surface by the `kind` its points carry, lined up
 * by where it is in the world, so walls that meet share their courses.
 */

/** What a wall is made of; 0 is plain. */
export const SKIN = { none: 0, brick: 1, tile: 2, render: 3, board: 4, leaf: 5 } as const;
/** Metres each picture covers. */
export const SKIN_M = 1.8;
const N = 512;
/** How light each comes to on average, and how much of it isn't joints. */
export const skinMeans = Array.from({ length: 5 }, () => new Vector2(0.5, 1));
let shared: DataArrayTexture | null = null;

/** Red and green: slope. Blue: light and dark. Alpha: 0 in the joints. */
export function skins(): DataArrayTexture {
  if (shared) return shared;
  const rand = mulberry32(1851);
  const px = new Uint8Array(N * N * 4 * 5);
  const grain = Float32Array.from({ length: N * N }, () => rand() - 0.5);
  const at = (a: Float32Array, x: number, y: number) => a[((y + N) % N) * N + ((x + N) % N)]!;
  // Coarser grain: the fine one averaged.
  const soft = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) s += at(grain, x + i * 2, y + j * 2);
    soft[y * N + x] = s / 6;
  }
  const smooth = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const lay = (layer: number, bump: number, f: (x: number, y: number, i: number) => [height: number, tone: number, joint: number]) => {
    const h = new Float32Array(N * N);
    const t = new Float32Array(N * N);
    const a = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      [h[i], t[i], a[i]] = f(x, y, i);
    }
    let st = 0, sa = 0;
    for (let i = 0; i < N * N; i++) {
      st += t[i]!;
      sa += a[i]!;
    }
    skinMeans[layer]!.set(st / N / N, sa / N / N);
    const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const o = (layer * N * N + i) * 4;
      px[o] = byte(0.5 - (at(h, x + 1, y) - at(h, x - 1, y)) * bump);
      px[o + 1] = byte(0.5 - (at(h, x, y + 1) - at(h, x, y - 1)) * bump);
      px[o + 2] = byte(t[i]!);
      px[o + 3] = byte(a[i]!);
    }
  };
  // Bricks: 24 courses, eight stretchers to a course, each its own shade, a few burnt ones.
  const shade = Float32Array.from({ length: 24 * 8 }, () => {
    const r = rand();
    return r < 0.07 ? 0.22 : r > 0.93 ? 0.72 : 0.42 + rand() * 0.18;
  });
  lay(0, 0.55, (x, y, i) => {
    const row = Math.floor((y / N) * 24);
    const fy = (y / N) * 24 - row;
    const u = ((x / N) * 8 + (row % 2) * 0.5) % 8;
    const col = Math.floor(u);
    const fx = u - col;
    const wob = soft[i]! * 0.02;
    const edge = Math.min(Math.min(fx, 1 - fx) * 3, Math.min(fy, 1 - fy)) + wob;
    const brick = smooth(0.05, 0.11, edge);
    return [brick + grain[i]! * 0.12, shade[row * 8 + col]! + soft[i]! * 0.14 + grain[i]! * 0.07 + (1 - brick) * 0.12, brick];
  });
  // Roof tiles: six courses of eight, each lapping the one below, so there's a step and a line of shade at its foot.
  const tile = Float32Array.from({ length: 6 * 8 }, () => 0.44 + rand() * 0.16);
  lay(1, 0.5, (x, y, i) => {
    const v = (y / N) * 6;
    const row = Math.floor(v);
    const fy = v - row;
    const u = ((x / N) * 8 + (row % 2) * 0.5) % 8;
    const col = Math.floor(u);
    const fx = u - col;
    const gap = smooth(0.02, 0.05, Math.min(fx, 1 - fx));
    const foot = smooth(0, 0.1, fy);
    // Thickest at its foot, with the tile above lying over its top.
    return [(1 - fy) * 0.9 * gap + soft[i]! * 0.12, (tile[row * 8 + col]! + soft[i]! * 0.12 + grain[i]! * 0.05) * (0.45 + 0.55 * foot) * (0.75 + 0.25 * gap), 1];
  });
  // Pebble-dash: grit, with faint runs where the rain comes down.
  lay(2, 0.42, (x, y, i) => {
    const run = at(soft, x, Math.floor(y / 40)) * 0.05;
    return [soft[i]! * 1.3 + grain[i]! * 0.6, 0.5 + soft[i]! * 0.12 + grain[i]! * 0.1 + run, 1];
  });
  // Boards, standing up: twelve, with grain along them.
  const board = Float32Array.from({ length: 12 }, () => 0.42 + rand() * 0.18);
  lay(3, 0.6, (x, y, i) => {
    const u = (x / N) * 12;
    const n = Math.floor(u);
    const f = u - n;
    const gap = smooth(0.02, 0.07, Math.min(f, 1 - f));
    const along = at(grain, x, Math.floor(y / 23) * 7 + n * 31) * 0.5 + at(grain, x, Math.floor(y / 71) * 3) * 0.5;
    return [gap + along * 0.12, board[n]! + along * 0.2 + soft[i]! * 0.06, gap];
  });
  // Leaves: overlapping ones thrown down at random, light on top and dark in the gaps between.
  const lh = new Float32Array(N * N);
  const lt = new Float32Array(N * N).fill(0.16);
  for (let k = 0; k < 5200; k++) {
    const cx = rand() * N, cy = rand() * N, a = rand() * Math.PI * 2;
    const len = 9 + rand() * 7, wide = len * (0.42 + rand() * 0.16);
    const up = k / 5200;
    const tone = 0.2 + up * 0.36 + rand() * 0.2;
    const c = Math.cos(a), s = Math.sin(a);
    for (let y = -16; y <= 16; y++) for (let x = -16; x <= 16; x++) {
      const u = (x * c + y * s) / len, w = (y * c - x * s) / wide;
      const edge = Math.abs(w) - (1 - u * u);
      if (Math.abs(u) > 1 || edge > 0) continue;
      const i = ((Math.floor(cy + y) + N) % N) * N + ((Math.floor(cx + x) + N) % N);
      lh[i] = up * 0.7 + (1 - Math.abs(w)) * 0.35;
      lt[i] = tone + w * 0.07 - (Math.abs(w) < 0.12 ? 0.05 : 0);
    }
  }
  lay(4, 0.8, (_x, _y, i) => [lh[i]!, lt[i]!, 1]);
  shared = new DataArrayTexture(px, N, N, 5);
  shared.format = RGBAFormat;
  shared.colorSpace = NoColorSpace;
  shared.wrapS = shared.wrapT = RepeatWrapping;
  shared.magFilter = LinearFilter;
  shared.minFilter = LinearMipmapLinearFilter;
  shared.generateMipmaps = true;
  shared.needsUpdate = true;
  return shared;
}
