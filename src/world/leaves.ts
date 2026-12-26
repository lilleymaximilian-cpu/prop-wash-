import { DataTexture, LinearFilter, LinearMipmapNearestFilter, RGBAFormat, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import { mulberry32 } from './builder';

/*
 * The one picture every tree and bush near you is made from, drawn here at
 * load. Four quarters: a spray of broad leaves and a fringe of fir boughs, cut out; and
 * thick leaves and bark, solid. Only how light each bit is: the colour comes
 * from the plant.
 */

const SIZE = 512;
const HALF = SIZE / 2;

/** Where each quarter is (its corner, as 0–1 across the picture), and how much of it is safe to use without its neighbours showing. */
export const SPRAY = [0, 0] as const;
export const BOUGH = [0.5, 0] as const;
export const THICK = [0, 0.5] as const;
export const BARK_AT = [0.5, 0.5] as const;
export const INSET = 0.03;

function draw(): Uint8Array<ArrayBuffer> {
  const rand = mulberry32(4242);
  const light = new Float32Array(SIZE * SIZE).fill(0.62);
  const cover = new Float32Array(SIZE * SIZE);
  const put = (qx: number, qy: number, x: number, y: number, l: number, a: number, wrap: boolean) => {
    if (wrap) {
      x = (x + HALF) % HALF;
      y = (y + HALF) % HALF;
    } else if (x < 2 || y < 2 || x >= HALF - 2 || y >= HALF - 2) return;
    const i = (qy + y) * SIZE + qx + x;
    light[i] = light[i]! + (l - light[i]!) * a;
    cover[i] = Math.max(cover[i]!, a);
  };
  /** One leaf: pointed at both ends, a pale rib, one half in more light than the other. */
  const leaf = (qx: number, qy: number, cx: number, cy: number, angle: number, long: number, wide: number, l: number, wrap = false) => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const R = Math.ceil(long / 2 + 1);
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const u = (x * c + y * s) / (long / 2);
        const v = -x * s + y * c;
        if (Math.abs(u) >= 1) continue;
        const w = (wide / 2) * (1 - u * u) ** 0.8 * (1 - u * 0.25);
        const a = Math.min(1, Math.max(0, w - Math.abs(v) + 0.5));
        if (a <= 0) continue;
        const rib = Math.abs(v) < 0.7 ? 0.1 : 0;
        const edge = Math.abs(v) > w - 1.4 ? -0.12 : 0;
        put(qx, qy, Math.round(cx + x), Math.round(cy + y), l * (v > 0 ? 1.06 : 0.92) + rib + edge, a, wrap);
      }
  };

  // A spray of broad leaves: thick in the middle, single leaves round the edge, the front ones lightest.
  for (let i = 0; i < 150; i++) {
    const front = i / 150;
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * 104 * (1 - front * 0.12);
    const lobe = 0.8 + 0.2 * Math.sin(a * 5 + 1);
    leaf(0, 0, HALF / 2 + Math.cos(a) * d * lobe, HALF / 2 + Math.sin(a) * d * lobe, a + (rand() - 0.5) * 1.7, 25 + rand() * 13, 11 + rand() * 6, 0.5 + front * 0.42 + rand() * 0.16);
  }
  // Fir boughs hanging side by side, running on into themselves left to right: solid down to half way, then ending in ragged tips.
  const needle = (x0: number, y0: number, x1: number, y1: number, r: number, l: number) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.4);
    for (let i = 0; i <= n; i++) {
      const [x, y] = [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n];
      for (let b = -1; b <= 2; b++)
        for (let a = -1; a <= 2; a++) {
          const [px, py] = [Math.floor(x) + a, Math.floor(y) + b];
          const d = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(px - x, py - y)));
          if (d > 0 && py >= 0 && py < HALF - 1) put(HALF, 0, px, py, l, d, true);
        }
    }
  };
  for (let y = 0; y < HALF * 0.56; y++) for (let x = 0; x < HALF; x++) put(HALF, 0, x, y, 0.2, 1, true);
  // From the bottom row up, each lapping over the one below.
  for (let row = 0; row < 6; row++) {
    const count = 5 + (row % 2);
    for (let k = 0; k < count; k++) {
      const x0 = ((k + (row % 2) * 0.5 + (rand() - 0.5) * 0.4) / count) * HALF;
      const end = HALF * (0.97 - row * 0.135 - rand() * 0.12);
      const long = HALF * (0.42 + rand() * 0.1);
      const lean = (rand() - 0.5) * 0.35;
      const base = 0.42 + rand() * 0.16;
      for (let t = 0; t < 1; t += 0.021) {
        const [x, y] = [x0 + lean * long * t, end - long * (1 - t)];
        const reach = 27 * Math.sin(Math.min(1, (1 - t) * 1.25 + 0.16) * Math.PI * 0.5) * (0.7 + rand() * 0.5);
        for (const w of [-1, 1]) needle(x, y, x + w * reach * 0.8, y + reach * (0.75 + rand() * 0.4), 0.9, base * (0.62 + t * 0.95) + (rand() - 0.5) * 0.18 + (w > 0 ? 0.05 : -0.03));
      }
    }
  }
  // Thick leaves, solid all over.
  for (let y = 0; y < HALF; y++) for (let x = 0; x < HALF; x++) put(0, HALF, x, y, 0.32, 1, true);
  for (let i = 0; i < 620; i++) leaf(0, HALF, rand() * HALF, rand() * HALF, rand() * 6.3, 25 + rand() * 13, 11 + rand() * 6, 0.36 + (i / 620) * 0.42 + rand() * 0.14, true);
  // Bark: ridges running up it, split across here and there.
  for (let x = 0; x < HALF; x++)
    for (let y = 0; y < HALF; y++) {
      const wob = Math.sin(y * 0.05 + x * 0.02) * 4 + Math.sin(y * 0.13) * 1.5;
      const ridge = Math.sin((x + wob) * 0.29) * 0.5 + Math.sin((x + wob) * 0.71 + 2) * 0.3;
      const split = Math.sin(y * 0.21 + Math.floor((x + wob) / 21) * 2.3) > 0.9 ? -0.16 : 0;
      put(HALF, HALF, x, y, 0.84 + ridge * 0.24 + split + (rand() - 0.5) * 0.16, 1, true);
    }

  const out = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < light.length; i++) {
    const l = Math.min(255, Math.max(0, light[i]! * 215));
    // Red: as it looks on screen (see `screen` in the shader). Green: as light.
    out[i * 4] = Math.pow(l / 255, 1 / 2.2) * 255;
    out[i * 4 + 1] = out[i * 4 + 2] = l;
    out[i * 4 + 3] = cover[i]! * 255;
  }
  return out;
}

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
#include <lights_pars_begin>
uniform float screen;
varying vec3 vLit;
#ifdef PICTURE
  varying vec2 vAt;
#endif
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vec3 at = mvPosition.xyz;
  vec3 n = normalize(normalMatrix * normal);
  vec3 lit = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_HEMI_LIGHTS; i++) {
      lit += getHemisphereLightIrradiance(hemisphereLights[i], n);
    }
    #pragma unroll_loop_end
  #endif
  IncidentLight one;
  #if NUM_DIR_LIGHTS > 0
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      getDirectionalLightInfo(directionalLights[i], one);
      lit += one.color * saturate(dot(n, one.direction));
    }
    #pragma unroll_loop_end
  #endif
  #if NUM_POINT_LIGHTS > 0
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      getPointLightInfo(pointLights[i], at, one);
      lit += one.color * saturate(dot(n, one.direction));
    }
    #pragma unroll_loop_end
  #endif
  #if NUM_SPOT_LIGHTS > 0
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
      getSpotLightInfo(spotLights[i], at, one);
      lit += one.color * saturate(dot(n, one.direction));
    }
    #pragma unroll_loop_end
  #endif
  vLit = color.rgb * lit * RECIPROCAL_PI;
  // Turned to screen brightness here, at each corner, instead of at every dot. (Night vision wants plain light.)
  if (screen > 0.5) vLit = max(1.055 * pow(vLit, vec3(1.0 / 2.4)) - 0.055, 0.0);
  #ifdef PICTURE
    vAt = uv;
  #endif
  #include <fog_vertex>
}`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec3 vLit;
#ifdef PICTURE
  uniform sampler2D map;
  uniform float screen;
  varying vec2 vAt;
#endif
void main() {
  gl_FragColor = vec4(vLit, 1.0);
  #ifdef PICTURE
    vec4 seen = texture2D(map, vAt);
    #ifdef CUT
      if (seen.a < 0.4) discard;
    #endif
    gl_FragColor.rgb *= mix(seen.g, seen.r, screen);
  #endif
  #include <fog_fragment>
}`;

/**
 * What plants are painted with: `far`, plain; and near you `thick` for their
 * solid parts and `leaves` for the cut-out edges. The same light as anything
 * else gets, but worked out at each corner and not again for every dot on
 * the screen: plants shade softly, so it looks the same and costs far less.
 */
export function leafMaterials(): Record<'far' | 'thick' | 'leaves', ShaderMaterial> {
  const map = new DataTexture(draw(), SIZE, SIZE, RGBAFormat);
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapNearestFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const make = (defines: Record<string, string>) => {
    const m = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, defines, lights: true, fog: true, vertexColors: true, uniforms: UniformsUtils.merge([UniformsLib.lights, UniformsLib.fog, { map: { value: null }, screen: { value: 1 } }]) });
    m.onBeforeRender = (renderer) => void (m.uniforms.screen!.value = renderer.getRenderTarget() ? 0 : 1);
    if ('PICTURE' in defines) m.uniforms.map!.value = map;
    return m;
  };
  return { far: make({}), thick: make({ PICTURE: '' }), leaves: make({ PICTURE: '', CUT: '' }) };
}
