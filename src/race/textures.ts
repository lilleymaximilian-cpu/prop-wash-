import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
import { dice } from './sculpt';

/** Race to Live's colours: one identity for the track, the title, the display and the results. */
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

/** The PNKY esports team's name, drawn as shapes (100 tall): each letter's outline, any hole in it, and where it starts. */
type Outline = readonly (readonly [number, number])[];
export const PNKY: readonly { x: number; edge: Outline; hole?: Outline }[] = [
  { x: 0, edge: [[0, 0], [62, 0], [80, 18], [80, 48], [62, 66], [26, 66], [26, 100], [0, 100]], hole: [[26, 23], [26, 43], [50, 43], [55, 38], [55, 28], [50, 23]] },
  { x: 92, edge: [[0, 0], [28, 0], [60, 54], [60, 0], [86, 0], [86, 100], [58, 100], [26, 46], [26, 100], [0, 100]] },
  { x: 190, edge: [[0, 0], [26, 0], [26, 37], [53, 0], [84, 0], [50, 47], [87, 100], [56, 100], [33, 66], [26, 75], [26, 100], [0, 100]] },
  { x: 281, edge: [[0, 0], [30, 0], [46, 33], [62, 0], [92, 0], [59, 62], [59, 100], [33, 100], [33, 62]] },
];
export const PNKY_W = 373;
/** Its wordmark on a canvas, the middle at (x, y), `h` tall; `under` puts ESPORTS on a line beneath, as wide as the name. */
export function pnky(g: CanvasRenderingContext2D, x: number, y: number, h: number, colour: string, under = false): void {
  const k = h / 100;
  g.save();
  g.translate(x - (PNKY_W * k) / 2, y - h / 2 - (under ? h * 0.2 : 0));
  g.scale(k, k);
  g.fillStyle = colour;
  for (const l of PNKY) {
    g.beginPath();
    for (const ring of l.hole ? [l.edge, l.hole] : [l.edge]) {
      ring.forEach(([a, b], i) => (i ? g.lineTo(l.x + a, b) : g.moveTo(l.x + a, b)));
      g.closePath();
    }
    g.fill('evenodd');
  }
  if (under) {
    g.font = "700 30px 'Raj', sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    [...'ESPORTS'].forEach((c, i) => g.fillText(c, 11 + (i * (PNKY_W - 22)) / 6, 131));
  }
  g.restore();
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
        pnky(g, i * w + w * 0.4, row * 0.5, row * 0.62, front);
        g.fillStyle = front;
        g.fillRect(i * w + w * 0.68, row * 0.2, 3, row * 0.6);
        g.textAlign = 'left';
        g.font = `700 ${row * 0.32}px 'Raj', sans-serif`;
        g.fillText(what, i * w + w * 0.71, row * 0.53, w * 0.24);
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
      g.fillText(k % 2 ? 'RACE TO LIVE' : 'STAY ALIVE', x + 26, row * 0.32, W / 9);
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
