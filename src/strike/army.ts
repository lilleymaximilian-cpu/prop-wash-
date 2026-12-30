import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LOD,
  LinearMipmapNearestFilter,
  LoadingManager,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  Vector4,
  type Texture,
} from 'three';
import { SHADOW_LAYER } from '../world/sky';

/**
 * The army's vehicles: detailed models built by tools/army (Python) into
 * public/models/army. Each has a `far` file (the two lighter versions, loaded
 * at boot) and a `near` file (every bolt), only fetched when you get close.
 *
 * One material draws all of them. The model says what each point is made of,
 * how sharp an edge it's on, how much dirt and soot collects there and how
 * much sky it sees; the pixel shader turns that into camouflage, chipped
 * edges, scratches, dust, mud, streaks and, once it's been hit, scorching and
 * burnt-out rust. Wheels, steering, tracks and recoil move in the vertex
 * shader, so a vehicle driving past is one draw (two with a turret).
 */

/** What each part is made of: colour, roughness, metalness, glow, and how it takes wear (1 painted metal, 2 other hard things, 0 soft). The same order as MATS in tools/army/kit.py. */
const MADE_OF: readonly (readonly [number, number, number, number, number])[] = [
  [0xffffff, 0.66, 0.05, 0, 1], // paint (the vehicle's own)
  [0xd0d0c4, 0.7, 0.05, 0, 1], // paint2: fittings, a shade darker
  [0x7d8082, 0.42, 0.85, 0, 2], // steel
  [0x26282a, 0.5, 0.55, 0, 2], // gunmetal
  [0x1b1b1c, 0.92, 0, 0, 0], // rubber
  [0x4d626c, 0.1, 0.9, 0, 0], // glass, solid (from further off)
  [0x141b20, 0.05, 0.6, 0, 0], // glass, clear
  [0x6a6848, 0.95, 0, 0, 0], // canvas
  [0x070707, 0.95, 0, 0, 0], // gaps
  [0x8d979c, 0.13, 0.8, 0, 0], // headlamp glass
  [0x8e0b0d, 0.2, 0, 0.03, 0], // tail lamps
  [0xc46a10, 0.25, 0, 0.03, 0], // amber
  [0x6d4c2c, 0.75, 0, 0, 2], // wood
  [0x33352a, 0.92, 0, 0, 0], // webbing
  [0xc9c9bd, 0.72, 0, 0, 1], // white marking
  [0xb78a1c, 0.72, 0, 0, 1], // yellow marking
  [0x101011, 0.6, 0.1, 0, 2], // black
  [0x8c1713, 0.45, 0.1, 0, 1], // red
  [0xbcbcb0, 0.66, 0.1, 0, 1], // wheel rims
  [0xa07a35, 0.35, 0.85, 0, 0], // brass
  [0x3b3d30, 0.95, 0, 0, 0], // seats
  [0x9aa79a, 0.7, 0.03, 0, 1], // inside paint
  [0x0c1013, 0.15, 0.2, 0.25, 0], // dials
  [0xaeb6bb, 0.08, 0.95, 0, 0], // mirrors
  [0x4a3527, 0.8, 0.55, 0, 2], // burnt exhaust
  [0x4b5232, 0.97, 0, 0, 0], // netting
  [0x8f958c, 0.55, 0.05, 0, 1], // radar faces
  [0xc4c6bb, 0.4, 0.1, 0, 1], // missiles
  [0x87866c, 0.3, 0.1, 0.02, 0], // convoy lamps
  [0xc4561a, 0.6, 0, 0, 1], // orange
  [0x57533a, 0.96, 0, 0, 0], // rucksacks
  [0x1a4a3a, 0.2, 0.1, 0.35, 0], // screens
  [0x1d1d1e, 0.75, 0, 0, 0], // hoses
];
const LAMP = 9;
const TAIL = 10;

/** Colours and camouflage: the base, two more, and the pattern (0 plain, 1 soft blobs, 2 broad bands). */
export interface Livery {
  colours: readonly [number, number, number];
  pattern: 0 | 1 | 2;
}
export const LIVERIES = {
  olive: { colours: [0x4a5130, 0x3a3323, 0x1d1f18], pattern: 0 },
  woodland: { colours: [0x4c5431, 0x4a3a26, 0x1c1e19], pattern: 1 },
  desert: { colours: [0xa08a62, 0x7d6543, 0x5d5a43], pattern: 2 },
  sand: { colours: [0xa8936b, 0x8c7850, 0x6b5d42], pattern: 0 },
  grey: { colours: [0x565c5c, 0x3c4244, 0x22272a], pattern: 2 },
  tan: { colours: [0x94835f, 0x5a5337, 0x33342a], pattern: 1 },
} satisfies Record<string, Livery>;
export type LiveryId = keyof typeof LIVERIES;

/** What each kind may be painted. */
const WEARS: Record<string, readonly LiveryId[]> = {
  jeep: ['olive', 'woodland'], truck: ['woodland', 'olive'], tanker: ['olive'], tank: ['woodland'], sam: ['woodland'], technical: ['sand'], mrap: ['desert', 'tan'], apc: ['tan', 'desert'], gunship: ['olive'], lifter: ['olive'],
  humvee: ['woodland', 'olive'], humveeBed: ['olive', 'woodland'], humveeArmour: ['desert'], buggy: ['sand'], mlrs: ['woodland'], flak: ['olive'], moto: ['olive'], dozer: ['tan'], robot: ['grey'],
};
/**
 * A vehicle's paint is one number like any other car's, so it stays the same
 * when it's stolen and on every player's screen: the livery's main colour, with
 * where its camouflage falls (0–3) in the last two bits.
 */
export function armyPaint(kind: string, seed: number): number {
  const w = WEARS[kind] ?? ['olive'];
  return (LIVERIES[w[seed % w.length]!].colours[0] & ~3) | (Math.floor(seed / w.length) & 3);
}
export const wearsLivery = (kind: string): boolean => kind in WEARS;
export function liveryOf(kind: string, paint: number): Livery {
  for (const l of Object.values(LIVERIES)) if ((l.colours[0] & ~3) === (paint & ~3)) return l;
  return LIVERIES[(WEARS[kind] ?? ['olive'])[0]!];
}

/** Beyond these (m from the camera) the lighter versions are drawn; the detailed one is sent for from FETCH. */
const NEAR = 13;
/** Parked or passing, you have to be nearer than that: only one or two are ever drawn bolt by bolt at once. */
const NEAR_PARKED = 8.5;
const MIDDLE = 34;
const FETCH = 55;

interface Raw {
  n: number;
  position: Float32Array;
  normal: Int8Array;
  kit: Uint8Array;
  mat: Uint8Array;
  hub: Uint8Array;
  index: Uint16Array | Uint32Array;
}
type Place = [piece: string, x: number, y: number, z: number, kind: number, flip: boolean, r?: number];
type Track = [piece: string, x: number, links: [number, number, number][]];
interface Head {
  scale: number;
  meshes: [name: string, level: number, verts: number, indices: number][];
  hubs: [number, number, number, number][];
  places: Place[];
  tracks: Track[];
  info: { pitch?: number; pivots?: Record<string, [number, number, number]>; on?: Record<string, string>; inside?: boolean };
}
interface Model {
  head: Head;
  raw: Map<string, Raw>;
  near: 'no' | 'coming' | 'yes';
  /** Meshes waiting for the detailed shape. */
  waiting: (() => void)[];
  made: Map<string, BufferGeometry>;
}

/** The ones with a model: tools/army/v_<name>.py. */
export const ARMY = ['jeep', 'technical', 'truck', 'tanker', 'mrap', 'apc', 'sam', 'tank', 'gunship', 'lifter', 'humvee', 'humveeBed', 'humveeArmour', 'buggy', 'mlrs', 'flak', 'moto', 'dozer', 'robot'] as const;

const models = new Map<string, Model>();
const wear = { value: null as Texture | null };
let env: Texture | null = null;
let level = 0.3;
let dark = 0;
const all = new Set<MeshStandardMaterial>();

function light(m: MeshStandardMaterial): void {
  if (m.envMap !== env) m.needsUpdate = true;
  m.envMap = env;
  m.envMapIntensity = level;
}
const nightly = { value: 0 };
export function setArmyLight(tex: Texture, night: boolean): void {
  env = tex;
  level = night ? 0.05 : 0.42;
  dark = night ? 1 : 0;
  nightly.value = dark;
  if (night) (skyUp.value.setRGB(0.012, 0.011, 0.009), skyDown.value.setRGB(0.005, 0.005, 0.004));
  else (skyUp.value.setRGB(0.37, 0.37, 0.35), skyDown.value.setRGB(0.12, 0.11, 0.08));
  all.forEach(light);
}

async function read(url: string): Promise<{ head: Head; raw: Map<string, Raw> }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  const j = new Uint32Array(buf, 0, 1)[0]!;
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, j))) as Head;
  let at = 4 + j;
  const raw = new Map<string, Raw>();
  for (const [name, lv, n, k] of head.meshes) {
    const shorts = new Int16Array(buf, at, n * 8);
    const bytes = new Uint8Array(buf, at, n * 16);
    const signed = new Int8Array(buf, at, n * 16);
    const r: Raw = {
      n, position: new Float32Array(n * 3), normal: new Int8Array(n * 4), kit: new Uint8Array(n * 4), mat: new Uint8Array(n), hub: new Uint8Array(n),
      index: n < 65536 ? new Uint16Array(buf, at + n * 16, k) : new Uint32Array(buf, at + n * 16, k),
    };
    const f = head.scale / 32767;
    for (let v = 0; v < n; v++) {
      const s = v * 8;
      const b = v * 16;
      for (let c = 0; c < 3; c++) {
        r.position[v * 3 + c] = shorts[s + c]! * f;
        r.normal[v * 4 + c] = signed[b + 8 + c]!;
      }
      r.mat[v] = bytes[b + 6]!;
      r.kit[v * 4] = bytes[b + 7]!; // edge
      r.kit[v * 4 + 1] = bytes[b + 12]!; // dirt
      r.kit[v * 4 + 2] = bytes[b + 13]!; // soot
      r.kit[v * 4 + 3] = bytes[b + 11]!; // sky seen
      r.hub[v] = bytes[b + 14]!;
    }
    raw.set(`${name}/${lv}`, r);
    const size = k * (n < 65536 ? 2 : 4);
    at += n * 16 + size + (-size & 3);
  }
  return { head, raw };
}

const urlOf = (id: string, which: 'near' | 'far'): string => `${import.meta.env.BASE_URL}models/army/${id}.${which}.bin`;

/** Load these vehicles' lighter shapes and the wear texture, at boot. One that fails is drawn as the game's older, simpler one. */
export async function loadArmy(ids: readonly string[]): Promise<void> {
  if (!wear.value) {
    wear.value = new TextureLoader(new LoadingManager()).load(`${import.meta.env.BASE_URL}models/army/wear.webp`);
    wear.value.wrapS = wear.value.wrapT = RepeatWrapping;
    wear.value.colorSpace = NoColorSpace;
    wear.value.minFilter = LinearMipmapNearestFilter;
  }
  await Promise.all(
    ids.map(async (id) => {
      if (models.has(id)) return;
      try {
        models.set(id, { ...(await read(urlOf(id, 'far'))), near: 'no', waiting: [], made: new Map() });
      } catch (e) {
        console.warn(`${id} failed to load; using the simple one`, e);
      }
    }),
  );
}
export const armyReady = (id: string): boolean => models.has(id);

function fetchNear(id: string, m: Model): void {
  if (m.near !== 'no') return;
  m.near = 'coming';
  read(urlOf(id, 'near')).then(
    ({ raw }) => {
      raw.forEach((r, k) => m.raw.set(k, r));
      m.near = 'yes';
      for (const f of m.waiting.splice(0)) f();
    },
    () => {
      m.near = 'no';
    },
  );
}

/** Put pieces together into one shape: the piece itself, and any wheels and track links standing in their places. */
function geometry(m: Model, piece: string, lv: number, rolling: boolean): BufferGeometry | null {
  const key = `${piece}/${lv}/${rolling}`;
  const had = m.made.get(key);
  if (had) return had;
  const parts: { r: Raw; put: (p: Vector3, n: Vector3) => void; hub: readonly [number, number, number, number]; next?: (p: Vector3) => void }[] = [];
  const base = m.raw.get(`${piece}/${lv}`);
  const still = [0, 0, 0, 0] as const;
  if (base) parts.push({ r: base, put: () => {}, hub: still });
  if (rolling) {
    for (const [name, x, y, z, kind, flip, rad] of m.head.places) {
      const r = m.raw.get(`${name}/${lv}`);
      if (!r) continue;
      const f = flip ? -1 : 1;
      parts.push({
        r, hub: [kind === 3 ? rad ?? y : x, y, z, kind],
        put: (p, n) => {
          p.set(p.x * f + x, p.y + y, p.z * f + z);
          n.set(n.x * f, n.y, n.z * f);
        },
      });
    }
    for (const [name, x, links] of m.head.tracks) {
      const r = m.raw.get(`${name}/${lv}`);
      if (!r) continue;
      links.forEach((l, i) => {
        const to = links[(i + 1) % links.length]!;
        const turn = (p: Vector3, [y, z, a]: [number, number, number], move: number): void => {
          const c = Math.cos(a);
          const s = Math.sin(a);
          p.set(p.x + x * move, p.y * c + p.z * s + y * move, -p.y * s + p.z * c + z * move);
        };
        parts.push({ r, hub: [0, 0, 0, 4], put: (p, n) => (turn(p, l, 1), turn(n, l, 0)), next: (p) => turn(p, to, 1) });
      });
    }
  }
  if (!parts.length) return null;
  const n = parts.reduce((a, p) => a + p.r.n, 0);
  const k = parts.reduce((a, p) => a + p.r.index.length, 0);
  const position = new Float32Array(n * 3);
  const normal = new Int8Array(n * 4);
  const kit = new Uint8Array(n * 4);
  const mat = new Uint8Array(n);
  const hub = new Float32Array(n * 4);
  const index = n < 65536 ? new Uint16Array(k) : new Uint32Array(k);
  let v0 = 0;
  let i0 = 0;
  const p = new Vector3();
  const q = new Vector3();
  const o = new Vector3();
  for (const part of parts) {
    const r = part.r;
    kit.set(r.kit, v0 * 4);
    mat.set(r.mat, v0);
    for (let v = 0; v < r.n; v++) {
      const a = (v0 + v) * 3;
      const b = (v0 + v) * 4;
      o.fromArray(r.position, v * 3);
      p.copy(o);
      q.set(r.normal[v * 4]!, r.normal[v * 4 + 1]!, r.normal[v * 4 + 2]!);
      part.put(p, q);
      p.toArray(position, a);
      normal[b] = q.x;
      normal[b + 1] = q.y;
      normal[b + 2] = q.z;
      if (part.next) {
        part.next(o);
        hub[b] = o.x - p.x;
        hub[b + 1] = o.y - p.y;
        hub[b + 2] = o.z - p.z;
        hub[b + 3] = 4;
      } else {
        const own = part.hub === still ? m.head.hubs[r.hub[v]!] ?? still : part.hub;
        hub.set(own, b);
      }
    }
    for (let i = 0; i < r.index.length; i++) index[i0 + i] = r.index[i]! + v0;
    v0 += r.n;
    i0 += r.index.length;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 4, true));
  g.setAttribute('kit', new BufferAttribute(kit, 4, true));
  g.setAttribute('made', new BufferAttribute(mat, 1));
  g.setAttribute('hub', new BufferAttribute(hub, 4));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  m.made.set(key, g);
  return g;
}

const COLOURS = MADE_OF.map(([c]) => new Color().setHex(c, SRGBColorSpace));
const HOW = MADE_OF.map(([, r, m, g, w]) => new Vector4(r, m, g, w));

/** Everything that can change about one vehicle's looks; its materials all read these. */
class Live {
  /** Wheels rolled (rad), steered (rad), left and right tracks run (m). */
  readonly move = { value: new Vector4(0, 0, 0, 0) };
  /** Gun recoil (m), its elevation (rad), how dented, how burnt (0–1; 2 a wreck). */
  readonly state = { value: new Vector4(0, 0, 0, 0) };
  /** Headlamps and tail lamps, 0–1; the track's pitch (m); a number to tell it from others of its kind. */
  readonly lamps = { value: new Vector4(0, 0, 0.15, 0) };
  readonly a = { value: new Color() };
  readonly b = { value: new Color() };
  readonly c = { value: new Color() };
  readonly pattern = { value: new Vector2() };
}

const VERTEX = `
  attribute vec4 kit; attribute float made; attribute vec4 hub;
  uniform vec4 uMove, uState, uLamps; uniform vec3 uCol[${MADE_OF.length}]; uniform vec4 uHow[${MADE_OF.length}]; uniform vec3 uA; uniform float uNight;
  varying vec4 vKit; varying vec4 vHow; varying vec3 vMade; varying vec3 vAt; varying vec3 vFace; varying float vPainted;
  vec2 spin(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
  vec3 moved(vec3 p, float point) {
    if (hub.w < 0.5) return p;
    if (hub.w > 4.5) { p -= hub.xyz * point; p.yz = spin(p.yz, uState.y); p.z += uState.x * point; return p + hub.xyz * point; }
    if (hub.w > 3.5) return p + hub.xyz * fract((position.x < 0.0 ? uMove.z : uMove.w) / uLamps.z) * point;
    float a = hub.w > 2.5 ? -(position.x < 0.0 ? uMove.z : uMove.w) / hub.x : uMove.x;
    p -= hub.xyz * point; p.yz = spin(p.yz, a);
    if (hub.w > 1.5 && hub.w < 2.5) p.xz = spin(p.xz, -uMove.y);
    return p + hub.xyz * point;
  }
`;
const PIXEL = `
  uniform sampler2D uWear; uniform float uNight; uniform vec3 uSkyUp, uSkyDown; uniform vec4 uState, uLamps; uniform vec3 uA, uB, uC; uniform vec2 uPattern;
  varying vec4 vKit; varying vec4 vHow; varying vec3 vMade; varying vec3 vAt; varying vec3 vFace; varying float vPainted;
  float aRough, aMetal, aBump, aSky; vec3 aGlow; vec2 aUv;
  // Blobs that run on round corners: waves bent by other waves, through the whole vehicle.
  // (A curve that passes for a sine at these sizes, for a fraction of the work, four at a time.)
  vec4 wave(vec4 x) { x = fract(x * 0.1591549 + 0.5) * 2.0 - 1.0; return 4.0 * x * (1.0 - abs(x)); }
  float blob(vec3 p) { p *= 1.22; vec4 a = wave(vec4(p.z * 1.15 + p.y * 0.7, p.y * 1.9 + p.x * 1.2, p.y * 2.6 + p.z * 0.6 - p.x * 1.1, 0.0)); vec4 b = wave(vec4(p.x * 1.7 + 1.6 * a.x, p.z * 1.45 + 1.3 * a.y, 0.0, 0.0)); return b.x + b.y + 0.6 * a.z; }
  float band(vec3 p) { vec4 a = wave(vec4(p.x * 1.4 + p.z * 0.8, p.z * 3.1 - p.y * 2.2, 0.0, 0.0)); return wave(vec4(p.z * 1.25 + p.y * 1.5 + 0.9 * a.x)).x * 1.7 + 0.5 * a.y; }
`;
const SURFACE = (lv: number): string => `
  vec3 col = vMade; float painted = step(0.5, vHow.w) * step(vHow.w, 1.5); float hard = step(0.5, vHow.w);
  aRough = vHow.x; aMetal = vHow.y; aSky = vKit.w; aGlow = vec3(0.0); aBump = 0.0;
  vec3 face = normalize(vFace); vec3 af = abs(face); vec3 where = vAt + uLamps.w * vec3(3.1, 0.0, 5.7);
  if (uPattern.x > 0.5 && vPainted > 0.5) {
    float s = ${lv < 2 ? '0.05' : '0.2'};
    float f1 = uPattern.x > 1.5 ? band(where) : blob(where); float f2 = uPattern.x > 1.5 ? band(where * 1.1 + 4.7) : blob(where * 1.15 + vec3(5.3, 2.1, 8.4));
    vec3 cam = mix(uA, uB, smoothstep(0.45 - s, 0.45 + s, f1)); cam = mix(cam, uC, smoothstep(0.75 - s, 0.75 + s, f2));
    col *= cam / max(uA, vec3(0.01));
  }
  ${lv < 2 ? `
  // Which way it faces picks how the picture's laid on. How small it's drawn is worked out once, by hand:
  // letting the graphics card do it for each lookup costs several times as much.
  aUv = af.y > af.x && af.y > af.z ? vAt.xz : af.x > af.z ? vAt.zy : vAt.xy;
  vec3 px = dFdx(vAt), py = dFdy(vAt);
  float size = 0.5 * log2(max(min(dot(px, px), dot(py, py)), max(dot(px, px), dot(py, py)) * 0.15) + 1e-12) + 9.0;
  vec3 t = textureLod(uWear, aUv * 0.62, size - 0.69).rgb;
  vec3 far = textureLod(uWear, aUv * 0.17 + 0.37, size - 2.56).rgb;
  float side = 1.0 - af.y;
  float run = side * hard > 0.25 ? textureLod(uWear, vec2(aUv.x * 1.9, aUv.y * 0.1), size - 0.6).r : 0.0;
  ` : `vec3 t = vec3(0.5, 0.5, 0.0); vec3 far = vec3(0.5); float side = 1.0 - af.y; float run = 0.5;`}
  float blotch = t.r * 0.55 + far.r * 0.45;
  // Sun-faded on top, uneven all over; cloth and rubber mottled too.
  col *= 0.8 + 0.42 * blotch;
  col = mix(col, vec3(dot(col, vec3(0.33))) * 1.25 + 0.012, painted * (0.1 + 0.2 * max(face.y, 0.0)) * (0.5 + far.r));
  aRough = clamp(aRough + hard * (t.g - 0.5) * 0.3, 0.04, 1.0);
  aBump = (t.g - 0.5) * (hard > 0.5 ? 0.0016 : 0.0035) * step(0.3, vHow.x) - t.b * hard * 0.0016;
  // Rain streaks down the sides, grime in the corners.
  col *= 1.0 - side * smoothstep(0.5, 0.95, run * (0.6 + 0.7 * far.g)) * 0.24 * hard;
  col *= mix(0.55, 1.0, smoothstep(0.1, 0.75, aSky));
  // Paint gone from the edges, and scratched off here and there: primer round it, bare steel in the middle.
  float worn = vKit.x * (0.1 + 0.5 * blotch + 0.62 * t.g) + t.b * (0.42 + 0.45 * vKit.x) * smoothstep(0.42, 0.7, far.r);
  float prime = smoothstep(0.42, 0.55, worn) * painted; float bare = smoothstep(0.56, 0.72, worn) * hard;
  col = mix(col, vec3(0.075, 0.042, 0.028), prime * 0.75); col = mix(col, vec3(0.2, 0.2, 0.195), bare * 0.8); aMetal = mix(aMetal, 0.85, bare); aRough = mix(aRough, 0.42, bare);
  // Dust lies on it, mud is thrown up from the wheels.
  float dust = smoothstep(0.12, 0.95, vKit.y * (0.45 + 1.1 * blotch)); vec3 earth = mix(vec3(0.27, 0.205, 0.135), vec3(0.115, 0.08, 0.05), smoothstep(0.55, 0.9, vKit.y * (0.5 + t.r)));
  dust *= vHow.x < 0.3 ? 0.35 : 0.82;
  col = mix(col, earth * (0.75 + 0.5 * t.g), dust); aRough = mix(aRough, 0.96, dust); aMetal *= 1.0 - dust; aBump += dust * (t.r - 0.5) * 0.004;
  float soot = smoothstep(0.25, 0.9, vKit.z * (0.6 + 0.8 * blotch)); col *= 1.0 - 0.85 * soot; aRough = mix(aRough, 0.95, soot);
  // Lamps.
  if (vMadeId() > ${LAMP - 0.5} && vMadeId() < ${LAMP + 0.5}) { aGlow = vec3(1.0, 0.93, 0.78) * uLamps.x * 1.6; }
  else if (vMadeId() > ${TAIL - 0.5} && vMadeId() < ${TAIL + 0.5}) { aGlow = col * (0.15 + 0.5 * uLamps.x) + vec3(1.3, 0.07, 0.04) * uLamps.y; }
  else aGlow = col * vHow.z * 2.0;
  // Hit: scorched in patches, then burnt out, rust coming through the ash.
  if (uState.w > 0.001) {
    float b = min(uState.w, 1.0); float char_ = smoothstep(1.05 - b * 1.1, 1.3 - b * 0.95, blotch * 0.8 + 0.45 * vKit.y * 0.3 + 0.35 * af.y * blotch);
    float gone = max(char_, step(1.5, uState.w));
    vec3 ash = mix(vec3(0.012, 0.011, 0.01), vec3(0.055, 0.05, 0.046), t.g);
    float rust = step(1.5, uState.w) * hard * smoothstep(0.5, 0.75, far.g * 0.4 + t.r * 0.7); ash = mix(ash, vec3(0.13, 0.05, 0.02) * (0.6 + 0.8 * t.g), rust * 0.85);
    ash = mix(ash, vec3(0.16, 0.155, 0.15), step(1.5, uState.w) * smoothstep(0.55, 0.9, face.y * far.r * 1.5) * 0.5);
    col = mix(col, ash, gone * 0.96); aRough = mix(aRough, 0.97, gone); aMetal *= 1.0 - gone; aGlow *= 1.0 - gone;
  }
  diffuseColor.rgb = col * (1.0 - 0.4 * uNight);
`;

const SHEEN = `
  { vec3 up = inverseTransformDirection(normal, viewMatrix); vec3 v = normalize(vViewPosition);
    vec3 sky = mix(uSkyDown, uSkyUp, up.y * 0.5 + 0.5); float rim = 1.0 - clamp(dot(normal, v), 0.0, 1.0); rim *= rim; rim *= rim;
    reflectedLight.directDiffuse *= 1.0 - aMetal * 0.7;
    reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * (1.0 - aMetal) + sky * (diffuseColor.rgb + 0.04 + rim * 0.4 * (1.0 - aRough)); }`;

/** Sky light for the plainer lighting below: what the sky picture gives the full one, from above and from below. */
const skyUp = { value: new Color(0.0, 0.0, 0.0) };
const skyDown = { value: new Color(0.0, 0.0, 0.0) };

/**
 * The full lighting (reflections and all) is only for the one you're stood by:
 * it costs several times the plain sort, and from NEAR on nobody can tell, as
 * the sky's light and a sheen are put back in by hand.
 */
function material(live: Live, lv: number): MeshStandardMaterial | MeshLambertMaterial {
  const m = lv === 0 ? new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 }) : new MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uMove: live.move, uState: live.state, uLamps: live.lamps, uA: live.a, uB: live.b, uC: live.c, uPattern: live.pattern, uWear: wear, uNight: nightly, uSkyUp: skyUp, uSkyDown: skyDown,
      uCol: { value: COLOURS }, uHow: { value: HOW },
    });
    sh.vertexShader = `${VERTEX}\n varying float vId;\n${sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = hub.w > 3.5 && hub.w < 4.5 ? objectNormal : moved(objectNormal, 0.0);')
      .replace('#include <begin_vertex>', `
        vec3 transformed = moved(position, 1.0);
        if (uState.z > 0.0 && hub.w < 0.5) {
          // Both faces of a panel go the same way, so nothing's torn open.
          vec3 e = position + uLamps.w * 4.0; vec3 c = vec3(sin(e.z * 2.1 + e.y * 1.7), sin(e.x * 2.6 + e.z * 1.5 + 1.0) - 0.45, sin(e.x * 1.9 + e.y * 2.4 + 2.0));
          transformed += c * c * c * uState.z * vec3(0.09, 0.1, 0.09) * smoothstep(0.35, 0.8, position.y);
        }
        int id = int(made + 0.5); vId = made; vKit = kit; vHow = uHow[id]; vAt = position; vFace = normal;
        vPainted = made < 1.5 || made > 17.5 && made < 18.5 ? 1.0 : 0.0; vMade = uCol[id] * (vPainted > 0.5 ? uA : vec3(1.0));`)}`;
    sh.fragmentShader = `varying float vId; float vMadeId() { return vId; }\n${PIXEL}\n${sh.fragmentShader
      .replace('#include <color_fragment>', SURFACE(lv))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = aRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = aMetal;')
      .replace('#include <normal_fragment_maps>', lv === 0 ? `
        {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          vec3 g = sign(det) * (dFdx(aBump) * r1 + dFdy(aBump) * r2); float nearby = smoothstep(9.0, 3.0, vViewPosition.z);
          normal = normalize(abs(det) * normal - g * nearby * 1.6);
        }` : '')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = aGlow;')
      .replace('#include <aomap_fragment>', `${lv ? SHEEN : ''} reflectedLight.indirectDiffuse *= aSky; reflectedLight.indirectSpecular *= aSky * aSky; reflectedLight.directDiffuse *= mix(0.35, 1.0, smoothstep(0.0, 0.45, aSky)); reflectedLight.directSpecular *= smoothstep(0.1, 0.6, aSky);`)}`;
  };
  m.customProgramCacheKey = () => `army${lv}`;
  if (m instanceof MeshStandardMaterial) {
    all.add(m);
    light(m);
  }
  return m;
}

/** See-through windows: only close up. */
const CLEAR_GLASS = new MeshStandardMaterial({ color: 0x10171a, roughness: 0.06, metalness: 0.5, transparent: true, opacity: 0.4, depthWrite: false });
all.add(CLEAR_GLASS);

/**
 * One vehicle's looks: its body with the wheels on, any turret and other
 * moving pieces by themselves, and the knobs to move, light and burn it.
 */
export class ArmyVehicle {
  readonly body = new Group();
  readonly pieces = new Map<string, Group>();
  readonly live = new Live();
  private readonly mats: (MeshStandardMaterial | MeshLambertMaterial)[];
  private readonly model: Model;

  constructor(readonly id: string, paint: number, /** Wheels left off, to hang on the suspension. */ readonly loose = false) {
    const m = (this.model = models.get(id)!);
    this.mats = [0, 1, 2].map((lv) => material(this.live, lv));
    this.paint(liveryOf(id, paint));
    this.live.lamps.value.set(0, 0, m.head.info.pitch ?? 0.15, ((paint & 3) * 0.618) % 1);
    this.body.add(this.levels('hull', !loose || !m.head.places.some((p) => p[4] < 3)));
    for (const name of new Set(m.head.meshes.map(([n]) => n.replace('+glass', '')))) {
      if (name === 'hull' || m.head.places.some((p) => p[0] === name) || m.head.tracks.some((t) => t[0] === name)) continue;
      const g = new Group();
      g.name = name;
      // It turns about its pivot, whatever shape it is.
      const at = this.pivot(name);
      g.position.set(...at);
      const shape = this.levels(name, false);
      shape.position.set(-at[0], -at[1], -at[2]);
      g.add(shape);
      this.pieces.set(name, g);
      if (name === 'radar') radars.add(g);
    }
    // A turret is handed over by itself (it can be blown off); everything else rides on what it's fixed to.
    for (const [name, g] of this.pieces) {
      const on = m.head.info.on?.[name];
      if (on) {
        const under = this.pivot(on);
        g.position.set(g.position.x - under[0], g.position.y - under[1], g.position.z - under[2]);
        this.pieces.get(on)!.add(g);
      } else if (name !== 'turret') this.body.add(g);
    }
    this.body.userData.army = this;
    this.body.traverse((o) => (o.userData.army = this));
    for (const g of this.pieces.values()) g.traverse((o) => (o.userData.army = this));
  }

  /** Is there an inside to look round, sat in it? */
  get inside(): boolean {
    return !!this.model.head.info.inside;
  }

  /** Where a piece turns (vehicle coordinates). */
  pivot(name: string): [number, number, number] {
    return this.model.head.info.pivots?.[name] ?? [0, 0, 0];
  }

  /** On tracks? */
  get tracked(): boolean {
    return this.model.head.tracks.length > 0;
  }

  /** The wheels by themselves, hubs at their middles. */
  wheels(): { obj: Object3D; x: number; y: number; z: number; steers: boolean }[] {
    return this.model.head.places
      .filter((p) => p[4] < 3)
      .map(([name, x, y, z, kind, flip]) => {
        const w = this.levels(name, false);
        if (flip) w.rotation.y = Math.PI;
        const obj = new Group();
        obj.add(w);
        obj.traverse((o) => (o.userData.army = this));
        return { obj, x, y, z, steers: kind === 2 };
      });
  }

  private levels(piece: string, rolling: boolean): LOD {
    const m = this.model;
    const lod = new LOD();
    const shape = (lv: number): BufferGeometry => geometry(m, piece, lv, rolling) ?? geometry(m, piece, lv ? 1 : 2, rolling) ?? new BufferGeometry();
    const mid = new Mesh(shape(1), this.mats[1]);
    const far = new Mesh(shape(2), this.mats[2]);
    // Until the detailed shape has come, the middle one stands in.
    const near = new Mesh(m.near === 'yes' ? shape(0) : mid.geometry, m.near === 'yes' ? this.mats[0] : this.mats[1]);
    const arrive = (): void => {
      near.geometry = shape(0);
      near.material = this.mats[0]!;
      const pane = geometry(m, `${piece}+glass`, 0, false);
      if (pane) {
        const g = new Mesh(pane, CLEAR_GLASS);
        g.renderOrder = 2;
        near.add(g);
      }
    };
    if (m.near === 'yes') arrive();
    else m.waiting.push(arrive);
    lod.addLevel(near, 0, 0.06);
    lod.addLevel(mid, this.loose || this.id === 'gunship' || this.id === 'lifter' ? NEAR : NEAR_PARKED, 0.06);
    lod.addLevel(far, MIDDLE, 0.06);
    if (m.near !== 'yes') {
      mid.onBeforeRender = near.onBeforeRender = () => {
        if (m.near === 'no') fetchNear(this.id, m);
      };
      far.onBeforeRender = (_r, _s, cam) => {
        if (m.near === 'no' && far.matrixWorld.elements[12] !== undefined && Math.hypot(cam.matrixWorld.elements[12]! - far.matrixWorld.elements[12]!, cam.matrixWorld.elements[14]! - far.matrixWorld.elements[14]!) < FETCH) fetchNear(this.id, m);
      };
    }
    // The lightest one casts the shadow at any distance.
    const shadow = new Mesh(far.geometry, this.mats[2]);
    shadow.castShadow = true;
    shadow.layers.set(SHADOW_LAYER);
    lod.add(shadow);
    return lod;
  }

  paint(l: Livery): void {
    this.live.a.value.setHex(l.colours[0], SRGBColorSpace);
    this.live.b.value.setHex(l.colours[1], SRGBColorSpace);
    this.live.c.value.setHex(l.colours[2], SRGBColorSpace);
    this.live.pattern.value.set(l.pattern, 0);
  }

  /** Move it on `metres` (its wheels' radius `r`), the front wheels turned `steer` (rad, + left), turning by `yaw` (rad, + right) with tracks `half` m out. */
  drive(metres: number, r: number, steer: number, yaw = 0, half = 1.5): void {
    const v = this.live.move.value;
    v.x = (v.x - metres / (r || 0.4)) % (Math.PI * 2);
    v.y = steer;
    v.z = (v.z + metres + yaw * half) % 1000;
    v.w = (v.w + metres - yaw * half) % 1000;
  }

  /** A bulldozer's blade lifted (0–1). */
  raise(k: number): void {
    const blade = this.pieces.get('blade');
    if (blade) blade.rotation.x = k * 0.42;
  }

  lamps(head: number, tail: number): void {
    this.live.lamps.value.x = head;
    this.live.lamps.value.y = tail;
  }

  /** The gun's recoil (m) and elevation (rad, + up). */
  gun(kick: number, up: number): void {
    this.live.state.value.x = kick;
    this.live.state.value.y = up;
  }

  /** How knocked about: 0 fine, up to 1 burning, 2 a burnt-out wreck. */
  hurt(k: number): void {
    this.live.state.value.w = k;
    // Thick armour burns black but hardly bends.
    this.live.state.value.z = Math.min(1, k * 1.2) * (THICK.has(this.id) ? 0.22 : 0.9);
  }

  dispose(): void {
    const r = this.pieces.get('radar');
    if (r) radars.delete(r);
    for (const m of this.mats) {
      if (m instanceof MeshStandardMaterial) all.delete(m);
      m.dispose();
    }
  }
}

/** Armour too thick to crumple. */
const THICK = new Set(['tank', 'apc', 'mrap', 'flak', 'dozer']);

/** Every radar on the map, and one turn of them all on by `dt` seconds. */
const radars = new Set<Group>();
export function turnRadars(dt: number): void {
  for (const r of radars) {
    if (!r.parent?.visible || armyOf(r.children[0])?.live.state.value.w === 2) continue;
    r.rotation.y = (r.rotation.y - dt * 1.9) % (Math.PI * 2);
    r.updateMatrixWorld();
  }
}

/** Its headlamps and tail lamps, 0–1 (for anything drawn some other way, nothing). */
export function armyLamps(o: Object3D, head: number, tail: number): void {
  (armyOf(o) ?? armyOf(o.children.find((c) => c.userData.army)))?.lamps(head, tail);
}
export const armyOf = (o: Object3D | null | undefined): ArmyVehicle | undefined => o?.userData.army as ArmyVehicle | undefined;
/** Has the detailed version of this one arrived? */
export const nearReady = (id: string): boolean => models.get(id)?.near === 'yes';
