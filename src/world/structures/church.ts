import { Color, CylinderGeometry, type Object3D } from 'three';
import { mulberry32, type StaticBuilder } from '../builder';
import { makeSign } from '../sign';
import { put } from './park';

/*
 * St Aidan's: a flint-and-stone parish church on the hill, its broach spire
 * the thing you steer by from the air. The nave runs west to east (+X) from
 * the tower, with buttresses, pointed windows, a porch on the south side, and
 * a walled churchyard with a lychgate.
 */

const nc = { collide: false } as const;
const STONE = 0xa99f89;
const DRESS = 0xc9bfa5;
const DARK = 0x6f6757;
const SLATE = 0x4c545c;
const OAK = 0x4a3524;

export function buildChurch(b: StaticBuilder, glow: StaticBuilder): Object3D[] {
  const rand = mulberry32(1874);
  const shade = (c: number, k = 0.16) => new Color(c).multiplyScalar(1 - k / 2 + rand() * k);
  /** A wall in rows of long stones laid over a solid core, so it isn't one flat face. `face`: which way it looks. */
  const stones = (axis: 'x' | 'z', at: number, a0: number, a1: number, y0: number, y1: number, out: number, skip: (a: number, y: number) => boolean) => {
    for (let y = y0, r = 0; y < y1 - 0.2; y += 0.42, r++) {
      for (let a = a0 + (r % 2 ? 0.35 : 0); a < a1 - 0.2; ) {
        const len = 0.55 + rand() * 0.75;
        const end = Math.min(a1, a + len);
        const m = (a + end) / 2;
        if (rand() < 0.62 && !skip(m, y + 0.21)) {
          const c = shade(rand() < 0.12 ? DARK : STONE, 0.3);
          if (axis === 'x') b.box(m, y + 0.21, at + out * 0.015, end - a - 0.05, 0.36, 0.05, c, nc);
          else b.box(at + out * 0.015, y + 0.21, m, 0.05, 0.36, end - a - 0.05, c, nc);
        }
        a = end;
      }
    }
  };
  // ---- Nave: 15 x 7.6 m, walls 5 m, a steep slate roof.
  const [X0, X1, HZ, H] = [-6, 9, 3.8, 5];
  b.box((X0 + X1) / 2, H / 2, 0, X1 - X0, H, HZ * 2, 0x9b917c);
  b.box((X0 + X1) / 2, 0.3, 0, X1 - X0 + 0.4, 0.8, HZ * 2 + 0.4, DARK);
  b.pushFrame((X0 + X1) / 2, H, 0, 90);
  b.prism(0, 0, 0, HZ * 2 + 0.9, X1 - X0 + 0.5, 4.6, SLATE);
  b.popFrame();
  // Slate courses, ridge tiles and the coped gable with its cross.
  const pitch = (Math.atan2(4.6, HZ + 0.45) * 180) / Math.PI;
  const run = Math.hypot(4.6, HZ + 0.45);
  for (const s of [-1, 1]) for (let i = 0; i < 13; i++) {
    const t = (i + 0.5) / 13;
    b.box((X0 + X1) / 2, H + 4.6 * t + 0.05, s * (HZ + 0.45) * (1 - t) + s * 0.03, X1 - X0 + 0.5, 0.05, run / 13 + 0.03, shade(i % 2 ? SLATE : 0x565f67, 0.12), { ...nc, pitchDeg: s * (pitch - 4) });
  }
  b.box((X0 + X1) / 2, H + 4.64, 0, X1 - X0 + 0.6, 0.14, 0.24, 0x7a4a3a, nc);
  for (const s of [-1, 1]) b.box(X1 + 0.12, H + 2.3, s * (HZ + 0.45) / 2, 0.42, 0.22, run + 0.1, DRESS, { ...nc, pitchDeg: s * pitch });
  b.box(X1 + 0.12, H + 5.2, 0, 0.13, 1.0, 0.13, DRESS, nc);
  b.box(X1 + 0.12, H + 5.35, 0, 0.13, 0.13, 0.62, DRESS, nc);
  // Windows and buttresses down both sides.
  const bays = [-4.1, -1.1, 1.9, 4.9, 7.5];
  const wins = [-2.6, 0.4, 3.4, 6.3];
  for (const s of [-1, 1]) {
    stones('x', s * HZ, X0, X1, 0.7, H, s, (a, y) => wins.some((w) => Math.abs(a - w) < 1.0 && y > 1.3 && y < 4.6) || bays.some((w) => Math.abs(a - w) < 0.45) || (s > 0 && a < -3.6 + 1 && a > -4.9 - 1 && y < 3.6));
    for (const w of wins) if (!(s > 0 && w < -2)) lancet(b, glow, w, 1.5, s * HZ, s, 1.15, 2.4);
    for (const x of bays) {
      if (s > 0 && x < -3) continue;
      b.box(x, 1.5, s * (HZ + 0.42), 0.6, 3.0, 0.9, STONE);
      b.box(x, 3.4, s * (HZ + 0.25), 0.5, 1.4, 0.55, STONE, nc);
      b.box(x, 3.02, s * (HZ + 0.5), 0.68, 0.12, 0.85, DRESS, { ...nc, pitchDeg: s * 38 });
      b.box(x, 4.12, s * (HZ + 0.3), 0.58, 0.12, 0.6, DRESS, { ...nc, pitchDeg: s * 38 });
    }
    b.box((X0 + X1) / 2, H - 0.08, s * (HZ + 0.42), X1 - X0 + 0.4, 0.13, 0.14, 0x2b2f33, nc); // gutter
  }
  // The great east window, five lights under an arch.
  stones('z', X1, -HZ, HZ, 0.7, H, 1, (a, y) => Math.abs(a) < 1.9 && y > 1.2);
  for (let i = -2; i <= 2; i++) {
    const h = 3.1 - Math.abs(i) * 0.45;
    glow.box(X1 + 0.05, 1.5 + h / 2, i * 0.62, 0.02, h, 0.5, [0x5a7fc4, 0xc4584a, 0xd9ae4c, 0x4f9a72, 0x8a5bc0][i + 2]!, nc);
    b.box(X1 + 0.09, 1.5 + h / 2, i * 0.62 + 0.31, 0.12, h + 0.2, 0.1, DRESS, nc);
    b.box(X1 + 0.09, 1.55 + h, i * 0.62, 0.12, 0.14, 0.62, DRESS, { ...nc, pitchDeg: i * 24 });
  }
  b.box(X1 + 0.09, 3.0, -1.55, 0.12, 3.0, 0.1, DRESS, nc);
  b.box(X1 + 0.1, 1.42, 0, 0.3, 0.16, 3.5, DRESS, nc);

  // ---- Porch on the south side, with a plank door.
  b.pushFrame(-4.2, 0, HZ + 1.3);
  for (const s of [-1, 1]) b.box(s * 1.25, 1.2, 0, 0.35, 2.4, 2.6, STONE);
  b.box(0, 0.08, 0, 2.6, 0.2, 2.8, 0x8c867a);
  b.prism(0, 2.35, 0, 3.5, 3.0, 1.7, SLATE);
  for (const s of [-1, 1]) b.box(s * 0.78, 2.45, 1.38, 1.3, 0.2, 0.16, OAK, { ...nc, rollDeg: s * -42 });
  b.box(0, 2.35, 1.4, 2.9, 0.18, 0.16, OAK, nc);
  b.box(0, 1.25, -1.24, 1.5, 2.3, 0.1, OAK, nc);
  for (let i = -3; i <= 3; i++) b.box(i * 0.2, 1.25, -1.18, 0.02, 2.2, 0.03, 0x2c1f15, nc);
  for (const y of [0.7, 1.8]) b.box(-0.1, y, -1.16, 1.2, 0.08, 0.03, 0x1c1c1e, nc);
  glow.box(0, 2.15, 0, 0.18, 0.25, 0.18, 0xffd890, nc);
  b.popFrame();

  // ---- Tower: 5.2 m square, three stages, then the broach spire.
  const TX = -8.6;
  const R = 2.6;
  const TH = 13.5;
  b.box(TX, TH / 2, 0, R * 2, TH, R * 2, 0x9b917c);
  b.box(TX, 0.4, 0, R * 2 + 0.6, 1.0, R * 2 + 0.6, DARK);
  for (const y of [4.6, 9.0, TH]) b.box(TX, y, 0, R * 2 + 0.36, 0.22, R * 2 + 0.36, DRESS, nc);
  const west = (a: number, y: number) => (Math.abs(a) < 1.0 && y < 8.3) || (Math.abs(a) < 1.3 && y > 9.5 && y < 12.6);
  const plainFace = (a: number, y: number) => Math.abs(a) < 1.3 && y > 9.5 && y < 12.6;
  stones('z', TX - R, -R, R, 0.9, TH, -1, west);
  stones('z', TX + R, -R, R, 9.6, TH, 1, plainFace);
  for (const s of [-1, 1]) stones('x', s * R, TX - R, TX + R, 0.9, TH, s, (a, y) => plainFace(a - TX, y) || (Math.abs(a - TX) < 0.8 && y > 5.4 && y < 8.2));
  // Angle buttresses stepping in as they climb.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (const [y0, y1, d] of [[0, 4.6, 0.85], [4.6, 9, 0.55], [9, 12, 0.3]] as const) {
      b.box(TX + sx * (R - 0.35), (y0 + y1) / 2, sz * (R + d / 2), 0.62, y1 - y0, d, STONE, y0 ? nc : {});
      if (sx < 0) b.box(TX + sx * (R + d / 2), (y0 + y1) / 2, sz * (R - 0.35), d, y1 - y0, 0.62, STONE, y0 ? nc : {});
      b.box(TX + sx * (R - 0.35), y1, sz * (R + d / 2), 0.7, 0.12, d + 0.12, DRESS, { ...nc, pitchDeg: sz * 34 });
    }
    // Corner pinnacles.
    b.box(TX + sx * (R - 0.15), TH + 0.7, sz * (R - 0.15), 0.42, 1.3, 0.42, DRESS, nc);
    put(b, new CylinderGeometry(0.01, 0.34, 1.1, 4).rotateY(Math.PI / 4), TX + sx * (R - 0.15), TH + 1.9, sz * (R - 0.15), DRESS);
  }
  // Battlements.
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
    const p = -R + 0.7 + i * ((R * 2 - 1.4) / 5);
    b.box(TX + p, TH + 0.45, s * R, 0.5, 0.75, 0.24, STONE, nc);
    b.box(TX + s * R, TH + 0.45, p, 0.24, 0.75, 0.5, STONE, nc);
  }
  for (const s of [-1, 1]) {
    b.box(TX, TH + 0.2, s * R, R * 2, 0.4, 0.22, STONE, nc);
    b.box(TX + s * R, TH + 0.2, 0, 0.22, 0.4, R * 2, STONE, nc);
  }
  // Belfry louvres all round, a clock on two sides, the west door and window over it.
  for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    b.pushFrame(TX + dx * R, 0, dz * R, dx ? (dx > 0 ? 90 : -90) : dz < 0 ? 0 : 180);
    // (Local −Z now points out of the wall.)
    for (const s of [-0.55, 0.55]) {
      b.box(s, 11, -0.02, 0.8, 2.5, 0.12, 0x1c1a17, nc);
      for (let i = 0; i < 8; i++) b.box(s, 9.95 + i * 0.3, -0.08, 0.76, 0.05, 0.24, 0x5a5245, { ...nc, pitchDeg: 35 });
      for (const e of [-0.46, 0.46]) b.box(s + e, 11, -0.08, 0.14, 2.5, 0.16, DRESS, nc);
      for (const e of [-1, 1]) b.box(s + e * 0.24, 12.42, -0.08, 0.62, 0.15, 0.18, DRESS, { ...nc, rollDeg: e * -42 });
    }
    if (dx < 0 || dz > 0) {
      put(b, new CylinderGeometry(0.86, 0.86, 0.12, 28).rotateX(Math.PI / 2), 0, 6.8, -0.06, 0x1d2b45);
      put(b, new CylinderGeometry(0.72, 0.72, 0.14, 28).rotateX(Math.PI / 2), 0, 6.8, -0.07, 0xf0ead8);
      for (let i = 0; i < 12; i++) b.box(Math.sin((i / 12) * 6.283) * 0.6, 6.8 + Math.cos((i / 12) * 6.283) * 0.6, -0.16, 0.05, i % 3 ? 0.1 : 0.18, 0.02, 0x1a1a1c, { ...nc, rollDeg: -i * -30 });
      b.box(0.12, 6.93, -0.17, 0.05, 0.42, 0.02, 0x1a1a1c, { ...nc, rollDeg: 42 });
      b.box(-0.16, 7.0, -0.17, 0.04, 0.6, 0.02, 0x1a1a1c, { ...nc, rollDeg: -38 });
    }
    b.popFrame();
  }
  b.pushFrame(TX - R, 0, 0, -90);
  b.box(0, 1.35, -0.03, 1.5, 2.5, 0.12, OAK, nc);
  for (const e of [-1, 1]) {
    b.box(e * 0.85, 1.35, -0.1, 0.22, 2.7, 0.26, DRESS, nc);
    b.box(e * 0.46, 3.0, -0.1, 1.1, 0.22, 0.26, DRESS, { ...nc, rollDeg: e * -44 });
    b.box(e * 0.4, 2.72, -0.03, 0.75, 0.6, 0.12, OAK, { ...nc, rollDeg: e * -44 });
  }
  b.popFrame();

  // The spire: eight sides rising 15 m off the square, small gabled lights part way, and a weathercock.
  const S0 = TH + 0.2;
  put(b, flat(new CylinderGeometry(0.05, 2.32, 15, 8, 1).rotateY(Math.PI / 8)), TX, S0 + 7.5, 0, 0x5d666c);
  for (let i = 1; i < 14; i++) {
    const r = 2.3 * (1 - i / 14.6);
    put(b, flat(new CylinderGeometry(r - 0.02, r + 0.03, 0.09, 8, 1).rotateY(Math.PI / 8)), TX, S0 + i * 1.03, 0, i % 3 ? 0x687279 : 0x788288);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(b, flat(new CylinderGeometry(0.02, 1.05, 3.2, 4, 1)), TX + sx * 1.5, S0 + 1.3, sz * 1.5, 0x5d666c);
  for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    b.pushFrame(TX + dx * 1.7, S0 + 3.2, dz * 1.7, dx ? (dx > 0 ? 90 : -90) : dz < 0 ? 0 : 180);
    b.box(0, 0.4, 0, 0.6, 1.0, 0.6, DRESS, nc);
    b.box(0, 0.4, -0.31, 0.36, 0.8, 0.02, 0x1c1a17, nc);
    put(b, flat(new CylinderGeometry(0.02, 0.56, 0.75, 4, 1).rotateY(Math.PI / 4)), 0, 1.25, 0, 0x5d666c);
    b.popFrame();
  }
  b.cylinder(TX, S0 + 14.8, 0, 0.04, 1.7, 0x2b2f33, nc);
  b.box(TX, S0 + 15.8, 0, 0.9, 0.05, 0.05, 0xd2a83e, nc);
  b.box(TX + 0.1, S0 + 16.55, 0, 0.62, 0.26, 0.04, 0xd2a83e, nc);
  b.box(TX + 0.42, S0 + 16.75, 0, 0.16, 0.34, 0.04, 0xd2a83e, nc);
  // Something solid for drones to hit, stepping in with the spire.
  for (let i = 0; i < 6; i++) {
    const w = 2.0 * 2 * (1 - (i + 0.35) / 6.3);
    b.collider(TX, S0 + 1.25 + i * 2.5, 0, w, 2.5, w);
  }

  churchyard(b, rand, shade);
  const s = makeSign("ST AIDAN'S", 1.7, 0.42, '#1d2b45', '#f0e6c8');
  s.position.copy(b.toWorld(-13.95, 1.6, 9.6));
  s.rotation.y = -Math.PI / 2;
  b.box(-13.88, 1.35, 9.6, 0.08, 1.1, 1.95, OAK, nc);
  for (const z of [8.75, 10.45]) b.box(-13.88, 0.9, z, 0.11, 1.8, 0.11, OAK, nc);
  return [s];
}

function flat<T extends CylinderGeometry>(g: T): T {
  const f = g.toNonIndexed() as T;
  f.computeVertexNormals();
  return f;
}

/** A pointed window: glowing glass behind two lights, stone round it, a sill below. `s`: the side it faces (±Z). */
function lancet(b: StaticBuilder, glow: StaticBuilder, x: number, y: number, z: number, s: number, w: number, h: number): void {
  const f = z + s * 0.05;
  const panes = [0x5a7fc4, 0xc4584a, 0xd9ae4c, 0x4f9a72];
  for (const e of [-1, 1]) {
    for (let k = 0; k < 4; k++) glow.box(x + e * w * 0.24, y + (h * (k + 0.5)) / 4, f, w * 0.4, h / 4 - 0.05, 0.02, panes[(k + (e > 0 ? 2 : 0) + Math.round(Math.abs(x))) % 4]!, nc);
    glow.box(x + e * w * 0.2, y + h + 0.17, f, w * 0.3, 0.3, 0.02, 0xd9ae4c, nc);
    b.box(x + e * (w / 2 + 0.09), y + h / 2, f, 0.2, h + 0.1, 0.24, DRESS, nc);
    b.box(x + e * w * 0.27, y + h + 0.33, f, w * 0.82, 0.18, 0.26, DRESS, { ...nc, rollDeg: e * -46 });
  }
  b.box(x, y + (h + 0.35) / 2, f + s * 0.03, 0.09, h + 0.35, 0.12, DRESS, nc);
  b.box(x, y - 0.08, f + s * 0.08, w + 0.5, 0.16, 0.34, DRESS, nc);
}

function churchyard(b: StaticBuilder, rand: () => number, shade: (c: number, k?: number) => Color): void {
  // The wall round it, in short runs that step with the slope; gaps for the lychgate (west) and the drive (south).
  const [x0, x1, z0, z1] = [-14.6, 15.4, -14.2, 12.4];
  const run = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.round(Math.hypot(bx - ax, bz - az) / 1.25);
    for (let i = 0; i < n; i++) {
      const x = ax + ((bx - ax) * (i + 0.5)) / n;
      const z = az + ((bz - az) * (i + 0.5)) / n;
      const along = bx !== ax;
      const h = 1.05 + (i % 3) * 0.03;
      b.box(x, h / 2, z, along ? 1.27 : 0.42, h, along ? 0.42 : 1.27, shade(STONE, 0.2));
      b.box(x, h + 0.05, z, along ? 1.27 : 0.55, 0.14, along ? 0.55 : 1.27, shade(DARK, 0.12), nc);
    }
  };
  run(x0, z0, x1, z0);
  run(x1, z0, x1, z1);
  run(x1, z1, -4.6, z1);
  run(-10.2, z1, x0, z1);
  run(x0, z1, x0, 2.9);
  run(x0, -0.9, x0, z0);
  // Lychgate: oak posts and a tiled roof over the way in.
  b.pushFrame(x0, 0, 1);
  for (const sx of [-0.8, 0.8]) for (const sz of [-1.55, 1.55]) {
    b.box(sx, 0.3, sz, 0.5, 0.7, 0.5, STONE);
    b.box(sx, 1.5, sz, 0.2, 2.0, 0.2, OAK);
    b.box(sx, 2.2, sz * 0.8, 0.12, 0.12, 0.85, OAK, { ...nc, pitchDeg: Math.sign(sz) * 45 });
  }
  for (const sx of [-0.8, 0.8]) b.box(sx, 2.55, 0, 0.18, 0.2, 3.5, OAK);
  b.prism(0, 2.65, 0, 3.0, 4.2, 1.5, 0x8a4a38);
  b.popFrame();
  // Graves: rounded and squared stones, crosses and table tombs, leaning a little, in loose rows.
  const free = (x: number, z: number) => !(x > -12.2 && x < 10.4 && Math.abs(z) < 6.6) && !(z > 4 && z < 9.8) && !(x < -9 && z > -2 && z < 4);
  for (let gx = x0 + 1.8; gx < x1 - 1; gx += 1.9) for (let gz = z0 + 1.6; gz < z1 - 1; gz += 2.4) {
    const x = gx + (rand() - 0.5) * 0.5;
    const z = gz + (rand() - 0.5) * 0.4;
    if (!free(x, z) || rand() < 0.22) continue;
    const c = shade([0x8f8b80, 0x9c978a, 0x7c7a74, 0x6e716f][Math.floor(rand() * 4)]!, 0.2);
    const tilt = { rollDeg: (rand() - 0.5) * 9, pitchDeg: (rand() - 0.5) * 10, yawDeg: 90 + (rand() - 0.5) * 10 };
    const kind = rand();
    if (kind < 0.5) {
      const h = 0.75 + rand() * 0.35;
      b.box(x, h / 2, z, 0.62, h, 0.13, c, tilt);
      put(b, new CylinderGeometry(0.31, 0.31, 0.13, 14).rotateX(Math.PI / 2), x, h, z, c.getHex(), [1, 1, 1], (tilt.yawDeg * Math.PI) / 180);
    } else if (kind < 0.72) {
      b.box(x, 0.12, z, 0.62, 0.26, 0.42, c, { ...nc, yawDeg: tilt.yawDeg });
      b.box(x, 0.75, z, 0.15, 1.15, 0.13, c, tilt);
      b.box(x, 0.98, z, 0.56, 0.15, 0.13, c, { ...tilt, collide: false });
    } else if (kind < 0.85) {
      b.box(x, 0.36, z, 0.85, 0.6, 1.8, c, { yawDeg: 90 });
      b.box(x, 0.7, z, 1.0, 0.12, 2.0, shade(DRESS), { ...nc, yawDeg: 90 });
    } else b.box(x, 0.5, z, 0.7, 1.0, 0.14, c, tilt);
    if (rand() < 0.25) for (let k = 0; k < 4; k++) b.box(x - 0.35 + rand() * 0.2, 0.14, z - 0.2 + k * 0.12, 0.1, 0.12, 0.1, [0xd8433c, 0xf0c03a, 0xf3efe2, 0xe67fae][k]!, nc);
  }
}

/** By the porch and the lychgate, relative to the church. */
export const CHURCH_LIGHTS: [number, number, number][] = [[-4.2, 2.6, 6.8], [-15.6, 2.5, 1]];
