import {
  BufferAttribute, CubeTexture, DataArrayTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshLambertMaterial, RepeatWrapping,
  RGBAFormat, ShaderChunk, Vector3, type BufferGeometry, type Color, type Mesh,
} from 'three';
import { graphicsPreset } from '../../settings';
import { BANK } from '../layout';

/*
 * How the bank's surfaces look: what they're made of, and the light on them.
 *
 * The light was worked out once, by following rays round the building (see
 * tools/bank-bake), and comes as a picture: how much each spot gets from the
 * lamps, how warm that is, how much from the sky through the windows, and how
 * much from the sun. The game only looks it up, so no lamp in here is a real
 * light and it costs the same however many there are. The same goes for what
 * the polished floors and the steel reflect: a picture of the hall and one of
 * the vault, taken beforehand.
 *
 * Each colour used to build the place stands for a material (KINDS), and each
 * material has a pattern and a set of bumps in one shared stack of pictures,
 * laid over things by where they are.
 */

export const KIND = { paint: 0, stone: 1, ashlar: 2, marble: 3, wood: 4, steel: 5, brass: 6, cloth: 7, terrazzo: 8, copper: 9, leather: 10, plain: 11 } as const;
type Kind = keyof typeof KIND;

/** Per material: metres one picture covers, how strong its pattern and its bumps are, and which picture; then how much it reflects head on, how blurred (mip level), and how metallic. */
const LOOK: Record<Kind, [size: number, tone: number, bump: number, layer: number, gloss: number, blur: number, metal: number]> = {
  paint: [1.6, 0.045, 0.1, 0, 0, 5, 0],
  stone: [1.5, 0.34, 0.5, 1, 0, 5, 0],
  ashlar: [1.5, 0.36, 0.5, 1, 0, 5, 0],
  marble: [2.3, 0.55, 0.02, 2, 0.085, 0.8, 0],
  wood: [1.25, 0.62, 0.16, 3, 0.035, 3.2, 0],
  steel: [0.9, 0.3, 0.16, 4, 0.42, 3.3, 0.75],
  brass: [0.5, 0.06, 0.05, 4, 0.62, 2.4, 0.9],
  cloth: [0.7, 0.26, 0.5, 6, 0, 5, 0],
  terrazzo: [1.4, 0.42, 0.04, 5, 0.03, 2.8, 0],
  copper: [1.8, 0.5, 0.3, 1, 0.04, 4, 0.2],
  leather: [0.35, 0.2, 0.3, 6, 0.03, 4, 0],
  plain: [1, 0, 0, 0, 0, 5, 0],
};
const ALL = (Object.keys(KIND) as Kind[]).sort((a, b) => KIND[a] - KIND[b]);

/** Shared by every bank material: the pictures, and how strong each sort of light is just now. */
const shared = {
  uSurf: { value: null as DataArrayTexture | null },
  uBake: { value: null as DataTexture | null },
  uHallSeen: { value: null as CubeTexture | null },
  uVaultSeen: { value: null as CubeTexture | null },
  uSkyIn: { value: new Vector3(0.95, 1, 1.08) },
  uSunIn: { value: new Vector3(1, 0.93, 0.8) },
  /** Lamps outside: 0 by day. */
  uDusk: { value: 0 },
  /** 1 with the shutters down: no daylight. */
  uShut: { value: 0 },
};

/** The light coming in at the windows, whatever the time and the weather. */
export function setBankSky(sky: Color, skyPower: number, sun: Color, sunPower: number, night: boolean): void {
  shared.uSkyIn.value.set(sky.r, sky.g, sky.b).multiplyScalar(night ? skyPower * 0.12 : skyPower * 0.9);
  shared.uSunIn.value.set(sun.r, sun.g, sun.b).multiplyScalar(night ? 0.02 : sunPower * 0.45);
  shared.uDusk.value = night ? 1 : 0;
}
const made: MeshLambertMaterial[] = [];
/** The lower settings do without the reflections. */
export function setBankQuality(lite: boolean): void {
  for (const m of made) {
    if (!!m.defines?.['BANK_LITE'] === lite) continue;
    m.defines = lite ? { BANK_LITE: 1 } : {};
    m.needsUpdate = true;
  }
}
export function setBankShutters(shut: number): void {
  shared.uShut.value = shut;
}

const num = (v: number) => v.toFixed(4);
const ROOMS = /* glsl */ `
/* The hall and the vault, as boxes in the world, and where each one's picture was taken from. */
const vec3 HALL0 = vec3(${num(BANK.x - 6)}, HALLY0, ${num(BANK.z - 1.5)}), HALL1 = vec3(${num(BANK.x + 14.5)}, HALLY1, ${num(BANK.z + 10)});
const vec3 SAFE0 = vec3(${num(BANK.x + 3.3)}, SAFEY0, ${num(BANK.z - 8)}), SAFE1 = vec3(${num(BANK.x + 12.5)}, SAFEY1, ${num(BANK.z + 6)});
`;
/** Where the pictures of the hall and the vault were taken from, in the bank's frame. */
export const PROBES = { hall: [-4.2, 3.4, -5.6], vault: [-7.4, -1.5, 1.9] } as const;

/** (Looked up once a corner, not once a dot.) */
const TABLES = /* glsl */ `
const vec4 KA[${ALL.length}] = vec4[${ALL.length}](${ALL.map((k) => `vec4(${LOOK[k].slice(0, 4).map(num).join(', ')})`).join(', ')});
const vec3 KB[${ALL.length}] = vec3[${ALL.length}](${ALL.map((k) => `vec3(${LOOK[k].slice(4).map(num).join(', ')})`).join(', ')});
`;
const FRAG = (inside: boolean) => /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uSurf;
uniform sampler2D uBake;
uniform samplerCube uHallSeen, uVaultSeen;
uniform vec3 uSkyIn, uSunIn;
uniform float uDusk, uShut;
varying vec3 vBw, vBn;
varying vec4 vBake;
varying vec2 vBakeAt;
flat varying vec4 vKa;
flat varying vec3 vKb;
flat varying vec2 vCut;
flat varying int vKind;
float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
${inside ? ROOMS : ''}
/* Which way to look in a picture taken from the middle of a box, for something seen from p in it. */
vec3 inBox(vec3 p, vec3 r, vec3 lo, vec3 hi, vec3 from) {
  vec3 t = max((hi - p) / r, (lo - p) / r);
  return p + r * min(min(t.x, t.y), t.z) - from;
}
/* Bright things ease off rather than burning out. */
vec3 bSoft(vec3 c) { vec3 x = max(c - 0.72, 0.0); return min(c, 0.72) + 0.28 * (1.0 - exp(-x / 0.28)); }
`;

/** Works out the pattern and bumps, and leaves: base colour, `bn` (the normal), `gloss`, `lights`. */
const SURFACE = /* glsl */ `
  int kind = vKind;
  vec4 ka = vKa;
  vec3 kb = vKb;
  vec3 wn = normalize(vBn);
  vec3 an = abs(wn);
  vec3 tx, ty;
  vec2 bp;
  if (an.y > max(an.x, an.z)) { tx = vec3(1.0, 0.0, 0.0); ty = vec3(0.0, 0.0, 1.0); bp = vBw.xz; }
  else if (an.x > an.z) { tx = vec3(0.0, 0.0, 1.0); ty = vec3(0.0, 1.0, 0.0); bp = vBw.zy; }
  else { tx = vec3(1.0, 0.0, 0.0); ty = vec3(0.0, 1.0, 0.0); bp = vBw.xy; }
  if (kind == ${KIND.wood} && an.y < 0.6) { bp = bp.yx; vec3 s = tx; tx = ty; ty = s; } /* (the grain stands up) */
  vec4 sf = texture(uSurf, vec3(bp / ka.x + vCut, ka.w));
  float tone = 1.0 + (sf.b - 0.5) * 2.0 * ka.y;
  vec2 bump = (sf.rg - 0.5) * 2.0 * ka.z;
  vec4 bk = vBakeAt.x > 0.0 ? texture(uBake, vBakeAt) : vBake;
`;

/** Which of the kinds a mesh's colours are; `inside` is lit by the lamps in the picture, outside by the real sun and sky. */
function skin(mat: MeshLambertMaterial, inside: boolean, more?: { uniforms: object; head: string; body: string }): void {
  mat.customProgramCacheKey = () => `bank-${inside ? 'in' : 'out'}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, more?.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 bake;
attribute vec2 bakeAt;
attribute float kind;
varying vec3 vBw, vBn;
varying vec4 vBake;
varying vec2 vBakeAt;
flat varying vec4 vKa;
flat varying vec3 vKb;
flat varying vec2 vCut;
flat varying int vKind;
${TABLES}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vBw = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vBn = mat3(modelMatrix) * normal;
        vBake = bake;
        vBakeAt = bakeAt;
        vKind = int(kind + 0.5);
        vKa = KA[vKind];
        vKb = KB[vKind];
        /* Every piece is cut from a different part of the slab. */
        vCut = vKind == ${KIND.marble} || vKind == ${KIND.wood} ? floor(fract(color.rg * 917.0) * 64.0) / 9.0 : vec2(0.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG(inside)}${more?.head ?? ''}`);
    if (inside) insideBody(sh, more?.body ?? '');
    else outsideBody(sh);
  };
}

function insideBody(sh: { fragmentShader: string }, alarm: string): void {
  // Torches and headlamps still light it; the sun and the sky are in the picture already.
  const lights = ShaderChunk.lights_fragment_begin
    .replace('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0')
    .replace('#if ( NUM_HEMI_LIGHTS > 0 )', '#if 0');
  sh.fragmentShader = sh.fragmentShader
    .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vec3(0.0);')
    .replace('#include <lights_fragment_begin>', lights)
    .replace('#include <emissivemap_fragment>', /* glsl */ `
{
  ${SURFACE}
  vec3 base = diffuseColor.rgb * tone;
  vec3 bn = normalize(wn + tx * bump.x + ty * bump.y);
  bk *= bk * 4.0;
  vec3 mains = bk.x * mix(vec3(0.86, 0.96, 1.12), vec3(1.13, 0.97, 0.75), sqrt(bk.y) * 0.5) * emissive;
  vec3 light = mains + (bk.z * uSkyIn + bk.w * uSunIn) * (1.0 - uShut);
  /* The bumps catch what comes from above. */
  light *= clamp(1.0 + dot(bn - wn, vec3(0.4, 0.75, 0.3)) * 0.9, 0.4, 1.6);
  vec3 out_ = base * light;
#ifndef BANK_LITE
  if (kb.x > 0.0) {
    vec3 eye = normalize(vBw - cameraPosition);
    vec3 r = reflect(eye, bn);
    float fres = kb.x + (1.0 - kb.x) * pow(1.0 - max(dot(-eye, bn), 0.0), 5.0) * (1.0 - kb.y * 0.2);
    bool below = vBw.y < SAFEY1 + 0.1;
    vec3 look = below ? inBox(vBw, r, SAFE0, SAFE1, SAFEAT) : inBox(vBw, r, HALL0, HALL1, HALLAT);
    /* (In the other rooms it's only ever a blur, so the direction will do.) */
    vec3 lo = below ? SAFE0 : HALL0, hi = below ? SAFE1 : HALL1;
    float home = all(greaterThan(vBw, lo - 0.1)) && all(lessThan(vBw, hi + 0.1)) ? 1.0 : 0.0;
    if (home < 0.5) look = r;
    float lod = home > 0.5 ? kb.y : max(kb.y, 3.5);
    vec4 seen = below ? textureLod(uVaultSeen, look, lod) : textureLod(uHallSeen, look, lod);
    seen *= seen * 2.0;
    float near_ = clamp((bk.x + bk.z * 0.6) * 1.5, 0.08, 1.0);
    vec3 shine = (seen.rgb * emissive + seen.a * uSkyIn * (1.0 - uShut)) * mix(vec3(1.0), base * 1.5, kb.z) * near_;
    out_ = mix(out_, shine, fres);
  }
#endif
  totalEmissiveRadiance += out_;
  diffuseColor.rgb = base * 0.8;
  ${alarm}
  totalEmissiveRadiance = bSoft(totalEmissiveRadiance);
}`);
}

function outsideBody(sh: { fragmentShader: string }): void {
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
float open_ = 1.0;
{
  ${SURFACE}
  bk *= bk * 4.0;
  open_ = clamp(bk.z, 0.0, 1.0);
  if (kind == ${KIND.ashlar} && an.y < 0.5) {
    /* Blocks in courses, each its own shade, with a fine joint between. */
    vec2 s = vec2(1.24, 0.41);
    vec2 q = vec2(bp.x, bp.y);
    float row = floor(q.y / s.y);
    q.x += mod(row, 2.0) * 0.5 * s.x;
    vec2 cell = vec2(floor(q.x / s.x), row);
    vec2 f = q - cell * s;
    vec2 d = min(f, s - f);
    float px = max(fwidth(bp.x), fwidth(bp.y));
    float fade = clamp(0.03 / px, 0.0, 1.0);
    tone *= 1.0 - (1.0 - smoothstep(0.004, 0.01 + px, min(d.x, d.y))) * 0.42 * fade;
    bump += (1.0 - smoothstep(0.004, 0.024, d)) * sign(f - s * 0.5) * 0.35 * fade;
    tone *= 0.95 + 0.1 * bHash(cell);
  }
  if ((kind == ${KIND.ashlar} || kind == ${KIND.stone}) && an.y < 0.6) {
    /* Rain runs down from the ledges, and the wet foot of the wall goes green and black. */
    float run = texture(uSurf, vec3(bp.x / 2.2, bp.y / 21.0, 1.0)).b;
    float soot = (1.0 - open_) * 0.75 + 0.18;
    tone *= 1.0 - soot * smoothstep(0.42, 0.72, run) * 0.32;
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.9, 0.8), (1.0 - smoothstep(0.0, 1.6, vBw.y - GROUND)) * smoothstep(0.35, 0.65, run));
  }
  diffuseColor.rgb *= max(tone, 0.1);
  vec3 bn = normalize(wn + tx * bump.x + ty * bump.y);
  normal = normalize((viewMatrix * vec4(bn, 0.0)).xyz);
  vec3 lampNow = bk.x * vec3(1.15, 0.9, 0.58) * uDusk;
  totalEmissiveRadiance += diffuseColor.rgb * lampNow;
  if (kb.z > 0.5) {
    /* Brass and bronze: the sky above, the street below. */
    vec3 r = reflect(normalize(vBw - cameraPosition), bn);
    float up = smoothstep(-0.25, 0.45, r.y);
    totalEmissiveRadiance += diffuseColor.rgb * 1.5 * kb.x * open_ * mix(vec3(0.18, 0.17, 0.15), uSkyIn, up);
    diffuseColor.rgb *= 0.55;
  }
}`)
    // What sky each spot can see: soft shade under the ledges and behind the columns.
    .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(0.3, 1.0, open_);\n/* (What bounces up under here comes off paving, not grass.) */\nreflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, diffuseColor.rgb * dot(reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.02)), vec3(0.36, 0.34, 0.3)), clamp(0.2 - normalize(vBn).y, 0.0, 1.0));\nreflectedLight.directDiffuse *= mix(0.72, 1.0, open_);');
}

/** The two materials: `inside` as the alarm code wants it, `outside` for the front, roof and alley. `ground`: the height of the bank's own zero. */
export function bankMaterials(ground: number, alarm: { uniforms: object; head: string; body: string }): { inside: MeshLambertMaterial; outside: MeshLambertMaterial } {
  const at = (p: readonly [number, number, number]) => `vec3(${num(BANK.x - p[0])}, ${num(ground + p[1])}, ${num(BANK.z - p[2])})`;
  const heights = `
#define GROUND ${num(ground)}
#define HALLY0 ${num(ground + 0.9)}
#define HALLY1 ${num(ground + 7.86)}
#define SAFEY0 ${num(ground - 3.3)}
#define SAFEY1 ${num(ground + 0.5)}
#define HALLAT ${at(PROBES.hall)}
#define SAFEAT ${at(PROBES.vault)}
`;
  const inside = new MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff });
  skin(inside, true, alarm);
  const outside = new MeshLambertMaterial({ vertexColors: true });
  skin(outside, false);
  for (const m of [inside, outside]) {
    const was = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      was.call(m, sh, r);
      sh.fragmentShader = heights + sh.fragmentShader;
    };
  }
  made.push(inside);
  setBankQuality(graphicsPreset().pixelRatio < 1.2);
  shared.uSurf.value ??= blankSurface();
  shared.uBake.value ??= dot4(new Uint8Array([128, 180, 128, 0]));
  shared.uHallSeen.value ??= blankCube();
  shared.uVaultSeen.value ??= blankCube();
  return { inside, outside };
}

/** A mesh drawn in one of these materials. How it stands in the light: `still` for good, `loose` till it's taken, `door`, or `ghost` (only there now and then: casts nothing). */
export interface Skinned {
  mesh: Mesh;
  how: 'still' | 'loose' | 'door' | 'ghost' | 'outside';
}

/** Even light, until the picture's here (or for something that moves about). */
export function evenLight(g: BufferGeometry): void {
  const n = g.getAttribute('position').count;
  const bake = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) bake.set([118, 150, 128, 0], i * 4);
  g.setAttribute('bake', new BufferAttribute(bake, 4, true));
  g.setAttribute('bakeAt', new BufferAttribute(new Uint16Array(n * 2), 2, true));
  if (!g.getAttribute('kind')) g.setAttribute('kind', new BufferAttribute(new Uint8Array(n).fill(KIND.paint), 1));
}

const MAGIC = 0x4b4e4142;
/** Put the light on. `all` has to be just as it was when the light was worked out, which the file says. */
export async function lightBank(all: readonly Skinned[]): Promise<void> {
  const url = (f: string) => `${import.meta.env.BASE_URL}bank/${f}`;
  const planes = async (f: string) => {
    const b = await createImageBitmap(await (await fetch(url(f))).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = document.createElement('canvas');
    c.width = b.width;
    c.height = b.height;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(b, 0, 0);
    b.close();
    return g.getImageData(0, 0, c.width, c.height);
  };
  try {
    const [bin, light, seen, surf] = await Promise.all([fetch(url('light.bin')).then((r) => r.arrayBuffer()), planes('light.webp'), planes('seen.webp'), planes('surfaces.webp')]);
    shared.uSurf.value!.dispose();
    shared.uSurf.value = surfaces(surf);
    [shared.uHallSeen.value, shared.uVaultSeen.value] = [0, 1].map((i) => cube(seen, i)) as [CubeTexture, CubeTexture];
    if (!fits(bin, all)) {
      console.warn('The bank has changed since its light was worked out: run tools/bank-bake/run.sh.');
      return;
    }
    shared.uBake.value = picture(light);
    wear(bin, all);
  } catch (e) {
    console.warn('No light for the bank:', e);
  }
}

function fits(bin: ArrayBuffer, all: readonly Skinned[]): boolean {
  const d = new Uint32Array(bin, 0, 2 + all.length * 2);
  return d[0] === MAGIC && d[1] === all.length && all.every((s, i) => s.mesh.geometry.getAttribute('position').count === d[2 + i * 2] && s.mesh.geometry.index!.count / 3 === d[3 + i * 2]);
}

/** Hands each mesh its share: light at every corner, where in the picture its big faces are, and which triangles nobody can ever see. */
function wear(bin: ArrayBuffer, all: readonly Skinned[]): void {
  let at = 8 + all.length * 8;
  const word = () => new Uint32Array(bin, (at += 4) - 4, 1)[0]!;
  const [W, H] = [word(), word()];
  for (const { mesh } of all) {
    const g = mesh.geometry;
    const n = g.getAttribute('position').count;
    const tris = g.index!.count / 3;
    const quads = word();
    const keep = new Uint8Array(bin, at, Math.ceil(tris / 8));
    at += Math.ceil(keep.length / 4) * 4;
    const uv = new Uint16Array(n * 2);
    const q = new Uint32Array(bin, at, quads * 4);
    at += quads * 16;
    for (let i = 0; i < quads; i++) {
      const [v0, x, y, wh] = [q[i * 4]!, q[i * 4 + 1]!, q[i * 4 + 2]!, q[i * 4 + 3]!];
      const [w, h] = [wh & 0xffff, wh >>> 16];
      // (Corners sit on the middles of the end dots, so nothing leaks in from next door.)
      for (let k = 0; k < 4; k++) {
        uv[(v0 + k) * 2] = Math.round(((x + 0.5 + (k & 1) * (w - 1)) / W) * 65535);
        uv[(v0 + k) * 2 + 1] = Math.round(((y + 0.5 + (k >> 1) * (h - 1)) / H) * 65535);
      }
    }
    g.setAttribute('bakeAt', new BufferAttribute(uv, 2, true));
    g.setAttribute('bake', new BufferAttribute(new Uint8Array(bin, at, n * 4), 4, true));
    at += n * 4;
    // Leave out what's buried in the walls or face down on the floor.
    const was = g.index!.array;
    const now: number[] = [];
    for (let i = 0; i < tris; i++) if (keep[i >> 3]! & (1 << (i & 7))) now.push(was[i * 3]!, was[i * 3 + 1]!, was[i * 3 + 2]!);
    g.setIndex(now);
  }
}

/** Four grey pictures, two by two, into the four channels of one. */
function picture(im: ImageData): DataTexture {
  const [w, h] = [im.width / 2, im.height / 2];
  const out = new Uint8Array(w * h * 4);
  for (let c = 0; c < 4; c++) {
    const [ox, oy] = [(c & 1) * w, (c >> 1) * h];
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w * 4 + c, j = ((y + oy) * im.width + ox) * 4; x < w; x++, i += 4, j += 4) out[i] = im.data[j]!;
  }
  return dot4(out, w, h);
}
function dot4(px: Uint8Array<ArrayBuffer>, w = 1, h = 1): DataTexture {
  const t = new DataTexture(px, w, h, RGBAFormat);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** Six faces across (colour), with how much of each is daylight in the row below; one pair of rows for each room. */
function cube(im: ImageData, room: number): CubeTexture {
  const n = im.width / 6;
  const faces = Array.from({ length: 6 }, (_, f) => {
    const px = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const j = ((y + room * 2 * n) * im.width + f * n + x) * 4;
      px[i] = im.data[j]!;
      px[i + 1] = im.data[j + 1]!;
      px[i + 2] = im.data[j + 2]!;
      px[i + 3] = im.data[j + n * im.width * 4]!;
    }
    return dot4(px, n, n);
  });
  return cubeOf(faces);
}
function cubeOf(faces: DataTexture[]): CubeTexture {
  const t = new CubeTexture(faces as unknown as HTMLImageElement[]);
  t.format = RGBAFormat;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}
const blankCube = () => cubeOf(Array.from({ length: 6 }, () => dot4(new Uint8Array([60, 58, 52, 40]))));

const LAYERS = 7;
/** One row per material: its pattern, then its height, from which the slope is worked out here. */
function surfaces(im: ImageData): DataArrayTexture {
  const full = im.width / 2;
  // Half the size on the lower settings.
  const step = graphicsPreset().pixelRatio < 1.2 ? 2 : 1;
  const n = full / step;
  const px = new Uint8Array(n * n * 4 * LAYERS);
  const h = new Float32Array(n * n);
  for (let l = 0; l < LAYERS; l++) {
    const row = (y: number) => (l * full + y * step) * im.width;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = im.data[(row(y) + full + x * step) * 4]! / 255;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = ((l * n + y) * n + x) * 4;
      const dx = h[y * n + ((x + 1) % n)]! - h[y * n + ((x + n - 1) % n)]!;
      const dy = h[((y + 1) % n) * n + x]! - h[((y + n - 1) % n) * n + x]!;
      px[i] = 127.5 - Math.max(-1, Math.min(1, dx * 2.4)) * 127.5;
      px[i + 1] = 127.5 - Math.max(-1, Math.min(1, dy * 2.4)) * 127.5;
      px[i + 2] = im.data[(row(y) + x * step) * 4]!;
      px[i + 3] = 255;
    }
  }
  return stack(px, n);
}
function stack(px: Uint8Array<ArrayBuffer>, n: number): DataArrayTexture {
  const t = new DataArrayTexture(px, n, n, LAYERS);
  t.format = RGBAFormat;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 2;
  t.needsUpdate = true;
  return t;
}
const blankSurface = () => stack(new Uint8Array(4 * LAYERS).fill(128), 1);
