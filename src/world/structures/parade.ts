import { Quaternion, Vector3, type Object3D } from 'three';
import type { StaticBuilder } from '../builder';
import { makeSign } from '../sign';

/*
 * A little shopping parade: three shop units in one flat-roofed block with
 * flats above. Boss's corner shop (the unit at −X) is open: walk in through
 * the door to the counter, with Boss behind it, shelves of stock, a drinks
 * fridge and the cigarette gantry. The other two are a chip shop and a
 * barber's, seen through their windows only.
 *
 * Built in the builder's current frame: fronts face local −Z, the row runs
 * along X, centred on the origin, ground at y = 0.
 */

const UNIT = 7;
const DEPTH = 9;
const SHOP_H = 3.6;
const TOP = 6.6;
const T = 0.25;
const nc = { collide: false } as const;

/** Boss's shop unit centre (local X). */
const BOSS_UNIT = -UNIT;
/** Where Boss stands behind his counter (local), facing the door. */
export const BOSS_SPOT = { x: BOSS_UNIT - 1.4, z: 3.0 };

const BRICK = 0x8a5a44;
const RENDER = 0xd8d2c2;
const FRAME = 0x1d2226;
const GLASS = 0x3a5566;

export function buildParade(b: StaticBuilder): Object3D[] {
  const front = -DEPTH / 2;
  const back = DEPTH / 2;
  const L = UNIT * 3;

  // Flats above all three units, a parapet and roof clutter.
  b.box(0, (SHOP_H + TOP) / 2, 0, L, TOP - SHOP_H, DEPTH, BRICK, { jitter: 0.04 });
  b.box(0, TOP + 0.3, 0, L + 0.2, 0.6, DEPTH + 0.2, 0x5a4a40);
  for (const x of [-7, 0, 7]) {
    for (const dx of [-1.8, 1.8]) {
      b.box(x + dx, 5.1, front - 0.03, 1.5, 1.2, 0.06, 0xeeeeea, nc);
      b.box(x + dx, 5.1, front - 0.06, 1.35, 1.05, 0.04, 0x2a3a44, nc);
      b.box(x + dx, 5.1, back + 0.05, 1.4, 1.1, 0.06, 0x2a3a44, nc);
    }
  }
  b.box(5, TOP + 1.0, 2, 1.6, 1.0, 1.2, 0x9a9da2); // air-con box
  b.box(-4, TOP + 0.9, -1, 0.5, 1.6, 0.5, 0x6a4a3a); // chimney
  // A band of render over the shopfronts, a dark fascia for the signs.
  b.box(0, SHOP_H + 0.2, front - 0.06, L, 0.5, 0.1, RENDER, nc);

  // The two closed-in units: solid blocks with shopfronts on the outside.
  for (const x of [0, UNIT]) {
    b.box(x, SHOP_H / 2, 0, UNIT, SHOP_H, DEPTH, RENDER, { jitter: 0.03 });
    b.box(x, 1.5, front - 0.04, UNIT - 0.6, 2.9, 0.08, FRAME, nc);
    for (const dx of [-1.9, 1.9]) b.box(x + dx, 1.6, front - 0.08, 2.4, 2.0, 0.04, GLASS, nc);
    b.box(x, 1.1, front - 0.08, 1.0, 2.1, 0.04, 0x2c4250, nc);
  }
  // Chip shop: a striped awning and the counter seen through the glass.
  for (let i = 0; i < 7; i++) b.box(-3 + i + 0.5, 2.85, front - 0.65, 1, 0.08, 1.2, i % 2 ? 0xeeeeea : 0x2a6ab0, { collide: false, rollDeg: 0, pitchDeg: -18 });
  // Barber's: a striped pole by the door.
  b.rod(UNIT + 0.95, 2.2, front - 0.2, 0.9, 0.09, 0xeeeeea, nc);
  for (let i = 0; i < 4; i++) b.box(UNIT + 0.95, 1.85 + i * 0.22, front - 0.2, 0.1, 0.07, 0.1, 0xc81c1c, nc);

  // ---- Boss's: hollow, with a door you can walk through ----
  const x0 = BOSS_UNIT - UNIT / 2;
  const x1 = BOSS_UNIT + UNIT / 2;
  const door = { a0: BOSS_UNIT + 0.6, a1: BOSS_UNIT + 2.0, b0: 0, b1: 2.3 };
  const win = { a0: x0 + 0.6, a1: BOSS_UNIT - 0.2, b0: 0.8, b1: 2.8 };
  const win2 = { a0: BOSS_UNIT + 2.4, a1: x1 - 0.4, b0: 0.8, b1: 2.8 };
  b.wall('x', front, x0, x1, 0, SHOP_H, T, RENDER, [door, win, win2]);
  for (const w of [win, win2]) b.box((w.a0 + w.a1) / 2, (w.b0 + w.b1) / 2, front, w.a1 - w.a0, w.b1 - w.b0, 0.05, GLASS);
  b.box(door.a0 - 0.05, 1.15, front - 0.12, 0.1, 2.3, 0.1, FRAME, nc);
  b.box(door.a1 + 0.05, 1.15, front - 0.12, 0.1, 2.3, 0.1, FRAME, nc);
  b.box((door.a0 + door.a1) / 2, 2.35, front - 0.12, door.a1 - door.a0 + 0.2, 0.1, 0.1, FRAME, nc);
  b.wall('x', back, x0, x1, 0, SHOP_H, T, RENDER);
  b.wall('z', x0 + T / 2, front, back, 0, SHOP_H, T, RENDER);
  b.wall('z', x1 - T / 2, front, back, 0, SHOP_H, T, RENDER);
  b.box(BOSS_UNIT, SHOP_H - 0.1, 0, UNIT, 0.2, DEPTH, 0xe8e6e0); // ceiling
  b.box(BOSS_UNIT, 0.05, 0, UNIT - 0.1, 0.1, DEPTH - 0.1, 0xb8b2a4, { jitter: 0.02 }); // lino floor
  for (const z of [-2, 1.5]) b.box(BOSS_UNIT, SHOP_H - 0.22, z, 2.4, 0.04, 0.5, 0xffffff, nc); // strip lights
  // Counter with the till, a card machine and a scratchcard stand.
  const cx = BOSS_SPOT.x;
  b.box(cx, 0.5, 1.9, 3.2, 1.0, 0.7, 0x8a6a48);
  b.box(cx, 1.02, 1.9, 3.3, 0.04, 0.8, 0x3a3a3a, nc);
  b.box(cx + 0.4, 1.2, 1.85, 0.45, 0.32, 0.4, 0x1a1a1a, nc); // till
  b.box(cx + 0.4, 1.4, 1.8, 0.35, 0.12, 0.05, 0x46c86a, nc); // its display
  b.box(cx - 0.6, 1.12, 1.7, 0.1, 0.18, 0.06, 0x2a2a2a, nc); // card machine
  b.box(cx - 1.2, 1.25, 1.9, 0.5, 0.45, 0.3, 0xd04a8a, nc); // scratchcards
  // Cigarette gantry on the back wall behind him.
  b.box(cx, 1.9, back - 0.35, 3, 1.4, 0.4, 0x2a2a2e, nc);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) b.box(cx - 1.35 + c * 0.3, 1.35 + r * 0.32, back - 0.56, 0.22, 0.18, 0.02, [0xd8d8d0, 0xc81c1c, 0x2a4f8c, 0xd8b04a][(r + c) % 4]!, nc);
  // Shelves of stock down the far wall, and a drinks fridge.
  const stock = [0xd04a3a, 0xe8c040, 0x3a8a4a, 0x3a5f9a, 0xe8e4dc, 0x8a4a2a, 0xd07a2a];
  for (const z of [-3, -0.6]) {
    b.box(x1 - 0.55, 0.95, z, 0.6, 1.9, 2.1, 0x9a9da2);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) b.box(x1 - 0.86, 0.35 + r * 0.45, z - 0.85 + k * 0.34, 0.03, 0.26, 0.26, stock[(r * 3 + k) % stock.length]!, nc);
  }
  b.box(BOSS_UNIT + 2.0, 1.0, back - 0.5, 2.2, 2.0, 0.75, 0xdadada);
  b.box(BOSS_UNIT + 2.0, 1.05, back - 0.89, 2.0, 1.8, 0.02, 0x9ac8d8, nc);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) b.box(BOSS_UNIT + 1.15 + k * 0.28, 0.4 + r * 0.42, back - 0.8, 0.12, 0.28, 0.12, stock[(r + k) % stock.length]!, nc);
  // A newspaper stand by the door and a bin outside it.
  b.box(BOSS_UNIT + 2.6, 0.45, front + 0.7, 0.8, 0.9, 0.5, 0x6a6a6e, nc);
  b.box(BOSS_UNIT + 3.0, 0.45, front - 0.7, 0.5, 0.9, 0.5, 0x2a2a2a);

  // Pavement along the front.
  b.box(0, 0.06, front - 3, L + 2, 0.12, 6, 0xa39e94, nc);

  // Signs.
  const decor: Object3D[] = [];
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  const signs: [number, string, string, string][] = [
    [BOSS_UNIT, "BOSS'S", '#1a1a20', '#ffd23a'],
    [0, 'FRESH FRIED', '#0e2a5a', '#ffffff'],
    [UNIT, 'BARBER', '#141414', '#ff4a4a'],
  ];
  for (const [x, text, bg, fg] of signs) {
    b.box(x, SHOP_H - 0.05, front - 0.2, UNIT - 0.6, 0.9, 0.12, 0x101820);
    const sign = makeSign(text, UNIT - 1.2, 0.8, bg, fg, true);
    sign.position.copy(b.toWorld(x, SHOP_H - 0.05, front - 0.29));
    sign.quaternion.copy(b.rotation).multiply(turn);
    decor.push(sign);
  }
  return decor;
}
