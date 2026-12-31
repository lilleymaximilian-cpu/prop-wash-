import { BufferAttribute, BufferGeometry, Color, Group, LOD, Mesh, Object3D, ShaderMaterial, SRGBColorSpace, UniformsLib, UniformsUtils, Vector2 } from 'three';
import { SHADOW_LAYER } from '../world/sky';

/**
 * What most people drive: the hatchback and the van, each one sculpted body
 * (public/models/hatchback.bin and van.bin), original designs. Front towards
 * −Z, on the ground at the middle.
 *
 * There are always a couple of dozen about, so they're made to be cheap. A file
 * holds three versions, body and wheel each: close up, middling and far off
 * (which also casts the shadow). The van's has its extras after that, two
 * versions each: roof rack, pipe carrier and the lettering for each firm
 * (all made up). Which a van gets goes by its paint (FIRMS), so it keeps them
 * when you take it, and other players see the same van. A car is one draw, wheels and all: they turn
 * and steer in the vertex shader. Every car shares the same shapes whatever its
 * paint. And daylight is worked out at each corner; only the shine, which is
 * what makes a car look like one, is done for every dot, from the sky's colour.
 */

export type EverydayKind = 'car' | 'van';
export const isEveryday = (kind: string): kind is EverydayKind => kind === 'car' || kind === 'van';
interface Model {
  file: string;
  /** Meshes in the file. */
  meshes: number;
  /** Where the wheels go: across, hub height, and along for the front and back axles. */
  x: number;
  y: number;
  axles: readonly [number, number];
  /** Beyond these (m) the lighter versions are drawn. */
  middle: number;
  far: number;
}
const MODELS: Record<EverydayKind, Model> = {
  car: { file: 'hatchback', meshes: 6, x: 0.79, y: 0.33, axles: [-1.3, 1.3], middle: 9, far: 32 },
  van: { file: 'van', meshes: 20, x: 0.88, y: 0.36, axles: [-1.75, 1.6], middle: 11, far: 36 },
};

/** The van's extras: where each starts in its file. */
const RACK = 6;
const TUBE = 8;
const ROOFER = 10;
const PLUMBER = 12;
const COURIER = 14;
const ELECTRICIAN = 16;
const FLORIST = 18;
/** Who a van belongs to, by its paint; any other colour is a plain one. */
const FIRMS: Record<number, readonly number[]> = {
  0xe8e8e2: [RACK, ROOFER],
  0x2a4f8c: [RACK, TUBE, PLUMBER],
  0xb02a2a: [COURIER],
  0x3d3d3d: [RACK, ELECTRICIAN],
  0xe8e6e0: [FLORIST],
};

const PAINT = 0;
const TAIL = 6;
/** What each part is made of: colour, shine, glow. Numbers as sculpted; the rest aren't used on this car. */
const MADE_OF: Record<number, readonly [number, number, number]> = {
  0: [0xffffff, 0.8, 0], // paint
  1: [0x1b2226, 1, 0], // glass
  2: [0x0b0c0e, 0.7, 0], // gloss black
  3: [0x17181a, 0.08, 0], // sills and arches
  4: [0x060607, 0, 0], // panel gaps
  5: [0xf4f9ff, 0.6, 0.55], // daytime lamps
  6: [0xa80a0c, 0.8, 0], // tail lamps
  7: [0xb4b8bc, 0.8, 0], // exhaust
  8: [0x18181a, 0.03, 0], // tyres
  9: [0xa6abb0, 0.55, 0], // rims
  11: [0xff8a14, 0.5, 0.1], // side markers
  12: [0x0a0a0c, 0.05, 0], // grilles
  13: [0x6d7074, 0.4, 0], // brake discs
  14: [0x59626a, 1, 0], // headlamp glass
  15: [0xeceae2, 0.1, 0], // front plate
  23: [0x9a9fa5, 0.7, 0], // bright trim
  24: [0xa80a10, 0.4, 0], // reflectors, high brake light
  25: [0xe6eaee, 0.7, 0], // reversing lamps
  27: [0xe8c32e, 0.1, 0], // back plate
  28: [0x202326, 0.1, 0], // wipers, vents
  29: [0xb4bdc6, 0.9, 0], // mirrors, ladders
  17: [0x1d3f86, 0.4, 0], // lettering: blue
  26: [0xf2f4f5, 0.3, 0.03], // white
  30: [0x1f5c3a, 0.4, 0], // green
  31: [0xf0b429, 0.35, 0.03], // gold
};

interface Shape {
  position: Float32Array;
  normal: Int8Array;
  index: Uint32Array;
  made: Uint8Array;
}
const loaded = new Map<EverydayKind, Shape[]>();

/** Load them, once, at boot. If one fails, the game's older, simpler one is drawn. */
export async function loadEverydayCars(): Promise<void> {
  await Promise.all((Object.keys(MODELS) as EverydayKind[]).map(load));
}
async function load(kind: EverydayKind): Promise<void> {
  if (loaded.has(kind)) return;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}models/${MODELS[kind].file}.bin`);
    if (!res.ok) throw new Error(`${res.status}`);
    const buf = await res.arrayBuffer();
    let at = 0;
    const out: Shape[] = [];
    for (let k = 0; k < MODELS[kind].meshes; k++) {
      const [n, i] = new Uint32Array(buf, at, 2) as unknown as [number, number];
      const packed = new Int16Array(buf, at + 8, n * 4);
      at += 8 + n * 8;
      const normal = new Int8Array(buf, at, n * 4);
      at += n * 4;
      const index = new Uint32Array(buf, at, i);
      at += i * 4;
      const position = new Float32Array(n * 3);
      const made = new Uint8Array(n);
      for (let v = 0; v < n; v++) {
        for (let j = 0; j < 3; j++) position[v * 3 + j] = packed[v * 4 + j]! / 9000;
        made[v] = packed[v * 4 + 3]!;
      }
      out.push({ position, normal, index, made });
    }
    loaded.set(kind, out);
  } catch (e) {
    console.warn(`${MODELS[kind].file} failed to load; using the simple one`, e);
  }
}

const cache = new Map<string, BufferGeometry>();

/** One version ready to draw: 'whole' has its wheels on; a 'wheel' has its hub at its middle and its outer face +X. */
function geometry(kind: EverydayKind, what: 'whole' | 'body' | 'wheel', level: number, extras: readonly number[]): BufferGeometry {
  const key = `${kind}|${what}|${level}|${what === 'wheel' ? '' : extras.join()}`;
  let g = cache.get(key);
  if (g) return g;
  const shapes = loaded.get(kind)!;
  const at = MODELS[kind];
  const body = shapes[level * 2]!;
  const wheel = shapes[level * 2 + 1]!;
  const parts: { s: Shape; x: number; y: number; z: number; f: number; hub: number }[] = [];
  if (what === 'wheel') parts.push({ s: wheel, x: 0, y: 0, z: 0, f: 1, hub: 0 });
  else parts.push({ s: body, x: 0, y: 0, z: 0, f: 1, hub: 0 });
  // (From far off there's no reading the lettering, but a rack still shows against the sky.)
  if (what !== 'wheel') for (const e of extras) if (level < 2 || e < ROOFER) parts.push({ s: shapes[e + Math.min(level, 1)]!, x: 0, y: 0, z: 0, f: 1, hub: 0 });
  if (what === 'whole') for (const z of at.axles) for (const f of [-1, 1]) parts.push({ s: wheel, x: f * at.x, y: at.y, z, f, hub: z < 0 ? 2 : 1 });
  const n = parts.reduce((a, p) => a + p.s.made.length, 0);
  const position = new Float32Array(n * 3);
  const normal = new Int8Array(n * 4);
  const color = new Uint8Array(n * 4);
  /** Shine, glow, how much sky it sees, and 1 where it's paint or 0.5 for a tail lamp. */
  const finish = new Uint8Array(n * 4);
  const hub = new Float32Array(n * 4);
  const index = new Uint32Array(parts.reduce((a, p) => a + p.s.index.length, 0));
  const c = new Color();
  let v0 = 0;
  let i0 = 0;
  for (const { s, x, y, z, f, hub: which } of parts) {
    const count = s.made.length;
    for (let v = 0; v < count; v++) {
      const k = v0 + v;
      // (f −1: half a turn, so its outer face looks out.)
      position.set([s.position[v * 3]! * f + x, s.position[v * 3 + 1]! + y, s.position[v * 3 + 2]! * f + z], k * 3);
      normal.set([s.normal[v * 4]! * f, s.normal[v * 4 + 1]!, s.normal[v * 4 + 2]! * f, 0], k * 4);
      const what_ = s.made[v]!;
      const m = MADE_OF[what_] ?? MADE_OF[2]!;
      // Kept as it is on screen (sRGB), which spends the few steps there are on the darks; the shader turns it into light.
      c.setHex(m[0], SRGBColorSpace).convertLinearToSRGB();
      color.set([c.r * 255, c.g * 255, c.b * 255, 255], k * 4);
      finish.set([m[1] * 255, m[2] * 255, (Math.max(0, s.normal[v * 4 + 3]!) / 127) * 255, what_ === PAINT ? 255 : what_ === TAIL ? 128 : 0], k * 4);
      hub.set([x, y, z, which], k * 4);
    }
    for (let i = 0; i < s.index.length; i++) index[i0 + i] = s.index[i]! + v0;
    v0 += count;
    i0 += s.index.length;
  }
  g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 4, true));
  g.setAttribute('tone', new BufferAttribute(color, 4, true));
  g.setAttribute('finish', new BufferAttribute(finish, 4, true));
  g.setAttribute('hub', new BufferAttribute(hub, 4));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  cache.set(key, g);
  return g;
}

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
#include <lights_pars_begin>
attribute vec4 tone; attribute vec4 finish; attribute vec4 hub;
uniform vec3 paint; uniform vec2 turn; uniform float tail; uniform float burnt;
varying vec3 vLit; varying vec3 vSky; varying vec3 vN; varying vec3 vEye; varying float vShine;
vec3 rolled(vec3 p) {
  float c = cos(turn.x), s = sin(turn.x);
  p = vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
  if (hub.w > 1.5) { c = cos(turn.y); s = sin(turn.y); p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
  return p;
}
void main() {
  vec3 at = position; vec3 n = normal;
  if (hub.w > 0.5) { at = rolled(at - hub.xyz) + hub.xyz; n = rolled(n); }
  vec4 mvPosition = modelViewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  n = normalize(normalMatrix * n);
  vec3 lit = ambientLightColor;
  vSky = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    lit += getHemisphereLightIrradiance(hemisphereLights[0], n);
    vSky += hemisphereLights[0].skyColor;
  #endif
  lit *= finish.z;
  IncidentLight one;
  vec3 direct = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      getDirectionalLightInfo(directionalLights[i], one);
      direct += one.color * saturate(dot(n, one.direction));
    }
    #pragma unroll_loop_end
  #endif
  #if NUM_POINT_LIGHTS > 0
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      getPointLightInfo(pointLights[i], mvPosition.xyz, one);
      direct += one.color * saturate(dot(n, one.direction));
    }
    #pragma unroll_loop_end
  #endif
  #if NUM_SPOT_LIGHTS > 0
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
      getSpotLightInfo(spotLights[i], mvPosition.xyz, one);
      direct += one.color * saturate(dot(n, one.direction));
    }
    #pragma unroll_loop_end
  #endif
  lit += direct * mix(0.45, 1.0, finish.z);
  vec3 tint = pow(tone.rgb, vec3(2.2)) * mix(vec3(1.0), paint, step(0.9, finish.w));
  float lens = step(0.4, finish.w) * step(finish.w, 0.6);
  // Tail lamps: dull red, lit with the lights, and hotter braking.
  vec3 glow = tint * (finish.y + lens * (0.1 + 1.25 * tail)) + lens * vec3(0.4, 0.02, 0.008) * smoothstep(0.6, 1.0, tail);
  vLit = mix(tint * lit * RECIPROCAL_PI + glow, vec3(0.012, 0.011, 0.01) * lit, burnt);
  vShine = finish.x * smoothstep(0.1, 0.7, finish.z) * (1.0 - burnt);
  vN = n;
  vEye = -mvPosition.xyz;
  #include <fog_vertex>
}`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
#include <lights_pars_begin>
varying vec3 vLit; varying vec3 vSky; varying vec3 vN; varying vec3 vEye; varying float vShine;
void main() {
  vec3 n = normalize(vN); vec3 eye = normalize(vEye);
  float facing = saturate(dot(n, eye));
  vec3 r = reflect(-eye, n);
  // What it reflects: the ground below, a bright band along the skyline, and the sky deepening above.
  float up = dot(r, viewMatrix[1].xyz);
  vec3 seen = vSky * (mix(0.2, 0.7, smoothstep(-0.3, 0.12, up)) + 0.4 * smoothstep(-0.05, 0.12, up) * smoothstep(0.5, 0.1, up));
  float glance = 1.0 - facing;
  glance *= glance; glance *= glance;
  vec3 c = vLit * (1.0 - vShine * glance * 0.6) + seen * vShine * (0.045 + 0.6 * glance);
  #if NUM_DIR_LIGHTS > 0
    float s = saturate(dot(r, directionalLights[0].direction));
    s *= s; s *= s; s *= s; s *= s; s *= s;
    c += directionalLights[0].color * vShine * (s * 0.12 + s * s * s * s * 0.5);
  #endif
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** One car's own: its paint, how its wheels stand, its brakes, and whether it's burnt. All share one program. */
function material(paint: number): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    lights: true,
    fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.lights, UniformsLib.fog, { paint: { value: new Color(paint) }, turn: { value: new Vector2() }, tail: { value: 0 }, burnt: { value: 0 } }]),
  });
}

function levels(kind: EverydayKind, what: 'whole' | 'body' | 'wheel', m: ShaderMaterial, extras: readonly number[]): LOD {
  const lod = new LOD();
  [0, MODELS[kind].middle, MODELS[kind].far].forEach((from, i) => lod.addLevel(new Mesh(geometry(kind, what, i, extras), m), from, 0.06));
  const shadow = new Mesh(geometry(kind, what, 2, extras), m);
  shadow.castShadow = true;
  shadow.layers.set(SHADOW_LAYER);
  lod.add(shadow);
  return lod;
}

const extrasOf = (kind: EverydayKind, paint: number): readonly number[] => (kind === 'van' && FIRMS[paint]) || [];

/** The whole car in one mesh, wheels on. Null if it never loaded. */
export function everydayWhole(kind: EverydayKind, paint: number): Group | null {
  if (!loaded.has(kind)) return null;
  const m = material(paint);
  const g = new Group();
  g.add(levels(kind, 'whole', m, extrasOf(kind, paint)));
  g.userData.everyday = m;
  return g;
}

/** For driving yourself: the body, and each wheel by itself to ride the suspension. */
export function everydayParts(kind: EverydayKind, paint: number): { body: Group; wheels: { obj: Object3D; x: number; y: number; z: number }[] } | null {
  if (!loaded.has(kind)) return null;
  const at = MODELS[kind];
  const m = material(paint);
  const body = new Group();
  body.add(levels(kind, 'body', m, extrasOf(kind, paint)));
  body.userData.everyday = m;
  const wheels = at.axles.flatMap((z) =>
    [-1, 1].map((s) => {
      const w = levels(kind, 'wheel', m, []);
      if (s < 0) w.rotation.y = Math.PI;
      const obj = new Group();
      obj.add(w);
      return { obj, x: s * at.x, y: at.y, z };
    }),
  );
  return { body, wheels };
}

const matOf = (car: Object3D): ShaderMaterial | undefined => car.userData.everyday as ShaderMaterial | undefined;

/** Turn its wheels (rad) and point the front ones (rad). */
export function everydayWheels(car: Object3D, roll: number, steer: number): void {
  (matOf(car)?.uniforms.turn!.value as Vector2 | undefined)?.set(roll, steer);
}
const lamps = new WeakMap<Object3D, ShaderMaterial>();
/** Light the tail lamps' own lenses (0–1) on a car, whatever it's put inside. */
export function everydayTail(root: Object3D, level: number): void {
  let m = lamps.get(root);
  if (!m || m.userData.gone) {
    root.traverse((o) => {
      const own = matOf(o);
      if (own) lamps.set(root, (m = own));
    });
  }
  if (m) m.uniforms.tail!.value = level;
}
/** Burnt out, or good as new. */
export function charEveryday(car: Object3D, on: boolean): void {
  const m = matOf(car);
  if (m) m.uniforms.burnt!.value = on ? 1 : 0;
}
/** Done with one (its shapes are shared, so only its material goes). */
export function dropEveryday(car: Object3D | null): void {
  const m = car ? matOf(car) : undefined;
  if (!m) return;
  m.userData.gone = true;
  m.dispose();
}
