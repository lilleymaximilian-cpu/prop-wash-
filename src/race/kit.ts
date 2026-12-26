import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  ShapeUtils,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { TERRACES } from '../world/layout';
import { terrainHeight } from '../world/terrain';
import { hazy, live, matt } from './dusk';
import { carGlints } from '../strike/townCar';
import { LAKE, type Lamps, SPAN, WALL } from './road';
import { dice, Sculpt } from './sculpt';
import { BLOOD, BONE, crowdTexture, css, FANS, fenceTexture, glowTexture, INK, LIFE, trace, windowsTexture, PNKY, PNKY_W, esports, pnky } from './textures';
import type { Track } from './track';

const STEEL = 0x3a3f47;
const DARK = 0x1b1d23;
const CONCRETE = 0x8d8a84;
const WHITE = 0xe9e6de;
const TEAL = 0x3cf0d0;
const ICE = 0x9cc8ff;
const WARM = 0xffc27a;
/** How a glowing piece behaves: steady, in time with the heartbeat, or lit pulses running along it (tag = metres along). */
const STEADY = -1;
const BEAT = -2;

const m4 = new Matrix4();
const q4 = new Quaternion();
const p4 = new Vector3();
const s4 = new Vector3();
const UP = new Vector3(0, 1, 0);
const col = new Color();

/** The lights on the start gantry, and everything else about the trackside that changes. */
export interface Kit {
  group: Group;
  materials: Material[];
  textures: Texture[];
  /** `n` red lamps lit (0–3), or green. */
  lights(n: number, green: boolean): void;
  /** The camera is at (x, z): plainer versions of things out of the way of it. */
  near(x: number, z: number): void;
  dispose(): void;
}

/** The light bars under the bridge: how many, metres between them, and how wide. */
const BARS = { many: 7, gap: 2.8, wide: 10.4 };

/** Signs share one picture, so they're all drawn at once. */
class Signs {
  readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private x = 0;
  private y = 0;
  private tall = 0;
  private readonly where = new Map<string, [number, number, number, number]>();
  readonly pos: number[] = [];
  readonly uv: number[] = [];
  constructor(readonly size = 2048, readonly deep = 2560) {
    this.canvas.width = size;
    this.canvas.height = deep;
    this.g = this.canvas.getContext('2d')!;
    this.g.textAlign = 'center';
    this.g.textBaseline = 'middle';
  }
  /** Draw a sign once, by name. */
  paint(id: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): void {
    if (this.x + w > this.size) {
      this.x = 0;
      this.y += this.tall + 4;
      this.tall = 0;
    }
    // (Off the sheet's edge, a sign would come out smeared.)
    if (this.y + h > this.deep) throw new Error(`No room on the sign sheet for ${id}`);
    this.g.save();
    this.g.beginPath();
    this.g.rect(this.x, this.y, w, h);
    this.g.clip();
    this.g.translate(this.x, this.y);
    draw(this.g, w, h);
    this.g.restore();
    this.where.set(id, [this.x + 1, this.y + 1, w - 2, h - 2]);
    this.x += w + 4;
    this.tall = Math.max(this.tall, h);
  }
  /** Put it up: the middle of the board, its size, facing +z of the sculptor's frame turned by `yaw`. */
  hang(k: Sculpt, id: string, x: number, y: number, z: number, w: number, h: number, yaw = 0): void {
    const [a, b, c, d] = this.where.get(id)!;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const at = (u: number, v: number) => {
      k.spot(x + u * w * 0.5 * cos, y + v * h * 0.5, z - u * w * 0.5 * sin, p4);
      this.pos.push(p4.x, p4.y, p4.z);
      this.uv.push((a + (u * 0.5 + 0.5) * c) / this.size, 1 - (b + (0.5 - v * 0.5) * d) / this.deep);
    };
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) at(u, v);
  }
}

/** Everything that stands beside the track. */
export function buildKit(t: Track, lamps: Lamps, clouds: Texture): Kit {
  const group = new Group();
  const r = dice(20241);
  const textures: Texture[] = [];
  const materials: Material[] = [];
  const keep = <T extends Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const solid = keep(matt('kit', { vertexColors: true, side: DoubleSide }));
  const glowMat = keep(
    hazy(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }), 'glow', {
      vertexTop: 'attribute float tag; varying float vTag;',
      vertex: 'vTag = tag;',
      top: 'varying float vTag;',
      colour: /* glsl */ `
        float run = vTag >= 0.0 ? 0.42 + 1.15 * pow(0.5 + 0.5 * sin(vTag * 0.21 - uTime * 7.0), 7.0) : vTag > -1.5 ? 1.0 : 0.5 + 0.75 * uBeat;
        diffuseColor.rgb *= run;
        diffuseColor.rgb += max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b) * 0.10;
      `,
    }),
  );
  const signs = new Signs();
  paintSigns(signs, t);

  /** Pieces near each other are one mesh; `solids` by stretch of track. */
  const bins = new Map<number, { k: Sculpt; g: Sculpt }>();
  const bin = (s: number) => {
    const i = Math.floor(t.wrap(s) / 102);
    let b = bins.get(i);
    if (!b) bins.set(i, (b = { k: new Sculpt(), g: new Sculpt() }));
    b.g.tag = STEADY;
    return b;
  };
  /** Things with a plainer version for when they're far off. */
  const swaps: { near: Object3D; far: Object3D; x: number; z: number; r: number }[] = [];
  const halos: { x: number; y: number; z: number; size: number; hex: number; beat: number }[] = [];
  /** Lamp heads the cars' paint mirrors: where, and how far off they're still seen in it. */
  const heads: [number, number, number, number][] = [];
  const halo = (k: Sculpt, x: number, y: number, z: number, size: number, hex: number, beat = 0) => {
    k.spot(x, y, z, p4);
    halos.push({ x: p4.x, y: p4.y, z: p4.z, size, hex, beat });
  };
  const fans: { x: number; y: number; z: number; yaw: number }[][] = [];
  const flags: { x: number; y: number; z: number; yaw: number; hex: number }[] = [];
  const tyres: { x: number; y: number; z: number; hex: number }[] = [];
  /** Nothing grows here. */
  const taken: [number, number, number][] = [];
  const edge = (s: number, side: number) => side * (side > 0 ? t.at(t.right, s) : t.at(t.left, s));
  /** Ground under a spot beside the track, below the road's height there. */
  const drop = (s: number, d: number) => {
    t.point(s, d, p4);
    return terrainHeight(p4.x, p4.z) - p4.y;
  };

  // ---------------------------------------------------------------- pieces

  function mast(s: number, side: number, hex = 0xdfe8ff, tall = 13): void {
    const { k, g } = bin(s);
    const d = edge(s, side) + side * 2.4;
    const low = drop(s, d);
    k.at(t, s, d);
    g.at(t, s, d);
    k.bar([0, low - 1, 0], [0, tall, 0], 0.2, STEEL, 6, 0.12);
    k.box(0, low + 0.3, 0, 0.9, 1.2, 0.9, CONCRETE);
    k.bar([0, tall - 0.1, 0], [-side * 2.2, tall + 0.3, 0], 0.07, STEEL);
    k.box(-side * 1.9, tall + 0.2, 0, 1.5, 0.16, 2.6, DARK, '');
    for (const z of [-0.85, 0, 0.85]) for (const x of [-0.36, 0.36]) {
      k.box(-side * 1.9 + x, tall + 0.02, z, 0.56, 0.24, 0.62, DARK, 'bt');
      g.box(-side * 1.9 + x, tall - 0.09, z, 0.46, 0.05, 0.52, hex, 't');
    }
    halo(k, -side * 1.9, tall - 0.2, 0, 5.4, hex);
    heads.push([p4.x, p4.y, p4.z, 62]);
    t.point(s, d - side * 5.5, p4);
    lamps.add(p4.x, p4.y, p4.z, 13, hex, 0.95);
  }

  /** Catch fence: posts leaning in at the top, wire between. */
  const wire: { pos: number[]; uv: number[]; nor: number[]; idx: number[] } = { pos: [], uv: [], nor: [], idx: [] };
  function fence(from: number, to: number, side: number): void {
    const steps = Math.max(1, Math.round((to - from) / 5));
    let was = -1;
    for (let i = 0; i <= steps; i++) {
      const s = from + ((to - from) * i) / steps;
      const { k } = bin(s);
      const d = edge(s, side) + side * 0.62;
      k.at(t, s, d);
      k.bar([0, 0.4, 0], [0, 3.7, 0], 0.055, STEEL);
      k.bar([0, 3.7, 0], [-side * 0.7, 4.5, 0], 0.045, STEEL);
      const at = wire.pos.length / 3;
      for (const [x, y] of [[0, WALL], [0, 3.7], [-side * 0.7, 4.5]] as const) {
        k.spot(x, y, 0, p4);
        wire.pos.push(p4.x, p4.y, p4.z);
        wire.uv.push(s * 1.6, y * 1.6);
        wire.nor.push(0, 1, 0);
      }
      if (was >= 0) wire.idx.push(was, at, was + 1, at, at + 1, was + 1, was + 1, at + 1, was + 2, at + 1, at + 2, was + 2);
      was = at;
      if (i < steps) {
        const s2 = from + ((to - from) * (i + 1)) / steps;
        const len = (to - from) / steps;
        for (const y of [1.9, 3.7]) {
          k.at(t, s, d);
          k.spot(0, y, 0, p4);
          const a: [number, number, number] = [p4.x, p4.y, p4.z];
          k.at(t, s2, edge(s2, side) + side * 0.62);
          k.spot(0, y, 0, p4);
          const b: [number, number, number] = [p4.x, p4.y, p4.z];
          k.put(0, 0, 0);
          k.bar(a, b, 0.022, 0x6b727c, 3);
        }
        void len;
      }
    }
  }

  /** A stand: rows of seats up a frame, a roof reaching out over them, a crowd. Its front is `gap` behind the barrier. */
  function stand(s: number, side: number, long: number, rows: number, look: number, gap = 2.6, fill = 0.82): void {
    const { k, g } = bin(s);
    const d = edge(s, side) + side * gap;
    const low = drop(s, d + side * 6);
    // (Frame turned so +z looks at the track, x along it.)
    const yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    for (const w of [k, g]) w.at(t, s, d, 0, yaw);
    const base = 1.5;
    const deep = rows * 0.86;
    const rise = 0.47;
    const tint = [0x7f1722, 0x1b2440, 0x15533a, 0x2a2c33][look % 4]!;
    // Front wall with its banner, seats, and the frame below.
    k.box(0, (base + low - 1) / 2, -0.15, long, base - low + 1, 0.3, DARK);
    g.box(0, base + 0.02, 0.03, long, 0.07, 0.05, [LIFE, BLOOD, LIFE, ICE][look % 4]!);
    signs.hang(k, ['ad0', 'pnkyK', 'ad2', 'pnkyW'][look % 4]!, -long / 4, base - 0.52, 0.03, Math.min(long / 2 - 1, 7.6), 0.86);
    signs.hang(k, ['pnkyW', 'ad3', 'pnkyK', 'ad1'][look % 4]!, long / 4, base - 0.52, 0.03, Math.min(long / 2 - 1, 7.6), 0.86);
    const people: { x: number; y: number; z: number; yaw: number }[] = [];
    k.spot(0, 0, 1, p4);
    const fx = p4.x;
    const fz = p4.z;
    k.spot(0, 0, 0, p4);
    const face = Math.atan2(fx - p4.x, fz - p4.z);
    for (let i = 0; i < rows; i++) {
      const y = base + i * rise;
      const z = -0.3 - i * 0.86;
      k.quad([-long / 2, y, z], [long / 2, y, z], [long / 2, y, z - 0.86], [-long / 2, y, z - 0.86], 0x5d5b5e);
      k.quad([-long / 2, y, z - 0.86], [long / 2, y, z - 0.86], [long / 2, y + rise, z - 0.86], [-long / 2, y + rise, z - 0.86], 0x3b3a3f);
      // Seat backs, in blocks between the aisles.
      const blocks = Math.max(1, Math.round(long / 9));
      for (let b = 0; b < blocks; b++) {
        const x = -long / 2 + ((b + 0.5) * long) / blocks;
        k.box(x, y + 0.42, z - 0.7, long / blocks - 1.1, 0.4, 0.06, tint, 'b');
        for (let u = 0.35; u < long / blocks - 1.2; u += 0.6) {
          if (r() > fill) continue;
          k.spot(x - (long / blocks - 1.1) / 2 + u + r() * 0.15, y, z - 0.5, p4);
          people.push({ x: p4.x, y: p4.y, z: p4.z, yaw: face });
        }
      }
    }
    fans.push(people);
    const top = base + rows * rise;
    const back = -0.3 - deep;
    k.quad([-long / 2, low - 1, back - 0.02], [long / 2, low - 1, back - 0.02], [long / 2, top + 1.1, back - 0.02], [-long / 2, top + 1.1, back - 0.02], 0x30333b, 0.6, 1);
    // Sides, stepped solid.
    for (const x of [-long / 2, long / 2]) {
      k.tri([x, base, -0.3], [x, base, back], [x, top, back], 0x2a2d34);
      k.quad([x, low - 1, -0.15], [x, low - 1, back], [x, base, back], [x, base, -0.15], 0x2a2d34, 0.6, 1);
    }
    // Roof: a wing on raking struts, lit from under its lip.
    const eave = top + 3.1;
    const lip = 1.2;
    const wing = (z: number) => eave + Math.max(0, z - back) * 0.12;
    for (let z = 0; z < 4; z++) {
      const a = back - 0.6 + ((lip - back + 0.6) * z) / 4;
      const b = back - 0.6 + ((lip - back + 0.6) * (z + 1)) / 4;
      k.quad([-long / 2 - 0.4, wing(a), a], [-long / 2 - 0.4, wing(b), b], [long / 2 + 0.4, wing(b), b], [long / 2 + 0.4, wing(a), a], z % 2 ? 0xb9b6b0 : 0xa8a5a0);
      k.quad([-long / 2 - 0.4, wing(a) - 0.22, a], [long / 2 + 0.4, wing(a) - 0.22, a], [long / 2 + 0.4, wing(b) - 0.22, b], [-long / 2 - 0.4, wing(b) - 0.22, b], 0x4a474c);
    }
    k.box(0, wing(lip) - 0.1, lip, long + 0.8, 0.42, 0.12, [BLOOD, INK, 0x15a06a, BONE][look % 4]!);
    g.box(0, wing(lip) - 0.36, lip - 0.1, long, 0.06, 0.12, 0xfff0d8);
    const legs = Math.max(2, Math.round(long / 7));
    for (let i = 0; i <= legs; i++) {
      const x = -long / 2 + (long * i) / legs;
      k.bar([x, low - 1, back - 0.3], [x, wing(back) - 0.2, back - 0.3], 0.13, STEEL);
      k.bar([x, top + 0.6, back - 0.3], [x, wing(-deep * 0.35) - 0.2, -deep * 0.35], 0.07, STEEL);
    }
    t.point(s, d + side * 2, p4);
    lamps.add(p4.x, p4.y, p4.z, Math.max(9, long * 0.45), 0xffe2bd, 0.55);
    t.point(s, d + side * 6, p4);
    taken.push([p4.x, p4.z, long / 2 + 10]);
  }

  /** A flag on a pole. */
  function flag(s: number, side: number, away: number, hex: number, tall = 8): void {
    const { k } = bin(s);
    const d = edge(s, side) + side * away;
    const low = drop(s, d);
    k.at(t, s, d);
    k.bar([0, low - 0.5, 0], [0, tall, 0], 0.07, WHITE, 5, 0.04);
    k.spot(0, tall - 0.75, 0, p4);
    flags.push({ x: p4.x, y: p4.y, z: p4.z, yaw: r() * 0.4, hex });
  }

  /** A tall banner naming the part of the lap that starts here, one each side. */
  function totem(s: number, id: string, hex: number): void {
    for (const side of [-1, 1]) {
      const { k, g } = bin(s);
      const d = edge(s, side) + side * 1.9;
      const low = drop(s, d);
      for (const w of [k, g]) w.at(t, s, d);
      k.box(0, (low - 1 + 7.4) / 2, -0.16, 1.9, 7.4 - low + 1, 0.3, DARK, 'b');
      signs.hang(k, id, 0, 4.35, 0.01, 1.66, 5.6);
      for (const x of [-0.92, 0.92]) g.box(x, 4.3, 0.02, 0.07, 6.1, 0.07, hex);
      halo(k, 0, 7.5, 0.2, 2.6, hex, 1);
      t.point(s, d - side * 4, p4);
      lamps.add(p4.x, p4.y, p4.z, 7, hex, 0.7);
    }
  }

  /** A tube of light along the top of the barrier, with pulses running down it. */
  function vein(from: number, to: number, side: number, hex: number, wave: number, up = 1.32): void {
    const steps = Math.round((to - from) / 3);
    const place = (i: number): [number, number, number] => {
      const s = from + ((to - from) * i) / steps;
      t.point(s, edge(s, side) + side * (0.3 + wave * 0.3 * Math.sin(s * 0.13)), p4);
      return [p4.x, t.height(s, edge(s, side)) + up + wave * (0.5 + 0.5 * Math.sin(s * 0.19 + side)), p4.z];
    };
    for (let i = 0; i < steps; i++) {
      const s = from + ((to - from) * i) / steps;
      const { k, g } = bin(s);
      g.put(0, 0, 0);
      g.tag = t.wrap(s);
      g.bar(place(i), place(i + 1), 0.075, hex, 5);
      if (i % 4 === 0) {
        const p = place(i);
        k.put(0, 0, 0);
        k.bar([p[0], p[1] - up - wave, p[2]], [p[0], p[1] - 0.04, p[2]], 0.03, DARK);
      }
    }
    for (let s = from; s < to; s += 9) {
      t.point(s, edge(s, side), p4);
      lamps.add(p4.x, p4.y, p4.z, 4.4, hex, 0.55);
    }
  }

  /** Stacks of tyres, belted together, along the face of the barrier. */
  function tyreWall(from: number, to: number, side: number): void {
    const n = Math.round((to - from) / 0.66);
    for (let i = 0; i < n; i++) {
      const s = from + ((to - from) * i) / n;
      t.point(s, edge(s, side) + side * 0.3, p4);
      tyres.push({ x: p4.x, y: t.height(s, edge(s, side)), z: p4.z, hex: i % 6 < 3 ? 0xd8d4ca : 0xc0202d });
    }
  }

  /** A big screen on legs. */
  const screens: { pos: number[]; uv: number[] } = { pos: [], uv: [] };
  function screen(s: number, side: number, away: number, w: number, h: number, up: number, yaw: number): void {
    const { k, g } = bin(s);
    const d = edge(s, side) + side * away;
    const low = drop(s, d);
    for (const q of [k, g]) q.at(t, s, d, 0, yaw);
    for (const x of [-w * 0.32, w * 0.32]) k.truss([x, low - 1, -0.9], [x, up + h * 0.7, -0.9], 0.8, STEEL, 1.7, 0.05);
    k.box(0, up + h / 2, -0.3, w + 0.7, h + 0.7, 0.5, DARK, '');
    g.box(0, up - 0.42, 0, w + 0.7, 0.07, 0.07, LIFE);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
      k.spot((u - 0.5) * w, up + v * h, 0, p4);
      screens.pos.push(p4.x, p4.y, p4.z);
      screens.uv.push(u, v);
    }
    k.spot(0, 0, 6, p4);
    lamps.add(p4.x, p4.y, p4.z, 11, LIFE, 0.35);
    t.point(s, d, p4);
    taken.push([p4.x, p4.z, 9]);
  }

  /** A lit hoarding for the PNKY team, on two lattice legs, facing the cars as they come. */
  function hoarding(s: number, side: number, away: number, w: number, up: number, yaw: number, white = false): void {
    const { k, g } = bin(s);
    const h = w * 0.36;
    const d = edge(s, side) + side * away;
    const low = drop(s, d);
    for (const q of [k, g]) q.at(t, s, d, 0, yaw);
    for (const x of [-w * 0.34, w * 0.34]) k.truss([x, low - 1, -0.8], [x, up + h * 0.8, -0.8], 0.75, STEEL, 1.6, 0.05);
    k.box(0, up + h / 2, -0.28, w + 0.4, h + 0.4, 0.45, white ? 0xd8d8d4 : 0x101012, '');
    signs.hang(k, white ? 'pnkyBigW' : 'pnkyBigK', 0, up + h / 2, 0, w, h);
    g.box(0, up - 0.32, 0.02, w + 0.4, 0.06, 0.08, 0xffffff);
    g.box(0, up + h + 0.32, 0.02, w + 0.4, 0.06, 0.08, 0xffffff);
    k.spot(0, 0, 6, p4);
    lamps.add(p4.x, p4.y, p4.z, 9, 0xf4f6ff, 0.4);
    t.point(s, d, p4);
    taken.push([p4.x, p4.z, 9]);
  }

  // ---------------------------------------------------------------- the start: THE PULSE

  const L = t.length;
  const start = (id: Parameters<Track['start']>[0]) => t.start(id);
  const lampRed: Mesh[] = [];
  const lampGreen: Mesh[] = [];
  const off = keep(new MeshBasicMaterial({ color: 0x16070a }));
  const red = keep(new MeshBasicMaterial({ color: 0xff2436 }));
  const dead = keep(new MeshBasicMaterial({ color: 0x06140c }));
  const green = keep(new MeshBasicMaterial({ color: 0x4dffa0 }));
  {
    const { k, g } = bin(0);
    const w = t.at(t.half, 0) + 3.4;
    for (const q of [k, g]) q.at(t, 2, 0);
    // Two leaning towers, a deep bridge between, and a heart's trace across it in light.
    for (const side of [-1, 1]) {
      k.box(side * (w + 0.4), -0.2, 0, 3.4, 2.6, 4.2, CONCRETE);
      signs.hang(k, 'pnkyS', side * (w + 0.4), 0.4, 2.12, 3, 0.8);
      k.truss([side * (w + 0.8), 1, 0], [side * (w - 0.2), 8.2, 0], 1.5, STEEL, 1.9, 0.09);
      k.plate([[side * (w - 1.0), 1.4], [side * (w - 0.9), 1.4], [side * (w - 1.7), 12.2], [side * (w - 1.95), 12.2]].map(([x, y]) => [x!, y!] as [number, number]), 0, 2.2, BLOOD);
      g.bar([side * (w - 1.05), 1.4, 1.15], [side * (w - 1.95), 12.2, 1.15], 0.07, LIFE);
      g.bar([side * (w - 1.05), 1.4, -1.15], [side * (w - 1.95), 12.2, -1.15], 0.07, LIFE);
    }
    k.truss([-w + 1, 7.6, 0], [w - 1, 7.6, 0], 1.7, STEEL, 2.1, 0.09);
    k.box(0, 9.75, 0, w * 2 - 3.2, 2.7, 1.5, INK, '');
    signs.hang(k, 'title', 0, 9.75, 0.78, w * 2 - 3.6, 2.4);
    signs.hang(k, 'title', 0, 9.75, -0.78, w * 2 - 3.6, 2.4, Math.PI);
    k.box(0, 11.25, 0, w * 2 - 2.6, 0.22, 2.1, BLOOD, '');
    g.box(0, 8.33, 0.8, w * 2 - 3.2, 0.09, 0.09, LIFE);
    g.box(0, 8.33, -0.8, w * 2 - 3.2, 0.09, 0.09, LIFE);
    g.tag = BEAT;
    // The trace standing on top of it.
    const beat = [[-9.6, 0], [-3.4, 0], [-2.7, 0.5], [-2.0, 0], [-1.4, -0.35], [-0.5, 3.4], [0.5, -0.9], [1.1, 0], [2.4, 0.7], [3.2, 0], [9.6, 0]] as const;
    for (let i = 1; i < beat.length; i++) {
      const [ax, ay] = beat[i - 1]!;
      const [bx, by] = beat[i]!;
      g.bar([ax, 12.2 + ay, 0], [bx, 12.2 + by, 0], 0.11, LIFE, 6);
    }
    g.tag = STEADY;
    for (const x of [-7, -4.4, 4.4, 7]) k.bar([x, 11.3, 0], [x, 12.2, 0], 0.05, STEEL);
    // The start lights: three pairs, in hoods, facing the grid.
    for (let i = 0; i < 3; i++) for (const row of [0, 1]) {
      const x = (i - 1) * 3.1;
      k.box(x, 6.05 - row * 1.02, 0.95, 1.12, 0.98, 0.5, DARK, '');
      const lamp = new Mesh(new PlaneGeometry(0.76, 0.76, 1, 1), row ? dead : off);
      k.spot(x, 6.05 - row * 1.02, 1.21, p4);
      lamp.position.copy(p4);
      lamp.rotation.y = -t.heading(2);
      group.add(lamp);
      (row ? lampGreen : lampRed).push(lamp);
    }
    k.bar([-4, 6.7, 0.95], [4, 6.7, 0.95], 0.08, STEEL);
    for (const x of [-3.1, 0, 3.1]) k.bar([x, 6.7, 0.95], [x, 7.2, 0.5], 0.05, STEEL);
    t.point(2, 0, p4);
    lamps.add(p4.x, p4.y, p4.z, 11, 0xfff2df, 1.1);
  }
  paintwork();
  paddock();
  // Stands down the left, all but the first with a different roof; the pits on the right.
  stand(-26, -1, 26, 9, 0);
  stand(22, -1, 44, 13, 1);
  stand(74, -1, 44, 11, 2);
  stand(126, -1, 40, 13, 0);
  stand(196, -1, 36, 8, 3);
  screen(48.5, -1, 5, 8.4, 4.8, 9.5, Math.PI / 2 + 0.5);
  screen(154, 1, 6, 11, 6.2, 3.4, -0.45);
  pits(12, 116);
  stand(196, 1, 34, 8, 2);
  for (const [a, b, side] of [[L - 44, L + 60, -1], [60, 262, -1], [118, 262, 1], [L - 40, L - 4, 1]] as const) fence(a, b, side);
  for (let s = -16; s < 280; s += 34) {
    if (s > 8 && s < 120) mast(s, 1, 0xe8edff, 15);
    else {
      mast(s, 1);
      mast(s + 17, -1);
    }
  }
  for (const s of [48, 100, 151, 172, 219]) mast(s, -1, 0xe8edff, 15);
  for (let i = 0; i < 12; i++) flag(222 + i * 6, i % 2 ? 1 : -1, 3.4, [BLOOD, BONE, 0x15a06a, 0xf5c518][i % 4]!, 7 + (i % 3));
  vein(L - 38, L + 290, -1, LIFE, 0, 1.2);
  vein(120, 290, 1, LIFE, 0, 1.2);
  totem(8.5, 'pulse', LIFE);

  /** Painted on the road: the start line, the grid, and a heartbeat across the tarmac past them. */
  function paintwork(): void {
    const k = new Sculpt();
    k.put(0, 0, 0);
    const on = (s: number, d: number): [number, number, number] => {
      t.point(s, d, p4);
      return [p4.x, p4.y + 0.012, p4.z];
    };
    const slab = (s: number, d: number, long: number, wide: number, hex: number, shade = 0.86) => k.quad(on(s, d), on(s, d + wide), on(s + long, d + wide), on(s + long, d), hex, shade);
    const w = t.at(t.half, 0) - 0.42;
    const cols = Math.round((w * 2) / 0.75);
    for (let i = 0; i < cols; i++) for (let j = 0; j < 3; j++) slab(-0.4 + j * 0.62, -w + (i * w * 2) / cols, 0.62, (w * 2) / cols, (i + j) % 2 ? 0x101114 : 0xe9e6dc);
    for (let i = 0; i < 6; i++) {
      const s = -4.4 - i * 7;
      const d = i % 2 ? 3.1 : -3.1;
      slab(s, d - 1.35, 0.16, 2.7, 0xe9e6dc);
      for (const e of [-1.35, 1.21]) slab(s - 1.5, d + e, 1.5, 0.14, 0xe9e6dc);
    }
    const beat = [[-1, 0], [-0.42, 0], [-0.32, 1.2], [-0.22, 0], [-0.12, -2.2], [0, 9], [0.12, -4.4], [0.22, 0], [0.4, 1.8], [0.52, 0], [1, 0]] as const;
    for (let i = 1; i < beat.length; i++) {
      const [ax, ay] = beat[i - 1]!;
      const [bx, by] = beat[i]!;
      const n = 6;
      for (let j = 0; j < n; j++) {
        const at = (u: number, off: number) => on(44 + ay + (by - ay) * u + off, (ax + (bx - ax) * u) * w);
        k.quad(at(j / n, 0), at((j + 1) / n, 0), at((j + 1) / n, 0.42), at(j / n, 0.42), 0x2fbf72, 0.8);
      }
    }
    // PNKY, right across the road where everyone's flat out: stretched, so it reads from a low seat.
    const [wide, long] = [11, 15];
    const lay = (x: number, y: number) => on(228 + ((100 - y) / 100) * long, (x / PNKY_W - 0.5) * wide);
    for (const l of PNKY) {
      const [ring, ...holes] = l.rings.map((e) => e.map(([x, y]) => new Vector2(x, y))) as [Vector2[], ...Vector2[][]];
      const all = [...ring, ...holes.flat()];
      for (const f of ShapeUtils.triangulateShape(ring, holes)) {
        const [a, b, c] = f.map((i) => lay(l.x + all[i]!.x, all[i]!.y));
        k.tri(a!, c!, b!, 0xffffff);
      }
    }
    const m = keep(matt('paint', { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: DoubleSide }));
    const o = new Mesh(k.build(), m);
    // (Flat on the road, whichever way round it was laid.)
    const nor = o.geometry.getAttribute('normal') as BufferAttribute;
    for (let i = 0; i < nor.count; i++) nor.setXYZ(i, 0, 1, 0);
    o.receiveShadow = true;
    group.add(o);
  }

  /** Behind the pits: the teams' trucks and awnings; behind the stands, everyone's parked cars. */
  function paddock(): void {
    const { k, g } = bin(60);
    const paint = [BLOOD, 0x1746ff, 0x12a86b, 0xe0dccf, 0xff7a1a, 0xf5c518];
    for (let i = 0; i < 9; i++) {
      const s = 18 + i * 11;
      const d = edge(s, 1) + 33;
      const low = drop(s, d);
      for (const q of [k, g]) q.at(t, s, d, low, -Math.PI / 2 + (r() - 0.5) * 0.06);
      const c = paint[i % 6]!;
      k.box(0, 2.4, 0, 2.6, 2.9, 11, c, 'b');
      k.box(0, 1.75, -7, 2.5, 2.7, 2.2, 0xd9d6cc, 'b');
      k.box(0, 2.3, -8.12, 2.2, 0.9, 0.06, 0x121519, '');
      for (const z of [-7, -3.5, 3, 4.4]) for (const x of [-1.15, 1.15]) k.bar([x - 0.15, 0.5, z], [x + 0.15, 0.5, z], 0.5, 0x111214, 8);
      k.quad([1.3, 3.5, -5], [1.3, 3.5, 5], [5.6, 2.8, 5], [5.6, 2.8, -5], c, 0.9);
      for (const z of [-4.8, 4.8]) k.bar([5.5, 0, z], [5.5, 2.8, z], 0.05, WHITE);
      g.box(2.4, 3.15, 0, 0.1, 0.06, 8, WARM);
      t.point(s, d, p4);
      lamps.add(p4.x, p4.y, p4.z, 7, WARM, 0.6);
      taken.push([p4.x, p4.z, 14]);
    }
    const car = new Sculpt();
    car.foot = 0.6;
    car.plate([[-2.1, 0.3], [2.1, 0.3], [2.15, 0.75], [1.2, 0.86], [0.55, 1.36], [-0.95, 1.38], [-1.6, 0.9], [-2.15, 0.82]], 0, 1.7, 0xffffff, 0xd8d8d8);
    car.box(-0.2, 1.12, 0, 1.75, 0.34, 1.74, 0x1a1d22, 'b');
    for (const x of [-1.35, 1.35]) for (const z of [-0.8, 0.8]) car.bar([x, 0.33, z - 0.1], [x, 0.33, z + 0.1], 0.33, 0x0c0c0d, 8);
    const at: [number, number, number][] = [];
    const park = (s0: number, s1: number, side: number, away: number, rows: number) => {
      for (let j = 0; j < rows; j++) for (let s = s0; s < s1; s += 3) {
        if (r() < 0.22) continue;
        t.point(s, edge(s, side) + side * (away + j * 6.2), p4);
        at.push([p4.x, p4.z, -t.heading(s) + Math.PI / 2 + (r() - 0.5) * 0.08]);
      }
      t.point((s0 + s1) / 2, edge((s0 + s1) / 2, side) + side * (away + rows * 3), p4);
      taken.push([p4.x, p4.z, (s1 - s0) / 2 + 4]);
    };
    park(0, 130, -1, 25, 4);
    park(170, 226, -1, 24, 4);
    const back = start('heart') + 40;
    park(back, back + 34, -1, 27, 3);
    const m = keep(matt('parked', { vertexColors: true, side: DoubleSide }));
    const geo = car.build();
    for (let a = 0; a < at.length; a += 110) {
      const some = at.slice(a, a + 110);
      const o = new InstancedMesh(geo, m, some.length);
      some.forEach(([x, z, yaw], i) => {
        o.setMatrixAt(i, m4.compose(p4.set(x, terrainHeight(x, z), z), q4.setFromAxisAngle(UP, yaw), s4.set(1, 1, 1)));
        o.setColorAt(i, col.setHex([0x9aa0a8, 0x23262b, 0xc4c0b8, 0x7c1c22, 0x1e3a66, 0x55606a, 0x2f4a3a][Math.floor(r() * 7)]!));
      });
      o.computeBoundingSphere();
      group.add(o);
    }
  }

  /** The pit building: open garages under a glazed gallery, teams' names over the doors, a wall of timing screens. */
  function pits(from: number, to: number): void {
    const names = ['pit0', 'pit1', 'pnkyPit', 'pit2', 'pit3', 'pit4'];
    const bays = Math.round((to - from) / 13);
    const long = (to - from) / bays;
    for (let i = 0; i < bays; i++) {
      const s = from + (i + 0.5) * long;
      const { k, g } = bin(s);
      const d = edge(s, 1) + 9;
      const low = Math.min(drop(s, d), drop(s, d + 12)) - 1.5;
      for (const q of [k, g]) q.at(t, s, d, 0, -Math.PI / 2);
      const W = long;
      const floor = -0.05;
      // Pit lane and apron.
      k.quad([-W / 2, floor, 8.4], [W / 2, floor, 8.4], [W / 2, floor, -12], [-W / 2, floor, -12], 0x56555a);
      k.box(0, (floor + low) / 2, -5.8, W, floor - low - 0.02, 12, 0x5c5a58, 'b');
      k.box(0, floor + 0.01, 3.4, W, 0.02, 0.12, WHITE);
      // Garage: dark walls, lit ceiling, a car-sized glow of tools and benches.
      for (const x of [-W / 2, W / 2 - 0.35]) k.box(x + 0.175, 2, -4, 0.35, 4, 8, 0xc9c6c0);
      k.quad([-W / 2, floor, -8], [W / 2, floor, -8], [W / 2, 4, -8], [-W / 2, 4, -8], [0x3a1820, 0x18263c, 0x173024][i % 3]!);
      k.quad([-W / 2, 3.95, 0], [-W / 2, 3.95, -8], [W / 2, 3.95, -8], [W / 2, 3.95, 0], 0x8f8d88);
      for (const x of [-W / 4, W / 4]) {
        g.box(x, 3.85, -4, 0.22, 0.05, 6.4, 0xf3f6ff);
        k.box(x * 1.5, 0.55, -7.4, 1.9, 1.1, 0.7, [BLOOD, 0x2a66c8, 0xf5c518][(i + (x > 0 ? 1 : 0)) % 3]!);
      }
      k.box(-W / 2 + 1.1, 0.5, -3.2, 0.7, 1, 0.7, 0x2a2c33);
      for (let y = 0; y < 3; y++) k.box(W / 2 - 1.2, 0.17 + y * 0.3, -2.6, 0.66, 0.28, 0.66, 0x111214);
      // Fascia with the team's name; the gallery over it.
      k.box(0, 4.5, 0.15, W, 1.1, 0.5, INK);
      signs.hang(k, names[i % names.length]!, 0, 4.5, 0.42, W - 1.6, 0.92);
      g.box(0, 3.93, 0.32, W, 0.06, 0.1, LIFE);
      k.box(0, 5.15, 0.7, W, 0.2, 2.2, 0xbdbab4, '');
      k.quad([-W / 2, 5.2, -0.6], [W / 2, 5.2, -0.6], [W / 2, 8.2, -1.3], [-W / 2, 8.2, -1.3], 0x6e5233, 1.25, 0.8);
      for (let x = -W / 2; x < W / 2; x += W / 6) k.bar([x, 5.2, -0.55], [x, 8.2, -1.25], 0.05, DARK);
      g.box(0, 7.9, -1.8, W - 0.5, 0.08, 0.3, WARM);
      k.box(0, 8.35, -5.4, W, 0.35, 9.6, 0xc4c1ba, '');
      k.box(0, 8.75, -0.7, W, 0.5, 0.12, BLOOD);
      k.box(0, 6.6, -9.6, W, 3.4, 0.4, 0x77747a);
      k.box(0, 2, -11.8, W, 5, 0.3, 0x67656a);
      // People leaning on the rail up top.
      const crowd: { x: number; y: number; z: number; yaw: number }[] = [];
      k.spot(0, 0, 1, p4);
      const fx = p4.x;
      const fz = p4.z;
      k.spot(0, 0, 0, p4);
      const face = Math.atan2(fx - p4.x, fz - p4.z);
      for (let x = -W / 2 + 0.6; x < W / 2 - 0.4; x += 0.75) if (r() < 0.75) {
        k.spot(x + r() * 0.3, 8.5, -1.25, p4);
        crowd.push({ x: p4.x, y: p4.y, z: p4.z, yaw: face });
      }
      fans.push(crowd);
      // Pit wall: stools and screens under a canopy.
      k.box(0, 0.5, 7.2, W, 1.1, 0.3, 0xd9d5cb);
      k.box(0, 1.75, 6.4, W * 0.62, 0.7, 0.12, DARK);
      for (let x = -2; x <= 2; x++) g.box(x * 1.2, 1.75, 6.32, 1.0, 0.52, 0.02, x % 2 ? 0x2fb5ff : 0x49e08e);
      k.box(0, 2.9, 6.3, W * 0.7, 0.12, 1.9, [BLOOD, INK, 0x15a06a][i % 3]!, '');
      for (const x of [-W * 0.33, W * 0.33]) k.bar([x, 0, 6.6], [x, 2.9, 6.6], 0.05, STEEL);
      t.point(s, d - 4, p4);
      lamps.add(p4.x, p4.y, p4.z, 9, 0xe9f0ff, 0.6);
      t.point(s, d + 5, p4);
      taken.push([p4.x, p4.z, 17]);
    }
  }

  // ---------------------------------------------------------------- LAST BREATH

  const breath = start('breath');
  // Counting down to the corner: metres to where the road turns.
  let bendAt = breath;
  while (Math.abs(t.at(t.bend, bendAt)) < 0.012) bendAt += 1;
  for (const m of [150, 100, 50]) {
    const s = bendAt - m;
    for (const side of [-1, 1]) {
      const { k } = bin(s);
      const d = edge(s, side) + side * 0.85;
      k.at(t, s, d);
      k.bar([0, 0, -0.06], [0, 3.1, -0.06], 0.06, STEEL);
      k.box(0, 2.55, -0.06, 1.3, 1.5, 0.08, DARK, '');
      signs.hang(k, `m${m}`, 0, 2.55, 0.0, 1.2, 1.4);
    }
  }
  tyreWall(bendAt - 6, bendAt + 84, -1);
  fence(bendAt - 30, bendAt + 90, -1);
  stand(bendAt + 28, -1, 26, 9, 3, 3.4);
  stand(bendAt + 58, -1, 26, 9, 1, 3.4);
  mast(bendAt - 9, -1);
  mast(bendAt + 43, -1, 0xe8edff, 15);
  mast(bendAt + 78, -1);
  mast(bendAt + 30, 1);
  totem(breath - 24, 'breath', BLOOD);
  boards(bendAt + 10, bendAt + 74, -1, 'arrowR');

  /** Corner arrows standing over the barrier on the outside of a bend. */
  function boards(from: number, to: number, side: number, id: string): void {
    for (let s = from; s <= to; s += 11) {
      const { k, g } = bin(s);
      const d = edge(s, side) + side * 0.95;
      for (const q of [k, g]) q.at(t, s, d, 0, (side > 0 ? -1 : 1) * 1.0);
      for (const x of [-0.7, 0.7]) k.bar([x, 0.6, -0.06], [x, 2.6, -0.06], 0.045, STEEL);
      k.box(0, 2.15, -0.06, 1.9, 1.25, 0.09, DARK, '');
      signs.hang(k, id, 0, 2.15, 0, 1.8, 1.15);
      g.box(0, 2.83, -0.02, 1.9, 0.06, 0.1, BLOOD);
    }
  }

  // ---------------------------------------------------------------- THE ARTERIES

  const artery = start('artery');
  const heart = start('heart');
  totem(artery + 4, 'artery', BLOOD);
  vein(artery - 14, heart - 6, -1, BLOOD, 0.8);
  vein(artery - 14, heart - 6, 1, BLOOD, 0.8);
  // Hoops of red light over the road at the top of each sweep, like looking down a vessel.
  for (const s of [artery + 58, artery + 74, artery + 90, artery + 214, artery + 230, artery + 246, artery + 262]) {
    const { k, g } = bin(s);
    for (const q of [k, g]) q.at(t, s, 0);
    const w = t.at(t.right, s) + 1.1;
    const lean = t.at(t.lean, s);
    const ring = (i: number, off: number): [number, number, number] => {
      const a = (i / 16) * Math.PI;
      const x = Math.cos(a) * w;
      return [x, -0.4 + lean * x + Math.pow(Math.sin(a), 0.8) * 7.6, off];
    };
    for (let i = 0; i < 16; i++) {
      k.bar(ring(i, 0), ring(i + 1, 0), 0.24, 0x3a1218, 6);
      g.tag = t.wrap(s) + i;
      g.bar(ring(i, 0.24), ring(i + 1, 0.24), 0.07, BLOOD, 4);
    }
    t.point(s, 0, p4);
    lamps.add(p4.x, p4.y, p4.z, 8, BLOOD, 0.75);
  }
  for (const s of [artery + 24, artery + 120, artery + 165, artery + 300]) mast(s, s % 2 > 1 ? 1 : -1, 0xffd9c8);
  boards(artery + 88, artery + 160, -1, 'arrowR');
  boards(artery + 180, artery + 236, 1, 'arrowL');

  // ---------------------------------------------------------------- HEARTBREAK

  const ribs = start('ribs');
  const bowl = (heart + ribs) / 2 + 8;
  totem(heart - 4, 'heart', BLOOD);
  tyreWall(heart + 24, ribs - 22, -1);
  fence(heart + 6, ribs - 6, -1);
  for (let i = 0; i < 7; i++) stand(heart + 36 + i * 20.5, -1, 21.5, 11, i % 3, 3.6, 0.88);
  for (const s of [heart + 24, bowl - 34, bowl + 34, ribs - 20]) mast(s, -1, 0xffe9e0, 17);
  boards(heart + 40, ribs - 30, -1, 'arrowR');
  // The heart itself, standing in the middle of the bowl: a cage of light on steel legs, beating.
  const heartMesh = ((): { mesh: Mesh; x: number; y: number; z: number } => {
    let x = 0;
    let z = 0;
    let c = 0;
    for (let s = heart + 20; s < ribs - 12; s += 4) {
      t.point(s, 0, p4);
      x += p4.x;
      z += p4.z;
      c++;
    }
    x /= c;
    z /= c;
    z += 6;
    const y = terrainHeight(x, z);
    const g = new Sculpt();
    g.tag = BEAT;
    const { k } = bin(bowl);
    k.put(x, y, z);
    const size = 11.4;
    // Half a heart's outline from the notch round to the point, swung round the upright axis.
    const half = (u: number): [number, number] => {
      const a = u * Math.PI;
      const w = 16 * Math.sin(a) ** 3;
      const h = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      return [(w / 16) * size, (h / 16) * size];
    };
    const N = 22;
    const M = 12;
    const at = (i: number, j: number): [number, number, number] => {
      const [w, h] = half(i / N);
      const b = (j / M) * Math.PI * 2;
      // Two lobes at the top: the notch only dips across the middle.
      const lobe = Math.abs(Math.cos(b));
      const up = h + (i < N * 0.3 ? (1 - lobe) * -1.6 : 0);
      return [Math.cos(b) * w, up, Math.sin(b) * w * 0.62];
    };
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) g.bar(at(i, j), at(i + 1, j), j % (M / 2) ? 0.09 : 0.24, j % (M / 2) ? 0xd01528 : BLOOD, j % (M / 2) ? 4 : 6);
    for (const i of [5, 8, 11, 14, 17]) for (let j = 0; j < M * 2; j++) g.bar(at(i, j / 2), at(i, (j + 1) / 2), 0.08, 0xb01022, 4);
    // Its beat, straight through it.
    const line = [[-17.5, 0], [-6.6, 0], [-5.2, 1.1], [-3.8, 0], [-2.7, -1.1], [-1.1, 8], [1, -5.7], [2.3, 0], [4.7, 1.6], [6.4, 0], [17.5, 0]] as const;
    for (let i = 1; i < line.length; i++) g.bar([line[i - 1]![0], line[i - 1]![1], 0], [line[i]![0], line[i]![1], 0], 0.17, BONE, 6);
    const o = new Mesh(g.build(), glowMat);
    const up = 18.5;
    o.position.set(x, y + up, z);
    group.add(o);
    // Legs, and the great vessels they're dressed as.
    for (const [a, b] of [[-17.5, 0], [17.5, 0]] as const) {
      k.truss([a, -1, b], [a, up, b], 1.1, STEEL, 2, 0.08);
      k.box(a, 0, b, 3, 1.4, 3, CONCRETE);
    }
    for (const a of [-2.6, 2.6]) k.bar([a * 1.8, -1, 0], [a * 0.35, up - 8.2, 0], 0.42, 0x4a1119, 8, 0.24);
    k.box(0, 0.4, 0, 14, 1.6, 7, 0x2b2026);
    signs.hang(k, 'heartplate', 0, 0.5, 3.53, 11, 1.2);
    halos.push({ x, y: y + up, z, size: 46, hex: 0xff2030, beat: 1 });
    lamps.add(x, y + 3, z, 30, BLOOD, 0.75);
    taken.push([x, z, 38]);
    return { mesh: o, x, y: y + up, z };
  })();

  // ---------------------------------------------------------------- THE RIBCAGE

  const bypass = start('bypass');
  totem(ribs + 3, 'ribs', BONE);
  {
    const many = 19;
    const gap = (bypass - ribs - 64) / (many - 1);
    for (let i = 0; i < many; i++) {
      const s = ribs + 24 + i * gap;
      const { k, g } = bin(s);
      for (const q of [k, g]) q.at(t, s, 0);
      const lean = t.at(t.lean, s);
      const w = t.at(t.right, s) + 1.6;
      // Full in the middle of the chest, shorter at its ends.
      const big = 0.82 + 0.3 * Math.sin((i / (many - 1)) * Math.PI);
      const tall = 7.6 + 2.2 * big;
      for (const side of [-1, 1]) {
        const low = drop(s, side * w);
        const point = (u: number): [number, number, number] => {
          const a = u * Math.PI * 0.5;
          const x = side * (Math.cos(a) * (w + 0.4) + Math.sin(a * 2) * 2.1 * big);
          return [x, lean * x + Math.sin(a) ** 0.9 * tall, -Math.sin(a * 2) * 1.5 + u * 1.1];
        };
        const fat = (u: number) => 0.5 - 0.27 * u + 0.1 * Math.sin(u * Math.PI);
        for (let j = 0; j < 11; j++) {
          k.bar(point(j / 11), point((j + 1) / 11), fat(j / 11), 0xe4dac4, 7, fat((j + 1) / 11));
        }
        const [x, y, z] = point(0);
        k.bar([x, Math.min(-0.6, low - 1), z], [x, y + 0.1, z], 0.62, 0xcfc4ac, 7, 0.5);
        g.box(x - side * 0.75, 0.9, z, 0.3, 0.2, 0.5, LIFE);
        halo(k, x - side * 0.75, 1.1, z, 1.7, LIFE, 1);
      }
      // The spine along the top.
      k.box(0, tall + 0.35, 1.1, 1.5, 1.1, 1.5, 0xe4dac4, '');
      k.plate([[-0.35, tall + 0.8], [0.35, tall + 0.8], [0.1, tall + 2.2], [-0.1, tall + 2.2]], 1.1, 0.9, 0xd6cbb4);
      if (i < many - 1) k.bar([0, tall + 0.35, 0.6], [0, tall + 0.35, -gap + 1.6], 0.34, 0xb9ae98, 6);
      t.point(s, 0, p4);
      lamps.add(p4.x, p4.y, p4.z, 8, 0xc8ffe0, 0.55);
    }
  }
  vein(ribs + 14, bypass - 14, 1, LIFE, 0, 1.18);
  vein(ribs + 14, bypass - 14, -1, LIFE, 0, 1.18);

  // ---------------------------------------------------------------- THE BYPASS

  const ward = start('ward');
  const over = t.above;
  totem(bypass + 2, 'bypass', ICE);
  bridge();
  vein(over - 62, over + 62, -1, ICE, 0, 1.2);
  vein(over - 62, over + 62, 1, ICE, 0, 1.2);
  for (const s of [bypass + 28, ward - 14]) mast(s, 1);
  fence(over - 20, over + 20, 1);
  fence(over - 20, over + 20, -1);

  /** The flyover: a steel bowstring over the start straight. */
  function bridge(): void {
    const reach = 34;
    const { k, g } = bin(over);
    const steps = 12;
    const w = t.at(t.right, over) + 1.25;
    const rib = (i: number, side: number, off = 0): [number, number, number] => {
      const s = over - reach + (2 * reach * i) / steps;
      const u = (i / steps) * 2 - 1;
      t.point(s, side * (w + off), p4);
      return [p4.x, t.height(s, side * w) + (1 - u * u) * 10.5 + 0.4, p4.z];
    };
    k.put(0, 0, 0);
    g.put(0, 0, 0);
    for (const side of [-1, 1]) {
      for (let i = 0; i < steps; i++) {
        k.bar(rib(i, side), rib(i + 1, side), 0.42, 0xdadfe6, 4);
        g.bar(rib(i, side, -0.42), rib(i + 1, side, -0.42), 0.06, ICE, 4);
        if (i) {
          const a = rib(i, side);
          const s = over - reach + (2 * reach * i) / steps;
          k.bar(a, [a[0], t.height(s, side * w) + 0.6, a[2]], 0.05, 0xb8c0ca, 4);
        }
      }
    }
    for (const i of [3, 4.5, 6, 7.5, 9]) k.bar(rib(i, -1), rib(i, 1), 0.16, 0xc2c8d0, 4);
    // Deck: edge beams, cross beams, soffit; piers at the ends.
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = over - SPAN - 1.5 + ((2 * SPAN + 3) * i) / n;
      const b = over - SPAN - 1.5 + ((2 * SPAN + 3) * (i + 1)) / n;
      const c = (s: number, d: number, up: number): [number, number, number] => {
        t.point(s, d, p4);
        return [p4.x, p4.y + up, p4.z];
      };
      const W = t.at(t.right, a) + 0.7;
      for (const side of [-1, 1]) {
        const o = side * W;
        const q = [c(a, o, 0.9), c(b, o, 0.9), c(b, o, -1.25), c(a, o, -1.25)] as const;
        k.quad(q[0], q[1], q[2], q[3], 0x2c3f66);
        k.quad(c(a, o, -1.25), c(b, o, -1.25), c(b, o - side * 1.2, -1.25), c(a, o - side * 1.2, -1.25), 0x22304e);
        k.quad(c(a, o - side * 1.2, -1.25), c(b, o - side * 1.2, -1.25), c(b, o - side * 1.2, -0.3), c(a, o - side * 1.2, -0.3), 0x1c2740);
      }
      k.quad(c(a, -W, -0.32), c(b, -W, -0.32), c(b, W, -0.32), c(a, W, -0.32), 0x34373f);
      if (i % 2 === 0) k.bar(c(a, -W, -0.7), c(a, W, -0.7), 0.24, 0x1c2740, 4);
    }
    // Names on both faces, over the start straight.
    const low = t.under;
    k.at(t, low, 0);
    for (const e of [-1, 1]) {
      const s = over + e * (SPAN + 0.6);
      k.at(t, s, 0);
      const W = t.at(t.right, s) + 0.7;
      t.point(s, 0, p4);
      const deep = p4.y - terrainHeight(p4.x, p4.z) + 2;
      k.box(0, -0.35 - deep / 2, 0, W * 2, deep, 1.4, 0x8d887e);
      for (const x of [-W + 0.8, 0, W - 0.8]) k.box(x, -0.35 - deep / 2, -e * 0.95, 1.1, deep, 0.6, 0xa29c90);
    }
    // The board on the side you drive at.
    t.point(over, 0, p4);
    const side = Math.sign(Math.sin(t.heading(low)) * -t.at(t.tz, over) + -Math.cos(t.heading(low)) * t.at(t.tx, over)) * -1 || 1;
    for (const e of [side, -side]) {
      k.at(t, over, e * (t.at(t.right, over) + 0.8), 0, e > 0 ? Math.PI / 2 : -Math.PI / 2);
      g.at(t, over, e * (t.at(t.right, over) + 0.8), 0, e > 0 ? Math.PI / 2 : -Math.PI / 2);
      k.box(0, 0.35, 0.06, 20, 2.5, 0.12, INK, '');
      signs.hang(k, e === side ? 'breathwide' : 'pulsewide', 0, 0.35, 0.14, 19.4, 2.2);
      g.box(0, 1.65, 0.14, 20, 0.07, 0.07, e === side ? BLOOD : LIFE);
      g.box(0, -0.95, 0.14, 20, 0.07, 0.07, e === side ? BLOOD : LIFE);
    }
    // White light bars slung across the road beneath the deck: they run over your car one after another.
    t.point(low, 0, p4);
    const roof = p4.y + 5.72;
    carGlints.uBarsAt.value.set(p4.x, roof, p4.z, BARS.wide / 2);
    carGlints.uBarsRun.value.set(t.at(t.tx, low), t.at(t.tz, low), BARS.gap, (BARS.many / 2) * BARS.gap);
    for (let i = 0; i < BARS.many; i++) {
      const s = low + (i - (BARS.many - 1) / 2) * BARS.gap;
      for (const q of [k, g]) q.at(t, s, 0);
      t.point(s, 0, p4);
      const up = roof - p4.y;
      k.box(0, up + 0.13, 0, BARS.wide + 0.5, 0.2, 0.46, DARK, '');
      for (const x of [-BARS.wide * 0.36, BARS.wide * 0.36]) k.bar([x, up + 0.2, 0], [x, up + 1.6, 0], 0.03, STEEL, 4);
      g.box(0, up, 0, BARS.wide, 0.07, 0.34, 0xffffff, 't');
      t.point(s, 0, p4);
      for (const d of [-3, 3]) {
        t.point(s, d, p4);
        lamps.add(p4.x, p4.y, p4.z, 3.4, 0xf0f6ff, 0.62);
      }
    }
  }

  // ---------------------------------------------------------------- THE WARD

  const flat = start('flat');
  totem(ward + 5, 'ward', TEAL);
  // The corridor: bare concrete frames with hospital strip lights, one or two of them on their way out.
  {
    const from = ward + 176;
    for (let i = 0; i < 10; i++) {
      const s = from + i * 6.4;
      const { k, g } = bin(s);
      for (const q of [k, g]) q.at(t, s, 0);
      const lean = t.at(t.lean, s);
      const w = t.at(t.right, s) + 1.1;
      for (const side of [-1, 1]) {
        const low = drop(s, side * w);
        k.box(side * w, (low - 1 + 6.4) / 2 + lean * side * w * 0.5, 0, 0.9, 6.4 - low + 1, 1.0, 0xa9a69e);
        k.box(side * (w - 0.47), 3.2, 0, 0.05, 1.6, 1.02, i % 3 ? 0x15a07a : BLOOD, '');
      }
      k.box(0, 6.6, 0, w * 2 + 0.9, 0.9, 1.0, 0xb5b2aa, '');
      if (i < 9) {
        for (const x of [-w * 0.55, w * 0.55]) k.box(x, 6.95, -3.2, w * 0.7, 0.25, 6.4, 0x807e79, '');
        const tired = i === 3 || i === 6;
        g.tag = tired ? BEAT : STEADY;
        for (const x of [-2.6, 2.6]) g.box(x, 6.08, -3.2, 0.26, 0.08, 4.2, 0xd8fff4, 't');
        g.tag = STEADY;
        t.point(s + 3.2, 0, p4);
        lamps.add(p4.x, p4.y, p4.z, 6.4, 0xd0fff0, tired ? 0.35 : 0.95);
      }
    }
    t.point(from + 28, 0, p4);
    taken.push([p4.x, p4.z, 40]);
  }
  // Containers and slabs stood about it, and a green cross over the lot.
  for (const [s, side, away, hex, two] of [[ward + 40, -1, 5, 0x14785f, 1], [ward + 54, -1, 5.4, 0xb3202c, 0], [ward + 84, -1, 5, 0x35506e, 1], [ward + 118, 1, 5, 0xd8d4c8, 0], [ward + 132, 1, 5.2, 0x14785f, 1], [ward + 262, 1, 5.2, 0x35506e, 1], [ward + 276, 1, 5, 0xb3202c, 0], [ward + 300, -1, 5, 0x14785f, 0]] as const) {
    const { k } = bin(s);
    const d = edge(s, side) + side * away;
    const low = drop(s, d);
    for (let u = 0; u <= two; u++) {
      k.at(t, s + u * 1.2, d, 0, (r() - 0.5) * 0.12);
      const c = u ? 0x4b4f57 : hex;
      k.box(0, low + 1.3 + u * 2.6, 0, 2.44, 2.59, 11.8, c, 'b');
      for (let z = -5.6; z <= 5.6; z += 0.62) for (const x of [-1.24, 1.24]) k.box(x, low + 1.3 + u * 2.6, z, 0.06, 2.2, 0.3, c, 'bt');
    }
    t.point(s, d, p4);
    taken.push([p4.x, p4.z, 9]);
  }
  {
    const s = ward + 104;
    const { k, g } = bin(s);
    const d = edge(s, -1) - 16;
    const low = drop(s, d);
    for (const q of [k, g]) q.at(t, s, d, 0, Math.PI / 2 - 0.3);
    k.truss([0, low - 1, -0.8], [0, 14, -0.8], 1.3, STEEL, 2.1, 0.08);
    const cross = [[-1.5, -4.5], [1.5, -4.5], [1.5, -1.5], [4.5, -1.5], [4.5, 1.5], [1.5, 1.5], [1.5, 4.5], [-1.5, 4.5], [-1.5, 1.5], [-4.5, 1.5], [-4.5, -1.5], [-1.5, -1.5]] as const;
    k.box(0, 14, 0, 3, 9, 0.5, 0x0d3a2e, '');
    k.box(0, 14, 0, 9, 3, 0.5, 0x0d3a2e, '');
    g.tag = BEAT;
    cross.forEach(([x, y], i) => {
      const [a, b] = cross[(i + 1) % cross.length]!;
      for (const z of [0.3, -0.3]) g.bar([x, y + 14, z], [a, b + 14, z], 0.13, TEAL, 5);
    });
    g.tag = STEADY;
    k.spot(0, 14, 0.5, p4);
    halos.push({ x: p4.x, y: p4.y, z: p4.z, size: 17, hex: TEAL, beat: 1 });
    t.point(s, d, p4);
    lamps.add(p4.x, p4.y, p4.z, 18, TEAL, 0.6);
    taken.push([p4.x, p4.z, 9]);
  }
  tyreWall(ward + 118, ward + 150, -1);
  tyreWall(ward + 196, ward + 232, 1);
  boards(ward + 14, ward + 76, 1, 'arrowL');
  boards(ward + 96, ward + 160, -1, 'arrowR');
  boards(ward + 178, ward + 238, 1, 'arrowL');
  vein(ward + 10, ward + 168, -1, TEAL, 0, 1.2);
  vein(ward + 236, flat - 8, 1, TEAL, 0, 1.2);
  for (const [s, side] of [[ward + 24, 1], [ward + 66, 1], [ward + 108, -1], [ward + 150, -1], [ward + 252, 1], [ward + 290, -1], [ward + 330, 1]] as const) mast(s, side, 0xdffff4, 12);

  // ---------------------------------------------------------------- FLATLINE

  let hair = flat;
  while (Math.abs(t.at(t.bend, hair)) < 0.02) hair += 1;
  totem(flat + 3, 'flat', LIFE);
  for (const m of [100, 50]) {
    const s = hair - m;
    const { k } = bin(s);
    for (const side of [-1, 1]) {
      k.at(t, s, edge(s, side) + side * 0.85);
      k.bar([0, 0, -0.06], [0, 3.1, -0.06], 0.06, STEEL);
      k.box(0, 2.55, -0.06, 1.3, 1.5, 0.08, DARK, '');
      signs.hang(k, `m${m}`, 0, 2.55, 0, 1.2, 1.4);
    }
  }
  tyreWall(hair + 4, hair + 96, 1);
  fence(hair - 26, L - 46, 1);
  boards(hair + 10, hair + 90, 1, 'arrowL');
  for (let i = 0; i < 4; i++) stand(hair + 16 + i * 24, 1, 24, 10, (i + 1) % 4, 3.4);
  for (const s of [hair - 22, hair + 28, hair + 64, hair + 104]) mast(s, 1, 0xe8edff, 16);
  mast(hair + 46, -1);
  screen(hair + 46, -1, 13, 15, 8, 3.2, -Math.PI / 2);
  hoarding(bendAt + 14, -1, 7, 12, 4.6, 0.35);
  hoarding(bypass - 26, -1, 6, 10, 3.4, 0.3, true);
  hoarding(ward + 34, 1, 8, 11, 5.4, -0.3);
  hoarding(hair - 6, 1, 8, 13, 6.2, -0.3, true);
  vein(flat + 10, hair - 4, 1, LIFE, 0, 1.2);
  vein(flat + 10, L - 40, -1, LIFE, 0, 1.2);

  // ---------------------------------------------------------------- one mesh a stretch

  for (const b of bins.values()) {
    if (!b.k.empty) {
      const o = new Mesh(b.k.build(), solid);
      o.castShadow = true;
      o.receiveShadow = true;
      group.add(o);
    }
    if (!b.g.empty) group.add(new Mesh(b.g.build(), glowMat));
  }
  {
    const tex = new CanvasTexture(signs.canvas);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 8;
    textures.push(tex);
    group.add(quads(signs.pos, signs.uv, keep(hazy(new MeshBasicMaterial({ map: tex, color: 0xd6d2cc }), 'sign'))));
  }
  {
    // The big screens: a trace that draws itself, over and over.
    const tex = screenPicture();
    textures.push(tex);
    const m = keep(
      hazy(new MeshBasicMaterial({ map: tex }), 'screen', {
        colour: /* glsl */ `
          vec2 q = vMapUv;
          float at = fract(uTime * 0.36);
          float near = q.x < at ? at - q.x : at - q.x + 1.0;
          float line = texture2D(map, q).a;
          vec3 pic = texture2D(map, q).rgb;
          float dots = 0.86 + 0.14 * sin(q.x * 700.0) * sin(q.y * 400.0);
          vec3 green = vec3(0.05, 1.0, 0.42);
          diffuseColor.rgb = pic * (0.85 + 0.35 * uBeat) + green * (1.0 - line) * smoothstep(0.75, 0.0, near) * 1.4;
          diffuseColor.rgb *= dots;
          diffuseColor.a = 1.0;
        `,
      }),
    );
    group.add(quads(screens.pos, screens.uv, m));
  }
  {
    const tex = fenceTexture();
    textures.push(tex);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(wire.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(wire.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(wire.uv), 2));
    g.setIndex(wire.idx);
    g.computeBoundingSphere();
    const o = new Mesh(g, keep(matt('wire', { map: tex, transparent: true, depthWrite: false, side: DoubleSide, opacity: 0.55 })));
    o.renderOrder = 3;
    group.add(o);
  }
  crowd();
  bunting();
  tyreStacks();
  skyline();
  lake();
  woods();
  group.add(glows());

  function quads(pos: number[], uv: number[], m: Material): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.computeBoundingSphere();
    return new Mesh(g, m);
  }

  function crowd(): void {
    const tex = crowdTexture();
    textures.push(tex);
    const m = keep(
      matt('crowd', { map: tex, alphaTest: 0.5, side: DoubleSide }, {
        vertexTop: 'attribute vec2 who;',
        begin: /* glsl */ `
          float wild = 0.25 + uCheer;
          float hop = abs(sin(uTime * (3.2 + who.y * 2.6) + who.y * 40.0));
          transformed.y += hop * hop * 0.16 * wild * step(0.35, fract(who.y * 7.3 + uCheer * 0.7));
          transformed.x += sin(uTime * 1.7 + who.y * 30.0) * 0.03 * position.y;
        `,
        colour: '',
      }),
    );
    // Which person: the picture's column, by instance. (Shirts take the instance's colour.)
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (sh, rr) => {
      base.call(m, sh, rr);
      sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = vec2((uv.x + who.x) / ${FANS.toFixed(1)}, uv.y);`);
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <color_fragment>',
        `float pale = min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b);
         float grey = 1.0 - smoothstep(0.02, 0.09, max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b) - pale);
         diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, grey * step(0.16, pale));`,
      );
    };
    const shirts = [0xd8d4ca, 0xc0202d, 0x1c4fa8, 0x15a06a, 0xf0c020, 0x2a2c33, 0xe87722, 0x6f3fb0, 0x8f98a5, 0x9b1f2c];
    // Neighbouring stands together: a few draws for the lot, culled by where they are.
    const lots = new Map<string, typeof fans[number]>();
    for (const f of fans) {
      if (!f.length) continue;
      const key = `${Math.floor(f[0]!.x / 130)}|${Math.floor(f[0]!.z / 130)}`;
      lots.set(key, (lots.get(key) ?? []).concat(f));
    }
    for (const f of lots.values()) {
      const g = new PlaneGeometry(0.62, 1.24);
      g.translate(0, 0.66, 0);
      const who = new Float32Array(f.length * 2);
      const o = new InstancedMesh(g, m, f.length);
      f.forEach((p, i) => {
        const h = 0.92 + r() * 0.2;
        o.setMatrixAt(i, m4.compose(p4.set(p.x, p.y, p.z), q4.setFromAxisAngle(UP, p.yaw + (r() - 0.5) * 0.5), s4.set(h, h, h)));
        o.setColorAt(i, col.setHex(shirts[Math.floor(r() * shirts.length)]!));
        who[i * 2] = Math.floor(r() * FANS);
        who[i * 2 + 1] = r();
      });
      g.setAttribute('who', new InstancedBufferAttribute(who, 2));
      o.computeBoundingSphere();
      group.add(o);
    }
  }

  function bunting(): void {
    const g = new PlaneGeometry(2.1, 1.3, 8, 1);
    g.translate(1.05, 0, 0);
    const m = keep(
      matt('flag', { side: DoubleSide }, {
        begin: 'float fly = position.x; transformed.z += sin(position.x * 3.0 - uTime * 7.0 + instanceMatrix[3].x) * 0.16 * fly; transformed.y += sin(position.x * 2.0 - uTime * 5.0) * 0.05 * fly;',
      }),
    );
    const o = new InstancedMesh(g, m, flags.length);
    flags.forEach((f, i) => {
      o.setMatrixAt(i, m4.compose(p4.set(f.x, f.y, f.z), q4.setFromAxisAngle(UP, f.yaw), s4.set(1, 1, 1)));
      o.setColorAt(i, col.setHex(f.hex));
    });
    o.computeBoundingSphere();
    group.add(o);
  }

  function tyreStacks(): void {
    const k = new Sculpt();
    k.foot = 1;
    const ring = (y: number, rad: number, i: number): [number, number, number] => [Math.cos((i / 9) * Math.PI * 2) * rad, y, Math.sin((i / 9) * Math.PI * 2) * rad];
    for (let j = 0; j < 4; j++) {
      const y = j * 0.27;
      for (let i = 0; i < 9; i++) {
        k.quad(ring(y, 0.27, i + 1), ring(y, 0.27, i), ring(y + 0.07, 0.34, i), ring(y + 0.07, 0.34, i + 1), 0xffffff, 0.35, 1);
        k.quad(ring(y + 0.07, 0.34, i + 1), ring(y + 0.07, 0.34, i), ring(y + 0.2, 0.34, i), ring(y + 0.2, 0.34, i + 1), 0xffffff);
        k.quad(ring(y + 0.2, 0.34, i + 1), ring(y + 0.2, 0.34, i), ring(y + 0.27, 0.27, i), ring(y + 0.27, 0.27, i + 1), 0xffffff, 1, 0.45);
        if (j === 3) k.quad(ring(y + 0.27, 0.27, i + 1), ring(y + 0.27, 0.27, i), ring(y + 0.16, 0.14, i), ring(y + 0.16, 0.14, i + 1), 0x8a8a8a, 0.7, 0.2);
      }
    }
    const g = k.build();
    // Seen from a way off, a stack is a ribbed column.
    const plain = new Sculpt();
    plain.foot = 1;
    const post = (y: number, rad: number, i: number): [number, number, number] => [Math.cos((i / 6) * Math.PI * 2) * rad, y, Math.sin((i / 6) * Math.PI * 2) * rad];
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 4; j++) plain.quad(post(j * 0.27, 0.35, i + 1), post(j * 0.27, 0.35, i), post(j * 0.27 + 0.27, 0.35, i), post(j * 0.27 + 0.27, 0.35, i + 1), 0xffffff, 0.75, 0.62);
      plain.tri(post(1.08, 0.35, i + 1), post(1.08, 0.35, i), [0, 0.98, 0], 0xffffff, 0.8, 0.8, 0.15);
    }
    const gf = plain.build();
    // Painted rubber: every third stack is bare.
    const m = keep(matt('tyre', { vertexColors: true }));
    for (let a = 0; a < tyres.length; a += 36) {
      const some = tyres.slice(a, a + 36);
      const o = new InstancedMesh(g, m, some.length);
      some.forEach((p, i) => {
        o.setMatrixAt(i, m4.compose(p4.set(p.x, p.y - 0.02, p.z), q4.setFromAxisAngle(UP, r() * 6), s4.set(1, 0.97 + r() * 0.05, 1)));
        o.setColorAt(i, col.setHex((a + i) % 3 === 2 ? 0x24252a : p.hex));
      });
      o.receiveShadow = true;
      o.computeBoundingSphere();
      const far = new InstancedMesh(gf, m, some.length);
      far.instanceMatrix = o.instanceMatrix;
      far.instanceColor = o.instanceColor;
      far.receiveShadow = true;
      far.boundingSphere = o.boundingSphere;
      group.add(o, far);
      swaps.push({ near: o, far, x: o.boundingSphere!.center.x, z: o.boundingSphere!.center.z, r: o.boundingSphere!.radius + 26 });
    }
  }

  /** The town, seen from out here: rooftops and lit windows on the skyline, where they really are. */
  function skyline(): void {
    const tex = windowsTexture();
    textures.push(tex);
    const m = keep(matt('town', { map: tex, vertexColors: true, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55 }));
    const pos: number[] = [];
    const uv: number[] = [];
    const color: number[] = [];
    const put = (x: number, z: number, yaw: number, w: number, d: number, h: number, kind: 0 | 1, roof: number) => {
      const y = terrainHeight(x, z) - 1;
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const at = (a: number, b: number, e: number): [number, number, number] => [x + a * c + e * s, y + b, z - a * s + e * c];
      const face = (a: [number, number, number][], u: number, v: number, shade: number, flatRoof = false) => {
        const uvs = [[0, 0], [u, 0], [u, v], [0, v]];
        for (const i of [0, 1, 2, 0, 2, 3]) {
          pos.push(...a[i]!);
          uv.push(flatRoof ? 0.02 : kind * 0.5 + 0.002 + uvs[i]![0]! * 0.496, flatRoof ? 0.99 : uvs[i]![1]!);
          color.push(shade, shade, shade);
        }
      };
      const [a, b] = [w / 2, d / 2];
      face([at(-a, 0, b), at(a, 0, b), at(a, h, b), at(-a, h, b)], 1, 1, 1);
      face([at(a, 0, -b), at(-a, 0, -b), at(-a, h, -b), at(a, h, -b)], 1, 1, 1);
      face([at(a, 0, b), at(a, 0, -b), at(a, h, -b), at(a, h, b)], 1, 1, 0.7);
      face([at(-a, 0, -b), at(-a, 0, b), at(-a, h, b), at(-a, h, -b)], 1, 1, 0.8);
      if (roof) {
        face([at(-a, h, b + 0.3), at(a, h, b + 0.3), at(a, h + roof, 0), at(-a, h + roof, 0)], 1, 1, 0.42, true);
        face([at(a, h, -b - 0.3), at(-a, h, -b - 0.3), at(-a, h + roof, 0), at(a, h + roof, 0)], 1, 1, 0.36, true);
      } else face([at(-a, h, b), at(a, h, b), at(a, h, -b), at(-a, h, -b)], 1, 1, 0.3, true);
    };
    for (const e of TERRACES) {
      const yaw = -(e.headingDeg * Math.PI) / 180;
      for (let i = 0; i < e.houses; i++) {
        const o = (i - (e.houses - 1) / 2) * 5.6;
        put(e.x + Math.cos(yaw) * o, e.z - Math.sin(yaw) * o, yaw, 5.6, 8.4, 6.4, 0, 2.7);
      }
    }
    for (const [x, z, w, d, h] of [[-98, -222, 18, 16, 62], [-72, -224, 16, 16, 84], [-46, -222, 20, 16, 52], [-14, -226, 16, 16, 118], [22, -222, 18, 18, 74], [58, -224, 16, 18, 80], [-122, -222, 18, 16, 100], [-60, -292, 26, 16, 46], [-28, -290, 20, 16, 58]] as const) put(x, z, 0, w, d, h, 1, 0);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    group.add(new Mesh(g, m));
  }

  /** The lake by the start straight, with the evening in it, and the fans' camp on its far shore. */
  function lake(): void {
    const g = new PlaneGeometry(LAKE.x1 - LAKE.x0, LAKE.z1 - LAKE.z0).rotateX(-Math.PI / 2).translate((LAKE.x0 + LAKE.x1) / 2, LAKE.y, (LAKE.z0 + LAKE.z1) / 2);
    const water = keep(
      hazy(new MeshBasicMaterial({ color: 0xffffff }), 'lake', {
        colour: `
  vec3 way = normalize(vWorldAt - cameraPosition);
  float off = length(vWorldAt - cameraPosition);
  vec2 w = vWorldAt.xz + 2.3 * vec2(sin(vWorldAt.z * 0.21 + 1.3), sin(vWorldAt.x * 0.17));
  // Small ripples close by only (from the air they'd weave a pattern); long slow swells and wind patches at any distance.
  float fine = 0.05 * (1.0 - smoothstep(18.0, 70.0, off));
  vec2 tilt = fine * vec2(sin(w.x * 1.7 + w.y * 0.6 + uTime * 1.3) + sin(w.x * 0.71 - w.y * 2.3 - uTime), sin(w.y * 2.1 - w.x * 0.9 + uTime * 1.2) + sin(w.y * 0.83 + w.x * 1.9 + uTime * 0.8));
  float wind = sin(w.x * 0.045 + 1.7 * sin(w.y * 0.031 + uTime * 0.05)) * sin(w.y * 0.063 - 1.4 * sin(w.x * 0.024)) * 0.5 + 0.5;
  wind = smoothstep(0.25, 0.85, wind);
  tilt += 0.022 * vec2(sin(w.x * 0.19 + w.y * 0.11 + uTime * 0.4), sin(w.y * 0.23 - w.x * 0.07 + uTime * 0.3));
  vec3 up = normalize(vec3(tilt.x, 1.0, tilt.y));
  vec3 back = reflect(way, up);
  back.y = abs(back.y);
  float edge = 0.05 + 0.95 * pow(1.0 - max(dot(-way, up), 0.0), 4.0);
  // The low sun's road across the water, broken up by the swell.
  vec2 toSun = normalize(uSun.xz);
  float along = max(dot(normalize(back.xz), toSun), 0.0);
  float road = pow(along, mix(90.0, 26.0, wind)) * (0.35 + 0.65 * wind) * smoothstep(0.75, 0.1, back.y);
  diffuseColor.rgb = mix(vec3(0.010, 0.020, 0.036), duskSky(back), clamp(edge * mix(1.0, 1.9, wind), 0.0, 1.0) * (0.35 + 0.65 * smoothstep(0.03, 0.16, back.y))) + vec3(1.0, 0.52, 0.26) * road * 0.75;`,
      }),
    );
    group.add(new Mesh(g, water));
    // Tents, lit from inside.
    const tent = new Sculpt();
    tent.tri([-1.5, 0, 1.6], [1.5, 0, 1.6], [0, 1.75, 1.45], 0xffffff, 1, 1, 0.45);
    tent.tri([1.5, 0, -1.6], [-1.5, 0, -1.6], [0, 1.75, -1.45], 0xffffff, 1, 1, 0.45);
    tent.quad([1.5, 0, 1.6], [1.5, 0, -1.6], [0, 1.75, -1.45], [0, 1.75, 1.45], 0xffffff, 0.8, 0.35);
    tent.quad([-1.5, 0, -1.6], [-1.5, 0, 1.6], [0, 1.75, 1.45], [0, 1.75, -1.45], 0xffffff, 0.8, 0.35);
    const lit = keep(hazy(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }), 'tent'));
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 260 && spots.length < 64; i++) {
      const ring = r() < 0.5;
      const x = ring ? 20 + r() * 95 : -150 + r() * 190;
      const z = ring ? 120 + r() * 95 : 70 + r() * 45;
      const y = terrainHeight(x, z);
      if (y < LAKE.y + 0.5 || spots.some((q) => Math.hypot(q[0] - x, q[2] - z) < 6.5)) continue;
      spots.push([x, y - 0.05, z]);
      taken.push([x, z, 5]);
    }
    const o = new InstancedMesh(tent.build(), lit, spots.length);
    const shades = [0xffb45a, 0xff8a4a, 0xffd27a, 0xe8604a, 0x7fd0c0, 0xf6c66a];
    spots.forEach((q, i) => {
      o.setMatrixAt(i, m4.compose(p4.set(...q), q4.setFromAxisAngle(UP, r() * 6.3), s4.setScalar(0.95 + r() * 0.5)));
      o.setColorAt(i, col.setHex(shades[i % shades.length]!));
      halos.push({ x: q[0], y: q[1] + 1, z: q[2], size: 9, hex: i % 5 === 4 ? 0x4fb8a8 : 0xff8a3a, beat: 0 });
    });
    o.computeBoundingSphere();
    group.add(o);
  }

  /** Pines on the hills and in belts beside the track; broad trees among them. */
  function woods(): void {
    const pine = new Sculpt();
    pine.bar([0, -0.6, 0], [0, 1.8, 0], 0.17, 0x2e211b, 5, 0.12);
    const hill = new Sculpt();
    for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) {
      const [a, b] = [(i / 6) * Math.PI * 2 + j, ((i + 1) / 6) * Math.PI * 2 + j];
      const [y, w] = [0.7 + j * 2.5, 2.4 - j * 0.65];
      hill.tri([Math.cos(a) * w, y, Math.sin(a) * w], [0, y + 3.8, 0], [Math.cos(b) * w, y, Math.sin(b) * w], 0x16281f, 0.62, 1.25, 0.62);
    }
    const jag = dice(5);
    for (let j = 0; j < 5; j++) {
      const y = 1.1 + j * 1.5;
      const w = 2.3 * (1 - j * 0.175);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + j;
        const b = ((i + 1) / 9) * Math.PI * 2 + j;
        const [ra, rb] = [w * (i % 2 ? 0.72 : 1.05), w * (i % 2 ? 1.05 : 0.72)];
        const sag = (i % 2 ? 0.2 : -0.16) + jag() * 0.05;
        pine.tri([Math.cos(a) * ra, y + (i % 2 ? 0.2 : -0.16), Math.sin(a) * ra], [0, y + 2.4, 0], [Math.cos(b) * rb, y - sag + 0.04, Math.sin(b) * rb], 0x16281f, 0.62, 1.25, 0.62);
      }
    }
    const broad = new Sculpt();
    broad.bar([0, -0.6, 0], [0.1, 3.2, 0], 0.26, 0x33261e, 6, 0.16);
    const blob = (x: number, y: number, z: number, s: number) => {
      const N = 8;
      const R = 5;
      const at = (i: number, j: number): [number, number, number] => {
        const a = (i / N) * Math.PI * 2 + j * 0.4;
        const b = (j / R) * Math.PI;
        const w = s * (0.86 + 0.24 * Math.sin(i * 12.9 + j * 7.7 + x));
        return [x + Math.sin(b) * Math.cos(a) * w, y - Math.cos(b) * w * 0.78, z + Math.sin(b) * Math.sin(a) * w];
      };
      for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) broad.quad(at(i + 1, j), at(i, j), at(i, j + 1), at(i + 1, j + 1), 0x26331c, 0.5 + j * 0.17, 0.67 + j * 0.17);
    };
    blob(0, 5.2, 0, 2.5);
    blob(1.5, 4.3, 0.7, 1.8);
    blob(-1.4, 4.4, -0.6, 1.9);
    blob(0.2, 4.2, -1.6, 1.7);
    const spots: { x: number; z: number; s: number; pine: boolean; far?: boolean }[] = [];
    const clear = (x: number, z: number, room: number) => {
      if (x > LAKE.x0 - 4 && x < LAKE.x1 + 4 && z > LAKE.z0 - 4 && z < LAKE.z1 + 4 && terrainHeight(x, z) < LAKE.y + 1) return false;
      for (let i = 0; i < t.n; i += 5) if ((t.x[i]! - x) ** 2 + (t.z[i]! - z) ** 2 < room * room) return false;
      for (const [a, b, d] of taken) if ((a - x) ** 2 + (b - z) ** 2 < d * d) return false;
      return true;
    };
    // Belts beside the sweepers, both sides; loose clumps everywhere else; a dark edge along the far hills.
    for (let i = 0; i < 520; i++) {
      const s = artery + 6 + r() * (heart - artery + 30);
      t.point(s, (r() < 0.62 ? -1 : 1) * (17 + r() ** 1.5 * 46), p4);
      if (clear(p4.x, p4.z, 15.5)) spots.push({ x: p4.x, z: p4.z, s: 0.8 + r() * 0.8, pine: r() < 0.86 });
    }
    for (let i = 0; i < 900; i++) {
      const x = -520 + r() * 960;
      const z = -340 + r() * 900;
      const wood = Math.sin(x * 0.019 + 1.3) * Math.cos(z * 0.023) + 0.35 * Math.sin(x * 0.05 - z * 0.04);
      if (wood < 0.28 || (x > -245 && z < 215 && terrainHeight(x, z) < LAKE.y + 0.6) || !clear(x, z, 21)) continue;
      spots.push({ x, z, s: 0.8 + r() * 0.9, pine: r() < 0.6 });
    }
    for (let i = 0; i < 620; i++) {
      const a = r() * Math.PI * 2;
      const d = 470 + r() * 210;
      const x = -40 + Math.cos(a) * d;
      const z = 60 + Math.sin(a) * d;
      spots.push({ x, z, s: 1.5 + r() * 1.3, pine: true, far: true });
    }
    const [pg, bg, hg] = [pine.build(), broad.build(), hill.build()];
    const m = keep(matt('tree', { vertexColors: true, side: DoubleSide }));
    const lots = new Map<string, typeof spots>();
    for (const o of spots) {
      const key = `${o.far ? 2 : o.pine ? 1 : 0}|${Math.floor(o.x / (o.far ? 700 : 260))}|${Math.floor(o.z / (o.far ? 700 : 260))}`;
      const l = lots.get(key);
      if (l) l.push(o);
      else lots.set(key, [o]);
    }
    for (const [key, l] of lots) {
      const o = new InstancedMesh(key[0] === '2' ? hg : key[0] === '1' ? pg : bg, m, l.length);
      l.forEach((e, i) => {
        const h = e.s * (0.9 + r() * 0.35);
        o.setMatrixAt(i, m4.compose(p4.set(e.x, terrainHeight(e.x, e.z) - 0.2, e.z), q4.setFromAxisAngle(UP, r() * 6.3), s4.set(e.s, h, e.s)));
        const v = 0.75 + r() * 0.5;
        o.setColorAt(i, col.setRGB(v * (1 + r() * 0.25), v, v * 0.95));
      });
      o.computeBoundingSphere();
      group.add(o);
    }
  }

  /** The soft light round every lamp, all in one go. */
  function glows(): Points {
    const tex = glowTexture();
    textures.push(tex);
    const g = new BufferGeometry();
    const pos = new Float32Array(halos.length * 3);
    const colour = new Float32Array(halos.length * 3);
    const how = new Float32Array(halos.length * 2);
    halos.forEach((h, i) => {
      pos.set([h.x, h.y, h.z], i * 3);
      col.setHex(h.hex).toArray(colour, i * 3);
      how.set([h.size, h.beat], i * 2);
    });
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('colour', new BufferAttribute(colour, 3));
    g.setAttribute('how', new BufferAttribute(how, 2));
    g.computeBoundingSphere();
    const m = keep(
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { ...live, tex: { value: tex }, tall: glowTall },
        vertexShader: `attribute vec3 colour; attribute vec2 how; varying vec3 vC; uniform float tall; uniform float uBeat;
          void main() {
            vec4 e = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * e;
            float d = length(e.xyz);
            gl_PointSize = min(tall * 0.9, tall * projectionMatrix[1][1] * 0.5 * how.x / max(d, 1.0));
            vC = colour * (how.y > 0.5 ? 0.22 + 0.5 * uBeat : 0.5) * exp(-d / 700.0);
          }`,
        fragmentShader: `uniform sampler2D tex; varying vec3 vC; void main() { gl_FragColor = vec4(vC * texture2D(tex, gl_PointCoord).a, 1.0); }`,
      }),
    );
    const o = new Points(g, m);
    o.renderOrder = 5;
    return o;
  }

  void clouds;
  // Nothing here moves about: its place in the world is worked out once.
  group.traverse((o) => {
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
  heartMesh.mesh.matrixAutoUpdate = true;
  heartMesh.mesh.onBeforeRender = () => {
    const k = 1 + 0.045 * live.uBeat.value;
    heartMesh.mesh.scale.set(k, k, k);
  };
  return {
    group,
    materials,
    textures,
    lights(n, go) {
      lampRed.forEach((l, i) => (l.material = !go && i < n ? red : off));
      lampGreen.forEach((l) => (l.material = go ? green : dead));
    },
    near(x, z) {
      heads.sort((a, b) => (a[0] - x) ** 2 + (a[2] - z) ** 2 - (b[0] - x) ** 2 - (b[2] - z) ** 2);
      carGlints.uLamps.value.forEach((l, i) => {
        const h = heads[i];
        if (h) l.set(h[0], h[1], h[2], Math.max(0, Math.min(1, 2 - (2 * Math.hypot(h[0] - x, h[2] - z)) / h[3])));
      });
      for (const w of swaps) {
        const on = (w.x - x) ** 2 + (w.z - z) ** 2 < w.r * w.r;
        w.near.visible = on;
        w.far.visible = !on;
      }
    },
    dispose() {
      carGlints.uBarsRun.value.w = 0;
      for (const l of carGlints.uLamps.value) l.w = 0;
      group.traverse((o) => {
        if (o instanceof Mesh || o instanceof Points) (o.geometry as BufferGeometry).dispose();
        if (o instanceof InstancedMesh) o.dispose();
      });
      for (const m of materials) m.dispose();
      for (const x of textures) x.dispose();
    },
  };
}

/** The picture's height in pixels, for the lamps' glow. */
export const glowTall = { value: 900 };


function paintSigns(b: Signs, t: Track): void {
  void t;
  const F = "'Bebas', 'Raj', sans-serif";
  const plain = (back: string, front: string, text: string, size: number, under?: string) => (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.fillStyle = back;
    g.fillRect(0, 0, w, h);
    g.fillStyle = front;
    g.font = `400 ${h * size}px ${F}`;
    g.fillText(text, w / 2, h * (under ? 0.42 : 0.54), w * 0.92);
    if (under) {
      g.font = `400 ${h * size * 0.36}px ${F}`;
      g.fillText(under, w / 2, h * 0.8, w * 0.9);
    }
  };
  b.paint('title', 1500, 224, (g, w, h) => {
    g.fillStyle = css(INK);
    g.fillRect(0, 0, w, h);
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(53,255,138,0.34)';
    g.lineWidth = 7;
    trace(g, 0, w, h * 0.66, h * 0.5);
    g.font = `400 ${h * 0.96}px ${F}`;
    const a = 'RACE FOR ';
    const wa = g.measureText(a).width;
    const wb = g.measureText('SLIPS').width;
    g.textAlign = 'left';
    const k = Math.min(1, (w * 0.86) / (wa + wb));
    g.translate(w / 2 - ((wa + wb) * k) / 2, h * 0.55);
    g.scale(k, 1);
    g.fillStyle = css(BONE);
    g.fillText(a, 0, 0);
    g.fillStyle = css(LIFE);
    g.fillText('SLIPS', wa, 0);
  });
  b.paint('m150', 150, 176, plain('#f3efe4', '#c0202d', '150', 0.62));
  b.paint('m100', 150, 176, plain('#f3efe4', '#c0202d', '100', 0.62));
  b.paint('m50', 150, 176, plain('#c0202d', '#f3efe4', '50', 0.72));
  b.paint('breathwide', 1500, 170, plain('#1a0508', '#ff4a58', 'L A S T   B R E A T H', 0.86));
  b.paint('pulsewide', 1500, 170, plain('#04120a', '#35ff8a', 'W I N N E R   T A K E S   A L L', 0.86));
  for (const [id, dir] of [['arrowR', 1], ['arrowL', -1]] as const) {
    b.paint(id, 180, 116, (g, w, h) => {
      g.fillStyle = css(BLOOD);
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      for (let i = 0; i < 2; i++) {
        const at = (u: number) => (dir > 0 ? u : 1 - u) * w;
        const o = 0.1 + i * 0.38;
        g.beginPath();
        for (const [x, y] of [[0, 0.12], [0.18, 0.12], [0.4, 0.5], [0.18, 0.88], [0, 0.88], [0.22, 0.5]] as const) g.lineTo(at(o + x), y * h);
        g.fill();
      }
    });
  }
  const tall = (id: string, words: string, hex: number, n: string) =>
    b.paint(id, 170, 574, (g, w, h) => {
      g.fillStyle = css(INK);
      g.fillRect(0, 0, w, h);
      g.fillStyle = css(hex);
      g.font = `400 118px ${F}`;
      g.fillText(n, w / 2, 72);
      g.fillRect(24, 128, w - 48, 5);
      g.save();
      g.translate(w / 2, 352);
      g.rotate(-Math.PI / 2);
      g.fillStyle = css(BONE);
      g.font = `400 124px ${F}`;
      g.fillText(words, 0, 8, 414);
      g.restore();
    });
  tall('pulse', 'THE PULSE', LIFE, '1');
  tall('breath', 'LAST BREATH', BLOOD, '2');
  tall('artery', 'THE ARTERIES', BLOOD, '3');
  tall('heart', 'HEARTBREAK', BLOOD, '4');
  tall('ribs', 'THE RIBCAGE', BONE, '5');
  tall('bypass', 'THE BYPASS', ICE, '6');
  tall('ward', 'THE WARD', TEAL, '7');
  tall('flat', 'FLATLINE', LIFE, '8');
  b.paint('ad0', 640, 74, plain('#ff2b3d', '#ffffff', 'ADRENAL  ENERGY', 0.86));
  b.paint('ad1', 640, 74, plain('#0b0d12', '#f5c518', 'KRANK  MOTOR OIL', 0.86));
  b.paint('ad2', 640, 74, plain('#f3efe4', '#6a1fd0', 'HALCYON  AUDIO', 0.86));
  b.paint('ad3', 640, 74, plain('#1746ff', '#ffffff', 'VOLTAIC  BATTERIES', 0.86));
  const teams = [['IRON LUNG RACING', '#c0202d'], ['SECOND WIND', '#12a86b'], ['TEAM OVERTAKER', '#ff7a1a'], ['VOLTAIC WORKS', '#3e6bff'], ['GRIPWELL', '#f5c518']] as const;
  teams.forEach(([n, c], i) => b.paint(`pit${i}`, 660, 56, plain('#0b0d12', c, n, 0.9)));
  // PNKY, the esports team: black and white, nothing else.
  const team = (back: string, front: string, size: number, wide = false, under = false) => (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.fillStyle = back;
    g.fillRect(0, 0, w, h);
    pnky(g, wide ? w * 0.34 : w / 2, h / 2, h * size, front, under);
    if (!wide) return;
    g.fillStyle = front;
    g.fillRect(w * 0.59, h * 0.2, 2, h * 0.6);
    esports(g, w * 0.63, h / 2, h * 0.24, w * 0.3, front);
  };
  b.paint('pnkyK', 640, 74, team('#0a0a0b', '#f4f4f2', 0.62, true));
  b.paint('pnkyW', 640, 74, team('#f4f4f2', '#0a0a0b', 0.62, true));
  b.paint('pnkyPit', 660, 56, team('#f4f4f2', '#0a0a0b', 0.64, true));
  b.paint('pnkyS', 300, 80, team('#0a0a0b', '#f4f4f2', 0.6));
  b.paint('pnkyBigK', 1000, 360, team('#0a0a0b', '#f4f4f2', 0.46, false, true));
  b.paint('pnkyBigW', 1000, 360, team('#f4f4f2', '#0a0a0b', 0.46, false, true));
  b.paint('heartplate', 640, 70, plain('#1a0508', '#ff4a58', 'H E A R T B R E A K', 0.9));
}

/** What's on the big screens; the trace is cut out of it (see-through) so the light can run along it. */
function screenPicture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 576;
  const g = c.getContext('2d')!;
  g.fillStyle = '#030a07';
  g.fillRect(0, 0, 1024, 576);
  g.strokeStyle = 'rgba(53,255,138,0.10)';
  g.lineWidth = 2;
  for (let x = 0; x < 1024; x += 48) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 576);
    g.stroke();
  }
  for (let y = 0; y < 576; y += 48) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(1024, y);
    g.stroke();
  }
  g.fillStyle = css(BONE);
  g.font = "400 120px 'Bebas', 'Raj', sans-serif";
  g.textBaseline = 'top';
  g.fillText('RACE FOR', 44, 34);
  const w = g.measureText('RACE FOR ').width;
  g.fillStyle = css(LIFE);
  g.fillText('SLIPS', 44 + w, 34);
  g.fillStyle = css(BLOOD);
  g.font = "400 84px 'Bebas', 'Raj', sans-serif";
  g.fillText('172', 836, 474);
  g.font = "400 36px 'Bebas', 'Raj', sans-serif";
  g.fillText('BPM', 944, 510);
  // The team's name in the corner.
  pnky(g, 175, 516, 46, '#f4f4f2');
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = 13;
  g.lineJoin = 'round';
  for (let k = 0; k < 2; k++) trace(g, k * 512, (k + 1) * 512, 400, 190);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.premultiplyAlpha = false;
  return t;
}
