import { Color, DataTexture, LinearFilter, MeshStandardMaterial, RGBAFormat, UnsignedByteType, Vector2, Vector4, type DataArrayTexture, type IUniform, type WebGLProgramParametersWithUniforms } from 'three';
import type { Net } from './data';

/** Shared by everything outdoors: how wet it is, how dark it is, and where the street lamps shine. */
export const env: Record<string, IUniform> = {
  uWet: { value: 0 }, uNight: { value: 0 }, uTime: { value: 0 },
  uLamps: { value: null }, uArea: { value: new Vector4() }, uLampCol: { value: new Color(1, 0.72, 0.42) },
  uRain: { value: 0 }, uTexel: { value: new Vector2(1, 1) },
};

/**
 * Two and a half thousand lamps can't all be real lights. Their pools of light on the ground are
 * painted once into a map of the city (red: light, green: how high the ground is there, blue: the
 * lamp heads themselves, for reflections in the wet).
 */
export function lampMap(net: Net, lamps: Float32Array, size = 2048): DataTexture {
  const w = net.x1 - net.x0, n = size, a = new Float32Array(n * n), h = new Float32Array(n * n), b = new Float32Array(n * n), m = n / w;
  for (let i = 0; i < lamps.length; i += 3) {
    const px = (lamps[i]! - net.x0) * m, py = (lamps[i + 2]! + net.y1) * m, y = lamps[i + 1]!, R = 22 * m;
    for (let v = Math.max(0, Math.floor(py - R)); v < Math.min(n, py + R); v++) for (let u = Math.max(0, Math.floor(px - R)); u < Math.min(n, px + R); u++) {
      const d2 = ((u + 0.5 - px) ** 2 + (v + 0.5 - py) ** 2) / (m * m); if (d2 > 484) continue;
      const e = 1 / (1 + d2 / 34) ** 2 * (1 - d2 / 484), k = v * n + u;
      a[k]! += e; h[k]! += e * y; b[k] = Math.max(b[k]!, Math.exp(-d2 / 1.6));
    }
  }
  const o = new Uint8Array(n * n * 4);
  for (let k = 0; k < n * n; k++) { o[k * 4] = Math.min(255, a[k]! * 190); o[k * 4 + 1] = a[k]! > 0 ? Math.min(255, Math.max(0, h[k]! / a[k]! + 5) * 2.6) : 0; o[k * 4 + 2] = b[k]! * 255; o[k * 4 + 3] = 255; }
  const t = new DataTexture(o, n, n, RGBAFormat, UnsignedByteType); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
  env.uLamps!.value = t; (env.uArea!.value as Vector4).set(net.x0, -net.y1, w, 0);
  return t;
}

const HEAD_V = `varying vec3 vW;\n`;
const HEAD_F = `varying vec3 vW;
uniform float uWet, uNight, uTime, uRain; uniform sampler2D uLamps; uniform vec4 uArea; uniform vec3 uLampCol;
vec3 lampAt(vec2 p){ return texture2D(uLamps, (p - uArea.xy) / uArea.z).rgb; }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
`;
const LAMP_LIGHT = `
  if (uNight > 0.01) { vec3 L = lampAt(vW.xz); float up = max(0., vW.y - (L.g * 255. / 2.6 - 5.)); float fall = up < 7. ? 1. : exp(-(up - 7.) * .42);
    vec3 wn = inverseTransformDirection(normal, viewMatrix); float face = mix(.55, 1., clamp(wn.y, 0., 1.));
    reflectedLight.indirectDiffuse += diffuseColor.rgb * uLampCol * L.r * fall * face * uNight * 1.05; }
`;
const UNI = (s: WebGLProgramParametersWithUniforms) => { for (const k in env) s.uniforms[k] = env[k]!; };
const WORLD = `#include <begin_vertex>\n vec4 wp_ = vec4(position, 1.);\n#ifdef USE_INSTANCING\n wp_ = instanceMatrix * wp_;\n#endif\n vW = (modelMatrix * wp_).xyz;`;

/** Give any ordinary material the lamps' light, and a wet sheen in the rain. */
export function outdoors<M extends MeshStandardMaterial>(m: M, wetness = 0.5): M {
  m.onBeforeCompile = (s) => {
    UNI(s);
    s.vertexShader = HEAD_V + s.vertexShader.replace('#include <begin_vertex>', WORLD);
    s.fragmentShader = HEAD_F + s.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, roughnessFactor * .45, uWet * ${wetness.toFixed(2)}); diffuseColor.rgb *= 1. - uWet * ${(wetness * 0.35).toFixed(2)};`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${LAMP_LIGHT}`);
  };
  m.customProgramCacheKey = () => `outdoors${wetness}`;
  return m;
}

/** Everything underfoot: one material, a tile for each kind of surface. */
export function groundMaterial(col: DataArrayTexture, nor: DataArrayTexture, size: number[], cheap: boolean): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    UNI(s); s.uniforms.uCol = { value: col }; s.uniforms.uNor = { value: nor };
    s.vertexShader = `attribute float mat; flat varying float vM; varying vec3 vN0;\n${HEAD_V}` + s.vertexShader.replace('#include <begin_vertex>', `${WORLD}\n vM = mat; vN0 = normal;`);
    s.fragmentShader = `precision highp sampler2DArray; uniform sampler2DArray uCol, uNor; flat varying float vM; varying vec3 vN0; float wetG; vec3 nT; float rT;\n${HEAD_F}` + s.fragmentShader
      .replace('#include <map_fragment>', `
        float sz[${size.length}] = float[](${size.map((v) => v.toFixed(2)).join(',')});
        int mi = int(vM + .5); vec3 an = abs(normalize(vN0)); bool side = max(an.x, an.z) > .8;
        vec2 uv = (side ? (an.x > an.z ? vec2(vW.z, -vW.y) : vec2(vW.x, -vW.y)) : vW.xz) / sz[mi];
        vec4 t0 = texture(uCol, vec3(uv, vM)); vec4 q0 = texture(uNor, vec3(uv, vM));
        ${cheap ? '' : `if (mi <= 1 || mi == 5 || mi == 6) { vec2 u2 = mat2(.8, .6, -.6, .8) * uv * .37 + 7.3; float k = smoothstep(.35, .65, vn(vW.xz * .11)); t0 = mix(t0, texture(uCol, vec3(u2, vM)), k * .6); }`}
        float big = vn(vW.xz * .045) * .6 + vn(vW.xz * .21) * .4;
        t0.rgb *= .84 + .32 * big;
        if (mi == 0) { float lane = vn(vec2(vW.x + vW.z, vW.x - vW.z) * .35); t0.rgb *= .93 + .14 * lane; }
        nT = vec3(q0.xy * 2. - 1., 0.); nT.z = sqrt(max(.05, 1. - dot(nT.xy, nT.xy))); rT = q0.z;
        bool pave = mi != 5 && mi != 8 && mi != 12;
        float pud = smoothstep(.56, .72, vn(vW.xz * .23) * .62 + vn(vW.xz * .9) * .2 + (1. - t0.a) * .28) * (side ? 0. : 1.) * step(.985, an.y);
        wetG = uWet * (pave ? mix(.62, 1., pud) : .35);
        t0.rgb *= mix(1., pave ? .52 : .75, uWet);
        nT.xy *= mix(1., mix(.55, .04, pud), uWet);
        if (uRain > .01 && !side) { vec2 g = vW.xz * 2.6; vec2 c = floor(g); float ph = fract(uTime * 1.6 + h21(c)); vec2 o = g - c - .5; float d = length(o); nT.xy += normalize(o + 1e-4) * sin((d - ph * .5) * 40.) * smoothstep(.06, 0., abs(d - ph * .5)) * (1. - ph) * uRain * pud * .5; }
        diffuseColor.rgb *= t0.rgb;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(rT, .07, wetG * wetG);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 wn0 = normalize(vN0); vec3 tw = side ? (an.x > an.z ? vec3(0,0,1) : vec3(1,0,0)) : normalize(vec3(1,0,0) - wn0 * wn0.x); vec3 bw = cross(tw, wn0);
        if (bw.z > 0. && !side) bw = -bw;
        normal = normalize((viewMatrix * vec4(normalize(tw * nT.x + (side ? vec3(0,1,0) : bw) * nT.y + wn0 * nT.z), 0.)).xyz);`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${LAMP_LIGHT}
        if (uNight > .01 && uWet > .01 && !side) { // lamps mirrored in the wet road: where the reflected ray meets the height of the lamp heads
          vec3 V = normalize(vW - cameraPosition); vec3 nw = inverseTransformDirection(normal, viewMatrix); vec3 R = reflect(V, normalize(mix(vec3(0,1,0), nw, .5)));
          if (R.y > .02) { float acc = 0.; for (int i = 0; i < 5; i++) { float hh = 7.6 + (float(i) - 2.) * 1.3; acc += lampAt(vW.xz + R.xz / R.y * hh).b; }
            float fr = .04 + .96 * pow(1. - max(0., dot(-V, nw)), 5.); reflectedLight.indirectSpecular += uLampCol * acc * .8 * wetG * uNight * (fr * 1.6 + .06); } }`);
  };
  m.customProgramCacheKey = () => `ground${cheap}`;
  return m;
}

/** Every building: a tile for each bay and storey, tinted per building, windows that reflect by day and light up at night. */
export function facadeMaterial(col: DataArrayTexture, nor: DataArrayTexture, layers: { shop: number[]; dark: number[] }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1 });
  const has = (l: number[]) => l.map((i) => `li == ${i}`).join(' || ');
  m.onBeforeCompile = (s) => {
    UNI(s); s.uniforms.uCol = { value: col }; s.uniforms.uNor = { value: nor };
    s.vertexShader = `attribute vec2 mat; attribute vec4 tint; flat varying vec2 vM; varying vec3 vT; varying vec2 vU; varying vec3 vN0;\n${HEAD_V}` + s.vertexShader.replace('#include <begin_vertex>', `${WORLD}\n vM = mat; vT = tint.rgb / 200.; vU = uv / 256.; vN0 = normal;`);
    s.fragmentShader = `precision highp sampler2DArray; uniform sampler2DArray uCol, uNor; flat varying vec2 vM; varying vec3 vT; varying vec2 vU; varying vec3 vN0; float glass; vec3 nT; float rT; vec3 glow;\n${HEAD_F}` + s.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 uv = vec3(vU.x, -vU.y, vM.x); int li = int(vM.x + .5); vec4 t0 = texture(uCol, uv); vec4 q0 = texture(uNor, uv);
        glass = t0.a; nT = vec3(q0.xy * 2. - 1., 0.); nT.z = sqrt(max(.05, 1. - dot(nT.xy, nT.xy))); rT = q0.z; glow = vec3(0.);
        vec2 cell = floor(vU) + vM.y * 7.31; float r1 = h21(cell), r2 = h21(cell + 17.7), r3 = h21(cell + 41.3);
        bool shop = ${has(layers.shop)};
        float grime = vn(vW.xz * .13 + vW.y * .05) * .5 + vn(vec2(vW.x + vW.z, vW.y * .22) * .8) * .5;
        vec3 tx = t0.rgb; float lu = dot(tx, vec3(.3, .59, .11)); bool sandy = tx.r > tx.b * 1.12 && tx.g > tx.r * .72; if (sandy) tx = mix(vec3(lu) * vec3(1.05, 1., .91), tx, .62);   // Tyneside sandstone is greyer than it looks in the sun
        vec3 wall = tx * vT * (.70 + .36 * grime) * mix(1., .80 + .35 * vn(vec2(vM.y * 3.1, 2.)), .8);
        vec2 f = fract(vU);
        vec3 room = mix(vec3(.030, .034, .038), vec3(.09, .085, .075), r2);
        if (shop) { // look past the glass: a lit back wall, shelves and stock, sliding with the view like a real room
          vec3 wn1 = normalize(vN0), tw1 = abs(wn1.y) > .98 ? vec3(1,0,0) : normalize(cross(vec3(0,1,0), wn1)), rv = normalize(vW - cameraPosition); float into = max(.25, -dot(rv, wn1));
          vec2 par = vec2(dot(rv, tw1), rv.y) / into; vec2 b0 = vec2(vU.x * 3.6, f.y * 3.6) + par * vec2(1.9, 1.9), sh = vec2(vU.x * 3.6, f.y * 3.6) + par * vec2(.75, .75);
          float back = smoothstep(3.9, .4, b0.y) * .5 + .5; room = mix(vec3(.050, .042, .034), vec3(.085, .078, .068), r2) * back; float rib = step(.93, fract(b0.x * .5)); room *= 1. - rib * .35;
          for (int i = 0; i < 2; i++) { vec2 g = (i == 0 ? b0 : sh) * vec2(2.4, i == 0 ? 1.7 : 1.25); vec2 id = floor(g), q = fract(g); float h = h21(id + vM.y * 13. + float(i) * 31.), tall = .25 + .65 * h21(id + 5.3); float lim = i == 0 ? 5.2 : 1.9;
            float on1 = step(q.y, tall) * step(.10, q.x) * step(q.x, .30 + .6 * h) * step(g.y, lim) * step(.22, h); vec3 cg = .5 + .5 * cos(6.283 * (h21(id + 2.1) + vec3(0., .33, .67))); cg = mix(vec3(dot(cg, vec3(.33))), cg, .42); room = mix(room, cg * (i == 0 ? .085 : .12) * (.7 + .5 * q.y), on1);
            float plank = step(q.y, .07) * step(g.y, lim + .1); room = mix(room, vec3(.16, .12, .08), plank * .9); }
          float lampr = smoothstep(.20, .02, length(vec2(fract(b0.x * .55) - .5, (b0.y - 3.7) * .9))); room += vec3(.9, .8, .6) * lampr * .35 * (.25 + uNight); }
        else if (r1 > .52) { float drop = .35 + r2 * .5; float bl = step(1. - drop * .62, f.y); room = mix(room, vec3(.46, .43, .38) * (.7 + .5 * r3), bl * .8); }
        diffuseColor.rgb = mix(wall, room, glass);
        rT = mix(rT, .06, glass);
        float on = shop ? step(.25, r3) : step(.66, r3);
        vec3 warm = mix(vec3(1., .66, .34), vec3(.86, .92, 1.), step(.72, r2));
        glow = glass * on * uNight * warm * (shop ? .45 + room * 9. : .62 * (.35 + room * 5.));`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(rT, rT * .6, uWet * .5);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 wn0 = normalize(vN0); vec3 tw = abs(wn0.y) > .98 ? vec3(1,0,0) : normalize(cross(vec3(0,1,0), wn0)); vec3 bw = cross(wn0, tw);
        vec3 wob = glass > .5 ? vec3((vn(vU * 3.1 + vM.y) - .5) * .05, (vn(vU * 2.7 - vM.y) - .5) * .05, 1.) : nT;
        normal = normalize((viewMatrix * vec4(normalize(tw * wob.x + bw * wob.y + wn0 * wob.z), 0.)).xyz);`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n material.specularColor = mix(material.specularColor, vec3(shop ? .085 : .16), glass);`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += glow;`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${LAMP_LIGHT}`);
  };
  m.customProgramCacheKey = () => 'facade';
  return m;
}
