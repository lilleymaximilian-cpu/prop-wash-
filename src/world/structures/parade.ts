import { MeshBasicMaterial, MeshLambertMaterial, Quaternion, Vector3, type Object3D } from 'three';
import type { StaticBuilder } from '../builder';
import { makeSign } from '../sign';
import { addBin } from '../bins';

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
/** The parade's length along its frontage (local X). */
export const PARADE_LEN = L;
/** Family Shopper's centre along X. */
export const SHOP_X = L / 2 - BOSS_W / 2;
const nc = { collide: false } as const;

/**
 * Unit centres along X: the barber's at the −X end, the chippy, then Family Shopper at the +X end,
 * so from the street (looking at the fronts, +X on your left) the pub joined on at +X is to the
 * left of Family Shopper.
 */
const BARBER = -L / 2 + UNIT / 2;
export const CHIPPY = BARBER + UNIT;
const BOSS_UNIT = L / 2 - BOSS_W / 2;
/** Where Boss stands behind his counter (local), facing the door. */
export const BOSS_SPOT = { x: BOSS_UNIT - 2.6, z: 3.7 };

const BRICK = 0x8a5a44;
const RENDER = 0xd8d2c2;
const FRAME = 0x1d2226;
const GLASS = 0x3a5566;
const SHOPFRONT_RED = 0xc01c1c;
const STOCK = [0xd04a3a, 0xe8c040, 0x3a8a4a, 0x3a5f9a, 0xe8e4dc, 0x8a4a2a, 0xd07a2a, 0x7a3a8a, 0x2aa0c8];

/** Where a breakable pane goes: centre and full size (width, height, thickness) in world space, and its turn. */
export type GlassSink = (centre: Vector3, size: Vector3, rot: Quaternion) => void;

export function buildParade(b: StaticBuilder, glass?: GlassSink): Object3D[] {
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
  // Windows on the open end wall (−X, the barber's end) for the flats and the shop.
  for (const z of [-2.6, 2.6]) {
    b.box(-L / 2 - 0.03, 5.2, z, 0.06, 1.2, 1.5, 0xeeeeea, nc);
    b.box(-L / 2 - 0.06, 5.2, z, 0.04, 1.05, 1.35, 0x2a3a44, nc);
  }
  b.box(-L / 2 - 0.03, 1.7, -1.5, 0.06, 1.3, 1.8, FRAME, nc);
  b.box(-L / 2 - 0.06, 1.7, -1.5, 0.04, 1.15, 1.65, GLASS, nc);
  b.box(-L / 2 - 0.03, 1.1, 3, 0.06, 2.1, 1.0, FRAME, nc); // side door
  b.box(-L / 2 - 0.06, 1.1, 3, 0.04, 1.95, 0.85, 0x2c4250, nc);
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

  const inside = bossShop(b, front, back, glass);

  // A paved strip along the front, out to the road's own pavement.
  b.box(0, 0.06, front - 1.1, L + 0.4, 0.12, 2.2, 0xa39e94, nc);

  // Signs.
  const decor: Object3D[] = [...inside];
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  const signs: [number, number, string, string, string][] = [
    [BOSS_UNIT, BOSS_W, 'FAMILY SHOPPER', '#ffffff', '#d81c1c'],
    [CHIPPY, UNIT, 'FRESH FRIED', '#0e2a5a', '#ffffff'],
    [BARBER, UNIT, 'BARBER', '#141414', '#ff4a4a'],
  ];
  for (const [x, w, text, bg, fg] of signs) {
    b.box(x, SHOP_H - 0.05, front - 0.2, w - 0.6, 0.9, 0.12, x === BOSS_UNIT ? 0xffffff : 0x101820);
    const sign = makeSign(text, Math.min(w - 1.2, 6), 0.8, bg, fg, x !== BOSS_UNIT);
    sign.position.copy(b.toWorld(x, SHOP_H - 0.05, front - 0.29));
    sign.quaternion.copy(b.rotation).multiply(turn);
    sign.userData.outside = true;
    decor.push(sign);
  }
  return decor;
}

/** Boss's: hollow, with a door you can walk through and a proper corner shop inside. */
function bossShop(b: StaticBuilder, front: number, back: number, glass?: GlassSink): Object3D[] {
  const c = BOSS_UNIT;
  // Everything inside is drawn in its own mesh, lit up by the shop lights (no sun shadow in here);
  // solid things still get a collider in the main builder.
  const v = b.sibling(51);
  const glow = b.sibling(52);
  const solid = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, col: number, opts: Parameters<StaticBuilder['box']>[7] = {}) => {
    v.box(cx, cy, cz, sx, sy, sz, col, { ...opts, collide: false });
    b.collider(cx, cy, cz, sx, sy, sz, opts);
  };
  const x0 = c - BOSS_W / 2;
  const x1 = c + BOSS_W / 2;
  const door = { a0: c + 1.6, a1: c + 3.0, b0: 0, b1: 2.3 };
  // Big plate-glass windows, nearly floor to fascia, either side of the door.
  const win = { a0: x0 + 0.3, a1: c + 1.35, b0: 0.35, b1: 3.0 };
  const win2 = { a0: c + 3.25, a1: x1 - 0.3, b0: 0.35, b1: 3.0 };
  b.wall('x', front, x0, x1, 0, SHOP_H, T, SHOPFRONT_RED, [door, win, win2]);
  for (const w of [win, win2]) {
    if (glass) glass(b.toWorld((w.a0 + w.a1) / 2, (w.b0 + w.b1) / 2, front), new Vector3(w.a1 - w.a0, w.b1 - w.b0, 0.03), b.rotation);
    else b.box((w.a0 + w.a1) / 2, (w.b0 + w.b1) / 2, front, w.a1 - w.a0, w.b1 - w.b0, 0.05, GLASS);
    b.box((w.a0 + w.a1) / 2, w.b0 - 0.05, front - 0.12, w.a1 - w.a0 + 0.1, 0.1, 0.12, FRAME, nc);
    b.box((w.a0 + w.a1) / 2, w.b1 + 0.04, front - 0.1, w.a1 - w.a0 + 0.1, 0.08, 0.1, FRAME, nc); // head
    for (const x of [w.a0 + 0.03, w.a1 - 0.03]) b.box(x, (w.b0 + w.b1) / 2, front - 0.1, 0.07, w.b1 - w.b0, 0.1, FRAME, nc);
  }
  b.box((win.a0 + win.a1) / 2, (win.b0 + win.b1) / 2, front - 0.1, 0.06, win.b1 - win.b0, 0.08, FRAME, nc); // mullion
  for (const x of [door.a0 - 0.05, door.a1 + 0.05]) b.box(x, 1.15, front - 0.12, 0.1, 2.3, 0.1, 0xeeeeea, nc);
  b.box((door.a0 + door.a1) / 2, 2.35, front - 0.12, door.a1 - door.a0 + 0.2, 0.1, 0.1, 0xeeeeea, nc);
  // The red shopfront carried round the fascia over the windows.
  b.box(c, SHOP_H - 0.05, front - 0.14, BOSS_W, 1.2, 0.06, SHOPFRONT_RED, nc);
  v.box((door.a0 + door.a1) / 2, 0.11, front + 0.7, 1.3, 0.02, 0.9, 0x3a2a24, nc); // door mat
  // Posters and offers stuck in the windows.
  const posters = [0xffd23a, 0xe83a3a, 0x3ac85a, 0xffffff];
  posters.forEach((col, i) => v.box(x0 + 0.9 + i * 0.95, 2.65, front + 0.06, 0.6, 0.45, 0.01, col, nc));
  b.wall('x', back, x0, x1, 0, SHOP_H, T, RENDER);
  b.wall('z', x0 + T / 2, front, back, 0, SHOP_H, T, RENDER);
  b.wall('z', x1 - T / 2, front, back, 0, SHOP_H, T, RENDER);
  solid(c, SHOP_H - 0.1, 0, BOSS_W, 0.2, DEPTH, 0xe8e6e0); // ceiling
  // Floor: plain pale lino with a darker border; linings on the walls and ceiling so the inside reads bright.
  // (Its top sits well clear of the plinth's, 0.1, and the lighter middle a full centimetre above that, so nothing flickers.)
  solid(c, 0.075, 0, BOSS_W - 0.1, 0.15, DEPTH - 0.1, 0xd8d2c4);
  v.box(c, 0.16, 0, BOSS_W - 1.2, 0.02, DEPTH - 1.2, 0xe4dfd2, nc);
  v.box(c, SHOP_H - 0.21, 0, BOSS_W - 0.5, 0.02, DEPTH - 0.5, 0xf4f2ec, nc);
  for (const z of [back - T - 0.01]) v.box(c, SHOP_H / 2, z, BOSS_W - 0.6, SHOP_H - 0.3, 0.02, 0xece6d8, nc);
  for (const x of [x0 + T + 0.01, x1 - T - 0.01]) v.box(x, SHOP_H / 2, 0, 0.02, SHOP_H - 0.3, DEPTH - 0.6, 0xece6d8, nc);
  // Strip lights in rows.
  for (const x of [c - 2.5, c + 2]) for (const z of [-3.5, -1.2, 1.2, 3.5]) glow.box(x, SHOP_H - 0.24, z, 2.2, 0.04, 0.4, 0xffffff, nc);
  // CCTV camera in the corner over the door, and a convex mirror.
  v.box(x1 - 0.5, SHOP_H - 0.45, front + 0.5, 0.18, 0.15, 0.32, 0xdadada, { collide: false, pitchDeg: 25 });
  v.box(x0 + 0.6, SHOP_H - 0.6, front + 0.6, 0.45, 0.45, 0.06, 0x8a9aa8, nc);

  // ---- The counter: an L round Boss's corner, till, card machine, scratchcards, sweets ----
  const bx = BOSS_SPOT.x;
  solid(bx + 0.4, 0.55, 2.4, 3.8, 1.1, 0.7, 0x8a6a48);
  solid(bx + 2.0, 0.55, 3.6, 0.7, 1.1, 1.8, 0x8a6a48);
  v.box(bx + 0.4, 1.12, 2.4, 3.9, 0.04, 0.8, 0x3a3a3a, nc);
  v.box(bx + 2.0, 1.12, 3.6, 0.8, 0.04, 1.9, 0x3a3a3a, nc);
  v.box(bx + 0.6, 1.3, 2.35, 0.45, 0.32, 0.4, 0x1a1a1a, nc); // till
  v.box(bx + 0.6, 1.5, 2.3, 0.35, 0.12, 0.05, 0x46c86a, nc); // its display
  v.box(bx - 0.3, 1.22, 2.2, 0.1, 0.18, 0.06, 0x2a2a2a, nc); // card machine
  v.box(bx - 1.1, 1.35, 2.4, 0.5, 0.45, 0.3, 0xd04a8a, nc); // scratchcards
  v.box(bx + 1.6, 1.2, 2.25, 0.5, 0.12, 0.3, 0xe8c040, nc); // charity tin and sweets
  for (let k = 0; k < 6; k++) v.box(bx - 1.2 + k * 0.45, 0.45, 2.04, 0.36, 0.5, 0.02, STOCK[k % STOCK.length]!, nc); // sweets on the counter front
  // Cigarette gantry and spirits on the back wall behind him.
  v.box(bx + 0.3, 2.0, back - 0.35, 3.6, 1.5, 0.4, 0x2a2a2e, nc);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 12; k++) v.box(bx - 1.35 + k * 0.3, 1.4 + r * 0.33, back - 0.56, 0.22, 0.18, 0.02, [0xd8d8d0, 0xc81c1c, 0x2a4f8c, 0xd8b04a][(r + k) % 4]!, nc);
  for (let k = 0; k < 9; k++) v.box(x0 + 0.45, 1.5 + (k % 3) * 0.35, 1.5 + Math.floor(k / 3) * 0.35, 0.1, 0.3, 0.1, [0x5a3a1a, 0x2f6b3a, 0xd8b04a][k % 3]!, nc); // bottles on a wall shelf
  v.box(x0 + 0.42, 1.33, 1.85, 0.25, 0.03, 1.2, 0x6a4a2a, nc);

  // ---- Two aisles of double-sided shelving down the middle ----
  for (const ax of [c - 0.6, c + 2.0]) {
    solid(ax, 0.85, -0.6, 0.9, 1.7, 4, 0x9a9da2);
    v.box(ax, 1.75, -0.6, 0.95, 0.1, 4.05, 0xc81c1c, nc); // header strip
    for (const s of [-1, 1]) for (let r = 0; r < 4; r++) for (let k = 0; k < 11; k++) {
      v.box(ax + s * 0.47, 0.3 + r * 0.38, -2.35 + k * 0.35, 0.03, 0.24, 0.26, STOCK[(r * 5 + k + (s > 0 ? 2 : 0)) % STOCK.length]!, nc);
    }
  }
  // Wall shelving down the far side.
  for (const z of [-3.6, -1.2, 1.2]) {
    solid(x1 - 0.55, 1.0, z, 0.6, 2.0, 2.3, 0x9a9da2);
    for (let r = 0; r < 5; r++) for (let k = 0; k < 6; k++) v.box(x1 - 0.86, 0.3 + r * 0.38, z - 0.9 + k * 0.36, 0.03, 0.26, 0.28, STOCK[(r * 3 + k) % STOCK.length]!, nc);
  }
  // Drinks fridges along the back wall, with crates of beer stacked by them.
  for (let f = 0; f < 3; f++) {
    const fx = c + 0.4 + f * 1.25;
    solid(fx, 1.05, back - 0.5, 1.2, 2.1, 0.75, 0xdadada);
    v.box(fx, 1.1, back - 0.89, 1.05, 1.85, 0.02, 0x9ac8d8, nc);
    for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) v.box(fx - 0.38 + k * 0.25, 0.35 + r * 0.36, back - 0.8, 0.12, 0.26, 0.12, STOCK[(r + k + f) % STOCK.length]!, nc);
  }
  for (let i = 0; i < 4; i++) solid(x1 - 0.8, 0.2 + i * 0.36, back - 1.4, 0.6, 0.34, 0.45, i % 2 ? 0x2a5aa0 : 0xc8a020);
  // A chest freezer under the front window, a newspaper rack and a mop bucket.
  solid(x0 + 1.6, 0.45, front + 1.0, 2.0, 0.9, 0.85, 0xeeeeee);
  v.box(x0 + 1.6, 0.91, front + 1.0, 1.9, 0.02, 0.75, 0x9ac8d8, nc);
  solid(c + 3.6, 0.5, front + 0.6, 1.0, 1.0, 0.45, 0x6a6a6e);
  for (let k = 0; k < 4; k++) v.box(c + 3.25 + k * 0.24, 0.9, front + 0.42, 0.2, 0.3, 0.02, STOCK[k + 2]!, nc);
  v.box(x1 - 0.7, 0.2, front + 2.4, 0.4, 0.4, 0.4, 0xe8c040, nc);
  v.rod(x1 - 0.7, 0.8, front + 2.4, 1.2, 0.025, 0x8a6a48, { collide: false, rollDeg: 80 });
  // A cash machine set into the side wall.
  solid(x0 + 0.3, 1.2, -1.6, 0.3, 1.6, 0.8, 0x2a2a30);
  v.box(x0 + 0.46, 1.5, -1.6, 0.02, 0.3, 0.45, 0x5ac8ff, nc);
  v.box(x0 + 0.48, 1.1, -1.6, 0.04, 0.2, 0.35, 0x8a8a8e, nc);
  // A bin outside.
  addBin(b, c + 3.9, 0, front - 0.7, 'litter', 0x2a2a2a, 0x1e1e1e);
  const inside = v.build();
  // Lit by its own ceiling strip lights, day or night: each surface glows in its own colour
  // (not a white wash), brightest where it faces up at the lights (floor, shelf tops),
  // softer on the walls and shelf fronts, dim on the ceiling. The sun through the roof
  // counts for only half (the diffuse colour is halved).
  const lit = new MeshLambertMaterial({ vertexColors: true, color: 0x808080, emissive: 0xffffff, emissiveIntensity: 0.8 });
  lit.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying float vUpW;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  vUpW = normalize(mat3(modelMatrix) * objectNormal).y;');
    sh.fragmentShader = 'varying float vUpW;\n' + sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb * (0.62 + 0.3 * vUpW);');
  };
  inside.material = lit;
  inside.castShadow = false;
  inside.receiveShadow = false;
  const lamps = glow.build();
  lamps.material = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  lamps.castShadow = false;
  lamps.receiveShadow = false;
  return [inside, lamps];
}
