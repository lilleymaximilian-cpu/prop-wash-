import { BufferAttribute, BufferGeometry, Color, Group, LOD, Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace, Vector4, type Texture } from 'three';
import { SHADOW_LAYER } from '../world/sky';

/**
 * The police's own vehicles, each one sculpted body (public/models/police-*.bin):
 * the patrol car, the armed response car and the armoured truck. Original
 * designs. Front towards −Z, on the ground at the middle.
 *
 * A file holds seven meshes: close up, the body, a wheel (hub at its middle,
 * outer face +X) and the window glass; then body and wheel twice more, lighter
 * each time, with the glass solid. Every vertex has a position (1/9000 m) and
 * what it's made of, a normal, and how much sky it sees.
 *
 * One driving about is a single mesh, wheels and all: the wheels turn and steer
 * in the vertex shader, and the light bar flashes in the pixel shader, so a
 * street full of them costs one draw each.
 */

export type PoliceCarKind = 'police' | 'armedCar' | 'policeTruck';
const FILE: Record<PoliceCarKind, string> = { police: 'patrol', armedCar: 'armed', policeTruck: 'truck' };
export const isPoliceCar = (kind: string): kind is PoliceCarKind => kind in FILE;

/** Where the wheels go: across, hub height, and along for the front and back axles. */
const WHEELS: Record<PoliceCarKind, { x: number; y: number; z: readonly [number, number] }> = {
  police: { x: 0.79, y: 0.34, z: [-1.4, 1.4] },
  armedCar: { x: 0.83, y: 0.4, z: [-1.47, 1.47] },
  policeTruck: { x: 0.98, y: 0.52, z: [-1.95, 1.8] },
};
const PAINT: Record<PoliceCarKind, number> = { police: 0xf1f3f4, armedCar: 0x23272d, policeTruck: 0x1c2431 };

/** What each part is made of: colour, roughness, metalness, glow. Number 0 is the paint. */
const FLASH = 19;
const TAIL = 6;
const MADE_OF: readonly (readonly [number, number, number, number])[] = [
  [0xffffff, 0.24, 0.12, 0], // paint
  [0x39434c, 0.06, 0.9, 0], // glass, solid (from further off)
  [0x0b0c0e, 0.18, 0.1, 0], // gloss black
  [0x17181a, 0.62, 0.05, 0], // sills and arches
  [0x050506, 0.9, 0, 0], // panel gaps
  [0xf4f9ff, 0.25, 0, 0.8], // daytime lamps
  [0xb80a0c, 0.2, 0, 0.08], // tail lamps
  [0xb4b8bc, 0.28, 0.95, 0], // exhausts
  [0x18181a, 0.88, 0, 0], // tyres
  [0x9ba0a6, 0.3, 0.85, 0], // rims
  [0xe0b010, 0.4, 0.1, 0], // calipers
  [0xff8a14, 0.35, 0, 0.35], // side markers
  [0x08080a, 0.75, 0.1, 0], // grilles
  [0x6d7074, 0.38, 0.9, 0], // brake discs
  [0x2a3036, 0.06, 0.6, 0], // headlamp glass
  [0xeceae2, 0.5, 0, 0], // front plate
  [0xa80a10, 0.22, 0, 0.42], // (unused)
  [0x10399a, 0.3, 0.05, 0], // blue checks
  [0xe3e22c, 0.32, 0, 0.08], // yellow checks
  [0x1c49e8, 0.16, 0, 0.3], // blue lights
  [0xe9eef3, 0.2, 0, 0.12], // work lamps
  [0x1d1f22, 0.85, 0, 0], // trim inside
  [0x2c2f34, 0.8, 0, 0], // seats and dash
  [0x9a9fa5, 0.35, 0.85, 0], // steel
  [0xc9141a, 0.3, 0, 0.12], // red reflectors and chevrons
  [0xe6eaee, 0.15, 0.1, 0.05], // reversing lamps
  [0xf2f5f7, 0.4, 0, 0.1], // lettering
  [0xe8c32e, 0.5, 0, 0], // back plate
  [0x202326, 0.55, 0.35, 0], // bars, frames and racks
  [0xcdd3d9, 0.32, 0.3, 0.04], // silver checks, mirrors
];

/** Beyond these (m) the lighter versions are drawn. */
const NEAR = 11;
const MIDDLE = 30;

interface Shape {
  position: Float32Array;
  normal: Float32Array;
  shade: Float32Array;
  index: Uint32Array;
  made: Uint8Array;
}
const models = new Map<PoliceCarKind, Shape[]>();
let env: Texture | null = null;
let level = 1;
const materials = new Set<MeshStandardMaterial>();

function light(m: MeshStandardMaterial): void {
  if (m.envMap !== env) m.needsUpdate = true;
  m.envMap = env;
  m.envMapIntensity = level;
}
export function setPoliceCarLight(tex: Texture, night: boolean): void {
  env = tex;
  level = night ? 0.1 : 0.3;
  materials.forEach(light);
}

export const policeCarReady = (kind: PoliceCarKind): boolean => models.has(kind);

/** Load them, once, at boot. One that fails is drawn as the game's older, simpler car. */
export async function loadPoliceCars(): Promise<void> {
  await Promise.all(
    (Object.keys(FILE) as PoliceCarKind[]).map(async (kind) => {
      if (models.has(kind)) return;
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}models/police-${FILE[kind]}.bin`);
        if (!res.ok) throw new Error(`${res.status}`);
        const buf = await res.arrayBuffer();
        let at = 0;
        const out: Shape[] = [];
        for (let k = 0; k < 7; k++) {
          const head = new Uint32Array(buf, at, 2);
          const n = head[0]!;
          const i = head[1]!;
          at += 8;
          const packed = new Int16Array(buf, at, n * 4);
          at += n * 8;
          const turned = new Int8Array(buf, at, n * 4);
          at += n * 4;
          const index = new Uint32Array(buf, at, i);
          at += i * 4;
          const s: Shape = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), shade: new Float32Array(n), index, made: new Uint8Array(n) };
          for (let v = 0; v < n; v++) {
            for (let j = 0; j < 3; j++) {
              s.position[v * 3 + j] = packed[v * 4 + j]! / 9000;
              s.normal[v * 3 + j] = turned[v * 4 + j]! / 127;
            }
            s.made[v] = packed[v * 4 + 3]!;
            s.shade[v] = turned[v * 4 + 3]! / 127;
          }
          out.push(s);
        }
        models.set(kind, out);
      } catch (e) {
        console.warn(`police ${kind} failed to load; using the simple one`, e);
      }
    }),
  );
}

const made = new Map<string, BufferGeometry>();
const tmp = new Color();

/** One piece ready to draw. `hubs`: this many wheels stood in their places too (0: just the piece itself). */
function geometry(kind: PoliceCarKind, body: number, wheel: number, withWheels: boolean): BufferGeometry {
  const key = `${kind}|${body}|${wheel}|${withWheels}`;
  let g = made.get(key);
  if (g) return g;
  const shapes = models.get(kind)!;
  const at = WHEELS[kind];
  const parts: { s: Shape; x: number; y: number; z: number; turn: boolean; hub: number }[] = [];
  if (body >= 0) parts.push({ s: shapes[body]!, x: 0, y: 0, z: 0, turn: false, hub: 0 });
  if (withWheels) for (const z of at.z) for (const side of [-1, 1]) parts.push({ s: shapes[wheel]!, x: side * at.x, y: at.y, z, turn: side < 0, hub: z < 0 ? 2 : 1 });
  const n = parts.reduce((a, p) => a + p.s.made.length, 0);
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const color = new Float32Array(n * 3);
  const finish = new Float32Array(n * 4);
  const hub = new Float32Array(n * 4);
  const index = new Uint32Array(parts.reduce((a, p) => a + p.s.index.length, 0));
  let v0 = 0;
  let i0 = 0;
  for (const p of parts) {
    const f = p.turn ? -1 : 1; // half a turn, so its outer face looks out
    const count = p.s.made.length;
    for (let v = 0; v < count; v++) {
      const k = (v0 + v) * 3;
      position[k] = p.s.position[v * 3]! * f + p.x;
      position[k + 1] = p.s.position[v * 3 + 1]! + p.y;
      position[k + 2] = p.s.position[v * 3 + 2]! * f + p.z;
      normal[k] = p.s.normal[v * 3]! * f;
      normal[k + 1] = p.s.normal[v * 3 + 1]!;
      normal[k + 2] = p.s.normal[v * 3 + 2]! * f;
      const what = p.s.made[v]!;
      const m = MADE_OF[what] ?? MADE_OF[0]!;
      tmp.setHex(what === 0 ? PAINT[kind] : m[0], SRGBColorSpace).toArray(color, k);
      // The tail lamps (4) are lit by how hard it's braking. The blue lights: 2 for the left-hand ones and 3 for the right, to flash in turn.
      const glow = what === FLASH ? (position[k]! < 0 ? 2 : 3) : what === TAIL ? 4 : m[3];
      finish.set([m[1], m[2], glow, p.s.shade[v]!], (v0 + v) * 4);
      hub.set([p.x, p.y, p.z, p.hub], (v0 + v) * 4);
    }
    for (let i = 0; i < p.s.index.length; i++) index[i0 + i] = p.s.index[i]! + v0;
    v0 += count;
    i0 += p.s.index.length;
  }
  g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('color', new BufferAttribute(color, 3));
  g.setAttribute('finish', new BufferAttribute(finish, 4));
  g.setAttribute('hub', new BufferAttribute(hub, 4));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  made.set(key, g);
  return g;
}

const CLEAR = new MeshStandardMaterial({ color: 0x141b20, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.42, depthWrite: false });
materials.add(CLEAR);

/** One car's own material (it can be charred, and its wheels and lights are its own); they all share one program. */
function makeMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 1 });
  /** Wheels turned (rad), steered (rad), left blue lights, right blue lights. */
  const live = { value: new Vector4() };
  m.userData.live = live.value;
  /** How brightly the tail lamps are lit, 0–1. */
  const tail = { value: 0 };
  m.userData.tail = tail;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLive = live;
    sh.uniforms.uTail = tail;
    sh.vertexShader = `attribute vec4 finish; attribute vec4 hub; varying vec4 vFinish; uniform vec4 uLive;
      vec3 rolled(vec3 p) {
        float c = cos(uLive.x), s = sin(uLive.x);
        p = vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
        if (hub.w > 1.5) { c = cos(uLive.y); s = sin(uLive.y); p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
        return p;
      }\n${sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n if (hub.w > 0.5) objectNormal = rolled(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vFinish = finish; if (hub.w > 0.5) transformed = rolled(transformed - hub.xyz) + hub.xyz;')}`;
    sh.fragmentShader = `varying vec4 vFinish; uniform vec4 uLive; uniform float uTail;\n${sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.95, vFinish.x, step(0.5, diffuse.r));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y * step(0.5, diffuse.r);')
      .replace('#include <emissivemap_fragment>', `
        float glow = vFinish.z < 1.5 ? vFinish.z : vFinish.z > 3.5 ? 0.12 + 1.5 * uTail : 0.22;
        totalEmissiveRadiance = vColor.rgb * glow * step(0.5, diffuse.r);
        // (Braking hard, the lenses burn a hotter red.)
        if (vFinish.z > 3.5) totalEmissiveRadiance += vec3(0.45, 0.045, 0.02) * smoothstep(0.6, 1.0, uTail) * step(0.5, diffuse.r);
        else if (vFinish.z > 1.5) totalEmissiveRadiance += vec3(0.16, 0.42, 1.0) * 1.9 * (vFinish.z < 2.5 ? uLive.z : uLive.w);`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vFinish.w; reflectedLight.indirectSpecular *= vFinish.w; reflectedLight.directDiffuse *= mix(0.5, 1.0, vFinish.w);')
      .replace('#include <opaque_fragment>', `
        float coat = max(smoothstep(0.02, 0.0, abs(vFinish.x - 0.24)), step(vFinish.x, 0.19) * 0.8) * smoothstep(0.15, 0.6, diffuse.r);
        #ifdef USE_ENVMAP
        if (coat > 0.01) {
          vec3 eye = normalize(vViewPosition);
          float glance = pow(1.0 - clamp(dot(eye, normal), 0.0, 1.0), 4.0);
          outgoingLight += getIBLRadiance(eye, normal, 0.05) * coat * smoothstep(0.15, 0.75, vFinish.w) * (0.08 + 0.8 * glance) * 0.7;
        }
        #endif
        #include <opaque_fragment>`)}`;
  };
  m.customProgramCacheKey = () => 'police-car';
  materials.add(m);
  light(m);
  return m;
}

function levels(kind: PoliceCarKind, m: MeshStandardMaterial, what: 'whole' | 'body' | 'wheel'): LOD {
  const lod = new LOD();
  const add = (body: number, wheel: number, from: number): void => {
    const mesh = new Mesh(what === 'wheel' ? geometry(kind, wheel, 0, false) : geometry(kind, body, wheel, what === 'whole'), m);
    if (body === 0 && what !== 'wheel' && models.get(kind)![2]!.index.length) {
      const g = new Mesh(geometry(kind, 2, 0, false), CLEAR);
      g.renderOrder = 2;
      mesh.add(g);
    }
    lod.addLevel(mesh, from, 0.06);
  };
  add(0, 1, 0);
  add(3, 4, NEAR);
  add(5, 6, MIDDLE);
  // The lightest one casts the shadow at any distance: nobody can tell from a shadow.
  const shadow = new Mesh((lod.levels[2]!.object as Mesh).geometry, m);
  shadow.castShadow = true;
  shadow.layers.set(SHADOW_LAYER);
  lod.add(shadow);
  return lod;
}

/** The whole car in one mesh, wheels on. */
export function policeCarWhole(kind: PoliceCarKind): Group | null {
  if (!models.has(kind)) return null;
  const m = makeMaterial();
  const g = new Group();
  g.add(levels(kind, m, 'whole'));
  g.userData.policeCar = m;
  return g;
}

/** For driving yourself: the body, and each wheel by itself to ride the suspension. */
export function policeCarParts(kind: PoliceCarKind): { body: Group; wheels: { obj: Object3D; x: number; y: number; z: number }[] } | null {
  if (!models.has(kind)) return null;
  const m = makeMaterial();
  const body = new Group();
  body.add(levels(kind, m, 'body'));
  body.userData.policeCar = m;
  const at = WHEELS[kind];
  const wheels = at.z.flatMap((z) =>
    [-1, 1].map((s) => {
      const w = levels(kind, m, 'wheel');
      if (s < 0) w.rotation.y = Math.PI;
      const obj = new Group();
      obj.add(w);
      return { obj, x: s * at.x, y: at.y, z };
    }),
  );
  return { body, wheels };
}

const matOf = (car: Object3D): MeshStandardMaterial | undefined => car.userData.policeCar as MeshStandardMaterial | undefined;

/** Turn its wheels (rad), point the front ones (rad), and light the blue lights (0–1 each side). */
export function policeCarLive(car: Object3D, roll: number, steer: number, left: number, right: number): void {
  (matOf(car)?.userData.live as Vector4 | undefined)?.set(roll, steer, left, right);
}
/** Just the blue lights. */
export function policeCarFlash(car: Object3D, left: number, right: number): void {
  const v = matOf(car)?.userData.live as Vector4 | undefined;
  if (v) {
    v.z = left;
    v.w = right;
  }
}
const lamps = new WeakMap<Object3D, MeshStandardMaterial>();
/** Light the tail lamps' own lenses (0–1) on a car, whatever it's put inside. */
export function policeCarTail(root: Object3D, level: number): void {
  let m = lamps.get(root);
  if (!m || !materials.has(m)) {
    root.traverse((o) => {
      const own = matOf(o);
      if (own) lamps.set(root, (m = own));
    });
  }
  if (m) (m.userData.tail as { value: number }).value = level;
}
/** Burnt out, or good as new. */
export function charPoliceCar(car: Object3D, on: boolean): void {
  matOf(car)?.color.setHex(on ? 0x0c0b0a : 0xffffff);
}
/** Done with one (its shapes are shared, so only its material goes). */
export function dropPoliceCar(car: Object3D | null): void {
  const m = car ? matOf(car) : undefined;
  if (!m) return;
  materials.delete(m);
  m.dispose();
}
