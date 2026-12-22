import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import type { StaticBuilder } from '../builder';
import { PARADE, ROADS, pavementWidth } from '../layout';
import { PAVEMENT } from '../roads';
import { roadCurve } from '../roadCurve';
import { terrainHeight } from '../terrain';
import { addBin } from '../bins';

/*
 * The west road past the parade and the Coach and Horses (layout.ts road 13):
 * street furniture placed along the road's own curve, so it all sits on the
 * kerbs and pavements however the road bends. A zebra crossing with flashing
 * beacons outside the shops, double yellow lines along the kerbs, bus stops,
 * a post box and a phone box, bins, benches, cycle stands and street trees.
 */

const ROAD = 13;
/** Road and pavement surfaces above the terrain (roads.ts: LIFT + 0.01 per road, then the kerb). */
const ROAD_Y = 0.1 + ROAD * 0.01 + 0.06;
const PAVE_Y = ROAD_Y - 0.06 + PAVEMENT.kerb;

const nc = { collide: false };
const BLACK = 0x1c1d1f;
const WHITE = 0xf2f2ee;
const YELLOW = 0xe8c21c;
const RED = 0xc4161c;

interface Spot {
  x: number;
  z: number;
  /** Turns local −Z to face the road's centreline (like the street lamps). */
  heading: number;
  /** Along the road (unit). */
  ax: number;
  az: number;
}

export function buildPubStreet(b: StaticBuilder): void {
  const road = ROADS[ROAD]!;
  const half = road.width / 2;
  const pw = pavementWidth(road);
  const curve = roadCurve(road);
  const len = curve.getLength();
  // Where along the road the parade is, and which side of it.
  let at = 0;
  let best = Infinity;
  for (let s = 0; s <= len; s += 0.5) {
    const p = curve.getPointAt(s / len);
    const d = Math.hypot(p.x - PARADE.x, p.z - PARADE.z);
    if (d < best) {
      best = d;
      at = s;
    }
  }
  const p0 = curve.getPointAt(at / len);
  const t0 = curve.getTangentAt(at / len);
  const shopSide = Math.sign(t0.z * (PARADE.x - p0.x) - t0.x * (PARADE.z - p0.z)) || 1;
  const tmp = new Vector3();

  /** `s` metres along the road from the parade (either way), `off` metres out to `side` (+1 = the shops' side). */
  const spot = (s: number, off: number, side: number): Spot => {
    const u = Math.min(1, Math.max(0, (at + s) / len));
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u, tmp);
    // The side vector (t.z, −t.x), towards the shops when side·shopSide = 1.
    const k = side * shopSide;
    const sx = t.z * k;
    const sz = -t.x * k;
    return { x: p.x + sx * off, z: p.z + sz * off, heading: (Math.atan2(-sx, sz) * 180) / Math.PI, ax: t.x, az: t.z };
  };
  /** Set the builder's frame at a spot on the pavement (y = pavement top) or the road (`onRoad`). */
  const frame = (sp: Spot, onRoad = false) => b.setFrame(sp.x, terrainHeight(sp.x, sp.z) + (onRoad ? ROAD_Y : PAVE_Y), sp.z, sp.heading);
  const kerbside = half + 0.6;
  /** A painted line `w` wide along the road from `from` to `to`, `off` out from the middle. */
  const line = (from: number, to: number, off: number, side: number, w: number): BufferGeometry => {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const c = new Color(YELLOW);
    const n = Math.ceil(to - from);
    for (let i = 0; i <= n; i++) {
      for (const e of [-w / 2, w / 2]) {
        const sp = spot(from + ((to - from) * i) / n, off + e, side);
        pos.push(sp.x, terrainHeight(sp.x, sp.z) + ROAD_Y + 0.02, sp.z);
        nor.push(0, 1, 0);
        col.push(c.r, c.g, c.b);
      }
      if (i < n) for (const t of side * shopSide > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]) idx.push(i * 2 + t);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  };
  const wallside = half + pw - 0.5;

  // --- Zebra crossing outside the shops, with a beacon either end and zigzags each side.
  const cross = 0;
  for (let i = -6; i <= 6; i++) {
    const sp = spot(cross, i, 1);
    frame(sp, true);
    if (Math.abs(i) <= 6) b.box(0, 0.012, 0, 2.8, 0.02, 0.9, i % 2 === 0 ? WHITE : 0x2a2a2a, nc);
  }
  for (const side of [-1, 1]) {
    // Beacons on the kerb.
    frame(spot(cross + 1.8, kerbside - 0.2, side));
    for (let i = 0; i < 7; i++) b.box(0, 0.2 + i * 0.36, 0, 0.11, 0.36, 0.11, i % 2 ? WHITE : BLACK, nc);
    b.cylinder(0, 0, 0, 0.07, 2.6, BLACK);
    b.box(0, 2.78, 0, 0.36, 0.36, 0.36, 0xff9a1c, nc);
    // Zigzag lines on both approaches, by the kerb.
    for (const dir of [-1, 1]) {
      for (let j = 0; j < 8; j++) {
        const sp = spot(cross + dir * (3.5 + j * 1.3), half - 0.6 + (j % 2 ? 0.25 : -0.25), side);
        frame(sp, true);
        b.box(0, 0.012, 0, 1.35, 0.02, 0.12, WHITE, { collide: false, yawDeg: j % 2 ? 20 : -20 });
      }
      // Stop lines.
      const sl = spot(cross + dir * 2.2, half / 2, side);
      frame(sl, true);
      b.box(0, 0.012, 0, 0.3, 0.02, half - 0.4, WHITE, nc);
    }
  }

  // --- Double yellow lines along both kerbs past the shops (not over the crossing's zigzags).
  for (const side of [-1, 1]) {
    // Painted as one unbroken ribbon each, so they follow the bend and the slope.
    for (const [from, to] of [[-60, cross - 15], [cross + 15, 60]] as const) {
      for (const off of [half - 0.43, half - 0.27]) b.raw(line(from, to, off, side, 0.07));
    }
  }

  // --- Bus stops: a shelter and a flag pole with a bench, both on the far side (clear of the pub and shops).
  {
    frame(spot(28, wallside - 0.4, -1));
    const w = 3.6;
    b.box(0, 2.4, 0.55, w + 0.2, 0.1, 1.6, 0x3a3e44); // roof
    for (const x of [-w / 2, w / 2]) {
      b.box(x, 1.2, 0.55, 0.08, 2.4, 0.08, 0x3a3e44, nc);
      b.box(x, 1.25, 0.95, 0.06, 2.1, 0.8, 0x9fc4d4, nc); // end panels (glass)
    }
    b.box(0, 1.25, 1.33, w, 2.1, 0.05, 0x9fc4d4); // back glass
    b.box(0, 2.15, 1.3, w, 0.28, 0.06, 0x202830, nc); // timetable strip
    b.box(0, 0.48, 1.05, w - 0.6, 0.06, 0.32, 0x8a8f95, nc); // perch seat
    b.box(-w / 2 - 0.4, 1.55, -0.1, 0.1, 3.1, 0.1, 0x8a8f95, nc); // flag pole
    b.box(-w / 2 - 0.4, 2.95, -0.1, 0.06, 0.5, 0.5, RED, nc);
  }
  {
    frame(spot(-26, wallside - 0.4, -1));
    b.box(0, 1.55, 0, 0.1, 3.1, 0.1, 0x8a8f95, nc);
    b.box(0, 2.95, 0, 0.06, 0.5, 0.5, RED, nc);
    b.box(1.6, 0.45, 0.6, 1.8, 0.06, 0.45, 0x6b4f3a); // bench
    b.box(1.6, 0.75, 0.82, 1.8, 0.45, 0.05, 0x6b4f3a, nc);
  }

  // --- Post box and a phone box on the shops' side, near the crossing.
  {
    frame(spot(-7, wallside, 1));
    b.cylinder(0, 0, 0, 0.3, 1.45, RED);
    b.cylinder(0, 1.45, 0, 0.34, 0.12, RED, nc);
    b.box(0, 1.15, -0.3, 0.3, 0.05, 0.03, BLACK, nc); // slot
    frame(spot(9, wallside - 0.2, 1));
    b.box(0, 0.05, 0, 1.0, 0.1, 1.0, 0x6a6a66, nc);
    b.box(0, 1.3, 0, 0.9, 2.5, 0.9, RED);
    b.box(0, 2.65, 0, 1.0, 0.2, 1.0, RED, nc);
    for (const sd of [-1, 1]) for (let r = 0; r < 4; r++) b.box(0, 0.9 + r * 0.38, sd * 0.455, 0.65, 0.3, 0.02, 0x9fc4d4, nc);
    b.box(0, 2.45, -0.455, 0.6, 0.12, 0.02, WHITE, nc);
  }

  // --- Benches and a cycle stand out front of the shops.
  for (const s of [-13, 14]) {
    frame(spot(s, wallside, 1));
    b.box(0, 0.45, 0, 1.9, 0.06, 0.5, 0x6b4f3a);
    b.box(0, 0.75, 0.23, 1.9, 0.45, 0.05, 0x6b4f3a, nc);
    for (const x of [-0.8, 0.8]) b.box(x, 0.22, 0, 0.07, 0.44, 0.45, 0x2f3236, nc);
  }
  frame(spot(-18, kerbside + 0.3, 1));
  for (let i = 0; i < 3; i++) {
    b.box(-1 + i, 0.42, -0.3, 0.06, 0.84, 0.06, 0x8a8f95, nc);
    b.box(-1 + i, 0.84, 0, 0.06, 0.06, 0.6, 0x8a8f95, nc);
    b.box(-1 + i, 0.42, 0.3, 0.06, 0.84, 0.06, 0x8a8f95, nc);
  }

  // --- Bins along both kerbs.
  for (const [s, side] of [[-34, 1], [-4, -1], [20, 1], [40, -1], [-48, -1], [52, 1]] as const) {
    frame(spot(s, kerbside, side));
    addBin(b, 0, 0, 0, 'litter', 0x2d4a36, 0x23382a);
  }

  // --- Street trees in grilles along the far side's kerb, clear of the crossing and the bus stop.
  let k = 0;
  for (let s = -70; s <= 70; s += 13) {
    if (Math.abs(s - cross) < 8 || Math.abs(s + 26) < 4 || (s > 0 && s < 62)) continue; // (none where the bus pulls in and out)
    frame(spot(s, kerbside + 0.1, -1));
    const h = 3.4 + (k % 3) * 0.5;
    const g = [0x3f6e2c, 0x4a7a32, 0x376426][k++ % 3]!;
    b.box(0, 0.02, 0, 1.3, 0.04, 1.3, 0x3a3a38, nc);
    b.cylinder(0, 0, 0, 0.15, h, 0x5a4532);
    b.box(0, h + 0.5, 0, 2.6, 1.6, 2.6, g, { collide: false, jitter: 0.2 });
    b.box(0.2, h + 1.5, -0.1, 1.9, 1.1, 1.9, g, { collide: false, jitter: 0.25 });
    b.box(-0.1, h + 2.2, 0.1, 1.1, 0.8, 1.1, g, { collide: false, jitter: 0.25 });
  }
}
