import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
import { dice } from './sculpt';

/** Race for Slips's colours: one identity for the track, the title, the display and the results. */
export const INK = 0x0b0d12;
export const BONE = 0xf3efe4;
export const LIFE = 0x35ff8a;
export const BLOOD = 0xff2b3d;
export const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}
function finish(c: HTMLCanvasElement, colour: boolean, repeat = true): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

/** Tarmac's makings: grit (red), soft blotches (green), cracks (blue). Tiles without a seam. */
export function gritTexture(): CanvasTexture {
  const n = 512;
  const [c, g] = canvas(n, n);
  const r = dice(4711);
  const img = g.createImageData(n, n);
  const soft = (cells: number) => {
    const grid = Array.from({ length: cells * cells }, () => r());
    return (x: number, y: number) => {
      const fx = (x / n) * cells;
      const fy = (y / n) * cells;
      const i = Math.floor(fx);
      const j = Math.floor(fy);
      const u = fx - i;
      const v = fy - j;
      const a = u * u * (3 - 2 * u);
      const b = v * v * (3 - 2 * v);
      const at = (p: number, q: number) => grid[(q % cells) * cells + (p % cells)]!;
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const [s4, s9, s21, s64] = [soft(4), soft(9), soft(21), soft(64)] as const;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const stone = r();
      img.data[i] = 255 * Math.min(1, 0.32 + 0.3 * s64(x, y) + (stone > 0.93 ? 0.45 : stone * 0.22));
      img.data[i + 1] = 255 * (0.5 * s4(x, y) + 0.3 * s9(x, y) + 0.2 * s21(x, y));
      img.data[i + 2] = 0;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  for (let k = 0; k < 13; k++) {
    let x = r() * n;
    let y = r() * n;
    let a = r() * 7;
    const pts: [number, number][] = [[x, y]];
    for (let i = 0; i < 26; i++) {
      a += (r() - 0.5) * 1.3;
      x += Math.cos(a) * 9;
      y += Math.sin(a) * 9;
      pts.push([x, y]);
    }
    for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) {
      g.beginPath();
      pts.forEach(([px, py]) => g.lineTo(px + ox, py + oy));
      g.strokeStyle = 'rgb(0,0,255)';
      g.lineWidth = 1.6 + r() * 0.01;
      g.stroke();
    }
  }
  return finish(c, false);
}

/** Mown grass, seen from a car: clumps, stripes of the mower and a few bald bits; no single blades. */
export function groundTexture(): CanvasTexture {
  const n = 512;
  const [c, g] = canvas(n, n);
  const r = dice(99);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, n, n);
  for (let k = 0; k < 9000; k++) {
    const x = r() * n;
    const y = r() * n;
    const s = 1 + r() * 3.4;
    const v = 96 + r() * 74;
    g.fillStyle = `rgba(${v},${v},${v * 0.9},0.4)`;
    for (const ox of [-n, 0, n]) if (x + ox > -8 && x + ox < n + 8) g.fillRect(x + ox, y, s * 0.7, s * 1.7);
  }
  return finish(c, false);
}

/** How many strips the barrier sheet has, and which is which. */
export const STRIP = { sponsorsA: 0, sponsorsB: 1, pulse: 2, arrowR: 3, arrowL: 4, concrete: 5, steel: 6, hazard: 7 } as const;
export const STRIPS = 8;
/** Metres of barrier each strip covers before it repeats. */
export const STRIP_M = 32;

const NAMES_A = [
  ['ADRENAL', '#ff2b3d', '#ffffff', 'ENERGY'],
  ['KRANK', '#0b0d12', '#f5c518', 'MOTOR OIL'],
  ['PNKY', '#f4f4f2', '#0a0a0b', 'ESPORTS'],
  ['VOLTAIC', '#1746ff', '#ffffff', 'BATTERIES'],
] as const;
const NAMES_B = [
  ['GRIPWELL', '#f5c518', '#0b0d12', 'TYRES'],
  ['SECOND WIND', '#12a86b', '#ffffff', 'TURBOS'],
  ['HALCYON', '#ffffff', '#6a1fd0', 'AUDIO'],
  ['PNKY', '#0a0a0b', '#f4f4f2', 'ESPORTS'],
] as const;

/**
 * The PNKY esports team's name. The letters are outlines taken from Archivo
 * Expanded (Omnibus-Type, SIL Open Font Licence), 100 tall: each one's width,
 * its outer edge, then any hole in it.
 */
type Letter = { readonly w: number; readonly rings: readonly (readonly (readonly [number, number])[])[] };
const BIG: Record<string, Letter> = {
  P: { w: 111.8, rings: [[[0, 100], [0, -0.3], [78.7, -0.3], [82.5, -0.1], [86.2, 0.5], [89.6, 1.3], [92.9, 2.6], [96, 4.1], [98.9, 6], [101.5, 8.2], [103.8, 10.6], [105.9, 13.3], [107.7, 16.3], [109.2, 19.5], [110.3, 22.9], [111.2, 26.5], [111.7, 30.3], [111.8, 34.2], [111.7, 38.3], [111.1, 42.1], [110.3, 45.7], [109.1, 49.2], [107.6, 52.4], [105.8, 55.4], [103.7, 58.2], [101.3, 60.6], [98.7, 62.8], [95.8, 64.7], [92.7, 66.2], [89.4, 67.4], [86, 68.3], [82.3, 68.8], [78.5, 69], [32.2, 69], [32.2, 100]], [[32.2, 45.8], [69.5, 45.8], [71.9, 45.7], [74, 45.3], [75.8, 44.8], [77.4, 43.9], [78.8, 42.9], [79.9, 41.6], [80.8, 40.1], [81.4, 38.4], [81.8, 36.5], [81.9, 34.4], [81.9, 32.9], [81.7, 31.6], [81.4, 30.3], [81, 29.1], [80.5, 28.1], [79.9, 27.1], [79.2, 26.3], [78.3, 25.5], [77.4, 24.8], [76.3, 24.2], [75.2, 23.8], [73.9, 23.4], [72.6, 23.1], [71.1, 23], [69.5, 22.9], [32.2, 22.9]]] },
  N: { w: 121.7, rings: [[[0, 100], [0, -0.3], [28.5, -0.3], [79.5, 44.5], [80, 45], [80.5, 45.5], [81.1, 46], [81.8, 46.6], [82.5, 47.3], [83.3, 48.1], [84, 48.8], [84.8, 49.6], [85.6, 50.3], [86.4, 51.1], [87.2, 51.9], [88, 52.6], [88.7, 53.3], [89.4, 54], [90.1, 54.7], [91.5, 54.7], [91.5, 53.7], [91.4, 52.6], [91.4, 51.3], [91.4, 50], [91.4, 48.6], [91.4, 47.1], [91.3, 45.7], [91.3, 44.3], [91.3, 43], [91.3, 41.7], [91.3, -0.3], [121.7, -0.3], [121.7, 100], [93.6, 100], [44.3, 56.7], [43, 55.6], [41.6, 54.4], [40.2, 53.1], [38.8, 51.8], [37.4, 50.4], [36, 49.1], [34.7, 47.9], [33.5, 46.7], [32.4, 45.7], [31.5, 44.8], [30.3, 44.8], [30.3, 45.7], [30.3, 46.7], [30.3, 47.9], [30.3, 49.3], [30.3, 50.8], [30.4, 52.4], [30.4, 54.1], [30.4, 55.8], [30.4, 57.5], [30.4, 59.2], [30.4, 100]]] },
  K: { w: 125.8, rings: [[[0, 100], [0, -0.3], [32.2, -0.3], [32.2, 46.7], [84.3, -0.3], [124.7, -0.3], [79.4, 40.9], [125.8, 100], [86.1, 100], [55.7, 60.2], [32.2, 79.3], [32.2, 100]]] },
  Y: { w: 131.6, rings: [[[49.7, 100], [49.7, 60.2], [0, -0.3], [37.9, -0.3], [65.9, 35.8], [67.1, 35.8], [95.3, -0.3], [131.6, -0.3], [81.9, 60.2], [81.9, 100]]] },
};
const SMALL: Record<string, Letter> = {
  E: { w: 103.7, rings: [[[0, 100], [0, -0.2], [102.6, -0.2], [102.6, 19.7], [25.2, 19.7], [25.2, 39.3], [93.6, 39.3], [93.6, 58.9], [25.2, 58.9], [25.2, 80.1], [103.7, 80.1], [103.7, 100]]] },
  S: { w: 109.5, rings: [[[56, 101.7], [51.3, 101.7], [46.8, 101.5], [42.4, 101.3], [38.2, 100.9], [34, 100.4], [30.1, 99.7], [26.3, 98.9], [22.7, 97.9], [19.4, 96.7], [16.2, 95.3], [13.2, 93.8], [10.6, 92], [8.2, 89.9], [6.1, 87.7], [4.2, 85.2], [2.7, 82.5], [1.5, 79.4], [0.7, 76.1], [0.2, 72.5], [0, 68.7], [0, 67.9], [0, 67.8], [0, 67.6], [0.1, 67.5], [0.1, 67.3], [0.1, 67.2], [24.8, 67.2], [24.7, 67.4], [24.7, 67.7], [24.7, 68], [24.6, 68.2], [24.6, 68.5], [24.6, 68.8], [24.6, 69.1], [24.6, 69.4], [24.6, 69.8], [24.6, 70.1], [24.8, 71.9], [25.2, 73.4], [25.9, 74.9], [27, 76.2], [28.3, 77.3], [29.9, 78.4], [31.7, 79.3], [33.8, 80], [36.2, 80.7], [38.8, 81.3], [41.6, 81.7], [44.6, 82.1], [47.8, 82.3], [51.2, 82.5], [54.8, 82.5], [56.4, 82.5], [58, 82.5], [59.6, 82.4], [61.2, 82.3], [62.8, 82.2], [64.3, 82.1], [65.9, 81.9], [67.5, 81.7], [69, 81.5], [70.5, 81.3], [71.9, 81], [73.3, 80.7], [74.7, 80.3], [75.9, 79.9], [77.1, 79.4], [78.2, 79], [79.3, 78.4], [80.2, 77.8], [81, 77.2], [81.8, 76.5], [82.4, 75.7], [82.9, 74.9], [83.2, 74], [83.5, 73.1], [83.5, 72.2], [83.4, 70.8], [83, 69.6], [82.3, 68.5], [81.3, 67.4], [80.1, 66.5], [78.6, 65.7], [77, 65], [75.2, 64.3], [73.1, 63.7], [70.9, 63.1], [68.6, 62.6], [66.1, 62.1], [63.5, 61.7], [60.8, 61.3], [57.9, 60.9], [55, 60.5], [52.1, 60.1], [49.1, 59.6], [46.1, 59.2], [43, 58.7], [39.9, 58.1], [36.9, 57.5], [33.9, 56.9], [31, 56.1], [28.1, 55.3], [25.2, 54.4], [22.5, 53.4], [19.9, 52.3], [17.4, 51.1], [15.1, 49.8], [12.9, 48.3], [10.9, 46.7], [9, 45], [7.4, 43], [5.9, 41], [4.7, 38.7], [3.7, 36.3], [3, 33.6], [2.6, 30.7], [2.5, 27.7], [2.6, 24.9], [3.1, 22.1], [3.8, 19.6], [4.8, 17.2], [6.1, 14.9], [7.7, 12.7], [9.6, 10.7], [11.7, 8.9], [14, 7.1], [16.6, 5.5], [19.5, 4.1], [22.6, 2.8], [25.9, 1.7], [29.4, 0.7], [33.2, -0.1], [37.1, -0.7], [41.3, -1.2], [45.7, -1.6], [50.2, -1.8], [55, -1.9], [59.7, -1.8], [64.3, -1.6], [68.7, -1.2], [72.8, -0.6], [76.7, 0.1], [80.3, 0.9], [83.8, 1.9], [87, 3.1], [89.9, 4.3], [92.6, 5.8], [95.1, 7.3], [97.3, 9], [99.3, 10.8], [101, 12.8], [102.4, 14.9], [103.6, 17.2], [104.5, 19.6], [105.2, 22.1], [105.6, 24.7], [105.7, 27.4], [105.7, 29.6], [81.2, 29.6], [81.2, 28], [81.1, 26.7], [80.7, 25.6], [80.1, 24.4], [79.2, 23.4], [78.1, 22.4], [76.7, 21.5], [75.2, 20.6], [73.4, 19.8], [71.5, 19.1], [69.3, 18.5], [67, 18], [64.5, 17.6], [61.9, 17.3], [59.2, 17.1], [56.3, 17.1], [52.5, 17.1], [49, 17.3], [45.9, 17.5], [43, 17.8], [40.4, 18.3], [38.1, 18.8], [36, 19.4], [34.2, 20.1], [32.6, 20.8], [31.3, 21.6], [30.3, 22.5], [29.5, 23.4], [28.9, 24.3], [28.5, 25.3], [28.4, 26.2], [28.6, 27.5], [29, 28.6], [29.7, 29.6], [30.6, 30.5], [31.9, 31.3], [33.3, 32.1], [35, 32.7], [36.8, 33.4], [38.8, 33.9], [41, 34.4], [43.4, 34.9], [45.9, 35.3], [48.5, 35.7], [51.2, 36.1], [54, 36.5], [56.9, 36.9], [59.9, 37.3], [62.9, 37.8], [65.9, 38.3], [69, 38.8], [72, 39.3], [75, 39.9], [78, 40.6], [81, 41.3], [83.9, 42.1], [86.7, 42.9], [89.4, 43.9], [92, 45], [94.5, 46.2], [96.9, 47.5], [99.1, 49], [101.1, 50.6], [102.9, 52.3], [104.6, 54.2], [106, 56.2], [107.3, 58.4], [108.2, 60.7], [108.9, 63.3], [109.3, 66.1], [109.5, 69.1], [109.2, 73.6], [108.4, 77.8], [107, 81.6], [105.1, 85], [102.6, 88.1], [99.7, 90.8], [96.3, 93.3], [92.5, 95.3], [88.3, 97.1], [83.7, 98.5], [78.8, 99.7], [73.5, 100.6], [68, 101.2], [62.1, 101.6]]] },
  P: { w: 107.5, rings: [[[0, 100], [0, -0.2], [75, -0.2], [78.8, -0], [82.5, 0.5], [85.9, 1.4], [89.1, 2.6], [92.1, 4.1], [94.9, 5.9], [97.4, 8], [99.7, 10.4], [101.7, 13], [103.5, 15.9], [104.9, 18.9], [106.1, 22.2], [106.9, 25.7], [107.4, 29.3], [107.5, 33.1], [107.4, 36.9], [106.9, 40.6], [106, 44], [104.9, 47.3], [103.4, 50.5], [101.6, 53.4], [99.6, 56], [97.3, 58.4], [94.7, 60.5], [91.9, 62.4], [88.8, 63.9], [85.5, 65.1], [82.1, 65.9], [78.4, 66.4], [74.6, 66.6], [25.2, 66.6], [25.2, 100]], [[25.2, 46.7], [67.6, 46.7], [70.4, 46.6], [72.9, 46.1], [75.1, 45.4], [77.1, 44.4], [78.8, 43.2], [80.2, 41.6], [81.3, 39.9], [82.1, 37.9], [82.6, 35.7], [82.7, 33.3], [82.7, 31.6], [82.5, 30], [82.1, 28.6], [81.6, 27.2], [81, 26], [80.2, 24.8], [79.3, 23.8], [78.3, 22.9], [77.1, 22], [75.9, 21.3], [74.4, 20.8], [72.9, 20.3], [71.3, 20], [69.5, 19.8], [67.6, 19.7], [25.2, 19.7]]] },
  O: { w: 129.9, rings: [[[64.9, 101.7], [57.1, 101.5], [49.8, 100.8], [42.9, 99.6], [36.4, 97.8], [30.3, 95.7], [24.8, 93], [19.7, 89.9], [15.3, 86.4], [11.3, 82.4], [7.9, 78], [5, 73.1], [2.8, 67.9], [1.3, 62.3], [0.3, 56.3], [0, 49.9], [0.3, 43.5], [1.3, 37.5], [2.8, 31.8], [5, 26.6], [7.9, 21.8], [11.3, 17.4], [15.3, 13.4], [19.7, 9.9], [24.8, 6.8], [30.3, 4.2], [36.4, 2], [42.9, 0.3], [49.8, -1], [57.1, -1.7], [64.9, -1.9], [72.8, -1.7], [80.2, -1], [87.1, 0.3], [93.6, 2], [99.6, 4.2], [105.2, 6.8], [110.2, 9.9], [114.7, 13.4], [118.6, 17.4], [122.1, 21.8], [124.9, 26.6], [127.1, 31.8], [128.7, 37.5], [129.6, 43.5], [129.9, 49.9], [129.6, 56.3], [128.7, 62.3], [127.1, 67.9], [124.9, 73.1], [122.1, 78], [118.6, 82.4], [114.7, 86.4], [110.2, 89.9], [105.2, 93], [99.6, 95.7], [93.6, 97.8], [87.1, 99.6], [80.2, 100.8], [72.8, 101.5]], [[65, 81.8], [68.3, 81.8], [71.6, 81.5], [74.7, 81.1], [77.8, 80.6], [80.7, 79.8], [83.4, 79], [86.1, 78], [88.6, 76.8], [90.9, 75.5], [93.1, 74], [95.1, 72.4], [96.9, 70.7], [98.5, 68.8], [99.9, 66.7], [101.2, 64.5], [102.2, 62.2], [103.1, 59.7], [103.6, 57.1], [104, 54.3], [104.1, 51.5], [104.1, 48.1], [104, 45.2], [103.6, 42.5], [103.1, 39.9], [102.2, 37.4], [101.2, 35.1], [99.9, 32.9], [98.5, 30.9], [96.9, 29], [95.1, 27.3], [93.1, 25.7], [90.9, 24.2], [88.6, 22.9], [86.1, 21.8], [83.4, 20.8], [80.7, 19.9], [77.8, 19.2], [74.7, 18.7], [71.6, 18.3], [68.3, 18.1], [65, 18], [61.6, 18.1], [58.3, 18.3], [55.2, 18.7], [52.2, 19.2], [49.3, 19.9], [46.5, 20.8], [43.9, 21.8], [41.4, 22.9], [39.1, 24.2], [36.9, 25.7], [34.9, 27.3], [33.1, 29], [31.5, 30.9], [30, 32.9], [28.8, 35.1], [27.8, 37.4], [27, 39.9], [26.4, 42.5], [26.1, 45.2], [26, 48.1], [26, 51.5], [26.1, 54.3], [26.4, 57.1], [27, 59.7], [27.8, 62.2], [28.8, 64.5], [30, 66.7], [31.5, 68.8], [33.1, 70.7], [34.9, 72.4], [36.9, 74], [39.1, 75.5], [41.4, 76.8], [43.9, 78], [46.5, 79], [49.3, 79.8], [52.2, 80.6], [55.2, 81.1], [58.3, 81.5], [61.6, 81.8]]] },
  R: { w: 114.9, rings: [[[0, 100], [0, -0.2], [80.9, -0.2], [85.1, -0], [88.9, 0.5], [92.5, 1.4], [95.7, 2.6], [98.7, 4.2], [101.3, 6.1], [103.6, 8.2], [105.7, 10.5], [107.5, 13], [109, 15.8], [110.3, 18.7], [111.2, 21.7], [111.9, 24.9], [112.3, 28.2], [112.5, 31.6], [112.3, 35.2], [111.8, 38.7], [110.8, 42.1], [109.6, 45.3], [107.9, 48.5], [105.9, 51.5], [103.5, 54.2], [100.7, 56.7], [97.5, 58.8], [94, 60.8], [114.9, 100], [86.6, 100], [68.9, 65.2], [25.2, 65.2], [25.2, 100]], [[25.2, 45.4], [73.4, 45.4], [75.8, 45.3], [78, 44.9], [79.9, 44.1], [81.6, 43.1], [83.2, 41.8], [84.4, 40.2], [85.4, 38.4], [86.1, 36.5], [86.5, 34.4], [86.7, 32.2], [86.6, 30.6], [86.4, 29.2], [86.1, 27.8], [85.7, 26.6], [85.1, 25.4], [84.5, 24.3], [83.7, 23.4], [82.8, 22.5], [81.8, 21.8], [80.6, 21.2], [79.4, 20.6], [78, 20.2], [76.6, 20], [75, 19.8], [73.4, 19.7], [25.2, 19.7]]] },
  T: { w: 113.3, rings: [[[44, 100], [44, 21.1], [0, 21.1], [0, -0.2], [113.3, -0.2], [113.3, 21.1], [69.2, 21.1], [69.2, 100]]] },
};
/** Space between one letter and the next; diagonals sit closer, so the gaps look even. */
const GAPS = [13, 15, 4];
export const PNKY: readonly { x: number; rings: Letter['rings'] }[] = [];
export const PNKY_W = (() => {
  let x = 0;
  [...'PNKY'].forEach((c, i) => {
    (PNKY as { x: number; rings: Letter['rings'] }[]).push({ x, rings: BIG[c]!.rings });
    x += BIG[c]!.w + (GAPS[i] ?? 0);
  });
  return x;
})();
function letter(g: CanvasRenderingContext2D, x: number, rings: Letter['rings']): void {
  g.beginPath();
  for (const ring of rings) {
    ring.forEach(([a, b], i) => (i ? g.lineTo(x + a, b) : g.moveTo(x + a, b)));
    g.closePath();
  }
  g.fill('evenodd');
}
/** ESPORTS, starting at x, its middle at y, `h` tall, spread to `w` wide. */
export function esports(g: CanvasRenderingContext2D, x: number, y: number, h: number, w: number, colour: string): void {
  const word = [...'ESPORTS'];
  const k = h / 100;
  const gap = (w / k - word.reduce((a, c) => a + SMALL[c]!.w, 0)) / (word.length - 1);
  g.save();
  g.translate(x, y - h / 2);
  g.scale(k, k);
  g.fillStyle = colour;
  let at = 0;
  for (const c of word) {
    letter(g, at, SMALL[c]!.rings);
    at += SMALL[c]!.w + gap;
  }
  g.restore();
}
/** The wordmark, its middle at (x, y), `h` tall; `under` puts ESPORTS on a line beneath, as wide as the name. */
export function pnky(g: CanvasRenderingContext2D, x: number, y: number, h: number, colour: string, under = false): void {
  const k = h / 100;
  const left = x - (PNKY_W * k) / 2;
  const top = y - h / 2 - (under ? h * 0.24 : 0);
  g.save();
  g.translate(left, top);
  g.scale(k, k);
  g.fillStyle = colour;
  for (const l of PNKY) letter(g, l.x, l.rings);
  g.restore();
  if (under) esports(g, left, top + h * 1.42, h * 0.2, PNKY_W * k, colour);
}

/** A heartbeat trace from (x0, y) to x1, `h` tall. */
export function trace(g: CanvasRenderingContext2D, x0: number, x1: number, y: number, h: number): void {
  const w = x1 - x0;
  const beat: [number, number][] = [[0, 0], [0.3, 0], [0.36, -0.12], [0.41, 0], [0.45, 0.14], [0.5, -1], [0.55, 0.52], [0.59, 0], [0.68, 0], [0.74, -0.2], [0.8, 0], [1, 0]];
  g.beginPath();
  beat.forEach(([a, b]) => g.lineTo(x0 + a * w, y + b * h));
  g.stroke();
}

/** Every barrier's face on one sheet: invented sponsors, the pulse, corner arrows, plain concrete and steel. */
export function wallSheet(): CanvasTexture {
  const W = 4096;
  const H = 1024;
  const row = H / STRIPS;
  const [c, g] = canvas(W, H);
  const r = dice(31337);
  g.textBaseline = 'middle';
  const inRow = (i: number, draw: () => void) => {
    g.save();
    g.beginPath();
    g.rect(0, i * row, W, row);
    g.clip();
    g.translate(0, i * row);
    draw();
    g.restore();
  };
  const grime = (dark: number) => {
    // Weather: streaks down from the top edge, tyre scuffs along the bottom.
    for (let k = 0; k < 260; k++) {
      const x = r() * W;
      const h = row * (0.2 + r() * 0.7);
      const l = g.createLinearGradient(0, 0, 0, h);
      l.addColorStop(0, `rgba(20,18,16,${dark * (0.4 + r() * 0.6)})`);
      l.addColorStop(1, 'rgba(20,18,16,0)');
      g.fillStyle = l;
      g.fillRect(x, 0, 2 + r() * 9, h);
    }
    for (let k = 0; k < 90; k++) {
      g.strokeStyle = `rgba(12,11,11,${0.12 + r() * 0.35})`;
      g.lineWidth = 2 + r() * 6;
      const x = r() * W;
      const y = row * (0.55 + r() * 0.4);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 60 + r() * 120, y + (r() - 0.5) * 12, x + 150 + r() * 300, y + (r() - 0.5) * 16);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (let x = 0; x < W; x += W / 8) g.fillRect(x - 2, 0, 4, row);
  };
  const board = (names: typeof NAMES_A | typeof NAMES_B) => () => {
    const w = W / names.length;
    names.forEach(([name, back, front, what], i) => {
      g.fillStyle = back;
      g.fillRect(i * w, 0, w, row);
      if (name === 'PNKY') {
        // Plain and clean: just the name.
        pnky(g, i * w + w * 0.37, row * 0.5, row * 0.6, front);
        g.fillStyle = front;
        g.fillRect(i * w + w * 0.62, row * 0.2, 3, row * 0.6);
        esports(g, i * w + w * 0.66, row * 0.5, row * 0.2, w * 0.24, front);
        return;
      }
      g.fillStyle = front;
      g.globalAlpha = 0.16;
      for (let k = 0; k < 7; k++) {
        g.beginPath();
        g.moveTo(i * w + k * 34, 0);
        g.lineTo(i * w + k * 34 + 18, 0);
        g.lineTo(i * w + k * 34 - 34, row);
        g.lineTo(i * w + k * 34 - 52, row);
        g.fill();
      }
      g.globalAlpha = 1;
      g.textAlign = 'center';
      g.font = `italic 900 ${row * 0.74}px 'Raj', 'Arial Black', sans-serif`;
      g.fillText(name, i * w + w * 0.44, row * 0.54, w * 0.6);
      g.font = `700 ${row * 0.27}px 'Raj', sans-serif`;
      g.fillText(what, i * w + w * 0.86, row * 0.54, w * 0.22);
    });
    grime(0.3);
  };
  inRow(STRIP.sponsorsA, board(NAMES_A));
  inRow(STRIP.sponsorsB, board(NAMES_B));
  inRow(STRIP.pulse, () => {
    g.fillStyle = css(INK);
    g.fillRect(0, 0, W, row);
    g.lineJoin = 'round';
    for (let k = 0; k < 4; k++) {
      const x = (k * W) / 4;
      g.strokeStyle = 'rgba(53,255,138,0.25)';
      g.lineWidth = 16;
      trace(g, x, x + W / 4, row * 0.62, row * 0.44);
      g.strokeStyle = css(LIFE);
      g.lineWidth = 6;
      trace(g, x, x + W / 4, row * 0.62, row * 0.44);
      g.fillStyle = css(BONE);
      g.font = `italic 900 ${row * 0.42}px 'Raj', 'Arial Black', sans-serif`;
      g.textAlign = 'left';
      g.fillText(k % 2 ? 'RACE FOR SLIPS' : 'WINNER TAKES ALL', x + 26, row * 0.32, W / 9);
    }
    grime(0.2);
  });
  for (const [i, dir] of [[STRIP.arrowR, 1], [STRIP.arrowL, -1]] as const) {
    inRow(i, () => {
      g.fillStyle = css(BLOOD);
      g.fillRect(0, 0, W, row);
      g.fillStyle = '#ffffff';
      const w = W / 16;
      for (let k = 0; k < 16; k++) {
        const x = k * w + w * 0.2;
        const at = (u: number) => x + (dir > 0 ? u : 1 - u) * w * 0.62;
        g.beginPath();
        g.moveTo(at(0), row * 0.1);
        g.lineTo(at(0.5), row * 0.1);
        g.lineTo(at(1), row * 0.5);
        g.lineTo(at(0.5), row * 0.9);
        g.lineTo(at(0), row * 0.9);
        g.lineTo(at(0.5), row * 0.5);
        g.fill();
      }
      grime(0.25);
    });
  }
  inRow(STRIP.concrete, () => {
    g.fillStyle = '#a7a39a';
    g.fillRect(0, 0, W, row);
    for (let k = 0; k < 2600; k++) {
      const v = 120 + r() * 70;
      g.fillStyle = `rgba(${v},${v * 0.98},${v * 0.94},0.35)`;
      g.fillRect(r() * W, r() * row, 2 + r() * 26, 1 + r() * 5);
    }
    // A band of red and white along the top.
    const b = W / 32;
    for (let k = 0; k < 32; k++) {
      g.fillStyle = k % 2 ? '#e8e4da' : '#c4222e';
      g.fillRect(k * b, 0, b, row * 0.3);
    }
    grime(0.5);
  });
  inRow(STRIP.steel, () => {
    // Three rolled rails, light catching each one's shoulder.
    for (let k = 0; k < 3; k++) {
      const y = (k * row) / 3;
      const l = g.createLinearGradient(0, y, 0, y + row / 3);
      l.addColorStop(0, '#2a2d31');
      l.addColorStop(0.12, '#c9ced3');
      l.addColorStop(0.32, '#8d949a');
      l.addColorStop(0.5, '#4b5056');
      l.addColorStop(0.66, '#b4babf');
      l.addColorStop(0.9, '#6c7278');
      l.addColorStop(1, '#16181a');
      g.fillStyle = l;
      g.fillRect(0, y, W, row / 3);
    }
    g.fillStyle = '#23262a';
    for (let x = 0; x < W; x += W / 16) for (let k = 0; k < 3; k++) for (const o of [0.3, 0.68]) {
      g.beginPath();
      g.arc(x + 12, ((k + o) * row) / 3, 3.4, 0, 7);
      g.fill();
    }
    grime(0.3);
  });
  inRow(STRIP.hazard, () => {
    g.fillStyle = '#f2b90f';
    g.fillRect(0, 0, W, row);
    g.fillStyle = '#121315';
    const w = W / 40;
    for (let k = -2; k < 42; k++) {
      g.beginPath();
      g.moveTo(k * w, row);
      g.lineTo(k * w + w / 2, row);
      g.lineTo(k * w + w / 2 + row, 0);
      g.lineTo(k * w + row, 0);
      g.fill();
    }
    grime(0.4);
  });
  return finish(c, true);
}

/** Chain-link, thick enough not to shimmer. */
export function fenceTexture(): CanvasTexture {
  const n = 128;
  const [c, g] = canvas(n, n);
  g.strokeStyle = 'rgba(178,186,196,0.95)';
  g.lineWidth = 5;
  for (let k = -n; k <= n * 2; k += 32) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k + n, n);
    g.moveTo(k + n, 0);
    g.lineTo(k, n);
    g.stroke();
  }
  return finish(c, true);
}

/** People in the stands: eight of them, sat, stood and arms up, white where their clothes take a colour. */
export const FANS = 8;
export function crowdTexture(): CanvasTexture {
  const w = 64;
  const h = 128;
  const [c, g] = canvas(w * FANS, h);
  const skin = ['#e0b08c', '#8a5a3c', '#c98f6a', '#f0c8a8', '#5f3d2a', '#d9a07a', '#b57a55', '#edbd98'];
  const hair = ['#2a1c14', '#111111', '#5a3b22', '#a87b3f', '#0d0d0d', '#6b2f1c', '#1d1712', '#c9b083'];
  for (let i = 0; i < FANS; i++) {
    g.save();
    g.translate(i * w, 0);
    const up = i % 4 === 1 || i % 4 === 2;
    g.lineCap = 'round';
    // Arms (sleeves take the shirt's colour).
    g.strokeStyle = '#d6d6d6';
    g.lineWidth = 11;
    g.beginPath();
    if (up) {
      g.moveTo(17, 62);
      g.lineTo(9, 26);
      if (i % 4 === 2) {
        g.moveTo(47, 62);
        g.lineTo(55, 26);
      } else {
        g.moveTo(47, 62);
        g.lineTo(54, 90);
      }
    } else {
      g.moveTo(17, 62);
      g.lineTo(11, 92);
      g.moveTo(47, 62);
      g.lineTo(53, 92);
    }
    g.stroke();
    g.fillStyle = skin[i]!;
    const hand = (x: number, y: number) => {
      g.beginPath();
      g.arc(x, y, 6, 0, 7);
      g.fill();
    };
    if (up) hand(9, 20);
    if (i % 4 === 2) hand(55, 20);
    // Body.
    const l = g.createLinearGradient(0, 50, 0, 128);
    l.addColorStop(0, '#ffffff');
    l.addColorStop(1, '#8c8c8c');
    g.fillStyle = l;
    g.beginPath();
    g.roundRect(14, 50, 36, 80, 11);
    g.fill();
    // Head.
    g.fillStyle = skin[i]!;
    g.fillRect(27, 42, 10, 12);
    g.beginPath();
    g.ellipse(32, 34, 11, 13, 0, 0, 7);
    g.fill();
    g.fillStyle = i === 5 ? '#c4222e' : hair[i]!;
    g.beginPath();
    g.ellipse(32, 27, 12, 9, 0, Math.PI, 0);
    g.fill();
    if (i === 5) g.fillRect(20, 26, 30, 4);
    g.restore();
  }
  const t = finish(c, true, false);
  return t;
}

/** Big lettering on a board. */
export function sign(lines: readonly { text: string; size: number; colour?: string; y: number }[], w: number, h: number, back = css(INK), frame = css(LIFE)): CanvasTexture {
  const [c, g] = canvas(w, h);
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = frame;
  g.lineWidth = Math.max(4, h * 0.035);
  g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const l of lines) {
    g.font = `400 ${l.size * h}px 'Bebas', 'Raj', sans-serif`;
    g.fillStyle = l.colour ?? css(BONE);
    g.fillText(l.text, w / 2, l.y * h, w * 0.9);
  }
  return finish(c, true, false);
}

/** A soft round glow. */
export function glowTexture(): CanvasTexture {
  const [c, g] = canvas(64, 64);
  const l = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  l.addColorStop(0, 'rgba(255,255,255,1)');
  l.addColorStop(0.18, 'rgba(255,255,255,0.62)');
  l.addColorStop(0.45, 'rgba(255,255,255,0.16)');
  l.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = l;
  g.fillRect(0, 0, 64, 64);
  return finish(c, true, false);
}

/** Lit windows for the town on the skyline: a house front (left) and a block of flats (right). */
export function windowsTexture(): CanvasTexture {
  const [c, g] = canvas(256, 256);
  const r = dice(7);
  g.fillStyle = '#4a3a3a';
  g.fillRect(0, 0, 128, 256);
  g.fillStyle = '#4b4d5c';
  g.fillRect(128, 0, 128, 256);
  const lit = () => (r() < 0.5 ? (r() < 0.3 ? '#ffe9c0' : '#ffb75e') : '#23232e');
  for (const [x, y] of [[16, 40], [78, 40], [78, 150]] as const) {
    g.fillStyle = '#cfc6b8';
    g.fillRect(x - 3, y - 3, 40, 50);
    g.fillStyle = lit();
    g.fillRect(x, y, 34, 44);
  }
  g.fillStyle = '#6a2d28';
  g.fillRect(20, 160, 26, 96);
  for (let j = 0; j < 12; j++) for (let i = 0; i < 6; i++) {
    g.fillStyle = lit();
    g.fillRect(134 + i * 20, 8 + j * 20.5, 13, 12);
  }
  return finish(c, true, false);
}
