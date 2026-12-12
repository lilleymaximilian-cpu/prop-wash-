import { MeshBasicMaterial, MeshLambertMaterial, type Object3D } from 'three';
import { StaticBuilder } from '../builder';
import { makeSign } from '../sign';
import { terrainHeight } from '../terrain';

/**
 * The sniper platform (Sniper Battle 1v1): a long straight sky-deck in the
 * empty south-east corner of the map, high on concrete pylons above the hills
 * and trees. 160 m end to end along X, 34 m wide: a pale concrete deck with a
 * dark centre lane, glass railings, LED strips, lit portal arches and, at
 * each end, a bunker you start in with a firing slit facing down the deck
 * (P1's blue at the −X end, P2's red at +X). In between, cover laid out the
 * same for both sides (turned round the middle): low barriers that only hide
 * you to the waist, tall slabs, planters, angled fins, stacked cases, and a
 * dark monolith in the middle.
 */
export const SNIPER_ARENA = { x: 470, z: 470, length: 160, width: 34 };
/** Where the portal arches cross the deck (m from the middle along X). */
export const ARCHES = [-40, 40];

const HALF_L = SNIPER_ARENA.length / 2;
const HALF_W = SNIPER_ARENA.width / 2;
/** Pod front (firing slit) and back walls, from the middle (m). */
export const POD_FRONT = HALF_L - 12;
const POD_BACK = HALF_L - 2;
const POD_HEIGHT = 3.4;

let deck: number | null = null;

/** Height of the deck's top surface (world y): well clear of the highest ground (and trees) under it. */
export function sniperDeckY(): number {
  if (deck !== null) return deck;
  let top = -Infinity;
  for (let x = -HALF_L - 10; x <= HALF_L + 10; x += 5) {
    for (const z of [-HALF_W - 4, 0, HALF_W + 4]) top = Math.max(top, terrainHeight(SNIPER_ARENA.x + x, SNIPER_ARENA.z + z));
  }
  deck = Math.round(top + 30);
  return deck;
}

/** Where player `side` (0: P1, the −X end; 1: P2, the +X end) starts: inside their pod, facing down the deck. */
export function sniperStart(side: 0 | 1): { x: number; y: number; z: number; headingDeg: number } {
  const s = side === 0 ? -1 : 1;
  return { x: SNIPER_ARENA.x + s * (POD_FRONT + POD_BACK) / 2, y: sniperDeckY(), z: SNIPER_ARENA.z, headingDeg: side === 0 ? 90 : 270 };
}

/** Is world point (x, z) on the platform (with `margin` m to spare)? */
export function onSniperDeck(x: number, z: number, margin = 0): boolean {
  return Math.abs(x - SNIPER_ARENA.x) < HALF_L + margin && Math.abs(z - SNIPER_ARENA.z) < HALF_W + margin;
}

const CONCRETE = 0xc8cbcf;
const PANEL_LINE = 0x9a9da2;
const LANE = 0x34373c;
const DARK = 0x2b2e33;
const GLOSS = 0x15171a;
const STEEL = 0x3a3e44;
const GLASS = 0x8fb8c8;
const CYAN = 0x38e8ff;
const WHITE_LED = 0xeaf6ff;
const BLUE = 0x2f8cff;
const RED = 0xff3b3b;
const LEAF = [0x3f7a35, 0x4e8f3a, 0x2f6a2c, 0x5c9a44];

const nc = { collide: false } as const;

export type CoverKind = 'barrier' | 'slab' | 'planter' | 'fin' | 'cases';
/** Cover on the +X half; the −X half has the same turned half round the middle. */
export const COVER: { x: number; z: number; kind: CoverKind }[] = [
  { x: 12, z: 4, kind: 'barrier' },
  { x: 16, z: -13, kind: 'barrier' },
  { x: 20, z: -8, kind: 'slab' },
  { x: 26, z: 10, kind: 'planter' },
  { x: 32, z: -2, kind: 'fin' },
  { x: 38, z: 12.5, kind: 'cases' },
  { x: 40, z: -12, kind: 'planter' },
  { x: 46, z: 5, kind: 'slab' },
  { x: 52, z: -6, kind: 'barrier' },
  { x: 56, z: 13, kind: 'cases' },
  { x: 60, z: -9, kind: 'fin' },
];

/**
 * Builds the platform into `b` (solid parts, with colliders) and returns the
 * extras to add to the scene: the glowing LED strips (unlit, so they shine at
 * night), the see-through glass, and the signs.
 */
export function buildSniperArena(b: StaticBuilder): Object3D[] {
  const cx = SNIPER_ARENA.x;
  const cz = SNIPER_ARENA.z;
  const y0 = sniperDeckY();
  b.setFrame(cx, y0, cz);
  const led = new StaticBuilder(null, 17);
  led.setFrame(cx, y0, cz);
  const glass = new StaticBuilder(null, 18);
  glass.setFrame(cx, y0, cz);

  // ---- Deck: concrete with panel seams, a dark centre lane, edge bands and floor LEDs ----
  b.box(0, -0.35, 0, SNIPER_ARENA.length, 0.7, SNIPER_ARENA.width, CONCRETE, { jitter: 0.02 });
  for (let x = -HALF_L + 5; x < HALF_L; x += 5) b.box(x, 0.004, 0, 0.06, 0.01, SNIPER_ARENA.width - 0.4, PANEL_LINE, nc);
  b.box(0, 0.006, 0, SNIPER_ARENA.length - 24, 0.01, 3.2, LANE, nc);
  for (const s of [-1, 1]) {
    b.box(0, 0.007, s * (HALF_W - 0.6), SNIPER_ARENA.length, 0.012, 0.5, 0x5a5e64, nc);
    led.box(0, 0.03, s * (HALF_W - 0.35), SNIPER_ARENA.length, 0.04, 0.08, CYAN);
    led.box(0, 0.012, s * 1.65, SNIPER_ARENA.length - 24, 0.01, 0.05, WHITE_LED); // lane edges
  }
  // Lane markers every 10 m, and a bright one every 50 m.
  for (let x = -HALF_L + 15; x <= HALF_L - 15; x += 10) led.box(x, 0.013, 0, 0.12, 0.01, x % 50 === 0 ? 3.0 : 0.8, x % 50 === 0 ? CYAN : WHITE_LED);

  // ---- Underneath: two box girders, cross beams, and concrete pylons down to the ground ----
  for (const s of [-1, 1]) b.box(0, -1.6, s * (HALF_W - 3), SNIPER_ARENA.length, 1.8, 1.2, STEEL);
  for (let x = -HALF_L + 5; x < HALF_L; x += 10) b.box(x, -1.5, 0, 0.5, 1.2, SNIPER_ARENA.width - 5, STEEL, nc);
  for (let x = -HALF_L + 10; x <= HALF_L - 10; x += 30) {
    const ground = terrainHeight(cx + x, cz) - y0;
    const top = -2.5;
    const h = top - ground + 1;
    b.box(x, top - h / 2, 0, 3, h, 3, 0xb9bcc0, { jitter: 0.03 });
    // Outrigger legs under each girder, so the wide deck sits on three supports.
    for (const s of [-1, 1]) {
      const gz = s * (HALF_W - 3);
      const g = terrainHeight(cx + x, cz + gz) - y0;
      const hh = top - g + 1;
      b.box(x, top - hh / 2, gz, 2, hh, 2, 0xb9bcc0, { jitter: 0.03 });
    }
    for (const s of [-1, 1]) b.box(x, -3.4, s * 2.6, 1.2, 2.2, 3.2, 0xb9bcc0, { collide: false, rollDeg: 0, pitchDeg: s * 32 });
    led.box(x, top - 0.6, 1.51, 0.1, 1.0, 0.02, CYAN); // a glow on each pylon head
    led.box(x, top - 0.6, -1.51, 0.1, 1.0, 0.02, CYAN);
  }

  // ---- Railings: glass panels between steel posts, a handrail with an LED under it ----
  for (const s of [-1, 1]) {
    const z = s * (HALF_W - 0.15);
    glass.box(0, 0.62, z, SNIPER_ARENA.length, 1.16, 0.04, GLASS);
    b.collider(0, 1.0, z, SNIPER_ARENA.length, 2.0, 0.12); // a bit higher than it looks, so no one jumps off
    b.box(0, 1.24, z, SNIPER_ARENA.length, 0.07, 0.1, STEEL, nc);
    b.box(0, 0.06, z, SNIPER_ARENA.length, 0.12, 0.12, STEEL, nc);
    led.box(0, 1.18, z - s * 0.06, SNIPER_ARENA.length, 0.025, 0.02, CYAN);
    for (let x = -HALF_L; x <= HALF_L; x += 5) b.box(x, 0.62, z, 0.08, 1.24, 0.08, STEEL, nc);
  }
  // Glass across each end too.
  for (const s of [-1, 1]) {
    glass.box(s * (HALF_L - 0.15), 0.62, 0, 0.04, 1.16, SNIPER_ARENA.width - 0.3, GLASS);
    b.collider(s * (HALF_L - 0.15), 1.0, 0, 0.12, 2.0, SNIPER_ARENA.width);
    b.box(s * (HALF_L - 0.15), 1.24, 0, 0.1, 0.07, SNIPER_ARENA.width, STEEL, nc);
  }

  // ---- The pods at each end ----
  for (const side of [0, 1] as const) pod(b, led, side);

  // ---- Cover, the same for both sides turned round the middle ----
  for (const c of COVER) {
    for (const s of [-1, 1]) cover(b, led, c.kind, s * c.x, s * c.z, s);
  }
  // The monolith in the middle, and a bench either side.
  b.box(0, 2.0, 0, 1.6, 4.0, 3.6, GLOSS);
  for (const s of [-1, 1]) {
    led.box(s * 0.81, 2.0, -1.2, 0.02, 3.6, 0.06, CYAN);
    led.box(s * 0.81, 2.0, 1.2, 0.02, 3.6, 0.06, CYAN);
    led.box(s * 0.81, 3.6, 0, 0.02, 0.06, 2.4, CYAN);
    b.box(0, 0.225, s * 5.2, 3, 0.45, 0.8, DARK);
    b.box(0, 0.47, s * 5.2, 3, 0.04, 0.8, 0x6a4a30, nc);
  }
  led.box(0, 4.005, 0, 1.5, 0.01, 3.5, WHITE_LED);

  // ---- Portal arches over the deck ----
  for (const x of ARCHES) {
    for (const s of [-1, 1]) {
      b.box(x, 3.2, s * (HALF_W - 0.45), 0.5, 6.4, 0.5, DARK);
      led.box(x - 0.26, 3.2, s * (HALF_W - 0.45), 0.02, 6.0, 0.06, CYAN);
      led.box(x + 0.26, 3.2, s * (HALF_W - 0.45), 0.02, 6.0, 0.06, CYAN);
    }
    b.box(x, 6.6, 0, 0.6, 0.5, SNIPER_ARENA.width - 0.3, DARK);
    led.box(x, 6.33, 0, 0.14, 0.03, SNIPER_ARENA.width - 1.2, WHITE_LED);
  }

  const lit = led.build();
  lit.material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  lit.castShadow = false;
  lit.receiveShadow = false;
  const see = glass.build();
  see.material = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.28, depthWrite: false });
  see.castShadow = false;

  const extras: Object3D[] = [lit, see];
  // Signs: SNIPER BATTLE on the inner arches, facing each end; P1 / P2 over the pods.
  for (const s of [-1, 1]) {
    const sign = makeSign('SNIPER BATTLE', 10, 1.1, '#0b0d10', '#38e8ff', true);
    sign.position.set(cx + s * ARCHES[1]! + s * 0.31, y0 + 6.6, cz);
    sign.rotation.y = s * (Math.PI / 2);
    extras.push(sign);
    const name = s < 0 ? 'P1' : 'P2';
    const pad = makeSign(name, 3.2, 1.2, '#0b0d10', s < 0 ? '#2f8cff' : '#ff3b3b', true);
    pad.position.set(cx + s * (POD_FRONT - 0.22), y0 + POD_HEIGHT + 0.85, cz);
    pad.rotation.y = -s * (Math.PI / 2);
    extras.push(pad);
  }
  return extras;
}

/** One end's pod: concrete walls, a roof with an overhang, a firing slit and two doors facing down the deck, lit in the player's colour. */
function pod(b: StaticBuilder, led: StaticBuilder, side: 0 | 1): void {
  const s = side === 0 ? -1 : 1;
  const colour = side === 0 ? BLUE : RED;
  const front = s * POD_FRONT;
  const back = s * POD_BACK;
  const T = 0.4;
  // Front wall: a firing slit at head height across the middle, a door near each side.
  b.wall('z', front, -6, 6, 0, POD_HEIGHT, T, DARK, [
    { a0: -4, a1: 4, b0: 1.35, b1: 1.85 },
    { a0: -5.6, a1: -4.4, b0: 0, b1: 2.5 },
    { a0: 4.4, a1: 5.6, b0: 0, b1: 2.5 },
  ]);
  b.wall('z', back, -6, 6, 0, POD_HEIGHT, T, DARK);
  for (const z of [-6, 6]) b.box((front + back) / 2, POD_HEIGHT / 2, z, POD_BACK - POD_FRONT, POD_HEIGHT, T, DARK);
  // Roof slab, overhanging the front.
  b.box((front + back) / 2 - s * 0.6, POD_HEIGHT + 0.18, 0, POD_BACK - POD_FRONT + 1.4, 0.36, 12.6, GLOSS);
  // Lights: the slit outlined on the outside, the roof edge, a strip along the ceiling, the doors.
  const out = front - s * (T / 2 + 0.01);
  for (const y of [1.33, 1.87]) led.box(out, y, 0, 0.02, 0.04, 8, colour);
  for (const z of [-4, 4]) led.box(out, 1.6, z, 0.02, 0.54, 0.04, colour);
  led.box(front - s * 0.7, POD_HEIGHT + 0.005, 0, 0.04, 0.04, 12.4, colour);
  led.box((front + back) / 2, POD_HEIGHT - 0.01, 0, POD_BACK - POD_FRONT - 1, 0.02, 0.1, WHITE_LED);
  for (const z of [-5, 5]) led.box(out, 2.56, z, 0.02, 0.04, 1.3, colour);
  // Inside: a bench along the back wall and a rack.
  b.box(back - s * 0.6, 0.25, 0, 0.8, 0.5, 6, STEEL);
  b.box(back - s * 0.3, 1.4, 3.5, 0.2, 1.2, 1.6, GLOSS, nc);
}

/** One piece of cover at (x, z); `s` turns it round for the −X half. */
function cover(b: StaticBuilder, led: StaticBuilder, kind: CoverKind, x: number, z: number, s: number): void {
  switch (kind) {
    case 'barrier':
      // Waist high: hides your body, not your head.
      b.box(x, 0.5, z, 0.8, 1.0, 3.2, CONCRETE, { jitter: 0.04 });
      b.box(x, 1.08, z, 0.42, 0.16, 3.2, CONCRETE, { jitter: 0.04 });
      led.box(x - s * 0.41, 0.1, z, 0.02, 0.04, 3.0, CYAN);
      break;
    case 'slab':
      b.box(x, 1.3, z, 0.5, 2.6, 3.6, DARK);
      for (const f of [-1, 1]) led.box(x + f * 0.26, 1.3, z, 0.02, 2.3, 0.06, CYAN);
      led.box(x, 2.61, z, 0.4, 0.02, 3.4, WHITE_LED);
      break;
    case 'planter':
      b.box(x, 0.5, z, 2.4, 1.0, 1.3, 0x7d8288, { jitter: 0.03 });
      b.box(x, 1.0, z, 2.2, 0.04, 1.1, 0x3a2a1a, nc);
      for (let i = 0; i < 4; i++) b.box(x - 0.8 + i * 0.55, 1.25 + (i % 2) * 0.15, z, 0.5, 0.5 + (i % 2) * 0.3, 0.8, LEAF[i % LEAF.length]!, nc);
      led.box(x, 0.06, z - s * 0.66, 2.2, 0.04, 0.02, CYAN);
      break;
    case 'fin':
      b.box(x, 1.6, z, 0.4, 3.2, 4.2, CONCRETE, { yawDeg: s * 35, jitter: 0.04 });
      led.box(x, 3.21, z, 0.1, 0.02, 4.0, CYAN);
      break;
    case 'cases':
      b.box(x, 0.4, z - 0.65, 1.2, 0.8, 1.2, 0x46505a);
      b.box(x, 0.4, z + 0.65, 1.2, 0.8, 1.2, 0x3e4750);
      b.box(x, 1.2, z, 1.2, 0.8, 1.2, 0x46505a);
      for (const dz of [-0.65, 0.65]) b.box(x, 0.4, z + dz, 1.22, 0.06, 1.22, 0xd0a020, nc);
      b.box(x, 1.2, z, 1.22, 0.06, 1.22, 0xd0a020, nc);
      break;
  }
}
