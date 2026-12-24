import type { Hole } from '../builder';
import { KIND } from './bankSkin';

/* The bank's main measurements and colours, shared by everything that draws it. */

/** Half-size of the building, thickness of its walls. */
export const HW = 15;
export const HD = 10.5;
export const T = 0.5;
/** Ground floor, ceiling of the ordinary rooms, roof, and the vault's floor and ceiling. */
export const F = 0.9;
export const C = 4.1;
export const HALL = 7.86;
export const ROOF = 8.2;
export const B = -3.3;
export const BC = 0.5;

export const LIME = 0xd8cfba;
export const LIME_LIGHT = 0xe6dfcd;
export const LIME_DARK = 0xa99f8b;
export const GRANITE = 0x5c5a57;
export const COPPER = 0x5f9c86;
export const BRONZE = 0x6b4a28;
export const BRASS = 0xc79a3f;
export const STEEL = 0x9aa1a8;
export const DARK = 0x1d2024;
export const FRAME = 0x2a2d31;
export const WALNUT = 0x5b3a24;
export const WALNUT_LIGHT = 0x7a5233;
export const MARBLE = 0xe9e5dc;
export const MARBLE_GREEN = 0x2f4f45;
export const CREAM = 0xefe8d8;
export const LEATHER = 0x24443a;
export const PAPER = 0xf4f1e6;
export const NOTE = 0x7ea27a;
export const GOLD = 0xe2b33c;

/** What each colour used in here is made of (see bankSkin.ts). Anything not listed is painted. */
export const KINDS = new Map<number, number>((Object.entries({
  ashlar: [LIME],
  stone: [LIME_LIGHT, LIME_DARK, GRANITE, 0xb9b09c, 0xc3baa6, 0x8b8880, 0x99968d, 0x55575a, 0x77756f, 0x5d5b57],
  marble: [MARBLE, MARBLE_GREEN, 0x8fa399, 0x9db3a6],
  wood: [WALNUT, WALNUT_LIGHT, 0x6b4529, 0xa98a63, 0x9b7b50, 0x3a2416, 0xa98a5e, 0x93764f],
  steel: [STEEL, 0x7d858b, 0x8d959b, 0xa9b0b5, 0x9aa0a3, 0x858c90, 0xb4bbc1, 0x6f777d, 0xb9c0c5, 0xa7afb5, 0x747c82, 0xb9c1c7, 0x9aa2a8, 0xc2c9ce, 0xd3d8dc, 0x8b9399, 0x5d656b, 0xc9cdcf, 0x8d949a, 0x5b636a],
  brass: [BRASS, BRONZE, GOLD, 0x80592f],
  cloth: [0x7a2430, 0x2f4a40, 0x6d2a32, 0x8a3a3f, 0x3f4c5c, 0x8c2434, 0xcbbd95, 0xb9ab84],
  terrazzo: [0x7d8488, 0x84878a, 0x6f7274, 0x8b908f, 0x5c6664, 0x6d7375, 0x8f9396, 0x3a3f46],
  copper: [COPPER, 0x4a8370],
  leather: [LEATHER, 0x5a2a22],
  plain: [PAPER, NOTE, 0x9bb793, DARK, FRAME],
}) as [keyof typeof KIND, number[]][]).flatMap(([k, list]) => list.map((c): [number, number] => [c, KIND[k]])));

/** An opening in a wall: along it, then up it. */
export const h = (a0: number, a1: number, b0: number, b1: number): Hole => ({ a0, a1, b0, b1 });
export const DOOR_H = 2.25;
export const FRONT = h(-1.5, 1.5, F, F + 3.2);
export const WIN_Y = [2.1, 6.3] as const;
export const WINDOWS = [-12.3, -8.9, -4.4, 4.4, 8.9, 12.3].map((x) => h(x - 0.85, x + 0.85, ...WIN_Y));
export const SIDE_WINDOWS = [-7.4, -3.4].map((z) => h(z - 0.8, z + 0.8, ...WIN_Y));
export const TO = {
  manager: h(-6.4, -5.3, F, F + DOOR_H),
  staff: h(3.7, 4.8, F, F + DOOR_H),
  tellers: h(-8.6, -7.5, F, F + DOOR_H),
  security: h(9.4, 10.5, F, F + DOOR_H),
  staffRoom: h(-10.2, -9.1, F, F + DOOR_H),
  loading: h(-0.7, 0.7, F, F + DOOR_H),
  stairs: h(12.4, 13.5, F, F + DOOR_H),
  back: h(-2.4, -0.8, F, F + 2.4),
  roof: h(6.65, 7.75, ROOF, ROOF + 2.1),
  vault: h(-0.2, 2.2, B, B + 2.4),
  count: h(-1.6, -0.4, B, B + DOOR_H),
  down: h(4.4, 6.0, B, BC),
};
/** Holes in the floor over the vault stairs, and in the roof: the stairs' and the skylight. */
export const DOWN = h(4.8, 11.2, 4.4, 6.0);
export const UP = h(6.2, 10.6, 6.4, 8.0);
export const SKYLIGHT = h(-11.4, -7.8, -6.8, -3.2);

export const COUNTER_Z = -1.9;
export const COUNTER_END = 1.4;
export const TELLER_X = [-12.6, -9.6, -6.6, -3.6, -0.6];
