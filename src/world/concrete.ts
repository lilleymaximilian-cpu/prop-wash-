import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, type MeshLambertMaterial } from 'three';
import { mulberry32 } from './builder';
import { SKIN_M, skinMeans, skins } from './skins';

/*
 * Concrete, paving and tarmac with some life in them. One small picture,
 * worked out at the start, holds the surface: its bumps and pits (as a slope
 * the sun catches), its stains and stones, and hairline cracks. The shader
 * lays it over whatever it's put on by where that is in the world, so nothing
 * needs its own picture or picture coordinates, and draws the slabs, joints
 * and kerbstones over the top, each one a shade different and a hair out of
 * level.
 */

export type Surface =
  /** A pavement ribbon: flags in staggered rows with a kerb (u: tens of metres in from the kerb, v: along). */
  | 'pavement'
  /** Paved ground: a `slab` attribute says 0 plain, 1 big cast bays, 2 flags. */
  | 'yard'
  /** Buildings: only their grey parts are touched. */
  | 'built'
  /** Tarmac: grain and grime at the edges, over its own picture. */
  | 'road';

const N = 512;
let shared: DataTexture | null = null;

/** Red and green: slope. Blue: light and dark. Alpha: cracks (0 is a crack). Repeats every way. */
function surface(): DataTexture {
  if (shared) return shared;
  const rand = mulberry32(4711);
  const height = new Float32Array(N * N);
  const tone = new Float32Array(N * N);
  // Cloudy lumps, from big soft ones down to grain, each layer smoothed between the points of a grid.
  const layer = (into: Float32Array, cells: number, amount: number) => {
    const grid = Float32Array.from({ length: cells * cells }, () => rand() - 0.5);
    const lo = new Int32Array(N);
    const hi = new Int32Array(N);
    const mix = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const f = (i / N) * cells;
      lo[i] = Math.floor(f);
      hi[i] = (lo[i]! + 1) % cells;
      const t = f - lo[i]!;
      mix[i] = t * t * (3 - 2 * t);
    }
    for (let y = 0; y < N; y++) {
      const a = lo[y]! * cells;
      const b = hi[y]! * cells;
      const v = mix[y]!;
      for (let x = 0; x < N; x++) {
        const u = mix[x]!;
        const top = grid[a + lo[x]!]! * (1 - u) + grid[a + hi[x]!]! * u;
        const low = grid[b + lo[x]!]! * (1 - u) + grid[b + hi[x]!]! * u;
        into[y * N + x]! += (top * (1 - v) + low * v) * amount;
      }
    }
  };
  for (const [cells, h, t] of [[4, 0, 0.62], [9, 0.9, 0.42], [21, 0.7, 0.3], [64, 0.5, 0.16], [170, 0.55, 0.16]] as const) {
    if (h) layer(height, cells, h);
    layer(tone, cells, t);
  }
  const dab = (cx: number, cy: number, r: number, each: (i: number, k: number) => void) => {
    const n = Math.ceil(r);
    for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) {
      const k = 1 - Math.hypot(x, y) / r;
      if (k > 0) each(((cy + y + N) % N) * N + ((cx + x + N) % N), k);
    }
  };
  const spot = () => Math.floor(rand() * N);
  // Blown air holes, and stones showing through where the skin has worn.
  for (let i = 0; i < 520; i++) dab(spot(), spot(), 1.2 + rand() * 2.2, (p, k) => {
    height[p]! -= k * 0.8;
    tone[p]! -= k * 0.22;
  });
  for (let i = 0; i < 2600; i++) {
    const shade = (rand() - 0.42) * 0.34;
    dab(spot(), spot(), 1 + rand() * 1.8, (p, k) => {
      height[p]! += k * 0.28;
      tone[p]! += Math.min(1, k * 2) * shade;
    });
  }
  // Cracks: wandering, with a branch or two.
  const crack = new Float32Array(N * N).fill(1);
  const wander = (x: number, y: number, a: number, steps: number) => {
    for (let i = 0; i < steps; i++) {
      a += (rand() - 0.5) * 0.75;
      x += Math.cos(a) * 1.4;
      y += Math.sin(a) * 1.4;
      const p = (((Math.round(y) % N) + N) % N) * N + (((Math.round(x) % N) + N) % N);
      crack[p] = 0;
      height[p]! -= 0.7;
      const q = p % N === N - 1 ? p + 1 - N : p + 1;
      crack[q] = Math.min(crack[q]!, 0.45);
      if (steps > 90 && rand() < 0.012) wander(x, y, a + (rand() < 0.5 ? 0.9 : -0.9), 50);
    }
  };
  for (let i = 0; i < 5; i++) wander(spot(), spot(), rand() * 6.28, 330);

  const px = new Uint8Array(N * N * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const dx = height[y * N + ((x + 1) % N)]! - height[y * N + ((x + N - 1) % N)]!;
    const dy = height[((y + 1) % N) * N + x]! - height[((y + N - 1) % N) * N + x]!;
    px[i * 4] = byte(0.5 - dx * 0.8);
    px[i * 4 + 1] = byte(0.5 - dy * 0.8);
    px[i * 4 + 2] = byte(0.5 + tone[i]!);
    px[i * 4 + 3] = byte(crack[i]!);
  }
  shared = new DataTexture(px, N, N, RGBAFormat);
  shared.wrapS = shared.wrapT = RepeatWrapping;
  shared.magFilter = LinearFilter;
  shared.minFilter = LinearMipmapLinearFilter;
  shared.generateMipmaps = true;
  shared.needsUpdate = true;
  return shared;
}

const COMMON = /* glsl */ `
uniform sampler2D cSurface;
varying vec3 vCw;
varying vec3 vCn;
varying vec2 vCuv;
varying float vCslab;
/* The picture at p, where a dot on the screen covers 'size' of it. */
vec4 cAt(vec2 p, float size) { return textureLod(cSurface, p, log2(max(size * 512.0, 1.0))); }
float cHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/* Slabs of size s (m) in rows, each row pushed along by 'shift' of one: x is how much this is a joint, yz the slope of its worn edge, w its number. */
vec4 cSlabs(vec2 p, vec2 s, float shift, float px) {
  float row = floor(p.y / s.y);
  p.x += mod(row, 2.0) * shift * s.x;
  vec2 cell = vec2(floor(p.x / s.x), row);
  vec2 f = p - cell * s;
  vec2 d = min(f, s - f);
  float near = min(d.x, d.y);
  float fade = clamp(0.03 / px, 0.0, 1.0);
  float joint = (1.0 - smoothstep(0.004, 0.009 + px, near)) * fade;
  vec2 edge = (1.0 - smoothstep(0.004, 0.022, d)) * sign(f - s * 0.5) * fade;
  return vec4(joint, edge, cHash(cell));
}
`;

/** Each works out `tone` (times the colour), `slope` (metres across per metre up, along the two ways of the surface) and may tint. */
const BODY: Record<Surface, string> = {
  pavement: /* glsl */ `
    vec2 p = vCuv.yx * 10.0;
    vec2 px2 = fwidth(p);
    float px = max(px2.x, px2.y) * 0.6 + min(px2.x, px2.y) * 0.4;
    vec2 gx = dFdx(p), gy = dFdy(p);
    vec4 big = cAt(p / 11.0, px / 11.0);
    bool kerb = p.y < 0.15;
    vec4 slab = kerb ? cSlabs(vec2(p.x, 0.3), vec2(0.915, 0.6), 0.0, px) : cSlabs(p - vec2(0.0, 0.15), vec2(0.9, 0.6), 0.5, px);
    if (!kerb) slab.x = max(slab.x, (1.0 - smoothstep(0.004, 0.009 + px, p.y - 0.15)) * clamp(0.03 / px, 0.0, 1.0));
    vec2 q = (p + vec2(slab.w * 7.0, slab.w * 13.0)) / 1.9;
    vec4 fine = px > 0.05 ? vec4(0.5, 0.5, 0.5, 1.0) : cAt(q, px / 1.9);
    tone = 1.0 + (fine.b - 0.5) * 0.5 + (big.b - 0.5) * 0.45 + (slab.w - 0.5) * 0.24;
    if (kerb) {
      tone *= 1.14;
      tone += 0.16 * exp(-abs(p.y) / 0.014);           // the worn corner
      tone *= mix(0.5, 1.0, smoothstep(-0.16, -0.05, p.y)); // muck in the gutter
    } else {
      if (slab.w > 0.9) tone *= mix(0.45, 1.0, fine.a); // a cracked one here and there
      if (slab.w < 0.05) tone *= 0.8;                    // and a replacement that never matched
      vec2 g = floor(p * 2.6);
      float gum = cHash(g + 3.0);
      if (gum > 0.93) tone *= mix(0.72, 1.0, smoothstep(0.045, 0.055 + px, length(fract(p * 2.6) - 0.3 - gum * 0.4) / 2.6 * 2.0));
    }
    float moss = slab.x * smoothstep(0.47, 0.66, big.b);
    tone *= 1.0 - slab.x * 0.62;
    tint = mix(vec3(1.0), vec3(0.62, 0.82, 0.42), moss);
    slope = (fine.rg - 0.5) * 1.1 + slab.yz * 0.45 + (vec2(fract(slab.w * 17.0), fract(slab.w * 41.0)) - 0.5) * 0.05;
    slope = slope.yx;
    /* Which ways 'across' and 'along' point here. */
    vec3 dx1 = dFdx(vCw), dy1 = dFdy(vCw);
    float det = gx.x * gy.y - gx.y * gy.x;
    vec3 along = (dx1 * gy.y - dy1 * gx.y) * sign(det);
    ty = normalize(along + vec3(1e-6, 0.0, 0.0));
    tx = normalize((dy1 * gx.x - dx1 * gy.x) * sign(det) + vec3(0.0, 0.0, 1e-6));`,
  yard: /* glsl */ `
    vec2 p = vCw.xz;
    vec2 px2 = fwidth(p);
    float px = max(px2.x, px2.y) * 0.6 + min(px2.x, px2.y) * 0.4;
    vec4 big = cAt(p / 14.0, px / 14.0);
    vec4 slab = vCslab > 1.5 ? cSlabs(p, vec2(0.9, 0.6), 0.5, px) : vCslab > 0.5 ? cSlabs(p, vec2(4.0, 4.0), 0.0, px) : vec4(0.0, 0.0, 0.0, 0.5);
    vec4 fine = px > 0.05 ? vec4(0.5, 0.5, 0.5, 1.0) : cAt(p / 2.1 + slab.w * 7.0, px / 2.1);
    tone = 1.0 + (fine.b - 0.5) * 0.5 + (big.b - 0.5) * 0.62 + (slab.w - 0.5) * (vCslab > 1.5 ? 0.24 : 0.12);
    if (vCslab > 0.5 && slab.w > 0.86) tone *= mix(0.5, 1.0, fine.a);
    /* Old drips of oil on the big bays. */
    if (vCslab < 1.5) tone *= 1.0 - 0.28 * smoothstep(0.7, 0.86, big.b + (fine.b - 0.5) * 0.3);
    float moss = slab.x * smoothstep(0.47, 0.66, big.b);
    tone *= 1.0 - slab.x * 0.6;
    tint = mix(vec3(1.0), vec3(0.62, 0.82, 0.42), moss);
    slope = (fine.rg - 0.5) * 1.1 + slab.yz * 0.45 + (vec2(fract(slab.w * 17.0), fract(slab.w * 41.0)) - 0.5) * (vCslab > 1.5 ? 0.05 : 0.02);`,
  built: /* glsl */ `
    vec3 c = diffuseColor.rgb;
    float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
    float grey = smoothstep(0.1, 0.16, hi) * (1.0 - smoothstep(0.66, 0.78, hi)) * (1.0 - smoothstep(0.2, 0.3, (hi - lo) / hi));
    bool flat_ = abs(vCn.y) > 0.6;
    vec3 side = normalize(vec3(-vCn.z, 0.0, vCn.x) + vec3(1e-5, 0.0, 0.0));
    vec2 p = flat_ ? vCw.xz : vec2(dot(vCw, side), vCw.y);
    vec2 px2 = fwidth(p);
    float px = max(px2.x, px2.y) * 0.6 + min(px2.x, px2.y) * 0.4;
    if (vCkind > 0.5) {
      /* Brick, tile, render or boards (see skins.ts). On a roof the courses are measured up the slope. */
      vec2 q = flat_ && vCkind < 1.5 ? p : vec2(dot(vCw, side), vCw.y / max(0.25, sqrt(1.0 - vCn.y * vCn.y)));
      if (vCkind > 4.5) q = 1.3 * (abs(vCn.y) > 0.75 ? vCw.xz : abs(vCn.x) > abs(vCn.z) ? vCw.zy : vCw.xy);
      q /= SKIN_M;
      /* Too far off to make out a brick, it's only the colour they come to between them. */
      float far = smoothstep(0.018, 0.04, px * (vCkind > 1.5 ? 0.6 : 1.0));
      vec4 skin = vec4(0.5, 0.5, cSkinMean[int(vCkind - 0.5)]);
      if (far < 1.0) {
        skin = mix(textureLod(cSkin, vec3(q, floor(vCkind - 0.5)), log2(max(px * 0.8 * 512.0 / SKIN_M, 1.0))), skin, far);
        skin.b += (cAt(vec2(dot(vCw, side) * 0.21, vCw.y * 0.07) + 0.37, px * 0.21).b - 0.5) * 0.4 * (1.0 - far);
      }
      tone = 0.42 + skin.b * 1.16;
      if (vCkind < 1.5) tint = mix(vec3(0.62, 0.58, 0.52) / max(vec3(0.05), c) * 0.42, vec3(1.0), skin.a);
      else tone *= mix(0.45, 1.0, skin.a);
      slope = (skin.rg - 0.5) * 0.9;
      tx = side;
      ty = normalize(cross(vCn, side) * vec3(1.0, 1.0, 1.0));
      if (ty.y < 0.0) ty = -ty;
    } else if (grey > 0.01 && vCkind > -0.5) {
      vec4 fine = px > 0.05 ? vec4(0.5, 0.5, 0.5, 1.0) : cAt(p / 2.3, px / 2.3);
      /* Lying flat it's blotched; standing up the rain has run down it. */
      vec2 k = flat_ ? vec2(1.0 / 12.0) : vec2(1.0 / 2.6, 1.0 / 26.0);
      float big = cAt(p * k + 0.37, px * max(k.x, k.y)).b;
      tone = 1.0 + ((fine.b - 0.5) * 0.42 + (big - 0.5) * 0.5) * grey;
      slope = (fine.rg - 0.5) * 0.85 * grey;
    }
    if (!flat_ && vCkind < 0.5) { tx = side; ty = vec3(0.0, 1.0, 0.0); }`.replace(/SKIN_M/g, SKIN_M.toFixed(2)),
  road: /* glsl */ `
    vec2 p = vCw.xz;
    vec2 px2 = fwidth(p);
    float px = max(px2.x, px2.y) * 0.6 + min(px2.x, px2.y) * 0.4;
    vec4 fine = px > 0.05 ? vec4(0.5, 0.5, 0.5, 1.0) : cAt(p / 1.3, px / 1.3);
    float big = cAt(p / 17.0, px / 17.0).b;
    tone = 1.0 + (fine.b - 0.5) * 0.45 + (big - 0.5) * 0.55;
    slope = (fine.rg - 0.5) * 1.0;`,
};

/** Give a plain material the look of worn concrete, paving or tarmac. */
export function weather(mat: MeshLambertMaterial, kind: Surface): MeshLambertMaterial {
  mat.customProgramCacheKey = () => `concrete-${kind}`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.cSurface = { value: surface() };
    if (kind === 'built') Object.assign(sh.uniforms, { cSkin: { value: skins() }, cSkinMean: { value: skinMeans } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCw;\nvarying vec3 vCn;\nvarying vec2 vCuv;\nvarying float vCslab;\n${kind === 'built' ? 'attribute float kind;\nvarying float vCkind;\n' : ''}${kind === 'yard' ? 'attribute float slab;' : ''}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vCw = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vCn = mat3(modelMatrix) * normal;
        ${kind === 'built' ? 'vCkind = kind;' : ''}
        vCuv = ${kind === 'pavement' ? 'uv' : 'vec2(0.0)'};
        vCslab = ${kind === 'yard' ? 'slab' : '0.0'};`,
      );
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}${kind === 'built' ? 'uniform mediump sampler2DArray cSkin;\nuniform vec2 cSkinMean[5];\nvarying float vCkind;\n' : ''}`).replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      {
        float tone = 1.0;
        vec3 tint = vec3(1.0);
        vec2 slope = vec2(0.0);
        vec3 tx = vec3(1.0, 0.0, 0.0), ty = vec3(0.0, 0.0, 1.0);
        ${BODY[kind]}
        diffuseColor.rgb *= max(tone, 0.12) * tint;
        normal = normalize(normal + (viewMatrix * vec4(tx * slope.x + ty * slope.y, 0.0)).xyz);
      }`,
    );
  };
  return mat;
}
