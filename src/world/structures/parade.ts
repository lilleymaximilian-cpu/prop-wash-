import { Quaternion, Vector3, type Object3D } from 'three';
import type { StaticBuilder } from '../builder';
import { makeSign } from '../sign';

/*
 * A little shopping parade: three shop units in one flat-roofed block with
 * flats above, on a concrete plinth. Boss's corner shop, Family Shopper (the wide unit at −X)
 * is open: walk in through the door past the aisles to the counter, with Boss
 * behind it. The other two are a chip shop and a barber's, seen through
 * their windows only.
 *
 * Built in the builder's current frame: fronts face local −Z, the row runs
 * along X, centred on the origin, ground at y = 0.
 */

const BOSS_W = 10;
const UNIT = 7;
const DEPTH = 11;
const SHOP_H = 3.7;
const TOP = 6.7;
const T = 0.25;
const L = BOSS_W + UNIT * 2;
const nc = { collide: false } as const;

/** Unit centres along X: Boss's, the chippy, the barber's. */
const BOSS_UNIT = -L / 2 + BOSS_W / 2;
const CHIPPY = -L / 2 + BOSS_W + UNIT / 2;
const BARBER = CHIPPY + UNIT;
/** Where Boss stands behind his counter (local), facing the door. */
export const BOSS_SPOT = { x: BOSS_UNIT - 2.6, z: 3.7 };

const BRICK = 0x8a5a44;
const RENDER = 0xd8d2c2;
const FRAME = 0x1d2226;
const GLASS = 0x3a5566;
const SHOPFRONT_RED = 0xc01c1c;
const STOCK = [0xd04a3a, 0xe8c040, 0x3a8a4a, 0x3a5f9a, 0xe8e4dc, 0x8a4a2a, 0xd07a2a, 0x7a3a8a, 0x2aa0c8];

export function buildParade(b: StaticBuilder): Object3D[] {
  const front = -DEPTH / 2;
  const back = DEPTH / 2;

  // A concrete plinth the whole block stands on, down into the ground wherever it falls away.
  b.box(0, -1.4, 0, L + 0.4, 3, DEPTH + 0.4, 0x8a8a84);
  // Flats above all three units, a parapet and roof clutter.
  b.box(0, (SHOP_H + TOP) / 2, 0, L, TOP - SHOP_H, DEPTH, BRICK, { jitter: 0.04 });
  b.box(0, TOP + 0.3, 0, L + 0.2, 0.6, DEPTH + 0.2, 0x5a4a40);
  for (let x = -L / 2 + 2; x < L / 2 - 1; x += 3.6) {
    b.box(x, 5.2, front - 0.03, 1.5, 1.2, 0.06, 0xeeeeea, nc);
    b.box(x, 5.2, front - 0.06, 1.35, 1.05, 0.04, 0x2a3a44, nc);
    b.box(x, 5.2, back + 0.05, 1.4, 1.1, 0.06, 0x2a3a44, nc);
  }
  b.box(6, TOP + 1.0, 2, 1.6, 1.0, 1.2, 0x9a9da2); // air-con box
  b.box(-4, TOP + 0.9, -1, 0.5, 1.6, 0.5, 0x6a4a3a); // chimney
  b.box(0, SHOP_H + 0.2, front - 0.06, L, 0.5, 0.1, RENDER, nc);

  // The two closed-in units: solid blocks with shopfronts on the outside.
  for (const x of [CHIPPY, BARBER]) {
    b.box(x, SHOP_H / 2, 0, UNIT, SHOP_H, DEPTH, RENDER, { jitter: 0.03 });
    b.box(x, 1.5, front - 0.04, UNIT - 0.6, 2.9, 0.08, FRAME, nc);
    for (const dx of [-1.9, 1.9]) b.box(x + dx, 1.6, front - 0.08, 2.4, 2.0, 0.04, GLASS, nc);
    b.box(x, 1.1, front - 0.08, 1.0, 2.1, 0.04, 0x2c4250, nc);
  }
  // Chip shop: a striped awning.
  for (let i = 0; i < 7; i++) b.box(CHIPPY - 3 + i + 0.5, 2.85, front - 0.65, 1, 0.08, 1.2, i % 2 ? 0xeeeeea : 0x2a6ab0, { collide: false, pitchDeg: -18 });
  // Barber's: a striped pole by the door.
  b.rod(BARBER + 0.95, 2.2, front - 0.2, 0.9, 0.09, 0xeeeeea, { collide: false, rollDeg: 90 });
  for (let i = 0; i < 4; i++) b.box(BARBER + 0.95, 1.85 + i * 0.22, front - 0.2, 0.1, 0.07, 0.1, 0xc81c1c, nc);

  bossShop(b, front, back);

  // Pavement along the front.
  b.box(0, 0.06, front - 3, L + 2, 0.12, 6, 0xa39e94, nc);

  // Signs.
  const decor: Object3D[] = [];
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  const signs: [number, number, string, string, string][] = [
    [BOSS_UNIT, BOSS_W, 'FAMILY SHOPPER', '#ffffff', '#d81c1c'],
    [CHIPPY, UNIT, 'FRESH FRIED', '#0e2a5a', '#ffffff'],
    [BARBER, UNIT, 'BARBER', '#141414', '#ff4a4a'],
  ];
  for (const [x, w, text, bg, fg] of signs) {
    b.box(x, SHOP_H - 0.05, front - 0.2, w - 0.6, 0.9, 0.12, x === BOSS_UNIT ? 0xffffff : 0x101820);
    const sign = makeSign(text, Math.min(w - 1.2, 6), 0.8, bg, fg, true);
    sign.position.copy(b.toWorld(x, SHOP_H - 0.05, front - 0.29));
    sign.quaternion.copy(b.rotation).multiply(turn);
    decor.push(sign);
  }
  return decor;
}

/** Boss's: hollow, with a door you can walk through and a proper corner shop inside. */
function bossShop(b: StaticBuilder, front: number, back: number): void {
  const c = BOSS_UNIT;
  const x0 = c - BOSS_W / 2;
  const x1 = c + BOSS_W / 2;
  const door = { a0: c + 1.6, a1: c + 3.0, b0: 0, b1: 2.3 };
  const win = { a0: x0 + 0.6, a1: c + 1.1, b0: 0.8, b1: 2.9 };
  const win2 = { a0: c + 3.5, a1: x1 - 0.4, b0: 0.8, b1: 2.9 };
  b.wall('x', front, x0, x1, 0, SHOP_H, T, SHOPFRONT_RED, [door, win, win2]);
  for (const w of [win, win2]) {
    b.box((w.a0 + w.a1) / 2, (w.b0 + w.b1) / 2, front, w.a1 - w.a0, w.b1 - w.b0, 0.05, GLASS);
    b.box((w.a0 + w.a1) / 2, w.b0 - 0.05, front - 0.12, w.a1 - w.a0 + 0.1, 0.1, 0.12, FRAME, nc);
  }
  for (const x of [door.a0 - 0.05, door.a1 + 0.05]) b.box(x, 1.15, front - 0.12, 0.1, 2.3, 0.1, 0xeeeeea, nc);
  b.box((door.a0 + door.a1) / 2, 2.35, front - 0.12, door.a1 - door.a0 + 0.2, 0.1, 0.1, 0xeeeeea, nc);
  // The red shopfront carried round the fascia over the windows.
  b.box(c, SHOP_H - 0.05, front - 0.14, BOSS_W, 1.2, 0.06, SHOPFRONT_RED, nc);
  b.box((door.a0 + door.a1) / 2, 0.11, front + 0.7, 1.3, 0.02, 0.9, 0x3a2a24, nc); // door mat
  // Posters and offers stuck in the windows.
  const posters = [0xffd23a, 0xe83a3a, 0x3ac85a, 0xffffff];
  posters.forEach((col, i) => b.box(x0 + 1.2 + i * 1.3, 2.4, front + 0.06, 0.8, 0.6, 0.01, col, nc));
  b.wall('x', back, x0, x1, 0, SHOP_H, T, RENDER);
  b.wall('z', x0 + T / 2, front, back, 0, SHOP_H, T, RENDER);
  b.wall('z', x1 - T / 2, front, back, 0, SHOP_H, T, RENDER);
  b.box(c, SHOP_H - 0.1, 0, BOSS_W, 0.2, DEPTH, 0xe8e6e0); // ceiling
  // Floor: chequered lino tiles.
  b.box(c, 0.05, 0, BOSS_W - 0.1, 0.1, DEPTH - 0.1, 0xc8c2b4);
  for (let x = x0 + 0.5; x < x1 - 0.2; x += 1) {
    for (let z = front + 0.5; z < back - 0.2; z += 1) {
      if ((Math.round(x - x0) + Math.round(z - front)) % 2) b.box(x, 0.101, z, 0.98, 0.002, 0.98, 0x9a9488, nc);
    }
  }
  // Strip lights in rows.
  for (const x of [c - 2.5, c + 2]) for (const z of [-3, 0, 3]) b.box(x, SHOP_H - 0.22, z, 1.8, 0.04, 0.3, 0xffffff, nc);
  // CCTV camera in the corner over the door, and a convex mirror.
  b.box(x1 - 0.5, SHOP_H - 0.45, front + 0.5, 0.18, 0.15, 0.32, 0xdadada, { collide: false, pitchDeg: 25 });
  b.box(x0 + 0.6, SHOP_H - 0.6, front + 0.6, 0.45, 0.45, 0.06, 0x8a9aa8, nc);

  // ---- The counter: an L round Boss's corner, till, card machine, scratchcards, sweets ----
  const bx = BOSS_SPOT.x;
  b.box(bx + 0.4, 0.55, 2.4, 3.8, 1.1, 0.7, 0x8a6a48);
  b.box(bx + 2.0, 0.55, 3.6, 0.7, 1.1, 1.8, 0x8a6a48);
  b.box(bx + 0.4, 1.12, 2.4, 3.9, 0.04, 0.8, 0x3a3a3a, nc);
  b.box(bx + 2.0, 1.12, 3.6, 0.8, 0.04, 1.9, 0x3a3a3a, nc);
  b.box(bx + 0.6, 1.3, 2.35, 0.45, 0.32, 0.4, 0x1a1a1a, nc); // till
  b.box(bx + 0.6, 1.5, 2.3, 0.35, 0.12, 0.05, 0x46c86a, nc); // its display
  b.box(bx - 0.3, 1.22, 2.2, 0.1, 0.18, 0.06, 0x2a2a2a, nc); // card machine
  b.box(bx - 1.1, 1.35, 2.4, 0.5, 0.45, 0.3, 0xd04a8a, nc); // scratchcards
  b.box(bx + 1.6, 1.2, 2.25, 0.5, 0.12, 0.3, 0xe8c040, nc); // charity tin and sweets
  for (let k = 0; k < 6; k++) b.box(bx - 1.2 + k * 0.45, 0.45, 2.04, 0.36, 0.5, 0.02, STOCK[k % STOCK.length]!, nc); // sweets on the counter front
  // Cigarette gantry and spirits on the back wall behind him.
  b.box(bx + 0.3, 2.0, back - 0.35, 3.6, 1.5, 0.4, 0x2a2a2e, nc);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 12; k++) b.box(bx - 1.35 + k * 0.3, 1.4 + r * 0.33, back - 0.56, 0.22, 0.18, 0.02, [0xd8d8d0, 0xc81c1c, 0x2a4f8c, 0xd8b04a][(r + k) % 4]!, nc);
  for (let k = 0; k < 9; k++) b.box(x0 + 0.45, 1.5 + (k % 3) * 0.35, 1.5 + Math.floor(k / 3) * 0.35, 0.1, 0.3, 0.1, [0x5a3a1a, 0x2f6b3a, 0xd8b04a][k % 3]!, nc); // bottles on a wall shelf
  b.box(x0 + 0.42, 1.33, 1.85, 0.25, 0.03, 1.2, 0x6a4a2a, nc);

  // ---- Two aisles of double-sided shelving down the middle ----
  for (const ax of [c - 0.6, c + 2.0]) {
    b.box(ax, 0.85, -0.6, 0.9, 1.7, 4, 0x9a9da2);
    b.box(ax, 1.75, -0.6, 0.95, 0.1, 4.05, 0xc81c1c, nc); // header strip
    for (const s of [-1, 1]) for (let r = 0; r < 4; r++) for (let k = 0; k < 11; k++) {
      b.box(ax + s * 0.47, 0.3 + r * 0.38, -2.35 + k * 0.35, 0.03, 0.24, 0.26, STOCK[(r * 5 + k + (s > 0 ? 2 : 0)) % STOCK.length]!, nc);
    }
  }
  // Wall shelving down the far side.
  for (const z of [-3.6, -1.2, 1.2]) {
    b.box(x1 - 0.55, 1.0, z, 0.6, 2.0, 2.3, 0x9a9da2);
    for (let r = 0; r < 5; r++) for (let k = 0; k < 6; k++) b.box(x1 - 0.86, 0.3 + r * 0.38, z - 0.9 + k * 0.36, 0.03, 0.26, 0.28, STOCK[(r * 3 + k) % STOCK.length]!, nc);
  }
  // Drinks fridges along the back wall, with crates of beer stacked by them.
  for (let f = 0; f < 3; f++) {
    const fx = c + 0.4 + f * 1.25;
    b.box(fx, 1.05, back - 0.5, 1.2, 2.1, 0.75, 0xdadada);
    b.box(fx, 1.1, back - 0.89, 1.05, 1.85, 0.02, 0x9ac8d8, nc);
    for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) b.box(fx - 0.38 + k * 0.25, 0.35 + r * 0.36, back - 0.8, 0.12, 0.26, 0.12, STOCK[(r + k + f) % STOCK.length]!, nc);
  }
  for (let i = 0; i < 4; i++) b.box(x1 - 0.8, 0.2 + i * 0.36, back - 1.4, 0.6, 0.34, 0.45, i % 2 ? 0x2a5aa0 : 0xc8a020);
  // A chest freezer under the front window, a newspaper rack and a mop bucket.
  b.box(x0 + 1.6, 0.45, front + 1.0, 2.0, 0.9, 0.85, 0xeeeeee);
  b.box(x0 + 1.6, 0.91, front + 1.0, 1.9, 0.02, 0.75, 0x9ac8d8, nc);
  b.box(c + 3.6, 0.5, front + 0.6, 1.0, 1.0, 0.45, 0x6a6a6e);
  for (let k = 0; k < 4; k++) b.box(c + 3.25 + k * 0.24, 0.9, front + 0.42, 0.2, 0.3, 0.02, STOCK[k + 2]!, nc);
  b.box(x1 - 0.7, 0.2, front + 2.4, 0.4, 0.4, 0.4, 0xe8c040, nc);
  b.rod(x1 - 0.7, 0.8, front + 2.4, 1.2, 0.025, 0x8a6a48, { collide: false, rollDeg: 80 });
  // A cash machine set into the side wall.
  b.box(x0 + 0.3, 1.2, -1.6, 0.3, 1.6, 0.8, 0x2a2a30);
  b.box(x0 + 0.46, 1.5, -1.6, 0.02, 0.3, 0.45, 0x5ac8ff, nc);
  b.box(x0 + 0.48, 1.1, -1.6, 0.04, 0.2, 0.35, 0x8a8a8e, nc);
  // A bin outside.
  b.box(c + 3.9, 0.45, front - 0.7, 0.5, 0.9, 0.5, 0x2a2a2a);
}
