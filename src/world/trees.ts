import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  LOD,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
} from 'three';

import type { StaticBuilder } from './builder';
import type { CollisionWorld } from '../physics/collision';
import { mulberry32 } from './builder';
import { distanceToRoad } from './roads';
import { FLAT_ZONES, FOREST, GATES, PLANTED, PLOTS, POLICE_STATION, POWER_LINE, TUNNEL, type Spot, SAFE_HOUSES } from './layout';
import { BARK_AT, BOUGH, INSET, leafMaterials, SPRAY, THICK } from './leaves';
import { onYard } from './countryside';
import { grassAt } from './meadow';
import { CUT_TOP, FIELDS, PADS, surfaceHeight, spokeAngle, tunnelFrame } from './terrain';
import { SHADOW_LAYER } from './sky';

const FOREST_TREES = 520;
const SCATTERED_TREES = 180;
/** No trees within this distance of the straight line between consecutive gates (m). */
const RACE_CORRIDOR = 7;
const MIN_SPACING = 4.2;

interface Tree {
  x: number;
  z: number;
  y: number;
  scale: number;
  pine: boolean;
}

/**
 * Trees as instanced meshes: one draw call each for trunks, pine canopies and
 * broadleaf canopies. Trunks and canopies all get colliders (cylinder + cone or ball).
 */
/** Size (m) of the squares the tree shadows are split into. */
const SHADOW_CELL = 84;
/** Beyond this distance (m) a square of trees switches to the simple models. */
const FAR_TREES = 72;

type Kind = 'pine' | 'tallPine' | 'oak' | 'round' | 'birch';

const BARK = new Color(0x57432f);
const BARK_DARK = new Color(0x2a2018);
const UP = new Vector3(0, 1, 0);
/** The leaf picture is darker than plain paint by about this much; made up for in the colours. */
const PICTURE = 1.75;

/** One rounded mass of leaves. */
interface Clump {
  x: number;
  y: number;
  z: number;
  r: number;
  /** Height against width. */
  tall: number;
}

/** What a sort of leaf looks like: lit from above, and in under the canopy. */
interface Leaves {
  top: Color;
  low: Color;
  /** Length of a spray (m), and its width against that. */
  long: number;
  wide: number;
  /** How far the tips hang (0 out, 1 straight down). */
  hang: number;
}

/**
 * Grows a plant. Near you its leaves are cards of the leaf picture
 * (leaves.ts), a single layer over solid hearts, so there's little to see
 * through and little drawn twice; from far off (`low`) they're a few plain
 * triangles. Either way they're lit by which way their part of the canopy
 * faces and not by each one's own tilt, so the whole reads as something soft.
 */
class Plant {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];
  /** The cards: drawn after the solid parts, so hidden ones are never painted. */
  private readonly cards: number[] = [];
  private readonly c = new Color();
  constructor(readonly rand: () => number, readonly low: boolean) {}

  private put(p: Vector3, n: Vector3, c: Color, shade: number, part: readonly [number, number] = THICK, u = 0.5, v = 0.5): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    if (!this.low) shade *= PICTURE;
    this.col.push(c.r * shade, c.g * shade, c.b * shade);
    this.uv.push(part[0] + INSET + u * (0.5 - INSET * 2), part[1] + INSET + v * (0.5 - INSET * 2));
    return this.pos.length / 3 - 1;
  }

  /** A trunk or bough through some points, `r` thick at each. */
  limb(points: [number, number, number, number][], sides: number, top: Color, low: Color, patchy = 0.1): void {
    const n = new Vector3();
    const p = new Vector3();
    let last = -1;
    points.forEach(([x, y, z, r], k) => {
      const first = this.pos.length / 3;
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        n.set(Math.cos(a), 0.12, Math.sin(a)).normalize();
        p.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
        this.put(p, n, this.c.copy(low).lerp(top, k / (points.length - 1)), 1 + (this.rand() - 0.5) * 2 * patchy, BARK_AT, i / sides, k / (points.length - 1));
      }
      if (last >= 0)
        for (let i = 0; i < sides; i++) this.idx.push(last + i, first + i, first + i + 1, last + i, first + i + 1, last + i + 1);
      last = first;
    });
  }

  /** The same corner over again, showing another bit of the picture. */
  private again(id: number, part: readonly [number, number], u: number, v: number): number {
    for (const l of [this.pos, this.nor, this.col]) l.push(l[id * 3]!, l[id * 3 + 1]!, l[id * 3 + 2]!);
    this.uv.push(part[0] + INSET + u * (0.5 - INSET * 2), part[1] + INSET + v * (0.5 - INSET * 2));
    return this.pos.length / 3 - 1;
  }

  /** Leaves as clumps: a soft dark heart to each with `sprays` in all standing off them. Only what can be seen from outside is made. (`detail` −1: no hearts.) */
  canopy(clumps: Clump[], sprays: number, detail: number, look: Leaves): void {
    const { rand } = this;
    const mid = clumps.reduce((v, c) => v.add(new Vector3(c.x, c.y, c.z)), new Vector3()).divideScalar(clumps.length);
    const y0 = Math.min(...clumps.map((c) => c.y - c.r * c.tall));
    const y1 = Math.max(...clumps.map((c) => c.y + c.r * c.tall));
    const inside = (p: Vector3, own: Clump, k: number) => clumps.some((c) => c !== own && ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 + ((p.y - c.y) / c.tall) ** 2) < (c.r * k) ** 2);
    const d = new Vector3();
    const n = new Vector3();
    const p = new Vector3();
    /** Which way this bit of the canopy faces: partly its clump, partly the whole tree. */
    const facing = (from: Vector3, dir: Vector3) => n.copy(from).sub(mid).normalize().multiplyScalar(0.55).addScaledVector(dir, 0.75).normalize();
    /** Darker low down and underneath. */
    const light = (y: number, up: number) => {
      const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
      this.c.copy(look.low).lerp(look.top, Math.min(1, t * 0.62 + (up * 0.5 + 0.5) * 0.45));
    };
    for (const cl of detail < 0 ? [] : clumps) {
      const ball = new IcosahedronGeometry(1, detail).getAttribute('position');
      const seen = new Map<string, { at: Vector3; id: number }>();
      const corner = (i: number) => {
        d.fromBufferAttribute(ball, i);
        const key = `${d.x.toFixed(3)},${d.y.toFixed(3)},${d.z.toFixed(3)}`;
        let v = seen.get(key);
        if (!v) {
          const r = cl.r * (this.low ? 0.72 + rand() * 0.42 : 0.76 + rand() * 0.36);
          p.set(cl.x + d.x * r, cl.y + d.y * r * cl.tall, cl.z + d.z * r);
          light(p.y, d.y);
          v = { at: p.clone(), id: this.put(p, facing(p, d), this.c, this.low ? 0.6 + rand() * 0.5 : 0.92 + rand() * 0.24) };
          seen.set(key, v);
        }
        return v;
      };
      for (let i = 0; i < ball.count; i += 3) {
        const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
        if ([a, b, c].every((v) => inside(v.at, cl, 0.92))) continue;
        if (this.low) {
          this.idx.push(a.id, b.id, c.id);
          continue;
        }
        const [u, w, t] = [0.32 + rand() * 0.36, 0.32 + rand() * 0.36, rand() * Math.PI * 2];
        this.idx.push(...[a, b, c].map((v, k) => this.again(v.id, THICK, u + Math.cos(t + k * 2.094) * 0.31, w + Math.sin(t + k * 2.094) * 0.31)));
      }
    }
    // The sprays, shared out by how big each clump is.
    const total = clumps.reduce((a, c) => a + c.r * c.r, 0);
    const side = new Vector3();
    const tip = new Vector3();
    const at = new Vector3();
    const face = new Vector3();
    const e = new Vector3();
    for (const cl of clumps) {
      const want = Math.round((sprays * cl.r * cl.r) / total);
      for (let made = 0, go = 0; made < want && go < want * 12; go++) {
        // Evenly round the clump, fewer straight underneath.
        const u = 1 - rand() * 1.75;
        const a = rand() * Math.PI * 2;
        const w = Math.sqrt(Math.max(0, 1 - u * u));
        d.set(Math.cos(a) * w, u, Math.sin(a) * w);
        const off = this.low ? 0.93 : 0.98;
        at.set(cl.x + d.x * cl.r * off, cl.y + d.y * cl.r * cl.tall * off, cl.z + d.z * cl.r * off);
        if (inside(at, cl, 0.97)) continue;
        made++;
        const long = look.long * (0.7 + rand() * 0.65);
        if (!this.low) {
          // A card standing off the clump, any way round: what breaks up its edge against the sky.
          side.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(d).normalize();
          tip.crossVectors(d, side).normalize().multiplyScalar(0.35 + rand() * 0.75).addScaledVector(d, 0.8);
          tip.y -= look.hang * 0.5;
          tip.normalize();
          const half = long * 0.5;
          light(at.y, d.y);
          const shade = 0.84 + rand() * 0.32;
          const flip = rand() < 0.5;
          const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
            p.copy(at).addScaledVector(side, a! * half).addScaledVector(tip, b! * half);
            return this.put(p, facing(p, d), this.c, shade * (b! > 0 ? 1.1 : 0.88), SPRAY, (flip ? -a! : a!) * 0.5 + 0.5, b! * 0.5 + 0.5);
          });
          this.cards.push(...[0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2].map((k) => ids[k]!)); // (both sides)
          continue;
        }
        side.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(d).normalize();
        tip.crossVectors(d, side).multiplyScalar(rand() < 0.5 ? -1 : 1);
        if (tip.y > 0 && rand() < look.hang + 0.35) tip.negate();
        tip.multiplyScalar(0.75).addScaledVector(d, 0.5 + rand() * 0.35);
        tip.y -= look.hang * 0.6;
        tip.normalize().multiplyScalar(long).add(at);
        const half = long * look.wide * 0.5;
        const l = p.copy(at).addScaledVector(side, half).clone();
        const r = p.copy(at).addScaledVector(side, -half).clone();
        l.addScaledVector(d, -0.05 * long);
        r.addScaledVector(d, -0.05 * long);
        face.subVectors(r, l).cross(e.subVectors(tip, l));
        light(at.y, d.y);
        const shade = 0.86 + rand() * 0.36;
        facing(at, d);
        const [i, j, k] = [this.put(l, n, this.c, shade * 0.84), this.put(r, n, this.c, shade * 0.84), this.put(tip, n, this.c, shade * 1.14)];
        if (face.dot(d) > 0) this.idx.push(i, j, k);
        else this.idx.push(j, i, k);
      }
    }
  }

  /** A fir from far off: whorls up the trunk, each a ring of drooping points with notches between them. */
  whorls(H: number, R: number, y0: number, tiers: number, points: number, top: Color, low: Color): void {
    const { rand } = this;
    const n = new Vector3();
    const p = new Vector3();
    for (let i = 0; i < tiers; i++) {
      const f = i / tiers;
      const reach = R * (1 - f) ** 0.82 * (0.93 + rand() * 0.14);
      const y = y0 + (H - y0) * f ** 0.94;
      const rise = Math.max(((H - y0) / tiers) * 1.75, reach * 0.72);
      const crown = this.put(p.set(0, Math.min(H, y + rise), 0), UP, this.c.copy(low).lerp(top, 0.35 + f * 0.3), 0.72);
      const ring: number[] = [];
      for (let k = 0; k < points * 2; k++) {
        const a = i * 2.4 + ((k + (rand() - 0.5) * 0.35) / (points * 2)) * Math.PI * 2;
        const out = k % 2 === 0;
        const r = reach * (out ? 0.92 + rand() * 0.22 : 0.62);
        p.set(Math.cos(a) * r, y + (out ? -reach * 0.15 : reach * 0.1), Math.sin(a) * r);
        n.set(Math.cos(a), out ? 0.75 : 0.5, Math.sin(a)).normalize();
        this.c.copy(low).lerp(top, out ? 0.7 + f * 0.3 : 0.2 + f * 0.25);
        ring.push(this.put(p, n, this.c, out ? 0.92 + rand() * 0.3 : 0.78));
      }
      for (let k = 0; k < ring.length; k++) this.idx.push(crown, ring[(k + 1) % ring.length]!, ring[k]!);
    }
  }

  /**
   * A fir near you: skirts of hanging boughs up the trunk, each solid but for
   * its ragged hem, so there's next to nothing to see through; and dark
   * floors in the lower ones, for looking up from beneath.
   */
  skirts(H: number, R: number, y0: number, tiers: number, sides: number, top: Color, low: Color): void {
    const { rand } = this;
    const n = new Vector3();
    const p = new Vector3();
    const step = (H - y0) / tiers;
    for (let i = 0; i < tiers; i++) {
      const f = i / tiers;
      const reach = R * (1 - f) ** 0.86 * (i ? 0.94 + rand() * 0.12 : 0.9) + 0.12;
      const y = y0 + step * i;
      const rise = step * (i === tiers - 1 ? 1.15 : 1.55);
      const inner = i === tiers - 1 ? 0.01 : reach * 0.24;
      const spin = i * 1.9 + rand();
      const turn = Math.floor(rand() * 4) / 4;
      const wave = Array.from({ length: sides }, () => [0.88 + rand() * 0.28, rand() - 0.5] as const);
      // Down from the trunk, bellying out, and over the hem.
      const rows = [[inner, y + rise, 0, 0.25], [reach * 0.7, y + rise * 0.36, 0.55, 0.72], [reach, y - step * 0.12, 1, 1]] as const;
      const ids = rows.map(([r, h, v, tone], j) =>
        Array.from({ length: sides + 1 }, (_, k) => {
          const a = spin + (k / sides) * Math.PI * 2;
          const [far, drop] = wave[k % sides]!;
          const out = j ? r * far : r;
          p.set(Math.cos(a) * out, h + (j ? drop * step * 0.34 : 0), Math.sin(a) * out);
          n.set(Math.cos(a), 0.62, Math.sin(a)).normalize();
          this.c.copy(low).lerp(top, tone * (0.7 + f * 0.3));
          // (The picture runs on into itself, so any way round will do.)
          return this.put(p, n, this.c, 0.9 + (far - 1) * 1.1, BOUGH, (k % 2) * (1 - turn) + turn * 0.5, v);
        }),
      );
      for (const [j, list] of [[0, this.idx], [1, this.cards]] as const)
        for (let k = 0; k < sides; k++) {
          const [a, b, c, d] = [ids[j]![k]!, ids[j]![k + 1]!, ids[j + 1]![k + 1]!, ids[j + 1]![k]!];
          list.push(a, b, c, a, c, d);
          // The hem's inside, on the skirts you walk beneath.
          if (j && i < 2) list.push(a, c, b, a, d, c);
        }
      if (i > 2) continue;
      const down = new Vector3(0, -1, 0);
      const mid = this.put(p.set(0, y + rise * 0.5, 0), down, low, 2.2);
      const rim = Array.from({ length: sides }, (_, k) => {
        const id = ids[1]![k]!;
        return this.put(p.fromArray(this.pos, id * 3), down, low, 3.2, THICK, k % 2, 0);
      });
      for (let k = 0; k < sides; k++) this.idx.push(mid, rim[k]!, rim[(k + 1) % sides]!);
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex([...this.idx, ...this.cards]);
    g.userData.solid = this.idx.length;
    return g;
  }
}

/** One tree model, about 1 m "scale", origin at the trunk's foot. `low`: for far off, and for shadows. */
function treeModel(kind: Kind, seed: number, low = false): BufferGeometry {
  const rand = mulberry32(seed);
  const t = new Plant(rand, low);
  if (kind === 'pine' || kind === 'tallPine') {
    const tall = kind === 'tallPine';
    const H = tall ? 12.4 : 10;
    t.limb([[0, -0.2, 0, tall ? 0.3 : 0.32], [0, H * 0.7, 0, 0.09]], low ? 3 : 6, BARK, BARK_DARK);
    const top = new Color().setHSL(tall ? 0.285 : 0.265, 0.5, tall ? 0.135 : 0.155);
    const dark = new Color().setHSL(0.33, 0.42, 0.065);
    const [R, y0] = [tall ? 2.15 : 2.65, H * (tall ? 0.2 : 0.15)];
    if (low) t.whorls(H, R, y0, 4, 5, top, dark);
    else t.skirts(H, R * 1.06, y0, tall ? 8 : 7, 7, top, dark);
    return t.build();
  }
  const clumps: Clump[] = [];
  if (kind === 'birch') {
    const H = 9;
    const bend = (rand() - 0.5) * 0.7;
    t.limb([[0, -0.2, 0, 0.19], [bend * 0.4, H * 0.4, 0, 0.14], [bend, H * 0.86, bend * 0.4, 0.05]], low ? 3 : 6, new Color(0xe6e2d6), new Color(0x8f897c), 0.22);
    const n = low ? 2 : 5;
    for (let i = 0; i < n; i++) {
      const f = i / Math.max(1, n - 1);
      const a = i * 2.4 + rand();
      const off = (1 - f) * 0.8 + 0.1;
      clumps.push({ x: bend * 0.8 + Math.cos(a) * off, y: H * (low ? 0.55 + f * 0.24 : 0.46 + f * 0.44), z: Math.sin(a) * off, r: (low ? 1.55 : 1.22) - f * 0.5 + rand() * 0.25, tall: 1.35 });
    }
    t.canopy(clumps, low ? 20 : 32, low ? 0 : 1, { top: new Color().setHSL(0.21, 0.55, 0.3), low: new Color().setHSL(0.25, 0.45, 0.1), long: low ? 1.1 : 1.3, wide: 0.62, hang: 0.75 });
    return t.build();
  }
  const round = kind === 'round';
  const H = round ? 4 : 4.6;
  const C = round ? 2.4 : 3;
  const bend = (rand() - 0.5) * 0.5;
  t.limb([[0, -0.2, 0, round ? 0.34 : 0.46], [bend * 0.3, 0.7, 0, round ? 0.24 : 0.31], [bend, H + 0.6, bend * 0.5, 0.17]], low ? 3 : 7, BARK, BARK_DARK);
  const n = low ? 2 : round ? 5 : 6;
  clumps.push({ x: bend, y: H + C * (low ? 0.72 : 0.9), z: 0, r: C * (low ? 0.98 : 0.8), tall: 0.86 });
  for (let i = 1; i < n; i++) {
    const a = ((i - 1) / (n - 1)) * Math.PI * 2 + rand() * 0.7;
    const d = C * (0.5 + rand() * 0.28);
    clumps.push({ x: bend + Math.cos(a) * d, y: H + C * (0.28 + rand() * 0.5), z: Math.sin(a) * d, r: C * (low ? 0.85 : 0.44 + rand() * 0.24), tall: 0.8 + rand() * 0.16 });
  }
  // Boughs reaching up into the leaves.
  if (!low) for (const c of clumps.slice(1, 3)) t.limb([[bend * 0.7, H * 0.68, 0, 0.13], [c.x * 0.8, c.y - c.r * 0.35, c.z * 0.8, 0.05]], 4, BARK, BARK_DARK);
  const top = round ? new Color().setHSL(0.24, 0.55, 0.24) : new Color().setHSL(0.255, 0.52, 0.195);
  t.canopy(clumps, low ? 20 : round ? 30 : 42, low ? 0 : 1, { top, low: new Color().setHSL(0.29, 0.45, 0.065), long: (low ? 1.5 : 1.85) * (round ? 0.85 : 1), wide: 0.74, hang: 0.3 });
  return t.build();
}

/** Trees in pavements, which stand where the buildings put them; buildTrees draws them with the rest. */
const street: { at: Matrix4; kind: Kind }[] = [];
/** A street tree in its grille, `k` picking which: the same sort as grow in the fields, pruned to fit a pavement. */
export function streetTree(b: StaticBuilder, x: number, y: number, z: number, k: number): void {
  const birch = k % 3 === 2;
  const s = 0.62 + ((k * 7) % 5) * 0.03;
  street.push({ kind: birch ? 'birch' : 'round', at: b.matrix.clone().multiply(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, k * 1.7), new Vector3(s, s * (birch ? 1 : 1.12), s))) });
  b.box(x, y + 0.02, z, 1.4, 0.05, 1.4, 0x3a3a38, { collide: false });
  b.collider(x, y + 1.5, z, 0.32, 3, 0.32);
}

/** The tree kinds and how often each appears (pine-heavy in the forest). */
const KINDS: { kind: Kind; pine: boolean; weight: number }[] = [
  { kind: 'pine', pine: true, weight: 0.36 },
  { kind: 'tallPine', pine: true, weight: 0.24 },
  { kind: 'oak', pine: false, weight: 0.2 },
  { kind: 'round', pine: false, weight: 0.12 },
  { kind: 'birch', pine: false, weight: 0.08 },
];
const VARIANTS = 2;

/** A low bush about a metre high: gorse (in flower), bramble or hawthorn. Nothing to bump into, so it never blocks a way through or a shot. */
function bushModel(kind: number, seed: number, simple = false): BufferGeometry {
  const rand = mulberry32(seed);
  const t = new Plant(rand, simple);
  const clumps: Clump[] = [];
  const n = simple ? 2 : 4;
  const squat = kind === 1 ? 0.72 : 0.95;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand();
    const d = i ? 0.35 + rand() * 0.45 : 0;
    const r = (i ? 0.34 + rand() * 0.22 : 0.58) * (simple ? 1.1 : 1);
    clumps.push({ x: Math.cos(a) * d, y: r * 0.6, z: Math.sin(a) * d, r, tall: squat });
  }
  const look = { top: new Color([0x5a6e2c, 0x3f5a28, 0x5f7238][kind]!), low: new Color([0x1c2812, 0x162310, 0x212c14][kind]!), long: simple ? 0.3 : 0.85, wide: kind === 0 ? 0.4 : 0.7, hang: 0.1 };
  t.canopy(clumps, simple ? 16 : 22, simple ? 0 : 1, look);
  // Gorse: in flower.
  if (kind === 0 && !simple) t.canopy([{ x: 0, y: 0.5, z: 0, r: 0.74, tall: 0.85 }], 9, -1, { top: new Color(0xe8c02c), low: new Color(0xa8841c), long: 0.5, wide: 0.9, hang: 0 });
  return t.build();
}

/** Scrub in the big empty fields: clumps of bushes where the grass is long, well clear of roads, buildings and the drone race. */
function placeBushes(): { x: number; z: number; s: number; kind: number }[] {
  const rand = mulberry32(5150);
  const out: { x: number; z: number; s: number; kind: number }[] = [];
  const free = (x: number, z: number) => {
    if (!isClear(x, z) || distanceToRoad(x, z) < 7 || Math.hypot(x - FOREST.x, z - FOREST.z) < FOREST.radius * 0.8) return false;
    for (const p of PADS) {
      const lx = (x - p.x) * p.ax + (z - p.z) * p.az;
      const lz = (x - p.x) * p.bx + (z - p.z) * p.bz;
      if (lx > p.x0 - 5 && lx < p.x1 + 5 && lz > p.z0 - 8 && lz < p.z1 + 5) return false;
    }
    return true;
  };
  for (let i = 0; i < 900 && out.length < 230; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 330;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const g = grassAt(x, z);
    if (g.long < 0.72 || g.soil > 0.2) continue;
    const kind = Math.floor(rand() * 3);
    const n = 2 + Math.floor(rand() * 6);
    for (let k = 0; k < n; k++) {
      const b = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * (1.2 + n * 0.75);
      const bx = x + Math.cos(b) * d;
      const bz = z + Math.sin(b) * d;
      if (free(bx, bz) && grassAt(bx, bz).soil < 0.2) out.push({ x: bx, z: bz, s: 0.75 + rand() * 0.65, kind: rand() < 0.8 ? kind : (kind + 1) % 3 });
    }
  }
  return out;
}

export function buildTrees(collision: CollisionWorld): Group {
  const trees = placeTrees();
  const rand = mulberry32(99);
  const q = new Quaternion();

  // Sort each tree into a model (kind × variant).
  const buckets = new Map<string, Tree[]>();
  for (const t of trees) {
    const pool = KINDS.filter((k) => k.pine === t.pine);
    const total = pool.reduce((a, k) => a + k.weight, 0);
    let r = rand() * total;
    let pick = pool[0]!;
    for (const k of pool) if ((r -= k.weight) <= 0) { pick = k; break; }
    const key = `${pick.kind}:${Math.floor(rand() * VARIANTS)}`;
    const list = buckets.get(key);
    if (list) list.push(t);
    else buckets.set(key, [t]);
  }

  const group = new Group();
  const cells = new Map<string, { near: Standing[]; far: Standing[] }>();
  const stand = (geo: BufferGeometry, far: BufferGeometry, m: Matrix4, shade: number) => {
    const k = `${Math.floor(m.elements[12]! / SHADOW_CELL)},${Math.floor(m.elements[14]! / SHADOW_CELL)}`;
    let cell = cells.get(k);
    if (!cell) cells.set(k, (cell = { near: [], far: [] }));
    cell.near.push({ geo, m, shade });
    cell.far.push({ geo: far, m, shade });
  };
  const paved = new Map<Kind, [BufferGeometry, BufferGeometry]>();
  for (const { kind, at } of street) {
    let model = paved.get(kind);
    if (!model) paved.set(kind, (model = [treeModel(kind, 713), treeModel(kind, 713, true)]));
    stand(...model, at, 0.9 + rand() * 0.2);
  }
  street.length = 0;
  let seed = 7;
  for (const [key, list] of buckets) {
    const kind = key.split(':')[0] as Kind;
    const sd = seed++ * 977;
    const geo = treeModel(kind, sd);
    const far = treeModel(kind, sd, true);
    const mats: Matrix4[] = [];
    const shades: number[] = [];
    list.forEach((t) => {
      const s = t.scale;
      q.setFromAxisAngle(UP, rand() * Math.PI * 2);
      mats.push(new Matrix4().compose(new Vector3(t.x, t.y - 0.15, t.z), q, new Vector3(s, s * (0.9 + rand() * 0.2), s)));
      shades.push(0.85 + rand() * 0.3);
      // Colliders: trunk, plus the canopy (cone for pines, ball for the rest).
      collision.addCylinder(new Vector3(t.x, t.y, t.z), 3 * s, 0.25 * s);
      if (kind === 'pine' || kind === 'tallPine') {
        const H = kind === 'tallPine' ? 12 : 9.5;
        collision.addCone(new Vector3(t.x, t.y + H * 0.2 * s, t.z), H * 0.8 * s, (kind === 'tallPine' ? 2.1 : 2.6) * 0.85 * s);
      } else {
        const top = kind === 'birch' ? 7 : kind === 'round' ? 6.2 : 7.2;
        collision.addBall(new Vector3(t.x, t.y + top * s, t.z), (kind === 'birch' ? 1.6 : kind === 'round' ? 2.4 : 3) * 0.85 * s);
      }
    });
    // Split into squares: off-screen squares are skipped, and far ones swap to
    // the simple models.
    list.forEach((_, i) => stand(geo, far, mats[i]!, shades[i]!));
  }
  const bushes = [0, 1, 2].flatMap((kind) => [bushModel(kind, 31 + kind), bushModel(kind, 67 + kind)]);
  const simple = [0, 1, 2].flatMap((kind) => [bushModel(kind, 31 + kind, true), bushModel(kind, 67 + kind, true)]);
  placeBushes().forEach((b, i) => {
    const k = `${Math.floor(b.x / SHADOW_CELL)},${Math.floor(b.z / SHADOW_CELL)}`;
    if (!cells.has(k)) return; // only where trees are drawn already, so it adds next to nothing to draw
    q.setFromAxisAngle(UP, rand() * Math.PI * 2);
    const n = b.kind * 2 + (i % 2);
    stand(bushes[n]!, simple[n]!, new Matrix4().compose(new Vector3(b.x, surfaceHeight(b.x, b.z) - 0.08, b.z), q, new Vector3(b.s, b.s * (0.85 + rand() * 0.3), b.s)), 0.85 + rand() * 0.3);
  });
  // Drawn before the ground, and the solid parts first: what's behind them is then never painted, which saves more than the leaves cost.
  const { far: material, thick, leaves } = leafMaterials();
  for (const { near, far } of cells.values()) {
    const centre = near.reduce((v, t) => v.add(new Vector3().setFromMatrixPosition(t.m)), new Vector3()).divideScalar(near.length);
    // Everything in the square is joined: two draws near, one far.
    const [joined] = join(far, centre, false);
    const [solid, cards] = join(near, centre, true);
    const lod = new LOD();
    lod.position.copy(centre);
    const close = new Mesh(solid, thick);
    const sprays = new Mesh(cards, leaves);
    sprays.renderOrder = 0.5; // (the ground is later still: LATE)
    close.add(sprays);
    lod.addLevel(close, 0);
    lod.addLevel(new Mesh(joined, material), FAR_TREES);
    group.add(lod);
    const caster = new Mesh(joined, material);
    caster.position.copy(centre);
    caster.castShadow = true;
    caster.layers.set(SHADOW_LAYER);
    group.add(caster);
  }
  // None of them move: placed once, then skipped when everything's position is worked out each frame.
  group.updateMatrixWorld(true);
  group.updateMatrixWorld = () => {};
  return group;
}

/** One plant where it stands. */
interface Standing {
  geo: BufferGeometry;
  m: Matrix4;
  shade: number;
}

/** Plants placed and shaded into one geometry, packed small. `uv`: with their place in the leaf picture. */
function join(list: Standing[], centre: Vector3, uv: boolean): [BufferGeometry, BufferGeometry] {
  let n = 0;
  let t = 0;
  let solid = 0;
  for (const { geo } of list) {
    n += geo.getAttribute('position').count;
    t += geo.index!.count;
    solid += geo.userData.solid as number;
  }
  const pos = new Float32Array(n * 3);
  const nor = new Int8Array(n * 4);
  const col = new Uint16Array(n * 4);
  const tex = new Uint16Array(uv ? n * 2 : 0);
  const idx = new Uint32Array(t);
  let v0 = 0;
  let i0 = 0;
  let i1 = solid;
  for (const { geo, m, shade } of list) {
    const p = geo.getAttribute('position').array;
    const o = geo.getAttribute('normal').array;
    const c = geo.getAttribute('color').array;
    const w = geo.getAttribute('uv').array;
    const from = geo.index!.array;
    const e = m.elements;
    const count = p.length / 3;
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
      const k = v0 + i;
      pos[k * 3] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]! - centre.x;
      pos[k * 3 + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]! - centre.y;
      pos[k * 3 + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]! - centre.z;
      const [a, b, d] = [o[i * 3]!, o[i * 3 + 1]!, o[i * 3 + 2]!];
      const nx = e[0]! * a + e[4]! * b + e[8]! * d;
      const ny = e[1]! * a + e[5]! * b + e[9]! * d;
      const nz = e[2]! * a + e[6]! * b + e[10]! * d;
      const l = 127 / (Math.hypot(nx, ny, nz) || 1);
      nor[k * 4] = nx * l;
      nor[k * 4 + 1] = ny * l;
      nor[k * 4 + 2] = nz * l;
      for (let j = 0; j < 3; j++) col[k * 4 + j] = Math.min(65535, c[i * 3 + j]! * shade * 65535);
      col[k * 4 + 3] = 65535;
      if (uv) {
        tex[k * 2] = w[i * 2]! * 65535;
        tex[k * 2 + 1] = w[i * 2 + 1]! * 65535;
      }
    }
    for (let i = 0; i < from.length; i++) idx[i < geo.userData.solid ? i0++ : i1++] = from[i]! + v0;
    v0 += count;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 4, true));
  g.setAttribute('color', new BufferAttribute(col, 4, true));
  if (uv) g.setAttribute('uv', new BufferAttribute(tex, 2, true));
  g.computeBoundingSphere();
  // The cards share the solid parts' corners.
  const cards = new BufferGeometry();
  cards.attributes = g.attributes;
  cards.boundingSphere = g.boundingSphere;
  g.setIndex(new BufferAttribute(idx.subarray(0, solid), 1));
  cards.setIndex(new BufferAttribute(idx.subarray(solid), 1));
  return [g, cards];
}

/** Deterministic placement: a dense forest disc plus scattered trees, with clearances. */
function placeTrees(): Tree[] {
  const rand = mulberry32(1234);
  const out: Tree[] = [];
  const tryPlace = (x: number, z: number) => {
    if (!isClear(x, z) || out.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < MIN_SPACING ** 2)) return;
    out.push({ x, z, y: surfaceHeight(x, z), scale: 0.8 + rand() * 0.6, pine: rand() < 0.6 });
  };
  for (let i = 0; i < FOREST_TREES * 3 && out.length < FOREST_TREES; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * FOREST.radius;
    tryPlace(FOREST.x + Math.cos(a) * r, FOREST.z + Math.sin(a) * r);
  }
  const target = out.length + SCATTERED_TREES;
  for (let i = 0; i < SCATTERED_TREES * 4 && out.length < target; i++) {
    const a = rand() * Math.PI * 2;
    const r = 60 + rand() * 380;
    tryPlace(Math.cos(a) * r, Math.sin(a) * r);
  }
  // Small woods: over the tunnel's hill, and tucked into the corners of the fields.
  const wood = (x: number, z: number, radius: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * radius;
      tryPlace(x + Math.cos(a) * r, z + Math.sin(a) * r);
    }
  };
  wood(205, -262, 30, 34);
  wood(165, -275, 24, 22);
  wood(140, -228, 15, 9);
  for (let i = 1; i < FIELDS.spokes; i += 3) {
    const r = i % 2 ? FIELDS.middle : FIELDS.outer;
    const a = spokeAngle(i, r);
    wood(Math.cos(a) * r, Math.sin(a) * r, 17, 15);
  }
  for (const [x, z, scale] of PLANTED) out.push({ x, z, y: surfaceHeight(x, z), scale, pine: false });
  // On the lawn behind the police station, and beside it.
  for (const [dx, dz, scale] of [[-20, 2, 0.78], [-19.6, 13, 0.9], [-20, 23.5, 0.72], [3.5, 25.6, 0.66]] as const) {
    const x = POLICE_STATION.x + dx;
    const z = POLICE_STATION.z + dz;
    out.push({ x, z, y: surfaceHeight(x, z), scale, pine: false });
  }
  return out;
}

const TUNNEL_LEN = Math.hypot(TUNNEL.b[0] - TUNNEL.a[0], TUNNEL.b[1] - TUNNEL.a[1]);

function isClear(x: number, z: number): boolean {
  for (const zone of FLAT_ZONES) if (Math.hypot(x - zone.x, z - zone.z) < zone.radius + 6) return false;
  for (const [x0, x1, z0, z1] of PLOTS) if (x > x0 && x < x1 && z > z0 && z < z1) return false;
  for (const h of SAFE_HOUSES) if (Math.hypot(x - h.x, z - h.z) < 12) return false; // the safe houses and their gardens
  if (Math.abs(x - POWER_LINE.x) < 9) return false;
  if (distanceToRoad(x, z) < 4) return false;
  if (onYard(x, z, 2.5)) return false;
  // Clear of the tunnel's portals and the cutting's edge, but the hill over it is wooded.
  const { s, d } = tunnelFrame(x, z);
  if (Math.abs(d) < CUT_TOP + 6 && (s < 18 || s > TUNNEL_LEN - 18) && s > -40 && s < TUNNEL_LEN + 40) return false;
  for (let i = 0; i < GATES.length; i++) {
    const a = GATES[i];
    const b = GATES[(i + 1) % GATES.length];
    if (a && b && distToSegment(x, z, a, b) < RACE_CORRIDOR) return false;
  }
  return true;
}

function distToSegment(x: number, z: number, a: Spot, b: Spot): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz));
}
