import {
  Bone, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, FrontSide, Matrix4, MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh, Sphere, Sprite, SpriteMaterial, Texture, Vector3,
} from 'three';
import { P } from './humanoid';
import { SHADOW_LAYER } from '../world/sky';

/**
 * The special forces soldier's body: one sculpted mesh (public/models/
 * operator.bin, and recon.bin and arctic.bin for the others: a detailed version and a light one for further away) that
 * bends with the same joints as everyone else, plus wrists (so the gloves can
 * turn to hold whatever they're holding), a trigger finger and ankles. Everything is drawn
 * in one go: each vertex carries its material's colours, and the shader works
 * out the cloth, webbing, leather and so on from that, so there are no textures.
 */

/** Which body part each bone follows. After them come the hands, the trigger finger and the feet, which are worked out. */
const FOLLOWS = [P.pelvis, P.torso, P.head, P.armUL, P.armLL, P.armUR, P.armLR, P.legUL, P.legLL, P.legUR, P.legLR] as const;
const HANDS = FOLLOWS.length;
const FINGER = HANDS + 2;
const FEET = HANDS + 3;
export const BONES = HANDS + 5;
/** Elbow to wrist (m). */
export const WRIST = 0.265;

/** Points on the gun (its model space) the hand bones hold: left foregrip, right pistol grip. */
const HOLD = [new Vector3(-0.004, -0.045, -0.34), new Vector3(0.002, -0.07, 0.078)] as const;
const FOREARM_END = new Vector3(0, -WRIST, 0);

type Kind = 'plain' | 'weave' | 'camo';
/**
 * colour, worn-edge colour, roughness, metalness, how much the edges show wear,
 * surface. Order matches the file. The kit is picked out from the clothes on
 * purpose: black vest and gloves over grey camo, olive pouches and headset,
 * tan straps' edges and patches, so he reads as a man in gear and not one dark shape.
 */
type Look = readonly [number, number, number, number, number, Kind][];
const SOLDIER: Look = [
  [0x515457, 0x707478, 0.93, 0, 0.2, 'camo'], // shirt
  [0x484b4d, 0x686c70, 0.93, 0, 0.2, 'camo'], // trousers
  [0x101214, 0x3e4349, 0.9, 0, 0.45, 'weave'], // plate carrier
  [0x3f4534, 0x7a8066, 0.9, 0, 0.4, 'weave'], // pouches
  [0x0c0d0f, 0x3a3e43, 0.8, 0, 0.35, 'weave'], // straps
  [0x24282c, 0x767d84, 0.55, 0, 0.6, 'plain'], // helmet
  [0x08090a, 0x43474c, 0.38, 0, 0.5, 'plain'], // plastic
  [0x4a4e53, 0xc2c6ca, 0.3, 0.85, 0.6, 'plain'], // metal
  [0x0b0c0e, 0x2c3035, 0.92, 0, 0.3, 'weave'], // mask
  [0x0d0e10, 0x44494e, 0.62, 0, 0.45, 'plain'], // gloves
  [0x5b636b, 0x8b939b, 0.88, 0, 0.35, 'weave'], // glove backs
  [0x5a4a37, 0x92805f, 0.75, 0, 0.5, 'plain'], // boots
  [0x0b0b0b, 0x35332f, 0.92, 0, 0.5, 'plain'], // soles
  [0xb98062, 0xc99074, 0.55, 0, 0.2, 'plain'], // skin
  [0x040506, 0x040506, 0.05, 0.25, 0, 'plain'], // glasses
  [0x18c07a, 0x18c07a, 0.05, 0.3, 0, 'plain'], // night vision lenses
  [0x4a5138, 0x858c6c, 0.55, 0, 0.45, 'plain'], // headset
  [0x8a7a58, 0xb5a582, 0.92, 0, 0.3, 'weave'], // patches
];
/** The same list for the arctic soldier: snow camo, grey webbing, and his own things where he has no such part (fur, goggles, rope). */
const ARCTIC: Look = [
  [0xdfe4e8, 0xf4f6f8, 0.95, 0, 0.12, 'camo'], // over-smock, hood
  [0xd3d9de, 0xeef1f4, 0.95, 0, 0.12, 'camo'], // trousers
  [0x555c62, 0x9aa1a7, 0.92, 0, 0.35, 'weave'], // plate carrier
  [0x6b7379, 0xadb4b9, 0.92, 0, 0.35, 'weave'], // pouches
  [0x2b3035, 0x6f767c, 0.86, 0, 0.35, 'weave'], // straps
  [0xd9dee2, 0xf4f6f8, 0.95, 0, 0.12, 'camo'], // helmet cover
  [0x15181b, 0x5a6066, 0.45, 0, 0.5, 'plain'], // plastic
  [0x5c6268, 0xd0d4d8, 0.32, 0.85, 0.6, 'plain'], // metal
  [0x23282d, 0x565d64, 0.94, 0, 0.3, 'weave'], // knitted balaclava
  [0x23272b, 0x646b72, 0.75, 0, 0.4, 'plain'], // gloves
  [0xaab1b7, 0xd6dade, 0.9, 0, 0.3, 'weave'], // glove backs
  [0x4a5157, 0x9a9f9f, 0.78, 0, 0.5, 'plain'], // boots
  [0x141617, 0x55585a, 0.92, 0, 0.5, 'plain'], // soles
  [0xb34a1c, 0xe08a52, 0.85, 0, 0.3, 'weave'], // rope
  [0x7a6a57, 0xfff2df, 1.0, 0, 0.85, 'plain'], // fur
  [0xd8720a, 0xd8720a, 0.05, 0.75, 0, 'plain'], // goggle lens
  [0x101316, 0x50565c, 0.5, 0, 0.4, 'plain'], // goggle frame, axe shaft
  [0x767d82, 0xa8aeb2, 0.92, 0, 0.3, 'weave'], // patches
];
/** The sculpted soldiers. They share one skeleton, so only the mesh and its colours differ. */
/** What differs for the recon soldier: dry-country camo, tan kit, black motocross-style goggles. */
const RECON_KIT: Record<number, Look[number]> = {
  0: [0xa39270, 0xc0b190, 0.95, 0, 0.15, 'camo'], // shirt
  1: [0x9a8a69, 0xbcad8c, 0.95, 0, 0.15, 'camo'], // trousers
  2: [0x564b38, 0x8f8265, 0.9, 0, 0.45, 'weave'], // plate carrier
  3: [0x6c6048, 0xa1916f, 0.9, 0, 0.45, 'weave'], // pouches
  4: [0x2c261c, 0x6c5f47, 0.85, 0, 0.35, 'weave'], // straps
  5: [0xa39270, 0xc0b190, 0.95, 0, 0.15, 'camo'], // helmet cover
  6: [0x0b0c0e, 0x3c4045, 0.45, 0, 0.35, 'plain'], // plastic
  8: [0x2f2c26, 0x5e584b, 0.93, 0, 0.3, 'weave'], // mask
  9: [0x2b261f, 0x6e6350, 0.65, 0, 0.45, 'plain'], // gloves
  10: [0x8a7853, 0xb7a67e, 0.9, 0, 0.35, 'weave'], // glove backs
  11: [0x6b5537, 0xa58e64, 0.75, 0, 0.5, 'plain'], // boots
  14: [0x07080a, 0x07080a, 0.05, 0.35, 0, 'plain'], // goggle lens
  15: [0x0a6a48, 0x0a6a48, 0.04, 0.35, 0, 'plain'], // night vision lenses
  17: [0x6d7257, 0x9ba083, 0.95, 0, 0.25, 'weave'], // patches and scarf
};
const RECON: Look = [
  ...SOLDIER.map((l, i) => RECON_KIT[i] ?? l),
  // His Union Jack patch: blue, white, red.
  [0x14275f, 0x14275f, 0.9, 0, 0, 'weave'],
  [0xe6e2d8, 0xe6e2d8, 0.9, 0, 0, 'weave'],
  [0xb51b26, 0xb51b26, 0.9, 0, 0, 'weave'],
  [0x6f6450, 0x6f6450, 0.36, 0.35, 0, 'plain'], // zip teeth
];
export type Sculpt = 'operator' | 'recon' | 'arctic';
const FILES: Record<Sculpt, Look> = { operator: SOLDIER, recon: RECON, arctic: ARCTIC };
/** He's drawn this much bigger than his skeleton, with whatever he's holding: a grown man's head looks small beside the townspeople's, and made him look short. */
export const OPERATOR_SIZE = 1.09;
/** `out` = that enlargement about `base` (his feet, or his seat). */
export function enlarge(base: Vector3, out: Matrix4): Matrix4 {
  const k = 1 - OPERATOR_SIZE;
  return out.makeScale(OPERATOR_SIZE, OPERATOR_SIZE, OPERATOR_SIZE).setPosition(base.x * k, base.y * k, base.z * k);
}
const KIND: Record<Kind, number> = { plain: 0, weave: 1, camo: 2 };

const VERTEX = `
attribute vec4 mark;
attribute vec4 tint;
attribute vec4 worn;
attribute vec4 surf;
varying vec3 vRest; varying vec3 vCol; varying vec3 vEdge; varying vec4 vSurf; varying vec3 vMark; varying float vUp;
#ifdef CUT
attribute float side; varying float vSide;
#endif
`;
const FRAGMENT = `
varying vec3 vRest; varying vec3 vCol; varying vec3 vEdge; varying vec4 vSurf; varying vec3 vMark; varying float vUp;
#ifdef CUT
varying float vSide;
#endif
float oHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float oNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(oHash(i), oHash(i + vec3(1, 0, 0)), f.x), mix(oHash(i + vec3(0, 1, 0)), oHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(oHash(i + vec3(0, 0, 1)), oHash(i + vec3(1, 0, 1)), f.x), mix(oHash(i + vec3(0, 1, 1)), oHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;

let env: Texture | null = null;
let level = 1;
const materials: MeshStandardMaterial[] = [];

function makeMaterial(kind: Sculpt, cut: boolean): MeshStandardMaterial {
  const snow = kind === 'arctic';
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, side: cut ? DoubleSide : FrontSide });
  if (cut) m.defines = { ...m.defines, CUT: '' };
  if (snow) m.defines = { ...m.defines, SNOW: '' };
  if (kind === 'recon') m.defines = { ...m.defines, DRY: '' };
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = VERTEX + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRest = position; vCol = tint.rgb * tint.rgb; vEdge = worn.rgb * worn.rgb; vSurf = vec4(surf.xyz, surf.w * 2.0); vMark = mark.xyz; vUp = normal.y;
      #ifdef CUT
      vSide = side;
      #endif`);
    sh.fragmentShader = FRAGMENT + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef CUT
        if (vSide < 0.0) discard;
        #endif
        float oPx = length(fwidth(vRest));
        float oBig = oNoise(vRest * 26.0) * 0.6 + oNoise(vRest * 61.0) * 0.4;
        float oMid = oNoise(vRest * 170.0);
        vec3 oCol = vCol;
        if (vSurf.w > 1.5) {
          float cA = oNoise(vRest * 15.0 + 3.0) * 0.62 + oNoise(vRest * 37.0) * 0.38;
          float cB = oNoise(vRest * 18.0 + 40.0) * 0.62 + oNoise(vRest * 44.0 + 9.0) * 0.38;
          float w = oPx * 14.0 + 0.012;
          #ifdef SNOW
          oCol = mix(oCol, vCol * vec3(0.42, 0.46, 0.5), smoothstep(0.575, 0.575 + w, cA));
          oCol = mix(oCol, vCol * vec3(0.13, 0.15, 0.17), smoothstep(0.665, 0.665 + w, cB));
          oCol *= 0.9 + 0.16 * oBig;
          #elif defined(DRY)
          // Four crisp colours in flat, broken bands.
          vec3 oS = vRest * vec3(1.0, 1.75, 1.0);
          float e = oPx * 22.0 + 0.008;
          float b1 = oNoise(oS * 21.0) * 0.6 + oNoise(oS * 52.0 + 5.0) * 0.4;
          float b2 = oNoise(oS * 24.0 + 31.0) * 0.6 + oNoise(oS * 60.0 + 11.0) * 0.4;
          float b3 = oNoise(oS * 33.0 + 71.0) * 0.55 + oNoise(oS * 85.0 + 3.0) * 0.45;
          oCol = mix(oCol, vec3(0.105, 0.125, 0.055), smoothstep(0.5, 0.5 + e, b1));
          oCol = mix(oCol, vec3(0.115, 0.062, 0.03), smoothstep(0.575, 0.575 + e, b2));
          oCol = mix(oCol, vec3(0.5, 0.43, 0.29), smoothstep(0.655, 0.655 + e, b3));
          oCol *= 0.88 + 0.24 * oBig;
          #else
          oCol = mix(oCol, vCol * 0.42, smoothstep(0.5, 0.5 + w, cA));
          oCol = mix(oCol, vCol * 0.1, smoothstep(0.585, 0.585 + w, cB));
          oCol *= 0.8 + 0.4 * oBig;
          #endif
        } else if (vSurf.z > 0.0) oCol *= 0.8 + 0.4 * oBig;
        float oWear = smoothstep(0.14, 0.62, vMark.y + (oMid - 0.5) * 0.3) * vSurf.z;
        oCol = mix(oCol, vEdge, oWear);
        oCol *= mix(1.0, 0.5, smoothstep(0.05, 0.7, vMark.z)) * mix(0.16, 1.0, vMark.x);
        #ifdef SNOW
        // Frost: caught on whatever faces up, and caked round the boots.
        if (vSurf.z > 0.0 && vSurf.z < 0.8) {
          float oFrost = max(smoothstep(0.35, 0.95, vUp) * smoothstep(0.45, 1.0, oBig + 0.25 * oMid), smoothstep(0.1, 0.02, vRest.y + (oBig - 0.5) * 0.12) * 0.6) * (0.75 + 0.25 * oMid);
          oCol = mix(oCol, vec3(0.8, 0.86, 0.92), oFrost * 0.7);
        }
        #endif
        diffuseColor.rgb = oCol;
        #ifdef CUT
        if (!gl_FrontFacing) diffuseColor.rgb = mix(vec3(0.2, 0.008, 0.008), vec3(0.34, 0.03, 0.025), oMid);
        #endif`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurf.x + (vSurf.z > 0.0 ? (oMid - 0.5) * 0.2 : 0.0), 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (vSurf.w > 0.5 && oPx < 0.0016) {
          vec3 oU = vRest * 3500.0;
          float oH = (sin(oU.x) * sin(oU.y) + sin(oU.y) * sin(oU.z) + sin(oU.z) * sin(oU.x)) * 0.00011 * clamp(1.6 - oPx * 1000.0, 0.0, 1.0);
          vec3 oX = dFdx(-vViewPosition); vec3 oY = dFdy(-vViewPosition);
          vec3 oR = cross(oY, normal); vec3 oS = cross(normal, oX);
          float oD = dot(oX, oR) * faceDirection;
          normal = normalize(abs(oD) * normal - sign(oD) * (dFdx(oH) * oR + dFdy(oH) * oS));
        }`)
      // Cloth and webbing hardly shine: the usual sheen laid a grey haze over everything dark.
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularColor *= mix(1.0, 0.22, smoothstep(0.35, 0.8, vSurf.x) * (1.0 - vSurf.y));`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vMark.x; reflectedLight.indirectSpecular *= vMark.x * vMark.x;');
  };
  m.customProgramCacheKey = () => (cut ? `${kind}-cut` : kind);
  materials.push(m);
  light(m);
  return m;
}

function light(m: MeshStandardMaterial): void {
  if (m.envMap !== env) m.needsUpdate = true;
  m.envMap = env;
  m.envMapIntensity = 0.32 * level;
}

/** Give another material the soldiers' reflections, kept in step with day and night. */
export function followOperatorLight(m: MeshStandardMaterial): void {
  materials.push(m);
  light(m);
}

/** Reflections (as the guns have), turned down at night. */
export function setOperatorLight(tex: Texture, k: number): void {
  env = tex;
  level = k;
  materials.forEach(light);
}

const inverses: Matrix4[] = [];
/** The hand bones on their forearms when they're not holding a gun: a loose fist. */
const rest: Matrix4[] = [];
/** Each wrist in its hand's own frame. */
const wrists = [new Vector3(), new Vector3()] as const;
/** The feet on their shins. */
const feet = [new Matrix4(), new Matrix4()] as const;
/** The trigger finger curled in with the others. */
const curled = new Matrix4();
const CURL = -1.45;
/** Added to a vertex's material number if it's part of the rucksack. Those triangles are last in the file. */
const BAG = 32;
const LOOKS = ['tint', 'worn', 'surf'] as const;
interface Loaded {
  detailed: BufferGeometry;
  simple: BufferGeometry;
  /** The same two without his rucksack. */
  detailedOff: BufferGeometry;
  simpleOff: BufferGeometry;
  whole: MeshStandardMaterial;
  halved: MeshStandardMaterial;
}
const loaded: Partial<Record<Sculpt, Loaded>> = {};
const asked: Partial<Record<Sculpt, Promise<void>>> = {};

/** Is this soldier's model here? The first time anyone asks for one that isn't, it starts loading. */
export function operatorReady(kind?: Sculpt): kind is Sculpt {
  if (!kind) return false;
  if (loaded[kind]) return true;
  void loadOperatorModel(kind);
  return false;
}

function read(buf: ArrayBuffer, at: number, look: Look): BufferGeometry {
  const [n, k] = new Uint32Array(buf, at, 2) as unknown as [number, number];
  const g = new BufferGeometry();
  let o = at + 8;
  const packed = new Int16Array(buf, o, n * 4);
  const position = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) position[i * 3 + j] = packed[i * 4 + j]! / 16000;
  o += n * 8;
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(new Int8Array(buf, o, n * 4), 4, true));
  const mark = new Uint8Array(buf, o + n * 4, n * 4);
  g.setAttribute('mark', new BufferAttribute(mark, 4, true));
  // Each vertex carries its own colours rather than looking them up by number on the graphics card, which not every browser gets right.
  const table = look.map((l) => {
    const root = (c: number) => new Color(c).toArray().map((x) => Math.round(Math.sqrt(x) * 255));
    return { tint: [...root(l[0]), 255], worn: [...root(l[1]), 255], surf: [l[2] * 255, l[3] * 255, l[4] * 255, (KIND[l[5]] / 2) * 255].map(Math.round) };
  });
  for (const name of LOOKS) {
    const a = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) a.set(table[mark[i * 4 + 3]! % BAG]![name], i * 4);
    g.setAttribute(name, new BufferAttribute(a, 4, true));
  }
  g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(buf, o + n * 8, n * 4), 4));
  g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(buf, o + n * 12, n * 4), 4, true));
  g.setIndex(new BufferAttribute(new Uint16Array(buf, o + n * 16, k), 1));
  return g;
}

/** The same model with his rucksack off (itself, if he hasn't got one). */
function bagless(g: BufferGeometry): BufferGeometry {
  const mark = g.getAttribute('mark').array;
  const index = g.index!.array;
  let n = index.length;
  while (n > 0 && mark[index[n - 1]! * 4 + 3]! >= BAG) n -= 3;
  if (n === index.length) return g;
  const b = new BufferGeometry();
  for (const name in g.attributes) b.setAttribute(name, g.attributes[name]!);
  b.setIndex(g.index);
  b.setDrawRange(0, n);
  return b;
}

/** Load a soldier's model, once (at boot for the ones in use). Until it's here, or if it fails, he's drawn from simple shapes. */
export function loadOperatorModel(kind: Sculpt): Promise<void> {
  return (asked[kind] ??= load(kind));
}

async function load(kind: Sculpt): Promise<void> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}models/${kind}.bin`);
    if (!res.ok) throw new Error(`${res.status}`);
    const buf = await res.arrayBuffer();
    const first = new Uint32Array(buf, 0, 1)[0]!;
    const f = new Float32Array(buf, 8, (BONES + 2) * 16 + 16);
    if (!inverses.length) {
      for (let i = 0; i < BONES + 2; i++) (i < BONES ? inverses : rest).push(new Matrix4().fromArray(f, i * 16));
      const pts = [0, 1, 2, 3].map((i) => new Vector3().fromArray(f, (BONES + 2) * 16 + i * 4));
      wrists[0].copy(pts[0]!);
      wrists[1].copy(pts[1]!);
      curled.makeRotationAxis(pts[3]!, CURL).setPosition(pts[2]!).multiply(new Matrix4().makeTranslation(pts[2]!.clone().negate()));
      feet.forEach((foot, i) => foot.copy(inverses[8 + i * 2]!).multiply(new Matrix4().copy(inverses[FEET + i]!).invert()));
    }
    const start = 8 + f.byteLength;
    const detailed = read(buf, start, FILES[kind]);
    const simple = read(buf, start + first, FILES[kind]);
    loaded[kind] = {
      detailed,
      simple,
      detailedOff: bagless(detailed),
      simpleOff: bagless(simple),
      whole: makeMaterial(kind, false),
      halved: makeMaterial(kind, true),
    };
  } catch (e) {
    console.warn(`${kind} model failed to load; using the simple one`, e);
  }
}

const q = new Quaternion();
const turn = new Quaternion();
const v = new Vector3();
const axis = new Vector3();
const m = new Matrix4();
/** Palm up under a handguard instead of round a foregrip. */
const CRADLE = new Quaternion().setFromRotationMatrix(
  // Maps the foregrip hold's palm side (−X), fingers (−Z) and wrist-to-little-finger axis (−Y) to below, across to the right, and back along the gun.
  new Matrix4().makeRotationY(0.6).multiply(new Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(0, 0, -1), new Vector3(-1, 0, 0))),
);

/** A hand resting on its forearm (`lower`), closed in a fist. `s`: 0 left, 1 right. */
export function restHand(s: 0 | 1, lower: Matrix4, out: Matrix4): Matrix4 {
  return out.multiplyMatrices(lower, rest[s] ?? m.identity());
}

/** Turn a hand to hold the gun at `gun` (position to follow, see wristFor and joinHand). `under`: the left hand cradles the handguard. */
export function gunHand(gun: Matrix4, under: boolean, out: Matrix4): Matrix4 {
  q.setFromRotationMatrix(gun);
  if (under) q.multiply(CRADLE);
  return out.makeRotationFromQuaternion(q);
}

/** Turn a hand as little as possible from how it rests on `lower` to close round a handle running along `along` (world). */
export function handleHand(s: 0 | 1, lower: Matrix4, along: Vector3, out: Matrix4): Matrix4 {
  restHand(s, lower, m);
  q.setFromRotationMatrix(m);
  axis.set(0, -1, 0).applyQuaternion(q);
  v.copy(along).normalize();
  if (axis.dot(v) < 0) v.negate();
  q.premultiply(turn.setFromUnitVectors(axis, v));
  return out.makeRotationFromQuaternion(q);
}

/** Where the wrist must be (world) for a hand turned like `hand` to be gripping `at`. */
export function wristFor(s: 0 | 1, hand: Matrix4, at: Vector3, out: Vector3): Vector3 {
  return out.copy(wrists[s]).sub(HOLD[s]).transformDirection(hand).multiplyScalar(wrists[s].distanceTo(HOLD[s])).add(at);
}

/** Join a turned hand onto the end of its forearm. */
export function joinHand(s: 0 | 1, lower: Matrix4, hand: Matrix4): void {
  hand.setPosition(0, 0, 0);
  v.copy(wrists[s]).applyMatrix4(hand);
  axis.copy(FOREARM_END).applyMatrix4(lower);
  hand.setPosition(axis.sub(v));
}

/** How he's holding himself: `trigger`, the first finger along the trigger guard; `limp`, the feet hang loose. */
export interface Manner {
  trigger?: boolean;
  limp?: boolean;
  /** Sat in a vehicle: any rucksack is off his back, or it would be through the seat. */
  seated?: boolean;
  /** How each foot is tipped (rad, toe down is minus); left out, the soles are kept level. */
  toes?: readonly [number, number] | null;
  /** The enlargement to draw him with (see enlarge); left out, it's worked out from where the lowest part of him is. */
  grown?: Matrix4;
}

/** Every bone's place (world) in this pose. */
const low = new Vector3();
const big = new Matrix4();
function grownFrom(frames: readonly Matrix4[]): Matrix4 {
  low.setFromMatrixPosition(frames[P.pelvis]!);
  let y = low.y - 0.08;
  for (const p of [P.torso, P.head, P.armLL, P.armLR, P.legLL, P.legLR]) y = Math.min(y, frames[p]!.elements[13]! - 0.08);
  for (const p of [P.legLL, P.legLR]) y = Math.min(y, v.set(0, -0.405, 0).applyMatrix4(frames[p]!).y - 0.065);
  low.y = y;
  return enlarge(low, big);
}

/** Where each bone goes (world) for somebody in this pose. */
export function placeBones(frames: readonly Matrix4[], hands: readonly [Matrix4, Matrix4], how: Manner, out: readonly Matrix4[]): void {
  FOLLOWS.forEach((p, i) => out[i]!.copy(frames[p]!));
  hands.forEach((h, i) => out[HANDS + i]!.copy(h));
  out[FINGER]!.copy(hands[1]);
  if (!how.trigger) out[FINGER]!.multiply(curled);
  feet.forEach((foot, i) => {
    const shin = frames[i ? P.legLR : P.legLL]!;
    // Keep the sole level while the shin is anywhere near upright; otherwise the toes point.
    const e = shin.elements;
    const y = e[5]!;
    const level = Math.max(-0.7, Math.min(0.5, Math.atan2(e[9]!, y)));
    const k = Math.max(0, Math.min(1, (y - 0.1) / 0.45));
    const bend = how.limp ? -0.35 : how.toes ? Math.max(-0.95, Math.min(0.6, Math.atan2(e[9]!, y) + how.toes[i]!)) : -0.75 * (1 - k) + level * k;
    out[FEET + i]!.copy(shin).multiply(foot).multiply(m.makeRotationX(bend));
  });
  const grown = how.grown ?? grownFrom(frames);
  for (const o of out) o.premultiply(grown);
}

let fog: DataTexture | null = null;
/** A soft round blur, for breath. */
function fogTexture(): DataTexture {
  if (fog) return fog;
  const n = 32;
  const px = new Uint8Array(n * n * 4).fill(255);
  for (let i = 0; i < n * n; i++) px[i * 4 + 3] = 255 * Math.max(0, 1 - Math.hypot((i % n) - 15.5, Math.floor(i / n) - 15.5) / 15.5) ** 2;
  fog = new DataTexture(px, n, n);
  fog.needsUpdate = true;
  return fog;
}

/** Seconds between breaths, and how long each hangs in the air. */
const BREATH = 3.1;
const HANG = 1.5;
/** The arctic soldier's breath: a puff in front of his mask every few seconds, left hanging where he breathed it. */
class Breath {
  readonly sprite = new Sprite(new SpriteMaterial({ map: fogTexture(), transparent: true, depthWrite: false, opacity: 0 }));
  private readonly from = new Vector3();
  private readonly drift = new Vector3();
  private last = -1;

  constructor() {
    this.sprite.raycast = () => {};
    this.sprite.visible = false;
  }

  update(head: Matrix4, on: boolean): void {
    const t = performance.now() / 1000;
    const n = Math.floor(t / BREATH);
    if (n !== this.last) {
      this.last = n;
      this.from.set(0, 0.09, -0.17).applyMatrix4(head);
      this.drift.set(0, -0.15, -1).transformDirection(head);
    }
    const k = (t - n * BREATH) / HANG;
    this.sprite.visible = on && k < 1;
    if (!this.sprite.visible) return;
    this.sprite.position.copy(this.from).addScaledVector(this.drift, 0.3 * Math.sqrt(k));
    this.sprite.position.y += 0.08 * k * k;
    this.sprite.scale.setScalar(0.1 + 0.3 * Math.sqrt(k));
    this.sprite.material.opacity = 0.75 * Math.min(1, k * 8) * (1 - k) * (0.3 + 0.7 * level);
  }
}

/** One soldier's body in the scene. */
export class OperatorBody {
  readonly mesh: SkinnedMesh;
  /** Casts the shadow, always from the light model: the outline's the same. */
  readonly shadow: SkinnedMesh;
  private readonly bones = Array.from({ length: BONES }, () => new Bone());
  private readonly places = this.bones.map((b) => b.matrixWorld);
  private breath: Breath | null = null;
  private limp = false;
  private seated = false;

  constructor(geometry: BufferGeometry, material: MeshStandardMaterial) {
    this.mesh = new SkinnedMesh(geometry, material);
    this.mesh.bindMode = 'detached';
    this.mesh.bind(new Skeleton(this.bones, inverses), new Matrix4());
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    this.shadow = new SkinnedMesh(geometry, material);
    this.shadow.bindMode = 'detached';
    this.shadow.bind(this.mesh.skeleton, new Matrix4());
    this.shadow.matrixAutoUpdate = false;
    this.shadow.castShadow = true;
    this.shadow.layers.set(SHADOW_LAYER);
    this.mesh.add(this.shadow);
    this.shadow.boundingSphere = this.mesh.boundingSphere = new Sphere(new Vector3(), 1.7);
  }

  /** Put it in the pose of `frames` (world, one per body part) with the hands at `hands`. */
  pose(frames: readonly Matrix4[], hands: readonly [Matrix4, Matrix4], how: Manner = {}): void {
    placeBones(frames, hands, how, this.places);
    this.limp = !!how.limp;
    this.seated = !!how.seated;
    this.mesh.boundingSphere!.center.setFromMatrixPosition(frames[P.torso]!);
  }

  /** Dress as this soldier: the detailed version, or the light one for far away. */
  wear(kind: Sculpt, near: boolean): void {
    const l = loaded[kind]!;
    const simple = this.seated ? l.simpleOff : l.simple;
    this.mesh.geometry = near ? (this.seated ? l.detailedOff : l.detailed) : simple;
    this.mesh.material = l.whole;
    this.shadow.geometry = simple;
    this.shadow.material = l.whole;
    const breathing = kind === 'arctic' && near && !this.limp;
    if (breathing && !this.breath) this.mesh.add((this.breath = new Breath()).sprite);
    this.breath?.update(this.places[FOLLOWS.indexOf(P.head)]!, breathing);
  }
}

/**
 * Cut through by a blade: two bodies, one for each side of the plane through
 * `point` facing `normal` (world), in the pose they were in. Triangles wholly
 * on the other side are left out; those the blade crosses are trimmed exactly
 * in the shader, and the inside shows as flesh.
 */
export function cutOperator(kind: Sculpt | BufferGeometry, frames: readonly Matrix4[], point: Vector3, normal: Vector3): [OperatorBody, OperatorBody] | null {
  // Somebody else on the same skeleton comes with a model of their own.
  const own = typeof kind === 'string' ? null : kind;
  const l = loaded[own ? 'operator' : (kind as Sculpt)];
  if (!l) return null;
  const g = own ?? l.detailed;
  const at = g.getAttribute('position');
  const si = g.getAttribute('skinIndex').array as Uint8Array;
  const sw = g.getAttribute('skinWeight').array as Uint8Array;
  // How far in front of the blade each bone puts a point: one row per bone, as (a, b, c, d) on its resting place.
  const hands: [Matrix4, Matrix4] = [restHand(0, frames[P.armLL]!, new Matrix4()), restHand(1, frames[P.armLR]!, new Matrix4())];
  const places = inverses.map(() => new Matrix4());
  placeBones(frames, hands, { limp: true }, places);
  const rows = inverses.map((inv, i) => {
    const e = m.multiplyMatrices(places[i]!, inv).elements;
    const row = [0, 1, 2, 3].map((c) => normal.x * e[c * 4]! + normal.y * e[c * 4 + 1]! + normal.z * e[c * 4 + 2]!);
    row[3]! -= normal.dot(point);
    return row;
  });
  const n = at.count;
  const side = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let d = 0;
    for (let k = 0; k < 4; k++) {
      const w = sw[i * 4 + k]!;
      if (!w) continue;
      const r = rows[si[i * 4 + k]!]!;
      d += (w / 255) * (r[0]! * at.getX(i) + r[1]! * at.getY(i) + r[2]! * at.getZ(i) + r[3]!);
    }
    side[i] = d;
  }
  const index = g.index!.array;
  return [1, -1].map((s) => {
    const half = new BufferGeometry();
    for (const name of ['position', 'normal', 'mark', 'skinIndex', 'skinWeight', ...LOOKS]) half.setAttribute(name, g.getAttribute(name));
    half.setAttribute('side', new BufferAttribute(s > 0 ? side : side.map((x) => -x), 1));
    const keep: number[] = [];
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i]!, index[i + 1]!, index[i + 2]!];
      if (side[a]! * s > 0 || side[b]! * s > 0 || side[c]! * s > 0) keep.push(a, b, c);
    }
    half.setIndex(new BufferAttribute(new Uint16Array(keep), 1));
    return new OperatorBody(half, l.halved);
  }) as [OperatorBody, OperatorBody];
}
