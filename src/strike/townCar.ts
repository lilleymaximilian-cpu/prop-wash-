import { Vector4, BufferAttribute, BufferGeometry, Color, Group, LOD, Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace, type Texture } from 'three';

/**
 * The town's supercar: one sculpted body (public/models/towncar.bin), with
 * its windows, lamps, vents and panel gaps cut into the surface itself, so
 * there are no separate pieces to flicker against each other. An original
 * design. Front towards −Z, on the ground at its middle.
 *
 * The file holds four meshes: body and wheel, detailed then light. Every
 * vertex has a position (1/12000 m) and what it's made of, a normal, and how
 * much sky it sees; colours are filled in here for each paint.
 *
 * The race car (public/models/racecar.bin: wide arches, side exhausts, a tall
 * wing) is made the same way, and fetched only when a race is loading.
 */

/** What each part of the car is made of: colour, roughness, metalness, glow. Number 0 is the paint. */
const MADE_OF: readonly (readonly [number, number, number, number])[] = [
  [0xffffff, 0.24, 0.12, 0], // paint (0.24 rough marks it for the lacquer, below)
  [0x3c4650, 0.05, 0.92, 0], // glass (dark, and solid)
  [0x0b0c0e, 0.18, 0.1, 0], // gloss black
  [0x17181a, 0.5, 0.15, 0], // carbon
  [0x050506, 0.9, 0, 0], // panel gaps
  [0xf4f9ff, 0.3, 0, 1], // daytime lamps
  [0xe00a0a, 0.22, 0, 0.75], // tail lamps
  [0xb4b8bc, 0.28, 0.95, 0], // exhausts
  [0x151516, 0.88, 0, 0], // tyres
  [0x8d9298, 0.3, 0.9, 0], // rims
  [0xe0b010, 0.4, 0.1, 0], // calipers
  [0xff8a14, 0.35, 0, 0.35], // side markers
  [0x070708, 0.8, 0.1, 0], // grilles
  [0x6d7074, 0.38, 0.9, 0], // brake discs
  [0x14181d, 0.08, 0.5, 0], // headlamp glass
  [0xe8e8e0, 0.6, 0, 0], // plates
  [0xa80a10, 0.22, 0, 0.42], // brake-only lamps: red glass, unlit
];
const TAIL = 6;
const BRAKE_ONLY = 16;
/** Where the wheels go: across, hub height, and along for the front and back axles. */
const ACROSS = 0.855;
const HUB = 0.36;
const AXLES = [-1.45, 1.4] as const;
/** Beyond this (m) the light version is drawn. */
const FAR = 26;

interface Shape {
  position: BufferAttribute;
  normal: BufferAttribute;
  shade: BufferAttribute;
  index: BufferAttribute;
  made: Uint8Array;
}
type Which = 'town' | 'race';
const models: Record<Which, Shape[] | null> = { town: null, race: null };
let env: Texture | null = null;
let level = 1;
const materials = new Set<MeshStandardMaterial>();

function light(m: MeshStandardMaterial): void {
  if (m.envMap !== env) m.needsUpdate = true;
  m.envMap = env;
  m.envMapIntensity = level;
}

/** Reflections, turned down at night. */
export function setTownCarLight(tex: Texture, night: boolean, gloss = 0.7, day = 0.3): void {
  env = tex;
  carGlints.uGloss.value = gloss;
  level = night ? 0.1 : day;
  materials.forEach(light);
}

/** Load one, once: the town's at boot, the race's with the race. If the town's fails, the game keeps the simple supercar; if the race's does, it uses the town's. */
export async function loadTownCar(car: Which = 'town'): Promise<void> {
  if (models[car]) return;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}models/${car}car.bin`);
    if (!res.ok) throw new Error(`${res.status}`);
    const buf = await res.arrayBuffer();
    let at = 0;
    const out: Shape[] = [];
    for (let k = 0; k < 4; k++) {
      const [n, i] = new Uint32Array(buf, at, 2) as unknown as [number, number];
      at += 8;
      const packed = new Int16Array(buf, at, n * 4);
      at += n * 8;
      const turned = new Int8Array(buf, at, n * 4);
      at += n * 4;
      const index = new Uint32Array(buf.slice(at, at + i * 4));
      at += i * 4;
      const position = new Float32Array(n * 3);
      const normal = new Float32Array(n * 3);
      const shade = new Float32Array(n);
      const made = new Uint8Array(n);
      for (let v = 0; v < n; v++) {
        for (let j = 0; j < 3; j++) {
          position[v * 3 + j] = packed[v * 4 + j]! / 12000;
          normal[v * 3 + j] = turned[v * 4 + j]! / 127;
        }
        made[v] = packed[v * 4 + 3]!;
        shade[v] = turned[v * 4 + 3]! / 127;
      }
      out.push({ position: new BufferAttribute(position, 3), normal: new BufferAttribute(normal, 3), shade: new BufferAttribute(shade, 1), index: new BufferAttribute(index, 1), made });
    }
    models[car] = out;
  } catch (e) {
    console.warn(`${car} supercar failed to load; using another`, e);
  }
}

export const townCarReady = (): boolean => models.town !== null;

/** Each shape in each paint, made once and shared by every car that colour. */
const painted = new Map<string, BufferGeometry>();
const tmp = new Color();
function geometry(car: Which, which: number, paint: number): BufferGeometry {
  const key = `${car}|${which}|${paint}`;
  let g = painted.get(key);
  if (g) return g;
  const s = models[car]![which]!;
  const n = s.made.length;
  const color = new Float32Array(n * 3);
  const finish = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    // The lamps in the diffuser and on the wing are for braking only.
    const y = s.position.getY(v);
    const brakeOnly = car === 'race' && s.made[v] === TAIL && Math.abs(s.position.getX(v)) < 0.2 && (y < 0.5 || y > 1.3);
    const m = MADE_OF[brakeOnly ? BRAKE_ONLY : s.made[v]!]!;
    tmp.setHex(s.made[v] === 0 ? paint : m[0], SRGBColorSpace).toArray(color, v * 3);
    finish.set([m[1], m[2], m[3], s.shade.array[v]!], v * 4);
  }
  g = new BufferGeometry();
  g.setAttribute('position', s.position);
  g.setAttribute('normal', s.normal);
  g.setAttribute('color', new BufferAttribute(color, 3));
  g.setAttribute('finish', new BufferAttribute(finish, 4));
  g.setIndex(s.index);
  g.computeBoundingSphere();
  painted.set(key, g);
  return g;
}

/**
 * Lights the lacquer mirrors one by one, sharp and in the right place, so they
 * slide over the bodywork as the car goes by: up to four lamps (place, and how
 * strong), and a row of bars hung across the road (their middle and height,
 * then which way the road runs, metres between bars, and how far the row
 * goes either way). Only the race has them; all off elsewhere.
 */
export const carGlints = {
  uLamps: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] },
  /** How strong the lacquer's reflection of the sky is: the town's picture of the sky is much brighter than the race's. */
  uGloss: { value: 0.7 },
  uBarsAt: { value: new Vector4() },
  uBarsRun: { value: new Vector4(0, 1, 2, 0) },
};
/** Bars seen in the direction `r` from `p`: how much of one (`blur`: softer), worked out rather than drawn. */
export const BARS_SEEN = /* glsl */ `
uniform vec4 uBarsAt; uniform vec4 uBarsRun;
float barsSeen(vec3 p, vec3 r, float blur) {
  vec2 q = p.xz + r.xz * ((uBarsAt.y - p.y) / max(r.y, 0.04)) - uBarsAt.xz;
  float u = dot(q, uBarsRun.xy);
  float v = abs(q.x * uBarsRun.y - q.y * uBarsRun.x);
  float soft = blur + min(fwidth(u), 0.6);
  if (uBarsRun.w < 0.5 || r.y < 0.05) return 0.0;
  float one = abs(fract(u / uBarsRun.z) - 0.5) * uBarsRun.z;
  return smoothstep(0.17 + soft, max(0.17 - soft, 0.0), one) * smoothstep(1.3, 0.35, fwidth(u)) * smoothstep(uBarsRun.w + soft, uBarsRun.w - soft, abs(u)) * smoothstep(uBarsAt.w + 0.3, uBarsAt.w - 0.3, v);
}`;

/** One car's own material (so it can be charred on its own); they all share one program. */
function makeMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, carGlints);
    sh.vertexShader = `attribute vec4 finish; varying vec4 vFinish;\n${sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFinish = finish;')}`;
    sh.fragmentShader = `varying vec4 vFinish; uniform vec4 uLamps[4]; uniform float uGloss;\n${BARS_SEEN}\n${sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.95, vFinish.x, step(0.5, diffuse.r));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y * step(0.5, diffuse.r);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vColor.rgb * vFinish.z * step(0.5, diffuse.r);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vFinish.w; reflectedLight.indirectSpecular *= vFinish.w; reflectedLight.directDiffuse *= mix(0.55, 1.0, vFinish.w);')
      .replace('#include <opaque_fragment>', `
        // A coat of clear lacquer over the paint (and the glass): a second, mirror-sharp reflection that's strongest at a glance.
        float coat = max(smoothstep(0.02, 0.0, abs(vFinish.x - 0.24)), step(vFinish.x, 0.19) * 0.8) * smoothstep(0.15, 0.6, diffuse.r);
        if (coat > 0.01) {
          vec3 eye = normalize(vViewPosition);
          float glance = pow(1.0 - clamp(dot(eye, normal), 0.0, 1.0), 4.0);
          float open = smoothstep(0.15, 0.75, vFinish.w);
          vec3 up = inverseTransformDirection(normal, viewMatrix);
          vec3 r = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
          vec3 at = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
          #ifdef USE_ENVMAP
            outgoingLight += getIBLRadiance(eye, normal, 0.04) * coat * open * (0.13 + 1.1 * glance) * uGloss;
          #endif
          float seen = barsSeen(at, r, 0.09);
          vec3 shine = vec3(0.95, 0.98, 1.0) * seen * (0.5 + 1.0 * glance);
          for (int i = 0; i < 4; i++) {
            if (uLamps[i].w < 0.01) continue;
            float near = max(dot(r, normalize(uLamps[i].xyz - at)), 0.0);
            shine += vec3(0.92, 0.96, 1.0) * uLamps[i].w * (pow(near, 260.0) * 1.6 + pow(near, 24.0) * 0.2);
          }
          outgoingLight += shine * coat * open;
        }
        // The bars' own light falling on the car, one after another.
        if (uBarsRun.w > 0.5) {
          vec3 at2 = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
          float u2 = dot(at2.xz - uBarsAt.xz, uBarsRun.xy);
          float under = smoothstep(uBarsRun.w + 5.0, uBarsRun.w - 1.0, abs(u2)) * step(at2.y, uBarsAt.y);
          outgoingLight += diffuseColor.rgb * under * max(inverseTransformDirection(normal, viewMatrix).y * 0.75 + 0.25, 0.0) * (0.55 + 0.3 * cos(u2 / uBarsRun.z * 6.2832)) * vFinish.w * 1.5;
        }
        #include <opaque_fragment>`)}`;
  };
  m.customProgramCacheKey = () => 'towncar-gloss';
  materials.add(m);
  light(m);
  return m;
}

function piece(car: Which, which: number, paint: number, m: MeshStandardMaterial): LOD {
  const lod = new LOD();
  for (const [i, from] of [[which, 0], [which + 2, FAR]] as const) {
    const mesh = new Mesh(geometry(car, i, paint), m);
    mesh.castShadow = true;
    lod.addLevel(mesh, from, 0.06);
  }
  return lod;
}

/** Body without wheels, and the wheels as hub-centred parts (they spin about X). */
export function townCarParts(paint: number, car: Which = 'town'): { body: Group; wheels: { obj: Object3D; x: number; y: number; z: number }[] } | null {
  if (!models[car]) car = 'town';
  if (!models[car]) return null;
  const m = makeMaterial();
  const body = new Group();
  body.add(piece(car, 0, paint, m));
  body.userData.townCar = m;
  const wheels = AXLES.flatMap((z) =>
    [-1, 1].map((s) => {
      const w = piece(car, 1, 0, m);
      if (s < 0) w.rotation.y = Math.PI; // outer face outwards
      const obj = new Group();
      obj.add(w);
      return { obj, x: s * ACROSS, y: HUB, z };
    }),
  );
  return { body, wheels };
}

/** The whole car, wheels on. */
export function townCarWhole(paint: number): Group | null {
  const p = townCarParts(paint);
  if (!p) return null;
  for (const w of p.wheels) {
    w.obj.position.set(w.x, w.y, w.z);
    p.body.add(w.obj);
  }
  return p.body;
}

/** Burnt out, or good as new. */
export function charTownCar(car: Object3D, on: boolean): void {
  (car.userData.townCar as MeshStandardMaterial | undefined)?.color.setHex(on ? 0x0c0b0a : 0xffffff);
}

/** Done with a car model (its shapes are shared, so only its material goes). */
export function dropTownCar(car: Object3D | null): void {
  const m = car?.userData.townCar as MeshStandardMaterial | undefined;
  if (!m) return;
  materials.delete(m);
  m.dispose();
}
