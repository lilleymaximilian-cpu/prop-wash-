import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, RGFormat, type MeshLambertMaterial } from 'three';
import { mulberry32 } from './builder';

/*
 * What the grass is like at any spot: lush, dry, long, mown, or worn down to
 * the soil. Two small pictures say so, and the ground's shader, the blades of
 * grass and the bushes all read the same ones, so they always agree:
 *
 *  - `noise`: soft clouds that repeat every so many metres. Read at two sizes,
 *    turned against each other, the repeats never line up. Its other half is
 *    the slope of little lumps in the ground, for the sun to catch.
 *  - `wear`: a plan of the whole map. How trodden the ground is (red: beside
 *    pavements, round houses, along the short cuts people take) and how much
 *    it's looked after (green: mown verges and gardens).
 */

const N = 256;
/** Metres the big and small clouds repeat over. */
const BIG = 171;
const SMALL = 19;
/** The plan: this many dots across this many metres, centred on the map. */
const PLAN = 2048;
const PLAN_M = 1024;
/** How the small clouds are turned from the big ones. */
const COS = Math.cos(0.63);
const SIN = Math.sin(0.63);

let noisePx: Uint8Array<ArrayBuffer> | null = null;
let noiseTex: DataTexture | null = null;
let planPx: Uint8Array<ArrayBuffer> | null = null;
let planTex: DataTexture | null = null;

function noise(): Uint8Array<ArrayBuffer> {
  if (noisePx) return noisePx;
  const rand = mulberry32(90210);
  const cloud = (octaves: [number, number][]): Float32Array => {
    const out = new Float32Array(N * N);
    for (const [cells, amount] of octaves) {
      const grid = Float32Array.from({ length: cells * cells }, () => rand() * 2 - 1);
      for (let y = 0; y < N; y++) {
        const fy = (y / N) * cells;
        const y0 = Math.floor(fy);
        const v = fy - y0;
        const sv = v * v * (3 - 2 * v);
        for (let x = 0; x < N; x++) {
          const fx = (x / N) * cells;
          const x0 = Math.floor(fx);
          const u = fx - x0;
          const su = u * u * (3 - 2 * u);
          const at = (i: number, j: number) => grid[(j % cells) * cells + (i % cells)]!;
          out[y * N + x]! += amount * ((at(x0, y0) * (1 - su) + at(x0 + 1, y0) * su) * (1 - sv) + (at(x0, y0 + 1) * (1 - su) + at(x0 + 1, y0 + 1) * su) * sv);
        }
      }
    }
    // Spread evenly from 0 to 1.
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of out) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return out.map((v) => (v - lo) / (hi - lo));
  };
  const a = cloud([[4, 1], [9, 0.55], [21, 0.3], [47, 0.16]]);
  const b = cloud([[5, 1], [11, 0.6], [25, 0.35], [61, 0.2]]);
  const h = cloud([[13, 1], [29, 0.7], [64, 0.5]]);
  const px = new Uint8Array(N * N * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    px[i * 4] = byte(a[i]!);
    px[i * 4 + 1] = byte(b[i]!);
    px[i * 4 + 2] = byte(0.5 - (h[y * N + ((x + 1) % N)]! - h[y * N + ((x + N - 1) % N)]!) * 3);
    px[i * 4 + 3] = byte(0.5 - (h[((y + 1) % N) * N + x]! - h[((y + N - 1) % N) * N + x]!) * 3);
  }
  return (noisePx = px);
}

/** A line people have worn, or the edge of something: along `pts`, `half` metres either side, fading over `soft` more. */
export interface Worn {
  pts: readonly (readonly [number, number])[];
  half: number;
  soft: number;
  /** How far down to the soil (0–1). */
  wear: number;
  /** How well kept (0–1): short grass. */
  kept?: number;
  loop?: boolean;
}

/** Draw the plan. Call once, before anything asks about the grass. */
export function drawPlan(lines: Worn[]): void {
  const cv = document.createElement('canvas');
  cv.width = cv.height = PLAN;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, PLAN, PLAN);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.globalCompositeOperation = 'lighten';
  const k = PLAN / PLAN_M;
  const stroke = (l: Worn, half: number, style: string) => {
    g.beginPath();
    l.pts.forEach(([x, z], i) => (i ? g.lineTo : g.moveTo).call(g, (x + PLAN_M / 2) * k, (z + PLAN_M / 2) * k));
    if (l.loop) g.closePath();
    g.lineWidth = half * 2 * k;
    g.strokeStyle = style;
    g.stroke();
  };
  const STEPS = 7;
  for (const l of lines) {
    // Built up from the outside in, so the edge is soft (Safari can't blur a canvas).
    for (let i = 0; i < STEPS; i++) {
      const f = (i + 1) / STEPS;
      const ease = f * f * (3 - 2 * f);
      if (l.wear) stroke(l, l.half + l.soft * (1 - f), `rgb(${Math.round(l.wear * ease * 255)},0,0)`);
      if (l.kept) stroke(l, l.half + 1.5 + (l.soft + 5) * (1 - f), `rgb(0,${Math.round(l.kept * ease * 255)},0)`);
    }
  }
  const src = g.getImageData(0, 0, PLAN, PLAN).data;
  planPx = new Uint8Array(PLAN * PLAN * 2);
  for (let i = 0; i < PLAN * PLAN; i++) {
    planPx[i * 2] = src[i * 4]!;
    planPx[i * 2 + 1] = src[i * 4 + 1]!;
  }
  cv.width = cv.height = 0;
}

function pictures(): { mNoise: { value: DataTexture }; mPlan: { value: DataTexture } } {
  if (!noiseTex) {
    noiseTex = new DataTexture(noise(), N, N, RGBAFormat);
    noiseTex.wrapS = noiseTex.wrapT = RepeatWrapping;
    planTex = new DataTexture(planPx ?? new Uint8Array(PLAN * PLAN * 2), PLAN, PLAN, RGFormat);
    for (const t of [noiseTex, planTex]) {
      t.colorSpace = NoColorSpace;
      t.magFilter = LinearFilter;
      t.minFilter = LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.needsUpdate = true;
    }
  }
  return { mNoise: { value: noiseTex }, mPlan: { value: planTex! } };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface GrassAt {
  /** 0 grass, 1 bare soil. */
  soil: number;
  /** 0 mown, about 0.35 ordinary, 1 long. */
  long: number;
  dry: number;
  /** The small clouds there (0–1), and how well kept. */
  b0: number;
  b1: number;
  kept: number;
}

const answer: GrassAt = { soil: 0, long: 0, dry: 0, b0: 0, b1: 0, kept: 0 };

/** What the grass is like at (x, z): the same sums as the shader below. (The answer's reused: read it before asking again.) */
export function grassAt(x: number, z: number): GrassAt {
  const px = noise();
  const read = (u: number, v: number, c: number) => {
    const i = ((Math.floor(u * N) % N) + N) % N;
    const j = ((Math.floor(v * N) % N) + N) % N;
    return px[(j * N + i) * 4 + c]! / 255;
  };
  const bx = x / BIG;
  const bz = z / BIG;
  const sx = (x * COS - z * SIN) / SMALL;
  const sz = (x * SIN + z * COS) / SMALL;
  const a0 = read(bx, bz, 0);
  const a1 = read(bx, bz, 1);
  const b0 = read(sx, sz, 0);
  const b1 = read(sx, sz, 1);
  let wear = 0;
  let kept = 0;
  const i = Math.floor((x / PLAN_M + 0.5) * PLAN);
  const j = Math.floor((z / PLAN_M + 0.5) * PLAN);
  if (planPx && i >= 0 && j >= 0 && i < PLAN && j < PLAN) {
    wear = planPx[(j * PLAN + i) * 2]! / 255;
    kept = planPx[(j * PLAN + i) * 2 + 1]! / 255;
  }
  answer.long = Math.max(smooth(0.46, 0.68, a0 * 0.72 + b0 * 0.28), 0.32) * (1 - 0.85 * kept);
  answer.dry = smooth(0.48, 0.78, a1 * 0.7 + b1 * 0.3);
  answer.soil = smooth(0.44, 0.7, wear * 1.05 + (b0 - 0.5) * 0.75 * smooth(0, 0.25, wear) + smooth(0.8, 0.95, b1) * 0.42 * answer.dry);
  answer.b0 = b0;
  answer.b1 = b1;
  answer.kept = kept;
  return answer;
}

/** For red, green and blue: how much dry grass brightens; ordinary and long grass; lush grass; dark and light soil. */
const PARCHED = [0.75, 0.28, 0.15] as const;
const SHORT = [1.08, 1.05, 1] as const;
const LONG = [0.94, 0.86, 0.72] as const;
const LUSH = [0.78, 0.98, 0.86] as const;
const DARK = [0.105, 0.075, 0.046] as const;
const PALE = [0.2, 0.155, 0.1] as const;

/** Colour (0–255, linear, into `out` at `o`) of the ground a tuft at (x, z) grows from, given its plain colour there; returns how long the grass is. The same sums as the shader below. */
export function underGrass(x: number, z: number, r: number, g: number, b: number, out: Uint8Array, o: number): number {
  const { soil, long, dry } = grassAt(x, z);
  const { b0, b1, kept } = answer;
  const parch = dry * 0.9 * (1 - kept * 0.6);
  const damp = smooth(0.55, 0.85, b0) * (1 - dry) * 0.7;
  const light = 0.76;
  for (let i = 0; i < 3; i++) {
    let v = (i === 0 ? r : i === 1 ? g : b) * (1 + PARCHED[i]! * parch);
    v *= SHORT[i]! + (LONG[i]! - SHORT[i]!) * long;
    v *= 0.8 + 0.4 * b1;
    v *= 1 + (LUSH[i]! - 1) * damp;
    const earth = (DARK[i]! * (1 - b1) + PALE[i]! * b1) * (0.02 + light * 1.4);
    v = v * light * (1 - soil * 0.9) + earth * soil * 0.9;
    out[o + i] = Math.min(255, v * 255);
  }
  return long;
}

/** The shader's side of it: `meadow()` gives the colour of the ground from the plain one. */
const GLSL = /* glsl */ `
uniform sampler2D mNoise;
uniform sampler2D mPlan;
vec2 mTurn(vec2 p) { return vec2(p.x * ${COS.toFixed(5)} - p.y * ${SIN.toFixed(5)}, p.x * ${SIN.toFixed(5)} + p.y * ${COS.toFixed(5)}) / ${SMALL.toFixed(1)}; }
vec3 meadow(vec3 base, vec4 a, vec4 b, vec2 plan, float lum, out float soil, out float tall) {
  float dry = smoothstep(0.48, 0.78, a.g * 0.7 + b.g * 0.3);
  tall = max(smoothstep(0.46, 0.68, a.r * 0.72 + b.r * 0.28), 0.32) * (1.0 - 0.85 * plan.g);
  soil = smoothstep(0.44, 0.7, plan.r * 1.05 + (b.r - 0.5) * 0.75 * smoothstep(0.0, 0.25, plan.r) + smoothstep(0.8, 0.95, b.g) * 0.42 * dry + (0.74 - lum) * 0.5 * step(0.02, plan.r + dry));
  vec3 c = base * mix(vec3(1.0), vec3(1.75, 1.28, 1.15), dry * 0.9 * (1.0 - plan.g * 0.6));
  c *= mix(vec3(1.08, 1.05, 1.0), vec3(0.94, 0.86, 0.72), tall);
  c *= 0.8 + 0.4 * b.g;
  c = mix(c, c * vec3(0.78, 0.98, 0.86), smoothstep(0.55, 0.85, b.r) * (1.0 - dry) * 0.7);
  vec3 earth = mix(vec3(0.105, 0.075, 0.046), vec3(0.2, 0.155, 0.1), b.g) * (0.02 + lum * 1.4);
  return mix(c * lum, earth, soil * 0.9);
}
`;

/** Dress the ground's own material. */
export function dressGround(mat: MeshLambertMaterial): void {
  mat.customProgramCacheKey = () => 'meadow';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, pictures());
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMead;\nvarying vec2 vBig;\nuniform sampler2D mNoise;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vMead = (modelMatrix * vec4(transformed, 1.0)).xz;\n  // (Big soft clouds: every corner of the ground will do for them.)\n  vBig = textureLod(mNoise, vMead / ' + BIG.toFixed(1) + ', 1.0).rg;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vMead;\nvarying vec2 vBig;\n${GLSL}`)
      .replace(
        '#include <map_fragment>',
        `vec4 mBlade = texture2D(map, vMapUv);
        vec4 mSmall = texture2D(mNoise, mTurn(vMead));`,
      )
      .replace(
        '#include <color_fragment>',
        `float mSoil, mTall;
        vec2 mP = texture2D(mPlan, vMead / ${PLAN_M.toFixed(1)} + 0.5).rg;
        float mLum = dot(mBlade.rgb, vec3(0.3, 0.6, 0.1));
        diffuseColor.rgb = meadow(vColor, vec4(vBig, 0.0, 0.0), mSmall, mP, mLum, mSoil, mTall) * mix(mBlade.rgb / max(mLum, 0.05), vec3(1.0), mSoil);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec2 lump = mSmall.ba - 0.5;
          lump = vec2(lump.x * ${COS.toFixed(5)} + lump.y * ${SIN.toFixed(5)}, lump.y * ${COS.toFixed(5)} - lump.x * ${SIN.toFixed(5)});
          normal = normalize(normal + (viewMatrix * vec4(lump.x, 0.0, lump.y, 0.0)).xyz * 0.75);
        }`,
      );
  };
}
