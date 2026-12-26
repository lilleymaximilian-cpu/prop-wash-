import { BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, FloatType, type Frustum, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshDepthMaterial, MeshStandardMaterial, NearestFilter, RGBADepthPacking, RGBAFormat, Sphere, Vector3 } from 'three';
import { DEFAULT_LOADOUT } from '../strike/loadout';
import { BONES, followOperatorLight, placeBones, type Manner } from '../strike/operatorModel';
import { bakedRifle } from '../strike/rifle';
import { SHADOW_LAYER } from '../world/sky';

/*
 * The police as sculpted people. Each kind of body comes in four weights (close
 * to, a few metres off, further, far away), and everybody wearing the same one is drawn
 * in a single call however many there are: their bones, and the colours of
 * their skin, hair and uniform, are rows of a small table the graphics card
 * reads. Loaded once, from models/police.bin.
 */

export type CopBody = 'patrol' | 'armed' | 'riot';
const BODIES: readonly CopBody[] = ['patrol', 'armed', 'riot'];
/** Weights in the file, and with the lightest (worked out from the last of those, see thinned). */
const FILED = 3;
const LEVELS = 4;
/** Which weight to draw at each distance (m, as it looks on screen). */
const NEAR = 4.5;
const MIDDLE = 11;
const FAR = 30;
/** Close enough to make out a gun's screws (m). */
const GUN_NEAR = 6;

/** The materials in the file, in its order. */
export const COP_PARTS = ['shirt', 'pants', 'vest', 'pouch', 'strap', 'cap', 'helmet', 'plastic', 'metal', 'hair', 'glove', 'hand', 'tape', 'boot', 'sole', 'skin', 'white', 'eye', 'iris', 'lens', 'lip', 'bun', 'beard', 'panel', 'poltext', 'sectext', 'stripe', 'epau', 'collar', 'pistol', 'visor', 'guard'] as const;
export type CopPart = (typeof COP_PARTS)[number];

/** One person: which body, and each material's colour and roughness (metal ones shine). null: they haven't got one. */
export interface CopLook {
  body: CopBody;
  wear: Record<CopPart, readonly [colour: number, rough: number] | null>;
  /** The same as numbers for the table: r, g, b (linear), roughness; or −1 for hidden. */
  row?: Float32Array;
}

/** What's in their hands. */
export type Held = 'none' | 'rifle' | 'pistol' | 'baton';

const N = COP_PARTS.length;
/** Texels a person takes up: three rows of each bone's matrix, then the colours. */
const WIDE = BONES * 3 + N;
const MOST = 48;

interface Raw {
  position: Float32Array;
  normal: Int8Array;
  mark: Uint8Array;
  bone: Uint8Array;
  weight: Uint8Array;
  index: Uint16Array;
}
let raw: Raw[] | null = null;
let inverses: Matrix4[] = [];
let asked: Promise<void> | null = null;

export const copsReady = (): boolean => raw !== null;

export function loadCops(): Promise<void> {
  return (asked ??= load());
}

async function load(): Promise<void> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}models/police.bin`);
    if (!res.ok) throw new Error(`${res.status}`);
    const buf = await res.arrayBuffer();
    const count = BODIES.length * FILED;
    const sizes = new Uint32Array(buf, 0, count);
    const f = new Float32Array(buf, count * 4, (BONES + 2) * 16 + 16);
    inverses = Array.from({ length: BONES }, (_, i) => new Matrix4().fromArray(f, i * 16));
    let at = count * 4 + f.byteLength;
    const filed: Raw[] = Array.from(sizes, (size) => {
      const [n, k] = new Uint32Array(buf, at, 2) as unknown as [number, number];
      const o = at + 8;
      at += size;
      const packed = new Int16Array(buf, o, n * 4);
      const position = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) position[i * 3 + j] = packed[i * 4 + j]! / 16000;
      return {
        position,
        normal: new Int8Array(buf, o + n * 8, n * 4),
        mark: new Uint8Array(buf, o + n * 12, n * 4),
        bone: new Uint8Array(buf, o + n * 16, n * 4),
        weight: new Uint8Array(buf, o + n * 20, n * 4),
        index: new Uint16Array(buf, o + n * 24, k),
      };
    });
    raw = BODIES.flatMap((_, i) => {
      const own = filed.slice(i * FILED, (i + 1) * FILED);
      return [...own, thinned(own[FILED - 1]!, 0.05)];
    });
  } catch (e) {
    console.warn('police models failed to load; using simple ones', e);
  }
}

/** For each corner, the one that stands for everything in its little cube of space (of side `cell` m) and part. */
function gathered(position: ArrayLike<number>, cell: number, part: (i: number) => number): Uint32Array {
  const first = new Map<string, number>();
  const to = new Uint32Array(position.length / 3);
  for (let i = 0; i < to.length; i++) {
    const key = `${Math.round(position[i * 3]! / cell)},${Math.round(position[i * 3 + 1]! / cell)},${Math.round(position[i * 3 + 2]! / cell)},${part(i)}`;
    let k = first.get(key);
    if (k === undefined) first.set(key, (k = i));
    to[i] = k;
  }
  return to;
}

/** The same body with far fewer triangles: corners close together become one. */
function thinned(r: Raw, cell: number): Raw {
  const to = gathered(r.position, cell, (i) => r.mark[i * 4 + 3]!);
  const index: number[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < r.index.length; i += 3) {
    const [a, b, d] = [to[r.index[i]!]!, to[r.index[i + 1]!]!, to[r.index[i + 2]!]!];
    if (a === b || b === d || a === d) continue;
    const key = [a, b, d].sort((p, q) => p - q).join();
    if (seen.has(key)) continue;
    seen.add(key);
    index.push(a, b, d);
  }
  return { ...r, index: new Uint16Array(index) };
}

/** A gun from across the street: the same, for a plain coloured mesh. */
function thinnedGun(g: BufferGeometry, cell: number): BufferGeometry {
  const p = g.getAttribute('position').array;
  const col = g.getAttribute('color').array;
  const to = gathered(p, cell, () => 0);
  const pos: number[] = [];
  const nor: number[] = [];
  const paint: number[] = [];
  const seen = new Set<string>();
  const [a, b, d, u, w] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < to.length; i += 3) {
    const t = [to[i]!, to[i + 1]!, to[i + 2]!];
    if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue;
    const key = [...t].sort((x, y) => x - y).join();
    if (seen.has(key)) continue;
    seen.add(key);
    [a, b, d].forEach((q, k) => q.fromArray(p, t[k]! * 3));
    u.subVectors(b, a).cross(w.subVectors(d, a)).normalize();
    for (const [k, q] of [a, b, d].entries()) {
      pos.push(q.x, q.y, q.z);
      nor.push(u.x, u.y, u.z);
      paint.push(...[0, 1, 2].map((n) => col[(i + k) * 3 + n]!));
    }
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  out.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3));
  return out;
}

const c = new Color();
function rowOf(look: CopLook): Float32Array {
  if (look.row) return look.row;
  const row = new Float32Array(N * 4);
  COP_PARTS.forEach((p, i) => {
    const w = look.wear[p];
    if (!w) row[i * 4 + 3] = -1;
    else row.set([...c.set(w[0]).toArray(), w[1]], i * 4);
  });
  return (look.row = row);
}

const attributes = (g: BufferGeometry, r: Raw) => {
  g.setAttribute('position', new BufferAttribute(r.position, 3));
  g.setAttribute('normal', new BufferAttribute(r.normal, 4, true));
  g.setAttribute('mark', new BufferAttribute(r.mark, 4));
  g.setAttribute('skinIndex', new BufferAttribute(r.bone, 4));
  g.setAttribute('skinWeight', new BufferAttribute(r.weight, 4, true));
};

/** One person's close-up model on its own, in its own colours, for a blade to cut (see cutOperator). */
export function copSolo(look: CopLook): BufferGeometry | null {
  const r = raw?.[BODIES.indexOf(look.body) * LEVELS];
  if (!r) return null;
  const g = new BufferGeometry();
  attributes(g, r);
  const row = rowOf(look);
  const n = r.mark.length / 4;
  const mark = new Uint8Array(r.mark);
  const tint = new Uint8Array(n * 4);
  const surf = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const p = mark[i * 4 + 3]! * 4;
    for (let k = 0; k < 3; k++) tint[i * 4 + k] = Math.round(Math.sqrt(Math.max(0, row[p + k]!)) * 255);
    surf[i * 4] = Math.round(Math.max(0, row[p + 3]!) * 255);
    tint[i * 4 + 3] = 255;
  }
  g.setAttribute('mark', new BufferAttribute(mark, 4, true));
  for (const name of ['tint', 'worn']) g.setAttribute(name, new BufferAttribute(tint, 4, true));
  g.setAttribute('surf', new BufferAttribute(surf, 4, true));
  const keep: number[] = [];
  for (let i = 0; i < r.index.length; i += 3) if (row[mark[r.index[i]! * 4 + 3]! * 4 + 3]! >= 0) keep.push(r.index[i]!, r.index[i + 1]!, r.index[i + 2]!);
  g.setIndex(new BufferAttribute(new Uint16Array(keep), 1));
  return g;
}

// ------------------------------------------------------------------ drawing them

const TABLE = `
uniform highp sampler2D people;
attribute float who;
`;
/** Move a vertex with its bones; parts this person hasn't got shrink to nothing. */
const SKIN = `
  int row = int(who + 0.5);
  mat4 bones = mat4(0.0);
  for (int i = 0; i < 4; i++) {
    float w = skinWeight[i];
    if (w <= 0.0) continue;
    int b = int(skinIndex[i] + 0.5) * 3;
    bones += w * transpose(mat4(texelFetch(people, ivec2(b, row), 0), texelFetch(people, ivec2(b + 1, row), 0), texelFetch(people, ivec2(b + 2, row), 0), vec4(0.0, 0.0, 0.0, 1.0)));
  }
  vec4 wears = texelFetch(people, ivec2(${BONES * 3} + int(mark.w + 0.5), row), 0);
  transformed = wears.a < 0.0 ? vec3(0.0) : (bones * vec4(transformed, 1.0)).xyz;
`;

function whole(people: { value: DataTexture }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.people = people;
    sh.vertexShader = `${TABLE}attribute vec4 mark; attribute vec4 skinIndex; attribute vec4 skinWeight;
varying vec4 vWears; varying vec3 vMark; flat varying int vPart; varying vec3 vRest;
` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 transformed = position;${SKIN}
        vec3 objectNormal = mat3(bones) * normal.xyz;
        vWears = wears; vMark = mark.xyz / 255.0; vPart = int(mark.w + 0.5); vRest = position;`)
      .replace('#include <begin_vertex>', '');
    sh.fragmentShader = `varying vec4 vWears; varying vec3 vMark; flat varying int vPart; varying vec3 vRest;
` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Edges catch the light, folds and corners are dark; faces redden a little at the cheeks, nose and ears.
        vec3 cop = vWears.rgb * (1.0 + 0.35 * smoothstep(0.1, 0.6, vMark.y)) * mix(1.0, 0.55, smoothstep(0.05, 0.7, vMark.z)) * mix(0.3, 1.0, vMark.x);
        if (vPart == 15) cop *= mix(vec3(1.0), vec3(1.16, 0.93, 0.9), smoothstep(0.03, 0.0, abs(vRest.y - 1.63)));
        diffuseColor.rgb = cop;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vWears.a;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPart == 8 ? 0.9 : 0.0;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularColor *= mix(1.0, 0.25, smoothstep(0.4, 0.85, roughnessFactor));`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vMark.x; reflectedLight.indirectSpecular *= vMark.x * vMark.x;')
      // Reflective tape throws light back.
      .replace('#include <emissivemap_fragment>', 'if (vPart == 12) totalEmissiveRadiance += vWears.rgb * 0.22;');
  };
  m.customProgramCacheKey = () => 'cops';
  followOperatorLight(m);
  return m;
}

function shade(people: { value: DataTexture }): MeshDepthMaterial {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.people = people;
    sh.vertexShader = `${TABLE}attribute vec4 mark; attribute vec4 skinIndex; attribute vec4 skinWeight;\n` + sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position;${SKIN}`);
  };
  m.customProgramCacheKey = () => 'cops-shadow';
  return m;
}

/** Everyone in one body at one weight. */
class Rank {
  readonly geometry = new InstancedBufferGeometry();
  readonly who = new InstancedBufferAttribute(new Float32Array(MOST), 1);
  readonly mesh: Mesh;
  n = 0;

  constructor(r: Raw, material: MeshStandardMaterial | MeshDepthMaterial, shadowOnly: boolean) {
    attributes(this.geometry, r);
    this.geometry.setIndex(new BufferAttribute(r.index, 1));
    this.geometry.setAttribute('who', this.who);
    this.geometry.instanceCount = 0;
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.raycast = () => {};
    if (shadowOnly) {
      this.mesh.castShadow = true;
      this.mesh.customDepthMaterial = material;
      this.mesh.layers.set(SHADOW_LAYER);
    } else this.mesh.receiveShadow = true;
  }

  push(row: number): void {
    if (this.n < MOST) this.who.array[this.n++] = row;
  }

  end(): void {
    this.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) this.who.needsUpdate = true;
    this.n = 0;
  }
}

const at = new Vector3();
const m = new Matrix4();
/** Round a whole person, arms, gun and all. */
const body = new Sphere(new Vector3(), 1.6);

/** Everyone in the police drawn this frame. */
export class Cops {
  readonly group = new Group();
  private readonly data = new Float32Array(WIDE * MOST * 4);
  private readonly table = { value: new DataTexture(this.data, WIDE, MOST, RGBAFormat, FloatType) };
  private readonly ranks: Rank[];
  private readonly shadows: Rank[];
  private readonly rifles: GunBatch;
  private readonly farRifles: GunBatch;
  private readonly pistols: GunBatch;
  private readonly places = Array.from({ length: BONES }, () => new Matrix4());
  /** Whose colours are in each row, so they're only written when they change. */
  private readonly worn: (CopLook | null)[] = new Array(MOST).fill(null);
  private n = 0;

  constructor() {
    this.table.value.minFilter = this.table.value.magFilter = NearestFilter;
    const mat = whole(this.table);
    const dark = shade(this.table);
    this.ranks = raw!.map((r) => new Rank(r, mat, false));
    this.shadows = BODIES.map((_, i) => new Rank(raw![i * LEVELS + 3]!, dark, true));
    const rifle = rifleGeometry();
    this.rifles = new GunBatch(rifle);
    this.farRifles = new GunBatch(thinnedGun(rifle, 0.018));
    this.pistols = new GunBatch(pistolGeometry());
    this.group.add(...[...this.ranks, ...this.shadows].map((r) => r.mesh), this.rifles.mesh, this.farRifles.mesh, this.pistols.mesh);
    this.group.matrixAutoUpdate = false;
  }

  /** One person in this pose. `far`: too far off for a shadow. `view`: what the camera takes in, and how far it's zoomed (1 not at all). */
  push(look: CopLook, frames: readonly Matrix4[], hands: readonly [Matrix4, Matrix4], how: Manner, eye: Vector3, view: { sees: Frustum; zoom: number }, far: boolean, held: Held = 'none', gun?: Matrix4): void {
    if (this.n >= MOST) return;
    body.center.setFromMatrixPosition(frames[1]!);
    const seen = view.sees.intersectsSphere(body);
    if (!seen && far) return;
    const row = this.n++;
    placeBones(frames, hands, how, this.places);
    const d = this.data;
    let o = row * WIDE * 4;
    for (let i = 0; i < BONES; i++) {
      const e = m.multiplyMatrices(this.places[i]!, inverses[i]!).elements;
      for (let r = 0; r < 3; r++) {
        d[o++] = e[r]!;
        d[o++] = e[r + 4]!;
        d[o++] = e[r + 8]!;
        d[o++] = e[r + 12]!;
      }
    }
    if (this.worn[row] !== look) {
      this.worn[row] = look;
      d.set(rowOf(look), o);
    }
    const b = BODIES.indexOf(look.body) * LEVELS;
    const away = at.setFromMatrixPosition(this.places[1]!).distanceTo(eye) / view.zoom;
    if (seen) this.ranks[b + (away < NEAR ? 0 : away < MIDDLE ? 1 : away < FAR ? 2 : 3)]!.push(row);
    if (!far) this.shadows[b / LEVELS]!.push(row);
    if (!seen) return;
    if (gun && held === 'rifle') (away < GUN_NEAR ? this.rifles : this.farRifles).push(gun);
    if (gun && held === 'pistol' && !far) this.pistols.push(gun);
  }

  end(): void {
    for (const r of this.ranks) r.end();
    for (const r of this.shadows) r.end();
    this.rifles.end();
    this.farRifles.end();
    this.pistols.end();
    if (this.n) this.table.value.needsUpdate = true;
    this.n = 0;
  }
}

/** One gun, drawn for everybody holding it. Its parts' colours are on its corners. */
class GunBatch {
  readonly mesh: Mesh;
  private readonly rows = [0, 1, 2].map(() => new InstancedBufferAttribute(new Float32Array(MOST * 4), 4));
  private n = 0;

  constructor(source: BufferGeometry) {
    const g = new InstancedBufferGeometry();
    for (const [name, a] of Object.entries(source.attributes)) g.setAttribute(name, a);
    g.index = source.index;
    this.rows.forEach((r, i) => g.setAttribute(`row${i}`, r));
    g.instanceCount = 0;
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.35, side: DoubleSide });
    material.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute vec4 row0; attribute vec4 row1; attribute vec4 row2;\n' + sh.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(dot(row0.xyz, normal), dot(row1.xyz, normal), dot(row2.xyz, normal));')
        .replace('#include <begin_vertex>', 'vec4 put = vec4(position, 1.0); vec3 transformed = vec3(dot(row0, put), dot(row1, put), dot(row2, put));');
    };
    material.customProgramCacheKey = () => 'cop-guns';
    followOperatorLight(material);
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.raycast = () => {};
  }

  push(at: Matrix4): void {
    if (this.n >= MOST) return;
    const e = at.elements;
    this.rows.forEach((r, i) => r.setXYZW(this.n, e[i]!, e[i + 4]!, e[i + 8]!, e[i + 12]!));
    this.n++;
  }

  end(): void {
    (this.mesh.geometry as InstancedBufferGeometry).instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) for (const r of this.rows) r.needsUpdate = true;
    this.n = 0;
  }
}

/** Joined up, each piece in its own colour. */
function coloured(pieces: { g: BufferGeometry; colour: Color }[]): BufferGeometry {
  const p: number[] = [];
  const n: number[] = [];
  const col: number[] = [];
  for (const { g, colour } of pieces) {
    const flat = g.index ? g.toNonIndexed() : g;
    p.push(...flat.getAttribute('position').array);
    n.push(...flat.getAttribute('normal').array);
    for (let i = 0; i < flat.getAttribute('position').count; i++) col.push(colour.r, colour.g, colour.b);
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  out.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return out;
}

/** Armed response's black carbine. */
export const POLICE_RIFLE = { ...DEFAULT_LOADOUT, muzzle: 'flash' as const, finish: 'black' as const, laser: 'off' as const };
function rifleGeometry(): BufferGeometry {
  const body = bakedRifle(POLICE_RIFLE).group;
  return coloured(body.children.flatMap((k) => (k instanceof Mesh && k.layers.isEnabled(0) ? [{ g: k.geometry as BufferGeometry, colour: (k.material as MeshStandardMaterial).color }] : [])));
}

/** A plain service pistol: slide, frame, raked grip, guard and sights. Barrel along −Z, held at the origin. */
function pistolGeometry(): BufferGeometry {
  const pieces: { g: BufferGeometry; colour: Color }[] = [];
  /** An outline (z, y) through its thickness, with its edges taken off. */
  const cut = (pts: [number, number][], w: number, colour: number, bevel = 0.0022) => {
    const p: number[] = [];
    const n: number[] = [];
    const cz = pts.reduce((s, q) => s + q[0], 0) / pts.length;
    const cy = pts.reduce((s, q) => s + q[1], 0) / pts.length;
    const inner = pts.map(([z, y]): [number, number] => [z - Math.sign(z - cz) * bevel, y - Math.sign(y - cy) * bevel]);
    const tri = (a: Vector3, b: Vector3, d: Vector3, out: Vector3) => {
      const k = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
      if (k.dot(out) < 0) {
        k.negate();
        [b, d] = [d, b];
      }
      for (const q of [a, b, d]) {
        p.push(q.x, q.y, q.z);
        n.push(k.x, k.y, k.z);
      }
    };
    for (const s of [-1, 1]) {
      const side = new Vector3(s, 0, 0);
      const face = inner.map(([z, y]) => new Vector3((s * w) / 2, y, z));
      const edge = pts.map(([z, y]) => new Vector3(s * (w / 2 - bevel), y, z));
      for (let i = 1; i < face.length - 1; i++) tri(face[0]!, face[i]!, face[i + 1]!, side);
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        const out = new Vector3(s * 0.5, (pts[i]![1] + pts[j]![1]) / 2 - cy, (pts[i]![0] + pts[j]![0]) / 2 - cz);
        tri(face[i]!, edge[i]!, edge[j]!, out);
        tri(face[i]!, edge[j]!, face[j]!, out);
        const flat = out.clone().setX(0);
        const mid = (q: Vector3) => q.clone().setX(0);
        tri(edge[i]!, edge[j]!, mid(edge[j]!), flat);
        tri(edge[i]!, mid(edge[j]!), mid(edge[i]!), flat);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
    pieces.push({ g, colour: new Color(colour) });
  };
  cut([[0.034, 0.052], [0.034, 0.076], [-0.15, 0.076], [-0.153, 0.071], [-0.153, 0.052]], 0.027, 0x3a3d41); // slide
  cut([[0.028, 0.036], [0.028, 0.052], [-0.142, 0.052], [-0.142, 0.038], [-0.05, 0.033]], 0.024, 0x1d1f22); // frame
  cut([[0.026, 0.044], [-0.024, 0.04], [-0.008, -0.055], [0.05, -0.055], [0.046, -0.03], [0.032, 0.01]], 0.029, 0x1b1c1f, 0.004); // grip
  cut([[0.054, -0.055], [-0.011, -0.055], [-0.009, -0.063], [0.055, -0.063]], 0.031, 0x111214); // magazine foot
  cut([[-0.062, 0.036], [-0.066, 0.036], [-0.068, 0.008], [-0.064, 0.006]], 0.009, 0x1d1f22, 0.001); // guard
  cut([[-0.018, 0.01], [-0.068, 0.006], [-0.066, 0.002], [-0.018, 0.006]], 0.009, 0x1d1f22, 0.001);
  cut([[-0.036, 0.036], [-0.04, 0.036], [-0.045, 0.014], [-0.041, 0.013]], 0.007, 0x0c0c0d, 0.001); // trigger
  cut([[0.03, 0.076], [0.03, 0.083], [0.021, 0.083], [0.019, 0.076]], 0.018, 0x0c0c0d, 0.001); // sights
  cut([[-0.139, 0.076], [-0.14, 0.083], [-0.144, 0.083], [-0.146, 0.076]], 0.004, 0xd9dcdf, 0.0005);
  cut([[-0.1525, 0.056], [-0.1525, 0.071], [-0.1555, 0.071], [-0.1555, 0.056]], 0.013, 0x08080a, 0.001); // muzzle
  return coloured(pieces);
}
