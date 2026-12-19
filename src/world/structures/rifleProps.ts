import type { StaticBuilder } from '../builder';

/**
 * Props for the Warehouse rifle arena. Every prop draws its detail without
 * colliders and adds one collider box matching its outline, so what you see
 * is what stops you (and your bullets). All in the builder's current frame,
 * y 0 the floor.
 */
const nc = { collide: false } as const;
const ncj = (j: number) => ({ collide: false, jitter: j });

/** A small seeded random source, so the dressing is the same for everyone. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UPRIGHT = 0x2f5fa0;
const BEAM = 0xe0731d;
const DECK = 0x6e7276;
const PALLET = 0xae8b5c;
const WRAP = [0xd9dde0, 0xcfd6db, 0xe3e1d8];
const CARTON = [0xb08a58, 0xa47c4c, 0xc29a64, 0x9b7448, 0x8d6a42];
const DRUM = [0x2f5d9b, 0xb8352b, 0x3b7a3f, 0x2c2c2c];
const SACK = [0xd8cfb5, 0xc9bd9a];

/** One pallet: deck boards and three runners. */
function pallet(b: StaticBuilder, x: number, z: number, sx: number, sz: number, yaw = 0): void {
  b.pushFrame(x, 0, z, yaw);
  for (let i = 0; i < 5; i++) b.box(0, 0.13, -sz / 2 + 0.06 + (i * (sz - 0.12)) / 4, sx, 0.025, 0.1, PALLET, ncj(0.15));
  for (const dx of [-sx / 2 + 0.05, 0, sx / 2 - 0.05]) b.box(dx, 0.06, 0, 0.1, 0.1, sz, PALLET, ncj(0.15));
  b.popFrame();
}

/** Cartons stacked on a pallet up to `h` (m), in a few sizes. */
function cartons(b: StaticBuilder, rnd: () => number, x: number, z: number, sx: number, sz: number, h: number): number {
  let top = 0.145;
  const nx = sx > 1.6 ? 3 : 2;
  const nz = sz > 1.6 ? 3 : 2;
  const cw = sx / nx;
  const cd = sz / nz;
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    let y = 0.145;
    while (y < h - 0.15) {
      const ch = Math.min(0.32 + rnd() * 0.22, h - y);
      const c = CARTON[Math.floor(rnd() * CARTON.length)]!;
      const px = x - sx / 2 + cw * (i + 0.5);
      const pz = z - sz / 2 + cd * (k + 0.5);
      b.box(px, y + ch / 2, pz, cw - 0.03, ch - 0.01, cd - 0.03, c, ncj(0.12));
      if (rnd() < 0.35) b.box(px, y + ch / 2, pz - cd / 2 + 0.01, cw * 0.5, 0.05, 0.004, 0xd8d0b8, nc); // tape / label
      y += ch;
      top = Math.max(top, y);
    }
  }
  return top;
}

/** A shrink-wrapped load: a pale block with straps, slightly uneven. */
function wrapped(b: StaticBuilder, rnd: () => number, x: number, z: number, sx: number, sz: number, h: number): number {
  const c = WRAP[Math.floor(rnd() * WRAP.length)]!;
  b.box(x, 0.145 + (h - 0.145) / 2, z, sx - 0.02, h - 0.145, sz - 0.02, c, ncj(0.06));
  for (const t of [0.25, 0.75]) b.box(x, 0.145 + (h - 0.145) * t, z, sx + 0.01, 0.04, sz + 0.01, 0x3d4a5a, nc);
  if (rnd() < 0.5) b.box(x, h + 0.01, z, sx * 0.6, 0.02, sz * 0.6, 0xc9cfd4, nc);
  return h;
}

/** Sacks in layers. */
function sacks(b: StaticBuilder, rnd: () => number, x: number, z: number, sx: number, sz: number, h: number): number {
  let y = 0.145;
  let layer = 0;
  while (y < h - 0.12) {
    const n = 3;
    for (let i = 0; i < n; i++) {
      const c = SACK[Math.floor(rnd() * SACK.length)]!;
      if (layer % 2) b.box(x - sx / 2 + (sx / n) * (i + 0.5), y + 0.09, z, sx / n - 0.04, 0.18, sz - 0.08, c, ncj(0.1));
      else b.box(x, y + 0.09, z - sz / 2 + (sz / n) * (i + 0.5), sx - 0.08, 0.18, sz / n - 0.04, c, ncj(0.1));
    }
    y += 0.18;
    layer++;
  }
  return y;
}

/** Drums on a pallet. */
function drums(b: StaticBuilder, rnd: () => number, x: number, z: number, sx: number, sz: number): void {
  const c = DRUM[Math.floor(rnd() * DRUM.length)]!;
  for (const dx of [-0.3, 0.3]) for (const dz of [-0.3, 0.3]) {
    if (Math.abs(dx) * 2 > sx || Math.abs(dz) * 2 > sz) continue;
    b.cylinder(x + dx, 0.145, z + dz, 0.28, 0.88, c, ncj(0.1));
    b.cylinder(x + dx, 0.145 + 0.3, z + dz, 0.285, 0.04, 0x1d1d1d, nc);
    b.cylinder(x + dx, 0.145 + 0.6, z + dz, 0.285, 0.04, 0x1d1d1d, nc);
  }
}

/** A loaded pallet of size sx × sz, `h` tall, chosen kind of load. Collider included. */
export function loadedPallet(b: StaticBuilder, rnd: () => number, x: number, z: number, sx: number, sz: number, h: number, kind?: 'cartons' | 'wrap' | 'sacks' | 'drums'): void {
  pallet(b, x, z, sx, sz);
  const k = kind ?? (['cartons', 'wrap', 'sacks'] as const)[Math.floor(rnd() * 3)]!;
  let top = h;
  if (k === 'cartons') top = cartons(b, rnd, x, z, sx, sz, h);
  else if (k === 'wrap') top = wrapped(b, rnd, x, z, sx, sz, h);
  else if (k === 'drums') drums(b, rnd, x, z, sx, sz);
  else top = sacks(b, rnd, x, z, sx, sz, Math.min(h, 1.3));
  b.collider(x, top / 2, z, sx, top, sz);
}

/**
 * Full-height cover: two or three loaded pallets stacked to `h` (2.4 m: too
 * tall to vault, so it stays cover). Collider is the whole block.
 */
export function palletStack(b: StaticBuilder, rnd: () => number, x: number, z: number, sx: number, sz: number, h = 2.4): void {
  const tiers = h > 2 ? 2 : 1;
  const th = h / tiers;
  for (let t = 0; t < tiers; t++) {
    b.pushFrame(0, t * th, 0);
    pallet(b, x, z, sx, sz);
    const k = rnd();
    const top = k < 0.45 ? cartons(b, rnd, x, z, sx, sz, th) : k < 0.8 ? wrapped(b, rnd, x, z, sx, sz, th) : sacks(b, rnd, x, z, sx, sz, th);
    b.popFrame();
    // Solid from the floor (or the tier below) to the top of what's drawn.
    b.collider(x, t * th + top / 2, z, sx, top, sz);
  }
}

/** A wooden crate with corner battens and cross braces. */
export function crate(b: StaticBuilder, rnd: () => number, x: number, z: number, sx: number, sy: number, sz: number, y = 0): void {
  const c = [0x9b7a4c, 0x8e6f43, 0xa88757][Math.floor(rnd() * 3)]!;
  b.box(x, y + sy / 2, z, sx, sy, sz, c, ncj(0.1));
  const bt = 0x6e5432;
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) b.box(x + dx * (sx / 2 - 0.03), y + sy / 2, z + dz * (sz / 2 - 0.03), 0.08, sy + 0.01, 0.08, bt, nc);
  for (const dy of [0.04, sy - 0.04]) {
    b.box(x, y + dy, z - sz / 2, sx + 0.01, 0.07, 0.02, bt, nc);
    b.box(x, y + dy, z + sz / 2, sx + 0.01, 0.07, 0.02, bt, nc);
    b.box(x - sx / 2, y + dy, z, 0.02, 0.07, sz + 0.01, bt, nc);
    b.box(x + sx / 2, y + dy, z, 0.02, 0.07, sz + 0.01, bt, nc);
  }
  if (rnd() < 0.6) b.box(x, y + sy * 0.55, z - sz / 2 - 0.006, sx * 0.4, sy * 0.18, 0.004, 0x2a2a2a, nc); // stencil
  b.collider(x, y + sy / 2, z, sx, sy, sz);
}

/** Crates stacked to full height (2.4 m) in two layers, the top one smaller. */
export function crateStack(b: StaticBuilder, rnd: () => number, x: number, z: number, sx: number, sz: number): void {
  crate(b, rnd, x, z, sx, 1.3, sz);
  crate(b, rnd, x + (rnd() - 0.5) * 0.12, z + (rnd() - 0.5) * 0.12, sx - 0.2, 1.1, sz - 0.2, 1.3);
}

/**
 * Pallet racking from x0 to x1 (x0 < x1) centred on z, 1.2 m deep, 4 m tall:
 * blue uprights, orange beams on three levels, wire decks, a mesh back panel
 * down the middle (so it reads as solid, like its collider), stock on every
 * level. A label on each bay.
 */
export function rack(b: StaticBuilder, rnd: () => number, x0: number, x1: number, z: number, levels = [0, 1.45, 2.9, 4.35], H = 5.6): void {
  const D = 1.2;
  const bays = Math.max(1, Math.round((x1 - x0) / 2.7));
  const bw = (x1 - x0) / bays;
  for (let i = 0; i <= bays; i++) {
    const x = x0 + i * bw;
    for (const dz of [-D / 2 + 0.05, D / 2 - 0.05]) {
      b.box(x, H / 2, z + dz, 0.09, H, 0.09, UPRIGHT, nc);
      b.collider(x, H / 2, z + dz, 0.09, H, 0.09);
    }
    for (let y = 0.4; y < H; y += 0.6) b.box(x, y, z, 0.04, 0.04, D - 0.1, UPRIGHT, nc); // bracing
    b.box(x, 0.02, z, 0.22, 0.04, D + 0.06, 0x8a8d90, nc); // foot plates
  }
  for (const y of levels) {
    const top = y + 0.16;
    if (y > 0) for (const dz of [-D / 2 + 0.05, D / 2 - 0.05]) b.box((x0 + x1) / 2, y + 0.08, z + dz, x1 - x0, 0.12, 0.07, BEAM, nc);
    if (y > 0) b.box((x0 + x1) / 2, y + 0.15, z, x1 - x0 - 0.1, 0.02, D - 0.12, DECK, nc);
    if (y > 0) b.collider((x0 + x1) / 2, y + 0.1, z, x1 - x0, 0.14, D); // beams and deck
    for (let i = 0; i < bays; i++) {
      const bx = x0 + bw * (i + 0.5);
      for (const side of [-1, 1]) {
        const k = rnd();
        if (k < 0.08) continue;
        const pz = z + side * 0.3;
        const lh = Math.min(1.18, (levels.find((l) => l > y) ?? H) - top - 0.08);
        // What a bullet stops on: the load on this pallet (drawn loads are 70–100% of lh tall).
        // Each load gets a collider its own size, so bullets stop on stock and pass the gaps above it.
        const hh = k < 0.45 ? lh * (0.7 + rnd() * 0.3) : k < 0.75 ? lh * (0.75 + rnd() * 0.25) : k < 0.88 ? lh * 0.8 : Math.min(0.88, lh);
        b.pushFrame(0, top - 0.02, 0);
        let lt = hh;
        if (k < 0.45) {
          pallet(b, bx, pz, bw - 0.4, 0.52);
          lt = cartons(b, rnd, bx, pz, bw - 0.4, 0.52, hh);
        } else if (k < 0.75) {
          pallet(b, bx, pz, bw - 0.4, 0.52);
          lt = wrapped(b, rnd, bx, pz, bw - 0.4, 0.52, hh);
        } else if (k < 0.88) {
          pallet(b, bx, pz, bw - 0.4, 0.52);
          lt = sacks(b, rnd, bx, pz, bw - 0.4, 0.52, hh);
        } else {
          for (const dx of [-0.45, 0.45]) b.cylinder(bx + dx, 0.13, pz, 0.24, Math.min(0.88, lh), DRUM[Math.floor(rnd() * DRUM.length)]!, ncj(0.1));
        }
        b.popFrame();
        if (k < 0.88) {
          b.collider(bx, top - 0.02 + (0.145 + lt) / 2, pz, bw - 0.4, lt - 0.145, 0.52);
          b.collider(bx, top - 0.02 + 0.13, pz, bw - 0.4, 0.03, 0.52); // pallet top boards
          for (const dx of [-(bw - 0.4) / 2 + 0.05, 0, (bw - 0.4) / 2 - 0.05]) b.collider(bx + dx, top - 0.02 + 0.06, pz, 0.1, 0.1, 0.52); // pallet runners
        } else b.collider(bx, top - 0.02 + 0.13 + hh / 2, pz, 1.4, hh, 0.5);
      }
      if (y === levels[1]) for (const side of [-1, 1]) b.box(bx, y + 0.08, z + side * (D / 2 + 0.01), 0.22, 0.09, 0.005, 0xf2f2f0, nc); // bay labels
    }
  }
  // The whole rack is solid to walk into, but bullets and eyes pass through the open gaps between shelves.
  b.collider((x0 + x1) / 2, H / 2, z, x1 - x0, H, D, { seeThrough: true });
}

/** A 20 ft shipping container lying along z (or x with alongX), corrugated, doors at one end. */
export function container(b: StaticBuilder, x: number, z: number, len: number, color: number, alongX = false, h = 2.6): void {
  const W = 2.44;
  b.pushFrame(x, 0, z, alongX ? 90 : 0);
  b.box(0, h / 2, 0, W - 0.06, h, len - 0.06, color, ncj(0.05));
  for (let t = -len / 2 + 0.15; t < len / 2 - 0.1; t += 0.3) for (const s of [-1, 1]) b.box(s * (W / 2 - 0.02), h / 2, t, 0.04, h - 0.18, 0.12, color, ncj(0.08));
  for (const s of [-1, 1]) for (const e of [-1, 1]) b.box(s * (W / 2 - 0.06), h / 2, e * (len / 2 - 0.06), 0.13, h, 0.13, 0x23272b, nc);
  b.box(0, h - 0.04, 0, W, 0.08, len, 0x23272b, nc);
  b.box(0, 0.06, 0, W, 0.12, len, 0x23272b, nc);
  // Doors and locking bars on the +z end.
  b.box(0, h / 2, len / 2 - 0.01, W - 0.2, h - 0.25, 0.03, color, ncj(0.05));
  for (const dx of [-0.75, -0.3, 0.3, 0.75]) b.box(dx, h / 2, len / 2 + 0.01, 0.04, h - 0.4, 0.04, 0x9a9da0, nc);
  b.box(0, h * 0.72, len / 2 + 0.005, 1.4, 0.3, 0.01, 0xe8e4d8, nc); // ID plate
  b.popFrame();
  b.collider(x, h / 2, z, alongX ? len : W, h, alongX ? W : len);
}

/** A counterbalance forklift, `yaw` degrees, with its forks down. Collider: body and mast (chest-high and a thin post). */
export function forklift(b: StaticBuilder, x: number, z: number, yaw: number, color: number): void {
  b.pushFrame(x, 0, z, yaw);
  b.box(0, 0.55, 0, 1.15, 0.7, 2.0, color, ncj(0.05));
  b.box(0, 0.75, -0.85, 1.12, 0.65, 0.5, 0x2c2e30, nc); // counterweight
  b.box(0, 1.0, 0.1, 0.7, 0.18, 0.6, 0x1d1f22, nc); // seat
  for (const dx of [-0.5, 0.5]) for (const dz of [-0.6, 0.55]) b.rod(dx, 0.28, dz, 0.28, 0.24, 0x1a1a1a, { collide: false, rollDeg: 90 });
  for (const dx of [-0.52, 0.52]) {
    b.box(dx, 1.55, 0.45, 0.06, 1.4, 0.06, 0x1d1f22, nc); // overhead guard posts
    b.box(dx, 1.55, -0.55, 0.06, 1.4, 0.06, 0x1d1f22, nc);
  }
  b.box(0, 2.25, -0.05, 1.12, 0.06, 1.1, 0x1d1f22, nc);
  for (const dx of [-0.3, 0.3]) b.box(dx, 1.3, 1.08, 0.1, 2.5, 0.12, 0x3a3c3f, nc); // mast
  b.box(0, 0.45, 1.16, 0.9, 0.5, 0.06, 0x3a3c3f, nc); // carriage
  for (const dx of [-0.25, 0.25]) b.box(dx, 0.06, 1.75, 0.12, 0.05, 1.1, 0x2a2c2e, nc); // forks
  b.box(0, 2.32, -0.6, 0.12, 0.1, 0.12, 0xffa21a, nc); // beacon
  b.collider(0, 0.6, 0, 1.2, 1.2, 2.5);
  b.collider(0, 1.3, 1.08, 0.75, 2.5, 0.2);
  b.collider(0, 2.25, -0.05, 1.12, 0.06, 1.1); // overhead guard
  for (const dx of [-0.52, 0.52]) for (const dz of [0.45, -0.55]) b.collider(dx, 1.55, dz, 0.06, 1.4, 0.06);
  b.popFrame();
}

/** A powered roller conveyor from x0 to x1 along x at z, 0.9 m tall, solid side skirts. */
export function conveyor(b: StaticBuilder, x0: number, x1: number, z: number, rnd: () => number): void {
  const L = x1 - x0;
  const cx = (x0 + x1) / 2;
  b.box(cx, 0.45, z, L, 0.7, 0.75, 0x3c4146, ncj(0.04)); // skirts / frame
  for (const s of [-1, 1]) b.box(cx, 0.86, z + s * 0.38, L, 0.12, 0.06, 0xe0b21d, nc);
  for (let x = x0 + 0.1; x < x1; x += 0.18) b.rod(x, 0.84, z, 0.035, 0.7, 0x9aa0a6, { collide: false, pitchDeg: 90, yawDeg: 90 });
  for (let x = x0 + 0.5; x < x1 - 0.4; x += 1.4 + rnd()) {
    const w = 0.5 + rnd() * 0.2;
    b.box(x, 1.05, z, w, 0.3, 0.45, CARTON[Math.floor(rnd() * CARTON.length)]!, ncj(0.1));
    b.collider(x, 1.05, z, w, 0.3, 0.45);
  }
  b.box(x0 + 0.2, 1.15, z + 0.5, 0.25, 0.35, 0.18, 0x2d3237, nc); // control box
  b.box(x0 + 0.2, 1.25, z + 0.6, 0.06, 0.06, 0.02, 0xd02020, nc);
  b.collider(cx, 0.46, z, L, 0.92, 0.8);
}

/** An office desk with a monitor, keyboard, chair and clutter. `yaw` turns it. Collider: the desk. */
export function desk(b: StaticBuilder, rnd: () => number, x: number, z: number, yaw: number): void {
  b.pushFrame(x, 0, z, yaw);
  b.box(0, 0.73, 0, 1.5, 0.04, 0.75, 0xc9b99a, ncj(0.05));
  for (const dx of [-0.7, 0.7]) b.box(dx, 0.36, 0, 0.05, 0.72, 0.7, 0x5a5e63, nc);
  b.box(0.45, 0.4, 0, 0.42, 0.6, 0.66, 0x6c7075, nc); // drawers
  b.box(0, 0.98, -0.2, 0.56, 0.34, 0.03, 0x15171a, nc); // monitor
  b.box(0, 0.98, -0.185, 0.5, 0.28, 0.005, rnd() < 0.5 ? 0x24405e : 0x1d3a2e, nc); // screen
  b.box(0, 0.79, -0.24, 0.08, 0.12, 0.05, 0x15171a, nc);
  b.box(0, 0.76, 0.08, 0.44, 0.02, 0.14, 0x1d1f22, nc); // keyboard
  if (rnd() < 0.6) b.box(-0.5, 0.79, 0.05, 0.22, 0.08, 0.3, 0xe8e6df, nc); // papers
  if (rnd() < 0.5) b.cylinder(0.55, 0.75, 0.15, 0.04, 0.1, 0xb33a2e, nc); // mug
  // Chair.
  b.box(0, 0.47, 0.6, 0.48, 0.08, 0.48, 0x23262a, nc);
  b.box(0, 0.8, 0.83, 0.46, 0.55, 0.06, 0x23262a, nc);
  b.box(0, 0.23, 0.6, 0.05, 0.42, 0.05, 0x5a5e63, nc);
  b.collider(0, 0.38, 0, 1.5, 0.76, 0.75);
  b.popFrame();
}

/** A four-drawer filing cabinet against a wall. */
export function cabinet(b: StaticBuilder, x: number, z: number, yaw: number, color = 0x8d9399): void {
  b.pushFrame(x, 0, z, yaw);
  b.box(0, 0.66, 0, 0.47, 1.32, 0.62, color, ncj(0.06));
  for (let i = 0; i < 4; i++) b.box(0, 0.18 + i * 0.32, 0.315, 0.16, 0.025, 0.02, 0x2a2c2e, nc);
  b.collider(0, 0.66, 0, 0.47, 1.32, 0.62);
  b.popFrame();
}

/** Hanging high-bay lamp: drop cable, dark shade, lit ring underneath (on `glow`). */
export function bayLamp(b: StaticBuilder, glow: StaticBuilder, x: number, z: number, y: number, roof: number): void {
  b.box(x, (y + roof) / 2 + 0.2, z, 0.02, roof - y - 0.4, 0.02, 0x1a1a1a, nc);
  b.cylinder(x, y, z, 0.32, 0.22, 0x2f3a33, nc);
  b.cylinder(x, y + 0.22, z, 0.12, 0.16, 0x2f3a33, nc);
  glow.cylinder(x, y - 0.015, z, 0.28, 0.02, 0xfff3d6, nc);
}

/** A strip light (fluorescent batten) along x, `len` long, at height y. */
export function batten(b: StaticBuilder, glow: StaticBuilder, x: number, z: number, y: number, len: number): void {
  b.box(x, y + 0.04, z, len, 0.06, 0.16, 0xdcdcd6, nc);
  glow.box(x, y, z, len - 0.08, 0.02, 0.1, 0xeef4ff, nc);
}

/** A thin floor decal (paint, stain, mark): `y` lifts overlapping ones apart. */
export function decal(b: StaticBuilder, x: number, z: number, sx: number, sz: number, color: number, yawDeg = 0, layer = 1): void {
  // Each layer sits 1.2 cm above the last, far enough apart that they never flicker through each other.
  b.box(x, layer * 0.012, z, sx, 0.004, sz, color, { collide: false, yawDeg });
}

/** Yellow and black hazard stripes along a strip from x0 to x1 at z (floor). */
export function hazardStrip(b: StaticBuilder, x0: number, x1: number, z: number, w = 0.3): void {
  decal(b, (x0 + x1) / 2, z, x1 - x0, w, 0xd8b21c, 0, 2);
  // Black stripes clipped to the strip (diagonal slabs would poke out past its edges).
  for (let x = x0 + 0.15; x < x1 - 0.1; x += 0.5) decal(b, x, z, 0.2, w, 0x1c1c1c, 0, 3);
}

/**
 * A wall of stacked crates along x (alongX) or z, `len` long and 2.4 m tall:
 * a solid bottom row, and a top row with narrow gaps at the fractions in
 * `slits` (0..1 along it), so you can peek and shoot through at standing eye
 * height. Every crate is its own collider, so the gaps are real.
 */
export function crateWall(b: StaticBuilder, rnd: () => number, x: number, z: number, len: number, alongX: boolean, slits: number[], depth = 1.0): void {
  const at = (a: number, w: number, y: number, h: number) => {
    const cx = alongX ? x + a : x;
    const cz = alongX ? z : z + a;
    crate(b, rnd, cx, cz, alongX ? w : depth, h, alongX ? depth : w, y);
  };
  const lay = (a0: number, a1: number, y: number, h: number) => {
    const n = Math.max(1, Math.round((a1 - a0) / 1.0));
    const w = (a1 - a0) / n;
    for (let i = 0; i < n; i++) at(a0 + w * (i + 0.5), w - 0.03, y, h);
  };
  lay(-len / 2, len / 2, 0, 1.25);
  const gap = 0.26;
  let from = -len / 2;
  for (const t of [...slits].sort((p, q) => p - q)) {
    const c = -len / 2 + t * len;
    if (c - gap / 2 - from > 0.4) lay(from, c - gap / 2, 1.27, 1.13);
    from = c + gap / 2;
  }
  if (len / 2 - from > 0.4) lay(from, len / 2, 1.27, 1.13);
}

/** A safety railing along x or z from a0 to a1 at `at`, standing on height y: top and knee rails, toe board, posts. */
export function railing(b: StaticBuilder, axis: 'x' | 'z', at: number, a0: number, a1: number, y: number): void {
  const len = a1 - a0;
  const mid = (a0 + a1) / 2;
  const P = (a: number, h: number, sa: number, sh: number, sc: number, color = 0xd8b21c) =>
    axis === 'x' ? b.box(a, y + h, at, sa, sh, sc, color, nc) : b.box(at, y + h, a, sc, sh, sa, color, nc);
  P(mid, 1.08, len, 0.06, 0.06);
  P(mid, 0.55, len, 0.05, 0.05);
  P(mid, 0.08, len, 0.15, 0.02, 0xc9a21a);
  const n = Math.max(1, Math.round(len / 1.5));
  for (let i = 0; i <= n; i++) P(a0 + (len * i) / n, 0.55, 0.05, 1.1, 0.05);
  // Solid to walk into, open to bullets and eyes.
  if (axis === 'x') b.collider(mid, y + 0.55, at, len, 1.1, 0.08, { seeThrough: true });
  else b.collider(at, y + 0.55, mid, 0.08, 1.1, len, { seeThrough: true });
}

/** A steel catwalk deck (x0..x1, z0..z1) at height y: grating, edge channels, cross beams underneath. */
export function catwalkDeck(b: StaticBuilder, x0: number, x1: number, z0: number, z1: number, y: number): void {
  b.slab(x0, x1, z0, z1, y, 0.14, 0x4a4f54);
  const alongX = x1 - x0 >= z1 - z0;
  const L = alongX ? x1 - x0 : z1 - z0;
  const W = alongX ? z1 - z0 : x1 - x0;
  // Grating bars on top (lifted clear of the deck, so they never shimmer) and channels along both edges below.
  for (let t = 0.25; t < W - 0.1; t += 0.25) {
    if (alongX) b.box((x0 + x1) / 2, y + 0.008, z0 + t, L, 0.012, 0.025, 0x33373b, nc);
    else b.box(x0 + t, y + 0.008, (z0 + z1) / 2, 0.025, 0.012, L, 0x33373b, nc);
  }
  for (const e of [0, 1]) {
    if (alongX) b.box((x0 + x1) / 2, y - 0.25, e ? z1 - 0.06 : z0 + 0.06, L, 0.22, 0.1, 0x3a3f44, nc);
    else b.box(e ? x1 - 0.06 : x0 + 0.06, y - 0.25, (z0 + z1) / 2, 0.1, 0.22, L, 0x3a3f44, nc);
  }
  for (let t = 1; t < L; t += 2) {
    if (alongX) b.box(x0 + t, y - 0.22, (z0 + z1) / 2, 0.08, 0.16, W, 0x3a3f44, nc);
    else b.box((x0 + x1) / 2, y - 0.22, z0 + t, W, 0.16, 0.08, 0x3a3f44, nc);
  }
}

/** A steel column from the floor to height h (square hollow section with a base plate). Collider included. */
export function post(b: StaticBuilder, x: number, z: number, h: number, size = 0.22): void {
  b.box(x, h / 2, z, size, h, size, 0x3e4449, nc);
  b.box(x, 0.02, z, size + 0.2, 0.04, size + 0.2, 0x6b7075, nc);
  b.collider(x, h / 2, z, size, h, size);
}
