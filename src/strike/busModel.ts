import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  Object3D, SRGBColorSpace, TorusGeometry, Color, Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * The town's double-decker, front towards −Z, origin on the ground at its
 * middle. The body is one lofted shell with a painted livery sheet; the
 * windows are cut out of that sheet, so you see the decks, seats and driver's
 * cab through the glass. Everything's original: the operator is made up.
 */
export const BUS = { length: 10.9, width: 2.55, height: 4.25, wheelR: 0.48, axles: [-2.75, 2.85] as const };

const HL = BUS.length / 2;
const HW = BUS.width / 2;
const Y0 = 0.3;
const Y1 = 4.02;
/** Livery sheet: pixels per metre, and where each view of the bus sits on it. */
const S = 150;
const SIDE_W = Math.round(BUS.length * S);
const SIDE_H = Math.round((Y1 - Y0) * S);
const END_W = Math.round(BUS.width * S);
const ROOF_H = Math.round(3.0 * S);
const TW = SIDE_W + END_W;
const TH = SIDE_H * 2 + ROOF_H;

const YELLOW = '#f6bd00';
const SLATE = '#4d565c';
const SKIRT = '#8b8d98';
const BLACK = '#101214';

/** The doorway (nearside, just behind the front corner). */
const DOOR = { z0: -4.78, z1: -3.5, y1: 2.28 };

type Ctx = CanvasRenderingContext2D;

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

/** A window: black surround, then the pane cut right out. In metres on the current view. */
function pane(c: Ctx, x: number, y: number, w: number, h: number, r = 0.06): void {
  c.save();
  c.globalCompositeOperation = 'destination-out';
  rr(c, x, y, w, h, r);
  c.fill();
  c.restore();
  // Rubber seal.
  c.strokeStyle = '#2b2f32';
  c.lineWidth = 0.022;
  rr(c, x - 0.012, y - 0.012, w + 0.024, h + 0.024, r);
  c.stroke();
}

/** One side. Drawn front-to-the-left in metres (x = distance from the nose, y down from Y1); `near` is the door side. */
function drawSide(c: Ctx, near: boolean): void {
  const Y = (y: number) => Y1 - y;
  const L = BUS.length;
  c.fillStyle = YELLOW;
  c.fillRect(0, 0, L, Y1 - Y0);
  // Slanted slate tail with a black slash leading into it.
  const slash = (x0: number, x1: number, col: string, yTop: number, yBot: number) => {
    const at = (x: number, y: number) => x + (Y1 - y) * 0.42;
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(at(x0, yTop), Y(yTop));
    c.lineTo(x1 > 90 ? L : at(x1, yTop), Y(yTop));
    c.lineTo(x1 > 90 ? L : at(x1, yBot), Y(yBot));
    c.lineTo(at(x0, yBot), Y(yBot));
    c.fill();
  };
  slash(6.6, 99, SLATE, Y1, Y0);
  slash(6.05, 6.9, BLACK, 2.42, Y0);
  // Skirt: grey, sweeping up at the nose.
  c.fillStyle = SKIRT;
  c.fillRect(0, Y(0.62), L, 0.62 - Y0);
  c.beginPath();
  c.moveTo(0, Y(0.62));
  c.quadraticCurveTo(0.35, Y(0.66), 0.62, Y(0.95));
  c.lineTo(0.62, Y(0.6));
  c.lineTo(0, Y(0.6));
  c.fill();
  // Soft shading so the flanks aren't flat: a lighter waist, darker towards the skirt.
  const g = c.createLinearGradient(0, 0, 0, Y1 - Y0);
  g.addColorStop(0, 'rgba(255,255,255,0.10)');
  g.addColorStop(0.4, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.14)');
  c.fillStyle = g;
  c.fillRect(0, 0, L, Y1 - Y0);
  // Panel joints.
  c.strokeStyle = 'rgba(0,0,0,0.28)';
  c.lineWidth = 0.012;
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    c.beginPath();
    c.moveTo(x0, Y(y0));
    c.lineTo(x1, Y(y1));
    c.stroke();
  };
  line(0, 2.36, L, 2.36);
  line(0, 0.62, L, 0.62);
  for (const x of [2.05, 3.7, 5.4, 6.9, 9.3]) {
    line(x, 2.86, x, 2.36);
    line(x, 1.05, x, Y0);
  }
  // Upper-deck windows: one long black band, with separate panes.
  c.fillStyle = BLACK;
  rr(c, 0.02, Y(3.88), 10.55, 0.98, 0.08);
  c.fill();
  const up = [[0.5, 1.45], [2.05, 0.95], [3.1, 1.3], [4.5, 1.3], [5.9, 1.3], [7.3, 1.3], [8.7, 0.95], [9.75, 0.7]] as const;
  for (const [i, [x, w]] of up.entries()) {
    pane(c, x, Y(3.8), w, 0.82);
    if (i >= 2 && i <= 5) {
      // Opening hopper: a bar a third of the way down.
      c.fillStyle = BLACK;
      c.fillRect(x, Y(3.52), w, 0.045);
    }
  }
  // Lower deck.
  c.fillStyle = BLACK;
  rr(c, near ? 2.0 : 0.02, Y(2.3), near ? 7.55 : 9.53, 1.12, 0.08);
  c.fill();
  const low: (readonly [number, number])[] = near
    ? [[2.1, 1.35], [3.65, 1.45], [5.2, 1.05], [6.35, 0.6], [7.05, 1.2], [8.35, 1.05]]
    : [[0.5, 1.15], [1.85, 1.6], [3.65, 1.45], [5.2, 1.05], [6.35, 0.6], [7.05, 1.2], [8.35, 1.05]];
  for (const [i, [x, w]] of low.entries()) {
    pane(c, x, Y(2.22), w, 0.96);
    if (i === low.length - 2 || i === low.length - 4) {
      c.fillStyle = BLACK;
      c.fillRect(x, Y(1.92), w, 0.04);
    }
  }
  // Advert frame, with its poster.
  c.fillStyle = '#5a1f24';
  c.fillRect(4.6, Y(2.8), 4.9, 0.38);
  c.strokeStyle = '#ffd21f';
  c.lineWidth = 0.035;
  c.strokeRect(4.6, Y(2.8), 4.9, 0.38);
  // Engine vents.
  for (const [x, y, w, h] of [[9.85, 2.6, 0.7, 0.5], [9.85, 1.6, 0.7, 0.85]] as const) {
    c.fillStyle = '#23282b';
    rr(c, x, Y(y), w, h, 0.03);
    c.fill();
    c.fillStyle = '#5b646a';
    for (let k = 0.04; k < h - 0.03; k += 0.065) c.fillRect(x + 0.03, Y(y) + k, w - 0.06, 0.022);
  }
  // Fuel / charge flaps, marker lamps, reflectors.
  c.strokeStyle = 'rgba(0,0,0,0.35)';
  c.lineWidth = 0.01;
  for (const x of [4.5, 5.2]) c.strokeRect(x, Y(0.98), 0.42, 0.28);
  for (const x of [1.95, 3.9, 5.7, 7.2, 9.7]) {
    c.fillStyle = '#ff8a1c';
    rr(c, x, Y(0.72), 0.1, 0.045, 0.015);
    c.fill();
  }
  // Wheel arches: black lip, then cut out.
  for (const z of BUS.axles) {
    const x = z + HL;
    c.fillStyle = '#17191b';
    c.beginPath();
    c.arc(x, Y(BUS.wheelR), 0.68, 0, Math.PI * 2);
    c.fill();
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.beginPath();
    c.arc(x, Y(BUS.wheelR), 0.61, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
}

/** The made-up operator's roundel. */
function roundel(c: Ctx, x: number, y: number, r: number): void {
  c.fillStyle = '#5a5f68';
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#5a5f68';
  c.lineWidth = r * 0.07;
  c.beginPath();
  c.arc(x, y, r * 1.22, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = '#ffd21f';
  c.font = `italic 900 ${r * 1.55}px Arial, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('S', x - r * 0.04, y + r * 0.1);
}

/** Lettering on a side (drawn after mirroring's undone, so it reads the right way on both). */
function sideText(c: Ctx, near: boolean): void {
  const L = BUS.length;
  const X = (x: number) => (near ? x : L - x);
  const y = Y1 - 2.61;
  roundel(c, X(near ? 2.35 : 4.0), y, 0.17);
  c.fillStyle = '#2f3439';
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.font = '800 0.3px Arial, sans-serif';
  c.fillText('SHIFTERS', X(near ? 2.35 : 4.0) + 0.27, y + 0.015);
  c.font = '600 0.13px Arial, sans-serif';
  c.fillText('70113', X(near ? 1.1 : 1.6), y + 0.1);
  // The advert: for the local, naturally.
  c.fillStyle = '#f4efe2';
  c.font = 'italic 700 0.17px Georgia, serif';
  c.textAlign = 'center';
  c.fillText('The Coach and Horses  ·  hop off for a pint', X(7.05), Y1 - 2.605);
}

function drawFront(c: Ctx): void {
  const W = BUS.width;
  const Y = (y: number) => Y1 - y;
  c.fillStyle = YELLOW;
  c.fillRect(0, 0, W, Y1 - Y0);
  // Upper screen and the black mask below it with the destination display.
  c.fillStyle = BLACK;
  rr(c, 0.0, Y(3.93), W, 1.05, 0.12);
  c.fill();
  c.beginPath();
  c.moveTo(0, Y(2.95));
  c.lineTo(W, Y(2.95));
  c.lineTo(W - 0.16, Y(2.44));
  c.lineTo(0.16, Y(2.44));
  c.fill();
  pane(c, 0.03, Y(3.86), W - 0.06, 0.86, 0.1);
  c.fillStyle = '#060707';
  rr(c, 0.34, Y(2.86), W - 0.68, 0.34, 0.03);
  c.fill();
  c.fillStyle = '#ffb21a';
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.font = '800 0.3px Arial, sans-serif';
  c.fillText('13', 0.42, Y(2.68));
  c.font = '700 0.165px Arial, sans-serif';
  c.fillText('TOWN CIRCULAR', 0.86, Y(2.755));
  c.font = '600 0.1px Arial, sans-serif';
  c.fillText('via Coach and Horses', 0.88, Y(2.6));
  // Windscreen: deep, wrapping round the corners.
  c.fillStyle = BLACK;
  c.beginPath();
  c.moveTo(0, Y(2.36));
  c.lineTo(W, Y(2.36));
  c.lineTo(W, Y(1.12));
  c.quadraticCurveTo(W / 2, Y(0.86), 0, Y(1.12));
  c.fill();
  pane(c, 0.03, Y(2.29), W - 0.06, 1.06, 0.1);
  // Black grille bar and headlamp housings.
  for (const s of [-1, 1]) {
    c.save();
    c.translate(W / 2, 0);
    c.scale(s, 1);
    c.fillStyle = '#15181a';
    c.beginPath();
    c.moveTo(0.62, Y(0.98));
    c.lineTo(1.275, Y(1.06));
    c.lineTo(1.275, Y(0.78));
    c.lineTo(0.76, Y(0.8));
    c.fill();
    c.restore();
  }
  c.fillStyle = '#15181a';
  c.beginPath();
  c.moveTo(W / 2 - 0.42, Y(1.0));
  c.lineTo(W / 2 + 0.42, Y(1.0));
  c.lineTo(W / 2 + 0.32, Y(0.88));
  c.lineTo(W / 2 - 0.32, Y(0.88));
  c.fill();
  roundel(c, W / 2, Y(0.72), 0.1);
  c.fillStyle = '#f3f3ee';
  rr(c, W / 2 - 0.27, Y(0.52), 0.54, 0.12, 0.012);
  c.fill();
  c.fillStyle = '#111';
  c.font = '800 0.105px Arial, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('SH13 BUS', W / 2, Y(0.455));
  c.strokeStyle = 'rgba(0,0,0,0.3)';
  c.lineWidth = 0.01;
  for (const x of [0.62, W - 0.62]) {
    c.beginPath();
    c.moveTo(x, Y(0.8));
    c.lineTo(x, Y(Y0));
    c.stroke();
  }
}

function drawRear(c: Ctx): void {
  const W = BUS.width;
  const Y = (y: number) => Y1 - y;
  c.fillStyle = SLATE;
  c.fillRect(0, 0, W, Y1 - Y0);
  c.fillStyle = SKIRT;
  c.fillRect(0, Y(0.62), W, 0.4);
  c.fillStyle = BLACK;
  rr(c, 0.25, Y(3.85), W - 0.5, 0.95, 0.1);
  c.fill();
  pane(c, 0.32, Y(3.78), W - 0.64, 0.8, 0.09);
  c.fillStyle = '#060707';
  rr(c, W / 2 - 0.35, Y(2.72), 0.7, 0.32, 0.03);
  c.fill();
  c.fillStyle = '#ffb21a';
  c.font = '800 0.27px Arial, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('13', W / 2, Y(2.55));
  c.fillStyle = '#272c30';
  rr(c, 0.5, Y(2.1), W - 1.0, 1.2, 0.05);
  c.fill();
  c.fillStyle = '#6a7379';
  for (let k = 0.06; k < 0.55; k += 0.075) c.fillRect(0.58, Y(2.1) + k, W - 1.16, 0.025);
  c.fillStyle = '#ffd21f';
  c.font = '800 0.17px Arial, sans-serif';
  c.fillText('SHIFTERS', W / 2, Y(1.2));
  for (const x of [0.12, W - 0.12 - 0.17]) {
    for (const [y, col] of [[1.7, '#c81414'], [1.48, '#ff8a1c'], [1.26, '#c81414'], [1.04, '#e9e9e4']] as const) {
      c.fillStyle = '#121212';
      c.beginPath();
      c.arc(x + 0.085, Y(y), 0.1, 0, 7);
      c.fill();
      c.fillStyle = col;
      c.beginPath();
      c.arc(x + 0.085, Y(y), 0.08, 0, 7);
      c.fill();
    }
  }
  c.fillStyle = '#ffd21f';
  rr(c, W / 2 - 0.27, Y(0.82), 0.54, 0.12, 0.012);
  c.fill();
  c.fillStyle = '#111';
  c.font = '800 0.105px Arial, sans-serif';
  c.fillText('SH13 BUS', W / 2, Y(0.757));
}

function drawRoof(c: Ctx): void {
  const L = BUS.length;
  c.fillStyle = YELLOW;
  c.fillRect(0, 0, L, 3);
  // Yellow sweeps back to a rounded point; slate behind.
  c.fillStyle = SLATE;
  c.beginPath();
  c.moveTo(6.6, 0);
  c.bezierCurveTo(5.9, 0.5, 5.6, 0.9, 5.6, 1.5);
  c.bezierCurveTo(5.6, 2.1, 5.9, 2.5, 6.6, 3);
  c.lineTo(L, 3);
  c.lineTo(L, 0);
  c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.22)';
  c.lineWidth = 0.012;
  for (let x = 1.6; x < L; x += 1.45) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, 3);
    c.stroke();
  }
}

/**
 * The painted sheet, handed to the graphics card as plain pixels: Safari can
 * pass on a big canvas as an empty picture, and since the sheet's clear parts
 * are the holes for the windows, that made the whole shell vanish. Null if
 * the browser gives nothing back at all (the bus is then plain yellow).
 */
function liverySheet(): Texture | null {
  const cv = document.createElement('canvas');
  cv.width = TW;
  cv.height = TH;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  const view = (x: number, y: number, mirror: number, draw: () => void) => {
    c.save();
    c.translate(x, y);
    c.scale(S, S);
    if (mirror) {
      c.translate(mirror, 0);
      c.scale(-1, 1);
    }
    draw();
    c.restore();
  };
  // Nearside (left) seen from outside has its nose on the left; the offside is its mirror.
  view(0, 0, 0, () => drawSide(c, true));
  view(0, 0, 0, () => sideText(c, true));
  view(0, SIDE_H, BUS.length, () => drawSide(c, false));
  view(0, SIDE_H, 0, () => sideText(c, false));
  view(SIDE_W, 0, 0, () => drawFront(c));
  view(SIDE_W, SIDE_H, 0, () => drawRear(c));
  view(0, SIDE_H * 2, 0, () => drawRoof(c));
  const pixels = c.getImageData(0, 0, TW, TH);
  cv.width = cv.height = 0; // let the browser have the canvas's memory back
  // The middle of the roof is always solid paint.
  if (pixels.data[(Math.round(TH - ROOF_H / 2) * TW + (SIDE_W >> 1)) * 4 + 3]! < 200) return null;
  const t = new Texture(pixels as unknown as HTMLImageElement);
  t.needsUpdate = true;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Where the nose and tail are at height y (m from the middle), and the half-width. */
function profile(y: number): { front: number; rear: number; hw: number } {
  let front = HL;
  if (y < 0.75) front -= 0.1 * ((0.75 - y) / 0.45) ** 2;
  else if (y > 1.05 && y < 2.36) front -= 0.2 * ((y - 1.05) / 1.31) ** 1.4;
  else if (y >= 2.36) front -= 0.0 + 0.42 * Math.max(0, (y - 2.75) / 1.27) ** 1.5;
  const rear = HL - 0.12 * Math.max(0, (y - 2.6) / 1.4) ** 2 - (y < 0.6 ? 0.08 * ((0.6 - y) / 0.3) : 0);
  const hw = HW - 0.075 * Math.max(0, (y - 2.7) / 1.3) ** 2;
  return { front, rear, hw };
}

const R_FRONT = 0.42;
const R_REAR = 0.22;
/** The outline seen from above at height y, clockwise from the nose's middle: point, outward normal, and which view it's painted from. */
function ring(y: number, inset: number): { x: number; z: number; view: 'F' | 'R' | 'N' | 'O' }[] {
  const p = profile(y);
  const hw = p.hw - inset;
  const f = p.front - inset;
  const r = p.rear - inset;
  const half: { x: number; z: number; front: boolean; rear: boolean }[] = [];
  // Offside half (x > 0), nose to tail; the nose is slightly bowed.
  const bow = (x: number) => 0.07 * (x / hw) ** 2;
  for (const k of [0, 0.35, 0.7, 1]) {
    const x = (hw - R_FRONT) * k;
    half.push({ x, z: -f + bow(x), front: true, rear: false });
  }
  const zc = -f + bow(hw - R_FRONT) + R_FRONT;
  for (let k = 1; k <= 8; k++) {
    const a = (k / 8) * (Math.PI / 2);
    half.push({ x: hw - R_FRONT + Math.sin(a) * R_FRONT, z: zc - Math.cos(a) * R_FRONT, front: k <= 5, rear: false });
    if (k === 5) half.push({ ...half[half.length - 1]!, front: false });
  }
  for (const z of [DOOR.z0, DOOR.z1, 0, 3]) half.push({ x: hw, z, front: false, rear: false });
  for (let k = 0; k <= 6; k++) {
    const a = (k / 6) * (Math.PI / 2);
    half.push({ x: hw - R_REAR + Math.cos(a) * R_REAR, z: r - R_REAR + Math.sin(a) * R_REAR, front: false, rear: k > 3 });
    if (k === 3) half.push({ ...half[half.length - 1]!, rear: true });
  }
  half.push({ x: 0, z: r, front: false, rear: true });
  const out = half.map((q) => ({ x: q.x, z: q.z, view: q.front ? ('F' as const) : q.rear ? ('R' as const) : ('O' as const) }));
  const back = half.slice(0, -1).reverse().map((q) => ({ x: -q.x, z: q.z, view: q.front ? ('F' as const) : q.rear ? ('R' as const) : ('N' as const) }));
  return [...out, ...back];
}

function sheetUv(view: string, x: number, y: number, z: number): [number, number] {
  const v = (Y1 - y) * S;
  if (view === 'N') return [((z + HL) * S) / TW, 1 - v / TH];
  if (view === 'O') return [((HL - z) * S) / TW, 1 - (SIDE_H + v) / TH];
  if (view === 'F') return [(SIDE_W + (HW - x) * S) / TW, 1 - v / TH];
  return [(SIDE_W + (HW + x) * S) / TW, 1 - (SIDE_H + v) / TH];
}

/** The walls, as a skin `inset` m inside the outer face, with the doorway left open. */
function walls(inset: number, from = Y0): BufferGeometry {
  const ys = [0.3, 0.45, 0.6, 0.75, 0.95, 1.05, 1.3, 1.6, 1.9, 2.14, DOOR.y1, 2.36, 2.55, 2.75, 3.0, 3.25, 3.5, 3.75, 3.9, Y1];
  // The upper deck juts out over the windscreen: a second ring at the join.
  const rows = ys.map((y) => ({ y, ring: ring(y === 2.36 ? 2.3599 : y, inset) }));
  const j = ys.indexOf(2.36);
  rows.splice(j + 1, 0, { y: 2.361, ring: ring(2.361, inset) });
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = rows[0]!.ring.length;
  for (const r of rows) for (const q of r.ring) {
    pos.push(q.x, r.y, q.z);
    uv.push(...sheetUv(q.view, q.x, r.y, q.z));
  }
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < n - 1; k++) {
    const a = rows[i]!.ring[k]!;
    const b = rows[i]!.ring[k + 1]!;
    if (a.view !== b.view) continue;
    if (rows[i]!.y < from) continue;
    const mid = (a.z + b.z) / 2;
    if (a.view === 'N' && mid > DOOR.z0 && mid < DOOR.z1 && rows[i + 1]!.y <= DOOR.y1) continue;
    const p = i * n + k;
    idx.push(p, p + n, p + 1, p + 1, p + n, p + n + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  smoothSeams(g);
  return g;
}

/** Points shared by two views have two vertices: give them one normal, so the seam doesn't show. */
function smoothSeams(g: BufferGeometry): void {
  const p = g.getAttribute('position');
  const nm = g.getAttribute('normal');
  const seen = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    (seen.get(k) ?? seen.set(k, []).get(k)!).push(i);
  }
  for (const ids of seen.values()) {
    if (ids.length < 2) continue;
    let [x, y, z] = [0, 0, 0];
    for (const i of ids) { x += nm.getX(i); y += nm.getY(i); z += nm.getZ(i); }
    const l = Math.hypot(x, y, z) || 1;
    for (const i of ids) nm.setXYZ(i, x / l, y / l, z / l);
  }
}

/** The domed roof: the top outline drawn in and up to a gentle crown. */
function roof(): BufferGeometry {
  const base = ring(Y1, 0).filter((q, i, all) => i === 0 || q.x !== all[i - 1]!.x || q.z !== all[i - 1]!.z);
  const steps = [[0, 0], [0.012, 0.06], [0.045, 0.12], [0.1, 0.165], [0.2, 0.2], [0.45, 0.222], [1, 0.23]] as const;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = base.length;
  for (const [k, up] of steps) for (const q of base) {
    // In towards the ridge line: sides all the way, ends only as far as the sides come in.
    const inX = 1 - k;
    const zr = HL - 0.5;
    const z = Math.abs(q.z) > zr - HW * k ? q.z - Math.sign(q.z) * Math.min(Math.abs(q.z), k * HW) : q.z;
    pos.push(q.x * inX, Y1 + up, z);
    uv.push(((z + HL) * S) / TW, 1 - (SIDE_H * 2 + (1.5 - q.x * inX) * S) / TH);
  }
  for (let i = 0; i < steps.length - 1; i++) for (let k = 0; k < n - 1; k++) {
    const p = i * n + k;
    idx.push(p, p + n, p + 1, p + 1, p + n, p + n + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Collects plain coloured parts into one mesh. */
class Parts {
  private readonly list: BufferGeometry[] = [];
  add(g: BufferGeometry, colour: number, x = 0, y = 0, z = 0): BufferGeometry {
    const q = g.index ? g.toNonIndexed() : g;
    q.translate(x, y, z);
    const n = q.getAttribute('position').count;
    const c = new Color(colour);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    q.setAttribute('color', new Float32BufferAttribute(col, 3));
    q.deleteAttribute('uv');
    this.list.push(q);
    return q;
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, colour: number, rx = 0): void {
    const g = new BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    this.add(g, colour, x, y, z);
  }
  /** A tube from a to b. */
  rod(a: [number, number, number], b: [number, number, number], r: number, colour: number): void {
    const o = new Object3D();
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const g = new CylinderGeometry(r, r, Math.hypot(dx, dy, dz), 8, 1);
    g.rotateX(Math.PI / 2);
    o.lookAt(dx, dy, dz);
    g.applyQuaternion(o.quaternion);
    this.add(g, colour, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }
  mesh(m: MeshStandardMaterial): Mesh {
    const out = new Mesh(mergeGeometries(this.list), m);
    out.castShadow = true;
    return out;
  }
}

const SEAT = 0xe0a800;
const SEAT_BACK = 0x3a4046;
/** A pair of seats facing forward: cushion, padded back with a rounded headrest, on a cantilever leg. */
function seats(p: Parts, x: number, y: number, z: number, wide = 0.88): void {
  p.box(x, y + 0.2, z + 0.02, 0.08, 0.4, 0.3, 0x2a2d30);
  p.box(x, y + 0.45, z, wide, 0.12, 0.44, SEAT);
  for (const s of [-1, 1]) {
    const cx = x + (s * wide) / 4;
    p.box(cx, y + 0.78, z + 0.24, wide / 2 - 0.03, 0.62, 0.09, SEAT, -0.14);
    const head = new CylinderGeometry(wide / 4 - 0.015, wide / 4 - 0.015, 0.09, 14, 1, false, 0, Math.PI);
    head.rotateX(-Math.PI / 2);
    head.rotateZ(Math.PI / 2);
    p.add(head, SEAT, cx, y + 1.07, z + 0.285);
    p.box(cx, y + 0.76, z + 0.3, wide / 2 - 0.05, 0.56, 0.03, SEAT_BACK, -0.14);
  }
}

function insides(p: Parts): void {
  const floor = 0x8a6a4a;
  // The floor, narrowed between the wheels and pulled in at the rounded nose.
  p.box(0, 0.36, 0, 1.3, 0.08, 10.2, floor);
  for (const [z0, z1] of [[-4.95, -3.45], [-2.05, 2.15], [3.55, 5.1]] as const) p.box(0, 0.361, (z0 + z1) / 2, 2.4, 0.08, z1 - z0, floor);
  p.box(0, 2.33, 0.25, 2.42, 0.08, 9.9, 0x44494e);
  p.box(0, 2.28, 0.25, 2.38, 0.02, 9.8, 0xdfe2e2);
  p.box(0, 4.05, 0.1, 2.0, 0.02, 9.6, 0xe6e8e8);
  // Lit strips along both ceilings.
  for (const s of [-1, 1]) {
    p.box(s * 0.6, 2.262, 0.4, 0.12, 0.02, 8.6, 0xffffff);
    p.box(s * 0.55, 4.035, 0.2, 0.12, 0.02, 8.8, 0xffffff);
  }
  // Inner lining below the windows, so you don't see through the bus's sides.
  for (const s of [-1, 1]) {
    // (in lengths that stop short of the wheel arches)
    for (const [z0, z1] of [[s < 0 ? -3.5 : -5.1, -3.42], [-2.08, 2.18], [3.52, 5.2]] as const) if (z1 - z0 > 0.1) p.box(s * 1.2, 0.8, (z0 + z1) / 2, 0.02, 0.86, z1 - z0, 0x9aa1a5);
    p.box(s * 1.2, 2.62, 0, 0.02, 0.62, 10.1, 0x9aa1a5);
  }
  // Upper deck: rows of pairs either side of the gangway, the front pair right up at the glass.
  for (let i = 0; i < 11; i++) {
    const z = -4.1 + i * 0.8;
    seats(p, 0.68, 2.37, z);
    if (z < -3 || z > -0.4) seats(p, -0.68, 2.37, z);
  }
  // Lower deck: behind the wheel arch boxes, leaving the wheelchair bay clear by the door.
  for (const z of BUS.axles) for (const s of [-1, 1]) {
    // Wheel arch: inner wall, top and ends, open to the outside.
    p.box(s * 0.68, 0.75, z, 0.04, 0.82, 1.36, 0x1a1c1e);
    p.box(s * 0.95, 1.15, z, 0.54, 0.04, 1.36, 0x1a1c1e);
    for (const e of [-1, 1]) p.box(s * 0.95, 0.75, z + e * 0.67, 0.54, 0.82, 0.03, 0x1a1c1e);
  }
  for (const z of [-0.9, -0.05, 0.8, 1.65, 3.7, 4.5]) seats(p, 0.68, z > 2 ? 0.72 : 0.4, z);
  for (const z of [0.8, 1.65, 3.7, 4.5]) seats(p, -0.68, z > 2 ? 0.72 : 0.4, z);
  p.box(0, 0.55, 4.35, 2.36, 0.34, 1.6, floor);
  p.box(0, 0.55, 2.85, 1.3, 0.34, 1.5, floor);
  // Stairs up behind the driver, on the offside.
  for (let i = 0; i < 8; i++) p.box(0.82, 0.5 + i * 0.235, -3.0 + i * 0.24, 0.7, 0.24, 0.3, i % 2 ? 0x6f5840 : 0x7a6147);
  p.box(0.45, 1.3, -2.15, 0.04, 1.85, 2.0, 0xd6d9da);
  // Grab poles.
  for (const [x, z] of [[-0.35, -3.2], [-0.35, -1.6], [0.25, -0.5], [-0.25, 0.4], [0.25, 1.3], [-0.25, 2.4], [0.25, 3.2]] as const) p.rod([x, 0.4, z], [x, 2.28, z], 0.018, 0xf6bd00);
  p.rod([-0.62, 2.12, -3.2], [-0.62, 2.12, 4.6], 0.016, 0xf6bd00);
  // Cab: dash, binnacle, wheel, seat, screen and the ticket machine.
  p.box(0, 0.98, -4.95, 2.1, 0.32, 0.5, 0x23272a);
  p.box(0.5, 1.2, -4.78, 0.7, 0.2, 0.3, 0x1a1d1f, 0.4);
  p.box(0.5, 1.0, -4.0, 0.52, 0.14, 0.5, 0x2c3236);
  p.box(0.5, 1.42, -3.72, 0.5, 0.86, 0.13, 0x2c3236, -0.1);
  p.box(0.5, 0.68, -4.0, 0.3, 0.5, 0.3, 0x1a1d1f);
  const wheel = new TorusGeometry(0.23, 0.02, 8, 28);
  wheel.rotateX(-1.0);
  p.add(wheel, 0x141618, 0.5, 1.33, -4.52);
  p.rod([0.5, 1.05, -4.72], [0.5, 1.33, -4.52], 0.03, 0x141618);
  p.box(-0.02, 0.98, -4.1, 0.05, 1.1, 1.0, 0x2a2f33);
  p.box(-0.1, 1.42, -4.45, 0.2, 0.3, 0.2, 0xf6bd00);
  p.box(0.5, 1.35, -3.5, 1.05, 1.85, 0.05, 0x33393d);
}

function outside(p: Parts): void {
  const black = 0x141618;
  // Chassis under the floor, and the wheel boxes.
  p.box(0, 0.34, 0, 1.6, 0.16, 10.2, 0x1b1d1f);
  for (const z of BUS.axles) p.box(0, BUS.wheelR, z, 1.6, 0.2, 0.2, 0x222527);
  // Mirrors on arms, high up like a coach's.
  for (const s of [-1, 1]) {
    p.rod([s * 1.12, 2.4, -5.3], [s * 1.42, 2.36, -5.62], 0.022, black);
    p.rod([s * 1.42, 2.36, -5.62], [s * 1.42, 2.2, -5.62], 0.02, black);
    const m = new BoxGeometry(0.22, 0.4, 0.1, 1, 1, 1);
    p.add(m, black, s * 1.42, 2.0, -5.62);
    p.box(s * 1.42, 2.0, -5.565, 0.18, 0.35, 0.01, 0x9fb0ba);
    // Tree-guard rails round the upper corners.
    p.rod([s * 1.24, 2.93, -5.38], [s * 1.2, 3.92, -5.06], 0.02, black);
    p.rod([s * 1.24, 2.93, -5.38], [s * 1.31, 2.9, -4.4], 0.018, black);
  }
  // Wipers.
  for (const x of [-0.55, 0.45]) {
    p.rod([x, 1.02, -5.47], [x + 0.25, 1.72, -5.4], 0.011, black);
    p.rod([x + 0.06, 1.35, -5.46], [x + 0.42, 2.05, -5.33], 0.012, black);
  }
  // Rain strip over the door, step edge.
  p.box(-1.285, 2.31, -4.14, 0.03, 0.04, 1.34, black);
  p.box(-1.25, 0.41, -4.14, 0.06, 0.03, 1.26, 0xffd21f);
  // Roof pods: battery and air-con.
  p.box(0, 4.27, 3.2, 1.5, 0.1, 2.4, 0x454d52);
  p.box(0, 4.27, 0.2, 1.3, 0.07, 1.3, 0xd9a800);
  for (let i = 0; i < 5; i++) p.box(0, 4.325, 2.3 + i * 0.4, 1.2, 0.015, 0.2, 0x2b3033);
}

function wheelMesh(m: MeshStandardMaterial, dual: boolean): Mesh {
  const p = new Parts();
  const r = BUS.wheelR;
  const w = dual ? 0.52 : 0.29;
  const lay = (g: BufferGeometry) => g.rotateZ(Math.PI / 2);
  p.add(lay(new CylinderGeometry(r, r, w - 0.05, 30)), 0x17181a);
  p.add(lay(new CylinderGeometry(r - 0.035, r - 0.035, w, 30)), 0x1f2022);
  for (const s of [-1, 1]) {
    p.add(lay(new CylinderGeometry(0.31, 0.31, 0.02, 26)), 0xaeb4b8, s * (w / 2));
    p.add(lay(new CylinderGeometry(0.26, 0.26, 0.022, 26)), 0x7d8488, s * (w / 2 + 0.002));
    p.add(lay(new CylinderGeometry(0.1, 0.115, 0.09, 18)), 0xb9bec1, s * (w / 2 + 0.03));
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      p.add(lay(new CylinderGeometry(0.017, 0.017, 0.05, 6)), 0xdfe3e5, s * (w / 2 + 0.02), Math.cos(a) * 0.165, Math.sin(a) * 0.165);
      p.add(lay(new CylinderGeometry(0.026, 0.026, 0.024, 10)), 0x1a1c1d, s * (w / 2 + 0.003), Math.cos(a + 0.31) * 0.225, Math.sin(a + 0.31) * 0.225);
    }
  }
  return p.mesh(m);
}

interface Mats {
  paint: MeshStandardMaterial;
  trim: MeshStandardMaterial;
  glass: MeshStandardMaterial;
  lamp: MeshStandardMaterial;
}
let mats: Mats | null = null;
let env: Texture | null = null;
let night = false;
const CHAR = 0x2a2724;
/** Burnt out: the same shell and seats, blackened (the glass is gone). */
let burnt: { paint: MeshStandardMaterial; trim: MeshStandardMaterial } | null = null;

function materials(): Mats {
  if (!mats) {
    const livery = liverySheet();
    mats = {
      paint: new MeshStandardMaterial({ map: livery, color: livery ? 0xffffff : 0xf6bd00, alphaTest: livery ? 0.5 : 0, side: DoubleSide, roughness: 0.32, metalness: 0.05 }),
      trim: new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05 }),
      glass: new MeshStandardMaterial({ color: 0x16211f, transparent: true, opacity: 0.34, roughness: 0.04, metalness: 0.1, depthWrite: false }),
      lamp: new MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, roughness: 0.2 }),
    };
    // Inside, the shell is plain grey lining, not the livery back to front.
    mats.paint.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(0.23, 0.25, 0.26);');
    };
    // At night the lights are on inside: seats and poles glow in their own colours.
    mats.trim.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor;');
    };
    light();
  }
  return mats;
}

/** Reflections (dimmed at night) and lamps. */
function light(): void {
  if (!mats) return;
  const k = night ? 0.12 : 1;
  for (const [m, at] of [[mats.paint, 0.55], [mats.trim, 0.4], [mats.glass, 1.5]] as const) {
    if (m.envMap !== env) {
      m.envMap = env;
      m.needsUpdate = true;
    }
    m.envMapIntensity = at * k;
  }
  mats.trim.emissive.setHex(night ? 0xffedc8 : 0);
  mats.trim.emissiveIntensity = 0.55;
  mats.lamp.emissiveIntensity = night ? 2.5 : 0.6;
}

/** The reflections every bus uses, and whether it's night (headlamps bright, reflections dim). */
export function setBusLight(environment: Texture, isNight: boolean): void {
  env = environment;
  night = isNight;
  light();
}

export interface BusParts {
  body: Group;
  /** Each wheel, where it sits (hub height is its radius). */
  wheels: { obj: Object3D; x: number; y: number; z: number }[];
  /** The two door leaves, front first: slide them along z to open. */
  doors: [Object3D, Object3D];
}

let template: { body: Group; wheels: Object3D[] } | null = null;
function build(): { body: Group; wheels: Object3D[] } {
  const m = materials();
  const body = new Group();
  const shell = new Mesh(mergeGeometries([walls(0), roof()]), m.paint);
  shell.castShadow = true;
  body.add(shell, new Mesh(walls(0.025, 0.95), m.glass));
  const p = new Parts();
  insides(p);
  outside(p);
  body.add(p.mesh(m.trim));
  // Headlamps: clear lenses standing slightly proud of the housings.
  const lamp = new Parts();
  for (const s of [-1, 1]) for (const [x, r] of [[0.8, 0.055], [0.95, 0.07]] as const) {
    const g = new CylinderGeometry(r, r, 0.03, 18);
    g.rotateX(Math.PI / 2);
    lamp.add(g, 0xffffff, s * x, 0.91, x > 0.9 ? -5.415 : -5.43);
  }
  body.add(lamp.mesh(m.lamp));
  // Doors: two framed glass leaves.
  for (const i of [0, 1]) {
    const leaf = new Group();
    leaf.name = `door${i}`;
    const w = (DOOR.z1 - DOOR.z0) / 2;
    const h = DOOR.y1 - 0.42;
    const f = new Parts();
    for (const s of [-1, 1]) f.box(0, h / 2, s * (w / 2 - 0.03), 0.05, h, 0.06, 0x15181a);
    for (const y of [0.05, h - 0.04]) f.box(0, y, 0, 0.05, 0.1, w, 0x15181a);
    f.rod([-0.05, 0.85, (i ? -1 : 1) * (w / 2 - 0.1)], [-0.05, 1.35, (i ? -1 : 1) * (w / 2 - 0.1)], 0.014, 0xf6bd00);
    const pane = new Mesh(new BoxGeometry(0.015, h, w), m.glass);
    pane.position.y = h / 2;
    leaf.add(f.mesh(m.trim), pane);
    leaf.position.set(-HW + 0.03, 0.42, DOOR.z0 + w * (i + 0.5));
    body.add(leaf);
  }
  return { body, wheels: [wheelMesh(m.trim, false), wheelMesh(m.trim, true)] };
}

/** The bus with its wheels separate, to turn and steer (the shapes are shared between every bus). */
export function busParts(): BusParts {
  template ??= build();
  const body = template.body.clone();
  const doors = [body.getObjectByName('door0')!, body.getObjectByName('door1')!] as [Object3D, Object3D];
  const wheels = BUS.axles.flatMap((z, a) => [-1, 1].map((s) => ({ obj: template!.wheels[a]!.clone(), x: s * (a ? 0.98 : 1.09), y: BUS.wheelR, z })));
  return { body, wheels, doors };
}

/** The whole bus, wheels on. */
export function busWhole(): BusParts {
  const p = busParts();
  for (const w of p.wheels) {
    w.obj.position.set(w.x, w.y, w.z);
    w.obj.rotation.order = 'YXZ';
    p.body.add(w.obj);
  }
  return p;
}

/** Slide the doors: 0 shut to 1 wide open. */
export function openDoors(p: BusParts, k: number): void {
  const w = (DOOR.z1 - DOOR.z0) / 2;
  p.doors.forEach((d, i) => d.position.set(-HW + 0.03 - 0.07 * Math.min(1, k * 4), d.position.y, DOOR.z0 + w * (i + 0.5) + (i ? 1 : -1) * k * w * 0.92));
}

/** Burnt out, or good as new. */
export function charBus(p: BusParts, on: boolean): void {
  const m = materials();
  if (on && !burnt) {
    burnt = { paint: m.paint.clone(), trim: m.trim.clone() };
    for (const b of [burnt.paint, burnt.trim]) {
      b.color.setHex(CHAR);
      b.roughness = 0.95;
      b.envMap = null;
      b.emissive.setHex(0);
    }
  }
  p.body.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    if (o.material === m.glass || o.material === m.lamp) o.visible = !on;
    else if (on) o.material = o.material === m.paint ? burnt!.paint : burnt!.trim;
    else if (burnt) o.material = o.material === burnt.paint ? m.paint : o.material === burnt.trim ? m.trim : o.material;
  });
}
