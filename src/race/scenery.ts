import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RACE } from './config';
import type { Track } from './track';

/** The barrier's shape, looking along the track: how far out from its face, and how high. */
const WALL: [number, number][] = [[0, -0.12], [0, 0.3], [0.09, 0.42], [0.13, 0.86], [0.3, 0.86], [0.42, 0.3], [0.42, -0.7]];
const CONCRETE = 0xb4b2aa;
const RED = 0xb8261f;
const WHITE = 0xe9e6dc;
const BLOCK = 3; // m of each colour
const CHUNK = 86; // m of barrier drawn at a time
const UP = new Vector3(0, 1, 0);

/**
 * Everything the race puts in the town: the barriers down both sides, the
 * chevrons on the bends, the start line with its gantry and lights, the grid
 * and the checkpoint posts. It's all one group, put in when a race starts
 * and thrown away when it ends.
 */
export class Scenery {
  readonly group = new Group();
  private readonly owned: { dispose(): void }[] = [];
  private readonly posts: InstancedMesh;
  private readonly signs: MeshBasicMaterial;
  private readonly glow: MeshBasicMaterial;
  private readonly lamps: Mesh[] = [];
  private readonly lampOff: MeshBasicMaterial;
  private readonly lampRed: MeshBasicMaterial;
  private readonly lampGreen: MeshBasicMaterial;
  private readonly gate: Mesh;
  private readonly gateGlow: MeshBasicMaterial;
  private lit = -1;

  constructor(private readonly track: Track) {
    this.group.name = 'race-to-live';
    const plain = this.keep(new MeshLambertMaterial({ vertexColors: true }));
    this.signs = this.keep(new MeshBasicMaterial({ vertexColors: true }));
    this.glow = this.keep(new MeshBasicMaterial({ toneMapped: false }));
    this.barriers(plain);
    this.chevrons();
    this.paint();
    this.lampOff = this.keep(new MeshBasicMaterial({ color: 0x1a1c1f }));
    this.lampRed = this.keep(new MeshBasicMaterial({ color: 0xff2a1c, toneMapped: false }));
    this.lampGreen = this.keep(new MeshBasicMaterial({ color: 0x35ff6a, toneMapped: false }));
    this.gantry(plain);
    this.posts = this.checkpoints();
    this.gateGlow = this.keep(new MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }));
    this.gate = new Mesh(this.keep(new BufferGeometry()), this.gateGlow);
    this.gate.frustumCulled = false;
    this.group.add(this.gate);
    this.next(0);
    // Nothing here moves once it's up.
    this.group.updateMatrixWorld(true);
  }

  private keep<T extends { dispose(): void }>(o: T): T {
    this.owned.push(o);
    return o;
  }

  /** Two smooth unbroken barriers right round the lap, blocks of red and white along the top. */
  private barriers(material: Material): void {
    const t = this.track;
    const chunks = Math.round(t.length / CHUNK);
    const per = Math.round(t.length / chunks / BLOCK) * 2;
    const steps = chunks * per;
    const c = new Color();
    const col = (hex: number, k: number) => c.setHex(hex).multiplyScalar(k);
    const p = new Vector3();
    /** Point `j` of the shape at step `i`, on the side given. */
    const at = (i: number, j: number, side: number) => {
      const s = (i / steps) * t.length;
      const w = WALL[j]!;
      const edge = side > 0 ? t.at(t.right, s) : t.at(t.left, s);
      t.point(s, side * (edge + w[0]), p);
      p.y = t.height(s, side * edge) + w[1];
      return p;
    };
    for (let k = 0; k < chunks; k++) {
      const pos: number[] = [];
      const colour: number[] = [];
      for (const side of [-1, 1]) {
        for (let i = k * per; i < (k + 1) * per; i++) {
          const red = Math.floor(i / 2) % 2 === 0;
          for (let j = 0; j < WALL.length - 1; j++) {
            const banded = j === 2 || j === 3;
            col(banded ? (red ? RED : WHITE) : CONCRETE, j === 0 ? 0.82 : j === 5 ? 0.75 : 1);
            const a = at(i, j, side).toArray();
            const b = at(i + 1, j, side).toArray();
            const d = at(i, j + 1, side).toArray();
            const e = at(i + 1, j + 1, side).toArray();
            const quad = side > 0 ? [a, d, b, b, d, e] : [a, b, d, b, e, d];
            for (const v of quad) {
              pos.push(...v);
              colour.push(c.r, c.g, c.b);
            }
          }
        }
      }
      const g = this.keep(new BufferGeometry());
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new Mesh(g, material);
      m.receiveShadow = true;
      this.group.add(m);
    }
  }

  /** Boards on top of the outside barrier through every bend, pointing the way round. */
  private chevrons(): void {
    const t = this.track;
    const spots: { s: number; side: number }[] = [];
    for (let s = 0; s < t.length; s += 7) {
      let b = 0;
      for (let k = -10; k <= 10; k += 5) b += t.at(t.bend, s + k) / 5;
      if (Math.abs(b) > 1 / 75) spots.push({ s, side: b > 0 ? -1 : 1 });
    }
    // Seen from the track: arrows to the right on the left-hand barrier (a right-hander), and the other way about.
    const board = (dir: number) => {
      const parts: BufferGeometry[] = [tinted(new BoxGeometry(1.9, 0.72, 0.05), 0x15171a)];
      for (const x of [-0.48, 0.08, 0.64]) {
        for (const v of [1, -1]) {
          const bar = new BoxGeometry(0.4, 0.15, 0.03).rotateZ(-v * dir * 0.86).translate(dir * (x - 0.09), v * 0.145, 0.028);
          parts.push(tinted(bar, 0xf2c230));
        }
      }
      parts.push(tinted(new BoxGeometry(0.07, 0.3, 0.05).translate(-0.6, -0.45, -0.02), 0x5a5e62), tinted(new BoxGeometry(0.07, 0.3, 0.05).translate(0.6, -0.45, -0.02), 0x5a5e62));
      return this.keep(mergeGeometries(parts)!);
    };
    const m = new Matrix4();
    const q = new Quaternion();
    const p = new Vector3();
    const one = new Vector3(1, 1, 1);
    for (const side of [-1, 1]) {
      const list = spots.filter((x) => x.side === side);
      if (!list.length) continue;
      const mesh = new InstancedMesh(board(-side), this.signs, list.length);
      list.forEach((x, i) => {
        const edge = side > 0 ? t.at(t.right, x.s) : t.at(t.left, x.s);
        t.point(x.s, side * (edge + 0.22), p);
        p.y = t.height(x.s, side * edge) + 1.38;
        // Facing back across the track, turned a little towards the cars coming.
        const h = t.heading(x.s);
        q.setFromAxisAngle(UP, -h - side * (Math.PI / 2 - 0.35));
        mesh.setMatrixAt(i, m.compose(p, q, one));
      });
      mesh.computeBoundingSphere();
      this.own(mesh);
    }
  }

  private own(mesh: InstancedMesh): void {
    this.owned.push(mesh);
    this.group.add(mesh);
  }

  /** What's painted on the road: the chequered line, the grid boxes and arrows. It follows the ground just above it. */
  private paint(): void {
    const t = this.track;
    const pos: number[] = [];
    const colour: number[] = [];
    const c = new Color();
    const p = new Vector3();
    /** A patch of paint from (s0, d0) to (s1, d1), `lean` m further on at its right-hand end, laid over the ground in small pieces. */
    const patch = (s0: number, s1: number, d0: number, d1: number, hex: number) => {
      c.setHex(hex);
      const ns = Math.max(1, Math.ceil((s1 - s0) / 1));
      const nd = Math.max(1, Math.ceil((d1 - d0) / 1));
      const at = (i: number, j: number) => {
        const s = s0 + ((s1 - s0) * i) / ns;
        const d = d0 + ((d1 - d0) * j) / nd;
        t.point(s, d, p);
        return [p.x, p.y + 0.045, p.z];
      };
      for (let i = 0; i < ns; i++) {
        for (let j = 0; j < nd; j++) {
          for (const v of [at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)]) {
            pos.push(...v);
            colour.push(c.r, c.g, c.b);
          }
        }
      }
    };
    const l = t.at(t.left, 0) - 0.3;
    const r = t.at(t.right, 0) - 0.3;
    const across = Math.round((l + r) / 0.6);
    for (let j = 0; j < across; j++) {
      for (let i = 0; i < 3; i++) {
        const d = -l + ((l + r) * j) / across;
        patch(i * 0.6, (i + 1) * 0.6, d, d + (l + r) / across, (i + j) % 2 ? 0x101214 : 0xeeeae0);
      }
    }
    for (let i = 0; i < 4; i++) {
      const g = gridSpot(i);
      const f = g.run + 2.7;
      patch(f, f + 0.14, g.d - 1.25, g.d + 1.25, 0xe9e6dc);
      patch(f - 1.3, f, g.d - 1.25, g.d - 1.11, 0xe9e6dc);
      patch(f - 1.3, f, g.d + 1.11, g.d + 1.25, 0xe9e6dc);
    }
    // Arrows down the middle, in case you're ever in doubt which way round it goes.
    for (let s = 60; s < t.length - 40; s += 120) {
      patch(s, s + 2.2, -0.13, 0.13, 0xf2c230);
      for (let k = 0; k < 5; k++) for (const side of [-1, 1]) {
        const w = 0.72 - k * 0.15;
        patch(s + 2.2 + k * 0.24, s + 2.2 + (k + 1) * 0.24, side > 0 ? 0 : -w, side > 0 ? w : 0, 0xf2c230);
      }
    }
    const g = this.keep(new BufferGeometry());
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
    g.computeVertexNormals();
    const material = this.keep(new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    const mesh = new Mesh(g, material);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** Over the start line: two legs on the barriers, a beam, the name, and the lights. */
  private gantry(plain: Material): void {
    const t = this.track;
    const l = t.at(t.left, 0) + 0.24;
    const r = t.at(t.right, 0) + 0.24;
    const wide = l + r;
    const mid = (r - l) / 2;
    const base = Math.min(t.height(0, -l), t.height(0, r));
    const g = new Group();
    t.point(0, mid, g.position);
    g.position.y = base;
    g.rotation.y = -t.heading(0);
    const steel = 0x2b3036;
    const parts: BufferGeometry[] = [];
    for (const x of [-wide / 2, wide / 2]) {
      for (const [ox, oz] of [[-0.13, -0.2], [0.13, -0.2], [-0.13, 0.2], [0.13, 0.2]] as const) parts.push(tinted(new CylinderGeometry(0.045, 0.045, 6.6, 6).translate(x + ox, 3.3, oz), steel));
      for (let y = 1; y < 6.4; y += 0.7) parts.push(tinted(new BoxGeometry(0.3, 0.05, 0.44).translate(x, y, 0), steel));
    }
    parts.push(tinted(new BoxGeometry(wide + 0.5, 0.12, 0.5).translate(0, 6.55, 0), steel), tinted(new BoxGeometry(wide + 0.5, 0.1, 0.42).translate(0, 5.3, 0), steel));
    parts.push(tinted(new BoxGeometry(2.9, 0.62, 0.16).translate(0, 4.92, 0.1), 0x14171a));
    const frame = new Mesh(this.keep(mergeGeometries(parts)!), plain);
    frame.castShadow = true;
    g.add(frame);
    const banner = this.keep(bannerTexture());
    const face = this.keep(new MeshBasicMaterial({ map: banner }));
    const plane = this.keep(new PlaneGeometry(wide + 0.1, 1.16));
    for (const back of [false, true]) {
      const m = new Mesh(plane, face);
      m.position.set(0, 5.93, back ? -0.24 : 0.24);
      if (back) m.rotation.y = Math.PI;
      g.add(m);
    }
    const bulb = this.keep(new CylinderGeometry(0.2, 0.2, 0.06, 18).rotateX(Math.PI / 2));
    for (let i = 0; i < 3; i++) {
      const m = new Mesh(bulb, this.lampOff);
      m.position.set((i - 1) * 0.86, 4.92, 0.2);
      g.add(m);
      this.lamps.push(m);
    }
    this.group.add(g);
  }

  /** A slim lit post on the barrier either side of every checkpoint. */
  private checkpoints(): InstancedMesh {
    const t = this.track;
    const geo = this.keep(new BoxGeometry(0.16, 1.5, 0.16));
    const mesh = new InstancedMesh(geo, this.glow, RACE.checkpoints * 2);
    const m = new Matrix4();
    const p = new Vector3();
    for (let i = 0; i < RACE.checkpoints; i++) {
      const s = (i / RACE.checkpoints) * t.length;
      for (const side of [-1, 1]) {
        const edge = side > 0 ? t.at(t.right, s) : t.at(t.left, s);
        t.point(s, side * (edge + 0.22), p);
        p.y = t.height(s, side * edge) + 1.6;
        mesh.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), m.makeRotationY(-t.heading(s)).setPosition(p));
      }
    }
    mesh.computeBoundingSphere();
    this.own(mesh);
    return mesh;
  }

  /** Light the posts of checkpoint `k` (counted round the lap) as the one to make for, with a line across the road. */
  next(k: number): void {
    const n = RACE.checkpoints;
    const i = ((k % n) + n) % n;
    if (i === this.lit) return;
    this.lit = i;
    const on = new Color(0x3ddc84);
    const off = new Color(0x24322b);
    for (let j = 0; j < n * 2; j++) this.posts.setColorAt(j, j >> 1 === i ? on : off);
    this.posts.instanceColor!.needsUpdate = true;
    const t = this.track;
    const s = (i / n) * t.length;
    const l = t.at(t.left, s);
    const r = t.at(t.right, s);
    const p = new Vector3();
    const steps = 12;
    const pos = new Float32Array(steps * 18);
    let o = 0;
    for (let j = 0; j < steps; j++) {
      const at = (e: number, a: number) => {
        const d = -l + ((l + r) * (j + e)) / steps;
        t.point(s + a, d, p);
        return [p.x, p.y + 0.06, p.z];
      };
      for (const v of [at(0, 0), at(1, 0), at(0, 0.35), at(0, 0.35), at(1, 0), at(1, 0.35)]) for (const x of v) pos[o++] = x;
    }
    this.gate.geometry.setAttribute('position', new BufferAttribute(pos, 3));
  }

  /** The start lights: how many reds are lit, or all green. */
  lights(reds: number, green: boolean): void {
    this.lamps.forEach((m, i) => (m.material = green ? this.lampGreen : i < reds ? this.lampRed : this.lampOff));
  }

  setNight(on: boolean): void {
    this.signs.color.setScalar(on ? 0.62 : 1);
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
  }
}

/** Grid place `i` (0 the front): how far round from the line, and how far off the middle. */
export function gridSpot(i: number): { run: number; d: number } {
  const g = RACE.grid;
  return { run: -g.first - i * (g.row / 2) - (i % 2 ? g.row / 4 : 0), d: i % 2 ? g.side : -g.side };
}

function tinted(g: BufferGeometry, hex: number): BufferGeometry {
  const plain = g.index ? g.toNonIndexed() : g;
  plain.deleteAttribute('uv');
  const c = new Color(hex);
  const n = plain.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  plain.setAttribute('color', new BufferAttribute(a, 3));
  return plain;
}

function bannerTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1536;
  c.height = 144;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d1012';
  g.fillRect(0, 0, c.width, c.height);
  for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) {
    g.fillStyle = (x + y) % 2 ? '#e9e6dc' : '#0d1012';
    g.fillRect(x * 36, y * 36, 36, 36);
    g.fillRect(c.width - 216 + x * 36, y * 36, 36, 36);
  }
  g.fillStyle = '#3ddc84';
  g.fillRect(232, 126, c.width - 464, 8);
  g.fillStyle = '#f4f2ea';
  g.font = "400 118px 'Bebas', 'Raj', sans-serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.letterSpacing = '14px';
  g.fillText('RACE TO LIVE', c.width / 2 + 7, 68);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
