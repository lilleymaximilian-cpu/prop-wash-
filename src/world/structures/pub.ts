import { CanvasTexture, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type Object3D } from 'three';
import type { StaticBuilder } from '../builder';
import { makeSign } from '../sign';
import { PARADE_LEN, type GlassSink } from './parade';

/*
 * The Coach and Horses: a big white two-storey pub with a slate roof, next to
 * the shopping parade. Built in the parade's frame, moved along to the pub's
 * centre: the front faces local −Z, ground at y = 0.
 *
 * Inside, a corridor runs straight from the brown front door to the back door
 * and the beer garden. Walking in, the bar is on your right (−X): a long bar
 * along the far wall with stools, a few tables, and the pool table further
 * down. On your left (+X) is the lounge: tables and chairs, sofas facing a
 * big TV with the football on, and a big front window with two tables in it.
 * Out the front, a little covered porch where people stand smoking with
 * their pints.
 */

export const PUB_W = 18;
/** The pub's centre along the parade's frame (local X): joined on to Family Shopper's end, on its left from the street. */
export const PUB_AT = PARADE_LEN / 2 + PUB_W / 2;
const FRONT = -5.5;
const BACK = 8.5;
const H = 3.4;
const TOP = 7;
const T = 0.25;
const GARDEN = 6.5;
const nc = { collide: false } as const;

const WHITE = 0xf2f0ea;
const SLATE = 0x3a3e44;
const BROWN = 0x5a3418;
const WOOD = 0x4a2c1a;
const WOOD_DARK = 0x2e1b10;
const GLASS = 0x2a3e4c;
const FRAME = 0xf8f8f4;
const CARPET = 0x6a1e26;
const BOARDS = 0x7a5232;
const FELT = 0x1e6a34;

/** Where the people inside and out are posted, in this frame (x, z, facing in degrees from local −Z, and seated or not). */
export const PUB_FOLK: { x: number; z: number; face: number; act: 'sit' | 'stool' | 'smokeDrink' | 'chat' | 'lean' | 'stand' }[] = [
  // Behind the bar, and three on stools at it.
  { x: -8.0, z: -0.5, face: 90, act: 'stand' },
  { x: -6.0, z: -2.6, face: -90, act: 'stool' },
  { x: -6.0, z: -0.8, face: -90, act: 'stool' },
  { x: -6.0, z: 1.2, face: -90, act: 'stool' },
  // A game of pool.
  { x: -4.6, z: 3.4, face: 180, act: 'lean' },
  { x: -3.0, z: 6.6, face: -30, act: 'stand' },
  // At a table in the bar.
  { x: -3.6, z: -3.9, face: 180, act: 'sit' },
  // On the sofas watching the match, and at the window tables.
  { x: 4.6, z: 1.3, face: 90, act: 'sit' },
  { x: 4.6, z: 2.6, face: 90, act: 'sit' },
  { x: 3.8, z: -3.6, face: 180, act: 'sit' },
  { x: 6.8, z: -4.6, face: 0, act: 'sit' },
  // Out the front in the porch, smoking with their pints.
  { x: -1.2, z: -6.6, face: 140, act: 'smokeDrink' },
  { x: 1.2, z: -6.8, face: -150, act: 'smokeDrink' },
  { x: 0.1, z: -7.6, face: 0, act: 'smokeDrink' },
  // In the beer garden.
  { x: -5.5, z: 11.2, face: 90, act: 'sit' },
  { x: 5.6, z: 12.9, face: -120, act: 'smokeDrink' },
  { x: 6.5, z: 11.9, face: 60, act: 'chat' },
  { x: 2.8, z: 11.6, face: -90, act: 'smokeDrink' },
];

/** The football on the big telly: a pitch seen from the stand, two teams, a scoreboard. */
function footballScreen(): MeshBasicMaterial {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 288;
  const g = cv.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 288);
  grad.addColorStop(0, '#1d6a2a');
  grad.addColorStop(1, '#2f8f3c');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 288);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    g.fillRect(i * 64, 40, 64, 248);
  }
  // Crowd along the top.
  g.fillStyle = '#2a2a3a';
  g.fillRect(0, 0, 512, 40);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = ['#c83a3a', '#e8e8e8', '#3a5ac8', '#d8b040'][i % 4]!;
    g.fillRect((i * 37) % 512, 4 + ((i * 13) % 30), 3, 3);
  }
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 3;
  g.strokeRect(20, 52, 472, 224);
  g.beginPath();
  g.moveTo(256, 52);
  g.lineTo(256, 276);
  g.stroke();
  g.beginPath();
  g.arc(256, 164, 38, 0, Math.PI * 2);
  g.stroke();
  g.strokeRect(20, 112, 60, 104);
  g.strokeRect(432, 112, 60, 104);
  const players: [number, number, string][] = [
    [120, 120, '#d81c1c'], [180, 200, '#d81c1c'], [230, 150, '#d81c1c'], [300, 110, '#d81c1c'], [330, 230, '#d81c1c'],
    [150, 170, '#f4f4f4'], [270, 190, '#f4f4f4'], [350, 160, '#f4f4f4'], [400, 120, '#f4f4f4'], [440, 170, '#f4f4f4'],
  ];
  for (const [x, y, c] of players) {
    g.fillStyle = c;
    g.fillRect(x - 4, y - 14, 8, 14);
    g.fillStyle = '#111';
    g.fillRect(x - 3, y, 6, 8);
  }
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(262, 182, 4, 0, Math.PI * 2);
  g.fill();
  // Score bug in the corner.
  g.fillStyle = 'rgba(10,10,30,0.85)';
  g.fillRect(14, 10, 170, 26);
  g.fillStyle = '#ffffff';
  g.font = 'bold 18px sans-serif';
  g.fillText('RED 2 - 1 WHI  67′', 22, 30);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  return new MeshBasicMaterial({ map: tex, toneMapped: false });
}

export function buildPub(b: StaticBuilder, glass?: GlassSink): Object3D[] {
  const x0 = -PUB_W / 2;
  const x1 = PUB_W / 2;
  const v = b.sibling(53);
  const glow = b.sibling(54);
  const solid = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, col: number) => {
    v.box(cx, cy, cz, sx, sy, sz, col, nc);
    b.collider(cx, cy, cz, sx, sy, sz);
  };

  // A plinth under the pub and its garden, down into the ground wherever it falls away.
  b.box(0, -1.4, (FRONT + BACK + GARDEN) / 2, PUB_W + 0.4, 3, BACK - FRONT + GARDEN + 0.4, 0x8a8a84);

  // ---- The shell: white walls, door and windows ----
  const door = { a0: -0.6, a1: 0.6, b0: 0, b1: 2.35 };
  const bigWin = { a0: 2.4, a1: 8.2, b0: 0.6, b1: 2.7 };
  const barWins = [
    { a0: -8.2, a1: -6.4, b0: 0.9, b1: 2.6 },
    { a0: -4.6, a1: -2.8, b0: 0.9, b1: 2.6 },
  ];
  b.wall('x', FRONT, x0, x1, 0, H, T, WHITE, [door, bigWin, ...barWins]);
  const backDoor = { a0: -0.7, a1: 0.7, b0: 0, b1: 2.3 };
  b.wall('x', BACK, x0, x1, 0, H, T, WHITE, [backDoor, { a0: -6, a1: -4, b0: 1, b1: 2.4 }, { a0: 4, a1: 6, b0: 1, b1: 2.4 }]);
  b.wall('z', x0 + T / 2, FRONT, BACK, 0, H, T, WHITE);
  b.wall('z', x1 - T / 2, FRONT, BACK, 0, H, T, WHITE);
  // The corridor: two walls from the front door straight through to the back door, each with a way into its room.
  const way = { a0: -4.6, a1: -2.2, b0: 0, b1: 2.4 };
  b.wall('z', -1.15, FRONT + T, BACK - T, 0, H, 0.15, WHITE, [way]);
  b.wall('z', 1.15, FRONT + T, BACK - T, 0, H, 0.15, WHITE, [way]);
  // Upstairs: solid, with sash windows all round, then a pitched slate roof and chimneys.
  b.box(0, (H + TOP) / 2, (FRONT + BACK) / 2, PUB_W, TOP - H, BACK - FRONT, WHITE, { jitter: 0.02 });
  b.box(0, H + 0.12, FRONT - 0.08, PUB_W + 0.1, 0.24, 0.16, 0xdedad0, nc); // string course
  for (let x = x0 + 1.6; x < x1 - 1; x += 2.6) {
    for (const [z, s] of [[FRONT, -1], [BACK, 1]] as const) {
      b.box(x, 5.3, z + s * 0.03, 1.2, 1.6, 0.06, FRAME, nc);
      b.box(x, 5.3, z + s * 0.06, 1.0, 1.4, 0.04, GLASS, nc);
      b.box(x, 5.3, z + s * 0.08, 1.0, 0.05, 0.03, FRAME, nc); // sash bar
      b.box(x, 4.45, z + s * 0.1, 1.35, 0.08, 0.18, 0xdedad0, nc); // sill
    }
  }
  // The open end (+X, away from the shops) gets sash windows on both floors too, so it isn't a blank wall.
  for (let z = FRONT + 2.2; z < BACK - 1.5; z += 3.2) {
    for (const y of [1.7, 5.3]) {
      b.box(x1 + 0.03, y, z, 0.06, 1.6, 1.2, FRAME, nc);
      b.box(x1 + 0.06, y, z, 0.04, 1.4, 1.0, GLASS, nc);
      b.box(x1 + 0.08, y, z, 0.03, 0.05, 1.0, FRAME, nc);
      b.box(x1 + 0.1, y - 0.85, z, 0.18, 0.08, 1.35, 0xdedad0, nc);
    }
  }
  const mid = (FRONT + BACK) / 2;
  const half = (BACK - FRONT) / 2 + 0.4;
  for (const s of [-1, 1]) b.box(0, TOP + 1.25, mid + s * half * 0.5, PUB_W + 0.5, 0.18, half * 1.18, SLATE, { pitchDeg: s * 31 });
  b.box(0, TOP + 2.5, mid, PUB_W + 0.5, 0.2, 0.3, 0x2a2e33, nc); // ridge
  for (const x of [x0 + 1, x1 - 1]) {
    b.box(x, TOP + 2.4, mid, 0.9, 2.2, 1.4, WHITE);
    for (const dz of [-0.3, 0.3]) b.rod(x, TOP + 3.65, mid + dz, 0.12, 0.3, 0xb0603a, nc);
  }
  // Black skirting along the bottom of the front, and window frames.
  b.box(0, 0.25, FRONT - 0.14, PUB_W, 0.5, 0.04, 0x1a1a1a, nc);
  if (glass) glass(b.toWorld((bigWin.a0 + bigWin.a1) / 2, (bigWin.b0 + bigWin.b1) / 2, FRONT), new Vector3(bigWin.a1 - bigWin.a0, bigWin.b1 - bigWin.b0, 0.03), b.rotation);
  else b.box((bigWin.a0 + bigWin.a1) / 2, (bigWin.b0 + bigWin.b1) / 2, FRONT, bigWin.a1 - bigWin.a0, bigWin.b1 - bigWin.b0, 0.05, GLASS);
  for (const w of barWins) b.box((w.a0 + w.a1) / 2, (w.b0 + w.b1) / 2, FRONT, w.a1 - w.a0, w.b1 - w.b0, 0.05, GLASS);
  for (const w of [bigWin, ...barWins]) {
    const cx = (w.a0 + w.a1) / 2;
    b.box(cx, w.b0 - 0.06, FRONT - 0.14, w.a1 - w.a0 + 0.2, 0.1, 0.16, 0x1a1a1a, nc); // sill
    b.box(cx, w.b1 + 0.05, FRONT - 0.12, w.a1 - w.a0 + 0.16, 0.1, 0.12, WOOD_DARK, nc);
    for (const x of [w.a0 + 0.04, w.a1 - 0.04]) b.box(x, (w.b0 + w.b1) / 2, FRONT - 0.12, 0.08, w.b1 - w.b0, 0.12, WOOD_DARK, nc);
  }
  for (const x of [4.3, 6.3]) b.box(x, (bigWin.b0 + bigWin.b1) / 2, FRONT - 0.12, 0.06, bigWin.b1 - bigWin.b0, 0.1, WOOD_DARK, nc); // glazing bars
  // The brown front door, standing open into the corridor, in a brown frame.
  for (const x of [door.a0 - 0.06, door.a1 + 0.06]) b.box(x, 1.2, FRONT - 0.1, 0.12, 2.4, 0.16, BROWN, nc);
  b.box(0, 2.42, FRONT - 0.1, 1.4, 0.14, 0.16, BROWN, nc);
  b.box(-0.55, 1.15, FRONT + 0.6, 0.06, 2.28, 1.12, BROWN, nc); // the door, swung open against the wall
  b.box(-0.51, 1.1, FRONT + 1.05, 0.04, 0.05, 0.12, 0xc8a040, nc); // brass handle
  b.box(0, 2.85, FRONT - 0.06, 1.3, 0.4, 0.04, 0xd8c890, nc); // fanlight

  // A paved forecourt out to the road's pavement.
  b.box(0, 0.06, FRONT - 1.1, PUB_W + 0.4, 0.12, 2.2, 0xa39e94, nc);

  // ---- The porch out the front: a little covered entrance where the smokers stand ----
  const pz = FRONT - 1.1;
  for (const s of [-1, 1]) {
    b.box(s * 1.75, 0.5, pz, 0.2, 1.0, 2.2, WHITE); // low side walls
    b.box(s * 1.75, 1.6, pz - 1.0, 0.12, 2.2, 0.12, 0x1a1a1a, nc); // posts
  }
  b.box(0, 2.75, pz - 0.05, 3.8, 0.12, 2.5, 0x1a1a1a, { collide: false, pitchDeg: -6 }); // canopy
  b.box(0, 0.11, pz, 3.3, 0.04, 2.2, 0x6a6a64, nc); // step and tiles
  b.box(1.45, 0.55, pz - 0.6, 0.3, 1.1, 0.3, 0x2a2a2a); // ashtray bin
  b.box(1.45, 1.12, pz - 0.6, 0.34, 0.04, 0.34, 0x9a9a9a, nc);
  // Planters and a chalkboard either side of the porch.
  for (const s of [-1, 1]) {
    b.box(s * 3.0, 0.35, FRONT - 0.5, 1.0, 0.7, 0.45, 0x2a2a2a);
    b.box(s * 3.0, 0.82, FRONT - 0.5, 0.9, 0.3, 0.35, 0x3a7a3a, nc);
  }
  b.box(-2.3, 0.6, FRONT - 1.4, 0.6, 1.0, 0.05, 0x1a1a1a, { collide: false, pitchDeg: 12 }); // A-board

  // ---- Inside: floors, ceilings, linings and lights ----
  solid(0, 0.075, (FRONT + BACK) / 2, PUB_W - 0.1, 0.15, BACK - FRONT - 0.1, BOARDS);
  v.box(-5, 0.16, (FRONT + BACK) / 2, 7.4, 0.02, BACK - FRONT - 0.6, 0x6e4628, nc); // bar boards
  v.box(5, 0.16, (FRONT + BACK) / 2, 7.4, 0.02, BACK - FRONT - 0.6, CARPET, nc); // lounge carpet
  for (let z = FRONT + 1; z < BACK - 0.5; z += 1.4) v.box(5, 0.175, z, 7.2, 0.005, 0.12, 0x8a6a2a, nc); // carpet pattern
  v.box(0, 0.165, (FRONT + BACK) / 2, 2.1, 0.02, BACK - FRONT - 0.4, 0x5a4a3e, nc); // corridor runner
  solid(0, H - 0.1, (FRONT + BACK) / 2, PUB_W, 0.2, BACK - FRONT, 0xe8e0d0);
  v.box(0, H - 0.21, (FRONT + BACK) / 2, PUB_W - 0.5, 0.02, BACK - FRONT - 0.5, 0xf0e8d8, nc);
  // Dark wood panelling up to the dado rail, cream above.
  for (const [x, sz] of [[x0 + T + 0.01, 1], [x1 - T - 0.01, 1]] as const) {
    v.box(x, 0.6, (FRONT + BACK) / 2, 0.02, 1.0, BACK - FRONT - 0.5, WOOD, nc);
    v.box(x, 2.2, (FRONT + BACK) / 2, 0.02, 2.0 * sz, BACK - FRONT - 0.5, 0xeee4cc, nc);
  }
  for (const s of [-1, 1]) {
    v.box(s * 5, 0.6, BACK - T - 0.01, 7.4, 1.0, 0.02, WOOD, nc);
    v.box(s * 5, 2.2, BACK - T - 0.01, 7.4, 2.0, 0.02, 0xeee4cc, nc);
  }
  // The corridor walls lined too (both faces, round the way into each room), with a dado rail.
  for (const s of [-1, 1]) for (const face of [-1, 1]) {
    const x = s * 1.15 + face * 0.12;
    for (const [z0, z1] of [[FRONT + T, way.a0], [way.a1, BACK - T]] as const) {
      v.box(x, 0.6, (z0 + z1) / 2, 0.01, 0.9, z1 - z0, WOOD, nc);
      v.box(x, 2.15, (z0 + z1) / 2, 0.01, 2.0, z1 - z0, 0xeee4cc, nc);
      v.box(x + face * 0.01, 1.06, (z0 + z1) / 2, 0.02, 0.05, z1 - z0, WOOD_DARK, nc);
    }
  }
  for (const x of [-6.5, -3.2, 3.2, 6.5]) for (const z of [-3, 1, 5]) glow.box(x, H - 0.24, z, 0.7, 0.05, 0.7, 0xffd9a0, nc);
  for (const z of [-3, 1, 5]) glow.box(0, H - 0.24, z, 0.4, 0.05, 0.4, 0xffd9a0, nc);

  // ---- The bar (on your right): a long bar along the far wall, stools, tables, and the pool table ----
  const barX = -7.0;
  solid(barX, 0.6, -0.4, 0.7, 1.2, 6.2, WOOD);
  v.box(barX, 1.22, -0.4, 0.85, 0.05, 6.3, WOOD_DARK, nc); // bar top
  v.box(barX + 0.36, 0.15, -0.4, 0.04, 0.06, 6.2, 0xc8a040, nc); // brass foot rail
  // Pumps along the bar.
  for (let k = 0; k < 5; k++) {
    const z = -2.6 + k * 0.9;
    v.box(barX, 1.4, z, 0.05, 0.32, 0.05, 0xd8d8d0, nc);
    v.box(barX + 0.06, 1.55, z, 0.03, 0.1, 0.08, [0xd81c1c, 0x1c5ad8, 0xe8c040, 0x1a1a1a, 0x2a8a3a][k]!, nc);
  }
  v.box(barX, 1.35, 2.1, 0.4, 0.22, 0.4, 0x1a1a1a, nc); // till
  // The back bar: optics, shelves of bottles, a mirror and fridges.
  v.box(x0 + 0.45, 1.8, -0.4, 0.3, 1.8, 6.0, WOOD_DARK, nc);
  v.box(x0 + 0.62, 2.3, -0.4, 0.02, 0.8, 5.0, 0x9aa8b4, nc); // mirror
  for (let r = 0; r < 2; r++) for (let k = 0; k < 16; k++) v.box(x0 + 0.62, 1.45 + r * 0.42, -3.1 + k * 0.36, 0.08, 0.26, 0.08, [0x5a3a1a, 0x2f6b3a, 0xd8b04a, 0x8a2a2a, 0xd8e8f0][(k + r * 3) % 5]!, nc);
  for (let k = 0; k < 3; k++) {
    solid(x0 + 0.55, 0.45, -2.4 + k * 1.1, 0.5, 0.9, 1.0, 0x2a2a2e);
    v.box(x0 + 0.81, 0.45, -2.4 + k * 1.1, 0.02, 0.7, 0.85, 0x9ac8d8, nc);
  }
  // Stools in front of the bar.
  for (const z of [-2.6, -0.8, 1.2, 2.6]) {
    v.rod(-6.0, 0.4, z, 0.04, 0.7, 0x1a1a1a, nc);
    v.box(-6.0, 0.76, z, 0.42, 0.08, 0.42, 0x6a1a1a, nc);
  }
  // Pints on the bar.
  for (const z of [-2.5, -0.7, 1.3]) v.box(barX + 0.25, 1.33, z, 0.08, 0.17, 0.08, 0xc8901a, nc);
  // Two tables with chairs in the middle of the bar.
  const table = (x: number, z: number, round = true) => {
    v.rod(x, 0.42, z, 0.05, 0.6, 0x1a1a1a, nc);
    solid(x, 0.75, z, round ? 0.8 : 1.2, 0.05, 0.8, WOOD);
    for (const [dx, dz] of [[0, -0.75], [0, 0.75]] as const) {
      v.box(x + dx, 0.5, z + dz, 0.45, 0.06, 0.45, WOOD_DARK, nc);
      v.box(x + dx, 0.85, z + dz + Math.sign(dz) * 0.21, 0.45, 0.65, 0.05, WOOD_DARK, nc);
      for (const lx of [-0.18, 0.18]) for (const lz of [-0.18, 0.18]) v.box(x + dx + lx, 0.32, z + dz + lz, 0.04, 0.32, 0.04, WOOD_DARK, nc);
    }
    v.box(x + 0.15, 0.86, z - 0.1, 0.08, 0.17, 0.08, 0xc8901a, nc); // a pint
  };
  table(-3.6, -3.1);
  table(-3.6, 0.2);
  // The pool table further down.
  const poolX = -4.4;
  const poolZ = 5.0;
  solid(poolX, 0.45, poolZ, 1.3, 0.75, 2.3, WOOD);
  v.box(poolX, 0.83, poolZ, 1.1, 0.02, 2.1, FELT, nc);
  for (const s of [-1, 1]) {
    v.box(poolX + s * 0.6, 0.86, poolZ, 0.1, 0.08, 2.3, WOOD_DARK, nc);
    v.box(poolX, 0.86, poolZ + s * 1.1, 1.3, 0.08, 0.1, WOOD_DARK, nc);
  }
  const balls = [0xffffff, 0xe8c040, 0xd81c1c, 0xe8c040, 0xd81c1c, 0x1a1a1a, 0xe8c040, 0xd81c1c];
  balls.forEach((c, i) => v.box(poolX - 0.25 + (i % 4) * 0.12, 0.88, poolZ + 0.3 + Math.floor(i / 4) * 0.12 - (i ? 0 : 1.2), 0.06, 0.06, 0.06, c, nc));
  v.rod(poolX + 0.4, 0.9, poolZ - 0.4, 0.015, 1.45, 0xc8a070, { collide: false, pitchDeg: 90, yawDeg: 20 }); // cue on the table
  v.box(poolX, 2.3, poolZ, 0.5, 0.12, 1.4, 0x1a5a2a, nc); // lamp over it
  glow.box(poolX, 2.22, poolZ, 0.44, 0.03, 1.3, 0xfff0c8, nc);
  v.rod(poolX, 2.85, poolZ, 0.01, 1.0, 0x1a1a1a, nc);
  for (let k = 0; k < 4; k++) v.rod(x0 + 0.32, 1.2, 4.2 + k * 0.2, 0.014, 1.45, 0xc8a070, nc); // cue rack
  v.box(-2.2, 1.7, BACK - T - 0.03, 0.45, 0.45, 0.04, 0x1a1a1a, nc); // dartboard
  v.box(-2.2, 1.7, BACK - T - 0.06, 0.36, 0.36, 0.03, 0xd8c890, nc);

  // ---- The lounge (on your left): tables, sofas, the big telly and the window tables ----
  const tv = new Mesh(new PlaneGeometry(2.2, 1.24), footballScreen());
  v.box(x1 - T - 0.06, 1.95, 2.0, 0.08, 1.36, 2.36, 0x0a0a0a, nc); // the telly's frame
  tv.position.copy(b.toWorld(x1 - T - 0.115, 1.95, 2.0));
  tv.quaternion.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2));
  // Sofas facing it, and a low table between.
  const sofa = (x: number, z: number, len: number) => {
    solid(x, 0.3, z, 0.9, 0.45, len, 0x2a3a5a);
    v.box(x - 0.38, 0.75, z, 0.18, 0.55, len, 0x24324e, nc);
    for (const s of [-1, 1]) v.box(x, 0.6, z + s * (len / 2 - 0.1), 0.9, 0.3, 0.2, 0x24324e, nc);
    for (let k = 0; k < Math.round(len / 0.7); k++) v.box(x + 0.05, 0.56, z - len / 2 + 0.35 + k * 0.7, 0.7, 0.08, 0.62, 0x34466a, nc);
  };
  sofa(4.3, 2.0, 2.4);
  solid(6.2, 0.25, 2.0, 0.7, 0.4, 1.3, WOOD);
  v.box(6.2, 0.47, 2.3, 0.08, 0.17, 0.08, 0xc8901a, nc);
  v.box(6.2, 0.47, 1.6, 0.08, 0.17, 0.08, 0xc8901a, nc);
  // An armchair to the side.
  solid(5.0, 0.3, 4.6, 0.9, 0.45, 0.9, 0x6a2a2a);
  v.box(5.0, 0.75, 5.0, 0.9, 0.55, 0.18, 0x5a2222, nc);
  // Tables and chairs at the back of the lounge, and the two in the big window.
  table(3.4, 6.3);
  table(6.6, 6.3);
  table(3.8, -4.4, false);
  table(6.8, -4.4, false);
  // Pictures on the walls.
  for (const [z, c] of [[-2.5, 0x8a6a3a], [5.5, 0x3a5a7a]] as const) {
    v.box(x1 - T - 0.03, 2.1, z, 0.04, 0.7, 0.9, 0x2a1a10, nc);
    v.box(x1 - T - 0.05, 2.1, z, 0.03, 0.56, 0.76, c, nc);
  }

  // ---- The beer garden out the back: fenced, picnic tables, a smoking shelter, a parasol and a heater ----
  const g0 = BACK;
  const g1 = BACK + GARDEN;
  b.box(0, 0.11, (g0 + g1) / 2, PUB_W, 0.06, GARDEN, 0x8a8478, nc); // patio slabs
  b.wall('x', g1, x0, x1, 0, 1.8, 0.1, 0x6a4a2a);
  b.wall('z', x0 + 0.05, g0, g1, 0, 1.8, 0.1, 0x6a4a2a);
  b.wall('z', x1 - 0.05, g0, g1, 0, 1.8, 0.1, 0x6a4a2a);
  const picnic = (x: number, z: number) => {
    b.box(x, 0.75, z, 0.8, 0.06, 1.8, 0x8a6a40);
    for (const s of [-1, 1]) {
      b.box(x + s * 0.65, 0.45, z, 0.3, 0.05, 1.8, 0x8a6a40, nc);
      b.box(x + s * 0.25, 0.38, z, 0.06, 0.76, 1.4, 0x6a4a2a, { collide: false, rollDeg: s * 25 });
    }
    b.box(x + 0.1, 0.86, z + 0.3, 0.08, 0.17, 0.08, 0xc8901a, nc);
  };
  picnic(-6.2, 11.2);
  picnic(-3.0, 12.6);
  picnic(2.0, 11.6);
  // The smoking shelter in the corner: posts, a sloping roof, a bench and an ash bin.
  for (const x of [4.6, 8.4]) for (const z of [g1 - 0.3, g1 - 2.6]) b.rod(x, 1.25, z, 0.06, 2.5, 0x2a2a2a, nc);
  b.box(6.5, 2.55, g1 - 1.45, 4.2, 0.08, 2.8, 0x5a6a72, { collide: false, pitchDeg: 8 });
  b.box(6.5, 0.45, g1 - 0.35, 3.6, 0.08, 0.45, 0x6a4a2a);
  b.box(4.9, 0.5, g1 - 2.3, 0.3, 1.0, 0.3, 0x2a2a2a);
  glow.box(6.5, 2.42, g1 - 1.45, 0.3, 0.04, 0.3, 0xffd9a0, nc);
  // A parasol and a patio heater.
  b.rod(-3.0, 1.2, 12.6, 0.04, 2.4, 0xeeeeee, nc);
  b.box(-3.0, 2.35, 12.6, 2.4, 0.06, 2.4, 0x1a5a8a, nc);
  b.rod(0.0, 1.0, 13.8, 0.05, 2.0, 0x8a8a8e);
  b.box(0.0, 2.1, 13.8, 0.6, 0.1, 0.6, 0x9a9a9e, nc);

  // ---- Signs: the name along the front, and a hanging sign by the door ----
  const out: Object3D[] = [tv];
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  // The name painted in black letters straight on the white front.
  const name = makeSign('THE COACH AND HORSES', 11, 0.7, '#f2f0ea', '#111111');
  name.position.copy(b.toWorld(0, H + 0.62, FRONT - 0.02));
  name.quaternion.copy(b.rotation).multiply(turn);
  out.push(name);
  b.rod(-2.7, 3.0, FRONT - 0.45, 0.03, 0.9, 0x1a1a1a, { collide: false, pitchDeg: 90 });
  b.box(-2.7, 2.5, FRONT - 0.8, 0.06, 0.9, 0.7, 0x101418, nc);
  for (const s of [-1, 1]) {
    const hang = makeSign('C&H', 0.6, 0.6, '#101418', '#e8c860');
    hang.position.copy(b.toWorld(-2.7 + s * 0.035, 2.5, FRONT - 0.8));
    hang.quaternion.copy(b.rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (s * Math.PI) / 2));
    out.push(hang);
  }

  // Lit like the shop: each surface glows in its own colour, brightest facing up at the lights.
  const inside = v.build();
  const lit = new MeshLambertMaterial({ vertexColors: true, color: 0x808080, emissive: 0xffe6c8, emissiveIntensity: 0.75 });
  lit.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying float vUpW;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  vUpW = normalize(mat3(modelMatrix) * objectNormal).y;');
    sh.fragmentShader = 'varying float vUpW;\n' + sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb * (0.6 + 0.3 * vUpW);');
  };
  inside.material = lit;
  inside.castShadow = false;
  inside.receiveShadow = false;
  const lamps = glow.build();
  lamps.material = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false });
  lamps.castShadow = false;
  lamps.receiveShadow = false;
  out.push(inside, lamps);
  return out;
}
