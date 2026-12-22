import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshLambertMaterial, RepeatWrapping, SRGBColorSpace, type Object3D,
} from 'three';
import type { CollisionWorld } from '../../physics/collision';
import { mulberry32, type StaticBuilder } from '../builder';
import { TUNNEL } from '../layout';
import { LATE } from '../drawOrder';
import { CUT_TOP, groundColour, groundMaterial, lidAt, terrainHeight, tunnelLevel } from '../terrain';

/*
 * The road tunnel east of downtown: about 200 m straight through a grassy
 * ridge (terrain.ts), wide and tall enough to fly through at speed. A stone
 * portal is set into the hillside at each end, its wings stepping down with
 * the slope; the hill over the top is the same ground as all round it.
 *
 * Built in a frame at the tunnel's middle, heading from the west portal to the
 * east one: local −Z points east along the tube, X across it, y up from the
 * road. The ground climbs (or falls) in a straight line, so every long part
 * is sheared or pitched by the same gradient.
 */

/** Inside half-width (m): two lanes and a walkway each side. */
const W = 5.75;
/** Inside height (m) from the road to the ceiling. */
const H = 6.8;
/** Concrete thickness of walls and roof. */
const T = 0.7;
/** How far the ceiling's corners are cut off, so the opening reads as an arch. */
const HAUNCH = 1.5;
/** Width of each step of a portal's wings (m). */
const COURSE = 1.5;

const CONCRETE = 0x8d8b86;
const LINING = 0xa3a198;
const STONE = 0x857d6f;
const DRESSED = 0xa9a18f;
const TILE = 0xd9d4c4;
const KERB = 0xa8a49c;
const STRIPE = 0xe0b02a;
const STEEL = 0x4c5054;
const LAMP = 0xfff1c8;
const EXIT_SIGN = 0x2fd06a;

const nc = { collide: false } as const;

/** Builds the tunnel; returns its lights (unlit, so they glow in the dark) and the hill over it. */
export function buildTunnel(b: StaticBuilder, collision: CollisionWorld): Object3D[] {
  const [ax, az] = TUNNEL.a;
  const [bx, bz] = TUNNEL.b;
  const length = Math.hypot(bx - ax, bz - az);
  const half = length / 2;
  const ya = tunnelLevel(0);
  const yb = tunnelLevel(1);
  const grade = (yb - ya) / length; // rise per metre towards −Z (east)
  const pitch = (Math.atan(grade) * 180) / Math.PI;
  const headingDeg = (Math.atan2(bx - ax, -(bz - az)) * 180) / Math.PI;
  const midY = (ya + yb) / 2;
  b.setFrame((ax + bx) / 2, midY, (az + bz) / 2, headingDeg);
  /** Road height at local z (the frame origin is the road at the middle). */
  const yAt = (z: number) => -z * grade;
  const long = { pitchDeg: pitch } as const;

  // ---- The tube: walls, roof with its corners cut off, walkways ----
  for (const s of [-1, 1]) {
    b.extrude([[s * W, -0.5], [s * (W + T), -0.5], [s * (W + T), H + T], [s * W, H + T]], -half, half, LINING, grade);
    b.extrude([[s * W, H - HAUNCH], [s * W, H], [s * (W - HAUNCH), H]], -half, half, LINING, grade);
    b.box(s * (W - 0.02), 1.55, 0, 0.04, 2.6, length, TILE, { ...long, collide: false }); // tiled lower wall
    b.box(s * (W - 0.03), 2.92, 0, 0.05, 0.14, length, STRIPE, { ...long, collide: false }); // painted band
    b.box(s * (W - 0.1), 4.7, 0, 0.2, 0.12, length, STEEL, { ...long, collide: false }); // cable tray
    b.extrude([[s * (W - 1.1), 0], [s * W, 0], [s * W, 0.25], [s * (W - 1.1), 0.25]], -half, half, KERB, grade); // walkway
  }
  b.extrude([[-W - T, H], [W + T, H], [W + T, H + T], [-W - T, H + T]], -half, half, LINING, grade);
  b.extrude([[-W + 1.1, -0.3], [W - 1.1, -0.3], [W - 1.1, 0.05], [-W + 1.1, 0.05]], -half, half, 0x3b3b3d, grade); // roadway floor
  // Ribs where the lining was cast in lengths, with the joints in the tiles between them.
  for (let z = -half + 10; z <= half - 5; z += 10) {
    const y = yAt(z);
    for (const s of [-1, 1]) {
      b.box(s * (W - 0.05), y + 3.75, z, 0.12, 3.1, 0.35, CONCRETE, nc);
      b.box(s * (W - 0.045), y + 1.55, z, 0.03, 2.6, 0.06, 0xa39e8f, nc);
    }
    b.box(0, y + H - 0.05, z, 2 * (W - HAUNCH), 0.12, 0.35, CONCRETE, nc);
  }
  // Jet fans in pairs along the ceiling, refuges with a steel door and a phone, drain covers.
  for (let z = -half + 30; z <= half - 25; z += 45) {
    const y = yAt(z);
    for (const s of [-1, 1]) {
      b.rod(s * 0.75, y + H - 0.62, z, 0.42, 2.6, 0x9da2a5, { pitchDeg: 90, collide: false });
      for (const e of [-1, 1]) b.rod(s * 0.75, y + H - 0.62, z + e * 1.31, 0.34, 0.04, 0x1c1e20, { pitchDeg: 90, collide: false });
      b.box(s * 0.75, y + H - 0.12, z, 0.1, 0.25, 1.4, STEEL, nc);
    }
  }
  for (let z = -half + 25; z <= half - 25; z += 50) {
    for (const s of [-1, 1]) {
      b.box(s * (W - 0.05), yAt(z) + 1.35, z + 1.6, 0.08, 2.2, 1.1, 0x3f5a4a, nc);
      b.box(s * (W - 0.12), yAt(z) + 1.55, z - 0.2, 0.2, 0.5, 0.36, 0xd8641e, nc);
    }
  }

  // ---- Portals: coursed stone set into the hillside, sweeping down with its slope each side ----
  const face = new Masonry(b);
  for (const end of [-1, 1]) {
    const z = end * half;
    const y0 = yAt(z);
    const f = z + end * 0.35;
    const s0 = end < 0 ? length : 0; // distance along the tunnel (local −Z is the east end)
    const inward = s0 + (end < 0 ? -2.5 : 2.5);
    /** The hill behind the wall, `x` across, above the portal's road. */
    const hill = (x: number) => Math.max(lidAt(s0, x), lidAt(inward, x)) - midY - y0;
    /** The ground in front of it. */
    const foot = (x: number, out = 1.2) => {
      const w = b.toWorld(x, 0, f + end * out);
      return terrainHeight(w.x, w.z) - midY - y0;
    };
    // Over the opening: a level parapet, tall enough to hold the bank back.
    let top = H + T + 1.1;
    for (let x = -W - 2; x <= W + 2; x += 1) top = Math.max(top, hill(x) + 0.45);
    const slab = (profile: [number, number][], thick: number, c: number, proud = 0) =>
      b.extrude(profile.map(([x, y]) => [x, y0 + y] as [number, number]), f + end * proud - thick, f + end * proud + thick, c);
    /** A run of coping stones from (x0, h0) to (x1, h1). */
    const coping = (x0: number, h0: number, x1: number, h1: number, deep: number) =>
      b.box((x0 + x1) / 2, y0 + (h0 + h1) / 2 + 0.1, f, Math.hypot(x1 - x0, h1 - h0) + 0.03, 0.2, deep, DRESSED, { collide: false, jitter: 0.1, rollDeg: (Math.atan2(h1 - h0, x1 - x0) * 180) / Math.PI });

    // The opening's arch: springing where the lining's corners start, a shallow curve over the road.
    const arch = (x: number) => H - HAUNCH + 0.05 + (HAUNCH - 0.15) * Math.sqrt(Math.max(0, 1 - (x / W) ** 2));
    const A = 18;
    for (let i = 0; i < A; i++) {
      const x0 = -W + (i / A) * 2 * W;
      const x1 = -W + ((i + 1) / A) * 2 * W;
      slab([[x0, arch(x0)], [x1, arch(x1)], [x1, top], [x0, top]], 0.42, STONE);
      face.quad(end, f + end * 0.53, y0, [x0, arch(x0)], [x1, arch(x1)], [x1, top], [x0, top]);
      // A ring of cut stones round it.
      const mx = (x0 + x1) / 2;
      const nx = (mx / W) * 0.5;
      const key = i === A / 2 || i === A / 2 - 1;
      b.box(mx + nx * 0.5, y0 + arch(mx) + (key ? 0.5 : 0.38), f + end * 0.56, (x1 - x0) * 1.02, key ? 1.05 : 0.8, key ? 0.4 : 0.24, i % 2 ? DRESSED : 0xb5ad9a, { collide: false, rollDeg: (Math.atan2(arch(x1) - arch(x0), x1 - x0) * 180) / Math.PI });
    }
    for (let x = -W - 1.5; x < W + 1.4; x += 1.25) coping(x, top, Math.min(W + 1.5, x + 1.25), top, 1.35);
    b.box(0, y0 + top - 0.7, f + end * 0.55, 2 * W + 3, 0.18, 0.28, DRESSED, nc); // string course
    for (const s of [-1, 1]) {
      slab([[s * W, -2], [s * (W + 1.6), -2], [s * (W + 1.6), top], [s * W, top]], 0.42, STONE);
      // Buttress beside the opening: a battered pier with a plinth, a band and a cap.
      slab([[s * (W + 0.9), -2], [s * (W + 2.9), -2], [s * (W + 2.6), top + 0.6], [s * (W + 1.2), top + 0.6]], 0.7, DRESSED, 0.25);
      slab([[s * (W + 0.7), -2], [s * (W + 3.1), -2], [s * (W + 3.05), 0.9], [s * (W + 0.75), 0.9]], 0.85, 0x9a927f, 0.3);
      b.box(s * (W + 1.9), y0 + top - 0.7, f + end * 0.25, 1.75, 0.24, 1.75, 0xb8b09d, nc);
      b.box(s * (W + 1.9), y0 + top + 0.72, f + end * 0.25, 1.95, 0.26, 1.9, 0xb8b09d, nc);
      b.box(s * (W + 1.9), y0 + top + 0.98, f + end * 0.25, 1.3, 0.28, 1.3, 0xb8b09d, nc);
      for (let i = 0; i < 9; i++) b.box(s * (W + (i % 2 ? 0.28 : 0.42)), y0 + 0.35 + i * 0.6, f + end * 0.5, i % 2 ? 0.56 : 0.84, 0.56, 0.18, DRESSED, { collide: false, jitter: 0.1 });
      // The wing: its top sweeps down with the bank it holds until that meets the ground in front.
      const edge = (x: number) => Math.min(top, hill(s * x) + 0.4);
      for (let x = W + 2.4; x < CUT_TOP + 4; x += COURSE) {
        const x1 = x + COURSE;
        const [h0, h1] = [edge(x), edge(x1)];
        const low = Math.min(foot(s * x), foot(s * x1));
        if (h0 - foot(s * x) < 0.45 && x > W + 6) break;
        slab([[s * x, low - 2.5], [s * x1, low - 2.5], [s * x1, h1], [s * x, h0]], 0.45, STONE);
        face.quad(end, f + end * 0.48, y0, [s * x, low - 1], [s * x1, low - 1], [s * x1, h1], [s * x, h0]);
        if (s > 0) coping(x, h0, x1, h1, 1.15);
        else coping(-x1, h1, -x, h0, 1.15);
      }
      // A low wall leading in on each side, falling away to nothing.
      const run = 15;
      const spread = 11;
      b.pushFrame(s * (W + 2.2), 0, f + end * 0.9, -end * 90 + end * s * -spread);
      const at = (d: number) => {
        const w = b.toWorld(d, 0, 0);
        return terrainHeight(w.x, w.z) - midY;
      };
      const wallTop = (d: number) => at(d) + 2.5 - 2.0 * (d / run);
      for (let d = 0; d < run; d += 2.5) {
        const e = d + 2.5;
        const low = Math.min(at(d), at(e)) - 1;
        b.extrude([[d, low], [e, low], [e, wallTop(e)], [d, wallTop(d)]], -0.24, 0.24, STONE);
        for (const q of [-1, 1]) face.quad(q, q * 0.27, 0, [d, low], [e, low], [e, wallTop(e)], [d, wallTop(d)]);
        b.box((d + e) / 2, (wallTop(d) + wallTop(e)) / 2 + 0.07, 0, Math.hypot(2.5, wallTop(e) - wallTop(d)) + 0.02, 0.15, 0.68, DRESSED, { collide: false, jitter: 0.08, rollDeg: (Math.atan2(wallTop(e) - wallTop(d), 2.5) * 180) / Math.PI });
      }
      b.popFrame();
    }
    // Railing along the top, and a height bar across the arch.
    for (let x = -W - 1; x <= W + 1; x += 1.7) b.box(x, y0 + top + 0.7, f - end * 0.3, 0.06, 1, 0.06, STEEL, nc);
    for (const y of [0.75, 1.18]) b.box(0, y0 + top + y, f - end * 0.3, 2 * W + 2.2, 0.05, 0.05, STEEL, nc);
  }

  // ---- Lights: two rows of ceiling strips, closer together near the ends; green exit signs ----
  const glow = b.sibling(31);
  for (let z = -half + 3; z <= half - 3; ) {
    for (const s of [-1, 1]) glow.box(s * 2.6, yAt(z) + H - 0.06, z, 0.28, 0.08, 2.2, LAMP, { ...long, collide: false });
    const fromEnd = half - Math.abs(z);
    z += fromEnd < 25 ? 4 : 7;
  }
  for (let z = -half + 25; z <= half - 25; z += 50) {
    for (const s of [-1, 1]) glow.box(s * (W - 0.08), yAt(z) + 3.4, z + 1.6, 0.04, 0.35, 0.9, EXIT_SIGN, nc);
  }
  // Red and amber studs along the walkway edges.
  for (let z = -half + 5; z <= half - 5; z += 10) for (const s of [-1, 1]) glow.box(s * (W - 1.12), yAt(z) + 0.18, z, 0.03, 0.07, 0.16, s > 0 ? 0xff7a1a : 0xe8f0ff, nc);
  const lights = glow.build();
  lights.material = new MeshBasicMaterial({ vertexColors: true });
  lights.castShadow = false;
  lights.receiveShadow = false;

  const hill = hillOver(length);
  const g = hill.geometry;
  collision.addTrimesh(new Float32Array(g.getAttribute('position').array), new Uint32Array(g.getIndex()!.array));
  return [lights, hill, face.build()];
}

/** The portals' stonework: flat faces with a coursed-stone picture on them, all one mesh. */
class Masonry {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  constructor(private readonly b: StaticBuilder) {}

  /** A four-cornered face at local z, corners (x, y) anticlockwise from bottom left or mirrored, facing `end` along Z. */
  quad(end: number, z: number, y0: number, ...c: [number, number][]): void {
    let area = 0;
    c.forEach(([x, y], i) => (area += x * c[(i + 1) % 4]![1] - c[(i + 1) % 4]![0] * y));
    const order = area * end > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of order) {
      const [x, y] = c[i]!;
      const w = this.b.toWorld(x, y0 + y, z);
      this.pos.push(w.x, w.y, w.z);
      this.uv.push(x / 4, y / 4);
    }
  }

  build(): Mesh {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    geo.computeVertexNormals();
    const mesh = new Mesh(geo, new MeshLambertMaterial({ map: stonework() }));
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

/** 4 m square of coursed sandstone: uneven blocks in rows, sooty and weathered, with pale mortar. */
function stonework(): CanvasTexture {
  const n = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  const rand = mulberry32(77);
  g.fillStyle = '#6b6557';
  g.fillRect(0, 0, n, n);
  const rows = 11;
  for (let r = 0; r < rows; r++) {
    const y = Math.round((r / rows) * n);
    const h = Math.round(((r + 1) / rows) * n) - y;
    const off = rand() * 60;
    for (let x = -off; x < n; ) {
      const w = 48 + rand() * 62;
      const v = 0.82 + rand() * 0.36;
      const warm = rand() * 14;
      const last = x + w > n - 40;
      const x1 = last ? n - off : x + w;
      g.fillStyle = `rgb(${Math.round((134 + warm) * v)},${Math.round((126 + warm * 0.6) * v)},${Math.round(110 * v)})`;
      for (const wrap of [0, n]) {
        g.fillRect(x + wrap + 2, y + 2, x1 - x - 4, h - 4);
        g.save();
        g.globalAlpha = 0.25;
        const keep: string | CanvasGradient | CanvasPattern = g.fillStyle;
        g.fillStyle = '#f0e8d2';
        g.fillRect(x + wrap + 2, y + 2, x1 - x - 4, 3);
        g.fillStyle = '#1c1a14';
        g.fillRect(x + wrap + 2, y + h - 6, x1 - x - 4, 4);
        g.fillStyle = keep;
        g.restore();
      }
      if (last) break;
      x = x1;
    }
  }
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = rand() < 0.6 ? 'rgba(30,28,20,0.13)' : 'rgba(255,248,225,0.12)';
    g.fillRect(rand() * n, rand() * n, 1 + rand() * 3, 1 + rand() * 3);
  }
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}

/** The grass over the cutting: laid from bank to bank, its edges tucked into the ground either side. */
function hillOver(length: number): Mesh {
  const [ax, az] = TUNNEL.a;
  const ux = (TUNNEL.b[0] - ax) / length;
  const uz = (TUNNEL.b[1] - az) / length;
  const reach = CUT_TOP + 5;
  const nS = Math.round(length / 4);
  const nD = 24;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new Color();
  for (let i = 0; i <= nS; i++) {
    const s = (i / nS) * length;
    for (let j = 0; j <= nD; j++) {
      const d = ((j / nD) * 2 - 1) * reach;
      const x = ax + ux * s - uz * d;
      const z = az + uz * s + ux * d;
      const a = Math.abs(d);
      // A touch proud of the ground where they run together, then down under it.
      const y = lidAt(s, d) + (a < CUT_TOP - 2 ? 0.12 : 0.12 - ((a - CUT_TOP + 2) / 7) * 1.1);
      pos.push(x, y, z);
      uv.push(x / 5, -z / 5);
      groundColour(x, z, y, c);
      col.push(c.r, c.g, c.b);
      if (i < nS && j < nD) {
        const p = i * (nD + 1) + j;
        const q = p + nD + 1;
        idx.push(p, p + 1, q, q, p + 1, q + 1);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new Mesh(geo, groundMaterial);
  mesh.receiveShadow = true;
  mesh.renderOrder = LATE.ground;
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  return mesh;
}
